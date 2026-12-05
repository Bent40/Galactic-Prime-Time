/**
 * statline.js — turn an Enemy document into the rows the GM's statline card shows.
 * Pure, no React. Every resistance and weakness carries its `why` (§21.3 — it is required),
 * and a ward carries its cause and its removal (§10.1). A part's own lines are labelled
 * with the part, because a part may be warded while the body is not (THE MASKED's Mask).
 */
const signed = (n) => (Number(n) > 0 ? String(n) : '');

export function statline(en) {
  if (!en) return null;
  const sig = en.signature || {};
  const signature = sig.damage || sig.type || sig.note || sig.exception
    ? { text: sig.exception === 'presence' ? 'No attack' : `${sig.damage || 0} ${sig.type || ''}`.trim(), exception: sig.exception || '', note: sig.note || '' }
    : null;
  const weak = [], heals = [], resists = [], wards = [];
  const take = (src, where) => {
    for (const w of src.weaknesses || []) (w.mode === 'heal' ? heals : weak).push({ type: w.type, where, why: w.why || '' });
    for (const r of src.resistances || []) if (r.type) resists.push({ type: r.type, value: r.value, where, why: r.why || '' });
    const u = src.universal || {};
    if (Number(u.value) > 0) wards.push({ value: u.value, where, cause: u.cause || '', removal: u.removal || '' });
  };
  take(en, '');
  for (const p of en.bodyParts || []) take(p, p.name);
  const parts = (en.bodyParts || []).map(p => ({ name: p.name, maxHp: p.maxHp, warded: Number(p.universal?.value) > 0 }));
  const budget = parts.reduce((n, p) => n + (Number(p.maxHp) || 0), 0);
  return {
    name: en.name, tier: en.tier || 'mob', size: en.size || 'Medium', budget,
    signature, weak, heals, resists, wards, parts,
    phases: (en.phases || []).map(p => ({ name: p.name, threshold: p.hpThreshold || '', description: p.description || '' })),
    description: en.description || '', notes: en.notes || '',
    blank: !weak.length && !heals.length && !resists.length && !wards.length,
  };
}
export { signed };
