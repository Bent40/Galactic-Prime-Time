# Transcription helper (local Whisper)

This turns the players' speech into text **on your own computer**, for free. The app
stores each speech clip only until this helper has transcribed it, then deletes the
audio. The helper only makes outgoing requests, so it opens nothing on your network.

## One-time setup

1. **Pick a key.** Any long random string, e.g. from `python -c "import secrets;print(secrets.token_hex(24))"`.
   In the Render dashboard → the service → Environment, add `TRANSCRIBE_WORKER_KEY` with that value.
   Render restarts the service.
2. **Install Python 3.10–3.13** if you don't have it.
3. In this folder:

   ```
   python -m venv .venv
   .venv\Scripts\activate          (Windows)      source .venv/bin/activate   (Mac/Linux)
   pip install -r requirements-gpu.txt   # NVIDIA GPU
   pip install -r requirements.txt       # no NVIDIA GPU
   ```

   No ffmpeg is needed; audio decoding comes with the packages.

## Every session

```
python helper.py --server https://YOUR-APP.onrender.com --key YOUR_KEY
```

Or set `GPT_SERVER` and `GPT_WORKER_KEY` once and just run `python helper.py`.
It prints each line as it transcribes it. Leave the window open; Ctrl-C stops it.
If it stops mid-session, clips wait in the app and are picked up when you start it
again (a claimed clip goes back in the queue after five minutes; three failures and
it is dropped).

The first run downloads the model, about 1.6 GB for `large-v3-turbo`.

| Your machine | Use | Notes |
|---|---|---|
| NVIDIA GPU | `--model large-v3-turbo` (default) | Same model the paid services run; keeps up with a whole table easily |
| CPU only | `--model small` | Usable; more misheard names, and it can fall a minute or two behind |
| Just testing | `--model tiny` | Fast, poor accuracy |

If the GPU libraries are missing or broken, the helper says so and falls back to CPU.
`--language en` skips per-clip language detection (slightly faster, and stops a
mumble being read as another language).

## Names

When the GM starts recording, the **vocabulary** box (character names, places,
skills) is passed to Whisper as a hint. That is what keeps "Vermilia" from coming
back as "for Melia".

## What was verified, honestly

- The helper's whole loop (connect, claim, decode, post text, audio deleted) was run
  against the real server routes, with a stand-in for the Whisper model.
- faster-whisper 1.2.1 was checked to accept every option the helper passes, to know
  the `large-v3-turbo` name, and to decode the browser's Opus clips with PyAV 16.1.0.
  **PyAV 19 breaks it**, which is why `requirements.txt` caps the version.
- **Not verified:** real Whisper output (the test container could not download model
  weights), and the Windows GPU library path. Your first run is that test.
