// One room: collision grid from the kit's terrain rows, surface flags, hazards, camera boxes, and the
// static art built over the collision (corner-wang tiles, a recessed back wall, props, parallax layers).
import { TILE, VIEW_W, VIEW_H, BIOME_TINT, DEPTH, depthF, depthTint } from './config.js';
import { THREE } from './gfx.js';

export const AIR = 0, SOLID = 1, SPIKE = 2, SEAL = 3, BREAK = 4, LGATE = 5;

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const linkKey = (kind, a, b) => `${kind}:${[a, b].sort().join('|')}`;

export class Room {
  constructor(data, game) {
    this.data = data; this.game = game; this.id = data.id; this.w = data.w; this.h = data.h; this.zone = data.zone;
    const W = this.w, H = this.h; this.cells = new Uint8Array(W * H); this.owner = new Array(W * H);
    for (let r = 0; r < H; r++) {
      const row = data.rows[r], y = H - 1 - r;
      for (let x = 0; x < W; x++) { const c = row[x]; this.cells[y * W + x] = c === '#' ? SOLID : c === 'x' ? SPIKE : c === 'S' ? SEAL : c === 'b' ? BREAK : c === '|' ? LGATE : AIR; }
    }
    this.gates = data.gates; this.gateById = Object.fromEntries(data.gates.map(g => [g.id, g]));
    this.noSlide = new Set(); for (const [x, y0, y1, s] of data.surfaces.noSlide || []) for (let y = y0; y <= y1; y++) this.noSlide.add(x + ',' + y + ',' + s);
    this.noClamber = (data.objects || []).filter(o => o.k === 'noclamber').map(o => o.b);
    this.cams = data.objects.filter(o => o.k === 'cam');
    this.hazards = data.hazards || [];
    this._assignOwners(); this._applyFlags();
    this.look = data.look; this.dark = !!data.dark;
    this.lights = []; this.props = []; this.motes = [];
  }
  idx(x, y) { return y * this.w + x; }
  cell(x, y) { x = x < 0 ? 0 : x >= this.w ? this.w - 1 : x; y = y < 0 ? 0 : y >= this.h ? this.h - 1 : y; return this.cells[y * this.w + x]; }
  solid(x, y) { const c = this.cell(x, y); return c === SOLID || c === SEAL || c === BREAK || c === LGATE; }
  rock(x, y) { return this.cell(x, y) === SOLID; }
  hazardAt(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.cells[y * this.w + x] === SPIKE; }
  canCling(cx, cy, side) { return this.cell(cx, cy) === SOLID && !this.noSlide.has(cx + ',' + cy + ',' + side); }

  // seals, lever gates and breakable walls: every special cell belongs to a gate / object and a save flag
  _assignOwners() {
    const d = this.data, W = this.w, H = this.h; this.groups = new Map();
    const nearestGate = (x, y, pred) => { let best = null, bd = 1e9; for (const g of d.gates) { if (!pred(g)) continue; const dd = Math.abs(g.x - x) + Math.abs(g.y - y); if (dd < bd) { bd = dd; best = g; } } return best; };
    const brks = d.objects.filter(o => o.k === 'brk');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = this.cells[y * W + x]; let key = null, info = null;
      if (c === SEAL) { const g = nearestGate(x, y, g => g.lock && g.lock.length); if (g) { key = 'seal:' + this.id + ':' + g.id; info = { kind: 'seal', gate: g, need: g.lock }; } }
      else if (c === LGATE) { const g = nearestGate(x, y, g => g.object && g.object.kind === 'lever'); if (g) { key = linkKey('lever', this.id, g.to); info = { kind: 'lever', gate: g }; } }
      else if (c === BREAK) {
        let b = null, bd = 1e9; for (const o of brks) { const dd = Math.abs(o.x - x) + Math.abs(o.y - y); if (dd < bd) { bd = dd; b = o; } }
        if (b) { const g = b.gate ? this.gateById[b.gate] : null; key = g ? linkKey('brk', this.id, g.to) : `brk:${this.id}:${b.x},${b.y}`; info = { kind: 'brk', hits: b.hits, obj: b }; }
      }
      if (!key) { if (c >= SEAL) this.cells[y * W + x] = AIR; continue; }
      let grp = this.groups.get(key); if (!grp) { grp = { key, ...info, cells: [], hp: info.hits || 0, open: false, t: 0 }; this.groups.set(key, grp); }
      grp.cells.push([x, y]); this.owner[y * W + x] = grp;
    }
    for (const g of this.groups.values()) { let sx = 0, sy = 0; for (const [x, y] of g.cells) { sx += x; sy += y; } g.cx = sx / g.cells.length + 0.5; g.cy = sy / g.cells.length + 0.5; }
  }
  _applyFlags() { const f = this.game.save.flags; for (const g of this.groups.values()) if (f[g.key]) this.openGroup(g, true); }
  openGroup(g, silent) {
    if (g.open) return; g.open = true; g.t = silent ? 99 : 0;
    for (const [x, y] of g.cells) this.cells[y * this.w + x] = AIR;
    this.game.save.flags[g.key] = 1; if (this.gridBytes) { this._fillGrid(); this.game.gfx.updateGrid(); }
  }
  groupAt(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.owner[y * this.w + x] : null; }
  leverKeyFor(gateId) { const g = this.gateById[gateId]; return g ? linkKey('lever', this.id, g.to) : null; }

  cameraClamp(px, py) {
    // returns [xmin, ymin, xmax, ymax] for the camera centre (tiles) from the lock box the player is in
    const hw = VIEW_W / TILE / 2, hh = VIEW_H / TILE / 2;
    const mg = 3; let lim = [hw, hh - mg, Math.max(hw, this.w - hw), Math.max(hh - mg, this.h - hh + mg)];
    if (this.w < hw * 2) lim[0] = lim[2] = this.w / 2; if (this.h + mg * 2 < hh * 2) lim[1] = lim[3] = this.h / 2;
    let best = null, bestA = 1e9;
    for (const c of this.cams) { const [x0, y0, x1, y1] = c.b; if (px >= x0 && px <= x1 + 1 && py >= y0 - 1 && py <= y1 + 1) { const a = (x1 - x0) * (y1 - y0); if (a < bestA) { bestA = a; best = c; } } }
    if (best) {
      // the kit's boxes clamp the centre of a 30.6 x 17.2 tile screen; convert to this game's view size
      const KX = 15.3 - hw, KY = 8.6 - hh; let [a, b, c2, d] = best.cam;
      if (a !== null) a -= KX; if (c2 !== null) c2 += KX; if (b !== null) b -= KY + 2.6; if (d !== null) d += KY;
      if (a !== null) lim[0] = Math.max(lim[0], Math.min(a, lim[2])); if (c2 !== null) lim[2] = Math.min(lim[2], Math.max(c2, lim[0]));
      if (b !== null) lim[1] = Math.max(lim[1], Math.min(b, lim[3])); if (d !== null) lim[3] = Math.min(lim[3], Math.max(d, lim[1]));
    }
    return lim;
  }
  _fillGrid() { const g = this.gridBytes; for (let i = 0; i < g.length; i++) { const c = this.cells[i]; g[i] = c === SOLID || c === BREAK || c === SEAL ? 255 : c === LGATE ? 140 : 0; } }

  // ------------------------------------------------------------------ static art
  async build() {
    const game = this.game, gfx = game.gfx, A = game.assets, L = gfx.layers, W = this.w, H = this.h, d = this.data;
    const biome = this.biome = await A.loadBiome(d.biome); const tint = BIOME_TINT[d.biome] || BIOME_TINT.cavern; this.tint = tint;
    const R = rng(hashStr(this.id)); this.rand = R;
    this.gridBytes = new Uint8Array(W * H); this._fillGrid(); gfx.setGrid(this.gridBytes, W, H);
    for (const k of ['bg0', 'bg1', 'bg2', 'back', 'tiles', 'front', 'fg']) L[k].clearStatics();
    for (const l of gfx.depth) l.clearStatics();

    // chamfer distance fields: rock -> nearest open cell, and open -> nearest rock (round contours, not diamonds)
    const chamfer = zero => { const d = new Float32Array(W * H).fill(99); for (let i = 0; i < W * H; i++) if (zero(i % W, (i / W) | 0)) d[i] = 0;
      const rel = (i, x, y, dx, dy, c) => { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) return; const v = d[ny * W + nx] + c; if (v < d[i]) d[i] = v; };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; rel(i, x, y, -1, 0, 1); rel(i, x, y, 0, -1, 1); rel(i, x, y, -1, -1, 1.41); rel(i, x, y, 1, -1, 1.41); }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; rel(i, x, y, 1, 0, 1); rel(i, x, y, 0, 1, 1); rel(i, x, y, 1, 1, 1.41); rel(i, x, y, -1, 1, 1.41); }
      return d; };
    const dist = chamfer((x, y) => !this.rock(x, y)); this.rockDist = dist;
    const dAt = (x, y) => dist[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)];
    const SHADE = [1, 1, 0.86, 0.74, 0.64, 0.58, 0.54, 0.5];
    const ramp = (T, v) => { const f = Math.min(6.999, Math.max(0, v)), i = Math.floor(f); return T[i] + (T[i + 1] - T[i]) * (f - i); };
    const shade = (x, y) => ramp(SHADE, dAt(x, y));

    // back wall: rock that sits a little behind the playfield, hugging the carved space
    const bw = new Uint8Array(W * H); const n2 = (x, y) => { const s = Math.sin(x * 0.37 + y * 0.21 + (hashStr(this.id) % 97)) + Math.sin(x * 0.11 - y * 0.29 + 1.7) + Math.sin(x * 0.05 + y * 0.07 + 4.1); return s / 3; };
    const adist = chamfer((x, y) => this.rock(x, y));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = adist[y * W + x]; bw[y * W + x] = a === 0 || a <= 0.3 + (n2(x, y) + 0.25) * 2.6 ? 1 : 0; }
    this.backWall = bw; this.airDist = adist;
    const bwAt = (x, y) => bw[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)];

    const ts = biome.tileset, T = ts.tile, tex = biome.tiles;
    const MG = this.margin = 4;
    const drawWang = (st, at, color, vcolFn, skipRock) => {
      for (let j = -MG; j <= H + MG; j++) for (let i = 0; i <= W; i++) {
        const nw = at(i - 1, j), ne = at(i, j), sw = at(i - 1, j - 1), se = at(i, j - 1);
        const m = (nw ? 1 : 0) | (ne ? 2 : 0) | (sw ? 4 : 0) | (se ? 8 : 0); if (!m) continue;
        if (skipRock && this.rock(i - 1, j) && this.rock(i, j) && this.rock(i - 1, j - 1) && this.rock(i, j - 1)) continue;
        const v = ts.masks[m]; if (!v) continue; const [tx, ty] = ts.parity ? v[(i & 1) + 2 * (((j % 2) + 2) % 2)] : v[(i * 7 + j * 13) % v.length];   // painted: art continues across tiles by parity
        const o = { color }; if (vcolFn) o.vcol = vcolFn(i, j);
        st.quad(tex, tx * T, ty * T, T, T, (i - 0.5) * TILE, (j - 0.5) * TILE, TILE, TILE, o);
      }
    };
    const back = L.back.makeStatic();
    // soft contact shadow where open space meets rock, drawn as dithered bands over the parallax layers
    const ao = (x, y) => { const cx = x < 0 ? 0 : x >= W ? W - 1 : x, cy = y < 0 ? 0 : y >= H ? H - 1 : y; return Math.max(0, 0.6 - adist[cy * W + cx] * 0.21); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (this.rock(x, y)) continue; const a = [ao4(x, y), ao4(x + 1, y), ao4(x + 1, y + 1), ao4(x, y + 1)]; if (a[0] + a[1] + a[2] + a[3] <= 0.01) continue; back.quad(gfx.white, 0, 0, 1, 1, x * TILE, y * TILE, TILE, TILE, { color: [0.03, 0.035, 0.07], valpha: a, flash: biome.painted ? 0 : -2 }); }
    function ao4(i, j) { return (ao(i - 1, j - 1) + ao(i, j - 1) + ao(i, j) + ao(i - 1, j)) / 4; }
    // painted packs: the recessed back wall is the pack's close-wall painting, drawn in the same band around the open space,
    // in 8 px quads whose corner alpha comes from a blurred band (so its edge is soft, never stepped)
    if (biome.painted && biome.layers.close) {
      const cw = biome.layers.close, iw = cw.image.width / (cw.k || 1), ih = cw.image.height / (cw.k || 1);
      const band = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) band[y * W + x] = bwAt(x, y) ? Math.max(0, Math.min(1, 1.15 - adist[y * W + x] * 0.2)) : 0;
      const R2 = 2, sm = new Float32Array(W * H);   // box blur, radius 2 tiles
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; s += band[yy * W + xx]; n++; } sm[y * W + x] = s / n; }
      const fAt = (wx, wy) => { const fx = wx / TILE - 0.5, fy = wy / TILE - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;   // bilinear from tile centres
        const g = (x, y) => sm[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)];
        return Math.min(0.92, (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty); };
      const Q = 8, top = H * TILE;
      for (let wy = 0; wy < H * TILE; wy += Q) for (let wx = 0; wx < W * TILE; wx += Q) {
        const a = [fAt(wx, wy), fAt(wx + Q, wy), fAt(wx + Q, wy + Q), fAt(wx, wy + Q)]; if (a[0] + a[1] + a[2] + a[3] < 0.02) continue;
        const u = wx % iw, d = ((top - wy - Q) % (2 * ih) + 2 * ih) % (2 * ih), mir = d >= ih, v = mir ? 2 * ih - d - Q : d;   // mirrored every repeat vertically
        back.quad(cw, u, v, Q, Q, wx, wy, Q, Q, { valpha: a, color: [0.62, 0.62, 0.7], flipY: mir });
      }
    }
    if (!biome.painted) drawWang(back, bwAt, [0.3, 0.35, 0.52], (i, j) => { const f = (x, y) => { const a = adist[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)]; return 1 - Math.min(0.45, a * 0.07); }; return [f(i - 1, j - 1), f(i, j - 1), f(i, j), f(i - 1, j)]; }, true);
    const tiles = L.tiles.makeStatic();
    const RG = biome.art.gain;   // rock gain: the tilesets are painted dark, lift them so interiors keep readable texture
    // low-frequency brightness drift so long surfaces and walls never read as one uniform stripe
    const hs = hashStr(this.id) % 1000; const drift = (x, y) => 0.86 + 0.14 * (Math.sin(x * 0.23 + hs) * 0.6 + Math.sin(x * 0.071 - y * 0.13 + hs * 0.3) * 0.4 + Math.sin(y * 0.19 + x * 0.05) * 0.3);
    const sv = (x, y) => shade(x, y) * drift(x, y);
    drawWang(tiles, (x, y) => this.rock(x, y), [RG, RG, RG * 1.04], (i, j) => [sv(i - 1, j - 1), sv(i, j - 1), sv(i, j), sv(i - 1, j)]);
    // deep rock: a large wrapping strata texture fades in over the repeating interior tile, darker with depth
    const art = biome.art, SA = [0, 0.45, 0.85, 1, 1, 1, 1, 1], SB = [1, 1, 1, 0.98, 0.92, 0.86, 0.8, 0.76];
    const sa = (x, y) => ramp(SA, dAt(x, y)), sb = (x, y) => ramp(SB, dAt(x, y));
    const s4 = (f, i, j) => Math.min(f(i - 1, j - 1), f(i, j - 1), f(i, j), f(i - 1, j));
    for (let y = -MG; y < H + MG; y++) for (let x = 0; x < W; x++) {
      if (dAt(x, y) < 0.5) continue; const a = [s4(sa, x, y), s4(sa, x + 1, y), s4(sa, x + 1, y + 1), s4(sa, x, y + 1)]; if (a[0] + a[1] + a[2] + a[3] <= 0) continue;
      const u = (x * TILE) % 128, v = (((H - 1 - y) * TILE) % 128 + 128) % 128;
      tiles.quad(art.strata, u, v, TILE, TILE, x * TILE, y * TILE, TILE, TILE, { valpha: a, color: [RG * 0.84, RG * 0.84, RG * 0.88], vcol: [s4(sb, x, y), s4(sb, x + 1, y), s4(sb, x + 1, y + 1), s4(sb, x, y + 1)], flash: -3 });
    }
    // rim light on walls and undersides so the collidable silhouette always separates from the backdrop
    const rim = art.rim;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!this.rock(x, y)) continue;
      if (this.cell(x - 1, y) === AIR && x > 0) tiles.quad(gfx.white, 0, 0, 1, 1, x * TILE, y * TILE, 1, TILE, { color: rim, alpha: 0.2 });
      if (this.cell(x + 1, y) === AIR && x < W - 1) tiles.quad(gfx.white, 0, 0, 1, 1, x * TILE + TILE - 1, y * TILE, 1, TILE, { color: rim, alpha: 0.14 });
      if (this.cell(x, y - 1) === AIR && y > 0) tiles.quad(gfx.white, 0, 0, 1, 1, x * TILE, y * TILE, TILE, 1, { color: rim, alpha: 0.1 });
    }

    // ---- silhouette breakers: lumpy fringes under ledges and on walls, fillets in concave corners
    const D = art.dress; this.glowDots = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (this.cells[y * W + x] !== AIR) continue; const up = this.rock(x, y + 1), dn = this.rock(x, y - 1), lf = this.rock(x - 1, y), rt = this.rock(x + 1, y);
      if (up && R() < 0.86) tiles.quad(D, Math.floor(R() * 8) * 16, 40, 16, 8, x * TILE, (y + 1) * TILE - 8, 16, 8, { flipX: R() < 0.5 });
      if (lf && R() < 0.55) tiles.quad(D, Math.floor(R() * 8) * 16, 48, 8, 16, x * TILE, y * TILE, 8, 16, {});
      if (rt && R() < 0.55) tiles.quad(D, Math.floor(R() * 8) * 16, 48, 8, 16, x * TILE + 8, y * TILE, 8, 16, { flipX: true });
      if (dn && lf && this.cell(x + 1, y) === AIR) tiles.quad(D, Math.floor(R() * 8) * 16, 64, 16, 16, x * TILE, y * TILE, 16, 16, {});
      if (dn && rt && this.cell(x - 1, y) === AIR) tiles.quad(D, Math.floor(R() * 8) * 16, 64, 16, 16, x * TILE, y * TILE, 16, 16, { flipX: true });
      if (up && lf && this.cell(x + 1, y) === AIR && R() < 0.8) tiles.quad(D, Math.floor(R() * 8) * 16, 64, 16, 16, x * TILE, y * TILE, 16, 16, { flipY: true, color: [0.7, 0.7, 0.76] });
      if (up && rt && this.cell(x - 1, y) === AIR && R() < 0.8) tiles.quad(D, Math.floor(R() * 8) * 16, 64, 16, 16, x * TILE, y * TILE, 16, 16, { flipX: true, flipY: true, color: [0.7, 0.7, 0.76] });
      if (dn && R() < 0.2 && this.cell(x, y + 1) === AIR) tiles.quad(D, Math.floor(R() * 8) * 16, 80, 16, 12, x * TILE + Math.round((R() - 0.5) * 8), y * TILE - 3, 16, 12, { flipX: R() < 0.5 });
      if (dn && !this.rock(x + 1, y - 1) && this.cell(x + 1, y) === AIR && R() < 0.7) tiles.quad(D, Math.floor(R() * 8) * 16, 80, 16, 12, x * TILE + 6, y * TILE - 6, 16, 12, {});
      if (dn && !this.rock(x - 1, y - 1) && this.cell(x - 1, y) === AIR && R() < 0.7) tiles.quad(D, Math.floor(R() * 8) * 16, 80, 16, 12, x * TILE - 6, y * TILE - 6, 16, 12, { flipX: true });
      // tiny emissive growths on rock faces
      if (art.glowDots && (up || lf || rt) && R() < 0.035) this.glowDots.push({ x: x + (lf ? 0.12 : rt ? 0.88 : R()), y: y + (up ? 0.85 : R()), p: R() * 6.28, c: R() < 0.7 ? 1 : 0 });
    }
    // ---- props along the rock edges (deterministic per room)
    const floors = [], ceils = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (this.cells[y * W + x] !== AIR) continue;
      if (this.rock(x, y - 1) && this.cell(x, y + 1) === AIR && this.cell(x, y + 2) === AIR) floors.push([x, y]);
      if (this.rock(x, y + 1) && this.cell(x, y - 1) === AIR && this.cell(x, y - 2) === AIR) ceils.push([x, y]);
    }
    const byKind = k => biome.props.filter(p => p.kind === k);
    const fl = byKind('floor'), small = fl.filter(p => p.h <= 30), big = fl.filter(p => p.h > 30), ce = byKind('ceil'), li = byKind('light'), bgp = byKind('bg');
    const gateNear = (x, y) => d.gates.some(g => Math.abs(g.x - x) < 5 && Math.abs(g.y - y) < 6);
    const objNear = (x, y) => d.objects.some(o => o.x !== undefined && o.k !== 'enemy' && o.k !== 'rmark' && Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 4);
    const frontS = L.front.makeStatic(), backS = back;
    const jit = k => { const j = 0.94 + R() * 0.12; return [k[0] * j, k[1] * j * (0.98 + R() * 0.04), k[2] * j]; };
    let nPlay = 0;   // play-plane coverage (px²): the depth bands are sized from it
    const place = (st, p, x, y, o = {}) => { nPlay += p.w * p.h; const px = Math.round(x * TILE - p.w / 2), py = o.ceil ? Math.round(y * TILE - p.h) : Math.round(y * TILE);
      // contact shadow: a two-row dark band under anything standing on the floor
      if (!o.ceil && p.kind !== 'bg') { const sw = Math.max(6, Math.round(p.w * 0.8)); st.quad(gfx.white, 0, 0, 1, 1, Math.round(x * TILE - sw / 2), py, sw, 1, { color: [0.02, 0.02, 0.05], alpha: 0.55 }); st.quad(gfx.white, 0, 0, 1, 1, Math.round(x * TILE - sw / 2) + 2, py + 1, sw - 4, 1, { color: [0.02, 0.02, 0.05], alpha: 0.3 }); }
      st.quad(p.tex, 0, 0, p.w, p.h, px, py - (o.sink || 0), p.w, p.h, { color: o.color, flipX: o.flip, alpha: o.alpha }); };
    // never the same prop twice in a row, and keep a gap between neighbours
    const pickDiff = (list, st) => { if (!list.length) return null; let p = list[Math.floor(R() * list.length)]; if (p === st.last && list.length > 1) p = list[(list.indexOf(p) + 1 + Math.floor(R() * (list.length - 1))) % list.length]; st.last = p; return p; };
    const dressTex = art.dress; const stF = { last: null, x: -99 }, stC = { last: null, x: -99 }, stB = { x: -99 };
    let lastLight = -99;
    floors.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    for (const [x, y] of floors) {
      const r = R(); const flat = this.rock(x - 1, y - 1) && this.rock(x + 1, y - 1) && this.cell(x - 1, y) === AIR && this.cell(x + 1, y) === AIR;
      // procedural tufts on most ledge tops; a short one sometimes in front of the feet
      if (R() < 0.62) backS.quad(dressTex, Math.floor(R() * 8) * 16, 0, 16, 8, x * TILE, y * TILE - 1, 16, 8, { color: jit([0.95, 0.95, 0.95]), flipX: R() < 0.5 });
      if (R() < 0.16) frontS.quad(dressTex, Math.floor(R() * 8) * 16, 4, 16, 4, x * TILE, y * TILE - 1, 16, 4, { color: [0.62, 0.62, 0.68], flipX: R() < 0.5 });
      if (li.some(p => p.name.endsWith('_a') || !biome.painted) && flat && !gateNear(x, y) && !objNear(x, y) && r < 0.05 && Math.abs(x - lastLight) > 13) {
        const p = li.find(p => p.name.endsWith('_a')) || li[0]; lastLight = x; place(backS, p, x + 0.5, y, { sink: 1 }); stF.x = x;
        this.lights.push({ x: x + 0.5, y: y + p.h / TILE - 0.5, r: 8.5, c: tint.accent, i: 0.95, flicker: R() * 10, glow: 1 });
      } else if (big.length && flat && r < 0.1 && !objNear(x, y) && Math.abs(x - stB.x) > 7) { const p = pickDiff(big, stB); stB.x = x; stF.x = x; place(backS, p, x + 0.5, y, { sink: 2, color: jit([0.74, 0.76, 0.86]), flip: R() < 0.5 }); }
      else if (small.length && r < 0.3 && Math.abs(x - stF.x) >= 3) { const p = pickDiff(small, stF); stF.x = x; const front = p.h <= 14 && R() < 0.25; place(front ? frontS : backS, p, x + 0.5 + (R() - 0.5) * 0.6, y, { sink: 2, flip: R() < 0.5, color: front ? [0.55, 0.56, 0.64] : jit([0.8, 0.8, 0.86]) }); }
    }
    let lastC = -99;
    ceils.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    for (const [x, y] of ceils) {
      const r = R(); let room = 0; while (room < 8 && this.cell(x, y - room) === AIR) room++;
      if (R() < 0.5) backS.quad(dressTex, Math.floor(R() * 8) * 16, 8, 16, 16, x * TILE, (y + 1) * TILE - 16, 16, 16, { color: jit([0.9, 0.9, 0.9]), flipX: R() < 0.5 });
      if (li.length && room >= 6 && r < 0.035 && Math.abs(x - lastC) > 12 && !gateNear(x, y)) {
        const p = li.find(p => p.name.endsWith('_b')) || li[li.length - 1]; lastC = x; stC.x = x; place(backS, p, x + 0.5, y + 1, { ceil: true });
        this.lights.push({ x: x + 0.5, y: y + 1 - p.h / TILE + 0.4, r: 8, c: tint.accent, i: 0.9, flicker: R() * 10, glow: 1 });
      } else if (ce.length && r < 0.22 && Math.abs(x - stC.x) >= 4) { const p = pickDiff(ce, stC); if (p.h / TILE < room - 2.4) { stC.x = x; place(backS, p, x + 0.5 + (R() - 0.5) * 0.5, y + 1, { ceil: true, flip: R() < 0.5, color: jit([0.78, 0.79, 0.86]) }); } }
    }
    // flecks of growth on wall faces
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { if (this.cells[y * W + x] !== AIR) continue; if (this.rock(x - 1, y) && R() < 0.3) backS.quad(dressTex, Math.floor(R() * 8) * 16, 24, 8, 16, x * TILE, y * TILE, 8, 16, { color: jit([0.8, 0.8, 0.8]) }); if (this.rock(x + 1, y) && R() < 0.3) backS.quad(dressTex, Math.floor(R() * 8) * 16, 24, 8, 16, x * TILE + 8, y * TILE, 8, 16, { color: jit([0.8, 0.8, 0.8]), flipX: true }); }
    // large dim set-pieces on the back wall in the most open stretches
    let lastBg = -99; if (bgp.length) for (const [x, y] of floors) { let room = 0; while (room < 12 && this.cell(x, y + room) === AIR) room++; if (room >= 9 && R() < 0.03 && !gateNear(x, y) && Math.abs(x - lastBg) > 24) { lastBg = x; const p = bgp[Math.floor(R() * bgp.length)]; place(backS, p, x + 0.5, y, { sink: 4, color: [0.36, 0.38, 0.5], flip: R() < 0.5 }); } }
    back.finish(); tiles.finish(); frontS.finish();

    // ---- parallax
    const roomPxW = W * TILE, roomPxH = H * TILE;
    // painted: every layer sits at a depth z, scrolls (both axes) at f(z) and takes the depth brightness
    const PZ = !!(biome.painted && gfx.depth.length), tz = z => { const b = depthTint(z); return [b, b, b]; };
    const far = biome.layers.bg_far;
    if (far) {
      const st = L.bg0.makeStatic(), iw = far.image.width / (far.k || 1), ih = far.image.height / (far.k || 1); const p = PZ ? depthF(L.bg0.z) : 0.12;
      L.bg0.parallaxY = Math.min(p, (ih - VIEW_H - 4) / Math.max(1, roomPxH - VIEW_H)); L.bg0.parallax = p;
      const span = (roomPxW - VIEW_W) * p + VIEW_W + 8; let k = 0; for (let x = -4; x < span; x += iw) st.quad(far, 0, 0, iw, ih, x, -2, iw, ih, { flipX: (k++ & 1) === 1, color: PZ ? tz(L.bg0.z) : undefined }); st.finish();
    }
    // mid and near strips: one row per screen-height of travel, so two copies are never stacked in view.
    // The mid row is a flat fog-coloured silhouette, the near row keeps its texture but sits in shadow.
    const strip = (layer, t, p, yoff, o) => {
      if (!t) return; const st = L[layer].makeStatic(), iw = t.image.width / (t.k || 1), ih = t.image.height / (t.k || 1);
      if (PZ) { p = depthF(L[layer].z); o = { color: tz(L[layer].z) }; }
      const py = PZ ? p : p * 0.6; L[layer].parallax = p; L[layer].parallaxY = py;
      const span = (roomPxW - VIEW_W) * p + VIEW_W + 8, vspan = (roomPxH - VIEW_H) * py;
      const rows = Math.max(1, Math.round(vspan / 300) + 1), gap = rows > 1 ? Math.max(290, vspan / (rows - 1)) : 0;
      for (let ry = 0; ry < rows; ry++) { const y = yoff + ry * gap; const sh = (ry * 197 + (hashStr(this.id) % 211)) % iw; for (let x = -sh - 8; x < span; x += iw) st.quad(t, 0, 0, iw, ih, x, y, iw, ih, o); }
      st.finish();
    };
    const fg0 = tint.fog; const sil = [fg0[0] * 0.66 + 0.02, fg0[1] * 0.66 + 0.02, fg0[2] * 0.66 + 0.03];
    strip('bg1', biome.layers.bg_mid, 0.3, 14, { color: sil, flash: -5 });
    strip('bg2', biome.layers.bg_near, 0.55, -34, { color: [0.3, 0.32, 0.42], flash: -4 });
    // foreground: the bottom strip, plus sparse flat silhouettes of large props that slide past in front of the play plane
    const fgT = biome.layers.fg || biome.layers.bg_near; const FP = PZ ? depthF(L.fg.z) : 1.35, fgCol = [fg0[0] * 0.22 + 0.01, fg0[1] * 0.22 + 0.01, fg0[2] * 0.26 + 0.02];
    { const st = L.fg.makeStatic(); L.fg.parallax = FP; L.fg.parallaxY = FP;
      if (fgT) { const iw = fgT.image.width / (fgT.k || 1), ih = fgT.image.height / (fgT.k || 1); const span = (roomPxW - VIEW_W) * FP + VIEW_W + 16; for (let x = -40; x < span; x += iw) st.quad(fgT, 0, 0, iw, ih, x, -Math.round(ih * 0.62), iw, ih, { flash: -1, color: PZ ? [0, 0, 0] : fgCol }); }
      st.finish(); }
    if (PZ) this._depthPieces(biome, tint, floors, ceils, nPlay);

    // ambient motes
    const area = W * H; const nm = Math.min(260, Math.round(area / 22));
    for (let i = 0; i < nm; i++) this.motes.push({ x: R() * W, y: R() * H, p: R() * 6.28, s: 0.2 + R() * 0.6, z: R() });
    // a few shafts of light from tall ceilings
    this.shafts = []; for (const [x, y] of ceils) { let room = 0; while (room < 14 && this.cell(x, y - room) === AIR) room++; if (room >= 10 && R() < 0.02) this.shafts.push({ x: x + 0.5, y: y + 1, h: room, w: 3 + R() * 3 }); }
  }

  // Painted depth model. Pieces (the pack's props) go into the six bands around the play plane in the decoded shares,
  // sized from the number of play-plane pieces. Each is 3-7 tiles tall on screen whatever its depth, about half are
  // mirrored and most are rotated a little about their anchor. Foreground pieces sit mostly on rock edges (sunk into the
  // rock so the walkway stays clear), the rest over the rock mass, background pieces fill the open caves (standing on the floor below or hanging from
  // the ceiling above). Near-foreground pieces are mostly pure black silhouettes. A few soft haze cards sit at mid depth.
  _depthPieces(biome, tint, floors, ceils, nPlay) {
    const gfx = this.game.gfx, W = this.w, H = this.h, R = rng(hashStr(this.id + ':depth')), ad = this.airDist;
    const pool = names => names.map(n => biome.props.find(p => p.name === n)).filter(Boolean);
    const stand = pool(['floor_c', 'floor_big_a', 'floor_big_b', 'bg_a']), hang = pool(['ceil_a', 'ceil_b']);
    if (!stand.length) return;
    const pick = a => a[Math.floor(R() * a.length)], lerp = (a, b, t) => a + (b - a) * t;
    const sts = new Map(), stOf = z => { const l = gfx.layers['z' + z]; let st = sts.get(l); if (!st) { st = l.makeStatic(); sts.set(l, st); } return st; };
    const walls = [], open = [], mass = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (this.rock(x, y) && this.rockDist[y * W + x] >= 2) mass.push([x, y]);
      if (this.cells[y * W + x] !== AIR) continue;
      if (this.rock(x - 1, y)) walls.push([x, y, -1]); if (this.rock(x + 1, y)) walls.push([x, y, 1]);
      if (ad[y * W + x] >= 3) open.push([x, y]);
    }
    const air = open.length ? open : floors;
    // draw one piece: anchor (world px) projected onto the slice's layer, base at the anchor, rotated about it
    const put = (z, p, ax, ay, o) => {
      const f = depthF(z), lx = ax * f + VIEW_W / 2 * (1 - f), ly = ay * f + VIEW_H / 2 * (1 - f);
      const [h0, h1] = DEPTH.pieceH; let hs = lerp(h0, h1, R()); if (z < 0) hs = Math.min(hs, Math.max(h0, p.h * 2.5));   // sharp pieces: keep upscaling modest
      const s = hs / p.h, w = p.w * s, sink = o.sink * hs;
      const rot = (o.rot || 0) + (R() < DEPTH.rotate ? (R() - 0.5) * 0.52 : 0);
      const black = z < -5 && R() < DEPTH.bands.nearFg.black, b = depthTint(z);
      const top = o.hang; const bx = lx - w / 2, by = top ? ly - hs + sink : ly - sink;
      stOf(z).quad(p.tex, 0, 0, p.w, p.h, bx, by, w, hs, { flipX: R() < DEPTH.mirror, rot, rcx: lx, rcy: ly, color: black ? [0, 0, 0] : [b, b, b], flash: black ? -1 : 0 });
    };
    // the play plane's pieces in units of one depth piece: its prop coverage over the mean coverage of a 3-7 tile piece
    const asp = stand.reduce((a, p) => a + p.w / p.h, 0) / stand.length, hm = (DEPTH.pieceH[0] + DEPTH.pieceH[1]) / 2;
    const Np = Math.max(2, nPlay / (hm * hm * asp)), per = Np / DEPTH.bands.play.share; this.depthStats = { play: +Np.toFixed(1) };
    for (const b of Object.values(DEPTH.bands)) {
      if (!b.slices) continue;
      const n = Math.round(per * b.share); this.depthStats[b.slices.join('/')] = n;
      for (let i = 0; i < n; i++) {
        const z = pick(b.slices);
        if (z < 0) {
          if (R() < DEPTH.fgEdge) {   // on a rock edge: a floor (standing), a ceiling (hanging) or a wall (growing sideways)
            const r = R();
            if (r < 0.5 && floors.length) { const [x, y] = pick(floors); put(z, pick(stand), (x + 0.5) * TILE, y * TILE, { sink: lerp(0.45, 0.75, R()) }); }
            else if (r < 0.75 && ceils.length && hang.length) { const [x, y] = pick(ceils); put(z, pick(hang), (x + 0.5) * TILE, (y + 1) * TILE, { hang: true, sink: lerp(0.45, 0.75, R()) }); }
            else if (walls.length) { const [x, y, sd] = pick(walls); put(z, pick(stand), (sd < 0 ? x : x + 1) * TILE, (y + 0.5) * TILE, { rot: sd < 0 ? -Math.PI / 2 : Math.PI / 2, sink: lerp(0.45, 0.75, R()) }); }
          } else if (mass.length) { const [x, y] = pick(mass); put(z, pick(stand), (x + R()) * TILE, y * TILE, { sink: 0.5 }); }   // over the rock mass, clear of the play space
          continue;
        }
        // background: in the open caves, on the floor below or hanging from the ceiling above
        const [x, y] = pick(air); let dn = 0, up = 0;
        while (dn < 40 && !this.rock(x, y - dn - 1) && y - dn > 0) dn++;
        while (up < 40 && !this.rock(x, y + up + 1) && y + up < H - 1) up++;
        const cx = (x + R()) * TILE;
        if (hang.length && up < dn && R() < 0.6) put(z, pick(hang), cx, (y + up + 1) * TILE, { hang: true, sink: lerp(0.1, 0.3, R()) });
        else put(z, pick(stand), cx, (y - dn) * TILE, { sink: lerp(0.1, 0.3, R()) });
      }
    }
    // soft haze cards at mid depth (the model has no fog; haze is sprite cards)
    if (!gfx._haze) {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const t = gfx.canvasTexture(c); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; gfx._haze = t;
    }
    const hc = tint.fog.map(v => Math.min(1, v * 1.6 + 0.08)), nh = Math.max(2, Math.round(W * H / 500));
    for (let i = 0; i < nh && air.length; i++) {
      const z = pick([8, 11, 14, 18, 24]), f = depthF(z), [x, y] = pick(air), w = lerp(160, 340, R()), h = w * lerp(0.35, 0.6, R());
      const lx = (x + 0.5) * TILE * f + VIEW_W / 2 * (1 - f), ly = (y + 0.5) * TILE * f + VIEW_H / 2 * (1 - f);
      stOf(z).quad(gfx._haze, 0, 0, 128, 128, lx - w / 2, ly - h / 2, w, h, { color: hc, alpha: lerp(0.08, 0.18, R()) });
    }
    for (const st of sts.values()) st.finish();
  }
}
