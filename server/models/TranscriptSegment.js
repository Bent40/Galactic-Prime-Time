const mongoose = require('mongoose');

/**
 * TranscriptSegment — one clip of one player's speech, and then its text (2026-12-01).
 *
 * Lifecycle: `queued` (audio stored, waiting) → `working` (the GM's local Whisper
 * helper claimed it) → `done` (text stored, AUDIO DELETED) or `failed` (audio
 * deleted after too many attempts). Audio is only ever held until it is turned
 * into text: the transcript is what the session keeps, never the voice.
 *
 * `speaker` is copied at upload time (character name if the player has one, else
 * the username) so the transcript still reads correctly after a rename.
 */
const segmentSchema = new mongoose.Schema({
  recordingId: { type: String, required: true, index: true },
  tableId:     { type: String, required: true },
  sessionId:   { type: String, default: '' },
  userId:      { type: String, required: true },
  speaker:     { type: String, required: true },
  startedAt:   { type: Date, required: true },
  durationMs:  { type: Number, default: 0 },
  status:      { type: String, enum: ['queued', 'working', 'done', 'failed'], default: 'queued', index: true },
  audio:       { type: String, default: '' },   // base64, cleared once transcribed or failed
  mime:        { type: String, default: 'audio/webm' },
  text:        { type: String, default: '' },
  attempts:    { type: Number, default: 0 },
  claimedAt:   { type: Date, default: null },
  error:       { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('TranscriptSegment', segmentSchema);
