// 区間3・担当A：当たりと歩ける所。2026-11-24。
// 壁＝建物の箱・木の幹・街灯の柱・海（海岸の線の奥）・世界の端。花壇とベンチは低い台（heightAt で乗れる）。
// navPath は「歩ける所の格子（0.75m）」の上の A*（8方向）→ 見通しで間引いてなめらかにした道順。光る線のグラフは使わない。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { inPoly } from './layout.js';

const CELL = 0.75;   // 格子の一辺（m）
const HERO_R = 0.45; // 主人公の半径（格子の壁を太らせる量）

export function makeNav(L) {
  const B = L.bounds;
  const colliders = [];
  const add = (min, max, kind, id) => { const b = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)); b.userData = { kind, id }; colliders.push(b); return b; };
  for (const b of L.buildings) add(b.min, b.max, 'building', b.id);
  for (const t of L.trees) add([t.pos[0] - 0.3, 0, t.pos[1] - 0.3], [t.pos[0] + 0.3, 3.2, t.pos[1] + 0.3], 'trunk', t.id);
  for (const p of L.lamps) add([p[0] - 0.14, 0, p[1] - 0.14], [p[0] + 0.14, 4, p[1] + 0.14], 'lamp');
  // 広場の真ん中の木の植え込み（丸い台＝低いので乗れる。幹だけ壁）
  add([L.plaza.tree[0] - 0.5, 0, L.plaza.tree[1] - 0.5], [L.plaza.tree[0] + 0.5, 4, L.plaza.tree[1] + 0.5], 'trunk', 'plaza_tree');
  // 世界の端（高い壁）
  const T = 40, E = 6;
  add([B.xMin - E, -5, B.zMin - E], [B.xMax + E, T, B.zMin], 'edge');
  add([B.xMin - E, -5, B.zMax], [B.xMax + E, T, B.zMax + E], 'edge');
  add([B.xMin - E, -5, B.zMin - E], [B.xMin, T, B.zMax + E], 'edge');
  add([B.xMax, -5, B.zMin - E], [B.xMax + E, T, B.zMax + E], 'edge');
  // 海：海岸の線の奥を 2m 幅の箱の列で（insideWall は多角形で正確に見る）
  const seaZ = (x) => { // x の所の海岸の z（海岸の線の一番手前の交点）
    let z = -Infinity; const s = L.shore;
    for (let i = 1; i < s.length; i++) {
      const [ax, az] = s[i - 1], [bx, bz] = s[i];
      if ((x - ax) * (x - bx) <= 0 && ax !== bx) z = Math.max(z, az + ((x - ax) / (bx - ax)) * (bz - az));
    }
    return z;
  };
  for (let x = L.shore[0][0] - 2; x < B.xMax + 2; x += 2) {
    const z = Math.max(seaZ(x), seaZ(x + 2));
    if (z === -Infinity) continue;
    add([x, -5, B.zMin - E - 30], [x + 2, 3, z], 'sea');
  }

  const inSea = (x, z) => inPoly(x, z, L.seaPoly);
  const bedAt = (x, z) => {
    let h = 0;
    for (const b of L.beds) {
      const dx = x - b.c[0], dz = z - b.c[1];
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2) h = Math.max(h, b.h);
    }
    for (const b of L.benches) {
      const dx = x - b.c[0], dz = z - b.c[1];
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= 0.9 && Math.abs(lz) <= 0.25) h = Math.max(h, 0.45);
    }
    const t = L.plaza.tree; // 木の植え込み（丸い台）
    if (Math.hypot(x - t[0], z - t[1]) < L.plaza.treeR) h = Math.max(h, 0.45);
    return h;
  };
  const heightAt = (x, z) => bedAt(x, z);
  const inBox2 = (x, z, b, r) => x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r;
  const blocked = (x, z, r = 0) => {
    if (x < B.xMin + r || x > B.xMax - r || z < B.zMin + r || z > B.zMax - r) return true;
    if (inSea(x, z)) return true;
    for (const b of colliders) if (b.userData.kind !== 'sea' && b.userData.kind !== 'edge' && inBox2(x, z, b, r)) return true;
    return false;
  };
  const isWalkable = (x, z) => !blocked(x, z, 0);
  const insideWall = (p) => {
    const x = p.x ?? p[0], y = p.y ?? (p.length === 3 ? p[1] : 0), z = p.z ?? (p.length === 3 ? p[2] : p[1]);
    if (x < B.xMin || x > B.xMax || z < B.zMin || z > B.zMax) return true;
    if (y < 2.5 && inSea(x, z)) return true;
    for (const b of colliders) {
      if (b.userData.kind === 'sea' || b.userData.kind === 'edge') continue;
      if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && y >= b.min.y - 0.01 && y < b.max.y) return true;
    }
    return false;
  };

  // ---- 歩ける所の格子 ----
  const nx = Math.ceil((B.xMax - B.xMin) / CELL), nz = Math.ceil((B.zMax - B.zMin) / CELL);
  const grid = new Uint8Array(nx * nz); // 1＝歩ける
  const cx = (i) => B.xMin + (i + 0.5) * CELL, cz = (j) => B.zMin + (j + 0.5) * CELL;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) grid[j * nx + i] = blocked(cx(i), cz(j), HERO_R) ? 0 : 1;
  const cellOf = (x, z) => [Math.floor((x - B.xMin) / CELL), Math.floor((z - B.zMin) / CELL)];
  const ok = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && grid[j * nx + i] === 1;
  const nearestOk = (i, j, maxR = 10) => {
    if (ok(i, j)) return [i, j];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !ok(i + di, j + dj)) continue;
        const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i + di, j + dj]; }
      }
      if (best) return best;
    }
    return null;
  };
  // 格子の上の見通し（太らせた壁に当たらないか）
  const sight = (ax, az, bx, bz) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.5));
    for (let k = 0; k <= n; k++) { const t = k / n; const [i, j] = cellOf(ax + (bx - ax) * t, az + (bz - az) * t); if (!ok(i, j)) return false; }
    return true;
  };
  function navPath(from, to) {
    const fx = from.x ?? from[0], fz = from.z ?? from[1], tx = to.x ?? to[0], tz = to.z ?? to[1];
    const s = nearestOk(...cellOf(fx, fz), 4), g = nearestOk(...cellOf(tx, tz), 10);
    if (!s || !g) return null;
    const N = nx * nz, si = s[1] * nx + s[0], gi = g[1] * nx + g[0];
    const gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = []; // [f, idx]
    const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const h = (i) => { const x = i % nx, z = (i / nx) | 0; const dx = Math.abs(x - g[0]), dz = Math.abs(z - g[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    gs[si] = 0; push(h(si), si);
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false, iter = 0;
    while (heap.length && iter++ < 200000) {
      const [, cur] = pop();
      if (closed[cur]) continue;
      if (cur === gi) { found = true; break; }
      closed[cur] = 1;
      const x = cur % nx, z = (cur / nx) | 0;
      for (const [dx, dz, c] of D) {
        const X = x + dx, Z = z + dz;
        if (!ok(X, Z)) continue;
        if (dx && dz && (!ok(x + dx, z) || !ok(x, z + dz))) continue; // 角を切らない
        const ni = Z * nx + X, ng = gs[cur] + c;
        if (ng < gs[ni]) { gs[ni] = ng; came[ni] = cur; push(ng + h(ni), ni); }
      }
    }
    if (!found) return null;
    const raw = [];
    for (let i = gi; i !== -1; i = came[i]) raw.push([cx(i % nx), cz((i / nx) | 0)]);
    raw.reverse();
    raw[0] = ok(...cellOf(fx, fz)) ? [fx, fz] : raw[0];
    const gok = ok(...cellOf(tx, tz));
    if (gok) raw[raw.length - 1] = [tx, tz];
    // 見通しで間引く（ひもを引く）
    const out = [raw[0]];
    let a = 0;
    while (a < raw.length - 1) {
      let b = raw.length - 1;
      while (b > a + 1 && !sight(raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--;
      out.push(raw[b]); a = b;
    }
    // 角を少し丸める（角の前後 1.2m に点を足す。見通しが保てる時だけ）
    const sm = [out[0]];
    for (let k = 1; k < out.length - 1; k++) {
      const [px, pz] = out[k - 1], [x, z] = out[k], [qx, qz] = out[k + 1];
      const l1 = Math.hypot(x - px, z - pz), l2 = Math.hypot(qx - x, qz - z), r = Math.min(1.2, l1 / 2, l2 / 2);
      const p1 = [x + ((px - x) / l1) * r, z + ((pz - z) / l1) * r], p2 = [x + ((qx - x) / l2) * r, z + ((qz - z) / l2) * r];
      if (sight(p1[0], p1[1], p2[0], p2[1])) sm.push(p1, [(p1[0] + 2 * x + p2[0]) / 4, (p1[1] + 2 * z + p2[1]) / 4], p2); else sm.push([x, z]);
    }
    if (out.length > 1) sm.push(out[out.length - 1]);
    return sm.map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
  }
  return { colliders, insideWall, heightAt, isWalkable, navPath, inSea, grid: { nx, nz, cell: CELL, data: grid, xMin: B.xMin, zMin: B.zMin } };
}
