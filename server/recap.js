/**
 * recap.js — the after-session play-by-play (2026-12-01, approved mockup).
 *
 * The merged timeline (speech + dice + skills + chat) goes to Claude with every line
 * numbered; Claude returns, per contestant, what they DID and award SUGGESTIONS, each
 * citing the line numbers it came from so the GM can check it against what was said.
 * Nothing here grants anything: an award is a suggestion until the GM presses Grant.
 *
 * The model call is injectable (`setCaller`) so the tests never spend money.
 */
const MODEL = 'claude-opus-5-5';
const MAX_TRANSCRIPT_CHARS = 1_500_000;   // ~400k tokens: far beyond a long session; refuse rather than truncate
const AWARD_KINDS = ['achievement', 'item', 'mark', 'tag', 'viewers', 'other'];

const SYSTEM = `You are the recap writer for Galactic Prime Time, a tabletop RPG run as a reality-TV dungeon crawl.
You receive a numbered transcript of one session: speech from each player's own microphone (so the speaker label is reliable), plus dice rolls, skill uses and chat the table logged.
Speech-to-text makes mistakes, especially with fantasy names; read through obvious mishearings, and never invent events that are not in the transcript.
Separate in-character play from table talk (rules questions, snacks, jokes) and leave the table talk out unless it changed the game.
For each player, list what they did in order, as short concrete beats in past tense, each citing the line numbers it rests on.
Then suggest awards the GM might give: achievements for memorable deeds, items they earned or found, marks for consequential deeds (a deed someone will hold a grudge or feel gratitude over, or that changed what is possible), tags for repeated on-screen behaviour, and viewer spikes for great television. Suggest only what the transcript supports, cite the lines, and say why in one sentence. Suggest nothing rather than something weak.
The GM ("GM" speaker or an admin) narrates; do not give the GM beats or awards.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overview', 'players'],
  properties: {
    overview: { type: 'string', description: 'Three to six sentences: what happened this session, in order.' },
    players: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'beats', 'awards'],
        properties: {
          name: { type: 'string', description: 'The speaker label exactly as it appears in the transcript.' },
          beats: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'lines'],
            properties: { text: { type: 'string' }, lines: { type: 'array', items: { type: 'integer' } } } } },
          awards: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'text', 'why', 'lines'],
            properties: { kind: { type: 'string', enum: AWARD_KINDS }, text: { type: 'string' }, why: { type: 'string' }, lines: { type: 'array', items: { type: 'integer' } } } } },
        },
      },
    },
  },
};

const hhmmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** The numbered transcript the model reads. Lines are 1-based; times are since the recording began. */
function renderTranscript(timeline, startedAt) {
  const t0 = new Date(startedAt).getTime();
  return timeline.map((l, i) => {
    const tag = l.kind === 'speech' ? '' : ` [${l.kind}]`;
    return `#${i + 1} ${hhmmss(new Date(l.at).getTime() - t0)} ${l.who}${tag}: ${String(l.text).replace(/\s+/g, ' ')}`;
  }).join('\n');
}

/**
 * Keep only what the GM can trust: known speakers, line numbers that exist, known
 * award kinds. Each award gets a stable index and a `pending` state; each cited line
 * becomes a time the UI can link to.
 */
function normaliseRecap(raw, timeline, startedAt, roster = {}) {
  const t0 = new Date(startedAt).getTime();
  const n = timeline.length;
  const cite = (lines) => [...new Set((Array.isArray(lines) ? lines : []).map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= n))]
    .sort((a, b) => a - b).slice(0, 12)
    .map(x => ({ line: x, at: timeline[x - 1].at, t: hhmmss(new Date(timeline[x - 1].at).getTime() - t0) }));
  let k = 0;
  const players = (Array.isArray(raw?.players) ? raw.players : []).map(p => {
    const name = String(p?.name || '').trim().slice(0, 60);
    return {
      name, userId: roster[name] || '',
      beats: (p?.beats || []).map(b => ({ text: String(b?.text || '').slice(0, 400), cites: cite(b?.lines) })).filter(b => b.text),
      awards: (p?.awards || []).map(a => ({
        idx: k++, kind: AWARD_KINDS.includes(a?.kind) ? a.kind : 'other',
        text: String(a?.text || '').slice(0, 200), why: String(a?.why || '').slice(0, 400), cites: cite(a?.lines), state: 'pending',
      })).filter(a => a.text),
    };
  }).filter(p => p.name && (p.beats.length || p.awards.length));
  return { overview: String(raw?.overview || '').slice(0, 3000), players };
}

// ── the model call ───────────────────────────────────────────────────────────
async function defaultCaller({ system, user, schema }) {
  if (!process.env.ANTHROPIC_API_KEY) {
    const e = new Error('ANTHROPIC_API_KEY is not set on the server — add it in the Render dashboard.'); e.status = 503; throw e;
  }
  const SDK = require('@anthropic-ai/sdk');
  const Anthropic = SDK.default || SDK;
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',               // on a policy decline the API re-runs on a fallback model in the same call
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: user }],
  });
  if (response.stop_reason === 'refusal') { const e = new Error('The model declined to summarise this transcript.'); e.status = 502; throw e; }
  if (response.stop_reason === 'max_tokens') { const e = new Error('The recap ran out of room; try again.'); e.status = 502; throw e; }
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return { json: JSON.parse(text), model: response.model, usage: response.usage };
}
let caller = defaultCaller;
const setCaller = (fn) => { caller = fn || defaultCaller; };

/** timeline + roster → stored recap. Throws with `.status` on a problem the GM should read. */
async function writeRecap({ timeline, startedAt, roster }) {
  const speech = timeline.filter(l => l.kind === 'speech');
  if (!speech.length) { const e = new Error('There is no transcribed speech yet — is the helper running on your PC?'); e.status = 409; throw e; }
  const transcript = renderTranscript(timeline, startedAt);
  if (transcript.length > MAX_TRANSCRIPT_CHARS) { const e = new Error('This transcript is too long to summarise in one pass.'); e.status = 413; throw e; }
  const names = [...new Set(speech.map(l => l.who))];
  const user = `Players heard this session: ${names.join(', ')}.\n\nTranscript:\n${transcript}`;
  const out = await caller({ system: SYSTEM, user, schema: SCHEMA });
  return { ...normaliseRecap(out.json, timeline, startedAt, roster), model: out.model || MODEL, generatedAt: new Date().toISOString() };
}

module.exports = { MODEL, AWARD_KINDS, SCHEMA, SYSTEM, renderTranscript, normaliseRecap, writeRecap, setCaller, hhmmss };
