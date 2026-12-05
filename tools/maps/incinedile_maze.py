#!/usr/bin/env python3
"""
incinedile_maze.py — the Incinedile maze, laid out on the VTT's own hex lattice.

Pointy-top hexes, odd rows shoved right ("odd-r"), exactly client/src/table/hex.js:
    centre(c, r) = (offX + w*(c + 0.5*(r&1)) + w/2,  offY + 1.5*s*r + s),  w = sqrt(3)*s
so the rendered image lines up with TableMap.grid {size, offsetX:0, offsetY:0, cols, rows}
with no hand alignment.

The maze is a seeded perfect maze on a coarse lattice (each macro cell = a 2x2 block of
floor hexes inside 1-hex walls), then loops are punched in so a chase always has a second
way round. Fixed set pieces are stamped on top: the entrance, the Lair (his start, under
the cage), three device stations and the exit.

Outputs (to --out):
  incinedile-maze-gm.png      walls + floor + labels + device/can/cache markers
  incinedile-maze-player.png  walls + floor only (what goes on the VTT)
  incinedile-maze.json        grid params, cell lists, set-piece coordinates

Usage: python3 incinedile_maze.py --out DIR [--seed 40] [--size 28]
Re-running with the same seed reproduces the same maze.
"""
import argparse, json, math, random, os
from PIL import Image, ImageDraw, ImageFont

WM, HM = 13, 11            # macro cells
K = 3                      # hexes per macro step (2 floor + 1 wall)
COLS, ROWS = WM * K + 1, HM * K + 1
SQ3 = math.sqrt(3)

def centre(c, r, s):
    w = SQ3 * s
    return (w * (c + 0.5 * (r & 1)) + w / 2, 1.5 * s * r + s)

def hex_pts(x, y, s):
    return [(x + s * math.cos(math.radians(60 * i - 30)), y + s * math.sin(math.radians(60 * i - 30))) for i in range(6)]

def build(seed):
    rnd = random.Random(seed)
    wall = [[True] * COLS for _ in range(ROWS)]
    def cell_hexes(i, j):
        return [(K * i + 1 + dc, K * j + 1 + dr) for dr in (0, 1) for dc in (0, 1)]
    def open_cell(i, j):
        for c, r in cell_hexes(i, j): wall[r][c] = False
    def open_between(a, b):
        (i1, j1), (i2, j2) = a, b
        if j1 == j2:                       # horizontal neighbours: knock the wall column
            c = K * max(i1, i2)
            for r in (K * j1 + 1, K * j1 + 2): wall[r][c] = False
        else:                              # vertical neighbours: knock the wall row
            r = K * max(j1, j2)
            for c in (K * i1 + 1, K * i1 + 2): wall[r][c] = False

    # The Lair: a 3x3 macro chamber in the middle, fully open (his start, under the cage).
    LAIR = {(i, j) for i in range(5, 8) for j in range(4, 7)}

    seen, stack = set(), [(6, 10)]
    seen.add((6, 10)); open_cell(6, 10)
    while stack:
        i, j = stack[-1]
        nb = [(i + di, j + dj) for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1))
              if 0 <= i + di < WM and 0 <= j + dj < HM and (i + di, j + dj) not in seen]
        if not nb: stack.pop(); continue
        n = rnd.choice(nb); seen.add(n); open_cell(*n); open_between((i, j), n); stack.append(n)

    # Lair interior: open every wall inside the 3x3 block, plus one door per side.
    for (i, j) in LAIR:
        for (a, b) in ((i + 1, j), (i, j + 1)):
            if (a, b) in LAIR: open_between((i, j), (a, b))
    for r in range(K * 4, K * 7 + 1):
        for c in range(K * 5, K * 8 + 1):
            if K * 4 < r < K * 7 and K * 5 < c < K * 8: wall[r][c] = False
    for door in (((6, 3), (6, 4)), ((6, 6), (6, 7)), ((4, 5), (5, 5)), ((7, 5), (8, 5))):
        open_between(*door)

    # Loops: punch extra openings so there is always a second way round (seeded).
    cand = []
    for j in range(HM):
        for i in range(WM):
            if i + 1 < WM: cand.append(((i, j), (i + 1, j)))
            if j + 1 < HM: cand.append(((i, j), (i, j + 1)))
    rnd.shuffle(cand)
    for a, b in cand[: int(len(cand) * 0.05)]:
        open_between(a, b)

    # Entrance (bottom, centre) and exit (top, centre).
    for c in (K * 6 + 1, K * 6 + 2): wall[ROWS - 1][c] = False; wall[0][c] = False
    return wall, LAIR

def macro_centre_hex(i, j):
    return (K * i + 1, K * j + 1)

# Set pieces, in macro-cell coordinates. Chosen by hand after looking at seed 40.
SET = {
    'entrance':    {'cell': (6, 10), 'label': 'ENTRANCE'},
    'lair':        {'cell': (6, 5),  'label': 'THE LAIR (cage above)'},
    'valves':      {'cell': (1, 8),  'label': '1 · VALVE ROOM'},
    'pen':         {'cell': (11, 3), 'label': '2 · THE PEN + HOOK'},
    'incinerator': {'cell': (6, 0),  'label': '3 · INCINERATOR → EXIT'},
}
CANS = [(3, 9), (9, 9), (2, 5), (10, 6), (4, 2), (8, 1), (12, 9), (0, 2)]   # burning trash cans
CACHES = [(0, 10), (12, 10), (0, 0), (12, 0), (3, 4), (9, 7)]              # dead-end caches (Gravemoss reads them)
# Fixed vent pipes (ruled 2026-12-05): when his pressure fills he runs to the NEAREST pipe and
# blows there, so the party can read where the maze will break and steer him. Shown to players.
VENTS = [('west', (3, 7)), ('east', (9, 3)), ('south', (6, 8))]

def render(wall, s, gm, path):
    w = SQ3 * s
    W = int(w * (COLS + 0.5) + 2); H = int(1.5 * s * (ROWS - 1) + 2 * s + 2)
    img = Image.new('RGB', (W, H), (24, 20, 18))
    d = ImageDraw.Draw(img)
    floor, floor2, wallc, edge = (58, 52, 46), (64, 57, 50), (16, 13, 12), (92, 70, 48)
    for r in range(ROWS):
        for c in range(COLS):
            x, y = centre(c, r, s)
            if wall[r][c]:
                d.polygon(hex_pts(x, y, s), fill=wallc)
            else:
                d.polygon(hex_pts(x, y, s), fill=floor if (c + r) % 2 else floor2, outline=(44, 39, 34))
    # scorched rim on walls touching floor, so corridors read at a glance
    for r in range(ROWS):
        for c in range(COLS):
            if not wall[r][c]: continue
            x, y = centre(c, r, s)
            d.polygon(hex_pts(x, y, s * 0.82), fill=(30, 24, 20), outline=edge)
    if gm:
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', max(12, int(s * 0.55)))
        def mark(cell, colour, text=None, rad=0.9):
            c, r = macro_centre_hex(*cell)
            x1, y1 = centre(c, r, s); x2, y2 = centre(c + 1, r + 1, s)
            x, y = (x1 + x2) / 2, (y1 + y2) / 2
            d.ellipse([x - s * rad, y - s * rad, x + s * rad, y + s * rad], fill=colour, outline=(0, 0, 0))
            if text:
                tw = d.textlength(text, font=f)
                d.rectangle([x - tw / 2 - 4, y + s * 1.1, x + tw / 2 + 4, y + s * 1.1 + s * 0.75], fill=(0, 0, 0))
                d.text((x - tw / 2, y + s * 1.1), text, font=f, fill=(240, 220, 180))
        for cell in CANS:   mark(cell, (230, 110, 30), None, 0.5)
        for cell in CACHES: mark(cell, (40, 40, 40), None, 0.5); 
        for _, cell in VENTS: mark(cell, (200, 200, 210), None, 0.6)
        for k, v in SET.items():
            col = {'entrance': (90, 170, 90), 'lair': (200, 50, 40), 'incinerator': (255, 140, 0)}.get(k, (80, 150, 220))
            mark(v['cell'], col, v['label'], 1.1 if k == 'lair' else 0.8)
        lg = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', max(11, int(s * 0.45)))
        d.rectangle([6, 6, 360, 6 + s * 3.2], fill=(0, 0, 0))
        d.text((12, 10), 'orange dot = burning trash can (feeds him)', font=lg, fill=(230, 150, 80))
        d.text((12, 10 + s * 0.8), 'dark dot = dead-end cache (old contestant gear)', font=lg, fill=(200, 200, 200))
        d.text((12, 10 + s * 1.6), 'pale dot = vent pipe (he blows at the nearest)', font=lg, fill=(220, 220, 230))
        d.text((12, 10 + s * 2.4), 'GM MAP — draft layout, seed %s' % ARGS.seed, font=lg, fill=(160, 160, 160))
    img.save(path)
    return W, H

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True); ap.add_argument('--seed', type=int, default=40)
    ap.add_argument('--size', type=int, default=28)
    ARGS = ap.parse_args()
    os.makedirs(ARGS.out, exist_ok=True)
    wall, lair = build(ARGS.seed)
    W, H = render(wall, ARGS.size, True, os.path.join(ARGS.out, 'incinedile-maze-gm.png'))
    render(wall, ARGS.size, False, os.path.join(ARGS.out, 'incinedile-maze-player.png'))
    floor = sum(1 for r in range(ROWS) for c in range(COLS) if not wall[r][c])
    json.dump({
        'grid': {'type': 'hex', 'size': ARGS.size, 'offsetX': 0, 'offsetY': 0, 'cols': COLS, 'rows': ROWS},
        'image': {'width': W, 'height': H}, 'seed': ARGS.seed, 'floorHexes': floor,
        'setPieces': {k: {'label': v['label'], 'hex': macro_centre_hex(*v['cell'])} for k, v in SET.items()},
        'trashCans': [macro_centre_hex(*c) for c in CANS], 'caches': [macro_centre_hex(*c) for c in CACHES],
        'vents': [{'name': n, 'hex': macro_centre_hex(*c)} for n, c in VENTS],
        'walls': [[c, r] for r in range(ROWS) for c in range(COLS) if wall[r][c]],
    }, open(os.path.join(ARGS.out, 'incinedile-maze.json'), 'w'))
    print('grid %dx%d hexes · image %dx%d px · floor hexes %d' % (COLS, ROWS, W, H, floor))
