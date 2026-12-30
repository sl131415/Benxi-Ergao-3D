import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const IGNORE_DIRS = new Set(['.git', 'node_modules', 'dist', 'forge_runs', 'inbox']);
const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml',
  '.html', '.css', '.py', '.sh', '.bat', '.example', '.txt',
]);

const FORBIDDEN_FILES = ['.env', '.env.local', 'usage_log.jsonl', 'memories.json'];
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const FORBIDDEN_PATTERNS = [
  { name: 'API key prefix (sk-)', regex: /\bsk-[A-Za-z0-9_-]{12,}/ },
  { name: 'Private host user path', regex: /C:\\Users\\34540|C:\/Users\/34540/i },
  { name: 'Private workspace path', regex: /D:\\张仕麟|D:\/张仕麟|E:\\Benxi3D\b|E:\/Benxi3D\b|D:\\QQBrowser|E:\\Tools\\/i },
  { name: 'Internal school gateway domain', regex: /mds\.gdou\.edu\.cn/i },
  { name: 'Personal real name leak', regex: /张仕麟/ },
  { name: 'Private Python absolute path', regex: /D:\\python\.exe/i },
];

const errors = [];
let scanned = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full);

    if (entry.isDirectory()) {
      walk(full);
      continue;
    }

    scanned++;
    if (FORBIDDEN_FILES.includes(entry.name)) {
      errors.push(`[FORBIDDEN FILE] ${rel}`);
      continue;
    }

    const stat = fs.statSync(full);
    if (stat.size > MAX_FILE_BYTES) {
      errors.push(`[FILE TOO LARGE ${(stat.size / 1024 / 1024).toFixed(2)} MB] ${rel}`);
    }

    // Do not scan this checker script itself for regex definitions
    if (rel === path.join('scripts', 'check_public.mjs') || rel === path.join('scripts', '_gen_showcase.py')) {
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (!TEXT_EXTS.has(ext) && entry.name !== 'LICENSE' && entry.name !== '.gitignore') continue;

    const text = fs.readFileSync(full, 'utf8');
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.regex.test(lines[i])) {
          errors.push(`[${rule.name}] ${rel}:${i + 1}`);
        }
      }
    }
  }
}

walk(ROOT);

if (errors.length > 0) {
  console.error(`PUBLIC CHECK FAILED (${errors.length} issue(s) across ${scanned} files):`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`PUBLIC CHECK PASSED (${scanned} files scanned, 0 leaks, 0 oversized assets).`);
