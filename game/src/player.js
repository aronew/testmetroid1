// The Seeker: kit-calibrated movement (run, variable jump, dash, wall jump, double jump, grapple)
// and combat (3-hit combo, up/down/air slashes with pogo, charged heavy, bow, spell, heal).
import { MOVE, HERO, NEEDLE, SOUL_MAX, SOUL_PER_HIT, SPELL_COST, HEAL_COST, TILE, PAINTED } from './config.js';
import { SOLID } from './room.js';

const EPS = 0.001;
// attack table: anim, playback speed, first frame, hit frames, cancel frame, damage multiplier, knockback, hitstop
const ATK = {
  a1: { anim: 'Attack1', speed: 1.35, start: 1, hit: [3, 4], cancel: 5, dmg: 1, kb: 7, stop: 0.055, next: 'a2', lunge: 3 },
  a2: { anim: 'Attack2', speed: 1.3, start: 0, hit: [1, 2], cancel: 3, dmg: 1, kb: 7, stop: 0.055, next: 'a3', lunge: 3.5 },
  a3: { anim: 'Attack3', speed: 1.25, start: 1, hit: [5, 6], cancel: 8, dmg: 1.6, kb: 13, stop: 0.11, next: null, lunge: 9, big: true },
  air: { anim: 'JumpAttack', speed: 1.4, start: 1, hit: [3, 4], cancel: 6, dmg: 1, kb: 7, stop: 0.055 },
  up: { anim: 'UpAttack', speed: 1.4, start: 1, hit: [3, 4], cancel: 6, dmg: 1, kb: 5, stop: 0.055, dir: 'up' },
  down: { anim: 'DownAttack', speed: 1.5, start: 1, hit: [3, 4], cancel: 5, dmg: 1, kb: 4, stop: 0.05, dir: 'down' },
  heavy: { anim: 'HeavyAttack', speed: 1.1, start: 5, hit: [6, 7, 8], cancel: 10, dmg: 2.6, kb: 18, stop: 0.14, big: true, lunge: 5 },
};

export class Player {
  constructor(game) {
    this.g = game; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.w = HERO.w; this.h = HERO.h; this.face = 1;
    this.onGround = false; this.coyote = 0; this.jumpHold = 0; this.jumping = false; this.airJumps = 0; this.canDash = true;
    this.dashT = 0; this.dashCd = 0; this.dashDir = 1; this.wall = 0; this.wjLock = 0; this.wjDir = 0;
    this.atk = null; this.atkT = 0; this.atkFrame = 0; this.atkHit = null; this.comboT = 0; this.chargeT = 0; this.charging = false;
    this.invul = 0; this.hurtT = 0; this.dead = false; this.deadT = 0; this.control = true;
    this.anim = 'Idle'; this.animT = 0; this.frame = 0; this.fx = []; this.trail = [];
    this.grap = null; this.bowT = -1; this.castT = -1; this.castKind = null; this.healT = 0; this.sitting = false;
    this.safe = { x: 0, y: 0 }; this.wallHold = 0; this.jumpT = 0; this.animSpeed = 1; this.animDone = false; this.squash = 0; this.landT = 0; this.px = 0; this.py = 0; this.flashT = 0; this.stepT = 0;
  }
  get save() { return this.g.save; }
  has(a) { return !!this.save.abilities[a]; }
  get needle() { return NEEDLE[Math.min(4, this.save.needle)]; }
  place(x, y) { this.x = x; this.y = y; this.px = x; this.py = y; this.vx = this.vy = 0; const g = this.g; if (g.room && g.standable && g.standable(Math.floor(x), Math.floor(y + 0.05))) this.safe = { x: Math.floor(x) + 0.5, y: Math.floor(y + 0.05) }; }

  // ------------------------------------------------------------ physics helpers
  // does the whole body fit at (x, y)?
  _fits(x, y) { const r = this.g.room, hw = this.w / 2; for (let ty = Math.floor(y + EPS); ty <= Math.floor(y + this.h - EPS); ty++) for (let tx = Math.floor(x - hw + EPS); tx <= Math.floor(x + hw - EPS); tx++) if (r.solid(tx, ty)) return false; return true; }
  _moveX(dx) {
    const r = this.g.room, ox = this.x; this.x += dx; const hw = this.w / 2; let hit = 0;
    const y0 = Math.floor(this.y + EPS), y1 = Math.floor(this.y + this.h - EPS);
    if (dx > 0) { const tx = Math.floor(this.x + hw); for (let ty = y0; ty <= y1; ty++) if (r.solid(tx, ty)) { this.x = tx - hw - EPS; hit = 1; break; } }
    else if (dx < 0) { const tx = Math.floor(this.x - hw); for (let ty = y0; ty <= y1; ty++) if (r.solid(tx, ty)) { this.x = tx + 1 + hw + EPS; hit = -1; break; } }
    // corner correction in the air: clipping a ledge corner with the feet, or a tunnel lip with the head, by a
    // hair no longer stops you dead; the body slips up (or down) past it, as long as it fits there
    if (hit && !this.onGround && this.dashT <= 0) { const nx = ox + dx, tx = hit > 0 ? Math.floor(this.x + hw + 2 * EPS) : Math.floor(this.x - hw - 2 * EPS);
      // feet just below a ledge top: step up onto the ledge (feet over it, standing on its top)
      const lt = Math.floor(this.y + EPS) + 1;
      if (this.vy <= 4 && lt - this.y <= 0.32 && r.solid(tx, lt - 1) && !r.solid(tx, lt)) { const xm = hit > 0 ? Math.max(nx, tx - 0.1) : Math.min(nx, tx + 1.1); if (this._fits(xm, lt + EPS)) { this.x = xm; this.y = lt + EPS; this.vy = Math.max(0, this.vy); return 0; } }
      // head just under a tunnel lip: duck under it
      for (const off of [0.08, 0.16, 0.24, 0.32]) if (this._fits(nx, this.y - off) && this._fits(ox, this.y - off) && !this._grounded()) { this.y -= off; this.x = nx; return 0; } }
    return hit;
  }
  _moveY(dy) {
    const r = this.g.room; this.y += dy; const hw = this.w / 2; let hit = 0;
    const x0 = Math.floor(this.x - hw + EPS), x1 = Math.floor(this.x + hw - EPS), f0 = Math.floor(this.x - MOVE.foot), f1 = Math.floor(this.x + MOVE.foot);
    if (dy < 0) { const ty = Math.floor(this.y); for (let tx = f0; tx <= f1; tx++) if (r.solid(tx, ty)) { this.y = ty + 1; hit = -1; break; } }
    else if (dy > 0) { const ty = Math.floor(this.y + this.h); for (let tx = x0; tx <= x1; tx++) if (r.solid(tx, ty)) { hit = 1; break; }
      // corner correction going up: if the head just clips the edge of an opening, slide sideways into it
      if (hit) { let fixed = false; for (const off of [0.06, 0.12, 0.2, 0.28, 0.4]) { for (const sg of [1, -1]) if (this._fits(this.x + sg * off, this.y) && this._fits(this.x + sg * off, this.y - dy)) { this.x += sg * off; fixed = true; break; } if (fixed) break; } if (fixed) hit = 0; else this.y = ty - this.h - EPS; } }
    return hit;
  }
  _grounded() { const r = this.g.room, ty = Math.floor(this.y - 0.02); for (let tx = Math.floor(this.x - MOVE.foot); tx <= Math.floor(this.x + MOVE.foot); tx++) if (r.solid(tx, ty)) return true; return false; }
  // the body is wider than the feet: if it ends up overlapping a ledge corner, slide it out sideways
  _depen() { const r = this.g.room, hw = this.w / 2, y0 = Math.floor(this.y + EPS), y1 = Math.floor(this.y + this.h - EPS), tl = Math.floor(this.x - hw), tr = Math.floor(this.x + hw); let L = false, Rr = false;
    for (let ty = y0; ty <= y1; ty++) { if (r.solid(tl, ty)) L = true; if (r.solid(tr, ty)) Rr = true; }
    if (L && !Rr) this.x = tl + 1 + hw + EPS; else if (Rr && !L) this.x = tr - hw - EPS; }
  _wallSide() {
    // returns -1/1 if a clingable wall face touches that side at mid-body height
    const r = this.g.room, hw = this.w / 2; const cy = Math.floor(this.y + this.h * 0.55), cy2 = Math.floor(this.y + this.h * 0.15);
    for (const s of [-1, 1]) { const cx = Math.floor(this.x + s * (hw + 0.06)); if (r.canCling(cx, cy, -s) && r.canCling(cx, cy2, -s)) return s; }
    return 0;
  }

  // ------------------------------------------------------------ update (fixed step)
  update(dt) {
    const g = this.g, I = g.input, M = MOVE; this.px = this.x; this.py = this.y;
    this.invul = Math.max(0, this.invul - dt); this.entryShield = Math.max(0, (this.entryShield || 0) - dt); this.dashCd = Math.max(0, this.dashCd - dt); this.comboT = Math.max(0, this.comboT - dt);
    this.flashT = Math.max(0, this.flashT - dt); this.landT = Math.max(0, this.landT - dt); this.squash *= Math.pow(0.0005, dt);
    for (const f of this.fx) f.t += dt; this.fx = this.fx.filter(f => f.t < f.life);
    if (this.dead) { this.deadT += dt; this.vx = 0; this.vy = Math.max(-M.maxFall, this.vy - M.gravity * dt); this._moveY(this.vy * dt); this._anim(dt); return; }
    if (this.sitting) { if (I.pressed.jump || I.pressed.left || I.pressed.right || I.pressed.attack) { this.sitting = false; I.consume('jump'); } this._anim(dt); return; }
    const ctrl = this.control && this.hurtT <= 0 && !g.cutscene;
    const ax = ctrl ? I.axisX : 0, ay = ctrl ? I.axisY : 0;

    if (this.hurtT > 0) this.hurtT -= dt;
    // ---- grapple flight
    if (this.grap) { this._grapple(dt); this._anim(dt); this._afterMove(dt); return; }

    const wasGround = this.onGround; this.onGround = this.vy <= 0 && this._grounded();
    if (this.onGround) { this.coyote = M.coyote; this.airJumps = this.has('doublejump') ? 1 : 0; this.canDash = true; if (!wasGround) this._land(); }
    else this.coyote -= dt;
    this.wall = 0;
    if (!this.onGround && this.has('walljump') && this.dashT <= 0 && this.wjLock <= 0) { const s = this._wallSide(); if (s && (ax === s || this.wallHold > 0)) { this.wall = s; this.wallHold = ax === s ? 0.12 : this.wallHold - dt; } }
    if (!this.wall) this.wallHold = 0;

    const busy = this.bowT >= 0 || this.castT >= 0 || this.healT > 0;
    // ---- dash
    if (ctrl && this.has('dash') && I.buffered('dash') && this.dashCd <= 0 && this.dashT <= 0 && (this.onGround || this.canDash) && !busy) {
      I.consume('dash'); this.dashT = M.dashTime; this.dashCd = M.dashCooldown; this.dashVy = Math.min(this.vy, 6); this.dashDir = this.wall ? -this.wall : (ax || this.face); this.face = this.dashDir;
      if (!this.onGround) this.canDash = false; this.atk = null; this.charging = false; this.jumping = false;
      g.audio.play('dash'); this.spawnFx('VFX_Dust_Dash', this.x, this.y, { flip: this.dashDir < 0 }); g.fx.shake(0.06, 1.5);
    }
    if (this.dashT > 0) {
      this.dashT -= dt; this.vx = this.dashDir * M.dashSpeed; this.vy = 0;
      if (((this.dashT * 120) | 0) % 2 === 0) this.trail.push({ x: this.x, y: this.y, anim: 'Dash', frame: this.frame, face: this.face, t: 0 });
      if (this._moveX(this.vx * dt)) this.dashT = 0;
      if (this.dashT <= 0) { this.vx = this.dashDir * (this.onGround ? M.run : M.airRun); this.vy = this.onGround ? 0 : (this.dashVy || 0); }
      // jump out of a dash keeps the momentum
      if (ctrl && I.buffered('jump') && (this.onGround || this.coyote > 0)) { this.dashT = 0; this._jump(); }
      this._anim(dt); this._afterMove(dt); return;
    }

    // ---- horizontal
    if (this.onGround || this.wall) this.djSlow = false;
    let target = ax * (this.onGround ? M.run : this.djSlow ? M.airRun * M.djumpAir : M.airRun); const atkLock = this.atk && this.onGround && !this.atk.def.dir;
    if (atkLock || busy) target = 0;
    if (this.charging && this.onGround) target = ax * M.run * 0.35;
    if (this.wjLock > 0) { this.wjLock -= dt; target = this.wjDir * M.wjKick; }
    // grapple fling: carry the release speed, easing down to normal air speed; pushing back against it stops it
    if (this.flingT > 0) { this.flingT -= dt; if (this.onGround || this.wall || this.dashT > 0 || ax === -Math.sign(this.flingV)) this.flingT = 0; else { const k = Math.max(0, this.flingT / 0.5); target = Math.sign(this.flingV) * Math.max(M.airRun, Math.abs(this.flingV) * (0.55 + 0.45 * k)); } }
    if (this.hurtT > 0) target = this.vx;
    const acc = this.onGround ? M.groundAccel : M.airAccel; const dv = target - this.vx; this.vx += Math.sign(dv) * Math.min(Math.abs(dv), acc * dt * (Math.abs(target) > 0.1 || this.onGround ? 1 : 0.15));
    if (ax && !atkLock && !busy && this.wjLock <= 0 && !this.atk) this.face = ax;

    // ---- jump
    if (ctrl && I.buffered('jump', M.buffer) && !busy) {
      if (this.onGround || this.coyote > 0) { this._jump(); }
      else if (this.wall) { I.consume('jump'); this.vy = M.wjUp; this.jumpHold = M.jumpHold * 0.55; this.jumpT = 0; this.jumping = true; this.wjDir = -this.wall; this.wjLock = ax === this.wall ? M.wjLock : M.wjLockLong; this.vx = this.wjDir * M.wjKick; this.face = this.wjDir; this.canDash = true; this.airJumps = this.has('doublejump') ? 1 : 0; g.audio.play('jump'); g.parts.burst(this.x + this.wall * 0.3, this.y + 0.6, 5, { c: [0.8, 0.8, 0.9], sp: 3 }); }
      else if (this.airJumps > 0) { I.consume('jump'); this.airJumps--; this.vy = M.djumpSpeed; this.jumpHold = M.djumpHold; this.jumpT = 0; this.jumping = true; this.djSlow = true; this.vx *= M.djumpAir; this.djT = 0; this.atk = null; g.audio.play('djump'); this.spawnFx('VFX_AirJump_Ring', this.x, this.y); this._play('DoubleJump'); g.parts.burst(this.x, this.y, 8, { c: [1, 0.9, 0.7], sp: 4, glow: true }); }
    }
    if (this.jumping) {
      if (this.jumpHold > 0 && (I.down.jump || this.jumpT < M.jumpMinHold)) { this.jumpHold -= dt; this.jumpT += dt; }
      else { if (this.jumpHold > 0 && this.vy > 0) this.vy *= 0.5; this.jumping = false; }
    }
    // ---- gravity
    if (!this.jumping) {
      if (this.wall && this.vy <= 0) { this.vy = Math.max(-M.wallSlideMax, this.vy - M.wallSlideAccel * dt); this.face = -this.wall; if (Math.random() < dt * 14) g.parts.dust(this.x + this.wall * 0.3, this.y + 0.9, 1); }
      else this.vy = Math.max(-M.maxFall, this.vy - M.gravity * dt);
    }
    // ---- actions
    if (ctrl) this._actions(dt, ax, ay);
    if (this.atk) this._attackStep(dt);

    const hx = this._moveX(this.vx * dt); if (hx) this.vx = 0;
    const hy = this._moveY(this.vy * dt); this._depen();
    if (hy > 0) { this.vy = Math.min(this.vy, 0); this.jumping = false; this.jumpHold = 0; }
    if (hy < 0) this.vy = 0;
    this._anim(dt); this._afterMove(dt);
  }
  _jump() {
    const g = this.g; g.input.consume('jump'); this.vy = MOVE.jumpSpeed; this.jumpHold = MOVE.jumpHold; this.jumpT = 0; this.jumping = true; this.coyote = 0; this.onGround = false;
    g.audio.play('jump'); this.spawnFx('VFX_Dust_Jump', this.x, this.y); this.squash = -0.25;
  }
  _land() { const g = this.g; if (this.vy < -9 || this.py - this.y > 0.02) { this.spawnFx('VFX_Dust_Land', this.x, this.y); g.audio.play('land'); this.squash = 0.22; this.landT = 0.08; } }
  _afterMove(dt) {
    const g = this.g, r = g.room;
    for (const t of this.trail) t.t += dt; this.trail = this.trail.filter(t => t.t < 0.22);
    // remember the last safe footing for hazard respawns
    if (this.onGround && this.hurtT <= 0) { const tx = Math.floor(this.x), ty = Math.floor(this.y - 0.5); if (r.cell(tx, ty) === SOLID && !r.hazardAt(tx - 1, ty + 1) && !r.hazardAt(tx + 1, ty + 1) && !r.hazardAt(tx, ty + 1) && (r.solid(tx - 1, ty) || r.solid(tx + 1, ty)) && this.g.standable(tx, ty + 1)) this.safe = { x: tx + 0.5, y: ty + 1 }; }
    // hazards
    const hw = this.w * 0.3;
    for (const [ox, oy] of [[-hw, 0.15], [hw, 0.15], [-hw, this.h * 0.6], [hw, this.h * 0.6], [0, this.h - 0.2]]) { const cx = Math.floor(this.x + ox), cy = Math.floor(this.y + oy); if (r.hazardAt(cx, cy)) { g.hazardHit(cx, cy); break; } }
    if (this.onGround && Math.abs(this.vx) > 4) { this.stepT -= dt; if (this.stepT <= 0) { this.stepT = 0.24; g.audio.play('step'); g.parts.dust(this.x - this.face * 0.2, this.y + 0.05, 1); } }
  }

  // ------------------------------------------------------------ actions
  _actions(dt, ax, ay) {
    const g = this.g, I = g.input, busy = this.bowT >= 0 || this.castT >= 0 || this.healT > 0;
    // grapple
    if (this.has('grapple') && I.buffered('grapple') && !busy) { const h = this._findHook(ax, ay); if (h) { I.consume('grapple'); this.grap = { hook: h, t: 0, phase: 0, sx: this.x, sy: this.y }; this.atk = null; this.charging = false; this.vx = this.vy = 0; this.jumping = false; this.face = h.x >= this.x ? 1 : -1; this._play('Grapple'); g.audio.play('grapple'); return; } }
    // heal (hold)
    if (I.down.heal && this.onGround && !this.atk && this.bowT < 0 && this.castT < 0 && this.save.soul >= HEAL_COST && this.save.hp < this.save.maxHp) {
      if (this.healT <= 0) { this.healT = 0.001; this.spawnFx('VFX_Charge_Gather', this.x, this.y + 0.8); g.audio.play('charge'); }
      this.healT += dt; if (Math.random() < dt * 30) g.parts.rise(this.x + (Math.random() - 0.5) * 0.8, this.y, [1, 0.95, 0.8]);
      if (this.healT > 0.85) { this.healT = 0; this.save.soul -= HEAL_COST; this.save.hp = Math.min(this.save.maxHp, this.save.hp + 1); this.spawnFx('VFX_Power_Burst', this.x, this.y); g.audio.play('heal'); g.fx.flash(0.18, [1, 0.97, 0.85]); this.flashT = 0.2; g.hud.pulse('hp'); }
      return;
    } else if (this.healT > 0) this.healT = 0;
    // spell
    if (this.has('spell') && this.castT < 0 && this.bowT < 0 && !this.atk && I.buffered('cast') && this.save.soul >= SPELL_COST) { I.consume('cast'); this.castT = 0; this.castKind = 'basic'; this.castFired = false; this._play('CastBasic'); g.audio.play('charge'); }
    if (this.castT >= 0) {
      this.castT += dt; this.vx *= this.onGround ? 0 : 1; if (!this.onGround) this.vy = Math.max(this.vy, -3);
      if (!this.castFired && this.frame >= 7) { this.castFired = true; this.save.soul -= SPELL_COST; g.spawnShot('bolt', this.x + this.face * 1.0, this.y + 0.75, this.face); g.audio.play('cast'); g.fx.shake(0.12, 3); this.vx = -this.face * 3; g.fx.flash(0.06, [0.8, 0.9, 1]); }
      if (this.animDone) { this.castT = -1; }
      return;
    }
    // bow
    if (this.has('bow') && this.bowT < 0 && !this.atk && I.buffered('bow')) { I.consume('bow'); this.bowT = 0; this.bowShots = 0; this._play('Bow', 2); }
    if (this.bowT >= 0) {
      this.bowT += dt; if (this.onGround) this.vx = 0;
      const shotFrames = [9, 15, 21]; const idx = shotFrames.indexOf(this.frame);
      if (idx >= 0 && this.bowLast !== this.frame) { this.bowLast = this.frame; g.spawnShot('arrow', this.x + this.face * 0.5, this.y + 13 / 16, this.face); g.audio.play('bow'); this.bowShots++; }
      if (idx < 0) this.bowLast = -1;
      if (this.frame >= 10 && !I.down.bow) { this.bowT = -1; this._play('Idle'); }
      else if (this.animDone) { if (I.down.bow) { this._play('Bow', 16); } else this.bowT = -1; }
      return;
    }
    // melee
    if (I.buffered('attack') && !this.charging) {
      let name = null;
      if (!this.atk || (this.atkFrame >= this.atk.def.cancel)) {
        if (ay > 0) name = 'up'; else if (ay < 0 && !this.onGround) name = 'down'; else if (!this.onGround) name = 'air';
        else if (this.atk && this.atk.def.next && this.comboT > 0) name = this.atk.def.next; else if (this.comboNext && this.comboT > 0) name = this.comboNext; else name = 'a1';
      }
      if (name) { I.consume('attack'); this._startAttack(name); }
    }
    // heavy: hold attack on the ground
    if (I.down.attack && this.onGround && !this.atk) { this.chargeT += dt; if (this.chargeT > 0.28 && !this.charging) { this.charging = true; this._play('HeavyAttack'); g.audio.play('charge'); } }
    else if (!I.down.attack) { if (this.charging) { this.charging = false; if (this.chargeT > 0.62) this._startAttack('heavy'); else this._play('Idle'); } this.chargeT = 0; }
  }
  _startAttack(name) {
    const def = ATK[name]; this.atk = { name, def, fxAnim: def.anim + '_FX' }; this.atkT = 0; this.atkFrame = def.start; this.atkHit = new Set(); this.atkSwung = false;
    this._play(def.anim, def.start, def.speed); this.comboNext = def.next || null; this.charging = false; this.chargeT = 0;
    if (this.onGround && def.lunge && !def.dir) this.vx = this.face * def.lunge;
    this.g.audio.play(def.big ? 'slashBig' : 'slash');
  }
  _attackStep(dt) {
    const g = this.g, a = this.atk, def = a.def; this.atkFrame = this.frame;
    if (def.hit.includes(this.frame)) {
      if (!this.atkSwung) { this.atkSwung = true; if (def.big) g.fx.shake(0.1, 2.5); }
      const box = this._hitBox(a);
      if (box) g.playerHit(box, a, this);
    }
    if (this.animDone) { this.comboT = 0.3; this.atk = null; }
    else if (this.frame >= def.cancel) this.comboT = 0.34;
  }
  _hitBox(a) {
    const m = this.g.assets.anim(a.fxAnim); if (!m || !m.bbox) return null; let u = null;
    for (const f of a.def.hit) { const b = m.bbox[f]; if (!b) continue; u = u ? [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])] : b.slice(); }
    if (!u) return null; const [fx, fy] = m.feet;
    let x0 = (u[0] - fx) / TILE, x1 = (u[2] - fx) / TILE; const y1 = (fy - u[1]) / TILE, y0 = (fy - u[3]) / TILE;
    if (this.face < 0) { const t = -x0; x0 = -x1; x1 = t; }
    return { x0: this.x + x0 - 0.15, x1: this.x + x1 + 0.15, y0: this.y + y0 - 0.15, y1: this.y + y1 + 0.15 };
  }
  // called by game when a melee hit lands
  onHit(a, target) {
    const g = this.g, def = a.def; this.save.soul = Math.min(SOUL_MAX, this.save.soul + SOUL_PER_HIT); g.hud.pulse('soul');
    if (def.dir === 'down') { this.djSlow = false; this.vy = MOVE.pogoSpeed; this.jumping = false; this.canDash = true; this.airJumps = this.has('doublejump') ? 1 : 0; }
    else if (def.dir !== 'up') { this.vx = -this.face * (this.onGround ? 4.5 : 3); }
  }
  pogo() { this.djSlow = false; this.vy = MOVE.pogoSpeed; this.jumping = false; this.canDash = true; this.airJumps = this.has('doublejump') ? 1 : 0; }

  _findHook(ax, ay) {
    const hooks = this.g.hooks; let best = null, bs = 1e9; const cx = this.x, cy = this.y + this.h * 0.6;
    for (const h of hooks) { const dx = h.x - cx, dy = h.y - cy, d = Math.hypot(dx, dy); if (d > MOVE.grappleRange || d < 1.2) continue; if (!this._los(cx, cy, h.x, h.y)) continue;
      let s = d; if (ax && Math.sign(dx) !== ax) s += 8; if (!ax && Math.sign(dx) !== this.face) s += 4; if (dy < -1) s += 5; if (s < bs) { bs = s; best = h; } }
    return best;
  }
  _los(x0, y0, x1, y1) { const r = this.g.room, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3); for (let i = 1; i < n; i++) { const t = i / n; if (r.solid(Math.floor(x0 + (x1 - x0) * t), Math.floor(y0 + (y1 - y0) * t))) return false; } return true; }
  _grapple(dt) {
    const g = this.g, G = this.grap, h = G.hook; G.t += dt; const M = MOVE;
    if (G.phase === 0) { if (G.t > 0.1) { G.phase = 1; g.fx.shake(0.05, 1.5); g.audio.play('hook'); } return; }
    const tx = h.x, ty = h.y - this.h * 0.6; const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
    if (d < 0.8 || G.t > 1.2) {
      // fling past the ring with the momentum of the pull
      const k = d > 0.01 ? 1 / d : 0; this.vx = (G.vx || dx * k * M.grappleSpeed) * 0.5; this.vy = Math.max(16, (G.vy || 0) * 0.5 + 11);
      this.grap = null; this.djSlow = false; this.canDash = true; this.airJumps = this.has('doublejump') ? 1 : 0; this.jumping = false; this.wjLock = 0; this.wjDir = Math.sign(this.vx) || this.face; this.flingV = this.vx; this.flingT = 0.5; this.coyote = 0.18; // keep the pull's momentum; a jump right after letting go is a full jump
      g.parts.burst(h.x, h.y, 10, { c: [1, 0.9, 0.6], sp: 5, glow: true }); return;
    }
    const sp = M.grappleSpeed; G.vx = dx / d * sp; G.vy = dy / d * sp; this.vx = G.vx; this.vy = G.vy;
    if (this._moveX(this.vx * dt) || this._moveY(this.vy * dt)) { this.grap = null; this.vy = 6; }
    this.trail.push({ x: this.x, y: this.y, anim: this.anim, frame: this.frame, face: this.face, t: 0.08 });
  }

  // ------------------------------------------------------------ damage
  hurt(dmg, fromX, opts = {}) {
    if (this.invul > 0 || this.entryShield > 0 || this.dead || this.g.cutscene) return false;
    const g = this.g; this.save.hp -= dmg; this.invul = MOVE.hurtInvul; this.hurtT = MOVE.hurtLock; this.atk = null; this.charging = false; this.chargeT = 0; this.dashT = 0; this.grap = null; this.bowT = -1; this.castT = -1; this.healT = 0; this.jumping = false;
    const dir = this.x >= fromX ? 1 : -1; this.vx = dir * MOVE.hurtKnock[0]; this.vy = MOVE.hurtKnock[1]; this.face = -dir; this.onGround = false;
    this._play('Hurt'); g.audio.play('hurt'); g.fx.hitstop(0.16); g.fx.shake(0.3, 6); g.fx.hurtFlash(); g.hud.pulse('hp'); this.flashT = 0.08;
    g.parts.burst(this.x, this.y + 0.7, 16, { c: [1, 1, 1], sp: 8, glow: true });
    if (this.save.hp <= 0) { this.save.hp = 0; this.dead = true; this.deadT = 0; this._play('Death'); g.audio.play('death'); g.fx.hitstop(0.4); g.onPlayerDeath(); }
    return true;
  }

  // ------------------------------------------------------------ animation
  _play(name, frame = 0, speed = 1) { this.anim = name; this.frame = frame; this.animT = 0; this.animSpeed = speed; this.animDone = false; this.locked = true; }
  spawnFx(name, x, y, o = {}) { const a = this.g.assets.anim(name); if (!a) return; this.fx.push({ name, x, y, t: 0, life: a.frames.length * 0.05, flip: o.flip ?? this.face < 0, follow: o.follow }); }
  _anim(dt) {
    const A = this.g.assets; let want = null;
    const lockedAnims = this.atk || this.charging || this.bowT >= 0 || this.castT >= 0 || this.dead || this.hurtT > 0 || this.grap;
    if (this.charging) { this.animT += dt; if (this.frame < 4) { const a = A.anim('HeavyAttack'); if (this.animT * 1000 > a.dur[this.frame] * 0.7) { this.animT = 0; this.frame++; } } return; }
    if (!lockedAnims) {
      if (this.sitting) want = 'Crouch'; else if (this.dashT > 0) want = 'Dash'; else if (this.wall && this.vy <= 0 && !this.onGround) want = 'WallSlide';
      else if (!this.onGround) want = this.anim === 'DoubleJump' && !this.animDone ? 'DoubleJump' : 'JumpFall';
      else if (this.healT > 0) want = 'Crouch'; else if (Math.abs(this.vx) > 0.6) want = 'Run'; else want = 'Idle';
      if (want !== this.anim) { this.anim = want; this.frame = 0; this.animT = 0; this.animSpeed = 1; this.animDone = false; }
    }
    const a = A.anim(this.anim); if (!a) return;
    if (this.anim === 'JumpFall') {   // pick the frame from vertical speed
      if (this.vy > 1.5) this.frame = 1 + Math.min(11, Math.floor((1 - Math.min(1, this.vy / MOVE.jumpSpeed)) * 11));
      else if (this.vy > -2) this.frame = this.vy > 0 ? 13 : 14;
      else { this.animT += dt; this.frame = 15 + Math.floor(this.animT / 0.04) % 11; }
      return;
    }
    if ((this.anim === 'Crouch') && this.frame >= 3) { this.frame = 3; return; }
    this.animT += dt * 1000 * (this.animSpeed || 1) * (this.anim === 'Run' ? Math.max(0.6, Math.abs(this.vx) / MOVE.run) : 1);
    let guard = 0;
    while (this.animT >= a.dur[this.frame] && guard++ < 8) {
      this.animT -= a.dur[this.frame];
      if (this.frame + 1 >= a.frames.length) { if (a.loop) this.frame = 0; else { this.animDone = true; this.animT = 0; break; } } else this.frame++;
    }
  }

  // ------------------------------------------------------------ draw
  draw(alpha) {
    const g = this.g, gfx = g.gfx, A = g.assets, L = gfx.layers, tex = A.seeker;
    const x = this.px + (this.x - this.px) * alpha, y = this.py + (this.y - this.py) * alpha;
    const a = A.anim(this.anim); if (!a) return; const f = A.seekerFrame(this.anim, this.frame); if (!f) return;
    // painted frames are trimmed: each carries its atlas page and its own pivot
    const piv = (fr, m) => fr && fr.ox !== undefined ? { ox: fr.ox, oy: fr.oy } : { ox: m.feet[0], oy: m.feet[1] };
    const blink = this.invul > 0 && !this.dead && Math.floor(this.invul * 16) % 2 === 0;
    // squash is shown as a whole-pixel sink on landing, never as fractional scaling (that resamples the pixel art)
    const sx = 1, sy = 1;
    for (const t of this.trail) { const ta = A.anim(t.anim), tf = A.seekerFrame(t.anim, t.frame), k = 1 - t.t / 0.22; if (!tf) continue; L.glow.sprite(tf.tex || tex, tf, t.x, t.y, { ...piv(tf, ta), flipX: t.face < 0, color: [0.55, 0.75, 1.0], alpha: 0.35 * k, flash: -1 }); }
    let rot = 0, o = { ...piv(f, a), flipX: this.face < 0, scaleX: sx, scaleY: sy, alpha: blink ? 0.45 : 1, flash: this.flashT > 0 ? 0.45 : 0 };
    // slash / magic effect layers first, so the body always reads on top of its own effects
    const fxName = this.anim + '_FX', fa0 = A.anim(fxName), fa = fa0 && fa0.frames ? fa0 : null;   // painted: _FX entries are hit boxes only
    if (fa && this.anim !== 'WallSlide') { const ff = A.seekerFrame(fxName, this.frame); L.ent.sprite(tex, ff, x, y, { ox: fa.feet[0], oy: fa.feet[1], flipX: this.face < 0 }); }
    else if (fa) { const ff = A.seekerFrame(fxName, this.frame); L.ent.sprite(tex, ff, x, y, { ox: fa.feet[0], oy: fa.feet[1], flipX: this.face < 0 }); }
    if (PAINTED) L.ent.sprite(f.tex, f, x, y, o);   // painted art has its own dark line work; a 1-world-px outline would be a thick band at HD
    else L.ent.outlined(tex, f, x, y - (this.squash > 0.12 ? 1 / 16 : 0), o, [0.03, 0.03, 0.09], 0.9);
    gfx.light(x, y + 0.8, 2.4, [1, 1, 1], 0.75, false);
    if (this.charging && this.frame >= 4 && A.anim('HeavyAttack_BladeGlow')) { const seq = this.chargeT > 0.62 ? [0, 2] : [3, 1, 3, 1, 0, 1]; const gi = seq[Math.floor(this.chargeT * (this.chargeT > 0.62 ? 24 : 12)) % seq.length]; const gm = A.anim('HeavyAttack_BladeGlow'), gf = A.seekerFrame('HeavyAttack_BladeGlow', gi); L.glow.sprite(tex, gf, x, y, { ox: gm.feet[0], oy: gm.feet[1], flipX: this.face < 0 }); gfx.light(x - this.face * 0.6, y + 1, 3.5, [1, 0.9, 0.7], 0.5 + (this.chargeT > 0.62 ? 0.5 : 0), false); }
    for (const e of this.fx) { const m = A.anim(e.name), i = Math.min(m.frames.length - 1, Math.floor(e.t / 0.05)); const ef = A.seekerFrame(e.name, i); if (!ef) continue; const ex = e.follow ? x : e.x, ey = e.follow ? y + (e.follow === true ? 0 : e.follow) : e.y; L.glow.sprite(ef.tex || tex, ef, ex, ey, { ...piv(ef, m), flipX: e.flip, alpha: 0.4 }); L.ent.sprite(ef.tex || tex, ef, ex, ey, { ...piv(ef, m), flipX: e.flip }); }
    if (this.healT > 0) { const m = A.anim('VFX_Charge_Loop'), i = Math.floor(this.healT / 0.05) % m.frames.length; L.glow.sprite(tex, A.seekerFrame('VFX_Charge_Loop', i), x, y + 0.8, { ox: m.feet[0], oy: m.feet[1] }); gfx.light(x, y + 0.8, 4, [1, 0.95, 0.8], 0.6 + this.healT, false); }
    // grapple thread
    if (this.grap) { const h = this.grap.hook, hx = x + this.face * 0.45, hy = y + 1.1; const k = this.grap.phase === 0 ? Math.min(1, this.grap.t / 0.1) : 1; const ex = hx + (h.x - hx) * k, ey = hy + (h.y - hy) * k; g.drawLine(L.glow, hx, hy, ex, ey, [1, 0.92, 0.7], 1); g.drawLine(L.ent, hx, hy, ex, ey, [1, 0.98, 0.9], 1); }
    // hero light
    const hl = g.room.look, hc = hexRgb(hl.heroLight || '#d6d6d6');
    gfx.light(x, y + 0.9, g.room.dark ? 9.5 : 8, hc, (hl.heroLightAlpha || 0.6) * (g.room.dark ? 1.1 : 0.6), true);
    if (this.atk && this.atk.def.hit.includes(this.frame)) gfx.light(x + this.face * 1.6, y + 0.9, 5, [0.9, 0.85, 1], 0.3, false);
  }
}
export function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
export { ATK };
