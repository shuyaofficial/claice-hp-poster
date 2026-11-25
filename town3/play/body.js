// 区間3・担当B：主人公の体（カプセルの当たり・壁に沿って滑る・段差・重力・ジャンプ）。2026-11-24。
// 座標は three の (X, 高さ, Z)。1単位 ≒ 1m。足元の点 pos を持つ。
// 壁＝world.colliders（Box3）と、歩けない所（world.isWalkable が false：海・世界の端）。
// 箱は「足元＋段の高さ」より高い物だけを壁として扱い、低い物（花壇・段）は上に乗れる。

const EPS = 1e-6;

export class Body {
  constructor(world, o = {}) {
    this.world = world;
    this.r = o.radius ?? 0.35;
    this.h = o.height ?? 1.7;
    this.stepH = o.step ?? 0.56; // 歩いて上がれる段の高さ（A の街の花壇 0.5〜0.55・ベンチ 0.45 は「乗れる低い台」なので上がれる高さに）
    this.g = o.gravity ?? 17.8; // ジャンプ 0.58 秒・高さ 0.75
    this.jumpV = o.jumpV ?? 5.17;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.grounded = true;
    this.lastGroundY = 0;
    this.touch = 0; // このコマで壁に触れた回数（調べる用）
    this.refresh();
  }

  // 箱の一覧を速い形（平らな配列）にしておく。world.colliders が変わったら呼ぶ
  refresh() {
    const cs = this.world.colliders || [];
    this.boxes = cs.map((b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]);
  }

  place(x, z, y) {
    this.pos.x = x; this.pos.z = z;
    this.pos.y = y ?? this.groundAt(x, z, 1e9);
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.grounded = true;
    this.lastGroundY = this.pos.y;
  }

  // 地面の高さ（その足元で乗れる一番高い所）。feetY＋段 より高い箱の上には乗らない
  groundAt(x, z, feetY) {
    let g = this.world.heightAt ? this.world.heightAt(x, z) : 0;
    const rr = this.r * 0.6; // 足の裏の広さ（ふちに半分かかっていれば乗る）
    const lim = feetY + this.stepH;
    for (const b of this.boxes) {
      if (b[4] > lim || b[4] <= g) continue;
      if (x + rr < b[0] || x - rr > b[3] || z + rr < b[2] || z - rr > b[5]) continue;
      g = b[4];
    }
    return g;
  }

  // 円（足元 x,z・半径 r）が、海・世界の端・高すぎる台（heightAt が 足元＋段 より高い：花壇・ベンチ）にかかっていないか
  // 段として上がれる高さの上限：地面にいる時は 足元＋段、跳んでいる時は 足元＋0.1（跳び越えた物にだけ乗れる）
  climb(feetY) { return feetY + (this.grounded ? this.stepH : 0.1); }

  walkableCircle(x, z, feetY = this.pos.y) {
    const W = this.world, lim = this.climb(feetY);
    const ok = (px, pz) => (!W.isWalkable || W.isWalkable(px, pz)) && (!W.heightAt || W.heightAt(px, pz) <= lim);
    if (!ok(x, z)) return false;
    const r = this.r * 0.95;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (!ok(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false;
    }
    return true;
  }

  // 歩けない所の向き（押し戻す向き）を、まわりを見て決める
  edgeNormal(x, z, feetY = this.pos.y) {
    const W = this.world, lim = this.climb(feetY);
    let nx = 0, nz = 0;
    const r = this.r * 1.3;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const px = x + c * r, pz = z + s * r;
      if ((W.isWalkable && !W.isWalkable(px, pz)) || (W.heightAt && W.heightAt(px, pz) > lim)) { nx -= c; nz -= s; }
    }
    const L = Math.hypot(nx, nz);
    return L > EPS ? [nx / L, nz / L] : null;
  }

  // 箱から円を押し出す（数回くり返して角・入り隅でも詰まらない）。速さの壁向きの分を消す
  resolveBoxes(p, v) {
    const r = this.r, head = p.y + this.h - 0.05, lim = this.climb(p.y);
    let hit = 0;
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const b of this.boxes) {
        if (b[4] <= lim || b[1] >= head) continue; // 乗れる低い箱・頭より上の箱は壁ではない
        if (p.x < b[0] - r || p.x > b[3] + r || p.z < b[2] - r || p.z > b[5] + r) continue;
        const cx = Math.min(Math.max(p.x, b[0]), b[3]);
        const cz = Math.min(Math.max(p.z, b[2]), b[5]);
        let dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        let nx, nz, push;
        if (d2 > EPS * EPS) {
          const d = Math.sqrt(d2);
          nx = dx / d; nz = dz / d; push = r - d;
        } else {
          // 真ん中が箱の中：一番近い面から外へ
          const dl = p.x - b[0], dr = b[3] - p.x, dn = p.z - b[2], df = b[5] - p.z;
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) { nx = -1; nz = 0; push = dl + r; } else if (m === dr) { nx = 1; nz = 0; push = dr + r; } else if (m === dn) { nx = 0; nz = -1; push = dn + r; } else { nx = 0; nz = 1; push = df + r; }
        }
        p.x += nx * (push + 1e-4); p.z += nz * (push + 1e-4);
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) {
          v.x -= nx * vn; v.z -= nz * vn;
          // 細い物（街灯の柱・木の幹）や角のすぐ近くに正面からぶつかった時は、近い方の端へ少し逃がす（真正面でも止まらず回り込む）
          if (Math.abs(nx) + Math.abs(nz) > 0.999) {
            const tx = -nz, tz = nx; // 面に沿う向き
            const lo = nx !== 0 ? b[2] : b[0], hi = nx !== 0 ? b[5] : b[3], c = nx !== 0 ? p.z : p.x;
            const dLo = c - lo, dHi = hi - c; // 端までの距離（面に沿って）
            const dEdge = Math.min(dLo, dHi);
            const vt = v.x * tx + v.z * tz;
            if (dEdge < r + 0.45 && Math.abs(vt) < -vn * 0.5) {
              const sgn = (dHi < dLo ? 1 : -1) * (nx !== 0 ? 1 : 1);
              const k = -vn * 0.85 * (1 - dEdge / (r + 0.45) * 0.5);
              // 沿う向きの + は tx,tz。端 hi の方が近ければ +（hi は lo より大きい座標）へ
              const dir = (nx !== 0 ? (sgn > 0 ? 1 : -1) * Math.sign(tz || 1) : (sgn > 0 ? 1 : -1) * Math.sign(tx || 1));
              v.x += tx * k * dir; v.z += tz * k * dir;
            }
          }
        }
        moved = true; hit++;
      }
      if (!moved) break;
    }
    return hit;
  }

  // 頭が上の箱に当たったら上向きの速さを消す
  ceiling(p, v) {
    if (v.y <= 0) return;
    const r = this.r * 0.7, head = p.y + this.h;
    for (const b of this.boxes) {
      if (b[1] < p.y + this.h * 0.5 || b[1] > head) continue;
      if (p.x + r < b[0] || p.x - r > b[3] || p.z + r < b[2] || p.z - r > b[5]) continue;
      p.y = b[1] - this.h; v.y = 0; return;
    }
  }

  jump() {
    if (!this.grounded) return false;
    this.vel.y = this.jumpV;
    this.grounded = false;
    return true;
  }

  // dt 秒すすめる。vel.x / vel.z は呼ぶ側が決めた（なめらかにした）水平の速さ
  step(dt) {
    this.touch = 0;
    const sp = Math.hypot(this.vel.x, this.vel.z) * dt + Math.abs(this.vel.y) * dt;
    const n = Math.min(24, Math.max(1, Math.ceil(sp / (this.r * 0.4)), Math.ceil(dt / (1 / 60))));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.sub(h);
  }

  sub(dt) {
    const p = this.pos, v = this.vel;
    const ox = p.x, oz = p.z;
    // 縦
    if (!this.grounded) v.y -= this.g * dt;
    p.y += v.y * dt;
    // 横
    p.x += v.x * dt; p.z += v.z * dt;
    this.touch += this.resolveBoxes(p, v);
    // 海・世界の端：かかったら、法線の向きの分を消して滑らせる
    if (!this.walkableCircle(p.x, p.z) && this.walkableCircle(ox, oz)) { // 元の所も歩けない時（置かれた所が悪い）は、抜け出せるよう動かす
      this.touch++;
      const nrm = this.edgeNormal(p.x, p.z);
      let ok = false;
      if (nrm) {
        const dx = p.x - ox, dz = p.z - oz;
        const dn = dx * nrm[0] + dz * nrm[1];
        if (dn < 0) {
          const tx = ox + dx - nrm[0] * dn, tz = oz + dz - nrm[1] * dn;
          if (this.walkableCircle(tx, tz)) { p.x = tx; p.z = tz; ok = true; }
        }
        const vn = v.x * nrm[0] + v.z * nrm[1];
        if (vn < 0) { v.x -= nrm[0] * vn; v.z -= nrm[1] * vn; }
      }
      if (!ok) {
        if (this.walkableCircle(p.x, oz)) { p.z = oz; } else if (this.walkableCircle(ox, p.z)) { p.x = ox; } else { p.x = ox; p.z = oz; }
      }
      this.resolveBoxes(p, v);
    }
    this.ceiling(p, v);
    // 地面
    const g = this.groundAt(p.x, p.z, p.y);
    if (this.grounded) {
      if (g >= p.y - this.stepH && g <= p.y + this.stepH) { p.y = g; v.y = 0; } // 段を上がる・下りる（くっつく）
      else if (g < p.y) { this.grounded = false; } // 高い所から落ちる
      else { p.y = g; }
    } else if (p.y <= g && v.y <= 0) {
      p.y = g; v.y = 0; this.grounded = true;
    }
    if (this.grounded) this.lastGroundY = p.y;
  }

  // 調べる用：円がどれだけ壁の箱にめり込んでいるか（0 なら無し）と、真ん中が箱の中か
  penetration() {
    const p = this.pos, r = this.r, lim = this.climb(p.y), head = p.y + this.h - 0.05;
    let worst = 0, inside = false;
    for (const b of this.boxes) {
      if (b[4] <= lim || b[1] >= head) continue;
      const cx = Math.min(Math.max(p.x, b[0]), b[3]);
      const cz = Math.min(Math.max(p.z, b[2]), b[5]);
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (p.x > b[0] && p.x < b[3] && p.z > b[2] && p.z < b[5]) { inside = true; worst = Math.max(worst, r); } else worst = Math.max(worst, r - d);
    }
    return { depth: Math.max(0, worst), inside };
  }
}
