// Game: boots the renderer and assets, runs the fixed-step loop, owns the current room and everything
// in it (objects from the kit's terrain data, enemies, shots, loot), room transitions, camera and save.
import { TILE, VIEW_W, VIEW_H, STEP, MOVE, HAZARD_DAMAGE, COIN_VALUE, SOUL_MAX, BIOME_TINT, ABILITY_INFO } from './config.js';
import { PAINTED } from './config.js';
import { Gfx } from './gfx.js';
import { Input } from './input.js';
import { Assets, slug } from './assets.js';
import { Room, AIR, SOLID, SPIKE, hashStr, rng } from './room.js';
import { Player, hexRgb } from './player.js';
import { Enemy, Boss, damageFor, overlap, bodyMoveX, bodyMoveY } from './enemies.js';
import { Particles } from './particles.js';
import { Audio } from './audio.js';
import { Hud } from './hud.js';
import { makeProcArt } from './procart.js';

const Q = new URLSearchParams(location.search);
const SAVE_KEY = 'sleeping-reach-save-v1';
const newSave = () => ({ room: null, abilities: {}, tokens: {}, flags: {}, visited: {}, hp: 5, maxHp: 5, soul: 0, rosaries: 0, shards: 0, needle: 0, maskShards: 0, bench: null, zoneSeen: {}, time: 0 });

class Game {
  constructor() {
    this.canvas = document.getElementById('game'); this.gfx = new Gfx(this.canvas); this.input = new Input(); this.assets = new Assets(this.gfx);
    this.audio = new Audio(); this.parts = new Particles(this); this.time = 0; this.acc = 0; this.last = 0; this.state = 'boot';
    this.enemies = []; this.objs = []; this.hooks = []; this.shots = []; this.projs = []; this.loot = []; this.shocks = []; this.rains = []; this.popups = [];
    this.cam = { x: 0, y: 0, sx: 0, sy: 0 }; this.stopT = 0; this.shakeT = 0; this.shakeA = 0; this.flashT = 0; this.flashD = 1; this.fade = 0; this.fadeTo = 1; this.hurtV = 0; this.cutscene = false; this.transition = null;
    this.fx = { hitstop: t => { this.stopT = Math.max(this.stopT, t); }, shake: (t, a) => { if (a >= this.shakeA || this.shakeT <= 0) { this.shakeT = t; this.shakeD = t; this.shakeA = a; } }, flash: (t, c) => { this.flashT = t; this.flashD = t; this.gfx.fx.flashCol = c || [1, 1, 1]; }, hurtFlash: () => { this.hurtV = 1; } };
    this.timers = []; this.aberr = 0; this.debugAll = Q.has('all'); this.debugDraw = Q.has('debug'); this.noTitle = Q.has('notitle');
  }
  async boot() {
    this.save = this.loadSave(); await this.assets.init(); this.proc = makeProcArt(this.gfx); this.hud = new Hud(this); this.hud.layout(); addEventListener('resize', () => this.hud.layout());
    this.player = new Player(this);
    if (this.debugAll) { for (const a of ['dash', 'walljump', 'doublejump', 'grapple', 'bow', 'spell']) this.save.abilities[a] = 1; for (const z of this.assets.world.tokenGate.from) this.save.tokens['token:' + z] = 1; this.save.needle = +(Q.get('needle') || 2); this.save.soul = SOUL_MAX; }
    if (Q.has('abilities')) for (const a of Q.get('abilities').split(',')) if (a) this.save.abilities[a] = 1;
    const start = Q.get('room') || this.save.room || this.assets.world.start;
    await this.loadRoom(start, Q.get('gate') || (this.save.bench && this.save.bench.room === start && !Q.get('room') ? { x: this.save.bench.x, y: this.save.bench.y } : null));
    if (Q.has('x')) this.player.place(+Q.get('x'), +Q.get('y')), this.snapCam();
    this.state = Q.has('shot') || Q.has('room') ? 'play' : 'title'; this.hud.start(this.state === 'title'); if (Q.has('mute')) this.audio.muted = true;
    addEventListener('keydown', e => { this.audio.unlock(); if (e.code === 'KeyN') this.audio.muted = !this.audio.muted;
      // F2: switch between the painted and the pixel art (reloads; the save keeps your place)
      if (e.code === 'F2') { this.persist(); const q = new URLSearchParams(location.search); q.set('art', PAINTED ? 'pixel' : 'painted'); location.search = q.toString(); } }, { passive: true }); addEventListener('pointerdown', () => this.audio.unlock(), { passive: true });
    this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); window.game = this; document.body.classList.add('ready');
  }
  after(t, fn) { this.timers.push({ t, fn }); }
  wait(t) { return new Promise(r => this.after(t, r)); }
  loadSave() { if (Q.has('new') || Q.has('room')) return newSave(); try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.abilities) return { ...newSave(), ...s }; } catch (e) { } return newSave(); }
  persist() { if (Q.has('room')) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { } }
  has(a) { return !!this.save.abilities[a]; }
  hasAll(list) { return (list || []).every(k => k.startsWith('token:') ? this.save.tokens[k] : this.save.abilities[k]); }
  zoneOf(id) { return this.assets.world.zones.find(z => z.id === id); }

  // ------------------------------------------------------------------ rooms
  async loadRoom(id, entry, opts = {}) {
    const data = typeof id === 'object' ? id : (this.assets.roomBundle && this.assets.roomBundle[id]) || await (await fetch(`data/rooms/${id}.json`)).json(); const prev = this.room; id = data.id;
    this.parts.clear(); this.enemies = []; this.objs = []; this.hooks = []; this.shots = []; this.projs = []; this.loot = []; this.shocks = []; this.rains = []; this.arena = null; this.bossRef = null; this.hud.boss(null);
    const room = new Room(data, this); await room.build(); this.room = room; this.timers = this.timers.filter(t => t.keep); this.transition = false; this.respawning = false; this.player.control = true; this.autoWalk = null; this.input.virtual = {}; this.entryArc = null;
    const p = this.player; p.atk = null; p.grap = null; p.dashT = 0; p.trail = []; p.fx = []; p.entryShield = 0.8;
    if (entry && typeof entry === 'object') { p.place(entry.x, entry.y); }
    else if (!entry && data.objects.some(o => o.k === 'bench')) { const b = data.objects.find(o => o.k === 'bench'); p.place(b.x - 1.5, b.y); }
    else {
      const g = room.gateById[entry] || room.gates.find(g => g.dir === 'left' || g.dir === 'right') || room.gates[0]; let x = g.x + 0.5, y = g.y;
      if (g.dir === 'left') { x = 0.7; } else if (g.dir === 'right') { x = room.w - 0.7; } else if (g.dir === 'top') { y = room.h - 2.2; } else if (g.dir === 'bot') { y = 0.3; }
      const keepV = opts.vel; p.place(x, y); this.unstick(p);
      if (g.dir === 'left') { p.face = 1; p.vx = MOVE.run; } else if (g.dir === 'right') { p.face = -1; p.vx = -MOVE.run; }
      else if (g.dir === 'bot') {
        // coming up through a hole in the floor: pop up and land on the nearest ledge beside the opening
        // a cracked floor over the hole bursts open, and a seal opens if you already hold what it asks for
        for (const gr of room.groups.values()) if (!gr.open && Math.abs(gr.cx - (g.x + 1.5)) < 5 && gr.cy < 10 && (gr.kind === 'brk' || (gr.kind === 'seal' && this.hasAll(gr.need)))) room.openGroup(gr, true);
        const A = this.entryArcFor(x, y, keepV && keepV.vx ? Math.sign(keepV.vx) : 0);
        if (A && A.place) { p.place(A.place.x, A.place.y + 0.001); }
        else if (A) { this.entryArc = A; p.face = A.x1 >= x ? 1 : -1; p.control = false; }
        else { p.vy = 34; p.jumping = false; p.onGround = false; }
        this.autoWalk = null;
      }
      else if (g.dir === 'top') { p.vy = -6; }
      if (g.dir === 'left' || g.dir === 'right') this.autoWalk = { dir: g.dir === 'left' ? 1 : -1, t: 0.1 };
    }
    { const q = this.entryArc ? { x: this.entryArc.x1, y: this.entryArc.y1 } : this.nearestStandable(p.x, p.y, 30); if (q) p.safe = q; }
    this.save.visited[id] = 1; this.save.room = id;
    await this.spawnObjects(); this.snapCam();
    // environment from the kit's biome look
    const look = data.look, amb = hexRgb(look.ambient || '#888888'), k = (look.intensity || 0.8) * (room.dark ? 0.34 : 0.74), tint = room.tint, e = this.gfx.env;
    e.ambient = [amb[0] * k * 0.9, amb[1] * k * 0.95, amb[2] * k * 1.08].map(v => v * (PAINTED ? 1.3 : 1));   // painted art is drawn for full brightness
    e.fog = tint.fog; e.fogAmt = tint.fogAmt * (room.dark ? 0.8 : 1.15); e.bgTint = room.dark ? [0.5, 0.52, 0.62] : [0.98, 1.0, 1.08];
    e.sat = Math.min(1.15, (look.saturation || 0.8) + 0.28); e.grade = look.gradeCurve || null; e.fgTint = [0.5, 0.5, 0.6];
    // painted: the decoded depth model has no fog; depth brightness is baked into each piece and lit like the play plane
    if (PAINTED) { e.fog = [0, 0, 0]; e.fogAmt = 0; e.bgTint = e.ambient.map(v => Math.min(1, v)); e.fgTint = e.bgTint; }
    e.vignette = room.dark ? 0.5 : 0.26; e.bloom = 0.8;
    this.audio.setBiome(data.biome, room.dark);
    const z = this.zoneOf(room.zone); if (z && prev && prev.zone !== room.zone) { this.hud.areaTitle(z.name, this.save.zoneSeen[z.id] ? '' : 'new region'); this.save.zoneSeen[z.id] = 1; }
    this.fade = 0; this.fadeTo = 1; this.persist();
  }
  async spawnObjects() {
    const room = this.room, d = room.data, A = this.assets, f = this.save.flags, W = A.world;
    for (const o of d.objects) {
      if (o.k === 'hook') this.hooks.push({ x: o.x + 0.5, y: o.y + 0.5, t: Math.random() * 6 });
      else if (o.k === 'bench') this.objs.push({ k: 'bench', x: o.x + 0.5, y: o.y, r: 1.6 });
      else if (o.k === 'npc') this.objs.push({ k: 'npc', x: o.x + 0.5, y: o.y, r: 1.8, shop: room.data.role === 'shop', seed: hashStr(room.id + o.x) });
      else if (o.k === 'item') { if (!f[`item:${room.id}:${o.x},${o.y}`]) this.objs.push({ k: 'item', x: o.x + 0.5, y: o.y, r: 1.1, key: `item:${room.id}:${o.x},${o.y}`, seed: hashStr(room.id + 'i' + o.x) }); }
      else if (o.k === 'token') this.objs.push({ k: 'token', x: o.x + 0.5, y: o.y, r: 1.8, token: o.token, got: !!this.save.tokens[o.token] });
      else if (o.k === 'lever') this.objs.push({ k: 'lever', x: o.x + 0.5, y: o.y, opens: o.opens, key: room.leverKeyFor(o.opens), on: !!f[room.leverKeyFor(o.opens)], t: 9 });
      else if (o.k === 'grant') this.objs.push({ k: 'grant', x: o.x + 0.5, y: o.y, r: o.via === 'pickup' ? 1.0 : 2.0, ability: o.ability, via: o.via, name: o.name, got: !!this.save.abilities[o.ability] });
      else if (o.k === 'arena') { if (!f['arena:' + room.id]) this.arena = { x: o.x + 0.5, y: o.y, waves: d.waves || [], wave: -1, state: 'wait', t: 0 }; }
      else if (o.k === 'boss') { if (!f['boss:' + room.id]) { const def = W.bosses[o.name] || { name: o.name, hp: o.hp, contact: 2, phases: 2 }; const art = await A.loadEnemy(o.name); const b = new Boss(this, { ...def, tier: (this.zoneOf(room.zone) || {}).tier || 0 }, o.x + 0.5, o.y, art, slug(o.name)); this.enemies.push(b); this.bossRef = b; } }
      else if (o.k === 'enemy') { if (this.arena) continue; const def = W.roster[o.name] || { name: o.name, hp: o.hp, contact: 1, shellShards: 2, rosaries: [0, 0, 0], ai: 'walker' }; const art = await A.loadEnemy(o.name); const e = new Enemy(this, def, o.x + 0.5, o.y + (o.mode === 'air' ? 0 : 0), art, { mode: o.mode }); this.enemies.push(e); }
    }
    // nothing may ambush the doorway: enemies standing near the entry point are walked back along their floor and start calm
    const p0 = this.player;
    for (const e of this.enemies) { if (e.boss) continue; e.cool = Math.max(e.cool, 1.2); if (Math.hypot(e.x - p0.x, e.y - p0.y) > 9) continue; const dir = e.x >= p0.x ? 1 : -1; let x = e.x; for (let i = 0; i < 12 && Math.abs(x - p0.x) < 10; i++) { const nx = x + dir; if (room.solid(Math.floor(nx), Math.floor(e.y + 0.3)) || (!e.fly && !room.solid(Math.floor(nx), Math.floor(e.y - 0.6)))) break; x = nx; } e.x = e.homeX = x; e.dir = dir; }
    for (const g of d.gates) if (g.dir === 'door') this.objs.push({ k: 'door', x: g.x + 0.5, y: g.y, r: 1.3, gate: g });
    // boss grant (ability handed over when the zone boss falls)
    const z = W.zones.find(z => z.id === room.zone); this.bossGrant = null;
    if (z && z.boss && z.boss.room === room.id) { const g = z.grants.find(g => g.via === 'boss'); if (g && !this.save.abilities[g.ability]) { this.bossGrant = g; if (f['boss:' + room.id]) this.objs.push({ k: 'grant', x: room.w / 2, y: this._floorAt(room.w / 2), r: 1.0, ability: g.ability, via: 'pickup', name: g.name }); } }
  }
  hazardNear(x, y) { const r = this.room; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (r.hazardAt(x + dx, y + dy)) return true; return false; }
  nearestStandable(x, y, R) { const x0 = Math.floor(x), y0 = Math.floor(y); for (let rad = 0; rad <= R; rad++) { let best = null; for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue; const xx = x0 + dx, yy = y0 + dy; if (this.standable(xx, yy) && !this.hazardNear(xx, yy) && (!best || Math.abs(dy) < Math.abs(best.y - y0))) best = { x: xx + 0.5, y: yy }; } if (best) return best; } return null; }
  // standable spot (feet cell free, two cells of headroom, solid floor below) nearest to (x, y)
  standable(x, y) { const r = this.room; return x >= 1 && x < r.w - 1 && y >= 1 && y < r.h - 1 && !r.solid(x, y) && !r.solid(x, y + 1) && !r.solid(x, y + 2 > r.h - 1 ? y + 1 : y + 2) && r.solid(x, y - 1) && !r.hazardAt(x, y) && !r.hazardAt(x, y - 1); }
  bodyBlocked(x, y) { const r = this.room, p = this.player, hw = p.w / 2 - 0.02; for (let yy = Math.floor(y + 0.05); yy <= Math.floor(y + p.h - 0.05); yy++) for (let xx = Math.floor(x - hw); xx <= Math.floor(x + hw); xx++) if (r.solid(xx, yy)) return true; return false; }
  arcAt(a, k) { if (k < 0.5) { const u = k / 0.5; return [a.x0, a.y0 + (a.top - a.y0) * (1 - (1 - u) * (1 - u))]; } const u = (k - 0.5) / 0.5; return [a.x0 + (a.x1 - a.x0) * Math.sin(u * Math.PI / 2), a.top + (a.y1 - a.top) * u * u]; }
  // the first ledge beside a floor opening whose pop-up arc is clear of terrain
  entryArcFor(hx, y0, prefer) {
    const r = this.room, x0 = Math.floor(hx), cands = [];
    for (let y = 1; y < Math.min(r.h - 2, 48); y++) for (let dx = -16; dx <= 16; dx++) { const x = x0 + dx; if (Math.abs(dx) < 2 || x < 1 || x >= r.w - 1 || !this.standable(x, y)) continue; cands.push({ x: x + 0.5, y, d: Math.abs(dx) + y * 0.6 + (prefer && Math.sign(dx) !== prefer ? 2 : 0) }); }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands.slice(0, 60)) for (const lift of [2.6, 3.6, 5]) { const a = { x0: hx, y0, x1: c.x, y1: c.y, top: c.y + lift, t: 0, T: 0.5 + Math.min(0.3, Math.abs(c.y - y0) * 0.02) }; let ok = true; for (let k = 0.04; k <= 1.0001 && ok; k += 0.04) { const [x, y] = this.arcAt(a, k); if (y > 0.6 && this.bodyBlocked(x, y)) ok = false; } if (ok) return a; }
    return cands.length ? { place: cands[0] } : null;
  }
  ledgeBeside(hx, prefer) {
    const r = this.room, x0 = Math.floor(hx); let best = null, bd = 1e9;
    for (let y = 1; y < Math.min(r.h - 2, 40); y++) for (let dx = -14; dx <= 14; dx++) { const x = x0 + dx; if (x < 1 || x >= r.w - 1 || !this.standable(x, y)) continue; let sideOk = true; for (let k = 0; k < 3; k++) if (r.solid(x0, y + k + 1)) sideOk = false;
      const d = Math.abs(dx) * 1.0 + y * 0.6 + (prefer && Math.sign(dx) !== prefer ? 2 : 0) + (sideOk ? 0 : 6); if (Math.abs(dx) < 2) continue; if (d < bd) { bd = d; best = { x: x + 0.5, y }; } }
    return best;
  }
  // if a spawn point lands inside solid (or in a closed gate), move to the nearest free spot
  unstick(p) { const r = this.room, hw = p.w / 2 - 0.02; const blocked = (x, y) => { for (let yy = Math.floor(y + 0.05); yy <= Math.floor(y + p.h - 0.05); yy++) for (let xx = Math.floor(x - hw); xx <= Math.floor(x + hw); xx++) if (r.solid(xx, yy)) return true; return false; };
    if (!blocked(p.x, p.y)) return; for (let rad = 1; rad < 12; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue; const x = Math.floor(p.x) + dx + 0.5, y = Math.floor(p.y) + dy; if (y < 0 || y >= r.h - 2 || x < 0.5 || x > r.w - 0.5) continue; if (!blocked(x, y)) { p.place(x, y + 0.01); return; } } }
  _floorAt(x) { const r = this.room; for (let y = r.h - 2; y > 0; y--) if (!r.solid(Math.floor(x), y) && r.solid(Math.floor(x), y - 1)) { let ok = true; for (let k = 0; k < 3; k++) if (r.solid(Math.floor(x), y + k)) ok = false; if (ok) return y; } return 4; }
  snapCam() { const p = this.player, lim = this.room.cameraClamp(p.x, p.y + 1); this.cam.x = Math.max(lim[0], Math.min(lim[2], p.x)); this.cam.y = Math.max(lim[1], Math.min(lim[3], p.y + 2.6)); this.camLim = lim; }
  async changeRoom(gate, vel) {
    if (this.transition) return; this.transition = true; this.fadeTo = 0; this.audio.play('door'); const p = this.player; p.control = false;
    await this.wait(0.17); await this.loadRoom(gate.to, gate.entry, { vel }); p.control = true; this.transition = false;
  }

  // deterministic stepping for automated playtests: script = [[frames, 'right+jump'], ...]
  sim(script) { const I = this.input; this.simulating = true; for (const [n, keys] of script) { for (let i = 0; i < n; i++) { I.virtual = {}; for (const k of (keys || '').split('+').filter(Boolean)) I.virtual[k] = true; I.poll(STEP); if (this.stopT > 0) this.stopT = 0; this.step(STEP); this.time += STEP; } } I.virtual = {}; this.simulating = false; const p = this.player; return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), vx: +p.vx.toFixed(2), vy: +p.vy.toFixed(2), ground: p.onGround, hp: this.save.hp, room: this.room.id }; }
  // ------------------------------------------------------------------ frame loop
  frame(now) {
    requestAnimationFrame(t => this.frame(t)); let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; if (this.forceDt) dt = this.forceDt;
    if (this.simulating) return; if (this.freeze) { this.render(1); return; } this.input.poll(dt); this.audio.update(dt);
    if (this.state === 'title') { this.time += dt; if (this.input.anyPressed) { this.audio.unlock(); this.state = 'play'; this.hud.start(false); const z = this.zoneOf(this.room.zone); this.hud.areaTitle(z.name, ''); this.save.zoneSeen[z.id] = 1; } this.fade = Math.min(1, this.fade + dt * 1.2); this.parts.update(dt); this.updateAmbient(dt); this.updateCamera(dt, true); this.render(1); return; }
    if (this.input.pressed.pause && !this.hud.dialog && !this.hud.mapOpen) { this.paused = !this.paused; this.hud.pause(this.paused); }
    if (this.input.pressed.map && !this.hud.dialog && !this.paused) this.hud.toggleMap();
    if (this.hud.mapOpen) { const mp = this.hud.mapPan; mp.x += this.input.axisX * dt * 160; mp.y -= this.input.axisY * dt * 160; this.hud.drawMap(); this.render(1); return; }
    if (this.paused) { this.render(1); return; }
    if (this.hud.updateDialog(dt)) { this.time += dt; this.hud.update(dt); this.updateCamera(dt); this.render(1); return; }
    if (this.stopT > 0) { this.stopT -= dt; dt = 0; }
    this.acc += dt; let n = 0;
    while (this.acc >= STEP && n++ < 8) { this.step(STEP); this.acc -= STEP; }
    if (n >= 8) this.acc = 0;
    this.time += dt; this.save.time += dt; this.hud.update(dt); this.updateCamera(dt); this.render(this.acc / STEP);
  }
  step(dt) {
    const p = this.player, room = this.room, I = this.input;
    if (this.timers.length) { const due = []; for (const t of this.timers) { t.t -= dt; if (t.t <= 0) due.push(t); } if (due.length) { this.timers = this.timers.filter(t => t.t > 0); for (const t of due) t.fn(); } }
    if (this.autoWalk) { this.autoWalk.t -= dt; I.virtual[this.autoWalk.dir > 0 ? 'right' : 'left'] = true; if (this.autoWalk.t <= 0) { I.virtual = {}; this.autoWalk = null; } }
    if (this.entryArc) { const a = this.entryArc; a.t += dt; const k = Math.min(1, a.t / a.T); p.px = p.x; p.py = p.y;
      // rise straight up out of the hole, then drift across onto the ledge
      [p.x, p.y] = this.arcAt(a, k); p.vy = k < 0.5 ? 12 : -10; p.onGround = false; p._anim(dt);
      if (k >= 1) { this.entryArc = null; p.place(a.x1, a.y1 + 0.001); p.control = true; p._land(); } }
    else p.update(dt);
    for (const e of this.enemies) e.update(dt); this.enemies = this.enemies.filter(e => !e.remove);
    this.updateAmbient(dt); this.updateShots(dt); this.updateLoot(dt); this.updateObjects(dt); this.updateArena(dt); this.parts.update(dt);
    for (const g of room.groups.values()) if (g.open) g.t += dt;
    // seals dissolve when the player holds everything their gate asks for
    for (const g of room.groups.values()) if (g.kind === 'seal' && !g.open && this.hasAll(g.need) && Math.hypot(p.x - g.cx, p.y - g.cy) < 7) { room.openGroup(g); this.audio.play('seal'); this.fx.shake(0.4, 3); this.fx.flash(0.2, [1, 0.95, 0.8]); for (const [x, y] of g.cells) this.parts.burst(x + 0.5, y + 0.5, 5, { c: [1, 0.92, 0.7], sp: 5, glow: true, grav: -4, life: 0.9 }); }
    // leaving through a gate
    if (!this.transition && !p.dead) {
      let dir = null; if (p.x < 0.05) dir = 'left'; else if (p.x > room.w - 0.05) dir = 'right'; else if (p.y > room.h - 0.9) dir = 'top'; else if (p.y < -0.6) dir = 'bot';
      if (dir) {
        if (this.arenaLocked()) { p.x = Math.max(0.5, Math.min(room.w - 0.5, p.x)); }
        else { let best = null, bd = 1e9; for (const g of room.gates) { if (g.dir !== dir) continue; const d = dir === 'left' || dir === 'right' ? Math.abs(g.y - p.y) : Math.abs(g.x + 0.5 - p.x); if (d < bd) { bd = d; best = g; } }
          // a lever gate that has not been opened from its far side is a closed exit: bump against it instead of passing
          const shut = best && best.object && best.object.kind === 'lever' && !this.save.flags['lever:' + [room.id, best.to].sort().join('|')];
          if (shut) { if (dir === 'left' || dir === 'right') { p.x = Math.max(0.5, Math.min(room.w - 0.5, p.x)); p.vx = 0; } else if (dir === 'top') { p.y = room.h - 1 - p.h; p.vy = Math.min(p.vy, 0); } else { p.y = -0.5; p.vy = 0; } if (!this._shutT || this.time - this._shutT > 2) { this._shutT = this.time; this.hud.toast('A gate is shut from the other side'); this.audio.play('thud'); } }
          else if (best) this.changeRoom(best, { vx: p.vx }); else { p.x = Math.max(0.5, Math.min(room.w - 0.5, p.x)); if (p.y < -0.6) this.hazardHit(-1, -1); } }
      }
    }
    if (this.shakeT > 0) this.shakeT -= dt; if (this.flashT > 0) this.flashT -= dt; this.hurtV = Math.max(0, this.hurtV - dt * 1.6); this.aberr = Math.max(0, this.aberr - dt * 0.03);
    this.fade += Math.sign(this.fadeTo - this.fade) * Math.min(Math.abs(this.fadeTo - this.fade), dt * 5.5);
    for (const h of this.hooks) h.t += dt; for (const q of this.popups) q.t += dt; this.popups = this.popups.filter(q => q.t < 0.9);
  }
  updateCamera(dt, idle) {
    const p = this.player, room = this.room, c = this.cam; if (!room) return;
    const lim = room.cameraClamp(p.x, p.y + 1); if (!this.camLim) this.camLim = lim; for (let i = 0; i < 4; i++) this.camLim[i] += (lim[i] - this.camLim[i]) * Math.min(1, dt * 5);
    this.lookX = (this.lookX || 0) + (p.face * 2.2 - (this.lookX || 0)) * Math.min(1, dt * 2); const lookY = this.input.down.down && p.onGround ? -4 : this.input.down.up && p.onGround && Math.abs(p.vx) < 0.1 ? 3 : 0; this.lookY = (this.lookY || 0) + (lookY - (this.lookY || 0)) * Math.min(1, dt * 2);
    let tx = p.x + this.lookX, ty = p.y + 2.6 + this.lookY + Math.max(-3, Math.min(0, p.vy * 0.12));
    if (this.bossRef && this.bossRef.state !== 'sleep' && !this.bossRef.dead) { const b = this.bossRef; tx = (p.x * 2 + b.x) / 3; ty = Math.max(ty, Math.min(b.y + b.h + 1.2 - VIEW_H / TILE / 2 + 1.5, p.y + VIEW_H / TILE / 2 - 2.5)); }
    tx = Math.max(this.camLim[0], Math.min(this.camLim[2], tx)); ty = Math.max(this.camLim[1], Math.min(this.camLim[3], ty));
    c.x += (tx - c.x) * Math.min(1, dt * 7); c.y += (ty - c.y) * Math.min(1, dt * (Math.abs(ty - c.y) > 3 ? 9 : 5));
    const hw = VIEW_W / TILE / 2, hh = VIEW_H / TILE / 2; if (room.w >= hw * 2) c.x = Math.max(hw, Math.min(room.w - hw, c.x)); if (room.h + 6 >= hh * 2) c.y = Math.max(hh - 3, Math.min(room.h - hh + 3, c.y));
    if (this.shakeT > 0) { const k = this.shakeA * (this.shakeT / (this.shakeD || 1)) / TILE; c.sx = (Math.random() * 2 - 1) * k; c.sy = (Math.random() * 2 - 1) * k; } else c.sx = c.sy = 0;
  }

  // biome weather and drifting life, spawned only around the camera
  updateAmbient(dt) {
    const room = this.room, c = this.cam, P = this.parts, life = room.tint.life, acc = room.tint.accent; if (P.p.length > 700) return;
    const rx = () => c.x + (Math.random() - 0.5) * 28, ry = () => c.y + (Math.random() - 0.5) * 16; const free = (x, y) => !room.solid(Math.floor(x), Math.floor(y));
    const spawn = (rate, fn) => { let n = rate * dt; while (n > 0) { if (n >= 1 || Math.random() < n) fn(); n -= 1; } };
    if (life === 'snow') spawn(55, () => { const x = rx(), y = c.y + 8 + Math.random() * 2; if (free(x, y)) P.add({ x, y, vx: -2.5 - Math.random() * 2, vy: -3 - Math.random() * 3, c: [0.92, 0.96, 1], t: 0, life: 4, grav: 0.5, size: Math.random() < 0.25 ? 2 : 1, drag: 0, fade: 0.85, soft: true }); });
    else if (life === 'embers') spawn(14, () => { const x = rx(), y = c.y - 7 + Math.random() * 6; if (free(x, y)) P.add({ x, y, vx: (Math.random() - 0.5) * 1.5, vy: 1.5 + Math.random() * 2.5, c: [1, 0.55 + Math.random() * 0.3, 0.2], t: 0, life: 2 + Math.random() * 2, grav: -0.6, size: 1, drag: 0.2, glow: true, soft: true, sway: 1 }); });
    else if (life === 'spores') spawn(9, () => { const x = rx(), y = ry(); if (free(x, y)) P.add({ x, y, vx: (Math.random() - 0.5) * 0.6, vy: 0.2 + Math.random() * 0.5, c: [0.7, 1, 0.45], t: 0, life: 3 + Math.random() * 3, grav: 0, size: 1, drag: 0, glow: true, soft: true, sway: 0.6, pulse: true }); });
    else if (life === 'leaves') spawn(5, () => { const x = rx(), y = c.y + 6 + Math.random() * 3; if (free(x, y)) P.add({ x, y, vx: -0.8 - Math.random(), vy: -1.2 - Math.random(), c: Math.random() < 0.5 ? [0.45, 0.7, 0.3] : [0.75, 0.7, 0.3], t: 0, life: 6, grav: 0.3, size: 2, drag: 0.1, soft: true, sway: 2.2, fade: 0.9 }); });
    else if (life === 'sparkle') spawn(10, () => { const x = rx(), y = ry(); if (free(x, y)) P.add({ x, y, vx: 0, vy: 0.3, c: [[1, 0.8, 1], [0.75, 0.95, 1], [1, 0.95, 0.75]][Math.floor(Math.random() * 3)], t: 0, life: 0.7 + Math.random() * 0.8, grav: 0, size: 1, drag: 0, glow: true, soft: true, pulse: true, cross: true }); });
    else if (life === 'drips') spawn(3.5, () => { const x = Math.floor(rx()) + 0.2 + Math.random() * 0.6; let y = Math.floor(c.y + 8); while (y > c.y - 6 && !(room.solid(Math.floor(x), y + 1) && free(x, y))) y--; if (y > c.y - 6) P.add({ x, y: y + 0.9, vx: 0, vy: 0, c: [0.6, 0.95, 1], t: 0, life: 2.5, grav: 26, size: 1, drag: 0, glow: true, tall: 3, splash: true }); });
    else if (life === 'candle') spawn(6, () => { const x = rx(), y = ry(); if (free(x, y)) P.add({ x, y, vx: (Math.random() - 0.5) * 0.4, vy: 0.5 + Math.random() * 0.5, c: [1, 0.85, 0.55], t: 0, life: 2.5 + Math.random() * 2, grav: -0.1, size: 1, drag: 0, glow: true, soft: true, pulse: true, sway: 0.4 }); });
  }
  // ------------------------------------------------------------------ combat plumbing
  playerHit(box, atk, p) {
    const def = atk.def, room = this.room; let any = false;
    for (const e of this.enemies) {
      if (e.dead || p.atkHit.has(e)) continue; if (!overlap(box, e.box())) continue; p.atkHit.add(e);
      const dmg = damageFor(this, e.def, def.dmg); const dir = def.dir ? 0 : p.face; const r = e.takeHit(dmg, dir || (e.x > p.x ? 1 : -1), def.kb, false, atk);
      if (!r) continue; any = true; if (r === 'block') continue;
      const hx = Math.max(box.x0, Math.min(box.x1, e.x)), hy = Math.max(box.y0, Math.min(box.y1, e.cy));
      this.hitFx(hx, hy, p.face, def.big); this.fx.hitstop(e.dead ? def.stop * 1.4 : def.stop); this.fx.shake(def.big ? 0.22 : 0.12, def.big ? 5 : 2.5); this.audio.play(def.big ? 'hitBig' : 'hit'); p.onHit(atk, e);
    }
    // breakable walls and levers
    if (!p.atkHit.has('world')) {
      const x0 = Math.floor(box.x0), x1 = Math.floor(box.x1), y0 = Math.floor(box.y0), y1 = Math.floor(box.y1); let grp = null, spike = false;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const g = room.groupAt(x, y); if (g && g.kind === 'brk' && !g.open) grp = g; if (room.hazardAt(x, y)) spike = true; }
      if (grp) { p.atkHit.add('world'); grp.hp--; grp.shake = 0.2; this.audio.play('break'); this.fx.hitstop(0.05); this.fx.shake(0.15, 3); this.parts.burst(grp.cx, grp.cy, 10, { c: [0.6, 0.6, 0.7], sp: 7 }); p.vx = -p.face * 4; if (grp.hp <= 0) { room.openGroup(grp); this.fx.shake(0.35, 6); for (const [x, y] of grp.cells) this.parts.burst(x + 0.5, y + 0.5, 8, { c: [0.55, 0.55, 0.66], sp: 9, size: 2 }); this.hud.toast('A hidden way opens'); this.persist(); } }
      for (const o of this.objs) if (o.k === 'lever' && !o.on && o.x > box.x0 - 0.4 && o.x < box.x1 + 0.4 && o.y + 0.8 > box.y0 && o.y < box.y1) { p.atkHit.add('world'); o.on = true; o.t = 0; this.audio.play('lever'); this.fx.shake(0.3, 3); this.save.flags[o.key] = 1; const g = room.groups.get(o.key); if (g) room.openGroup(g); this.hud.toast('A gate grinds open'); this.persist(); }
      if (spike && def.dir === 'down' && !p.atkHit.has('pogo')) { p.atkHit.add('pogo'); p.pogo(); this.audio.play('clang'); this.parts.sparks(p.x, box.y0, 1, 5); this.parts.sparks(p.x, box.y0, -1, 5); this.fx.hitstop(0.04); }
    }
    return any;
  }
  hitFx(x, y, dir, big) {
    const ac = this.room.tint.accent; this.parts.sparks(x, y, dir, big ? 12 : 7, [Math.min(1, ac[0] * 0.4 + 0.65), Math.min(1, ac[1] * 0.4 + 0.6), Math.min(1, ac[2] * 0.4 + 0.55)]); this.parts.burst(x, y, big ? 6 : 3, { c: ac, sp: 6, glow: true, life: 0.25 });
    this.popups.push({ k: 'flash', x, y, t: 0, s: big ? 1.5 : 1 });
  }
  spawnShot(kind, x, y, dir) { const big = kind === 'big'; this.shots.push({ kind, x, y, vx: dir * (kind === 'arrow' ? 30 : 22), vy: 0, dir, t: 0, life: 1.6, dmg: kind === 'arrow' ? 0.7 : 2.2, pierce: kind !== 'arrow' ? 3 : 0, hit: new Set() }); const A = this.assets; this.player.spawnFx(kind === 'arrow' ? 'VFX_Shot_Arrow_Release' : 'VFX_Shot_Basic_Muzzle', x, y, { flip: dir < 0 }); }
  spawnProj(o) { this.projs.push({ t: 0, life: 4, r: 0.35, ...o }); }
  spawnShock(x, y, dir, dmg) { this.shocks.push({ x, y, dir, dmg, t: 0, life: 0.9 }); }
  spawnRain(x, delay, dmg) { this.rains.push({ x, t: -delay, dmg, y: this._ceilAt(x) }); }
  _ceilAt(x) { const r = this.room, fy = this._floorAt(x); for (let y = fy; y < r.h; y++) if (r.solid(Math.floor(x), y)) return y; return r.h; }
  updateShots(dt) {
    const room = this.room, p = this.player;
    for (const s of this.shots) {
      s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; if (Math.random() < dt * 60) this.parts.add({ x: s.x - s.dir * 0.5, y: s.y + (Math.random() - 0.5) * 0.3, vx: -s.dir * 2, vy: (Math.random() - 0.5) * 2, c: s.kind === 'arrow' ? [0.8, 0.95, 1] : [1, 0.8, 1], t: 0, life: 0.3, glow: true, grav: 0, size: 1, drag: 2 });
      let dead = s.t > s.life || room.solid(Math.floor(s.x), Math.floor(s.y));
      for (const e of this.enemies) { if (e.dead || s.hit.has(e)) continue; const b = e.box(); if (s.x > b.x0 - 0.3 && s.x < b.x1 + 0.3 && s.y > b.y0 - 0.2 && s.y < b.y1 + 0.2) { s.hit.add(e); const r = e.takeHit(damageFor(this, e.def, s.dmg), s.dir, s.kind === 'arrow' ? 3 : 8, false, null); if (r) { this.hitFx(s.x, s.y, s.dir, s.kind !== 'arrow'); this.audio.play('hit'); this.fx.hitstop(0.03); this.fx.shake(0.1, 2); } if (s.pierce-- <= 0) dead = true; } }
      const g = room.groupAt(Math.floor(s.x + s.dir * 0.3), Math.floor(s.y)); if (g && g.kind === 'brk' && !g.open) dead = true;
      for (const o of this.objs) if (o.k === 'lever' && !o.on && Math.abs(o.x - s.x) < 0.7 && Math.abs(o.y + 0.5 - s.y) < 0.9) { o.on = true; o.t = 0; this.audio.play('lever'); this.save.flags[o.key] = 1; const gg = room.groups.get(o.key); if (gg) room.openGroup(gg); this.hud.toast('A gate grinds open'); dead = true; }
      if (dead) { s.dead = true; this.player.fx.push({ name: s.kind === 'arrow' ? 'VFX_Shot_Arrow_Impact' : 'VFX_Shot_Basic_Impact', x: s.x, y: s.y, t: 0, life: 0.3, flip: s.dir < 0 }); this.parts.sparks(s.x, s.y, -s.dir, 5, [0.8, 0.9, 1]); }
    }
    this.shots = this.shots.filter(s => !s.dead);
    const pb = { x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y, y1: p.y + p.h };
    for (const q of this.projs) {
      q.t += dt; q.vy -= (q.grav || 0) * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.t > q.life || room.solid(Math.floor(q.x), Math.floor(q.y))) { q.dead = true; this.parts.burst(q.x, q.y, 8, { c: q.kind === 'spit' ? [0.7, 1, 0.4] : room.tint.accent, sp: 5, glow: true }); }
      else if (q.x > pb.x0 - q.r && q.x < pb.x1 + q.r && q.y > pb.y0 - q.r && q.y < pb.y1 + q.r) { if (p.hurt(q.dmg, q.x - q.vx)) q.dead = true; }
      // the player's slash can cut projectiles down
      if (!q.dead && p.atk && p.atk.def.hit.includes(p.frame)) { const b = p._hitBox(p.atk); if (b && q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1) { q.dead = true; this.audio.play('clang'); this.parts.sparks(q.x, q.y, p.face, 8, room.tint.accent); this.fx.hitstop(0.04); p.save.soul = Math.min(SOUL_MAX, p.save.soul + 4); } }
    }
    this.projs = this.projs.filter(q => !q.dead);
    for (const s of this.shocks) { s.t += dt; s.x += s.dir * 13 * dt; const fy = s.y; if (room.solid(Math.floor(s.x), Math.floor(fy + 0.3)) || !room.solid(Math.floor(s.x), Math.floor(fy - 0.5))) s.t = 9; if (Math.abs(p.x - s.x) < 0.7 && p.y < fy + 1.3 && p.y > fy - 0.5) p.hurt(s.dmg, s.x - s.dir); if (Math.random() < dt * 40) this.parts.dust(s.x, fy, 1, [0.9, 0.9, 1]); }
    this.shocks = this.shocks.filter(s => s.t < s.life);
    for (const r of this.rains) { r.t += dt; if (r.t > 0.55) { const fy = this._floorAt(r.x); const y = r.y - (r.t - 0.55) * 34; if (y <= fy) { r.dead = true; this.parts.burst(r.x, fy, 10, { c: room.tint.accent, sp: 7, glow: true }); this.audio.play('thud'); } else if (Math.abs(p.x - r.x) < 0.7 && p.y + p.h > y - 1.2 && p.y < y + 0.5) p.hurt(r.dmg, r.x); r.cy = y; } }
    this.rains = this.rains.filter(r => !r.dead);
  }
  dropLoot(x, y, def) {
    const add = (kind, val) => this.loot.push({ kind, val, x, y, vx: (Math.random() - 0.5) * 9, vy: 5 + Math.random() * 7, t: 0, w: 0.3, h: 0.3 });
    for (let i = 0; i < (def.shellShards || 0); i++) add('shard', 1);
    const r = def.rosaries || [0, 0, 0]; for (let k = 0; k < 3; k++) for (let i = 0; i < r[k]; i++) add('rosary' + k, COIN_VALUE[k]);
  }
  updateLoot(dt) {
    const p = this.player, room = this.room;
    for (const l of this.loot) {
      l.t += dt; const dx = p.x - l.x, dy = p.y + 0.7 - l.y, d = Math.hypot(dx, dy);
      if (l.t > 0.45 && d < 4.5) { const k = (l.t > 0.8 ? 46 : 30) / Math.max(0.5, d); l.vx += dx * k * dt; l.vy += dy * k * dt; l.vx *= Math.pow(0.02, dt); l.vy *= Math.pow(0.02, dt); l.x += l.vx * dt; l.y += l.vy * dt; }
      else { l.vy = Math.max(-22, l.vy - 45 * dt); if (bodyMoveX(l, l.vx * dt, room)) l.vx *= -0.5; const hy = bodyMoveY(l, l.vy * dt, room); if (hy < 0) { l.vy = Math.abs(l.vy) > 3 ? -l.vy * 0.45 : 0; l.vx *= 0.7; } else if (hy > 0) l.vy = 0; }
      if (l.t > 0.3 && d < 0.8) { l.dead = true; if (l.kind === 'shard') this.save.shards += 1; else this.save.rosaries += l.val; this.audio.play(l.kind === 'shard' ? 'pickup' : 'coin'); this.parts.burst(l.x, l.y, 3, { c: l.kind === 'shard' ? [0.7, 0.9, 1] : [1, 0.85, 0.5], sp: 3, glow: true, life: 0.25 }); }
      if (l.t > 25) l.dead = true;
    }
    this.loot = this.loot.filter(l => !l.dead);
  }
  onEnemyDead(e) { }
  hazardHit(cx, cy) {
    const p = this.player, room = this.room; if (p.dead || this.respawning) return;
    let hz = null; for (const h of room.hazards) { const b = h.box; if (cx >= b[0] - 1 && cx <= b[2] + 1 && cy >= b[1] - 1 && cy <= b[3] + 1) { hz = h; break; } }
    const dmg = HAZARD_DAMAGE[(hz && hz.type) || 'SPIKES'] || 1; const was = p.invul; p.invul = 0; p.hurt(dmg, p.x - p.face); if (p.dead) return;
    this.respawning = true; this.fadeTo = 0; p.control = false; p.vx = 0;
    // respawn on the last safe footing the player actually stood on (never across the hazard); the kit's marker is the fallback
    const ok = q => q && this.standable(Math.floor(q.x), Math.floor(q.y + 0.05)) && !this.hazardNear(Math.floor(q.x), Math.floor(q.y + 0.05));
    let m = p.safe; if (!ok(m)) m = hz && hz.marker ? { x: hz.marker[0] + 0.5, y: hz.marker[1] } : null;
    if (!ok(m)) m = this.nearestStandable(m ? m.x : p.x, m ? m.y : p.y, 24) || this.nearestStandable(p.x, p.y, 60) || p.safe;
    this.after(0.42, () => { p.place(m.x, m.y + 0.01); p.hurtT = 0; p.invul = 1.2; p.control = true; this.snapCam(); this.fadeTo = 1; this.respawning = false; });
  }
  onPlayerDeath() {
    this.fx.flash(0.3, [1, 1, 1]); this.after(1.5, () => { this.fadeTo = 0; });
    this.after(2.3, async () => { const s = this.save, p = this.player; s.hp = s.maxHp; s.soul = 0; const lost = Math.floor(s.rosaries * 0.5); s.rosaries -= lost; p.dead = false; p.invul = 1; p.hurtT = 0; p._play('Idle'); const b = s.bench; await this.loadRoom(b ? b.room : this.assets.world.start, b ? { x: b.x, y: b.y } : null); if (lost) this.hud.toast(`You wake at the bench. ${lost} rosaries scattered.`); });
  }

  // ------------------------------------------------------------------ arena & boss
  arenaLocked() { return (this.arena && this.arena.state === 'fight') || (this.bossRef && this.bossRef.state !== 'sleep' && !this.bossRef.dead); }
  startBoss(b) { if (b.state !== 'sleep') return; b.wake(); this.hud.boss(b); this.hud.areaTitle(b.name, ''); }
  updateArena(dt) {
    const a = this.arena, p = this.player, room = this.room, W = this.assets.world;
    if (this.bossRef && this.bossRef.state === 'sleep' && Math.abs(p.x - this.bossRef.x) < 11 && p.x > 4 && p.x < room.w - 4) this.startBoss(this.bossRef);
    if (!a) return; a.t += dt;
    if (a.state === 'wait') { if (Math.hypot(p.x - a.x, p.y - a.y) < 7 && p.x > 4 && p.x < room.w - 4) { a.state = 'fight'; a.wave = -1; a.t = 0; a.region = this.openRegion(Math.floor(p.x), Math.floor(p.y + 0.5)); a.checkT = 0; this.audio.play('roar'); this.fx.shake(0.5, 4); this.hud.toast('The way is barred'); } return; }
    if (a.state !== 'fight') return;
    const live = this.enemies.filter(e => !e.dead), alive = live.length;
    // safety net: anything that ends up where the player cannot reach it (in rock, out of the room, in another
    // pocket of the room) is brought back beside the player, so a locked arena can always be finished
    a.checkT = (a.checkT || 0) + dt;
    if (a.checkT > 0.5 && !a.spawning) { a.checkT = 0; for (const e of live) { const ex = Math.floor(e.x), ey = Math.floor(e.y + Math.min(0.5, e.h / 2)); const inside = e.x > 0 && e.x < room.w && e.y > -0.5 && e.y < room.h; const k = ey * room.w + ex; const ok = inside && a.region && (a.region.has(k) || a.region.has(k + room.w)); e.lostT = ok ? 0 : (e.lostT || 0) + 0.5; if (e.lostT >= 1) { const s = this.arenaSpot(e.fly, e.x); if (s) { e.x = e.px = s.x; e.y = e.py = s.y; e.vx = e.vy = 0; e.lostT = 0; this.parts.burst(s.x, s.y + 0.6, 14, { c: room.tint.accent, sp: 6, glow: true }); } } } }
    if (alive === 0 && a.t > 0.7 && !a.spawning) {
      a.wave++;
      if (a.wave >= a.waves.length) { a.state = 'done'; this.save.flags['arena:' + room.id] = 1; this.audio.play('ability'); this.fx.flash(0.25, [1, 1, 1]); this.hud.toast('The way opens'); this.dropLoot(a.x, a.y + 2, { shellShards: 8, rosaries: [10, 3, 0] }); this.persist(); return; }
      a.spawning = true; a.t = 0; const names = a.waves[a.wave];
      Promise.all(names.map(n => this.assets.loadEnemy(n))).then(arts => { names.forEach((n, i) => { const def = W.roster[n] || { name: n, hp: 20, contact: 1, ai: 'walker' }; const fly = def.ai === 'flyer'; const want = a.x + (i - (names.length - 1) / 2) * 3.5 + (Math.random() - 0.5) * 2; const spot = this.arenaSpot(fly, want) || { x: p.x, y: p.y + (fly ? 0.5 : 0) }; const x = spot.x, y = spot.y; const e = new Enemy(this, def, x, y, arts[i], { spawn: true, mode: fly ? 'air' : 'floor' }); e.state = 'chase'; this.enemies.push(e); this.parts.burst(x, y + 0.6, 14, { c: room.tint.accent, sp: 6, glow: true }); }); a.spawning = false; this.audio.play('alert'); });
    }
  }
  // open cells connected to (sx, sy) through open air (closed seals and rock block it)
  openRegion(sx, sy) { const r = this.room, seen = new Set(), q = [[sx, sy]]; seen.add(sy * r.w + sx); while (q.length && seen.size < 40000) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= r.w || ny >= r.h || r.solid(nx, ny)) continue; const k = ny * r.w + nx; if (!seen.has(k)) { seen.add(k); q.push([nx, ny]); } } } return seen; }
  // an arena spawn point in the player's own space, near the wanted x, a few tiles from the player and on screen
  arenaSpot(fly, wantX) {
    const r = this.room, p = this.player, a = this.arena, reg = (a && a.region) || this.openRegion(Math.floor(p.x), Math.floor(p.y + 0.5));
    // strict pass first (roomy, on screen, a few tiles away), then looser ones; the last pass takes any open cell near the player
    for (const pass of [0, 1, 2, 3]) {
      let best = null; const R = pass < 2 ? 14 : 22;
      const x0 = Math.max(1, Math.floor(p.x - R)), x1 = Math.min(r.w - 2, Math.floor(p.x + R)), y0 = Math.max(1, Math.floor(p.y - (pass < 2 ? 6 : 12))), y1 = Math.min(r.h - 2, Math.floor(p.y + (pass < 2 ? 7 : 12)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (!reg.has(y * r.w + x) || r.hazardAt(x, y) || r.hazardAt(x, y - 1)) continue;
        if (pass < 3) {
          if (fly && pass < 2) { const m = pass === 0 ? 1 : 0; let clear = true; for (let dy = -m; dy <= m && clear; dy++) for (let dx = -m; dx <= m; dx++) if (r.solid(x + dx, y + dy)) { clear = false; break; } if (!clear || y < p.y + (pass === 0 ? 1.5 : 0)) continue; }
          else if (!fly && !(r.solid(x, y - 1) && !r.solid(x, y + 1))) continue;
          else if (fly && r.solid(x, y + 1)) continue;
        }
        const dp = Math.hypot(x + 0.5 - p.x, y - p.y); if (dp < (pass === 3 ? 2 : 3)) continue;
        const score = Math.abs(x + 0.5 - wantX) * (pass === 3 ? 0.2 : 1) + Math.abs(dp - 6) * 0.8 + (fly ? Math.abs(y - (p.y + 4)) : Math.abs(y - p.y) * 1.5);
        if (!best || score < best.s) best = { x: x + 0.5, y: fly ? y + 0.2 : y, s: score };
      }
      if (best) return best;
    }
    return null;
  }
  _floorNear(x, y0) { const r = this.room; for (let d = 0; d < 12; d++) for (const y of [Math.floor(y0) - d, Math.floor(y0) + d]) if (y > 0 && y < r.h - 2 && !r.solid(Math.floor(x), y) && r.solid(Math.floor(x), y - 1) && !r.solid(Math.floor(x), y + 1)) return y; return y0; }
  onBossDead(b) {
    const room = this.room; this.save.flags['boss:' + room.id] = 1; this.hud.toast(b.name + ' is defeated');
    if (this.bossGrant) { const g = this.bossGrant; this.after(2.2, () => { this.objs.push({ k: 'grant', x: b.x, y: this._floorAt(b.x), r: 1.0, ability: g.ability, via: 'pickup', name: g.name, t0: this.time }); }); }
    this.save.maxHp = Math.min(9, this.save.maxHp + 1); this.save.hp = this.save.maxHp; this.persist();
  }

  // ------------------------------------------------------------------ interactive objects
  grant(ability, name) {
    if (this.save.abilities[ability]) return; this.save.abilities[ability] = 1; this.audio.play('ability'); this.fx.flash(0.5, [1, 1, 1]); this.fx.shake(0.6, 4); this.fx.hitstop(0.25); this.hud.abilityBanner(ability); this.player.spawnFx('VFX_Power_Burst', this.player.x, this.player.y);
    for (let i = 0; i < 4; i++) this.parts.burst(this.player.x, this.player.y + 0.8, 20, { c: i % 2 ? [1, 0.85, 0.95] : [0.7, 0.95, 1], sp: 6 + i * 3, glow: true, life: 0.9, grav: -3 }); this.save.hp = this.save.maxHp; this.persist();
  }
  updateObjects(dt) {
    const p = this.player, I = this.input, s = this.save, room = this.room; let prompt = null; if (p.dead || this.cutscene) { this.hud.prompt(null); return; }
    for (const o of this.objs) {
      if (o.k === 'lever') { o.t += dt; continue; }
      const near = Math.abs(p.x - o.x) < o.r && Math.abs(p.y - o.y) < 2.2; o.near = near; o.t = (o.t || 0) + dt; if (!near) continue;
      const use = I.pressed.interact && p.onGround && !p.atk;
      if (o.k === 'bench') { prompt = 'Rest'; if (use) { I.consume('interact'); p.sitting = true; p.x = o.x; p.vx = 0; p._play('Crouch'); s.hp = s.maxHp; s.bench = { room: room.id, x: o.x, y: o.y }; this.audio.play('bench'); this.fx.flash(0.2, [1, 0.95, 0.8]); this.hud.toast('Rested. Progress saved.'); this.persist(); for (let i = 0; i < 20; i++) this.parts.rise(o.x + (Math.random() - 0.5) * 2, o.y + Math.random(), [1, 0.9, 0.7]); } }
      else if (o.k === 'token' && !o.got) { prompt = 'Take the sigil'; if (use) { o.got = true; s.tokens[o.token] = 1; s.flags['tok:' + room.id] = 1; this.audio.play('token'); this.fx.flash(0.3, [1, 0.95, 0.8]); const n = Object.keys(s.tokens).length; this.hud.banner('Crown sigil', `${n} of 5`, n >= 5 ? 'The way to the Reverie Crown answers.' : 'Five sigils open the Reverie Crown.'); this.parts.burst(o.x, o.y + 2, 30, { c: [1, 0.9, 0.6], sp: 8, glow: true, grav: -3, life: 1 }); this.persist(); } }
      else if (o.k === 'grant' && !o.got && o.via !== 'npc') {
        if (o.via === 'pickup') { o.got = true; s.flags['grant:' + room.id] = 1; this.grant(o.ability, o.name); }
        else { prompt = 'Pray at the ' + (o.name || 'shrine'); if (use) { o.got = true; s.flags['grant:' + room.id] = 1; this.grant(o.ability, o.name); } }
      }
      else if (o.k === 'grant' && o.via === 'npc') { prompt = 'Speak'; if (use) { I.consume('interact'); const done = () => { if (!o.got) { o.got = true; s.flags['grant:' + room.id] = 1; this.grant(o.ability, o.name); } }; this.hud.say(o.name, o.got ? ['Keep the string dry and it will sing for you.', 'Loose it at what your blade cannot reach.'] : ['A seeker, in Lullhaven? The bells said someone would wake.', 'I string bows from dreamsilk. This one has waited longer than I have.', 'Take it. Hold the draw and it looses three.'], null, done); } }
      else if (o.k === 'npc') { prompt = o.shop ? 'Trade' : 'Speak'; if (use) { I.consume('interact'); o.shop ? this.openShop(o) : this.hud.say(NPC_NAMES[o.seed % NPC_NAMES.length], NPC_LINES[o.seed % NPC_LINES.length]); } }
      else if (o.k === 'item') { o.got = true; s.flags[o.key] = 1; const n = o.seed % 4; if (n === 0) { s.maskShards++; if (s.maskShards >= 4) { s.maskShards = 0; s.maxHp = Math.min(9, s.maxHp + 1); s.hp = s.maxHp; this.hud.banner('Mask restored', 'A new mask', 'Your shell hardens.'); } else this.hud.toast(`Mask shard (${s.maskShards} of 4)`); } else { const v = 30 + (o.seed % 7) * 15; this.dropLoot(o.x, o.y + 0.5, { shellShards: 3, rosaries: [v % 5, Math.floor(v / 5) % 5, Math.floor(v / 25)] }); this.hud.toast('A rosary cache'); } this.audio.play('token'); this.parts.burst(o.x, o.y + 0.5, 16, { c: [1, 0.9, 0.6], sp: 6, glow: true }); this.persist(); }
      else if (o.k === 'door') { prompt = 'Enter'; if (use) { I.consume('interact'); p._play('EnterDoor'); p.control = false; this.after(0.6, () => { p.control = true; this.changeRoom(o.gate); }); } }
    }
    this.objs = this.objs.filter(o => !(o.k === 'item' && o.got));
    this.hud.prompt(p.sitting ? null : prompt);
  }
  openShop(o) {
    const s = this.save, tier = (this.zoneOf(this.room.zone) || {}).tier || 0;
    const opts = () => { const nl = s.needle + 1, nc = [0, 180, 420, 800, 1400][nl] || 0; const out = [];
      if (nl <= 4) out.push({ label: `Hone the needle to ${nl + 1} (${nc} rosaries)${nl > tier + 2 ? ' — beyond this smith' : ''}`, disabled: s.rosaries < nc || nl > tier + 2, fn: () => { s.rosaries -= nc; s.needle = nl; this.audio.play('ability'); this.hud.toast('The needle bites deeper'); this.persist(); } });
      out.push({ label: `Mask shard (${150 + s.maxHp * 30} rosaries)`, disabled: s.rosaries < 150 + s.maxHp * 30 || s.maxHp >= 9, fn: () => { s.rosaries -= 150 + s.maxHp * 30; s.maskShards++; if (s.maskShards >= 4) { s.maskShards = 0; s.maxHp++; s.hp = s.maxHp; } this.audio.play('token'); this.persist(); } });
      out.push({ label: 'Leave', fn: () => { } }); return out; };
    this.hud.say('Travelling Smith', ['Rosaries for steel, traveller. The deeper roads want a sharper point.'], opts());
  }

  // ------------------------------------------------------------------ render
  drawLine(layer, x0, y0, x1, y1, color, w = 1) { const dx = (x1 - x0) * TILE, dy = (y1 - y0) * TILE, len = Math.hypot(dx, dy); layer.quad(this.assets.px, 0, 0, 1, 1, x0 * TILE, y0 * TILE - w / 2, len, w, { color, rot: Math.atan2(dy, dx), rcx: x0 * TILE, rcy: y0 * TILE }); }
  render(alpha) {
    const gfx = this.gfx, L = gfx.layers, A = this.assets, room = this.room, t = this.time, p = this.player, c = this.cam, P = this.proc; if (!room) return;
    gfx.begin();
    const camX = (c.x + c.sx) * TILE - VIEW_W / 2, camY = (c.y + c.sy) * TILE - VIEW_H / 2;
    const vx0 = c.x - 14, vx1 = c.x + 14, vy0 = c.y - 8.5, vy1 = c.y + 8.5; const vis = (x, y, m = 3) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;
    const tint = room.tint, acc = tint.accent;
    // room lights + glows
    for (const l of room.lights) if (vis(l.x, l.y, 10)) { const fl = 0.9 + 0.1 * Math.sin(t * 7 + l.flicker) + 0.05 * Math.sin(t * 23 + l.flicker * 3); gfx.light(l.x, l.y, l.r * 1.25, l.c, l.i * fl * 1.5, true); L.glow.quad(A.glow, 0, 0, 64, 64, l.x * TILE - 20, l.y * TILE - 20, 40, 40, { color: l.c, alpha: 0.5 * fl });
      if (tint.life === 'moths') for (let k = 0; k < 3; k++) { const ph = l.flicker * (k + 1.7), w = 1.1 + k * 0.37, rr = 0.9 + k * 0.55 + Math.sin(t * 0.9 + ph) * 0.3; const mx = l.x + Math.cos(t * w + ph) * rr, my = l.y + Math.sin(t * w * 1.3 + ph) * rr * 0.6 + Math.sin(t * 5 + ph) * 0.08; const flap = Math.sin(t * 28 + ph) > 0; L.ent.rect(Math.round(mx * TILE), Math.round(my * TILE), 1, 1, [1, 0.93, 0.7]); L.ent.rect(Math.round(mx * TILE) - 1, Math.round(my * TILE) + (flap ? 1 : 0), 1, 1, [0.85, 0.75, 0.55]); L.ent.rect(Math.round(mx * TILE) + 1, Math.round(my * TILE) + (flap ? 1 : 0), 1, 1, [0.85, 0.75, 0.55]); L.glow.quad(A.glow, 0, 0, 64, 64, mx * TILE - 4, my * TILE - 4, 9, 9, { color: [1, 0.85, 0.5], alpha: 0.5 }); } }
    for (const s of room.shafts) if (vis(s.x, s.y - s.h / 2, 8)) L.glow.quad(A.shaft, 0, 0, 64, 128, (s.x - s.w / 2) * TILE, (s.y - s.h) * TILE, s.w * TILE, s.h * TILE, { color: [acc[0] * 0.5 + 0.3, acc[1] * 0.5 + 0.3, acc[2] * 0.5 + 0.4], alpha: 0.10 + 0.03 * Math.sin(t * 0.7 + s.x) });
    // emissive growths on rock faces
    const a2 = tint.accent2 || acc; for (const d of room.glowDots || []) { if (!vis(d.x, d.y, 3)) continue; const k = 0.6 + 0.4 * Math.sin(t * 1.7 + d.p), col = d.c ? a2 : acc; L.ent.rect(Math.round(d.x * TILE), Math.round(d.y * TILE), 1, 1, col); L.ent.rect(Math.round(d.x * TILE) + 1, Math.round(d.y * TILE) - 1, 1, 1, col, 0.7); L.glow.quad(A.glow, 0, 0, 64, 64, d.x * TILE - 5, d.y * TILE - 5, 11, 11, { color: col, alpha: 0.55 * k }); gfx.light(d.x, d.y, 2.6, col, 0.5 * k, false); }
    // ambient motes
    for (const m of room.motes) { const x = m.x + Math.sin(t * 0.3 * m.s + m.p) * 1.5, y = (m.y + t * 0.25 * m.s) % room.h; if (!vis(x, y, 0)) continue; if (room.solid(Math.floor(x), Math.floor(y))) continue; const a = (0.25 + 0.35 * Math.sin(t * 1.3 + m.p * 5)) * (0.5 + m.z * 0.5); if (a <= 0.05) continue; L.glow.quad(A.px, 0, 0, 1, 1, Math.round(x * TILE), Math.round(y * TILE), m.z > 0.8 ? 2 : 1, m.z > 0.8 ? 2 : 1, { color: tint.dust, alpha: a }); }
    // hazards
    this.drawHazards(vis);
    // seals / gates / breakables
    for (const g of room.groups.values()) {
      if (g.open && g.t > 0.5) continue; const k = g.open ? 1 - g.t / 0.5 : 1; if (g.shake > 0) g.shake -= 1 / 60;
      for (const [x, y] of g.cells) { if (!vis(x, y)) continue; const px = x * TILE + (g.shake > 0 ? Math.round(Math.sin(t * 90 + y) * 1.5) : 0), py = y * TILE;
        if (g.kind === 'seal') { const o = P.seal; const fr = (Math.floor(t * 8) + y) % 4; L.obj.quad(o, fr * 16, 0, 16, 16, px, py, 16, 16, { alpha: k }); L.glow.quad(o, fr * 16, 0, 16, 16, px, py, 16, 16, { alpha: 0.55 * k }); }
        else if (g.kind === 'lever') L.obj.quad(P.bars, 0, 0, 16, 16, px, py + (g.open ? Math.round((1 - k) * 24) : 0), 16, 16, { alpha: k });
        else L.obj.quad(P.rubble, ((x * 3 + y * 5) % 3) * 16, 0, 16, 16, px, py, 16, 16, { alpha: k, flash: g.shake > 0 ? 0.6 : 0 });
      }
      if (g.kind === 'seal' && !g.open && vis(g.cx, g.cy, 6)) gfx.light(g.cx, g.cy, 5, [1, 0.9, 0.65], 0.7 + 0.15 * Math.sin(t * 3), false);
    }
    // arena / boss barriers at the gates
    if (this.arenaLocked()) for (const g of room.gates) { if (g.dir === 'left' || g.dir === 'right') { const x = g.dir === 'left' ? 0 : room.w - 1; for (let i = 0; i < 4; i++) { L.obj.quad(P.seal, ((Math.floor(t * 8) + i) % 4) * 16, 0, 16, 16, x * TILE, (g.y + i) * TILE, 16, 16, { color: [1, 0.5, 0.45] }); L.glow.quad(P.seal, 0, 0, 16, 16, x * TILE, (g.y + i) * TILE, 16, 16, { color: [1, 0.4, 0.35], alpha: 0.5 }); } } }
    // objects
    for (const o of this.objs) { if (!vis(o.x, o.y, 6)) continue; this.drawObject(o); }
    for (const h of this.hooks) if (vis(h.x, h.y)) { const ob = A.object('hook'), by = Math.sin(h.t * 2) * 0.12; const inR = this.has('grapple') && Math.hypot(h.x - p.x, h.y - p.y - 0.8) < MOVE.grappleRange; if (ob) L.obj.quad(ob.tex, 0, 0, ob.w, ob.h, Math.round(h.x * TILE - ob.w / 2), Math.round((h.y + by) * TILE - ob.h / 2), ob.w, ob.h, {}); else L.obj.quad(A.ring, 0, 0, 64, 64, h.x * TILE - 8, (h.y + by) * TILE - 8, 16, 16, { color: [1, 0.85, 0.5] }); L.glow.quad(A.glow, 0, 0, 64, 64, h.x * TILE - 14, (h.y + by) * TILE - 14, 28, 28, { color: inR ? [1, 0.95, 0.7] : [0.7, 0.6, 0.4], alpha: inR ? 0.75 + 0.2 * Math.sin(t * 6) : 0.3 }); gfx.light(h.x, h.y, 3.5, [1, 0.9, 0.6], inR ? 0.7 : 0.35, false); }
    // loot
    for (const l of this.loot) { if (!vis(l.x, l.y)) continue; const nm = l.kind === 'shard' ? 'shard' : ['rosary_s', 'rosary_m', 'rosary_l'][+l.kind.slice(6)]; const ob = A.object(nm); const blink = l.t > 20 && Math.floor(l.t * 10) % 2; if (blink) continue; if (ob && ob.w <= 16) L.ent.quad(ob.tex, 0, 0, ob.w, ob.h, Math.round(l.x * TILE - ob.w / 2), Math.round(l.y * TILE), ob.w, ob.h, {}); else { const sz = l.kind === 'shard' ? 3 : 3 + +l.kind.slice(6); const cc = l.kind === 'shard' ? [0.65, 0.88, 1] : [1, 0.82, 0.42]; L.ent.rect(Math.round(l.x * TILE - sz / 2), Math.round(l.y * TILE), sz, sz, cc); L.ent.rect(Math.round(l.x * TILE - sz / 2), Math.round(l.y * TILE) + sz - 1, 1, 1, [1, 1, 1]); } L.glow.quad(A.glow, 0, 0, 64, 64, l.x * TILE - 6, l.y * TILE - 5, 12, 12, { color: l.kind === 'shard' ? [0.5, 0.8, 1] : [1, 0.75, 0.3], alpha: 0.45 }); }
    for (const e of this.enemies) if (vis(e.x, e.y, 8)) e.draw(alpha);
    p.draw(alpha);
    // shots & projectiles
    for (const s of this.shots) { const nm = s.kind === 'arrow' ? 'VFX_Shot_Arrow_Projectile' : 'VFX_Shot_Basic_Projectile', m = A.anim(nm), f = A.seekerFrame(nm, Math.floor(s.t / 0.05) % m.frames.length); const o = { ox: m.feet[0], oy: m.feet[1], flipX: s.dir < 0 }; L.ent.sprite(A.seeker, f, s.x, s.y, o); L.glow.sprite(A.seeker, f, s.x, s.y, o); gfx.light(s.x, s.y, s.kind === 'arrow' ? 3 : 5, s.kind === 'arrow' ? [0.7, 0.9, 1] : [1, 0.8, 1], 0.8, false); }
    for (const q of this.projs) { if (!vis(q.x, q.y)) continue; const cc = q.kind === 'spit' ? [0.65, 1, 0.35] : acc; const r = q.kind === 'wave' ? 5 : 4; const ang = Math.atan2(q.vy, q.vx); L.ent.quad(P.orb, 0, 0, 16, 16, q.x * TILE - 8, q.y * TILE - 8, 16, 16, { color: cc, rot: ang }); L.glow.quad(A.glow, 0, 0, 64, 64, q.x * TILE - 12, q.y * TILE - 12, 24, 24, { color: cc, alpha: 0.8 }); gfx.light(q.x, q.y, 3.5, cc, 0.7, false); }
    for (const s of this.shocks) { const k = 1 - s.t / s.life; L.ent.quad(P.shock, 0, 0, 16, 24, Math.round(s.x * TILE - 8), Math.round(s.y * TILE), 16, Math.round(24 * (0.5 + k * 0.5)), { flipX: s.dir < 0, alpha: Math.min(1, k * 2) }); L.glow.quad(A.glow, 0, 0, 64, 64, s.x * TILE - 14, s.y * TILE - 6, 28, 28, { color: [0.9, 0.9, 1], alpha: 0.5 * k }); }
    for (const r of this.rains) { const fy = this._floorAt(r.x); if (r.t < 0.55) { const k = Math.max(0, r.t + 0.3); L.glow.quad(A.px, 0, 0, 1, 1, r.x * TILE - 1, fy * TILE, 2, (r.y - fy) * TILE, { color: [1, 0.3, 0.3], alpha: 0.25 + 0.3 * Math.abs(Math.sin(k * 18)) }); L.glow.quad(A.glow, 0, 0, 64, 64, r.x * TILE - 12, fy * TILE - 6, 24, 12, { color: [1, 0.4, 0.3], alpha: 0.6 }); } else if (r.cy !== undefined) { L.ent.quad(P.spear, 0, 0, 8, 32, r.x * TILE - 4, r.cy * TILE - 6, 8, 32, { color: acc }); L.glow.quad(P.spear, 0, 0, 8, 32, r.x * TILE - 4, r.cy * TILE - 6, 8, 32, { color: acc }); gfx.light(r.x, r.cy, 4, acc, 0.8, false); } }
    // impact: a short pixel star burst (4 rays) plus a brief light, all on the pixel grid
    for (const q of this.popups) { const k = q.t / 0.14; if (k >= 1) continue; const px = Math.round(q.x * TILE), py = Math.round(q.y * TILE), len = Math.round((3 + 5 * k) * q.s), a = 1 - k, c = [1, 0.95, 0.85]; L.glow.rect(px - len, py, len * 2 + 1, 1, c, a); L.glow.rect(px, py - len, 1, len * 2 + 1, c, a); L.ent.rect(px - 1, py - 1, 3, 3, [1, 1, 1], a); gfx.light(q.x, q.y, 4, [1, 0.95, 0.85], 0.35 * a, false); }
    if (this.debugDraw) { for (let y = Math.floor(vy0); y <= vy1; y++) for (let x = Math.floor(vx0); x <= vx1; x++) if (room.solid(x, y)) L.ent.rect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2, [1, 0, 0], 0.25); L.ent.rect(p.x * TILE - 1, p.y * TILE - 1, 3, 3, [0, 1, 0]); for (const e of this.enemies) { L.ent.rect(e.x * TILE - 1, e.y * TILE - 1, 3, 3, [1, 1, 0]); L.ent.rect((e.x - e.w / 2) * TILE, e.y * TILE, e.w * TILE, e.h * TILE, [1, 1, 0], 0.3); } L.ent.rect((p.x - p.w / 2) * TILE, p.y * TILE, p.w * TILE, p.h * TILE, [0, 1, 0], 0.3); }
    this.parts.draw(); this.hud.draw();
    const f = gfx.fx; f.flash = this.flashT > 0 ? Math.min(0.85, this.flashT / (this.flashD || 1) * 0.8) : 0; f.fade = this.fade; f.hurt = this.hurtV * 0.9; f.aberr = 0;
    gfx.render(camX, camY, t);
  }
  drawHazards(vis) {
    const room = this.room, L = this.gfx.layers, P = this.proc, t = this.time, W = room.w; if (!room.hzCells) {
      room.hzCells = []; const typeAt = (x, y) => { for (const h of room.hazards) { const b = h.box; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return h.type; } return 'SPIKES'; };
      for (let y = 0; y < room.h; y++) for (let x = 0; x < W; x++) if (room.cells[y * W + x] === SPIKE) { const ty = typeAt(x, y); let dir = 0; if (room.rock(x, y - 1)) dir = 0; else if (room.rock(x, y + 1)) dir = 2; else if (room.rock(x - 1, y)) dir = 1; else if (room.rock(x + 1, y)) dir = 3; const top = room.cell(x, y + 1) !== SPIKE; room.hzCells.push({ x, y, ty, dir, top }); }
    }
    for (const h of room.hzCells) {
      if (!vis(h.x, h.y)) continue; const px = h.x * TILE, py = h.y * TILE;
      if (h.ty === 'LAVA' || h.ty === 'ACID') { const col = h.ty === 'LAVA' ? [1, 0.45, 0.12] : [0.6, 1, 0.25]; const wv = h.top ? Math.round(Math.sin(t * 2 + h.x * 0.8) * 1.5) : 0; L.obj.rect(px, py, 16, h.top ? 12 + wv : 16, [col[0] * 0.75, col[1] * 0.6, col[2] * 0.5]); if (h.top) { L.obj.rect(px, py + 11 + wv, 16, 2, col); L.glow.rect(px, py + 8 + wv, 16, 5, col, 0.8); if (h.x % 3 === 0) this.gfx.light(h.x + 0.5, h.y + 1, 6, col, 0.75, false); if (Math.random() < 0.004) this.parts.add({ x: h.x + Math.random(), y: h.y + 0.8, vx: 0, vy: 2 + Math.random() * 3, c: col, t: 0, life: 0.8, glow: true, grav: 4, size: 1, drag: 0.5 }); } L.glow.rect(px, py, 16, 16, col, 0.25); }
      else if (h.ty === 'ZAP') { const on = Math.sin(t * 5 + h.x * 0.3) > -0.3; L.obj.quad(P.coil, 0, 0, 16, 16, px, py, 16, 16, { rot: -h.dir * Math.PI / 2 }); if (on) { const j = Math.floor(t * 30 + h.x * 7) % 4; L.glow.quad(P.arc, j * 16, 0, 16, 16, px, py, 16, 16, { color: [0.6, 0.9, 1], rot: -h.dir * Math.PI / 2 }); L.obj.quad(P.arc, j * 16, 0, 16, 16, px, py, 16, 16, { rot: -h.dir * Math.PI / 2 }); if (h.x % 2 === 0) this.gfx.light(h.x + 0.5, h.y + 0.5, 3.5, [0.5, 0.85, 1], 0.8, false); } }
      else if (h.ty === 'STEAM') { L.obj.quad(P.coil, 0, 0, 16, 16, px, py, 16, 16, { rot: -h.dir * Math.PI / 2, color: [1, 0.8, 0.6] }); if (Math.random() < 0.12) this.parts.add({ x: h.x + 0.5, y: h.y + 0.5, vx: (Math.random() - 0.5) * 2, vy: 3 + Math.random() * 3, c: [0.9, 0.9, 0.95], t: 0, life: 0.6, grav: -3, size: 2, drag: 1.5, fade: 0.5 }); }
      else if (h.ty === 'PIT') { L.obj.rect(px, py, 16, 16, [0.02, 0.02, 0.04]); }
      else L.obj.quad(P.spikes, ((h.x * 7 + h.y * 3) % 4) * 16, 0, 16, 16, px, py, 16, 16, { rot: -h.dir * Math.PI / 2 });
    }
  }
  drawObject(o) {
    const L = this.gfx.layers, A = this.assets, P = this.proc, t = this.time, gfx = this.gfx, acc = this.room.tint.accent;
    const spr = (name, x, y, opt = {}) => { const ob = A.object(name); if (!ob) return null; const w = ob.w, fr = ob.n > 1 ? Math.floor(t * 8) % ob.n : 0; (opt.layer || L.obj).quad(ob.tex, fr * w, 0, w, ob.h, Math.round(x * TILE - w / 2), Math.round(y * TILE) + (opt.dy || 0), w, ob.h, opt); return ob; };
    if (o.k === 'bench') { spr('bench', o.x, o.y, { dy: -1 }) || L.obj.rect(o.x * TILE - 14, o.y * TILE, 28, 8, [0.5, 0.45, 0.4]); gfx.light(o.x + 0.8, o.y + 1.6, 7.5, [1, 0.82, 0.5], 0.95 + 0.05 * Math.sin(t * 9), true); L.glow.quad(A.glow, 0, 0, 64, 64, (o.x + 0.8) * TILE - 16, (o.y + 1.3) * TILE - 16, 32, 32, { color: [1, 0.8, 0.45], alpha: 0.55 }); }
    else if (o.k === 'npc') { const names = ['npc_merchant', 'npc_elder', 'npc_wanderer', 'npc_smith']; const nm = o.shop ? 'npc_smith' : names[o.seed % 3]; if (!spr(nm, o.x, o.y, { flipX: this.player.x > o.x, dy: -1 })) L.obj.quad(P.npc, (o.shop ? 1 : (o.seed % 2) * 2) * 24, 0, 24, 32, Math.round(o.x * TILE - 12), Math.round(o.y * TILE) - 1 + (Math.sin(t * 2 + o.seed) > 0.6 ? 1 : 0), 24, 32, { flipX: this.player.x > o.x }); gfx.light(o.x, o.y + 1.5, 5, [1, 0.85, 0.6], 0.5, false); }
    else if (o.k === 'item') { const by = Math.round(Math.sin(t * 2.5 + o.x) * 2); spr((o.seed % 4) === 0 ? 'mask_shard' : 'item', o.x, o.y, { dy: 3 + by }) || L.obj.rect(o.x * TILE - 4, o.y * TILE + 4 + by, 8, 8, [1, 0.9, 0.6]); L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 16, o.y * TILE - 4 + by, 32, 32, { color: [1, 0.9, 0.6], alpha: 0.5 + 0.2 * Math.sin(t * 4) }); gfx.light(o.x, o.y + 0.8, 4.5, [1, 0.9, 0.6], 0.7, false); if (Math.random() < 0.05) this.parts.rise(o.x + (Math.random() - 0.5) * 0.6, o.y + 0.3, [1, 0.9, 0.6]); }
    else if (o.k === 'token') { spr('token_shrine', o.x, o.y, { dy: -1 }) || L.obj.rect(o.x * TILE - 10, o.y * TILE, 20, 24, [0.5, 0.5, 0.6]); if (!o.got) { const by = Math.sin(t * 2) * 0.15; (spr('token', o.x, o.y + 3.4 + by) || L.obj.rect(o.x * TILE - 4, (o.y + 3.4 + by) * TILE, 8, 8, [1, 0.85, 0.4])); L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 24, (o.y + 3.9 + by) * TILE - 24, 48, 48, { color: [1, 0.85, 0.5], alpha: 0.7 }); gfx.light(o.x, o.y + 3.8, 9, [1, 0.88, 0.55], 1.0, true); if (Math.random() < 0.1) this.parts.rise(o.x + (Math.random() - 0.5) * 1.5, o.y + 3, [1, 0.9, 0.6]); } }
    else if (o.k === 'lever') { const ob = A.object('lever'); const k = Math.min(1, o.t / 0.2); const ang = o.on ? -0.9 * k : 0.5; L.obj.quad(P.lever, 0, 0, 16, 8, o.x * TILE - 8, o.y * TILE, 16, 8, {}); L.obj.quad(P.lever, 16, 0, 4, 16, o.x * TILE - 2, o.y * TILE + 4, 4, 16, { rot: ang, rcx: o.x * TILE, rcy: o.y * TILE + 5 }); if (!o.on) { L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 10, o.y * TILE, 20, 20, { color: [1, 0.8, 0.4], alpha: 0.35 + 0.15 * Math.sin(t * 4) }); } }
    else if (o.k === 'grant') {
      if (o.via === 'shrine') { spr('shrine', o.x, o.y, { dy: -1 }) || L.obj.rect(o.x * TILE - 16, o.y * TILE, 32, 56, [0.5, 0.5, 0.6]); if (!o.got) { gfx.light(o.x, o.y + 2.5, 11, [1, 0.95, 0.85], 1.1 + 0.1 * Math.sin(t * 2), true); L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 40, (o.y + 2.2) * TILE - 40, 80, 80, { color: [1, 0.92, 0.8], alpha: 0.5 + 0.15 * Math.sin(t * 2) }); if (Math.random() < 0.2) this.parts.rise(o.x + (Math.random() - 0.5) * 3, o.y + Math.random() * 2, [1, 0.92, 0.75]); } }
      else if (o.via === 'npc') { const idle = spr('npc_stringwright', o.x, o.y, { flipX: this.player.x > o.x, dy: -1 }); if (!idle) L.obj.quad(P.npc, 72, 0, 24, 32, Math.round(o.x * TILE - 12), Math.round(o.y * TILE) - 1, 24, 32, { flipX: this.player.x > o.x }); gfx.light(o.x, o.y + 1.5, 6, [1, 0.85, 0.6], 0.6, false); if (!o.got) L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 10, (o.y + 2.6) * TILE - 10, 20, 20, { color: [1, 0.9, 0.6], alpha: 0.5 + 0.3 * Math.sin(t * 5) }); }
      else if (!o.got) { const by = Math.sin(t * 2.2) * 0.2; spr('ability_orb', o.x, o.y + 0.8 + by) || L.obj.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 8, (o.y + 0.8 + by) * TILE, 16, 16, {}); L.glow.quad(A.glow, 0, 0, 64, 64, o.x * TILE - 36, (o.y + 1.6 + by) * TILE - 36, 72, 72, { color: [1, 0.9, 0.95], alpha: 0.7 }); gfx.light(o.x, o.y + 1.6, 11, [1, 0.92, 0.95], 1.2, true); if (Math.random() < 0.3) this.parts.rise(o.x + (Math.random() - 0.5) * 2, o.y + Math.random(), [1, 0.85, 0.95]); }
    }
    else if (o.k === 'door') { spr('door', o.x, o.y, { dy: -1, layer: L.back }) || L.back.rect(o.x * TILE - 14, o.y * TILE, 28, 44, [0.03, 0.03, 0.05]); gfx.light(o.x, o.y + 2.8, 5, [1, 0.8, 0.5], 0.6, false); }
  }
}
const NPC_NAMES = ['Old Wend', 'Pilgrim Sal', 'Marrow the Quiet', 'Tinker Ibb', 'Sister Loam'];
const NPC_LINES = [
  ['The Reach sleeps, seeker. Everything here is something it dreamed once.', 'Five sigils wake the Crown. I have counted them all my life and never held one.'],
  ['You walk like someone who remembers falling.', 'The shrines still answer. Kneel where the light pools.'],
  ['Mind the pale spikes. The marker stones will set you back on your feet.', 'Benches are kinder. Sit, and the dream remembers you.'],
  ['Walls that crumble sound hollow. Strike what looks tired.', 'Some gates only open from the far side. Remember them.'],
  ['The bells in Lullhaven ring for travellers. Ask for the Stringwright.', 'Higher up, the wind has teeth.'],
];
new Game().boot().catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#efe6cf;background:#0b0b12;font:16px/1.5 monospace;position:fixed;inset:0;margin:0;padding:48px;white-space:pre-wrap;z-index:99">${e.message || e}</pre>`); });
