// 区間2・操作の入力（2026-11-24）。キー（WASD・矢印・Space・V・Enter）、2回押しのダッシュ、スマホのボタン、操作の説明。
// ここは「何が押されているか」だけを持つ。主人公をどう動かすか・カメラは app.js の「操作」の囲み。
// キーを横取りするのは #town が開いて街を歩ける間だけ（文字の入力欄は無い）。

// 指の太さの所（スマホ）：ボタンを出し、遠い札を畳む
export const COARSE_Q = '(pointer: coarse), (max-width: 600px)';
const params = new URLSearchParams(location.search);
export const PAD_FORCE = params.get('pad') === '1';
export const START_VIEW = params.get('view') === 'first' ? 'first' : 'third';

// 主人公の歩くコマ（親が描いた3向き×4コマ → tools/prep_hero_walk.py で WebP に。どれも頭から足まで 300px）。
// 順はどれも「右足が前・そろう（通過）・左足が前・そろう（通過）」。止まっている時は idle（そろう）。
// 画面の上で奥へ進む時は back、左右へは side（左は左右反転）、手前へは front。
const HW = (name, w, footX) => ({ frames: [1, 2, 3, 4].map((i) => `town/assets/hero/${name}_${i}.webp`), w, h: 300, foot: [footX, 300], idle: 1 });
export const HERO_WALK = {
  back: HW('walk', 121, 60.6), // ChatGPT ブラウザ版（後ろ姿）
  side: HW('side', 191, 95.6), // 右へ歩く横向き（GPT Image 2.6 版）
  front: HW('front', 113, 56.7), // こちらへ歩く正面（GPT Image 2.6 版）
};

const DIR_KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};
const DASH_MS = 300;

export class Controls {
  constructor(root, ctl, { onJump, onView, onEnter, onInput }) {
    this.root = root; this.ctl = ctl;
    this.cb = { onJump, onView, onEnter, onInput };
    this.held = { up: new Set(), down: new Set(), left: new Set(), right: new Set() };
    this.dash = false;
    this.lastUpT = -1e9;
    this.mq = matchMedia(COARSE_Q);
    this.buildPad();
    this.updatePad();
    this.mq.addEventListener?.('change', () => this.updatePad());
    this.kd = (e) => this.onKey(e, true);
    this.ku = (e) => this.onKey(e, false);
    document.addEventListener('keydown', this.kd);
    document.addEventListener('keyup', this.ku);
    addEventListener('blur', () => this.clear());
  }

  // 街を歩ける間だけ（開く途中・中の場面・閉じる途中は動かさない）
  active() { return ['town', 'walking', 'arrived'].includes(this.ctl.state); }
  open() { return !['closed', 'closing'].includes(this.ctl.state); }

  onKey(e, down) {
    if (!this.open()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = DIR_KEYS[e.code] ? e.code : DIR_KEYS[e.key] ? e.key : null;
    if (code) {
      const dir = DIR_KEYS[code];
      if (down) {
        if (!this.active()) return;
        e.preventDefault();
        if (!e.repeat) this.press(dir, code, e.timeStamp);
      } else {
        this.release(dir, code);
      }
      return;
    }
    if (e.code === 'Space' || e.key === ' ') {
      if (!this.active() && down) return;
      if (e.target && e.target.tagName === 'A') return; // リンクの上はそのまま
      e.preventDefault(); // 札（button）の上でも、Space は跳ぶ（札は Enter で歩く）
      if (down && !e.repeat) this.cb.onJump?.();
      return;
    }
    if (!down || e.repeat) return;
    if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') {
      if (!this.active()) return;
      e.preventDefault();
      this.cb.onView?.();
      return;
    }
    if (e.key === 'Enter') {
      // 札・リンク・ボタンにフォーカスがある時は、そのもの（札なら歩く）。無い時は、着いている行き先へ入る
      const t = document.activeElement;
      if (t && t !== document.body && t.matches && t.matches('button, a[href]')) return;
      if (this.active()) this.cb.onEnter?.();
    }
  }

  // t：押した時刻（イベントの timeStamp。重いコマで処理が遅れても、本人が押した間隔で 2回押しを見る）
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
    this.dash = false;
    this.root.querySelectorAll('.town-pad-btn.is-on').forEach((b) => b.classList.remove('is-on'));
  }

  // 前後（+ が前）・左右（+ が右）・走るか
  input() {
    const h = this.held;
    const f = (h.up.size ? 1 : 0) - (h.down.size ? 1 : 0);
    const s = (h.right.size ? 1 : 0) - (h.left.size ? 1 : 0);
    return { f, s, any: !!(f || s), dash: this.dash && h.up.size > 0 };
  }

  hasPad() { return PAD_FORCE || this.mq.matches; }

  updatePad() {
    const on = this.hasPad();
    this.root.classList.toggle('has-pad', on);
    const help = this.root.querySelector('.town-help');
    if (help) {
      help.textContent = '';
      const lines = on
        ? ['◀▲▼▶で歩く・▲2回で走る・ドラッグで見回す']
        : ['札を押すとそこへ歩く（Tab で選んで Enter）', 'WASD・矢印で歩く／2回押しで走る／Space で跳ぶ／ドラッグで見回す／V で視点'];
      for (const t of lines) { const s = document.createElement('span'); s.className = 'town-help-line'; s.textContent = t; help.append(s); }
    }
  }

  buildPad() {
    if (this.root.querySelector('.town-pad')) return;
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
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.active()) this.cb.onJump?.(); });
    jump.addEventListener('click', (e) => { if (e.detail === 0 && this.active()) this.cb.onJump?.(); }); // キーボードで押した時
    const view = document.createElement('button');
    view.type = 'button'; view.className = 'town-view'; view.textContent = '視点';
    view.addEventListener('click', () => { if (this.active()) this.cb.onView?.(); });
    for (const b of [jump, view]) b.addEventListener('contextmenu', (e) => e.preventDefault());
    act.append(jump, view);
    // フォーカスを回す順（main.js）が「最後＝地図に戻る」のままになるよう、札の後ろ・中の場面の前に置く
    const room = this.root.querySelector('.town-room');
    this.root.insertBefore(pad, room);
    this.root.insertBefore(act, room);
    this.viewBtn = view;
  }

  // 押している間だけ動く（指を離す・外れる・取り消しで止まる）
  hold(b, dir) {
    const on = (e) => {
      e.preventDefault();
      if (!this.active()) return;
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

  setView(v) { if (this.viewBtn) this.viewBtn.setAttribute('aria-pressed', v === 'first' ? 'true' : 'false'); }
}
