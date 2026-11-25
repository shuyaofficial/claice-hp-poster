// 区間3・担当A「街の形」：本物の3Dの街（建物・地面・海・空・木・人・街灯・光る線・世界地図）。2026-11-24。
// createWorld({ renderer, scene, quality }) → World（共通の約束_区間3 §2 のインタフェース）。
// 位置は data/world.json（元の絵の px）→ layout.js（projector の数式）で m に。当たりと道順は nav.js。描き方は ../render/。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { layout, polyLen, polyAt } from './layout.js';
import { makeNav } from './nav.js';
import { Batch } from './batch.js';
import { makeShared, toonMaterial, glowLineMaterial, glowSpriteMaterial, PAT } from '../render/toon.js';
import { makeSky, makeSea, makeMountains } from './sky.js';
import { buildBuilding } from './buildings.js';
import { addTrees } from './trees.js';
import { makeFoliage } from './foliage.js';
import { makeHills } from './sky.js';

const CAST = 1; // 影を落とす物の layer

export async function createWorld({ renderer, scene, quality = 'high', base = 'town3/', textures = {} }) {
  const [W, A] = await Promise.all([
    fetch(base + 'data/world.json').then((r) => r.json()),
    fetch('town/data/assets.json').then((r) => r.json()).catch(() => ({ cutouts: [] })),
  ]);
  const L = layout(W, A.cutouts || []);
  const nav = makeNav(L);
  const SH = makeShared();
  const root = new THREE.Group(); root.name = 'world3';
  const updaters = [];

  // ---------- 材質 ----------
  const M = (o) => toonMaterial(SH, { vertexColors: true, ...o });
  const mats = {
    wall: M({ color: 0xf1e6d6, pat: PAT.wall }), wall2: M({ color: 0xe9ddd0, pat: PAT.wall }), wallw: M({ color: 0xf3e3cc, pat: PAT.wall }),
    house: M({ color: 0xf0e2cf, pat: PAT.house }), glass: M({ color: 0xffffff, pat: PAT.glass }), roof: M({ color: 0xd9d3cc, pat: PAT.roof }),
    slab: M({ color: 0xece4da, pat: PAT.slab }), inner: M({ color: 0xfff0d8, pat: PAT.plain, emis: 0.35 }), dark: M({ color: 0x8a8492, pat: PAT.plain }),
    rack: M({ color: 0x343a52, pat: PAT.rack }), tile: M({ color: 0xb8674e, pat: PAT.plain }), roofblue: M({ color: 0x7d86a0, pat: PAT.plain }),
    flowers: M({ color: 0xffffff, pat: PAT.flowers }), wood: M({ color: 0xb98a5e, pat: PAT.wood }), metal: M({ color: 0x4a4a58, pat: PAT.plain }),
    stone: M({ color: 0xdcd0c0, pat: PAT.slab }), rock: M({ color: 0xb9a996, pat: PAT.rock }),
    lampglow: M({ color: 0xffd58a, pat: PAT.glow }), glowpanel: M({ color: 0xffe2a8, pat: PAT.glow }),
    umbrella: M({ color: 0xd9654e, pat: PAT.plain, side: THREE.DoubleSide }),
    dcwall: M({ color: 0xf1e6d6, pat: PAT.dcwall }),
    leaves: M({ color: 0xffffff, pat: PAT.leaves }), bark: M({ color: 0x7a5a44, pat: PAT.wood }),
  };

  // ---------- 地面（陸）と領域の図 ----------
  const RR = { xMin: -100, zMin: -300, w: 230, h: 262, ppm: 4 }; // 領域の図の範囲（m）と 1m あたりの px
  const region = document.createElement('canvas');
  region.width = RR.w * RR.ppm; region.height = RR.h * RR.ppm;
  {
    const c = region.getContext('2d');
    const X = (x) => (x - RR.xMin) * RR.ppm, Z = (z) => (z - RR.zMin) * RR.ppm;
    c.fillStyle = '#000'; c.fillRect(0, 0, region.width, region.height);
    c.globalCompositeOperation = 'lighter';
    c.lineJoin = 'round'; c.lineCap = 'round';
    // 道（赤）
    c.strokeStyle = '#f00';
    for (const r of L.roads) { c.lineWidth = r.w * RR.ppm; c.beginPath(); r.pts.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.stroke(); }
    // 建物のまわりの敷石（赤）
    c.fillStyle = '#f00';
    for (const b of L.buildings) { const m = b.dest ? 4 : 2.2; c.fillRect(X(b.min[0] - m), Z(b.min[2] - m), (b.max[0] - b.min[0] + 2 * m) * RR.ppm, (b.max[2] - b.min[2] + 2 * m + (b.dest ? 3 : 0)) * RR.ppm); }
    // 広場（緑）
    c.fillStyle = '#0f0'; c.beginPath(); c.arc(X(L.plaza.c[0]), Z(L.plaza.c[1]), L.plaza.r * RR.ppm, 0, Math.PI * 2); c.fill();
    // 浜（青）：海岸の線に沿って
    c.strokeStyle = '#00f'; c.lineWidth = L.beach * 2 * RR.ppm; c.beginPath(); L.shore.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.stroke();
    c.globalCompositeOperation = 'source-over';
    // 縁をなめらかに
    const tmp = document.createElement('canvas'); tmp.width = region.width; tmp.height = region.height;
    const t = tmp.getContext('2d'); t.filter = 'blur(3px)'; t.drawImage(region, 0, 0); c.clearRect(0, 0, region.width, region.height); c.drawImage(tmp, 0, 0);
  }
  const regionTex = new THREE.CanvasTexture(region);
  regionTex.flipY = false; regionTex.colorSpace = THREE.NoColorSpace; regionTex.minFilter = THREE.LinearFilter; regionTex.generateMipmaps = false;
  SH.uRegion.value = regionTex; SH.uRegionRect.value.set(RR.xMin, RR.zMin, RR.w, RR.h);
  SH.uPlaza.value.set(L.plaza.c[0], L.plaza.c[1], L.plaza.r);

  {
    const sh = L.shore, first = sh[0], last = sh[sh.length - 1];
    const land = [[-3000, 1500], [last[0] + 3000, 1500], [last[0] + 3000, last[1]], ...[...sh].reverse(), [first[0] - 40, first[1] - 300], [first[0] - 60, -4000], [-3000, -4000]];
    const shape = new THREE.Shape(land.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(g, toonMaterial(SH, { color: 0xffffff, pat: PAT.ground }));
    ground.name = 'ground'; ground.layers.enable(CAST);
    root.add(ground);
    // 海岸の縁（陸の厚み）：浜から水の下へ斜めに
    const pos = [];
    for (let i = 1; i < sh.length; i++) {
      const [ax, az] = sh[i - 1], [bx, bz] = sh[i];
      const nx = -(bz - az), nz = bx - ax, l = Math.hypot(nx, nz), ox = (nx / l) * -2.5, oz = (nz / l) * -2.5; // 海の側へ
      pos.push(ax, 0, az, bx, 0, bz, bx + ox, -1.6, bz + oz, ax, 0, az, bx + ox, -1.6, bz + oz, ax + ox, -1.6, az + oz);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.computeVertexNormals();
    const skirt = new THREE.Mesh(sg, toonMaterial(SH, { color: 0xd8c4a0, pat: PAT.rock, side: THREE.DoubleSide })); skirt.name = 'shore_edge';
    root.add(skirt);
  }

  let skyPano = null;
  // ---------- 親の GPT Image の模様（届いた物だけ。無ければ手続き的な模様のまま） ----------
  {
    const L2 = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const T = (n, k, slot, on) => L2.loadAsync(base + 'assets/tex/' + n + '.webp').then((t) => {
      t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; // ミップマップ＋異方性（遠くの窓がちらつかない）
      t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      if (slot) SH[slot].value = t;
      if (k >= 0) SH.uTexOn.value.setComponent(k, 1);
      if (on) SH[on].value = 1;
      return t;
    }).catch(() => null);
    if (!/[?&]notex/.test(location.search)) {
      const [, , , , , pano] = await Promise.all([T('wall_office', 0, 'uWallTex'), T('wall_glass', 1, 'uGlassTex'), T('ground_stone', 2, 'uStoneTex'), T('ground_grass', 3, 'uGrassTex'),
        T('wall_dc_side', -1, 'uDcTex', 'uDcOn'), T('sky_pano', -1, null), T('foliage_green', -1, 'uFolG', 'uFolOn'), T('foliage_autumn', -1, 'uFolA')]);
      skyPano = pano;
    }
  }

  // ---------- 海・空・山並み ----------
  const sky = makeSky(SH, L); root.add(sky.mesh); updaters.push(sky.update);
  if (skyPano) { skyPano.wrapT = THREE.ClampToEdgeWrapping; sky.mat.uniforms.uTex.value = skyPano; sky.mat.uniforms.uTexOn.value = 1; }
  const sea = makeSea(SH, L); root.add(sea.mesh); updaters.push(sea.update);
  const mtn = makeMountains(SH, L); root.add(mtn);

  // ---------- 建物 ----------
  const bb = new Batch();
  const extras = new THREE.Group(); extras.name = 'building_extras';
  // ?about3d：クレイス本館を 3D 生成の試し（assets/bld/about_3d.gltf＋.bin＋.webp。GLB の中の画像は blob: になるので分けた）に替えて比べる（親の試し。箱＋壁と並べて判断する）
  const about3d = /[?&]about3d/.test(location.search);
  for (const b of L.buildings) if (!(about3d && b.id === 'about')) buildBuilding(bb, b, { SH, mats, extras, updaters, A, L });
  if (about3d) {
    const b = L.buildings.find((q) => q.id === 'about');
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('../../vendor/three@0.185.1/addons/loaders/GLTFLoader.js'), import('../../vendor/three@0.185.1/addons/libs/meshopt_decoder.module.js')]);
    const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
    const g = await gl.loadAsync(base + 'assets/bld/about_3d.gltf');
    const o = g.scene; const bx = new THREE.Box3().setFromObject(o), sz = bx.getSize(new THREE.Vector3());
    const W = b.max[0] - b.min[0], s = W / Math.max(sz.x, 1e-6);
    o.scale.setScalar(s);
    o.position.set((b.min[0] + b.max[0]) / 2 - ((bx.min.x + bx.max.x) / 2) * s, -bx.min.y * s, (b.min[2] + b.max[2]) / 2 - ((bx.min.z + bx.max.z) / 2) * s);
    o.traverse((m) => { if (m.isMesh) { const t = m.material.map; if (t) { t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; } m.material = toonMaterial(SH, { map: t, pat: PAT.plain }); m.layers.enable(CAST); } });
    o.name = 'about_3d'; root.add(o);
  }
  // 花壇・ベンチ・街灯・岩・広場の植え込み
  for (const d of L.beds) {
    const [x, z] = d.c;
    bb.box([x - d.w / 2, 0, z - d.d / 2], [x + d.w / 2, d.h, z + d.d / 2], { side: 'stone', top: 'flowers' }, [1, Math.random(), 0, 0], d.rot);
  }
  for (const b of L.benches) {
    const [x, z] = b.c;
    bb.box([x - 0.9, 0.38, z - 0.25], [x + 0.9, 0.46, z + 0.25], { side: 'wood', top: 'wood' }, [1, 0, 0, 0], b.rot);
    bb.box([x - 0.9, 0.46, z - 0.27], [x + 0.9, 0.9, z - 0.2], { side: 'wood', top: 'wood' }, [1, 0, 0, 0], b.rot);
    bb.box([x - 0.8, 0, z - 0.2], [x - 0.7, 0.38, z + 0.2], { side: 'metal', top: 'metal' }, [1, 0, 0, 0], b.rot);
    bb.box([x + 0.7, 0, z - 0.2], [x + 0.8, 0.38, z + 0.2], { side: 'metal', top: 'metal' }, [1, 0, 0, 0], b.rot);
  }
  const lampGlow = new THREE.Group(); lampGlow.name = 'lamp_glow';
  const lgMat = glowSpriteMaterial({ color: 0xffc46a, strength: 0.9 });
  const quad = new THREE.PlaneGeometry(1, 1);
  const lampPole = new THREE.CylinderGeometry(0.035, 0.05, 3.42, 8).translate(0, 1.71, 0);
  const lampFoot = new THREE.CylinderGeometry(0.09, 0.12, 0.28, 8).translate(0, 0.14, 0);
  const lampCap = new THREE.ConeGeometry(0.25, 0.22, 4).rotateY(Math.PI / 4).translate(0, 0.11, 0);
  for (const [x, z] of L.lamps) {
    // 元の絵の街灯：細い柱＋小さな灯（ガラスの箱）＋四角錐の笠（2026-11-25：太い黒い棒と箱に見えた）
    bb.geo(lampPole, 'metal', new THREE.Matrix4().makeTranslation(x, 0, z));
    bb.geo(lampFoot, 'metal', new THREE.Matrix4().makeTranslation(x, 0, z));
    bb.box([x - 0.05, 3.42, z - 0.05], [x + 0.05, 3.5, z + 0.05], { side: 'metal', top: 'metal' });
    bb.box([x - 0.15, 3.5, z - 0.15], [x + 0.15, 3.86, z + 0.15], { side: 'lampglow', top: 'lampglow', bottom: 'lampglow' });
    bb.geo(lampCap, 'metal', new THREE.Matrix4().makeTranslation(x, 3.86, z));
    const s = new THREE.Mesh(quad, lgMat); s.position.set(x, 3.68, z); s.scale.setScalar(2.0); s.renderOrder = 5; lampGlow.add(s);
  }
  {
    const [x, z] = L.plaza.tree, r = L.plaza.treeR;
    bb.geo(new THREE.CylinderGeometry(r, r, 0.45, 40, 1, true).translate(0, 0.225, 0), 'stone', new THREE.Matrix4().makeTranslation(x, 0, z));
    bb.geo(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2).translate(0, 0.45, 0), 'flowers', new THREE.Matrix4().makeTranslation(x, 0, z));
  }
  for (const [x, z, s] of L.rocks) {
    // 元の絵の岩：丸みのある低い岩が水際に沈んでいる（2026-11-25：角の立った黒い三角が浮いて見えた）
    const g = new THREE.IcosahedronGeometry(1, 1);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, -0.38 * s, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15 * s, s * 2.1, 0.1)), new THREE.Vector3(s * 1.35, s * 0.62, s * 1.05));
    bb.geo(g, 'rock', m);
  }
  // 木（立体）と海岸の低い石の壁
  const leafShadow = new Batch(), leafSprites = []; let foliageTex = null; // 玉の葉は影だけ・葉は絵の板で描く（2026-11-25）
  addTrees(bb, L.trees, leafShadow, leafSprites);
  {
    const sh = L.shore, gap = L.seaside.shore;
    for (let i = 1; i < sh.length; i++) {
      const [ax, az] = sh[i - 1], [bx, bz] = sh[i];
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 6);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        if (Math.hypot(cx - gap[0], cz - gap[1]) < 6) continue; // 飛び立つ所は空ける
        if (cx > L.bounds.xMax + 30) continue;
        const nx = -(z1 - z0), nz = x1 - x0, nl = Math.hypot(nx, nz) || 1; // 陸の側へ 0.6m
        const ox = (nx / nl) * 0.6, oz = (nz / nl) * 0.6;
        const l = Math.hypot(x1 - x0, z1 - z0) / 2 + 0.05;
        bb.box([cx + ox - l, 0, cz + oz - 0.28], [cx + ox + l, 0.75, cz + oz + 0.28], { side: 'stone', top: 'stone' }, [1, 0, 0, 0], Math.atan2(-(z1 - z0), x1 - x0));
      }
    }
  }
  for (const m of bb.meshes(mats, 'bld')) { m.layers.enable(CAST); root.add(m); }
  for (const m of leafShadow.meshes(mats, 'leafshadow')) { m.layers.set(CAST); root.add(m); } // 影の図にだけ入る（画面の層 0 には出ない）
  {
    const ft = foliageTex = await new THREE.TextureLoader().loadAsync(base + 'assets/tex/foliage_cards.webp').catch(() => null);
    if (ft) { ft.colorSpace = THREE.NoColorSpace; ft.anisotropy = 4; ft.generateMipmaps = true; root.add(makeFoliage(SH, leafSprites, ft)); }
    else { for (const m of leafShadow.meshes(mats, 'leaves_fallback')) root.add(m); } // 絵が読めない時は玉の葉を出す
  }
  const hills = makeHills(SH, L); root.add(hills.mesh);
  { // 丘の森：町の外の丘に、小さな木の塊を散らす（影の図には入れない）
    const hb = new Batch(); const hillSprites = []; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();
    const pal = [[0.62, 0.64, 0.32], [0.52, 0.58, 0.31], [0.74, 0.70, 0.34], [0.86, 0.52, 0.32], [0.80, 0.64, 0.33]];
    let n = 0;
    for (let k = 0; k < 2400 && n < 520; k++) {
      const r1 = Math.sin(k * 12.9898) * 43758.5453, r2 = Math.sin(k * 78.233) * 12345.678;
      const x = -420 + (r1 - Math.floor(r1)) * 700, z = -560 + (r2 - Math.floor(r2)) * 640;
      const y = hills.H(x, z);
      if (y < 1.2) continue;
      const dx = Math.max(L.bounds.xMin - x, 0, x - L.bounds.xMax), dz = Math.max(L.bounds.zMin - z, 0, z - L.bounds.zMax);
      if (Math.hypot(dx, dz) < 25) continue;
      const s = 3 + (Math.abs(r1 * 7) % 1) * 3.5;
      const c = pal[k % pal.length];
      q4.setFromEuler(new THREE.Euler(0, k, 0));
      // 2026-11-25：玉の塊をやめ、町の木と同じ葉の板（元の絵の木）を2枚ずつ。秋の色の割合は元のまま（pal の 3・4 番）
      const red = k % pal.length >= 3, cellBase = red ? 4 : 0, v = 0.86 + 0.12 * ((k * 7) % 10) / 10;
      hillSprites.push({ c: [x, y + s * 1.0, z], size: s * 2.4, cell: cellBase + (k % 4), tint: [v, v, v * 0.97], low: 0.3 });
      hillSprites.push({ c: [x + s * 0.7, y + s * 0.7, z + s * 0.3], size: s * 1.7, cell: cellBase + ((k + 2) % 4), tint: [v * 0.93, v * 0.93, v * 0.9], low: 0.6 });
      n++;
    }
    if (foliageTex) root.add(Object.assign(makeFoliage(SH, hillSprites, foliageTex), { name: 'hill_foliage' }));
    for (const m of hb.meshes(mats, 'hilltrees')) root.add(m);
  }
  root.add(extras, lampGlow);
  for (const b of L.buildings) { const o = new THREE.Object3D(); o.name = 'bld_' + b.id; o.position.set((b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2); root.add(o); }

  // ---------- 木・人（区間1の切り絵を、縦軸だけカメラへ回る板に） ----------
  const loader = new THREE.TextureLoader();
  const texCache = {};
  const tex = (src) => (texCache[src] ||= loader.loadAsync(src).then((t) => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }).catch(() => null));
  const cards = new THREE.Group(); cards.name = 'cards';
  const shadowBlobs = [];
  const addCard = async (c, kind) => {
    const t = await tex(c.src); if (!t) return;
    const w = c.H * c.aspect;
    const g = new THREE.PlaneGeometry(w, c.H).translate(0, c.H / 2, 0);
    const m = new THREE.Mesh(g, toonMaterial(SH, { map: t, pat: PAT.card, card: true, side: THREE.DoubleSide }));
    m.position.set(c.pos[0], 0, c.pos[1]); m.name = kind + '_' + c.id;
    cards.add(m);
    shadowBlobs.push([c.pos[0], c.pos[1], kind === 'tree' ? w * 0.42 : w * 0.45]);
  };
  await Promise.all(L.people.map((c) => addCard(c, 'person')));
  root.add(cards);
  { // 木と人の足元の柔らかい影（青紫の水彩の溜まり）
    const sm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = (1.0 - smoothstep(0.35, 1.0, d)) * 0.32; gl_FragColor = vec4(0.42, 0.36, 0.55, a); }',
    });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sm, shadowBlobs.length);
    const mm = new THREE.Matrix4();
    shadowBlobs.forEach(([x, z, r], i) => { mm.compose(new THREE.Vector3(x + r * 0.25, 0.03, z - r * 0.2), new THREE.Quaternion(), new THREE.Vector3(r * 2.2, 1, r * 1.5)); im.setMatrixAt(i, mm); });
    im.name = 'soft_shadows'; im.renderOrder = 2; root.add(im);
  }

  // ---------- 光るネットワークの線（道の上を流れる光） ----------
  const glowMat = glowLineMaterial(SH, { color: 0xff9a30, speed: 7, gap: 16, strength: 0.62 });
  const nodeMat = glowSpriteMaterial({ color: 0xffc860, strength: 1.1 });
  const net = new THREE.Group(); net.name = 'network';
  const ribbon = (pts3, w) => { // pts3: [[x,y,z]...]、横は水平に
    const pos = [], uv = [], dist = [], idx = []; let d = 0;
    for (let i = 0; i < pts3.length; i++) {
      const p = pts3[i], q = pts3[Math.min(i + 1, pts3.length - 1)], o = pts3[Math.max(i - 1, 0)];
      if (i) d += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      let tx = q[0] - o[0], tz = q[2] - o[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      pos.push(p[0] - tz * w, p[1], p[2] + tx * w, p[0] + tz * w, p[1], p[2] - tx * w);
      uv.push(0, 0, 0, 1); dist.push(d, d);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1)); g.setIndex(idx);
    return g;
  };
  const smoothPts = (pts, step = 1.0) => { // 折れ線を Catmull-Rom でなめらかに
    const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.max(8, Math.ceil(polyLen(pts) / step));
    return c.getSpacedPoints(n).map((v) => [v.x, 0.07, v.z]);
  };
  for (const r of L.roads.filter((r) => r.glow)) {
    const p3 = smoothPts(r.pts);
    const m = new THREE.Mesh(ribbon(p3, 0.24), glowMat); m.renderOrder = 3; m.name = 'net_' + r.id; net.add(m);
    for (const [x, z] of [r.pts[0], r.pts[r.pts.length - 1]]) { const s = new THREE.Mesh(quad, nodeMat); s.position.set(x, 0.4, z); s.scale.setScalar(2.2); net.add(s); }
  }
  // 海辺から世界地図の方へ、空に上る線
  const globePos = new THREE.Vector3();
  {
    const g0 = L.network.toGlobe;
    const s = L.sky;
    const sh = L.seaside.shore;
    const dir = new THREE.Vector3(Math.sin(L.seaside.dir), 0, Math.cos(L.seaside.dir));
    globePos.set(sh[0] + dir.x * s.globeDist, s.globeH, sh[1] + dir.z * s.globeDist);
    const pts = [new THREE.Vector3(g0[0][0], 0.07, g0[0][1]), new THREE.Vector3(g0[1][0], 0.07, g0[1][1]), new THREE.Vector3(sh[0] + dir.x * 25, 2, sh[1] + dir.z * 25),
      new THREE.Vector3(sh[0] + dir.x * 140, 14, sh[1] + dir.z * 140), new THREE.Vector3(sh[0] + dir.x * 330, 38, sh[1] + dir.z * 330), globePos.clone().add(new THREE.Vector3(-s.globeSize * 0.2, -s.globeSize * 0.12, 0))];
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const p3 = c.getSpacedPoints(160).map((v) => [v.x, v.y, v.z]);
    const m = new THREE.Mesh(ribbon(p3, 0.9), glowMat); m.renderOrder = 3; m.name = 'net_to_globe'; net.add(m);
  }
  root.add(net);

  // ---------- 世界地図（空に浮かぶ光る線の地図） ----------
  const globe = new THREE.Group(); globe.name = 'worldmap'; globe.position.copy(globePos);
  {
    const t = (await tex(base + 'assets/tex/worldmap_glow.webp')) || (await tex(base + 'assets/worldmap.webp')); // 親の GPT Image 版（線がくっきり・解像度が高い）を先に
    const S = L.sky.globeSize;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: t }, uTime: SH.uTime, uOn: { value: t ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uMap; uniform float uTime, uOn; varying vec2 vUv;
        void main(){
          vec4 c = uOn > 0.5 ? texture2D(uMap, vUv) : vec4(0.0);
          if (uOn < 0.5) { vec2 g = abs(fract(vUv * vec2(12.0, 6.0)) - 0.5); float l = 1.0 - smoothstep(0.0, 0.03, min(g.x, g.y)); c = vec4(vec3(1.0, 0.8, 0.5) * l * 0.5, l); }
          float e = smoothstep(0.0, 0.08, vUv.x) * smoothstep(0.0, 0.08, 1.0 - vUv.x) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(0.0, 0.1, 1.0 - vUv.y);
          gl_FragColor = vec4(c.rgb * e * (0.9 + 0.1 * sin(uTime * 1.3)), 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(S, S / 2), mat); m.name = 'worldmap_plane';
    globe.add(m);
    globe.lookAt(new THREE.Vector3(L.seaside.shore[0], globePos.y * 0.6, L.seaside.shore[1]));
  }
  root.add(globe);

  // ---------- 空の雲（区間1の雲の絵を板に） ----------
  const clouds = new THREE.Group(); clouds.name = 'clouds';
  {
    const list = (A.clouds || []);
    const place = [[-0.55, 900, 150, 260], [-0.18, 1000, 190, 220], [0.12, 950, 170, 200], [0.42, 900, 200, 240], [-0.9, 800, 130, 200], [0.75, 850, 160, 210], [1.4, 900, 170, 220], [2.2, 900, 160, 240], [-1.6, 900, 160, 220], [3.0, 950, 180, 260]];
    for (let i = 0; i < place.length; i++) {
      const c = list[i % list.length]; if (!c) break;
      const t = await tex(c.src); if (!t) continue;
      const [a, R, y, w] = place[i];
      const h = w * (c.bbox[3] / c.bbox[2]);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), toonMaterial(SH, { map: t, pat: PAT.glow, card: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
      m.position.set(Math.sin(a) * R, y, -90 + -Math.cos(a) * R); m.renderOrder = -1; m.userData.drift = 0.6 + (i % 3) * 0.25;
      clouds.add(m);
    }
  }
  root.add(clouds);
  updaters.push((dt, t, auto) => { if (!auto) return; for (const c of clouds.children) c.position.x += dt * c.userData.drift; });

  // B の主人公（GLB の標準の材質）のための光：夕方の太陽と空
  const sunL = new THREE.DirectionalLight(0xffe2c0, 2.2); sunL.position.copy(SH.uSun.value).multiplyScalar(100); root.add(sunL, sunL.target);
  root.add(new THREE.HemisphereLight(0xd8d4ee, 0xb89a80, 1.4));
  scene.add(root);

  // ---------- 影の図（太陽から、動かない物だけ1回描く） ----------
  const shadow = { rt: null, cam: null };
  const renderShadow = (size) => {
    if (shadow.rt) shadow.rt.dispose();
    if (!size) { SH.uShadowOn.value = 0; return; }
    const rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size) });
    const cam = new THREE.OrthographicCamera(-115, 115, 115, -115, 1, 600);
    const c = new THREE.Vector3((L.bounds.xMin + L.bounds.xMax) / 2, 0, (L.bounds.zMin + L.bounds.zMax) / 2);
    cam.position.copy(c).addScaledVector(SH.uSun.value, 300); cam.lookAt(c); cam.updateMatrixWorld(true);
    cam.layers.set(CAST);
    const om = scene.overrideMaterial; scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(prev);
    scene.overrideMaterial.dispose(); scene.overrideMaterial = om;
    SH.uShadowMap.value = rt.depthTexture;
    SH.uShadowMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    SH.uShadowOn.value = 1;
    shadow.rt = rt; shadow.cam = cam;
  };
  let Q = quality;
  const setQuality = (q) => { Q = q; renderShadow(q === 'low' ? 0 : 2048); };
  setQuality(Q);

  const V = (a, y = 0) => new THREE.Vector3(a[0], y, a[1]);
  const dests = L.dests.map((d) => ({ id: d.id, pos: V(d.at, nav.heightAt(...d.at)), face: d.face, radius: d.radius }));
  const sunDisk = new THREE.Vector3(-0.12, 0.07, -1).normalize();
  const world = {
    root, layout: L, shared: SH,
    colliders: nav.colliders, insideWall: nav.insideWall, heightAt: nav.heightAt, isWalkable: nav.isWalkable, navPath: nav.navPath, grid: nav.grid,
    dests,
    spawn: { pos: V(L.spawn.at), yaw: L.spawn.yaw },
    seaside: { shore: V(L.seaside.shore), takeoffDir: L.seaside.dir, globe: globePos.clone() },
    sun: { dir: SH.uSun.value.clone(), color: SH.uSunCol.value.clone(), disk: sunDisk },
    get quality() { return Q; },
    setQuality,
    update(dt, t, auto = true) {
      SH.uTime.value = auto ? t : 0;
      for (const u of updaters) u(dt, t, auto);
    },
    dispose() { scene.remove(root); shadow.rt?.dispose(); regionTex.dispose(); },
  };
  return world;
}
