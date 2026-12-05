#!/usr/bin/env python3
"""
prep_assets.py — turn raw Anima generations into the asset set compose_maze.py reads.

  textures -> seamless (cross-faded wrap) and tinted:  floor.png, wall.png
  sprites  -> white background keyed out to alpha, cropped to content:
              can.png, cache.png, furnace.png, valves.png, pen.png, lair.png
  token    -> round VTT token, transparent outside the ring: token-<name>.png

Usage: python prep_assets.py --raw RAW_DIR --out ASSET_DIR --pick pick.json
pick.json maps an output name to a raw file, e.g. {"floor": "floor_s24.png", "token-a": "token_s25.png"}
"""
import argparse, json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import cv2

def seamless(img, frac=0.25):
    """Wrap-blend the borders so the texture tiles without seams."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    sh = np.roll(np.roll(a, h // 2, 0), w // 2, 1)          # seams now run through the centre
    # weight: 1 near the original centre (which is the shifted image's edges), 0 along the new centre lines
    yy = np.abs(np.arange(h) - h / 2) / (h / 2)
    xx = np.abs(np.arange(w) - w / 2) / (w / 2)
    m = np.minimum(np.clip(yy[:, None] / frac, 0, 1), np.clip(xx[None, :] / frac, 0, 1))
    # inside the cross use the un-shifted copy (no seam there), outside use the shifted copy
    out = sh * m[..., None] + a * (1 - m[..., None])
    return Image.fromarray(out.clip(0, 255).astype(np.uint8))

def tint(img, brightness=1.0, contrast=1.0, warm=(1.0, 1.0, 1.0), sat=1.0):
    img = ImageEnhance.Brightness(img).enhance(brightness)
    img = ImageEnhance.Contrast(img).enhance(contrast)
    img = ImageEnhance.Color(img).enhance(sat)
    a = np.asarray(img).astype(np.float32) * np.array(warm)[None, None, :]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))

def key_white(img, tol=28, global_key=False):
    """Remove the plain white background. Flood fill from the border by default (keeps white
    highlights inside the object); global_key also clears enclosed white (cage mesh gaps)."""
    a = np.asarray(img.convert('RGB'))
    near = (np.abs(a.astype(int) - 255).max(axis=2) <= tol).astype(np.uint8)
    if global_key:
        bg = near
    else:
        n, lab = cv2.connectedComponents(near)
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        bg = np.isin(lab, list(edge)).astype(np.uint8)
    alpha = (1 - bg) * 255
    alpha = cv2.erode(alpha.astype(np.uint8), np.ones((3, 3), np.uint8))
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)
    rgba = np.dstack([a, alpha])
    im = Image.fromarray(rgba, 'RGBA')
    return im.crop(im.getbbox())

def token(img, size=512, ring=(150, 40, 20), zoom=1.0):
    img = img.convert('RGB')
    w, h = img.size; s = int(min(w, h) / zoom)
    if s > min(w, h):   # zoomed out: pad with the background colour from the corner, not black
        pad = Image.new('RGB', (max(w, s), max(h, s)), img.getpixel((4, 4)))
        pad.paste(img, ((pad.width - w) // 2, (pad.height - h) // 2)); img = pad; w, h = img.size
    img = img.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2)).resize((size, size), Image.LANCZOS)
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse([8, 8, size * 4 - 8, size * 4 - 8], fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0)); out.paste(img, (0, 0), mask)
    ringl = Image.new('RGBA', (size * 4, size * 4), (0, 0, 0, 0))
    ImageDraw.Draw(ringl).ellipse([8, 8, size * 4 - 8, size * 4 - 8], outline=ring + (255,), width=int(size * 4 * 0.03))
    out.alpha_composite(ringl.resize((size, size), Image.LANCZOS))
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', required=True); ap.add_argument('--out', required=True); ap.add_argument('--pick', required=True)
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    pick = json.load(open(a.pick))
    R = lambda k: Image.open(os.path.join(a.raw, pick[k]))
    if 'floor' in pick:   # ash-dark concrete, at the scale of a few hexes per slab
        f = tint(R('floor').convert('RGB'), brightness=0.55, contrast=1.1, warm=(1.04, 0.98, 0.9), sat=0.6)
        seamless(f).resize((512, 512), Image.LANCZOS).save(os.path.join(a.out, 'floor.png'))
    if 'wall' in pick:    # rubble tops, stones about a third of a hex across
        wl = tint(R('wall').convert('RGB'), brightness=0.8, contrast=1.15, warm=(1.0, 0.97, 0.95), sat=0.5)
        seamless(wl).resize((320, 320), Image.LANCZOS).save(os.path.join(a.out, 'wall.png'))
    for k in ('can', 'cache', 'furnace', 'valves', 'pen', 'lair'):
        if k in pick:
            sp = key_white(R(k), tol=(48 if k == 'lair' else 28), global_key=(k in ('pen', 'lair')))
            sp.thumbnail((512, 512), Image.LANCZOS); sp.save(os.path.join(a.out, k + '.png'), optimize=True)
    for k in pick:
        if k.startswith('token'):
            token(R(k), zoom=pick.get(k + '-zoom', 1.0)).save(os.path.join(a.out, k + '.png')) if isinstance(pick[k], str) else None
    print('assets:', sorted(os.listdir(a.out)))
