#!/usr/bin/env python3
"""
label_maze.py — print labels onto a finished maze image, at the set-piece hexes from the
layout JSON (same centre() as client/src/table/hex.js, so labels sit on the right hexes).

  --mode player : station names only (Entrance · The Lair · Valve Room · The Pen · Incinerator / Exit).
                  Names, never what a device does — the announcer does not say either.
  (both modes also mark the three fixed VENT pipes — public, so players can steer him)
  --mode gm     : station names + every burning can (CAN) + every dead-end cache (CACHE).

Usage: python3 label_maze.py --layout incinedile-maze.json --image art.png --out labelled.png --mode gm
"""
import argparse, json, math
from PIL import Image, ImageDraw, ImageFont

SQ3 = math.sqrt(3)
def centre(c, r, s):
    w = SQ3 * s
    return (w * (c + 0.5 * (r & 1)) + w / 2, 1.5 * s * r + s)
def mid(h, s):
    c, r = h; x1, y1 = centre(c, r, s); x2, y2 = centre(c + 1, r + 1, s)
    return (x1 + x2) / 2, (y1 + y2) / 2

NAMES = {'entrance': 'ENTRANCE', 'lair': 'THE LAIR', 'valves': 'VALVE ROOM',
         'pen': 'THE PEN', 'incinerator': 'INCINERATOR · EXIT'}

def tag(d, x, y, text, font, fill, below=True):
    tw = d.textlength(text, font=font); th = font.size
    ty = y + 26 if below else y - th - 30
    ty = max(4, min(ty, d.im.size[1] - th - 10))
    tx = max(4, min(x - tw / 2, d.im.size[0] - tw - 10))
    d.rounded_rectangle([tx - 6, ty - 3, tx + tw + 6, ty + th + 5], radius=5, fill=(10, 8, 6, 215), outline=fill + (255,), width=2)
    d.text((tx, ty), text, font=font, fill=fill + (255,))

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', required=True); ap.add_argument('--image', required=True)
    ap.add_argument('--out', required=True); ap.add_argument('--mode', choices=['player', 'gm'], default='player')
    a = ap.parse_args()
    L = json.load(open(a.layout)); s = L['grid']['size']
    img = Image.open(a.image).convert('RGBA'); ov = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
    small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
    for k, text in NAMES.items():
        x, y = mid(L['setPieces'][k]['hex'], s)
        tag(d, x, y, text, big, (240, 215, 160), below=(k != 'entrance'))
    for v in L.get('vents', []):   # vents are public: the players are meant to steer him to them
        x, y = mid(v['hex'], s); R = s * 0.7   # a grate: ring + bars, so the pipe itself is on the map
        d.ellipse([x - R, y - R, x + R, y + R], fill=(70, 74, 80, 255), outline=(200, 205, 215, 255), width=3)
        for k in (-0.4, 0, 0.4): d.line([x - R * 0.8, y + R * k, x + R * 0.8, y + R * k], fill=(25, 25, 28, 255), width=3)
        tag(d, x, y, f"VENT ({v['name']})", small, (215, 225, 240))
    if a.mode == 'gm':
        for i, h in enumerate(L['trashCans'], 1):
            x, y = mid(h, s); tag(d, x, y, f'CAN {i}', small, (255, 150, 60))
        for i, h in enumerate(L['caches'], 1):
            x, y = mid(h, s); tag(d, x, y, f'CACHE {i}', small, (190, 200, 210))
    Image.alpha_composite(img, ov).convert('RGB').save(a.out)
    print('wrote', a.out)
