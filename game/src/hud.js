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
      <div id="map"><canvas width="960" height="540"></canvas><div class="legend"></div></div>
      <div id="toast"></div>
      <div id="pause"><h1>Paused</h1><div class="keys"></div></div>
      <div id="start"><div class="logo">THE SLEEPING REACH</div><div class="tag">a dream of two hundred rooms</div><div class="press">press any key</div></div>`;
    this.q = s => el.querySelector(s);
  }
  layout() { const g = this.g.gfx; this.el.style.width = g.cssW + 'px'; this.el.style.height = g.cssH + 'px'; this.el.style.setProperty('--s', (g.cssW / VIEW_W).toFixed(4)); }
  pulse(k) { this.pulseT[k] = 0.35; }
  areaTitle(name, sub) { this.q('#title .name').textContent = name; this.q('#title .sub').textContent = sub || ''; this.titleT = 4.2; const t = this.q('#title'); t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); }
  prompt(t) { if (t !== this.promptText) { this.promptText = t; const p = this.q('#prompt'); p.textContent = t || ''; p.classList.toggle('show', !!t); } }
  toast(t) { const e = this.q('#toast'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  banner(kicker, title, desc) { const b = this.q('#banner'); b.querySelector('.k').textContent = kicker; b.querySelector('.t').textContent = title; b.querySelector('.d').textContent = desc; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); this.bannerT = 4.5; }
  abilityBanner(a) { const i = ABILITY_INFO[a] || { title: a, text: '' }; this.banner('Ability gained', i.title, i.text); }
  boss(b) { this.bossBar = b; const e = this.q('#boss'); e.classList.toggle('show', !!b); if (b) e.querySelector('.bn').textContent = b.name; }
  // dialog: {who, lines:[...], options:[{label, fn, disabled}]}
  say(who, lines, options, done) { this.dialog = { who, lines: Array.isArray(lines) ? lines : [lines], i: 0, options, done, sel: 0, shown: 0 }; this.q('#dialog').classList.add('show'); this._dlg(); }
  _dlg() {
    const d = this.dialog, e = this.q('#dialog'); e.querySelector('.who').textContent = d.who; e.querySelector('.txt').textContent = d.lines[d.i].slice(0, Math.floor(d.shown));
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
      this._dlg(); return true;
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
    const top = VIEW_H - 10;
    const soul = A.object('hud_soul'), mask = A.object('hud_mask'), empty = A.object('hud_mask_empty');
    // soul vessel
    const sx = 10, sy = top - 30, k = s.soul / SOUL_MAX, pr = this.pulseT.soul > 0 ? 1 : 0;
    const R = 13; for (let y = -R; y <= R; y++) { const hw = Math.floor(Math.sqrt(R * R - y * y)); const fill = (y + R) / (2 * R) <= k; const wob = fill ? Math.sin(t * 3 + y * 0.6) * 0.06 : 0; L.rect(sx + 16 - hw, sy + 16 + y, hw * 2, 1, fill ? [0.86 + wob + pr * 0.14, 0.9 + wob, 1.0] : [0.05, 0.06, 0.1], fill ? 1 : 0.75); }
    if (k > 0) g.gfx.layers.hud.quad(A.glow, 0, 0, 64, 64, sx - 6, sy - 6, 44, 44, { color: [0.6, 0.75, 1], alpha: 0.25 + k * 0.3 + pr * 0.3, add: true });
    if (soul) L.quad(soul.tex, 0, 0, soul.w, soul.h, sx + 16 - Math.round(soul.w / 2), sy + 16 - Math.round(soul.h / 2), soul.w, soul.h, {});
    else { for (let a = 0; a < 40; a++) { const an = a / 40 * 6.283; L.rect(sx + 16 + Math.round(Math.cos(an) * 14), sy + 16 + Math.round(Math.sin(an) * 14), 1, 1, [0.9, 0.8, 0.5]); } }
    // masks
    for (let i = 0; i < s.maxHp; i++) {
      const full = i < s.hp, mx = 50 + i * 15, my = top - 16 + (full && this.pulseT.hp > 0 && i === s.hp - 1 ? 1 : 0); const o = full ? mask : empty;
      const sh = !full && this.pulseT.hp > 0 && i === s.hp ? Math.round(Math.sin(t * 60) * 1.5) : 0;
      if (o) L.quad(o.tex, 0, 0, o.w, o.h, mx + sh, my, o.w, o.h, { flash: full && this.pulseT.hp > 0.25 ? 1 : 0 });
      else { L.rect(mx + sh, my, 11, 13, full ? [0.95, 0.95, 1] : [0.12, 0.12, 0.18], full ? 1 : 0.8); if (full) { L.rect(mx + 2 + sh, my + 5, 2, 3, [0.1, 0.1, 0.15]); L.rect(mx + 7 + sh, my + 5, 2, 3, [0.1, 0.1, 0.15]); } }
    }
    // rosaries
    const ro = A.object('hud_rosary'); const rx = 50, ry = top - 31; if (ro) L.quad(ro.tex, 0, 0, ro.w, ro.h, rx, ry - 2, ro.w, ro.h, {}); else L.rect(rx + 2, ry + 1, 5, 5, [1, 0.8, 0.4]);
    this._num(L, rx + 16, ry, this.coinShown, [1, 0.93, 0.78]);
  }
  _num(L, x, y, n, col) { const s = String(Math.max(0, n | 0)); for (let i = 0; i < s.length; i++) { const d = DIGITS[+s[i]]; for (let p = 0; p < 15; p++) if (d[p] === '1') { L.rect(x + i * 5 + (p % 3) + 1, y + 5 - Math.floor(p / 3) - 1, 1, 1, [0, 0, 0], 0.6); L.rect(x + i * 5 + (p % 3), y + 5 - Math.floor(p / 3), 1, 1, col); } } }

  // ------------------------------------------------------------ map
  toggleMap(on) { this.mapOpen = on ?? !this.mapOpen; this.q('#map').classList.toggle('show', this.mapOpen); if (this.mapOpen) this.drawMap(); }
  drawMap() {
    const g = this.g, W = g.assets.world, cv = this.q('#map canvas'), c = cv.getContext('2d'), s = g.save; c.clearRect(0, 0, cv.width, cv.height);
    const rooms = W.rooms.filter(r => r.rect); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const r of rooms) { x0 = Math.min(x0, r.rect.x); y0 = Math.min(y0, r.rect.y); x1 = Math.max(x1, r.rect.x + r.rect.w); y1 = Math.max(y1, r.rect.y + r.rect.h); }
    const sc = Math.min((cv.width - 60) / (x1 - x0), (cv.height - 90) / (y1 - y0)), ox = (cv.width - (x1 - x0) * sc) / 2, oy = 50 + (cv.height - 90 - (y1 - y0) * sc) / 2;
    const all = g.debugAll; let seen = 0;
    for (const r of rooms) {
      const v = s.visited[r.id] || all; if (v) seen++; const adj = !v && r.gates.some(gt => s.visited[gt.to]); if (!v && !adj) continue;
      const x = ox + (r.rect.x - x0) * sc, y = oy + (r.rect.y - y0) * sc, w = r.rect.w * sc - 2, h = r.rect.h * sc - 2;
      c.globalAlpha = v ? 1 : 0.28; c.fillStyle = ZONE_COL[r.zone] || '#aaa'; c.beginPath(); c.roundRect(x + 1, y + 1, w, h, 3); c.fill();
      c.fillStyle = 'rgba(8,8,16,0.55)'; c.beginPath(); c.roundRect(x + 2.5, y + 2.5, w - 3, h - 3, 2); c.fill();
      if (v) { c.fillStyle = '#fff'; c.font = '700 9px Georgia'; c.textAlign = 'center'; const cx = x + w / 2 + 1, cy = y + h / 2 + 4; const ic = r.bench ? '⌂' : r.boss ? (s.flags['boss:' + r.id] ? '✕' : '☠') : r.grant ? (s.flags['grant:' + r.id] ? '' : '✦') : r.token ? (s.flags['tok:' + r.id] ? '' : '◆') : ''; if (ic) c.fillText(ic, cx, cy); }
      if (r.id === g.room.id) { c.globalAlpha = 0.6 + 0.4 * Math.sin(performance.now() / 200); c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w + 2, h + 2, 4); c.stroke(); }
    }
    c.globalAlpha = 1; c.fillStyle = '#e9e4d4'; c.font = '600 20px Georgia'; c.textAlign = 'center'; const z = W.zones.find(z => z.id === g.room.zone); c.fillText(z ? z.name.toUpperCase() : '', cv.width / 2, 30);
    const ab = Object.keys(s.abilities).filter(a => s.abilities[a]); const tk = Object.keys(s.tokens).length;
    this.q('#map .legend').innerHTML = `<span>${seen} / ${rooms.length} rooms</span><span>Needle ${s.needle + 1}</span><span>Shards ${s.shards}</span><span>Sigils ${tk} / 5</span><span>${ab.map(a => (ABILITY_INFO[a] || { title: a }).title).join(' · ') || 'no abilities yet'}</span><span>⌂ bench &nbsp; ☠ boss &nbsp; ✦ shrine &nbsp; ◆ sigil</span>`;
  }
  pause(on) { this.q('#pause').classList.toggle('show', on); if (on) this.q('#pause .keys').innerHTML = [['Move', 'Arrows / WASD'], ['Jump', 'Z / Space'], ['Attack (hold: heavy)', 'X / J'], ['Dash', 'C / Shift'], ['Bow', 'F'], ['Spell', 'V'], ['Grapple', 'E'], ['Heal (hold)', 'Q'], ['Interact', 'Up'], ['Map', 'Tab / M'], ['Mute', 'N']].map(k => `<div><span>${k[0]}</span><b>${k[1]}</b></div>`).join(''); }
  start(on) { this.q('#start').classList.toggle('show', on); }
}
export { ZONE_COL };
