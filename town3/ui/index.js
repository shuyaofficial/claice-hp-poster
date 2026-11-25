// 区間3・中の場面と画面（担当C）の入口。約束 §2：createUI({ root, dests, onGo, onBack }) → UI
//   root  … #town（全画面の重ね表示）。足りない部品（札の箱・中の場面・案内・状態）はここで作る
//   dests … [{id, label, href}]（共通の約束の表のまま。文字もリンクも変えない）
//   onGo(id)   … 札を押した／Tab→Enter（主人公をそこへ歩かせる）
//   onBack(id) … 中の場面で「← 街に戻る」・Esc・後ろを押した（街に戻った。主人公の操作を戻す）
// 区間2の ui.js（札・フォーカス・Tab の順 business→education→photo→recruit→about）を引き継ぐ。
import { Labels, LABEL_ORDER, COARSE_Q } from './labels.js';
import { Room, ROOM_VIEW, motionStill } from './room.js';

export { LABEL_ORDER, ROOM_VIEW };

const HELP = {
  pc: [['WASD', '歩く'], ['ドラッグ', '見回す'], ['Space', '跳ぶ'], ['V', '視点'], [null, '札を押すとそこへ']],
  sp: [['十字', '歩く'], ['ドラッグ', '見回す'], [null, '札を押すとそこへ']],
};
const HELP_FAINT_MS = 6000;

export function createUI({ root, dests, onGo, onBack, onClose, layout, roomsUrl } = {}) {
  if (!root) throw new Error('createUI: root が無い');
  root.classList.add('t3');
  const params = new URLSearchParams(location.search);
  const mq = matchMedia(COARSE_Q);

  // ---------- 札 ----------
  const labels = new Labels(root, dests, { onPick: (id) => onGo?.(id) });

  // ---------- 中の場面 ----------
  const room = new Room(root, dests, {
    layout: layout || (params.get('room') === 'frame' ? 'frame' : 'split'),
    roomsUrl,
    onBack: (id) => {
      labels.arrive(id, true); // 札の下に「このページへ」を出し直す（区間2と同じ）
      labels.focus(id); // フォーカスはその行き先の札へ戻す
      onBack?.(id);
    },
  });

  // ---------- 題・地図に戻る・案内・状態（無ければ作る） ----------
  const need = (sel, make) => root.querySelector(sel) || make();
  need('.town-title', () => {
    const h = document.createElement('h2'); h.className = 'town-title'; h.id = 'town-title'; h.textContent = 'クレイスの街';
    root.prepend(h); return h;
  });
  if (!root.querySelector('.town-close') && onClose) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'town-close'; b.textContent = '地図に戻る';
    b.addEventListener('click', () => onClose());
    root.append(b);
  }
  const help = need('.town-help', () => {
    const p = document.createElement('p'); p.className = 'town-help'; root.insertBefore(p, room.el); return p;
  });
  const status = need('.town-status', () => {
    const p = document.createElement('p'); p.className = 'town-status'; p.setAttribute('role', 'status'); p.setAttribute('aria-live', 'polite');
    root.insertBefore(p, room.el); return p;
  });

  let faintT = 0;
  const writeHelp = () => {
    const sp = mq.matches || root.classList.contains('has-pad');
    help.textContent = '';
    help.dataset.kind = sp ? 'sp' : 'pc';
    for (const [k, t] of HELP[sp ? 'sp' : 'pc']) {
      const s = document.createElement('span'); s.className = 't3-help-item';
      if (k) { const kb = document.createElement('kbd'); kb.textContent = k; s.append(kb, ' '); }
      s.append(t);
      help.append(s);
    }
  };
  const showHelp = () => {
    writeHelp();
    help.classList.remove('is-faint');
    clearTimeout(faintT);
    faintT = setTimeout(() => help.classList.add('is-faint'), HELP_FAINT_MS);
  };
  writeHelp();
  mq.addEventListener?.('change', writeHelp);

  const ui = {
    labels,
    room,
    // 札（区間2の Labels と同じ名前）
    place: (list, W, H, target, state) => labels.place(list, W, H, target, state),
    arrive: (id, show = true, focus = false) => { labels.arrive(id, show, focus); if (id) room.prep(id); }, // 着いた瞬間に層を読み始める（0.9 秒後に開く時には読めている）
    focus: (id) => labels.focus(id),
    focusFirst: () => labels.focusFirst(),
    labelRects: () => labels.rects(),
    rects: () => labels.rects(), // 担当A の app.js の呼び名
    sortedIds: () => labels.sortedIds(),
    // 中の場面
    prepRoom: (id) => room.prep(id), // 着いた瞬間に呼ぶ（層を読み始める）
    openRoom: (id) => room.open(id, dests.find((d) => d.id === id)), // Promise：見えたら解決。開く間は #town.is-room
    closeRoom: (silent) => { const id = room.id; const was = room.isOpen; room.close(silent); if (was && !silent) { labels.arrive(id, true); } },
    get roomOpen() { return room.isOpen; },
    get roomId() { return room.isOpen ? room.id : null; },
    setRoomLayout: (l) => room.setLayout(l),
    // 案内（画面の下。数秒で薄くなる）・状態の一行
    showHelp,
    setStatus: (t) => { status.textContent = t || ''; },
    motionStill: () => motionStill(root),
    dispose() {
      clearTimeout(faintT);
      room.close(true);
      removeEventListener('resize', room.onResize);
      labels.place(null);
      labels.arrive(null);
    },
  };
  return ui;
}
