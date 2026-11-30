// Making the practice persona feel like the person: a tone (casual / professional / formal), a
// voice and first name that fit them, and their real career background, told as the persona's own
// path. The persona still has a made-up first name and never claims to be the real person; the
// real name is scrubbed out of everything here. Used by lib/practice.js and lib/voice.js.

export const TONES = { casual: 'Casual', professional: 'Professional', formal: 'Formal' };
export const VOICE_GENDERS = ['auto', 'female', 'male'];

// How each tone talks. Deliberately far apart so the difference is obvious.
export const TONE_RULES = {
  casual:
    'Very relaxed, like texting a friend out loud. Use contractions and casual words ("yeah", "honestly", "kinda", "no worries"), laugh a little, joke, go on small tangents, use first names. Short, loose sentences. You don\'t care about polish; you care whether they seem real.',
  professional:
    'Friendly but businesslike, like a typical informational interview. Clear, complete sentences, warm without being chummy, no slang. You expect them to have done some homework.',
  formal:
    'Formal and reserved, like meeting a senior executive. Measured, precise sentences, no slang, no jokes, no contractions. Address them politely, keep a little distance, and expect a structured, well-prepared conversation. Small mistakes in etiquette are noticed.',
};

// Speech style per tone (ElevenLabs TTS overrides): looser and quicker for casual, steadier and
// slower for formal.
export const TONE_SPEECH = {
  casual: { speed: 1.08, stability: 0.3 },
  professional: { speed: 1.0, stability: 0.5 },
  formal: { speed: 0.92, stability: 0.75 },
};

// First names by voice, so the name always fits the voice.
export const FEMALE_NAMES = ['Maya', 'Priya', 'Elena', 'Aisha', 'Lena', 'Nora', 'Rosa', 'Hana'];
export const MALE_NAMES = ['Marcus', 'Daniel', 'Theo', 'Kenji', 'Owen', 'Leo', 'Jordan', 'Sam'];

// Pronouns the person listed themselves ("Ada Example (she/her)", or on their profile). Gender is
// never guessed from a name.
export function pronounGender(...texts) {
  const t = texts.map((x) => String(x ?? '')).join(' ');
  if (/\b(she\s*\/\s*(her|hers|they))\b/i.test(t)) return 'female';
  if (/\b(he\s*\/\s*(him|his|they))\b/i.test(t)) return 'male';
  return null;
}

// 'female' | 'male' | null: the setup choice, or (auto) the person's own pronouns.
export function resolveGender(choice, pronouns) {
  if (choice === 'female' || choice === 'male') return choice;
  return pronouns ?? null;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function scrub(text, realName) {
  let out = String(text ?? '');
  for (const p of String(realName ?? '').split(/\s+/).filter((x) => x.length > 1)) out = out.replace(new RegExp(`\\b${esc(p)}\\b`, 'gi'), '').replace(/\s{2,}/g, ' ');
  return out.replace(/https?:\/\/\S+|\b\S+\.(com|org|io|dev|net|ai|edu)\b\S*/gi, '').trim();
}
const clipTo = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Their career path and school life from the map (Exa profile) and the Work lookup's "From their
// profile" details. Project names are left out (they could identify the person); what the project
// was about is kept.
export function personaBackground(person, realName) {
  if (!person) return null;
  const s = (x, n = 120) => clipTo(scrub(x, realName), n);
  const roles = (person.experience ?? [])
    .filter((x) => x?.title || x?.company)
    .slice(0, 5)
    .map((x) => s([x.title, x.company && `at ${x.company}`].filter(Boolean).join(' ') + (x.from ? ` (${[x.from, x.to || 'now'].map((d) => String(d).slice(0, 4)).join('-')})` : '')));
  const prof = person.work?.profile ?? null;
  const schools = (prof?.education?.length ? prof.education : person.education ?? [])
    .filter((e) => e?.school)
    .slice(0, 3)
    .map((e) => s([e.degree, e.school && `${e.degree ? 'at ' : ''}${e.school}`, e.years && `(${e.years})`].filter(Boolean).join(' ')));
  const clubs = [...(prof?.activities ?? []), ...(prof?.education ?? []).flatMap((e) => e.activities ?? [])].slice(0, 5).map((c) => s(c, 80));
  const projects = (prof?.projects ?? []).map((p) => s(p.description, 160)).filter(Boolean).slice(0, 3);
  const honors = (prof?.honors ?? []).slice(0, 3).map((h) => s(h, 100));
  const volunteering = (prof?.volunteering ?? []).slice(0, 2).map((v) => s([v.role, v.organization].filter(Boolean).join(' at '), 100));
  const out = { roles, schools, clubs, projects, honors, volunteering };
  return Object.values(out).some((v) => v.length) ? out : null;
}

// The background as prompt lines.
export function backgroundLines(b) {
  if (!b) return '';
  const lines = [
    b.roles.length && `- Career so far: ${b.roles.join('; ')}`,
    b.schools.length && `- Studied: ${b.schools.join('; ')}`,
    b.clubs.length && `- Clubs and activities: ${b.clubs.join('; ')}`,
    b.projects.length && `- Projects you've done (describe them, don't name them): ${b.projects.join(' | ')}`,
    b.honors.length && `- Recognition: ${b.honors.join('; ')}`,
    b.volunteering.length && `- Volunteering: ${b.volunteering.join('; ')}`,
  ].filter(Boolean);
  return lines.length
    ? `\nYour background. This is your own path: draw on it naturally when it fits (your first job, what you studied, a club that shaped you), the way a real person would mention their history. Never recite it as a list, and don't invent details beyond it:\n${lines.join('\n')}\n`
    : '';
}
