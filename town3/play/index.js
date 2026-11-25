// 区間3・担当B「歩く・カメラ・主人公」：createPlayer({ world, camera, dom, opts }) → Player。2026-11-24。
// 約束 §2 のインタフェース。組み立て（A の app.js）から呼ぶ。
//   world  : createWorld の World（colliders・heightAt・isWalkable・navPath・dests・spawn）
//   camera : THREE.PerspectiveCamera（三人称・一人称の間はこの部品が動かす。setEnabled(false)／setCameraActive(false) の間は触らない）
//   dom    : { root: #town の要素, canvas: 描く canvas }（キー・ドラッグ・ホイール・タップ・スマホのボタン）
//   opts   : { scene, still(), onEnter(id), onArrive(id), walkSpeed, runMul, view, cam:{yaw,pitch,dist} … }
// 向き yaw は Object3D.rotation.y と同じ（前＝(sin yaw, 0, cos yaw)。yaw=π で奥＝−Z を向く）。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';
import { Body } from './body.js';
import { CamRig } from './cam.js';
import { Input } from './input.js';
import { HeroView } from './hero.js';
import { HERO3D } from './hero/config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const xzOf = (p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : { x: p.x, z: p.z });

export function createPlayer({ world, camera, dom = {}, opts = {} }) {
  const O = {
    walkSpeed: 3.6, // m/s（区間2の「今のまま」：広場からデータセンターまで 9 秒ほど）
    runMul: 1.8, // 走る（2回押し・Shift）
    accel: 9, decel: 11, airControl: 0.35, turnK: 11,
    pathRun: true, // 押した所へ歩く時、遠い所（14m より先）は走る
    radius: 0.35, height: 1.7,
    ...opts,
  };
  const qs = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();

  // ── 動きを減らす設定・claice-motion=off ──
  const mqR = matchMedia('(prefers-reduced-motion: reduce)');
  let stillCache = false, stillT = -1;
  const isStill = (now) => {
    if (typeof O.still === 'function') return !!O.still();
    if (typeof O.still === 'boolean') return O.still;
    if (now - stillT > 400) {
      stillT = now;
      let off = false;
      try { off = localStorage.getItem('claice-motion') === 'off'; } catch { /* */ }
      if (window.claiceMotion && window.claiceMotion.paused) off = true;
      stillCache = mqR.matches || off;
    }
    return stillCache;
  };

  const body = new Body(world, { radius: O.radius, height: O.height });
  const cam = new CamRig(THREE, camera, world, O.cam || {});
  const hero = new HeroView(THREE);
  const root = new THREE.Group(); root.name = 'player';
  root.add(hero.object, hero.shadow);
  // 押した所の目印（地面の輪）
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  marker.rotation.x = -Math.PI / 2; marker.visible = false; marker.renderOrder = 3; marker.name = 'walk-marker';
  root.add(marker);
  if (O.scene) O.scene.add(root);

  // ── 始めの位置 ──
  const sp = world.spawn || { pos: new THREE.Vector3(0, 0, 0), yaw: Math.PI };
  body.place(sp.pos.x, sp.pos.z);
  let yaw = sp.yaw ?? Math.PI;
  cam.yaw = wrap(yaw - Math.PI); // 主人公の後ろから（spawn が奥を向いていれば、元の絵と同じ向き）
  let visY = body.pos.y;

  // ── 状態 ──
  let enabled = false, camActive = true;
  let control = 'idle'; // 'idle' | 'free' | 'path'
  let state = 'idle'; // 'idle' | 'walking' | 'arrived'
  let arrivedId = null;
  let path = null; // {pts, i, id, goal, replans, chkT, chkP}
  const vel = { x: 0, z: 0 };
  let running = false, airT = 0, wasGrounded = true;
  const arriveCbs = new Set(), departCbs = new Set();
  if (O.onArrive) arriveCbs.add(O.onArrive);
  let stopT = 0; // 止まってからの時間（自由に歩いて着く）
  let lastNow = 0;
  const dests = () => world.dests || [];

  const arrive = (id) => {
    arrivedId = id; state = 'arrived'; control = 'idle'; path = null;
    marker.visible = false;
    for (const cb of arriveCbs) { try { cb(id); } catch (e) { console.warn(e); } }
  };
  const depart = () => {
    if (!arrivedId) return;
    const id = arrivedId; arrivedId = null;
    for (const cb of departCbs) { try { cb(id); } catch (e) { console.warn(e); } }
  };

  // ── 入力 ──
  const input = new Input(dom.root, dom.canvas, {
    onJump: () => { if (body.jump()) { airT = 0; } },
    onView: () => setView(cam.view === 'first' ? 'third' : 'first'),
    onEnter: () => { const id = arrivedId || destNear(body.pos, 1); if (id) O.onEnter?.(id); },
    onInput: () => {},
    onRotate: (dx, dy) => cam.rotate(dx, dy),
    onZoom: (k) => { if (cam.view === 'third') cam.zoom(k); },
    onTap: (x, y) => tapWalk(x, y),
  });

  function destNear(p, k = 1) {
    let best = null, bd = 1e9;
    for (const d of dests()) {
      const dd = Math.hypot(d.pos.x - p.x, d.pos.z - p.z);
      if (dd < (d.radius ?? 2) * k && dd < bd) { bd = dd; best = d.id; }
    }
    return best;
  }

  function setView(v) {
    v = v === 'first' ? 'first' : 'third';
    cam.setView(v, isStill(performance.now()));
    input.setView(v);
    dom.root?.classList.toggle('is-first', v === 'first');
  }
  if ((O.view || qs.get('view')) === 'first') setView('first');

  // ── 押した所へ歩く ──
  function walkTo(target) {
    let id = null, goal;
    if (typeof target === 'string') {
      const d = dests().find((k) => k.id === target);
      if (!d) return false;
      id = d.id; goal = { x: d.pos.x, z: d.pos.z };
    } else goal = xzOf(target);
    if (!id) id = null;
    depart();
    if (isStill(performance.now())) { // 動きを減らす：区間1・2どおり瞬間に
      body.place(goal.x, goal.z);
      vel.x = vel.z = 0;
      if (id) { const d = dests().find((k) => k.id === id); if (d && d.face !== undefined) yaw = d.face; }
      cam.update(0, body.pos, true, true, true);
      if (id) arrive(id); else { control = 'idle'; state = 'idle'; const nd = destNear(body.pos); if (nd) arrive(nd); }
      return true;
    }
    const pts = world.navPath ? world.navPath([body.pos.x, body.pos.z], [goal.x, goal.z]) : [[goal.x, goal.z]];
    if (!pts || !pts.length) return false;
    const list = pts.map((q) => xzOf(q)).filter((q, i) => i > 0 || Math.hypot(q.x - body.pos.x, q.z - body.pos.z) > 0.3);
    if (!list.length) list.push(goal);
    path = { pts: list, i: 0, id, goal, replans: 0, chkT: 0, chkP: { x: body.pos.x, z: body.pos.z }, start: { x: body.pos.x, z: body.pos.z } };
    control = 'path'; state = 'walking';
    marker.position.set(goal.x, (world.heightAt ? world.heightAt(goal.x, goal.z) : 0) + 0.04, goal.z);
    marker.visible = true; marker.material.opacity = 0.9;
    return true;
  }

  function stop() {
    path = null; marker.visible = false;
    if (control === 'path') control = 'idle';
    if (state === 'walking') state = 'idle';
  }

  // 画面の点 → 地面（または箱）に当たる所 → そこへ歩く
  const ray = new THREE.Raycaster();
  function pick(clientX, clientY) {
    const c = dom.canvas;
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let best = 1e9, hitBox = null;
    for (const b of body.boxes) {
      let t0 = 0, t1 = best, ok = true;
      for (const [oo, dd, lo, hi] of [[o.x, d.x, b[0], b[3]], [o.y, d.y, b[1], b[4]], [o.z, d.z, b[2], b[5]]]) {
        if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) { ok = false; break; } continue; }
        let ta = (lo - oo) / dd, tb = (hi - oo) / dd;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) { best = t0; hitBox = b; }
    }
    // 地面：線をたどって地面より下になる所
    const H = world.heightAt || (() => 0);
    let prev = 0, tG = null;
    for (let t = 0.5; t < Math.min(best, 600); t += Math.max(0.25, t * 0.02)) {
      if (o.y + d.y * t < H(o.x + d.x * t, o.z + d.z * t)) {
        let a = prev, b2 = t;
        for (let k = 0; k < 18; k++) { const m = (a + b2) / 2; if (o.y + d.y * m < H(o.x + d.x * m, o.z + d.z * m)) b2 = m; else a = m; }
        tG = b2; break;
      }
      prev = t;
    }
    if (tG !== null && tG < best) return { x: o.x + d.x * tG, z: o.z + d.z * tG, box: null };
    if (hitBox) return { x: o.x + d.x * best, z: o.z + d.z * best, box: hitBox, dir: [d.x, d.z] };
    return null;
  }

  function tapWalk(cx, cy) {
    const h = pick(cx, cy);
    if (!h) return false;
    let { x, z } = h;
    // 今いる行き先（その輪の中に立っている）へは吸い寄せない。吸い寄せると、行き先の近くの地面を押しても動けず、そこから出られない（海辺で起きた。2026-11-25）
    const here = destNear(body.pos, 1);
    if (h.box) {
      const b = h.box;
      const tall = b[4] - (world.heightAt ? world.heightAt(x, z) : 0) > 3;
      // 建物を押した：近くの行き先があればそこへ
      if (tall) {
        let best = null, bd = 16;
        for (const d of dests()) { const dd = Math.hypot(d.pos.x - x, d.pos.z - z); if (dd < bd) { bd = dd; best = d.id; } }
        if (best && best !== here) return walkTo(best);
      }
      // 箱の手前（カメラの側）へ出す
      const L = Math.hypot(h.dir[0], h.dir[1]) || 1;
      for (let k = 0; k < 40 && x > b[0] - 0.5 && x < b[3] + 0.5 && z > b[2] - 0.5 && z < b[5] + 0.5; k++) { x -= (h.dir[0] / L) * 0.4; z -= (h.dir[1] / L) * 0.4; }
    }
    const nd = destNear({ x, z }, 1.6);
    return nd && nd !== here ? walkTo(nd) : walkTo([x, z]);
  }

  // ── 1コマ ──
  function update(dtIn) {
    const now = performance.now();
    lastNow = now;
    const dt = clamp(dtIn || 0, 0, 0.25);
    const still = isStill(now);
    if (!enabled) {
      hero.update(dt, { speed: 0, grounded: true, still, airT: 0 });
      return;
    }
    const inp = input.state();
    // キーを押したら、押した所へ歩くのは止まる
    if (inp.any) {
      if (control === 'path') stop();
      control = 'free';
      if (state === 'arrived') { state = 'walking'; depart(); }
      state = 'walking';
    } else if (control === 'free') { control = 'idle'; }
    let wx = 0, wz = 0, target = 0;
    if (inp.any) {
      const [fx, fz] = cam.forward();
      const rx = -fz, rz = fx;
      wx = fx * inp.f + rx * inp.s; wz = fz * inp.f + rz * inp.s;
      const L = Math.hypot(wx, wz) || 1; wx /= L; wz /= L;
      running = inp.run;
      target = O.walkSpeed * (running ? O.runMul : 1);
    } else if (control === 'path' && path) {
      const r = followPath(dt);
      if (r) { wx = r[0]; wz = r[1]; target = r[2]; running = r[3]; }
    } else running = false;
    // 加速・減速（少しだけ）。空中は効きを弱く
    const cur = Math.hypot(vel.x, vel.z);
    let k = target > cur ? O.accel : O.decel;
    if (!body.grounded) k *= O.airControl;
    const a = damp(k, dt);
    vel.x += (wx * target - vel.x) * a;
    vel.z += (wz * target - vel.z) * a;
    if (!inp.any && control !== 'path' && Math.hypot(vel.x, vel.z) < 0.05) { vel.x = 0; vel.z = 0; }
    body.vel.x = vel.x; body.vel.z = vel.z;
    const gy0 = body.pos.y;
    body.step(dt);
    // 壁で消えた分を速さにも返す（押しつけても速さが溜まらない）
    vel.x = body.vel.x; vel.z = body.vel.z;
    if (!body.grounded) airT += dt;
    const landed = body.grounded && !wasGrounded;
    if (landed) airT = 0;
    wasGrounded = body.grounded;
    const spd = Math.hypot(vel.x, vel.z);
    // 向き：進む向きへなめらかに
    if (spd > 0.25 && (inp.any || control === 'path')) {
      const ty = Math.atan2(vel.x, vel.z);
      yaw = wrap(yaw + wrap(ty - yaw) * damp(O.turnK, dt));
    } else if (state === 'arrived' && arrivedId) {
      const d = dests().find((q) => q.id === arrivedId);
      if (d && d.face !== undefined) yaw = wrap(yaw + wrap(d.face - yaw) * (still ? 1 : damp(6, dt)));
    }
    // 自由に歩いて行き先の輪に入って止まった
    if (control !== 'path') {
      if (!inp.any && spd < 0.3 && body.grounded) stopT += dt; else stopT = 0;
      if (stopT > 0.12 && state !== 'arrived') {
        const id = destNear(body.pos);
        if (id) arrive(id); else state = 'idle';
      }
      if (arrivedId) {
        const d = dests().find((q) => q.id === arrivedId);
        if (d && Math.hypot(d.pos.x - body.pos.x, d.pos.z - body.pos.z) > (d.radius ?? 2) + 0.6) { depart(); if (state === 'arrived') state = 'idle'; }
      }
    }
    // 見た目
    const p = body.pos;
    if (body.grounded && Math.abs(p.y - visY) < 0.6 && !still) visY += (p.y - visY) * damp(22, dt); else visY = p.y;
    if (!body.grounded) visY = p.y;
    hero.object.position.set(p.x, visY, p.z);
    hero.object.rotation.y = yaw;
    hero.update(dt, { speed: body.grounded ? spd : spd, grounded: body.grounded, vy: body.vel.y, run: running, still, landed, airT });
    const gy = body.groundAt(p.x, p.z, p.y + 0.01);
    hero.placeShadow(p.x, gy, p.z, groundNormal(p.x, p.z, gy), Math.max(0, p.y - gy));
    if (marker.visible && !still) { const s = 1 + 0.08 * Math.sin(now / 160); marker.scale.set(s, s, s); }
    // カメラ
    if (camActive) cam.update(dt, p, body.grounded, still, false);
    const show = cam.view === 'third' && cam.effDist > 0.7;
    hero.object.visible = show; hero.shadow.visible = show;
    void gy0;
  }

  function groundNormal(x, z, gy) {
    if (!world.heightAt) return [0, 1, 0];
    const e = 0.25;
    const hx = world.heightAt(x + e, z) - world.heightAt(x - e, z);
    const hz = world.heightAt(x, z + e) - world.heightAt(x, z - e);
    // 箱の上に乗っている時は平ら
    if (Math.abs(gy - world.heightAt(x, z)) > 0.02) return [0, 1, 0];
    const n = [-hx / (2 * e), 1, -hz / (2 * e)];
    const L = Math.hypot(...n);
    return [n[0] / L, n[1] / L, n[2] / L];
  }

  // 道順をたどる → [向きx, 向きz, 速さ, 走るか] か null（着いた・止めた）
  function followPath(dt) {
    const P = path, p = body.pos;
    // 次の点へ：近づいた（重いコマでは1コマに進む分も見る）か、点を通り過ぎた（前の点→この点の向きで先へ出た）ら次へ
    const tol = Math.max(0.55, Math.hypot(vel.x, vel.z) * dt * 1.2);
    while (P.i < P.pts.length - 1) {
      const q = P.pts[P.i], pr = P.i > 0 ? P.pts[P.i - 1] : P.start;
      const sx = q.x - pr.x, sz = q.z - pr.z, sl = Math.hypot(sx, sz);
      const past = sl > 1e-3 && ((p.x - q.x) * sx + (p.z - q.z) * sz) / sl > -0.05;
      if (Math.hypot(q.x - p.x, q.z - p.z) < tol || past) { P.i++; continue; }
      break;
    }
    const q = P.pts[P.i];
    const dx = q.x - p.x, dz = q.z - p.z, dist = Math.hypot(dx, dz);
    let rem = dist;
    for (let j = P.i; j < P.pts.length - 1; j++) rem += Math.hypot(P.pts[j + 1].x - P.pts[j].x, P.pts[j + 1].z - P.pts[j].z);
    const last = P.i === P.pts.length - 1;
    const d = P.id ? dests().find((k) => k.id === P.id) : null;
    const inRing = d && Math.hypot(d.pos.x - p.x, d.pos.z - p.z) < Math.min(0.6, (d.radius ?? 2) * 0.5);
    if ((last && dist < 0.22) || inRing) {
      const id = P.id || destNear(p);
      vel.x *= 0.3; vel.z *= 0.3;
      if (id) arrive(id); else { path = null; control = 'idle'; state = 'idle'; marker.visible = false; }
      return null;
    }
    // 引っかかり：0.9 秒で 0.25m 進まなければ道を探し直す（2回まで）
    P.chkT += dt;
    if (P.chkT > 0.9) {
      const moved = Math.hypot(p.x - P.chkP.x, p.z - P.chkP.z);
      P.chkT = 0; P.chkP = { x: p.x, z: p.z };
      if (moved < 0.25) {
        if (P.replans >= 2) { stop(); return null; }
        const pts = world.navPath ? world.navPath([p.x, p.z], [P.goal.x, P.goal.z]) : null;
        P.replans++;
        if (pts && pts.length) { P.pts = pts.map((k) => xzOf(k)); P.i = 0; P.start = { x: p.x, z: p.z }; }
      }
    }
    const run = O.pathRun && rem > 14;
    let speed = O.walkSpeed * (run ? O.runMul : 1);
    speed = Math.min(speed, rem * 2.6 + 0.5); // 着く前にゆるめる
    return [dx / (dist || 1), dz / (dist || 1), speed, run];
  }

  // ── GLB の主人公（あれば）──
  let heroInfo = { kind: 'doll' };
  const glbReady = (async () => {
    const cfg = O.hero3d || HERO3D;
    if (!cfg || !cfg.glb || cfg.use === false) return heroInfo;
    try {
      const mods = { GLTFLoader: (await import('../../vendor/three@0.185.1/addons/loaders/GLTFLoader.js')).GLTFLoader, SkeletonUtils: await import('../../vendor/three@0.185.1/addons/utils/SkeletonUtils.js') };
      if (cfg.meshopt) mods.MeshoptDecoder = (await import(cfg.decoder || '../../vendor/three@0.185.1/addons/libs/meshopt_decoder.module.js')).MeshoptDecoder;
      const url = new URL(cfg.glb, new URL('./hero/', import.meta.url)).href;
      const prep = O.renderer?.compileAsync ? (obj) => O.renderer.compileAsync(obj, camera, O.scene || null) : null;
      heroInfo = { kind: 'glb', ...(await hero.loadGLB(url, cfg, mods, prep)) };
    } catch (e) {
      console.warn('主人公の GLB を読めなかったので人形のまま', e);
      heroInfo = { kind: 'doll', error: String(e) };
    }
    return heroInfo;
  })();

  const api = {
    hero: hero.object, root, body, cam, input,
    update,
    heroPos: () => new THREE.Vector3(body.pos.x, body.pos.y, body.pos.z),
    walkerPos: () => ({ x: body.pos.x, y: body.pos.y, z: body.pos.z }),
    heroYaw: () => yaw,
    camPos: () => camera.position.clone(),
    camTarget: () => (cam.view === 'first' ? cam.lookAt.clone() : cam.target.clone()),
    get view() { return cam.view; },
    setView,
    walkTo, stop,
    get control() { return control; },
    get state() { return enabled ? state : 'off'; },
    get arrived() { return arrivedId; },
    get enabled() { return enabled; },
    onArrive(cb) { arriveCbs.add(cb); return () => arriveCbs.delete(cb); },
    onDepart(cb) { departCbs.add(cb); return () => departCbs.delete(cb); },
    setEnabled(on, o = {}) {
      on = !!on;
      if (on && !enabled && camActive && o.blend !== false && cam.inited && !isStill(performance.now())) {
        cam.from = { pos: camera.position.clone(), quat: camera.quaternion.clone() }; cam.blend = 0;
      }
      enabled = on; input.setEnabled(on);
      if (!on) { vel.x = vel.z = 0; body.vel.x = body.vel.z = 0; }
    },
    // カメラを他の部品（入れ替わり・飛行機）に任せる間は false
    setCameraActive(on) { camActive = !!on; if (on) cam.inited = cam.inited && true; },
    snapCamera() { cam.blend = 1; cam.update(0, body.pos, true, true, true); },
    cameraGoal: () => cam.goal(body.pos), // {pos, target, quat}：降りてくる行き先
    teleport(p, y) {
      const q = xzOf(p); body.place(q.x, q.z, Array.isArray(p) ? undefined : (p.y ?? undefined));
      vel.x = vel.z = 0; if (y !== undefined) yaw = y; visY = body.pos.y; stop(); depart(); state = 'idle'; control = 'idle';
      hero.object.position.set(body.pos.x, body.pos.y, body.pos.z); hero.object.rotation.y = yaw;
    },
    heroState: () => ({
      moving: Math.hypot(vel.x, vel.z) > 0.2, dashing: running && Math.hypot(vel.x, vel.z) > 0.2, jumping: !body.grounded,
      grounded: body.grounded, speed: Math.hypot(vel.x, vel.z), y: body.pos.y, frame: hero.frame,
      view: cam.view, control, state: enabled ? state : 'off', arrived: arrivedId, touching: body.touch > 0, hero: heroInfo.kind,
    }),
    heroReady: glbReady,
    heroInfo: () => heroInfo,
    pick, tapWalk, _hv: hero,
    // 調べる用：主人公のめり込み・カメラが箱の中か
    check: () => ({ pen: body.penetration(), camInBox: cam.insideBox(camera.position), camDist: cam.effDist }),
    dispose() {
      input.dispose();
      root.parent?.remove(root);
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
    },
    refreshColliders() { body.refresh(); cam.refresh(); },
  };
  // 最初のカメラ
  cam.update(0, body.pos, true, true, true);
  hero.object.position.set(body.pos.x, body.pos.y, body.pos.z);
  hero.object.rotation.y = yaw;
  return api;
}
