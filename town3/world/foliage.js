// 木の葉の板（2026-11-25）：元の絵の木の切り抜きの葉（assets/tex/foliage_cards.webp、4×2 のます）を、
// いつもカメラの方を向く小さな板にして、1本の木に何枚も重ねる。どの向きから見ても「描いた葉」に見え、輪郭は線の後処理で銅版画の線が付く。
// 区間3の立体の葉（玉を積んだ形）は、影を落とすためだけに残す（world/index.js で CAST の層だけに入れる）。
// 色はますの絵のまま。少しの色むら（tint）・下の板ほど暗く（葉の陰）・夕方の霞（toon.js と同じ uFog*）。
// 主人公とカメラの間・カメラのすぐ近くの葉はまばらに抜く（toon.js の葉と同じ考え）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

const VERT = /* glsl */`
in vec3 aCenter; in vec2 aCorner; in float aSize; in float aCell; in vec3 aTint; in float aLow;
uniform vec4 uHero;
out vec2 vUv; out vec3 vTint; out float vLow; out vec3 vWP; out vec2 vC;
void main(){
  vC = aCorner;
  // 画面に平行な板（カメラの右と上の向きは viewMatrix の行から）
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = aCenter + (right * aCorner.x + up * aCorner.y) * aSize;
  // カメラと主人公の間・カメラのすぐ近くの葉の板は、板ごと消す（点々に間引くと「砂嵐」に見えた。2026-11-25 伏せた採点）
  float hide = 0.0;
  if (distance(aCenter, cameraPosition) < 5.0 + aSize * 0.5) hide = 1.0;
  if (uHero.w > 0.5) {
    vec3 a = cameraPosition, b = uHero.xyz + vec3(0.0, 1.2, 0.0), ab = b - a;
    float t = clamp(dot(aCenter - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    if (t > 0.02 && t < 0.98 && length(a + ab * t - aCenter) < aSize * 0.55 + 0.8) hide = 1.0;
  }
  if (hide > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0); vTint = vec3(0.0); vLow = 0.0; vWP = wp; return; }
  float cx = mod(aCell, 4.0), cy = floor(aCell / 4.0);
  vUv = vec2((cx + aCorner.x + 0.5) / 4.0, 1.0 - (cy + 0.5 - aCorner.y) / 2.0);
  vTint = aTint; vLow = aLow; vWP = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
in vec2 vUv; in vec3 vTint; in float vLow; in vec3 vWP; in vec2 vC;
out vec4 fragColor;
uniform sampler2D uMap; uniform vec3 uFogCol; uniform float uFogNear; uniform float uFogFar;
void main(){
  vec4 tx = texture(uMap, vUv);
  if (tx.a < 0.5) discard;
  // 板の下半分を U の字に丸く切る（ますの下の縁が横一直線に見えた）。境目は絵の明るさで揺らす
  if (vC.y < 0.0) { float r = length(vec2(vC.x, vC.y * 2.4)); if (r > 0.44 + 0.10 * tx.g) discard; }
  float camD = distance(vWP, cameraPosition);
  vec3 col = tx.rgb * vTint * mix(0.78, 1.0, 1.0 - vLow);
  float fog = smoothstep(uFogNear, uFogFar, camD) * 0.85;
  col = mix(col, uFogCol, fog);
  fragColor = vec4(col, 1.0);
}`;

// sprites: [{c:[x,y,z], size, cell, tint:[r,g,b], low}]
export function makeFoliage(SH, sprites, map) {
  const n = sprites.length;
  const C = new Float32Array(n * 4 * 3), K = new Float32Array(n * 4 * 2), S = new Float32Array(n * 4), E = new Float32Array(n * 4), T = new Float32Array(n * 4 * 3), Lw = new Float32Array(n * 4);
  const idx = new Uint32Array(n * 6);
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  sprites.forEach((s, i) => {
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      C.set(s.c, v * 3); K.set(corners[k], v * 2); S[v] = s.size; E[v] = s.cell; T.set(s.tint, v * 3); Lw[v] = s.low;
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(C.slice(), 3)); // 外接球のため（中心で十分。下で広げる）
  g.setAttribute('aCenter', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(K, 2));
  g.setAttribute('aSize', new THREE.BufferAttribute(S, 1));
  g.setAttribute('aCell', new THREE.BufferAttribute(E, 1));
  g.setAttribute('aTint', new THREE.BufferAttribute(T, 3));
  g.setAttribute('aLow', new THREE.BufferAttribute(Lw, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.boundingSphere.radius += 12;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uMap: { value: map }, uFogCol: SH.uFogCol, uFogNear: SH.uFogNear, uFogFar: SH.uFogFar, uHero: SH.uHero },
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'foliage_cards'; mesh.frustumCulled = false;
  return mesh;
}
