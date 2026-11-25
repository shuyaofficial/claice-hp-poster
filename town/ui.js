// 行き先の札（HTML の button。文字を絵に焼かない）。重ならないように逃がし、画面の中に収める。
// 区間2（操作）：札の並び（Tab の順）は固定 business, education, photo, recruit, about。←→ は主人公の移動に使うので札は選ばない。
// PC は全部の札に文字。スマホ（指の太さの所・幅 600px 以下）だけ遠い札を畳む（押すか近づくと文字が出る）。
import { COARSE_Q, PAD_FORCE } from './controls.js';
export const LABEL_ORDER = ['business', 'education', 'photo', 'recruit', 'about'];
export class Labels {
  constructor(root, DEST, { onPick }) {
    this.root = root;
    this.mq = matchMedia(COARSE_Q);
    DEST = LABEL_ORDER.map((id) => DEST.find((d) => d.id === id)).filter(Boolean);
    this.box = root.querySelector('.town-labels');
    this.box.textContent = '';
    this.box.hidden = true;
    this.tags = {};
    this.order = DEST.map((d) => d.id);
    for (const d of DEST) {
      const tag = document.createElement('div');
      tag.className = 'town-tag';
      tag.dataset.id = d.id;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'town-label'; b.dataset.id = d.id;
      const tx = document.createElement('span'); tx.className = 'town-label-text'; tx.textContent = d.label;
      b.append(tx);
      b.title = d.label; // 小札の時も、指を乗せると名前が出る
      b.addEventListener('click', () => onPick(d.id));
      const go = document.createElement('a');
      go.className = 'town-go'; go.href = d.href; go.hidden = true; go.dataset.id = d.id;
      go.textContent = 'このページへ';
      go.setAttribute('aria-label', d.label + 'のページへ');
      tag.append(b, go);
      this.box.append(tag);
      this.tags[d.id] = { tag, b, go, w: 0, h: 0 };
    }
    // 札は Tab／Shift+Tab で選び Enter で歩く（ボタンそのもの）。区間1の「←→ で札を選ぶ」はやめた（矢印は移動）
    this.last = null;
  }

  sortedIds() { // 画面の左から右の順
    if (!this.last) return this.order;
    return [...this.last].sort((a, b) => a.x - b.x).map((p) => p.id);
  }

  focusFirst() { this.box.hidden = false; this.tags[this.order[0]].b.focus({ preventScroll: true }); }
  focus(id) { this.box.hidden = false; this.tags[id]?.b.focus({ preventScroll: true }); }

  arrive(id, show = true, focus = false) {
    for (const [k, t] of Object.entries(this.tags)) {
      const on = k === id && show && !(k === 'business' && !show);
      t.go.hidden = !on;
      t.tag.classList.toggle('is-here', k === id);
      t.w = 0; // 大きさが変わるので測り直す
      if (on && focus) t.go.focus({ preventScroll: true });
    }
  }

  place(list, W, H, target, state) {
    if (!list) { this.box.hidden = true; this.last = null; return; }
    this.box.hidden = false;
    const pad = this.root.classList.contains('has-pad');
    const compact = this.mq.matches || PAD_FORCE; // スマホだけ遠い札を畳む
    const M = 8, top = pad ? 92 : 56, bottom = pad ? 196 : 64; // スマホはボタン（左下・右下）と説明（上）を空ける
    const rs = list.map((p) => {
      const t = this.tags[p.id];
      // 直し1回目：遠い札（画面の外・後ろ・画面の上の帯の奥）は、文字を隠した小さな札＋向きの三角にする。
      // 行き先・着いた所・フォーカスのある札は文字を出す（文字はボタンの中に残るので、読み上げ・検査の名前は同じ）
      const keep = p.id === target || t.tag.classList.contains('is-here') || document.activeElement === t.b || document.activeElement === t.go;
      const off = p.z > 1 || p.x < 0 || p.x > W || p.y < top || p.y > H;
      const far = compact && !keep && (off || p.y < H * 0.2 || p.near === false); // スマホ：近い札（主人公から labelNear 以内）と行き先だけ文字。PC は全部文字
      if (far !== t.tag.classList.contains('is-far')) { t.tag.classList.toggle('is-far', far); t.w = 0; }
      if (far) {
        const dir = p.z > 1 ? 90 : p.y < top ? -90 : p.x < 0 ? 180 : p.x > W ? 0 : -90;
        t.tag.style.setProperty('--dir', dir + 'deg');
      }
      if (!t.w) { t.w = t.tag.offsetWidth; t.h = t.tag.offsetHeight; }
      const behind = p.z > 1;
      let x = p.x - t.w / 2, y = p.y - t.h - 4;
      if (behind) { y = H - t.h - M; }
      return { id: p.id, x, y, w: t.w, h: t.h, ax: p.x, ay: p.y };
    });
    // 重なりを逃がす：行き先（今の target）を先に置き、残りは望む位置から上下左右へずらして、空いている所に置く
    const clampR = (r) => { r.x = Math.max(M, Math.min(W - r.w - M, r.x)); r.y = Math.max(top, Math.min(H - r.h - bottom, r.y)); return r; };
    const hit = (a, b) => a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;
    const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 4) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + 4);
    const order = [...rs].sort((a, b) => (b.id === target) - (a.id === target) || a.y - b.y);
    const placed = [];
    for (const r of order) {
      clampR(r);
      const x0 = r.x, y0 = r.y;
      let best = null, bestCost = Infinity;
      for (let k = 0; k < 13 && bestCost > 0; k++) {
        const sy = k === 0 ? 0 : Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (r.h + 6);
        for (const sx of [0, r.w * 0.55 + 6, -(r.w * 0.55 + 6)]) {
          const c = clampR({ ...r, x: x0 + sx, y: y0 + sy });
          const cost = placed.reduce((s, p) => s + area(c, p), 0);
          if (cost < bestCost) { bestCost = cost; best = c; if (!cost) break; }
        }
      }
      r.x = best.x; r.y = best.y;
      placed.push(r);
      void hit;
    }
    for (const r of rs) {
      const t = this.tags[r.id];
      t.tag.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px)`;
      t.tag.classList.toggle('is-target', r.id === target && state === 'walking');
    }
    this.last = rs;
  }

  rects() {
    return Object.entries(this.tags).filter(([, t]) => !this.box.hidden && t.b.offsetParent).map(([id, t]) => {
      const r = t.b.getBoundingClientRect();
      return { id, x: r.left, y: r.top, w: r.width, h: r.height };
    });
  }
}
