import type { PlayerController } from '../player/controller';

/**
 * 手机触屏控制层（v0.15）
 * ------------------------------------------------------------------------------------
 * · 左下虚拟摇杆：Pointer Events（支持多指：左手推杆 + 右手拖屏幕转视角互不打断）
 *     - 模拟量：轻推慢走，推满全速；步行时推满（>0.9）自动按住 Shift 奔跑
 *     - 骑行/驾车：前推油门、后拉刹车/倒车、左右转向（controller.setVirtualMove）
 * · 右下按钮：互动 E（大）/ 跳 Space / 上下车 F / 换车 Q / 视角 V / 喇叭 H / 飞行切换
 *     - 一次性动作用合成 KeyboardEvent(code) 派发，与 main.ts / controller.ts / storySystem.ts 的键盘逻辑完全同一套
 *       （对话推进 E、选项点击、任务重来 T 仍走原有 DOM/键盘，不另写规则）
 * · 视角：屏幕空白处直接拖拽 → 由 PlayerController 既有的 canvas pointer 逻辑处理；这里只补 touch-action:none
 * · 音频：任何触点按下即调用 controller.unlockAudio()，满足浏览器「首次手势」解锁 AudioContext
 * · 启用条件：(pointer: coarse) 或 'ontouchstart' in window（可被 ?touch=1 强制开启 / ?touch=0 关闭）；桌面键鼠不受影响。
 *   调试：?touch=1 强制开、?touch=0 强制关。
 */

export interface TouchControlsHandle {
  getState: () => {
    enabled: boolean;
    vector: { x: number; y: number };
    sprint: boolean;
    manualSprint: boolean;
    autoSprint: boolean;
    aerial: boolean;
    riding: boolean;
    buttons: string[];
    menuOpen: boolean;
  };
  destroy: () => void;
}

function pressKey(code: string, holdMs = 70): void {
  const init: KeyboardEventInit = { code, key: code, bubbles: true, cancelable: true };
  window.dispatchEvent(new KeyboardEvent('keydown', init));
  window.setTimeout(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', init));
  }, holdMs);
}

export function initTouchControls(controller: PlayerController): TouchControlsHandle | null {
  const q = new URLSearchParams(window.location.search);
  const param = q.get('touch');
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const enabled = param === '1' ? true : param === '0' ? false : coarse || 'ontouchstart' in window;
  if (!enabled) return null;

  document.body.classList.add('touch-mode');

  const root = document.createElement('div');
  root.id = 'touch-ui';
  root.setAttribute('aria-label', '触屏操作层');
  root.innerHTML = [
    '<div id="touch-stick" class="touch-stick" role="application" aria-label="虚拟摇杆：推动移动">',
    '  <span class="touch-stick-arrow up">▲</span><span class="touch-stick-arrow down">▼</span>',
    '  <span class="touch-stick-arrow left">◀</span><span class="touch-stick-arrow right">▶</span>',
    '  <div id="touch-knob" class="touch-knob"></div>',
    '</div>',
    '<button type="button" id="touch-menu-btn" class="touch-menu-btn" aria-label="显示或隐藏设置面板">☰ 设置</button>',
    '<div id="touch-actions">',
    '  <div class="touch-row touch-row-sub">',
    '    <button type="button" class="touch-btn" data-tap="KeyQ" aria-label="换车 Q"><b>换车</b><i>Q</i></button>',
    '    <button type="button" class="touch-btn" data-tap="KeyF" aria-label="上下车 F"><b>上下车</b><i>F</i></button>',
    '    <button type="button" class="touch-btn" data-tap="KeyV" aria-label="切换视角 V"><b>视角</b><i>V</i></button>',
    '    <button type="button" class="touch-btn" id="touch-aerial" aria-label="切换步行或飞行"><b>飞行</b><i>MODE</i></button>',
    '  </div>',
    '  <div class="touch-row touch-row-main">',
    '    <button type="button" class="touch-btn" id="touch-sprint" aria-label="按住冲刺"><b>冲刺</b><i>SHIFT</i></button>',
    '    <button type="button" class="touch-btn" data-tap="Space" aria-label="跳跃或滑翔 Space"><b>跳</b><i>SPACE</i></button>',
    '    <button type="button" class="touch-btn touch-btn-big" data-tap="KeyE" aria-label="互动 E"><b>互动</b><i>E</i></button>',
    '    <button type="button" class="touch-btn" data-tap="KeyH" aria-label="按喇叭 H"><b>喇叭</b><i>H</i></button>',
    '  </div>',
    '</div>',
  ].join('\n');
  document.body.appendChild(root);

  const unlock = () => {
    try { controller.unlockAudio(); } catch { /* 音频不可用时静默 */ }
  };

  // ---------- 右下按钮 ----------
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('.touch-btn'));
  const buttonCodes: string[] = [];
  for (const btn of buttons) {
    const code = btn.dataset.tap || '';
    if (code) buttonCodes.push(code);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      unlock();
      btn.classList.add('pressed');
      window.setTimeout(() => btn.classList.remove('pressed'), 130);
      try { navigator.vibrate?.(8); } catch { /* ignore */ }
      if (code) {
        pressKey(code);
      } else if (btn.id === 'touch-aerial') {
        controller.setAerial(!controller.isAerial);
        syncAerial();
      }
    });
    // 防止触屏长按触发浏览器右键/选择，也防止 pointerup 落到 canvas 上误触视角
    btn.addEventListener('pointerup', (e) => e.preventDefault());
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  const aerialBtn = document.getElementById('touch-aerial') as HTMLButtonElement;
  const syncAerial = () => {
    const on = controller.isAerial;
    aerialBtn.classList.toggle('on', on);
    const b = aerialBtn.querySelector('b');
    if (b) b.textContent = on ? '降落' : '飞行';
  };
  syncAerial();

  // ---------- 设置面板开关（手机上默认收起占大半屏的桌面 HUD 右上角面板） ----------
  const menuBtn = document.getElementById('touch-menu-btn') as HTMLButtonElement;
  menuBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    unlock();
    const open = document.body.classList.toggle('touch-menu-open');
    menuBtn.classList.toggle('on', open);
    menuBtn.textContent = open ? '✕ 收起' : '☰ 设置';
  });

  // ---------- 左下虚拟摇杆 ----------
  const stick = document.getElementById('touch-stick') as HTMLDivElement;
  const knob = document.getElementById('touch-knob') as HTMLDivElement;
  let stickPid: number | null = null;
  let sprintOn = false;
  let autoSprint = false;
  let manualSprint = false;

  // 推满摇杆自动奔跑 + 右侧「冲刺」按钮按住强制 Shift，两路来源解耦：松开任一路只撤掉自己那一路
  const applySprint = () => {
    const on = autoSprint || manualSprint;
    if (on === sprintOn) return;
    sprintOn = on;
    const init: KeyboardEventInit = { code: 'ShiftLeft', key: 'Shift', bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', init));
  };

  const sprintBtn = document.getElementById('touch-sprint') as HTMLButtonElement;
  const setManualSprint = (on: boolean) => {
    manualSprint = on;
    sprintBtn.classList.toggle('on', on);
    applySprint();
  };
  sprintBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    unlock();
    try { sprintBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    setManualSprint(true);
  });
  const endManualSprint = (e: PointerEvent) => {
    e.preventDefault();
    setManualSprint(false);
  };
  sprintBtn.addEventListener('pointerup', endManualSprint);
  sprintBtn.addEventListener('pointercancel', endManualSprint);
  sprintBtn.addEventListener('lostpointercapture', () => setManualSprint(false));
  sprintBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  const applyStick = (e: PointerEvent) => {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const maxR = rect.width * 0.33;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx *= maxR / len; dy *= maxR / len; }
    knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    // 屏幕坐标 → 摇杆坐标：y 向上 = 向前。死区 0.14，之后线性映射到 0..1
    let nx = dx / maxR;
    let ny = -dy / maxR;
    const mag = Math.hypot(nx, ny);
    const DEAD = 0.14;
    if (mag <= DEAD) {
      nx = 0;
      ny = 0;
    } else {
      const k = Math.min(1, (mag - DEAD) / (1 - DEAD)) / mag;
      nx *= k;
      ny *= k;
    }
    controller.setVirtualMove(nx, ny);
    // 步行 / 滑翔时推满自动奔跑；骑行用模拟量控制油门，自动那一路不触发 Shift（手动冲刺按钮仍可按住）
    autoSprint = mag > 0.9 && !controller.isRiding && !controller.isAerial;
    applySprint();
  };

  const resetStick = () => {
    stickPid = null;
    stick.classList.remove('active');
    knob.style.transform = 'translate(0px, 0px)';
    controller.setVirtualMove(0, 0);
    autoSprint = false;
    applySprint();
  };

  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    unlock();
    stickPid = e.pointerId;
    try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    stick.classList.add('active');
    applyStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPid) return;
    e.preventDefault();
    applyStick(e);
  });
  const onStickEnd = (e: PointerEvent) => {
    if (e.pointerId !== stickPid) return;
    resetStick();
  };
  stick.addEventListener('pointerup', onStickEnd);
  stick.addEventListener('pointercancel', onStickEnd);
  stick.addEventListener('lostpointercapture', onStickEnd);
  stick.addEventListener('contextmenu', (e) => e.preventDefault());

  // 页面切后台 / 锁屏时清空摇杆，避免角色一直往前走
  const onVisibility = () => {
    if (document.hidden) resetStick();
  };
  const onBlur = () => resetStick();
  window.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onBlur);

  // 任何触点按下都顺手解锁音频（首次手势限制）
  const onGlobalDown = () => unlock();
  window.addEventListener('pointerdown', onGlobalDown, { capture: true, passive: true });

  const stateTimer = window.setInterval(() => {
    // 键盘 / 点击 HUD 也可能改变飞行状态，按钮文字保持同步
    syncAerial();
  }, 400);

  return {
    getState: () => ({
      enabled: true,
      vector: controller.getVirtualMove(),
      sprint: sprintOn,
      manualSprint,
      autoSprint,
      aerial: controller.isAerial,
      riding: controller.isRiding,
      buttons: buttonCodes,
      menuOpen: document.body.classList.contains('touch-menu-open'),
    }),
    destroy: () => {
      window.clearInterval(stateTimer);
      window.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onGlobalDown, { capture: true } as EventListenerOptions);
      resetStick();
      root.remove();
      document.body.classList.remove('touch-mode', 'touch-menu-open');
    },
  };
}
