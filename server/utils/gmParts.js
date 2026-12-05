/**
 * gmParts — keep the GM's table damage when a player's sheet autosaves over it.
 *
 * The sheet saves its WHOLE state blob, last writer wins. A player whose sheet had
 * unsaved edits when the GM hit them from the table would post their old HP straight
 * back over the hit. The GM's part route now stamps the part it touched with `gmAt`
 * (ms). A player save carries whatever `gmAt` its copy of the part had; if the stored
 * stamp is NEWER, the player never saw the GM's write, so that part's currentHp,
 * conditions and stamp are kept from storage. A player who has seen the hit carries the
 * same stamp, and from then on their own edits win as before.
 *
 * Pure: (incoming state, stored state) → { state, kept } where kept counts the parts
 * taken from storage.
 */
function partKey(p) { return p && p.id != null ? `id:${p.id}` : `name:${p && p.name}`; }

function mergeGmParts(incoming, stored) {
  if (!incoming || !Array.isArray(incoming.bodyParts)) return { state: incoming, kept: 0 };
  const old = new Map((stored && Array.isArray(stored.bodyParts) ? stored.bodyParts : []).map(p => [partKey(p), p]));
  let kept = 0;
  const bodyParts = incoming.bodyParts.map(p => {
    const s = old.get(partKey(p));
    if (!s || !(Number(s.gmAt) > 0)) return p;
    if (Number(s.gmAt) <= (Number(p.gmAt) || 0)) return p;
    kept++;
    return { ...p, currentHp: s.currentHp, conditions: s.conditions, gmAt: s.gmAt };
  });
  return { state: kept ? { ...incoming, bodyParts } : incoming, kept };
}

module.exports = { mergeGmParts };
