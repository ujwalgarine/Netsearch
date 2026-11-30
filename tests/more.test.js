// More sources (lib/sources/more.js): Hugging Face, Kaggle, Devpost, papers by name, patents and
// bylined posts. Offline: every API answer is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFetcher } from '../lib/sources/http.js';
import { findMoreWork, huggingfaceUser, devpostUser, kaggleUser, orgsNamed } from '../lib/sources/more.js';

const ADA = { name: 'Ada Example', url: 'https://www.linkedin.com/in/adaex', experience: [{ company: 'Contoso', title: 'Engineer' }], education: [{ school: 'University of Washington' }] };
const ORGS = ['Contoso', 'University of Washington'];

function fakeNet(routes) {
  const calls = [];
  const reply = (body, status = 200) => new Response(JSON.stringify(body ?? null), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchImpl = async (url, opts = {}) => {
    calls.push(url);
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    for (const [match, fn] of routes) if (match(u, body)) return reply(fn(u, body));
    return reply({ message: 'Not Found' }, 404);
  };
  return { calls, ctx: { ...createFetcher({ fetchImpl }), exaKey: 'test' } };
}
const exaSearch = (domain) => (u, b) => u.host === 'api.exa.ai' && u.pathname === '/search' && (!domain || b.includeDomains?.includes(domain));
const exaRead = (u) => u.host === 'api.exa.ai' && u.pathname === '/contents';

test('account links are recognized, and site pages are not mistaken for accounts', () => {
  assert.equal(huggingfaceUser('https://huggingface.co/adaex'), 'adaex');
  assert.equal(huggingfaceUser('https://huggingface.co/adaex/tiny-model'), 'adaex');
  assert.equal(huggingfaceUser('https://huggingface.co/models'), null);
  assert.equal(devpostUser('https://devpost.com/adaex'), 'adaex');
  assert.equal(devpostUser('https://devpost.com/software/campus-eats'), null);
  assert.equal(kaggleUser('https://www.kaggle.com/adaex'), 'adaex');
  assert.equal(kaggleUser('https://www.kaggle.com/competitions/titanic'), null);
  assert.deepEqual(orgsNamed('Studied at UW in Seattle', ORGS), ['University of Washington']);
});

test('nothing linked and no hints in the profile: no calls at all', async () => {
  const net = fakeNet([]);
  const r = await findMoreWork({ ctx: net.ctx, person: ADA, orgs: ORGS, links: [], text: 'Engineer at Contoso.' });
  assert.equal(net.calls.length, 0);
  assert.deepEqual(r.items, []);
});

test('Hugging Face: a linked account lists its models; a suggested namesake is left out', async () => {
  const hf = (fullname, orgs = []) => [
    [(u) => u.pathname === '/api/users/adaex/overview', () => ({ fullname, orgs })],
    [(u) => u.pathname === '/api/models', () => [{ id: 'adaex/tiny-model', lastModified: '2026-05-01T00:00:00Z', downloads: 1200, pipeline_tag: 'text-classification' }]],
    [(u) => u.pathname === '/api/datasets' || u.pathname === '/api/spaces', () => []],
  ];
  const linked = await findMoreWork({ ctx: fakeNet(hf('Ada Example')).ctx, person: ADA, orgs: ORGS, links: [{ url: 'https://huggingface.co/adaex', self: true }] });
  assert.deepEqual(linked.items.map((i) => [i.kind, i.title, i.date]), [['model', 'tiny-model', '2026-05-01']]);
  const suggested = await findMoreWork({ ctx: fakeNet(hf('Ada Example', [{ fullname: 'Fabrikam' }])).ctx, person: ADA, orgs: ORGS, links: [{ url: 'https://huggingface.co/adaex', self: false }] });
  assert.deepEqual(suggested.items, []);
  assert.match(suggested.skipped[0].reason, /shares no employer or school/);
});

test('Devpost by name: kept only when exactly one profile names their school or employer', async () => {
  const page = (key, school) => ({ url: `https://devpost.com/${key}`, title: `Ada Example (${key}) | Devpost`, text: `Ada Example\n${school}\nHackathons`, extras: { links: [`https://devpost.com/software/campus-eats-${key}`] } });
  const routes = (pages) => [
    [exaSearch('devpost.com'), () => ({ results: pages.map((p) => ({ url: p.url })) })],
    [exaRead, (u, b) => ({ results: pages.filter((p) => b.urls.includes(p.url)) })],
  ];
  const text = 'Won two hackathons.';
  const one = await findMoreWork({ ctx: fakeNet(routes([page('ada1', 'University of Washington'), page('ada2', 'Some Other School')])).ctx, person: ADA, orgs: ORGS, text });
  assert.deepEqual(one.items.map((i) => i.title), ['Campus eats ada1']);
  const two = await findMoreWork({ ctx: fakeNet(routes([page('ada1', 'UW'), page('ada2', 'University of Washington')])).ctx, person: ADA, orgs: ORGS, text });
  assert.deepEqual(two.items, [], "two matching profiles: we can't tell which is them");
});

test('papers by name: one author with their name and an affiliation; skipped when ORCID covered them', async () => {
  const routes = [
    [(u) => u.host === 'api.openalex.org' && u.pathname === '/authors', () => ({ results: [
      { id: 'https://openalex.org/A1', display_name: 'Ada Example', last_known_institutions: [{ display_name: 'University of Washington' }] },
      { id: 'https://openalex.org/A2', display_name: 'Ada Example', last_known_institutions: [{ display_name: 'University of Oxford' }] },
    ] })],
    [(u) => u.host === 'api.openalex.org' && u.pathname === '/works', (u) => ({ results: u.searchParams.get('filter') === 'author.id:A1' ? [{ display_name: 'Fast Queries', publication_date: '2025-03-01', doi: 'https://doi.org/10.1/x' }] : [] })],
  ];
  const text = 'Research assistant. Publications below.';
  const r = await findMoreWork({ ctx: fakeNet(routes).ctx, person: ADA, orgs: ORGS, text });
  assert.deepEqual(r.items.map((i) => [i.kind, i.title]), [['paper', 'Fast Queries']]);
  const net = fakeNet(routes);
  await findMoreWork({ ctx: net.ctx, person: ADA, orgs: ORGS, text, hasOrcid: true });
  assert.equal(net.calls.length, 0);
});

test('patents: listed as inventor and assigned to their employer; a namesake elsewhere is not', async () => {
  const routes = [[exaSearch('patents.google.com'), () => ({ results: [
    { url: 'https://patents.google.com/patent/US1A', title: 'US1A - Faster joins - Google Patents', text: 'Inventor: Ada Example, Bo Chen\nCurrent Assignee: Contoso Ltd' },
    { url: 'https://patents.google.com/patent/US2B', title: 'US2B - Widgets - Google Patents', text: 'Inventor: Ada Example\nCurrent Assignee: Fabrikam Inc' },
  ] })]];
  const r = await findMoreWork({ ctx: fakeNet(routes).ctx, person: ADA, orgs: ORGS, text: 'Holds a patent on query planning.' });
  assert.deepEqual(r.items.map((i) => [i.kind, i.title]), [['patent', 'Faster joins']]);
});

test("bylined posts: their name as author, on an employer's own site", async () => {
  const routes = [[exaSearch(null), () => ({ results: [
    { url: 'https://devblogs.contoso.com/how-we-shard', title: 'How we shard | Contoso Engineering', author: 'Ada Example', text: 'A long look at how the team shards its databases across regions.' },
    { url: 'https://devblogs.contoso.com/other', title: 'Other post', author: 'Bo Chen', text: 'Not hers at all, written by someone else on the same blog.' },
    { url: 'https://www.linkedin.com/pulse/x', title: 'Pulse', author: 'Ada Example', text: 'A social post.' },
  ] })]];
  const r = await findMoreWork({ ctx: fakeNet(routes).ctx, person: ADA, orgs: ORGS, text: 'I blog about databases.' });
  assert.deepEqual(r.items.map((i) => [i.kind, i.title]), [['post', 'How we shard']]);
});
