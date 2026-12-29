# ROADMAP — what we build, in order

The ordered list of work to launch on web and mobile. Kd decides the order; a chat
picks the next unticked item in the current stage unless Kd says otherwise.
Tick an item when it is merged to main and Kd has clicked through it — or, for a
card with no screen, on merge alone (RULINGS 2026-09-09). If a feature is
deferred, add it here in the same commit, never in prose elsewhere.

One lettered line is one chat and one pull request. A chat that finds its line is
still too big (it touches more than one of sign-in, money and other people's data,
or a review would have to read more than about a thousand new lines) splits the
line here first, then builds the first half. Item 1 below was four features in one
line and drew a review of that size; that is why the lines are now small.

A finished job keeps ONE line here — its number, its name, `[x]`, the date it merged
and its pull request (RULINGS 2026-09-22). The whole line as it stood when the job
finished is in `archive/records/ROADMAP-stories.md`, with the struck and moved lines
that were kept for their words; since 2026-10-13 it goes at the end of the job's own
file in `handoff/` (the ruling of that day, `rulings/`). A new line is three lines at most.

The full previous list (304 open items, 2026-09-07) is kept at
`archive/records/OWED.md` for detail; anything from it that matters before launch
is here, the rest is under "After launch".

## Stage 0 — Reset (2026-09-07)

- [x] Archive the record files, old backends and smoke sheets; write `CLAUDE.md`, `RULINGS.md`, `ROADMAP.md`, `HANDOFF.md`.
- [x] Merge `web-repoint` into `master` (fast-forward, 2026-09-07, CI green); 47 merged remote branches and 37 local ones deleted; `web-repoint` retired. Every feature from now on is a short branch off `master` and a pull request.

## Stage 1 — The member's core, web first

**Since 2026-10-12 (RULINGS that day) the unticked member jobs of this stage are built for the phone, never the browser: Stage 5's lists name each one (5a, 5b, 6a to 6c, 7a-v, 7a-i-b, 7a, 7a-ii, 7b, 7c, 7d and 8a), and item 8's dead screens are built there too (Stage 5 items 20, 35, 37, 38 and 61). Items 9 and 10 stay with the web's folders.**

1. [x] **Sign-in by email code** — merged 2026-09-08 (PR #51).
2. **Organisation types** (split 2026-09-08).
   - 2a. [x] **Types at creation.** Gym · studio · personal trainer; a new owner from the "Manage" door lands on "create your organisation" with no personal onboarding. *Merged 2026-09-08 (PR #53).*
   - 2b. [x] **Words by type, everywhere else** — merged 2026-09-08 (PR #55).

3. **Onboarding v2, server side** (split 2026-09-08; the science first because every screen shows its number).
   - 3a. [x] **The plan maths and its sanity rules** — merged 2026-09-09 (PR #56).
   - 3b. [x] **Health screening, Safe mode and the consent log, server side** — merged 2026-09-09 (PR #57).
   - 3c. ~~Allergen tags on every food.~~ **Struck 2026-09-09** (RULINGS): a food-allergy caution line on every meal suggestion instead, built with 7a; no contraindication tags on exercises either.
4. **Onboarding v2, screens** (split 2026-09-08 along the twelve screens in RULINGS; master is not live, so a half-built flow may land and the next half continues it).
   - 4a-i. [x] **The answers and the live plan, server side** — merged 2026-09-10 (PR #58).
   - 4a-i-b. [x] **Weight has one source and no copy** — merged 2026-09-10 (PR #59).
   - 4a-ii. [x] **Screens 1–7** — merged 2026-09-11 (PR #60).
   - 4a-iii. [x] **One daily-calories number: the macro rings read the plan** — merged 2026-09-11 (PR #61).
   - 4a-iv. [x] **Many goals, and a gym** — merged 2026-09-12 (PR #62).
   - 4b. **Screens 8–11** (split 2026-09-12: four screens, a Settings screen, the running columns and two migrations is more than one chat and more than a reviewable diff).
     - 4b-i. [x] **Screen 8, health — the ONE question** — merged 2026-09-12 (PR #63).
     - 4b-ii. [x] **Screen 9, food, and screen 11, the gym code** — merged 2026-09-13 (PR #64).
     - 4b-ii-b. [x] **A poster's code survives sign-in and setup, and is applied first** — merged 2026-09-13 (PR #65).
     - 4b-iii. ~~Running, asked and never tested.~~ **Moved out of setup to 7b, 2026-09-13** (RULINGS that day): its questions are asked when someone opens the running feature.
   - 4c. [x] **Screen 12, your plan** — merged 2026-09-14 (PR #66).
   - 4c-ii. [x] **A target under the healthy weight is said on "Your target", as it is picked** — merged 2026-09-14 (PR #69).
   - 4d. [x] **The sign-up disclaimer tap** — merged 2026-09-14 (PR #70).
5. **Goals and the Today screen** (split 2026-09-08).
   - 5a. [ ] **Goals, server side.** The goal object (type, target, period day/week/month/year, app-set or user-set), the starter set from onboarding answers, progress from existing data. Routes with the stranger-gets-404 test.
   - 5b. [ ] **The Today screen.** Rings from progress, the goal list, change, remove and add. The rings say why a plan holds no calorie cut (under 18, a yes on the health question, Safe mode: the plan's `no_deficit` reasons); the setup screens say it since 4a-ii, and the Nutrition page's rings still do not.
6. **Recommended workout and the weekly plan** (split 2026-09-08).
   - 6a. [ ] **The plan builder, server side.** Shape from days and level; exercises by goal, equipment and health limits; numbers by level and goal; push-up and plank checks set the starting numbers (skipped = the self-rating alone sets them); progression to the harder variant once mastered; Safe mode builds no plan. Pure and tested. Several goals (RULINGS 2026-09-10): each "also work on" goal adds its own kind of work — build muscle and get stronger: lower reps and progressions · get fitter and endurance: circuits and intervals · flexibility: mobility blocks · posture: back and core · better balance: single-leg work · stress relief: slower sessions with a breathing cool-down · stay healthy (Kd added it at 4a-iv's click-through): the WHO's weekly activity guidance (WHO, 2020), checked against its own text when 6a is built; the week's sessions are shared out across the ticked goals and the plan screen says how much each gets; with more goals than sessions, goals share a session. The calorie number never reads the "also" list.
   - 6b. [ ] **The weekly plan screen.** The week, swap, move, add. Adds the **Exercise** option to the dashboard's Recommended box (7a-ii): today's session from the week's plan, and for a person in Safe mode why there is none. (The dead old-backend "Recommended for you" box itself is replaced at 7a-ii.)
   - 6c. [ ] **Doing a planned workout.** Camera counting where the engine supports the exercise, guided otherwise; a finished workout feeds progression.
7. **Meal suggestions and the run plan** (split 2026-09-08; 7a-i and 7c added 2026-09-12 on Kd's asks; 7a-ii added 2026-09-13). Order (RULINGS 2026-09-12): after the setup screens come 7a-i, then 7a and 7a-ii, then 7c — 7c swaps meals out of 7a's suggestion, so 7a must exist first; 5, 6 and 7b follow in their numbers.
   - 7a-i. [x] **A bigger food list, and every food's diet** — merged 2026-09-15 (PR #71).
   - 7a-iii-a. [x] **The whole USDA food list, in the food search** — merged 2026-09-16 (PR #73).
   - 7a-iii-b. [x] **The scanner prices every food it sees** — merged 2026-09-16 (PR #74).
   - 7a-iv. **Replaced before it was built, 2026-09-16, by 7a-iv-a, 7a-iv-b and 7a-iv-c below** (RULINGS 2026-09-16, the portion redesign).
   - 7a-iv-a. [x] **Adding a food by measure** — merged 2026-09-17 (PR #75).
   - 7a-iv-b. [x] **The photo sheet by measure** — merged 2026-09-17 (PR #76).
   - 7a-iv-b-ii. [x] **How far over a target** — merged 2026-09-17 (PR #78).
   - 7a-iv-c. ~~The last measure and amount remembered per food.~~ **Struck 2026-09-17, never built** (RULINGS 2026-09-16's portion line as amended): every food starts at its serving, as 7a-iv-a built.
   - 7a-iv-d. [x] **The scanner's reply without the fields nothing reads** — merged 2026-09-17 (PR #79).
   - 7a-iv-f. [x] **The scanner lists each food, not a dish of them** — merged 2026-09-18 (PR #80).
   - 7a-iv-i. [x] **A scanned name finds the food it means** — merged 2026-09-18 (PR #81).
   - 7a-iv-g. [x] **Change a food already logged** — merged 2026-09-18 (PR #83).
   - 7a-iv-h. [x] **Amounts anyone can read** — merged 2026-09-18 (PR #84).
   - 7a-iv-e. [x] **Your own ring numbers** — merged 2026-09-18 (PR #82).
   - 7a-v. [ ] **More than the macros** (Kd, 2026-09-16; RULINGS the same day). After the member list (RULINGS 2026-09-17, order), its own chat. Fibre, total sugars, saturated fat, sodium, potassium, calcium, iron, magnesium and vitamin D, from the USDA columns 7a-iii-a imported and never from the model: a USDA food reads its own row; one of our 318 reads the USDA entry it cites (313 of them), and a CoFID food carries fibre and "not known" for the rest until the checker reads CoFID's other sheets; an estimate row reads "not known"; a packaged product reads what its label gives. Shown on a saved meal, on the photo sheet's rows, and as a list under the Nutrition page's rings (no new rings), each against a published daily reference where one exists — the plan names the source and its figures by age and sex before building, and a reference is never a target the app sets. The day's line says "about, N items not known" when a row lacks a figure. Stored per item in the meal's `items` (no new columns), so a day is the sum of its meals. No model call; no new dependency.
   - 7a-i-b. [ ] **More foods: healthy staples and each market's traditional dishes** (Kd, 2026-09-14; RULINGS the same day). Healthy foods common everywhere, fruits among them (Kd, 2026-09-14), and the traditional foods of the US, Canada, Europe, Australia and New Zealand first, then Brazil and Asia. The same rules as 7a-i: every number from an official food table and never a website (USDA and CoFID first; for a dish they lack, the market's own table — the plan names each and checks its licence for a paid app), each food's diet by what it is made of, `tools/check-food-sources.ts` taught each new table. A food people count by the piece but the list serves by weight (chicken wings and drumsticks, lamb chops, shrimp, scallops) gets USDA's per-piece portion, so a photo's count can multiply it (the re-check of PR #71, its Low 5); the manual Add food screen starts at the same serving, so the plan keeps a plate of shrimp to a few taps. Comes before 7a.
   - 7a. [ ] **Meal suggestions.** From the food table by diet, meals a day and calories left (no cuisine filter and no cuisine data, RULINGS 2026-09-12); a food-allergy caution line on every suggestion (RULINGS 2026-09-09 — no allergen tags, no allergy question; its words are `FOOD_ALLERGY_CAUTION` in `@app/shared`, already under the meal ideas after a workout); under-18 and Safe mode rules respected. Someone with no diet or meals answer (everyone who finished setup before 4b-ii) is asked for it, never given one. The post-workout card's ideas (`summaryContent.ts`) come from this same engine once it exists — what to eat now, given what the workout burned and what is left today — so there is ONE source of food ideas; decided in this card's plan. The ideas VARY: drawn from the food list afresh each day, and per workout on the post-workout card, never the same lines every time — Kd asked on 2026-09-13 whether the post-workout ideas repeat each day, and today they do (seven fixed lines in three bands) until this card replaces them. A non-vegetarian's suggestions include vegetarian and vegan dishes; the diet is a ceiling, never a demand (RULINGS 2026-09-13). The foods' diet labels (7a-i) follow a food's usual recipe and cannot see a product's own; **one line to Kd in this card's plan:** whether the caution under a suggestion also tells a vegetarian or vegan to check labels (bread can hold milk, some cheese animal rennet).
   - 7a-ii. [ ] **The dashboard's Recommended box, with options** (Kd, from his click-through of 4b-ii's fixes; RULINGS 2026-09-13). Today the dashboard's "Recommended For You" box reads the OLD backend's `/recommendations` (`recommendationApi.js` → `mlApi`), which is down, so it prints "Recommendations are unavailable right now." — item 8's class of dead screen. It becomes ONE box with a row of options across its top — **Exercise · Food · Running** — and the tapped option fills the box with that kind of recommendation; nothing else on the dashboard moves. Built here with its first option, **Food**, reading 7a's suggestions (the same engine, never a second one). **Exercise** joins at 6b (today's session from the week's plan) and **Running** at 7b. An option whose plan is not built yet is not shown, so the box never promises a kind the app cannot make; and the box says, in plain words, what each kind is and why it is empty (Safe mode, no run answer). The post-workout card stays as it is. **Two lines to Kd in this card's plan, before building:** (1) the design as read above — is that it? (2) Running on the WEB: RULINGS 2026-08-24 sent running to the phone app ("available in the app") and 7b's line says the same, but his ask names Running as an option on the web dashboard; recommended: the web shows the week's runs too — reading a plan needs no GPS, only recording a run is phone-first.
   - 7b. [ ] **The run plan.** A week's run schedule from the running answers, which are asked here when someone opens running, not in setup (RULINGS 2026-09-13; the questions are on the 4b-iii line) (phone app; web says "in the app" — unless Kd rules at 7a-ii that the web shows the week's runs); adds the **Running** option to the dashboard's Recommended box (7a-ii); none in Safe mode. The rules the running community accepts (RULINGS 2026-09-10): a person who cannot yet jog 30 minutes gets a walk-run progression (the Couch-to-5K pattern the NHS publishes: three days a week, run intervals grow and walk breaks shrink over about nine weeks, starting from the jog band they gave); a runner starts at the weekly distance they run NOW, never more, and it grows gradually (about 10 % a week at most) with an easier week every third or fourth; one long run a week; most running easy and at most one hard session a week for a beginner, two for an experienced runner; a rest or easy day after a hard one; training paces only from a REAL recent time (Jack Daniels' published VDOT formula), never guessed — no recent time means paces by feel ("easy: you can talk"); no run plan for a "no" to "Do you run, or want to start?"; none in Safe mode; the plan builder's circuits (6a) start from the fitness, push-up and plank answers, since setup no longer asks the jog band. **To settle in this card's plan** (Kd, 2026-09-13, said in passing, not yet a ruling): *"i think running recommendation is not needed but we will have a option in the running feature i mena the page where there will be some advice to go from a beginner to a pro but it will be build in the mobile apps not the browser"* — a plan made from the answers, a beginner-to-pro advice page, or the page shaped by the answers; and how that fits the Recommended box's Running option (RULINGS 2026-09-13, 7a-ii).
   - 7c. [ ] **Your own diet plan** (Kd, 2026-09-12): the app's suggestion is a starting point, never the only choice. Swap a meal, add your own, change a portion, and keep it as your plan for the week — the way the weekly workout plan (6b) and the run plan (7b) are edited. Nothing like it exists: no meal-plan table, no routes, no screen, so this splits into the plan and its rules on the server and then the screen when it is built. The day's calorie and macro targets are the plan's rails, and Safe mode and the under-18 rule hold here as they do everywhere (RULINGS 2026-09-07).
   - 7d. [ ] **Your week in food** (Kd, 2026-09-16; RULINGS the same day). After 7c, before launch, its own chat. On the Nutrition page: the last 7 and 30 days as a chart of calories and of protein, carbs and fat per day against that day's targets (the plan's, 4a-iii), a day marked "about" where an estimate was logged, and plain facts under it — "Protein was under target on 5 of 7 days" — never advice beyond the plan's own numbers; fibre and sodium join once 7a-v stores them. Read from the meals already saved; no model call; the chart drawn with what the app already uses, or the plan asks Kd for a dependency. Safe mode and under-18 change nothing here (the targets already carry their rules).
8a. [ ] **What a gym can see, in the person's own terms** (Kd's click-through of 4b-ii, RULINGS 2026-09-13). `components/gym/OrgVisibilitySheet.jsx`, drawn on the join door, onboarding's screen 11 and Settings → Gym. The AI-coach line and the "before you joined, or after you leave" line go. Meals and nutrition, weight and body measurements, and run routes stop being flat "Never" and become "only if you choose to share". **Raise with Kd in this card's plan, with a fix and a recommendation:** there is no sharing control anywhere in the app today, so "if you choose to share" describes a choice a person cannot make — the same class of false-on-screen line the old "Helps the AI give safer advice" hint was. Recommended: word it so it is true today and stays true when the control lands ("never — unless you choose to share it"), and build the control itself as its own line rather than inside this one. Kd's exact words are in RULINGS. Also on this card: Kd quoted the join panel's "If you're standing at the front desk, ask them now — it takes one tap" and did not say what should change about it — ONE line to him before building, never a guess.
8. [ ] **Dead web screens off the old backend**, one screen per chat. Predictions, workout templates, profile photo (needs image storage), badges/challenges/leaderboard "coming soon" — each either moved to the new API or shown as "in the app", never left broken. (The dashboard's dead "Recommended For You" box is 7a-ii, not here.) Delete account moved to the new API on 2026-09-07, with the undo page (`/restore-account`) built the same day after review.
9. [x] **The chat coach deleted** — merged 2026-10-15 (PR #276).
   - 9b. [x] **The coach's old tables emptied** — merged 2026-10-16 (PR #291).
10. [ ] **Known defects on the way**, one defect per chat, each starting with a failing test: a network blip on page load logs you out · a dropped request logs you out instead of offering retry · sync upload has no timeout · the full API suite flakes because nine test files share one seeded database (one more seen 2026-09-16: `auth.routes.test.ts`'s setup failed at its delete of `p21-%` users, a pattern that also takes `workouts.sync.test.ts`'s `p21-sync-%` users while that suite runs; it passed alone and in the next full run, and its error was not kept) · a workout's calories use the weight on the day it syncs, not the day it was done (spec Part 4 §3.6 asks for the newest weigh-in at or before the workout; the two differ only for a workout synced after a later weigh-in) · the web test `settingsHealth.render.test.jsx` "says so when the health answer cannot be read, and Try again reads it again" waits the default one second for "Try again" and fails in the full local run while passing alone (seen 2026-09-13, on the committed 4b-ii code too) · a food on the list measured by the cup is weighed in a known container as if it were water, so cornflakes (30 g a cup) in a cereal bowl are 375 g, and a photo's count of two bowls 750 g (found 2026-09-15; 7a-iv-a weighs a saved dish by the food's own USDA cup, and 7a-iv-b portions a photo by the food's own measures — RULINGS 2026-09-16) · the food list's matcher drops a noise word that is a food's own name, so a photo's "peanut butter cups" (the sweet) are logged as peanut butter and "tea leaves" as a cup of tea (the rule a product's name now follows, a noise word needed unless it measures the food before "of", would lose "banana slices" and "pizza slice", so the list needs a rule of its own, planned in its card; found 2026-09-15) · USDA's food of every word may hold words the scanned name never said, so "spinach lasagna" is USDA's lasagna with meat and spinach, "vegetable stir fry" its stir-fried beef and vegetables and "smoked ham" its honey smoked ham (as before 7a-iv-i; found 2026-09-17 in the census for PR #81's review) · a food our list serves by weight has no serving for a photo's count to start at, so a pan-fried chicken breast seen at 172 g starts at USDA's nearest measure, "1 × cup, chopped or diced · 140 g" (pinned on the minimalist plate since 7a-iv-b; found 2026-09-17). · the whole-cell card rule (`neverKeep.cardShapedCell`, 3a-v-a) has no issuer-prefix check, so a Luhn-valid 13–19 digit number no card issuer uses is dropped when it is alone in a cell — about one in ten of a gym's own long numbers, such as a key-tag column 16a would read — while the in-text rule (3a-v-b) keeps it; add `issuerPrefix` to it and to the column rule that counts it (found by 3a-v-b's third re-check, 2026-09-22). · in the full local api run of 2026-09-30 (PR #138, after 20c-vi merged) `auth.code.test.ts` "asking never reveals whether the address has an account" read two different too-soon answers, and `leads.file.routes.test.ts` "checking and adding are limited per person…" got 400 where it expects 409 at its 20th request; both files 32/32 alone (timing under load, cause unverified). · a gym whose name is a web address in brackets or quotes is emailed under the lone mark, `(www.ironhouse.com)` as `(`, `'www.ironhouse.com'` as `'`, and `www.www.ironhouse.com` is refused as having no name (`gymNameForEmail`; found by 23d-ii's review, 2026-10-08; fix: take the scheme and `www.` off wherever they stand, and refuse a name left with no letter or number) · **found by Stage 4 item 11's audit, both older than it (the worker has always run beside the api):** (**closed by Stage 4 item 13: the nightly archive is switched off**, RULINGS 2026-10-02) the nightly archive sweep (`archiveSweep.ts`) reads "no live plan" without the gym's lock, so a payment landing at that instant can leave a gym archived a moment after paying, with its member list, leads and staff invitations deleted (if it is ever switched back on: a per-gym loop that takes `lockOrgRow` and re-runs the same UPDATE for that gym) · **for 16b, found by Stage 4 item 13's review:** a gym whose plan has lapsed keeps its front-desk tablet checking members in for ever (`checkin/repo.ts`'s `deviceByKey` and `claimLink` ask only that the gym is open), a paid feature kept free against RULINGS 2026-10-02 (fix: the desk also needs a live plan, as the gym page does, and the desk page says so) · a lead's follow-up email marked "may have gone" (`markMaybeSent`, emailsRepo.ts) does not re-check the gym's "Send them for me" switch, so one email can go after the owner switches it off (fix: the same check in its statement, as the staff sender has) · the lead sender's `finishSend` and a lead's deletion take the send row and the lead in opposite orders (fix: lock the lead before `finishSend`). · the members' leaderboard read is limited to 6,000 an hour for one address and an open board asks every minute, so about 100 members with it open on the gym's wi-fi use it up, and a launch gym is 200 (found by 19a-iii's review; fix: a higher address limit, or the page asks less often). · the nightly rollup (`org_daily_stats`) works out its last seven days, so a visit staff add or remove for a day 8 to 62 days back (19a-iv) leaves that day's stored row as it was; nothing reads the table yet (fix, before Reports reads it: roll the changed day again when a visit on it is fixed). · a gym page's photo upload and the member-list upload read the whole request before asking who sent it (seen 2026-10-04 on the running api: a broken body from nobody signed in answers 400, not 401), so a stranger can make the server read megabytes; its cost is unmeasured (fix: sign-in, the tick and the limit before the body is read, as the Updates post route does since 19b-i). · a post's photo of 1 MB and one or two bytes is refused in a plain sentence, and a heavier one as "photos.0: too_big"; no screen of ours sends either (found by 19b-iv's review; fix: one plain sentence for both, before the phone app posts photos). · **found while fixing 19b's two extra passes (19b-v), outside Updates:** a gym page's removed photo has the gap Updates had (`gymPage/service.ts` `removeFiles`: the row goes, and a file that will not go is known to nobody; fix: list its key in `photo_files_to_remove` in the removal's own step, as a post's is) · twenty other route files answer a refused body with every fault joined into one reply, as the Updates routes did (fix where a body can be large: the first ten, as `posts/routes.ts` now does) · a PNG's colour-profile block is kept by its name without being looked inside (it is compressed; a JPEG's and a WebP's are now checked). · **found at 17e-i's click-through:** a new gym's clock starts on 24-hour whatever its country (`0018`), so a gym in the US reads 17:00 until it finds the switch in Settings → When we're open; Kd read the times as *"just numbers"* (fix: a new gym starts on the clock its country uses, 12-hour with AM and PM for the US, Canada and India, the switch kept; a screen-or-wording job). · **found by 17e-iii-b's review, older than it (read in the code, not run):** after a gym changes its time zone, the personal training sessions already booked and the classes already on the calendar keep the instants worked out in the old zone (the step that changes the zone works out again only events and, since 17e-iii-b, a trainer's time off), so until those days pass a trainer's free times and a new booking are compared with hours that are no longer the gym's; a zone change is rare (fix: in that same step work the coming sessions' and classes' instants out again from their own day and clock time, and name any that would then overlap). · **found by 17e-ii's browser walk, older than it:** the member web keeps its side menu's 256 px on a phone (`components/common/AppLayout.jsx`), so My Gyms and every member page is squeezed into a third of a 390-wide screen (fix, if the member web is used on phones before the phone app: the menu closes under 768 px) · the web test `challengesConsole.render.test.jsx` "numbers typed on page 1 are still saved after staff go to page 2 and save there" passed its 5 seconds in a full local run and passed alone, 18 of 18 (seen 2026-10-08 in 17e-ii, which does not touch Challenges). · **found by 17e-ii's review, older than it:** joining two records on the console (`memberList/byHandService.ts` merge) moves every app account onto the kept record without looking whether it already has one, so two people are left on one record; personal training now treats such a record as nobody's, and visits already do (`soloHolders`), but the join itself should ask first or refuse (Kd's to rule; its own job) · the members' Classes read (`getMemberClasses`) answers 200 for a closed gym whose plan row is still live (fix: the `org.status` line the personal training read has) · on the members' class and personal training routes the limit is asked after membership, so a signed-in account that is not a member is never slowed (fix, if wanted: a wide per-account limit ahead of the membership read). · **found by 5d's security pass, older than 5d:** every other allowance in `memberList/routes.ts` counts a shared address for all gyms together, so one gym's staff can use up another gym's uploads, edits or reads there for an hour (the notes and tags allowance counts a gym at a time since 5d-iii; fix: `ipScope` on the others, each with its test) · whether staff notes about a person are removed or shown when that person deletes their account or asks for their data is not decided: today they stay with the gym's record and go to no member (a question for the lawyer, Stage 4 item 3). · **found by 19d-ii-a's browser walk, older than it:** the console's Overview still asks the server for join codes and for people waiting to join (`/codes`, `/applications?limit=1`), which have answered 410 since join codes were switched off (3c), so the browser's console shows two errors on every load; nothing on the page is wrong (fix: Overview stops asking). · **found by 19d-ii-b's browser walk, older than it:** on the console's Updates page the Members can post switch is 26 px tall on a phone, under the 44 px a finger needs (fix: the switch's own row is the thing to press). · **found by 19d-ii-b's re-check:** a pinned result post that is left out of Updates while its challenge is running again (a gym moved its clock back) still holds one of the gym's three pins for those hours, and the console counts only the pins it was sent (fix: send the count of pins with the list). · **found by 20a's review, older than it:** a gym's time zone is taken as whatever Node reads as one (`packages/shared/src/orgs.ts`, the zone's check), and Node 24 reads `+05:30`, which Postgres reads the other way round (noon UTC came back 06:30, not 17:30), so such a gym's hours, days and message times would be eleven hours out; no screen offers such a value (fix: refuse a zone with no `/` unless it is `UTC`). · **found by the two extra passes over item 17 (17h), neither run by the reviewer, neither changed:** an account deleted in the instant it joins a gym and books could keep that booking (`users/repo.ts` skips a gym whose row it did not hold at its first statement; fix: read the memberships again under each gym's lock) · a check-in marks a booking came from a read made before its lock, so a visit staff remove in that instant leaves the mark (`classes/attendance.ts`; fix: look for the visit again under the lock) · **left by 17h:** the Remove box names the personal training sessions a record's removal ends and not its class bookings, which now end too for staff who train here (fix: count them in the box) · classes that already share a name stay as they are, since no index was added. · **found by 4e's cost run, older than it:** the list of people in the app cuts its pages on the join time to the thousandth of a second while the database keeps the millionth, so people who joined in the same thousandth as a page's last name are left off the next page (`parseCursor`, `orgs/service.ts`; seen with 1,000 rows written in one statement, which no screen does: people join one at a time; fix: the next-page mark carries the database's own time, to the millionth; and a mark that cannot be read, `?cursor=nonsense`, is answered with the first page and 200 where a 400 would be honest: the same function, seen by 4e's review). · **found by 21c's planning, older than it (read in the code, not run):** a repeating membership taken from a gym's file reads "Payment due" from the period today falls in once the file's renewal day has passed (RULINGS 2026-10-10), and a later file that moves that day on changes nothing, so a gym that takes its money in other software and keeps uploading reads Payment due for people who paid there (Kd's to rule whether a later file settles it; spec Part 3 §16.9.5). · the web test `memberListUpload.render.test.jsx` "a refusal in the box closes it and offers to read the file again" did not find its Import button once on CI and passed on the re-run, and alone here three times of three (seen 2026-10-11 on PR #224, which does not touch Import members). · the api test `memberList.duplicates.routes.test.ts` "past the pairs kept, the page lists the first ones by name, the count is exact, and the next ones come once those are dealt with" ran past its 120 seconds once on GitHub, its file taking 131 s (seen 2026-10-12 on pull request #232, which changes no code; the same code had passed in full on #231 forty minutes before). · the api test `db.migration.test.ts` "0033's member-list CHECKs bite at the database, and the phone shape is the shared one" took 4.4 s alone on Kd's laptop against its 5 s limit and timed out when run beside other files (seen 2026-10-12 in 30a, which does not touch the member list; fix: a longer limit for that test). · the api test `memberList.leak.test.ts` answered 200 where it expects 409 at its hand-edit refusal, once on GitHub (seen 2026-10-13 on pull request #234, 30b, which does not touch the member list; green on the re-run and 3 of 3 on Kd's laptop; cause not found). · **found by 18b-i's re-check, older than it:** a membership type keeps the money it was made in after its gym changes country (`memberships/repo.ts`, the currency is never rewritten), so it goes on being sold and billed in the old money; the Sell page leaves such a payment out of the day's total and says so (fix: a type's price saved again takes the gym's money as it is now, as a product's does since 18b-i, and a type in the old money is not given until then).

## Stage 2 — The gym console, remaining

Order (Kd, 2026-09-13, reshaped 2026-09-17; RULINGS both days; Stage 1's food leftovers 7a-iv-b-ii, 7a-iv-c and 7a-iv-d come first, RULINGS 2026-09-17): **the app sits BESIDE the gym's own software** — the gym's software is the source of truth for who is a member; ours copies from its uploads and reconciles, and never gates. **Items 3 and 5 first**, as ONE design ("the member list") in two halves; then 1a, the "active day" definition, before either screen that reads it. The numbers below are kept so nothing that names them goes stale.

**Re-planned 2026-09-21 from Kd's planning document (`PLANINGDOC.pdf`; RULINGS 2026-09-21), in eight parts, each agreed and written down before the next, and NOTHING BUILT until all eight are** — a chat that opens here asks which part was agreed last. Part 1, "getting in", is agreed and is spec Part 3 §10: the console is the browser's alone and the member app the phone's alone; join codes are abandoned and an invitation to an email address is the only way into a gym, for members and for staff; a seat is anyone using the member app through the gym, the owner and staff included; one phone at a time. **Part 2, "the member record", is agreed too and is spec Part 3 §11**: a gym's file is kept whole — ten standard fields and the gym's own extra columns — minus a never-keep list (bank cards and accounts, government IDs, passwords and PINs, medical notes); a person who leaves becomes a FORMER record, not a deleted one. **The build order for Parts 1 and 2, every card Opus xhigh: 3a-v-a → 3a-v-b → 3a-iv → 3b-i → 3b-ii → 5a → 3a-vi → 5b → 5c → 4a → 4c → 3c, then the two extra passes ONCE over all of it** (§10.7, §11.8). **Part 3, "check-in", is agreed and is spec Part 3 §12 (item 16 below)**: a scan at the front desk — the member's pass, a key tag, or staff — a live log, a locked desk page; the member's own tap is switched off. **Part 4, "what a gym sells, and its timetable", is agreed and is spec Part 3 §13 (item 17 below)**: the gym's own membership types (repeating · one time · pack · day pass · trial), a person's membership, classes that repeat onto a calendar, booking with a waitlist (TeamUp's 1-day hand-over), personal training, every number the gym's to change. **Part 5, "money", is agreed (2026-09-22) and is spec Part 3 §14 (item 18 below) and the note at the top of `05-part5-billing.md`**: the app is the gym's cash register and notebook, a payment company is plugged in later by the normal Connect button (Square first, GoCardless second, Razorpay for India; never a key typed by a gym); what people pay US is 2026-09-15's price list in "up to" words, one list worldwide, a gym's trial capped at 200 members, no trial for an individual and one free meal scan a day. **Part 6, "the gym's shared page", is agreed (2026-09-22) and is spec Part 3 §15 (item 19 below)**: Updates with reactions and NO comments, Events, a leaderboard that ranks only checked facts, Challenges, a gym's own plan for a member — with ONE question open for Kd (§15.7). **Part 7, "messages and reports", is agreed (2026-09-22) and is spec Part 3 §16 (items 20 and 21 below)**: a gym's messages go out IN THE APP (an inbox and a phone notification), email only to people with no app, no SMS; eight automatic messages, each a switch; a small Leads list; an At-risk list; reports on members, attendance and — from the gym's own notebook — money. **Part 8, "the phone app, the two folders and the dates", is agreed (2026-09-22): ALL EIGHT PARTS ARE AGREED AND BUILDING MAY BEGIN.** The phone app (`apps/mobile`, empty that day) is one Expo app for both stores, the member's alone, in two versions (Stage 5 below; the note at the top of `06-part6-mobile.md`).

**Two folders, two terminals, two DIFFERENT features at a time** (RULINGS 2026-09-22). Kd says "build the next thing" once in each folder; a terminal takes the first unticked job of ITS folder's list whose needs are met, and if none is, says so rather than taking the other folder's.
- **Folder A — `D:\Projects\ai-home-gym`:** 3a-v-a → 3a-v-b → 3a-iv → 3b-i → 3b-ii → 5a → 3a-vi → 3a-vi-b → 5b-v-a-i → 5b-v-b-i → 5b-v-b-ii → 5b-v-c → 5b-v-d-i → 5b-v-d-ii → 5b-v-d-iii → 5b-v-d-iv (the Members redesign, which takes in 5b-iii and 5b-iii-b and restyles Members) → 5b-iv-a → 5b-iv-b → 5b-vi (once photo storage has merged) → 5c → 4a-i → 4a-ii → 4c → 3c → *the two extra passes over "getting in"* → 16a → 16b-i → 16b-ii → 16c → *passes over check-in* → 17a-i → 17a-ii → 17a-iii → 17c → 17d → 17e-i → 17e-iii-a → 17e-iii-b → **23a-i → 23a-ii → 23b → 23c-i → 23c-ii → 23d → 23d-ii (a gym finds its way, RULINGS 2026-10-07)** → 17e-ii → 17e-v → 17e-vi → 17e-iv-a → 17e-iv-b → 17f → 17g → *passes* → 4e → 18a → 21c-i → 21c-ii → 21c-iii → 16d → 18b → 18c → 18g → 18h → 18i → 18j → 18d → 18k → 18l (these last three once Kd's Square sign-up has worked; passed over until then) → *passes over money* → 3e → Stage 4 item 15. **From 17g on the order is 2026-10-08's (RULINGS that day): the jobs from Kd's two documents, each placed after the jobs it needs. Messages (20a, 20b, 20e, 20f, 20d), notes and tags (5d), Reports (21a, 21b) and staff activity (4d) moved to Folder B the same day, so that each area is whole in one folder.**
- **Folder B — `D:\Projects\ai-home-gym-b`** (a git worktree with its own local database `aihg_b` and Redis number 1, set up 2026-09-22; its `FOLDER.md` has the ports): 17b-i → 17b-ii-a → 17b-ii-b-i → 17b-ii-w → 17b-ii-b-ii-a → 17b-ii-b-ii-b → Stage 3 item 2a (the price list, the 200-member trial, no individual trial, one free scan) → **the console's new look (item 22): R1 → R2 → R3, then R4–R7 each after its Folder A job (R8 is built by Folder A's 5b-v jobs; R9, the front desk, after 16f)** → Stage 3 item 1 (1a–1d: Paddle in its test mode, then Razorpay for India; **Stage 3 item 2f straight after 1d-i**, Kd 2026-09-29) → 20c-vii → Stage 4 item 13 (Kd, 2026-10-02) → 19a-i → 19a-ii → 19a-iii → 19a-iv (after 16b-ii) → 19b → 19c → 19d → Stage 4 items 10, 11 and 9 → Stage 1 item 9 → Stage 4 item 14 (the 6-month rule, before launch) → **Stage 4 item 1 (the site online, with the prices, terms, privacy and refund pages Paddle asks for) and Stage 4 item 4 (photo storage), once the features are built (Kd, RULINGS 2026-10-02)** → Stage 5, the phone app. **The gym's web part is finished FIRST (Kd, RULINGS 2026-10-08): Stage 5 does not start while a gym job on either folder's list is unticked.** **(Replaced 2026-10-12, RULINGS that day: the phone app starts on Kd's own laptop while a borrowed laptop builds the web part; see "Three folders on the borrowed laptop" below.)** **What is left on this list, in order (Kd, RULINGS 2026-10-08, "The new look is built last"): 5d (first, so that it is merged before Folder A's money jobs reach a person's page) → 19d-ii-a → 19d-ii-b → 20a → 21a → 20f-i → 20f-ii → 20b-i → 20b-ii → 20b-iii → 20d-i → 20d-ii → 21b → 21d → 20e → 4d → 19d-iii-a (the challenge form that reads the list; Kd, RULINGS 2026-10-09: *"yes"*) → Stage 4 item 9 → Stage 1 item 9 → Stage 4 item 14 → 19b-iii (once Kd's Cloudflare Stream account exists) → the console's new look, LAST, when every job before it here and every job on Folder A's list that can be built is ticked: R4 → R5 → R6 → R7 → R9 → 19d-iv → Stage 4 items 1 and 4. The words "R4–R7 each after its Folder A job" earlier in this line no longer hold.**
- **Three folders on the borrowed laptop (Kd, RULINGS 2026-10-12; from that day to about 2026-10-17).** Kd's cousin's laptop builds the gym's web part in three folders under `C:\Projects-dhyan`, each with its own `FOLDER.md`, database and ports; while it does, these three lines are what is left of the two lists above, and Kd's own laptop takes no web job (it builds the phone app, Stage 5). **Folder A, money:** 18b → ~~18c~~ (dropped 2026-10-15) → 18g-i → ~~18g-ii~~ (dropped 2026-10-15) → 18m → 18o → 18p (Kd, 2026-10-16) → 18n → 18q (Kd, 2026-10-16) → 18h → 18i → 18j → *the two extra passes over money* → Stage 4 item 15 (with the lawyer's words). **Folder B, messages and reports:** 20d-ii → 21b → 21d-i → 21d-ii → 20e → *item 20's two extra passes*. **Folder C (new):** 16d → 3e-i → 3e-ii → 3e-iii → Stage 4 item 9 → Stage 1 item 9 → Stage 4 item 14 → 4d (moved from Folder B, Kd 2026-10-15; 19d-iii-a, moved with it, was built in web folder 1 instead, PR #285 and #286) → 4b-i → 4b-ii (Kd 2026-10-16, `rulings/2026-10-16-4b-i.md`). Only those five jobs of Folder C moved (16d and 3e from Folder A, the other three from Folder B), so each area stays whole in one folder. **The new look stays LAST** (RULINGS 2026-10-08), when every job above that can be built is ticked, a different page in each folder: Folder A R4 → R7 · Folder B R5 → R9 · Folder C R6. **Not built on that laptop**, because each needs a real account or password and none of Kd's is there: 18d, 18k and 18l (Square), 19b-iii (Cloudflare Stream), Stage 4 items 1 and 4. When the laptop goes back, what is left returns to Kd's own folders in this order. **Moved by Kd on 2026-10-15** (`rulings/2026-10-16-stage1-9b-coach-tables.md`): 20e-ii-b and *item 20's two extra passes* to web folder 2 on Kd's own laptop (`D:\Projects\ai-home-gym-web2`); 19d-iii-a to web folder 1 there; Stage 1 item 9b to Folder B, its last job on the borrowed laptop. **Added by Kd on 2026-10-16** (`rulings/2026-10-16-stage3-2b-trial-person.md`): Folder B then builds Stage 3 item 2, the free-trial rules, 2b → 2d → 2c → 2e (the web half of 2c only), then the new look (R5 → R9) as before; the laptop's return date is no limit.
- **Two web folders on Kd's own laptop, from 2026-10-16** (Kd, `rulings/2026-10-16-borrowed-laptop-back.md`). The borrowed laptop went back that day, for good; the three lines above are finished here, each area whole in one folder, the new look still last. **Web folder 1** (database `aihg_web1`), after its own 5e-ii: 18n (built, PR #298; Kd's click-through and the review left) → 5f → 5f-ii → 5f-iii → 18q → 18h-i → 18h-ii → 18i → 18j → 18d-i → 5f-iv → 18d-ii → 18d-iii → 18d-iv → 18k → 18l (Kd's Square sign-up worked 2026-10-19) → *the two extra passes over money* → Stage 4 item 15 → **the second look (item 22, Kd 2026-10-18): V1 → V2a → V2b → V3a → V3b → V4a → V4b → V5 → V6**. **Web folder 2** (`D:\Projects\ai-home-gym-web2`, database `aihg_web2`), after its own 20g: ~~2d~~ (merged, PR #297) → ~~2d-ii~~ (merged, PR #301) → ~~2c~~ (merged, PR #302) → ~~2e-i~~ (merged, PR #305) → ~~2e-ii~~ (merged, PR #308) → ~~*the two extra passes over the free trial*~~ (2h, merged, PR #310) → 4b-ii → 4b-iii → *the two extra passes over 4b* → 19b-iii (once Kd's Cloudflare Stream account exists) → **the second look: V7 → V8 → V9a → V9b → V10 → V11**, each once V1 has merged → Stage 4 items 1 and 4.
- **The money plan of 2026-10-22** (Kd: *"yes to whole roadmap with split"*; `rulings/2026-10-21-money-plan.md`, spec Part 3 §14.8; first launch India, the US and Canada). **Web folder 1** next: 18d-vi → 18r → 18d-iii → 18d-iii-c → 18d-iii-b → 18d-iv → 18k → 18l (these two once web folder 2 has merged 18u and 18v) → *the two extra passes over money* → Stage 4 item 15 → V1 to V6. **Web folder 2** next: Stage 4 item 16 (S1) → item 17 (S2) → 18t → 18x → 18y → 18z → 17i → 17i-ii → 18u-i → 18u-ii-a → 18u-ii-b → Stage 4 item 18 (live updates; Kd, 2026-10-24) → 18u-iii → 18u-iv → 18v → 18w → 18f, then V7 to V11 and Stage 4 items 1 and 4 as before, with item 19 (the real site under heavy load) straight after item 1.
- **One web folder on a second laptop, from 2026-10-26** (Kd, `rulings/2026-10-26-one-web-folder.md`): web folders 1 and 2 take no more jobs; what is left of both their lists above is built in ONE folder on a second laptop (12 GB, a Pentium of 2015, a hard disk), one job at a time, each list's own order kept and nothing dropped: 18d-iii-b-ii-b-ii-b → 18d-iii-b-ii-c → 18d-iii-b-iii (a planning job; Kd, 2026-10-29) → 18d-iii-b-v (Square Point of Sale taken out; Kd, 2026-10-30) → 18d-iv → 18d-vi-c → 18d-vii (it waits for Stage 5 item 20's saving their card) → 18u-iii → 18u-iv → 18v (18b-iv straight after 18v-ii-a; Kd, 2026-11-04) → 18b-v → 24a (moved up after 18b-v-b; Kd, 2026-11-05: feature folder 2's 31g waits for it) → 18w → 18k (5e-iii straight after 18k-iii-b; Kd, 2026-11-07) → 18l → 18f (once Razorpay accepts Kd's sign-up; passed over until then) → *the two extra passes over money* → V0-a → V0-b → V0-c → V1 → V2a → V2b → V3a → V3b → V4a → V4b → V5 → V6 → V7 → V8 → V9a → V9b → V10 → V11 → Stage 4 item 15 (after the second look; Kd, 2026-11-15) → ~~Stage 4 item 1~~ (moved to feature folder 1's 21a, Kd 2026-11-07) → item 19 → 18d-v → item 4 → 5b-vi (it waits for photo storage, and had fallen off both lists) → 24b → 24c (Kd, 2026-11-03; 24b and 24c wait for their phone items). A job line below that says "Web folder 1" or "Web folder 2" is this folder's. **Next, after the job it has open: Stage 2 item 14a, the admin page's base (Kd, 2026-11-07), in two (14a-i, then 14a-ii; Kd, 2026-11-08), before Stage 5's closed test (21d).** **NEXT in the web folder (Kd, 2026-12-08, `rulings/2026-12-08-q-join-page-and-card.md`: item 29 first, then item 28): Q1 → Q2 → Q3 → Q9 (Q9-a, then Q9-b) → Q10 → Q11 (with Q12) (Kd, 2026-12-09, `rulings/2026-12-09-q3.md`) → Q4 (with Q5; it waits for the website's final address; the jobs after it go ahead until then) → Q6 → Q7 (with M11) → Q8 (after 18f); then 28a → 28b (with 28c). Five places joined on 2026-12-11, nothing dropped (Kd, `rulings/2026-12-11-web-jobs-joined.md`). "Build the next thing" there takes the first of these not ticked whose needs are met.**
- **Two web folders on the second laptop, from 2026-12-12** (Kd, `rulings/2026-12-12-two-web-folders.md`): the web folder (`C:\Projects\ai-home-gym`) keeps the website and payments, Q4 (with Q5) → Q6 → Q7 (with M11) → Q8 (after 18f), Q13-a to Q13-d when Kd names them, then the rest of the line above; THE SECOND WEB FOLDER (`C:\Projects\ai-home-gym-2`, its own database, Redis number and addresses) builds messages, invitations and plans, 28a → 28b (with 28c) → 14e-ii → 24b, item 28 now beside item 29, not after it. Heavy steps take turns between the two (`C:\Projects\tools\turn.ps1`), the folder that merges second mends a clash, and a job line below that says "Web folder 1" or "Web folder 2" is the web folder's, never the second web folder's. **Since 2026-12-25** (Kd, `rulings/2026-12-25-web-jobs-plan.md`): the web folder takes item 30 (30a → 30b → 30d) next after the job it has open; the second web folder takes item 31 (31a → 31b → 31c) next after the job it has open, then item 32 (32a → 32b → 32c → 32d). **Since 2026-12-27** (Kd, `rulings/2026-12-27-screen-sweep.md`): the web folder takes item 33 next, all of it (33a → 33h), then 17j, then 30d and the rest of its list as it stood.
- **Four folders on Kd's own laptop (Kd, RULINGS 2026-10-12).** While the borrowed laptop builds the web, Kd's own laptop builds the phone app and the exercises, three folders running at a time since 2026-10-26 (`rulings/2026-10-26-three-phone-folders.md`; two before): **feature folders 1 and 2** (`D:\Projects\ai-home-gym`, `D:\Projects\ai-home-gym-b`) and **exercise folders 1 and 2** (`D:\Projects\ai-home-gym-ex1`, `D:\Projects\ai-home-gym-ex2`). Their four lists are in Stage 5, and no member screen is built for the browser there. Since the borrowed laptop went back (2026-10-16), the web was built beside them in web folders 1 and 2, and since 2026-10-26 on a second laptop (the lines above).
- **Rules between the folders:** records (RULINGS, this file, HANDOFF) are written on the job's own branch, each job touching only its own lines; jobs merge ONE at a time, and the one that merges second first takes `master` in, re-runs its checks, and — if both added a migration — renames its own to the next free number and re-stamps its journal entry, because Drizzle applies migrations in the journal's time order and would skip an older-stamped one on a database that has already moved past it. **Since 2026-10-13** (the ruling of that day, `rulings/`): a job writes its rulings and its handoff in files of its own (`rulings/`, `handoff/`), and what a job does when another folder merges first is CLAUDE.md §2.7.
- **The chat's estimates, agreed as the working plan, never a promise:** a gym's first day on the web (Folder A through 16c) about 29–30 September · the whole gym side about 8–10 October · the phone app's first version with testers about 20–24 October · in the stores late October to early November.

1. **The leaderboard**, on active days.
   - 1a. [ ] **"An active day"**, the shared definition as code (server and `packages/shared`; RULINGS 2026-09-17): a visit from any source, or a workout in the app — a workout counts on its own, visits count when a source exists, and the gym sees which. Read by the leaderboard, "slipping away" and the cheer; the streak already counts both. The visit tiles show visits only where a source exists and say so otherwise. No screen; ticked on merge.
   - 1b. ~~Gym leaderboard (R1–R18 of 2026-09-07): one ranked list, filters, member's My Gyms view, goal points, greyed opt-out, info symbol saying what counted.~~ **Re-planned 2026-09-22 as item 19a**: tabs that each rank one checked fact, on the gym's shared page; the greyed opt-out and the info symbol stand, the goal points go.
2. ~~"Slipping away" web half — its quiet window counted in active days (1a), not days marked present — + message expiry after 7 days (server half is built, unreviewed; re-pointed at 1a).~~ **Re-planned 2026-09-22 as item 20d (At risk) and item 20a (the inbox's pinned note).**
3. **The member list, server half** — split 2026-09-17 into three parts, designed together and built back to back after Stage 1's food leftovers (7a-iv-b-ii, 7a-iv-c, 7a-iv-d; RULINGS 2026-09-17), with item 5 right after them. Kd approved the plan the same day.
   - **Planned in full on 2026-09-19** (a Fable terminal, no code; RULINGS the same day): the whole design is spec Part 3 §9, which every job below reads first; Kd's flow of that day (each person's status in the gym's own word, nobody emailed until staff press Invite, one upload for every kind of gym) is in §9 and RULINGS. Every part: **Opus xhigh**.
   - 3a-i. [x] **Opening a member file safely** (§9.4) — merged 2026-09-20 (PR #85).
   - 3a-ii. [x] **Understanding the file** (§9.5) — merged 2026-09-20 (PR #86).
   - 3a-ii-b. [ ] **Check the word lists already shipped, allergens first** (Kd, RULINGS 2026-09-20, *"yes"*). **MOVED BEHIND THE MEMBER LIST, 2026-09-20 (RULINGS): it is a nutrition card and this is the gym-file feature half-built, so it runs after item 5's screen, not between 3a-ii and 3a-iii.** Its first finding is already known and needs no chat: there IS no allergen list — Kd struck allergen tags and the allergy question on 2026-09-09, and the photo and portion word lists of August were replaced on 2026-09-16 by the model filling a fixed form. What is left to sweep is the DIET rule (is this food vegetarian, does it have eggs, is it vegan), which is the nearest health answer the app still makes from a list of words, and USDA's own portion text; both USDA releases are already cached on Kd's machine, so the outside cases cost nothing. One chat, no redesign: for each rule that decides something about a person from a list of words — the allergen list first, since a missed allergen is a health answer, then the photo and portion word lists that took three rounds of patches in August — get real cases from OUTSIDE the code (a real label's wording, a real product's words), test against them including what the list has never heard of, and report what it finds. Anything it finds is its own card; this one measures and reports. Before 3a-iii.
   - 3a-iii. **The list on the server** (§9.6–9.9). **Split 2026-09-20 into two halves, built back to back**: 3a-iii-a and 3a-iii-b below.
     - 3a-iii-a. [x] **Send in the file and see what it would do** (§9.6, §9.7, §9.9) — merged 2026-09-21 (PR #87).
     - 3a-iii-b. [x] **Press Confirm** (§9.7, §9.8, §9.9) — merged 2026-09-21 (PR #88).
   - 3a-v. **The wider record** (RULINGS 2026-09-21, Part 2 of the re-plan; spec §11) — built BEFORE 3a-iv, so that card is written once, in two pull requests back to back, both Opus xhigh.
     - 3a-v-a. [x] **Reading the wider row** (§11.1–11.3) — merged 2026-09-22 (PR #90).
     - 3a-v-b. [x] **Keeping it** (§11.1, 11.4, 11.5) — merged 2026-09-22 (PR #92).
   - 3a-iv. [x] **Keeping the list by hand** (§9.9, §11.6) — merged 2026-09-23 (PR #95).
   - 3a-vi. [x] **The same person next month** (§11.4) — merged 2026-09-25 (PR #108).
   - 3a-vi-b. [x] **An app member follows their record** (§11.4) — merged 2026-09-25 (PR #111).
   - 3a. *(The line as first written, 2026-09-17; built as 3a-i to 3a-iv.)* **The list itself, server only.**
   - 3b. **The invites** (two cards since 2026-09-21: 3b-i and 3b-ii, at the end of this line). Each new person on the list is emailed once, "you're a member of {gym} — get the app", with an unsubscribe link, from an address of its own so a stale list can never get sign-in codes blocked (a one-time domain setting for Kd); an invited person who signs in with that email joins. One email per invite (Resend: free 100 a day; Pro $20 a month for 50,000, read 2026-09-17). Its plan asks Kd whether that person joins with one tap or none. **Planned 2026-09-19 (spec Part 3 §9.12; Opus xhigh). AMENDED the same day on Kd's words (RULINGS 2026-09-19): nothing is sent when a list is confirmed — staff press Invite, for everyone or for the status words they tick, and the button says how many it will reach before it sends; adding one person by hand offers "Add and invite"; a person joins by signing in with their address only where the gym INVITED that address (being on the list is not enough — a gym that invited its Active members has not said yes to the rest), everyone else uses the code; its plan asks Kd whether staff may send again to ONE person who asks.** One email per person per gym EVER and no reminders; a record keyed by a hash of the address, so a broken export then a good one emails nobody twice; unsubscribes per gym, hard bounces for every gym; a queue with a first batch of 50, daily caps, a stop at 2 % bounces, one cap for the whole platform; the message fixed, only the gym's name in it; the join link is not a key — joining needs a sign-in with that address; the gym's postal address in the footer (a new Settings field; US and Canadian law want it). **The email provider's limits (Resend's rules, read 2026-09-19: an account can be closed "without warning" past 4 % bounces or 0.08 % complaints, and sign-in codes use the same account) are met the standard way and no other (RULINGS 2026-09-19 — a second account and asking Resend's permission were refused by Kd as invented and uncertain; struck):** invites from a sub-domain of their own; every address checked before it is emailed; small batches; a gym's sending stopped when its bounces pass 2 %; a dead address never emailed twice; one-click unsubscribe; and the join link can also be copied and shared by the gym itself (spec §4.3's Invite sheet). The email sender already sits behind one swap point, so moving to another provider is a settings change. Recommended for "one tap or none": ONE tap, on a screen showing what the gym can see. **AMENDED 2026-09-21 (RULINGS; spec §10.2) and split in two, built back to back:** "everyone else uses the code" is struck — there is no code; ONE tap is settled; staff MAY send one person's invitation again when that person asks, never in bulk.
     - 3b-i. **Press Invite** (§9.12): split 2026-09-23 in two, built back to back (the line as first written is in `archive/records/ROADMAP-stories.md`).
       - 3b-i-a. [x] **Press Invite, and the email goes** — merged 2026-09-23 (PR #98).
       - 3b-i-b. [x] **What comes back** — merged 2026-09-23 (PR #100).
     - 3b-ii. **Join by invitation** (§10.2): split 2026-09-23 in two, built back to back (the line as first written is in `archive/records/ROADMAP-stories.md`).
       - 3b-ii-a. [x] **Join** — merged 2026-09-24 (PR #102).
       - 3b-ii-b. [x] **Not me, and the edges** — merged 2026-09-24 (PR #104).
     - 3b-iii. [ ] **Change email** (RULINGS 2026-09-23, E): in Settings, proved by a code sent to the new address; memberships and workouts stay with the account. It also clears a name that is only the OLD address's first part, which the leaderboard would otherwise print (19a-i round one, L2). Its place in Folder A's order is Kd's.
   - 3c. [x] **Join codes switched off** — merged 2026-10-02 (PR #152).
   - 3d. [x] **The two extra passes' fixes** over "getting in" — merged 2026-10-02 (PR #154).
   - 3e. **A gym's waiver, signed in the app** (RULINGS 2026-10-08; spec Part 3 §10.10): split 2026-10-13 in two, built back to back (the line as first written is in `handoff/2026-10-13-3e-i.md`). The words are the gym's, never ours.
     - 3e-i. [x] **The gym writes it, and people sign in the app** — merged 2026-10-13 (PR #239).
     - 3e-ii. [x] **Signed at the desk, and who has not signed** — merged 2026-10-14 (PR #262).
     - 3e-iii. [x] **A signed waiver is removed six years after its person is gone** — merged 2026-10-14 (PR #265).
   - ~~3c. **The code admits at once**~~ **(STRUCK 2026-09-21, never built)**; its plan of 2026-09-19 (spec Part 3 §9.13) went with it.
   - The line as Kd ruled it (RULINGS 2026-09-17): a roster upload that reconciles, invitations by email, and a code that admits at once — the code part reversed 2026-09-21; the rest is the lines above.
4. **Staff, seats and the gym's own details** (split 2026-09-21; 4a and 4c are Part 1 of the re-plan and are built right after item 5, RULINGS 2026-09-21).
   - 4a. **Staff are invited by email** (spec §10.3; the first test: a stranger accepting somebody else's staff invitation). Split in two jobs 2026-10-01 (too big for one terminal):
     - 4a-i. [x] **Invite, the email, Accept** — merged 2026-10-01 (PR #145).
     - 4a-ii. [x] **Send again, removing staff from the app, and a Staff tab on Members** — merged 2026-10-01 (PR #147).
   - 4b. **Co-owners, and a gym handed to another owner** (split 2026-10-16, `rulings/2026-10-16-4b-i.md`; a gym's name, city and time zone could already be changed).
     - 4b-i. [x] **Co-owners** — merged 2026-10-16 (PR #296).
     - 4b-ii. [x] **The owner hands the gym to a co-owner, who accepts** — merged 2026-10-17 (PR #312).
     - 4b-iii. **A paid gym handed over**: who pays moves at Paddle or Razorpay (split 2026-10-18 by provider, `rulings/2026-10-18-4b-iii-a.md`).
      - 4b-iii-a. [x] **A gym paying through Paddle handed over** — merged 2026-10-19 (PR #316).
      - 4b-iii-b. [x] **A gym paying through Razorpay handed over** — merged 2026-10-20 (PR #318).
     - 4b-iv. [x] **A plan set to end is reminded** — merged 2026-10-20 (PR #320).
     - 4b-v. [x] **The two extra passes' fixes** — merged 2026-10-20 (PR #323).
     - 4b-vi. **A new owner chooses their plan before the handed-over plan ends** (Kd, 2026-10-20, `rulings/2026-10-20-1g.md`): it starts the day the old plan stops, so the members never drop to the free app between the two. Split 2026-10-21 by provider, as 4b-iii was.
      - 4b-vi-a. [x] **Through Paddle** — merged 2026-10-21 (PR #327).
      - 4b-vi-b. [x] **Through Razorpay** — merged 2026-10-21 (PR #329).
   - 4c. [x] **A seat is a person using the member app — the owner and staff too** — merged 2026-10-01 (PR #150).
   - 4d. [x] **Staff activity** — merged 2026-10-16 (PR #283).
   - 4e. [x] **A studio's coach sees the client list** — merged 2026-10-10 (PR #213).
5. [ ] **The member list, screen half**: the upload's result lands on the Members screen ("12 new, invited · 3 no longer on your list — remove all? · 2 joined by code, not on your list"), with last active, streak, search, CSV export; notify members when confirmed or removed. Planned with 3, built right after it. **Planned 2026-09-19 (spec Part 3 §9.14; Opus xhigh — it holds remove-all and the export):** the list shows the gym's own status words as filter chips with their counts ("Active 312 · Expired 88"), and ONE Invite button that always says who it will reach ("Invite 214 people") and afterwards who was skipped and why; "Add" and "Add and invite" for a walk-in; "Put on the list" on an app member who is not on it; the same words and join link to copy, for a gym that would rather send the invite itself; the result line reads "12 new", not "12 new, invited" (a confirm sends nothing, RULINGS 2026-09-19); the preview is phone-first — counts in words, each opening its names, every column with samples and a dropdown to correct the guess, the file's warnings in plain words; a large change shows its numbers and asks for a typed confirmation; remove-all shows the names before it asks; the export guards names against spreadsheet formulas without breaking a `+44…` phone; and staff may PASTE rows copied from a spreadsheet instead of uploading a file (Kd, 2026-09-20) — the clipboard's tab-separated text goes in as the upload's bytes, so the server needs nothing new. **One line to Kd in its plan:** the words of the tick a gym makes before uploading ("I'm allowed to share this list and have my members emailed") — his and the lawyer's. **AMENDED 2026-09-21 (RULINGS; spec §10):** two pull requests — **5a** upload or paste, the preview, confirm · **5b** the list with its status chips, Invite, one person's invitation sent again, add · change · take off, the export. Nobody joins by code any more, so "2 joined by code, not on your list" leaves the result line; an entry reads invited · joined · declined · waiting for a place; and this screen takes the place of the console's code cards as the way a gym brings people in. Part 2 of the re-plan (the member record) will add to what a row holds before 5b is built. **From 3b-i-a:** 5b also puts the gym's postal address box in Settings (a gym without one cannot invite; the server keeps it since 3b-i-a) and shows each email's reason when it did not go. **From 5a (RULINGS 2026-09-24):** Invite and Send again skip anyone the list's date of birth says is under 18, and say how many.
   - 5a. [x] **Import members** (upload or paste, review, import) — merged 2026-09-24 (PR #106).
   - 5b. **The list itself** — split 2026-09-25 in three, built back to back, and 5b-iv added the same day (RULINGS 2026-09-25).
     - 5b-i. [x] **See and keep your list** — merged 2026-09-25 (PR #113).
     - 5b-ii. [x] **Invite from the list** — merged 2026-09-25 (PR #115).
     - 5b-iii. [ ] **Remove by status, and the export**: "Remove 88 people marked Cancelled" (RULINGS 2026-09-23), the CSV export, members told when removed. **Paused 2026-09-26** (PR #121, a draft): 5b-v redraws its screens; its server parts are reused. **Folded into 5b-v-a and 5b-v-b** (spec §18.10): its server parts move there; PR #121 is closed unmerged once 5b-v-b has taken the last.
     - 5b-iii-b. **Who left, one by one** (RULINGS 2026-09-26): the import's "5 members aren't in this file" asks per person (each "Left" or "Still a member", with Select all and the Filter's words), not one answer for everybody. Built as 5b-v-d.
     - 5b-v. **Members, redesigned** (RULINGS 2026-09-26): planned 2026-09-27 (spec §18, 17 drawings in `docs/design/console/pages`): one list, ten App words, tick boxes and one action bar, boxes that name who changes. Four jobs, each Opus xhigh with its review round, in this order:
       - 5b-v-a. **The one list** (§18.2–18.4), split 2026-09-27 in two (spec §18.10); today's buttons kept until 5b-v-b.
         - 5b-v-a-i. [x] **The list, clean as Leads** — merged 2026-09-28 (PR #123).
         - ~~5b-v-a-ii. **One list**~~ **Not built (Kd, RULINGS 2026-09-28)**: the two tabs stay, "Using the app" renamed "In the app" in 5b-v-b-i.
       - 5b-v-b. **Select and act** (§18.5–18.6), split 2026-09-28 in two:
         - 5b-v-b-i. [x] **Tick boxes, Invite and Download CSV** — merged 2026-09-28 (PR #126).
         - 5b-v-b-ii. [x] **Remove on the people selected** — merged 2026-09-28 (PR #127).
       - 5b-v-c. [x] **A person's page** — merged 2026-09-28 (PR #129).
       - 5b-v-d. **Import, who has left** (§18.8, was 5b-iii-b), split 2026-09-28 in two:
        - 5b-v-d-i. [x] **Who has left, on the card as it was** — merged 2026-09-29 (PR #131).
        - 5b-v-d-ii. [x] **Upload and Review restyled** — merged 2026-09-29 (PR #133).
        - 5b-v-d-iii. [x] **Each warning says which rows** — merged 2026-09-29 (PR #135).
        - 5b-v-d-iv. [x] **Import problems stay marked on the person** — merged 2026-09-30 (PR #137).
     - 5b-iv. **Possible duplicates** (RULINGS 2026-09-25, 2026-09-30), split 2026-09-30 in two:
      - 5b-iv-a. [x] **The Review page of pairs** — merged 2026-09-30 (PR #138).
      - 5b-iv-b. [x] **The warning when adding** — merged 2026-09-30 (PR #141).
     - 5b-vi. [ ] **Member photos** (Kd, RULINGS 2026-09-28): the photo a member adds in the app, small and round on each Members row and on their page, initials when there is none; only their own gym's staff see it, and not after they leave. Needs Stage 4 item 4 (photo storage); the check-in screen (16a) shows it once both are built.
   - 5c. [x] **Which software is your list in?** — merged 2026-10-01 (PR #143).
   - 5d. **Staff notes and tags** (Kd, RULINGS 2026-10-08; spec §18.13), split 2026-10-08 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 5d-i. [x] **Notes and tags on a person's page** — merged 2026-10-08 (PR #196).
     - 5d-ii. [x] **Tags on the Members list** — merged 2026-10-09 (PR #199).
     - 5d-iii. [x] **The two extra passes' fixes** over notes and tags — merged 2026-10-09 (PR #201).
   - 5e. **The app numbers members itself** (Kd, 2026-10-15; built in web folder 1, Kd 2026-10-16), split 2026-10-16 in two (the line as first written is in `handoff/2026-10-16-5e-i.md`):
     - 5e-i. [x] **Add member numbers people** — merged 2026-10-16 (PR #288).
     - 5e-ii. [x] **An import's numbers** — merged 2026-10-16 (PR #292).
     - 5e-iii. [x] **Delete permanently takes them out of the gym's app too** — merged 2026-11-07 (PR #497).
   - 5f. [x] **Five kinds of business at sign-up** — merged 2026-10-16 (PR #300).
   - 5f-ii. [x] **Personal training and Gym days in each kind's words** — merged 2026-10-17 (PR #303).
   - 5f-iii. [x] **Every other gym sentence in each kind's words** — merged 2026-10-17 (PR #304).
   - 5f-iv. [x] **Each kind called by its own name** — merged 2026-10-20 (PR #321).
6. [ ] Gym profile page for members; ~~gym announcements feed~~ (**item 19b since 2026-09-22**); gym greeting and branding on the member home.
7. [ ] Member-to-coach / gym messaging. **2026-09-22: no private chat now** (RULINGS that day: reactions, no comments, no private chat — it needs far more safety work); a gym talks to its members on the shared page (item 19) and by the messages of Part 7.
8. ~~Classes, schedules and booking (the largest gym item).~~ **Planned 2026-09-21 as item 17 (17b–17f).**
9. [ ] Gyms set their own prices, offers and promos; gyms sell products to members. **2026-09-21: the prices are item 17a's membership types; offers, promos and selling products at the desk are Part 5 of the re-plan (money).**
10. ~~Coach-authored workout and diet plans for a named member; coach videos (20 per gym, 1 minute). A gym's diet plan adds **Gym's plan** to the rings' switch (7a-iv-e; RULINGS 2026-09-17).~~ **Re-planned 2026-09-22: the plans are item 19e, the videos are item 19b's.**
11. [ ] ~~Photo sharing to the gym (one-week life, reactions only, report-and-remove)~~ (**item 19b since 2026-09-22**), the photo/stats editor.
12. [ ] ~~Reports section~~ (**item 21 since 2026-09-22**); billing section buttons; the seat cap re-counted (**by 4c's rule since 2026-09-21**); the two sweeps run in production configuration.
13. ~~The invite card~~ — **moved to Stage 5 item 7** the same day it was planned (Kd, 2026-09-13); the emailed invitation (items 3 and 5) is the main path instead.
14. **Kd's admin panel** (split 2026-11-07, Kd: its base before Google's closed test, Stage 5 item 21d; `rulings/2026-11-07-21-closed-test-early.md` keeps the line as first written). **More control, planned 2026-12-29** (Kd, `rulings/2026-12-29-14-admin-control-plan.md`; `handoff/2026-12-29-14-admin-control-plan.md` before any plan): 14c to 14f, and 14b, are built in feature folder 2 (Kd: *"it will be built here"*), in the order 14c → 14d → 14e → 14b → 14f, before the stores' release and before a business is given the console. The web folders take no job on the admin page.
    - 14a. **The admin page's base** (split 2026-11-08 in two; Kd: no tester plan, he sets each person's own numbers; `rulings/2026-11-08-14a-i.md` keeps the line as first written).
      - 14a-i. [x] **The people and their numbers, at their own door** — merged 2026-11-08 (PR #501).
      - 14a-ii. [x] **Each person's days** — merged 2026-11-08 (PR #504); the two extra passes over all of 14a done, merged 2026-11-08 (PR #506).
      - 14a-iii. [x] **What each person used on a day** — merged 2026-11-17 (PR #575).
    - 14b. [ ] **The "have a look" warnings** (Stage 3 item 2e-ii), newest first, and Kd clears one (Kd, 2026-10-17); read in the worker or from a cache, never inside a request (about 150 ms of the server's own time a read at 20,000 gyms; 2h, security L5). Last, as before. **With it since 2026-12-29: Close a business and open it again** (its owners are emailed; `handoff/2026-12-29-14-admin-control-plan.md`). Feature folder 2, after 14e. Risky; Opus xhigh.
    - 14c. [x] **How each person has the app; KWAZO Pro is only bought** — merged 2026-12-29 (PR #937).
    - 14d. [x] **Businesses and their plans, and free trial codes** — merged 2026-12-29 (PR #944).
    - 14e. [ ] **Block a person**: Kd blocks somebody abusive, who is signed out everywhere and let in by no way of signing in until he unblocks them; the phone and the website say so in one line. After 14d. Risky; Opus xhigh. If the online server runs 14c by then, its migration also drops the empty `usage_limits` (`handoff/2026-12-29-14d.md`).
    - 14f. [ ] **The two extra passes over 14c, 14d, 14e and 14b**, once, before the stores' release and before a business is given the console.
15. [ ] **Gym management features** (Kd, RULINGS 2026-09-19: *"it will be a management app but the management feature we will built later"*). What a gym runs its members with: plans, fees, start, renewal and expiry dates, payments and who has paid, reminders. The member list (items 3 and 5) is its first piece and already serves a gym with no other software; this line adds the rest. Not planned yet: a Fable planning chat first, which also settles with Kd where it sits in the order and how it meets Stage 3 item 3 (the gym marks a member paid) and Stage 2 items 8 and 9 (classes; the gym's own prices). The upload then learns those columns (spec Part 3 §9.11). **2026-09-21: the upload learns them NOW** — the file's membership type, dates and payment-status word are kept by 3a-v (Part 2 of the re-plan, spec §11); what is left of this line — plans as things a gym sells, taking payments, reminders — is planned in Parts 4, 5 and 7.

16. **Check-in at the front desk** (RULINGS 2026-09-21, Part 3 of the re-plan; spec Part 3 §12). After 3a-v-b — a visit hangs on the durable member record. Every card Opus xhigh; the two extra passes run once over 16a–16c before any gym uses it.
   - 16a. [x] **The scan, on the server** — merged 2026-10-02 (PR #155).
   - 16b-i. [x] **The front desk** — merged 2026-10-02 (PR #157).
   - 16b-ii. [x] **Staff check-in and the live log** — merged 2026-10-03 (PR #159).
   - 16c. [x] **The member's side** — merged 2026-10-03 (PR #161).
   - 16d. [x] **Who can check in** — merged 2026-10-13 (PR #230).
   - 16e. [x] **The two extra passes' fixes** over check-in — merged 2026-10-03 (PR #162).
   - 16f. [x] **The desk reads a pass in poor light, and has a sound for each answer** — merged 2026-10-04 (PR #164).

17. **What a gym sells, and its timetable** (RULINGS 2026-09-21, Part 4 of the re-plan; spec Part 3 §13) — items 8 and 9's prices, planned; "the largest gym item". Every card Opus xhigh; every number a starting value the gym can change; the two extra passes run once over 17a–17f.
   - 17a. **Membership types, and a person's membership** (§13.1–13.2), split 2026-10-04 in three (the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 17a-i. [x] **The gym's price list** — merged 2026-10-04 (PR #166).
     - 17a-ii. [x] **A person's membership** — merged 2026-10-04 (PR #168).
     - 17a-iii. [x] **A file's word linked to a type** — merged 2026-10-05 (PR #171).
   - 17b. **Classes and the calendar** — split into two 2026-09-22 (the whole line was three tables, the repeat rule, a nightly worker and a calendar screen: more than one terminal and more than a reviewable diff). Needs nothing from the member list, so it is built BESIDE it, in Folder B.
     - 17b-i. [x] **What a gym runs, and when it repeats** — merged 2026-09-22 (PR #91).
     - 17b-ii. **A repeat's own coach and places, the week view, and changing one day.** Split in two 2026-09-22 (three parts in one line: the fields, a week calendar and single-day changes).
       - 17b-ii-a. [x] **A repeat carries its own coach, places and length** — merged 2026-09-22 (PR #93).
       - 17b-ii-b. **The week view, changing one day, and changing every repeat at once.** Split in two 2026-09-23 (a week calendar, one-day changes, "this day and later" and the bulk edit are more than one terminal).
         - 17b-ii-b-i. [x] **The week view, and one day changed or cancelled** — merged 2026-09-23 (PR #94).
         - 17b-ii-w. [x] **The Classes screen in a gym's own words** — merged 2026-09-23 (PR #96).
         - 17b-ii-b-ii. **This day and later, and every time slot of one class at once.** Split in two 2026-09-23 (a move from a date, the Calendar's "This and future classes" and a bulk edit are more than one terminal).
           - 17b-ii-b-ii-a. [x] **Change a time slot from a date** — merged 2026-09-23 (PR #97).
           - 17b-ii-b-ii-b. [x] **Edit all time slots of a class at once** — merged 2026-09-23 (PR #99).
   - 17c. **Booking and the waitlist, on the server** (§13.4), split 2026-10-05 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 17c-i. [x] **Book, Cancel, the waitlist and Claim** — merged 2026-10-05 (PR #173).
     - 17c-ii. **Bookings when things change, the settings and the emails**, split 2026-10-05 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
       - 17c-ii-a. [x] **Bookings when things change, and the settings** — merged 2026-10-05 (PR #175).
       - 17c-ii-b. ~~**The emails**: booked · moved in · a place is free · class cancelled or moved.~~ **Not built (Kd, RULINGS 2026-10-05)**: members are told in the app, with the inbox (20a) and the phone app's notifications; the box keeps "the app doesn't tell them yet" until then.
     - 17c-iii. [x] **Who is booked, on the Calendar** — merged 2026-10-06 (PR #179).
   - 17d. [x] **The member's side** — merged 2026-10-05 (PR #177).
   - 17e. **Personal training** (§13.5), split 2026-10-06 in four (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`). **Built in this order, the staff side first (Kd, RULINGS 2026-10-06): 17e-i → 17e-iii (a, then b) → 17e-ii → 17e-iv.**
     - 17e-i. [x] **Trainers' hours, and staff book a session** — merged 2026-10-06 (PR #181).
     - 17e-ii. [x] **The member books and cancels their own** — merged 2026-10-08 (PR #197).
     - 17e-iii. **Classes and sessions agree both ways, and a trainer's time off** (Kd, RULINGS 2026-10-06; straight after 17e-i), split 2026-10-06 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
       - 17e-iii-a. [x] **The Classes page asks first** — merged 2026-10-06 (PR #184).
       - 17e-iii-b. [x] **A trainer's time off** — merged 2026-10-06 (PR #185).
     - 17e-v. [x] **A limit on personal training sessions on a membership** — merged 2026-10-08 (PR #198).
     - 17e-vi. [x] **Personal training's own booking rules** — merged 2026-10-09 (PR #200).
     - 17e-iv. **Sessions when people change**, split 2026-10-09 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
       - 17e-iv-a. [x] **Sessions when a person leaves** — merged 2026-10-09 (PR #202).
       - 17e-iv-b. [x] **A trainer leaves the staff, and came or no-show** — merged 2026-10-09 (PR #203).
   - 17f. [x] **Check-in meets bookings** — merged 2026-10-09 (PR #206).
   - 17g. [x] **Online classes, and staff take one person off a class** — merged 2026-10-09 (PR #208).
   - 17h. [x] **The two extra passes' fixes** over what a gym sells — merged 2026-10-10 (PR #212).
   - 17i. [x] **Stop new bookings while a payment is overdue** — merged 2026-10-23 (PR #343).
   - 17i-ii. [x] **The Members list says Overdue** — merged 2026-10-23 (PR #346).
   - 17j. [ ] **Staff book a member into a class** (Kd, 2026-12-27, `rulings/2026-12-27-screen-sweep.md`): "Book a member" on a class session, as personal training has, for somebody who phones or is at the desk. Not planned yet. The web folder, after item 33.
18. **Money between a member and their gym** (RULINGS 2026-09-22, Part 5 of the re-plan; spec Part 3 §14) — it takes in Stage 3 item 3 and what is left of item 9. The app never holds the money and takes no part of it. Every card Opus xhigh.
   - 18a. **The notebook** (§14.2), split 2026-10-10 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 18a-i. [x] **Bills and payments on a person's page** — merged 2026-10-10 (PR #215).
     - 18a-ii. [x] **Cancel a bill, note a refund, and the Members list's Payment reads the bills** — merged 2026-10-11 (PR #218).
   - 18b. **The register** (§14.3), split 2026-10-12 in three (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`). In Folder A's list "18b" is 18b-i → 18b-ii-a → 18b-ii-b → 18b-iii.
     - 18b-i. [x] **The Sell page: products, a sale, tax on products, today's takings** — merged 2026-10-13 (PR #228).
     - 18b-ii. **Discounts and promo codes**, split 2026-10-13 in two (too big for one terminal; the line as first written is in `handoff/2026-10-13-18b-ii-a.md`):
       - 18b-ii-a. [x] **Discounts and promo codes on products** — merged 2026-10-13 (PR #244).
       - 18b-ii-b. [x] **The same discounts on memberships** — merged 2026-10-14 (PR #261).
     - 18b-iii. [x] **Tax on memberships, with named tax rates** — merged 2026-10-15 (PR #267).
     - 18b-iv. [x] **The tax box suggests the gym country’s own tax** — merged 2026-11-04 (PR #463).
     - 18b-v. **Several taxes on one membership or product**, in two parts since 2026-11-05 (`handoff/2026-11-05-18b-v-a.md` keeps its line as first written):
       - 18b-v-a. [x] **Three decimals, and several taxes on a product** — merged 2026-11-05 (PR #473).
       - 18b-v-b. [x] **Several taxes on a membership** — merged 2026-11-05 (PR #476).
   - 18c. ~~Pay by the gym's own link~~ **Dropped 2026-10-15** (Kd, `rulings/2026-10-15-18g-i.md`): not standard practice; members pay through 18d's company or at the desk.
   - 18d. **The first Connect button: Square** (Kd's sign-up worked 2026-10-19; `rulings/2026-10-19-18d-i.md`), split that day in four (the line as first written is in `handoff/2026-10-19-18d-i.md`):
     - 18d-i. [x] **Connect Square and Disconnect** — merged 2026-10-20 (PR #319).
     - 18d-i-b. [x] **The Square token test that fails at random** — merged 2026-10-21 (PR #326).
     - 18d-ii. [x] **A member's card saved on Square's own form** — merged 2026-10-21 (PR #324).
     - 18d-ii-b. **Save a card on a Square Terminal at the desk** (US, Canada, Australia; Kd 2026-10-20 and 2026-10-21, `rulings/2026-10-21-18d-ii-b.md`), split in two on 2026-10-21 (the line as first written is in `handoff/2026-10-21-18d-ii-b.md`):
       - 18d-ii-b-i. [x] **Pair a Square Terminal** — merged 2026-10-21 (PR #328).
       - 18d-ii-b-ii. [x] **Save card on Terminal** — merged 2026-10-21 (PR #330).
     - 18d-vi. **Take payment on Terminal** (Kd, 2026-10-21), in three parts since 2026-10-22 (`handoff/2026-10-22-18d-vi-a.md` keeps its line as first written):
       - 18d-vi-a. [x] **Take payment on Terminal on a member's bill** — merged 2026-10-22 (PR #335).
       - 18d-vi-b. **At Sell and on fees**, in two parts since 2026-10-22 (`handoff/2026-10-22-18d-vi-b-i.md` keeps its line as first written):
         - 18d-vi-b-i. [x] **Take payment on Terminal on a late cancel or no-show fee** — merged 2026-10-22 (PR #337).
         - 18d-vi-b-ii. [x] **Take payment on Terminal at Sell**, for the whole basket — merged 2026-10-22 (PR #339).
       - 18d-vi-c. [x] **The card kept from a Terminal payment** — merged 2026-11-03 (PR #447).
     - 18r. [x] **UPI for gyms in India** — merged 2026-10-23 (PR #341).
     - 18d-iii. **Bills charged to the saved card**, in two parts since 2026-10-23 (`handoff/2026-10-23-18d-iii-i.md` keeps its line as first written):
       - 18d-iii-i. [x] **The saved card charged on the bill's date** — merged 2026-10-23 (PR #344).
       - 18d-iii-ii. **Failed payments**, in two parts since 2026-10-23 (`handoff/2026-10-23-18d-iii-ii-a.md` keeps its line as first written):
         - 18d-iii-ii-a. [x] **A declined card tried again, and the cardholder told** — merged 2026-10-24 (PR #350).
         - 18d-iii-ii-b. [x] **Failed payments list for staff** — merged 2026-10-24 (PR #352).
     - 18d-iii-c. [x] **A reminder before a card expires** — merged 2026-10-24 (PR #356).
     - 18d-iii-b. **A payment taken in Square's own app recorded on the member**, in two parts since 2026-10-25 (`handoff/2026-10-25-18d-iii-b-i.md` keeps its line as first written):
       - 18d-iii-b-i. [x] **Payments from Square's app land on the right bill** — merged 2026-10-25 (PR #359).
       - 18d-iii-b-ii. **Match a payment from Square's app**, in three parts since 2026-10-25 (`handoff/2026-10-25-18d-iii-b-ii-a.md` keeps its line as first written):
         - 18d-iii-b-ii-a. [x] **Payments to match, one press** — merged 2026-10-26 (PR #361).
         - 18d-iii-b-ii-b. **Members in Square**, in two parts since 2026-10-26 (`handoff/2026-10-26-18d-iii-b-ii-b-i.md` keeps its line as first written):
           - 18d-iii-b-ii-b-i. [x] **Add members to Square** — merged 2026-10-26 (PR #362).
           - 18d-iii-b-ii-b-ii. **Kept up to date**, in two parts since 2026-10-26 (`handoff/2026-10-26-18d-iii-b-ii-b-ii-a.md` keeps its line as first written):
             - 18d-iii-b-ii-b-ii-a. [x] **Square's merges followed** — merged 2026-10-26 (PR #365).
             - 18d-iii-b-ii-b-ii-b. **Changes copied, and deleted for good taken out**, in two parts since 2026-10-28 (`handoff/2026-10-28-18d-iii-b-ii-b-ii-b-i.md` keeps its line as first written):
               - 18d-iii-b-ii-b-ii-b-i. [x] **A changed name, email or phone copied to Square** — merged 2026-10-28 (PR #379).
               - 18d-iii-b-ii-b-ii-b-ii. [x] **Delete permanently takes the customer the app added out of Square** — merged 2026-10-29 (PR #384).
         - 18d-iii-b-ii-c. **Match once for the rest**, in two parts since 2026-10-29 (`handoff/2026-10-29-18d-iii-b-ii-c-i.md` keeps its line as first written):
           - 18d-iii-b-ii-c-i. [x] **Match links Square's customer to the person who paid** — merged 2026-10-29 (PR #386).
           - 18d-iii-b-ii-c-ii. [x] **Unlink on their page** — merged 2026-10-29 (PR #391).
       - 18d-iii-b-iii. [x] **Memberships as Square items: a planning job** — merged 2026-10-30 (PR #396).
       - 18d-iii-b-v. [x] **Square Point of Sale taken out** — merged 2026-10-30 (PR #399).
       - 18d-iii-b-iv. **Memberships as items in Square, and moving members off Square's Subscriptions**: not built (Kd, 2026-10-30, `rulings/2026-10-30-18d-iii-b-iv-f.md`); the plan is in `rulings/2026-10-29-18d-iii-b-iii.md`, on no list.
     - 18d-iv. **Refunds and chargebacks through Square**, in five parts since 2026-10-30 (`handoff/2026-10-30-18d-iv-a.md` keeps its line as first written):
       - 18d-iv-a. [x] **Refund to card on a member's payment** — merged 2026-10-31 (PR #402).
       - 18d-iv-b. **Refund to card on a fee and at Sell**, in three parts since 2026-10-31:
         - 18d-iv-b-i. [x] **On a fee** — merged 2026-10-31 (PR #404).
         - 18d-iv-b-ii. [x] **At Sell** — merged 2026-10-31 (PR #412).
         - 18d-iv-b-iii. [x] **Refunds to review on Overview** — merged 2026-10-31 (PR #417).
       - 18d-iv-c. [x] **An Interac debit card refunded on the Square Terminal** — merged 2026-11-01 (PR #419).
       - 18d-iv-d. **A refund made inside Square shown here**, in two parts since 2026-11-01 (`handoff/2026-11-01-18d-iv-d-i.md` keeps its line as first written):
        - 18d-iv-d-i. [x] **On a member's payment or fee** — merged 2026-11-01 (PR #423).
        - 18d-iv-d-ii. [x] **On a sale** — merged 2026-11-01 (PR #425).
       - 18d-iv-e. **A chargeback**, in two parts since 2026-11-01 (`handoff/2026-11-01-18d-iv-e-i.md` keeps its line as first written):
        - 18d-iv-e-i. [x] **Shown on its payment with Square's own date; automatic charges stop** — merged 2026-11-02 (PR #430).
        - 18d-iv-e-ii. **A lost one**, in two parts since 2026-11-02 (`handoff/2026-11-02-18d-iv-e-ii-a.md` keeps its line as first written):
         - 18d-iv-e-ii-a. [x] **On a member's payment or fee** — merged 2026-11-02 (PR #435).
         - 18d-iv-e-ii-b. [x] **On a sale** — merged 2026-11-02 (PR #438).
       - 18d-iv-f. [x] **Pause automatic payments** — merged 2026-11-02 (PR #441).
     - 18d-vii. [x] **Ask members to add their card** — merged 2026-11-14 (PR #547).
     - 18d-v. [ ] **KWAZO listed in Square's App Marketplace, at launch** (Kd, 2026-10-20): once the site is online with Square's live return address. Square's partner page: "Any developer" can list, no fee or developer-country rule named; Square's quality review first. Unproven for a developer in India until applied.
   - 18e. [ ] The second Connect button (GoCardless: the member's bank account): closed to Kd without a business in one of GoCardless's 31 countries (`rulings/2026-10-20-18d-ii.md`). 18f. [ ] **Razorpay, for Indian gyms, before launch** (Kd, 2026-10-22: first launch India, the US and Canada): UPI AutoPay, cards, a page for paying once, refunds, within the RBI's e-mandate rules; waits for Razorpay to accept Kd's partner sign-up. The web folder.
   - 18g. **Receipts** (Kd, RULINGS 2026-10-08), split 2026-10-15 in two (the line as first written is in `handoff/2026-10-15-18g-i.md`):
     - 18g-i. [x] **Numbered receipts, opened and printed at the desk** — merged 2026-10-15 (PR #277).
     - 18g-ii. ~~A receipt by email for somebody with no app~~ **Dropped 2026-10-15** (Kd, `rulings/2026-10-15-18m.md`): members read receipts in the app (Stage 5 item 16), anybody else gets the printed one, and an email for every purchase costs us.
   - 18m. [x] **Payments stay when a record is deleted for good** — merged 2026-10-15 (PR #280).
   - 18o. [x] **Void a payment, as gym software does** — merged 2026-10-16 (PR #282).
   - 18p. [x] **Refund a sale at the desk** — merged 2026-10-16 (PR #295).
   - 18q. [x] **A basket at Sell** — merged 2026-10-17 (PR #306).
   - 18q-ii. [x] **Today's sales by kind at Sell** — merged 2026-10-23 (PR #347).
   - 18n. [x] **Download payments and receipts** — merged 2026-10-16 (PR #298).
   - 18h-i. [x] **A fee for a late cancel or a no-show, for classes** — merged 2026-10-17 (PR #309).
   - 18h-ii. [x] **The same fees for personal training** — merged 2026-10-17 (PR #311).
   - 18i. [x] **Family plans: one person pays for several** — merged 2026-10-18 (PR #313).
   - 18j. [x] **My membership** — merged 2026-10-18 (PR #317).
   - 18k. **A member buys and pays in the app**, in five parts since 2026-11-06, each server and console here, the screens in Stage 5 item 20 (`handoff/2026-11-06-18k-i.md` keeps its line as first written):
     - 18k-i. [x] **Sell in the app** — merged 2026-11-06 (PR #485).
     - 18k-ii. **Pay what they owe**, in two parts since 2026-11-06 (`handoff/2026-11-06-18k-ii-a.md` keeps its line as first written):
       - 18k-ii-a. [x] **A membership's bill** — merged 2026-11-06 (PR #487).
       - 18k-ii-b. [x] **A fee** — merged 2026-11-07 (PR #488).
     - 18k-iii. **Buy something paid once**, in two parts since 2026-11-07 (`handoff/2026-11-07-18k-iii-a.md` keeps its line as first written):
       - 18k-iii-a. [x] **A member on the gym's list buys it** — merged 2026-11-07 (PR #492).
       - 18k-iii-b. [x] **A member not on the gym's list yet, or sharing a record, buys it** — merged 2026-11-07 (PR #494).
     - 18k-iv. [x] **Buy a repeating membership** — merged 2026-11-12 (PR #535).
     - 18k-v. [x] **A promo code typed in the app** — merged 2026-11-13 (PR #538).
     - 18k-vi. [x] **Overview: app payments to review** — merged 2026-11-13 (PR #541).
   - 18l. [x] **A member stops their own repeating membership** — merged 2026-11-12 (PR #525).
   - 18l-ii. **Undoing a cancel** (Kd, 2026-11-12; split in two that day, `handoff/2026-11-12-18l-ii-a.md` keeps the line as first written).
     - 18l-ii-a. [x] **Keep my membership** — merged 2026-11-12 (PR #529).
     - 18l-ii-b. [x] **Undo cancel for staff** — merged 2026-11-12 (PR #531).
   - 18t. [x] **Joining fee** · merged 2026-10-22 · PR #336
   - 18u. **Membership agreement**, in two jobs since 2026-10-23 (no lawyer: `rulings/2026-10-23-18u-i.md`; the line as first written is in `handoff/2026-10-23-18u-i.md`). Web folder 2.
     - 18u-i. [x] **The business writes it, and the member signs at the desk** — merged 2026-10-23 (PR #349).
     - 18u-ii. **An agreement for each thing sold, and signing from afar**, in two jobs since 2026-10-24 (the line as first written is in `handoff/2026-10-24-18u-ii-a.md`).
       - 18u-ii-a. [x] **An agreement for each line of the price list, and Members' Agreement not signed** · merged 2026-10-24 · PR #353
       - 18u-ii-b. [x] **Signing from afar** · merged 2026-10-24 · PR #355
     - 18u-iii. [x] **The signed papers of people deleted for good** — merged 2026-11-03 (PR #452).
     - 18u-iv. [x] **No new bookings until the membership agreement is signed** — merged 2026-11-03 (PR #455).
   - 18s. [x] **A business only from India and Square's countries** — merged 2026-10-24 (PR #351).
   - 18v. **Each place's rules**, in four parts since 2026-11-03 (the business sets its own terms per type and the app applies them; `handoff/2026-11-03-18v-i.md` keeps its line as first written):
     - 18v-i. [x] **Minimum term** (contract length) — merged 2026-11-03 (PR #457).
     - 18v-ii. **Notice to cancel and a fee for leaving early**, both waived for a release, in two parts since 2026-11-04:
       - 18v-ii-a. [x] **Notice to cancel** — merged 2026-11-04 (PR #461).
       - 18v-ii-b. [x] **An early cancellation fee** — merged 2026-11-04 (PR #464).
     - 18v-iii. [x] **Days to change their mind** — merged 2026-11-04 (PR #466).
     - 18v-iv. [x] **A reminder before a renewal or a minimum term's end** — merged 2026-11-05 (PR #469).
   - 18w. [x] **Raise the price for existing members** — merged 2026-11-06 (PR #483).
   - 18x. [x] **Move to another membership** · merged 2026-10-22 · PR #338
   - 18y. [x] **Bill everyone on one day of the month** · merged 2026-10-22 · PR #340
   - 18z. [x] **A fee while frozen** · merged 2026-10-23 · PR #342
19. **The gym's shared page** (RULINGS 2026-09-22, Part 6 of the re-plan; spec Part 3 §15) — it takes in items 1b, 6, 10 and 11. Every card Opus xhigh.
   - 19a. **The leaderboard** (re-planned 2026-10-02, RULINGS that day; spec Part 3 §15.5), in four jobs. It takes item 1b's place.
     - 19a-i. [x] **The members' board: Gym days and Streak** — merged 2026-10-03 (PR #160).
     - 19a-ii. [x] **Workout days** — merged 2026-10-03 (PR #163).
     - 19a-iii. [x] **The board in the console** — merged 2026-10-04 (PR #165).
     - 19a-iv. [x] **Fixing a visit** — merged 2026-10-04 (PR #167).
   - 19b. **Updates** (spec Part 3 §15.2, §15.3), split 2026-10-04 in three (posts, photos, the safety tools and video are more than one terminal):
     - 19b-i. [x] **The gym posts, members react** — merged 2026-10-04 (PR #169).
     - 19b-ii. **Members post, and the safety tools**, split 2026-10-04 in three (too big for one terminal; RULINGS that day):
       - 19b-ii-a. [x] **Members post, Report and the reported list** — merged 2026-10-05 (PR #170).
       - 19b-ii-b. [x] **Block, the bad-words check and the support address** — merged 2026-10-05 (PR #172).
       - 19b-ii-c. [x] **A person's posts on their profile** — merged 2026-10-05 (PR #174).
     - 19b-iii. [ ] **Video**: only the gym's staff post it, one video of up to a minute a post, 20 a month a gym, played on a tap (RULINGS 2026-10-05). Needs Kd's Cloudflare Stream account. **Not built until there is money** (Kd, 2026-10-21, `rulings/2026-10-22-S2.md`).
     - 19b-iv. [x] **Smaller photos before upload** — merged 2026-10-05 (PR #176).
     - 19b-v. [x] **The feature's two extra passes, fixed** — merged 2026-10-05 (PR #178).
     - 19b-vi. [x] **A post five people have reported is hidden until staff decide** — merged 2026-10-06 (PR #180).
   - 19c. **Events** (spec Part 3 §15.4), split 2026-10-06 in two (the gym's side, a poster, and "I'm coming" with its waitlist are more than one terminal):
     - 19c-i. [x] **The gym makes events, with a poster, and members see them** — merged 2026-10-06 (PR #182).
     - 19c-ii. [x] **"I'm coming"** — merged 2026-10-06 (PR #183).
   - 19d. **Challenges** (spec Part 3 §15.6; the document's leagues and tournaments; knock-outs later), split 2026-10-06 in two (the gym's side, the member's card and board, joining, teams and the posted result are more than one terminal):
     - 19d-i. [x] **A gym runs a challenge, members see its board** — merged 2026-10-07 (PR #186).
     - 19d-ii. **Teams, and the result posted to Updates**, split 2026-10-09 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
       - 19d-ii-a. [x] **Teams in a challenge** — merged 2026-10-09 (PR #204).
       - 19d-ii-b. [x] **The result posted to Updates** — merged 2026-10-09 (PR #205).
     - 19d-iii. **A challenge about anything the app tracks** (Kd, RULINGS 2026-10-09; it takes the place of 2026-10-06's "a challenge the camera counts", whose line is in `archive/records/ROADMAP-stories.md`). A gym picks what a challenge is about from a list the server sends, or types its own, and picks who judges it, the app or its staff; a new feature of the app adds one line to that list. Four jobs, and two added 2026-10-15 (-e, -f). **Their plan is spec Part 3 §15.10** (written 2026-10-09 on his word; a number a member types never counts where the app counts: Kd, RULINGS that day), and each job's worst thing and first test are in §15.10.7:
       - 19d-iii-a. **The list, and the form that reads it** (split 2026-10-15 in two, as §15.10.7 planned for more than a thousand lines; web folder 1, moved there by Kd that day):
         - 19d-iii-a-i. [x] **The list, and how a challenge is kept** — merged 2026-10-15 (PR #285).
         - 19d-iii-a-ii. [x] **The form that reads it** — merged 2026-10-16 (PR #286).
       - 19d-iii-b. [ ] **An exercise the camera counts**: the app judges an exercise the camera can count (squat, chair squat and jump squat on 2026-10-09) from the sets the camera counted, and the member's card says how it is counted. Its plan settles how a count made at home is kept honest, and names 2026-08-25's "no camera-dependent gym feature" as replaced for challenges. Waits for the camera to count correctly (Stage 4 item 6) or the phone app's camera (Stage 5).
       - 19d-iii-c. [ ] **More ways to count an exercise**: several exercises in one challenge, the best single set, time held, "at most N a day", "only on a day they checked in". After 19d-iii-b.
       - 19d-iii-d. [ ] **A running challenge**: total distance, the longest run and the number of runs, from the GPS track and never a typed one (§15.5); its plan settles who is in it and what others see of a run (never the route). With the phone app's running (Stage 5 item 4). A later feature (steps, cycling) adds its own line to the list when it is built, planned with it.
       - 19d-iii-e. [ ] **A food challenge** (Kd, 2026-10-15, `rulings/`): counted from what members log, only for members who join and say yes to sharing their food; never for under-18s, never "who ate the least wins". Once members log food on the phone (Stage 5 item 32b).
       - 19d-iii-f. [ ] **Several things in one challenge** (Kd, 2026-10-15, `rulings/`): a gym lists a few tasks (an exercise, a run, food), a member gets a tick for each done each day, the most ticks wins. After 19d-iii-b and 19d-iii-d; its plan first reads how other fitness apps do it.
     - 19d-iv. [x] **The console's Challenges page, redrawn** (built in 19d-ii-a, RULINGS 2026-10-09) — merged 2026-10-09 (PR #204).
   - 19e. [ ] **A gym's own plan for a member**, after Stage 1 items 6a and 6b. **Its plan first settles §15.7's open question with Kd: whether a trainer sees a member's food, weight and plan only after the member's own tap.**
20. **Messages, in the app** (RULINGS 2026-09-22, Part 7 of the re-plan; spec Part 3 §16.1–16.4) — it takes in item 2. Every card Opus xhigh (it sends data out to real people).
   - 20a. [x] **The inbox and the message rule** — merged 2026-10-09 (PR #207).
   - 20a-ii. [x] **The menu shows when a message is waiting** — merged 2026-10-09 (PR #209).
   - 20a-iii. [x] **Contact the gym** — merged 2026-10-09 (PR #210).
   - 20b. **The automatic messages and their switches** (Settings → Automatic messages; spec §16.2), split 2026-10-10 in three (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 20b-i. [x] **Birthday, Visit milestone and We miss you, with the gym's switches and a member's own** — merged 2026-10-11 (PR #219).
     - 20b-ii. [x] **Trial check-in, Trial ending, Membership ending and Payment overdue** — merged 2026-10-11 (PR #221).
     - 20b-iii. [x] **Class reminder** — merged 2026-10-11 (PR #224).
   - 20c. **Leads** (split 2026-09-25 in three, RULINGS that day): the small list, and three follow-up EMAILS through 3b-i's checks, caps and unsubscribe.
     - 20c-i. [x] **The Leads list** — merged 2026-09-25 (PR #116).
     - 20c-ii. [x] **The three follow-up emails, sent by the gym from its own email** — merged 2026-09-27 (PR #124).
     - 20c-iii. [x] **Leads from a file** — merged 2026-09-28 (PR #125).
     - 20c-iv. **Each gym's own page with its lead form** (RULINGS 2026-09-25): split 2026-09-28 in two (RULINGS that day).
       - 20c-iv-a. [x] **The gym's page, its facilities and the enquiry form** — merged 2026-09-28 (PR #128).
       - 20c-iv-b. [x] **Photos on the gym's page** — merged 2026-09-29 (PR #130).
     - 20c-v. **"Send them for me"** (RULINGS 2026-09-27): split 2026-09-29 in two, as 3b-i was (RULINGS that day; the line as first written is in `archive/records/ROADMAP-stories.md`).
       - 20c-v-a. [x] **The switch, and the emails go** — merged 2026-09-29 (PR #132).
       - 20c-v-b. [x] **What comes back** — merged 2026-09-29 (PR #134).
     - 20c-vi. [x] **The two extra passes' fixes** — merged 2026-09-30 (PR #139).
     - 20c-vii. [x] **Delete many leads at once** — merged 2026-10-02 (PR #151).
   - 20d. **At risk, and the owner's weekly summary** (it takes the place of item 2's "slipping away"; spec §16.4), split 2026-10-12 in two (too big for one terminal; RULINGS that day):
     - 20d-i. [x] **The At risk list** — merged 2026-10-12 (PR #226).
     - 20d-ii. [x] **The weekly summary, as a box on Overview** — merged 2026-10-12 (PR #229).
     - 20d-iii. [ ] **The weekly summary by email** (kept from 20d-ii, RULINGS 2026-10-12; later, once the gyms are enough to pay for the email service): the same figures to the owner each Monday, a switch, an unsubscribe link. Risky. Not on a folder's list until Kd places it.
   - 20e. **Review and referral messages**, split 2026-10-15 in two (the line as first written is in `handoff/2026-10-15-20e-i.md`):
     - 20e-i. [x] **Ask for a review** — merged 2026-10-15 (PR #275).
     - 20e-ii. **Refer a friend**, split 2026-10-15 in two (the line as first written is in `handoff/2026-10-15-20e-ii-a.md`):
      - 20e-ii-a. [x] **The offer, the invite link and the lead marked** — merged 2026-10-15 (PR #279).
      - 20e-ii-b. **Both gifts given by themselves**, split 2026-10-15 in two (the line as first written is in `handoff/2026-10-15-20e-ii-b-i.md`):
        - 20e-ii-b-i. [x] **The friend's gift, and Add member finds the person in Leads** — merged 2026-10-15 (PR #284).
        - 20e-ii-b-ii. **The member's gift**, split 2026-10-15 in two (the line as first written is in `handoff/2026-10-15-20e-ii-b-ii-a.md`):
          - 20e-ii-b-ii-a. [x] **Money off** — merged 2026-10-16 (PR #287).
          - 20e-ii-b-ii-b. [x] **Free days, and what money off comes off** — merged 2026-10-16 (PR #289).
   - 20f. **Messages to a chosen group** (Kd, RULINGS 2026-10-08; spec §16.8), split 2026-10-10 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 20f-i. [x] **Send message, from the Members list** — merged 2026-10-10 (PR #216).
     - 20f-ii. [x] **Sent messages** — merged 2026-10-10 (PR #217).
   - 20g. [x] **The two extra passes' fixes** — merged 2026-10-16 (PR #294).
21. **Reports** (RULINGS 2026-09-22; spec Part 3 §16.5) — it takes in item 12's reports. Opus xhigh (a rule that thresholds, other people's data).
   - 21a. **Members and attendance**, split 2026-10-10 in two (too big for one terminal; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 21a-i. [x] **The Reports page, with the members figures** — merged 2026-10-10 (PR #211).
     - 21a-ii. [x] **Attendance on the Reports page** — merged 2026-10-10 (PR #214).
   - 21b. **Money, from the gym's own notebook** (after 18a), split 2026-10-13 in two (products arrive with 18b, and no payment names a coach yet; the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 21b-i. [x] **Money on the Reports page** — merged 2026-10-13 (PR #236).
     - 21b-ii. [x] **Money by product and by staff** — merged 2026-10-14 (PR #268).
   - 21c. **Somebody whose membership ended counts as left** (Kd, RULINGS 2026-10-10 and 2026-10-11; Folder A, after 18a), split 2026-10-11 in two. **Both are planned in full in spec Part 3 §16.9, which each job's terminal reads first; its three decisions (§16.9.1) have Kd's "go", RULINGS 2026-10-11** (the line as first written is in `archive/records/ROADMAP-stories.md`):
     - 21c-i. [x] **A later end date on the gym's list renews a membership that ended** — merged 2026-10-11 (PR #220).
     - 21c-ii. [x] **Reports counts a membership that ended as left** — merged 2026-10-11 (PR #223).
     - 21c-iii. [x] **Tidy up members whose membership is over** — merged 2026-10-12 (PR #225).
       Reports keeps the day the membership ended for somebody removed later, never the day Remove was pressed. Risky (it removes people from the app). Its plan reads how Mindbody, PushPress and Gymdesk treat inactive members first.
   - 21d. **A period picker for Reports** (Kd, RULINGS 2026-10-10; Folder B, after 21b), split 2026-10-13 in two (the year earlier doubles what is read and has its own tests; the line as first written is in this job's file in `handoff/`):
     - 21d-i. [x] **The period picker** — merged 2026-10-13 (PR #241).
     - 21d-ii. [x] **The same period a year earlier** — merged 2026-10-14 (PR #260).
22. **The console's new look** (Kd, RULINGS 2026-09-26; spec Part 3 §17; the drawings in `docs/design/console`). Screen jobs, Opus high, no review; a restyle keeps every button, field, message and permission its page has, and the last of R2–R8 built also turns on the Light · Dark · Auto switch (§17.7). **R4–R7, R9 and 19d-iv are built LAST (Kd, RULINGS 2026-10-08), when every web feature that can be built is built: those pages still get boxes from the features to come, so each is restyled once, as it will stay; a box added to one of them before then is built in the page's present look.**
   - R1. [x] **The menu, the font and the colours** — merged 2026-09-26 (PR #118).
   - R2. [x] **Classes and the Calendar** — merged 2026-09-26 (PR #119).
   - R3. [x] **Leads, and a lead's panel** — merged 2026-09-26 (PR #120).
   - R4. **Replaced 2026-10-18 by V5** (the second look; its September drawings are superseded).
   - R5. **Replaced 2026-10-18 by V7.**
   - R6. **Replaced 2026-10-18 by V11.**
   - R7. **Replaced 2026-10-18 by V5.**
   - R8. **Members** — built by Folder A's 5b-v-a to 5b-v-d in the new look (RULINGS 2026-09-27); nothing left for Folder B.
   - R9. **Replaced 2026-10-18 by V7** for the front desk's screens; the member's pass is the phone app's (Stage 5).
   - **The second look (Kd, 2026-10-18; `rulings/2026-10-18-console-redesign-v2.md`; spec Part 3 §17.10; the boards in `docs/design/console-v2`, whose README names each board's job).** Every page, Members & staff too, drawn again and approved; it changes how a page looks, never what it does. Screen jobs, Opus high, no review, as R1–R3; LAST in each folder (RULINGS 2026-10-08); V1 merges before any other V job starts; each job draws its pages on a phone too.
   - V0. **The drawings brought up to date, before V1** (Kd, 2026-11-15, `rulings/2026-11-15-v0-a.md`): the boards of 2026-10-18 miss what the console gained since (43 new screen files). Each part compares today's pages with their boards, draws what is missing in the same look with every button the page has, and names each new board's V job in the README. No code; Opus xhigh. In three:
     - V0-a. [x] **A member's page and its boxes** · merged 2026-11-16 · PR #559
     - V0-b. [x] **Money pages and Overview** · merged 2026-11-16 · PR #561
     - V0-c. [x] **Settings and the new pages** · merged 2026-11-16 · PR #565
   - V1. **The building blocks and the menu** (this folder), in two (2026-11-16): every screen shape, phones, folding phones, tablets and laptops (Kd, `rulings/2026-11-16-v1-a.md`).
     - V1-a. [x] **The menu in five groups and More on a phone** · merged 2026-11-17 · PR #566
     - V1-b. [x] **The building blocks** · merged 2026-11-18 · PR #576
   - V2a. **A member's page, a whole page**, in two (2026-11-22; the `Person*` pages and `PhonePerson`):
     - V2a-i. [x] **The page, its three columns and the next step under the name** · merged 2026-11-22 · PR #620
     - V2a-ii. [x] **Memberships and bills in the third look's words and sizes** · merged 2026-11-22 · PR #623
   - V2b. **A member's page: its boxes**, in three by how each box opens (2026-11-23; spec §17.11, `Boxes`):
     - V2b-i. [x] **From the right**: Add member, Edit, Add membership, Change membership · merged 2026-11-23 · PR #626
     - V2b-ii. [x] **In the middle, money** · merged 2026-11-23 · PR #631
     - V2b-iii. [x] **In the middle, people, and under the button** · merged 2026-11-23 · PR #634
   - V3a. **Members: Your list**, in two (2026-11-23; board `Members`):
     - V3a-i. [x] **The page, quick filters, the list, the bar and Filter from the right** · merged 2026-11-23 · PR #635
     - V3a-ii. [x] **The boxes the bar opens** · merged 2026-11-25 · PR #641
   - V3b. **Members: In the app, waiting to join, and Staff**, in two (2026-11-25; boards `MembersNewApp`, `MembersNewStaff*` in `console-v2`):
     - V3b-i. [x] **In the app, a person opened from it, and Waiting to join** · merged 2026-11-25 · PR #644
     - V3b-ii. [x] **Staff** · merged 2026-11-25 · PR #645
   - V4a. **Sell**, in three (2026-11-25; boards `Sell*`, `PhoneSell`):
    - V4a-i. [x] **The tabs, the Register as a till, Sell a membership and Today's sales** · merged 2026-11-25 · PR #648
    - V4a-ii. [x] **A sale** · merged 2026-11-26 · PR #650
    - V4a-iii. [x] **Products, Tax and Discounts** · merged 2026-11-27 · PR #653
   - V4b. **Memberships**, in two (2026-11-27; boards `Memberships*`, `MembershipAdd`, `MembershipRaise`, `PhoneMemberships`):
    - V4b-i. [x] **The page: tabs, the price list, who gets it, Billing rules** · merged 2026-11-27 · PR #656
    - V4b-ii. [x] **A membership type on a page of its own** · merged 2026-11-27 · PR #658
   - V5. **Overview and getting in**, in four (2026-11-27; boards `Overview*`, `Phone`, `Banners`, `GymReady`, `Orgs`, `CreateGym`, `SignIn`, `StaffInvite`, `PhoneOverview`):
    - V5-a. [x] **Overview, the page** · merged 2026-11-27 · PR #662
    - V5-b. [x] **Overview's money boxes and the plan box** · merged 2026-11-28 · PR #664
    - V5-c. [x] **The banner above every page, and choosing a plan or its size** · merged 2026-11-28 · PR #666
    - V5-d. [x] **Getting in** · merged 2026-11-28 · PR #669
   - V6. [x] **Leads and At risk** · merged 2026-11-28 · PR #672
   - V7. [x] **Attendance and the front desk** · merged 2026-11-28 · PR #674
   - V8. [x] **Classes and personal training** · merged 2026-11-29 · PR #676
   - V9a. [x] **Updates and Events** · merged 2026-11-29 · PR #680
   - V9b. [x] **Challenges and the Leaderboard** · merged 2026-11-29 · PR #682
   - V10. [x] **Reports** · merged 2026-11-29 · PR #684
   - V11. **Settings**, in five (2026-11-29; boards `Settings*`, `PhoneSettings*`, `Account`):
     - V11-a. [x] **The side list and Your gym** · merged 2026-11-29 · PR #686
     - V11-b. [x] **Payments** · merged 2026-11-30 · PR #689
     - V11-c. [x] **Automatic messages, Refer a friend, Follow-up emails** · merged 2026-11-30 · PR #690
     - V11-d. [x] **Booking rules, the front desk** · merged 2026-11-30 · PR #693
     - V11-e. [x] **Agreements, signed forms, Your account** · merged 2026-11-30 · PR #695
   - V11-f. [x] **The last of the old look** · merged 2026-11-30 · PR #697
   - **The third look (Kd, 2026-11-18; `rulings/2026-11-18-console-look-3.md`; spec Part 3 §17.11; the boards in `docs/design/console-v3`, whose README names each board's job).** It replaces the second look's layout and colours: one family with the member app, laid out like a CRM, flat colour, standard words, for every fitness business; nothing is taken away. These five jobs come before V2a, in this order, one terminal each; V2a to V11 above then build each page in the third look, from its `console-v3` board where it has one, and change that page's words to the word list.
   - V1-c. [x] **The third look's blocks and the bar across the top** · merged 2026-11-18 · PR #580
   - V1-d. [x] **Counts in the menu, and the bell** · merged 2026-11-18 · PR #583
   - V1-e. **Search**, in two (2026-11-18): people, pages, actions and settings from the bar and Ctrl K (`Search`).
     - V1-e-i. [x] **Pages, actions and settings** · merged 2026-11-18 · PR #584
     - V1-e-ii. [x] **People** · merged 2026-11-19 · PR #589
   - V1-f. [x] **Payments overview** · merged 2026-11-19 · PR #594
   - V0-d. [x] **The boards not drawn yet, in the third look**, from `kit3.css`, every button of the real page kept, each looked at in the 24 screen shapes (Kd, 2026-11-19). No code. In three (2026-11-19):
     - V0-d-i. [x] **The four ways a box opens, Sell and Memberships** · merged 2026-11-19 · PR #597
     - V0-d-ii. [x] **Attendance, Classes and Leads**, in two (2026-11-20):
       - V0-d-ii-a. [x] **Attendance, the front desk, Leads and At risk** · merged 2026-11-20 · PR #601
       - V0-d-ii-b. [x] **Classes and personal training** · merged 2026-11-20 · PR #603
     - V0-d-iii. [x] **Reports and Settings**, in two (2026-11-20: Settings has 13 sections and Your account):
       - V0-d-iii-a. [x] **Reports, and Settings' side list with its first six sections** · merged 2026-11-20 · PR #606
       - V0-d-iii-b. [x] **Settings' other seven sections and Your account** · merged 2026-11-22 · PR #612
23. **A gym finds its way** (Kd, RULINGS 2026-10-07: the console read as "a maze"). Each page was clear alone and the fault was between pages. Four jobs in this order, built in Folder A before 17e-ii.
   - 23a. **One answer for membership**, split 2026-10-07 in two (the list's read and Add member's form are more than one terminal):
     - 23a-i. [x] **The Members list shows what each person holds** — merged 2026-10-07 (PR #187).
     - 23a-ii. [x] **Add member asks for the membership first** — merged 2026-10-07 (PR #188).
   - 23b. [x] **A "Start here" list on Overview** — merged 2026-10-07 (PR #189).
   - 23c. **Memberships and Staff where a gym looks**, split 2026-10-07 in two (both boxes are redrawn in the console's new look, more than one terminal); nothing removed. Before R6 restyles Settings.
     - 23c-i. [x] **Memberships, its own line in the menu** — merged 2026-10-07 (PR #190).
     - 23c-ii. [x] **Staff invited and managed on Members → Staff** — merged 2026-10-07 (PR #191).
   - 23d. [x] **Buttons, not words** — merged 2026-10-08 (PR #192).
   - 23d-ii. [x] **Buttons for the server's own sentences** — merged 2026-10-08 (PR #193).
24. **Plans a gym gives its members** (Kd, 2026-11-03, `rulings/2026-11-03-31c.md`; spec Part 6 §16.6): staff write a plan once and tick who gets it, everybody, a group or members they pick; it is the gym's choice in the member's Recommended For You. 24b: the second web folder, at the end of its list (2026-12-12).
   - 24a. **A meal plan**, in two parts since 2026-11-05 (`handoff/2026-11-05-24a-i.md` keeps its line as first written):
     - 24a-i. [x] **Write a meal plan** — merged 2026-11-06 (PR #477).
     - 24a-ii. [x] **Give it to members** — merged 2026-11-06 (PR #480).
   - 24b. [ ] **A workout plan**, once Stage 5's items 36 and 60 are built.
   - 24c. [x] **A run plan** — merged 2026-12-01 (PR #702).
25. [x] **Every member email in the new layout** · merged 2026-11-14 · PR #548
27. **The money bugs** (Kd, 2026-11-20, after the payments bug hunt; the plan and briefs stay in the web folder's `reviews/`, outside git): M1 to M8 and M10 here, P1 on Kd's own laptop.
   - M1. [x] **Five small fixes on the server** · merged 2026-12-01 · PR #705
   - M2. [x] **An open box keeps the bill it was opened for** · merged 2026-12-02 · PR #707
   - M3. [x] **A card is stopped only when the card itself is finished** · merged 2026-12-02 · PR #711
   - M4. [x] **A bill or fee is never changed while it is being paid** · merged 2026-12-02 · PR #714
   - M5. [x] **Every ending of a Square payment is said on its bill** · merged 2026-12-02 · PR #717
   - M6. [x] **The Square Terminal: the first seconds, Cancel on a lost card step, a payment that waits for good, a join** · merged 2026-12-03 · PR #720
   - M7. [x] **Six small console fixes from the payments hunt** · merged 2026-12-03 · PR #723
   - M8. [x] **Saving a card: a lost answer from Square switched off, and three small faults** · merged 2026-12-03 · PR #724
   - M10. [x] **One failing step no longer stops the every-minute Square work** · merged 2026-12-03 · PR #726
   - M11. Joined into Q7 on 2026-12-11 (item 29; `rulings/2026-12-11-web-jobs-joined.md`): bank transfer switched off on Square's payment page is Q7's first step, with its own first test. Nothing dropped.
28. **Ready-made messages** (Kd, 2026-12-08, `rulings/2026-12-08-28-ready-made-messages.md`; spec Part 3 §16.10): messages a business picks instead of typing, with no AI and no cost for each use. Built in the second web folder, beside item 29 since 2026-12-12 (`rulings/2026-12-12-two-web-folders.md`; after it before then), in this order, each in a fresh terminal.
   - 28a. [x] **The messages' new words** — merged 2026-12-12 (PR #809).
   - 28b. [x] **Ready-made messages in Send message, and a business's own** (with 28c) — merged 2026-12-17 (PR #815).
   - 28c. Joined into 28b on 2026-12-11 (`rulings/2026-12-11-web-jobs-joined.md`). Nothing dropped.
   - 28d. [ ] **Come-back lines 5 and 6** ("No pressure. Come back whenever it suits you.", "We look forward to seeing you again."; spec §16.10), with the database change they need, once a phone on an older build can show a come-back line it does not know: 28a found it shows nothing (`handoff/2026-12-12-28a.md`). The second web folder.
29. **A page people join from, and its card** (Kd, 2026-12-08, `rulings/2026-12-08-q-join-page-and-card.md`; spec Part 3 §16.11): the business's public page gains its memberships and Join, four looks and a logo, and a card with a QR to print and post. Nobody becomes a member by scanning: only when staff add them or their payment is complete. The web folder's next jobs (Kd, 2026-12-08), each in a fresh terminal; item 28 is built beside them in the second web folder since 2026-12-12.
   - Q1. [x] **Memberships on the page, Join, and a free trial** · merged 2026-12-08 · PR #774
   - Q2. [x] **The business's logo** · merged 2026-12-09 · PR #777
   - Q3. [x] **Your website, built by questions, with four looks and a colour** · merged 2026-12-10 · PR #781
   - Q4. [x] **The card with its QR, and where people came from** (with Q5) · merged 2026-12-19 · PR #858
   - Q5. Joined into Q4 on 2026-12-11 (`rulings/2026-12-11-web-jobs-joined.md`). Nothing dropped.
   - Q6. [x] **The link looks right when shared, Google can read it, and the website is light and safe** · merged 2026-12-12 · PR #807
   - Q7. [x] **Pay online when joining, and bank transfer switched off on Square's payment page** (with M11) · merged 2026-12-13 · PR #812
   - Q8. [ ] **UPI in India** through Razorpay's page. After Q7 and 18f. Risky; Opus xhigh.
   - Q9-a. [x] **How people reach the business** · merged 2026-12-10 · PR #787
   - Q9-b. [x] **The business's own words on its website** · merged 2026-12-11 · PR #790
   - Q10. [x] **Sections of its own** · merged 2026-12-11 · PR #793
   - Q11. [x] **Coaches, and classes with this week's timetable, on the page** (Q12 joined in) · merged 2026-12-11 · PR #799
   - Q12. Joined into Q11 on 2026-12-11 (`rulings/2026-12-11-web-jobs-joined.md`). Nothing dropped.
   - Q13. **The website's styles**, the ten of Kd's video (Kd, 2026-12-10, `rulings/2026-12-09-q3.md`), in four jobs, not ten (Kd, 2026-12-11, `rulings/2026-12-11-web-jobs-joined.md`), the two 3D worlds last; each kind of business with its own pictures. Each style within a size limit per visit, tested, and no videos (Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`). After Q3. Screen or wording, each; Opus high.
     - Q13-a. [x] **The first style, Comic, with what every style shares** · merged 2026-12-23 · PR #853
     - Q13-b. [x] **Four more styles, and one new layout for all nine looks** · merged 2026-12-24 · PR #887 · its speed test: Stage 5 item 10a
     - Q13-c. [x] **Three styles with depth: Flyover, 3D gallery and Dots** · merged 2026-12-24 · PR #892 · its speed test: Stage 5 item 10a
     - Q13-d. [x] **The two 3D worlds: Showroom and Drive** · merged 2026-12-25 · PR #900 · its speed test: Stage 5 item 10a
   - Q14. **Every business's website stays fast with 2000 businesses on it** (Kd, 2026-12-18, `rulings/2026-12-18-q14.md`). The advice is given (2026-12-22, `handoff/2026-12-22-q14-advice.md`: the number of businesses does not slow a visit; three of the moving designs stutter on a cheap phone) and Kd agreed its plan, built only when he says (`rulings/2026-12-22-q14-advice.md`): two jobs in feature folder 1, Q14-a before Q13-a has merged (Kd, 2026-12-22, `rulings/2026-12-22-q14a.md`), Q14-b after it, never while another job changes the website's code.
     - Q14-a. [x] **A first visit shows the business at once** · merged 2026-12-22 · PR #877
     - Q14-b. [x] **The rule every moving design follows** · merged 2026-12-23 · PR #882
   - Q15. [ ] **The two extra passes over the business websites and Join and pay** (Q1 to Q11, with Q4, Q6 and Q7): owed since Q7 (`handoff/2026-12-12-q7.md`) and held by no line until now (Kd, 2026-12-22, `rulings/2026-12-22-q14-advice.md`). Before any real business publishes its website or any real person pays. The website page has told the browser to run only our own scripts and the robot check since Q6 (`contentSecurityPolicy.js`; the advice said it did not). The web folder, each pass in a fresh terminal. Risky; Opus xhigh.
30. **Tax numbers on receipts** (Kd, 2026-12-25, `rulings/2026-12-25-web-jobs-plan.md`; spec Part 3 §14.9; the plan in `handoff/2026-12-25-web-jobs-plan.md`): the business's own tax number on every receipt, and a tax invoice for India. No outside service, no cost. The web folder.
   - 30a. Two jobs (Kd, 2026-12-25, `rulings/2026-12-25-30a-i.md`).
     - 30a-i. [x] **The business's tax numbers on its receipts** — merged 2026-12-26 (PR #907).
     - 30a-ii. [x] **India's tax invoice and refund paper**: merged 2026-12-27, pull request #916 (`handoff/2026-12-26-30a-ii.md`).
   - 30b. [ ] **PARKED for the day a business asks** (Kd, 2026-12-27, `rulings/2026-12-27-30b-parked.md`; no terminal takes it as the next job). **A buyer's company tax number and address, and tax for the accountant**: optional on a person's page and printed on their receipts (the address is India's from Rs 50,000 and the United Kingdom's over £250, moved here from 30a-ii), a person's own identity number refused; tax by rate for a period only where Reports and the download lack it. After 30a. Risky; Opus xhigh.
   - 30c. Built as Stage 5 item 16e, in feature folder 1: the member's receipt in the phone app shows the same.
   - 30d. [ ] **The two extra passes over 30a** (and over 30b if it has been built by then), once, before a business uses it.
31. **Send on WhatsApp** (Kd, 2026-12-25, `rulings/2026-12-25-web-jobs-plan.md`; spec Part 3 §16.12): staff press a button and WhatsApp opens with the words already written, from their own number. The app sends nothing and pays nothing. The second web folder.
   - 31a. [ ] **The link's one rule, and Send on WhatsApp on a person's page**: the person's own number with its country code, the words the app already has for what is due, "WhatsApp opened · 25 Dec · Maya" afterwards, Add phone where there is none. Risky; Opus xhigh.
   - 31b. [ ] **The same button on every list where somebody is due**: Overview's cards, Members' rows, At risk and Leads, one press a person. After 31a. Ordinary; Opus high.
   - 31c. [ ] **The two extra passes over 31a and 31b**, once, before a business uses it.
32. **Staff hours and pay** (Kd, 2026-12-25, `rulings/2026-12-25-web-jobs-plan.md`; spec Part 3 §19): staff clock in and out, the owner sets each person's rates, and the app works out what each is owed for a period. It never sends the money or works out tax. The second web folder, after item 31.
   - 32a. [ ] **Staff hours**: Clock in and Clock out in the console for the staff the owner switched it on for, a missed clock-out asked about and never guessed, corrections with a reason, hours by day and week, a download. Risky; Opus xhigh.
   - 32b. [ ] **Staff pay: the rates and the sum**: a monthly salary, an hourly rate, a rate a class, a person who came and a personal training session; the Pay page for a period, each line opening what is behind it. After 32a. Risky; Opus xhigh.
   - 32c. [ ] **Staff pay: adjustments, paid, the statement and the download**: Bonus, Advance and Deduction, Mark as paid locks the period, a pay statement to print, each person reads their own. After 32b. Risky; Opus xhigh.
   - 32d. [ ] **The two extra passes over 32a to 32c**, once, before a business uses it.
33. **The console, easier for a person** (Kd, 2026-12-27, `rulings/2026-12-27-screen-sweep.md`; each job's plan in `docs/design/console-sweep/plan.md`, the findings and the approved picture beside it). No feature, button, field or permission is removed or made to work differently. The web folder, next, in this order; the second web folder's 32a-i (pull request #920) merges after them (Kd, the same day).
   - 33a. [x] **Sell: the payment method above Take payment, named on the button** — merged 2026-12-28 (PR #926).
   - 33b. [x] **The new look, and the Light · Dark · Auto switch** — merged 2026-12-28 (PR #930).
   - 33c-i. [x] **Every page but the money forms uses the new controls** — merged 2026-12-28 (PR #933).
   - 33c-ii. [x] **The money forms use the new controls** — merged 2026-12-29 (PR #935).
   - 33d-i. [x] **Pages that fit the window: the menu, the notices and the top of every page** — merged 2026-12-29 (PR #941).
   - 33d-ii. [ ] **Pages that fit the window: the lists and the calendar** (`handoff/2026-12-29-33d-i.md`, "For 33d-ii"). After 33d-i. Ordinary; Opus high.
   - 33e. [ ] **A person's page**: two columns, the payment form under its button, a waiver signed over the whole window with no staff notes in sight. Waits for nothing. Ordinary; Opus high.
   - 33f. [ ] **The words, and the missing next steps**: standard words, one name for one thing, one way to write a date; the website builder keeps answers, Automatic messages as a list. After 33c to 33e. Ordinary; Opus high.
   - 33g. [ ] **Getting in and out**: one business opens straight after signing in; Switch person asks first. Risky; Opus xhigh.
   - 33h. [ ] **"Other fitness business" at sign-up**, the sixth kind, with a migration. Ordinary; Opus high.

## Stage 3 — Money

1. **Gyms paying us, ON THE WEB** (split 2026-09-24 into four jobs; prices + tax, Razorpay for Indian gyms, RULINGS that day). A person pays only in the phone app (RULINGS 2026-09-24; Stage 5 item 6).
   - 1a. [x] **A gym pays through Paddle** (test mode) — merged 2026-09-24 (PR #103).
   - 1b. ~~A person outside India pays $10 through Paddle, from Settings.~~ **Struck 2026-09-24, never built** (RULINGS that day): people pay in the phone app.
   - 1c. **Managing a gym's plan** — split 2026-09-24 in two, built back to back.
     - 1c-i. [x] **Paddle's own page, and a failed payment** — merged 2026-09-25 (PR #105).
     - 1c-ii. [x] **A bigger size as members grow, and paying before the trial ends** — merged 2026-09-25 (PR #109).
     - 1c-iii. [x] **A smaller size** — merged 2026-09-25 (PR #112).
   - 1d. **Indian gyms through Razorpay** (card or bank account; UPI, up to ₹15,000 a month, once Razorpay switches it on for the account; no GST until Kd is registered, then on top: RULINGS 2026-09-29). Subscriptions switched on by 2026-09-29. Split that day in three, as 1a–1c were:
     - 1d-i. [x] **Subscribe in rupees** — merged 2026-09-30 (PR #136).
     - 1d-ii. [x] **A failed payment paid, a card changed, a plan cancelled** — merged 2026-10-01 (PR #144).
     - 1d-iii. **A bigger or smaller size.** Razorpay refuses to change what an Indian card, UPI or bank mandate charges (tried 2026-10-01), so a new size is a new plan the gym approves in Razorpay's window. Split that day in two:
       - 1d-iii-a. [x] **A bigger size** — merged 2026-10-01 (PR #146).
       - 1d-iii-b. [x] **A smaller size** — merged 2026-10-01 (PR #148).
     - 1d-iv. [ ] **UPI AutoPay** (Kd, 2026-10-21: *"KEEP UPI TO ROADMAP WILL DO LATER"*): switched on in Razorpay's dashboard (Subscriptions, Settings, UPI) and checked in its window. Razorpay takes UPI and cards only up to ₹15,000 a debit; since 4b-i every rupee size is under it (₹6,499 the most), so no size needs a bank mandate.
   - 1e. [x] **Paddle's window filled in** — merged 2026-10-01 (PR #142).
   - 1f. [x] **The two extra passes' fixes** — merged 2026-10-01 (PR #149).
   - 1g. [x] **Keep my plan for a Paddle plan set to end** — merged 2026-10-20 (PR #325).
2. **Trials enforced** (split 2026-09-08 after Kd's trial-abuse ruling; no approval queue, ever).
   - 2a. [x] **The price list, the 10-day gym trial at 200 members, no individual trial, one free scan a day** — merged 2026-09-24 (PR #101).
   - 2b. [x] **One free trial per person, however the email is spelled** — merged 2026-10-16 (PR #293).
   - 2c. [x] **One device, one free trial: the browser mark** (the stores' half is Stage 5 item 21) — merged 2026-10-17 (PR #302).
   - 2d. [x] **The trial belongs to the gym** — merged 2026-10-16 (PR #297).
   - 2d-ii. [x] **A gym that pays during its free trial is checked until the money is taken** — merged 2026-10-16 (PR #301).
   - 2e. **Allow now, look later** (split 2026-10-17 in two): the "have a look" list for weaker clues (an email to Kd until the admin panel; pause and remove already exist), with the gyms 2d puts on it, which Kd removes from his admin page once it is built (Kd, 2026-10-16), and the second-trial code for a real owner of two gyms; the ended-trial box gets a "Contact us" line (an email address until the website is online; Kd, 2026-10-16).
     - 2e-i. [x] **The second-trial code and "Write to us"** — merged 2026-10-17 (PR #305).
     - 2e-ii. [x] **The "have a look" warnings** — merged 2026-10-17 (PR #308).
   - 2f. **Paying during the trial** (Kd, RULINGS 2026-09-29 and 2026-09-30).
     - 2f-i. [x] **Paying in the trial means paying today** — merged 2026-09-30 (PR #140).
     - 2f-ii. ~~"Start my plan now" for a gym that kept its trial~~ **Struck 2026-09-30, never built** (RULINGS that day): paying in the trial always starts the plan now.
   - 2g. [x] **A limit on creating gyms** — merged 2026-10-17 (PR #307).
   - 2h. [x] **The two extra passes' fixes** — merged 2026-10-17 (PR #310).
3. ~~Gym-collects-from-members~~ **Re-planned 2026-09-22 as Stage 2 item 18** (18c is this line; 18a, 18b and the Connect buttons are new).
4. **The price list of 2026-12-09** (Kd, `rulings/2026-12-09-business-prices-plan.md`; `handoff/2026-12-09-business-prices-plan.md` keeps the plan: read both before any plan). Built in feature folder 1 (Kd, 2026-12-09), started by name.
   - 4a. **The free trial, then two smaller sizes in dollars** (split 2026-12-16 in two; Kd changed the trial at 4a's plan, `rulings/2026-12-16-4a-i.md`; `handoff/2026-12-16-4a-i.md` keeps the line as first written):
     - 4a-i. [x] **A business's free trial: 15 days, up to its biggest size, 5 photo scans for each member in all** · merged 2026-12-16 · PR #837
     - 4a-ii. [x] **Two smaller sizes in dollars: $39 for up to 50 members, $59 for up to 100** · merged 2026-12-16 · PR #839
   - 4b. **India's own price list** (split 2026-12-16 in two; `handoff/2026-12-16-4b-i.md` keeps the line as first written):
     - 4b-i. [x] **India's own price list, 3 photo scans a day** · merged 2026-12-16 · PR #842
     - 4b-ii. [x] **Paid only from India** · merged 2026-12-17 · PR #845
   - 4c. [x] **The two extra passes over 4a and 4b** · merged 2026-12-17 · PR #848
   - 4d. [x] **A new business's country fills itself in, and the owner can change it** · merged 2026-12-17 · PR #847

## Stage 4 — Launch readiness

1. [ ] **Built as Stage 5 item 21a (Kd, 2026-11-07).** Deploy: a server, a domain, secrets in the platform, automatic deploy from main, health checks, the worker running (DPDP day-14 purge must run before the first real sign-up). **The api and the worker mount ONE `PHOTO_DIR` volume** (19b-ii-a's review: the purge removes a deleted person's post photos from the worker; neither compose file shares the folder today, and a purge that finds no file logs `dpdp.purge.photo_files_left`); it goes away when photos move to R2 (item 4). **Kd chooses the support address first** (RULINGS 2026-10-05: not chosen yet): it is set as `SUPPORT_EMAIL`, production does not start without it, and members read it on a gym's Updates. The web build sets `VITE_APP_VERSION`, which every consent row stores as the build that showed the words (4b-i); until it does, a build says `web-dev`. The meal scanner's `GEMINI_API_KEY` on Google billing with a monthly budget before the first real user: the free plan lets Google read the photos and cannot serve the EU or the UK (its terms, read 2026-09-15). The USDA food table is loaded once per environment by `apps/api/tools/import-usda.ts` after the migrations run (7a-iii-a), production included. **Also (found by Stage 4 item 10's review):** every per-address limit reads the whole IPv6 address, so one IPv6 host can rotate addresses past them; group IPv6 by /64 for the limits, and keep `trustProxy` to the one proxy in front. **The web host sends `Content-Security-Policy: frame-ancestors 'self'` for every page but a gym's public page with `?embed=1`** (18d-ii's review: no other site may frame the console; the policy written into the page cannot carry it, so until then the console draws nothing inside another site's frame, `FrameGuard.jsx`).
2. [ ] Backup and restore drill performed; the secrets escrow list.
3. [ ] Consent screens for health data and the camera; terms and privacy notice (the app's privacy policy and terms of use first, as Stage 5 item 21b, Kd 2026-11-07) written by us with no lawyer (Kd, 2026-10-23, `rulings/2026-10-23-18u-i.md`: Common Paper's free agreements for the businesses' side, each law's own list, what the code really does); a sole proprietorship — the only form Kd can take (RULINGS 2026-09-15); no insurance before launch (Kd, 2026-10-23). Also here: the exercise GIFs and the photos under `apps/web/public` (about 190 files, counted 2026-09-15) came with the old frontend and carry no licence record; check or replace them before launch, since the app shows them to everyone and the repository is public. **Also here, from the member list's plan (2026-09-19; spec Part 3 §9.12):** a gym's uploaded list is other people's data held FOR the gym, so the terms need a data-processing agreement with each gym (GDPR Art 28; standard contractual clauses for an EU gym, since the company is in India), the gym's promise that it may share the list and have its members emailed, and the invite email's footer checked against US, Canadian, UK/EU and Australian rules (the gym's postal address, both names, unsubscribe). Research, not advice; no lawyer since 2026-10-23. **2026-10-12: the exercise GIFs are replaced by Kd's own generated clips (Stage 5 item 62), which ends their licence question; the photos' still stands.** **Also here, from 3e-i (2026-10-13; spec Part 3 §10.10):** a signed waiver (the typed name, the words, the time) stays with the gym after the person deletes their account, as the gym's proof. **Ruled 2026-10-13 (`rulings/2026-10-13-3e-i.md`): six years after the account is deleted, then removed (Stage 2 item 3e-iii);** what our terms say about it is written with them (no lawyer, 2026-10-23).
4. [ ] Image storage on R2 (meal photos with 7-day deletion, avatars, gym logos, and a business website's photos with their small copies: Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`). **To decide in its plan (19b-i's review):** a gym's posts keep their photos until staff remove the post, with no cap a gym (4 photos of 1 MB a post since 19b-iv, 60 posts an hour a member of staff); a cap or an age for them is set before the photos move to paid storage. **Also (19b-ii-a):** a post of four full-size photos holds the server while its request is read (about 100 ms on battery before 19b-iv; 35 ms on mains since, HANDOFF 19b-iv), and since 19b-ii-a any member a gym lets post can send one (10 a day each); photos go straight to storage here, one request each, so no post's request carries them.
5. [ ] The pricing questions still open with Kd: ~~the INR book after the USD raise~~ (**closed 2026-09-22: one price list for every country, the INR book goes**); the yearly book; "custom above 2,100" has no route in (**2026-09-22: it reads "contact us"**; **the top band is 2,000 since 2026-09-24**). (The USD bands and the individual's $10 were ruled on 2026-09-15.)
6. [ ] Camera accuracy list (from the archive): rest billed as squatting, a too-shallow squat says nothing, constant voice coaching, 12 vs 15 frames a second, person-check tuned on a different model, degradation ladder, choosing which person is the user, follow-the-demo mode. **Taken into Stage 5 item 52 (2026-10-12): each fault is fixed in the phone's engine with its test, and this box is ticked with it.**
7. [x] **The meal scanner on Gemini 3.5 Flash-Lite** — merged 2026-09-16 (PR #72).
8. [ ] **Packaged products without the live Open Food Facts search.** Being built as Stage 5 33b-iii-a to -d (Kd, 2026-10-30), which keep the whole world's products rather than the markets' (their country tags are unreliable), read the export into two tables and update nightly. Still owed here: the free public file below (section 4.6), the first load, and switching on the nightly update with `PACKAGED_FOOD_UPDATES=on` and `OPEN_FOOD_FACTS_CONTACT` (`RUNBOOK/load-packaged-food-lists.md`). Until the lists are loaded, the food search shows no packaged products and a barcode finds nothing. Its API documentation (read 2026-09-14) allows 10 searches a minute per IP address — our server's one address, for every user together — says not to search as the person types, and asks an app with a lot of traffic to use its free daily export instead. Import the export (1,275,171,186 bytes compressed, measured 2026-09-14; keep products sold in the markets, with nutrition per 100 g) into a table of its own, never mixed into the app's food list, and search it there — loaded once, then refreshed from their newest file once a week by the worker (their file is remade daily; weekly is enough for packaged products); the phone's barcode scan (Stage 5 item 5) may ask their product API from each phone instead; send the User-Agent it asks for (app name, version, a contact). The Open Database License, read the same day, allows commercial use: the notice already under the search box (section 4.3) stays, and a copy built from the export must come with a free public file giving the method of making it — the import's filter (section 4.6); the app's own list beside it stays the app's (4.5).
9. [x] **The app becomes 18+** — merged 2026-10-14 (PR #266).

10. [x] **Sign-up survives a whole gym arriving at once** — merged 2026-10-02 (PR #153).

11. [x] **The API talks to the database on ten connections** — merged 2026-10-02 (PR #156).

12. [ ] **The front page** (built now, not last: Kd, 2026-11-14, `rulings/2026-11-15-12a-front-page.md`)
       - 12a. [x] **The front page at getkwazo.com** — merged 2026-11-15 (PR #551).
       - 12a-ii. [x] **The front page on every screen** — merged 2026-11-15 (PR #552).
       - 12b. [ ] The list of gyms that said yes to being shown, by city, each opening its page and lead form (20c-iv): not in 12a's design; Kd to say whether he still wants it.
       - 12c. [x] **The front page in Kd's new design** — merged 2026-12-08 (PR #764).

13. [x] **A gym that stops paying is never closed by the clock** — merged 2026-10-02 (PR #158).

14. [x] **A gym gone for good: its member list is deleted after 6 months** — merged 2026-10-15 (PR #278).

15. **A gym accepts our terms when it is created** (RULINGS 2026-10-08; Folder A's last job, with item 3's words, written by us: no lawyer since 2026-10-23): on Create, a tick of its own for the terms and the data agreement, each opening its text; the version, the time and who agreed are kept, and a later version asks the owner again. Acceptance online is enough; no paper. Split 2026-12-03 in three (`rulings/2026-12-03-15a.md`):
    - 15a. [x] **Our Business Terms and Data Processing Agreement** — merged 2026-12-04 (PR #730).
    - 15b. [x] **The Terms of Use, the Privacy Policy and Washington's page rewritten** — merged 2026-12-04 (PR #732).
    - 15c. [x] **The tick on Create** — merged 2026-12-04 (PR #735).
    - 15d. [x] **Owners emailed before a new version** — merged 2026-12-04 (PR #738).

16. [x] **S1 · The server's ready-made parts updated** · merged 2026-10-22 · PR #333

17. [x] **S2 · Changes only from KWAZO's own website** · merged 2026-10-22 · PR #334

18. **Live updates** (Kd, 2026-10-24, `rulings/2026-10-24-18u-ii-b.md`): one open line from each console tab on screen, kept apart from the servers that load pages; when something changes, the server tells that gym's open tabs what to read again, through the normal checked route; the 30-second checks go. Web folder 2, straight after 18u-ii-b (split 2026-10-24: two terminals).
    - 18-i. [x] **The open line, and a person's page** · merged 2026-10-25 · PR #358
    - 18-ii. [x] **The check-in log and the Leaderboard on the open line** · merged 2026-10-25 · PR #360
    - 18-iii. [x] **The two extra passes' fixes** · merged 2026-10-26 · PR #364

19. [ ] **The real site under heavy load, before launch** (Kd, 2026-10-24): the live server tested with thousands of pretend staff and members at once, at launch size, then 10 and 100 times it; more than one api server; alarms when answers slow down. After item 1. Meal photos too (Kd, 2026-10-30): a waiting line so a rush waits seconds instead of being refused, and OpenAI's top level ($500 of credit, 30,000 requests a minute).
20. [ ] **Cheaper scan models tried on Kd's eight plates** (2026-10-30): today's price list has vision models below Luna, none tested. Foods found, calories and cost side by side, for cents; the choice is Kd's.
21. [ ] **A lost database connection must not end the api** (item 33's data pass, 2026-11-01): `postgres` 3.4.9 threw uncaught when a connection ended during a transaction, and every gym stops with it. Read upstream's fix, then a test that ends one.
22. [ ] **A daily ceiling on what the scanner spends** (before publishing, not the closed test: Kd 2026-11-09; each tester's own plan caps the test since 14c) (item 33's security pass, 2026-11-01): past Kd's amount scanning turns off and Sentry is told; refuse a photo over about 2,000 px. Its switch, the day's spend and Kd's amount are shown on the admin page (Kd, 2026-12-29, `rulings/2026-12-29-14-admin-control-plan.md`).
23. [ ] **Every other route's body, read before sign-in** (item 33's security pass, 2026-11-01): the photo routes settle who is asking first; the others read up to Fastify's limit first. Measure at full size. And a lost reply to a photo scan costs a use (its data pass, L11): plan it.
24. [x] **The old password sign-in closed on the server** — merged 2026-12-05 (PR #742).
25. [x] **Shared computer and Switch person** — merged 2026-12-05 (PR #745).
26. [x] **Owners told of risky changes, and a code before the Square account changes** — merged 2026-12-05 (PR #748).
27. [x] **An email when an account signs in on a new browser or phone** — merged 2026-12-06 (PR #753).
28. [x] **The two extra passes' fixes** over sign-in (25 to 27) — merged 2026-12-06 (PR #756).
29. **The member pages leave the website** (Kd, 2026-12-07, `rulings/2026-12-07-member-web-off-1.md`): members use the phone app; the console and the kept pages stay. Two parts, then the feature's two extra passes:
    - 29a. [x] **Sign-in opens the console only** — merged 2026-12-07 (PR #758).
    - 29b. [x] **The member-only files deleted** — merged 2026-12-07 (PR #762).
30. [ ] **The server moves to Hetzner** (Kd, 2026-12-09, `rulings/2026-12-09-business-prices-plan.md`; the plan in `handoff/2026-12-09-business-prices-plan.md`): once KWAZO is live in both stores and before any business is approached. Stage 4 item 2 first; the region and the machine settled in its plan. The website and the business pages' address (`kwazo.fyi`) behind Cloudflare's free cache, so the businesses' pages cost no data (Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`). Risky. Also here (Q14's advice; Kd, 2026-12-22, `rulings/2026-12-22-q14-advice.md`): once Cloudflare is in front, check that it really keeps a website's photos, and clear them from it the moment a website is switched off or taken down (until then a shared cache may keep one five minutes: Q14-a).

## Stage 5 — The phone app

**Re-planned 2026-10-12 (Kd, RULINGS that day; spec Part 6 §16 and Part 2 §11).** It replaces 2026-09-22's first and second version: the phone app gets EVERY member feature except the chatbot, in one list, and the Exercise Library, the Workout section and camera form tracking are a side of their own. Four folders on Kd's own laptop, three running at a time since 2026-10-26 (two before): **feature folders 1 and 2** build the features, **exercise folders 1 and 2** build the exercises. A numbered line below is a STEP of one or more jobs: the terminal that reaches it splits it here first, as any line. ONE Expo app for Android and iPhone from one code, the MEMBER's alone. Android first; the iPhone version is feature folder 2's item 41, begun 2026-12-05 with no iPhone and no Mac (Kd, `rulings/2026-12-05-iphone-plan.md`; until then it waited for the Apple developer account, $99 a year, and an iPhone). **Google's closed test (12 testers for 14 days) starts when the app is completely built**, not with a small first build (Kd, 2026-10-12). No member screen is built for the browser any more; the member web stays as it is until his word to delete it (RULINGS 2026-09-21).

**Feature folder 1 — `D:\Projects\ai-home-gym`: getting into the app, and the member's gym.**

10. [x] **The empty app, on Kd's phone** — merged 2026-10-13 (PR #237; ticked with 11b, on Kd's look at the phone).
    - 10a. [ ] **The website styles' speed test** (Kd, 2026-12-24, `rulings/2026-12-23-q13b.md`, `rulings/2026-12-24-q13c.md`, `rulings/2026-12-25-q13d.md`): the ten website styles that move, measured on this laptop and Kd's Android phone; the steps are at the end of `handoff/2026-12-23-q13b.md`. Before the live server is next updated (the update of 2026-12-27 went without it: Kd, `rulings/2026-12-27-41k-iv.md`). Risk: none to a person; Opus high.
11. **The look, and five tabs**: Dashboard · Workout · Food · Gym · Me (the first was "Today" until Kd's word on 2026-10-13; split 2026-10-13: the pictures first, as the console's were). The look is the MEMBER WEB's own, fitted to a phone, dark only (`rulings/2026-10-13-stage5-11a-phone-look-pictures.md`).
    - 11a. [x] **The look as pictures** — merged 2026-10-13 (PR #246).
    - 11b. [x] **The look in the app** — merged 2026-10-13 (PR #250).
12. **Sign-in** (split 2026-10-13: the server part needs no phone). Risky; the two extra passes run once, after 12d and before anybody else uses the app. Apple sign-in comes with the iPhone version (item 41k).
    - 12a. [x] **The server learns a phone, and one phone at a time** — merged 2026-10-13 (PR #254).
    - 12b. **Sign in on the phone by email code** (split 2026-10-13: the robot check needs a package and a page of its own).
        - 12b-i. [x] **The sign-in itself** — merged 2026-10-14 (PR #256).
        - 12b-ii. [x] **The robot check on the phone** — merged 2026-10-14 (PR #263).
    - 12c. [x] **"Before you start" on the phone** — merged 2026-10-14 (PR #271).
    - 12d. [x] **Sign in with Google on the phone** — merged 2026-10-27 (PR #369).
    - 12e. [x] **Sign-in's new look** · merged 2026-11-08 · PR #502
    - 12f. [x] **The same phone is not a new one** — merged 2026-12-07 (PR #761).
13. **Invitations and Join** (spec Part 3 §10.2; split 2026-10-27: the email's button needs the app's own web address).
    - 13a. [x] **Join on the phone** — merged 2026-10-27 (PR #372).
    - 13b. [ ] **The invitation email's button opens the app**, and on a phone without it the store buttons. Waits for the website's own address (Stage 4 item 1) and the app on the store (item 21): Android opens an app from a web link only when that https address names the app.
14. **Setup**: the eleven screens and the plan, the health question, Safe mode, the consent taps (split 2026-10-27 in three).
    - 14a. [x] **The first seven questions** — merged 2026-10-27 (PR #373).
    - 14b. [x] **The health question, Safe mode and its tap, and Food** — merged 2026-10-28 (PR #375).
    - 14c. [x] **Your plan and Finish, and the place that invited you; setup in front of the tabs** — merged 2026-10-28 (PR #377).
    - 14d. [x] **A look at the Dashboard, then setup** · merged 2026-11-08 · PR #499
    - 14e. **The app for 16 and over, and "I agree" at the start** (Kd, 2026-12-05, `rulings/2026-12-05-14e-plan.md`: 16 and over, 18 in India and wherever a country's law says so or is unread; three jobs, each cut for a reason the rulings file names; `handoff/2026-12-05-14e-plan.md` keeps the plan). Risky, Opus xhigh; the two extra passes run once, before any store version lets in somebody under 18.
      - 14e-i. [x] **The app for 16 and over** — merged 2026-12-05 (PR #750).
      - 14e-i-b. [x] **A parent signs when a 16- or 17-year-old buys in the app** — merged 2026-12-06 (PR #752).
      - 14e-i-c. [x] **Change your date of birth in Settings, as Strava does** — merged 2026-12-07 (PR #757).
      - 14e-ii. [x] **Businesses invite members of 16 and 17** — merged 2026-12-17 (PR #851).
      - 14e-ii-b. [x] **A parent signs the waiver on the phone when a 16- or 17-year-old joins** — merged 2026-12-19 (PR #861).
      - 14e-iii. [ ] **Google Play's own age check, and the store says 16 and over**: where Play gives a person's age range, the app uses the younger of it and the date typed (a new package, in beta); Play Console's target ages, content rating and page words, Kd's clicks guided. Before production; waits (Kd, 2026-12-11: *"will do it later"*, `rulings/2026-12-11-21e-i.md`).
    - 14f. [x] **A shorter setup** — merged 2026-12-08 (PR #766).
15. **The pass** (spec Part 3 §12.2) and the days you came (split 2026-10-28 in three: the pass first).
    - 15a. [x] **Show my pass** — merged 2026-10-28 (PR #378).
    - 15b. [x] **Attendance (Days you came)** — merged 2026-10-28 (PR #381).
    - 15c. [x] **A pass with no signal** — merged 2026-10-29 (PR #383).
16. **Classes and booking with the waitlist, and personal training; then My membership and receipts** (split 2026-10-29 in three; 18c, Pay {gym}, was dropped 2026-10-15). Risky; the two extra passes ran once, after 16c (2026-10-29, PR #392).
    - 16a. [x] **Classes** — merged 2026-10-29 (PR #385).
    - 16b. [x] **Personal training** — merged 2026-10-29 (PR #388).
    - 16c. [x] **My membership and receipts** — merged 2026-10-29 (PR #390).
    - 16d. [x] **My membership shows its terms** — merged 2026-11-05 (PR #470).
    - 16e. [ ] **A receipt shows the business's tax numbers** (Kd, 2026-12-25, `rulings/2026-12-25-web-jobs-plan.md`; spec Part 3 §14.9, 30c): the receipt in My membership reads as the desk's does, with its name (Tax invoice in India), the tax numbers, the place of supply and the codes. After Stage 2's 30a. Screen; Opus high.
17. **The gym's page**: Updates (post, photos, react, report, block), Events, Leaderboard, Challenges, a person's profile (spec Part 3 §15). Split 2026-10-29 in four (the browser's four pages are more than one terminal); comments added 2026-10-30. Risky; the two extra passes ran once, after the last of them (2026-11-02, PR #436).
    - 17a. [x] **Updates: read, react, report, block** — merged 2026-10-30 (PR #398).
    - 17b. [x] **Post an update** — merged 2026-10-31 (PR #405).
    - 17e. **Comments, replies and their reactions** (split 2026-10-31: members on the phone first).
      - 17e-i. [x] **Comments on the phone** — merged 2026-10-31 (PR #409).
      - 17e-ii. [x] **Comments in the console** — merged 2026-10-31 (PR #411).
    - 17c. **Events, the Leaderboard and a person's profile** (split 2026-10-31: Events first).
      - 17c-i. [x] **Events on the phone** — merged 2026-10-31 (PR #415).
      - 17c-ii. **The Leaderboard, Hide me and a person's profile** (split 2026-11-01: the board first).
        - 17c-ii-a. [x] **The Leaderboard, Hide me and Your Rank** — merged 2026-11-01 (PR #421).
        - 17c-ii-b. [x] **A person's profile** — merged 2026-11-01 (PR #428).
        - 17c-ii-c. [x] **Your own profile picture** · built as 44d · merged 2026-12-24 · PR #889 · no background picture (Kd, `rulings/2026-12-25-17c-ii-c.md`)
    - 17d. [x] **Challenges** — merged 2026-11-02 (PR #432).
18. **Inbox, Contact the gym, and phone notifications** (spec Part 3 §16.1; Part 6 §6; split 2026-11-02: the Inbox needs no Firebase). Risky; the two extra passes ran once, after the last of them (2026-11-03, PR #456).
    - 18a. [x] **Inbox and Contact the gym on the phone** — merged 2026-11-02 (PR #440).
    - 18b. **Phone notifications** (split 2026-11-02; Kd's Firebase project `kwazo` made that day).
       - 18b-i. [x] **A gym's messages as phone notifications** — merged 2026-11-03 (PR #443).
        - 18b-ii. **A place is free, and a comment or reply on your post** (split 2026-11-03: places first).
          - 18b-ii-a. [x] **A place in a class or an event** · merged 2026-11-03 · PR #451
          - 18b-ii-b. [x] **A comment or reply on your post** · merged 2026-11-03 · PR #453
19. **Settings and account** (split 2026-11-03 in four: Settings first). Risky; the two extra passes ran once, after the last of them (2026-11-06, PR #486).
    - 19a. [x] **Settings on the phone** — merged 2026-11-04 (PR #459).
    - 19b. [x] **Download my data, delete my account and undo** · merged 2026-11-04 · PR #465
    - 19b-ii. [x] **An owner hands the gym over before deleting their account** · merged 2026-11-05 · PR #468
    - 19c. [x] **Change email** · merged 2026-11-05 · PR #472
    - 19d. [x] **Notification switches that save** · merged 2026-11-05 · PR #475
    - 19e. **Your training's notifications** (split 2026-11-05: what the person sets first): a workout reminder (days and a time), a meal reminder, a streak reminder, badges and the weekly summary, each with its switch, for everyone (Kd, 2026-11-05, `rulings/2026-11-05-19d.md`); taken from item 38.
      - 19e-i. [x] **Workout and meal reminders** · merged 2026-11-06 · PR #479
      - 19e-ii. [x] **The streak reminder, badges and the Sunday summary** · merged 2026-11-06 · PR #482
      - 19e-iii. [x] **A reminder moved later today still comes** · merged 2026-11-09 · PR #514
20. **What the gym side adds for members**, each after its web job: the waiver (3e), the membership agreement signed in the app (18u), the referral link (20e), the member photo (5b-vi), saving their card (18d-ii), buying from the gym (18k), stopping a membership (18l), a gym's plan for a member (19e). Split 2026-11-06, one part a terminal, each when its web job is built: the referral link first.
    - 20a. [x] **Invite a friend** · merged 2026-11-07 · PR #490
    - 20b. [x] **Sign the waiver** · merged 2026-11-07 · PR #493
    - 20c. [x] **Sign the membership agreement** · merged 2026-11-07 · PR #496
    - 20d. [x] **Add my card** · merged 2026-11-11 · PR #521
    - 20e. [x] **Remove my card** · merged 2026-11-11 · PR #524
    - 20f. [x] **Pay what I owe** · merged 2026-11-12 · PR #526
    - 20g. [x] **Buy in the app** · merged 2026-11-12 · PR #530
    - 20h. [x] **Payment received** · merged 2026-11-12 · PR #534
    - 20i. **Buy a repeating membership** (18k-iv's server, `rulings/2026-11-12-18k-iv.md`; split 2026-11-13: the bank's check needs Square's newer way tried first).
      - 20i-i. [x] **Buy a repeating membership with the card saved in the app** · merged 2026-11-13 · PR #536
      - 20i-ii. [x] **The bank's check on the phone** · merged 2026-11-14 · PR #545
    - 20j. [x] **A promo code on Buy** · merged 2026-11-13 · PR #543
    - 20k. [x] **Cancel and keep a membership on the phone** · merged 2026-11-13 · PR #540
    - 20l. [x] **Add card from the business's request** · merged 2026-11-21 · PR #567
21. **Release** (split 2026-11-07, Kd: the release is prepared alongside the building, and Google's closed test starts as soon as the app can be installed from Google Play, without waiting for workouts or exercises; `rulings/2026-11-07-21-closed-test-early.md` keeps the line as first written and Google's rules as read that day).
    - 21a. **The server online, free for the test** (split 2026-11-08: the server first; on AWS's free plan in Sydney, Oracle having refused Kd's card; `handoff/2026-11-09-21a-i.md` keeps its line as first written).
      - 21a-i. [x] **The server at its own https address** · merged 2026-11-09 · PR #509
      - 21a-ii. [x] **Errors, backups, notifications and the food lists on the server** · merged 2026-11-09 · PR #513
      - 21a-iii. **Security updates** (Kd, 2026-11-09, `rulings/2026-11-09-21a-iii.md`; split that day: zod 4.6.7 guards only lists with a limit, measured).
        - 21a-iii-a. [x] **A size limit on every list sent to the server** · merged 2026-11-09 · PR #515
        - 21a-iii-b. [x] **zod 3 to zod 4** · merged 2026-11-10 · PR #516
        - 21a-iii-c. [x] **Sign-in before a large body is read, and node-forge 1.4.1** · merged 2026-11-10 · PR #520
    - 21b. **The privacy policy, the terms of use and the account-deletion page** (moved to feature folder 2, Kd 2026-11-08; split that day: the deletion page needs a sign-in of its own).
      - 21b-i. [x] **The Privacy Policy, the Terms of Use and Washington's page** · merged 2026-11-08 · PR #505
      - 21b-ii. [x] **The "Delete your account" page** — merged 2026-11-09 (PR #507).
    - 21c. **The store version and Play Console** (split 2026-11-15 in two, the store's app first; `handoff/2026-11-15-21c-i.md` keeps the line as first written).
      - 21c-i. [x] **The store version on Kd's phone** · merged 2026-11-15 · PR #557
      - 21c-ii. [x] **KWAZO on Google Play's closed test** · merged 2026-11-16 · PR #560
    - 21d. [ ] **Google's closed test**, 14 days, at least 12 testers: starts once 21a to 21c, 21f, 12e, 14d, 31h and Stage 2's 14a-i and 14a-ii are done (testers have what their plan gives; one who tests KWAZO Pro buys it as a store's test purchase: Kd, 2026-12-29, `rulings/2026-12-29-14c.md`), never waiting for workouts or exercises, which arrive by update. Production access is applied for the day after, while at least 12 testers are still in; publishing waits for the finished app.
    - 21e. **Paying in the app and production** (planned 2026-12-05 on Kd's prices, $7.99 a month and $69.99 a year, and his free plan, `rulings/2026-12-05-21e-plan.md`; split in six, buying first; `handoff/2026-12-05-21e-plan.md` keeps the line as first written and the plan).
      - 21e-i. [x] **A purchase on Google Play reaches the server** · merged 2026-12-13 · PR #794
      - 21e-ii. [x] **The plan page and Buy on the phone** · merged 2026-12-13 · PR #817
      - 21e-iii. [x] **What only the paid plan has** · merged 2026-12-14 · PR #823
      - 21e-iv. **The free plan's limits** (split 2026-12-14 in two: the history alone touches as many places as 21e-iii; the other two are the Workout section's; the line as first written is in `handoff/2026-12-14-21e-iv-a.md`).
        - 21e-iv-a. [x] **7 days of history** · merged 2026-12-14 · PR #825
        - 21e-iv-b. [x] **2 saved workouts of 5 exercises, and the camera on the starter exercises** · merged 2026-12-15 · PR #829
      - 21e-v. [x] **The two extra passes over paying in the app** · merged 2026-12-25 · PR #901
      - 21e-vi. [ ] **Production**: Stage 4 item 22 first; the store page's words and pictures with workouts and the camera; a business address; then published, on the free plans until the first paying customer, AWS's credit nearly used or sign-ins near Resend's free limit (`rulings/2026-12-05-release-487003.md`). The iPhone version is feature folder 2's item 41 since 2026-12-05 and no longer waits for this.
    - 21f. [x] **Minutes in the app** · merged 2026-11-09 · PR #512
    - 21g. [x] **The KWAZO wizard: the app's icon, opening screen and store pictures** · merged 2026-11-15 · PR #556
    - 21h. **Google Play's three notes for the next version** (Kd, 2026-12-05, `rulings/2026-12-05-release-487003.md`); none stops production; 21h-i before 21e-vi.
      - 21h-i. [x] **The store version's code shrunk and scrambled** · merged 2026-12-18 · PR #855
      - 21h-ii. [ ] **No old Android 15 window settings**: ours changed, a library's patched until it ships its own fix.
      - 21h-iii. **KWAZO on every device and shape** (Kd, 2026-12-19: *"it should work in all devices and shapes"*, `rulings/2026-12-19-21h-iii-a.md`; split in three, the line as first written in `handoff/2026-12-19-21h-iii-a.md`): phones upright; tablets, opened folding phones and the iPad turn.
        - 21h-iii-a. [x] **The look on big screens, and the main pages sideways** · merged 2026-12-20 · PR #862
        - 21h-iii-b. [ ] **Every other page sideways**: Food's, the Gym's, the Library's, Progress, Achievements, sharing, KWAZO Pro and Running's pages, walked the same way and put right.
        - 21h-iii-c. [ ] **KWAZO on iPad**: an iPad app too, turning at any window size, the iPhone upright; the iPad on the iPhone walk's list and its App Store pictures; before anything goes to Apple (41m).
    - 21i. **Extra photo scans for a member of an Indian business** (Kd, 2026-12-09, `rulings/2026-12-09-business-prices-plan.md`; the plan in `handoff/2026-12-09-business-prices-plan.md`): 100 scans for ₹49, paid once through the store (now 150 for $1.99, ₹99 in India, for a member of any paying business: 21l). After 21e-i, 21e-ii and Stage 3's 4b; its two extra passes ride 21e-v if that has not run.
      - 21i-i. [x] **A pack bought on Google Play reaches the server** · merged 2026-12-15 · PR #831
      - 21i-ii. [x] **Buy more scans on the phone** · merged 2026-12-16 · PR #833
      - 21i-iii. [ ] **The extra scans proved on Google Play before testers get them** (Kd, 2026-12-16, `rulings/2026-12-15-21i-ii.md`): on the release day of the first version with Buy, that version on internal test first; `kwazo_scans_150` at $1.99, ₹99 in India, and KWAZO Pro's ₹199 and ₹1,499 in India, once 21l is merged (Kd, 2026-12-25, `rulings/2026-12-25-india-pro-price-plan.md`, `rulings/2026-12-25-21l.md`; was `kwazo_scans_100` at ₹49, India only); a licence tester's pack bought, a scan used, refunded, RevenueCat's record read each time (21i-i's H2); KWAZO Pro's Monthly and Yearly bought too, and the pack restored on a second account (21e-v); only then to testers (`RUNBOOK/google-play.md`). Risky.
    - 21j. [x] **The dark bar that comes in at the top as a page scrolls** · merged 2026-12-13 · PR #820
    - 21k. [x] **A declined card's third try is never lost** · merged 2026-12-19 · PR #860
    - 21l. [x] **India's own price for KWAZO Pro, and 150 extra photo scans for $1.99 (₹99 in India) in every country** · merged 2026-12-26 · PR #906
    - 21m. [x] **The KWAZO sun: a new logo in the wizard's place, on the icon, the opening screen, notifications, the stores and the website's tab** · merged 2026-12-27 · PR #917
    - 21n. **KWAZO made fast and light** (Kd, 2026-12-27, `rulings/2026-12-27-21n-plan.md`; what was measured and the plan of each job in `handoff/2026-12-27-21n-plan.md`): feature folder 1's, three jobs; nothing removed from any feature, no new package, no cost; 21n-i before the next store version (21i-iii).
      - 21n-i. [ ] **A fast start and a lighter download**: the phone measured first, on a sheet every later job runs again; a page's code loaded when it is first used, the payment library's website code and the 14 unused font files out of the app, a size check at every store build; each change kept only if the sheet shows it saves.
      - 21n-ii. [ ] **Pages show at once**: a page's last answer kept on the phone for its own person, shown at once and read again behind, and not asked again within a short time; only the person's own numbers on the phone's files, nothing of another person's or a business's; all of it gone at sign-out.
      - 21n-iii. [ ] **Smooth screens and a limit on storage**: the three slowest screens of 21n-i's sheet put right and measured again; the map's, the pictures' and the web view's own stores at set sizes, so the whole app stays under 200 MB on a member's phone.
    - 21o. [x] **Four faults Kd named, as one job** — merged 2026-12-29 (PR #943).

**Feature folder 2 — `D:\Projects\ai-home-gym-b`: the member's own day.**

**Also this folder's since 2026-12-29 (Kd, `rulings/2026-12-29-14-admin-control-plan.md`): Stage 2's admin jobs 14c, 14d, 14e, 14b and 14f, in that order, before the stores' release.**

30. **Goals, server side** (Stage 1's 5a; split 2026-10-12). It needs no phone, so it is this folder's first job.
    - 30a. [x] **Keep, change, remove and measure a goal** — merged 2026-10-13 (PR #233).
    - 30b. [x] **The starter set from the setup answers** — merged 2026-10-13 (PR #234).
31. **Today** (Stage 1's 5b), the Dashboard tab (split 2026-10-27: the numbers the server already keeps first).
    - 31a. [x] **The Dashboard as drawn** — merged 2026-10-27 (PR #371).
    - 31b. [x] **Your Goals on the Dashboard** — merged 2026-10-28 (PR #374).
    - 31c. [x] **Recommended For You, by kind and by choice: the plan** — merged 2026-11-03 (PR #448).
    - 31d. **Meal ideas that fit the person** (spec Part 6 §16.6; split 2026-11-03: the server first).
      - 31d-i. [x] **The ideas drawn for the person** — merged 2026-11-03 (PR #449).
      - 31d-ii. [x] **Why, in one line, under each idea on the phone** — merged 2026-11-03 (PR #454).
    - 31e. ~~**Food allergies**~~ — dropped 2026-11-03 (Kd: warn only, `rulings/2026-11-03-31f.md`).
    - 31f. [x] **Suggested or My plan in Recommended For You** — merged 2026-11-03 (PR #458).
    - 31g. [x] **The gym’s meal plan on the phone** — merged 2026-11-08 (PR #500).
    - 31h. [x] **Zero, never a dash, where nothing is recorded yet** · merged 2026-11-08 · PR #503
    - 31i. [x] **The Dashboard’s top picture: Kd’s studio painting in place of the cave** · merged 2026-11-19 · PR #590
    - 31j. [x] **Four top pictures from Kd, whole on every phone** · merged 2026-12-05 · PR #744
32. **Food** (split 2026-10-13: the server part needs no phone).
    - 32a. [x] **A meal sent twice from the phone is saved once** — merged 2026-10-13 (PR #238).
    - 32b. **The Food screen** (split 2026-10-28: logging first).
      - 32b-i. [x] **Log a meal on the phone** — merged 2026-10-28 (PR #376).
      - 32b-ii. **Change a logged meal, your own numbers, saved dishes** (split 2026-10-29: changing meals first).
        - 32b-ii-a. [x] **Change a logged meal, and recent foods** — merged 2026-10-29 (PR #387).
        - 32b-ii-b. [x] **Your own numbers, and saved dishes** — merged 2026-10-29 (PR #389).
    - 32c. **The Food tab drawn again** (Kd's five drawings of 2026-11-14, `rulings/2026-11-14-32c-i.md`; split in three, the page first).
      - 32c-i. [x] **The Food page: the floating bowl, the days as plates, the macros on a plate, Meals, What to eat and Week** · merged 2026-11-14 · PR #544
      - 32c-ii. **The boxes** (split 2026-11-14 in two, Kd's "go": the logging boxes first).
        - 32c-ii-a. [x] **Add food, How much, Your meal, a logged meal, Daily numbers and the Nutrients pantry** · merged 2026-11-14 · PR #546
        - 32c-ii-b. [x] **Your meal plan, What to eat's ideas, your gym's plan, and the "not saved yet" lines** · merged 2026-11-14 · PR #549
      - 32c-iii. [x] **Scan food** · merged 2026-11-14 · PR #550
33. **The meal scan** (Kd, 2026-10-28: the scanner moves to GPT-6 Luna first).
    - 33a. [x] **The meal scan on GPT-6 Luna, thinking off** — merged 2026-10-28 (PR #380).
    - 33a-ii. [x] **Luna checks the scan's unclear food matches** — merged 2026-10-28 (PR #382).
    - 33a-iii. [x] **The better Luna scan prompt, no thinking** — merged 2026-10-31 (PR #408).
    - 33b. **A meal photo with the phone's camera, and barcode scan** (split 2026-10-29 in three: the photo first).
      - 33b-i. [x] **A meal photo on the phone** — merged 2026-10-30 (PR #395).
      - 33b-ii. [x] **"Not this?" and the names Luna saw** — merged 2026-10-30 (PR #397).
      - 33b-iii. **Barcode scan** (split 2026-10-30 in four, Kd's "go", `rulings/2026-10-30-33b-iii-a.md`: our own copy of the lists, no live calls). Risky; the two extra passes run once, after 33b-iii-c, over item 33.
        - 33b-iii-a. [x] **Our own copy of the food lists, and the barcode lookup on the server** — merged 2026-10-31 (PR #403).
        - 33b-iii-b. [x] **Scan a barcode on the phone** — merged 2026-10-31 (PR #414).
        - 33b-iii-c. [x] **Read a label with Luna** — merged 2026-11-01 (PR #418).
        - 33b-iii-d. [x] **The food search and the meal scan read our copy** — merged 2026-11-01 (PR #424).
    - 33c. [x] **A meal photo as the screen showed it, and no box over the camera** · merged 2026-11-17 · PR #572
    - The food hunt (2026-11-30, `reviews/food-bug-hunt-2026-11-30.md`), four jobs before items 36 and 40 (Kd, 2026-11-30: *"yes"*; `rulings/2026-11-30-33d.md`):
      - 33d. [x] **The scanner says what is wrong, and tells Kd** · merged 2026-11-30 · PR #692
      - 33e. [x] **A food the phone cannot read never jams the diary** · merged 2026-12-01 · PR #699
      - 33f. [x] **The food lists: packs read as printed, allergens outlive an edit, and the search finds the food typed** · merged 2026-12-01 · PR #701
      - 33g. [x] **A gym's plan says what is not checked for a diet; the Food page's small faults** · merged 2026-12-01 · PR #706
34. **More food** (split 2026-10-13: the parts on the server need no phone).
    - 34a. [x] **Ten more figures kept with every food in a meal** — merged 2026-10-13 (PR #245).
    - 34b. [x] **The ten figures on the Food screen** — merged 2026-11-01 (PR #429).
    - 34c. **More foods** (7a-i-b; split 2026-10-13 in three: the first needs only the two tables the list already uses).
      - 34c-i. [x] **Healthy everyday foods and more fruit** — merged 2026-10-13 (PR #249).
      - 34c-ii. [x] **The traditional dishes of the US, Canada, Europe, Australia and New Zealand** — merged 2026-10-13 (PR #253).
      - 34c-iii. [x] **Brazil and Asia** — merged 2026-10-13 (PR #255).
    - 34d. **Meal suggestions** (7a; split 2026-10-13 in three: the first needs no phone).
      - 34d-i. [x] **The server makes the day's meal ideas** — merged 2026-10-14 (PR #257).
      - 34d-ii. [x] **The meal ideas after a workout come from the same place** — merged 2026-10-14 (PR #258).
      - 34d-iii. [x] **The ideas on the Food screen, and Recommended For You on the Dashboard** — merged 2026-11-02 (PR #433).
    - 34e. **Your own diet plan** (7c; split 2026-10-14: the server part needs no phone).
      - 34e-i. [x] **The diet plan on the server** — merged 2026-10-14 (PR #264).
      - 34e-ii. **The diet plan on the Food screen** (split 2026-11-02: following the plan first).
        - 34e-ii-a. [x] **Follow your meal plan** — merged 2026-11-02 (PR #439).
        - 34e-ii-b. [x] **Build your own meal plan** — merged 2026-11-03 (PR #442).
    - 34f. **Your week in food** (7d; split 2026-10-14: the server part needs no phone).
      - 34f-i. [x] **The server works out your week in food** — merged 2026-10-14 (PR #269).
      - 34f-ii. [x] **The chart on the Food screen** — merged 2026-11-04 (PR #460).
35. **Progress** (split 2026-10-14: the parts on the server need no phone).
    - 35a. [x] **The predictions on the server** — merged 2026-10-14 (PR #270).
    - 35b. [x] **Weekly challenges on the server** — merged 2026-10-15 (PR #272).
    - 35c. **The Progress screen** (split 2026-11-04 in three, after Kd's drawing of the four tabs).
      - 35c-i. [x] **Progress in four tabs** — merged 2026-11-04 (PR #462).
      - 35c-ii. [x] **Log body measurements on Body** — merged 2026-11-05 (PR #471).
      - 35c-iii. [x] **Achievements** — merged 2026-11-05 (PR #474).
36. [ ] **The weekly plan**: the plan builder on the server (6a), the week screen (6b). Doing a planned workout (6c) is exercise folder 2's item 64. Once the plan names a week's sessions, calories burned joins the starter goals with the plan's own number (RULINGS 2026-10-13). Its Workout tab in Recommended For You takes the three choices and rules of spec Part 6 §16.6.
37. **Running** (item 4; Stage 1's 7b; split 2026-11-05 in seven, Kd's "go", `rulings/2026-11-05-37a.md`: recording first). Its Running tab in Recommended For You takes the three choices and rules of spec Part 6 §16.6.
    - 37a. [x] **Record a run** · merged 2026-11-06 · PR #478
    - 37a-ii. [x] **A voice each kilometre or mile** · merged 2026-11-06 · PR #481
    - 37b. **The map under the run, and hills climbed** (split 2026-11-06: the map first; Kd's "go", `rulings/2026-11-06-37b-i.md`).
      - 37b-i. [x] **The map under the run** · merged 2026-11-06 · PR #484
      - 37b-ii. [x] **Elevation gain** · merged 2026-11-07 · PR #489
    - 37c. **Your runs** (split 2026-11-07 in three: the list and a run's page first; Kd's "go", `rulings/2026-11-07-37c-i.md`).
      - 37c-i. [x] **Your runs and a run's page** · merged 2026-11-07 · PR #491
      - 37c-ii. [x] **Running records** · merged 2026-11-07 · PR #495
      - 37c-iii. [x] **The pace chart** · merged 2026-11-10 · PR #517
    - 37d. **The run plan** (split 2026-11-10 in three, Kd's "go", `rulings/2026-11-10-37d-i.md`: the plan first).
      - 37d-i. [x] **Your run plan** · merged 2026-11-10 · PR #519
      - 37d-ii. [x] **Today's run with the voice** · merged 2026-11-11 · PR #522
      - 37d-iii. **Running in Recommended For You, and your own run plan** (split 2026-11-11 in two, Kd's "go": the Dashboard and Skip step first; `handoff/2026-11-11-37d-iii-a.md` keeps its line as first written).
        - 37d-iii-a. [x] **Running on the Dashboard, and Skip step** · merged 2026-11-11 · PR #523
        - 37d-iii-b. [x] **Your own run plan** · merged 2026-11-12 · PR #527
    - ~~37e. **Routes.**~~ Moved to After launch (Kd, 2026-11-12, `rulings/2026-11-12-37f-i.md`).
    - 37f. **Heart rate from a chest strap or watch** (split 2026-11-12 in two, Kd's "go": connecting it and a run's numbers first).
      - 37f-i. [x] **Connect a heart rate monitor, and your heart rate on a run** · merged 2026-11-12 · PR #532
      - 37f-ii. **The heart rate chart and zones, the voice, and pairing a watch** (split 2026-11-13 in two, Kd's "go": the chart and zones first).
        - 37f-ii-a. [x] **The heart rate chart and your five heart rate zones** · merged 2026-11-13 · PR #539
        - 37f-ii-b. [x] **The voice saying your heart rate, and a watch kept connected by pairing it** · merged 2026-11-13 · PR #542
    - 37g. [x] **A run stands still when the runner does** · merged 2026-11-17 · PR #568
    - The running faults found 2026-11-20 (38, the testers' two among them; Kd: *"i will follow your recommendation , write the briefs"*): four jobs, in this order, each one's design in `handoff/2026-11-23-37h.md` (`rulings/2026-11-23-37h.md`).
      - 37h. [x] **The run's clock never goes back, and a current pace somebody can run** · merged 2026-11-23 · PR #633
      - 37i. [x] **The phone feels whether it is moving** · merged 2026-11-24 · PR #637
      - 37l. [x] **A run keeps recording with the screen off** · merged 2026-11-24 · PR #638
      - CI. [x] **GitHub's checks run at once, each on a machine of its own** (not an item of this list; Kd asked here) · merged 2026-11-25 · PR #642
      - 37j. [x] **Auto-pause and Start use the phone's motion** · merged 2026-11-25 · PR #646
      - 37k. [x] **The line holds still with Auto-pause off** · merged 2026-11-26 · PR #649
    - The hunt's other running faults (Kd, 2026-11-26: three jobs, split where the work differs in kind, `rulings/2026-11-26-37m.md`).
      - 37m. [x] **A saved run always reaches Your runs, and the run plan's faults** · merged 2026-11-27 · PR #652
      - 37n. [x] **Heart rate and the voice** · merged 2026-11-27 · PR #655
      - 37o. [x] **The run's clock against the GPS, sign-out during a run, the map, long runs and the server** · merged 2026-11-27 · PR #659
    - Two more running jobs (Kd, 2026-11-27, after asking about treadmills and the dot's beam: *"yes"*, `rulings/2026-11-27-37p.md`).
      - 37p. [x] **The dot's beam follows the phone** · merged 2026-11-28 · PR #661
      - 37r. [x] **A phone lying still draws no line, again** · merged 2026-11-28 · PR #665
      - 37q. **Indoor run** (split 2026-11-28 in two, Kd's "go": the server first; `rulings/2026-11-28-37q-i.md`).
        - 37q-i. [x] **The server takes an indoor run** · merged 2026-11-28 · PR #667
        - 37q-ii. **Indoor run on the phone** (split 2026-11-28 in two, the terminal's call; Android's own step counter, Kd's "go"; `rulings/2026-11-28-37q-ii-a.md`).
          - 37q-ii-a. [x] **Record, show and save an indoor run** · merged 2026-11-28 · PR #670
          - 37q-ii-b. [x] **An indoor run goes on with the screen locked** · merged 2026-11-28 · PR #675
    - 37s. [x] **The two extra passes' fixes over running** · merged 2026-11-29 · PR #677
    - The second running hunt (2026-11-29, `reviews/running-bug-hunt-2026-11-29.md`), three jobs (Kd, 2026-11-29; `rulings/2026-11-29-37t.md`):
      - 37t. [x] **Recording** · merged 2026-11-29 · PR #679
      - 37u. [x] **Said, shown and the server** · merged 2026-11-29 · PR #683
      - 37v. [x] **Heart rate's Android code** · merged 2026-11-30 · PR #688
    - 37w. [x] **The gym’s run plan on the phone** · merged 2026-12-02 · PR #709
38. **The global board, with Follow and a stranger's profile**: after launch, once the app has users; kept, not shown (Kd, 2026-12-04, `rulings/2026-12-04-global-board-later.md`; its whole line is in `handoff/2026-12-04-global-board-later.md`).
    - 38a. [x] **The global board hidden on the phone** · merged 2026-12-04 · PR #741
    - 38b. [x] **A person's profile with their training and badges** · merged 2026-12-27 · PR #919
40. [ ] **Workouts and runs from your watch** (Kd, 2026-11-12, `rulings/2026-11-12-37f-i.md`), after 37f: Android's Health Connect and a file upload (GPX, TCX, FIT) first, then Garmin's and Polar's own connections (Kd applies to Garmin's); Apple Health with the iPhone version (item 41f). Workouts and runs with their heart rate, calories and distance, and weight from a smart scale; never sleep or heart rate variability. Steps too, the phone's own and a watch's, through Health Connect on Android 14 and later and Apple Health on the iPhone (Kd, 2026-11-27, `rulings/2026-11-27-37p.md`).
    - Split in 40a's plan, which Kd approved on 2026-12-03 (`rulings/2026-12-03-40a.md`): Health Connect first (*"for health connect as of now"*), one kind of thing a job; Garmin's and Polar's own connections and the file upload after.
      - 40a. [x] **Runs from a watch through Health Connect** — merged 2026-12-03 (PR #722).
      - 40a-ii. [x] **A watch run's map** — merged 2026-12-03 (PR #728).
      - 40b. [x] **Steps through Health Connect** — merged 2026-12-04 (PR #731).
      - 40c. [x] **Weight from a smart scale through Health Connect** — merged 2026-12-04 (PR #737).
      - 40d. [x] **Gym workouts from a watch through Health Connect** — merged 2026-12-04 (PR #740).
      - 40e. [ ] **Walks, outdoor rides, swims and sports through Health Connect**: walks apart from runs, as Strava keeps them (Kd, 2026-12-04: gym workouts first, `rulings/2026-12-04-40d.md`).
      - 40f. [x] **The two extra passes over watch data** — merged 2026-12-26 (PR #914).
39. **Share** (Kd, 2026-10-18; re-planned 2026-12-06 with his drawings, `rulings/2026-12-06-39-share-plan.md`; the drawing to build is feature folder 2's `reviews/39-drawing/cards9.html` and `where.html`; its first line is in `handoff/2026-12-06-39-share-plan.md`). Made on the phone and sent through the phone's own share list; nothing new goes to the server. 39a first, then 39b and 39c, 39d last:
    - 39a. [x] **Share a run** — merged 2026-12-07 (PR #755).
    - 39b. [x] **Share a workout** — merged 2026-12-07 (PR #760).
    - 39c. [x] **Share a meal** — merged 2026-12-07 (PR #763).
    - 39d. [x] **Straight into an Instagram story** — merged 2026-12-08 (PR #767).
    - 39e. [x] **Share's two extra passes** — merged 2026-12-26 (PR #913).
43. **What the first testers said** (Kd, 2026-12-20, `rulings/2026-12-20-43-testers-plan.md`; planned with his drawings, feature folder 2's `reviews/2026-12-20-testers-drawing/`, his pictures in its `new/`; `handoff/2026-12-20-43-testers-plan.md` before any plan). Built as drawn, on Opus high, each from its brief in that folder's `reviews/43-briefs/` (`RULES.md` first); in the order Kd gives.
    - 43a. [x] **The Dashboard as drawn** — merged 2026-12-21 (PR #864).
    - 43b. [x] **Setup in four screens, one agreement**, merged 2026-12-21 (PR #865).
    - 43c. [x] **A food is found however it is spelt**, merged 2026-12-21 (PR #866).
    - 43d. [x] **The regional foods the list lacks**, merged 2026-12-21 (PR #867).
    - 43e. [x] **The Gym tab as drawn**, merged 2026-12-21 (PR #868).
    - 43f. [x] **The pages inside the Gym tab**, merged 2026-12-22 (PR #871).
    - 43g. [x] **One tick and one name when buying a monthly membership** — merged 2026-12-22, PR #872 (`handoff/2026-12-22-43g.md`).
    - 43h. [x] **The Dashboard's Today: eaten, trained, burned, steps** — merged 2026-12-24 (PR #891).
44. **The Places tab, redrawn** (Kd, 2026-12-22 to 2026-12-24, `rulings/2026-12-24-44-places-redesign-plan.md`; every page drawn and passed, feature folder 2's `reviews/2026-12-22-gym-tab-drawing/`; `handoff/2026-12-24-44-places-redesign-plan.md` before any plan). Built as drawn with nothing a page does changed, each job from its brief in that folder's `reviews/44-briefs/` (`RULES.md` first). Four jobs in two folders, none split without need: 44a, then 44b and 44c side by side, then 44d. A fifth since 2026-12-24, 44e, the photo check.
    - 44a. [x] **The tab's own page, the invitation, the pass, the waiver, Invite a friend and Attendance** · merged 2026-12-23 · PR #881
    - 44b. [x] **Buy and My membership, with paying, the card, cancelling and the agreement** · merged 2026-12-24 · PR #885
    - 44c. [x] **Classes, Events, Inbox, Personal training, Leaderboard and Challenges** · merged 2026-12-24 · PR #886
    - 44d. [x] **Updates and a person's page, with a person's own photo** · merged 2026-12-24 · PR #889
    - 44e. [x] **A member's photo is checked before anybody sees it** · merged 2026-12-25 · PR #894
45. **The rewards, redone** (Kd, 2026-12-23 and 2026-12-29, `rulings/2026-12-29-no-card-until-pro.md`): badges in up to four stages, a streak counted in weeks, new points. The rules he passed on paper and the pictures are feature folder 2's `reviews/2026-12-23-rewards/`, not in git (`rules.md` first). Feature folder 1, after 63h; `handoff/2026-12-29-no-card-until-pro.md` says what is passed and what is not.
    - 45a. [ ] **The server's new rules: badge stages, the week streak and its freezes, points, and the words the server sends** (a rule that thresholds: Opus 5.6 xhigh, with its review).
    - 45b. [ ] **The Badges shelves, a badge's page, the new medals, and the Dashboard's and Results' words** (a screen job, after 45a; the three `rewards-*.png` screens were drawn and not passed: Kd is shown them before they are built).
42. [x] **Every time zone kept by a name every database knows** — merged 2026-12-08 (PR #773).
41. **The iPhone version** (Kd, 2026-12-05, `rulings/2026-12-05-iphone-plan.md`; moved here from 21e-vi; `handoff/2026-12-05-iphone-plan.md` keeps the plan: read both before any plan). No iPhone and no Mac: GitHub's Mac builds it and runs Apple's simulator, free while the repository is public; ONE sitting with a borrowed iPhone after 41l; the Apple account ($99 a year, `RUNBOOK/apple-developer-account.md`), approved 2026-12-07; the two extra passes over paying once, after 41l-i, over both phones (21e-v; Kd, 2026-12-16, `rulings/2026-12-16-41l.md`). Built in two folders (Kd, 2026-12-10, `rulings/2026-12-10-41i.md`; since 2026-12-15, `rulings/2026-12-15-41b-iii.md`): feature folder 1 41i, feature folder 2 every other. Thirteen jobs:
    - 41a. [x] **The iPhone app builds and opens** — merged 2026-12-09 (PR #776).
    - 41b. **Every screen on an iPhone**, in two (Kd, 2026-12-09, `rulings/2026-12-09-41b-i.md`): the pictures decide what is put right.
      - 41b-i. [x] **The iPhone walk and Instagram's story on iPhone** — merged 2026-12-10 (PR #780).
      - 41b-ii. [x] **What the iPhone pictures show, put right** — merged 2026-12-10 (PR #785).
      - 41b-iii. [x] **The opened iPhone Duo filled** — merged 2026-12-16 (PR #830).
    - 41c. [x] **The run's voice, motion and steps on iPhone** — merged 2026-12-11 (PR #789).
    - 41d. [x] **A run goes on with the screen locked on iPhone** — merged 2026-12-13 (PR #795).
    - 41e. [x] **The heart strap on iPhone** — merged 2026-12-13 (PR #816).
    - 41f. **Apple Health** (`health-connect`'s twin): what item 40 brings from a watch by then, read from Apple Health; the privacy policy names it. In two (41f-i's plan, 2026-12-13):
      - 41f-i. [x] **Runs and gym workouts from Apple Health** — merged 2026-12-14 (PR #818).
      - 41f-ii. [x] **Steps and weight from Apple Health** — merged 2026-12-14 (PR #822).
    - 41g. [x] **The camera on iPhone** — merged 2026-12-14 (PR #826).
    - 41h. [x] **The iPhone's reading matches Android's** — merged 2026-12-15 (PR #828).
    - 41i. [x] **KWAZO on TestFlight, set up** — merged 2026-12-11 (PR #788).
    - 41j. **Notifications on iPhone**, in two (41j-i's plan, 2026-12-16): the walk put right on iOS 27 first (Kd, 2026-12-15).
      - 41j-i. [x] **The iPhone walk on iOS 27, and every page clear of the opened Duo's clock** — merged 2026-12-16 (PR #834).
      - 41j-ii. [x] **Notifications on iPhone** — merged 2026-12-16 (PR #838).
    - 41k. **Sign in with Apple and with Google on iPhone**, in three (41k-i's plan, 2026-12-16; the passes, Kd, 2026-12-17):
      - 41k-i. [x] **Sign in with Apple and with Google on iPhone** — merged 2026-12-16 (PR #840).
      - 41k-iii. [x] **The two extra passes over sign-in and notifications on iPhone** — merged 2026-12-26 (PR #911).
      - 41k-ii. [x] **The iPhone walk put right, and green on all four iPhones** — merged 2026-12-27 (PR #922).
      - 41k-iv. [x] **The online server updated, Android's store version 519078 and the iPhone's build 12 at TestFlight** — merged 2026-12-27 (PR #923).
    - 41l. **Paying through the App Store**, in two (41l-i's round one, 2026-12-16):
      - 41l-i. [x] **Paying through the App Store** — merged 2026-12-16 (PR #841).
      - 41l-ii. [x] **Online classes and Apple's rule** — merged 2026-12-17 (PR #844).
    - 41m. [ ] **The App Store page and Apple's review**: the pictures, Apple's privacy answers, the reviewers' sign-in and notes, then sent. After the sitting. It waits for 44e (Apple's rule 1.2 asks for a filter before posting; Kd, 2026-12-24). Ordinary.

**Exercise folder 1 — `D:\Projects\ai-home-gym-ex1`: the camera and the form rules** (spec Part 2 §12, which wins over §11 where they differ). **Re-planned 2026-11-16** (Kd; `rulings/2026-11-16-movement-engine.md`): the counting and the form check are made fresh, beside the old engine, which only the web's old workout pages keep. Each job is built in a fresh terminal. **Since 2026-12-10 job 54's families are built in two folders at once** (Kd; `rulings/2026-12-10-exercise-split.md`): this folder builds 54l-ii, 54s, 54t and 54u; exercise folder 2 builds 54m to 54r.

50. **The measuring line on the laptop.** It needs no phone.
    - 50a. [x] **True proportions** — merged 2026-10-31 (PR #413).
    - 50b. [x] **A video to body points** — merged 2026-11-01 (PR #426).
    - 50c. **The body's picture** (§12.2, §12.7; split 2026-11-16 in three). The cross-check of 2026-11-02 was closed unmerged (PR #434); the proof table is 52a's.
        - 50c-i. [x] **The frame and the small files** — merged 2026-11-16 (PR #564).
        - 50c-ii. [x] **Is this body possible, and steady points** — merged 2026-11-17 (PR #569).
        - 50c-iii. [x] **The body measures** — merged 2026-11-17 (PR #573).
51. **The phone test** (after 50c; it needs Kd's phone; split 2026-11-17 in two, the videos first): which pose model and library, the speed, heat and battery, 3D points and several people at speed, the same numbers as the laptop, and the phone testing itself on the videos (§12.5). Second on purpose: what it finds can change the design before the matcher is built.
    - 51a. [x] **The phone plays the videos** — merged 2026-11-18 (PR #578).
    - 51b. **The main chip with more cores, then the live camera for 20 minutes** (after 51a, in the order of the advice of 2026-11-18, `handoff/2026-11-17-51a.md`; split 2026-11-18 in two, since the live runs' candidates come from the first):
        - 51b-i. [x] **The main chip on more cores, on the cable** — merged 2026-11-18 (PR #581).
        - 51b-ii. [x] **The selfie camera for 20 minutes** — merged 2026-11-18 (PR #585).
    - 51c. [x] **The kept videos measured again with the phone's model** — merged 2026-11-18 (PR #587).
52. **The movement engine** (§12; it replaces "the engine's missing parts").
    - 52a. **The movement matcher and the proof table** (§12.3, §12.5; split 2026-11-19 in three, `handoff/2026-11-19-52a-i.md` keeps its line as first written).
        - 52a-i. [x] **The squat counted from its whole movement** — merged 2026-11-19 (PR #592).
        - 52a-ii. **Each video replayed the ways the world changes it** (split 2026-11-19 in two, `handoff/2026-11-19-52a-ii-a.md` keeps its line as first written):
            - 52a-ii-a. [x] **Nearer, farther, tilted, fewer and uneven pictures, shaky points, the phone's own chip gap, a passer-by** — merged 2026-11-19 (PR #595).
            - 52a-ii-b. **A phone on the floor** (re-planned 2026-11-20 on Kd's own floor videos and split in two, the real videos first: spec §12.5 "As measured and planned, a phone on the floor"; `handoff/2026-11-20-floor-phone-plan.md` keeps its line as first written):
                - 52a-ii-b-i. [x] **The feet, the floor line and standing read steadily from a low phone** — merged 2026-11-21 (PR #609).
                - 52a-ii-b-ii. **The floor view for every other exercise** (split 2026-11-21 in two, the view first; `handoff/2026-11-21-52a-ii-b-ii-a.md` keeps its line as first written):
                    - 52a-ii-b-ii-a. [x] **Every proof video seen by a phone on the floor, and what a floor phone sees of each position** — merged 2026-11-21 (PR #613).
                    - 52a-ii-b-ii-b. **The floor mended** (split 2026-11-21 in two, the floor view first; `handoff/2026-11-21-52a-ii-b-ii-b-i.md` keeps its line as first written):
                        - 52a-ii-b-ii-b-i. [x] **The floor's own foot wander, measured and tried on the floor view** — merged 2026-11-21 (PR #615).
                        - 52a-ii-b-ii-b-ii. [x] **The floor mended in the engine** — merged 2026-11-22 (PR #617).
        - 52a-iii. [x] **The phone's own runs judged by the laptop's count and reasons** — merged 2026-11-20 (PR #600).
    - 52b. **The form judge, the reason for a rep not counted, and the summary** (§12.1, §2.4; split 2026-11-20 in three, `handoff/2026-11-20-floor-phone-plan.md` keeps its line as first written):
        - 52b-i. [x] **Why a rep did not count, and the squat's depth** — merged 2026-11-22 (PR #622).
        - 52b-ii. **The form check and each rep's score** (split 2026-11-22 in two, the check first; `handoff/2026-11-22-52b-ii-a.md` keeps its line as first written):
            - 52b-ii-a. [x] **The squat's form check** — merged 2026-11-22 (PR #624).
            - 52b-ii-b. [x] **"Keep your chest up.", each rep's score and the set's summary** (with 52b-iii) — merged 2026-11-23 (PR #630).
        - 52b-iii. Built with 52b-ii-b on 2026-11-23 (`handoff/2026-11-23-52b-ii-b.md`).
    - 52c. **The other kinds of counting** (split 2026-11-23 in two, the standing kinds first; `handoff/2026-11-23-52c-i.md` keeps its line as first written):
        - 52c-i. [x] **A jump in a fast rhythm, and one side at a time** — merged 2026-11-24 (PR #636).
        - 52c-ii. [x] **Floor work, holds and timed only** — merged 2026-11-25 (PR #639).
    - 52d. **One person locked on** (split 2026-11-25 in two, the lock first; `handoff/2026-11-25-52d-i.md` keeps its line as first written):
        - 52d-i. [x] **The lock** — merged 2026-11-25 (PR #647).
        - 52d-ii. [x] **A turn or a step in the middle of a set** — merged 2026-11-26 (PR #651).
    - 52e. [x] **The proof's tools mended** — merged 2026-11-29 (PR #687).
53. **The camera screen** (split 2026-11-26 in two, the screen first; `handoff/2026-11-26-53a.md` keeps its line as first written):
    - 53a. [x] **The camera screen counts a set** — merged 2026-11-27 (PR #654).
    - 53b. **The coach's voice and Follow-along** (split 2026-11-27 in two, the voice first; `handoff/2026-11-27-53b-i.md` keeps its line as first written):
        - 53b-i. [x] **The coach's voice** — merged 2026-11-27 (PR #657).
        - 53b-ii. [x] **Follow-along** — merged 2026-11-27 (PR #660).
    - 53c. [x] **The phone moved in a set** — merged 2026-11-28 (PR #668).
    - 53d. [x] **Back in place after a Pause** — merged 2026-11-29 (PR #685).
    - 53e. [x] **The camera on the graphics chip, tried** — merged 2026-11-30 (PR #691).
    - 53f. [x] **The warm phone** — merged 2026-11-30 (PR #696).
    - 53g. [x] **The camera set in a workout** — merged 2026-12-01 (PR #703).
    - 53h. [x] **The camera's sounds and voice say only what is true; kept clips cleaned up** — merged 2026-12-01 (PR #704).
    - 53i. [x] **The camera's lag** — merged 2026-12-02 (PR #712).
    - 53j. [x] **The coach through the whole workout** — merged 2026-12-17 (PR #846).
    - 53k. [x] **Each exercise's voice, downloaded with it** — merged 2026-12-17 (PR #850).
    - 53l. [x] **The coach says where the phone goes** — merged 2026-12-18 (PR #852).
    - 53m-i. [x] **The camera's question with its own picture, and a small picture for the lists** — merged 2026-12-18 (PR #854).
    - 53m-ii. [x] **A limit on exercise downloads** — merged 2026-12-19 (PR #857).
    - 53m-iii. [x] **The Library kept on the phone is read once** — merged 2026-12-19 (PR #859).
    - 53n. [x] **How to do the exercise, after three movements in a row that are not it** — merged 2026-12-22 (PR #878).
    - 53o. [x] **Begun straight away: asked to hold still, and the big headings' letters** — merged 2026-12-23 (PR #879).
    - 53p. [x] **The camera screen's new look, while it tracks a set** — merged 2026-12-23 (PR #883).
    - 53q. **The camera follows the phone, upright or on its side** (Kd, 2026-12-29, `rulings/2026-12-29-phone-on-its-side-plan.md`; this folder's next work), two jobs, the screen first:
        - 53q-i. [ ] **The camera screen turns with the phone**: laid on its side, the picture is wide and the lines, the count, the words and the buttons are the right way up, on Android and iPhone; the wide screen is drawn and shown to Kd first. The same set counts the same both ways, and a turn in a set keeps its count.
        - 53q-ii. [ ] **Each exercise's own way, and the phone shown turning** (after 53q-i): upright or on its side, worked out from the real videos (the body wider than it is tall), never typed by hand. A small moving picture of the phone turning and one line, advice only: on the exercise's page before Start, before a camera exercise in a workout, and between two exercises of a workout when the way changes, the coach saying it too. A new line in the list of §12.4.
54. [ ] **Exercises, movement by movement** (§12.4), towards about 200, with no fixed first list: Kd names one and gives its videos and research file; an exercise that does not pass the proof is published as "count by hand". Since 52b-ii-a: the squat's stance width with its twins, and its hips rising first and knees far forward once more bodies are filmed from the floor (`exercises/squat.json`). Since 52c-i: the squat jack (Kd's two videos jump up out of each wide squat, which the squat jump counts) and the Smith machine split squat, a twin of the lunge that stays split between reps (4 of 10 counted). Since 52c-ii: more hip-thrust and L-sit videos (two people each pass with both, neither with the other left out), the tuck L-sit (a seated body's shape), a long sit on the floor (it reads as an L-sit) and the decline crunch. Since 52d-i (Kd's choice): his sit-and-stand on a chair (`usual_v08`) counts its chair squat under the squat and says "Go lower to count." at 8 pictures a second and on the phone's reading of his first sit.
    - 54a. [x] **The squat's family, and every wait told** — merged 2026-12-01 (PR #700).
    - 54b. [x] **The squat jack** — merged 2026-12-02 (PR #715).
    - 54c. [x] **The weight-plate goblet squat, forward lunge and weighted sit-up** — merged 2026-12-02 (PR #719).
    - 54d. [x] **The weight-plate front raise and overhead press** — merged 2026-12-03 (PR #721).
    - 54e. Folded into 54p on 2026-12-03 (54i): the weight-plate halo is one of a family of four.
    - 54f. [x] **The Smith machine squat and hip thrust** — merged 2026-12-03 (PR #725).
    - 54i. [x] **The exercises sorted into families of movement** — merged 2026-12-03 (PR #727).
    - 54j. [x] **The line's two tools** — merged 2026-12-03 (PR #729).
    - 54g. [x] **The Smith machine split squat** — merged 2026-12-04 (PR #733).
    - 54v. [x] **The proof keeps what it has read** — merged 2026-12-04 (PR #736).
    - 54h. [x] **The calf raises** (Smith machine, plain and dumbbell) — merged 2026-12-04 (PR #739).
    - **After 54h, one movement a job, with all its exercises, in this order** (54i, 2026-12-03, `rulings/2026-12-03-54i.md`; spec Part 2 §12.8 "The families" names every folder and its videos):
    - **Since 2026-12-28 a job here is a camera job** (Kd; `rulings/2026-12-28-camera-and-page-jobs.md`; spec Part 2 §12.4): the camera's work, the phone's own reading, the voice, the form score and a short look that each new camera screen opens; no Library page, picture or clip. Its exercises wait, named in `apps/mobile/test/waitingForPage.ts`, for a page job (65). 54t-iii and 54n-iii, open that day, finish with their own pages.
    - **Since 2026-12-10, in two folders at once** (Kd; `rulings/2026-12-10-exercise-split.md`; spec Part 2 §12.8 "Two folders"): exercise folder 1 builds 54l-ii, 54s-i, 54s-ii, 54t-i, 54t-ii, 54t-iii and 54u, in that order; exercise folder 2 builds 54m-i, 54m-ii, 54n-i, 54n-ii, 54n-iii, 54o-i, 54o-ii, 54p, 54q-i, 54q-ii and 54r, in that order. Folder 1, done first, takes folder 2's from the bottom (54r, 54q-ii, 54q-i). The folder that merges second mends a clash, and a mend made after the review goes back to that reviewer.
    - 54k. **On movements the camera already counts:**
        - 54k-i. [x] **Squats with a weight** — merged 2026-12-08 (PR #768).
        - 54w. [x] **A low phone's foot points** — merged 2026-12-08 (PR #775).
        - 54k-ii. [x] **Overhead presses** — merged 2026-12-09 (PR #779).
        - 54k-iii. [x] **Lunges and the step-up** — merged 2026-12-09 (PR #782).
        - 54k-iv. [x] **Hip thrusts and the decline sit-up** — merged 2026-12-09 (PR #783).
    - 54l. **Bending at the hips:**
        - 54l-i. [x] **Deadlifts and the Romanian deadlifts** — merged 2026-12-10 (PR #784).
        - 54l-ii. [x] **The good morning and the 45-degree hip extension** — merged 2026-12-11 (PR #791).
    - 54m. **The elbow alone** (exercise folder 2)**:**
        - 54m-i. [x] **Curls** — merged 2026-12-11 (PR #792).
        - 54m-i-b. [x] **The curls' elbows correction** — merged 2026-12-12 (PR #798).
        - 54m-ii. [x] **Triceps extensions** — merged 2026-12-12 (PR #805).
    - 54n. **Pressing from a bench** (exercise folder 2)**:**
        - 54n-i. [x] **Bench presses** — merged 2026-12-13 (PR #808).
        - 54n-ii. [x] **The dumbbell chest flies** (2: decline, incline) — merged 2026-12-22 (PR #875).
        - 54n-iii. [x] **The machine chest fly and the machine chest press** (2) — merged 2026-12-28 (PR #927).
    - 54o. **Pulling** (exercise folder 2)**:**
        - 54o-i. [x] **Rows** (4) — merged 2026-12-29 (PR #932).
        - 54o-ii. [ ] **Pulls from above** (4): lat pulldown, reverse-grip, straight-arm, cable face pull.
    - 54p. [ ] **Straight arms** (4; exercise folder 2): the weight-plate halo (54e until 2026-12-03) and the kettlebell halo, the PVC pass-through, the chest-supported reverse fly.
    - 54q. **On the bars and the captain's chair** (exercise folder 2)**:**
        - 54q-i. [ ] **Leg raises** (6): three on the captain's chair, two on the bars, the decline-bench reverse crunch.
        - 54q-ii. [ ] **Dips and holds** (5): the dip, band-assisted and weighted; the support hold and the tuck L-sit.
    - 54r. [ ] **Leg machines** (4; exercise folder 2): leg extension, lying leg curl, standing leg curl, leg press.
    - 54s. **The legs drive, the arms press:**
        - 54s-i. [x] **Push presses and jerks** — merged 2026-12-12 (PR #801).
        - 54s-ii. [x] **The squat into a press** — merged 2026-12-12 (PR #806).
    - 54x. [x] **Each replayed video read once** — merged 2026-12-13 (PR #813).
    - 54t. **The fast lifts:**
        - 54t-i. [x] **Kettlebell swings and the kettlebell snatch** — merged 2026-12-21 (PR #869).
        - 54t-ii. [x] **Cleans** — merged 2026-12-22 (PR #873).
        - 54t-iii. [x] **Snatches** — merged 2026-12-28 (PR #928).
    - 54u. [x] **The bar-facing burpee** — merged 2026-12-28 (PR #934).
55. Folded into 54 on 2026-11-16.

**Exercise folder 2 — `D:\Projects\ai-home-gym-ex2`: the Exercise Library and the Workout section** (spec Part 2 §13, which wins over §11 where they differ and never over §12). **Re-planned 2026-11-16** (Kd; `rulings/2026-11-16-exercise-library.md`): made fresh; new code never uses the old exercise code, which only the web's old pages keep; nothing a member can do today is lost (§13.8). Built in this order: 60, 61, 63, 64a, 62, 64b, with 65 alongside from 60. **Since 2026-12-10 it builds job 54's families 54m to 54r first** (Kd; `rulings/2026-12-10-exercise-split.md`; the list is under item 54, and spec Part 2 §12 is read whole before any plan): its own open jobs, 62c, 63d, 64d and 65, wait until those are done. **Since 2026-12-24 65c, 62d and 65d to 65g come first** (Kd; `rulings/2026-12-24-65c.md`), then 54n-iii and on.

60. **The exercise list, made fresh** (§13.2 to §13.4). It needs no phone.
    - 60a. [x] **One file for each exercise, and the check** — merged 2026-11-17 (PR #571).
    - 60b. [x] **The list on the server** — merged 2026-11-18 (PR #579).
61. **What a workout keeps** (§13.5; after 60). Split by its terminal into three, each a terminal of its own.
    - 61a. [x] **Saving a whole workout from the phone** — merged 2026-11-18 (PR #582).
    - 61b. [x] **History and records for each exercise** — merged 2026-11-18 (PR #586).
    - 61c. [x] **Saved workouts** — merged 2026-11-19 (PR #591).
62. **The clip line** (after 60; split 2026-11-24 by its terminal in three, `handoff/2026-11-24-62a.md` keeps its line as first written).
    - 62a. [x] **Each exercise's own picture, and the clip line** — merged 2026-11-25 (PR #640).
    - 62b. [x] **The clip plays** — merged 2026-11-25 (PR #643).
    - 62c. [ ] **Each clip checked against its exercise's camera rules**: once job 54 has that exercise's rules.
    - 62d. [x] **KWAZO on the wall behind the person** — merged 2026-12-24 (PR #890).
63. **The Exercise Library on the phone** (§13.6; after 60). Split 2026-11-19 by its terminal, after Kd's drawings, in three.
    - 63a. [x] **The Library and an exercise's page** — merged 2026-11-19 (PR #596).
    - 63b. [x] **Find exercises** — merged 2026-11-20 (PR #599).
    - 63c. [x] **Your records and Add to workout on the page** — merged 2026-11-20 (PR #605).
    - 63d. [ ] **Goals' exercise picker on the Library's list** (split from 63c, not built there; when, Kd's call): names and "measured in reps" from the Library, the goal check on the server reading the same list.
    - 63e. [x] **A plus on each exercise's card, and Start on its page** — merged 2026-11-29 (PR #678).
    - 63f. [x] **The Library's bar stays, and an empty workout says what to do** — merged 2026-12-02 (PR #708).
    - 63g. [x] **Sets and reps on an exercise's page, remembered** — merged 2026-12-02 (PR #713).
    - 63h. [ ] **The camera free on 20 exercises, and the Library's most common first** (Kd, 2026-12-29, `rulings/2026-12-29-no-card-until-pro.md`): the fixed list of 20 in place of one free exercise for each movement; the Library and its search by how common an exercise is. Feature folder 1 (Kd, 2026-12-29), after 21o, one job, Opus 5.6 xhigh; its plan is in `handoff/2026-12-29-no-card-until-pro.md`.
64. **Build a workout, do it, and after it** (Stage 1's 6c; §13.6, §11.8's steps).
    - 64a. **By hand and by timer** (after 61 and 63). Split 2026-11-20 by its terminal in six, each a terminal of its own.
      - 64a-i. [x] **Set up your workout** — merged 2026-11-21 (PR #610).
      - 64a-ii. [x] **Do it** — merged 2026-11-21 (PR #614).
      - 64a-iii. [x] **After it** — merged 2026-11-22 (PR #616).
      - 64a-ii-b. [x] **Time trained, never time paused** — merged 2026-11-22 (PR #619).
      - 64a-iv. [x] **Saved workouts** — merged 2026-11-22 (PR #621).
      - 64a-v. [x] **History** — merged 2026-11-23 · PR #625
      - 64a-vi. [x] **Heart rate and sounds** — merged 2026-11-23 · PR #629
    - 64b. **With the camera** (split 2026-11-28 by its terminal in two, the server first; `handoff/2026-11-28-64b-i.md` keeps its line as first written):
      - 64b-i. [x] **The server keeps a set counted by the camera** — merged 2026-11-28 (PR #671).
      - 64b-ii. [x] **Camera or Count myself in the workout** — merged 2026-11-28 (PR #673).
      - 64b-ii-b. [x] **The form score after the workout and in History** — merged 2026-11-29 (PR #681).
    - 64c. [x] **A workout saves by itself** — merged 2026-12-02 (PR #716).
    - 64d. [ ] **A hand-counted workout's time can be corrected** (Kd, 2026-12-06, `rulings/2026-12-06-39-share-plan.md`): Change beside the time after a workout and on a past workout's page (a wheel), "How long was your workout?" when its sets were ticked too fast to be real, and when it was done; its calories follow the corrected time. Never for a set the camera or a timer counted. Ordinary; a rule that thresholds.
65. [ ] **Each exercise's Library page**, towards about 200 (§13.2; alongside, from 60): written and checked, never copied across from the old text; Kd's list of names. All camera rules are job 54's.
    - 65a. [x] **The squat's family in the Library** — merged 2026-12-03 (PR #718).
    - 65b. [x] **The Smith machine's four exercises and the plain Calf Raise in the Library** — merged 2026-12-05 (PR #749).
    - **Before 54n-iii and the rest of job 54 in this folder** (Kd, 2026-12-24, `rulings/2026-12-24-65c.md`): the 63 finished camera exercises with no page.
    - **Page jobs, since 2026-12-28** (Kd; `rulings/2026-12-28-camera-and-page-jobs.md`): the page, pictures and clip of the exercises named in `apps/mobile/test/waitingForPage.ts`, with the walk on the phone; as many as Kd says, when he says, in whichever exercise folder he asks, numbered 65l and on as he calls them. It replaces "each camera job adds its own exercises' Library pages" of 2026-12-24.
    - 65c. [x] **Squats, lunges and the step-up in the Library** (13) — merged 2026-12-24 (PR #888).
    - 65d. [x] **Deadlifts, hip thrusts, the good morning, the hip extension and sit-ups in the Library** (12) — merged 2026-12-24 (PR #893).
    - 65e. [x] **Shoulder presses, the front raise, bench presses and chest flies in the Library** (14) — merged 2026-12-24 (PR #896).
    - 65f. [x] **Curls and triceps in the Library** (10), and the Barbell Curl's picture and clip — merged 2026-12-25 (PR #897).
    - 65i. **A form score at the end of every camera exercise, and the form report** (Kd, 2026-12-25, `rulings/2026-12-25-65f.md`; planned that day,
      `rulings/2026-12-25-65i-plan.md`, spec Part 2 §13.10; after 65g). Three jobs, in order, each on Opus 5.6 xhigh; its first line is in `handoff/2026-12-25-65i-plan.md`.
      - 65i-a. [x] **The score for every camera exercise** — merged 2026-12-26 (PR #905).
      - 65i-b. [x] **The server keeps each rep's numbers** — merged 2026-12-26 (PR #910).
      - 65k. [x] **How far each rep comes back** — merged 2026-12-26 (PR #912).
      - 65i-c. [x] **The form report** — merged 2026-12-26 (PR #915).
    - 65j. [ ] **More mistakes checked from the angles** (Kd, 2026-12-25; §13.10.9): family by family, each "not checked" mistake that has a published
      number proved or refused on the kept videos. After 65i-c; its place among 65h and job 54 is Kd's to say.
    - 65g. [x] **The fast lifts in the Library** (14) — merged 2026-12-25 (PR #902).
    - 65l. [x] **The rows and the bar-facing burpee in the Library** (5) — merged 2026-12-29 (PR #940).
    - 65h. [ ] **New clips before launch** (Kd, 2026-12-24, `rulings/2026-12-24-65d.md`): the 45-Degree Hip Extension (his back flat), the PVC Snatch-Grip Deadlift (a very wide grip), the Kettlebell Deadlift (from the floor and back to it). Kd makes the three `final` folders; the clip tool does the rest. And a sharper Cable Preacher Curl (65f; his is 640×360).

**The plan of 2026-09-22 and its items, kept as first written. Where they differ from the lists above, the lists win.**

**Re-planned 2026-09-22 (RULINGS that day; the note at the top of `docs/spec/06-part6-mobile.md`).** `apps/mobile` is empty. ONE Expo app for Android and iPhone, the MEMBER's alone (no console in it). **First version**: sign-in with one phone at a time · "Before you start" · the invitations and Join · setup · the pass · classes and booking · the gym's shared page · the inbox and push · meal scan, the food search and the rings · a workout logged by hand — each its own job, split when Folder B reaches this stage. **Second version**: the camera coach (the two-day test of the pose library first, on an ordinary recent phone) · running · working without the internet · paying inside the app. **Kd's, and early**: the Google Play developer account (a NEW personal one must test with 12 people for 14 days before going public, so the test starts with a tiny first build) · the Apple developer account ($99 a year) and an iPhone to test on. The items below are kept as first written; where they differ from this paragraph, the paragraph wins.

0. *(Re-planned 2026-10-12: the app itself is item 10; Google's closed test starts when the app is completely built, item 21; since 2026-11-07 once a workout can be done by hand, 21d.)* **The first small build, so Google's test can start** (RULINGS 2026-10-08; the FIRST job of Stage 5; it was to start only when the gym's web part is finished, and since RULINGS 2026-10-12 it starts on Kd's own laptop now): `apps/mobile` made as one Expo app, built for Android and put on Google Play's closed test; its plan settles how small (a sign-in and one screen is enough). A new personal account must run that test with "a minimum of 12 testers who have been opted in continuously for at least 14 days" before it may publish (Google's page, read 2026-10-08), so the clock starts here. Needs Kd's Play developer account and 12 people with Android phones; new packages need his yes in its plan.
1. *(Re-planned 2026-10-12: items 10, 51 and 52.)* Expo dev client; the two-day pose spike (≥20 fps on a mid-range Android is the gate). The camera follows the person who starts a set and pauses, never counting, when somebody else comes between (Kd's busy-gym worry, 2026-10-02).
2. *(Re-planned 2026-10-12: items 11 to 19, 31 and 35, and exercise folder 2's 63 and 64.)* Screens on shared packages: sign-in (code, Google, Apple), "Before you start" (4d: the phone reads the profile's `signUpDisclaimerAgreed` too, or it skips the note; never before the console), onboarding v2, Today, goals, plans, library, camera workout, progress, My Gyms, ~~console~~ (**no console in the phone app**, RULINGS 2026-09-21: it is the browser's alone). **Also here (RULINGS 2026-09-21; spec §10.5): one phone at a time** — a phone sign-in signs that person's other phone out by itself, the old phone says why, browser sign-ins are untouched; and the invitations waiting for the signed-in address are shown before setup (§10.2). **Also here (Stage 4 item 10): the sign-in screen answers the server's robot check** (`robot_check`, past an address's first 20 codes an hour) with Cloudflare Turnstile, as the web page does.
3. *(Re-planned 2026-10-12: begun in item 61, then used by each feature that writes.)* Offline SQLite mirror and the sync engine.
4. *(Re-planned 2026-10-12: item 37.)* Running end to end: MapLibre + OpenStreetMap tiles, background tracking, the Play permission flow, routes, published routes only.
5. *(Re-planned 2026-10-12: item 33.)* Meal scan and barcode on the phone.
6. *(Re-planned 2026-10-12: notifications are item 18, the rest item 21.)* Store billing (RevenueCat) for an individual buying in the phone app; the phone console shows the plan only, subscriptions are bought on the web (RULINGS 2026-09-15); push, EAS release trains, store listings (rated 18+, RULINGS 2026-09-15) and privacy labels, Apple small-business programme.
7. [ ] **The invite card** (Kd, 2026-09-13; RULINGS the same day, amended twice: built with the phone app, not on the web now; the app's QR stays). **AMENDED 2026-09-21: join codes are abandoned, so the JOIN QR and the printed code below are struck; the two store QRs, the logos and the look stay, and what stands in the join QR's place ("give the front desk your email") is settled in Part 8 of the re-plan. The console is the browser's alone, so it is downloaded there.** An organisation downloads it from the console (web and phone — the console is on both) and puts it up in the gym; never shared on social media; Copy stays for sending the code personally. **On it (Kd's words):** the organisation's logo big, or its name in big letters when it has none (Stage 4 item 4 brings the upload; `gyms.logo_key` exists and nothing writes it) · a large QR to JOIN, holding `/org/join?code=…` — the address 4b-ii-b made work for everyone — with "Scan to join {name}" and, under it, "or type the code {CODE} in the app" (the chat's choice: the join box's own hint says "read it off their poster", and not every phone scans) · a QR EACH for the Android and iPhone downloads (RULINGS 2026-09-13), each AS BIG as the join QR (Kd: a small one is no use, and a member with no app can use nothing), with the app's mark and its name "AI Home Gym" — built here, at Stage 5, the store listings (item 6) exist, so each opens a real store page. White with the app's orange so it prints cheaply; the organisation's logo or name the biggest thing on it, the app's smaller; premium, no emoji; rendered headless and looked at before Kd sees it. Made in the browser from what the console already reads; A4 at print quality; the button offered only for a live code, and Rotate says a printed card goes dead with the old code. Two free packages, both MIT, needing Kd's yes then: `qrcode-generator` (draws the QR; no dependencies of its own) and `jsqr` (tests only: reads each QR back the way a phone does, so a test proves the join QR opens the join address and each store QR its store). Tests: the card's words and what it carries from the organisation's row; all three QRs decode to their exact addresses; the button withheld for a paused, expired or used-up code; the download makes a PNG. **2026-10-12: a web job, built once item 21 has made the store pages.**
8. ~~**Phone check-in**~~ **STRUCK 2026-09-21, never built** (RULINGS that day: the scan at the front desk replaces it; the phone app's part is showing the pass, spec §12.2, in item 2).

## After launch

- The Pact (random matching, squads, identity reveal, joint photo) · territory capture (individual perk, 200 m end-trim on routes) · published routes and the running social layer · routes, a loop planned to run (Stage 5 item 37e until 2026-11-12, Kd) · wearables both ways (~~workouts and runs from a watch~~: **before launch since 2026-11-12, Stage 5 item 40**) · the global leaderboard, with Follow and a stranger's profile (before launch from 2026-11-01; **after launch again since 2026-12-04**, Kd: Stage 5 item 38) · City League · TV mode · ~~share cards~~ (**before launch since 2026-10-18: Stage 5 item 39**) · nearby gyms · a map of gyms · ~~exercises 4–58 through the production line (12 solid before pitching)~~ (**before launch since 2026-10-12: Stage 5 items 54, 55 and 65**) · Hindi and Assamese exercise text · the eight residual coach items (only if the coach ever returns).
- Food, after launch (Kd, 2026-09-16; RULINGS the same day): **a diet-quality score** for a day, on a published index — HEI-2020 (USDA's Center for Nutrition Policy and Promotion and the National Cancer Institute), which needs USDA's Food Patterns Equivalents Database (public domain, keyed to the same FNDDS foods 7a-iii-a imports); its plan names the scoring standards and checks them against the published text; never Nutri-Score (per product, a trademark) · **"Cooked how?"**: a scanned row offers the same food's other USDA cooking entries (baked, fried, boiled, raw) and a one-tap "cooked in oil" adds a tablespoon of oil as an ingredient. No model call for either.
- Gyms' own entry systems (RULINGS 2026-09-17, with that day's research): **door machines that send each entry to our server** — eSSL/ZKTeco first (their "Cloud Server" setting holds ONE server address, so a gym already on another cloud gym app must choose, and the setup screen says so), then Matrix COSEC; built when an Indian gym asks, in two chats: the server that receives entries from registered machines only (a number and a time, never a fingerprint, face or photo; anything else a machine sends is dropped on arrival; entries for people not in the app are dropped, never stored), then the console screen that registers a machine and links members to their machine number (from the upload, when the gym's export carries it). Reviewed by RUNNING a real machine, which has to be bought or borrowed first. Abroad, when a paying gym has one: Kisi (self-serve key, live entry events, sells to gyms), Verkada, Avigilon Alta; Brivo's live key needs their team; Salto KS, HID, Paxton and Gantner are gated or undocumented. **Live connections to gym software** (Mindbody's visits API, Glofox, ClubReady, Zen Planner, eGym), one vendor at a time, each behind that vendor's partner approval. The app never controls a door before it tracks payment (Stage 3 item 3), and a gym can let a blocked member back in from the console at once.
- The member list, after launch (from its plan, 2026-09-19; spec Part 3 §9.11 lists each limit): reading a legacy `.xls` file directly (today it is refused with the words "save it as .xlsx or CSV"; many older Indian desktop gym programs still write it) · decoding a CSV saved as "CSV (MS-DOS)" (today it is warned about) · skipping a sheet's hidden rows (today they are read, with a warning) · matching across Gmail dots and `+tags`, once Stage 3 item 2b has built the one shared rule · each only when a real gym's file needs it.
- From Kd's two documents (RULINGS 2026-10-08; kept, not built now): ~~Square's card reader linked to the desk~~ (**before launch since 2026-10-21, as 18d-vi**: Square's test area has simulated Terminals) · ~~staff pay~~ (**before launch since 2026-12-25, as Stage 2 item 32**, with staff hours: `rulings/2026-12-25-web-jobs-plan.md`) · rooms and equipment as things a class or a session books · the timetable on a gym's own website (today only the enquiry form embeds) · one membership across a gym's branches.
- Money, after launch (Kd, 2026-10-22, `rulings/2026-10-21-money-plan.md`): members freezing themselves in the app · account credit · gift cards · a list of what is due next · a fee for a failed payment, where the law allows it.
- AI for a business, after launch (Kd, 2026-12-08, `rulings/2026-12-08-28-ready-made-messages.md`): **Ask your business**, where an owner types a question ("Who has not come in two weeks?") and reads the answer with its list. Every use is a paid call to an AI company and sends people's details outside the app, so its plan starts with the monthly cost, a limit for each business and the privacy policy's words.
- KWAZO inside ChatGPT and Claude, after launch (Kd, 2026-12-25, `rulings/2026-12-25-kwazo-in-chatgpt-and-claude.md`; its plan is the file of that name in `handoff/`): a door on our server (an MCP server) that a member or a business adds inside their own ChatGPT or Claude and signs in to with their KWAZO code. Their own AI account does the thinking, so there is no AI bill for us; our server gives the facts, checks every plan by the app's own rules and saves it. Its first step, before any code, opens both companies' forms to see what they ask for.
- Automatic monthly payment from a bank account, after launch (Kd, 2026-12-08, `rulings/2026-12-08-q-join-page-and-card.md`; spec Part 3 §16.11): a member's bank account saved once and charged each period, as PushPress, Zen Planner and ABC Fitness offer in the United States. Square's own pages say a bank account cannot be saved and charged later, so its plan first asks Square whether it allows that for our app, and reads a bank-payment company such as GoCardless if not.
- From the plan of 2026-12-25 (`rulings/2026-12-25-web-jobs-plan.md`; kept, not built now): **WhatsApp sent by the app itself**, each business connecting its own WhatsApp number and paying Meta for its own messages; its plan starts with Meta's price a message that day, the sum at the launch size and the company registration Meta asks for (spec Part 3 §16.12) · clocking in by a pass at the front desk, leave and half-day marks, a trainer's pay as a share of a session's price, and rates in steps (§19). *Offered by the terminal from a video Kd sent, and not ruled:* one page that compares an owner's locations · an offer to people whose membership ended long ago.
- Undecided, do not build: day passes · paid friend/family invites · training together live · nearby-runner connection.

## Ruled out — never build, never re-propose

The AI chat coach (off, not deleted) · join codes, the poster that joins and the waiting room (abandoned 2026-09-21: off, not deleted; an invitation to an email address is the only way into a gym) · a gym code plus a one-time member code typed into the app (Kd's own idea, not taken 2026-09-21: the emailed sign-in code already is one) · a console inside the phone app (2026-09-21: the browser's alone) · per-seat pricing · phone OTP at sign-up · gym-team territory · the eight struck gym ideas (see RULINGS) · session names · join-code labels · user-added exercises · Google Maps · desktop webcam capture for meal photos · clinics as an organisation type · Kd approval before a gym can start · a pooled route heatmap · our own front-desk app for the Square Reader (18d-ii-c, removed by Kd 2026-10-21, `rulings/2026-10-21-18d-ii-c.md`: no gym app runs the Reader inside its own app; Reader payments go through Square's own app, 18d-iii-b).
