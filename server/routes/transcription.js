/**
 * /api/transcription — session transcription (2026-12-01, owner ruling: local Whisper).
 *
 *   Browser (each seated player, their own mic) ──clips──▶ this server (queued)
 *   GM's PC: tools/transcribe-helper ──claim──▶ this server ──audio──▶ Whisper
 *                                    ──text───▶ this server (audio deleted)
 *
 * Three audiences, three gates:
 *   player  requireAuth + the SEAT + their own `yes`   — consent, send clips, see state
 *   GM      requireAdmin                               — start/pause/end, read the transcript
 *   helper  X-Worker-Key == TRANSCRIBE_WORKER_KEY       — claim clips, post text
 * The helper only makes outgoing requests, so nothing on the GM's network is exposed.
 */
const express = require('express');
const Table = require('../models/Table');
const Recording = require('../models/Recording');
const TranscriptSegment = require('../models/TranscriptSegment');
const Message = require('../models/Message');
const User = require('../models/User');
const Character = require('../models/Character');
const requireAuth = require('../middleware/auth');
const requireAdmin = require('../middleware/adminAuth');
const logger = require('../logger');
const { notify } = require('../realtime');
const T = require('../transcription');
const recap = require('../recap');
const GameSession = require('../models/GameSession');

const router = express.Router();

const fail = (res, where, err) => { logger.error(`${where} failed`, { message: err.message }); res.status(500).json({ error: 'Server error' }); };
const isSeated = (table, userId) => (table?.seats || []).some(s => s.userId === String(userId));
const currentRecording = (tableId) => Recording.findOne({ tableId: String(tableId), status: { $in: ['live', 'paused'] } });

function publicRecording(rec, userId) {
  if (!rec) return null;
  return { _id: rec._id, status: rec.status, startedAt: rec.startedAt, sessionId: rec.sessionId, myConsent: T.consentOf(rec, userId) };
}

async function speakerName(userId) {
  const ch = await Character.findOne({ userId: String(userId) }).lean();
  const name = ch?.state?.identity?.name;
  if (name && String(name).trim()) return String(name).trim().slice(0, 60);
  const u = await User.findById(userId).lean();
  return u?.username || 'Unknown';
}

// ── Worker (the GM's local Whisper helper) ───────────────────────────────────
// Registered first so the /worker paths are never read as a table id.
function requireWorker(req, res, next) {
  if (!process.env.TRANSCRIBE_WORKER_KEY) return res.status(503).json({ error: 'TRANSCRIBE_WORKER_KEY is not set on the server — add it in the Render dashboard.' });
  if (!T.workerKeyOk(req.get('x-worker-key'), process.env.TRANSCRIBE_WORKER_KEY)) return res.status(401).json({ error: 'Bad worker key' });
  next();
}

// GET /worker/ping — the helper's start-up check: key right, and how much is waiting.
router.get('/worker/ping', requireWorker, async (req, res) => {
  try { res.json({ ok: true, queued: await TranscriptSegment.countDocuments({ status: 'queued' }) }); }
  catch (err) { fail(res, 'worker ping', err); }
});

// POST /worker/claim { max } — hand out up to `max` waiting clips, oldest first.
router.post('/worker/claim', requireWorker, async (req, res) => {
  try {
    const now = Date.now();
    const stale = new Date(now - T.CLAIM_STALE_MS);
    // Clips claimed by a helper that never answered: give up after MAX_ATTEMPTS, else requeue.
    await TranscriptSegment.updateMany({ status: 'working', claimedAt: { $lt: stale }, attempts: { $gte: T.MAX_ATTEMPTS } },
      { $set: { status: 'failed', audio: '', error: 'no answer from the helper' } });
    await TranscriptSegment.updateMany({ status: 'working', claimedAt: { $lt: stale } }, { $set: { status: 'queued' } });

    const max = Math.max(1, Math.min(8, Math.round(Number(req.body?.max) || 1)));
    const clips = [];
    const vocabCache = {};
    for (let i = 0; i < max; i++) {
      const s = await TranscriptSegment.findOneAndUpdate({ status: 'queued' },
        { $set: { status: 'working', claimedAt: new Date(now) }, $inc: { attempts: 1 } },
        { sort: { startedAt: 1 }, new: true });
      if (!s) break;
      if (!(s.recordingId in vocabCache)) vocabCache[s.recordingId] = (await Recording.findById(s.recordingId).lean())?.vocab || '';
      clips.push({ id: String(s._id), audio: s.audio, mime: s.mime, speaker: s.speaker, prompt: vocabCache[s.recordingId] });
    }
    res.json({ clips });
  } catch (err) { fail(res, 'worker claim', err); }
});

// POST /worker/clips/:id { text } | { error } — the result. Either way the audio is deleted.
router.post('/worker/clips/:id', requireWorker, async (req, res) => {
  try {
    const s = await TranscriptSegment.findById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Clip not found' });
    if (s.status !== 'working') return res.status(409).json({ error: `clip is ${s.status}` });
    if (req.body?.error) {
      s.error = String(req.body.error).slice(0, 300);
      s.status = s.attempts >= T.MAX_ATTEMPTS ? 'failed' : 'queued';
      if (s.status === 'failed') s.audio = '';
    } else {
      s.text = T.cleanText(req.body?.text);
      s.status = 'done';
      s.audio = '';
      s.error = '';
    }
    await s.save();
    if (s.status === 'done' && s.text) notify(s.tableId, 'transcript', { recordingId: s.recordingId });
    res.json({ ok: true, status: s.status });
  } catch (err) { fail(res, 'worker result', err); }
});

// ── Player side ──────────────────────────────────────────────────────────────

// GET /tables/:tableId — is this table being recorded, and what did I answer?
router.get('/tables/:tableId', requireAuth, async (req, res) => {
  try {
    const table = await Table.findById(req.params.tableId).lean();
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (!req.isAdmin && !isSeated(table, req.userId)) return res.status(403).json({ error: 'Not seated at this table' });
    res.json({ recording: publicRecording(await currentRecording(table._id), req.userId) });
  } catch (err) { fail(res, 'transcription state', err); }
});

// POST /tables/:tableId/consent { answer: 'yes'|'no' } — for THIS recording only.
router.post('/tables/:tableId/consent', requireAuth, async (req, res) => {
  try {
    const answer = req.body?.answer;
    if (!['yes', 'no'].includes(answer)) return res.status(400).json({ error: "answer must be 'yes' or 'no'" });
    const table = await Table.findById(req.params.tableId).lean();
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (!req.isAdmin && !isSeated(table, req.userId)) return res.status(403).json({ error: 'Not seated at this table' });
    const rec = await currentRecording(table._id);
    if (!rec) return res.status(409).json({ error: 'No recording on this table' });
    rec.consents = (rec.consents || []).filter(c => c.userId !== String(req.userId));
    rec.consents.push({ userId: String(req.userId), answer, answeredAt: new Date() });
    rec.markModified && rec.markModified('consents');
    await rec.save();
    notify(table._id, 'transcription', { consent: answer });
    res.json({ recording: publicRecording(rec, req.userId) });
  } catch (err) { fail(res, 'transcription consent', err); }
});

// POST /tables/:tableId/clips { audio, mime, startedAt, durationMs } — one clip of MY mic.
router.post('/tables/:tableId/clips', requireAuth, async (req, res) => {
  try {
    const problem = T.clipProblem(req.body);
    if (problem) return res.status(400).json({ error: problem });
    const table = await Table.findById(req.params.tableId).lean();
    if (!table) return res.status(404).json({ error: 'Table not found' });
    const rec = await currentRecording(table._id);
    const refusal = T.sendProblem(rec, req.isAdmin || isSeated(table, req.userId), req.userId);
    if (refusal) return res.status(409).json({ error: refusal });
    const s = await TranscriptSegment.create({
      recordingId: String(rec._id), tableId: String(table._id), sessionId: rec.sessionId || '',
      userId: String(req.userId), speaker: await speakerName(req.userId),
      startedAt: T.clipStart(req.body.startedAt, rec.startedAt, Date.now(), req.body.sentAt), durationMs: Math.round(Number(req.body.durationMs)),
      audio: req.body.audio, mime: T.baseMime(req.body.mime), status: 'queued',
    });
    res.status(202).json({ id: s._id, status: 'queued' });
  } catch (err) { fail(res, 'transcription clip', err); }
});

// ── GM side ──────────────────────────────────────────────────────────────────

// POST /tables/:tableId/start { sessionId?, vocab? } — one recording at a time per table.
router.post('/tables/:tableId/start', requireAdmin, async (req, res) => {
  try {
    const table = await Table.findById(req.params.tableId).lean();
    if (!table) return res.status(404).json({ error: 'Table not found' });
    const existing = await currentRecording(table._id);
    if (existing) return res.status(409).json({ error: 'This table is already recording', recording: existing });
    const rec = await Recording.create({
      tableId: String(table._id), sessionId: String(req.body?.sessionId || ''), status: 'live',
      vocab: String(req.body?.vocab || '').slice(0, 1000), startedBy: String(req.userId), startedAt: new Date(),
    });
    logger.info(`RECORDING START table=${table._id} recording=${rec._id}`);
    notify(table._id, 'transcription', { status: 'live' });
    res.status(201).json({ recording: rec });
  } catch (err) { fail(res, 'transcription start', err); }
});

// PATCH /recordings/:id { status?, sessionId?, vocab? } — pause, resume, end, attach to a session.
router.patch('/recordings/:id', requireAdmin, async (req, res) => {
  try {
    const rec = await Recording.findById(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Recording not found' });
    const b = req.body || {};
    if (b.status != null) {
      if (!['live', 'paused', 'ended'].includes(b.status)) return res.status(400).json({ error: 'status must be live, paused or ended' });
      if (rec.status === 'ended') return res.status(409).json({ error: 'recording has ended' });
      rec.status = b.status;
      if (b.status === 'ended') rec.endedAt = new Date();
    }
    if (b.sessionId != null) rec.sessionId = String(b.sessionId);
    if (b.vocab != null) rec.vocab = String(b.vocab).slice(0, 1000);
    await rec.save();
    if (b.sessionId != null) await TranscriptSegment.updateMany({ recordingId: String(rec._id) }, { $set: { sessionId: rec.sessionId } });
    notify(rec.tableId, 'transcription', { status: rec.status });
    res.json({ recording: rec });
  } catch (err) { fail(res, 'transcription update', err); }
});

// GET /tables/:tableId/recordings — the GM's list, newest first.
router.get('/tables/:tableId/recordings', requireAdmin, async (req, res) => {
  try { res.json({ recordings: await Recording.find({ tableId: String(req.params.tableId) }).sort({ startedAt: -1 }).lean() }); }
  catch (err) { fail(res, 'recording list', err); }
});

// GET /recordings/:id/transcript — the merged timeline (speech + the table's own dice/skills/chat)
// plus how many clips are still waiting, so the GM can see the helper keeping up.
router.get('/recordings/:id/transcript', requireAdmin, async (req, res) => {
  try {
    const rec = await Recording.findById(req.params.id).lean();
    if (!rec) return res.status(404).json({ error: 'Recording not found' });
    const segs = await TranscriptSegment.find({ recordingId: String(rec._id) }).select('-audio').sort({ startedAt: 1 }).lean();
    const until = rec.endedAt || new Date();
    const msgs = await Message.find({ tableId: String(rec.tableId), createdAt: { $gte: rec.startedAt, $lte: until } }).sort({ createdAt: 1 }).lean();
    const counts = { queued: 0, working: 0, done: 0, failed: 0 };
    segs.forEach(s => { counts[s.status] = (counts[s.status] || 0) + 1; });
    res.json({ recording: rec, counts, timeline: T.buildTimeline(segs, msgs) });
  } catch (err) { fail(res, 'transcript read', err); }
});

// Plain-text form of a recap, for the session record's own `recap` string.
function recapText(r) {
  const lines = [r.overview, ''];
  for (const p of r.players) {
    lines.push(p.name + ':');
    p.beats.forEach(b => lines.push('  - ' + b.text));
  }
  return lines.join('\n').trim();
}

// POST /recordings/:id/recap — write the play-by-play with Claude. Re-running replaces it.
// The linked session's own recap is filled only when it is EMPTY: the GM's words win.
router.post('/recordings/:id/recap', requireAdmin, async (req, res) => {
  try {
    const rec = await Recording.findById(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Recording not found' });
    const waiting = await TranscriptSegment.countDocuments({ recordingId: String(rec._id), status: { $in: ['queued', 'working'] } });
    if (waiting && !req.body?.force) return res.status(409).json({ error: `${waiting} clip(s) are still waiting for your PC's helper. Summarise anyway?`, waiting });
    const segs = await TranscriptSegment.find({ recordingId: String(rec._id) }).select('-audio').sort({ startedAt: 1 }).lean();
    const msgs = await Message.find({ tableId: String(rec.tableId), createdAt: { $gte: rec.startedAt, $lte: rec.endedAt || new Date() } }).sort({ createdAt: 1 }).lean();
    const roster = {};
    segs.forEach(s => { roster[s.speaker] = s.userId; });
    let out;
    try { out = await recap.writeRecap({ timeline: T.buildTimeline(segs, msgs), startedAt: rec.startedAt, roster }); }
    catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
    rec.recap = out;
    rec.markModified && rec.markModified('recap');
    await rec.save();
    let sessionUpdated = false;
    if (rec.sessionId) {
      const gs = await GameSession.findById(rec.sessionId);
      if (gs && !String(gs.recap || '').trim()) { gs.recap = recapText(out); await gs.save(); sessionUpdated = true; }
    }
    logger.info(`RECAP recording=${rec._id} players=${out.players.length} model=${out.model}`);
    res.json({ recap: out, sessionUpdated });
  } catch (err) { fail(res, 'recap', err); }
});

// PATCH /recordings/:id/awards/:idx { state: 'granted'|'dismissed'|'pending' } — the GM's verdict.
router.patch('/recordings/:id/awards/:idx', requireAdmin, async (req, res) => {
  try {
    const state = req.body?.state;
    if (!['granted', 'dismissed', 'pending'].includes(state)) return res.status(400).json({ error: 'state must be granted, dismissed or pending' });
    const rec = await Recording.findById(req.params.id);
    if (!rec?.recap) return res.status(404).json({ error: 'No recap on this recording' });
    const idx = Number(req.params.idx);
    const award = rec.recap.players.flatMap(p => p.awards).find(a => a.idx === idx);
    if (!award) return res.status(404).json({ error: 'Award not found' });
    award.state = state;
    rec.markModified && rec.markModified('recap');
    await rec.save();
    res.json({ award });
  } catch (err) { fail(res, 'award state', err); }
});

module.exports = router;
