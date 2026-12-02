#!/usr/bin/env python3
"""Builds a self-contained web copy of the game in dist/ for hosting as a page:
rooms bundled into one JSON, Three.js loaded from the jsDelivr CDN, the pixel font inlined."""
import base64, json, os, shutil, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); G = os.path.join(ROOT, 'game'); D = os.path.join(ROOT, 'dist')
shutil.rmtree(D, ignore_errors=True); os.makedirs(D)
shutil.copytree(os.path.join(G, 'src'), os.path.join(D, 'src'))
cfg = os.path.join(D, 'src', 'config.js'); c = open(cfg).read()   # the hosted copy opens with the painted art (?art=pixel or F2 for the pixel art)
c = c.replace("export const PAINTED = _q.get('art') === 'painted';", "export const PAINTED = (_q.get('art') || 'painted') === 'painted';"); open(cfg, 'w').write(c)
gfx = os.path.join(D, 'src', 'gfx.js'); s = open(gfx).read()
s = s.replace("from '../vendor/three.module.min.js'", "from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'"); open(gfx, 'w').write(s)
os.makedirs(os.path.join(D, 'data'))
shutil.copy(os.path.join(G, 'data', 'world.json'), os.path.join(D, 'data', 'world.json'))
rooms = {}
for f in sorted(os.listdir(os.path.join(G, 'data', 'rooms'))):
    rooms[f[:-5]] = json.load(open(os.path.join(G, 'data', 'rooms', f)))
json.dump(rooms, open(os.path.join(D, 'data', 'rooms.json'), 'w'), separators=(',', ':'))
for dp, dn, fn in os.walk(os.path.join(G, 'assets')):
    for f in fn:
        if f.endswith('.ttf') or (f.endswith('.json') and f not in ('manifest.json', 'seeker.json', 'art.json')): continue
        src = os.path.join(dp, f); dst = os.path.join(D, os.path.relpath(src, G)); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy(src, dst)
html = open(os.path.join(G, 'index.html')).read()
ttf = base64.b64encode(open(os.path.join(G, 'assets', 'fonts', 'ReachSerif.ttf'), 'rb').read()).decode()
html = html.replace("url('assets/fonts/ReachSerif.ttf') format('truetype')", f"url(data:font/ttf;base64,{ttf}) format('truetype')")
open(os.path.join(D, 'index.html'), 'w').write(html)
files = [os.path.relpath(os.path.join(dp, f), D) for dp, dn, fn in os.walk(D) for f in fn]
total = sum(os.path.getsize(os.path.join(D, f)) for f in files)
json.dump(sorted(files), open(os.path.join(ROOT, 'dist_files.json'), 'w'))
print(len(files), 'files', round(total / 1e6, 2), 'MB')
