import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api.js';
import LoginOverlay from '../components/shared/LoginOverlay.jsx';
import Toast, { useToast } from '../components/shared/Toast.jsx';
import CombatClock from '../table/CombatClock.jsx';
import EnemyStatline from '../table/EnemyStatline.jsx';
import { PART_CONDITIONS, stepCondition, clearCondition, partEffects, condClass } from '../table/partConditions.js';
import HexBoard from '../table/HexBoard.jsx';
import SoundPlayer from '../table/SoundPlayer.jsx';
import DiceTray from '../table/DiceTray.jsx';
import TableChat from '../table/TableChat.jsx';
import useTablePoll from '../table/useTablePoll.js';
import useTableSocket from '../table/useTableSocket.js';
import usePings from '../table/usePings.js';
import { brushFog, BRUSH_SIZES } from '../table/pings.js';
import TranscriptionBooth from '../table/TranscriptionBooth.jsx';
import { FX_TYPES, FX_STYLE } from '../table/FxLayer.jsx';
import { moveCost, key, boardSize, centre } from '../table/hex.js';
import { effectiveMaxHp } from '../constants.js';
import { defeatedTokens, placeCells, packNames } from '../table/combat.js';

/**
 * /gm/:tableId — the GM's table. Same board as the players, plus: every token drags,
 * hide/reveal, add tokens from the enemy library or the seated players, per-part HP
 * (an enemy token's own parts; a player's through the sheet), conditions, the fog
 * brush, visual effects by damage type, the sound cues, GM-only dice, the Clock.
 */
const TIER_COLOR = { mob: '#ff2255', elite: '#00d4ff', boss: '#d9bb63', legendary: '#bd7cff', player: '#00d4ff' };
const initials = (n) => n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

export default function GmTablePage() {
  const { tableId } = useParams();
  const [auth, setAuth] = useState(() => { const t = localStorage.getItem('adminToken'); return t ? { token: t, username: localStorage.getItem('adminUsername') } : null; });
  const [toast, showToast] = useToast();
  const [tool, setTool] = useState('move');
  const [fxType, setFxType] = useState('Bleed');
  const [selected, setSelected] = useState(null);
  const [fogMode, setFogMode] = useState('reveal');   // the brush reveals or hides
  const [fogSize, setFogSize] = useState(2);          // brush radius in hexes (0 = one hex)
  const [tracker, setTracker] = useState(null);
  const [table, setTable] = useState(null);       // full table incl. maps (no images)
  const [enemies, setEnemies] = useState([]);
  const [players, setPlayers] = useState([]);
  const [playerSheets, setPlayerSheets] = useState({});   // userId → state (for player tokens' parts)
  const [rolled, setRolled] = useState([]);
  const [addFilter, setAddFilter] = useState('');
  const [condText, setCondText] = useState('');
  const [condPick, setCondPick] = useState('Bleeding');   // the condition a part's + adds
  const [amount, setAmount] = useState(1);       // what one −/+ on a part moves
  const [packSize, setPackSize] = useState(1);   // how many of an enemy one click places
  const [placeHidden, setPlaceHidden] = useState(true);
  const [placing, setPlacing] = useState(null);  // { kind: 'enemy', en } | { kind: 'player', p } waiting for a hex
  const [armed, setArmed] = useState(null);     // a removal waiting for its second click: a tokenId, or 'defeated'
  const [ability, setAbility] = useState('');   // fx tool: an ability name makes the click a 'use skill' (announced + inferred type)

  const [focusReq, setFocusReq] = useState(null);   // centre the board on a token picked from the list
  const [fitReq, setFitReq] = useState(0);           // "Fit all"
  const [chatKey, setChatKey] = useState(0);
  const [recKey, setRecKey] = useState(0);          // bumps on transcription events
  const [boothOpen, setBoothOpen] = useState(false); // the booth stays MOUNTED when closed, so the GM's own mic keeps recording
  const [socketOn, setSocketOn] = useState(false);
  const { live, error, image, clock, refresh, patchLocal } = useTablePoll(tableId, auth?.token, socketOn ? 15000 : 2000);
  const map = live?.map;
  const { pings, ping, receive: receivePings } = usePings(tableId, auth?.token, 'GM');
  useEffect(() => { receivePings(live?.pings || []); }, [live?.pings, receivePings]);
  const gmUserId = useMemo(() => { try { return JSON.parse(atob((auth?.token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).userId || ''; } catch { return ''; } }, [auth?.token]);
  const loadTracker = () => auth && apiFetch('/api/tracker', {}, auth.token).then(d => { if (d && !d.error) setTracker(d); });
  const loadTable = () => auth && apiFetch(`/api/tables/${tableId}`, {}, auth.token).then(d => { if (d && !d.error) setTable(d); });
  const connected = useTableSocket(tableId, auth?.token, {
    onTable: (e) => { if (e?.event === 'ping') { if (e.ping) receivePings([e.ping]); return; } refresh(); if (/map|cues|seats|table/.test(e.event)) loadTable(); if (/transcri/.test(e.event)) setRecKey(k => k + 1); },
    onTracker: () => loadTracker(),
    onChat: () => setChatKey(k => k + 1),
  });
  useEffect(() => setSocketOn(connected), [connected]);

  useEffect(() => {
    if (!auth) return;
    const load = () => { loadTable(); loadTracker(); };
    load();
    apiFetch('/api/enemies', {}, auth.token).then(d => { if (Array.isArray(d)) setEnemies(d); });
    apiFetch('/api/admin/players', {}, auth.token).then(d => { if (Array.isArray(d)) setPlayers(d.filter(p => !p.isAdmin)); });
    const iv = setInterval(load, socketOn ? 20000 : 5000); return () => clearInterval(iv);
  }, [auth, tableId, socketOn]);

  // A token whose centre is outside the map picture cannot be seen at the default zoom.
  const offMap = useMemo(() => {
    if (!map) return new Set();
    const sz = boardSize(map);
    return new Set(map.tokens.filter(t => { const p = centre(t.col, t.row, map.grid); return p.x < 0 || p.y < 0 || p.x > sz.width || p.y > sz.height; }).map(t => t.tokenId));
  }, [map]);
  function pickFromList(t) { setSelected(t.tokenId); if (offMap.has(t.tokenId)) setFitReq(n => n + 1); else setFocusReq({ col: t.col, row: t.row, n: Date.now() }); }
  const selToken = useMemo(() => map?.tokens.find(t => t.tokenId === selected) || null, [map, selected]);
  // A player token's parts come from the sheet. This used to refetch EVERY player's whole
  // sheet (skills joined from the library) on every map change — each token drag — which
  // queued behind the GM's own clicks. Now: when the set of player tokens changes, and
  // every 10 s after that so the player's own HP edits still show up.
  const playerIds = map ? map.tokens.filter(t => t.kind === 'player').map(t => t.refId).sort().join(',') : '';
  useEffect(() => {
    if (!auth || !playerIds) return;
    const load = () => playerIds.split(',').forEach(uid => apiFetch(`/api/admin/players/${uid}`, {}, auth.token).then(d => { if (d && d.state) setPlayerSheets(s => ({ ...s, [uid]: d.state })); }));
    load(); const iv = setInterval(load, 10000); return () => clearInterval(iv);
  }, [auth, playerIds]);

  // ── token verbs ──────────────────────────────────────────────────────────
  const mapPath = () => `/api/tables/${tableId}/maps/${map._id}`;
  // Hiding or revealing a token hides or reveals its row on the players' Clock too.
  async function setHidden(tok, hidden) {
    await patchToken(tok, { hidden });
    const row = (tracker?.entries || []).find(e => e.tokenId === tok.tokenId);
    if (row && row.hidden !== hidden) apiFetch(`/api/tracker/entries/${row.entryId}`, { method: 'PATCH', body: JSON.stringify({ hidden }) }, auth.token).then(t => { if (t && !t.error) setTracker(t); });
  }
  async function patchToken(tok, body) {
    patchLocal(l => ({ ...l, map: { ...l.map, tokens: l.map.tokens.map(t => t.tokenId === tok.tokenId ? { ...t, ...body } : t) } }));
    const d = await apiFetch(`${mapPath()}/tokens/${tok.tokenId}`, { method: 'PATCH', body: JSON.stringify(body) }, auth.token);
    if (d.error) { showToast(d.error, 'err'); refresh(); }
  }
  async function moveToken(tok, cell, dist) { await patchToken(tok, cell); if (dist) showToast(`${tok.name}: ${dist} space${dist > 1 ? 's' : ''} — ${moveCost(dist).label}`); }
  // Removal is click-twice, not window.confirm: a browser that was told to "prevent
  // additional dialogs" makes confirm() return false silently, and the button does nothing.
  // The token leaves the board at once (optimistic) and comes back only if the server refuses.
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(null), 3000); return () => clearTimeout(t); }, [armed]);
  async function removeTokens(ids, label) {
    if (!ids.length) return;
    const drop = new Set(ids);
    setArmed(null);
    if (drop.has(selected)) setSelected(null);
    patchLocal(l => ({ ...l, map: { ...l.map, tokens: l.map.tokens.filter(t => !drop.has(t.tokenId)) } }));
    const d = await apiFetch(`${mapPath()}/tokens/remove`, { method: 'POST', body: JSON.stringify({ tokenIds: ids }) }, auth.token);
    if (d.error) showToast(d.error, 'err'); else showToast(`Removed ${label}`);
    // A token that leaves the map leaves the Clock too.
    if (!d.error && (tracker?.entries || []).some(e => drop.has(e.tokenId))) apiFetch('/api/tracker/entries/remove', { method: 'POST', body: JSON.stringify({ tokenIds: ids }) }, auth.token).then(t => { if (t && !t.error) setTracker(t); });
    refresh();
  }
  function removeToken(tok) {
    if (armed !== tok.tokenId) return setArmed(tok.tokenId);
    removeTokens([tok.tokenId], tok.name);
  }
  // Delete / Backspace removes the selected token (press twice), unless you are typing.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return;
      const tok = map?.tokens.find(t => t.tokenId === selected);
      if (!tok) return;
      e.preventDefault(); removeToken(tok);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  // Put the server's new token on the board at once, instead of waiting for the next poll.
  function placeLocal(toks) {
    patchLocal(l => { const have = new Set(l.map.tokens.map(t => t.tokenId)); return { ...l, map: { ...l.map, tokens: [...l.map.tokens, ...toks.filter(t => !have.has(t.tokenId))] } }; });
    if (toks.length === 1) setSelected(toks[0].tokenId);
    refresh();
  }
  // Adding is two clicks: pick who in the left panel, then click the hex. A pack lands
  // on the clicked hex and the free hexes around it, in ONE request (one save).
  function startPlacing(item) { setPlacing(item); setTool('place'); }
  async function placeAt(cell) {
    if (!placing || !map) return;
    if (placing.kind === 'player') {
      const p = placing.p;
      if (map.tokens.some(t => t.kind === 'player' && t.refId === String(p.userId))) { setPlacing(null); setTool('move'); return showToast(`${p.characterName || p.username} is already on the map`, 'err'); }
      const name = p.characterName || p.username;
      const body = { kind: 'player', refId: String(p.userId), name, label: initials(name), color: '#00d4ff', tier: 'player', size: p.size || 'Medium', ...cell, hidden: false };
      setPlacing(null); setTool('move');
      const d = await apiFetch(`${mapPath()}/tokens`, { method: 'POST', body: JSON.stringify(body) }, auth.token);
      if (d.error) showToast(d.error, 'err'); else placeLocal([d]);
      return;
    }
    const en = placing.en;
    const count = Math.max(1, Math.min(50, Math.floor(Number(packSize)) || 1));
    const parts = (en.bodyParts || []).map(p => ({ name: p.name, maxHp: p.maxHp, currentHp: p.maxHp, lethal: /head|torso/i.test(p.name) }));
    const names = packNames(en.name, count, map.tokens.filter(t => t.refId === String(en._id)));
    const cells = placeCells(cell, count, map.grid, map.tokens);
    const tokens = cells.map((c, i) => ({ kind: 'enemy', refId: String(en._id), name: names[i], label: en.tier === 'mob' ? '●' : initials(en.name),
      color: en.color || TIER_COLOR[en.tier] || '#ff2255', tier: en.tier || 'mob', size: en.size || 'Medium', ...c, hidden: placeHidden, parts }));
    const d = await apiFetch(`${mapPath()}/tokens`, { method: 'POST', body: JSON.stringify({ tokens }) }, auth.token);
    if (d.error) return showToast(d.error, 'err');
    placeLocal(d.tokens);
    showToast(`${count > 1 ? count + ' × ' : ''}${en.name} placed${placeHidden ? ' (hidden)' : ''} — click again for more, Esc to stop`);
  }
  useEffect(() => {
    if (!placing) return;
    const onKey = (e) => { if (e.key === 'Escape') { setPlacing(null); setTool('move'); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [placing]);
  useEffect(() => { if (tool !== 'place') setPlacing(null); }, [tool]);
  async function damagePart(tok, part, delta) {
    if (tok.kind === 'player') {
      const d = await apiFetch(`/api/admin/players/${tok.refId}/parts/${part.id ?? part.name}`, { method: 'PATCH', body: JSON.stringify({ delta }) }, auth.token);
      if (d.error) showToast(d.error, 'err'); else setPlayerSheets(s => ({ ...s, [tok.refId]: { ...s[tok.refId], bodyParts: (s[tok.refId]?.bodyParts || []).map(p => (p.id === part.id ? { ...p, currentHp: d.part.currentHp } : p)) } }));
    } else {
      const parts = tok.parts.map(p => p.name === part.name ? { ...p, currentHp: Math.max(0, Math.min(p.maxHp, p.currentHp + delta)) } : p);
      await patchToken(tok, { parts });
    }
  }
  // §8.2 tiers on ONE part. A player's goes to the sheet (the part route stamps gmAt, so a
  // stale autosave cannot undo it); an enemy's to the token's own part.
  async function setPartConditions(tok, part, conditions) {
    if (tok.kind === 'player') {
      setPlayerSheets(s => ({ ...s, [tok.refId]: { ...s[tok.refId], bodyParts: (s[tok.refId]?.bodyParts || []).map(p => (p.id === part.id ? { ...p, conditions } : p)) } }));
      const d = await apiFetch(`/api/admin/players/${tok.refId}/parts/${part.id ?? part.name}`, { method: 'PATCH', body: JSON.stringify({ conditions }) }, auth.token);
      if (d.error) showToast(d.error, 'err');
      else setPlayerSheets(s => ({ ...s, [tok.refId]: { ...s[tok.refId], bodyParts: (s[tok.refId]?.bodyParts || []).map(p => (p.id === part.id ? { ...p, conditions: d.part.conditions } : p)) } }));
    } else {
      await patchToken(tok, { parts: tok.parts.map(p => (p.name === part.name ? { ...p, conditions } : p)) });
    }
  }
  const stepPart = (tok, part, text, delta) => setPartConditions(tok, part, stepCondition(part.conditions, text, delta));
  const clearPart = (tok, part, text) => setPartConditions(tok, part, clearCondition(part.conditions, text));
  async function toggleCondition(tok, text, add) {
    const conditions = add ? [...(tok.conditions || []), text] : (tok.conditions || []).filter(c => c !== text);
    await patchToken(tok, { conditions });
  }

  // ── fog / fx / ping ───────────────────────────────────────────────────────
  const fogTimer = useMemo(() => ({ t: null, keys: new Set() }), []);
  function fogPaint(keys) {
    if (!map) return;
    const { revealed, changed } = brushFog(map.revealed, keys, fogMode);
    if (!changed) return;
    patchLocal(l => ({ ...l, map: { ...l.map, revealed } }));
    clearTimeout(fogTimer.t);
    fogTimer.t = setTimeout(() => apiFetch(`${mapPath()}`, { method: 'PATCH', body: JSON.stringify({ revealed }) }, auth.token).then(d => d.error && showToast(d.error, 'err')), 400);
  }
  async function setFog(on) { const d = await apiFetch(`${mapPath()}`, { method: 'PATCH', body: JSON.stringify(on === 'reset' ? { revealed: [] } : { fogEnabled: on }) }, auth.token); if (d.error) showToast(d.error, 'err'); else refresh(); }
  async function fireFx(cell, tok) {
    if (ability.trim()) {
      const body = { name: ability.trim(), actorTokenId: selToken?.tokenId, type: fxType === 'auto' ? undefined : fxType, ...(tok ? { targetTokenId: tok.tokenId } : { to: cell }) };
      const d = await apiFetch(`/api/tables/${tableId}/use-skill`, { method: 'POST', body: JSON.stringify(body) }, auth.token);
      if (d.error) showToast(d.error, 'err'); else { refresh(); if (d.message) setRolled(r => [...r, d.message]); }
      return;
    }
    const from = selToken && selToken !== tok ? { col: selToken.col, row: selToken.row } : null;
    const body = { type: fxType, to: cell, from, label: tok ? `${fxType} → ${tok.name}` : fxType };
    const d = await apiFetch(`/api/tables/${tableId}/fx`, { method: 'POST', body: JSON.stringify(body) }, auth.token);
    if (d.error) showToast(d.error, 'err'); else refresh();
  }

  // ── sound / clock / maps ──────────────────────────────────────────────────
  async function playCue(cueId) { const d = await apiFetch(`/api/tables/${tableId}/sound`, { method: 'POST', body: JSON.stringify(cueId ? { cueId } : { stop: true }) }, auth.token); if (d.error) showToast(d.error, 'err'); else refresh(); }
  async function clockStep(verb) { const d = await apiFetch(`/api/tracker/${verb}`, { method: 'PATCH' }, auth.token); if (!d.error) setTracker(d); }
  async function goLive(mapId) { const d = await apiFetch(`/api/tables/${tableId}`, { method: 'PATCH', body: JSON.stringify({ activeMapId: mapId }) }, auth.token); if (d.error) showToast(d.error, 'err'); else { setSelected(null); refresh(); } }

  if (!auth) return <LoginOverlay onLogin={a => setAuth(a)} isAdmin={true} />;

  const selParts = selToken ? (selToken.kind === 'player' ? (playerSheets[selToken.refId]?.bodyParts || []).map(p => ({ ...p, maxHp: effectiveMaxHp(p, playerSheets[selToken.refId]) })) : selToken.parts) : [];
  const defeated = map ? defeatedTokens(map.tokens) : [];
  const amt = Math.max(1, Math.min(999, Math.floor(Number(amount)) || 1));
  const filteredEnemies = enemies.filter(e => !addFilter || e.name.toLowerCase().includes(addFilter.toLowerCase()));

  return (
    <div className="tablepage gm">
      <header className="topbar admin table-top">
        <div className="topbar-title admin" style={{ fontSize: 13 }}>GM · {live?.name || table?.name || 'Table'}</div>
        <select className="fi" value={live?.activeMapId ? String(live.activeMapId) : ''} onChange={e => goLive(e.target.value || null)} style={{ width: 'auto' }} title="Which map is live">
          <option value="">— no map live —</option>
          {(table?.maps || []).map(m => <option key={m._id} value={m._id}>{m.name}</option>)}
        </select>
        <div className="clock-ctl">
          <button className="btn btn-muted btn-xs" type="button" onClick={() => clockStep('retreat')}>◀</button>
          <span className="lbl">Moment</span><b>{tracker?.currentMoment ?? '—'}</b>
          <button className="btn btn-cyan btn-xs" type="button" onClick={() => clockStep('advance')}>▶ advance</button>
        </div>
        <span className="spacer" />
        <SoundPlayer cue={live?.cue} sound={live?.sound} serverNow={clock.serverNow} syncedAt={clock.syncedAt} compact />
        <span className={`sync-dot${socketOn ? ' on' : ''}`} title={socketOn ? 'live (socket)' : 'polling every 2 s'} />
        <button type="button" className={`btn btn-xs ${boothOpen ? 'btn-cyan' : 'btn-muted'}`} aria-expanded={boothOpen} onClick={() => setBoothOpen(o => !o)}>🎙 Transcribe</button>
        <Link to="/admin" className="btn btn-muted btn-xs">Admin</Link>
        {error && <span className="table-err">{error}</span>}
      </header>
      <div className="table-railwrap">
        <div className="table-rail"><CombatClock tracker={tracker} tokens={map?.tokens || []} selected={selected} token={auth.token} onChange={setTracker} onSelectToken={id => { const t = map?.tokens.find(x => x.tokenId === id); if (t) pickFromList(t); }} showToast={showToast} /></div>
        {auth && <div className="booth-wrap" hidden={!boothOpen}>
          <TranscriptionBooth tableId={tableId} token={auth.token} seats={live?.seats || []} players={players} gmUserId={gmUserId} refreshKey={recKey} showToast={showToast} />
        </div>}
      </div>
      <div className="table-body">
        <aside className="table-side left">
          <h3>Sound cues</h3>
          {(live?.cues || []).length === 0 && <div className="hint">No cues. Add them in Admin → Tables.</div>}
          {(live?.cues || []).map(c => { const on = live.sound?.playing && live.sound.cueId === c.cueId; return (
            <button key={c.cueId} type="button" className={`cue${on ? ' on' : ''}`} onClick={() => playCue(c.cueId)}>
              <span className="cue-name">{on ? '▶ ' : ''}{c.name}</span><span className="cue-seg">{c.source === 'youtube' ? '▶yt' : '♪'} {fmt(c.start)}–{c.end ? fmt(c.end) : 'end'}{c.loop ? ' ⟳' : ''}</span>
            </button>); })}
          {live?.sound?.playing && <button type="button" className="btn btn-danger btn-sm" style={{ width: '100%', marginTop: 4 }} onClick={() => playCue(null)}>■ Stop</button>}

          <h3 style={{ marginTop: 14 }}>Add a token</h3>
          <div className="addlist">
            {players.map(p => <button key={p.userId} type="button" className={`add${placing?.p?.userId === p.userId ? ' on' : ''}`} onClick={() => startPlacing({ kind: 'player', p })} disabled={!map}><span className="sw" style={{ borderColor: '#00d4ff' }} />{p.characterName || p.username}</button>)}
          </div>
          <input className="fi" placeholder="filter enemies…" value={addFilter} onChange={e => setAddFilter(e.target.value)} style={{ margin: '6px 0' }} />
          <div className="packrow">
            <label htmlFor="pack-n">how many</label>
            <input id="pack-n" className="fi" type="number" min="1" max="50" value={packSize} onChange={e => setPackSize(e.target.value)} onFocus={e => e.target.select()} />
            <label className="chk"><input type="checkbox" checked={placeHidden} onChange={e => setPlaceHidden(e.target.checked)} /> hidden</label>
          </div>
          <div className="addlist tall">
            {filteredEnemies.map(en => <button key={en._id} type="button" className={`add${placing?.en?._id === en._id ? ' on' : ''}`} onClick={() => startPlacing({ kind: 'enemy', en })} disabled={!map}><span className="sw" style={{ borderColor: en.color || TIER_COLOR[en.tier] }} />{en.name} <small>{en.tier}</small></button>)}
          </div>
        </aside>

        <main className="table-map">
          {map ? (
            <>
              <div className="board-tools" role="toolbar">
                {['move', 'measure', 'fog', 'ping', 'fx'].map(t => <button key={t} type="button" className={`tool${tool === t ? ' on' : ''}`} onClick={() => setTool(t)}>{t}</button>)}
                <button type="button" className="tool" onClick={() => setFitReq(n => n + 1)} title="Zoom out until the whole map and every token fit">fit all</button>
                {tool === 'fog' && <>
                  <span className="sep" />
                  <button type="button" className="tool" onClick={() => setFog(!map.fogEnabled)}>{map.fogEnabled ? 'fog: on' : 'fog: off'}</button>
                  <button type="button" className="tool" onClick={() => setFog('reset')} disabled={!map.fogEnabled}>cover all</button>
                  <span className="sep" />
                  {['reveal', 'hide'].map(m => <button key={m} type="button" className={`tool${fogMode === m ? ' on' : ''}`} onClick={() => setFogMode(m)} title={m === 'hide' ? 'Paint fog back over revealed hexes' : 'Paint to reveal hexes'}>{m}</button>)}
                  <span className="sep" />
                  {BRUSH_SIZES.map(n => <button key={n} type="button" className={`tool${fogSize === n ? ' on' : ''}`} onClick={() => setFogSize(n)} title={n ? `Brush radius ${n} hexes` : 'One hex at a time'}>{n === 0 ? '1 hex' : `r${n}`}</button>)}
                </>}
                {tool === 'fx' && <>
                  <span className="sep" />
                  {FX_TYPES.map(t => <button key={t} type="button" className={`tool fxpick${fxType === t ? ' on' : ''}`} style={{ color: FX_STYLE[t].color }} onClick={() => setFxType(t)}>{t}</button>)}
                  <button type="button" className={`tool fxpick${fxType === 'auto' ? ' on' : ''}`} onClick={() => setFxType('auto')} title="infer the type from the ability's name">auto</button>
                  <input className="fi" placeholder="ability name (announces it)" value={ability} onChange={e => setAbility(e.target.value)} style={{ width: 170, padding: '3px 6px', fontSize: 11 }} />
                </>}
              </div>
              <HexBoard map={map} image={image} role="gm" selectedId={selected} tool={tool} live={String(map._id) === String(live.activeMapId)}
                        onSelect={t => setSelected(t.tokenId)} onMoveToken={moveToken} onFogPaint={fogPaint} fogRadius={fogSize} onPing={ping} onFxTarget={fireFx} onPlace={placeAt} placeCount={placing?.kind === 'enemy' ? Math.max(1, Math.min(50, Math.floor(Number(packSize)) || 1)) : 1} pings={pings} fx={live.fx} focusRequest={focusReq} fitRequest={fitReq} />
              <div className="board-info">{tool === 'place' ? (placing ? `click a hex to place ${placing.kind === 'enemy' ? `${Math.max(1, Math.floor(Number(packSize)) || 1)} × ${placing.en.name}` : (placing.p.characterName || placing.p.username)} · Esc to stop` : 'pick who to add on the left') : tool === 'fx' ? (ability.trim() ? `click a target: ${selToken ? selToken.name + ' uses ' : ''}${ability.trim()} (${fxType === 'auto' ? 'type from the name' : fxType})` : `click a hex or token to land a ${fxType === 'auto' ? 'Skill' : fxType}${selToken ? ` from ${selToken.name}` : ''}`) : tool === 'fog' ? `paint to ${fogMode} (${fogSize ? 'radius ' + fogSize : 'one hex'})` : 'drag any token · wheel zooms · drag ground to pan'}</div>
            </>
          ) : <div className="table-empty small">Pick a map to put live.</div>}
        </main>

        <aside className="table-side right">
          {map && <>
            <h3 className="tokhead">Tokens on this map
              {defeated.length > 0 && <button type="button" className={`btn btn-xs ${armed === 'defeated' ? 'btn-danger' : 'btn-muted'}`}
                onClick={() => armed === 'defeated' ? removeTokens(defeated.map(t => t.tokenId), `${defeated.length} defeated`) : setArmed('defeated')}
                title={defeated.map(t => t.name).join(', ')}>{armed === 'defeated' ? `confirm: clear ${defeated.length}?` : `clear defeated (${defeated.length})`}</button>}
            </h3>
            {offMap.size > 0 && <div className="offmap-warn" role="status"><span>{offMap.size} token{offMap.size > 1 ? 's are' : ' is'} outside the map picture</span>
              <button type="button" onClick={() => { const t = map.tokens.find(x => offMap.has(x.tokenId)); if (t) setSelected(t.tokenId); setFitReq(n => n + 1); }}>Show</button></div>}
            <ul className="toklist">
              {map.tokens.map(t => {
                const torso = t.kind === 'player' ? (playerSheets[t.refId]?.bodyParts || []).find(p => /torso/i.test(p.name)) : null;
                const hp = t.kind === 'player' ? (torso && { ...torso, maxHp: effectiveMaxHp(torso, playerSheets[t.refId]) }) : (t.parts || []).find(p => p.lethal) || (t.parts || [])[0];
                return (
                  <li key={t.tokenId} className={`tokrow${t.hidden ? ' hid' : ''}${selected === t.tokenId ? ' sel' : ''}`}>
                    <button type="button" className="tokrow-main" onClick={() => pickFromList(t)} aria-label={`Select ${t.name}${t.hidden ? ' (hidden)' : ''}`}>
                      <span className="sw" style={{ borderColor: t.color }} />
                      <span className="nm">{t.name}<small>{t.kind}{offMap.has(t.tokenId) ? ' · off map' : ''}{defeated.includes(t) ? ' · down' : ''}</small></span>
                      {hp && <span className="hp">{hp.currentHp}/{hp.maxHp}</span>}
                    </button>
                    <button type="button" className={`eye${t.hidden ? ' hidden' : ''}`} onClick={() => setHidden(t, !t.hidden)} aria-label={`${t.hidden ? 'Reveal' : 'Hide'} ${t.name}`}>{t.hidden ? 'Reveal' : 'Hide'}</button>
                    <button type="button" className={`rm${armed === t.tokenId ? ' armed' : ''}`} onClick={() => removeToken(t)} aria-label={`Remove ${t.name}`} title={armed === t.tokenId ? 'Click again to remove' : 'Remove from the map'}>{armed === t.tokenId ? 'sure?' : '✕'}</button>
                  </li>);
              })}
              {map.tokens.length === 0 && <li className="hint">No tokens yet. Add them from the left.</li>}
            </ul>
          </>}
          {selToken ? (
            <div className="selbox">
              <h3>Selected</h3>
              <div className="sel-name">{selToken.name} <small>{selToken.size}{selToken.tier ? ' · ' + selToken.tier : ''}</small></div>
              <div className="sel-actions">
                <button type="button" className={`btn btn-xs ${selToken.hidden ? 'btn-gold' : 'btn-muted'}`} onClick={() => setHidden(selToken, !selToken.hidden)}>{selToken.hidden ? 'reveal' : 'hide'}</button>
                <button type="button" className="btn btn-danger btn-xs" onClick={() => removeToken(selToken)} title="Or press Delete twice">{armed === selToken.tokenId ? 'click again to remove' : 'remove'}</button>
              </div>
              {selToken.kind === 'enemy' && <EnemyStatline enemy={enemies.find(e => String(e._id) === String(selToken.refId))} />}
              <div className="amtrow">
                <label htmlFor="dmg-amt">amount</label>
                <input id="dmg-amt" className="fi" type="number" min="1" max="999" value={amount} onChange={e => setAmount(e.target.value)} onFocus={e => e.target.select()} />
                {[1, 2, 3, 5, 10].map(n => <button key={n} type="button" className={`tool${amt === n ? ' on' : ''}`} onClick={() => setAmount(n)}>{n}</button>)}
              </div>
              <div className="condpick" role="group" aria-label="Condition the + adds">
                {PART_CONDITIONS.map(c => <button key={c} type="button" className={`tool${condPick === c ? ' on' : ''}`} onClick={() => setCondPick(c)}>{c}</button>)}
              </div>
              <div className="partsbox">
                {selParts.map(p => { const fx = partEffects(p); return <div key={p.id ?? p.name} className={`part${p.lethal ? ' lethal' : ''}`}>
                  <div className="part-top">
                    <span>{p.name}</span>
                    <span className="pm"><button type="button" onClick={() => damagePart(selToken, p, -amt)} title={`deal ${amt}`}>−{amt > 1 ? amt : ''}</button><b>{p.currentHp}/{p.maxHp}</b><button type="button" onClick={() => damagePart(selToken, p, +amt)} title={`heal ${amt}`}>+{amt > 1 ? amt : ''}</button></span>
                    <button type="button" className="padd" onClick={() => stepPart(selToken, p, condPick, +1)} title={`Give ${p.name} ${condPick} (or raise it a tier)`}>+ {condPick}</button>
                  </div>
                  {(p.conditions || []).length > 0 && <div className="pconds">
                    {(p.conditions || []).map(c => <span key={c.id ?? c.text} className={`pcond ${condClass(c.text)}`}>
                      <b>{c.text} T{c.tier}</b>
                      <button type="button" onClick={() => stepPart(selToken, p, c.text, -1)} aria-label={`Lower ${c.text} on ${p.name}`}>−</button>
                      <button type="button" onClick={() => stepPart(selToken, p, c.text, +1)} aria-label={`Raise ${c.text} on ${p.name}`} disabled={c.tier >= 4}>+</button>
                      <button type="button" onClick={() => clearPart(selToken, p, c.text)} aria-label={`Clear ${c.text} from ${p.name}`}>×</button>
                    </span>)}
                  </div>}
                  {fx.length > 0 && <div className="peff">{fx.join(' · ')}</div>}
                </div>; })}
                {selParts.length === 0 && <div className="hint">No parts{selToken.kind === 'player' ? ' — loading the sheet' : ''}.</div>}
              </div>
              <div className="condrow">
                {(selToken.conditions || []).map(c => <button key={c} type="button" className="chip" onClick={() => toggleCondition(selToken, c, false)}>{c} ✕</button>)}
                <form onSubmit={e => { e.preventDefault(); if (condText.trim()) { toggleCondition(selToken, condText.trim(), true); setCondText(''); } }}>
                  <input className="fi" list="condlist" placeholder="+ whole-body condition (Shock T1…)" value={condText} onChange={e => setCondText(e.target.value)} />
                  <datalist id="condlist">{['Bleed', 'Crushed', 'Burn', 'Chill', 'Poison', 'Infected', 'Dissolution', 'Exposed', 'Prone', 'Slowed', 'Grappled', 'Shock'].flatMap(c => ['T1', 'T2', 'T3'].map(t => <option key={c + t} value={`${c} ${t}`} />))}</datalist>
                </form>
              </div>
            </div>
          ) : <div className="hint" style={{ marginBottom: 8 }}>Click a token to edit it. With a token selected, the fx tool fires from it.</div>}
          <h3>Dice</h3>
          <DiceTray tableId={tableId} token={auth.token} role="gm" actorName={selToken?.name} onRolled={m => setRolled(r => [...r, m])} showToast={showToast} />
          <h3 style={{ marginTop: 10 }}>Table talk</h3>
          <TableChat token={auth.token} role="gm" players={players.map(p => ({ userId: p.userId, displayName: p.characterName || p.username }))} injected={rolled} refreshKey={chatKey} pollMs={socketOn ? 20000 : 3000} />
        </aside>
      </div>
      <Toast toast={toast} />
    </div>
  );
}

function fmt(sec) { const s = Math.floor(sec || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
