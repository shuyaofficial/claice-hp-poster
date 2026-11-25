// 箱・柱・板を材質ごとに1つの形にまとめる（描く回数を減らす）。2026-11-24。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

const FACES = [ // [法線, 4隅（0..1 の箱の中の位置）]
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
];
const FACE_KEY = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

export class Batch {
  constructor() { this.parts = {}; }
  _get(k) { return (this.parts[k] ||= { pos: [], nor: [], uv: [], info: [], col: [] }); }
  // 箱。mats は {side, top, bottom, px…} の材質の名前。info=[階の高さ, 種, 0, 0]。rotY は箱の真ん中で回す。skip は描かない面
  box(min, max, mats, info = [3.5, 0, 0, 0], rotY = 0, skip = [], color = [1, 1, 1]) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, c = Math.cos(rotY), s = Math.sin(rotY);
    const tr = (x, z) => (rotY ? [cx + (x - cx) * c + (z - cz) * s, cz - (x - cx) * s + (z - cz) * c] : [x, z]);
    FACES.forEach(([n, q], fi) => {
      const key = FACE_KEY[fi];
      if (skip.includes(key)) return;
      const m = mats[key] || (n[1] === 1 ? mats.top : n[1] === -1 ? mats.bottom : mats.side);
      if (!m) return;
      const P = this._get(m);
      const nn = rotY ? [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c] : n;
      const vs = q.map(([a, b, d]) => { const x = x0 + a * (x1 - x0), y = y0 + b * (y1 - y0), z = z0 + d * (z1 - z0); const [X, Z] = tr(x, z); return [X, y, Z]; });
      const w = Math.max(Math.abs(q[1][0] - q[0][0]) * (x1 - x0), Math.abs(q[1][2] - q[0][2]) * (z1 - z0));
      const uvs = [[0, 0], [w, 0], [w, 1], [0, 1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { P.pos.push(...vs[k]); P.nor.push(...nn); P.uv.push(...uvs[k]); P.info.push(...info); P.col.push(...color); }
    });
  }
  // 好きな形（BufferGeometry）を足す（位置・法線は世界の座標に直して）
  geo(g, mat, matrix, info = [3.5, 0, 0, 0], color = [1, 1, 1]) {
    const G = (g.index ? g.toNonIndexed() : g.clone());
    if (matrix) G.applyMatrix4(matrix);
    if (!G.attributes.normal) G.computeVertexNormals();
    const P = this._get(mat);
    const pa = G.attributes.position, na = G.attributes.normal, ua = G.attributes.uv;
    for (let i = 0; i < pa.count; i++) {
      P.pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); P.nor.push(na.getX(i), na.getY(i), na.getZ(i));
      P.uv.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0); P.info.push(...info); P.col.push(...color);
    }
  }
  meshes(materials, name = 'batch') {
    const out = [];
    for (const [k, P] of Object.entries(this.parts)) {
      if (!P.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(P.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
      g.setAttribute('aInfo', new THREE.Float32BufferAttribute(P.info, 4));
      g.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, materials[k]);
      m.name = name + '_' + k;
      out.push(m);
    }
    return out;
  }
}
