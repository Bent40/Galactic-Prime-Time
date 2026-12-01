/**
 * micGate.js — the browser-side speech gate for session transcription (2026-12-01).
 * Pure: no DOM, no React. useMicRecorder feeds it one mic level every TICK_MS and it
 * says when to cut a clip and whether that clip had speech worth sending.
 *
 * Why it exists: a 4-hour session is mostly silence per mic. Cutting at a pause after
 * speech gives the local Whisper whole utterances, and discarding clips with no speech
 * keeps the queue (and the helper) to what was actually said.
 */
export const TICK_MS = 100;
export const MAX_CLIP_MS = 28_000;     // the server accepts up to 120 s; short clips keep the transcript near-live
export const MIN_CLIP_MS = 3_000;      // don't cut a sentence at its first breath
export const PAUSE_MS = 1_200;         // this much quiet after speech ends a clip
export const MIN_SPEECH_MS = 500;      // less than this in a clip = a cough, a chair, nothing to send
export const IDLE_RESET_MS = 10_000;   // a silent clip this long is thrown away and restarted
export const MIN_THRESHOLD = 0.015;    // RMS floor below which nothing counts as speech

// Opus in WebM (Chrome, Firefox, Edge) or MP4 (Safari); the helper decodes all of them.
export const MIME_PREFS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
export function pickMime(isSupported) {
  for (const m of MIME_PREFS) { try { if (isSupported(m)) return m; } catch { /* keep looking */ } }
  return '';
}

/** Root-mean-square of a time-domain buffer of floats in −1..1. */
export function rms(buf) {
  if (!buf || !buf.length) return 0;
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/**
 * A gate. tick(level) → null (keep recording) or { keep } (cut now; keep = send it).
 * The noise floor is the QUIETEST level of the last few seconds. Speech always has
 * gaps between words, so the floor stays low while people talk; a fan or a noisy room
 * never goes quiet, so it raises the floor instead of reading as endless speech.
 */
export const FLOOR_WINDOW_MS = 6_000;
export function createGate(o = {}) {
  const cfg = { maxMs: MAX_CLIP_MS, minMs: MIN_CLIP_MS, pauseMs: PAUSE_MS, minSpeechMs: MIN_SPEECH_MS, idleMs: IDLE_RESET_MS, tick: TICK_MS, ...o };
  const size = Math.max(1, Math.round(FLOOR_WINDOW_MS / cfg.tick));
  const win = new Array(size).fill(0);   // start from silence: the first word is speech, not the floor
  let floor = 0, clipMs = 0, speechMs = 0, quietMs = 0;
  const reset = () => { clipMs = 0; speechMs = 0; quietMs = 0; };
  return {
    threshold: () => Math.max(MIN_THRESHOLD, floor * 3),
    tick(level) {
      const l = Number.isFinite(level) ? Math.max(0, level) : 0;
      win.push(l); if (win.length > size) win.shift();
      floor = Math.min(...win);
      const speaking = l > Math.max(MIN_THRESHOLD, floor * 3);
      clipMs += cfg.tick;
      if (speaking) { speechMs += cfg.tick; quietMs = 0; } else quietMs += cfg.tick;
      let cut = null;
      if (clipMs >= cfg.maxMs) cut = { keep: speechMs >= cfg.minSpeechMs };
      else if (speechMs >= cfg.minSpeechMs && quietMs >= cfg.pauseMs && clipMs >= cfg.minMs) cut = { keep: true };
      else if (speechMs < cfg.minSpeechMs && clipMs >= cfg.idleMs) cut = { keep: false };
      if (cut) { cut.speechMs = speechMs; cut.clipMs = clipMs; reset(); }
      return cut;
    },
    speaking: () => quietMs === 0 && speechMs > 0,
    speechMs: () => speechMs,
  };
}

/** Blob → plain base64 (no data: prefix), which is what the server accepts. */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
