// 区間3・担当A「街の形」：world.json（元の絵の px）→ 3D の位置（m）。2026-11-24。
// projector の数式は区間2の src/town/proj.js と同じ：絵の px (x,y) の地面の点は Z = f*height/(y-cy)、X = (x-cx)*Z/f、three では (X, 0, -Z)。
// こうすると、元の絵のカメラ（または入口の入れ替わりのカメラ）から見た3Dの街が、絵とだいたい同じ構図になる。

export function makeProj(PJ) {
  const depthOf = (y) => (PJ.f * PJ.height) / (y - PJ.cy);
  const g = (x, y) => { const Z = depthOf(y); return [((x - PJ.cx) * Z) / PJ.f, -Z]; }; // → [X, z]
  const heightAt = (y, Z) => PJ.height - ((y - PJ.cy) * Z) / PJ.f; // 奥行き Z の縦の面で、絵の y の高さ
  return { PJ, depthOf, g, heightAt };
}

// 折れ線の長さの所の点
export function polyAt(pts, d) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    if (d <= L || i === pts.length - 1) { const t = L ? Math.min(d / L, 1) : 0; return [ax + (bx - ax) * t, az + (bz - az) * t, Math.atan2(bx - ax, bz - az)]; }
    d -= L;
  }
  return [...pts[0], 0];
}
export const polyLen = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

// 点 (x,z) が多角形の中か
export function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
// 点から線分までの距離
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
export function polyDist(px, pz, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(px, pz, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  return d;
}

// world.json → 3D の配置（すべて m）
export function layout(W, cuts = []) {
  const P = makeProj(W.projector);
  const cutById = Object.fromEntries(cuts.map((c) => [c.id, c]));
  const out = { P, bounds: W.bounds };

  out.buildings = W.buildings.map((b) => {
    const Z = P.depthOf(b.base);
    const x0 = ((b.x0 - W.projector.cx) * Z) / W.projector.f, x1 = ((b.x1 - W.projector.cx) * Z) / W.projector.f;
    const h = b.h ?? P.heightAt(b.top, Z);
    return { ...b, min: [x0, 0, -Z - b.depth], max: [x1, h, -Z], front: -Z };
  });

  const pc = P.g(...W.plaza.c);
  out.plaza = { c: pc, r: W.plaza.r, tree: P.g(...W.plaza.tree), treeR: W.plaza.treeR };
  out.roads = W.roads.list.map((r) => ({ ...r, pts: r.pts.map((p) => P.g(...p)) }));

  // 海岸の線と、海の多角形（海岸の線の奥。右と奥へ大きく）
  const shore = W.shore.pts.map((p) => P.g(...p));
  out.shore = shore;
  const last = shore[shore.length - 1], first = shore[0];
  out.seaPoly = [...shore, [last[0] + 3000, last[1]], [last[0] + 3000, -4000], [first[0] - 60, -4000], [first[0] - 40, first[1] - 300]];
  out.beach = W.shore.beach;
  out.rocks = W.rocks.map(([x, y, s]) => [...P.g(x, y), s]);

  out.beds = W.beds.list.map(([x, y, w, d, h, rot]) => ({ c: P.g(x, y), w, d, h, rot: (rot * Math.PI) / 180 }));
  out.benches = W.benches.list.map(([x, y, rot]) => ({ c: P.g(x, y), rot: (rot * Math.PI) / 180 }));
  out.lamps = W.lamps.list.map(([x, y]) => P.g(x, y));

  const card = (c, H) => ({ id: c.id, src: c.src, pos: P.g(...c.foot), H, aspect: c.bbox[2] / c.bbox[3] });
  out.people = W.people.list.map((id) => cutById[id]).filter(Boolean).map((c) => card(c, 1.75));
  out.trees = [];
  for (const id of W.trees.cut) {
    const c = cutById[id]; if (!c) continue;
    const Z = P.depthOf(c.foot[1]);
    const H = Math.min(Math.max((c.bbox[3] * Z) / W.projector.f * 0.62, 4.5), 11); // 絵の木は大きく描いてある。人の背に合わせて 0.62 倍
    out.trees.push(card(c, H));
  }
  for (const [x, y, H, id] of W.trees.extra) {
    const c = cutById[id]; if (!c) continue;
    out.trees.push({ id: id + '_x' + x, src: c.src, pos: P.g(x, y), H, aspect: c.bbox[2] / c.bbox[3] });
  }

  // 行き先：立つ所と向き（扉の方へ）
  out.dests = W.dests.list.map((d) => {
    const at = P.g(...d.at);
    let face;
    if (d.door) { const dr = P.g(...d.door); face = Math.atan2(dr[0] - at[0], dr[1] - at[1]); } else { face = Math.atan2(pc[0] - at[0], pc[1] - at[1]); }
    return { id: d.id, at, face, radius: d.radius };
  });
  const sp = P.g(...W.spawn.at), sf = P.g(...W.spawn.face);
  out.spawn = { at: sp, yaw: Math.atan2(sf[0] - sp[0], sf[1] - sp[1]) };
  const sh = P.g(...W.seaside.shore), sd = P.g(...W.seaside.dir);
  out.seaside = { shore: sh, dir: Math.atan2(sd[0] - sh[0], sd[1] - sh[1]) };
  out.sky = W.sky;
  out.network = { toGlobe: W.network.toGlobe.map((p) => P.g(...p)) };
  out.dcCloud = W.dcCloud;
  return squeeze(out, W.squeeze);
}

// 街を狭くする（2026-11-25 本人の選択「0.7倍」）：上から見た平面だけを、広場の中心 c へ k 倍に縮める。
// 建物の幅と奥行き・広場の半径・道の幅・花壇・岩も一緒に縮める（重なりの関係が元のまま保たれる）。
// 縦（建物の高さ・ドア・人の背・木の高さ）は変えない＝主人公とドアの高さの釣り合いを保つ。街は少し背の高い、詰まった街に見える。
// 入口のカメラも同じ c へ k 倍に寄せる（app.js の entryPose）ので、入れ替わりの一瞬の平面の構図は絵のまま。
export function squeeze(out, S) {
  const k = S?.k ?? 1;
  if (k === 1) return { ...out, squeeze: { k: 1, c: [0, 0] } };
  const c = S.center === 'plaza' ? out.plaza.c : S.center;
  const q = ([x, z, ...rest]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k, ...rest];
  const B = out.bounds;
  const [bx0, bz0] = q([B.xMin, B.zMin]), [bx1, bz1] = q([B.xMax, B.zMax]);
  const shore = out.shore.map(q);
  const last = shore[shore.length - 1], first = shore[0];
  return {
    ...out,
    squeeze: { k, c },
    bounds: { ...B, xMin: bx0, xMax: bx1, zMin: bz0, zMax: bz1 },
    buildings: out.buildings.map((b) => {
      const [x0, z0] = q([b.min[0], b.min[2]]), [x1, z1] = q([b.max[0], b.max[2]]);
      return { ...b, depth: b.depth * k, min: [x0, b.min[1], z0], max: [x1, b.max[1], z1], front: z1 };
    }),
    plaza: { ...out.plaza, c: q(out.plaza.c), r: out.plaza.r * k, tree: q(out.plaza.tree), treeR: out.plaza.treeR * k },
    roads: out.roads.map((r) => ({ ...r, w: r.w * k, pts: r.pts.map(q) })),
    shore,
    seaPoly: [...shore, [last[0] + 3000, last[1]], [last[0] + 3000, -4000], [first[0] - 60, -4000], [first[0] - 40, first[1] - 300]],
    beach: out.beach * k,
    rocks: out.rocks.map(([x, z, s]) => [...q([x, z]), s * k]),
    beds: out.beds.map((b) => ({ ...b, c: q(b.c), w: b.w * k, d: b.d * k })),
    benches: out.benches.map((b) => ({ ...b, c: q(b.c) })),
    lamps: out.lamps.map(q),
    people: out.people.map((p) => ({ ...p, pos: q(p.pos) })),
    trees: out.trees.map((p) => ({ ...p, pos: q(p.pos) })),
    dests: out.dests.map((d) => ({ ...d, at: q(d.at) })),
    spawn: { ...out.spawn, at: q(out.spawn.at) },
    seaside: { ...out.seaside, shore: q(out.seaside.shore) },
    network: { toGlobe: out.network.toGlobe.map(q) },
  };
}
