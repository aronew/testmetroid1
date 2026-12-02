#!/usr/bin/env python3
"""Turn one room built by the metroidvania room kit into the painted art test's level.

  python3 tools/painted_room.py [terrain.json] [room_id] [--crawl]

The kit builds rooms at tile resolution (1 tile = 16 px, the movement envelope's unit). The painted terrain art
is drawn on 2-tile cells (the Godot project's 36 px cells), so the room is snapped to 2x2 blocks: a block is
rock when at least half of its tiles are rock (thin floors stay floors; corridors keep their width or lose at most
one tile). The room is padded to even dimensions with rock at the bottom/right so the top gate stays on the top
edge. Breakable walls open up (the painted pack has no breakable art yet).

Writes game/painted/room.json (rows top first, gates, camera boxes, route, surfaces, enemies, look), and with
--crawl also game/data/rooms/painted_test.json so tools/tests/qa_reach.js can prove the snapped room in the
real physics (see game/painted/README).
"""
import json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
args = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = args[0] if args else os.path.join(ROOT, 'world', 'painted_test', 'terrain_s8.json')
RID = args[1] if len(args) > 1 else 'sanctum_03'

w = json.load(open(SRC)); room = next(r for r in w['rooms'] if r['id'] == RID); t = room['terrain']
rows = t['rows']; H0, W0 = len(rows), len(rows[0])
pad_y = H0 % 2; pad_x = W0 % 2; H, W = H0 + pad_y, W0 + pad_x
# tile grid, y up, padded with rock at the bottom (pad_y) and right (pad_x)
def at(x, y):
    y0 = y - pad_y
    if x >= W0 or y0 < 0: return '#'
    return rows[H0 - 1 - y0][x]
SOLID = set('#S|')     # rock, seals and lever gates block; breakables ('b') open, gates and hazards are open
grid = [[at(x, y) for x in range(W)] for y in range(H)]
cells = [[1 if sum(grid[2 * cy + dy][2 * cx + dx] in SOLID for dy in (0, 1) for dx in (0, 1)) >= 2 else 0 for cx in range(W // 2)] for cy in range(H // 2)]
haz = [[1 if any(grid[2 * cy + dy][2 * cx + dx] == 'x' for dy in (0, 1) for dx in (0, 1)) and not cells[cy][cx] else 0 for cx in range(W // 2)] for cy in range(H // 2)]
# keep gate apertures open: the cells under each gate opening on the room edge
gates = {}
for gid, g in t['gates'].items():
    gx, gy = g['x'], g['y'] + pad_y; gates[gid] = {'dir': g['dir'], 'x': gx, 'y': gy}
    if g['dir'] in ('left', 'right'):
        cx = 0 if g['dir'] == 'left' else W // 2 - 1
        for cy in range((gy + 1) // 2, (gy + 1) // 2 + 2): cells[cy][cx] = 0   # from the walking row up, never the floor under it
    elif g['dir'] in ('top', 'bot'):
        cy = H // 2 - 1 if g['dir'] == 'top' else 0
        for cx in range(gx // 2 - 1, gx // 2 + 1): cells[cy][cx] = 0
out_rows = []
for y in range(H - 1, -1, -1):
    out_rows.append(''.join('#' if cells[y // 2][x // 2] else ('x' if haz[y // 2][x // 2] and y % 2 == 0 else ' ') for x in range(W)))
objs = t['objects']
cams = [{'b': [o['b'][0], o['b'][1] + pad_y, o['b'][2], o['b'][3] + pad_y], 'cam': [None if v is None else v + (pad_y if i % 2 else 0) for i, v in enumerate(o['cam'])], 'nd': o.get('nd', 0)} for o in objs if o['k'] == 'cam']
enemies = [{'name': o['name'], 'x': o['x'], 'y': o['y'] + pad_y, 'mode': o.get('mode')} for o in objs if o['k'] == 'enemy']
route = [[[x, y + pad_y] for x, y in seg] for seg in t.get('route', [])]
out = {'source': f'room kit: {os.path.relpath(SRC, ROOT)} room {RID} ({t["type"]}, {W0}x{H0})', 'w': W, 'h': H, 'cell': 2, 'rows': out_rows,
       'gates': gates, 'cams': cams, 'route': route, 'enemies': enemies, 'surfaces': t.get('surfaces', {}), 'look': room.get('look', {}), 'metrics': t.get('metrics', {})}
os.makedirs(os.path.join(ROOT, 'game', 'painted'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'game', 'painted', 'room.json'), 'w'))
print(f'{RID}: {W0}x{H0} -> {W}x{H} tiles ({W // 2}x{H // 2} painted cells), {len(cams)} camera boxes, gates {list(gates)}')
for r in out_rows: print(r)
if '--crawl' in sys.argv:
    # the same room in the main game's format, so the physics crawler (qa_reach.js) can prove it
    gr = {'id': 'painted_test', 'zone': room['zone'], 'role': 'room', 'w': W, 'h': H, 'biome': t['biome'], 'type': t['type'], 'dark': False, 'env': room.get('env'),
          'gates': [{'id': gid, 'dir': g['dir'], 'to': None, 'entry': None, 'lock': None, 'object': None, 'x': g['x'], 'y': g['y']} for gid, g in gates.items()],
          'rows': out_rows, 'locks': [], 'surfaces': {}, 'hazards': [], 'objects': [], 'beats': t.get('beats'), 'enemies': [], 'waves': [], 'boss': None,
          'look': room.get('look', {}), 'token': None, 'grant': None, 'have': t.get('have', [])}
    json.dump(gr, open(os.path.join(ROOT, 'game', 'data', 'rooms', 'painted_test.json'), 'w'))
    print('wrote game/data/rooms/painted_test.json for the crawler')
