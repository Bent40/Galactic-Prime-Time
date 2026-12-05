import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api.js';
import TrackerBar from '../components/shared/TrackerBar.jsx';
import { MOMENTS, clockRows, windupSpan, entryForToken, untracked } from './clockView.js';

/**
 * The GM's combat Clock, on the table (2026-12-05). The Clock counts DOWN 10 → 1 (§5.1).
 * Each row is a combatant; its dot is when it can act next. Declaring an action on the
 * current Moment moves it to current − cost; a cost of 2+ is a windup, drawn as a bar to
 * the Moment it resolves on, and the actor is Exposed until then (§5.3). The party picks
 * who goes first on a shared Moment, and a surprised side enters at 8 or 5 (§5.2).
 *
 * Add a token's row from the map (selected, or every token not yet on it), remove one with
 * its ✕. Players see the same Clock on their page, minus rows the GM has hidden.
 */
const SURPRISE = [
  { v: '', label: 'nobody surprised' },
  { v: 'enemy:minor', label: 'enemies surprised (enter 8)' },
  { v: 'enemy:full', label: 'enemies ambushed (enter 5)' },
  { v: 'party:minor', label: 'party surprised (enter 8)' },
  { v: 'party:full', label: 'party ambushed (enter 5)' },
];

export default function CombatClock({ tracker, tokens, selected, token, onChange, onSelectToken, showToast }) {
  const [open, setOpen] = useState(true);
  const [surprise, setSurprise] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [cost, setCost] = useState(1);
  const [armed, setArmed] = useState(null);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(null), 3000); return () => clearTimeout(t); }, [armed]);

  const rows = useMemo(() => clockRows(tracker), [tracker]);
  const cur = tracker?.currentMoment || 0;
  const running = cur > 0;
  const missing = useMemo(() => untracked(tokens, tracker), [tokens, tracker]);
  const selTok = (tokens || []).find(t => t.tokenId === selected);
  const selRow = selTok && (tracker?.entries || []).find(e => e.tokenId === selTok.tokenId);
  // The actor defaults to whoever can act now; a click on a row (or a selected token) picks it.
  const actorRow = rows.find(r => r.entryId === actor) || (selRow && rows.find(r => r.entryId === selRow.entryId)) || rows.find(r => r.status === 'now' || r.status === 'resolving') || null;

  async function send(path, method, body) {
    const d = await apiFetch(`/api/tracker${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }, token);
    if (d?.error) { showToast(d.error, 'err'); return null; }
    onChange(d); return d;
  }
  const addTokens = (list) => list.length && send('/entries', 'POST', { entries: list.map(entryForToken) }).then(d => d && showToast(`${list.length === 1 ? list[0].name : list.length + ' combatants'} on the Clock`));
  const remove = (e) => { if (armed !== e.entryId) return setArmed(e.entryId); setArmed(null); send(`/entries/${e.entryId}`, 'DELETE'); };
  function start() {
    const [side, kind] = surprise.split(':');
    send('/start', 'POST', { first: tracker?.tieFirst || 'party', surprised: side || '', surprise: kind || 'minor' }).then(d => d && showToast('Fight started: Clock 1, Moment 10'));
  }
  function declare(e) {
    e.preventDefault();
    if (!actorRow) return showToast('Pick who acts', 'err');
    const c = Math.max(0, Math.min(20, Math.floor(Number(cost)) || 0));
    send('/act', 'POST', { entryId: actorRow.entryId, action: action.trim() || 'Action', cost: c }).then(d => {
      if (!d) return;
      const e2 = d.entries.find(x => x.entryId === actorRow.entryId);
      showToast(`${actorRow.name}: ${action.trim() || 'Action'} (${c}) → next at Moment ${e2?.moment}${e2?.windup ? ', Exposed until then' : ''}`);
      setAction(''); setActor('');
    });
  }

  if (!open) return (
    <div className="cclock collapsed">
      <TrackerBar tracker={tracker} />
      <button type="button" className="btn btn-muted btn-xs cc-toggle" onClick={() => setOpen(true)} aria-expanded="false">Open the Clock</button>
    </div>);

  return (
    <section className="cclock" aria-label="Combat Clock">
      <div className="cc-bar">
        <b className="cc-title">{running ? `Clock ${tracker.clock} · Moment ${cur}` : 'No fight running'}</b>
        <button type="button" className="btn btn-muted btn-xs" onClick={() => send('/retreat', 'PATCH')} disabled={!running} title="One Moment back">◀ back</button>
        <button type="button" className="btn btn-cyan btn-xs" onClick={() => send('/advance', 'PATCH')} title="Next Moment (counts down)">{running ? 'next Moment ▶' : 'start at 10 ▶'}</button>
        <span className="cc-sep" />
        <span className="cc-lbl">ties go to</span>
        {['party', 'enemy'].map(s => <button key={s} type="button" className={`tool${(tracker?.tieFirst || 'party') === s ? ' on' : ''}`} onClick={() => send('/settings', 'PATCH', { tieFirst: s })}>{s === 'party' ? 'Party' : 'Enemies'}</button>)}
        <span className="cc-sep" />
        <select className="fi cc-sel" value={surprise} onChange={e => setSurprise(e.target.value)} aria-label="Surprise">{SURPRISE.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
        <button type="button" className="btn btn-gold btn-xs" onClick={start} disabled={!rows.length} title="Clock 1, Moment 10; the surprised side enters late">{running ? 'restart fight' : 'start fight'}</button>
        {running && <button type="button" className="btn btn-muted btn-xs" onClick={() => send('/reset', 'POST')}>end fight</button>}
        <span className="cc-sep" />
        {selTok && !selRow && selTok.kind !== 'marker' && <button type="button" className="btn btn-cyan btn-xs" onClick={() => addTokens([selTok])}>+ {selTok.name}</button>}
        <button type="button" className="btn btn-muted btn-xs" onClick={() => addTokens(missing)} disabled={!missing.length} title={missing.map(t => t.name).join(', ')}>+ all on map ({missing.length})</button>
        <span className="spacer" />
        <button type="button" className="btn btn-muted btn-xs" onClick={() => setOpen(false)} aria-expanded="true">fold</button>
      </div>

      {rows.length === 0 ? <div className="hint cc-empty">Nobody on the Clock. Add tokens from the map with “+ all on map”, or select one and add it.</div> : (
        <div className="cc-rail" role="table" aria-label="Who acts when">
          <div className="cc-row head" role="row">
            <span role="columnheader">Combatant</span>
            {MOMENTS.map(m => <span key={m} role="columnheader" className={`cc-m${m === cur ? ' now' : ''}`}>{m}</span>)}
            <span role="columnheader" />
          </div>
          {rows.map(e => {
            const span = new Set(e.windup ? windupSpan(e.windup) : []);
            const picked = actorRow?.entryId === e.entryId;
            return (
              <div key={e.entryId} role="row" className={`cc-row${picked ? ' picked' : ''}${e.hidden ? ' hid' : ''}`}>
                <button type="button" className="cc-name" style={{ color: e.side === 'party' ? 'var(--cyan)' : '#ff8ca0' }}
                  onClick={() => { setActor(e.entryId); if (e.tokenId) onSelectToken(e.tokenId); }} title="Pick to log an action">
                  {e.name}{e.hidden ? ' (hidden)' : ''}{e.windup ? <small> {e.windup.name}</small> : null}
                </button>
                {MOMENTS.map(m => {
                  const inBar = span.has(m), dot = e.moment === m;
                  return <span key={m} role="cell" className={`cc-c${m === cur ? ' now' : ''}${inBar ? ' bar' : ''}${inBar && m === e.windup.resolveAt ? ' end' : ''}`}>
                    {dot && <span className={`cc-dot ${e.status}`} title={e.windup ? `${e.windup.name} resolves at ${m}` : `acts at ${m}`}>{e.status === 'now' || e.status === 'resolving' ? '!' : m}</span>}
                  </span>;
                })}
                <button type="button" className={`rm${armed === e.entryId ? ' armed' : ''}`} onClick={() => remove(e)} aria-label={`Take ${e.name} off the Clock`}>{armed === e.entryId ? 'sure?' : '✕'}</button>
              </div>);
          })}
        </div>)}

      {rows.length > 0 && <form className="cc-act" onSubmit={declare}>
        <span className="cc-lbl">{running ? `Moment ${cur}:` : 'start the fight, then'}</span>
        <select className="fi cc-sel" value={actorRow?.entryId || ''} onChange={e => setActor(e.target.value)} aria-label="Who acts">
          {!actorRow && <option value="">who acts?</option>}
          {rows.map(r => <option key={r.entryId} value={r.entryId}>{r.name}{r.status === 'now' ? ' (now)' : ''}</option>)}
        </select>
        <input className="fi" placeholder="action (Pounce, Death Spin…)" value={action} onChange={e => setAction(e.target.value)} aria-label="Action" />
        <label className="cc-lbl" htmlFor="cc-cost">cost</label>
        <input id="cc-cost" className="fi cc-cost" type="number" min="0" max="20" value={cost} onChange={e => setCost(e.target.value)} onFocus={e => e.target.select()} />
        {[0, 1, 2, 3].map(n => <button key={n} type="button" className={`tool${Number(cost) === n ? ' on' : ''}`} onClick={() => setCost(n)}>{n}</button>)}
        <button type="submit" className="btn btn-cyan btn-xs" disabled={!running}>declare</button>
        {actorRow?.windup && <button type="button" className="btn btn-muted btn-xs" onClick={() => send(`/entries/${actorRow.entryId}`, 'PATCH', { windup: null })} title="Cancel or resolve the windup now">clear windup</button>}
        {Number(cost) >= 2 && <small className="cc-lbl">windup: Exposed until it lands</small>}
      </form>}
    </section>
  );
}
