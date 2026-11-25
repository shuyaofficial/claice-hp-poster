// 区間3・担当A：B（play）・D（fly）の部品が届くまでの仮の物。2026-11-24。
// 仮の主人公（箱と球）を WASD で動かし、カメラは主人公の後ろの斜め上（区間1の高さ）。押した所へ歩く（world.navPath）。
// 本物（src/town3/play/index.js・src/town3/fly/index.js）が組み立てに入ると app.js はそちらを使う。
import * as THREE from '../../vendor/three@0.185.1/three.module.min.js';

export function createFallbackPlayer({ world, camera, dom, opts = {} }) {
  const hero = new THREE.Group(); hero.name = 'hero';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 1.2, 12).translate(0, 0.85, 0), new THREE.MeshLambertMaterial({ color: 0x2c3a66 }));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8).translate(0, 1.6, 0), new THREE.MeshLambertMaterial({ color: 0xf0d0b0 }));
  hero.add(body, head);
  world.root.add(hero);
  const pos = world.spawn.pos.clone(); let yaw = world.spawn.yaw;
  let camYaw = yaw + Math.PI, camPitch = 0.42, camDist = 11, view = 'third';
  let path = null, pathI = 0, target = null, vy = 0, onGround = true, enabled = true, state = 'idle';
  const keys = new Set(); const arriveCbs = [];
  const on = (el, ev, f, o) => { el.addEventListener(ev, f, o); return () => el.removeEventListener(ev, f, o); };
  const offs = [];
  offs.push(on(window, 'keydown', (e) => { if (!enabled) return; if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space'].includes(e.code)) { keys.add(e.code); path = null; if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); if (e.code === 'Space' && onGround) { vy = 5.2; onGround = false; } } if (e.code === 'KeyV') setView(view === 'third' ? 'first' : 'third'); }));
  offs.push(on(window, 'keyup', (e) => keys.delete(e.code)));
  let drag = null;
  offs.push(on(dom, 'pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; }));
  offs.push(on(window, 'pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; camYaw -= dx * 0.006; camPitch = Math.min(1.25, Math.max(view === 'first' ? -0.8 : 0.05, camPitch + dy * 0.004)); }));
  offs.push(on(window, 'pointerup', (e) => {
    if (drag && drag.moved < 6 && enabled && e.target === dom) { // 地面を押した所へ歩く
      const r = dom.getBoundingClientRect();
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const p = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) walkTo([p.x, p.z]);
    }
    drag = null;
  }));
  offs.push(on(dom, 'wheel', (e) => { camDist = Math.min(24, Math.max(4, camDist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false }));

  function walkTo(t) {
    let xz, id = null;
    if (typeof t === 'string') { const d = world.dests.find((d) => d.id === t); if (!d) return Promise.resolve(false); xz = [d.pos.x, d.pos.z]; id = t; } else xz = t;
    const p = world.navPath([pos.x, pos.z], xz);
    if (!p) return Promise.resolve(false);
    path = p; pathI = 1; target = id; state = 'walking';
    return new Promise((res) => { arriveCbs.push({ once: true, res, id }); });
  }
  function setView(v) { view = v === 'first' ? 'first' : 'third'; hero.visible = view === 'third'; }
  const tryMove = (dx, dz) => {
    const nx = pos.x + dx, nz = pos.z + dz, y = pos.y + 0.3;
    const free = (x, z) => !world.insideWall({ x, y, z }) && !world.insideWall({ x: x + 0.35, y, z }) && !world.insideWall({ x: x - 0.35, y, z }) && !world.insideWall({ x, y, z: z + 0.35 }) && !world.insideWall({ x, y, z: z - 0.35 });
    if (free(nx, nz)) { pos.x = nx; pos.z = nz; return; }
    if (free(nx, pos.z)) pos.x = nx; else if (free(pos.x, nz)) pos.z = nz; // 壁に沿って滑る
  };
  const camTarget = new THREE.Vector3();
  function update(dt) {
    dt = Math.min(dt, 0.05);
    let mx = 0, mz = 0;
    if (enabled) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    }
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.8 : 1;
    const sp = 5.2 * run * dt;
    let moving = false;
    if (mx || mz) {
      const fy = camYaw + Math.PI; // カメラの向いている方
      const fx = Math.sin(fy), fz = Math.cos(fy), rx = -fz, rz = fx;
      let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      tryMove(dx * sp, dz * sp); yaw = Math.atan2(dx, dz); moving = true; state = 'free';
    } else if (path && pathI >= path.length) { path = null; state = 'idle';
    } else if (path) {
      const [tx, tz] = path[pathI]; const dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
      const s = Math.min(d, 5.2 * dt * 1.2);
      if (d > 1e-3) { tryMove((dx / d) * s, (dz / d) * s); yaw = Math.atan2(dx, dz); moving = true; }
      if (d < 0.15) { pathI++; if (pathI >= path.length) { path = null; state = target ? 'arrived' : 'idle'; const d0 = world.dests.find((q) => q.id === target); if (d0) yaw = d0.face; for (const c of arriveCbs.splice(0)) c.res(true); for (const f of arriveFns) f(target); } }
    } else if (state === 'free') state = 'idle';
    // 重力と台
    const gh = world.heightAt(pos.x, pos.z);
    vy -= 14 * dt; pos.y += vy * dt;
    if (pos.y <= gh) { if (gh - pos.y < 0.6 || vy < 0) { pos.y = gh; vy = 0; onGround = true; } }
    hero.position.copy(pos); hero.rotation.y = yaw;
    hero.children[0].position.y = moving ? Math.abs(Math.sin(performance.now() * 0.012)) * 0.06 : 0;
    // カメラ
    if (view === 'third') {
      camTarget.set(pos.x, pos.y + 1.5, pos.z);
      const off = new THREE.Vector3(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(camDist);
      let d = camDist; // 壁の中に入らない
      for (let k = 1; k <= 12; k++) { const t = k / 12; const p = camTarget.clone().addScaledVector(off, t); if (world.insideWall(p)) { d = camDist * (k - 1) / 12; break; } }
      camera.position.copy(camTarget).addScaledVector(off.normalize(), Math.max(d, 1.2));
      camera.lookAt(camTarget);
    } else {
      camTarget.set(pos.x, pos.y + 1.6, pos.z);
      camera.position.copy(camTarget);
      const fy = camYaw + Math.PI;
      camera.lookAt(camTarget.x + Math.sin(fy) * Math.cos(-camPitch + 0.42), camTarget.y + Math.sin(-camPitch + 0.42), camTarget.z + Math.cos(fy) * Math.cos(-camPitch + 0.42));
    }
    heroState.moving = moving; heroState.dashing = run > 1 && moving; heroState.jumping = !onGround;
  }
  const arriveFns = [];
  const heroState = { moving: false, dashing: false, jumping: false, frame: 0 };
  return {
    hero, update, walkTo, setView, get view() { return view; },
    heroPos: () => pos.clone(), heroYaw: () => yaw,
    get control() { return path ? 'path' : (keys.size ? 'free' : 'idle'); }, get state() { return state; },
    stop() { path = null; state = 'idle'; },
    onArrive(cb) { arriveFns.push(cb); },
    setEnabled(b) { enabled = b; if (!b) keys.clear(); },
    heroState: () => ({ ...heroState }),
    camTarget: () => camTarget.clone(),
    teleport(p, y) { const x = p.x ?? p[0], z = p.z ?? p[1]; pos.set(x, world.heightAt(x, z), z); if (y != null) yaw = y; camYaw = yaw + Math.PI; path = null; },
    dispose() { offs.forEach((f) => f()); world.root.remove(hero); },
    fallback: true,
  };
}

export function createFallbackFlight({ world, player }) {
  let state = 'idle';
  return {
    get state() { return state; },
    async start() { state = 'arrive'; return true; },
    async back() { state = 'idle'; player.teleport?.(world.seaside.shore, world.seaside.takeoffDir + Math.PI); return true; },
    skip() { state = state === 'idle' ? 'idle' : 'arrive'; },
    update() {},
    fallback: true,
  };
}
