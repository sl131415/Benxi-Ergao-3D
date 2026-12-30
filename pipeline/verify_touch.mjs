// 手机触屏层验收（真机式模拟：Edge 无头 + Playwright 触屏上下文 844x390 / DPR2, hasTouch）
// 用法：node pipeline/verify_touch.mjs [--url http://127.0.0.1:3880/] [--out <目录>]（默认 <仓库>/forge_runs/touch_verify，已被 .gitignore 忽略）
// 覆盖：① 触屏自动启用、桌面不启用 ② 摇杆推满前进 + 自动奔跑 + 松手归零
//       ③ 空白处拖拽转视角 ④ 互动 E 真触发投篮 ⑤ Q 换车 → F 上车 → 摇杆油门 → V 视角 → H 喇叭 → 飞行切换
//       ⑥ 设置面板开合 ⑦ 0 console error / 0 debug error
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE_PATH = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => fs.existsSync(p));
const args = process.argv.slice(2);
let url = 'http://127.0.0.1:3880/';
let outDir = path.join(ROOT, 'forge_runs', 'touch_verify');
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--url') url = args[++i];
  else if (args[i] === '--out') outDir = args[++i];
}
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: EDGE_PATH,
  headless: true,
  args: ['--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=d3d11'],
});

try {
  // ---------- A. 桌面上下文：触屏层必须不存在（零影响） ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 180000 });
    const st = await page.evaluate(() => ({ touch: window.__BENXI_DEBUG__.touch, hasUi: Boolean(document.getElementById('touch-ui')), cls: document.body.classList.contains('touch-mode') }));
    check('桌面（非触屏）不启用触屏层', st.touch === null && !st.hasUi && !st.cls, JSON.stringify(st));
    await ctx.close();
  }

  // ---------- B. 手机触屏上下文 ----------
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 180000 });
  await sleep(1200);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const pstate = () => ev(() => window.__BENXI_DEBUG__.getPlayerState());
  const tstate = () => ev(() => window.__BENXI_DEBUG__.touch);
  const box = async (sel) => page.locator(sel).boundingBox();

  const t0 = await tstate();
  check('触屏上下文自动启用触屏层', t0 && t0.enabled === true && t0.buttons.length === 6, JSON.stringify(t0));
  const ui = await ev(() => ({
    ui: getComputedStyle(document.getElementById('touch-ui')).display,
    keys: getComputedStyle(document.getElementById('hud-keys')).display,
    topRight: getComputedStyle(document.getElementById('hud-top-right')).display,
    cls: document.body.classList.contains('touch-mode'),
  }));
  check('touch-mode：触屏层显示、键位条与桌面 HUD 面板隐藏', ui.ui !== 'none' && ui.keys === 'none' && ui.topRight === 'none' && ui.cls, JSON.stringify(ui));
  const layout0 = await ev(() => {
    const r = (id) => { const el = document.getElementById(id); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, display: getComputedStyle(el).display, vis: getComputedStyle(el).visibility }; };
    return { minimap: r('minimap'), stick: r('touch-stick'), actions: r('touch-actions'), btns: Array.from(document.querySelectorAll('#touch-ui .touch-btn')).map((b) => b.id || b.dataset.tap || b.textContent.trim()), innerW: innerWidth, innerH: innerHeight };
  });
  const mm = layout0.minimap, stk = layout0.stick, act = layout0.actions;
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  check('横屏手机：小地图仍可见（不隐藏、>=84px）且在视口内', mm && mm.display !== 'none' && mm.vis !== 'hidden' && mm.w >= 84 && mm.x >= 0 && mm.y >= 0 && mm.x + mm.w <= layout0.innerW && mm.y + mm.h <= layout0.innerH, JSON.stringify(mm));
  check('横屏手机：小地图不压摇杆 / 不压右侧按钮组', mm && stk && act && !overlap(mm, stk) && !overlap(mm, act), `minimap=(${mm.x.toFixed(0)},${mm.y.toFixed(0)},${mm.w.toFixed(0)}x${mm.h.toFixed(0)})`);
  check('触屏按钮齐全：Q/F/V/飞行/冲刺/跳/互动/H + 设置', layout0.btns.length === 8 && layout0.btns.includes('touch-sprint') && layout0.btns.includes('touch-aerial') && layout0.btns.includes('Space') && layout0.btns.includes('KeyE'), layout0.btns.join(','));
  await page.screenshot({ path: path.join(outDir, 'mobile_idle.png') });

  // 初始提示文案已换成触屏说法
  const prompt0 = await ev(() => document.getElementById('interact-prompt').textContent);
  check('提示条改成触屏措辞（不再写“按 E”）', !/按 E/.test(prompt0) && /互动/.test(prompt0), prompt0);

  // ④ 互动 E：出生点在篮架旁，提示“点「互动」投篮” → 点大按钮后出手数应从 0/0 变 0/1
  const eBox = await box('.touch-btn-big');
  await page.touchscreen.tap(eBox.x + eBox.width / 2, eBox.y + eBox.height / 2);
  await sleep(500);
  const prompt1 = await ev(() => document.getElementById('interact-prompt').textContent);
  check('点「互动 E」触发了投篮（当前 0/1）', /0\/1/.test(prompt1), `${prompt0} → ${prompt1}`);

  // 显式「冲刺」按钮：按住 = Shift 生效（manualSprint），松开恢复；与摇杆推满的自动奔跑互不覆盖
  const spb = await box('#touch-sprint');
  await page.mouse.move(spb.x + spb.width / 2, spb.y + spb.height / 2);
  await page.mouse.down();
  await sleep(160);
  const tSprintDown = await tstate();
  check('按住「冲刺」按钮：manualSprint=true 且 sprint 生效', tSprintDown.manualSprint === true && tSprintDown.sprint === true && tSprintDown.autoSprint === false, `manual=${tSprintDown.manualSprint} auto=${tSprintDown.autoSprint} sprint=${tSprintDown.sprint}`);
  await page.screenshot({ path: path.join(outDir, 'mobile_sprint.png') });
  await page.mouse.up();
  await sleep(180);
  const tSprintUp = await tstate();
  check('松开「冲刺」按钮：manualSprint=false 且 sprint 释放', tSprintUp.manualSprint === false && tSprintUp.sprint === false, `manual=${tSprintUp.manualSprint} auto=${tSprintUp.autoSprint} sprint=${tSprintUp.sprint}`);

  // ② 虚拟摇杆：推满向上 → 前进 + 自动奔跑
  const sb = await box('#touch-stick');
  const scx = sb.x + sb.width / 2;
  const scy = sb.y + sb.height / 2;
  const maxR = sb.width * 0.33;
  const p0 = await pstate();
  await page.mouse.move(scx, scy);
  await page.mouse.down();
  await page.mouse.move(scx, scy - maxR * 0.98, { steps: 5 });
  await sleep(700);
  const tWalk = await tstate();
  const p1 = await pstate();
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('摇杆推满：虚拟向量向前 + 自动奔跑', tWalk.vector.y > 0.9 && Math.abs(tWalk.vector.x) < 0.05 && tWalk.sprint === true, JSON.stringify(tWalk.vector) + ' sprint=' + tWalk.sprint);
  check('摇杆推满：角色真的在走（0.7s 位移 > 5m）', moved > 5, `moved=${moved.toFixed(2)}m from (${p0.x},${p0.z}) to (${p1.x},${p1.z})`);
  await page.screenshot({ path: path.join(outDir, 'mobile_moving.png') });
  // 轻推 → 模拟量：位移应明显小于推满（走半速以下）
  await page.mouse.move(scx, scy - maxR * 0.35, { steps: 3 });
  await sleep(250);
  const tHalf = await tstate();
  const p2 = await pstate();
  await page.mouse.move(scx, scy - maxR * 0.98, { steps: 3 });
  await sleep(700);
  const p3 = await pstate();
  const movedHalf = Math.hypot(p3.x - p2.x, p3.z - p2.z);
  check('摇杆轻推：模拟量变小、不触发奔跑', tHalf.vector.y > 0.2 && tHalf.vector.y < 0.6 && tHalf.sprint === false, `vec.y=${tHalf.vector.y.toFixed(2)} sprint=${tHalf.sprint} halfMoved=${movedHalf.toFixed(2)} fullMoved=${moved.toFixed(2)}`);
  await page.mouse.up();
  await sleep(250);
  const tEnd = await tstate();
  const pEnd = await pstate();
  check('松开摇杆：向量归零、奔跑释放', tEnd.vector.x === 0 && tEnd.vector.y === 0 && tEnd.sprint === false, JSON.stringify(tEnd.vector) + ' sprint=' + tEnd.sprint);
  await sleep(350);
  const pEnd2 = await pstate();
  check('松开摇杆：角色停止移动', Math.hypot(pEnd2.x - pEnd.x, pEnd2.z - pEnd.z) < 0.05, `drift=${Math.hypot(pEnd2.x - pEnd.x, pEnd2.z - pEnd.z).toFixed(3)}m`);

  // ③ 空白处拖拽转视角（canvas 原生 pointer 逻辑，touch-action:none）
  const hit = await ev(() => { const el = document.elementFromPoint(470, 120); return el ? el.tagName + '.' + el.className : null; });
  const yaw0 = (await pstate()).yaw;
  await page.mouse.move(470, 120);
  await page.mouse.down();
  await page.mouse.move(540, 140, { steps: 6 });
  await page.mouse.up();
  await sleep(150);
  const yaw1 = (await pstate()).yaw;
  check('空白处拖拽 → 视角 yaw 改变', hit && /CANVAS/.test(hit) && Math.abs(yaw1 - yaw0) > 0.2, `target=${hit} yaw ${yaw0} → ${yaw1}`);

  // ⑤ Q 换车 → F 上车 → 摇杆推满油门 → 松手 → H 喇叭 → V 视角 → 飞行切换
  // 先复位到出生点（空场跑道边），避免上面步行测试走到的位置不同导致撞墙 → 速度归零的偶发
  await ev(() => window.__BENXI_DEBUG__.resetToSpawn());
  await sleep(250);
  const tapBtn = async (sel) => { const b = await box(sel); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(260); };
  await tapBtn('[data-tap="KeyQ"]');
  let s = await pstate();
  check('Q 换车：ninebot → scooter', s.bikeType === 'scooter' && s.riding === false, `bikeType=${s.bikeType}`);
  await tapBtn('[data-tap="KeyF"]');
  s = await pstate();
  check('F 上车：riding=true', s.riding === true && s.bikeType === 'scooter', `riding=${s.riding} bike=${s.bikeType}`);
  // 推摇杆油门 1.2s
  await page.mouse.move(scx, scy);
  await page.mouse.down();
  await page.mouse.move(scx, scy - maxR * 0.98, { steps: 4 });
  await sleep(1200);
  s = await pstate();
  const kmhUp = s.kmh;
  check('骑行中摇杆前推 = 油门：车速 > 15 km/h', s.riding && kmhUp > 15, `kmh=${kmhUp}`);
  // 左推转向：heading/yaw 应变化（yaw=heading+π）
  const yawR0 = s.yaw;
  await page.mouse.move(scx - maxR * 0.9, scy - maxR * 0.6, { steps: 4 });
  await sleep(600);
  s = await pstate();
  check('骑行中摇杆左推 = 转向：yaw 变化', Math.abs(s.yaw - yawR0) > 0.05, `yaw ${yawR0} → ${s.yaw}`);
  await page.screenshot({ path: path.join(outDir, 'mobile_riding.png') });
  await page.mouse.up();
  await sleep(200);
  await tapBtn('[data-tap="KeyH"]').catch(() => {});
  await tapBtn('[data-tap="KeyV"]');
  s = await pstate();
  check('V 视角循环：tpp → fpp', s.viewMode === 'fpp', `viewMode=${s.viewMode}`);
  await tapBtn('[data-tap="KeyV"]');
  await tapBtn('[data-tap="KeyV"]');
  s = await pstate();
  check('V 连按回到 tpp', s.viewMode === 'tpp', `viewMode=${s.viewMode}`);
  await tapBtn('#touch-aerial');
  s = await pstate();
  const a1 = s.aerial;
  await tapBtn('#touch-aerial');
  s = await pstate();
  check('「飞行 / 降落」切换 aerial', a1 === true && s.aerial === false, `aerial ${a1} → ${s.aerial}`);
  // 下车（如果还在车上）以便后续
  if (s.riding) { await tapBtn('[data-tap="KeyF"]'); }

  // ⑥ 设置面板开合
  await tapBtn('#touch-menu-btn');
  let m = await ev(() => ({ open: document.body.classList.contains('touch-menu-open'), disp: getComputedStyle(document.getElementById('hud-top-right')).display }));
  check('点「设置」：桌面 HUD 面板弹出', m.open && m.disp !== 'none', JSON.stringify(m));
  await page.screenshot({ path: path.join(outDir, 'mobile_menu.png') });
  await tapBtn('#touch-menu-btn');
  m = await ev(() => ({ open: document.body.classList.contains('touch-menu-open'), disp: getComputedStyle(document.getElementById('hud-top-right')).display }));
  check('再点「收起」：面板隐藏', !m.open && m.disp === 'none', JSON.stringify(m));

  const st = await ev(() => window.__BENXI_DEBUG__.getStats());
  const runtimeErrors = st.errors || [];
  check('0 个浏览器 console/page error', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  check('0 个运行时 debug error', runtimeErrors.length === 0, JSON.stringify(runtimeErrors.slice(0, 3)));
  console.log('stats', JSON.stringify({ triangles: st.triangles, calls: st.calls }));
  await ctx.close();
} catch (e) {
  console.error('FATAL', e);
  results.push({ name: 'harness', ok: false, detail: String(e) });
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(outDir, 'touch_report.json'), JSON.stringify({ at: new Date().toISOString(), total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log(`\nRESULT ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
