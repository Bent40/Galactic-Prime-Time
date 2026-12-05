// sessionScript.js — pure helpers for the GM Script tab (no React).
// Tested by sessionScript.test.mjs:  node --experimental-detect-module client/src/sessionScript.test.mjs

export const BEAT_KINDS = [
  { id: 'scene',     label: 'Scene',     color: 'var(--text)' },
  { id: 'encounter', label: 'Encounter', color: 'var(--danger)' },
  { id: 'reveal',    label: 'Reveal',    color: 'var(--purple)' },
  { id: 'reward',    label: 'Reward',    color: 'var(--gold)' },
  { id: 'note',      label: 'Note',      color: 'var(--muted-text)' },
];
export const beatKind = (id) => BEAT_KINDS.find(k => k.id === id) || BEAT_KINDS[0];

export const REWARD_KINDS = [
  { id: 'item',        label: 'Item' },
  { id: 'achievement', label: 'Achievement' },
  { id: 'mark',        label: 'Mark / tag' },
  { id: 'box',         label: 'Lootbox' },
  { id: 'other',       label: 'Other' },
];

// Which reward kinds the app can hand out by itself. A lootbox is composed in
// the Box Builder (its contents are sealed server-side), and "other" is
// anything the GM hands over by hand — both are recorded, not performed.
export const AUTO_GIVE = new Set(['item', 'achievement', 'mark']);

export const RECIPIENT_LABELS = { party: 'party pick', each: 'each player', tbd: 'decide at table' };

/** A player's display name: character name, else username. */
export function playerLabel(p) {
  if (!p) return '';
  return p.characterName || p.username || String(p.userId);
}

/** Human label for a reward's recipient. */
export function recipientLabel(to, players = []) {
  if (RECIPIENT_LABELS[to]) return RECIPIENT_LABELS[to];
  const p = players.find(x => String(x.userId) === String(to));
  return p ? playerLabel(p) : 'unknown player';
}

/** Non-admin players with a character — the people a reward can go to. */
export function recipients(players = []) {
  return players.filter(p => !p.isAdmin && p.hasCharacter !== false);
}

/**
 * Who still needs this reward. A fixed player → that player until given once.
 * "each" → every player who has not had it yet. party / tbd → one give total,
 * so it is open until anybody has received it.
 */
export function outstanding(reward, players = []) {
  const given = new Set((reward.given || []).map(g => String(g.userId)));
  const to = reward.to;
  if (to === 'each') return recipients(players).filter(p => !given.has(String(p.userId))).map(p => String(p.userId));
  if (to === 'party' || to === 'tbd' || !to) return given.size ? [] : ['?'];
  return given.has(String(to)) ? [] : [String(to)];
}
export const isFullyGiven = (reward, players) => outstanding(reward, players).length === 0;

/** Every planned reward across a session, in beat order, with its beat. */
export function handouts(beats = []) {
  const out = [];
  for (const b of beats) for (const r of (b.rewards || [])) out.push({ ...r, beatId: b.beatId, beatTitle: b.title });
  return out;
}

/** Part budget of one enemy document: the sum of its body parts' max HP. */
export function enemyBudget(enemy) {
  if (!enemy) return 0;
  return (enemy.bodyParts || []).reduce((s, p) => s + (Number(p.maxHp) || 0), 0);
}

/** Enemies across every encounter, merged by id/name, with counts and total budget. */
export function enemiesOnDeck(beats = []) {
  const map = new Map();
  for (const b of beats) for (const e of (b.enemies || [])) {
    const key = e.enemyId || e.name;
    const cur = map.get(key) || { ...e, count: 0 };
    cur.count += Number(e.count) || 1;
    map.set(key, cur);
  }
  const list = [...map.values()];
  return { list, total: list.reduce((s, e) => s + (e.budget || 0) * e.count, 0) };
}

/** The most recent finished session before this one, on the same table. */
export function previousSession(sessions = [], current) {
  if (!current) return null;
  return sessions
    .filter(s => s._id !== current._id && (s.tableId || '') === (current.tableId || '') && s.status === 'done' && (s.number || 0) < (current.number || 0))
    .sort((a, b) => (b.number || 0) - (a.number || 0))[0] || null;
}

/** Beat progress for a session card. */
export function progress(beats = []) {
  return { total: beats.length, done: beats.filter(b => b.done).length };
}

/** A fresh beat of a kind, for the "add beat" buttons. */
export function newBeat(kind, makeId) {
  return { beatId: makeId(), kind, title: '', body: '', gmOnly: kind === 'reveal', done: false, enemies: [], rewards: [], mapId: '', mapName: '', cueName: '' };
}

/** The tag entry a Mark/tag reward adds to a sheet — same shape PlayerPanel writes. */
export function tagEntry(master, name, makeId) {
  const isMark = master?.kind === 'mark';
  return {
    id: makeId(),
    name: master?.name || name,
    state: isMark ? 'dormant' : 'active',
    effect: master?.effect || '',
    ...(isMark ? { kind: 'mark', activeNear: master.activeNear || '' } : {}),
  };
}

/** HH:MM for a log line. */
export function clock(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Turn an exported/hand-written session file into a POST body for /api/sessions.
 * Accepts the session object itself or `{ session: {...} }`. Run state (done, given,
 * status, log) is dropped so an import is always a fresh plan. Item and mark rewards
 * and encounter enemies are matched to the libraries BY NAME (case-insensitive), since
 * a file cannot know database ids; anything that does not match is listed in
 * `unresolved` and kept by name, to be picked in Prep.
 */
export function importSession(raw, { items = [], tags = [], enemies = [], makeId = () => Math.random().toString(36).slice(2, 10) } = {}) {
  const src = raw && typeof raw === 'object' && raw.session && typeof raw.session === 'object' ? raw.session : raw;
  if (!src || typeof src !== 'object' || Array.isArray(src)) throw new Error('Not a session file');
  const title = String(src.title || '').trim();
  if (!title) throw new Error('The file has no title');
  const byName = (list) => { const m = new Map(); for (const x of list) if (x && x.name) m.set(String(x.name).toLowerCase().trim(), x); return m; };
  const itemMap = byName(items), tagMap = byName(tags), enemyMap = byName(enemies);
  const unresolved = [];
  const beats = (Array.isArray(src.beats) ? src.beats : []).map(b => ({
    beatId: makeId(),
    kind: b.kind || 'scene',
    title: String(b.title || ''),
    body: String(b.body || ''),
    gmOnly: !!b.gmOnly,
    enemies: (Array.isArray(b.enemies) ? b.enemies : []).map(e => {
      const hit = e.enemyId ? null : enemyMap.get(String(e.name || '').toLowerCase().trim());
      if (!e.enemyId && !hit) unresolved.push(`enemy: ${e.name}`);
      return { enemyId: e.enemyId || hit?._id || '', name: hit?.name || e.name || '', count: e.count || 1, budget: e.budget || 0 };
    }),
    cueName: String(b.cueName || ''),
    mapName: String(b.mapName || ''),
    rewards: (Array.isArray(b.rewards) ? b.rewards : []).map(r => {
      const kind = r.kind || 'other';
      const map = kind === 'item' ? itemMap : kind === 'mark' ? tagMap : null;
      const hit = map && !r.refId ? map.get(String(r.name || '').toLowerCase().trim()) : null;
      if (map && !r.refId && !hit) unresolved.push(`${kind}: ${r.name}`);
      return { rewardId: makeId(), kind, refId: r.refId || hit?._id || '', name: hit?.name || r.name || '', detail: String(r.detail || ''), qty: r.qty || 1, to: r.to || 'tbd', given: [] };
    }),
  }));
  const body = { title, summary: String(src.summary || ''), floor: String(src.floor ?? ''), beats };
  if (src.number != null) body.number = src.number;
  return { body, unresolved };
}
