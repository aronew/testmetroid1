#!/usr/bin/env python3
"""blind_pairs.py <ours_dir> <refs_dir> <out_dir> [n] [seed]
Builds side-by-side A/B sheets (one of our screenshots, one reference screenshot, random sides) and a
key file kept OUTSIDE out_dir so a judge shown only the sheets cannot tell which is which."""
import sys, os, random, json
from PIL import Image, ImageDraw
ours_dir, refs_dir, out = sys.argv[1:4]; n = int(sys.argv[4]) if len(sys.argv) > 4 else 6; seed = int(sys.argv[5]) if len(sys.argv) > 5 else 1
R = random.Random(seed); os.makedirs(out, exist_ok=True)
ours = sorted(f for f in os.listdir(ours_dir) if f.endswith('.png')); refs = sorted(f for f in os.listdir(refs_dir) if f.endswith('.jpg'))
R.shuffle(ours); R.shuffle(refs); key = {}; W, H = 960, 540
for i in range(min(n, len(ours))):
    a = Image.open(os.path.join(ours_dir, ours[i])).convert('RGB').resize((W, H), Image.LANCZOS)
    b = Image.open(os.path.join(refs_dir, refs[i])).convert('RGB'); bw, bh = b.size
    # centre-crop the reference to 16:9 then resize
    if bw / bh > 16 / 9: nw = int(bh * 16 / 9); b = b.crop(((bw - nw) // 2, 0, (bw - nw) // 2 + nw, bh))
    else: nh = int(bw * 9 / 16); b = b.crop((0, (bh - nh) // 2, bw, (bh - nh) // 2 + nh))
    b = b.resize((W, H), Image.LANCZOS); ours_left = R.random() < 0.5
    sheet = Image.new('RGB', (W * 2 + 12, H + 26), (20, 20, 20)); sheet.paste(a if ours_left else b, (0, 26)); sheet.paste(b if ours_left else a, (W + 12, 26))
    d = ImageDraw.Draw(sheet); d.text((8, 6), f'PAIR {i + 1}  -  A', fill=(255, 255, 255)); d.text((W + 20, 6), f'PAIR {i + 1}  -  B', fill=(255, 255, 255))
    sheet.save(os.path.join(out, f'pair_{i + 1:02d}.png')); key[f'pair_{i + 1:02d}'] = {'ours': 'A' if ours_left else 'B', 'our_shot': ours[i], 'ref': refs[i]}
json.dump(key, open(out.rstrip('/') + '_KEY.json', 'w'), indent=1); print('pairs', len(key), 'key ->', out.rstrip('/') + '_KEY.json')
