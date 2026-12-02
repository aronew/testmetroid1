// QA: enter every arena and boss room from every gate, trigger the lock-in, and check that what you must
// fight actually appears in the space you are in (inside the room, not in rock, reachable through open air),
// and that the room unlocks again once it is cleared.
const T = (name, fn) => ({ name, fn });
module.exports = [T('arenas + bosses unlock', async () => {
  const W = game.assets.world, P = game.player, issues = [], seen = [];
  const lockRooms = [];
  for (const r of W.rooms) { const d = game.assets.roomBundle ? game.assets.roomBundle[r.id] : await (await fetch(`data/rooms/${r.id}.json`)).json(); if (d.objects.some(o => o.k === 'arena' || o.k === 'boss')) lockRooms.push(d); }
  const open = (room, x, y) => !room.solid(x, y);
  const region = (room, sx, sy) => { const seenC = new Set(), q = [[sx, sy]]; seenC.add(sy * room.w + sx); while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= room.w || ny >= room.h || !open(room, nx, ny)) continue; const k = ny * room.w + nx; if (!seenC.has(k)) { seenC.add(k); q.push([nx, ny]); } } } return seenC; };
  for (const d of lockRooms) {
    for (const g of d.gates) {
      for (const k of Object.keys(game.save.flags)) if (k.startsWith('arena:') || k.startsWith('boss:')) delete game.save.flags[k];
      game.save.hp = game.save.maxHp = 9;
      await game.loadRoom(d.id, g.id); const room = game.room; game.sim([[150, '']]); game.save.hp = 9;
      const tag = `${d.id} via ${g.id}`; if (game.room !== room) { issues.push(tag + ': bounced out on entry'); continue; }
      const reg = region(room, Math.floor(P.x), Math.floor(P.y + 0.5));
      // walk (teleport) toward the trigger, staying on footing in the player's region
      const a = game.arena, b = game.bossRef; const tx = a ? a.x : b.x, ty = a ? a.y : b.y;
      let best = null; for (let y = 1; y < room.h - 2; y++) for (let x = 1; x < room.w - 1; x++) if (game.standable(x, y) && reg.has(y * room.w + x)) { const dd = Math.hypot(x + 0.5 - tx, y - ty); if (!best || dd < best.d) best = { x: x + 0.5, y, d: dd }; }
      if (!best) { issues.push(tag + ': no footing near the trigger'); continue; }
      if (best.d > 7) seen.push(`${tag}: trigger at ${tx.toFixed(1)},${ty} is ${best.d.toFixed(1)} tiles from any footing you can reach`);
      P.place(best.x, best.y + 0.01); game.sim([[90, '']]);
      const locked = game.arenaLocked(); if (!locked) { issues.push(`${tag}: did not lock in (state ${a ? a.state : b.state})`); continue; }
      let waves = 0, stuck = false;
      for (let t = 0; t < 40 && game.arenaLocked(); t++) {
        await new Promise(res => setTimeout(res, 40)); game.sim([[60, '']]);
        const alive = game.enemies.filter(e => !e.dead);
        for (const e of alive) {
          const ex = Math.floor(e.x), ey = Math.floor(e.y + 0.3);
          const where = `${e.def.name} at ${e.x.toFixed(1)},${e.y.toFixed(1)}`;
          if (!(e.x > 0 && e.x < room.w && e.y > -1 && e.y < room.h)) { issues.push(`${tag}: ${where} is outside the room`); stuck = true; }
          else if (!((game.arena && game.arena.region) || reg).has(ey * room.w + ex) && !((game.arena && game.arena.region) || reg).has((ey + 1) * room.w + ex) && !(e.boss && Math.abs(e.x - P.x) < 16)) { issues.push(`${tag}: ${where} is not in the player's space`); stuck = true; }
          e.takeHit(99999, 1, 0, true); }
        if (alive.length) waves++;
      }
      if (game.arenaLocked()) issues.push(`${tag}: still locked after clearing (${waves} waves seen${a ? ', arena state ' + a.state + ', wave ' + a.wave + '/' + a.waves.length + ', spawning ' + !!a.spawning : ''})`);
      seen.push(`${tag}: ${waves} waves`);
      if (stuck) continue;
    }
  }
  return { rooms: lockRooms.length, entries: seen.length, problems: issues.length, issues: issues.slice(0, 40) };
})];
