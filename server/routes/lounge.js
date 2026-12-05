const express = require('express');
const Table = require('../models/Table');
const Character = require('../models/Character');
const requireAuth = require('../middleware/auth');
const requireAdmin = require('../middleware/adminAuth');
const logger = require('../logger');
const { MODULES, BY_ID, planBuild, snapshot } = require('../lounge');
const { notify } = require('../realtime');

/**
 * /api/lounge/:tableId — the party's Lounge (§20), one per table.
 *
 * The seat is the permission, as on the table: a seated player reads the island,
 * deposits into the pool and presses Build; the GM reads and sets anything.
 *
 * 🔒 THE PARTY POOL (owner, 2026-12-05). Build spends from `lounge.ut`, a balance on the
 * table; players DEPOSIT into it from their own sheet (`state.tokens.upgrade`).
 *
 * Build is ONE atomic update: it matches only if the module still stands where the plan
 * saw it AND the pool still holds the cost, so a double click or two players at once can
 * never build twice or overdraw. Deposit is two writes — take from the sheet (conditional
 * on the UT being there), then add to the pool — and the order means a crash between them
 * loses tokens rather than minting them.
 * ⚠️ Same hazard as every GM grant: a player whose sheet tab is open with UNSAVED edits
 * writes their old UT back on its next autosave (syncGate never overwrites a dirty sheet).
 */
const router = express.Router();
const MAX_LOG = 200;
const MAX_DEPOSIT = 1000;

const seated = (table, userId) => (table.seats || []).some(s => s.userId === String(userId));
const levelsOf = (table) => (table.lounge && table.lounge.levels) || {};
const poolOf = (table) => Math.max(0, Math.floor(Number(table.lounge && table.lounge.ut) || 0));
const fail = (res, where, err) => { logger.error(`${where} failed`, { message: err.message }); res.status(500).json({ error: 'Server error' }); };
const pushLog = (entries) => ({ 'lounge.log': { $each: entries, $slice: -MAX_LOG } });
const view = (table, extra = {}) => ({
  tableId: String(table._id), name: table.name,
  open: !!(table.lounge && table.lounge.open),
  pool: poolOf(table),
  levels: snapshot(levelsOf(table)),
  log: ((table.lounge && table.lounge.log) || []).slice(-20),
  ...extra,
});

async function readSheet(userId) {
  const c = await Character.findOne({ userId: String(userId) }).lean();
  const st = (c && c.state) || {};
  return { ut: Math.max(0, Math.floor(Number(st.tokens && st.tokens.upgrade) || 0)), name: (st.identity && st.identity.name) || '' };
}
async function loadFor(req, res) {
  const table = await Table.findById(req.params.tableId).lean();
  if (!table) { res.status(404).json({ error: 'Table not found' }); return null; }
  if (!req.isAdmin && !seated(table, req.userId)) { res.status(403).json({ error: 'You are not seated at this table' }); return null; }
  return table;
}

// GET /api/lounge/:tableId — the island, for a seated player or the GM
router.get('/:tableId', requireAuth, async (req, res) => {
  try {
    const table = await loadFor(req, res); if (!table) return;
    const me = req.isAdmin ? { ut: null } : await readSheet(req.userId);
    res.json(view(table, { ut: me.ut, isGm: !!req.isAdmin }));
  } catch (err) { fail(res, 'GET /api/lounge', err); }
});

// POST /api/lounge/:tableId/deposit { amount } — move UT from the caller's sheet into the pool
router.post('/:tableId/deposit', requireAuth, async (req, res) => {
  try {
    const table = await loadFor(req, res); if (!table) return;
    if (req.isAdmin && !seated(table, req.userId)) return res.status(400).json({ error: 'The GM sets the pool with PATCH, not a deposit' });
    if (!(table.lounge && table.lounge.open)) return res.status(409).json({ error: 'The Lounge is not open yet' });
    const amount = Math.floor(Number((req.body || {}).amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > MAX_DEPOSIT) return res.status(400).json({ error: `amount must be 1–${MAX_DEPOSIT}` });
    const paid = await Character.findOneAndUpdate(
      { userId: String(req.userId), 'state.tokens.upgrade': { $gte: amount } },
      { $inc: { 'state.tokens.upgrade': -amount } }, { new: true });
    if (!paid) return res.status(402).json({ error: `Your sheet does not have ${amount} UT` });
    const name = (paid.state && paid.state.identity && paid.state.identity.name) || '';
    const entry = { kind: 'deposit', cost: amount, by: String(req.userId), name, at: new Date() };
    const after = await Table.findOneAndUpdate({ _id: table._id }, { $inc: { 'lounge.ut': amount }, $push: pushLog([entry]) }, { new: true });
    logger.info(`LOUNGE DEPOSIT table=${table._id} amount=${amount} by=${req.userId}`);
    notify(table._id, 'lounge', { deposit: amount, by: name || String(req.userId) });
    res.status(201).json(view(after, { ut: Math.max(0, Math.floor(Number(paid.state.tokens.upgrade) || 0)) }));
  } catch (err) { fail(res, 'POST /api/lounge/deposit', err); }
});

// POST /api/lounge/:tableId/build { moduleId } — raise one module a level, paid from the pool
router.post('/:tableId/build', requireAuth, async (req, res) => {
  try {
    const table = await loadFor(req, res); if (!table) return;
    if (!(table.lounge && table.lounge.open) && !req.isAdmin) return res.status(409).json({ error: 'The Lounge is not open yet' });
    const moduleId = String((req.body || {}).moduleId || '');
    const pool = poolOf(table);
    const plan = planBuild(levelsOf(table), moduleId, pool);
    if (!plan.ok) return res.status(plan.status).json({ error: plan.error.replace('you have', 'the pool has') });

    const path = `lounge.levels.${moduleId}`;
    const stored = levelsOf(table)[moduleId];
    const me = req.isAdmin ? { name: 'GM' } : await readSheet(req.userId);
    const entry = { kind: 'build', moduleId, level: plan.level, cost: plan.cost, by: String(req.userId || 'gm'), name: me.name, at: new Date() };
    const filter = { _id: table._id, [path]: stored === undefined ? { $exists: false } : stored };
    if (plan.cost > 0) filter['lounge.ut'] = { $gte: plan.cost };
    const update = { $set: { [path]: plan.level }, $push: pushLog([entry]) };
    if (plan.cost > 0) update.$inc = { 'lounge.ut': -plan.cost };
    const after = await Table.findOneAndUpdate(filter, update, { new: true });
    if (!after) return res.status(409).json({ error: 'Someone just built or spent — look again' });
    logger.info(`LOUNGE BUILD table=${table._id} module=${moduleId} level=${plan.level} cost=${plan.cost} by=${req.userId}`);
    notify(table._id, 'lounge', { moduleId, level: plan.level, by: me.name || String(req.userId) });
    res.status(201).json(view(after, { ut: me.ut ?? null, built: { moduleId, level: plan.level, cost: plan.cost } }));
  } catch (err) { fail(res, 'POST /api/lounge/build', err); }
});

// ── GM ───────────────────────────────────────────────────────────────────────
// PATCH /api/lounge/:tableId { open?, pool?, levels?: { id: 0–3 } } — open the gate, set
// the pool, or set a module's level directly (a correction or a grant). Charges nobody.
router.patch('/:tableId', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const set = {}, log = [];
    if (body.open != null) set['lounge.open'] = !!body.open;
    if (body.pool != null) {
      const n = Math.floor(Number(body.pool));
      if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'pool must be 0 or more' });
      set['lounge.ut'] = n;
      log.push({ kind: 'gm', cost: n, by: 'gm', name: 'GM set the pool', at: new Date() });
    }
    if (body.levels && typeof body.levels === 'object') {
      for (const [id, v] of Object.entries(body.levels)) {
        const m = BY_ID[id]; if (!m) return res.status(400).json({ error: `No such module: ${id}` });
        const n = Math.floor(Number(v));
        if (!Number.isFinite(n) || n < 0 || n > m.levels) return res.status(400).json({ error: `${id}: level must be 0–${m.levels}` });
        set[`lounge.levels.${id}`] = n;
        log.push({ kind: 'gm', moduleId: id, level: n, cost: 0, by: 'gm', name: 'GM', at: new Date() });
      }
    }
    if (!Object.keys(set).length) return res.status(400).json({ error: 'Nothing to change' });
    const update = { $set: set };
    if (log.length) update.$push = pushLog(log);
    const table = await Table.findOneAndUpdate({ _id: req.params.tableId }, update, { new: true });
    if (!table) return res.status(404).json({ error: 'Table not found' });
    notify(table._id, 'lounge', { gm: true });
    res.json(view(table, { ut: null, isGm: true }));
  } catch (err) { fail(res, 'PATCH /api/lounge', err); }
});

module.exports = router;
module.exports.MODULES = MODULES;
