// "From their profile": clubs, projects, honors and the like that the person listed on their own
// profile page (read on the server by lib/profile.js as part of the Work lookup). Shown at the top of
// the Work tab. Uses el() from app.js.

function profileBlock(p) {
  const box = el('section', 'pf-block');
  box.append(el('p', 'pf-title label', 'From their profile'));
  const group = (label, lines) => {
    const items = lines.filter(Boolean);
    if (!items.length) return;
    const g = el('div', 'pf-group');
    g.append(el('p', 'pf-label', label));
    const ul = el('ul', 'pf-list');
    for (const line of items) ul.append(el('li', null, line));
    g.append(ul);
    box.append(g);
  };
  group('Education', p.education.map((e) => [e.school, e.degree, e.years].filter(Boolean).join(' · ')));
  group('Clubs & activities', [
    ...p.education.flatMap((e) => e.activities.map((a) => (p.education.length > 1 ? `${a} (${e.school})` : a))),
    ...p.activities,
  ]);
  group('Projects', p.projects.map((x) => [x.name + (x.year ? ` (${x.year})` : ''), x.description].filter(Boolean).join(': ')));
  group('Honors & awards', p.honors);
  group('Volunteering', p.volunteering.map((v) => [v.role, v.organization].filter(Boolean).join(', ')));
  group('Publications', p.publications.map((x) => [x.title, x.venue, x.year].filter(Boolean).join(' · ')));
  group('Certifications', p.certifications);
  if (p.skills?.length) group('Skills', [p.skills.join(' · ')]);
  return box;
}
