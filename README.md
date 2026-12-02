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
