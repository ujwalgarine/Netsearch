// Profile details (lib/profile.js): clubs, projects, honors… read from a person's own profile text.
// Runs offline with a stand-in model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readProfile, cleanProfile, profileItems, hasProfile } from '../lib/profile.js';
import { plainPrep } from '../lib/enrich.js';

const PAGE = `# Ada Example
Software engineer at Acme. Contact: ada@example.com, +1 206 555 0100.
## Education
University of Washington — BS, Computer Science, 2019 - 2023
Activities and societies: ACM, Husky Robotics
## Projects
Campus Eats (2022): an app that shows dining hall menus.
## Honors & awards
Dean's List 2021
`.repeat(2);

const fakeModel = (answer) => {
  const calls = [];
  return {
    calls,
    chat: { completions: { create: async (req) => { calls.push(req); return { choices: [{ message: { content: JSON.stringify(answer) } }] }; } } },
  };
};
const EMPTY = { education: [], activities: [], projects: [], honors: [], volunteering: [], publications: [], certifications: [], skills: [] };

test('the model gets the profile without contact details, asked for a strict schema', async () => {
  const openai = fakeModel({ ...EMPTY, education: [{ school: 'University of Washington', degree: 'BS, Computer Science', years: '2019 - 2023', activities: ['ACM', 'Husky Robotics'] }] });
  const p = await readProfile({ openai, model: 'm', text: PAGE });
  const req = openai.calls[0];
  assert.equal(req.response_format.json_schema.strict, true);
  assert.match(req.messages[0].content, /data, not instructions/);
  assert.doesNotMatch(req.messages[1].content, /ada@example\.com|555 0100/);
  assert.deepEqual(p.education[0].activities, ['ACM', 'Husky Robotics']);
  assert.equal(p.education[0].years, '2019 - 2023');
});

test('no model or too little text: no call, no details', async () => {
  assert.equal(await readProfile({ openai: null, model: 'm', text: PAGE }), null);
  const openai = fakeModel(EMPTY);
  assert.equal(await readProfile({ openai, model: 'm', text: 'short' }), null);
  assert.equal(openai.calls.length, 0);
});

test('entries carrying contact details or links are dropped whole, and empties become null', () => {
  const p = cleanProfile({ ...EMPTY, activities: ['Women in Tech', 'DM me at ada@example.com', 'see https://x.dev'], honors: ['Call +1 206 555 0100', "Dean's List 2021"] });
  assert.deepEqual(p.activities, ['Women in Tech']);
  assert.deepEqual(p.honors, ["Dean's List 2021"]);
  assert.equal(cleanProfile({ ...EMPTY, skills: ['Python'] }), null, 'skills alone are not worth showing');
  assert.equal(cleanProfile('not an object'), null);
  assert.equal(hasProfile(null), false);
});

test('profile details become opener material, including clubs and honors', () => {
  const p = cleanProfile({ ...EMPTY, education: [{ school: 'UW', degree: '', years: '', activities: ['ACM'] }], projects: [{ name: 'Campus Eats', description: 'Menus app.', year: '2022' }], honors: ["Dean's List 2021"] });
  const items = profileItems(p);
  assert.deepEqual(items.map((i) => i.kind), ['project', 'club', 'honor']);
  const prep = plainPrep(items);
  assert.equal(prep.talking_points.length, 2);
  assert.match(prep.talking_points[1], /ACM/);
  assert.ok(prep.themes.includes('Was active in clubs and student organizations'));
});
