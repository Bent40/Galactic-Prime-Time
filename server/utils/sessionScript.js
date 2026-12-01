/**
 * sessionScript.js — whitelist and coerce a GM session script (GameSession).
 *
 * Pure functions, no Mongoose and no Express, so the route stays thin and the
 * rules are testable on their own. Every field a client sends goes through here;
 * anything not named is dropped.
 */
const BEAT_KINDS = ['scene', 'encounter', 'reveal', 'reward', 'note'];
const REWARD_KINDS = ['item', 'achievement', 'mark', 'box', 'other'];
// A reward's recipient: one player's userId, or one of these words.
//   party — one copy, the party decides who carries it
//   each  — one copy per seated / listed player
//   tbd   — decided at the table (the parasites are the canonical case)
const RECIPIENT_WORDS = ['party', 'each', 'tbd'];
const STATUSES = ['planned', 'live', 'done'];
const LOG_KINDS = ['note', 'beat', 'give', 'system'];

const LIMITS = { title: 120, summary: 4000, beatTitle: 120, beatBody: 6000, name: 120, recap: 20000, logText: 2000 };
const MAX_BEATS = 100;
const MAX_ENEMIES = 30;
const MAX_REWARDS = 40;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const str = (v, max) => (v == null ? '' : String(v)).slice(0, max);
const int = (v, def, min, max) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
};

function normEnemy(e) {
  if (!e || typeof e !== 'object') return null;
  const enemyId = str(e.enemyId, 64);
  const name = str(e.name, LIMITS.name);
  if (!enemyId && !name) return null;
  return { enemyId, name, count: int(e.count, 1, 1, 999), budget: int(e.budget, 0, 0, 100000) };
}

function normRecipient(to) {
  const s = str(to, 64).trim();
  if (!s) return 'tbd';
  return s;   // a word from RECIPIENT_WORDS, or a userId
}

function normGiven(g) {
  if (!g || typeof g !== 'object') return null;
  const userId = str(g.userId, 64);
  if (!userId) return null;
  return { userId, at: g.at ? new Date(g.at) : new Date() };
}

// `existing` is the stored reward with the same id: a prep edit must never wipe
// the record of what was already handed out, so `given` is kept from storage.
function normReward(r, existing) {
  if (!r || typeof r !== 'object') return null;
  const kind = REWARD_KINDS.includes(r.kind) ? r.kind : 'other';
  const name = str(r.name, LIMITS.name).trim();
  if (!name) return null;
  return {
    rewardId: str(r.rewardId, 40) || uid(),
    kind,
    refId: str(r.refId, 64),
    name,
    detail: str(r.detail, 500),
    qty: int(r.qty, 1, 1, 999),
    to: normRecipient(r.to),
    given: existing ? (existing.given || []) : ((Array.isArray(r.given) ? r.given : []).map(normGiven).filter(Boolean)),
  };
}

function normBeat(b, existing) {
  if (!b || typeof b !== 'object') return null;
  const kind = BEAT_KINDS.includes(b.kind) ? b.kind : 'scene';
  const prevRewards = new Map(((existing && existing.rewards) || []).map(r => [r.rewardId, r]));
  return {
    beatId: str(b.beatId, 40) || uid(),
    kind,
    title: str(b.title, LIMITS.beatTitle),
    body: str(b.body, LIMITS.beatBody),
    gmOnly: !!b.gmOnly,
    // done/doneAt belong to the run, not to prep; keep the stored values
    done: existing ? !!existing.done : !!b.done,
    doneAt: existing ? (existing.doneAt || null) : null,
    improvised: existing ? !!existing.improvised : !!b.improvised,
    enemies: (Array.isArray(b.enemies) ? b.enemies : []).slice(0, MAX_ENEMIES).map(normEnemy).filter(Boolean),
    mapId: str(b.mapId, 64),
    mapName: str(b.mapName, LIMITS.name),
    cueName: str(b.cueName, 60),
    rewards: (Array.isArray(b.rewards) ? b.rewards : []).slice(0, MAX_REWARDS)
      .map(r => normReward(r, r && prevRewards.get(r.rewardId))).filter(Boolean),
  };
}

function normBeats(beats, existingBeats = []) {
  const prev = new Map(existingBeats.map(b => [b.beatId, b]));
  return (Array.isArray(beats) ? beats : []).slice(0, MAX_BEATS)
    .map(b => normBeat(b, b && prev.get(b.beatId))).filter(Boolean);
}

/** The prep fields a PUT may set. Status, log and run timestamps have their own verbs. */
function normSessionPatch(body = {}, existing = {}) {
  const out = {};
  if (body.title != null) out.title = str(body.title, LIMITS.title).trim();
  if (body.summary != null) out.summary = str(body.summary, LIMITS.summary);
  if (body.tableId != null) out.tableId = str(body.tableId, 64);
  if (body.number != null) out.number = int(body.number, 1, 0, 100000);
  if (body.floor != null) out.floor = str(body.floor, 40);
  if (body.beats != null) out.beats = normBeats(body.beats, existing.beats || []);
  return out;
}

function logEntry(kind, text, userId = '') {
  return { at: new Date(), kind: LOG_KINDS.includes(kind) ? kind : 'note', text: str(text, LIMITS.logText), userId: str(userId, 64) };
}

module.exports = {
  BEAT_KINDS, REWARD_KINDS, RECIPIENT_WORDS, STATUSES, LOG_KINDS, LIMITS,
  normEnemy, normReward, normBeat, normBeats, normSessionPatch, logEntry, uid,
};
