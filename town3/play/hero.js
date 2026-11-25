// 区間3・担当B：主人公の見た目。2026-11-24。
// ・仮の主人公：簡単な立体の人形（ベージュの上着・茶色のズボン・肩掛けの鞄＝区間2の後ろ姿の絵の色）。歩くと手足が振れる。
// ・本物：親が Higgsfield で作る骨入りの GLB（待つ・歩く・走る・あれば跳ぶ）。来たら AnimationMixer で、
//   速さに合わせて「待つ⇄歩く⇄走る」を混ぜる（1次元の混ぜ方。歩幅から決めた自然な速さで再生の速さを変え、足が滑らない）。
// ・大きさは人の背 1.7。前は +Z（glTF の決まり）。向き yaw＝rotation.y（前＝(sin yaw, 0, cos yaw)）。
// ・足元の円い影（地面に沿う。跳ぶと小さく薄く）。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

function toonGradient(THREE) {
  const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function blobTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(40,30,60,0.55)');
  gr.addColorStop(0.55, 'rgba(40,30,60,0.32)');
  gr.addColorStop(1, 'rgba(40,30,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── 仮の主人公（人形）──
function buildDoll(THREE) {
  const grad = toonGradient(THREE);
  const M = (hex) => new THREE.MeshToonMaterial({ color: hex, gradientMap: grad });
  const mats = { jacket: M(0xd8c29c), pants: M(0x6e5a47), skin: M(0xeec29f), hair: M(0x4a3426), shoe: M(0x3a2c24), bag: M(0x8a6444), strap: M(0x5e4430) };
  const g = new THREE.Group(); g.name = 'hero-doll';
  const body = new THREE.Group(); body.name = 'body'; g.add(body);
  const cap = (r, len, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m);
  // 胴（上着）
  const torso = cap(0.165, 0.36, mats.jacket); torso.position.y = 1.2; torso.scale.set(1, 1, 0.72); body.add(torso);
  // 首・頭・髪
  const neck = cap(0.05, 0.05, mats.skin); neck.position.y = 1.47; body.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), mats.skin); head.position.y = 1.585; head.scale.set(0.92, 1.05, 1); body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hair); hair.position.set(0, 1.6, -0.008); hair.scale.set(0.95, 1.05, 1.05); body.add(hair);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mats.skin); nose.position.set(0, 1.575, 0.11); body.add(nose); // 前の目印
  // 鞄（左の腰）と斜めの紐
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.3), mats.bag); bag.position.set(0.22, 0.98, -0.02); body.add(bag);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 0.025), mats.strap); strap.position.set(-0.03, 1.22, 0.0); strap.rotation.z = 0.6; strap.scale.z = 1; body.add(strap);
  const strap2 = strap.clone(); strap2.position.z = -0.115; body.add(strap2);
  strap.position.z = 0.115;
  // 腕（肩で回る）
  const arm = (side) => {
    const a = new THREE.Group(); a.position.set(side * 0.215, 1.39, 0);
    const up = cap(0.05, 0.42, mats.jacket); up.position.y = -0.26; a.add(up);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mats.skin); hand.position.y = -0.56; a.add(hand);
    body.add(a); return a;
  };
  // 脚（腰で回る・膝で曲がる）
  const leg = (side) => {
    const l = new THREE.Group(); l.position.set(side * 0.095, 0.9, 0);
    const thigh = cap(0.07, 0.32, mats.pants); thigh.position.y = -0.22; l.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -0.44; l.add(knee);
    const shin = cap(0.06, 0.3, mats.pants); shin.position.y = -0.2; knee.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.22), mats.shoe); shoe.position.set(0, -0.425, 0.04); knee.add(shoe);
    body.add(l); return { hip: l, knee };
  };
  const parts = { body, armL: arm(-1), armR: arm(1), legL: leg(-1), legR: leg(1) };
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { group: g, parts };
}

export class HeroView {
  constructor(THREE, o = {}) {
    this.T = THREE;
    this.object = new THREE.Group(); // 主人公（位置・向き）。D（飛行機）は object.visible や scale を変えてよい
    this.object.name = 'hero';
    const d = buildDoll(THREE);
    this.doll = d; this.object.add(d.group);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), new THREE.MeshBasicMaterial({ map: blobTexture(THREE), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }));
    this.shadow.name = 'hero-shadow';
    this.shadow.renderOrder = 2;
    this.phase = 0; // 歩きの一巡（0..1）
    this.frame = 0;
    this.lean = 0;
    this.land = 0; // 着地の縮み
    this.mixer = null; this.actions = null;
    this.kind = 'doll';
    this.t = 0;
  }

  setVisible(v) { this.object.visible = v; this.shadow.visible = v; }

  // ── GLB ──（manifest：{file, clips:{idle, walk, run, jump}, height, forward?, walkSpeed?, runSpeed?}）
  async loadGLB(url, man = {}, loaderMods, prep) {
    const T = this.T;
    const { GLTFLoader, SkeletonUtils } = loaderMods;
    const loader = new GLTFLoader();
    if (loaderMods.MeshoptDecoder) loader.setMeshoptDecoder(loaderMods.MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    const model = SkeletonUtils ? SkeletonUtils.clone(gltf.scene) : gltf.scene;
    // 大きさ：骨の決まった姿で高さを測って 1.7 に
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model, true);
    const h = box.max.y - box.min.y;
    const want = man.targetHeight ?? 1.7;
    const s = h > 0 ? want / h : 1;
    const wrap = new T.Group(); wrap.name = 'hero-glb';
    model.scale.multiplyScalar(s);
    model.position.y -= box.min.y * s;
    if (man.forward === '-z') model.rotation.y = Math.PI;
    wrap.add(model);
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const clips = gltf.animations || [];
    const find = (names) => {
      for (const n of [].concat(names || [])) {
        const c = clips.find((k) => k.name === n) || clips.find((k) => k.name.toLowerCase().includes(String(n).toLowerCase()));
        if (c) return c;
      }
      return null;
    };
    const cn = man.clips || {};
    const idle = find([cn.idle, 'idle', 'stand', 'wait']);
    const walk = find([cn.walk, 'walk']);
    const run = find([cn.run, 'run', 'jog']);
    const jump = find([cn.jump, 'jump']);
    if (!walk && !run) throw new Error('GLB に歩く・走るのクリップが無い');
    const mixer = new T.AnimationMixer(model);
    const act = (c) => { if (!c) return null; const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); return a; };
    this.actions = { idle: act(idle), walk: act(walk || run), run: act(run || walk), jump: act(jump) };
    this.clips = { idle, walk: walk || run, run: run || walk, jump };
    // 足が滑らない速さ（1秒あたりの m）：manifest に無ければ足の骨の動きから測る
    this.natural = {
      walk: man.walkSpeed ?? this.measureSpeed(model, mixer, this.clips.walk, s) ?? 1.4,
      run: man.runSpeed ?? this.measureSpeed(model, mixer, this.clips.run, s) ?? 3.6,
    };
    if (this.clips.run === this.clips.walk) this.natural.run = this.natural.walk;
    // 先に描く準備（シェーダーとテクスチャ）。準備の前に差し替えると、最初の数コマが黒く崩れる（SwiftShader で確かめた）
    if (prep) { try { await prep(wrap); } catch { /* 準備できなくても続ける */ } }
    this.mixer = mixer; this.model = model; this.scale = s;
    this.object.remove(this.doll.group);
    this.object.add(wrap);
    this.glb = wrap;
    this.kind = 'glb';
    return { clips: clips.map((c) => c.name), natural: this.natural, height: h * s, scale: s };
  }

  // クリップの中で、地面に着いている足が後ろへ動く速さ＝体が進むはずの速さ
  measureSpeed(model, mixer, clip, s) {
    if (!clip) return null;
    const T = this.T;
    const feet = [];
    model.traverse((o) => { if (o.isBone && /foot|ankle|toe/i.test(o.name) && !/end|tip/i.test(o.name)) feet.push(o); });
    if (!feet.length) return null;
    const a = mixer.clipAction(clip);
    const N = 48, dur = clip.duration;
    const p = new T.Vector3();
    const samples = feet.map(() => []);
    const w0 = a.getEffectiveWeight();
    a.setEffectiveWeight(1);
    for (const k of Object.values(this.actions)) if (k && k !== a) k.setEffectiveWeight(0);
    const rootInv = new T.Matrix4();
    for (let i = 0; i <= N; i++) {
      a.time = (i / N) * dur;
      mixer.update(0);
      model.updateMatrixWorld(true);
      rootInv.copy(model.matrixWorld).invert();
      feet.forEach((f, j) => { f.getWorldPosition(p); p.applyMatrix4(rootInv); samples[j].push([p.y, p.z]); });
    }
    a.setEffectiveWeight(w0);
    // 各足：低い所（下から 30%）にある間の、前後の動きの速さの平均
    const vals = [];
    for (const sm of samples) {
      const ys = sm.map((q) => q[0]);
      const lo = Math.min(...ys), hi = Math.max(...ys);
      const th = lo + (hi - lo) * 0.3;
      for (let i = 0; i < N; i++) {
        if (sm[i][0] > th || sm[i + 1][0] > th) continue;
        const v = Math.abs(sm[i + 1][1] - sm[i][1]) / (dur / N);
        vals.push(v);
      }
    }
    if (vals.length < 3) return null;
    vals.sort((x, y) => x - y);
    const med = vals[Math.floor(vals.length / 2)] * s * (model.parent ? 1 : 1);
    return med > 0.2 && med < 12 ? med : null;
  }

  // 1コマ：st = {speed, grounded, vy, run, still, airT}
  update(dt, st) {
    this.t += dt;
    const sp = st.speed;
    if (this.kind === 'glb') return this.updateGLB(dt, st);
    const P = this.doll.parts;
    // 歩きの一巡の長さ（m）：速いほど大股・回転も速い。道のりで進めるので足は滑らない
    const cycle = 1.05 + 0.2 * Math.min(sp, 7);
    if (st.grounded && sp > 0.05) this.phase = (this.phase + (sp * dt) / cycle) % 1;
    else if (sp <= 0.05) this.phase += ((this.phase > 0.5 ? 1 : 0.5) - this.phase) * damp(6, dt); // 止まったら足をそろえる
    this.frame = Math.floor((this.phase * 4) % 4);
    const run = clamp((sp - 3.0) / 3.5, 0, 1);
    const amp = clamp(sp / 3.2, 0, 1) * (0.55 + 0.3 * run);
    const s = Math.sin(this.phase * Math.PI * 2);
    const c = Math.cos(this.phase * Math.PI * 2);
    let hipL = s * amp, hipR = -s * amp;
    let kneeL = Math.max(0, -c) * amp * (1.1 + run), kneeR = Math.max(0, c) * amp * (1.1 + run);
    let armL = -s * amp * 0.8, armR = s * amp * 0.8;
    let bob = st.grounded ? Math.abs(c) * 0.03 * clamp(sp / 3, 0, 1.3) : 0;
    if (!st.grounded) { // 跳んでいる：膝を少し曲げ、腕を少し上げる
      hipL = 0.45; hipR = -0.15; kneeL = 0.7; kneeR = 0.35; armL = -0.6; armR = -0.5; bob = 0;
    }
    if (st.landed) this.land = 1;
    this.land = Math.max(0, this.land - dt / 0.18);
    const k = st.still ? 1 : damp(18, dt);
    const lerp = (o, v) => o + (v - o) * k;
    P.legL.hip.rotation.x = lerp(P.legL.hip.rotation.x, -hipL);
    P.legR.hip.rotation.x = lerp(P.legR.hip.rotation.x, -hipR);
    P.legL.knee.rotation.x = lerp(P.legL.knee.rotation.x, kneeL);
    P.legR.knee.rotation.x = lerp(P.legR.knee.rotation.x, kneeR);
    P.armL.rotation.x = lerp(P.armL.rotation.x, -armL - run * 0.2);
    P.armR.rotation.x = lerp(P.armR.rotation.x, -armR - run * 0.2);
    P.armL.rotation.z = -0.06 - run * 0.1; P.armR.rotation.z = 0.06 + run * 0.1;
    this.lean += ((run * 0.16 + clamp(sp / 4, 0, 1) * 0.04) - this.lean) * damp(8, dt);
    P.body.rotation.x = this.lean;
    P.body.position.y = bob - this.land * 0.06;
    P.body.scale.y = 1 - this.land * 0.05;
  }

  updateGLB(dt, st) {
    const A = this.actions, N = this.natural;
    const sp = st.speed;
    // 待つ⇄歩く⇄走るの重み（1次元）
    let wI = 0, wW = 0, wR = 0;
    if (sp < 0.15) wI = 1;
    else if (sp < N.walk) { const u = clamp((sp - 0.15) / Math.max(0.1, N.walk * 0.6 - 0.15), 0, 1); wI = 1 - u; wW = u; }
    else if (sp < N.run) { const u = clamp((sp - N.walk) / Math.max(0.1, N.run - N.walk), 0, 1); wW = 1 - u; wR = u; }
    else wR = 1;
    if (!A.idle) { wW += wI; wI = 0; }
    // 歩く・走るは同じ一巡（位相）で進める：一巡の時間を重みで混ぜ、速さに合わせる
    const dW = this.clips.walk.duration, dR = this.clips.run.duration;
    const stepW = N.walk * dW, stepR = N.run * dR; // 一巡で進む m
    const stride = wW + wR > 0 ? (stepW * wW + stepR * wR) / (wW + wR) : stepW;
    if (sp > 0.05 && st.grounded) this.phase = (this.phase + (sp * dt) / stride) % 1;
    this.frame = Math.floor((this.phase * 4) % 4);
    const air = !st.grounded && A.jump;
    this.airW = clamp((this.airW ?? 0) + (air ? dt / 0.12 : -dt / 0.15), 0, 1);
    const aw = this.airW;
    const k = st.still ? 1 : damp(12, dt);
    this.w = this.w || { i: 1, w: 0, r: 0 };
    this.w.i += (wI - this.w.i) * k; this.w.w += (wW - this.w.w) * k; this.w.r += (wR - this.w.r) * k;
    if (A.idle) { A.idle.setEffectiveWeight(this.w.i * (1 - aw)); A.idle.time = (A.idle.time + dt) % this.clips.idle.duration; }
    A.walk.setEffectiveWeight(this.w.w * (1 - aw)); A.walk.time = this.phase * dW;
    if (A.run !== A.walk) { A.run.setEffectiveWeight(this.w.r * (1 - aw)); A.run.time = this.phase * dR; } else A.walk.setEffectiveWeight((this.w.w + this.w.r) * (1 - aw));
    if (A.jump) {
      A.jump.setEffectiveWeight(aw);
      const d = this.clips.jump.duration;
      if (air) A.jump.time = clamp(st.airT / 0.58, 0, 1) * d * 0.95; else A.jump.time = 0;
    }
    this.mixer.update(0);
    // 跳ぶクリップが無い時：空中で脚を少したたむ（体の横の軸のまわりに、太ももを前へ・膝を後ろへ）。骨の向きによらない回し方
    const tuck = A.jump ? 0 : clamp((this.tuck ?? 0) + (st.grounded ? -dt / 0.12 : dt / 0.15), 0, 1);
    this.tuck = tuck;
    if (tuck > 0.001) {
      if (!this.legs) {
        this.legs = { up: [], knee: [] };
        this.model.traverse((o) => { if (!o.isBone) return; if (/upleg|thigh/i.test(o.name)) this.legs.up.push(o); else if (/(^|[^a-z])(left|right)?_?leg$|calf|shin|knee/i.test(o.name)) this.legs.knee.push(o); });
      }
      const T = this.T;
      this.model.updateMatrixWorld(true);
      const mq = this.model.getWorldQuaternion(new T.Quaternion());
      const axis = new T.Vector3(1, 0, 0).applyQuaternion(mq);
      const rot = (b, ang) => {
        const pq = b.parent.getWorldQuaternion(new T.Quaternion());
        const R = new T.Quaternion().setFromAxisAngle(axis, ang);
        const q = pq.clone().invert().multiply(R).multiply(pq);
        b.quaternion.premultiply(q);
      };
      const e = tuck * tuck * (3 - 2 * tuck);
      for (const b of this.legs.up) rot(b, -0.75 * e);
      for (const b of this.legs.knee) rot(b, 1.2 * e);
    }
  }

  // 足元の影：地面の高さと傾きに沿わせる。hAbove＝地面からの高さ
  placeShadow(x, gy, z, nrm, hAbove) {
    const sh = this.shadow;
    sh.position.set(x, gy + 0.03, z);
    const T = this.T;
    sh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(nrm[0], nrm[1], nrm[2]));
    const k = clamp(1 - hAbove / 1.6, 0.45, 1);
    sh.scale.setScalar(k * (1 + this.land * 0.25));
    sh.material.opacity = 0.35 + 0.65 * k;
  }
}
