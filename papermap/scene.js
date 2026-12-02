// クレイス 紙の街 第2版（試作）: HP の3Dの街（public/town3/data/world.json）と同じ並びの5か所を、紙のポップアップにした。
// 本人の指摘（2026-12-01）「クレイス感がない・3Dの街と関係ない」への作り直し。film.html で 10 秒の縦の映像（紙の音＋ピアノ）。
//
// PAPER SPEC
// BRIEF    HP の「仕事の地図」と同じ街：データセンター（左・屋上に光る雲）、クレイス本館（奥の真ん中・ガラスの吹き抜けと左右の棟）、
//          研修棟（右・大きなガラス）、広場（手前の丸い石畳と木）、海の向こう（右奥の海辺に地球）。道に光るネットワークの線。
//          色は第一画面（M2 銅版画×水彩）の紺・生成り・琥珀に合わせる。人物は顔の無い記号の人形。最後にロゴの看板が起き上がる。
// SUBJECT  光る線が広場から本館とデータセンターへ、海辺から地球へつながる。最初に目に入るのは本館と光る線。
// STOCK    厚紙、繊維は控えめ。地面は生成りの水彩紙。
// PALETTE  地面 #e3d5b8 / #cdbf9e、道 #f1e3c4、紺 #1e2b50 / #2b3a5c、生成り #f6ead6、琥珀 #e8a33a、ロゴの青 #2f5f9e、
//          ガラス #7fa6b8、赤茶 #b85a3c、海 #3f6f88 / #2f5a74、木 #6f8a5a / #8c9a62、墨 #2e2418
// LIGHT    dusk（夕日・紫紺の影）。窓と街灯と線が灯る。
// LENS     fov 26°、俯角 46°、くっきりした帯 ~40%、ぼかし最大 ~16px@1080。
// FORMAT   1600x900 の確認用、1080x1920（9:16、10 秒、30fps、音あり）。
// GROUND   生成りの紙、石の道（線の通り道）、広場は同心円の石畳、右奥は海（ちぎった岸）。
// LAYOUT   3Dの街の px 配置を X=(px-768)*0.04, Z=(py-640)*0.06 で写す。
// MOTION   木と小物 → 広場 → データセンター → 研修棟 → 本館 → 地球 → ロゴの看板の順に蝶番で起き上がる。
// LIFE     鳥の群れ、雲の影、蛍、海の小舟。
// SOUND    紙の音（起き上がりごと）＋柔らかいピアノ（72 bpm、C・G/B・Am・F、看板で鐘を1つ）。
// BANNED   スキルの見本の家・木をそのまま使う、AI の人物を社員に見せる、ロゴの形を変える、空や地平線。
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { glideSchedule, polarCameraPos } from 'papercraft/lib/paper-motion.js';
import { renderScoreOffline } from 'papercraft/lib/paper-music.js';
import * as EX from 'papercraft/examples/countryside.js';
import { boxHouse } from 'papercraft/examples/built-ground.js';
import { createLife } from 'papercraft/lib/paper-life.js';
import { createHarness } from './harness.js';
import { PaperSound } from 'papercraft/lib/paper-sound.js';
import { makeCard } from 'papercraft/lib/paperkit-3d.js';
import { claiceHero } from './hero.js';
import { setupWalk } from './walk-ui.js';
// HP の中（?embed）では音を出さない：音の箱を作る所を空にする（作られなければ紙の音は鳴らない）
const IN_SITE = new URLSearchParams(location.search).has('embed') || location.pathname.includes('/papermap/');   // HP の中（試作サイトの papermap/）
if (IN_SITE) PaperSound.prototype.unlock = () => null;

const C = {
  ground: '#e3d5b8', wash: '#cdbf9e', washWarm: '#e8dbbd', road: '#f1e3c4', navy: '#1e2b50', navyB: '#2b3a5c', cream: '#f6ead6',
  amber: '#e8a33a', blue: '#2f5f9e', glass: '#7fa6b8', brick: '#b85a3c', sea: '#3f6f88', seaDeep: '#2f5a74', foam: '#efe6d2',
  leaf: '#6f8a5a', leafB: '#8c9a62', leafC: '#a3884f', ink: '#2e2418', trunk: '#6b4a30', window: '#ffcf6a', stone: '#b9aa8e', wall: '#efe3cb',
};
const FILM = location.pathname.endsWith('film.html');
const MAP = location.pathname.endsWith('map.html');
const WALK = location.pathname.endsWith('walk.html');   // 2026-12-01 試作：紙の街そのものを歩く（3Dの街を紙の街と全く同じにする案）   // 地図の中の紙の街：開くと建物が起き上がり、5つの札から各ページへ
const W = (px, py) => [(px - 768) * 0.04, (py - 640) * 0.06];          // 3Dの街の絵の px → 紙の街の座標
const logoImg = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = './logo3x.png'; });

const H = createHarness({ ground: C.ground, mood: 'dusk', autoOpen: !FILM, roam: FILM || MAP || WALK, crossTurn: FILM || MAP || WALK ? 40 : 0, play: WALK,
  walkArea: WALK ? { x0: -34, x1: 36, z0: -40, z1: 20 } : null,
  ...(WALK ? { maxPR: 1.25, light: { mapSize: 2048 } } : {}),
  view: WALK ? { pitch: 44, dist: 46, target: [-1, 1.5, -5] } : { pitch: 46, dist: 78, target: [-1, 1.5, -5] }, bounds: { x0: -72, x1: 72, z0: -78, z1: 46 }, focus: [-4, 2, -8] });
const P = H.popup;
let rnd = P2.rng(11);
const between = (a, b) => a + rnd() * (b - a);

// ---- 3Dの街の配置（world.json から） ----
const ROADS = [
  { glow: true, pts: [[0, 650], [215, 640], [388, 612], [400, 560], [405, 482], [445, 488], [510, 483], [570, 492], [630, 521]] },
  { glow: true, pts: [[630, 521], [632, 595], [640, 690]] },
  { glow: true, pts: [[630, 521], [683, 497], [737, 459], [725, 436]] },
  { glow: true, pts: [[737, 459], [795, 442], [850, 432], [895, 415], [965, 393], [1030, 363], [1000, 292], [1066, 254]] },
  { glow: false, pts: [[700, 800], [800, 770], [890, 725], [962, 700], [1015, 672]] },
  { glow: false, pts: [[1015, 672], [1180, 610], [1300, 590], [1430, 560], [1600, 540]] },
  { glow: false, pts: [[620, 985], [700, 1080]] },
].map((r) => ({ ...r, pts: r.pts.map(([x, y]) => W(x, y)) }));
const SHORE = [[960, 170], [1000, 215], [1040, 262], [1100, 275], [1200, 286], [1300, 298], [1400, 305], [1536, 302], [1900, 300]].map(([x, y]) => W(x, y));
const PLAZA = { c: W(620, 830), r: 5.2 };
const GLOBE = [19.5, -19.2];
const shoreZ = (x) => { for (let i = 0; i < SHORE.length - 1; i++) { const [x0, z0] = SHORE[i], [x1, z1] = SHORE[i + 1]; if (x >= x0 && x <= x1) return z0 + (z1 - z0) * (x - x0) / (x1 - x0); } return x < SHORE[0][0] ? -1e9 : SHORE.at(-1)[1]; };
const inSea = (x, z, m = 0) => x > SHORE[0][0] - m && z < shoreZ(x) + m;
const segDist = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
const roadDist = (x, z) => Math.min(...ROADS.flatMap((r) => r.pts.slice(1).map((b, i) => segDist(x, z, r.pts[i], b))));

// ---- 地面 ----
H.printGround(({ g, ppu, X, Z, rnd: r, washes, torn, drifts }) => {
  washes([C.wash, C.washWarm, C.wash, C.washWarm, C.wash]);
  // 海（右奥）：ちぎった生成りの岸と、海の紙、波の印
  const far = H.bounds.z0 - 4, right = H.bounds.x1 + 4;
  torn([[SHORE[0][0] - 1.2, far], ...SHORE.map(([x, z]) => [x, z + 1.3]), [right, SHORE.at(-1)[1] + 1.3], [right, far]], C.foam);
  torn([[SHORE[0][0], far], ...SHORE, [right, SHORE.at(-1)[1]], [right, far]], C.sea, 'rgba(250,240,220,0.3)');
  for (let k = 0; k < 260; k++) { const x = SHORE[0][0] + r() * (right - SHORE[0][0]), z = far + r() * (shoreZ(x) - far - 1); if (!inSea(x, z)) continue;
    const l = (0.6 + r()) * ppu; g.strokeStyle = k % 3 ? P2.rgba(C.foam, 0.7) : P2.rgba(C.seaDeep, 0.85); g.lineWidth = 0.11 * ppu;
    g.beginPath(); g.moveTo(X(x) - l / 2, Z(z)); g.quadraticCurveTo(X(x), Z(z) - 0.12 * ppu, X(x) + l / 2, Z(z)); g.stroke(); }
  // 広場：同心円の石畳
  const [pcx, pcz] = PLAZA.c;
  for (let k = 6; k >= 1; k--) { g.fillStyle = k % 2 ? P2.shade(C.stone, 0.18) : P2.shade(C.stone, 0.08); g.beginPath(); g.arc(X(pcx), Z(pcz), PLAZA.r * k / 6 * ppu, 0, 7); g.fill();
    g.strokeStyle = P2.rgba(P2.shade(C.stone, -0.35), 0.5); g.lineWidth = 0.06 * ppu; g.stroke(); }
  // 道：縁の濃い線 → 石の帯 → 光るネットワークの線（琥珀の点線）
  const stroke = (pts, w, style, dash = null) => { g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = style; g.lineWidth = w * ppu; if (dash) g.setLineDash(dash.map((d) => d * ppu));
    g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); g.restore(); };
  for (const rd of ROADS) stroke(rd.pts, 3.3, P2.rgba(P2.shade(C.stone, -0.25), 0.55));
  for (const rd of ROADS) stroke(rd.pts, 2.9, C.road);
  for (const rd of ROADS) if (rd.glow) { stroke(rd.pts, 0.55, P2.rgba(C.amber, 0.35)); stroke(rd.pts, 0.22, C.amber, [0.5, 0.45]); }
  // 海辺から地球へ伸びる線
  stroke([W(1066, 254), [14.5, -21.5], [GLOBE[0] - 1, GLOBE[1] - 0.6]], 0.22, C.amber, [0.5, 0.45]);
  // 海の向こうへ（海底の線）
  for (const dz of [-3, 3]) stroke([[GLOBE[0] + 1, GLOBE[1] - 1], [GLOBE[0] + 10, GLOBE[1] - 14 + dz], [GLOBE[0] + 30, GLOBE[1] - 30 + dz * 2]], 0.18, P2.rgba(C.amber, 0.8), [0.5, 0.55]);
  drifts((x, y) => { if (r() < 0.8) { g.strokeStyle = P2.rgba(r() < 0.5 ? '#7a8456' : '#98a066', 0.65); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 5 - r() * 4); g.stroke(); }
    else { g.fillStyle = r() < 0.5 ? C.cream : C.amber; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); } });
});

// ---- 印刷（建物の正面・看板・地球・雲） ----
const D = P2.draw2;
const paintOffice = ({ wall, floors = 3, cols = 5, glass = false, lit = 0.55, seed = 1, atrium = false }) => (Pp) => {
  const { box, g } = Pp; const r = P2.rng(seed);
  Pp.gradient(P2.shade(wall, 0.08), P2.shade(wall, -0.1), 0.5);
  Pp.draw(() => {
    const fh = box.h / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = box.y0 + f * fh;
      g.fillStyle = P2.shade(wall, -0.22); g.fillRect(box.x0, y0 + fh * 0.9, box.w, fh * 0.07);
      for (let c = 0; c < cols; c++) {
        const cw = box.w * 0.9 / cols, wx = box.x0 + box.w * 0.05 + c * cw, mid = atrium && Math.abs(c - (cols - 1) / 2) < 1;
        g.fillStyle = r() < lit || mid ? '#ffd37a' : (glass ? C.glass : '#5d7790');
        g.fillRect(wx + cw * (glass || mid ? 0.04 : 0.15), y0 + fh * (mid ? 0.05 : 0.2), cw * (glass || mid ? 0.92 : 0.7), fh * (mid ? 0.85 : 0.58));
        if (glass) { g.fillStyle = P2.rgba(C.navy, 0.5); g.fillRect(wx + cw * 0.47, y0 + fh * 0.2, cw * 0.06, fh * 0.58); }
      }
    }
    if (atrium) { g.fillStyle = C.navy; g.fillRect(box.x0 + box.w * 0.44, box.y0, box.w * 0.12, box.h / floors * 0.55); }   // 入口
  });
  Pp.innerShade(P2.shade(wall, -0.5), { alpha: 0.3, blurPx: 8 });
};
const paintDC = (Pp) => {
  const { box, g } = Pp;
  Pp.gradient(P2.shade('#d8dde2', 0.06), P2.shade('#d8dde2', -0.12), 0.5);
  Pp.layer((gg) => { gg.fillStyle = C.navy; gg.fillRect(box.x0 + box.w * 0.06, box.y0 + box.h * 0.08, box.w * 0.88, box.h * 0.8); }, C.navy, { lip: 0.6 });
  Pp.draw(() => { for (let f = 0; f < 3; f++) for (let i = 0; i < 10; i++) { const x = box.x0 + box.w * (0.09 + i * 0.083), y = box.y0 + box.h * (0.12 + f * 0.26);
    g.fillStyle = '#41557d'; g.fillRect(x, y, box.w * 0.06, box.h * 0.2);
    for (let j = 0; j < 3; j++) { g.fillStyle = (i + j + f) % 3 ? C.amber : '#9fd0c8'; g.fillRect(x + box.w * 0.012, y + box.h * (0.04 + j * 0.055), box.w * 0.018, box.h * 0.02); } } });
  Pp.innerShade(P2.shade('#d8dde2', -0.5), { alpha: 0.3, blurPx: 8 });
};
const flatRoof = (col) => (Pp) => { const { box, g } = Pp; Pp.gradient(P2.shade(col, 0.1), P2.shade(col, -0.1), 0.5);
  Pp.draw(() => { g.fillStyle = P2.rgba('#e9eef7', 0.4); for (let i = 1; i < 5; i++) g.fillRect(box.x0 + box.w * i / 5, box.y0, box.w * 0.012, box.h); }); };
const glowing = (h) => { H.glowing(h.group); return h; };
const keep = [], mark = (x, z, r) => keep.push([x, z, r]);
// 歩く版の当たり（2026-12-02 本人「当たりの判定が厳しい・進みにくい」）：建物は丸ではなく実際の四角（以前は幅の0.55倍の丸で、
// 前の道までふさいでいた）。木・街灯・長椅子・人形は小さな丸。[x, z, r] は丸、[x, z, 横の半分, 奥の半分] は四角
const WB = [], OCC = [];   // OCC：歩く版のカメラが主人公を隠さないための建物の箱 [x, z, 横の半分, 奥の半分, 高さ]
const walkBlocked = (x, z, m = 0) => WB.some((b) => (b.length === 3 ? Math.hypot(x - b[0], z - b[1]) < b[2] + m : Math.abs(x - b[0]) < b[2] + m && Math.abs(z - b[1]) < b[3] + m));
const ROLE = { fill: [], plaza: [], dc: [], edu: [], hq: [], globe: [], sign: [] };
const building = (role, px0, px1, base, { depth = 6, wallH = 5, roofH = 0.8, roof = '#5d6b82', front, yaw = 0, seed = 1, scale = 1 }) => {
  const [x0] = W(px0, 0), [x1] = W(px1, 0), [, zb] = W(0, base), w = Math.min(14, (x1 - x0) * scale), x = (x0 + x1) / 2, z = zb - depth / 2;
  const node = boxHouse({ w, d: depth, wallH, roofH, windows: 0, chimney: false, colors: { wall: C.wall, roof, window: C.window, door: C.navy, ink: C.ink }, paper: H.paper, seed, print: H.cardOpts(x, z), paints: { front, roof: flatRoof(roof) } });
  const h = glowing(P(null, null, { node, height: wallH + roofH, x, z, yaw, solid: WALK ? 0 : w * 0.55 }));
  if (WALK) { WB.push([x, z, w / 2 + 0.35, depth / 2 + 0.35]); OCC.push([x, z, w / 2, depth / 2, wallH + roofH + 0.3]); }
  ROLE[role].push(h); mark(x, z, Math.max(w, depth) * 0.6); return { h, x, z, w, wallH, roofH };
};

// ---- 5か所 ----
const dc = building('dc', 22, 352, 597, { depth: 6.5, wallH: 6.4, roofH: 0.6, roof: '#4f5d76', front: paintDC, seed: 41 });
{ // 屋上の光る雲：雲の形の上に、屋根へ下りる琥珀の光の帯（データの行き来）。データセンターのすぐ後ろに立てる
  const top = dc.wallH + dc.roofH;
  const cloud = P2.fromDrawing((g) => { D.rect(g, -0.25, 0, 0.5, top + 2.2); for (const [cx, cy, rr] of [[-2.2, top + 3.2, 1.5], [-0.6, top + 4, 1.9], [1.3, top + 3.7, 1.7], [2.8, top + 3.1, 1.2], [0.2, top + 2.8, 1.6]]) D.ell(g, cx, cy, rr, rr * 0.82); }, { w: 8.4, h: top + 7.4, name: 'dc cloud' });
  ROLE.dc.push(P(cloud, (Pp) => { const { box, g } = Pp; Pp.fill(C.cream); Pp.draw(() => { g.fillStyle = P2.rgba(C.amber, 0.9); g.fillRect(-0.25, box.y0, 0.5, top + 2.0); g.fillStyle = P2.rgba('#ffe7a8', 0.55); g.fillRect(box.x0, box.y0 + top + 2.4, box.w, 0.35); });
    Pp.innerShade('#c9b58a', { alpha: 0.35, blurPx: 10 }); }, { x: dc.x + 1.5, z: dc.z - 3.6, sway: 0.25 }));
}
const hq = building('hq', 530, 760, 425, { depth: 7, wallH: 7.6, roofH: 0.7, roof: C.blue, front: paintOffice({ wall: C.wall, floors: 3, cols: 5, glass: true, lit: 0.7, atrium: true, seed: 5 }), seed: 31 });
building('hq', 378, 540, 447, { depth: 6, wallH: 5.6, roofH: 0.6, roof: C.blue, front: paintOffice({ wall: '#e6dcc6', floors: 3, cols: 4, lit: 0.5, seed: 6 }), seed: 32 });
building('hq', 755, 940, 402, { depth: 6, wallH: 4.2, roofH: 0.6, roof: C.blue, front: paintOffice({ wall: '#e6dcc6', floors: 2, cols: 4, lit: 0.5, seed: 7 }), seed: 33 });
const edu = building('edu', 955, 1345, 645, { depth: 6.5, wallH: 6, roofH: 0.7, roof: C.brick, front: paintOffice({ wall: '#f0e6d2', floors: 3, cols: 6, glass: true, lit: 0.65, seed: 8 }), seed: 51, scale: 0.85 });
building('edu', 750, 960, 640, { depth: 5, wallH: 3.6, roofH: 0.6, roof: C.brick, front: paintOffice({ wall: '#f0e6d2', floors: 2, cols: 4, glass: true, lit: 0.5, seed: 9 }), seed: 52 });
building('fill', 1355, 1700, 455, { depth: 5.5, wallH: 3.8, roofH: 0.6, roof: '#7a6a58', front: paintOffice({ wall: '#e9dcc4', floors: 2, cols: 5, lit: 0.4, seed: 10 }), seed: 61, scale: 0.8 });
building('fill', 1462, 1640, 700, { depth: 5, wallH: 3.4, roofH: 0.6, roof: '#8a6a4a', front: paintOffice({ wall: '#e9dcc4', floors: 2, cols: 3, lit: 0.6, seed: 11 }), seed: 62 });
H.spots.hq = [hq.x, hq.z]; H.spots.dc = [dc.x, dc.z]; H.spots.edu = [edu.x, edu.z];

// 地球（海の向こう）：海辺に立つ丸いカード。第一画面の地球に合わせて、紺の海に経線・緯線、生成りの陸、光る日本から琥珀の線
{
  const R = 4, CY = R + 1.1, globe = P2.fromDrawing((g) => { D.ell(g, 0, CY, R, R); D.rect(g, -0.25, 0, 0.5, 1.4); D.rect(g, -1.3, 0, 2.6, 0.32, 0.1); }, { w: 2 * R + 0.4, h: 2 * R + 1.4, name: 'globe' });
  const blob = (r, cx, cy, rx, ry, n = 14) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, k = 0.72 + r() * 0.5; return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]; });
  ROLE.globe.push(P(globe, (Pp) => {
    const { g } = Pp, r = P2.rng(77); Pp.fill('#6b5a48');
    Pp.layer((gg) => { gg.fillStyle = C.navyB; gg.beginPath(); gg.arc(0, CY, R, 0, 7); gg.fill(); }, C.navyB, { lip: 0.6 });
    Pp.draw(() => { g.save(); g.beginPath(); g.arc(0, CY, R * 0.98, 0, 7); g.clip(); g.strokeStyle = P2.rgba('#9fb6cf', 0.5); g.lineWidth = 0.05;   // 経線・緯線（銅版画の網）
      for (let k = -3; k <= 3; k++) { g.beginPath(); g.ellipse(0, CY, R * Math.abs(Math.cos(k / 4 * 1.4)) + 0.01, R, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(-R, CY + k * R / 4); g.lineTo(R, CY + k * R / 4); g.stroke(); }
      g.restore(); });
    Pp.layer((gg) => { gg.fillStyle = '#e9dcc0';   // 陸（形は抽象。左にユーラシア、右下にオーストラリア、右に日本の島）
      for (const [cx, cy, rx, ry] of [[-1.2, CY + 1.4, 2.0, 1.3], [-0.2, CY - 0.5, 0.9, 1.2], [-2.6, CY + 0.2, 0.8, 1.1], [2.2, CY - 2.0, 0.9, 0.6]]) { const pts = blob(r, cx, cy, rx, ry); gg.beginPath(); pts.forEach(([x, y], i) => (i ? gg.lineTo(x, y) : gg.moveTo(x, y))); gg.closePath(); gg.fill(); } }, '#e9dcc0', { lip: 0.5 });
    Pp.draw(() => { const jx = 1.75, jy = CY + 1.0; g.strokeStyle = C.amber; g.lineWidth = 0.1;
      for (const [tx, ty] of [[-2.6, CY + 2.4], [-2.8, CY + 0.2], [-0.4, CY - 1.0], [2.3, CY - 2.0], [3.4, CY + 2.6]]) { g.beginPath(); g.moveTo(jx, jy); g.quadraticCurveTo((jx + tx) / 2, Math.max(jy, ty) + 1.3, tx, ty); g.stroke(); g.fillStyle = '#ffe7a8'; g.beginPath(); g.arc(tx, ty, 0.12, 0, 7); g.fill(); }
      g.fillStyle = '#ffd37a'; g.beginPath(); g.ellipse(jx, jy, 0.24, 0.5, 0.6, 0, 7); g.fill(); g.fillStyle = P2.rgba('#ffe7a8', 0.45); g.beginPath(); g.arc(jx, jy, 0.75, 0, 7); g.fill(); });
    Pp.innerShade('#101828', { alpha: 0.4, blurPx: 12 }); }, { x: GLOBE[0], z: GLOBE[1], yaw: -0.25, sway: 0.15 }));
  mark(GLOBE[0], GLOBE[1], 4.5); H.spots.globe = GLOBE; WB.push([GLOBE[0], GLOBE[1], 1.6]);
}
// ロゴの看板（最後に起き上がる）：生成りの板にロゴを印刷（形と色はそのまま、何も足さない）。本館へ向かう光る線の上
const SIGN = [GLOBE[0] - 6.8, GLOBE[1] + 2.6];   // 海辺の地球の左隣（最後の場面で地球と一緒に映る）
{
  const bw = 7.8, bh = bw * 240 / 873 + 1.2;
  const sign = P2.fromDrawing((g) => { D.rect(g, -bw / 2, 1.0, bw, bh, 0.25); D.rect(g, -bw / 2 + 0.5, 0, 0.3, 1.2); D.rect(g, bw / 2 - 0.8, 0, 0.3, 1.2); }, { w: bw + 0.2, h: bh + 1.1, name: 'logo sign' });
  ROLE.sign.push(P(sign, (Pp) => { const { g } = Pp; Pp.fill(C.cream); Pp.innerShade('#c9b58a', { alpha: 0.3, blurPx: 8 });
    if (logoImg) Pp.draw(() => { const lw = bw - 1.2, lh = lw * logoImg.height / logoImg.width; g.save(); g.translate(-lw / 2, 1.0 + bh / 2 + lh / 2); g.scale(1, -1); g.drawImage(logoImg, 0, 0, lw, lh); g.restore(); });
    Pp.draw(() => { g.fillStyle = '#6b5a48'; g.fillRect(-bw / 2 + 0.5, 0, 0.3, 1.0); g.fillRect(bw / 2 - 0.8, 0, 0.3, 1.0); }); }, { x: SIGN[0], z: SIGN[1], yaw: -0.1, scale: 1 }));
  mark(SIGN[0], SIGN[1], 4.5); WB.push([SIGN[0], SIGN[1], bw / 2 + 0.2, 0.5]);
}

// ---- 広場：真ん中の木、長椅子、記号の人形、花壇 ----
const mound = (w, h, lobes = 7, depth = 0.18) => P2.shape.mound(rnd, { w, h, lobes, depth });
// 木と茂みは、3Dの街の木（丸い樹冠）に寄せて、葉を丸い房にした紙の木（見本の秋の木の色は使わない）
const roundTree = (h) => { const w = h * 0.78; return [P2.roughen(EX.shape.tree(rnd, { w, h, lobes: 9, canopy: 0.8, trunk: 0.22 }), rnd), EX.paintTree({ leaf: [C.leaf, C.leafB, '#5f7a62'][Math.floor(rnd() * 3)], trunk: C.trunk, ink: C.ink, accents: ['#c3cc94', '#d9b45a'] }, { trunkTop: 0.22, leaves: 18, berries: null })]; };
const K = {
  bush: () => { const w = between(3, 4.8), leaf = ['#6f8a5a', '#8c9a62', '#5f7a62', '#7d8c4e'][Math.floor(rnd() * 4)]; return [P2.roughen(mound(w, w * between(0.45, 0.68), 5 + Math.floor(rnd() * 5), 0.16), rnd), EX.paintBush({ leaf }, { bands: Math.floor(rnd() * 3), flowers: rnd() < 0.3, motifs: rnd() < 0.6 })]; },
  bed: () => [P2.roughen(mound(5, 1.6, 11, 0.25), rnd), EX.paintBush({ leaf: '#6f8a5a' }, { bands: 0, flowers: true, motifs: false })],
  person: (coat) => [P2.fromDrawing((g) => { D.ell(g, 0, 1.55, 0.22, 0.24); D.rect(g, -0.3, 0.55, 0.6, 0.85, 0.2); D.rect(g, -0.22, 0, 0.18, 0.62, 0.05); D.rect(g, 0.04, 0, 0.18, 0.62, 0.05); }, { w: 0.7, h: 1.85, name: 'person' }),
    (Pp) => { const { box, g } = Pp; Pp.fill(coat); Pp.draw(() => { g.fillStyle = '#efd9bd'; g.fillRect(box.x0, box.y0 + box.h * 0.74, box.w, box.h * 0.3); g.fillStyle = '#3a3a3a'; g.fillRect(box.x0, box.y0, box.w, box.h * 0.32); }); }],
  bench: () => [P2.fromDrawing((g) => { D.rect(g, -1, 0.45, 2, 0.18, 0.05); D.rect(g, -1, 0.85, 2, 0.14, 0.05); D.rect(g, -0.9, 0, 0.14, 0.95); D.rect(g, 0.76, 0, 0.14, 0.95); }, { w: 2.1, h: 1.05, name: 'bench' }), EX.paintWood({ wood: '#9a6a40' })],
  lamp: () => [P2.fromDrawing((g) => { D.rect(g, -0.07, 0, 0.14, 2.3); D.rect(g, -0.22, 2.2, 0.44, 0.5, 0.06); D.poly(g, [[-0.3, 2.68], [0, 2.95], [0.3, 2.68]]); }, { w: 0.7, h: 3.0, name: 'lamp' }),
    (Pp) => { const { box, g } = Pp; Pp.fill(C.navy); Pp.draw(() => { g.fillStyle = C.window; g.fillRect(box.x0 + box.w * 0.25, box.y0 + box.h * 0.75, box.w * 0.5, box.h * 0.12); }); }],
  boat: () => [P2.fromDrawing((g) => { D.poly(g, [[-0.95, 0.32], [0.95, 0.32], [0.62, 0], [-0.62, 0]]); D.rect(g, -0.04, 0.3, 0.08, 1.25); D.poly(g, [[0, 0.46], [0, 1.5], [0.72, 0.52]]); }, { w: 2, h: 1.6, name: 'boat' }),
    (Pp) => { const { box, g } = Pp; Pp.fill(C.cream); Pp.draw(() => { g.fillStyle = C.blue; g.fillRect(box.x0 - 1, box.y0 - 1, box.w + 2, box.h * 0.2 + 1); }); }],
};
{
  const [cx, cz] = PLAZA.c; mark(cx, cz, PLAZA.r + 0.6);
  const [tx, tz] = W(522, 704); ROLE.plaza.push(P(...roundTree(8.5), { x: tx, z: tz, cross: true, sway: 0.6 })); mark(tx, tz, 3); WB.push([tx, tz, 1.1]); if (WALK) OCC.push([tx, tz, 2.6, 8.5]);
  for (const [a, rr] of [[0.6, 0.78], [2.3, 0.82], [4.1, 0.8]]) { const bx = cx + Math.cos(a) * PLAZA.r * rr, bz = cz + Math.sin(a) * PLAZA.r * rr; ROLE.plaza.push(P(...K.bench(), { x: bx, z: bz, yaw: -a + Math.PI / 2, scale: 1.2 })); if (WALK) WB.push([bx, bz, 0.7]); }
  const crowd = WALK ? [[0.25, 1.02, C.navy], [0.95, 1.05, '#3d5a80'], [2.0, 1.04, C.navyB], [2.65, 1.02, '#46607e'], [3.75, 1.04, C.navy]].map(([a, rr, coat]) => [Math.cos(a) * PLAZA.r * rr, Math.sin(a) * PLAZA.r * rr, coat])   // 歩く版：広場の縁（長椅子の脇）に寄せて、真ん中を空ける
    : [[-1.2, -0.8, C.navy], [-0.4, -1.3, '#3d5a80'], [1.6, 0.6, C.navyB], [2.2, 0.2, '#46607e'], [-2.4, 1.4, C.navy]];
  for (const [dx, dz, coat] of crowd) { ROLE.plaza.push(P(...K.person(coat), { x: cx + dx, z: cz + dz, yaw: (rnd() - 0.5) * 0.8, scale: 1.25 })); }   // 人形は当たりにしない（ぶつかって止まると進みにくい：本人の第9版）
}
// 光る線の上を、本館とデータセンターへ向かう人形
// 歩く版は、道（光る線）の上から脇へよける：道の中心から 3.8 以上離れた（刷った道の帯は幅 3.3 で、2.6 では帯の縁に立っていた）一番近い所（建物に重ならない所）
const offRoad = (x, z) => { if (!WALK) return [x + 0.4, z]; for (let r = 3.2; r < 8; r += 0.4) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r; if (roadDist(qx, qz) >= 3.8 && !walkBlocked(qx, qz, 0.8) && !inSea(qx, qz, 1)) return [qx, qz]; } return [x + 0.4, z]; };
for (const [px, py, coat] of [[632, 600, C.navy], [636, 560, '#3d5a80'], [400, 540, C.navyB], [700, 480, C.navy]]) { const [x, z] = offRoad(...W(px, py)); ROLE.plaza.push(P(...K.person(coat), { x, z, yaw: -0.3, scale: 1.25 })); mark(x, z, 0.8); }
for (const [px, py] of [[303, 791], [778, 650], [446, 540], [408, 460], [610, 465], [675, 607], [900, 690], [1100, 400], [1250, 315], [250, 640]]) { const [x, z] = W(px, py); const dx = roadDist(x, z) < 1.8 ? 1.8 : 0; ROLE.plaza.push(P(...K.lamp(), { x: x + dx, z, scale: 1.25 })); H.lamp(x + dx, 3.6, z + 0.3, 0.7, 9); mark(x + dx, z, 0.9); if (WALK) WB.push([x + dx, z, 0.35]); }
for (const [px, py] of [[380, 760], [740, 690], [960, 760], [870, 660], [1200, 690], [470, 960], [1050, 840], [560, 620], [800, 540]]) { const [x, z] = W(px, py); if (roadDist(x, z) > 1.8 && keep.every(([hx, hz, r]) => Math.hypot(x - hx, z - hz) > r)) { ROLE.fill.push(P(...K.bed(), { x, z, yaw: (rnd() - 0.5) * 0.6, scale: 0.8, sway: 0.4 })); mark(x, z, 1.6); if (WALK) WB.push([x, z, 1.0]); } }
for (const [x, z] of [[22, -27], [28, -24], [12, -30]]) ROLE.fill.push(P(...K.boat(), { x, z, yaw: 0.3, scale: 1.6, sway: 0.35 }));

// ---- 埋める：木と茂み（道・建物・海・広場を避ける） ----
const free = (x, z, m = 0) => !inSea(x, z, 2 + m) && roadDist(x, z) > 2.2 + m && keep.every(([hx, hz, r]) => Math.hypot(x - hx, z - hz) > r + m);
const cellSeed = (gx, gz, s) => (Math.imul(Math.round(gx * 10), 73856093) ^ Math.imul(Math.round(gz * 10), 19349663) ^ Math.imul(s, 83492791)) >>> 0;
const placed = [];
// 歩く版（WALK）：木と茂みは「一度刷って何度も押す」（H.printed → popup の materials）。茂み16柄・木10柄を使い回し、組み立ての時間を減らす
const STAMP = WALK ? { bush: [], tree: [] } : null;
if (STAMP) {
  rnd = P2.rng(901);
  for (let i = 0; i < 16; i++) { const [pts, paint] = K.bush(); STAMP.bush.push([pts, H.printed(pts, paint)]); }
  for (let i = 0; i < 10; i++) { const [pts, paint] = roundTree(7.6); STAMP.tree.push([pts, H.printed(pts, paint, { cross: true })]); }
}
for (let gz = -48; gz <= 26; gz += 2.6) for (let gx = -46; gx <= 50; gx += 2.6) {
  rnd = P2.rng(cellSeed(gx, gz, 13));
  const x = gx + (rnd() - 0.5) * 2.4, z = gz + (rnd() - 0.5) * 2.4;
  if (!(FILM || MAP || WALK ? true : H.inFrame(x, z, 0.12, 4)) || !free(x, z, 0.8) || placed.some(([px, pz]) => Math.hypot(x - px, z - pz) < 2.4)) continue;
  placed.push([x, z]);
  const lush = 0.5 + 0.3 * Math.sin(x * 0.13 + 1) * Math.sin(z * 0.11 + 2);
  if (STAMP) {
    if (lush > 0.56) { const [pts, mat] = STAMP.tree[Math.floor(rnd() * STAMP.tree.length)]; const sc = between(0.86, 1.18); ROLE.fill.push(P(pts, null, { x, z, cross: true, sway: 0.6, scale: sc, materials: mat })); WB.push([x, z, 0.45]); OCC.push([x, z, 2.2 * sc, 7.6 * sc]); }
    else if (lush > 0.18) { const [pts, mat] = STAMP.bush[Math.floor(rnd() * STAMP.bush.length)]; ROLE.fill.push(P(pts, null, { x, z, yaw: (rnd() - 0.5) * 0.6, scale: 0.8 + rnd() * 0.3, sway: 0.4, materials: mat })); }
  }
  else if (lush > 0.56) ROLE.fill.push(P(...roundTree(between(6.5, 9)), { x, z, cross: true, sway: 0.6 }));
  else if (lush > 0.18) ROLE.fill.push(P(...K.bush(), { x, z, yaw: (rnd() - 0.5) * 0.6, scale: 0.8 + rnd() * 0.3, sway: 0.4 }));
}
rnd = P2.rng(303);
for (const [sx, dz, s] of [[-1.05, 5.5, 2.0], [1.05, 7.2, 2.1]]) { const p = H.groundAt(sx, -1); if (p) { ROLE.fill.push(P(...roundTree(8), { x: p.x, z: p.z + dz, cross: true, scale: s, sway: 0.6 })); if (WALK) WB.push([p.x, p.z + dz, 0.8]); } }

// ---- 生き物 ----
const life = createLife({ scene: H.scene, camera: H.camera, heroHeight: H.heroHeight, seed: 5, wind: [0.9, 0.3] });
life.flock({ size: 5, height: 3.4, colors: ['#f6f1e6', '#e9e2d4'] });
life.cloudShadows({ count: 3 });
life.flyers({ count: 12, colors: ['#ffd27a', '#ffe7a8'], anchors: [PLAZA.c, H.spots.hq, SIGN], roam: 2.4 });
life.setNight(0.5); life.reset(H.target);
H.onStep((t, dt) => life.update(dt, H.target));
H.onRestart(() => life.reset(H.target));

// ---- 映像（film.html）：10 秒。手前の広場から光る線をたどって本館へ寄り、右の海と地球を入れて、最後にロゴの看板が起き上がる ----
if (FILM) {
  // 2つの場面（6.67 秒＝曲の2小節目の終わりで切り替える）：①手前の広場から光る線をたどって本館へ ②海辺の地球とロゴの看板へ寄る
  const CUT = 6.67, ease = (u) => u * u * (3 - 2 * u);
  const s1a = [PLAZA.c[0] - 2, 1.5, PLAZA.c[1] - 4], s1b = [hq.x + 2, 2, hq.z + 6];
  const s2 = [GLOBE[0] * 0.4 + SIGN[0] * 0.6, 4.6, (GLOBE[1] + SIGN[1]) / 2 - 1.5];   // 看板寄り（看板が切れないように）
  H.setCameraController((t, dt, ctx) => {
    let tgt, pos;
    if (t < CUT) { const u = ease(Math.min(1, Math.max(0, (t - 0.4) / (CUT - 1.0)))); tgt = s1a.map((v, i) => v + (s1b[i] - v) * u);
      pos = polarCameraPos({ target: tgt, azim: -0.3 + 0.25 * u, pitchDeg: 50 - 4 * u, dist: 46 + 6 * u, time: t }); }
    else { const u = ease(Math.min(1, (t - CUT) / (10 - CUT - 0.5))); tgt = s2;
      pos = polarCameraPos({ target: tgt, azim: -0.5 - 0.06 * u, pitchDeg: 42, dist: 38 - 4 * u, time: t }); }
    ctx.target.set(...tgt); ctx.camera.position.set(...pos); ctx.camera.lookAt(ctx.target); ctx.fitShadow(ctx.lights, ctx.target);
  });
  H.cue(0.2, () => ROLE.fill.forEach((h, i) => H.fold(h, true, (i % 30) * 0.05)));
  H.cue(1.0, () => ROLE.plaza.forEach((h, i) => H.fold(h, true, i * 0.05)));
  H.cue(2.0, () => ROLE.dc.forEach((h, i) => H.fold(h, true, i * 0.12)));
  H.cue(2.8, () => ROLE.edu.forEach((h, i) => H.fold(h, true, i * 0.12)));
  H.cue(3.6, () => ROLE.hq.forEach((h, i) => H.fold(h, true, [0.2, 0, 0.1][i] ?? 0)));
  H.cue(6.9, () => ROLE.globe.forEach((h) => H.fold(h, true)));
  H.cue(8.0, () => ROLE.sign.forEach((h) => H.fold(h, true)));
  // 柔らかいピアノ：72 bpm（1小節 3.33 秒）、C・G/B・Am・F。看板が起き上がる所で鐘を1つ
  const bar = (chord, mel) => ({ beats: 4, chord, melody: mel, bass: [[0, chord[0], 0.3]] });
  const SCORE = { bpm: 72, seed: 7, wet: 0.36, reverbDuration: 2.6, fadeIn: 0.3, fadeOut: 1.4,
    bars: [bar([36, 43, 52, 55], [[0.5, 64, 0.22], [2, 67, 0.2]]), bar([35, 43, 50, 55], [[0.5, 62, 0.2], [2.5, 67, 0.18]]),
      bar([33, 40, 48, 52], [[0.5, 60, 0.2], [2, 64, 0.22]]), bar([29, 41, 45, 52], [[0, 65, 0.22], [2, 69, 0.2], [3, 67, 0.16]])],
    bells: [{ t: 8.1, midi: 79, vel: 0.1 }] };
  H.setMusicRenderer((sec, sr, fromSec) => renderScoreOffline(SCORE, sec, { sampleRate: sr, from: fromSec }));
}
if (WALK) { // 主人公：広場の手前から。建物・海は通れない
  const doll = claiceHero(H, P2, makeCard, D);
  H.setHero(P(null, null, { node: doll, height: 3.1, x: PLAZA.c[0] + 1.5, z: PLAZA.c[1] + 6, sway: 0.2, scale: 1.25 }), { stride: doll.userData.stride });
  H.walk.block((x, z) => inSea(x, z, 0.6) || walkBlocked(x, z));   // 2026-12-02：keep の丸（置き場所よけ）ではなく、実物の大きさの当たり
}
H.start();
if (WALK) {
  // 試作では、行き先と「地図に戻る」を手元の HP（48733）へ。HP の中に入れる時は '../'
  const BASE = IN_SITE ? '../' : location.port === '48734' ? `${location.protocol}//${location.hostname}:48733/` : 'https://shuyaofficial.github.io/claice-hp-poster/';
  setupWalk({ H, P2, makeCard, D, EX, polarCameraPos, PLAZA, GLOBE, BASE, ASSET: IN_SITE ? '../poster/' : '../poster-ui/', OCC,
    blocked: (x, z) => inSea(x, z, 1.2) || walkBlocked(x, z, 0.9), area: { x0: -34, x1: 36, z0: -40, z1: 20 } });
}
if (MAP) {
  // 地図として読めることを先に：真上寄りから全体を入れ、くっきりの帯を広く、ぼかしを弱く
  const tgt = [1, 1.5, -4];
  H.setCameraController((t, dt, ctx) => { ctx.target.set(...tgt); ctx.camera.position.set(...polarCameraPos({ target: tgt, azim: 0, pitchDeg: 52, dist: 92, time: t, drift: 0.15 }));
    ctx.camera.lookAt(ctx.target); ctx.fitShadow(ctx.lights, ctx.target); ctx.post.o.focusBand = 0.8; ctx.post.o.maxBlur = 6; });
  // ?embed：HP の「仕事の地図」の中（iframe）で使う。リンクは HP の中へ（親の窓で開く）、できあがったら親に知らせる
  const EMBED = new URLSearchParams(location.search).has('embed');
  const BASE = IN_SITE ? '../' : 'https://shuyaofficial.github.io/claice-hp-poster/';
  if (IN_SITE && !EMBED) { const back = document.createElement('a'); back.className = 'back'; back.href = '../index.html#map'; back.textContent = '← HP の地図に戻る'; document.body.append(back); }
  const DEST = [['about', 'クレイス', '私たちについて', H.spots.hq, ROLE.hq, 'about/index.html'], ['business', 'データセンター', '事業内容', H.spots.dc, ROLE.dc, 'business/index.html'],
    ['education', '研修室', 'フォローアップ制度', H.spots.edu, ROLE.edu, 'education/index.html#followup'], ['photo', '広場', 'CLAICE Photo', PLAZA.c, ROLE.plaza, 'photo/index.html'],
    ['recruit', '海の向こう', '採用情報', GLOBE, ROLE.globe, 'recruit/index.html']];
  const box = document.createElement('nav'); box.className = 'pins'; box.setAttribute('aria-label', '仕事の地図'); document.body.append(box);
  const v = new H.THREE.Vector3();
  const pins = DEST.map(([id, label, sub, [x, z], group, href], i) => {
    const a = document.createElement('a'); a.className = 'pin'; a.href = BASE + href; a.dataset.id = id; a.setAttribute('aria-label', `${label}（${sub}）`);
    if (EMBED) a.target = '_top';
    a.innerHTML = `<b>${i + 1}</b><span>${label}<small>${sub}</small></span>`; box.append(a);
    let busy = false;   // 札に触れると、その建物が一度たたまれて起き上がる（紙の手応え）。動きを減らす設定では動かさない
    const flap = () => { if (busy || matchMedia('(prefers-reduced-motion: reduce)').matches) return; busy = true; group.forEach((h) => H.fold(h, false, 0)); setTimeout(() => { group.forEach((h, k) => H.fold(h, true, k * 0.08)); setTimeout(() => (busy = false), 900); }, 380); };
    a.addEventListener('pointerenter', flap); a.addEventListener('focus', flap);
    return [a, x, z, id === 'recruit' ? 9 : 8.5]; });
  const place = () => { const r = H.renderer.domElement.getBoundingClientRect();
    for (const [a, x, z, y] of pins) { v.set(x, y, z).project(H.camera); a.style.left = `${r.left + (v.x + 1) / 2 * r.width}px`; a.style.top = `${r.top + (1 - v.y) / 2 * r.height}px`; } };
  H.onStep(place); addEventListener('resize', place); setTimeout(place, 50);
  if (EMBED && parent !== window) requestAnimationFrame(() => requestAnimationFrame(() => parent.postMessage({ type: 'papermap:ready' }, location.origin)));
  window.__mapPins = () => pins.map(([a, x, z, y]) => { v.set(x, y, z).project(H.camera); return { id: a.dataset.id, x: +((v.x + 1) * 50).toFixed(1), y: +((1 - v.y) * 50).toFixed(1) }; });
}

