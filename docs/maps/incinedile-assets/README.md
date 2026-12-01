# Incinedile maze — art assets

Generated 2026-12-01 on the owner's PC with ComfyUI + **Anima base 1.0**
(`anima-base-v1.0` UNet, `qwen_3_06b_base` text encoder, `qwen_image_vae`;
KSampler er_sde / simple, 30 steps, cfg 4, 1024×1024). Raw generations and the prompts
(`jobs*.json`) stay on the PC in `Desktop/incinedile-art/`; `pick.json` here records which
raw seed became which asset.

| File | What | Raw |
|---|---|---|
| `floor.png` | ash-dark concrete, seamless (512) | floor_s24 |
| `wall.png` | soot rubble-stone wall tops, seamless (320) | walltop_s34 |
| `can.png` | burning trash can, top-down | can_s43 |
| `cache.png` | dead-end cache: crate, gear, bones | cache_s57 |
| `furnace.png` | the Incinerator | furnace_s52 |
| `valves.png` | Valve Room gas shutoff | valves_s53 |
| `pen.png` | the Pen: cage, drop gate, hook on chain | pen_s55 |
| `lair.png` | the Lair nest | lair_s60 |
| `token-incinedile-a/b/c.png` | round 512 VTT tokens, three variations | token_s25 / s11 / s14 |

Rebuild:

```
python tools/maps/prep_assets.py --raw <Desktop/incinedile-art/raw> --out docs/maps/incinedile-assets --pick docs/maps/incinedile-assets/pick.json
python tools/maps/compose_maze.py --layout docs/maps/incinedile-maze.json --assets docs/maps/incinedile-assets --out docs/maps/incinedile-maze-art.png
python tools/maps/compose_maze.py --layout docs/maps/incinedile-maze.json --assets docs/maps/incinedile-assets --out docs/maps/incinedile-maze-art-gm.png --gm
```

`tools/maps/anima_gen.py --jobs jobs.json --out raw/` re-queues generations against a local
ComfyUI on :8188. Every wall, can and device is placed on its hex by `compose_maze.py`, so the
map lines up with the VTT grid (hex size 28, 40×34, 1966×1444) without adjustment.
