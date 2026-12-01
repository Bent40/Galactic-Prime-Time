import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../api.js';
import RecordingBanner from './RecordingBanner.jsx';

/**
 * TranscriptionBooth — the GM's control booth for session transcription (2026-12-01,
 * approved mockup): start/pause/end, who has said yes, whether the PC helper is keeping
 * up, the live transcript, and after the session the play-by-play with award
 * suggestions. Nothing here grants anything: Grant records the GM's verdict on the
 * suggestion; the item or mark itself is given from the player panel as always.
 */
const KIND_LABEL = { achievement: 'Achievement', item: 'Item', mark: 'Mark', tag: 'Tag', viewers: 'Viewers', other: 'Award' };
const clockOf = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const COLORS = ['#00d4ff', '#3dffa2', '#e0954a', '#bd7cff', '#ff6bb0', '#d9bb63', '#94a6c6'];

export default function TranscriptionBooth({ tableId, token, seats = [], players = [], gmUserId, refreshKey = 0, showToast }) {
  const [recs, setRecs] = useState([]);
  const [viewId, setViewId] = useState('');
  const [data, setData] = useState(null);        // { recording, counts, timeline }
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [vocab, setVocab] = useState(() => { try { return localStorage.getItem(`vocab:${tableId}`) || ''; } catch { return ''; } });
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(0);      // clips still queued when "Summarise" was pressed
  const [now, setNow] = useState(Date.now());
  const feedRef = useRef(null);

  const current = recs.find(r => r.status !== 'ended') || null;
  const shown = recs.find(r => String(r._id) === viewId) || current || recs[0] || null;

  const loadRecs = useCallback(() => apiFetch(`/api/transcription/tables/${tableId}/recordings`, {}, token)
    .then(d => { if (d?.recordings) setRecs(d.recordings); }).catch(() => {}), [tableId, token]);
  const loadData = useCallback(() => { if (!shown) return; apiFetch(`/api/transcription/recordings/${shown._id}/transcript`, {}, token)
    .then(d => { if (d && !d.error) setData(d); }).catch(() => {}); }, [shown?._id, token]);

  useEffect(() => { loadRecs(); }, [loadRecs, refreshKey]);
  useEffect(() => { loadData(); const iv = setInterval(loadData, current ? 5000 : 30000); return () => clearInterval(iv); }, [loadData, refreshKey, !!current]);
  useEffect(() => {
    apiFetch(`/api/sessions?tableId=${encodeURIComponent(tableId)}`, {}, token).then(d => {
      if (!Array.isArray(d)) return;
      setSessions(d);
      const liveS = d.find(s => s.status === 'live') || d.find(s => s.status === 'planned');
      if (liveS) setSessionId(String(liveS._id));
    }).catch(() => {});
  }, [tableId, token]);
  useEffect(() => { if (!current) return; const iv = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(iv); }, [!!current]);
  useEffect(() => { const el = feedRef.current; if (el) el.scrollTop = el.scrollHeight; }, [data?.timeline?.length]);

  const colorOf = useMemo(() => { const m = {}; let i = 0; return (who) => (m[who] ||= COLORS[i++ % COLORS.length]); }, [shown?._id]);
  const nameOf = (uid) => { const p = players.find(x => String(x.userId) === String(uid)); return p?.characterName || p?.displayName || p?.username || 'Player'; };

  async function call(path, method, body) {
    setBusy(true);
    const d = await apiFetch(`/api/transcription${path}`, { method, body: body ? JSON.stringify(body) : undefined }, token).catch(e => ({ error: e.message }));
    setBusy(false);
    return d || {};
  }
  async function start() {
    try { localStorage.setItem(`vocab:${tableId}`, vocab); } catch { /* fine */ }
    const d = await call(`/tables/${tableId}/start`, 'POST', { sessionId, vocab });
    if (d.error) return showToast?.(d.error, 'err');
    setViewId(''); loadRecs();
  }
  async function setStatus(status) {
    const d = await call(`/recordings/${current._id}`, 'PATCH', { status });
    if (d.error) return showToast?.(d.error, 'err');
    loadRecs(); loadData();
  }
  async function summarise(force) {
    const d = await call(`/recordings/${shown._id}/recap`, 'POST', force ? { force: true } : {});
    if (d.waiting) { setWaiting(d.waiting); return; }
    setWaiting(0);
    if (d.error) return showToast?.(d.error, 'err');
    showToast?.(d.sessionUpdated ? 'Recap written, and copied into the session record.' : 'Recap written.');
    loadRecs();
  }
  async function verdict(award, state) {
    const d = await call(`/recordings/${shown._id}/awards/${award.idx}`, 'PATCH', { state });
    if (d.error) return showToast?.(d.error, 'err');
    loadRecs();
  }

  const counts = data?.counts || { queued: 0, working: 0, done: 0, failed: 0 };
  const behind = counts.queued + counts.working;
  const consentOf = (uid) => (shown?.consents || []).find(c => c.userId === String(uid))?.answer || null;
  const lastSpoke = (uid) => { const l = [...(data?.timeline || [])].reverse().find(x => x.kind === 'speech' && x.userId === String(uid)); return l ? new Date(l.at).getTime() : 0; };
  const mics = [...new Set([String(gmUserId || ''), ...seats.map(String)])].filter(Boolean);
  const recap = shown?.recap;

  return (
    <section className="booth" aria-label="Session transcription">
      <div className="booth-top">
        {current ? (
          <span className={`rec-pill${current.status === 'paused' ? ' still' : ''}`}><span className={`rec-dot${current.status === 'paused' ? ' still' : ''}`} />{current.status === 'paused' ? 'PAUSED' : 'REC'} {clockOf(now - new Date(current.startedAt).getTime())}</span>
        ) : <b className="booth-title">Transcription</b>}
        {recs.length > 0 && (
          <select className="fi" value={shown ? String(shown._id) : ''} onChange={e => setViewId(e.target.value)} style={{ width: 'auto' }} aria-label="Which recording">
            {recs.map(r => <option key={r._id} value={r._id}>{new Date(r.startedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {r.status}</option>)}
          </select>
        )}
        <span className="spacer" />
        {current ? <>
          {current.status === 'live'
            ? <button type="button" className="btn btn-muted btn-sm" disabled={busy} onClick={() => setStatus('paused')}>Pause</button>
            : <button type="button" className="btn btn-cyan btn-sm" disabled={busy} onClick={() => setStatus('live')}>Resume</button>}
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => setStatus('ended')}>End recording</button>
        </> : null}
      </div>

      {!current && (
        <div className="booth-start">
          <label className="booth-field"><span>Session</span>
            <select className="fi" value={sessionId} onChange={e => setSessionId(e.target.value)}>
              <option value="">— not linked —</option>
              {sessions.map(s => <option key={s._id} value={s._id}>#{s.number} {s.title} ({s.status})</option>)}
            </select>
          </label>
          <label className="booth-field grow"><span>Names to listen for (helps Whisper spell them)</span>
            <input className="fi" value={vocab} maxLength={1000} onChange={e => setVocab(e.target.value)} placeholder="Sasha, Filipe, Vermilia, Incinedile, Bramblewretch…" />
          </label>
          <button type="button" className="btn btn-cyan" disabled={busy} onClick={start}>● Start recording</button>
          <p className="hint">Each player is asked first and sees a REC banner. Start the helper on your PC (tools/transcribe-helper) so clips turn into text.</p>
        </div>
      )}

      {shown && (
        <div className="booth-grid">
          <div className="booth-col">
            <h4>Mics</h4>
            {mics.map(uid => {
              const c = consentOf(uid);
              const recent = shown.status === 'live' && now - lastSpoke(uid) < 30000;
              const label = c === 'yes' ? 'Recording' : c === 'no' ? 'Said no' : 'Not answered';
              return (
                <div key={uid} className="mic-row">
                  <span className={`mic-dot${recent ? ' on' : ''}`} />
                  <span className="mic-name">{uid === String(gmUserId) ? 'You (GM)' : nameOf(uid)}</span>
                  <span className={`mic-state ${c || 'none'}`}>{label}</span>
                </div>
              );
            })}
            {current && <div className="booth-mine"><RecordingBanner tableId={tableId} token={token} refreshKey={refreshKey} compact /></div>}
            <div className={`helper-state${behind > 6 ? ' warn' : ''}`} role="status">
              {behind === 0 ? `Helper caught up · ${counts.done} lines` : `${behind} clip${behind > 1 ? 's' : ''} waiting for your PC${behind > 6 ? ' — is the helper running?' : ''}`}
              {counts.failed > 0 && <span> · {counts.failed} failed</span>}
            </div>
          </div>

          <div className="booth-col wide">
            <h4>{recap ? 'Play-by-play' : 'Transcript'}</h4>
            {!recap && (
              <div className="feed" ref={feedRef}>
                {(data?.timeline || []).length === 0 && <div className="hint">Nothing transcribed yet.</div>}
                {(data?.timeline || []).map((l, i) => (
                  <div key={l.ref || i} className={`feed-ln ${l.kind}`}>
                    <time>{clockOf(new Date(l.at).getTime() - new Date(shown.startedAt).getTime())}</time>
                    {l.kind === 'speech' ? <span><b style={{ color: colorOf(l.who) }}>{l.who}</b> {l.text}</span> : <span className="ev">{l.text}</span>}
                  </div>
                ))}
              </div>
            )}
            {shown.status === 'ended' && (
              <div className="recap-ctl">
                {waiting > 0
                  ? <><span className="hint">{waiting} clip{waiting > 1 ? 's are' : ' is'} still waiting for your PC.</span><button type="button" className="btn btn-gold btn-sm" disabled={busy} onClick={() => summarise(true)}>Summarise anyway</button></>
                  : <button type="button" className="btn btn-gold btn-sm" disabled={busy} onClick={() => summarise(false)}>{busy ? 'Writing…' : recap ? 'Rewrite the play-by-play' : 'Write the play-by-play'}</button>}
              </div>
            )}
            {recap && (
              <div className="recap">
                {recap.overview && <p className="recap-overview">{recap.overview}</p>}
                {recap.players.map(p => (
                  <div key={p.name} className="recap-player">
                    <h5><span className="sw" style={{ borderColor: colorOf(p.name) }} />{p.name}</h5>
                    <ul>{p.beats.map((b, i) => <li key={i}>{b.text} {b.cites.length > 0 && <span className="cite">{b.cites.map(c => c.t).join(' · ')}</span>}</li>)}</ul>
                    {p.awards.map(a => (
                      <div key={a.idx} className={`award ${a.state}`}>
                        <span className="award-body"><b>{KIND_LABEL[a.kind] || 'Award'}</b> · {a.text}<small>{a.why}{a.cites.length ? ` (${a.cites.map(c => c.t).join(', ')})` : ''}</small></span>
                        {a.state === 'pending' ? <>
                          <button type="button" className="btn btn-cyan btn-xs" disabled={busy} onClick={() => verdict(a, 'granted')}>Grant</button>
                          <button type="button" className="btn btn-muted btn-xs" disabled={busy} onClick={() => verdict(a, 'dismissed')}>Dismiss</button>
                        </> : <button type="button" className="btn btn-muted btn-xs" disabled={busy} onClick={() => verdict(a, 'pending')}>{a.state === 'granted' ? 'Granted ✓ undo' : 'Dismissed · undo'}</button>}
                      </div>
                    ))}
                  </div>
                ))}
                {recap.players.length === 0 && <div className="hint">The recap found nothing to report per player.</div>}
                <p className="hint">Grant records your decision here. Give the item, mark or tag itself from the player panel. Times point at the transcript.</p>
                <details><summary>Full transcript</summary>
                  <div className="feed">{(data?.timeline || []).map((l, i) => <div key={l.ref || i} className={`feed-ln ${l.kind}`}><time>{clockOf(new Date(l.at).getTime() - new Date(shown.startedAt).getTime())}</time><span><b>{l.who}</b> {l.text}</span></div>)}</div>
                </details>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
