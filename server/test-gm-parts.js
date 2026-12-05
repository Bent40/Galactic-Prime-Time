// node test-gm-parts.js — the GM's table damage survives a player's stale autosave.
const { mergeGmParts } = require('./utils/gmParts');
let pass = 0, fail = 0;
const eq = (label, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  ✗ ${label} — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

const stored = { bodyParts: [
  { id: 1, name: 'Torso', currentHp: 2, conditions: [{ text: 'Bleed', tier: 1 }], gmAt: 5000 },
  { id: 2, name: 'Head', currentHp: 2, conditions: [] },
] };
// the player's sheet never saw the hit: torso still 5, no stamp, but they renamed something
const stale = { identity: { name: 'Sasha' }, notes: 'new note', bodyParts: [
  { id: 1, name: 'Torso', currentHp: 5, conditions: [] },
  { id: 2, name: 'Head', currentHp: 1, conditions: [] },
] };
let r = mergeGmParts(stale, stored);
eq('the GM hit survives a stale save', r.state.bodyParts[0].currentHp, 2);
eq('…with its condition', r.state.bodyParts[0].conditions, [{ text: 'Bleed', tier: 1 }]);
eq('…and its stamp, so the next save from a fresh copy is the player\'s again', r.state.bodyParts[0].gmAt, 5000);
eq('a part the GM never touched keeps the player\'s value', r.state.bodyParts[1].currentHp, 1);
eq('the rest of the sheet is the player\'s', r.state.notes, 'new note');
eq('kept counts one part', r.kept, 1);

// the player has seen the hit (same stamp) and heals themselves: their edit wins
r = mergeGmParts({ bodyParts: [{ id: 1, name: 'Torso', currentHp: 4, conditions: [], gmAt: 5000 }] }, stored);
eq('a player who saw the hit may change it', r.state.bodyParts[0].currentHp, 4);
eq('…and nothing is kept', r.kept, 0);

// matched by name when there is no id
r = mergeGmParts({ bodyParts: [{ name: 'Arm', currentHp: 2 }] }, { bodyParts: [{ name: 'Arm', currentHp: 0, conditions: [], gmAt: 9 }] });
eq('parts without an id match by name', r.state.bodyParts[0].currentHp, 0);

// nothing stored, nothing to keep; no bodyParts on the incoming state is left alone
eq('a first save is untouched', mergeGmParts(stale, null).kept, 0);
eq('a state without bodyParts is returned as-is', mergeGmParts({ notes: 'x' }, stored).state, { notes: 'x' });
eq('an unchanged merge returns the same object', mergeGmParts(stale, { bodyParts: [] }).state === stale, true);

console.log(`\ngm-parts: ${pass} pass · ${fail} fail`);
process.exit(fail ? 1 : 0);
