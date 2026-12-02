// Hand-authored pixel art built in code (plotted pixel by pixel on small canvases): hazards, barriers,
// projectiles and fallback townsfolk. Used wherever no generated sprite exists.
export function makeProcArt(gfx) {
  const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const px = (x, y, col) => { if (x < 0 || y < 0 || x >= w || y >= h) return; g.fillStyle = col; g.fillRect(x | 0, y | 0, 1, 1); }; fn(px, g); return gfx.canvasTexture(c); };
  const R = (seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; })(7);
  const out = {};

  // bone spikes, 4 variants, pointing up from the tile's bottom edge
  out.spikes = mk(64, 16, px => {
    for (let v = 0; v < 4; v++) {
      const ox = v * 16; const spikes = v % 2 ? [[3, 2, 11], [8, 3, 14], [13, 2, 9]] : [[2, 2, 9], [6, 2, 13], [10, 3, 15], [14, 2, 10]];
      for (const [cx, hw, h] of spikes) for (let r = 0; r < h; r++) {
        const wdt = Math.max(0, Math.round(hw * (1 - r / h) - 0.01)), y = 15 - r;
        for (let x = -wdt; x <= wdt; x++) { const base = r < 2; let col = x < 0 ? '#e9e4d2' : x === 0 ? '#cfc8b6' : '#8d8794'; if (base) col = x <= 0 ? '#7a7484' : '#4c4658'; px(ox + cx + x, y, col); }
        px(ox + cx - wdt - 1, y, '#17131f'); px(ox + cx + wdt + 1, y, '#17131f'); if (r === h - 1) px(ox + cx, y - 1, '#f8f6ec');
      }
      for (let x = 0; x < 16; x++) px(ox + x, 15, '#221c2c');
    }
  });
  // woven light barrier (seal), 4 animation frames
  out.seal = mk(64, 16, px => {
    for (let f = 0; f < 4; f++) for (let y = 0; y < 16; y++) {
      const ox = f * 16; const a = Math.sin((y + f * 4) / 16 * Math.PI * 2), b = Math.sin((y + f * 4) / 16 * Math.PI * 2 + Math.PI);
      const xa = Math.round(8 + a * 4), xb = Math.round(8 + b * 4);
      for (let x = 5; x <= 10; x++) px(ox + x, y, 'rgba(255,236,190,0.16)');
      px(ox + 7, y, 'rgba(255,244,214,0.45)'); px(ox + 8, y, 'rgba(255,244,214,0.45)');
      px(ox + xa, y, '#fff4d2'); px(ox + xa + 1, y, '#f4c97a'); px(ox + xb, y, '#ffe9f4'); px(ox + xb - 1, y, '#c9a2e8');
      if ((y + f * 4) % 8 === 0) { px(ox + 7, y, '#ffffff'); px(ox + 8, y, '#ffffff'); px(ox + 6, y, '#ffe9a8'); px(ox + 9, y, '#ffe9a8'); }
    }
  });
  // iron portcullis segment
  out.bars = mk(16, 16, px => { for (const bx of [2, 7, 12]) for (let y = 0; y < 16; y++) { px(bx, y, '#2a2732'); px(bx + 1, y, '#6f6a7c'); px(bx + 2, y, '#3d3948'); } for (let x = 0; x < 16; x++) { px(x, 4, '#57526a'); px(x, 5, '#2a2732'); px(x, 12, '#57526a'); px(x, 13, '#2a2732'); } for (const bx of [3, 8, 13]) { px(bx, 4, '#a9a4bb'); px(bx, 12, '#a9a4bb'); } });
  // crumbling wall blocks, 3 variants
  out.rubble = mk(48, 16, px => { for (let v = 0; v < 3; v++) { const ox = v * 16; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const e = x === 0 || y === 0 || x === 15 || y === 15; const n = R(); px(ox + x, y, e ? '#1d1a26' : n < 0.12 ? '#8c8798' : n < 0.5 ? '#6b6679' : '#5a5568'); } for (let x = 1; x < 15; x++) { px(ox + x, 1, '#a39eb1'); px(ox + x, 8, '#2b2735'); px(ox + x, 9, '#8c8798'); } for (const sx of [5, 11]) for (let y = 1; y < 8; y++) px(ox + sx + v, y, '#2b2735'); for (let y = 9; y < 15; y++) px(ox + 8 - v * 2, y, '#2b2735'); let cx = 3 + v * 4, cy = 2; for (let i = 0; i < 12; i++) { px(ox + cx, cy, '#0e0c14'); cy++; cx += R() < 0.5 ? 1 : R() < 0.5 ? -1 : 0; } } });
  // enemy projectile orb (white; tinted at draw time) with a tail to the left
  out.orb = mk(16, 16, px => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 10.5, y - 7.5); if (d < 2.2) px(x, y, '#ffffff'); else if (d < 3.6) px(x, y, 'rgba(255,255,255,0.8)'); else if (d < 4.6) px(x, y, 'rgba(255,255,255,0.35)'); } for (let i = 0; i < 8; i++) { px(7 - i, 7, `rgba(255,255,255,${0.7 - i * 0.08})`); px(7 - i, 8, `rgba(255,255,255,${0.5 - i * 0.06})`); } });
  // ground shockwave crest (moves to the right)
  out.shock = mk(16, 24, px => { for (let y = 0; y < 24; y++) { const k = y / 24, cx = 6 + Math.round(Math.sin(k * 2.2) * 6); const w = Math.max(1, Math.round(5 * (1 - k))); for (let x = -w; x <= w; x++) px(cx + x, 23 - y, x >= w - 1 ? '#ffffff' : x > -w + 1 ? 'rgba(220,228,255,0.85)' : 'rgba(160,170,220,0.5)'); } });
  // falling spear of light
  out.spear = mk(8, 32, px => { for (let y = 0; y < 32; y++) { const w = y > 24 ? Math.max(0, (31 - y) / 3) : y < 6 ? 0.5 : 1.5; for (let x = 0; x < 8; x++) { const d = Math.abs(x - 3.5); if (d <= w) px(x, y, d < 0.6 ? '#ffffff' : 'rgba(255,255,255,0.7)'); } } });
  // zap coil / steam vent base and electric arcs
  out.coil = mk(16, 16, px => { for (let x = 3; x < 13; x++) for (let y = 11; y < 16; y++) px(x, y, y === 11 ? '#8a8598' : x === 3 || x === 12 ? '#1f1c28' : '#4a4658'); for (let x = 6; x < 10; x++) for (let y = 7; y < 11; y++) px(x, y, x === 6 ? '#b9b4c8' : '#6c687c'); px(7, 6, '#dfe8ff'); px(8, 6, '#dfe8ff'); });
  out.arc = mk(64, 16, px => { for (let f = 0; f < 4; f++) { let x = 8; for (let y = 6; y >= 0; y--) { px(f * 16 + x, y, '#ffffff'); px(f * 16 + x + (R() < 0.5 ? 1 : -1), y, 'rgba(160,220,255,0.8)'); x += R() < 0.4 ? 1 : R() < 0.66 ? -1 : 0; x = Math.max(4, Math.min(11, x)); } } });
  // lever: base (0..15, 8 tall) and handle (4x16 at x=16)
  out.lever = mk(24, 16, px => { for (let x = 2; x < 14; x++) for (let y = 3; y < 8; y++) px(x, y, y === 3 ? '#9a94aa' : x === 2 || x === 13 ? '#1c1924' : '#55506a'); for (let x = 5; x < 11; x++) px(x, 2, '#6f6a80'); for (let y = 0; y < 16; y++) { px(17, y, '#3a3546'); px(18, y, '#b7a26a'); } for (let x = 16; x < 20; x++) for (let y = 0; y < 4; y++) px(x, y, y === 0 ? '#ffe7a1' : '#d9a441'); });
  // townsfolk fallbacks: hooded bug figures, 4 palettes, 24x32, facing left
  out.npc = mk(96, 32, px => {
    const pals = [['#7d5a3c', '#a67c52', '#d9b98a'], ['#4a4f6e', '#6f76a0', '#b4badc'], ['#5c6e4a', '#86a06a', '#c9dba8'], ['#6e4a5c', '#a06f86', '#e0b8c9']];
    for (let v = 0; v < 4; v++) {
      const ox = v * 24, [d, m, l] = pals[v], O = '#16121e';
      for (let y = 12; y < 30; y++) { const k = (y - 12) / 18, w = Math.round(4 + k * 5); for (let x = -w; x <= w; x++) { const e = x === -w || x === w; px(ox + 12 + x, y, e ? O : x < -w + 3 ? l : x > w - 3 ? d : m); } }
      for (let x = -9; x <= 9; x++) px(ox + 12 + x, 30, O);
      for (let y = 2; y < 13; y++) for (let x = -6; x <= 6; x++) { const dd = Math.hypot(x / 6, (y - 7.5) / 5.5); if (dd <= 1) px(ox + 12 + x, y, dd > 0.82 ? O : x < -2 ? l : m); }
      for (let y = 6; y < 12; y++) for (let x = -5; x <= 1; x++) if (Math.hypot((x + 2) / 3.4, (y - 8.5) / 3) <= 1) px(ox + 12 + x, y, '#efe9dc');
      px(ox + 8, 8, O); px(ox + 8, 9, O); px(ox + 11, 8, O); px(ox + 11, 9, O);
      px(ox + 9, 30, O); px(ox + 9, 31, O); px(ox + 15, 30, O); px(ox + 15, 31, O);
      if (v === 1) { for (let x = 3; x < 9; x++) px(ox + x, 19, '#c9c2b2'); px(ox + 3, 18, '#c9c2b2'); px(ox + 2, 17, '#8f8a80'); }
      if (v === 3) { for (let y = 6; y < 30; y++) px(ox + 3, y, '#8a6a3c'); for (let y = 5; y < 12; y++) px(ox + 2 - Math.round(Math.sin((y - 5) / 7 * 3.1) * 2), y, '#d9c9a0'); }
      if (v === 0) { for (let x = 14; x < 22; x++) for (let y = 14; y < 24; y++) if (Math.hypot(x - 18, y - 19) < 4.5) px(ox + x, y, Math.hypot(x - 18, y - 19) > 3.5 ? O : '#8a6a3c'); }
      if (v === 2) { for (let y = 10; y < 30; y++) px(ox + 4, y, '#6a5a44'); px(ox + 4, 9, '#ffe7a1'); px(ox + 3, 9, '#d9a441'); px(ox + 5, 9, '#d9a441'); }
    }
  });
  // HUD: bone mask (full / empty), soul vessel frame, rosary icon
  const maskShape = (x, y) => { const nx = Math.abs((x - 6) / 6.3), ny = (y - 6) / 7.2; return Math.pow(nx, 2.4) + (ny < 0 ? Math.pow(-ny, 2.4) : Math.pow(ny, 1.7) * (1 + nx * 0.9)) <= 1; };
  const eye = (x, y) => Math.pow((x - 3.6) / 1.5, 2) + Math.pow((y - 6.3) / 2.1, 2) <= 1 || Math.pow((x - 8.4) / 1.5, 2) + Math.pow((y - 6.3) / 2.1, 2) <= 1;
  out.hudMask = mk(26, 15, px => {
    for (let v = 0; v < 2; v++) for (let y = 0; y < 15; y++) for (let x = 0; x < 13; x++) {
      const inS = maskShape(x, y); const edge = inS && (!maskShape(x - 1, y) || !maskShape(x + 1, y) || !maskShape(x, y - 1) || !maskShape(x, y + 1));
      if (!inS) continue; let c;
      if (v === 0) c = edge ? '#1b1722' : eye(x, y) ? '#15121c' : (x > 9 || y > 10) ? '#a9a4b4' : (x > 7 || y > 8) ? '#d8d3c8' : (x < 4 && y < 4) ? '#ffffff' : '#f3efe4';
      else c = edge ? '#5a5568' : (x + y * 2) % 7 === 0 ? '#2b2735' : 'rgba(14,12,20,0.78)';
      px(v * 13 + x, y, c);
    }
    for (const [x, y] of [[19, 3], [20, 4], [19, 5], [20, 6], [21, 7], [20, 8]]) px(x, y, '#5a5568');
  });
  out.hudSoul = mk(46, 36, px => {
    const cx = 22.5, cy = 17.5;
    for (let y = 0; y < 36; y++) for (let x = 0; x < 46; x++) {
      const d = Math.hypot(x - cx, y - cy), a = Math.atan2(cy - y, x - cx);
      if (d <= 16.6 && d > 12.4) { const lit = Math.cos(a - 2.2); px(x, y, d > 15.7 || d < 13.2 ? '#1c141c' : lit > 0.55 ? '#ffe9a8' : lit > -0.1 ? '#d9a441' : lit > -0.6 ? '#a8742c' : '#73501f'); }
    }
    for (let i = 0; i < 3; i++) for (const sdx of [-1, 1]) for (let k = 0; k < 6 - i; k++) { const x = Math.round(cx + sdx * (17 + k)), y = Math.round(cy - 3 + i * 3 - k * (0.5 - i * 0.12)); px(x, y, k === 5 - i ? '#fff3c4' : '#d9a441'); px(x, y + 1, '#73501f'); }
    for (const [dx, dy, c] of [[0, -18, '#1c141c'], [-1, -17, '#c9f1ff'], [0, -17, '#ffffff'], [1, -17, '#8fd0e8'], [0, -16, '#5aa0c0'], [-1, -16, '#1c141c'], [1, -16, '#1c141c']]) px(Math.round(cx - 0.5) + dx, Math.round(cy - 0.5) + dy + 1, c);
    px(15, 9, '#ffffff'); px(14, 10, '#ffffff'); px(13, 12, '#fff3c4');
  });
  out.hudRosary = mk(11, 11, px => { for (const [bx, by] of [[2, 2], [5, 5], [8, 8]]) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const d = Math.hypot(x, y); if (d <= 2.3) px(bx + x, by + y, d > 1.6 ? '#3a2410' : x + y < -1 ? '#ffe7a1' : x + y > 1 ? '#a8742c' : '#e0a94a'); } });
  return out;
}
