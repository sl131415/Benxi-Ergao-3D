import fs from 'node:fs';
import { chromium } from 'playwright-core';

const EDGE_PATH = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const URL = 'http://127.0.0.1:3880/';

const TESTS = [
  {
    name: '1. 地下完整大循环（校门外南口→-2F食堂·篮球馆→内部大楼梯→-1F艺术中心→跑道北口）',
    waypoints: [
      { u: 4.5, v: 127.5, y: 0.16 },
      { u: 4.5, v: 114.5 },
      { u: 18, v: 95 },
      { u: 45, v: 92 },
      { u: 45, v: 70.5 },
      { u: 45, v: 66.5 },
      { u: 30, v: 46 },
      { u: 30, v: 26 },
      { u: 16, v: 26 },
      { u: 16, v: 30.5 },
      { u: 16, v: 43.5 },
    ],
    check: (r) => r.ok && r.minY <= -7.9 && r.endPos.y >= 0.1,
  },
  {
    name: '2. 南主校门出校进富虹·太子城二期南社区',
    waypoints: [
      { u: 48, v: 116, y: 0.16 },
      { u: 84, v: 134 },
      { u: 84, v: 145 },
      { u: 84, v: 155 },
      { u: 84, v: 168 },
      { u: 76, v: 178 },
    ],
    check: (r) => r.ok,
  },
  {
    name: '3. 东临街门出校→斑马线→进入二高文具小卖部→社区大通道→富虹·太子城东社区',
    waypoints: [
      { u: 114, v: 67, y: 0.16 },
      { u: 130, v: 67 },
      { u: 140, v: 67 },
      { u: 150, v: 67 },
      { u: 150, v: 80 },
      { u: 150, v: 106 },
      { u: 148, v: 106 },
      { u: 163, v: 106 },
      { u: 153, v: 106 },
      { u: 153, v: 70 },
      { u: 164, v: 70 },
      { u: 196, v: 74 },
    ],
    check: (r) => r.ok,
  },
  {
    name: '4. PUBG 教学楼 1F 走廊→高三(13)班门洞→教室内部→退出走廊',
    waypoints: [
      { u: 80.4, v: 61.5, y: 0.16 },
      { u: 80.4, v: 68 },
      { u: 86.0, v: 68 },
      { u: 80.4, v: 68 },
      { u: 80.4, v: 61.5 },
    ],
    check: (r) => r.ok,
  },
  {
    name: '5. 非校门围墙确实有实体碰撞（不穿墙）',
    waypoints: [
      { u: 55, v: 136, y: 0.16 },
      { u: 55, v: 145 },
    ],
    check: (r) => r.blockedSteps > 0,
  },
];

async function main() {
  if (!EDGE_PATH) throw new Error('未找到 msedge.exe');
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--headless=new', '--no-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready && window.__BENXI_DEBUG__?.testWalkPath), undefined, { timeout: 150000 });

    let passed = 0;
    for (const t of TESTS) {
      const res = await page.evaluate((wps) => window.__BENXI_DEBUG__.testWalkPath(wps), t.waypoints);
      const ok = t.check(res);
      if (ok) passed++;
      console.log(`${ok ? 'PASS' : 'FAIL'} | ${t.name} | ${JSON.stringify(res)}`);
    }
    console.log(`\nSUMMARY: ${passed}/${TESTS.length} passed`);
    if (passed !== TESTS.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[VerifyPaths] FATAL:', err);
  process.exit(1);
});
