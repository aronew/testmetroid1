// Wall-jump climbing on synthetic rooms: a single tall wall, and a 4-wide shaft.
const T = (name, fn) => ({ name, fn });
const mk = (kind) => `(async () => { const W = 60, H = 60, rows = []; for (let r = 0; r < H; r++) { const y = H - 1 - r; let row = ''; for (let x = 0; x < W; x++) { let s = y < 4; ${kind === 'wall' ? 's = s || (x >= 30 && y < 40);' : 's = s || ((x < 28 || x > 31) && y < 40 && y >= 4);'} row += s ? '#' : ' '; } rows.push(row); }
  const look = game.room.data.look; await game.loadRoom({ id: 'test_${kind}', zone: 'mothroot', role: 'room', w: W, h: H, biome: 'cavern', type: 'chamber', dark: false, gates: [{ id: 'left1', dir: 'left', to: 'mothroot_01', entry: 'left1', x: 2, y: 4 }], rows, locks: [], surfaces: { noSlide: [], climbable: [], roof: [], noClamber: [] }, hazards: [], objects: [], beats: {}, enemies: [], waves: null, boss: null, look }, { x: ${kind === 'wall' ? 26 : 29.5}, y: 4 }); })()`;
const climb = (toward) => `(() => { game.save.abilities = { walljump: 1 }; const P = game.player; game.sim([[30, '']]); let best = 0, pattern = null;
  for (const hold of [6, 10, 14, 18]) for (const gap of [4, 8, 12, 16, 22]) { P.place(P.x, 4.001); game.sim([[20, '']]); let max = 0;
    for (let cycle = 0; cycle < 30; cycle++) { game.sim([[hold, '${toward}+jump']]); game.sim([[gap, '${toward}']]); max = Math.max(max, P.y - 4); }
    if (max > best) { best = max; pattern = { hold, gap }; } }
  return { best: +best.toFixed(2), pattern }; })()`;
module.exports = [
  T('single wall room', new Function(`return ${mk('wall')}.then(() => game.room.id)`)),
  T('climb a single wall (hold toward it)', new Function(`return ${climb('right')}`)),
  T('reactive single-wall climb', new Function(`game.save.abilities = { walljump: 1 }; const P = game.player; P.place(26, 4.001); game.sim([[20, '']]); game.sim([[20, 'right+jump']]); let max = 0, kicks = 0, held = 0; for (let i = 0; i < 1500; i++) { let k = 'right'; if (P.wall && held === 0) { k += '+jump'; kicks++; held = 8; } else if (held > 0) { held--; if (held > 2) k += '+jump'; } game.sim([[1, k]]); max = Math.max(max, P.y - 4); } return { rise: +max.toFixed(2), kicks, top: P.y };`)),
  T('shaft room', new Function(`return ${mk('shaft')}.then(() => game.room.id)`)),
  T('climb a 4-wide shaft (alternate)', new Function(`game.save.abilities = { walljump: 1 }; const P = game.player; let best = 0; for (const hold of [8, 12, 16]) { P.place(29.5, 4.001); game.sim([[20, '']]); let dir = 'left', max = 0; for (let i = 0; i < 40; i++) { game.sim([[hold, dir + '+jump']]); game.sim([[6, dir]]); dir = dir === 'left' ? 'right' : 'left'; max = Math.max(max, P.y - 4); } best = Math.max(best, max); } return +best.toFixed(2);`)),
  T('reactive shaft climb', new Function(`game.save.abilities = { walljump: 1 }; const P = game.player; P.place(29.5, 4.001); game.sim([[20, '']]); game.sim([[20, 'left+jump']]); let max = 0, kicks = 0, held = 0, dir = 'left'; for (let i = 0; i < 1500; i++) { let k = dir; if (P.wall && held === 0) { dir = P.wall > 0 ? 'right' : 'left'; k = dir + '+jump'; kicks++; held = 8; } else if (held > 0) { held--; if (held > 2) k = dir + '+jump'; if (held === 0) dir = dir === 'left' ? 'right' : 'left'; } game.sim([[1, k]]); max = Math.max(max, P.y - 4); } return { rise: +max.toFixed(2), kicks };`)),
  T('no walljump: shaft', new Function(`game.save.abilities = {}; const P = game.player; P.place(29.5, 4.001); game.sim([[20, '']]); let max = 0; for (let i = 0; i < 40; i++) { game.sim([[12, 'left+jump']]); game.sim([[6, 'right']]); max = Math.max(max, P.y - 4); } return +max.toFixed(2);`)),
];
