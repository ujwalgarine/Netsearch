// Voice practice: talk to the coffee-chat persona out loud through an ElevenLabs agent.
// The server keeps the ElevenLabs API key. It hands the browser a one-time signed URL plus the
// session's persona, and afterwards imports the call transcript from ElevenLabs (not from the
// browser) into practice_messages, so the existing feedback report scores it unchanged.

import { personaPrompt } from './practice.js';
import { TONE_SPEECH } from './persona.js';

const API = 'https://api.elevenlabs.io/v1/convai';

// Call length cap per practice length, in seconds.
export const MAX_SECONDS = { short: 5 * 60, standard: 8 * 60, long: 12 * 60 };
const RESUME_LINE = "Sure, happy to keep talking. Where were we?";

// A voice that fits the persona's gender (from setup or their pronouns; lib/persona.js) and the
// session's tone. Only ElevenLabs' built-in ("premade") voices: Voice Library voices are not usable
// by an agent unless added to the account first, and ElevenLabs silently falls back to its default.
export const VOICES = {
  female: { casual: 'cgSgspJ2msm6clMCkdW9' /* Jessica */, professional: 'EXAVITQu4vr4xnSDxMaL' /* Sarah */, formal: 'XrExE9yKIg1WjnnlVkGX' /* Matilda */ },
  male: { casual: 'iP95p4xoKVk53GoZ742B' /* Chris */, professional: 'cjVigY5qzO86Huf0OWal' /* Eric */, formal: 'nPczCjzI2devNBz1zQrb' /* Brian */ },
};
const FEMALE_NAMES = new Set(['Maya', 'Priya', 'Elena', 'Aisha', 'Lena', 'Nora', 'Rosa', 'Hana']);
export function voiceFor(persona, tone = 'professional') {
  const gender = persona?.gender ?? (FEMALE_NAMES.has(persona?.first_name) ? 'female' : 'male');
  const set = VOICES[gender] ?? VOICES.male;
  return set[tone] ?? set.professional;
}

export class VoiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function voiceConfig(env = process.env) {
  const apiKey = env.ELEVENLABS_API_KEY?.trim();
  const agentId = env.ELEVENLABS_PRACTICE_AGENT_ID?.trim();
  const placeholder = (v) => !v || v.startsWith('your-') || v.includes('xxxx');
  return placeholder(apiKey) || placeholder(agentId) ? null : { apiKey, agentId };
}

async function eleven(cfg, path) {
  let res;
  try {
    res = await fetch(`${API}${path}`, { headers: { 'xi-api-key': cfg.apiKey } });
  } catch (err) {
    throw new VoiceError(502, "Couldn't reach ElevenLabs. Check your connection and try again.");
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[elevenlabs]', res.status, body.slice(0, 300));
    if (res.status === 401) throw new VoiceError(502, 'ElevenLabs rejected the API key. Check ELEVENLABS_API_KEY in .env.');
    if (res.status === 404) throw new VoiceError(404, 'ElevenLabs could not find that agent or call. Check ELEVENLABS_PRACTICE_AGENT_ID in .env.');
    if (res.status === 429) throw new VoiceError(429, 'ElevenLabs is rate limiting or out of credits. Try again in a bit.');
    throw new VoiceError(502, 'Something went wrong talking to ElevenLabs. Check the server terminal for details.');
  }
  return res.json();
}

// The transcript so far, so a voice call can pick up a chat that started in text.
function historyBlock(history) {
  const lines = history
    .slice(-20)
    .map((m) => `${m.role === 'user' ? 'Student' : 'You'}: ${String(m.content).slice(0, 600)}`);
  return lines.length ? `\n\nThe conversation so far (continue from here; don't repeat yourself):\n${lines.join('\n')}` : '';
}

// What the browser needs to open the call.
export async function startCall(cfg, session, history) {
  const scenario = session.scenario_json;
  const { signed_url } = await eleven(cfg, `/conversation/get-signed-url?agent_id=${encodeURIComponent(cfg.agentId)}`);
  const onlyOpening = history.length <= 1;
  const opening = history.find((m) => m.role === 'assistant')?.content ?? '';
  return {
    signed_url,
    dynamic_variables: {
      practice_session_id: session.id,
      opening_line: onlyOpening && opening ? opening : RESUME_LINE,
      persona_instructions: personaPrompt(scenario) + (onlyOpening ? '' : historyBlock(history)),
    },
    max_duration_seconds: MAX_SECONDS[scenario.length] ?? MAX_SECONDS.standard,
    voice_id: voiceFor(scenario.persona, scenario.tone),
    speech: TONE_SPEECH[scenario.tone] ?? TONE_SPEECH.professional, // { speed, stability }
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fetch the finished call from ElevenLabs and turn it into practice messages.
// The call must belong to our agent and must have been started for this practice session.
export async function fetchTranscript(cfg, sessionId, conversationId) {
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(String(conversationId))) throw new VoiceError(400, 'Invalid call id.');
  let convo;
  // Right after hang-up the transcript can take a moment to land.
  for (let attempt = 0; attempt < 6; attempt++) {
    convo = await eleven(cfg, `/conversations/${conversationId}`);
    if (convo.status !== 'in-progress' && convo.status !== 'initiated' && convo.transcript?.length) break;
    await sleep(1500);
  }
  if (convo.agent_id !== cfg.agentId) throw new VoiceError(404, 'That call is not a practice call.');
  const vars = convo.conversation_initiation_client_data?.dynamic_variables ?? {};
  if (vars.practice_session_id !== sessionId) throw new VoiceError(404, 'That call belongs to a different practice chat.');

  const turns = (convo.transcript ?? [])
    .map((t) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: String(t.message ?? '').trim() }))
    .filter((t) => t.content);
  // The agent's scripted first line is either the opening (already saved) or a "where were we" filler.
  if (turns[0]?.role === 'assistant') turns.shift();

  // Merge back-to-back lines from the same speaker into one message.
  const merged = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.content += ` ${t.content}`;
    else merged.push({ ...t });
  }
  return merged.map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
}

// Remember which calls were imported, so finishing twice never duplicates the transcript.
export async function markImported(db, userId, session, conversationId) {
  const scenario = { ...session.scenario_json };
  scenario.voice_calls = [...(scenario.voice_calls ?? []), conversationId].slice(-50);
  const { error } = await db
    .from('practice_sessions')
    .update({ scenario_json: scenario })
    .eq('user_id', userId)
    .eq('id', session.id)
    .eq('status', 'active');
  if (error) throw new Error(`save the voice call: ${error.message}`);
}
