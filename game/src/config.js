// Global constants. World units are tiles (y up); 1 tile = 16 px on a 320x180 internal screen (x6 = 1080p), the Seeker pack's native resolution.
// Movement numbers are the room kit's decoded defaults (data/movement.json) so the generated
// geometry (5-tile jumps, 7-tile gaps, 10 with dash) fits the character.
export const TILE = 16;
// ?art=painted: the painted biome packs and painted Seeker (assets/painted), drawn at HD x the 320x180 world resolution
// with smooth filtering; the world, its rooms and every placement rule are unchanged. ?hd=N picks the scale (3-6).
const _q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
export const PAINTED = _q.get('art') === 'painted';
export const HD = PAINTED ? Math.max(3, Math.min(6, Math.round(+(_q.get('hd') || 6)))) : 1;
export const VIEW_W = 320, VIEW_H = 180;
// Painted-mode depth model (decoded values): a perspective camera 38.1 units from the play plane, so a piece at depth z
// scrolls and scales by f = 38.1 / (38.1 + z) (z > 0 behind the play plane, z < 0 in front). Brightness by depth, no fog:
// 1.0 up to z 3, 0.6 at 10, 0.5 at 20, 0.4 at 40 and beyond. Everything behind the blur plane (z 9.4) is drawn into a
// 360 px tall target, blurred, and laid behind the sharp layers.
export const DEPTH = {
  cam: 38.1, blurZ: 9.4, blurH: 360,
  // band: z range, share of all pieces, slices it draws into
  bands: {
    nearFg: { z: [-14, -5], share: 0.12, slices: [-12, -8, -6], black: 0.84 },
    fg: { z: [-5, -0.5], share: 0.28, slices: [-4, -2.5, -1.5, -0.8] },
    play: { z: [-0.5, 0.5], share: 0.22 },
    nearBg: { z: [0.5, 5], share: 0.19, slices: [0.8, 1.5, 2.5, 4] },
    midBg: { z: [5, 12], share: 0.11, slices: [6, 8, 9, 11] },
    farBg: { z: [12, 30], share: 0.06, slices: [14, 18, 24, 30] },
    backdrop: { z: [30, 60], share: 0.03, slices: [45] },
  },
  pieceH: [48, 112],          // on-screen height, 3-7 tiles
  fgEdge: 0.7,                // foreground pieces on rock edges (65-75%)
  mirror: 0.5, rotate: 0.7,   // about half mirrored, most rotated
};
DEPTH.slices = Object.values(DEPTH.bands).flatMap(b => b.slices || []);
export const depthF = z => DEPTH.cam / (DEPTH.cam + z);
export const depthTint = z => z <= 3 ? 1 : z <= 10 ? 1 - 0.4 * (z - 3) / 7 : z <= 20 ? 0.6 - 0.1 * (z - 10) / 10 : z <= 40 ? 0.5 - 0.1 * (z - 20) / 20 : 0.4;

export const VIEW_TW = VIEW_W / TILE, VIEW_TH = VIEW_H / TILE;
export const STEP = 1 / 120;

export const MOVE = {
  run: 8.25, airRun: 7.55, djumpAir: 0.4, foot: 0.14, gravity: 60, maxFall: 30,
  jumpSpeed: 18.6, jumpHold: 0.16, jumpMinHold: 0.04,
  djumpSpeed: 18.6 * 1.1, djumpHold: 0.08,
  dashSpeed: 28, dashTime: 0.1, dashCooldown: 0.425,
  wjKick: 12, wjUp: 18.6, wjLock: 0.1, wjLockLong: 0.3, airAccel: 260, groundAccel: 140, wallSlideMax: 5, wallSlideAccel: 24,
  coyote: 0.06, buffer: 0.11,
  pogoSpeed: 20, bounce: 12,
  grappleRange: 13, grappleSpeed: 34,
  hurtInvul: 1.1, hurtKnock: [9, 9], hurtLock: 0.28,
};
// hero body (tiles): 10x22 px hitbox, feet at the origin
export const HERO = { w: 10 / 16, h: 22 / 16 };

export const NEEDLE = [5, 9, 13, 17, 21];              // kit data/needle.json
export const SCALING = {                                // kit damage-scaling rows (reference/formulas.md)
  none: [1, 1, 1, 1, 1], early125: [1.25, 1, 1, 1, 1], flat80: [1, 0.8, 0.8, 0.8, 0.8],
  early140: [1.4, 1.2, 1, 1, 1], early150: [1.5, 1.2, 1, 1, 1], late70: [1, 0.9, 0.9, 0.7, 0.7], steep: [1, 0.8, 0.75, 0.6, 0.6],
};
export const HAZARD_DAMAGE = { SPIKES: 1, LAVA: 2, STEAM: 2, ZAP: 1, COAL_SPIKES: 1, ACID: 1, PIT: 1 };
export const ENEMY_INVUL = 0.2;                         // kit: HealthManager.invulnerableTime 0.25
export const COIN_VALUE = [1, 5, 25];                   // small / medium / large rosaries (assumed values, per kit)

export const SOUL_MAX = 99, SOUL_PER_HIT = 11, SPELL_COST = 33, HEAL_COST = 33;

export const ABILITY_INFO = {
  dash: { title: 'Wakeful Step', text: 'Press DASH to burst forward. Crosses wide gaps.' },
  walljump: { title: 'Briar Grip', text: 'Cling to rough walls and JUMP to kick away.' },
  doublejump: { title: 'Cinder Plume', text: 'Press JUMP again in the air.' },
  grapple: { title: 'Chorister\'s Thread', text: 'Press GRAPPLE near a ring to fly to it. Jump as you let go to leap further.' },
  bow: { title: 'Dreamstring Bow', text: 'Hold BOW to loose arrows of light.' },
  spell: { title: 'Prism Sigil', text: 'Press CAST to fire a bolt. Costs soul.' },
};

export const BIOME_TINT = {
  // name: [bg tint, fog colour, fog amount, ambient boost, accent light colour]
  cavern: { accent2: [0.55, 0.95, 0.9], life: 'moths', fog: [0.20, 0.26, 0.42], fogAmt: 0.30, accent: [1.0, 0.78, 0.45], dust: [0.75, 0.8, 1.0] },
  bellfort: { accent2: [1.0, 0.55, 0.75], life: 'moths', fog: [0.42, 0.30, 0.22], fogAmt: 0.24, accent: [1.0, 0.72, 0.38], dust: [1.0, 0.85, 0.6] },
  waterworks: { accent2: [1.0, 0.8, 0.5], life: 'drips', fog: [0.12, 0.34, 0.42], fogAmt: 0.34, accent: [0.45, 0.95, 1.0], dust: [0.6, 0.95, 1.0] },
  thicket: { accent2: [1.0, 0.6, 0.45], life: 'leaves', fog: [0.14, 0.32, 0.20], fogAmt: 0.30, accent: [0.75, 1.0, 0.5], dust: [0.8, 1.0, 0.6] },
  maze: { accent2: [0.5, 0.9, 1.0], life: 'sparkle', fog: [0.34, 0.22, 0.44], fogAmt: 0.30, accent: [0.9, 0.6, 1.0], dust: [0.95, 0.75, 1.0] },
  marsh: { accent2: [1.0, 0.75, 0.4], life: 'spores', fog: [0.20, 0.30, 0.16], fogAmt: 0.40, accent: [0.7, 1.0, 0.45], dust: [0.75, 0.95, 0.5] },
  foundry: { accent2: [0.5, 0.85, 1.0], life: 'embers', fog: [0.45, 0.18, 0.10], fogAmt: 0.30, accent: [1.0, 0.5, 0.2], dust: [1.0, 0.6, 0.3] },
  citadel: { accent2: [0.75, 0.6, 1.0], life: 'candle', fog: [0.30, 0.28, 0.40], fogAmt: 0.26, accent: [1.0, 0.86, 0.55], dust: [1.0, 0.95, 0.8] },
  summit: { accent2: [1.0, 0.82, 0.55], life: 'snow', fog: [0.34, 0.42, 0.56], fogAmt: 0.3, accent: [0.85, 0.95, 1.0], dust: [1.0, 1.0, 1.0] },
  dream: { accent2: [0.6, 0.95, 1.0], life: 'sparkle', fog: [0.50, 0.38, 0.60], fogAmt: 0.34, accent: [1.0, 0.8, 0.95], dust: [1.0, 0.85, 1.0] },
};
