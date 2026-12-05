/**
 * pings.js — shared pings and the fog brush, as pure functions (no React).
 *
 * A ping arrives from three places — your own click, the socket notification, and the
 * poll — and must be drawn exactly once. `admitPings` is the dedupe: it remembers every
 * pingId it has drawn and lets only new ones through.
 */
export const PING_LIFE_MS = 1300;     // how long one ping is drawn (matches the .ping animation)
const SEEN_KEEP_MS = 15_000;          // longer than the server's 4 s window, so a poll can't replay one

/** Returns the pings in `incoming` not seen before, and records them in `seen` (Map pingId → time). */
export function admitPings(seen, incoming, now = Date.now()) {
  for (const [id, t] of seen) if (now - t > SEEN_KEEP_MS) seen.delete(id);
  const fresh = [];
  for (const p of incoming || []) {
    if (!p || !p.pingId || seen.has(p.pingId)) continue;
    if (!Number.isFinite(p.col) || !Number.isFinite(p.row)) continue;
    seen.set(p.pingId, now);
    fresh.push({ id: p.pingId, col: p.col, row: p.row, by: p.by || '', gm: !!p.gm });
  }
  return fresh;
}

/** The fog brush. mode 'reveal' adds the cells, 'hide' removes them. */
export function brushFog(revealed, keys, mode = 'reveal') {
  const next = new Set(revealed || []); let changed = false;
  for (const k of keys) {
    if (mode === 'hide') { if (next.delete(k)) changed = true; }
    else if (!next.has(k)) { next.add(k); changed = true; }
  }
  return { revealed: changed ? [...next] : (revealed || []), changed };
}

export const BRUSH_SIZES = [0, 1, 2, 3, 5];   // radius in hexes; 0 = one hex
