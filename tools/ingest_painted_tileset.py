#!/usr/bin/env python3
"""Load a painted corner tileset made to docs/painted_spec into a painted biome pack.

  python3 tools/ingest_painted_tileset.py <pack folder> <game biome>     e.g.  ~/ashen-root-ossuary cavern

The pack folder holds the 1024x1024 atlas (16 tiles of 256, laid out like tile_template.png) and tileset.json with each
tile's four corners (topLeft/topRight/bottomLeft/bottomRight: 1 = rock). Writes into game/assets/painted/biomes/<biome>/:
  tileset.webp   512x512 (tiles of 128 = 16 game px x 8), with the corner masks (NW=1 NE=2 SW=4 SE=8) in the manifest
  strata.webp    the rock interior the room builder fades in over deep rock: the pack's own full-rock tile, repeated
and updates game/assets/painted/manifest.json for that biome (and every biome sharing its folder).
"""
import json, os, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src, biome = sys.argv[1], sys.argv[2]
P = os.path.join(ROOT, 'game', 'assets', 'painted'); M = json.load(open(os.path.join(P, 'manifest.json')))
entry = M['biomes'][biome]; folder = entry.get('dir', biome); out = os.path.join(P, 'biomes', folder)
meta = json.load(open(os.path.join(src, 'tileset.json'))); atlas = Image.open(os.path.join(src, os.path.basename(src.rstrip('/')) + '.png') if os.path.exists(os.path.join(src, os.path.basename(src.rstrip('/')) + '.png')) else os.path.join(src, 'tileset.png')).convert('RGBA')
T = meta.get('tileSize', 256); TP = 128   # 16 game px x 8
sheet = Image.new('RGBA', (4 * TP, 4 * TP)); masks = {}; full = None
for t in meta['tiles']:
    c = t['corners']; m = (c['topLeft'] and 1) | (c['topRight'] and 2) | (c['bottomLeft'] and 4) | (c['bottomRight'] and 8)
    tile = atlas.crop((t['x'], t['y'], t['x'] + T, t['y'] + T))
    cx, cy = t['x'] // T, t['y'] // T
    sheet.alpha_composite(tile.resize((TP, TP), Image.LANCZOS), (cx * TP, cy * TP)); masks[str(m)] = [[cx, cy]]
    if m == 15: full = tile
assert len(masks) == 16, f'expected 16 corner masks, got {sorted(masks)}'
sheet.save(os.path.join(out, 'tileset.webp'), 'WEBP', lossless=True, method=4, exact=True)
# rock interior: the full-rock tile tiles with itself (its edges match), 8x8 of them = 128 game px
st = Image.new('RGBA', (1024, 1024)); f = full.resize((128, 128), Image.LANCZOS)
for y in range(8):
    for x in range(8): st.paste(f, (x * 128, y * 128))
st.save(os.path.join(out, 'strata.webp'), 'WEBP', quality=90, method=4)
ts = {'tile': 16, 'k': 8, 'masks': masks, 'bits': 'NW=1 NE=2 SW=4 SE=8', 'parity': False, 'source': meta.get('name', os.path.basename(src))}
for b, e in M['biomes'].items():
    if e.get('dir', b) == folder: e['tileset'] = ts
json.dump(M, open(os.path.join(P, 'manifest.json'), 'w'))
print(f'{meta.get("name")}: 16 tiles -> {folder} (used by {[b for b, e in M["biomes"].items() if e.get("dir", b) == folder]})')
