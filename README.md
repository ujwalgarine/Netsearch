# Network prototype

Chat with an LLM about who you are and what you want, and watch a branching map of real people to network with grow next to the chat. Click anyone for a summary of their background, why they're worth meeting, what you have in common, talking points, and a link to their actual profile.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer and a free [Supabase](https://supabase.com) project. Supabase holds accounts, saved chats and maps.

1. **Set up Supabase (once).**
   1. Open **SQL Editor**, paste in all of [supabase/schema.sql](supabase/schema.sql), and click **Run**. This creates the tables and the row level security rules that keep each user's data private.
   2. Go to **Authentication → Sign In / Providers → Email** and turn **off** "Confirm email". Accounts are email + password, with no verification email.
2. **Fill in `.env`.**
   - `SUPABASE_URL` and `SUPABASE_ANON_KEY`: in Supabase under **Project Settings → API**. Use the publishable (anon) key, never the secret or service_role key.
   - `OPENAI_API_KEY`: plans the branches and writes the details and talking points.
   - `EXA_API_KEY`: finds real people. Create a free key at [dashboard.exa.ai/api-keys](https://dashboard.exa.ai/api-keys). The free tier gives $10 of credits every month, no card needed.
   - Optional, for voice practice: `ELEVENLABS_API_KEY` (ElevenLabs → Developers → API Keys, with ElevenAgents set to **Write**) and `ELEVENLABS_PRACTICE_AGENT_ID` (the "NetPrep Coffee Chat" agent). Without them the Voice option is hidden and everything else works the same.
3. **Install and start.** In this folder, run:

   ```bash
   npm install
   npm start
   ```

4. **Open it.** Go to http://localhost:3000 and click **Get started** to create an account. The app lives at http://localhost:3000/app.

No OpenAI key yet? It still runs with demo data (you'll see a "demo data" badge), so you can try the interface first. With only the OpenAI key, branches are planned but people search is off (you'll see a "people search off" badge).

To run the API tests, use `npm test`. They need the Supabase setup above. See [ARCHITECTURE.md](ARCHITECTURE.md) for how the app fits together.

## Your account

- Every chat and its map are saved to your account as you go. The address becomes `/app/c/…` after the first reply, so a reload or a restart brings you back to it.
- **Past chats** lists your chats by day, with a title search. You can open a chat to keep refining it, or rename or delete it.
- **Save connection** in a person's panel marks them as someone you want to reach out to.
- **Account** shows your name and email, and has sign out and delete account (this needs your password and typing DELETE).
- **Connections**, **Practice** and **Insights** are placeholders for upcoming features.

## Shaping the map

The chat gets you a first map; after that you can edit it directly.

- **Edit a branch:** click its pill (or Tab to it and press Enter). Rename it, change why it matters, or change **Who to find** (the plain-English people search), then **Save & search again**. **Find 4 more** adds people without replacing the ones you have.
- **New branch:** click **+ New branch** on the map (or **+ Branch** in the toolbar), name it, and describe who to find.
- **Merge branches:** drag one branch onto another, or use **Merge** in the toolbar to pick two or more. People are combined and duplicates removed.
- **Move or remove people:** drag a person card onto another branch, or use **Move to branch…** / **Remove from map** in their panel.
- **Your goal and background:** click the goal at the root. **About you** is what talking points and shared ties are based on.
- **Undo:** the toolbar button, Ctrl/Cmd+Z, or the Undo button in the toast that follows any remove, move, merge, or delete.
- **Room to look:** hide the chat with the sidebar button or `\`. Collapse a branch with the count/caret on its pill (or ←/→ when it has focus). Zoom with + / − / fit at the bottom left.
- **Panel sizes:** drag the edge of the chat or the person panel to resize it (double-click the edge to reset), or use the widen button in its corner. The edge is keyboard-focusable too: ←/→ resize (Shift for bigger steps), Home/End jump to min/max, Enter toggles wide. Widths are remembered in your browser. Prep and Profile stay on separate tabs at any width. On phones the same button makes the sheet taller.
- **Reading a person:** opening someone dims the other branches. Step through a branch with ‹ › or ←/→; **Prep** has the talking points (hover to copy), **Profile** has the facts behind them; move/remove live under ⋯.
- Chat follow-ups ("add a branch for design-to-PM switchers", "drop the recruiters") build on your edited map instead of replacing it.
- The map is saved to your account as you edit, so a reload picks up where you left off.

### Practice a coffee chat

Open **Practice** in the sidebar, or press **Practice coffee chat** on any saved connection.

- **Set up:** pick the connection, your goal (learn about their role, advice on breaking in, ask for a referral, or your own), their mood (friendly, busy, skeptical), the length (8, 14 or 20 of your messages), their tone (casual, professional or formal) and, when voice is set up, how you'll talk (text or voice). Their talking points stay on screen as a cheat sheet.
- **Tone:** casual talks like a friend (slang, jokes, first names), professional like a typical informational interview, formal like meeting a senior executive (no contractions, expects polish). In voice chats the tone also changes the voice and how fast and steadily it speaks.
- **Who you're talking to:** the stand-in speaks from the person's real path (roles and years, school and degree, clubs, what their projects were about, honors) as if it were their own, still under a made-up first name and never claiming to be them. Project names and the real name are left out.
- **Chat:** you talk to a stand-in with a made-up first name who matches the person's role and background. It is never presented as the real person. Replies stream in as they're written. **Hint** asks a coach for one next question, shown only to you and never added to the transcript. **End chat** works any time, and the chat ends itself at the turn limit.
- **Voice:** a call screen with a floating orb that follows whoever is talking, live captions and a countdown. The persona says one thing, then waits for you; start talking (or press **Cut in**) to interrupt it. Pick **Voice: Female or Male** in setup, or Auto, which uses the pronouns on their profile and otherwise gives the same person the same voice each time. **End & get feedback** saves the call's transcript (taken from ElevenLabs on the server, not the browser) and scores it like a text chat. Headphones keep the persona from hearing itself.
- **Feedback:** an overall score out of 10; six rubric scores out of 5 (opening, curiosity, listening, specificity about yourself, the ask, the close), each quoting your own words; 3 strengths and 3 things to try; one of your lines rewritten; and a follow-up message draft. Every quote is checked on the server to be word for word from your messages.
- **History:** every session is listed under Practice, with its transcript and report. **Insights** charts your score over time once you've finished two.
- Without an OpenAI key, the persona rotates through 6 demo lines and the feedback is a deterministic demo report, both labelled **Demo**.

## Work and projects

Open a person on the map and their panel gets a **Work** tab: their own public work (projects, repos, papers, current research roles, their own website and its blog posts, posts on DEV, Medium or Substack, their top Stack Overflow answers and their conference talks), each with a link, a date, where it came from, and how we know it is theirs. The **Prep** tab adds up to two openers written from that work, and the practice partner hears about it in general terms only. It is looked up in the background about a second after the panel opens, kept on the map with the person, and checked again after 30 days or when you press **Check again**. Tracked people show it on the **Connections** page too.

- **Only accounts tied to the person.** It starts from the profile already on your map (read through Exa) and follows at most two hops, for example profile, then their website or GitHub, then the DEV, Stack Overflow or speaker page listed there. An account counts when the person linked it in their own words (their profile text, their own site, or a GitHub or ORCID account already tied to them). Exa also suggests accounts its index matched to the name; those only count when they link back to the person, or carry their full name plus an employer or school from the profile. When their profile and site link no GitHub or ORCID, those two are searched by their name, and speaker pages (Sessionize, Speaker Deck, Notist) always are. A search result is kept only when it links back to them, or when it is the one result whose name and an employer or school match the profile; two such results mean we can't tell, so neither is kept. Results that don't count are not stored at all, not even as "left out", since they are most likely other people. A matching name alone never counts, a site needs their name on it, and an account whose own name contradicts the profile is dropped and noted.
- **Not them.** Every item has a **Not them** button. It removes everything from that account, never adds it for that person again, rebuilds the openers without it, and can be undone.
- **Opt-out.** `data/optout.json` lists profile or account URLs of people who asked not to have their work collected. Every user's lookups skip them. Restart the server after editing it.
- **Sources.** Exa contents (the profile and their site, with the links on each page), GitHub REST (profile, recent own repos, the links they listed), the ORCID public API (their record: jobs, schools, works, websites), OpenAlex (their latest papers, by ORCID iD), the DEV API (profile and recent articles), Medium and Substack RSS feeds (titles, dates and tags only, never the post bodies), the Stack Exchange API (their highest-voted answers) and speaker pages read through Exa. Social media posts (LinkedIn, X, Instagram and the like) are never read: a social link only serves as proof an account is theirs. No people-search or data-broker services, no username or email hunting, no LinkedIn scraping.
- **Work only.** Emails, phone numbers and street addresses are stripped before anything is kept or sent to the model. Facts about their employer are never attached to the person.
- **Cost and limits.** About 6 to 15 API calls per person, mostly free, plus up to 9 more when GitHub and ORCID are searched by name. Exa charges per page read (a profile, up to two sites with a few of their posts, and up to two speaker pages) plus one search of speaker sites. One small OpenAI call writes the openers. Each user gets `WORK_LOOKUPS_PER_DAY` lookups a day (default 60). Without keys, GitHub allows 60 calls an hour per server and OpenAlex shares a small daily budget per IP, so set the optional free `GITHUB_TOKEN` (no scopes needed; a name search reads up to two accounts at 3 calls each) and `OPENALEX_API_KEY` (openalex.org/settings/api) for real use. Stack Exchange allows 300 calls a day per server without a key; a free `STACKEXCHANGE_KEY` (stackapps.com) raises that to 10,000. ORCID, DEV, Medium and Substack need no key.
- **From their profile.** The same profile text is also read for what they listed themselves: education with years, clubs and activities, projects, honors, volunteering, publications, certifications and skills (one small OpenAI call; contact details are removed first, and any entry carrying an email, phone number or link is dropped). It shows at the top of the Work tab, feeds the openers, and gives the practice partner their background, so people who link nothing still get something.
- **Other names for the same place.** Organization checks know aliases ("Ai2" = Allen Institute for AI, "UW" = University of Washington and its schools, "AWS" = Amazon) and the university a school belongs to, so a real account that names its employer differently is not thrown out. Look-alikes stay apart (UW is not Waterloo, WSU is not UW).
- **More sources.** Hugging Face (models, datasets, Spaces) and Kaggle when they linked the account; Devpost hackathon projects when linked, or the one profile with their name that also names their school or employer; papers by name through OpenAlex when ORCID didn't cover them (exactly one author with their name and an affiliation from the profile); Google Patents where they're the inventor and an employer is the assignee; and posts on an employer's own site whose author is them. The searches by name only run when their profile mentions that kind of work (hackathons, patents, research or publications, a blog), so most lookups cost nothing extra.
- **Demo mode.** Demo people get placeholder work so the panel can be tried without keys.

## How it works

```
public/tokens.css   design tokens + shared buttons, glass, type ("Sky & Signal", see design inspiration/design.md)
public/field.js     dot-matrix wave background, shared by the landing page and the map
public/landing.*    landing page, served at /
public/landing-hero.js   the hero: preloader, log canvas with cursor-grown moss, GSAP intro
public/login.html, signup.html, auth.*   sign-in and sign-up pages
public/app.html     app shell (sidebar + views), served at /app/*
public/shell.js     app routes, Past chats, Account   (shell.css: their styles)
public/practice.*   Practice: setup, the streamed role-play chat, the feedback report, history
public/voice.*      voice practice: the call screen and orb, the ElevenLabs WebSocket, mic capture (voice-worklet.js)
public/profile.*    "From their profile" at the top of the Work tab
public/styles.css   app styling
public/app.js       chat, map editing, and the D3 branching map
public/assets/      landing page images (map-example.jpg is a screenshot of the app with illustrative people)
server.js           Express server; keeps your API keys off the browser
people.js           Exa people search + talking points grounded in each profile
mock.js             demo data used when no OpenAI key is set
lib/auth.js          sign up / sign in / sessions (Supabase Auth, HttpOnly cookies)
lib/store.js         saved chats, map versions and connections
lib/practice.js      practice sessions: persona / coach / report prompts, demo mode, report schema + quote check
lib/enrich.js        Work and projects: one person's own public work, from accounts tied to their profile
lib/work.js          its routes: /api/people/work and /api/connections/:id/work
lib/profile.js       profile details (clubs, projects, honors…) read from the person's own profile text
lib/persona.js       the practice persona's tone, voice-matched first name and real background
lib/voice.js         voice practice: signed URL for the ElevenLabs agent, transcript import, voices per gender and tone
lib/sources/         readers for Exa, GitHub, ORCID, OpenAlex, DEV, Medium/Substack feeds, Stack Overflow and speaker pages; more.js (Hugging Face, Kaggle, Devpost, papers by name, patents, bylined posts); aliases.js (other names for schools and employers); link and name rules; the shared HTTP cache
data/optout.json     people who asked not to have their work collected
public/work.js       the Work tab, Not them, and the openers from their work
supabase/schema.sql  database tables + row level security (run once in Supabase)
.env                your API keys, model, and port (never commit this)
```

1. `POST /api/network`: the model turns the conversation (and the saved, possibly hand-edited map) into branches, and the turn is saved to your account. Each branch has a plain-English people search. The model never names people itself.
2. `POST /api/people`: for each branch, [Exa](https://exa.ai) people search returns real public profiles (name, role, work history, education, profile URL, profile text). The model then reads those profiles and writes the summary, why reach out, what's in common, and talking points, using only facts on the profile. Company pages and poor fits are dropped.

Branches fill in one at a time as their searches finish. A map of four branches costs roughly 4 Exa searches (about $0.01 each) plus one OpenAI call per branch.

To change the model, edit `OPENAI_MODEL` in `.env`. The planner prompt lives in `server.js`; the profile prompt lives in `people.js`.

## Limits worth knowing

- Results are public profiles Exa has indexed. Coverage is strong for working professionals and thinner for students and very new grads.
- Profiles can be out of date. Check the linked profile before reaching out.
- Most links go to LinkedIn, but some go to personal sites or other profile pages; the button says which.
- Voice practice uses ElevenLabs minutes on the account that owns the agent (about $0.08 a minute), and the agent allows 3 calls at once and 50 a day. Only ElevenLabs' built-in voices are used: a Voice Library voice has to be added to the account first, or ElevenLabs silently falls back to its default voice.
- Practice POSTs share the per-user AI limit with tips: 20 requests per 10 minutes. A long (20-turn) practice chat plus its start and feedback needs 22, so a very fast long chat can hit the limit.

## Limits of Work and projects

- Many profiles link nothing. For those, GitHub and ORCID are searched by name, but a result needs a back-link, or to be the one result with their name and an employer or school from the profile, so people whose accounts don't name their employer or school still show no work. A name match alone is never used.
- Exa's index sometimes attaches a namesake's account to a profile (seen live with an ORCID record). Those suggestions are only kept when they link back or share an employer or school, so some real accounts are left out too, for example when the profile says "Ai2" and the ORCID record says "Allen Institute for Artificial Intelligence".
- GitHub's user API could not be reached from the cloud test container, so GitHub accounts were checked against saved sample answers only. GitHub's user search, ORCID's search, Exa, ORCID, OpenAlex and OpenAI were checked live.
- DEV, Medium, Substack and Stack Overflow could not be reached from the test container either. Their tests use the real response formats (fetched from the live DEV API and feeds; Stack Overflow from its documentation), but not live calls. Speaker pages are read through Exa, whose page titles and subpages for Sessionize, Speaker Deck and Notist were not checked live, so some talks may show a title made from the page address.
- Substack feeds often don't name the author, so a Substack is only used when the person linked it themselves.
