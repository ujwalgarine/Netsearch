// More of a person's own public work, beyond GitHub, ORCID, posts and talks (enrich.js):
//   Hugging Face (models, datasets, Spaces) and Kaggle: only accounts they linked themselves.
//   Devpost (hackathon projects): linked, or found by name when the page names their school or
//     employer and is the only such result.
//   Papers (OpenAlex): searched by name only when they have no ORCID; kept when exactly one author
//     has their name and an affiliation from their profile.
//   Patents (Google Patents, read through Exa): they're named as an inventor and the assignee is one
//     of their employers.
//   Bylined posts: written by them (the page's author is their name) on an employer's own site.
// A matching name alone never counts. Public APIs where there are any; pages are read through Exa.

import { canonicalUrl, clip, hostOf, mentionsName, nameVerdict, normalizeUrl, orgsOverlap } from './links.js';
import { namesFor } from './aliases.js';
import { exaContents } from './exa.js';

const HF = 'https://huggingface.co';
const OPENALEX = 'https://api.openalex.org';
const SOCIAL = /(^|\.)(linkedin\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|threads\.net|reddit\.com|youtube\.com|medium\.com|substack\.com|wikipedia\.org)$/;
const LIMITS = { hf: 4, kaggle: 1, devpost: 3, papers: 4, patents: 2, posts: 2 };

const HF_RESERVED = new Set(['models', 'datasets', 'spaces', 'docs', 'blog', 'papers', 'pricing', 'enterprise', 'login', 'join', 'settings', 'organizations', 'tasks', 'learn', 'collections', 'posts', 'chat', 'api']);
export function huggingfaceUser(url) {
  const u = normalizeUrl(url);
  if (!u || hostOf(u) !== 'huggingface.co') return null;
  const [first] = new URL(u).pathname.split('/').filter(Boolean);
  return first && !HF_RESERVED.has(first.toLowerCase()) && /^[a-z0-9][a-z0-9_.-]{0,95}$/i.test(first) ? first : null;
}
const KAGGLE_RESERVED = new Set(['competitions', 'datasets', 'code', 'models', 'discussions', 'learn', 'docs', 'c', 'account', 'search', 'settings', 'organizations']);
export function kaggleUser(url) {
  const u = normalizeUrl(url);
  if (!u || hostOf(u) !== 'kaggle.com') return null;
  const parts = new URL(u).pathname.split('/').filter(Boolean);
  return parts.length === 1 && !KAGGLE_RESERVED.has(parts[0].toLowerCase()) ? parts[0] : null;
}
const DEVPOST_RESERVED = new Set(['software', 'hackathons', 'settings', 'portfolio', 'users', 'about', 'help', 'login', 'register', 'search', 'c', 'api', 'contact']);
export function devpostUser(url) {
  const u = normalizeUrl(url);
  if (!u || hostOf(u) !== 'devpost.com') return null;
  const parts = new URL(u).pathname.split('/').filter(Boolean);
  return parts.length === 1 && !DEVPOST_RESERVED.has(parts[0].toLowerCase()) ? parts[0] : null;
}

// The profile's organizations a page names, in full or by an alias (short ones as whole words).
export function orgsNamed(text, orgs) {
  const t = ` ${String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  return orgs.filter((o) =>
    namesFor(o).some((n) => {
      const w = String(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      return w.length >= 2 && (w.length > 3 || /^[a-z0-9]+$/.test(w)) && t.includes(` ${w} `);
    }),
  );
}
const slugTitle = (slug) => String(slug ?? '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\w/, (c) => c.toUpperCase());
const isoDay = (d) => (d && /^\d{4}-\d{2}-\d{2}/.test(String(d)) ? String(d).slice(0, 10) : d && /^\d{4}$/.test(String(d)) ? String(d) : null);

async function exaSearchRaw(ctx, body) {
  const data = await ctx.fetchJson('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': ctx.exaKey },
    body: JSON.stringify(body),
    timeoutMs: 25_000,
  });
  return Array.isArray(data?.results) ? data.results : [];
}

/**
 * person: the map's person ({ name, url, experience, education }); orgs: employers and schools on the
 * profile. links: [{ url, self }] from their profile and site (self: they linked it themselves).
 * hasOrcid: an ORCID account was found, so OpenAlex is already covered. fresh/off: enrich.js's
 * seen-before and "Not them"/opt-out checks. Returns { items, accounts, skipped, notes }.
 */
// The searches by name cost an Exa search (or an OpenAlex call) each, so each one only runs when
// the person's own profile text points at that kind of work.
export const HINTS = {
  devpost: /\b(devpost|hackathons?)\b/i,
  papers: /\b(publications?|papers?|journal|proceedings|arxiv|research(er)?|ph\.?d|postdoc|professor|scientist)\b/i,
  patents: /\bpatents?\b/i,
  posts: /\b(blog|articles?|wrote|writing|author(ed)?)\b/i,
};

export async function findMoreWork({ ctx, person, orgs, links = [], text = '', hasOrcid = false, fresh = () => true, off = () => false }) {
  const hint = (k) => HINTS[k].test(String(text ?? ''));
  const items = [];
  const accounts = [];
  const skipped = [];
  const notes = [];
  const name = String(person?.name ?? '').trim();
  const employers = (person?.experience ?? []).map((x) => x?.company).filter(Boolean);
  const run = async (label, fn) => {
    try {
      await fn();
    } catch (err) {
      notes.push(`${label}: ${err?.message ?? 'failed'}`);
    }
  };
  const linked = (parse) => {
    const out = [];
    for (const { url, self } of links) {
      const key = parse(url);
      if (key && !out.some((x) => x.key.toLowerCase() === key.toLowerCase()) && !off(url)) out.push({ key, self, url });
    }
    return out;
  };

  await Promise.all([
    // Hugging Face: accounts they linked. One linked by the search index needs their full name
    // on the account and an organization from the profile.
    run('Hugging Face', async () => {
      for (const c of linked(huggingfaceUser).slice(0, 1)) {
        const acct = `${HF}/${c.key}`;
        if (!fresh(acct)) continue;
        const overview = await ctx.fetchJson(`${HF}/api/users/${encodeURIComponent(c.key)}/overview`);
        if (!overview) continue;
        const fullname = String(overview.fullname ?? '');
        if (nameVerdict(name, fullname, c.key) === 'none') {
          skipped.push({ url: acct, reason: `Its name (${clip(fullname, 60)}) doesn't match.` });
          continue;
        }
        const hfOrgs = (overview.orgs ?? []).map((o) => o?.fullname || o?.name).filter(Boolean);
        if (!c.self && !(nameVerdict(name, fullname, c.key) === 'match' && orgsOverlap(hfOrgs, orgs))) {
          skipped.push({ url: acct, reason: 'The search index matched it to the name, but it shares no employer or school with the profile.' });
          continue;
        }
        const via = c.self ? 'Linked on their profile or website' : 'Suggested by the search index; its name and an organization match their profile';
        accounts.push({ kind: 'huggingface', url: acct, label: `Hugging Face · ${c.key}`, via, confirmed: c.self });
        const lists = await Promise.all(
          ['models', 'datasets', 'spaces'].map((t) =>
            ctx.fetchJson(`${HF}/api/${t}?author=${encodeURIComponent(c.key)}&sort=lastModified&direction=-1&limit=${LIMITS.hf}`).catch(() => []),
          ),
        );
        const kinds = { models: 'model', datasets: 'dataset', spaces: 'space' };
        ['models', 'datasets', 'spaces'].forEach((t, i) => {
          for (const r of (Array.isArray(lists[i]) ? lists[i] : []).slice(0, LIMITS.hf)) {
            const id = String(r?.id ?? '');
            if (!id) continue;
            const url = `${HF}/${t === 'models' ? '' : `${t}/`}${id}`;
            const bits = [r.pipeline_tag, r.downloads ? `${r.downloads.toLocaleString('en-US')} downloads` : '', r.likes ? `${r.likes} likes` : ''].filter(Boolean);
            items.push({ kind: kinds[t], title: clip(id.split('/').pop(), 140), url, date: isoDay(r.lastModified ?? r.createdAt), detail: bits.join(' · '), source: 'Hugging Face', via, account: acct });
          }
        });
      }
    }),

    // Kaggle: only a profile they linked themselves, read through Exa.
    run('Kaggle', async () => {
      const c = linked(kaggleUser).find((x) => x.self);
      if (!c) return;
      const acct = `https://www.kaggle.com/${c.key}`;
      if (!fresh(acct)) return;
      const [page] = (await exaContents(ctx, [acct], { chars: 2000, links: 0 })) ?? [];
      if (!page || !mentionsName(`${page.title} ${page.text.slice(0, 600)}`, name)) return;
      const tier = page.text.match(/\b(Grandmaster|Master|Expert|Contributor|Novice)\b/)?.[1];
      const via = 'Linked on their profile or website';
      accounts.push({ kind: 'kaggle', url: acct, label: `Kaggle · ${c.key}`, via, confirmed: true });
      items.push({ kind: 'kaggle', title: `Kaggle profile${tier ? ` (${tier})` : ''}`, url: acct, date: null, detail: clip(page.text.split('\n').find((l) => l.trim().length > 40) ?? '', 180), source: 'Kaggle', via, account: acct });
    }),

    // Devpost: hackathon projects from a profile they linked, or the one profile found by their name
    // that also names their school or employer.
    run('Devpost', async () => {
      let cands = linked(devpostUser).map((c) => ({ ...c, url: `https://devpost.com/${c.key}` }));
      let searched = false;
      if (!cands.length && hint('devpost') && name.split(/\s+/).length >= 2 && orgs.length) {
        const found = await exaSearchRaw(ctx, { query: `${name} Devpost`, numResults: 5, includeDomains: ['devpost.com'], contents: { text: { maxCharacters: 1500 } } });
        const users = [...new Set(found.map((r) => devpostUser(r.url)).filter(Boolean))].map((key) => ({ key, self: false, url: `https://devpost.com/${key}` }));
        cands = users.slice(0, 3);
        searched = true;
      }
      if (!cands.length) return;
      const pages = await exaContents(ctx, cands.map((c) => c.url), { chars: 4000, links: 80 });
      const ok = pages.filter((p) => p && mentionsName(`${p.title} ${p.text.slice(0, 800)}`, name));
      const tied = ok.filter((p) => {
        const c = cands.find((x) => canonicalUrl(x.url) === canonicalUrl(p.url));
        return c?.self || orgsNamed(p.text, orgs).length;
      });
      if (searched && tied.length !== 1) return; // none, or two people we can't tell apart: keep nothing
      for (const p of tied.slice(0, 1)) {
        const c = cands.find((x) => canonicalUrl(x.url) === canonicalUrl(p.url));
        if (!fresh(p.url)) continue;
        const via = c?.self ? 'Linked on their profile or website' : 'Found by searching their name; it names an employer or school from their profile';
        accounts.push({ kind: 'devpost', url: p.url, label: `Devpost · ${c?.key ?? ''}`, via, confirmed: Boolean(c?.self) });
        const projects = [...new Set(p.links.map((l) => normalizeUrl(l)).filter((l) => l && /^https:\/\/devpost\.com\/software\/[a-z0-9-]+$/i.test(l)))];
        for (const url of projects.slice(0, LIMITS.devpost)) {
          items.push({ kind: 'hackathon', title: clip(slugTitle(url.split('/').pop()), 140), url, date: null, detail: 'Hackathon project on Devpost', source: 'Devpost', via, account: p.url });
        }
      }
    }),

    // Papers by name, when no ORCID covered them: exactly one author with their name and an
    // affiliation from the profile.
    run('Papers', async () => {
      if (hasOrcid || !hint('papers') || name.split(/\s+/).length < 2 || !orgs.length) return;
      const key = ctx.openalexKey ? `&api_key=${encodeURIComponent(ctx.openalexKey)}` : '';
      const data = await ctx.fetchJson(`${OPENALEX}/authors?search=${encodeURIComponent(name)}&per_page=10&select=id,display_name,last_known_institutions,affiliations${key}`);
      const authors = (data?.results ?? []).filter((a) => nameVerdict(name, a.display_name) === 'match');
      const instOf = (a) => [...(a.last_known_institutions ?? []), ...(a.affiliations ?? []).map((x) => x?.institution)].map((i) => i?.display_name).filter(Boolean);
      const matches = authors.filter((a) => orgsOverlap(instOf(a), orgs));
      if (matches.length !== 1) return;
      const id = String(matches[0].id).split('/').pop();
      const works = await ctx.fetchJson(`${OPENALEX}/works?filter=author.id:${encodeURIComponent(id)}&sort=publication_date:desc&per_page=${LIMITS.papers}&select=id,display_name,publication_date,doi,primary_location${key}`);
      const via = 'Found by searching their name; the one author whose name and an employer or school match their profile';
      const acct = `https://openalex.org/${id}`;
      accounts.push({ kind: 'openalex', url: acct, label: 'OpenAlex author', via, confirmed: false });
      for (const w of works?.results ?? []) {
        if (!w?.display_name) continue;
        items.push({ kind: 'paper', title: clip(w.display_name, 200), url: w.doi || w.primary_location?.landing_page_url || w.id, date: isoDay(w.publication_date), detail: clip(w.primary_location?.source?.display_name ?? '', 120), source: 'OpenAlex', via, account: acct });
      }
    }),

    // Patents: named as an inventor, and assigned to one of their employers.
    run('Patents', async () => {
      if (!hint('patents') || !employers.length || name.split(/\s+/).length < 2) return;
      const found = await exaSearchRaw(ctx, { query: `${name} inventor ${employers[0]} patent`, numResults: 5, includeDomains: ['patents.google.com'], contents: { text: { maxCharacters: 3000 } } });
      for (const r of found) {
        if (items.filter((x) => x.kind === 'patent').length >= LIMITS.patents) break;
        const text = String(r.text ?? '');
        const inventorBit = text.match(/inventor[s]?\b[^\n]{0,400}/i)?.[0] ?? '';
        const assigneeBit = text.match(/(current\s+)?assignee[^\n]{0,200}/i)?.[0] ?? '';
        if (!mentionsName(inventorBit, name) || !orgsNamed(assigneeBit, employers).length || off(r.url) || !fresh(r.url)) continue;
        const title = String(r.title ?? '').replace(/\s*-\s*Google Patents\s*$/i, '').replace(/^[A-Z]{2}\d+[A-Z]\d?\s*-\s*/, '');
        items.push({ kind: 'patent', title: clip(title, 200), url: r.url, date: isoDay(r.publishedDate), detail: `Assigned to ${orgsNamed(assigneeBit, employers)[0]}`, source: 'Google Patents', via: 'Found by searching their name; they are listed as inventor and the assignee is their employer', account: r.url });
      }
    }),

    // Bylined posts on an employer's own site (its engineering or research blog).
    run('Posts', async () => {
      if (!hint('posts') || !employers.length || name.split(/\s+/).length < 2) return;
      const found = await exaSearchRaw(ctx, { query: `${name} ${employers[0]} blog post`, numResults: 6, contents: { text: { maxCharacters: 1200 } } });
      const hostTokens = employers.flatMap((e) => namesFor(e)).map((n) => String(n).toLowerCase().replace(/[^a-z0-9]/g, '')).filter((t) => t.length >= 3);
      for (const r of found) {
        if (items.filter((x) => x.kind === 'post' && x.source !== 'Their website').length >= LIMITS.posts) break;
        const host = hostOf(r.url);
        if (!host || SOCIAL.test(host) || !hostTokens.some((t) => host.replace(/[^a-z0-9.]/g, '').split('.').some((part) => part === t || part.startsWith(t)))) continue;
        if (!mentionsName(String(r.author ?? ''), name) || off(r.url) || !fresh(r.url)) continue;
        items.push({ kind: 'post', title: clip(String(r.title ?? '').split(/\s[|–—]\s/)[0], 160), url: r.url, date: isoDay(r.publishedDate), detail: clip(String(r.text ?? '').split('\n').find((l) => l.trim().length > 40) ?? '', 180), source: host, via: `Written by them on ${host}, an employer's site`, account: r.url });
      }
    }),
  ]);

  return { items, accounts, skipped, notes };
}
