#!/usr/bin/env python3
"""Bundle the painted art test (game/painted) into dist_painted/ for hosting as one page: the test, the game modules
it reuses (input, player, audio, room, config) and its assets; Three.js from the jsDelivr CDN.
Run tools/build_painted.py first (it makes game/painted/assets from the action-adventure checkout)."""
import json, os, re, shutil
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); G = os.path.join(ROOT, 'game'); OUT = os.path.join(ROOT, 'dist_painted')
CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(os.path.join(OUT, 'src'))
USED = {'decoration-low', 'decoration-tall', 'rocks-small', 'rocks-large', 'hanging-decoration', 'ruin-prop', 'platform-long', 'hazard-straight',
        'rubble-small', 'molted-shell-large', 'shell-clump-low', 'shell-fan-tall', 'hanging-cocoon-fibers', 'collapsed-shell-arch'}
shutil.copytree(os.path.join(G, 'painted', 'assets'), os.path.join(OUT, 'assets'),
                ignore=lambda d, names: [n for n in names if os.path.basename(d) == 'props' and n.endswith('.webp') and n[:-5] not in USED])
for f in ['index.html', 'room.json']: shutil.copy(os.path.join(G, 'painted', f), os.path.join(OUT, f))
js = open(os.path.join(G, 'painted', 'main.js')).read().replace("'../vendor/three.module.min.js'", f"'{CDN}'").replace("'../src/", "'./src/")
open(os.path.join(OUT, 'main.js'), 'w').write(js)
for f in ['input.js', 'player.js', 'audio.js', 'room.js', 'config.js']:
    src = open(os.path.join(G, 'src', f)).read().replace("'../vendor/three.module.min.js'", f"'{CDN}'")
    open(os.path.join(OUT, 'src', f), 'w').write(src)
files = sorted(os.path.relpath(os.path.join(dp, f), OUT) for dp, _, fs in os.walk(OUT) for f in fs)
json.dump(files, open(os.path.join(ROOT, 'dist_painted_files.json'), 'w'))
print(len(files), 'files', round(sum(os.path.getsize(os.path.join(OUT, f)) for f in files) / 1e6, 2), 'MB')
