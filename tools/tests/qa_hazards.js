// QA: touch every hazard in every room and check the respawn point is safe.
const T = (name, fn) => ({ name, fn });
module.exports = [T('hazard respawns', async () => {
  const W = game.assets.world, P = game.player, issues = []; let n = 0;
  for (const r of W.rooms) {
    await game.loadRoom(r.id, null); const room = game.room; if (!room.hazards.length) continue; for (const e of game.enemies) e.remove = true; game.enemies = [];
    for (const h of room.hazards.slice(0, 6)) {
      if (game.room !== room) { issues.push(r.id + ' left the room after a respawn -> ' + game.room.id); break; }
      n++; game.save.hp = game.save.maxHp = 9; P.dead = false; P.invul = 0; P.entryShield = 0; P.hurtT = 0;
      // stand on the safe footing nearest the hazard, then step into it
      const mx = (h.box[0] + h.box[2]) / 2 + 0.5, my = h.box[1]; let sx = null, sy = null;
      for (let d = 0; d < 14 && sx === null; d++) for (const x of [Math.floor(mx) - d, Math.floor(mx) + d]) for (let y = Math.max(1, my - 6); y < Math.min(room.h - 2, my + 8); y++) if (game.standable(x, y)) { sx = x + 0.5; sy = y; break; }
      if (sx === null) { const q = game.nearestStandable(mx, my, 45); if (q) { sx = q.x; sy = q.y; } }
      if (sx === null) { issues.push(r.id + ' hazard at ' + h.box + ': no safe footing nearby'); continue; }
      game.entryArc = null; game.autoWalk = null; P.control = true; P.place(sx, sy + 0.01); game.sim([[30, '']]);
      let hx = mx, hy = my + 0.2; outer: for (let y = h.box[1]; y <= h.box[3]; y++) for (let x = h.box[0]; x <= h.box[2]; x++) if (room.hazardAt(x, y)) { hx = x + 0.5; hy = h.ceiling && !room.hazardAt(x, h.box[1]) ? y - P.h + 0.3 : y + 0.2; break outer; }
      P.x = hx; P.y = hy; P.vx = P.vy = 0; P.invul = 0; game.sim([[2, '']]);
      await new Promise(res => setTimeout(res, 20)); for (let i = 0; i < 80; i++) { game.sim([[1, '']]); } await new Promise(res => setTimeout(res, 30)); game.sim([[90, '']]);
      const hp = game.save.hp, cx = Math.floor(P.x), cy = Math.floor(P.y);
      const safe = !room.hazardAt(cx, cy) && !room.hazardAt(cx, cy - 1) && room.solid(cx, cy - 1) || P.onGround;
      if (hp > 8) issues.push(`${r.id} ${h.type} at ${h.box}: no damage taken`);
      if (hp < 7) issues.push(`${r.id} ${h.type} at ${h.box}: damage loop (hp ${hp})`);
      if (!safe) issues.push(`${r.id} ${h.type} at ${h.box}: respawned unsafe at ${P.x.toFixed(1)},${P.y.toFixed(1)}`);
      if (P.dead) { issues.push(r.id + ' died'); P.dead = false; }
    }
  }
  const kinds = {}; for (const i of issues) { const k = (i.split(': ')[1] || i.replace(/^\S+ /, '')).replace(/[\d.,-]+/g, '#'); kinds[k] = (kinds[k] || 0) + 1; }
  return { tested: n, problems: issues.length, kinds, issues: issues.slice(0, 40) };
})];
