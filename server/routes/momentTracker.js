const express = require('express');
const MomentTracker = require('../models/MomentTracker');
const requireAuth  = require('../middleware/auth');
const requireAdmin = require('../middleware/adminAuth');
const { notifyTracker } = require('../realtime');
const { schedule, tick, untick, isWindup, normCost, SURPRISE_ENTRY } = require('../clock');

const router = express.Router();
const LOG_MAX = 40;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);

// Helper — get or create the singleton tracker doc
async function getTracker() {
  let tracker = await MomentTracker.findOne();
  if (!tracker) tracker = await MomentTracker.create({});
  return tracker;
}
async function saved(res, tracker) {
  tracker.markModified('entries');
  await tracker.save();
  notifyTracker({ currentMoment: tracker.currentMoment, clock: tracker.clock });
  res.json(tracker);
}
const fail = (res) => (err) => { console.error(err); res.status(500).json({ error: 'Server error' }); };

/** A new row from a request body. Returns { entry } or { error }. */
function newEntry(b = {}) {
  const name = String(b.name || '').trim().slice(0, 60);
  if (!name) return { error: 'name required' };
  const m = b.moment == null ? 0 : parseInt(b.moment);
  if (isNaN(m) || m < 0 || m > 10) return { error: 'moment must be 0–10' };
  const isPlayer = b.type === 'player' || b.side === 'party';
  return { entry: {
    entryId:      uid(),
    name,
    type:         isPlayer ? 'player' : 'mob',
    tier:         String(b.tier || (isPlayer ? 'player' : 'mob')),
    moment:       m,
    color:        isHex(b.color) ? b.color : (isPlayer ? '#00d4ff' : '#ff2255'),
    userId:       String(b.userId || ''),
    phases:       Array.isArray(b.phases) ? b.phases : [],
    currentPhase: 0,
    tokenId:      String(b.tokenId || ''),
    side:         b.side === 'party' || b.side === 'enemy' ? b.side : (isPlayer ? 'party' : 'enemy'),
    hidden:       !!b.hidden,
    windup:       null,
    lastAction:   null,
  } };
}

// ── GET /api/tracker ─────────────────────────────────────────
// Any authenticated user can read the tracker — but a player never sees a row the
// GM has hidden (an enemy nobody has spotted yet), nor the GM's action log.
router.get('/', requireAuth, async (req, res) => {
  try {
    const tracker = await getTracker();
    if (req.isAdmin) return res.json(tracker);
    const t = typeof tracker.toObject === 'function' ? tracker.toObject() : { ...tracker };
    t.entries = (t.entries || []).filter(e => !e.hidden);
    delete t.log;
    res.json(t);
  } catch (err) { fail(res)(err); }
});

// ── PATCH /api/tracker/advance ───────────────────────────────
// One Moment forward IN PLAY. The book's Clock counts DOWN (§5.1): 10 → 9 … → 1, and
// after Moment 1 a new Clock starts at 10. From 0 (no fight) it starts Clock 1 at 10.
// ⚠️ Changed 2026-12-05 — this used to count UP 0 → 10, against the book.
router.patch('/advance', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    // Leaving a windup's resolve Moment means it has resolved: the actor is no longer Exposed.
    const leaving = tracker.currentMoment;
    for (const e of tracker.entries || []) if (e.windup && e.windup.resolveAt === leaving) e.windup = null;
    Object.assign(tracker, tick(tracker.currentMoment, tracker.clock));
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── PATCH /api/tracker/retreat ───────────────────────────────
// One Moment back (a correction): 9 → 10, and 10 → Moment 1 of the previous Clock.
router.patch('/retreat', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    Object.assign(tracker, untick(tracker.currentMoment, tracker.clock));
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── PATCH /api/tracker/set-moment ────────────────────────────
router.patch('/set-moment', requireAdmin, async (req, res) => {
  try {
    const m = parseInt(req.body.moment);
    if (isNaN(m) || m < 0 || m > 10) return res.status(400).json({ error: 'moment must be 0–10' });
    const tracker = await getTracker();
    tracker.currentMoment = m;
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── PATCH /api/tracker/settings ──────────────────────────────
// { tieFirst: 'party' | 'enemy' } — §5.2: the party chooses which side acts first.
router.patch('/settings', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    if (req.body.tieFirst != null) {
      if (!['party', 'enemy'].includes(req.body.tieFirst)) return res.status(400).json({ error: "tieFirst must be 'party' or 'enemy'" });
      tracker.tieFirst = req.body.tieFirst;
    }
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── POST /api/tracker/start ──────────────────────────────────
// Start a fight: Clock 1, Moment 10. { first: 'party'|'enemy', surprised: 'party'|'enemy'|'',
// surprise: 'minor'|'full' }. Every row is scheduled for 10, except the surprised side,
// which enters late — Moment 8 on a minor surprise, 5 on a full ambush (§5.2).
router.post('/start', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const tracker = await getTracker();
    if (b.first != null && !['party', 'enemy'].includes(b.first)) return res.status(400).json({ error: "first must be 'party' or 'enemy'" });
    if (b.surprised && !['party', 'enemy'].includes(b.surprised)) return res.status(400).json({ error: "surprised must be 'party', 'enemy' or ''" });
    const late = SURPRISE_ENTRY[b.surprise] ?? SURPRISE_ENTRY.minor;
    tracker.currentMoment = 10;
    tracker.clock = 1;
    if (b.first) tracker.tieFirst = b.first;
    tracker.entries = (tracker.entries || []).map(e => ({ ...(e.toObject ? e.toObject() : e),
      moment: b.surprised && e.side === b.surprised ? late : 10, windup: null, lastAction: null }));
    tracker.log = [{ kind: 'start', text: `Fight starts. ${tracker.tieFirst === 'party' ? 'Party' : 'Enemies'} first${b.surprised ? `; ${b.surprised === 'party' ? 'the party' : 'the enemies'} surprised, entering at Moment ${late}` : ''}.`, clock: 1, moment: 10, at: Date.now() }];
    tracker.markModified('log');
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── POST /api/tracker/entries ────────────────────────────────
// One row ({ name, … }) or many ({ entries: [...] }, ≤ 50) in ONE save. A row tied to a
// table token is never added twice — the second add is skipped, not an error.
router.post('/entries', requireAdmin, async (req, res) => {
  try {
    const list = Array.isArray(req.body.entries) ? req.body.entries : [req.body];
    if (list.length === 0 || list.length > 50) return res.status(400).json({ error: 'entries: 1 to 50 at a time' });
    const built = [];
    for (const b of list) { const r = newEntry(b); if (r.error) return res.status(400).json({ error: r.error }); built.push(r.entry); }
    const tracker = await getTracker();
    const have = new Set((tracker.entries || []).map(e => e.tokenId).filter(Boolean));
    for (const e of built) { if (e.tokenId && have.has(e.tokenId)) continue; if (e.tokenId) have.add(e.tokenId); tracker.entries.push(e); }
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── POST /api/tracker/entries/remove ─────────────────────────
// { entryIds: [...] } and/or { tokenIds: [...] } — one save, missing ids ignored.
router.post('/entries/remove', requireAdmin, async (req, res) => {
  try {
    const ids = new Set((req.body.entryIds || []).map(String));
    const toks = new Set((req.body.tokenIds || []).map(String));
    if (!ids.size && !toks.size) return res.status(400).json({ error: 'entryIds or tokenIds required' });
    const tracker = await getTracker();
    tracker.entries = (tracker.entries || []).filter(e => !ids.has(e.entryId) && !(e.tokenId && toks.has(e.tokenId)));
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── POST /api/tracker/act ────────────────────────────────────
// { entryId, action, cost } — the combatant declares on the CURRENT Moment. Their next
// action lands at current − cost (wrapping into the next Clock); a cost of 2+ is a windup
// that resolves on that same Moment, and leaves them Exposed until it does (§5.3).
router.post('/act', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const tracker = await getTracker();
    const entry = (tracker.entries || []).find(e => e.entryId === b.entryId);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });
    if (!tracker.currentMoment) return res.status(400).json({ error: 'Start the fight first' });
    const cost = normCost(b.cost);
    const action = String(b.action || '').trim().slice(0, 60) || 'Action';
    const at = tracker.currentMoment;
    const { next, clocks } = schedule(at, cost);
    entry.moment = next;
    entry.windup = isWindup(cost) ? { name: action, cost, declaredAt: at, resolveAt: next, clock: tracker.clock + clocks } : null;
    entry.lastAction = { name: action, cost, at, clock: tracker.clock };
    tracker.log = [...(tracker.log || []), { kind: 'act', entryId: entry.entryId, name: entry.name, action, cost, at, next, clock: tracker.clock, hidden: !!entry.hidden, at_: Date.now() }].slice(-LOG_MAX);
    tracker.markModified('log');
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── PATCH /api/tracker/entries/:entryId ──────────────────────
// { moment, currentPhase, hidden, side, name, windup: null (resolve / cancel) }
router.patch('/entries/:entryId', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    const entry = tracker.entries.find(e => e.entryId === req.params.entryId);
    if (!entry) return res.status(404).json({ error: 'Entry not found' });
    const b = req.body || {};
    if (b.moment !== undefined) {
      const m = parseInt(b.moment);
      if (isNaN(m) || m < 0 || m > 10) return res.status(400).json({ error: 'moment must be 0–10' });
      entry.moment = m;
    }
    if (b.currentPhase !== undefined) { const cp = parseInt(b.currentPhase); if (!isNaN(cp) && cp >= 0) entry.currentPhase = cp; }
    if (b.hidden !== undefined) entry.hidden = !!b.hidden;
    if (b.side !== undefined) { if (!['party', 'enemy'].includes(b.side)) return res.status(400).json({ error: "side must be 'party' or 'enemy'" }); entry.side = b.side; }
    if (b.name !== undefined && String(b.name).trim()) entry.name = String(b.name).trim().slice(0, 60);
    if (b.windup === null) entry.windup = null;
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── DELETE /api/tracker/entries/:entryId ─────────────────────
router.delete('/entries/:entryId', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    const before = tracker.entries.length;
    tracker.entries = tracker.entries.filter(e => e.entryId !== req.params.entryId);
    if (tracker.entries.length === before) return res.status(404).json({ error: 'Entry not found' });
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── DELETE /api/tracker/entries ──────────────────────────────
// Clear all entries
router.delete('/entries', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    tracker.entries = [];
    tracker.log = [];
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

// ── POST /api/tracker/reset ──────────────────────────────────
// End the fight: Moment 0, Clock 0, windups cleared. Keeps the rows.
router.post('/reset', requireAdmin, async (req, res) => {
  try {
    const tracker = await getTracker();
    tracker.currentMoment = 0;
    tracker.clock = 0;
    tracker.entries = (tracker.entries || []).map(e => ({ ...(e.toObject ? e.toObject() : e), windup: null }));
    await saved(res, tracker);
  } catch (err) { fail(res)(err); }
});

module.exports = router;
module.exports.newEntry = newEntry;
