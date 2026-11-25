// 担当D 飛行機（区間3）：「海の向こう（recruit）」へは、海辺で主人公が飛行機に変わって飛んでいく。
//
//   const flight = createFlight({ world, player, camera, scene, renderer, dom: townRoot });
//   毎こま：player.update(dt) の「後」に flight.update(dt)（飛んでいる間はカメラをこちらが書く）
//   着いた：flight.start().then(() => ui.openRoom('recruit'))   ← Promise が解けた所（雲を抜けた所）で中の場面を開く
//   戻る　：ui.closeRoom(); flight.back()                         ← 海辺に降りて主人公に戻る（解けたら歩ける）
//   閉じる：flight.reset()（街を閉じる時。すぐ元に戻す）
//   窓口　：__map3d.fly = flight.api  （{ state, start(), skip(), back() }）
//
// 流れ（動きを出してよい時、約 8.0 秒）：
//   morph 0–1.3   光る線が体を包む → 0.55 で「ぽん」（光・輪・紙吹雪）→ 主人公を隠し、飛行機がはずんで出る
//   takeoff 1.3–3.6  浜から海の方（takeoffDir）へ滑走（2.6 で浮く）→ カメラは少し引いて海と夕日を大きく
//   flight 3.6–6.9   光るネットワークの線に沿って、世界地図・地球（globe）の方へ（後ろに光の尾）
//   arrive 6.9–8.0   雲を抜ける → 白い幕が満ちた所で start() が解ける（中の場面を開く）→ 幕は 0.6 秒で消える
// 動きを減らす設定・claice-motion=off：変身も飛行もせず、start() はすぐ解ける（切り替え）。back() もすぐ。
// Space・クリック・「飛ばす」ボタン：skip()。すぐ（0 秒で）解ける。
//
// 座標と向き：three の (X, 高さ, -奥行き)、1 単位 ≒ 1m。yaw は「+Z を向いた物を Y 回りに yaw 回した向き」＝ (sin yaw, 0, cos yaw)。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { makePlaceholderPlane, normalizeGLB, setPlaneGlow, setPlaneOpacity, setPlaneSun } from './plane.js';
import { Wrap, Flash, Confetti, Trail, Sparks, RouteLine, Clouds, Veil } from './fx.js';

export const STATES = ['idle', 'morph', 'takeoff', 'flight', 'arrive', 'return'];

// 時刻の表（秒）
const T = { wrap: 0.0, pon: 0.55, morphEnd: 1.3, liftoff: 2.6, takeoffEnd: 3.6, flightEnd: 6.9, veilFull: 8.0 };
const R = { veilIn: 0.25, veilOut: 0.35, glideEnd: 2.3, rollEnd: 3.0, pon: 3.0, done: 3.45, blendEnd: 4.0 };

const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeIn = (x) => Math.pow(clamp01(x), 2);
const backOut = (x) => { x = clamp01(x); const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export function yawToDir(yaw, out = new THREE.Vector3()) {
  if (yaw && yaw.isVector3) return out.copy(yaw).setY(0).normalize();
  return out.set(Math.sin(yaw), 0, Math.cos(yaw));
}

// 端末の「動きを減らす」・claice-motion=off（共通の約束 §1 の 5）
export function motionAuto() {
  let off = false;
  try { off = localStorage.getItem('claice-motion') === 'off'; } catch { /* 保存できない */ }
  if (window.claiceMotion && window.claiceMotion.paused) off = true;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return !(reduced || off);
}

let _style = false;
function injectStyle() {
  if (_style) return;
  _style = true;
  const s = document.createElement('style');
  s.dataset.from = 'town3-fly';
  s.textContent = `
.town-fly-skip{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;
  font:600 14px/1 system-ui,sans-serif;letter-spacing:.04em;color:#3b2a20;background:rgba(251,243,230,.88);border:1px solid rgba(59,42,32,.35);
  border-radius:999px;padding:10px 18px;cursor:pointer;box-shadow:0 2px 10px rgba(60,40,30,.15)}
.town-fly-skip[hidden]{display:none}
.town-fly-skip:focus-visible{outline:3px solid #e0962e;outline-offset:2px}
[data-fly-anim] .town-labels,[data-fly-anim] .town-label,[data-fly-anim] .town-tag,[data-fly-anim] .town-help,[data-fly-anim] .town-pad{opacity:0!important;pointer-events:none!important;transition:opacity .2s}
`;
  document.head.appendChild(s);
}

export function createFlight({ world, player, camera, scene, renderer = null, dom = null, motion = motionAuto, planeUrl = 'town3/fly/plane3d.gltf', decoder = null, loadGLB = true, outline = true, routeLine = true, listen = true } = {}) {
  const sea = world?.seaside || {};
  const sun = world?.sun || null;
  const root = new THREE.Group();
  root.name = 'fly';
  scene.add(root);

  let plane = makePlaceholderPlane(sun);
  plane.visible = false;
  root.add(plane);
  const wrap = new Wrap(root);
  const flash = new Flash(root);
  const confetti = new Confetti(root);
  const trail = new Trail(root, { n: 80, width: 0.26, step: 0.3 });
  const trailL = new Trail(root, { n: 46, width: 0.07, step: 0.35 });
  const trailR = new Trail(root, { n: 46, width: 0.07, step: 0.35 });
  const sparks = new Sparks(root);
  const route = new RouteLine(root);
  const clouds = new Clouds(root);
  const canvas = renderer?.domElement || null;
  const veil = new Veil(canvas);
  const host = dom || canvas?.parentNode || null;

  let skipBtn = null;
  if (host && listen) {
    injectStyle();
    skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'town-fly-skip';
    skipBtn.textContent = '飛ばす（Space）';
    skipBtn.hidden = true;
    skipBtn.addEventListener('click', (e) => { e.stopPropagation(); skip(); });
    host.appendChild(skipBtn);
  }

  // ── 状態
  let state = 'idle';
  let t = 0; // 今の流れの時間（秒、update の dt で進む）
  let clock = 0;
  let resolveStart = null, startPromise = null;
  let resolveBack = null, backPromise = null;
  let resolved = false;
  let busy = false; // 歩いて海辺へ向かう間も含む
  let pendingPlane = null; // 飛んでいない時に差し替える GLB
  const camSave = { fov: camera.fov, near: camera.near, far: camera.far, proj: camera.projectionMatrix.clone(), saved: false };

  // 流れの幾何（start で決める）
  const S = new THREE.Vector3(); // 変身する所（主人公の足元）
  const D = new THREE.Vector3(0, 0, -1); // 滑走の向き
  const Rt = new THREE.Vector3(); // 右
  let groundY = 0;
  let taxiLen = 8;
  // 浜の長さ（滑走の向きに、歩ける所・同じ高さが続く所まで）。滑走はその中で、浮くのは浜の端
  function beachLen() {
    const q = new THREE.Vector3();
    for (let d = 0.5; d <= 12; d += 0.5) {
      q.copy(S).addScaledVector(D, d);
      const h = heightAt(q.x, q.z);
      const walk = typeof world?.isWalkable === 'function' ? world.isWalkable(q.x, q.z) : true;
      if (!walk || h < groundY - 0.12) return d;
    }
    return 12;
  }
  let curve = null; // 浮いてから終わりまで
  let curveLen = 1;
  let v0 = 2 * 8 / (T.liftoff - T.morphEnd);
  let camSide = 1;
  let ret = null; // 戻りの道
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const camFrom = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  let camInit = false;

  const heroObj = () => player?.hero || null;
  function heroWorldPos(out = new THREE.Vector3()) {
    const h = heroObj();
    if (h) { h.updateWorldMatrix(true, false); return h.getWorldPosition(out); }
    const p = typeof player?.heroPos === 'function' ? player.heroPos() : player?.heroPos;
    if (p) return out.set(p.x, p.y ?? 0, p.z);
    return out.copy(sea.shore || new THREE.Vector3());
  }
  const heightAt = (x, z) => (typeof world?.heightAt === 'function' ? world.heightAt(x, z) : 0);

  function setState(s) {
    state = s;
    if (host && host.dataset) host.dataset.fly = s;
    const animating = s === 'morph' || s === 'takeoff' || s === 'flight' || (s === 'arrive' && !resolved) || s === 'return';
    if (skipBtn) skipBtn.hidden = !animating || !motion();
    // 飛んでいる間は街の札を隠す（中の場面が開いている arrive の後は隠さない）
    if (host && host.toggleAttribute) host.toggleAttribute('data-fly-anim', animating && motion());
  }

  // ── 飛ぶ道を作る（世界の seaside から）
  function buildRoute() {
    heroWorldPos(S);
    groundY = S.y;
    yawToDir(sea.takeoffDir ?? Math.PI, D);
    if (D.lengthSq() < 1e-6) D.set(0, 0, -1);
    Rt.crossVectors(D, UP).normalize(); // D×上 ＝ 右
    taxiLen = THREE.MathUtils.clamp(beachLen(), 5, 10);
    v0 = 2 * taxiLen / (T.liftoff - T.morphEnd);
    const L = S.clone().addScaledVector(D, taxiLen);
    const G = sea.globe ? sea.globe.clone() : S.clone().addScaledVector(D, 300).add(new THREE.Vector3(0, 60, 0));
    // 地球の少し手前で終わる（雲に入る所）。遠すぎる時は 320m で打ち切る（その先は雲と幕）
    const toG = G.clone().sub(L);
    const dist = toG.length();
    const reach = Math.max(60, Math.min(320, dist - Math.max(14, dist * 0.1)));
    const E = L.clone().addScaledVector(toG.normalize(), reach);
    const pts = [];
    const wr = worldRoute();
    let linePts = null;
    if (wr) {
      // 街の光る線（海辺から世界地図へ上る線）の 2.2m 上を飛ぶ。線そのものは、飛行機の前に向かって明るく光らせる
      const along = (p) => p.clone().sub(S).dot(D);
      const sel = wr.filter((p) => along(p) > taxiLen + 9 && p.distanceTo(L) < 340 && p.distanceTo(G) > 45);
      const step = Math.max(1, Math.round(sel.length / 14));
      const thin = sel.filter((_, i) => i % step === 0);
      if (thin.length >= 3) {
        pts.push(L.clone(), L.clone().addScaledVector(D, 8).setY(groundY + 1.2));
        for (const p of thin) pts.push(p.clone().setY(Math.max(p.y + 2.2, groundY + 2.4)));
        linePts = [S.clone().setY(groundY + 0.12), ...wr.filter((p) => along(p) > 0.5 && p.distanceTo(L) < 360 && p.distanceTo(G) > 30).map((p) => p.clone().setY(p.y + 0.08))];
      }
    }
    if (!pts.length) {
      const Hd = E.clone().sub(L).setY(0);
      const side = new THREE.Vector3().crossVectors(Hd.clone().normalize(), UP).normalize();
      const w = Math.min(16, reach * 0.07);
      const h = (u) => groundY + (E.y - groundY) * Math.pow(u, 1.6);
      pts.push(L.clone());
      pts.push(L.clone().addScaledVector(D, 16).setY(groundY + 2.6));
      for (const [u, s] of [[0.3, 1], [0.55, -0.7], [0.8, 0.35]]) {
        const p = L.clone().addScaledVector(Hd, u).addScaledVector(side, w * s);
        p.y = Math.max(groundY + 4 + u * 10, h(u));
        pts.push(p);
      }
      pts.push(E);
    }
    curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    curveLen = curve.getLength();
    if (routeLine) {
      // 線は浜（主人公の足元）から始まる。街の線があればその上に重ね、無ければ飛ぶ道の 1.4m 下を通る
      const lp = linePts && linePts.length >= 3 ? linePts : [S.clone().setY(groundY + 0.15), ...curve.getSpacedPoints(60).map((p, i) => p.clone().setY(p.y - (i === 0 ? 0.5 : 1.4)))];
      route.build(new THREE.CatmullRomCurve3(lp, false, 'centripetal'));
    }
    clouds.place(curve, 0.72, 1.0);
    // カメラは太陽と反対の側に置く（飛行機の向こうに夕日が見える）
    const sd = sun?.dir ? sun.dir.clone().setY(0) : new THREE.Vector3(-0.5, 0, -1);
    camSide = sd.dot(Rt) > 0 ? -1 : 1;
  }

  // 街の「海辺から世界地図へ上る光る線」の点（world.seaside.route があればそれ。無ければ A の線の帯 'net_to_globe' の真ん中）
  function worldRoute() {
    if (Array.isArray(sea.route) && sea.route.length >= 2) return sea.route.map((p) => new THREE.Vector3(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]));
    const m = world?.root?.getObjectByName?.('net_to_globe');
    const pa = m?.geometry?.attributes?.position;
    if (!pa || pa.count < 8 || pa.count % 2) return null;
    m.updateWorldMatrix(true, false);
    const out = [];
    for (let i = 0; i < pa.count; i += 2) {
      out.push(new THREE.Vector3((pa.getX(i) + pa.getX(i + 1)) / 2, (pa.getY(i) + pa.getY(i + 1)) / 2, (pa.getZ(i) + pa.getZ(i + 1)) / 2).applyMatrix4(m.matrixWorld));
    }
    return out;
  }

  // 空の道の上の距離（等加速：滑走の終わりの速さから始めて、終わりにちょうど着く）
  const airT = T.veilFull - T.liftoff;
  function airDist(tau) {
    const a = 2 * (curveLen - v0 * airT) / (airT * airT);
    let d = v0 * tau + 0.5 * a * tau * tau;
    if (v0 + a * airT < 4) d = curveLen * ease(tau / airT); // 道が短すぎる時
    return Math.min(curveLen, Math.max(0, d));
  }

  // 飛行機の姿勢（行く向き F と、横の傾き bank）
  const _f = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qb = new THREE.Quaternion();
  function orient(obj, pos, fwd, bank = 0, pitchAdd = 0) {
    obj.position.copy(pos);
    _f.copy(fwd).normalize();
    if (pitchAdd) { const ax = new THREE.Vector3().crossVectors(_f, UP).normalize(); _f.applyAxisAngle(ax, pitchAdd); }
    // +Z を _f に向ける
    _m.lookAt(new THREE.Vector3(), _f, UP);
    _q.setFromRotationMatrix(_m);
    // lookAt はカメラ流（-Z が前）なので Y 回りに 180°
    _q.multiply(_qb.setFromAxisAngle(UP, Math.PI));
    if (bank) _q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bank));
    obj.quaternion.copy(_q);
  }

  // 流れの時刻 t での飛行機の位置・前・傾き
  const P = new THREE.Vector3(), F = new THREE.Vector3();
  let bank = 0, pitch = 0, bankS = 0, retCamInit = false;
  function planeAt(tt) {
    bank = 0; pitch = 0;
    if (tt < T.liftoff) {
      const k = clamp01((tt - T.morphEnd) / (T.liftoff - T.morphEnd));
      P.copy(S).addScaledVector(D, taxiLen * k * k);
      P.y = groundY;
      F.copy(D);
      // 浮く直前に鼻を少し上げる
      pitch = ease((tt - (T.liftoff - 0.35)) / 0.35) * 0.1;
      return;
    }
    const d = airDist(tt - T.liftoff);
    const u = d / curveLen;
    curve.getPointAt(u, P);
    curve.getTangentAt(u, F);
    // 曲がり具合で傾ける
    const u2 = Math.min(1, u + 0.02);
    const F2 = curve.getTangentAt(u2);
    const turn = new THREE.Vector3().crossVectors(F, F2).y;
    bank = THREE.MathUtils.clamp(-turn * 10, -0.4, 0.4);
  }

  // ── カメラ
  function captureCam() {
    camFrom.pos.copy(camera.position);
    camFrom.quat.copy(camera.quaternion);
    camPos.copy(camera.position);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    camLook.copy(camera.position).addScaledVector(fwd, 10);
    camInit = true;
    offInit = false;
    if (!camSave.saved) {
      camSave.fov = camera.fov; camSave.near = camera.near; camSave.far = camera.far;
      camSave.proj.copy(camera.projectionMatrix);
      camSave.saved = true;
    }
  }
  function restoreCam() {
    if (!camSave.saved) return;
    camera.fov = camSave.fov; camera.near = camSave.near; camera.far = camSave.far;
    camera.updateProjectionMatrix(); // 飛ぶ間に画面の大きさが変わっても合うように、保存した行列ではなく作り直す
    camSave.saved = false;
  }
  function setFov(f) {
    if (!camera.isPerspectiveCamera) return;
    if (camera.aspect < 1) f = Math.min(78, f * (1 + (1 - camera.aspect) * 0.45)); // 縦長は横が狭いので広げる
    if (Math.abs(camera.fov - f) > 0.01 || camera.far < 1500) {
      camera.fov = f;
      camera.far = Math.max(camera.far, 2500);
      camera.updateProjectionMatrix();
    }
  }
  const want = new THREE.Vector3(), wantLook = new THREE.Vector3();
  // カメラは「追う物（anchor）からのずれ」をなめらかにする（速く飛んでも置いていかれない）
  const anchor = new THREE.Vector3(), camOff = new THREE.Vector3(), lookOff = new THREE.Vector3();
  let offInit = false;
  function driveCam(dt, k = 4, at = P) {
    const a = 1 - Math.exp(-dt * k);
    if (!offInit) { camOff.copy(camPos).sub(at); lookOff.copy(camLook).sub(at); offInit = true; }
    anchor.copy(at);
    camOff.lerp(want.clone().sub(at), a);
    lookOff.lerp(wantLook.clone().sub(at), a);
    camPos.copy(at).add(camOff);
    camLook.copy(at).add(lookOff);
    // カメラが地面・海の下に入らない
    const floor = Math.max(heightAt(camPos.x, camPos.z), groundY - 2) + 0.6;
    if (camPos.y < floor) camPos.y = floor;
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);
  }
  // 斜め後ろから追う：back 後ろの距離・side 横・up 上・ahead 前を見る
  // 縦長の画面（スマホ）では横のずれを小さく、少し後ろへ（飛行機が画面の端で切れないように）
  const portrait = () => (camera.aspect < 1 ? camera.aspect : 1);
  function chase(dist, side, up, ahead) {
    const a = portrait();
    side *= a < 1 ? a * 0.5 : 1;
    dist *= a < 1 ? 1.2 : 1;
    const fl = F.clone().setY(F.y * 0.4).normalize();
    const r = new THREE.Vector3().crossVectors(fl, UP).normalize();
    want.copy(P).addScaledVector(fl, -dist).addScaledVector(r, side * camSide).addScaledVector(UP, up);
    wantLook.copy(P).addScaledVector(fl, ahead).addScaledVector(UP, 0.8);
  }

  let heroHidden = false, heroWasVisible = true;
  // 戻す時は、飛ぶ前の見え方に（一人称で隠していたなら隠したまま）
  function showHero(v) { heroHidden = !v; const h = heroObj(); if (h) h.visible = v ? heroWasVisible : false; }
  const arriveP = new THREE.Vector3();
  // 主人公の部品がカメラを書いた後に、こちらの姿勢で上書きする
  function holdCam() {
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);
  }
  function heroSquash(sx, sy) {
    const h = heroObj();
    if (!h) return;
    if (!h.userData.flyScale) h.userData.flyScale = h.scale.clone();
    const b = h.userData.flyScale;
    h.scale.set(b.x * sx, b.y * sy, b.z * sx);
  }
  function heroUnsquash() { const h = heroObj(); if (h?.userData.flyScale) { h.scale.copy(h.userData.flyScale); delete h.userData.flyScale; } }

  function hideFx() {
    wrap.set(S, 0, 0, 0, 0);
    flash.set(S, -1, camera);
    confetti.set(S, -1);
    trail.reset(); trailL.reset(); trailR.reset();
    sparks.clear();
    route.set(0, 0, 0, 0);
    clouds.set(0);
  }

  // ── 入力（飛んでいる間だけ）
  const onKey = (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (!isAnimating()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    skip();
  };
  const onPointer = (e) => {
    if (!isAnimating()) return;
    if (skipBtn && e.target === skipBtn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    skip();
  };
  if (listen) {
    window.addEventListener('keydown', onKey, true);
    canvas?.addEventListener('pointerdown', onPointer, true);
  }
  function isAnimating() {
    return state === 'morph' || state === 'takeoff' || state === 'flight' || (state === 'arrive' && !resolved) || state === 'return';
  }

  // ── 公開
  async function start() {
    if (startPromise && state !== 'idle') return startPromise;
    if (busy && startPromise) return startPromise;
    busy = true;
    resolved = false;
    startPromise = new Promise((res) => { resolveStart = res; });
    if (!motion()) {
      // 動きを減らす：変身も飛行もせずに、すぐ中の場面へ
      setState('arrive');
      finishStart();
      return startPromise;
    }
    // 海辺から遠い時（窓口から呼ばれた時など）は、先に海辺まで歩く
    const hp = heroWorldPos();
    if (sea.shore && hp.distanceTo(sea.shore) > 8 && typeof player?.walkTo === 'function') {
      try {
        await Promise.race([Promise.resolve(player.walkTo('recruit')), new Promise((r) => setTimeout(r, 20000))]);
      } catch { /* 歩けなくても続ける */ }
      if (resolved) return startPromise; // 歩く間に skip された
    }
    player?.setEnabled?.(false);
    if (typeof player?.stop === 'function') { try { player.stop(); } catch { /* */ } }
    heroWasVisible = heroObj() ? heroObj().visible : true;
    buildRoute();
    captureCam();
    plane.visible = false;
    setPlaneGlow(plane, 0);
    t = 0;
    setState('morph');
    return startPromise;
  }

  function finishStart() {
    resolved = true;
    setState('arrive');
    const r = resolveStart;
    resolveStart = null;
    if (r) r();
  }

  // 雲の先（中の場面の後ろ）の静かな絵：地球の方を見て、飛行機がゆっくり進む
  function arrivePose() {
    if (!curve) return;
    planeAt(T.veilFull);
    orient(plane, P, F, 0);
    arriveP.copy(P);
    want.copy(P).addScaledVector(F, -12).addScaledVector(UP, 3);
    wantLook.copy(sea.globe || P.clone().addScaledVector(F, 30));
    camPos.copy(want); camLook.copy(wantLook);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);
  }

  function skip() {
    if (state === 'return') { finishBack(); return; }
    if (state === 'idle' && !busy) return;
    if (resolved) return;
    if (state === 'idle' && busy) {
      // まだ歩いている：歩くのをやめて、すぐ中の場面へ
      try { player?.stop?.(); } catch { /* */ }
      player?.setEnabled?.(false);
      buildRoute();
      captureCam();
    }
    // 幕をすぐ満たし、中の場面を開く（幕は時間で消える）
    hideFx();
    showHero(false);
    heroUnsquash();
    plane.visible = !!curve;
    if (curve) { setFov(52); arrivePose(); }
    t = T.veilFull;
    if (motion()) { veil.set(1); finishStart(); veil.fadeOut(600); } else finishStart();
  }

  function back() {
    if (state === 'idle' && !busy) return Promise.resolve();
    if (state === 'return') return backPromise;
    const bp = (backPromise = new Promise((res) => { resolveBack = res; }));
    if (!motion() || !curve || !camSave.saved) { finishBack(); return bp; }
    // 戻りの道：海の上の高い所から浜へ降り、主人公の所まで転がる
    const Q = S.clone().addScaledVector(D, 46).addScaledVector(Rt, 6 * camSide); Q.y = groundY + 11;
    const TD = S.clone().addScaledVector(D, Math.min(4, beachLen())); TD.y = groundY;
    const M = Q.clone().lerp(TD, 0.55); M.y = groundY + 3.2;
    ret = { curve: new THREE.CatmullRomCurve3([Q, M, TD], false, 'centripetal'), TD };
    ret.len = ret.curve.getLength();
    hideFx();
    t = 0;
    offInit = false;
    retCamInit = false;
    veil.set(veil.v > 0.5 ? veil.v : 0);
    setState('return');
    return bp;
  }

  function finishBack() {
    hideFx();
    plane.visible = false;
    showHero(true);
    heroUnsquash();
    veil.fadeOut(250);
    restoreCam();
    player?.setEnabled?.(true);
    busy = false;
    resolved = false;
    startPromise = null;
    curve = null;
    setState('idle');
    if (pendingPlane) swapPlane(pendingPlane);
    const r = resolveBack;
    resolveBack = null;
    backPromise = null;
    if (r) r();
  }

  // すぐ元に戻す（街を閉じる時）
  function reset() {
    const rs = resolveStart;
    if (state !== 'idle' || busy) finishBack();
    if (rs) { resolveStart = null; rs(); }
  }

  // ── 毎こま
  const tail = new THREE.Vector3(), wl = new THREE.Vector3(), wr = new THREE.Vector3();
  function update(dt) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    clock += dt;
    veil.tick(dt);
    if (state === 'idle') return;
    // 主人公の部品が毎こま主人公を見せ直しても、変身の後は隠したまま
    if (heroHidden) { const h = heroObj(); if (h && h.visible) h.visible = false; }
    if (state === 'arrive' && resolved) {
      // 中の場面の後ろ：地球の方を見たまま、飛行機が少し浮き沈みするだけ（動きを減らす時は止まったまま）
      if (curve && camSave.saved) {
        if (motion() && plane.visible) {
          plane.position.copy(arriveP).addScaledVector(UP, Math.sin(clock * 1.3) * 0.4);
          sparks.update(dt);
        }
        holdCam();
      }
      return;
    }
    t += dt;
    if (state === 'return') { updateReturn(dt); return; }

    const sNow = state;
    if (t < T.morphEnd && sNow !== 'morph') setState('morph');
    else if (t >= T.morphEnd && t < T.takeoffEnd && sNow !== 'takeoff') setState('takeoff');
    else if (t >= T.takeoffEnd && t < T.flightEnd && sNow !== 'flight') setState('flight');
    else if (t >= T.flightEnd && sNow !== 'arrive') setState('arrive');

    // ── 変身
    const kp = t - T.pon;
    wrap.set(S, (t - T.wrap) / 0.5, ease(kp / 0.25), t < T.pon ? 1 : Math.max(0, 1 - kp / 0.3), clock * 2.5);
    if (t < T.pon) {
      // ためる（少し縮んで光る）
      const a = ease((t - 0.25) / 0.3);
      heroSquash(1 + a * 0.08, 1 - a * 0.12);
    } else if (heroObj()?.visible) {
      showHero(false);
      heroUnsquash();
    }
    flash.set(S, kp, camera);
    confetti.set(S, kp);
    if (kp >= 0) {
      plane.visible = true;
      const s = Math.max(0.001, backOut(kp / 0.45));
      plane.scale.setScalar(s);
      setPlaneGlow(plane, Math.max(0, 0.6 - kp * 1.2));
    }
    // ── 位置
    planeAt(t);
    const hop = kp >= 0 && kp < 0.5 ? Math.sin((kp / 0.5) * Math.PI) * 0.35 : 0;
    const Pp = P.clone();
    Pp.y += hop;
    bankS += (bank - bankS) * (1 - Math.exp(-dt * 3));
    orient(plane, Pp, F, bankS, -pitch);
    // 車輪：浮いたら畳む
    const gear = plane.userData.gear;
    if (gear) gear.scale.setScalar(1 - ease((t - T.liftoff - 0.2) / 0.5) * 0.999);

    // ── 尾・粒・線
    if (t > T.liftoff - 0.25) {
      const op = ease((t - T.liftoff + 0.25) / 0.6) * (1 - ease((t - T.flightEnd - 0.4) / 0.7));
      plane.localToWorld(tail.set(0, 0.95, -1.9));
      trail.push(tail, camera, clock, op);
      plane.localToWorld(wl.set(1.95, 0.6, -0.3));
      plane.localToWorld(wr.set(-1.95, 0.6, -0.3));
      trailL.push(wl, camera, clock, op * 0.7);
      trailR.push(wr, camera, clock, op * 0.7);
      if (op > 0.2) sparks.emit(tail, 1);
    }
    sparks.update(dt);
    if (routeLine) {
      const u = t < T.liftoff ? 0 : airDist(t - T.liftoff) / curveLen;
      const head = clamp01(ease((t - T.morphEnd) / 0.8) * 0.12 + u * 0.92 + 0.08);
      const op = ease((t - T.morphEnd + 0.2) / 0.6) * (1 - ease((t - T.flightEnd) / 1.0));
      route.set(head, Math.max(0, u - 0.5), clock, op);
    }
    clouds.set(ease((t - (T.flightEnd - 0.6)) / 0.6) * 0.95);

    // ── カメラ
    if (t < T.morphEnd) {
      // 主人公の斜め後ろ（陸の側）から、海と夕日を背に
      setFov(46 + ease(t / 1.0) * 4);
      const tp = S.clone();
      const pa = portrait();
      want.copy(tp).addScaledVector(D, -5.2 * (pa < 1 ? 1.25 : 1)).addScaledVector(Rt, 2.8 * camSide * (pa < 1 ? pa * 0.5 : 1)).addScaledVector(UP, 2.3);
      wantLook.copy(tp).addScaledVector(D, 2.5).addScaledVector(UP, 1.0);
      driveCam(dt, 3.2, S);
    } else if (t < T.takeoffEnd) {
      // 滑走は近く、浮いたら引いて海と夕日を大きく
      const k = ease((t - T.liftoff + 0.3) / 1.4);
      setFov(50 + k * 8);
      chase(6.5 + k * 7, 2.6 + k * 4.5, 2.0 + k * 3.2, 5 + k * 10);
      driveCam(dt, 3.5);
    } else {
      // 斜め後ろから追う。終わりは雲に飛び込むので近づく
      const k = ease((t - T.flightEnd + 0.5) / 1.2);
      setFov(58 - k * 6);
      chase(11 - k * 5, 5.2 - k * 3.4, 4.0 - k * 2.4, 14 - k * 5);
      driveCam(dt, 4 + k * 2);
    }

    // ── 幕と、中の場面を開く合図
    const vv = ease((t - (T.flightEnd + 0.4)) / (T.veilFull - T.flightEnd - 0.4));
    veil.set(vv);
    if (t >= T.veilFull && !resolved) {
      hideFx();
      arrivePose();
      finishStart();
      veil.fadeOut(600);
    }
  }

  function updateReturn(dt) {
    // 幕で隠して海の上へ移し → 幕を開け → 浜へ降りて転がる → ぽんで主人公
    if (t < R.veilIn) { veil.set(Math.max(veil.v, ease(t / R.veilIn))); holdCam(); return; }
    const td = t - R.veilIn;
    if (!plane.visible && t < R.pon) { plane.visible = true; plane.scale.setScalar(1); setPlaneGlow(plane, 0); setPlaneOpacity(plane, 1); retCamInit = false; }
    veil.set(1 - ease(td / R.veilOut));
    let bnk = 0;
    if (t < R.glideEnd) {
      const u = ease((t - R.veilIn) / (R.glideEnd - R.veilIn) * 0.85 + 0.15 * ((t - R.veilIn) / (R.glideEnd - R.veilIn)));
      ret.curve.getPointAt(clamp01(u), P);
      ret.curve.getTangentAt(clamp01(u), F);
      bnk = Math.sin(u * Math.PI) * 0.18 * camSide;
    } else {
      const k = clamp01((t - R.glideEnd) / (R.rollEnd - R.glideEnd));
      const s = 1 - Math.pow(1 - k, 2);
      P.copy(ret.TD).lerp(S, s);
      P.y = groundY;
      F.copy(D).negate();
    }
    const gear = plane.userData.gear;
    if (gear) gear.scale.setScalar(0.001 + ease((t - R.veilIn - 0.6) / 0.6) * 0.999);
    // 地面に近い所では高さを下げる（降りる）
    orient(plane, P, F, bnk, t < R.glideEnd ? -0.04 : 0);
    // 光の尾（降りる間）
    if (t < R.glideEnd) {
      plane.localToWorld(tail.set(0, 0.95, -1.9));
      trail.push(tail, camera, clock, 0.8 * (1 - ease((t - R.glideEnd + 0.5) / 0.5)));
    } else trail.push(tail, camera, clock, 0);
    sparks.update(dt);
    // ぽん：飛行機 → 主人公
    const kp = t - R.pon;
    if (kp >= 0) {
      flash.set(S, kp, camera);
      confetti.set(S, kp);
      if (kp < 0.2) { plane.scale.setScalar(Math.max(0.001, 1 - ease(kp / 0.2))); setPlaneGlow(plane, kp * 3); }
      else { plane.visible = false; showHero(true); }
    }
    // カメラ：飛行機を斜め後ろから。最後は主人公のカメラへ混ぜる
    if (t < R.done) {
      setFov(50);
      const fl = F.clone().setY(0).normalize();
      const r = new THREE.Vector3().crossVectors(fl, UP).normalize();
      const pa = portrait();
      want.copy(P).addScaledVector(fl, -8 * (pa < 1 ? 1.2 : 1)).addScaledVector(r, 3 * camSide * (pa < 1 ? pa * 0.5 : 1)).addScaledVector(UP, 3);
      wantLook.copy(P).addScaledVector(fl, 4).addScaledVector(UP, 0.8);
      if (!retCamInit) { camPos.copy(want); camLook.copy(wantLook); offInit = false; retCamInit = true; }
      driveCam(dt, 3.5);
      camFrom.pos.copy(camera.position);
      camFrom.quat.copy(camera.quaternion);
    } else {
      // 主人公を歩けるように戻し、主人公のカメラ（player.update が書いた所）へ 0.55 秒で混ぜる
      if (camSave.saved) {
        restoreCam();
        showHero(true);
        player?.setEnabled?.(true);
      }
      const k = ease((t - R.done) / (R.blendEnd - R.done));
      camera.position.lerpVectors(camFrom.pos, camera.position, k);
      camera.quaternion.slerpQuaternions(camFrom.quat, camera.quaternion, k);
      camera.updateMatrixWorld(true);
      if (t >= R.blendEnd) { finishBack(); }
    }
  }

  // ── 3D の飛行機（親が作った GLB）を裏で読んで差し替える
  function swapPlane(np) {
    if (state !== 'idle') { pendingPlane = np; return; }
    pendingPlane = null;
    root.remove(plane);
    plane = np;
    plane.visible = false;
    root.add(plane);
  }
  let glbInfo = { requested: false, ok: false, bytes: 0, error: null };
  async function loadPlane(url = planeUrl) {
    glbInfo.requested = true;
    try {
      const [{ GLTFLoader }, dec] = await Promise.all([
        import('../../vendor/three@0.185.1/addons/loaders/GLTFLoader.js'),
        decoder ? Promise.resolve({ MeshoptDecoder: decoder }) : import('../../vendor/three@0.185.1/addons/libs/meshopt_decoder.module.js'),
      ]);
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(dec.MeshoptDecoder);
      const gltf = await loader.loadAsync(url);
      const np = normalizeGLB(gltf.scene, { len: 3.7, sun, noseAxis: GLB_NOSE, outline, squash: GLB_SQUASH });
      glbInfo.ok = true;
      swapPlane(np);
      return true;
    } catch (e) {
      glbInfo.error = String(e?.message || e);
      return false;
    }
  }
  if (loadGLB) setTimeout(() => loadPlane(), 1200);

  if (sun) setPlaneSun(plane, sun);
  setState('idle');

  function dispose() {
    reset();
    window.removeEventListener('keydown', onKey, true);
    canvas?.removeEventListener('pointerdown', onPointer, true);
    skipBtn?.remove();
    veil.dispose();
    scene.remove(root);
  }

  const api = {
    get state() { return state; },
    start: () => start(),
    skip: () => skip(),
    back: () => back(),
    get t() { return t; },
    get planeKind() { return plane.userData.kind; },
    get glb() { return { ...glbInfo }; },
  };

  return {
    start, back, skip, update, reset, dispose, loadPlane, api, root,
    get state() { return state; },
    get plane() { return plane; },
    get busy() { return busy; },
    get route() { return curve; },
    timeline: { ...T, ret: { ...R } },
  };
}

// 親の GLB（長さ 1・X が長い）：鼻の向きと、ずんぐりに寄せる量（見て決める）
const GLB_NOSE = '-z'; // 親の GLB：胴は元の Z（鼻は -Z）、X は翼の幅
const GLB_SQUASH = 1;
