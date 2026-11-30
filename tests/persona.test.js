// Persona tone, voice and background (lib/persona.js, used by lib/practice.js and lib/voice.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pronounGender, resolveGender, personaBackground, FEMALE_NAMES, MALE_NAMES } from '../lib/persona.js';
import { parseSetup, buildScenario, personaPrompt } from '../lib/practice.js';
import { voiceFor, startCall, VOICES } from '../lib/voice.js';

const ID = '00000000-0000-4000-8000-000000000001';
const CONN = { id: ID, name: 'Ada Example (she/her)', title: 'Product Manager', organization: 'Contoso', why: 'Ada Example moved from engineering into product.', branch_label: 'UW alumni at Contoso', talking_points_json: [] };
const PERSON = {
  name: 'Ada Example', headline: 'PM at Contoso',
  experience: [{ title: 'Product Manager', company: 'Contoso', from: '2023-01' }, { title: 'Software Engineer', company: 'Fabrikam', from: '2020-06', to: '2022-12' }],
  education: [{ school: 'University of Washington', degree: 'BS' }],
  work: { profile: { education: [{ school: 'University of Washington', degree: 'BS, Informatics', years: '2016 - 2020', activities: ['Husky Robotics'] }], activities: ['Women in Tech'], projects: [{ name: 'AdaBot', description: 'A chatbot Ada Example built for campus dining menus.', year: '2019' }], honors: ["Dean's List"], volunteering: [], publications: [], certifications: [], skills: [] } },
};
const scenario = (body, person = PERSON, conn = CONN) => {
  const { setup, error } = parseSetup({ connection_id: ID, goal: 'learn_role', ...body });
  assert.equal(error, undefined);
  return buildScenario(setup, conn, { goal: 'PM internship', profile: 'CS junior', work_themes: [], person }, { mock: false });
};

test('setup takes a tone and a voice, with sensible defaults, and rejects unknown ones', () => {
  const d = parseSetup({ connection_id: ID, goal: 'learn_role' }).setup;
  assert.equal(d.tone, 'professional');
  assert.equal(d.voice_gender, 'auto');
  assert.equal(parseSetup({ connection_id: ID, goal: 'learn_role', tone: 'rude' }).error, 'Unknown tone.');
  assert.equal(parseSetup({ connection_id: ID, goal: 'learn_role', voice_gender: 'robot' }).error, 'Unknown voice.');
});

test('gender comes from the setup choice or their own pronouns, never from a name', () => {
  assert.equal(pronounGender('Ada Example (she/her)'), 'female');
  assert.equal(pronounGender('Bo Chen', 'he/him · Engineer'), 'male');
  assert.equal(pronounGender('Maria Garcia'), null);
  assert.equal(resolveGender('male', 'female'), 'male', 'an explicit choice wins');
  assert.equal(resolveGender('auto', null), null);
});

test('the made-up first name and the voice always match', () => {
  const her = scenario({ voice_gender: 'auto' });
  assert.equal(her.persona.gender, 'female');
  assert.ok(FEMALE_NAMES.includes(her.persona.first_name));
  assert.equal(voiceFor(her.persona, 'casual'), VOICES.female.casual);
  const him = scenario({ voice_gender: 'male' });
  assert.equal(him.persona.gender, 'male');
  assert.ok(MALE_NAMES.includes(him.persona.first_name));
  assert.equal(voiceFor(him.persona, 'formal'), VOICES.male.formal);
  assert.notEqual(voiceFor(him.persona, 'casual'), voiceFor(him.persona, 'formal'), 'tones sound different too');
});

test('with no choice and no pronouns, the same person always gets the same voice', () => {
  const noPronouns = { ...CONN, name: 'Ada Example' };
  const a = scenario({ voice_gender: 'auto' }, { ...PERSON, headline: 'PM' }, noPronouns);
  const b = scenario({ voice_gender: 'auto' }, { ...PERSON, headline: 'PM' }, noPronouns);
  assert.equal(a.persona.gender, b.persona.gender);
  assert.equal(voiceFor(a.persona), voiceFor(b.persona));
});

test('the background is their real path, without their name or project names', () => {
  const b = personaBackground(PERSON, CONN.name);
  assert.deepEqual(b.clubs, ['Women in Tech', 'Husky Robotics']);
  assert.match(b.roles[1], /Software Engineer at Fabrikam \(2020-2022\)/);
  assert.doesNotMatch(JSON.stringify(b), /Ada|AdaBot/);
  assert.equal(personaBackground(null, 'x'), null);
});

test('the prompt carries the tone and the background; tones are clearly different', () => {
  const casual = personaPrompt(scenario({ tone: 'casual' }));
  const formal = personaPrompt(scenario({ tone: 'formal' }));
  assert.match(casual, /Tone: Casual\./);
  assert.match(casual, /honestly/);
  assert.match(formal, /Tone: Formal\./);
  assert.match(formal, /no contractions/);
  assert.match(casual, /Studied: BS, Informatics at University of Washington/);
  assert.match(casual, /Husky Robotics/);
  assert.doesNotMatch(casual, /Ada Example|AdaBot/);
});

test('a voice call gets the tone\'s pace and steadiness', async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ signed_url: 'wss://x' }) });
  try {
    const s = { id: 'sess', scenario_json: scenario({ tone: 'formal', mode: 'voice' }) };
    const call = await startCall({ apiKey: 'k', agentId: 'a' }, s, [{ role: 'assistant', content: 'Good afternoon.' }]);
    assert.deepEqual(call.speech, { speed: 0.92, stability: 0.75 });
    assert.equal(call.voice_id, VOICES.female.formal, 'she/her, formal');
    assert.match(call.dynamic_variables.persona_instructions, /Tone: Formal/);
  } finally {
    globalThis.fetch = saved;
  }
});
