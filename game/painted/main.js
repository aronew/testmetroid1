// Painted art-style test: one hand-built hall drawn with the painted biome art from the action-adventure
// project (terrain edge tiles, freeform props, parallax layers) and the painted Bone Seeker, played with this
// game's own movement code (src/player.js) so it feels exactly like the main game.
// Terrain follows the Godot project's PaintedTerrain recipe: a grid of solid cells, painted edge tiles on the
// outside (top, sides, bottom, outer corners, faded inner corners), black interiors, and floating one-cell islands
// drawn with the biome's long platform prop. World units are tiles (16 source px, y up); the view is 480x270
// source px like the Godot art test, so the art keeps the proportions it was painted for.
import * as THREE from '../vendor/three.module.min.js';
import { Input } from '../src/input.js';
import { Player } from '../src/player.js';
import { Audio } from '../src/audio.js';
import { AIR, SOLID, SPIKE } from '../src/room.js';

THREE.ColorManagement.enabled = false;
const VW = 30, VH = 16.875;                    // view in tiles (480 x 270 source px)
const CELL = 2;                                // painted terrain cell = 2 tiles (32 source px; the Godot rooms use 36)
const K = CELL / 512;                          // tiles per painted-tile px
const SINK = 1.5 / 16;                         // the stones' outline sits this far above the walkable top
const PROP_K = CELL / 512 * (3584 / 1254);     // tiles per native prop px (props share the 1254 px sheet scale)
const SEEK_PX = 128;                           // painted-export px per tile (8 per source px x 16)
const STEP = 1 / 120;
const BIOMES = ['drowned-bell-sanctum', 'ashen-root-ossuary', 'amber-hive-catacombs', 'cinderheart-caldera', 'amethyst-echo-grotto', 'marrow-vault', 'hollow-molt'];
const NAMES = { 'drowned-bell-sanctum': 'Drowned Bell Sanctum', 'ashen-root-ossuary': 'Ashen Root Ossuary', 'amber-hive-catacombs': 'Amber Hive Catacombs', 'cinderheart-caldera': 'Cinderheart Caldera', 'amethyst-echo-grotto': 'Amethyst Echo Grotto', 'marrow-vault': 'Marrow Vault', 'hollow-molt': 'Hollow Molt' };
const LAMP = { 'drowned-bell-sanctum': [0.78, 0.95, 1.0], 'ashen-root-ossuary': [1.0, 0.82, 0.6], 'amber-hive-catacombs': [1.0, 0.72, 0.3], 'cinderheart-caldera': [1.0, 0.48, 0.18], 'amethyst-echo-grotto': [0.82, 0.62, 1.0], 'marrow-vault': [0.92, 0.88, 1.0], 'hollow-molt': [0.9, 0.9, 0.9] };

// ------------------------------------------------------------------ level: a room built by the metroidvania room kit
// (world/painted_test: tools/painted_room.py snaps it to 2-tile painted cells and proves it with the physics crawler)
const LV = await fetch('room.json').then(r => r.json());
const W = LV.w, H = LV.h, WC = W / CELL, HC = H / CELL;
const ROWS = LV.rows;   // top row first
const tileAt = (x, y) => ROWS[H - 1 - y][x];
const cellSolid = new Uint8Array(WC * HC);   // cells indexed (c, r) with r counted from the top, like the Godot builder
for (let r = 0; r < HC; r++) for (let c = 0; c < WC; c++) cellSolid[r * WC + c] = tileAt(c * CELL, (HC - 1 - r) * CELL) === '#' ? 1 : 0;
// gate openings on the room edge are open; everything else outside the room is rock
const GATES = Object.entries(LV.gates).map(([id, g]) => ({ id, ...g }));
const inGate = (c, r) => GATES.some(g => (g.dir === 'right' && c >= WC && Math.abs((HC - 1 - r) * CELL + 1 - (g.y + 1.5)) < 2.5) || (g.dir === 'left' && c < 0 && Math.abs((HC - 1 - r) * CELL + 1 - (g.y + 1.5)) < 2.5) || (g.dir === 'top' && r < 0 && Math.abs(c * CELL + 1 - g.x) < 2.5));
const isSolid = (c, r) => (c < 0 || r < 0 || c >= WC || r >= HC) ? !inGate(c, r) : cellSolid[r * WC + c] === 1;
// cell (c, r) covers tiles x 2c..2c+1, y (HC-1-r)*2..+1 (tiles are y up)
const cellX = c => c * CELL, cellY = r => (HC - 1 - r) * CELL;
const GR = GATES.find(g => g.dir === 'right') || GATES[0], GT = GATES.find(g => g.dir === 'top') || GATES[GATES.length - 1];
const SPAWN = { x: GR.dir === 'right' ? W - 4.5 : GR.x + 0.5, y: GR.y };
for (let y = SPAWN.y; y > 0 && tileAt(Math.floor(SPAWN.x), y - 1) !== '#'; y--) SPAWN.y = y - 1;

const room = {
  w: W, h: H, cells: new Uint8Array(W * H), look: { heroLight: '#e8e0d0', heroLightAlpha: 0.6 }, dark: false, id: 'painted_test',
  cell(x, y) { if (x < 0 || y < 0 || x >= W || y >= H) { const c = Math.floor(x / CELL), r = HC - 1 - Math.floor(y / CELL); return isSolid(c, r) ? SOLID : AIR; } return this.cells[y * W + x]; },
  solid(x, y) { return this.cell(x, y) === SOLID; },
  hazardAt(x, y) { return x >= 0 && y >= 0 && x < W && y < H && this.cells[y * W + x] === SPIKE; },
  canCling(x, y) { return this.cell(x, y) === SOLID; }, groupAt() { return null; },
};
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const ch = tileAt(x, y); room.cells[y * W + x] = ch === '#' ? SOLID : ch === 'x' ? SPIKE : AIR; }

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(-VW / 2, VW / 2, VH / 2, -VH / 2, -100, 100);
let rt = null, outW = 0, outH = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1), ww = innerWidth, wh = innerHeight; let w = ww, h = Math.round(ww * 9 / 16);
  if (h > wh) { h = wh; w = Math.round(wh * 16 / 9); }
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; canvas.style.left = ((ww - w) >> 1) + 'px'; canvas.style.top = ((wh - h) >> 1) + 'px';
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); outW = Math.round(w * dpr); outH = Math.round(h * dpr);
  if (rt) rt.dispose(); rt = new THREE.WebGLRenderTarget(outW, outH, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  post.uniforms.uAspect.value = outW / outH;
}
const loader = new THREE.TextureLoader(); const texCache = new Map();
function tex(url, wrap) {
  if (texCache.has(url)) return texCache.get(url);
  const p = new Promise((res, rej) => loader.load(url, t => { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; if (wrap) { t.wrapS = wrap === 'mirror' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; } res(t); }, undefined, () => res(null)));
  texCache.set(url, p); return p;
}
// one textured quad with a sub-rectangle of its texture, tint, alpha, flip and optional fade (inner corners)
const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const QUAD_FS = `uniform sampler2D map; uniform vec4 rect; uniform vec3 tint; uniform float alpha; uniform vec3 fade; uniform float flip; varying vec2 vUv;
void main(){ vec2 uv = vec2(flip > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y); vec4 c = texture2D(map, rect.xy + uv * rect.zw);
  if (fade.z > -0.5) { float t = 1.0 - vUv.y; c.a *= clamp((t - fade.z) / (fade.y - fade.z), 0.0, 1.0); }
  if (c.a < 0.003) discard; gl_FragColor = vec4(c.rgb * tint, c.a * alpha); }`;
function quad(t, { w = 1, h = 1, rect = [0, 0, 1, 1], tint = [1, 1, 1], alpha = 1, order = 0, fade = null, add = false } = {}) {
  const m = new THREE.ShaderMaterial({ uniforms: { map: { value: t }, rect: { value: new THREE.Vector4(...rect) }, tint: { value: new THREE.Vector3(...tint) }, alpha: { value: alpha }, fade: { value: new THREE.Vector3(0, fade ? fade[0] : 0, fade ? fade[1] : -1) }, flip: { value: 0 } }, vertexShader: QUAD_VS, fragmentShader: QUAD_FS, transparent: true, depthTest: false, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); mesh.scale.set(w, h, 1); mesh.renderOrder = order; mesh.frustumCulled = false; return mesh;
}
// soft round glow texture (drawn additively) and a noise texture for fog
function canvasTex(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; }
const GLOW = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
const MOTE = canvasTex(32, 32, (g, w) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
const BLACK = canvasTex(4, 4, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 4, 4); });

// fog bank: drifting fbm noise, thicker toward the bottom of the screen
const FOG_FS = `uniform vec3 color; uniform float density, time, scroll, low, high; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(p); p *= 2.03; a *= 0.5; } return v; }
void main(){ vec2 p = vec2(vUv.x * 3.2 + scroll + time * 0.018, vUv.y * 1.6 - time * 0.006); float f = fbm(p) * 0.65 + fbm(p * 2.7 + 7.3) * 0.35;
  float band = smoothstep(high, low, vUv.y); float a = density * band * (0.45 + 0.9 * f); gl_FragColor = vec4(color, clamp(a, 0.0, 1.0)); }`;
function fogPlane(order, density, low, high) {
  const m = new THREE.ShaderMaterial({ uniforms: { color: { value: new THREE.Vector3(0.5, 0.5, 0.6) }, density: { value: density }, time: { value: 0 }, scroll: { value: 0 }, low: { value: low }, high: { value: high } }, vertexShader: QUAD_VS, fragmentShader: FOG_FS, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); mesh.scale.set(VW * 1.02, VH * 1.02, 1); mesh.renderOrder = order; mesh.frustumCulled = false; return mesh;
}

// final pass: contrast, split tone, vignette, a soft pool of light around the player
const post = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, uMood: { value: 1 }, uPlayer: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 16 / 9 }, uShadow: { value: new THREE.Vector3(0.0, 0.02, 0.06) }, uHigh: { value: new THREE.Vector3(0.05, 0.02, -0.03) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
  fragmentShader: `uniform sampler2D tScene; uniform float uMood, uAspect; uniform vec2 uPlayer; uniform vec3 uShadow, uHigh; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tScene, vUv).rgb; vec3 o = c;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = (c - 0.5) * 1.07 + 0.5;                                        // contrast
    c = mix(vec3(l), c, 1.06);                                         // a little saturation
    c += uShadow * (1.0 - smoothstep(0.0, 0.45, l)) + uHigh * smoothstep(0.45, 1.0, l);   // split tone
    vec2 d = (vUv - uPlayer) * vec2(uAspect, 1.0); c *= 1.0 + 0.16 * exp(-dot(d, d) * 7.0);  // light around the player
    vec2 v = (vUv - 0.5) * vec2(uAspect, 1.0) * 0.82; c *= 1.0 - 0.55 * smoothstep(0.35, 1.05, length(v));  // vignette
    gl_FragColor = vec4(mix(o, c, uMood), 1.0); }`,
  depthTest: false, depthWrite: false,
});
const postScene = new THREE.Scene(); const postCam = new THREE.Camera(); postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), post));

// ------------------------------------------------------------------ painted Seeker
let SK = null; const skPages = [];
const ALIAS = { CastBasic: 'Cast', CastRapid_Start: 'Cast', CastRapid_Loop: 'Cast', CastRapid_End: 'Cast', CastBig_Start: 'Cast', CastBig_Loop: 'Cast', CastBig_End: 'Cast' };
const DUMMY = { frames: [null], dur: [50], loop: false };
function animMeta(n) { const a = SK.anims[ALIAS[n] || n]; if (a) return a; return n.startsWith('VFX_') ? DUMMY : null; }
const heroMesh = quad(null, { order: 50 }); const fxMeshes = [];
function drawFrame(mesh, anim, i, x, y, face, alpha = 1) {
  const a = SK.anims[ALIAS[anim] || anim]; const f = a && a.frames[Math.max(0, Math.min(a.frames.length - 1, i))];
  if (!f) { mesh.visible = false; return; } mesh.visible = true;
  const [pg, ax, ay, w, h, ox, oy] = f, P = skPages[pg]; const ew = w / SK.scale / SEEK_PX, eh = h / SK.scale / SEEK_PX;
  const dx = ox / SEEK_PX, top = -oy / SEEK_PX;
  mesh.material.uniforms.map.value = P.tex; mesh.material.uniforms.rect.value.set(ax / 4096, 1 - (ay + h) / P.h, w / 4096, h / P.h);
  mesh.material.uniforms.flip.value = face < 0 ? 1 : 0; mesh.material.uniforms.alpha.value = alpha;
  mesh.scale.set(ew, eh, 1); mesh.position.set(face < 0 ? x - (dx + ew / 2) : x + dx + ew / 2, y + top - eh / 2, 0);
}

// ------------------------------------------------------------------ biome build (terrain, props, layers, mood)
const world = new THREE.Group(); scene.add(world);
let B = null;   // current biome: { name, layers: [...], fog: [...], glows: [...], fg: [...] }
const TL = 0, T = 1, TR = 2, L = 7, R = 9, BL = 14, BOT = 15, BR = 16;
function edgeTile(c, r) {
  const up = !isSolid(c, r - 1), down = !isSolid(c, r + 1), left = !isSolid(c - 1, r), right = !isSolid(c + 1, r);
  if (up) return left && !right ? TL : right && !left ? TR : T;
  if (down) return left && !right ? BL : right && !left ? BR : BOT;
  if (left) return L; if (right) return R; return -1;
}
function insideCorner(c, r) {
  if (isSolid(c, r - 1)) { if (!isSolid(c - 1, r - 1) && isSolid(c - 1, r)) return [T, L]; if (!isSolid(c + 1, r - 1) && isSolid(c + 1, r)) return [T, R]; }
  if (isSolid(c, r + 1)) { if (!isSolid(c - 1, r + 1) && isSolid(c - 1, r)) return [BOT, L]; if (!isSolid(c + 1, r + 1) && isSolid(c + 1, r)) return [BOT, R]; }
  return null;
}
const isSlab = (c, r) => isSolid(c, r) && !isSolid(c, r - 1) && !isSolid(c, r + 1) && c > 0 && c < WC - 1;
// walkable top in tiles above a point (scan down from y), and the ceiling above it
function groundBelow(x, y) { for (let ty = Math.floor(y); ty > 0; ty--) if (room.solid(Math.floor(x), ty - 1) && !room.solid(Math.floor(x), ty)) return ty; return 0; }
function ceilingAbove(x, y) { for (let ty = Math.floor(y); ty < H; ty++) if (room.solid(Math.floor(x), ty)) return ty; return H; }
const ROLE_ALIAS = { 'rocks-small': 'rubble-small', 'rocks-large': 'molted-shell-large', 'decoration-low': 'shell-clump-low', 'decoration-tall': 'shell-fan-tall', 'hanging-decoration': 'hanging-cocoon-fibers', 'ruin-prop': 'collapsed-shell-arch' };
async function buildBiome(name) {
  const base = `assets/${name}/`;
  const [tj, pj, lj] = await Promise.all(['tiles.json', 'props.json', 'layers.json'].map(f => fetch(base + f).then(r => r.json())));
  // a biome may theme its props differently (Hollow Molt: shells and cocoon fibres); map them onto the same roles
  for (const [role, alt] of Object.entries(ROLE_ALIAS)) if (!pj.props[role] && pj.props[alt]) pj.props[role] = { ...pj.props[alt], file: alt };
  const tt = {}; await Promise.all([TL, T, TR, L, R, BL, BOT, BR].map(async i => { tt[i] = await tex(`${base}tiles/tile-${String(i).padStart(2, '0')}.webp`); }));
  const propTex = {}; await Promise.all(Object.keys(pj.props).map(async n => { propTex[n] = await tex(`${base}props/${pj.props[n].file || n}.webp`); }));
  const [bg, bgb, mg, mgb, fgt, fgb] = await Promise.all(['background', 'background_blur', 'midground', 'midground_blur'].map(n => tex(base + n + '.webp', 'mirror')).concat(['fg-top', 'fg-bottom'].map(n => lj.files.includes(n + '.webp') ? tex(base + n + '.webp', true) : null)));
  while (world.children.length) world.remove(world.children[0]);
  const nb = { name, layers: [], fog: [], glows: [], fg: [], props: pj.props };
  const ins = id => tj.insets[id];   // [top, bottom, left, right] in 512-px tile units
  // where a top surface's stones sit, and how far side faces sit inside their cell
  const topShift = id => (ins(T)[0]) * K + SINK, botShift = () => ins(BOT)[1] * K, leftShift = () => ins(L)[2] * K, rightShift = () => ins(R)[3] * K;
  // part = [x0, y0, w, h]: a sub-rectangle of the cell (and of the tile art), y up, in 0..1
  const place = (t, c, r, id, { up = 0, down = 0, left = 0, right = 0, fade = null, order = 0, part = [0, 0, 1, 1] } = {}) => {
    const [px, py, pw, ph] = part; const m = quad(t, { w: CELL * pw, h: CELL * ph, order, fade, rect: part });
    m.position.set(cellX(c) + CELL * (px + pw / 2) - left + right, cellY(r) + CELL * (py + ph / 2) + up - down, 0); world.add(m); return m;
  };
  // black interiors (one merged geometry), then the painted edges
  const fillGeo = []; for (let r = -6; r < HC + 6; r++) for (let c = -12; c < WC + 12; c++) if (isSolid(c, r) && !isSlab(c, r)) fillGeo.push([cellX(c), cellY(r)]);
  { const g = new THREE.BufferGeometry(), pos = new Float32Array(fillGeo.length * 18); fillGeo.forEach(([x, y], i) => { pos.set([x, y, 0, x + CELL, y, 0, x + CELL, y + CELL, 0, x, y, 0, x + CELL, y + CELL, 0, x, y + CELL, 0], i * 18); }); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false /* transparent so it sorts by renderOrder with the layers */ })); m.renderOrder = 0; m.frustumCulled = false; world.add(m); }
  for (let r = 0; r < HC; r++) for (let c = 0; c < WC; c++) {
    if (!isSolid(c, r) || isSlab(c, r)) continue; const id = edgeTile(c, r);
    if (id >= 0) {
      const o = { up: [TL, T, TR].includes(id) ? topShift() : 0, down: [BL, BOT, BR].includes(id) ? botShift() : 0, left: [TL, L, BL].includes(id) ? leftShift() : 0, right: [TR, R, BR].includes(id) ? rightShift() : 0, order: 2 };
      // a corner is shifted both ways onto the face lines, which opens thin gaps toward its neighbours: half a rim
      // tile and half a wall tile underneath, on the side of each gap only, close them without squaring the corner
      if (id === TL) { place(tt[T], c, r, T, { up: topShift(), order: 1, part: [0.5, 0, 0.5, 1] }); place(tt[L], c, r, L, { left: leftShift(), order: 1, part: [0, 0, 1, 0.5] }); }
      if (id === TR) { place(tt[T], c, r, T, { up: topShift(), order: 1, part: [0, 0, 0.5, 1] }); place(tt[R], c, r, R, { right: rightShift(), order: 1, part: [0, 0, 1, 0.5] }); }
      if (id === BL) { place(tt[BOT], c, r, BOT, { down: botShift(), order: 1, part: [0.5, 0, 0.5, 1] }); place(tt[L], c, r, L, { left: leftShift(), order: 1, part: [0, 0.5, 1, 0.5] }); }
      if (id === BR) { place(tt[BOT], c, r, BOT, { down: botShift(), order: 1, part: [0, 0, 0.5, 1] }); place(tt[R], c, r, R, { right: rightShift(), order: 1, part: [0, 0.5, 1, 0.5] }); }
      place(tt[id], c, r, id, o);
    } else { const cn = insideCorner(c, r); if (!cn) continue;
      const floor = cn[0] === T; place(tt[cn[0]], c, r, cn[0], { up: floor ? topShift() : 0, down: floor ? 0 : botShift(), order: 2 });
      place(tt[cn[1]], c, r, cn[1], { left: cn[1] === L ? leftShift() : 0, right: cn[1] === R ? rightShift() : 0, up: floor ? topShift() : 0, down: floor ? 0 : botShift(), fade: floor ? [64 / 512, 112 / 512] : [448 / 512, 400 / 512], order: 3 }); }
  }
  // floating islands: the long platform prop, its painted walkable top on the cell's top (Godot SLAB_* recipe)
  const slab = pj.props['platform-long'], st = propTex['platform-long'];
  for (let r = 0; r < HC; r++) { let c = 0; while (c < WC) { if (!isSlab(c, r)) { c++; continue; } const s0 = c; while (c < WC && isSlab(c, r)) c++;
    const x0 = cellX(s0), width = (c - s0) * CELL, piece = (slab.solid[1] - slab.solid[0]) * PROP_K, n = Math.max(1, Math.ceil(width / piece - 0.15));
    const sw = slab.w * PROP_K, sh = slab.h * PROP_K, top = cellY(r) + CELL + SINK;
    // n native-size pieces spread evenly so their solid spans cover the island (they overlap a little)
    for (let i = 0; i < n; i++) { const cx = x0 + (i + 0.5) * width / n; const m = quad(st, { w: sw, h: sh, order: 2 }); if (i % 2) m.material.uniforms.flip.value = 1;
      const off = ((slab.solid[0] + slab.solid[1]) / 2 - slab.w / 2) * PROP_K * (i % 2 ? -1 : 1);
      m.position.set(cx - off, top - (sh / 2 - slab.surface * PROP_K), 0); world.add(m); } } }
  // thorns on hazard tiles (runs of 'x' along a floor)
  { const hz = pj.props['hazard-straight'], t = propTex['hazard-straight'];
    for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (tileAt(x, y) !== 'x') { x++; continue; } const x0 = x; while (x < W && tileAt(x, y) === 'x') x++; const n = Math.max(1, Math.round((x - x0) / ((hz.bbox[2] - hz.bbox[0]) * PROP_K)));
      for (let i = 0; i < n; i++) { const w = hz.w * PROP_K, h = hz.h * PROP_K, cx = x0 + (i + 0.5) * (x - x0) / n; const m = quad(t, { w, h, order: 5 }); m.position.set(cx, y - 0.15 + h / 2 - (hz.h - hz.bbox[3]) * PROP_K, 0); world.add(m); } } } }
  // decoration along every rock edge, split by depth the way the kit measured hand-built rooms (§9: 37% foreground,
  // 26% playfield, 27% near background; far background is the parallax art): floors get plants and rocks,
  // ceilings with headroom get the biome's hanging lamp piece
  let seed = 9; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const DEPTH = [['fg', 0.37], ['play', 0.26], ['near', 0.27]];
  const KIND = { fg: ['decoration-low', 'decoration-tall', 'rocks-small', 'decoration-low'], play: ['decoration-low', 'rocks-small', 'decoration-tall', 'rocks-large'], near: ['decoration-tall', 'rocks-large', 'ruin-prop', 'decoration-tall'] };
  const LOOK = { fg: { order: 55, tint: [0.36, 0.38, 0.44], s: 1.15, sink: 0.7 }, play: { order: 6, tint: [1, 1, 1], s: 1, sink: 0.12 }, near: { order: -6, tint: [0.5, 0.52, 0.6], s: 0.95, sink: 0.1 } };
  const addProp = (n, x, y, depth, flip, hang) => { const p = pj.props[n], t = propTex[n]; if (!p || !t) return; const L = LOOK[depth]; const s = L.s * (0.85 + rnd() * 0.3);
    const w = p.w * PROP_K * s, h = p.h * PROP_K * s; const m = quad(t, { w, h, order: L.order + (hang ? -2 : 0), tint: L.tint }); m.material.uniforms.flip.value = flip ? 1 : 0;
    if (!hang) m.position.set(x, y - L.sink + h / 2 - (p.h - p.bbox[3]) * PROP_K * s, 0);
    else { m.position.set(x, y + 0.1 - h / 2 + p.bbox[1] * PROP_K * s, 0); if (depth !== 'fg') nb.glows.push({ x, y: y + 0.1 - (p.bbox[3] - 18) * PROP_K * s, r: 3.2, a: 0.55 }); }
    world.add(m); };
  const exposedTop = (x, y) => tileAt(x, y - 1) === '#' && tileAt(x, y) === ' ' && (y + 1 >= H || tileAt(x, y + 1) === ' ');
  for (let y = 1; y < H - 1; y++) { let x = 1; while (x < W - 1) {
    if (!exposedTop(x, y)) { x++; continue; } const x0 = x; while (x < W - 1 && exposedTop(x, y)) x++; const len = x - x0; if (len < 3) continue;
    for (let px = x0 + 1 + rnd() * 2; px < x - 1; px += 2.2 + rnd() * 3.2) { let r = rnd(), d = 'play'; for (const [k, w] of DEPTH) { if (r < w) { d = k; break; } r -= w; }
      if (d === 'near' && rnd() < 0.15 && len >= 8) { addProp('ruin-prop', px, y, 'near', rnd() < 0.5); px += 4; continue; }
      addProp(pick(KIND[d]), px, y, d, rnd() < 0.5); } } }
  const exposedBottom = (x, y) => tileAt(x, y + 1) === '#' && tileAt(x, y) === ' ' && tileAt(x, y - 4) === ' ' && tileAt(x, y - 6) === ' ';
  for (let y = 6; y < H - 1; y++) { let x = 1; while (x < W - 1) {
    if (!exposedBottom(x, y)) { x++; continue; } const x0 = x; while (x < W - 1 && exposedBottom(x, y)) x++; if (x - x0 < 4) continue;
    for (let px = x0 + 2 + rnd() * 3; px < x - 2; px += 9 + rnd() * 8) addProp('hanging-decoration', px, y + 1, 'play', rnd() < 0.5, true); } }
  // parallax: far background and midground (blurred copies for the mood pass), fog banks between them
  const back = (t, tb, f, order, tint) => { const m = quad(t, { order, tint }); world.add(m); nb.layers.push({ m, t, tb, f }); return m; };
  if (bg) back(bg, bgb, 0.15, -30, [0.92, 0.92, 0.96]);
  if (mg) back(mg, mgb, 0.5, -20, [0.86, 0.86, 0.9]);
  const fogCol = await avgColor(base + 'background.webp');
  for (const [order, d, lo, hi] of [[-25, 0.3, 0.05, 0.75], [-15, 0.22, 0.0, 0.6], [7, 0.16, 0.0, 0.28]]) { const f = fogPlane(order, d, lo, hi); f.material.uniforms.color.value.set(...fogCol.map((v, i) => Math.min(1, v * 1.25 + 0.04))); world.add(f); nb.fog.push(f); }
  // close foreground silhouettes (loop strips, fixed to the screen vertically, 1.2x scroll)
  for (const [t, top] of [[fgb, false], [fgt, true]]) { if (!t) continue; const m = quad(t, { w: VW, h: VH * 1.1, order: 60, tint: [0.55, 0.55, 0.62] }); world.add(m); nb.fg.push({ m, top }); }
  // lamp glows (additive)
  const lc = LAMP[name] || [1, 1, 1];
  nb.glowMeshes = nb.glows.map(gl => { const m = quad(GLOW, { w: gl.r * 2, h: gl.r * 2, order: 8, tint: lc, alpha: gl.a, add: true }); m.position.set(gl.x, gl.y, 0); world.add(m); return m; });
  nb.heroGlow = quad(GLOW, { w: 7, h: 7, order: 49, tint: [1, 0.97, 0.9], alpha: 0.22, add: true }); world.add(nb.heroGlow);
  // drifting dust motes
  nb.motes = []; for (let i = 0; i < 70; i++) { const m = quad(MOTE, { w: 0.18, h: 0.18, order: 9, tint: fogCol.map(v => Math.min(1, v * 1.8 + 0.25)), alpha: 0.5, add: true }); world.add(m); nb.motes.push({ m, x: Math.random() * W, y: Math.random() * H, s: 0.06 + Math.random() * 0.16, ph: Math.random() * 6.28, sp: 0.15 + Math.random() * 0.35 }); }
  world.add(heroMesh); for (const m of fxMeshes) world.add(m);
  scene.background = new THREE.Color(...fogCol.map(v => v * 0.35));
  post.uniforms.uShadow.value.set(...fogCol.map(v => (v - 0.35) * 0.08));
  B = nb; applyMood();
}
async function avgColor(url) {
  const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; }); if (!img) return [0.4, 0.4, 0.5];
  const c = document.createElement('canvas'); c.width = 32; c.height = 18; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 18); const d = g.getImageData(0, 6, 32, 12).data; let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return [r / n / 255, gg / n / 255, b / n / 255];
}
let mood = true;
function applyMood() { if (!B) return; for (const l of B.layers) l.m.material.uniforms.map.value = mood && l.tb ? l.tb : l.t; for (const f of B.fog) f.visible = mood; for (const g of B.glowMeshes) g.visible = mood; B.heroGlow.visible = mood; for (const m of B.motes) m.m.visible = mood; post.uniforms.uMood.value = mood ? 1 : 0; }

// ------------------------------------------------------------------ game shim for src/player.js
const input = new Input(); const audio = new Audio();
let shake = 0, stopT = 0, respawnT = -1;
const g = {
  input, room, audio, time: 0, cutscene: false, hooks: [], enemies: [], objs: [], gfx: null,
  save: { abilities: { dash: 1, walljump: 1, doublejump: 1, grapple: 1 }, hp: 9, maxHp: 9, soul: 0, needle: 0, rosaries: 0, flags: {} },
  fx: { shake(a) { shake = Math.max(shake, a * 0.35); }, hitstop(t) { stopT = Math.max(stopT, t * 0.6); }, flash() { }, hurtFlash() { } },
  parts: { burst() { }, dust() { }, rise() { } }, hud: { pulse() { } },
  assets: { anim: animMeta },
  standable(x, y) { return !room.solid(x, y) && !room.solid(x, y + 1) && room.solid(x, y - 1) && !room.hazardAt(x, y); },
  hazardHit() { if (respawnT >= 0) return; P.hurt(1, P.x - P.face); g.save.hp = 9; respawnT = 0.45; P.control = false; },
  spawnShot() { }, playerHit() { }, onPlayerDeath() { }, drawLine() { },
};
const P = new Player(g); P.place(SPAWN.x, SPAWN.y + 0.01); P.face = -1;

// ------------------------------------------------------------------ loop
const hud = document.getElementById('hud');
let bi = 0, camX = SPAWN.x - 6, camY = SPAWN.y + 3, last = 0, acc = 0, time = 0;
function setHud() { hud.innerHTML = `<b>${NAMES[BIOMES[bi]]}</b> &nbsp;<span class="dim">painted art test &middot; keys 1-7 change biome &middot; M mood ${mood ? 'on' : 'off'}</span><br><span class="dim">Arrows/WASD move &middot; Z/Space jump (x2) &middot; C/Shift dash &middot; X attack (hold for heavy) &middot; jump into walls to wall-jump &middot; N sound</span>`; }
async function switchBiome(i) { bi = (i + BIOMES.length) % BIOMES.length; await buildBiome(BIOMES[bi]); setHud(); }
addEventListener('keydown', e => {
  audio.unlock(); if (e.code === 'KeyN') audio.muted = !audio.muted;
  if (/^Digit[1-7]$/.test(e.code)) switchBiome(+e.code.slice(5) - 1);
  if (e.code === 'KeyM') { mood = !mood; applyMood(); setHud(); }
});
addEventListener('pointerdown', () => audio.unlock());
addEventListener('resize', resize);
function step(dt) {
  time += dt; g.time = time;
  if (stopT > 0) { stopT -= dt; return; }
  input.poll(dt);
  P.update(dt);
  if (respawnT >= 0) { respawnT -= dt; if (respawnT < 0) { const s = P.safe && g.standable(Math.floor(P.safe.x), Math.floor(P.safe.y)) ? P.safe : SPAWN; P.place(s.x, s.y + 0.01); P.control = true; P.invul = 1; } }
  if (P.y < -2) P.place(SPAWN.x, SPAWN.y + 0.01);
  // the room's two gates lead into each other in this test: out the right side, in from the top, and back
  if (P.x > W + 0.2) { P.place(GT.x + 0.5, H - 1.6); P.vy = 0; camX = P.x; camY = P.y - 4; }
  else if (P.y > H - 0.6) { P.place(SPAWN.x, SPAWN.y + 0.01); P.face = -1; camX = P.x; camY = P.y + 3; }
}
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (!SK || !B) return;
  acc += dt; while (acc >= STEP) { step(STEP); acc -= STEP; }
  audio.update && audio.update(dt);
  // camera: lead in the facing direction, clamp to the room
  let tx = P.x + P.face * 2.2, ty = P.y + 2.4;
  const box = LV.cams.find(c => P.x >= c.b[0] && P.x <= c.b[2] + 1 && P.y >= c.b[1] && P.y <= c.b[3] + 1);
  if (box) { const [x0, y0, x1, y1] = box.cam; if (x0 != null) tx = Math.max(x0, tx); if (x1 != null) tx = Math.min(x1, tx); if (y0 != null) ty = Math.max(y0, ty); if (y1 != null) ty = Math.min(y1, ty); }
  camX += (tx - camX) * Math.min(1, dt * 4.5); camY += (ty - camY) * Math.min(1, dt * 3.2);
  camX = Math.max(VW / 2, Math.min(W - VW / 2, camX)); camY = Math.max(VH / 2, Math.min(H - VH / 2, camY));
  shake *= Math.pow(0.02, dt); const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  cam.position.set(camX + sx, camY + sy, 10); cam.updateProjectionMatrix();
  // parallax: each layer is a screen-sized quad showing its painting tiled sideways (mirrored, so the 1920 px
  // illustrations never stretch), scrolled at factor f; a slight zoom gives the vertical travel the room needs
  for (const l of B.layers) { const z = Math.min(1.45, 1 + (H - VH) / VH * l.f * 0.55), vis = 1 / z; const ty = (camY - VH / 2) / Math.max(1, H - VH);
    l.m.scale.set(VW, VH, 1); l.m.position.set(camX, camY, 0); l.m.material.uniforms.rect.value.set(camX * l.f / VW * vis - vis / 2 + 0.5, ty * (1 - vis), vis, vis); }
  for (const f of B.fog) { f.position.set(camX, camY, 0); f.material.uniforms.time.value = time; f.material.uniforms.scroll.value = camX * (f.renderOrder < 0 ? 0.02 : 0.05); }
  for (const f of B.fg) { const m = f.m, per = VW * 2 * 1.2; m.position.set(camX, camY + (f.top ? VH * 0.2 : -VH * 0.2), 0); /* pushed toward the screen edges: a frame, not a wall */ m.material.uniforms.rect.value.set((camX * 1.2) / per, 0, VW / per, 1); }
  for (const d of B.motes) { d.ph += dt * d.sp; d.x += Math.sin(d.ph) * dt * 0.3 + dt * 0.12; d.y += Math.cos(d.ph * 0.7) * dt * 0.2 + dt * 0.05; if (d.x > W) d.x = 0; if (d.y > H) d.y = 0;
    d.m.position.set(d.x, d.y, 0); d.m.scale.set(d.s * 2, d.s * 2, 1); d.m.material.uniforms.alpha.value = 0.35 + 0.3 * Math.sin(d.ph * 2.1); }
  for (const [i, m] of B.glowMeshes.entries()) m.material.uniforms.alpha.value = B.glows[i].a * (0.9 + 0.1 * Math.sin(time * 2.3 + i));
  // hero and its effects
  const blink = P.invul > 0 && Math.floor(P.invul * 14) % 2 === 0;
  drawFrame(heroMesh, P.anim, P.frame, P.x, P.y, P.face, blink ? 0.5 : 1);
  B.heroGlow.position.set(P.x, P.y + 0.9, 0);
  while (fxMeshes.length < P.fx.length) { const m = quad(null, { order: 51 }); fxMeshes.push(m); world.add(m); }
  fxMeshes.forEach((m, i) => { const e = P.fx[i]; if (!e) { m.visible = false; return; } const a = animMeta(e.name); const n = Math.min(a.frames.length - 1, Math.floor(e.t / 0.05)); drawFrame(m, e.name, n, e.follow ? P.x : e.x, e.follow ? P.y : e.y, e.flip ? -1 : 1); });
  // render: scene -> target -> grade
  const v = new THREE.Vector3(P.x, P.y + 0.8, 0).project(cam); post.uniforms.uPlayer.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
  renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); post.uniforms.tScene.value = rt.texture; renderer.render(postScene, postCam);
}

// ------------------------------------------------------------------ boot
(async () => {
  resize();
  SK = await fetch('assets/seeker/seeker.json').then(r => r.json());
  for (const p of SK.pages) skPages.push({ tex: await tex('assets/seeker/' + p.file), h: p.h });
  const q = new URLSearchParams(location.search); const b = BIOMES.indexOf(q.get('biome') || ''); if (q.get('mood') === '0') mood = false;
  await switchBiome(b >= 0 ? b : 0);
  document.getElementById('load').remove();
  window.pt = { P, g, room, get biome() { return BIOMES[bi]; }, switchBiome, setMood(v) { mood = v; applyMood(); setHud(); }, sim(script) { for (const [n, keys] of script) for (let i = 0; i < n; i++) { input.virtual = {}; for (const k of (keys || '').split('+').filter(Boolean)) input.virtual[k] = true; step(STEP); } input.virtual = {}; return { x: P.x, y: P.y, ground: P.onGround }; } };
  requestAnimationFrame(frame);
})();
