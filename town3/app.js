// 区間3・担当A：本物の3Dの街の組み立て（開く・入れ替わり・降りる・歩く・入る・閉じる・検査の窓口）。2026-11-24。
// town.js が「この街に入る」を押した時に読む。B（play）・C（ui）・D（fly）の部品を共通の約束_区間3 §2 のとおりに呼ぶ。
// 部品が無い時（担当の枝を合わせる前）は world/fallback.js の仮の物と、区間2の札（town/ui.js）で動く。parts.js は build.py が書く。
import * as THREE from '../vendor/three@0.185.1/three.module.min.js';
import { DEST, motion } from './town.js';
import { PARTS } from './parts.js';
import { createWorld } from './world/index.js';
import { createPost } from './render/post.js';
import { createFallbackPlayer, createFallbackFlight } from './world/fallback.js';

const Q = new URLSearchParams(location.search);
const DEBUG = Q.has('debug3d');
const town = document.getElementById('town');
const sec = document.getElementById('map');
const btn = sec && sec.querySelector('.map-enter');
const plateImg = sec && sec.querySelector('.map-plate img');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// 街の CSS は押した時に読む（区間2の town.css を土台に、C の town3.css を上に重ねる）
const css = (href) => new Promise((res) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = res; l.onerror = res; document.head.append(l); });
const cssP = Promise.all([css('town/town.css'), PARTS.css ? css('town3/town3.css') : null]);

// 元の絵（1536x1024）を描いたカメラに近い「本物のカメラ」（tools/town3/fit_entry.py で合わせた。地平線が絵の中に入る形）
const ENTRY = { pos: [0, 29.38, -36.33], pitch: 0.257, f: 1500, w: 1536, h: 1024 }; // 地平線を絵の y≈120 に置いた時の合わせ（町の点の差 平均 49px）

const ctl = { ready: false, state: 'closed', target: null, waiters: [] };
const whenReady = () => (ctl.ready ? Promise.resolve() : new Promise((r) => ctl.waiters.push(r)));
const setReady = (v) => { ctl.ready = v; if (v) ctl.waiters.splice(0).forEach((r) => r()); };

let S = null; // 開いている間の物（renderer・world・player…）
let restore = null, opening = null;

function projMatrix(fpx, W, H, ppx, ppy, n, f, out) { // 主点をずらせる透視（区間2の proj.js と同じ）
  const a = fpx / (W / 2), b = fpx / (H / 2), sx = (W / 2 - ppx) / (W / 2), sy = (ppy - H / 2) / (H / 2);
  out.set(a, 0, sx, 0, 0, b, sy, 0, 0, 0, -(f + n) / (f - n), (-2 * f * n) / (f - n), 0, 0, -1, 0);
  return out;
}
function entryPose(W, H) {
  const s = Math.max(W / ENTRY.w, H / ENTRY.h), ox = (W - ENTRY.w * s) / 2, oy = (H - ENTRY.h * s) / 2;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-ENTRY.pitch, 0, 0));
  // 街を狭くした分（world.json の squeeze）、入口のカメラも同じ中心へ同じ倍率で寄せる＝置き場所の構図は絵のまま（layout.js の squeeze）
  const sq = S?.world?.layout?.squeeze, k = sq?.k ?? 1, c = sq?.c ?? [0, 0];
  const pos = new THREE.Vector3(c[0] + (ENTRY.pos[0] - c[0]) * k, ENTRY.pos[1] * k, c[1] + (ENTRY.pos[2] - c[1]) * k);
  return { pos, quat: q, fpx: ENTRY.f * s, ppx: ox + (ENTRY.w / 2) * s, ppy: oy + (ENTRY.h / 2) * s };
}
function camPose(cam, W, H) {
  const fpx = (H / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  return { pos: cam.position.clone(), quat: cam.quaternion.clone(), fpx, ppx: W / 2, ppy: H / 2 };
}
function applyPose(cam, p, W, H) {
  cam.position.copy(p.pos); cam.quaternion.copy(p.quat); cam.updateMatrixWorld(true);
  projMatrix(p.fpx, W, H, p.ppx, p.ppy, cam.near, cam.far, cam.projectionMatrix);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const lerpPose = (a, b, t) => ({ pos: a.pos.clone().lerp(b.pos, t), quat: a.quat.clone().slerp(b.quat, t), fpx: Math.exp(Math.log(a.fpx) * (1 - t) + Math.log(b.fpx) * t), ppx: a.ppx + (b.ppx - a.ppx) * t, ppy: a.ppy + (b.ppy - a.ppy) * t });

async function build() {
  const canvas = town.querySelector('.town-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 絵の色をそのまま（変換しない）
  renderer.setClearColor(0xf6e7d1, 1);
  const soft = (() => { try { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return /SwiftShader|llvmpipe|Software/i.test(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); } catch { return false; } })();
  let quality = ['high', 'mid', 'low'].includes(Q.get('q')) ? Q.get('q') : soft ? 'mid' : 'high';
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 6000);
  camera.name = 'view';
  const world = await createWorld({ renderer, scene, quality });
  const post = createPost(renderer);
  const dom = canvas;
  // 部品（無ければ仮の物）
  const [playM, uiM] = await Promise.all([
    PARTS.play ? import('./play/index.js').catch((e) => { console.warn('play を読めない', e); return null; }) : null,
    PARTS.ui ? import('./ui/index.js').catch((e) => { console.warn('ui を読めない', e); return null; }) : null,
  ]);
  const player = playM ? await playM.createPlayer({ world, camera, dom: { root: town, canvas }, opts: { scene, renderer, still: () => !motion().auto, onEnter: (id) => enter(id), onArrive: (id) => arrived(id) } }) : createFallbackPlayer({ world, camera, dom });
  if (player.fallback) player.onArrive((id) => arrived(id));
  const onGo = (id) => goTo(id);
  const onBack = () => closeRoom();
  let ui;
  if (uiM) ui = await uiM.createUI({ root: town, dests: DEST, onGo, onBack, world, camera });
  else ui = await fallbackUI(onGo, onBack);
  S = { renderer, scene, camera, world, post, player, ui, quality, soft, flight: null, flightP: null, t: 0, last: performance.now(), raf: 0, descent: null, saved: null, stopT: 0, roomId: null, roomShown: null };
  setQuality(quality);
  addEventListener('resize', resize);
  resize();
  return S;
}

// D（飛行機）は開いた後に裏で読む（3MB の外）
function loadFlight() {
  if (S.flightP) return S.flightP;
  S.flightP = (PARTS.fly ? import('./fly/index.js').then((m) => m.createFlight({ world: S.world, player: S.player, camera: S.camera, scene: S.scene, renderer: S.renderer, dom: town, motion: () => motion().auto })).catch((e) => { console.warn('fly を読めない', e); return null; }) : Promise.resolve(null))
    .then((f) => (S.flight = f || createFallbackFlight({ world: S.world, player: S.player })));
  return S.flightP;
}

async function fallbackUI(onGo, onBack) { // 区間2の札（town/ui.js）と中の場面の枠（DOM の約束はそのまま）
  const { Labels } = await import('../town/ui.js');
  const labels = new Labels(town, DEST, { onPick: onGo });
  const room = town.querySelector('.town-room');
  room.querySelector('.town-back').onclick = () => onBack();
  return {
    place: (...a) => labels.place(...a), arrive: (...a) => labels.arrive(...a), rects: () => labels.rects(), focusFirst: () => labels.focusFirst(),
    openRoom(id) {
      const d = DEST.find((q) => q.id === id);
      room.querySelector('.town-room-kicker').textContent = d.label.replace(/（.*$/, '');
      const go = room.querySelector('.town-go'); go.href = d.href; go.textContent = d.label + 'のページへ'; go.dataset.id = id;
      room.hidden = false; requestAnimationFrame(() => room.classList.add('is-open'));
      room.querySelector('.town-back').focus({ preventScroll: true });
    },
    closeRoom() { room.classList.remove('is-open'); room.hidden = true; },
    fallback: true,
  };
}

function setQuality(q) {
  if (!S) return;
  S.quality = q;
  const dpr = devicePixelRatio || 1;
  S.renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'mid' ? Math.min(dpr, 1) * 0.85 : 0.7);
  S.post.setQuality(q);
  S.world.setQuality(q);
  resize();
}
function resize() {
  if (!S) return;
  const W = innerWidth, H = innerHeight;
  S.renderer.setSize(W, H, false);
  S.camera.aspect = W / H; S.camera.updateProjectionMatrix();
}

// ---- 毎コマ ----
function frame(now) {
  if (!S || ctl.state === 'closed') return;
  S.raf = requestAnimationFrame(frame);
  const dt = Math.min((now - S.last) / 1000, 0.1); S.last = now;
  const mo = motion();
  S.t += dt;
  const W = innerWidth, H = innerHeight;
  S.world.update(dt, S.t, mo.auto);
  { const U = S.world.shared && S.world.shared.uHero; if (U) { const hp = heroPos(); const on = ctl.ready && ctl.state !== 'flying' && S.player.view !== 'first'; U.value.set(hp.x, hp.y || 0, hp.z, on ? 1 : 0); } } // 葉を透かす（toon.js）
  // B のカメラは B のまま動かし、入る時（降りる間）だけ上から重ねる
  if (S.saved) { S.camera.position.copy(S.saved.pos); S.camera.quaternion.copy(S.saved.quat); S.camera.updateProjectionMatrix(); }
  if (ctl.state !== 'opening' || S.player.setCameraActive) S.player.update(dt);
  { const nearW = S.player.view === 'first' ? 0.15 : 0.3; if (S.camera.near !== nearW && !S.descent) { S.camera.near = nearW; S.camera.updateProjectionMatrix(); } } // 一人称で壁に寄った時に欠けない（B の申し送り）
  if (S.flight) S.flight.update?.(dt);
  if (S.descent) {
    S.saved = { pos: S.camera.position.clone(), quat: S.camera.quaternion.clone() };
    const D = S.descent; const k = D.ms ? Math.min((now - D.t0) / D.ms, 1) : 1;
    let target;
    if (S.player.cameraGoal) { const g = S.player.cameraGoal(); S.camera.updateProjectionMatrix(); target = camPose(S.camera, W, H); target.pos.copy(g.pos); target.quat.copy(g.quat); } else target = camPose(S.camera, W, H);
    applyPose(S.camera, lerpPose(entryPose(W, H), target, ease(k)), W, H);
    if (k >= 1) { S.descent = null; S.saved = null; S.camera.updateProjectionMatrix(); if (S.player.setCameraActive) { S.player.setCameraActive(true); S.player.snapCamera?.(); } D.done(); }
  } else if (ctl.state === 'opening' || S.hold) applyPose(S.camera, entryPose(W, H), W, H);
  // 着いた所で止まって 0.9 秒 → 中の場面（本人の答え）
  if (ctl.ready && !S.roomId && ctl.state !== 'flying') {
    const hp = heroPos(); const moving = S.player.heroState ? S.player.heroState().moving : false;
    const near = S.world.dests.find((d) => Math.hypot(d.pos.x - hp.x, d.pos.z - hp.z) <= d.radius);
    if (near && !moving) { S.stopT += dt; if (S.stopT > 0.9 && S.roomShown !== near.id && !(DEBUG && Q.has('noroom'))) { S.roomShown = near.id; enter(near.id); } } else S.stopT = 0;
    // キーで歩いて行き先の近くに来た時も「このページへ」を出し、中の場面の層を読み始める（C の頼み）。離れたら消す
    const nearId = near ? near.id : null;
    if (nearId !== S.nearId) { S.nearId = nearId; S.ui.arrive?.(nearId, !!nearId); if (nearId) S.ui.prepRoom?.(nearId); }
    if (!near) S.roomShown = null;
  }
  placeLabels(W, H);
  S.post.render(S.scene, S.camera);
}

const _v = new THREE.Vector3();
function labelAnchor(d) {
  const b = S.world.layout.buildings.find((q) => q.id === d.id);
  if (b) return _v.set(d.pos.x, Math.min(b.max[1] * 0.55, 7), d.pos.z - 1);
  return _v.set(d.pos.x, d.id === 'photo' ? 4.5 : 3.5, d.pos.z);
}
function placeLabels(W, H) {
  if (!ctl.ready || S.roomId || ctl.state === 'flying') { S.ui.place?.(null); return; }
  const hp = heroPos();
  const list = S.world.dests.map((d) => {
    const p = labelAnchor(d).project(S.camera);
    return { id: d.id, x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, z: p.z, near: Math.hypot(d.pos.x - hp.x, d.pos.z - hp.z) < 40 };
  });
  S.ui.place?.(list, W, H, ctl.target, ctl.state);
}

// ---- 歩く・入る ----
async function goTo(id) {
  await whenReady();
  if (S.roomId) closeRoom();
  ctl.target = id; ctl.state = 'walking';
  S.ui.arrive?.(null);
  const mo = motion();
  const d = S.world.dests.find((q) => q.id === id);
  if (!mo.auto && d && S.player.teleport) { S.player.teleport(d.pos, d.face); } // 動きを減らす：その場へ
  else if (!S.player.fallback && S.player.onArrive) { // B の walkTo はすぐ true を返し、着いたら onArrive で知らせる → 着くまで待つ（約束 §3）
    const got = await new Promise((res) => {
      let off = null, tm = 0;
      const done = (v) => { off?.(); clearInterval(tm); res(v); };
      off = S.player.onArrive((aid) => { if (aid === id) done(true); });
      const ok = S.player.walkTo(id);
      if (!ok) return done(false);
      if (S.player.arrived === id) return done(true);
      tm = setInterval(() => { if (ctl.target !== id || !S) done(false); else if (S.player.control !== 'path' && S.player.arrived !== id) done(false); }, 150); // キーで止めた・道が無くなった
    });
    if (ctl.target !== id) return false;
    if (!got) { ctl.state = 'town'; return false; }
  } else { const ok = await S.player.walkTo(id); if (ctl.target !== id) return false; if (!ok) { ctl.state = 'town'; return false; } }
  ctl.state = 'arrived';
  S.ui.arrive?.(id, true);
  return true;
}
async function enter(id) {
  await whenReady();
  const hp = heroPos(), d = S.world.dests.find((q) => q.id === id);
  if (!d) throw new Error('行き先が無い: ' + id);
  if (Math.hypot(d.pos.x - hp.x, d.pos.z - hp.z) > d.radius + 0.5) { const ok = await goTo(id); if (!ok) return false; }
  if (id === 'recruit') { // 海の向こう：海辺で飛行機に変わって飛ぶ → 中の場面
    ctl.state = 'flying';
    const f = await loadFlight();
    S.player.setEnabled?.(false);
    try { await f.start(); } catch (e) { console.warn(e); }
  }
  await openRoom(id);
  return true;
}
function arrived(id) { // B が行き先に着いた時（押した所へ歩く）
  if (!S || !id) return;
  S.ui.arrive?.(id, true);
  S.ui.prepRoom?.(id);
}
function openRoom(id) {
  S.roomId = id; S.roomShown = id; ctl.target = id; ctl.state = 'room';
  S.player.setEnabled?.(false);
  return S.ui.openRoom(id);
}
async function closeRoom() {
  if (!S || !S.roomId) return;
  const id = S.roomId; S.roomId = null;
  S.ui.closeRoom();
  if (id === 'recruit' && S.flight) { try { await S.flight.back(); } catch (e) { console.warn(e); } }
  ctl.state = 'arrived';
  S.player.setEnabled?.(true);
  town.querySelector(`.town-label[data-id="${id}"]`)?.focus({ preventScroll: true });
}

// ---- 開く・閉じる ----
export async function open() {
  if (ctl.state !== 'closed') return opening || whenReady();
  ctl.state = 'opening';
  const mo = motion();
  await cssP;
  restore = { x: scrollX, y: scrollY, focus: document.activeElement };
  town.hidden = false;
  document.documentElement.classList.add('town-lock');
  town.classList.toggle('is-still', !mo.auto);
  town.classList.add('is-k3');
  // 1) 2D の絵を地図の節の位置から全画面へ
  const intro = new Image(); intro.className = 'town-intro'; intro.alt = ''; intro.decoding = 'sync';
  intro.src = (plateImg && (plateImg.currentSrc || plateImg.src)) || 'poster/map-1536.webp';
  town.prepend(intro);
  // 2026-12-01：地図が組み上がる動画のときは img が隠れている（大きさ0）。見えている方（動画）の位置から広げる
  const shown = plateImg && plateImg.getBoundingClientRect().width > 0 ? plateImg : (sec && sec.querySelector('.map-plate .map-video')) || plateImg;
  const r = shown ? shown.getBoundingClientRect() : null;
  const status = town.querySelector('.town-status');
  status.textContent = '街を読み込んでいます…';
  const grow = new Promise((res) => {
    if (!mo.auto || !r) { intro.classList.add('is-full'); res(); return; }
    Object.assign(intro.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    intro.getBoundingClientRect();
    requestAnimationFrame(() => {
      intro.classList.add('is-growing');
      Object.assign(intro.style, { left: '0px', top: '0px', width: innerWidth + 'px', height: innerHeight + 'px' });
      const done = () => { intro.classList.remove('is-growing'); intro.classList.add('is-full'); intro.removeAttribute('style'); res(); };
      intro.addEventListener('transitionend', done, { once: true }); setTimeout(done, 1100);
    });
  });
  town.querySelector('.town-close').focus({ preventScroll: true });
  opening = (async () => {
    try {
      if (!S) await build(); else { S.player.teleport?.(S.world.spawn.pos, S.world.spawn.yaw); }
      S.player.setCameraActive?.(false); S.player.setEnabled?.(false);
      await grow;
      if (ctl.state !== 'opening') return;
      S.last = performance.now();
      S.raf = requestAnimationFrame(frame);
      // 2) 絵と同じカメラから見た3Dの街に、すっと入れ替わる（クロスフェード 0.8 秒）
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const canvas = town.querySelector('.town-canvas');
      if (mo.auto) canvas.style.transition = 'opacity .8s ease';
      town.classList.add('is-live');
      status.textContent = '';
      if (mo.auto) await sleep(820);
      intro.remove(); canvas.style.transition = '';
      if (DEBUG && Q.has('hold')) { S.hold = true; ctl.state = 'town'; setReady(true); return; } // 検査用：入口のカメラのまま止める
      // 3) 主人公の後ろへ降りる
      S.player.update(0);
      S.player.setEnabled?.(true, { blend: false });
      await new Promise((done) => { S.descent = { t0: performance.now(), ms: mo.auto ? 2200 : 0, done }; ctl.state = 'descending'; });
      ctl.state = 'town';
      setReady(true);
      { const later = () => { if (S && !S.flightP) loadFlight(); }; ('requestIdleCallback' in window) ? requestIdleCallback(() => setTimeout(later, 2000), { timeout: 4000 }) : setTimeout(later, 2500); } // 飛行機は降りた後しばらくしてから裏で読む（開いた時の量に入れない）
      S.ui.focusFirst?.();
    } catch (err) {
      console.error('街を読み込めませんでした', err);
      status.textContent = '街を読み込めませんでした。「地図に戻る」で元の地図に戻れます。';
      ctl.state = 'error';
    } finally { opening = null; }
  })();
  return opening;
}

export async function close() {
  if (ctl.state === 'closed') return;
  if (S && S.roomId) { S.ui.closeRoom(); S.roomId = null; }
  ctl.state = 'closing';
  const mo = motion();
  town.classList.add('is-closing');
  await sleep(mo.auto ? 260 : 0);
  town.classList.remove('is-closing', 'is-live');
  town.hidden = true;
  town.querySelectorAll('.town-intro').forEach((n) => n.remove());
  document.documentElement.classList.remove('town-lock');
  if (S) { cancelAnimationFrame(S.raf); S.descent = null; S.saved = null; S.hold = false; S.ui.place?.(null); S.flight?.reset?.(); S.player.setEnabled?.(true); }
  setReady(false);
  ctl.state = 'closed'; ctl.target = null;
  if (restore) { scrollTo(restore.x, restore.y); (btn || restore.focus)?.focus({ preventScroll: true }); }
}

if (town) {
  town.querySelector('.town-close').addEventListener('click', () => close());
  document.addEventListener('keydown', (e) => {
    if (ctl.state === 'closed') return;
    if (e.key === 'Escape') { e.preventDefault(); if (S && S.roomId) closeRoom(); else close(); return; }
    if (e.key === 'Tab') { // 重ね表示の中でフォーカスを回す
      const f = [...town.querySelectorAll('button, a[href]')].filter((n) => !n.hidden && n.offsetParent !== null && !n.closest('[hidden]'));
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
}

// ---- 検査の窓口（town.js の window.__map3d から呼ばれる。共通の約束_区間3 §1.6） ----
const heroPos = () => (typeof S.player.heroPos === 'function' ? S.player.heroPos() : S.player.heroPos);
const v3 = (v) => (v ? { x: v.x, y: v.y, z: v.z } : null);
const need = async () => { if (ctl.state === 'closed') open(); await whenReady(); return S; };
export const api = {
  get ready() { return ctl.ready; },
  get state() { return ctl.state; },
  get target() { return ctl.target; },
  open: () => open().then(() => whenReady()),
  close: () => close(),
  walkTo: async (id) => { await need(); return goTo(id); },
  enter: async (id) => { await need(); return enter(id); },
  labelRects: () => (S && S.ui.rects ? S.ui.rects() : []),
  info: () => (S ? { triangles: S.renderer.info.render.triangles, calls: S.renderer.info.render.calls, textures: S.renderer.info.memory.textures, loadedBytes: performance.getEntriesByType('resource').reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0) } : { triangles: 0, calls: 0, textures: 0, loadedBytes: 0 }),
  get renderer() { return S && S.renderer; }, get scene() { return S && S.scene; }, get camera() { return S && S.camera; },
  get view() { return S ? S.player.view : 'third'; },
  setView: (v) => S && S.player.setView(v),
  get control() { return S ? S.player.control : 'idle'; },
  heroState: () => (S && S.player.heroState ? S.player.heroState() : { moving: false, dashing: false, jumping: false, frame: 0 }),
  walkerPos: () => (S ? v3(heroPos()) : null),
  heroPos: () => (S ? v3(heroPos()) : null),
  heroYaw: () => (S ? S.player.heroYaw() : 0),
  camPos: () => (S ? v3(S.camera.position) : null),
  camTarget: () => (S ? v3(S.player.camTarget ? S.player.camTarget() : heroPos()) : null),
  colliders: () => (S ? S.world.colliders.map((b) => ({ type: 'box', kind: b.userData.kind, id: b.userData.id, min: b.min.toArray(), max: b.max.toArray() })) : []),
  blockers: () => (S ? S.world.colliders.filter((b) => b.userData.kind === 'building' || b.userData.kind === 'sea').map((b) => ({ id: b.userData.id || b.userData.kind, min: [b.min.x, b.min.z], max: [b.max.x, b.max.z] })) : []),
  insideWall: (p) => (S ? S.world.insideWall(p) : false),
  navPath: (a, b) => (S ? S.world.navPath(a, b) : null),
  destPos: () => (S ? S.world.dests.map((d) => ({ id: d.id, x: d.pos.x, y: d.pos.y, z: d.pos.z, face: d.face, radius: d.radius })) : []),
  fly: {
    get state() { return S && S.flight ? (S.flight.api ? S.flight.api.state : S.flight.state) : 'idle'; },
    start: async () => { await need(); return enter('recruit'); },
    skip: () => S && S.flight && S.flight.skip(),
  },
  get quality() { return S ? S.quality : 'high'; },
  setQuality: (q) => setQuality(q),
};
