// L-18 part HP, server side. Mirrors client/src/constants.js effectiveMaxHp():
// a part's max is its size base (`baseHp`, or `maxHp` on parts written before
// baseHp existed) plus +1 per 5 total trait points past the 14 at creation.
// The stored `maxHp` is NOT the max once that bonus pays — clamping to it would
// cut a healed part back below what the sheet shows.
const TRAITS = ['physique', 'reflexes', 'mind', 'charm'];
const CREATION_POINTS = 14;
const HP_PER_POINT = 5;

function totalTraitPoints(state) {
  return TRAITS.reduce((n, t) => {
    const tr = state?.traits?.[t] || {};
    return n + (Number(tr.base) || 0) + (Number(tr.bonus) || 0) + (Number(tr.levelBonus) || 0);
  }, 0);
}
function partHpBonus(state) {
  return Math.floor(Math.max(0, totalTraitPoints(state) - CREATION_POINTS) / HP_PER_POINT);
}
function effectiveMaxHp(part, state) {
  return (Number(part?.baseHp ?? part?.maxHp) || 0) + partHpBonus(state);
}
module.exports = { totalTraitPoints, partHpBonus, effectiveMaxHp, CREATION_POINTS, HP_PER_POINT };
