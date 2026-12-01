#!/usr/bin/env python3
"""
GPT transcription helper — local Whisper on the GM's own computer (2026-12-01).

Run this before a session. It asks the app for waiting speech clips, turns each
into text with faster-whisper on THIS machine, sends the text back, and the app
deletes the audio. It only makes outgoing requests: no ports are opened here.

    python helper.py --server https://YOUR-APP.onrender.com --key YOUR_WORKER_KEY

The key is the TRANSCRIBE_WORKER_KEY value set in the Render dashboard. Both can
also come from the environment (GPT_SERVER, GPT_WORKER_KEY) so they are not typed
every time. See README.md for setup. Ctrl-C stops it; anything it had claimed goes
back in the queue after five minutes, so nothing is lost.
"""
import argparse
import base64
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.request

EXT = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/wav": ".wav", "audio/mpeg": ".mp3"}


def api(server, key, method, path, body=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(server.rstrip("/") + "/api/transcription" + path, data=data, method=method,
                                 headers={"content-type": "application/json", "x-worker-key": key,
                                          "user-agent": "gpt-transcribe-helper/1"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {"error": e.reason}


def add_cuda_dlls():
    """On Windows, the pip-installed NVIDIA libraries (requirements-gpu.txt) are not on
    the DLL search path; point Python at them so CTranslate2 can find cuBLAS/cuDNN."""
    if sys.platform != "win32":
        return
    for mod in ("nvidia.cublas", "nvidia.cudnn"):
        try:
            pkg = __import__(mod, fromlist=["_"])
            for root in list(getattr(pkg, "__path__", [])):
                d = os.path.join(root, "bin")
                if os.path.isdir(d):
                    os.add_dll_directory(d)
                    os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
        except Exception:
            pass


def load_model(name, device, compute):
    """Load and WARM UP: CUDA library problems only show on the first transcribe,
    so try one second of silence now and fall back to CPU if the GPU path fails."""
    from faster_whisper import WhisperModel
    try:
        import numpy as np
        m = WhisperModel(name, device=device, compute_type=compute)
        list(m.transcribe(np.zeros(16000, dtype=np.float32))[0])
        return m, device
    except Exception as e:
        if device == "cpu":
            raise
        print(f"  GPU failed ({type(e).__name__}: {str(e)[:160]}). Falling back to CPU, which is slower.")
        return WhisperModel(name, device="cpu", compute_type="int8"), "cpu"


def pick_device(choice):
    if choice != "auto":
        return choice, ("float16" if choice == "cuda" else "int8")
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            return "cuda", "float16"
    except Exception:
        pass
    return "cpu", "int8"


def transcribe(model, clip, language):
    raw = base64.b64decode(clip["audio"])
    fd, path = tempfile.mkstemp(suffix=EXT.get(clip.get("mime"), ".webm"))
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(raw)
        segments, _info = model.transcribe(
            path,
            language=language or None,
            initial_prompt=clip.get("prompt") or None,
            vad_filter=True,               # skip silence inside the clip; cuts hallucinated filler
            condition_on_previous_text=False,
            beam_size=5,
        )
        return " ".join(s.text.strip() for s in segments).strip()
    finally:
        try:
            os.remove(path)
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser(description="Local Whisper helper for Galactic Prime Time session transcription")
    ap.add_argument("--server", default=os.environ.get("GPT_SERVER", ""), help="the app's address, e.g. https://galactic-prime-time.onrender.com")
    ap.add_argument("--key", default=os.environ.get("GPT_WORKER_KEY", ""), help="TRANSCRIBE_WORKER_KEY from Render")
    ap.add_argument("--model", default=os.environ.get("GPT_WHISPER_MODEL", "large-v3-turbo"),
                    help="large-v3-turbo (GPU, best) · small or base (CPU only) · tiny (testing)")
    ap.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    ap.add_argument("--language", default=os.environ.get("GPT_LANGUAGE", ""), help="e.g. en; blank = detect per clip")
    ap.add_argument("--batch", type=int, default=2, help="clips to claim at once")
    ap.add_argument("--once", action="store_true", help="drain the queue once and exit (for testing)")
    a = ap.parse_args()
    if not a.server or not a.key:
        sys.exit("Need --server and --key (or GPT_SERVER and GPT_WORKER_KEY). See README.md.")

    status, body = api(a.server, a.key, "GET", "/worker/ping")
    if status != 200:
        sys.exit(f"The app refused the helper ({status}): {body.get('error', body)}")
    print(f"Connected. {body.get('queued', 0)} clip(s) waiting.")

    add_cuda_dlls()
    device, compute = pick_device(a.device)
    print(f"Loading Whisper '{a.model}' on {device} ({compute}). The first run downloads the model.")
    model, device = load_model(a.model, device, compute)
    print(f"Ready on {device}. Leave this window open during the session; Ctrl-C to stop.")

    idle = 0
    while True:
        try:
            status, body = api(a.server, a.key, "POST", "/worker/claim", {"max": a.batch})
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            print(f"  app unreachable ({e}); retrying in 10 s")
            time.sleep(10)
            continue
        clips = body.get("clips", []) if status == 200 else []
        if status != 200:
            print(f"  claim failed ({status}): {body.get('error', body)}")
        if not clips:
            if a.once:
                break
            idle = min(idle + 1, 5)
            time.sleep(1 + idle)       # 2 s → 6 s backoff while the table is quiet
            continue
        idle = 0
        for clip in clips:
            t0 = time.time()
            try:
                text = transcribe(model, clip, a.language)
                result = {"text": text}
            except Exception as e:     # a bad clip must not stop the night
                text, result = None, {"error": f"{type(e).__name__}: {e}"[:300]}
            s, b = api(a.server, a.key, "POST", f"/worker/clips/{clip['id']}", result)
            took = time.time() - t0
            if text is None:
                print(f"  ✗ {clip.get('speaker', '?')}: {result['error']} → {b.get('status', s)}")
            else:
                print(f"  {clip.get('speaker', '?')} ({took:.1f}s): {text[:90]}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped. Anything unfinished goes back in the queue in five minutes.")
