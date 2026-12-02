#!/usr/bin/env python3
"""montage.py out.png cols cellW img1 img2 ...   (labels each cell with its file name unless --nolabel)"""
import sys, os
from PIL import Image, ImageDraw
args = [a for a in sys.argv[1:] if not a.startswith('--')]; nolabel = '--nolabel' in sys.argv
out, cols, cw = args[0], int(args[1]), int(args[2]); files = args[3:]
ims = [Image.open(f).convert('RGB') for f in files]; ch = int(cw * ims[0].height / ims[0].width)
rows = (len(ims) + cols - 1) // cols; sheet = Image.new('RGB', (cols * cw, rows * ch), (0, 0, 0)); d = ImageDraw.Draw(sheet)
for i, im in enumerate(ims):
    x, y = (i % cols) * cw, (i // cols) * ch; sheet.paste(im.resize((cw, ch), Image.LANCZOS), (x, y))
    if not nolabel: d.rectangle([x, y, x + 8 * len(os.path.basename(files[i])) + 6, y + 14], fill=(0, 0, 0)); d.text((x + 3, y + 1), os.path.basename(files[i]), fill=(255, 255, 0))
sheet.save(out); print(out, sheet.size)
