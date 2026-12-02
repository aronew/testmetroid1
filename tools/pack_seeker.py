#!/usr/bin/env python3
"""Pack the Seeker (Dream palette) sheets into one game atlas.

Usage: python3 tools/pack_seeker.py /path/to/Seeker_PRO [palette]
Writes game/assets/seeker/seeker.png + seeker.json (frames, pivots, timings).
Character art by Primitive Pixels. The source pack is licensed to the purchaser and is
not part of this repository; only the game-ready atlas is produced here.
"""
import json, os, re, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else 'Seeker_PRO'
PAL = sys.argv[2] if len(sys.argv) > 2 else 'Dream'
OUT = os.path.join(os.path.dirname(__file__), '..', 'game', 'assets', 'seeker')
os.makedirs(OUT, exist_ok=True)

# name: (feet, durations ms (int = uniform), loop)   -- from Animation_Guide.txt
ANIMS = {
    'Idle': ((15, 28), 100, True),
    'Run': ((17, 28), 70, True),
    'JumpFall': ((16, 28), [40, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 60, 60, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 60, 80], False),
    'DoubleJump': ((26, 51), [40, 40, 40, 40, 40, 40, 40, 30, 30, 30, 30, 40, 60, 80], False),
    'Dash': ((18, 26), 40, True),
    'WallSlide': ((18, 36), 100, True),
    'Climb': ((15, 28), 80, True),
    'Crouch': ((15, 27), [40, 40, 60, 60, 100], False),
    'EnterDoor': ((13, 28), [120, 100, 80, 80, 80, 80, 80, 80, 80, 80, 90, 90, 90, 90, 400], False),
    'Grapple': ((20, 33), [80, 40, 80, 80, 80, 80, 80, 80], False),
    'Attack1': ((16, 38), [40, 40, 60, 40, 60, 40, 60, 80], False),
    'Attack2': ((18, 43), [60, 40, 60, 40, 80], False),
    'Attack3': ((102, 43), [40, 40, 60, 60, 40, 40, 60, 60, 80, 100], False),
    'JumpAttack': ((19, 44), [40, 40, 60, 40, 60, 60, 80, 60, 100], False),
    'UpAttack': ((23, 78), [40, 40, 60, 40, 60, 60, 80, 80], False),
    'DownAttack': ((21, 42), [40, 40, 60, 40, 60, 60, 100], False),
    'HeavyAttack': ((33, 72), [80, 80, 80, 80, 140, 40, 40, 60, 80, 80, 120], False),
    'Bow': ((25, 53), [100, 100, 60, 60, 60, 60, 60, 60, 100, 20, 40, 60, 40, 60, 80, 20, 40, 60, 40, 60, 80, 20], False),
    'Cast': ((19, 33), [60, 60, 60, 60, 60, 60, 80, 40, 40, 100, 120], False),
    'Hurt': ((26, 52), [40, 60, 50, 50, 50, 60, 60, 80, 100], False),
    'HurtKnockback': ((40, 52), [40, 60, 50, 50, 50, 60, 60, 80, 100], False),
    'Death': ((20, 48), [100, 80, 80, 80, 100, 80, 70, 70, 70, 70, 70, 80, 80, 80, 80, 80, 80, 80, 80, 900], False),
    'CastBasic': ((25, 41), 50, False),
    'CastRapid_Start': ((25, 41), 50, False),
    'CastRapid_Loop': ((25, 41), 50, True),
    'CastRapid_End': ((25, 41), 50, False),
    'CastBig_Start': ((25, 41), 50, False),
    'CastBig_Loop': ((25, 41), 50, True),
    'CastBig_End': ((25, 41), 50, False),
}
# VFX anchors (20 fps)
VFX = {
    'Charge_Gather': (24, 24, False), 'Charge_Loop': (24, 24, True), 'Charge_Release': (24, 24, False),
    'Charge_Loop_Big': (24, 24, True), 'Charge_Release_Big': (24, 24, False), 'Aura_Loop': (20, 44, True),
    'Power_Burst': (32, 58, False), 'Shot_Basic_Muzzle': (5, 12, False), 'Shot_Basic_Projectile': (15, 6, True),
    'Shot_Basic_Impact': (16, 16, False), 'Shot_Rapid_Muzzle': (3, 8, False), 'Shot_Rapid_Projectile': (15, 4, True),
    'Shot_Rapid_Impact': (8, 8, False), 'Shot_Big_Muzzle': (8, 20, False), 'Shot_Big_Projectile': (27, 12, True),
    'Shot_Big_Impact': (28, 28, False), 'Shot_Arrow_Release': (4, 8, False), 'Shot_Arrow_Projectile': (24, 4, True),
    'Shot_Arrow_Impact': (12, 12, False), 'Dust_Jump': (16, 16, False), 'Dust_Land': (22, 14, False),
    'Dust_Dash': (30, 18, False), 'AirJump_Ring': (16, 6, False),
}

strips = []  # (key, image, fw, fh, n, meta)
rx = re.compile(r'_(\d+)x(\d+)_(\d+)f\.png$')

def add(key, path, meta):
    m = rx.search(path)
    fw, fh, n = int(m.group(1)), int(m.group(2)), int(m.group(3))
    im = Image.open(path).convert('RGBA')
    assert im.size == (fw * n, fh), (path, im.size)
    strips.append((key, im, fw, fh, n, meta))

sheet_dir = os.path.join(SRC, 'Spritesheets', PAL)
files = {f: os.path.join(sheet_dir, f) for f in os.listdir(sheet_dir) if f.endswith('.png')}
split_dir = os.path.join(sheet_dir, 'FX Split')
split = {f: os.path.join(split_dir, f) for f in os.listdir(split_dir) if f.endswith('.png')}

def find(table, stem):
    for f, p in table.items():
        if re.match(rf'Seeker_{PAL}_{re.escape(stem)}_\d+x\d+_\d+f\.png$', f):
            return p
    return None

for name, (feet, dur, loop) in ANIMS.items():
    meta = {'feet': list(feet), 'dur': dur, 'loop': loop}
    body, fx = find(split, name + '_Body'), find(split, name + '_FX')
    if body and fx:
        add(name, body, meta)
        add(name + '_FX', fx, {**meta, 'fx': True})
    else:
        add(name, find(files, name), meta)
glow = find(split, 'HeavyAttack_BladeGlow')
if glow:
    add('HeavyAttack_BladeGlow', glow, {'feet': [33, 72], 'dur': 60, 'loop': True, 'fx': True})

for sub in ('Magic', 'Shots', 'Dust'):
    d = os.path.join(SRC, 'VFX', PAL, sub)
    for f in sorted(os.listdir(d)):
        stem = re.sub(rf'^Seeker_VFX_{PAL}_', '', rx.sub('', f))
        ax, ay, loop = VFX[stem]
        add('VFX_' + stem, os.path.join(d, f), {'feet': [ax, ay], 'dur': 50, 'loop': loop, 'fx': True})

# shelf pack: each strip may wrap onto several rows
W = 1024
PAD = 1
x = y = rowh = 0
placed = {}
for key, im, fw, fh, n, meta in sorted(strips, key=lambda s: -s[3]):
    rects = []
    for i in range(n):
        if x + fw + PAD > W:
            x = 0; y += rowh + PAD; rowh = 0
        rects.append((x, y)); x += fw + PAD; rowh = max(rowh, fh)
    placed[key] = (im, fw, fh, rects, meta)
H = 1
while H < y + rowh + PAD:
    H *= 2
atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
out = {'image': 'seeker.png', 'size': [W, H], 'anims': {}}
for key, (im, fw, fh, rects, meta) in placed.items():
    for i, (px, py) in enumerate(rects):
        atlas.paste(im.crop((i * fw, 0, (i + 1) * fw, fh)), (px, py))
    dur = meta['dur']
    out['anims'][key] = {'w': fw, 'h': fh, 'feet': meta['feet'], 'loop': meta['loop'], 'fx': bool(meta.get('fx')),
                         'dur': dur if isinstance(dur, list) else [dur] * len(rects), 'frames': [list(r) for r in rects]}
    if meta.get('fx'):   # per-frame bounding box of the effect pixels, used for hitboxes
        boxes = []
        for i in range(len(rects)):
            b = im.crop((i * fw, 0, (i + 1) * fw, fh)).getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
            boxes.append(list(b) if b else None)
        out['anims'][key]['bbox'] = boxes
atlas.save(os.path.join(OUT, 'seeker.png'), optimize=True)
json.dump(out, open(os.path.join(OUT, 'seeker.json'), 'w'), separators=(',', ':'))
print('packed', len(placed), 'strips into', (W, H))
