// Per-biome procedural pixel art derived from the biome's own tileset colours, so it always matches:
//  - strata: a 128x128 wrapping rock-interior texture. Natural biomes get sediment bands, cracks, pebbles
//    and mineral veins; built biomes get irregular masonry courses. It replaces the one repeating interior tile.
//  - dress (128x80 atlas, 16 px cells): ledge tufts, hanging strands, wall flecks, underside fringes,
//    wall fringes and concave corner fills that break up the square collision silhouette.
function hashN(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
const STYLE = {
  cavern: { fill: 'strata', dress: 'dry', vein: [226, 214, 180] }, thicket: { fill: 'strata', dress: 'grass', vein: [150, 120, 80] },
  marsh: { fill: 'strata', dress: 'grass', vein: [120, 130, 70] }, maze: { fill: 'strata', dress: 'crystal', vein: [240, 150, 235] },
  summit: { fill: 'strata', dress: 'snow', vein: [170, 215, 245] }, bellfort: { fill: 'masonry', dress: 'dry', course: 8 },
  waterworks: { fill: 'masonry', dress: 'grass', course: 8 }, foundry: { fill: 'masonry', dress: 'soot', course: 16, rivets: true },
  citadel: { fill: 'masonry', dress: 'dry', course: 16 }, dream: { fill: 'masonry', dress: 'crystal', course: 16, vein: [255, 200, 240], gain: 1.05 },
};

export function makeBiomeArt(gfx, biome, seed = 1) {
  const img = biome.tiles.image, T = biome.tileset.tile, st = STYLE[biome.requested] || STYLE.cavern;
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

  const S = 128; const base = mix(inner.all, top.mid, 0.2);
  const pal = [mul(base, 0.8), mul(base, 0.95), mul(base, 0.68), mul(base, 1.1)].map(css), crack = css(mul(inner.dark, 0.6)), hi = css(mul(mix(base, top.light, 0.4), 1.15)), lo = css(mul(base, 0.48));
  const vein = st.vein ? [css(mix(base, st.vein, 0.75)), css(mix(base, st.vein, 0.4))] : null;
  const strata = mk(S, S, px => {
    if (st.fill === 'masonry') {
      const ch = st.course, rows = S / ch;
      for (let r = 0; r < rows; r++) {
        let x = Math.floor(R() * 12); const y0 = r * ch; const start = x;
        while (x < start + S) {
          const w = Math.min(start + S - x, (ch === 8 ? 10 : 14) + Math.floor(R() * (ch === 8 ? 12 : 18))); const k = R(); const c = k < 0.1 ? 2 : k < 0.55 ? 0 : k < 0.9 ? 1 : 3; const gone = R() < 0.05;
          for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < w; xx++) {
            let col = pal[c]; if (gone) col = lo; else if (yy === 0 || xx === 0) col = hi; else if (yy === ch - 1 || xx === w - 1) col = crack; else if (hashN(x * 17 + xx * 3 + (y0 + yy) * 131) > 0.93) col = pal[(c + 1) % 4];
            if (yy === 0 && xx === 0) col = pal[c]; px(x + xx, y0 + yy, col);
          }
          if (st.rivets && !gone && w > 8) { for (const [rx, ry] of [[2, 2], [w - 3, 2], [2, ch - 3], [w - 3, ch - 3]]) { px(x + rx, y0 + ry, hi); px(x + rx, y0 + ry + 1, crack); } }
          if (!gone && R() < 0.14) { let cx = x + 2 + Math.floor(R() * Math.max(1, w - 4)), cy = y0 + 1; for (let i = 0; i < ch - 2; i++) { px(cx, cy + i, crack); if (R() < 0.5) cx += R() < 0.5 ? 1 : -1; } }
          x += w;
        }
      }
      return;
    }
    const bands = []; let y = 0; while (y < S) { const h = 7 + Math.floor(R() * 12); bands.push({ y, h, c: Math.floor(R() * 4), a1: 1 + R() * 3, a2: R() * 2, p1: R() * 6.28, p2: R() * 6.28, k: 1 + Math.floor(R() * 2) }); y += h; }
    const wave = (b, x) => Math.round(Math.sin(x / S * 6.283 * b.k + b.p1) * b.a1 + Math.sin(x / S * 6.283 * 3 + b.p2) * b.a2);
    for (let x = 0; x < S; x++) for (let yy = 0; yy < S; yy++) {
      let bi = 0; for (let i = 0; i < bands.length; i++) { if (yy >= bands[i].y + wave(bands[i], x)) bi = i; }
      const b = bands[bi], top0 = b.y + wave(b, x); px(x, yy, pal[b.c]);
      if (yy === top0) px(x, yy, lo); else if (yy === top0 + 1 && hashN(x * 131 + bi) > 0.35) px(x, yy, hi);
    }
    for (let i = 0; i < 46; i++) { const cx = Math.floor(R() * S), cy = Math.floor(R() * S), r = 1 + Math.floor(R() * 3); for (let dy = -r; dy <= r; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) { const d = (dx * dx) / ((r + 1) * (r + 1)) + (dy * dy) / (r * r); if (d <= 1) px(cx + dx, cy + dy, dy < 0 || (dy === 0 && dx < 0) ? hi : pal[1]); else if (d <= 1.7 && dy >= 0) px(cx + dx, cy + dy, lo); } }
    for (let i = 0; i < 9; i++) { let cx = Math.floor(R() * S), cy = Math.floor(R() * S); const len = 10 + Math.floor(R() * 26), dir = R() < 0.5 ? 1 : -1; for (let k = 0; k < len; k++) { px(cx, cy, crack); if (R() < 0.25) px(cx + dir, cy, crack); cy += 1; if (R() < 0.55) cx += dir; if (R() < 0.12) cx -= dir; } }
    for (let i = 0; i < 260; i++) px(Math.floor(R() * S), Math.floor(R() * S), R() < 0.5 ? lo : pal[3]);
    // mineral veins / buried roots: branching lines in the biome's accent material
    if (vein) for (let i = 0; i < 7; i++) { let cx = R() * S, cy = R() * S, ang = R() * 6.28; const len = 18 + Math.floor(R() * 40); for (let k = 0; k < len; k++) { px(Math.round(cx), Math.round(cy), vein[0]); px(Math.round(cx), Math.round(cy) + 1, vein[1]); ang += (R() - 0.5) * 0.7; cx += Math.cos(ang); cy += Math.sin(ang) * 0.6; if (R() < 0.06) { let bx = cx, by = cy, ba = ang + (R() < 0.5 ? 1 : -1); for (let j = 0; j < 8; j++) { px(Math.round(bx), Math.round(by), vein[1]); bx += Math.cos(ba); by += Math.sin(ba); } } } }
  });

  const kind = st.dress;
  const blade = { grass: [mix(top.light, [90, 190, 80], 0.45), mix(top.mid, [40, 110, 50], 0.5)], dry: [mul(top.light, 0.92), mul(top.mid, 0.8)], crystal: [mix(top.light, [255, 200, 255], 0.5), mix(top.mid, [190, 120, 220], 0.5)], soot: [mul(top.mid, 0.75), mul(top.dark, 1.2)], snow: [[236, 244, 255], [170, 196, 226]] }[kind];
  const body = css(mul(inner.all, 0.92)), bodyD = css(mul(inner.dark, 0.8)), bodyL = css(mix(inner.all, top.light, 0.45)), capL = css(top.light), capM = css(top.mid);
  const dress = mk(128, 92, px => {
    for (let v = 0; v < 8; v++) {       // tufts, rows 0..7
      const n = kind === 'snow' ? 0 : 2 + Math.floor(R() * 4);
      if (kind === 'snow') { let h = 1 + Math.floor(R() * 2); for (let x = 0; x < 16; x++) { if (R() < 0.3) h = Math.max(1, Math.min(3, h + (R() < 0.5 ? 1 : -1))); for (let y = 0; y < h; y++) px(v * 16 + x, 7 - y, css(y === h - 1 ? blade[0] : blade[1])); } continue; }
      for (let i = 0; i < n; i++) { const bx = 1 + Math.floor(R() * 14), h = (kind === 'crystal' ? 3 : 2) + Math.floor(R() * (kind === 'soot' ? 2 : 5)), lean = R() < 0.5 ? -1 : 1; for (let y = 0; y < h; y++) { const xx = bx + (y > h * 0.6 && kind !== 'crystal' ? lean : 0); px(v * 16 + xx, 7 - y, css(y >= h - 1 ? blade[0] : blade[1])); if (kind === 'crystal' && y < h - 1) px(v * 16 + xx + 1, 7 - y, css(blade[1])); } }
    }
    for (let v = 0; v < 8; v++) {       // strands, rows 8..23
      const n = 1 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) { let bx = 2 + Math.floor(R() * 12); const h = 3 + Math.floor(R() * (kind === 'snow' || kind === 'crystal' ? 7 : 11)); for (let y = 0; y < h; y++) { if (kind !== 'snow' && kind !== 'crystal' && R() < 0.22) bx += R() < 0.5 ? -1 : 1; const c = kind === 'snow' ? (y === h - 1 ? [255, 255, 255] : blade[1]) : kind === 'crystal' ? (y > h - 3 ? blade[0] : blade[1]) : (y === h - 1 ? mul(blade[0], 0.9) : mul(blade[1], 0.7)); px(v * 16 + Math.max(0, Math.min(15, bx)), 8 + y, css(c)); if ((kind === 'snow' || kind === 'crystal') && y < h * 0.5) px(v * 16 + Math.max(0, Math.min(15, bx + 1)), 8 + y, css(blade[1])); } }
    }
    for (let v = 0; v < 8; v++) {       // wall flecks, rows 24..39
      const n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const fx = Math.floor(R() * 3), fy = Math.floor(R() * 15), len = 1 + Math.floor(R() * 3); for (let k = 0; k < len; k++) px(v * 16 + fx + (k > 1 ? 1 : 0), 24 + Math.min(15, fy + k), css(k === 0 ? blade[0] : blade[1])); }
    }
    for (let v = 0; v < 8; v++) {       // underside fringe, rows 40..47: rock lumps hanging from the top row
      let h = 2 + Math.floor(R() * 3); const hs = []; for (let x = 0; x < 16; x++) { if (R() < 0.45) h = Math.max(1, Math.min(6, h + (R() < 0.5 ? 1 : -1))); hs.push(x === 0 || x === 15 ? Math.min(h, 2) : h); }
      for (let x = 0; x < 16; x++) for (let y = 0; y < hs[x]; y++) px(v * 16 + x, 40 + y, y === hs[x] - 1 ? bodyD : (y === hs[x] - 2 && hs[x] > 2 ? bodyL : body));
    }
    for (let v = 0; v < 8; v++) {       // wall fringe, rows 48..63: lumps growing from the left edge of the cell
      let w = 1 + Math.floor(R() * 3); const ws = []; for (let y = 0; y < 16; y++) { if (R() < 0.4) w = Math.max(1, Math.min(5, w + (R() < 0.5 ? 1 : -1))); ws.push(y === 0 || y === 15 ? Math.min(w, 2) : w); }
      for (let y = 0; y < 16; y++) for (let x = 0; x < ws[y]; x++) px(v * 16 + x, 48 + y, x === ws[y] - 1 ? bodyL : body);
    }
    for (let v = 0; v < 8; v++) {       // concave corner fills, rows 64..79: a fillet in the bottom-left corner of the cell
      const Rr = 7 + Math.floor(R() * 6);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const yb = 15 - y; if (x >= Rr || yb >= Rr) continue; const d = Math.hypot(x - Rr, yb - Rr) + (hashN(v * 977 + x * 31 + y * 7) - 0.5) * 1.2; if (d > Rr) px(v * 16 + x, 64 + y, d < Rr + 1.3 ? capL : d < Rr + 2.4 ? capM : body); }
    }
    for (let v = 0; v < 8; v++) {       // rock lumps, rows 80..91: rounded boulders with a lit top, used on ledges and over convex corners
      const w = 5 + Math.floor(R() * 4), h = 3 + Math.floor(R() * 3), cx = 8, cy = 86;
      for (let y = -h; y <= h; y++) for (let x = -w; x <= w; x++) { const d = (x * x) / (w * w) + (y * y) / (h * h) + (hashN(v * 613 + x * 29 + y * 11) - 0.5) * 0.18; if (d > 1) continue; const edge = d > 0.72; px(v * 16 + cx + x, cy + y, edge ? (y < 0 ? capM : bodyD) : y < -h * 0.3 ? (x < 0 ? capL : capM) : y > h * 0.4 ? bodyD : body); }
    }
  });
  // rock gain: lift dark tilesets, leave bright ones alone, so every biome's interior lands near the same value
  const lum = c => (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; const gain = st.gain ?? Math.max(1.25, Math.min(1.75, 0.3 / Math.max(0.05, lum(inner.all))));
  return { gain, strata, dress, rim: mix(top.light, [255, 255, 255], 0.2).map(v => v / 255), kind, glowDots: kind === 'crystal' || biome.requested === 'cavern' || biome.requested === 'marsh' || biome.requested === 'thicket' };
}
