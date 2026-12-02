// 歩く紙の街（試作・第3版 2026-12-02）。本人の答え：
//   第8版「視点が気持ち悪い → ゲームの歩きを参考に」「今どこにいるかの地図」「ジャンプ」「海の向こうは飛行機に変身して」
//        「見る高さは今のまま」「札を押したら、そこまで歩いて着いたら『このページへ』」
//   第9版「飛行機は紙飛行機じゃなくて前回のような飛行機に」「当たりが厳しい・動線に物や人を置かない」
//        「スマホはスティック」「入る時は説明のカードを挟む」「HP に入れる」
// 後ろから追うカメラ（ドラッグで見回せる）・紙の地図の小窓・着いた場所の名前・跳ぶ・札で歩く・紙の旅客機で海の向こうへ・
// 建物の中の説明のカード（紙の層の額）・スマホの紙のスティック。紙の札の見た目は HP と同じ（paper-ui.md の作法）。
import * as THREE from 'three';
import { makePaperAirliner, makeConfetti } from './plane.js';

// 紙の地図の絵（poster/map-paper-*.webp、1536x1024 で撮った物）の上の位置：地面 (x, z) → 絵の % （射影の式。地図の撮影カメラから当てはめ、誤差 0%）
const HM = [1.592102, -0.336451, 48.419918, -0.002764, 1.541901, 59.732731, 0.000012, -0.006786, 1];
const toMap = (x, z) => { const w = HM[6] * x + HM[7] * z + HM[8]; return [(HM[0] * x + HM[1] * z + HM[2]) / w, (HM[3] * x + HM[4] * z + HM[5]) / w]; };

// 建物の中の説明のカード：3Dの街の「中の場面」と同じ絵（区間2の層の絵）。奥→手前。pos は絵の見せる所（object-position）
const ROOMS = {
  business: { pos: '50% 45%', layers: ['l0_sky', 'l1_clouds', 'l2_building', 'l3_people', 'l4_trees'] },
  education: { pos: '50% 40%', layers: ['l0_room', 'l1_people', 'l2_desk', 'l3_plant'] },
  photo: { pos: '50% 50%', fit: 'contain', bg: '#fce9ca', layers: ['l0_paper', 'l1_back', 'l2_front', 'l3_grill'] },
  recruit: { pos: '50% 40%', layers: ['l0_sky', 'l1_building', 'l2_people', 'l3_man', 'l4_front'] },
  about: { pos: '50% 45%', layers: ['l0_sky', 'l1_town', 'l2_people', 'l3_plants'] },
};

export function setupWalk({ H, P2, makeCard, D, EX, polarCameraPos, PLAZA, GLOBE, BASE, ASSET = '../poster-ui/', OCC = [], blocked = () => false, area = { x0: -34, x1: 36, z0: -40, z1: 20 } }) {
  const hero = H.hero, ctl = H.walkCtl;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('stick');
  const DEST = [
    { id: 'business', n: 1, name: 'データセンター・クラウド', sub: '事業内容', at: H.spots.dc, href: 'business/index.html', y: 8 },
    { id: 'education', n: 2, name: '研修室', sub: 'フォローアップ制度', at: H.spots.edu, href: 'education/index.html#followup', y: 8 },
    { id: 'photo', n: 3, name: '広場', sub: 'CLAICE Photo', at: PLAZA.c, href: 'photo/index.html', y: 6 },
    { id: 'recruit', n: 4, name: '海の向こう', sub: 'グローバルプロジェクト・採用情報', at: GLOBE, href: 'recruit/index.html', y: 9, fly: true },
    { id: 'about', n: 5, name: 'クレイス', sub: '私たちについて', at: H.spots.hq, href: 'about/index.html', y: 9.5 },
  ];
  const NEAR = 10.5;   // 着いたと言える距離（升目に寄せると行き先が少し外へずれるので、目標は 6.5 に置く）

  // ---- 見た目（HP の紙の札と同じ作法：切り口の線・光の側の縁・厚み・接地影＋落ち影・明朝） ----
  const CUT = 'inset 1px 1px 0 rgb(251 246 234/.75),0 0 0 1px rgb(74 44 34/.8),1px 1px 0 1px rgb(74 44 34/.8)';
  const DROP = '2px 3px 2px rgb(74 44 34/.45),10px 14px 22px rgb(43 40 92/.28)';
  const RED = `url(${ASSET}paper-red.webp) 0 0/160px,#c4513a`;
  const st = document.createElement('style');
  st.textContent = `
  .wk{position:fixed;inset:0;pointer-events:none;font-family:"Hiragino Mincho ProN","Yu Mincho",serif;color:#2a2338}
  .wk-paper{background:url(${ASSET}paper-cream.webp) 0 0/200px,#f3e6d0;border-radius:2px;box-shadow:${CUT},1px 2px 0 1px #cdb894,${DROP}}
  .wk-tag{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:10px;will-change:transform}
  .wk-l{pointer-events:auto;position:relative;display:inline-flex;align-items:center;gap:8px;padding:6px 12px 6px 9px;font:700 14px/1.3 "Hiragino Mincho ProN",serif;letter-spacing:.05em;white-space:nowrap;cursor:pointer;border:0;color:inherit}
  .wk-l::after{content:"";position:absolute;left:50%;bottom:-12px;width:2px;height:12px;background:#6b4a30;transform:translateX(-50%)}
  .wk-l:active{transform:translate(1px,2px);box-shadow:${CUT}}
  .wk-n{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;flex:none;color:#fbf3e4;font:700 11px/1 "Hiragino Mincho ProN",serif;
    background:radial-gradient(circle,transparent 0 6.5px,rgb(251 243 228/.8) 7px 7.8px,transparent 8.2px),url(${ASSET}paper-red.webp) 0 0/140px,#c4513a;box-shadow:inset 0 0 0 1px rgb(90 30 18/.65)}
  .wk-l small{font:500 11px/1.3 "Hiragino Sans",sans-serif;color:#6b5a48}
  .wk-tag.is-here .wk-l{background:url(${ASSET}paper-amber.webp) 0 0/160px,#e3a23e}
  .wk-tag.is-far .wk-l small{display:none}
  .wk-go{pointer-events:auto;padding:10px 18px;border-radius:3px;background:${RED};color:#fbf3e4;font:700 15px/1.2 "Hiragino Mincho ProN",serif;letter-spacing:.08em;text-decoration:none;cursor:pointer;border:0;display:inline-flex;align-items:center;justify-content:center;gap:10px;
    box-shadow:inset 1px 1px 0 rgb(251 246 234/.4),0 0 0 1px rgb(74 44 34/.8),1px 1px 0 1px rgb(74 44 34/.8),1px 2px 0 1px #8a3826,${DROP}}
  .wk-go[hidden]{display:none}
  .wk-go:active{transform:translate(1px,2px)}
  .wk-enter{position:absolute;left:50%;bottom:64px;transform:translateX(-50%);transform-origin:50% 0;font-size:17px;padding:13px 24px;animation:wkdrop .9s cubic-bezier(.3,.7,.4,1) both}
  .wk-enter:active{transform:translate(calc(-50% + 1px),2px)}
  .wk.is-flying .wk-tag,.wk.is-flying .wk-btns,.wk.is-flying .wk-stick,.wk.is-room .wk-tag,.wk.is-room .wk-enter,.wk.is-room .wk-stick{display:none!important}
  @keyframes wkdrop{0%{transform:translateX(-50%) perspective(500px) rotateX(-86deg)}55%{transform:translateX(-50%) perspective(500px) rotateX(9deg)}80%{transform:translateX(-50%) perspective(500px) rotateX(-3deg)}100%{transform:translateX(-50%)}}
  .wk-place{position:absolute;left:50%;top:9%;transform:translateX(-50%);padding:12px 26px 12px;text-align:center;opacity:0;transition:opacity .5s ease}
  .wk-place.is-on{opacity:1}
  .wk-place b{display:block;font:700 30px/1.25 "Hiragino Mincho ProN",serif;letter-spacing:.14em;white-space:nowrap}
  .wk-place small{display:block;margin-top:2px;font:500 12px/1.4 "Hiragino Sans",sans-serif;letter-spacing:.12em;color:#6b5a48}
  .wk-map{position:absolute;left:16px;bottom:16px;width:min(240px,34vw);padding:6px;pointer-events:auto;margin:0}
  .wk-map .in{position:relative;aspect-ratio:3/2;overflow:hidden;border-radius:1px;box-shadow:inset 0 0 0 1px rgb(74 44 34/.5)}
  .wk-map img{display:block;width:100%;height:100%;object-fit:cover}
  .wk-map .me{position:absolute;z-index:2;width:20px;height:20px;margin:-10px 0 0 -10px;left:0;top:0;transition:none}
  .wk-map .me i{position:absolute;inset:3px;outline:2px solid rgb(251 243 228/.9);border-radius:50%;background:url(${ASSET}paper-navy.webp) 0 0/120px,#24304f;box-shadow:inset 0 0 0 1px rgb(251 243 228/.85),1px 1px 0 rgb(74 44 34/.5)}
  .wk-map .me::before{content:"";position:absolute;left:50%;top:-5px;margin-left:-4px;border:4px solid transparent;border-bottom:6px solid #24304f;transform-origin:4px 13px}
  .wk-map .wk-pin{position:absolute;width:15px;height:15px;margin:-7.5px 0 0 -7.5px;border-radius:50%;display:grid;place-items:center;color:#fbf3e4;font:700 9px/1 "Hiragino Mincho ProN",serif;cursor:pointer;
    background:url(${ASSET}paper-red.webp) 0 0/100px,#c4513a;box-shadow:inset 0 0 0 1px rgb(90 30 18/.65),1px 1px 0 rgb(74 44 34/.4)}
  .wk-map figcaption{margin:5px 2px 0;font:700 11px/1.3 "Hiragino Mincho ProN",serif;letter-spacing:.08em;color:#5a3a28}
  .wk-btns{position:absolute;right:16px;bottom:16px;display:flex;gap:10px;pointer-events:auto}
  .wk-btn{min-width:56px;min-height:48px;padding:8px 14px;border:0;font:700 14px/1.2 "Hiragino Mincho ProN",serif;letter-spacing:.06em;color:inherit;cursor:pointer}
  .wk-btn:active{transform:translate(1px,2px);box-shadow:${CUT}}
  .wk-help{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);margin:0;padding:7px 16px;font:500 12px/1.5 "Hiragino Sans",sans-serif;white-space:nowrap;transition:opacity .8s}
  .wk-help kbd{display:inline-block;min-width:20px;margin:0 2px;padding:0 6px;border-radius:3px;background:#fbf3e4;box-shadow:inset 0 0 0 1px rgb(92 62 38/.45),0 2px 0 rgb(92 62 38/.35);font:700 11px/18px "Avenir Next",sans-serif;text-align:center}
  .wk-back{position:absolute;right:16px;top:14px;padding:9px 16px;pointer-events:auto;text-decoration:none;color:#f3e6d0;font:700 14px/1.2 "Hiragino Mincho ProN",serif;letter-spacing:.08em;border-radius:3px;
    background:url(${ASSET}paper-navy.webp) 0 0/160px,#24304f;box-shadow:inset 1px 1px 0 rgb(255 255 255/.12),0 0 0 1px rgb(12 16 30/.85),1px 1px 0 1px rgb(12 16 30/.85),1px 2px 0 1px #141b30,${DROP}}
  .wk-fade{position:fixed;inset:0;z-index:30;background:#f3e6d0;opacity:0;pointer-events:none;transition:opacity .45s ease}
  .wk-fade.is-on{opacity:1}
  .wk :focus-visible{outline:2px dashed #5a3a28;outline-offset:3px}
  /* スマホの紙のスティック：生成りの丸い台紙に、紺の丸いつまみ。指を置いた向きへ歩く（上＝奥） */
  .wk-stick{position:absolute;left:20px;bottom:24px;width:124px;height:124px;border-radius:50%;pointer-events:auto;touch-action:none;
    background:radial-gradient(circle,transparent 0 40px,rgb(92 62 38/.22) 41px 42px,transparent 43px),url(${ASSET}paper-cream.webp) 0 0/200px,#f3e6d0;box-shadow:${CUT},1px 2px 0 1px #cdb894,${DROP}}
  .wk-stick i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:url(${ASSET}paper-navy.webp) 0 0/120px,#24304f;
    box-shadow:inset 1px 1px 0 rgb(255 255 255/.14),0 0 0 1px rgb(12 16 30/.85),1px 2px 0 1px #141b30,2px 3px 3px rgb(74 44 34/.45);will-change:transform}
  .wk-stick[hidden]{display:none}
  .wk.is-touch .wk-map{left:12px;top:12px;bottom:auto;width:136px;padding:4px}
  .wk.is-touch .wk-map figcaption{display:none}
  .wk.is-touch .wk-help{display:none}
  .wk.is-touch .wk-enter{bottom:168px}
  .wk.is-touch .wk-btns{bottom:40px;right:18px}
  .wk.is-touch .wk-btn{min-width:72px;min-height:72px;border-radius:50%}
  .wk.is-touch .wk-place{top:118px}
  /* 建物の中の説明のカード：紙の層を重ねた額（切り抜いた紙の層に、それぞれ切り口と影）と、見出し・ページへ・街に戻る */
  .wk-room{position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:24px;pointer-events:auto}
  .wk-room[hidden]{display:none}
  .wk-scrim{position:absolute;inset:0;background:rgb(42 35 56/.32)}
  .wk-card{box-sizing:border-box;position:relative;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:28px;align-items:center;width:min(980px,100%);padding:18px 30px 18px 18px;
    animation:wkup .7s cubic-bezier(.3,.7,.4,1) both;transform-origin:50% 100%}
  @keyframes wkup{0%{transform:perspective(900px) rotateX(-70deg);opacity:0}50%{opacity:1}75%{transform:perspective(900px) rotateX(6deg)}100%{transform:none}}
  .wk-frame{position:relative;margin:0;aspect-ratio:3/2;overflow:hidden;border-radius:1px;background:#e9dcc0;box-shadow:inset 0 0 0 1px rgb(74 44 34/.6),inset 3px 4px 10px rgb(43 40 92/.35)}
  .wk-frame img{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;filter:drop-shadow(0 0 .6px rgb(74 44 34/.9)) drop-shadow(2px 3px 2px rgb(43 40 92/.32));transition:transform .25s ease-out;will-change:transform}
  .wk-frame img:first-child{filter:none}
  .wk-frame.is-contain img{object-fit:contain}
  .wk-copy{display:grid;gap:10px;align-content:center}
  .wk-copy p{margin:0;font:600 13px/1.5 "Hiragino Sans",sans-serif;letter-spacing:.14em;color:#8a3826}
  .wk-copy h2{margin:0 0 10px;font:700 clamp(24px,3vw,34px)/1.3 "Hiragino Mincho ProN",serif;letter-spacing:.1em}
  .wk-copy .wk-go{font-size:16px;padding:14px 20px;text-align:center;text-wrap:balance}
  .wk-copy .wk-home{padding:11px 16px;border:0;cursor:pointer;color:inherit;font:700 14px/1.2 "Hiragino Mincho ProN",serif;letter-spacing:.08em}
  .wk-copy .wk-home:active{transform:translate(1px,2px);box-shadow:${CUT}}
  @media (width < 700px){.wk-help{display:none}.wk-place b{font-size:22px}
    .wk-room{place-items:end center;padding:0}
    .wk-card{grid-template-columns:1fr;gap:14px;padding:12px 12px 20px;width:100%;border-radius:6px 6px 0 0;animation-name:wkin}
    .wk-copy{padding:0 6px}.wk-copy h2{margin-bottom:4px}}
  @keyframes wkin{0%{transform:translateY(100%)}70%{transform:translateY(-2%)}100%{transform:none}}
  @media (prefers-reduced-motion: reduce){.wk-card,.wk-enter{animation:none}.wk-frame img{transition:none}}`;
  document.head.append(st);

  const ui = document.createElement('div'); ui.className = 'wk' + (touch ? ' is-touch' : ''); document.body.append(ui);
  // 公開版（GitHub）は全ページの上に「試作」の帯が入る：帯の下から札やボタンを置く（「地図に戻る」が帯に隠れないように）
  const banner = document.querySelector('.proto-banner');
  if (banner) { banner.style.position = 'fixed'; banner.style.left = banner.style.right = banner.style.top = '0'; const fit = () => { ui.style.top = banner.offsetHeight + 'px'; }; fit(); addEventListener('resize', fit); }
  ui.innerHTML = `
    <div class="wk-place wk-paper" aria-live="polite"><b></b><small></small></div>
    <figure class="wk-map wk-paper"><div class="in"><img src="${ASSET}map-paper-1024.webp" alt="" width="1024" height="683"><span class="me" aria-hidden="true"><i></i></span></div><figcaption>いまいる所</figcaption></figure>
    <div class="wk-btns"><button type="button" class="wk-btn wk-paper" data-act="jump">跳ぶ</button></div>
    <div class="wk-stick" aria-hidden="true" hidden><i></i></div>
    <p class="wk-help wk-paper"><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 歩く　<kbd>Space</kbd> 跳ぶ　ドラッグで見回す　札を押すとそこまで歩く</p>
    <a class="wk-back" href="${BASE}index.html#map">地図に戻る</a>`;
  const enter = document.createElement('button'); enter.type = 'button'; enter.className = 'wk-go wk-enter'; enter.hidden = true; ui.append(enter);
  enter.addEventListener('click', () => { if (here) leave(here); });
  const fade = document.createElement('div'); fade.className = 'wk-fade'; document.body.append(fade);
  const place = ui.querySelector('.wk-place'), mapIn = ui.querySelector('.wk-map .in'), me = ui.querySelector('.wk-map .me'), help = ui.querySelector('.wk-help');

  // ---- 行き先の札（建物に立てた紙の旗）と小窓の①〜⑤ ----
  const v = new THREE.Vector3();
  for (const d of DEST) {
    const t = document.createElement('div'); t.className = 'wk-tag'; t.dataset.id = d.id;
    t.innerHTML = `<button type="button" class="wk-l wk-paper"><span class="wk-n">${d.n}</span>${d.name}<small>（${d.sub}）</small></button>`;
    ui.append(t); d.tag = t;
    t.querySelector('.wk-l').addEventListener('click', () => walkTo(d));
    const pin = document.createElement('span'); pin.className = 'wk-pin'; pin.textContent = d.n; pin.title = d.name;
    const [mu, mv] = toMap(d.at[0], d.at[1]); pin.style.left = mu + '%'; pin.style.top = mv + '%';
    pin.addEventListener('click', () => walkTo(d)); mapIn.append(pin);
  }

  // ---- 後ろから追うカメラ（見下ろす高さは今のまま：約40度）。ドラッグで見回し、歩き出すとゆっくり後ろへ戻る ----
  const PITCH = 40, DIST = 27, LIFT = 2.4, AHEAD = 2.2;
  let camAz = 0, dragAz = 0, dragT = 9, drag = null;
  hero.group.rotation.y = Math.PI;                              // 北（街の奥）を向いて始める：カメラは南から
  H.inputYaw = camAz;
  const cv = H.renderer.domElement;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, id: e.pointerId }; cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; dragAz -= (e.clientX - drag.x) * 0.006; drag.x = e.clientX; dragT = 0; });
  addEventListener('pointerup', (e) => { if (drag && drag.id === e.pointerId) drag = null; });
  const tgt = new THREE.Vector3(), lastShadow = new THREE.Vector3(1e9, 0, 0);
  // 建物が主人公を隠す時は、見下ろす角度を上げて屋根の上から見る（第9版までの残り「海辺で屋根が主人公を隠す」）。
  // カメラから主人公の胸までの線を 14 点で調べ、建物の箱の中を通るなら角度を 4 度ずつ上げる（最大 64 度）
  const hidesAt = (tx, ty, tz, az, pd, dist) => {
    const [qx, qy, qz] = polarCameraPos({ target: [tx, ty, tz], azim: az, pitchDeg: pd, dist, time: 0, drift: 0 });
    for (let k = 1; k < 14; k++) { const u = k / 14, x = tx + (qx - tx) * u, y = ty + (qy - ty) * u, z = tz + (qz - tz) * u;
      for (const q of OCC) {
        if (q.length === 5) { const [bx, bz, hw, hd, h] = q; if (y < h + 1.2 && Math.abs(x - bx) < hw + 0.9 && Math.abs(z - bz) < hd + 0.9) return true; }   // 建物：軒・屋根の傾き・紙の厚みの分だけ箱を大きめに
        else { const [bx, bz, r, h] = q; if (y < h && y > 1.2 && Math.hypot(x - bx, z - bz) < r) return true; } } }   // 木：葉の丸（幹は細いので下は見逃す）
    return false;
  };
  const clearPitch = (tx, ty, tz, az, base, dist) => { for (let pd = base; pd <= 60; pd += 4) if (!hidesAt(tx, ty, tz, az, pd, dist)) return pd; return 60; };
  let pitchNow = PITCH, pitchCur = PITCH, occT = 0;
  let flight = null, room = null;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const lastTgt = new THREE.Vector3();
  H.setCameraController((t, dt, ctx) => {
    lastTgt.copy(ctx.target);
    if (flight) { flightStep(t, dt, ctx); return; }
    const p = hero.group.position, hd = hero.group.rotation.y, sp = ctl.speed();
    dragT += dt;
    // 歩いている間は、主人公の後ろ（向き＋180度）へゆっくり回り込む。見回した直後の1.2秒は待つ
    // 横へ歩く（←→）間はカメラを回さない：回すと、押し続けた時に主人公のまわりをぐるぐる回って酔う（試作1の歩きの録画で確かめた）
    const fwd = Math.abs(wrap(hd - (camAz + Math.PI))) < 0.9 || auto;
    if (sp > 0.5 && dragT > 1.2 && fwd && !reduce) { const want = hd + Math.PI, k = 1 - Math.exp(-dt * 1.4 * Math.min(1, sp / 6)); camAz = camAz + wrap(want - camAz) * k; }
    if (dragAz) { camAz += dragAz; dragAz = 0; }
    H.inputYaw = camAz;                                         // 上＝カメラから遠ざかる向き
    tgt.set(p.x + Math.sin(hd) * AHEAD * Math.min(1, sp / 6), LIFT + p.y * 0.6, p.z + Math.cos(hd) * AHEAD * Math.min(1, sp / 6));
    if (!ctx.__init) { ctx.target.copy(tgt); ctx.__init = true; } else ctx.target.lerp(tgt, 1 - Math.exp(-dt * 8));
    occT -= dt; if (occT <= 0) { occT = 0.12; pitchNow += (clearPitch(p.x, p.y + 1.0, p.z, camAz, PITCH, DIST) - pitchNow) * 0.35; }
    pitchCur += (pitchNow - pitchCur) * (1 - Math.exp(-dt * 3));
    ctx.camera.position.set(...polarCameraPos({ target: [ctx.target.x, ctx.target.y, ctx.target.z], azim: camAz, pitchDeg: pitchCur, dist: DIST, time: t, drift: 0 }));
    ctx.camera.lookAt(ctx.target);
    ctx.setFocus(p.x, p.y + 1.8, p.z);
    ctx.post.o.focusBand = 0.75; ctx.post.o.maxBlur = 5;        // 参考のゲームのように、端はほとんどぼかさない
    if (ctx.target.distanceTo(lastShadow) > 2) { lastShadow.copy(ctx.target); ctx.fitShadow(ctx.lights, ctx.target); }
  });

  // 木や看板の陰に入った時：隠れた所だけ、主人公の形が紺で薄く透ける（奥にある時だけ描く＝GreaterDepth）
  {
    const sil = new THREE.MeshBasicMaterial({ color: '#24304f', transparent: true, opacity: 0.42, depthWrite: false, depthFunc: THREE.GreaterDepth });
    const meshes = []; hero.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) { const s2 = new THREE.Mesh(m.geometry, sil); s2.renderOrder = 10; s2.castShadow = false; s2.receiveShadow = false; m.add(s2); }
  }

  // ---- スマホの紙のスティック：指を置いた向きへ歩く。毎こまカメラの向きに合わせて直す（後ろへ回り込んでも「上＝奥」のまま） ----
  const stick = ui.querySelector('.wk-stick'), knob = stick.querySelector('i');
  let stickV = null, stickId = null;
  if (touch) {
    stick.hidden = false;
    const R = 46;
    const setFrom = (e) => {
      const r = stick.getBoundingClientRect(); let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const L = Math.hypot(dx, dy); if (L > R) { dx *= R / L; dy *= R / L; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      stickV = Math.hypot(dx, dy) > R * 0.2 ? [dx / R, dy / R] : null;
    };
    stick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); if (auto) { auto = null; } setFrom(e); e.preventDefault(); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) setFrom(e); });
    const up = (e) => { if (e.pointerId !== stickId) return; stickId = null; stickV = null; knob.style.transform = ''; ctl.steer(null); };
    stick.addEventListener('pointerup', up); stick.addEventListener('pointercancel', up);
  }

  // ---- 札・小窓・場所の名前を毎こま置く ----
  let here = null, placeT = null, auto = null, prefer = null;
  const showPlace = (name, sub, ms = 2400) => { place.querySelector('b').textContent = name; place.querySelector('small').textContent = sub; place.classList.add('is-on'); clearTimeout(placeT); placeT = setTimeout(() => place.classList.remove('is-on'), ms); };
  setTimeout(() => showPlace('クレイスの街', touch ? '左下のスティックで歩けます' : '矢印キーで歩けます'), 900);
  H.onStep((time, dt) => {
    confetti.update(dt);
    if (flight || room) return;
    const r = H.renderer.domElement.getBoundingClientRect(), p = hero.group.position;
    let nearest = null, nd = 1e9;
    for (const d of DEST) {
      v.set(d.at[0], d.y, d.at[1]).project(H.camera);
      const sy = r.top + (1 - v.y) / 2 * r.height;
      const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && !(touch && sy > innerHeight - 200);   // スマホ：下のスティック・入る札の所に札を重ねない
      d.tag.style.display = on ? '' : 'none';
      d.tag.style.transform = `translate(${r.left + (v.x + 1) / 2 * r.width}px,${r.top + (1 - v.y) / 2 * r.height}px) translate(-50%,-100%)`;
      const dist = Math.hypot(p.x - d.at[0], p.z - d.at[1]); d.dist = dist;
      d.tag.classList.toggle('is-far', dist > 40);
      if (dist < nd) { nd = dist; nearest = d; }
    }
    if (prefer && !(prefer.dist < NEAR + 2)) prefer = null;      // 札で選んだ行き先は、近くにいる間はほかより先に出す（海辺では研修室の方が近かった）
    const now = prefer && prefer.dist < NEAR ? prefer : nd < NEAR ? nearest : null;
    if (now !== here) {
      if (here) here.tag.classList.remove('is-here');
      here = now;
      if (here) { here.tag.classList.add('is-here'); showPlace(here.name, here.sub); prepRoom(here);
        enter.textContent = here.fly ? '飛行機で海の向こうへ →' : `${here.name}へ入る →`; enter.hidden = false; enter.style.animation = 'none'; void enter.offsetWidth; enter.style.animation = ''; }
      else enter.hidden = true;
    }
    // 小窓：今いる所と向き
    const [mu, mv] = toMap(p.x, p.z), hd = hero.group.rotation.y, [au, av] = toMap(p.x + Math.sin(hd) * 3, p.z + Math.cos(hd) * 3);
    me.style.left = mu + '%'; me.style.top = mv + '%'; me.style.transform = `rotate(${Math.atan2((au - mu) * 1.5, -(av - mv))}rad)`;   // 絵は 3:2（% を横 1.5 倍して角度を取る）
    // スティック：画面の向き → 地面の向き（キーと同じ回し方。上＝カメラから遠ざかる）
    if (stickV) { const c = Math.cos(camAz), sn = Math.sin(camAz), [ix, iz] = stickV; ctl.steer([ix * c + iz * sn, -ix * sn + iz * c]); }
    // 札で歩く：升目の道筋を順にたどる（建物に当たって止まったら横へ逃げて回り込む）
    else if (auto) {
      while (auto.k < auto.path.length - 1 && Math.hypot(auto.path[auto.k][0] - p.x, auto.path[auto.k][1] - p.z) < 2.2) auto.k++;
      const [gx, gz] = auto.path[auto.k] || [auto.gx, auto.gz];
      const d = auto.d, dx = gx - p.x, dz = gz - p.z, L = Math.hypot(dx, dz);
      if (d.dist < (d.fly ? 7 : NEAR - 1.5) || (auto.k >= auto.path.length - 1 && L < 1)) { ctl.steer(null); auto = null; }
      else {
        auto.t += dt;
        if (ctl.speed() < 1 && auto.t > 0.5) { auto.side = auto.side ? -auto.side : 1; auto.dodge = 0.8; auto.t = 0; }
        let sx = dx / L, sz = dz / L;
        if (auto.dodge > 0) { auto.dodge -= dt; const a = 1.25 * auto.side; [sx, sz] = [sx * Math.cos(a) - sz * Math.sin(a), sx * Math.sin(a) + sz * Math.cos(a)]; }
        ctl.steer([sx, sz]);
      }
    }
  });
  addEventListener('keydown', (e) => {
    if (room) { if (e.code === 'Escape') closeRoom(); return; }
    if (e.code === 'Enter' && here && !flight && !e.target.closest?.('button,a')) { leave(here); return; }
    if (auto && /^(Arrow|Key[WASD])/.test(e.code)) { ctl.steer(null); auto = null; }
  });
  addEventListener('keydown', () => help.style.opacity = '0.55', { once: true });
  // 歩けない所（建物・海）を避ける升目の探索（A*）で道筋を作る
  const CELL = 1.5, GX = Math.ceil((area.x1 - area.x0) / CELL), GZ = Math.ceil((area.z1 - area.z0) / CELL);
  const cx = (i) => area.x0 + (i + 0.5) * CELL, cz = (j) => area.z0 + (j + 0.5) * CELL;
  const FREE = new Uint8Array(GX * GZ);
  for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) FREE[j * GX + i] = blocked(cx(i), cz(j)) ? 0 : 1;
  const cellOf = (x, z) => [Math.max(0, Math.min(GX - 1, Math.floor((x - area.x0) / CELL))), Math.max(0, Math.min(GZ - 1, Math.floor((z - area.z0) / CELL)))];
  const nearestFree = ([i0, j0]) => { for (let r = 0; r < 12; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) if (i >= 0 && j >= 0 && i < GX && j < GZ && FREE[j * GX + i]) return [i, j]; return [i0, j0]; };
  const gridRoute = (fx, fz, tx, tz) => {
    const [si, sj] = nearestFree(cellOf(fx, fz)), [ti, tj] = nearestFree(cellOf(tx, tz)), S = sj * GX + si, T = tj * GX + ti;
    const g = new Float32Array(GX * GZ).fill(Infinity), from = new Int32Array(GX * GZ).fill(-1), open = [S]; g[S] = 0;
    const hh = (k) => Math.hypot((k % GX) - ti, Math.floor(k / GX) - tj);
    const shut = new Uint8Array(GX * GZ);
    while (open.length) {
      let bi = 0; for (let q = 1; q < open.length; q++) if (g[open[q]] + hh(open[q]) < g[open[bi]] + hh(open[bi])) bi = q;
      const u = open.splice(bi, 1)[0]; if (u === T) break; if (shut[u]) continue; shut[u] = 1;
      const ui = u % GX, uj = Math.floor(u / GX);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const i = ui + di, j = uj + dj; if (i < 0 || j < 0 || i >= GX || j >= GZ) continue;
        const w = j * GX + i; if (!FREE[w] || (di && dj && (!FREE[uj * GX + i] || !FREE[j * GX + ui]))) continue;   // 角をかすめない
        const ng = g[u] + (di && dj ? 1.414 : 1); if (ng < g[w]) { g[w] = ng; from[w] = u; open.push(w); }
      }
    }
    const path = []; for (let k = T; k >= 0; k = from[k]) { path.unshift([cx(k % GX), cz(Math.floor(k / GX))]); if (k === S) break; }
    return path.filter((_, n) => n % 2 === 1 || n === path.length - 1);   // 点を間引く（まっすぐ進む所は一つおき）
  };
  function walkTo(d) {
    if (flight || room) return;
    if (d.dist < NEAR) { leave(d); return; }
    // 行き先の建物そのものへ向けて道筋を作り、着いたと言える距離に入ったら止まる（以前は「建物から 6.5 の点」を目標にしたが、
    // 研修室では手前の小さな建物にふさがれ、着く前の 11.2 で止まった）
    const p = hero.group.position, dx = p.x - d.at[0], dz = p.z - d.at[1], L = Math.hypot(dx, dz) || 1;
    const path = gridRoute(p.x, p.z, d.at[0], d.at[1]);
    const end = path.length ? path[path.length - 1] : [d.at[0] + dx / L * (NEAR - 3), d.at[1] + dz / L * (NEAR - 3)];
    auto = { d, path: [...path, end], k: 0, gx: end[0], gz: end[1], t: 0, side: 0, dodge: 0 }; prefer = d;
  }
  ui.querySelector('[data-act="jump"]').addEventListener('click', () => { if (!flight && !room) ctl.jump(); });

  // ---- 建物の中の説明のカード（本人「説明のカードを挟む」）：紙の層の額＋見出し＋ページへ／街に戻る ----
  const roomEl = document.createElement('div'); roomEl.className = 'wk-room'; roomEl.hidden = true;
  roomEl.setAttribute('role', 'dialog'); roomEl.setAttribute('aria-modal', 'true'); roomEl.setAttribute('aria-labelledby', 'wk-room-title');
  roomEl.innerHTML = `<div class="wk-scrim"></div><section class="wk-card wk-paper"><figure class="wk-frame" aria-hidden="true"></figure>
    <div class="wk-copy"><p></p><h2 id="wk-room-title"></h2><a class="wk-go" href="#"></a><button type="button" class="wk-home wk-paper">← 街に戻る</button></div></section>`;
  ui.append(roomEl);
  const frame = roomEl.querySelector('.wk-frame'), roomGo = roomEl.querySelector('.wk-go');
  roomEl.querySelector('.wk-home').addEventListener('click', () => closeRoom());
  roomEl.querySelector('.wk-scrim').addEventListener('click', () => closeRoom());
  roomGo.addEventListener('click', (e) => { e.preventDefault(); go(room); });
  const arts = new Map();
  function prepRoom(d) {   // 着いた時に絵を読み始める（開いた時の量に入れない）
    if (arts.has(d.id)) return arts.get(d.id);
    const R = ROOMS[d.id];
    const imgs = R.layers.map((n, i) => { const im = new Image(); im.decoding = 'async'; im.alt = ''; im.src = `${BASE}town/assets/rooms/${d.id}/${n}.webp`; im.dataset.d = String(i / (R.layers.length - 1)); im.style.objectPosition = R.pos; return im; });
    const a = { imgs, R }; arts.set(d.id, a); return a;
  }
  roomEl.addEventListener('pointermove', (e) => {   // 層の視差：マウスだけ。動きを減らす設定では止める
    if (e.pointerType !== 'mouse' || reduce || !room) return;
    const r = frame.getBoundingClientRect(), kx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), ky = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1));
    for (const im of frame.children) { const d = +im.dataset.d; im.style.transform = `translate(${(-kx * 12 * d).toFixed(1)}px,${(-ky * 8 * d).toFixed(1)}px)`; }
  });
  function openRoom(d) {
    room = d; auto = null; ctl.steer([0, 0]);                  // カードの間は主人公を止める
    const a = prepRoom(d);
    frame.replaceChildren(...a.imgs); frame.classList.toggle('is-contain', !!a.R.fit); frame.style.background = a.R.bg || '';
    for (const im of a.imgs) im.style.transform = '';
    roomEl.querySelector('.wk-copy p').textContent = d.sub;
    roomEl.querySelector('h2').textContent = d.name;
    roomGo.href = BASE + d.href; roomGo.textContent = `${d.sub}のページへ →`;
    ui.classList.add('is-room'); roomEl.hidden = false;
    const card = roomEl.querySelector('.wk-card'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    roomGo.focus({ preventScroll: true });
  }
  function closeRoom() {
    if (!room) return;
    const d = room; room = null; roomEl.hidden = true; ui.classList.remove('is-room'); ctl.steer(null);
    if (d.fly) backFromFlight();
    enter.focus?.({ preventScroll: true });
  }

  // ---- 行き先へ：紙をめくるように生成りでふさいでから、そのページへ ----
  function go(d) { fade.classList.add('is-on'); setTimeout(() => { location.href = BASE + d.href; }, reduce ? 0 : 480); }
  function leave(d) { if (flight || room) return; if (d.fly && !reduce) startFlight(d); else openRoom(d); }

  // ---- 海の向こう：3Dの街と同じ流れ（光って「ぽん」→ 紙の旅客機がはずんで出る → 走って離陸 → 海の上を遠くへ）→ 説明のカード ----
  const PS = 2.3;                                             // 主人公（約3.9）と並べて「おもちゃの旅客機」に見える大きさ
  const plane = makePaperAirliner({ H, makeCard, EX });
  plane.visible = false; H.scene.add(plane);
  const confetti = makeConfetti(); H.scene.add(confetti.group);
  const T = { pon: 0.55, settle: 1.3, liftoff: 2.6, climb: 3.6, end: 6.6 };
  const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  const bez = (a, b, c, e, u) => { const k = 1 - u; return a * k * k * k + 3 * b * k * k * u + 3 * c * k * u * u + e * u * u * u; };
  function startFlight(d) {
    auto = null; ctl.steer([0, 0]); enter.hidden = true; ui.classList.add('is-flying');
    const p = hero.group.position.clone();
    // 海へ向かって走る：主人公から、地球の先の沖の一点へ
    const sea = [GLOBE[0] + 6, GLOBE[1] - 12], dx = sea[0] - p.x, dz = sea[1] - p.z, L = Math.hypot(dx, dz) || 1, dir = [dx / L, dz / L];
    const yaw = Math.atan2(dir[0], dir[1]);
    const taxi = 7, lift = [p.x + dir[0] * (taxi + 9), 4.2, p.z + dir[1] * (taxi + 9)];
    flight = { d, t: 0, p0: p, dir, yaw, taxi, az0: camAz, hd0: hero.group.rotation.y,
      P: [lift, [lift[0] + dir[0] * 18, 9, lift[2] + dir[1] * 18], [lift[0] + dir[0] * 36 + 10, 16, lift[2] + dir[1] * 36 - 6], [lift[0] + dir[0] * 70, 26, lift[2] + dir[1] * 70 - 14]] };
    plane.position.copy(p); plane.rotation.set(0, yaw, 0); plane.scale.setScalar(0.001); plane.userData.gear.scale.set(1, 1, 1);
    showPlace('海の向こうへ', 'グローバルプロジェクト・採用情報', 3200);
  }
  const pp = new THREE.Vector3(), pn = new THREE.Vector3(), look = new THREE.Vector3();
  function flightStep(t, dt, ctx) {
    const f = flight; f.t += dt; const tt = f.t, p0 = f.p0, [ux, uz] = f.dir;
    // 変身：くるっと回って少し浮き、「ぽん」で紙吹雪と輪 → 主人公を隠し、旅客機がはずんで出る（行き過ぎて戻る）
    if (tt < T.pon) { hero.group.visible = true; hero.group.rotation.y = f.hd0 + ease(tt / T.pon) * Math.PI * 4; hero.group.position.y = Math.sin(tt / T.pon * Math.PI) * 0.8; }
    else if (!f.pon) { f.pon = true; hero.group.visible = false; hero.group.position.y = 0; confetti.burst(p0); plane.visible = true; }
    if (f.pon) {
      const k = Math.min(1, (tt - T.pon) / (T.settle - T.pon)), bounce = 1 + Math.sin(k * Math.PI * 1.5) * 0.14 * (1 - k);
      plane.scale.setScalar(PS * Math.max(0.001, Math.min(1, k * 3)) * bounce);
    }
    // 走って離陸：だんだん速く（地上 7）→ 機首を上げて上がり、車輪を畳む → 海の上を遠くへ
    let x = p0.x, y = 0, z = p0.z, pitch = 0, roll = 0;
    if (tt > T.settle && tt <= T.liftoff) { const s = f.taxi * ((tt - T.settle) / (T.liftoff - T.settle)) ** 2; x += ux * s; z += uz * s; }
    else if (tt > T.liftoff && tt <= T.climb) { const k = (tt - T.liftoff) / (T.climb - T.liftoff), s = f.taxi + 9 * (k * 0.8 + k * k * 0.2); x += ux * s; z += uz * s; y = 4.2 * k * k; pitch = -0.28 * Math.sin(k * Math.PI * 0.5); plane.userData.gear.scale.set(1, Math.max(0.001, 1 - k * 1.5), 1); }
    else if (tt > T.climb) {
      const u = Math.min(1, (tt - T.climb) / (T.end - T.climb)), w = u * (0.85 + 0.15 * u);
      const at = (q) => [0, 1, 2].map((i) => bez(f.P[0][i], f.P[1][i], f.P[2][i], f.P[3][i], q));
      [x, y, z] = at(w); const [nx, ny, nz] = at(Math.min(1, w + 0.02));
      pp.set(x, y, z); pn.set(nx, ny, nz); plane.position.copy(pp); plane.lookAt(pn); roll = Math.sin(u * Math.PI) * 0.35; plane.rotateZ(-roll);
      plane.userData.gear.scale.set(1, 0.001, 1);
    }
    if (tt <= T.climb) { plane.position.set(x, y, z); plane.rotation.set(pitch, f.yaw, 0, 'YXZ'); }
    // カメラ：旅客機の斜め後ろから。変身の間は横から 3/4 で見せ、離陸の後は後ろへ回り、遠ざかるのを見送る
    const want = f.yaw + Math.PI + (tt < T.liftoff ? 0.75 * (1 - ease((tt - T.settle) / 1.6)) : 0);
    camAz = camAz + wrap(want - camAz) * (1 - Math.exp(-dt * 2.2));
    look.copy(plane.position).setY(plane.position.y + 1.2); if (tt < T.settle) ctx.target.lerp(look, 1 - Math.exp(-dt * 6)); else ctx.target.copy(look);   // 走り出したら旅客機にぴったり付いていく（遅れると画面の端へ逃げた）
    const k2 = ease((tt - T.liftoff) / 2.4), dist = 20 + k2 * 8, pitchDeg = clearPitch(ctx.target.x, ctx.target.y, ctx.target.z, camAz, 46, 20) * (1 - k2) + 24 * k2;   // 地上では屋根の上から、離陸後は後ろの低めから見送る
    ctx.camera.position.set(...polarCameraPos({ target: [ctx.target.x, ctx.target.y, ctx.target.z], azim: camAz, pitchDeg, dist, time: t, drift: 0 }));
    ctx.camera.lookAt(ctx.target); ctx.setFocus(plane.position.x, plane.position.y, plane.position.z);
    if (ctx.target.distanceTo(lastShadow) > 2) { lastShadow.copy(ctx.target); ctx.fitShadow(ctx.lights, ctx.target); }
    if (tt > T.end - 0.5 && !f.veil) { f.veil = true; fade.classList.add('is-on'); }
    if (tt > T.end && !f.done) { f.done = true; openRoom(f.d); setTimeout(() => fade.classList.remove('is-on'), 60); }
  }
  function backFromFlight() {   // 街に戻る：海辺へ主人公を戻し、旅客機をしまう
    const f = flight; if (!f) return;
    fade.classList.add('is-on');
    setTimeout(() => {
      plane.visible = false; hero.group.visible = true; hero.group.position.set(f.p0.x, 0, f.p0.z); hero.group.rotation.y = f.hd0;
      camAz = f.hd0 + Math.PI; flight = null; ui.classList.remove('is-flying'); here = null;
      setTimeout(() => fade.classList.remove('is-on'), 80);
    }, reduce ? 0 : 460);
  }

  // 組み立てている間の覆い（walk.html の #wk-cover）を外す
  const cover = document.getElementById('wk-cover');
  if (cover) requestAnimationFrame(() => requestAnimationFrame(() => { cover.classList.add('is-off'); setTimeout(() => cover.remove(), 700); }));

  window.__walk = {
    tags: () => DEST.map((d) => ({ id: d.id, shown: d.tag.style.display !== 'none', dist: +(d.dist ?? 0).toFixed(1) })), enter: () => (enter.hidden ? null : enter.textContent),
    hero: () => { const p = hero.group.position; return [+p.x.toFixed(2), +p.z.toFixed(2), +p.y.toFixed(2)]; },
    walkTo: (id) => walkTo(DEST.find((d) => d.id === id)), auto: () => !!auto, autoInfo: () => (auto ? { k: auto.k, n: auto.path.length, path: auto.path.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]) } : null),
    flight: () => (flight ? { t: +flight.t.toFixed(2), plane: plane.position.toArray().map((q) => +q.toFixed(1)), vis: plane.visible, hero: hero.group.visible } : null),
    room: () => (room ? { id: room.id, title: roomEl.querySelector('h2').textContent, go: roomGo.textContent, href: roomGo.getAttribute('href'), imgs: frame.children.length } : null),
    closeRoom, leave: (id) => leave(DEST.find((d) => d.id === id)), jump: () => ctl.jump(), camAz: () => +camAz.toFixed(2),
    map: () => [me.style.left, me.style.top], stick: (x, y) => { if (x === undefined) return stickV; stickV = x == null ? null : [x, y]; if (x == null) ctl.steer(null); }, touch,
    dbg: () => ({ pitch: [+pitchNow.toFixed(1), +pitchCur.toFixed(1)], occ: OCC.length, cam: H.camera.position.toArray().map((q) => +q.toFixed(1)), tgt: lastTgt.toArray().map((q) => +q.toFixed(1)), hides: hidesAt(hero.group.position.x, 1.0, hero.group.position.z, camAz, PITCH, DIST) }),
    ray: () => { const rc = new THREE.Raycaster(), hp = hero.group.position.clone().setY(1.0), cp = H.camera.position.clone(); rc.set(cp, hp.clone().sub(cp).normalize()); rc.far = cp.distanceTo(hp) - 0.5;
      const hit = rc.intersectObjects(H.scene.children, true).filter((h) => h.object.visible && !h.object.isSprite)[0]; if (!hit) return null;
      let o = hit.object; const chain = []; while (o && chain.length < 6) { chain.push(o.name || o.type); o = o.parent; }
      const b = new THREE.Box3().setFromObject(hit.object.parent || hit.object); return { at: hit.point.toArray().map((q) => +q.toFixed(1)), chain, box: [b.min.toArray().map((q) => +q.toFixed(1)), b.max.toArray().map((q) => +q.toFixed(1))], occ: OCC.map((q) => q.map((v) => +v.toFixed(1))) }; },
    free: () => { let n = 0; for (const f of FREE) n += f; return { free: n, all: FREE.length }; },
  };
}
