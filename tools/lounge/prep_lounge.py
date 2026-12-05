#!/usr/bin/env python3
"""
prep_lounge.py — turn raw Anima generations into the Lounge asset set.

  island  -> island.png (as generated, the sky kept)
  each building -> <id>.png, white background keyed to alpha and cropped (key_white from
                   tools/maps/prep_assets.py), scaled to fit 512 px
  contact.png   -> every raw candidate on one sheet, so the picks can be changed

Usage: python prep_lounge.py --raw RAW_DIR --out ASSET_DIR [--pick pick.json]
pick.json maps an id to a raw file ({"forge": "forge_s2.png"}); default is seed 1.
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'maps'))
from prep_assets import key_white

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--pick'); ap.add_argument('--jobs', default=os.path.join(os.path.dirname(__file__), 'lounge_jobs.json'))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    pick = json.load(open(a.pick)) if a.pick else {}
    jobs = json.load(open(a.jobs, encoding='utf-8'))
    used = {}
    for j in jobs:
        f = pick.get(j['name'], f"{j['name']}_s{j['seeds'][0]}.png"); used[j['name']] = f
        im = Image.open(os.path.join(a.raw, f))
        if j['name'] == 'island':
            im.convert('RGB').save(os.path.join(a.out, 'island.png'))
        else:
            sp = key_white(im); sp.thumbnail((512, 512)); sp.save(os.path.join(a.out, j['name'] + '.png'))
        print('wrote', j['name'])
    json.dump(used, open(os.path.join(a.out, 'pick.json'), 'w'), indent=1)
    raws = sorted(f for f in os.listdir(a.raw) if f.endswith('.png'))
    cols, cell = 8, 192
    sheet = Image.new('RGB', (cols * cell, ((len(raws) + cols - 1) // cols) * (cell + 18)), 'white')
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(raws):
        im = Image.open(os.path.join(a.raw, f)).convert('RGB'); im.thumbnail((cell, cell))
        x, y = (i % cols) * cell, (i // cols) * (cell + 18)
        sheet.paste(im, (x, y)); d.text((x + 4, y + cell + 2), f, fill='black')
    sheet.save(os.path.join(a.out, 'contact.png'))
