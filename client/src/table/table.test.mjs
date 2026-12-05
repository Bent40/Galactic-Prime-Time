// node --experimental-detect-module client/src/table/table.test.mjs
import { centre, hexDistance, nearestCell, moveCost, cellsWithin, boardSize, gridPath, key, FREE_MOVE } from './hex.js';
import { admitPings, brushFog, BRUSH_SIZES } from './pings.js';
import { isDefeated, defeatedTokens, placeCells, packNames } from './combat.js';
import { stepCondition, clearCondition, partEffects, MAX_TIER } from './partConditions.js';
import { statline } from './statline.js';
import { clockRows, rowStatus, windupSpan, entryForToken, untracked } from './clockView.js';
import { parseTimecode, formatTimecode, parseYouTubeRef, segmentLength, expectedPosition, elapsedSince, shouldSeek, tick } from './soundEngine.js';

let pass = 0, fail = 0;
const ok = (label, cond, detail) => { if (cond) pass++; else { fail++; console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); } };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ── hex geometry ─────────────────────────────────────────────────────────────
const G = { size: 20, offsetX: 0, offsetY: 0, cols: 10, rows: 8 };
eq('centre of (0,0)', [Math.round(centre(0, 0, G).x), centre(0, 0, G).y], [17, 20]);
ok('odd rows are shoved right by half a hex', centre(0, 1, G).x - centre(0, 0, G).x > 17 && centre(0, 1, G).x - centre(0, 0, G).x < 18);
eq('offset shifts the lattice', centre(0, 0, { ...G, offsetX: 5, offsetY: 7 }).y, 27);
eq('distance to self is 0', hexDistance({ col: 3, row: 3 }, { col: 3, row: 3 }), 0);
eq('distance along a row', hexDistance({ col: 0, row: 0 }, { col: 4, row: 0 }), 4);
eq('distance across rows (odd-r)', hexDistance({ col: 0, row: 0 }, { col: 0, row: 2 }), 2);
eq('distance on a diagonal', hexDistance({ col: 0, row: 0 }, { col: 2, row: 3 }), 4);
for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) { const p = centre(c, r, G); const n = nearestCell(p.x + 3, p.y - 4, G); if (n.col !== c || n.row !== r) { fail++; console.log(`  ✗ nearestCell round-trips (${c},${r}) got ${n.col},${n.row}`); } else pass++; }
eq('nearestCell clamps off-grid points', nearestCell(-500, -500, G), { col: 0, row: 0 });
eq('nearestCell clamps beyond the far edge', nearestCell(9999, 9999, G), { col: 9, row: 7 });
eq('cellsWithin radius 0 is the cell', cellsWithin({ col: 4, row: 4 }, 0, G), [{ col: 4, row: 4 }]);
eq('cellsWithin radius 1 is seven hexes', cellsWithin({ col: 4, row: 4 }, 1, G).length, 7);
eq('cellsWithin radius 2 is nineteen', cellsWithin({ col: 4, row: 4 }, 2, G).length, 19);
ok('cellsWithin stays inside the grid at a corner', cellsWithin({ col: 0, row: 0 }, 2, G).every(c => c.col >= 0 && c.row >= 0));
eq('FREE_MOVE is the v1.15 number', FREE_MOVE, 4);
eq('§5.5: 4 spaces is free', moveCost(4), { moments: 0, free: true, label: 'free move' });
eq('§5.5: 5 spaces costs 1 Moment', moveCost(5).moments, 1);
eq('§5.5: 8 spaces costs 1 Moment', moveCost(8).moments, 1);
eq('§5.5: 9 spaces costs 2 Moments', moveCost(9).moments, 2);
eq('§11 Slowed: 2 spaces is no longer free', moveCost(2, { slowed: true }).free, false);
eq('§11 Slowed: Moment costs double', moveCost(5, { slowed: true }).moments, 2);
eq('boardSize prefers the image', boardSize({ width: 800, height: 600, grid: G }), { width: 800, height: 600 });
ok('boardSize covers the lattice when there is no image', boardSize({ grid: G }).width >= centre(9, 1, G).x + Math.sqrt(3) * 10);
ok('gridPath draws cols×rows hexes', (gridPath(G).match(/M/g) || []).length === 80);
eq('key', key({ col: 3, row: 9 }), '3,9');

// ── sound engine ─────────────────────────────────────────────────────────────
eq('parseTimecode m:ss', parseTimecode('1:50'), 110);
eq('parseTimecode seconds', parseTimecode('36'), 36);
eq('parseTimecode fractional', parseTimecode('0:36.5'), 36.5);
eq('parseTimecode number', parseTimecode(12), 12);
eq('parseTimecode junk → 0', parseTimecode('abc'), 0);
eq('formatTimecode', formatTimecode(110), '1:50');
eq('formatTimecode pads', formatTimecode(5), '0:05');
eq('YouTube bare id', parseYouTubeRef('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
eq('YouTube watch URL', parseYouTubeRef('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s'), 'dQw4w9WgXcQ');
eq('YouTube short URL', parseYouTubeRef('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
eq('YouTube junk → empty', parseYouTubeRef('not a video'), '');
const A = { start: 0, end: 36, loop: true }, B = { start: 36, end: 110, loop: true }, ONCE = { start: 36, end: 110, loop: false }, OPEN = { start: 10, end: 0, loop: true };
eq('segmentLength', segmentLength(A), 36);
eq('segmentLength with a known duration bounds an open cue', segmentLength(OPEN, 180), 170);
eq('loop: 10 s in is 10', expectedPosition(A, 10), 10);
eq('loop: 40 s in wraps to 4', expectedPosition(A, 40), 4);
eq('loop: 72 s in wraps to 0', expectedPosition(A, 72), 0);
eq('phase 2 starts at 36', expectedPosition(B, 0), 36);
eq('phase 2 loops inside 36–110', expectedPosition(B, 80), 42);
eq('one-shot runs to its end', expectedPosition(ONCE, 30), 66);
eq('one-shot past its end is finished', expectedPosition(ONCE, 100), null);
eq('open cue with unknown duration plays on', expectedPosition(OPEN, 500), 510);
eq('open cue with a duration loops on it', expectedPosition(OPEN, 175, 180), 15);
eq('negative elapsed clamps to the start', expectedPosition(B, -5), 36);
const started = new Date('2026-09-23T10:00:00Z').getTime();
eq('elapsedSince uses server time', elapsedSince(started, started + 12_000, 5000, 5000), 12);
eq('elapsedSince projects the client clock forward', elapsedSince(started, started + 12_000, 8000, 5000), 15);
eq('elapsedSince never negative', elapsedSince(started + 9000, started, 0, 0), 0);
eq('shouldSeek within tolerance → no', shouldSeek(10, 11), false);
eq('shouldSeek past tolerance → yes', shouldSeek(10, 13), true);
eq('shouldSeek with nothing expected → no', shouldSeek(10, null), false);
eq('tick: nothing playing → stop', tick(A, { playing: false }, 5, 5), { action: 'stop' });
eq('tick: in the segment, on time → none', tick(A, { playing: true }, 10, 10), { action: 'none' });
eq('tick: reached the end of a loop → seek to start', tick(A, { playing: true }, 36, 36), { action: 'seek', to: 0 });
eq('tick: reached the end of a one-shot → stop', tick(ONCE, { playing: true }, 110, 74), { action: 'stop' });
eq('tick: late joiner seeks into the loop', tick(B, { playing: true }, 0, 80), { action: 'seek', to: 42 });
eq('tick: drift inside tolerance is left alone', tick(B, { playing: true }, 41, 80), { action: 'none' });
eq('tick: one-shot whose time has passed → stop', tick(ONCE, { playing: true }, 50, 200), { action: 'stop' });

// ── shared pings + the fog brush (owner ask 2026-12-05) ──────────────────────
{
  const seen = new Map();
  const a = admitPings(seen, [{ pingId: 'p1', col: 4, row: 5, by: 'Sasha' }], 1000);
  eq('a new ping is admitted', a.map(p => [p.id, p.col, p.row, p.by, p.gm]), [['p1', 4, 5, 'Sasha', false]]);
  eq('the same ping off the poll is not drawn twice', admitPings(seen, [{ pingId: 'p1', col: 4, row: 5 }], 2000).length, 0);
  eq('socket + poll + own click collapse to one', admitPings(seen, [{ pingId: 'p2', col: 1, row: 1, gm: true }, { pingId: 'p2', col: 1, row: 1 }], 2500).map(p => p.gm), [true]);
  eq('a ping with no cell is dropped', admitPings(seen, [{ pingId: 'p3', col: 'x', row: 1 }, null, { col: 1, row: 1 }], 3000).length, 0);
  admitPings(seen, [], 60_000); eq('seen ids are forgotten after a while', seen.size, 0);

  eq('reveal adds cells', brushFog(['1,1'], ['1,1', '2,2']).revealed, ['1,1', '2,2']);
  eq('hide removes cells', brushFog(['1,1', '2,2', '3,3'], ['2,2', '9,9'], 'hide').revealed, ['1,1', '3,3']);
  eq('hide over fog changes nothing', brushFog(['1,1'], ['5,5'], 'hide').changed, false);
  eq('reveal over revealed changes nothing', brushFog(['1,1'], ['1,1']).changed, false);
  eq('brush size 0 paints one hex', cellsWithin({ col: 5, row: 5 }, BRUSH_SIZES[0], G).length, 1);
  eq('brush r1 paints seven', cellsWithin({ col: 5, row: 4 }, 1, G).length, 7);
}

// ── combat housekeeping: who is defeated ─────────────────────────────────────
{
  const P = (name, cur, max, lethal) => ({ name, currentHp: cur, maxHp: max, lethal });
  eq('a lethal part at 0 defeats', isDefeated({ kind: 'enemy', parts: [P('Torso', 0, 5, true), P('Arm', 2, 2, false)] }), true);
  eq('a non-lethal part at 0 does not', isDefeated({ kind: 'enemy', parts: [P('Torso', 3, 5, true), P('Arm', 0, 2, false)] }), false);
  eq('no lethal parts: defeated only when every part is 0', isDefeated({ kind: 'enemy', parts: [P('Body', 0, 2), P('Sling', 1, 4)] }), false);
  eq('…and then it is', isDefeated({ kind: 'enemy', parts: [P('Body', 0, 2), P('Sling', 0, 4)] }), true);
  eq('a token with no parts is never defeated', isDefeated({ kind: 'marker', parts: [] }), false);
  eq('a player token is never offered for clearing', isDefeated({ kind: 'player', parts: [P('Torso', 0, 5, true)] }), false);
  eq('defeatedTokens picks only the dead', defeatedTokens([
    { tokenId: 'a', kind: 'enemy', parts: [P('Body', 0, 2, true)] },
    { tokenId: 'b', kind: 'enemy', parts: [P('Body', 2, 2, true)] },
    { tokenId: 'c', kind: 'player', parts: [] },
  ]).map(t => t.tokenId), ['a']);
  eq('defeatedTokens of nothing is empty', defeatedTokens(undefined), []);
}

// ── placing a pack ───────────────────────────────────────────────────────────
{
  const at = { col: 5, row: 4 };
  const one = placeCells(at, 1, G); eq('one token lands on the clicked hex', one, [at]);
  const seven = placeCells(at, 7, G);
  eq('seven fill the hex and its ring', seven.length, 7);
  eq('…all different hexes', new Set(seven.map(c => `${c.col},${c.row}`)).size, 7);
  ok('…all within one space', seven.every(c => hexDistance(c, at) <= 1));
  const busy = placeCells(at, 2, G, [at]);
  ok('an occupied hex is skipped', busy.every(c => !(c.col === 5 && c.row === 4)));
  const corner = placeCells({ col: 0, row: 0 }, 12, G);
  eq('a corner still places twelve', corner.length, 12);
  ok('…inside the grid', corner.every(c => c.col >= 0 && c.row >= 0 && c.col < G.cols && c.row < G.rows));
  const tiny = { ...G, cols: 2, rows: 1 };
  eq('a full grid doubles up instead of losing tokens', placeCells({ col: 0, row: 0 }, 4, tiny).length, 4);
  eq('nothing asked, nothing placed', placeCells(at, 0, G), []);
  eq('a lone first enemy keeps its plain name', packNames('The Kindler', 1, []), ['The Kindler']);
  eq('a pack is numbered', packNames('Roach-dog', 3, []), ['Roach-dog 1', 'Roach-dog 2', 'Roach-dog 3']);
  eq('…continuing after those already on the map', packNames('Roach-dog', 2, [{}, {}]), ['Roach-dog 3', 'Roach-dog 4']);
}

// ── per-part conditions ─────────────────────────────────────────────────────
{
  let c = stepCondition([], 'Bleeding', +1);
  eq('a new condition starts at T1', c, [{ text: 'Bleeding', tier: 1 }]);
  c = stepCondition(c, 'bleeding', +1);
  eq('…stepping it is case-blind', c, [{ text: 'Bleeding', tier: 2 }]);
  eq('tiers stop at T4', stepCondition([{ text: 'Burn', tier: 4 }], 'Burn', +1)[0].tier, MAX_TIER);
  eq('down from T1 removes it', stepCondition([{ text: 'Burn', tier: 1 }], 'Burn', -1), []);
  eq('down on an absent condition does nothing', stepCondition([], 'Burn', -1), []);
  eq('the sheet id survives a step', stepCondition([{ id: 7, text: 'Burn', tier: 1 }], 'Burn', +1), [{ id: 7, text: 'Burn', tier: 2 }]);
  eq('clear removes only that one', clearCondition([{ text: 'Burn', tier: 1 }, { text: 'Poison', tier: 2 }], 'burn'), [{ text: 'Poison', tier: 2 }]);
  eq('no conditions, no effects', partEffects({ name: 'Torso', conditions: [] }), []);
  eq('§12.6: the HIGHEST flat tier, not the sum', partEffects({ name: 'Torso', conditions: [{ text: 'Bleeding', tier: 2 }, { text: 'Burn', tier: 1 }] }), ['resists 2 less here']);
  eq('Poison is not a flat-resist condition', partEffects({ name: 'Torso', conditions: [{ text: 'Poison', tier: 3 }] }), []);
  eq('§21.6: an arm costs Force per tier, summed', partEffects({ name: 'Left Arm', conditions: [{ text: 'Bleeding', tier: 2 }, { text: 'Chilled', tier: 1 }] }), ['resists 2 less here', '−3 Force on swings with this limb']);
}

// ── enemy statline ──────────────────────────────────────────────────────────
{
  const inc = { name: 'The Incinedile', tier: 'boss', size: 'Huge',
    signature: { damage: 6, type: 'Crush', note: 'the dash' },
    weaknesses: [{ type: 'Burn', mode: 'heal', why: 'it vents' }],
    resistances: [{ type: 'Dissolution', value: 4, why: 'nobody home' }],
    universal: { value: 0 },
    bodyParts: [
      { name: 'Network', maxHp: 50, weaknesses: [{ type: 'Burn', mode: 'double', why: 'mycelium burns' }], resistances: [{ type: 'Bleed', value: 99, why: 'no blood' }] },
      { name: 'Torso', maxHp: 30, universal: { value: 6, cause: 'the network holds it', removal: 'Bleed T2, or 7+ Force' } },
    ], phases: [{ name: 'P1', hpThreshold: '50–36' }] };
  const s = statline(inc);
  eq('signature reads as Force and type', s.signature.text, '6 Crush');
  eq('a heal weakness goes to heals', s.heals, [{ type: 'Burn', where: '', why: 'it vents' }]);
  eq('a part weakness is labelled with its part', s.weak, [{ type: 'Burn', where: 'Network', why: 'mycelium burns' }]);
  eq('resistances keep their why, body and part', s.resists.map(r => `${r.type} ${r.value} ${r.where} ${r.why}`), ['Dissolution 4  nobody home', 'Bleed 99 Network no blood']);
  eq('a ward carries cause and removal', s.wards, [{ value: 6, where: 'Torso', cause: 'the network holds it', removal: 'Bleed T2, or 7+ Force' }]);
  eq('budget sums the parts', s.budget, 80);
  ok('a blank-by-design boss reads as blank', statline({ name: 'Little Brother', bodyParts: [] }).blank);
  eq('presence reads as no attack', statline({ name: 'V', signature: { exception: 'presence', note: 'aura' } }).signature.text, 'No attack');
  eq('no enemy, no card', statline(null), null);
}

// ── combat clock view ───────────────────────────────────────────────────────
{
  eq('no fight, idle', rowStatus({ moment: 5 }, 0), 'idle');
  eq('your Moment is now', rowStatus({ moment: 7 }, 7), 'now');
  eq('a windup in flight', rowStatus({ moment: 5, windup: { resolveAt: 5 } }, 7), 'windup');
  eq('…resolves on its Moment', rowStatus({ moment: 5, windup: { resolveAt: 5 } }, 5), 'resolving');
  const t = { currentMoment: 7, tieFirst: 'enemy', entries: [
    { name: 'Sasha', side: 'party', moment: 5 }, { name: 'Mario', side: 'party', moment: 7 },
    { name: 'Incinedile', side: 'enemy', moment: 7 }, { name: 'Filipe', side: 'party', moment: 9 } ] };
  eq('soonest first, chosen side first on a tie, the wrap last', clockRows(t).map(r => r.name), ['Incinedile', 'Mario', 'Sasha', 'Filipe']);
  eq('the party first when they chose it', clockRows({ ...t, tieFirst: 'party' }).slice(0, 2).map(r => r.name), ['Mario', 'Incinedile']);
  eq('a windup bar spans declare → resolve', windupSpan({ declaredAt: 7, resolveAt: 5 }), [7, 6, 5]);
  eq('…across the Clock boundary', windupSpan({ declaredAt: 1, resolveAt: 9 }), [1, 10, 9]);
  eq('a player token is party', entryForToken({ kind: 'player', name: 'Sasha', tokenId: 'a', refId: 'u1', color: '#0df' }).side, 'party');
  eq('an enemy token keeps its hidden flag', entryForToken({ kind: 'enemy', name: 'Roach', tokenId: 'b', hidden: true }).hidden, true);
  eq('untracked skips rows already on the Clock and markers', untracked([{ tokenId: 'a', kind: 'player' }, { tokenId: 'b', kind: 'enemy' }, { tokenId: 'c', kind: 'marker' }], { entries: [{ tokenId: 'a' }] }).map(x => x.tokenId), ['b']);
}

console.log(`\ntable: ${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
