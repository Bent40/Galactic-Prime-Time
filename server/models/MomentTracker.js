const mongoose = require('mongoose');

// One combatant on the Clock. `moment` is when they can act NEXT (1–10; 0 = not
// scheduled). §5.3: declaring on Moment M with cost C moves it to M − C.
const entrySchema = new mongoose.Schema({
  entryId:      { type: String,  required: true },
  name:         { type: String,  required: true },
  type:         { type: String,  enum: ['player', 'mob'], default: 'mob' },
  tier:         { type: String,  default: 'mob' },   // mob | elite | boss | legendary | player
  moment:       { type: Number,  default: 0, min: 0, max: 10 },
  color:        { type: String,  default: '#ff2255' },
  userId:       { type: String,  default: '' },
  phases:       { type: Array,   default: [] },       // copied from Enemy.phases at add-time
  currentPhase: { type: Number,  default: 0 },        // index into phases[]
  // ── the table's combat clock (2026-12-05) ──
  tokenId:      { type: String,  default: '' },       // the table token this row tracks, if any
  side:         { type: String,  enum: ['party', 'enemy'], default: 'enemy' },
  hidden:       { type: Boolean, default: false },    // players do not see this row (an unspotted enemy)
  // A 2+ cost action in flight: { name, cost, declaredAt, resolveAt }. The actor is
  // Exposed and takes no other action until resolveAt (§5.3). null = none.
  windup:       { type: mongoose.Schema.Types.Mixed, default: null },
  lastAction:   { type: mongoose.Schema.Types.Mixed, default: null },  // { name, cost, at: moment, clock }
}, { _id: false });

const momentTrackerSchema = new mongoose.Schema({
  currentMoment: { type: Number, default: 0, min: 0, max: 10 },   // counts DOWN 10 → 1 (§5.1); 0 = no fight
  clock:         { type: Number, default: 0 },
  entries:       { type: [entrySchema], default: [] },
  tieFirst:      { type: String, enum: ['party', 'enemy'], default: 'party' },  // §5.2: who acts first on a shared Moment
  log:           { type: [mongoose.Schema.Types.Mixed], default: [] },          // the last 40 declared actions
}, { timestamps: true });

module.exports = mongoose.model('MomentTracker', momentTrackerSchema);
