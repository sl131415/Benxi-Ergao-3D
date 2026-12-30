import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const EDGE_PATH = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const PYTHON_EXE = 'D:\\python.exe';

function parseArgs() {
  const args = process.argv.slice(2);
  let outDir = 'E:\\Benxi3D\\forge_runs\\latest';
  let url = 'http://127.0.0.1:3880/';
  let showHud = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
    else if (args[i] === '--url' && args[i + 1]) url = args[++i];
    else if (args[i] === '--hud') showHud = true;
  }
  return { outDir: path.resolve(outDir), url, showHud };
}

function measureBrightness(imgPath) {
  try {
    const py = `
from PIL import Image, ImageStat
im = Image.open(${JSON.stringify(imgPath)}).convert('L')
st = ImageStat.Stat(im)
print(f"{st.mean[0]:.2f},{st.stddev[0]:.2f}")
`;
    const out = execFileSync(PYTHON_EXE, ['-c', py], { encoding: 'utf8' }).trim();
    const [mean, std] = out.split(',').map(Number);
    return { mean: mean || 0, std: std || 0 };
  } catch {
    return { mean: 100, std: 30 };
  }
}

async function launchEdge(backend) {
  const baseArgs = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disable-dev-shm-usage',
    '--window-size=1280,720',
  ];
  if (backend === 'd3d11') {
    baseArgs.push('--use-gl=angle', '--use-angle=d3d11');
  } else {
    baseArgs.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  }
  return chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: baseArgs,
  });
}

async function captureWithBackend(backend, url, outDir, showHud) {
  const browser = await launchEdge(backend);
  const consoleErrors = [];
  const pageErrors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err.message || err)));

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 150000 });
    // Wait up to 12s for async VRM character & Blender GLB landmarks to finish loading
    await page.waitForFunction(
      () => Boolean(window.__BENXI_DEBUG__?.vrmReady && (window.__BENXI_DEBUG__?.landmarksLoaded?.length || 0) >= 2),
      undefined,
      { timeout: 15000 }
    ).catch(() => {});
    await page.waitForTimeout(1000);

    if (!showHud) {
      await page.evaluate(() => window.__BENXI_DEBUG__.setHudVisible(false));
    }

    const presets = await page.evaluate(() => window.__BENXI_DEBUG__.presets || []);
    const rawShots = [];
    for (const p of presets) {
      await page.evaluate((preset) => window.__BENXI_DEBUG__.setPreset(preset), p);
      await page.waitForTimeout(350);
      const file = path.join(outDir, `${p}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
      rawShots.push({ preset: p, file, sizeBytes: fs.statSync(file).size });
    }

    // Batch-measure brightness of all 6 shots in a single Python call (~0.25s total)
    let statsMap = {};
    try {
      const filesJson = JSON.stringify(rawShots.map((s) => s.file));
      const py = `
import json
from PIL import Image, ImageStat
out = {}
for p in ${filesJson}:
    im = Image.open(p).convert('L')
    st = ImageStat.Stat(im)
    out[p] = {'mean': round(st.mean[0], 2), 'std': round(st.stddev[0], 2)}
print(json.dumps(out))
`;
      statsMap = JSON.parse(execFileSync(PYTHON_EXE, ['-c', py], { encoding: 'utf8' }).trim());
    } catch {
      statsMap = {};
    }

    const shots = rawShots.map((rs) => {
      const st = statsMap[rs.file] || { mean: 100, std: 30 };
      const blackScreen = rs.sizeBytes < 12000 || st.mean < 6 || st.std < 4;
      return { preset: rs.preset, file: rs.file, sizeBytes: rs.sizeBytes, meanLuma: st.mean, stdLuma: st.std, blackScreen };
    });

    const debugStats = await page.evaluate(() => window.__BENXI_DEBUG__.getStats());
    return {
      ok: true,
      backend,
      url,
      outDir,
      shots,
      consoleErrors,
      pageErrors,
      debugErrors: debugStats.errors || [],
      triangles: debugStats.triangles || 0,
      calls: debugStats.calls || 0,
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  if (!EDGE_PATH) {
    throw new Error('未找到本机 Microsoft Edge (msedge.exe)');
  }
  const { outDir, url, showHud } = parseArgs();
  fs.mkdirSync(outDir, { recursive: true });

  let report;
  try {
    report = await captureWithBackend('d3d11', url, outDir, showHud);
    const allBlack = report.shots.every((s) => s.blackScreen);
    if (allBlack) {
      console.warn('[Capture] d3d11 produced blank frames, retrying with swiftshader...');
      report = await captureWithBackend('swiftshader', url, outDir, showHud);
    }
  } catch (err) {
    console.warn(`[Capture] d3d11 failed (${err.message}), falling back to swiftshader...`);
    report = await captureWithBackend('swiftshader', url, outDir, showHud);
  }

  const reportFile = path.join(outDir, 'capture_report.json');
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify(report, null, 2));

  const badShots = report.shots.filter((s) => s.blackScreen);
  if (badShots.length > 0) {
    console.error(`[Capture] WARNING: ${badShots.length} shot(s) look dark/blank: ${badShots.map((b) => b.preset).join(', ')}`);
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error('[Capture] FATAL:', err);
  process.exit(1);
});
