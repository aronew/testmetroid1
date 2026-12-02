// Measures the real movement envelope on a synthetic flat room (no ceiling), to calibrate the kit's design rules.
const T = (name, fn) => ({ name, fn });
const mkRoom = `(async () => { const W = 140, H = 60, rows = []; for (let r = 0; r < H; r++) { const y = H - 1 - r; rows.push(y < 4 ? '#'.repeat(W) : ' '.repeat(W)); }
  const look = game.room.data.look; await game.loadRoom({ id: 'test_flat', zone: 'mothroot', role: 'room', w: W, h: H, biome: 'cavern', type: 'chamber', dark: false, gates: [{ id: 'left1', dir: 'left', to: 'mothroot_01', entry: 'left1', x: 2, y: 4 }], rows, locks: [], surfaces: { noSlide: [], climbable: [], roof: [], noClamber: [] }, hazards: [], objects: [], beats: {}, enemies: [], waves: null, boss: null, look }, { x: 20, y: 4 }); })()`;
// best horizontal distance from the last grounded x to the landing x at the same height, over a small search of timings
const reach = `(opts) => { const P = game.player; let best = 0, bestCfg = null;
  const coy = opts.coyote ? [0, 4, 8, 10] : [0];
  for (const c of coy) for (const dj of (opts.dj ? [20, 35, 50, 60, 70, 80, 90, 100, 104] : [-1])) for (const ds of (opts.dash ? [5, 30, 50, 70, 90, 105, 120, 140, 160, 180] : [-1])) {
    P.place(20, 4.001); P.face = 1; P.canDash = true; P.dashCd = 0; P.airJumps = 0; game.sim([[40, 'right']]);
    // simulate walking off a ledge: we are on flat ground, so coyote is emulated by delaying the jump is not possible; instead measure pure jump and add coyote distance analytically
    const x0 = P.x; let n = 0, didDj = false, didDash = false; game.sim([[1, 'right+jump']]);
    while (n++ < 400) { let k = 'right+jump'; if (dj >= 0 && n === dj && !didDj) { game.sim([[1, 'right']]); didDj = true; k = 'right+jump'; } if (ds >= 0 && n === ds && !didDash) { k += '+dash'; didDash = true; } game.sim([[1, k]]); if (P.onGround && n > 5) break; }
    const d = P.x - x0 + c / 120 * 8.25; if (d > best) { best = d; bestCfg = { c, dj, ds, frames: n }; } game.sim([[30, '']]);
  } return { reach: +best.toFixed(2), cfg: bestCfg }; }`;
const rise = `(opts) => { const P = game.player; let best = 0; for (const dj of (opts.dj ? [30, 40, 45, 50, 55, 60] : [-1])) { P.place(20, 4.001); P.airJumps = 0; game.sim([[30, '']]); let max = 0, did = false; for (let n = 0; n < 300; n++) { if (dj >= 0 && n === dj && !did) { game.sim([[1, '']]); did = true; } game.sim([[1, 'jump']]); max = Math.max(max, P.y - 4); if (P.onGround && n > 10) break; } best = Math.max(best, max); } return +best.toFixed(2); }`;
module.exports = [
  T('room', new Function(`return ${mkRoom}.then(() => game.room.id)`)),
  T('reach: jump', new Function(`game.save.abilities = {}; return (${reach})({})`)),
  T('reach: jump + coyote', new Function(`game.save.abilities = {}; return (${reach})({ coyote: 1 })`)),
  T('reach: dash', new Function(`game.save.abilities = { dash: 1 }; return (${reach})({ dash: 1, coyote: 1 })`)),
  T('reach: doublejump', new Function(`game.save.abilities = { doublejump: 1 }; return (${reach})({ dj: 1, coyote: 1 })`)),
  T('reach: dash + doublejump', new Function(`game.save.abilities = { dash: 1, doublejump: 1 }; return (${reach})({ dj: 1, dash: 1, coyote: 1 })`)),
  T('rise: jump', new Function(`game.save.abilities = {}; return (${rise})({})`)),
  T('rise: doublejump', new Function(`game.save.abilities = { doublejump: 1 }; return (${rise})({ dj: 1 })`)),
];
