// 区間3・担当A：画風の材質（夕方の光・トゥーン2〜3段・水彩のにじみ・影は青紫・建物の模様は手続き的に）。2026-11-24。
// 1つの ShaderMaterial を模様の番号（PAT）で描き分ける。光の向き・影の図・霞は全部の材質で同じ uniform（SH）を共有する。
// 輪郭線と紙の目は後処理（post.js）で画面全体に掛ける。案B（src/b/shaders.js）の葉・石畳・窓・ラックの描き方を引き継いだ。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

export const PAT = { dcwall: 19, forest: 18, plain: 0, wall: 1, glass: 2, roof: 3, ground: 4, leaves: 5, rack: 6, flowers: 7, rock: 8, glow: 10, card: 11, slab: 12, wood: 13, metal: 14, sand: 15, mountain: 16, house: 17 };

export const NOISE = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), u.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
vec3 leafCells(vec2 p){
  vec2 i = floor(p), f = fract(p); float d1 = 8.0; vec2 best = vec2(0.); vec2 bo = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 o = vec2(hash12(i + g), hash12(i + g + 19.1)) * 0.8 + 0.1;
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < d1) { d1 = d; best = i + g; bo = r; }
  }
  return vec3(sqrt(d1), hash12(best), bo.y);
}
float hline(float t){ float w = max(fwidth(t), 1e-4); float d = abs(fract(t + 0.5) - 0.5) / w; return (1.0 - smoothstep(0.35, 1.0, d)) * (1.0 - smoothstep(0.25, 0.6, w)); }
`;

// 共有の uniform（光・影・霞・地面の領域の図）
export function makeShared() {
  return {
    uSun: { value: new THREE.Vector3(-0.45, 0.62, 0.64).normalize() },
    uSunCol: { value: new THREE.Color(1.08, 0.97, 0.84) },
    uShadeCol: { value: new THREE.Color(0.70, 0.64, 0.84) },
    uShadowMap: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
    uTime: { value: 0 },
    uFogCol: { value: new THREE.Color(0.96, 0.80, 0.70) }, uFogNear: { value: 140 }, uFogFar: { value: 900 },
    uRegion: { value: null }, uRegionRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uPlaza: { value: new THREE.Vector3(0, 0, 18) },
    uWallTex: { value: null }, uGlassTex: { value: null }, uStoneTex: { value: null }, uGrassTex: { value: null }, uTexOn: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDcTex: { value: null }, uDcOn: { value: 0 }, uFolG: { value: null }, uFolA: { value: null }, uFolOn: { value: 0 },
    uHero: { value: new THREE.Vector4(0, 0, 0, 0) }, // 親：主人公の位置（w=1 で使う）。葉をカメラの近く・カメラと主人公の間でまばらに抜く
  };
}

const VERT = /* glsl */`
in vec4 aInfo; // x=階の高さ(m), y=種, z=予備, w=予備
out vec3 vWP; out vec3 vWN; out vec2 vUv; out vec4 vInfo; out vec3 vCol;
uniform float uCard; // 1＝縦軸だけカメラへ回る板
void main(){
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vec4 wp = modelMatrix * p;
  if (uCard > 0.5) {
    vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 d = cameraPosition - o; d.y = 0.0; d = normalize(d + vec3(1e-5, 0.0, 0.0));
    vec3 r = vec3(d.z, 0.0, -d.x);
    vec3 sc = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), 1.0);
    wp = vec4(o + r * position.x * sc.x + vec3(0.0, position.y * sc.y, 0.0), 1.0);
    n = d;
  } else { n = normalize(mat3(modelMatrix) * n); }
  vWP = wp.xyz; vWN = n; vUv = uv; vInfo = aInfo;
  #ifdef USE_COLOR
    vCol = color;
  #else
    vCol = vec3(1.0);
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */`
precision highp float;
in vec3 vWP; in vec3 vWN; in vec2 vUv; in vec4 vInfo; in vec3 vCol;
out vec4 fragColor;
uniform vec3 uColor; uniform int uPat; uniform float uEmis; uniform sampler2D uMap; uniform int uUseMap; uniform float uOpacity;
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uShadeCol;
uniform sampler2D uShadowMap; uniform mat4 uShadowMat; uniform float uShadowOn;
uniform float uTime; uniform vec3 uFogCol; uniform float uFogNear; uniform float uFogFar;
uniform sampler2D uRegion; uniform vec4 uRegionRect; uniform vec3 uPlaza;
uniform sampler2D uWallTex; uniform sampler2D uGlassTex; uniform sampler2D uStoneTex; uniform sampler2D uGrassTex; uniform vec4 uTexOn;
uniform sampler2D uDcTex; uniform float uDcOn; uniform sampler2D uFolG; uniform sampler2D uFolA; uniform float uFolOn; uniform vec4 uHero;
${NOISE}
float shadowAt(vec3 wp, vec3 n){
  if (uShadowOn < 0.5) return 1.0;
  vec4 s = uShadowMat * vec4(wp + n * 0.12, 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.0;
  float z = c.z - 0.0008; float sum = 0.;
  vec2 t = vec2(1.0 / 2048.0) * 1.3;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) sum += z <= texture(uShadowMap, c.xy + vec2(float(i), float(j)) * t).r ? 1.0 : 0.0;
  return sum / 9.0;
}
// 面の上の座標（縦の面：横・高さ、水平の面：x・z）
vec2 faceUV(vec3 N){ return abs(N.y) > 0.6 ? vWP.xz : (abs(N.x) > abs(N.z) ? vec2(vWP.z, vWP.y) : vec2(vWP.x, vWP.y)); }
vec3 warmWin(float v, float seed){ vec3 a = vec3(1.0, 0.78, 0.42), b = vec3(1.0, 0.92, 0.70); return mix(a, b, clamp(v + seed * 0.3, 0.0, 1.0)); }
void main(){
  vec3 N = normalize(vWN); if (!gl_FrontFacing) N = -N;
  vec3 albedo = uColor * vCol; float emis = uEmis; vec3 emisCol = albedo; float ink = 0.0; float alpha = uOpacity;
  vec2 fu = faceUV(N); float seed = vInfo.y; float vert = 1.0 - step(0.6, abs(N.y));
  if (uUseMap == 1) { vec4 tx = texture(uMap, vUv); if (tx.a < 0.45) discard; albedo = tx.rgb * uColor; alpha *= 1.0; }
  float camD = length(vWP - cameraPosition);
  if (uPat == 5) { // 葉：カメラが葉の中に入る・主人公が葉に隠れる時は、まばらに抜いて透かす（親）
    float keep = smoothstep(1.5, 4.5, camD);
    if (uHero.w > 0.5) {
      vec3 ha = cameraPosition, hb = uHero.xyz + vec3(0.0, 1.0, 0.0), ab = hb - ha;
      float tt = clamp(dot(vWP - ha, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
      if (tt < 0.94) keep = min(keep, mix(0.18, 1.0, smoothstep(1.0, 2.6, length(vWP - (ha + ab * tt)))));
    }
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (ign > keep) discard;
  }
  float farK = smoothstep(90.0, 280.0, camD); // 遠い所は窓の模様を薄く（ちらつかない）
  if (uPat == 19 && uDcOn > 0.5 && vert > 0.5) { // データセンターの横の壁（縦の細窓 8列×3段の絵）
    float fh = max(vInfo.x, 2.5);
    vec2 tuv = vec2(fu.x / (3.0 * fh * 1.768), fu.y / (3.0 * fh));
    vec3 t = texture(uDcTex, tuv).rgb;
    albedo = mix(t, textureLod(uDcTex, tuv, 9.0).rgb, farK * 0.8);
  } else if (uPat == 1 || uPat == 17 || uPat == 19) { // 外壁＋窓の並び（階の高さ aInfo.x）
    float fh = max(vInfo.x, 2.5);
    albedo *= 0.94 + 0.08 * vnoise(fu * 0.7 + seed * 13.0);
    if (vert > 0.5) {
      float fl = fu.y / fh; float ff = fract(fl); float col = fu.x / 3.1 + seed * 7.0; float fc = fract(col);
      float win = step(0.30, ff) * step(ff, 0.78) * step(0.16, fc) * step(fc, 0.86) * step(0.6, fu.y);
      if (uPat == 17) win *= step(0.4, fract(col * 0.5));
      float lit = step(0.14, hash12(vec2(floor(col), floor(fl)) + seed));
      vec3 wc = mix(vec3(0.62, 0.62, 0.72), warmWin(ff, hash12(vec2(floor(col), floor(fl)))), lit);
      if (uTexOn.x > 0.5 && uPat != 17) { vec2 tuv = vec2(fu.x / (2.0 * fh * 1.768), fu.y / (fh * 2.0)); vec3 t = texture(uWallTex, tuv).rgb; albedo = mix(t, textureLod(uWallTex, tuv, 9.0).rgb, farK * 0.8) * vec3(1.02, 1.0, 0.98); win = 0.0; }
      albedo = mix(albedo, wc, win);
      emis = max(emis, win * lit * 0.55); emisCol = wc;
      float edge = win * (1.0 - step(0.33, ff) * step(ff, 0.75) * step(0.19, fc) * step(fc, 0.83));
      ink = max(ink, hline(fl) * 0.35 + edge * 0.5);
      ink = max(ink, hline(fu.x / 3.1 + seed * 7.0 + 0.5) * win * 0.6);
      ink *= 1.0 - farK;
    }
  } else if (uPat == 2) { // 大きなガラスの面：細い枠の格子、中は暖かい灯り
    if (vert > 0.5) {
      float fh = max(vInfo.x, 3.0);
      float fl = fu.y / fh; float ff = fract(fl); float col = fu.x / 2.2;
      vec3 room = warmWin(ff * 0.9, hash12(vec2(floor(col * 0.5), floor(fl)) + seed));
      room *= 0.86 + 0.22 * vnoise(vec2(col * 2.0, fl * 3.0) + seed * 5.0);
      // 中の影（机や棚がぼんやり）
      room = mix(room, room * vec3(0.7, 0.6, 0.55), smoothstep(0.55, 0.75, vnoise(vec2(col * 3.0, fl * 8.0) + seed)) * step(ff, 0.45) * 0.6);
      if (uTexOn.y > 0.5) { vec2 tuv = vec2(fu.x / (2.0 * fh * 1.768), fu.y / (fh * 2.0)); room = mix(texture(uGlassTex, tuv).rgb, textureLod(uGlassTex, tuv, 9.0).rgb, farK * 0.8); }
      float frame = max(hline(col), hline(fl) * 1.2);
      float slab = step(ff, 0.07);
      albedo = mix(room, vec3(0.90, 0.87, 0.82), slab);
      emis = (1.0 - slab) * 0.6; emisCol = room;
      ink = max(ink, frame * 0.75 * (1.0 - farK));
    } else { albedo = vec3(0.86, 0.84, 0.80); }
  } else if (uPat == 3) { // 屋上：平らな薄い灰色、むら
    albedo *= 0.92 + 0.12 * fbm(vWP.xz * 0.25 + seed);
    ink = hline(vWP.x / 4.0) * 0.08 + hline(vWP.z / 4.0) * 0.08;
  } else if (uPat == 4) { // 地面：領域の図（r=敷石・g=広場・b=砂）で芝と混ぜる
    vec2 ruv = (vWP.xz - uRegionRect.xy) / uRegionRect.zw;
    vec3 rg = texture(uRegion, ruv).rgb;
    float n1 = fbm(vWP.xz * 0.12), n2 = vnoise(vWP.xz * 1.7);
    vec3 grass = mix(vec3(0.62, 0.64, 0.36), vec3(0.74, 0.70, 0.40), n1);
    grass = mix(grass, vec3(0.52, 0.58, 0.34), smoothstep(0.6, 0.9, n2) * 0.5);
    if (uTexOn.w > 0.5) { vec3 g1 = texture(uGrassTex, vWP.xz / 7.0).rgb, g2 = texture(uGrassTex, vWP.xz / 23.0 + 0.37).rgb; grass = mix(g1, g2, 0.45) * (0.9 + 0.2 * n1); }
    // 敷石：四角い石（目地は鉛筆の線）
    vec2 g = vWP.xz / vec2(1.2, 0.8); g.x += floor(g.y) * 0.5;
    vec3 pave = vec3(0.90, 0.80, 0.68) * (0.92 + 0.12 * hash12(floor(g))) * (0.95 + 0.08 * n1);
    if (uTexOn.z > 0.5) { vec3 st = texture(uStoneTex, vWP.xz / 4.0).rgb; float l = dot(st, vec3(0.3, 0.59, 0.11)); pave = mix(mix(vec3(l), st, 0.6) * vec3(1.02, 0.96, 0.9), pave, 0.3); }
    float pj = max(hline(g.x), hline(g.y));
    // 広場：同心円の石畳
    vec2 d = vWP.xz - uPlaza.xy; float r = length(d); float a = atan(d.y, d.x);
    float ring = floor(r / 1.1); float fr = r / 1.1; float nn = 8.0 + ring * 6.0; float fa = a / 6.2831853 * nn + ring * 0.37;
    vec3 plaza = vec3(0.93, 0.83, 0.72) * (0.93 + 0.10 * hash12(vec2(ring, floor(fa))));
    plaza = mix(plaza, vec3(0.86, 0.72, 0.62), smoothstep(0.1, 0.0, abs(fract(r / 6.0) - 0.5) - 0.42) * 0.5);
    float plj = max(hline(fr), hline(fa) * step(0.8, r));
    vec3 sand = vec3(0.93, 0.84, 0.66) * (0.94 + 0.08 * n2);
    albedo = grass;
    float pv = smoothstep(0.35, 0.65, rg.r + (n2 - 0.5) * 0.15);
    float pl = smoothstep(0.35, 0.65, rg.g);
    float sd = smoothstep(0.3, 0.7, rg.b + (n2 - 0.5) * 0.2);
    albedo = mix(albedo, sand, sd);
    albedo = mix(albedo, pave, pv); ink = pj * 0.30 * pv;
    albedo = mix(albedo, plaza, pl); ink = mix(ink, plj * 0.32, pl);
    // 道の縁の石（芝との境に細い線）
    ink = max(ink, (1.0 - smoothstep(0.0, 0.08, abs(rg.r - 0.5))) * 0.35 * (1.0 - pl));
    ink *= 1.0 - farK * 0.8;
  } else if (uPat == 18) { // 森の丘：芝の模様を大きく＋木の塊の濃い緑と秋の色のむら（水彩のにじみ）。市松に見える点の模様はやめた
    vec2 q = vWP.xz;
    vec3 base = uTexOn.w > 0.5 ? mix(texture(uGrassTex, q / 45.0).rgb, texture(uGrassTex, q / 130.0 + 0.3).rgb, 0.5) : vec3(0.66, 0.66, 0.36);
    float clump = smoothstep(0.42, 0.72, fbm(q * 0.035 + 5.0));
    float aut = smoothstep(0.55, 0.78, fbm(q * 0.012 + 11.0));
    vec3 c = mix(base, vec3(0.42, 0.50, 0.30), clump * 0.75);
    c = mix(c, mix(vec3(0.88, 0.56, 0.34), vec3(0.86, 0.70, 0.36), vnoise(q * 0.05)), aut * 0.55);
    c *= 0.9 + 0.18 * fbm(q * 0.09);
    albedo = c;
  } else if (uPat == 5) { // 葉：まだら＋小さな弧（銅版画の葉の描き方、案B）
    float sc = 2.6;
    float n1 = vnoise(vWP.xy * 1.3 + vWP.z * 0.7);
    albedo *= 0.82 + 0.3 * n1;
    vec2 lp = abs(N.y) > 0.75 ? vWP.xz : (abs(N.x) > abs(N.z) ? vec2(vWP.z, vWP.y) : vec2(vWP.x, vWP.y));
    vec3 lc = leafCells(lp * sc + vec2(0.0, 0.3 * vnoise(lp * 3.0)));
    albedo *= 0.88 + 0.22 * lc.y;
    if (uFolOn > 0.5) { // 親の葉の模様（水彩の小さな葉の房）を、元の絵の木の色（頂点の色）に寄せて貼る
      bool aut = vInfo.z > 0.5;
      vec2 fuv = lp / 2.2 + vInfo.y * 7.0;
      vec3 ft = aut ? texture(uFolA, fuv).rgb : texture(uFolG, fuv).rgb;
      vec3 fm = aut ? vec3(0.785, 0.244, 0.209) : vec3(0.383, 0.496, 0.282);
      vec3 tinted = clamp(ft / fm, 0.0, 1.8) * vCol * 0.92;
      albedo = mix(albedo, mix(tinted, ft, 0.2), 0.8 * (1.0 - farK * 0.6));
    }

    float w = fwidth(lc.x) + 1e-4;
    float arc = (1.0 - smoothstep(w * 0.4, w * 1.5, abs(lc.x - 0.36))) * smoothstep(-0.05, 0.12, lc.z);
    arc *= 1.0 - smoothstep(0.15, 0.45, length(fwidth(lp * sc)));
    ink = max(ink, arc * (uFolOn > 0.5 ? 0.3 : 0.55) * (1.0 - farK));
  } else if (uPat == 6) { // サーバーの棚：段と小さな灯り
    if (vert > 0.5) {
      float v = fract(vWP.y / 0.18); float u = fract(fu.x / 0.6 + 0.5);
      float seedR = hash12(floor(vec2(fu.x / 0.6 + 0.5, vWP.y / 0.18)) + seed);
      albedo = vec3(0.30, 0.32, 0.44) * (0.85 + 0.3 * step(0.2, v));
      float led = step(0.35, v) * step(v, 0.7) * step(0.15, u) * step(u, 0.25) * step(0.3, seedR);
      float led2 = step(0.4, v) * step(v, 0.62) * step(0.35, u) * step(u, 0.8) * step(0.8, seedR);
      float flick = 0.7 + 0.3 * sin(uTime * (2.0 + seedR * 5.0) + seedR * 30.0);
      emis = max(led, led2 * 0.8) * flick; emisCol = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.92, 0.6), led2);
      albedo = mix(albedo, emisCol, emis);
      ink = hline(fu.x / 0.6 + 0.5) * 0.6;
    } else albedo = vec3(0.25, 0.26, 0.34);
  } else if (uPat == 7) { // 花壇の上：花の色のまだら
    float n1 = vnoise(vWP.xz * 3.1), n2 = vnoise(vWP.xz * 7.0 + 3.0);
    vec3 leaf = mix(vec3(0.42, 0.52, 0.28), vec3(0.60, 0.62, 0.32), n1);
    vec3 fl = mix(vec3(0.92, 0.42, 0.34), vec3(0.98, 0.80, 0.36), step(0.5, hash12(floor(vWP.xz * 3.0))));
    albedo = mix(leaf, fl, smoothstep(0.62, 0.72, n2));
    if (vert > 0.5) { albedo = vec3(0.86, 0.80, 0.72) * (0.94 + 0.08 * vnoise(fu * 2.0)); ink = hline(fu.y / 0.25) * 0.15; }
  } else if (uPat == 8) { // 岩
    albedo *= 0.8 + 0.3 * fbm(vWP.xz * 1.5 + vWP.y);
  } else if (uPat == 10) { // 光る（線・雲・灯り）：光の計算をしない
    fragColor = vec4(albedo, alpha); return;
  } else if (uPat == 12) { // 床の板・梁：明るい石
    albedo *= 0.95 + 0.06 * vnoise(fu * 1.3);
  } else if (uPat == 13) { // 木（ベンチ）
    albedo *= 0.9 + 0.15 * vnoise(vec2(fu.x * 8.0, fu.y * 0.6)); ink = hline(fu.y / 0.12) * 0.2;
  } else if (uPat == 16) { // 遠くの山並み：霞んだ青紫、上ほど明るい
    float h = clamp(vWP.y / max(vInfo.x, 1.0), 0.0, 1.0);
    albedo = mix(uColor * 0.9, uColor * 1.12, h) * (0.92 + 0.12 * fbm(vWP.xz * 0.004 + vWP.y * 0.01));
    fragColor = vec4(mix(albedo, uFogCol, 0.25 + 0.2 * (1.0 - h)), 1.0); return;
  }
  // ---- 光：夕方の暖かい光＋青紫の影（2〜3段のトゥーン、境はにじむ）
  float ndl = dot(N, normalize(uSun));
  float sh = shadowAt(vWP, N);
  float lit = clamp(ndl, 0.0, 1.0);
  float wob = (vnoise(gl_FragCoord.xy * 0.035 + vWP.xz * 0.05) - 0.5) * 0.16; // にじみ
  float t1 = smoothstep(0.10, 0.20, lit + wob);
  float t2 = smoothstep(0.50, 0.62, lit + wob);
  // 影の図は段にせず、やわらかい縁のまま水彩のむらで揺らす（段にすると影の図の画素の角が出る）
  float shS = smoothstep(0.15, 0.85, sh + wob * 1.6);
  float tone = (t1 * 0.55 + t2 * 0.45) * mix(0.22, 1.0, shS);
  if (uPat == 11) tone = 0.55 + 0.45 * sh; // 切り絵の板：絵の陰影のまま、影だけ受ける
  vec3 shade = albedo * uShadeCol;
  vec3 litc = albedo * uSunCol;
  vec3 col = mix(shade, litc, tone);
  // 上から来る空の光（天井・屋上を少し明るく）
  col *= 1.0 + 0.06 * max(N.y, 0.0);
  // 模様の線（鉛筆の焦げ茶）
  col = mix(col, col * vec3(0.38, 0.32, 0.36), clamp(ink, 0.0, 1.0));
  col = mix(col, emisCol, clamp(emis, 0.0, 1.0) * 0.85);
  // 霞（遠くほど夕方の空の色へ）
  float fog = smoothstep(uFogNear, uFogFar, camD) * 0.85;
  col = mix(col, uFogCol, fog);
  fragColor = vec4(col, alpha);
}`;

export function toonMaterial(SH, o = {}) {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...SH,
      uColor: { value: new THREE.Color(o.color ?? 0xffffff) },
      uPat: { value: o.pat ?? 0 }, uEmis: { value: o.emis ?? 0 },
      uMap: { value: o.map ?? null }, uUseMap: { value: o.map ? 1 : 0 },
      uOpacity: { value: o.opacity ?? 1 }, uCard: { value: o.card ? 1 : 0 },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    vertexColors: !!o.vertexColors,
    side: o.side ?? THREE.FrontSide,
    transparent: !!o.transparent, depthWrite: o.depthWrite ?? true,
  });
  if (o.blending) m.blending = o.blending;
  m.userData.pat = o.pat ?? 0;
  return m;
}

// 光る物（加算）：ネットワークの線・光の粒・光る雲の縁。uTime で流れる
export function glowLineMaterial(SH, o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uTime: SH.uTime, uColor: { value: new THREE.Color(o.color ?? 0xffb648) }, uSpeed: { value: o.speed ?? 6 }, uGap: { value: o.gap ?? 14 }, uStrength: { value: o.strength ?? 1 }, uFlow: { value: 1 }, uTube: { value: o.tube ? 1 : 0 } },
    vertexShader: /* glsl */`
      in float aDist; out float vDist; out vec2 vUv;
      void main(){ vDist = aDist; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      in float vDist; in vec2 vUv; out vec4 fragColor;
      uniform float uTime, uSpeed, uGap, uStrength, uFlow, uTube; uniform vec3 uColor;
      void main(){
        float across = uTube > 0.5 ? 0.8 : 1.0 - abs(vUv.y * 2.0 - 1.0);
        float core = smoothstep(0.55, 0.95, across);
        float halo = smoothstep(0.0, 1.0, across) * 0.35;
        float ph = fract((vDist - uTime * uSpeed * uFlow) / uGap);
        float pulse = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.22, ph));
        vec3 c = uColor * (core * 1.1 + halo) + vec3(1.0, 0.95, 0.8) * pulse * core * 1.2;
        fragColor = vec4(c * uStrength, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// 柔らかい光の点（街灯の灯り・線の節）。板をカメラに向ける
export function glowSpriteMaterial(o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uColor: { value: new THREE.Color(o.color ?? 0xffc060) }, uStrength: { value: o.strength ?? 1 } },
    vertexShader: /* glsl */`
      out vec2 vUv;
      void main(){
        vUv = uv;
        vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(modelMatrix[0].xyz);
        c.xy += position.xy * s;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec2 vUv; out vec4 fragColor; uniform vec3 uColor; uniform float uStrength;
      void main(){ float d = length(vUv - 0.5) * 2.0; float a = exp(-d * d * 4.0) * (1.0 - smoothstep(0.8, 1.0, d)); fragColor = vec4(uColor * a * uStrength, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
