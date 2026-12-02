# Painted layer pieces spec (foreground / background depth art)

What to make, per biome, so the room kit's environment layers (`scripts/layers.js`, measured from the reference game's
renderers) can be drawn with your painted art. Start with **Mothroot Hollows** (your `ashen-root-ossuary` tileset).

## How the game uses a piece (so the art does not have to)

The kit plans every room: about 90 pieces per screen in seven depth layers, each piece with a kind, a size, a depth, a
rotation, a mirror flag, a tint and a blur flag. The game picks one of your pieces of that kind and shape, and then:

| The game does this | So the art must NOT |
|---|---|
| darkens it by depth (full colour near the play plane, 0.68 at z 5–12, 0.5 at z 12–30, 0.4 beyond) | be pre-darkened, faded or fogged |
| draws 84% of near-foreground and 35% of foreground pieces as **pure black silhouettes** | rely on interior detail to read (the outline must read alone) |
| blurs everything behind the blur plane (z 10.7 in Mothroot) | be blurred or soft-focused |
| rotates 54–78% of pieces, **median 41–76°, often past 90° (upside down)**, either way | have a "this way up" look: no flat cut base, no ground, no cast shadow, no strong one-sided light |
| mirrors 36–44% of pieces | contain text, symbols or anything that looks wrong flipped |
| scales it to 3–7 tiles tall on screen (from a third to over twice that) | depend on a fixed size |
| adds real light at `light` pieces | - |

The same piece is reused at every depth, so one library per biome covers all seven layers.

## Rules for every piece

1. **One complete object per image**, centred, with about 4% empty margin on every side. Nothing touches or is cut by the
   canvas edge. Clusters (several stones, a tuft of fronds) count as one object.
2. **Every end is finished**: tapered, rounded or broken naturally. No flat cut base, no straight sawn edge.
3. **Transparent background** with clean, hard-edged alpha: fully transparent outside the object, no faint haze, no drop
   shadow, no glow halo (except `light` pieces), no ground line, no backdrop.
4. **Lighting**: soft form lighting with a thin pale rim all around the silhouette, at most a gentle top light. It must
   still look right upside down.
5. **Full value, your palette**: paint at the same brightness, line work and finish as the Mothroot tileset (attach
   `ashen-root-ossuary.png` as the style reference on every prompt). The game does all the darkening.
6. **Strong silhouette**: an interesting, readable outline with a few gaps and spurs, because most foreground uses show
   only the shape in black.
7. Side view, no perspective. Same painted scale for every piece of the biome.

## Canvas, shape and file names

Name: `<kind>_<shape>_<nn>.png`. The game matches the kit's planned width/height to the nearest shape of that kind.

| Shape | Object proportion (width / height) | Canvas |
|---|---|---|
| `tall` | about 0.3 to 0.7 | 1024 x 1536 portrait |
| `square` | about 0.7 to 1.4 | 1024 x 1024 |
| `wide` | about 1.4 to 3.5 | 1536 x 1024, object in a horizontal band |

Generate at the largest size the tool gives; I trim and resize (8 texels per game px, about 900 px on the long side).

**Haze is the one exception**: paint it as **white mist on a pure black background**, nothing else in the image. I turn the
brightness into transparency and tint it per biome. Haze is the only partly transparent art in the game.

## Style line (start every prompt with it)

> Dark fantasy hand-painted 2D game art, same style, palette, line work and finish as the attached tileset (dusty
> mauve-rose faceted stone, twisting root fibres, pale bone accents, near-black shadow). ONE isolated object for a
> side-scrolling game's foreground/background layers, centred with a small empty margin, every end finished naturally (no
> flat cut base), transparent background, no ground, no shadow, no backdrop, no text. Soft form lighting with a thin pale
> rim all around so it reads at any rotation. Strong, readable silhouette.

## Mothroot Hollows: the 36 pieces

Counts follow the kit's measured kind mix (rock 33%, unnamed shapes 35%, plants 16%, hanging 8%, light 1.5%, haze 5–11%)
and its shape spread (width/height p10 0.3, median 1.0–1.5, p90 2.3–3.4). **Make the 7 starred pieces first**; I put
them in the game so you can judge the look before making the rest.

### Rock (10)
| File | Prompt (after the style line) |
|---|---|
| `rock_tall_01` | a jagged faceted mauve stone spire, tapering to a point at both ends |
| `rock_tall_02` | three faceted stones stacked and bound by one thin pale root |
| `rock_tall_03` | a cracked stone stalactite cluster, several points of different lengths |
| `rock_square_01` | one large faceted boulder with a few hairline cracks |
| `rock_square_02` ★ | a cluster of four or five faceted boulders of different sizes |
| `rock_square_03` | a boulder wrapped by a twisting root, one small bone-white fang tip |
| `rock_wide_01` | a long stone slab with rounded broken ends |
| `rock_wide_02` ★ | a row of faceted rim stones like the tileset's ledge edge, tapering at both ends |
| `rock_wide_03` | a thin shelf of layered stone, broken off at both ends |
| `rock_wide_04` | a low mound of loose rubble and small stones |

### Ossuary shapes (10, the "other" kind: roots, bone, ruin)
| File | Prompt |
|---|---|
| `other_tall_01` ★ | a thick twisting root trunk like the roots in the tileset walls, splitting into tendrils at both ends |
| `other_tall_02` | a long weathered bone, both knobbed ends intact, a root wound around it |
| `other_tall_03` | a column of stacked vertebrae, slightly curved |
| `other_square_01` | a curved ribcage arc, pale bone with dark root fibres threaded through |
| `other_square_02` | a tangled knot of roots and small bones |
| `other_square_03` | a broken carved stone fragment overgrown with root fibres |
| `other_wide_01` | a long gnarled root tapering at both ends, small rootlets along it |
| `other_wide_02` | a low heap of small bones and stone chips |
| `other_wide_03` | a curved tusk-like bone arc |
| `other_wide_04` | a loose lattice of crossing thin roots |

### Plants (6)
| File | Prompt |
|---|---|
| `plant_tall_01` | tall thin stalks with drooping seed heads, dusty pale |
| `plant_tall_02` | a sprig of pale feathery fronds |
| `plant_square_01` ★ | a dense tuft of dry pale root fibres and small leaves |
| `plant_square_02` | a cluster of small shelf fungi |
| `plant_wide_01` | a creeping vine strand with small leaves, tapering at both ends |
| `plant_wide_02` | a low spread of moss with tiny moth-wing shaped lichen |

### Hanging (4)
| File | Prompt |
|---|---|
| `hanging_tall_01` ★ | a curtain of thin hanging roots of uneven lengths, gathered at the top, each strand tapering |
| `hanging_tall_02` | a few strings of tiny bones and root beads |
| `hanging_tall_03` | a beard of dry hanging moss |
| `hanging_tall_04` | one long root tendril ending in a small bone-white fang tip |

### Light (2): the game adds a real light at these
| File | Prompt |
|---|---|
| `light_square_01` ★ | a cluster of glowing moth-wing lichen, the same warm glow as your bell-blossom light props, glow painted into the object only |
| `light_tall_01` | a stalk of glowing pale bell blossoms, the same glow, glow painted into the object only |

### Haze (4): white mist on pure black (see above)
| File | Prompt (do not use the style line; use this instead) |
|---|---|
| `haze_wide_01` ★ | soft white mist wisp, about 2:1, very soft feathered edges, faint internal swirls, on a pure black background, nothing else |
| `haze_square_01` | soft round white mist puff, very soft edges, on pure black, nothing else |
| `haze_wide_02` | long drifting white mist, about 3:1, on pure black, nothing else |
| `haze_wide_03` | a long thin horizontal band of white mist, about 6:1, fading out at both ends, on pure black, nothing else |

Shadow cards (0.5% of pieces) are soft dark blobs; I make those in code.

## Hand-off

Put the PNGs in one folder named `cavern_layers/` with the names above and upload it (a zip is fine). I clean the alpha,
trim, resize, turn the haze into alpha, and register each piece by kind and shape. The other biomes use the same 36
names; only the subjects and palette change (from that zone's tileset).
