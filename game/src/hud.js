// HUD: masks, soul vessel and currency are drawn as pixel sprites over the frame; titles, prompts,
// dialogue, shop and the world map use a DOM overlay scaled to the canvas.
import { VIEW_W, VIEW_H, SOUL_MAX, ABILITY_INFO } from './config.js';

const ZONE_COL = { mothroot: '#8f9bd6', lullhaven: '#e0a86a', glasswater: '#5fc7c9', thornveil: '#7fc46a', quartzwarren: '#c58be0', sorrowfen: '#a3ad5a', emberworks: '#e7774a', vespercloister: '#d9c9f0', galecrest: '#bfe2f5', reveriecrown: '#f5c2e6' };
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

export class Hud {
  constructor(game) {
    this.g = game; this.pulseT = { hp: 0, soul: 0 }; this.shownHp = 0; this.titleT = 0; this.promptText = null; this.mapOpen = false; this.dialog = null; this.bannerT = 0; this.bossBar = null; this.coinShown = 0; this.hpAnim = [];
    const el = this.el = document.getElementById('ui');
    el.innerHTML = `
      <div id="title"><div class="sub"></div><div class="name"></div><div class="rule"></div></div>
      <div id="prompt"></div>
      <div id="banner"><div class="k"></div><div class="t"></div><div class="d"></div></div>
      <div id="boss"><div class="bn"></div><div class="bar"><i></i><b></b></div></div>
      <div id="dialog"><div class="who"></div><div class="txt"></div><div class="opts"></div></div>
      <div id="map"><canvas width="320" height="180"></canvas><div class="legend"></div></div>
      <div id="toast"></div>
      <div id="pause"><h1>Paused</h1><div class="keys"></div></div>
      <div id="start"><div class="logo">THE SLEEPING REACH</div><div class="tag">a dream of two hundred rooms</div><div class="press">click or press any key</div></div>`;
    this.q = s => el.querySelector(s);
  }
  layout() { const g = this.g.gfx; this.el.style.width = g.cssW + 'px'; this.el.style.height = g.cssH + 'px'; this.el.style.setProperty('--s', (g.cssW / VIEW_W).toFixed(4)); const cv = this.q('#map canvas'); if (cv) { cv.width = VIEW_W; cv.height = VIEW_H; } }
  pulse(k) { this.pulseT[k] = 0.35; }
  areaTitle(name, sub) { if (this.g.noTitle) return; this.q('#title .name').textContent = name; this.q('#title .sub').textContent = sub || ''; this.titleT = 4.2; const t = this.q('#title'); t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); }
  prompt(t) { if (this.dialog) t = null; if (t !== this.promptText) { this.promptText = t; const p = this.q('#prompt'); p.textContent = t || ''; p.classList.toggle('show', !!t); } }
  toast(t) { const e = this.q('#toast'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  banner(kicker, title, desc) { const b = this.q('#banner'); b.querySelector('.k').textContent = kicker; b.querySelector('.t').textContent = title; b.querySelector('.d').textContent = desc; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); this.bannerT = 4.5; }
  abilityBanner(a) { const i = ABILITY_INFO[a] || { title: a, text: '' }; this.banner('Ability gained', i.title, i.text); }
  boss(b) { this.bossBar = b; const e = this.q('#boss'); e.classList.toggle('show', !!b); if (b) e.querySelector('.bn').textContent = b.name; }
  // dialog: {who, lines:[...], options:[{label, fn, disabled}]}
  say(who, lines, options, done) { this.dialog = { who, lines: Array.isArray(lines) ? lines : [lines], i: 0, options, done, sel: 0, shown: 0 }; this.q('#dialog').classList.add('show'); this._dlg(); }
  _dlg() {
    const d = this.dialog, e = this.q('#dialog'); if (!d) return; e.querySelector('.who').textContent = d.who; e.querySelector('.txt').textContent = d.lines[d.i].slice(0, Math.floor(d.shown));
    const last = d.i === d.lines.length - 1 && d.shown >= d.lines[d.i].length; const o = e.querySelector('.opts');
    o.innerHTML = last && d.options ? d.options.map((p, i) => `<div class="${i === d.sel ? 'sel' : ''} ${p.disabled ? 'dis' : ''}">${p.label}</div>`).join('') : '';
  }
  closeDialog() { const d = this.dialog; this.dialog = null; this.q('#dialog').classList.remove('show'); if (d && d.done) d.done(); }
  updateDialog(dt) {
    const d = this.dialog, I = this.g.input; if (!d) return false; const line = d.lines[d.i];
    if (d.shown < line.length) { const before = Math.floor(d.shown); d.shown = Math.min(line.length, d.shown + dt * 55); if (Math.floor(d.shown) !== before && Math.floor(d.shown) % 3 === 0) this.g.audio.play('text'); if (I.pressed.confirm || I.pressed.attack) d.shown = line.length; this._dlg(); return true; }
    const last = d.i === d.lines.length - 1;
    if (last && d.options) {
      if (I.pressed.up) { d.sel = (d.sel + d.options.length - 1) % d.options.length; this.g.audio.play('ui'); } if (I.pressed.down) { d.sel = (d.sel + 1) % d.options.length; this.g.audio.play('ui'); }
      if (I.pressed.confirm || I.pressed.attack) { const o = d.options[d.sel]; if (!o.disabled) { this.g.audio.play('ui'); const r = o.fn && o.fn(); if (r !== 'keep') this.closeDialog(); else { d.options = typeof d.refresh === 'function' ? d.refresh() : d.options; } } }
      if (I.pressed.pause) this.closeDialog();
      if (this.dialog) this._dlg(); return true;
    }
    if (I.pressed.confirm || I.pressed.attack || I.pressed.interact) { this.g.audio.play('ui'); if (last) this.closeDialog(); else { d.i++; d.shown = 0; this._dlg(); } }
    return true;
  }

  update(dt) {
    for (const k in this.pulseT) this.pulseT[k] = Math.max(0, this.pulseT[k] - dt);
    if (this.bossBar) { const b = this.bossBar, e = this.q('#boss'); const k = Math.max(0, b.hp / b.maxHp); e.querySelector('b').style.width = (k * 100) + '%'; this._lag = Math.max(k, (this._lag ?? 1) - dt * 0.25); e.querySelector('i').style.width = (this._lag * 100) + '%'; if (b.remove || (b.dead && b.deadT > 2)) this.boss(null); } else this._lag = 1;
    const c = this.g.save.rosaries; if (this.coinShown !== c) { const d = c - this.coinShown; this.coinShown += Math.sign(d) * Math.max(1, Math.round(Math.abs(d) * Math.min(1, dt * 8))); }
  }
  // sprites over the composite (HUD layer coordinates: x right, y up, 0..480 x 0..270)
  draw() {
    const g = this.g, L = g.gfx.layers.hud, A = g.assets, s = g.save, t = g.time; if (g.state === 'title') return;
    const top = VIEW_H - 6;
    const P = g.proc;
    // soul vessel: liquid level inside a gold frame
    const sx = 4, sy = top - 21, cx = sx + 14, cy = sy + 11, k = s.soul / SOUL_MAX, pr = this.pulseT.soul > 0 ? 1 : 0, R = 7;
    for (let y = -R; y <= R; y++) { const hw = Math.floor(Math.sqrt(R * R - y * y) + 0.5); const lvl = (y + R) / (2 * R); const fill = lvl <= k && k > 0; const surf = fill && lvl > k - 0.12; const wob = Math.sin(t * 3 + y * 0.6) * 0.05;
      L.rect(cx - hw, cy + y, hw * 2, 1, fill ? (surf ? [1, 1, 1] : [0.55 + wob + pr * 0.3, 0.74 + wob + pr * 0.2, 1.0]) : [0.04, 0.05, 0.09], fill ? 1 : 0.85); }
    if (k > 0) L.quad(A.glow, 0, 0, 64, 64, cx - 12, cy - 12, 24, 24, { color: [0.55, 0.75, 1], alpha: 0.15 + k * 0.2 + pr * 0.3, add: true });
    L.quad(P.hudSoul, 0, 0, 28, 22, sx, sy, 28, 22, {});
    // masks
    const MW = P.maskW, MH = P.maskH;
    for (let i = 0; i < s.maxHp; i++) {
      const full = i < s.hp, mx = 34 + i * (MW + 1), my = top - MH + 1; const hit = this.pulseT.hp > 0;
      const sh = !full && hit && i === s.hp ? Math.round(Math.sin(t * 70) * 1.5) : 0, pop = full && hit && this.pulseT.hp > 0.22 ? 1 : 0;
      L.quad(P.hudMask, full ? 0 : MW, 0, MW, MH, mx + sh, my - pop, MW, MH, { flash: pop ? 1 : 0 });
    }
    // rosaries (hidden until the player has some)
    if (this.coinShown > 0 || s.rosaries > 0) { const rx = 35, ry = top - 25; L.quad(P.hudRosary, 0, 0, 11, 11, rx, ry - 1, 11, 11, {}); this.text(L, String(Math.max(0, this.coinShown | 0)), rx + 13, ry - 2, [1, 0.93, 0.78]); }
  }
  // pixel text from the font atlas (y = bottom of the 12 px line)
  text(L, str, x, y, col = [1, 1, 1], shadow = true) {
    const F = this.g.assets.font; if (!F) return this._num(L, x, y + 3, +str || 0, col); let cx = x;
    for (const ch of str) { const gl = F.glyphs[ch]; if (!gl) { cx += 4; continue; } if (shadow) L.quad(F.tex, gl.x, gl.y, gl.w, F.cell, cx + 1, y - 1, gl.w, F.cell, { flash: -1, color: [0.02, 0.02, 0.05], alpha: 0.9 }); L.quad(F.tex, gl.x, gl.y, gl.w, F.cell, cx, y, gl.w, F.cell, { flash: -1, color: col }); cx += gl.w + 1; }
    return cx - x;
  }
  _num(L, x, y, n, col) { const s = String(Math.max(0, n | 0)); for (let i = 0; i < s.length; i++) { const d = DIGITS[+s[i]]; for (let p = 0; p < 15; p++) if (d[p] === '1') { L.rect(x + i * 5 + (p % 3) + 1, y + 5 - Math.floor(p / 3) - 1, 1, 1, [0, 0, 0], 0.6); L.rect(x + i * 5 + (p % 3), y + 5 - Math.floor(p / 3), 1, 1, col); } } }

  // ------------------------------------------------------------ map
  toggleMap(on) { this.mapOpen = on ?? !this.mapOpen; this.mapPan = { x: 0, y: 0 }; this.q('#map').classList.toggle('show', this.mapOpen); this.el.classList.toggle('mapopen', this.mapOpen); if (this.mapOpen) this.drawMap(); }
  drawMap() {
    const g = this.g, W = g.assets.world, cv = this.q('#map canvas'), c = cv.getContext('2d'), s = g.save; c.imageSmoothingEnabled = false; c.clearRect(0, 0, cv.width, cv.height);
    const rooms = W.rooms.filter(r => r.rect); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const r of rooms) { x0 = Math.min(x0, r.rect.x); y0 = Math.min(y0, r.rect.y); x1 = Math.max(x1, r.rect.x + r.rect.w); y1 = Math.max(y1, r.rect.y + r.rect.h); }
    // fixed zoom, centred on the current room, pannable with the direction keys
    const sc = 6, cur = W.rooms.find(r => r.id === g.room.id), cr = (cur && cur.rect) || this._lastRect || rooms[0].rect; this._lastRect = cr; this.mapPan = this.mapPan || { x: 0, y: 0 };
    const ox = Math.round(cv.width / 2 - (cr.x + cr.w / 2 - x0) * sc - this.mapPan.x), oy = Math.round((cv.height - 18) / 2 - (cr.y + cr.h / 2 - y0) * sc - this.mapPan.y);
    const all = g.debugAll; let seen = Object.keys(s.visited).length; const blink = Math.floor(performance.now() / 250) % 2;
    for (const r of rooms) {
      const v = s.visited[r.id] || all; const adj = !v && r.gates.some(gt => s.visited[gt.to]); if (!v && !adj) continue;
      const x = ox + (r.rect.x - x0) * sc, y = oy + (r.rect.y - y0) * sc, w = r.rect.w * sc - 1, h = r.rect.h * sc - 1;
      c.globalAlpha = v ? 1 : 0.3; c.fillStyle = ZONE_COL[r.zone] || '#aaa'; c.fillRect(x, y, w, h); c.fillStyle = 'rgba(8,8,16,0.6)'; if (w > 2 && h > 2) c.fillRect(x + 1, y + 1, w - 2, h - 2);
      if (v) { const cx = x + (w >> 1), cy = y + (h >> 1); const mark = r.bench ? '#ffe7a1' : r.boss ? (s.flags['boss:' + r.id] ? '#6b6659' : '#ff6a5a') : r.grant && !s.flags['grant:' + r.id] ? '#ffffff' : r.token && !s.flags['tok:' + r.id] ? '#c9f1ff' : null; if (mark) { c.fillStyle = mark; c.fillRect(cx, cy, 1, 1); if (r.boss || r.grant) { c.fillRect(cx - 1, cy, 3, 1); c.fillRect(cx, cy - 1, 1, 3); } } }
      if (r.id === g.room.id && blink) { c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1); }
    }
    c.globalAlpha = 1; const z = W.zones.find(z => z.id === g.room.zone); const ab = Object.keys(s.abilities).filter(a => s.abilities[a]); const tk = Object.keys(s.tokens).length;
    this.q('#map .legend').innerHTML = `<span style="color:#fff3c4">${z ? z.name : ''}</span><span>${Math.min(seen, W.rooms.length)}/${W.rooms.length}</span><span>Sigils ${tk}/5</span>`;
  }
  pause(on) { this.q('#pause').classList.toggle('show', on); if (on) this.q('#pause .keys').innerHTML = [['Move', 'Arrows / WASD'], ['Jump', 'Z / Space'], ['Attack (hold: heavy)', 'X / J'], ['Dash', 'C / Shift'], ['Bow', 'F'], ['Spell', 'V'], ['Grapple', 'E'], ['Heal (hold)', 'Q'], ['Interact', 'Up'], ['Map', 'Tab / M'], ['Mute', 'N']].map(k => `<div><span>${k[0]}</span><b>${k[1]}</b></div>`).join(''); }
  start(on) { this.q('#start').classList.toggle('show', on); }
}
export { ZONE_COL };
