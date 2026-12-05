#!/usr/bin/env python3
"""
anima_gen.py — queue Anima text-to-image jobs on a local ComfyUI and save the results.

Workflow = ComfyUI's "Text to Image (Anima)" blueprint: UNETLoader anima-base-v1.0,
CLIPLoader qwen_3_06b_base (type stable_diffusion), VAELoader qwen_image_vae,
KSampler er_sde / simple, 30 steps, cfg 4.

Usage: python anima_gen.py --jobs jobs.json --out DIR [--host http://127.0.0.1:8188]
jobs.json: [{"name": "wall", "prompt": "...", "w": 1024, "h": 1024, "seeds": [1,2]}]
"""
import argparse, json, os, time, urllib.request, urllib.parse

NEG = ('worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, sepia, '
       'text, watermark, signature, logo, frame, border')

def graph(prompt, w, h, seed, steps=30, cfg=4.0, neg=NEG):
    return {
        '1': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'anima-base-v1.0.safetensors', 'weight_dtype': 'default'}},
        '2': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'qwen_3_06b_base.safetensors', 'type': 'stable_diffusion', 'device': 'default'}},
        '3': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'qwen_image_vae.safetensors'}},
        '4': {'class_type': 'CLIPTextEncode', 'inputs': {'text': prompt, 'clip': ['2', 0]}},
        '5': {'class_type': 'CLIPTextEncode', 'inputs': {'text': neg, 'clip': ['2', 0]}},
        '6': {'class_type': 'EmptyLatentImage', 'inputs': {'width': w, 'height': h, 'batch_size': 1}},
        '7': {'class_type': 'KSampler', 'inputs': {'model': ['1', 0], 'positive': ['4', 0], 'negative': ['5', 0],
              'latent_image': ['6', 0], 'seed': seed, 'steps': steps, 'cfg': cfg,
              'sampler_name': 'er_sde', 'scheduler': 'simple', 'denoise': 1.0}},
        '8': {'class_type': 'VAEDecode', 'inputs': {'samples': ['7', 0], 'vae': ['3', 0]}},
        '9': {'class_type': 'SaveImage', 'inputs': {'images': ['8', 0], 'filename_prefix': 'incinedile'}},
    }

def post(host, path, data):
    req = urllib.request.Request(host + path, data=json.dumps(data).encode(), headers={'Content-Type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read())

def get(host, path):
    return urllib.request.urlopen(host + path).read()

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--jobs', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--host', default='http://127.0.0.1:8188')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    jobs = json.load(open(a.jobs, encoding='utf-8'))
    pending = []
    for j in jobs:
        for sd in j.get('seeds', [1]):
            pid = post(a.host, '/prompt', {'prompt': graph(j['prompt'], j.get('w', 1024), j.get('h', 1024), sd,
                                                           j.get('steps', 30), j.get('cfg', 4.0),
                                                           NEG + (', ' + j['neg'] if j.get('neg') else ''))})['prompt_id']
            pending.append((pid, f"{j['name']}_s{sd}.png"))
    print('queued', len(pending))
    while pending:
        time.sleep(2)
        for pid, fname in list(pending):
            hist = json.loads(get(a.host, f'/history/{pid}'))
            if pid not in hist:
                continue
            for node in hist[pid]['outputs'].values():
                for im in node.get('images', []):
                    q = urllib.parse.urlencode({'filename': im['filename'], 'subfolder': im['subfolder'], 'type': im['type']})
                    open(os.path.join(a.out, fname), 'wb').write(get(a.host, '/view?' + q))
            print('saved', fname, flush=True)
            pending.remove((pid, fname))
