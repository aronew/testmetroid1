// Enemies and bosses. Stats (HP, contact damage, drops) come from the kit config rosters; each roster
// entry names an AI archetype with telegraphed attacks. Bosses run phase-based attack patterns.
import { NEEDLE, SCALING, ENEMY_INVUL, TILE, COIN_VALUE } from './config.js';

const EPS = 0.001;
export function bodyMoveX(b, dx, room) {
  b.x += dx; const hw = b.w / 2, y0 = Math.floor(b.y + EPS), y1 = Math.floor(b.y + b.h - EPS);
  if (dx > 0) { const tx = Math.floor(b.x + hw); for (let ty = y0; ty <= y1; ty++) if (room.solid(tx, ty)) { b.x = tx - hw - EPS; return 1; } }
  else if (dx < 0) { const tx = Math.floor(b.x - hw); for (let ty = y0; ty <= y1; ty++) if (room.solid(tx, ty)) { b.x = tx + 1 + hw + EPS; return -1; } }
  return 0;
}
export function bodyMoveY(b, dy, room) {
  b.y += dy; const hw = b.w / 2, x0 = Math.floor(b.x - hw + EPS), x1 = Math.floor(b.x + hw - EPS);
  if (dy < 0) { const ty = Math.floor(b.y); for (let tx = x0; tx <= x1; tx++) if (room.solid(tx, ty)) { b.y = ty + 1; return -1; } }
  else if (dy > 0) { const ty = Math.floor(b.y + b.h); for (let tx = x0; tx <= x1; tx++) if (room.solid(tx, ty)) { b.y = ty - b.h - EPS; return 1; } }
  return 0;
}
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export const boxOf = e => ({ x0: e.x - e.w / 2, x1: e.x + e.w / 2, y0: e.y, y1: e.y + e.h });

export class Enemy {
  constructor(game, def, x, y, art, opts = {}) {
    this.g = game; this.def = def; this.name = def.name; this.ai = opts.ai || def.ai || 'walker'; this.art = art;
    this.maxHp = this.hp = def.hp; this.contact = def.contact || 1; this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.face = -1;
    const m = art ? art.meta : { body: [20, 16], w: 24, h: 24, feet: [12, 24], anims: {} };
    this.w = Math.max(0.5, m.body[0] * 0.62 / TILE); this.h = Math.max(0.45, m.body[1] * 0.78 / TILE);
    this.fly = this.ai === 'flyer' || opts.mode === 'air' && this.ai === 'flyer'; this.homeX = x; this.homeY = y;
    this.state = 'idle'; this.t = Math.random() * 2; this.cool = 0.5 + Math.random(); this.invul = 0; this.flash = 0; this.dead = false; this.deadT = 0; this.remove = false;
    this.anim = 'idle'; this.animT = Math.random(); this.kbx = 0; this.spawnT = opts.spawn ? 0.6 : 0; this.tier = def.tier || 0; this.onGround = false; this.stun = 0;
    this.heavy = this.ai === 'brute' || this.ai === 'knight' || this.ai === 'shield'; this.dir = Math.random() < 0.5 ? -1 : 1; this.tele = 0; this.px = x; this.py = y; this.squash = 0;
    if (this.fly) this.y += 0.2;
  }
  get cx() { return this.x; } get cy() { return this.y + this.h / 2; }
  box() { return boxOf(this); }
  playerDist() { const p = this.g.player; return [p.x - this.x, (p.y + p.h / 2) - this.cy]; }
  sees(range, vr = 3.5) { const [dx, dy] = this.playerDist(); if (Math.abs(dx) > range || Math.abs(dy) > vr) return false; return this.g.player._los(this.x, this.cy, this.g.player.x, this.g.player.y + 0.7); }
  setAnim(a) { if (this.anim !== a && this.art && this.art.meta.anims[a]) { this.anim = a; this.animT = 0; } else if (this.anim !== a && this.art && !this.art.meta.anims[a] && a !== 'idle') { this.setAnim(a === 'fly' ? 'move' : 'idle'); } }
  ledgeAhead(d) { const r = this.g.room, tx = Math.floor(this.x + d * (this.w / 2 + 0.3)), ty = Math.floor(this.y - 0.5); return !r.solid(tx, ty) || r.hazardAt(tx, ty + 1); }
  wallAhead(d) { const r = this.g.room, tx = Math.floor(this.x + d * (this.w / 2 + 0.25)); return r.solid(tx, Math.floor(this.y + 0.3)) || r.solid(tx, Math.floor(this.y + this.h - 0.1)); }

  update(dt) {
    const g = this.g, r = g.room; this.px = this.x; this.py = this.y; this.animT += dt; this.invul = Math.max(0, this.invul - dt); this.flash = Math.max(0, this.flash - dt); this.squash *= Math.pow(0.001, dt);
    if (this.spawnT > 0) { this.spawnT -= dt; return; }
    if (this.dead) { this.deadT += dt; if (!this.fly || true) { this.vy = Math.max(-26, this.vy - 50 * dt); this.vx *= Math.pow(0.02, dt); bodyMoveX(this, this.vx * dt, r); if (bodyMoveY(this, this.vy * dt, r)) this.vy = 0; } if (this.deadT > 1.6) this.remove = true; return; }
    this.cool = Math.max(0, this.cool - dt); this.t += dt; this.tele = Math.max(0, this.tele - dt);
    if (this.stun > 0) { this.stun -= dt; this.vx = this.kbx; }
    else this.think(dt);
    this.kbx *= Math.pow(0.0008, dt);
    if (!this.boss) for (const o of g.enemies) { if (o === this || o.dead || o.boss || o.fly !== this.fly) continue; const dx = this.x - o.x, min = (this.w + o.w) * 0.5; if (Math.abs(dx) < min && Math.abs(this.y - o.y) < 1.2) this.kbx += (dx >= 0 ? 1 : -1) * (min - Math.abs(dx)) * 14 * dt * 8; }
    if (this.fly) {
      const hx = bodyMoveX(this, (this.vx + this.kbx) * dt, r), hy = bodyMoveY(this, this.vy * dt, r); if (hx) this.vx *= -0.5; if (hy) this.vy *= -0.5;
    } else {
      this.vy = Math.max(-28, this.vy - 55 * dt);
      const hx = bodyMoveX(this, (this.vx + this.kbx) * dt, r); this.hitWall = hx;
      const hy = bodyMoveY(this, this.vy * dt, r); if (hy < 0) { if (!this.onGround && this.vy < -8) this.squash = 0.25; this.vy = 0; this.onGround = true; } else if (hy > 0) this.vy = 0; else this.onGround = false;
    }
    // nothing leaves the room through a gate opening (flyers used to drift out of top openings and never come back)
    { const nx = Math.max(0.6, Math.min(r.w - 0.6, this.x)), ny = Math.max(0.05, Math.min(r.h - this.h - 0.1, this.y)); if (nx !== this.x) { this.x = nx; this.vx = 0; } if (ny !== this.y) { this.y = ny; this.vy = 0; } }
    // hazards kill ground enemies that get knocked in
    if (r.hazardAt(Math.floor(this.x), Math.floor(this.y + 0.2)) && !this.boss) this.takeHit(999, 0, 0, true);
    // touch damage
    const p = g.player; if (!p.dead && overlap(this.box(), { x0: p.x - p.w / 2 + 0.05, x1: p.x + p.w / 2 - 0.05, y0: p.y + 0.1, y1: p.y + p.h - 0.1 })) p.hurt(this.contact, this.x);
    if (this.attackBox) { const b = this.attackBox; if (overlap(b, { x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y, y1: p.y + p.h })) p.hurt(b.dmg || this.contact, this.x); }
  }

  think(dt) {
    const g = this.g, p = g.player; const [dx, dy] = this.playerDist(); const adx = Math.abs(dx), sgn = dx >= 0 ? 1 : -1; const T = 1 + this.tier * 0.06;
    this.attackBox = null;
    switch (this.ai) {
      case 'crawler': {
        if (this.onGround && (this.wallAhead(this.dir) || this.ledgeAhead(this.dir))) this.dir *= -1;
        this.vx = this.dir * 1.7 * T; this.face = this.dir; this.setAnim('move'); break;
      }
      case 'walker': case 'shield': case 'knight': case 'brute': {
        const sp = { walker: 3.6, shield: 2.0, knight: 3.0, brute: 1.7 }[this.ai] * T, reach = { walker: 1.9, shield: 1.6, knight: 3.0, brute: 3.2 }[this.ai] + this.w / 2;
        const wind = { walker: 0.34, shield: 0.4, knight: 0.42, brute: 0.7 }[this.ai] / (1 + this.tier * 0.04);
        if (this.state === 'idle') {
          if (this.cool <= 0 && this.sees(9)) { this.state = 'chase'; this.t = 0; if (!this.alerted) { this.alerted = true; this.squash = -0.2; g.audio.play('alert'); } }
          else { if (this.onGround && (this.wallAhead(this.dir) || this.ledgeAhead(this.dir))) this.dir *= -1; this.vx = this.dir * sp * 0.4; this.face = this.dir; this.setAnim('move'); }
        } else if (this.state === 'chase') {
          this.face = sgn; const blocked = this.onGround && (this.ledgeAhead(sgn) || this.wallAhead(sgn));
          this.vx = blocked || adx < reach * 0.6 ? 0 : sgn * sp; this.setAnim(this.vx ? 'move' : 'idle');
          if (adx < reach && Math.abs(dy) < 2.2 && this.cool <= 0) { this.state = 'wind'; this.t = 0; this.tele = wind; this.vx = 0; this.setAnim('attack'); g.audio.play('windup'); }
          if (!this.sees(13, 6) && this.t > 3) this.state = 'idle';
        } else if (this.state === 'wind') {
          this.vx = 0; if (this.t >= wind) { this.state = 'strike'; this.t = 0; g.audio.play(this.ai === 'brute' ? 'slam' : 'enemyAtk'); if (this.ai === 'brute') { g.fx.shake(0.25, 5); g.spawnShock(this.x + this.face * 1.5, this.y, this.face, this.contact); g.spawnShock(this.x + this.face * 1.5, this.y, -this.face, this.contact); g.parts.burst(this.x + this.face * 2, this.y, 14, { c: [0.8, 0.8, 0.9], sp: 7 }); } }
        } else if (this.state === 'strike') {
          const dur = { walker: 0.22, shield: 0.2, knight: 0.2, brute: 0.25 }[this.ai];
          if (this.ai === 'walker') this.vx = this.face * 9; else if (this.ai === 'knight') this.vx = this.face * 10; else this.vx = 0;
          const rx = { walker: 0.9, shield: 1.3, knight: 2.2, brute: 3.0 }[this.ai];
          this.attackBox = { x0: this.face > 0 ? this.x : this.x - rx - this.w / 2, x1: this.face > 0 ? this.x + rx + this.w / 2 : this.x, y0: this.y, y1: this.y + this.h * (this.ai === 'brute' ? 1.2 : 0.9), dmg: this.contact };
          if (this.t >= dur) { this.state = 'recover'; this.t = 0; this.vx = 0; }
        } else if (this.state === 'recover') { this.vx = 0; if (this.t > { walker: 0.5, shield: 0.7, knight: 0.55, brute: 0.9 }[this.ai]) { this.state = 'chase'; this.cool = 0.5 + Math.random() * 0.6; this.t = 0; } }
        break;
      }
      case 'charger': {
        if (this.state === 'idle') {
          if (this.onGround && (this.wallAhead(this.dir) || this.ledgeAhead(this.dir))) this.dir *= -1; this.vx = this.dir * 1.6; this.face = this.dir; this.setAnim('move');
          if (this.cool <= 0 && this.sees(10, 1.8)) { this.state = 'wind'; this.t = 0; this.face = sgn; this.tele = 0.5; this.vx = 0; this.setAnim('attack'); g.audio.play('windup'); }
        } else if (this.state === 'wind') { this.vx = -this.face * 1.2; if (this.t > 0.5) { this.state = 'strike'; this.t = 0; g.audio.play('enemyAtk'); } }
        else if (this.state === 'strike') {
          this.vx = this.face * 12.5 * T; if (Math.random() < dt * 40) g.parts.dust(this.x - this.face * 0.5, this.y, 1);
          if (this.hitWall) { this.state = 'recover'; this.t = -0.5; this.stunned = true; g.fx.shake(0.15, 4); this.vx = 0; this.vy = 5; g.audio.play('thud'); }
          else if (this.t > 1.0 || (this.onGround && this.ledgeAhead(this.face))) { this.state = 'recover'; this.t = 0; }
        } else { this.vx *= Math.pow(0.01, dt); this.setAnim('idle'); if (this.t > 0.6) { this.state = 'idle'; this.cool = 0.8; this.dir = this.face; } }
        break;
      }
      case 'hopper': {
        this.setAnim(this.onGround ? 'idle' : 'move');
        if (this.onGround) {
          this.vx = 0;
          if (this.state === 'wind') { if (this.t > 0.3) { this.state = 'idle'; this.vy = 15; this.vx = this.face * Math.min(9, 3 + adx * 0.9); this.onGround = false; this.cool = 1.0; this.setAnim('attack'); g.audio.play('enemyAtk'); } }
          else if (this.cool <= 0) {
            if (this.sees(10, 6)) { this.face = sgn; if (adx < 6) { this.state = 'wind'; this.t = 0; this.tele = 0.3; this.squash = 0.3; } else { this.vy = 11; this.vx = sgn * 5; this.onGround = false; this.cool = 0.7 + Math.random() * 0.4; } }
            else { this.dir = Math.random() < 0.5 ? -1 : 1; if (!this.ledgeAhead(this.dir) && !this.wallAhead(this.dir)) { this.vy = 8; this.vx = this.dir * 3; this.onGround = false; this.face = this.dir; } this.cool = 1.2 + Math.random(); }
          }
        }
        break;
      }
      case 'spitter': {
        this.face = sgn; this.vx = 0;
        if (this.state === 'wind') { if (this.t > 0.5) { this.state = 'idle'; this.cool = 1.7; const sx = this.x + this.face * 0.6, sy = this.cy + 0.3; const tt = Math.max(0.5, Math.min(1.1, adx / 9)); g.spawnProj({ x: sx, y: sy, vx: dx / tt, vy: (dy + 0.5 * 26 * tt * tt) / tt, grav: 26, dmg: this.contact, kind: 'spit' }); g.audio.play('spit'); this.squash = -0.2; } }
        else if (this.cool <= 0 && this.sees(11, 7)) { this.state = 'wind'; this.t = 0; this.tele = 0.5; this.setAnim('attack'); }
        else if (this.cool > 0.4) this.setAnim('idle');
        break;
      }
      case 'flyer': {
        if (this.state === 'idle') {
          const tx = this.homeX + Math.sin(this.t * 0.7) * 2.5, ty = this.homeY + Math.sin(this.t * 1.9) * 0.7;
          this.vx += ((tx - this.x) * 2 - this.vx) * Math.min(1, dt * 3); this.vy += ((ty - this.y) * 2 - this.vy) * Math.min(1, dt * 3); this.face = this.vx >= 0 ? 1 : -1; this.setAnim('move');
          if (this.cool <= 0 && this.sees(9, 7)) { this.state = 'chase'; this.t = 0; }
        } else if (this.state === 'chase') {
          const tx = p.x - sgn * 3.2, ty = p.y + 3.4 + Math.sin(this.t * 3) * 0.5; const ex = tx - this.x, ey = ty - this.y, d = Math.hypot(ex, ey) || 1, sp = 4.6 * T;
          this.vx += (ex / d * sp - this.vx) * Math.min(1, dt * 4); this.vy += (ey / d * sp - this.vy) * Math.min(1, dt * 4); this.face = sgn; this.setAnim('move');
          if (d < 1.6 && this.cool <= 0) { this.state = 'wind'; this.t = 0; this.tele = 0.38; this.setAnim('attack'); g.audio.play('windup'); }
          if (Math.hypot(dx, dy) > 15) { this.state = 'idle'; this.t = 0; }
        } else if (this.state === 'wind') { this.vx *= Math.pow(0.01, dt); this.vy = 1.5; if (this.t > 0.38) { this.state = 'strike'; this.t = 0; const d = Math.hypot(dx, dy) || 1; this.vx = dx / d * 12 * T; this.vy = dy / d * 12 * T; g.audio.play('enemyAtk'); } }
        else if (this.state === 'strike') { if (this.t > 0.5) { this.state = 'recover'; this.t = 0; } }
        else { this.vx *= Math.pow(0.05, dt); this.vy += (4 - this.vy) * Math.min(1, dt * 4); if (this.t > 0.7) { this.state = 'chase'; this.cool = 0.9 + Math.random() * 0.7; this.t = 0; } }
        break;
      }
    }
  }

  // returns true if damage was dealt
  takeHit(dmg, dirX, kb, silent, src) {
    if (this.dead || this.spawnT > 0 || this.invul > 0) return false; const g = this.g;
    if (this.ai === 'shield' && src && src.def && !src.def.dir && Math.sign(g.player.x - this.x) === this.face && this.state !== 'recover' && this.state !== 'strike') {
      g.audio.play('clang'); g.parts.sparks(this.x + this.face * this.w / 2, this.cy, -dirX, 6, [1, 0.9, 0.6]); this.kbx = dirX * 3; g.player.vx = -g.player.face * 9; g.fx.hitstop(0.05); this.invul = 0.15; return 'block';
    }
    this.hp -= dmg; this.invul = ENEMY_INVUL; this.flash = 0.06; this.squash = 0.18;
    this.kbx = dirX * kb * (this.heavy || this.boss ? 0.25 : 1); if (!this.fly && !this.heavy && !this.boss && kb > 6) this.vy = Math.max(this.vy, 3);
    if (this.state === 'wind' && !this.heavy && !this.boss) { this.state = this.ai === 'flyer' ? 'chase' : 'idle'; this.stun = 0.18; this.cool = 0.4; }
    if (this.hp <= 0) this.die(dirX, silent);
    return true;
  }
  die(dirX, silent) {
    const g = this.g; this.dead = true; this.deadT = 0; this.attackBox = null; this.vx = (dirX || 0) * 7; this.vy = this.fly ? 4 : 9; this.setAnim('death'); this.animT = 0;
    if (!silent) { g.audio.play('kill'); g.fx.hitstop(0.09); g.fx.shake(0.18, 4); }
    g.parts.burst(this.x, this.cy, 18, { c: [1, 0.95, 0.85], sp: 9, glow: true }); g.parts.burst(this.x, this.cy, 10, { c: [0.25, 0.22, 0.3], sp: 6 });
    g.dropLoot(this.x, this.cy, this.def); g.onEnemyDead(this);
  }
  draw(alpha) {
    const g = this.g, L = g.gfx.layers; if (!this.art) { L.ent.rect((this.x - this.w / 2) * TILE, this.y * TILE, this.w * TILE, this.h * TILE, [0.8, 0.3, 0.3]); return; }
    const m = this.art.meta, a = m.anims[this.anim] || m.anims.idle; const x = this.px + (this.x - this.px) * alpha, y = this.py + (this.y - this.py) * alpha;
    let i = Math.floor(this.animT * a.fps); i = a.loop ? i % a.n : Math.min(a.n - 1, i);
    const f = { x: i * m.w, y: a.row * m.h, w: m.w, h: m.h }; const flip = (m.facing === 'left') === (this.face > 0);
    let alphaV = 1, flash = this.flash > 0 ? (this.boss ? 0.14 : 0.2) : 0; if (this.dead) alphaV = Math.max(0, 1 - Math.max(0, this.deadT - 1.0) / 0.6);
    if (this.spawnT > 0) { alphaV = 1 - this.spawnT / 0.6; flash = 0.8; }
    const tele = this.tele > 0 ? 0.35 + 0.35 * Math.sin(this.tele * 40) : 0;
    const col = this.art.fallback ? this.tint || [1.0, 1.1, 1.4] : (this.tintC || [1.25, 1.25, 1.3]);
    const sc = this.scale || 1; const sq = this.squash;
    L.ent.outlined(this.art.tex, f, x, y - (this.fly ? 0 : 0.02), { ox: m.feet[0], oy: m.feet[1], flipX: flip, alpha: alphaV, flash: Math.max(flash, tele * 0.6), color: col, scale: sc }, [0.14, 0.02, 0.05], 0.9, this.dead ? null : g.room.tint.accent);
    if (this.boss && !this.dead) { g.gfx.light(x, y + this.h * 0.55, 8, g.room.tint.accent, 0.55, false); L.back.quad(g.assets.glow, 0, 0, 64, 64, x * TILE - 56, (y + this.h * 0.5) * TILE - 56, 112, 112, { color: g.room.tint.accent, alpha: 0.16 }); } else if (!this.dead) g.gfx.light(x, y + this.h * 0.5, 2.2, [1, 1, 1], 0.35, false);
    if (tele > 0) g.gfx.light(x, y + this.h / 2, 3, [1, 0.5, 0.35], tele, false);
  }
}

// ------------------------------------------------------------------ bosses
const BOSS_KIT = {
  'husk-shepherd': { atk: ['slam', 'sweep', 'rain'], speed: 2.2 },
  'drowned-cantor': { atk: ['thrust', 'wave', 'leap'], speed: 2.6 },
  'briarmaw': { atk: ['thrust', 'sweep', 'leap', 'rain'], speed: 3.0 },
  'mire-widow': { atk: ['thrust', 'lob', 'leap'], speed: 3.4 },
  'furnace-regent': { atk: ['slam', 'wave', 'leap', 'rain'], speed: 2.4 },
  'pale-chorister': { atk: ['thrust', 'wave', 'fan', 'dive'], speed: 3.6, fly: true },
  'aerie-matriarch': { atk: ['dive', 'fan', 'rain'], speed: 4.2, fly: true },
  'dreaming-sovereign': { atk: ['dive', 'fan', 'rain', 'wave', 'thrust'], speed: 4.0, fly: true },
};
const ATK_ANIM = { slam: 'attack', thrust: 'attack', sweep: 'attack2', wave: 'attack2', lob: 'attack2', fan: 'attack2', rain: 'attack3', leap: 'attack3', dive: 'attack' };

export class Boss extends Enemy {
  constructor(game, def, x, y, art, slug) {
    super(game, { ...def, ai: 'boss' }, x, y, art, {}); this.boss = true; this.slug = slug; this.kit = BOSS_KIT[slug] || BOSS_KIT['husk-shepherd']; this.fly = !!this.kit.fly;
    const m = art ? art.meta : null; if (m) { this.w = m.body[0] * 0.42 / TILE; this.h = m.body[1] * 0.8 / TILE; }
    this.phases = def.phases || 2; this.phase = 1; this.state = 'sleep'; this.heavy = true; this.stagger = 0; this.staggerMax = def.hp * 0.14; this.last = null; this.homeY = y + (this.fly ? 3.4 : 0); if (this.fly) this.y = this.homeY;
    this.arena = { x0: 3, x1: game.room.w - 3 };
  }
  wake() { if (this.state !== 'sleep') return; this.state = 'intro'; this.t = 0; this.g.audio.play('roar'); this.g.fx.shake(0.9, 5); this.setAnim('attack3'); }
  think(dt) {
    const g = this.g, p = g.player; const [dx, dy] = this.playerDist(); const adx = Math.abs(dx), sgn = dx >= 0 ? 1 : -1; this.attackBox = null;
    const fast = 1 + (this.phase - 1) * 0.22; const sp = this.kit.speed * fast;
    const hover = (tx, ty, k = 3) => { this.vx += ((tx - this.x) * 2.2 - this.vx) * Math.min(1, dt * k); this.vy += ((ty - this.y) * 2.2 - this.vy) * Math.min(1, dt * k); };
    switch (this.state) {
      case 'sleep': this.vx = 0; this.setAnim('idle'); if (this.fly) this.vy = 0; break;
      case 'intro': this.vx = 0; if (this.fly) this.vy = 0; this.invul = 0.1; if (this.t > 1.5) { this.state = 'idle'; this.t = 0; this.cool = 0.6; } break;
      case 'phase': this.vx = 0; if (this.fly) this.vy *= 0.9; this.invul = 0.1; if (Math.random() < dt * 30) g.parts.burst(this.x + (Math.random() - 0.5) * this.w * 2, this.y + Math.random() * this.h, 3, { c: g.room.tint.accent, sp: 6, glow: true }); if (this.t > 1.3) { this.state = 'idle'; this.t = 0; this.cool = 0.3; } break;
      case 'stagger': this.vx = 0; if (this.fly) this.vy = Math.max(-6, this.vy - 20 * dt); this.setAnim('idle'); if (this.t > 1.6) { this.state = 'idle'; this.t = 0; this.cool = 0.4; this.stagger = 0; } break;
      case 'idle': {
        this.face = sgn; this.setAnim(Math.abs(this.vx) > 0.5 ? 'move' : 'idle');
        if (this.fly) hover(p.x - sgn * 3.6, this.homeY + Math.sin(this.t * 2) * 0.8);
        else this.vx = adx > 3.2 + this.w / 2 ? sgn * sp : 0;
        if (this.cool <= 0) {
          let opts = this.kit.atk.filter(a => a !== this.last); if (adx > 8) opts = opts.filter(a => a !== 'slam' && a !== 'thrust').concat(opts.includes('leap') ? ['leap'] : []);
          if (!opts.length) opts = this.kit.atk;
          const a = opts[Math.floor(Math.random() * opts.length)]; this.last = a; this.cur = a; this.state = 'wind'; this.t = 0;
          this.windT = ({ slam: 0.62, thrust: 0.5, sweep: 0.55, wave: 0.6, lob: 0.5, fan: 0.6, rain: 0.8, leap: 0.45, dive: 0.6 }[a]) / fast; this.tele = this.windT; this.setAnim(ATK_ANIM[a]); this.animT = 0; g.audio.play('windup');
        }
        break;
      }
      case 'wind': {
        this.vx = 0; if (this.fly) { if (this.cur === 'dive') hover(p.x - sgn * 4, this.homeY + 1.5, 4); else this.vy *= 0.9; }
        if (this.t >= this.windT) { this.state = 'strike'; this.t = 0; this.face = this.cur === 'sweep' ? this.face : sgn; this._strike(); }
        break;
      }
      case 'strike': this._strikeStep(dt); break;
      case 'recover': this.vx *= Math.pow(0.02, dt); if (this.fly) { if (this.t < 1.0) { this.vy *= Math.pow(0.01, dt); this.vx *= Math.pow(0.01, dt); } else hover(this.x, this.homeY, 2); } if (this.t > (this.fly ? 1.5 : 0.55) / fast) { this.state = 'idle'; this.t = 0; this.cool = (0.55 + Math.random() * 0.5) / fast; } break;
    }
    this.x = Math.max(this.arena.x0, Math.min(this.arena.x1, this.x));
  }
  _strike() {
    const g = this.g, p = g.player, a = this.cur, ph = this.phase; const [dx, dy] = this.playerDist(); g.audio.play(a === 'slam' || a === 'leap' ? 'slam' : 'enemyAtk');
    if (a === 'slam') { g.fx.shake(0.3, 6); g.spawnShock(this.x + this.face * 2, this.y, this.face, this.contact); if (ph > 1) g.spawnShock(this.x - this.face * 2, this.y, -this.face, this.contact); g.parts.burst(this.x + this.face * 3, this.y, 20, { c: [0.85, 0.85, 0.95], sp: 9 }); }
    else if (a === 'wave') { for (let i = 0; i < 1 + ph; i++) g.spawnProj({ x: this.x + this.face * 1.5, y: this.cy + (i - ph / 2) * 1.6, vx: this.face * (9 + i * 2), vy: 0, grav: 0, dmg: this.contact, kind: 'wave', life: 2.2 }); }
    else if (a === 'lob') { for (let i = 0; i < 2 + ph; i++) { const tt = 0.8 + i * 0.22; g.spawnProj({ x: this.x + this.face, y: this.cy + 1, vx: (dx + (i - 1) * 2.5) / tt, vy: (dy + 13 * tt * tt) / tt, grav: 26, dmg: this.contact, kind: 'spit' }); } }
    else if (a === 'fan') { const n = 4 + ph * 2; for (let i = 0; i < n; i++) { const ang = Math.atan2(dy, dx) + (i - (n - 1) / 2) * 0.24; g.spawnProj({ x: this.x, y: this.cy, vx: Math.cos(ang) * 10, vy: Math.sin(ang) * 10, grav: 0, dmg: this.contact, kind: 'wave', life: 2.5 }); } }
    else if (a === 'rain') { const n = 4 + ph * 2; for (let i = 0; i < n; i++) { const x = i === 0 ? p.x : p.x + (Math.random() - 0.5) * 18; g.spawnRain(Math.max(4, Math.min(g.room.w - 4, x)), 0.35 + i * 0.16, this.contact); } }
    else if (a === 'leap') { this.vy = 21; this.vx = Math.max(-13, Math.min(13, dx / 0.75)); this.onGround = false; }
    else if (a === 'dive') { const d = Math.hypot(dx, dy) || 1; this.vx = dx / d * 17; this.vy = dy / d * 17; }
  }
  _strikeStep(dt) {
    const g = this.g, a = this.cur; const R = this.w / 2;
    const front = (rx, hy = 1) => ({ x0: this.face > 0 ? this.x : this.x - rx - R, x1: this.face > 0 ? this.x + rx + R : this.x, y0: this.y, y1: this.y + this.h * hy, dmg: this.contact });
    if (a === 'slam') { this.attackBox = this.t < 0.22 ? front(4.2, 1.1) : null; if (this.t > 0.4) this._rec(); }
    else if (a === 'thrust') { this.vx = this.face * 15; this.attackBox = front(3.4, 0.8); if (this.t > 0.26) this._rec(); }
    else if (a === 'sweep') { this.vx = this.face * 16; this.attackBox = front(2.6, 0.9); if (Math.random() < dt * 50) g.parts.dust(this.x - this.face, this.y, 1); if (this.t > 0.62 || this.hitWall || this.x <= this.arena.x0 + 0.1 || this.x >= this.arena.x1 - 0.1) this._rec(); }
    else if (a === 'leap') { if (this.onGround && this.t > 0.2) { g.fx.shake(0.35, 7); g.audio.play('slam'); g.spawnShock(this.x, this.y, 1, this.contact); g.spawnShock(this.x, this.y, -1, this.contact); g.parts.burst(this.x, this.y, 24, { c: [0.85, 0.85, 0.95], sp: 10 }); this._rec(); } else if (this.t > 2) this._rec(); }
    else if (a === 'dive') { this.attackBox = { x0: this.x - R - 0.4, x1: this.x + R + 0.4, y0: this.y - 0.3, y1: this.y + this.h, dmg: this.contact }; if (this.t > 0.55 || this.y < this.homeY - 2.6) { this.vy = 0; this.vx = 0; this._rec(); } }
    else { this.vx = 0; if (this.t > 0.35) this._rec(); }
  }
  _rec() { this.state = 'recover'; this.t = 0; this.attackBox = null; }
  takeHit(dmg, dirX, kb, silent, src) {
    if (this.state === 'sleep') { this.g.startBoss(this); }
    if (this.state === 'intro' || this.state === 'phase') return false;
    const was = this.hp; const r = super.takeHit(this.state === 'stagger' ? dmg * 1.25 : dmg, dirX, kb, silent, src); if (!r || this.dead) return r;
    const thr = this.maxHp * (1 - this.phase / this.phases);
    if (this.phase < this.phases && this.hp <= thr) { this.phase++; this.state = 'phase'; this.t = 0; this.setAnim('attack3'); this.animT = 0; this.g.audio.play('roar'); this.g.fx.shake(0.8, 6); this.g.fx.flash(0.25, this.g.room.tint.accent); this.stagger = 0; return r; }
    this.stagger += was - this.hp; if (this.stagger >= this.staggerMax && this.state !== 'stagger') { this.state = 'stagger'; this.t = 0; this.attackBox = null; this.g.audio.play('thud'); this.g.fx.hitstop(0.12); this.g.fx.shake(0.3, 5); this.vx = 0; }
    return r;
  }
  die(dirX) {
    const g = this.g; this.dead = true; this.deadT = 0; this.attackBox = null; this.vx = 0; this.vy = 0; this.setAnim('death'); this.animT = 0;
    g.audio.play('bossDie'); g.fx.hitstop(0.5); g.fx.shake(1.6, 8); g.fx.flash(0.6, [1, 1, 1]);
    for (let i = 0; i < 5; i++) g.parts.burst(this.x + (Math.random() - 0.5) * this.w * 2, this.y + Math.random() * this.h, 22, { c: i % 2 ? g.room.tint.accent : [1, 1, 1], sp: 12, glow: true });
    g.dropLoot(this.x, this.cy, { shellShards: 30, rosaries: [20, 8, 2] }); g.onBossDead(this);
  }
  update(dt) { super.update(dt); if (this.dead) { if (this.deadT < 1.4 && Math.random() < dt * 25) this.g.parts.burst(this.x + (Math.random() - 0.5) * this.w * 2, this.y + Math.random() * this.h, 4, { c: [1, 1, 1], sp: 7, glow: true }); if (this.deadT > 2.6) this.remove = true; else this.remove = false; } }
}

export function damageFor(game, def, mult) {
  const lvl = Math.min(4, game.save.needle); const sc = SCALING[def.scaling || 'none'] || SCALING.none;
  return Math.max(1, Math.round(NEEDLE[lvl] * sc[lvl] * mult));
}
export { overlap, COIN_VALUE };
