// QA: fight every enemy type and every boss with a simple bot in a flat arena; the player cannot die.
const T = (name, fn) => ({ name, fn });
const arena = `async () => { const W = 70, H = 30, rows = []; for (let r = 0; r < H; r++) { const y = H - 1 - r; let row = ''; for (let x = 0; x < W; x++) row += (y < 4 || x < 2 || x >= W - 2 || y >= H - 2) ? '#' : ' '; rows.push(row); }
  await game.loadRoom({ id: 'qa_arena', zone: 'mothroot', role: 'room', w: W, h: H, biome: 'cavern', type: 'chamber', dark: false, gates: [], rows, locks: [], surfaces: { noSlide: [], climbable: [], roof: [], noClamber: [] }, hazards: [], objects: [], beats: {}, enemies: [], waves: null, boss: null, look: game.assets.world && game.room.data.look }, { x: 20, y: 4 }); }`;
const fight = `async (name, isBoss) => { const W = game.assets.world, P = game.player, def = isBoss ? W.bosses[name] : W.roster[name];
  for (const e of game.enemies) e.remove = true; game.enemies = []; game.projs = []; game.shocks = []; game.rains = []; game.loot = []; game.bossRef = null;
  const art = await game.assets.loadEnemy(name); const mod = await import('./src/enemies.js');
  const e = isBoss ? new mod.Boss(game, { ...def, tier: 2 }, 45, 4, art, game.assets.enemySlug(name)) : new mod.Enemy(game, def, 40, def.ai === 'flyer' ? 7 : 4, art, { mode: def.ai === 'flyer' ? 'air' : 'floor' });
  if (isBoss) { e.arena = { x0: 3, x1: 67 }; game.bossRef = e; } game.enemies.push(e);
  P.place(26, 4.001); P.face = 1; game.save.needle = 2; game.save.hp = game.save.maxHp = 9;
  const seen = { attacks: new Set(), projectiles: 0, shocks: 0, rains: 0, hurtPlayer: 0 }; let swings = 0, frames = 0, minY = 99, maxY = -99, nan = false, stuckWall = 0;
  if (isBoss) game.startBoss(e);
  const hp0 = e.hp; let lastHp = 9;
  while (frames < 120 * 60 && !e.dead) {
    frames++; P.invul = 0.5; const dx = e.x - P.x, dy = (e.y + e.h / 2) - (P.y + 0.7); P.face = dx >= 0 ? 1 : -1; const dir = dx >= 0 ? 'right' : 'left'; let k = '';
    if (Math.abs(dx) > 2.2 + e.w / 2) k = dir; else if (frames % 14 === 0) { k = dy > 1.6 ? 'up+attack' : 'attack'; swings++; }
    if (dy > 2.2 && Math.abs(dx) < 4.5 && P.onGround) k = 'jump+' + dir; else if (!P.onGround && P.vy < 4 && dy > 0.8 && frames % 8 === 0) { k = 'up+attack'; swings++; } else if (!P.onGround && P.vy > 0) k = 'jump';
    game.sim([[1, k]]); if (game.save.hp < lastHp) seen.hurtPlayer++; game.save.hp = 9; lastHp = 9;
    if (e.cur) seen.attacks.add(e.cur); if (e.state === 'strike' || e.state === 'wind') seen.attacks.add(e.state);
    seen.projectiles = Math.max(seen.projectiles, game.projs.length); seen.shocks = Math.max(seen.shocks, game.shocks.length); seen.rains = Math.max(seen.rains, game.rains.length);
    minY = Math.min(minY, e.y); maxY = Math.max(maxY, e.y); if (!isFinite(e.x) || !isFinite(e.y)) { nan = true; break; }
    if (frames > 60 * 120 * 0.5 && e.hp === hp0) break;   // no damage at all after 30 s: give up
  }
  game.sim([[60, '']]);
  return { name, ai: def.ai || 'boss', hp: hp0, dead: e.dead, secs: +(frames / 120).toFixed(1), swings, attacks: [...seen.attacks].join('/'), proj: seen.projectiles, shocks: seen.shocks, rains: seen.rains, hitPlayer: seen.hurtPlayer, loot: game.loot.length, phase: e.phase, yRange: [+minY.toFixed(1), +maxY.toFixed(1)], nan, removed: e.remove };
}`;
module.exports = [
  T('arena', new Function(`return (${arena})().then(() => game.room.id)`)),
  T('enemies', new Function(`return (async () => { const f = ${fight}; const out = []; for (const n of Object.keys(game.assets.world.roster)) { try { out.push(await f(n, false)); } catch (err) { out.push({ name: n, error: String(err).slice(0, 200) }); } } return out; })()`)),
  T('bosses', new Function(`return (async () => { const f = ${fight}; const out = []; for (const n of Object.keys(game.assets.world.bosses)) { try { out.push(await f(n, true)); } catch (err) { out.push({ name: n, error: String(err).slice(0, 200) }); } } return out; })()`)),
];
