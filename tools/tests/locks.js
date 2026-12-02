// Verifies ability locks under the real controller: every dash-gap lock in the world must be impossible
// without dash and possible with it (searching over jump / dash timings from both sides).
const T = (name, fn) => ({ name, fn });
const tryGap = `async (roomId, gateId, abilities) => {
  game.save.abilities = { ...abilities }; await game.loadRoom(roomId, null); const r = game.room, g = r.gateById[gateId], P = game.player;
  // find the pit on the gate's floor line: first run of non-solid support cells walking inward from the gate
  const dir = g.dir === 'left' ? 1 : -1, fy = g.y - 1; let x = g.dir === 'left' ? 0 : r.w - 1; while (x >= 0 && x < r.w && r.solid(x, fy)) x += dir; const a = x; while (x >= 0 && x < r.w && !r.solid(x, fy)) x += dir; const b = x;   // pit spans a .. b-dir
  const width = Math.abs(b - a); if (width < 4 || width > 22) return { skip: true, width };
  const nearEdge = g.dir === 'left' ? a : a + 1, farEdge = g.dir === 'left' ? b : b + 1;           // world x of the two lips
  let ok = false, best = 1e9;
  for (const from of [0, 1]) {                       // 0: from the inside toward the gate, 1: from the gate toward the inside
    const startX = from === 0 ? farEdge + dir * 2.5 : nearEdge - dir * 2.5, goalSide = from === 0 ? -dir : dir, key = goalSide > 0 ? 'right' : 'left';
    const lipX = from === 0 ? farEdge : nearEdge, goalX = from === 0 ? nearEdge : farEdge;
    for (const late of [0, 2, 4, 6]) for (const ds of (abilities.dash ? [10, 30, 50, 70, 85, 100] : [-1])) for (const dj of (abilities.doublejump ? [40, 70, 95, 105] : [-1])) {
      P.place(startX, g.y + 0.001); P.hurtT = 0; P.invul = 9; P.dashCd = 0; P.canDash = true; P.dead = false; game.save.hp = 5; game.respawning = false; P.control = true; game.sim([[2, '']]);
      let n = 0; while (n++ < 200 && (lipX - P.x) * goalSide > 0.02 + (P.w / 2 - 0.14)) game.sim([[1, key]]);      // run to the last supported frame
      game.sim([[late, key]]); let f = 0, didD = false, didJ = false; game.sim([[1, key + '+jump']]);
      while (f++ < 260) { let k = key + '+jump'; if (dj >= 0 && f === dj && !didJ) { game.sim([[1, key]]); didJ = true; } if (ds >= 0 && f === ds && !didD) { k += '+dash'; didD = true; } game.sim([[1, k]]); if (P.onGround || P.y < g.y - 1.5 || game.respawning) break; }
      const crossed = P.onGround && Math.abs(P.y - g.y) < 0.6 && (P.x - goalX) * goalSide > -0.2; const miss = (goalX - P.x) * goalSide; if (crossed) ok = true; else if (P.y >= g.y - 1.5) best = Math.min(best, miss);
      if (ok) break;
    }
    if (ok) break;
  }
  return { width, crossed: ok };
}`;
module.exports = [
  T('dash-gap locks', new Function(`return (async () => { const W = game.assets.world, out = [], tryGap = ${tryGap}; const rooms = [];
    for (const r of W.rooms) { const d = await (await fetch('data/rooms/' + r.id + '.json')).json(); for (const l of d.locks) if (l.kind === 'gap' && l.ability === 'dash') rooms.push([r.id, l.gate, l.width]); }
    for (const [id, gate, w] of rooms) { const no = await tryGap(id, gate, {}); const yes = await tryGap(id, gate, { dash: 1 }); out.push(id + ':' + gate + ' w' + w + ' measured ' + no.width + ' | without dash: ' + (no.skip ? 'skip' : no.crossed ? 'CROSSED (lock broken)' : 'blocked') + ' | with dash: ' + (yes.skip ? 'skip' : yes.crossed ? 'crossed' : 'FAILED')); }
    return out; })()`)),
];
