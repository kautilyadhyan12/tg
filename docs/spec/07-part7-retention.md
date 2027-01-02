<!--
Part 7 — Retention & Growth Playbook
Extracted from aihomegym.pdf (pdftotext). Hard line-wraps and occasional
table/DDL wrapping are extraction artifacts, not content changes. When an
exact value (price, threshold, SQL) looks garbled, verify against the PDF.
This file is spec — BINDING. Do not modify; record deviations in DECISIONS.md.
-->

# Part 7 — Retention & Growth Playbook: Full Specification

**Prerequisites:** Architecture v1 §21 (the ranked feature set — this
document is its mechanics) · Part 2 (message keys, F-families, committed
scores) · Part 2B (display standard, recommender progression/recovery
terms) · Part 3 (boards/TV/poster/at-risk — built there, referenced here)
· Part 4 (streaks/achievements/challenges DDL) · Part 5 (entitlements,
`share_watermark`) · Part 6 (push channels, deep links,
offline-provisional reconciliation).
**Scope:** exact mechanics, triggers, and copy (EN message-key seeds;
HI/AS are translation passes) for Form Score™, streak freezes, challenges
& the City League, share cards & referral, programs, PR/badges, the weekly
recap & resurrection ladder, localization/voice, the QoL trio — plus the
global notification budget, per-feature kill criteria, and DDL addendum B.

## 0. Doctrine (four rules every mechanic below obeys)

1. **Honest numbers retain; fake ones churn** — the Trust Layer applies to
gamification too. Deltas display only when both sides are real (§2.2);
calorie totals in recaps are ranges (2B §2.3); streaks are server-truth
(Part 6 §4.5).
2. **Notification restraint is a retention feature.** One engagement push
per user per day, hard cap, server-enforced (v1 §15) — every send in this
playbook fits inside that budget (§13) or doesn't ship.
3. **No dark patterns — enumerated, not implied.** Banned: purchasable
streak freezes (monetizing anxiety), paywalls on the streak-loss screen
(kicking someone who's down), fake urgency ("only 2 spots!"), guilt copy,
opt-out-hostile emails. The cancel flow already set this bar (Part 5 §9);
growth features don't get an exemption.
4. **Every mechanic ships with a metric and a kill criterion** (§14). A
retention feature that doesn't move retention is UI debt.

**The loop these features assemble:** workout → *visible* progress (Form
Score) → identity (streak, mastery, badges) → social proof (boards,
challenges) → share (cards → referral → growth) → return trigger (recap,
freeze save, program day). Each section below is one arc of that loop.

## 1. What each feature is for (metric map)

| Feature | Primary metric | Guardrail |
|---|---|---|

| Form Score™ §2 | W1→W4 retention (progress visibility) | score inflation
(distribution drift alarm) |
| Streaks + freezes §3 | DAU/WAU ratio, D7 | churn spike after streak loss
|
| Challenges / League §4 | WAU, org adoption % | gaming flags (v1 §14) |
| Share cards + referral §5 | K-factor, activated referees | fake-account
rate |
| Programs §6 | D30/D60 (the finish-line effect) | abandonment week ≥ 2 |
| PR + badges §7 | session frequency | notification fatigue |
| Recap + resurrection §8 | resurrection rate, recap CTR | unsubscribe
rate |

---

## 2. Form Score™ (the proprietary metric — feature #1)

### 2.1 Definition (no new math — packaging of what the engine already
commits)

- **Set score:** `SetSummary.avgFormScore` (Part 2 §3.8, committed rep
scores only — live frame-quality never persists, so the score can't be
gamed by posing between reps).
- **Weekly Form Score:** mean of set scores in the user's week (user TZ),
**integer**, shown only at ≥ 5 scored sets that week (Part 3 §3.2's gate,
reused); otherwise "—" with copy `form.week.notyet`: *"A few more sets and
your weekly Form Score appears."*
- **Per-exercise mastery states** (unifies with 2B §4.2's progression term
— one ladder everywhere): `Learning` (< 10 scored sets lifetime) →
`Developing` (avg < 70) → `Solid` (70–84) → `Mastered` (avg ≥ 85 over the
last 3 sessions of that exercise). Mastered is exactly the recommender's
promote-trigger, so the library badge, the "ready to progress" chip, and
the program auto-swap prompt (§6.4) can never disagree.

### 2.2 Display rules (Trust doctrine applied)

Weekly delta (`84 → 88`) renders only when **both** weeks pass the 5-set
gate; a partial week shows the current number alone — a delta against
noise is a lie with an arrow on it. Method sheet `form.score.how` (2B §6
table row, one paragraph): scored per rep from your joint angles against
the exercise's standards, on your device. Surfaces: Home hero card ·

exercise detail (mastery ring) · recap (§8) · share cards (§5) · org
member drawer & boards (Part 3 — min-set gates already aligned) · TV mode.

### 2.3 Integrity & the ™

Global boards show verified users only (v1 §14 — unchanged); org boards
are socially self-policing. Distribution telemetry per definition (Part 2
§9.4) doubles as the inflation alarm: a threshold tweak that shifts the
population +10 shows up before users feel "everyone's a 95 now." On the ™:
use it as branding freely; **registered** protection is a trademark filing
— one conversation with an IP attorney when revenue justifies it, noted
and parked.

---

## 3. The rewards: the streak, badges and points (feature #2; ROADMAP 45a)

*(Rewritten 2026-12-30 to Kd's rules of 2026-12-23, `rulings/2026-12-30-45a.md`: the streak was counted in days. The code is
`apps/api/src/modules/gamification`; the badges' names and codes are `packages/shared/src/badges.ts`.)*

### 3.1 What counts

- **A training day** is one thing everywhere below: a day with a workout that counts, a run of 200 m or more, a visit to the
  person's gym (Kd, 2026-09-01) or a gym workout from a watch (2026-12-04), in the person's own time zone (a visit's day is the
  gym's).
- **A workout counts from 5 minutes of time trained**: for the streak, badges, weekly challenges and points. A shorter one stays
  in History and keeps its records.
- **The server works everything out** from what it holds already, in one step under one lock for the person (`settle`), at every
  save and every read of the person's rewards, so no two screens differ and a save sent twice changes nothing.
- **Nothing earned is taken away.** A badge stage held stays held. The total falls only when something is deleted (the person's
  own run or meal, a watch's workout, a visit staff remove; or a meal moved to another day), and then by what their history lost with
  it: never by a time zone changed, a gym left, other days planned, a meal's foods corrected or a day's new food target.
- **What a workout is told is what the total gained when it was saved**: a week's points go to whatever was saved first, not to
  what was done first.
- **A move to another time zone** puts the same training on other days. It adds nothing and takes nothing, in the total or the
  streak; from then on days are read on the new clock.

### 3.2 The streak, in weeks

Monday to Sunday. A week counts with one training day, so a rest day never breaks anything, and this week is open until Sunday
ends. **A freeze** covers one missed week by itself, adding nothing to the streak; one is earned for every 4 weeks kept, two can
be held, none is ever sold. Two weeks missed with one freeze ends the streak and keeps the freeze. The longest is shown for
ever. A workout that reaches the server late fills its week, and a streak that looked lost comes back; it never ends a streak that
is running (a freeze would have been spent earlier). Only training deleted has the streak worked out afresh.

### 3.3 The perfect week and the month

- **A perfect week**: training on as many days as the person planned in setup (`trainingDays`), and never more than 6, so nobody
  is paid for having no rest day. Each week keeps the number planned when it was trained (`training_weeks`); this week follows
  the answer until it is perfect. A number changed later makes no old week perfect and takes none away, and a week trained before
  any number was answered is never judged.
- **The Month Badge**: a calendar month with 12 training days or more, earned afresh every month.

### 3.4 Badges

21 badges, most in four stages, Bronze, Silver, Gold and Platinum; 76 stages in all.

| Badge | Counts | Bronze | Silver | Gold | Platinum |
|---|---|---|---|---|---|
| Workouts | workouts | 1 | 10 | 50 | 100 |
| Week Streak | the longest streak, in weeks | 3 | 7 | 30 | 100 |
| Perfect Week | perfect weeks | 1 | 4 | 12 | 26 |
| Training Time | hours of workouts and runs | 5 | 25 | 100 | 250 |
| Calories Burned | kcal burned in workouts | 1,000 | 10,000 | 50,000 | 100,000 |
| Perfect Form | workouts with form 100 | 1 | 5 | 20 | 50 |
| Form Master | workouts with form 90 or higher | 5 | 20 | 50 | 100 |
| Variety | kinds of exercise | | 5 | 12 | |
| Early Bird · Night Owl | workouts started before 8 am · at 9 pm or later | 5 | 20 | 50 | 100 |
| Distance Run | kilometres run | 10 | 50 | 250 | 1,000 |
| First Meal Logged · First Meal Photo | the first | 1 | | | |
| Food Days | days with food logged | 7 | 30 | 100 | 365 |
| Protein Target | days on the protein target or over it, as Your week in food judges a day | 7 | 30 | 100 | 250 |
| Steps | steps | 100,000 | 500,000 | 1,000,000 | 3,000,000 |
| Gym Visits | days visited, as the Leaderboard counts them | 10 | 50 | 100 | 250 |
| Classes | classes attended | 5 | 25 | 50 | 100 |
| Gym Challenges | a business's challenges finished (below) | 1 | 5 | 10 | 25 |
| Weekly Challenges | weekly challenges done | 5 | 25 | 50 | 100 |
| Month Badge | months earned | 1 | 3 | 6 | 12 |

The last three gym badges are listed only for a member of a business, or somebody who holds a stage of one. In Safe mode
Calories Burned is neither shown (on any page, or on the phone) nor given; a stage held is still counted, and is back once Safe mode
is off. Another member sees only the training badges Kd named on 2026-11-01 (Workouts, Week
Streak, Perfect Form, Form Master, Variety, Early Bird, Night Owl); every other badge is the person's own until it is put on that
list. Nothing is given for weighing in, losing weight or eating less.

**A business's challenge is finished** by whoever reached its number, or, where the most (or the lowest) wins, by the first three
places as members see the board, ties included; in teams, by the people who did something for a team that reached the number or
came first. It is written once (`gym_challenge_finishes`), a day after the challenge ends where the app counts and three days
after where staff type the numbers, for those who were members when its last day ended. Somebody hidden from the boards has the place they would have; staff have none.

**On the phone (45b, Kd's drawings of 2026-12-23).** One medal a badge, at the highest stage the server says is earned, on
dark shelves in six groups: Training, Running (its badge, then the running records on a shelf of their own), Food, Steps, "At"
the place's name for a member's own three, and Every week and month. Under it the stage and what the next one takes; one not
started is grey. A stage whose number is reached and not yet given is never drawn as earned. Pressed, it opens its box: the
stages in a row with their days, how far the next one is and its XP; the Week Streak's freezes; the Month Badge's months. A
badge reached since the person last looked is shown once over Achievements ("Badge upgraded" or "New badge"), the best metal
large and the others beside it; a phone that has shown them nothing yet tells only the last day's, by the server's clock. It waits
until every other box or page over the shelves has left the screen, and is kept as shown once it is up, so one the phone never
put up is told next time. Every sentence says only what the server counts: a streak is "a 7-week streak", since a freeze may have
covered a week of it, and a perfect week is never "every day you planned", since 6 days are always enough. The numbers in the
sentences and where each stage begins are the ones the server counts by (`packages/shared/src/badges.ts`). The Month Badge says how
many more days a month needs only while it has that many left. The medals are drawn by
`docs/design/phone/medals/make.py`; platinum is ice blue with a cut gem.

**This Week on the Dashboard** ticks the training days the server sends (§3.1), never the days with any workout, so its ticks, its
"2 of your 3 days" and its line about the streak are one list. The days of the week are not asked, so no day is marked as
planned (Kd, 2026-12-30). The line is drawn only where the answer's week (`weekStart`) is the phone's own: one read before Monday, and
kept with no connection, says nothing of the new week. In Safe mode neither the line nor Results asks for more training.

### 3.5 Points (XP)

A workout 50, for the first two saved in a day · a run of 200 m or more 50 · form 80 or more 20, form 100 50 instead · a week
that counts 30 · a perfect week 100 · a day with food logged 10 · each 1,000 steps 1, at most 10 a day · a day at the gym 20 · a
class attended 10 · a weekly challenge 100, 150 or 250 (easy, medium, hard) · a business's challenge finished 100 · a badge stage
50, 100, 200 or 400 by its metal. A meal from a photo gives nothing more. The levels' curve is unchanged. No weekly challenge asks
for training on all seven days: six is the most.

### 3.6 What the person is told

- **The streak reminder** goes once, on Saturday at 7 pm on their clock, when a streak of 2 weeks or more has no training yet
  this week; not if they opened the app after 5 pm, never in Safe mode. With a freeze held it says the freeze keeps the streak.
- **A badge** had for the first time is "New badge"; a later stage is "Badge upgraded. Workouts is now Gold."
- After a workout, Results says what each part earned (a weekly challenge it finished too), or why the workout itself earned nothing (a third that day, or under 5
  minutes).
- **Banned where a streak has ended:** any paywall, any freeze for sale (Doctrine 3).

## 4. Challenges & the City League (feature #4)

### 4.1 Challenge templates (config, not code — Part 4
`challenges.template_code` + `config`)

| Template | Scope | Win condition (computed from SetSummaries) | Notes |
|---|---|---|---|

| `squat30` "30-Day Squat Challenge" | user | daily rep ladder (day N
target in config), 25/30 days | the classic; T1-only variant for free tier
|
| `consistency20` | user | ≥ 20 active days in 30 | pairs with streaks,
forgiving |
| `formfocus` | user | avg Form Score ≥ 80 on chosen exercise, ≥ 12 sets |
mastery on-ramp |
| `org_reps` "Gym Total" | org | sum of member reps in month, target from
config | the notice-board number |
| `org_active` "Adoption Sprint" | org | ≥ X % members active this month |
secretly an owner-retention feature |
| `league_city` | league | §4.3 | gated |

Join: one tap from Home/console → `challenge_participants`; progress:
Redis increments at sync + nightly true-up worker (same dual pattern as
org counters, Part 3 §3.2); completion → badge + share card +
`challenge.done` push (celebration class). Copy seeds: `challenge.joined`
*"You're in. Day 1 starts now."* · `challenge.behind` (day 10+, < 60 %
pace, max once per challenge): *"You're 40 squats behind pace — one solid
session catches you up."*

**Weekly challenges (built in 35b, `GET /v1/gamification/challenges`).** Not the joined
challenges above: three a week for everybody, Monday to Sunday in their own time zone,
picked on the first read of the week and kept (`weekly_challenges`), from the old app's
list, targets, XP and mix by fitness level (easy, medium, hard). Measured on every read
from the person's own workouts and meals; a done one adds its XP, worked out again from
history like all XP. Never two counting the same thing; calories only with a weight,
form only after the camera in the last 28 days; Safe mode gets only training on 3 days
and food on 5 days. Safe mode answered in a week already picked pauses its other
challenges not yet done until Sunday, even after clearance: a paused one pays nothing for
that week, and one already done keeps its XP. Each week is read in the time zone it was picked in, and a meal deleted or moved
works the XP out again at once. Rule: `gamification/challenges.ts`.

### 4.2 Org challenges (console Slice B/C)

Owner creates from templates (Part 3 §2.3 gating: clinics off), appears on
member Home + TV mode; progress bar is the lobby-screen centerpiece for
the month. No prizes handled by us — the gym supplies its own (a shaker
bottle moves mountains); we supply the scoreboard.

### 4.3 The City League (B2B growth infrastructure — **gate: ≥ 5 paying
orgs in one city**, same discipline as the clinic gate)

Season = calendar month · entry = console opt-in, free · **score = avg
workouts per participating member** (min 10 participants to qualify) —
per-capita by design so a 60-member Jorhat gym can beat a 300-member
Guwahati one; total-volume boards would just rank size. Standings on TV
mode + console + a public city page (org names only, no member data —
§Part 3 §2.4 boundary applies to leagues too). Winner: digital trophy on
their TV mode for the next month + a print-ready *"Jorhat's Most Active
Gym — July 2026"* poster asset. Why it exists: owners recruit **each
other** (a league needs opponents) — the only B2B feature that markets

itself. Anti-gaming: verified summaries only; a gym spiking on flagged
accounts (v1 §14) is quietly excluded from standings with a private note
to you, never a public shaming.

---

## 5. Share cards & referral (feature #5 — the growth loop)

### 5.1 Card generator

**Brought before launch 2026-10-18 (Kd; ROADMAP Stage 5 item 39, Part 2 §11.8):** the
person's own photo with the stats drawn on it, after a workout, a meal photo or a run,
made on the phone and sent through the phone's own share menu.

**Re-planned 2026-12-06 (Kd; `rulings/2026-12-06-39-share-plan.md`, ROADMAP 39a to 39d):** three
cards for each run, workout and meal (the person's photo, a poster, a see-through sticker),
the business's name on its members' cards, made on the phone with nothing new sent to or
kept on the server. The server-side generator below, its stored pictures, signed link, QR
and watermark are not built.

Server-side worker renders PNG (1080×1920 story + 1080×1080 square) from
templates: **workout summary** (exercises, reps, Form Score, streak) ·
**PR card** · **streak milestone** · **challenge complete** · **program
certificate** (§6.5) · **run card** (map thumb, 200 m end-trim per Part 6
§5.4). Org members' cards carry the org logo (Part 3 branding — the gym
markets itself every time a member shares; owners will notice). Free tier:
small wordmark + referral QR (`entitlements.share_watermark` — the
watermark *is* the growth mechanic); Pro: clean, QR optional. Locale-aware
text. Flow: post-workout "Share" → `POST /v1/share-cards {type,
entity_id}` → R2 `share-cards/` (7-day lifecycle, v1 §7.3) → signed URL →
native share sheet, WhatsApp first-class. Rate: 20/day (Redis, quota
module).

### 5.2 Referral program (give-a-month / get-a-month)

- Every user gets `users.referral_code` (7-char, ambiguity-free); link
`https://<domain>/r/{code}` + the same code typed manually on mobile
signup (install-referrer attribution where available, manual entry as the
reliable path — first-touch wins, 30-day window).
- **Reward trigger = referee activation, not signup:** referee completes
**3 workouts within 14 days** → both sides receive **+30 days Pro
credit**. Signup-triggered rewards farm fake accounts;
activation-triggered rewards farm *users*.
- **Credits mechanics (DDL addendum B):** `entitlement_credits(user_id,
plan_id→pro, days, source, expires_unused_at)`; the Part 4 §4.1 resolver
gains a third UNION arm (rank-10 candidate while a credit window is open).
Credits **bank while a paid sub is active** and start counting only when
no paid plan grants — a paying referrer's credit extends their coverage
after cancellation rather than fighting the provider's billing period (no

proration surgery, no Part 5 state-machine exceptions). Bank cap: 180
days/rolling year per referrer.
- Anti-abuse: referee must be a new account · self-referral blocked
(email/device heuristics) · device-fingerprint soft-flag → admin queue
past 3 same-device referrals · no payment method required (activation gate
is the fraud filter) · all grants in `audit_log`.
- Copy: `referral.cta` *"Give a month of Pro, get a month of Pro — when
your friend does their first 3 workouts."* (the condition stated up front
— Trust doctrine, applied to marketing).
- **Org-to-org referral:** owner refers owner → 1 month free appended at
the referred org's first paid renewal + the referrer's next renewal. Year
one: fulfilled manually via admin credit-note (volume will be tens, not
thousands); automated only when that stops being true.

---

## 6. Programs (feature #6 — the retention backbone)

### 6.1 Model (DDL addendum B)

`programs(id, code, name_key, level, goal, weeks jsonb, status)` — `weeks`
= ordered sessions of `{day, exercise_slug, target_sets,
target_reps|hold_s, optional}` · `program_enrollments(user_id, program_id,
started_at, schedule text[], current_day, completed_at, abandoned_at)` —
one active enrollment per user (partial unique, same trick as
subscriptions).

### 6.2 Launch content (authored like definitions: message keys,
versioned, no code)

**Foundations** (4 wk, 3×/wk, pure T1 — the free-tier program,
`entitlements.programs='starter'`) · **Home Strength** (6 wk, 4×/wk,
T1+T2) · **Mobility Reset** (3 wk, daily 15-min F12/F10 — the streak-safe
program, and the clinic segment's natural demo). Pro unlocks all; more
programs are content drops via config, zero deploys — the EDS philosophy,
third application.

### 6.3 Session matching (deliberately fuzzy)

A workout counts toward today's prescribed session when ≥ 60 % of
prescribed exercises appear in it. Exact-match adherence punishes
substitutions and equipment reality; 60 % rewards showing up. This same
number is Part 3 §6.1's **On-plan %** for studios/clinics — consumer
feature and B2B feature are one mechanism.

### 6.4 Progression & schedule mercy

When an exercise hits **Mastered** (§2.1), the next prescribed instance
offers the harder family variant — **prompted, never silent**
(`program.progress.offer`: *"Your squats have been ≥ 85 for three
sessions. Swap in jump squats for week 3?"*). Missed days shift forward (a
program is a sequence, not a calendar); 14 days inactive → `abandoned_at`
+ a no-guilt resume path (*"Week 2, day 1 is right where you left it."*).

### 6.5 Completion

Certificate share card + badge + the recommender's next-program suggestion
(2B §4.2 surfaces it with its "why" chip). Completion rate per program is
the §14 metric; a program with < 15 % completion gets redesigned, not
promoted.

---

## 7. PR celebrations & badges (feature #7)

**PRs** (`user_prs`, addendum B): per exercise — most reps in a set · best
Form Score (≥ 8-rep sets only, quality gate) · longest hold (F10/F12) ·
plus run bests (5k/10k time, longest run). Detected client-side against
the local cache for the **instant confetti** (from `RepEvent`, zero
latency), confirmed server-side at sync (authoritative; multi-device
disagreements reconcile quietly — Part 6 §4.5 pattern). In-app celebration
suppresses the push (no double dopamine, §13).
**Badges** are §3.4 since ROADMAP 45a; what follows is the launch idea they replaced. **Badges:** ~24 at launch — `badges.py` port + streak 7/30/100/365, first
workout, first sync-after-offline ("Basement Session"), 1k/10k lifetime
reps, all-T1-tried ("Full Body Explorer"), Form 90 Club (ten 90+ sets),
program completions, referral activated, challenge winner. **Positive-only
catalog** — no shame badges, no "comeback from being lazy" framing; the
catalog is seed data (Part 4 `achievements`), additions are content.

## 8. The weekly recap & resurrection ladder (feature #8)

**Recap:** Sundays 18:00 user TZ (per-TZ worker batches, the Part 4 §4.3
pattern) · push + email, one engagement-class send (§13) · contents,
display-standard compliant: workouts vs last week · Form Score delta (§2.2
gates) · streak + freezes banked · top exercise · kcal as a **banded
weekly range** (2B §2.3 total-then-band rule) · one highlight
(PR/badge/challenge) · one honest nudge from the recommender's recovery
data (2B §4.2: *"Legs untouched for 9 days — recovered and ready"*) · CTA
= program day or recommended workout. Skip rule: 2 consecutive
zero-activity weeks → recap pauses, resurrection ladder takes over.

                         ❄️
**Resurrection ladder (lapsed = 0 activity):** D3 push *"Your streak
freeze is still banked        "* → D7 email (their own stats: *"Your best week
was 5 workouts. It's still in you."*) → D14 what's-new + win-back → D30
monthly digest cadence → **D90 full stop** (respect is a retention
strategy too). Every rung: one-tap per-channel unsubscribe, honored
instantly, tracked as the §14 guardrail.

## 9–12. Supporting cast (specced brief because the machinery already
exists)

**§9 Localization (#10):** all copy above ships as message keys (Part 2
App A conventions); HI/AS = native-speaker passes before T1 pilots (Part 2
DoD, unchanged). **Voice in Assamese:** Android TTS coverage for `as` is
unreliable → the ~30 workout cues are **pre-recorded audio files** (one
afternoon with a native speaker, ~1 MB bundled); EN/HI use device TTS. A
form-checking app that *speaks Assamese* in a Jorhat gym demo is the
moment the trainer smiles — cheap, decisive.
**§10 Voice coach (#11):** cue policy is already law (Part 2 §4.9 — one
cue/rep, 4 s gap, ≤ 2 repeats, positive reinforcement on fixes); mobile
playback via expo-speech/bundled audio with music ducking; persistent mute
toggle.
**§11 Trainer mode (#12):** stays gated — **≥ 5 paying orgs asking** (the
clinic-gate discipline). When it opens: assignment = §6 programs + Part 3
§6.1 On-plan (already built by then); live-view = the WebSocket that
finally earns its way back (v1 §21). One paragraph on purpose; speccing it
now would be speculation wearing a roadmap.
**§12 QoL trio (#14):** rest timer (auto-starts post-set; default 60 s /
90 s for F1–F3 heavies; editable; local notification if backgrounded) ·
plate calculator (offline barbell math, kg-first with lb toggle) · workout

note (`workouts.note`, addendum B — private, **org-invisible**, the §Part
3 §2.4 boundary extended by default to anything new; that's now the
standing rule for every future field).

## 13. The global notification budget (every push in this playbook, one
table)

| Push | Class | Trigger | Cap |
|---|---|---|---|
| Streak nudge §3.4 | engagement | 19:00, streak ≥ 3, no activity | the
1/day slot |
| Recap §8 | engagement | Sun 18:00 | weekly (owns Sunday's slot) |
| Freeze used §3.2 | transactional-lite | morning after | 1/event |
| PR / badge / challenge-done | celebration | on event, suppressed if seen
in-app | 2/week combined |
| Challenge behind-pace §4.1 | engagement | once per challenge |
1/challenge |
| Resurrection rungs §8 | resurrection | D3/D7/D14/D30 | ladder only, then
stop |
| Org "we miss you" (Part 3) | org | owner-initiated | 1/member/7d
(already set) |

Server-side arbitration (v1 §15): engagement class shares one daily slot —
if two qualify, priority = streak > recap > challenge; losers drop
silently (never queue-and-flood tomorrow). Quiet hours 21:30–08:00 user
TZ. In-app-seen suppression everywhere.

## 14. Measurement & kill criteria (the monthly 30-minute retention
review)

Per feature: adoption %, target metric (§1), guardrail, and a
pre-committed action — e.g., streaks: if streak-loss-week churn > 1.5×
baseline → build repair (§3.3); recap: unsubscribe > 3 %/month → halve
frequency; referral: fake-flag > 10 % of grants → tighten activation gate
to 5 workouts; programs: < 15 % completion → redesign. A/B where volume
allows via `feature_flags` + PostHog cohorts; below A/B volume,
before/after cohorts with honesty about noise (the Trust doctrine applies
to *your* dashboards too). The ritual: first Monday monthly, 30 minutes,
D7/D30 curves by signup cohort + this table — decisions get one line in a
`RETENTION_LOG.md`.

## 15. DDL addendum B (migration `0003_growth`)

```sql
ALTER TABLE users ADD COLUMN referral_code text UNIQUE, ADD COLUMN
referred_by uuid REFERENCES users(id);
ALTER TABLE workouts ADD COLUMN note text;
CREATE TABLE entitlement_credits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 plan_id uuid NOT NULL REFERENCES plans(id), days smallint NOT NULL,
 source text NOT NULL, granted_at timestamptz NOT NULL DEFAULT now(),
 consumed_from timestamptz, consumed_until timestamptz );
CREATE TABLE programs ( id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
code text UNIQUE NOT NULL,
 name_key text NOT NULL, level text, goal text, weeks jsonb NOT NULL,
 status text NOT NULL DEFAULT 'live' CHECK (status IN
('draft','live','retired')) );
CREATE TABLE program_enrollments ( id uuid PRIMARY KEY DEFAULT
gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 program_id uuid NOT NULL REFERENCES programs(id),
 started_at timestamptz NOT NULL DEFAULT now(), current_day int NOT NULL
DEFAULT 1,
 completed_at timestamptz, abandoned_at timestamptz );
CREATE UNIQUE INDEX enroll_one_active_uq ON program_enrollments (user_id)
 WHERE completed_at IS NULL AND abandoned_at IS NULL;
CREATE TABLE user_prs ( user_id uuid NOT NULL REFERENCES users(id) ON
DELETE CASCADE,
 exercise_id uuid REFERENCES exercises(id), kind text NOT NULL,
 value numeric NOT NULL, workout_id uuid, achieved_at timestamptz NOT
NULL,
 PRIMARY KEY (user_id, exercise_id, kind) );
CREATE TABLE challenge_org_scores ( challenge_id uuid NOT NULL REFERENCES
challenges(id) ON DELETE CASCADE,
 gym_id uuid NOT NULL REFERENCES gyms(id), score numeric NOT NULL, rank
int,
 PRIMARY KEY (challenge_id, gym_id) );
```

Resolver amendment (extends Part 4 §4.1): third UNION arm selects
rank/entitlements from `plans` joined via active `entitlement_credits`
windows; credit consumption (`consumed_from/until`) is stamped by the
day-close sweep only when no paid candidate exists — banked otherwise
(§5.2). DPDP cascade (Part 4 §5.2) extends to: credits, enrollments,
user_prs, org_scores rows.

## 16. Build mapping & acceptance

**Ships with v1 core (Phases 2–4, per v1 §21 sequencing):** §2 Form Score
surfaces · §3 streaks/freezes · §5 share cards + referral · §7 PR/badges ·
§8 recap. ✔ *Done when:* freeze auto-save fires correctly across a
TZ-travel test · delta gates verified (no delta on 4-set weeks) · referral
end-to-end on sandbox (activation gate, credit banking while paid, credit
consumption after cancel) · recap renders banded kcal and honors the
Sunday slot arbitration · share card generates < 5 s and WhatsApp-shares
with working QR.
**v1.1 (with console Slice B):** §4 personal + org challenges. **Gated:**
City League (5 orgs/city) · Trainer mode (5 orgs asking). **Content track
(parallel, no code):** 3 launch programs · badge catalog · HI/AS passes +
Assamese cue recordings.

---

*— End of Part 7. Final queue item: **Part 8 — Ops Runbook** (deploy,
monitoring, backup drills, incident basics, launch checklist).*
