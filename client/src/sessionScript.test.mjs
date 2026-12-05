// node --experimental-detect-module client/src/sessionScript.test.mjs
import {
  outstanding, isFullyGiven, handouts, enemyBudget, enemiesOnDeck, previousSession,
  recipientLabel, recipients, progress, newBeat, tagEntry, clock, AUTO_GIVE, importSession,
} from './sessionScript.js';

let pass = 0, fail = 0;
const eq = (label, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  ✗ ${label} — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

const players = [
  { userId: 'gm', username: 'ben', isAdmin: true, hasCharacter: false },
  { userId: 'u1', username: 'a', characterName: 'Sasha', hasCharacter: true },
  { userId: 'u2', username: 'filipe_user', characterName: '', hasCharacter: true },
  { userId: 'u3', username: 'new', hasCharacter: false },
];

eq('recipients: no GM, no character-less players', recipients(players).map(p => p.userId), ['u1', 'u2']);
eq('label: character name', recipientLabel('u1', players), 'Sasha');
eq('label: falls back to username', recipientLabel('u2', players), 'filipe_user');
eq('label: words', [recipientLabel('party'), recipientLabel('each'), recipientLabel('tbd')], ['party pick', 'each player', 'decide at table']);
eq('label: unknown id', recipientLabel('zz', players), 'unknown player');

eq('fixed player outstanding', outstanding({ to: 'u1', given: [] }, players), ['u1']);
eq('fixed player given', outstanding({ to: 'u1', given: [{ userId: 'u1' }] }, players), []);
eq('each: everyone not yet given', outstanding({ to: 'each', given: [{ userId: 'u1' }] }, players), ['u2']);
eq('party: open until one give', outstanding({ to: 'party', given: [] }, players).length, 1);
eq('party: closed after one give', isFullyGiven({ to: 'party', given: [{ userId: 'u2' }] }, players), true);
eq('tbd behaves like party', isFullyGiven({ to: 'tbd', given: [] }, players), false);

const beats = [
  { beatId: 'b1', title: 'Fight', enemies: [{ enemyId: 'e1', name: 'Roach-dog', count: 4, budget: 2 }, { enemyId: 'e2', name: 'Little Bro', count: 1, budget: 20 }], rewards: [] },
  { beatId: 'b2', title: 'Second wave', enemies: [{ enemyId: 'e1', name: 'Roach-dog', count: 4, budget: 2 }], rewards: [{ rewardId: 'r1', name: 'Whip' }] },
  { beatId: 'b3', title: 'Loot', done: true, enemies: [], rewards: [{ rewardId: 'r2', name: 'Coupon' }] },
];
const deck = enemiesOnDeck(beats);
eq('deck merges repeats', deck.list.map(e => [e.name, e.count]), [['Roach-dog', 8], ['Little Bro', 1]]);
eq('deck total budget', deck.total, 36);
eq('handouts in beat order with their beat', handouts(beats).map(h => [h.name, h.beatTitle]), [['Whip', 'Second wave'], ['Coupon', 'Loot']]);
eq('progress', progress(beats), { total: 3, done: 1 });
eq('enemy budget sums parts', enemyBudget({ bodyParts: [{ maxHp: 8 }, { maxHp: 4 }, { maxHp: '4' }] }), 16);
eq('enemy budget of nothing', enemyBudget(null), 0);

const sessions = [
  { _id: 'a', tableId: 'T', number: 5, status: 'done', recap: 'five' },
  { _id: 'b', tableId: 'T', number: 6, status: 'done', recap: 'six' },
  { _id: 'c', tableId: 'T', number: 7, status: 'planned' },
  { _id: 'd', tableId: 'X', number: 6, status: 'done', recap: 'other table' },
  { _id: 'e', tableId: 'T', number: 8, status: 'done', recap: 'later' },
];
eq('previous = latest done before, same table', previousSession(sessions, sessions[2])?.recap, 'six');
eq('previous skips unfinished', previousSession(sessions, sessions[1])?.recap, 'five');
eq('no previous for the first', previousSession(sessions, sessions[0]), null);

let n = 0; const mk = () => `id${++n}`;
eq('reveal beats default to GM only', newBeat('reveal', mk).gmOnly, true);
eq('scene beats are not GM only', newBeat('scene', mk).gmOnly, false);
eq('mark tag entry: dormant, kind mark', tagEntry({ name: 'Scapegoat', kind: 'mark', activeNear: 'queens', effect: '' }, 'x', mk),
  { id: 'id3', name: 'Scapegoat', state: 'dormant', effect: '', kind: 'mark', activeNear: 'queens' });
eq('plain tag entry: active, no kind', tagEntry(null, 'Parasocial', mk), { id: 'id4', name: 'Parasocial', state: 'active', effect: '' });
eq('auto-give kinds', [...AUTO_GIVE].sort(), ['achievement', 'item', 'mark']);
eq('clock formats', clock(new Date(2026, 11, 1, 9, 5)), '09:05');
eq('clock on garbage', clock('nope'), '--:--');

// ─── importSession ──────────────────────────────────────────────────────────
{
  const check = (l, c) => eq(l, !!c, true);
  let n = 0; const makeId = () => `id${++n}`;
  const items = [{ _id: 'i1', name: 'Fire Axe "Retired Hero"' }];
  const enemies = [{ _id: 'e1', name: 'Incinedile' }];
  const file = { session: { title: 'Maze', floor: 0, beats: [
    { kind: 'encounter', title: 'Run', done: true, enemies: [{ name: 'incinedile' }, { name: 'Ghost' }],
      rewards: [{ kind: 'item', name: 'fire axe "retired hero"', given: [{ userId: 'u' }] }, { kind: 'mark', name: 'Nope' }, { kind: 'other', name: '5 UT', to: 'party' }] },
  ] } };
  const { body, unresolved } = importSession(file, { items, enemies, makeId });
  check('import: title kept', body.title === 'Maze');
  check('import: run state dropped', body.beats[0].done === undefined && body.beats[0].rewards[0].given.length === 0);
  check('import: item matched by name', body.beats[0].rewards[0].refId === 'i1' && body.beats[0].rewards[0].name === 'Fire Axe "Retired Hero"');
  check('import: enemy matched by name', body.beats[0].enemies[0].enemyId === 'e1');
  check('import: misses listed', unresolved.includes('enemy: Ghost') && unresolved.includes('mark: Nope') && unresolved.length === 2);
  check('import: other reward kept with recipient', body.beats[0].rewards[2].to === 'party');
  check('import: fresh ids', body.beats[0].beatId === 'id1');
  let threw = false; try { importSession({ beats: [] }); } catch { threw = true; }
  check('import: no title refused', threw);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
