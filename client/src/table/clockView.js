/**
 * clockView.js — how the GM table draws the combat Clock. Pure, no React.
 *
 * The Clock counts DOWN 10 → 1 (§5.1). A row's `moment` is when it can act next. A row
 * acts NOW when its Moment is the current one; a windup (cost 2+) resolves on its own
 * Moment and leaves the actor Exposed until then (§5.3). On a shared Moment the side the
 * party chose goes first (§5.2).
 */
export const MOMENTS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function rowStatus(e, current) {
  if (!current) return 'idle';
  if (e.windup) return e.windup.resolveAt === current && e.moment === current ? 'resolving' : 'windup';
  if (e.moment === current) return 'now';
  return e.moment ? 'waiting' : 'unscheduled';
}

/** Rows in the order they act: soonest Moment first (counting down from the current one), tie side first. */
export function clockRows(tracker) {
  const cur = tracker?.currentMoment || 0;
  const first = tracker?.tieFirst || 'party';
  const until = (m) => (!m ? 99 : !cur ? 10 - m : (cur - m + 10) % 10);
  return [...(tracker?.entries || [])]
    .map(e => ({ ...e, status: rowStatus(e, cur), wait: until(e.moment) }))
    .sort((a, b) => a.wait - b.wait || (a.side === b.side ? 0 : a.side === first ? -1 : 1) || a.name.localeCompare(b.name));
}

/** The cells a windup bar spans, from the Moment it was declared down to the one it resolves on. */
export function windupSpan(w) {
  if (!w) return [];
  const out = []; let m = w.declaredAt;
  for (let i = 0; i < 10; i++) { out.push(m); if (m === w.resolveAt) break; m = m - 1 < 1 ? 10 : m - 1; }
  return out;
}

/** A clock row for a table token. */
export function entryForToken(tok) {
  const party = tok.kind === 'player';
  return { name: tok.name, tokenId: tok.tokenId, side: party ? 'party' : 'enemy', type: party ? 'player' : 'mob',
    tier: tok.tier || (party ? 'player' : 'mob'), color: tok.color, userId: party ? tok.refId : '', hidden: !!tok.hidden };
}

/** Tokens on the map that have no row on the Clock yet. Markers never fight. */
export function untracked(tokens, tracker) {
  const have = new Set((tracker?.entries || []).map(e => e.tokenId).filter(Boolean));
  return (tokens || []).filter(t => t.kind !== 'marker' && !have.has(t.tokenId));
}
