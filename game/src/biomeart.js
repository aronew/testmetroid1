// Per-biome procedural pixel art derived from the biome's own tileset colours, so it always matches:
//  - strata: a 128x128 wrapping rock-interior texture (bands, cracks, pebbles) that replaces the single
//    repeating interior tile deep inside rock
//  - dress: small edge dressings (tufts for ledge tops, strands for undersides, flecks for walls)
function hashN(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }

export function makeBiomeArt(gfx, biome, seed = 1) {
  const img = biome.tiles.image, T = biome.tileset.tile;
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const tileStats = mask => {
    const v = biome.tileset.masks[mask]; if (!v) return null; const [tx, ty] = v[0]; const d = g.getImageData(tx * T, ty * T, T, T).data; const px = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2], d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11]);
    px.sort((a, b) => a[3] - b[3]); const avg = (a, b) => { const s = [0, 0, 0]; const sl = px.slice(Math.floor(px.length * a), Math.max(Math.floor(px.length * a) + 1, Math.floor(px.length * b))); for (const p of sl) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map(v => v / sl.length); };
    return { all: avg(0, 1), dark: avg(0, 0.2), light: avg(0.8, 1), mid: avg(0.35, 0.65) };
  };
  const inner = tileStats(15), top = tileStats(12) || inner;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const css = c => `rgb(${Math.max(0, Math.min(255, c[0])) | 0},${Math.max(0, Math.min(255, c[1])) | 0},${Math.max(0, Math.min(255, c[2])) | 0})`;
  const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const px = (X, Y, col) => { x.fillStyle = col; x.fillRect(((X % w) + w) % w, ((Y % h) + h) % h, 1, 1); }; fn(px, x); return gfx.canvasTexture(c); };
  let s = seed * 7919 + 13; const R = () => hashN(s++);

  // ---- strata
  const S = 128; const base = mix(inner.all, top.mid, 0.18);
  const pal = [mul(base, 0.62), mul(base, 0.74), mul(base, 0.52), mul(base, 0.86)].map(css), crack = css(mul(inner.dark, 0.55)), hi = css(mul(mix(base, top.light, 0.35), 0.95)), lo = css(mul(base, 0.4));
  const strata = mk(S, S, px => {
    // band boundaries (wrapping in y), each band a flat colour, boundary line wavy and periodic in x
    const bands = []; let y = 0; while (y < S) { const h = 7 + Math.floor(R() * 12); bands.push({ y, h, c: Math.floor(R() * 4), a1: 1 + R() * 3, a2: R() * 2, p1: R() * 6.28, p2: R() * 6.28, k: 1 + Math.floor(R() * 2) }); y += h; }
    const wave = (b, x) => Math.round(Math.sin(x / S * 6.283 * b.k + b.p1) * b.a1 + Math.sin(x / S * 6.283 * 3 + b.p2) * b.a2);
    for (let x = 0; x < S; x++) for (let yy = 0; yy < S; yy++) {
      let bi = 0; for (let i = 0; i < bands.length; i++) { if (yy >= bands[i].y + wave(bands[i], x)) bi = i; }
      const b = bands[bi], top0 = b.y + wave(b, x); px(x, yy, pal[b.c]);
      if (yy === top0) px(x, yy, lo); else if (yy === top0 + 1 && hashN(x * 131 + bi) > 0.35) px(x, yy, hi);
    }
    // pebbles / inclusions
    for (let i = 0; i < 46; i++) { const cx = Math.floor(R() * S), cy = Math.floor(R() * S), r = 1 + Math.floor(R() * 3); for (let dy = -r; dy <= r; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) { const d = (dx * dx) / ((r + 1) * (r + 1)) + (dy * dy) / (r * r); if (d <= 1) px(cx + dx, cy + dy, dy < 0 || (dy === 0 && dx < 0) ? hi : pal[1]); else if (d <= 1.7 && dy >= 0) px(cx + dx, cy + dy, lo); } }
    // cracks
    for (let i = 0; i < 9; i++) { let cx = Math.floor(R() * S), cy = Math.floor(R() * S); const len = 10 + Math.floor(R() * 26), dir = R() < 0.5 ? 1 : -1; for (let k = 0; k < len; k++) { px(cx, cy, crack); if (R() < 0.25) px(cx + dir, cy, crack); cy += 1; if (R() < 0.55) cx += dir; if (R() < 0.12) cx -= dir; } }
    // speckle
    for (let i = 0; i < 260; i++) px(Math.floor(R() * S), Math.floor(R() * S), R() < 0.5 ? lo : pal[3]);
  });

  // ---- edge dressing: 8 tufts (16x8, rooted on the bottom row), 8 strands (16x16, hanging from the top row), 8 wall flecks (8x16)
  const kind = { thicket: 'grass', marsh: 'grass', cavern: 'dry', bellfort: 'dry', waterworks: 'grass', maze: 'crystal', foundry: 'soot', citadel: 'dry', summit: 'snow', dream: 'crystal' }[biome.requested] || 'dry';
  const blade = { grass: [mix(top.light, [90, 190, 80], 0.45), mix(top.mid, [40, 110, 50], 0.5)], dry: [mul(top.light, 0.92), mul(top.mid, 0.8)], crystal: [mix(top.light, [255, 200, 255], 0.5), mix(top.mid, [190, 120, 220], 0.5)], soot: [mul(top.mid, 0.75), mul(top.dark, 1.2)], snow: [[236, 244, 255], [170, 196, 226]] }[kind];
  const dress = mk(128, 40, px => {
    for (let v = 0; v < 8; v++) {       // tufts, row 0..7
      const n = kind === 'snow' ? 0 : 2 + Math.floor(R() * 4);
      if (kind === 'snow') { let h = 1 + Math.floor(R() * 2); for (let x = 0; x < 16; x++) { if (R() < 0.3) h = Math.max(1, Math.min(3, h + (R() < 0.5 ? 1 : -1))); for (let y = 0; y < h; y++) px(v * 16 + x, 7 - y, css(y === h - 1 ? blade[0] : blade[1])); } continue; }
      for (let i = 0; i < n; i++) { const bx = 1 + Math.floor(R() * 14), h = (kind === 'crystal' ? 3 : 2) + Math.floor(R() * (kind === 'soot' ? 2 : 5)), lean = R() < 0.5 ? -1 : 1; for (let y = 0; y < h; y++) { const xx = bx + (y > h * 0.6 && kind !== 'crystal' ? lean : 0); px(v * 16 + xx, 7 - y, css(y >= h - 1 ? blade[0] : blade[1])); if (kind === 'crystal' && y < h - 1) px(v * 16 + xx + 1, 7 - y, css(blade[1])); } }
    }
    for (let v = 0; v < 8; v++) {       // strands, rows 8..23, hanging from y=8
      const n = 1 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) { let bx = 2 + Math.floor(R() * 12); const h = 3 + Math.floor(R() * (kind === 'snow' || kind === 'crystal' ? 7 : 11)); for (let y = 0; y < h; y++) { if (kind !== 'snow' && kind !== 'crystal' && R() < 0.22) bx += R() < 0.5 ? -1 : 1; const c = kind === 'snow' ? (y === h - 1 ? [255, 255, 255] : blade[1]) : kind === 'crystal' ? (y > h - 3 ? blade[0] : blade[1]) : (y === h - 1 ? mul(blade[0], 0.9) : mul(blade[1], 0.7)); px(v * 16 + Math.max(0, Math.min(15, bx)), 8 + y, css(c)); if ((kind === 'snow' || kind === 'crystal') && y < h * 0.5) px(v * 16 + Math.max(0, Math.min(15, bx + 1)), 8 + y, css(blade[1])); } }
    }
    for (let v = 0; v < 8; v++) {       // wall flecks, rows 24..39 (8 px wide cells)
      const n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const fx = Math.floor(R() * 3), fy = Math.floor(R() * 15), len = 1 + Math.floor(R() * 3); for (let k = 0; k < len; k++) px(v * 16 + fx + (k > 1 ? 1 : 0), 24 + Math.min(15, fy + k), css(k === 0 ? blade[0] : blade[1])); }
    }
  });
  return { strata, dress, rim: mix(top.light, [255, 255, 255], 0.2).map(v => v / 255), kind };
}
