// QA: every ability grant and sigil from a fresh save, the five-sigil gate, persistence, and UI screens.
const T = (name, fn) => ({ name, fn });
module.exports = [
  T('fresh save', () => { localStorage.clear(); Object.assign(game.save, { abilities: {}, tokens: {}, flags: {}, visited: {}, hp: 5, maxHp: 5, soul: 0, rosaries: 0, needle: 0 }); return 'ok'; }),
  T('grants in order', async () => {
    const W = game.assets.world, P = game.player, out = [];
    for (const step of W.progression) {
      await game.loadRoom(step.in, null); for (const e of game.enemies) e.remove = true; game.enemies = []; P.invul = 9;
      const isTok = !!step.collect;
      let obj = game.objs.find(o => isTok ? o.k === 'token' : o.k === 'grant');
      if (!obj && step.defeat) { const b = game.bossRef; if (!b) { out.push(step.step + ' no boss in ' + step.in); continue; } game.startBoss(b); game.sim([[200, '']]); b.invul = 0; b.state = 'idle'; b.hp = 1; b.takeHit(10, 1, 0, true); game.sim([[400, '']]); await new Promise(r => setTimeout(r, 50)); obj = game.objs.find(o => o.k === 'grant'); }
      if (!obj) { out.push(step.step + ' ' + (step.gain) + ': no object in ' + step.in); continue; }
      const fy = game._floorNear(obj.x, obj.y); P.place(obj.x + (obj.k === 'grant' && obj.via === 'npc' ? -1 : 0), fy + 0.01); game.sim([[30, '']]); game.sim([[2, 'interact']]); for (let i = 0; i < 400 && game.hud.dialog; i++) { game.hud.updateDialog(0.2); game.input.pressed.confirm = true; game.hud.updateDialog(0.01); game.input.pressed.confirm = false; } game.sim([[30, '']]);
      const got = isTok ? !!game.save.tokens[step.gain] : !!game.save.abilities[step.gain];
      out.push(`${step.step} ${step.gain} via ${step.via || (step.defeat ? 'boss' : 'shrine')} in ${step.in}: ${got ? 'OK' : 'FAILED'}`);
    }
    return out;
  }),
  T('five-sigil gate', async () => {
    const W = game.assets.world, out = []; const link = W.rooms.find(r => r.gates.some(g => g.lock && g.lock.some(k => k.startsWith('token:'))));
    const g = link.gates.find(g => g.lock && g.lock.some(k => k.startsWith('token:')));
    const tokens = { ...game.save.tokens };
    game.save.abilities.grapple = 1; const all = Object.fromEntries(W.tokenGate.from.map(z => ['token:' + z, 1]));
    for (const [label, toks] of [['without sigils', {}], ['with all five', all]]) {
      game.save.tokens = { ...toks }; await game.loadRoom(link.id, null); for (const e of game.enemies) e.remove = true; game.enemies = [];
      const seals = [...game.room.groups.values()].filter(s => s.kind === 'seal' && s.need.some(k => k.startsWith('token:')));
      for (const s of seals) { game.player.place(s.cx, game._floorNear(s.cx, s.cy - 2) + 0.01); game.sim([[10, '']]); }
      out.push(`${label}: ${seals.length} sigil seal(s) in ${link.id}, open=${seals.map(s => s.open).join(',')}`);
    }
    game.save.tokens = tokens; return out;
  }),
  T('save + reload', async () => { game.save.rosaries = 321; const b = game.objs.find(o => o.k === 'bench'); await game.loadRoom('mothroot_01', null); const bench = game.objs.find(o => o.k === 'bench'); game.player.place(bench.x, bench.y + 0.01); game.sim([[20, '']]); game.sim([[2, 'interact']]); game.sim([[20, '']]); const raw = JSON.parse(localStorage.getItem('sleeping-reach-save-v1') || 'null'); return { saved: !!raw, abilities: raw && Object.keys(raw.abilities), tokens: raw && Object.keys(raw.tokens).length, rosaries: raw && raw.rosaries, bench: raw && raw.bench }; }),
  T('ui screens', async () => {
    const I = game.input, r = {}; const press = async code => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); await new Promise(r => setTimeout(r, 120)); window.dispatchEvent(new KeyboardEvent('keyup', { code })); await new Promise(r => setTimeout(r, 120)); };
    await press('Escape'); r.pauseOpen = game.paused; await press('Escape'); r.pauseClosed = !game.paused;
    await press('KeyM'); r.mapOpen = game.hud.mapOpen; await press('ArrowLeft'); await press('KeyM'); r.mapClosed = !game.hud.mapOpen;
    await game.loadRoom('mothroot_15', null); const n = game.objs.find(o => o.k === 'npc'); game.player.place(n.x - 1, game._floorNear(n.x - 1, n.y) + 0.01); game.sim([[20, '']]); game.save.rosaries = 500; const needle0 = game.save.needle;
    game.sim([[2, 'interact']]); r.shopOpen = !!game.hud.dialog; for (let i = 0; i < 80; i++) game.hud.updateDialog(0.05); game.input.pressed.confirm = true; game.hud.updateDialog(0.01); game.input.pressed.confirm = false; r.boughtNeedle = game.save.needle === needle0 + 1; r.rosariesLeft = game.save.rosaries; if (game.hud.dialog) game.hud.closeDialog();
    return r;
  }),
];
