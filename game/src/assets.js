// Asset loading. Everything is manifest-driven with fallbacks, so a biome or enemy whose art is
// not generated yet borrows the nearest available set instead of breaking the room.
import { THREE } from './gfx.js';
import { makeBiomeArt } from './biomeart.js';
import { PAINTED } from './config.js';

const slug = s => s.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export class Assets {
  constructor(gfx) { this.gfx = gfx; this.tex = new Map(); this.pending = new Map(); this.manifest = { biomes: {}, enemies: {}, objects: {} }; }
  async init() {
    this.manifest = await (await fetch('assets/manifest.json?' + Date.now())).json();
    const sm = await fetch(PAINTED ? 'assets/painted/seeker/seeker.json' : 'assets/seeker/seeker.json');
    if (!sm.ok) throw new Error('The player sprites are not built yet. The Seeker art is a licensed pack and is not stored in this repository.\nRun:  python3 tools/pack_seeker.py /path/to/Seeker_PRO Dream\nthen reload this page.');
    this.seekerMeta = await sm.json();
    if (PAINTED) {   // painted Bone Seeker: trimmed frames on atlas pages, each with its own pivot
      this.painted = await (await fetch('assets/painted/manifest.json')).json();
      this.seekerPages = await Promise.all(this.seekerMeta.pages.map(f => this.load('assets/painted/seeker/' + f)));
      for (const t of this.seekerPages) if (t) t.k = this.seekerMeta.k; this.seeker = this.seekerPages[0];
    } else this.seeker = await this.load('assets/seeker/seeker.png');
    this.world = await (await fetch('data/world.json')).json();
    try { const rb = await fetch('data/rooms.json'); if (rb.ok) this.roomBundle = await rb.json(); } catch (e) { }
    this.font = await this._loadFont('assets/fonts/ReachSerif.png', 12);
    this._procedural();
    const objs = Object.keys(this.manifest.objects).map(k => this.load(`assets/objects/${k}.png`));
    await Promise.all(objs);
  }
  load(url) {
    if (this.tex.has(url)) return Promise.resolve(this.tex.get(url));
    if (!this.pending.has(url)) this.pending.set(url, this.gfx.loadTexture(url).then(t => { this.tex.set(url, t); return t; }).catch(() => { this.tex.set(url, null); return null; }));
    return this.pending.get(url);
  }
  get(url) { return this.tex.get(url) || null; }
  // seeker frame: {tex, f:{x,y,w,h}, feet:[x,y]}
  seekerFrame(anim, i) { const a = this.anim(anim); if (!a) return null; const fr = a.frames[Math.max(0, Math.min(i, a.frames.length - 1))];
    if (PAINTED) return fr ? { x: fr.x, y: fr.y, w: fr.w, h: fr.h, ox: fr.ox, oy: fr.oy, tex: this.seekerPages[fr.p] } : null;
    return { x: fr[0], y: fr[1], w: a.w, h: a.h }; }
  anim(name) { const A = this.seekerMeta.anims; return A[name] || (PAINTED ? A[PAINTED_ALIAS[name]] : undefined); }

  biomeName(b) { return this.manifest.biomes[b] && this.manifest.biomes[b].tileset ? b : 'cavern'; }
  // a painted pack: same fields as a pixel pack (tileset, layers, props, art); every texture carries its density k
  async loadPaintedBiome(b) {
    const M = this.painted.biomes, name = M[b] ? b : 'cavern', m = M[name], base = `assets/painted/biomes/${m.dir || name}/`;
    const kd = (t, k) => { if (t) t.k = k; return t; };
    const out = { name, requested: b, painted: true, tileset: m.tileset, tiles: kd(await this.load(base + 'tileset.webp'), m.tileset.k), layers: {}, props: [] };
    for (const l of ['bg_far', 'bg_mid', 'bg_near', 'fg', 'close']) out.layers[l] = m.layers[l] ? kd(await this.load(base + l + '.webp'), m.layers[l].k) : null;
    for (const k in m.props) { const t = await this.load(base + 'props/' + k + '.webp'); if (t) out.props.push({ name: k, ...m.props[k], tex: kd(t, m.props[k].k) }); }
    const art = await (await fetch(base + 'art.json')).json(); const strata = await this.load(base + 'strata.webp'), dress = await this.load(base + 'dress.webp');
    out.art = { ...art, strata: kd(strata, strata.image.width / 128), dress: kd(dress, dress.image.width / 128), kind: m.pack };
    this.biomeCache.set(b, out); return out;
  }
  async loadBiome(b) {
    this.biomeCache = this.biomeCache || new Map(); if (this.biomeCache.has(b)) return this.biomeCache.get(b);
    if (PAINTED) return this.loadPaintedBiome(b);
    const name = this.biomeName(b), m = this.manifest.biomes[name], base = `assets/biomes/${name}/`;
    const fb = this.manifest.biomes.cavern, fbase = 'assets/biomes/cavern/';
    const out = { name, requested: b, tileset: m.tileset, tiles: await this.load(base + 'tileset.png'), layers: {}, props: [] };
    for (const l of ['bg_far', 'bg_mid', 'bg_near', 'fg']) out.layers[l] = m.layers[l] ? await this.load(base + l + '.png') : (fb.layers[l] ? await this.load(fbase + l + '.png') : null);
    const props = Object.keys(m.props).length ? [m.props, base] : [fb.props, fbase];
    for (const k in props[0]) { const t = await this.load(props[1] + 'props/' + k + '.png'); if (t) out.props.push({ name: k, ...props[0][k], tex: t }); }
    out.art = makeBiomeArt(this.gfx, out, b.length * 31 + b.charCodeAt(0)); this.biomeCache.set(b, out);
    return out;
  }
  enemySlug(name) { return slug(name); }
  async loadEnemy(name) {
    const s = slug(name); let meta = this.manifest.enemies[s], key = s;
    if (!meta) { key = Object.keys(this.manifest.enemies)[0]; meta = this.manifest.enemies[key]; if (!meta) return null; }
    const tex = await this.load(`assets/enemies/${key}/sheet.png`);
    return tex ? { meta, tex, slug: key, fallback: key !== s } : null;
  }
  object(name) { const m = this.manifest.objects[name]; const t = this.get(`assets/objects/${name}.png`); return m && t ? { tex: t, ...m } : null; }

  // bitmap font from the generated atlas: measure each glyph so text is proportionally spaced
  async _loadFont(url, cell) {
    const tex = await this.load(url); if (!tex) return null; const img = tex.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const order = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,!?:;'\"-+()0123456789/%*=_$", glyphs = {};
    for (let i = 0; i < order.length; i++) { const cx = (i % 8) * cell, cy = Math.floor(i / 8) * cell, d = g.getImageData(cx, cy, cell, cell).data; let x0 = cell, x1 = -1; for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) if (d[(y * cell + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; } if (x1 < 0) { x0 = 0; x1 = 3; } glyphs[order[i]] = { x: cx + x0, y: cy, w: x1 - x0 + 1 }; }
    return { tex, cell, glyphs };
  }
  // small procedural textures: soft glow, particle dots, ring, light shaft
  _procedural() {
    const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return this.gfx.canvasTexture(c); };
    // glow: stepped rings with dithered boundaries (no smooth gradients on a pixel grid)
    const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    this.glow = mk(64, 64, (g, w) => { const lv = [[0.16, 1], [0.34, 0.5], [0.56, 0.26], [0.8, 0.11], [1.0, 0.04]]; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - w / 2 + 0.5, y - w / 2 + 0.5) / (w / 2) + (B4[(x >> 1) % 4 + ((y >> 1) % 4) * 4] / 16 - 0.5) * 0.11; let a = 0; for (const [r, v] of lv) if (d <= r) { a = v; break; } if (a > 0) { g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(x, y, 1, 1); } } });
    this.dot = mk(8, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(3, 3, 2, 2); g.fillRect(2, 3, 4, 2); g.fillRect(3, 2, 2, 4); });
    this.px = this.gfx.white;
    this.spark = mk(16, 4, (g) => { const r = g.createLinearGradient(0, 0, 16, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = r; g.fillRect(0, 1, 16, 2); });
    this.ring = mk(64, 64, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.stroke(); });
    this.shaft = mk(64, 128, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(20, 0); g.lineTo(44, 0); g.lineTo(64, h); g.lineTo(0, h); g.fill(); });
    this.slashTex = mk(64, 64, (g) => { g.strokeStyle = '#fff'; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { g.globalAlpha = 0.25 + i * 0.18; g.lineWidth = 9 - i * 2; g.beginPath(); g.arc(8, 32, 44, -0.75, 0.75); g.stroke(); } });
  }
}
// animations the painted pack does not have separately (the cast variants share one painted cast)
const PAINTED_ALIAS = { CastBasic: 'Cast', CastRapid_Start: 'Cast', CastRapid_Loop: 'Cast', CastRapid_End: 'Cast', CastBig_Start: 'Cast', CastBig_Loop: 'Cast', CastBig_End: 'Cast' };
export { slug };
