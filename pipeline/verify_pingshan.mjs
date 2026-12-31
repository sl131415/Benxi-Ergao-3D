// v0.16 平山区三校片区 + 明山⇄平山传送 自动化验收
// 用法：node pipeline/verify_pingshan.mjs [--url http://127.0.0.1:3880/] [--out forge_runs/v0.16.0_pingshan]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE_PATH = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => fs.existsSync(p));
const args = process.argv.slice(2);
let baseUrl = 'http://127.0.0.1:3880/';
let outDir = path.join(ROOT, 'forge_runs', 'v0.16.0_pingshan');
for (let i = 0; i < args.length; i++) { if (args[i] === '--url') baseUrl = args[++i]; else if (args[i] === '--out') outDir = args[++i]; }
if (!baseUrl.endsWith('/')) baseUrl += '/';
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=d3d11', '--window-size=1280,720'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  // 1) 明山区入口
  await page.goto(baseUrl + 'index.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__BENXI_DEBUG__?.ready, undefined, { timeout: 120000 });
  const jump = await page.evaluate(() => { const a = document.getElementById('region-jump'); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), text: a.textContent, w: r.width, h: r.height, disp: getComputedStyle(a).display }; });
  check('明山区页面存在 🚌 平山·三校片区 传送入口', jump && /pingshan\.html/.test(jump.href || '') && jump.w > 60 && jump.disp !== 'none', JSON.stringify(jump));
  await page.evaluate(() => window.__BENXI_DEBUG__.setHudVisible(false));
  await sleep(300);
  await page.click('#region-jump');
  await page.waitForFunction(() => Boolean(window.__PINGSHAN_DEBUG__?.ready), undefined, { timeout: 30000 });
  await sleep(400);
  const info = await page.evaluate(() => ({ region: window.__PINGSHAN_DEBUG__.region, schools: window.__PINGSHAN_DEBUG__.schools.map((s) => s.name), buildingCount: window.__PINGSHAN_DEBUG__.buildingCount, portals: window.__PINGSHAN_DEBUG__.portals, stats: window.__PINGSHAN_DEBUG__.getStats(), player: window.__PINGSHAN_DEBUG__.getPlayer() }));
  check('点击入口 → 进入平山区三校片区（独立页面）', info.region === 'pingshan' && page.url().includes('pingshan.html') && info.schools.length === 3, `${info.region} ${page.url().split('/').slice(-2).join('/')}`);
  check('三校齐全：本溪市高级中学 / 本溪市实验中学 / 本溪市展望学校', /本溪市高级中学/.test(info.schools.join()) && /本溪市实验中学/.test(info.schools.join()) && /展望学校/.test(info.schools.join()), info.schools.join(' / '));
  check('三校建模完成（≥14 栋：教学楼/实验楼/体育馆/心新书院/校史馆/艺术楼…）', info.buildingCount >= 14, `buildings=${info.buildingCount} colliders=${info.stats.colliders} trees=${info.stats.trees} tracks=${info.stats.tracks}`);
  check('平山页面 PointLight ≤ 8（复用池）', info.stats.lightPool && info.stats.lightPool.physical <= 8, JSON.stringify(info.stats.lightPool));
  const spawnHub = info.player;
  check('从明山校车抵达默认落在三校枢纽（校车站）', Math.hypot(spawnHub.x - info.portals.pingshan.x, spawnHub.z - info.portals.pingshan.z) < 12, JSON.stringify(spawnHub));
  // 2) 截图：干净机位 + 带 HUD 一张
  await page.evaluate(() => document.getElementById('ps-toast').classList.remove('show'));
  await page.evaluate(() => window.__PINGSHAN_DEBUG__.setHudVisible(false));
  for (const n of ['overview', 'benxi_high', 'experimental', 'zhanwang', 'hub', 'street']) {
    await page.evaluate((x) => window.__PINGSHAN_DEBUG__.setPreset(x), n);
    await sleep(320);
    await page.screenshot({ path: path.join(outDir, `${n}.jpg`), type: 'jpeg', quality: 88 });
  }
  await page.evaluate(() => { window.__PINGSHAN_DEBUG__.clearPreset(); window.__PINGSHAN_DEBUG__.resetToStart(); window.__PINGSHAN_DEBUG__.setHudVisible(true); });
  await sleep(400);
  await page.screenshot({ path: path.join(outDir, 'hub_hud.jpg'), type: 'jpeg', quality: 88 });
  // 3) 步行移动
  const p0 = await page.evaluate(() => window.__PINGSHAN_DEBUG__.getPlayer());
  await page.keyboard.down('KeyW'); await sleep(700); await page.keyboard.up('KeyW'); await sleep(120);
  const p1 = await page.evaluate(() => window.__PINGSHAN_DEBUG__.getPlayer());
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('WASD 步行可移动（0.7s 位移 > 2m）', moved > 2, `moved=${moved.toFixed(2)}m`);
  // 4) 校车返回明山
  await page.click('#ps-ride');
  await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 120000 });
  await sleep(300);
  check('点击「校车返回」→ 回到明山区（index.html）', !page.url().includes('pingshan.html') && page.url().includes('index.html'), page.url().split('/').slice(-2).join('/'));
  // 5) ?spawn= 单校直达
  for (const [id, name] of [['benxi_high', '本溪市高级中学'], ['experimental', '本溪市实验中学'], ['zhanwang', '本溪市展望学校']]) {
    await page.goto(`${baseUrl}pingshan.html?from=mingshan&spawn=${id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__PINGSHAN_DEBUG__?.ready), undefined, { timeout: 30000 });
    await sleep(250);
    const r = await page.evaluate(() => ({ p: window.__PINGSHAN_DEBUG__.getPlayer(), s: window.__PINGSHAN_DEBUG__.schools.find((x) => x.id === location.search.match(/spawn=([a-z_]+)/)?.[1]) }));
    const gate = r.s?.gate;
    const dist = gate ? Math.hypot(r.p.x - gate.x, r.p.z - gate.z) : 999;
    check(`?spawn=${id} 直达 ${name} 校门前（距校门 <12m）`, dist < 12, `dist=${dist.toFixed(1)}m pose=(${r.p.x.toFixed(1)},${r.p.z.toFixed(1)})`);
    await sleep(350);
    const card = await page.evaluate(() => ({ id: window.__PINGSHAN_DEBUG__.infoSchool, show: document.getElementById('ps-info').classList.contains('show'), text: document.getElementById('ps-info').textContent }));
    check(`校门 26m 内弹出「${name}」校园档案卡`, card.id === id && card.show && card.text.includes(name), card.text.slice(0, 88));
    if (id === 'benxi_high') await page.screenshot({ path: path.join(outDir, 'benxi_high_gate_info.jpg'), type: 'jpeg', quality: 88 });
  }
  await ctx.close();

  // 6) 手机触屏上下文：平山页自动启用触屏层
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push('mobile:' + String(e.message || e)));
  await mp.goto(baseUrl + 'pingshan.html?from=mingshan', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await mp.waitForFunction(() => Boolean(window.__PINGSHAN_DEBUG__?.ready), undefined, { timeout: 30000 });
  await sleep(500);
  const mob = await mp.evaluate(() => ({ touch: document.body.classList.contains('ps-touch'), stick: getComputedStyle(document.getElementById('ps-stick')).display, prompt: document.getElementById('ps-prompt').textContent }));
  check('手机触屏上下文：平山页启用触屏摇杆', mob.touch && mob.stick !== 'none', JSON.stringify(mob));
  await mp.screenshot({ path: path.join(outDir, 'mobile_hub.png') });
  await mctx.close();

  check('0 个浏览器 console/page error', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
} catch (e) {
  console.error('ERR', e && e.stack ? e.stack : e);
  results.push({ name: 'harness', ok: false, detail: String(e) });
} finally {
  try { await Promise.race([browser.close(), sleep(3000)]); } catch { /* ignore */ }
}
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(outDir, 'verify_report.json'), JSON.stringify({ at: new Date().toISOString(), total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 1));
console.log(`\nRESULT ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
