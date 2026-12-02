// 仕事の地図「この街に入る」の入口（区間3・本物の3Dの街）。トップで読むのはこの小さな1本だけ。
// 街の本体（app.js・three.js・world・絵・CSS）は、ボタンを押した時に読む。
// ?v=25d の時は区間2の 2.5D の街（town/town.js）を開く（比べるため）。
export const DEST = [
  { id: 'business', label: 'データセンター・クラウド（事業内容）', href: 'business/index.html' },
  { id: 'education', label: '研修室（フォローアップ制度）', href: 'education/index.html#followup' },
  { id: 'photo', label: '広場（CLAICE Photo）', href: 'photo/index.html' },
  { id: 'recruit', label: '海の向こう（グローバルプロジェクト・採用情報）', href: 'recruit/index.html' },
  { id: 'about', label: 'クレイス（私たちについて）', href: 'about/index.html' },
];
export function motion() {
  let off = false;
  try { off = localStorage.getItem('claice-motion') === 'off'; } catch { /* 保存できない環境 */ }
  if (window.claiceMotion && window.claiceMotion.paused) off = true;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { reduced, auto: !(reduced || off) };
}
const Q = new URLSearchParams(location.search);
// 2026-11-25：区間2の 2.5D の街（?v=25d）は本人の OK で片付けた（本番の public/town には 3D の街が使う物だけを写す）
{
  let M = null;
  const load = () => import('./app.js').then((m) => (M = m));
  const btn = document.querySelector('#map .map-enter');
  let gl = false;
  try { gl = !!document.createElement('canvas').getContext('webgl2'); } catch { /* WebGL なし */ }
  // 2026-12-02 本人の答え（第9版「HP に入れる」）：「この街に入る」の先は、歩ける紙の街（papermap/walk.html）。
  // 今の3Dの街は控えとして ?town=3d の時だけ開く。押すと地図の紙が一度めくれるように生成りでふさいでから移る
  const PAPER = !Q.has('town') || Q.get('town') !== '3d';
  if (btn && gl && (PAPER || document.getElementById('town'))) {
    btn.hidden = false;
    if (PAPER) {
      const url = new URL('../papermap/walk.html', import.meta.url).href;
      btn.addEventListener('click', () => {
        const still = !motion().auto;
        if (still) { location.href = url; return; }
        const veil = document.createElement('div');
        veil.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#f3e6d0;opacity:0;transition:opacity .42s ease;pointer-events:none';
        document.body.append(veil); requestAnimationFrame(() => { veil.style.opacity = '1'; });
        setTimeout(() => { location.href = url; }, 440);
        addEventListener('pageshow', (e) => { if (e.persisted) veil.remove(); }, { once: true });   // 戻るで戻った時に覆いを残さない
      });
      btn.addEventListener('pointerenter', () => { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = url; document.head.append(l); }, { once: true });
    } else btn.addEventListener('click', () => load().then((m) => m.open()));
  }
  if (Q.has('debug3d')) { // 検査の窓口（中身は app.js の api）
    const A = { destinations: DEST.map((d) => ({ ...d })) };
    for (const k of ['open', 'close', 'walkTo', 'enter', 'setView', 'setQuality']) A[k] = (...a) => load().then((m) => m.api[k](...a));
    const none = { labelRects: [], info: { triangles: 0, calls: 0, textures: 0, loadedBytes: 0 }, walkerPos: null, heroPos: null, heroYaw: 0, camPos: null, camTarget: null, colliders: [], blockers: [], heroState: { moving: false, dashing: false, jumping: false, frame: 0 }, insideWall: false, navPath: null, destPos: [] };
    for (const k of Object.keys(none)) A[k] = (...a) => (M ? M.api[k](...a) : none[k]);
    const first = { ready: false, state: 'closed', target: null, view: 'third', control: 'idle', quality: 'high', renderer: null, scene: null, camera: null };
    for (const k of Object.keys(first)) Object.defineProperty(A, k, { get: () => (M ? M.api[k] : first[k]) });
    Object.defineProperty(A, 'fly', { get: () => (M ? M.api.fly : { state: 'idle', start: () => load().then((m) => m.api.fly.start()), skip: () => {} }) });
    Object.defineProperty(A, 'motion', { get: motion });
    A.version = 'k3';
    window.__map3d = A;
  }
}
