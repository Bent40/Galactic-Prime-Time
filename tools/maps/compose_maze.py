#!/usr/bin/env python3
"""
compose_maze.py — paint the maze from real assets, cell by cell, on the VTT hex lattice.

Reads the layout JSON written by incinedile_maze.py (walls, cans, caches, set pieces) and
an assets folder, and composites:
  floor.png   seamless floor texture (tiled under everything)
  wall.png    seamless stone-wall texture (clipped into every wall hex, with a drop shadow)
  can.png     trash-can sprite, transparent background (one per can position)
  cache.png   optional crate/skeleton sprite for the dead-end caches
  furnace.png, valves.png, pen.png, lair.png   optional set-piece sprites
Any missing asset falls back to a procedural placeholder, so the script always runs.
Because every asset is placed by the same centre() as client/src/table/hex.js, the
painted map lines up with TableMap.grid exactly — that is the point of compositing
instead of painting the whole map in one generation.

Usage: python3 compose_maze.py --layout incinedile-maze.json --assets DIR --out map.png [--gm]
"""
import argparse, json, math, os, random
from PIL import Image, ImageDraw, ImageFilter, ImageChops

SQ3 = math.sqrt(3)

def centre(c, r, s):
    w = SQ3 * s
    return (w * (c + 0.5 * (r & 1)) + w / 2, 1.5 * s * r + s)

def hex_pts(x, y, s):
    return [(x + s * math.cos(math.radians(60 * i - 30)), y + s * math.sin(math.radians(60 * i - 30))) for i in range(6)]

def noise_tex(size, base, var, seed, blur=1.5):
    rnd = random.Random(seed)
    img = Image.new('RGB', (size, size), base)
    px = img.load()
    for y in range(size):
        for x in range(size):
            v = rnd.randint(-var, var)
            px[x, y] = tuple(max(0, min(255, c + v)) for c in base)
    return img.filter(ImageFilter.GaussianBlur(blur))

def tile(tex, W, H):
    out = Image.new('RGB', (W, H))
    for y in range(0, H, tex.height):
        for x in range(0, W, tex.width):
            out.paste(tex, (x, y))
    return out

def load(assets, name):
    p = os.path.join(assets, name) if assets else ''
    return Image.open(p).convert('RGBA') if p and os.path.exists(p) else None

def placeholder_can(s):
    d = int(s * 1.3); im = Image.new('RGBA', (d, d), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
    g.ellipse([2, 2, d - 2, d - 2], fill=(70, 72, 78, 255), outline=(30, 30, 30, 255), width=2)
    g.ellipse([d * .25, d * .25, d * .75, d * .75], fill=(255, 120, 20, 255))
    g.ellipse([d * .38, d * .38, d * .62, d * .62], fill=(255, 220, 90, 255))
    return im

def sprite_at(base, sprite, x, y, scale):
    sp = sprite.copy(); w = int(scale); h = int(sp.height * scale / sp.width)
    sp = sp.resize((w, h), Image.LANCZOS)
    base.alpha_composite(sp, (int(x - w / 2), int(y - h / 2)))

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', required=True); ap.add_argument('--assets', default='')
    ap.add_argument('--out', required=True); ap.add_argument('--gm', action='store_true')
    a = ap.parse_args()
    L = json.load(open(a.layout)); g = L['grid']; s = g['size']
    W, H = L['image']['width'], L['image']['height']
    walls = {(c, r) for c, r in L['walls']}

    floor = load(a.assets, 'floor.png'); wall = load(a.assets, 'wall.png')
    floor = floor.convert('RGB') if floor else noise_tex(128, (78, 72, 64), 14, 1)
    wall = wall.convert('RGB') if wall else noise_tex(128, (52, 50, 48), 22, 2, 0.8)
    img = tile(floor, W, H).convert('RGBA')

    # wall mask, then a soft shadow cast down-right so walls read as raised stone
    mask = Image.new('L', (W, H), 0); md = ImageDraw.Draw(mask)
    for (c, r) in walls:
        x, y = centre(c, r, s); md.polygon(hex_pts(x, y, s + 0.6), fill=255)
    shadow = ImageChops.offset(mask, int(s * .25), int(s * .3)).filter(ImageFilter.GaussianBlur(s * .25))
    img = Image.composite(Image.new('RGBA', (W, H), (0, 0, 0, 255)), img,
                          shadow.point(lambda v: int(v * .65)))
    img = Image.composite(tile(wall, W, H).convert('RGBA'), img, mask)
    # bevel: lighten top edge of wall mass
    edge = ImageChops.subtract(mask, ImageChops.offset(mask, 0, int(s * .18)))
    img = Image.composite(Image.new('RGBA', (W, H), (150, 140, 125, 255)), img, edge.point(lambda v: int(v * .35)))

    can = load(a.assets, 'can.png') or placeholder_can(s)
    for c, r in L['trashCans']:
        x1, y1 = centre(c, r, s); x2, y2 = centre(c + 1, r + 1, s)
        sprite_at(img, can, (x1 + x2) / 2, (y1 + y2) / 2, s * 1.4)
    cache = load(a.assets, 'cache.png')
    if cache:
        for c, r in L['caches']:
            x1, y1 = centre(c, r, s); x2, y2 = centre(c + 1, r + 1, s)
            sprite_at(img, cache, (x1 + x2) / 2, (y1 + y2) / 2, s * 1.6)
    for key, fname, scale in (('incinerator', 'furnace.png', 3.2), ('valves', 'valves.png', 2.4),
                              ('pen', 'pen.png', 2.8), ('lair', 'lair.png', 6.0)):
        sp = load(a.assets, fname)
        if sp:
            c, r = L['setPieces'][key]['hex']; x1, y1 = centre(c, r, s); x2, y2 = centre(c + 1, r + 1, s)
            sprite_at(img, sp, (x1 + x2) / 2, (y1 + y2) / 2, s * scale)

    if a.gm:
        d = ImageDraw.Draw(img)
        for r in range(g['rows']):
            for c in range(g['cols']):
                x, y = centre(c, r, s); d.polygon(hex_pts(x, y, s), outline=(255, 255, 255, 40))
    img.convert('RGB').save(a.out, quality=92)
    print('wrote', a.out, W, 'x', H, '· assets:', sorted(os.listdir(a.assets)) if a.assets and os.path.isdir(a.assets) else 'placeholders')
