const mongoose = require('mongoose');

/**
 * Recording — one stretch of session transcription on one table (2026-12-01).
 *
 * The GM starts it; while it is `live`, each SEATED player who has said yes sends
 * clips of their OWN mic. One mic per player is the whole speaker-attribution
 * design: a line is labelled by whose browser sent it, so nothing has to guess
 * which voice is whose.
 *
 * Consent is per recording and per player, and a player who has not answered
 * `yes` is never accepted as a source — the server refuses the clip, so a client
 * bug cannot record someone who said no.
 *
 * `sessionId` is the GameSession this recording belongs to (the GM session-script
 * work, `models/GameSession.js`); a recording may start without one and be
 * attached later. The transcript itself lives in TranscriptSegment rows.
 */
const consentSchema = new mongoose.Schema({
  userId:     { type: String, required: true },
  answer:     { type: String, enum: ['yes', 'no'], required: true },
  answeredAt: { type: Date, default: Date.now },
}, { _id: false });

const recordingSchema = new mongoose.Schema({
  tableId:   { type: String, required: true, index: true },
  sessionId: { type: String, default: '' },
  status:    { type: String, enum: ['live', 'paused', 'ended'], default: 'live' },
  startedAt: { type: Date, default: Date.now },
  endedAt:   { type: Date, default: null },
  // Words Whisper should expect (character names, places, skills). Passed to the
  // local helper as its initial prompt, which is what keeps "Vermilia" from
  // coming back as "for Melia".
  vocab:     { type: String, default: '', maxlength: 1000 },
  consents:  { type: [consentSchema], default: [] },
  startedBy: { type: String, default: '' },
  // The after-session play-by-play (recap.js): { overview, players[{name,userId,beats,awards}], model, generatedAt }.
  // An award is a SUGGESTION with state pending|granted|dismissed — nothing is granted by the server.
  recap:     { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

module.exports = mongoose.model('Recording', recordingSchema);
