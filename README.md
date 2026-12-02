# The Sleeping Reach

A 2D pixel-art metroidvania in Three.js: 200 rooms across 10 zones, generated with the
metroidvania room kit and dressed, lit and populated by the game.

## Run it

The game is a static site in `game/` (no build step; Three.js is vendored).

```bash
python3 tools/pack_seeker.py /path/to/Seeker_PRO Dream
```

```bash
cd game && python3 -m http.server 8377
```

Then open `http://localhost:8377/`.

The first command builds the player atlas from the Seeker PRO pack (Primitive Pixels). That pack
is a paid asset whose licence forbids redistributing the art, so `game/assets/seeker/` is
git-ignored and has to be built locally from your own copy.

## Controls

| Action | Keys |
|---|---|
| Move | Arrows / WASD |
| Jump (hold for height, again in air for double jump, against a wall to kick off) | Z / Space |
| Attack (tap for the 3-hit combo, hold for the charged heavy, up / down in air for pogo) | X / J |
| Dash | C / Shift |
| Bow (hold to keep firing) | F |
| Spell | V |
| Grapple to the nearest ring | E |
| Heal (hold, costs soul) | Q |
| Interact / rest / enter | Up |
| Map | Tab / M |
| Pause, mute | Esc, N |

A gamepad works too.

Useful URL switches: `?room=<id>` start in a room, `?all=1` every ability, `?new=1` fresh save,
`?debug=1` collision overlay, `?mute=1`.

## Layout

| Path | What |
|---|---|
| `world/config.json` | Zone plan, rosters and bosses fed to the room kit |
| `world/world.json`, `world/world_terrain.json` | Kit output: room graph (seed 25) and per-room terrain with proven locks |
| `world/generate_report.txt`, `world/terrain_report.txt` | ASCII map, progression and construction report |
| `game/src/` | Engine: `gfx.js` renderer, `room.js` room art and collision, `player.js`, `enemies.js`, `main.js` game loop |
| `game/data/` | Game-ready data built from `world/` by `tools/build_data.js` |
| `game/assets/` | Generated biome, enemy and object art plus `manifest.json` |
| `tools/` | Data and asset pipeline, screenshot and playtest drivers, tests |

## Rebuilding

```bash
node tools/make_config.js
```

```bash
node <room-kit>/scripts/generate.js --config world/config.json --seed 25 --out world/world.json
```

```bash
node <room-kit>/scripts/terrain.js --world world/world.json --config world/config.json --out world/world_terrain.json --report
```

```bash
node tools/build_data.js && node tools/build_manifest.js
```

## Tests

With the server running:

```bash
node tools/playtest.js --script tools/tests/smoke.js
```

```bash
node tools/playtest.js --script tools/tests/envelope.js
```

```bash
node tools/playtest.js --script tools/tests/locks.js
```

`smoke.js` exercises abilities, objects, an arena, a boss and loads all 200 rooms; `envelope.js`
measures the real jump / dash / double-jump reach; `locks.js` checks every dash-gap lock is blocked
without dash and crossable with it.

## Credits

Player character art: Hooded Seeker by Primitive Pixels. World layout: metroidvania room kit.
Environment, enemy and object art generated with PixelLab. Three.js is MIT licensed.


## Painted art-style test (game/painted)

One room built by the metroidvania room kit (`world/painted_test`, seed 8, room `sanctum_03`), drawn with the painted
biome art and the painted Bone Seeker from the action-adventure project, played with this game's own movement code.

```
python3 tools/build_painted.py ../aronew/action-adventure   # convert the painted art (needs a checkout of that repo)
python3 tools/painted_room.py --crawl                          # snap the kit room to 2-tile painted cells (+ crawler copy)
python3 tools/build_painted_web.py                             # bundle into dist_painted/ for hosting
```

Open `game/painted/` from the local server. Keys 1-7 switch biome, M toggles the mood pass (fog, glows, grade).
The terrain follows the Godot project's PaintedTerrain recipe: painted edge tiles around solid cells, black interiors,
faded inner corners and the long platform prop for one-cell islands; rim and platform-surface positions are measured
from each biome's art. Decoration is placed along rock edges with the kit's measured depth split.


## Painted art in the main game (`?art=painted`)

Your painted environment packs and the painted Bone Seeker, converted into the same pack format and world sizes as
the pixel packs, so the game's own room builder dresses all 200 rooms with them (terrain, rock interior, edge
dressing, props by kind, lamps, four parallax layers, lighting). Rendered at 6x the 320x180 world with smooth filtering.

```
python3 tools/build_painted.py ../aronew/action-adventure         # painted Seeker atlas (step 1 of the art test)
python3 tools/build_painted_packs.py ../aronew/action-adventure   # painted packs -> game/assets/painted/
```

Open the game with `?art=painted` (F2 switches art in game). This converts the existing painted packs; it is a comparison
mode only (the hosted build opens in pixel art). Zone -> pack: Mothroot/Thornveil = Ashen Root Ossuary, Lullhaven =
Amber Hive Catacombs, Glasswater = Drowned Bell Sanctum, Quartz Warrens/Reverie Crown = Amethyst Echo Grotto,
Sorrowfen = Hollow Molt, Emberworks = Cinderheart Caldera, Galecrest/Vesper Cloister = Marrow Vault.
Enemies, NPCs and objects are still the pixel sprites.
