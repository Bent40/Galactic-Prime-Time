// node server/test-part-hp.js — server mirror of L-18 must agree with the client.
const { effectiveMaxHp, partHpBonus } = require('./utils/partHp');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const st = (p, r, m, c) => ({ traits: { physique: { base: p }, reflexes: { base: r }, mind: { base: m }, charm: { base: c } } });
ok(partHpBonus(st(4, 4, 3, 3)) === 0, '14 points pays nothing');
ok(partHpBonus(st(5, 5, 4, 4)) === 0, '18 points pays nothing');
ok(partHpBonus(st(5, 5, 5, 4)) === 1, '19 points pays +1');
ok(partHpBonus({ traits: { physique: { base: 1, bonus: 4, levelBonus: 2 }, reflexes: { base: 6 }, mind: { base: 3 }, charm: { base: 3 } } }) === 1, 'bonus and levelBonus count');
ok(effectiveMaxHp({ baseHp: 2, maxHp: 2 }, st(5, 5, 5, 4)) === 3, 'head 2 + 1 = 3');
ok(effectiveMaxHp({ maxHp: 5 }, st(5, 5, 5, 4)) === 6, 'legacy part without baseHp');
ok(effectiveMaxHp({ baseHp: 3, maxHp: 5 }, st(4, 4, 3, 3)) === 3, 'baseHp wins over a stale maxHp');
ok(partHpBonus({}) === 0, 'empty sheet');
// Agreement with the client's own function on a sweep.
import('../client/src/constants.js').then(c => {
  for (let t = 4; t <= 120; t += 3) {
    const s = st(Math.ceil(t / 4), Math.floor(t / 4), Math.ceil(t / 4), t - 2 * Math.ceil(t / 4) - Math.floor(t / 4));
    ok(c.effectiveMaxHp({ baseHp: 5 }, s) === effectiveMaxHp({ baseHp: 5 }, s), `agree at ${t}`);
  }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}).catch(e => { console.log('client import failed:', e.message); process.exit(1); });
