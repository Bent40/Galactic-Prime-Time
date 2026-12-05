import { useState, useEffect, useMemo, useCallback } from 'react';
import { apiFetch } from '../../api.js';
import { uid } from '../../constants.js';
import {
  BEAT_KINDS, REWARD_KINDS, AUTO_GIVE, beatKind, recipientLabel, recipients, playerLabel,
  outstanding, isFullyGiven, handouts, enemyBudget, enemiesOnDeck, previousSession,
  progress, newBeat, tagEntry, clock, importSession } from '../../sessionScript.js';

// GM Script tab — plan a session as an ordered list of beats (Prep), then run it
// at the table: tick beats, hand out planned rewards, log notes, write a recap.
// Mockup approved 2026-12-01. Data: /api/sessions (server/routes/sessions.js).

const S = {
  rail: { width: 250, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  side: { width: 290, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  main: { flex: '999 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  chip: { padding: '3px 9px', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12, display: 'inline-flex', gap: 6, alignItems: 'center' },
  label: { fontSize: 10, letterSpacing: 2, color: 'var(--muted-text)', fontWeight: 700, textTransform: 'uppercase' },
  dim: { color: 'var(--muted-text)', fontSize: 12 },
  card: (on, color) => ({ textAlign: 'left', padding: '9px 11px', background: on ? 'var(--panel2)' : 'transparent', border: `1px solid ${on ? 'var(--cyan)' : 'var(--border)'}`, borderRadius: 4, color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 3, cursor: 'pointer', borderLeft: color ? `3px solid ${color}` : undefined }),
  badge: (color) => ({ fontSize: 9, fontWeight: 700, letterSpacing: 1, padding: '2px 6px', border: `1px solid ${color}`, color, borderRadius: 3, textTransform: 'uppercase' }),
};
const STATUS_COLOR = { planned: 'var(--gold)', live: 'var(--success)', done: 'var(--muted-text)' };

export default function ScriptSection({ token, players = [], enemies = [], showToast }) {
  const [tables, setTables] = useState([]);
  const [tableId, setTableId] = useState('');
  const [sessions, setSessions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [session, setSession] = useState(null);   // the full doc being edited/run
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState('prep');
  const [items, setItems] = useState([]);
  const [tags, setTags] = useState([]);

  const api = useCallback((path, opts = {}) => apiFetch(path, opts, token), [token]);

  useEffect(() => {
    api('/api/tables').then(d => { if (Array.isArray(d)) setTables(d); });
    api('/api/items').then(d => { if (Array.isArray(d)) setItems(d); });
    api('/api/tags').then(d => { if (Array.isArray(d)) setTags(d); });
  }, [api]);

  const loadSessions = useCallback(() => {
    api(`/api/sessions?tableId=${encodeURIComponent(tableId)}`).then(d => { if (Array.isArray(d)) setSessions(d); });
  }, [api, tableId]);
  useEffect(() => { loadSessions(); }, [loadSessions]);

  function adopt(doc) {
    if (!doc || doc.error) { if (doc?.error) showToast(doc.error, 'err'); return false; }
    setSession(doc);
    setDirty(false);
    setSessions(list => list.map(s => (s._id === doc._id ? { ...s, ...doc, log: undefined, logCount: (doc.log || []).length } : s)));
    return true;
  }

  async function open(id) {
    if (dirty && !window.confirm('Discard unsaved changes to this session?')) return;
    setSelectedId(id);
    const d = await api(`/api/sessions/${id}`);
    if (adopt(d)) setMode(d.status === 'live' ? 'run' : 'prep');
  }

  async function create() {
    const title = window.prompt('Session title?');
    if (!title || !title.trim()) return;
    const d = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ title: title.trim(), tableId }) });
    if (d.error) return showToast(d.error, 'err');
    setSessions(list => [d, ...list]);
    setSelectedId(d._id); adopt(d); setMode('prep');
  }

  // Load a session plan from a .json file (see importSession). It lands on the table
  // picked above, as a fresh planned session; library matches are by name.
  async function importFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let parsed;
    try { parsed = importSession(JSON.parse(await file.text()), { items, tags, enemies, makeId: uid }); }
    catch (err) { return showToast(`Could not read that file: ${err.message}`, 'err'); }
    const d = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ ...parsed.body, tableId }) });
    if (d.error) return showToast(d.error, 'err');
    setSessions(list => [d, ...list]); setSelectedId(d._id); adopt(d); setMode('prep');
    showToast(parsed.unresolved.length
      ? `Imported. Not found in the library, pick in Prep: ${parsed.unresolved.join(', ')}`
      : `Imported "${d.title}" with ${d.beats.length} beats`);
  }

  async function duplicate() {
    if (!session) return;
    const beats = session.beats.map(b => ({ ...b, beatId: uid(), done: false, rewards: b.rewards.map(r => ({ ...r, rewardId: uid(), given: [] })) }));
    const d = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ title: `${session.title} (copy)`, tableId: session.tableId, summary: session.summary, floor: session.floor, beats }) });
    if (d.error) return showToast(d.error, 'err');
    setSessions(list => [d, ...list]); setSelectedId(d._id); adopt(d); setMode('prep');
    showToast('Session duplicated');
  }

  async function remove() {
    if (!session || !window.confirm(`Delete session #${session.number} "${session.title}"? Its log goes with it.`)) return;
    const d = await api(`/api/sessions/${session._id}`, { method: 'DELETE' });
    if (d.error) return showToast(d.error, 'err');
    setSessions(list => list.filter(s => s._id !== session._id));
    setSession(null); setSelectedId(null); setDirty(false);
  }

  async function save() {
    const d = await api(`/api/sessions/${session._id}`, { method: 'PUT', body: JSON.stringify({ title: session.title, summary: session.summary, floor: session.floor, number: session.number, beats: session.beats }) });
    if (adopt(d)) showToast('Session saved');
  }

  const edit = (patch) => { setSession(s => ({ ...s, ...patch })); setDirty(true); };
  const editBeat = (beatId, patch) => edit({ beats: session.beats.map(b => (b.beatId === beatId ? { ...b, ...patch } : b)) });
  const moveBeat = (i, dir) => { const b = [...session.beats]; const j = i + dir; if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]]; edit({ beats: b }); };
  const dropBeat = (beatId) => { if (window.confirm('Remove this beat?')) edit({ beats: session.beats.filter(b => b.beatId !== beatId) }); };

  async function startRun() {
    if (dirty) await save();
    if (session.status === 'planned') { const d = await api(`/api/sessions/${session._id}/start`, { method: 'POST' }); if (!adopt(d)) return; }
    setMode('run');
  }

  const prev = useMemo(() => previousSession(sessions, session), [sessions, session]);

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <aside style={S.rail}>
        <div style={S.label}>Sessions</div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="field-label">Table</span>
          <select className="fi" value={tableId} onChange={e => { setTableId(e.target.value); setSession(null); setSelectedId(null); setDirty(false); }}>
            <option value="">No table</option>
            {tables.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </label>
        <button className="btn btn-cyan" onClick={create}>+ New session</button>
        <label className="btn" style={{ textAlign: 'center', cursor: 'pointer' }}>
          ⇪ Import session (.json)
          <input type="file" accept=".json,application/json" onChange={importFile} style={{ display: 'none' }} />
        </label>
        {sessions.map(s => {
          const p = progress(s.beats);
          return (
            <button key={s._id} style={S.card(s._id === selectedId)} onClick={() => open(s._id)}>
              <span style={{ display: 'flex', justifyContent: 'space-between', ...S.dim, fontSize: 11 }}>
                <span>#{s.number}{s.floor ? ` · ${s.floor}` : ''}</span>
                <span style={{ color: STATUS_COLOR[s.status], fontWeight: 700 }}>{s.status.toUpperCase()}</span>
              </span>
              <span style={{ fontWeight: 700 }}>{s.title}</span>
              <span style={{ ...S.dim, fontSize: 11 }}>{p.total} beats · {p.done} done{s.logCount ? ` · log ${s.logCount}` : ''}</span>
            </button>
          );
        })}
        {sessions.length === 0 && <div style={S.dim}>No sessions for this table yet.</div>}
      </aside>

      {!session && <div style={{ ...S.main, ...S.dim, paddingTop: 30 }}>Pick a session, or make a new one. A session is a list of beats: scenes, encounters, reveals, rewards and notes.</div>}

      {session && mode === 'prep' && (
        <Prep session={session} dirty={dirty} edit={edit} editBeat={editBeat} moveBeat={moveBeat} dropBeat={dropBeat}
          save={save} startRun={startRun} duplicate={duplicate} remove={remove}
          enemies={enemies} items={items} tags={tags} players={players} prev={prev} />
      )}
      {session && mode === 'run' && (
        <Run session={session} api={api} adopt={adopt} players={players} tags={tags} showToast={showToast}
          backToPrep={() => setMode('prep')} />
      )}
    </div>
  );
}

// ─── PREP ────────────────────────────────────────────────────────────────────
function Prep({ session, dirty, edit, editBeat, moveBeat, dropBeat, save, startRun, duplicate, remove, enemies, items, tags, players, prev }) {
  const deck = enemiesOnDeck(session.beats);
  const hand = handouts(session.beats);
  return (
    <>
      <main style={S.main}>
        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ ...S.row, justifyContent: 'space-between' }}>
            <div style={S.row}>
              <span className="field-label">Session</span>
              <input className="fi" type="number" style={{ width: 70 }} value={session.number} onChange={e => edit({ number: Number(e.target.value) })} aria-label="Session number" />
              <input className="fi" style={{ width: 140 }} placeholder="Floor / arc" value={session.floor || ''} onChange={e => edit({ floor: e.target.value })} aria-label="Floor or arc" />
              <span style={S.badge(STATUS_COLOR[session.status])}>{session.status}</span>
            </div>
            <div style={S.row}>
              {dirty && <span style={{ color: 'var(--gold)', fontSize: 11 }}>unsaved</span>}
              <button className="btn btn-success btn-sm" onClick={save} disabled={!dirty}>Save</button>
              <button className="btn btn-muted btn-sm" onClick={duplicate}>Duplicate</button>
              <button className="btn btn-danger btn-sm" onClick={remove}>Delete</button>
              <button className="btn btn-cyan" onClick={startRun}>▶ {session.status === 'planned' ? 'Run session' : 'Open run view'}</button>
            </div>
          </div>
          <input className="fi" style={{ fontSize: 20, fontWeight: 700 }} value={session.title} onChange={e => edit({ title: e.target.value })} aria-label="Session title" />
          <textarea className="fi" rows={2} placeholder="What this session is about, in a line or two" value={session.summary || ''} onChange={e => edit({ summary: e.target.value })} aria-label="Session summary" />
        </div>

        <div style={S.row}>
          <span style={S.label}>Add beat:</span>
          {BEAT_KINDS.map(k => (
            <button key={k.id} className="btn btn-sm" style={{ borderColor: 'var(--border)', color: k.color }}
              onClick={() => edit({ beats: [...session.beats, newBeat(k.id, uid)] })}>{k.label}</button>
          ))}
        </div>

        {session.beats.length === 0 && <div style={S.dim}>No beats yet.</div>}
        {session.beats.map((b, i) => (
          <BeatEditor key={b.beatId} beat={b} index={i} count={session.beats.length}
            onChange={patch => editBeat(b.beatId, patch)} onMove={dir => moveBeat(i, dir)} onDrop={() => dropBeat(b.beatId)}
            enemies={enemies} items={items} tags={tags} players={players} />
        ))}
      </main>

      <aside style={S.side}>
        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={S.label}>To hand out</div>
          {hand.length === 0 && <div style={S.dim}>Nothing planned. Add a Reward beat.</div>}
          {hand.map(r => (
            <div key={r.rewardId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid var(--border)', padding: '4px 0', fontSize: 13 }}>
              <span style={{ textDecoration: isFullyGiven(r, players) ? 'line-through' : 'none' }}>{r.qty > 1 ? `${r.qty}× ` : ''}{r.name}</span>
              <span style={S.dim}>{recipientLabel(r.to, players)}</span>
            </div>
          ))}
        </div>
        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={S.label}>Enemies on deck</div>
          {deck.list.length === 0 && <div style={S.dim}>No encounters yet.</div>}
          {deck.list.map(e => (
            <div key={e.enemyId || e.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span>{e.name}{e.count > 1 ? ` ×${e.count}` : ''}</span><span style={S.dim}>{e.budget * e.count || '—'}</span>
            </div>
          ))}
          {deck.list.length > 0 && <div style={S.dim}>Total part budget {deck.total}</div>}
        </div>
        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={S.label}>Carried from last session</div>
          {prev ? (<>
            <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{prev.recap || <span style={S.dim}>No recap was written.</span>}</div>
            <div style={S.dim}>From #{prev.number} {prev.title}</div>
          </>) : <div style={S.dim}>No earlier finished session on this table.</div>}
        </div>
      </aside>
    </>
  );
}

function BeatEditor({ beat, index, count, onChange, onMove, onDrop, enemies, items, tags, players }) {
  const k = beatKind(beat.kind);
  const [enemyPick, setEnemyPick] = useState('');
  const showEnemies = beat.kind === 'encounter' || beat.enemies.length > 0;
  const showRewards = beat.kind === 'reward' || beat.rewards.length > 0;

  function addEnemy() {
    const e = enemies.find(x => x._id === enemyPick);
    if (!e) return;
    const existing = beat.enemies.find(x => x.enemyId === e._id);
    onChange({ enemies: existing
      ? beat.enemies.map(x => (x.enemyId === e._id ? { ...x, count: x.count + 1 } : x))
      : [...beat.enemies, { enemyId: e._id, name: e.name, count: 1, budget: enemyBudget(e) }] });
    setEnemyPick('');
  }
  const setEnemy = (i, patch) => onChange({ enemies: beat.enemies.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const setReward = (i, patch) => onChange({ rewards: beat.rewards.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  return (
    <article className="panel" style={{ borderColor: beat.kind === 'note' || beat.kind === 'scene' ? 'var(--border)' : k.color, display: 'flex', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 24 }}>
        <span style={{ fontFamily: "'Courier New', monospace", fontWeight: 700, color: 'var(--muted-text)' }}>{index + 1}</span>
        <button className="btn btn-muted btn-xs" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move beat up">▲</button>
        <button className="btn btn-muted btn-xs" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move beat down">▼</button>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={S.row}>
          <select className="fi" style={{ width: 120, color: k.color }} value={beat.kind} onChange={e => onChange({ kind: e.target.value })} aria-label="Beat kind">
            {BEAT_KINDS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          <input className="fi" style={{ flex: 1, minWidth: 160, fontWeight: 700 }} placeholder="Beat title" value={beat.title} onChange={e => onChange({ title: e.target.value })} aria-label="Beat title" />
          <label style={{ ...S.dim, display: 'flex', gap: 4, alignItems: 'center' }}>
            <input type="checkbox" checked={!!beat.gmOnly} onChange={e => onChange({ gmOnly: e.target.checked })} /> GM only
          </label>
          <button className="btn btn-danger btn-xs" onClick={onDrop} aria-label="Remove beat">✕</button>
        </div>
        <textarea className="fi" rows={3} placeholder="Key points, read-aloud, what to watch for" value={beat.body} onChange={e => onChange({ body: e.target.value })} aria-label="Beat notes" />

        {showEnemies && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={S.row}>
              {beat.enemies.map((e, i) => (
                <span key={e.enemyId || i} style={S.chip}>
                  {e.name} ×<input className="fi" type="number" min={1} style={{ width: 52, padding: '1px 4px' }} value={e.count} onChange={ev => setEnemy(i, { count: Math.max(1, Number(ev.target.value) || 1) })} aria-label={`${e.name} count`} />
                  <span style={S.dim}>{e.budget ? `${e.budget} each` : ''}</span>
                  <button className="btn btn-danger btn-xs" onClick={() => onChange({ enemies: beat.enemies.filter((_, j) => j !== i) })} aria-label={`Remove ${e.name}`}>✕</button>
                </span>
              ))}
            </div>
            <div style={S.row}>
              <select className="fi" style={{ flex: 1, minWidth: 180 }} value={enemyPick} onChange={e => setEnemyPick(e.target.value)} aria-label="Enemy from library">
                <option value="">+ enemy from library…</option>
                {enemies.map(e => <option key={e._id} value={e._id}>{e.name}{e.tier ? ` (${e.tier})` : ''} · {enemyBudget(e)}</option>)}
              </select>
              <button className="btn btn-danger btn-sm" onClick={addEnemy} disabled={!enemyPick}>Add</button>
            </div>
            <div style={S.row}>
              <input className="fi" style={{ flex: 1, minWidth: 140 }} placeholder="Map (name, from Tables)" value={beat.mapName || ''} onChange={e => onChange({ mapName: e.target.value })} aria-label="Map" />
              <input className="fi" style={{ flex: 1, minWidth: 140 }} placeholder="Sound cue" value={beat.cueName || ''} onChange={e => onChange({ cueName: e.target.value })} aria-label="Sound cue" />
            </div>
          </div>
        )}

        {showRewards && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {beat.rewards.map((r, i) => (
              <RewardRow key={r.rewardId} reward={r} items={items} tags={tags} players={players}
                onChange={patch => setReward(i, patch)} onDrop={() => onChange({ rewards: beat.rewards.filter((_, j) => j !== i) })} />
            ))}
            <div>
              <button className="btn btn-gold btn-sm" onClick={() => onChange({ rewards: [...beat.rewards, { rewardId: uid(), kind: 'item', refId: '', name: '', detail: '', qty: 1, to: 'tbd', given: [] }] })}>
                + item / achievement / mark / box
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function RewardRow({ reward, items, tags, players, onChange, onDrop }) {
  const given = (reward.given || []).length;
  const pickFromLibrary = (id) => {
    const src = reward.kind === 'item' ? items.find(x => x._id === id) : tags.find(x => x._id === id);
    onChange({ refId: id, name: src ? src.name : reward.name });
  };
  const lib = reward.kind === 'item' ? items : reward.kind === 'mark' ? tags : null;
  return (
    <div style={{ ...S.row, background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 4, padding: 6 }}>
      <select className="fi" style={{ width: 120 }} value={reward.kind} onChange={e => onChange({ kind: e.target.value, refId: '' })} aria-label="Reward kind">
        {REWARD_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      {lib ? (
        <select className="fi" style={{ flex: 1, minWidth: 160 }} value={reward.refId} onChange={e => pickFromLibrary(e.target.value)} aria-label="From library">
          <option value="">{reward.kind === 'item' ? 'Item from library…' : 'Mark or tag from library…'}</option>
          {lib.map(x => <option key={x._id} value={x._id}>{x.name}{x.kind === 'mark' ? ' (Mark)' : x.tier ? ` (${x.tier})` : ''}</option>)}
        </select>
      ) : (
        <input className="fi" style={{ flex: 1, minWidth: 160 }} placeholder={reward.kind === 'achievement' ? 'Achievement title' : reward.kind === 'box' ? 'e.g. Bronze box (build it in Box Builder)' : 'What to give'} value={reward.name} onChange={e => onChange({ name: e.target.value })} aria-label="Reward name" />
      )}
      {reward.kind === 'achievement' && <input className="fi" style={{ flex: 1, minWidth: 140 }} placeholder="Description" value={reward.detail || ''} onChange={e => onChange({ detail: e.target.value })} aria-label="Achievement description" />}
      {reward.kind === 'item' && <input className="fi" type="number" min={1} style={{ width: 60 }} value={reward.qty} onChange={e => onChange({ qty: Math.max(1, Number(e.target.value) || 1) })} aria-label="Quantity" />}
      <span style={S.dim}>→</span>
      <select className="fi" style={{ width: 150 }} value={reward.to} onChange={e => onChange({ to: e.target.value })} aria-label="Recipient">
        <option value="tbd">Decide at table</option>
        <option value="party">Party pick</option>
        <option value="each">Each player</option>
        {recipients(players).map(p => <option key={p.userId} value={String(p.userId)}>{playerLabel(p)}</option>)}
      </select>
      {given > 0 && <span style={{ color: 'var(--success)', fontSize: 11 }}>given ×{given}</span>}
      <button className="btn btn-danger btn-xs" onClick={onDrop} aria-label="Remove reward">✕</button>
    </div>
  );
}

// ─── RUN ─────────────────────────────────────────────────────────────────────
function Run({ session, api, adopt, players, tags, showToast, backToPrep }) {
  const [currentId, setCurrentId] = useState(() => (session.beats.find(b => !b.done) || session.beats[0] || {}).beatId);
  const [note, setNote] = useState('');
  const [recap, setRecap] = useState(session.recap || '');
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = session.beats.find(b => b.beatId === currentId) || null;
  const p = progress(session.beats);
  const id = session._id;

  async function toggle(b) {
    const d = await api(`/api/sessions/${id}/beats/${b.beatId}/done`, { method: 'POST', body: JSON.stringify({ done: !b.done }) });
    if (adopt(d) && !b.done) {
      const next = d.beats.find(x => !x.done);
      if (next && b.beatId === currentId) setCurrentId(next.beatId);
    }
  }

  async function improvise() {
    const title = window.prompt('Improvised beat — title?');
    if (!title || !title.trim()) return;
    const d = await api(`/api/sessions/${id}/beats`, { method: 'POST', body: JSON.stringify({ title: title.trim(), kind: 'scene' }) });
    if (adopt(d)) setCurrentId(d.beats[d.beats.length - 1].beatId);
  }

  async function logNote() {
    if (!note.trim()) return;
    const d = await api(`/api/sessions/${id}/log`, { method: 'POST', body: JSON.stringify({ text: note.trim() }) });
    if (adopt(d)) setNote('');
  }

  // Perform the give through the route that already does it, THEN record it here.
  async function give(reward, userId) {
    const player = players.find(x => String(x.userId) === String(userId));
    const label = playerLabel(player) || userId;
    setBusy(true);
    try {
      let r = { ok: true };
      if (reward.kind === 'item') {
        if (!reward.refId) throw new Error('Pick the item from the library in Prep first');
        r = await api('/api/items/give', { method: 'POST', body: JSON.stringify({ userIds: [userId], itemId: reward.refId, qty: reward.qty }) });
        const res = Array.isArray(r.results) ? r.results.find(x => String(x.userId) === String(userId)) : null;
        if (res && res.ok === false) throw new Error(res.error || 'Give failed');
      } else if (reward.kind === 'achievement') {
        r = await api(`/api/admin/players/${userId}/achievements`, { method: 'POST', body: JSON.stringify({ title: reward.name, desc: reward.detail || '' }) });
      } else if (reward.kind === 'mark') {
        const pc = await api(`/api/admin/players/${userId}`);
        if (!pc.state) throw new Error(pc.error || 'Character not found');
        const master = tags.find(t => t._id === reward.refId) || tags.find(t => t.name.toLowerCase() === reward.name.toLowerCase());
        const have = (pc.state.tags || []).some(t => t.name.toLowerCase() === (master?.name || reward.name).toLowerCase());
        if (!have) {
          r = await api(`/api/admin/players/${userId}/tags`, { method: 'PATCH', body: JSON.stringify({ tags: [...(pc.state.tags || []), tagEntry(master, reward.name, uid)] }) });
        }
      }
      if (r.error) throw new Error(r.error);
      const d = await api(`/api/sessions/${id}/rewards/${reward.rewardId}/given`, { method: 'POST', body: JSON.stringify({ userId, label }) });
      if (adopt(d)) showToast(AUTO_GIVE.has(reward.kind) ? `Gave ${reward.name} → ${label}` : `Marked ${reward.name} as handed to ${label}`);
    } catch (e) {
      showToast(e.message || 'Give failed', 'err');
    } finally { setBusy(false); }
  }

  async function end() {
    const d = await api(`/api/sessions/${id}/end`, { method: 'POST', body: JSON.stringify({ recap }) });
    if (adopt(d)) { setEnding(false); showToast('Session ended'); }
  }
  async function saveRecap() {
    const d = await api(`/api/sessions/${id}/recap`, { method: 'PATCH', body: JSON.stringify({ recap }) });
    if (adopt(d)) showToast('Recap saved');
  }
  async function reopen() {
    const d = await api(`/api/sessions/${id}/reopen`, { method: 'POST' });
    adopt(d);
  }

  return (
    <>
      <nav style={S.rail} aria-label="Beats">
        <div style={S.row}>
          <button className="btn btn-muted btn-sm" onClick={backToPrep}>← Prep</button>
          <span style={S.badge(STATUS_COLOR[session.status])}>{session.status}</span>
        </div>
        <div style={{ fontWeight: 700 }}>#{session.number} {session.title}</div>
        <div style={S.dim}>{session.startedAt ? `started ${clock(session.startedAt)} · ` : ''}{p.done} of {p.total} beats done</div>
        {session.beats.map((b, i) => (
          <div key={b.beatId} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 6, borderRadius: 4, border: `1px solid ${b.beatId === currentId ? 'var(--cyan)' : 'transparent'}`, background: b.beatId === currentId ? 'var(--panel2)' : 'transparent' }}>
            <input type="checkbox" checked={!!b.done} onChange={() => toggle(b)} aria-label={`Done: ${b.title || 'beat ' + (i + 1)}`} />
            <button onClick={() => setCurrentId(b.beatId)} style={{ background: 'none', border: 'none', color: b.done ? 'var(--muted-text)' : 'var(--text)', textDecoration: b.done ? 'line-through' : 'none', textAlign: 'left', cursor: 'pointer', padding: 0, fontSize: 13 }}>
              {i + 1} · {b.title || beatKind(b.kind).label}{b.improvised ? ' ✎' : ''}
            </button>
          </div>
        ))}
        {session.status === 'live' && <button className="btn btn-cyan btn-sm" onClick={improvise}>+ Improvised beat</button>}
      </nav>

      <main style={S.main}>
        {current ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={S.row}>
              <span style={S.badge(beatKind(current.kind).color)}>{beatKind(current.kind).label}</span>
              {current.gmOnly && <span style={{ ...S.badge('var(--danger)'), border: 'none' }}>GM only</span>}
            </div>
            <h2 style={{ margin: 0, fontSize: 26 }}>{current.title || beatKind(current.kind).label}</h2>
            {current.body && <div style={{ fontSize: 15, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{current.body}</div>}
            {current.enemies.length > 0 && (
              <div style={S.row}>{current.enemies.map((e, i) => <span key={i} style={S.chip}>{e.name} ×{e.count}{e.budget ? <span style={S.dim}>· {e.budget}</span> : null}</span>)}</div>
            )}
            {(current.mapName || current.cueName) && (
              <div style={S.dim}>{current.mapName ? `Map: ${current.mapName}` : ''}{current.mapName && current.cueName ? ' · ' : ''}{current.cueName ? `Cue: ${current.cueName}` : ''}</div>
            )}
          </div>
        ) : <div style={S.dim}>No beats in this session.</div>}

        {current && current.rewards.length > 0 && (
          <div className="panel" style={{ borderColor: 'var(--gold)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ ...S.label, color: 'var(--gold)' }}>Hand out now</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
              {current.rewards.map(r => <GiveCard key={r.rewardId} reward={r} players={players} busy={busy || session.status === 'done'} onGive={uidv => give(r, uidv)} />)}
            </div>
          </div>
        )}

        {session.status === 'live' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label className="field-label" htmlFor="script-note">Quick note</label>
            <div style={S.row}>
              <input id="script-note" className="fi" style={{ flex: 1, minWidth: 200 }} value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') logNote(); }} placeholder="Who did what — it lands in the log with a time" />
              <button className="btn btn-cyan" onClick={logNote}>Log</button>
            </div>
          </div>
        )}

        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={S.label}>Recap</div>
          <textarea className="fi" rows={4} value={recap} onChange={e => setRecap(e.target.value)} placeholder="What happened and what carries forward. Shows on the next session's prep page." aria-label="Recap" />
          <div style={S.row}>
            {session.status === 'live' && !ending && <button className="btn btn-danger" onClick={() => setEnding(true)}>End session</button>}
            {session.status === 'live' && ending && (<>
              <span style={S.dim}>End now and save this recap?</span>
              <button className="btn btn-danger" onClick={end}>Yes, end it</button>
              <button className="btn btn-muted" onClick={() => setEnding(false)}>Cancel</button>
            </>)}
            {session.status === 'done' && (<>
              <button className="btn btn-success btn-sm" onClick={saveRecap}>Save recap</button>
              <button className="btn btn-muted btn-sm" onClick={reopen}>Reopen session</button>
            </>)}
          </div>
        </div>
      </main>

      <aside style={S.side}>
        <div className="panel admin" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 640, overflowY: 'auto' }}>
          <div style={S.label}>Session log</div>
          {(session.log || []).length === 0 && <div style={S.dim}>Nothing logged yet.</div>}
          {[...(session.log || [])].reverse().map((l, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: 1.4 }}>
              <span style={{ fontFamily: "'Courier New', monospace", color: 'var(--muted-text)' }}>{clock(l.at)}</span>
              <span style={{ color: l.kind === 'give' ? 'var(--success)' : l.kind === 'note' ? 'var(--gold)' : 'var(--text)' }}>{l.text}</span>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}

function GiveCard({ reward, players, busy, onGive }) {
  const [pick, setPick] = useState('');
  const open = outstanding(reward, players);
  const nobody = reward.to === 'each' && recipients(players).length === 0;
  const done = !nobody && open.length === 0;
  const auto = AUTO_GIVE.has(reward.kind);
  const fixed = !['party', 'tbd', 'each'].includes(reward.to);
  const givenNames = (reward.given || []).map(g => playerLabel(players.find(p => String(p.userId) === String(g.userId))) || g.userId);
  return (
    <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 4, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <strong>{reward.qty > 1 ? `${reward.qty}× ` : ''}{reward.name}</strong>
      <span style={S.dim}>{REWARD_KINDS.find(k => k.id === reward.kind)?.label} · {recipientLabel(reward.to, players)}{!auto ? ' · hand over yourself' : ''}</span>
      {givenNames.length > 0 && <span style={{ fontSize: 12, color: 'var(--success)' }}>✓ {givenNames.join(', ')}</span>}
      {nobody ? <span style={S.dim}>No players with a character yet.</span>
        : done ? <span style={{ ...S.badge('var(--success)'), textAlign: 'center' }}>Given</span>
        : fixed ? <button className="btn btn-gold" disabled={busy} onClick={() => onGive(reward.to)}>{auto ? 'Give' : 'Mark given'}</button>
        : reward.to === 'each' ? (
          <div style={S.row}>{open.map(u => {
            const p = players.find(x => String(x.userId) === u);
            return <button key={u} className="btn btn-gold btn-sm" disabled={busy} onClick={() => onGive(u)}>{playerLabel(p)}</button>;
          })}</div>
        ) : (<>
          <select className="fi" value={pick} onChange={e => setPick(e.target.value)} aria-label={`Give ${reward.name} to`}>
            <option value="">Choose player…</option>
            {recipients(players).map(p => <option key={p.userId} value={String(p.userId)}>{playerLabel(p)}</option>)}
          </select>
          <button className="btn btn-gold" disabled={busy || !pick} onClick={() => onGive(pick)}>{auto ? 'Give' : 'Mark given'}</button>
        </>)}
    </div>
  );
}
