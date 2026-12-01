import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api.js';
import useMicRecorder from './useMicRecorder.js';

/**
 * RecordingBanner — what a seated player (and the GM, for their own mic) sees while the
 * table is being transcribed (2026-12-01, approved mockup).
 *
 *   not answered  → the consent card: yes / not tonight. Nothing records before a yes.
 *   yes + live    → the red REC banner, a level meter, and Mute (which stops the mic
 *                   and throws away the clip in progress).
 *   no            → a quiet line saying the table is being transcribed but not them.
 *   paused        → the banner says so and the mic is released.
 *
 * The server refuses clips from anyone who has not said yes, so this component is the
 * courtesy, not the lock. `refreshKey` bumps when the socket says recording changed.
 */
export default function RecordingBanner({ tableId, token, refreshKey = 0, compact = false }) {
  const [rec, setRec] = useState(null);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const discard = useRef(false);

  const load = useCallback(() => {
    if (!tableId || !token) return;
    apiFetch(`/api/transcription/tables/${tableId}`, {}, token).then(d => { if (d && !d.error) setRec(d.recording); }).catch(() => {});
  }, [tableId, token]);
  useEffect(() => { load(); const iv = setInterval(load, 15000); return () => clearInterval(iv); }, [load, refreshKey]);
  useEffect(() => { setMuted(false); }, [rec?._id]);

  const live = rec?.status === 'live' && rec?.myConsent === 'yes' && !muted;
  const send = useCallback(async (clip) => {
    const d = await apiFetch(`/api/transcription/tables/${tableId}/clips`, { method: 'POST', body: JSON.stringify(clip) }, token);
    if (d?.error) load();   // paused or ended under us: re-read the state, which releases the mic
  }, [tableId, token, load]);
  const mic = useMicRecorder(live, send, discard);

  async function answer(a) {
    discard.current = a === 'no';   // saying no throws away the clip in progress too
    setBusy(true);
    const d = await apiFetch(`/api/transcription/tables/${tableId}/consent`, { method: 'POST', body: JSON.stringify({ answer: a }) }, token).catch(() => null);
    setBusy(false);
    if (d?.recording) setRec(d.recording);
  }
  function toggleMute() { discard.current = !muted; setMuted(m => !m); }
  useEffect(() => { if (!muted && rec?.myConsent === 'yes') discard.current = false; }, [muted, rec?.myConsent]);

  if (!rec) return null;

  if (!rec.myConsent) return (
    <div className="rec-consent" role="dialog" aria-label="Recording request">
      <div className="rec-consent-card">
        <span className="rec-pill"><span className="rec-dot" />REC</span>
        <p><b>The GM wants to transcribe this session.</b> While recording is on, what you say is turned into text so the GM can see what everyone did. The audio is deleted once it's text. You can mute yourself or change your mind at any time.</p>
        <div className="rec-actions">
          <button type="button" className="btn btn-cyan btn-sm" disabled={busy} onClick={() => answer('yes')}>Yes, record me</button>
          <button type="button" className="btn btn-muted btn-sm" disabled={busy} onClick={() => answer('no')}>Not tonight</button>
        </div>
      </div>
    </div>
  );

  if (rec.myConsent === 'no') return (
    <div className="rec-banner off" role="status">
      <span>The GM is transcribing this session. <b>You are not being recorded.</b></span>
      <button type="button" className="btn btn-muted btn-xs" disabled={busy} onClick={() => answer('yes')}>Record me after all</button>
    </div>
  );

  const paused = rec.status === 'paused';
  return (
    <div className={`rec-banner${paused || muted ? ' off' : ''}${compact ? ' compact' : ''}`} role="status">
      <span className="rec-pill"><span className={`rec-dot${paused || muted ? ' still' : ''}`} />{paused ? 'PAUSED' : 'REC'}</span>
      <span className="rec-text">{paused ? 'Recording is paused.' : muted ? 'You are muted. Nothing you say is recorded.' : compact ? 'Your mic is on.' : 'The GM is transcribing this session. Your mic is on.'}</span>
      {live && <span className={`rec-meter${mic.speaking ? ' on' : ''}`} aria-hidden="true"><i style={{ width: `${Math.round(mic.level * 100)}%` }} /></span>}
      {mic.error && <span className="rec-err">{mic.error}</span>}
      {!paused && <button type="button" className="btn btn-xs" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Unmute' : 'Mute me'}</button>}
      {!compact && <button type="button" className="btn btn-muted btn-xs" disabled={busy} onClick={() => answer('no')} title="Stop recording me for the rest of this session">Stop recording me</button>}
    </div>
  );
}
