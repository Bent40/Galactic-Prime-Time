/**
 * clock.js — the book's Clock arithmetic (§5.1–§5.3), pure, no Mongo.
 *
 * The Clock counts DOWN 10 → 1; after Moment 1 completes a new Clock starts at 10.
 * Declaring an action on Moment M with cost C puts your next action at M − C, and
 * "go below 1, add 10" carries it into the next Clock. Costs 0 and 1 are instants
 * (declare and resolve on the same Moment); 2+ is a WINDUP — the actor is Exposed and
 * takes no other action until it resolves, which is the same Moment their next
 * action falls on.
 *
 * currentMoment 0 means "no fight running" — the tracker's old resting value.
 */
const MAX_COST = 20;
const SURPRISE_ENTRY = { none: 10, minor: 8, full: 5 };   // §5.2

function clampMoment(m) { const n = Math.round(Number(m)); return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : 0; }
function normCost(c) { const n = Math.round(Number(c)); return Number.isFinite(n) ? Math.max(0, Math.min(MAX_COST, n)) : 1; }

/** Where the next action lands: { next, clocks } — clocks = how many Clock boundaries it crosses. */
function schedule(current, cost) {
  const cur = clampMoment(current) || 10;
  let n = cur - normCost(cost), clocks = 0;
  while (n < 1) { n += 10; clocks += 1; }
  return { next: n, clocks };
}

/** One Moment forward in play (the Clock counts down). */
function tick(current, clock) {
  const cur = clampMoment(current), c = Math.max(0, Math.round(Number(clock) || 0));
  if (cur === 0) return { currentMoment: 10, clock: Math.max(1, c) };
  if (cur === 1) return { currentMoment: 10, clock: c + 1 };
  return { currentMoment: cur - 1, clock: c };
}

/** One Moment back (a GM correction). Never crosses back over a Clock boundary below Clock 1. */
function untick(current, clock) {
  const cur = clampMoment(current), c = Math.max(0, Math.round(Number(clock) || 0));
  if (cur === 0) return { currentMoment: 0, clock: c };
  if (cur === 10) return c > 1 ? { currentMoment: 1, clock: c - 1 } : { currentMoment: 10, clock: c };
  return { currentMoment: cur + 1, clock: c };
}

function isWindup(cost) { return normCost(cost) >= 2; }

module.exports = { schedule, tick, untick, isWindup, clampMoment, normCost, SURPRISE_ENTRY, MAX_COST };
