// QA: can the player actually get everywhere? A crawler drives the real player physics (walks, jumps of many
// heights with and without a run-up, double jump, dash, wall climbs and grapples) from every room entrance with
// every ability held and every seal open, and reports exits, pickups, NPCs, levers and benches it cannot reach.
// URL ?shard=i/n splits the rooms across processes; ?rooms=a,b limits the run.
const T = (name, fn) => ({ name, fn });
module.exports = [T('physical reachability', async () => {
  const qs = new URLSearchParams(location.search), [si, sn] = (qs.get('shard') || '0/1').split('/').map(Number), only = qs.get('rooms');
  const W = game.assets.world, P = game.player, I = game.input, STEP = 1 / 120, out = [], t0 = performance.now();
  const KIT = !!qs.get('kit'); // ?kit=1: use the abilities the kit says the player holds in each room, seals closed
  const setAb = (list) => { for (const a of ['dash', 'walljump', 'doublejump', 'grapple', 'bow', 'spell']) game.save.abilities[a] = list ? (list.includes(a) ? 1 : 0) : (qs.get('noab') ? 0 : 1); };
  setAb(null);
  const openGroups = (room, extra) => { for (const g of room.groups.values()) if (!g.open) { if (!KIT) { if (!qs.get('noab')) room.openGroup(g, true); } else if (g.kind !== 'seal' || (extra && g.need.every(n => extra.includes(n)))) room.openGroup(g, true); } };
  const realHaz = game.hazardHit.bind(game); let hz = false; game.hazardHit = () => { hz = true; };
  const realChange = game.changeRoom.bind(game); game.changeRoom = async () => {};
  const rooms = W.rooms.filter((r, i) => only ? only.split(',').includes(r.id) : i % sn === si);
  const D = [-1, 1], trials = [];
  for (const d of D) trials.push({ walk: d, n: 240 });
  for (const th of [4, 12, 40]) trials.push({ d: 0, th, n: 150 });
  for (const d of D) for (const th of [4, 12, 40]) for (const pr of [0, 16]) for (const dd of [0, 14]) trials.push({ d, th, pr, dd, n: 170 });
  // the first jump is released (frame 20) before the second press, so the double jump actually fires
  for (const d of D) for (const pr of [0, 16]) for (const dd of [0, 14]) for (const ex of [{ dj: 26 }, { dj: 38 }, { dash: 20 }, { dash: 45 }, { dj: 30, dash: 55 }, { dash: 15, dj: 40 }]) trials.push({ d, th: ex.dj ? 20 : 40, pr, dd, ...ex, n: 220 });
  for (const ex of [{ dj: 26 }, { dj: 34 }, { dj: 44 }]) trials.push({ d: 0, th: 20, ...ex, n: 200 });
  for (const d of D) for (const dj of [26, 34]) for (const dd of [40, 52, 64]) trials.push({ d, th: 20, dd, dj, n: 240 });
  // long crossings: run off the edge (coyote), double jump late on the way down, dash before landing
  for (const d of D) for (const pr of [4, 8]) for (const dj of [70, 90, 105]) for (const ds of [30, 90, 120]) trials.push({ d, th: 20, pr, dj, dash: ds, n: 330 });
  for (const d of D) for (const mode of ['hold', 'zig']) trials.push({ climb: d, mode, n: 1300 });
  for (const d of [-1, 0, 1]) for (const air of [0, 1]) for (const post of [null, { dj: 2 }, { dj: 12 }, { dash: 2 }, { dash: 14 }, { dj: 4, dash: 24 }, { dash: 4, dj: 20 }]) if (d || !post) trials.push({ grap: d, air, post, n: 320 });
  const keysFor = (tr, f, st) => {
    const k = {};
    if (tr.walk) { k[tr.walk < 0 ? 'left' : 'right'] = true; return k; }
    if (tr.climb) { // hold toward the climb side; kick off whenever clinging
      let d = st.dir || tr.climb; if (P.onGround && !st.kick) { st.gj = (st.gj || 0) + 1; if (st.gj > 4) st.kick = 16; } else st.gj = 0; if (P.wall && st.cool <= 0) { st.kick = 8; st.cool = 14; if (tr.mode === 'zig') st.dir = -P.wall; } if (st.kick > 0) { k.jump = true; st.kick--; } st.cool--; k[(st.dir || d) < 0 ? 'left' : 'right'] = true; return k; }
    if (tr.grap !== undefined) { if (tr.air && f < 40) k.jump = true; if (tr.grap) k[tr.grap < 0 ? 'left' : 'right'] = true; if (!st.was) k.up = true; if (f === (tr.air ? 25 : 3) || f === (tr.air ? 26 : 4)) k.grapple = true;
      if (P.grap) st.on = true; else if (st.on && !st.was) { st.was = f; }
      if (st.was) { const g = f - st.was; if (tr.post && tr.post.dj !== undefined && g >= tr.post.dj && g < tr.post.dj + 10) k.jump = true; if (tr.post && tr.post.dash !== undefined && g >= tr.post.dash && g < tr.post.dash + 2) k.dash = true; }
      return k; }
    const pr = tr.pr || 0, g = f - pr;
    if (tr.d && (f < pr || g >= (tr.dd || 0))) k[tr.d < 0 ? 'left' : 'right'] = true;
    if (g >= 0 && g < tr.th) k.jump = true;
    if (tr.dj && g >= tr.dj && g < tr.dj + 10) k.jump = true;
    if (tr.dash && g >= tr.dash && g < tr.dash + 2) k.dash = true;
    return k;
  };
  const reset = (x, y) => { Object.assign(P, { x, y, px: x, py: y, vx: 0, vy: 0, onGround: true, dashT: 0, dashCd: 0, grap: null, wall: 0, wjLock: 0, jumping: false, canDash: true, airJumps: 1, atk: null, hurtT: 0, invul: 99, entryShield: 0, control: true, sitting: false, coyote: 0.06, bowT: -1, castT: -1, healT: 0, wallHold: 0, charging: false, dead: false, fx: [], trail: [] }); I.virtual = {}; I.pressTime = {}; I._prev = {}; I.down = {}; I.pressed = {}; I.poll(STEP); };
  for (const r of rooms) {
    const rt = performance.now();
    for (const k of Object.keys(game.save.flags)) if (k.startsWith('seal:')) delete game.save.flags[k];
    const rd = game.assets.roomBundle ? game.assets.roomBundle[r.id] : null; if (KIT) setAb((rd && rd.have) || []);
    await game.loadRoom(r.id, null); let room = game.room; game.enemies = []; if (KIT) setAb(room.data.have || []);
    openGroups(room);
    const gates = room.gates, starts = [];
    for (const g of gates) { await game.loadRoom(r.id, g.id); room = game.room; openGroups(room); game.enemies = []; game.sim([[150, '']]); if (game.room === room && P.onGround) starts.push({ x: P.x, y: P.y, from: g.id }); }
    if (game.room !== room) { await game.loadRoom(r.id, null); room = game.room; openGroups(room); }
    game.enemies = []; game.hooks = game.hooks || [];
    const Wd = room.w, H = room.h, nodes = new Map(), edges = new Map();
    const keyOf = (x, y) => Math.floor(y + 0.05) * Wd + Math.floor(x);
    const interesting = (cx, cy) => { const gr = (x, y) => !room.solid(x, y) && room.solid(x, y - 1); return !gr(cx - 1, cy) || !gr(cx + 1, cy) || !gr(cx - 2, cy) || !gr(cx + 2, cy) || cx % 3 === 0 || room.solid(cx, cy + 2) || room.solid(cx, cy + 3); };
    let frames = 0, timedOut = false;
    // run every trial from one standing spot once; cache where it can get to
    const expand = k => {
      if (edges.has(k)) return edges.get(k);
      const nd = nodes.get(k), e = { next: new Set(), exits: new Set(), touched: new Set() }; edges.set(k, e);
      const list = interesting(Math.floor(nd.x), nd.y) ? trials : trials.slice(0, 2);
      for (const tr of list) {
        reset(nd.x, nd.y + 0.001); hz = false; const st = { cool: 0 }; let air = 0, still = 0;
        for (let f = 0; f < tr.n + 900; f++) {
          if (f >= tr.n && (P.onGround || P.wall)) break;
          I.virtual = f < tr.n ? keysFor(tr, f, st) : {}; I.poll(STEP); P.update(STEP); frames++;
          if (hz) break;
          if (P.x < 0.35) { e.exits.add('L' + Math.floor(P.y)); break; } if (P.x > Wd - 0.35) { e.exits.add('R' + Math.floor(P.y)); break; }
          if (P.y + P.h > H - 0.1) { e.exits.add('T' + Math.floor(P.x)); break; } if (P.y < 0.05) { e.exits.add('B' + Math.floor(P.x)); break; }
          if (f % 4 === 0) e.touched.add(Math.floor(P.y + 0.7) * Wd + Math.floor(P.x));
          if (P.onGround && !P.grap) { const nk = keyOf(P.x, P.y); if (!nodes.has(nk)) nodes.set(nk, { x: P.x, y: Math.floor(P.y + 0.05) }); e.next.add(nk); if (air > 3 && !tr.climb && !tr.walk) { if (++still > 6) break; } } else { air++; still = 0; }
        }
      }
      return e;
    };
    const bfs = s => { const k0 = keyOf(s.x, s.y); if (!nodes.has(k0)) nodes.set(k0, { x: s.x, y: Math.floor(s.y + 0.05) }); const seen = new Set([k0]), q = [k0], exits = new Set(), touched = new Set();
      for (let qi = 0; qi < q.length; qi++) { const e = expand(q[qi]); seen.add(q[qi]); for (const x of e.exits) exits.add(x); for (const t of e.touched) touched.add(t); for (const n of e.next) if (!seen.has(n)) { seen.add(n); q.push(n); } if (performance.now() - rt > 300000) { timedOut = true; break; } }
      return { seen, exits, touched }; };
    const gateHit = (g, exits, near) => {
      if (g.dir === 'left') return [...exits].some(e => e[0] === 'L' && Math.abs(+e.slice(1) - g.y) <= 3);
      if (g.dir === 'right') return [...exits].some(e => e[0] === 'R' && Math.abs(+e.slice(1) - g.y) <= 3);
      if (g.dir === 'top') return [...exits].some(e => e[0] === 'T' && Math.abs(+e.slice(1) - g.x - 1) <= 3);
      if (g.dir === 'bot') return [...exits].some(e => e[0] === 'B' && Math.abs(+e.slice(1) - g.x - 1) <= 3);
      return near(g.x + 0.5, g.y, 1.5); };
    const missing = [], allSeen = new Set(), allTouched = new Set();
    for (const s of starts) {
      const R = bfs(s); if (qs.get('mapfrom') === s.from) { allSeen.clear(); allTouched.clear(); for (const k of R.seen) allSeen.add(k); for (const t of R.touched) allTouched.add(t); allSeen.frozen = true; } if (!allSeen.frozen) for (const k of R.seen) allSeen.add(k); if (!allSeen.frozen) for (const t of R.touched) allTouched.add(t);
      const near = (x, y, rad) => { for (let yy = Math.floor(y - rad); yy <= Math.ceil(y + rad); yy++) for (let xx = Math.floor(x - rad); xx <= Math.ceil(x + rad); xx++) if (R.seen.has(yy * Wd + xx) || R.touched.has(yy * Wd + xx)) return true; return false; };
      const sg = gates.find(g => g.id === s.from), locked = g => g.lock && g.lock.length;
      const cant = gates.filter(g => g.id !== s.from && !(KIT && (locked(g) || locked(sg) || (sg.dir === 'top' && g.dir !== 'bot'))) && !gateHit(g, R.exits, near)).map(g => g.id);
      if (cant.length) missing.push(`from ${s.from} cannot reach ${cant.join(', ')}`);
    }
    if (KIT) for (const g of gates.filter(g => g.lock && g.lock.length)) {
      const from = starts.find(st => { const gg = gates.find(x => x.id === st.from); return !(gg.lock && gg.lock.length) && gg.dir !== 'top'; }); if (!from) continue;
      const ab = [...new Set([...(room.data.have || []), ...g.lock])]; setAb(ab); openGroups(room, ab); edges.clear();
      const R = bfs(from); const near = (x, y, rad) => { for (let yy = Math.floor(y - rad); yy <= Math.ceil(y + rad); yy++) for (let xx = Math.floor(x - rad); xx <= Math.ceil(x + rad); xx++) if (R.seen.has(yy * Wd + xx) || R.touched.has(yy * Wd + xx)) return true; return false; };
      if (!gateHit(g, R.exits, near)) missing.push(`locked ${g.id} (${g.lock.join('+')}) not reachable even with it, from ${from.from}`);
      setAb(room.data.have || []); edges.clear(); for (const gg of room.groups.values()) if (gg.kind === 'seal' && gg.open) { gg.open = false; for (const [x, y] of gg.cells) room.cells[y * room.w + x] = 3; delete game.save.flags[gg.key]; } }
    const nearAll = (x, y, rad) => { for (let yy = Math.floor(y - rad); yy <= Math.ceil(y + rad); yy++) for (let xx = Math.floor(x - rad); xx <= Math.ceil(x + rad); xx++) if (allSeen.has(yy * Wd + xx) || allTouched.has(yy * Wd + xx)) return true; return false; };
    for (const o of room.data.objects) if (['bench', 'npc', 'lever', 'token', 'item', 'grant'].includes(o.k)) { if (!nearAll(o.x + 0.5, o.y + 0.5, o.k === 'lever' ? 1.8 : 1.3)) missing.push(`${o.k} ${o.name || o.ability || ''} at ${o.x},${o.y} unreachable`); }
    if (starts.length < gates.length) missing.push('no standing start for ' + gates.filter(g => !starts.some(s => s.from === g.id)).map(g => g.id).join(','));
    if (qs.get('map')) { let m = ''; for (let y = H - 1; y >= 0; y--) { let row = String(y).padStart(3) + ' '; for (let x = 0; x < Wd; x++) { const k = y * Wd + x; row += allSeen.has(k) ? 'o' : room.hazardAt(x, y) ? 'x' : room.solid(x, y) ? '#' : allTouched.has(k) ? '.' : ' '; } m += row + '\n'; } out.push({ room: r.id, map: m }); }
    if (timedOut) out.push({ room: r.id, note: 'timed out', nodes: nodes.size });
    out.push({ room: r.id, starts: starts.map(s => s.from).join(','), nodes: allSeen.size, frames, secs: +((performance.now() - rt) / 1000).toFixed(1), missing });
    await new Promise(res => setTimeout(res, 5));
  }
  game.hazardHit = realHaz; game.changeRoom = realChange;
  const bad = out.filter(o => o.missing && o.missing.length);
  return { maps: out.filter(o => o.map).map(o => o.map), rooms: out.length, secs: +((performance.now() - t0) / 1000).toFixed(0), problems: bad.length, bad, slow: out.filter(o => o.note) };
})];
