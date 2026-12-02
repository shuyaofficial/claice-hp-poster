// 紙の街を歩く主人公（2026-12-01 試作）：papercraft の雛形（popup-3d/scene.js の heroDoll）から、帽子・籠・じょうろを外した、
// 紺の上着の簡単な紙の人形。実在の人に見えない記号の顔。体の各部は正面の板＋真後ろの横顔の板（T 字）で、どの向きからも読める。
export function claiceHero(H, P2, makeCard, D) {
  const g = new H.THREE.Group(), body = new H.THREE.Group(); g.add(body);
  const PROFILE = -Math.PI / 2, T = 0.05, GAP = 0.03, SIDE = 0.01;
  const card = ([pts, paint], seed, { x = 0, y = 0, z = 0, ry = 0, parent = body, back = 'mirror', name = '', cut = null } = {}) => {
    const m = makeCard(pts, { paint, paper: H.paper, thickness: T, edgeWidth: 0.04, pxPerUnit: 64, seed, back, folds: [], geomPts: cut });
    m.position.set(x, y, z); m.rotation.y = ry; m.name = name; parent.add(m); return m;
  };
  const ext = ([pts]) => pts.reduce((e, [x, y]) => ({ x0: Math.min(e.x0, x), x1: Math.max(e.x1, x), y0: Math.min(e.y0, y), y1: Math.max(e.y1, y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  const behind = (piece, z0) => z0 - T / 2 - GAP - ext(piece).x1;
  const band = (pts, lo, hi, k = 1) => [[lo, 1], [hi, -1]].reduce((poly, [v, s]) => {
    const out = [], ok = (p) => s * (p[k] - v) >= 0;
    poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; if (ok(a)) out.push(a); if (ok(a) !== ok(b)) { const t = (v - a[k]) / (b[k] - a[k]); out.push(k ? [a[0] + (b[0] - a[0]) * t, v] : [v, a[1] + (b[1] - a[1]) * t]); } });
    return out;
  }, pts);
  const plain = (c) => (P) => { P.gradient(P2.shade(c, 0.08), P2.shade(c, -0.1), 0.5); P.felt(); P.innerShade(P2.shade(c, -0.5), { alpha: 0.25, blurPx: 8 }); };
  const jacket = '#2b3a5c', jacketSide = '#24304f', collar = '#f1e3c4', trousers = '#4a4252', skin = '#efd6b4', hair = '#3a2a22';
  const Z = { face: 0.08, jacket: 0, legs: -0.16 };
  const jacketFront = P2.drawnPiece((gg, ink) => {
    gg.fillStyle = ink(jacket); D.rect(gg, -0.38, 0, 0.76, 1.28, 0.22);
    gg.fillStyle = ink(collar); D.poly(gg, [[-0.26, 1.28], [0.26, 1.28], [0.1, 1.06], [-0.1, 1.06]]);
    gg.fillStyle = ink('#e8a33a', 'print'); D.rect(gg, 0.14, 0.86, 0.12, 0.05, 0.02);   // 胸の小さな琥珀の札（社章ではない飾り）
    gg.fillStyle = ink('#1e2944', 'print'); D.rect(gg, -0.38, 0.6, 0.76, 0.035);
  }, { w: 0.85, h: 1.3, name: 'jacket' });
  const jacketY = 0.78, jx = ext(jacketFront), jacketTop = jacketY + jx.y1;
  card(jacketFront, 301, { y: jacketY, z: Z.jacket, back: plain(P2.shade(jacket, -0.06)), name: 'jacket' });
  const jacketSidePiece = P2.drawnPiece((gg, ink) => { gg.fillStyle = ink(jacketSide); D.rect(gg, -0.24, 0, 0.48, 1.24, 0.18); gg.fillStyle = ink('#1b2440', 'print'); D.rect(gg, -0.02, 0.05, 0.04, 1.1); }, { w: 0.55, h: 1.3, name: 'jacket side' });
  const TORSO = 0.32, jacketSideZ = behind(jacketSidePiece, Z.jacket), jacketBack = Z.jacket - T / 2 - GAP - TORSO;
  card(jacketSidePiece, 302, { y: 0.8, z: jacketSideZ, ry: PROFILE, name: 'jacket side', cut: band(jacketSidePiece[0], jacketBack - jacketSideZ, 9, 0) });
  const legFront = (i) => P2.drawnPiece((gg, ink) => { gg.fillStyle = ink(trousers); D.rect(gg, -0.1, 0.18, 0.2, 0.8, 0.05); gg.fillStyle = ink('#2e2418'); D.rect(gg, -0.12, 0, 0.24, 0.22, 0.07); }, { w: 0.3, h: 1.0, name: `leg ${i}` });
  const legSide = (i) => P2.drawnPiece((gg, ink) => { gg.fillStyle = ink(P2.shade(trousers, -0.08)); D.rect(gg, -0.1, 0.18, 0.2, 0.8, 0.05); gg.fillStyle = ink('#2e2418'); D.rect(gg, -0.1, 0, 0.3, 0.22, 0.08); }, { w: 0.45, h: 1.0, name: `leg ${i} side` });
  const hipX = ext(legFront(0)).x1 + T / 2 + SIDE;
  const legs = [-hipX, hipX].map((x, i) => {
    const hip = new H.THREE.Group(); hip.position.set(x, 0.95, Z.legs); body.add(hip);
    const side = legSide(i);
    card(legFront(i), 310 + i, { y: -0.97, parent: hip, name: `leg ${i}` });
    card(side, 320 + i, { y: -0.97, z: behind(side, 0), ry: PROFILE, parent: hip, name: `leg ${i} side` });
    return hip;
  });
  // 頭：顔は記号（目の点だけ）。髪は頭の上と後ろに刷る
  const face = P2.drawnPiece((gg, ink) => {
    gg.fillStyle = ink(skin); D.ell(gg, 0, 0.38, 0.34, 0.38);
    gg.fillStyle = ink(hair, 'print'); D.poly(gg, [[-0.34, 0.5], [-0.3, 0.66], [-0.12, 0.76], [0.12, 0.76], [0.3, 0.66], [0.34, 0.5], [0.2, 0.58], [-0.2, 0.58]]);
    gg.fillStyle = ink('#2a1608', 'print'); D.ell(gg, -0.11, 0.36, 0.035, 0.045); D.ell(gg, 0.11, 0.36, 0.035, 0.045);
  }, { w: 0.8, h: 0.8, name: 'face' });
  const headY = 1.86;
  card(face, 304, { y: headY + 0.02, z: Z.face, back: plain(hair), name: 'face' });
  const headSide = P2.drawnPiece((gg, ink) => {
    gg.fillStyle = ink(P2.shade(skin, -0.04)); D.ell(gg, 0, 0.38, 0.33, 0.38);
    gg.fillStyle = ink(hair); D.ell(gg, -0.1, 0.48, 0.26, 0.3);
    gg.fillStyle = ink('#2a1608', 'print'); D.ell(gg, 0.21, 0.36, 0.028, 0.04);
  }, { w: 0.75, h: 0.8, name: 'head side' });
  const headSideZ = behind(headSide, Z.face);
  card(headSide, 305, { y: headY, z: headSideZ, ry: PROFILE, name: 'head side', cut: band(headSide[0], jacketTop + GAP - headY, 9) });
  const armArt = (c, name) => P2.drawnPiece((gg, ink) => { gg.fillStyle = ink(c); D.rect(gg, -0.1, 0.14, 0.2, 0.66, 0.09); gg.fillStyle = ink(collar); D.rect(gg, -0.1, 0.12, 0.2, 0.08, 0.04); gg.fillStyle = ink(skin); D.ell(gg, 0, 0.08, 0.09, 0.08); }, { w: 0.3, h: 0.85, name });
  const shoulderX = jx.x1 + ext(armArt(jacket, 'arm')).x1 + SIDE;
  const arms = [-shoulderX, shoulderX].map((x, i) => {
    const sh = new H.THREE.Group(); sh.position.set(x, 1.98, Z.jacket); body.add(sh);
    const side = armArt(jacketSide, `arm ${i} side`);
    card(armArt(jacket, `arm ${i}`), 330 + i, { y: -0.8, parent: sh, name: `arm ${i}` });
    card(side, 340 + i, { y: -0.8, z: behind(side, 0), ry: PROFILE, parent: sh, name: `arm ${i} side` });
    return sh;
  });
  const legLen = 0.97 * 1.25, stepLen = 1.2, R = stepLen / (2 * legLen);
  const leg = (ph, gait) => { const u = (ph / Math.PI) % 2, A = gait * R; if (u >= 1) return A * (3 - 2 * u); const e = u * u * (3 - 2 * u); return A * (2 * e - 1); };
  g.userData.stride = (walked, gait) => {
    const ph = walked / stepLen * Math.PI, l0 = leg(ph, gait), l1 = leg(ph + Math.PI, gait);
    legs[0].rotation.x = -l0; legs[1].rotation.x = -l1;
    arms[0].rotation.x = l0 * 0.7; arms[1].rotation.x = l1 * 0.7;
    body.position.y = Math.abs(Math.sin(ph)) * 0.05 * gait;
  };
  return g;
}
