/**
 * The Lounge's module catalog and build rules (book §20.2–§20.3), server side.
 *
 * The CLIENT copy in client/src/lounge/catalog.js carries the same ids, prices and
 * `auto` flags plus the display text and map positions; test-lounge.js fails if the
 * two ever disagree, so the price a player sees is the price the server charges.
 *
 * Levels: 0 = empty lot, 1 = built (L1), 2 = L2, 3 = L3. An `auto` module comes with
 * the Lounge, so it reads as at least L1 even if nothing was ever stored for it.
 * Cost to reach a level: L1 = the module's unlock price, L2 = 5 UT, L3 = 15 UT (§20.2).
 * A module with `levels: 1` does not level (Restrooms, Universal Travel, the kiosk).
 */
const MODULES = [
  { id: 'plaza',   price: 0,  auto: true, levels: 1 },   // Mycelius Chrom's kiosk — the guide
  { id: 'door',    price: 0,  auto: true, levels: 1 },   // Universal Travel
  { id: 'rest',    price: 0,  auto: true, levels: 1 },
  { id: 'dorm',    price: 0,  auto: true, levels: 1 },
  { id: 'med',     price: 0,  auto: true, levels: 3 },
  { id: 'kitchen', price: 5,  levels: 3 },
  { id: 'farm',    price: 10, levels: 3 },
  { id: 'forge',   price: 5,  levels: 3 },
  { id: 'gold',    price: 10, levels: 3 },
  { id: 'meld',    price: 10, levels: 3 },
  { id: 'fab',     price: 10, levels: 3 },
  { id: 'altar',   price: 10, levels: 3 },
  { id: 'tower',   price: 15, levels: 3 },
  { id: 'gem',     price: 5,  levels: 3 },
  { id: 'tattoo',  price: 25, levels: 3 },
  { id: 'surgeon', price: 20, levels: 3 },
  { id: 'aug',     price: 20, levels: 3 },
  { id: 'bike',    price: 30, levels: 3 },
  { id: 'car',     price: 30, levels: 3 },
  { id: 'armory',  price: 75, levels: 3 },
];
const BY_ID = Object.fromEntries(MODULES.map(m => [m.id, m]));
const UPGRADE_COST = { 2: 5, 3: 15 };

/** The level a module stands at, given the stored levels map (plain object or Map). */
function levelOf(levels, id) {
  const m = BY_ID[id]; if (!m) return 0;
  const raw = levels instanceof Map ? levels.get(id) : (levels || {})[id];
  const n = Math.max(0, Math.min(m.levels, Math.floor(Number(raw) || 0)));
  return m.auto ? Math.max(1, n) : n;
}
/** What it costs to raise `id` from its current level to the next, or null at the top. */
function nextCost(levels, id) {
  const m = BY_ID[id]; if (!m) return null;
  const next = levelOf(levels, id) + 1;
  if (next > m.levels) return null;
  return { level: next, cost: next === 1 ? m.price : UPGRADE_COST[next] };
}
/**
 * Plan one Build press. Returns { ok, level, cost } or { ok:false, status, error }.
 * Pure: the route does the two atomic writes this plan describes.
 */
function planBuild(levels, id, ut) {
  if (!BY_ID[id]) return { ok: false, status: 404, error: 'No such module' };
  const step = nextCost(levels, id);
  if (!step) return { ok: false, status: 409, error: 'Already at its top level' };
  const have = Math.max(0, Math.floor(Number(ut) || 0));
  if (have < step.cost) return { ok: false, status: 402, error: `Needs ${step.cost} UT, you have ${have}` };
  return { ok: true, level: step.level, cost: step.cost };
}
/** Every module's level, for the client. */
function snapshot(levels) {
  return Object.fromEntries(MODULES.map(m => [m.id, levelOf(levels, m.id)]));
}

module.exports = { MODULES, BY_ID, UPGRADE_COST, levelOf, nextCost, planBuild, snapshot };
