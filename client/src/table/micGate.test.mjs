// node --experimental-detect-module client/src/table/micGate.test.mjs
import { createGate, rms, pickMime, MAX_CLIP_MS, IDLE_RESET_MS, TICK_MS, MIN_THRESHOLD } from './micGate.js';

let pass = 0, fail = 0;
const check = (label, cond, detail = '') => { if (cond) pass++; else { fail++; console.log(`  ✗ ${label} ${detail}`); } };
const eq = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// feed a sequence of [level, ms] runs; return every cut
function run(gate, runs) {
  const cuts = [];
  let t = 0;
  for (const [level, ms] of runs) for (let i = 0; i < ms / TICK_MS; i++) { t += TICK_MS; const c = gate.tick(level); if (c) cuts.push({ at: t, ...c }); }
  return cuts;
}
const QUIET = 0.003, TALK = 0.12;
// real speech: syllables with dips between them (200 ms loud, 100 ms low)
const speech = (ms) => Array.from({ length: Math.round(ms / 300) }, () => [[TALK, 200], [0.008, 100]]).flat();

eq('rms of silence', rms(new Float32Array(64)), 0);
check('rms of a full-scale square wave is 1', Math.abs(rms(Float32Array.from({ length: 64 }, (_, i) => (i % 2 ? 1 : -1))) - 1) < 1e-9);
eq('rms of nothing', rms(null), 0);

eq('pickMime takes the first supported', pickMime(m => m === 'audio/webm' || m === 'audio/mp4'), 'audio/webm');
eq('pickMime: Safari gets mp4', pickMime(m => m === 'audio/mp4'), 'audio/mp4');
eq('pickMime: nothing supported', pickMime(() => false), '');
eq('pickMime survives a throwing check', pickMime(m => { if (m.includes('opus')) throw new Error('x'); return m === 'audio/webm'; }), 'audio/webm');

let g = createGate();
let cuts = run(g, [[QUIET, 2000], ...speech(2400), [QUIET, 1500]]);
eq('a sentence then a pause: one kept clip', cuts.map(c => c.keep), [true]);
check('…cut about 1.2 s into the pause', cuts[0].at >= 5400 && cuts[0].at <= 5800, `at ${cuts[0]?.at}`);
check('…and it counted the speech', cuts[0].speechMs >= 1500, cuts[0].speechMs);

g = createGate();
cuts = run(g, [[QUIET, IDLE_RESET_MS + 500]]);
eq('ten seconds of silence is discarded, not sent', cuts.map(c => c.keep), [false]);

g = createGate();
cuts = run(g, speech(MAX_CLIP_MS + 900));
check('nonstop talking is cut at the ceiling and kept', cuts.length === 1 && cuts[0].keep && cuts[0].at === MAX_CLIP_MS);

g = createGate();
cuts = run(g, [[QUIET, 1000], [TALK, 300], [QUIET, 2000]]);
eq('a cough is not a clip (no early cut)', cuts.length, 0);

g = createGate();
cuts = run(g, [[TALK, 800], [QUIET, 3000]]);
check('a short phrase still waits for MIN_CLIP_MS before cutting', cuts.length === 1 && cuts[0].at >= 3000, JSON.stringify(cuts));

// a noisy room: a fan at 0.04 must not read as endless speech
g = createGate();
run(g, [[0.04, 8000]]);
check('the floor rises under steady noise (after the window fills)', g.threshold() > 0.04, `threshold ${g.threshold()}`);
cuts = run(createGate(), [[0.04, 30000]]);
check('steady fan noise never sends a clip after it settles', cuts.filter(c => c.keep).length <= 1, JSON.stringify(cuts.map(c => c.keep)));

g = createGate();
eq('garbage level reads as silence', g.tick(NaN), null);
check('threshold never below the floor constant', createGate().threshold() >= MIN_THRESHOLD);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
