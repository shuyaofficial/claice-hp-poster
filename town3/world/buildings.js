// 区間3・担当A：建物を箱を組んで作る（屋上の小屋・張り出し・ガラスの面・窓の並び）。2026-11-24。
// データセンターは前の面が切れていて、3段の床にサーバーの棚と光る線が見える（本人の答え「覗き込む」）。屋上に光る雲。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { toonMaterial, glowLineMaterial, glowSpriteMaterial, PAT } from '../render/toon.js';

const rnd = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function buildBuilding(bb, b, ctx) {
  const [x0, , z0] = b.min, [x1, h, z1] = b.max; // z1 = 前の面（手前）
  const seed = rnd(b.x0 + b.base);
  const fh = h / (b.floors || Math.max(1, Math.round(h / 4)));
  const info = [fh, seed, 0, 0];
  const W = x1 - x0, D = z1 - z0;
  const B = ctx.L.bounds, M = 15; // 歩ける所から 15m 以内か
  const near = !(x1 < B.xMin - M || x0 > B.xMax + M || z1 < B.zMin - M || z0 > B.zMax + M);
  if (b.style === 'dc') return buildDC(bb, b, ctx);
  if (b.style === 'house') {
    bb.box([x0, 0, z0], [x1, h, z1], { side: 'house', top: 'roof' }, info);
    // 切妻の屋根
    const g = new THREE.BufferGeometry();
    const r = h + Math.min(W, D) * 0.35, e = 0.5;
    const P = [[x0 - e, h, z0 - e], [x1 + e, h, z0 - e], [x1 + e, h, z1 + e], [x0 - e, h, z1 + e], [x0 - e, r, (z0 + z1) / 2], [x1 + e, r, (z0 + z1) / 2]];
    const tri = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat().flatMap((i) => P[i]), 3)); g.computeVertexNormals();
    bb.geo(g, seed > 0.5 ? 'tile' : 'roofblue', null, info);
    return;
  }
  if (b.style === 'glass') { // 研修棟：下の階は少し引っ込み、上の2階が張り出す大きなガラス
    const f1 = fh * 1.05;
    bb.box([x0 + 1.2, 0, z0 + 0.6], [x1 - 1.2, f1, z1 - 1.6], { side: 'glass', top: 'slab' }, [f1, seed, 0, 0]);
    bb.box([x0, f1, z0], [x1, f1 + 0.6, z1], { side: 'slab', top: 'slab', bottom: 'slab' }, info);
    bb.box([x0 + 0.3, f1 + 0.6, z0 + 0.3], [x1 - 0.3, h - 0.7, z1 - 0.3], { side: 'glass', top: 'roof' }, [(h - f1 - 1.3) / 2, seed, 0, 0]);
    bb.box([x0, h - 0.7, z0], [x1, h, z1], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
    // 縦の白い柱（ガラスの角）
    for (const x of [x0, x1 - 0.5]) bb.box([x, f1, z1 - 0.5], [x + 0.5, h, z1], { side: 'slab', top: 'slab' }, info);
    if (near) facade(bb, { min: [x0 + 0.3, 0, z0 + 0.3], max: [x1 - 0.3, h, z1 - 0.3] }, ['pz', 'px', 'nx', 'nz'], (h - f1 - 1.3) / 2, 'glass', f1 + 0.6, h - 0.7);
    // 屋上の小屋
    bb.box([x0 + W * 0.45, h, z0 + D * 0.3], [x0 + W * 0.7, h + 2.6, z0 + D * 0.75], { side: 'wall2', top: 'roof' }, [2.6, seed, 0, 0]);
    // 入口のひさしと扉の前の段
    const dx = x0 + W * 0.18;
    bb.box([dx - 2.2, 3.3, z1 - 1.6], [dx + 2.2, 3.55, z1 + 1.8], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
    for (let k = 0; k < 3; k++) bb.box([dx - 4 + k * 0.3, 0, z1 - 1.6 + 0.01], [dx + 4 - k * 0.3, 0.17 * (k + 1), z1 + 2.6 - k * 0.9], { side: 'stone', top: 'stone' }, info);
    return;
  }
  if (b.style === 'glass_low') {
    bb.box([x0, 0, z0], [x1, h - 0.5, z1], { side: 'glass', top: 'roof' }, info);
    bb.box([x0 - 0.3, h - 0.5, z0 - 0.3], [x1 + 0.3, h, z1 + 0.3], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
    bb.box([x0, fh - 0.3, z1 - 0.01], [x1, fh + 0.2, z1 + 0.2], { side: 'slab', top: 'slab' }, info);
    if (near) facade(bb, b, ['pz', 'px', 'nx'], fh, 'glass', 0, h - 0.5);
    return;
  }
  if (b.style === 'atrium') { // クレイス本館：前の面は2〜3階の吹き抜けのガラス、横は石の壁
    bb.box([x0, 0, z0], [x1, h - 0.6, z1], { side: 'wallw', pz: 'glass', top: 'roof' }, info);
    bb.box([x0 - 0.4, h - 0.6, z0 - 0.4], [x1 + 0.4, h, z1 + 0.4], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
    if (near) facade(bb, { min: b.min, max: [x1, h - 0.6, z1] }, ['px', 'nx', 'nz'], fh, 'office', 0, h - 0.6);
    // ガラスの縦の枠を太く（石の柱）
    for (let k = 0; k <= 4; k++) { const x = x0 + (W - 0.6) * (k / 4); bb.box([x, 0, z1 - 0.1], [x + 0.6, h - 0.6, z1 + 0.35], { side: 'slab', top: 'slab' }, info); }
    // 入口のひさし・扉
    const dx = (x0 + x1) / 2;
    bb.box([dx - 3.5, 3.2, z1], [dx + 3.5, 3.5, z1 + 3.2], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
    bb.box([dx - 0.12, 0, z1 + 2.9], [dx + 0.12, 3.2, z1 + 3.1], { side: 'metal', top: 'metal' }, info);
    bb.box([dx - 1.4, 0, z1 + 0.02], [dx + 1.4, 2.5, z1 + 0.12], { side: 'dark', top: 'dark' }, info);
    for (let k = 0; k < 2; k++) bb.box([dx - 5 + k * 0.4, 0, z1], [dx + 5 - k * 0.4, 0.15 * (k + 1), z1 + 4.2 - k * 1.2], { side: 'stone', top: 'stone' }, info);
    // 屋上の小屋（2つ）と緑
    bb.box([x0 + W * 0.15, h, z0 + D * 0.25], [x0 + W * 0.4, h + 2.4, z0 + D * 0.6], { side: 'wall2', top: 'roof' }, [2.4, seed, 0, 0]);
    bb.box([x0 + W * 0.6, h, z0 + D * 0.4], [x0 + W * 0.8, h + 1.6, z0 + D * 0.7], { side: 'wall2', top: 'roof' }, [1.6, seed, 0, 0]);
    return;
  }
  // office（既定）：石の壁＋横長の窓。屋上の縁・小屋・ひさしは種で変える
  const mat = seed > 0.66 ? 'wall2' : seed > 0.33 ? 'wallw' : 'wall';
  bb.box([x0, 0, z0], [x1, h - 0.5, z1], { side: mat, top: 'roof' }, info);
  bb.box([x0 - 0.3, h - 0.5, z0 - 0.3], [x1 + 0.3, h + 0.2, z1 + 0.3], { side: 'slab', top: 'roof', bottom: 'slab' }, info);
  if (near) facade(bb, b, ['pz', 'px', 'nx', 'nz'], fh, 'office', 0, h - 0.5);
  if (W > 8 && seed > 0.25) bb.box([x0 + W * (0.2 + seed * 0.3), h + 0.2, z0 + D * 0.3], [x0 + W * (0.42 + seed * 0.3), h + 2.4, z0 + D * 0.7], { side: 'wall2', top: 'roof' }, [2.2, seed, 0, 0]);
  if (seed > 0.5 && h > 6) { // 2階の張り出し（バルコニーの帯）
    bb.box([x0, fh - 0.2, z1], [x1, fh + 0.25, z1 + 1.2], { side: 'slab', top: 'slab', bottom: 'slab' }, info);
  }
  if (b.id === 'right_cafe') { // 右の街のカフェの傘
    for (let k = 0; k < 2; k++) {
      const x = x0 - 3 - k * 4, z = z1 + 3 + k;
      bb.box([x - 0.05, 0, z - 0.05], [x + 0.05, 2.3, z + 0.05], { side: 'metal', top: 'metal' }, info);
      bb.geo(new THREE.ConeGeometry(1.8, 0.7, 10, 1, true).translate(0, 2.55, 0), 'umbrella', new THREE.Matrix4().makeTranslation(x, 0, z), info);
      bb.box([x - 0.5, 0.7, z - 0.5], [x + 0.5, 0.76, z + 0.5], { side: 'wood', top: 'wood' }, info);
    }
  }
}

// データセンター（覗き込む）：横と後ろの壁・3段の床・前の柱。前の面は開いていて中が見える
function buildDC(bb, b, { SH, extras, updaters, A }) {
  const [x0, , z0] = b.min, [x1, h, z1] = b.max;
  const n = b.floors || 3, fh = (h - 1) / n;
  const info = [fh, 0.37, 0, 0];
  const t = 0.5;
  bb.box([x0, 0, z0], [x0 + t, h, z1], { side: 'dcwall', top: 'slab' }, info, 0, ['px']);
  bb.box([x0 + t - 0.02, 0, z0], [x0 + t, h, z1], { px: 'inner' }, info, 0, ['nx', 'py', 'ny', 'pz', 'nz']);
  bb.box([x1 - t, 0, z0], [x1, h, z1], { side: 'dcwall', top: 'slab' }, info, 0, ['nx']);
  bb.box([x1 - t, 0, z0], [x1 - t + 0.02, h, z1], { nx: 'inner' }, info, 0, ['px', 'py', 'ny', 'pz', 'nz']);
  bb.box([x0, 0, z0], [x1, h, z0 + t], { side: 'dcwall', pz: 'inner', top: 'slab' }, info);
  for (let k = 0; k <= n; k++) { // 床と屋根の板
    const y = k * fh;
    bb.box([x0, y, z0], [x1, y + (k === n ? 1 : 0.45), z1 + 0.3], { side: 'slab', top: k === n ? 'roof' : 'slab', bottom: 'slab' }, info);
    if (k < n) bb.box([x0 + 1, y + fh - 0.18, z0 + 1], [x1 - 1, y + fh - 0.05, z1 - 0.5], { bottom: 'glowpanel' }, info, 0, ['px', 'nx', 'py', 'pz', 'nz']);
  }
  // 屋上の手すり壁
  bb.box([x0, h, z0], [x1, h + 0.9, z0 + 0.3], { side: 'slab', top: 'slab' }, info);
  bb.box([x0, h, z1 - 0.3], [x1, h + 0.9, z1], { side: 'slab', top: 'slab' }, info);
  // 前の柱（角と真ん中）
  for (const x of [x0, (x0 + x1) / 2 - 0.3, x1 - 0.6]) bb.box([x, 0, z1 - 0.6], [x + 0.6, h, z1 + 0.3], { side: 'slab', top: 'slab' }, info);
  // サーバーの棚（各階に2列、前を向く）と光るスイッチ
  const W = x1 - x0;
  const net = [];
  for (let k = 0; k < n; k++) {
    const y = k * fh + 0.45;
    for (const zr of [z1 - 4.2, z1 - 8.4, z1 - 12.4]) {
      for (let x = x0 + 1.6; x < x1 - 4.6; x += 0.66) bb.box([x, y, zr - 1.0], [x + 0.6, y + 2.3, zr], { side: 'rack', top: 'dark' }, [2.3, (k * 7 + x) % 1, 0, 0]);
    }
    // スイッチ（右の壁の前、目の高さ）
    const sx = x1 - 3.6, sy = y + 2.4, sz = z1 - 2.6;
    bb.box([sx - 1.2, sy, sz - 0.5], [sx + 1.2, sy + 0.6, sz + 0.3], { side: 'rack', top: 'dark' }, [0.6, 0.9, 0, 0]);
    net.push([sx, sy + 0.3, sz]);
  }
  // 光る線：スイッチから上へ、屋上から雲へ
  const glowMat = glowLineMaterial(SH, { color: 0xffb14a, speed: 3, gap: 6, tube: true, strength: 0.8 });
  const tube = (pts) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(c, 64, 0.09, 5, false), len = c.getLength(), uv = g.attributes.uv;
    const d = new Float32Array(uv.count); for (let i = 0; i < uv.count; i++) d[i] = uv.getX(i) * len;
    g.setAttribute('aDist', new THREE.BufferAttribute(d, 1));
    return new THREE.Mesh(g, glowMat);
  };
  const cx = (x0 + x1) / 2, top = h + (b.cloudLift ?? 6.5);
  const lines = new THREE.Group(); lines.name = 'dc_lines';
  for (let i = 0; i < net.length; i++) {
    const [sx, sy, sz] = net[i];
    lines.add(tube([[sx - 1.2, sy, sz + 0.35], [x0 + W * 0.6, sy + 0.2, z1 - 0.8], [x0 + W * 0.3, sy + 0.4, z1 - 1.2], [x0 + 2.5, sy + 0.6, z1 - 1.5]]));
  }
  for (let j = 0; j < 4; j++) {
    const x = cx - 3 + j * 2;
    lines.add(tube([[x, h + 0.9, z1 - 4 - j], [x + (j - 1.5) * 0.4, h + 3, z1 - 5 - j * 0.5], [x + (j - 1.5) * 0.9, top - 1.5, z1 - 7]]));
  }
  // 縦の幹線（右の壁の内側）
  lines.add(tube([[x1 - 1.5, 0.5, z1 - 1.8], [x1 - 1.5, h * 0.5, z1 - 1.9], [x1 - 1.6, h + 0.5, z1 - 2.2]]));
  lines.children.forEach((m) => (m.renderOrder = 3));
  extras.add(lines);
  // 屋上の光る雲（区間1の雲の絵の板）と光
  const cloud = new THREE.Group(); cloud.name = 'dc_cloud'; cloud.position.set(cx, top, z1 - 7);
  const S = b.cloudSize ?? 13;
  if (A.dcCloud) {
    new THREE.TextureLoader().loadAsync(A.dcCloud.src).then((tx) => {
      tx.colorSpace = THREE.NoColorSpace;
      const asp = A.dcCloud.bbox[3] / A.dcCloud.bbox[2];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(S, S * asp).translate(0, S * asp * 0.35, 0), toonMaterial(SH, { map: tx, pat: PAT.glow, card: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
      m.renderOrder = 4; m.name = 'dc_cloud_card'; cloud.add(m);
    }).catch(() => {});
  }
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowSpriteMaterial({ color: 0xffc35a, strength: 0.75 }));
  halo.scale.setScalar(S * 1.6); halo.position.y = S * 0.3; halo.renderOrder = 3; cloud.add(halo);
  extras.add(cloud);
  updaters.push((dt, t, auto) => { cloud.position.y = top + (auto ? Math.sin(t * 0.6) * 0.25 : 0); });
}

// 壁の段（歩ける所から 15m 以内の建物だけ）：窓の上のひさし・窓の下の台・窓の間の柱を、壁から 10〜25cm 手前に出した細い箱で。
// 位置は壁の絵（wall_office：3 つの窓の組×2 段で 1 枚。横の長さ 2×階の高さ×1.768）の窓に合わせる。1 階は歩く人に当たらないよう、ひさしだけ
export function facade(bb, b, sides, fh, kind = 'office', y0 = 0, y1 = null) {
  const [x0, , z0] = b.min, [x1, h, z1] = b.max;
  const top = y1 ?? h - 0.5;
  const Wt = 2 * fh * 1.768, cw = kind === 'glass' ? Wt / 6 : Wt / 3;
  const info = [fh, 0.5, 0, 0];
  for (const sd of sides) {
    const alongX = sd === 'pz' || sd === 'nz';
    const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1;
    const out = sd === 'pz' || sd === 'px' ? 1 : -1;
    const w0 = sd === 'pz' ? z1 : sd === 'nz' ? z0 : sd === 'px' ? x1 : x0; // 壁の面
    const slab = (u0, u1, ya, yb, d) => {
      const lo = Math.min(w0, w0 + out * d), hi = Math.max(w0, w0 + out * d);
      if (alongX) bb.box([u0, ya, lo], [u1, yb, hi], { side: 'slab', top: 'slab', bottom: 'slab' }, info);
      else bb.box([lo, ya, u0], [hi, yb, u1], { side: 'slab', top: 'slab', bottom: 'slab' }, info);
    };
    for (let y = y0; y + fh <= top + 0.01; y += fh) {
      if (kind === 'glass') { if (y > y0) slab(a0, a1, y - 0.08, y + 0.1, 0.22); continue; }
      slab(a0, a1, y + 0.76 * fh, y + 0.76 * fh + 0.12, 0.26); // ひさし
      if (y > y0) slab(a0, a1, y + 0.27 * fh - 0.1, y + 0.27 * fh, 0.13); // 窓の下の台
    }
    // 窓の間の柱（2 階から上）
    const k0 = Math.ceil((a0 + 0.3) / cw), k1 = Math.floor((a1 - 0.3) / cw);
    const fw = kind === 'glass' ? 0.12 : Math.min(0.45, cw * 0.09);
    for (let k = k0; k <= k1 && k - k0 < 40; k++) {
      const u = k * cw;
      slab(u - fw / 2, u + fw / 2, y0 + fh, top, kind === 'glass' ? 0.1 : 0.12);
    }
  }
}
