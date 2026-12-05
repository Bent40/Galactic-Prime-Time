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
