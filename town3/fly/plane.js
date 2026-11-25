// 担当D 飛行機：飛行機の形（仮の飛行機と、親が作る GLB の差し替え）と、トゥーン＋水彩の塗り・輪郭線。
// 鼻は +Z、上は +Y、原点は車輪の下（地面に置けばそのまま立つ）。長さ約 3.6m（主人公 1.7m と並べて「おもちゃの旅客機」）。
// 塗りは自前の小さなシェーダ（世界の太陽の向きだけを使う。街の光の組み方に依らず、黒くならない）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { mergeVertices } from '../../vendor/three@0.185.1/addons/utils/BufferGeometryUtils.js';

export const COLORS = {
  cream: 0xf3e6cf,
  navy: 0x2c3a5e,
  amber: 0xe0962e,
  ink: 0x3b2a20, // 鉛筆の焦げ茶
  shadow: 0x6a6aa0, // 影は青紫
};

const TOON_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec2 vUv;
  void main() {
    vUv = uv;
    vO = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// pattern 1 = 胴（紺の帯・窓・操縦席の窓を物の座標で描く）
const TOON_FS = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uSunDir; uniform vec3 uSun; uniform vec3 uShade; uniform vec3 uNavy;
  uniform sampler2D uMap; uniform float uHasMap; uniform float uPattern; uniform float uGlow; uniform float uOpacity;
  varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec2 vUv;
  float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
  void main() {
    vec3 base = uColor;
    if (uHasMap > 0.5) base = texture2D(uMap, vUv).rgb;
    if (uPattern > 0.5) {
      // 紺の帯（横）・丸い窓（帯の上）・操縦席の窓（鼻の上）
      float side = smoothstep(0.18, 0.24, abs(vO.x));
      float band = (1.0 - smoothstep(0.035, 0.05, abs(vO.y + 0.10))) * side * step(-1.35, vO.z) * step(vO.z, 1.25);
      float wz = mod(vO.z + 2.0, 0.24) - 0.12;
      float win = (1.0 - smoothstep(0.045, 0.06, length(vec2(wz, vO.y - 0.07)))) * side * step(-1.0, vO.z) * step(vO.z, 1.05);
      float cock = step(1.28, vO.z) * step(vO.z, 1.62) * smoothstep(0.08, 0.12, vO.y) * (1.0 - smoothstep(0.30, 0.34, abs(vO.x) + (vO.z - 1.28) * 0.6));
      base = mix(base, uNavy, max(max(band, win), cock));
    }
    vec3 n = normalize(vN);
    float d = dot(n, normalize(uSunDir));
    // 水彩のむら（世界の位置の低い周波数）で段の境目をにじませる
    float blot = vn(vW.xz * 1.7 + vW.y * 0.9) - 0.5;
    float l = d + blot * 0.18;
    float k = l > 0.32 ? 1.0 : (l > -0.08 ? 0.72 : 0.48);
    vec3 lit = mix(uShade, uSun, k);
    vec3 col = base * lit;
    // 縁の明かり（夕日の逆光）
    float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vW))), 3.0);
    col += uSun * rim * 0.12;
    // 紙の目
    float g = h21(gl_FragCoord.xy * 0.73) - 0.5;
    col *= 1.0 + g * 0.05 + blot * 0.06;
    col += uGlow * vec3(1.0, 0.78, 0.42);
    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
  }`;

export function toonMaterial({ color = COLORS.cream, map = null, sun, pattern = 0 } = {}) {
  const sunDir = sun?.dir ? sun.dir.clone().normalize() : new THREE.Vector3(-0.4, 0.35, -0.85).normalize();
  const sunCol = sun?.color ? new THREE.Color(sun.color) : new THREE.Color(1.0, 0.9, 0.78);
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uMap: { value: map },
      uHasMap: { value: map ? 1 : 0 },
      uSunDir: { value: sunDir },
      uSun: { value: sunCol },
      uShade: { value: new THREE.Color(COLORS.shadow).multiplyScalar(1.05) },
      uNavy: { value: new THREE.Color(COLORS.navy) },
      uPattern: { value: pattern },
      uGlow: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: TOON_VS,
    fragmentShader: TOON_FS,
  });
}

// 輪郭線（裏返しの殻）。太さは画面の上でほぼ一定（距離で少し細く）
const OUTLINE_VS = /* glsl */ `
  uniform float uW;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    float dist = max(-mv.z, 0.1);
    mv.xyz += n * uW * (0.6 + dist * 0.045) * 0.01;
    gl_Position = projectionMatrix * mv;
  }`;
const OUTLINE_FS = /* glsl */ `uniform vec3 uInk; uniform float uOpacity; void main(){ gl_FragColor = vec4(uInk, uOpacity);
  #include <colorspace_fragment>
}`;

export function outlineMaterial(width = 1.6) {
  return new THREE.ShaderMaterial({
    uniforms: { uW: { value: width }, uInk: { value: new THREE.Color(COLORS.ink) }, uOpacity: { value: 1 } },
    vertexShader: OUTLINE_VS,
    fragmentShader: OUTLINE_FS,
    side: THREE.BackSide,
  });
}

function outlineOf(mesh, mat) {
  // 位置だけの浮動小数の形にしてから（GLB は量子化された int16 のことがある）、近い点をまとめて滑らかな法線を作る
  const src = mesh.geometry.attributes.position;
  const arr = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) { arr[i * 3] = src.getX(i); arr[i * 3 + 1] = src.getY(i); arr[i * 3 + 2] = src.getZ(i); }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  if (mesh.geometry.index) g.setIndex(Array.from(mesh.geometry.index.array));
  g = mergeVertices(g, 1e-3);
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat);
  o.name = 'outline';
  o.userData.isOutline = true;
  return o;
}

// 物の材質を全部トゥーンに置き換え、輪郭線を足す（GLB にも使う）
export function stylize(root, sun, { outline = true } = {}) {
  const ol = outlineMaterial();
  const mats = [];
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.isOutline) meshes.push(o); });
  for (const m of meshes) {
    const src = m.material;
    let mat = src;
    if (!(src && src.isShaderMaterial)) {
      const map = src?.map || null;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      mat = toonMaterial({ color: src?.color ?? COLORS.cream, map, sun });
      // GLB の色（sRGB の絵）は shader の中でそのまま使う
    }
    m.material = mat;
    mats.push(mat);
    if (outline && !m.isSkinnedMesh) m.add(outlineOf(m, ol));
  }
  mats.push(ol);
  return mats;
}

function trapezoid(span, root, tip, sweep, thick) {
  // XZ 平面の台形（根元が x=0、先が x=span）。Z は前が +
  const s = new THREE.Shape();
  s.moveTo(0, root / 2);
  s.lineTo(span, root / 2 - sweep);
  s.lineTo(span, root / 2 - sweep - tip);
  s.lineTo(0, -root / 2);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: thick * 0.35, bevelSegments: 2, curveSegments: 4 });
  // Shape は XY → XZ に寝かせる
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

// 仮の飛行機（three の簡単な形を組んだ小さな旅客機）
export function makePlaceholderPlane(sun) {
  const root = new THREE.Group();
  root.name = 'fly_plane';
  const body = new THREE.Group();
  body.name = 'fly_plane_body';
  body.position.y = 0.66; // 車輪の下が 0
  root.add(body);
  const cream = toonMaterial({ color: COLORS.cream, sun, pattern: 1 });
  const creamPlain = toonMaterial({ color: COLORS.cream, sun });
  const navy = toonMaterial({ color: COLORS.navy, sun });
  const amber = toonMaterial({ color: COLORS.amber, sun });
  const ink = toonMaterial({ color: 0x2a2420, sun });

  // 胴：ずんぐりした回転体（鼻は丸く、尻は少し上がって細る）
  const prof = [
    [0.0, -1.86], [0.10, -1.80], [0.20, -1.62], [0.30, -1.35], [0.40, -1.0], [0.45, -0.75],
    [0.46, 0.2], [0.455, 0.9], [0.42, 1.25], [0.35, 1.5], [0.24, 1.7], [0.11, 1.82], [0.0, 1.86],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const fg = new THREE.LatheGeometry(prof, 28);
  fg.rotateX(Math.PI / 2); // 回転の軸 Y → Z（鼻が +Z）
  // 尻を少し上げる（後ろほど上へ）
  const p = fg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (z < -0.7) p.setY(i, p.getY(i) + (-0.7 - z) * 0.22);
  }
  fg.computeVertexNormals();
  const fus = new THREE.Mesh(fg, cream);
  fus.name = 'fuselage';
  body.add(fus);

  // 主翼（低翼・少し上反角）
  for (const sgn of [1, -1]) {
    const wg = trapezoid(1.65, 0.78, 0.38, 0.32, 0.07);
    if (sgn < 0) { wg.scale(-1, 1, 1); wg.computeVertexNormals(); }
    const w = new THREE.Mesh(wg, creamPlain);
    w.position.set(sgn * 0.3, -0.24, 0.12);
    w.rotation.z = sgn * 0.08;
    w.name = 'wing';
    body.add(w);
    // 翼の先（琥珀）
    const tipG = new THREE.SphereGeometry(0.07, 10, 8);
    tipG.scale(1, 0.7, 2.2);
    const tip = new THREE.Mesh(tipG, amber);
    tip.position.set(sgn * 1.95, -0.08, -0.32);
    body.add(tip);
    // エンジン（紺）＋前の輪（クリーム）
    const eg = new THREE.CylinderGeometry(0.15, 0.13, 0.62, 16);
    eg.rotateX(Math.PI / 2);
    const e = new THREE.Mesh(eg, navy);
    e.position.set(sgn * 0.88, -0.44, 0.38);
    body.add(e);
    const rg = new THREE.TorusGeometry(0.135, 0.035, 8, 16);
    const r = new THREE.Mesh(rg, creamPlain);
    r.position.set(sgn * 0.88, -0.44, 0.69);
    body.add(r);
    const py = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.3), creamPlain);
    py.position.set(sgn * 0.88, -0.31, 0.35);
    body.add(py);
    // 水平尾翼
    const hg = trapezoid(0.62, 0.42, 0.22, 0.2, 0.05);
    if (sgn < 0) { hg.scale(-1, 1, 1); hg.computeVertexNormals(); }
    const h = new THREE.Mesh(hg, creamPlain);
    h.position.set(sgn * 0.12, 0.2, -1.48);
    body.add(h);
  }
  // 垂直尾翼（琥珀）
  {
    const s = new THREE.Shape();
    s.moveTo(0.0, 0.0); s.lineTo(-0.38, 0.86); s.lineTo(-0.68, 0.86); s.lineTo(-0.62, 0.0); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
    // Shape の XY を ZY に（x→-z）。厚みは X
    g.rotateY(-Math.PI / 2);
    g.translate(-0.03, 0, 0);
    const f = new THREE.Mesh(g, amber);
    f.position.set(0, 0.22, -1.02);
    f.name = 'fin';
    body.add(f);
  }
  // 車輪（離陸で畳む）
  const gear = new THREE.Group();
  gear.name = 'gear';
  const wheelG = new THREE.CylinderGeometry(0.1, 0.1, 0.07, 12);
  wheelG.rotateZ(Math.PI / 2);
  const strutG = new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6);
  for (const [x, z] of [[0, 1.15], [0.42, -0.05], [-0.42, -0.05]]) {
    const s = new THREE.Mesh(strutG, ink);
    s.position.set(x, -0.42, z);
    gear.add(s);
    const w = new THREE.Mesh(wheelG, ink);
    w.position.set(x, -0.56, z);
    gear.add(w);
  }
  body.add(gear);

  const mats = [cream, creamPlain, navy, amber, ink];
  const ol = outlineMaterial(1.5);
  const meshes = [];
  body.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) m.add(outlineOf(m, ol));
  mats.push(ol);
  root.userData.mats = mats;
  root.userData.gear = gear;
  root.userData.body = body;
  root.userData.length = 3.72;
  root.userData.kind = 'placeholder';
  return root;
}

// 親が作った GLB を、鼻 +Z・長さ len・車輪の下 0 にそろえる
export function normalizeGLB(scene, { len = 3.6, sun, noseAxis = 'auto', outline = true, squash = 1 } = {}) {
  const root = new THREE.Group();
  root.name = 'fly_plane';
  const body = new THREE.Group();
  body.name = 'fly_plane_body';
  root.add(body);
  const holder = new THREE.Group();
  holder.add(scene);
  body.add(holder);
  scene.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  // 一番長い横の軸を鼻の向きとみなす（X なら Y 回りに 90° 回す）
  let axis = noseAxis;
  if (axis === 'auto') axis = size.x > size.z ? 'x' : 'z';
  if (axis === 'x') holder.rotation.y = -Math.PI / 2; // +X → +Z
  if (axis === '-x') holder.rotation.y = Math.PI / 2;
  if (axis === '-z') holder.rotation.y = Math.PI;
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const s2 = box.getSize(new THREE.Vector3());
  // squash < 1：長さ（Z）だけ縮めて、ずんぐりに寄せる
  const k = len / Math.max(s2.z * squash, 1e-6);
  holder.scale.setScalar(k);
  // 回した後の Z（鼻の向き）は、元の物の x か z
  if (axis === 'x' || axis === '-x') holder.scale.x = k * squash; else holder.scale.z = k * squash;
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x, -box.min.y, -c.z);
  const mats = stylize(holder, sun, { outline });
  root.userData.mats = mats;
  root.userData.gear = null;
  root.userData.body = body;
  root.userData.length = len;
  root.userData.kind = 'glb';
  return root;
}

export function setPlaneGlow(plane, v) {
  for (const m of plane.userData.mats || []) if (m.uniforms?.uGlow) m.uniforms.uGlow.value = v;
}
export function setPlaneOpacity(plane, v) {
  for (const m of plane.userData.mats || []) {
    if (!m.uniforms?.uOpacity) continue;
    m.uniforms.uOpacity.value = v;
    const tr = v < 0.999;
    if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
  }
}
export function setPlaneSun(plane, sun) {
  if (!sun) return;
  for (const m of plane.userData.mats || []) {
    if (m.uniforms?.uSunDir && sun.dir) m.uniforms.uSunDir.value.copy(sun.dir).normalize();
    if (m.uniforms?.uSun && sun.color) m.uniforms.uSun.value.set(sun.color);
  }
}
