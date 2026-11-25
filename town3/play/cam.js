// 区間3・担当B：カメラ（三人称＝主人公の周りを回る・一人称＝目の高さ）。2026-11-24。
// 三人称の既定は「少し高めの斜め上から見下ろす」（区間1の寄りの高さ）。ドラッグで 360°、上下は範囲内、ホイールで寄る・引く。
// 主人公→カメラの線が箱に当たったら手前に寄せる（壁や建物の中に入らない）。地面の下にも入らない。
// 動きを減らす設定・claice-motion=off：遅れずにぴったり付く（なめらかに追わない）、揺れなし、視点の切り替えは瞬間。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class CamRig {
  constructor(THREE, camera, world, o = {}) {
    this.T = THREE; this.cam = camera; this.world = world;
    this.yaw = o.yaw ?? 0; // 0＝カメラは主人公の +Z 側（元の絵と同じく奥＝−Z を見る）
    this.pitch = o.pitch ?? 0.52; // 見下ろす角（rad）。約30°
    this.dist = o.dist ?? 10.5; // 主人公の胸からの距離（カメラの高さ 約6.5m・見下ろし 約30°＝区間1の寄りの高さを m に直した値）
    this.minPitch = o.minPitch ?? 0.06;
    this.maxPitch = o.maxPitch ?? 1.25;
    this.minDist = o.minDist ?? 2.8;
    this.maxDist = o.maxDist ?? 22;
    this.lookH = o.lookH ?? 1.25; // 主人公の足元から見る点の高さ
    this.eyeH = o.eyeH ?? 1.6;
    this.margin = o.margin ?? 0.3; // カメラの周りに空ける幅（近くの面が箱にめり込まない）
    this.view = 'third';
    this.fpYaw = Math.PI; this.fpPitch = -0.05;
    this.target = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.effDist = this.dist; // 当たりで縮めた距離（なめらか）
    this.groundRef = 0; // 跳んでもカメラは上下に揺れない（足元の地面の高さを追う）
    this.blend = 1; // 視点を変える時の移り（0→1）
    this.from = null;
    this.inited = false;
    this.boxes = [];
    this.refresh();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  refresh() {
    const all = (this.world.colliders || []).map((b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]);
    this.allBoxes = all;
    // 細い物（木の幹・街灯の柱：幅 1.2m 未満）はカメラを手前に引き寄せない（幹の後ろを通るたびに寄ると見づらい）。
    // ただしカメラがその中に入る時だけは手前へ（thin で見る）
    this.boxes = all.filter((b) => b[3] - b[0] >= 1.2 || b[5] - b[2] >= 1.2);
    this.thin = all.filter((b) => b[3] - b[0] < 1.2 && b[5] - b[2] < 1.2);
  }

  thinPass(ax, ay, az, dx, dy, dz, E, L, growing) {
    const m = this.margin;
    for (let it = 0; it < 3; it++) {
      let changed = false;
      for (const b of this.thin) {
        let t0 = -1e9, t1 = 1e9, ok = true;
        const d0 = Math.hypot(Math.max(b[0] - ax, 0, ax - b[3]), Math.max(b[1] - ay, 0, ay - b[4]), Math.max(b[2] - az, 0, az - b[5]));
        if (d0 < 1e-3) continue;
        let mm = Math.min(m, d0 * 0.9);
        if (ax > b[0] - mm && ax < b[3] + mm && ay > b[1] - mm && ay < b[4] + mm && az > b[2] - mm && az < b[5] + mm) mm = 0;
        for (const [o, d, lo, hi] of [[ax, dx, b[0] - mm, b[3] + mm], [ay, dy, b[1] - mm, b[4] + mm], [az, dz, b[2] - mm, b[5] + mm]]) {
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
          let ta = (lo - o) / d, tb = (hi - o) / d;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 > 0 && t0 < E && t1 > E) { E = growing && t1 + 0.01 <= L ? t1 + 0.01 : t0; changed = true; }
      }
      if (!changed) break;
    }
    return E;
  }

  // 細い物：カメラの位置 L がその（広げた）箱の中に入るなら、入口まで縮める
  thinClamp(ax, ay, az, dx, dy, dz, L, m) {
    for (let it = 0; it < 3; it++) {
      let changed = false;
      for (const b of this.thin) {
        let t0 = -1e9, t1 = 1e9, ok = true;
        const d0 = Math.hypot(Math.max(b[0] - ax, 0, ax - b[3]), Math.max(b[1] - ay, 0, ay - b[4]), Math.max(b[2] - az, 0, az - b[5]));
        if (d0 < 1e-3) continue;
        let mm = Math.min(m, d0 * 0.9);
        if (ax > b[0] - mm && ax < b[3] + mm && ay > b[1] - mm && ay < b[4] + mm && az > b[2] - mm && az < b[5] + mm) mm = 0;
        for (const [o, d, lo, hi] of [[ax, dx, b[0] - mm, b[3] + mm], [ay, dy, b[1] - mm, b[4] + mm], [az, dz, b[2] - mm, b[5] + mm]]) {
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
          let ta = (lo - o) / d, tb = (hi - o) / d;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 > 0 && t0 < L && t1 > L) { L = t0; changed = true; }
      }
      if (!changed) break;
    }
    return L;
  }

  rotate(dx, dy) {
    if (this.view === 'first') {
      this.fpYaw = wrap(this.fpYaw - dx * 0.0042);
      this.fpPitch = clamp(this.fpPitch - dy * 0.0036, -1.05, 0.9);
    } else {
      this.yaw = wrap(this.yaw - dx * 0.0062);
      this.pitch = clamp(this.pitch + dy * 0.0042, this.minPitch, this.maxPitch);
    }
  }

  zoom(k) { this.dist = clamp(this.dist * k, this.minDist, this.maxDist); }

  // 歩く向きの基準（前＝見ている向きの水平）。[fx, fz]
  forward() {
    if (this.view === 'first') return [Math.sin(this.fpYaw), Math.cos(this.fpYaw)];
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }

  setView(v, still) {
    if (v === this.view) return;
    this.from = { pos: this.cam.position.clone(), quat: this.cam.quaternion.clone() };
    if (v === 'first') {
      this.fpYaw = wrap(this.yaw + Math.PI); // 今の向きのまま目の高さへ
      this.fpPitch = -0.08;
    } else {
      this.yaw = wrap(this.fpYaw - Math.PI);
    }
    this.view = v;
    this.blend = still ? 1 : 0;
  }

  // 線分 a→b（長さ L・向き d）が、広げた箱に最初に当たる所（0..L、当たらなければ L）
  rayBoxes(ax, ay, az, dx, dy, dz, L, m, list = this.boxes) {
    let best = L;
    for (const b of list) {
      // 始まりが広げた箱の中（主人公が壁に寄っている時）は、その箱だけ余白を「始まりまでの距離」まで細くする（無視はしない）
      const ox = Math.max(b[0] - ax, 0, ax - b[3]), oy = Math.max(b[1] - ay, 0, ay - b[4]), oz = Math.max(b[2] - az, 0, az - b[5]);
      const d0 = Math.hypot(ox, oy, oz);
      if (d0 < 1e-3) continue; // 始まりが箱そのものの中
      let mm = Math.min(m, d0 * 0.9);
      if (ax > b[0] - mm && ax < b[3] + mm && ay > b[1] - mm && ay < b[4] + mm && az > b[2] - mm && az < b[5] + mm) mm = 0; // 角の四角い余白の中
      const x0 = b[0] - mm, y0 = b[1] - mm, z0 = b[2] - mm, x1 = b[3] + mm, y1 = b[4] + mm, z1 = b[5] + mm;
      let t0 = 0, t1 = best;
      const s = [[ax, dx, x0, x1], [ay, dy, y0, y1], [az, dz, z0, z1]];
      let ok = true;
      for (const [o, d, lo, hi] of s) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) best = t0;
    }
    return best;
  }

  // 地面の下に入らない：線の上を見て、地面＋余白より下になる手前まで
  rayGround(ax, ay, az, dx, dy, dz, L) {
    const W = this.world;
    if (!W.heightAt) return L;
    const n = Math.max(6, Math.ceil(L / 0.5));
    for (let i = 1; i <= n; i++) {
      const t = (L * i) / n;
      const x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
      if (y < W.heightAt(x, z) + 0.35) return Math.max(0, (L * (i - 1)) / n);
    }
    return L;
  }

  // 主人公の足元 hp（Vector3 か {x,y,z}）・地面に着いているか。still＝動きを減らす
  update(dt, hp, grounded, still, snap) {
    const T = this.T;
    // 見る点：跳んでいる間は跳ぶ前の地面の高さ（揺れない）。着地・段で上下したらなめらかに
    if (grounded || !this.inited) this.groundRef = still || snap || !this.inited ? hp.y : this.groundRef + (hp.y - this.groundRef) * damp(10, dt);
    else if (hp.y < this.groundRef) this.groundRef = hp.y; // 落ちる時は付いていく
    const want = new T.Vector3(hp.x, this.groundRef + this.lookH, hp.z);
    if (!this.inited || still || snap) this.target.copy(want);
    else {
      const k = damp(9, dt);
      this.target.x += (want.x - this.target.x) * k;
      this.target.z += (want.z - this.target.z) * k;
      this.target.y += (want.y - this.target.y) * damp(7, dt);
      // 離れすぎない（速く走っても主人公が画面の外へ出ない）
      const ex = want.x - this.target.x, ez = want.z - this.target.z, e = Math.hypot(ex, ez);
      if (e > 1.2) { this.target.x += ex * (1 - 1.2 / e); this.target.z += ez * (1 - 1.2 / e); }
      // 遅れて付いてくる見る点が、建物の角を近道して箱に入らないように（主人公から見る点までの線が箱に当たったら手前へ）
      const tx = this.target.x - want.x, ty = this.target.y - want.y, tz = this.target.z - want.z, tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-4) {
        const h = this.rayBoxes(want.x, want.y, want.z, tx / tl, ty / tl, tz / tl, tl, 0.25, this.allBoxes);
        if (h < tl) { const k = Math.max(0, h - 0.02) / tl; this.target.set(want.x + tx * k, want.y + ty * k, want.z + tz * k); }
      }
    }
    let pos, look;
    if (this.view === 'first') {
      // 目は足元そのまま（跳ぶと目も上がる：自分の体の動き）
      pos = new T.Vector3(hp.x, hp.y + this.eyeH, hp.z);
      const cp = Math.cos(this.fpPitch);
      look = new T.Vector3(pos.x + Math.sin(this.fpYaw) * cp, pos.y + Math.sin(this.fpPitch), pos.z + Math.cos(this.fpYaw) * cp);
      this.effDist = this.dist;
    } else {
      const a = this.target;
      // 後ろが壁で近すぎる時は、上から見下ろす向きへ逃がす（その時だけ。本人の上下の角は変えない）
      let pitch = this.pitch, dx, dy, dz, L;
      for (let k = 0; k < 8; k++) {
        const cp = Math.cos(pitch);
        dx = Math.sin(this.yaw) * cp; dy = Math.sin(pitch); dz = Math.cos(this.yaw) * cp;
        L = this.rayBoxes(a.x, a.y, a.z, dx, dy, dz, this.dist, this.margin);
        L = Math.min(L, this.rayGround(a.x, a.y, a.z, dx, dy, dz, L));
        L = this.thinClamp(a.x, a.y, a.z, dx, dy, dz, L, this.margin);
        if (L >= Math.min(this.dist, 1.6) || pitch >= 1.45) break;
        pitch = Math.min(1.45, pitch + 0.16);
      }
      this.pitchEff = pitch;
      L = Math.max(0.12, L - 0.05);
      // 遮られたらすぐ寄せる。開けたらゆっくり戻す
      const growing = !(L < this.effDist || still || snap || !this.inited);
      if (!growing) this.effDist = L;
      else this.effDist += (L - this.effDist) * damp(3.5, dt);
      // 細い物の中に止まらない：戻る途中なら向こう側へ抜け、そうでなければ手前に
      this.effDist = this.thinPass(a.x, a.y, a.z, dx, dy, dz, this.effDist, L, growing);
      pos = new T.Vector3(a.x + dx * this.effDist, a.y + dy * this.effDist, a.z + dz * this.effDist);
      look = a.clone();
    }
    this._m.lookAt(pos, look, this._up);
    const q = this._q.setFromRotationMatrix(this._m);
    if (this.blend < 1 && this.from) {
      this.blend = Math.min(1, this.blend + dt / 0.4);
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      this.cam.position.copy(this.from.pos).lerp(pos, e);
      this.cam.quaternion.copy(this.from.quat).slerp(q, e);
    } else {
      this.cam.position.copy(pos);
      this.cam.quaternion.copy(q);
    }
    this.camPos.copy(pos); this.lookAt.copy(look);
    this.cam.updateMatrixWorld(true);
    this.inited = true;
  }

  // 今の姿勢（組み立て側が、入れ替わりの後に降りてくる行き先に使う）
  goal(hp) {
    const T = this.T;
    const a = new T.Vector3(hp.x, hp.y + this.lookH, hp.z);
    const cp = Math.cos(this.pitch);
    const pos = new T.Vector3(a.x + Math.sin(this.yaw) * cp * this.dist, a.y + Math.sin(this.pitch) * this.dist, a.z + Math.cos(this.yaw) * cp * this.dist);
    const m = new T.Matrix4().lookAt(pos, a, this._up);
    return { pos, target: a, quat: new T.Quaternion().setFromRotationMatrix(m) };
  }

  // 調べる用：点が箱の中か（余白なし）
  insideBox(p) {
    for (const b of this.allBoxes) if (p.x > b[0] && p.x < b[3] && p.y > b[1] && p.y < b[4] && p.z > b[2] && p.z < b[5]) return true;
    return false;
  }
}
