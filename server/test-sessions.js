/**
 * test-sessions.js — the GM Script routes (/api/sessions), end to end through the
 * real router, plus the pure normaliser in utils/sessionScript.js.
 *
 * GameSession and the admin middleware are stubbed out of the require cache:
 * no database, no node_modules beyond express. Run:  node test-sessions.js
 */
process.env.LOG_TO_FILE = 'false';
const express = require('express');
const ss = require('./utils/sessionScript');

const clone = o => JSON.parse(JSON.stringify(o));
let seq = 1;
const rows = new Map();
const wrap = (raw) => {
  const doc = clone(raw);
  Object.defineProperty(doc, 'save', { value: async function () { rows.set(String(this._id), clone(this)); return this; } });
  Object.defineProperty(doc, 'deleteOne', { value: async function () { rows.delete(String(this._id)); } });
  Object.defineProperty(doc, 'toObject', { value: function () { return clone(this); } });
  Object.defineProperty(doc, 'markModified', { value: () => {} });
  return doc;
};
const matches = (r, q) => Object.entries(q).every(([k, v]) => String(r[k] ?? '') === String(v));
const FakeSession = {
  create: async (d) => { const row = { _id: 's' + (seq++), tableId: '', summary: '', floor: '', status: 'planned', startedAt: null, endedAt: null, beats: [], log: [], recap: '', ...clone(d) }; rows.set(row._id, row); return wrap(row); },
  findById: async (id) => { const r = rows.get(String(id)); return r ? wrap(r) : null; },
  find: (q = {}) => { const arr = [...rows.values()].filter(r => matches(r, q)); const c = { sort: () => c, lean: async () => clone(arr) }; return c; },
};
let ADMIN = true;
for (const [mod, exp] of [
  ['./models/GameSession', FakeSession],
  ['./middleware/adminAuth', (req, res, next) => (ADMIN ? next() : res.status(403).json({ error: 'Admin access required' }))],
]) { const p = require.resolve(mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }

const router = require('./routes/sessions');

let pass = 0, fail = 0;
const check = (label, cond, detail) => { if (cond) pass++; else { fail++; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); } };
const eq = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

(async () => {
  // ── the pure normaliser ───────────────────────────────────────────────────
  const b = ss.normBeat({ kind: 'bogus', title: 'x'.repeat(500), enemies: [{ name: 'Roach-dog', count: -3 }, {}], rewards: [{ kind: 'item', name: '' }, { kind: 'weird', name: 'Whip', qty: 0 }] });
  eq('unknown beat kind → scene', b.kind, 'scene');
  eq('beat title capped', b.title.length, ss.LIMITS.beatTitle);
  eq('empty enemy dropped, count clamped to 1', b.enemies, [{ enemyId: '', name: 'Roach-dog', count: 1, budget: 0 }]);
  eq('nameless reward dropped', b.rewards.length, 1);
  eq('unknown reward kind → other', b.rewards[0].kind, 'other');
  eq('qty clamped to 1', b.rewards[0].qty, 1);
  eq('recipient defaults to tbd', b.rewards[0].to, 'tbd');
  check('ids minted', !!b.beatId && !!b.rewards[0].rewardId);

  // a prep edit can never erase run state
  const stored = [{ beatId: 'b1', kind: 'reward', title: 'Loot', done: true, doneAt: '2026-12-01T20:00:00Z', rewards: [{ rewardId: 'r1', kind: 'item', name: 'Whip', given: [{ userId: 'u1', at: '2026-12-01T20:01:00Z' }] }] }];
  const edited = ss.normBeats([{ beatId: 'b1', kind: 'reward', title: 'Loot!', done: false, rewards: [{ rewardId: 'r1', kind: 'item', name: 'Whip', given: [] }] }], stored);
  eq('prep keeps done', edited[0].done, true);
  eq('prep keeps given', edited[0].rewards[0].given.length, 1);
  eq('prep still edits the title', edited[0].title, 'Loot!');
  const patch = ss.normSessionPatch({ title: '  T  ', status: 'done', log: [1], recap: 'hack' });
  eq('PUT ignores status/log/recap', Object.keys(patch), ['title']);
  eq('title trimmed', patch.title, 'T');

  // ── the routes ────────────────────────────────────────────────────────────
  const app = express(); app.use(express.json()); app.use('/api/sessions', router);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/sessions`;
  const call = async (method, path = '', body) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };

  let r = await call('POST', '', { title: '' });
  eq('create needs a title', r.status, 400);
  r = await call('POST', '', { title: 'The Hatchery', tableId: 'T1' });
  eq('create 201', r.status, 201);
  eq('first session on a table is #1', r.body.number, 1);
  eq('created planned', r.body.status, 'planned');
  const id = r.body._id;
  r = await call('POST', '', { title: 'Second', tableId: 'T1' });
  eq('numbers count up per table', r.body.number, 2);
  r = await call('POST', '', { title: 'Elsewhere', tableId: 'T2' });
  eq('another table starts at #1', r.body.number, 1);

  r = await call('GET', '?tableId=T1');
  eq('list filters by table', r.body.length, 2);
  check('list omits the log', r.body.every(s => s.log === undefined && typeof s.logCount === 'number'));

  r = await call('PUT', `/${id}`, { summary: 'Last room.', beats: [
    { beatId: 'b1', kind: 'encounter', title: 'Little Bro', enemies: [{ enemyId: 'e1', name: 'Little Brother Roach', count: 1, budget: 20 }] },
    { beatId: 'b2', kind: 'reward', title: 'Loot', rewards: [{ rewardId: 'r1', kind: 'item', refId: 'i1', name: 'Whip', to: 'party' }, { rewardId: 'r2', kind: 'achievement', name: 'Hatched', to: 'each' }] },
  ] });
  eq('PUT 200', r.status, 200);
  eq('beats saved', r.body.beats.map(b => b.beatId), ['b1', 'b2']);
  r = await call('PUT', `/${id}`, { title: '   ' });
  eq('PUT refuses a blank title', r.status, 400);

  r = await call('POST', `/${id}/end`, { recap: 'x' });
  eq('a planned session cannot end', r.status, 409);
  r = await call('POST', `/${id}/start`);
  eq('start → live', r.body.status, 'live');
  check('start stamps startedAt', !!r.body.startedAt);
  eq('start logs', r.body.log.map(l => l.kind), ['system']);

  r = await call('POST', `/${id}/beats/b1/done`, { done: true });
  eq('beat done', r.body.beats[0].done, true);
  check('beat done stamped', !!r.body.beats[0].doneAt);
  r = await call('POST', `/${id}/beats/b1/done`, { done: true });
  eq('repeating done does not double-log', r.body.log.length, 2);
  r = await call('POST', `/${id}/beats/nope/done`, { done: true });
  eq('unknown beat 404', r.status, 404);

  r = await call('POST', `/${id}/rewards/r1/given`, {});
  eq('give needs a userId', r.status, 400);
  r = await call('POST', `/${id}/rewards/r1/given`, { userId: 'u1', label: 'Sasha' });
  eq('give recorded', r.body.beats[1].rewards[0].given.map(g => g.userId), ['u1']);
  eq('give logged with the player name', r.body.log.at(-1).text, 'Gave Whip → Sasha');
  eq('give log carries the userId', r.body.log.at(-1).userId, 'u1');
  r = await call('POST', `/${id}/rewards/zz/given`, { userId: 'u1' });
  eq('unknown reward 404', r.status, 404);

  // a prep save mid-run must not wipe what was given or done
  r = await call('PUT', `/${id}`, { beats: [
    { beatId: 'b1', kind: 'encounter', title: 'Little Bro', done: false, enemies: [] },
    { beatId: 'b2', kind: 'reward', title: 'Loot', rewards: [{ rewardId: 'r1', kind: 'item', refId: 'i1', name: 'Whip', to: 'party', given: [] }] },
  ] });
  eq('mid-run PUT keeps done', r.body.beats[0].done, true);
  eq('mid-run PUT keeps given', r.body.beats[1].rewards[0].given.length, 1);

  r = await call('POST', `/${id}/beats`, { title: '' });
  eq('improvised beat needs a title', r.status, 400);
  r = await call('POST', `/${id}/beats`, { title: 'They negotiate', done: true });
  eq('improvised beat appended', r.body.beats.at(-1).title, 'They negotiate');
  eq('improvised beat flagged', r.body.beats.at(-1).improvised, true);
  eq('improvised beat starts undone', r.body.beats.at(-1).done, false);

  r = await call('POST', `/${id}/log`, { text: '   ' });
  eq('empty note refused', r.status, 400);
  r = await call('POST', `/${id}/log`, { text: 'Filipe fed it' });
  eq('note logged', [r.body.log.at(-1).kind, r.body.log.at(-1).text], ['note', 'Filipe fed it']);

  r = await call('POST', `/${id}/end`, { recap: 'They have the doll.' });
  eq('end → done', r.body.status, 'done');
  eq('end saves recap', r.body.recap, 'They have the doll.');
  check('end stamps endedAt', !!r.body.endedAt);
  r = await call('POST', `/${id}/start`);
  eq('a done session cannot restart', r.status, 409);
  r = await call('PATCH', `/${id}/recap`, { recap: 'They have the doll. It is a door.' });
  eq('recap editable after the end', r.body.recap, 'They have the doll. It is a door.');
  r = await call('POST', `/${id}/reopen`);
  eq('reopen → live', r.body.status, 'live');
  eq('reopen keeps the recap', r.body.recap, 'They have the doll. It is a door.');

  r = await call('GET', `/${id}`);
  eq('GET one has the log', r.body.log.length > 0, true);
  r = await call('GET', '/missing');
  eq('missing 404', r.status, 404);

  ADMIN = false;
  r = await call('GET', '');
  eq('non-admin refused', r.status, 403);
  ADMIN = true;

  r = await call('DELETE', `/${id}`);
  eq('delete ok', r.body.ok, true);
  r = await call('GET', `/${id}`);
  eq('deleted is gone', r.status, 404);

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
