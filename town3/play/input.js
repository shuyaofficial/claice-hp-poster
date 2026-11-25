// 区間3・担当B：入力（キー・2回押しのダッシュ・Shift・スマホの十字のボタン・画面のドラッグ・ホイール・つまむ・タップ）。2026-11-24。
// 区間2の src/town/controls.js の作り方を引き継ぐ（押した時刻は timeStamp で見る・押しっぱなしは窓が外れたら解く・ボタンは押している間だけ）。
// キーを横取りするのは enabled の間だけ（#town が開いて、街を歩ける間）。修飾キー付きは触らない。

export const COARSE_Q = '(pointer: coarse), (max-width: 600px)';
const DIR_KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};
const DASH_MS = 300;
const DRAG_PX = 6;

export class Input {
  constructor(root, canvas, cb) {
    this.root = root; this.canvas = canvas; this.cb = cb; // cb: {onJump, onView, onEnter, onInput, onRotate(dx,dy), onZoom(k), onTap(x,y)}
    this.enabled = false;
    this.held = { up: new Set(), down: new Set(), left: new Set(), right: new Set() };
    this.shift = false;
    this.dash = false;
    this.lastUpT = -1e9;
    this.ptrs = new Map();
    this.pinch = 0;
    let force = false;
    try { force = new URLSearchParams(location.search).get('pad') === '1'; } catch { /* */ }
    this.padForce = force;
    this.mq = matchMedia(COARSE_Q);
    this.kd = (e) => this.onKey(e, true);
    this.ku = (e) => this.onKey(e, false);
    this.blur = () => this.clear();
    this.mqc = () => this.updatePad();
    document.addEventListener('keydown', this.kd);
    document.addEventListener('keyup', this.ku);
    addEventListener('blur', this.blur);
    this.mq.addEventListener?.('change', this.mqc);
    this.bindPointer();
    this.buildPad();
    this.updatePad();
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) this.clear();
  }

  onKey(e, down) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.shift = down && this.enabled; return; }
    const code = DIR_KEYS[e.code] ? e.code : DIR_KEYS[e.key] ? e.key : null;
    if (code) {
      const dir = DIR_KEYS[code];
      if (down) {
        if (!this.enabled) return;
        e.preventDefault();
        if (!e.repeat) this.press(dir, code, e.timeStamp);
      } else this.release(dir, code);
      return;
    }
    if (!this.enabled) return;
    if (e.code === 'Space' || e.key === ' ') {
      if (e.target && e.target.tagName === 'A') return; // リンクの上はそのまま
      e.preventDefault(); // 札（button）の上でも Space は跳ぶ（札は Enter で歩く）
      if (down && !e.repeat) this.cb.onJump?.();
      return;
    }
    if (!down || e.repeat) return;
    if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') { e.preventDefault(); this.cb.onView?.(); return; }
    if (e.key === 'Enter') {
      const t = document.activeElement;
      if (t && t !== document.body && t.matches && t.matches('button, a[href], input, textarea, select')) return;
      this.cb.onEnter?.();
    }
  }

  press(dir, src, t) {
    const s = this.held[dir];
    const was = s.size > 0;
    s.add(src);
    if (dir === 'up' && !was) {
      const now = t || performance.now();
      if (now - this.lastUpT <= DASH_MS) this.dash = true; // 300ms 以内に2回（2回目を押したまま）
      this.lastUpT = now;
    }
    this.cb.onInput?.();
  }

  release(dir, src) {
    const s = this.held[dir];
    s.delete(src);
    if (dir === 'up' && s.size === 0) this.dash = false;
  }

  clear() {
    for (const s of Object.values(this.held)) s.clear();
    this.dash = false; this.shift = false;
    this.root?.querySelectorAll('.town-pad-btn.is-on').forEach((b) => b.classList.remove('is-on'));
  }

  // 前後（+ が前）・左右（+ が右）・走るか
  state() {
    const h = this.held;
    const f = (h.up.size ? 1 : 0) - (h.down.size ? 1 : 0);
    const s = (h.right.size ? 1 : 0) - (h.left.size ? 1 : 0);
    const any = !!(f || s);
    return { f, s, any, run: any && ((this.dash && h.up.size > 0) || this.shift) };
  }

  // ── 画面のドラッグ（視点）・ホイール（寄る・引く）・2本指でつまむ・タップ（押した所へ歩く）──
  bindPointer() {
    const c = this.canvas;
    if (!c) return;
    c.style.touchAction = 'none';
    this.pd = (e) => {
      if (!this.enabled) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      try { c.setPointerCapture(e.pointerId); } catch { /* 合成のイベント */ }
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, drag: false, t: e.timeStamp });
      if (this.ptrs.size === 2) this.pinch = this.pinchDist();
    };
    this.pm = (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p || !this.enabled) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (!p.drag && Math.hypot(p.x - p.x0, p.y - p.y0) > DRAG_PX) p.drag = true;
      if (this.ptrs.size >= 2) {
        const d = this.pinchDist();
        if (this.pinch > 0 && d > 0) this.cb.onZoom?.(this.pinch / d);
        this.pinch = d;
        for (const q of this.ptrs.values()) q.drag = true;
        return;
      }
      if (p.drag) { e.preventDefault?.(); this.cb.onRotate?.(dx, dy); }
    };
    this.pu = (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) this.pinch = 0;
      if (!this.enabled || e.type === 'pointercancel') return;
      if (!p.drag && this.ptrs.size === 0) this.cb.onTap?.(e.clientX, e.clientY);
    };
    this.wh = (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      this.cb.onZoom?.(Math.exp(Math.max(-1, Math.min(1, d * 0.0012))));
    };
    c.addEventListener('pointerdown', this.pd);
    c.addEventListener('pointermove', this.pm);
    c.addEventListener('pointerup', this.pu);
    c.addEventListener('pointercancel', this.pu);
    c.addEventListener('wheel', this.wh, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  pinchDist() {
    const a = [...this.ptrs.values()];
    return a.length < 2 ? 0 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
  }

  // ── スマホの十字のボタン（区間2と同じ DOM：.town-pad・button.town-pad-btn[data-dir]・button.town-jump・button.town-view）──
  hasPad() { return this.padForce || this.mq.matches; }

  updatePad() {
    this.root?.classList.toggle('has-pad', this.hasPad());
  }

  buildPad() {
    const root = this.root;
    if (!root || root.querySelector('.town-pad')) { this.viewBtn = root?.querySelector('.town-view'); return; }
    const pad = document.createElement('div');
    pad.className = 'town-pad';
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', '移動のボタン（押している間だけ歩く）');
    const names = { up: '前へ', left: '左へ', right: '右へ', down: '後ろへ' };
    for (const dir of ['up', 'left', 'right', 'down']) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'town-pad-btn'; b.dataset.dir = dir; b.tabIndex = -1;
      b.setAttribute('aria-label', names[dir]);
      this.hold(b, dir);
      pad.append(b);
    }
    const act = document.createElement('div');
    act.className = 'town-pad-act';
    const jump = document.createElement('button');
    jump.type = 'button'; jump.className = 'town-jump'; jump.textContent = '跳ぶ';
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.enabled) this.cb.onJump?.(); });
    jump.addEventListener('click', (e) => { if (e.detail === 0 && this.enabled) this.cb.onJump?.(); }); // キーボードで押した時
    const view = document.createElement('button');
    view.type = 'button'; view.className = 'town-view'; view.textContent = '視点';
    view.setAttribute('aria-pressed', 'false');
    view.addEventListener('click', () => { if (this.enabled) this.cb.onView?.(); });
    for (const b of [jump, view]) b.addEventListener('contextmenu', (e) => e.preventDefault());
    act.append(jump, view);
    // Tab の輪の最後が「地図に戻る」のままになるよう、中の場面（.town-room）の前に置く
    const room = root.querySelector('.town-room');
    if (room) { root.insertBefore(pad, room); root.insertBefore(act, room); } else root.append(pad, act);
    this.viewBtn = view;
    this.built = [pad, act];
  }

  hold(b, dir) {
    const on = (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      try { b.setPointerCapture(e.pointerId); } catch { /* 合成のイベント */ }
      b.classList.add('is-on');
      this.press(dir, 'p' + e.pointerId, e.timeStamp);
    };
    const off = (e) => { b.classList.remove('is-on'); this.release(dir, 'p' + e.pointerId); };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setView(v) { this.viewBtn?.setAttribute('aria-pressed', v === 'first' ? 'true' : 'false'); }

  dispose() {
    document.removeEventListener('keydown', this.kd);
    document.removeEventListener('keyup', this.ku);
    removeEventListener('blur', this.blur);
    this.mq.removeEventListener?.('change', this.mqc);
    const c = this.canvas;
    if (c) {
      c.removeEventListener('pointerdown', this.pd); c.removeEventListener('pointermove', this.pm);
      c.removeEventListener('pointerup', this.pu); c.removeEventListener('pointercancel', this.pu);
      c.removeEventListener('wheel', this.wh);
    }
    this.built?.forEach((el) => el.remove());
  }
}
