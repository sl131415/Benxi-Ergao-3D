import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT_DIR, '.env.local') });

const API_BASE = (process.env.LLM_API_BASE || process.env.GDOU_API_BASE || 'https://api.openai.com/v1').replace(/\/+$/, '');
const MODEL = process.env.LLM_MODEL || process.env.GDOU_MODEL || 'deepseek-reasoner';
const API_KEY = process.env.LLM_API_KEY || process.env.GDOU_API_KEY || '';
const USAGE_LOG = path.join(__dirname, 'usage_log.jsonl');

// Respect school gateway limit: 30 RPM, max 5 parallel -> keep max 4 concurrent and ~2.2s spacing floor
const MAX_CONCURRENCY = 4;
let activeCount = 0;
const waitQueue = [];

function acquireSlot() {
  return new Promise((resolve) => {
    if (activeCount < MAX_CONCURRENCY) {
      activeCount++;
      resolve();
    } else {
      waitQueue.push(resolve);
    }
  });
}

function releaseSlot() {
  activeCount = Math.max(0, activeCount - 1);
  if (waitQueue.length > 0 && activeCount < MAX_CONCURRENCY) {
    activeCount++;
    const next = waitQueue.shift();
    next();
  }
}

function directPostJson(urlStr, headers, bodyObj, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const payload = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    // Use node:https directly so local proxy env vars stay explicit/predictable
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Length': payload.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            text,
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Request timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function appendUsageLog(entry) {
  try {
    fs.appendFileSync(USAGE_LOG, JSON.stringify(entry) + '\n', 'utf8');
  } catch {
    // non-fatal
  }
}

/**
 * Call any OpenAI-compatible reasoning model (defaulting to high reasoning effort).
 * Always passes reasoning_effort: 'high' and generous max_tokens (>= 4096).
 * Never uses invalid thinking:{type:'enabled'} or enable_thinking:true.
 */
export async function callGdouChat({
  messages,
  task = 'general',
  temperature = 0.2,
  maxTokens = 16384,
  reasoningEffort = 'high',
  tools,
  toolChoice,
  responseFormat,
  timeoutMs = 360000,
  retries = 2,
} = {}) {
  if (!API_KEY) {
    throw new Error('缺少 LLM_API_KEY / GDOU_API_KEY，请在项目根目录 .env.local 或环境变量中配置（参考 .env.example）');
  }
  const safeMaxTokens = Math.max(4096, Math.min(65536, Number(maxTokens) || 16384));
  const body = {
    model: MODEL,
    messages,
    reasoning_effort: reasoningEffort || 'high',
    max_tokens: safeMaxTokens,
    temperature,
  };
  if (Array.isArray(tools) && tools.length > 0) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }
  if (responseFormat) {
    body.response_format = responseFormat;
  }

  await acquireSlot();
  const startedAt = Date.now();
  try {
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const resp = await directPostJson(
          `${API_BASE}/chat/completions`,
          {
            Authorization: `Bearer ${API_KEY}`,
            'Content-Type': 'application/json; charset=utf-8',
          },
          body,
          timeoutMs
        );
        if (resp.status === 429 || resp.status >= 500) {
          lastErr = new Error(`GDOU gateway HTTP ${resp.status}: ${resp.text.slice(0, 260)}`);
          if (attempt < retries) {
            await new Promise((r) => setTimeout(r, 1500 * Math.pow(2, attempt)));
            continue;
          }
          throw lastErr;
        }
        if (resp.status < 200 || resp.status >= 300) {
          throw new Error(`GDOU API HTTP ${resp.status}: ${resp.text.slice(0, 400)}`);
        }
        const data = JSON.parse(resp.text);
        const choice = data?.choices?.[0];
        const msg = choice?.message || {};
        const reasoning =
          msg.reasoning_content ??
          msg.provider_specific_fields?.reasoning_content ??
          msg.provider_specific_fields?.reasoning ??
          '';
        let content = typeof msg.content === 'string' ? msg.content : '';
        const contentFallbackUsed = !content.trim() && Boolean(reasoning);
        const usage = data?.usage || {};
        const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
        const elapsedMs = Date.now() - startedAt;

        appendUsageLog({
          ts: new Date().toISOString(),
          task,
          model: data?.model || MODEL,
          reasoning_effort: body.reasoning_effort,
          elapsed_ms: elapsedMs,
          prompt_tokens: usage.prompt_tokens ?? 0,
          completion_tokens: usage.completion_tokens ?? 0,
          reasoning_tokens: reasoningTokens,
          cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
          finish_reason: choice?.finish_reason || 'unknown',
          fallback_used: contentFallbackUsed,
          remaining_rpm: resp.headers['x-ratelimit-api_key-remaining-requests'] ?? null,
        });

        return {
          content: content.trim() ? content : (contentFallbackUsed ? String(reasoning).slice(-600) : ''),
          reasoning: reasoning ? String(reasoning) : '',
          toolCalls: Array.isArray(msg.tool_calls) ? msg.tool_calls : [],
          usage: {
            prompt_tokens: usage.prompt_tokens ?? 0,
            completion_tokens: usage.completion_tokens ?? 0,
            total_tokens: usage.total_tokens ?? 0,
            reasoning_tokens: reasoningTokens,
            cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
          },
          finishReason: choice?.finish_reason || 'stop',
          elapsedMs,
          contentFallbackUsed,
          model: data?.model || MODEL,
          reasoningEffort: body.reasoning_effort,
        };
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 1200 * Math.pow(2, attempt)));
          continue;
        }
        throw lastErr;
      }
    }
    throw lastErr;
  } finally {
    releaseSlot();
  }
}

export function getGdouConfigSummary() {
  return {
    apiBase: API_BASE,
    model: MODEL,
    keyConfigured: Boolean(API_KEY),
    defaultReasoningEffort: 'high',
    maxConcurrency: MAX_CONCURRENCY,
  };
}
