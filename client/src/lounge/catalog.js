/**
 * The Lounge's module catalog, client side (§20.3). Display text, district and the plot's
 * position on the island: x/y is the lot's base point in % of the island image, w the
 * building's width in % of the island, ax/ay the base point inside the building's art. The SERVER copy is
 * server/lounge.js — ids, prices, `auto` and `levels` must match it, and
 * server/test-lounge.js fails if they do not.
 */
export const DISTRICTS = {
  Core: { label: 'The Plaza', color: '#e0b44c' },
  Living: { label: 'Living Facilities', color: '#7fc98f' },
  Factory: { label: 'Factory', color: '#e8a24c' },
  Modification: { label: 'Modification Center', color: '#b48cf0' },
  Garage: { label: 'Garage', color: '#6fb3f2' },
};

export const LOUNGE_MODULES = [
 {
  "id": "plaza",
  "name": "Chrom’s Kiosk",
  "district": "Core",
  "x": 49.6,
  "y": 33.3,
  "w": 10.7,
  "ax": 0.513,
  "ay": 0.957,
  "price": 0,
  "auto": true,
  "levels": 1,
  "text": [
   "The guide’s desk. Mycelius Chrom, shopkeeper and mentor, shows you the house."
  ]
 },
 {
  "id": "door",
  "name": "Universal Travel",
  "district": "Core",
  "x": 50.0,
  "y": 10.5,
  "w": 7.2,
  "ax": 0.5,
  "ay": 0.94,
  "price": 0,
  "auto": true,
  "levels": 1,
  "text": [
   "The door of descent. It doesn’t level. It knows where you’re going."
  ]
 },
 {
  "id": "rest",
  "name": "Restrooms",
  "district": "Living",
  "x": 29.2,
  "y": 17.4,
  "w": 6.2,
  "ax": 0.495,
  "ay": 0.86,
  "price": 0,
  "auto": true,
  "levels": 1,
  "text": [
   "Monitored. The Corporation thanks you for your compliance."
  ]
 },
 {
  "id": "dorm",
  "name": "Dormitories",
  "district": "Living",
  "x": 24.8,
  "y": 24.4,
  "w": 15.8,
  "ax": 0.505,
  "ay": 0.888,
  "price": 0,
  "auto": true,
  "levels": 1,
  "text": [
   "Free rest: resolvable conditions resolve over downtime; +1 HP per part per downtime."
  ]
 },
 {
  "id": "med",
  "name": "Med Bay",
  "district": "Living",
  "x": 20.2,
  "y": 29.3,
  "w": 11,
  "ax": 0.5,
  "ay": 0.9,
  "price": 0,
  "auto": true,
  "levels": 3,
  "text": [
   "The full medical restore, invoiced Floor × 2^claims UT (§16). Bleed-out stabilization always free.",
   "Bulk rate: heal the whole party for the sum minus the cheapest member’s bill.",
   "Premium plan: first claim each floor at half price; the recovery spa doubles the free-rest trickle."
  ]
 },
 {
  "id": "kitchen",
  "name": "Kitchen",
  "district": "Living",
  "x": 17.4,
  "y": 39.6,
  "w": 11,
  "ax": 0.5,
  "ay": 0.9,
  "price": 5,
  "auto": false,
  "levels": 3,
  "text": [
   "1 Meal per contestant per deployment: eating (1 Moment) removes Exhausted T1 or delays Exhausted one advancement.",
   "2 Meals; meals also delay Infected once.",
   "Pre-deployment feast: the party is immune to Exhausted until the first Clock reset of the run."
  ]
 },
 {
  "id": "farm",
  "name": "Farm",
  "district": "Living",
  "x": 25.4,
  "y": 54.7,
  "w": 12,
  "ax": 0.5,
  "ay": 0.9,
  "price": 10,
  "auto": false,
  "levels": 3,
  "text": [
   "Ingredient supply + one party companion animal (GM-statted, permanently losable).",
   "Mounts (overworld speed + carry) and livestock: bandage and antitoxin crafting stock.",
   "The menagerie: a trained battle-beast, exotic boss-livestock, and the petting-zoo segment."
  ]
 },
 {
  "id": "forge",
  "name": "Forging Station",
  "district": "Factory",
  "x": 63.3,
  "y": 16.1,
  "w": 11,
  "ax": 0.5,
  "ay": 0.9,
  "price": 5,
  "auto": false,
  "levels": 3,
  "text": [
   "Craft and repair Crude–Basic weapons and tools.",
   "Craft Quality.",
   "Master forge: Superior."
  ]
 },
 {
  "id": "gold",
  "name": "Goldsmith",
  "district": "Factory",
  "x": 58.5,
  "y": 21.7,
  "w": 8,
  "ax": 0.5,
  "ay": 0.9,
  "price": 10,
  "auto": false,
  "levels": 3,
  "text": [
   "Trinkets (the 20 ring slots), each holding one Lesser modifier.",
   "Normal-modifier trinkets.",
   "Barter bench: surplus valuables into Upgrade Tokens."
  ]
 },
 {
  "id": "meld",
  "name": "Melding Station",
  "district": "Factory",
  "x": 67.7,
  "y": 23.4,
  "w": 9,
  "ax": 0.5,
  "ay": 0.9,
  "price": 10,
  "auto": false,
  "levels": 3,
  "text": [
   "Merge 2 same-type items into 1: better base + one modifier from the sacrifice.",
   "Keep two modifiers from the sacrifice.",
   "Once per floor, a meld bumps the result one tier."
  ]
 },
 {
  "id": "fab",
  "name": "Advanced Fabricator",
  "district": "Factory",
  "x": 71.7,
  "y": 30.3,
  "w": 12,
  "ax": 0.5,
  "ay": 0.9,
  "price": 10,
  "auto": false,
  "levels": 3,
  "text": [
   "The giant 3D printer. L1 prints ammo only; magazines refill free.",
   "Gadget printing.",
   "Futuristic weaponry."
  ]
 },
 {
  "id": "altar",
  "name": "Enchantment Altar",
  "district": "Factory",
  "x": 78.8,
  "y": 21.7,
  "w": 8,
  "ax": 0.5,
  "ay": 0.9,
  "price": 10,
  "auto": false,
  "levels": 3,
  "text": [
   "Extract or apply modifiers; Lesser extraction destroys the modifier on a d6 roll of 1–2.",
   "Destruction only on a 1.",
   "Lesser extraction never destroys."
  ]
 },
 {
  "id": "tower",
  "name": "Wizard’s Tower",
  "district": "Factory",
  "x": 85.0,
  "y": 28.3,
  "w": 5,
  "ax": 0.5,
  "ay": 0.95,
  "price": 15,
  "auto": false,
  "levels": 3,
  "text": [
   "The magic source: reveals magic skills (level 0) to qualifying contestants; craft Lesser modifiers.",
   "Craft Normal modifiers.",
   "Commission relics: GM-authored unique magic items."
  ]
 },
 {
  "id": "gem",
  "name": "Skill Gemstone",
  "district": "Modification",
  "x": 79.3,
  "y": 40.8,
  "w": 8,
  "ax": 0.5,
  "ay": 0.92,
  "price": 5,
  "auto": false,
  "levels": 3,
  "text": [
   "Merges and mutations of compatible skills (§4.5 keywords) + respec.",
   "Mutation preview: the outcome is revealed before you commit.",
   "Once per campaign, a merge leaves the consumed skill at level 0."
  ]
 },
 {
  "id": "tattoo",
  "name": "Tattoo Artist",
  "district": "Modification",
  "x": 89.7,
  "y": 40.8,
  "w": 7,
  "ax": 0.5,
  "ay": 0.9,
  "price": 25,
  "auto": false,
  "levels": 3,
  "text": [
   "One tattoo: +1 flat physical resistance, +1 space of free movement, or +1 Camera Call.",
   "Second tattoo slot; threshold dice d4 → d6.",
   "Threshold dice d6 → d8; swap one tattoo per downtime."
  ]
 },
 {
  "id": "surgeon",
  "name": "Surgeon’s Table",
  "district": "Modification",
  "x": 75.7,
  "y": 51.0,
  "w": 10,
  "ax": 0.5,
  "ay": 0.9,
  "price": 20,
  "auto": false,
  "levels": 3,
  "text": [
   "Reattach severed parts, prosthetic fitting, race change. Add, remove or change a part.",
   "Animal-part grafts from the beast you brought back.",
   "Boss-part grafts, with their quirks; restore one destroyed part per floor."
  ]
 },
 {
  "id": "aug",
  "name": "Augmentation Hub",
  "district": "Modification",
  "x": 87.9,
  "y": 52.9,
  "w": 12,
  "ax": 0.5,
  "ay": 0.9,
  "price": 20,
  "auto": false,
  "levels": 3,
  "text": [
   "Mechanical prosthetics + utility implants.",
   "Weaponized prosthetics.",
   "Integrated auto-loader."
  ]
 },
 {
  "id": "bike",
  "name": "Bike Shop",
  "district": "Garage",
  "x": 36.1,
  "y": 64.6,
  "w": 9,
  "ax": 0.5,
  "ay": 0.9,
  "price": 30,
  "auto": false,
  "levels": 3,
  "text": [
   "Fast overworld travel, 1–2 riders.",
   "Sidecars + saddlebags.",
   "Stunt fleet: televised race segments."
  ]
 },
 {
  "id": "car",
  "name": "Car Shop",
  "district": "Garage",
  "x": 48.2,
  "y": 65.6,
  "w": 10,
  "ax": 0.5,
  "ay": 0.9,
  "price": 30,
  "auto": false,
  "levels": 3,
  "text": [
   "Party transport + real carry capacity.",
   "Off-road builds.",
   "The tour bus: a mobile mini-Lounge."
  ]
 },
 {
  "id": "armory",
  "name": "Armory",
  "district": "Garage",
  "x": 63.2,
  "y": 65.2,
  "w": 13,
  "ax": 0.5,
  "ay": 0.9,
  "price": 75,
  "auto": false,
  "levels": 3,
  "text": [
   "One armored vehicle: mobile cover (~10 HP).",
   "Plating (+HP) and a ram.",
   "The war rig: heavy ranged mount; the crew cabin stabilizes bleed-outs."
  ]
 }
];

const UPGRADE_COST = { 2: 5, 3: 15 };
export const moduleById = (id) => LOUNGE_MODULES.find(m => m.id === id) || null;

/** What raising a module from `level` to the next costs, or null at the top. */
export function nextStep(mod, level) {
  const next = level + 1;
  if (!mod || next > mod.levels) return null;
  return { level: next, cost: next === 1 ? mod.price : UPGRADE_COST[next] };
}

/** Modules whose level went up between two snapshots — each one gets the beam. */
export function raised(before, after) {
  if (!before) return [];
  return Object.keys(after || {}).filter(id => (after[id] || 0) > (before[id] || 0))
    .map(id => ({ id, from: before[id] || 0, to: after[id] }));
}

/** The image for a module, served from client/public/lounge/. */
export const artFor = (id) => `/lounge/${id}.png`;
