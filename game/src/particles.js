// Lightweight particle system: sparks, dust, embers, rising motes. Drawn as tiny pixel quads,
// optionally into the glow layer so they bloom.
import { TILE } from './config.js';

export class Particles {
  constructor(game) { this.g = game; this.p = []; }
  clear() { this.p.length = 0; }
  add(o) { if (this.p.length < 900) this.p.push(o); }
  burst(x, y, n, { c = [1, 1, 1], sp = 6, glow = false, grav = 22, life = 0.5, size = 1 } = {}) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = sp * (0.3 + Math.random() * 0.9); this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, c, t: 0, life: life * (0.5 + Math.random()), glow, grav, size: size + (Math.random() < 0.3 ? 1 : 0), drag: 3 }); }
  }
  sparks(x, y, dir, n, c = [1, 0.95, 0.8]) {
    for (let i = 0; i < n; i++) { const a = (Math.random() - 0.5) * 1.5, s = 8 + Math.random() * 14; this.add({ x, y, vx: Math.cos(a) * s * dir, vy: Math.sin(a) * s + 2, c, t: 0, life: 0.18 + Math.random() * 0.25, glow: true, grav: 30, size: 1, drag: 4, streak: true }); }
  }
  dust(x, y, n, c = [0.75, 0.76, 0.85]) { for (let i = 0; i < n; i++) this.add({ x: x + (Math.random() - 0.5) * 0.3, y, vx: (Math.random() - 0.5) * 1.5, vy: 0.6 + Math.random() * 1.2, c, t: 0, life: 0.35 + Math.random() * 0.3, grav: -1, size: 2, drag: 3, fade: 0.5 }); }
  rise(x, y, c) { this.add({ x, y, vx: (Math.random() - 0.5) * 0.6, vy: 2 + Math.random() * 2, c, t: 0, life: 0.6 + Math.random() * 0.4, glow: true, grav: -2, size: 1, drag: 0.5 }); }
  update(dt) {
    const r = this.g.room;
    for (const p of this.p) {
      p.t += dt; p.vy -= p.grav * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.grav > 5 && r && r.solid(Math.floor(p.x), Math.floor(p.y))) { p.y = Math.floor(p.y) + 1.02; p.vy = -p.vy * 0.35; p.vx *= 0.6; }
    }
    this.p = this.p.filter(p => p.t < p.life);
  }
  draw() {
    const L = this.g.gfx.layers, tex = this.g.assets.px;
    for (const p of this.p) {
      const k = 1 - p.t / p.life, a = (p.fade || 1) * Math.min(1, k * 2.5); const s = p.size;
      const x = Math.round(p.x * TILE - s / 2), y = Math.round(p.y * TILE - s / 2);
      if (p.streak) { const len = Math.min(7, Math.hypot(p.vx, p.vy) * 0.35) + 1, ang = Math.atan2(p.vy, p.vx); const o = { color: p.c, alpha: a, rot: ang }; L.glow.quad(tex, 0, 0, 1, 1, x - len / 2, y, len, 1, o); L.ent.quad(tex, 0, 0, 1, 1, x - len / 2, y, len, 1, o); continue; }
      (p.glow ? L.glow : L.ent).quad(tex, 0, 0, 1, 1, x, y, s, s, { color: p.c, alpha: a });
      if (p.glow) L.ent.quad(tex, 0, 0, 1, 1, x, y, s, s, { color: p.c, alpha: a });
    }
  }
}
