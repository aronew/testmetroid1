#!/usr/bin/env python3
"""Build the painted art-style test's assets from the action-adventure repo (Godot project).

  python3 tools/build_painted.py [path/to/action-adventure]      (default: ../aronew/action-adventure)

Writes game/painted/assets/ (git-ignored, like the pixel Seeker pack):
  seeker/atlas-N.webp + seeker.json   the painted Bone Seeker: 22 animations + 23 VFX, every frame trimmed to
                                      its visible pixels and packed; scale SEEKER_SCALE of the 8x painted export
  <biome>/tiles/tile-NN.webp          the 8 painted edge tiles the terrain builder uses (TL T TR L R BL B BR)
  <biome>/props/<name>.webp           the 16 freeform props, at PROP_SCALE of their native size, + props.json
  <biome>/background.webp, midground.webp (+ *_blur.webp), fg-top.webp, fg-bottom.webp, theme.txt
"""
import json, os, re, sys
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
AA = os.path.abspath([a for a in sys.argv[1:] if not a.startswith('--')][0] if [a for a in sys.argv[1:] if not a.startswith('--')] else os.path.join(ROOT, '..', 'aronew', 'action-adventure'))
OUT = os.path.join(ROOT, 'game', 'painted', 'assets')
SEEKER_SCALE = 0.75          # of the 8x painted export -> 6 painted px per source pixel
TILE_PX = 256                # painted edge tiles (512 native) are drawn about 32-36 world px; 256 keeps them sharp at 4K
PROP_SCALE = 0.5             # props are native 1254-sheet px; drawn at ~0.18 world px each, so half size is plenty
EDGE_TILES = [0, 1, 2, 7, 9, 14, 15, 16]
ATLAS = 4096


def webp(im, path, q=88):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', quality=q, method=4, exact=True)


class Packer:
    """shelf packer into ATLAS x ATLAS pages"""
    def __init__(self): self.pages = [Image.new('RGBA', (ATLAS, ATLAS))]; self.x = self.y = self.row = 0
    def add(self, im):
        w, h = im.size
        if self.x + w + 2 > ATLAS: self.x, self.y, self.row = 0, self.y + self.row + 2, 0
        if self.y + h + 2 > ATLAS: self.pages.append(Image.new('RGBA', (ATLAS, ATLAS))); self.x = self.y = self.row = 0
        self.pages[-1].paste(im, (self.x + 1, self.y + 1)); r = [len(self.pages) - 1, self.x + 1, self.y + 1, w, h]
        self.x += w + 2; self.row = max(self.row, h); return r
    def save(self, base):
        out = []
        for i, p in enumerate(self.pages):
            bb = p.getbbox(); h = bb[3] if bb else 1; h = 1 << (h - 1).bit_length()   # crop unused rows to a power of two
            webp(p.crop((0, 0, ATLAS, min(ATLAS, h))), f'{base}-{i}.webp', q=92); out.append({'file': f'atlas-{i}.webp', 'h': min(ATLAS, h)})
        return out


def rim_insets(im):
    """where the painted rock face sits inside a 512 px edge tile: [top, bottom, left, right] in tile px (a side whose
    middle band is >50% opaque from the edge has inset 0)"""
    a = im.getchannel('A').load(); n = im.width
    def row_full(y): return sum(1 for x in range(n // 4, 3 * n // 4) if a[x, y] > 127) > n // 4
    def col_full(x): return sum(1 for y in range(n // 4, 3 * n // 4) if a[x, y] > 127) > n // 4
    top = next((y for y in range(n) if row_full(y)), 0); bot = next((y for y in range(n) if row_full(n - 1 - y)), 0)
    left = next((x for x in range(n) if col_full(x)), 0); right = next((x for x in range(n) if col_full(n - 1 - x)), 0)
    return [top, bot, left, right]


def prop_shape(im):
    """alpha bounds of a prop, and for a platform the row of its walkable top and its solid left/right there (export px)"""
    a = im.getchannel('A').load(); w, h = im.size; bb = im.getbbox() or (0, 0, w, h)
    surf = next((y for y in range(bb[1], bb[3]) if sum(1 for x in range(w // 3, 2 * w // 3) if a[x, y] > 127) > (w // 3) * 0.6), bb[1])
    yy = min(h - 1, surf + 12); xs = [x for x in range(w) if a[x, yy] > 127]
    return {'bbox': list(bb), 'surface': surf, 'solid': [xs[0], xs[-1]] if xs else [bb[0], bb[2]]}


def build_seeker():
    P = os.path.join(AA, 'assets', 'characters', 'seeker', 'Painted')
    meta = json.load(open(os.path.join(P, 'docs', 'animations', 'Animations.json')))
    pk, anims = Packer(), {}
    def add_anim(name, sheet, fw, fh, n, durs, pivot, loop):
        im = Image.open(sheet).convert('RGBA'); frames = []
        for i in range(n):
            fr = im.crop((i * fw, 0, (i + 1) * fw, fh)); bb = fr.getbbox()
            if not bb: frames.append(None); continue
            c = fr.crop(bb); w = max(1, round(c.width * SEEKER_SCALE)); h = max(1, round(c.height * SEEKER_SCALE))
            c = c.resize((w, h), Image.LANCZOS); a, x, y, _, _ = pk.add(c)
            # offset of the trimmed frame's top-left from the pivot, in painted-export px (8 per source px)
            frames.append([a, x, y, w, h, bb[0] - pivot[0], bb[1] - pivot[1]])
        anims[name] = {'frames': frames, 'dur': durs, 'loop': loop, 'pivot': pivot, 'size': [fw, fh]}
    for a in meta['animations']:
        sheet = os.path.join(P, 'Spritesheets', 'Bone', os.path.basename(a['sheet']))
        add_anim(a['name'], sheet, a['frame_size'][0], a['frame_size'][1], a['frame_count'], a['durations_ms'], a['pivot'], bool(a['loops']))
    # standalone VFX: names follow the pixel pack (VFX_Dust_Jump ...); pivots from the pixel pack's feet x8
    px = json.load(open(os.path.join(ROOT, 'game', 'assets', 'seeker', 'seeker.json')))['anims'] if os.path.exists(os.path.join(ROOT, 'game', 'assets', 'seeker', 'seeker.json')) else {}
    for d in ['Dust', 'Magic', 'Shots']:
        for f in sorted(os.listdir(os.path.join(P, 'VFX', 'Bone', d))):
            m = re.match(r'Seeker_VFX_Bone_(.+)_(\d+)x(\d+)_(\d+)f\.png$', f)
            if not m: continue
            name = 'VFX_' + m.group(1); fw, fh, n = int(m.group(2)), int(m.group(3)), int(m.group(4))
            pm = px.get(name); pivot = [pm['feet'][0] * 8, pm['feet'][1] * 8] if pm else [fw // 2, fh // 2]
            durs = pm['dur'][:n] if pm and len(pm.get('dur', [])) >= n else [50] * n
            add_anim(name, os.path.join(P, 'VFX', 'Bone', d, f), fw, fh, n, durs, pivot, 'Loop' in name)
    pages = pk.save(os.path.join(OUT, 'seeker', 'atlas'))
    json.dump({'scale': SEEKER_SCALE, 'export_scale': 8, 'pages': pages, 'anims': anims}, open(os.path.join(OUT, 'seeker', 'seeker.json'), 'w'))
    print(f'seeker: {len(anims)} animations, {len(pages)} atlas page(s)')


def build_biome(b):
    E = os.path.join(AA, 'assets', 'environment', b); O = os.path.join(OUT, b)
    insets = {}
    for t in EDGE_TILES:
        src = Image.open(os.path.join(E, 'terrain', 'tiles', f'tile-{t:02d}.png')).convert('RGBA')
        insets[t] = rim_insets(src)
        webp(src.resize((TILE_PX, TILE_PX), Image.LANCZOS), os.path.join(O, 'tiles', f'tile-{t:02d}.webp'), q=90)
    json.dump({'size': 512, 'insets': insets}, open(os.path.join(O, 'tiles.json'), 'w'))
    sp = json.load(open(os.path.join(E, 'assets', 'sprites.json'))); props = {}
    for s in sp['sprites']:
        im = Image.open(os.path.join(E, 'assets', s['file'])).convert('RGBA'); w, h = im.size
        im = im.resize((max(1, round(w * PROP_SCALE)), max(1, round(h * PROP_SCALE))), Image.LANCZOS)
        name = s['name']; webp(im, os.path.join(O, 'props', name + '.webp'))
        props[name] = {'w': w, 'h': h, 'pad': s.get('export_padding', 8), 'pivot': s.get('suggested_pivot', [0.5, 1]), **prop_shape(Image.open(os.path.join(E, 'assets', s['file'])).convert('RGBA'))}
    json.dump({'scale': PROP_SCALE, 'props': props}, open(os.path.join(O, 'props.json'), 'w'))
    for n, blur in [('background', 3.0), ('midground', 1.4)]:
        im = Image.open(os.path.join(E, 'parallax', n + '.png')).convert('RGBA')
        webp(im, os.path.join(O, n + '.webp'), q=86); webp(im.filter(ImageFilter.GaussianBlur(blur)), os.path.join(O, n + '_blur.webp'), q=84)
    src = os.path.join(E, 'corridor') if os.path.isdir(os.path.join(E, 'corridor')) else os.path.join(E, 'parallax')
    for n in ['foreground-top', 'foreground-bottom']:
        f = os.path.join(src, n + '.png')
        if not os.path.exists(f): continue   # hollow-molt has no foreground strips
        im = Image.open(f).convert('RGBA'); webp(im, os.path.join(O, ('fg-top' if 'top' in n else 'fg-bottom') + '.webp'), q=86)
    json.dump({'files': sorted(f for f in os.listdir(O) if f.endswith('.webp'))}, open(os.path.join(O, 'layers.json'), 'w'))
    th = os.path.join(E, 'theme.txt')
    if os.path.exists(th): open(os.path.join(O, 'theme.txt'), 'w').write(open(th).read())
    return b


if __name__ == '__main__':
    if not os.path.isdir(AA): sys.exit(f'action-adventure checkout not found at {AA}')
    if '--force' in sys.argv or not os.path.exists(os.path.join(OUT, 'seeker', 'seeker.json')): build_seeker()
    biomes = [d for d in sorted(os.listdir(os.path.join(AA, 'assets', 'environment'))) if os.path.isdir(os.path.join(AA, 'assets', 'environment', d, 'terrain', 'tiles'))]
    done = [build_biome(b) for b in biomes]
    json.dump({'biomes': done}, open(os.path.join(OUT, 'biomes.json'), 'w'))
    tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print(f'biomes: {", ".join(done)}; total {tot / 1e6:.1f} MB')
