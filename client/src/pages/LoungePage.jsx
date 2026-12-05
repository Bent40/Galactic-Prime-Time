import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api.js';
import LoginOverlay from '../components/shared/LoginOverlay.jsx';
import Toast, { useToast } from '../components/shared/Toast.jsx';
import useTableSocket from '../table/useTableSocket.js';
import { DISTRICTS, LOUNGE_MODULES, artFor, moduleById, nextStep, raised } from '../lounge/catalog.js';
import '../lounge/lounge.css';

/**
 * /lounge — the party's floating island (§20). Built 2026-12-05 from the approved mockup.
 *
 * Players: see the island, pick a plot, DEPOSIT Upgrade Tokens from their own sheet into
 * the party pool, and press Build, which spends from the pool (owner's pick). Every
 * screen watching the island sees a module beamed into place when it is built.
 * GM: `/lounge?table=<id>` with the admin token — open the gate, set the pool, set levels.
 */
function readPlayer() {
  const token = localStorage.getItem('token'); if (!token) return null;
  return { token, username: localStorage.getItem('username') };
}
const BEAM_MS = 2600;
// The island map is switched off while its art is redone (owner, 2026-12-05): the page shows
// the upgrades as a list instead. Set back to true to bring the map back; nothing else changes.
const SHOW_MAP = false;

export default function LoungePage() {
  const [params] = useSearchParams();
  const gmTable = params.get('table');
  const adminToken = localStorage.getItem('adminToken');
  const isGm = !!(gmTable && adminToken);
  const [player, setPlayer] = useState(readPlayer);
  const token = isGm ? adminToken : player?.token;

  const [tableId, setTableId] = useState(gmTable || localStorage.getItem('tableId') || '');
  const [tables, setTables] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState('plaza');
  const [beams, setBeams] = useState([]);
  const [deposit, setDeposit] = useState(1);
  const [busy, setBusy] = useState(false);
  const [islandOk, setIslandOk] = useState(true);
  const [toast, showToast] = useToast();
  const prev = useRef(null);

  // which table: the GM names it; a player uses the one they sit at
  useEffect(() => {
    if (isGm || !token) return;
    apiFetch('/api/tables/mine', {}, token).then(d => {
      if (!Array.isArray(d)) { setTables([]); return; }
      setTables(d);
      if (d.length && !d.some(t => String(t._id) === tableId)) setTableId(String(d[0]._id));
    });
  }, [token, isGm]);

  const load = useCallback(async () => {
    if (!tableId || !token) return;
    const d = await apiFetch(`/api/lounge/${tableId}`, {}, token);
    if (!d || d.error) { setError(d?.error || 'Could not load the Lounge'); return; }
    setError(''); accept(d);
  }, [tableId, token]);

  // every new snapshot: beam in whatever went up since the last one
  function accept(d) {
    const up = raised(prev.current, d.levels);
    prev.current = d.levels;
    setData(d);
    if (up.length) {
      const now = Date.now();
      setBeams(b => [...b, ...up.map(u => ({ ...u, key: `${u.id}-${u.to}-${now}` }))]);
      setTimeout(() => setBeams(b => b.filter(x => !up.some(u => `${u.id}-${u.to}-${now}` === x.key))), BEAM_MS);
    }
  }

  useEffect(() => { load(); }, [load]);
  const connected = useTableSocket(tableId, token, { onTable: (e) => { if (e?.event === 'lounge') load(); } });
  useEffect(() => { const iv = setInterval(load, connected ? 30000 : 8000); return () => clearInterval(iv); }, [load, connected]);

  async function post(path, body, okMsg) {
    setBusy(true);
    try {
      const d = await apiFetch(`/api/lounge/${tableId}${path}`, { method: path ? 'POST' : 'PATCH', body: JSON.stringify(body) }, token);
      if (!d || d.error) { showToast(d?.error || 'That did not work', 'err'); return; }
      accept(d); if (okMsg) showToast(okMsg(d));
    } finally { setBusy(false); }
  }
  const build = (m, step) => post('/build', { moduleId: m.id }, () => `${m.name} → L${step.level}`);
  const doDeposit = () => post('/deposit', { amount: Number(deposit) }, (d) => `Deposited ${deposit} UT. Pool: ${d.pool}`);
  const gmSet = (body) => post('', body);

  const levels = data?.levels || {};
  const sel = moduleById(picked) || LOUNGE_MODULES[0];
  const selLevel = levels[sel.id] || 0;
  const step = nextStep(sel, selLevel);
  const beaming = useMemo(() => new Map(beams.map(b => [b.id, b])), [beams]);

  if (!isGm && !player) return <LoginOverlay onLogin={() => setPlayer(readPlayer())} />;

  return (
    <div className="lounge-page">
      <Toast toast={toast} />
      <header className="lounge-top">
        <div>
          <div className="lounge-kicker">{data?.name || 'The Lounge'}{isGm ? ' · GM' : ''}</div>
          <h1 className="lounge-title">The Lounge</h1>
        </div>
        <div className="lounge-top-right">
          <span className={`lounge-dot ${connected ? 'on' : ''}`} title={connected ? 'Live' : 'Polling'} />
          <span className="lounge-pool">Party pool <b>{data?.pool ?? '—'} UT</b></span>
          {!isGm && <Link className="btn btn-cyan btn-sm" to="/">Sheet</Link>}
        </div>
      </header>

      {!isGm && tables && tables.length === 0 && <p className="lounge-msg">You are not seated at a table yet. Ask the GM to seat you.</p>}
      {error && <p className="lounge-msg">{error}</p>}

      {data && (
        <div className="lounge-body">
          {!SHOW_MAP ? (
            <div className="lounge-map">
              {!data.open && !isGm && <p className="lounge-msg">The Lounge opens when the tutorial is cleared.</p>}
              <UpgradeList levels={levels} picked={picked} onPick={setPicked} />
            </div>
          ) : (
          <div className="lounge-map">
            <div className="lounge-island">
              {islandOk
                ? <img className="lounge-island-img" src="/lounge/island.jpg" alt="" onError={() => setIslandOk(false)} />
                : <IslandFallback />}
              {!data.open && !isGm && <div className="lounge-closed">The Lounge opens when the tutorial is cleared.</div>}
              {LOUNGE_MODULES.map(m => (
                <Plot key={m.id} m={m} level={levels[m.id] || 0} picked={picked === m.id}
                      beam={beaming.get(m.id)} onPick={() => setPicked(m.id)} />
              ))}
            </div>
          </div>
          )}

          <aside className="lounge-panel">
            <div className="lounge-district" style={{ color: DISTRICTS[sel.district].color }}>{DISTRICTS[sel.district].label}</div>
            <h2 className="lounge-name">{sel.name}</h2>
            <div className="lounge-status">
              {sel.id === 'door' ? 'Fixed. Always here.' : selLevel ? (sel.levels > 1 ? `Built · L${selLevel}` : 'Comes with the Lounge') : `Empty lot · ${sel.price} UT`}
            </div>
            {sel.text.map((t, i) => {
              const on = i + 1 <= selLevel, next = step && i + 1 === step.level;
              return (
                <div key={i} className={`lounge-level ${on ? 'on' : next ? 'next' : ''}`} style={{ borderColor: on || next ? DISTRICTS[sel.district].color : undefined }}>
                  <div className="lounge-level-head">{sel.levels > 1 ? `L${i + 1} · ${i === 0 ? (sel.price ? `${sel.price} UT unlock` : 'free') : i === 1 ? '5 UT' : '15 UT'}` : 'What it is'}{on ? ' · BUILT' : ''}</div>
                  <div>{t}</div>
                </div>
              );
            })}
            {step && (isGm || data.open) && (
              <button className="lounge-build" disabled={busy || (data.pool ?? 0) < step.cost}
                      onClick={() => build(sel, step)}>
                {step.level === 1 ? `Build for ${step.cost} UT` : `Upgrade to L${step.level} for ${step.cost} UT`}
                {(data.pool ?? 0) < step.cost ? ' · pool too low' : ''}
              </button>
            )}

            {!isGm && data.open && (
              <div className="lounge-deposit">
                <div className="lounge-deposit-head">Your sheet: <b>{data.ut ?? 0} UT</b></div>
                <label className="lounge-deposit-row">
                  <span>Deposit</span>
                  <input type="number" min="1" max={Math.max(1, data.ut || 0)} value={deposit} onChange={e => setDeposit(e.target.value)} />
                  <button className="btn btn-gold" disabled={busy || !(data.ut > 0)} onClick={doDeposit}>Into the pool</button>
                </label>
              </div>
            )}

            {isGm && <GmControls data={data} sel={sel} level={selLevel} busy={busy} onSet={gmSet} />}

            <div className="lounge-log">
              {(data.log || []).slice().reverse().slice(0, 6).map((e, i) => (
                <div key={i}>{e.kind === 'deposit' ? `${e.name || 'Someone'} deposited ${e.cost} UT`
                  : e.kind === 'gm' ? (e.moduleId ? `GM set ${moduleById(e.moduleId)?.name} to L${e.level}` : `GM set the pool to ${e.cost}`)
                  : `${e.name || 'Someone'} built ${moduleById(e.moduleId)?.name} L${e.level} (${e.cost} UT)`}</div>
              ))}
            </div>
            <p className="lounge-foot">Guide: Mycelius Chrom. House rules (§20): no entry during combat; every held loot box opens here, all at once; the cameras never stop.</p>
          </aside>
        </div>
      )}
    </div>
  );
}

function Plot({ m, level, picked, beam, onPick }) {
  const [artOk, setArtOk] = useState(true);
  const built = level > 0;
  const color = DISTRICTS[m.district].color;
  const tag = built ? (m.levels > 1 ? `L${level}` : '') : `${m.price} UT`;
  return (
    <button type="button" className={`plot ${built ? 'built' : 'lot'} ${built && !artOk ? 'lot no-art' : ''} ${built && artOk ? 'has-art' : ''} ${picked ? 'picked' : ''} ${beam ? 'beaming' : ''}`}
            style={{ left: `${m.x}%`, top: `${m.y}%`, '--c': color, zIndex: picked ? 60 : 2 + Math.round(m.y),
                           // a painted building stands on its own base point (ax/ay inside the art), not its middle
                           ...(built && artOk ? { width: `${m.w || 8.6}%`, '--ax': m.ax ?? 0.5, '--ay': m.ay ?? 0.9 } : {}) }}
            onClick={onPick} aria-label={`${m.name}, ${built ? (m.levels > 1 ? `level ${level}` : 'built') : `empty lot, ${m.price} UT`}`}>
      {beam && <span key={beam.key} className={`beam ${beam.from === 0 ? 'full' : 'up'}`} aria-hidden="true" />}
      {built && artOk
        ? <img key={beam?.key || 'still'} className="plot-art" src={artFor(m.id)} alt="" onError={() => setArtOk(false)} />
        : <span className="plot-card">{m.name}</span>}
      {(built && artOk) && <span className="plot-name">{m.name}</span>}
      {tag && <span className="plot-tag">{tag}</span>}
      {beam && <span key={`${beam.key}-ring`} className="beam-ring" aria-hidden="true" />}
    </button>
  );
}

// The map-less Lounge: every module grouped by district, one row each. Click a row to open
// it in the side panel, where Build / Upgrade / the GM controls already live.
function UpgradeList({ levels, picked, onPick }) {
  return (
    <div className="lounge-list">
      {Object.entries(DISTRICTS).map(([key, d]) => {
        const mods = LOUNGE_MODULES.filter(m => m.district === key);
        if (!mods.length) return null;
        return (
          <section key={key} className="lounge-list-group">
            <h3 className="lounge-list-head" style={{ color: d.color }}>{d.label}</h3>
            {mods.map(m => {
              const level = levels[m.id] || 0;
              const status = m.id === 'door' ? 'Fixed'
                : level ? (m.levels > 1 ? `L${level} / ${m.levels}` : 'Built')
                : `${m.price} UT`;
              return (
                <button key={m.id} type="button" className={`lounge-row ${level ? 'built' : ''} ${picked === m.id ? 'picked' : ''}`}
                        style={{ '--c': d.color }} onClick={() => onPick(m.id)}>
                  <span className="lounge-row-name">{m.name}</span>
                  <span className="lounge-row-status">{status}</span>
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function GmControls({ data, sel, level, busy, onSet }) {
  const [pool, setPool] = useState(data.pool ?? 0);
  useEffect(() => setPool(data.pool ?? 0), [data.pool]);
  return (
    <div className="lounge-gm">
      <button className={`btn ${data.open ? 'btn-danger' : 'btn-success'}`} disabled={busy} onClick={() => onSet({ open: !data.open })}>
        {data.open ? 'Close the Lounge' : 'Open the Lounge'}
      </button>
      <label className="lounge-deposit-row"><span>Pool</span>
        <input type="number" min="0" value={pool} onChange={e => setPool(e.target.value)} />
        <button className="btn btn-gold" disabled={busy} onClick={() => onSet({ pool: Number(pool) })}>Set</button>
      </label>
      {sel.levels > 1 || !sel.auto ? (
        <label className="lounge-deposit-row"><span>{sel.name}</span>
          <select value={level} onChange={e => onSet({ levels: { [sel.id]: Number(e.target.value) } })} disabled={busy}>
            {Array.from({ length: sel.levels + 1 }, (_, i) => i).filter(i => !(sel.auto && i === 0)).map(i => <option key={i} value={i}>{i === 0 ? 'Empty lot' : `L${i}`}</option>)}
          </select>
        </label>
      ) : null}
    </div>
  );
}

// Shown until the painted island is in client/public/lounge/island.jpg.
function IslandFallback() {
  return (
    <svg className="lounge-island-img" viewBox="0 0 1536 1024" aria-hidden="true">
      <rect width="1536" height="1024" fill="#070b18" />
      <path d="M230 700 C420 790 900 860 1290 760 L1150 900 L1060 870 L980 1000 L890 900 L790 1020 L700 910 L600 960 L540 860 L420 900 L370 820 Z" fill="#2b2433" />
      <path d="M170 420 C230 230 520 130 780 140 C1100 150 1370 250 1430 470 C1470 640 1310 790 1050 830 C820 860 520 856 340 790 C160 730 120 570 170 420 Z" fill="#1f3a2c" stroke="#3c6b4f" strokeWidth="6" />
      <circle cx="768" cy="500" r="90" fill="#2c3d55" stroke="#e0b44c" strokeWidth="4" />
    </svg>
  );
}
