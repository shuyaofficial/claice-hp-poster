// 紙で作った「おもちゃの旅客機」（2026-12-02 本人「紙飛行機じゃなくて、前回のような飛行機にして」）。
// 形と色は今の3Dの街（town3/fly/plane.js の仮の飛行機）に合わせる：生成りのずんぐりした胴に紺の帯と窓、低い主翼、
// 紺のエンジン、琥珀の垂直尾翼と翼の先。ここでは紙の模型として作る：胴は面の見える多角の筒（紙を折って巻いた形）に
// 紙の地を透かして刷り、翼と尾翼は切り口のある紙のカード（makeCard）。鼻は +Z、上は +Y、原点は車輪の下。長さ約 3.7（1倍の時）。
import * as THREE from 'three';
import { paperMaterial } from 'papercraft/lib/paperkit-3d.js';

const COL = { cream: '#f3e6cf', navy: '#2c3a5e', amber: '#e0962e', ink: '#3b2a20' };

export function makePaperAirliner({ H, makeCard, EX }) {
  const root = new THREE.Group(); root.name = 'paper-airliner';
  const body = new THREE.Group(); body.position.y = 0.66; root.add(body);   // 車輪の下が 0

  // 胴の刷り：u は胴のまわり（0＝真下、0.25＝右の横、0.5＝真上）、v は長さ（1＝鼻）
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
  const g = cv.getContext('2d');
  g.fillStyle = COL.cream; g.fillRect(0, 0, 256, 512);
  for (const u of [0.25, 0.75]) {                                      // 紺の帯（窓の下）と、細い琥珀の線
    const x = u * 256;
    g.fillStyle = COL.navy; g.fillRect(x - (u < 0.5 ? 14 : -4), 70, 10, 380);
    g.fillStyle = COL.amber; g.fillRect(x - (u < 0.5 ? 19 : -15), 90, 3, 340);
    g.fillStyle = '#34405e';                                          // 窓（丸みのある小さな四角が並ぶ）
    const wx = u < 0.5 ? x + 6 : x - 14;
    for (let y = 120; y < 380; y += 22) { g.beginPath(); g.roundRect(wx, y, 8, 11, 3); g.fill(); }
    g.beginPath(); g.roundRect(wx - 1, 400, 10, 24, 3); g.fill();      // 前の扉
  }
  g.fillStyle = '#34405e';                                            // 操縦席の窓（鼻の上）
  for (const [x, w] of [[104, 18], [126, 4], [134, 18]]) { g.beginPath(); g.roundRect(x, 34, w, 14, 3); g.fill(); }
  g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(H.paper.sheet, 'repeat'); g.fillRect(0, 0, 256, 512);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;

  // 胴：ずんぐりした回転体を 10 面の筒にする（面が見える＝紙を巻いた形）。尻は少し上がって細る
  const prof = [[0.0, -1.86], [0.10, -1.80], [0.20, -1.62], [0.30, -1.35], [0.40, -1.0], [0.45, -0.75],
    [0.46, 0.2], [0.455, 0.9], [0.42, 1.25], [0.35, 1.5], [0.24, 1.7], [0.11, 1.82], [0.0, 1.86]].map(([r, y]) => new THREE.Vector2(r, y));
  const fg = new THREE.LatheGeometry(prof, 10);
  fg.rotateX(Math.PI / 2);
  const pa = fg.attributes.position;
  for (let i = 0; i < pa.count; i++) { const z = pa.getZ(i); if (z < -0.7) pa.setY(i, pa.getY(i) + (-0.7 - z) * 0.22); }
  fg.computeVertexNormals();
  const fm = paperMaterial({ map: tex, normalMap: H.paper.normalMap, normalScale: 0.5 }); fm.flatShading = true;
  const fus = new THREE.Mesh(fg, fm); fus.castShadow = true; fus.receiveShadow = true; body.add(fus);

  // 翼・尾翼：切り口のある紙のカード（裏も同じ刷り）
  const card = (pts, color, seed) => makeCard(pts, { paint: EX.paintFlat(color, COL.ink, { outline: false, shadeAmt: 0.22 }), paper: H.paper, thickness: 0.035, edgeWidth: 0.035, pxPerUnit: 90, seed, back: 'mirror', folds: [], contact: null });
  const trap = (span, root0, tip, sweep) => [[0, root0 / 2], [span, root0 / 2 - sweep], [span, root0 / 2 - sweep - tip], [0, -root0 / 2]];
  const mirror = (pts) => pts.map(([x, y]) => [-x, y]).reverse();
  const flat = (m) => { m.rotation.x = Math.PI / 2; return m; };       // カードの面（XY）を寝かせる：y → 前（+Z）
  for (const sgn of [1, -1]) {
    const wPts = trap(1.65, 0.78, 0.38, 0.32);
    const w = flat(card(sgn > 0 ? wPts : mirror(wPts), COL.cream, sgn > 0 ? 701 : 702));
    const wg = new THREE.Group(); wg.add(w); wg.position.set(sgn * 0.3, -0.24, 0.12); wg.rotation.z = sgn * 0.08; body.add(wg);
    const tPts = [[1.55, 0.06], [1.72, -0.18], [1.72, -0.42], [1.55, -0.4]];   // 翼の先の琥珀
    const tip = flat(card(sgn > 0 ? tPts : mirror(tPts), COL.amber, sgn > 0 ? 703 : 704)); tip.position.y = 0.004; wg.add(tip);
    const hPts = trap(0.62, 0.42, 0.22, 0.2);                           // 水平尾翼
    const h = flat(card(sgn > 0 ? hPts : mirror(hPts), COL.cream, sgn > 0 ? 705 : 706)); h.position.set(sgn * 0.12, 0.2, -1.48); body.add(h);
    // エンジン（紺の 8 面の筒）と前の輪（生成り）
    const eg = new THREE.CylinderGeometry(0.15, 0.13, 0.62, 8); eg.rotateX(Math.PI / 2);
    const em = paperMaterial({ color: COL.navy, map: H.paper.map }); em.flatShading = true;
    const e = new THREE.Mesh(eg, em); e.position.set(sgn * 0.88, -0.44, 0.38); e.castShadow = true; body.add(e);
    const rg = new THREE.TorusGeometry(0.135, 0.035, 4, 8);
    const r = new THREE.Mesh(rg, paperMaterial({ color: COL.cream, map: H.paper.map })); r.position.set(sgn * 0.88, -0.44, 0.69); body.add(r);
  }
  // 垂直尾翼（琥珀）：カードを縦に立て、x を後ろ（-Z）へ
  const fin = card([[0, 0], [-0.38, 0.86], [-0.68, 0.86], [-0.62, 0]], COL.amber, 707);
  fin.rotation.y = Math.PI / 2; fin.position.set(0, 0.22, -1.02); body.add(fin);
  // 車輪（離陸で畳む）
  const gear = new THREE.Group();
  const ink = paperMaterial({ color: '#2a2420' });
  for (const [x, z] of [[0, 1.15], [0.42, -0.05], [-0.42, -0.05]]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 5), ink); s.position.set(x, -0.42, z); gear.add(s);
    const wg = new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8); wg.rotateZ(Math.PI / 2);
    const w = new THREE.Mesh(wg, ink); w.position.set(x, -0.56, z); gear.add(w);
  }
  body.add(gear);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  root.userData = { body, gear, length: 3.72 };
  return root;
}

// 変身の「ぽん」：紙の小さな切れ端（生成り・琥珀・紺）が輪になって飛び散る
export function makeConfetti(n = 36) {
  const geo = new THREE.PlaneGeometry(0.22, 0.14);
  const cols = ['#f3e6cf', '#e8a33a', '#2c3a5e', '#c4513a', '#fbf3e4'];
  const grp = new THREE.Group(); grp.visible = false;
  const bits = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true }));
    grp.add(m);
    const a = i / n * Math.PI * 2 + Math.random() * 0.2, up = 2 + Math.random() * 4, out = 3 + Math.random() * 3;
    bits.push({ m, v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out), spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
  }
  const ringG = new THREE.RingGeometry(0.8, 1.0, 40); ringG.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: '#ffe7a8', transparent: true, depthWrite: false })); grp.add(ring);
  let t = -1;
  return {
    group: grp,
    burst(at) { grp.position.copy(at); grp.visible = true; t = 0; for (const b of bits) { b.m.position.set(0, 1.6, 0); b.p = b.v.clone(); b.m.material.opacity = 1; } },
    update(dt) {
      if (t < 0) return; t += dt;
      for (const b of bits) { b.p.y -= 9 * dt; b.m.position.addScaledVector(b.p, dt); b.p.multiplyScalar(1 - dt * 1.2); b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt; b.m.material.opacity = Math.max(0, 1 - t / 1.3); }
      const k = Math.min(1, t / 0.5); ring.scale.setScalar(1 + k * 5); ring.material.opacity = 1 - k; ring.position.y = 0.3;
      if (t > 1.4) { grp.visible = false; t = -1; }
    },
  };
}
