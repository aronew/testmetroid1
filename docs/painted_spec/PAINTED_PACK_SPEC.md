# Painted biome pack spec

Exact parameters for making painted biome packs that drop into this game the same way the pixel packs do. Every number
below is the pixel pack's own number; only the art style changes (yours) and the resolution (8x).

## Units

- **Game pixel**: the game world is drawn at 320x180 game px per screen; a tile is 16x16 game px; the Seeker is about 17x24.
- **Painted scale: 8 texels per game px.** Final sizes below are game px x 8. Generate as large as the tool allows; I
  resize to the final size, so a bigger generation just means more detail.
- **Light from above** on everything, the same scale on every piece of a biome, thick dark outline, side view, no perspective.

## Style line (add to every prompt)

Use your own painted look; the pixel packs used this house line, adapted here for painted art:

> Use case: stylized-concept. Dark fantasy hand-painted 2D game art, Hollow Knight inspired, muted desaturated palette with one
> glowing accent colour, thick dark outline, clean readable silhouette, soft painted shading, side view, no perspective.
> Production asset, not a mockup scene. No text, no labels, no grid, no frame, no ground or background under the object.

Attach your matching concept/terrain image as the style reference for every piece of that biome.

## The 11 files of one biome

| File | What | Final size (texels) | Game size (px) | Background | Rules |
|---|---|---|---|---|---|
| `tileset.png` | 16 corner tiles | 512 x 512 (4x4 tiles of 128) | 64 x 64 (tiles of 16) | transparent | paint over `tile_template.png` (below) |
| `bg_far.png` | distant backdrop painting | 4736 x 2880 (1.64:1) | 592 x 360 | **opaque** | whole frame painted; misty, low contrast, no ground line at the very bottom |
| `bg_mid.png` | far silhouette strip | 4096 x 1024 (4:1) | 512 x 128 | transparent | seamless left/right; shown as a flat fog-coloured silhouette, so shape matters, not detail |
| `bg_near.png` | nearer silhouette strip | 4096 x 1024 (4:1) | 512 x 128 | transparent | seamless left/right; bigger shapes than mid; shown dark |
| `fg.png` | foreground strip | 4096 x 1024 (4:1) | 512 x 128 | transparent | seamless left/right; near-black clutter; only its top ~38% shows at the bottom of the screen |
| `floor_a/b/c.png` | small floor props | see table | see table | transparent | object stands on the bottom edge, centred |
| `floor_big_a/b.png` | tall floor props | see table | see table | transparent | stands on the bottom edge, centred |
| `ceil_a/b.png` | ceiling hangers | see table | see table | transparent | hangs from the top edge, flat attachment at the top |
| `light_a.png` | standing light | see table | see table | transparent | stands on the bottom edge; flame/glow painted in |
| `light_b.png` | hanging light | see table | see table | transparent | hangs from the top edge; flame/glow painted in |
| `bg_a.png` | background set piece | see table | see table | transparent | stands on the bottom edge |

Generation canvas for strips: ChatGPT makes 1536x1024 at most, so ask for "a very wide 4:1 strip filling the lower part of a
1536x1024 transparent canvas, upper part empty"; I crop it to 4:1 and blend the ends so it tiles. For props, use a canvas
with the same proportions as the listed size (portrait 1024x1536 for tall pieces, square 1024x1024 for the rest) and keep
the object filling it with a small margin.

## The tileset (the important one)

![template](tile_template.png)

`tile_template.png` is the pixel tileset's exact layout: 4x4 tiles, each 256x256 in the template, grey = rock, cream = air
(corner tiles, bits NW=1 NE=2 SW=4 SE=8). The pixel version was made with PixelLab `create_sidescroller_tileset`:
**tile size 16, transition size 0.25, detail "highly detailed", shading "detailed shading"**, described by a *lower*
material (the rock interior) and a *transition* material (the walkable top and rim). Painted equivalents:

- **Transition size 0.25** = the rim/top material is about a quarter of a tile thick (64 px of a 256 px template tile).
- Keep the rock/air split where the template puts it; only the outline may become organic, within ~12% of a tile.
- Wherever rock meets a tile's edge, the rim must hit that edge at the same height and thickness, so tiles that share an
  edge line up. Tiles that are rock edge to edge are plain dark interior, no rim.
- Air is genuinely transparent (no cream, no grid lines).

**Tileset prompt** (fill in the two materials from the zone table):

> [style line] Asset type: 16-tile terrain TILESET for a 2D side-scrolling metroidvania (dual-grid corner tiles).
> Image 1 is the EXACT LAYOUT to paint over: a 4x4 grid of 256 px tiles, grey = solid rock, cream = empty air. Keep every
> tile's rock/air split; only the rock outline may become organic, within about 12% of a tile. Image 2 is my painted
> terrain: match its line work, shading and finish. Interior material: **[lower]**. Top surface and rim, about a quarter of a
> tile thick: **[transition]**. Undersides get a darker rim with a few hanging tips. Wherever rock meets a tile edge the rim
> meets it at the same height and thickness so neighbouring tiles line up. Full-rock tiles are plain dark interior. Air is
> fully transparent, no grid lines, no borders.

## Zones: tileset materials (the pixel packs' own lower / transition descriptions)

| Zone | Pack | Lower (interior) | Transition (top / rim) |
|---|---|---|---|
| Mothroot Hollows | `cavern` | dark blue-grey cavern rock, layered slate with subtle cracks, very dark solid interior | pale dusty stone ledge with tufts of dry root fibres and tiny glowing moth-wing lichen |
| Lullhaven | `bellfort` | old dark brown-ochre brick wall, small weathered bricks, dark low-contrast dusky violet-brown shadowed masonry | worn pale warm cobblestone walkway with a dark timber beam edge, lighter than the wall |
| Glasswater Deeps | `waterworks` | dark teal wet stone blocks, large damp sea-green masonry, very dark low-contrast deep teal shadowed stone | slick pale sea-green stone ledge edged with algae and a thin glassy cyan water sheen, lighter than the wall |
| Thornveil | `thicket` | dark packed earth full of twisted tangled roots, very dark low-contrast green-black soil and root bark | mossy grass top with small leaves, lighter fresh moss green, clearly lighter than the earth |
| Quartz Warrens | `maze` | violet-grey layered sandstone, horizontal sediment strata, dark low-contrast dusky violet shadowed rock | pale sand ledge with small pink quartz crystal chips, light warm lilac sand, clearly lighter than the rock |
| Sorrowfen | `marsh` | very dark wet peat and black-brown swamp mud with a few tangled dark roots, low contrast, almost uniform dark olive-brown | lighter slimy olive-green moss with pale dead reed stubble, clearly brighter than the mud below, detailed walkable top |
| Emberworks | `foundry` | black riveted iron plates and soot-dark brick, very dark charcoal, low contrast, almost uniform black-grey with faint rivets | brass-edged iron grating walkway, lighter warm brass and worn steel trim, clearly brighter than the dark iron below, detailed walkable top |
| Galecrest | `summit` | dark blue-grey frost-cracked mountain rock, dim slate blue, low contrast, almost uniform dark cold stone with thin pale frost cracks | thick white-blue snow cap with small icicles hanging on the lip, bright snow clearly lighter than the rock below, detailed walkable top |
| Vesper Cloister | `citadel` | shadowed grey-lilac marble blocks with thin dark seams, dim and low contrast, dusky violet-grey stone wall interior | polished pale marble cornice with a thin gold trim line, bright pale lilac-white ledge clearly lighter than the stone below, detailed walkable top |
| Reverie Crown | `dream` | deep violet-pearl palace stone with faint iridescent pink and cyan veins, dark dusky purple, low contrast, almost uniform deep violet smooth stone | polished white-gold trim ledge with a pastel rainbow pearlescent sheen, bright pearl white and pale gold clearly lighter than the violet stone below, detailed walkable top |

## Zones: prop sizes (game px, from the pixel packs; final texels = x8)

The pixel packs' prop subjects were themed to each zone; pick subjects from your concept art for each role.

| Role | What it is |
|---|---|
| `floor_a` | small floor dressing (plant, fungus or rock clump) |
| `floor_b` | small floor dressing, different from floor_a |
| `floor_c` | small floor dressing, different again |
| `floor_big_a` | tall floor piece (crystal, stump, statue, pillar stub) |
| `floor_big_b` | second tall floor piece |
| `ceil_a` | hangs from a ceiling (roots, moss, chains, drips) |
| `ceil_b` | second ceiling hanger |
| `light_a` | standing light source (lantern on a post, brazier, candles); the game adds a real light at it |
| `light_b` | hanging light source (lamp, glowing pod); the game adds a real light at it |
| `bg_a` | large dim background set piece (arch, ruin, statue) drawn behind the play space |

| Zone (pack) | `floor_a` | `floor_b` | `floor_c` | `floor_big_a` | `floor_big_b` | `ceil_a` | `ceil_b` | `light_a` | `light_b` | `bg_a` |
|---|---|---|---|---|---|---|---|---|---|---|
| Mothroot Hollows (`cavern`) | 28x24 | 21x23 | 32x32 | 35x56 | 42x56 | 29x62 | 30x56 | 28x43 | 32x41 | 120x119 |
| Lullhaven (`bellfort`) | 21x18 | 26x23 | 26x28 | 32x64 | 46x50 | 32x64 | 32x58 | 21x48 | 18x45 | 120x125 |
| Glasswater Deeps (`waterworks`) | 27x21 | 29x26 | 19x25 | 39x60 | 34x56 | 32x64 | 32x62 | 18x44 | 20x44 | 105x103 |
| Thornveil (`thicket`) | 31x29 | 20x18 | 32x28 | 44x36 | 47x57 | 32x62 | 32x61 | 24x42 | 32x42 | 127x119 |
| Quartz Warrens (`maze`) | 20x26 | 24x14 | 26x21 | 36x57 | 43x49 | 31x63 | 29x64 | 28x43 | 24x45 | 119x115 |
| Sorrowfen (`marsh`) | 28x27 | 24x30 | 28x25 | 48x63 | 46x61 | 32x60 | 32x56 | 24x40 | 20x38 | 110x118 |
| Emberworks (`foundry`) | 26x23 | 24x15 | 28x30 | 38x56 | 47x63 | 32x62 | 32x60 | 26x36 | 32x44 | 124x121 |
| Galecrest (`summit`) | 28x30 | 29x31 | 26x23 | 41x55 | 47x57 | 32x64 | 32x59 | 27x40 | 20x43 | 128x125 |
| Vesper Cloister (`citadel`) | 30x24 | 24x30 | 20x21 | 33x60 | 34x63 | 12x58 | 30x62 | 26x47 | 30x45 | 68x115 |
| Reverie Crown (`dream`) | 24x20 | 20x18 | 25x20 | 42x56 | 23x57 | 32x60 | 32x62 | 24x36 | 20x41 | 116x113 |

Example: Mothroot `floor_big_a` is 35x56 game px -> final 280x448 texels; generate it on a 1024x1536 portrait canvas
standing on the bottom edge.

## Hand-off

Name the files exactly as above, one folder per zone pack (`cavern/`, `bellfort/`, ...), and upload them here (a zip is
fine). I clean them the same way the pixel packs were cleaned (hard transparent edges, trim, resize to the final size,
strips made seamless, tileset cut to the exact tile shapes) and they load in the game with no other changes.
