const mongoose = require('mongoose');
const { BEAT_KINDS, REWARD_KINDS, STATUSES, LOG_KINDS } = require('../utils/sessionScript');

/**
 * GameSession — one session of play: the GM's script for it, and the record of
 * what happened when it ran. Admin-only; nothing here is player-readable.
 *
 * A session belongs to a Table (`tableId`, optional) and is an ordered list of
 * BEATS. A beat is a scene, an encounter (enemies from the Enemy library), a
 * reveal, a reward (items / achievements / marks / boxes to hand out) or a note.
 *
 * Prep writes `beats`. Running writes `status`, `done` on beats, `given` on
 * rewards and the `log`. Ending writes `recap`, which the next session's prep
 * page shows.
 *
 * The live-transcription work attaches to this record by `_id` — its transcript
 * rows carry `sessionId` and live in their own collection, so a long transcript
 * never approaches the 16 MB document cap. `recap` is shared with that work.
 */
const enemyRefSchema = new mongoose.Schema({
  enemyId: { type: String, default: '' },
  name:    { type: String, default: '' },     // denormalised: survives the enemy's deletion
  count:   { type: Number, default: 1, min: 1 },
  budget:  { type: Number, default: 0, min: 0 }, // part budget of ONE, read at prep time
}, { _id: false });

const givenSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  at:     { type: Date, default: Date.now },
}, { _id: false });

const rewardSchema = new mongoose.Schema({
  rewardId: { type: String, required: true },
  kind:     { type: String, enum: REWARD_KINDS, default: 'other' },
  refId:    { type: String, default: '' },    // ItemTemplate / Tag _id when linked
  name:     { type: String, required: true },
  detail:   { type: String, default: '' },
  qty:      { type: Number, default: 1, min: 1 },
  to:       { type: String, default: 'tbd' }, // userId | 'party' | 'each' | 'tbd'
  given:    { type: [givenSchema], default: [] },
}, { _id: false });

const beatSchema = new mongoose.Schema({
  beatId:     { type: String, required: true },
  kind:       { type: String, enum: BEAT_KINDS, default: 'scene' },
  title:      { type: String, default: '' },
  body:       { type: String, default: '' },
  gmOnly:     { type: Boolean, default: false },
  done:       { type: Boolean, default: false },
  doneAt:     { type: Date, default: null },
  improvised: { type: Boolean, default: false },
  enemies:    { type: [enemyRefSchema], default: [] },
  mapId:      { type: String, default: '' },
  mapName:    { type: String, default: '' },
  cueName:    { type: String, default: '' },
  rewards:    { type: [rewardSchema], default: [] },
}, { _id: false });

const logSchema = new mongoose.Schema({
  at:     { type: Date, default: Date.now },
  kind:   { type: String, enum: LOG_KINDS, default: 'note' },
  text:   { type: String, default: '' },
  userId: { type: String, default: '' },   // who a 'give' went to, when it has one
}, { _id: false });

const gameSessionSchema = new mongoose.Schema({
  tableId:   { type: String, default: '', index: true },
  number:    { type: Number, default: 1 },
  title:     { type: String, required: true },
  summary:   { type: String, default: '' },
  floor:     { type: String, default: '' },
  status:    { type: String, enum: STATUSES, default: 'planned' },
  startedAt: { type: Date, default: null },
  endedAt:   { type: Date, default: null },
  beats:     { type: [beatSchema], default: [] },
  log:       { type: [logSchema], default: [] },
  recap:     { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('GameSession', gameSessionSchema);
