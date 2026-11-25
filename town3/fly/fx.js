// 担当D 飛行機：演出の部品（光る線が体を包む・ぽん・紙吹雪・光の尾・光るネットワークの線・雲・暗転の幕）。
// 絵（画像ファイル）は使わない。必要な柔らかい丸や雲は canvas で描く（URL を使わない）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

export const GOLD = new THREE.Color(1.0, 0.78, 0.38);
export const GOLD_HOT = new THREE.Color(1.0, 0.9, 0.62);
const PAPER = [0xf6ecd9, 0xf3e6cf, 0xe0962e, 0x2c3a5e, 0xe7a77a, 0xf2c46b];

let _glow = null;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,240,210,0.75)');
  r.addColorStop(0.6, 'rgba(255,200,120,0.18)');
  r.addColorStop(1, 'rgba(255,180,90,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c);
  _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}

let _cloud = null;
// 水彩の雲（白〜クリーム、下が夕日で橙）。決まった乱数で毎回同じ形
export function cloudTexture() {
  if (_cloud) return _cloud;
  const W = 256, H = 160;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blobs = [];
  for (let i = 0; i < 16; i++) {
    const x = 50 + rnd() * 156, y = 70 + (rnd() - 0.5) * 40 - Math.sin(((x - 50) / 156) * Math.PI) * 22;
    blobs.push([x, y, 24 + rnd() * 30]);
  }
  for (const pass of [0, 1]) {
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r);
      if (pass === 0) {
        gr.addColorStop(0, 'rgba(244,190,150,0.55)');
        gr.addColorStop(1, 'rgba(244,190,150,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(x, y + 10, r, 0, Math.PI * 2); g.fill();
      } else {
        gr.addColorStop(0, 'rgba(255,251,242,0.95)');
        gr.addColorStop(0.65, 'rgba(252,240,222,0.7)');
        gr.addColorStop(1, 'rgba(250,232,210,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    }
  }
  // 鉛筆のかすれ（細い線を少し）
  g.strokeStyle = 'rgba(120,96,80,0.10)';
  g.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const x = 40 + rnd() * 176, y = 40 + rnd() * 80;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + rnd() * 10, y - 3 - rnd() * 4); g.stroke();
  }
  _cloud = new THREE.CanvasTexture(c);
  _cloud.colorSpace = THREE.SRGBColorSpace;
  return _cloud;
}

const addMat = (color, opacity = 1) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
});

// ── 光る線が体を包む（3本のらせん。下から上へ描かれ、ぽんで縮んで消える）
export class Wrap {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'fly_wrap';
    this.lines = [];
    for (let k = 0; k < 3; k++) {
      const ph = (k / 3) * Math.PI * 2;
      const pts = [];
      for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        const a = ph + t * Math.PI * 2 * 2.2;
        const r = 0.52 - Math.sin(t * Math.PI) * -0.06;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.05 + t * 1.95, Math.sin(a) * r));
      }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.022, 5, false);
      const mat = addMat(GOLD_HOT, 0.95);
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.userData.count = geo.index.count;
      geo.setDrawRange(0, 0);
      const halo = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.07, 5, false), addMat(GOLD, 0.25));
      halo.geometry.setDrawRange(0, 0);
      halo.frustumCulled = false;
      this.group.add(m, halo);
      this.lines.push(m, halo);
    }
    this.group.visible = false;
    parent.add(this.group);
  }
  // reveal 0..1（描かれた長さ）、squeeze 0..1（縮む）、fade 0..1
  set(pos, reveal, squeeze, fade, spin) {
    this.group.visible = fade > 0.001 && reveal > 0.001;
    if (!this.group.visible) return;
    this.group.position.copy(pos);
    const s = 1 - squeeze * 0.85;
    this.group.scale.set(s, 1 - squeeze * 0.55, s);
    this.group.rotation.y = spin;
    for (const m of this.lines) {
      const n = m.geometry.index.count;
      m.geometry.setDrawRange(0, Math.floor((n * Math.min(1, reveal)) / 3) * 3);
      m.material.opacity = (m.geometry.parameters.radius > 0.05 ? 0.28 : 0.95) * fade;
    }
  }
}

// ── ぽん（光の玉＋広がる輪）
export class Flash {
  constructor(parent) {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: GOLD_HOT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.sprite.visible = false;
    const rg = new THREE.RingGeometry(0.86, 1.0, 48);
    rg.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(rg, addMat(GOLD, 0.8));
    this.ring.visible = false;
    this.ring2 = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), addMat(GOLD_HOT, 0.6));
    this.ring2.visible = false;
    this.ring.frustumCulled = this.ring2.frustumCulled = this.sprite.frustumCulled = false;
    parent.add(this.sprite, this.ring, this.ring2);
  }
  // k: ぽんからの時間（秒）。cam: 輪を画面に向けるため
  set(pos, k, cam) {
    const on = k >= 0 && k < 0.6;
    this.sprite.visible = this.ring.visible = this.ring2.visible = on;
    if (!on) return;
    const e = 1 - Math.pow(1 - Math.min(1, k / 0.45), 3);
    this.sprite.position.copy(pos).add(new THREE.Vector3(0, 0.95, 0));
    const s = 0.6 + e * 3.6;
    this.sprite.scale.set(s, s, 1);
    this.sprite.material.opacity = Math.max(0, 1 - k / 0.5) * 1.4;
    this.ring.position.copy(pos).add(new THREE.Vector3(0, 0.08, 0));
    this.ring.scale.setScalar(0.3 + e * 2.6);
    this.ring.material.opacity = Math.max(0, 0.6 - k / 0.55);
    this.ring2.position.copy(this.sprite.position);
    this.ring2.quaternion.copy(cam.quaternion);
    this.ring2.scale.setScalar(0.4 + e * 2.0);
    this.ring2.material.opacity = Math.max(0, 0.5 - k / 0.4);
  }
}

// ── 紙吹雪（紙の色の小さな四角が舞う）
export class Confetti {
  constructor(parent, n = 46) {
    this.n = n;
    const geo = new THREE.PlaneGeometry(0.13, 0.085);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'fly_confetti';
    const col = new THREE.Color();
    this.p = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      col.set(PAPER[i % PAPER.length]);
      this.mesh.setColorAt(i, col);
      const a = rnd() * Math.PI * 2, up = 2.4 + rnd() * 3.2, out = 1.4 + rnd() * 2.6;
      this.p.push({ v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out), y0: 0.6 + rnd() * 0.9, spin: new THREE.Vector3(rnd() * 9, rnd() * 9, rnd() * 9), ph: rnd() * 6.28 });
    }
    this.mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
    this._x = new THREE.Vector3();
    parent.add(this.mesh);
  }
  set(origin, k) {
    const on = k >= 0 && k < 1.6;
    this.mesh.visible = on;
    if (!on) return;
    for (let i = 0; i < this.n; i++) {
      const P = this.p[i];
      // 空気の抵抗で速さが落ち、ひらひら落ちる
      const drag = (1 - Math.exp(-k * 2.2)) / 2.2;
      this._x.set(P.v.x * drag + Math.sin(k * 5 + P.ph) * 0.12 * k, P.y0 + P.v.y * drag - 1.1 * k * k, P.v.z * drag + Math.cos(k * 4 + P.ph) * 0.12 * k).add(origin);
      this._e.set(P.spin.x * k, P.spin.y * k, P.spin.z * k);
      this._q.setFromEuler(this._e);
      const sc = Math.max(0, 1 - Math.max(0, k - 1.0) / 0.6);
      this._s.setScalar(sc);
      this._m.compose(this._x, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ── 光の尾（画面に向く帯。頭が太く明るく、尾ほど細く消える）
const TRAIL_VS = /* glsl */ `
  attribute float aT; attribute float aS;
  varying float vT; varying float vS; varying float vZ;
  void main(){ vT = aT; vS = aS; vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;
const TRAIL_FS = /* glsl */ `
  uniform vec3 uCol; uniform vec3 uHot; uniform float uOpacity; uniform float uTime;
  varying float vT; varying float vS; varying float vZ;
  void main(){
    float across = 1.0 - vS*vS;
    float core = smoothstep(0.55, 1.0, across);
    float a = pow(1.0 - vT, 1.6) * across;
    float flick = 0.85 + 0.15 * sin(vT * 40.0 - uTime * 18.0);
    vec3 c = mix(uCol * 0.7, uHot * 0.85, core * 0.7);
    a *= smoothstep(2.5, 9.0, vZ); // カメラのすぐ前は消す（画面いっぱいの白いもや防ぎ）
    gl_FragColor = vec4(c * a * flick * uOpacity * 0.8, 1.0);
    #include <colorspace_fragment>
  }`;

export class Trail {
  constructor(parent, { n = 70, width = 0.55, step = 0.35 } = {}) {
    this.n = n; this.width = width; this.step = step;
    this.pts = [];
    const pos = new Float32Array(n * 2 * 3);
    const aT = new Float32Array(n * 2), aS = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { aT[i * 2] = aT[i * 2 + 1] = i / (n - 1); aS[i * 2] = -1; aS[i * 2 + 1] = 1; }
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: GOLD.clone() }, uHot: { value: GOLD_HOT.clone() }, uOpacity: { value: 1 }, uTime: { value: 0 } },
      vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'fly_trail';
    parent.add(this.mesh);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3();
  }
  reset() { this.pts.length = 0; this.mesh.visible = false; }
  // head: いまの尾の付け根（世界座標）
  push(head, cam, t, opacity = 1) {
    const P = this.pts;
    if (!P.length || P[0].distanceTo(head) > this.step) { P.unshift(head.clone()); if (P.length > this.n) P.pop(); } else P[0].copy(head);
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uOpacity.value = opacity;
    this.mesh.visible = P.length > 2 && opacity > 0.01;
    if (!this.mesh.visible) return;
    const pos = this.mesh.geometry.attributes.position;
    const last = P.length - 1;
    for (let i = 0; i < this.n; i++) {
      const j = Math.min(i, last);
      const p = P[j];
      const pa = P[Math.max(0, j - 1)], pb = P[Math.min(last, j + 1)];
      this._a.subVectors(pa, pb); // 進む向き
      if (this._a.lengthSq() < 1e-8) this._a.set(0, 0, 1);
      this._b.subVectors(cam.position, p);
      this._c.crossVectors(this._a, this._b).normalize();
      const w = this.width * (1 - (i / (this.n - 1)) * 0.7) * (i > last ? 0 : 1);
      pos.setXYZ(i * 2, p.x - this._c.x * w, p.y - this._c.y * w, p.z - this._c.z * w);
      pos.setXYZ(i * 2 + 1, p.x + this._c.x * w, p.y + this._c.y * w, p.z + this._c.z * w);
    }
    pos.needsUpdate = true;
  }
}

// ── 光の粒（尾からこぼれる）
const SPARK_VS = /* glsl */ `
  attribute float aLife; varying float vL;
  void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0);
    gl_PointSize = 9.0 * aLife * (40.0 / max(4.0, -mv.z)); gl_Position = projectionMatrix * mv; }`;
const SPARK_FS = /* glsl */ `
  uniform sampler2D uTex; uniform vec3 uCol; varying float vL;
  void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(uCol * t.rgb * t.a * vL, 1.0);
  #include <colorspace_fragment>
  }`;
export class Sparks {
  constructor(parent, n = 90) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTex: { value: glowTexture() }, uCol: { value: GOLD.clone() } },
      vertexShader: SPARK_VS, fragmentShader: SPARK_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.pts.frustumCulled = false;
    this.pts.name = 'fly_sparks';
    parent.add(this.pts);
    this.seed = 5;
  }
  rnd() { return ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647) - 0.5; }
  emit(p, k = 1) {
    for (let e = 0; e < k; e++) {
      const i = this.i; this.i = (this.i + 1) % this.n;
      this.pos[i * 3] = p.x + this.rnd() * 0.4; this.pos[i * 3 + 1] = p.y + this.rnd() * 0.4; this.pos[i * 3 + 2] = p.z + this.rnd() * 0.4;
      this.vel[i * 3] = this.rnd() * 1.2; this.vel[i * 3 + 1] = -0.6 + this.rnd(); this.vel[i * 3 + 2] = this.rnd() * 1.2;
      this.life[i] = 1;
    }
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt / 0.9);
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      any = true;
    }
    this.pts.visible = any;
    this.pts.geometry.attributes.position.needsUpdate = true;
    this.pts.geometry.attributes.aLife.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.pts.visible = false; }
}

// ── 光るネットワークの線（飛ぶ道。飛行機の前に向かって描かれ、光の粒が流れる）
const ROUTE_VS = /* glsl */ `varying float vU; varying vec3 vN; varying vec3 vW; varying float vZ;
  void main(){ vU = uv.x; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix*w; vZ = -mv.z; gl_Position = projectionMatrix*mv; }`;
const ROUTE_FS = /* glsl */ `
  uniform float uHead; uniform float uTail; uniform float uTime; uniform float uOpacity; uniform vec3 uCol; uniform vec3 uHot; uniform float uHalo;
  varying float vU; varying vec3 vN; varying vec3 vW; varying float vZ;
  void main(){
    float vis = (1.0 - smoothstep(uHead - 0.04, uHead, vU)) * smoothstep(uTail, uTail + 0.04, vU);
    float face = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
    float core = uHalo > 0.5 ? pow(face, 2.0) * 0.35 : 0.55 + 0.45 * face;
    float pulse = pow(fract(vU * 14.0 - uTime * 1.2), 10.0);
    vec3 c = mix(uCol, uHot, pulse * 0.8 + (uHalo > 0.5 ? 0.0 : 0.3));
    vis *= smoothstep(3.0, 12.0, vZ);
    gl_FragColor = vec4(c * core * vis * uOpacity * (uHalo > 0.5 ? 0.5 : 0.9) * (1.0 + pulse * 1.2), 1.0);
    #include <colorspace_fragment>
  }`;
export class RouteLine {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'fly_route';
    this.group.visible = false;
    parent.add(this.group);
    this.mats = [];
  }
  build(curve) {
    for (const c of [...this.group.children]) { c.geometry.dispose(); this.group.remove(c); }
    this.mats.length = 0;
    for (const [r, halo] of [[0.06, 0], [0.24, 1]]) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uHead: { value: 0 }, uTail: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 1 }, uCol: { value: GOLD.clone() }, uHot: { value: GOLD_HOT.clone() }, uHalo: { value: halo } },
        vertexShader: ROUTE_VS, fragmentShader: ROUTE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 260, r, 6, false), mat);
      m.frustumCulled = false;
      this.group.add(m);
      this.mats.push(mat);
    }
  }
  set(head, tail, t, opacity) {
    this.group.visible = opacity > 0.01 && head > 0.001;
    for (const m of this.mats) { m.uniforms.uHead.value = head; m.uniforms.uTail.value = tail; m.uniforms.uTime.value = t; m.uniforms.uOpacity.value = opacity; }
  }
}

// ── 雲（飛ぶ道の終わりに並べ、カメラが抜けていく）
export class Clouds {
  constructor(parent, n = 16) {
    this.group = new THREE.Group();
    this.group.name = 'fly_clouds';
    this.group.visible = false;
    this.items = [];
    const tex = cloudTexture();
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
      s.frustumCulled = false;
      this.group.add(s);
      this.items.push(s);
    }
    parent.add(this.group);
  }
  // curve の u0..u1 の間に、決まった乱数で並べる
  place(curve, u0, u1) {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    const up = new THREE.Vector3(0, 1, 0);
    this.items.forEach((s, i) => {
      const u = u0 + ((i + 0.5) / this.items.length) * (u1 - u0);
      const p = curve.getPointAt(Math.min(1, u));
      const tg = curve.getTangentAt(Math.min(1, u));
      const side = new THREE.Vector3().crossVectors(tg, up).normalize();
      const lat = (i % 2 ? 1 : -1) * (2.2 + Math.abs(rnd()) * 6);
      s.position.copy(p).addScaledVector(side, lat).addScaledVector(up, rnd() * 5);
      const k = 9 + Math.abs(rnd()) * 12;
      s.scale.set(k * 1.6, k, 1);
      s.material.rotation = rnd() * 0.3;
      s.userData.base = s.position.clone();
    });
  }
  set(opacity) {
    this.group.visible = opacity > 0.01;
    for (const s of this.items) s.material.opacity = opacity;
  }
}

// ── 幕（雲を抜けた白さ。DOM で、canvas のすぐ後ろに置く＝ UI の札や中の場面より下）
export class Veil {
  constructor(canvas) {
    this.el = document.createElement('div');
    this.el.className = 'town-fly-veil';
    this.el.setAttribute('aria-hidden', 'true');
    const st = this.el.style;
    st.position = 'absolute';
    st.inset = '0';
    st.pointerEvents = 'none';
    st.opacity = '0';
    st.display = 'none';
    st.background = 'radial-gradient(130% 95% at 50% 62%, #fffaf1 0%, #fbf0de 45%, #f4dcc0 80%, #ecc9a6 100%)';
    const parent = canvas?.parentNode;
    if (parent) {
      if (getComputedStyle(parent).position === 'static' && parent !== document.body) parent.style.position = 'relative';
      if (parent === document.body) st.position = 'fixed';
      canvas.after(this.el);
    }
    this.v = 0;
  }
  // 毎こまの値（動きの中は JS で）
  set(v, keepFade = false) {
    if (!keepFade && this.fading && v > this.v) this.fading = 0;
    this.v = v;
    this.el.style.transition = 'none';
    this.el.style.display = v > 0.001 ? 'block' : 'none';
    this.el.style.opacity = String(v);
  }
  // 消す（中の場面が開いた後）。ふだんは毎こまの tick で消し、こまが止まっても実時間で必ず消える
  fadeOut(ms = 600) {
    if (this.v <= 0.001) return;
    this.fading = ms / 1000;
    clearTimeout(this._t);
    this._t = setTimeout(() => { if (this.fading) { this.fading = 0; this.set(0); } }, ms + 1200);
  }
  tick(dt) {
    if (!this.fading) return;
    const v = Math.max(0, this.v - dt / this.fading);
    this.set(v);
    if (v <= 0) { this.fading = 0; clearTimeout(this._t); }
  }
  dispose() { this.el.remove(); }
}
