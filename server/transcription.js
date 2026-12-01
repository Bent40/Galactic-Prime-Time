/**
 * transcription.js — the pure rules of session transcription (2026-12-01).
 * No database, no express: the router calls these, and test-transcription.js
 * pins them. Owner ruling 2026-12-01: speech-to-text runs as LOCAL WHISPER on
 * the GM's own PC, which claims clips from the server and posts text back.
 */
const crypto = require('crypto');

// A ~30 s Opus clip is ~100–150 KB of base64. 3M characters (~2.2 MB) is a
// generous ceiling that still keeps a TranscriptSegment far under Mongo's 16 MB.
const MAX_AUDIO_CHARS = 3_000_000;
const MAX_CLIP_MS = 120_000;
const AUDIO_MIMES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg'];
// A claimed clip the helper never answered (PC asleep, helper killed) goes back
// in the queue after this long; after MAX_ATTEMPTS claims it is given up on.
const CLAIM_STALE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const MAX_TEXT = 5000;

const baseMime = m => String(m || '').split(';')[0].trim().toLowerCase();

/** What is wrong with an uploaded clip, or null. */
function clipProblem(c) {
  if (!c || typeof c !== 'object') return 'clip required';
  if (typeof c.audio !== 'string' || !c.audio) return 'audio required (base64)';
  if (c.audio.length > MAX_AUDIO_CHARS) return `audio too large (max ${MAX_AUDIO_CHARS} chars)`;
  if (!/^[A-Za-z0-9+/=]+$/.test(c.audio)) return 'audio must be plain base64 (no data: prefix)';
  if (!AUDIO_MIMES.includes(baseMime(c.mime))) return `unsupported audio type ${baseMime(c.mime) || '(none)'}`;
  const d = Number(c.durationMs);
  if (!Number.isFinite(d) || d <= 0 || d > MAX_CLIP_MS) return `durationMs must be 1–${MAX_CLIP_MS}`;
  return null;
}

/**
 * When the clip started, on the SERVER's clock. Each browser has its own clock, so
 * the browser sends both when the clip started and when it sent it (`sentAt`); the
 * difference is an age the server subtracts from its own now, which cancels any
 * skew between players. Then it is clamped — never in the future, never before the
 * recording began — so one bad clock cannot scramble the timeline.
 */
function clipStart(claimed, recordingStartedAt, now = Date.now(), sentAt = null) {
  const c = new Date(claimed).getTime(), sent = new Date(sentAt).getTime();
  const t = Number.isFinite(c) && Number.isFinite(sent) && sent >= c ? now - (sent - c) : c;
  const floor = new Date(recordingStartedAt).getTime();
  if (!Number.isFinite(t)) return new Date(now);
  return new Date(Math.min(now, Math.max(floor, t)));
}

const consentOf = (rec, userId) => (rec?.consents || []).find(c => c.userId === String(userId))?.answer || null;

/**
 * May this user's mic be accepted right now? Returns null (yes) or the reason.
 * The seat is the permission, the recording must be live, and the player must
 * have said yes — the GM included, who is just another mic.
 */
function sendProblem(rec, seatedOrAdmin, userId) {
  if (!seatedOrAdmin) return 'not seated at this table';
  if (!rec) return 'no recording on this table';
  if (rec.status !== 'live') return `recording is ${rec.status}`;
  if (consentOf(rec, userId) !== 'yes') return 'this player has not agreed to be recorded';
  return null;
}

/** Shared-secret check for the local helper, constant-time. Unset key = worker routes closed. */
function workerKeyOk(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Tidy what Whisper sends back. Whisper hallucinates stock phrases on near-silence; drop those. */
const PHANTOMS = [/^thanks? (you )?for watching[.!]?$/i, /^thank you\.?$/i, /^you$/i, /^\.+$/, /^subtitles by/i];
function cleanText(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  return PHANTOMS.some(p => p.test(s)) ? '' : s;
}

/**
 * One timeline from transcript lines and the table's own log (dice, skills, chat).
 * Ordered by time; ties keep speech before the roll it announced. Empty lines and
 * unfinished clips are left out — the recap must only read what was said.
 */
function buildTimeline(segments = [], messages = []) {
  const lines = segments
    .filter(s => s.status === 'done' && s.text)
    .map(s => ({ at: new Date(s.startedAt).toISOString(), kind: 'speech', who: s.speaker, userId: s.userId, text: s.text, ref: String(s._id) }));
  const events = messages.map(m => ({
    at: new Date(m.createdAt).toISOString(), kind: m.kind || 'say', who: m.senderName, userId: String(m.sender || ''),
    text: m.kind === 'roll' && m.roll ? `${m.text}` : m.text, ref: String(m._id),
  }));
  const order = { speech: 0, say: 1, skill: 2, roll: 3 };
  return [...lines, ...events].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : (order[a.kind] ?? 9) - (order[b.kind] ?? 9)));
}

module.exports = {
  MAX_AUDIO_CHARS, MAX_CLIP_MS, AUDIO_MIMES, CLAIM_STALE_MS, MAX_ATTEMPTS,
  baseMime, clipProblem, clipStart, consentOf, sendProblem, workerKeyOk, cleanText, buildTimeline,
};
