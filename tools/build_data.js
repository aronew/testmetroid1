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

let bytes = 0;
for (const r of W.rooms) {
  const t = r.terrain;
  const room = {
    id: r.id, zone: r.zone, role: r.role, w: t.w, h: t.h, biome: t.biome, type: t.type, dark: !!r.dark, env: r.env,
    gates: r.gates.map(g => ({ id: g.id, dir: g.dir, to: g.to, entry: g.entry, lock: g.lock, object: g.object, x: t.gates[g.id].x, y: t.gates[g.id].y })),
    rows: t.rows, locks: t.locks, surfaces: t.surfaces, hazards: t.hazards, objects: t.objects.filter(o => o.k !== 'gate'),
    beats: t.beats, enemies: r.enemies, waves: r.waves, boss: r.boss, look: r.look, token: r.token || null, grant: r.grant || null,
  };
  const s = JSON.stringify(room); bytes += s.length;
  fs.writeFileSync(path.join(out, 'rooms', r.id + '.json'), s);
}
console.log(`wrote world.json + ${W.rooms.length} rooms (${(bytes / 1e6).toFixed(2)} MB)`);
