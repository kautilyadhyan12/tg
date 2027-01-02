# AI Home Gym — how we work here

Kd is the product owner. He is a self-described beginner at software. Every chat
builds this product for him, and this file is the whole rulebook. It was rewritten
on 2026-09-07 when Kd ruled the old process too slow; the old playbook is kept at
`archive/records/CLAUDE-playbook-2026-09-07.md` for reference, not for reading.

## 1. Read these before working (and nothing else is required)

1. This file.
2. `RULINGS.md` and the files in `rulings/` (one for each job since 2026-10-13;
   `rulings/README.md`) — Kd's decisions, one line each. They override any chat's
   judgement; where two differ, the newer one stands.
3. `ROADMAP.md` — the ordered work list. Your task is the next unticked item unless Kd says otherwise.
4. `handoff/` — the newest files, one for each job, to see where the last terminals
   stopped (`handoff/README.md`). `HANDOFF.md` holds the entries before 2026-10-13.
5. `FOLDER.md` at the root of the folder you are in — it says which folder this is (a web
   folder, a feature folder or an exercise folder), which list of jobs it builds, and its
   own database, Redis number and ports (§8). It is not in git; each folder has its own.
6. The spec section your task touches, in `docs/spec/` (nine files; §-references in
   RULINGS point there). The spec says what to build; RULINGS wins where they differ.

Everything in `archive/` is history. Do not read it unless a RULINGS line points you
at a specific `[archive :line]` for detail. Never quote it as a rule.

## 2. How a job is built

A job is one ROADMAP line, one terminal, one branch and one pull request. Kd says
"build the next thing" in a folder; the terminal takes the first unticked job of that
folder's list (`FOLDER.md`, §8) whose needs are met, and says so if none is.

**Three sizes of job** (Kd, RULINGS 2026-09-22). The plan says which, in its last
line, next to the model and effort. When in doubt, the bigger size.

| Size | What it is | What it gets |
|---|---|---|
| **Risky** | touches sign-in, money, other people's data, uploads, or anything that parses an outside reply or sends data out | everything below: the worst-thing test, the review and its re-check, a deliberate break of its ONE core rule (§4), and, once per feature, the two extra passes (§6) |
| **Ordinary** | a server job with none of that | its tests, one review, and a re-check only if the review found a Critical or High |
| **Screen or wording** | a screen, wording or display job that shows no personal data | its tests and Kd's click-through; no review |

1. **Plan, ten lines or fewer, in plain English, to Kd.** What the user will see, what
   changes on the server, what you will test, anything that costs money or needs a
   new dependency. No file lists, no line numbers, no rule codes, no jargon.
   Its last line names the job's size and recommends the model and effort, with a
   one-line reason (RULINGS 2026-09-17): **Opus high** for a small screen, wording
   or display job; **Opus xhigh** for sign-in, money, other people's data, uploads,
   anything that parses an outside reply or sends data out, or a rule that picks,
   ranks or thresholds; **Fable max** for a planning or redesign terminal that writes
   no code. If Kd's current setting differs, say so before building.
   Its plan also names, in ONE line, **the worst thing this job could do to a real
   person** — a stranger invited into a gym, a wrong allergen shown, somebody else's
   details on a screen — and that line is the FIRST test written (Kd, RULINGS
   2026-09-20, after 3a-ii shipped a review-passed job that would have invited a
   member's nominee instead of the member). Where a job decides something about a
   person from a list of words, the test cases come from OUTSIDE the code — real
   exports, real labels, real wording — and INCLUDE words the list does not have.
   A job that touches nobody says so in that line and moves on.
   **An exercise job, in either exercise folder** (Kd, 2026-12-27, `rulings/2026-12-27-exercise-list.md`): before its
   plan the terminal takes the newest `master` and reads the rulings and handoffs merged since its folder's last job.
   Beside the ten lines the plan shows Kd the list of spec Part 2 §12.4, "What every finished camera exercise has", as a
   small table, each part marked done, planned or left to the page job. **It is a camera job or a page job, never both**
   (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`; §4 "Exercises"), and its plan and its last message each say how many
   exercises wait for their page, by name (`apps/mobile/test/waitingForPage.ts`). **Before it plans it watches what members
   will see** (Kd, 2026-12-28, `rulings/2026-12-28-54o-i.md`): the whole clip and the picture in each exercise's own
   `final` folder (`D:\vidoe referene\<exercise>\final`), held against its research file and his real videos: the right
   exercise, good form, where the phone stands. The plan says of each "right" or what is wrong, with the real video a new
   one should be made from; Kd decides. A clip is good enough when it gives the idea of where the phone stands and how the
   exercise is done; a smaller fault is one line, never a request for a new clip. The counting is still made from the real videos alone, never from that clip, and no
   terminal changes a clip, or bends a rule or a page's words to fit one.
2. **Kd says go.** No code before that. If he answers a different question than the one
   asked, ask again in one line; never treat a musing as a ruling and never treat your
   own suggestion as his decision.
3. **Build the whole job**, server and screen together when it is small enough, with
   its tests written alongside. One job per terminal. If a job is too big for one
   terminal, split it into user-visible halves and say so in the plan.
4. **Prove it yourself.** Run typecheck, lint and the scoped tests and paste the real
   output. Never describe output you did not see; never summarise it instead of pasting it.
5. **Click-through for Kd**: five to ten numbered steps with what he should see at each,
   against this folder's local servers (`FOLDER.md` has the ports). A job whose screen
   cannot be reached yet says so instead.
6. **Review, by file, never by paste** (Kd, RULINGS 2026-09-22; kept because a fresh
   terminal finds what the builder cannot). A screen-or-wording job skips this step.
   The reviewer is always a fresh terminal that KD opens, never an agent started inside
   the building terminal: three such inside reviews once missed a fault that his own
   fresh terminals found.
   - The building terminal writes `reviews/<job>-1-review.md`: the round-one prompt
     from §6 with the branch or commits filled in, and on its first line where the
     findings go. Then it tells Kd the one line to type, and waits.
   - Kd opens a new terminal in the same folder and types
     `Review reviews/<job>-1-review.md`. That terminal reads the file, does what it
     says, writes `reviews/<job>-2-findings.md`, and changes nothing else.
   - Kd types `Fix the findings` in the building terminal. It reads the findings file,
     fixes every one, commits, and writes `reviews/<job>-3-recheck.md` (the re-check
     prompt from §6 with the fix commits filled in). For an ORDINARY job whose findings
     hold no Critical or High, it fixes the Lows and skips the re-check.
   - Kd types `Re-check reviews/<job>-3-recheck.md` in THAT SAME reviewer terminal,
     never a fresh one. It reads only the fixes and writes `reviews/<job>-4-verdict.md`.
     Kd types `Read the verdict` in the building terminal.
   - The round ends when no Critical/High is open: Lows found by a re-check are fixed
     and merged with no further re-check and without asking (RULINGS 2026-09-16). A
     High found in a fix is fixed and confirmed in that same reviewer terminal. Two
     rounds of Criticals in the same code means stop and ask Kd for a redesign. Risky
     code is reviewed by RUNNING it, not only by reading it: the real SDK, the real
     Redis, a fixed address with several users.
   - A terminal whose whole message is `Review <file>` or `Re-check <file>` is the
     reviewer: it reads that file, does what it says, writes where it says, and touches
     nothing else in the folder. `reviews/` is ignored by git and never committed.
   - An exercise made on the line (§4, "Exercises") is checked by the proof table, and Kd
     tries one of each kind of movement; the fresh-terminal review is once for a whole FAMILY of exercises,
     never for each one (RULINGS 2026-10-12). The engine and the tools are reviewed as any
     job.
7. **Commit and open a pull request to `master`**; CI must be green; delete the branch
   after the merge. Small commits, explicit file lists (`git add <files>`, never
   `git add -A`). `master` takes pull requests only: GitHub refuses a direct push,
   records included, and refuses a merge until the six checks pass (a skipped check
   counts as passed). **When another folder merges first** (the rulings of 2026-10-13,
   `rulings/`): GitHub also refuses a merge until the branch holds the newest `master`,
   and that stays so. The terminal takes `master` in, lets the checks run and merges
   when they are green; overtaken again, it does the same again, by itself. Kd's one
   "merge" covers every round: he is not asked again, and is told only when it is merged.
   Each job's records being files of its own (step 8), taking `master` in needs no
   hand-fix unless two jobs changed the same code or each added a migration (§8). After
   its merge the terminal reads `master`'s own run of that merge, and a red one is that
   terminal's next work, before anything else. A terminal whose checks fail in something
   its job did not touch reads `master`'s newest run first, and tells Kd if that is red.
   **Merge when green** (Kd, RULINGS 2026-09-22): if Kd's start
   text for the job says "merge when green", the building terminal merges its own pull
   request once the checks are green and the review round is closed (or none was due),
   deletes the branch, and says so. Without those words it ends with "say **merge** and
   I merge it" and waits. If the tool refuses the merge because it cannot see those
   words, say so in one line and ask Kd to type `merge`.
8. **Record**, in files of the job's OWN, so that two jobs' records cannot clash (the
   ruling of 2026-10-13, `rulings/`): one line for anything Kd decided, in the job's file
   in `rulings/` (`rulings/README.md`); ten lines in its file in `handoff/`
   (`handoff/README.md`), which also takes the lines that only say what happened (round
   one, the re-check, the merge) and the job's long ROADMAP line. In `ROADMAP.md` the
   job's line becomes ONE line — its number, its name, `[x]`, the merge date and the pull
   request (a NEW ROADMAP line is three lines at most). Nothing new is added to
   `RULINGS.md`, `HANDOFF.md` or `archive/records/ROADMAP-stories.md`. That is all.
   No cards, no essays, no review-round history anywhere, including code comments.
   Records ride on the job's own pull request, never a pull request of their own: a
   push that changes only `.md` files runs just the secrets scan, and every code push
   runs every check, but for the movement's own tests and proof, which a pull request
   that changed only the website, the server, the phone app (but the coach's clips) or
   the shared package's files that the movement does not use leaves out (Kd, 2026-12-11
   and 2026-12-12, `rulings/2026-12-11-proof-when-read.md`,
   `rulings/2026-12-12-movement-own-door.md`) — the `what changed` job in
   `.github/workflows/ci.yml` decides, not the terminal.

## 3. Writing for Kd

- Plain English a beginner can read aloud. Say what a user sees, not what the code does.
- Lead with the answer. Short sentences. Tables over paragraphs. Numbers only when they
  change what he does next, and never a number you did not measure with a command.
- One decision at a time, and only decisions that are genuinely his (what a feature
  does, money, legal, order of work). Engineering choices are yours: state them in one
  line and move on. So are a screen's words and layout: judge them yourself against §4's
  screen rule and standard gym software; never ask Kd to approve words or pictures
  (RULINGS 2026-09-26).
- A hazard is raised together with its solutions and a recommendation, never alone.
- His words: "terminal", not "chat"; "job", not "card". When a step needs a word of the
  trade ("merge", "pull request", "branch"), say what it means in the same sentence.
  "Feature folder" and "exercise folder", never "Phone 1" or "Camera 1"; "the selfie
  camera", never "the front camera" (RULINGS 2026-10-12).
- Never remove, hide or shrink a feature on your own judgement. "Switched off" is not
  "deleted". A missing backend is a reason to build it, never to trim the screen.

## 4. Engineering rules that are not negotiable

**TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
the rest of the shared config. No `any`, no `@ts-ignore`, no non-null `!` in `apps/api`,
`packages/engine` or `packages/movement`, no `as` outside adapter files. The web app is
JavaScript and stays so; new web code follows its existing patterns. The phone app
(`apps/mobile`) is TypeScript, held to the same rules as `apps/api`.

**Parse, don't trust.** Every external input (HTTP body, query, params, webhooks, env,
queue jobs, AI and vision responses, files) crosses the boundary through a Zod schema
in `packages/shared`. Env is parsed once at boot. Request and response shapes live once,
in `packages/shared`.

**Security.**
- The server computes everything that grants value: prices, plans, quotas, roles, trials.
- Tenancy on every query: a tenant-owned row is always fetched with its owner in the
  `WHERE`. Every new route ships with a test proving a stranger gets 403 or 404.
- Route order: authenticate → role/privilege → entitlement → quota → rate limit → handler.
- Webhooks: verify the signature on the raw body, dedupe by provider event id, ack, then
  a worker fetches the authoritative object. Idempotency keys on sync and every
  payment-adjacent POST; every queue handler safe to run twice.
- Secrets never in code, logs, error responses or client bundles. Gitleaks in CI.
- Auth: in the browser, httpOnly cookies only; on the phone, the phone's own key store,
  never plain storage (RULINGS 2026-10-12); hashes never reversible; one-time codes and
  tokens stored as hashes with expiry and single use; per-IP and per-identifier rate limits on every
  entry point; responses never reveal whether an account exists.
- Never log passwords, tokens, cookies, raw payloads or keypoints with identity.
- SQL only through Drizzle or parameterised `sql` values; no string-built SQL.
- Uploads: magic-byte type check, size cap, server-generated keys, signed URLs.

**Database.** UUID keys, `timestamptz` in UTC, day math only with the user's or gym's
time zone. Status columns are text with a CHECK. Migrations generated by Drizzle,
reviewed as SQL, forward-only, one per pull request, applied in CI. Repos are the only
files that touch the database.

**Engine (`packages/engine`, and `packages/movement`, the movement engine made fresh beside
it).** Pure: no clock, no randomness, no platform globals, no network — the CI grep
enforces it. Same frames in, same events out. Garbage in means no decision, never a wrong
one. Exercises are data; engine code never names an exercise.

**Money.** Integer minor units everywhere. One pure transition function for subscription
state with exhaustive tests. Provider SDK types never leak past the adapter. Sweeps and
trials use an injectable clock.

**Health and safety (from RULINGS 2026-09-07).** No calorie deficit under 18, in
pregnancy, or for a flagged heart, blood-pressure or diabetes answer. Safe mode hides
workout and run plans until a professional's clearance is confirmed. Every suggestion
that involves food shows its allergens. Disclaimer text is never softened or removed.

**Screens a new gym understands (Kd, RULINGS 2026-09-26).** Write every screen for someone
who opened a gym last week and has never seen this app.
- Plain words that gym software and a front desk already use, never the app's inner workings
  ("Removed from app · 26 Sep", not "Invitation stopped"; never "record", "entry", "withdrawn").
- Nothing hidden. A button says what it does and to whom. Before anything emails, removes or
  changes people, a box names who will change and who won't, with the reason in one line
  each (a few names, then "and N more", See all).
- One name for one thing, the same on every screen; the spec keeps the word list.
- Standard and professional (Kd, RULINGS 2026-10-11). Every line a job adds is read aloud
  before it is built, as somebody who has never opened the app: a short whole sentence, the
  word gym software already uses for the thing ("Renew", "Expired", "Payment due"), who it
  is about and what to do next. Never a sentence that needs another page to be understood
  ("than the membership they had here"), never the terminal's shorthand, never slang.
- Standard patterns first: tick boxes and one action bar to act on many people, as Gmail and
  HubSpot do; nothing happens to anyone who was not ticked.
- The words and layout are the terminal's own judgement, never Kd's to approve (he is a
  beginner and asked for it to be ours): check them against this rule and against what
  standard gym software shows before building, and fix whatever his click-through finds.

**No maze between pages (Kd, RULINGS 2026-10-07 and 2026-10-08).** A page that reads clearly
alone is not enough: the console took seven jobs to put right (ROADMAP item 23) because the
fault was between pages. Every job that adds or changes a screen follows all four.
- What one page sets, every other page shows. The Members list, a person's page, Add member
  and the front desk give ONE answer about the same thing, read from one place.
- A missing thing is a button that opens the exact place to set it up, for whoever may, and
  a plain line saying who can for whoever may not; never a sentence like "in Settings,
  under …".
- What a gym uses every week has its own line in the menu; Settings holds what is set once.
  A new thing a gym must set up before it works adds its line to "Start here".
- Before the job is called done the terminal walks it in the real browser as a gym made that
  day, from Overview to the new thing and back, pressing every button it added.

**Pages stay current by themselves (Kd, 2026-10-24, `rulings/2026-10-24-18u-ii-b.md`).** A page
that shows what another person or another screen can change updates itself through live updates
(ROADMAP Stage 4 item 18) once they exist: the server tells the page what to read again, and the
page reads it through the normal checked route; never a check on a timer at scale. Until then it
reads again when staff come back to the window, and checks every 30 seconds only while waiting on
someone, for at most 15 minutes.

**A person finishes the task from the screen alone (Kd, RULINGS 2026-10-11).** The app is
used by people, not by the terminal that built it: staff do not know what the terminal
knows. 21c-i shipped a row and a box that were tested hard and that nobody could find: Kd
imported a file, read "Ended" beside people the file had just renewed, and thought he had
broken it. Every job that adds or changes something a person DOES follows all six.
- Name the task in the person's own words ("I import this month's file and my renewed
  members are active") and do ALL of it in the real browser, from the page where the task
  starts to its end, as somebody who has never seen the app, reading only the screen. Not
  only the page the job touched.
- Wherever they would have to know something the screen does not say (which page is next,
  why a row reads as it does, that a press is still needed), the screen is missing a
  sentence or a button, and the job adds it. Where the next step is on another page, the
  page they are on says so, and its button opens the exact place, already on the right
  thing.
- At every step where the person can leave (Done, Cancel, close, back), leave, and check
  that the page they land on still says what is left to do, with its button. Walking only
  the way the screen points is not the test: 21c-i's last screen said "Still to do", and
  somebody who pressed Done instead read "Ended" on Members with no reason, until Kd asked.
- A box opens under the thing that was pressed, and what happened is said in that same
  place, in one sentence, when it is done.
- Ask only what the app cannot know, once, in the step the person is in. What the app can
  work out is already filled in or ticked.
- The click-through is the proof. Kd's sheet names the task, the file or person to use and
  what he should end up seeing. Every line that has to tell him which page to go to or
  what to press next, because the screen does not, is a fault fixed before he is asked.

**The console's look (Kd, RULINGS 2026-09-26).** Every console page follows spec Part 3
§17: colours by name from `apps/web/src/components/console/console.css`, never written
into a page; its `c-` building blocks; Archivo; both looks. A new console page, or a new
box on a page already restyled, is built in the new look. A restyle (ROADMAP R2–R8) keeps
every button, field, message and permission its page has. Since 2026-11-18 the look is
the third look (§17.11, `docs/design/console-v3`, `rulings/2026-11-18-console-look-3.md`): Inter
in place of Archivo, flat colour with no gradient or glow, the words of its word list, the
setup a feature needs shown first on that feature's own page, and "business" or the kind's own
word, never only "gym".

**Read without leaning in (Kd, 2026-11-19, `rulings/2026-11-19-v1-f.md`).** Kd at V1-f's
click-through, on his own laptop at 1366×768: *"the fonts are too small i am not seeing clearly as
a human ... fonts and its colours needs to be distingusihble and should not be reqquring magnifying
glass to see ... it applies to all redesiggn"*. Every console page and every board drawn for one:
- No words under 14 px: a line under a title, a note, where a thing lives, a button's words, a
  field's hint. A line's title is 15. Smaller only for a label in small capitals, a count's number,
  a tag, initials, Ctrl K and the phone's tab names, and never under 12 (11 for tab names on a
  280 px cover).
- Every word colour, the faintest grey and red, green and orange included, is 7 to 1 or more on
  what it sits on, in both looks; a disabled control keeps 4.5. `consoleCss.test.js` measures both.
- Order comes from size and weight, never from fading words until they are hard to read.
- A heading over a group of lines (a side list's groups, a menu's, a list's) is told apart from the lines
  under it at a glance, by colour as well as size or weight, never grey small capitals among white lines (Kd,
  2026-11-29, V11-a: *"these headng can not be differinted from the other text at all ... note these so it does
  not happens in future redesigns"*). Settings' groups, the menu's and More's are orange small capitals.
- Before Kd is asked, the builder looks at a picture of the page at 1366×768, his screen.
- `.c-s12` and `.c-s13` stay only on pages not yet redesigned: each redesign job (V0-d, V2a to V11)
  moves its page's words to 14 and adds its files to the test's list of redesigned files.

**A busy day never stretches the page (Kd, 2026-11-28, `rulings/2026-11-28-v7.md`).** At V7's
click-through Kd asked whether Today's check-ins *"keep growing deforming the whole structure of the
page"*. It did: tested with six rows, it grew with every check-in, up to 50, beside a short Check in
box, pushing Check-in history off the screen. Every console page and phone screen with a list that
grows during the day (check-ins, sales, bookings, messages, a feed):
- A list beside something else is never taller than the window: its rows scroll inside its box. Where
  it sits alone in a column on a tablet or a phone, it shows a few rows and a View all button.
- A list the server stops at a page says so in a line ("Showing the latest 50. Everyone who came today
  is in Check-in history for today.") and names where the rest are; a count is never shown as the day's
  when it is only the page's.
- The walk fills every such list to the BIGGEST size the app allows, not six rows, and measures the
  box's height and where the next box starts at 1366×768 and on a phone (`apps/api/.cost/v7/walk.mts`,
  state `att-busy`).

**The phone app (Kd, RULINGS 2026-10-12; spec Part 6 §16).** A member feature is built
for the phone, never the browser. Every screen rule above holds there, with "a gym" read
as "a member" and "the real browser" as "the real phone": the terminal walks the whole
task on Kd's phone, on its own folder's copy of the app, before he is asked. Before a
terminal builds, installs, opens or takes pictures of the app on the phone, it asks Kd in
one line, saying for how long, waits for his go, and says "phone free" when it is done:
one terminal on the phone at a time (Kd, 2026-10-26). One look,
drawn once (ROADMAP Stage 5 item 11): colours and building blocks by name, never written
into a screen. What a person DOES (a workout, a meal, a weigh-in, a run) is kept on the
phone until the server has it, and its route is safe to call twice; a lost connection
never signs anybody out and never loses it. Before a web feature is rebuilt, read the web
version, tell Kd plainly what you would do better, and get his yes for anything that
changes what it does; never drop one.

**A phone screen is the browser's screen, fitted to a phone (Kd, 2026-10-13, `rulings/`).**
12b-i's first Get started was plain boxes with no picture and sentences that explained the
app; it passed its click-through and Kd still called it not good. Every job that adds or
changes a phone screen follows all six.
- Before building, open that page in the browser, take its picture, and build THAT design:
  its picture, its colours, its order, its glow. Since 2026-10-27 (`rulings/2026-10-27-31b.md`):
  only where the browser's is the better screen; otherwise, or where the browser has none, the
  terminal designs it and tells Kd before building.
- Fitted to a thumb: no long lists and no rows of boxes. One main button; a second thing to
  do is words beside it, and a question is a box from the bottom.
- The words are a finished app's, and few: a short label or one short line ("Coming soon",
  "Sign out?", "Enter a valid email address."). Never a sentence that explains the feature,
  how the app is built, or what a later job will add. A first screen holds its heading, one
  line and its one task; what the picture or the next screen says is not said again. A
  tab's page never repeats the tab's name above itself: the lit tab already says it.
- A button's ends are round and the main one glows; it is never a wide flat rectangle.
- A page's own picture is never a box. It runs edge to edge from the top of the phone and
  into the page under it, and the page's first words lie over it.
- Before Kd is asked, the terminal takes pictures of the real phone and looks at them beside
  the browser's. What looks plainer than the browser's is fixed first.

**A phone screen fits every phone (Kd, 2026-10-28, `rulings/2026-10-27-31b.md`)**: phones of
every size, a Samsung Fold or an iPhone Duo opened, the phone's largest text.
- Pictures and words use the look's own pieces (`PictureTop`, `Txt`, `Field`; the limits are in
  `look/sizing.ts`); a screen never sizes itself from the phone's width. A box drawn to a size
  grows with its words (`minHeight`, never `height`, round words).
- Before Kd is asked, the terminal tries the screen on his phone in four shapes and looks at each:
  its own size, an opened folding phone (`adb shell wm size 1812x2176`, `wm density 420`), a small
  phone (`720x1520` at `320`) and the largest text (`settings put system font_scale 1.5`). It reads
  his settings first (`wm size`, `wm density`, `settings get system font_scale`) and puts them back
  exactly (`wm size reset`, `wm density reset`, his own font scale), and says so.
- A screen built before 2026-10-28 gets the same check the next time a job touches it; the screens
  still owed it are listed in `handoff/2026-10-27-31b.md`.

**No job runs the iPhone walk; it runs twice (Kd, 2026-12-16, `rulings/2026-12-16-41j-i.md`).** No job runs it, before
or after its merge; the quick check (the iPhone app builds and opens) stays at every phone change, and a change to
`packages/shared` alone does not start it (Kd, 2026-12-24, `rulings/2026-12-24-iphone-check-phone-only.md`). A job that adds or
changes an iPhone screen updates the walk's list (`apps/mobile/walk/flows/screens`) and does not run it. The full walk on
all four iPhones (`gh workflow run iPhone --ref master -f what=walk`) ran once, after 41k, before friends were invited to
TestFlight; before anything goes to Apple ONE iPhone walks, once, on the final version (`-f iphone=<its key>`), with one
short look on a pretend iPad (Kd, 2026-12-31, `rulings/2026-12-31-app-store-first.md`). Nothing goes to Apple until it is green. If one
iPhone fails, only that one walks again (`-f iphone=<its key>`). Its fourth iPhone walks at a larger text that people use,
the top of the phone's own Text Size slider, never the very largest; and the walk's steps are put right on a line to
GitHub's Mac (`-f what=line`) before all four walk, never by walking all four to find one fault (Kd, 2026-12-27,
`rulings/2026-12-27-41k-ii.md`).

**Exercises (Kd, 2026-11-16, `rulings/2026-11-16-movement-engine.md`; spec Part 2 §12, read
whole before any plan in an exercise folder).** The counting and the form check are made
fresh: never a rule added on top of the old counter in `packages/engine`, which only the
web's old workout pages keep. A rep counts, and advice is given, only while what the camera
sees matches the chosen exercise's whole movement (where the body is, what moves together,
what stays still, the path, the speed, left against right, the person's own body); never
from one angle alone, and every other movement gets no count and no word (but for how to do the
exercise after three of them in a row, once a set: Kd, 2026-12-22, `rulings/2026-12-22-53n.md`). An exercise is
data, made on the line: Kd names it and gives 3 to 5 videos of different people and a
research file; he never records himself and is never asked to. The videos are measured on
his laptop and never go into this repository; for the iPhone's proof alone they may be uploaded to a place of their own
that the checks read (Kd, 2026-12-05, `rulings/2026-12-05-iphone-plan.md`). The phone standing on the floor is the first place a count
must hold, since most members will stand it there, and a properly done rep the counter
refuses is the counter's fault, never called the person's mistake (Kd, 2026-11-20,
`rulings/2026-11-20-floor-phone-plan.md`). ONE pose model, the one the phone runs, measures
everything, and the numbers that set a rule are the app's own engine's, set from all the
people but one and tested on the one left out. Every common mistake, from proper sources,
is either checked by the camera or marked "the camera cannot see this from here". An
exercise is done when it passes the proof table (spec §12.5) and its generated clip passes
its own rules, and it has every part of the list in spec Part 2 §12.4, "What every finished camera exercise has",
which GitHub checks (`finishedExercise.test.ts`); a job in ANY folder that gives exercises something new adds its line to
that list, and to that check where a test can see it, in the same pull request (Kd, 2026-12-27,
`rulings/2026-12-27-exercise-list.md`). **Two kinds of job make that list, never one job both** (Kd, 2026-12-28,
`rulings/2026-12-28-camera-and-page-jobs.md`). A camera job is the camera's work alone: the movement and its numbers, the proof, the
phone's own reading of the videos, the form score and the report's words, the coach's voice, the exercise's line in the app, and
a short look on the phone that each new exercise's camera screen opens. It makes no Library page, picture or clip: it names each
of its exercises in `apps/mobile/test/waitingForPage.ts` (a hold, which has no camera file, by its line's `key`). A page job makes the
page, pictures and clip of the exercises that wait, as many as Kd says, when he says; it writes how common each is, takes each off
that list, and walks every one on the phone as the list of §12.4 says. No member can open an exercise that waits, and GitHub is
red for a camera file with no page that is not named there, and for one named there that has a page. The camera is free on Kd's fixed list of 20 and
no other: a new exercise is KWAZO Pro's (Kd, 2026-12-29, `rulings/2026-12-29-no-card-until-pro.md`). An exercise that does not pass the proof is published as "count by hand". Kd tries one
exercise of each kind of movement on the phone, never each exercise. The coach's lines are
in proper coaching language; one that says how the member did (a correction, "Good form") plays only for what the
camera has just seen, while encouragement and how to do the exercise may go by the clock, and a line heard every set has
many wordings (Kd, 2026-12-16 and 2026-12-17, `rulings/2026-12-17-53j.md`). Accuracy is a
number shown to him, never a promise.

**Tests.** Route tests via `fastify.inject` covering the happy path, a validation failure
and the cross-tenant denial. Database-backed tests run against the local Postgres
(`pnpm --filter api test:local`, Docker Desktop running). A bug fix starts with a failing
test. A rule that picks, ranks or thresholds (which entry wins, which portion applies)
ships with a table test over every class of case BEFORE review; the reviewer is never
the first to sweep it. **Deliberate breaks** (Kd, RULINGS 2026-09-22): for a RISKY job
only, and only on its ONE core rule — the rule behind the plan's worst-thing line — the
builder breaks that rule on purpose two or three ways, shows the test go red each time
with the output pasted, and puts it back. Never on the rest of the job, never for an
ordinary or screen job, never in CI. The harnesses in `apps/*/tools/mutate-*.mjs` are the
tool where one already fits; a break made by hand and shown is the same proof.

**The worst thing (RULINGS 2026-09-20).** A rule that decides something about a PERSON
is tested against the world, not against itself: a table built from the code's own word
list proves only that the list matches itself. Go and get real cases — a real export's
headings, a real label's wording — and include what the list has never heard of. The
structural rule comes first where one exists (a plain heading beats a qualified one),
and the word list is the backstop, never the mechanism.

**Dependencies.** A new dependency needs Kd's yes in the plan, with the reason. Taken
carefully (Kd, 2026-10-12, `rulings/`): the package list is worked out refusing anything
published in the last 14 days (`corepack pnpm@10.34.5 install --lockfile-only
--ignore-scripts --config.minimum-release-age=20160
--config.manage-package-manager-versions=false`, then the project's own pnpm rewrites it,
`corepack pnpm install --lockfile-only --ignore-scripts`, since pnpm 10 writes the root
`pnpm.packageExtensions` checksum in a way pnpm 9 refuses, then the usual `corepack pnpm
install --frozen-lockfile`), a main package is pinned to an exact version, and no added package
runs a script on install without being read first.

**Cost at full size (Kd, 2026-09-20, after the member-list preview).** A card that
reads or writes a list of PEOPLE is not done until it says what it costs at the
BIGGEST size the app allows, measured with a command like every other number here —
and the number that matters is not how long it takes, it is **how long the server
answers nobody**, because that time is taken from every other gym and every member
using the app at that moment. Measure it for each thing staff will actually do: the
upload, the preview, one page of names, a sweep. 3a-iii-a shipped with a page of a
hundred names blocking the whole server for 121 ms — a hundred pages for one gym,
twelve seconds of answering nobody — and no rule asked, so nothing found it until Kd
did. The launch shape to measure against is 20 gyms of 200 (RULINGS 2026-09-20), and a
number that is comfortable there is still stated, not assumed.

**The privacy policy keeps up (Kd, 2026-11-08, `rulings/2026-11-08-21b-i.md`).** A job that makes the
app collect, keep or send something new about a person (a new outside service, a new kind of data, a
longer keep) changes the words in `packages/shared/src/legal.ts` in the same pull request, and
`apps/api/test/legal.unit.test.ts` fails until it does for a new server setting or kept table. The whole
policy is read again against the app before publishing. KWAZO is a fitness and nutrition app, never
called a health app.

**Numbers.** Any count, size, threshold or "the file contains X" claim comes from a
command run in this session, with its output shown. Otherwise write "unverified".

## 5. Commands

```bash
# per package (pnpm is not on PATH; corepack is)
corepack pnpm --filter api exec tsc --noEmit
corepack pnpm --filter api exec eslint src test tools
corepack pnpm --filter @app/shared exec tsc --noEmit
corepack pnpm --filter @app/engine test
corepack pnpm --filter web test

# ON THE LAPTOP, while building and before a push, typecheck and lint remember their last run (see below):
corepack pnpm --filter api exec tsc --noEmit --incremental --tsBuildInfoFile node_modules/.cache/tsc.tsbuildinfo
corepack pnpm --filter api exec eslint src test tools --cache --cache-location node_modules/.cache/eslint/
corepack pnpm --filter @app/shared exec tsc --noEmit --incremental --tsBuildInfoFile node_modules/.cache/tsc.tsbuildinfo
corepack pnpm --filter @app/shared exec eslint src test --cache --cache-location node_modules/.cache/eslint/
corepack pnpm --filter web exec eslint <the folders you changed> --cache --cache-location node_modules/.cache/eslint/

# database-backed api tests, once per machine restart:
docker compose -f infra/docker-compose.dev.yml up -d postgres redis
corepack pnpm --filter api test:local            # or test:local -t "name" / a file path

# root guards (GitHub runs these as parts, each on its own machine: .github/workflows/ci.yml; on the laptop only typecheck and lint)
corepack pnpm lint && corepack pnpm typecheck && corepack pnpm test

# the phone app, on the phone on the USB cable (apps/mobile/.copy names this folder's copy)
corepack pnpm --filter mobile phone              # build, install and open it: the first time, and after a new package with Android code
corepack pnpm --filter mobile start              # open the copy already installed

# engine purity (must print nothing)
grep -rnE 'Date\.now|new Date\(|Math\.random|performance\.now|setTimeout|setInterval|process\.env|window\.|document\.|navigator\.|localStorage|fetch\(|console\.|toLocale|Intl\.' packages/engine/src packages/movement/src

# secrets
gitleaks protect --staged --no-banner
```

**Typecheck and lint: the laptop remembers, GitHub starts from zero** (Kd, RULINGS
2026-10-11 and 2026-10-12). The plain commands start from zero: measured on 2026-10-11 on
battery, the api's lint took 199.9 s and its typecheck 133.9 s. The remembering ones
re-read only what changed: 5.4 s and 17.2 s when nothing had. On the laptop a terminal
runs the remembering ones, while a job is being built and before every push, for every
package the job touched, with the job's own tests. The plain run from zero is GitHub's, on
every push, with the whole repository's tests (but the movement's, on a pull request that
changed only files they read nothing from, §2.8), and `master` refuses a merge until its six
checks pass. **After every push, read GitHub's checks and fix whatever is red before
saying the job is ready**: a remembered lint does not re-read a file nobody touched, so a
fault that a change elsewhere causes in it shows there first. Measured on 2026-10-12:
three plain runs before three pushes cost one job 25 minutes on the laptop, GitHub's own
run took about 11 then (11.2 minutes on 2026-11-25, its checks' parts each on a machine of its own, after 26 to 55 on
one machine; a part past 25 minutes goes red and is split again), and it was GitHub that caught that job's failing
database test. **One push a round** (Kd, 2026-12-12, `rulings/2026-12-12-movement-own-door.md`): a
push made while the branch's own checks are running throws that run away and starts it again, and on 2026-12-11 that
was 23 of 68 runs and 3,363 of 14,643 minutes of GitHub's machines. So a round's code and its records go up in ONE
push, and a terminal does not push again while its run is going, but to mend that run's own red part or to take
`master` in. **The movement takes the shared package by its own door** (the same ruling): code in
`packages/movement` imports `@app/shared/movement`, never `@app/shared`; a shared file the movement comes to need
is added to `packages/shared/src/movementEntry.ts` and to `MOVEMENT_READS` in `ci.yml` in the same pull request. What
the remembering ones keep is under each package's `node_modules/.cache`, which git
ignores; delete that folder if a remembered result ever looks wrong.

**The laptop's memory is shared: test lightly** (Kd, 2026-11-08, `rulings/2026-11-08-31h.md`).
Two folders run at once on one laptop with 16 GB (Kd, 2026-11-08: *"i run two folder at same
time not three"*). A whole package's tests start a copy of Node for nearly every one of its 12
cores, and on 2026-11-08 one terminal's whole phone run (vitest, then jest) took the laptop to the
edge while the other folder was working. Kd wants it light, never slow. So, on the laptop:
- Run only the test files the job changed or that test what it changed, by path, one command at
  a time, never two test runs at once in a folder and never in the background. The whole
  package's run is GitHub's, on the push: read it there.
- The settings hold every laptop run to five copies at a time (`maxWorkers`/`maxForks` 5 when
  `CI` is not set, in the phone app's jest and vitest, the web's and the engine's; jest starts a
  copy again past 1 GB). Kd's line: about 3 GB left free at the lowest is enough (*"lowest memeory
  3 gb left is enough actully , 5 gb lowest left actually too much"*). Measured 2026-11-08 on eleven
  phone screen files: five copies went from 9.4 GB free to 2.9 GB at the lowest in 65 s; six went
  to 2.5 GB in 66 s, no faster; four kept 5.7 GB. Never raise them, and never pass `--maxWorkers`
  or `--pool` higher to get past them.
- Before a test run that takes more than a minute, check free memory (PowerShell:
  `(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB`, in GB). A run of five copies
  takes about 6.5 GB, so under 9.5 GB free pass `--maxWorkers=2` (jest) or `--poolOptions.forks.maxForks=2`
  (vitest); under 1 GB free, tell Kd what is using it and wait, never start it anyway (Kd, 2026-11-12,
  `rulings/2026-11-12-18k-iv.md`: *"498 gb is more then enough only if 1 gb left then only stop"*, meaning 4.98 GB).
  The api's `test:local` refuses `--poolOptions.forks.maxForks=2` ("minThreads and maxThreads must not conflict"):
  run it one file at a time, without the flag.
- A server or bundler the terminal started (api, web, Metro) is stopped when the walk it was
  for is done, and the terminal says so. Nothing of a terminal's keeps running after its job.

Dev servers: api from `apps/api` with `DATABASE_URL` pointing at the LOCAL database
(Folder A's `apps/api/.env` points at Kd's real Neon data; never run sweeps or seeds
against it, and never `--env-file=.env` for anything that touches a gym); web with
`corepack pnpm --filter web dev`. Each folder's `FOLDER.md` gives its own database name,
Redis number, ports and the exact commands. Folder B sets `LOCAL_DATABASE_URL` and
`LOCAL_REDIS_URL` before `test:local`, or its tests run on Folder A's database.

## 6. The review prompts

Round one. The building terminal writes it into `reviews/<job>-1-review.md` with the
branch or commits filled in, under this first line: *Write your findings to
`reviews/<job>-2-findings.md`. Change nothing else in this folder.* Kd opens a fresh
terminal in the same folder and types `Review reviews/<job>-1-review.md`:

```
You are reviewing, not fixing. Read CLAUDE.md §4 and RULINGS.md. Audit the diff of
<commits or branch> against them and the spec sections it touches. Where it touches
sign-in, money, other people's data, uploads, or anything that parses an outside
reply or sends data out, RUN it (the real SDK, the real Redis, a fixed address with
several users); do not only read it. Report only:
(1) defects, each tagged Critical/High (security, data loss, privacy, money, a broken
core flow, or anything a user can SEE that is FALSE) or Low (wording, naming, style),
with file:line and a one-line fix; (2) a security pass: authentication, tenancy,
input parsing, idempotency, secrets and logs, SQL; (3) tests that would stay green if
the thing they claim to check were broken. No praise, no restating the diff.
```

The re-check. The building terminal writes it into `reviews/<job>-3-recheck.md` with the
fix commits filled in, under the first line *Write your verdict to
`reviews/<job>-4-verdict.md`.* Kd types `Re-check reviews/<job>-3-recheck.md` into THAT
SAME reviewer terminal, never a fresh one:

```
Re-check, in this chat: cover only the fixes in <commit>. For each of your findings
say closed or still open, with file:line. Report anything a fix broke. No new sweep
of the rest of the diff. If nothing Critical/High is open, say so in one line: the
round ends there.
```

**The two extra passes, for a FEATURE that touches sign-in, money, other people's
data, uploads, or anything that parses an outside reply or sends data out** (Kd,
2026-09-20; moved from the card to the FEATURE on 2026-09-21, the chat's call on Kd's
question). Each goes to a FRESH terminal of its own, never two in one (Kd, 2026-09-21),
by file like round one: the building terminal writes `reviews/<feature>-security.md`
and `reviews/<feature>-integrity.md`, Kd types `Review <file>` in a fresh terminal for
each, and the findings are fixed the way round one's are.

**They run ONCE, over the whole feature's diff, when its last card is built and BEFORE
anybody uses it** — not after every card. A feature is a roadmap line's family (3a-i to
3a-iv is one feature, not four), and the gate is USE, not merge: a card merges on round
one alone, because nothing on `master` is in front of a real person before launch. Two
reasons it is safe and better, not merely cheaper. Round one already carries a security
pass of its own on every card (§6's prompt asks for it), so this is depth, not first
cover. And half a feature cannot be attacked properly: a data-integrity reviewer has
almost nothing to bite on in a card that deliberately writes nothing, while the card
that writes is reviewed without the one that stages. **If a card WILL be used before
its feature is finished** — Kd or a real gym touching its screen, or anything that sends
a real email — both passes run before that use, not after it.

A feature outside that list gets neither.

```
Act as a hostile security reviewer. Read CLAUDE.md §4 and RULINGS.md. Do not modify
anything. Attack the diff of <commits or branch>: authentication bypass, authorisation
bypass and IDOR (one gym reading another's people), injection, information leakage,
sensitive data in logs, error replies or Sentry, insecure file handling, replay,
broken or bypassable rate limiting, enumeration, and denial of service. RUN it — the
real route on local Postgres and the real Redis, several gyms and several staff at ONE
fixed address. For every finding give the exact code path (file:line), the attack a
real person could carry out, its severity, and a one-line fix. Do not call the code
safe because the tests pass.
```

```
Act as a data-integrity reviewer. Read CLAUDE.md §4 and RULINGS.md. Do not modify
anything. Assume two staff, or two requests, do the same thing at the same instant,
and that any request can arrive twice. In the diff of <commits or branch> find every
operation that can produce a duplicate row, a lost update, an inconsistent state, a
duplicate job, a duplicate email, or a half-finished change — and every check-then-act
that two requests can pass together. Say where a transaction, a unique constraint, a
lock, an idempotency key or one atomic statement is required instead. RUN the races
you name. file:line and a one-line fix for each.
```

## 7. Layout

`apps/api` (Fastify, TypeScript) · `apps/web` (React, JavaScript, Vite) · `apps/mobile`
(Expo, Stage 5) · `packages/engine` (the old pose engine) · `packages/movement` (the movement
engine, spec Part 2 §12) · `packages/shared` (Zod contracts, API client) · `packages/config` ·
`docs/spec` (the nine spec files) · `infra` (Docker, Caddy) · `RUNBOOK` (operational
procedures) · `tools` and `apps/*/tools` (harnesses and seeds) · `archive` (history:
records, old backends, old smoke sheets — never required).

## 8. Two folders, two terminals

Two DIFFERENT features are built at once (Kd, RULINGS 2026-09-22). Folder A is
`D:\Projects\ai-home-gym`; Folder B is `D:\Projects\ai-home-gym-b`, a git worktree of
the same repository (one `.git`, two checkouts, so a branch can be open in only one of
them at a time). Each folder's `FOLDER.md` names its list of jobs, its own database,
Redis number and ports; the two lists are in ROADMAP Stage 2's header.

- Kd says "build the next thing" once in each folder. A terminal takes the first
  unticked job of ITS folder's list whose needs are met, and if none is, says so
  rather than taking the other folder's.
- Records are written on the job's own branch, in files of its own (`rulings/`,
  `handoff/`) and on its own lines of ROADMAP, so two folders' records cannot collide
  (§2.8).
- Jobs merge ONE at a time. The one that merges second first takes `master` in
  (§2.7), re-runs its checks, and, if both added a migration, renames its own to the next free
  number and re-stamps its journal entry: Drizzle applies migrations in the journal's
  time order and would skip an older-stamped one on a database already past it.
- Each folder runs only its own servers, on its own ports, against its own database
  and Redis number; the Docker containers are shared and started once.
- `FOLDER.md` and `reviews/` are ignored by git: they are the folder's own.

**Since 2026-10-12 (RULINGS that day; ROADMAP Stage 2's header and Stage 5).** The gym's
web part was built on a borrowed laptop in three web folders (A, B, C) until 2026-10-16,
then in web folders 1 and 2 on Kd's own laptop, from 2026-10-26 in ONE web folder on a
second laptop, and since 2026-12-12 in two there, the web folder and the second web folder,
whose heavy steps take turns (ROADMAP Stage 2's header; each its own `FOLDER.md`). Kd's
own laptop builds the phone app and the exercises in FOUR folders, two running at a time
(Kd, 2026-11-08), each in its own PowerShell window, not VS Code, all
checkouts of the one repository:

| Folder | Path | Builds (ROADMAP Stage 5) |
|---|---|---|
| Feature folder 1 | `D:\Projects\ai-home-gym` | items 10 to 21: getting into the app, and the member's gym |
| Feature folder 2 | `D:\Projects\ai-home-gym-b` | items 30 to 38: the member's own day |
| Exercise folder 1 | `D:\Projects\ai-home-gym-ex1` | items 50 to 55: the camera and the form rules; of job 54's families, since 2026-12-10, 54l-ii, 54s, 54t and 54u |
| Exercise folder 2 | `D:\Projects\ai-home-gym-ex2` | items 60 to 65: the Exercise Library and the Workout section; since 2026-12-10 job 54's families 54m to 54r first (`rulings/2026-12-10-exercise-split.md`), and since 2026-12-24 the Library pages 65c to 65g before those (`rulings/2026-12-24-65c.md`) |

Everything above holds between them: a terminal takes the first unticked job of ITS
folder's list whose needs are met, jobs merge ONE at a time, and a second migration is
renumbered. `master` itself is open in feature folder 1 only, so the other three start a
job with `git fetch` and a fresh branch from `origin/master`. Each folder's `FOLDER.md`
names its database, Redis number and ports, and its own copy of the app on Kd's one
phone.
