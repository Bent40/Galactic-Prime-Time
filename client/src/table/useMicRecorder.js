import { useEffect, useRef, useState } from 'react';
import { createGate, pickMime, rms, blobToBase64, TICK_MS, MIN_SPEECH_MS } from './micGate.js';

/**
 * useMicRecorder — records THIS browser's mic while `active`, and hands each clip that
 * had speech to `onClip({ audio, mime, startedAt, sentAt, durationMs })` (2026-12-01).
 *
 * One MediaRecorder per clip, so every clip is a complete file the helper can decode on
 * its own (MediaRecorder's timeslice chunks are not). micGate decides where to cut.
 * When `active` goes false the mic is released, so the browser's mic light goes off.
 * The clip in progress is sent if it had speech, UNLESS `discardRef.current` is true at
 * that moment — a player pressing Mute means "stop now", not "send the last bit".
 *
 * Returns { level (0–1, for a meter), speaking, error, sent }.
 */
export default function useMicRecorder(active, onClip, discardRef = { current: false }) {
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(0);
  const cb = useRef(onClip);
  cb.current = onClip;

  useEffect(() => {
    if (!active) { setLevel(0); setSpeaking(false); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record audio.'); return;
    }
    let stopped = false, stream, ctx, timer, rec;
    const mime = pickMime(m => MediaRecorder.isTypeSupported(m));
    const gate = createGate();

    const startClip = () => {
      if (stopped) return;
      // `r`, not `rec`: by the time this one's onstop fires, `rec` is already the NEXT clip
      const r = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined);
      rec = r;
      const parts = [];
      const startedAt = Date.now();
      r.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      r.onstop = async () => {
        const durationMs = Date.now() - startedAt;
        if (r._keep && parts.length) {
          const blob = new Blob(parts, { type: parts[0].type || mime || 'audio/webm' });
          try {
            const audio = await blobToBase64(blob);
            await cb.current?.({ audio, mime: blob.type || mime, startedAt: new Date(startedAt).toISOString(), sentAt: new Date().toISOString(), durationMs });
            setSent(n => n + 1);
          } catch (e) { setError(e?.message || 'Could not send a clip.'); }
        }
      };
      r.start();
    };
    const cut = (keep) => {
      if (!rec || rec.state === 'inactive') return;
      rec._keep = keep;
      rec.stop();
      startClip();
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        setError('');
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        startClip();
        timer = setInterval(() => {
          an.getFloatTimeDomainData(buf);
          const l = rms(buf);
          setLevel(Math.min(1, l * 6));
          const c = gate.tick(l);
          setSpeaking(gate.speaking());
          if (c) cut(c.keep);
        }, TICK_MS);
      } catch (e) {
        setError(e?.name === 'NotAllowedError' ? 'Microphone permission was refused. Allow it in the browser, then try again.' : (e?.message || 'Could not open the microphone.'));
      }
    })();

    return () => {
      stopped = true;
      clearInterval(timer);
      // the clip in progress is sent if it had speech worth keeping, unless the player muted
      if (rec && rec.state !== 'inactive') { rec._keep = !discardRef.current && gate.speechMs() >= MIN_SPEECH_MS; try { rec.stop(); } catch { /* already stopped */ } }
      stream?.getTracks().forEach(t => t.stop());
      ctx?.close?.().catch?.(() => {});
    };
  }, [active]);

  return { level, speaking, error, sent };
}
