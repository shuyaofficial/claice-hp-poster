// 区間3・担当A：空（夕焼けのグラデーション＋太陽）・海（水彩の水面）・遠くの山並みと岬。2026-11-24。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { NOISE, toonMaterial, PAT } from '../render/toon.js';

export const SUN_DISK = new THREE.Vector3(-0.12, 0.075, -1).normalize();

export function makeSky(SH, L) {
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uSunDir: { value: SUN_DISK }, uTime: SH.uTime, uTex: { value: null }, uTexOn: { value: 0 }, uFogCol: SH.uFogCol },
    vertexShader: /* glsl */`out vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec3 vDir; out vec4 fragColor;
      uniform vec3 uSunDir; uniform float uTime; uniform vec3 uFogCol; uniform sampler2D uTex; uniform float uTexOn;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y;
        float az = atan(d.x, -d.z);
        // 夕焼け：地平線は橙、少し上は桃色、上は青紫（元の絵の空）
        vec3 hor = vec3(1.0, 0.70, 0.45), pink = vec3(0.97, 0.66, 0.60), lav = vec3(0.70, 0.70, 0.88), top = vec3(0.50, 0.58, 0.82);
        float sunA = max(dot(d, uSunDir), 0.0);
        vec3 c = mix(hor, pink, smoothstep(0.0, 0.12, e));
        c = mix(c, lav, smoothstep(0.10, 0.32, e));
        c = mix(c, top, smoothstep(0.32, 0.8, e));
        // 太陽の側は暖かく
        c = mix(c, vec3(1.0, 0.62, 0.32), pow(sunA, 6.0) * 0.55 * (1.0 - smoothstep(0.0, 0.35, e)));
        // 水彩の筆のむら（横に流れる筋）
        float n = fbm(vec2(az * 3.0, e * 14.0) + vec2(uTime * 0.004, 0.0));
        float streak = fbm(vec2(az * 1.5, e * 40.0));
        c *= 0.95 + 0.08 * n;
        c = mix(c, c * vec3(1.04, 0.92, 0.9), smoothstep(0.55, 0.75, streak) * 0.5 * smoothstep(0.02, 0.2, e));
        // 太陽の円盤と光の輪
        float disk = smoothstep(0.99955, 0.99975, sunA);
        c = mix(c, vec3(1.0, 0.93, 0.70), disk);
        c += vec3(1.0, 0.75, 0.4) * pow(sunA, 120.0) * 0.6;
        // 親の GPT Image の空（360° の夕焼けと遠い山並み）。地平線の 0° を絵の下から 7% に（山の頂が 0〜6° に出る）。海の方は山を薄く
        if (uTexOn > 0.5) {
          float el = degrees(asin(clamp(e, -1.0, 1.0)));
          float azd = degrees(atan(d.x, -d.z));
          vec2 puv = vec2(fract(azd / 360.0 + 0.5), clamp(0.07 + el / 90.0, 0.003, 0.997));
          vec3 pc = texture(uTex, puv).rgb;
          float seaDir = smoothstep(20.0, 40.0, azd) * (1.0 - smoothstep(100.0, 125.0, azd));
          vec3 skyOnly = texture(uTex, vec2(puv.x, max(puv.y, 0.17))).rgb;
          pc = mix(pc, skyOnly, seaDir * 0.85 * (1.0 - smoothstep(0.14, 0.17, puv.y)));
          vec3 keep = c;
          c = pc;
          c = mix(c, vec3(1.0, 0.62, 0.32), pow(sunA, 6.0) * 0.45 * (1.0 - smoothstep(0.0, 0.35, e)));
          c = mix(c, vec3(1.0, 0.93, 0.70), disk);
          c += vec3(1.0, 0.75, 0.4) * pow(sunA, 120.0) * 0.6;
          c = mix(c, keep, 0.0);
        }
        // 地平線の下は霞の色
        c = mix(c, uFogCol, smoothstep(0.0, -0.04, e));
        fragColor = vec4(c, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.name = 'sky'; mesh.renderOrder = -10; mesh.frustumCulled = false;
  const update = (dt, t, auto, cam) => { void cam; };
  mesh.onBeforeRender = (r, s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  return { mesh, update, mat };
}

export function makeSea(SH, L) {
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uTime: SH.uTime, uSunDir: { value: SUN_DISK }, uFogCol: SH.uFogCol, uShore: { value: L.shore.map(([x, z]) => new THREE.Vector2(x, z)) } },
    vertexShader: /* glsl */`out vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec3 vWP; out vec4 fragColor;
      uniform float uTime; uniform vec3 uSunDir; uniform vec3 uFogCol; uniform vec2 uShore[${L.shore.length}];
      ${NOISE}
      float shoreDist(vec2 p){ float d = 1e5; for (int i = 1; i < ${L.shore.length}; i++){ vec2 a = uShore[i-1], b = uShore[i]; vec2 ab = b - a; float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0); d = min(d, length(p - a - ab * t)); } return d; }
      void main(){
        vec3 V = normalize(cameraPosition - vWP);
        float dist = length(vWP - cameraPosition);
        float sd = shoreDist(vWP.xz);
        // 色：岸の近くは明るい青緑、沖は深い群青。夕日の側は橙を映す
        vec3 deep = vec3(0.30, 0.38, 0.58), mid = vec3(0.42, 0.52, 0.66), shallow = vec3(0.60, 0.70, 0.72);
        vec3 c = mix(shallow, mid, smoothstep(2.0, 18.0, sd));
        c = mix(c, deep, smoothstep(30.0, 260.0, sd));
        // 横に流れる水彩の波の筆（遠くほど細かく見える）
        vec2 p = vWP.xz * vec2(0.05, 0.22);
        float w1 = vnoise(p + vec2(uTime * 0.05, 0.0)), w2 = vnoise(p * 2.7 - vec2(uTime * 0.08, 0.0));
        float stroke = smoothstep(0.62, 0.78, w1 * 0.6 + w2 * 0.4);
        c = mix(c, c * 1.22 + vec3(0.04, 0.03, 0.0), stroke * 0.5);
        c = mix(c, c * 0.82, smoothstep(0.7, 0.85, w2) * 0.35);
        // 夕日の光の道
        vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
        float g = pow(max(dot(R, uSunDir), 0.0), 60.0);
        float glit = g * (0.4 + 0.9 * step(0.55, vnoise(vWP.xz * vec2(0.4, 1.6) + uTime * 0.3)));
        c += vec3(1.0, 0.72, 0.38) * glit * 0.9;
        // 岸の白い泡
        float foam = (1.0 - smoothstep(0.6, 2.4, sd + (w1 - 0.5) * 1.5));
        c = mix(c, vec3(0.95, 0.93, 0.88), foam * 0.7);
        // 霞
        c = mix(c, uFogCol, smoothstep(160.0, 1600.0, dist) * 0.8);
        fragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), mat);
  mesh.position.set(0, -0.35, -400); mesh.name = 'sea';
  return { mesh, update: () => {} };
}

// 遠くの山並み（奥と左）と、海の向こうの低い岬（右）。帯の形を雑音で
export function makeMountains(SH, L) {
  const g = new THREE.Group(); g.name = 'mountains';
  const layer = (R, a0, a1, hMin, hMax, seed, color, cx = 0, cz = -120) => {
    const n = 220, pos = [], info = [];
    const H = (t) => {
      let h = 0, amp = 1, f = 1;
      for (let k = 0; k < 4; k++) { h += amp * (0.5 + 0.5 * Math.sin(t * f * 9.1 + seed * 3.7 + k * 1.3) * Math.cos(t * f * 4.3 + seed + k)); amp *= 0.5; f *= 2.1; }
      const fade = Math.min(1, (t - 0) * 6, (1 - t) * 6);
      return hMin + (hMax - hMin) * (h / 1.9) * Math.max(fade, 0.15);
    };
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const A0 = a0 + (a1 - a0) * t0, A1 = a0 + (a1 - a0) * t1;
      const p = (A, h) => [cx + Math.sin(A) * R, h, cz - Math.cos(A) * R];
      const b0 = p(A0, -30), b1 = p(A1, -30), u0 = p(A0, H(t0)), u1 = p(A1, H(t1));
      pos.push(...b0, ...b1, ...u1, ...b0, ...u1, ...u0);
      for (let k = 0; k < 6; k++) info.push(hMax, 0, 0, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, toonMaterial(SH, { color, pat: PAT.mountain, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    g.add(m);
  };
  const d = Math.PI / 180;
  // 遠い山（青紫）は空の絵（sky_pano）の山並みに任せた
  layer(1500, -105 * d, 8 * d, 30, 170, 2.3, 0x8f9a9c);    // 中の山（灰緑）
  layer(900, -110 * d, -18 * d, 15, 70, 4.1, 0x93a07a);     // 近い丘（緑）
  layer(2600, 30 * d, 75 * d, 10, 70, 6.2, 0x9a90b0);       // 海の向こうの岬（右）
  return g;
}

// 町の外の丘（森と遠くの家）：町の枠の外から上がる高さの面。海の多角形の上は水の下へ下げる
export function makeHills(SH, L) {
  const B = L.bounds, nx = 150, nz = 130, X0 = -900, X1 = 900, Z0 = -1100, Z1 = 700;
  const box = { x0: B.xMin - 14, x1: B.xMax + 14, z0: B.zMin - 10, z1: B.zMax + 18 };
  const n2 = (x, z) => Math.sin(x * 0.013 + 1.7) * Math.cos(z * 0.011 - 0.4) + 0.5 * Math.sin(x * 0.031 - z * 0.023 + 2.1) + 0.25 * Math.sin(x * 0.07 + z * 0.05);
  const inPoly = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const H = (x, z) => {
    const dx = Math.max(box.x0 - x, 0, x - box.x1), dz = Math.max(box.z0 - z, 0, z - box.z1);
    const d = Math.hypot(dx, dz);
    if (d <= 0) return -0.6;
    if (inPoly(x, z, L.seaPoly)) return -6;
    // 海岸に近い所は低く
    let ds = 1e9; for (const [sx, sz] of L.shore) ds = Math.min(ds, Math.hypot(x - sx, z - sz));
    const coast = Math.min(1, Math.max(0, (ds - 20) / 120));
    const rise = Math.min(1, d / 70);
    const far = Math.min(1, d / 400);
    return -0.6 + rise * rise * (10 + 22 * (0.5 + 0.5 * n2(x, z))) * (0.3 + 0.7 * coast) + far * far * 70 * (0.6 + 0.4 * n2(x * 0.5, z * 0.5)) * coast;
  };
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (X0 + X1) / 2, z = p.getZ(i) + (Z0 + Z1) / 2; p.setXYZ(i, x, H(x, z), z); }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toonMaterial(SH, { color: 0x9aa060, pat: PAT.forest }));
  m.name = 'hills';
  return { mesh: m, H };
}
