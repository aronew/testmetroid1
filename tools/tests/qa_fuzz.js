// QA: random play across random rooms with every ability; looks for crashes, NaN, leaving the world, stuck states.
const T = (name, fn) => ({ name, fn });
module.exports = [T('fuzz', async () => {
  const W = game.assets.world, P = game.player, keys = ['left', 'right', 'jump', 'attack', 'dash', 'up', 'down', 'grapple', 'bow', 'cast', 'heal'];
  for (const a of ['dash', 'walljump', 'doublejump', 'grapple', 'bow', 'spell']) game.save.abilities[a] = 1; for (const z of W.tokenGate.from) game.save.tokens['token:' + z] = 1;
  const errs = []; window.addEventListener('error', e => errs.push(String(e.message)));
  let seed = 7; const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const issues = [], visited = new Set(); let frames = 0, deaths = 0, transitions = 0;
  for (let run = 0; run < 60; run++) {
    const room = W.rooms[Math.floor(R() * W.rooms.length)]; await game.loadRoom(room.id, room.gates[Math.floor(R() * room.gates.length)].id); visited.add(room.id);
    let held = '', hold = 0, stuckCtl = 0, last = game.room.id;
    for (let i = 0; i < 1200; i++) {
      if (hold-- <= 0) { held = [keys[Math.floor(R() * 2)], R() < 0.5 ? keys[2 + Math.floor(R() * (keys.length - 2))] : ''].filter(Boolean).join('+'); hold = 5 + Math.floor(R() * 40); }
      try { game.sim([[1, held]]); } catch (e) { issues.push('exception in ' + game.room.id + ': ' + e.message); break; }
      frames++; if (game.save.hp < 9) { deaths += 0; } game.save.hp = game.save.maxHp = 9; if (P.dead) { deaths++; P.dead = false; P.control = true; break; }
      if (!isFinite(P.x) || !isFinite(P.y)) { issues.push('NaN in ' + game.room.id); break; }
      if (P.y < -3 || P.y > game.room.h + 3 || P.x < -3 || P.x > game.room.w + 3) { if (!game.transition) issues.push(`out of bounds in ${game.room.id} at ${P.x.toFixed(1)},${P.y.toFixed(1)}`); }
      if (!P.control && !game.transition && !game.respawning && !game.entryArc && !P.sitting) { if (++stuckCtl > 600) { issues.push('control stuck off in ' + game.room.id); break; } } else stuckCtl = 0;
      if (game.transition) { transitions++; await new Promise(r => setTimeout(r, 250)); game.sim([[30, '']]); visited.add(game.room.id); }
      if (game.room.id !== last) { last = game.room.id; visited.add(last); }
    }
    if (game.hud.dialog) game.hud.closeDialog(); if (game.hud.mapOpen) game.hud.toggleMap(false); P.sitting = false;
  }
  return { seconds: Math.round(frames / 120), roomsVisited: visited.size, transitions, deaths, issues: [...new Set(issues)].slice(0, 20), pageErrors: [...new Set(errs)].slice(0, 10) };
})];
