#!/usr/bin/env node
// Scans game/assets and writes game/assets/manifest.json so the game knows which art exists.
'use strict';
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, '..', 'game', 'assets');
const J = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const ls = d => fs.existsSync(d) ? fs.readdirSync(d) : [];
const m = { biomes: {}, enemies: {}, objects: {} };
for (const b of ls(path.join(A, 'biomes'))) {
  const d = path.join(A, 'biomes', b); if (!fs.statSync(d).isDirectory()) continue;
  const e = { layers: {}, props: {} };
  if (fs.existsSync(path.join(d, 'tileset.json'))) e.tileset = J(path.join(d, 'tileset.json'));
  for (const l of ['bg_far', 'bg_mid', 'bg_near', 'fg']) if (fs.existsSync(path.join(d, l + '.png'))) e.layers[l] = true;
  if (fs.existsSync(path.join(d, 'props.json'))) { const p = J(path.join(d, 'props.json')); for (const k in p) if (fs.existsSync(path.join(d, 'props', k + '.png'))) e.props[k] = p[k]; }
  m.biomes[b] = e;
}
for (const s of ls(path.join(A, 'enemies'))) { const f = path.join(A, 'enemies', s, 'meta.json'); if (fs.existsSync(f)) m.enemies[s] = J(f); }
const of = path.join(A, 'objects', 'objects.json'); if (fs.existsSync(of)) { const o = J(of); for (const k in o) if (fs.existsSync(path.join(A, 'objects', k + '.png'))) m.objects[k] = o[k]; }
fs.writeFileSync(path.join(A, 'manifest.json'), JSON.stringify(m));
console.log('manifest: biomes', Object.keys(m.biomes).join(','), '| enemies', Object.keys(m.enemies).length, '| objects', Object.keys(m.objects).length);
