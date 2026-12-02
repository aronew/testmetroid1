#!/usr/bin/env python3
"""Asset pipeline helpers for PixelLab results (images are fetched by job id; no auth needed).

  fetch <job_id> <out.png> [--index N]            download one image
  frames <job_id> <out_dir>                       download every frame of an animation job
  enemy <slug> --base JOB --anim name=JOB[:fps[:loop|once]] ... [--facing left|right] [--trim-first]
                                                  pack an enemy sheet -> game/assets/enemies/<slug>/{sheet.png,meta.json}
  tileset <tileset_id> <biome>                    fetch a sidescroller tileset -> game/assets/biomes/<biome>/tileset.{png,json}
  prop <job_id> <biome> <name> --kind floor|ceil|wall|light|bg [--glow]   trim + save a prop, register in props.json
  layer <job_id> <biome> <bg_far|bg_mid|bg_near|fg>   save a parallax layer (makes it tile horizontally)
  object <job_id> <name> [--frames JOB]            save a shared object sprite -> game/assets/objects/<name>.png (+ meta)
  sheet <dir_or_png...> --out preview.png [--scale 4]   contact sheet for looking at results
"""
import argparse, io, json, os, sys, time, urllib.request
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'game', 'assets')
API = 'https://api.pixellab.ai/mcp'


def http(url, tries=40):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'asset-tool'})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 423:      # still generating
                time.sleep(8); continue
            if e.code in (404, 400, 416):
                return None
            time.sleep(3)
        except Exception:
            time.sleep(3)
    return None


def fetch(job, index=None):
    data = http(f'{API}/images/{job}/download' + (f'?index={index}' if index is not None else ''))
    return Image.open(io.BytesIO(data)).convert('RGBA') if data else None


def fetch_frames(job):
    out = []
    for i in range(64):
        im = fetch(job, i)
        if im is None:
            break
        if out and im.tobytes() == out[0].tobytes() and i > 1 and len(out) == 1:
            break
        out.append(im)
    return out


def clean_alpha(im, thresh=96):
    """binary alpha: pixel art should not carry soft edges"""
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            px[x, y] = (r, g, b, 255) if a >= thresh else (0, 0, 0, 0)
    return im


def union_bbox(frames):
    box = None
    for f in frames:
        b = f.getbbox()
        if b:
            box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    return box


def cmd_enemy(a):
    out = os.path.join(ASSETS, 'enemies', a.slug); os.makedirs(out, exist_ok=True)
    base = clean_alpha(fetch(a.base))
    anims = {'idle': {'frames': [base], 'fps': 1, 'loop': True}}
    for spec in a.anim:
        name, rest = spec.split('=', 1); parts = rest.split(':')
        frames = [clean_alpha(f) for f in fetch_frames(parts[0])]
        if not frames:
            print('no frames for', name, file=sys.stderr); continue
        if a.trim_first or len(frames) > 1:
            frames = frames[1:] or frames      # frame 0 is the input image
        anims[name] = {'frames': frames, 'fps': float(parts[1]) if len(parts) > 1 else 10, 'loop': (parts[2] != 'once') if len(parts) > 2 else name in ('move', 'idle', 'fly')}
    allf = [f for v in anims.values() for f in v['frames']]
    box = union_bbox(allf); w, h = box[2] - box[0], box[3] - box[1]
    bb = base.getbbox()
    cols = max(len(v['frames']) for v in anims.values())
    sheet = Image.new('RGBA', (cols * w, len(anims) * h), (0, 0, 0, 0))
    meta = {'w': w, 'h': h, 'facing': a.facing, 'feet': [round((bb[0] + bb[2]) / 2 - box[0]), bb[3] - box[1]],
            'body': [bb[2] - bb[0], bb[3] - bb[1]], 'anims': {}}
    for row, (name, v) in enumerate(anims.items()):
        for i, f in enumerate(v['frames']):
            sheet.paste(f.crop(box), (i * w, row * h))
        meta['anims'][name] = {'row': row, 'n': len(v['frames']), 'fps': v['fps'], 'loop': v['loop']}
    sheet.save(os.path.join(out, 'sheet.png'), optimize=True)
    json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'), separators=(',', ':'))
    print('enemy', a.slug, 'frame', (w, h), 'anims', {k: v['n'] for k, v in meta['anims'].items()})


def cmd_tileset(a):
    out = os.path.join(ASSETS, 'biomes', a.biome); os.makedirs(out, exist_ok=True)
    suffix = a.name or 'tileset'
    data = http(f'{API}/sidescroller-tilesets/{a.tileset_id}/image')
    im = Image.open(io.BytesIO(data)).convert('RGBA')
    ts = im.width // 4
    # each tile is a corner (wang) tile: work out which of its four quadrants are terrain from the alpha
    masks = {}
    for ty in range(4):
        for tx in range(4):
            t = im.crop((tx * ts, ty * ts, (tx + 1) * ts, (ty + 1) * ts)); h = ts // 2; m = 0
            for bit, (qx, qy) in enumerate([(0, 0), (h, 0), (0, h), (h, h)]):   # NW NE SW SE
                q = t.crop((qx, qy, qx + h, qy + h)); al = q.getchannel('A'); cov = sum(1 for v in al.getdata() if v > 100) / (h * h)
                if cov > 0.5:
                    m |= 1 << bit
            masks.setdefault(m, []).append([tx, ty])
    im.save(os.path.join(out, suffix + '.png'))
    json.dump({'tile': ts, 'masks': masks, 'bits': 'NW=1 NE=2 SW=4 SE=8'}, open(os.path.join(out, suffix + '.json'), 'w'), separators=(',', ':'))
    missing = [m for m in range(1, 16) if m not in masks]
    print('tileset', a.biome, 'tile', ts, 'masks found', sorted(masks), 'MISSING' if missing else 'complete', missing)


def trim(im):
    b = im.getbbox(); return im.crop(b) if b else im


def cmd_prop(a):
    out = os.path.join(ASSETS, 'biomes', a.biome, 'props'); os.makedirs(out, exist_ok=True)
    im = trim(clean_alpha(fetch(a.job_id)))
    im.save(os.path.join(out, a.name + '.png'), optimize=True)
    reg = os.path.join(ASSETS, 'biomes', a.biome, 'props.json')
    d = json.load(open(reg)) if os.path.exists(reg) else {}
    d[a.name] = {'kind': a.kind, 'w': im.width, 'h': im.height, 'glow': bool(a.glow)}
    json.dump(d, open(reg, 'w'), indent=0)
    print('prop', a.biome, a.name, im.size, a.kind)


def cmd_layer(a):
    out = os.path.join(ASSETS, 'biomes', a.biome); os.makedirs(out, exist_ok=True)
    im = fetch(a.job_id)
    if a.layer != 'bg_far':
        im = clean_alpha(im, 128)
    # make the strip wrap: cross-fade the last 48 px into the first 48 px
    w, h = im.size; ov = min(48, w // 8)
    if a.layer == 'bg_far':
        left = im.crop((0, 0, ov, h)); core = im.crop((0, 0, w - ov, h)).copy(); tail = im.crop((w - ov, 0, w, h))
        mask = Image.new('L', (ov, h)); mp = mask.load()
        for x in range(ov):
            for y in range(h):
                mp[x, y] = int(255 * x / (ov - 1))
        blend = Image.composite(left, tail, mask); core.paste(blend, (0, 0)); im = core
    im.save(os.path.join(out, a.layer + '.png'), optimize=True)
    print('layer', a.biome, a.layer, im.size)


def cmd_object(a):
    out = os.path.join(ASSETS, 'objects'); os.makedirs(out, exist_ok=True)
    if a.frames:
        frames = [clean_alpha(f) for f in fetch_frames(a.frames)][1:]
        box = union_bbox(frames); w, h = box[2] - box[0], box[3] - box[1]
        sheet = Image.new('RGBA', (w * len(frames), h), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            sheet.paste(f.crop(box), (i * w, 0))
        sheet.save(os.path.join(out, a.name + '.png'), optimize=True); meta = {'w': w, 'h': h, 'n': len(frames)}
    else:
        im = trim(clean_alpha(fetch(a.job_id))); im.save(os.path.join(out, a.name + '.png'), optimize=True); meta = {'w': im.width, 'h': im.height, 'n': 1}
    reg = os.path.join(out, 'objects.json'); d = json.load(open(reg)) if os.path.exists(reg) else {}
    d[a.name] = meta; json.dump(d, open(reg, 'w'), indent=0)
    print('object', a.name, meta)


def cmd_sheet(a):
    paths = []
    for p in a.paths:
        if os.path.isdir(p):
            paths += [os.path.join(p, f) for f in sorted(os.listdir(p)) if f.endswith('.png')]
        else:
            paths.append(p)
    ims = [Image.open(p).convert('RGBA') for p in paths]; s = a.scale
    W = min(1600, max(i.width * s for i in ims)); H = sum(min(i.height * s, 2000) + 6 for i in ims)
    sheet = Image.new('RGBA', (W, H), tuple(a.bg)); y = 0
    for i in ims:
        r = i.resize((i.width * s, i.height * s), Image.NEAREST).crop((0, 0, min(W, i.width * s), min(i.height * s, 2000)))
        sheet.alpha_composite(r, (0, y)); y += r.height + 6
    sheet.save(a.out); print('sheet', a.out, sheet.size)


def main():
    p = argparse.ArgumentParser(); sub = p.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('fetch'); s.add_argument('job_id'); s.add_argument('out'); s.add_argument('--index', type=int)
    s = sub.add_parser('frames'); s.add_argument('job_id'); s.add_argument('out_dir')
    s = sub.add_parser('enemy'); s.add_argument('slug'); s.add_argument('--base', required=True); s.add_argument('--anim', action='append', default=[]); s.add_argument('--facing', default='left'); s.add_argument('--trim-first', action='store_true')
    s = sub.add_parser('tileset'); s.add_argument('tileset_id'); s.add_argument('biome'); s.add_argument('--name')
    s = sub.add_parser('prop'); s.add_argument('job_id'); s.add_argument('biome'); s.add_argument('name'); s.add_argument('--kind', required=True); s.add_argument('--glow', action='store_true')
    s = sub.add_parser('layer'); s.add_argument('job_id'); s.add_argument('biome'); s.add_argument('layer')
    s = sub.add_parser('object'); s.add_argument('job_id'); s.add_argument('name'); s.add_argument('--frames')
    s = sub.add_parser('sheet'); s.add_argument('paths', nargs='+'); s.add_argument('--out', required=True); s.add_argument('--scale', type=int, default=4); s.add_argument('--bg', type=int, nargs=4, default=[52, 44, 60, 255])
    a = p.parse_args()
    if a.cmd == 'fetch':
        im = fetch(a.job_id, a.index); os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True); im.save(a.out); print('saved', a.out, im.size)
    elif a.cmd == 'frames':
        os.makedirs(a.out_dir, exist_ok=True)
        for i, f in enumerate(fetch_frames(a.job_id)):
            f.save(os.path.join(a.out_dir, f'frame_{i:03d}.png'))
    else:
        globals()['cmd_' + a.cmd](a)


if __name__ == '__main__':
    main()
