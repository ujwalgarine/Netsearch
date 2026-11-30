// Other names for the same school or employer, so an account that says "Ai2" or "UW" can match a
// profile that says "Allen Institute for AI" or "University of Washington Information School".
// Used by the organization checks in links.js and enrich.js. Matching an organization is never
// enough on its own: those checks still need the person's name to match too.

// Each group lists names of one organization. Short forms are only matched as whole words.
// Leave out short forms that commonly mean several places (GT, Cal, U of M, GS).
const GROUPS = [
  // Schools
  ['University of Washington', 'UW', 'UDub', 'U of Washington', 'UW Seattle', 'Univ. of Washington'],
  ['Washington State University', 'WSU'],
  ['Western Washington University', 'WWU'],
  ['Edmonds College', 'Edmonds Community College'],
  ['Massachusetts Institute of Technology', 'MIT'],
  ['Carnegie Mellon University', 'CMU'],
  ['Stanford University', 'Stanford'],
  ['University of California, Berkeley', 'UC Berkeley', 'UCB'],
  ['University of California, Los Angeles', 'UCLA'],
  ['University of California, San Diego', 'UCSD', 'UC San Diego'],
  ['University of Illinois Urbana-Champaign', 'University of Illinois at Urbana-Champaign', 'UIUC'],
  ['Georgia Institute of Technology', 'Georgia Tech'],
  ['University of Southern California', 'USC'],
  ['University of Michigan', 'UMich'],
  ['University of Texas at Austin', 'UT Austin'],
  ['New York University', 'NYU'],
  // Employers and labs
  ['Allen Institute for AI', 'Allen Institute for Artificial Intelligence', 'Ai2', 'AllenAI'],
  ['Microsoft', 'Microsoft Corporation', 'MSFT', 'Microsoft Research', 'MSR'],
  ['Amazon', 'Amazon.com', 'Amazon Web Services', 'AWS'],
  ['Google', 'Google LLC', 'Alphabet', 'Google Research', 'Google DeepMind', 'DeepMind'],
  ['Meta', 'Meta Platforms', 'Facebook', 'Meta AI', 'FAIR'],
  ['IBM', 'International Business Machines', 'IBM Research'],
  ['JPMorgan Chase', 'JPMorgan', 'J.P. Morgan', 'JPMC'],
  ['Pacific Northwest National Laboratory', 'PNNL'],
  ['Fred Hutchinson Cancer Center', 'Fred Hutch'],
];

const compact = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const GROUP_OF = new Map();
GROUPS.forEach((names, i) => names.forEach((n) => GROUP_OF.set(compact(n), i)));

// The university behind a sub-unit: "University of Washington Information School" → "University of
// Washington", "Stanford University Graduate School of Business" → "Stanford University".
const UNIT = /\s+(?:information|foster|business|law|medical|medicine|engineering|graduate|school|college|department|faculty|division)\b.*$/i;
export function parentOrg(name) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim();
  const of = n.match(/^(university of [a-z.\s]+?)(?=,|\s+-|\s+–|$|\s+(?:information|foster|business|law|medical|medicine|engineering|graduate|school|college|department|faculty|division)\b)/i);
  if (of && of[1].length < n.length) return of[1].trim();
  const uni = n.match(/^(.+? university)\b/i);
  if (uni && uni[1].length < n.length) return uni[1].trim();
  const cut = n.replace(UNIT, '');
  return cut && cut !== n && cut.split(' ').length >= 2 ? cut : null;
}

// The alias group of an organization name (or of the university it belongs to), or -1.
export function orgGroup(name) {
  // Also the name with its sub-unit cut off, even when one word is left ("UW Foster School" → "UW"):
  // that word only counts when it is a listed alias.
  for (const n of [name, parentOrg(name), String(name ?? '').replace(UNIT, '')]) {
    const g = GROUP_OF.get(compact(n));
    if (g !== undefined) return g;
  }
  return -1;
}

export function sameOrg(a, b) {
  const g = orgGroup(a);
  return g !== -1 && g === orgGroup(b);
}

// Every name to look for in a page for one organization: the name itself, the university it belongs
// to, and its aliases.
export function namesFor(name) {
  const g = orgGroup(name);
  const parent = parentOrg(name);
  return [...new Set([name, ...(parent ? [parent] : []), ...(g === -1 ? [] : GROUPS[g])])];
}
