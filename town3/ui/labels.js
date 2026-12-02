// 区間3・中の場面と画面（担当C）：行き先の札。区間2の src/town/ui.js の Labels を引き継ぐ（文字・並び・フォーカス・畳み方は同じ）。
// 札は HTML の button（文字を絵に焼かない）。重ならないように逃がし、画面の中に収める。
// Tab の順は固定 business → education → photo → recruit → about。←→ は主人公の移動に使うので札は選ばない。
// PC は全部の札に文字。スマホ（指の太さの所・幅 600px 以下・?pad=1）だけ遠い札を畳む（押すか近づくと文字が出る）。
export const LABEL_ORDER = ['business', 'education', 'photo', 'recruit', 'about'];
export const COARSE_Q = '(pointer: coarse), (max-width: 600px)';
const PAD_FORCE = new URLSearchParams(location.search).get('pad') === '1';

export class Labels {
  constructor(root, dests, { onPick }) {
    this.root = root;
    this.mq = matchMedia(COARSE_Q);
    const list = LABEL_ORDER.map((id) => dests.find((d) => d.id === id)).filter(Boolean);
    let box = root.querySelector('.town-labels');
    if (!box) {
      box = document.createElement('div');
      box.className = 'town-labels';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', '行き先（押すと歩いていきます）');
      const ref = root.querySelector('.town-room') || null;
      root.insertBefore(box, ref);
    }
    this.box = box;
    box.textContent = '';
    box.hidden = true;
    this.tags = {};
    this.order = list.map((d) => d.id);
    for (const d of list) {
      const tag = document.createElement('div');
      tag.className = 'town-tag';
      tag.dataset.id = d.id;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'town-label'; b.dataset.id = d.id;
      const dot = document.createElement('span'); dot.className = 't3-dot'; dot.setAttribute('aria-hidden', 'true');
      const tx = document.createElement('span'); tx.className = 'town-label-text'; tx.textContent = d.label;
      b.append(dot, tx);
      b.title = d.label; // 小札の時も、指を乗せると名前が出る
      b.addEventListener('click', () => onPick(d.id));
      const go = document.createElement('a');
      go.className = 'town-go'; go.href = d.href; go.hidden = true; go.dataset.id = d.id;
      go.textContent = 'このページへ';
      go.setAttribute('aria-label', d.label + 'のページへ');
      tag.append(b, go);
      box.append(tag);
      this.tags[d.id] = { tag, b, go, w: 0, h: 0 };
    }
    this.last = null;
  }

  compact() { return this.mq.matches || PAD_FORCE; }

  sortedIds() { // 画面の左から右の順
    if (!this.last) return this.order;
    return [...this.last].sort((a, b) => a.x - b.x).map((p) => p.id);
  }

  focusFirst() { this.box.hidden = false; this.tags[this.order[0]]?.b.focus({ preventScroll: true }); }
  focus(id) { this.box.hidden = false; this.tags[id]?.b.focus({ preventScroll: true }); }

  // 着いた所：札を光らせ、札の下に一度「このページへ」（a.town-go）を出す。id=null で全部しまう
  arrive(id, show = true, focus = false) {
    for (const [k, t] of Object.entries(this.tags)) {
      const on = k === id && show;
      const shown = !t.go.hidden; // 既に出ている時は出し直さない（着いた知らせが2回来ると、紙の起き上がりが2回になる。2026-12-01）
      if (t.go.hidden === on) { t.go.hidden = !on; t.w = 0; } // 大きさが変わるので測り直す
      if (on && !shown) { t.go.classList.remove('is-pop'); void t.go.offsetWidth; t.go.classList.add('is-pop'); }
      t.tag.classList.toggle('is-here', k === id);
      if (on && focus) t.go.focus({ preventScroll: true });
    }
  }

  // list: [{id, x, y, z, near}]（x,y は画面の CSS px、z>1 は後ろ、near は主人公から近いか）。null で隠す
  place(list, W, H, target, state) {
    if (!list) { this.box.hidden = true; this.last = null; return; }
    this.box.hidden = false;
    const pad = this.root.classList.contains('has-pad');
    const compact = this.compact();
    const M = 8, top = pad ? 96 : 64, bottom = pad ? 200 : 72; // スマホは十字のボタン（左下・右下）と案内（上）を空ける
    const rs = list.map((p) => {
      const t = this.tags[p.id];
      if (!t) return null;
      // 遠い札（画面の外・後ろ・画面の上の帯の奥）は、文字を隠した小さな札＋向きの三角にする（スマホだけ）。
      // 行き先・着いた所・フォーカスのある札は文字を出す（文字はボタンの中に残るので、読み上げ・検査の名前は同じ）
      const keep = p.id === target || t.tag.classList.contains('is-here') || document.activeElement === t.b || document.activeElement === t.go;
      const off = p.z > 1 || p.x < 0 || p.x > W || p.y < top || p.y > H;
      const far = compact && !keep && (off || p.y < H * 0.2 || p.near === false);
      if (far !== t.tag.classList.contains('is-far')) { t.tag.classList.toggle('is-far', far); t.w = 0; }
      // PC（文字を出したまま）でも、画面の外・後ろの行き先は画面の端に寄せ、向きの三角を付ける（2026-11-24 本人の選択 Q5）
      const edge = !far && (p.z > 1 || p.x < 0 || p.x > W); // 奥（画面の上の帯）の札は文字のまま寄せるだけ。横の外と後ろだけに三角
      if (edge !== t.tag.classList.contains('is-off')) { t.tag.classList.toggle('is-off', edge); t.w = 0; }
      if (far || edge) {
        const dir = p.z > 1 ? 90 : p.x < 0 ? 180 : p.x > W ? 0 : -90; // 後ろ＝下・左の外＝左・右の外＝右・それ以外（上の帯の奥）＝上
        t.tag.style.setProperty('--dir', dir + 'deg');
      }
      if (!t.w) { t.w = t.tag.offsetWidth; t.h = t.tag.offsetHeight; }
      const behind = p.z > 1;
      const x = p.x - t.w / 2;
      let y = p.y - t.h - 4;
      if (behind) y = H - t.h - M;
      return { id: p.id, x, y, w: t.w, h: t.h };
    }).filter(Boolean);
    // 重なりを逃がす：行き先（今の target）を先に置き、残りは望む位置から上下左右へずらして、空いている所に置く
    const clampR = (r) => { r.x = Math.max(M, Math.min(W - r.w - M, r.x)); r.y = Math.max(top, Math.min(H - r.h - bottom, r.y)); return r; };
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
