import { useCallback, useRef, useState } from 'react';
import { apiFetch } from '../api.js';
import { admitPings, PING_LIFE_MS } from './pings.js';

/**
 * usePings — pings everyone at the table sees. Your click draws at once and is posted;
 * other people's arrive by socket (instant) or by the poll (fallback), deduped by pingId.
 */
export default function usePings(tableId, token, by) {
  const [pings, setPings] = useState([]);
  const seen = useRef(new Map());
  const draw = useCallback((list) => {
    if (!list.length) return;
    setPings(p => [...p, ...list]);
    const ids = new Set(list.map(x => x.id));
    setTimeout(() => setPings(p => p.filter(x => !ids.has(x.id))), PING_LIFE_MS);
  }, []);
  const receive = useCallback((incoming) => draw(admitPings(seen.current, incoming)), [draw]);
  const ping = useCallback(async (cell) => {
    const localId = 'local-' + Date.now();
    draw([{ id: localId, col: cell.col, row: cell.row, by, gm: false }]);
    const d = await apiFetch(`/api/tables/${tableId}/ping`, { method: 'POST', body: JSON.stringify({ col: cell.col, row: cell.row, by }) }, token);
    if (d && d.pingId) seen.current.set(d.pingId, Date.now());   // our own ping must not come back off the poll
  }, [tableId, token, by, draw]);
  return { pings, ping, receive };
}
