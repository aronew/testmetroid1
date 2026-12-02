// Asset loading. Everything is manifest-driven with fallbacks, so a biome or enemy whose art is
// not generated yet borrows the nearest available set instead of breaking the room.
import { THREE } from './gfx.js';
import { makeBiomeArt } from './biomeart.js';

const slug = s => s.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export class Assets {
  constructor(gfx) { this.gfx = gfx; this.tex = new Map(); this.pending = new Map(); this.manifest = { biomes: {}, enemies: {}, objects: {} }; }
  async init() {
    this.manifest = await (await fetch('assets/manifest.json?' + Date.now())).json();
    this.seekerMeta = await (await fetch('assets/seeker/seeker.json')).json();
    this.seeker = await this.load('assets/seeker/seeker.png');
    this.world = await (await fetch('data/world.json')).json();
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
  seekerFrame(anim, i) { const a = this.seekerMeta.anims[anim]; const fr = a.frames[Math.min(i, a.frames.length - 1)]; return { x: fr[0], y: fr[1], w: a.w, h: a.h }; }
  anim(name) { return this.seekerMeta.anims[name]; }

  biomeName(b) { return this.manifest.biomes[b] && this.manifest.biomes[b].tileset ? b : 'cavern'; }
  async loadBiome(b) {
    this.biomeCache = this.biomeCache || new Map(); if (this.biomeCache.has(b)) return this.biomeCache.get(b);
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

  // small procedural textures: soft glow, particle dots, ring, light shaft
  _procedural() {
    const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return this.gfx.canvasTexture(c); };
    this.glow = mk(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    this.dot = mk(8, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(3, 3, 2, 2); g.fillRect(2, 3, 4, 2); g.fillRect(3, 2, 2, 4); });
    this.px = this.gfx.white;
    this.spark = mk(16, 4, (g) => { const r = g.createLinearGradient(0, 0, 16, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = r; g.fillRect(0, 1, 16, 2); });
    this.ring = mk(64, 64, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.stroke(); });
    this.shaft = mk(64, 128, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(20, 0); g.lineTo(44, 0); g.lineTo(64, h); g.lineTo(0, h); g.fill(); });
    this.slashTex = mk(64, 64, (g) => { g.strokeStyle = '#fff'; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { g.globalAlpha = 0.25 + i * 0.18; g.lineWidth = 9 - i * 2; g.beginPath(); g.arc(8, 32, 44, -0.75, 0.75); g.stroke(); } });
  }
}
export { slug };
