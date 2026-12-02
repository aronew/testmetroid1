// Rendering: batched pixel sprites drawn at 480x270 into separate targets (parallax background,
// lit world, shadow-casting lights, emissive glow, foreground), composited with fog, then bloomed,
// graded and upscaled to the window.
import * as THREE from '../vendor/three.module.min.js';
import { TILE, VIEW_W, VIEW_H, PAINTED, HD, DEPTH, depthF } from './config.js';

export { THREE };
const RT_W = VIEW_W + 2, RT_H = VIEW_H + 2;   // 1px border so the upscale can scroll by sub-pixels

// ---------------------------------------------------------------- quad buffers
class QuadBuf {
  constructor(spec, cap = 256) {
    this.spec = spec; this.cap = 0; this.n = 0; this.geo = new THREE.BufferGeometry(); this.arr = {}; this.attr = {};
    this._grow(cap);
  }
  _grow(cap) {
    const old = this.arr; this.arr = {};
    for (const k in this.spec) {
      const a = new Float32Array(cap * 4 * this.spec[k]); if (old[k]) a.set(old[k]);
      this.arr[k] = a; this.attr[k] = new THREE.BufferAttribute(a, this.spec[k]); this.attr[k].setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k, this.attr[k]);
    }
    const idx = new (cap * 4 > 65535 ? Uint32Array : Uint16Array)(cap * 6);
    for (let i = 0; i < cap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1)); this.cap = cap;
  }
  clear() { this.n = 0; }
  alloc() { if (this.n >= this.cap) this._grow(this.cap * 2); return this.n++; }
  flush() { for (const k in this.attr) { this.attr[k].needsUpdate = true; this.attr[k].clearUpdateRanges?.(); } this.geo.setDrawRange(0, this.n * 6); }
}

const SPRITE_VS = `
attribute vec2 aPos; attribute vec2 aUv; attribute vec4 aCol; attribute float aFx;
varying vec2 vUv; varying vec4 vCol; varying float vFx;
void main(){ vUv=aUv; vCol=aCol; vFx=aFx; gl_Position = projectionMatrix * vec4(aPos, 0.0, 1.0); }`;
const SPRITE_FS = `
uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vFx;
float b4(vec2 p){ vec2 q = floor(mod(p, 4.0)); return fract((q.x * 2.0 + q.y * 3.0 + mod(q.x, 2.0) * mod(q.y, 2.0) * 5.0) * 0.1875 + 0.03125); }
void main(){ vec4 t = texture2D(map, vUv); if (t.a < 0.004) discard;
  vec3 c = t.rgb * vCol.rgb; c = mix(c, vec3(1.0), clamp(vFx, 0.0, 1.0));
  // vFx < 0 : silhouette (flat colour, keeps alpha);  vFx < -1.5 : flat colour with ordered-dither alpha bands
  float a = t.a * vCol.a;
  if (vFx < 0.0 && vFx > -2.5) c = vCol.rgb;      // -3 : textured, with banded alpha;  -4 / -5 : textured / flat, top edge feathered with dither
  if (vFx < -3.5) { if (vFx < -4.5) c = vCol.rgb; float f = clamp((1.0 - vUv.y) / 0.34, 0.0, 1.0); if (f < b4(gl_FragCoord.xy) * 0.999 + 0.001) discard; }
  else if (vFx < -1.5) { a = floor(a * 14.0 + 0.5) / 14.0; if (a <= 0.0) discard; }
  gl_FragColor = vec4(c, a); }`;

function spriteMaterial(tex, add) {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex } }, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS,
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor, blendDst: add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  });
  return m;
}
const SPEC = { aPos: 2, aUv: 2, aCol: 4, aFx: 1 };
let WHITE = null;

export class Layer {
  constructor(name, { parallax = 1, add = false } = {}) {
    this.name = name; this.parallax = parallax; this.add = add; this.scene = new THREE.Scene();
    this.dyn = new Map(); this.statics = []; this.offX = 0; this.offY = 0; this.order = 0;
  }
  _batch(tex, add, pool) {
    const key = tex.uuid + (add ? '+' : '');
    let b = pool.get(key);
    if (!b) {
      const q = new QuadBuf(SPEC); const mesh = new THREE.Mesh(q.geo, spriteMaterial(tex, add)); mesh.frustumCulled = false;
      b = { q, mesh, tex }; pool.set(key, b); this.scene.add(mesh);
    }
    if (b.q.n === 0) b.mesh.renderOrder = this.order++;
    return b.q;
  }
  begin() { for (const b of this.dyn.values()) b.q.clear(); this.order = 1000; }
  end() { for (const b of this.dyn.values()) { b.q.flush(); b.mesh.visible = b.q.n > 0; } }
  // a static pool that survives begin(); returns an object with the same quad()/sprite() API
  makeStatic() {
    const self = this; const pool = new Map(); const st = {
      quad(tex, ...a) { writeQuad(self._batch(tex, self.add, pool), tex, ...a); },
      finish() { let o = 0; for (const b of pool.values()) { b.q.flush(); b.mesh.renderOrder = o++; } },
      dispose() { for (const b of pool.values()) { self.scene.remove(b.mesh); b.q.geo.dispose(); b.mesh.material.dispose(); } pool.clear(); },
    };
    this.statics.push(st); return st;
  }
  clearStatics() { for (const s of this.statics) s.dispose(); this.statics.length = 0; }
  // px-space quad: dest rect (left, bottom, w, h) in world pixels, source rect in texture pixels (top-left origin)
  quad(tex, sx, sy, sw, sh, dx, dy, dw, dh, o) { writeQuad(this._batch(tex, o && o.add !== undefined ? o.add : this.add, this.dyn), tex, sx, sy, sw, sh, dx, dy, dw, dh, o); }
  // sprite: frame {x,y,w,h} from an atlas, anchored at world tile position with a pixel pivot (from the frame's top-left)
  sprite(tex, f, wx, wy, o = {}) {
    const s = o.scale || 1, sx = o.scaleX || 1, sy = o.scaleY || 1, ox = o.ox ?? f.w / 2, oy = o.oy ?? f.h;
    const px = HD > 1 ? wx * TILE : Math.round(wx * TILE), py = HD > 1 ? wy * TILE : Math.round(wy * TILE);   // sub-pixel at HD, whole pixels in pixel art
    const w = f.w * s * sx, h = f.h * s * sy;
    const left = o.flipX ? px - (f.w - ox) * s * sx : px - ox * s * sx;
    const bottom = py - (f.h - oy) * s * sy;
    this.quad(tex, f.x, f.y, f.w, f.h, left, bottom, w, h, o);
  }
  // sprite with a 1px silhouette outline so gameplay characters always separate from the scene
  outlined(tex, f, wx, wy, o, oc, oa = 0.85, rim) { const d = 1 / TILE, q = { ...o, flash: -1, color: oc, alpha: (o.alpha ?? 1) * oa }; this.sprite(tex, f, wx + d, wy, q); this.sprite(tex, f, wx - d, wy, q); this.sprite(tex, f, wx, wy + d, q); this.sprite(tex, f, wx, wy - d, q); if (rim) this.sprite(tex, f, wx, wy + d, { ...o, flash: -1, color: rim, alpha: (o.alpha ?? 1) * 0.8 }); this.sprite(tex, f, wx, wy, o); }
  rect(x, y, w, h, color, alpha = 1, o = {}) { this.quad(WHITE, 0, 0, 1, 1, x, y, w, h, { ...o, color, alpha }); }
}
function writeQuad(q, tex, sx, sy, sw, sh, dx, dy, dw, dh, o) {
  const i = q.alloc(), k = tex.k || 1, tw = tex.image.width / k, th = tex.image.height / k;   // k: texels per world px (painted art)
  let u0 = sx / tw, u1 = (sx + sw) / tw; const v0 = 1 - sy / th, v1 = 1 - (sy + sh) / th;
  if (o && o.flipX) { const t = u0; u0 = u1; u1 = t; }
  let va = v0, vb = v1; if (o && o.flipY) { va = v1; vb = v0; }
  const P = q.arr.aPos, U = q.arr.aUv, C = q.arr.aCol, F = q.arr.aFx, p = i * 8;
  let x0 = dx, y0 = dy, x1 = dx + dw, y1 = dy + dh;
  if (o && o.rot) {
    const cx = o.rcx ?? (x0 + x1) / 2, cy = o.rcy ?? (y0 + y1) / 2, c = Math.cos(o.rot), s = Math.sin(o.rot);
    const R = (x, y, k) => { const ax = x - cx, ay = y - cy; P[p + k] = cx + ax * c - ay * s; P[p + k + 1] = cy + ax * s + ay * c; };
    R(x0, y0, 0); R(x1, y0, 2); R(x1, y1, 4); R(x0, y1, 6);
  } else { P[p] = x0; P[p + 1] = y0; P[p + 2] = x1; P[p + 3] = y0; P[p + 4] = x1; P[p + 5] = y1; P[p + 6] = x0; P[p + 7] = y1; }
  U[p] = u0; U[p + 1] = vb; U[p + 2] = u1; U[p + 3] = vb; U[p + 4] = u1; U[p + 5] = va; U[p + 6] = u0; U[p + 7] = va;
  const col = (o && o.color) || ONE, a = o && o.alpha !== undefined ? o.alpha : 1, fx = (o && o.flash) || 0;
  const cv = o && o.vcol, av = o && o.valpha;   // optional per-vertex brightness / alpha [bl, br, tr, tl]
  for (let k = 0; k < 4; k++) { const m = cv ? cv[k] : 1; C[i * 16 + k * 4] = col[0] * m; C[i * 16 + k * 4 + 1] = col[1] * m; C[i * 16 + k * 4 + 2] = col[2] * m; C[i * 16 + k * 4 + 3] = av ? av[k] * a : a; F[i * 4 + k] = fx; }
}
const ONE = [1, 1, 1];

// ---------------------------------------------------------------- shaders
const FS_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
float bayer(vec2 p){ vec2 q = floor(mod(p, 4.0)); float i = q.x + q.y*4.0;
  float m = 0.0;
  if(i<0.5)m=0.;else if(i<1.5)m=8.;else if(i<2.5)m=2.;else if(i<3.5)m=10.;else if(i<4.5)m=12.;else if(i<5.5)m=4.;else if(i<6.5)m=14.;else if(i<7.5)m=6.;
  else if(i<8.5)m=3.;else if(i<9.5)m=11.;else if(i<10.5)m=1.;else if(i<11.5)m=9.;else if(i<12.5)m=15.;else if(i<13.5)m=7.;else if(i<14.5)m=13.;else m=5.;
  return (m + 0.5) / 16.0; }
`;
// lights: one additive quad each; shadows by marching the room's solid grid toward the light
const LIGHT_VS = `
attribute vec2 aPos; attribute vec2 aCenter; attribute vec4 aCol; attribute vec2 aParam;
varying vec2 vWorld; varying vec2 vCenter; varying vec4 vCol; varying vec2 vParam;
void main(){ vWorld = aPos / ${TILE}.0; vCenter = aCenter; vCol = aCol; vParam = aParam; gl_Position = projectionMatrix * vec4(aPos, 0.0, 1.0); }`;
const LIGHT_FS = `
uniform sampler2D uGrid; uniform vec2 uGridSize;
varying vec2 vWorld; varying vec2 vCenter; varying vec4 vCol; varying vec2 vParam;
float solidAt(vec2 p){ p = clamp(p, vec2(0.0), uGridSize - 1.0);
  return texture2D(uGrid, (floor(p) + 0.5) / uGridSize).r; }
void main(){
  vec2 w = (floor(vWorld * ${TILE * HD}.0) + 0.5) / ${TILE * HD}.0;       // snap to the (HD) pixel grid
  vec2 d = vCenter - w; float dist = length(d); float r = vParam.x;
  if (dist > r) discard;
  float att = 1.0 - dist / r; att = att * att * (3.0 - 2.0 * att); att = pow(att, 1.35);
  float tr = 1.0;
  if (vParam.y > 0.5) {
    const int N = 14; vec2 stp = d / float(N); float sl = length(stp); vec2 p = w + stp * 0.5;
    for (int i = 0; i < N; i++) { tr *= 1.0 - solidAt(p) * min(1.0, sl * 1.15); p += stp; }
    tr = max(tr, 0.0);
  }
  gl_FragColor = vec4(vCol.rgb * vCol.a * att * tr, 1.0);
}`;
const COMPOSITE_FS = `
uniform sampler2D tBg, tWorld, tLight, tGlow, tFg; uniform vec3 uBgTint, uFog, uAmbient, uFgTint; uniform float uFogAmt, uTime, uDark, uLightSteps;
uniform vec2 uCam; varying vec2 vUv;
${NOISE}
void main(){
  vec2 px = floor(vUv * vec2(${RT_W * HD}.0, ${RT_H * HD}.0));
  vec2 wp = (px / ${HD}.0 + uCam) / ${TILE}.0;
  vec3 bg = texture2D(tBg, vUv).rgb * uBgTint;
  // drifting fog in front of the far layers
  float f1 = fbm(wp * vec2(0.09, 0.16) + vec2(uTime * 0.035, uTime * 0.01));
  float f2 = fbm(wp * vec2(0.21, 0.30) - vec2(uTime * 0.05, 0.0) + 31.0);
  float fog = clamp((f1 * 0.75 + f2 * 0.45 - 0.28) * 1.6, 0.0, 1.0);
  fog = floor(fog * 6.0 + bayer(px)) / 6.0;
  bg = mix(bg, uFog, clamp(uFogAmt * (1.35 + 0.8 * fog), 0.0, 0.88));
  vec4 w = texture2D(tWorld, vUv);
  vec3 L = texture2D(tLight, vUv).rgb;
  // quantise the light into bands with an ordered dither so shading stays pixel-art crisp
  float lum = max(L.r, max(L.g, L.b));
  float q = (floor(lum * uLightSteps + 0.5 + (bayer(px) - 0.5) * 0.3) / uLightSteps);
  L *= lum > 0.0001 ? q / lum : 0.0;
  vec3 lit = w.rgb * min(uAmbient + L, vec3(1.04));
  vec3 c = mix(bg, lit, w.a);
  // light scatters in the fog of open space
  c += L * uFog * (1.0 - w.a) * (0.10 + 0.22 * fog);
  // thin near fog over everything
  c = mix(c, uFog, uFogAmt * 0.16 * f2 * (1.0 - 0.6 * w.a));
  vec4 g = texture2D(tGlow, vUv); c += min(g.rgb, vec3(0.75));
  vec4 fg = texture2D(tFg, vUv); c = mix(c, fg.rgb / max(fg.a, 0.004) * uFgTint, fg.a);   // the target holds premultiplied colour
  gl_FragColor = vec4(c, 1.0);
}`;
const BLUR_FS = `
uniform sampler2D tSrc, tAdd; uniform vec2 uDir; uniform float uThresh; varying vec2 vUv;
void main(){ vec3 s = vec3(0.0);
  float wgt[5]; wgt[0]=0.227; wgt[1]=0.194; wgt[2]=0.121; wgt[3]=0.054; wgt[4]=0.016;
  for (int i=-4;i<=4;i++){ int a = i<0?-i:i; vec3 c = texture2D(tSrc, vUv + uDir*float(i)).rgb;
    if (uThresh > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uThresh, uThresh + 0.25, l); c += min(texture2D(tAdd, vUv + uDir*float(i)).rgb, vec3(1.0)) * 0.7; }
    s += c * wgt[a]; }
  gl_FragColor = vec4(s, 1.0); }`;
const FINAL_FS = `
uniform sampler2D tScene, tBloom, tGlow; uniform vec2 uSub, uOut; uniform float uTime, uSat, uBloom, uVig, uFlash, uAberr, uFade, uHurt;
uniform vec3 uC25, uC50, uC75, uFlashCol; varying vec2 vUv;
${NOISE}
vec3 curve(vec3 c){ // piecewise-linear grade through (0,0) (.25,c25) (.5,c50) (.75,c75) (1,1)
  vec3 o;
  for (int i=0;i<3;i++){ float x = i==0?c.r:(i==1?c.g:c.b); float a = i==0?uC25.r:(i==1?uC25.g:uC25.b); float b = i==0?uC50.r:(i==1?uC50.g:uC50.b); float d = i==0?uC75.r:(i==1?uC75.g:uC75.b);
    float y = x < 0.25 ? mix(0.0, a, x*4.0) : x < 0.5 ? mix(a, b, (x-0.25)*4.0) : x < 0.75 ? mix(b, d, (x-0.5)*4.0) : mix(d, 1.0, (x-0.75)*4.0);
    if(i==0)o.r=y; else if(i==1)o.g=y; else o.b=y; }
  return o; }
vec3 samp(vec2 uv){
  // sharp-bilinear upscale of the low-res frame, shifted by the camera's sub-pixel remainder
  vec2 t = uv * vec2(${VIEW_W * HD}.0, ${VIEW_H * HD}.0) + ${HD}.0 + uSub * ${HD}.0;
  vec2 scale = uOut / vec2(${VIEW_W * HD}.0, ${VIEW_H * HD}.0);
  vec2 ti = floor(t), tf = fract(t);
  vec2 f = clamp(tf * scale, 0.0, 0.5) + clamp((tf - 1.0) * scale + 0.5, 0.0, 0.5);
  return texture2D(tScene, (ti + f) / vec2(${RT_W * HD}.0, ${RT_H * HD}.0)).rgb; }
void main(){
  vec2 uv = vUv; vec2 cc = uv - 0.5;
  vec3 c;
  if (uAberr > 0.0) { vec2 o = cc * uAberr; c = vec3(samp(uv + o).r, samp(uv).g, samp(uv - o).b); } else c = samp(uv);
  vec2 buv = (uv * vec2(${VIEW_W * HD}.0, ${VIEW_H * HD}.0) + ${HD}.0 + uSub * ${HD}.0) / vec2(${RT_W * HD}.0, ${RT_H * HD}.0);
  vec3 bl = texture2D(tBloom, buv).rgb;
  c += min(bl, vec3(0.55)) * uBloom;
  float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, uSat);
  c = mix(c, curve(clamp(c, 0.0, 1.0)), 0.55);
  float v = smoothstep(0.95, 0.25, length(cc * vec2(1.0, 0.82))); c *= mix(1.0 - uVig, 1.0, v);
  c = mix(c, vec3(0.55, 0.03, 0.06) * (0.4 + l), uHurt * (1.0 - v));
  c += (hash(uv * uOut + uTime) - 0.5) * 0.018;
  c = mix(c, uFlashCol, uFlash);
  c *= uFade;
  gl_FragColor = vec4(c, 1.0);
}`;

function fsMat(fs, uniforms) { return new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VS, fragmentShader: fs, depthTest: false, depthWrite: false }); }
function rt(w, h, linear) {
  const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter, magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter });
  t.texture.generateMipmaps = false; return t;
}

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.r.autoClear = false; this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const wt = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); wt.needsUpdate = true; wt.flipY = false; WHITE = wt; this.white = wt;
    this.cam = new THREE.OrthographicCamera(0, RT_W, RT_H, 0, -1, 1);
    const L = (n, o) => new Layer(n, o);
    this.layers = {
      bg0: L('bg0', { parallax: 0.12 }), bg1: L('bg1', { parallax: 0.3 }), bg2: L('bg2', { parallax: 0.55 }),
      back: L('back'), tiles: L('tiles'), obj: L('obj'), ent: L('ent'), front: L('front'),
      glow: L('glow', { add: true }), fg: L('fg', { parallax: 1.35 }), hud: L('hud', { parallax: 0 }),
    };
    this.bgList = ['bg0', 'bg1', 'bg2']; this.worldList = ['back', 'tiles', 'obj', 'ent', 'front'];
    // painted: one layer per depth slice, scrolling at f(z); the room's parallax strips get depths too
    this.depth = [];
    if (PAINTED) {
      for (const z of DEPTH.slices) { const l = L('z' + z, { parallax: depthF(z) }); l.z = z; l.parallaxY = depthF(z); this.layers[l.name] = l; this.depth.push(l); }
      const zs = { bg0: 60, bg1: 20, bg2: 12, fg: -9.9 }; for (const n in zs) { this.layers[n].z = zs[n]; this.depth.push(this.layers[n]); }
      this.depth.sort((a, b) => b.z - a.z);   // far to near
      const bh = DEPTH.blurH, bw = Math.round(RT_W * bh / RT_H);
      this.rtBlur = rt(bw, bh, true); this.rtBlur2 = rt(bw, bh, true); this.blurSize = [bw, bh];
    }
    const PW = RT_W * HD, PH = RT_H * HD;   // physical target size; the cameras stay in world px
    this.rtBg = rt(PW, PH, PAINTED); this.rtWorld = rt(PW, PH, PAINTED); this.rtLight = rt(PW, PH, PAINTED); this.rtGlow = rt(PW, PH, PAINTED); this.rtFg = rt(PW, PH, PAINTED);
    this.rtComp = rt(PW, PH, true); this.rtB1 = rt(RT_W >> 1, RT_H >> 1, true); this.rtB2 = rt(RT_W >> 1, RT_H >> 1, true); this.rtB3 = rt(RT_W >> 2, RT_H >> 2, true); this.rtB4 = rt(RT_W >> 2, RT_H >> 2, true);
    // lights
    this.lightBuf = new QuadBuf({ aPos: 2, aCenter: 2, aCol: 4, aParam: 2 }, 64);
    this.gridTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); this.gridTex.needsUpdate = true;
    this.lightMat = new THREE.ShaderMaterial({ uniforms: { uGrid: { value: this.gridTex }, uGridSize: { value: new THREE.Vector2(1, 1) } }, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    this.lightScene = new THREE.Scene(); const lm = new THREE.Mesh(this.lightBuf.geo, this.lightMat); lm.frustumCulled = false; this.lightScene.add(lm);
    // fullscreen passes
    this.fsScene = new THREE.Scene(); this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.fsQuad.frustumCulled = false; this.fsScene.add(this.fsQuad);
    this.fsCam = new THREE.Camera();
    const V3 = (a, b, c) => new THREE.Vector3(a, b, c);
    this.compMat = fsMat(COMPOSITE_FS, { tBg: { value: this.rtBg.texture }, tWorld: { value: this.rtWorld.texture }, tLight: { value: this.rtLight.texture }, tGlow: { value: this.rtGlow.texture }, tFg: { value: this.rtFg.texture },
      uBgTint: { value: V3(1, 1, 1) }, uFog: { value: V3(0.2, 0.25, 0.4) }, uAmbient: { value: V3(0.3, 0.3, 0.4) }, uFgTint: { value: V3(0.2, 0.2, 0.3) }, uFogAmt: { value: 0.3 }, uTime: { value: 0 }, uDark: { value: 0 }, uLightSteps: { value: PAINTED ? 48 : 10 }, uCam: { value: new THREE.Vector2() } });
    this.blurMat = fsMat(BLUR_FS, { tSrc: { value: null }, tAdd: { value: this.rtGlow.texture }, uDir: { value: new THREE.Vector2() }, uThresh: { value: 0 } });
    this.finalMat = fsMat(FINAL_FS, { tScene: { value: this.rtComp.texture }, tBloom: { value: this.rtB4.texture }, tGlow: { value: this.rtGlow.texture }, uSub: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2(VIEW_W, VIEW_H) },
      uTime: { value: 0 }, uSat: { value: 1 }, uBloom: { value: 0.9 }, uVig: { value: 0.45 }, uFlash: { value: 0 }, uFlashCol: { value: V3(1, 1, 1) }, uAberr: { value: 0 }, uFade: { value: 1 }, uHurt: { value: 0 },
      uC25: { value: V3(0.25, 0.25, 0.25) }, uC50: { value: V3(0.5, 0.5, 0.5) }, uC75: { value: V3(0.75, 0.75, 0.75) } });
    this.env = { ambient: [0.3, 0.3, 0.4], fog: [0.2, 0.25, 0.4], fogAmt: 0.3, bgTint: [1, 1, 1], fgTint: [0.1, 0.1, 0.16], sat: 1, grade: null, bloom: 0.9, vignette: 0.45 };
    this.fx = { flash: 0, flashCol: [1, 1, 1], aberr: 0, fade: 1, hurt: 0 };
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2); let w = innerWidth, h = innerHeight; const ar = VIEW_W / VIEW_H;
    if (w / h > ar) w = Math.round(h * ar); else h = Math.round(w / ar);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.r.setPixelRatio(1); this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
    this.outW = Math.round(w * dpr); this.outH = Math.round(h * dpr); this.cssW = w; this.cssH = h;
  }
  async loadTexture(url) {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = false;
    if (url.includes('/painted/')) { tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; }
    return tex;
  }
  canvasTexture(cv) { const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; return tex; }
  setGrid(bytes, w, h) {
    this.gridTex.dispose();
    this.gridTex = new THREE.DataTexture(bytes, w, h, THREE.RedFormat, THREE.UnsignedByteType); this.gridTex.magFilter = this.gridTex.minFilter = THREE.NearestFilter; this.gridTex.needsUpdate = true;
    this.lightMat.uniforms.uGrid.value = this.gridTex; this.lightMat.uniforms.uGridSize.value.set(w, h);
  }
  updateGrid() { this.gridTex.needsUpdate = true; }
  begin() { for (const k in this.layers) this.layers[k].begin(); this.lightBuf.clear(); }
  light(x, y, radius, color, intensity = 1, shadow = true) {
    const b = this.lightBuf, i = b.alloc(), P = b.arr.aPos, C = b.arr.aCenter, K = b.arr.aCol, M = b.arr.aParam;
    const x0 = (x - radius) * TILE, x1 = (x + radius) * TILE, y0 = (y - radius) * TILE, y1 = (y + radius) * TILE;
    P.set([x0, y0, x1, y0, x1, y1, x0, y1], i * 8);
    for (let k = 0; k < 4; k++) { C[i * 8 + k * 2] = x; C[i * 8 + k * 2 + 1] = y; K.set([color[0], color[1], color[2], intensity], i * 16 + k * 4); M[i * 8 + k * 2] = radius; M[i * 8 + k * 2 + 1] = shadow ? 1 : 0; }
  }
  _cam(ox, oy) { const c = this.cam; c.left = ox; c.right = ox + RT_W; c.bottom = oy; c.top = oy + RT_H; c.updateProjectionMatrix(); }
  _pass(mat, target) { this.fsQuad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.fsCam); }
  // camX/camY: bottom-left of the view in world pixels (float)
  render(camX, camY, time) {
    const r = this.r, Ls = this.layers, e = this.env;
    for (const k in Ls) Ls[k].end(); this.lightBuf.flush();
    const snap = v => Math.floor(v * HD) / HD;
    const ix = snap(camX), iy = snap(camY), fx = camX - ix, fy = camY - iy;
    const layerCam = L => { this._cam(snap(ix * L.parallax + L.offX) - 1, snap(iy * (L.parallaxY ?? L.parallax) + L.offY) - 1); };
    r.setClearColor(0x000000, 0);
    if (PAINTED) {
      // behind the blur plane: a 360 px tall target, blurred, then laid into the background; nearer background slices sharp on top
      const bz = DEPTH.blurZ, b = this.blurMat.uniforms, [bw, bh] = this.blurSize;
      r.setRenderTarget(this.rtBlur); r.setClearColor(0x05060a, 1); r.clear();
      for (const l of this.depth) if (l.z > bz) { layerCam(l); r.render(l.scene, this.cam); }
      b.uThresh.value = 0; b.tSrc.value = this.rtBlur.texture; b.uDir.value.set(1 / bw, 0); this._pass(this.blurMat, this.rtBlur2);
      b.tSrc.value = this.rtBlur2.texture; b.uDir.value.set(0, 1 / bh); this._pass(this.blurMat, this.rtBlur);
      b.tSrc.value = this.rtBlur.texture; b.uDir.value.set(0, 0); this._pass(this.blurMat, this.rtBg);
      r.setClearColor(0x000000, 0);
      for (const l of this.depth) if (l.z > 0 && l.z <= bz) { layerCam(l); r.render(l.scene, this.cam); }
    } else {
      r.setRenderTarget(this.rtBg); r.setClearColor(0x05060a, 1); r.clear();
      for (const n of this.bgList) { layerCam(Ls[n]); r.render(Ls[n].scene, this.cam); }
    }
    r.setRenderTarget(this.rtWorld); r.setClearColor(0x000000, 0); r.clear();
    this._cam(ix - 1, iy - 1);
    for (const n of this.worldList) r.render(Ls[n].scene, this.cam);
    r.setRenderTarget(this.rtLight); r.clear(); r.render(this.lightScene, this.cam);
    r.setRenderTarget(this.rtGlow); r.clear(); r.render(Ls.glow.scene, this.cam);
    r.setRenderTarget(this.rtFg); r.clear();
    if (PAINTED) { for (const l of this.depth) if (l.z < 0) { layerCam(l); r.render(l.scene, this.cam); } }   // in front of the play plane, far to near
    else { layerCam(Ls.fg); r.render(Ls.fg.scene, this.cam); }
    const cu = this.compMat.uniforms;
    cu.uBgTint.value.fromArray(e.bgTint); cu.uFog.value.fromArray(e.fog); cu.uAmbient.value.fromArray(e.ambient); cu.uFgTint.value.fromArray(e.fgTint);
    cu.uFogAmt.value = e.fogAmt; cu.uTime.value = time; cu.uCam.value.set(ix - 1, iy - 1);
    this._pass(this.compMat, this.rtComp);
    // bloom: bright pass + two blur scales
    const b = this.blurMat.uniforms;
    b.tSrc.value = this.rtComp.texture; b.uThresh.value = 0.78; b.uDir.value.set(1.2 / RT_W, 0); this._pass(this.blurMat, this.rtB1);
    b.uThresh.value = 0; b.tSrc.value = this.rtB1.texture; b.uDir.value.set(0, 2.4 / RT_H); this._pass(this.blurMat, this.rtB2);
    b.tSrc.value = this.rtB2.texture; b.uDir.value.set(4.0 / RT_W, 0); this._pass(this.blurMat, this.rtB3);
    b.tSrc.value = this.rtB3.texture; b.uDir.value.set(0, 4.0 / RT_H); this._pass(this.blurMat, this.rtB4);
    // HUD is drawn over the composite after the bloom source was taken (unlit, no parallax, no glow)
    r.setRenderTarget(this.rtComp); this._cam(-1, -1); r.render(Ls.hud.scene, this.cam);
    const f = this.finalMat.uniforms, g = e.grade;
    f.uSub.value.set(fx, fy); f.uOut.value.set(this.outW, this.outH); f.uTime.value = time; f.uSat.value = e.sat; f.uBloom.value = e.bloom; f.uVig.value = e.vignette;
    f.uFlash.value = this.fx.flash; f.uFlashCol.value.fromArray(this.fx.flashCol); f.uAberr.value = this.fx.aberr; f.uFade.value = this.fx.fade; f.uHurt.value = this.fx.hurt;
    if (g) { f.uC25.value.set(g.r[0], g.g[0], g.b[0]); f.uC50.value.set(g.r[1], g.g[1], g.b[1]); f.uC75.value.set(g.r[2], g.g[2], g.b[2]); }
    r.setRenderTarget(null); r.setViewport(0, 0, this.outW, this.outH); this.fsQuad.material = this.finalMat; r.render(this.fsScene, this.fsCam);
  }
}
