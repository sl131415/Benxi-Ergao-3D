// 快速单机位截图：node pipeline/quick_shots.mjs --presets player_liao_e_car,street_crowd --out forge_runs/quick
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EDGE_PATH = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const args = process.argv.slice(2);
let outDir = 'E:\\Benxi3D\\forge_runs\\quick';
let presetsArg = '';
let url = 'http://127.0.0.1:3880/';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outDir = args[++i];
  else if (args[i] === '--presets') presetsArg = args[++i];
  else if (args[i] === '--url') url = args[++i];
}
const want = presetsArg ? presetsArg.split(',').map((s) => s.trim()).filter(Boolean) : [];
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: EDGE_PATH,
  headless: true,
  args: [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--enable-webgl',
    '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--window-size=1280,720',
    '--use-gl=angle', '--use-angle=d3d11',
  ],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 150000 });
  await page.waitForFunction(
    () => Boolean(window.__BENXI_DEBUG__?.vrmReady && (window.__BENXI_DEBUG__?.landmarksLoaded?.length || 0) >= 2),
    undefined, { timeout: 15000 }
  ).catch(() => {});
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__BENXI_DEBUG__.setHudVisible(false));
  const all = await page.evaluate(() => window.__BENXI_DEBUG__.presets || []);
  const list = want.length ? want : all;
  for (const p of list) {
    if (!all.includes(p)) { console.log('skip unknown preset', p); continue; }
    await page.evaluate((preset) => window.__BENXI_DEBUG__.setPreset(preset), p);
    await page.waitForTimeout(400);
    const file = path.join(outDir, `${p}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
    console.log('shot', file, fs.statSync(file).size);
  }
  const st = await page.evaluate(() => window.__BENXI_DEBUG__.getStats());
  console.log('errors:', errors.length, errors.slice(0, 3), 'debugErrors:', (st.errors || []).length);
} finally {
  await browser.close();
}
