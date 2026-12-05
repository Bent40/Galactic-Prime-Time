/**
 * partConditions.js — §8.2 conditions on ONE body part, as tiers 1–4. Pure, no React.
 *
 * The same shape a player sheet's bodyParts[].conditions already uses — { id?, text, tier }
 * — so the GM table edits a player's part and an enemy token's part with one set of verbs.
 * An existing id is kept (the sheet's remove button keys on it); the server mints one for
 * a new row.
 */
export const PART_CONDITIONS = ['Bleeding', 'Crushed', 'Burn', 'Chilled', 'Poison', 'Infected', 'Suffocation', 'Dissolution', 'Exhausted'];
export const MAX_TIER = 4;
// §12.6: a part resists less by the HIGHEST tier of a flat-resist condition on it.
const FLAT = /^(bleed|bleeding|crush|crushed|burn)$/i;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Step one condition by delta: absent + up = T1, down past T1 = removed, capped at T4. */
export function stepCondition(conditions, text, delta) {
  const list = Array.isArray(conditions) ? conditions : [];
  const name = String(text || '').trim();
  if (!name || !delta) return list;
  const i = list.findIndex(c => same(c.text, name));
  if (i < 0) return delta > 0 ? [...list, { text: name, tier: 1 }] : list;
  const tier = Math.min(MAX_TIER, (Number(list[i].tier) || 1) + delta);
  return tier <= 0 ? list.filter((_, j) => j !== i) : list.map((c, j) => (j === i ? { ...c, tier } : c));
}
export function clearCondition(conditions, text) { return (conditions || []).filter(c => !same(c.text, text)); }

/** What the tiers on this part cost, in the book's words. [] when nothing. */
export function partEffects(part) {
  const conds = (part?.conditions || []).filter(c => c && c.text);
  if (!conds.length) return [];
  const out = [];
  const flat = Math.max(0, ...conds.filter(c => FLAT.test(String(c.text).trim())).map(c => Number(c.tier) || 0));
  if (flat > 0) out.push(`resists ${flat} less here`);
  if (/arm|hand|claw|paw|tentacle/i.test(part?.name || '')) {
    const sum = conds.reduce((n, c) => n + (Number(c.tier) || 0), 0);
    out.push(`−${sum} Force on swings with this ${/hand/i.test(part.name) ? 'hand' : 'limb'}`);
  }
  return out;
}

export const condClass = (text) => {
  const t = String(text || '').toLowerCase();
  if (/bleed/.test(t)) return 'c-bleed';
  if (/burn/.test(t)) return 'c-burn';
  if (/crush/.test(t)) return 'c-crush';
  if (/chill/.test(t)) return 'c-chill';
  if (/poison|infect/.test(t)) return 'c-poison';
  if (/dissol/.test(t)) return 'c-dissol';
  return '';
};
