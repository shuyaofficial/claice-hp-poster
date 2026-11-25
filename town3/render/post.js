// 区間3・担当A：後処理（輪郭線＋紙の目＋水彩のむら）。2026-11-24。
// - 輪郭線：深さだけから取る（物の外形＝深さの段差、面の折れ目＝深さから戻した法線の差）。主人公の GLB など、どんな材質でも線が付く。
//   線の色は鉛筆の焦げ茶〜群青、太さは近いほど太く（距離で変える）、線は少し揺らぐ（案Bの線の描き方）。
// - 紙：生成りの紙の繊維・水彩の溜まり（明るさの境で少し濃く）・ごく弱い周辺のむら。
// quality: high＝全部、mid＝線は1回り細く・解像度 0.85、low＝後処理なし（材質の陰影だけ）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { NOISE } from './toon.js';

export function createPost(renderer) {
  const size = new THREE.Vector2();
  const rt = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4), samples: 0 });
  rt.texture.colorSpace = THREE.NoColorSpace;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 },
      uNear: { value: 0.1 }, uFar: { value: 5000 }, uInvProj: { value: new THREE.Matrix4() }, uLine: { value: 1 }, uPaper: { value: 1 }, uTime: { value: 0 },
    },
    vertexShader: /* glsl */`out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec2 vUv; out vec4 fragColor;
      uniform sampler2D tColor, tDepth; uniform vec2 uRes; uniform float uPx, uLine, uPaper, uTime; uniform mat4 uInvProj;
      ${NOISE}
      vec3 viewPos(vec2 uv){ float d = texture(tDepth, uv).r; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      void main(){
        vec2 px = 1.0 / uRes;
        vec2 fc = gl_FragCoord.xy / uPx;
        // にじみ：色を取る位置を少し揺らす（紙の上の水彩）
        vec2 wob = (vec2(vnoise(fc * 0.045), vnoise(fc * 0.045 + 7.3)) - 0.5) * px * 2.2 * uPx;
        vec3 col = texture(tColor, vUv + wob).rgb;
        float dC = texture(tDepth, vUv).r;
        float e = 0.0;
        if (uLine > 0.0 && dC < 1.0) {
          float r = max(1.0, floor(mix(1.0, 1.6, uLine) * uPx + 0.5)); // 画素の真ん中だけを取る（深さの図は補間されない）
          vec2 uv = (floor(gl_FragCoord.xy) + 0.5) * px;
          vec3 pc = viewPos(uv);
          vec3 pl = viewPos(uv - vec2(px.x * r, 0.0)), pr = viewPos(uv + vec2(px.x * r, 0.0));
          vec3 pd = viewPos(uv - vec2(0.0, px.y * r)), pu = viewPos(uv + vec2(0.0, px.y * r));
          float zc = -pc.z;
          // 外形：深さの段差（距離に比べて）
          float dz = max(max(abs(pl.z - pc.z), abs(pr.z - pc.z)), max(abs(pd.z - pc.z), abs(pu.z - pc.z)));
          float sil = smoothstep(0.03, 0.06, dz / max(zc, 0.5));
          // 折れ目：両側から作った法線の差
          vec3 nA = normalize(cross(pr - pc, pu - pc)), nB = normalize(cross(pc - pl, pc - pd));
          float crease = smoothstep(0.18, 0.35, 1.0 - dot(nA, nB)) * (1.0 - smoothstep(50.0, 200.0, zc));
          e = max(sil, crease * 0.85);
          // 遠くは線を薄く・空は線なし
          e *= 1.0 - smoothstep(180.0, 700.0, zc) * 0.75;
          // 鉛筆の圧のむらと途切れ
          float pressure = mix(0.55, 1.0, vnoise(fc * 0.03 + 50.0));
          float breaks = smoothstep(0.12, 0.32, vnoise(fc * 0.22 + 3.0));
          e *= pressure * mix(0.55, 1.0, breaks);
        }
        vec3 ink = mix(vec3(0.24, 0.18, 0.20), vec3(0.20, 0.22, 0.36), 0.4);
        col = mix(col, col * ink * 1.3, clamp(e, 0.0, 1.0) * 0.9);
        if (uPaper > 0.0) {
          // 水彩の溜まり：明るさの境の少し内側を濃く
          float l0 = lum(col);
          float l1 = lum(texture(tColor, vUv + vec2(px.x * 2.5 * uPx, 0.0)).rgb), l2 = lum(texture(tColor, vUv + vec2(0.0, px.y * 2.5 * uPx)).rgb);
          float edge = clamp(abs(l0 - l1) + abs(l0 - l2), 0.0, 0.3);
          col *= 1.0 - edge * 0.35 * uPaper;
          // 紙の繊維と粒
          float fiber = vnoise(fc * vec2(0.9, 0.22)) * 0.5 + vnoise(fc * 2.3) * 0.5;
          float gran = fbm(fc * 0.012);
          col *= (0.965 + 0.05 * fiber) * (0.95 + 0.07 * gran);
          // 塗り残し（明るい所にだけ、ごく少し紙の色）
          float dry = smoothstep(0.82, 0.95, vnoise(fc * 0.1 + 11.0) * 0.6 + vnoise(fc * 0.55) * 0.4);
          col = mix(col, vec3(0.97, 0.93, 0.86), dry * 0.12 * smoothstep(0.4, 0.8, l0));
          // 周辺のむら（紙の縁が少し暖かく暗い）
          vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * 0.22;
        }
        fragColor = vec4(col, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const pscene = new THREE.Scene(); pscene.add(quad);
  const pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let Q = 'high';
  return {
    setQuality(q) { Q = q; mat.uniforms.uLine.value = q === 'high' ? 1 : 0.4; mat.uniforms.uPaper.value = q === 'high' ? 1 : 0.7; },
    get enabled() { return Q !== 'low'; },
    render(scene, camera) {
      if (Q === 'low') { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); }
      mat.uniforms.uRes.value.copy(size);
      mat.uniforms.uPx.value = renderer.getPixelRatio();
      mat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(pscene, pcam);
    },
    dispose() { rt.dispose(); mat.dispose(); },
  };
}
