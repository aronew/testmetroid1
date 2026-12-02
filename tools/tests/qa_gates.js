// QA: enter every room through every gate and check where the player ends up.
const T = (name, fn) => ({ name, fn });
module.exports = [
  T('gate entries', async () => {
    const W = game.assets.world, issues = [], P = game.player; let n = 0;
    const inSolid = () => { const r = game.room, hw = P.w / 2 - 0.02; for (let y = Math.floor(P.y + 0.05); y <= Math.floor(P.y + P.h - 0.05); y++) for (let x = Math.floor(P.x - hw); x <= Math.floor(P.x + hw); x++) if (r.solid(x, y)) return true; return false; };
    for (const r of W.rooms) for (const g of r.gates) {
      n++; game.save.abilities = { dash: 1, walljump: 1, doublejump: 1, grapple: 1 }; for (const z of W.tokenGate.from) game.save.tokens['token:' + z] = 1; game.save.hp = game.save.maxHp = 5; game.save.flags = {}; P.dead = false; P.invul = 0; P.hurtT = 0;
      for (const k in game.save.flags) delete game.save.flags[k]; game.save.flags.__all = 1; for (const rr of W.rooms) for (const gg of rr.gates) if (gg.object && gg.object.kind === 'lever') game.save.flags['lever:' + [rr.id, gg.to].sort().join('|')] = 1; for (const rr of [r.id]) {} await game.loadRoom(r.id, g.id); for (const gr of game.room.groups.values()) if (gr.kind !== 'brk' || game.entryArc === null) game.room.openGroup(gr, true); game.unstick(P); const startRoom = game.room.id;
      for (const e of game.enemies) e.remove = true; game.enemies = []; game.bossRef = null; game.arena = null;   // isolate movement from combat
      let left = null, stuck = 0, hit = false;
      for (let i = 0; i < 420; i++) { game.sim([[1, '']]); if (game.transition) { left = 'transition'; break; } if (game.room.id !== startRoom) { left = game.room.id; break; } if (game.save.hp < 5) hit = true; if (inSolid()) stuck++; }
      await new Promise(res => setTimeout(res, 5));
      const bad = [];
      if (stuck > 3) bad.push('inside solid ' + stuck + 'f');
      if (hit) bad.push('hurt on entry');
      if (left) bad.push('left room -> ' + left);
      if (!P.onGround && !left) bad.push('still airborne after 2s at ' + P.x.toFixed(1) + ',' + P.y.toFixed(1));
      if (!isFinite(P.x) || !isFinite(P.y)) bad.push('NaN position');
      if (bad.length) issues.push(r.id + ':' + g.id + '(' + g.dir + ') ' + bad.join('; '));
      if (game.transition) { await new Promise(res => setTimeout(res, 600)); game.transition = false; }
    }
    return { entries: n, problems: issues.length, issues: issues.slice(0, 60) };
  }),
  T('gate pairing', () => {
    const W = game.assets.world, byId = Object.fromEntries(W.rooms.map(r => [r.id, r])), bad = [];
    for (const r of W.rooms) for (const g of r.gates) { const t = byId[g.to]; const back = t && t.gates.find(x => x.id === g.entry); if (!t) bad.push(r.id + ':' + g.id + ' -> missing room ' + g.to); else if (!back) bad.push(r.id + ':' + g.id + ' -> missing gate ' + g.to + ':' + g.entry); else if (back.to !== r.id || back.entry !== g.id) bad.push(r.id + ':' + g.id + ' not reciprocal'); }
    return { bad };
  }),
];
