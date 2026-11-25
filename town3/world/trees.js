// 区間3・担当A：立体の木（幹と枝＋小さな葉の房をたくさん）。区間1の切り絵の板は近くで見ると平らでぼけるので、木は立体で作る。2026-11-24。
// 色は元の絵の木（区間1の切り絵 tree_* の上の方の平均色）に合わせ、黄緑・オリーブ・橙・赤の秋の色に。
// 葉の描き方は toon.js の PAT.leaves（親の葉の模様 foliage_green / foliage_autumn を頂点の色に寄せて貼る。aInfo.z=1 が秋の色）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

const RED = new Set(['tree_02', 'tree_07', 'tree_11']); // 元の絵で赤〜橙の木
const PAL = { green: [[0.76, 0.72, 0.34], [0.66, 0.67, 0.33], [0.82, 0.71, 0.33], [0.58, 0.62, 0.32]], red: [[0.90, 0.46, 0.32], [0.93, 0.58, 0.30], [0.84, 0.38, 0.30]] };
const rnd = (s) => { const x = Math.sin(s * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };

// leafBB があれば、玉の葉はそこへ（影を落とすためだけ。画面には描かない）。sprites があれば、葉の板（world/foliage.js）の置き場を足す（2026-11-25）
export function addTrees(bb, trees, leafBB = null, sprites = null) {
  const blob = new THREE.IcosahedronGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, 1, 7, 1).translate(0, 0.5, 0);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  trees.forEach((t, i) => {
    const base = t.id.replace(/_x.*$/, '');
    const s = rnd(i + t.pos[0] * 0.37);
    const isRed = RED.has(base) && !t.id.includes('_x') ? true : s > 0.86;
    const pal = isRed ? PAL.red : PAL.green;
    const col = pal[Math.floor(rnd(i * 3.3) * pal.length) % pal.length];
    const H = t.H, cr = Math.max(1.6, H * 0.30); // 葉の冠の半径
    const th = H * 0.5;
    const [x, z] = t.pos;
    // 幹と3本の枝
    m.compose(new THREE.Vector3(x, 0, z), q.identity(), new THREE.Vector3(H / 8, th + cr * 0.4, H / 8)); bb.geo(trunk, 'bark', m, [1, s, 0, 0]);
    for (const k of [0, 1, 2]) {
      e.set(0, s * 6 + k * 2.1, (k % 2 ? 0.7 : -0.6)); q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, th * 0.75, z), q, new THREE.Vector3(H / 15, cr * 0.95, H / 15)); bb.geo(trunk, 'bark', m, [1, s, 0, 0]);
    }
    // 葉の房：冠の殻の上に小さな房を 14〜20 個（輪郭がでこぼこになり、近くで見ても塊に見えない）＋中を埋める塊
    const cy = th + cr * 0.75;
    const info = [1, s, isRed ? 1 : 0, 0];
    const put = (px, py, pz, r) => {
      e.set(s * 3 + px, s * 5 + pz, 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(x + px, py, z + pz), q, new THREE.Vector3(r, r * 0.85, r));
      const shade = 0.9 + 0.18 * rnd(px * 7 + pz * 3 + i);
      (leafBB || bb).geo(blob, 'leaves', m, info, col.map((c) => c * shade));
    };
    put(0, cy, 0, cr * 0.7);
    if (sprites) { // 葉の板：真ん中に大きな1枚＋冠の殻の上に 8〜10 枚（上から見ても横から見ても絵の葉が重なる）
      const base0 = isRed ? 4 : 0;
      const tint = () => { const v = 0.9 + 0.16 * rnd(sprites.length * 1.7 + i); return [v, v * (0.97 + 0.05 * rnd(sprites.length + 3)), v * 0.96]; };
      sprites.push({ c: [x, cy + cr * 0.1, z], size: cr * 2.3, cell: base0 + Math.floor(rnd(i * 7.1) * 4), tint: tint(), low: 0.2 });
      const ns = 8 + Math.floor(s * 3);
      for (let k = 0; k < ns; k++) {
        const yk = 0.75 - (k + 0.5) / ns * 1.35, rk = Math.sqrt(Math.max(0, 1 - yk * yk)), a = k * 2.39996 + s * 4;
        const rr = cr * 0.72;
        sprites.push({ c: [x + Math.cos(a) * rk * rr, cy + yk * rr * 0.8, z + Math.sin(a) * rk * rr], size: cr * (1.15 + 0.3 * rnd(k * 3 + i)), cell: base0 + Math.floor(rnd(k * 11.3 + i * 2.7) * 4), tint: tint(), low: 0.5 - yk * 0.5 });
      }
    }
    const n = 26 + Math.floor(s * 9); // 2026-11-25：房を小さく多く（14〜20 → 26〜34）。玉を積んだ形に見えにくくする
    for (let k = 0; k < n; k++) { // 黄金角で殻の上に並べる（下は少なめ）
      const yk = 1 - (k + 0.5) / n * 1.55, rk = Math.sqrt(Math.max(0, 1 - yk * yk)), a = k * 2.39996 + s * 6;
      const rr = cr * (0.78 + 0.12 * rnd(k + i));
      put(Math.cos(a) * rk * rr, cy + yk * rr * 0.8, Math.sin(a) * rk * rr, cr * (0.24 + 0.12 * rnd(k * 5 + i)));
    }
  });
}
