#!/usr/bin/env python3
"""Painted biome packs in the same format and world sizes as the pixel packs (game/assets/biomes/<biome>/), made from
the painted environment art of the action-adventure project, so the game's own room builder (room.js: corner-matched
terrain, recessed back wall, rock interior, edge dressing, props by kind with lights, four parallax layers) dresses
every room with them.

  python3 tools/build_painted_packs.py [path/to/action-adventure]

Writes game/assets/painted/ (git-ignored):
  manifest.json                         same shape as assets/manifest.json (biomes only)
  biomes/<game biome>/tileset.png+json  16 corner-mask tiles (dual grid, NW=1 NE=2 SW=4 SE=8), TILE_K texels per world px.
                                        Each one is rendered from the painted edge tiles with the Godot PaintedTerrain
                                        recipe (edge tiles shifted onto the face lines, corner underlays, faded inner
                                        corners, black interior) over the 2x2 cells around a vertex.
  biomes/<b>/strata.png, dress.png      rock interior (128x128 world px, seamless) and the 128x80 dressing atlas, cut
                                        from the painted art (close rock wall, moss, plants, pebbles)
  biomes/<b>/props/*.png + props.json   floor (small/big), ceil, light, bg props at the pixel packs' world sizes
  biomes/<b>/bg_far/bg_mid/bg_near/fg   parallax layers at the pixel packs' world sizes
  biomes/<b>/art.json                   rock gain, rim colour, glow dots
  seeker/seeker.png+json                the painted Bone Seeker in the pixel pack's animation format, per-frame pivots
Every texture records k = texels per world pixel; the renderer reads it, so placement code is unchanged.
"""
import json, os, sys
from PIL import Image, ImageChops, ImageFilter, ImageOps, ImageEnhance

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
AA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '..', 'aronew', 'action-adventure'))
ENV = os.path.join(AA, 'assets', 'environment')
OUT = os.path.join(ROOT, 'game', 'assets', 'painted')
TILE = 16            # world px per tile, as in the pixel packs
TILE_K = 8           # texels per world px for terrain tiles (a tile is 128 texels; 96 screen px at 1080p)
ART_K = 6            # texels per world px for strata, dressing and props
# game biome -> painted pack (7 packs cover the 10 zones; three reuse a pack until their own is painted)
MAP = {'cavern': 'ashen-root-ossuary', 'bellfort': 'amber-hive-catacombs', 'waterworks': 'drowned-bell-sanctum', 'thicket': 'ashen-root-ossuary',
       'maze': 'amethyst-echo-grotto', 'marsh': 'hollow-molt', 'foundry': 'cinderheart-caldera', 'summit': 'marrow-vault', 'citadel': 'marrow-vault',
       'dream': 'amethyst-echo-grotto'}
ALIAS = {'rocks-small': 'rubble-small', 'rocks-large': 'molted-shell-large', 'decoration-low': 'shell-clump-low', 'decoration-tall': 'shell-fan-tall',
         'hanging-decoration': 'hanging-cocoon-fibers', 'ruin-prop': 'collapsed-shell-arch'}
# prop roles of the pixel packs: name -> (painted source, kind, world height, flip)
ROLES = [('floor_a', 'decoration-low', 'floor', 20), ('floor_b', 'rocks-small', 'floor', 16), ('floor_c', 'rocks-large', 'floor', 26),
         ('floor_big_a', 'decoration-tall', 'floor', 50), ('floor_big_b', 'ruin-prop', 'floor', 58),
         ('ceil_a', 'ceiling-overhang', 'ceil', 34), ('ceil_b', 'hanging-decoration', 'ceil', 52),
         ('light_b', 'hanging-decoration', 'light', 42), ('bg_a', 'ruin-prop', 'bg', 112)]
LAMP = {'drowned-bell-sanctum': True, 'ashen-root-ossuary': True, 'amber-hive-catacombs': True, 'cinderheart-caldera': True, 'amethyst-echo-grotto': True, 'marrow-vault': True, 'hollow-molt': False}


def save(im, path):
    """painted textures are stored as WebP: lossless for the tiles and dressing (clean alpha edges), lossy otherwise"""
    os.makedirs(os.path.dirname(path), exist_ok=True); path = os.path.splitext(path)[0] + '.webp'
    lossless = os.path.basename(path) in ('tileset.webp', 'dress.webp')
    im.save(path, 'WEBP', lossless=lossless, quality=90 if lossless else 86, method=4, exact=True)


# ------------------------------------------------------------------ terrain: corner-mask tiles from the painted edge tiles
TL, T, TR, L, R, BL, B, BR = 0, 1, 2, 7, 9, 14, 15, 16
def render_mask(tiles, ins, m, pi=0, pj=0):
    """render the 4x4 game tiles around one vertex (the 2x2 of mask m, each copied outward) the way PaintedTerrain
    draws painted cells, with the painted art at 2x: one painted cell (512 px) spans 2x2 game tiles, so a game tile
    shows one quarter of a painted tile. Which quarter follows the tile's column/row parity (pi, pj: the vertex's),
    so neighbouring tiles continue the art; edge quarters always show the rim side. Returns the 256 px dual tile."""
    nw, ne, sw, se = bool(m & 1), bool(m & 2), bool(m & 4), bool(m & 8)
    inner = [[nw, ne], [sw, se]]; N, C = 4, 256
    solid = lambda c, r: inner[min(1, max(0, r - 1))][min(1, max(0, c - 1))]
    gx = lambda c: (pi - 2 + c) % 2            # game column parity of grid column c
    gy = lambda r: (pj + 1 - r) % 2            # game row parity (y up) of grid row r
    can = Image.new('RGBA', (N * C, N * C), (0, 0, 0, 0))
    top = ins[T][0] - 22; bot = ins[B][1]; lft = ins[L][2]; rgt = ins[R][3]
    def quarter(tid, c, r):
        hx = 0 if tid in (TL, L, BL) else 1 if tid in (TR, R, BR) else gx(c)          # 0 left half, 1 right half
        hy = 0 if tid in (TL, T, TR) else 1 if tid in (BL, B, BR) else (0 if gy(r) == 1 else 1)   # 0 top half
        return hx, hy
    def paste(tid, c, r, up=0, down=0, left=0, right=0, part=(0, 0, 1, 1), fade=None, q=None):
        hx, hy = q or quarter(tid, c, r); px, py, pw, ph = part
        box = (hx * C + int(px * C), hy * C + int(py * C), hx * C + int((px + pw) * C), hy * C + int((py + ph) * C))
        piece = tiles[tid].crop(box)
        if fade:
            solid_t, clear_t = fade; a = piece.getchannel('A'); g = Image.new('L', piece.size)
            for y in range(piece.height):
                t = (box[1] + y) / 512; v = max(0.0, min(1.0, (t - clear_t) / (solid_t - clear_t))); g.paste(int(255 * v), (0, y, piece.width, y + 1))
            piece.putalpha(ImageChops.darker(a, g))
        can.alpha_composite(piece, (c * C + int(px * C) - int(left) + int(right), r * C + int(py * C) - int(up) + int(down)))
    def edge(c, r):
        up, dn, lf, rt = not solid(c, r - 1), not solid(c, r + 1), not solid(c - 1, r), not solid(c + 1, r)
        if up: return TL if lf and not rt else TR if rt and not lf else T
        if dn: return BL if lf and not rt else BR if rt and not lf else B
        if lf: return L
        if rt: return R
        return -1
    def inside(c, r):
        if solid(c, r - 1):
            if not solid(c - 1, r - 1) and solid(c - 1, r): return (T, L)
            if not solid(c + 1, r - 1) and solid(c + 1, r): return (T, R)
        if solid(c, r + 1):
            if not solid(c - 1, r + 1) and solid(c - 1, r): return (B, L)
            if not solid(c + 1, r + 1) and solid(c + 1, r): return (B, R)
        return None
    for r in range(N):
        for c in range(N):
            if solid(c, r): can.paste((0, 0, 0, 255), (c * C, r * C, (c + 1) * C, (r + 1) * C))
    for r in range(N):
        for c in range(N):
            if not solid(c, r): continue
            e = edge(c, r)
            if e >= 0:
                vq = (0 if gy(r) == 1 else 1)
                if e == TL: paste(T, c, r, up=top, part=(0.5, 0, 0.5, 1), q=(gx(c), 0)); paste(L, c, r, left=lft, part=(0, 0.5, 1, 0.5), q=(0, vq))
                if e == TR: paste(T, c, r, up=top, part=(0, 0, 0.5, 1), q=(gx(c), 0)); paste(R, c, r, right=rgt, part=(0, 0.5, 1, 0.5), q=(1, vq))
                if e == BL: paste(B, c, r, down=bot, part=(0.5, 0, 0.5, 1), q=(gx(c), 1)); paste(L, c, r, left=lft, part=(0, 0, 1, 0.5), q=(0, vq))
                if e == BR: paste(B, c, r, down=bot, part=(0, 0, 0.5, 1), q=(gx(c), 1)); paste(R, c, r, right=rgt, part=(0, 0, 1, 0.5), q=(1, vq))
                paste(e, c, r, up=top if e in (TL, T, TR) else 0, down=bot if e in (BL, B, BR) else 0, left=lft if e in (TL, L, BL) else 0, right=rgt if e in (TR, R, BR) else 0)
            else:
                cn = inside(c, r)
                if not cn: continue
                floor = cn[0] == T
                paste(cn[0], c, r, up=top if floor else 0, down=0 if floor else bot)
                paste(cn[1], c, r, left=lft if cn[1] == L else 0, right=rgt if cn[1] == R else 0, up=top if floor else 0, down=0 if floor else bot,
                      fade=(64 / 512, 112 / 512) if floor else (448 / 512, 400 / 512), q=(0 if cn[1] == L else 1, 0 if floor else 1))
    h = C // 2
    return can.crop((2 * C - h, 2 * C - h, 2 * C + h, 2 * C + h))


def build_tileset(src, out):
    tdir = os.path.join(src, 'terrain', 'tiles')
    tiles = {i: Image.open(os.path.join(tdir, f'tile-{i:02d}.png')).convert('RGBA') for i in (TL, T, TR, L, R, BL, B, BR)}
    ins = {i: rim_insets(tiles[i]) for i in tiles}
    # 16 masks x 4 parity variants (column, row of the vertex), in an 8x8 sheet; masks[m] lists them by parity i + 2j
    TP = TILE * TILE_K; sheet = Image.new('RGBA', (8 * TP, 8 * TP), (0, 0, 0, 0)); masks = {}
    for m in range(16):
        masks[str(m)] = []
        for pj in (0, 1):
            for pi in (0, 1):
                n = m * 4 + pi + 2 * pj; cx, cy = n % 8, n // 8
                if m: sheet.alpha_composite(render_mask(tiles, ins, m, pi, pj).resize((TP, TP), Image.LANCZOS), (cx * TP, cy * TP))
                masks[str(m)].append([cx, cy])
    save(sheet, os.path.join(out, 'tileset.png'))
    json.dump({'tile': TILE, 'k': TILE_K, 'masks': masks, 'bits': 'NW=1 NE=2 SW=4 SE=8', 'parity': True}, open(os.path.join(out, 'tileset.json'), 'w'))
    return tiles, ins


def rim_insets(im):
    a = im.getchannel('A').load(); n = im.width
    row = lambda y: sum(1 for x in range(n // 4, 3 * n // 4) if a[x, y] > 127) > n // 4
    col = lambda x: sum(1 for y in range(n // 4, 3 * n // 4) if a[x, y] > 127) > n // 4
    return [next((y for y in range(n) if row(y)), 0), next((y for y in range(n) if row(n - 1 - y)), 0),
            next((x for x in range(n) if col(x)), 0), next((x for x in range(n) if col(n - 1 - x)), 0)]


# ------------------------------------------------------------------ rock interior, dressing atlas, props, layers
def prop_img(src, name):
    d = os.path.join(src, 'assets'); f = os.path.join(d, name + '.png')
    if not os.path.exists(f) and name in ALIAS: f = os.path.join(d, ALIAS[name] + '.png')
    if not os.path.exists(f): return None
    im = Image.open(f).convert('RGBA')
    # the painted props carry a faint near-transparent haze over the whole canvas: clear it and trim to the solid art,
    # otherwise the art sits well above the floor it is placed on
    a = im.getchannel('A'); im.putalpha(a.point(lambda v: 0 if v < 24 else v))
    bb = a.point(lambda v: 255 if v > 60 else 0).getbbox(); return im.crop(bb) if bb else im


def fit(im, w, h, align='bottom'):
    """scale im into a w x h box (texels), keep aspect, anchored at the bottom (or top) centre"""
    s = min(w / im.width, h / im.height); r = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    c = Image.new('RGBA', (w, h)); c.alpha_composite(r, ((w - r.width) // 2, h - r.height if align == 'bottom' else 0)); return c


def build_strata(src, out):
    f = os.path.join(src, 'corridor', 'background-loop.png')
    im = Image.open(f if os.path.exists(f) else os.path.join(src, 'parallax', 'background.png')).convert('RGB')
    side = min(im.height, 900); c = im.crop((im.width // 3, (im.height - side) // 2, im.width // 3 + side, (im.height + side) // 2))
    c = ImageEnhance.Brightness(ImageEnhance.Color(c).enhance(0.8)).enhance(0.85)
    # seamless without mirroring: cross-fade the image with a copy rolled by half, so every edge comes from the copy's
    # continuous middle (no mirrored motif)
    S = 128 * ART_K; c = c.resize((S, S), Image.LANCZOS)
    rolled = ImageChops.offset(c, S // 2, S // 2); mask = Image.new('L', (S, S))
    mp = mask.load()
    for y in range(S):
        for x in range(S):
            d = min(x, S - 1 - x, y, S - 1 - y) / (S * 0.5); mp[x, y] = int(255 * max(0.0, min(1.0, (d - 0.05) / 0.45)))
    tile = Image.composite(c, rolled, mask)
    save(tile.convert('RGBA'), os.path.join(out, 'strata.png'))


def build_dress(src, out, tiles):
    """the 128x80 world-px dressing atlas the room builder samples (rows: tufts, ceiling strands, wall flecks, underside
    fringes, wall fringes, corner fills, pebbles); painted tiles already break the silhouette, so fringe and corner rows
    stay empty and only the growth rows are filled"""
    K = ART_K; at = Image.new('RGBA', (128 * K, 96 * K))
    low, tall, rs, hang = prop_img(src, 'decoration-low'), prop_img(src, 'decoration-tall'), prop_img(src, 'rocks-small'), prop_img(src, 'hanging-decoration')
    srcs = [x for x in [low, tall, low, rs, low, tall, low, rs] if x is not None]
    for i in range(8):   # tufts on ledge tops: 16x8 cells, row 0
        if not srcs: break
        s = srcs[i % len(srcs)]; s = ImageOps.mirror(s) if i % 2 else s
        at.alpha_composite(fit(s, 16 * K, 8 * K), (i * 16 * K, 0))
    if hang is not None:   # strands hanging from ceilings: 16x16 cells, row 8 (top part of the hanging piece)
        top = hang.crop((0, 0, hang.width, max(1, int(hang.height * 0.36))))   # moss only, above the lamps
        for i in range(8): at.alpha_composite(fit(ImageOps.mirror(top) if i % 2 else top, 16 * K, int(16 * K * (0.6 + 0.05 * i)), 'top'), (i * 16 * K, 8 * K))
    if low is not None:    # growth flecks on wall faces: 8x16 cells, row 24
        for i in range(8): at.alpha_composite(fit(low.rotate(-90 if i % 2 else 90, expand=True), 8 * K, 16 * K), (i * 16 * K, 24 * K))
    if rs is not None:     # pebbles: 16x12 cells, row 80
        for i in range(8): at.alpha_composite(fit(ImageOps.mirror(rs) if i % 2 else rs, int(16 * K * (0.55 + 0.05 * (i % 4))), 10 * K), (i * 16 * K + 2 * K, 80 * K + 2 * K))
    save(at, os.path.join(out, 'dress.png'))


def build_props(src, out, pack):
    props = {}
    for name, sname, kind, h in ROLES:
        if kind == 'light' and not LAMP[pack]: continue
        im = prop_img(src, sname)
        if im is None: continue
        if name == 'ceil_b': im = ImageOps.mirror(im)
        w = max(4, round(im.width * h / im.height)); tex = im.resize((w * ART_K, h * ART_K), Image.LANCZOS)
        save(tex, os.path.join(out, 'props', name + '.png')); props[name] = {'kind': kind, 'w': w, 'h': h, 'k': ART_K, 'glow': kind == 'light'}
    json.dump(props, open(os.path.join(out, 'props.json'), 'w')); return props


def build_layers(src, out):
    P = os.path.join(src, 'parallax'); C = os.path.join(src, 'corridor'); layers = {}
    bg = Image.open(os.path.join(P, 'background.png')).convert('RGBA'); save(bg, os.path.join(out, 'bg_far.png')); layers['bg_far'] = {'w': 592, 'h': round(592 * bg.height / bg.width), 'k': bg.width / 592}
    mg = Image.open(os.path.join(P, 'midground.png')).convert('RGBA'); bb = mg.getbbox() or (0, 0, mg.width, mg.height)
    mid = mg.crop((0, bb[1], mg.width, mg.height)); save(mid, os.path.join(out, 'bg_mid.png')); layers['bg_mid'] = {'w': 512, 'h': round(512 * mid.height / mid.width), 'k': mid.width / 512}
    near = ImageOps.mirror(mid); save(near, os.path.join(out, 'bg_near.png')); layers['bg_near'] = {'w': 640, 'h': round(640 * near.height / near.width), 'k': near.width / 640}
    # close wall: the painted rock wall that sits just behind the play space (the pack's corridor loop); drawn by the room
    # builder in the band around open spaces where the pixel packs draw their recessed back wall. 912x256 world px, so
    # it repeats on the 8 px grid the builder draws it on
    cw = os.path.join(C, 'background-loop.png')
    if os.path.exists(cw):
        im = Image.open(cw).convert('RGBA').resize((912 * 4, 256 * 4), Image.LANCZOS); save(im, os.path.join(out, 'close.png')); layers['close'] = {'w': 912, 'h': 256, 'k': 4}
    fsrc = os.path.join(C, 'foreground-bottom.png') if os.path.exists(os.path.join(C, 'foreground-bottom.png')) else os.path.join(P, 'foreground.png')
    if os.path.exists(fsrc):
        fg = Image.open(fsrc).convert('RGBA'); bb = fg.getbbox()
        if bb: fg = fg.crop((0, bb[1], fg.width, bb[3]))
        fw = 1024 if fg.width > 2000 else 512; save(fg, os.path.join(out, 'fg.png')); layers['fg'] = {'w': fw, 'h': round(fw * fg.height / fg.width), 'k': fg.width / fw}
    return layers


def art_meta(tiles, out, pack):
    t = tiles[T].convert('RGBA'); px = [p for p in t.resize((64, 64)).getdata() if p[3] > 200 and sum(p[:3]) > 60]
    px.sort(key=lambda p: p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11); hi = px[int(len(px) * 0.85):] or px
    rim = [min(1.0, (sum(p[i] for p in hi) / len(hi) / 255) * 0.8 + 0.2) for i in range(3)]
    json.dump({'gain': 1.75, 'rim': rim, 'glowDots': pack in ('amethyst-echo-grotto', 'drowned-bell-sanctum')}, open(os.path.join(out, 'art.json'), 'w'))


def build_seeker():
    """the painted Bone Seeker atlas from build_painted.py, in the pixel pack's animation format"""
    src = os.path.join(ROOT, 'game', 'painted', 'assets', 'seeker')
    if not os.path.exists(os.path.join(src, 'seeker.json')): print('  (no painted Seeker: run tools/build_painted.py first)'); return
    sk = json.load(open(os.path.join(src, 'seeker.json'))); k = 8 * sk['scale']   # atlas texels per world (source) px
    out = os.path.join(OUT, 'seeker'); os.makedirs(out, exist_ok=True); pages = []
    for i, p in enumerate(sk['pages']):
        save(Image.open(os.path.join(src, p['file'])).convert('RGBA'), os.path.join(out, f'seeker-{i}.png')); pages.append(f'seeker-{i}.webp')
    anims = {}
    for name, a in sk['anims'].items():
        fr = []
        for f in a['frames']:
            if f is None: fr.append(None); continue
            pg, x, y, w, h, ox, oy = f
            # rect in world px of the atlas (texels / k); pivot measured from the trimmed frame's top-left, world px
            fr.append({'p': pg, 'x': x / k, 'y': y / k, 'w': w / k, 'h': h / k, 'ox': -ox / 8, 'oy': -oy / 8})
        anims[name] = {'w': a['size'][0] / 8, 'h': a['size'][1] / 8, 'feet': [a['pivot'][0] / 8, a['pivot'][1] / 8], 'loop': a['loop'], 'dur': a['dur'], 'frames': fr}
    # sword hit boxes: the painted frames share the pixel frames' canvas, pivot and timing (8x), so the pixel pack's
    # slash-effect boxes (the *_FX animations) are the hit boxes; kept as data only, the painted body frames carry the slash
    px = os.path.join(ROOT, 'game', 'assets', 'seeker', 'seeker.json')
    if os.path.exists(px):
        for name, a in json.load(open(px))['anims'].items():
            if name.endswith('_FX') and a.get('bbox'): anims[name] = {'w': a['w'], 'h': a['h'], 'feet': a['feet'], 'bbox': a['bbox']}
    else: print('  (pixel Seeker pack missing: painted attacks will have no hit boxes)')
    json.dump({'k': k, 'pages': pages, 'anims': anims}, open(os.path.join(out, 'seeker.json'), 'w'))
    print(f'  seeker: {len(anims)} animations')


if __name__ == '__main__':
    if not os.path.isdir(ENV): sys.exit(f'painted environment art not found under {ENV}')
    manifest = {'biomes': {}}; built = {}
    for gb, pack in MAP.items():
        src = os.path.join(ENV, pack); out = os.path.join(OUT, 'biomes', gb)
        if pack in built:   # reuse the pack built for an earlier zone: point at its folder instead of copying it
            import shutil; shutil.rmtree(out, ignore_errors=True); manifest['biomes'][gb] = {**json.load(open(os.path.join(built[pack], 'manifest_entry.json'))), 'dir': os.path.basename(built[pack])}; continue
        tiles, ins = build_tileset(src, out); build_strata(src, out); build_dress(src, out, tiles); props = build_props(src, out, pack); layers = build_layers(src, out); art_meta(tiles, out, pack)
        entry = {'pack': pack, 'tileset': json.load(open(os.path.join(out, 'tileset.json'))), 'layers': layers, 'props': props}
        json.dump(entry, open(os.path.join(out, 'manifest_entry.json'), 'w')); manifest['biomes'][gb] = entry; built[pack] = out
        print(f'  {gb}: {pack} ({len(props)} props, layers {list(layers)})')
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'))
    build_seeker()
    tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print(f'painted packs: {len(manifest["biomes"])} biomes, {tot / 1e6:.1f} MB')
