const express = require('express');
const GameSession = require('../models/GameSession');
const requireAdmin = require('../middleware/adminAuth');
const logger = require('../logger');
const { normSessionPatch, normBeat, logEntry, LIMITS } = require('../utils/sessionScript');

/**
 * /api/sessions — the GM's session scripts (Script tab). Admin-only throughout.
 *
 *   GET    /                  list (optionally ?tableId=), newest number first, no log
 *   GET    /:id               one session, whole
 *   POST   /                  create { title, tableId?, number?, summary?, floor?, beats? }
 *   PUT    /:id               prep edit (title, summary, tableId, number, floor, beats)
 *   DELETE /:id
 *   POST   /:id/start         planned → live
 *   POST   /:id/end           live → done, { recap }
 *   POST   /:id/reopen        done → live (a recap is kept)
 *   PATCH  /:id/recap         { recap } — editable after the session too
 *   POST   /:id/beats         add an IMPROVISED beat while running
 *   POST   /:id/beats/:beatId/done   { done }
 *   POST   /:id/rewards/:rewardId/given  { userId, label? } — record a give
 *   POST   /:id/log           { text } — a quick note
 *
 * The route RECORDS a give; it does not perform one. The client calls the
 * existing give/grant route first (items, achievements, marks) and records
 * here only on success, so the log never claims something the sheet lacks.
 */
const router = express.Router();
router.use(requireAdmin);

const MAX_LOG = 3000;

function pushLog(s, kind, text, userId) {
  s.log = s.log || [];
  s.log.push(logEntry(kind, text, userId));
  if (s.log.length > MAX_LOG) s.log = s.log.slice(-MAX_LOG);
  if (s.markModified) s.markModified('log');
}

async function load(req, res) {
  const s = await GameSession.findById(req.params.id);
  if (!s) { res.status(404).json({ error: 'Session not found' }); return null; }
  return s;
}

const plain = (s) => (s && s.toObject ? s.toObject() : s);

router.get('/', async (req, res) => {
  try {
    const q = req.query.tableId != null ? { tableId: String(req.query.tableId) } : {};
    const rows = await GameSession.find(q).sort({ number: -1, createdAt: -1 }).lean();
    res.json(rows.map(r => {
      const { log, ...rest } = r;
      return { ...rest, logCount: (log || []).length };
    }));
  } catch (err) { logger.error(`sessions list: ${err.message}`); res.status(500).json({ error: 'Server error' }); }
});

router.get('/:id', async (req, res) => {
  try { const s = await load(req, res); if (s) res.json(plain(s)); }
  catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/', async (req, res) => {
  try {
    const data = normSessionPatch(req.body || {});
    if (!data.title) return res.status(400).json({ error: 'A session needs a title' });
    if (data.number == null) {
      const same = await GameSession.find({ tableId: data.tableId || '' }).lean();
      data.number = same.reduce((m, r) => Math.max(m, r.number || 0), 0) + 1;
    }
    const s = await GameSession.create({ ...data, status: 'planned' });
    logger.info(`SESSION CREATE  #${s.number} "${s.title}"`);
    res.status(201).json(plain(s));
  } catch (err) { logger.error(`session create: ${err.message}`); res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    const patch = normSessionPatch(req.body || {}, plain(s));
    if (patch.title === '') return res.status(400).json({ error: 'A session needs a title' });
    Object.assign(s, patch);
    if (patch.beats && s.markModified) s.markModified('beats');
    await s.save();
    res.json(plain(s));
  } catch (err) { logger.error(`session update: ${err.message}`); res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    await s.deleteOne();
    logger.warn(`SESSION DELETE  #${s.number} "${s.title}"`);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/start', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    if (s.status === 'live') return res.json(plain(s));
    if (s.status === 'done') return res.status(409).json({ error: 'Session is done — reopen it instead' });
    s.status = 'live';
    s.startedAt = new Date();
    pushLog(s, 'system', 'Session started');
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/end', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    if (s.status !== 'live') return res.status(409).json({ error: 'Only a live session can end' });
    s.status = 'done';
    s.endedAt = new Date();
    if (req.body && req.body.recap != null) s.recap = String(req.body.recap).slice(0, LIMITS.recap);
    pushLog(s, 'system', 'Session ended');
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/reopen', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    if (s.status !== 'done') return res.status(409).json({ error: 'Only a done session can reopen' });
    s.status = 'live';
    s.endedAt = null;
    pushLog(s, 'system', 'Session reopened');
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.patch('/:id/recap', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    s.recap = String((req.body && req.body.recap) || '').slice(0, LIMITS.recap);
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/beats', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    const beat = normBeat({ ...(req.body || {}), improvised: true, done: false });
    if (!beat.title) return res.status(400).json({ error: 'A beat needs a title' });
    s.beats = [...(s.beats || []).map(b => (b.toObject ? b.toObject() : b)), beat];
    if (s.markModified) s.markModified('beats');
    pushLog(s, 'beat', `Improvised: ${beat.title}`);
    await s.save();
    res.status(201).json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/beats/:beatId/done', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    const beat = (s.beats || []).find(b => b.beatId === req.params.beatId);
    if (!beat) return res.status(404).json({ error: 'Beat not found' });
    const done = req.body && req.body.done != null ? !!req.body.done : !beat.done;
    if (beat.done !== done) {
      beat.done = done;
      beat.doneAt = done ? new Date() : null;
      if (s.markModified) s.markModified('beats');
      pushLog(s, 'beat', `${done ? 'Done' : 'Reopened'}: ${beat.title || 'beat'}`);
      await s.save();
    }
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/rewards/:rewardId/given', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    const userId = String((req.body && req.body.userId) || '').slice(0, 64);
    if (!userId) return res.status(400).json({ error: 'userId required' });
    let reward = null;
    for (const b of s.beats || []) {
      reward = (b.rewards || []).find(r => r.rewardId === req.params.rewardId);
      if (reward) break;
    }
    if (!reward) return res.status(404).json({ error: 'Reward not found' });
    reward.given = reward.given || [];
    reward.given.push({ userId, at: new Date() });
    if (s.markModified) s.markModified('beats');
    const who = String((req.body && req.body.label) || userId).slice(0, 80);
    pushLog(s, 'give', `Gave ${reward.qty > 1 ? reward.qty + '× ' : ''}${reward.name} → ${who}`, userId);
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/log', async (req, res) => {
  try {
    const s = await load(req, res); if (!s) return;
    const text = String((req.body && req.body.text) || '').trim();
    if (!text) return res.status(400).json({ error: 'Empty note' });
    pushLog(s, 'note', text);
    await s.save();
    res.json(plain(s));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
