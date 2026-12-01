/**
 * test-transcription.js — session transcription (2026-12-01), end to end through the
 * real router with every model and both auth middlewares stubbed out of the require
 * cache. No database, no Whisper. Run:  node test-transcription.js
 *
 * What it pins: the seat + consent gate on every clip (a player who said no is never
 * accepted, whatever the client does); the helper's key; claim → result deleting the
 * audio; stale claims requeuing and then failing; the merged timeline.
 */
process.env.LOG_TO_FILE = 'false';
process.env.TRANSCRIBE_WORKER_KEY = 'k'.repeat(32);
const express = require('express');

const clone = o => JSON.parse(JSON.stringify(o));
let seq = 1;
const val = v => (v instanceof Date ? v.getTime() : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : v);
function test(row, q) {
  return Object.entries(q).every(([k, cond]) => {
    const v = k === '_id' ? String(row._id) : row[k];
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, x]) => op === '$in' ? x.includes(v) : op === '$lt' ? val(v) < val(x)
        : op === '$gte' ? val(v) >= val(x) : op === '$lte' ? val(v) <= val(x) : false);
    }
    return String(v) === String(cond);
  });
}
function makeModel(defaults = () => ({})) {
  const rows = new Map();
  const wrap = raw => {
    const doc = clone(raw);
    Object.defineProperty(doc, 'save', { value: async function () { rows.set(String(this._id), clone(this)); return this; } });
    Object.defineProperty(doc, 'markModified', { value: () => {} });
    return doc;
  };
  const q = (arr) => { const o = { sort: (s) => { const [[k, d]] = Object.entries(s); arr = [...arr].sort((a, b) => (val(a[k]) - val(b[k])) * d); return o; },
    select: (f) => { if (f === '-audio') arr = arr.map(r => { const c = clone(r); delete c.audio; return c; }); return o; },
    lean: async () => clone(arr) }; return o; };
  const one = r => { const p = Promise.resolve(r ? wrap(r) : null); p.lean = async () => (r ? clone(r) : null); return p; };
  const apply = (r, u) => { Object.assign(r, clone(u.$set || {})); for (const [k, n] of Object.entries(u.$inc || {})) r[k] = (r[k] || 0) + n; r.updatedAt = new Date().toISOString(); };
  return {
    _rows: rows,
    create: async d => { const r = { _id: 'id' + (seq++), ...defaults(), ...clone(d), createdAt: new Date().toISOString() }; rows.set(r._id, r); return wrap(r); },
    findById: id => one(rows.get(String(id))),
    findOne: cond => one([...rows.values()].find(r => test(r, cond))),
    find: (cond = {}) => q([...rows.values()].filter(r => test(r, cond))),
    countDocuments: async cond => [...rows.values()].filter(r => test(r, cond)).length,
    updateMany: async (cond, u) => { for (const r of rows.values()) if (test(r, cond)) apply(r, u); },
    findOneAndUpdate: async (cond, u, opts = {}) => {
      let m = [...rows.values()].filter(r => test(r, cond));
      if (opts.sort) { const [[k, d]] = Object.entries(opts.sort); m.sort((a, b) => (val(a[k]) - val(b[k])) * d); }
      if (!m[0]) return null; apply(m[0], u); return wrap(m[0]);
    },
  };
}
const FakeTable = makeModel(() => ({ seats: [] }));
const FakeRecording = makeModel(() => ({ status: 'live', consents: [], vocab: '', sessionId: '', endedAt: null }));
const FakeSegment = makeModel(() => ({ status: 'queued', attempts: 0, text: '', error: '', claimedAt: null }));
const FakeMessage = makeModel();
const FakeUser = { findById: () => ({ lean: async () => ({ username: 'filipe_user' }) }) };
const FakeCharacter = { findOne: (c) => ({ lean: async () => (c.userId === 'p1' ? { state: { identity: { name: 'Sasha' } } } : null) }) };
const FakeGameSession = makeModel(() => ({ recap: '' }));
const NOTES = [];
let CURRENT = { userId: 'gm', isAdmin: true };
for (const [mod, exp] of [
  ['./models/Table', FakeTable], ['./models/Recording', FakeRecording], ['./models/TranscriptSegment', FakeSegment],
  ['./models/Message', FakeMessage], ['./models/GameSession', FakeGameSession], ['./models/User', FakeUser], ['./models/Character', FakeCharacter],
  ['./realtime', { notify: (t, e, p) => NOTES.push({ t, e, ...p }) }],
  ['./middleware/auth', (req, res, next) => { req.userId = CURRENT.userId; req.isAdmin = CURRENT.isAdmin; next(); }],
  ['./middleware/adminAuth', (req, res, next) => { if (!CURRENT.isAdmin) return res.status(403).json({ error: 'Admin access required' }); req.userId = CURRENT.userId; next(); }],
]) { const p = require.resolve(mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }

const T = require('./transcription');
const R = require('./recap');
const router = require('./routes/transcription');

let pass = 0, failN = 0;
const check = (label, cond, detail) => { if (cond) pass++; else { failN++; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); } };
const eq = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

(async () => {
  // ── pure rules ────────────────────────────────────────────────────────────
  const ok = { audio: 'AAAA', mime: 'audio/webm;codecs=opus', durationMs: 30000 };
  eq('a good clip passes', T.clipProblem(ok), null);
  check('data: prefix refused', /plain base64/.test(T.clipProblem({ ...ok, audio: 'data:audio/webm;base64,AAAA' })));
  check('oversize refused', /too large/.test(T.clipProblem({ ...ok, audio: 'A'.repeat(T.MAX_AUDIO_CHARS + 1) })));
  check('video refused', /unsupported/.test(T.clipProblem({ ...ok, mime: 'video/webm' })));
  check('zero duration refused', /durationMs/.test(T.clipProblem({ ...ok, durationMs: 0 })));
  check('ten-minute clip refused', /durationMs/.test(T.clipProblem({ ...ok, durationMs: 600000 })));
  const t0 = Date.parse('2026-12-01T20:00:00Z');
  eq('a future clock is clamped to now', T.clipStart('2030-01-01', t0, t0 + 5000).getTime(), t0 + 5000);
  eq('a clip before the recording is clamped to its start', T.clipStart('2020-01-01', t0, t0 + 5000).getTime(), t0);
  eq('a skewed clock is cancelled by sentAt (an hour fast, clip 4 s old)', T.clipStart(t0 + 3600_000 + 1000, t0 - 60_000, t0 + 5000, t0 + 3600_000 + 5000).getTime(), t0 + 1000);
  eq('garbage time reads as now', T.clipStart('nope', t0, t0 + 9).getTime(), t0 + 9);
  check('worker key matches', T.workerKeyOk('abc', 'abc'));
  check('wrong worker key', !T.workerKeyOk('abd', 'abc'));
  check('unset key closes the door', !T.workerKeyOk('', '') && !T.workerKeyOk('x', ''));
  eq('Whisper phantom on silence dropped', T.cleanText(' Thanks for watching! '), '');
  eq('real text kept and tidied', T.cleanText('  I  jump to\nthe island '), 'I jump to the island');
  const rec = { status: 'live', consents: [{ userId: 'p1', answer: 'yes' }, { userId: 'p2', answer: 'no' }] };
  eq('seated + live + yes = accepted', T.sendProblem(rec, true, 'p1'), null);
  check('said no = refused', /agreed/.test(T.sendProblem(rec, true, 'p2')));
  check('never answered = refused', /agreed/.test(T.sendProblem(rec, true, 'p3')));
  check('unseated = refused even with yes', /seated/.test(T.sendProblem(rec, false, 'p1')));
  check('paused = refused', /paused/.test(T.sendProblem({ ...rec, status: 'paused' }, true, 'p1')));
  const tl = T.buildTimeline(
    [{ _id: 's1', status: 'done', text: 'I attack', speaker: 'Sasha', userId: 'p1', startedAt: '2026-12-01T20:00:05Z' },
     { _id: 's2', status: 'queued', text: '', speaker: 'Sasha', userId: 'p1', startedAt: '2026-12-01T20:00:01Z' },
     { _id: 's3', status: 'done', text: '', speaker: 'X', userId: 'p2', startedAt: '2026-12-01T20:00:02Z' }],
    [{ _id: 'm1', kind: 'roll', text: '🎲 d6: 5', senderName: 'Sasha', sender: 'p1', createdAt: '2026-12-01T20:00:05Z' },
     { _id: 'm2', kind: 'say', text: 'brb', senderName: 'Mario', sender: 'p4', createdAt: '2026-12-01T20:00:00Z' }]);
  eq('timeline: unfinished and empty clips left out, time order, speech before its roll', tl.map(x => x.ref), ['m2', 's1', 'm1']);

  // ── routes ─────────────────────────────────────────────────────────────────
  const app = express(); app.use(express.json({ limit: '10mb' })); app.use('/api/transcription', router);
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}/api/transcription`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const W = { 'x-worker-key': process.env.TRANSCRIBE_WORKER_KEY };
  const table = await FakeTable.create({ name: 'Hatchery', seats: [{ userId: 'p1' }, { userId: 'p2' }] });
  const tid = table._id;

  CURRENT = { userId: 'p1', isAdmin: false };
  eq('player cannot start a recording', (await call('POST', `/tables/${tid}/start`)).status, 403);
  eq('no recording yet', (await call('GET', `/tables/${tid}`)).body.recording, null);
  eq('consent with no recording = 409', (await call('POST', `/tables/${tid}/consent`, { answer: 'yes' })).status, 409);

  CURRENT = { userId: 'gm', isAdmin: true };
  const st = await call('POST', `/tables/${tid}/start`, { sessionId: 'sess1', vocab: 'Vermilia, Incinedile' });
  eq('GM starts', st.status, 201);
  const rid = st.body.recording._id;
  eq('only one recording per table', (await call('POST', `/tables/${tid}/start`)).status, 409);
  check('start notified the table', NOTES.some(n => n.t === tid && n.status === 'live'));

  CURRENT = { userId: 'outsider', isAdmin: false };
  eq('unseated cannot see it', (await call('GET', `/tables/${tid}`)).status, 403);
  eq('unseated cannot send', (await call('POST', `/tables/${tid}/clips`, ok)).status, 409);

  CURRENT = { userId: 'p1', isAdmin: false };
  eq('my consent starts unanswered', (await call('GET', `/tables/${tid}`)).body.recording.myConsent, null);
  eq('clip before consent refused', (await call('POST', `/tables/${tid}/clips`, ok)).status, 409);
  eq('bad answer refused', (await call('POST', `/tables/${tid}/consent`, { answer: 'maybe' })).status, 400);
  eq('p1 says yes', (await call('POST', `/tables/${tid}/consent`, { answer: 'yes' })).body.recording.myConsent, 'yes');
  eq('bad clip refused', (await call('POST', `/tables/${tid}/clips`, { ...ok, mime: 'text/plain' })).status, 400);
  const c1 = await call('POST', `/tables/${tid}/clips`, { ...ok, startedAt: new Date().toISOString() });
  eq('p1 clip accepted', c1.status, 202);
  const seg = FakeSegment._rows.get(c1.body.id);
  eq('speaker is the character name', seg.speaker, 'Sasha');
  eq('session id rides the clip', seg.sessionId, 'sess1');
  eq('mime stored without codec params', seg.mime, 'audio/webm');

  CURRENT = { userId: 'p2', isAdmin: false };
  await call('POST', `/tables/${tid}/consent`, { answer: 'no' });
  eq('p2 said no: clip refused', (await call('POST', `/tables/${tid}/clips`, ok)).status, 409);
  await call('POST', `/tables/${tid}/consent`, { answer: 'yes' });
  eq('p2 changed their mind: accepted', (await call('POST', `/tables/${tid}/clips`, ok)).status, 202);
  eq('consent is one row per player', FakeRecording._rows.get(rid).consents.filter(c => c.userId === 'p2').length, 1);
  eq('p2 speaker falls back to username', [...FakeSegment._rows.values()].find(s => s.userId === 'p2').speaker, 'filipe_user');

  // pause stops the flow
  CURRENT = { userId: 'gm', isAdmin: true };
  eq('pause', (await call('PATCH', `/recordings/${rid}`, { status: 'paused' })).body.recording.status, 'paused');
  CURRENT = { userId: 'p1', isAdmin: false };
  eq('paused: clip refused', (await call('POST', `/tables/${tid}/clips`, ok)).status, 409);
  CURRENT = { userId: 'gm', isAdmin: true };
  await call('PATCH', `/recordings/${rid}`, { status: 'live' });

  // ── the helper ─────────────────────────────────────────────────────────────
  eq('no key = 401', (await call('POST', '/worker/claim', { max: 2 })).status, 401);
  eq('wrong key = 401', (await call('POST', '/worker/claim', { max: 2 }, { 'x-worker-key': 'nope' })).status, 401);
  eq('ping counts the queue', (await call('GET', '/worker/ping', null, W)).body, { ok: true, queued: 2 });
  const cl = await call('POST', '/worker/claim', { max: 5 }, W);
  eq('claims both waiting clips', cl.body.clips.length, 2);
  eq('claim carries audio and the vocab prompt', [cl.body.clips[0].audio, cl.body.clips[0].prompt], ['AAAA', 'Vermilia, Incinedile']);
  eq('nothing left to claim', (await call('POST', '/worker/claim', { max: 5 }, W)).body.clips.length, 0);
  const [a, b] = cl.body.clips;
  eq('result stored', (await call('POST', `/worker/clips/${a.id}`, { text: ' I jump to the next island. ' }, W)).body, { ok: true, status: 'done' });
  const done = FakeSegment._rows.get(a.id);
  eq('text cleaned, audio DELETED', [done.text, done.audio], ['I jump to the next island.', '']);
  check('a finished line notifies the table', NOTES.some(n => n.e === 'transcript'));
  eq('a second answer for the same clip = 409', (await call('POST', `/worker/clips/${a.id}`, { text: 'x' }, W)).status, 409);
  eq('a helper error requeues (attempt 1 of 3)', (await call('POST', `/worker/clips/${b.id}`, { error: 'decode failed' }, W)).body.status, 'queued');
  eq('unknown clip = 404', (await call('POST', '/worker/clips/zzz', { text: 'x' }, W)).status, 404);

  // a claim the helper never answers: requeued when stale, failed after MAX_ATTEMPTS
  for (let i = 0; i < 3; i++) {
    const r = (await call('POST', '/worker/claim', { max: 1 }, W)).body.clips;
    if (i < 2) eq(`stale claim ${i + 1} handed out again`, r.length, 1);
    FakeSegment._rows.get(b.id).claimedAt = new Date(Date.now() - T.CLAIM_STALE_MS - 1000).toISOString();
  }
  await call('POST', '/worker/claim', { max: 1 }, W);
  const dead = FakeSegment._rows.get(b.id);
  eq('given up after 3 attempts, audio deleted', [dead.status, dead.audio], ['failed', '']);

  // ── the GM reads the transcript ──────────────────────────────────────────
  await FakeMessage.create({ tableId: tid, kind: 'roll', text: '🎲 Sasha — d6: 5', senderName: 'Sasha', sender: 'p1', createdAt: new Date(Date.now() + 1000).toISOString() });
  await FakeMessage.create({ tableId: 'other', kind: 'say', text: 'not this table', senderName: 'X', sender: 'x', createdAt: new Date().toISOString() });
  const tr = await call('GET', `/recordings/${rid}/transcript`);
  eq('counts by state', tr.body.counts, { queued: 0, working: 0, done: 1, failed: 1 });
  eq('timeline = the line, then the roll; other tables excluded', tr.body.timeline.map(x => x.kind), ['speech', 'roll']);
  check('transcript never ships audio', !JSON.stringify(tr.body).includes('AAAA'));
  CURRENT = { userId: 'p1', isAdmin: false };
  eq('a player cannot read the transcript', (await call('GET', `/recordings/${rid}/transcript`)).status, 403);

  CURRENT = { userId: 'gm', isAdmin: true };
  eq('bad status refused', (await call('PATCH', `/recordings/${rid}`, { status: 'exploded' })).status, 400);
  await call('PATCH', `/recordings/${rid}`, { sessionId: 'sess2' });
  check('re-attaching moves every segment', [...FakeSegment._rows.values()].every(s => s.sessionId === 'sess2'));
  const end = await call('PATCH', `/recordings/${rid}`, { status: 'ended' });
  check('end stamps endedAt', end.body.recording.status === 'ended' && !!end.body.recording.endedAt);
  eq('an ended recording cannot be revived', (await call('PATCH', `/recordings/${rid}`, { status: 'live' })).status, 409);
  eq('after the end a new one may start', (await call('POST', `/tables/${tid}/start`)).status, 201);
  eq('list shows both', (await call('GET', `/tables/${tid}/recordings`)).body.recordings.length, 2);

  // ── the recap ───────────────────────────────────────────────────────────────
  const tl2 = [{ at: '2026-12-01T20:00:00Z', kind: 'speech', who: 'Sasha', text: 'I  jump' }, { at: '2026-12-01T20:01:05Z', kind: 'roll', who: 'Sasha', text: 'd6: 5' }];
  eq('transcript is numbered with times since the start', R.renderTranscript(tl2, '2026-12-01T20:00:00Z'), '#1 0:00:00 Sasha: I jump\n#2 0:01:05 Sasha [roll]: d6: 5');
  const norm = R.normaliseRecap({ overview: 'They fought.', players: [
    { name: 'Sasha', beats: [{ text: 'Jumped', lines: [1, 1, 99, 0, 'x'] }], awards: [{ kind: 'achievement', text: 'Leap', why: 'big jump', lines: [2] }, { kind: 'bogus', text: 'X', why: '', lines: [] }] },
    { name: '', beats: [{ text: 'ghost', lines: [1] }], awards: [] },
    { name: 'Mario', beats: [], awards: [] }] }, tl2, '2026-12-01T20:00:00Z', { Sasha: 'p1' });
  eq('only real line numbers survive, deduplicated', norm.players[0].beats[0].cites.map(c => c.line), [1]);
  eq('a cite carries its time', norm.players[0].awards[0].cites[0].t, '0:01:05');
  eq('unknown award kind becomes other', norm.players[0].awards[1].kind, 'other');
  eq('awards are indexed and pending', norm.players[0].awards.map(a => [a.idx, a.state]), [[0, 'pending'], [1, 'pending']]);
  eq('nameless and empty players dropped; roster links the user', norm.players.map(p => [p.name, p.userId]), [['Sasha', 'p1']]);

  // routes, with the model call stubbed so no money is spent
  CURRENT = { userId: 'gm', isAdmin: true };
  const r2 = (await call('GET', `/tables/${tid}/recordings`)).body.recordings.find(r => r.status !== 'ended');
  eq('recap with no speech refused', (await call('POST', `/recordings/${r2._id}/recap`)).status, 409);
  let seen = null;
  R.setCaller(async (req) => { seen = req; return { model: 'stub', json: { overview: 'Island hopping.', players: [{ name: 'Sasha', beats: [{ text: 'Jumped islands', lines: [1] }], awards: [{ kind: 'achievement', text: 'Frog Legs', why: 'cleared three islands', lines: [1, 2] }] }] } }; });
  const gs = await FakeGameSession.create({ title: 'S14' });
  await call('PATCH', `/recordings/${rid}`, { sessionId: gs._id }).catch(() => {});
  FakeRecording._rows.get(rid).sessionId = gs._id;   // the ended recording keeps its link
  const rc = await call('POST', `/recordings/${rid}/recap`);
  eq('recap written', rc.status, 200);
  check('the model saw the numbered transcript and the schema', /#1 /.test(seen.user) && seen.schema.required.includes('players'));
  eq('recap stored on the recording', FakeRecording._rows.get(rid).recap.players[0].awards[0].text, 'Frog Legs');
  check('an empty session recap is filled', rc.body.sessionUpdated && /Jumped islands/.test(FakeGameSession._rows.get(gs._id).recap));
  FakeGameSession._rows.get(gs._id).recap = 'My own words';
  eq('a GM-written session recap is never overwritten', [(await call('POST', `/recordings/${rid}/recap`)).body.sessionUpdated, FakeGameSession._rows.get(gs._id).recap], [false, 'My own words']);
  eq('grant an award', (await call('PATCH', `/recordings/${rid}/awards/0`, { state: 'granted' })).body.award.state, 'granted');
  eq('state persisted', FakeRecording._rows.get(rid).recap.players[0].awards[0].state, 'granted');
  eq('bad state refused', (await call('PATCH', `/recordings/${rid}/awards/0`, { state: 'yeet' })).status, 400);
  eq('unknown award 404', (await call('PATCH', `/recordings/${rid}/awards/9`, { state: 'granted' })).status, 404);
  // a clip still waiting blocks the recap unless forced
  await FakeSegment.create({ recordingId: rid, tableId: tid, userId: 'p1', speaker: 'Sasha', startedAt: new Date().toISOString(), status: 'queued', audio: 'AA' });
  const blocked = await call('POST', `/recordings/${rid}/recap`);
  eq('waiting clips block the recap', [blocked.status, blocked.body.waiting], [409, 1]);
  eq('…unless forced', (await call('POST', `/recordings/${rid}/recap`, { force: true })).status, 200);
  R.setCaller(async () => { const e = new Error('ANTHROPIC_API_KEY is not set'); e.status = 503; throw e; });
  check('a missing API key reads as 503 with the cause', await call('POST', `/recordings/${rid}/recap`, { force: true }).then(r => r.status === 503 && /ANTHROPIC/.test(r.body.error)));
  CURRENT = { userId: 'p1', isAdmin: false };
  eq('a player cannot write the recap', (await call('POST', `/recordings/${rid}/recap`)).status, 403);
  R.setCaller(null);
  delete process.env.ANTHROPIC_API_KEY;
  await (async () => { try { await R.writeRecap({ timeline: tl2, startedAt: tl2[0].at, roster: {} }); check('no key throws', false); } catch (e) { eq('the real caller refuses without a key, before any network call', e.status, 503); } })();

  delete process.env.TRANSCRIBE_WORKER_KEY;
  check('server without a key says so', /TRANSCRIBE_WORKER_KEY/.test((await call('GET', '/worker/ping', null, W)).body.error));

  srv.close();
  console.log(`${pass} passed, ${failN} failed`);
  process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
