/**
 * test-lounge.js — the Lounge (§20): catalog parity, build rules, and the routes, with
 * Table/Character replaced by a small in-memory store that honours the conditional
 * updates the routes depend on. No database, no mongod.
 *   node test-lounge.js
 */
const express = require('express');
const path = require('path');

// ── a tiny document store that understands what the routes ask of Mongo ──────────
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function setP(o, p, v) { const ks = p.split('.'); let a = o; for (const k of ks.slice(0, -1)) { if (a[k] == null) a[k] = {}; a = a[k]; } a[ks.at(-1)] = v; }
function unsetP(o, p) { const ks = p.split('.'); const a = getP(o, ks.slice(0, -1).join('.')); if (a) delete a[ks.at(-1)]; }
function matches(doc, filter) {
  return Object.entries(filter).every(([k, want]) => {
    const got = k === '_id' ? doc._id : getP(doc, k);
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$exists' in want) return (got !== undefined) === want.$exists;
      if ('$gte' in want) return typeof got === 'number' && got >= want.$gte;
    }
    return String(got) === String(want) && got !== undefined;
  });
}
function apply(doc, u) {
  for (const [k, v] of Object.entries(u.$set || {})) setP(doc, k, v);
  for (const k of Object.keys(u.$unset || {})) unsetP(doc, k);
  for (const [k, v] of Object.entries(u.$inc || {})) setP(doc, k, (getP(doc, k) || 0) + v);
  for (const [k, v] of Object.entries(u.$push || {})) { const arr = getP(doc, k) || []; arr.push(...v.$each); setP(doc, k, v.$slice ? arr.slice(v.$slice) : arr); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));
function store(rows) {
  const lean = (v) => { const p = Promise.resolve(v && clone(v)); p.lean = async () => v && clone(v); return p; };
  return {
    rows,
    findById: (id) => lean(rows.find(r => String(r._id) === String(id))),
    findOne: (f) => lean(rows.find(r => matches(r, f))),
    findOneAndUpdate: async (f, u) => { const r = rows.find(d => matches(d, f)); if (!r) return null; apply(r, u); return clone(r); },
    updateOne: async (f, u) => { const r = rows.find(d => matches(d, f)); if (r) apply(r, u); return { matchedCount: r ? 1 : 0 }; },
  };
}
const tables = [{ _id: 't1', name: 'Tutorial', seats: [{ userId: 'sasha' }, { userId: 'mario' }], lounge: { open: false, ut: 0, levels: {}, log: [] } }];
const chars = [
  { userId: 'sasha', state: { identity: { name: 'Sasha' }, tokens: { upgrade: 7 } } },
  { userId: 'mario', state: { identity: { name: 'Mario' }, tokens: { upgrade: 3 } } },
];
const FakeTable = store(tables), FakeChar = store(chars);
const notes = [];
let CURRENT = { userId: 'gm', isAdmin: true };
for (const [mod, exp] of [
  ['./models/Table', FakeTable], ['./models/Character', FakeChar],
  ['./realtime', { notify: (id, ev, p) => notes.push({ id, ev, ...p }) }],
  ['./logger', { info() {}, warn() {}, error() {} }],
  ['./middleware/auth', (req, res, next) => { req.userId = CURRENT.userId; req.isAdmin = CURRENT.isAdmin; next(); }],
  ['./middleware/adminAuth', (req, res, next) => { if (!CURRENT.isAdmin) return res.status(403).json({ error: 'Admin access required' }); req.userId = CURRENT.userId; next(); }],
]) { const p = require.resolve(mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }

const L = require('./lounge');
const router = require('./routes/lounge');

let pass = 0, fail = 0;
const check = (label, cond, detail) => { if (cond) pass++; else { fail++; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); } };
const eq = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

(async () => {
  // ── 1. the client catalog and the server catalog agree ─────────────────────
  const client = await import(path.join(__dirname, '..', 'client', 'src', 'lounge', 'catalog.js'));
  eq('same module ids, same order', client.LOUNGE_MODULES.map(m => m.id), L.MODULES.map(m => m.id));
  for (const m of L.MODULES) {
    const c = client.moduleById(m.id);
    eq(`${m.id}: price`, c.price, m.price); eq(`${m.id}: auto`, !!c.auto, !!m.auto); eq(`${m.id}: levels`, c.levels, m.levels);
    eq(`${m.id}: one line of text per level`, c.text.length, m.levels);
    check(`${m.id}: sits on the island`, c.x > 0 && c.x < 100 && c.y > 0 && c.y < 100);
    for (let lv = m.auto ? 1 : 0; lv < m.levels; lv++) eq(`${m.id}: cost of L${lv + 1} agrees`, client.nextStep(c, lv)?.cost, L.nextCost({ [m.id]: lv }, m.id)?.cost);
  }
  eq('client raised(): a beam for each level that went up', client.raised({ forge: 0, med: 1 }, { forge: 1, med: 1, gem: 2 }), [{ id: 'forge', from: 0, to: 1 }, { id: 'gem', from: 0, to: 2 }]);
  eq('client raised(): no beams on first load', client.raised(null, { forge: 1 }), []);

  // ── 2. the rules ───────────────────────────────────────────────────────────
  eq('an auto module reads L1 with nothing stored', L.levelOf({}, 'med'), 1);
  eq('an empty lot reads 0', L.levelOf({}, 'forge'), 0);
  eq('a stored level is clamped to the module', L.levelOf({ forge: 9 }, 'forge'), 3);
  eq('L1 costs the unlock price (§20.3)', L.nextCost({}, 'tower'), { level: 1, cost: 15 });
  eq('L2 costs 5 (§20.2)', L.nextCost({ tower: 1 }, 'tower'), { level: 2, cost: 5 });
  eq('L3 costs 15 (§20.2)', L.nextCost({ tower: 2 }, 'tower'), { level: 3, cost: 15 });
  eq('nothing past L3', L.nextCost({ tower: 3 }, 'tower'), null);
  eq('Med Bay starts at L1, so its first build is L2 for 5', L.nextCost({}, 'med'), { level: 2, cost: 5 });
  eq('Restrooms never level', L.nextCost({}, 'rest'), null);
  eq('plan: short of UT → 402', L.planBuild({}, 'armory', 74).status, 402);
  eq('plan: unknown module → 404', L.planBuild({}, 'casino', 99).status, 404);
  eq('plan: exactly enough is enough', L.planBuild({}, 'armory', 75), { ok: true, level: 1, cost: 75 });

  // ── 3. the routes ──────────────────────────────────────────────────────────
  const app = express(); app.use(express.json()); app.use('/api/lounge', router);
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api/lounge`;
  const call = (method, p, body) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
  const as = (id) => { CURRENT = id === 'gm' ? { userId: 'gm', isAdmin: true } : { userId: id, isAdmin: false }; };
  const T = tables[0], sheet = (id) => chars.find(c => c.userId === id).state.tokens.upgrade;

  as('sasha');
  let r = await call('GET', '/t1');
  eq('seated player reads the island', r.status, 200); eq('closed until the GM opens it', r.body.open, false);
  eq('auto modules already stand', [r.body.levels.plaza, r.body.levels.med, r.body.levels.forge], [1, 1, 0]);
  eq('the player sees their own sheet UT', r.body.ut, 7);
  r = await call('POST', '/t1/deposit', { amount: 5 }); eq('no deposits while closed → 409', r.status, 409);
  r = await call('POST', '/t1/build', { moduleId: 'forge' }); eq('no building while closed → 409', r.status, 409);
  as('stranger'); r = await call('GET', '/t1'); eq('unseated → 403', r.status, 403);
  as('mario'); r = await call('PATCH', '/t1', { open: true }); eq('a player cannot open it → 403', r.status, 403);

  as('gm'); r = await call('PATCH', '/t1', { open: true });
  eq('GM opens the Lounge', r.body.open, true); check('opening notifies the table', notes.some(n => n.ev === 'lounge'));

  as('sasha');
  r = await call('POST', '/t1/deposit', { amount: 0 }); eq('deposit 0 → 400', r.status, 400);
  r = await call('POST', '/t1/deposit', { amount: 8 }); eq('deposit more than the sheet holds → 402', r.status, 402);
  eq('…and the sheet is untouched', sheet('sasha'), 7);
  r = await call('POST', '/t1/deposit', { amount: 4 });
  eq('deposit → 201', r.status, 201); eq('pool rises', r.body.pool, 4); eq('sheet falls', sheet('sasha'), 3); eq('response carries the new sheet UT', r.body.ut, 3);
  eq('deposit is logged with the name', [T.lounge.log.at(-1).kind, T.lounge.log.at(-1).name, T.lounge.log.at(-1).cost], ['deposit', 'Sasha', 4]);
  as('mario'); r = await call('POST', '/t1/deposit', { amount: 3 }); eq('second player pools in', r.body.pool, 7);

  r = await call('POST', '/t1/build', { moduleId: 'tower' }); eq('build beyond the pool → 402', r.status, 402);
  check('402 names the pool', /pool has 7/.test(r.body.error), r.body.error);
  r = await call('POST', '/t1/build', { moduleId: 'forge' });
  eq('build → 201', r.status, 201); eq('forge stands at L1', r.body.levels.forge, 1); eq('the pool paid 5', r.body.pool, 2);
  eq('response names what was built', r.body.built, { moduleId: 'forge', level: 1, cost: 5 });
  check('the build notifies the table with the module', notes.some(n => n.ev === 'lounge' && n.moduleId === 'forge' && n.level === 1));
  eq('sheets are not touched by a build', [sheet('sasha'), sheet('mario')], [3, 0]);
  r = await call('POST', '/t1/build', { moduleId: 'forge' }); eq('L2 needs 5, pool has 2 → 402', r.status, 402);
  r = await call('POST', '/t1/build', { moduleId: 'rest' }); eq('a module that does not level → 409', r.status, 409);
  r = await call('POST', '/t1/build', { moduleId: 'casino' }); eq('unknown module → 404', r.status, 404);

  // the race: the plan saw forge at L1, but someone moved it before the write
  as('gm'); await call('PATCH', '/t1', { pool: 20 });
  T.lounge.levels.forge = 2; // a write that lands between our read and our update…
  const saved = FakeTable.findById; let first = true;
  FakeTable.findById = (id) => { const v = clone({ ...tables[0], lounge: { ...tables[0].lounge, levels: { ...tables[0].lounge.levels, forge: 1 } } }); const p = Promise.resolve(v); p.lean = async () => (first ? (first = false, v) : clone(tables[0])); return p; };
  as('sasha'); r = await call('POST', '/t1/build', { moduleId: 'forge' });
  FakeTable.findById = saved;
  eq('a stale plan does not build twice → 409', r.status, 409); eq('…and the pool is not charged', T.lounge.ut, 20);

  as('gm');
  r = await call('PATCH', '/t1', { levels: { forge: 3, kitchen: 1 } });
  eq('GM sets levels directly', [r.body.levels.forge, r.body.levels.kitchen], [3, 1]); eq('…for free', r.body.pool, 20);
  r = await call('PATCH', '/t1', { levels: { rest: 2 } }); eq('GM cannot set past a module’s top → 400', r.status, 400);
  r = await call('PATCH', '/t1', { levels: { casino: 1 } }); eq('GM: unknown module → 400', r.status, 400);
  r = await call('PATCH', '/t1', { pool: -1 }); eq('GM: negative pool → 400', r.status, 400);
  r = await call('PATCH', '/t1', {}); eq('GM: nothing to change → 400', r.status, 400);
  r = await call('GET', '/t1'); eq('GM reads with no sheet UT', r.body.ut, null); eq('GM view flagged', r.body.isGm, true);

  server.close();
  console.log(`${fail ? '❌' : '✅'} lounge: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
