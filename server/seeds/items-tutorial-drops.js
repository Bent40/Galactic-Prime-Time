/**
 * Tutorial drops — the roach brothers' weapons (DRAFT 2026-12-05, awaiting owner OK).
 * Source: rulebook/tutorial-enemy-pass.md — Little Brother "Drops: the WHIP
 * (class 3, plain, range 7)"; his signature is 2 Bleed at range 7.
 *
 * Statted from §12.1 Light Large (whips): 3 Physique, 1 Moment, 2 Bleed. "Plain"
 * means no affix and no special effect — you inherit his weapon, not his tricks
 * (DRAG BACK is his, not the whip's). Range 7 is his reach, kept on purpose:
 * §12.1 lets a unique item beat its class line. Floor 0 = band step +0, so the
 * damage number IS the Force.
 *
 *   node seed-items.js --file ./seeds/items-tutorial-drops.js          (dry run)
 *   node seed-items.js --file ./seeds/items-tutorial-drops.js --apply
 */
module.exports = [
  {
    name: "Little Bro's Whip",
    icon: '〰️',
    category: 'Weapons',
    tier: 'Basic',
    subtype: 'Martial',
    attackTypes: ['Single Target'],
    range: '7 line',
    damage: '2',
    damageType: ['Bleed'],
    requirements: '3 Physique, 2 hands + adjacent empty radius, 1 Moment Cost',
    specialEffects: '',
    description: "Braided from shed carapace and hatchery silk. He made it himself, like everything else he owns. It still smells of the brood.",
    boxTiers: [],
    themes: ['tutorial', 'little-brother'],
    source: 'tutorial-drops',
  },
];
