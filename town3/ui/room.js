// 区間3・中の場面（担当C）：着いた行き先を、会社のホームページらしい「カード」で見せる。
// 画面いっぱいに絵を出さない。後ろの3Dの街はぼかして少し暗く見える上に、カード（角丸・余白・影）を出し、
// カードの中に層の奥行きの絵を額のように収める（マウスで少しだけ層がずれる。動きを減らす設定では止める）。
// 中身は見出し（行き先の名前）とボタン2つだけ：a.town-go「<札の文字>のページへ」（href は表のまま）／button.town-back「← 街に戻る」。
// 説明の文は足さない（区間1の本人の答え）。小見出しは札の文字の（ ）の中をそのまま使う。
// PC：カード（推し＝左右に分けたカード 'split'、比べ用＝額を上に置いたカード 'frame'）。スマホ（幅 600px 以下）：下から出るボトムシート。
// 層の絵は区間2の物（town/data/rooms.json・town/assets/rooms/<id>/）を、入る時にだけ読む（開いた時の 3MB の外）。

// 額の中で見せる所（元の絵 1536×1024 の px）。pc＝カードの額、sp＝スマホの横長の額。z は額いっぱいに収めた大きさからの寄り。
// fit:'contain' は絵の全体を紙の地の上に収める（挿絵の Photo）。
// スマホは本人の答え（区間2の選び方を「直したい」）から：研修室＝指さす手と後輩とPC／海の向こう＝手を振る3人と建物／
// クレイス＝真ん中の入口／広場＝全体。データセンターは建物の断面の全体。
export const ROOM_VIEW = {
  business: { pc: { x: 768, y: 540, z: 1.03 }, sp: { x: 720, y: 560, z: 1.12 } },
  education: { pc: { x: 768, y: 520, z: 1.03 }, sp: { x: 905, y: 560, z: 1.62 } },
  photo: { pc: { fit: 'contain', pad: 0.04 }, sp: { fit: 'contain', pad: 0.02 } },
  recruit: { pc: { x: 900, y: 520, z: 1.06 }, sp: { x: 1150, y: 600, z: 1.5 } },
  about: { pc: { x: 768, y: 520, z: 1.03 }, sp: { x: 768, y: 600, z: 1.55 } },
};
const IMG_W = 1536, IMG_H = 1024;
const SHEET_Q = '(max-width: 600px)';

export function motionStill(root) {
  let off = false;
  try { off = localStorage.getItem('claice-motion') === 'off'; } catch { /* 保存できない環境 */ }
  if (window.claiceMotion && window.claiceMotion.paused) off = true;
  return off || matchMedia('(prefers-reduced-motion: reduce)').matches || !!(root && root.classList.contains('is-still'));
}

export class Room {
  constructor(root, dests, { onBack, layout = 'split', roomsUrl } = {}) {
    this.root = root;
    this.dests = dests;
    this.onBack = onBack;
    this.roomsUrl = roomsUrl; // 既定は 'town/data/rooms.json'（下の prep で文字列のまま書く）
    this.sheetMq = matchMedia(SHEET_Q);
    this.isOpen = false; this.id = null; this.p = null;
    this.arts = new Map(); // id → {el, R, ready:Promise}
    this.build(layout);
  }

  // ---------- DOM（.town-room の中は作り直す。区間2の断片をそのまま使っても、無くても動く） ----------
  build(layout) {
    let room = this.root.querySelector('.town-room');
    if (!room) { room = document.createElement('div'); room.className = 'town-room'; this.root.append(room); }
    room.hidden = true;
    room.textContent = '';
    room.classList.add('t3-room');
    room.dataset.layout = layout;
    room.setAttribute('role', 'dialog');
    room.setAttribute('aria-modal', 'true');
    room.setAttribute('aria-labelledby', 't3-room-title');
    room.innerHTML = `
      <div class="t3-scrim"></div>
      <section class="t3-card">
        <div class="t3-grip" aria-hidden="true"></div>
        <figure class="t3-frame" aria-hidden="true"></figure>
        <div class="t3-copy">
          <p class="t3-kicker"></p>
          <h2 class="t3-title town-room-kicker" id="t3-room-title"></h2>
          <div class="t3-actions">
            <a class="town-go town-go-room" href="business/index.html"></a>
            <button type="button" class="town-back">← 街に戻る</button>
          </div>
        </div>
      </section>`;
    this.el = room;
    this.card = room.querySelector('.t3-card');
    this.frame = room.querySelector('.t3-frame');
    this.kicker = room.querySelector('.t3-kicker');
    this.title = room.querySelector('.t3-title');
    this.go = room.querySelector('a.town-go');
    this.back = room.querySelector('button.town-back');
    this.back.addEventListener('click', () => this.goBack());
    room.querySelector('.t3-scrim').addEventListener('click', () => this.goBack());
    // 層の視差：マウスだけ（指では動かさない）。動きを減らす設定では止める
    room.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !this.art || motionStill(this.root)) return;
      const r = this.frame.getBoundingClientRect();
      const k = (v) => Math.max(-1, Math.min(1, v)).toFixed(3);
      this.art.style.setProperty('--px', k(((e.clientX - r.left) / r.width) * 2 - 1));
      this.art.style.setProperty('--py', k(((e.clientY - r.top) / r.height) * 2 - 1));
    });
    room.addEventListener('pointerleave', () => { if (this.art) { this.art.style.setProperty('--px', 0); this.art.style.setProperty('--py', 0); } });
    // スマホのボトムシート：つまみを下へ引くと閉じる
    const grip = room.querySelector('.t3-grip');
    let y0 = null;
    grip.addEventListener('pointerdown', (e) => { y0 = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch { /* 合成 */ } });
    grip.addEventListener('pointermove', (e) => { if (y0 != null && !motionStill(this.root)) this.card.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`; });
    const up = (e) => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; this.card.style.translate = ''; if (dy > 70) this.goBack(); };
    grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    this.onKey = (e) => this.key(e);
    this.onResize = () => { if (this.isOpen) this.fit(); };
    addEventListener('resize', this.onResize);
  }

  setLayout(layout) { this.el.dataset.layout = layout === 'frame' ? 'frame' : 'split'; if (this.isOpen) this.fit(); }

  // ---------- 読む（入る時だけ。着いた瞬間に呼ぶと 0.9 秒後に開く時には読めている） ----------
  prep(id) {
    if (this.arts.has(id)) return this.arts.get(id).ready;
    this.roomsP ||= fetch(this.roomsUrl || 'town/data/rooms.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const a = { el: document.createElement('div'), R: null };
    a.el.className = 't3-art';
    a.el.dataset.id = id;
    a.ready = this.roomsP.then((J) => {
      const R = (J.rooms && J.rooms[id]) || { layers: [] };
      a.R = R;
      const layers = R.layers || [];
      const n = layers.length;
      if (R.bg) a.el.style.setProperty('--art-bg', R.bg);
      for (const [i, L] of layers.entries()) {
        const im = new Image();
        im.alt = ''; im.decoding = 'async'; im.draggable = false;
        im.className = 't3-layer';
        im.style.setProperty('--d', L.d ?? (n > 1 ? (L.z ?? i) / (n - 1) : 0));
        im.src = L.src; // rooms.json の相対パスのまま（組み立てない）
        a.el.append(im);
      }
      return Promise.all([...a.el.querySelectorAll('img')].map((im) => im.decode().catch(() => {})));
    });
    this.arts.set(id, a);
    return a.ready;
  }

  // ---------- 開く・閉じる ----------
  open(id, dest) {
    if (this.isOpen && this.id === id) return this.p;
    if (this.isOpen) this.close(true);
    this.isOpen = true; this.id = id;
    const d = dest || this.dests.find((x) => x.id === id) || { id, label: id, href: '#' };
    this.p = (async () => {
      // 読めるまで待つ（遅い回線でも 2.5 秒で開く。読めていない層は後から出る）
      await Promise.race([this.prep(id), new Promise((r) => setTimeout(r, 2500))]);
      if (!this.isOpen || this.id !== id) return; // 読んでいる間に歩き出した・閉じた
      const name = d.label.replace(/（.*$/, '');
      const sub = (d.label.match(/（(.*)）/) || [])[1] || '';
      this.el.dataset.id = id;
      this.kicker.textContent = sub;
      this.kicker.hidden = !sub;
      this.title.textContent = name;
      this.go.href = d.href;
      // 文字は「<札の文字>のページへ」のまま（textContent が同じ）。折り返す時に「のページへ」を割らない
      const nm = document.createElement('span'); nm.className = 't3-go-name'; nm.textContent = d.label;
      const tl = document.createElement('span'); tl.className = 't3-go-tail'; tl.textContent = 'のページへ';
      const tx = document.createElement('span'); tx.className = 't3-go-text'; tx.append(nm, tl);
      this.go.replaceChildren(tx);
      const a = this.arts.get(id);
      if (this.art !== a.el) { this.frame.textContent = ''; this.frame.append(a.el); this.art = a.el; }
      this.art.style.setProperty('--px', 0); this.art.style.setProperty('--py', 0);
      this.frame.classList.toggle('is-contain', !!this.view(id).fit);
      clearTimeout(this.hideT);
      const still = motionStill(this.root);
      this.root.classList.toggle('t3-still', still);
      this.el.classList.remove('is-open', 'is-leaving');
      this.el.hidden = false;
      this.root.classList.add('is-room');
      this.fit();
      if (still) this.el.classList.add('is-open');
      else { void this.el.offsetWidth; requestAnimationFrame(() => this.el.classList.add('is-open')); }
      this.go.focus({ preventScroll: true });
      addEventListener('keydown', this.onKey, true);
    })();
    return this.p;
  }

  close(silent) {
    if (!this.isOpen) return;
    this.isOpen = false;
    removeEventListener('keydown', this.onKey, true);
    this.root.classList.remove('is-room');
    this.el.classList.remove('is-open');
    if (silent || motionStill(this.root)) { this.el.hidden = true; return; }
    this.el.classList.add('is-leaving');
    clearTimeout(this.hideT);
    this.hideT = setTimeout(() => { if (!this.isOpen) { this.el.hidden = true; this.el.classList.remove('is-leaving'); } }, 200);
  }

  goBack() {
    if (!this.isOpen) return;
    const id = this.id;
    this.close();
    this.onBack?.(id);
  }

  // Esc で戻る（街ごと閉じない）。Tab はカードの中を回す
  key(e) {
    if (!this.isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.goBack(); return; }
    if (e.key === 'Tab') {
      const f = [this.go, this.back];
      const i = f.indexOf(document.activeElement);
      e.preventDefault(); e.stopImmediatePropagation();
      const j = i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length;
      f[j].focus({ preventScroll: true });
    }
  }

  view(id) {
    const V = ROOM_VIEW[id] || { pc: { x: IMG_W / 2, y: IMG_H / 2, z: 1 }, sp: { x: IMG_W / 2, y: IMG_H / 2, z: 1 } };
    return this.sheetMq.matches ? V.sp : V.pc;
  }

  // 額の大きさに合わせて、見せる所を真ん中に置く（はみ出しは額の外へ。絵の端は額の中に入れない）
  fit() {
    if (!this.art) return;
    const W = this.frame.clientWidth, H = this.frame.clientHeight;
    if (!W || !H) return;
    const v = this.view(this.id);
    let s, x, y;
    if (v.fit === 'contain') {
      s = Math.min(W / IMG_W, H / IMG_H) * (1 - 2 * (v.pad || 0));
      x = (W - IMG_W * s) / 2; y = (H - IMG_H * s) / 2;
    } else {
      s = Math.max(W / IMG_W, H / IMG_H) * (v.z || 1);
      x = W / 2 - v.x * s; y = H / 2 - v.y * s;
      x = Math.min(0, Math.max(W - IMG_W * s, x));
      y = Math.min(0, Math.max(H - IMG_H * s, y));
    }
    Object.assign(this.art.style, { width: IMG_W * s + 'px', height: IMG_H * s + 'px', left: x + 'px', top: y + 'px' });
    this.art.style.setProperty('--amp', Math.max(6, Math.min(14, W * 0.016)).toFixed(1) + 'px');
  }
}
