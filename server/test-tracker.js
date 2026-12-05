/**
 * test-tracker.js — the combat Clock: clock.js arithmetic (§5.1–§5.3) and the tracker
 * routes end to end through the real router, model and auth stubbed out of the require
 * cache. No database. Run:  node test-tracker.js
 */
process.env.LOG_TO_FILE = 'false';
const express = require('express');
const { schedule, tick, untick, isWindup, normCost } = require('./clock');

let pass = 0, fail = 0;
const check = (label, cond, detail) => { if (cond) pass++; else { fail++; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); } };
const eq = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ── clock.js ────────────────────────────────────────────────────────────────
eq('§5.3: next action at current − cost', schedule(7, 2), { next: 5, clocks: 0 });
eq('§5.3: a 2-cost on Moment 1 resolves on Moment 9 of the next Clock', schedule(1, 2), { next: 9, clocks: 1 });
eq('cost 10 comes round to the same Moment next Clock', schedule(4, 10), { next: 4, clocks: 1 });
eq('cost 0 stays on this Moment', schedule(6, 0), { next: 6, clocks: 0 });
eq('a cost of 13 crosses one boundary', schedule(3, 13), { next: 10, clocks: 2 });
eq('no fight yet schedules from 10', schedule(0, 3), { next: 7, clocks: 0 });
eq('§5.1: the Clock counts down', tick(7, 1), { currentMoment: 6, clock: 1 });
eq('§5.1: after Moment 1 a new Clock starts at 10', tick(1, 1), { currentMoment: 10, clock: 2 });
eq('advancing from no fight starts Clock 1 at 10', tick(0, 0), { currentMoment: 10, clock: 1 });
eq('back one Moment', untick(6, 1), { currentMoment: 7, clock: 1 });
eq('back over the boundary', untick(10, 2), { currentMoment: 1, clock: 1 });
eq('cannot go back before Clock 1', untick(10, 1), { currentMoment: 10, clock: 1 });
check('§5.3: 0 and 1 are instants', !isWindup(0) && !isWindup(1));
check('§5.3: 2+ is a windup', isWindup(2) && isWindup(5));
eq('a junk cost reads as 1', normCost('x'), 1);
eq('a negative cost reads as 0', normCost(-3), 0);

// ── routes ──────────────────────────────────────────────────────────────────
const clone = o => JSON.parse(JSON.stringify(o));
let ROW = null;
const wrap = (raw) => { const d = clone(raw);
  Object.defineProperty(d, 'save', { value: async function () { ROW = clone(this); return this; } });
  Object.defineProperty(d, 'markModified', { value: () => {} });
  Object.defineProperty(d, 'toObject', { value: function () { return clone(this); } });
  return d; };
const FakeTracker = {
  findOne: async () => (ROW ? wrap(ROW) : null),
  create: async () => { ROW = { _id: 't1', currentMoment: 0, clock: 0, entries: [], tieFirst: 'party', log: [] }; return wrap(ROW); },
};
let CURRENT = { userId: 'gm', isAdmin: true };
const NOTES = [];
for (const [mod, exp] of [
  ['./models/MomentTracker', FakeTracker],
  ['./realtime', { notifyTracker: (p) => NOTES.push(p) }],
  ['./middleware/auth', (req, res, next) => { req.userId = CURRENT.userId; req.isAdmin = CURRENT.isAdmin; next(); }],
  ['./middleware/adminAuth', (req, res, next) => { if (!CURRENT.isAdmin) return res.status(403).json({ error: 'Admin access required' }); next(); }],
]) { const p = require.resolve(mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }
const router = require('./routes/momentTracker');

(async () => {
  const app = express(); app.use(express.json()); app.use('/api/tracker', router);
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api/tracker`;
  const call = (method, path, body) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
  const byName = (t, n) => t.entries.find(e => e.name === n);

  let r = await call('GET', ''); eq('a fresh tracker is at rest', [r.body.currentMoment, r.body.clock], [0, 0]);

  // add from the table: several at once, one save, no duplicates per token
  r = await call('POST', '/entries', { entries: [
    { name: 'Sasha', side: 'party', tokenId: 'tS', userId: 'u1' },
    { name: 'Mario', side: 'party', tokenId: 'tM' },
    { name: 'The Incinedile', side: 'enemy', tier: 'boss', tokenId: 'tI', color: '#d9bb63' },
    { name: 'Roach-dog 1', side: 'enemy', tokenId: 'tR', hidden: true },
  ] });
  eq('bulk add → four rows', r.body.entries.length, 4);
  eq('party rows read as players', byName(r.body, 'Sasha').type, 'player');
  eq('enemy colour kept', byName(r.body, 'The Incinedile').color, '#d9bb63');
  r = await call('POST', '/entries', { name: 'Sasha again', tokenId: 'tS' }); eq('the same token twice is skipped', r.body.entries.length, 4);
  r = await call('POST', '/entries', { entries: [] }); eq('an empty bulk add → 400', r.status, 400);
  r = await call('POST', '/entries', { name: '' }); eq('a nameless row → 400', r.status, 400);
  r = await call('POST', '/act', { entryId: byName(ROW, 'Sasha').entryId, action: 'Pounce', cost: 2 }); eq('acting before the fight starts → 400', r.status, 400);

  // start with a minor surprise on the enemies
  r = await call('POST', '/start', { first: 'party', surprised: 'enemy', surprise: 'minor' });
  eq('start: Clock 1, Moment 10', [r.body.currentMoment, r.body.clock], [1 && 10, 1]);
  eq('§5.2: the party enters at 10', byName(r.body, 'Sasha').moment, 10);
  eq('§5.2: a surprised side enters at 8', byName(r.body, 'The Incinedile').moment, 8);
  r = await call('POST', '/start', { surprised: 'party', surprise: 'full' });
  eq('§5.2: a full ambush enters at 5', byName(r.body, 'Mario').moment, 5);
  r = await call('POST', '/start', { first: 'enemy' }); eq('no surprise: everyone at 10', r.body.entries.every(e => e.moment === 10), true);
  eq('the chosen side is stored', r.body.tieFirst, 'enemy');
  r = await call('POST', '/start', { first: 'nobody' }); eq('a bad side → 400', r.status, 400);

  // act: instant and windup
  const S = byName(ROW, 'Sasha').entryId, I = byName(ROW, 'The Incinedile').entryId;
  r = await call('POST', '/act', { entryId: S, action: 'Slice', cost: 1 });
  eq('an instant moves the next action to current − 1', byName(r.body, 'Sasha').moment, 9);
  eq('…and is not a windup', byName(r.body, 'Sasha').windup, null);
  r = await call('POST', '/act', { entryId: I, action: 'Death Spin', cost: 3 });
  eq('a windup schedules current − cost', byName(r.body, 'The Incinedile').moment, 7);
  eq('…and records its name and resolve Moment', [byName(r.body, 'The Incinedile').windup.name, byName(r.body, 'The Incinedile').windup.resolveAt], ['Death Spin', 7]);
  eq('the log records both', r.body.log.filter(l => l.kind === 'act').map(l => `${l.name}:${l.action}:${l.next}`), ['Sasha:Slice:9', 'The Incinedile:Death Spin:7']);
  r = await call('POST', '/act', { entryId: 'nope', cost: 1 }); eq('unknown row → 404', r.status, 404);

  // advance: counts down, clears a windup once its Moment has passed
  for (let i = 0; i < 3; i++) r = await call('PATCH', '/advance');
  eq('three advances from 10 land on 7', r.body.currentMoment, 7);
  check('the windup is still in flight ON its resolve Moment', !!byName(r.body, 'The Incinedile').windup);
  r = await call('PATCH', '/advance');
  eq('leaving the resolve Moment clears it', byName(r.body, 'The Incinedile').windup, null);
  r = await call('PATCH', '/retreat'); eq('retreat steps back up', r.body.currentMoment, 7);

  // a player never sees hidden rows or the log
  CURRENT = { userId: 'u1', isAdmin: false };
  r = await call('GET', ''); eq('player: the hidden roach is not on their Clock', r.body.entries.map(e => e.name).includes('Roach-dog 1'), false);
  check('player: no GM log', r.body.log === undefined);
  r = await call('POST', '/entries', { name: 'x' }); eq('player cannot add', r.status, 403);
  CURRENT = { userId: 'gm', isAdmin: true };

  // reveal, settings, remove by token
  const R = byName(ROW, 'Roach-dog 1').entryId;
  r = await call('PATCH', `/entries/${R}`, { hidden: false }); eq('reveal a row', byName(r.body, 'Roach-dog 1').hidden, false);
  r = await call('PATCH', '/settings', { tieFirst: 'party' }); eq('ties go to the party', r.body.tieFirst, 'party');
  r = await call('PATCH', '/settings', { tieFirst: 'x' }); eq('bad tie side → 400', r.status, 400);
  r = await call('POST', '/entries/remove', { tokenIds: ['tR', 'tM'] }); eq('remove by token ids', r.body.entries.map(e => e.name), ['Sasha', 'The Incinedile']);
  r = await call('POST', '/entries/remove', {}); eq('remove with nothing named → 400', r.status, 400);
  r = await call('POST', '/reset'); eq('reset ends the fight', [r.body.currentMoment, r.body.clock], [0, 0]);
  check('every write notified the socket', NOTES.length > 10);

  server.close();
  console.log(`\ntest-tracker: ${pass} pass · ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
