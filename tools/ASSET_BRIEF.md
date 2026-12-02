# Asset brief (shared by every art-generation agent)

Game: "The Sleeping Reach", a 2D side-view pixel-art metroidvania (Hollow Knight-like mood) rendered at 480x270 with 16 px tiles.
The hero (Seeker, Dream palette) is a small hooded figure, 17x24 px, white-and-gold cloak, blue-silver eyes, thin dark outline, rainbow holographic slashes.
Everything you make must sit next to that sprite: same pixel density (1 art pixel = 1 screen pixel, never upscaled), dark 1px outline, 3-4 shade ramps per material, readable silhouettes.

House style words to put in every prompt: "dark fantasy pixel art, hollow knight inspired insect-kingdom world, muted desaturated palette with one glowing accent colour, dark outline, clean readable silhouette, 16-bit, side view".
Never ask for text, UI, frames, borders, or ground under a sprite.

## Tools
PixelLab MCP tools are deferred: load them first with ToolSearch, e.g.
`select:mcp__pixellab__create_image_pixen,mcp__pixellab__animate_image_pixminimax,mcp__pixellab__create_image_pro_flash,mcp__pixellab__create_sidescroller_tileset,mcp__pixellab__get_sidescroller_tileset,mcp__pixellab__get_image,mcp__pixellab__wait_for_jobs,mcp__pixellab__get_balance`
- Sprites/props/layers: `create_image_pixen` (1 generation). Sides are multiples of 4; transparent (`no_background=true`) only up to 65,536 px area.
- Bosses' base sprite only: `create_image_pro_flash` (6 generations at 128 px).
- Animations: `animate_image_pixminimax` with `first_frame_url="https://api.pixellab.ai/mcp/images/<base job id>/download"`, `frame_count=8`, `view="side"`, `direction="west"`, plus `subject_description` and `initial_pose` (1 generation each). Describe motion only.
- Tilesets: `create_sidescroller_tileset` (standard mode, tile_size 16, transition_size 0.25, detail "highly detailed", shading "detailed shading"), 1 generation.
- Jobs are async: fire several, then `wait_for_jobs`, then fetch. Do not poll in a tight loop.
- Results are saved into the repo ONLY through `python3 /home/user/testmetroid1/tools/pl_asset.py` (run with `--help`, and read the docstring at the top of the file). It downloads by job id, cleans alpha, trims, packs and writes metadata:
  - `enemy <slug> --base JOB --anim move=JOB:10 --anim attack=JOB:12:once --anim death=JOB:12:once [--facing left]`
  - `tileset <tileset_id> <biome>` (must print "complete"; if masks are MISSING, regenerate with another seed)
  - `layer <job> <biome> bg_far|bg_mid|bg_near|fg`
  - `prop <job> <biome> <name> --kind floor|ceil|wall|light|bg [--glow]`
  - `object <job> <name> [--frames ANIMJOB]`
  - `sheet <png or dir ...> --out <scratch>/preview.png --scale 4` then look at the preview with the Read tool.
- Scratch/preview files go under /tmp/claude-0/-home-user-testmetroid1/7c733b69-9c21-55e1-8f12-a2d7f68e3088/scratchpad/<your-name>/ , never in the repo.

## Quality bar
Look at every result (contact sheet via Read). Reject and regenerate ONCE (new seed, sharper prompt) anything that: is not side view, faces the wrong way (creatures must face LEFT/west), has a background or ground baked in, is cropped by the canvas, is blurry/painterly rather than pixel art, or does not read at a glance. Animation frames must keep the same creature (no morphing) — if a clip is broken retry once, otherwise leave that clip out.
Sizes matter. The canvas you request is roughly the sprite's on-screen size, so follow the size given for each asset.

## Rules
- Stay inside your generation budget; check `get_balance` at start and end and report both numbers.
- Do not edit game source code, do not git commit. Only write under game/assets/ (through the tool) and your scratch folder.
- Final report (short): for each asset — slug/name, job ids, what worked, what you rejected and why, anything still weak; plus generations used.
