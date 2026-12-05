import { cellsWithin, hexDistance, key } from './hex.js';

/**
 * combat.js — pure helpers the GM table uses to keep a fight tidy. No React.
 *
 * A token is DEFEATED when one of its lethal parts is at 0 (§7.1: head and torso are
 * lethal). A token with no part marked lethal is defeated only when every part is at 0.
 * Player tokens are never offered for clearing: their HP lives on the sheet, and taking a
 * contestant off the map is a decision, not housekeeping.
 */
export function isDefeated(tok) {
  if (!tok || tok.kind === 'player') return false;
  const parts = Array.isArray(tok.parts) ? tok.parts : [];
  if (!parts.length) return false;
  const lethal = parts.filter(p => p.lethal);
  return lethal.length ? lethal.some(p => Number(p.currentHp) <= 0) : parts.every(p => Number(p.currentHp) <= 0);
}

export function defeatedTokens(tokens) {
  return (tokens || []).filter(isDefeated);
}

/**
 * Where a pack lands: `count` free hexes nearest the clicked one, the clicked hex first,
 * then outward ring by ring. A hex already holding a token is skipped, so twelve
 * roach-dogs spread into a clump instead of stacking on one hex. If the grid runs out
 * (a corner, a full room), the rest share the clicked hex rather than vanishing.
 */
export function placeCells(at, count, grid, occupied = []) {
  const n = Math.max(0, Math.floor(count) || 0);
  if (!n) return [];
  const taken = new Set(occupied.map(c => key(c)));
  const out = [];
  for (let r = 0; out.length < n && r <= 12; r++) {
    const ring = cellsWithin(at, r, grid).filter(c => hexDistance(c, at) === r)
      .sort((a, b) => a.row - b.row || a.col - b.col);
    for (const c of ring) {
      if (out.length >= n) break;
      const k = key(c);
      if (!taken.has(k)) { taken.add(k); out.push({ col: c.col, row: c.row }); }
    }
  }
  while (out.length < n) out.push({ col: at.col, row: at.row });
  return out;
}

/** Names for a pack: "Roach-dog 3", "Roach-dog 4"… continuing after the ones already on the map. */
export function packNames(base, count, existing = []) {
  const n = Math.max(0, Math.floor(count) || 0);
  const already = existing.length;
  if (n === 1 && !already) return [base];
  return Array.from({ length: n }, (_, i) => `${base} ${already + i + 1}`);
}
