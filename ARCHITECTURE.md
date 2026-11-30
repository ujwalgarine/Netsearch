# Netsearch architecture

Read this first before changing the app. It covers the file map, routes, database, auth flow and tests.

## Stack

- **Server:** Node 18+ and Express. It also uses `openai`, `dotenv`, `helmet`, `cookie-parser`, `express-rate-limit` and `@supabase/supabase-js`.
- **Accounts and database:** [Supabase](https://supabase.com). Supabase Auth handles users, password hashing and sessions, and Postgres holds the data. Only the server talks to Supabase. It uses the project's publishable (anon) key, never the secret (service_role) key.
- **Frontend:** plain HTML, CSS and JS, with D3 v7 from cdnjs. There is no framework and no build step. Classic `<script>` tags share one global scope, so `shell.js` can call functions defined in `app.js`.

## File map

```
server.js              Express app: security headers, page routes, all /api routes, the planner (planTurn), people search
lib/auth.js            Supabase auth: session cookies, refresh, page/API guards, signup/login/logout/me, rate limits, Origin check
lib/store.js           Data access: conversations, messages, map versions, connections (list, filters, status/notes/follow-up), all filtered by user_id
lib/practice.js        Practice sessions: data access, persona / coach / report prompts, demo mode, report schema, validator and verbatim-quote check
lib/insights.js        Insights summary (KPIs, funnel, mix, 12-week activity, follow-ups) and networking tips (summary → hash → tips_cache)
lib/enrich.js          Work and projects: findWork (profile -> their site, GitHub or ORCID -> DEV, Medium, Substack, Stack Overflow or speaker pages; at most two hops), the trust rules, openers and general themes
lib/work.js            /api/people/work (look up a person on your saved map, daily cap) and /api/connections/:id/work (read it back)
lib/profile.js         readProfile: clubs, projects, honors, volunteering, publications, certifications and skills from the person's own profile text (strict JSON schema), cleanProfile, and profileItems for the openers
lib/persona.js         Practice persona: TONES / TONE_RULES / TONE_SPEECH, first names by voice, pronounGender / resolveGender, personaBackground (their real path, name and project names removed)
lib/voice.js           Voice practice: voiceConfig, startCall (signed URL + dynamic variables + voice and speech per gender and tone), fetchTranscript (from ElevenLabs, checked against the session), markImported
lib/sources/           http.js (cache, per-host queue, rate-limit cooldowns), links.js (contact scrubbing, URL, account, name and organization rules), exa.js (contents with subpages, site-limited search), github.js, orcid.js, openalex.js, devto.js, feeds.js (RSS/Atom for Medium and Substack), stackoverflow.js, talks.js (Sessionize, Speaker Deck, Notist), aliases.js (organization aliases and parent universities: sameOrg, namesFor), more.js (findMoreWork: Hugging Face, Kaggle, Devpost, OpenAlex by name, Google Patents, bylined posts)
data/optout.json       Profile or account URLs every lookup skips (people who asked to be left out)
people.js              Exa people search + the model writing each person's summary and talking points
mock.js                Demo plan/people when there's no OpenAI key
supabase/schema.sql    Tables, indexes, row level security, delete_my_account(). Run it in the Supabase SQL editor.
tests/helpers.js       Test server on a random port, cookie-keeping client, direct-to-database client
tests/api.test.js      Auth, conversations, maps
tests/insights.test.js Connections, insights summary, tips cache
tests/practice.test.js Practice: sessions, streaming, turn limit, idempotent end, report schema, ownership
tests/work.test.js     Work and projects: link/name rules, the lookup against sample API answers, routes, the partner's themes, Supabase checks
tests/profile.test.js  Profile details: what the model is sent, contact details dropped, openers from clubs and honors
tests/aliases.test.js  Organization aliases and the checks that use them
tests/more.test.js     More sources: each one kept only when tied to the person, and no paid search without a hint
tests/persona.test.js  Tone, voice and first name matching, the persona's background, the speech settings per tone

public/tokens.css      "Sky & Signal" design tokens + shared primitives (see design inspiration/design.md)
public/field.js        Dot-matrix wave canvas used on every page
public/landing.*       Landing page at /
public/landing-hero.js Hero intro (GSAP), log canvas + moss mask, custom cursor
public/login.html      /login        ┐ share public/auth.css and public/auth.js
public/signup.html     /signup       ┘
public/app.html        The app at /app/*: sidebar shell + all views
public/shell.css       Sidebar / bottom tab bar, Past chats, Account, dialogs
public/shell.js        Client router, sidebar, Past chats, Account, sign out
public/connections.js  Connections page + the shared tracker (status pipeline, follow-up date, autosaved notes) used on the map too
public/insights.js     Insights page: KPI tiles, D3 charts (with tooltips and table views), practice score trend, follow-ups, tips
public/practice.js     Practice: history, setup, the SSE-streamed chat, hints, the feedback report (practice.css: its styles)
public/voice.js        Voice practice: the call view (#pr-vchat) with the orb, captions, timer, Cut in; the ElevenLabs WebSocket; hangUp imports the transcript (voice.css; voice-worklet.js captures the mic as 16 kHz PCM)
public/profile.js      "From their profile" block in the Work tab (profile.css)
public/insights.css    Styles for Connections and Insights
public/styles.css      Chat + map + detail panel styles
public/app.js          Chat, D3 map, editing, saving the open chat (startNewMap / openConversation / save)
```

## Pages

| Path | Signed out | Signed in |
|---|---|---|
| `/` | landing (CTAs → /signup) | landing (CTAs → /app, nav shows "Open app") |
| `/login`, `/signup` | the form | redirect to `next` (or `/app`) |
| `/app`, `/app/*` | redirect to `/login?next=<path>` | `app.html`; `shell.js` picks the view |

App views (client routes in `shell.js`): `/app` (new map), `/app/c/:id` (a saved chat), `/app/chats`, `/app/connections`, `/app/connections/:id` (with its detail sheet open), `/app/practice` (history), `/app/practice/new?connection=<id>` (setup), `/app/practice/:id` (the chat while active, the report once ended), `/app/insights`, `/app/account`.

`next` values are only followed if they are same-site relative paths (`safeNext` in `lib/auth.js`).

## API

Every write (POST, PUT, PATCH or DELETE) must carry an `Origin` header matching the host (`X-Forwarded-Host` behind a proxy). Otherwise the server returns 403. Every `/api/*` route except `/api/auth/*` returns 401 JSON when signed out. Records owned by someone else return 404.

| Method & path | Body | Returns |
|---|---|---|
| POST `/api/auth/signup` | `{name, email, password, next?}` | 201 `{user, redirect}`; 400 `{error, fields}`; 409 if the email exists; 429 after 10 sign-ups per hour per IP |
| POST `/api/auth/login` | `{email, password, next?}` | `{user, redirect}`; 401 "Email or password is incorrect."; 429 after 5 failures per 15 minutes per IP+email |
| POST `/api/auth/logout` | | `{ok}`; revokes the Supabase session and clears the cookies |
| GET `/api/auth/me` | | `{user: {id, email, name}}` or 401 |
| GET `/api/auth/session` | | `{signedIn}`, always 200 (the landing page uses it) |
| DELETE `/api/account` | `{password}` | `{ok}`; deletes the user and, by cascade, all of their rows |
| GET `/api/status` | | `{mock, people, model}` |
| GET `/api/conversations` | | `{conversations: [{id, title, updated_at, connection_count}]}`, newest first |
| GET `/api/conversations/:id` | | `{id, title, messages, map, version, statuses}`; `statuses` is person id → connection status |
| PATCH `/api/conversations/:id` | `{title}` | `{id, title, updated_at}` |
| DELETE `/api/conversations/:id` | | `{ok}` |
| POST `/api/network` | `{conversationId?, message}` | `{conversationId, reply, goal, profile, branches}`. Plans the turn, then saves the user message, the reply and a new map version, and syncs connections. Creates the conversation (titled with the goal) when no id is given. |
| PUT `/api/conversations/:id/map` | `{map}` | `{ok, version}`. Saves edits and finished people searches into the latest map version, and syncs connections. |
| PATCH `/api/conversations/:id/connections` | `{personKey, status?, notes?, follow_up_on?}` | The full connection row + `personKey`. Used by the map's person panel (people are matched by their id on the map). |
| GET `/api/connections` | query: `status` (`tracked` default = all but suggested, `all`, or one status), `branch`, `conversation`, `q` (name/title/organization), `facets=1` | `{connections: [row + conversation_title], facets?: {branches, conversations, suggested}}` |
| PATCH `/api/connections/:id` | `{status?, notes?, follow_up_on?}` | The full row. A real status change stamps `status_updated_at` and logs `connection_status_changed`; notes/date alone log nothing. 400 on bad values, 404 if not yours. |
| GET `/api/insights/summary` | query: `today=YYYY-MM-DD` (the browser's date, for follow-ups) | `{today, kpis, funnel, mix, activity: {weeks}, followups}` (see Insights below) |
| POST `/api/insights/tips` | | `{tips, source: 'llm' \| 'demo' \| 'starter', cached, generated_at?}`. Rate limited to 20 per 10 minutes per user. |
| POST `/api/people` | `{goal, profile, branch, exclude, count}` | `{people}`. Exa search + write-ups (not saved; the browser saves the map afterwards). |
| GET `/api/practice` | | `{sessions: [{id, status, score, created_at, ended_at, connection_id, connection: {name, title, organization}, goal, mood, length, max_turns, persona, demo}]}`, newest first |
| GET `/api/practice/:id` | | The same fields plus `goal_key, talking_points, turns_used, messages, report` |
| POST `/api/practice` | `{connection_id, goal, mood, length, tone?, mode?, voice_gender?}` | 201 `{id, opening, persona, max_turns, demo}`. `tone`: `casual \| professional` (default) `\| formal`. `mode`: `text` (default) `\| voice` (400 when voice isn't configured). `voice_gender`: `auto` (default: their pronouns, else stable per connection) `\| female \| male`. `goal` is `learn_role`, `break_in`, `referral` or any other text (a custom goal, ≤ 300 chars). `mood`: `friendly \| busy \| skeptical`. `length`: `short` (8 user turns) `\| standard` (14) `\| long` (20). Saves the opening line, logs `practice_started`. 404 if the connection isn't yours. |
| POST `/api/practice/:id/message` | `{content}` (≤ 1,000 chars) | `text/event-stream`: `start {turn, max_turns}`, `delta {text}`…, `done {turn, max_turns, turns_left, limit_reached, demo}` or `error {error}`. Both messages are saved once the reply is complete. 409 when the session has ended or the turn limit is reached; 400 on an empty or too-long message. |
| POST `/api/practice/:id/hint` | | `{hint, demo}`: one suggested next question from a separate coach call. Not saved. 409 once ended. |
| POST `/api/practice/:id/voice` | | `{signed_url, dynamic_variables: {practice_session_id, opening_line, persona_instructions}, max_duration_seconds, voice_id, speech: {speed, stability}}`: what the browser needs to open one ElevenLabs call. Shares the LLM limiter. 503 when voice is off, 409 once ended. |
| POST `/api/practice/:id/voice/finish` | `{conversation_id}` | `{imported}` or `{imported: 0, already: true}`. Fetches the call from ElevenLabs, checks it is this agent's and was started for this session, and saves its turns as practice messages (the agent's scripted first line is skipped). Safe to call twice. |
| POST `/api/practice/:id/end` | | `{id, status, score, report, demo}`. Generates and stores the report, logs `practice_completed`. Idempotent: later calls return the stored report. With no user messages the session is closed as `abandoned` with `report: null`. |

### How one chat turn flows

1. The browser flushes any pending map edit (`PUT .../map`).
2. It calls `POST /api/network`. The server reads the history and the latest map from the database, runs the unchanged planner (`planTurn`: the same prompt and JSON schema, or `mockPlan` without a key), and then merges the plan into the map the same way the browser does (`mergePlan`). Kept branches keep their people, and new or refreshed branches start empty. It saves all of this as map version N+1.
3. The browser applies the plan, changes the URL to `/app/c/:id`, and calls `POST /api/people` for each new branch.
4. As people arrive, and on every manual edit (move, merge, delete, collapse, undo), `save()` writes the whole map to `PUT .../map`, debounced to 800 ms. That updates the latest version in place.

The map JSON keeps the shape `{ goal, profile, branches: [{ id, label, why, query, people, status, error, token, collapsed? }] }`, and person objects are the ones `people.js` returns. The person `id` (their profile URL) is the connection's `person_key`.

## Practice

`lib/practice.js` holds everything server-side; the routes in `server.js` are thin.

- **Session:** `practice_sessions.scenario_json` stores the setup (`goal`, `goal_label`, `mood`, `length`, `max_turns`), the `persona` (`first_name`, `label`, `title`, `organization`, `branch_label`, `why`), a `connection` snapshot `{name, title, organization}` for the user's own screens, the connection's `talking_points`, the map's goal and user profile (`map_goal`, `user_profile`), and `mock`. `status` is `active`, `completed` or `abandoned`. `score` and `feedback_json` are set on end.
- **Persona:** the server picks the first name from a fixed list, skipping any part of the real person's name, and replaces the real name inside `why`. The real name is never sent to the model. The system prompt (`personaPrompt`) carries the brief's rules: never claim to be a real named person or invent private facts, stay in character with 1-4 sentence replies, react to question quality and to an early ask according to the mood, step out briefly if the user breaks the role-play, and frame hiring advice as personal experience. Each mood adds its own behavior: friendly, busy (about 15 minutes, short answers) or skeptical (the user has to earn it).
- **Tone and background (`lib/persona.js`):** the setup's `tone` adds a `Tone:` section with rules far enough apart to be obvious. `buildScenario` picks the first name from a female or male list to match `persona.gender` (the setup's `voice_gender`, else pronouns listed in their name or headline, else a stable hash of the connection id: never a guess from the name), and adds `persona.background` from the person on the map (roles with years, schools, and the Work lookup's `profile`: clubs, project descriptions without names, honors, volunteering), with the real name scrubbed. `personaPrompt` tells the partner to speak from it as their own path.
- **Voice (`lib/voice.js`, `public/voice.js`):** an ElevenLabs agent ("NetPrep Coffee Chat", auth required, so only signed URLs from this server start calls) whose prompt is `{{persona_instructions}}` plus speaking rules (one thing per turn, then wait; keep the session's tone) and whose first message is `{{opening_line}}`. The browser talks to it over a WebSocket: 16 kHz PCM both ways, `conversation_initiation_client_data` with the dynamic variables and overrides (`max_duration_seconds` from the length, `tts.voice_id`, `tts.speed`, `tts.stability`), `interruption` stops playback, **Cut in** drops the rest of a reply locally. The transcript is never taken from the browser: `voice/finish` reads it from ElevenLabs. `scenario_json.mode` is `voice`, `scenario_json.voice_calls` lists imported call ids. No new tables. The agent must allow those overrides in its security settings, and voices must be ElevenLabs built-in ones (`VOICES`): others fall back to the default voice with only a warning in the call log.
- **Streaming:** `replyStream` yields chunks from `chat.completions.create({stream: true})`, and the route forwards each as an SSE `delta`. The browser reads the stream with `fetch` + `TextDecoderStream`, so the POST body and the Origin check work as for every other write.
- **Turns:** user messages are counted. The route refuses a message once the count reaches `max_turns`. The `done` event says `limit_reached` and the browser then calls `/end`.
- **Report:** `generateReport` asks for `REPORT_SCHEMA` (strict `json_schema`): `overall_score` 1-10, `summary`, `rubric` {opening, curiosity, listening, specificity, ask, close} each `{score 1-5, evidence, note}`, 3 `strengths`, 3 `improvements`, `rewrite` `{original, stronger, why}` or null, and `follow_up_message`. `cleanReport` clamps the scores and keeps 3 items per list. It sets any `evidence` (and the whole `rewrite`) to null unless the quote appears verbatim in one of the user's own messages. `validateReport` checks a report against the schema plus those ranges and counts.
- **Concurrency:** `/end` updates only a row still `active`, so one caller wins. A racing second call serves the stored report, and `practice_completed` is logged once.
- **Demo mode** (no OpenAI key): the opening line is a template, replies rotate through `MOCK_LINES` (6 lines, streamed word by word), hints come from the talking points then a fixed list, and `mockReport` builds a deterministic report whose quotes are first sentences of the user's own messages. API responses carry `demo: true` and the UI shows a Demo badge.
- **Rate limit:** create, message, hint and end share the per-user LLM limiter with tips (20 per 10 minutes). The 429 message names practice for these routes.
- **Models:** the model calls send no `temperature` or `max_tokens`, like the planner, because newer models reject non-default values. Reply length is set by the prompt.

## Insights

Everything is computed on the server from the user's own rows. No numbers are invented, and a new user gets zeros, `reply_rate: null` and empty lists.

- **Practice score trend** (browser only): `public/insights.js` reads `GET /api/practice` alongside the summary and plots each completed session's `score`, oldest first, as a D3 line with the usual tooltip and Table toggle. With fewer than 2 completed sessions it shows an empty state.
- `kpis`: `maps_created` (count of `map_created` events), `connections_saved` (status ≠ suggested), `reached_out` (contacted or later), `replied` (replied or later), `reply_rate` (replied ÷ reached out, `null` when nothing has been contacted), `met`, and `practice_completed` (practice_sessions with status `completed`).
- `funnel`: one entry per stage (saved → contacted → replied → meeting_set → met). `reached` counts connections at that stage or later, `current` counts those there now, and `conversion` is reached ÷ the previous stage's reached.
- `mix`: tracked connections by branch (top 8 plus "Other") and by organization (top 8).
- `activity.weeks`: 12 Monday-start UTC weeks counting `map_created`, `connection_status_changed` and `practice_completed` events.
- `followups`: a `follow_up_on` of today or earlier (`reason: 'follow_up'`), or 7 or more days in `contacted` with no further change (`reason: 'stale'`), sorted by most overdue.

**How tips are made (`lib/insights.js`):**
1. `tipsSummary` builds a compact JSON summary: counts by status, branch and organization, stale contacts, branches with no saved connections, the top organization's share, practice score averages, the goals of the 3 latest maps, and a sample of saved connections (with the ids that actions may point to).
2. With fewer than 3 saved connections, it returns 3 fixed starter tips (`source: 'starter'`) and makes no model call.
3. Otherwise it computes `sha256({summary, mode})`. When that matches `tips_cache.input_hash`, it returns the cached tips (`cached: true`).
4. Otherwise the model writes them with a strict JSON schema (or `demoTips` builds deterministic ones when there's no OpenAI key, `source: 'demo'`). `cleanTips` drops action ids that aren't the user's, and the result is cached.

**Charts** are drawn with D3 in `public/insights.js`:
- Funnel and mix are ranked bars, each label on its own line above its bar.
- Activity is three small-multiple column charts, one per series.
- Signal blue marks the primary series only (the funnel and outreach). Secondary series use the dim signal color, and "Other" is gray.
- Every chart has a hover/focus tooltip and a Table toggle.

## Database (`supabase/schema.sql`)

All ids are `uuid` or `bigint identity`, and timestamps are `timestamptz` (ISO strings over the API). Every table has a `user_id` that references `auth.users(id) ON DELETE CASCADE`. Child tables also cascade from their parent.

| Table | Columns |
|---|---|
| `auth.users` (Supabase) | id, email, encrypted_password (bcrypt), raw_user_meta_data.name, … |
| `auth.sessions` (Supabase) | the sessions behind the refresh tokens |
| `conversations` | id, user_id, title, created_at, updated_at |
| `messages` | id, user_id, conversation_id, role (user/assistant), content, created_at |
| `maps` | id, user_id, conversation_id, version, goal, data_json, created_at; unique (conversation_id, version) |
| `connections` | id, user_id, conversation_id, person_key, name, profile_url, branch_label, title, organization, why, talking_points_json, search_query, status, notes, follow_up_on, status_updated_at, created_at; unique (conversation_id, person_key) |
| `practice_sessions` | id, user_id, connection_id (nullable, set null), scenario_json, status, score, feedback_json, created_at, ended_at |
| `practice_messages` | id, user_id, practice_session_id, role, content, created_at |
| `tips_cache` | user_id (pk), input_hash, tips_json, created_at |
| `events` | id, user_id, type, ref_id, created_at: an append-only analytics log |

- **Connection status** is one of `suggested | saved | contacted | replied | meeting_set | met`. Saving a map upserts one connection per person on it and refreshes their details but never the status or notes. People taken off the map are deleted only while they're still `suggested`.
- **Events logged:** `signup`, `map_created` (the first map version of a conversation), `connection_status_changed` (only when the status actually changes), `practice_started` (a session is created) and `practice_completed` (a report is stored, once per session).
- **Row level security:** every table allows select, insert, update and delete only where `user_id = auth.uid()`. Inserts and updates on child tables also require the parent to be yours. `events` has no update policy.
- **`delete_my_account()`:** a `security definer` function that deletes `auth.users` where `id = auth.uid()`. It can be executed by `authenticated` only.

**Differences from the original SQLite spec:** `users` and `sessions` are Supabase's own `auth.users` and `auth.sessions`, and the name is stored in user metadata. The `messages`, `maps` and `practice_messages` tables carry a `user_id` so every query and policy can filter on it. `connections` adds `person_key`, `name` and `profile_url` so the people on a map can be matched to their rows.

## Auth flow

- **Sign up:** `POST /api/auth/signup` → `supabase.auth.signUp`. Supabase stores the bcrypt hash and the name goes in user metadata. The server gets a session back, which requires "Confirm email" to be off, and sets the cookies. It logs a `signup` event.
- **Log in:** `signInWithPassword`. Any existing session is revoked first, so a new login always rotates the session. The error is always the generic one.
- **Cookies:** `np_session` (the access JWT), `np_refresh` (the refresh token) and `np_exp` (the fixed 30-day end of the session). All three are `HttpOnly; SameSite=Lax; Path=/`, plus `Secure` when `NODE_ENV=production`.
- **Each request:** `auth.attach` verifies the access token with Supabase (cached for 30 s). If the token has expired, it uses the refresh token and rewrites the cookies. Once the 30 days are up, the session ends. `req.auth = { user, token, db }`, where `db` is a Supabase client acting as the user, so RLS applies on top of the explicit `user_id` filters.
- **Log out:** revokes the session at Supabase (`/auth/v1/logout?scope=local`) and clears the cookies.
- **Delete account:** checks the password with a fresh sign-in, then calls `delete_my_account()`, which cascades to all of the user's rows.
- **Security headers:** `helmet`. The CSP allows scripts only from self and cdnjs, and styles from self, Google Fonts and unpkg (the Phosphor icons). `'unsafe-inline'` is allowed for styles only, because the landing page uses `style="--i: 0"` attributes. Images may come from any `https:` host (profile photos). `connect-src` adds `wss://api.elevenlabs.io` (and the US host) for voice practice.

## Running and testing

```bash
npm install
npm start        # http://localhost:3000
npm test         # API tests
```

Supabase setup (once):
1. Run `supabase/schema.sql` in the SQL editor.
2. Turn off **Authentication → Sign In / Providers → Email → Confirm email**.
3. Put `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.env`.

What the tests do:
- They start `server.js` on a random port in demo mode (`OPENAI_API_KEY` and `EXA_API_KEY` are blanked for the child process) against the Supabase project in `.env`.
- They create throwaway users named `netsearch-test-<run>-<who>@example.com` and delete them through `DELETE /api/account` at the end.
- They skip themselves when Supabase isn't configured.
- Supabase has its own auth rate limits, so running the suite many times in a row can hit a 429 from Supabase.
- The check that the stored hash starts with `$2` is marked `todo`, because the public key can't read `auth.users`. Check it in the Supabase dashboard instead.

## Work and projects

`POST /api/people/work { conversationId, personKey }` reads the person from the latest saved map (never from the request body), so only people on the user's own maps are looked up, and returns `{ work }`. The browser stores it on the person (`person.work`) and saves the map as usual, so it is deleted with the map, the chat or the account, and needs no table of its own. `person.work` holds `fetched_at`, `items` (kind, title, url, date, detail, source, via, account), `accounts`, `talking_points`, `themes` (general terms, for the practice partner), `blocked` ("Not them" URLs, read by the server on the next lookup), `skipped` and `notes`. `GET /api/connections/:id/work` reads it back for the Connections page. Lookups are capped per user per day (`WORK_LOOKUPS_PER_DAY`, default 60; refused requests do not count). Practice's `mapContext` also reads the connection's person from the map, so `buildScenario` gives the partner up to three `work.themes` (links, domains and the real name removed), and `personaPrompt` adds an instruction never to name a repository, paper, product, project or website. People without looked-up work get the prompt as before.

`person.work.profile` (`lib/profile.js`) holds what they listed on their own profile (education with activities, activities, projects, honors, volunteering, publications, certifications, skills), read from the same Exa profile text with one strict-schema model call, or `null`. `profileItems` turns it into extra items for `writePrep` only (kinds `project`, `paper`, `club`, `honor`, `volunteer`, never stored as work items), so openers and themes exist even when nothing is linked. Organization checks (`orgsOverlap`, `companyVerdict`, `orgsIn`) also accept aliases and parent universities from `lib/sources/aliases.js`. `lib/sources/more.js` adds `model`, `dataset`, `space` (Hugging Face), `kaggle`, `hackathon` (Devpost), `paper` (OpenAlex by name), `patent` and `post` (employer blog) items under the same rules; its searches by name run only when the profile text has a matching hint (`HINTS`), which keeps a typical lookup inside the existing call budget.

Item kinds are `repo`, `project`, `paper`, `role`, `site`, `post` (their site's subpages, DEV, Medium, Substack), `answer` (Stack Overflow) and `talk`. Accounts are only read from links tied to the person (`hop` 1: the profile, or what Exa matched to it; `hop` 2: their site, or a GitHub or ORCID account kept at hop 1). When the profile and site link no GitHub or ORCID, those are searched by name (`githubSearchUsers`, GitHub `search/users` with `fullname:`; `orcidSearch`, ORCID `expanded-search`), and speaker pages always are (`exaSearch` on the three speaker sites). The first and last name come from `nameParts`. Search results are candidates with `searched: true`, at most two per source: `verify` keeps one only with a back-link, or with a name and employer or school match when it is the only result that matches that way (`markUnique`; for ORCID, the search's institutions narrow the list first). Searched candidates that fail are never written to `skipped`, and ORCID records that can only count by linking back skip OpenAlex. At most 12 items are kept, newest first, with the newest of each kind always kept (`pick`).

