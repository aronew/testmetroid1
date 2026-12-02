#!/usr/bin/env node
// Converts the room-kit output (world/world_terrain.json + world/config.json) into the game's
// data files: game/data/world.json (index) and game/data/rooms/<id>.json (one per room).
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const W = JSON.parse(fs.readFileSync(path.join(root, 'world/world_terrain.json'), 'utf8'));
const C = JSON.parse(fs.readFileSync(path.join(root, 'world/config.json'), 'utf8'));
const KIT = process.env.ROOM_KIT || '';
const out = path.join(root, 'game/data'); fs.mkdirSync(path.join(out, 'rooms'), { recursive: true });

const zcfg = new Map(C.zones.map(z => [z.id, z]));
const roster = {};
for (const z of C.zones) for (const e of z.roster || []) roster[e.name] = { ...e, zone: z.id, tier: z.tier };
const bosses = {};
for (const z of C.zones) if (z.boss) bosses[z.boss.name] = { ...z.boss, zone: z.id, tier: z.tier };

const index = {
  name: W.name, seed: W.seed, cellTiles: W.cellTiles, start: W.rooms.find(r => r.role === 'start').id,
  progression: W.progression, stats: W.stats,
  zones: W.zones.map(z => ({ ...z, biome: zcfg.get(z.id).biome, glyph: zcfg.get(z.id).glyph, hazards: zcfg.get(z.id).hazards })),
  roster, bosses, tokenGate: C.tokenGate,
  rooms: W.rooms.map(r => ({
    id: r.id, zone: r.zone, role: r.role, rect: r.rect, tiles: r.tiles, dark: !!r.dark,
    bench: !!r.bench, token: r.token || null, grant: r.grant || null, boss: r.boss ? r.boss.name : null,
    gates: r.gates.map(g => ({ id: g.id, dir: g.dir, to: g.to, entry: g.entry, cell: g.cell, lock: g.lock, object: g.object })),
  })),
};
fs.writeFileSync(path.join(out, 'world.json'), JSON.stringify(index));

// The kit's movement search treats a one-tile step down as a plain walk, but the hero's body is 1.4 tiles tall:
// where rock overhangs the edge of that step (solid one tile above the lower side), the head hits it before the
// feet leave the ledge, so the step can be neither walked down nor jumped up. Shave that single overhang tile.
// Cells near an ability lock are left alone so no lock gets easier.
function fitHero(t) {
  const H = t.rows.length, W = t.w, g = t.rows.map(r => r.split(''));
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? '#' : g[H - 1 - y][x];
  const sol = (x, y) => '#S|b'.includes(at(x, y)), free = (x, y) => !sol(x, y);
  const near = (x, y) => (t.locks || []).some(L => L.at && Math.abs(L.at[0] - x) <= 6 && Math.abs(L.at[1] - y) <= 6);
  let n = 0;
  for (let pass = 0; pass < 3; pass++) for (let y = 2; y < H - 2; y++) for (let x = 1; x < W - 1; x++) for (const s of [-1, 1])
    if (sol(x, y - 1) && free(x, y) && free(x, y + 1) && free(x + s, y) && free(x + s, y - 1) && at(x + s, y + 1) === '#' && !near(x + s, y + 1)) { g[H - 1 - (y + 1)][x + s] = ' '; n++; }
  t.rows = g.map(r => r.join('')); return n;
}
// Hand fixes found by the physics crawler (tools/tests/qa_reach.js ?kit=1): places where the kit's movement model
// passes but the real jump arc does not. Each entry fills a box [x0, y0, x1, y1] (inclusive, kit y-up) with a
// tile: ' ' clears rock, '#' adds rock (only into open air).
const PATCHES = {
  // the shaft up from the left pit starts 10 tiles above the pit floor and the corridor ceiling caps any run-up,
  // so catching its walls took a frame-perfect jump + double jump; a stepping stone under it makes it a normal climb
  reveriecrown_15: [[9, 10, 10, 10, '#']],
  // the lower area (right2) was sealed off from the upper area by a two-tile rock floor; the kit's wall-jump step
  // jumped through it, so the walljump locks on right1/left1 were 'proven' but could not be reached. Open the
  // floor over the climbing shaft so the walljump climb actually arrives upstairs.
  sorrowfen_01: [[40, 20, 45, 21, ' ']],
  // the ceiling sat two tiles above the grapple ring over the spike pit, so the swing's fling (and any jump out of
  // it) hit rock and dropped you short of the far ledge; give the swing room
  mothroot_12: [[2, 15, 25, 17, ' ']],
  // the ledge in front of the five-sigil gate (right1) was walled off from the rest of the room (the kit's wall-jump
  // step went through the wall); open a doorway so the final gate can actually be reached
  emberworks_04: [[52, 98, 53, 100, ' ']],
};
function patch(r, t) { const H = t.rows.length, g = t.rows.map(x => x.split('')); for (const [x0, y0, x1, y1, ch = ' '] of PATCHES[r.id] || []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = g[H - 1 - y][x]; if (ch === ' ' ? c === '#' : c === ' ') g[H - 1 - y][x] = ch; } t.rows = g.map(x => x.join('')); }
let bytes = 0, shaved = 0;
for (const r of W.rooms) {
  const t = r.terrain; patch(r, t); shaved += fitHero(t);
  const room = {
    id: r.id, zone: r.zone, role: r.role, w: t.w, h: t.h, biome: t.biome, type: t.type, dark: !!r.dark, env: r.env,
    gates: r.gates.map(g => ({ id: g.id, dir: g.dir, to: g.to, entry: g.entry, lock: g.lock, object: g.object, x: t.gates[g.id].x, y: t.gates[g.id].y })),
    rows: t.rows, locks: t.locks, surfaces: t.surfaces, hazards: t.hazards, objects: t.objects.filter(o => o.k !== 'gate'),
    have: t.have || [], beats: t.beats, enemies: r.enemies, waves: r.waves, boss: r.boss, look: r.look, token: r.token || null, grant: r.grant || null,
  };
  const s = JSON.stringify(room); bytes += s.length;
  fs.writeFileSync(path.join(out, 'rooms', r.id + '.json'), s);
}
console.log(`shaved ${shaved} overhang tiles; wrote world.json + ${W.rooms.length} rooms (${(bytes / 1e6).toFixed(2)} MB)`);
