<!--
Part 3 — Organization Console (gyms/studios/clinics)
Extracted from aihomegym.pdf (pdftotext). Hard line-wraps and occasional
table/DDL wrapping are extraction artifacts, not content changes. When an
exact value (price, threshold, SQL) looks garbled, verify against the PDF.
This file is spec — BINDING. Do not modify; record deviations in DECISIONS.md.
-->

# Part 3 — The Organization Console (Gyms · Studios/PT · Physio Clinics):
Full Specification

**Prerequisites:** Architecture v1 (§8 tenancy, §9 plans, §11 sketch) ·
Part 2 (SetSummary contract §2.4, T1/T2/T3 tiers, message-key i18n) · Part
2B (display standard §6, org segments & clinic positioning §7).
**Scope:** the owner/staff-facing web console for every organization type,
screen by screen — every widget's data contract, every query it reads,
every empty/edge state — plus the org-type deltas and the build slices.
The **member-facing** app is out of scope except where the console creates
obligations in it (visibility disclosure, leaderboard opt-out, join flow).

## 0. Amendments to Architecture v1 (recorded here so the document set
stays consistent)

1. **Secrets addendum (Part 2 §0):** beyond v1 §18's list, rotate
`VITE_LOCATIONIQ_KEY` (shipped inside the public JS bundle — readable by
anyone today), `RAPIDAPI_KEY`, `USDA_API_KEY`. Geocoding moves behind the
server `geo` module as already planned.
2. **Meal photos are never persisted** (Part 2B §3 supersedes v1 §7.3's
`meal-photos/` R2 bucket): analysis is in-memory, one vision call, photo
discarded. Delete that bucket from the infra plan; the privacy line
"photos are analyzed, never stored" appears in the scan UI and in every
org-facing privacy sheet — it matters double for clinics. *(AMENDED 2026-10-28, `rulings/2026-10-28-33a.md`: since the scanner runs on OpenAI, the line is "Photos are analyzed and never kept by the app. The scanning service keeps a copy for up to 30 days to check for abuse." OpenAI keeps API inputs that long for abuse monitoring; only its zero-data-retention approval would make the old line true.)*
3. **"Gym Dashboard" → "Organization Console."** Four segments (new gyms,
premium-aspiring gyms, boutique/PT studios, physio clinics) resolve to
**three product org types** — `gym` (both gym segments; "premium-aspiring"
is a *pitch*, not a product fork), `studio` (boutique/PT), `clinic` —
implemented per Part 2B §7 as vocabulary + feature-matrix overrides on v1
§8's tenancy. No new architecture.
4. **(2026-09-21) The console is the browser's alone, and join codes are abandoned**
(RULINGS 2026-09-21; the design is §10). The member app is the phone's alone: this
console is never built into it, and it must work in a PHONE's browser as well as a
computer's. Every mention in this Part of a join code, a poster or a QR that joins —
§2.2's "Invite (share code / print poster)" and "Create / rotate / expire codes",
§4.0's first code, §4.3's Invite sheet, §4.7's **Codes**, §9.13 — is superseded by
§10: a person comes into an organisation only by an invitation to their email
address. Staff are invited the same way (§10.3) and a seat is counted as §10.4 says.

---

## 1. Personas & jobs-to-be-done (what each screen must answer in one
glance)

| Persona | Role | The question they open the console with | The number
that decides renewal |
|---|---|---|---|
| Gym owner (Jorhat-tier, 60–300 members) | `owner` | "Are my members
actually using this, and is it keeping them from quitting?" | **Adoption
%** + at-risk saves |
| Gym manager / front desk | `manager` | "Get this walk-in signed up in 30
seconds" | time-to-join |
| Trainer / Coach | `trainer` | "Who needs my attention today, and is
their form improving?" | member form-score trend |
| Studio / PT owner (10–40 clients) | `owner` | "Which of *my* clients
trained this week, on the plan I gave them?" | per-client adherence |
| Clinic clinician (Phase 2) | `trainer` (vocab: *Clinician*) | "Did my
client do their assigned home exercises, safely?" | **adherence %** per
client |
| Kd (internal) | `admin` | — lives on the separate admin panel (v1 §6.1,
Part 2 §9.4), **not** in this console | — |

Design law derived from these: the console is a **retention instrument the
org uses on its members**, not an analytics toy. Every screen ends in an
action (nudge, print, invite, upgrade) — data that doesn't lead to an
action is decoration and gets cut.

---

## 2. Org model, roles, vocabulary & feature matrix

### 2.1 Additions to the v1 §8 schema (columns only; DDL lands in Part 4)

`gyms` (table keeps its name; it's the *org* table) gains: `org_type
('gym'|'studio'|'clinic')`, `timezone` (IANA, set at onboarding, default
from browser), `locale`, `currency_display`, `owner_included_as_member
bool default true`, `activation jsonb` (checklist state, §5.1).
`gym_members` gains `removed_at timestamptz null` — membership is a
**validity interval** `[joined_at, removed_at)`; every org rollup counts a
workout iff the user was a member **on the workout's date** (this one rule
kills a whole class of "my numbers changed" bugs: history never
re-attributes when people join or leave). `gym_codes` gains `label` (v1:
one code; now multiple named codes per org — "Front Desk", "Morning
Batch", "Dr. Sen's clients" — each is a **group tag** on the memberships
it creates; this is the entire mechanism behind studio cohorts and clinic
caseloads, at the cost of one column).

### 2.2 Roles & permissions matrix (enforced server-side per route; UI
merely hides)

| Capability | owner | manager | trainer |
|---|---|---|---|
| Overview, Leaderboard, Reports (view) | ✔ | ✔ | ✔ |
| Members list + detail | ✔ | ✔ | ✔ (every type since 2026-10-10, ROADMAP 4e: a studio's coach reads the people in the app as a gym's trainer does: a name, the join date, the group, whether their place is free and whether it is one of the paid places; the owner's ticks decide the rest) |
| Invite (share code / print poster) | ✔ | ✔ | ✔ |
| Remove / restore member | ✔ | ✔ | — |
| Create / rotate / expire codes | ✔ | ✔ | — |
| Send "we miss you" nudge | ✔ | ✔ | ✔ (own members) |
| Billing (view, upgrade, payment method, cancel) | ✔ | — | — |
| Staff management | ✔ | — | — |
| Settings (profile, logo, vocabulary, privacy) | ✔ | ✔ (no privacy) | —
|

| TV-mode token create/revoke | ✔ | ✔ | — |
| CSV export (members, activity) | ✔ | ✔ | — |

Vocabulary overrides (Part 2B §7), applied by org_type through the same
message-key system as the member app — zero forked screens: `gym`: Members
/ Workouts / Trainer · `studio`: Clients / Sessions / Coach · `clinic`:
Clients / Sessions / Clinician. Copy rules for clinic strings are
**linted** exactly like Part 2's definition linter: the words "rehab",
"treatment", "therapy", "diagnosis", "recovery %" are build failures in
clinic-visible keys. Adherence and activity — nothing clinical, ever.

### 2.3 Feature matrix by org type

| Feature | gym | studio | clinic |
|---|---|---|---|
| Leaderboard + TV mode + poster | ✔ default on | ✔ (per-group boards) |
**off by default** (patients ranking each other is harm, not motivation;
owner may enable for wellness programs) |
| Challenges (v1.1) | ✔ | ✔ | off |
| At-risk list | ✔ | ✔ | ✔ (renamed "Inactive clients") |
| Groups (named codes) | optional | **core** | **core** (caseloads) |
| Trainer scoping to group | not built, and not the rule since 2026-10-10 (ROADMAP 4e): a trainer or coach with the tick reads everyone in the app, in every type |||
| Program/plan assignment surfacing | v1.5 | v1.5 core | Phase 2 core |
| Adherence report per client | — | v1.5 | Phase 2 core |
| Monthly org report PDF | ✔ | ✔ | ✔ (adherence framing) |

### 2.4 The org-visibility boundary (a promise, not a setting)

Organizations see, for their members and only during the membership
interval: **workout activity** (dates, exercises, sets/reps/hold time,
duration), **form scores & fault categories** (from `SetSummary` —
aggregates and per-set values), **streaks and challenge participation**.
Organizations **never** see: meal logs or nutrition anything, body
weight/measurements, AI-coach conversations, run GPS routes, or activity
from before joining / after leaving. This boundary is (a) enforced in the
`reports`/`gyms` repos (queries physically cannot join those tables for
org callers), (b) disclosed to the member at join time — the join screen
shows a "What {org} can see" sheet with exactly this list — and (c)
restated in Settings → Privacy on both sides. For clinics this disclosure
doubles as the consent record (DPDP/GDPR): joining a clinic code =

explicit consent checkbox, timestamped in `gym_members.consent_at`. This
is the Trust Layer's doctrine applied to B2B: the org console is powerful
*because* its limits are legible.

---

## 3. Information architecture & data contracts

### 3.1 Navigation

Responsive web app (owners live on phones; **no native console app**).
Left rail (desktop) / bottom tabs (mobile): **Overview · Members ·
Leaderboard · Reports · Billing · Settings** (+ **Staff** under Settings;
+ **Groups** surfaced as a filter everywhere rather than a screen). A
persistent trial/renewal banner slot sits above all screens (§4.2). URL
scheme `/console/:orgSlug/...` — the console is a separate route group in
`apps/web` (v1 §4's `apps/dashboard` folds into `apps/web` as a route
group; one deploy, shared auth, less infra — recorded as the
implementation choice).

**The menu as built, and the look of every page: §17** (2026-09-26).

### 3.2 The rollup layer (every widget reads these; nothing queries raw
tables ad hoc)

| Source | What | Refresh | Notes |
|---|---|---|---|
| `org_daily_stats` (table, worker-built) | per org × day:
`active_members, workouts, sets, total_reps, minutes, avg_form_score,
new_members, removed_members` | nightly at 02:00 **org TZ** +
rebuild-on-demand (admin) | day boundaries in `gyms.timezone`;
membership-interval rule §2.1 applied here, once |
| `org_live_counters` (Redis, 5-min TTL) | today's workouts, actives-today
| on read, cached 5 min | powers "today" tiles without touching PG per
view |
| `lb:org:{id}:{yyyymm}:{board}` (Redis ZSET, v1 §7.2) | leaderboard
standings | updated at each workout sync | boards: `formscore` (avg, min 8
scored sets in month), `workouts`, `streak` |
| `org_member_stats` (view) | per member: last_active_at, workouts_7d/30d,
avg_form_30d, joined_at, group | live view over indexed columns | Members
table + detail drawer |

| `at_risk` (query over the above) | §4.3 definition | computed on page
load, cached 1 h | capped list, ordered by value |

**Definitions (canonical — reports, tiles, and sales decks must all match
these):**
- **Active member (Nd):** ≥ 1 synced workout in the last N days (org TZ),
while a member.
- **Adoption %:** active_30d ÷ current members. **Utilization %:** current
members ÷ seat cap. (Two different numbers; the Overview shows adoption,
Billing shows utilization — never blur them.)
- **At-risk:** current member · joined > 14 days ago · had ≥ 1 workout in
their first 21 days or in the prior 30-day window · **0 workouts in the
last 14 days**. Sorted by lifetime workouts desc (save the most invested
first), capped at 20.
- **Avg form score:** mean of `SetSummary.avgFormScore` over scored sets
in window; displayed as an integer per Part 2B §6; suppressed (—) below 5
scored sets.

### 3.3 Console API surface (consumed only by these screens; feeds Part
4/5)

`GET /v1/orgs/:id/overview` (tiles + 8-wk series + at-risk) · `GET
/members?query&group&sort&cursor` · `GET/POST /members/:uid/nudge` ·
`DELETE /members/:uid` (soft: sets `removed_at`) · `GET
/leaderboard?board&month` · `POST /tv-token` / `DELETE /tv-token/:id` ·
`GET /reports` / `POST /reports/generate` · `GET /billing` (+ Part 5
endpoints) · `GET/PATCH /settings` · `GET/POST/PATCH /codes` ·
`GET/POST/DELETE /staff` · `GET /export/members.csv`. All org-scoped
routes pass the RBAC middleware (§2.2) and are rate-limited per user;
every mutating call writes `audit_log`.
---

## 4. Screen-by-screen specification

Format per screen: **Purpose → Zones/Widgets (with data contract &
refresh) → Actions → States (loading/empty/error/edge) → Events emitted.**
Loading state is skeletons everywhere (never spinners-over-blank); every
error state has a retry and never dead-ends.

### 4.0 Onboarding wizard (first-run; also the self-serve trial start)

**Purpose:** stranger → org on trial with a printed poster in **≤ 5
minutes**. The metric that predicts everything downstream is **TTFMJ —
time to first member joined** (instrumented start-to-join).

Steps (each skippable except 1–2; progress persisted per step so
abandonment resumes):
1. **Org basics** — name, city, `org_type` picker (three cards with
one-line descriptions; picking `clinic` shows the positioning line from
Part 2B §7 verbatim and the consent implications), timezone (prefilled),
locale.
2. **Size & plan** — member-count slider → recommended seat tier (v1 §9.2
tiers; `studio`/`clinic` see the **Micro tier, ≤ 25 seats** — price
proposed at ₹999/mo gym-studio / ₹1,499 clinic, **final numbers ratified
in Part 5**) → **Start 7-day free trial** (no card required;
`plans.trial_days`; a free trial code from KWAZO, typed here, gives a longer
one: Part 5 §6.2, as built).
3. **Branding** — logo upload (PNG/JPG ≤ 2 MB → R2 `gym-assets/`,
server-resized to 512px; shown live on a member-app preview so the owner
*sees* the white-labeling immediately).
4. **First join code** — auto-created (`label:"Front Desk"`, human-safe
6-char alphabet, no 0/O/1/I); **QR poster PDF** generated inline (worker
job, ≤ 10 s, §4.5) with a big **Print** button and a **WhatsApp share**
button (poster + code as an image — this is how Assam actually distributes
it).
5. **Add your team** — invite manager/trainer by email/phone (skippable).
6. **Done** → Overview, with the **Activation checklist** pinned (§5.1)
and, if `owner_included_as_member`, the owner silently joined as member #1
(complimentary, not seat-counted) — so the demo works on their own phone
in the parking lot.

States: resume-on-return · logo upload failure → keep going, checklist
carries it · code collision → regenerate silently. Events:
`org_created{type}`, `org_trial_started`, `org_logo_added`,
`org_poster_downloaded`, `TTFMJ` timer start.

### 4.1 Overview

**Purpose:** the renewal argument, self-served daily. One screen: are
members using it, is it trending right, who needs saving.

| Zone | Widget | Data (source · refresh) | Notes / states |
|---|---|---|---|
| Banner | Trial / renewal / payment state | `subscriptions` · live | §4.2
state table |
| KPI row | **Active members (30d)** with 7d sub-stat · **Workouts this
week** · **Adoption %** · **Avg form score** | tiles: `org_daily_stats` +
`org_live_counters` · nightly + 5-min | each tile shows Δ vs previous
period (▲▼, org TZ weeks); form tile suppressed < 5 scored sets; adoption
tile tap → Members filtered to inactive |
| Chart | 8-week trend — workouts (bars) + active members (line) |
`org_daily_stats` rolled to weeks · nightly | empty (< 1 wk data):
friendly "first week collecting" state with the checklist beside it |
| List | **At-risk members** (top 5 of the §3.2 query, "Inactive clients"
for clinic) | cached 1 h | row = name · last active · lifetime workouts ·
**[Send nudge]** one-tap (push via member app: "Your gym misses you    💪—
{org}"; rate-limit 1/member/7d). Empty:
"Nobody's slipping — nice." Error: retry chip |
| Side | Activation checklist (until complete, §5.1) · This month's report
shortcut | `gyms.activation` | disappears forever once done |

Events: `console_overview_viewed`, `at_risk_nudged`, tile taps. **Edge:**
org with 0 members ever → Overview *is* the checklist + poster CTA (no sad
empty charts).

### 4.2 Banner state machine (persistent slot, all screens)

| State | Condition | Copy & CTA |
|---|---|---|
| Trial info | trial, > 3 days left | "Trial — X days left · **Add
payment**" (dismissible/day) |
| Trial urgent | ≤ 3 days | amber, not dismissible: "Trial ends {date}.
Members keep Pro features only if a plan is active. **Choose plan**" |
| Trial expired → grace | 0–14 days past, unpaid | red: "Trial ended —
members have moved to the free tier. Reactivate to restore.
**Reactivate**" — console goes **read-only** except Billing |
| Past-due | payment failed | v1 §10 dunning (5-day grace): "Payment
failed — retrying. **Update payment method**" |
| Seat pressure | members ≥ 90 % of cap | "87/100 seats — **Upgrade
tier**" (the cost-ceiling-as-upsell mechanism, v1 §8) |

| Healthy | else | no banner |

Its words today are in `billingView.js`; who sees which is §17.13's.

Entitlement truth (restating v1 §8 so support tickets answer themselves):
on trial/subscription expiry, member entitlements degrade to `free`
**immediately**; data is never deleted; the console stays read-only 14
days, then archived (restorable by reactivating). Member-side, each ex-gym
member gets the win-back Pro prompt — the B2B→B2C funnel firing exactly
where v1 designed it.

**A business KWAZO has closed, as built** (ROADMAP Stage 2 item 14b; `rulings/2026-12-30-14b.md`). Nothing
closes a business by the clock (RULINGS 2026-10-02): only Kd does, on his admin page's Businesses, with a
reason picked from five, and he opens it again there. `gyms.status` is `archived` while it is closed.

- **Its staff** see one page on every address of its console: when it was closed, why, that nothing is
  deleted, and support's address. Every owner with an address they proved is emailed the reason once. One gate
  stands behind the checks of every address that begins `/v1/orgs/:gymId`: staff read 409 `org_archived`,
  anybody else 404, and `GET /v1/orgs/:gymId/closure` alone still answers its staff.
- **Its members** no longer have it among their places, get nothing from its plan from that moment, and keep
  their account, their history and any plan of their own. No message, notification, missed class or
  scheduled card charge comes from it. Opened again, nobody is called a no-show for a class it was closed for at
  any moment from the last one to cancel for free until the class's end; who came is marked. Its website, its
  front desk's devices and joining it stop.
- **Its plan with KWAZO** takes no more payments. A running one is set to end with the month paid for, at
  Paddle at once or at Razorpay in the hours before; one whose payment failed ends now; a payment window left
  open is closed; a payment taken after the closing is refunded, by when the money was taken, and the plan it was for
  ends at once. Opened again while that month still runs, the plan carries on, with a smaller size it had chosen
  for its next month, unless the business had asked for the cancel itself or its end is too close to keep it. What
  a payment company does not answer, the worker asks again every minute; a refusal to carry on, for a day. A
  business is not closed in the minute its owner's change of size is with the payment company.
- **What is still sent by a link** follows the same rule: the link in an owner's security alert shows and does
  nothing while the business is closed, or its owner blocked, and no such alert is sent then.
- **Opening** is refused once the owner's account is deleted. Nothing of the business is deleted by a closing.

### 4.3 Members

*(AMENDED 2026-09-19: the gym's own member list — upload, reconcile, invites, the
code admitting at once, CSV export's escaping — is §9, which wins where this differs.)*

**Purpose:** roster, seats, and the 30-second walk-in join.

Header: **Seat meter** (`members / cap`, color at 90 %) · search · filters
(group/code · status active|at-risk|inactive|removed · joined range) ·
**[Invite]** (sheet: show code big, QR, WhatsApp share, poster PDF per
code) · **[Export CSV]** (owner/manager; columns = table columns; respects
§2.4 boundary).

Table (`org_member_stats`, cursor-paginated 50/page, server sort): Display
name · Group (code label) · Joined · Last active · Workouts 30d · Avg form
30d (— under 5 sets) · Streak · ⋮ (Nudge / View / Remove). Sort default:
last active desc. Trainer role: pre-filtered to their group(s), Remove
hidden.

**Member detail drawer** (tap row): identity chip (display name, member
since, group) · 12-week activity sparkline · exercise mix (top 5 by sets)
· form-score trend line · fault mix (top 3 fault categories by count —
*this is what makes a trainer nod*: "his squats cave inward, the app sees
it too") · last 10 sessions list (date, exercises, sets, avg score) ·
actions: Nudge · Assign program (v1.5, disabled with "coming" tag) ·
Remove. **Everything here derives from SetSummary aggregates — nothing
outside the §2.4 boundary is even queryable by this screen's repo.**

Remove flow: confirm sheet → sets `removed_at` (seat freed instantly;
history retained; member app notifies "You've left {org} — your workouts
are yours forever" + Pro win-back). **Restore** available 30 days (clears
`removed_at` if seats allow). Edge cases: duplicate display names →
disambiguate with join-month suffix in org views only · member of 2 orgs →
appears in both rosters, each sees only membership-interval activity

(§2.1) · code used by a stranger → they're a member like any other; owner
removes; **rotate code** suggested inline after any removal.

### 4.4 Leaderboard

**Purpose:** retention theater inside the facility; the poster/TV are the
app's own marketing to non-users on the floor.

Boards (month picker, org TZ): **Form Score** (avg over month, min 8
scored sets — quality gate stops one lucky set topping the board) ·
**Workouts** · **Streak**. Row: rank · display name (member-app setting:
first name + last initial default; **opt-out toggle lives in the member
app**, opted-out members simply don't appear) · value · movement vs last
week. **Board renders only at ≥ 3 eligible members** (below that: invite
CTA instead — a leaderboard of one is an insult). Groups filter (studio:
per-cohort boards). Clinic: whole screen hidden unless owner enables
(§2.3).

**TV mode:** owner/manager creates a **display token** → URL `/tv/:token`
— fullscreen, logo + rotating boards (20 s), auto-refresh 60 s (Redis
read; ~free), joins-this-month ticker, QR + code footer ("Scan to join
{org}"). Token is view-only, revocable, expires with subscription; safe on
any lobby screen. States: pre-3-members → shows QR + "Be first on the
board".

**Poster generator:** per-code A4 PDF (worker ≤ 10 s): org logo, "Free
with your membership" line, QR + code, 3-step how-to, bilingual (org
locale + English; AS/HI keys from Part 2 Appendix A conventions). Monthly
variant: top-3 podium + QR — the notice-board refresh that keeps the app
visible offline. Delivery: download + WhatsApp share; stored in R2
`reports/`.

Events: `tv_mode_started/heartbeat`, `poster_downloaded{variant}`,
`leaderboard_viewed`.
### 4.5 Reports

**Purpose:** the monthly renewal argument, generated for the owner and
*sent* to them — never assume they'll come looking.

**Monthly org report (PDF, worker job on the 1st, 06:00 org TZ; emailed +
WhatsApp-ready; archived in R2 `reports/`, listed here for 18 months):**
Page 1 — logo, month, four KPIs with Δ vs prior month, one-line headline
auto-picked from the best true stat ("Your members completed **1,240**
workouts — up 18%"). Page 2 — weekly trend chart · top-10 leaderboard ·
new members / removed. Page 3 — exercise mix, avg form score trend,
**at-risk snapshot** ("6 members going quiet — open the console to nudge
them") — the report always ends by sending the owner *back into the
console to act*. Clinic variant reframes page 3 as adherence summary
(Phase 2, §6.2). Numbers follow Part 2B §6 (integers, honest deltas, no
fake precision; calories, if ever shown, as ranges).
On-demand **[Generate now]** (rate-limit 3/day). States: first month
partial → watermark "partial month"; generation failure → auto-retry ×3
then surfaced with support link. Events: `report_generated/emailed/opened`
(open tracking = renewal-risk signal for *you*: an owner who never opens
two reports in a row is churning — this feeds your admin panel, not
theirs).

### 4.6 Billing

Plan card (tier, seats used/cap — **utilization**, renewal date, price in
org currency) · **Change tier** (up: immediate, prorated · down: blocked
while members > target cap with guided remove/upgrade choice; mechanics in
Part 5) · Payment method (Razorpay B2B rails per v1 §10 — B2B billing
never touches app stores) · Invoice list (PDF download) · **Cancel**
(owner only): one honest retention screen (pause 1 month option ·
Micro-tier downshift if eligible) → reason survey (4 options + text; this
survey is your churn dataset) → confirm; post-cancel = the §4.2 expiry
path. Trial state shows "Choose plan" instead of plan card. All money
mutations are idempotent + audit-logged (v1 §10 webhooks doctrine).

### 4.7 Settings (+ Staff)

**Profile:** name, city, logo, timezone (changing TZ takes effect next
rollup; historical rollups never rewritten — `calc_version` philosophy
applied to time itself), locale, vocabulary preview. **Codes:** list
(label, uses, created, status) · create (label + optional expiry/max-uses)
· rotate (old joins keep their group tag; old code dies) · pause.
**Privacy:** the §2.4 visibility sheet verbatim (what the org can/can't
see) + data-request routing (member deletion/export requests are

member-initiated in *their* app; the console only ever sees the §2.4
surface — stated here so owners can answer members' questions correctly).
**Notifications:** report email recipients, at-risk weekly digest on/off,
quiet hours. **Staff:** list, invite by email/phone with role, change
role, remove; every staff mutation audit-logged; last-owner removal
blocked.

---

## 5. Activation, console analytics & staff notifications

### 5.1 Activation checklist (pinned on Overview until complete)

☐ Logo added · ☐ Poster printed/shared · ☐ First **5** members joined ·
☐ First **20** workouts synced · ☐ Monthly report viewed. Stored in
`gyms.activation`; completing all five = **activated**. Rationale:
activation-by-day-7 will be your single best predictor of trial→paid
conversion — instrument it (`org_activated{days_since_signup}`) and steer
onboarding copy/pilot playbooks by it.

*(23b's notes, 2026-10-07; RULINGS that day. The five boxes above were never built: the
logo, the poster and the report do not exist, and join codes are off.)* **What is built is
a "Start here" list, first on Overview**, of what a new gym sets up, each line a button
that opens the page where it is done:

| Step | Its button opens | Ticked while the gym has | Shown to staff holding |
|---|---|---|---|
| What you sell | Memberships (its own page since 23c-i) | a membership type that is not archived | `memberships.manage` |
| Bring your members in | Members, with Import or Add open | a person on its list | `members.confirm` |
| Invite your staff | Members → Staff, the Invite staff form open (since 23c-ii) | somebody on the staff besides the owner, or an invitation still waiting | `staff.manage` |
| Add your classes | Classes | a class with a time slot, neither cancelled, past its last day nor archived | `schedule.manage` |
| Opening hours | Settings, When we're open, open | its hours said (a week, always open, or closed every day) | `org.manage` |
| How members reach you (20a-iii) | Settings, How members reach you, open | a phone number or an email address for its members | `org.manage` |
| Front desk check-in | Settings, Check-in devices open | a device that opened its link and is not switched off | `org.manage` |

- **The server works every tick out from the gym's own rows** each time Overview opens
  (`GET /v1/orgs/:gymId/start-here`); nobody ticks anything, and a tick goes when its
  thing goes. The ticks are the gym's, the same for everybody; a member of staff is sent
  only the steps their own ticks let them do, and the count is out of those.
- **Hide this list** is for whoever holds `org.manage`, for the whole gym, on a gym with a
  live plan (`PUT`, `gyms.activation.startHereHidden`); **Show the Start here list** at the
  foot of Overview brings it back. With every step done the box says so until it is hidden;
  staff who cannot hide it stop seeing it once their own steps are done.
- While the list shows "Bring your members in", the card of that name is not drawn a second
  time under it; hidden, unreadable, or for somebody with no step, Overview is as it was.

### 5.2 Console analytics (server-side PostHog, per v1 §16)

`console_login` (per staff) · `overview_viewed` · `at_risk_nudged` ·
`member_removed` · `code_rotated` · `poster_downloaded` ·
`tv_mode_started` · `report_opened` · `upgrade_clicked/completed` ·
`cancel_started/reason/completed`. Owner-engagement composite (logins +
report-opens + nudges per month) is the leading renewal indicator —
surfaced on *your* admin panel next to per-org cost (v1 §9.3) so every
renewal call starts with the two numbers that matter.

### 5.3 Staff notifications (through the v1 §15 module; same caps & quiet
hours)

Weekly digest (Mon 09:00 org TZ: KPIs + at-risk count + deep link) ·
report-ready (monthly) · seat-pressure (once per crossing) · trial D-5 /
D-1 · payment events. WhatsApp channel adapter (Phase 2 per v1 §15)
upgrades digest + report delivery for India orgs — architected now,
shipped later.

---

## 6. Org-type deltas (what actually differs, and when it ships)

### 6.1 Studio / PT (v1.5 — after gym console is stable; mostly
configuration, one real feature)

Groups become first-class in UI (they already exist as code labels): group
filter pinned on Members/Leaderboard; per-group boards; trainer scoped to
group(s) by default. **The one real feature: program assignment
surfacing** — depends on Programs (v1 §21 #6): trainer assigns a program
to a member/group; member app shows "Assigned by {Coach}"; Members table
gains an **On-plan %** column (sessions matching assigned program ÷
assigned sessions, week window). Micro seat tier live. Pitch delta: gyms
buy *differentiation*, studios buy *client accountability* — same console,
different first screen emphasis (Members-first default tab for studios).
*(2026-11-03: the plans a gym gives its members, meals first, are planned in Part 6 §16.6 and
ROADMAP Stage 2's item 24; that section wins where the two differ.)*

### 6.2 Physio clinic (Phase 2 — **gate: one committed pilot clinic or 5
inbound clinic requests; do not build speculatively**)

Everything in 6.1, plus: vocabulary set (Clients/Sessions/Clinician) ·
leaderboards/challenges off by default · join = consent flow (§2.4,
`consent_at`) · **Client adherence view**: assigned plan vs completed
(calendar heat-strip), avg form score, fault mix, hold-time & ROM trend
for mobility/stretch items (F10/F12 data — the honest, measurable signal a
clinician actually wants) · **printable per-client adherence PDF** (for
their paper file; adherence & activity only) · copy linter active (§2.2).
Positioning boundary (Part 2B §7) is enforced product-wide: the console
*reports what the client did*; the clinician judges what it means. This
sentence appears in clinic terms, onboarding, and the report footer.

### 6.3 Worldwide

Console currency is **display-localized** (₹/$/€ from `currency_display`),
pricing tables per region resolved in Part 5; org TZ drives all time
boundaries (§3.2) — an Auckland gym's "this week" is Auckland's week;
member-side quotas remain UTC (v1) and the two never mix. All console
strings are message keys from day one; RTL deferred until a market demands
it.

---

## 7. Edge cases & policies (the support-ticket pre-emption list)

**Seat downgrade below headcount** → blocked with guided flow (§4.6).
**Code leaked publicly** → rotate + optional expiry/max-uses on new codes;
joins are members, not incidents. **Member in multiple orgs** → allowed;
entitlement = best active (v1 §8); stats per membership interval. **Owner
leaves own gym as member** → toggle off `owner_included_as_member`; staff
role unaffected. **Org deletes account** → subscription cancels,
memberships end (`removed_at = now`), members keep their own data +
win-back prompt, org data archived 90 days then purged (DPDP), audit_log
retained. **Timezone change** → future rollups only (§4.7). **Display-name
abuse on TV mode** → owner can hide a member from boards (member keeps
playing privately); profanity list on display names at the member-app
layer. **Minors** → member app policy question, not console's; boards show
display names only, never photos, partly for this reason. **Two staff edit
simultaneously** → last-write-wins + audit trail; no locking ceremony at
this scale.

---

## 8. Build slices & acceptance criteria

**Slice A — lands in v1 Phase 3 (weeks 6–8), the "gym console v1":**
Onboarding wizard · Overview (tiles, trend, at-risk, checklist) · Members
(table, drawer, invite, remove, CSV) · Codes · Billing (trial→pay, tier
change up, invoices) · Settings/Staff · rollup worker + `org_daily_stats`
· monthly report job + email · banner machine.
✔ *Done when:* a stranger self-serves org→trial→poster in ≤ 5 min (TTFMJ
instrumented) · a member joins by code and their next workout moves
Overview within 5 min (live counter) and next-day rollups · at-risk nudge
delivers a push · trial expiry degrades entitlements exactly per §4.2 with
zero manual steps · report PDF emails itself on the 1st · every §2.2
permission enforced by an API test, not just hidden UI.

**Slice B — v1.1 (rides Phase 4):** Leaderboards + TV mode + poster
generator + weekly digest. ✔ *TV URL runs 24 h on a lobby screen without
interaction; poster prints correctly A4; boards respect opt-out and the
3-member gate.*

**Slice C — v1.5 (with Programs):** §6.1 studio set. **Slice D — Phase 2
(gated):** §6.2 clinic set.

**Sequencing note:** Slice A intentionally ships *before* leaderboards — a
gym owner renews on adoption numbers and saved members; the poster/TV
layer then multiplies adoption. Don't invert it.

---

## 9. The member list

*(ADDED 2026-09-19, a planning chat with no code: RULINGS 2026-08-18, 2026-09-17 and
2026-09-19; ROADMAP Stage 2 items 3 and 5. Where §4.3 or the 2026-08-18 design notes
differ, this section wins: a list row carries no plan, fee or renewal date, and the
uploaded line is not kept. AMENDED the same day on Kd's words (RULINGS 2026-09-19): a
row keeps the gym's own STATUS word and the list can be filtered by it; nobody is
emailed until staff press Invite; and a gym with no other software keeps its list in
the app by hand. Every number marked "measured" came from a command run on 2026-09-19;
the scripts are kept outside the repository, at `D:\Projects\ai-home-gym-member-list\`.)*

### 9.1 What it is

The member list is the gym's own list of its members, held in the app. It serves two
kinds of gym with one mechanism:
- **A gym with other software** exports its list (CSV or Excel) and uploads it whenever
  it likes; each of those uploads is its WHOLE list as of today.
- **A gym with no other software** uploads once (its spreadsheet, or a file from the
  software it is leaving) or never, and keeps the list in the app by hand: staff add a
  person, change one, take one off. An upload can also just ADD people.

The server reads a file, says what it understood and what would change, and changes
nothing until staff confirm. The list keeps each person's name, email, phone, member
number and the gym's own status word ("Active", "Expired", "Frozen" …), and can be
filtered by that word. Staff choose who gets the app — everyone, or a filter such as
Active — and press **Invite**; only then is anyone emailed (9.12), once. For every app
member of the gym the app knows one of three things — on the list · no longer on the
list · never on the list. Nobody is ever removed on their own, and the list never
blocks a join. Fees, renewal dates and payments are NOT part of it; they come later
with the management features (9.11).

### 9.2 Principles (each is a test in 9.10)

1. **Source of truth, never a gate.** The list changes what the gym SEES. It grants
   nothing in 3a, blocks nothing ever, and removes nobody by itself. *(2026-09-21: join
   codes are abandoned, so the way IN is now the gym's invitation, §10.2. What this
   principle still means: a status word, a later upload or dropping off the list never
   blocks or removes anybody by itself — the INVITE is the gym's yes, the list is not.)*
2. **The table is the gym's list as it stands, exactly**: the newest whole-list
   upload, plus what staff have added, changed or taken off since. A person who leaves
   the list leaves the table. History is ONE timestamp on the membership,
   `last_listed_at`.
3. **Matching is worked out when asked, never stored.** App member ↔ list entry by
   VERIFIED email, else by the phone the member gave. There is no link column, so
   nothing can drift, and deleting an account needs no new statement.
4. **A wrong match is worse than a missed one.** Exact keys only. A name never
   matches anyone. A phone match clears a mark and grants nothing (RULINGS 2026-09-17).
5. **Read, show, then write.** Upload → preview → confirm. A confirm applies to the
   list the preview was worked out against, or refuses (Terraform's stale-plan rule).
6. **The same file twice writes nothing**: zero rows touched, the version not bumped.
7. ~~**Keep only what a screen reads**: name, email, phone, member number, status. Every
   other column is dropped in memory, never stored, never logged.~~ **REVERSED
   2026-09-21 (RULINGS; §11): keep what the gym gave us, minus the never-keep list** —
   ten standard fields and the gym's own extra columns. What stands: a never-keep
   column is dropped in the worker, never stored, never logged; and the file itself is
   never stored.
8. **Nothing in the file is believed**: not its name, type, declared sizes or encoding.
9. **Destructive steps carry a guard** sized to the gym (9.8), and an explicit
   acknowledgement for that one action — never a setting.
10. **Nobody is emailed until staff press Invite** (RULINGS 2026-09-19). A confirm
    sends nothing. The status word only chooses who is INVITED; it never decides who
    may join (RULINGS 2026-08-24, reaffirmed 2026-09-17: an upload is days old).
11. **The gym's invite is its yes.** Signing in with an address joins a person only
    where the gym invited that address. ~~Everyone else uses the code.~~ *(2026-09-21:
    there is no code; everyone else asks the front desk to add their email, §10.2.)*

### 9.3 Slices — one chat and one pull request each

| Slice | What lands | Packages | Model |
|---|---|---|---|
| 3a-i | Opening a file safely: type sniff, safe unzip and re-pack, the parse worker, CSV decoding and parsing → a grid of text cells. No database, no route. | `read-excel-file` | Opus xhigh |
| 3a-ii | Understanding the grid: header row, column guesses, cleaning of name, email, phone, member number and status, placeholders, duplicates → rows and plain-word problems; `tools/read-member-file.ts`. No database, no route. | `libphonenumber-js` | Opus xhigh |
| 3a-iii-a | The list on the server, half one: the migration, the reconcile rule, upload (whole list, or add) → preview, the names behind every number, the hourly expiry, the list going when a gym closes. It writes ONE staged row and changes nothing about anybody's membership. | — | Opus xhigh |
| 3a-iii-b | Half two: press Confirm — the one transaction that writes the list, the wrong-file guard, and the reads with the status filter. | — | Opus xhigh |
| 3a-iv | Keeping the list by hand: add one person, change one, take one off, put an app member on the list, remove the unlisted in one call (with its guard). | — | Opus xhigh |
| 3b-i | The invites, sent when staff press Invite (9.12): the records, the queue, the checks before a send, the webhook, unsubscribe. | — | Opus xhigh |
| 3b-ii | Joining by invitation (9.12 "Joining", 10.2): the invitation waiting after sign-in, ONE tap, `claimSeat`; one person's invitation sent again. | — | Opus xhigh |
| ~~3c~~ | ~~The code admits at once (9.13).~~ **Struck 2026-09-21**; its number now carries "codes switched off" (10.6). | — | Opus xhigh |
| 5 | The screen (9.14), in two pull requests: 5a upload, preview, confirm · 5b the list, Invite, by hand, export. | — | Opus xhigh |
| 4a | Staff invited by email (10.3). | — | Opus xhigh |
| 4c | A seat is a person using the member app (10.4). | — | Opus xhigh |

**Split 2026-09-20, building 3a-iii** (the chat's own sizing call, CLAUDE.md §2.3): one chat for one migration, six routes, the guard and 9.10's whole test matrix was too much, and the honest cut is between the half that decides nothing and the half that changes a gym's records. The two are built back to back.

Shared shapes and every constant in 9.9 live in `packages/shared/src/memberList.ts`
(new; `orgs.ts` is already past 1,700 lines). Server code lives in
`apps/api/src/modules/orgs/memberList/`. The word in code, routes and screens is
**member list**; "roster" already means the app-members page in this module and is not
reused. Phone parsing stays on the server (the web never imports the phone metadata).

### 9.4 Opening a file safely (3a-i)

**Measured, and the reason for this slice.** `read-excel-file` 9.3.10 unzips in Node
with `unzipper-esm`, reads each part's LOCAL header and calls `Buffer.alloc(declared
size)`; nothing caps inflated bytes. A 139-byte file whose header claimed 200 MB took
the process from 46 MB to 447 MB; a 153 KB file of honest headers inflated to 150 MB
(365 MB peak). A 5 MB upload could ask for gigabytes and kill the API. Its XML reader
(`saxen`) defines no entities, so entity bombs do not apply, and formulas are never
worked out (it reads the cached value). So the package is kept, and never sees a file
we have not rebuilt ourselves.

**Transport.** `POST` JSON `{ contentBase64, mode, mapping? }`, the photo scan's pattern
(`analyze-photo`): no multipart, so no form can post it cross-site. `bodyLimit` 7.5 MB.
Sign-in, the privilege check and the rate limit all run in `onRequest`, in that order,
BEFORE the body is read — a stranger's 7 MB is never parsed. The file name and the
browser's type are not sent and not used.

**Sniff by content, never by name.**

| First bytes | Treated as |
|---|---|
| `50 4B 03 04` (or `05 06`, `07 08`) | a ZIP → the safe unzip below |
| `D0 CF 11 E0 A1 B1 1A E1` | refused `old_excel_or_password` — a legacy `.xls` AND a password-protected `.xlsx` both look like this |
| `25 50 44 46` | refused `pdf` |
| after any byte-order mark and white space, `<?xml` `<!doctype` `<!--` `<html` `<head` `<body` `<meta` `<table` `<style` `<workbook` or `MIME-Version:` | refused `web_page_or_xml` — an "Export to Excel" button that writes a web page or Excel 2003 XML under an `.xls` name (Kd, 2026-09-19; Excel's own Web Page, Single File Web Page and XML Spreadsheet 2003 saves are the fixtures) |
| anything else | text → the CSV reader |

**Safe unzip and re-pack** (`zipSafe`; Node's `zlib` only, no package):
1. Find the end-of-central-directory record from the tail (last 65,557 bytes). None →
   `not_a_spreadsheet`. Any ZIP64 record, any `0xFFFF`/`0xFFFFFFFF` sentinel, a disk
   number other than 0 → `unsafe_archive` (ZIP64 is never needed under 5 MiB).
2. Walk the central directory, bounds-checking every offset and length: at most 1,000
   entries (Apache POI's figure); flag bit 0 (encrypted) → `old_excel_or_password`;
   method 0 or 8 only; a name that is absolute, holds `..`, a backslash or NUL, or
   repeats → `unsafe_archive`.
3. It must hold `[Content_Types].xml` and `xl/workbook.xml`, else `other_zip` (naming
   OpenDocument or Numbers where the archive says so). A macro part (`vbaProject.bin`)
   is simply never read — step 6's allowlist leaves it behind.
4. For each entry ending `.xml` or `.rels`: read its local header for the data start;
   the data range must lie inside the file and must not overlap an earlier entry's
   (the overlapping-files bomb). The parts' DECLARED sizes over 25 MiB in total →
   `too_complex`, before a byte is inflated (an honest workbook that big is far past
   10,000 rows, and its fix is the member sheet as CSV). Inflate each with
   `zlib.inflateRawSync(slice, { maxOutputLength: its declared size })`.
   `ERR_BUFFER_TOO_LARGE`, a length that differs from the central directory's, or a
   CRC-32 mismatch (`zlib.crc32`) → `unsafe_archive`. (Measured: 50 MB of spaces
   deflates to 50,971 bytes and the cap stops it.)
5. A part containing `<!DOCTYPE` or `<!ENTITY` → `unsafe_archive`. So is a part with a
   tag longer than 64 KiB from its `<` to the first `>` outside a quoted value, or a
   comment, CDATA section or processing instruction never closed (review of PR #85,
   measured: the package took 74 s over one closed 1 MiB tag, 94 s over one whose
   early `>` sat inside quotes, 173 s over one never closed — 32 and 44 ms at 256 KiB);
   one linear pass. A part holding `<sheetData` (a worksheet, whatever its path) with
   `hidden="1"` or `hidden="true"` on a `<row` or `<col` → warning
   `hidden_rows_or_columns` (a filtered view is stored as hidden rows, so this also
   catches "exported a filter"); the pattern never scans past the next `<` or `>`
   (with `[^>]*?` it grew with the square of the size: at 64 KiB 409 ms measured in
   the building chat on the pattern alone and 759 ms in the review that found it).
6. Write a fresh archive of only those parts: stored, true sizes and CRCs, no data
   descriptors, no extra fields, no comment. ONLY this archive reaches the package —
   its sequential reader and our central-directory reader can then never disagree.

**Reading it.** `readXlsxFile(repacked, { parseNumber: plainNumberText, trim: false })`.
`parseNumber` hands over a number cell's stored text, which is what keeps a phone or
member number exact (measured on a real Excel file: `"919876543210"`,
`"1234567890123456"`); `plainNumberText` writes it in plain digits by moving the
decimal point in the text, never through a float, because Google Sheets stores the same
numbers as `9.1987654321E11` and `1.234567890123456E15` (3a-i, Kd's download) — every
digit present, and 3a-ii must not take that for a CSV's damage. Every sheet comes back; a cell becomes
text (string as is · TRUE/FALSE · a date as `YYYY-MM-DD` · empty). A sheet is cut at
10,020 rows and 100 columns and marked `truncated: { rows, columns }` only where
something was written past the cut; blank rows after the last written one are
dropped, blank rows inside are kept (row numbers match the gym's sheet). A workbook the
package cannot read is refused `unreadable_excel`; its error is never read (it can
quote a cell). Excel's "Strict Open XML" `.xlsx` reads exactly as a normal one
(measured 2026-09-19). **The grid's budget** (review of PR #85, Critical): all sheets
together hold at most 1,002,000 cells (one sheet at its cut) and 5,242,880 characters
(as many as the largest CSV), counted in the worker as the grid will be posted —
padded rows, cut cells — or the file is `too_complex`. A workbook can point every
cell at one shared string: one string in the worker, a copy per cell once posted (a
0.8 MB file took the request thread's heap past 1 GB). Excel's own 10,000 × 30 list
is 300,030 cells and 2,900,908 characters.

**CSV: decoding, measured on Excel 16 here** (ANSI code page 1252, list separator `,`):

| Excel's "Save as" | Bytes written |
|---|---|
| CSV UTF-8 | BOM `EF BB BF`, CRLF |
| CSV (Comma delimited) | windows-1252, no BOM, CRLF; a letter outside 1252 (Ł, अ) is written as a literal `?` — lost at export |
| Unicode Text | UTF-16LE with BOM `FF FE`, TAB-separated |
| CSV (Macintosh) | Mac Roman, bare CR line ends — and CRLF after the last line |
| CSV (MS-DOS) | the OEM code page, CRLF — cannot be told from 1252 by decoding |
| every one of them | a 12-digit number in a General cell is written `9.19877E+11`, a 16-digit one `1.23457E+15`: the digits are gone before we see the file |

Ladder: BOM → UTF-8, UTF-16LE or UTF-16BE · else strict UTF-8 (`TextDecoder`,
`fatal: true`) · else, where bare CR line ends are at least as many as CRLF and LF
together (Excel ends a Mac file's last line in CRLF), `macintosh` · else
`windows-1252` (it never fails, so it is last). A NUL left after decoding →
`unreadable_text`. **Windows-1252 is our own table, not Node's** (3a-i, measured
2026-09-19): Node 24.11.1's `TextDecoder("windows-1252")` reads 0x80–0x9F as ISO-8859-1
control characters — 27 bytes, among them € ’ “ ” and Š š Ž ž Œ œ Ÿ — against Python's
cp1252 (Node 22.23.2, CI's and production's, decodes them right); its `macintosh`
matched mac_roman on all 256 bytes. So 1252 is latin-1 with those 27 mapped from the
WHATWG index — one answer on every Node. Boot asserts `utf-8`, `utf-16le`, `utf-16be`
and `macintosh` exist (Node's official builds carry full ICU; a slim build would
not). Excel in a comma-decimal country writes `;`.

**CSV: parsing.** A first line `sep=X` names the delimiter and is not data. Otherwise
Papa Parse's published rule over `,` `;` TAB `|`: parse the first 10 non-empty records
with each; keep those averaging more than 1.99 fields; lowest change in field count
between rows wins, then most fields, then that order; none → `,` (a one-column list of
emails is a real file). A quote opens a field only as its first character; `""` is a
quote; CRLF, LF and CR end a record outside quotes; text after a closing quote is
kept as typed (Excel's behaviour). An unclosed quote at the end → `unterminated_quote`
with its row. One hand-written state machine, table-tested — no CSV package.

**The worker.** Everything after the sniff runs in a fresh `worker_threads` Worker per
file, started on `parseWorker.boot.mjs`, two lines of plain JavaScript that load the
TypeScript worker with tsx's `tsImport` (3a-i, found by CI: `execArgv: ["--import",
"tsx"]` works on Node 24 but not on Node 22.23.2, where Node's own type stripping
loaded the worker and its `./openFile.js` import was not found — production runs
Node 22), `execArgv: []`, `resourceLimits.maxOldGenerationSizeMb: 256`, a 15 s wall clock then
`terminate()`, the bytes copied once and the copy transferred (the caller's Buffer may
share pooled memory, which a transfer would detach), the reply parsed by Zod; a
crash comes back as its error's class name only. At most 2 parses run at once per
process; a third answers 503 `busy`; 3a-iii's route also allows one parse per gym at a
time, so one account cannot hold both. `resourceLimits` does not
cover Buffers — the byte caps above are what bound memory; the worker is what keeps a
slow parse off the event loop and makes a hard timeout possible at all. (Measured: a
`.ts` worker spawned this way, importing a sibling module as `./x.js`, answers under
`node --import tsx` — about 750 ms for the first start — and inside vitest 2.1.9.
Inside vitest the worker's modules load through tsx, not vite, so nothing in it can be
mocked: test the pure functions directly and the worker for its wiring.)

**Out of 3a-i:** `{ ok: true, kind, sheets: [{ name, rows: string[][], truncated:
{ rows, columns } }], facts: { encoding?, delimiter? }, warnings }` (a CSV's one sheet
has `name: null`; 3a-i's warnings are `hidden_rows_or_columns` and `encoding_guessed`)
or `{ ok: false, refusal }` with one refusal from 9.9. The shapes and the refusal
words are `packages/shared/src/memberList.ts`; the entry point is
`parseMemberFile(bytes)`. A worker out of heap answers `too_complex`; a fault of our
own code throws with the error's name only.

### 9.5 Understanding the grid (3a-ii) — the rules that pick, each with a table test

**Header row.** Over the first 20 non-empty rows: +2 for a cell that is a known header
word (below), −3 for a cell that looks like an email or a phone VALUE; the best row
scoring 2 or more is the header (first on a tie); none → the file has no header and
columns are told by their values alone. **Sheet:** the first sheet that yields an
email or phone column; the others are named in `other_sheets_ignored`.

**Header words** are compared after: NFKC · lower case · accents off · `_ - . / \ ( ) :
# *` and apostrophes to a space · spaces collapsed · a trailing ` 1` or ` primary`
dropped. Seen in a real product's help pages or sample files (2026-09-19): Gymdesk,
Zen Planner, Clubworx, Arketa, WellnessLiving, GymMaster, Magicline, Dynamics 365,
Google Contacts, Mailchimp, Square, Stripe. No Indian or Brazilian product publishes
its headers, so the list is a guess-assist over a mapping staff always see, never the
contract.

| Field | Words |
|---|---|
| first name | first name · firstname · member firstname · given name · fname · first · forename · vorname · prenom · nombre · nome · voornaam |
| last name | last name · lastname · family name · lname · surname · last · nachname · nom · apellido · apellidos · sobrenome · achternaam · cognome — and `name` where a first-name column exists (Magicline) |
| full name | full name · name · member name · client name · customer name · display name · nome completo · nombre completo · naam · nom complet |
| email | email · e mail · email address · e mail address · email addresses · email id · mail · primary email · e mail 1 value · correo · correo electronico · courriel · e mailadres · endereco de e mail |
| phone | mobile · mobile phone · mobile number · cell · cell phone · cellphone · whatsapp · phone · phone number · phone numbers · contact number · telephone · phone 1 value · home phone · home phone number · work phone · business phone · telefon · handy · mobil · telephone portable · portable · movil · telefono · telefone · celular · telefoon · mobiel · cellulare |
| member number | member id · member no · member number · membership number · membership id · client id · customer id · check in code · barcode · barcode id · key tag · keyfob · fob · card number · reference id · external id · id · mitgliedsnummer · matricula · numero de socio · lidnummer · tessera |
| status | status · member status · membership status · account status · client status · state · active · estado · situacao · statut · stato (the help pages read 2026-09-19 name none; a guess-assist like the rest) |

A header holding any of **emergency · guardian · parent · spouse · partner · next of
kin · referred · referrer · trainer · coach · sales · staff · employee · company ·
employer** is NEVER name, email or phone: an emergency contact's number is not the
member's. A header holding any of **payment · billing · invoice · marketing · email ·
sms · waiver · card · subscription to** is NEVER status ("Email status: subscribed" is
not a membership).

**Guess = header, confirmed by values.** Up to 200 non-empty cells a column: the share
shaped like an email; the share that parses as a possible phone for the gym's country.
A header guess stands at a share of 0.6 or more; with no usable header a column is
email or phone by values alone at 0.8 or more. Member number is never guessed from
values. **Several email columns:** the exact word first, then one not holding
secondary/alternate/other/work, then the most filled, then the leftmost. **Several
phone columns:** mobile/cell/whatsapp, then phone/telephone/contact, then home, then
work; then most filled; then leftmost. The losers are kept IN ORDER: a row whose first
email or phone is empty or unreadable falls back to the next column. **Remembered:**
if the header row's fingerprint equals the gym's last confirmed upload's, its mapping
is used again (`confidence: "remembered"`). Staff can always send their own
`mapping` — `{ sheet?, headerRow (or null), fullName?, firstName?, lastName?, email:
[], phone: [], memberNumber?, status? }` by column index — by uploading again; the server never
keeps unmapped columns, so re-mapping is a fresh upload from the file the browser
still holds.

**Cleaning a row**, in this order: each cell → placeholders → usable → identity key →
duplicates. Every cell first: NFKC, U+00A0 and zero-width characters out, control
characters out, trimmed.
- **Name:** full name, or first + last; spaces collapsed; at most 120 characters; may
  be empty (screens show the email instead).
- **Email:** `mailto:` off; the address out of `Name <a@b>`; split on `; , / |` and
  spaces and the first piece that passes wins; trailing `. , ; :` off; longer than 254
  → unreadable BEFORE any pattern runs; then `authEmailSchema` — the very rule sign-in
  uses, so list email and sign-in email are equal by construction. Exact match only;
  Gmail dots and `+tags` wait for the one shared rule Stage 3 item 2b builds.
- **Phone** (`libphonenumber-js/max` 1.13.13, measured 2026-09-19; `/min` checks
  length only): text only (a non-string THROWS `TypeError`, not `ParseError`) · every
  Unicode decimal digit folded to ASCII (the package folds full-width and
  Arabic-Indic; it does NOT fold Devanagari — `९८७६५४३२१०` → nothing) · `tel:`, a
  leading apostrophe and Unicode dashes handled · a trailing `.0` stripped (left in,
  `919876543210.0` becomes `+919198765432100`) · scientific notation is expanded only
  when every digit is present (`9.19876543210E+11` → `919876543210`), else the cell is
  `shortened_by_excel` and never repaired · split on `/ ; , |`, " or " and line breaks
  (two numbers in one cell otherwise GLUE: `555-1234 / 555-9876` →
  `+155512345559876`) · each piece `parsePhoneNumberFromString(piece,
  { defaultCountry: the gym's country, extract: false })` · the first piece that
  `isPossible()` wins and is stored as E.164, extension dropped · `!isValid()` is only
  counted (`phones_unusual`) — both sides use one package version, so a number range
  newer than its metadata still matches itself. No country on the gym → only a number
  written with `+` is read; the rest count as `phones_need_country`. Never compare
  `.country` (`07911 123456` in GB reads as Guernsey). Known and accepted: Argentina's
  and Mexico's two spellings of one mobile, and Brazil's old 8-digit mobiles, do not
  meet.
- **Member number:** text; `.0` off; scientific notation as for phone; at most 64;
  `0`, `-`, `n/a`, `na`, `none`, `null` are empty.
- **Status:** the gym's OWN word, never ours — spaces collapsed, at most 40 characters,
  grouped without regard to case, shown as first written; empty stays empty. A column
  of yes/no, true/false or 1/0 under a header such as "Active" reads "Active" and "Not
  active". A column with more than 20 different values is not a status column: it is
  never guessed, and a hand mapping of it is refused in those words. The app attaches
  no meaning to a status word — it filters and it chooses who is invited, nothing else
  (9.2 rule 10) — so no word list of ours can be wrong about a gym's "Current" or
  "Frozen".
- **Placeholders:** an email or phone that appears on more than 5 rows of one file is
  a front-desk placeholder and is dropped from every row carrying it (Segment's
  identifier limit), counted and shown.
- **Usable:** a row needs an email or a phone. Otherwise it is skipped as
  `no_contact` — a name alone can match nobody and invite nobody, so it is not kept.
- **Identity key:** `sha256` of `[email, phone, lower(member number), name folded]` —
  NOT the status, so "Active" becoming "Expired" changes a row in place.
  Equal keys in one file → the first is kept, the rest counted `duplicates`. Two
  people sharing an email (a family) differ by name and are both kept; the preview
  counts `shared_emails`. NO durable fact hangs on an entry's identity — the invite
  record is keyed by email (9.12) and being in the app is worked out — so a corrected
  spelling is honestly "one gone, one new" and costs nothing.

**Warnings** (file level, plain words in 9.9): `hidden_rows_or_columns` ·
`question_marks_in_names` (a `?` beside letters: the ANSI export above) ·
`garbled_names` (one of `‚ ƒ „ † ‡ ˆ ‰ ‹` touching a letter, or `Š Œ Ž Ÿ` between two
lower-case letters — `H‚lŠne` is a DOS file read as 1252, `Šimun` is a real name) ·
`shortened_by_excel` · `phones_need_country` · `phones_unusual` · `shared_emails` ·
`placeholders` · `other_sheets_ignored` · `encoding_guessed` · `no_header_row`.

**`tools/read-member-file.ts <path> --country IN [--show 5]`** prints what the server
understood (counts, mapping, warnings; row text only with `--show`). 3a-ii has no
screen; this is how a real export is tried before one exists.

**Out of 3a-ii:** `understandMemberFile(bytes, { country, mapping, remembered })` →
`{ ok: true, kind, facts, sheet: { index, name }, headerRow, headerFingerprint,
columns: [{ index, header, samples, guess, confidence }], mapping, needsMapping, rows,
counts: { dataRows, kept, noContact, duplicates, withEmail, withPhone,
withMemberNumber, withStatus }, statuses: [{ label, count }], skipped, warnings }` or
`{ ok: false, refusal }`. **The understanding runs IN THE WORKER**, straight after the
file is opened, so what crosses into the request's own thread is the rows a list keeps
and never the file's cells. Measured 2026-09-20 on Node 22.23.2 (production's), the
biggest list allowed (10,000 × 30, 3.15 MiB CSV): understanding it costs 559–634 ms —
which the API would otherwise answer nothing else during — so in the worker the whole
read is 1,326–1,472 ms with the request thread's longest stall 11–15 ms and its RSS
97 → 136 MB (3a-i alone: 19–24 ms). The route (3a-iii) calls this, never
`parseMemberFile`, which stays as 3a-i left it.

**Refusals this step raises** (from 3a-i's cut, which marks a sheet rather than
refusing it): `too_many_columns` (the sheet is wider than 100), `too_many_rows` (cut
short, or more than 10,000 people under the headings), `no_rows` (headings and nothing
else), and — new, 2026-09-20 — `mapped_column_not_status` with the column staff chose,
for a hand mapping of a column holding more than 20 different words.

**AMENDED 2026-09-20, found building 3a-ii** (each one a table test):
- The heading fingerprint is taken from the heading ROW itself, not from the columns as
  read, so a remembered mapping is tried BEFORE anything is guessed — including the
  sheet. A gym whose headings we cannot read at all is exactly the gym that mapped them
  by hand, and it must not do it again every month.
- With no country set on the gym, a phone column is found by SHAPE, not by parsing.
  Otherwise a gym whose numbers are all local loses the column altogether and is never
  told to set its country. What is READ is unchanged: only a number written with its
  own country code, the rest counted `phones_need_country`.
- A joining date is a possible phone number to the package — measured, `2024/01/05`
  reads as a valid German landline — so a cell shaped like a date or a time is never a
  phone value. Without this, a headerless file's date column becomes its phone column.
- `question_marks_in_names` counts a `?` anywhere in a name, not one beside a letter:
  Excel's ANSI export wrote `अमित` as `????`, with no letter left beside the marks.
- A cell written `Ann Lee <ann@gym.com>` counts as an email value, as the cleaner reads
  it; a note that happens to hold an address does not (it has spaces around it).
- At most 5 columns a field (`MEMBER_LIST_MOST_COLUMNS_PER_FIELD`). Every column after
  the fifth is another number to read on every one of 10,000 rows, and no gym's export
  has six email columns.
- The phone package is never asked about a cell that could not hold a number (7 to 24
  digits, at most 6 letters, no date or time): it costs about 0.04 ms a call, and a
  100-column file would otherwise spend most of a second on cells that are names.
- The understanding carries the file's own facts (`kind`, `facts.encoding`,
  `facts.delimiter`), so the preview can show how the file was read without the grid.
- A member number longer than 64 characters is dropped whole, never cut: half a member
  number is another member's number.

**AMENDED 2026-09-20 again, by PR #86's review round one** (it ran the reader over every
country's metadata and over files of its own):
- **There is ONE shape a phone number may be kept in** — `MEMBER_LIST_PHONE_E164`,
  E.164's own 7 to 15 digits — and the reader clamps to it. The package's "possible" is
  wider: measured, a German number with a long direct dial reads as 16 digits, one
  written for Gibraltar as 19, and one whose leading zero was stripped as 6. Such a cell
  is not stored; the row falls through to its next phone column and keeps its email.
  Before this, one cell of row 4,000 made the whole file fail its own contract in the
  request's thread — a 500 for 3a-iii and nine thousand good members lost.
- `too_many_rows` is drawn by two kinds of file — more than 10,000 people, and a sheet
  cut short by its blank rows (the grid counts blanks against its row cap, so a list of
  5,011 people with a blank row after each one trips it). Its sentence is now true of
  both: "This sheet is longer than we can read. A member list may hold 10,000 people:
  take out any blank rows between them, or split the file…".
- Every column carries `headerSays`, what its heading CLAIMED before its cells were
  looked at. A column with `headerSays` and no `guess` is one the server disbelieved —
  an "Email" column whose cells say "N/A", or a heading that names somebody who is not
  the member — which is the one thing staff can act on.
- A vertical tab or a form feed inside a cell is a line break, not a character to drop:
  two numbers written one above the other are two numbers, never one glued number.

**AMENDED 2026-09-20, third time: whose email gets invited** (Kd asked, after the round
closed, whether anything here is still wrong, "because this is the most critical feature
of the application"). Two real faults were found by running realistic headings through
the reader, and both would have sent an invitation to somebody who is not a member —
which, because the gym's invite is its yes (§9.2 rule 11), would have joined that person
to the gym:
- **`Nominee Email` outranked `Email`** and became the column every member was invited
  at, because the ranking read the WORD matched and not the heading. Now a heading that
  IS its word beats one that merely HOLDS it, whatever the other word is — which holds
  even for a qualifier no list has ever heard of (`Zzyzx Email` ranks after `Email`).
- **25 of 37 headings naming somebody who is not the member read as the member's own**:
  nominee, father, mother, husband, wife, son, daughter, brother, sister, relative,
  family member, friend, guarantor, sponsor, reference, witness, attendant, caretaker,
  carer, doctor, physician, physio, therapist, agent, broker, manager, contact person,
  corporate, kin. All are on the never-list now; 0 of 37 are read as the member's. A
  column refused this way is still shown with `headerSays`, so a gym that really does
  keep members under one of those words maps it by hand.

**AMENDED 2026-09-20, fourth time: a card number we must not keep.** Gym software
calls a member's door fob a "card number", which is why that heading reads as a
member number — but an export whose "Card Number" is a BANK card must not leave its
digits here. A value shaped like a payment card (13–19 digits) AND carrying a card's
check digit (Luhn) is dropped: the person keeps their name, email and phone, and the
list holds nothing worth stealing. Measured: our own 16-digit fixture member number
is not card-shaped and survives. Heading words added the same day from 37 real
headings — `tel`, `contact no`, `membership no`, `client number`, `customer number`;
`account number` and other bank-sounding words are deliberately NOT read.

**Several gyms at once (measured 2026-09-20, Node 22.23.2)**: the biggest file allowed
uploaded by 1, 2, 3 and 5 gyms at the same moment — two are read, the rest answer
`busy` ("Other files are being read right now. Try again in a minute."), nothing
crosses between gyms, the request thread stalls at most 54 ms and the process stays
at 123–134 MB. The cap is what keeps the server standing; more gyms means more
capacity, not a bigger cap on one box.

**Known limit, written down rather than patched**: where the ONLY address column in a
file belongs to somebody else under a word no list has ("Buddy Email"), it is read as
the member's. No list can be complete. What closes it is the preview: nobody is
emailed until staff press Invite (§9.2 rule 10), and the column's heading, its
`headerSays` and three of its own cells are on that screen. Item 5 (§9.14) is
accepted only if staff can see WHOSE address is about to be invited.
**ENGLISH ONLY (Kd, RULINGS 2026-09-20).** The heading words are English; the German,
French, Spanish, Portuguese, Dutch and Italian words 3a-ii shipped with are struck. A
file whose headings are in another language is not refused and nothing of it is guessed
wrong — its columns come back unmapped for staff to map. This is about the file's
HEADINGS, not its people: a member called José Álvarez or Zoë Müller is read, matched
and invited like anyone else, and every country's phone numbers are still read.

### 9.6 Data (3a-iii's one migration; forward-only)

```
gym_member_lists                         one row per gym that has ever confirmed a list
  gym_id uuid PK → gyms ON DELETE CASCADE
  version integer NOT NULL DEFAULT 0     bumped by every change to the list, under the gym's row lock
  last_confirmed_upload_id uuid NULL, last_confirmed_at timestamptz NULL, created_at

gym_member_list_entries                  exactly the newest confirmed list
  id uuid PK, gym_id uuid NOT NULL → gyms ON DELETE CASCADE
  full_name text NOT NULL DEFAULT ''     CHECK length ≤ 120
  email citext NULL                      CHECK length ≤ 254
  phone_e164 text NULL                   CHECK ~ '^\+[1-9][0-9]{6,14}$'
  member_number text NULL                CHECK length ≤ 64
  status text NULL                       CHECK length ≤ 40 — the gym's own word; INDEX (gym_id, lower(status))
  identity_key text NOT NULL             CHECK ~ '^[0-9a-f]{64}$'
  source text NOT NULL                   CHECK IN ('upload','typed','member')
  created_at
  CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)
  UNIQUE (gym_id, identity_key) · INDEX (gym_id, email) · INDEX (gym_id, phone_e164)

gym_member_list_uploads                  staged → confirmed | superseded | expired
  id uuid PK, gym_id → gyms ON DELETE CASCADE, uploaded_by_user_id → users
  status text CHECK IN ('staged','confirmed','superseded','expired')
  mode text CHECK IN ('whole_list','add')
  file_kind text CHECK IN ('csv','xlsx'), file_sha256 text, file_bytes integer
  header_fingerprint text NULL, mapping jsonb NOT NULL
  base_version integer NOT NULL          the list's version the preview was worked out against
  summary jsonb NOT NULL                 counts only — never a name, an address or a number
  rows jsonb NULL                        the cleaned rows; NULL the moment it is confirmed, superseded or expired
  created_at, expires_at NOT NULL (created_at + 60 min), confirmed_at NULL

gym_members  + stated_phone_e164 text NULL   (same CHECK; written by 3c)
             + last_listed_at timestamptz NULL
             + INDEX (gym_id, stated_phone_e164) WHERE removed_at IS NULL AND stated_phone_e164 IS NOT NULL
```

No entry column points at a user, so `privacy/tables.ts` gains only
`gym_member_list_uploads` (its uploader, on `gym_closures`' footing). The list is the
gym's record, held for the gym: it is not in a person's export, a purge does not touch
it, and an account deletion already closes the membership the match reads. When the
archive sweep closes a gym, its three list tables' rows go in the same transaction.
The hourly job `orgs.member_list_expiry` (injectable clock) expires staged uploads.

**Out of 3a-iii-a (built 2026-09-20).** Migration `0033`, forward-only, exactly the three tables and the two membership columns above. Four things the shipped shape settles:

- **`rows` holds the WHOLE understanding of the file, not only the cleaned rows** — wider than this section's column name suggests, on purpose. Everything a file's own cells can reach goes in one place and leaves in one statement: the rows, the columns with three of their cells each, the warnings (two of which quote a cell's words — a shared front-desk address, an ignored sheet's name) and the file's own facts. Split across two columns, the day somebody adds a field to one of them is the day a member's address outlives the file it came from, and nothing would say so. `summary` keeps counts, and the gym's own status words, which say nothing about any one person and are what make a confirmed upload's record readable.
- **A CHECK, not a promise: `status = 'staged' OR rows IS NULL`.** "This upload is finished with and is still holding a member's name, address and phone number" is a state no screen would ever show and nothing else in the system would notice, including a hand-run statement during an incident. `(status = 'confirmed') = (confirmed_at IS NOT NULL)` is there for the same reason.
- **`expires_at` has no DEFAULT.** The expiry job and its tests drive an injectable clock; `now() + interval` would be a second clock in the database that no test can move.
- **`gym_members.stated_phone_e164` carries the same CHECK as an entry's phone** — `MEMBER_LIST_PHONE_E164` in `@app/shared`, read back against the code's own pattern by `db.migration.test.ts`. Matching compares the two columns directly, so a number stored one way here and another way there would match nobody and nothing would say why.

### 9.7 The reconcile rule (3a-iii) — ONE pure function, one table test

`reconcile({ rows, entries, members })` — the SQL only fetches the three sets, so the
preview, the confirm, the reads and 3a-iv's removal cannot disagree.

- **Who counts as a member here:** live (`removed_at IS NULL`), not `complimentary`,
  not in `gym_staff` — the seat rule's own three conditions. The owner is member one
  and is on no export; without this every gym's owner reads "not on your list".
- **A member is on the list** when their VERIFIED email (`isEmailVerified`'s marker)
  equals an entry's email, else when their `stated_phone_e164` equals an entry's phone.
- **no longer listed** = not on the list and `last_listed_at` set (in a preview: or on
  the list being replaced). **never listed** = the rest. A gym that has never
  confirmed a list shows no marks at all.
- **The list:** `new` = keys in the file and not the table · `changed` = the same key
  with a different status · `unchanged` · `gone` = keys in the table and not the file.
  An upload in `add` mode has no `gone`: it adds and changes, takes nobody off and
  flags nobody. Of `new`: `alreadyInApp` · `canBeInvited` (has an email, not in the
  app) · `noEmail`. Each count is also given per status word.
- **Confirm**, in one transaction: lock the gym's row (the module's order: gym row,
  then child rows) → lock the upload row → `confirmed` already → the stored answer,
  `alreadyConfirmed: true` · `expired` / `superseded` → 409 · the list's `version` ≠
  `base_version` → 409 `list_changed` · work the rule out AGAIN on what is true now →
  the guard (9.8) → one `INSERT … SELECT FROM jsonb_to_recordset($1)`, one `UPDATE …
  SET status … FROM jsonb_to_recordset($2)` and one `DELETE … identity_key = ANY($3)`
  (parameters only; one round trip each, because the gym's row is held; NOTHING is
  emailed) → stamp `last_listed_at = now()` on every member who is on the list
  being replaced OR on the new one (so what the preview called "no longer listed"
  reads the same after the confirm) → bump the version (not when nothing changed) →
  the upload `confirmed`, `rows` NULL → audit `org.member_list_confirmed`, counts only.
- Joining also takes the gym's row lock (`claimSeat`), so a join and a confirm cannot
  interleave.

**Out of 3a-iii-a (built 2026-09-20).** `reconcile({ rows, entries, members, mode, hasList })` in `apps/api/src/modules/orgs/memberList/reconcile.ts`. Pure: no clock, no database, no randomness — `everListed` arrives as a boolean rather than a date, because the rule needs to know that a member was once listed and never when. Five things the shipped rule settles:

- **The list to measure against is DERIVED, so `add` mode takes nobody off without a branch saying so.** A whole-list upload's new list is the file; an add's is the file plus everybody already on the list. Every "would this member still be listed" question is asked of that, so `leaving` is empty in `add` mode as a consequence rather than as an exception a later edit could drop.
- **THE SAME RULE ANSWERS "WHAT DOES THE LIST SAY TODAY".** Called with no rows and in `add` mode, the list to measure against is the stored list itself: nothing is new, changed, unchanged or gone, and every member's mark is what the console should print beside them now. That is what 3a-iii-b's read-back calls, so the marks cannot come from a second query with a second opinion.
- **A status word is compared with its case and spaces folded**, so two exports of one gym writing "Active" and "ACTIVE" are `unchanged` and nobody reads five hundred false changes. The word STORED is still the gym's own. The word SHOWN in the per-status counts is the one the FILE wrote first, in the file's own row order — found by a deliberate break: taking it as the groups are counted (new before changed) read back a word the gym never wrote at the top of its own list.
- **`leaving` is "on the list now and not on the new one", never "not on the new one".** A member who dropped off months ago is already `no_longer_listed`; counting them as leaving again would put them in the wrong-file guard's numbers for every upload for ever.
- **A member is matched to an ENTRY, not merely to the list**, so a family sharing one address is answered correctly: the kid's entry can come off while the member on the same address stays `on_list`, because the file still holds that address.

**Out of 3a-iii-b (built 2026-09-21).** `POST /uploads/:uploadId/confirm` is the one transaction that writes a gym's list, and everything below it was settled by building it.

- **THE PREVIEW IS WHAT STAFF READ; IT IS NEVER WHAT IS APPLIED.** The rule runs AGAIN under the gym's row lock, over the three sets read inside that transaction, and the confirm writes THAT answer — which is also what the upload's `summary` is overwritten with, so pressing Confirm a second time reads back what the first press did rather than a stale story about the same file. The stored grouping from the staging is not used by the confirm at all: it is the answer for a list at `base_version`, and although the version says the list has not moved, the gym's own MEMBERS have no version — somebody joined, proved an address or left while the preview was on the screen.
- **EVERY STATEMENT INSIDE THE TRANSACTION USES `tx`, AND THAT IS NOT A STYLE POINT.** A query sent on the pool runs on another connection, outside the transaction and its lock (the pool was ONE connection until ROADMAP Stage 4 item 11, when such a query stopped the whole API). `measure` therefore takes an executor rather than `deps`, which is also what makes the rule's three sets the ones the lock is holding still.
- **A REFUSAL COMMITS NOTHING BECAUSE IT WRITES NOTHING.** `list_changed` and `large_change` return before the first write, and both carry NUMBERS rather than a sentence alone: a screen cannot ask staff to tick a large change without showing what would go, and "somebody changed your list" without the two version numbers is a dead end for whoever is standing at the desk. Neither says anything about a person — a version is the gym's own list's, and the guard is counts.
- **THE TICK BELONGS TO THE REQUEST AND IS NEVER STORED.** A gym that acknowledged a large change a moment ago has acknowledged nothing about this press, so pressing again without it is refused again — driven, because a flag written on the upload would have passed a test that only pressed twice with the tick.
- **WHAT EACH STATEMENT DID IS CHECKED AGAINST WHAT THE RULE SAID IT WOULD.** Under this lock they cannot differ, so a difference is a fault of ours and the confirm rolls back rather than reporting a number that is not what happened. It costs nothing: the three `RETURNING` clauses are already there.
- **`last_listed_at` IS STAMPED ON THE UNION OF THE OLD LIST AND THE NEW ONE, and each half earns its place.** Without the new list's people nobody is ever stamped; without the OLD list's, a member taken off today reads as "never listed" tomorrow and the gym is told it never had somebody it has just removed. The rule answers it (`onEitherList`) OUTSIDE its `hasList` gate, which is the case a gym's very first confirm is: no marks to print, and two hundred people to stamp.
- **THE VERSION MOVES ONLY WHEN SOMETHING CHANGED**, but `last_confirmed_at` and `last_confirmed_upload_id` move either way — the gym DID confirm this file, and which file the list came from is what next month's mapping is remembered from (§9.5). The same file twice is exactly the case where nothing changed, and bumping the version would throw away every other preview open in that gym for no reason.
- **Reachable today, and it is a race and not a hypothetical:** `list_changed` needs the version to move while an upload is still staged. An upload reads the list's version, spends a second in the worker reading the file, and a confirm of an EARLIER upload lands in between — the second upload is then staged against a version that is already gone. 3a-iv's typed-in person is the other door.

### 9.8 The guard against a wrong file

Staff export one location, a filtered view, or the wrong report, and the list
collapses. Identity products stop on exactly this (Okta's import safeguard 20 %;
Microsoft Entra's 500 deletions; Okta's entitlement safeguard, the one shipping both
shapes: 10 % and 100). A percentage alone is useless at 50 people and a count alone at
2,000, so: **a change is large when it is more than `max(10, 10 %)` of what it is
measured against.**

| Step | Measured | Against |
|---|---|---|
| confirm | entries that would go | the list's size |
| confirm | members who would become "no longer listed" | members now on the list |
| remove the unlisted (3a-iv) | members that would be removed | the gym's live members |

A large change answers 409 `large_change` with the numbers, writes nothing, and goes
through only with `acknowledgeLargeChange: true` on THAT request. New, changed and
unchanged rows never trip it, so an upload in `add` mode never does. The preview of a
whole-list upload that would take off more than half the list says so first and offers
"add these people instead" — the likeliest wrong file is a list of new joiners.

### 9.9 Routes, limits, refusals

All under `/v1/orgs/:gymId/member-list`. Order: authenticate → privilege → live plan
and not archived (`requireWritablePrivilege`, writes only) → rate limit → handler. A
stranger and another gym's staff get the module's 404; staff without the tick 403; a
gym with no plan 409 on writes while reads still answer. Every id is fetched with its
gym in the `WHERE`.

| Route | Tick | Slice |
|---|---|---|
| `POST /uploads` `{ contentBase64, mode: "whole_list" \| "add", mapping? }` → 201 the preview: file facts, columns (header, 3 samples, guess, confidence), mapping, counts (also per status word), skipped (first 200, with row numbers and reasons), warnings, `seat: { cap, liveMembers, listSize }`, the guard's numbers, `uploadId`, `expiresAt`, `sameAsLastUpload`. Supersedes the gym's earlier staged uploads. | `members.confirm` | 3a-iii |
| `GET /uploads/:uploadId` · `GET /uploads/:uploadId/rows?group=new\|unchanged\|gone\|members_leaving&cursor` — the names behind every number, before anyone confirms | `members.confirm` | 3a-iii |
| `POST /uploads/:uploadId/confirm` `{ acknowledgeLargeChange? }` | `members.confirm` | 3a-iii |
| `GET /` → `{ hasList, version, lastConfirmedAt, counts, statuses: [{ label, count, inApp, canBeInvited }] }` · `GET /entries?filter=all\|in_app\|not_in_app&status=…&status=…&query&cursor` (a status is matched without regard to case; `status=` empty means "no status") | `members.confirm` | 3a-iii |
| `POST /entries` `{ fullName?, email?, phone?, memberNumber?, status? }` (email or phone) → 201, or 200 `already_on_list` · `PATCH /entries/:entryId` (any of the five; the same cleaning; a change that lands on another entry's key → 409 `already_on_list`) · `DELETE /entries/:entryId` · `POST /entries/from-member/:userId` — put an app member of this gym on the list from their name, verified email and stated phone (the hand-kept gym's answer to "joined by code, not on your list") | `members.confirm` | 3a-iv |
| `POST /remove-unlisted` `{ group: "no_longer_listed" \| "never_listed", version, expectedCount, acknowledgeLargeChange? }` — the set is worked out again under the lock; a different version or count → 409 `list_changed` and nobody is removed; each removal is `removeMember`'s own statements and audit row, entitlements busted after commit | `members.remove` | 3a-iv |

No new tick: reading the list shows the email and phone of people who never joined the
app, so it needs `members.confirm` (owner and manager by default), not `members.read`.

| Constant | Value |
|---|---|
| file, decoded | 5 MiB |
| inflated parts, in total | 25 MiB |
| archive entries | 1,000 |
| data rows · columns · characters in a cell | 10,000 · 100 · 2,000 |
| header scan · value sample | 20 rows · 200 cells |
| parse wall clock · at once · worker heap | 15 s · 2 a process, 1 a gym (3a-iii) · 256 MB |
| a grid's cells · characters, all sheets | 1,002,000 · 5,242,880 |
| a tag in an Excel part | 64 KiB |
| a staged upload lives | 60 minutes |
| upload | 12 an hour a person, 40 an address (`ipMax` explicit: a front desk shares one) |
| confirm | 30 an hour a person, 120 an address |
| type one in, take one off | 120 an hour a person, 600 an address |
| remove the unlisted | 10 an hour a person, 40 an address |

The builder measures a 10,000-row, 30-column file (time, peak memory) and pastes it.
**Measured 2026-09-19 (3a-i)**, files saved by Excel 16 with invented people, through
`parseMemberFile`, the worker's modules already transpiled once, on Node 22.23.2
(production's), three runs after round one's fixes (the tag check reads every tag):
`.xlsx` 1.68 MiB (its XML parts 15.07 MiB inflated) — 1,403–1,589 ms, the whole
process's peak RSS 133 → 235 MB; CSV UTF-8 3.10 MiB — 608–908 ms, 134 → 171 MB. The
request thread's longest stall was 19–24 ms (one more Zod pass of the reply: 39–49 ms).
**Measured 2026-09-20 (3a-ii)**, the same size of file read AND understood in the
worker, three runs on Node 22.23.2 after round one's fixes: 1,326–1,472 ms all told,
the request thread's longest stall 11–15 ms, its RSS 97 → 136 MB and the process's peak
201–234 MB. Understanding the grid is 559–634 ms of that, which is why it runs there
(§9.5).

Refusals are the SERVER'S sentences and a screen prints them as sent; each says the fix:
`empty_file` · `too_big` ("…over 5 MB. Save just the member sheet as CSV and try
again.") · `old_excel_or_password` ("This is an older Office file, such as an .xls, or
a file with a password, which we can't open. In Excel choose File → Save As → Excel
Workbook (.xlsx), with no password, or save it as CSV.") · `pdf` · `other_zip` ·
`not_a_spreadsheet` · `unsafe_archive` ("This file is built in a way we can't open
safely. If it is an Excel file, open it in Excel, save a fresh copy as .xlsx, and
upload that.") · `web_page_or_xml` ·
`unreadable_excel` · `unreadable_text` · `unterminated_quote` · `too_many_rows` ·
`too_many_columns` · `no_rows` · `parse_timeout` · `too_complex` ("This file is too
large or complex to read. Save just the member sheet as CSV and upload that.") ·
`busy` · `mapped_column_not_status` (3a-ii: the column staff chose as the status holds more than 20 different words) · `list_changed` · `large_change` · `upload_expired` · `upload_superseded`.
`other_zip` names OpenDocument, Apple's Numbers, Pages or Keynote, or Excel Binary
where the archive says so, with that program's own way to save as `.xlsx` or CSV.
**Every sentence is true of every file that draws it** (review of PR #85): the server
never sees a file's name, so no sentence speaks of one, and one mark in the bytes can
belong to several programs (a compound file is also an old Word file; `Index/
Document.iwa` is also Pages and Keynote; `mimetype` + `content.xml` is any
OpenDocument file). A file with no email and no phone column is NOT refused: it
answers `needsMapping: true` with its columns and samples.

**Never logged, never in an error reply, never in Sentry:** a cell, a name, an
address, a number, the body. Logs carry ids, counts and codes.

**Out of 3a-iii-a (built 2026-09-20).** The three read/stage routes above are live; the confirm and the two list reads are 3a-iii-b's. Four things the shipped routes settle:

- **THE RATE LIMITER IS CALLED FROM INSIDE THE HANDLER, AFTER THE PRIVILEGE GATE**, which is CLAUDE.md §4's order and against this module's habit of hanging a limiter on the route (which puts it first). A stranger's 404 and a trainer's 403 must not spend the front desk's own allowance, and reading a file costs a worker, 5 MiB and up to fifteen seconds, so the cheap refusals belong in front of the limiter as well as in front of the work. The service takes the limiter as an argument and answers null when it has replied 429 itself.
- **`ipMax` is explicit on both limiters** (12 an hour a person and 40 an address for an upload; 600 and 2,000 for a read). A gym's front desk is one address with several staff signed in, and a per-address ceiling equal to the per-person one throttles the second person to touch the screen. A test drives it at ONE fixed address.
- **One file per gym at a time is a Redis counter**, the same primitive the rate limiters use, with a window of the parse timeout plus a second so a reader that dies without releasing its place cannot lock a gym out for longer than a file could have taken. Redis down fails OPEN, loudly, as the rate limiters do: the per-process ceiling of two still stands, and refusing every gym's upload because a cache blinked is the worse answer.
- **A preview past its own hour is answered as expired by the clock**, whether or not the hourly job has run, so nothing correct waits for a sweep. What a re-read serves is set out below: the file-versus-list half from the store while the list has not moved, every member fact worked out again.

**A PAGE OF NAMES DOES NOT COST THE WHOLE FILE, and the first version of this slice got that wrong.** It worked the whole comparison out again for every page: fetch every row, parse every row, fetch every person already on the list, run the rule, keep a hundred. The cost was the same whichever page it was, so §9.5's promise — 3a-ii moved the file READ into a worker precisely to keep the request thread's block to 14–15 ms — was broken by the paging route, the cheapest-looking one. Measured then on a 10,000-person gym: 121 ms blocked for one page, about twelve seconds in total to walk the list.

**What ships instead.** The FILE-versus-LIST grouping is worked out ONCE when the file is staged and stored beside the rows (`memberListGroupsSchema`); a page is a hundred rows cut out of the document by the database (`repo.stagedPage`). It is not a cache that can be wrong: the stored answer is the answer for the list at `base_version`, and a preview whose gym has moved its list since is worked out again from the rows — the expensive path, now the rare one.

**But NOTHING ABOUT ONE OF THE GYM'S OWN MEMBERS IS EVER STORED** (review of PR #87, High-1 and High-2), and this is the load-bearing half of the design. Whether somebody is already in the app, how many seats are used, which members would be marked as having dropped off, and who those members are — all of it moves when a member joins, proves an address, gives the gym a number or leaves, and NONE of that touches the gym's list, so the list's version cannot say when it is stale. Stored, staff read "Amara Okafor, not in the app" for the preview's whole hour after Amara signed up, and were offered an invite for somebody already here; and a leaving member's own name, PROVED address and phone number sat in a table the Day-14 purge does not touch. So every member fact is worked out again on every read, from two small statements (`repo.stagedContacts`, `repo.membersAgainstList`) through the same pure rule the stage used (`membersAgainstNewList`). Computing it every time cannot go stale by construction, which a longer freshness check could not promise.

**Measured 2026-09-21 as §4's "cost at full size" rule asks, through the real HTTP server, at the processor's full 2,592 MHz, two runs at each size** — because the API's Postgres pool is ONE connection (`app.ts`), so a request waiting on the database is also a request nothing else gets past, and the event loop alone would be the flattering number.

**The bystander is a STREAM, and the number that counts is its WORST wait.** A single `GET /health` beside each call answers what a bystander TYPICALLY waits, and the first version of this table reported that and called it the cost (review of PR #87, High-3: the medians were right and the conclusion drawn from them was not). So `GET /health` — one `SELECT 1` — now runs back to back for as long as the measured call is in flight, each from a fresh address so the global 300/min limiter answers none of them out of hand, and both its median and its longest wait are below. **§4 asks how long the server answers NOBODY, which is the longest.**

Each cell: **wall clock · longest event-loop block · a bystander's median wait · a bystander's WORST wait**.

| | 20 gyms of 200 (the launch shape) | 10,000, the biggest a list may hold |
|---|---|---|
| upload → preview | 970–1,075 ms · 14 ms · 2 ms · **57–135 ms** | 1,647–1,858 ms · 61–63 ms · 2 ms · **251–300 ms** |
| read the preview back | 32–49 ms · 0–4 ms · 4–5 ms · **9–12 ms** | 73–89 ms · 6–10 ms · 3–7 ms · **31–34 ms** |
| one page of 100 names | 35–37 ms · 1–4 ms · 4–5 ms · **9 ms** | 292–413 ms · 13 ms · 4–5 ms · **226–334 ms** |
| page 50 of the list | 27–28 ms · 0–1 ms · 3 ms · **8–9 ms** | 301–342 ms · 12–14 ms · 4 ms · **239–276 ms** |
| walking every name | 58–69 ms, 2 pages, worst block 0–3 ms | 30.6 s, 100 pages, worst block 16–20 ms |

**At the launch shape — which is what launch is — every read is comfortable**: nothing holds the request thread for more than 4 ms, and the worst a bystander waits beside a page is 9 ms.

**At ten thousand a page still costs the server about a third of a second of answering nobody**, and that is the honest headline. It is not a regression and it is not the paging fix: the first version cost the same (the review measured 309 ms beside a page of it), because what a page really waits on is the pool of ONE, behind statements that read a ten-thousand-person document. Moving the grouping into the database took the work off Node's thread — the event-loop block is 13 ms where it was 121 — and a bystander is now served in 4–5 ms for MOST of that window rather than waiting the whole of it. What it did not do, and could not, is make one connection into two. **That is ROADMAP Stage 4 item 11 and it is the next thing to fix for this screen, not this card.**

**3a-v-a's own cost, measured 2026-09-22** at the processor's full 2,592 MHz on mains
(checked: a battery halves it), three runs at each size, best of each, on the shape
§11.8 names — 10,000 people carrying 30 of the gym's OWN columns beside the ten
standard ones. **Reading the wider row happens in the WORKER thread**, so the reading
itself is taken from nobody; what the request's own thread pays is receiving that
answer and checking it against its contract before it is staged. Once per FILE, never
per page.

| 10,000 × 30 of the gym's own columns | keeping only the five old things | as shipped |
|---|---|---|
| understanding it, in the worker | — | 707–770 ms (the parse timeout is 15,000 ms) |
| what crosses to the request's thread | 3.2 MB | 9.2 MB |
| **the request's thread answers nobody for** | **46–47 ms** | **86–95 ms** (61–68 ms checking the contract, 25–27 ms writing it out) |

At the launch shape — 20 gyms of 200 (RULINGS 2026-09-20) — the same file costs the
request's thread **4 ms** (81 ms in the worker, 0.2 MB across), and at a band-5 gym of
2,100 it costs **29 ms** (212 ms in the worker, 1.9 MB). So Part 2 of the re-plan costs
**+3 ms at launch, +16 ms at 2,100 and +40 ms at the biggest list allowed**. The 95 ms
sits beside the 61–63 ms the preview's own rule already blocks for on that same file and
is accepted for the same reason (twelve uploads an hour a person); the pool of ONE is
still what to fix for this screen (Stage 4 item 11), not this.

*(Re-measured after round one’s fixes, three runs at each size. Round one’s High 5 made
a date column’s order read every row of it rather than its first 200 cells, which costs
the WORKER about 11 ms on the biggest file and the request’s thread nothing. The first
table here reported a single run’s 118 ms; three runs put it at 86–95, and the honest
number is the range.)* **What is worth watching
is the 9.2 MB**, which is a staged upload's row in the database growing threefold —
3a-v-b measures it again once that row is written per entry rather than as one document.

**ONE STATEMENT WAS COSTING MEMBERS × ENTRIES, and it is the one that answers everything about the gym's own people** (review of PR #87, High-B). `repo.membersAgainstList` asked a single lateral with `email = … OR phone_e164 = …`, and cast `u.email` to `text` on the way past. An `OR` across two columns rules out both of `0033`'s indexes, and the cast rules out the one on a `citext` column by itself — so it read the gym's whole list once per member. It runs on the preview read and on every page of names, and it grows as members × entries, which is the one shape in this card that gets worse as the app succeeds. Measured at the launch shape crossed with the biggest list — 200 members against 10,000 entries, `EXPLAIN (ANALYZE, BUFFERS)`:

| | the first shape | as shipped |
|---|---|---|
| execution time | 207 ms | **4.5 ms** |
| shared buffers | 51,212 | **2,813** |
| the list's rows | sequential scan, 10,000 removed by filter, once per member | both indexes, one row each |

It is now a `UNION ALL` of the two matches, each its own indexed lookup, ordered and cut to one afterwards — the same answer, and the same tie-break, as one lateral gave. **The cast was also WRONG, not merely slow**: text to text is case-sensitive, so the database answered a different question from `reconcile`'s own `foldEmail`, which folds case. One member could be on the list to the rule and off it to the database. Comparing citext to citext is both the fast answer and the right one, and a test drives that case rather than trusting that sign-in lower-cases everything it stores today.

**AND THE TWO CHANNELS ARE ORDERED, not merely joined.** §9.7 matches a member on their verified address first and falls to the phone only when there is none, which is what `reconcile`'s `entryFor` does in this process. The statement took whichever matched entry was OLDEST across both channels — the single `OR` lateral did too, so this is older than the paging and older than the split — and a member whose proved address matches a NEWER entry while their stated phone matches an OLDER one was shown with the wrong one's words: "was Frozen, OLD-1" about somebody the gym's list calls "Active, NEW-2". Only the status word and the member number beside one person, never who is on the list or any count, which is why it is a Low — but it is a sentence about a named person that is false. `ORDER BY by_email DESC` comes before `created_at` now, and the rule's own tie-break has a case in the table test beside the route's.

Two limits found while measuring, both recorded rather than fixed here. **A preview still blocks this thread for 61–63 ms at ten thousand people**, which is the rule running over every row on the request thread; it cannot move to the worker, which has no database, and at twelve uploads an hour a person it is accepted. **And `postgres.js` refuses more than 65,534 parameters in one statement**, so 3a-iii-b's confirm writing a row per person would fail at about 8,000 people — measured, and the reason §9.7's `INSERT … SELECT FROM jsonb_to_recordset($1)` is the only shape that reaches the biggest list allowed, not a style choice.

**Never logged, never in an error reply, never in Sentry** is now driven rather than promised (9.10): `memberList.leak.test.ts` builds the app at `trace` with request logging on and captures every byte pino writes through a good upload, a refusal, an unmappable file, a page of names and a fault carrying the file as its body; `sentry.test.ts` sends a member file's bytes through the forced fault beside the photo. One hazard is recorded for 3a-iii-b: **Postgres puts the whole failing row in a CHECK violation's `detail`** — measured printing a person's name, address and phone number — and nothing strips it before an error is logged or captured. No statement in THIS slice can draw one (every CHECK on `gym_member_list_uploads` is on a value the server computes, and a file holding a NUL byte is refused by 9.4 before the database sees it), but the confirm's INSERT of entries is CHECKed against real member data and can.

**`tools/preview-member-list.ts <file> --gym=<slug> --database-url=… [--mode=add] [--show=N]`** prints the whole preview through the service the route calls. It is how a real export is tried before item 5's screen exists, and it is what the reviewer runs. It names its own database and never reads `apps/api/.env`, for `import-usda.ts`'s recorded reason. Without `--show` no cell of the file reaches the screen.

**Out of 3a-iii-b (built 2026-09-21).** The confirm and the two list reads are live, so §9.9's table is now built except for 3a-iv's row. Seven things the shipped reads settle:

- **"ALREADY IN THE APP" IS ONE ANSWER, ASKED ONCE, AND HANDED TO BOTH READS AS A SET OF ENTRY IDS.** The question is "does one of this gym's members reach this entry", and it already exists in exactly one place — `membersAgainstList`, which the preview reads too, matching on the proved address first and the stated phone second. Asked again per entry it would be ten thousand lookups to answer two hundred questions (the shape review of PR #87 found costing 207 ms on the one connection the whole API shares) AND a second opinion that could disagree with the preview about one person. The members are bounded by what a gym can hold; the entries are not.
- **A MEMBER MATCHES AT MOST ONE ENTRY AND TWO MEMBERS CAN MATCH THE SAME ONE** — a household on one address — so the ids go through a Set before anything counts them. Counting the members instead would tell a gym of two that two people on a list holding one of them are in the app.
- **AND "WHICH ENTRY CAME FIRST" NEEDED A COLUMN OF ITS OWN, WHICH `0033` DID NOT GIVE IT (migration `0034`).** Three answers hang on it: the spelling shown on a status chip and the order the chips come in, which entry a member is matched to when a household shares one address (§9.7), and the order the pure rule is handed the list in. All three ordered by `created_at` with the entry's id as the tie-break — and `created_at` defaults to `now()`, which is the TRANSACTION's clock, so every row one confirm writes carries the same instant to the microsecond and the tie fell to `gen_random_uuid()`. **Measured 2026-09-21 on a copy of the table: of 40 confirms whose file wrote "Active" before "ACTIVE", 16 read the gym's own chip back as "ACTIVE"** — its own word, misspelt at the top of its own list, and able to differ between two reads a second apart, with the household's "in the app" mark landing on a random one of the two. `listed_seq` is a SEQUENCE and not the file's row number, because a second confirm and 3a-iv's typed-in person must APPEND rather than restart at one; the confirm's INSERT orders by the file's own row order so the numbers follow the list. It was found by this card's own test failing once and passing the next run, which is the only way a coin toss shows up — and the rule's table test could never have found it, because a pure function over an ORDERED array is exactly what the database was failing to be.
- **THE STATUS WORDS ARE FOLDED IN SQL THE WAY THE RULE FOLDS THEM IN THIS PROCESS.** `lower(coalesce(status, ''))` is `foldStatus`: a stored word is already trimmed with its spaces collapsed (`cleanStatus`), so lower-casing is the whole of the difference, and a NULL status and an empty one are one group here as they are one word there. The `(gym_id, lower(status))` index does not serve the coalesce and is not asked to — both reads walk the gym's own entries once whatever they do, because neither the email nor the id is in that index.
- **A PAGE IS CUT BY THE PERSON IT LEFT OFF AT, NEVER BY AN OFFSET.** Staff page through a list a colleague is editing; an offset skips people and shows others twice. The cursor is the last row's name and id — `(full_name, id) > (…)` against `ORDER BY full_name, id`, the id in it so two people called the same thing are two pages apart rather than one blocking the other for ever. It is opaque, and it is PARSED on the way back in: one that does not decode is a 400 and never "start again from the top", which would silently restart a walk through ten thousand names. A tampered one can only move the page within that gym's list, because the gym is in the `WHERE` either way. The encoding lives in `apps/api`, not in `@app/shared`: that package is read by the web app in a browser and touches no Node global, and a screen never builds a cursor.
- **THE TOTAL IS COUNTED OVER THE SAME FILTERED SET THE PAGE IS CUT FROM, IN THE SAME STATEMENT**, so "312 Active" and the names under it can never be answers to two questions asked a moment apart. The one-row `totals` on the outside is what makes an EMPTY page still carry its total: `SELECT (SELECT count(*) …) FROM filtered` answers nothing at all when the page is empty — no rows in, no rows out — so a search matching nobody would have come back with no total rather than zero.
- **A SEARCH'S OWN CHARACTERS ARE NOT WILDCARDS.** `%`, `_` and `\` are escaped before the LIKE, so a member number of `10%` finds that member and not every member.

**Cost at full size for the WRITE and the two list reads (§4), measured 2026-09-21** through the real HTTP server with a bystander stream beside every call, on AC at the processor's full 2,592 MHz, two runs at each size. Same instrument and same cells as the table above: **wall clock · longest event-loop block · a bystander's median wait · a bystander's WORST wait**. `apps/api/.cost/cost.ts`, which is scratch and not committed.

| | 20 gyms of 200 (the launch shape) | 10,000 entries · 200 members | 10,000 entries · 2,000 members (**the cap**) |
|---|---|---|---|
| confirm — the first, which writes the whole list | 289–350 ms · 18–25 ms · 2 ms · **183–184 ms** | 1,228–2,075 ms · 41–59 ms · 1 ms · **980–1,635 ms** | 1,546–1,610 ms · 42 ms · 1–2 ms · **1,164–1,216 ms** |
| confirm — next month's file, every status moved | 129–542 ms · 16–23 ms · 2 ms · **82–298 ms** | 1,948 ms · 47 ms · 1 ms · **1,496 ms** | 1,332–1,646 ms · 48–49 ms · 1–2 ms · **1,011–1,357 ms** |
| `GET /` — the list and its status chips | 23–53 ms · 5–15 ms · 1 ms · **11–40 ms** | 40–63 ms · 12–15 ms · 1–2 ms · **18–27 ms** | 104–107 ms · 16 ms · 1–2 ms · **72 ms** |
| `GET /entries` — a page of 100 | 25–54 ms · 7–16 ms · 1 ms · **8–36 ms** | 29–30 ms · 9 ms · 1 ms · **11–12 ms** | 98–225 ms · 16 ms · 1–2 ms · **69–147 ms** |
| `GET /entries` filtered, or searched | 21–52 ms · 6–16 ms · 1 ms · **9–37 ms** | 28–45 ms · 9–14 ms · 1 ms · **11–26 ms** | 89–108 ms · 16–21 ms · 1–2 ms · **66–76 ms** |
| walking every name, a page at a time | 48–104 ms, 2 pages · **10–39 ms** | 3,187–3,198 ms, 100 pages · **22–25 ms** | 9,434–9,809 ms, 100 pages · **122 ms** |

**THE THIRD COLUMN EXISTS BECAUSE THE SECOND ONE IS NOT THE BIGGEST SHAPE THE APP ALLOWS** (review of PR #88, High-2). A list may hold 10,000 people and a gym may hold 2,100 members (band 5, `seed.ts`), and the statement behind every fact about a gym's own people grows as **members × entries** — this section says so itself, a few paragraphs down. Measuring ten thousand entries against two hundred members measured one axis and called it full size. It is not: at the crossing every read is about three times the cost, and walking the whole list goes from 3.2 s to 9.4–9.8 s.

**The reads are still comfortable at the launch shape and they are NOT free at the cap.** A bystander waits 11–12 ms beside a page at ten thousand entries and 200 members, and **69–147 ms** at the same list with 2,000 — a page of the gym's list is the console's ordinary screen, not a monthly job. Walking the whole list at the cap holds the server for the better part of ten seconds in total. Nothing here is a regression and nothing is a wrong answer; it is the **members × entries** shape running on the ONE connection the whole API shares. **What bounds it is the `inApp` set**, which is the half that grows, and the pool — ROADMAP Stage 4 item 11. Both belong to item 5's screen and to that pool, not to this card, and they are written down here so the next chat meets the number rather than discovering it.

**THE CONFIRM IS THE EXPENSIVE ONE AT EVERY SIZE, AND AT TEN THOUSAND IT COSTS THE SERVER ABOUT A SECOND OF ANSWERING NOBODY.** It is one transaction that writes the lot — the rule again under the lock, one INSERT, one UPDATE, one DELETE, the stamp, the audit row — so while it runs no other gym and no member gets past. At the launch shape it is 183–184 ms, which is comfortable. At ten thousand it is not, and it is bounded by how rarely it happens: a gym confirms a list about once a month and presses the button itself, so nobody is waiting on a schedule. Nothing in this card can make one connection into two.

**A `large_change` or a `list_changed` refusal costs almost none of it**, because both answer before the first write: the rule runs, the numbers come back, and the transaction ends having written nothing.


**A REQUEST'S QUERY STRING IS NOT LOGGED EITHER, since 3a-v-b.** pino's stock `req` serializer writes a url as it arrived — the path AND the query string — on every request Fastify logs, so `GET …/entries?query=ada@members.example` put a member's address in the log and `?status=` has been on that route since 3a-iii-b. Nothing drove it, because the log capture only ever drove the upload routes and their values travel in a POST body; 3a-v-b's three new filters widened the same surface and its own capture found it. `logSafety.ts` now replaces the `req` serializer too: the PATH is kept and the query string is not, globally rather than route by route — a list somebody has to remember to add to is how the next screen with a search box leaks with nothing saying so.

**Never logged, never in an error reply, never in Sentry — and the hazard 3a-iii-a recorded is now closed** (§9.10). When Postgres refuses a row it puts the WHOLE FAILING ROW into the error's `detail` — measured again here, printing a member's name, address, phone number and member number — and `pino`'s standard error serializer copies every own property of an error onto the line it writes. The confirm's INSERT of entries is the first statement in this feature CHECKed against a gym's real people, so it is the first that can draw one. `apps/api/src/logSafety.ts` replaces the serializer with an ALLOWLIST (type, message, stack, code, status, and the four structural facts that say which rule refused) rather than a list of fields to strip: stripping `detail` would close the measured case and leave `where`, `internal_query` and whatever the next driver adds. The same helper takes those fields off an error before Sentry captures it. Driven by `logSafety.test.ts`, whose FIRST assertion is the control — that the raw error really does carry the person — because every assertion after it is worthless against a database that has stopped saying anything.

**3a-v-b's own cost — THE WIDER ROW WRITTEN AND READ — measured 2026-09-22** on mains at the processor's full 2,592 MHz (checked with `PowerOnline`: a battery halves it, and a first set of these numbers taken on one was thrown away), three runs at each size, through the REAL HTTP server with the same bystander stream as the table above. The file is the shape §11.8 names: **10,000 people × 30 of the gym's OWN columns beside the ten standard ones**. Each cell: **wall clock · longest event-loop block · a bystander's median wait · a bystander's WORST wait**.

| | 20 gyms of 200 (the launch shape) | 10,000 entries · 200 members | 10,000 entries · 2,000 members (**the cap**) |
|---|---|---|---|
| upload → preview | 1,062–1,197 ms · 16 ms · 2 ms · **70–234 ms** | 2,574–2,752 ms · 122–132 ms · 2 ms · **466–703 ms** | 2,708–4,166 ms · 126–223 ms · 2 ms · **592–1,332 ms** |
| confirm — the first, which writes the whole list | 178–281 ms · 16–18 ms · 2 ms · **128–231 ms** | 2,707–3,468 ms · 175–227 ms · 1–2 ms · **2,270–3,040 ms** | 3,395–4,538 ms · 153–218 ms · 1–2 ms · **3,027–3,982 ms** |
| confirm — next month's file, every field moved | 164–184 ms · 15–16 ms · 1–2 ms · **117–138 ms** | 2,747–4,126 ms · 197–281 ms · 1 ms · **2,355–3,715 ms** | 3,731–5,335 ms · 285–323 ms · 1–2 ms · **3,292–4,759 ms** |
| `GET /` — the list and its THREE kinds of chip | 28–41 ms · 4–10 ms · 1–2 ms · **14–20 ms** | 80–90 ms · 16 ms · 1–2 ms · **53–63 ms** | 148–164 ms · 16–22 ms · 1–2 ms · **76–84 ms** |
| `GET /entries` — a page of 100 | 24–30 ms · 7–8 ms · 1–2 ms · **9–11 ms** | 37–40 ms · 12–15 ms · 1–2 ms · **19–24 ms** | 105–122 ms · 16–20 ms · 1–2 ms · **66–87 ms** |
| `GET /entries` filtered by the gym's own words | 19–27 ms · 5–9 ms · 1–2 ms · **8–12 ms** | 24–41 ms · 8–15 ms · 1–2 ms · **9–16 ms** | 93–186 ms · 15–21 ms · 1–2 ms · **64–130 ms** |
| `GET /entries?records=former` | 19–23 ms · 5–7 ms · 1 ms · **8–9 ms** | 24–48 ms · 6–12 ms · 1–2 ms · **9–21 ms** | 88–135 ms · 16–20 ms · 1–4 ms · **63–97 ms** |
| walking every name, a page at a time | 60–77 ms, 2 pages · **11–23 ms** | 3,898–4,276 ms, 100 pages · **31–78 ms** | 10,883–15,409 ms, 100 pages · **125–221 ms** |

What the rows cost in the database, at 10,000 × 30: a staged upload's cells **2.00 MB**, and the kept entries **7.86 MB** of the gym's own columns inside **10.60 MB** of rows.

**THE READS DID NOT GET WORSE AND THE CONFIRM ROUGHLY DOUBLED, and that is the honest headline.** Against 3a-iii-b's five-field list measured on the same instrument: a page at the cap was 69–147 ms and is 66–87 ms; `GET /` was 72 ms and is 76–84 ms; the three new filters cost what the status filter already cost, because all of them are one pass over the gym's own entries and always were. The CONFIRM is where the wider row is paid for — **980–1,635 ms of answering nobody at ten thousand became 2,270–3,040 ms, and 1,164–1,216 ms at the cap became 3,027–3,982 ms** — because it now writes ten columns and a document per person where it wrote one word, and because `markEntriesFormer` updates rows a DELETE used to remove.

**At the launch shape it is unchanged**: 128–231 ms where the five-field list was 183–184 ms, and nothing holds the request thread for more than 18 ms.

**At ten thousand it is three to five seconds of the server answering nobody, and what bounds it is how rarely it happens**: a gym confirms a list about once a month and presses the button itself, so nobody is waiting on a schedule. It is one transaction that writes the lot, on the ONE connection the whole API shares — ROADMAP Stage 4 item 11 — and nothing in this card can make one connection into two. **A `large_change`, a `list_changed` or a `hand_edits` refusal costs almost none of it**, because all three answer before the first write — which is a promise round one found broken and fixed. The gym's catalogue was grown and INSERTed before the two tick gates, and a gate `return`s out of `sql.begin`, which COMMITS: a confirm that answered "nothing was changed" had already written the file's new headings into a bounded per-gym resource nothing prunes, so staff could fill a gym's forty slots with headings from files it never applied by uploading wide files the guard refuses — the guard's ORDINARY case. Reading and growing the catalogue is pure and happens before the rule; the INSERT is now past both gates, still under the gym's row lock.

**One number is worth watching and it is not a millisecond: a file of 10,000 people with 30 of the gym's own columns is about 4 MB, and the ceiling is 5 MiB** (`MEMBER_FILE_MAX_BYTES`). A gym at the biggest list this app allows, keeping the most columns it allows, is already close to the biggest file it allows — measured while building this card, when the first version of the harness wrote longer cells and the route refused the body. Nothing to fix here (the refusal is correct and says what to do), but it is the shape 11.7's "moving from other software" will meet first.

### 9.10 Tests, and what the reviewer RUNS

*Fixtures* in `apps/api/test/fixtures/member-list/`, every person invented: real Excel
files made here by COM automation (Excel 16 is installed: `.xlsx`, CSV UTF-8, CSV
comma, Unicode Text, CSV Macintosh, CSV MS-DOS — accented, Polish and Devanagari names,
phones as text and as numbers, leading zeros, a 16-digit id) · a Google Sheets `.xlsx`
and `.csv` (Kd imported the Excel book into Google Sheets and downloaded both,
2026-09-19; Google's `.xlsx` writes every part with a data descriptor, so it is also
the real streaming-writer file `openpyxl` was to give — not installed here — beside
one built in the test) · hand-written
text: `;` and TAB and `|`, `sep=`, quoted line breaks, a title block above the header,
a totals row, a blank row mid-file, no header row, one column of emails. *Bombs are
built in the test, never committed:* a lying size, a 1,000:1 deflate, overlapping
entries, ZIP64, an encrypted entry, 1,001 entries, a `<!DOCTYPE`, junk before the
archive, a name with `..`.

*Table tests written BEFORE review* (CLAUDE.md §4): the phone table (the 52 measured
vectors of 2026-09-19, plus `447911123456` in GB and every spreadsheet-damage row) ·
header words and the two never-lists · several email and phone columns · the header
row · the status column (the gym's own words kept, case grouped, yes/no under
"Active", 21 different values refused, "Payment status" and "Email status" never
taken) · the decoding ladder · the delimiter rule · the CSV state machine ·
placeholders · identity keys (a status change is NOT a new person) · `reconcile` over
every class: email verified and not, case, phone only, staff, owner, complimentary,
removed, two gyms, a shared family email, listed → dropped → back, never listed, a gym
with no list, a status that changed, `add` mode (nobody goes, nobody is flagged) · the
guard at its edges (10, 11, 10 %, one over; never in `add` mode).

*Wiring, each with the named break that must turn it red:* the real worker is spawned
once per kind · two confirms at once (one applies, both 200, rows written once) · a
confirm after a typed person (409) · a superseded and an expired upload · the same
file twice (no row's `xmin` moves, the version does not) · a join racing a confirm ·
a confirm emails nobody (the capturing sender stays empty) · a status change updates
the row in place · "put on the list" with another gym's member (404) ·
every route: the happy path, a validation failure, a stranger, another gym's staff
with this gym's ids, a trainer, a gym with no plan · the rate limit at ONE fixed
address with several staff · the real Sentry SDK with a recording transport and a
forced fault on the upload route: no body, no cell · a log capture holding a sentinel
address from the fixture: never present · the archive sweep and the expiry job with an
injected clock · `db.migration.test.ts` reads each new CHECK back against the shared
constants.

*The reviewer runs:* the bombs and the real exports through the live route on local
Postgres and the real Redis, several gyms and staff; the mutation harness on the
reconcile rule and on remove-unlisted (other people's data).

### 9.11 Known limits, written down so nobody finds them by surprise

Legacy `.xls` and password-protected workbooks are refused with the fix in the words
(the package reads `.xlsx` only) · so are OpenDocument, Apple Numbers, Excel Binary and
a web page or Excel 2003 XML named `.xls`; CSV (any of the four delimiters, or
tab-separated text) and `.xlsx` are the formats, as Kd confirmed on 2026-09-19 · a
workbook whose XML passes 25 MiB is refused `too_complex` (Excel's own 10,000 × 30 is
15 MiB) · a CSV saved as "CSV (MS-DOS)" is warned about, not
decoded · hidden rows ARE read, with a warning · a 12-digit phone saved to CSV from a
General cell is unrecoverable and is said so · Gmail dots and `+tags`, Argentina,
Mexico and Brazil's old mobiles do not match · a number range newer than the phone
package's metadata counts as "unusual" and still matches itself · a file with no
status column has no status filter, and a status is never worked out from an expiry
date (day-first and month-first dates cannot be told apart safely) — the gym filters in
its own software before exporting.

**Not part of the member list, and built later:** fees, plans, renewal and expiry
dates, payments, reminders to pay. Kd ruled on 2026-09-19 that the app WILL be a gym
management app and that the management features are built later (ROADMAP Stage 2 item
15); the member list is its first piece — who the members are — and holds none of the
rest. Until item 15 is built those columns of a gym's file are not kept, so a gym that
moves to the app keeps its own export to load them from then. **AMENDED 2026-09-21
(RULINGS; §11):** the file's membership type, its dates, its payment-status word and
every other column ARE kept now, minus §11.2's never-keep list. What is still later:
taking payments, plans as things the gym sells in the app, reminders to pay (Parts 4,
5 and 7 of the re-plan). A status is still never worked out from a date.

### 9.12 The invites (3b) — the frame; its own plan settles the rest with Kd

**Who is emailed, and when** (RULINGS 2026-09-19: *"they send a invite click invite
button and a message is send to the members via email with join link"*). Nothing is
sent by a confirm. Staff press **Invite** — for everyone, or for the status words they
ticked ("Active", "Pending") — and the button says the number before it sends:
`POST /v1/orgs/:gymId/member-list/invites` `{ statuses?: string[], version,
expectedCount }` (`members.confirm`, a gym on a plan; a different version or count →
409 and nothing is queued; since 23a-i also `expectedDigest`, the preview's value for
exactly the people it would email, §13.2). It queues every entry in that group that has an email, is
not in the app, has no invite record for this gym and no suppression, and answers how
many were queued and how many were skipped for each reason. Adding one person by hand
offers "Add and invite" (the same call for that one entry). **One email per person per
gym, ever; no reminders and no bulk "send again"** — in *Perkins v. LinkedIn* (N.D.
Cal. 2014, about $13M) the invitation was consented to and the two reminders were not.
~~Whether staff may re-send to ONE person who asks is 3b's plan to put to Kd.~~
**Answered 2026-09-21 (RULINGS): yes.** With codes abandoned the invitation is the only
way in, so a lost email must be replaceable: staff may send ONE person's invitation
again when that person asks (the person is at the desk, or wrote to the gym) —
`POST …/member-list/entries/:entryId/invite/resend`, `members.confirm`, at most 3 for
one entry in 30 days and 20 a day a gym, never to a suppressed address, never in bulk
and never on a timer. It is a new message to somebody who asked for it, not a reminder.

**Records.** `gym_invites`, keyed `(gym_id, email_hmac)` — HMAC-SHA256 of the
lower-cased address under a server secret. It outlives the list entry, so a broken
export followed by a good one cannot email anyone twice; Resend's own
`Idempotency-Key` lasts 24 hours and is only the retry guard (the invite's id).
`email_suppressions (email_hmac, gym_id NULL = every gym, reason)`: an unsubscribe or
a complaint is for THAT gym, a hard bounce for every gym (Amazon SES's documented
multi-tenant pattern; Resend's own list is account-wide and cannot say "this gym
only"). Suppress rather than delete, and keep no more than the hash (ICO).

**Sending.** A queue job in the worker, never inside the request. Before each send:
the address rule, a cached MX lookup for the domain, RFC 2142 role addresses
(`info@`, `admin@`, `sales@`, `support@` …) skipped, suppressions, "already in the
app". A gym's first 50 go and the rest wait for their results; a daily cap per gym,
tighter for a gym on trial (whose member cap is 300 anyway); a gym stops at 2 % hard
bounces once 50 have gone, or on any complaint in its first 100; one cap for the whole
platform (`INVITE_EMAILS_PER_DAY`, beside `CODE_EMAILS_PER_DAY`) and a kill switch; a
gym the breaker stopped goes on Kd's "have a look" list (Stage 3 item 2e).

**Abuse, named.** Anyone can make a gym and upload strangers' addresses; without care
our domain is a spam and phishing relay. So the message is FIXED; the only words a gym
writes into it are its name and city, stripped of links, `@` and control characters
and cut at 60; every link goes to our own domain; trial gyms are capped as above.

**The message.** Subject "You're a member of {gym} — get the app" (RULINGS). It says
who sent it and why. The join link is `{WEB_ORIGIN}/join/{slug}` and is NOT a
credential: joining needs a sign-in with that same address (a code or Google proves
it), so a forwarded email admits nobody. Footer: "Sent by {app} on behalf of {gym}",
the GYM's postal address, the unsubscribe link. Both `List-Unsubscribe` headers (RFC
8058); the POST takes no cookie, no login and no redirect, accepts
`multipart/form-data` and `application/x-www-form-urlencoded`, and answers a blank
200; GET shows a page; the token is an HMAC, opaque; honoured at once; the link works
for at least 60 days (CASL's figure covers the rest). Open and click tracking stay off
(Resend's default): the join link is never rewritten. The gym's postal address has no
column today (`gyms.city` only): 3b adds the Settings field, and a gym without one
cannot send.

**The webhook.** `POST /v1/webhooks/resend`: Svix signature over the RAW body
(`svix-id.svix-timestamp.body`, HMAC-SHA256, the secret base64 after `whsec_`, a
5-minute window, constant-time compare) → dedupe by `svix-id` → 2xx → the worker
updates the invite. `email.bounced` (permanent) → suppressed for every gym;
`email.complained` → suppressed for that gym, and its breaker.

**Joining.** A person signed in with a VERIFIED address that an active, on-a-plan gym
has INVITED (an invite record for that gym and address — being on the list is not
enough: a gym that invited only its "Active" members has not said yes to the rest)
joins through `claimSeat` (the seat cap holds). An unsubscribe stops emails, never the
join. ~~Everyone else joins with the code (9.13) and is matched to the list all the
same. One tap or none is Kd's (ROADMAP).~~ **Settled 2026-09-21 (RULINGS): there is no
code, and it is ONE tap** — on a screen showing "What {gym} can see": joining starts
sharing a person's activity with the gym, and nobody should start sharing because a
third party typed their address. Everyone else is told to ask the front desk to add
their email. The whole join is §10.2.

**"Staff create his account" (Kd, 2026-09-19), as built.** Staff add the walk-in's
name and email and press "Add and invite". The account itself comes into being when
HE signs in with that address — the app has no passwords, an account is made by
proving an address (RULINGS 2026-09-07), and only he can tap the health and consent
screens — and the moment he does (and taps Join, §10.2), he is in that gym with no
code. ~~A walk-in with no email is added with a phone and joins with the gym's code;
the phone puts him on the list.~~ *(2026-09-21: a walk-in with no email goes on the
list with his phone and gets no app until the front desk adds an address for him —
every product read that day needs an email for app access.)*

**The email provider's limits, and the standard answer to them.** Resend's Acceptable
Use Policy (read 2026-09-19; last updated 2026-08-27): "Your complaint rate must be
lower than 0.08%"; "Your bounce rate must be lower than 4%"; "your account may be shut
down without warning". Sign-in codes go out through the same account. What every app
that sends invites does about this, and ALL this plan does (RULINGS 2026-09-19 — Kd
refused a second account and asking the provider's permission as invented and
uncertain; they are struck): (a) invites go out from a sub-domain of their own
(ROADMAP 3b; Resend's own advice for keeping one kind of mail from hurting another);
(b) the automatic hygiene under "Sending" above — addresses checked first, small
batches, a gym stopped when its bounces pass 2 %, a dead address never emailed twice,
one-click unsubscribe — which is what keeps the account under those limits; (c) the
join link can also be copied and shared by the gym itself, as §4.3's Invite sheet
already has (the code, QR, WhatsApp share). If the account were ever closed all the
same, sign-in codes stop until the key and the sending domain are moved to another
provider; the email sender already sits behind one seam (`EmailTransport`,
`email/resend.ts`), so that is a settings change, not a rebuild. The gym's tick at
upload that it may share its list (9.14) stays. Prices read 2026-09-19: Resend free
3,000 a month and 100 a day, Pro $20 for 50,000; 10 requests a second a team; a batch
call takes 100.

**The law, for the lawyer review (Stage 4 item 3) — research, not advice.** US
CAN-SPAM: this is a commercial message (16 CFR 316.3's subject-line test) — a postal
address, opt-out within 10 business days, up to $53,088 an email; the gym named in
From is the sender, we are the initiator. Canada CASL: consent is implied during a
membership and two years after; BOTH parties named, a mailing address, unsubscribe
within 10 business days. UK and EU: only the GYM can rely on the soft opt-in (PECR
reg 22(3)); we send as its processor — an Art 28 agreement with each gym, standard
contractual clauses for EU → India. Australia and New Zealand: name the authorising
business; unsubscribe within 5 working days. India: no anti-spam law for email; DPDP
processor duties from about 2027-05-13. Brazil: LGPD legitimate interest with the
right to object. Gmail counts its 5,000-a-day bulk line across the whole primary
domain, so a sub-domain does not split it; Gmail and Yahoo want SPF, DKIM, DMARC and
one-click unsubscribe for this kind of mail.

**Out of 3b-i-a (built 2026-09-23).** 3b-i was split in two: 3b-i-a is below; 3b-i-b (the webhook, bounces and complaints, the first 50 then wait, the 2 % and complaint stops, the "have a look" list) is next.

- Migration `0038`: `gyms.postal_address` (≤ 200, set through `PATCH /v1/orgs/:gymId` `postalAddress`, stored as every invitation prints it — lines joined with ", ", links, `@` and control characters out; staff read it on `/mine`); `gym_invites` (one row an address a gym, `UNIQUE (gym_id, email_hmac)`, the state CHECK of §10.2); `gym_invite_sends` (one row an email, `first` or `again`; at most one `first` an invitation that is waiting, went or may have gone, by a partial unique index; the address is held only while the email waits and a CHECK clears it after; `maybe_sent_at` marks an email that may have reached Resend); `email_suppressions` (a CHECK makes a bounce every gym's and an unsubscribe or complaint one gym's). No foreign key to a list record: the sender reads the address on the send row and asks at send time whether a current record still holds it.
- Routes: `GET …/member-list/invites/preview` (the three word filters; `reach`, the left-out counts by reason — no email · in the app · already invited · unsubscribed · bounced · shared mailbox — and `blocked`; `digest` since 23a-i), `POST …/member-list/invites` (`version`, `expectedCount`, and `expectedDigest` since 23a-i; 409 `invite_changed` with a fresh preview), `POST …/entries/:entryId/invite`, `POST …/entries/:entryId/invite/resend`, and `invite: true` on "Add member" (added and invited together, or neither). A list row and a person's page carry `invitation`; `GET /entries` filters by `invitation`. `GET` and `POST /v1/email/unsubscribe?t=` (public). The token (the invitation's id and a MAC) rides in the query string, which the api's request log drops (`logSafety.ts`) and, since this job, Caddy's access log drops too (`infra/Caddyfile`; checked with the `caddy:2-alpine` image, v2.11.4: the log reads `/v1/email/unsubscribe`). It also drops a member-list search's words, which Caddy was writing.
- "In the app" is asked of the ADDRESS: if any current record holding it is matched to a member (§9.7), nobody is invited at it, so a household's second record never invites the member the first one is.
- Shared mailboxes are RFC 2142's names and Mailchimp's role list (both read 2026-09-23), whole local part, any case, a `+tag` ignored; a word neither names (reception@, hello@) is emailed.
- The press works out the group one statement at a time, checks the version again under the gym's lock with the first 500, then writes the rest in batches of 500; an address another press invited meanwhile is left alone by the unique key and counted as already invited.
- "Already invited" is about EMAILS: an invitation counts once one of its emails went, may have gone or is waiting, or once it is answered. One whose every email was skipped or given up (the gym lapsed that day, an outage) is invited by the next press or Invite, which queues its first email again.
- The worker (queue `invites`, every minute) takes one email at a time under an advisory lock: a gym 500 in any 24 hours, 200 on trial; the app `INVITE_EMAILS_PER_DAY` (default 2,000); `INVITES_PAUSED` stops it. Just before each email it checks again (`decideSend`, a table test over every case): the gym active, on a plan, with an address; the invitation pending; a current record holding the address; not in the app; not suppressed; a valid, unshared address; the domain takes mail (MX, else an address record; a null MX or no domain is no mail; a resolver failure retries). Resend's answer is one of three. It went. It did not go — any 4xx but a running key's 409 (our request, our key or account, the rate): the email waits and nothing is spent, a bad key, account or rate stops the run, and a week of it gives the email up, after which a press queues it again. Or it may have gone — a timeout, a network failure, a 5xx, a running key: the row is marked before every hand-over, tried again first and outside the caps under the same `Idempotency-Key` (the send's id), and once 20 hours have passed since the mark it is never handed to Resend again and ends as `send_unknown`, "We couldn't confirm this email went" (Resend keeps a key for 24 hours). A domain that cannot be asked waits the same way as a refusal.
- The email: the ruled subject, From "{gym} via KWAZO" on `INVITE_EMAIL_FROM`, the gym's name and city cleaned and cut at 60 (a name that is all web address is read as words, "IronHouse com"; one that cleans to nothing is not sent, `gym_name`), its postal address, the join link `{WEB_ORIGIN}/join/{slug}` (its page comes with 3b-ii), and the unsubscribe link with both RFC 8058 headers; the token is accepted in one spelling only. In production `INVITE_HMAC_SECRET` (never to change once set) alone keeps invitations readable and every unsubscribe link working; sending also needs `INVITE_EMAIL_FROM` and `API_ORIGIN`.
- Cost at full size (2026-09-23, mains, 2,592 MHz; the api has one database connection, so a bystander's worst wait is what counts), three runs at the cap and two at the launch shape on the final code. At the cap, 10,000 records and 2,000 app members: the count 149–225 ms (2,345 ms once, the first request of a fresh server), a page of 100 names 141–179 ms, a page filtered by invitation 141–213 ms, one person's page 9–11 ms, "Add and invite" 89–309 ms — each led by the whole-gym member match (161–174 ms alone), the statement the list page already runs. Pressing Invite for 9,000 people: 238–338 ms. Written in one transaction it had held everybody for 1,176 ms, its write alone 713–792 ms; in batches, before the fixes, one run in three still hit a stalled write on this machine's Docker database (798–943 ms), and plain 200-row inserts with no app code stalled for 746 ms in the same session, so those stalls are the disk. The launch shape, a gym of 200: the press 57–101 ms, "Add and invite" 69–85 ms, a page 11–16 ms. The worker, which is not the api: 137–147 ms an email, most of it commits (the claim, the mark before the hand-over, the finish).

**Out of 3b-i-b (built 2026-09-23).**

- Migration `0039`: `gyms.invites_stopped_at` / `invites_stopped_reason` (`bounces` · `complaint`) / `invites_counted_from`; `gym_invite_sends.result` (`delivered` · `bounced` · `complained` · `failed` · `refused`, only on an email that went) and `result_at`; `email_suppressions` gains `refused` (every gym's, like a bounce); `webhook_events` gains `attempts` (the claim's number), `tries` and `not_before`.
- `POST /v1/webhooks/resend`: the raw bytes (no parser runs first), Svix's signature (any `v1,` of the header, constant-time, the timestamp within 5 minutes), kept once by `svix-id` in `webhook_events` as `{ type, emailId, sendId, bounceType, bounceSubType }` only — never the address or the subject — then 200. Every invitation email carries the Resend tag `invite_send` = its row's id, so a report finds its email even before Resend's id for it is known. Kept: `email.delivered`, `bounced`, `complained`, `failed`, `suppressed`; every other signed event is answered 200 and dropped. No secret set: 503, so Resend keeps the events. Its own rate limit, 1,200 a minute.
- The worker (queue `invites`, job `invites.results`, every minute) acts on a report only for an invitation email (the tag's row, or else a sent row with Resend's id; a sign-in code's report is let go) and only once `GET /emails/{id}` agrees — the record carries the same tag, and its `last_event` is the report's own event or one that can follow it (a delivery by an open, a click, a complaint or a later bounce; a complaint by an open or a click). An email still being sent or retried: the report waits for its row. An email the sender ended as "couldn't confirm" (`send_unknown`) that Resend's record shows reached a mail server (delivered, bounced, complained about) becomes sent, under Resend's id; one Resend says failed or refused stays as it was. Record not caught up yet: asked again at 1, 5, 15, 60 and 180 minutes; still not after 8 tries, or Resend has no such email: given up, logged, nothing done. A 401/403 (the run stops and says the key needs Full access), a 429 or no answer spends no try; a report unsettled after a week is given up.
- What a confirmed report does: a delivery is recorded; a bounce Resend types `Permanent` (or leaves untyped) keeps the address from EVERY gym; a bounce of sub-type `Suppressed`, and `email.suppressed`, are `refused` — Resend's own list, which a complaint about ANY of the account's email puts an address on ("Email suppressions", resend.com/docs, read 2026-09-23: team-wide, every domain and sub-domain) — so they keep the address from every gym but are never counted against the gym, and staff read "our email service won't deliver to this address"; a `Transient` or other bounce is only "didn't arrive"; a complaint keeps it from that gym. An email keeps its most serious result (delivered < failed < refused < bounced < complained). A person's page shows the result beside the email.
- A gym's first 50 emails go and the next waits until all 50 have a result or an hour after the 50th went (`mayGymSend`, decided in the claim). A gym stops when hard bounces × 50 > the larger of emails sent (less those refused) and 50 — its second bounce in the first 50, three in 100, five in 200 — or on a complaint about one of its first 100 (`judgeGym`). A stop skips its waiting emails as `sending_stopped` (nothing spent: a later press queues them again), and an email that may already have gone ends as `send_unknown`. Staff see `blocked: "sending_stopped"` and a press, Invite, send again or Add and invite answers 409 `sending_stopped`.
- Kd's "have a look" list: `tools/invites-stopped.ts` lists the stopped gyms and `resume <gymId>` starts one again, its counts starting afresh (a first 50, then wait). The stop emails `OPERATOR_EMAIL` once, through the sign-in codes' sender, with the resume line.
- **To switch it on in production (Kd):** in Resend, Webhooks → Add endpoint `https://{api}/v1/webhooks/resend` with the five events above, and put its signing secret in `RESEND_WEBHOOK_SECRET`; `RESEND_API_KEY` must be a **Full access** key (a Sending access key cannot read an email back); `OPERATOR_EMAIL` is where the stop note goes.
- Cost at full size (2026-09-23, mains, 2,592 MHz, local database, the api's one connection): one report arriving 36 ms median, 150–224 ms worst (mostly the commit); the claim's gate 9 ms median for 20 gyms of 200 due, 35–37 ms (73 worst) with one gym of 10,000 sent beside them (13 ms before round one's fixes, which did not touch it; the local database had grown); one report acted on at a gym of 10,000 sent 125–134 ms median in the worker, during which a list write to that gym waited 60–61 ms median, 158 ms worst. The gate and the report are the worker's, not the api's.

### 9.13 ~~The code admits at once (3c) — the frame~~ STRUCK 2026-09-21, never built

*(RULINGS 2026-09-21: join codes are abandoned. Nothing below is built; it is kept for
its words. What replaces it is §10.2, the join by invitation, and §10.6, the codes
switched off. What survives: the waiting room's sweep, reminders and nudge are
switched off in the worker, not deleted.)*

A valid code → `claimSeat` under the gym's row lock → a member at once;
`last_listed_at` stamped if they are on the list. "Not on your list yet" is shown TO
THE GYM ONLY: no member-facing reply ever carries a list state, which is what keeps
the phone question from telling anyone whose number a gym holds. After joining: "Your
phone number, as {gym} has it" (optional) → `PUT /v1/orgs/:gymId/membership/phone` →
read like a list phone but accepted at `isPossible()`, stored in `stated_phone_e164`;
the same reply and the same timing whether or not it matches; 5 changes a day a
person with an explicit `ipMax` (a gym's members share its wi-fi); never logged. No
application is created any more; the waiting room's sweep, reminders and nudge are
switched off in the worker, not deleted (production starts empty, so no row needs
moving). The join door, setup's code screen and My Gyms say "You're in". What a FULL
gym's door does is Kd's (ROADMAP), and 3b's join meets the same wall.

### 9.14 The screen (item 5) — the frame

**Redrawn 2026-09-27 as §18 (5b-v):** one list, tick boxes and one action bar, ten App words. Where this frame and §18 differ, §18 wins.

Members gains **Member list**. Upload — or **paste rows copied from a spreadsheet**
into a box, for a gym that would rather not save a file (Kd, 2026-09-20; Mailchimp's
other way in). A paste needs nothing new on the server: what a spreadsheet puts on the
clipboard is tab-separated text, which 3a-i's reader already opens, so the pasted text
is sent as the upload's bytes and everything after it — the preview, the confirm, the
guard — is the one path. Then → the preview, PHONE-FIRST (RULINGS 2026-08-18:
a tappable list of problems, never a thousand-row grid): the counts in words, each
opening its names; every column with its samples and a dropdown to correct the guess;
the warnings; for a large change, the numbers and a typed confirmation; the tick that
the gym may share this list (words: Kd and the lawyer); "this is my whole list" or
"add these people"; Confirm. Then the result line: "12 new · 3 no longer on your list
— remove all? · 2 joined by code, not on your list" (ROADMAP's line said "12 new,
invited"; since RULINGS 2026-09-19 nothing is sent by a confirm) — remove-all shows
the names, then asks. *(2026-09-21: nobody joins by code any more, so the "joined by
code, not on your list" part of that line is gone; "Put on the list" stays for an app
member whose entry was taken off.)* **The list itself:** the gym's own status words as filter chips
with their counts ("Active 312 · Expired 88 · no status 5"), a filter for in the app /
not in the app, search, and ONE **Invite** button that always says who it will reach
("Invite 214 people" — those shown who have an email, are not in the app and were
never invited) and says afterwards who was skipped and why. Add a person ("Add" · "Add
and invite"), change one, take one off; on an app member who is not on the list, "Put
on the list". A gym that would rather send the invite itself gets the same words and
join link to copy. Each member row says on the list · no longer · never (only once a
list exists), with last active and streak. **CSV export:** a name or any free
text starting `= + - @`, TAB, CR, LF or full-width `＝＋－＠` gets a TAB inside the
quoted field (OWASP's advice since 2026-01: Excel strips an apostrophe when the file
is saved again); email and E.164 phone columns are shapes the server checked and are
written as they are (a blanket rule breaks `+44…`, and `-10` → `10` is a documented
casualty elsewhere); a save-and-reopen test. Members are told when confirmed or
removed, as a removal tells them today.

**Out of 5a (built 2026-09-24; redesigned the same day on Kd's click-through, RULINGS
2026-09-24).** Console → Members → an "Import members" card opens a box of two screens.
**Upload**: a drop box (or choose a file), or Paste — pasted rows go as UTF-8 with its
byte-order mark. **Review**: the file; one big number for a list of only new people, else
tiles for new and updated, each opening its names 100 at a time; one line each for the
columns ("6 columns matched · Check", which opens every column with a dropdown — a field,
"Keep as its own column", "Don't import" — applied by reading the file again before Import
is allowed), for a date column nothing in the file settled ("03/04/2026 = 3 April 2026 ·
Swap"; the preview now carries `dateColumns`), for each never-stored class of column, and
for each warning (a short title; "Why?" shows the server's sentence). **The whole-list
question is asked only when it arises**: every file is read as the whole list first, and
only when people on the list are missing from it does Review ask, with their names, "They've
left" (a large change then needs the number TYPED) or "Keep them" (the same bytes read again
as `add`); nothing is picked for staff. The hand-edit tick names the fields. **The
permission tick** ("I have permission to store these members' details.") is
`permissionConfirmed` on the confirm request: without it the answer is 409
`permission_needed` and nothing is written; with it the audit row records
`permissionConfirmed` beside the actor. **A page of names unpacks the staged document
once** (`stagedPage`, a materialised step): written inside the per-person lookup, it was
unpacked for each of the hundred people, and at 10,000 people × 30 of the gym's own columns
(2 MB) a page held the one connection for 1.3–3.9 s; after, 0.17–0.36 s for a page of new
people (a bystander's worst wait 91–187 ms). Every page still works out who is in the app
live (members × entries, §9.9), which is the remaining ~0.5–0.8 s at the cap and belongs
with the pool (ROADMAP Stage 4 item 11). Measured on mains at 2,592 MHz with Folder B's
terminal sharing the database container, so runs varied two- to four-fold.

### 9.15 Where the facts came from (read or measured 2026-09-19)

Measured here: Excel 16's six export formats · `read-excel-file` 9.3.10 on a real
workbook and on two built bombs · `zlib`'s `maxOutputLength` and `crc32` · the
`TextDecoder` labels (`ibm850` is NOT supported) · a `.ts` worker under tsx and
vitest · `libphonenumber-js` 1.13.13, 52 vectors. Read: Okta import safeguard
(help.okta.com, `usgp-import-safeguard`, `usgp-safeguard-threshold`) · Microsoft Entra
"prevent accidental deletes" · Terraform's stale-plan check (`backend_local.go`) ·
Segment identity resolution settings · HubSpot import de-duplication · OWASP CSV
Injection (community.owasp.org) · D. Fifield, "A better zip bomb" (WOOT '19) · Apache
POI `ZipSecureFile` · Papa Parse's delimiter guess (its source) · RFC 4180 · RFC 8058 ·
resend.com `legal/acceptable-use`, `pricing`, rate limit, webhooks, suppressions,
unsubscribe for transactional email · Svix payload verification · Gmail and Yahoo
sender rules · FTC CAN-SPAM guide and 16 CFR 316 · CASL and SOR/2012-36 · ICO on
direct marketing and the soft opt-in · ACMA spam rules · AWS SES tenant-level
suppression and reputation thresholds · *Perkins v. LinkedIn* · Google's libphonenumber
FAQ. No primary source was found for: what Google Sheets writes, any Indian or
Brazilian gym product's export headers, how common Mac Roman or DOS files are.

---

## 10. Getting in — invitations, staff, seats, one phone

*(ADDED 2026-09-21, a planning chat with no code: Part 1 of Kd's planning document
`PLANINGDOC.pdf`, agreed that day — RULINGS 2026-09-21, five lines. Frames, as 9.12 to
9.14 are: each card's own ten-line plan settles the rest with Kd. Where §2.2, §4.0,
§4.3, §4.7 or §9 differ, this section wins. Every card here is **Opus xhigh**: sign-in,
other people's data, sending email.)*

### 10.1 The shape

- **The browser is the console's and the phone is the member app's.** One account a
  person, proved by an email address (code, Google, Apple). The member web lives only
  until the phone app exists; nothing here is designed for it beyond staying TRUE.
- **Member and staff are two separate things.** A person is a MEMBER of an
  organisation by an accepted member invitation (10.2), and STAFF by an accepted staff
  invitation (10.3) or by having created it. Neither implies the other.
- **An invitation hangs on the ADDRESS, never on a link, a code or a phone.** Proving
  the address at sign-in is the whole credential. No link in any email carries a token.
- **A person who belongs to no organisation** signs in as usual and never meets any of
  this.

**The worst thing this section could do to a real person:** let a stranger into a gym —
reading its members' names on the leaderboard, or, as staff, their emails — because an
invitation opened for somebody other than the address it was sent to. It is the FIRST
test of 3b-ii and of 4a, written before anything else, with cases from outside the
code: a forwarded email, an address differing only in case (the same person), a Gmail
address differing by dots (NOT the same person here — exact keys only, 9.2 rule 4),
Apple's relay address, a second account, another gym's invitation id.

### 10.2 Joining as a member (3b-ii)

**When an invitation admits.** All of: a `gym_invites` record (9.12) for this gym and
this address that is `pending` · a list entry with that address STILL on the gym's list
(the list is the gym's yes today; a person who was invited and has since dropped off a
whole-list upload is not let in, and is let in again the moment a good upload restores
them) · the organisation active and on a plan · a free seat (10.4). `gym_invites`
therefore gains a state — `pending` · `accepted` · `declined` · `withdrawn` (staff took
the entry off, or removed the member: signing in again must not walk them back in;
"Invite again" is the one-person re-send of 9.12 and makes it `pending`). Whether the
email was delivered is NOT part of it: the press of Invite is the yes, and nobody can
sign in with a dead address.

**The flow.** The email's link is `{WEB_ORIGIN}/join/{slug}`: on a phone with the app
it opens the app, otherwise it shows the two store buttons, and until the phone app
exists it opens the web sign-in. The person signs in with the address the gym has.
`GET /v1/orgs/invitations` lists what is waiting for the caller's VERIFIED address —
member and staff invitations alike: organisation name, city, logo, kind, role — worked
out from the address's HMAC, so a caller can only ever see invitations to an address
they have proved. It is shown straight after "Before you start" (4d) and BEFORE setup,
so a person who stops halfway through setup is already in their gym (the reason
RULINGS 2026-07-19 gave for applying a code first), and again in Settings → Gym.
`POST /v1/orgs/invitations/:id/accept` — the ONE tap, on the "What {gym} can see"
sheet — takes the gym's row lock, checks everything above AGAIN, `claimSeat`s (a
membership with no code), marks the invitation `accepted`, stamps `last_listed_at`, and
records the consent time. Twice is a 200 that says already a member. `…/decline` marks
it `declined`; the gym sees that and sends nothing more.

**The honest walls.** No invitation for this address: "No invitation for {address}.
Your gym invites the email address it has for you — sign in with that one, or ask the
front desk to add this one." It shows the signed-in address, which is what explains an
Apple relay address to its owner. A full gym: "{gym} has no free places right now —
tell the front desk", and the entry reads "invited · waiting for a place" to staff.
Neither reply says anything about any other address.

**Limits.** Accept and decline 10 an hour a person with an explicit `ipMax` sized for a
gym's wi-fi at an induction (ROADMAP Stage 4 item 10's lesson); the list read 60.

**Out of 3b-ii-a (built 2026-09-23).** 3b-ii was split in two: 3b-ii-a is below; 3b-ii-b is "Not me", a deleted account's invitations waiting again, and "your gym now covers the app" (RULINGS 2026-09-23, gaps A, B, D), after it.

- Migration `0040`: `gym_members.entry_id`, a foreign key `(gym_id, entry_id)` → the record's `(gym_id, id)` with `ON DELETE SET NULL (entry_id)`, so a membership can only name its own gym's record; `gym_invites.answered_at` (set exactly when not `pending`) and `waiting_since` (only on a `pending` one); an index on `gym_invites.email_hmac`.
- Routes: `GET /v1/orgs/invitations` (`{ address, invitations }`: `pending` and `declined` ones, at an active gym whose current list holds the address, where the caller is not a member, each with `canTakeMembers`), `POST …/:invitationId/accept`, `POST …/:invitationId/decline`. Limits: 60 reads an hour a person, 3,000 an address; answers 10 a person, 600 an address (200 people each tapping Join, perhaps No thanks and Join again).
- **Who an invitation opens for.** The caller's account address must be proved AND the caller's sign-in session must be live and have begun at or after the first proof; an access token now carries its session (`fid`). Everything is looked up by the HMAC of that address; any other invitation id is `404 no_invitation`, whose sentence names only the caller's own address. The first proof of an address (a code, Google, the old verification link) ends any password and session set up before it, in the proof's own transaction: `POST /v1/auth/register` let anybody make a password account under an address they do not hold ("pre-account hijacking", Sudhodanan & Paverd, USENIX Security 2022). Since 2026-12-04 the password routes exist only on test servers and every account password is wiped (`rulings/2026-12-04-old-password-sign-in.md`); the same migration ended every sign-in still open on an address never proved. A password sign-in or change that was checked before the proof cannot write after it: each write holds the same users row lock and needs the checked hash still in place (round one's C1). A sign-in that has not proved the address reads `addressProved: false`, and Join and No thanks answer `403 address_not_proved`: "To see your invitations, sign in again with a code sent to {address}."
- **Join**, under the gym's lock: the gym active; the invitation `pending` or `declined` (a declined one may still join, RULINGS 2026-09-23 gap C); a current record holding the address; a live plan (else `409 gym_not_taking_members`, "{gym} can't take new members in the app right now — tell the front desk", never why); a free place (else `409 gym_full`, and the invitation reads `pending` with `waiting_since`, which staff see on the person's page). The membership has no code, the tap's consent time, `last_listed_at`, and `entry_id` when exactly ONE current record holds the address — a family sharing an address is linked to neither, since the list cannot say whose it is. Already a member: `already_member`, linking the record where the membership had none. Twice is one membership (the gym's lock and the live-membership unique index).
- **The age** (14e-ii; `rulings/2026-12-17-14e-ii.md`): Invite, Send again, the sender's last check before each email and Join use the app's age for the business's country, read at that moment (`businessAppAge`: 16 in the United States, Canada, the United Kingdom and the EU, 18 in India, anywhere whose law was not read, and with no country). Join refuses (`409 under_age`) a person under it by their own date of birth (on their own day or the business's), by any live business's list, or when every record at the address is under it. A member under 18 has their parent or guardian sign the waiver on the phone (14e-ii-b, below); My Invitations says so with `minor`.
- **Withdrawn**: taking a record off by hand withdraws the invitation unless another current record still holds the address (the family's other person stays invited); removing a member, one or by Remove all, withdraws theirs. Putting a record back re-opens nothing; Send again does, before its "an email is still waiting" check (an email waiting for a withdrawn invitation would otherwise be skipped by the worker, and the person could never join). A whole-list upload that drops somebody withdraws nothing: they are let in again the moment a good upload holds them. The worker's reason for a withdrawn invitation's email is `invitation_withdrawn`, "you took this person off your list or removed them from the app".
- Joining two records moves `entry_id` onto the kept one; deleting a record clears it and keeps the membership.
- The web (the member web, until the phone app): straight after "Before you start" and before setup, a person with a `pending` invitation sees "You're invited to {gym}", the "What {gym} can see" sheet, and Join · No thanks, with Not now (for the visit) or Continue; a read that fails lets them on. A gym that cannot take members shows its sentence in place of the sheet, and No thanks without Join, so the invitation can still be answered. The console's routes never ask. Settings → Gym lists open invitations, a declined one with Join. `/join/{slug}` sends a signed-out person to sign in through the member door and a signed-in one to `/invitations`. The food-and-weight switch of RULINGS 2026-09-22 comes with ROADMAP 19e.
- Cost at full size (2026-09-23, mains, 2,592 MHz, local database, the api's one connection), three runs of twelve: what is waiting 10–13 ms median at the launch shape and 11 ms at a gym of 10,000 records and 2,000 members; Join 59–64 ms median at the launch shape and 58–69 ms at the cap (worst 176 ms); No thanks 51–55 ms; taking one person off at the cap 70–78 ms. Remove all of 1,000 members, their invitations withdrawn: 311 ms median of three (worst 338 ms), 475 ms in an earlier single run and 1,168 ms in one that stalled on the Docker disk, as 3b-i-a's did; withdrawing the 1,000 alone 42 ms median (worst 76 ms).

**Out of 3b-ii-b (built 2026-09-24).** "Not me", a deleted account's invitations waiting again, and a person who pays for their own plan (RULINGS 2026-09-23, gaps A, B, D; 2026-09-24).

- Migration `0042` (numbered after Folder B's `0041`, which merged first): `gym_invites.not_me_at`, only on a declined invitation (a CHECK); every other change of state clears it.
- **"Not me" in the email**: a link of its own, `/v1/email/not-me?t=…`, whose token is the unsubscribe token's shape with a purpose of its own in the MAC, so neither link can act as the other. GET shows one button and changes nothing (mail scanners open links); POST declines and marks the invitation. Its pages name the gym and nothing else. It never undoes a Join ("Somebody has already joined {gym} by signing in with this email address. If that wasn't you, contact {gym}.") and a withdrawn invitation stays withdrawn. 20 an hour a link, 5,000 an address.
- **"Not me" on the Join screen**: `POST /v1/orgs/invitations/:id/not-me`, the same checks as No thanks. The person can still Join afterwards (a mis-tap), which clears the mark.
- **Staff told**: `GET /v1/orgs/:gymId/member-list/not-me` (`members.confirm`) lists each current record at an address that said Not me; the console's Members screen shows them in a box, "Check the email address you have for them" (5b moves it onto the person's row). Send again to that address is refused (`said_not_me`) until the address is corrected, which is a different invitation.
- **The name each joiner signed up with**: the Members screen's roster carries, for staff holding `members.confirm`, the name on the list of the record the membership was joined through and `matches` or `differs` (`invites/nameCheck.ts`). A wrong "differs" only asks staff to look, so every doubt answers it: a name still the one a code sign-up was given from its own address is no name (round one's C1 — a mistyped address is usually built from the member's name); every part of the signed-up name must be found in its own part of the list's — the same word, or an initial either way; and at least two of the list's parts (its only one, if one) must be the same words, so a first name alone is asked about. A shortening is not a match (the re-check of round one): the list keeps one full name, so "Rob" for "Robert" cannot be told from "Reed" for a member's "Reedman". Order, case, accents and punctuation are ignored; an apostrophe joins a name. Its cases are W3C's "Personal names around the world", round one's, and names made from mistyped addresses. Remove is the roster's existing one tap.
- **Deleting an account** puts back to waiting the accepted invitations of the gyms whose memberships the deletion closed, in the same transaction; a withdrawn one stays withdrawn.
- **A plan of one's own**: each open invitation at a gym with a live plan carries `yourPlan` for a person with a live plan of their own — what having both gives beyond the gym's member plan alone, merged as the app merges them (a higher rank replaces a lower one whole; `ownPlanExtras`, the switched-off coach never named) and where to cancel it (the App Store or Google Play for a store purchase, else "where you bought it").
- Cost at full size (2026-09-24, mains, 2,592 MHz, local database), 12 runs, three times: the Members page of 100 with list names 16 ms median, the server busy 6–7 ms; the Not me box at a list of 10,000 with 20 marked 64–72 ms, the server busy 8–10 ms median (worst 24 ms), another request waiting at most 18–22 ms median. Hashed in one go it had held the server 47–50 ms; read by a cursor, 7 ms busy but other requests waited 71–77 ms on the api's one database connection. At a gym of 200: 13–15 ms, busy 2–4 ms.

### 10.3 Staff are invited by email (4a)

**Data.** `gym_staff_invites`: gym · email (citext, kept readable: the owner must see
whom they invited) · role · invited by · created · expires (7 days) · accepted at and
by whom · revoked at · last sent · send count. One pending invitation an address a gym.

**Routes**, all `staff.manage` (owner only): `POST /v1/orgs/:gymId/staff/invites`
`{ email, role }` → 201 with the same body and the same timing whether or not that
address has an account (the account-existence oracle `packages/shared/src/orgs.ts`
warned about is why the old route looked only inside the roster) · `GET` the pending
ones · `DELETE …/:id` cancels · `POST …/:id/resend` restarts the 7 days, at most 3
times. 20 pending and 20 sends a day a gym. The roles offered are manager and trainer;
a second owner is a co-owner (4b-i, below); handing the gym over is 4b-ii, below.

**Accepting.** The invitation appears in 10.2's `GET /v1/orgs/invitations` with its
role. Accept writes a `gym_staff` row with the role's default ticks and **no
membership**. A new person who came in through the Manage door with an invitation
waiting lands ON it, never on "create your organisation" (today `/console` sends anyone
who runs nothing to `/console/new`). Audit rows for invited, accepted, cancelled.

**The email** is fixed words — "{owner's name} invited you to help run {gym} as
{role}. Sign in with this email address" — with a link to the console's sign-in and no
token, sent from the invites sub-domain through 9.12's checks and suppressions, the
gym's name stripped as 9.12 strips it.

**What changes in code that exists.** `addStaff` keeps appointing somebody who is
already a member. `removeMember`'s `is_staff` refusal goes: with staff and member
separate, ending a staff person's membership leaves their keys, and RULINGS
2026-08-22's question ("do they also stop being a member?") is asked in both
directions. Marking attendance still needs a membership.

**Out of 4a-i (built 2026-10-01).** 4a was split in two: 4a-i is below; 4a-ii is Send again, a bounced staff email shown to the owner, and `removeMember`'s change.

- Migration `0059` (numbered after Folder B's `0058`, which merged first): `gym_staff_invites` (the address readable, role, invited by, 7 days; `pending` · `accepted` · `declined` · `cancelled`; `cleared_at` for an ended or declined one the owner removed or a new one replaced; one OPEN invitation an address a gym, by a partial unique index) and `gym_staff_invite_sends` (each email, queued in the invitation's transaction, its address cleared when done).
- **The ticks are chosen on the invite form** (RULINGS 2026-10-01): the role fills in its usual ones, the owner changes any, the invitation keeps them (`privileges`, never `staff.manage`, a CHECK too) and Accept gives exactly those. The button is "Invite staff".
- **The gym's own roles** (RULINGS 2026-10-01): `gym_staff_roles` (a name, citext unique a gym, and its ticks; 20 a gym; not the app's own role names; never `staff.manage`) through `GET/POST /v1/orgs/:gymId/staff/roles` and `DELETE …/:roleId`. The form's roles are one row of buttons, Manager · Trainer · the gym's own · "+ New role", with the ticks straight underneath. Inviting with one (`roleId`) writes its name on the invitation and, on Accept, on the staff row (`gym_staff.role_name`; the `role` underneath is a trainer's, the ticks are what the console obeys); the name is shown on Staff, in the email and on the card. Deleting a role takes nothing from anybody; changing someone to Manager or Trainer clears the name.
- Routes: `POST/GET /v1/orgs/:gymId/staff/invites`, `DELETE …/:inviteId` (`staff.manage`, owner only); the invited person's own are `GET /v1/orgs/staff-invitations` and `POST …/:invitationId/accept|decline` — routes of their own rather than inside 10.2's `GET /v1/orgs/invitations`, which the member web reads before setup: a staff invitation is the console's. An address that is somebody already IN the gym is appointed at once (`addStaff`, RULINGS 2026-09-21); already staff or already invited (live) is a 409. Limits: 20 waiting, 20 emails a day a gym, 3 to one address in 7 days; the owner's list shows the newest 100.
- **Who it opens for** is 10.2's rule: the account's own address, proved in a session begun after the proof, matched exactly (citext: case only). A declined one may still be accepted until it ends; a second Accept is `already_staff`. Accept writes `gym_staff` with the role's starting ticks and no membership.
- **A past member invited as staff runs the gym.** `getStaffAuthority` and `listStaff` refused anyone whose membership was ever closed (the ghost of 2026-08-22); they now refuse only a membership closed AFTER the staff row was written, so the ghost stays shut and a past member hired as a trainer is let in. Accepting re-writes a ghost's row, so the invitation is the owner's yes from then.
- **What comes back** (round one): a staff email's Resend report is kept by its own tag (`staff_invite_send`) and acted on as an invitation's: a bounce suppresses the address for every gym, a spam report for this gym, both count toward the gym's standing (so an early complaint pauses all its emails), and the owner's list says a bounced one did not arrive. The send keeps the address's HMAC for this after clearing the address. Invitations are deleted 97 days after they are made (the hourly tidy-up), their emails with them; the audit rows keep what happened.
- The staff row carries `isMember`, so Remove offers "Remove from the gym too" only to somebody who is a member.
- **The email** goes through 9.12's worker, daily cap, kill switch and suppressions after the leads' follow-ups, with `decideStaffSend`: no list, age, postal-address or shared-mailbox check (it is one person the owner typed, and a front desk's shared address is a fair place to invite a front desk), and no unsubscribe link (a one-to-one work email, not marketing). Its link is `{WEB_ORIGIN}/staff-invitation`, which sends a signed-out person to sign in through the Manage door and a signed-in one to `/console`, where the invitation waits above the list (and in place of the redirect to Create, for somebody who runs nothing).

**Out of 4a-ii (built 2026-10-01).**

- **Send again**: `POST /v1/orgs/:gymId/staff/invites/:inviteId/resend` (`staff.manage`, the create route's rate limit). A waiting, ended or declined invitation is opened again for 7 days from now and its email queued once more, at most 3 times (`STAFF_INVITE_RESENDS_MAX`; counted from the invitation's own emails, so no new column); a declined one goes back to waiting. Under the gym's lock: refused while the last email is still to go (`still_sending`, so two presses send one), for an address that bounced or was refused anywhere or complained or unsubscribed here (`address_blocked`, with what to do), and by the gym's own caps as a new invitation is (20 waiting, 20 emails a day, 3 to one address a week). The owner's list carries `lastSentAt` and `resendsLeft`; Settings → Staff shows Send again beside Cancel, "Email sent again · 3 Oct", and, once used up, "Sent 4 times, so it can't be sent again…". The three "for a week" email reasons now say to press Send again.
- **`removeMember` stops refusing staff.** `DELETE /v1/orgs/:gymId/members/:userId?alsoStaff=true` removes somebody's place in the app and, with the tick, their staff access in the same transaction (audit `org.staff_removed`). A staff person's or the owner's place may be removed only by someone holding `staff.manage` (`staff_owner_only`, 403), so a manager never half-removes a colleague; the tick is refused for an owner (`owner_stays_owner`). A staff person who was never a member is not this route's (404). The member list's rows carry `staff` (role and the gym's own name for it), so the panel's box says "{name} is also staff here (trainer)." with the tick "Also remove {name} from staff" and, under it, whether they keep the console; for the owner, "They stay the owner and keep the console." Remove for people ticked on "In the app" follows the same rule (Kd's click-through): the owner's ticked staff and the owner leave the app and keep the console, listed in the box's `keepConsole`; a manager's ticked staff are kept. Remove on Your list and an import's leavers still leave staff and the owner out (§9.7). A person in the app who also runs the gym is tagged "Owner" or "Staff · Trainer" (the gym's own role name) in place of "Complimentary", and the names under "Already in the app" open their panel. Members has a third tab, **Staff**, for the owner (`staff.manage`): everyone who runs the gym from `GET …/staff`, their role, "Uses the app" for those with a live membership, and a panel with Remove from staff (ticked, also from the app, in one transaction); the owner is not removable there. Your list's records carry `staff` (the role of the person in the app the record is theirs) for the same tag.
- **The ghost rule goes; deleting an account ends its staff access.** `getStaffAuthority`, `listStaff` and the staff-invite checks now ask only for the staff row and a live account. The Day-0 cascade (`softDeleteUser`) deletes the person's staff rows except at a gym they own, so a restore gives back the account and not the console; migration `0062` (numbered after Folder B's `0061`, which merged first) deletes the rows the old rule refused (a membership closed after the staff row, not the gym's owner) and the rows of accounts inside their deletion window, so nobody refused before is let in.

**Out of 23c-ii (built 2026-10-07; RULINGS that day, "the console is made easy to find one's way in").**

- **Staff are invited and managed on Members → Staff**, in the console's new look (§17). It was a closed box in Settings; **Settings holds nothing about staff**, the older address `/settings#staff` opens plain Settings, and `staff.manage` alone no longer puts Settings in a person's menu. The tab is the owner's, as before; the one server change is the role step below.
- **The tab**: who runs the gym, each row opening the person; **Invite staff**; and **Invited**, each invitation with Send again and Cancel invitation (Remove, once it ended or was declined), which now ask first and name the address. Start here's Invite staff opens it with the form open (`/members?view=staff&open=invite`), and is greyed for a gym with no live plan, as Import and Add are.
- **Invite staff** is a panel from the right, as a member's page is: the email, the role as one row (Manager · Trainer · the gym's own roles · New role), what that role can do ticked underneath, Send invitation. A refusal is said in the form with the typing kept.
- **A person's panel** holds their role with a button for each other role they can be given (it asks first: their permissions become the new role's), **What they can do** with Save permissions, and **Remove from staff**. **The roles are manager, trainer and the gym's own** (Kd at the click-through: a role he had made was not offered on a profile): `PATCH /v1/orgs/:gymId/staff/:userId` takes `{ roleId }` beside `{ role }`, one or the other. A role of the gym's own is read with its gym (another gym's is `role_not_found`, 404), makes the person a trainer underneath shown by the role's name, and gives them the ticks saved with it, as an invitation made with it does; the same role under the same name is no change (for one of the gym's own, with the same ticks too: a role is changed by deleting it and making it again under its name), and "Front desk" to plain trainer is one (the name goes, the ticks are a trainer's). The audit row carries both names. Removing is asked ONE way, the tab's: "Remove {name} from staff?" with the tick "Also remove {name} from the app", which is one transaction on the server; Settings' "Take the keys back?" with its two calls is gone.
- **What is sent is exactly what is ticked.** A save sends the whole set: the boxes as they stand, plus every tick the person holds that has no box on their row (`carriedPrivileges`: the retired join-code ticks, `org.manage` and `billing.manage` on somebody who is not the owner, and any the build has no words for), and never `staff.manage` on a row that is not the owner's. An edit not yet saved is dropped when the server's set for that person changes (a save, a role change). After a save the list is read again and "Permissions saved." is said only if the server holds exactly what was sent.
- **Every permission has words.** `schedule.manage` ("Run classes and personal training") had no box from 17b-i, so every manager's panel said they held "1 permission this screen is too old to show", and a server that sent no set lost it on a save; it is a box for anybody on staff now. `org.manage` ("Change gym details") and `billing.manage` ("Manage the plan and billing") are drawn on the owner's own row, which cannot be changed; whether anybody else may be given them from this screen is not decided. A test holds the words to the server's whole list.
- **The page's name** (Kd, after the click-through; RULINGS 2026-10-07): the left option and the page's own title read **"Members & staff"** ("Clients & staff" for a studio or trainer) for whoever has the Staff tab, and "Members" for everybody else, whose page holds no staff (`membersPageName` in `consoleMenu.js`). The phone's bottom bar keeps the one word. Sentences that send somebody to the member list still say Members.
- Tests: `membersStaff.render.test.jsx` (the worst thing first: a table over each kind of person, one box pressed, the whole set that leaves the screen), `staffView.test.js`, and for the role given on a profile `staffInvites.routes.test.ts` on real Postgres (another gym's role, a body that is both or neither, everybody who is not this gym's owner, the same role twice, the owner's own row, a deleted role).

**Out of 4b-i (built 2026-10-16; `rulings/2026-10-16-4b-i.md`).** Co-owners.

- Migration `0129`: `gym_co_owner_requests` (the person asked, who asked, `staff_since` = their staff row's `created_at` when asked, 7 days; `pending` · `accepted` · `declined` · `cancelled` · `expired`; one pending a person a gym, by a partial unique index). A request counts only while that same staff row stands and is not an owner's.
- Routes: `POST`/`DELETE /v1/orgs/:gymId/staff/:userId/co-owner-request` (the gym's own owner, `gyms.owner_user_id`; `staff.manage` and a live plan to send); `GET /v1/orgs/:gymId/co-owner-request` and `POST …/co-owner-request/:requestId/accept|decline` (the person asked, found by their own id in the WHERE). Accept, under the gym's lock, makes their staff row `owner` with the owner's usual ticks and no role name; the gym's owner does not change. One email to the person, sent after the request is saved; one that fails leaves it waiting and the reply says `emailed: false`.
- A co-owner's row is an `owner` row that is not `gyms.owner_user_id`; the staff list, the member list's staff tag and the caller's own gym row carry `coOwner`. Only the owner changes, ticks or removes an owner's row (`owner_row_locked`); the owner is never removed (`last_owner`), never changes role (`owner_role_locked`) and always keeps staff management and billing (`last_owner_locked`).
- **Invite staff offers Co-owner** to the owner alone (`role: "owner"` on `POST …/staff/invites`; `0129` lets an invitation's role be `owner`, with the owner's ticks and no role name of the gym's own). It never skips Accept: an address already in the app gets an invitation rather than being appointed, an address on the staff gets a co-owner request (`outcome: "asked"`), and Accept of a co-owner's invitation opens only while its sender is the gym's owner.
- Screens: Make co-owner, Send request and Cancel request in a staff member's panel (Members & staff → Staff); "Asked to be co-owner" on the row; "Be a co-owner of {gym}" with Accept and Decline at the top of that gym's Overview; "Co-owner" as the person's role everywhere the console names it.
**Out of 4b-ii (built 2026-10-17; `rulings/2026-10-17-4b-ii.md`).** The owner hands the gym to a co-owner, who accepts, for a gym not on a paid plan.

- Migration `0139`: `gym_owner_requests` (as `gym_co_owner_requests`, one pending a GYM); `subscriptions.trial_started_by` (the gym's owner when its trial began, written by a trigger, backfilled); `subscriptions_owner_idx` (by gym).
- Routes: `POST`/`DELETE /v1/orgs/:gymId/staff/:userId/owner-request` (the gym's own owner; only a co-owner can be asked, `not_co_owner`; refused on a paid plan, `paid_plan`: a Paddle or Razorpay subscription trialing, active or past due); `GET /v1/orgs/:gymId/owner-request` and `POST …/owner-request/:requestId/accept|decline` (the co-owner asked, by their own id in the WHERE). Accept, under the gym's lock, asks again that the sender is still the owner, the person is still a co-owner on the staff row they were asked on and the gym is on no paid plan; then `gyms.owner_user_id` moves to them with the owner's ticks, and the old owner's row stays an owner's, so they are a co-owner. The old owner's waiting co-owner requests and co-owner invitations are cancelled. One email to the person asked.
- **The free trial stays with whoever started it.** "Has had a free trial" reads `trial_started_by` (and every spelling of the person, 2b); a gym's own past trial always counts (`gymTrialUsed`), so a gym handed over gets no second one, and its new owner is told "This {gym} has already had its free trial, so it needs a plan to start." The 2d check and the look list judge a trial by the person who started it.
- Screens: an Owner part on a co-owner's panel, for the owner: Make owner, the box (who becomes the owner and can remove co-owners, you included; you stay on as a co-owner; no new free trial), Send request, Cancel request; greyed with "This {gym} is on a paid plan, so it can't be handed over."; with another co-owner asked, their name and Open {name}. "Asked to be owner" on the row. "Be the owner of {gym}" with Accept and Decline on that gym's Overview.

**Out of 4b-iii-a (built 2026-10-18; `rulings/2026-10-18-4b-iii-a.md`).** A gym paying through Paddle is handed over at once; the old owner's plan stops renewing, stays paid to the end of its month, and the new owner then chooses their own plan in their own name. A plan paid through Razorpay is 4b-iii-b.

- Why not move the plan to the new owner's card: Paddle keeps ONE card window a subscription (`update-payment-method-transaction`), and the payer's own Paddle page uses it too; a card typed there, while the window was pointed at the new owner, was saved on the new owner's account (Kd's hand test, 2026-10-18). No record at Paddle tells the two apart.
- Migration `0141`: `subscriptions.handed_over_at`, `handed_over_from` (the old owner), `handed_over_end_sent_at` (when Paddle confirmed the plan ends with its month).
- Accept, under the gym's lock: moves the gym (4b-ii) and marks its live Paddle plan handed over and set to end, in one transaction. Paddle is then told (`POST /subscriptions/{id}/cancel`, `effective_from: next_billing_period`), and the billing worker tells it again every minute until Paddle's own record says it ends, and again if it is ever kept since.
- Refused: a plan past due, or whose grace ended (`plan_overdue`: Paddle may still collect on the old owner's card). A Razorpay plan was refused (`paid_plan`) until 4b-iii-b. A plan already set to end is handed over. Paddle's own page is refused on a handed-over plan (`handed_over_plan`: it is the old owner's account), and so are size changes (`plan_ending`). Once the plan ends, the new owner subscribes as any gym does, the window filled in with their own email.
- The Staff list carries `paidPlanNote` and `paidUntil`; the owner's request carries `paidUntil`; the gym's plan carries `handedOverBy`.
- Screens: the box adds "Your plan stops renewing, so you won't be charged again. It stays paid until {date}; then {name} chooses their own plan."; the partner's card adds "Their plan stops renewing and stays paid until {date}; then you choose your own plan and pay with your own card."; the plan box says "{old owner} paid for this plan, and it stops on {date}. Then choose your own plan and pay with your own card." with no Manage payment; a stopped hand-over shows the server's sentence on Make owner.

**Out of 4b-iii-b (built 2026-10-20; `rulings/2026-10-20-4b-iii-b.md`).** A gym paying through Razorpay is handed over by the same rule: at once, the old owner's plan stops renewing, and the new owner then chooses their own plan. No migration.

- Accept, in the same transaction that moves the gym, marks the Razorpay plan handed over and sets it to end as Cancel plan does (1d-ii): `cancel_at_period_end`, a smaller size waiting dropped. Its cancel is sent to Razorpay after Accept commits (Kd, 2026-10-20), weeks early if need be (`claimCancelsToSend` claims a handed-over plan whatever its end; Razorpay takes a cycle-end cancel 11 days ahead, tried 2026-10-20), and by the worker if that fails; a plan whose first monthly charge is still to come (a paid trial, a bigger size) is cancelled at once and kept to its end. A smaller size the old owner's mandate approved is cancelled at Razorpay after Accept. A month Razorpay charges because the cancel never reached it is ended at once and refunded (`razorpayCancelOutcome`, `refund_after`).
- Refused on a handed-over plan, for everybody: Keep my plan, Pay now and Update payment method (`handed_over_plan`, in the payer's own words for the person who paid), and size changes (`plan_ending`); `keepUntil` is null. Handed back to the person who pays, the marks are cleared and the plan stays set to end; once its cancel has gone to Razorpay it cannot be kept ("Razorpay has already been told to stop it"), and they choose a plan again when it ends. Handed on again, it stays the first payer's. A plan renewing within the hour waits (`plan_renewing`), and so does a Razorpay month already over whose renewal is not yet read; one past due still is `plan_overdue`.
- Screens: the same sentences as Paddle's; on the plan box no Pay now, Update payment method, Cancel plan, Keep my plan or "Paid through Razorpay" line. The line under any Razorpay plan set to end says it without saying who ended it: "This plan is set to end. You can keep it until {time}." or "This plan is set to end and can't be kept now. You can choose a plan again once it ends."

**Out of 4b-iv (built 2026-10-20; `rulings/2026-10-20-4b-iv.md`).** A plan set to end is reminded by email. Migration `0143`.

- Who and when: a live plan (`trialing` or `active`) through Paddle or Razorpay with `cancel_at_period_end` (cancelled, or handed over) emails the gym's staff who hold `billing.manage` (its owner and co-owners) 7 days and 1 day before `current_period_end`. Set to end inside the last day, only the day-before one goes, and its subject is not called a reminder. A plan that renews, one past due and one ended get none.
- Once per end: the billing worker, every minute after the providers' events (and even in a minute one of them failed), claims each due plan in one statement, writing the end it was sent for (`end_week_reminded_for`, `end_day_reminded_for`). Kept and set to end again for the same end, it is not sent again; renewed and set to end at a later end, it is. Marked before it is sent, as the size warnings are: one lost in sending is not retried. With no mail sender nothing is marked.
- Words, in the gym's time zone: "{gym}'s plan, up to {n} members at {price} a month, ends at {time} on {day} and won't renew. Nothing more is charged." (a paid trial: "ends with its free trial, at … Nothing is charged.") · "After that, its {n} members get the free app only." · what the plan box offers: "To keep it, press Keep my plan before {time}." (Razorpay, until its `keepUntil`), otherwise "Once it ends, you can choose a new plan." (Paddle, whose own page is not known to undo a cancel; handed over; or Razorpay too late) · a round button, "Go to your plan", to the Overview at its Plan box (`#plan`). Subject "{gym}'s plan ends on {day}"; the day before, after the week's email, "Reminder: …".

**Out of 4b-vi-a (built 2026-10-21; `rulings/2026-10-21-4b-vi-a.md`).** A new owner chooses their plan before a plan handed over with its gym ends, through Paddle: it starts the moment the old plan stops, so the members never drop to the free app between the two. Razorpay's is 4b-vi-b. Migration `0145`.

- When: the gym's live plan is a Paddle plan handed over (4b-iii-a), set to end, trialing or active, and Paddle has confirmed it ends (`handed_over_end_sent_at`); until `PLAN_CANCEL_DECIDE_HOURS` before its end. Refused otherwise: not yet confirmed (`plan_ending_unconfirmed`), too close to the end (`too_late`); any other live plan is still `already_subscribed`. Whoever manages billing may press it; the window is filled in with the owner's email, as Subscribe's is.
- The window (`POST …/billing/checkout`, the same route): the checkout row carries `follows_subscription_id` and `follows_until` (the old plan's end). Paddle's transaction carries a price of its own, the plan's amount, tax and month with a trial of the whole days to that end, marked with the plan's code (as 1c-ii's paid trials were; tried on Paddle's sandbox 2026-10-21: it charges 0). The window is opened only if Paddle's transaction is exactly that and charges 0.
- Placed: the new subscription takes the old plan's place in one transaction only while the old plan is still handed over, confirmed to end and at the same end, and only if Paddle's first charge is not before that end; the old row is then `expired` with `cancel_reason` `followed` (Paddle ends it with its month), the new row `trialing` with `follows_subscription_id`, its first payment `current_period_end`, and the old plan's member limit (`trial_seat_cap`) until that payment. Anything else is a second plan: set aside, cancelled at Paddle, nothing charged (sync answers `not_started`). Paid as somebody who is not the owner now (handed back or on meanwhile): the same.
- Paddle's first charge is moved to the old plan's end (`alignFollowing`); within the hour Paddle refuses a move, and it is then charged on the day Paddle's window named, after that end. Never charged early or cancelled there.
- The old plan, its place taken, is still watched: kept or renewed at Paddle since, it is ended as any handed-over plan is (`endHandedOverPlan`), any month charged after the hand-over refunded.
- Cancel new plan (`PUT …/billing/cancel`, which was Razorpay's alone): only a new owner's plan not yet charged; Paddle ends it with its trial, nothing charged; Keep my plan (1g) undoes it. Handed over again before it starts, it is set to end as any handed-over plan is, and the next owner may choose theirs. Its size is not changed before it starts.
- The 4b-iv reminder of a handed-over Paddle plan confirmed to end says "To keep your {members} on a plan, choose the next one before {time}. It starts when this one ends, and nothing is charged until then."; a new plan cancelled before it started is reminded as one ("… was cancelled before it started, so it ends at {time} and nothing is charged.").
- The plan the console reads carries `nextPlanUntil`, `followsPaidBy` (the old payer's name, "" for none or when the plan followed was itself never paid) and `followsPaidByYou`; a waiting new plan is not a free trial anywhere on screen, and does not lower the gym's invitation limit to a trial's.
- Screens: the handed-over line adds "Choose your plan now and it starts then, so your members keep the app." with **Choose your plan**; the window "Choose your plan": "Your plan starts on {date}, when the plan {name} paid for ends, so your members keep the app. Nothing is charged until then. Paddle's window shows the days until then as a free trial, rounded up to whole days." (Paddle's window names the day its whole days end, up to a day after the real first payment: rounding up keeps a first payment Paddle was never told to move after the old plan's end), each size "Choose this plan", then "Done. Your plan starts on {date}. Nothing is charged until then."; the plan box "Starts on {date}, when the plan {name} paid for ends. Nothing is charged until then." with **Cancel new plan** and its box.

**Out of 4b-vi-b (built 2026-10-21; `rulings/2026-10-21-4b-vi-b.md`).** The same through Razorpay: a new owner chooses their plan before a Razorpay plan handed over with its gym ends. Migration `0146` lets a Razorpay checkout follow a plan, and adds `subscriptions.cancel_taken_at`.

- When: the gym's live plan is a Razorpay plan handed over (4b-iii-b), set to end, trialing or active, and Razorpay has answered that it took its cancel (`cancel_taken_at`, written once Razorpay answers the cancel sent at Accept; `cancel_sent_at` is only the claim, written before Razorpay is asked); until `PLAN_CANCEL_DECIDE_HOURS` before its end. The same refusals as 4b-vi-a, the not-yet-told one naming Razorpay. A plan paid through one company is followed only through that company.
- The window: Razorpay's subscription is made with `start_at` the old plan's end (rounded up to its second) and `expire_by` three hours before it, so it can no longer be paid once the button is gone. It is opened only if Razorpay answers exactly those, our plan's amount, and no invoice. Razorpay's window takes the mandate with a refundable ₹5 check on a card ("To begin your subscription, a refundable amount of ₹5 will be charged now", seen 2026-10-21) and charges nothing else until then.
- Placed as 4b-vi-a's, with no slack: Razorpay's first charge is never before the old plan's end; and placed until that start itself (Paddle's one-hour lead is Paddle's own). A window paid after a hand-over (handed back or on: Accept closes it, and cancels it at Razorpay), or starting before that end, is set aside: cancelled at Razorpay, nothing charged, sync `not_started`; a window Razorpay ended before it was placed answers `not_started` too. The old plan already has Razorpay's cancel; a month Razorpay charges it anyway is refunded by 1d-ii's rule.
- Cancel new plan is Cancel plan's rule (1d-ii): set to end now, sent to Razorpay in the three hours before it would start (ended there at once, as a plan not yet charged), Keep my plan until then. Handed over again before it starts, Razorpay ends it at Accept (4b-iii-b) and the next owner may choose theirs. Its size is not changed before it starts (`plan_not_started`).
- The reminder of a handed-over Razorpay plan offers the next plan as Paddle's does, saying "It starts when this one ends, and its first payment is taken then." (never "nothing is charged", the card check being a charge).
- Screens: as 4b-vi-a's. The window "Choose your plan": "Your plan starts on {date}, when the plan {name} paid for ends, so your members keep the app. Its first payment is taken then. Razorpay may check your card or UPI with a small charge that it gives back."; then "Done. Your plan starts on {date}, and its first payment is taken then." A Razorpay plan not yet started has Cancel new plan, never Cancel plan as well.

### 10.4 A seat is a person using the member app (4c)

**The rule.** A seat is a LIVE `gym_members` row — the owner's and staff's included.
`claimSeat`'s count loses `complimentary = false` and `NOT EXISTS gym_staff`, and so
does every mirror of it (`listMembers`, the member list's seat meter). The member
features already follow the membership row and nothing else
(`entitlements/repo.ts`), so a staff login with no membership is the free app on a
phone, which is the point: **a fake "staff member" gains a console login and no app.**
Staff logins are free and unlimited.

**Two questions that 3a-iii answered with one flag, and must stay two.** 9.7 keeps
staff and the owner OUT of the list's marks, the leavers and remove-all, so a gym is
never told it has lost its own owner by an export that holds only customers. That
stays. What changes is only what COUNTS: `seatCounted` splits into "counts as a seat"
(every live member) and "in the marks" (not staff, not the owner), with a table test
over member · staff only · staff and member · owner only · owner and member · removed ·
another gym, against: counts as a seat · gets the gym's member features · is in the
marks. The fraud itself is a route test: appointing five members as staff frees no
seat.

**The owner's automatic free membership ends.** Creating an organisation asks "Do you
train here too?" and a yes is an ordinary seat. `gym_members.complimentary` stays a
column and is written `false` from now on (production starts empty, RULINGS
2026-07-13; its other readers were the per-code join counts, which go in 10.6).

**Out of 4c (built 2026-10-01).**

- **One count of places, every live membership**: `claimSeat`'s `paidPlacesUsed` (and Put back's `placesFree`), billing's `seatsUsed` (a smaller size's day), `listOrgsForUser`'s meter, the import preview's `seat.liveMembers`; the roster's `takesSeat` is always true. An old `complimentary` row counts like any other.
- **The marks are a separate flag**, `inMarks` (was `seatCounted`): not staff, not complimentary. The leavers, Remove all, "Not on your list", a record's Remove and the large-change guards read it, so an export of customers never takes the owner's or a trainer's app.
- **"Do you train here too?"** on Create your organisation (`trainsHere`, required, nothing picked; a personal trainer reads "Do you train with the app yourself too?"). Yes writes the owner's membership with no code, the answer's time as its consent, `complimentary = false`; no writes none. `gyms.owner_included_as_member` is no longer read. An owner who said no adds themselves on Members and is invited like anyone.
- The screens: the owner's and staff's panels on In the app say their place counts in the plan; Members → Staff says "Uses the member app here, which takes one of your places" or "Uses the console only, which is free"; Settings' Staff card says "Who can help you run this gym. Staff use the console free. Using the member app here takes one of your places." (it said staff never use a seat). The Overview's note under a share nobody counted in says "People who came but have since left the gym, or hold a free place…" (it called the owner's place free). The Overview's "joined" leaves the owner out by role, and "(you)" is said of the viewer's own seat by identity.
- The Overview's populations (adoption, regulars, slipping away, nudge, cheer) are unchanged: live members not complimentary, so an owner who trains here is among them, as staff who train already were.
- Tests: `orgs.seats.test.ts` — the worst thing (the owner and a trainer take a place and Remove all of "not on any list" takes only the customer), the fraud (five members made staff free no place; the next person is told the gym is full), the question, and the table over member · staff only · staff and member · owner only · owner and member · removed · another gym's member against place · member features · marks. Breaks, each red: marks taking staff in, the door's count skipping staff, the roster calling staff free.
- Cost at full size (2026-10-01, mains, 2,592 MHz, local database; `.cost/cost-4c.ts`), a gym of 10,001 members with 100 staff, 12 runs: the door's count 5 ms, billing's 6 ms, the meter 32 ms, a page of 100 on In the app 48 ms, the server answering nobody at most 3.5 ms for each. "Not on any list you have imported" took 2.2 s median (busy 8 ms, worst 39 ms) and took 1.6 s (busy 10 ms, worst 32 ms) on the code before 4c, measured the same way the same day: slow at that size already, not made so here.

### 10.5 One phone at a time (with the phone app's sign-in, ROADMAP Stage 5)

`refresh_tokens` gains `client` (`web` · `phone`, existing rows `web`) and a nullable
`revoked_reason`. A successful PHONE sign-in, in its own transaction and under the
user's row lock, revokes every other live `phone` family of that person with the
reason `signed_in_elsewhere` — a reason of its own, so an ordinary second sign-in never
reads as a stolen token in the audit trail (`revokeAllRefreshTokens`'s three callers
are all security events). The old phone's next refresh is a 401 that names it, and the
app says "You were signed out because your account was signed in on another phone",
with Sign in again. `web` families are never touched, so an owner keeps the console
open while training. Nothing has to be done on the old phone first. Left to Stage 5's
sync design: workouts the old phone had not yet sent are kept for the same account's
next sign-in and wiped for any other account's. The `client` word comes from the app's
own request; proving it (Play Integrity, App Attest) is after launch — what it guards is
a shared login, not a secret.

**Built in 12a (2026-10-13):** migration `0105`. `POST /v1/auth/code/verify` with
`client: "phone"` answers `{ user, isNewAccount, tokens }` and sets no cookie.
`POST /v1/auth/refresh` and `/logout` with `{ refreshToken }` in the body are the
phone's: refresh answers `{ tokens }`. A token is taken only the way its sign-in was
made (a phone's from the body, a browser's from its cookie); the other way ends
nothing, a plain 401 on refresh. The phone's way is refused (400) to any request that
carries an `Origin`, as every browser's does, so no script in a page is ever handed a
token. A phone's refresh sent again, its reply lost, is answered with a new token and
its unreceived successor is ended, for as long as that successor was never used and the
token is inside its own life: no clock (12b-i's review, 2026-10-14: a reply lost in a
lift and the app opened the next day signed the person out after 60 seconds). Once the
successor has been used, the same token again is reuse and ends the sign-in; a thief
answered with an old token is ended, with the whole sign-in, by the phone's own next
refresh. The old phone's 401 is `signed_in_elsewhere`
(`SIGNED_IN_ELSEWHERE` in `@app/shared`). Its access token lasts out its fifteen
minutes, as a signed-out browser's does. Google on the phone is 12d.

### 10.6 Join codes switched off (3c) — built LAST in this section

So that no build exists in which nobody can join. **Server:** `POST /v1/orgs/join`, the
applications routes and the five code routes answer `410` `join_codes_retired` behind
one switch; handlers, tables and their suites stay, the suites running with the switch
on so the code does not rot unseen; creating an organisation mints no code; the
waiting room's sweep, reminders and nudge stop in the worker. **Console:** the code
cards on Overview and the "your gym is ready" code become "Bring your members in"
(the member list); the applications queue on Members goes off; `codes.invite` and
`codes.manage` stay in the privilege vocabulary (stored snapshots and the table's
CHECK name them) and gate nothing reachable. **Member web — the least that keeps it
true, since it is to be deleted:** `/org/join` becomes the invitations page, so an old
poster link lands somewhere honest; the code box in Settings → Gym and setup's "Your
code" screen give way to the invitations list of 10.2 (setup is eleven screens); the
carried code (`CarryJoinCode`, `landingRoute.js`, the sign-in page's "Sign in to use
your code", the Google return) leaves the sign-in routing. **Tests:** every retired
route answers 410 to a member, staff and a stranger; no screen draws a code box; an
old link lands on the invitations page; sign-in no longer reads the kept code.

### 10.7 Order, and the two extra passes

3a-iv → 3b-i → 3b-ii → 5a → 5b → 4a → 4c → 3c. "Getting in" is ONE feature for
CLAUDE.md §6: the hostile-security pass and the data-integrity pass run once over all
of it (3a-i to 3c, 4a, 4c) after 3c, each in a fresh chat, before any gym uses it.

### 10.8 Asked again in the planning document, and already built (9.7)

The same file uploaded twice writes nothing. A person whose details changed is updated
in place, never doubled — matched by email, else by phone. A person missing from a
whole-list upload is flagged for staff and never removed by the upload. A walk-in
added at the desk on the 22nd is matched by his email when the file of the 25th holds
him; if that file is the whole list and does not hold him, he is flagged, not removed.

### 10.9 Where the facts came from (read 2026-09-21)

PushPress help: "How can I invite new members and share access to the PushPress
Members app?" and "PushPress Login Overview for Admins, Coaches, and Members" · ABC
Trainerize help: "How To Add Clients" · Gymdesk docs: "Gym Staff", and its pricing
page (active members, unlimited staff accounts). Read in the code that day:
`orgs/repo.ts` `claimSeat` and `addStaff`, `entitlements/repo.ts`, `db/schema/
identity.ts` `refresh_tokens`, `orgs/routes.ts`, and the fifteen web places that show
or take a join code. No source was found for a gym app that limits an account to one
device; the one-phone rule follows apps that fight shared accounts (WhatsApp).

### 10.10 A gym's waiver, signed in the app (3e)

*(ADDED 2026-10-13 with 3e-i, as built. RULINGS 2026-10-08. 3e-ii, as built 2026-10-14:
signing at the desk, "Waiver not signed" in Members' Filter, and the desk's choice for
somebody who has not signed — at the end of this section.)*

**The worst thing it could do to a real person:** show somebody as having signed words
they never saw, or put a signature on a relative when a family shares one email address.

- **The words are the gym's, never ours.** Settings has a **Waiver** box (`org.manage`): the
  owner writes or pastes the waiver, up to 30,000 characters, kept as plain text with its
  line breaks. The app does not write, check or change it.
- **Every wording is kept and numbered** (`gym_waivers`, migration `0103`). The gym's
  waiver today is its highest version, unless the gym has stopped using it. Saving the same
  words again makes no new version; saving changed words makes the next one.
- **A signature names the wording the person was shown** (`gym_waiver_signatures`: the
  wording, the app account, the name they typed, the time; one per person per wording).
  The screen sends the wording's id back with the typed name. If the gym has saved new
  words or stopped since, nothing is written and the person is told (`409 waiver_changed`,
  `409 waiver_not_in_use`) and shown the words as they are now.
- **A changed waiver asks everybody again.** The earlier signatures stay with the words
  they were given for. Before Save the box says how many people will be asked ("again"
  only where somebody has signed the words in use). Somebody who signed these words, was
  removed and joins again keeps that one signature.
- **Join** (10.2): where the gym has a waiver, the Join screen shows it in full under "What
  {gym} can see", with a box for the person's full name and a tick; Join waits for both.
  `POST …/invitations/:id/accept` takes `{ waiver: { id, name, signer } }` and writes the
  signature in the membership's own transaction, under the gym's lock, which Save also
  takes. With no signature it joins nobody (`409 waiver_needed`). A gym with no waiver is
  joined on the one tap, as before.
- **Under 18 a parent or guardian signs on the phone** (14e-ii-b; Kd, `rulings/2026-12-17-14e-ii.md`,
  as PushPress does): at Join and on the Gym tab, by the rule the business's agreements use
  (their own date of birth on their day or the business's, a business's list, or the one record
  at the address), the screen shows "As you're under 18, your parent or guardian signs this for
  you.", "Parent or guardian's full name" (the phone's saved name is not offered) and "I'm their
  parent or guardian and I agree to this waiver for them."; it sends `signer: "guardian"` and
  the signature keeps it (`gym_waiver_signatures.signer`, `0287`). Their own signature is refused
  (`409 guardian_needed`), and so is a parent's for somebody 18 or over (`409 person_signs`); the
  screen then shows the right box with the name emptied. A phone built before 14e-ii-b sends no
  `signer`: under 18 that joins and keeps nothing, so the waiver is still to sign on the Gym tab
  or at the front desk, which stays a second way. The person's page says "Waiver signed on {day}
  by {name}, parent or guardian", as the desk does.
- **People already in the app** are asked on their gym's card in My Gyms: "Read and sign",
  the words, the name, the tick, Sign. `GET /v1/orgs/:gymId/waiver/mine` and
  `POST /v1/orgs/:gymId/waiver/sign`, for a live member only; anybody else reads 404.
- **Whose signature it is.** A signature is the app account's. A person's page lists it
  under each person in the app that the page already lists ("Waiver signed on 13 October
  2026 as Luis Reyes" or "Waiver not signed"), by the rule that says whose record a person
  is (§18.4). The state is a coloured label: green "Waiver signed", amber "Waiver not
  signed". **On an email a family shares, no record is ever said to have signed:** the
  label is plain, "Signed as Luis Reyes", followed by "This email address is shared, so we
  can't tell which of them signed." (round one, High-1). A record with nobody in the app
  reads "Not signed. {name} signs your waiver when they join in the app." The day is the
  gym's own calendar day, on the person's page and on My Gyms.
- **What a name is:** two letters or digits at least, counted as people count them (one
  letter outside the basic plane is one). Controls, the zero-width space, direction marks
  and overrides, and the letters a screen draws as a blank, are dropped, so a name is never
  blank on a page or drawn backwards; the
  two zero-width joiners stay, since some names are spelled with them. The gym's words
  lose only what a database refuses (controls other than a tab and a new line).
- **Stop using this waiver** asks first, naming who changes and what is kept. Stopped,
  nobody is asked and nothing can be signed; the words and signatures are kept, and saving
  the same words starts it again with them.
- **Not built here:** no drawn signature, and no IP address kept.
- **Privacy.** A person's "download my data" holds each waiver they signed with its words.
  A signature is kept with the gym after the person's account is deleted, on the consent
  log's footing: it is the gym's proof. **It is removed six years after the account is
  deleted** (Kd, `rulings/2026-10-13-3e-i.md`; the consent log's own six years), by the
  nightly purge's own step beside the consent log's (3e-iii,
  `privacy/repo.ts` `deleteExpiredWaiverSignatures`).
- **Limits:** staff reads 300 an hour a person (900 an address), saves and stops 30 (90);
  a member's read 120 (6,000 an address, a gym's wi-fi), signing 10 (600).
- **Cost at full size** (2026-10-13, mains, 3,294 MHz, local database, a waiver of 29,990
  characters, one gym of 2,000 with 1,200 in the app beside 19 of 200; 20 runs, medians;
  `tools/measure-waiver-cost.ts`): Settings' box 7.2 ms, thread busy 1.4 ms; all 20 gyms at
  one moment 35.0 ms, busy 23.8 ms · what a person's page reads more, 4.0 ms · a member's
  read 7.6 ms; 20 at one moment 28.8 ms, busy 16.5 ms · a signature 15.7 ms; 20 at one
  moment 50.2 ms, busy 35.0 ms · Save with changed words 21.9 ms. Longest stall anywhere
  5.1 ms. Join's own added read and write were not timed.
- **Where the facts came from** (read 2026-10-13, the vendors' own help pages): Mindbody,
  "How to set up and manage liability waivers" and "How to reset liability waiver statuses
  and prompt clients to accept new terms" (a tick box; the gym resets people after a
  change) · PushPress, "Digital documents overview" (Signed or Unsigned per member) ·
  Gymdesk, "Document Management" and "Gym Liability Waiver" (a dated record; re-signed when
  the terms change).

**Signed at the desk, and who has not signed, as built (3e-ii; 2026-10-14; `rulings/2026-10-14-3e-ii.md`).**
*The worst thing it could do to a real person: show somebody as signed who did not sign —
a signature on the wrong record, on words they were not shown, or a child's own.*
- **A desk signature is a record's, never an app account's** (`gym_waiver_desk_signatures`,
  migration `0106`: the wording, the record, `signer` `person` or `guardian`, the name
  typed, the staff member who opened the screen, the time; one per record per wording). It
  never signs the person's app: somebody in the app still signs there, so a family on one
  email is never marked signed by a relative. **The app keeps asking somebody who signed at
  the desk** until they sign in the app too; that is on purpose, not a fault. Their page's
  App card says "Signed at the desk · not signed in the app yet", never "Waiver not signed"
  (round one, High-1).
- **A person's page** (`members.confirm`), on a current record of a gym with a waiver in use,
  shows a **Waiver** card unless the person the record certainly is signed in the app:
  "Waiver signed at the desk on 14 October 2026 as Ben Stone" (or "by Ana Reyes, parent or
  guardian"), or "Waiver not signed" with **Sign waiver**. The box opens under it: "Hand this
  screen to {name}. They read the waiver and sign it themselves.", the gym's words, the
  name, the tick, Sign and Cancel. Done, the card says "Signed. {name}'s waiver is kept with
  their record."
- **Under 18** by the record's date of birth on the gym's own day (`isUnder18`; born 29
  February, 18 on 1 March of a year with no 29th): only a parent or guardian signs, and the
  server refuses the person (`409 guardian_needed`); a record that says 18 or over is
  signed by the person only (`409 person_signs`). With no date of birth the box asks "Who
  is signing?"; nothing is shown to sign until it is answered, and a change of who signs
  empties the name typed.
- **"Or in the app"** is said only where somebody in the app whose signature would sign this
  record is on it: with only a shared family email, the card says "{name} can sign it here
  at the desk." (round one, High-2).
- `GET` and `POST /v1/orgs/:gymId/member-list/entries/:entryId/waiver[/sign]` take
  `{ waiverId, signer, name }`. One statement writes it, only while that wording is the
  gym's newest in use, the record is on the list and its date of birth is the one checked;
  otherwise `409 waiver_changed` / `waiver_not_in_use` or `404 person_not_found`, and
  nothing is written. Twice is once. Two records joined: the kept one takes the other's
  desk signatures it has none of; a record deleted for good lets go of its signature, which
  stays as the gym's proof with the day the record was deleted (`record_deleted_at`,
  `0108`), and the purge removes it six years after that day (Kd,
  `rulings/2026-10-14-3e-ii.md`; 3e-iii). A gym's whole list deleted with the gym
  (`deleteListForGym`) is the same. A record cannot be deleted any other way while a
  signature points at it (the link is checked when the change is saved), and a signature
  with neither a record nor a day is refused, so none is ever kept for ever by mistake.
- **Who has signed, by record** (`waiver/signed.ts`, one rule): a desk signature of the
  wording in use, or an app signature by the person the record certainly is (§18.4). An app
  signature on a shared family email signs no record. Members' Filter shows **Waiver not
  signed** with its count while the gym has a waiver in use (`?waiver=not_signed`; Select
  all means the same people; a current member's word, so a page of past members is not
  narrowed by it); Settings' Waiver box adds "and N at the desk".
- **The desk's third choice** (§12.4): **Someone who has not signed your waiver**, Check them
  in (the start) or Send them to staff, by the same rule. With no waiver in use it stops
  nobody, and the box says so with **Set up your waiver**, which opens the Waiver box.
  **A family on one email:** its records read not signed, so their key tags and staff's
  search send them to staff and Settings counts them; the pass of the account that signed
  is let in, since that signature is the account's own.
- **Limits:** the desk's read 300 an hour a person (900 an address), signing 60 (180).
- **Cost at full size** (2026-10-14, mains, 3,294 MHz; one gym of 2,000 with 1,200 in the
  app beside 19 of 200; 20 runs, medians; `tools/measure-waiver-cost.ts`,
  `tools/measure-checkin-rules-cost.ts`): who has signed, by record, 29.6 ms, thread busy
  11.0 ms · the list's numbers 42.2 ms, busy 25.4 ms · a page of Waiver not signed 45.3 ms,
  busy 12.7 ms (a page with no filter 46.2 ms, busy 13.5 ms); all 20 gyms at one moment
  189.0 ms, busy 147.8 ms (no filter 164.1 ms, busy 126.1 ms) · the desk's box 9.5 ms, busy
  1.8 ms; signing 18.2 ms, busy 2.9 ms · a key tag with the waiver choice on 72.4 ms, busy
  11.3 ms; one at each of 20 gyms 312.4 ms, busy 201.1 ms · the Settings box with it 61.7 ms,
  busy 29.0 ms; 20 gyms 211.2 ms, busy 178.4 ms. Longest stall 19.9 ms.

---

## 11. The member record — what is kept from a gym's file

*(ADDED 2026-09-21, the same planning chat: Part 2 of Kd's planning document, agreed
that day — RULINGS 2026-09-21. A frame; each card's plan settles the rest. It reverses
9.2 rule 7 and amends 9.1, 9.5 to 9.7 and 9.11; where they differ, this wins. Opus
xhigh: uploads, other people's data, and rules that decide whose column is whose.)*

**The worst thing this section could do to a real person:** leave their bank card
number or a medical note in our database — or keep somebody ELSE's address (an
emergency contact's, a parent's) as the member's own. The first tests written: a
card-shaped number is dropped from ANY column; nothing of a never-keep column reaches
the database, a log line or Sentry; a contact who is not the member can never become
the member's email or phone (9.5's structural rule, carried to every new field). The
cases come from outside the code — real exports' headings, real products' templates —
and include words no list holds ("PIN code" is a postcode in India and a door PIN
elsewhere).

### 11.1 What a record holds

**Standard fields** — typed columns the app reads: name · email · phone · member
number · status (the gym's word) · **membership type** (the gym's word: "Gold",
"Student 12 months") · **joined on** (date) · **ends or renews on** (date, with which
of the two its heading said, so a screen can say "Renews 3 Oct" or "Ends 3 Oct"; a file
with both keeps the second as an extra field) · **payment status** (the gym's word:
"Paid", "Overdue") · **date of birth**. It is the core of Gymdesk's own import list
(read 2026-09-21: name, date of birth, gender, status, member type, join date,
cancellation date, phones, emails, address, check-in code, notes, emergency contacts,
custom fields).

**Extra fields** — every other column, kept as TEXT under the gym's own heading: a
small catalogue per gym (`gym_member_list_fields`: key, the label as the gym wrote it,
order) and one JSON document on the entry. At most 40 a gym; a cell is cut at 500
characters and the preview says how many were. Shown on the person's page; searched
with the rest; not filter chips in the first build. A second email or phone is an
extra field and is NEVER invited or matched on.

**Words stay the gym's.** Status, membership type and payment status are compared with
case and spaces folded and shown in the file's own first spelling (9.7), each with its
chips and counts, each capped as the status chips are. A payment status is never read
as a membership status (9.5), and no status is ever worked out from a date (9.11).

**Records outlive the list.** *(The chat's design call, put to Kd with Part 3 and
agreed: RULINGS 2026-09-21.)* A
management app's member record is durable: a person who leaves a whole-list upload, or
is taken off by hand, is marked **former** with the date — not deleted, as 9.2 rule 2
had it — so visits, reports and a returning member's history survive, which is how
every product read that day keeps its ex-members. A former record admits nobody
(10.2), is never invited, is filtered out by default, and the gym can delete it for
good.

### 11.2 Never kept

Decided by what the CELLS are wherever a check exists, and by the heading only as the
backstop (CLAUDE.md §4, "the worst thing"):

| Class | Found by |
|---|---|
| Payment card numbers | 13 to 19 digits (spaces and dashes allowed) that pass the card check digit — in ANY column; the cell is dropped, and a column that is mostly such cells is dropped whole |
| Bank account details | an IBAN by its own check digits; account, routing, sort-code and IFSC columns by heading |
| Government ID numbers | the shapes that have one (US SSN, Canada's SIN with its check digit, India's Aadhaar with its check digit and PAN, the UK's NI number); passport and licence columns by heading |
| Passwords, PINs, door codes | by heading — and "PIN code", "Pincode", "Postal" are an ADDRESS, the table test says so |
| Medical and health notes | by heading (medical, health, injury, condition, allergy, medication, PAR-Q, disability, doctor …) |

A never-keep column is named in the preview with its reason ("not kept: looks like
bank card numbers") and cannot be switched back on. Its cells are dropped in the parse
worker, before any row crosses to the request thread, and never appear in a staged
upload, a log line, an error or Sentry. The same rules run on what staff TYPE: a
card-shaped number typed into any field is refused. A free-text "Notes" column is
kept — what staff wrote there is the gym's own, which the gym's promise and the
data-processing agreement cover (ROADMAP Stage 4 item 3); for the lawyer.

### 11.3 Reading the new fields (extends 9.5)

Heading words from real products' files, confirmed by the cells: a date column is one
whose cells read as dates; a membership type has few distinct words and is not the
status; a payment status holds payment words. **Dates:** a typed Excel date is taken
as it is; text is read ISO first; day-first or month-first is settled PER COLUMN by
any cell whose first or second part is over 12, else by the gym's country, and the
preview says "We read 03/04/2026 as 3 April 2026" with a switch to flip the column. A
cell that is no date is left empty and counted, never guessed. Staff can change any
guess or choose "don't keep"; the choice is remembered by the heading fingerprint
(3a-ii).

### 11.4 The reconcile rule over the wider row (extends 9.7)

Who is the same person: see "Out of 3a-vi" below (RULINGS 2026-09-24). "Changed" is any kept field
that differs, and the preview counts the changes field by field. Each entry remembers
WHICH fields staff edited by hand since the last upload (names, never values); an
upload that would overwrite one lists them and needs a tick on that request, as the
wrong-file guard does; after the tick the file wins. "Gone" marks the record former
(11.1) instead of deleting it, and a returning person is the same record again.

**Out of 3a-vi (built 2026-09-25).** `samePerson.ts`, `matchRows`: pure, one row to one record at most, called by `reconcile`.

- **The order, each step over the whole file before the next.** (1) Every carried field equal. (2) The same name (its words in any order, so "Shah, Priya" is Priya Shah) and the same member number, else email, else phone — a different member number does not part them (Mindbody staff edit a client ID, "SOK1234" → "XSOK1234"), nor a different email on a phone match (a new address). (3) A whole-list upload only: a different name on an email that exactly one record of the list holds and one remaining row brings (a corrected spelling, a married name). Current records are offered before former ones. Round one of the review (4 Highs) moved the rule to this shape: a same-name match anywhere in the file now comes before any rename.
- **Never one person**: a different name on a member number (GymMaster hands a key fob's number to the next member) or on a phone (a family landline), whatever else is missing; a different name on an email two records share; any different name in an upload that adds people ("Keep them"), where a record missing from the file has not left; a different date of birth on an email or phone match; a different member number on a rename. A split costs a former record the gym can join (§11.6); a wrong join puts one person's details on another's record.
- **The only cases that still join a different name** (RULINGS 2026-09-25, (3)): in a whole-list upload, a row whose email one record holds, when no other row matched that record — a corrected spelling, a married name, and, with no date-of-birth column, a parent who left and a child new on that parent's lone email ("name 1" on Review). A spelling corrected on a phone-only record, or on a shared family email, is a new record beside a former one.
- **The record keeps its id**; its name, address, phone and member number are written where the file carries that column (a field the file has no column for is kept), and its key is rebuilt from what is written. The update finds it by its old key. No two records can end with one key: a row whose carried fields equal a record's is matched to it in the first step.
- **The four identity fields are hand-edit marks too** (§11.6), so a phone staff corrected is asked about before a file writes over it.
- **Not changed here:** app members are still matched to the list by their proved email or stated phone (ROADMAP 3a-vi-b, below).

**Out of 3a-vi-b (built 2026-09-25; RULINGS 2026-09-25).** A member who joined by invitation is matched to the record that invitation was for (`gym_members.entry_id`), before their email or phone, everywhere "on your list" is decided: the upload's preview and confirm (`reconcile`'s `onListOf`), the one read behind the list, Remove all, the person's page and Invite (`membersAgainstList`, the joined record first and the contact channels only for a member with none), the roster's "On your list as …" (a current record only), and the staff stamp. So the gym's software changing their email keeps them on the list, and their row reads "in the app" so Invite does not email the new address; and when their own record comes off they are off the list, even while a relative's record on the same address stays. A member with no joined record (a code, a family address at the time, a deleted record) is matched by email, then phone, as before. "Put on the list" for a member whose joined record is former brings that record back rather than making a second. A staged upload's groups remember each row's record id (`entryId`), so a second look at a preview gives the same answer. Known edge, by 3a-vi's rule (3): another name on the member's lone old address is read as their record renamed, and the member follows it; the roster's name check then said "Check this is them" (until 2026-09-28: names are no longer compared). **On Members (RULINGS 2026-09-25)**, a paid-place member the list does not hold, once the gym has a list, has an amber edge, "Not on your list" with why (their record taken off on a day · was on an earlier list · never on a list the gym imported), the name on a current record holding their address, and "Put back on list" / "Add to list" (5b's "Put on the list", brought forward); only for staff with `members.confirm` (`orgMember.offList`). No migration, no new package.
- **Measured** (2026-09-25, mains, 2,592 MHz): 5a's second month on the real server reads 3 new · 2 missing · phone 2, email 1, name 1, status 4 (was 7 new, 6 missing); the same 20 people as "Surname, First" read 20 updated (was 20 new, 20 missing). At 10,000 people and 2,000 members, a month where every phone changed: confirm's bystander worst 2,909 ms, preview's 641 ms; the same status-only month on master 2,841 ms and 439 ms, on this job 2,920 ms and 559 ms (run-to-run noise is larger). At 200 people, every phone changed: confirm 134 ms, preview 57 ms.

### 11.5 Filters and Invite

`GET …/entries` filters by status, membership type, payment status (each a list of the
gym's words), in the app or not, invitation state, current or former, and search. The
Invite call (9.12) takes the same filter in place of `statuses`, with the version and
the count the person saw.

### 11.6 One person's page, and editing by hand (3a-iv)

`GET …/entries/:entryId` — every kept field, the extra fields, the invitation's state
and, for somebody in the app, only what §2.4 lets a gym see (last active, streak,
visits). `PATCH` changes any field under the never-keep rules; "Add member" is the
same form with **Add** and **Add and invite**. The audit row holds the NAMES of the
fields that changed, never their values. The member app never shows a gym's notes.

**Out of 3a-iv (built 2026-09-23).**

- Routes beside §9.9's: `GET /entries/:entryId` (the page) · `DELETE /entries/:entryId` takes a person off, their record becomes former · `POST /entries/:entryId/restore` puts it back · `DELETE /former/:entryId` deletes a former record for good (a current one: 409 `not_former`) · `POST /entries/:entryId/merge { keepEntryId }` joins two records (RULINGS 2026-09-23) · `GET /unlisted?group=` lists who "Remove all" would remove, with the version, count and digest the removal sends back.
- **"Remove all" sends a digest as well as the version and count.** A count still matches when one member leaves and another joins between the look and the press; the digest fingerprints the set (gym, group, user ids), so nobody is removed whom staff were not shown. The set is §9.7's marks from `membersAgainstNewList`, the preview's own function; only paid seats are marked, so the owner, staff and free places are never in it. The guard (§9.8) measures against the gym's paid-seat members.
- A typed field is tidied, then goes through the file's own rule for it (sign-in's email rule, the phone reader with the gym's country, the member-number rule, the card rule); one that cannot be kept refuses the whole change with the server's sentence, and a card number typed into any field is refused (§11.2). A digit group straight after a "+" that can begin a phone number — a 1–3 digit country code, or a whole 7–15 digit number — never begins a card, in typed fields and in a file's cells alike, since +49151… mobiles with no spaces pass Luhn about one time in ten; any other group, and everything after that one, is scanned, so a card joined on after a phone or glued to a "+" is still found. The phone box always asks the card rule with an issuer prefix (never true of a number starting 0 or 00), and skips the check-digit-only rule for a number valid for its country and for digits starting 0, which no card does: 0049, 0044 and 0091 numbers pass that one about one time in ten. Digits typed with neither "+" nor a leading 0, such as 4915100000400, are still refused when shaped like a card; they would have been read as a different number anyway.
- Hand-edit marks (§11.4) are set by a change, never by an add, and only on the fields an upload can write over. Changing a name, address, phone or member number moves the identity key; one that lands on another record's key answers 409 `already_on_list` with that record's id, or `former_record` when that record is a former one.
- **A change or a join never silently takes an app member off the list.** If, after it, a member the record reached is reached by no current record, the transaction is undone and the answer is 409 `leaves_list` with how many, unless the request carries `acknowledgeLeavesList`. A join keeps the kept record's own address and phone (RULINGS 2026-09-23), so keeping the other record is the usual answer.
- "Remove all" sent again with the same numbers (a retry, or the second of two staff) answers 200 `alreadyRemoved: true` with what the first press removed: the summary audit row keeps the set's digest for a day. Only when the set shown is no longer the set now; the same set with a moved version is `list_changed`.
- A gym's first typed person creates its list, so from then on its app members carry §9.7's marks; "no marks" holds only while a gym has no list at all.
- The page shows, for an app member, when they joined and their visits during this membership. "Last active" and the streak wait for 1a's active day; the invitation's state and "Add and invite" arrive with 3b-i.
- Every write bumps the list's version under the gym's row lock (creating the list for a gym whose first change is typed), so a preview staged before it cannot be confirmed, and stamps `last_listed_at` on the members the record reached, so a member whose record is taken off reads "no longer listed".
- No table points at a record yet, so a join and a delete move nothing; a test fails the day a migration adds a foreign key to one, and that job makes the join move those rows and drives it.
- **Cost at full size** (2026-09-23, after round one's fixes; mains and 2,592 MHz checked before and after every run; a bystander's worst wait, three runs each): 20 gyms of 200 — the page 6–9 ms, one write 38–62 ms (one spike of 126 ms; the commit alone is 24–33 ms on this machine's disk), the Remove all page 14–25 ms, removing 100 members 60–78 ms. The cap, 10,000 entries · 2,000 members — the page 8–9 ms, one write 47–95 ms (one spike of 150 ms), the Remove all page 169–249 ms, removing 1,000 members 329–389 ms. Before the fixes, four runs at the cap gave the page 169–212 ms with one 1,920 ms stall that never repeated, and the removal 305–562 ms; the reviewer's one run measured 315 ms and 615 ms.

### 11.7 Moving from other software

A step before the upload, "Which software are you leaving?": that product's own export
steps in plain words, and a preset that pre-fills the column matching. A preset is
DATA in `packages/shared`, built only from a real export or the vendor's published
template or help page, and cites it; no preset means the ordinary guess. The whole
move is self-serve, as Gymdesk's is. What a file does not bring, and the screen says
so: saved cards (they move between payment companies — Part 5), attendance history (a
later import), documents and photos.

*(5c, 2026-10-01; RULINGS that day.)* Built as "Which software is your list in?" above the
upload, since the same Import serves a gym keeping its software: Glofox, Gym Insight,
Gymdesk, GymMaster, Mindbody, TeamUp, WellnessLiving and Wodify, each with its own help
page's steps and a link to it, plus "My own spreadsheet" and "Other software". No
vendor publishes its export's headings, so no product has a preset yet: a product's
preset is added with the first real file from it. Zen Planner, PushPress, Virtuagym,
ClubRight, Clubworx, Arketa, Exercise.com, Magicline, Momence, FitnessForce and Wellyx
are left off until their own page gives the steps (theirs were unreachable, showed no
whole-list export, or the steps were only on another company's page). The choice changes nothing the upload sends.

### 11.8 Cost at full size, and cards

Measured again at 10,000 people × 30 kept columns: the staged document's size, the
preview, a page, the confirm, a bystander's longest wait — into 9.9's table. Cards,
built BEFORE 3a-iv so that card is written once: **3a-v-a** reading the wider row (the
new fields, dates, the never-keep rules — no database) · **3a-v-b** keeping it (one
migration, the reconcile rule over the wider row, former records, the filters). The
screens (5a, 5b) then carry the column matching with "don't keep", the person's page
and the chips.

**Out of 3a-v-b (built 2026-09-22).** Migration `0037`, forward-only: nine columns on an entry and the gym's own catalogue, `gym_member_list_fields`. Everything §11.1, §11.4 and §11.5 describe is now written and read. What building it settled:

- **Nobody is deleted, and the unique key makes a return free.** A confirm marks the people a file no longer holds with `former_at` instead of deleting them, and `(gym_id, identity_key)` already covered a former row — so the upload that holds somebody again REVIVES that very row, keeping its id and everything that will hang off it (visits, reports). A revived person is `new` to the list as it stands, which is what staff are deciding about, and `returning` says how many of the new are not new to the gym. A record that is already former is in no `gone`: marking it again would write a fresh date over the day the person really left and would put them in the wrong-file guard's numbers for every upload for ever, which is the mistake `leaving` avoids on the members' side.
- **A former record is off the list, in four places.** The rule measures every count, every match and every `gone` against the CURRENT records (one `filter`, not a condition each reader remembers); `membersAgainstList` carries `former_at IS NULL` in both of its channels, so a member matched to somebody the gym took off cannot read "on your list"; the chips and the whole-list counts read the current rows; and a page is cut from them unless `records=former|all` asks otherwise. `former` is its own number on the view and is part of no other, because `canBeInvited` is what 3b's Invite button acts on.
- **"Changed" is a list of fields, and a field the file does not carry is left alone.** This reverses what 3a-iii-b did with the status word: a file with no status column used to empty every status the gym had. A whole-list upload is the gym's list of PEOPLE as of today, not a statement that the columns its report omits are now blank; the columns a file legitimately omits are often the ones §11.2 refuses to keep. The `carries` flags are booleans inside a CASE in the one UPDATE, never a SET list built as text. The gym's own columns are MERGED with `||` for the same reason: a key the file carries is written, blank cell and all; a key it does not mention stays.
- **The breakdown is counted per field.** "412 changed" could be 412 corrected phone numbers or 412 dates read the wrong way round off one badly-ordered column, which is the mistake §11.3's date switch exists to catch. `endsOnKind` rides with `endsOn` rather than becoming a field of its own: a heading that went from "Expiry Date" to "Renewal Date" IS a change worth writing, and it is a property of a column, not a field staff would recognise.
- **The hand-edit tick is a second question, not a second reason for the first.** "More of your list would come off than we apply without asking" is about the FILE being wrong; "this would replace corrections your own staff typed in" is about the file being right and somebody's work being lost anyway. Two ticks, both belonging to the request and never stored, both refusing before the first write. The refusal carries a COUNT and field NAMES in plain English (`MEMBER_LIST_FIELD_WORDS`, or the gym's own heading for one of its columns) — never a value and never a person. Only the marks the file really overwrote are cleared: a mark on a field it left alone, or agrees with, is owed the same question next month. The screen that SETS a mark is 3a-iv's; this card writes the column, the rule, the tick and the clearing, so that card is written once.
- **The catalogue has its own ceiling, separate from the file's.** One upload is capped at 40 of the gym's columns by the reader; the catalogue is not replaced by an upload, so without a cap of its own a gym uploading differently-shaped exports would accumulate fields without limit — an unbounded document on every one of its people. It is applied in `growFields` (pure, so the preview and the confirm ask the same question of the same data) and the preview says so in the server's own words (`gym_fields_full`), which is a DIFFERENT sentence from `extra_columns_left_out`: that one is about this file being too wide and moving a column left fixes it, this one is about the gym being full and moving anything changes nothing. A CHECK cannot hold the ceiling — counting a jsonb object's keys needs a set-returning function and a CHECK may hold no subquery — so the documents are only ever written from what the catalogue returns.
- **§11.2 runs again where the confirm writes.** The reader drops a card-shaped cell before any row crosses to the request thread, which is where the rule belongs; but a staged upload lives an hour as a document in the database, outlives a deploy that tightens a rule and can be reached by a hand-run statement, and the confirm reads it back and writes it out. So every cell and every word about to be written is asked the card question again. A card-shaped cell is dropped and counted, never refused: a gym must not be left unable to load its own list because one value in ten thousand passes a check digit. The key is still written, empty: leaving it out would let the `||` merge keep the very cell the write was dropping. Only the CARD check is asked of one cell, which 3a-v-a measured rather than assumed: 7,269 of 100,000 made-up twelve-digit numbers pass Aadhaar's Verhoeff check, so asking the ID shapes per cell would throw away a gym's own member numbers.
- **A card number written inside a cell is replaced with `[card number removed]` and the rest of the cell kept** (`neverKeep.withoutCardNumbers`). A candidate must be written the way cards are — one unbroken group of 13–19 digits, or 4-4-4-4, 4-6-5, 4-6-4, 4-4-4-1 or 4-4-4-4-3 with one separator throughout (space, hyphen, dash, dot, comma, slash) — carry an issuer prefix (Visa, Mastercard, Amex, Discover, Diners, JCB, UnionPay, Maestro, RuPay) and pass Luhn; this is the length + prefix + check-digit test standard card detection uses. It runs where a raw cell becomes a kept value (the row's own columns, the sample cells, the status, membership and payment words, the name) and again at the write boundary; the member number keeps its whole-cell rule, because its whole job is to be a long number. Measured (`.cost/measure-redact.ts`, `.cost/notes-cost.ts`, on mains): 546 of 546 published test cards caught in seven written forms and six contexts; 0 of 12 ordinary cells altered in the script and 0 of 15 in the table test, among them number logs, a Luhn-valid run of four years and a Luhn-valid 4-2-2-2-3 code; 0–1 % of random number lists altered; 0.05 ms on a 500-character cell; a 200-person confirm with a 500-character number-log column 128–229 ms. The value is cut to its cap after the scrub, because the marker is longer than an unspaced card.
- **The log keeps a request's path, never its query string.** pino's stock `req` serializer writes a request's url as it arrived — the path AND the query string — on every request Fastify logs. `GET …/entries?query=ada@members.example` put a member's address in the log, and `?status=` has been on that route since 3a-iii-b; nothing drove it because the capture only ever drove the upload routes, whose values travel in a POST body. §9.9's rule is "never logged: a cell, a name, an address, a number, the body". `logSafety.ts` replaces the `req` serializer: the path is kept and the query string is not, for every route, so a new search box cannot leak by being left off a list.
- **An unnamed column is keyed among the unnamed columns** (`unnamed_N`, shown as "Column N"), not by its place in the file, so a column inserted to its left does not make the same cell a second catalogue field. **A refused confirm writes nothing, the catalogue included**: both ticks are asked before the first write, because a `return` from `sql.begin` commits. **An empty end cell has no kind**, so it never reads as changed.
- **A former record says whether its person is in the app.** `membersAgainstList` leaves former records out of both channels, so a second lateral answers that one question for the page of former records; the counts, the chips and `canBeInvited` still read the set without them.

- *(Superseded by 3a-vi, §11.4.)* **The identity rule is unchanged (§9.5), and that has a cost now that records are durable.** Who is the same person is still the name, address, phone and member number, so a gym that corrects a spelling in its own software gets a FORMER record it can tidy away and a new one beside it. It cost nothing while a list was replaced wholesale; it costs a duplicate now. Matching on the address alone instead would make two family members who share one email into one person, which is worse, and §11.4 says the matching does not change here. Recorded rather than fixed: the person's page (3a-iv) is where a gym would join two records, and this is the case to settle there.

### 11.9 Where the facts came from (read 2026-09-21)

Gymdesk docs: "Data Imports Overview" (its field list, custom member fields, the date
format choice) and "Migrating from a different provider" (the sentence on card and
bank data; self-serve import) · PushPress help: "Migration of your Members/Clients from
Another Platform into Core" (name, email, phone, plans, discounts, billing info; card
data requested between processors after the list is loaded).

---

## 12. Check-in at the front desk

*(ADDED 2026-09-21, the same planning chat: Part 3 of Kd's planning document, agreed
that day — RULINGS 2026-09-21. A frame; each card's plan settles the rest. It replaces
the member's own tap (§4 of the attendance work, RULINGS 2026-08-31 to 2026-09-03) as
the way a visit is made. Opus xhigh: other people's data, and a signed pass.)*

**The worst thing this section could do to a real person:** give a stranger a green
tick on somebody else's pass — or let whoever stands at an unattended desk tablet read
the gym's members. The first tests written: a pass that is old, used, another gym's or
another person's never checks anybody in; and a desk device's key reaches NOTHING but
the scan — not the list, not a search, not Settings.

### 12.1 The shape

The member shows, the gym reads — how PushPress and Gymdesk work (read 2026-09-21).
Three ways a visit is made, and the log says which: **pass** (the app's QR, read by a
USB scanner that types like a keyboard, or by the tablet's camera) · **key tag** (the
gym's existing barcode, which is the member number of §11) · **staff** (a signed-in
member of staff finds the person and taps Check in). The member's own tap is switched
off (12.7). Door machines and the gym's other software stay after launch (RULINGS
2026-09-17).

### 12.2 The pass

`GET /v1/orgs/:gymId/pass` (a live member of that gym) answers a short opaque string
the app draws as a QR: gym, person and a 30-second window, signed with a server secret
(HMAC-SHA256), about 60 characters so a cheap scanner reads it off a phone. The app
asks again every 30 seconds while the pass is on screen. The scan accepts the current
window and the one before it (clocks, slow hands) and each pass ONCE (a Redis key), so a screenshot or a second phone showing the same pass
gets "Show a fresh pass". A pass is used up by a visit and by nothing else: read at a
desk where its person is not a member, or when the visit could not be saved, it still
works (the two extra passes, 2026-10-03). 10 passes a minute a person. **With no signal
the phone makes the pass itself** (Stage 5 item 15c, 2026-10-28): the same layout with the
window's top bit set, signed with a key the server derives from its pass secret, the person,
the phone's sign-in and the UTC day, and never stores; the phone is given today's and
tomorrow's, so a pass made ahead lasts until tomorrow ends at most. The desk takes it only
while that sign-in is live, in the window before its own, its own and the next, sharing its
window's one use with the server's pass; one read a window early takes the desk's window too,
so a person has two windows open at most. The used-pass key lives 120 seconds. The pass is drawn as wide as the phone allows, with a quarter of the code spare
(error correction Q, the same 33 cells), so a patch of glare does not stop it reading,
and the phone's screen is kept awake while it is open (ROADMAP 16f).

### 12.3 The desk device

Settings → **Check-in devices** (`org.manage`): add one, name it ("Front desk"), and
the console shows a one-time link to open ON that tablet or computer; opening it stores
the device's key as an httpOnly cookie for the check-in page alone. `gym_checkin_
devices`: gym · name · key hash · made by · last seen · switched off at. The key
authorises exactly one call, `POST /v1/checkin/scan`, for its own gym — no list, no
search, no read of any kind — and the owner switches a device off in one tap. The page
is a big input that always holds the focus (a USB scanner types the code and presses
Enter), a camera button (`jsqr`), and the result: green with the name · grey "Show a
fresh pass" · red "Not a member of {gym}" · orange under a green tick for the gym's
own status or payment word. It shows one result at a time and clears it after a few
seconds, so the last person's name is not left on the screen. Finding a person BY NAME
is never on this page: it is staff's, in the console (12.5). The cookie holds the key
and the server's own mark on it, which opens nothing and only lets the rate limits count
a desk on its own (12.8). A device's name is its own among the gym's switched-on devices,
and a second "New link" within 10 seconds of the first is refused, so two staff pressing
together are not each shown a link of which one is dead. **A gym with no plan has its devices
paused** (Kd, 2026-10-15, `rulings/`; a gym without a live plan gets nothing, RULINGS
2026-08-28): the scan answers 409 `checkin_paused` and writes nothing, the desk shows "Check-in
is unavailable · Please see a member of staff", Settings shows each device as Paused, and the
desk works again the moment the gym has a plan. A payment that failed (`past_due`) is still a
plan.

**Sound, and the camera in poor light (ROADMAP 16f; RULINGS 2026-10-03).** Each answer
has a sound, so staff hear the desk without watching it: two rising notes for somebody
let in · the same and two lower notes when the gym's own status or payment word is
shown · one long low buzz for everything else. Only the two answers that let somebody in
are ever "let in" (a member whose record has no name included); the same pass shown again
is silent, and a pass the camera is still looking at is sent once, whatever the answer.
**Turn sound off** is on the page and the desk remembers it; turned back on it plays one
short note of its own, which is none of the three, so nobody at the desk can make it
sound like a check-in. A sound the browser cannot play at once is not played later. The camera is the backup, and Check-in devices says so: a USB
scanner that reads QR codes is the reliable way for a busy desk, and the camera reads a
pass but not a key tag. The camera is asked for a 1280 × 720 picture and reads it up to
ten times a second, each time one of six ways in turn — the whole picture or its middle,
as it is or with the grey pulled apart from the white, which is what a phone's bright
screen needs in a dim room (`deskRead.js`); a way that is slow and finds nothing rests,
and the reading is done in a worker, one picture at a time, so the page keeps answering.
The Scanner box stays at the bottom of the window. `tools/measure-desk-reads.mjs` measures it on made pictures.
The desk's own screen is kept awake.

### 12.4 The scan rule — ONE pure function, one table test

In: what was read (a pass · a member number · staff's pick), the gym, the time, the
gym's opening periods, the person's record and membership. Out: `checked_in` ·
`already` (with the first time) · `fresh_pass_needed` · `not_a_member`, and beside the
first two the gym's own status and payment words as a notice. It NEVER blocks on a
status, a payment word or the hour (a gym that runs its memberships and bills in the app may choose to stop people at the desk: RULINGS 2026-10-02, ROADMAP 16d). **Twice:** the visit's place in the day is the
opening period the scan falls in, or "outside hours" when it falls in none, and the
table's own uniqueness — gym, person, day, period (`slot_key`, built 2026-09-01) —
makes a second scan the same visit. A member number that fits two records asks staff
which. **One person is one person:** a card and a pass write the same visit, the record
and the account together — a card names the app member who holds the record, or else the
account a pass would name as that record (its proved email; on a shared address, the
record with its own name), never an account that has not proved the address. A person
named by both has their earlier visits of the day joined to them, and every count takes a
person as their record, or their account when the visit has no record. The table test covers every class: each way in × member · former · removed ·
never a member · another gym's person × first scan · same period · next period ·
outside hours × the pass fresh · old · used · garbled.

**Who a gym's desk lets in, as built (16d; RULINGS 2026-10-02 and 2026-10-12).** Settings
has a box, **Who can check in** (`org.manage`, beside Check-in devices), with two choices
that wait for one Save: whom the front desk checks in, **Everyone on your list** (where
every gym starts) or **Only people with a current membership**; and what it does with
**someone with an overdue payment**, **Check them in** (the start) or **Send them to
staff**; and since 3e-ii (§10.10) **someone who has not signed your waiver**, the same two
(`checkin_waiver`, migration `0106`). They are columns on the gym (`checkin_who`, `checkin_overdue`, migration
`0101`) and ONE pure rule, `checkinStop` in `@app/shared` (`checkinRules.ts`), which the
desk's scan, staff's search and the box all read:
- It reads what the app holds and never a word of the gym's file: the status the Members
  list itself gives the person (`heldOnList`), and their bills. A current membership is one
  running today. One frozen, ended, cancelled or still to start is not, and neither is
  holding nothing in the app, whatever the file says.
- A payment is overdue on the day its bill reads Overdue on the person's page
  (`memberBillState`): a bill still open, and the gym's own days of grace passed. A
  payment a membership says is due with no bill of ours open stops nobody.
- The gym's owner and staff are never stopped by their own pass, nor by the key tag of
  their own record: the record their account holds, or one that carries both their
  address and their name. An address alone is a relative's. A read that fails stops
  nobody, with a log (`checkin.rules_unread`). A gym that never changed its choices reads
  nothing extra.
- **A family on one address.** Where the list cannot say which record is an account's
  (§18.4: several records on its email, none in its name), the account's pass is judged
  by every one of those records and stopped only where the rule stops them all, with the
  first one's reason; staff's search answers the same. Somebody in the app on no record
  at all holds nothing, and "current membership" stops them.
- A stopped person's pass or key tag answers `see_staff` with the gym's name and nothing
  else: "Please see a member of staff", no name, no reason, the low sound. No visit is
  written and a pass is not used up. Staff's own check-in is never stopped, and somebody
  staff let in this period reads "Already checked in" at the desk.
- Staff's search on Attendance says, under the name, why the desk would stop the person
  (`stopped` on each person found), and Check in works as before.
- Before Save the box names who the choices would send to staff today, each with why (the
  first three, "and N more", See all), and how many would be checked in as now
  (`GET …/checkin-rules/preview`, up to 500 by name), and in a line of its own how many
  people in the app are on no record of the list and would be stopped too
  (`notListed`); Save waits for that answer. A save
  is noted in `audit_log` (`org.checkin_rules_changed`), once for the same choices.

### 12.5 Staff check-in, and the live log

The console's Attendance page gains a search and **Check in** for signed-in staff with
a new tick, `attendance.mark` (owner and manager by default; the owner can give it to
a trainer) — logged with who did it. The page refreshes itself as people check in
(`GET …/attendance/log?since=`, read when the server's live line says a visit was added;
Stage 4 item 18): name, time, how, which device or
which member of staff, and under the name the gym's own status and payment words in
orange, as the desk showed them (RULINGS 2026-10-03; sent only to staff who hold
`attendance.mark`). *(23a-ii: for somebody who holds a membership in the app the words,
here and at the desk, are what they hold, as the Members list reads it: §13.2.)*

**Fixing a visit, as built (19a-iv).** The same tick, `attendance.mark`, adds a visit
somebody made on an earlier day and removes a wrong one; a lapsed gym changes nothing.
*Add:* "Day they came" on Check someone in (today, or back 62 days of the gym's own
calendar, which covers all of last month's board); for an earlier day the button reads Add
visit and a box names the person and the day first. The visit is staff's, with no hour:
`hours_status` and `slot_key` are `added_later` (migration `0068`), so a person has at most
one a day, the same request twice adds once, and a day that already holds a visit that
counts answers `already` and adds nothing. `marked_at` is when it was added, and every
screen says "added by … on …" instead of a time. *Remove:* beside each of today's visits
on Attendance, and beside each visit in a person's "What counted" on the Leaderboard page.
The row leaves `gym_attendance`, so no count reads it, and is kept under its own id in
`gym_attendance_removed` with who removed it and when; asking again answers the same and
writes nothing more. A removed visit follows its record as a visit does (a join moves it,
a deleted record takes the ones only it named). Both are noted in `audit_log`
(`attendance.visit_added`, `attendance.visit_removed`) and the person's app streak is
worked out again: the streak they hold now. Their longest streak and any badge already
earned are kept, as everywhere else in the app (a "longest" is never taken back), so a
visit added by mistake and removed again can leave both. Remove tries once more when it
meets a join of the person's two records or a delete of their record at the same moment,
so it answers 200 or "not there any more", never a server error. The kept table's `method`
and `hours_status` carry the visit table's own two CHECK lists. The member's own calendar
and the console's lists print "Added later by staff" for such a visit, never a clock time,
and a person's list of days is drawn newest day first.

### 12.6 Data

A visit hangs on the member's RECORD (§11), so a person without the app is counted:
`gym_attendance` gains `entry_id` and `device_id`, `user_id` becomes optional with a
CHECK that one of the two is there, and `method` grows to `manual` (the old tap's
rows) · `pass` · `key_tag` · `staff`. When the person has the app the row carries
their `user_id` as well — written once, at the scan — so the streak, the leaderboard
and the active day (ROADMAP Stage 2 item 1a) read it unchanged. A former record keeps
its visits. Gyms never see a person's visits to ANOTHER gym (§2.4).

### 12.7 What is switched off

The member's tap (`POST /v1/orgs/:gymId/attendance`) answers 410 behind one switch;
its code and suite stay. Settings' "manual attendance" switch goes from the screen.
My Gyms shows the pass where the "I'm here" button was. The phone that notices it is
at the gym (ROADMAP Stage 5 item 8) is struck, never built.

### 12.8 Limits

A device: 120 scans a minute, of which at most 20 key tags; after 10 key tags nobody has
within 10 minutes, the device takes no key tags for 10 minutes and the console says so
(RULINGS 2026-10-02: a typed member number must not read the gym's list). Every refusal looks the same from outside and says
nothing about who is or is not a member beyond the one red line. A device key is
random, stored hashed, and useless for anything but the scan. A desk the server set up
is counted by its own device, by the app-wide limit too, so nobody on the gym's wi-fi can
use up its allowance; a scan with no key, or one the server did not mark, is counted by
its address. Ten unknown numbers are ten looked up, however many arrive together: a
device never has more key tags on their way than misses left before its pause. A set-up
link that opens nothing is counted by its address (30 an hour); a real link always opens.

### 12.9 Packages, cards, the two extra passes

`qrcode-generator` (MIT, no dependencies of its own) draws the pass; `jsqr`
(Apache-2.0) reads a QR from the tablet's camera; a USB scanner needs nothing. Kd's yes
to both: RULINGS 2026-09-21. Cards, after 3a-v-b (a visit needs the durable record):
**16a** the server — the scan rule, the pass, the devices, the migration · **16b** the
desk page, Check-in devices in Settings, staff check-in and the live log · **16c** the
member's side — the pass on the member web (the test rig until the phone app), the tap
switched off. Check-in is ONE feature for CLAUDE.md §6: both extra passes run once
over 16a to 16c, before any gym uses it.

### 12.10 Where the facts came from (read 2026-09-21)

PushPress help: "How to Check Members into Open Gym Using Barcode Scanner" (the USB
scanner at about $20; members scan their card or the member app's QR at a computer
open on the check-in page) and "Kiosk Mode Check-Ins with the Staff App" (a locked
screen with no staff powers) · Gymdesk docs: "Attendance Tracking" (kiosk: name,
numeric code, QR by the device's camera, barcode by a connected scanner that types
like a keyboard; check-in from the member app) and its guide "How to Set Up a Gym
Check-In System for Under $150". Neither product's public pages state a rule for a
second scan; ours is the one already built (`slot_key`).

---

## 13. What a gym sells, and its timetable

*(ADDED 2026-09-21, the same planning chat: Part 4 of Kd's planning document, agreed
that day — RULINGS 2026-09-21. A frame; each card's plan settles the rest. It is
ROADMAP Stage 2 items 8 and 9's prices, planned. **Every number in this section is a
starting value a gym can change in its own Settings** — Kd's words. Opus xhigh: rules
that decide who gets the last place and whose pack is charged.)*

**The worst thing this section could do to a real person:** tell two people "You're
booked" for the last place, so that one is turned away at the door — or take a class
off somebody's pack for a booking they never got. The first tests written: fifty
people tap Book at the same instant on a class with one place left and exactly one has
it; a pack is charged exactly once for a booking, however many times the request
arrives, and gets the class back on a free cancel.

### 13.1 Membership types — the gym's own price list

`gym_membership_types`: name · kind (`recurring` · `one_time` · `pack` · `trial`; a
**day pass is a pack of 1 valid for a day**, as PushPress makes a drop-in) · price in
integer minor units of the gym's own currency (RULINGS 2026-08-18: the currency follows
the gym's country) · for `recurring`, the period (so many weeks, months or years) · for
`one_time` and `trial`, the length · for `pack`, the classes it holds and the days it
lasts · what it includes (`all_classes` · so many bookings a week · `gym_only`) and
which class types it covers (all, or a chosen set — personal training is one) ·
archived, never deleted once anybody holds it. `memberships.manage` (owner and manager
by default; the owner can tick it for anyone on staff, RULINGS 2026-10-04).

*(17a-i's notes, 2026-10-04.)* The gym's own currency is the COUNTRY's own —
`MEMBER_CURRENCY` in `@app/shared`: pounds in the UK, euros in Ireland, France and Spain, yen in Japan, Canadian
dollars in Canada — not `COUNTRY_CURRENCY`, which is what the gym pays US in. The server
stamps it on a type when it is made and never changes it, nor the type's kind. Reading
the list needs `members.read`, or the tick itself. A change sends back the type's
`updatedAt`, and one made from a form older than somebody else's change is refused (409),
never saved over theirs. One live type of a name per gym, whatever its capitals;
60 live types. A type has a description (optional), and its class limit is so many a
WEEK OR A MONTH (`limited`, `bookings_limit`, `bookings_period`), not a week alone
(RULINGS 2026-10-04: the gym’s own options; PushPress and TeamUp count both). The screen
asks "How is it paid?" in the industry’s words: Recurring · One-time payment · Class pack
· Day pass · Trial. Built in three jobs: 17a-i the price list, 17a-ii a person's membership,
17a-iii a file's word linked to a type.

*(23c-i's notes, 2026-10-07; RULINGS that day, "the console is made easy to find one's way
in".)* **The price list is a page of its own, Memberships, in the menu straight after
Members** (`/console/:orgSlug/memberships`; on a phone under More), for whoever holds
`memberships.manage`. It was a closed box in Settings. The page opens with the list
already open and **Add a membership type** top right, in the console's new look (§17). A
new type's form opens under the title; a type being changed, and a name from the member
list being set up, open their form in their own row; a refused save is said in the form
beside its button, and any other answer is brought into view. Every button, field and
message the box had is kept. Somebody without the tick who types the address is told
their role doesn't allow it, and neither the price list nor the member list's names are
read for them. **Settings holds nothing about it** (Kd at the click-through: the line
first kept there "is not needed anymore"), so the price-list tick alone no longer puts
Settings in a person's menu. The form says while a type is being ADDED, too, that how it
is paid can't be changed once it is saved: that is when there is still a choice to make.

### 13.2 A person's membership

Held by the member's RECORD (§11), so a person without the app can hold one:
type · starts on · ends or renews on (worked out from the type) · status (`active` ·
`frozen` · `ended` · `cancelled`, text with a CHECK) · classes left, for a pack · paid
through. **One pure transition function** moves the status, with an exhaustive test
(CLAUDE.md §4, Money), on an injectable clock. Until Part 5 connects a payment company
staff mark a period paid by hand — every product read that day lets staff record a
cash payment — and Part 5's ledger takes those marks over, nothing rebuilt. **A gym
that came from a file** links each of its membership-type WORDS to a type once ("Gold"
→ Gold Monthly) and the people who carry that word hold the type, their file's dates
kept. **A gym that keeps its other software** makes no types, and its file's words
just show (§11).

*(17a-ii's notes, 2026-10-04.)* `gym_held_memberships`, and ONE rule in `@app/shared`
(`heldMemberships.ts`): `heldMembershipView` says what a membership is on a day, and
`moveHeldMembership` is the transition. Every date is worked out on the gym's own day
(the server's clock in the gym's time zone). What is stored and what is worked out:
- The kind, the price and the term are copied from the type when the membership is
  given, so a later change to the price list moves nobody's dates; the name shown is the
  type's name now.
- A repeating membership renews on the same day each period, counted from its start
  (31 Jan, 28 Feb, 31 Mar), until staff cancel it; it never ends for being unpaid. Any
  other kind runs through its last day and reads `ended` the day after. `status` holds
  the last one written, so nothing reads it without the rule.
- "Paid" is a count of periods marked paid, moved one at a time either way: a
  repeating membership is paid up to its start plus that many periods; any other kind
  has one. Giving one to somebody who started earlier asks whether the period today
  falls in is paid. A free type has nothing to pay. The periods before it was given
  count as paid (`paid_floor`), and a mark is never taken back below that.
- Freeze starts today, Unfreeze gives every frozen day back: `frozen_days` counts them,
  and they are added AFTER the month arithmetic from the start day, so every later date
  moves by exactly the days frozen (moving the start instead lost days at a month's
  end, 31 Jan being cut to 28 Feb). Cancel is today, or, for a repeating membership paid ahead, at the
  end of what is paid, after which it takes no more payments.
- A request carries a key made by the screen, and a change names the state it moves
  to, so the same request arriving twice changes things once.
- A past member's memberships are kept, not in use and not changeable; Put back brings
  them back as they were. A merge moves them to the kept record; Delete for good takes
  them. One person can have more than one at a time (a monthly and a pack), at most 20
  running, frozen or still to start; the ones that are over are read a page of 30,
  newest first, with a count of the rest. A write marks what the clock has ended.
- Reading and changing both need `members.confirm`, the tick the person's page needs.
  Changes are limited to 300 an hour a person (900 an address); the read sits under the
  app-wide limit, as the person's page does.
- The person's page shows them in a **Memberships** box, drawn only where the gym has
  types or the person holds one; what the gym's own list says about the person sits
  under **Details**.
- *(Since 2026-11-04, `rulings/2026-11-04-18v-iii.md`: Add member asks no membership and Add membership no payment; once a
  person is added at a gym that sells, their page opens with Add membership open, and a membership is given owed, its payment
  recorded on its bill. The two notes below are as first built.)*
- Add member carries the same choice ("Give a membership": a type, a start date, paid;
  "No membership" until staff pick one). The person is added first and the membership
  given next, by the two routes above, and only where the add answered that somebody
  NEW was added (never for somebody already on the list or a past member put back, whose
  page says the membership was not added); where the second fails the person stays added and
  the page says the membership was not (RULINGS 2026-10-04). Where the gym has a price
  list the form does not also ask the list's own Membership word (§11): it takes the
  name of the type once that membership is given, and never otherwise. Edit, and a gym with no price list, keep that box.
  *(23a-ii: the choice comes straight after name, email and phone, and with a price list
  none of the list's own four words is asked; the notes at the end of this section.)*
- Not here: bills and money (18a), a pack's classes used by a booking (17c), who a desk
  lets in (16d).

*(17a-iii's notes, 2026-10-04, the screen redrawn 2026-10-05.)* **A list's membership
word linked to a type**: `gym_membership_word_links` (one link a word),
`linkHeldMembership` in `@app/shared` (`heldMemberships.ts`), and the gym's ONE list of
memberships, Settings → Memberships.
- A word is matched WHOLE, its capitals folded by Postgres on both sides (`lower`), as
  the list's own chips fold it: "Gold" is "GOLD" and never "Gold Plus". There is no list
  of words in the code.
- **The list's day is kept.** "Renews 14 Nov" is the first day not paid for; "Ends 31 Dec"
  is the last day covered. A repeating membership is paid up to that day (`settled`), or
  owes since it where it has passed (`due`) and is never ended for it. Its start is so
  many whole periods before the list's day and never after today, the first such start
  that comes back to the list's day exactly (one month before 31 Mar is 28 Feb, which
  comes back to 28 Mar, so the start is 31 Jan), so later renewals stay on the list's day
  of the month. Somebody paid further ahead than one period (a year paid on a type
  set up as monthly) renews in the rule every period and owes nothing until the list's
  day: every screen prints the list's day (`shownRenewal`), in the box's row and on
  the person's page. A free repeating one has nothing paid up to that day, so its page
  reads "From your list" with no renewal day. The periods up to the list's day are the list's own fact, so
  Undo mark paid never goes below them. Any other kind runs through the list's last day; where the type's own
  term does not reach it, the days between are counted in `frozen_days`. One whose day
  has passed is not given (`ended`), nor one whose worked-back start would be before
  1 January 2000, the first day any membership can start.
- **What the list does not say, staff do** (RULINGS 2026-10-04): with no day on the list
  the membership starts the day it is linked, and for these people, and for a membership
  that ends (its end day says how long, not whether it is paid), the box asks once
  whether they have paid, with nothing chosen. A free type asks nothing.
- The box names three groups that get it, each with a tick (paid up · payment due · your
  list doesn't say), and who does not, each with the reason: holds or has held the type
  (so a second press gives nobody a second, and a cancelled one is not handed back), has
  20 running, ended in the list, a day more than five years off, and past members, who
  are counted and given nothing. Names are the first 200 of a group; the counts are of
  everybody. A pack is given whole, and the box says the list does not say how many
  classes are used.
- The press carries the box's `digest`: the day, the type as it stands (its price, term
  and when it last changed) and each person who can get it, with their name, group and
  list day. A list or a type that has moved since is refused (409) and nobody is given
  anything, however alike the numbers are. The same press arriving again, its people
  already given, is told it was done (409 `membership_link_done`), never that nobody was
  given a membership. Everybody is given theirs in one statement under
  the gym's lock, with one note in `audit_log`. `from_list` marks a membership whose
  start was worked back from the list's day: a person's page reads "From your list ·
  Renews 14 November 2026", never the worked-back day as the day they started.
- **A person on the list twice** has the name on both records, and both are given the
  type. Joining the two records (§11.6) does not move a from-list membership onto a
  kept record that has that type IN USE: it goes with its record, and the join's note
  counts it. Where the kept record's one is over (cancelled, or ended, the clock's
  endings marked first), the other record's is the person's running membership and
  moves, as any other membership does.
- One link a word. A second type is refused until the link is removed; removing it
  changes nobody. The link is remembered and never acts by itself: people who arrive
  with the word later are given it on a press.
- **The screen: one list of memberships, never a second one beside it** (RULINGS
  2026-10-05). A name on the member list IS a membership, as the file's own
  membership names are in every product read (§13.8). So Settings → Memberships draws:
  - under the types, **"On your member list, not set up yet"**: each name that is no
    type so far, with how many people have it, and **Set up**. With nothing for sale
    yet, Set up opens the usual Add form with the name filled in; saving it leads
    straight to the box of who gets it. Where the gym has types it first asks "What is
    “Gold” at your gym?": *One of the memberships above* (which one) or *A new
    membership*, nothing chosen. The closed section says how many names wait.
  - on a type's own row, what it has to do with the list, in plain numbers: "On your
    member list this is “Gold” · 360 people. 60 of them have never had it." with **See
    who can get it**, and **This isn't “Gold”**, which undoes the tie and changes
    nobody. Where nobody with the name has had it, the row offers **Give it to them**.
  - **a name that is already a type's own name is never asked about** (the read's
    `sameName`): nothing is drawn where everybody with it has had the type, and its
    row states the numbers where some have not. Kd's click-through met "Gold Monthly"
    on the list beside a dropdown offering Gold Monthly.
  - a name whose type was archived goes back under "not set up yet" with **Set up
    again**.
  The box opens with everybody who can get it ticked the first time, and with NOBODY
  ticked where some already have the type: the rest may have been left out on purpose
  (lapsed members a gym chose not to bring across), so staff tick who they mean. A name
  not yet tied to the type can be counted as it with nobody given. One thing is open at
  a time: a form, the question or the box.
- **The box names people in a list, a row each** (Kd's second click-through,
  2026-10-05): the name and the day they will read ("Aarav Mehta · Renews 16 October
  2026"), three of a group, then "and N more · See all" a hundred at a time inside the
  list's own frame, as the Remove box does (§18.6). Never a line of names.
- **A person's page says the membership their list names** (the same click-through:
  Leo Grant's page read "No membership yet" above "Membership: Gold Plus"). The read of
  a person's memberships answers `listed`: the list's name, its day, the live type that
  name is (one staff said it is, else a type of that very name; none where it is not set
  up or its type is archived) and whether this person has, or has had, that type. Where
  they have not, the Memberships box draws it as a row of its own: "Gold Plus · Not set
  up · From your member list · Renews 13 October 2026", or, for a name that is a type,
  "Gold Monthly · Not added · Your member list says “Gold”". It has no buttons: it is
  not a membership held here. "No membership yet" is said only where the list names
  none. A past member's page is told nothing of it.
- All four routes need `members.confirm` (a preview names people and what each owes);
  the box sits in Settings → Memberships, which opens on `memberships.manage`, so in
  practice both. The word travels in the request's body, never its address.

*(23a-i's notes, 2026-10-07.)* **The Members list says what each person holds** (RULINGS
2026-10-07; §18.2). The list's Status, Membership, Renews-or-ends and Payment columns were
the gym's own words from its file and nothing else, so somebody given a membership here
read as having none. ONE rule, `heldOnList` in `@app/shared` (`heldOnList.ts`), now says
what those four show for a person, on the gym's own day:
- **Something in use** (running, frozen or still to start): the app's own facts, and only
  those. Status is the first membership's ("Active", "Frozen", "Not started": the words of
  the person's own page, `HELD_STATUS_WORDS`). Membership names each once, a running one
  before a frozen one before one still to start, a membership before a pack, then the
  newest: "Gold Monthly +1". The day is the first one's: "Renews 6 Nov", "Ends 31 Dec",
  "Starts 18 Oct", "Frozen since 6 Oct". **Payment is "Payment due" where ANY of them is
  owed today**; else "Not due yet" where one has a payment whose day has not come (a
  membership still to start, not paid); "Paid" only where nothing is owed or to come;
  "Free" where there is nothing to pay. A row never reads Paid for somebody who owes, and
  nobody who owes nothing yet is under the word staff chase people by (`HELD_PAYMENT_WORDS`).
  A name on their record from the gym's old file is not a second membership; their own
  page still shows it.
- **Nothing in use, and the list names a membership they never had here**: the gym's own
  words, as before. "Had" is any membership of theirs of the type staff said that name is,
  or of a type of that very name, whether or not the type is still on the price list:
  archiving a type sends nobody cancelled here back to their old file's "Active". (Their
  own page says "Not set up" of an archived type; that is about setting it up again.)
- **Nothing in use otherwise**: the one that FINISHED last, "Cancelled 6 Oct" or "Ended 31
  Aug", with no payment: the day it was cancelled, else its last day; a membership before
  a pack that finished the same day; then the newest start. A pack used up before its last
  day finished on a day nobody stored, so its start day stands in. So somebody whose year
  membership is cancelled today is "Cancelled", not "Ended" under a day pass from last week,
  and never "Active" from the gym's old file. A person can have hundreds of rows that are
  over, so `overForList` picks each one's row in SQL by this same order;
  `memberships.overForList.test.ts` holds SQL and the rule to the same choice.
- An unpaid membership the clock has ended is over, so it is under no payment word; what
  somebody still owes for one comes with bills (18a).
- **Nothing held at all**, and every past member: the gym's own words.
The row carries it as `held` beside the four words, which stay the list's own; a person's
page carries the same. **The Filter, its counts, Select all, Invite and Download CSV read
what the rows show**: somebody the app answers for passes a word filter by the app's words
and never by their record's; a person with two memberships is under both names; the file
writes the app's words in the list's own columns ("Gold Monthly; PT 10"). Worked out for
the page's people on every read, and for the whole gym only for the counts and a word
filter (`memberships/onList.ts`), with two plain reads (`inUseForList`, `overForList`)
at one moment (one read-only snapshot). **A press of Invite says who its box showed**: who
a word filter chooses follows memberships and the day, so the people can change with the
list's version and the number both as they were (a payment marked, midnight). The preview
carries `digest`, one value for exactly the addresses it would email; the press sends it
back as `expectedDigest`, and for other people, or with none, it is 409 `invite_changed`
with the new preview and nobody is invited.
The membership rule itself was split so a list reads a membership's state, dates and what
is owed without what staff can do to it (`heldMembershipFacts`; `heldMembershipView` is
that and the buttons).

*(23a-ii's notes, 2026-10-07.)* **Every other screen gives the same one answer.**
- *(Amended 2026-11-04: no Membership box; see above.)* **Add member asks who the person is, then their membership**: Name, Email, Phone; then a
  **Membership** box picked from the price list ("No membership" until staff pick one);
  then Member number, Join date, Date of birth and the gym's own columns. A gym with a
  price list is not asked the typed Status, Membership, Payment status or End or renewal
  date, and a box the form does not show sends nothing. **A gym that has set up nothing to
  sell** types those four in the membership's place, under a line saying so, with **Set up
  memberships** for staff who hold `memberships.manage` (others are told the owner can). It
  opens Settings beside the form with the Memberships section open
  (`/settings#memberships`, `useSectionLink`), and the form reads the price list again when
  staff come back to its window. Nothing is asked about a membership until the price list
  is read; where it cannot be read the four are typed and nothing says the gym has none.
- **A person's Details and Edit** leave those four out for somebody the app answers for
  (`held` on their page, the same answer as their row), so the page says them once, in the
  Memberships box; Edit says where they are changed, with **Go to Memberships**. A
  membership changed in the box reads the page again. The "Changed by hand" line leaves
  those four out too. With nothing in use the box, which folds what is over away, says
  what the row says: "No membership now. Gold Monthly · Cancelled 6 Oct". Somebody the app
  holds nothing for keeps every word and every box, in the order Edit had. The words stay
  on the record, and an import still writes them.
- **The front desk, staff's search, staff's check-in and the live log** (§12.4, §12.5) say
  the status and payment word of what the person holds, by this rule on the gym's own day,
  and their record's two words only where the app holds nothing for them
  (`checkin/service.ts`: `noticeOf`, `heldWords`). What a person holds stands whole: one
  that is over has no payment word, and the record's is not put in its place. The visit is
  saved before the words are read, so a read that fails takes the words away and never the
  tick, the search or the log (`checkin.held_words_unread`). A past member's visit in
  today's log has no words. The log's screen reads new visits when the server says one was
  added, and the whole day when one is removed or a membership changes, so a row follows a
  payment marked elsewhere; and once at the gym's midnight. The desk prints
  a payment word that says "payment" itself without the label: "Status: Active · Payment
  due". Merge duplicate's side-by-side view reads the same four from what the person holds.

**The membership row carries its record.** Since 2026-09-21 a person joins only by
accepting an invitation (§10.2), and the invitation knows which record it was for; so
`gym_members` gains `entry_id`, written at the accept. It replaces 9.2 rule 3's
"matching is worked out when asked" for everything after joining — a stored link is
safe now that records are durable (§11.1) and nobody arrives by code — and it is what
bookings, visits (§12.6) and "who may book" read. Staff changing a record's email does
not move the link; deleting the record clears it.

### 13.3 Classes and the calendar

`gym_class_types` (name, words about it, minutes, places, usual coach, colour, open
gym or not) · `gym_class_schedules` (type, weekdays, the LOCAL start time, from, until
or open-ended, places and coach where they differ) · `gym_class_sessions`, one row for
each day a class runs (its instant in UTC, its local date and time, places, coach,
`scheduled` or `cancelled`, and whether it was changed on its own). A daily worker
fills the calendar **8 weeks ahead**, safe to run twice (one session a schedule a
local date). A recurring class is kept as the gym's clock time plus the gym's time
zone and turned into an instant for each day, so a summer-time change never moves the
6 pm class. Staff change or cancel **this day only** (the session is marked as changed
alone and later edits of the schedule leave it be) or **this day and later** (the old
schedule ends, a new one begins); people booked on a changed or cancelled day are told.
*(AMENDED 2026-09-22, RULINGS: a repeat carries its OWN coach, places and length — the
class type holds them as the values a new repeat is filled in from and changes nothing
already on the calendar, 17b-ii-a — and staff can change EVERY repeat of one class in
one go, forward only from a date they pick and never a day changed on purpose, which is
TeamUp's Bulk Edit, 17b-ii-b.)*
*(17b-ii-b-i, 2026-09-23: a CANCEL is a status and is not marked "changed alone" —
nothing that writes the calendar touches a date's status, so a date put back on runs
as its repeat then does. Only a change to one date's time, length, places or coach
marks it changed alone. **TeamUp's model (Kd, RULINGS 2026-09-23):** a cancelled date
stays cancelled while its repeat runs; Stop and Remove clear every coming date,
cancelled ones too, and a repeat added afterwards writes its own. One class runs once
at a given time on a given date: a day cannot be moved or put back onto a time the
class already runs, and the fill writes no second one where the class already has a
date at that time, running or cancelled. A day cannot be moved to a time the clocks
skip on that date.)*
*(17b-ii-b-ii-a, 2026-09-23, RULINGS that day: "this day and later" is a change
from an **Update from** date, on the time slot's Edit or a Calendar class's "This
and future classes". Classes before the date, and any that has started, are never
touched. A new day or time is a MOVE: the time slot ends the day before (or stops
outright when it has no class left before the date) and a new one starts on the
date; its classes from the date are replaced, one changed or cancelled on its own
included, and the server answers 409 `class_slot_replaces` with the count until
the request confirms that same number. A new length, size or coach keeps the
classes: the time slot is split at the date when it still runs before it — its
classes from the date move to the new one with their ids — and each takes the
values except one changed on its own. The date must be on the written calendar. A
time slot whose last day has passed no longer counts toward the cap.)*
*(17b-ii-b-ii-b, 2026-09-23: **Bulk edit** (TeamUp's name) is a new length, coach or
class size for the time slots of ONE class that staff tick, from one Update-from
date; a field not ticked keeps each time slot's own. Each time slot changes exactly
as its own Edit would, from the date or from its own first day when that is later.
All or nothing: an id that is not a running time slot of that class in that gym, or
one that does not run on its date, refuses the whole request. Days and start time
are not in it. **The limits:** at most 12 time slots of a class running at once (not
finished on the same date, whatever weekdays each runs), and at most 24 listed (not finished) — a time slot changed from a date is
listed twice until the date, and the Classes screen reads 24 a class.)*
An open-gym slot is a class type marked so. `schedule.manage` (owner and manager); a
trainer sees the lists of their own classes.
*(17g, 2026-10-09: **online classes.** A time slot is marked Online and carries the gym's
own video link (`gym_class_schedules.online`, `online_link`; `0089`); each class on the
calendar has its own copy, stamped when it is written, and a time slot that carries on
from another (a split or a move from a date) takes its answer; a class given a link of
its own keeps it on the class a move writes for its date. The link is an `https://`
address of a named site, at most 500 characters, with no sign-in written into it and no
character that cannot be seen ("Https://" is kept as "https://"); it may be added later. It is changed at `PUT …/class-repeats/:id/online` (the time slot and each
of its classes that has not ended, except one set on its own) and
`PUT …/class-sessions/:id/online` (one class, until it ends, which then keeps its own:
`online_alone`), both on `schedule.manage`, both keys every time. We host no video. **Who
is sent the link** is one rule, `classOnlineView` in `packages/shared/src/classOnline.ts`:
somebody who holds a place (booked, or marked came or no-show), from 30 minutes before the
class starts until it ends, in a class that runs; nobody waiting, nobody who cancelled or
was taken off, nobody else. A member's list keeps an online class under way that they hold
a place in, one that runs past the gym's midnight too, so Join class stays until it ends;
the screen reads the list again when a link is due and when the class ends, and every 20
seconds while a link is due and not there. Staff who run the timetable, and the class's
own coach, read the link with the class. The link is never written to the audit log. A
check-in at the gym never marks an online class, and the run after a class ends leaves it:
staff mark it. Places, the waitlist and cancelling are as for any class.)*

### 13.4 Booking and the waitlist — ONE rule, table-tested and raced

`gym_class_bookings`: session · person (the app account and the record) · status
(`booked` · `waitlisted` · `cancelled` · `late_cancelled` · `attended` · `no_show`) ·
when · whether a pack was charged · the request's idempotency key. **Book** is one
transaction under the session's row lock: places counted inside it, the pack charged
inside it, the same key twice the same answer. **Cancel** frees the place and, in the
same transaction, gives it to the first in line — **only when the class is more than
1 day away** (TeamUp's model and TeamUp's default, RULINGS 2026-09-21); inside that
time everyone waiting is told "a place is free" and the first to claim it has it,
through the same Book. **The gym's settings, with their starting values:** booking
opens 7 days before and closes at the start · cancelling is free until 2 hours before ·
the waitlist's hand-over time 1 day · the waitlist holds 20. After the free time a
cancel is a late cancel, and not coming is a no-show (Mindbody's words): counted, shown
to the gym, the pack keeps the charge; no money fee until Part 5. **Who may book:**
where the gym has any membership type, a person whose held membership covers the class
type — unlimited, or within their bookings a week (counted in the gym's own week), or
a pack with a class left, charged at booking and given back by a free cancel; where it
has none, any current member. The table test covers every class of case: kind of
membership × places (free · last · full) × time (before opening · open · inside the
free-cancel time · inside the hand-over time · after the start) × the request arriving
twice. The races are RUN, across two app instances (3a-iii-b's lesson: one app has one
database connection and cannot race itself).
*(17c-i, 2026-10-05: built as `decideBook`, `decideCancel` and `pickCover` in
`packages/shared/src/classBookings.ts`. The lock is the GYM's row and then the class's:
every timetable and membership write takes the gym's row first, so a booking takes it
too. A "no" is answered from a plain read and takes no lock. A booking is the app
account's, with its record on the list; a new row each time a person books again, the
cancelled ones kept. Outside the hand-over time a free place is the first in line's
before anybody else's: Book hands it over before it decides. Somebody waiting whose
membership no longer covers the class is passed over and keeps their place in line. The
pack is charged when the place is theirs, never for waiting. Which membership pays: one
that includes the class without counting, then one with bookings left in the class's
own week (Monday to Sunday) or month, then a pack, the one ending soonest first. A
membership counts if it runs on the CLASS's day; a late cancel and a no-show count
toward a week's bookings, a free cancel does not. "Gym only" includes an open-gym slot
and no class. A late cancel answers 409 `late_cancel` until the request says `lateOk`.
A booking keeps the key of the request that made it and of the Claim that took its
place from the waitlist; either arriving again changes nothing. A place the waitlist is
about to be handed reads as taken for anybody not waiting. A class staff cancelled does
not count toward a week's bookings. A class's coach reads who is coming and waiting,
not what they pay with.
The four settings are columns on `gyms` with the starting values; the screen that
changes them, the emails, and what happens to bookings when staff cancel, move or
delete a class, when a member is removed or an account deleted, are 17c-ii: until then
a class with a booking cannot be deleted (no cascade; staff are answered 409
`class_has_bookings`), so a pack's charge is never lost with it.)*
*(17c-ii-a, 2026-10-05: **bookings when things change.** A class that will not run takes
its bookings with it, and nobody pays for it: every booking on it ends, every pack
charged for one has its class back (a late cancel's too), the waitlist is cleared. Staff
**cancel one class**: the bookings stay as `cancelled`, and putting the class back does
not bring them back. Staff **cancel a time slot, archive a class, or move a time slot to
another day or time from a date**: the coming classes that go are deleted and their
bookings with them; bookings of classes before the date, and of a class that has
started, stay. Each of the four first answers 409 `class_has_bookings` with `ending`
(classes, booked, waiting, the first three people) and does nothing until the request
sends `confirmBookings` equal to booked plus waiting, counted again under the gym's
lock; `GET …/class-bookings/ending` is the whole list, 100 at a time. **One class moved
to another time on its day keeps its bookings. A class made smaller takes nobody out; a
class made bigger hands its free places to the waitlist by the usual rule.** **A member
who leaves** (removed by staff, taken off the list, or their account deleted) loses
their bookings of classes that have not started, their pack has those classes back, and
each place goes to the waitlist; a class that has started keeps its row. One function
for every way of leaving (`endLeaversBookings`, called where the membership is closed).
**The four settings** (and, since 17e-vi, personal training's own two beside them, §13.5)
are read and changed at `…/booking-settings` on
`schedule.manage` (Settings → Booking rules); they hold from the next booking on and
change none already made; a shorter hand-over time hands over at once the free places
it makes the waitlist's, and the save answers how many (`movedIn`). Nobody is emailed
yet: the box that asks says so until 17c-ii-b. `booked` and `waiting` count BOOKINGS:
in one class they are people, across several the box says "bookings" (one person on
three classes is three). `confirmBookings` is that count and not the list, so a booking
made and another cancelled between the box and its button leave it equal: the change
then ends a booking the box did not name, by at most what moved in that moment. The
list pages by a booking's id; its `seq`, one counter for every gym, is never sent.)*
*(17g, 2026-10-09: **staff take one person off a class**
(`POST …/class-sessions/:sessionId/bookings/:bookingId/remove`; `decideStaffRemove`):
whoever runs the timetable, and the class's own coach, before the class starts. A place
held is cancelled and is never a late cancel, so a pack always has its class back, and
the freed place goes to the waitlist by the usual rule; somebody waiting leaves the
waitlist and nobody else moves. A place a check-in marked came before the start is
removed as the booked place it was. The same removal again changes nothing. Once the class
has started staff mark the place instead (409 `class_started`). The screen asks first, in
a box under that person that names them and the class and says nobody else is changed;
nothing is sent until its Yes. Nobody is told until the inbox (20a).)*

**No new bookings while a payment is overdue, as built (17i; Kd, 2026-10-22 and 2026-10-23).** A
gym's choice in Booking rules, its own part **Overdue payments**: **Let them book** (where every
gym starts) or **Stop new bookings until they pay** (`gyms.bookings_overdue`, migration `0157`).
Under Stop, a member whose own record has a bill that reads Overdue (`paymentOverdue` in
`@app/shared`, the one test the bill, the front desk and bookings read) books no class, joins no
waitlist, claims no freed place and books no personal training session in the app (403
`payment_overdue`: "Your payment is overdue. Please pay at the front desk to book."); a place they
hold stays theirs and they can cancel it; a place they wait for stays theirs in line, and a freed
place goes past them to the next in line who may book. The gym's owner and staff are never
stopped, staff still book a session for the person, and an event's "I'm coming" is not a
booking. The choice is changed by staff who record members' payments, and only they read the
part's list of who owes today; the person's page says beside the bill that they can't book, with
a button to the part (`/settings#overdue-bookings`). Paid, they book again at once.

**The Members list says Overdue, as built (17i-ii; Kd, 2026-10-23).** A row's Payment reads
**Overdue** in red where it reads Payment due and the person's oldest bill still open reads Overdue
on their page, by the gym's days of grace (`rowSaysOverdue` in `@app/shared`, over
`paymentOverdue`); Payment due in yellow before that. By the bills alone: a membership from the
gym's own file with no bill here stays Payment due. A past member's tag under the name says it the
same way, the line over the bill on the person's page reads "Overdue since …" in red once that
bill itself reads Overdue (never for a month whose bill is not opened yet), and the download
writes "Overdue", for a past member with a bill left open too ("Payment due" before). It is told to staff who record members' payments (`overdue` on each
entry, false for everybody else), since staff with the list's tick alone are sent no bills and
read Payment due on the person's page. The Filter keeps one choice, Payment due, which finds the
overdue too, so Overview's and Reports' counts are unchanged.

### 13.5 Personal training

`gym_trainer_hours` (a member of staff, weekday, local from and to) and the session
length they offer (Mindbody's are 30, 45, 60 and 90 minutes). Free times are worked
out, never stored: the hours minus what is booked. An appointment is a row with the
trainer and its time range, and **the database itself refuses two that overlap** for
one trainer (an exclusion constraint on the range) — the structural rule, before any
check in code. A member picks a free time, is booked at once, and the trainer is told;
personal training's own free-cancel time applies (17e-vi); PT packs are a pack type that covers personal
training. A trainer keeps their own hours.
*(17e-i, 2026-10-06: **the staff side.** `gym_trainers` (offers, session length),
`gym_trainer_hours` (ISO weekday, minutes from midnight on the gym's clock, ten ranges a
day at most since 2027-01-02, none overlapping) and `gym_pt_appointments`, whose EXCLUDE constraint on
`(gym_id, trainer_user_id, tstzrange(starts_at, ends_at))` over the statuses that hold
time is the structural rule (`btree_gist`, migration `0079`). The rule in words is
`decidePtBook`, `decidePtCancel` and `pickPtCover` in `packages/shared/src/personalTraining.ts`,
decided under the gym's lock. A session is held by the person's RECORD, so somebody
without the app can be booked; it keeps its request's key, so the same request again
changes nothing. Free times are each range of hours cut into sessions from its start,
less what is booked and what has started; a time the gym's clock skips is never offered.
**What pays:** a membership type has `includes_pt`; "every class" does not include it. A
membership that includes it pays first and is not charged; else a pack, the one ending
soonest, is charged one; a class limit a week or a month does not count sessions; a gym
with no membership types books anybody on its list. **Cancel** is free until the gym's
free-cancel time (the one classes use) and gives a pack its session back; after it the
request says which: a late cancel that keeps the session used, or `giveBack`. **Who:**
`schedule.manage` sees and changes every trainer; anybody else on staff has their own
hours and sessions; booking also needs `members.confirm`, since it picks a person from
the member list. The console's Personal training page (`/console/:slug/personal-training`)
is in every member of staff's menu. **From Kd's click-through (RULINGS 2026-10-06):** a
session is any length from 10 to 240 minutes on a five-minute mark; whoever runs the
timetable sees a Trainers list and Add a trainer, never themselves as a trainer they are
not; a free time is a button reading its whole session; the booking box lists the member
list at once (`GET …/pt/people`, `members.confirm`: people holding something that
includes personal training first, with a pack's sessions left; `query` narrows it by
part of a name or an email), and where the gym sells memberships somebody holding
nothing that pays is named and cannot be picked. **A class the trainer coaches takes
their time too** (RULINGS 2026-10-06; TeamUp blocks it the same way): a taught class on the
calendar with them as its coach, not cancelled, comes off their free times and refuses a
booking over it (409 `trainer_in_class`), read from `gym_class_sessions` under the gym's
lock; an open-gym slot takes nobody's time. The week answers each day's `classes` and
the page lists them as not free; a session that a class was put over afterwards says it
runs into it (the class side asking first is 17e-iii). The calendar is written 56 days
ahead and sessions are booked 55, so the classes of every bookable day are there once the
nightly fill has run. **From the review (2026-10-06):** the people list runs `pickPtCover`
itself for the session's day (`day` on the request, else the gym's today), so what it names
is what the booking charges; a booking carries the session's `minutes` and is refused
`not_a_time` when the trainer's length has changed since the page was read; a session
already late-cancelled answers 409 `kept_used` to a give-back or a plain cancel, and 200
only to the same late cancel again (a late-cancelled session cannot be given back
afterwards yet); the other way round, a late cancel on a session already cancelled with
nothing kept answers 409 `not_kept`; the membership's name on a session goes only to staff with
`members.confirm`; changing a membership type must say `includesPt`. Nobody is told yet (the inbox, 20a). Not done: the class side asking first and a trainer's time off (17e-iii, built next);
the member's own booking (17e-ii); sessions ended when a person leaves, a membership is
cancelled or a trainer leaves the staff, came and no-show (17e-iv).)*
*(17e-iii-a, 2026-10-06: **the class side asks first.** A change to the timetable that would
put a taught class over a session already booked with its coach answers 409
`class_over_pt_sessions` with `sessions` (their whole `count`, a `mark` that is one value
for exactly those sessions, and the first 100, the earliest first: the person, the trainer,
the class, the session's own day and time) and writes nothing. The same request with
`confirmTrainerSessions` equal to that mark, worked out again under the gym's lock, goes
through, and the sessions stay booked and charged as they were: the app never cancels a paid
session by itself, and the session goes on saying it runs into the class until staff cancel
it and book another time. A mark and not a number: one session cancelled and another booked
while the box is open leaves the number the same, and is asked about again. It is asked on every write that can do it: a
new time slot, a time slot changed from a date (its coach, its length, its days or time),
"This and future classes", the bulk edit, one class changed, a cancelled class put back
(its route now takes a body), and an open-gym class made a taught one. One wrapper in
`classes/repo.ts` (`askingTrainers`) does it for all of them: the write names its coaches,
the sessions their classes run into are read before and after it in the write's own
transaction (`sessionsUnderClasses` in `pt/repo.ts`), and a session under a class (its own
row on the calendar) that was not over it before is new; with a new one unconfirmed the
whole write is rolled back. So the same class made longer, or moved on its own day, over a
session staff already said yes to is not asked about again; any other class put on that
trainer over it is, a second time slot of the same class included, and so is a time slot
moved to other days or another time, whose classes are written again. A booking takes the
same lock, so a session booked while the box is open changes the count and the box is shown
again. Never asked: another coach, no coach, an open-gym slot, a cancelled class, a cancelled
session, a class that only touches the session's start or end. The console shows the box
where the form's Save was (`TrainerSessionsBox.jsx`): the sessions, what saving does, that
nobody's session or pack changes, **Save anyway** (or **Un-cancel anyway**) and **Go back**;
a change to the form takes the box away. **The nightly fill is outside the wrapper**, and
safe while a booking can only land on a day whose classes are written: a booking for a day
in the last week of its window writes that gym's calendar first (`pt/service.ts` `book`), so
a night the job missed cannot leave a session under a class written later. Nobody is told
(the inbox, 20a). Not done: a trainer's time off (17e-iii-b, built next).)*
*(17e-iii-b, 2026-10-06: **a trainer's time off.** `gym_trainer_time_off` (migration `0081`):
whole days of the gym's, or some hours of one day, with that time kept as two instants in the
gym's zone; up to a year long, starting up to a year ahead, 50 not yet over a trainer. It
takes the trainer's time as a session or a class does: it comes off their free times, and a
booking in it is refused 409 `trainer_off` (`decidePtBook`), read under the gym's lock.
`POST …/pt/trainers/:userId/time-off` adds one and `DELETE …/time-off/:id` removes one;
staff who run the timetable for anybody, a trainer for themselves; each answers the trainers
list, whose rows carry `timeOff` (those not over). **It asks first:** with sessions booked
with the trainer in it, or taught classes on the calendar they coach in it, it answers 409
`time_off_over_bookings` with `over` (a `mark` for exactly those, each kind's whole count
and first 100, and `classesUpTo`, the last day whose classes are on the calendar) and writes
nothing; the same request with `confirm` equal to the mark, worked out again under the lock,
adds it, and every session, pack and class stays as it was. A booking takes the same lock, so
of a booking and a time off sent together one always sees the other. The same `requestKey`
again adds nothing. The week answers each day's `timeOff`; the page marks the day, and a
session or class left in it says so. The console's **Time off** button is on each trainer's
row and on a trainer's own card. **From Kd's click-through (RULINGS 2026-10-06):** the days
are pressed on the console's calendar (`DatePick`), never typed, and Remove asks first in a
box under its own row (whose time off, which days, that nothing booked changes).
**From the review (2026-10-06):** a gym's change of time zone works every time off's two
instants out again in the same step (`reworkTimeOffInstants`, as events' are), so a day off
stays that day on the gym's clock; hours of one day whose start or end the gym's clock skips
that day (the hour the clocks go forward over) are refused 409 `time_off_not_a_time`, and
whole days are as long as those days are; the Remove box says the times can be booked again
only where no other time off of that trainer covers them, and otherwise that the other one
stays; a request the server answers `request_reused` gets a new key and the list is read
again; somebody who cannot book is told to ask a manager, in the box and on a session. Not done: the Classes page does not ask before it gives a
trainer a class inside their time off (their week marks it); nobody is told (the inbox, 20a).)*
*(23d, 2026-10-07: **every step to a first session, with ticks.** Whoever runs the timetable
(`schedule.manage`) reads a list above the trainers until every step is done; it is then
gone, and is back if a step comes undone. Nobody else is sent it. The page's read of its
trainers carries `setup`, four facts about this gym alone, read in one statement
(`setupOf`), each true while its thing is there:

| Step | Its button opens | Ticked while | Button for |
|---|---|---|---|
| Add a trainer and set their hours | Members → Staff, the Invite staff form open | a member of staff has hours saved | `staff.manage` (greyed with no live plan) |
| Sell a membership or pack that includes personal training | Memberships | a type that is not archived has `includes_pt` | `memberships.manage` |
| Give it to a member | Members | somebody on the list holds one in use (running or frozen; a pack with a session left, inside its days on the gym's own day), or a session booked on one still holds its time: a pack of one session is used up by the first booking, and the gym did give it | all staff |
| Book a session | (on this page) | a session is booked, or took place; a cancelled one does not count | — |

A gym with no membership types has three: the two in the middle are one, "Put your members
on your list" (somebody on the list). The step to do next has the orange button. A step
whose place the reader cannot open has no button and says who can. "Somebody holds it" is
the rule the picker orders its people by (`holdsPt`), so the tick and "people with personal
training first" agree; what one person can be booked on is still `pickPtCover`'s to say.
A booking or a cancel reads the steps again while they are on screen. **From Kd's
click-through:** a time that can be booked is an "available time" on every line of the page
(it was "free time"), a trainer is "available", and a trainer's name in the Trainers list
opens their week as See week does, with the week brought into view.)*
*(17e-ii, 2026-10-08: **the member books and cancels their own.** Three routes for a live app
member of a gym on a live plan, 404 for anybody else: `GET …/member-pt?week=0..7` (seven of
the gym's days: the trainers taking sessions, each day's times that member can book, what
would pay on each day by the booking's own rule, and the reader's own coming sessions,
whoever booked them), `POST …/member-pt/sessions` and `POST …/member-pt/sessions/:id/cancel`.
**Nothing takes a person from the request:** the session is for the reader's own record on
the gym's list, read under the gym's lock; a body that names one is a 400; a session is found
only where it is that record's. What takes a trainer's time is read as spans alone
(`busyOfTrainers`), so no name, class or time off reaches a member, and a time that has gone
is refused in one sentence whatever took it (`PT_MEMBER_WORDS`). The booking and the cancel
are the staff side's own rule (`bookUnderLock`, `cancelUnderLock`). **What differs for a
member:** a time can be booked once the gym's class bookings would be open for it (Settings →
Booking rules, 7 days to start with; 409 `not_open_yet`), never past the eight weeks; a late
cancel keeps the session used and a member cannot give one back (`{ lateOk }` alone); their
own session takes their own time with every trainer; a trainer who is also a member is not
offered themself; somebody in the app with no record on the list reads so and books nothing
(409 `not_on_list`). A time somebody already holds is refused from a plain read before the
lock, in the server's line of members' writes. The audit rows are `member.pt_booked` and
`member.pt_cancelled`. The member web's **Personal training** tab on My Gyms, beside Classes:
a row of the seven days picks one (the first with a time opens), and each of that day's
available times is a button reading its whole session that books at one press; with
nothing that pays the times show as plain text under who to ask; Your sessions has Cancel
session, which asks first and says what a late cancel costs. **From Kd's click-through:**
the read also answers `history`, the reader's own sessions that are over or were cancelled
(the newest 20 of the last 60 days), and they stay in the one Your sessions list under the
coming ones, greyed, each saying what happened (Cancelled · Cancelled late · You came · You
missed this session · Past); the box before a cancel names the gym, whose setting the time
to cancel for free is; what a booking uses reads "You have PT 10 pack: 10 sessions left.
Each booking uses 1 session." **The gym's booking rules are said where they apply:** the
console's Classes and Personal training pages carry one line ("Members can book up to 7 days
ahead and cancel for free until 2 hours before it starts.") with **Change booking rules**,
which opens the box in Settings (`#booking-rules`, the place `bookingRules`, on
`schedule.manage`); staff who may not change them read the cancel rule and "A manager can
change the booking rules." The box is named **Booking rules** (it was "Class bookings"):
one rule set covers classes and personal training (its own for personal training is 17e-vi).
**From the review (2026-10-08):** a record that two live app accounts hold (two records
joined on the console leave both accounts on the kept one) is nobody's in the app: the read
answers `record: "shared"` with no session and no history, a booking is refused 409
`record_shared`, a cancel finds nothing, and staff go on running its sessions from the
console; `record` is `own`, `none` or `shared` (it was `onList`). The read also answers 404
for a closed gym; a member's cancel is refused in a member's words
(`PT_MEMBER_CANCEL_WORDS`); a press answered with a session cancelled since is never said
as booked. Nobody is told (the inbox, 20a):
the session is on the trainer's week. Not done: sessions ended when a person or a trainer
leaves, came and no-show (17e-iv).)*
*(17e-v, 2026-10-08: **a limit on sessions.** A membership type that includes personal
training has `pt_limit` and `pt_period` (migration `0084`): so many sessions a week or a
month, both NULL for no limit, which is what every type had. A pack has none (its own count
is its limit), and the table's CHECK refuses one on a pack or on a type without personal
training. **What is used is never stored.** It is counted from `gym_pt_appointments` by the
membership the session was booked on, over the session's own week (Monday to Sunday) or
calendar month on the gym's days, the periods a class limit uses (`bookingPeriod`); a late
cancel and a missed session are counted (`PT_COUNTED`), a free cancel and a session staff
give back are not; nothing is carried over. **What pays** (`pickPtCover`): a membership with
no limit, then one with sessions left in that week or month, then a pack with a session
left, which is charged; with none of those the booking is refused 409 `limit_week` or
`limit_month`, for staff as for a member, and nothing is written. The count is read under
the gym's lock in the booking's own transaction (`heldWithUsed`), so two presses at one
instant cannot both take the last session. A limit changed on the price list holds from the
next booking; sessions already booked past a lowered limit stay. The count belongs to ONE
held membership: two memberships of one limited type on a record each have their own
sessions, and a membership cancelled and given again starts with none used. A session
carries `usesLimit`, so the console's late-cancel box offers "Late cancel: the session
stays used" and "Cancel and give the session back" as it does for a pack, and a member's
boxes say whether it still counts. Where a pack pays because the membership's sessions are
used, `limit` names that membership with none left and both screens say so. A change to a type must
say `ptLimit` and `ptPeriod` outright, as it says `includesPt`. The picker's rows and a
member's days carry `limit` (the membership, its number, its period and what is left) where
the paying membership has one, or where nothing pays because one is used. On the screens:
the membership form has **Personal training sessions** (No limit · A limit on sessions) with
the number and "a week / a month"; the price list's line reads "4 personal training sessions
a month"; the picker reads "Gold · 3 of 4 sessions left that week" and somebody with none
left cannot be picked; a member's tab reads "You have Gold: 3 of 4 sessions left this
week." and, once used, "You've used all 4 personal training sessions Gold includes this
week. You can book for Mon 12 Oct or later." with the times as plain text. **From Kd's
click-through:** a member's pressed time opens **Book this session?** (the day, the time,
the trainer, what it uses; Book session · Not now), so nothing is booked by one press. Not done:
personal training's own booking rules (17e-vi).)*
*(17e-vi, 2026-10-09: **personal training's own booking rules.** A gym has `pt_opens_days` and
`pt_free_cancel_minutes` (migration `0085`, CHECK `gyms_pt_booking_settings_check`: 1 to 56
days, 0 to 10,080 minutes, the limits the classes' same two have). The migration starts each
gym's two at its class numbers of that day, so nothing changed for a gym until it changed
one; a new gym's start at 7 days and 2 hours. **A session reads these two and never the
classes'; a class never reads these.** There is one place a session gets them, `gymClock`
in `pt/repo.ts`, which the week, the member's read, a booking and a cancel all call; a
cancel reads it in its own transaction under the gym's lock, the lock a save takes, so of a
save and a cancel sent together one sees the other. `opensDays` holds a MEMBER's own
booking (409 `not_open_yet`); staff book further ahead, as before. `freeCancelMinutes`
decides free or late for a member and for staff, and is the `freeCancelMinutes` and
`freeCancelUntil` the personal training reads answer. **A changed number holds from that
moment for every session, the ones already booked too** (it is read at the cancel, never
stored on the session), and cancels nothing. `GET` and `PUT …/booking-settings`
(`schedule.manage`) answer `settings` (the classes' four) and `pt` (these two); a save
sends all six every time (`bookingSettingsBodySchema`: the four, and `pt`), and the audit
row names a changed one `pt.opensDays` or `pt.freeCancelMinutes`. On the screens: Settings →
Booking rules has two headed parts, **Classes** (the four) and **Personal training** (When
booking opens: N days before the session · Free cancelling: until N minutes, hours or days
before the session), saved by the box's one Save; its closed line reads "Classes: opens 7
days before · free to cancel until 2 hours before · waitlist of 20. Personal training: opens
3 days before · free to cancel until 1 day before."; a number outside its range is said as
"Personal training, when booking opens: pick 1 to 56 days." The rules line on the console's
Personal training page says personal training's two and the one on Classes the classes'
(`BookingRulesLine`, `of`). On a member's tab a day past the last one open reads "Booking for
this day isn't open yet. You can book up to Sat 10 Oct." and shows no times: with a gym's
number as low as one day, such days are on the first page. **From the review (2026-10-09):**
on the last open day a time opens `opensDays` before it starts, so the later ones are not
open yet; the member's read answers `opensDays` and each trainer's day `opensLater`, and the
tab says under the trainer "Times on this day aren't open yet: each one opens 1 day before it
starts." (or "More times on this day open later: …" under the ones that can be pressed),
never "No available times on this day." for them; a time pressed too soon is refused as
"Booking for that time isn't open yet."; the trainer's week answers `freeCancelMinutes`,
so the console's late-cancel box names the length the same read decided "late" by.)*
*(17e-iv-a, 2026-10-09: **sessions when a person leaves.** A record taken off the gym's list
ends the coming sessions booked for it, and a membership staff cancel ends the coming
sessions booked on it: each becomes `cancelled`, the trainer's time can be booked again, and
a pack has each session back (a limit has it back too, since a cancelled session is not
counted). "Coming" is `booked` and not started; a session that has started, took place, was
missed, was cancelled, or was cancelled late with the session kept used, stays exactly as it
is. Nobody else's session or pack is read or written. **One rule, called where the record
goes** (`pt/changes.ts`): `endLeaversSessions` is called inside the three statements that
make a record a past member (`setEntryFormer`, `setEntriesFormer`, `markEntriesFormer` in
`memberList/repo.ts`), so every door ends them: Remove on a person's page, Remove on the
people ticked (both tabs), Remove on a person in the app, Remove from staff and app, and an
import's They've left. A membership's cancel ends them beside its class bookings
(`endMembershipBookings`); cancelled at the end of what is paid, only the sessions after its
last day. All of it runs in the removal's own transaction under the gym's lock, the lock a
booking takes, so of a removal and a booking sent together one sees the other, and a pack
session comes back once however often the request arrives. **Each names them first.** The
sessions are `PtSessionsEnding` (`ptSessionsEnding.ts`): their whole `count`, how many go
back to a pack, the first 100 (person, trainer, day, time) and a `mark` that is one value
for exactly those sessions. The Remove box and the import's leavers box carry it as
`preview.ptSessions`, and it is part of the box's `digest`, so a session booked or
cancelled while the box is open answers `remove_changed` or `leavers_changed` with the new
box and removes nobody. Removing ONE person (`DELETE …/member-list/entries/:entryId`,
`DELETE …/members/:userId`) answers 409 `pt_sessions_ending` with `sessions` and does
nothing until the request sends `confirmPtSessions` equal to the mark, worked out again
under the lock. A membership's cancel answers its 409 `membership_has_bookings` with
`ending.ptSessions` beside the classes (either may be none) and needs `confirmPtSessions`
as well as `confirmBookings`. **What does not end them:** somebody removed from the app
whose record stays on the list (a shared email the list cannot place, "Not this person"),
and an account its owner deletes: a session is held by the record, staff book and run
sessions for people with no app, and the record is still on the list. Put back brings no
session back. Two records joined keep their sessions on the kept one, as before. On the
screens one part (`PtSessionsEnding.jsx`) is in every box: "2 personal training sessions
will be cancelled", each session's person, day, time and trainer (three, "and N more", See
all), what happens to packs, that a started session stays, and that the app tells nobody
yet. **From the review (2026-10-09):** every removal and a membership's cancel read ONE
clock, the one a booking reads (`now` on the member list's, the memberships' and the orgs'
routes; they each read the real clock before, which is the same in production and was not
in a test); a session that starts at that very instant has started and stays; a session is
said to go back to a pack only where the pack is still there to take it; a removal's audit
row counts the sessions it ended and the pack sessions it gave back (`ptSessionsEnded`,
`ptPackSessionsBack`, and `org.pt_sessions_ended` for an import), never a name; the box says
"The time is free again." and names no trainer, since a session may have none left; a
membership's box with classes and sessions says once that the app tells nobody. Not done:
a trainer leaving the staff, came and no-show (17e-iv-b, built next); nobody is told (the
inbox, 20a).)*
*(17e-iv-b, 2026-10-09: **a trainer leaves the staff, and came or no-show.** A trainer's
staff row is deleted at three doors, and each ends the coming sessions booked WITH them
(`endTrainersSessions` in `pt/changes.ts`, called where the row is deleted): they become
cancelled and a pack has each back; one that has started, took place or was cancelled late
stays. **Remove from staff** (`DELETE …/staff/:userId`) and **Remove from staff and app**
(`DELETE …/members/:userId?alsoStaff=true`) name the sessions first: 409
`pt_sessions_ending`, nothing written, until the request sends `confirmPtSessions` equal to
the mark, worked out again under the gym's lock. Removed from staff and app in one step,
ONE mark covers the sessions booked with them and the ones booked for them; removed from the
app alone they stay a trainer and the sessions they give stay. **An account its owner
deletes** ends them with no box (nobody is there to ask), by the gyms' clock; an owner who
deletes theirs keeps the gym, so theirs stay. The audit row (`org.staff_removed`) counts
the sessions ended and the pack sessions given back, never a name. A role change, and
"isn't taking sessions", end nothing: the person is still on the staff. On the screen the
box over the page says which removal it is ("Remove Sam from staff?", "… from staff and the
app?") and each line leads with the person booked. **Attended or no-show:**
`POST …/pt/appointments/:id/mark` with `attended` or `no_show` (`decidePtMark`): only once
the session has started (the instant it starts counts), never a cancelled or late-cancelled
one; whoever runs the timetable marks any trainer's and a trainer marks their own; the same
mark again changes nothing and a mark can be changed to the other. Either way the session
stays used: the pack stays charged and a membership's limit still counts it (17e-v), so no
mark moves a pack or a limit. No fee (18h), and nothing marks a session by itself (a desk
scan near a class is 17f). A session reads `canMark`; the Personal training page shows
"Not marked yet" with **Attended** and **No-show**, then the mark with one button to change it,
and a no-show says what stays used. **The week turns back:** `from` may be up to 28 days
before today (`PT_PAST_DAYS`, `firstDay` on the read), so an earlier session can be marked;
nothing on a day gone by is free. **The page shows one day at a time** (Kd's click-through,
RULINGS 2026-10-09): a trainer is one short row, their hours on as few lines as say them;
the week is a strip of its seven days, each with one note (sessions to mark, else how many
are booked, else a whole day off); the open day, today where the week holds it, shows
Booked first and then Available times. **From the review (2026-10-09):** a trainer's box
says "Nobody can be booked with them after this.", never that their times are free again;
a removal that will be refused is refused BEFORE its box (403 for staff who may not change
the list, 404 `member_not_found` for "from staff and the app" on somebody who was never a
member); `DELETE …/staff/:userId` is limited (60 an hour a person, 300 an address); a day of
the strip says "booked" only for sessions still to come. Not done: the sessions of a trainer already off the staff
that were never marked cannot be opened (their week needs them on the staff); nobody is told
(the inbox, 20a).)*

### 13.6 The calendar, the desk and the messages

Staff: a week view of classes and personal training, filtered by coach or type, each
session opening its list (booked, waiting, came, no-show). Members: a list by day with
Book · Cancel · Join waitlist · Claim, on the phone (the member web until the phone app
exists), every time in the GYM's time zone and named where the phone's differs. A desk
scan (§12) from 30 minutes before a booked class until it ends marks the booking
`attended`; 15 minutes after the end a worker marks the rest `no_show`, safe to run
twice. Booked · on the waitlist · moved in · a place is free · class changed or
cancelled · PT booked or cancelled: fixed-word emails now, phone notifications with the
phone app (Part 7 of the re-plan).
*(2026-10-05, RULINGS that day: the booking emails are not built. A member is told in the
app, by the inbox and the phone's notification; until then staff tell them.)*
*(17d, 2026-10-05: **the member's side.** `GET …/member-classes?week=0..7` answers the
gym's classes that have not started on seven of its own days (week 0 starts today), the
soonest first, each exactly as that class's own read answers it, with the week's first
and last day and the gym's time zone; for a live app member of a gym on a live plan, 404
for anybody else. `week` is one digit and nothing else. A page holds 500 classes at
most and answers `more` when the week has more, which the screen says. The person's
memberships are read once for the page (two statements), not once a class, and so are the
waitlists, and their people's memberships, of the classes with a free place to hand over. The member web's Classes tab on My Gyms, beside Updates and
Leaderboard, lists them by day on the gym's clock and names the gym's zone when the
device's differs; one button to take a place (Book · Join waitlist · Claim place) and one
to give it up (Cancel booking · Leave waitlist), a box before every cancel that says
what it costs; the week is read again after every Book and Cancel, since one booking
changes what the others say; a free place that is the first in line's reads "Full" to
anybody else; waiting reads "On the waitlist, not booked", never as a booking. It is a
plain screen, the member web's until the phone app has its own. Not on it yet: the
class's coach.)*
*(17c-iii, 2026-10-05: **who is booked, and a cancelled membership.** A class opened on
the Calendar draws its list under its name: Booked ("3 of 12 places"), the Waitlist in
its order, and Cancelled late, from `GET …/class-sessions/:sessionId/bookings` (17c-i):
staff with `schedule.manage` read what each person booked with, the class's own coach
the names alone, any other staff are told who can see it; a cancelled class asks for no
list, and a save reads it again. A name opens that person's page over the Calendar
(Kd's click-through): the list carries each person's record on the gym's list
(`entryId`) for staff who hold `members.confirm`, and for nobody else; closing the page
reads the class's list again. **A membership staff cancel on a person's page ends the
places booked on it** in classes that have not started: cancelled today, all of them;
cancelled on its last paid day, those on a day after it. A pack has those classes back
and each place goes to the class's waitlist by the usual rule, in the cancel's own
transaction under the gym's lock. A place booked on the person's other membership or
pack is not on this one and stays, as does a class that has started; somebody waiting
has no membership on their row, so no waitlist place ends. The cancel first answers 409
`membership_has_bookings` with `ending` (the classes, a hundred at most) and does nothing
until the request sends `confirmBookings` equal to their number, counted again under the
lock; the box names the classes, says what stays, and has its own button. Not done: a
membership frozen, or one whose last payment mark is taken back, keeps its bookings.)*
*(17f, 2026-10-09: **check-in meets bookings.** The window is **one hour** before the
class starts until it ends, both ends included (Kd, RULINGS 2026-10-09; the 30 minutes
above was the plan's), and the rest are decided 15 minutes after the end
(`CLASS_CHECKIN_BEFORE_MINUTES`, `CLASS_NO_SHOW_AFTER_MINUTES` in `classAttendance.ts`;
fixed numbers, not yet a gym's setting). **A check-in** is the desk's scan of a pass or a
key tag, or staff's Check in on the console (`writeNamedVisit`, the one way a visit is
written); a second one the same day, which writes no new visit, counts too. It marks
`attended` the places still `booked` of the ACCOUNT it named, in this gym's classes that
run and whose window holds that moment (`checkinMarksBooking`, `markCameAtCheckin`), under
the gym's lock where there is one to mark. Never by a record or a name: a key tag whose
record the list cannot say is one person's marks nobody's place. A place on the
waitlist, cancelled or cancelled late is not touched. **The run** (`orgs.class_no_shows`,
every five minutes; `markEndedClasses`) reads each gym's places still `booked` in classes
that ended 15 minutes ago or more and decides each by `decideClassSweep`: `attended`
where a check-in in the window names the person's own account (a check-in whose mark
never reached the booking; a pass always, a key tag's or staff's only while no second
member holds its record, since one of two people on a record showing a pass later is
written onto the tag's visit); left as it is where a check-in in the window names only a
record the booking was made for or the person holds; left as it is where the person has
ANY visit at the gym that day (an earlier check-in, their own tap, a visit staff added:
not proof they came to the class, and never proof they did not); left as it is where the gym checked
NOBODY in during that window, since a gym that does not use check-in, or whose desk was
off that hour, has no evidence about who came; `no_show` otherwise. A member's own tap
and a visit staff add for an earlier day are no check-in: neither marks came. A class that ended more than
48 hours ago is left for staff. Only a `booked` place is ever written, a gym at a time
under its lock, so a second run changes nothing. **Both marks keep the class used:** a
pack stays charged and a limit still counts it, and no mark moves either. **Staff's own
mark:** `POST …/class-sessions/:sessionId/bookings/:bookingId/mark` with `attended` or
`no_show` (`decideClassMark`), for whoever runs the timetable and the class's own coach,
only once the class has started, never in a cancelled class, only a place that is held;
the same mark again changes nothing, a mark can be changed to the other, and an audit row
(`org.class_booking_marked`) says what it was. It answers the class's list, which carries
`canMark` (started, and runs). **For the member:** checked in before the class, their
place reads "You're checked in for this class", offers nothing to book, and is theirs to
cancel as any booked place, free or late by the gym's rule, until the class starts; the
check-in routes read the clock the booking routes read. **A mark made before the start is
taken back** to `booked` (`putBackToBooked`, under the gym's lock) when staff remove the
visit and no visit of theirs is left that day, and when the class is changed so that it
starts more than the hour away; somebody who leaves the gym, or whose membership staff
cancel, gives such a place up as a booked one, the pack's class back. On the Calendar a class's Booked list says, once the class has
started, "Not marked yet" with **Attended** and **No-show**, then the mark with one button to
change it, a no-show on a pack saying the class stays used, and one line saying how the
marks get there by themselves; before the start a check-in reads "Checked in". Personal
training is still marked by hand (17e-iv-b). Not done: no fee (18h); nobody is told
(20a); a mark by staff writes no visit, so somebody marked Attended who never checked in has
no gym day for it; somebody who checked in more than an hour early stays "Not marked
yet" for staff (never a no-show); a class moved by a few minutes keeps a mark whose
check-in is now just outside the hour.)*

### 13.7 Cost at full size, cards, the two extra passes

Measured by the cards: a week's calendar for a gym of 2,100, a session's list, and the
burst when a popular class opens — two hundred people booking inside a minute from the
gym's own wi-fi, so every limit here carries an explicit per-address ceiling (ROADMAP
Stage 4 item 10's lesson). Cards, every one Opus xhigh: **17a** membership types and a
person's membership · **17b** classes and the calendar · **17c** booking and the
waitlist, on the server · **17d** the member's side · **17e** personal training ·
**17f** check-in meets bookings. 17a and 17c–17f need the durable record (3a-v-b) and
`entry_id` on the membership (3b-ii); 17b needs neither and can be built beside the
member list. ONE feature for CLAUDE.md §6: both extra passes run once over 17a–17f.

**What the two passes changed (17h, 2026-10-10):**
- A staff route's limit on Classes and Memberships is asked only of the gym's own staff, so
  nobody else at the gym's address can use it up.
- A record taken off the list (by hand, ticked, or left out of an import) loses its coming
  class bookings as it loses its sessions: the pack has the class back and the place goes
  to the waitlist, whether or not the person's app ends.
- One person holds one membership type once at a time: a second that would run over the
  same days is refused ("They already have Gold Monthly. Cancel that one first.", and "or
  pick a start date after it ends" only where the one they hold has a last day). Class
  packs are not asked.
- Two records are not merged while the kept one would hold a type twice, or have two
  personal training sessions at one time; staff are told what to cancel first.
- A box that ends bookings is confirmed by `ending.mark`, the mark of exactly the bookings
  it counted, sent back as `confirmBookings`; a count is no longer taken.
- A timetable write reads the clock again once it holds the gym's lock.
- A gym has one live class of a name, in any capitals.
- A class's name and description, and a video link, hold nothing hidden; a link's site is a
  plain name ending in letters; a day's year is 1900 to 2199.

### 13.8 Where the facts came from (read 2026-09-21)

PushPress help: "Create, Edit & Delete Membership Plans" (recurring, non-recurring,
session pack) and "Drop-ins — Best Practices" (a drop-in is a punchcard with a session
count of 1); its barcode article names "plans with limited class access" · Gymdesk
docs: "Setting Up Memberships" (recurring, one time, per-session, trial) · TeamUp help:
"Waitlist overview" (added from the waitlist by itself only when the place opens more
than a set time before the event, default 1 day; inside it the customer "will need to
manually claim the spot") and "Cancelling classes, class schedules, and Class Types" ·
Mindbody support: "How to manage early cancellations, late cancellations, and no-shows
for classes" (the business sets the window; a fee or a visit deduction) and its
scheduling page (session lengths, real-time trainer availability) · Glofox's blog on
class scheduling (the next person on the waitlist is told by SMS or push). **Read 2026-10-05 for 17a-iii's screen:** TeamUp, "Switching to TeamUp from a
spreadsheet" ("We need at least memberships set up in order to complete the import";
"we'll either need memberships to match the names of the memberships in your previous
system, or we can ask for the matches before completing the import") · PushPress,
"Migration of your Members/Clients from Another Platform" ("Assign membership plans,
apply discounts, and set dates. You can do this one-by-one or with bulk assign";
"Select a cohort and apply in one step"; "Bulk edit plan details and set remaining
sessions") · Gymdesk, "Data Imports Overview" (its membership import's fields:
"Member Name · Membership Title · Payment Amount · Recurrence Details · … Start Date ·
End Date · … Next Payment Date"). Not opened
that day, and general to every product the chat knows: the week calendar, and a desk
check-in marking a booking attended — each card checks its own before it builds.

---

## 14. Money between a member and their gym

*(ADDED 2026-09-22, the same planning chat: Part 5 of Kd's planning document, agreed
that day — RULINGS 2026-09-22, two lines. A frame. What people pay US — the price list,
trials, Paddle — is `05-part5-billing.md`, amended the same day. Opus xhigh: money.)*

**The worst thing this section could do to a real person:** charge a member twice, or
after they cancelled; let a stranger move money through a gym's payment account; or
show "Overdue" at the front desk about somebody who has paid. The first tests written:
the same payment message arriving twice records ONE payment; a cancelled membership is
never billed again; nothing that opens a gym's payment account — a token, a secret —
ever appears in a log line, an error, a reply or Sentry.

### 14.1 The shape: a register and a notebook, and a card machine plugged in later

The app never holds a member's money and takes no part of it (Kd). It keeps the gym's
NOTEBOOK — what each person owes, their bills, their payments — and its REGISTER — the
desk's Sell screen. A payment company is the card machine: one adapter each behind ONE
interface, so that adding or changing a company touches nothing else, and no company's
SDK types cross the adapter (CLAUDE.md §4, Money). Everything in 14.2 to 14.4 works
with no company connected, which is what is built first (Kd: the payment parts *"WILL
BE BUILT BUT ACTUAL MERCHANTS WILL BE CONNECTED LATER"*).

### 14.2 The notebook

For every held membership (§13.2): a billing schedule (the next date and amount, from
the type's price and period, in integer minor units of the gym's currency), **bills**
(`gym_member_bills`: person's record, what for, amount, due on, status `open` · `paid`
· `void` · `refunded`) and **payments** (`gym_member_payments`: bill, amount, how —
`cash` · `card_at_desk` · `bank_transfer` · `link` · a connected company — when, who
recorded it, the company's own id where there is one, UNIQUE so the same event twice
is one row). Paid · due · overdue is worked out by the server from those rows on an
injectable clock, never stored as a word that can go stale. A daily worker opens the
next bill for a repeating membership, safe to run twice (one bill a membership a
period). Staff record a payment, void a bill, or note a refund; every change has an
audit row of amounts and ids, never a card detail. `billing.members` is a new tick
(owner and manager), apart from `billing.manage`, which is the gym's own plan with us.
The status word a gym's FILE carried (§11) stays what that gym sees until it starts
billing here; the two are never mixed on one person.

**As built, 18a-i (2026-10-10; RULINGS that day).** A bill is one period of one held
membership (`gym_member_bills`, one a membership a period); a membership's count of
paid periods (§13.2) is still what its dates are worked out from, and it moves on only
with the payment that settles the bill of the first unpaid period.
- **Opened by itself**: when a membership is given, and by an hourly run as each
  period begins (each gym on its own day). A bill keeps the days it was
  opened for and the day it fell due: a later freeze moves the membership's dates and
  never a bill's, and every reader is sent that one day for what is owed.
- **A period is asked for as it begins, or not at all** (Kd, RULINGS 2026-10-10). A
  repeating membership's bill is opened for the period today falls in, as that period
  begins, and only while its person is on the gym's list. A period that began earlier
  and has no bill was never asked for (the person was a past member then, or the gym's
  own file was not linked yet, §13.2) and is never billed afterwards: the membership's
  count of paid periods moves over it, to the period today falls in, the next time the
  membership is read or written or the hourly run reaches it. This is ONE rule on the
  membership and its bills (`countAfterGap`), not a step in each way of coming back, so
  put back, added again, a new file and two records joined are the same case. A bill
  that was opened stays owed, is paid first, and moves no date. **Its one cost:** if the
  hourly run itself were stopped for longer than a whole period, the periods it missed
  are not billed afterwards either; each count moved is written to the gym's record.
- **A cancel** takes with it the open bills that fall due after the membership's last
  day (the day it is cancelled, or the last paid day where it is set to stop): one with
  nothing paid on it is kept and marked cancelled, so nobody owes for a month they never
  had; one with a payment on it stops the cancel until that payment is taken back. A
  bill that fell due on or before the last day stays owed. Nothing is opened for a
  membership that is cancelled, ended, frozen, free, set to stop at the end of what is
  paid, or a past member's. A bill already owed stays owed after the membership ends,
  so somebody who left without paying is still found.
- **Record payment** (a person's page → Memberships): the amount, starting at what is
  left, and how it was paid (Cash · Card at the desk · Bank transfer). Less than what
  is left keeps the bill Due for the rest; more is refused. Periods are paid in order.
  Giving a membership as paid records its payment in the same step, so the Add form
  asks how they paid.
- **Paid · Due · Overdue** is worked out on the gym's own day and stored nowhere. A bill
  reads Overdue once the gym's **grace period** has passed after its due date: 0 to 60
  days, starting at 0, set in Billing rules on Memberships (as Gymdesk lets a gym set
  when a manual payment turns overdue).
- **Void payment** (named Undo last payment until 18o, below) takes back the newest payment on a membership, one at a time;
  its row is kept, marked. A period counted paid before bills were kept, or on the word
  of the gym's own list, has no payment behind it and is taken back as it always was.
- **Who**: `billing.members` (owner and manager by default; "Record members' payments"
  on the staff form) to read a person's bills and payments, record, undo and change the
  grace period. Staff with the list's tick alone still read Paid or Payment due on the
  person's page, as before, and are told who can record.
**As built, 18a-ii (2026-10-10; RULINGS that day).** Staff with `billing.members` can
cancel a bill and note a refund, on a person's page under Memberships, and the Members
list's Payment reads the bills.
- **How the bills are drawn**: each bill is a box of its own, its days on the left and its
  amount and tag on the right; each payment is one line inside its bill, a refund indented
  under its payment; Record payment and Cancel this bill sit inside the bill they act on,
  which is always drawn however old it is; what acts on the whole membership (Freeze,
  Cancel membership) is in one bar under a line.
- **Cancel this bill** (the trade's "void"; named **Void bill** since 18o, below) is beside Record payment and acts on the same
  bill: the one a payment would be taken for next, and only while nothing is paid on it
  (a part-paid bill has its payment taken back first, or the rest recorded). Bills are
  cancelled in the order they are paid in. A reason is picked from a list (Billed by
  mistake · Not charging for this one · Something else), never typed. The bill is kept,
  marked Cancelled with who, when and why. **It settles its period as a payment does:**
  the membership's count of paid periods moves on by one, so the person owes nothing
  for it, keeps its days, and the next period is billed as usual. The membership's line
  then reads "Nothing to pay now · next payment due …", never "Paid". It cannot be
  undone. A past member's bill can be cancelled too: the gym lets go of what a leaver
  owed.
- **Note a refund** is on each payment of a settled bill: an amount (all or part, never
  more than is left of that payment), how the gym gave it back (Cash · Card at the desk
  · Bank transfer) and a reason picked from a list (Paid twice · Charged too much ·
  Leaving or cancelled · Something else). The app moves no money: the gym gives it back
  itself and this is its note (`gym_member_refunds`, one row a request). **A refund moves
  no date and no count** (Kd, RULINGS 2026-10-10): the person keeps the days they paid
  for, and staff cancel the membership separately to end it. The bill reads "Part
  refunded" while some of what was paid stands, and Refunded (`refunded`) once all of
  it has gone back. A leaver's payment can be refunded. Once all of the newest month's
  money has gone back, the membership's line reads "Refunded · next payment due …" and
  the Members list reads "Free": never "Paid". Asked again of a bill refunded in full,
  the server says "All of that payment has already been refunded."
- **Void refund** (Undo refund until 18o) takes back one refund noted by mistake; its row is kept, marked. While a
  refund stands on a bill, **Void payment** is not offered for that bill's payments:
  the refund is taken back first, so a refund only ever stands on a settled bill.
- **The Members list's Payment** (§18.2) is "Payment due" wherever a bill of the person's
  is still open and has fallen due, whichever membership it is for: one that is over
  too, and one from before they were away beside a membership that is paid. So somebody
  whose membership ended or was cancelled unpaid is found by the Payment filter, with
  the day the oldest such bill fell due; the Filter's count, Select all, Invite, the
  download and the front desk's log read the same answer (`heldOnListOf`). A bill that
  was paid, cancelled or refunded is not owed. Where nothing is open, the answer is the
  membership's own, as before, except that a month staff let off by cancelling its bill
  reads "Free" (nothing to pay), never "Paid", as the person's own page says "Nothing to
  pay".
- **A past member who still owes** is on the Past members list as owing: their row
  carries a "Payment due" tag under the name at every width (`owedSince` on the entry;
  a past member's row has no Payment column), and that list's Filter has one chip,
  "Payment due" with its count (`counts.formerOwing`), shown only where somebody owes,
  which finds them by their open bills, their other two words staying the gym's own. Their page's payment line comes from their open bills alone: due since the oldest,
  and nothing once none is open, since a past member's memberships are not in use and
  their own clock says nothing true of money.
- **A bill owed however long** is always sent to the page (the newest twelve and the one
  a payment is taken for), so it can be paid or cancelled; a payment on a bill older
  than those cannot be refunded from the page.
- **Left as it is, and why**: a person whose record names a membership they never held here (§18.2's rule 2) keeps
  the gym's own words on the list even with an old bill open; their page shows the bill.
  Writing off the rest of a part-paid bill is not built. A refund sent through a payment company is §14.8, Refund to card.

**As built, 18h-i (2026-10-17; `rulings/2026-10-17-18h-i.md`): a fee for a late cancel or a
no-show, for classes.** The gym sets two amounts in Booking rules (0 is off; changing them
needs `billing.members`). A fee is a bill with no period (`gym_member_bills.fee`, `0136`) on
the membership the booking used, the amount typed with that membership's tax rate inside
it, due the day it is opened, one standing fee a booking. **The one rule** is
`classFeeFor`: the gym's amount where the place was held on a membership that is not a
pack; a pack holder's class stays used and that is all. **Opened** by the member's late
cancel, which the server takes only with `feeMinor` equal to the fee it costs now (else 409
`late_cancel` again, with `feeMinor`); by the run that marks ended classes (a no-show); and
by staff marking No-show. **Taken off**, unpaid: staff marking Attended, and the class not
running; a fee staff waived is never opened again for that booking. **On the person's page**
under the membership's bills: Record payment (all of it, with a receipt), Waive fee, and
Void payment; every unpaid fee and the newest 50 settled. Period rules never read a fee
(`billsFor` and the rest read periods alone); what counts money owed or taken does: the
Members list and the membership's line read Payment due, receipts, Download payments and
the day's takings name it "Late cancel fee · Spin" with the class's day, Reports count it
under its membership. A member reads the fees under a class's buttons and in the late
cancel box; staff read each place's fee, and what No-show adds, on the class's list.
**Not built**: personal training's fees (18h-ii), a notice for an unpaid fee, a fee's
refund. A fee is never charged to a saved card by itself: staff take it by hand or waive it
(Kd, 2026-10-22, `rulings/2026-10-22-18d-vi-b-i.md`; it was to be charged 24 hours after).

**As built, 18h-ii (2026-10-17; `rulings/2026-10-17-18h-ii.md`): the same fees for personal
training.** Two amounts of their own in Booking rules, under Personal training (`gyms.pt_*`,
`0138`; 0 is off; the same tick as the class fees). A session's fee is a bill with no period
naming the session (`gym_member_bills.pt_appointment_id`, one standing fee a session), "Late
cancel fee · Personal training with Arjun Rao" with the session's day. The rule is the
classes' own, `classFeeFor`, with personal training's amounts: a pack holder's session stays
used and that is all; a session booked on no membership costs nothing. **Opened** by a late
cancel that keeps the session used (the member's, or staff's "Late cancel: add the ₹500.00
fee"), taken only with `feeMinor` equal to what it costs now (else 409 `late_cancel` with
`feeMinor`), and by staff marking No-show. **Costs nothing**: a cancel staff make with "Cancel
with no fee" (the session given back), and Attended, which takes an unpaid fee off. Everything else
is 18h-i's: the person's page, receipts, Download payments, takings and Reports. A member reads
the fees for a day's times, under a coming session and in the late cancel box, and a past
session's own fee; staff read each session's fee and what No-show adds on the trainer's week,
and the person's name there opens their page.

**As built, 18i (2026-10-17; `rulings/2026-10-17-18i.md`): family plans, one person pays for
others** (Mindbody's "Pays for", PushPress's sub-accounts). A record names another record on
the same gym's list as its payer (`gym_member_payers`, `0140`; both keys carry the gym; one
row a person paid for). Each keeps their own memberships, bills, bookings and pass; the bills
stay on the person's own record. **One level only**: a payer is paid for by nobody, somebody
paid for pays for nobody, nobody pays for themselves, and a payer pays for ten at most
(`PAYS_FOR_MAX`), each kept under the gym's lock. A payer may be anybody on the list, a past
member or somebody with no membership among them. **Who pays** on a person's page reads
"Paid by Priya Sharma" (her name opens her page, Members `?person=`) or "Priya Sharma pays for
2 people", with Choose who pays, Add someone they pay for and Remove, each asked first in a box
naming who changes (`members.confirm` reads it; `billing.members` changes it). On a payer's
page each person they pay for is listed with what they owe now (a bill due or overdue today,
and each fee still owed), each with Record payment, sent on that person's own membership.
**A payment names its payer** as their record is named the moment it is recorded
(`gym_member_payments.paid_by_name`), read in the same statement for every way a payment is
written: its receipt prints "Paid by", a refund's "Given back to", Download payments has a Paid
by column, and Staff activity reads "from Priya Sharma for Aarav Sharma". **Payment overdue**
goes to the payer's own app account (`soloHolders` of the payer's record), never to the person
paid for, naming them: "Hi Priya, the payment to {gym} for Aarav Sharma is overdue", or "the
payments … for you, Arjun Iyer, Dev Iyer and 2 more are overdue"; a payer with no app account
of their own is told nothing, and nor is the person. Removing the payer, or the payer's record
deleted for good, makes the person pay their own bills again; a payment already recorded keeps
the name it was given. Two records joined move both sides of a link to the kept one, drop a
link between the two, and refuse a join that would leave one person with two payers or a payer
who is paid for. **Not built**: a sale at Sell for somebody paid for (whoever stands at the
desk pays there), and charging the payer's saved card (18d). A payer's own view in the app is
18j's, below.

**As built, 18j (2026-10-18; `rulings/2026-10-18-18j.md`): My membership, the member's own
view**, the server part; the phone draws it (Part 6 §16, Stage 5 item 16). `GET
/v1/orgs/:gymId/my-membership` answers a live app member of an active gym (404 for anybody
else): each membership with its dates, what is owed now, each payment that stands with its
receipt and the refunds under it, and its late cancel and no-show fees (owed, paid with its
receipt, or waived); and **Purchases**, each desk sale with its lines, receipt and refunds.
It is the person's page's own read (`readOwnHeld`), with staff names, voided rows and what
staff can do left out. **Only their own record**: the one their live account alone holds
(`soloHolders`'s rule); `record` reads "none" where staff have not linked them and "shared"
where two accounts hold it, and neither carries money. **A payer** (Kd, *"i agree"*): while
the list says Priya pays for Aarav, `paysFor` gives her each person's memberships with their
money, and Aarav's own memberships carry their dates alone under `paidBy`, with no price; his
desk purchases stay his. `GET .../my-membership/receipts/:number` opens a desk receipt of their
own record, or a membership's where it is theirs to read by the same rule, naming no member of
staff; one staff voided, and every other number, answers 404 as one the gym does not have. Cost (`tools/measure-my-membership-cost.ts`, 20 gyms of 200, 36
paid months and 30 purchases each in the measured gym): one member 12.0 ms of the thread, a
payer of ten 72.4 ms, all 200 at one moment 2.0 s with no stall over 18.8 ms.

### 14.3 The register

**Sell**: staff pick a product or a membership type (a day pass, a bottle of water),
the person or "walk-in", how they paid — one bill and one payment in one transaction,
with an idempotency key. `gym_products` (name, price, whether stock is counted and how
much). **Discounts and promo codes** on membership types: so much off or a percentage,
from and until, a limit of uses, counted under a lock; the price a person was sold at
is written on their membership, so a later change of price or promo never rewrites it.

**As built, 18b-i (2026-10-12; RULINGS that day).** A line in the menu, **Sell**, for staff
who may record payments (`billing.members`) or change prices (`memberships.manage`).
- **A product sale** is one row (`gym_sales`): the product as it was named and priced when
  sold, how many (1 to 99), the price before tax, the tax, the total, how it was paid (Cash ·
  Card at the desk · Bank transfer), who bought it (a record on the gym's list, a past
  member too, or nobody: a walk-in), who sold it and the gym's own day. The server works
  out every amount (`saleAmounts`); the screen sends the total it showed, and a sale that
  no longer comes to it is refused, so nobody is charged a total they were not told. One
  row, the stock count and the note in the gym's record are written together under the
  gym's lock; the form's own key makes the same press twice one sale.
- **Products** (`gym_products`, up to 200 on sale): a name, a price in the gym's own
  money, whether tax is charged on it, and a stock count or none. A sale takes what was
  sold off the count and is refused when fewer are left. A product is archived, never
  deleted, and put back; a change of name or price rewrites no sale.
- **Tax** (RULINGS 2026-10-08, settled here): one rate the gym sets, 0 to 30% to two
  decimals, 0 (none) to start, and whether it is **added on top of the price** or
  **already included in the price**. A gym starts on what its country does (added on top
  in the United States and Canada, included elsewhere) and can change it. The tax is a
  line of its own on the sale and is kept on its row with the rate. It is charged on
  products; a membership's bill carries no tax yet (ROADMAP 18b-iii).
- **Once a sale is recorded** the box shows "Sale recorded", what was sold and one button,
  New sale; the form is gone until it is pressed, so a second press cannot sell again, and
  the new form has no product picked (Kd's click-through, RULINGS 2026-10-12). Today's list
  draws its newest 10 rows, with Show all.
- **Void sale** (Undo sale until 18o): the same day only, by whoever may sell. The row is kept, marked, counted
  in nothing, and what it took from the stock count goes back.
- **A membership** was sold from the same box (moved to the member's own page on 2026-10-14, 18b-ii-b, below) by giving it as paid (§14.2): the notebook's
  own bill and payment, starting today, to a person on the list. No `gym_sales` row.
- **Today**: the day's product sales and the membership payments recorded that day (here
  or on a person's page), newest first, with one total and how it was paid. A refund noted
  that day is said beside the total and taken off nothing. A reader without
  `billing.members` is sent no payment.
- **A person's page** lists what they bought at the desk, with a button that opens Sell
  with them already picked. Two records joined: the sales follow the kept one. A record
  deleted for good leaves its sales as a walk-in's.
- **After round one (2026-10-13).** Staff who only change prices are sent the products and
  the tax: no sale, no buyer's or seller's name and no money. **One day's total is one
  money:** a product priced before the gym changed its country is not sold until its price
  is saved again (which puts it in the gym's money as it is now), and a sale or payment
  taken in the old money stays in the list and is counted beside the total, never added to
  it. **A membership sold here carries the price the button showed** (`priceMinor` on the
  give): at any other price nothing is given, and the price list is read again. The page is
  read again each time its tab is looked at, and a membership starts on the day the server
  says it is at the press. The same press again is the same sale even after its buyer's
  record was joined to another.
- **Not built**: a sale of several different products at once; a refund of a product sale
  on a later day (built by 18p, below); receipts (18g); discounts on memberships (18b-ii-b); tax on memberships
  (18b-iii). Product sales reach Reports' money figures with 21b-ii (§16.5).

**As built, 18b-ii-a (2026-10-13; `rulings/2026-10-13-18b-ii-a.md`).** Discounts and promo
codes on products, as Gymdesk and Mindbody do them.
- **A discount** (`gym_discounts`, up to 100 in use): a name; **Percentage off** (to two
  decimals, above 0 and under 100) or **Fixed amount off** in the gym's money; an optional **promo
  code** (3 to 20 capitals and digits, one of a code in use at a time); **All products**
  or **Selected products**; an optional start date and end date, both days counted, in the
  gym's own days; an optional **usage limit**. Changed by whoever changes prices
  (`memberships.manage`); read and used by whoever sells. Archived, never deleted, and put
  back.
- **What a discount is today** (`discountStatus`): Active · Scheduled · Expired · Used up ·
  Archived. Only an active one is used, on its own products, and a fixed amount only on a
  price in its own money (`discountFits`). A fixed amount kept in the money a gym used
  before it changed country reads **Needs saving**, and its row and the sale form say to
  press Change and save it again.
- **On a sale**: one discount or none. Staff pick it from the list, which holds only what
  can be used on the product today, or type the customer's promo code and press Apply,
  which picks it or says why not. What comes off (`discountOff`): a percentage of the
  price times how many, to the nearest minor unit; a fixed amount once a sale. It comes
  off the price as listed, and the tax is worked out on what is left. The screen shows
  Price, Discount, Tax and Total, and sends the total and the discount; the server works
  both out again under the gym's lock and refuses a sale that no longer comes to that
  total. A sale has to leave something to pay, and a discount that rounds to nothing on a
  price is not sold with, so no use is spent on nothing off. A promo code is said to be
  applied only while its discount is the one on the sale.
- **A use** is one sale that stands: counted in the sale's own transaction by a statement
  that will not pass the limit, and given back when the sale is undone.
- **The sale keeps** which discount it was, its name as it was and what it took off
  (`discount_id`, `discount_name`, `discount_minor`); a later change or an archive
  rewrites no sale, and the database refuses to delete a discount a sale points at. The day's list, a person's purchases and the note under the day's
  total say it; the total is what was paid.
- **Not built**: discounts on memberships (18b-ii-b, below); two discounts on one sale; a sale
  for nothing; a code a member types in their own app (built by 18k-v, below); discounts in Reports.

**As built, 18k-v (2026-11-13; `rulings/2026-11-13-18k-v.md`).** A promo code typed in the app, on a membership.
- **Two ticks on a code**, under "How SPRING20 can be used" (`gym_discounts.in_app`, `once_per_member`, `0239`): **Members
  can enter this code in the app** (a code for memberships only) and **Limit to one use per member** (each record uses it
  once, at the desk or in the app; a walk-in has no record to count it on). Both ticked on a new code (Kd, 2026-11-13);
  both off on every code made before. The older box reads "Limit how many times it can be used in total". Refer a
  friend's own code is never typed.
- **The app's list with a code** (`GET /for-sale?code=`): the code checked as Buy checks it (`promoFits`: the gym's own,
  ticked, in its dates, within its uses counting those kept, once per member), then each line worked out with it where
  it fits, in place of the friend's gift (one discount a membership; the line says the code is used instead). A line it
  does not fit says so; a code that fits none, or cannot be used, says why once.
- **Buy with a code** keeps one use of it while the member pays (`gym_app_payments.discount_id`, open): nobody else
  takes its last use meanwhile (the desk's count reads it too), and staff cannot change or archive it ("You can't change
  this discount right now because a member is paying with it in the app."). A page left unpaid gives the use back. Paid, the membership is
  given with the code as it was on the day Buy was pressed.
- **Typing codes is limited**: codes that take nothing off are counted (20 an hour a person, 600 an address), Buy with a code
  included; a code that works is never counted. Once too many, no code is looked at, and the list is read as ever with
  "Too many codes tried. Try again in an hour."
- **A kept use is the member's**: a sale at the desk, or one asked of the Terminal, is refused it ("Summer's last use is kept
  for a member who is paying with it in the app right now."; the Discounts row adds "· 1 kept for a member paying in the
  app"), and a member who paid is given it even where a Terminal sale asked before their page counted past the limit.
- **Not built**: the phone's box for it (Stage 5 item 20j); a code for named members only (a code with 1 use sent to
  one member does it).

**As built, 18b-ii-b (2026-10-14; `rulings/2026-10-14-18b-ii-b.md`).** The same discounts on
memberships.
- **What a discount applies to**: products (all, or the ones ticked), memberships (all
  membership types, or the ones ticked), or both. A discount made before this job is for
  products alone, as it was. One for memberships says how often it comes off a
  membership that renews: **First payment only** or **Every payment**; a membership paid
  once (a day pass, a pack, a trial, a fixed term) gets it on that one payment.
- **Who may use one**: whoever takes payments (`billing.members`), as on Sell. A person's
  page sends the discounts to nobody else, and a membership given with a discount by
  anybody else is refused (403), paid or not; staff who may add memberships without that
  tick add them at the full price. A paid tick says the amount after the discount.
- **Used** on a person's **Add membership**, from the same Discount list and Promo code
  box as a product sale, offering only what the server
  will take on that type today and what leaves something to pay. Price, Discount and
  Total are shown above the button, and what every later payment is.
- **The server** works out what comes off again (`membershipDiscount`) under the gym's
  lock, and gives nothing where the price or what comes off is not what the screen showed.
  A use is counted in the giving's own transaction by a statement that will not pass the
  limit. The membership keeps which discount, its name as it was, what came off and which
  payments (`gym_held_memberships.discount_*`, `0107`). With Every payment its price is
  the price after the discount, so every bill opened from it carries it; with First payment
  only its price stays the full price and only the bill opened when it was given is
  discounted. A later change of the discount or the type's price rewrites nobody's.
- **One Discounts list, drawn on two pages** (Kd, 2026-10-14): the Memberships page, under
  the price list, holds the discounts for memberships, and a new one there starts on
  memberships; the Sell page holds the ones for products. One for both is on both, and one
  saved that no longer applies to the page it was saved on says where it is listed, with
  a button to that page.
- **Sell sells products alone** (Kd, 2026-10-14): its New sale box has no membership
  choice. A **Sell a membership** box under it finds the member and opens their page
  with Add membership already open.
- **A person's page** says it under the membership: "Sold with First month: $10.00 off the
  first payment. Every payment after it is $50.00."
- **Not built**: a use given back when a membership is cancelled (it stands, as a redeemed
  code does); a discount for a set number of months; a discount added to a membership
  already given; discounts in Reports.

**As built, 18b-iii (2026-10-14; `rulings/2026-10-14-18b-iii.md`).** Named tax rates, and tax
on memberships, as PushPress's own help pages describe it: the gym types its own rates;
the app never picks one.
- **A tax rate** (`gym_tax_rates`, up to 10): a name of up to 30 characters ("GST", "Sales
  tax") and a percentage above 0 and up to 30, to two decimals. Whether the gym's prices
  hold the tax stays one setting for the whole gym (`gyms.sales_tax_included`), as 18b-i
  made it. A gym's one rate of 18b-i became its first named rate, "Tax", charged on the
  products that charged it; a gym at 0 got none.
- **The Tax box** is one box drawn on Sell and on Memberships (under the price list): its
  rates, what each is charged on, Add a tax rate, Change, Remove, and how the tax is
  charged. Changed by whoever may change prices. A new percentage is charged on sales and
  bills from then on; one already made keeps its own. Each rate has **Choose what's
  taxed**: one box, the same on both pages, that ticks the products and the memberships that
  charge it, saved in one press, and opened by itself under a rate just added. Its line says
  what it is charged on and, where it is charged on only one of the two, what it leaves out
  ("Charged on 1 product. Not charged on any membership."; Kd, 2026-12-25, 30a-i). A rate is removed only once no product,
  type or membership in use charges it, and the box says what still does.
- **A product and a membership type each pick a rate or No tax.** A new product starts on
  the gym's rate where it has exactly one; a new type starts on No tax. A rate can be added
  from inside either form, and is picked there at once. A type with a rate is priced at most
  769,230.76, so its bill at 30% on top still fits a bill's cap.
- **A membership keeps the rate it was sold with**, as it keeps its price: a type changed
  later moves nobody already holding it. Every bill it opens (the give, a payment taken
  before the hourly run opened its bill, the hourly run) charges that rate's percentage as
  it is that day, by `billAmounts`, the sale's own arithmetic: a discount comes off first,
  the tax is worked out on what is left, rounded to the nearest minor unit, half up.
- **A bill** keeps `amount_minor` as what the person pays, its tax in, so every reader of
  what is owed reads one number; its tax, the rate's name and percentage, and whether the
  price held it are kept beside it. A person's page says "₹2,000.00 plus ₹360.00 GST 18%" or
  "Includes £8.33 VAT 20%" on the bill, and "Each bill charges GST 18%." under the
  membership.
- **Add membership** (a person's page, and Add member) shows Price, the discount, the tax
  and the Total, and sends the price and the first bill's total it showed: the server gives
  nothing at any other total.
- **Not built**: a membership already held moved to a new rate (its rate's percentage can
  be changed, not the rate it charges); two taxes on one thing (a gym that splits one tax
  in two on its invoices, as India's CGST and SGST, charges it here as one GST rate); tax in
  Reports.

**As built, 18g-i (2026-10-15; `rulings/2026-10-15-18g-i.md`).** Numbered receipts.
- **One count for each gym** (`gyms.receipts_issued`, migration `0114`): a membership
  payment, a refund noted and a product sale each take the next number in the statement that
  writes their row, under the gym's row lock, and keep it (`receipt_number`, unique in the gym
  on each table). What was taken before is numbered in the order it was taken. A payment or a
  sale taken back keeps its number; its receipt says Cancelled.
- **A receipt** (`GET /v1/orgs/:gymId/receipts/:number`, `billing.members` only; a stranger
  gets 404): the gym's name and postal address, the number, the gym's day, who it is for (or
  Walk-in), what was bought (a product with how many and the price each; a membership by its
  type's name and the days its bill is for), the discount, the tax as it was charged, the
  total, how it was paid, and who took it. A bill paid in parts says what was paid before and
  what is left; a payment names the refunds against it; a refund names the receipt it gives
  back for.
- **View receipt** on each of Sell's rows for today, on the sale just recorded, on a person's
  payments and refunds and on what they bought at the desk: the receipt opens under the row,
  **Print** prints it as a page of its own, laid out for paper (the gym at the top, the
  number, day and who for, a Description and Amount table, the notes, "Thank you."), from a
  frame nobody sees. A gym with no postal address is asked for it there, by whoever may add
  it; a receipt prints without one.
- **Not built**: receipts in the member's app (Stage 5 item 16). A receipt by email (18g-ii)
  was dropped 2026-10-15 (`rulings/2026-10-15-18m.md`): the app shows them, the desk prints them.

**As built, 18m (2026-10-15; `rulings/2026-10-15-18g-i.md`, `rulings/2026-10-15-18m.md`).** A
record deleted for good keeps its money.
- **Before the record goes** (`deleteEntry`, `keepPaidMemberships`), each of its memberships with a
  payment on it, one taken back too, lets go of it (`entry_id` null, `record_deleted_at`, migration
  `0116`) and stays with its bills, payments, refunds and receipt numbers. It is over
  (Cancelled that day if it was running; the database refuses it running with no record), its
  unpaid bills are cancelled, and a booking or session no longer counts against it. A membership
  with nothing paid goes with the record. The app keeps it while the gym uses the app.
- **Read as "A deleted member"**: on its receipts, on Sell's list of the day's takings (a sale
  too), with no page to open. Reports' takings keep it; what was owed and what was running stop
  counting, as for anybody who has left.
- **Delete for good** says so first: "Their details and history are gone and can't be brought
  back. Payments they made stay in your takings and reports, as “A deleted member”."
- **A join** moves a list membership that is over like any other; one still running beside the
  kept record's running one stays behind, and where it has a payment the join is refused: "Both
  records have Gold Monthly. Cancel it on one of them first, then merge."
- **A gym's whole list deleted** (Stage 4 item 14) takes every payment, those kept from records
  deleted earlier too (`deleteListForGym`): the gym is warned first, and downloading them is 18n.

**As built, 18o (2026-10-15; `rulings/2026-10-15-18m.md`, `rulings/2026-10-15-18o.md`).** A
payment, a refund or a sale recorded by mistake is **voided**, as gym software does.
- **The buttons**: Void payment and Void refund on a person's page, Void sale on Sell's list of
  today. Who may, and which one may, are as before; only the name and the reason are new.
- **A person's Memberships box, one everyday button a line** (Kd's click-through: *"too many
  buttons stack together void refund cancel all looking like same meaning"*): a payment line has
  View receipt and a ⋯ whose list offers Note a refund ("You gave some or all of it back.") and,
  on the one payment that can be, Void payment ("It was recorded by mistake. The bill is owed
  again."); a refund line has View receipt and a ⋯ with Void refund ("It was noted by mistake.
  It will no longer count."; its box says "The payment counts in full again." only where no other
  refund stands on that payment, else "The other refund on this payment still counts."); the bill a payment is taken for has Record payment and a
  ⋯ with **Void bill** ("Nothing is owed for these days."), the same step that was Cancel this
  bill, its tag and line now "Voided 20 October 2026 by Sam Owner · Not charging for this one".
  Freeze and Cancel membership stay in the bar under the bills: "Cancel" is only ever a
  membership ending. The bill holding the payment that can be voided is always drawn.
- **After Void payment** the box says who owes what again and what to press next, from the
  server's answer: "Payment voided. Maya Patel owes ₹2,360.00 for 15 Oct – 14 Nov 2026 again.
  If they paid, record the right amount. If they owe nothing, void the bill." (the last sentence
  only where Void bill is offered).
- **A reason is picked, never typed** (migration `0126`, `void_reason`, a CHECK on each table):
  a payment: Recorded by mistake · Wrong amount · Wrong person · Something else; a refund:
  Noted by mistake · Wrong amount · Something else; a sale: Recorded by mistake · Wrong product
  or quantity · Brought back · Something else. Nothing is sent until one is picked.
- **What was voided stays where it was**, crossed out, tagged Voided, with one line: "Voided 15
  October 2026 by Priya Desk · Wrong amount" (the gym's own day; the reason is left out for one
  voided before 18o, the name for staff who have since left the app). A voided payment keeps its
  voided refunds under it; it offers only View receipt. On Sell and a person's Purchases a
  voided sale reads the same. It counts in nothing: takings, reports and what is owed read only
  what stands, as before.
- **Its receipt** keeps its number and reads "Voided. This payment no longer counts." (a refund, a
  sale: the same in their words). The audit log keeps its older names (`org.member_payment_undone`,
  `org.member_refund_undone`, `org.sale_undone`), with the reason added; no screen reads them.
- **Left as it is**: a membership payment voided leaves Sell's list of today's takings, as
  before; it is shown, crossed out, on the person's page. A payment taken by a connected company
  (18d) is given back through that company, not voided here.

**As built, 18p (2026-10-16; `rulings/2026-10-15-20e-ii-b-ii-a.md`, `rulings/2026-10-16-18p.md`).**
**Refund sale**, as Square and Mindbody do it: money given back for a product sale, on its own
day or any later one.
- **Finding the sale**: Sell's list has "Show another day" (a calendar, no day after today) and
  "Back to today" (`GET …/register?day=`); a person's "Bought at the desk" lists the same sales.
- **The ⋯ on a sale** holds Refund sale ("You gave some or all of the money back.") while some of
  it is left to give back, and Void sale (its own day only, and only while no refund stands).
- **The box** opens inside the sale: the amount (all that is left, or part; never more), how it
  went back (starting at how it was paid), why (Brought back · Charged too much · Faulty or
  damaged · Something else), and, where the product's stock is counted, how many went back on
  the shelf (None to what is not back yet). The app moves no money. The same press twice is one
  refund; two staff at one instant never give back more than the sale took (gym's row lock).
- **The sale stays**, tagged Part refunded or Refunded; each refund is a line under it (its own
  receipt number, how, day, why, the shelf, who) with View receipt and a ⋯ holding Void refund
  (Noted by mistake · Wrong amount · Something else), which takes back what it put on the shelf.
  What was done is said under the sale. `gym_sale_refunds` (migration `0128`).
- **Money**: the day's refunds are said beside Sell's total of the day they were noted, as a
  membership's; Reports' Collected and its Refunded line take them off in the month the money
  went back; lifetime value and Money by product do not. Its receipt reads "Refund for receipt
  #n" with the product; the sale's receipt lists its refunds.
- **Refer a friend**: a friend's sale refunded in full no longer stands for the member's gift (a
  gift not yet used is taken back); the refund voided gives it again.

**As built, 18q (2026-10-17; `rulings/2026-10-16-18p.md`, `rulings/2026-10-17-18q.md`).**
**A basket at Sell**, as Square, Mindbody and Gymdesk do it: several products in one sale, one
payment, one receipt.
- **New sale**: "Add a product" puts a product in the sale as a line of its own; the same product
  again is one more on its line. Each line has How many, its own Discount and Remove, and shows
  what it comes to. One sale holds up to 20 products. Then who is buying, how they paid, and one
  Take payment for the whole sale. One product reads as it always did; several read as a till's
  slip: Subtotal and each tax added on top by its rate, Total, each tax inside the prices.
- **Discounts**: a percentage comes off every line it is picked on; a set amount, and Refer a
  friend's friend's gift, go on one line of a sale (the server refuses a second, "can go on one
  product of a sale"). A promo code goes on every line it fits, or the dearest one for a set
  amount. The buyer's own gift goes on the dearest line with no discount. One discount on several
  lines of a sale counts as one use of it.
- **The server** works every line out again: one line out of stock, priced differently or with a
  discount used up refuses the whole sale, and nothing is sold. A sale is a row of `gym_sales` for
  each product, numbered from 1, sharing the sale's receipt number, request key, buyer, payment
  and day (migration `0135`); one product is never two lines of a sale.
- **Lists**: Sell's day, a person's "Bought at the desk", the day's count and its 100 newest are
  counted in sales, not lines. Reports and Download payments read each product as before; the
  file keeps a sale's products together.
- **Void sale** voids every product of the sale, on its own day, while no refund stands on any of
  them; each goes back on its shelf and each discount's use is given back once. **Refund sale**
  on a sale of several asks "Which product was it for?" first; each refund line under the sale
  names its product, and the sale's receipt says "given back for Water".

**As built, 33a (2026-12-27; `docs/design/console-sweep/plan.md`, job 1).** **How it was paid is met before Take
payment.** At Kd's window (1366 × 609) the method was a list under the button and under the window, so one press recorded any
sale as cash.
- **Payment method** is a row of buttons, the chosen one marked: Cash first, or Card on Terminal where the business has one, as
  before. The method, the line that says what to collect and Take payment are the last part of the sale, in that order: the
  button is never reached before the methods. They are held over nothing: held at the foot of the window as one block, they
  folded the sale away under them (Kd's click-through: *"sale box on right colpases with scroll"*).
- **The button names what it records**: "Take payment · ₹20.00 · UPI", and "Take payment on Terminal · $5.00" for the Terminal.
- **The sale and the page scroll apart** (Kd, `rulings/2026-12-27-33a.md`). Beside the products the sale is up to the height of
  the window and all of it scrolls by itself, no part of it held over the rest: a wheel over it moves only the sale, and one over
  the products moves only them. While its foot is still below the window (the top of the page) a wheel over it moves the page,
  which brings all of it up. At 1100 px and under it is under the products and scrolls with the page. This replaces the sale
  that followed the page with nothing scrolling inside it (2026-12-25, 30a-i).
- **A small bar** stays at the foot of the window at every size once a product is in the sale, with the total and how many
  items: beside the products a sale can be longer than the window, and at 1100 px and under it is under every product. Its Take
  payment brings the methods and the sale's own button into sight and records nothing; it steps aside while that button is in
  sight.
- **A double press on the bar records nothing**: the sale's own button, which the bar's press brings under the same finger, is
  grey and answers no press until the page has been still for 0.7 seconds.
- **A member** is found in a box brought into sight above the bar when it opens; a long name and email wraps inside the sale.
- **What came of a press** (a refusal, the Terminal's box) is brought into sight under the button, and again when the page read
  after a refusal pushes it down.
- What each method records, and what is sent, did not change. The next sale starts on the method used last, as before.

**As built, 18q-ii (2026-10-23; `rulings/2026-10-23-18d-iii-i.md`).** **The day split by kind**, as
Mindbody's Sales by category run for one day: tabs above the day's list, **All · Products ·
Memberships · Fees**, each with its total. Products are the sales of products; Memberships are
membership payments, class packs and drop-ins among them; Fees are late cancel, no-show and freeze
fees. A tab's line names its kind, its money and how it was paid ("Fees today: $15.00 from 1 fee.
Cash $15.00."), or "No fees taken yet today."; its notes are its own (tax and discounts under
Products, refunds where they were noted, rows in another money, rows left out). The server adds up
each kind as it adds up the day, so the three come to All; it lists the newest 100 of product
sales, of membership payments and of fees, so one kind never pushes another off its tab. A fee's
row is named for what it was for ("Late cancel fee · Spin"), never "(membership)".

### 14.4 Pay by the gym's own link

**DROPPED 2026-10-15** (Kd, `rulings/2026-10-15-18g-i.md`: not standard practice; members pay
through a connected company, 14.5, or at the desk, and staff record it). As first planned:
A gym pastes its own payment link for a membership type (any company: RULINGS
2026-09-15). The member's app shows **Pay {gym}**, which opens it outside the app;
staff tick the bill paid. Only `https` links, shown with their host named, never
fetched by our server.

### 14.5 The Connect buttons — later, and only the normal way

A gym presses **Connect**, signs in at the payment company, approves, and comes back:
OAuth, the company's own page, no key typed or pasted by anybody (Kd refused the
limited-key idea on 2026-09-21; struck). The tokens are kept encrypted under a key
from the platform's secret store, never logged, refreshed by the worker, and dropped
at Disconnect. With a company connected: the member saves a card or a bank mandate on
the COMPANY's own page (card numbers never reach our server), repeating memberships
are charged by the company on the notebook's schedule, and its webhooks tick bills
paid or failed — signature checked on the raw body, deduped by the company's event id,
acknowledged, then a worker fetches the real object (CLAUDE.md §4). A failed payment
makes the bill overdue and tells the gym; retry rules are the company's. The order
(RULINGS 2026-09-22), Stripe left out because its partner programme is invite-only for
a business in India:

| Button | Gyms in | What it moves | What is known (read 2026-09-22) |
|---|---|---|---|
| **Square** | US, Canada, UK, Ireland, France, Spain, Australia, Japan | cards; a saved card charged each period (Subscriptions API); desk readers later | Square staff, its developer forum: "developers from any country can build apps using Square's APIs, but payment processing … only works for sellers in the supported countries". Its developer terms require OAuth for an app that serves sellers. Application fees need an account in the seller's country — and Kd takes none. |
| **GoCardless** | UK, Europe, Australia, also US and Canada | the member's BANK account each period (Direct Debit, SEPA, ACH) | The UK's usual way to pay a gym. A partner app is made in its sandbox; before going live its team reviews "a demonstration video" and aims to answer "within 5 working days"; it asks for a live account and a live app, and states no country rule for the partner. |
| **Razorpay** | India | cards, UPI, bank mandates | Its Technology Partner programme: OAuth to a business's own account, after the partner's KYC — an Indian business. |

Whether an owner in India can finish each sign-up is proved only by doing it; it is
free, and Kd's to do when he chooses. Nothing in 14.2 to 14.4 waits for it.

*(As built, 18d-i, 2026-10-19; `rulings/2026-10-19-18d-i.md`.)* Kd's Square developer
sign-up worked from India; abroad first, Razorpay (18f) after Square's four parts. Settings
→ **Payments**, under the gym's details: Square's eight countries see **Connect Square**,
India reads that card and UPI payments are coming soon, any other country that card payments
are not available there yet, and a gym with no country a link to add it. **Only the gym's own
owner** connects, picks the location and disconnects (not a co-owner): whoever connects
decides whose bank account members' money goes into; everybody else reads "Only the owner of
{gym} can connect Square." A press of Connect Square is a one-time value kept as its SHA-256,
for that owner at that gym, for ten minutes, used once; Square's answer comes back to
`/connect/square` and the gym is read from the press, never the request, with the owner
checked again. A Square account in another country or currency than the gym, or with no
active location that takes cards, is refused and its tokens stopped; several locations: the
owner picks one. Tokens are AES-256-GCM under `PAYMENT_TOKENS_KEY`, bound to the gym and the
kind of token, renewed every six days (Square asks for seven or less), and stopped at
Disconnect through owed revokes the worker sends until Square answers; one Square account on
two gyms is stopped whole only when the last lets go. Square's `oauth.authorization.revoked`
message is signed (HMAC-SHA256 of the subscription's URL and the raw body), kept once by its
event id, and believed only when Square's own token check agrees: the box then reads "Square
was disconnected" with the day. Square is asked once for MERCHANT_PROFILE_READ, CUSTOMERS_READ
and _WRITE, PAYMENTS_READ and _WRITE, never a fee. Start here's **Take payments** is the
owner's, in Square's countries.

*(As built, 18d-ii, 2026-10-20; `rulings/2026-10-20-18d-ii.md`.)* **Card on file** on a person's
page, for staff holding the payments tick alone: "Card on file: Visa ending 1111 · expires
12/2028" with Replace card and Remove card, or "No card on file" with Add card (and "Tara can add
a card in the app." for somebody in the app). Add card opens Square's own card boxes (the Web
Payments SDK, its window inside our page) in a box under the button: the number goes to Square,
never to us, and Square decides whether the bank checks the card. The person ticks "I authorize
{gym} to save this card and charge it for recurring membership payments, any late cancellation or
no-show fees in its booking policy, and any other charges I separately approve. I can remove this card in the app if it isn’t linked to another member’s account
and there are no upcoming or unpaid payments associated with it. I can also ask the front desk to
remove it at any time." (Kd's words, 2026-11-21) themselves; the words, the time and whose screen (the
desk's or their own app's) are kept apart from the card, so they outlive a removed card and a
record deleted for good (then removed a year after that and three after it was agreed, the
longer of California's two). The person is made a customer in the gym's own Square account once,
under a lock; the card is saved on that customer with the press as Square's idempotency key, and
kept only while the record is on the list, nobody pays for them and the gym is still connected to
that account. One card a person: a newer one replaces the old, which Square is told to stop
(owed and sent by the worker until Square answers); a join keeps the newer; a record deleted for
good owes its card's stop. Only staff remove a card; the member adds or updates their own in the
app (`/v1/orgs/:gymId/my-card`; the phone draws it, Stage 5 item 20). Somebody paid for by
another reads "{payer} pays for {name}, so {payer}'s card is used." with a button to the payer's
page. Not connected: the owner reads Connect Square with a button to Settings → Payments,
everybody else "Only the owner of {gym} can connect Square."; outside Square's countries the box
is not drawn. A card in a Square account the gym is no longer connected to is not shown. Square's
`card.automatically_updated`, `card.updated`, `card.disabled` and `card.forgotten` are signed,
kept once, and acted on only as Square's own read of the card says. Our side can stop one gym's
or every gym's Square access from a terminal (`tools/square-stop.ts`, `RUNBOOK/stop-square.md`).
GoCardless (the table above) admits a partner only with its own GoCardless account, which needs
a business in one of its 31 countries: closed to Kd as he is.

*(As built, 18d-ii-b-ii, 2026-10-21; `rulings/2026-10-21-18d-ii-b.md`.)* **Save card on Terminal**,
in the US, Canada and Australia, where the gym has paired a Square Terminal (18d-ii-b-i): the main
button of Card on file, with **Type card instead** (18d-ii's Square boxes) beside it; with two or
more Terminals a short list asks which. The Terminal shows "Save your card", the same agreement as
the typed form word for word, and I agree / I don't agree (Square's CONFIRMATION action); after I
agree the card is inserted or swiped (swiped only in Canada and Australia) and Square saves it on
the person's own customer (SAVE_CARD), with Square's own email step. The box under the button
reads "Waiting for Tara on the Terminal" with the two steps, Cancel, and after 20 seconds unseen
"The Terminal hasn't shown it yet…"; it ends in "Card saved: Visa ending 4242." or "Not saved." with
why (didn't agree, cancelled on the Terminal, time ran out, the Terminal didn't respond) and Try
again or Type card instead. The server asks Square every 3 seconds while the page is open and the
worker each minute once it is closed, so a card saved at the Terminal still lands on the person;
the card is kept only after Square says that Terminal's person agreed to those very words, only on
that person's customer, through 18d-ii's own keeping step; anything else is stopped at Square. One
save waits on a Terminal, and one for a person; a save still waiting shows to whoever opens the
page. The agreement keeps the Terminal it was given on. The owner with no Terminal paired reads
**Pair a Terminal**, which opens Settings → Payments. Done saves are forgotten a day later.

### 14.6 Cards

**18a** the notebook · **18b** the register, discounts and promo codes · ~~**18c** Pay by
link~~ (dropped 2026-10-15) · **18d** the first Connect button, once its developer account exists · **18e**,
**18f** the others. 18a needs 17a. ONE feature for CLAUDE.md §6; the extra passes run
over 18a–18c before a gym uses them, and again over each Connect button — reviewed by
RUNNING the company's real sandbox, never a mock alone.
*(2026-10-08, RULINGS that day: six more cards, each a line in ROADMAP — **18g** receipts ·
**18h** a fee for a late cancel or a no-show · **18i** family plans, one person paying for
several · **18j** My membership, the member's own view · **18k** a member buys and pays in
the app · **18l** a member stops their own repeating membership. 18k and 18l need a Connect
button; tax on what a gym sells is settled in 18b's plan.)*

### 14.7 Where the facts came from (read 2026-09-21 and 2026-09-22)

Square: developer forum thread "Square app development for devs out of US" (a staff
reply), "International Development", "Test in Unsupported Regions", its developer
terms, "Subscriptions API" · Square support: "International availability" (eight
countries; an account's country cannot be changed) · Stripe support: "Stripe accounts
are invite-only in India" · GoCardless docs: "For Partner Integrators", "Going Live
with your integration" · GoCardless's own guides (82 % of UK gym payments by Direct
Debit; in the US since 2018) · Razorpay docs: "Technology Partners", "Integrate with
Razorpay OAuth" · Paddle: pricing, identity verification.

*(Read again 2026-10-08, with Kd's talk about Square and the stores; RULINGS that day.)*
Square, "International Development": "Square APIs can be used by developers worldwide,
with payment processing supported in select countries", and "The Square Sandbox is only
available in regions where payment processing is supported" — so whether an account made
from India is given a test area is still proved only by trying · "OAuth and Testing":
"When developing an integration for other Square sellers, you must implement the Square
OAuth flow using the OAuth API"; application fees need "a Square account in the seller's
country" · "Test in Unsupported Regions": "Square hardware only works in Square-supported
countries" · its Cards API and Subscriptions API pages (found by search, not read page by
page): only credit and debit cards are saved; a payment made with Apple Pay, Google Pay or
Cash App Pay cannot be used to save a card; a subscription takes no bank debit; the buyer
is asked before a card is saved · Apple's App Review Guidelines 3.1.3(e): "If your app
enables people to purchase physical goods or services that will be consumed outside of
the app, you must use purchase methods other than in-app purchase to collect those
payments, such as Apple Pay or traditional credit card entry" · Google Play's Payments
policy: §3 names "gym memberships" among the physical services for which Play's billing
"must not be used", and §4's rule that "apps may not lead users to a payment method other
than Google Play's billing system" opens "Other than the conditions described in Section
3, Section 8, and Section 9". When a gym's bank is paid is Square's payout setting for
that gym; nothing here moves it.

---

### 14.8 The money plan (2026-10-22)

*(Planned with Kd in web folder 1, 21–22 October 2026; `rulings/2026-10-21-money-plan.md`.
It replaces 14.5's order and its "desk readers later" where they differ. The jobs, their order
and which web folder builds each are in ROADMAP, Stage 2's header and item 18.)*

**First launch: India, the US and Canada.** Square in the US and Canada; Razorpay in India
(18f), before launch. No bank debit: Square offers it in the US only, switched on by Square
for an app that asks, and GoCardless is closed to Kd (RULINGS 2026-10-20).

**Where a business can be (18s; Kd, 2026-10-23, `rulings/2026-10-23-18u-i.md`):** India and
Square's eight countries (the US, Canada, the UK, Ireland, France, Spain, Australia, Japan),
`supportedCountrySchema`. Outside India the business pays us in US dollars; its members pay
in the country's own money (Australian dollars, yen: whole yen, no smaller unit). A gym stored
in a country that has left the list keeps its row; Gym details says "We no longer take
businesses in {country}. If your gym is in another country, choose it here." and until then it
is a gym with no country. People who use the app for themselves may be anywhere. **New business
starts on the country the browser's time zone is in** (4d; Kd, 2026-12-17, `rulings/2026-12-17-4d.md`),
and the owner can choose another; a browser that hides its zone, or is in a country not on the list,
starts it on "Choose a country", and Create waits for one. The server keeps the country sent. Create waits
for the city too, and Gym details can't empty it. A button that is off says beside it the first thing
still missing. Pressed again after an answer that never arrived, Create keeps what is on the screen then,
on the one business, while it has never had a plan and is not archived. Each press says which it is, so one
that arrives late never puts older details back (4c).

**At the desk, three ways, each recorded on the bill or the sale:**
- **The Square Terminal** (18d-vi): KWAZO sends the amount, on a bill or at Sell. For a
  membership that renews, the Terminal shows the card agreement first, and the card is kept
  from that payment (CreateCard with the payment's id, within 24 hours; tried 2026-10-21 in
  Square's US test area on the simulated Terminal `9fa747a2-…`: an EMV payment, VISA ending
  1111 kept). *As built, 18d-vi-a (a member's bill):* Record payment → Card on Terminal sends a
  Terminal checkout with no tip and no Square receipt screen; nothing is recorded until Square
  says it is COMPLETED and its one payment is exactly the amount, at the gym's location; it is
  recorded once, as `terminal` with Square's payment id; while it waits nothing else pays, voids
  or cancels that membership's bill; a Terminal payment is refunded in Square, never voided here;
  money Square took that the bill can no longer take is kept as "not recorded" and told to Staff
  activity. Square's test area approves up to $25. *As built, 18d-vi-b-i (a late cancel or no-show
  fee):* the fee's own Record payment → Card on Terminal, all of it, the box under the fee; while
  it waits nothing of that membership is paid by hand, and the fee is not waived; a fee taken off
  meanwhile (marked Attended) leaves Square's money "not recorded", told to Staff activity.
  *As built, 18d-vi-c (the card kept from a Terminal payment; `rulings/2026-11-02-18d-vi-c.md`):* Record payment → Card on Terminal, on a bill of a
  membership that renews, for somebody who pays for themselves, has the tick "Save the card for automatic payments": ticked where no card is
  on file, not ticked where one is, and then it adds ", in place of Visa ending 4242". Ticked, the Terminal first shows "Save your card", the
  membership's line ("Gold Monthly: $49.99 every month. Renews until you cancel."), worked out by the server, and the card agreement word for
  word, with I agree and Pay without saving (Square's CONFIRMATION). Nothing is charged until they answer; the amount follows either answer. The
  box under the bill shows that step first. Only after I agree to those very words and a payment recorded on the bill is the card kept: CreateCard
  with that payment's id, on the customer of the record holding the membership now, through the step every saved card takes, so a newer card
  replaces the old one. No customer is made in Square before they agree. The words, the moment, the Terminal and the membership are kept in
  `gym_card_agreements`, and the signed agreement's View says "Card for automatic payments: Visa ending 1111, agreed on the Terminal on
  2 November 2026." The payment's sentence ends "Card saved: Visa ending 1111.", or says why not, with Open Card on file. Square refusing leaves the
  payment as it is; Square not answering is asked again by the worker for 23 hours (Square: "authorized within the last 24 hours"). A save waiting
  for the person, or somebody else paying, refuses the press. **Not proven:** a real card tapped on a real Terminal, and which debit cards Square
  refuses: its test area kept the card from a simulated EMV payment (2026-11-02).
- **Square's own app (Square Point of Sale): not connected** (Kd, 2026-10-30; `rulings/2026-10-30-18d-iii-b-v.md`; taken out in
  18d-iii-b-v, PR #399; what was built is in git before that job). A gym takes a card at the desk on the
  Square Terminal, started here, or bills the card on file. Money taken in Square's own app is the gym's to record by hand:
  Record payment → **Card at the desk**. The app does not read those payments, and nothing here holds a card on file for one,
  so a member who pays in Square's own app and is not recorded by hand can be charged on their bill's date. Gymdesk: "The
  Square Terminal is a specific device and the only one compatible with this integration" (its payment processing help, read
  2026-10-30). KWAZO never charges a card Square's own app saved.
  *What stayed, for the card on file:* each person's customer in Square, made the first time a card is saved for them.
  **Square's merges followed:** Square merges customers into a new one with a new id, the business in its Dashboard or Square
  by itself, and deletes the old ones; its message that an old one was deleted makes the app ask Square for it, and Square
  answers an old id with the merged customer. At each gym that holds the old customer, a card saved on it is charged through
  the merged customer, where Square keeps it; the one record whose name is the merged customer's keeps it, as one Square made,
  never one the app made; any other record is separated (a merge of two people, Sam merged into his mum "Pat Smith", is never
  followed), and a card left on another person's merged customer is still charged but no longer says whose that customer is.
  Delete permanently takes a customer the app made out of Square (18d-iii-b-ii-b-ii-b-ii), and keeps one Square's own
  Subscriptions charge, which is why SUBSCRIPTIONS_READ is still asked for. ORDERS_READ and ITEMS_READ no longer are. A gym connected before
  that permission sees Reconnect Square in Settings → Payments, for its owner, with what it is for; everybody else reads who can.
  *Not built, kept as a plan (18d-iii-b-iii; Kd, 2026-10-30, the same day he took Square Point of Sale out):* memberships as
  items in Square, offers in Square, one way at the desk, and moving members off Square's Subscriptions, jobs 18d-iii-b-iv-a to
  -f. A gym that uses Square Subscriptions cancels them in Square.
  *A gym moving from other software (Kd, 2026-10-30):* saved cards don't come with an import: they stay with the payment company, and
  members add them again. A connected gym's Settings → Payments and the end of every import say to stop billing in the old software or
  Square Subscriptions first, as the app cannot see that billing and members would pay twice. *As built, 18d-vii (2026-11-14):* **Ask to add card**. The Members
  Filter's **No card on file** shows every current member who pays for a membership that renews by itself (their own, or one they pay for)
  and has no card in the gym's Square account, by the rule the app's own charges read; staff tick people and press **Ask to add card** in
  the bar, and a box names who will be asked and who won't, with the reason (already a card, somebody else pays, nothing renews, not in the
  app with Invite, a page two accounts share, asked in the last 7 days, a past member). Each person asked gets one message in their inbox in
  the app, a payment notice they cannot switch off ("Iron House asks you to add a card for your Gold Monthly membership. It will be charged
  automatically each time it renews. To add it, open My membership and tap Add card."). Their Card on file says "Asked to add a card in the
  app on …", with **Ask Maya to add a card** for one person. Settings → Payments and the end of an import open the list on No card on file.
  For staff with both "Record members' payments" and "Keep the member list and invite", at a gym that takes cards in the app. The plan and what was tried in Square's
  test area are in `handoff/2026-10-29-18d-iii-b-iii.md` and `rulings/2026-10-29-18d-iii-b-iii.md`.
- **Cash, bank transfer, a card on another machine, and UPI in India** (18r): recorded.

Our own app for the Square Reader is ruled out (Kd, 2026-10-21): no gym app found runs the
Reader inside its own app.

**A card is kept only for a membership that renews by itself**, after the member agrees; never
for a membership paid once, a day pass or a product; never Apple Pay or Google Pay.

**The agreement for keeping a card** (Visa Core Rules, 18 April 2026, Table 5-20), shown apart
from other terms and kept while it runs: what is bought and its price; how often and when; the
amount or how it is worked out, and the currency; the cancellation and refund policy; the
gym's address and contact; how changes are told; the card's last 4 digits; any end date or
trial. The same words typed, on the Terminal and in the app; 18d-vi changes them first.

**The saved card charged on the bill's date** (18d-iii-i, as built): every minute the worker
charges a renewing membership's bill after its first, and a freeze fee, that fell due today or in
the two days before on the gym's clock, from 6 a.m. there, to the card on file of whoever pays for
the person (18i), in the Square account the gym is connected to now. The first bill is taken at
the desk when the membership is given; late cancel and no-show fees are taken by hand; a membership
set to stop, cancelled, frozen (but for its freeze fee), or a past member's is never charged by
itself, nor a bill with an earlier period still owed, nor a bill a card was charged for before, by the
app or by staff (one try: never again after a decline, or after a charge Square did not answer, which
the bill says to check in Square). Square is asked with the bill's own id as its idempotency key (Square gives back
the same payment, paid or failed, and refuses the same key with another body: measured 2026-10-23);
the app charges a bill by itself once. A payment Square took is recorded as Card on file
(`company`) with Square's payment id and the card's brand and last four on the bill; it is refunded
in Square, never voided here. A decline leaves the bill owed and says "Visa ending 1111 was
declined on 23 Oct", with the reason Square's code gives. While a charge waits for Square's answer
nothing else pays, voids, cancels, freezes or changes that membership, and no answer is asked
again with the same key for a day. Staff with the payments tick charge it themselves from Record
payment: Card on file · Visa ending 1111, the card named before the press. The retries and the
member's notice are 18d-iii-ii-a (below); the Failed payments list is 18d-iii-ii-b.

**Refund to card** (18d-iv-a, as built; `rulings/2026-10-30-18d-iv-a.md`; a fee and Sell below). A payment on a period's bill taken on the Square Terminal or charged to
the card on file goes back through Square to the card that paid, from the **Refund** button on the payment (a payment by hand keeps its ⋯): **Refund to card** ("Square sends
the money back to the card that paid."). Note a refund stays beside it ("You gave it back another way, such as cash."). The box
opens under the payment and asks Square about it first, so it names the real card and what is really left: the most that can
go back is the least of what the app and Square each say is left, and what Square gave back with no note here is said, with Note a
refund beside it. It says "Square does not give back its card fee on a refund." and "It can take up to 14 business days to reach
the card, depending on the bank." (Square: "In total, it can take up to 4–14 business days"; read 2026-10-31.) Staff type the amount (all or part), pick why from the refund reasons, and press **Refund $20.00 to Visa ending 1111**.
Who may: `billing.members`, as for a refund noted by hand. A refund moves no date and no count, as ever. A press is one row of
`gym_square_refunds` (migration `0177`), written under the record's lock; its id is the key Square is asked with, so Square takes it
up once however often it is asked (measured 2026-10-30: the same key gives back the same refund, another amount under it is
refused); while Square has not answered, nothing else is refunded or voided on that bill and the membership is not moved to another. Once Square
takes it up, a row of `gym_member_refunds` holds the money as given back, with the payment's own method (Card on Terminal, Card on
file), so the bill, the receipt, Reports and the download read it as any refund; the bill or fee and its line read **Refund pending** until Square finishes, and the sentence under the payment follows ("Square is processing this $10.00 refund to Visa ending 1111.", then "$10.00 was refunded to Visa ending 1111. It can take up to 10 business days to reach the card, depending on the bank.").
The worker reads each pending refund about 1, 3, 8 and 23 minutes after the press (gaps of 1, 2, 5 and 15 minutes), then an hour on, then every 3 hours; the page reads again every 30
seconds for 15 minutes while one is pending. FAILED or REJECTED after that: the app voids the refund itself (`square_failed`), the
bill reads as it did, and the line says "Square could not refund this. No money went back." Past Square's 14 days pending, the line
says to contact Square Support. A refund sent to the card is never voided here. No answer from Square is asked again with the same
key for an hour, then left as "We don't know whether Square took the … refund. Check your Square Dashboard. If it went through, note
the refund here.", until refunds written on that payment cover it. Refused before sending: a payment over 365 days old, one taken in a Square account the gym has left (each offers Note a refund), one Square has
not finished, one that does not match Square's record. Square's refusals are said in the box in plain words, and a code nobody has
placed reads "Square refused this refund. No money went back." Chargebacks: below.

*A chargeback (18d-iv-e-i and -ii-a, as built; Kd, `rulings/2026-11-01-18d-iv-e-i.md`, `rulings/2026-11-02-18d-iv-e-ii-a.md`):* a member asked their bank for a payment back. The payment, fee or sale's first line says "Chargeback · $88.03 · Visa ending 1111", the reason in Square's own terms ("The cardholder says they were charged twice."), "Square may hold this money until the bank decides." and "Respond in Square by 14 November 2026.", with **Respond in Square** opening Square's Disputes page. The gym responds there: Square says that after an app uploads evidence "the seller can no longer challenge or accept the dispute using the Disputes Dashboard", so the app only reads (DISPUTES_READ). The date is Square's `due_at` for that dispute on the gym's calendar, never counted; if it passes, "Square automatically challenges the dispute on the seller's behalf", and the line says so. Being reviewed, Won, Lost, Accepted and a bank inquiry each read as such; a state nobody has placed reads "Check it in Square.". Overview's **Chargebacks** card lists those that need a response, the soonest date first, for staff with the payments tick (a person's row also needs the member-list tick), with Open their page or Open the sale. One row of `gym_square_disputes` (migration `0187`) holds what Square said last, only on a payment this gym holds, by Square's own payment id with the gym's own token, never a price or a name; an older answer never moves a newer one back. Square's `dispute.created` and `dispute.state.updated` bring it within a minute; each connection's chargebacks are also read once an hour. Staff activity says when one comes and each time its state moves.
**Automatic charges stop** (Kd, 2026-11-01): from the moment Square shows one on a member's payment, the app does not charge by itself any bill of that membership, or of anybody the same person pays for, until the gym wins it or the bank closes its inquiry. A bill the app would have charged says "Not charged automatically because of a chargeback. You can still charge the card here.", naming the person whose payment it is where that is somebody else; a no-show fee, a cancelled membership's bill or a person with no card, which the app never charges by itself, says nothing. Staff can still charge by hand. Won weeks later, a bill past the two days the app charges is not charged by itself: it says "Not charged automatically while a chargeback was open. Charge the card here, oldest first. Automatic charges carry on once the missed bills are paid.", only on a bill the app has not tried, whose days the chargeback stood through; a bill that came due after the win and passed while the bill before it was unpaid says "Not charged automatically because the bill before it was paid late…", or cancelled late, so staff catching up late still see what to press. A gym that leaves the Square account holding an open one can no longer follow it: it reads "Check it in Square.", leaves Overview and stops nothing. Delete permanently keeps it on Overview as "A deleted member". A sale's chargeback stops nothing, as no membership holds it.
**A lost one** (Kd, 2026-11-02; on a member's payment or fee; on a sale, 18d-iv-e-ii-b, below): when Square says Lost or Accepted, the app writes the money as gone back, once, keyed by the chargeback, on the day Square says on the gym's calendar: a row of `gym_member_refunds` with the payment's own method and the reason "Chargeback lost", which Reports, the download and the receipt read as any refund. As with a refund made in Square it is written beside money given back in cash, UPI or by bank transfer, as that money left too, even past what was paid; a note by card may be this same money and is crossed out; only what already went back through Square lowers it, and money a change of membership moved does not. Staff cannot void it. The bill or fee reads **Chargeback lost** once all of it has gone back. **The member owes nothing for it**: the bill is closed, and if the gym thinks they should still pay, staff talk to them. A refund Square has not finished, or a bill still part paid, waits for the next hourly read. Square says the outcome is final, so a win after a loss is not handled. Measured 2026-11-02: a real LOST at Square's test area leaves the payment with no refund of its own (`refund_ids` empty), so 18d-iv-d does not write the money a second time.
**A lost one on a sale** (18d-iv-e-ii-b, as built; `rulings/2026-11-02-18d-iv-e-ii-b.md`): the money is written as gone back, once, keyed by the chargeback, on the day Square says, as rows of `gym_sale_refunds` with the sale's own method (Card on Terminal) and the reason "Chargeback lost" (migration `0190`); Reports, the day's total, the download and the receipt read it as any refund, and it names nobody. Which product takes it follows the rule of a refund made in Square (`placeSquareRefund`): a sale of one product, all of a basket, a basket where notes by card say which product, or where one product alone has anything left, take it by themselves; part of any other basket is never guessed: a row of `gym_square_refunds` with the reason `chargeback`, no refund at Square behind it, holds it, and the sale and Refunds to review say "You lost a $5.00 chargeback on this sale. Which product was it for? It counts in your reports once you choose.", with **Choose product** as for a refund made in Square, saying "The $5.00 chargeback is now on Gloves." when done. Cash, card notes and what went through Square count as on a member's payment. A chargeback puts nothing back on the shelf, so the box asks no shelf question and a shelf count sent is not taken; a note's own count stays with its product. Staff cannot void it. A sale all of whose money has gone back, a lost chargeback among it, is tagged **Chargeback lost**, as a member's bill is. A refund Square has not finished waits for the next read; a voided sale takes nothing. Refund to card on a sale still waiting says "Part of this sale has already gone back and its product is not chosen yet. Press Choose product on the sale first, then come back to refund the rest." **Not proven:** a part chargeback at Square, as its test area disputes whole payments.
**Resume automatic payments:** a lost one stays on Overview's Chargebacks card, after those that need a response, while whoever pays still has a renewing membership, as nothing else would say so; its button is Open their page, as there is nothing left to respond to. Under the payment, **Resume automatic payments** opens a box naming each person and membership it changes and the card, or why nothing will be charged (no card saved, another chargeback still open, no renewing membership); it says a bill due in the last two days may be charged today and older ones are charged by hand, oldest first, as after a win. One press frees every lost chargeback of whoever pays; one still open goes on stopping them, and the line then says "Automatic payments are paused because of another chargeback." Only the box's own **Resume** changes anything, for `billing.members` with `members.confirm`. What happened is said there in one sentence ("Automatic payments resumed. Nothing will be charged until a card is on file."), the line then says "Automatic payments resumed on 2 November 2026." and Staff activity says who. The box's way out is **Cancel**.
**Pause automatic payments** (18d-iv-f, as built; Kd, `rulings/2026-11-02-18d-iv-e-ii-a.md`): under Card on file, on the page of whoever pays, for `billing.members`, beside Remove card while a card is saved. It stops the app charging that card by itself, on a bill's date and on a try again after a decline, for every renewing membership and freeze fee the card pays for, as Remove card would, and keeps the card. The box under the button names the card and each person and membership it changes ("Visa ending 1111 won't be charged automatically for:"), and says "The card stays saved. Bills still come due: take payment at the desk, or charge the card from the bill."; only its own **Pause** changes anything, **Cancel** leaves. Then "Automatic payments paused. Visa ending 1111 stays saved.", and the line "Automatic payments paused on 2 November 2026." with **Resume automatic payments**, which stays even once the card is removed or Square is left. Its box says what will be charged, as the chargeback's Resume does (a bill due in the last two days may be charged today, older ones by hand, oldest first), or why nothing will be (no card, a chargeback still pausing them, no renewing membership). Somebody another person pays for reads "Automatic payments are paused on Priya Sharma's card." and is paused on that person's page alone. A bill the app would have charged says "Not charged automatically because automatic payments are paused. You can still charge the card here.", naming whose card where it is somebody else's, with Open their page; one whose days passed while paused says "Not charged automatically while automatic payments were paused. Charge the card here, oldest first. Automatic payments carry on once the missed bills are paid." Staff still charge by hand. A lost chargeback's Resume box, while staff have also paused them, says so and never that the card will be charged. One row of `gym_autopay_pauses` (migration `0191`) holds each pause, its moment and who, and when and by whom it was resumed; one open a record; a second press is one; two records joined keep a pause of either. The worker's look and its write under the record's lock each read it. Staff activity says who paused and resumed.
**Needs:** each connected gym's owner presses Reconnect Square once for DISPUTES_READ (Overview's card and Settings say so; the Terminal does not need it); Square's webhook subscription to send `dispute.created` and `dispute.state.updated`. **Not proven:** Respond in Square's page, as Square's test disputes "aren't visible in the Developer Console or Square Dashboard"; prove it on the first real account.

*Made inside Square (18d-iv-d-i, as built; Kd, `rulings/2026-11-01-18d-iv-d-i.md`):* a gym owns its Square account, so somebody can refund there a payment the app took, on a membership or a fee. The app writes it on that payment by itself: "$25.00 refunded · Refunded in Square to Visa ending 1111 · 1 Nov 2026", with Square's pending and finished as any refund to the card, no reason and no name of staff (Square gives neither), and never voided here. The bill, its receipt, Reports and the download read it as any refund; a date or a count moves no more than for any refund; Staff activity says it. Never by price or name: Square's own refund names its payment, read with the gym's own token, as a message is only a doorbell. Square's `refund.created` and `refund.updated` bring it within a minute and finish any refund, a sale's too, sooner than the next look; each connection's refunds are also read once an hour, as Square can stop sending and does not resend. It is one row of `gym_square_refunds` (`from_square`, migration `0184`), unique by Square's id. Square's refund is always written in full, as what is written is what Square did. A refund noted by card ("Card at the desk") may be the same money, so such notes up to its amount are crossed out by the app ("Replaced by Square's own record. If more went back than Square shows, note it again"), leaving one record that follows Square if it fails; Staff activity says "A noted refund of $10.00 for Maya was replaced by Square's own record". One noted as cash, UPI or a bank transfer never went through Square, so Square's is written beside it, even past what was paid, as that money did go. Once a refund through Square is on the payment, whether sent from here or made in Square, a new note by card for no more than Square gave back is refused ("…was refunded through Square and is already shown here…") and says to pick how if more went back another way; what the app crossed out may be noted again, up to its amount, as staff saying it is another refund. Nothing is written while a press on that payment waits on Square. One that fails is voided by the app and goes on no list. A press left "We don't know…" is read against Square's record 15 minutes after it was left, then hourly while Square cannot be asked: a refund of that amount made before the press ended is that press's own, and written as such; one made later is Square's own. With none it reads "Square has no record of the $25.00 refund of 30 October 2026. No money went back."; one Square holds as failed reads "Square could not make the $25.00 refund of 30 October 2026. No money went back."; either leaves Refunds to review. A status nobody has placed, or a refund in another currency, keeps "We don't know…", as does a gym that has left that Square account until it connects to it again, when that account's refunds are read again. The first read of a connection goes back 365 days. Past 500 refunds a read carries on from the last it read. Until it is taken in, the refund box says "Square shows $10.00 more of this payment was refunded there. It will appear here by itself within the hour.", with Note a refund beside it. **Needs:** Square's webhook subscription to send `refund.created` and `refund.updated`; no new permission.

*Made inside Square, on a sale (18d-iv-d-ii, as built; `rulings/2026-11-01-18d-iv-d-ii.md`):* Square's refund names the payment and the amount, never a product, and a basket's products share one payment. A sale of one product takes it by itself; so does a basket where notes by card already say which product (they are crossed out, as on a member's payment, and their shelf count stays), where all that is left went back, or where one product alone has anything left. Past all that is left, as a note in cash stands, the rest goes on the first product, as what is written is what Square did. Otherwise nothing is guessed: no refund row holds the money (`to_place`, migration `0186`), the sale and Overview's Refunds to review say "Square refunded $3.00 of this sale. Which product was it for? It counts in your reports once you choose.", and **Choose product** (whoever may sell, Square connected or not) opens the box under the sale on Sell or a person's "Bought at the desk": the products that can take all of it, **Several products** with an amount for each, adding up to Square's, and a shelf question for a counted product. What a product can take counts the notes by card on it from before Square's refund, and only notes on a product chosen are crossed out, their shelf count staying: a note on another product, or one made since, was another refund and stands. Where notes in cash made since leave the sale less than Square's amount, any product takes it. It is written then, on the day Square made it, for Reports and the download, naming nobody; Staff activity says who chose. While it waits, Refund to card on that sale says to choose first. Until then Reports, the day's total, the download, receipts and the member's own page do not count it. If Square fails it, the row and the question go; a refund already written is voided, with the shelf count it holds, and what it replaced can be noted again. Written by itself, the shelf count does not move: where stock is counted and some is not back the line says "Square does not say whether this product came back. If it did, change its stock count.", with **Change stock count** opening Sell's products. A new note by card up to what Square gave back is refused, as on a member's payment. A press on a sale left "We don't know" is answered as on a member's payment, on the products it pressed. A voided sale takes nothing.

*On the Terminal (18d-iv-c, as built; Square's "Refund Interac Payments", read 2026-10-31):* "Interac card payments in Canada can only be refunded when the payment card is present and the original payment is no more than 365 days old." So where Square marks the payment (`refund_requires_card_presence`, never the card's name or the gym's country), on a membership, a fee or a sale, the box says the person who paid must be here with the card, with Note a refund beside it, asks which Terminal where the gym has several, and its button reads **Refund $40.00 on the Terminal**. With no Terminal paired it offers the owner Square settings, tells other staff to ask the owner, and keeps Note a refund. The press is a row of `gym_square_refunds` holding the Terminal (migration `0182`), its id the key CreateTerminalRefund is asked with. It stays `asking` while it waits, so nothing else is refunded, noted or voided there, and that Terminal takes no payment, card save or other refund. The box asks every 3 seconds, the worker each minute, and Square's own five minutes are the limit. Nothing is written until Square says COMPLETED for this payment and amount and the refund it names is read; from there it is any refund to the card. A Terminal removed while the box is open sends nothing, and the box reads again. Any other answer that never ends is left to check in Square after a day, and goes on Refunds to review. A request Square answers for another payment or amount is cancelled there; the press ends only once Square says it is cancelled or finished, or after that day. Otherwise it ends with no money only on Square's CANCELED: the person cancelled ("The refund was cancelled on the Terminal. No money went back."), Square's time ran out, the Terminal never showed it within a minute (the app cancels it), or staff pressed Cancel, which Square takes only until the person starts ("They have started on the Terminal, so it can't be cancelled. It will finish there."). Such an end is said in the box, the page reads again, and it goes on no list. Back leaves it waiting: the payment says "A refund of $40.00 is waiting on the Terminal.", and Refund opens the wait with its Cancel. **Not proven against Square:** its test area gives an Interac payment no such mark and refuses the Terminal refund, "a long-standing sandbox issue" (Square's forum, 2026-10-01), so this was run on a stand-in for that one call. The first real Canadian Terminal proves it.

*On a fee (18d-iv-b-i, as built):* a late cancel, no-show or freeze fee taken on the Terminal or from the card on file goes back the same way, from the Refund button on its
payment: **Refund to card**, and **Note a refund** beside it, with Void refund for one noted by mistake. All or part; the box and the note name the fee and what it
was for, and "Leaving or cancelled" is not offered. A fee paid by hand keeps Void payment and takes no refund. All of it back reads **Refunded**, part **Part refunded**, and **Refund pending** while Square has not finished,
on the person's page, a class's list and a personal training session (for staff and the member), and the member's own page says "<gym> is refunding this fee.", then "<gym> refunded this fee." or
"<gym> refunded $4.00 of this fee.". The line at the top of a membership and a member's payment lines wait for Square the same way. A refunded fee is not owed again, whatever staff mark afterwards: its booking opens no second fee. A fee's payment never gives a
member's Refer a friend gift, so neither a failed refund nor a voided one gives one back. Reports, receipts and the payments download read it as they read any refund.

*At Sell (18d-iv-b-ii, as built; `rulings/2026-10-31-18d-iv-b-ii.md`):* a sale paid on the Square Terminal goes back the same way, from the **Refund** button on its row on Sell and on a person's "Bought at the desk": **Refund to card**, and **Note a refund** beside it, with Void refund for one noted by mistake. A sale paid by hand keeps its ⋯ and Refund sale. Who may: whoever may sell (`billing.members`, Kd, 2026-10-31). A sale of several products asks which product first, or **All products** (Kd's click-through, 2026-10-31), for Refund to card and Note a refund alike. One product is a refund of its own, as Refund sale is. All products gives back all that is left, so no amount is asked: it is one refund at Square, written as a refund line and a receipt for each product with something left, with a shelf question for each product whose stock is counted; the box's amount must still be what is left, so a sale that changed meanwhile sends nothing ("Part of this sale was refunded meanwhile…"), and where Square shows less left than the app it says the refund will appear by itself within the hour or to refund one product at a time, and its Note a refund goes back to the list of products, with no All products, so what Square gave back is typed and never noted as all of it. All of a sale's products share one Square payment, so the most that can go back is the least of what is left of that product and of the whole payment, at most one press waits on that payment, and while it waits nothing else is refunded, noted or voided on that sale. The box says the reasons a sale has (Brought back · Charged too much · Faulty or damaged · Something else) and, where the stock is counted, asks how many went back on the shelf. A press is a row of `gym_square_refunds` holding `sale_id` and `restock`, or `parts` for all of a sale (migration `0180`); once Square takes it up a row of `gym_sale_refunds` for each product, with the method `terminal` and the press's id (`press_id`), holds the money, and what went back goes on the shelf then. If Square then fails it the app voids them (`square_failed`), takes the shelf count off again and gives a friend's Refer a friend gift back. The sale reads **Refund pending** while any refund on it has not finished, then Part refunded or Refunded, and its refund line says so; the member's own page says "refund pending" on that purchase. A refund sent to the card is never voided here. Square's refusals, its 14 days and "We don't know whether Square took…" are as for a payment. Sell and "Bought at the desk" read again every 30 seconds for 15 minutes while a refund waits on Square. Receipts, Reports, the day's list and the payments download read it as any refund of a sale.
*Refunds to review (18d-iv-b-iii, as built; Kd, `rulings/2026-10-31-18d-iv-b-i.md`, `rulings/2026-10-31-18d-iv-b-iii.md`):* a card on Overview, under Failed payments, drawn only where something is on it, ten rows then Show more: refunds to the card that failed or that Square never answered, then one still pending past Square's 14 days ("Contact Square Support"), then fees no longer owed with something left, the newest first in each. One row a Square payment: a fee whose refund went wrong is that one row. **Refund** opens the exact box: the person's page with Refund to card open under the payment, or Sell on the sale's day with its box open; a fee paid by hand says **Void payment** and opens that box instead. Money moves only there, and the box asks Square first, so a refund Square took with no answer here cannot go a second time. **Keep the fee** and **No refund needed** ask first, under the row, saying it comes off the list, that the person's page or Sell will say who decided and when, and that a refund can still be sent from there. They write who and when (migration `0181`: `fee_kept_at`, `no_refund_at`), close every press that went wrong on that Square payment, and No refund needed keeps a fee no longer owed. A press leaves the list by itself once refunds written after it cover its amount. Who sees it: `billing.members` for a sale's row; a person's row also needs `members.confirm`. The list reads again when staff come back to the window. A failed row names what is left after any refund since. A past member's fee paid by hand says to put them back on the list, as its void needs that. A payment on a record deleted for good is not listed: it has no page to act from.

**A failed charge** (18d-iii): at most 3 tries over several days (Square: "Limit retries to 2 to
3 attempts over several days"; never `GENERIC_DECLINE`), never again after a decline the card
companies forbid (Visa's Category 1, such as a stolen card, a closed account or a stopped
payment; Mastercard's advice codes 03 and 21); the member told in writing at once with at least
7 days to pay another way (Visa, Table 5-22); a Failed payments list for staff with Try again;
at the desk the gym's own choice (16d) and, where the gym switches it on, no new bookings
while a payment is overdue (17i).

*As built, 18d-iii-ii-a (tried again, and the cardholder told):* one rule (`cardRetries.ts` in
@app/shared), built the safe way round. The app tries a card again by itself only after a decline
Square names as one a later try may cure (`INSUFFICIENT_FUNDS`, `TRANSACTION_LIMIT`; Square:
"Retrying after a few days might be effective"): 3 and 7 days after the card was first declined for
that bill, from 6 a.m. gym time and never within 24 hours of its last decline, and only a bill the app
charges by itself, on the same card the payer still has on file. Staff may charge it again from
Record payment after a decline the cardholder can clear with their bank (`GENERIC_DECLINE`, "call
your bank", verification, CVV, postal code), a whole day after it. Every other code, one Square adds
later among them, stops the card for every bill of the gym until another card is saved: expired,
closed or unknown account, a card not allowed this payment (Visa's Category 1). One bill is charged
to one card at most 3 times in all, the app's and staff's together. Each of the app's tries is asked
of Square under its own key (the bill's id, then `<bill>:2`, `<bill>:3`); a try the worker could not
make within 3 days of its day is left to staff. The bill's "retried automatically on" and the email's
are read from the worker's own rule, so neither promises a try the worker will not make; where the app
will not, the bill says why ("…Retry the payment, or collect payment using another method." for a bill
the app does not charge by itself). A period's first decline, or a fee's, queues one email (a press
paying ahead, before the bill is open, too) (`gym_card_decline_notices`, migration `0160`) to whoever's card it is, the payer
where somebody pays, from the gym (named "<gym> via" the app, replies to the gym's contact email): the amount,
what for, the card, the reason, whether it will be retried automatically and on which day, and "Please
make your payment by <7 days on> using one of the following options: • Pay at the front desk • Pay
with another card", with the gym's phone and email (Kd's own words, 2026-10-24). It is owed,
so neither the daily cap nor an unsubscribe holds it; a bounced or refused address, a bill paid
meanwhile, or a record deleted for good meanwhile sends nothing. The bill's decline line says what
comes next ("The payment will be retried automatically on 26 Oct." · "The payment will not be retried
automatically. Ask the cardholder to contact their bank for more information, then retry the payment,
or collect payment using another method." · "The bank declined this card permanently…" · "The payment
was tried 3 times and will not be retried…") and the email ("The cardholder was emailed on 23 Oct." ·
"The cardholder was not emailed because there is no email address on file. Please contact them
directly."), in the words Kd gave on 2026-10-24. A card declined for good reads "· cannot be charged" in
Payment method and cannot be picked. Resend's reports about these emails are kept but
not yet read back onto the bill.

*As built, 18d-iii-ii-b (the Failed payments list):* a page of its own, **Failed payments**, in the
menu after Sell, for staff with `members.confirm` and `billing.members` (the server refuses anyone
else, and another gym's staff are answered 404). It lists every bill and fee still owed whose newest
charge to a card on file was declined, the newest decline first, 25 rows a page: the person (a past
member marked so), what is left to pay, what it is for ("Gold Weekly · 23 Oct – 29 Oct 2026", "Late
cancel fee · Spin on …"), and short facts in a list, as payments lists show them (Kd's click-through:
the person's page's whole sentence on every row read strangely): Declined card, Declined on, Reason
("Not enough funds", "No reason given by the bank"), Next step ("Retried automatically on 26 Oct, or try
again now", "Can be retried from 4:21 PM on 24 Oct (Square recommends waiting 24 hours)", "No card on
file. Add a new card, or take payment another way.") and Cardholder email, the same facts the person's
page says of that bill. A row whose card cannot be charged again (none on file, declined for good, tried
3 times) has **Add a new card**: the person's own Card on file box opens under the row (Save card on
Terminal, or type it), and once the card is saved the same place asks "Card saved. Charge … new card
now?" with Charge, so nobody leaves the list. **Try again** opens a box under its row that names the card and the amount ("$25.00 is charged
to Gina Declined's Visa ending 1000 as soon as you press Charge $25.00.", the payer's card where
somebody pays), and Charge sends Record payment's own Card on file press, which the server decides
again under the record's lock; what happened is said in that row. Try again is offered only where that
press would be taken: Square connected, the bill the one a payment is taken for, a card on file, and the
retry rule allowing it now; otherwise the row says why ("It can be retried from 2:15 PM on 24 Oct.",
no card on file, Square not connected, an earlier payment due first) or the decline line already does
(declined for good, tried 3 times). Every row has Open their page, where every other way to pay is.
Overview shows "3 card payments were declined and are still owed." with the amount owed and Open
Failed payments, only where there are some. No new table: the gym's declines are found by
`gym_card_charges_card_idx`.

*As built, 18d-iii-c (a reminder before a card expires):* the gym's own choice, off until it ticks
"Email a reminder before a saved card expires" in Billing rules on Memberships (staff with `billing.members`;
it waits for Save, and each change is a line of the gym's activity). The tick is drawn where the gym
is connected to Square, or where it is on. From 6 in the morning, gym time, on the 1st of the month a
card on file expires (or on the day the gym turns it on or the card is saved, up to the 25th: one
written later could not reach the desk before the card stops), the worker emails its holder once for
that card and expiry date
(`gym_card_expiry_notices`, migration `0163`), from the gym ("<gym> via" the app, replies to its
contact email), where the card is in the Square account the gym is connected to now and pays for a
membership that renews, running or frozen, of a current member: the holder's own where nobody else
pays for them, or that of somebody they pay for (the card the app would charge). "Your Visa ending in
1111 expires at the end of November 2026. It pays for your membership at <gym>. To keep your payments
going, please give <gym> your new card at the front desk before then." with the gym's phone and email.
A card Square updates with a new date, a new card, a gym switching it off, or another address on the
record before it goes sends nothing (the statement before each email reads the rule again; another
address is written again for the new one); a bounced or refused address is never sent to, and once
the record has an address that can be emailed, the reminder is written again for it. Neither the
daily cap nor an unsubscribe from the gym's other emails holds it. Ticked, the box lists this month's
expiring saved cards by what happens to each: Emailed (with the day), May have been emailed (the
email service never confirmed it), Being sent, Will be emailed (today, or once you save), Not
emailed: no email address on their record, Not emailed: their card pays for no membership that
renews, Not emailed: the email could not be delivered (an address that bounced or was refused, named
before anything is sent), Not emailed: too close to the end of the month; three names, then
"and N more · See all". Card on file reads "Expires this month" beside the card in its last month,
with "Expiry reminder emailed on 1 Nov." (or being sent, no email address, could not be delivered).
The member updates the card at the desk; in the app once Stage 5 item 20 draws Card on file there.

**Cancelling** (18l): every member can cancel in the app, including those who joined at the
desk (New York, Virginia, Connecticut, Maryland), and charging stops at once (Visa's dispute
13.2 is a charge after a cancel); an offer to stay appears only beside the cancel button
(California). The gym's switch to turn the button off is gone.

**The membership agreement** (18u-i, as built; `rulings/2026-10-23-18u-i.md`): the business writes
its own terms in Settings → Membership agreement; every wording saved is kept and numbered, as the
waiver's. When a membership is given (Add membership, Add member), its box opens under it: the screen
is handed over and the person, or for somebody under 18 a parent or guardian, reads the membership's
details the app fills in (the business's name, address and phone, the member, the membership, its
price with any discount and tax, the first payment with any joining fee, the start, and its end or
"renews until you cancel"), then the business's terms, types their name and ticks; Sign later
leaves "Agreement not signed" with Sign agreement on that membership. The details are worked out by
the server from the membership; the screen sends back their key and the wording's id, and nothing
is signed where either changed (`facts_changed`, `agreement_changed`). The signature keeps the
details and the wording, with who opened the screen; a copy is emailed to the record's address
(View, then Email a copy, sends it again). A wording changed later reaches memberships given after
it. A record deleted for good lets go of its signatures with the day; the purge removes them six
years later, as a desk waiver's. *As built, 18u-iii (signed forms of deleted members):* Settings →
Signed forms of deleted members, for the gym's own owner alone (a co-owner and other staff read
"Only the owner of {gym} can see the signed forms of deleted members."; the server answers them
403, anybody not on its staff 404): each desk waiver and membership agreement whose record was
deleted for good, newest deletion first, fifty at a time with Show more (from the last form shown),
searched by the name signed or the member's own (an agreement's details, or the record's name a
waiver keeps when it is deleted, so a child's waiver a parent signed is found by the child's); a
signature left on the record not kept when two are joined is the kept person's and is not listed
while that record is on the list; each row says whom it is about, what it is, who signed
and when, the day of the deletion and "Kept until" (that day six years on, when the purge removes
it); View opens it under its row as signed, word for word, with nothing to change or remove.
Delete permanently says waivers signed at the front desk and membership agreements are kept for the
owner in Settings. The section reads again when staff come back to the window. *As built, 18u-ii-a (an agreement for each line of the price
list):* Settings → Membership agreements keeps the main agreement and Add agreement, for others
with a name of their own (no two alike, "Main agreement" included), each with its words, numbered
as the main one's, and "Used for", the lines of the price list ticked for it; a line not ticked on
any uses the main one, and a line ticked on another moves there, said before Save ("Free week will
stop using Trial terms.", "10-class pack will use the main agreement."). Stop on another agreement
leaves its lines asking for none. A business with only its main agreement sees only Add agreement
under it. A membership is signed with the agreement its line uses when the box opens: the box and
the copy name another agreement above its terms; the one statement that signs refuses a wording that
is not the newest of that line's agreement (`agreement_changed`), so a line moved after the box
opened is read again, and a membership signed keeps what it signed. The price list says
"Agreement: …" on each line once there is more than one, with Change agreement opening that one in
Settings. Members → Filter → Agreement not signed: the current members holding a membership running
or still to start whose line asks for an agreement and nobody has signed it, the rule the person's
page reads. *As built, 18u-ii-b (signing from afar):* under a membership not signed, Email a link to
sign (beside Sign agreement on the line, and beside Sign later in the box Add membership opens)
emails the record's address a link, `/sign-agreement#<token>`: 32 random bytes, kept only as their
SHA-256, after "#" so no server's log holds it; the page sends it in the body and takes it out of
the address bar (opened again without it: "To read and sign the agreement, open the link in your
email again."). One link a membership, never for one already signed: sending again replaces it and
the old one names nothing, except within a minute of the last, when nothing more is sent and the line
says "A link to sign was emailed to them less than a minute ago…" (a press that finds another's
email still going waits to learn whether it went). A link works only once its email went, to the end
of the 14th day after today in the business's calendar (the day the email names), once, and only
while the record is on the list with the address it was sent to (any capitals); a record deleted for
good takes its links with it. A link that names nothing says "This link isn't valid" and names nobody. The page needs no sign-in and
reads the same details and words as the desk's box, with the same parent-or-guardian choice, and
signs by the same one statement, which also asks that the link still works; the signature is kept
as "from the emailed link" with nobody's screen, and the copy is emailed as at the desk. The line
says "Link to sign emailed on {day}" while the link works, with Send link again; once it is signed,
the person's page says Agreement signed by itself, without a refresh, through live updates below.
The phone app
signs in the app (Stage 5 item 20).

**No new bookings until the membership agreement is signed, as built (18u-iv; Kd, 2026-10-23,
`rulings/2026-10-23-18u-i.md`; its place, Kd 2026-11-03).** Settings → Membership agreements, its last
part **Before they book**, shown once any agreement is in use: **Let them book** (where every business
starts) or **Stop new bookings until they sign** (`gyms.bookings_unsigned`, migration `0197`), with
its own Save, as Wodify's Contract Enforcement sits with its contracts (`GET`/`PUT
/v1/orgs/:gymId/agreement/bookings`, `org.manage` as the agreements are). Under Stop, a member whose
own record holds a membership whose agreement is not signed, by the one rule Members → Agreement not
signed reads (`agreementNotSignedRecords`), books no class, joins no waitlist, claims no freed place
and books no personal training session in the app (403 `agreement_not_signed`: "Your membership
agreement isn't signed yet. Please sign it at the front desk to book."), exactly as an overdue payment
stops them; where both hold, the overdue payment is said. Places held stay, staff still book for them,
the gym's owner and staff are never stopped, a parent is never stopped by a child's record, an
event's "I'm coming" is not stopped, and a business that asks for no agreement stops nobody. Signed,
they book at once. A reader who also sees Members reads who has one to sign today, the first five by
name, "and N more" and See all (Members opened on Agreement not signed). The person's page says
"Can't book until signed." beside Agreement not signed while the choice is Stop.

**Live updates** (ROADMAP Stage 4 item 18; Kd, 2026-10-24, `rulings/2026-10-24-18u-ii-b.md`). A
console tab on screen keeps one open line to the server for the gym it shows (`GET
/v1/orgs/:gymId/live`, server-sent events), shared by every part of the page. Only that gym's staff
open it: anybody else gets the 404 every gym route answers. The server sends `ready` when the line
opens, then only what to read again, a kind of thing and a record's id (`{ what: "memberships",
entryId }`), never a name or what changed; the page reads that through its normal route. A line
ends when the sign-in it was opened with runs out, and at most 15 minutes after it opened, and the
browser opens a new one through the same checks, so somebody removed from the staff stops hearing
the gym by then; the browser opens it again within 3 seconds, at a moment of its own, and its
sign-in is refreshed one tab at a time (the browser's lock: one refresh cookie presented twice at
once ends the sign-in). Off screen for a minute the line is closed; back on screen the page reads
again at once and the line opens again. One account holds at most 10 lines at once and one server
20,000 (an open line was measured at 17–19 KB); a line refused says why under the page's heading
("This account has too many console windows open. Close one and try again."), and the page reads
again when staff come back to it. A read after news that changed the answer tells the rest of the
page and the list behind it too, as a change made there does. With Redis, the lines are held by a
server of their own (`src/live.ts`, LIVE_LINES=apart on the api), told what changed on one Redis
channel for each database, and nothing waits for Redis to start; without, the api holds them
itself. 18-i: a person's memberships, from what staff do on the console: given, changed, frozen,
cancelled, a payment recorded or voided, a Terminal payment started, taken or stopped, a card on file
charged, an agreement's link emailed or signed at the desk or from the link. A payment Square
settles later (its message, the worker) is read when the page next reads. 18-ii: the check-in log
and the Leaderboard, whose timers go.

18-iii (the feature's two extra passes): only the console's own website opens a line (another
site's request, or one with no Origin, gets the same 404), and a request the browser drops while it
is being checked takes no place. A line its browser stops reading is cut once 64 KB wait for it, and
an ended line's connection is cut 2 seconds after. Every `ready` makes the page read again, the
line's first too, so a change made while it opened is not missed; and so does Redis coming back,
since news told while it was away is lost. A sign-in refresh lost to a blip is tried again, said from
the second failure in a row; a sign-in really gone is said, and the page's own next read takes the
person to sign in. News is told once the answer is worked out, so a change whose browser went away
before the answer still reaches the other windows. A person may change what a gym shows of them (a
name, Hide me, an age) 30 times an hour; a save that changes none of them is not counted. Who came,
paged with Show more, reads as many pages again on news. Deploy `live` before the api, or together
(`infra/README.md`).

**Each place's rules** (18u, 18v; no lawyer, Kd 2026-10-23, `rulings/2026-10-23-18u-i.md`): renewal on or off per type (Quebec: no
paid automatic renewal); a longest term (Ontario and Quebec 1 year; British Columbia 2 years
without a 30-day exit; California, New York and Texas 3 years; Illinois a first term of 1
year); days to cancel after signing (California 5 business days; New York, Texas and Illinois
3 business days; Florida 3 days; Ontario and British Columbia 10 days); release on death,
disability or a move; reminders before a renewal (Ontario 30 to 90 days; New York 15 to 45), a
price change (California 7 to 30 days) or a trial's end (Visa 7 days, Mastercard 3 to 7); the
copy sent. India (RBI's e-mandate framework, 21 April 2026): the first charge approved with
extra security, at most ₹15,000 a charge without it, the bank's notice at least 24 hours before
each charge, withdrawal at any time; no card number kept but by the card companies. Registering
and bonds (Texas, Florida, New York) are the gym's own.

**Contract length, as built (18v-i; Kd, 2026-11-03, `rulings/2026-11-03-18v-i.md`).** 18v is four parts, each the
business's own terms on a line of the price list, applied by the app, no place's law named on a screen: contract
length (18v-i), notice and a fee for leaving early (18v-ii), days to change their mind (18v-iii), a reminder before
a renewal or a contract's end (18v-iv). On screens it is the **minimum term** (Kd, 2026-11-03), never "contract", which would be read as the agreement. A repeating line with a price may hold one: so many payments (1 to
156), then it renews until they cancel or it ends. A membership keeps the contract it was given; one taken from the
gym's own list has none. One that ends opens no bill and takes no payment for a period after it, and reads Ended the
day after. Once it has started, Cancel inside a contract offers End on its last day, or a release (Moved away,
Medical or disability, Death, Other reason) today or at the end of what is paid; the reason is kept and said on it.

**A cooling-off period, as built (18v-iii; Kd, 2026-11-04, `rulings/2026-11-04-18v-iii.md`).** A line with a price may hold 1 to
30 days, weekends counted, copied to a membership when it is given (never by Change membership or from the gym's own list).
They count from the day it was added, or its start where earlier; a signing of its agreement inside them moves them to
the signing, and a later one never opens them again (round one, H1). Inside them Cancel offers **Cancel with
full refund**: it ends today, held to no minimum term, notice or fee, and its unpaid bills are cancelled. What was paid for it is
said on their page with Refund, and on Overview's Refunds to review, until it is all given back; the app sends no refund by itself.

**Also before launch:** a joining fee on the first bill (18t), moving to another membership with
the difference worked out (18x), raising the price for existing members with each place's
notice (18w), and the gym's own choices of billing everyone on one day with the first payment
for the part month (18y), a fee while frozen (18z) and a reminder before a card expires
(18d-iii-c); members buying, and paying what they owe, in the app (18k); refunds to the card and
chargebacks shown with Square's own date (18d-iv). **After launch:** members freezing
themselves in the app, account credit, gift cards, a list of what is due next, a fee for a
failed payment where the law allows it.

**Where the facts came from (read 21–22 October 2026).** Gym apps' own help pages: Wodify,
GymMaster, Momence, Glofox, Mindbody (through a search tool; its help pages would not load) and
TeamUp, line by line; PushPress, Gymdesk, HOTWORX (Square's press page), Mariana Tek, Subport
and Appointy on single points. Card companies and Square: Visa Core Rules (18 April 2026),
Mastercard AN 4934 (a copy hosted elsewhere), Square's Cards API, its card-on-file declines
page, its Customers API best practices, help articles 6114 and 3882. US: the FTC's notice of
12 February 2026 restoring the rule as it was before 2024 (the Eighth Circuit vacated the 2024
rule in July 2025), ROSCA (15 U.S.C. 8403), Regulation E (12 CFR 1005.10), California Business
and Professions Code 17602 and Civil Code 1812.84–1812.89, New York General Business Law 527-a
and 622–624, Minnesota 325G.56–62, Illinois 815 ILCS 601 and 645, Virginia 59.1-207.46,
Connecticut, Massachusetts, Maryland, Colorado and New York City, Texas Occupations Code 702,
Florida 501.015–501.017. Canada: Ontario's and Quebec's consumer pages, British Columbia's
Business Practices and Consumer Protection Act. India: RBI's e-mandate framework (2026) and
tokenisation circulars, NPCI's UPI AutoPay rules (through a news report). The UK and Australia
were read for later launches. The page Kd read: https://claude.ai/artifact/LozrQsQoCoRHpR9iEu32nz.

### 14.9 Tax numbers on receipts (ROADMAP Stage 2 item 30; `rulings/2026-12-25-web-jobs-plan.md`)

*(ADDED 2026-12-25 as a plan. 30a is two jobs since that day: 30a-i, described under "What 30a-i built" below, and
30a-ii, everything here that is India's own. Where that part and the plan differ, that part stands. 30b in the web folder, 30c in feature folder 1 as Stage 5
item 16e, 30d the two extra passes. Each job's own plan reads the tax office's page again before any code.)*

Kd asked for "GST billing" and "GST-compliant invoices for india", then what the United States and Canada need. A
receipt already holds nearly all that the tax offices ask for (14.3, 18g-i and 18b-iii to 18b-v): its number, the day,
who it is for, each thing sold, the discount, each tax by its name, percentage and amount, the total and how it was
paid. What it lacks is **the business's own tax number**, and for India the document's name, the place of supply and
the service code. No outside service and no cost.

**The worst thing it could do to a real person.** 30a: a receipt printed with a tax number that is wrong, or another
business's, which a member's employer then claims tax against. 30b: a person's own government identity number typed into
the box and kept, which 11.2 says is never kept. Each is its job's first test.

**What a receipt must show, by country** (sources at the end).

| Country | What its tax office asks for | Missing today |
|---|---|---|
| India | Rule 46: the business's name, address and GSTIN · a serial number of at most 16 characters, unique in a financial year · the day · the buyer's name, and GSTIN where the buyer is registered · the HSN or SAC code · the value taxed · each tax's rate and amount (CGST and SGST, or IGST) · the place of supply with the State's name and code. No signature on an electronic invoice. | the GSTIN · the code · the place of supply · the name "Tax invoice" · a buyer's GSTIN |
| Canada | Under $100: the business's name, the day, the total. $100 to $499.99: also its GST/HST registration number, and the tax or that the price holds it. $500 or more: also the buyer's name, a description, the terms of payment. | the registration number |
| United States | No national sales tax and no national number. New York, Texas, Florida and California each ask for the tax as its own line with its amount (Texas and California also allow a price that holds it, said in writing). | nothing: the box below stays optional |
| Australia | The words "Tax invoice", the ABN, the day, a description, the GST. | "Tax invoice" and the ABN |
| United Kingdom, Ireland, France, Spain, Japan | The business's VAT or registration number. | the number |

What other apps do for a United States business is what KWAZO does: the business types its own named rates and picks
them for a membership or a product, and the receipt shows the tax (PushPress, Mindbody, Gymdesk, Glofox, Wodify). None
of them works out a rate, and no help page of theirs was found that prints a tax number on a US receipt.

**30a. The business's tax numbers, and India's tax invoice.**
- **Where.** Settings, in the box that holds the business's postal address (the one a receipt already asks for):
  **Tax numbers**, up to three (no limit of three since 2026-12-26). Each is a kind picked from the country's own list, and the number: India **GSTIN** ·
  Canada **GST/HST number**, **QST number**, **PST number** · the United Kingdom, Ireland, France and Spain **VAT
  number** · Australia **ABN** · Japan **Registration number** · the United States **Tax ID** · and **Other**, with a
  label of its own of up to 30 characters. Saved by whoever may change the business's details. The job's plan says
  whether a changed tax number is one of the risky changes an owner is told of (Stage 4 item 26).
- **What is checked.** A number is 1 to 30 letters, digits, spaces and hyphens. India's GSTIN alone is judged, by ONE
  pure rule in `packages/shared` with a table test of real published numbers and wrong ones: 15 characters, the first
  two a State's code; its last, check character too, once the published rule has been read on the government's own
  page. Every other country's number is kept as typed: a rule nobody verified would refuse a real number.
- **On the receipt.** Under the business's name and address, each number with its label ("GSTIN 18ABCDE1234F1Z5"): on
  the desk's receipt, its print, the payments download (18n) and the receipt a member reads in the app (30c).
- **A receipt says what was true on its day.** It shows the tax numbers, and the name below, that the business held on
  the day it was taken, as a membership keeps the rate it was sold with (18b-iii). A number saved later is never put
  on an earlier receipt, and a changed number leaves earlier receipts with the old one.
- **India only.**
  - Beside the GSTIN, one pick: **Registered, charges GST** · **Composition scheme** · **Not registered**. It names
    the document. A registered business's receipt that charges tax reads **Tax invoice**. A composition business's
    reads **Bill of supply**, with "Composition taxable person, not eligible to collect tax on supplies" at its top.
    Everything else stays **Receipt**. A refund of a tax invoice reads **Credit note** and names that invoice's
    number and day, as a refund's receipt already names the receipt it gives back for.
  - **Place of supply**: the State's name and code, read from the GSTIN's first two digits ("Place of supply: Assam
    (18)"), from a table taken from the government's own list.
  - **HSN or SAC code**: an optional box on a line of the price list and on a product, printed beside that line. The
    app suggests none.
  - CGST and SGST are two tax rates on one line, as 18b-v built; the receipt already prints each.
  - **Open for 30a's plan:** one count numbers payments, sales and refunds together (18g-i), so a business's tax
    invoices have gaps where a refund took a number. The plan reads Rule 46(b), Rule 53 and how Tally and Zoho number
    credit notes, and says whether an Indian business's refunds need a series of their own. Whatever it decides
    starts the day a GSTIN is saved: a number already given is never changed.
- **Australia.** A receipt that charges GST at a business with an ABN reads **Tax invoice**.
- **Nothing hidden.** On a receipt that charges tax, at a business with no tax number, whoever may add one reads a
  button in the country's own word ("Add your GSTIN") that opens that box; nobody else reads anything, as with the
  missing address.
- **The app never picks a rate**, as today (18b-iii). Tax sites report India's rate for gyms, fitness centres and yoga
  at 5% with no input tax credit since 22 September 2025, 18% before: the business types its own.

**What 30a-i built** (`rulings/2026-12-25-30a-i.md`).
- **One Taxes box, the same on Sell › Tax and Memberships › Tax, and nowhere else** (Kd, 2026-12-26). Settings has
  nothing about tax. The box has two parts and holds every number a receipt shows, three kinds and no other.
  - **Shown on every receipt.** The business's own tax number, by its country's name (GSTIN, Tax ID, GST/HST number,
    VAT number, NIF, ABN, Registration number), typed once with its **Registered name**; a business with none reads
    whether its receipts need one ("Receipts that charge GST should show your GSTIN."; in the United States only "Add it if your receipts
    should show your Tax ID.", with no word on whether one is required, which differs by State and city). It is the business's, never a tax's: no tax renamed or removed moves it or takes it
    off (`ownNumberOf`), and taking it off asks first. Under it, its **licence numbers** (an FSSAI licence, a business
    license), five at most, each with a name of its own of up to 30 characters and the line "A licence number. Not a
    tax."; the form says it is printed at the top of every receipt, under the address, and charges nothing. A licence
    number is never a tax's, whatever it is called, and a name that is a tax number's ("GSTIN", "QST number") is refused
    there (`label_is_tax_number`). Each is saved by itself, by whoever may change the business's details; everybody
    else reads them.
  - **Taxes you charge**, with Add a tax beside its heading. A tax holds its name, its percentage and its number, asked together and shown on its row. A
    tax of the business's own registration (CGST, SGST, IGST; HST; Sales tax) shows the business's own number, already
    filled in, under that number's name; a second registration's (QST, PST) and a tax with a name of the business's own
    ("City tax number") have their own, which is renamed with the tax and goes when it is removed, in the same step on
    the server (`numberOfTax`, `followTaxes`). An empty number is never a reason a tax cannot be saved. The
    business's own number is never taken off from a tax's form: emptied there it stays, and the form says to press Edit
    beside it under "Shown on every receipt". Whoever may change prices but not the business's details sees the numbers
    and is told who can change them; whoever may change the details but not prices changes the numbers there.
  - A number taken off is said so in its place ("GSTIN 27AAACI4798L3ZW removed. New receipts won't show it. Receipts
    you've already given keep it."), never "Saved".
  - Numbers changed on another page meanwhile: the save is refused, the box shows the newest, and what was typed stays;
    a licence that is no longer in the list closes its form and the list says why. A tax's form sends the number it
    opened with (`numberWas`), and the server refuses it (409 `tax_moved_on`) where the tax's is no longer that, so a
    page left open never puts an older number back. What a form opened with is kept from when it opened: the page reads again whenever the window is come back to.
    Search's "Tax numbers" and the owners' email open the box on Sell. Kinds: India GSTIN · Canada GST/HST, QST, PST ·
    the United Kingdom, Ireland and France VAT number · Spain NIF or VAT number · Australia ABN · Japan Registration
    number · the United States Tax ID.
- **What is refused:** anything but letters, digits, spaces, hyphens, full stops and slashes; a GSTIN whose State or
  check character is wrong; the same number twice (Spain's NIF and VAT number are one); another country's kind, but for
  one it already had; and a **Social Security number** (three digits, two and four, or a number called one, anywhere;
  in the United States also nine digits with no hyphen, which are asked for as 12-3456789, and of a licence as it is
  printed on the licence). The digits are looked for in every NAME a receipt prints too: the registered name, a
  licence's name and a tax's name. A tax number is never added as a licence: by the names real receipts give it ("VAT
  Reg. No.", "N° TVA", "GST Registration No.", "A.B.N.", "EIN", "Federal Tax ID"), and in India by a GSTIN's shape. A
  number the business already had, unchanged, is not judged again (a business that moved country is not locked out),
  but for what is certainly a Social Security number. One rule for the page and the server: `readTaxDetails`.
- **Which registration a tax is under** (`numberKindOfTax`): by the words real receipts use for it, on their own or
  among others ("V.A.T.", "13% HST", "Ontario HST", "Goods and services tax", "消費税", "TVQ"); never by the words
  number, registration, ID or tax alone.
- **Kept by the day.** A save writes a new row of `gym_tax_details` and never changes one; each payment, refund and sale
  keeps the row its business had when it took its number, under the same lock. The database refuses another business's.
- **The receipt:** the registered name, the address, each number under its label. "Tax invoice" in Australia, where GST
  was charged and the ABN was held; a bill paid in parts has it on the receipt that finishes it. In a sale of several
  products where any was taxed, each says its taxes or "No tax" (New York's rule; the United Kingdom's and Japan's for
  more than one rate). "Subtotal" before a tax added on top, where something else stands above it; "Before tax" where
  the prices hold it.
- **Japan:** a rate's tax is rounded once for the whole sale (`basketAmounts`).
- **A missing number** of the country's own is asked for on a receipt that charged tax, only of whoever may add it,
  never in the United States. A receipt already given is said to stay as it was.
- **A person's own name** is asked of whoever's account still has the name it was made with (the front of their email, or
  "New User"): of an owner in Create your organisation, of staff on their invitation, and of anybody else once, as they open
  a business ("What's your name?"). It is changed in **Your name**, in Your account. **A receipt names nobody who works
  there**; Sell's list and the payments download say who took each payment.
- **Every owner is emailed** when one changes, and Staff activity says which (the registered name, the licence numbers, the tax numbers); neither repeats the number.
- Saving a business's details is limited to 120 an hour for a person, and 600 for a business at one address.
- **The payments download** has a last column, "Tax numbers on receipt".
- **The member's receipt in the phone app** is sent without any of this until Stage 5 item 16e.
- **Business Terms version 3**, Section 4.4: the business is responsible for its tax names, rates and numbers, and KWAZO
  gives no tax advice.

**30b. A buyer's company tax number, and tax for the accountant.**
- On a person's page, with their details: **Their company's tax number**, optional, with the same list of kinds. It is
  printed on receipts that name them as the buyer ("Buyer's GSTIN …"), and where somebody else pays (18i) the
  payer's is. Never asked for, and never shown to another member. India's is judged by 30a's rule.
- **A person's own identity number is refused**, by 11.2's never-keep rule run on the box, with a sentence saying
  that only a company's tax number goes here. Its table test uses real shapes of personal numbers from several
  countries, and shapes the list has never met.
- A receipt keeps the buyer's number of its day, as 30a's.
- **Tax for the accountant.** The job first reads what Reports' money figures (16.5) and the payments download (18n)
  already show. It adds only what is missing of: for a period, each tax by its name and rate, the value it was
  charged on and the tax, with a download.

**30c. The member's receipt in the phone app** (Stage 5 item 16e; feature folder 1): the receipt in My membership
shows the same name, tax numbers, place of supply and codes, read from the one shared shape.

**30d. The two extra passes** (CLAUDE.md §6), once, over 30a and 30b, before a business uses it.

**Not built:** tax worked out by the app · a tax return filed · India's e-invoicing through the government's
portal · a number put on a receipt taken before it was saved.

**The privacy policy** (`packages/shared/src/legal.ts`) changes in 30b's pull request: a buyer's company tax number is
a new thing kept about a person.

**Where the facts came from (read 2026-12-25).** India: Rule 46 of the CGST Rules on CBIC's site
(taxinformation.cbic.gov.in, chapter 6) and GST Council Circular 242/36/2024, for what an invoice holds and the
buyer's details under ₹50,000; CBIC's composition rules for a bill of supply's words. NOT read on the government's
own page: the notice of the 5% rate (reported as Notification 15/2025-Central Tax (Rate), SAC 999723, by a2ztaxcorp
and taxscan), Rule 53 for a credit note, how many digits of an HSN code a small business must print, and whether a
service business under the composition scheme prints the same words. Canada: the Canada Revenue Agency's chart on its
"Input tax credits" page and guide RC4022 (the $100 and $500 steps since 20 April 2021). Quebec: Revenu Québec's
"Preparing invoices" page has the same three steps; its row for the QST number was not read. United States: New
York's bulletins TB-ST-770 and TB-ST-860, the Texas Comptroller's sales tax questions, Florida Statutes 212.07,
California's Regulation 1700; not every State was read. Australia, the United Kingdom, the European countries and
Japan: Stripe's guides only, not the tax offices' pages. The other apps: PushPress "Sales tax set-up and reporting",
Mindbody "Point of Sale screen" and "Staff permissions: Settings", Gymdesk "Set up billing and payment processing",
Glofox's sales tax pages for the United States and Canada, Wodify "Charging sales tax".

**What 30a-ii built** (`rulings/2026-12-26-30a-ii.md`). A paper's own name and number, where its country's law gives it
one. Where this part and the plan above differ, this part stands.
- **India: whether the business is registered for GST**, answered once in the Taxes box, on Sell › Tax and
  Memberships › Tax alike, as accounting software in India asks it (Kd, 2026-12-26, `rulings/2026-12-26-30a-ii.md`):
  "Is your business registered for GST?" **Yes** ("You have a GSTIN. Your customers get a tax invoice.") or **No**
  ("Your customers get a receipt."). Yes asks for the GSTIN and shows one tick box, "My business is under the
  composition scheme" ("Tick this only if your GST certificate says Composition. You don't add GST to your prices, and
  your customers get a bill of supply."). No shows no GSTIN box, and takes a GSTIN off after asking. A business that
  already has its GSTIN opens on Yes. The three are saved as `registered`, `composition` and `not_registered`, and
  read back as "Registered for GST. Your customers get a tax invoice.", "Registered for GST under the composition
  scheme. Your customers get a bill of supply." and "Not registered for GST". A business that has not answered reads
  "Is your business registered for GST? Answer once, so your customers get the right receipt." with the button Set up
  GST, and its papers stay receipts until it does. A composition business with a tax still charged reads "A business in the composition
  scheme doesn't charge GST. Remove GST from your taxes below." The pick is kept with the tax numbers of its day
  (`gym_tax_details.gst_registration`), so a paper is named by what the business was when it was given.
- **India's papers** (`paperSeriesFor`, `packages/shared/src/papers.ts`). Registered, and the sale or bill charged a
  tax: **Tax invoice** `INV-n`. Registered with no tax charged, or Composition scheme: **Bill of supply** `BOS-n`, a
  composition business's with the sentence "Composition taxable person, not eligible to collect tax on supplies".
  Money given back on a tax invoice: **Credit note** `CN-n`, which names the invoice and its day, the value before
  tax, each tax given back and how it was given back. Money back on a bill of supply or on a receipt from before the
  pick is a refund receipt as before, and so is money back on a tax invoice once the business has answered No (it
  is no longer registered, so it gives no tax paper); it still says what it is for ("Refund for tax invoice INV-11").
  Each of the three prints "Place of supply: Assam (18)", the State of the
  business's own GSTIN (a member trains at the business). Each payment of a bill paid in parts is a tax invoice of its
  own and says the tax inside its own money ("GST 5% in this payment"). The tax in a part, a payment or a refund, is
  the tax up to and including it less the tax up to the parts before it (`taxesInPart`), so the parts of a bill or of
  a product add up to exactly its tax, but for a paisa where an earlier part was voided after a later one was given
  (a paper already handed over is never changed).
- **A paper has one name** (`receiptFromRow` with its `links`). Each paper is named from its own row and the business
  as it was on its own day, wherever the name is said: at its own top, on the sale that notes its refund, on the
  refund that says what it is for. The server reads the other paper's row to say it.
- **The numbers.** Each kind counts by itself for the business, from 1, with none twice and none skipped
  (`gym_paper_counts`; `numberPaper` in `receipts/repo.ts`, called in the transaction that wrote the row and after
  it, under the business's lock, so a press sent twice takes one number and a failed one gives it back). The counts
  begin the day the pick is saved and go on if the pick is changed and changed back; papers given before keep what
  they had. The business's one count (#57) goes on for every paper and is what every list and button shows; a paper
  with a number of its own prints that as its title and number, and the list's number beside it ("Receipt #57", "Our
  reference" on paper). The payments download has a last column, "Invoice or credit note number".
- **Canada:** money back that gives GST/HST or another tax back is a **Credit note**, showing the receipt it is for
  and its day, the value before tax and each tax given back, under the business's number. With no tax given back it
  stays a refund receipt.
- **Australia:** money back of GST on a **tax invoice**, by a business with its ABN on the refund's day, is an
  **Adjustment note** for that tax invoice. Money back on a paper that was a receipt (taken before the ABN was saved,
  or a part payment that did not finish its bill) is a refund receipt.
- **Canada's and Australia's refunds from before 30a-ii** have no kept name, so opened again they read by this rule:
  one that gave tax back reads "Credit note" or "Adjustment note" where the paper handed over said "Refund receipt".
  India's and Spain's papers are named by the run their row keeps, and are never renamed.
- **What goes out.** The business's tax details are sent in the shape 30a-i gave them (`taxDetailsSentSchema`: the
  registered name and the numbers), because an app already on a phone refuses them with a field it does not know.
  India's answer is sent beside them, `gstRegistration` on the business and on a save's answer, to every member of
  staff, so staff who may not change the details still read "Not registered for GST". A GSTIN typed on a receipt by
  a business that has not answered reads "One thing left: say whether your business is registered for GST, so your
  customers get a tax invoice." with the button Set up GST. Changing the answer alone is noted in Staff activity as
  "Changed the GST registration on receipts".
- **Spain:** once the business has its NIF, receipts count by themselves (`F-n`) and refunds of them by themselves
  (`R-n`), as Real Decreto 1619/2012 art. 6 asks of corrected ones; the names stay Receipt and Refund receipt.
- **The United States, the United Kingdom, Ireland, France and Japan:** nothing changes.
- **The member's app** reads the receipt it always has (`receiptForPhone` leaves out every new field).
- **Left out, for the day a business asks** (Kd, 2026-12-26): the service code (SAC or HSN) and "Reverse charge".
  **Moved to 30b:** the buyer's address (India from Rs 50,000 to somebody unregistered; the United Kingdom over £250).
- **Known and open:** two locations under one GSTIN each count by themselves and would give the same INV-1 (a letter
  for each location is the fix; no business has two yet) · the numbers do not start again each financial year, which
  Rule 46 allows ("unique for a financial year") but accountants often expect · a sale holding taxed and untaxed
  products is one tax invoice · a composition business that still charges a tax prints that tax on its bill of supply
  until it removes it · Rule 46 allows a number 16 characters; the longest here, INV-2147483647, is 14.
- **Read for it:** CGST Rules 46, 49 and 53 on cbic-gst.gov.in (an older copy; the newer site refused the
  connection) · Spain's Real Decreto 1619/2012 arts. 6 and 15, word for word, on a published copy · Canada Revenue
  Agency Memorandum 12-2 · the United Kingdom's VAT Notice 700/21 · the GST State codes from a published copy.
  **Not opened on their own sites, known from summaries:** Rule 46A, the 16-character limit's wording, Canada's
  regulation and Australia's adjustment note contents (the tax office's page refused the connection). 30d reads them.

## 15. The gym's shared page

*(ADDED 2026-09-22, the same planning chat: Part 6 of Kd's planning document — his
"common dashboard" — agreed that day, one question open; RULINGS 2026-09-22. A frame.
It takes in ROADMAP Stage 2 items 1b, 6, 10 and 11. Opus xhigh: other people's words
and pictures.)*

**The worst thing this section could do to a real person:** let somebody be shamed in
front of their whole gym — a cruel post, a photo of them they never agreed to — or show
a person's food or weight to their gym without their say. The first tests written: a
reported post is removed by staff in one tap and is gone for everyone; a blocked
person's posts are gone for the one who blocked them; a member who chose "hide me"
appears to nobody else on any board or challenge; nothing about food or weight reaches
a trainer's screen by a path the person did not open.

### 15.1 The page

One page a gym — **Updates · Events · Leaderboard · Challenges** — for its live
members in the phone app (the member web until it exists) and its staff in the
browser. A former member, a removed one and a stranger get a 404.

### 15.2 Updates

`gym_posts`: who, words (2,000 characters), up to 4 photos or 1 video, pinned or not,
when, removed at and by whom. Staff always post; **a gym setting decides whether
members may** (off to start). **Reactions — one tap from a small fixed set — comments and
replies (below; Kd, 2026-10-30, replacing "no comments" of 2026-08-25), and no private
chat** (RULINGS 2026-09-22). Photos: checked
by their first bytes, size-capped, stripped of location tags, stored on R2 under keys
the server makes, served by signed URLs (CLAUDE.md §4, Uploads). Videos: up to one
minute, 20 a gym (RULINGS 2026-08-24), uploaded straight to Cloudflare Stream by a
one-time upload address the server asks for, played from Stream, deleted there when
the post goes.

**As built in 19b-i (2026-10-04): the gym's own posts.** Staff holding a new tick,
`posts.manage` ("Post updates": owner and manager by default, the owner can give it to
a trainer), write a post on the console's **Updates** page: words, up to 4 photos (each
drawn by the browser at most 1,600 px on its longest side and held to 1 MB by the server
since 19b-iv; cleaned by the gym page's `cleanPhoto`), pin (at most 3, newest pin first) and remove. The same tick gates the
page's reads and is the one the staff queue of §15.3 will read, in place of a second
`posts.moderate`. Members read them on their gym's page under an **Updates** tab, the
pinned ones first, 20 a page, with the author's first name and last initial (their name on the gym's list
when the app's is only their email's first part; the gym's name when they have neither
or the account is gone). Staff see each post's reactions as members do, a filled icon and a
number each, and a press on one lists who gave it by whole name, newest first, 100 at
most (`GET …/posts/:postId/reactions?reaction=`, the tick's alone; members see only the
counts) (Kd's click-through, RULINGS 2026-10-04). **A post stays until staff remove it** (RULINGS
2026-10-04; the one-week life of 2026-08-25 is for members' photos, settled in 19b-ii).
A removed post is gone for everyone at once: its photos' files and its reactions are
deleted, and its row is kept with who removed it. The reactions are **Like · Love ·
Strong · Fire**, one a person a post; a tap on one's own takes it off; only the counts
are shown, never who. A reaction counts, and its giver is
named, only while they are a live app member of the gym with an active account, so the
number and the names always agree. A post's 2,000 characters are counted by character
on the screen and the server alike (an emoji is one). A photo is served by the api itself
to a live member of that gym or to staff holding the tick, and to nobody else; a browser
may keep it but asks again each time it shows it, so a removed post's photo is gone at
its next showing (signed URLs come with R2, Stage 4
item 4). A gym whose plan has lapsed: its members are sent no posts and no photos, and
its staff can read but not post, pin or remove. Members' own posts, the gym's switch
for them and the safety tools of §15.3 are 19b-ii; video is 19b-iii.

**As built in 19b-ii-a (2026-10-04): members post.** The Updates page carries a switch,
**Members can post** (`gyms.members_can_post`, off to start, the tick's to change). While
it is on, a live app member writes a post on their gym's Updates tab: the same words and
photos as staff (`POST …/posts/mine`, one key a post), **100 posts and 10 photos in any 24 hours; a gym's staff, all together, 20 photos and no daily limit on words** (Kd, 2026-10-30, `rulings/2026-10-30-17b.md`, replacing 10 posts, 3 with photos, of 2026-10-05; the counting below still reads "ten" and "photo post" for those; 429 `posts_photo_day_full`, "take the photos off to
post the words now"; both refusals say the 24 hours and in about how many hours the next
may be made, since a post from yesterday evening still counts this morning) counted in the database with the person's membership held (a removed
post gives no post back, and a removed photo post gives no photo back, whoever removed it, the member
or staff (`photo_count`, migration 0189; since 2026-11-02, as 100 posts a day no longer bound post-and-remove); a photo post
that waits on both limits is told the later of the two hours; "take the photos off" is
said only to a post that has words), and who
may post — the switch and a stop — is settled before the body is read, as for staff; a
full day is refused before any photo is cleaned, and a post sent again under its key is
answered with the post kept, the day's last one too. A member's post that staff pinned gives its pin back when its writer leaves. A member's post is marked
`by_member`; it is shown under their first name and last initial ("A member" with no
name), staff posts carry the word "Staff", and the console marks a member's post with the
gym's word for a member. **A member's post stays until they or staff remove it** (RULINGS
2026-10-04: the one-week life of 2026-08-25 is replaced); they remove their own
(`DELETE …/posts/mine/:postId`). **It is the person's, not the gym's:** it and its photos
are shown only while its writer is a live app member of the gym with an active account
(leave, be removed or delete the account and they are gone for everyone; rejoin and they
are back), it is deleted with its photo files at the account's Day 14, and it is in the
person's export. Switching the switch off leaves the posts already made.

**As built in Stage 5 17e-i (2026-10-31): comments and replies, on the phone.** Under any
post a member may read, words only, 500 characters by the same count as a post: a **comment**,
and a **reply** one level under a comment; a reply to a reply goes in the same list and names
who it answers, read each time, so a name is never kept inside somebody else's words
(`gym_post_comments`, migration 0179). Oldest first, 20 a page (`GET …/posts/:postId/comments`,
`GET …/post-comments/:commentId/replies`); `POST …/posts/:postId/comments`, one key a comment.
**100 in any 24 hours** a member a gym, comments and replies together, removed ones counted,
counted with the membership held. On for every gym (`gyms.members_can_comment`); off, those
written stay and none can be added; the stop of §15.3 stops comments too. Each has the post's
four reactions, one a person, counts only (`PUT …/post-comments/:id/reaction`); **Report**, four
reasons, the post's less the one about a photo, one a person, five waiting hide it and its replies
from everyone but its writer (`gym_post_comment_reports`, `hidden_at`); **Block** is the one
block of §15.3, so it hides that person's posts and comments alike; **Remove** on one's own, a
comment taking its replies. One rule decides every read and every press (`commentsRepo.seenBy`):
removed, a writer who has left, hidden unless theirs, blocked; a reply also needs the comment it
sits under to be seen; a post the reader may not read has none. A removed post takes everything
on it in its own step. A member's are the person's: deleted at Day 14 with what is under them,
and in their export; staff's are the gym's. The bad-words check refuses and names the word, as for
a post. **Told to the phone (Stage 5 18b-ii-b, 2026-11-03):** a new comment is owed to the member who wrote the post
and to the member whose comment or reply it answers, never to its writer (`gym_post_comment_notices`, migration 0196);
one comments notification a gym, replaced by the next, counting what was told and not yet seen on that gym's Updates;
at most once a half hour a gym, never 23:00 to 04:00; each comment read again by `seenBy` just before it goes. A tap
opens Updates on the post's comments (`GET …/posts/:postId`).

**As built in Stage 5 17e-ii (2026-10-31): comments in the console.** For staff holding `posts.manage`
on the console's Updates page; a lapsed gym's staff read and change nothing. **Comments (n)** on every
post, a person's posts and the reported list opens them under it: whole names, Member or Staff, hidden
ones marked, replies on a press, who gave a reaction by name (exactly those the count counts). Staff
write a comment or reply (`POST …/posts/:postId/comments/staff`, one key a comment): no daily limit,
no bad-words check, the switch does not bind them, as for a post. A reply to a hidden comment, or under one, is refused (409 `comment_hidden`) and not offered; on a hidden post a comment is taken and the screen says members can't see it until the post is kept.
**Remove** any comment or reply after a box naming whose and how many replies go
(`DELETE …/post-comments/:id/staff`). **Stop posting and commenting** on a member's comment is §15.3's one stop.
**Reported comments** sit under the reported posts, longest waiting first, 50 at most
(`GET …/post-comments/reported`): how many and why, what was typed, the post it is on; never who, in no
answer and no audit line, and no report's time. Away from Updates a hidden comment's note has a button to this list. **Keep comment** (`POST …/post-comments/:id/keep`) works as Keep post, with
`allReports` and `reportsMark`: a report staff were not shown answers nothing. A comment five people
reported can gain no sixth report, since members can no longer see it. **Members can comment** is the
second switch beside Members can post (`PUT …/post-comments/settings`). The list and any open comments
are read again when staff come back to the window (the 2026-10-24 rule), with both switches and the counts of posts listed; pages already opened stay. The one stop is named **Stop posting and commenting** on every screen.

### 15.3 Keeping it safe — what Apple (guideline 1.2) and Google ask of any app where people post

**Report** on every post, with a reason; reports land in a staff queue
(`posts.moderate`, owner and manager) where a post is removed in one tap and a person
can be stopped from posting. **Block**: a member never again sees a blocked member's
posts or reactions. A bad-words filter HOLDS a post for staff rather than refusing it.
A support address is shown. Kd can remove any post and pause any gym (RULINGS
2026-08-27). Everyone here is a real, invited member under their own name, which is
the main protection; rate limits stop a flood (10 posts a day a member, with the usual
per-address ceiling).

**As built in 19b-ii-a (2026-10-04): Report, the staff list, stopping a person.** Every
post a member did not write carries **Report** with one of five reasons (Bullying or
unkind · A photo of someone who didn't agree to it · Nudity or sexual · Spam or selling ·
Something else) and, if the member wants, up to 300 characters typed beside it (Kd's
click-through, RULINGS 2026-10-05; a reason is still picked): `POST …/posts/:postId/report`,
one a person a post (`gym_post_reports`). Staff read what was typed under the post it was
typed about, 20 notes a post at most, never who typed it. **Nobody is told who reported**: staff are sent how many and why,
never who, and no audit line names the reporter. Staff holding `posts.manage` (the one
tick, as 19b-i decided) see **reported posts** at the top of the console's Updates page,
longest waiting first, 50 at most (`GET …/posts/reported`): **Remove post** is the
removal of §15.2, one request, gone for everyone with its photos, the reports answered
"removed"; **Keep post** answers "kept" the reports staff were SHOWN (`POST
…/posts/:postId/keep` with the list item's `allReports` and `reportsMark`: how many reports
the post has had, and one value for exactly those):
when another has arrived while they were looking NONE is answered, the post stays on the
list, and the page says so and reads the list again; when the post has no more reports than
staff saw but not the same ones (a reporter's account purged), the answer is 409
`reports_changed` and the list is read again. It is the reports themselves and not a time (the
feature's passes, 2026-10-05): a report's time is read before the report is stored, so one
can land after staff read the list carrying an earlier time than the newest they saw. A kept post stays, and only a NEW person's report brings it back. **Stop posting and commenting** on a member's
post (`PUT` · `DELETE …/posts/stopped/:userId`, `gym_post_stops`): that person cannot post
or comment at this gym until staff let them again, still reads and reacts, their posts stay, and the
page lists who is stopped. A gym whose plan has lapsed reads the list and answers nothing.
Every Updates route asks who is reading or writing before the rate limit, so a stranger's
404 is never a 429 and never counts against the address a gym's members share; nothing a
person wrote, as a member or as staff, offers them Report.

**As built in 44e (2026-12-24): a member's photo is checked before anybody sees it** (`rulings/2026-12-24-44e.md`). Their
own photo, and the photos on a post they write as a member, go to `orgs/photoCheck/check.ts` (OpenAI's free moderation
endpoint now) after they are cleaned and before a file is written. They are cleaned as `solid`: a see-through picture is
refused (400 `photo_not_solid`; the phone makes one solid before it sends it) and no colour profile is kept, so the check and
every phone see the same picture. Only "fine" lets one through. Refused (a score of 0.8 or
more): 400 `photo_refused`, nothing kept; not checked (an outage, a refused key, an answer it cannot read): 503
`photo_not_checked`, nothing kept. Sent again with `askStaff`, a refused photo is kept and waits: the post
(`gym_posts.photos_asked_at`) or the picture (`user_pictures.asked_at`) is sent to no member but its own until the business's
staff allow it; a picture is allowed business by business (`user_picture_allows`), and only a business that can answer is
waited for (open, on a live plan, and the person not stopped from posting there). It is kept apart from `hidden_at` and
`user_picture_holds`, which end with their reports. Staff holding `posts.manage` see **Photos to check** first on Updates
(`GET …/photo-checks`, `POST …/photo-checks/posts/:postId/allow`, `…/pictures/:pictureId/allow`), each covered until Show
photo is pressed, and Allow only after that; the bell counts them. What a business's staff post for it is never checked.
Twenty photos of one person's refused, or not to be opened, in a day, their own and their posts' together, and no more are looked at until the next
(429 `photos_day_full`).

**As mended by the feature's two passes (2026-12-25): a photo that must not be shown stays gone.** Under 18, nobody sees a
photo on a post the person wrote as a member, from the moment the app knows it (`posts/service.ts` `photosFor`), and it is
then taken away with their own: in the same press as a change of their date of birth, or by the hourly run where a business's
list says it. The words stay; a post of photos alone, or one still waiting for the staff, goes whole. Somebody whose date of
birth is not known adds words only. The key of every picture a person has had is kept (`user_picture_keys`, migration 0295),
so a late copy of the request that added one is answered 409 `picture_changed` and never brings it back.

**As built in 19b-vi (2026-10-05): a post five people have reported is hidden until staff
decide** (RULINGS 2026-10-05). A post with five reports nobody has answered
(`GYM_POST_REPORTS_TO_HIDE`; one report a person a post, so five people, whatever reason
each picked) is sent to no member but the one who wrote it: not on Updates, not pinned, not
on the writer's profile, not its photo by its own address, and a reaction, a report or a
block of it answers 404, except that one of the five sending their report again is
answered as the first time. The moment is kept on the post (`gym_posts.hidden_at`,
migration 0077), written in the fifth report's own transaction with the post held, so two
reports at one instant are counted one after the other. It is NOT worked out from the
waiting reports on each read: a reporter whose account is purged would then bring the post
back with no staff decision (round one's review). The purge clears the mark only when no
report of the post is left waiting, since staff then have nothing on their list to answer.
The gym's own staff posts follow the same rule. The writer still reads it, marked `hidden`
("Hidden from other members while the staff at {gym} check it."), and can remove it. Staff
read it marked, once, on the reported list (the console's list below leaves it out; one
the list of 50 has not reached stays below and says it will show above): **Keep post**
answers the reports and clears the mark, so every member reads it again and it takes five
NEW people to hide it again; **Remove post** is the removal above. A hidden pinned post
keeps its pin.

**A photo's file is never lost track of** (the feature's passes, 2026-10-05). A photo's
row goes in the database's own step and its file after it, so the file's key is written
to `photo_files_to_remove` in that same step (a removal, a purged account) and taken off
once the file has gone; a new post lists its files before it writes them and takes them
off in the step that keeps the post. A file that will not go stays listed: the nightly
purge run tries again whatever has been listed for over an hour, counts what is still
there (`photoFilesLeft`) and fails the run while any is. A listed key with no file under
it counts as gone for the api, whose store it is. The nightly run counts it as gone only
when its own store holds a photo that gym still has, which shows the store is the api's;
a worker pointed at the wrong folder holds none, so it cannot clear the list.

**As built in 19b-ii-c (2026-10-05): a person's posts on their profile** (RULINGS
2026-10-02, 2026-10-03). A member's picture or name on a post, and a row of the
leaderboard, open **a page of its own, laid out as a profile is on Instagram or X** (Kd's
click-through, RULINGS 2026-10-05): Back, the picture and name large, a row of numbers
(how many posts, `total`; then the person's place on each board the gym shows — §15.5's
profile, which answers 404 for a hidden person, so nothing about a board is drawn for
them) and under it **the posts they made as a member**, newest first, 20 a page, a pinned
one in its own place
(`GET …/posts/people/:userId`). It is the Updates feed's own rule with one more
condition, so a reader is sent nothing Updates would not send them: no post of somebody
they blocked (the answer says `blocked`, and the page says why it is empty), none of
somebody who has left, been removed or deleted their account, none that was removed. A
post the staff wrote for the gym is the gym's: its name opens nobody and it is on nobody's
profile. An id that is nobody's reads exactly as a member who has not posted; a stranger,
a former member and a lapsed gym's member get the usual 404. Each post carries
`authorId` for a member's post (null for a staff post), which is what the name asks by.
Staff holding `posts.manage` read the same list (`GET …/posts/staff/people/:userId`)
with Remove post and Stop posting and commenting: in a box opened from a member's name on the
console's Updates page (the reported list too), and under the boards on a person's panel
on the Leaderboard page for staff who hold both ticks. The member's read asks who is
reading before its rate limit. A photo opened anywhere is drawn on the page's body
(`PhotoViewer`), so it fills the window from inside a box too.

**As built in 44d (2026-12-24): the phone's page.** Their photo or letters, then numbers in a row: their posts and what
each board the business shows counts for them; the name, "Member at …", and one line for their places ("This week on the leaderboard: 1st for visits"), in
place of a number for each board; then the posts. A person's own page has Edit profile (38b, below), and opens from
their own row and circle on every board as well as from their posts. Report photo is behind the three dots at its top.

**As built in 38b (2026-12-26): a person's training on their profile** (`rulings/2026-12-26-38b.md`). Under the name, one
strip of four numbers, all time (workouts saved, reps the camera counted, distance run, the streak in weeks Achievements counts)
and one row of badges, the newest four and a circle for the rest. The person reads their own (`GET /v1/users/me/training`),
on **Your profile**, opened from the card at the head of the Me tab, whether or not they belong anywhere. Another member of a
business they share reads them (`GET …/leaderboard/people/:userId/training`) unless the person is one its leaderboards never
show (Hide me, under 18, taken off, staff, no name) or either has blocked the other at any business: then the 404 of a
business that does not exist. A business's own board switches do not close it. A badge earned for food or for calories is
shown to its owner alone. **Edit profile** holds the photo (44d, 44e) and the name with one Save, and nothing is sent before
it; Settings holds neither. With no number from a board to show, the name sits beside the photo and the number of posts
beside the Posts heading. A press on a circle that holds a photo opens it the whole screen.

**Video (Kd, RULINGS 2026-10-05, for 19b-iii):** only the gym's staff post video, at most
20 a month a gym, one minute each, played on a tap and never by itself; members post words
and photos. It replaces "20 a gym" above.

**As built in 19b-ii-b (2026-10-05): Block, the bad-words check, the support address.**
**Block** is on every post another MEMBER wrote (`PUT …/posts/:postId/block`,
`gym_post_blocks`): from then on the blocker is sent none of that person's posts or
photos at that gym, a pinned one included, and that person's reactions are left out of
the counts the blocker reads. It is one way and per gym; the blocked person is never
told, staff are never told, and no audit line is written. A post the gym's staff wrote
cannot be blocked (it is the gym's word; Report answers it), so a blocked person who is
also staff is still read where they post for the gym, and the Block box says so. A
reaction the blocker had given that person's posts is deleted with the block; the same
block sent twice answers as the first did. The blocker reads their
list at the bottom of Updates (`GET …/posts/blocked`, 200 at most, first name and last
initial) and takes a block off (`DELETE …/posts/blocked/:blockId`), which brings
everything back. A block is the person's own data: deleted at the account's Day 14, with
anybody's block OF them, and in their export without the other person's id.
**The bad-words check (Kd, RULINGS 2026-10-05: the app checks, staff are sent nothing;
it replaces the hold above):** a member's post is checked before anything is kept
(`posts/badWords.ts`: the `obscenity` package's English list, plus slurs and explicit
words it lacks; English only). One that has a listed word is refused (400
`post_bad_words`) with a sentence naming each word found, five at most; the member's
words stay in the box to change, nothing is stored, no photo is read, and it uses none
of the day's ten. Staff's own posts are not checked. A word is refused for what it IS,
never for what it has inside it ("cucumber", "mishit" and "rapeseed" pass; "bullshit" and
"dickheads" do not), and the sentence names the whole word as typed. Characters nobody
sees are taken out first, a mark or digit after a word does not hide it ("tosser!"), and
letters typed one at a time are read joined. The list catches the words it
knows: an unkind post in ordinary words goes through, and Report is what answers it;
the outside list it is tested against, and what is let through on purpose, are in
`apps/api/test/fixtures/bad-words`.
**The support address** is one for the whole app, `SUPPORT_EMAIL` on the server,
required in production; members read "Need help with the app? Email …" under a gym's
Updates once it is set. Kd has not chosen it yet (RULINGS 2026-10-05).

### 15.4 Events

Name, words, place, start and end in the gym's time zone, places or no limit. "I'm
coming" is 13.4's Book rule on an event row — one counting rule in the app, not two.

**Built in two jobs (ROADMAP 19c-i, 19c-ii).** **19c-i, the gym makes events and members
see them:** `gym_events` (migration `0078`): name (80 characters), details (1,000), place
(120), places (1 to 10,000, or none for no limit), and a start and an end kept twice: as
the gym's own clock reads them (a day and minutes after midnight) and as the instants
those were in the gym's time zone when it was saved; a gym that changes its zone has
them worked out again in the same step, so "coming" and "ended" stay the gym's own
clock. The end is after the start, at most 31 days after it, and not already passed; the
start is at most two years from the gym's today; a name holds a letter or a number
somebody can see. Staff holding `posts.manage` ("Post updates",
no new tick) add an event (one key, one event), change it, and cancel or un-cancel it
(`PUT …/events/:eventId/cancelled`), all only until it ends; a gym keeps at most 100
coming events. **A poster** (Kd, RULINGS 2026-10-06) is one picture an event, kept as a
post's photo is: made smaller by the browser, 1 MB at most, cleaned of where it was
taken, stored under a key the server makes (`gym-event/{gymId}/{posterId}`), its old file
listed in `photo_files_to_remove` in the step that replaces or removes it. A live app
member of a gym on a live plan is sent every event that has not ended, soonest first, a
cancelled one too, marked, so nobody wonders where it went; an ended event is staff's
alone ("Past events"), and of it only the poster can change, by being taken off (a
person in it may ask). Anybody else gets the 404 of a gym that does not exist, for the
list and for a poster. The console has an Events page; the member's gym page an Events
tab. **19c-ii, "I'm coming":** `gym_event_places` (migration `0080`), one row a person an
event in use (`coming` · `waitlisted` · `cancelled`), counted by 13.4's own rule
(`decideComing`, `decideNotComing` and `eventGoing` in `packages/shared/src/gymEvents.ts`
call `decideBook` and `decideCancel`). An event is free: nothing is checked or charged, any
live app member may come from the day it is posted until it starts, and "Can't come" is
free until it starts. The waitlist's size and its hand-over time are the gym's own booking
settings (13.4): outside that time a freed place is the first in line's, inside it the
first to tap has it. A place is given in one transaction under the gym's row and then the
event's, and a request's key is kept on it. Staff holding `posts.manage` read who is
coming and waiting by name and take a person off (`…/events/:eventId/people`). Places
cannot be cut below the people coming; more places, a later start and an un-cancel hand
what is free to the waitlist; a cancelled event keeps everybody's place, so an event
brought back is as it was. Somebody removed from the gym, or whose account is deleted,
loses their places at events that have not started. Nobody is told of any of it yet (the
inbox, 20a): the member's card and the console's boxes say so.

### 15.5 The leaderboard — only what the desk, staff or the app recorded

*(RE-PLANNED 2026-10-02 for accuracy at Kd's request — *"people will get angry and feel
bad if the leaderboard is not accurate and tansparent"* — RULINGS that day. The plan with
pictures: https://claude.ai/artifact/LTFJYnb3JEVQ3yAwGgg1GZ. Read that day: PushPress's Committed Club,
Wodify's Weekly Streaks, Strava's clubs and under-18 defaults, Myzone, F45, Fitbit, the
UK ICO children's code (standard 7), Duolingo on streaks its own outages broke.)*

**The worst thing it could do to a real person:** show somebody who chose Hide me to
another member — in a row, a photo, a profile, a count, or a gap in the places. The
first test written.

**Three boards, each ranking ONE fact.** Equal numbers share a place (1, 2, 2, 4) and
are listed by name, as PushPress does.
- **Gym days** — a day with at least one visit at this gym made by `pass`, `key_tag` or
  `staff` (a door machine later); `manual` (the old tap) and `qr` never count. The day is
  the visit's stored `day`. A visit is the person's when its `user_id` is theirs, or when
  it has no `user_id` and its `entry_id` is their membership's record (`gym_members.
  entry_id`) held by exactly one live member — so visits from before the app count.
  16b-ii counts Attendance and Overview by record too: ONE function decides whose visit
  it is, and whichever job merges second uses the first's.
- **Workout days** (19a-ii) — a day, in the gym's zone, with a finished app workout,
  however its reps were counted (Kd's choice, 2026-10-02: the camera counts 3 of the 58
  exercises): at least one set saved, started on or after the current membership's
  `joined_at` and not in the future, and reaching the server (`created_at`) within 7
  days of its start. A home workout counts at each of the person's gyms (2026-09-23).
  *As built (19a-ii):* one SQL rule (`leaderboard/workouts.ts`) gives each workout its gym
  day and the first reason it does not count — saved before it started · still ahead ·
  before joining · no set with a rep or a hold · saved late — and the board and "what
  counted" both read it. A workout that reached the server more than an hour before its
  own start NEVER counts (the sync route takes any start time; the hour is for a phone's
  fast clock). All time's own list leaves out workouts from before the person joined. A
  profile at a gym that checks nobody in carries Workout days only, and there the board
  opens on Workout days.
- **Streak** — weeks, Monday to Sunday in the gym's dates, in a row with a gym day. Last
  week keeps it alive until this Sunday ends. A week in which the gym recorded no counted
  visit for anybody is skipped: it neither counts nor breaks. It ranks the streak now;
  the person's best is in their own sheet. "On a roll" (`getGymRegulars`) moves onto
  this one rule in 19a-i, so the two never show different numbers.
- Later: **Classes** (booked and came, with 17f) and **Running** (Stage 5 item 4: the
  distance the server measures from the GPS track, never a typed one, with any stretch
  faster than a person runs dropped).

**Periods**, for the two day boards: this week · last week · this month · last month ·
all time, in the gym's time zone (`gyms.timezone`), "today" from an injectable clock,
ISO weeks (`date_trunc('week')`, as the console's calendar). Each board prints its dates
("Mon 28 Sep – Sun 4 Oct, Iron Temple's time"). Last week and last month stay, because a
reset otherwise wipes the winners (Strava keeps last week; Myzone shows last month's
leaders for 7 days).

**Who is on it.** Live app members (`removed_at IS NULL`, `users.status = 'active'`) with
a number above 0. Not ranked: the gym's staff (greyed "Staff, not ranked" for staff)
and hidden people. People without the app are not on it; the staff page says how many.
Members see the top 100 and their own place, with how many more reach the next place;
staff see everyone. No board until 3 people are on it.

**Hidden**: (a) Hide me, the person's own switch for every gym
(`users.leaderboard_opt_out`), on the board and in Settings; (b) under 18, by their own
date of birth (given on Before you start, 14e-i) or the record's, until they choose Show me
(the app is for 16 and over since 14e-i, 18 in India); (c) taken off by
staff (19a-iii; `gym_members.hidden_from_boards`), and told so. Hidden people are taken
out BEFORE places are given, so no gap gives them away. They see their own row greyed,
with the place they would have; staff see them greyed, with the reason.

**As built in 44d (2026-12-24): a person's own photo** (`rulings/2026-12-24-44d.md`; the server is
`apps/api/src/modules/orgs/pictures`). One photo a person, added on the phone, in their circle wherever this Part says
"round photo", "picture" or "initials until then": for the live members of a business they belong to and its staff
holding `posts.manage`, and nobody else. Nobody under 18 has one, and one found to be under 18 later loses it. A member
reports it as they report a post; five reports hide it at that business until its staff press Keep or Remove on Updates,
and changing it or adding it again undoes neither the reports nor the hiding. A page asks which of its people have a
photo in one question (`POST …/pictures`); no list of people carries it.

**Names, photos, profiles.** Members see the first name and last initial of the person's
app name, never an email: an automatic name (the email's first part, "New User") gives
way to the gym record's name, or else the person is asked to add a name and is off the
board until they do. Staff see the full name, as on Members. Each row has a round photo
(5b-vi, after photo storage; initials until then; RULINGS 2026-10-02: members see it
wherever its owner is shown, never while hidden). A tap opens the person's profile on
the gym page: their place on every board members see, and their posts once 19b exists;
nothing for a hidden person.

**What counted.** The person, and staff, open a number to see each counted day: visits
with their time and how (the desk's name, the member of staff) and "2 visits, 1 day";
workouts with their time and whether the camera or the person counted them (staff see
workout dates only, never what the workout was); and what did not count, with why
("saved 9 days late"). Other members never see a time. Every number equals its own
list, by test.

**Day-circles** (2026-09-17, amended 2026-10-02): on a week view, seven circles, Monday to
Sunday, for the days THAT board counted, so they add up to its number; the Streak's
circles are its last seven weeks; month and all-time views show none. **Amended
2026-10-04 (RULINGS that day):** every period draws the same row — a month and all time
carry THIS week's seven marks, read beside the board, and the page says so — and a mark
is a flame, lit and glowing when it counted, its outline when it did not.

**Gyms that use only part of the app** (Kd, 2026-10-02). Gym days and Streak show to
members only while the gym has recorded a counted visit in the last 30 days; Workout
days needs nothing. The gym switches any board off (19a-iii), and the console says why a
board is not showing. A lapsed gym's members see no board (2026-08-28); its staff can
still look.

**Fresh, never stored.** Worked out from the rows each time it opens, one query a board;
the page refreshes every minute while open and says when ("updated 10:42 am"), so a
staff fix (19a-iv) shows at once. The console's page reads again when the server's live
line says something changed: a board switched or a person taken off by staff at once, a
visit, a workout or Hide me at most once a minute; and once at the gym's midnight (Stage 4
item 18). Cost at full size (CLAUDE.md §4): 2,100 members with
three years of visits and workouts — how long the server answers nobody for each board
and period — measured before review.

**Proof.** Route tests: a stranger, a former or removed member and another gym's staff
get 404 from every new route, a member of staff without the tick 403. A plain model of
every board, kept in the api's tests, and a seeded random generator (no new package):
thousands of gyms with ties, hidden people, households on one record, joined records,
deleted records, rejoins, visits from before the app and silent weeks, on which the
database and the model must agree on every place and number. Real clocks, each checked
against the tz database: Asia/Kolkata, America/New_York, Europe/London, Asia/Kathmandu,
Australia/Lord_Howe, America/Santiago, and 29 February 2028. The deliberate breaks
(CLAUDE.md §4) are on Hide me.

**The board in the console, as built (19a-iii).** A Leaderboard page in the menu for staff
holding the tick `leaderboard.manage` ("Run the leaderboard": owner and manager; the owner
can give it to a trainer; it gates the reads too). Everyone with a number, a hundred a
page, by full name (the app name, or the record's when the app's is automatic; never an
email), ties by name: a person members see carries the place members see, from the same
function that ranks the members' board; a hidden person carries the reason and no place.
A person's panel: their place and number on all three boards, hidden or not, and what
counted for each (visits with time and desk or staff; a workout as its date only); their
posts join it with 19b. Take off the board / Put back (`gym_members.hidden_from_boards`),
behind a box naming who changes and what is kept; noted in `audit_log` once. Which boards
members see: `gyms.leaderboard_boards_off` (migration `0067`), a switch a board; a
switched-off board answers members `switched_off` with no row, no number and no profile
line, and their app draws no tab for it. Each switch says why its board is not showing
(switched off · no plan · nobody checked in for 30 days · fewer than 3 people), and the
page says how many people on the list have no app (Members' own match). A lapsed gym's
staff still read it and change nothing. A place is the place members see: while members
see no board (switched off, no plan, no check-ins, fewer than 3), nobody carries one. A
switch is one board a request, so two staff never undo each other.

**Fixing a visit, as built (19a-iv; §12.5 has the rule).** In "What counted" an added visit
reads "Added by Sam (staff) on 4 Oct" for the person and for staff, and a removed one stays
under "Didn't count" as "Visit removed by Sam (staff) on 4 Oct", so nothing leaves a
person's list without a trace. Staff who hold `attendance.mark` see Remove beside each
visit and Add a visit under Gym days on a person's panel; the box before either names the
person, the visit or the day, and the number it leaves ("Their Gym days, this week, go
from 3 to 2"). The person's own list carries no visit id; staff's does. An added visit
counts as its person's gym day and never makes a silent week the gym's: a week is the
gym's when the desk or staff checked somebody in AT THE TIME, so fixing one person's week
cannot break everybody else's Streak (the week stays skipped, for that person too).

**Jobs** (ROADMAP 19a-i to 19a-iv): the members' board with Gym days and Streak · Workout
days · the board in the console · fixing a visit (after 16b-ii).

### 15.6 Challenges (the document's "leagues and tournaments")

`gym_challenges`: name, words, from and until, what is counted (one of 15.5's checked
facts), everyone or people who join, alone or in teams (staff make the teams, or
members pick one), a prize in words. Its board is 15.5's query over its dates and its
people; at the end the result is posted to Updates. Knock-out brackets are later.

**Challenges, as built (19d-i).** `gym_challenges` and `gym_challenge_people` (migration
`0082`). A challenge counts **gym days** or **workout days** over its own first and last
day (the gym's calendar, both counted, 366 days at most), for **everyone in the app** or
**only people who join**, and is won by **the most** or by **reaching a number** that
everybody who gets there wins (a target is never more than the challenge's days: one a
day is counted). A prize and details in words. Staff holding `leaderboard.manage` make
one on the console's Challenges page (six that have not ended at most; a new one may
start up to 31 days back, the days since then already counting, and up to a year ahead).
Once it has started, what it counts, its first day, who is in it and its target cannot
change; its name, prize, details and last day can. Cancel is behind a box and can be
undone until its last day; nothing is ever deleted.

Its board is the leaderboard's own count (`countedDays`, `countedWorkoutDays`) and its own
ranking (`rankBoard`) over the challenge's dates, so a hidden person (Hide me, under 18,
taken off, staff, no name), a removed member and a deleted account show to nobody else:
not in a place, not in the count who joined, not in the count who reached the target.
Fewer than three people with a number: no places. Nothing is stored; a visit fixed later
changes a result.

A member's Challenges tab (the member web until the phone app): running first, then
coming, then the newest three that ended in the last 14 days with who won; a cancelled one stays,
marked, for 7 days. Each card: how it is won, its days, the prize, who is in it, the
member's own number with a bar toward the target and a flame for every counted day, their
place and what it takes to move up, the top three, Join or Leave, and the whole board
(the first hundred). Joining is open to its last day and counts the days since it
started. A gym-days challenge at a gym that checks nobody in says so, never a bare 0. A
gym on no plan: its members are sent none.

**The result posted to Updates, as built (19d-ii-b).** When a challenge's last day is over
on its gym's own clock, one post is made in the gym's Updates, from the gym and by no
worker (`gym_posts.challenge_id`, migration `0087`; the worker's `orgs.challenge_results`
job every fifteen minutes, `tools/challenge-results.ts` by hand). One post a challenge for
ever: a second run or two at once write nothing more, and a post staff remove is not made
again (its row keeps the challenge's one place; the Remove box says so). Nothing is posted
for a cancelled challenge, for one that ended more than 14 days ago, or for a gym that is
closed or on no plan, whose result is posted if its plan comes back inside those 14 days.

**The post keeps only "{name} has ended."** Who won is never stored: it is read with the
post each time (`challengeResult` on a post), and is the challenge exactly as that reader's
Challenges tab is sent it (`memberView`), less the days the tab draws as flames. So the
post and the tab give one answer; the hidden rule holds in the post as on the board; a
person who hides, leaves or deletes their account AFTER the post went up is named in it no
longer; and numbers staff type after the last day show in the post already up (until three
people have one it says the staff are still adding them, on the tab too). The post shows
the headline, the first three or every team, how it was won, its days and the prize, and
**See the challenge** while the reader's tab still lists it (`canOpen`). Staff read it on
the console's Updates as members see it, with no line of their own, told so, with **Open
the challenge** for staff who run the leaderboard and a line saying who can for the rest.
It is pinned, reacted to, reported and removed as any post of the gym's. A challenge's own
page says, before it ends, that its result is posted to Updates, and after, that it is
there (**See it in Updates** for staff who post updates), that it is hidden from members while
five reports wait, or that its post was removed; the form says it too. On no plan nothing
is posted, and a running challenge's page promises nothing. A result post whose challenge
is running again (its gym moved its clock back) is in no list of Updates until it has
ended again. Nobody is sent a message about it until the inbox (20a).

**The console's words (Kd's click-through of 19d-ii-b, RULINGS 2026-10-09).** On the
console's Challenges page a number never stands without its word ("4 gym days", "1 gym
day", "55 push-ups", "4 people"). How a challenge is won is said in the one line its
members read (`winLine`): "Most gym days wins", "Lowest seconds wins", "Reach 12 gym days",
"The team with the most gym days wins", "Reach 60 gym days as a team". The form asks **Who
counts it**: **The app**, then **What the app counts** (Gym days · Workout days), or **Your
staff**, then **What your staff count** (the gym's own word). These are the same three
counts as before (`gym_days`, `workout_days`, `own`), and a count the app makes from an
exercise (19d-iii) will be offered under The app. **How it is won**: "Most {gym days} wins"
· "Reach a target" (its box is **Target**, with the word of what it counts beside it) ·
and where the staff count, "Lowest {seconds} wins" (round one: "Fewest 5 km time wins" was no
sentence). One of the staff's own word is said as one where the word is a plain plural
("1 push-up"; "1 kg lifted" as typed). **Individual or teams**: Individual ·
Teams: you put people in them · Teams: your {members} pick their own, the words the
challenge's own page uses over its teams. A challenge's facts read "Counted by the app" or
"Counted by your staff", and who is in it as people ("Everyone in the app · 4 people").

**The gym's own count (Kd, RULINGS 2026-10-06, built in 19d-i).** A third thing a challenge
can count: `counts` `own`, with `unit` the gym's word for it ("push-ups", 30 characters).
Nothing is counted by the app: staff holding `leaderboard.manage` type each person's number
on the challenge's board (`gym_challenge_scores`, one whole number a person, 1 to
1,000,000; an empty box takes it off; `PUT …/challenges/{id}/scores`, up to 200 people a
save, noted once in `audit_log`), from its first day until 14 days after its last (the days
members still see its result), for a live app member in it. It can
be won by the most, by reaching a number (not bound by its days), or by **the lowest**
(`lowest_wins`, a fastest time; only for this count and with no target). Places, the
hidden rule and the three-people rule are the same as every other challenge's; it has no
flames, since it has no days. A number a member types is still never ranked (§15.5), and
where the app counts a challenge it never counts either (§15.10; Kd, RULINGS 2026-10-09).

**Teams, as built (19d-ii-a).** A challenge is **individual** (each person on their own) or **in teams**
(`gym_challenges.teams`: `none`, `staff`, `members`; `gym_challenge_teams`,
`gym_challenge_team_people`, migration `0086`). Staff name two to eight teams on the form
(40 characters a name, no two alike) and choose who fills them: **the staff** (Put people
in teams on the challenge's board: a team to pick beside each person, then a box that names
everyone who changes, from which team to which (read again from the server as the box
opens; five named, See all for the rest), and says nobody else is moved;
`PUT …/challenges/{id}/team-people`, up to 200 people a save, noted once in `audit_log`),
or **the members** (each team has Join team on the member's card, asked first;
`PUT …/challenges/{id}/team`). Where members pick, picking a team is how a person joins a
challenge people join (Join with no team is refused, `challenge_pick_team`); a member may change team until the first day, and after it a first
pick stands (a late joiner still picks once) and a change is refused; leaving keeps their
place in the team, so coming back opens no other. Staff may move anybody in either kind
until the last day ends. Until its first day the teams can be renamed, added or removed (a
removed team's people are left in no team, said on the form before Save); once it has
started, alone or in teams and the teams themselves cannot change, as its other rules.

A team's number is **its people's numbers added together** (the terminal's call, Kd's to
overrule; RULINGS 2026-10-09), counted over the people in the challenge now. Teams are
placed by it, the highest first (the lowest where the lowest wins), equal numbers sharing
a place, a team with no number in none. **Where the lowest wins, a team has a place only
once everyone in it that members may see has a number** (round one, RULINGS 2026-10-09): a
total with somebody's number missing is lower and would win for it; the card says how many
numbers a team waits for, and the form tells staff to give each team the same number of
people. A hidden person's missing number holds nobody back. A target is the **team's** to reach, so it is not
bound by the challenge's days, and no one person is said to have reached it. The people's
own board stays, one press away.

The hidden rule holds for teams as for places: a hidden person (Hide me, under 18, taken
off, staff, no name), a removed member and a deleted account are in no list of a team's
people, are not counted among them, and their number is **not in the team's number**, so
nobody can work it out from the total; a hidden member reads their own line and is told
their number is not added. Teammates are named only once they have a number of their own,
as the people's board names people. While fewer than three people members may see have a
number, no team has a number or a place either. Nothing of a team's number is stored.
Staff's Teams box counts everyone in a team, the hidden too, and says under it that a
team's number leaves them out. An ended challenge's teams are read with its board
(`teams` on the staff board's reply), since the list of ended challenges counts nothing.

**The console's page, redrawn in the same job (Kd, RULINGS 2026-10-09).** The page is one of
three things at a time, never all at once: a **list**, one line a challenge (name, where it
is on the calendar, its dates, what it is in a line, who is leading, Open); **one challenge**
on a page of its own (`?challenge=` in the address, All challenges to go back: what it is and
Edit and Cancel at the top, then its teams or who is leading, its prize and details, and its
Board with See the board, Enter numbers and Put people in teams); or the **form**, in three
numbered parts on one page (what and when · how it is won and who is in it · teams, prize
and details) with the challenge said back beside it as it is filled in. Every button, field
and message it had is kept.

### 15.7 A gym's own plan for a member

A trainer with `plans.write` (a new tick) opens a member's weekly workout plan and
daily food numbers as the APP built them, changes them, and saves a copy marked "From
{gym}"; the member switches between App's plan · My own · Gym's plan (the rings'
switch, 7a-iv-e). The server runs the health rules over a gym's numbers exactly as
over typed ones (never under the calorie floor; no cut for a health yes, Safe mode or
under 18). It waits for the app's own plan builder (ROADMAP Stage 1 items 6a and 6b).
**SETTLED 2026-09-22 (RULINGS): the tap is kept.** A trainer sees a member's food,
weight and plan only after the member's own yes — ONE switch on the Join screen ("Let
my coaches at {gym} see my food and weight, so they can build my plan"), off until
tapped, changeable at any time in Settings → Gym; the trainer's list says who has
shared. Without it the trainer can still write a plan from what the gym may see
(§2.4), and the screen says what is hidden and why.

### 15.8 Cards

**19a** the leaderboard, in four jobs (§15.5; takes item 1b's place) · **19b** Updates,
reactions and the safety tools, in three jobs since 2026-10-04: **19b-i** the gym's own
posts with photos, pins and reactions · **19b-ii** members' posts, the gym's switch and
the safety tools · **19b-iii** video (needs a Cloudflare Stream account — Kd's, $5 a
month for each 1,000 minutes kept and $1 for each 1,000 watched)
· **19c** events · **19d** challenges (19d-iii, a challenge about anything the app tracks: §15.10) · **19e** a gym's own plan (after Stage 1 items
6a and 6b). ONE feature for CLAUDE.md §6.

### 15.9 Where the facts came from (read 2026-09-22)

SugarWOD's own pages (a gym feed with photos, comments and fist bumps; gym
leaderboards) · Apple's App Review Guidelines, 1.2 (a filter, a report, a block,
published contact details) · Cloudflare Stream's pricing page.

### 15.10 A challenge about anything the app tracks (planned 2026-10-09; ROADMAP 19d-iii)

*(Planned, not built. Kd's words and what he ruled are RULINGS 2026-10-09. Read that day:
Strava's support page on challenges ("Manual activities will not count toward challenge
leaderboards") and BikeRadar's report of its group challenges (Most Activity, Fastest
Effort, Longest Single Activity); MoveSpring's help pages (Leaderboard, Target, Streak
and team modes; the organiser switches members' manual entry on or off); Everfit's
(a coach picks a leaderboard type from a list; "Other leaderboard types are in
development"); HubFit's (a "Challenge Type" list; Leaderboard and Milestone). Each gives
the organiser ONE list of what the product tracks, and the list grows with the product.)*

**The idea.** A gym making a challenge answers, in this order: **what it is about** (one
thing from a list of everything the app tracks, or something of its own that it names),
**who counts it** (the app, where the app measured the thing itself; or the gym's staff,
always possible), **what counts** (where there is more than one number to take), **how it
is won**, **who is in it**, then teams, prize and details as today. When the app comes to
track something new, that thing joins the list: the form, the board, teams, the posted
result and the messages are not rewritten.

**The worst thing it could do to a real person**, for the whole family: somebody wins a
prize, or loses a place, by a number nobody earned (a set typed by hand, a count the
camera never made, a run nobody ran); or a member's private activity is shown to their
gym without their choosing. Each job below names its own, and that is its first test.

**Words (one name for one thing).** *About*: Gym visits · Workouts in the app · An
exercise · Running · Something else. *Who counts it*: The app · Your staff (19d-ii-b's
words; Kd's "judge" means this). *What counts*: the number each person gets. *How it is
counted*, said to the gym and to members wherever a number is shown: "Checked in at the
front desk" · "Counted by the camera" · "Measured by GPS" · "Counted by the staff at
{gym}". *Target* for a number to reach. Individual and teams as today.

#### 15.10.1 The list

One file of plain data, `packages/shared/src/challengeSubjects.ts`, is the whole list;
nothing else in the code names a subject, as engine code never names an exercise. Each
**subject** has: an `id` that never changes and is never used again for something else;
the words the form shows; whether the gym picks from the exercise library; whether
"Everyone in the app" may be used (§15.10.5); and its **measures**, the numbers the APP
can work out for it, each with its id, its words, the word after a number, how the
number is printed, how it is counted (`desk` · `app` · `camera` · `gps`), which ways to
win it allows (most · target · fewest), and whether one a day is the most, so that a
target cannot pass the challenge's days. A subject with no measure can only be counted
by staff. The staff may count any subject on the list, in their own word ("always possible",
above): "Gym visits · Counted by the staff at {gym}" (19d-iii-a-i; the form offers it from
19d-iii-a-ii only where it offers the subject).

| Subject (`id`) | What the app can count (measure) | Counted how | Job |
|---|---|---|---|
| Gym visits (`gym_visits`) | Gym days (`days`) | front desk | 19d-iii-a: today's `gym_days` |
| Workouts in the app (`workouts`) | Workout days (`days`) | the app | 19d-iii-a: today's `workout_days` |
| An exercise (`exercise`), picked from the library | nothing at first; then all reps added up (`reps`) and days done (`days`); then best single set (`best_set`), time held (`hold_seconds`), longest hold (`best_hold`) | camera | staff count it in -a; `reps` and `days` in -b; the rest in -c |
| Running (`running`) | distance (`metres`), longest run (`longest_metres`), runs (`runs`), days with a run (`days`) | GPS | 19d-iii-d |
| Something else (`own`) | never: the gym names it and its staff count it | staff | 19d-iii-a: today's `own` |

A subject is **offered** to a gym only while the app can really do it there. The server
decides each time the form opens (`GET /v1/orgs/{gymId}/challenges/subjects`, for staff
holding `leaderboard.manage`). Running is not on the list until the phone app records
runs. For an exercise the reply marks which ones the camera can count today (those with
a live definition: squat, chair squat and jump squat of the 58, counted on Folder B's
local database on 2026-10-09), and of any other the form says "The camera can't count
{Plank} yet, so your staff count it". An exercise is marked only once the list also has
a measure for an exercise (19d-iii-b): until then the reply marks none, and the form says
of every one that the camera can't count it yet (19d-iii-a-ii, `appCountsExercise`).
Nothing is offered that the app cannot do, and
nothing a gym has is taken away: every challenge made before is one of the first, second
or last row.

**An old phone must show a new kind.** A phone app cannot be made to update. So every
challenge the server sends carries the words that show it: what it is about, the word
after a number (for one and for many), how its numbers are printed (`whole` · `time` ·
`km`) and how it is counted. A client prints those; it never looks a subject's id up in a
list of its own. A subject added next year shows correctly in this year's app.

#### 15.10.2 What is kept

`gym_challenges` holds `subject`, `measure` (null where staff count) and `counted_by`
(`app` · `staff`) in place of `counts`. One forward migration fills them from `counts`
(`gym_days` → `gym_visits` · `days` · `app`; `workout_days` → `workouts` · `days` · `app`;
`own` → `own` · null · `staff`), states the target, unit and lowest-wins CHECKs again in
their terms, and drops `counts`. `subject` and `measure` are text held to a shape by a
CHECK and to the list by the request's Zod schema, so a new subject needs no migration
of its own. The exercises of a challenge are rows of `gym_challenge_exercises` (the gym,
the challenge, the exercise: one in -a and -b, up to ten in -c), never an array of ids.
The gym's own word (`unit`) stays for a challenge its staff count: for an exercise it
starts as the exercise's own name ("squats") and the gym may change it ("seconds" for a
plank). A number is a whole number in the measure's base unit (reps, seconds, metres),
and only the printing turns it into "2 min 05 s" or "12.4 km"; a distance is cut to a
tenth, never rounded up past a target. A target is typed in the printed unit and kept in
the base unit.

#### 15.10.3 Counting

Each (subject, measure) has ONE counter, in `apps/api/src/modules/orgs/challenges/
counters.ts`: given the gym, the instant and the spans of the challenges that use it, it
returns each live member's number in each span, in one pass. §15.5's `daysInRanges` is
the pattern, and `gymDaysInRanges` and `workoutDaysInRanges` ARE the first two counters.
`countFor` asks each counter once a read, whatever the number of challenges. Everything
after the numbers is today's code and does not know where a number came from: places
(`placeEntrants`), the three-people rule, the hidden rule, teams and their totals, the
target, the staff board, the posted result.

A counter reads only what passes its subject's own rule, written once and read by the
board and by What counted alike, as `leaderboard/workouts.ts` is:
- **An exercise, by camera.** A set counts when its workout counts for Workout days
  (§15.5: inside the membership, not dated ahead, saved no earlier than an hour before it
  started and within 7 days after), it is one of the challenge's exercises, its `mode` is
  `engine`, and it is **believable** (below). A set typed by hand (`log_only`) never
  counts (Kd, RULINGS 2026-10-09: *"i agree wit you"*).
- **Running.** A run the phone's GPS recorded, its distance measured by the server from
  the track with any stretch faster than a person runs dropped (§15.5), started inside
  the membership. A typed run never counts.

**Believable, and why it has to be built.** `mode = 'engine'` is what the phone SAYS:
`packages/shared/src/events.ts` calls it "a client claim, not a verification", and today
the server checks nothing about it (the one flag `/v1/workouts/sync` writes is
`unknown_exercise`). A challenge is its first use that can decide a prize, so 19d-iii-b
builds the check the architecture planned (v1 §14, item 1) as a pure rule in
`packages/shared`: a set passes when its reps fit in its time at the exercise's own
fastest rep (`minRepMs`, never under the engine's 450 ms), the camera watched for at
least that long (`watchedMs`), and its definition was live for that exercise; its plan
settles the rest from v1 §14. A set that fails still saves, still shows in the person's
own history and is never an error to them (v1 §14); it only does not count here, and
What counted says why in one plain line. This makes a false count hard and visible, not
impossible: somebody who rebuilds the app can send believable numbers. So the gym is
told how a thing is counted where it chooses it, and keeps three things in its own
hands: count only on a day the person checked in at the gym; count at most so many a
day; take a person off the board (19a-iii). A gym that wants certainty has its staff
count.

#### 15.10.4 How it is won

As today: the most; a target, which everyone who reaches it wins; or, where a lower
number is better, the fewest. Equal numbers share a place, and a team's number is its
people's added together. What each measure allows is in the list: gym days and a best
single set have no "fewest". The fewest stays for times the staff count; the app
counting a fastest time over a set distance (Strava's Fastest Effort) is later, with
running.

#### 15.10.5 Who is in it

- **Everyone in the app** is offered only where members are ALREADY told a gym sees the
  thing (`OrgVisibilitySheet`: the days they trained, which exercises, sets, reps and hold
  time): gym visits, workouts, an exercise. The hidden rule is unchanged (Hide me, under
  18, taken off, staff, no name), and a member's card for an exercise challenge says in
  one line that their {squats} in the app count here, with Hide me one press away.
- **Only people who join** is the one choice for anything else (running; later steps or
  cycling). The Join box says what the gym's members will see and what they never will
  ("your running distance from 1 to 30 Nov; never where you ran").
- **Never counted by the app**, whatever a gym asks: weight, body measurements, water.
  Food only as 19d-iii-e (Kd, 2026-10-15, `rulings/2026-10-15-19d-iii-a-i.md`, amending
  this line's "meals, anything about nutrition"): for members who join and say yes to
  sharing it; never for under-18s; never "who ate the least wins". Otherwise members are
  promised a gym never sees them (`OrgVisibilitySheet`), and the health rules of CLAUDE.md
  §4 stand.
- A member in Safe mode is offered no exercise or running challenge the app counts until
  their clearance is confirmed, and their card says so (RULINGS 2026-09-07).

#### 15.10.6 What a gym and a member read

The form's Part 1; the rest is as 19d-ii-b left it, its words following what was picked:

```
What is the challenge about
  ( ) Gym visits            Days a member is checked in, at your front desk or by your staff.
  ( ) Workouts in the app   Days a member finishes a workout in the app.
  ( ) An exercise           One exercise from the app's library, such as squats.
  ( ) Something else        Anything the app doesn't track: a rowing time, a tug of war. You name it.
Which exercise              [ Squats ▾ ]     a list to pick from, never a box to type in
Who counts it
  ( ) The app               The camera counts each squat. Sets typed in by hand don't count.
  ( ) Your staff            Your staff enter each person's number.
```

Where there is one answer the question is a plain line, not a choice ("Counted by the
app, from front-desk check-ins."). Where the app cannot count the thing yet, The app is
shown switched off with the reason in its own line. On the challenge's page: "About ·
Squats · Counted by the camera". On a member's card: what it is about, how it is counted,
their number with its word and, from 19d-iii-b, **What counted**: each set that counted,
and each that did not with why ("typed in by hand" · "the camera couldn't watch this
set" · "saved more than 7 days later" · "over the 50 a day this challenge counts").

#### 15.10.7 The jobs

Every job is Risky (other people's numbers; a rule that ranks) and Opus xhigh. The two
extra passes run once over the family, before any gym uses a challenge the camera counts.

- **19d-iii-a, the list and the form that reads it.** The list and its route; the kept
  shape (§15.10.2); the words sent with every challenge; the form's first question read
  from the list; staff counting any exercise in the library. No challenge a gym has
  changes its numbers. *Worst thing, first test:* a challenge made before this job counts
  something else after it. Every kind (gym days · workout days · the gym's own; most ·
  target · fewest; individual · teams) reads the same numbers, places and sentences
  before and after the migration, run on a temp copy of the table. Also first: a subject
  this client has never heard of is shown from the words the server sent. If it passes
  about a thousand new lines it is two pull requests: the list and the kept shape, then
  the form.
- **19d-iii-b, an exercise the camera counts.** The believable rule; the `reps` and
  `days` counters; What counted; the member's line and Hide me. *Worst thing, first test:*
  somebody wins with squats nobody did. A table of sets sent through the real sync route
  (believable · too fast for the exercise · the camera watched nothing · typed by hand ·
  another exercise · an exercise the camera cannot count · before joining · saved late ·
  dated ahead), of which only the first counts. A member's list is measured at 20 gyms of
  200 with every challenge an exercise, and an index on a person's sets by exercise and
  day is added only if that measurement asks for it. **Waits** for the camera to count
  correctly (ROADMAP Stage 4 item 6) or for the phone app's camera. Its plan names
  2026-08-25's "no camera-dependent gym feature" as replaced for challenges.
- **19d-iii-c, more ways to count an exercise.** Up to ten exercises in one challenge;
  the best single set; time held and the longest hold, from sets the camera watched; "at
  most N a day"; "only on a day they checked in". *Worst thing, first test:* a limit the
  gym set is not kept, or a best single set is two sets added together. Its plan asks Kd
  one thing: whether time on the app's clock, with nothing watching, may count (the
  terminal recommends no: the clock times the minutes, not the exercise).
- **19d-iii-d, running.** With the phone app's running (Stage 5 item 4). *Worst thing,
  first test:* a member's route, or a run in a challenge they did not join, is shown; a
  typed or impossible run counts. The Leaderboard's Running board (§15.5, "Later") reads
  the same counter.

**Adding a feature later** (steps, cycling, whatever the app comes to track), in this
order: (1) the feature itself is built, and keeps each person's dated amounts and how
each was measured; (2) its plan says how it is counted and what is dropped as not
believable, and a typed amount never counts; (3) one row is added to the list; (4) one
counter is written, with a table test built from real records that includes what it
must drop; (5) its What counted lines; (6) its cost is measured at full size. Nothing
else is touched.

**Not in this plan:** members making challenges of their own · challenges between gyms ·
knock-outs · a clip of the camera's points run again on the server (v1 §14, item 2; for
a prize between gyms, if ever) · anything read from a watch (after launch).

---

## 16. Messages and reports

*(ADDED 2026-09-22, the same planning chat: Part 7 of Kd's planning document, agreed
that day — RULINGS 2026-09-22. A frame. It takes in ROADMAP Stage 2 items 2 and 12.
Opus xhigh: it sends data out to real people.)*

**The worst thing this section could do to a real person:** "We miss you" to somebody
the gym removed; "Payment overdue" to somebody who paid; the same message fifty times
because a job ran twice. The first tests written: a job run twice sends once; a former
or removed member gets nothing; an overdue reminder is never made for a paid bill; a
person who switched a kind of message off never gets it.

### 16.1 The channel: in the app

A gym's message to a member is a row in **the member's inbox** on that gym's page in
the phone app (the member web until it exists), with a phone notification once the
phone app has push (spec Part 6 §6) — Kd's change to the plan, RULINGS 2026-09-22.
`gym_member_messages`: gym · person · kind · the words as sent · when · read at ·
expires (30 days). **Email only where the person has no app**: the member's invitation
(9.12), a staff invitation (10.3), the owner's weekly
summary — and the sign-in code. (A lead's follow-ups go from the gym's own email, 16.3.) **No SMS** (RULINGS 2026-09-17). The one gym message
of RULINGS 2026-09-07 (a new one replaces the old; gone after 7 days) becomes the
inbox's pinned note.

**The menu says a message is waiting** (ROADMAP 20a-ii): the dot beside My Gyms lights
while any of the member's gyms holds a new message, and goes out once that gym's Inbox
is opened; with two gyms each gym's button shows its count. The list of my gyms
(`/v1/orgs/mine`) carries the count a gym, `newMessages`, by the inbox's own rule.

**Contact the gym** (ROADMAP 20a-iii; RULINGS 2026-10-09): nobody can reply in the inbox, so
under its note a button, **Contact the gym** (the studio, the trainer), opens the gym's phone
number as a link that calls and its email as a link that writes. A gym that added neither
has no button and one line, "{gym} hasn't added a phone number or email yet." The gym types
them in Settings → **How members reach you** (both optional, saved by the gym's details
route on `org.manage`; `gyms.contact_phone`, `gyms.contact_email`, migration `0090`). They
are sent with the inbox (`contact`), so only a live member of that gym reads them, and not
from a gym that is closed or on no plan. They are never the owner's mobile for payments
nor the address leads reply to: nothing is copied in. A phone number is 6 to 15 digits,
with spaces, brackets, hyphens, dots, slashes and one `+` at the start or straight after an
opening bracket (`gymContactPhoneProblem`, `packages/shared/src/gymContact.ts`). It is ONE
number: a slash after seven or more digits (ten with a country code), or a spaced slash or
hyphen with six or more digits each side, is a second number or line and is refused as
"Add one phone number only." The Call link dials the digits, and with a country code it
drops the "(0)" written after it ("+44 (0)20…" dials +44 20…). Somebody who runs the gym
they train at reads the line with a button to the Settings box.

### 16.2 The automatic messages

Each a switch in Settings → Messages, each number the gym's to change: **Welcome** (on
joining) · **Trial check-in** (day 2 of a trial membership) · **Trial ending** (2 days
before) · **We miss you** (no visit for 10 days; once for each absence) · **Membership
ending** (7 days before) · **Payment overdue** (once a bill reads Overdue on the person's
page by the gym's own grace period of §14.2, and never sooner than 3 days after its due
date: 20b-ii, RULINGS 2026-10-11) · **Birthday** · **Milestone** (the 50th visit, the 100th) · **Class reminder** (2 hours before a
booked class or personal training session: 20b-iii, RULINGS 2026-10-08 and 2026-10-11) · **Ask for a
review** (once, after a number of visits, with the gym's own review link: 20e-i, RULINGS 2026-10-08). Fixed words with the gym's
name and the person's first name; the gym may add ONE line of its own — 140
characters, no links, no `@`, held by 15.3's filter. One worker decides what is due,
by ONE pure rule over (the gym's switches and numbers, the person's record, visits,
membership and bills, what was already sent, the gym's clock), with a table test over
every kind × every reason NOT to send: former · removed · switched off by the person ·
already sent for this occasion · another automatic message that day · night by the
gym's clock · the gym lapsed. `(gym, person, kind, occasion)` is UNIQUE, so a second
run cannot send a second message. A member can switch each kind off, except a payment
notice.

**Built in 20a (2026-10-09):** the table is `gym_member_messages` (`0088`), one row a
(gym, person, kind, occasion) under a unique index. The rule is `gymMessageDue` in
`packages/shared/src/gymMessages.ts`, pure, with its table test over every kind and every
reason; the worker's `orgs.member_messages` runs it four times an hour
(`messages/send.ts`), a gym at a time with the gym's row held. **Only Welcome is sent
yet**: the other seven kinds are in the rule and are given no facts until 20b reads
memberships, bills, birthdays and visits for them. The terminal's own, Kd's to overrule
(RULINGS 2026-10-09): messages go from 08:00 up to 21:00 on the gym's clock · one a day,
picked so that the one that cannot wait a day goes first (since 20b-ii's review: birthday,
welcome, trial check-in, trial ending, membership ending, payment overdue, milestone, we
miss you; it was money first until then, which told somebody who joined last night that
they owed before it welcomed them, and lost a birthday to a notice) · a Welcome goes up to three days after
joining, and never to the gym's own staff · after its 30 days a message leaves the inbox
and its row is kept, so its occasion is never sent again · somebody removed and back sees
only what was sent since they came back (Put back opens the same stay again, so it gives
the old messages back) · a closed gym or one on no plan sends nothing
and its members are shown none. The member reads it on their gym's page, the **Inbox**
tab (`GET /v1/orgs/:gymId/inbox`), which counts what is new before it is opened; opening
it marks them read (`POST …/inbox/read`). The pinned note is the newer of the gym's cheer
and its come-back line for seven days, read from the fields `/v1/orgs/mine` already
carries; the cheer's line on the gym's card stays where it was. A person's own switches
and the gym's are 20b. **An occasion is never named by a day of the gym's calendar that
a zone change can move** (round one's L1): a Welcome's is the join's day in UTC, and 20b
names each of its own the same way (a trial's and a membership's by the row they belong
to). A gym the run cannot read is logged and skipped, the rest are still sent theirs, and
the run then fails; a gym whose new people all have their Welcome is not looked at.

**Built in 20b-i (2026-10-11; RULINGS 2026-10-10): Birthday, Visit milestone and We miss
you are sent, the gym has its box and a member their switches.** The other four (a trial's
two, Membership ending, Payment overdue) are 20b-ii, below, and the class reminder 20b-iii.
- **The gym's box**, Settings → **Automatic messages** (`org.manage`;
  `GET` and `PUT /v1/orgs/:gymId/message-settings`; `gym_message_settings`, one row a gym a
  kind, migration `0095`; a kind with no row has its starting values): for each message a
  switch, when it is sent, the words a member will read (with **[member's first name]**
  where the name goes, never a sample name: RULINGS 2026-10-11), and ONE line of the gym's own for
  that message (140 characters, a message to a group's rule for a web address and an @,
  15.3's filter), sent on a line of its own under the fixed words. The numbers are picked:
  visits 10 · 25 · 50 · 100 · 250 · 500 · 1,000, days 7 · 10 · 14 · 21 · 30. One Save.
- **Found from Sent messages** (Kd, RULINGS 2026-10-11): the page of 16.8 says "The app also
  sends Welcome, Birthday, Visit milestone and We miss you by itself. Those are not listed
  here.", with a button, **Automatic messages**, that opens this box, or "The owner can
  switch them on or off." for staff who cannot open it.
- **The words** (`automaticMessage`, `packages/shared/src/gymMessages.ts`): every automatic message reads as 16.10's
  table words it (since 28a, 2026-12-12).
- **A visit**, for a milestone, is a day the desk or staff checked the person in (the
  leaderboard's own methods): two check-ins in one day are one. A milestone is the newest
  ticked number reached by a visit of the last 7 days (`GYM_MESSAGE_MILESTONE_DAYS`) and
  stays due on each of them, so a night, or a day that already had another message, does
  not lose it; its occasion is the number (`visits:50`), so it is sent once. Somebody
  already past a number when the gym first uses this is not told of it.
- **We miss you** counts from the person's last check-in by ANY means, their own "I'm
  here" tap among them (round one, H1: somebody who taps in every day has not been away).
  It is due after the gym's days AND once the gym's desk or staff have checked somebody in
  on half of those days (rounded up) since (`missYouGymDays`): a gym that stopped using
  check-in, or was shut, tells nobody they were missed. Only while the absence is no more
  than 30 days past the gym's number (`GYM_MESSAGE_MISS_YOU_LATE_DAYS`), so nobody who
  stopped coming long ago is told on the first day. Never to the gym's own staff, never to
  somebody who never came. Its occasion is the last day they were seen, so one absence is
  one message.
- **A birthday** is read from the date of birth on the record the person holds alone (two
  accounts on one record have none), by one pure rule, `trustedBirthday`. It is no
  birthday when five of the gym's records share that date; on any 1 January or 31
  December (what a list holds when only a year was known, a system's first day, and that
  day written west of Greenwich); when it makes the person under 18, today's date and a
  later one among them (a form's date box starts at today; kept at 18 when 14e-ii let a
  business invite from 16); or over 110 years back. A real birthday that looks like one of these gets no
  message, which is the safe side; the box says so.
- **A member's switches**, under their Inbox, shut behind one button, **Choose what {gym}
  can send you**, with the news switch of 16.8 (Kd, RULINGS 2026-10-11)
  (`PUT /v1/orgs/:gymId/inbox/switches`;
  `gym_member_messages_off`): Birthday, Visit milestone, We miss you, for that gym
  alone. Welcome has none: it is sent once, on joining.
- **A gym nobody is checked in at** (no check-in by the desk or staff in 30 days, a visit
  added on a later day not counted, as in the sender's own read) reads so on the two
  messages that count visits, with a button to Attendance.
- **The sender** runs four times an hour. **Everybody in a gym is read once a day**, at the
  first run inside the gym's day (from 08:00 on its clock; `gym_message_days` keeps the
  day): that is when a birthday, a milestone and an absence are found, so they are told in
  the morning, and a milestone reached later that day the next morning. Every other run
  reads only who joined in the last three days, for their Welcome. A save of the gym's
  settings removes the day's mark, so the next run reads everybody again; a run that fails
  leaves it unmarked, and so does a read the settings were saved under (the mark is
  written with the gym's row held, and only if `gym_message_settings`'s newest
  `updated_at`, the database's own clock, is what it was when the read began). A gym closed, on no plan or asleep is not read past its own row; a
  gym's row is held only when the first read found something to write, and the write is
  made from a second read under it.

**Built in 20b-ii (2026-10-11; RULINGS that day): Trial check-in, Trial ending, Membership
ending and Payment overdue are sent.** All eight kinds now have their row in the gym's box,
in this order: Welcome · Trial check-in · Trial ending · Membership ending · Payment overdue
· Birthday · Visit milestone · We miss you. No migration: the numbers are `days` in
`gym_message_settings`.
- **Whose membership it is.** A membership and its bills belong to a record on the gym's
  list. They are a person's only where that person is a live member in the app who holds
  the record alone (`soloHolders`): a record two accounts share is nobody's, a past member's
  is not read, and somebody on the list with no app has nobody to tell
  (`messages/membershipsRepo.ts`).
- **What the rule is told** is worked out by one pure function, `membershipMessageFacts`
  (`packages/shared/src/gymMessageMemberships.ts`), from the memberships as
  `heldMembershipFacts` reads them on the gym's day. Only a membership that is RUNNING that
  day is read for anything: not one frozen, cancelled, over or still to start.
- **Payment overdue** is for an OPEN bill (not paid, not cancelled by staff, not refunded)
  of a running membership that has a price and is **billed here**: staff gave it by hand
  in the app, or a payment for it was recorded in the app. A membership taken from the
  gym's own list (17a-iii, `from_list`) with no payment here is paid for in the gym's other
  software, whatever its bills here read, and is never told (round one, H1: a gym that
  keeps its money elsewhere and sells one day pass at the desk told everybody). It goes
  `paymentNoticeAfterDays` after the due date: the first day the bill reads Overdue on the
  person's page (more than `gyms.bills_overdue_days` after it, Billing rules on
  Memberships), and never sooner than 3 days (`GYM_MESSAGE_OVERDUE_WAIT_DAYS`), since
  staff record a bank transfer or money handed over a day or two late. So the message
  never comes before the page says Overdue. On 30 mornings at most
  (`GYM_MESSAGE_OVERDUE_LATE_DAYS`), so an old bill is not news on the first day. **Only at
  a gym that recorded a payment in the app in the last 45 days**
  (`GYM_MESSAGE_PAYMENTS_DAYS`), the backstop. **One notice is for every bill of theirs
  overdue that morning**: a bill counts as told once a notice was sent on or after the
  first day its own could go; a bill that falls overdue later has its own. It is named by
  the oldest bill (`bill:<id>`). No amount is in the words. The gym can switch it off; a
  member cannot.
- **Trial check-in** goes on the day of the trial the gym picks (2 · 3 · 4 · 5 · 7, the
  first day being day 1), or a day late. **Trial ending** goes so many days before the
  trial's last day (1 · 2 · 3), and not to somebody who already has another membership in
  use (running, frozen or still to start). A trial is one whether it is free or has a
  price. Both are named by the trial's own row (`trial:<id>`), so a freeze that moves its
  last day makes no second message.
- **Membership ending** goes so many days before the last day (3 · 7 · 14 · 30) of a
  running membership that is no trial and has a last day: one time, a class pack, or a
  repeating one set to stop. Never one that renews by itself. Not where another of its
  sort is in use and runs past that day: a membership carries on a membership and a pack
  a pack, so a class pack bought beside a membership does not silence the membership's
  end. Named by its row (`ends:<id>`).
- **A short one is told halfway through** (`endingNoticeDays`): where a trial or a
  membership is shorter than twice the notice, the notice is half its length, rounded
  down (a month with 30 days picked is told 15 days before; a week's pass with 7 picked,
  3 days before), and a pass of one or two days never. So no ending is said on the day a
  membership began.
- **The words** (`automaticMessage`): 16.10's table, since 28a (2026-12-12). Somebody who asked to stop is told
  the day and not asked to stay; a class pack says the last day it can be used (it may run out of classes sooner). A last
  day is written day then month, no year. The box shows **[its last day]** where it goes.
- **A gym that does not use this part** is told on the row, with a button to where it is
  set up (who can, for staff who cannot open it): no trial on the price list and nobody on
  one (the two trial rows; Memberships), an empty price list and nobody holding a
  membership (Membership ending and Payment overdue; Memberships), no payment recorded in
  45 days (Payment overdue; Members, since a payment is recorded on a person's page).
  Archiving a type ends nobody's membership, so `trialOnList` and `priceList` stay true
  while anybody still holds one. The Payment overdue row says the day the notice goes in
  words, from `paymentNoticeAfterDays`, with a button to Billing rules. The settings read
  carries `trialOnList`, `priceList`, `payments` and `billsOverdueDays` for this.
- **A save** takes the kinds and numbers the page sent; one it left out keeps what it had,
  so a page loaded before the four new kinds can still save.
- **What the day's read costs:** no bill is read at a gym that takes no payments here or
  switched the notice off, and never one due longer ago than a notice can go.
- **A member's switches** gain Trial check-in, Trial ending and Membership ending. Payment
  overdue has none.
- **When they are found:** in the day's whole read of the gym, with birthdays and
  absences, so each goes in the morning.

**Built in 20b-iii (2026-10-11; RULINGS 2026-10-08, 2026-10-11): the Class reminder is sent.**
A ninth kind, `class_reminder`, with its row in the gym's box after Payment overdue and a
member's own switch. Migration `0096`: the kind in the three lists of kinds, `hours` on
`gym_message_settings`, and an index on personal training sessions by gym and start.
- **What it is about:** a class booking that holds a place (`booked`: not waiting, not
  cancelled, not already marked) in a class that is still on, or a personal training
  session that is still booked. A class booking is its account's; a session is its
  record's, so it is a person's only where they hold the record alone (`soloHolders`).
- **The rule** is `classReminderDue` (`packages/shared/src/gymClassReminders.ts`), pure, a
  booking at a time, on the gym's own clock, with its table test over every reason not to
  send: the gym closed or on no plan · the person removed, former or deleted · the gym's
  switch · the person's switch · not booked · the class cancelled · a fact that cannot be
  read · already started · too early · booked after the reminder's time · already sent ·
  night. It is NOT one of the day's: it goes whatever else the person was sent that day,
  and the day's one message still goes after a reminder.
- **When:** from the gym's number of hours before the start (1 · 2 · 3 · 12 · 24, 2 to
  start; `classReminderHours`) up to the start. None is sent at night (21:00 to 08:00), so
  a time that falls then is moved (`classReminderFrom`; round one, H1 and L1; the row says
  all three): from 21:00 on, to 18:00 that same evening; in the small hours, to 08:00 that morning where the class
  is still at least an hour after it (09:00 or later), and otherwise to 18:00 the evening
  before. So 24 hours before Friday's 07:30 class goes on Thursday at 08:00, and 2 hours
  before a 06:00 class goes the evening before.
- **Somebody who gets their place late** (books, or claims one from the waitlist): the
  notice that counts is the first they were in time for (`classReminderNotices`): the gym's
  own, and, where that is more than 2 hours, 2 hours (`GYM_MESSAGE_REMINDER_LATE_HOURS`).
  In time means before that long ahead of the start, or before the reminder's own first
  minute where that is later. So booked at 19:00 for tomorrow's 09:30 is reminded at 08:00;
  booked at 19:00 for tomorrow's 06:00 is reminded that evening; with 24 hours picked,
  booked 20 hours before is reminded 2 hours before; and a gym that raises its hours loses
  nobody. Somebody who got their place inside the last notice gets none: they have only
  just been told when it is.
- **The sender** reads, at each of its four runs an hour, the gym's bookings that can be
  due: those starting within `classReminderLookAheadHours` (16 hours for 1, 2 or 3 picked,
  19 for 12, 31 for 24; an hour of each is for the night the clocks go back)
  (`messages/reminders.ts`, `remindersRepo.ts`), and writes with the gym's row held from a
  second read under it. It looks up, among what was already sent, only the reminders that
  would otherwise go now. A trainer whose own record a session is booked on is not reminded
  of themself.
- **Once:** its occasion is the booking and its start (`class:<id>:<day>:<minute>`,
  `session:…`), so a second run writes nothing, and a class the gym moves after its
  reminder is reminded of again at its new time.
- **The words** (`automaticMessage`): "Hi Maya, you're booked for Yoga today at 6:00 PM at
  {gym}. See you there." · an online class: "… today at 6:00 PM with {gym}. It's an online
  class." · "Hi Maya, you have a personal training session with Sam tomorrow at 7:00 AM at
  {gym}. See you there." The day reads today, tomorrow, or "on Friday 16 October"; the
  time is on the gym's own clock (12 or 24 hour). The box shows **[the class's name]** and
  **[its day and time]** where they go.
- **A gym with nothing to book** (no class on its calendar from today, no trainer who
  offers personal training, no session to come: `bookings` on the settings read) is told
  on the row, with a button to Classes, or who can add one.
- **A gym that fails** at its day's read still has its reminders sent, and the other way
  round (`sendInTurn`); it is logged once.
- **A member is shown two switches, not eight** (Kd's click-through, RULINGS 2026-10-11):
  **About your membership and bookings** (Trial ending, Membership ending, Class reminder)
  and **News and greetings from {gym}** (the messages to many people of 16.8, Trial
  check-in, Birthday, Visit milestone, We miss you); each says in a sentence what is in it.
  A switch is on only while everything in it is; with only part of it off (one kind set by
  the older call) it reads "Some of these are off. Press to get them all." A press sets the
  whole group in one statement (`PUT …/inbox/switches` with `group`: `membership` or `news`;
  `GYM_MESSAGE_MEMBER_SWITCH_GROUPS`). The route still takes one `kind`, and the table still
  keeps a row a kind. A payment notice has no switch, as before.
- **Save in the gym's box stays in view** once something in it changed, and "Saved.", a
  save that failed, and the row and reason that stop a save are said there (`c-save-stuck`).

**Built in 20e-i (2026-10-15; RULINGS 2026-10-08): Ask for a review is sent.** A tenth kind,
`review`, last in the box and last of the day's order (it can always wait). Migration `0113`:
the kind in the three lists of kinds; `visits` and `link` on the review's own row of
`gym_message_settings`; `link` on `gym_member_messages`, each refused by the database on any
other kind and unless it starts `https://`. Read first: Mindbody asks through its review
partners once a visit is marked signed in; PushPress asks every 90 days after a check-in, with
the gym's Google "Ask for reviews" link.
- **The gym's row**: the switch, "After 5 · 10 · 20 · 30 · 50 visits" (10 to start), and
  **Your review link**, with where Google gives it. It starts OFF, and the switch cannot be
  saved on without a link (`review_link_missing`); without a link the rule reads it off
  whatever its switch says (`gymMessageSettingsFrom`). The link is the online class's rule
  (`reviewLinkSchema` = `classOnlineLinkSchema`): an `https://` address of a named site, no
  sign-in in it, nothing that cannot be seen. A save that leaves out the link or the number
  keeps them.
- **Who is asked**: somebody whose visits (as the milestone counts them: the desk or staff
  checked them in, a day at a time) have reached the gym's number, with one of them in the last
  7 days (`GYM_MESSAGE_MILESTONE_DAYS`), never the gym's own staff. Its occasion is `review`, so
  it is sent ONCE EVER per person per gym: a gym that lowers its number, or changes its link,
  asks nobody twice. On the day a gym switches it on, everybody past the number who came this
  week is asked, one a morning as any message.
- **The words**: "Hi Maya, thanks for coming to {gym}. If you have a minute, we'd love a
  review." Under them, in the inbox, a **Leave a review** button opens the link in a new tab.
  The link is kept on the message as it was sent; a link changed later is for later people.
  The inbox reply carries `link` (null on every other kind), and the browser draws a button
  only for a review whose link passes the same rule; the server sends a stored link the rule
  does not take as none. The phone's inbox, when it is built, reads the same field.
- **A member's switch**: it is in **News and greetings**, whose line says so.

### 16.3 Leads

`gym_leads`: name · email · phone · where from · `new` · `contacted` · `on_trial` ·
`joined` · `lost` · notes. Added by hand or from a file (20c-iii): **Import leads** reads
a CSV or Excel file with the member list's own reader (§9.4, §11.2's never-kept columns
dropped first), guesses name, email, phone, "heard of you from" and notes by heading
(the vendors' own export headings, read 2026-09-27), and shows before anything is saved
who is added, who is already a lead (left as they are), who is already on the member
list with the same name and contact (not added), who repeats an email or phone from an
earlier row, and each file word beside the source it was sorted into (the word kept in
the notes). Every lead from a file is New and **never ticked "Happy to hear from us"**,
whatever the file's opt-in column says. Add re-reads the file and, under the gym's lock,
adds exactly the list shown (its key) or nothing; staff tick that they may store the
people's details, as for the member list. Three follow-up emails, day 0 · day 3 · day 7, **sent by the gym from
its own email, not by the app** (RULINGS 2026-09-27): only a New lead ticked "Happy to
hear from us" is due one; the first on the day of the tick, the second 3 days after the
first is sent, the third 4 days after the second (`follow_up_due_on`, the gym's day);
**Email {first name}** opens the gym's email program with fixed words and the gym's
address, and staff press **Mark email N as sent**; an **Email due** chip and tag on the
list. Moving the status or taking the tick off stops them; a new address starts them
again. Nothing goes through our email account. Staff mark only the next one, on or
after its day, to the address the lead has now. A due day is the gym's day when it was
worked out; a gym that later changes its time zone may see one a day early or late. A lead who becomes a
member is the same person: the record is made from the lead.

**"Send them for me" (20c-v-a; RULINGS 2026-09-27).** Settings → **Follow-up emails to
leads**: the owner's switch (`org.manage`; off until turned on; a change needs a live
plan) and **Replies go to**, the gym's own address (the owner's own filled in when the
switch is first ticked), because the app's sending address has no inbox. Switching on
needs the gym's postal address and a name an email can show. With it on, the worker sends
each New, ticked lead's next follow-up on its day, from 8:00 to 20:00 by the gym's clock:
the same three letters the panel writes (`leadFollowUpLetter`), "Hi {first name}" (the
name cleaned as the gym's own words are, so a name typed as a web address carries no
link), signed with the gym's name and postal address, from "{gym} via KWAZO" on the
invitations' mailbox with Reply-To the gym's address, and a one-click **Stop** (RFC 8058).
Up to **100 new leads a gym's month** (`LEAD_EMAILS_PER_MONTH`): a lead counts once, when
the app first emails it under its tick, and its later emails go outside the count; past
100 the rest are staff's, as in 20c-ii. Through the invitations' checks (the address rule,
the domain's MX, shared mailboxes, suppressions, a gym stopped for bounces or a complaint),
their whole-app day (`INVITE_EMAILS_PER_DAY`, the two counted together), their kill switch
and their handling of Resend's answers (unclear: again under the same key; after 20 hours
taken as sent, since the same email twice is worse than one missing); and never to an
address a current record on the member list holds. `gym_lead_sends` keeps one row per
lead, tick and step (UNIQUE), whatever became of it: the worker takes a due lead under its
lock, looks again with the lead locked just before sending, and staff pressing Mark as
sent on an email the app has taken are refused (`follow_up_sent_for_you`). Stop keeps the
address from every email of that gym through the app (invitations too) and takes the
lead's tick off; staff may tick it again for a person who asks at the desk and send by
hand, but the app never emails that address for the gym again. Each lead says who sends
its next one (`followUp.by`), why the app did not (`notSent`) and when the person asked to
stop (`optedOutAt`); **Email due** counts only staff's. The app's they are only while emails
through it can go: with the operator's kill switch on (`INVITES_PAUSED`) they are staff's and
Settings says emails are paused; with sending not set up the switch cannot be turned on
(503 `invites_off`, as for invitations). The panel says when the app sends one
(`followUp.appWhen`): today; tomorrow morning, after 20:00 by the gym's clock; or
"waiting to be sent for you" — held for another try (a week of that gives it back), or its
day gone by in the sending hours. Every try, a first or another, waits for those hours.
An address stopped, bounced or on the member list is staff's at once on the panel; the
list's Email due counts it from the worker's next try, since it cannot read the keyed
address list. **What comes back (20c-v-b)**: Resend's reports on these emails are kept
by the invitations' webhook (the `lead_send` tag names the row) and acted on by the same
worker, only once Resend's own record of the email agrees: the email keeps its result
(`gym_lead_sends.result`), a hard bounce or an address Resend refuses keeps the address
from every gym, and a complaint keeps it from that gym and takes the lead's tick off if
it is still at that address, as Stop does (the panel then says why, and staff may tick
it again for a person who asks). The gym's stop (§9.12: bounces past 2 %, or a complaint
among its first 100) counts its invitations and these emails together, and stops both;
the operator's note says so. **Found on the list** (RULINGS 2026-09-29): a New lead whose
address bounces, or that the email service refuses (its own list, which a spam report
anywhere can put an address on, so never called a bounce), or who marked one of the gym's
emails as spam and has not been ticked again since, is tagged on its Leads row ("Email
bounces" · "Can't be emailed" · "Marked as spam", `emailProblem`) and counted in an
**Email problems** chip that shows only them (`followUp=problem`; found by the address's
HMAC kept on the lead, `gym_leads.email_hmac`, written by the app with every address and
filled for older leads by `tools/lead-email-hmacs.ts`); the lead's panel says the same
whoever sends the next email, or with none to come ("Emails to this address bounce. Check
the address with them."); a spam report reads "they marked one of your emails as
spam" (`optedOutHow`); and a gym whose emails through the app are stopped is told at the
top of Leads as in Settings. A lead from the gym's page, ticked by the person on the form, is emailed like
any other, as gym software does (RULINGS 2026-09-29): a stranger could type somebody
else's address, which is met the standard way, as for invitations — the robot check, the
form's limits, Stop in every email, the address check — and 20c-v-b is built before any
real gym switches this on.

**The gym's own page and its form (20c-iv-a; RULINGS 2026-09-28).** `/gyms/{slug}`, a
page of ours anyone with the link opens without signing in: the gym's name, town, today's
opening hours and the week (from Settings), its **About us** (1,000 characters) and the
**Facilities** it ticked from a fixed list of 21 (`GYM_FACILITIES`) and the ones it added
itself (**Add a facility**: up to 10, 40 characters each, shown ticked in the same list and
taken off by unticking; words that are the list's own tick the list's facility, and one
typed twice is kept once — `typedFacility`), as one list, then **Get in touch**: name, email or phone, "How did you hear about us?" (the five
sources in a visitor's words), a message (1,000), an unticked **Happy to hear from {gym}
by email**, Cloudflare Turnstile's robot check, a hidden field only robots fill (labelled
"Leave this field empty", a name no autofill knows), and
"Your details go only to {gym}, so they can reply." `?embed=1` is the form alone, and
**Leads → Your gym page** gives the code (an iframe) that shows it inside the gym's own
website, beside the link. The page is **off until the owner switches it on** (`gym_pages`;
`org.manage` changes it; staff with `members.confirm` see it and copy the link); off, of a
gym with no live plan, closed, or no such gym, both routes answer the same 404. A sent
form always answers the same `received` — for a new person, a known lead or a robot — so
the form never says who a gym has. A person no lead has by email or phone becomes a New
lead of THAT gym (`added_by` null, their source or Other, ticked only by their own tick);
one a lead already has by email (else phone) is kept as a message on that lead, which
the form never renames, re-contacts, moves or re-ticks — a stranger can type anybody's
email, and staff may have taken a tick off when the person asked for no more emails; the
person's tick is kept on the message for staff to act on. A gym at its 10,000 leads
refuses everybody alike, before anybody is looked up. Every message is kept on its
lead (`gym_lead_enquiries`, the newest 20, deleted with the lead; the foreign key is
`(gym_id, lead_id)`, so a message cannot sit on another gym's lead) and shown in the
lead's panel as typed; the list tags the lead **From your page**. Limits, in this order:
60 sends an hour from one address (any send), then the hidden field, then the robot
check, then 120 messages an hour to one page — counted only for sends that passed the
robot check, so robots cannot use a page up; a page over it says "This page is getting a
lot of messages…", not "from here". Only our secret and the token are sent to Cloudflare.
The public page carries only TODAY's closure: notes further ahead were written for
members. A robot check that never loaded (a blocker) says to turn the blocker off or
contact the gym, not to try again.

**Photos (20c-iv-b).** At most 10 a gym, 2 MB each (`gym_page_photos`, the database's own
position rule 0–9 refusing an eleventh). The owner adds, removes and picks the **Main
photo** in the same panel, and they go on Save like everything else there; staff with
`members.confirm` see them. The browser redraws a picked photo at most 2,000 px on its
longest side as a JPEG, so a phone's photo fits. The server then checks the first bytes
(JPEG, PNG or WebP only) and **rebuilds the file from what draws the picture and nothing
else** (`photoBytes.ts`): no EXIF, XMP, IPTC, text chunk, thumbnail, or byte after the
picture's end — so no GPS position, camera or time — keeping only the colour profile and,
for a JPEG, the orientation in a block of its own. It keeps the file under a key it makes
(`gym-page/{gym}/{photo}.{ext}`), on the server's disk (`PHOTO_DIR`, required in
production) until Cloudflare R2 at deploy. The public page shows the main photo large and
the rest in a row; a tap opens one full size. A photo is served at
`/v1/public/gyms/{slug}/photos/{id}` only while the page shows (the same 404 otherwise),
as its checked type with `nosniff` and a sandboxing CSP, cached five minutes (a year in a visitor's own browser since
Q14-a, §16.11).

**Built in 20e-ii-a (2026-10-15; RULINGS 2026-10-08 and `rulings/2026-10-15-20e-ii-a.md`):
Refer a friend, the offer, the invite link and the lead marked.** Read first: Mindbody's
Branded App gives each client a referral code, and both rewards are issued by themselves
once the new client makes a qualifying visit or purchase; PushPress marks each lead with
where it came from ("Referred by"). Migration `0117`.
- **The offer** (Settings → **Refer a friend**, `org.manage`; `gym_referral_settings`): a
  switch and two gifts, set in the box itself (Kd at the click-through: setting it up across
  two pages was too complicated), either alone or both. Each is "No gift", a percentage or an
  amount (in the business's money; with no country set, only a percentage). On with neither
  is refused (`no_gift`), said under the switch and beside Save. Save stays in view at the
  foot of the screen (above the phone's tabs) while anything is not saved, and closing the tab
  then asks first. Below the boxes, what a member and a friend will read.
- **The member's gift comes off their next payment, by itself** (Kd, "A yes"): kept on the
  offer (`member_gift_kind`, `member_percent_bp`, `member_amount_minor`, `member_currency`),
  no code. A code only takes money off something new (a membership given, a product sold),
  never a payment owed on the membership a member already has, so a code was the wrong gift
  for a member. 20e-ii-b gives it: their next bill on the membership they have, else credit
  on their page for the next thing they pay for.
- **The friend's gift is a promo code the app makes, for the business, never shown to the
  friend** (the invite reply carries the gift's words alone; 20e-ii-b fills it in when staff
  add the friend's membership, with Remove, and matches Add member to Leads by email or phone
  so the chain holds): off the first payment of a new
  membership, every payment of one, or products sold at the desk. On Save it is kept as a
  discount of its own, "Refer a friend: friend's gift, WELCOME20", listed under Discounts like
  any other, with a **See it in Discounts** button beside its code. A code is unique within a
  business only; the app takes the next free one (WELCOME20B…) where the business already uses
  it. Saved again with the same gift, the same code. A changed gift nobody has used changes
  its discount and code; once somebody has used it, it is archived (its sales keep what they
  were sold at) and the new gift gets its own. "No gift" archives it. No friend holds the code,
  so no replaced code is left in use. A code never shows a number the gift is not: 12.5% or
  £5.50 is plain WELCOME. The offer and the code
  are written in one transaction under the gym's row lock. A code archived under Discounts is
  promised to nobody until the box is saved again.
- **A gift in words** (`referralGiftWords`) is said from the discount as it is: "10% off their
  first membership payment, until 31 December 2026" ("your" where the friend reads it). A gift whose code cannot be used
  today (ended, used up, archived, not started, no code) is promised to nobody.
- **The member's link** (`GET /v1/orgs/{gym}/referral`, a live member only; 404 for anybody
  else): a random code of 16 of `a-z2-7` (80 bits), one per member per business
  (`gym_referral_links`), made the first time and the same after. The reply carries the
  link's path and the offer's lines, among them "Your friend will see your first name,
  Maya." and, last, "Offer provided by {business}. Subject to change." (the words referral programmes
  use, Kd 2026-12-24). The phone's
  Invite a friend (Stage 5 item 20) reads this route.
- **The invite page** (`/invite/{code}`, public; `GET /v1/public/invites/{code}`): every
  business has it, with or without a page of its own. A welcome, not a form (Kd: "the form
  looks really generic"): a warm header, "**Maya** invited you to join {business}." (the
  member's **first name only**, Kd "B yes": never their surname, email or id), the friend's gift
  as a ticket with no code to remember ("Applied when you join"; Kd: the
  friend should not have to tell staff anything), three steps, then the form, and a button to the
  business's own page where it has one. Its form is the page's form with **Email *** required
  (Kd) and without "How did you hear about us?"
  (`POST …/enquiries`, the same robot check and the same limits, counted against the same
  business), and its lead's source is A friend. The page is opened at most 600 times an hour
  per link from one address, and 6,000 an hour from one address in all (a carrier puts
  thousands of phones behind one address); the form spends only the page form's own limits. A code that is not one, of a member who has
  left, of a business that switched the offer off, is closed or on no plan: the same 404,
  "This invite link isn't working. Ask the person who sent it for a new one."
- **The lead marked** (`gym_leads.referred_by`, `referred_at`): only a NEW lead, and only
  while the member still is one and the offer is still on, asked again in the write's own
  transaction. A lead already there is never changed by the form, so nobody is claimed by a
  second member. A member using their own link with their own email (a "+tag" address counts
  as theirs) or phone is not their own friend: a backstop, since the member's gift still waits
  for a second person to join and pay. Leads and the lead's page say **Invited by Maya Rao** (the gym's list's name where
  that record is theirs alone, else their app name; the invite page and the member's own line
  use their app name); one who left reads "…, who is no longer a member"; one whose
  account is deleted reads "Invited by a member who has since deleted their account".
- **Privacy**: a link is the member's own (deleted at Day 14, exported); the lead's
  `referred_by` is the gym's record, `ON DELETE set null`.

**Built in 20e-ii-b-i (2026-10-15; `rulings/2026-10-15-20e-ii-b-i.md`): the friend's gift
given, and Add member finds the person in Leads.** Migration `0119`. The member's gift is
20e-ii-b-ii.
- **Add member looks in Leads** while staff type (`GET /v1/orgs/{gym}/leads/match`,
  `members.confirm`): a lead not yet joined with the email or phone typed (cleaned by the
  list's own rules, so "07700 900123" finds "+44 7700 900123"; case does not matter; a Gmail
  address with its dots or a "+tag" is another address). With the same name: "Tara Shah is in
  Leads, invited by Maya Rao. Adding them marks them Joined." With another name: "Tara in
  Leads has this email or phone…" and a tick, "This is Tara: mark them Joined in Leads"
  (`joinRule.ts`'s test: a shared contact with another name is not proof), in a coloured box
  with an icon so it is seen (Kd at the click-through). Saved, the lead
  shown (`leadId`) is Joined as the new record in Add member's own transaction, while it
  still shares the email or phone; a lead the screen did not show is never changed (a person
  added before the lookup answered is added as before). The box says "Tara Shah was in Leads
  and is now marked Joined."
- **The friend's gift** (the offer's discount, marked `gym_discounts.referral_gift`) is
  offered only to a record a lead of THIS business joined after coming by a member's link,
  who held no membership here before the invite, and who has not had it on a membership or a
  desk sale that stands: once. It is filled in, under "Friend's gift filled in", with what
  it is, who invited them and **Remove** (then **Put it back**), on Add member's membership,
  a person's Add membership, and Sell when the person picked is that friend (a products
  gift); the Price, Discount and Total lines show it. It is in nobody else's Discount list
  and no promo code finds it. The server asks the same rule inside the write, under the
  record's lock, and refuses anybody else (`friend_gift_not_theirs`, "Refer a friend's gift
  is only for a friend a member invited, and only once."); a walk-in never has it.
- **The lead says what became of it**, on its own page, once joined: "Friend's gift given on
  Gold Monthly, 15 October 2026." · "Tara has not had the friend's gift yet (20% off their first
  membership payment). It was not used when Priya Desk added Tara's Gold Monthly on 15
  October 2026. It will be filled in again when Tara's next membership is added." (who, from the
  gym's own record of the membership being given; nobody is sent a message, Kd) · "Friend's gift (20% off their first
  membership payment): filled in when Tara's membership is added." · "No friend's gift: Tara had a membership here before they
  were invited." · "No friend's gift: Refer a friend has no friend's gift that can be used
  today." (`friendGiftState`, `friendGiftLine`).
- **A voided payment** leaves the membership's discount as it was: the gift was given on the
  membership, and voiding a payment records it wrongly taken, not the membership undone.

**Built in 20e-ii-b-ii-a (2026-10-15; `rulings/2026-10-15-20e-ii-b-ii-a.md`): the member's
gift, money off.** Migration `0121`. Free days, the owner's second choice, is 20e-ii-b-ii-b.
- **Given** (`referrals/memberGiftRepo.ts`, `gym_referral_member_gifts`) inside the write that
  records a payment that stands for a friend `friendGiftRows` names: a membership payment
  (Record payment, or Add membership paid) or a sale at the desk to that record. A free trial
  is no payment. Only to the member whose link it was, while they are still a member with a
  live account, the offer is on and has a member's gift, and never to the friend themselves.
  Once a friend (a unique index; two servers at one instant give one), and only for the friend's
  first payment that stands: a later one gives nothing, whatever changed since (round one). Two
  records of one friend joined carry the gift to the kept record. The gift is kept as the
  offer was then.
- **Told** in the member's inbox, once a friend (kind `referral_gift`, never one of the day's
  automatic messages, never switched off): "A friend you invited has joined Iron Gym and made
  their first payment. You get £10.00 off your next payment, applied automatically." The
  friend is not named. A member in the app with no record on Members is told "…your next
  payment at Iron Gym." instead, and the lead says the gift waits until staff add them to the
  list, with **Find Ned Fox in the app** (Members, In the app).
- **Where it comes off**, only on the record the member's own account holds today, at this
  business: the earliest open bill with nothing paid on it of a membership in use, at once;
  else the next bill the hourly run opens; else it is filled in, with Remove, on Add
  membership (off the first bill, after any discount) and at Sell (in a discount's place).
  The bill is opened again at its own price less the gift, with its own tax rate, and says
  "Refer a friend gift for inviting Tara Shah: £10.00 off", so staff see why at a glance (Kd
  at the click-through); a sale keeps it as its discount line, "Refer a friend gift"
  (`gym_sales.member_gift`), which Sell's list says the same way, and the member's own
  receipt says without the friend's name. It comes off only where something is left to pay, as every
  discount here: a gift as large as the price waits for a payment it is smaller than, and the
  screen says "It can't be used on Protein tub, so it is kept for their next payment." A bill
  paid ahead before it opens is opened at its full price; the gift waits for the next. Until
  used it waits on the person's page: "Refer a friend gift, £10.00 off, for inviting Tara
  Shah. It comes off their next bill by itself, or is filled in when you add a membership or
  sell to them."
- **Taken back**: the friend's payment voided (today, Undo payment or Undo sale) or refunded
  in full while the gift is not used: it stands instead on another of the friend's payments
  that does, where there is one, else it is taken back, and nobody is sent a message. One
  already taken off stays. A refund taken back gives it again, with no second message. A bill
  the gift came off, cancelled by staff or with its membership, or a sale it came off voided:
  the gift waits again where one of the friend's payments still stands, and is taken back where
  none does (round one).
- **The lead says** (`memberGiftLine`): "Maya Rao's gift for inviting Tara (£10.00 off) came
  off their Gold Monthly bill due 1 November 2026." · "…came off their Protein tub at Sell on
  20 October 2026." · "…comes off their next bill, or is filled in when they next add a
  membership or buy at Sell." · "…was taken back: Tara's payment of 15 October 2026 was
  voided before the gift was used." (or "was refunded in full").
- **Cost** (`apps/api/.cost/measure-member-gift.ts`, rolled back): the friend rule on every
  payment, 4.5 to 6.6 ms at 10,000 leads; one person's waiting gift 4.7 to 5.0 ms; the hourly
  run taking 200 waiting gifts off 200 bills at once 166 to 284 ms (written in one statement
  each), 7 to 9 ms with nothing waiting.

**Built in 20e-ii-b-ii-b (2026-10-16; `rulings/2026-10-16-20e-ii-b-ii-b.md`): the member's
gift as free days, and what money off comes off.** Migration `0123`.
- **Four choices** for the member's gift in Settings → Refer a friend (Kd: "money off" alone
  was vague): No gift · money off **their next membership payment** (their next bill by itself,
  else filled in at Add membership) · money off **products bought at the desk** (filled in at
  Sell) · **free days on their membership**, 1 to 90, with money off their next membership
  payment for a member who has no membership then (a percentage or an amount, both required).
  Each gift is kept as the offer was when it was given (`gift_on`, `days`). A gift off products
  is never filled in at Add membership, nor one off a membership at Sell, and the server refuses
  either (`member_gift_not_theirs`). The member's words say which: "£10.00 off your next
  membership payment" · "…off your next purchase at the desk" · "14 free days on your
  membership", and then "No membership at that time? You get £10.00 off your next
  membership payment instead."
- **Where the days go** (`addGiftDays`, `giftDaysTarget`, pure, in `heldMemberships.ts`): on the
  record the inviting member's own account holds at this business, the paid membership in use
  (active or frozen, not free, not over) whose next date, its renewal else its last day, comes
  first; a frozen one after those. They are added at the end of the period the member is in, or
  of what they have paid where that is further on: that period and every later one start that
  many days later, and nothing already begun moves, so what is owed today, and since when, is
  unchanged (Kd's example: paid to 14 November, 14 days on 3 November, the next bill 29
  November and every one after on the 29th; a freeze already moves the billing day the same
  way). A membership that ends ends later; a class pack's last day moves and its classes do
  not. Kept on the membership as `gift_days` before period `gift_from`; a second gift before
  those days begin joins them, and one after folds them into `frozen_days`. Where earlier days
  and what is paid no longer meet (paid on past where the days wait, or owed for a period from
  before them) no place moves nothing paid or owed, and the money is given instead. With no
  membership that can take them, or no record on the list, the money is given, as 20e-ii-b-ii-a
  gives it. The days are written with the gift, under the gym's lock and the member's record's,
  once a friend.
- **Told**: "A friend you invited has joined Iron Gym and made their first payment. You get 14
  free days, added to your Gold Monthly: it now renews on 29 November 2026." ("…it now ends on…";
  while frozen, no date: it moves when unfrozen). The friend is not named.
- **Seen**: under the membership on the person's page, "Refer a friend gift for inviting Tara
  Shah: 14 days added", its dates already holding them; on the friend's lead, "Maya Rao's gift for
  inviting Tara (14 free days) was added to their Gold Monthly on 3 November 2026."
- **Taken back** (Kd: what happens when the friend's payment is voided): the friend's payment
  voided or refunded in full while the member has reached none of the days, and no other payment
  of the friend's stands: the days are taken off and the renewal is where it was, with no
  message, and the lead says "…(14 free days) was taken back: Tara's payment of … was voided."
  Once the member is in them, they stay, as money already taken off a bill stays.
- **Square** (ROADMAP 18d, Kd 2026-10-16): when a payment company charges a saved card, any
  change to a membership's dates, a freeze or free days, moves its charge date in the same step.
- **Cost**: not a list of people. One gift reads and writes the inviting member's own record
  (at most 500 memberships, `IN_USE_READ`) inside the friend's payment, under the gym's lock;
  the person's page reads the days of the memberships it already shows, in one statement.

### 16.4 At risk

The console lists members whose visits have dropped — came in at least 2 of the last
4 full weeks before, and not at all in the last 14 days; both numbers the gym's — each
with their last visit and one tap to send a cheer (RULINGS 2026-09-02, 2026-09-05).
It reads visits (§12), so a gym with no check-in in use is told the list needs one.
It takes the place of "slipping away" (ROADMAP Stage 2 item 2). The owner's weekly
summary is a box on Overview (20d-ii, below): new, left, at risk, visits against the 7 days
before, payments due. The same by email is ROADMAP 20d-iii.

**Built in 20d-i (2026-10-12; RULINGS that day): the list.** The weekly summary is 20d-ii, below.
- **The page**, **At risk**, has its own line in the menu under Attendance, for whoever
  holds `members.read` (`GET /v1/orgs/:gymId/at-risk`). Overview says how many there are,
  with a button to it, and says nothing while there is nobody.
- **The rule** is `atRiskOf` (`packages/shared/src/atRisk.ts`), pure, a person at a time.
  **A day somebody came** is a check-in by ANY means (the desk's scan, staff's Check in,
  a visit staff added later, their own tap) or a day staff marked them as there without
  one: a class place marked Attended, a personal training session marked attended (round one,
  H3; a no-show, a booking and a cancelled place are not). Somebody is at risk when the
  last day they came is the gym's number of days back or more (7 · 10 · 14 · 21 · 30; 14
  to start) and no more than 90; they came in at least the gym's number (1 to 4; 2 to
  start) of **the four weeks that ended on that day** (the 28 days up to it, in sevens),
  so nobody leaves the list only because days pass; and **the gym went on recording who
  came** since (`atRiskGymKeptOn`): the days anybody came since, a week, are at least half
  of the days a week in the four weeks before. That is the gym's OWN rhythm, never the
  calendar (round one, H1): a gym open Monday, Wednesday and Friday, or at weekends only,
  is in use; a gym that was shut, or stopped recording, names nobody for that time. A
  visit dated after today is a visit. Anything unreadable is no decision.
- **Who is read**: a record on the gym's list, with the visits that name it and those of
  the app accounts that hold it; and somebody in the app with no record. **Never listed**:
  a past member, somebody removed from the app with no record, the owner and the gym's
  staff, anybody the Members list reads as Frozen, Ended or Cancelled (`heldOnListOf`:
  one answer on both pages), and anybody away more than 90 days. Most regular first, then
  who stopped most lately; the first 200, with the count of all.
- **The gym's two numbers** are on the page, saved by `org.manage` at a gym on a plan
  (`PUT …/at-risk/settings`; `gyms.at_risk_quiet_days`, `gyms.at_risk_weeks_came`,
  migration `0098`); other staff read who can change them.
- **One press** on a row opens a box under it with the four come-back lines of 16.1's
  pinned note (`GYM_COME_BACK_LINES`) and, for staff holding `members.confirm`, **Write
  your own message**. Send writes a ready-made line (`POST …/members/:userId/nudge`) or
  the gym's own words (`POST …/at-risk/messages`, with the box's own key, so a second
  press sends nothing more), and the row says what was sent and the day another may go.
  **One come-back message to a person, of either kind, then 3 days**
  (`GYM_COME_BACK_WAIT_DAYS`; it was 7 until Kd's click-through, RULINGS 2026-10-12),
  asked with the gym's row held (`comeBackTooSoon`). The gym's own words are checked as a
  message to a group's are (16.8: 500 characters, no web address, no @, 15.3's filter) and
  kept as one (`gym_group_messages.one_person`, migration `0098`): the member reads them in
  their Inbox for 30 days, Sent messages lists them, and they are not one of the day's
  three messages to groups. They are not sent to somebody who switched the gym's messages
  off (a ready-made line still is), **nor to anybody the list does not name at that
  moment** (`member_not_at_risk`: this is no second way to write to everybody; the
  ready-made line keeps its older reach). A box's key is that box's: pressed twice it sends
  once and answers when it went, and for another person it is refused
  (`message_key_used`). A message is offered only where ONE live app account holds the
  record. Somebody with no app, or a record more than one account uses, reads why, with a
  button that opens their own page, where their phone and email are. Each limit that counts
  the gym's address is asked after the staff check, so a refused ask leaves it alone.
- **A gym that uses only part of the app**: with no check-in ever, or check-in begun less
  than its number of days ago, the page says so, with a button to Attendance and no list;
  with far fewer days of check-ins lately than is usual THERE it says so, in days
  ("People came in on only 2 of the last 14 days, far fewer than is usual at
  {gym}."), above the list, or alone when nobody is listed. Never "Nobody has stopped
  coming" from a gym that checks nobody in; where it is said, it is that sentence and no
  more. The page's words say "come in", and its last line says what coming in is.
- **Left as it was**: the older list of three quiet days that Overview's answer still
  carries (`getGymSlippingAway`); no screen draws it.

**Built in 20d-ii (2026-10-12; RULINGS that day): the summary is a box on Overview, not an
email.** Kd chose a notice in the console over the email; the email is ROADMAP 20d-iii, for
later.
- **The box**, **Last 7 days**, on Overview, says the days it counts (the seven whole days
  that ended yesterday, on the gym's calendar) and has up to four rows, each with a button
  to the page that holds the detail: **Members** ("2 new · 1 left", Open Reports) · **At
  risk** ("3 members have stopped coming", See who) · **Visits** ("212 visits", "187 in
  the 7 days before", Open Attendance) · **Payment due** ("2 members have a payment due",
  See who). It takes the place of Overview's At risk line. Counts only: no name leaves the
  server (`GET /v1/orgs/:gymId/week`, `gymWeekResponseSchema`).
- **Each figure is its own page's**, read by that page's rule, and is sent only to staff
  who may open that page: new and left by Reports' rule (`listPeople`, `reports.read`) ·
  at risk as the At risk page counts today (`countAtRisk`, `members.read`) · visits as
  rows of the Attendance page (`attendance.read`) · payment due as the Members list's
  "Payment due" chip counts today (`members.confirm`).
- **A part the gym does not use is left out, never a nought**: Members while the list
  itself began in those days · At risk while check-in was never used, has only just begun
  or has stopped · Visits before the first check-in, and the comparison where check-in
  began inside the seven days before · Payment due at a gym that has billed nobody and
  whose list names nobody as owing. With no part there is no box.
- **Payment due never says "nobody" where the app cannot know** (round one): the row
  also counts the past members who still owe (`pastOwing`, the Members list's Past members
  chip) and says them ("1 past member has a payment due"), with its own button; and a gym
  whose own list gives anybody the app does not bill a payment word of its own ("Overdue",
  "Unpaid") is told a count when there is one and nothing otherwise.
- **See who beside Payment due** opens Members already showing them
  (`/members?show=payment-due`; for past members `?show=past-payment-due`), read once and
  taken off the address.

### 16.5 Reports

One Reports page (`reports.read`: owner and manager), every figure with the info
symbol that says exactly how it is worked out, and a CSV download. **Members**: active
now · new and left this month · **churn** (those who left in the month over those
active at its start) · retention (1 − churn) · the average stay of those who left —
from the durable records of §11.1, which is why a leaver is kept. **Attendance**:
visits by day and week · the busiest hours (weekday by hour) · visits a member a week ·
how full classes are (booked over places) · no-shows. **Money** — read from the gym's
notebook (§14.2), which holds the gym's prices and every payment though the app never
holds the money: **MRR** (each active repeating membership's sold-at price as one
month) · collected this month · overdue · **lifetime value** (monthly money a member
over monthly churn). A gym that keeps its billing in other software has no money
report and is told why. A figure with too little behind it — under three full months
for churn and lifetime value — says "not enough data yet", never a made-up number
(RULINGS 2026-07-15). Worked out when the page opens from indexed rows or §3.2's
nightly rollups, the cost measured at the biggest size sold (2,000 on the list since
2026-09-24, with 6,000 former records, beside 19 gyms of 200; `tools/measure-reports-cost.ts`).

**Built by 21a-i (2026-10-10): the page and the members figures.** `reports.read` is a
tick of its own (owner and manager; the owner can give it to a trainer), and Reports has
its own line in the menu. A person **starts** on the join date the gym gave, when it is
earlier than the day they went on the list, and otherwise on that day; they **leave** on
the day they are removed from the list (a membership that runs out removes nobody: Kd,
RULINGS 2026-10-10). Somebody removed and put back counts as there the whole time; a
record deleted for good is not counted. **Churn** is the people on the list as a month
began who left during it, over the newest three full months taken together (a person
counts at a month's start only if the list held them before that month ended, so a late
import fills no earlier month); retention is
the rest of 100; the **average stay** is over those who left in the twelve months shown.
A full month is one the list was kept for from its first day. Before three of them the
three figures read "Not enough data yet", and while nobody has ever been removed Left and
the three read "Nobody has been removed from your member list yet", never a zero: a gym
that uses only part of the app is told what feeds a figure, with a button to the place
(RULINGS 2026-10-10). The month the list began shows no New (its first people are not new members) and no
"at start". **Leads that became members**: leads marked Joined over all leads, by where
they heard of the gym; until one lead is marked Joined the shares are a sentence. Each table downloads as a CSV of counts, never a name.
Worked out when the page opens, in one statement over the gym's list.

**Built by 21a-ii (2026-10-10): attendance.** A **visit** is a row of the Attendance page
(a scan at the desk, staff's Check in, a visit staff added later), so a day or a week here
is the number Attendance and Overview show; a person is their record on the list, or their
app account when the visit has none. Shown: the last 28 days one by one and the last 12
weeks, Monday to Sunday, from the gym's first check-in on (a day nobody came is a zero;
nothing earlier is drawn). **Visits a member a week** is the visits, over the newest four
full weeks, of the people on the list today who were on it when those weeks began (somebody
added since could not have come), shared between them and those weeks, with how many of
them came at all; a visit that names only a member's app account is that member's. **The busiest hours** are check-ins by weekday and hour on the
gym's clock over the newest eight full weeks, the weekday and the hour read off one moment;
a visit added on a later day has no time and is left out, and hours that tie are all named
(past three, none is). Both wait for two
full weeks of check-ins and read "Not enough data yet" until then; only whole weeks are
counted, so every weekday is counted the same number of times. **How full classes are**
is places booked (booked, came or no-show; never a cancelled booking or the waitlist) over
places, in classes that started in the last 56 days; a cancelled class and a class with no
limit on places are left out. **No-shows** are the places marked No-show over the places
marked Attended or No-show, so a place nobody marked is in neither, and a gym that marks
nobody reads a sentence and a button to the Calendar, never 0%. A gym with no check-in, or
no classes, reads what feeds each with a button to Attendance or Classes. Each table
downloads as a CSV of counts. `GET /v1/orgs/:gymId/reports/attendance` (`reports.read`),
from the same allowance as the members read; the rule is `attendanceReportFrom`
(`packages/shared/src/reportsAttendance.ts`), the counts `reports/repo.ts`, read from
`gym_attendance` and the class tables themselves, not the nightly rollup. Known and left: for
up to a day after a gym moves its clock west, a visit dated tomorrow on the new clock is in
no figure.

**Built by 21b-i (2026-10-13): money.** Read from the notebook of §14.2 and shown under
Attendance, for staff who hold `reports.read` AND `billing.members`: an owner who lets a
trainer see attendance has not shown them what the gym takes, and such a person reads
"Your role doesn't allow you to see money figures." **Monthly recurring revenue** is the
price of every repeating membership in use today as one month (a term of months or years
shared out, a week counted as a twelfth of fifty-two), for people on the list; one that
is frozen, not started, ended, cancelled or free is not counted, and one that is running
and owing is. **Collected** is the payments that stand, each in the month of the gym's day
it was paid on, less the refunds that stand, each in the month the money went back; a
payment or a refund that was undone is not money. **Payment due** is every bill still open
whose day has come, less what is paid on it, for people on the list and past members
together, with how much of it is overdue by the gym's own grace period (§14.2) and a
button to Members already showing who owes. The people counted are those with a bill
here; anybody else the Members list reads as "Payment due" (the gym's own file says so, or
their bill is not opened yet) is said beside them, "3 more are marked Payment due on your
member list, with no amount in the app", so the tile, Overview's box and the list its
button opens count the same people. **Lifetime value** is the money a member
brings in a month over monthly churn, both over the same three full months as the Members
figures' churn (`churnBasis`, one helper for both): the money collected in those months
for each member who left in them. It reads "Not enough data yet" until payments were
recorded here for the whole of those months, and a sentence where nobody left in them or
where those months gave back as much as they took.
**Month by month** (from the month of the first payment, twelve at most) and **by
membership** (in use now, monthly recurring, collected this month and in the last twelve)
each download as a CSV of amounts, never a name. **A gym with no figures** reads why and
has a button: nothing given here yet (Set up memberships), or no payment recorded here
(Open Members; "If you take payments in other software, your money figures are there"),
never a zero. Money is counted in the currency of the gym's country once a payment stands
in it, and until then in the currency of its newest payment (a membership
keeps the currency it was given in, so a gym whose country changed still reads the money it
recorded); payments and bills in another currency are left out and the page says so.
`GET /v1/orgs/:gymId/reports/money`, from the same allowance as the other two reads; the
rule is `moneyReportFrom` (`packages/shared/src/reportsMoney.ts`), the sums `readMoney`
(`reports/repo.ts`), in one snapshot with the list's own counts. Money by product and by
staff came with 21b-ii, below.

**Built by 21b-ii (2026-10-14): money by product and by staff.** Kd's choice of "a coach's
money" (`rulings/2026-10-14-21b-ii.md`): the money each staff member **took in**, the
payments and sales they recorded, as standard "sales by staff" reports do; the value of
sessions a coach ran is payroll and is not built. **Product sales** of the Sell page (§14.3)
that stand count in Collected, its months and its year-earlier line, each in the month of
the day it was sold, in the gym's currency; a sale taken back is not money, and a sale in
another currency is left out and said. The month-by-month table reads Memberships ·
Product sales · Refunded · Collected only where a month it shows holds a sale, so a gym
that never sells at the desk reads no column of zeros. A gym that has given no membership
and sold something has its figures. Lifetime value stays membership money only, since a
sale may be a walk-in's. **Money by product**: each product sold in the period, how many
and the money, the most money first. **Sales by staff** (Staff member · Membership
payments · Product sales · Total): each staff member who recorded a payment or a sale in
the period, the most first; every account since deleted is one row, "Deleted account",
last; two staff with the same name each have the part of their email before the @ beside
it; refunds come off Collected, not off a person, and the table says so. Collected's year
earlier sets each part beside its own history: where the period has desk sales and no sale
was recorded by those days, there is no figure, and the line says when the first sale was
(a gym that records payments and has just begun using the Sell page), and the same for
payments; a part with nothing in the period and no history then is left out of both sides.
Under Collected, with desk sales, Memberships · Product sales · Refunded are lines of their
own. Both follow the period and download as CSV; both are shown
only with `billing.members`, like every money figure. The money read is the only Reports
read that names a person, and it names only staff. Cost at twelve months, with 72,100 sales
for the big gym: HANDOFF has the table.

**Built by 21d-i (2026-10-13): the period.** One control at the top of Reports, **Last 4
weeks · Last 3 months · Last 12 months**, that every part of the page follows; the page
opens on twelve months, and the choice is in the address (`?period=4w|3m|12m`), so a page
loaded again shows the same one. Four weeks are today and the 27 days before it. Three and
twelve months are whole calendar months with the month in progress last, so a
month-by-month table adds up to the period's own figure. One rule says which days a period
covers (`reportPeriodOf`, `packages/shared/src/reportPeriod.ts`); each of the three reads
takes the period, counts those days and answers with them (`period: { key, from, to }`),
and the page's words are made from the answer, never from what was pressed. **What follows
the period:** new members and members who left, the average stay of those who left, the
months listed, and leads (those added in the period, and how many of them are marked
Joined; a gym with leads and none added in the period reads "No lead was added in the
last 4 weeks", never "no leads yet") · visits and the people who made them, the days and the weeks (the week
a period begins in starts on the period's first day and says so), visits a member a week
over the whole weeks inside the period, the busiest hours over every day of it (today
among them, so the grid shows whatever the page says came in the period; Kd's
click-through, the job's file in `rulings/`), and classes that started in it · money collected, the months listed, and each membership's money. **What does not,**
because it is true today or is a monthly rate with its own months: members now, churn and
retention (the newest three full months, RULINGS 2026-07-15), monthly recurring revenue,
payment due and lifetime value; a line under the control says so, naming the money figures
only to staff who are shown money. Four weeks begin inside a month, so under each
month-by-month table a line says its rows are whole months; and the week a period begins
in is said as the days it holds ("Sat 1 Aug to Sun 2 Aug 2026"). An answer for a period
the page has left is not drawn. A gym younger than the
period is counted from its own first day and each tile says which ("since 10 Jun 2026,
when your member list started"); what it has no history for is a sentence, never a zero.
A list of weeks longer than twelve shows the newest twelve and a button for the rest. The
grid of hours is never narrower than 06:00 to 21:00, and where there is none its place
says why, with the days counted. A
value that is not one of the three is refused (400). Cost at twelve months, a gym of 2,000
beside 19 of 200 (the three `tools/measure-reports-*-cost.ts`, `--period=`): HANDOFF has
the table. Not in this job (21d-ii): the same period a year earlier beside the figures.

**Built by 21d-ii (2026-10-14): a year earlier.** Under two figures, New members and,
for staff shown money, Collected (Kd, 2026-10-14, `rulings/2026-10-14-21d-ii.md`), one
small line: "A year earlier: 9 · up 3", "down 3" or "the same", for the same days a year
before (`yearEarlierOf`, `packages/shared/src/reportPeriod.ts`). Four weeks go back 52
weeks, so a Monday is set beside a Monday; three and twelve months go back a calendar year,
the same months up to the same day of the month (29 February is 28 February). Each of the
two tiles says which days in its "how" ("A year earlier counts the same weekdays 52 weeks
before: …" for four weeks). No other figure has a line, nothing in Attendance has one, and
the reads work out no other year-earlier figure.
**New members a year earlier** (`membersYearEarlierFrom`, `packages/shared/src/reports.ts`)
are counted as today's are: the people who started in those days and were on the list on
their last day, as it stood then. Today's figure has the same blind spot, joiners not yet
imported, so a gym that imports each month reads the same in both years. There is no
figure, and the line says why with the day, never a zero: where the list could not count new
members from that span's first day (it began after it, or in its month: "Your member list
started on …"); and where the list was not being kept then: more of the people who started
in those days were added over a month after them (`REPORT_LIST_LAG_DAYS`, 31; the page asks
a gym to import each month) than were on it in time, as when one member is typed in by hand
before the gym imports its real file ("Most of your member list was added on 10 Sep 2026.",
the day most of them were added, the earliest where days tie). People added within the
month are an ordinary import and count on neither side. The counts are
`readMemberCounts`' `was` and `late_days` parts, on the gym's own clock.
**Collected a year earlier** is payments less refunds of those days in the gym's currency,
as `readMoney` counts them (`readCollected`; a refund of a payment taken back is not
money), and no figure where the first payment recorded here came after those days began
("Your first payment was recorded on …"). Every read names the gym in its WHERE. The cost
tools seed two years of visits and payments: HANDOFF has the table.

### 16.6 Cards

**20a** the inbox and the message rule (its table test first) · **20b** the automatic
messages and their switches · **20c** leads · **20d** At risk and the weekly summary ·
**21a** reports: members and attendance · **21b** reports: money (after 18a). ONE
feature each for CLAUDE.md §6 (20, 21).

### 16.7 Where the facts came from (read 2026-09-22)

Twilio support: "A2P 10DLC Sole Proprietor Brands FAQ" (the one-person registration is
for the US and Canada) · the churn and lifetime-value formulas are the plain ones every
subscription business uses; each card names its source before it builds.

### 16.8 Messages to a chosen group (ROADMAP 20f; RULINGS 2026-10-08, 2026-10-10)

*(ADDED 2026-10-10 with 20f-i. Read first: PushPress (tick members, Send message),
GymFlow (the filtered list, Select all, a message into the in-app inbox), Gymdesk (members
switch announcements off). Mindbody's own page was not found.)*

**The worst thing it could do to a real person:** a gym's words in the inbox of somebody
who was not ticked, who is another gym's, who was removed, or who switched these messages
off. The first test written holds every such person in two gyms and reads who was written
to from the table, for both.

**Staff** holding `members.confirm` tick people on Members → Your list (or filter by
status or tag and Select all, §18.5) and press **Send message** in the action bar. The box
names who will get it and, under "N won't get it", each group left out with its reason
(the first 100 names, then a count):

| Reason | Who | The line |
|---|---|---|
| `not_in_app` | no live app account on the record (never joined, removed from the app, account deleted) | Not in the app yet. Messages are read in the app. With a button, **Invite them to the app**, that shuts this box and opens Invite for the same people. |
| `switched_off` | switched this gym's group messages off | Switched your messages off in their app. |
| `shared` | two app accounts on one record: it is nobody's | Two app accounts are on this one person's page, so we can't tell whose inbox it is. Open their page to see both. Each name opens that person's page. |
| `former` | a past member's record | No longer a member. |
| `gone` | a record no longer on this gym's list (or never this gym's): counted, never named | No longer on your list. |

The one rule is `groupMessagePlan` (`apps/api/src/modules/orgs/messages/group.ts`), pure,
with its table test. Past members' tab and a gym that can change nothing have no button.

**The words** (`packages/shared/src/gymGroupMessages.ts`): 1 to 500 characters after
tidying, an emoji counted as one, as a person, the table and the inbox's own shape
(`gymMessageLength`) count it (one kind of line
break, one empty line at most, nothing a screen cannot draw; the joiners an emoji of
several parts and Hindi, Bengali and Persian spelling are written with are kept, and the
member's inbox draws the line breaks);
no web address and no `@` (as a gym's own line, §16.2); the bad-words check of §15.3
refuses it and names the word. A web address is read by its shape first (a scheme,
"www.", words joined by dots with a slash after them); a list of endings is the backstop
for a bare address. The checks read a copy with look-alike marks made plain (a full-width
dot or @, a small @, an ideographic full stop) and the joiners out, so none can split an
address. **A capital straight after a small letter and a full stop is a new sentence with
its space missing** ("at the desk.Online classes"), never an address; the refusal's
sentence ends "If it isn't a link, put a space after the full stop." Not caught, and
written down: a bare address on an ending the list lacks ("ironhouse.fitness"); the
endings `in`, `it`, `me` and `to`, left out on purpose because they are words a sentence
goes on with ("see you there.it starts at 6"), so "ironhouse.in" goes (an ending inside
the name is still read: "ironhouse.co.in" is refused); an address whose
ending alone starts with a capital. The inbox shows words only, never a link to press.

**The send** (`POST …/member-list/selected/message`; the box is `…/message-preview`):
with the gym's row held, who gets it is worked out again and it goes only if that is as
many people as the button named (`sendCount`); otherwise nothing is sent and the answer
carries the box as it now stands (409 `group_message_people_changed`). A Select all that
moved is §18.5's `selection_changed`. The box carries one key, so the same press twice
sends once; the key pressed again with OTHER words is answered 409
`group_message_earlier_sent` ("Your earlier message was already sent to N people. This one
was not sent…"), and the box's next press is a new message with a new key. **Three a day a gym**, counted on the gym's own calendar
(`GYM_GROUP_MESSAGES_A_DAY`); 20 presses an hour a person, the address counted a gym at a
time. A gym on no plan reads the box and sends nothing. The audit note holds a count,
never the words. Each person's copy is a `gym_member_messages` row of kind `group` whose
occasion is the message's id (`gym_group_messages`, migration `0092`), so it follows the
inbox's own rules: 30 days, the menu's dot, nothing shown for a closed gym. **It is never
the day's one automatic message** (§16.2): the worker's read leaves kind `group` out, so
a Welcome or a payment notice still goes on a day a notice went. The gym's own row of a
message stays when a person it was sent to deletes their account (their copy goes with
them); its words are free text and can name a member, on a staff note's footing, and it
is kept a year (below).

**The member's own switch**, under their Inbox: "News and notices from {gym}", on until
they switch it off (`PUT …/inbox/group-messages`; `gym_member_messages_off`, which 20b's
switches for the automatic kinds also use; a payment notice can never be a row there).
Off, what they were already sent stays, staff are told, and nothing is written for them.

**Sent messages** *(ADDED 2026-10-10 with 20f-ii; RULINGS that day.)* **The worst thing it
could do to a real person:** one gym's sent messages, whose words can name a member, or the
names of who got one, read by another gym or by staff who may not send one. The first test
written has two gyms each send a message that names somebody, and every kind of caller
asks for the list and for the names, of both.

On Members → Your list a **Sent messages** button (for staff holding `members.confirm`; a
gym that can change nothing still has it) opens a page of its own,
`/console/:slug/members/sent-messages`: the messages the gym sent, newest first, twenty at
a time with Load more, under a heading for each day of the gym's calendar (Today,
Yesterday, then the date). Each is a card: the sender's initials and name ("Someone no
longer here" once their account is gone), the time on the gym's clock, the words as typed,
and a **Sent to N people** button. At the top, one line says how many more messages can go
today, with **Send a message** opening the list (a gym that can change nothing has
neither). A gym that has sent nothing reads "You haven't sent a message yet", how to send
one, and a button to its list.

**Who it went to** (Kd, RULINGS 2026-10-10): **Sent to N people** opens a box of names,
the first 100 and then a count, and a name opens that person's page. They are the people
who hold a copy of the message at this gym, by the name the gym's list has for them (their
own name where they are on no record now): somebody removed since is still named;
somebody whose account is deleted is counted in one line and not named. Staff who can
read it can already see every one of these people on the Members list.
`GET …/member-list/messages/:messageId/people` (`readSentMessagePeople`): the same
privilege and allowance; the message is looked up with its gym and inside its year, so
another gym's message is not found (404 `group_message_not_found`), and the names are read
from the gym's own people to their copy, never from the copy outward. The box that sends a message ends with **See sent messages**. Staff
without the tick who type the address are told to ask the owner, and nothing is asked of
the server for them.

`GET …/member-list/messages?after=<id>` (`readSentMessages`, `messages/group.ts`): the
privilege, then the Members list's own read allowance; `after` is the id of the last
message of the page before, read with its gym, so another gym's id gives nothing. The
answer carries `leftToday`, counted as the send counts it.

**A sent message is kept a year** (`GYM_SENT_MESSAGES_KEPT_DAYS`, 365; Kd, RULINGS
2026-10-10), and the page says so. The list leaves out a message that old whether or not
the tidy-up has run; the worker's hourly tidy-up (`forgetOldGroupMessages`, on the job
that expires staged uploads) then removes it together with every person's copy of it, in
one statement that names the gym on both. A copy left a person's inbox after its 30 days
and was kept only so that the message could not be written twice; the key that guards
that goes with the message.

**Cost at full size** (`tools/measure-group-message-cost.ts`; one gym of 2,000 on its
list and in the app beside 19 gyms of 200, a message of 255 characters; mains, 2,592 MHz,
20 runs): the big gym's box 138.8 ms, thread busy 26.9 ms, longest stall 25.5 ms · its
send to all 2,000, 371.0 ms, busy 31.5 ms, longest stall 29.1 ms (its own gym's row is
held for that time, and a member of that gym pressing their switch waits for it: the
switch's row names the gym, which is also why a switch-off cannot slip between the send's
read and its write) · a member's inbox after 21 such sends 4.5 ms · a gym of 200: the box
21.0 ms, the send 82.6 ms, busy 6.5 ms · all 20 gyms sending at one moment 784.3 ms, busy
228.3 ms, longest stall 26.1 ms.

**Not built in 20f-i:** the list of what a gym has sent (20f-ii) · people in the app who
are on no record cannot be ticked (Put on the list first) · no phone notification until
the phone app has push.

### 16.9 Somebody whose membership ended counts as left (ROADMAP 21c-i, 21c-ii, 21c-iii)

*(A PLAN, written 2026-10-11 by a planning terminal on Kd's words: "write the plan properly
for both job so that high effort can follow it and not make mistakes". NOTHING HERE IS
BUILT. Each job's terminal reads this whole section before it writes its ten-line plan to
Kd. Where the code it finds is not what this section says, it stops and tells Kd in one
line. It does not work round it, and it does not add anything this section does not name.)*

**Read first, 2026-10-11, as a web search summarised each page (the pages themselves would
not open in the terminal, so none of this is a quote):** Mindbody, "Member statuses": a
client whose membership option has run out reads "Expired" by itself, at once, and
"Terminated" is a contract staff ended · Glofox, "How to Use the Lost Members Report": it
lists every client with a Cancelled or an Expired membership, and its Members report counts
as churned "a member at the beginning of the period and not at the end" · Gymdesk, "Member
growth reporting": churn each month from that month's cancellations · PushPress's churn
page answered 404. None was found to wait a number of days before counting somebody as
left. **Not read, so unverified:** how any of them counts a trial, a class pack or a day pass.

#### 16.9.1 The three decisions both jobs stand on

Kd's word on them is a RULINGS line dated 2026-10-11 or later. **A terminal that finds no
such line asks him for it in its ten-line plan, before any code.**

1. **No waiting time.** RULINGS 2026-10-10 said somebody counts as left 30 days after
   their membership ended, the number the gym's to change. This plan drops the wait and
   its setting: a person counts as left from the day the membership finished. Why: the
   Members list already reads "Ended" the day after a membership's last day, so the two
   pages agree with no second word; and with a wait the newest month would always read
   too low, since most of a month's leavers are still inside their 30 days when it closes.
   **If Kd keeps the 30 days, 21c-ii is planned again; it is not built from §16.9.4.**
2. **Every kind of membership counts**, a trial, a class pack and a one-time membership as
   a repeating one does. The rule is one sentence: whoever the Members list reads as Ended
   or Cancelled is who Reports counts as left. Its cost, said to Kd: somebody whose free
   trial ends without joining counts as a person who left. Churn is softened by a rule
   Reports already has: it counts only people who were there when a month began, so a trial
   or a day pass that starts and ends inside one month never moves the churn figure.
3. **A later date in the gym's file is offered, never applied by itself.** An upload
   changes nobody's membership, as today. The Memberships page's box ("See who can get
   it") offers the next term to the people whose file now gives a later date, and staff
   press. It cannot be automatic: for a membership with a price the box has to ask
   "Have these people paid?", which a file does not say (RULINGS 2026-10-04).

#### 16.9.2 What the code does today (checked 2026-10-11)

- **A gym's own status word means nothing to the app.** "Lapsed", "On hold", "Inactive",
  "Expired": each is kept as written, shown on the row and offered in the Filter
  (`cleanStatus`, `apps/api/src/modules/orgs/memberList/fields.ts`: "The app attaches no
  meaning to any of them"). Neither job changes that. No list of words is added anywhere.
- **Reports counts somebody as left only when they come off the list** (`former_at`):
  `readMemberCounts`, `apps/api/src/modules/orgs/reports/repo.ts`, the `people` part.
- **The Members list already says when a membership is over.** `heldOnList`
  (`packages/shared/src/heldOnList.ts`) is the ONE rule for a row's four columns, and its
  case 3 reads "Ended" or "Cancelled" with the day for somebody with nothing in use.
  `heldOnListOf` (`apps/api/src/modules/orgs/memberships/onList.ts`) runs it for one gym's
  records; the list, its Filter, its counts, the download and the desk all read that.
- **A repeating membership never ends for being unpaid.** It ends only when staff cancel
  it, or stop it at the end of what is paid (`renews` false). Unpaid, it reads "Payment
  due" and the person is a member. So neither job touches a repeating membership.
- **A membership taken from the gym's file is given once, by staff's press, and never
  again** (17a-iii). `peopleWithWord` in `memberships/wordsRepo.ts` sets `held_type` for
  anybody with ANY membership of that type, whatever became of it, and `placePeople` in
  `memberships/words.ts` puts them in the group `has`, which is given nothing. No upload
  writes to `gym_held_memberships` (the only statement in `memberList/repo.ts` that does
  moves memberships when two records are joined). So: a gym links "3 Months" from its
  file, the person's three months end, the gym renews them in its other software and
  uploads the new file with a later end date. The record's `ends_on` moves; the membership
  in the app stays ended; the row reads "Ended"; and the box offers them nothing. That is
  the gap 21c-i closes, and why it is built before 21c-ii counts "Ended" as left.
- **The last-day arithmetic already exists twice, and is held together by a test**: the
  pure rule (`lastDay`, `settle` in `packages/shared/src/heldMemberships.ts`) and its SQL
  twin inside `overForList`'s ORDER BY (`memberships/heldRepo.ts`), bound by
  `apps/api/test/memberships.overForList.test.ts`. 21c-i reuses that SQL; it writes no third.

#### 16.9.3 Job one, 21c-i: a later date on the gym's list gives the next term

**Built 2026-10-11 as planned below, with these differences.** The words are not the
plan's: Kd asked for words a stranger understands, standard and professional (RULINGS
2026-10-11; CLAUDE.md §4). The row reads "2 people's 3 Months has ended, and your member
list now shows a later end date for them. You can renew it.", its button "Renew
memberships" where only renewals wait; a renewal's row in the box reads "Renewal, ends
9 December 2026"; and where everybody the box can give it to is a renewal, the box says
Renew from its heading to its button ("Renew 3 Months for 2 people"; "Tick who to
renew."). The rule is `offeredAgain` in `memberships/words.ts`; the SQL last day is
`LAST_DAY` in `heldRepo.ts`, used by `overForList` and by the two reads here. A break
that stayed green named a missing case, now in the first test: somebody renewed early,
whose membership still runs while the list already shows a later date, is offered
nothing until it ends. Measured for 2,100 people with the one word, before and after:
the thread busy 1.9 and 2.1 ms for the page's read, 23.0 and 24.6 ms for the box, 33.3
and 31.3 ms for the press; the box's whole time 46.8 and 103.8 ms (the database's).

**Changed at Kd's click-through, the same day (RULINGS 2026-10-11; CLAUDE.md §4, "A person
finishes the task from the screen alone").** The task starts at the import, not on
Memberships, and nothing there said a press was still needed. So: **the import's last
screen says what is still to do about memberships**, a sentence and a button each, the
renewals first ("Still to do · 2 members' 3 Months has ended, and your member list now
shows a later end date for them. · Renew their memberships"), and people new on the list
with a name already set up ("Give them 3 Months"); a name that is not set up is never
nagged about there, since a gym may keep its memberships in other software. Somebody who
may not open Memberships reads "The owner can do this on the Memberships page." The
button opens Memberships with that box already open (`?give=<type>&name=<name>`, taken
off the address once it has). **A box about a membership opens in that membership's own
row, and what the press did is said in that row**, not under the whole list. **A box in
which everybody is a renewal** is headed "Renew 3 Months for 2 people?", says why under
its heading, and opens with its people ticked (the list's own later date is what says
they renewed), so one question and one button are left; a box that also holds people who
never had it stays as 17a-iii made it, nobody ticked. No server change.

**And for somebody who skips it** (Kd, the same click-through: "what if some one skips it
and just press done"): **a sign atop the Members list while a renewal waits**, beside the
Review and Duplicates signs and drawn as they are: "2 members can be renewed · Renew
their memberships", and under it "Their 3 Months has ended, and your member list shows a
later end date for them." Its button opens the same box. One sign a membership, gone by
itself once they are renewed. Never for people who have not had the membership, who may
have been left out on purpose; never for staff the server does not give the list's names
to. It costs one more read of those names whenever Members is read.

**After round one of the review (2026-10-11).** The row's number, the sign and the import's
step count only people the box can renew: never a list date more than five years off (a
"lifetime" 2099) nor somebody with 20 memberships running, whom the box refuses. The
sentences as they stand: "2 people's 3 Months memberships have ended, and your member list
shows a later end date for them. You can renew them." on the row (no "You can renew" in a
gym that can only read) · "Still to do · 2 members' 3 Months memberships have ended, and
your member list shows a later end date for them. · Renew their memberships" on the
import's last screen · "2 memberships can be renewed" on Members. No sentence says "now":
a date set once and never moved counts too, where the membership was given by hand. A
name with renewals and people who never had it is one step and one sign, which says both
and whose button is "See who can get it"; that box has one tick for all of them. In a
box of renewals the others read "1 person is not renewed: they still have 3 Months, staff
cancelled it, or your member list shows no later end date for them." Somebody who may not
open Memberships reads "The owner can renew them on the Memberships page." A kept or
hand-made address that names no membership on the page says "That membership is not on
this page now." The renewal measured (`--renew`; 2,100 people, 1,050 to renew): the
names read 51.1 ms, the thread busy 4.4 ms · the box 82.1 ms, busy 28.0 ms · the press
282.7 ms, busy 33.8 ms.


**Size: Risky** (it gives people memberships, which open "Payment due"; other people's
data). Recommended Opus xhigh; if Kd's setting is high, say so in the plan's last line and
build on his word. No migration. No new package. No cost. One branch, one pull request.

**The plan to give Kd (ten lines; the terminal may tighten the words, not the content):**

1. What a gym sees: on Memberships, a type's row says "5 of them have a later date on your
   list than the membership they had here", with See who can get it.
2. The box names those people with their new end date, in the group that gets it, and
   says they had it before. Staff press, and each gets the next term.
3. It never offers a repeating membership again, one staff cancelled here, or one to
   somebody who still has that membership running.
4. An upload still changes nobody's membership by itself: the box asks whether they have
   paid, as it does today.
5. On the server: the box's rule and the row's number learn the one new case. No new
   table, no new package, no cost.
6. The worst thing this job could do to a real person: hand a membership back to somebody
   staff cancelled, or give one person the same membership twice, so they are let in or
   chased for money wrongly. That is the first test.
7. Other tests: every class of case in a table, a real second file through the real
   import, the row's number against the box's, and three deliberate breaks of the rule.
8. Cost measured for the Memberships page, the box and the press at 20 gyms of 200 and
   one of 2,000.
9. Size: Risky. Model: Opus xhigh recommended (it gives memberships to other people).

**The rule, for one person who carries the word and one type.** Today a person who has
ever held the type is `has`. The one new case is row 7.

| # | The person | Today | After 21c-i |
|---|---|---|---|
| 1 | never held the type | as `linkHeldMembership` says | the same |
| 2 | holds one of the type in use (running, frozen or still to start) | `has` | `has` |
| 3 | any membership of the type of theirs was cancelled by staff, whenever | `has` | `has` |
| 4 | the type is repeating | `has` | `has` |
| 5 | every one of theirs is over, none cancelled, and the list gives them no day | `has` | `has` |
| 6 | as 5, and the list's day covers no later a day than the latest last day of theirs | `has` | `has` |
| 7 | as 5, and the list's day covers a LATER day than the latest last day of theirs | `has` | **goes on through the checks a new person meets**: `full` at 20 in use, else whatever `linkHeldMembership` says (`ask`, `settled`, `ended`, `day`), marked `again` |

- **"The day the list covers"** is `ends_on` where the gym's heading called it an end, and
  the day before `ends_on` where it called it a renewal (`ends_on_kind = 'renews'`).
- **"The latest last day of theirs"** is the greatest last day among ALL their memberships
  of that type: start, plus the term (a pack's days), plus the days frozen, less one. A
  pack used up early keeps that stored last day: a person whose pack ran out of classes
  and whose file still gives the old date is row 6 and gets nothing.
- "Later" is strictly later. Equal is row 6. This one comparison is what stops a second
  press giving a second membership, and it is the first thing the breaks attack.
- Row 3 keeps 17a-iii's rule ("a cancelled one is not handed back"): cancelling is the
  gym's own act here, and a file does not undo it. Staff can still give one by hand.
- Row 7 with a file day that has already passed lands in `ended`, as a new person's does.

**On the server, file by file.**

1. `packages/shared/src/membershipWords.ts`. Three additions, all to `.strict()` shapes:
   `again: z.number().int().min(0)` inside `link` and inside `sameName` of
   `membershipWordSchema` (how many people with the word are row 7 by the row's own
   count) · `again: z.boolean()` on `membershipLinkPersonSchema` · `again:
   z.number().int().min(0)` in the preview's `countsSchema` (how many of the people in
   `settled`, `due` and `ask` are marked `again`). **Before pushing, grep `apps/api/test`
   and `apps/web/src` for every exact `toEqual` or fixture of these three shapes and add
   the field** (18a-ii's lesson: GitHub's full run failed on four such checks).
2. `memberships/heldRepo.ts`. Take the last-day expression out of `overForList`'s ORDER BY
   into ONE exported SQL fragment for a row aliased `h` (the `make_interval` sum, plus
   `h.frozen_days`, less one, with the periods a repeating one is paid for and 1 for any
   other kind). `overForList` uses the fragment and changes in no other way;
   `memberships.overForList.test.ts` passes untouched.
3. `memberships/wordsRepo.ts`, `peopleWithWord`. Beside `held_type`, three facts about the
   person's memberships OF THAT TYPE, in the same statement: `type_cancelled` (any has
   `status = 'cancelled'`) · `type_in_use` (any is frozen, or is stored active and not
   over: not a pack with `classes_left = 0`, and either a repeating one that renews or
   its last day on or after `today`) · `type_last_day` (the greatest last day, as text;
   null where they hold none). The last day comes from step 2's fragment and nowhere else.
4. `memberships/words.ts`. `WordPerson` gains `typeCancelled`, `typeInUse`, `typeLastDay`.
   `placePeople` works out `again` exactly as the table says (the type's `kind` is not
   `recurring`; `heldType`; not `typeCancelled`; not `typeInUse`; `endsOn` and
   `typeLastDay` not null; the day the list covers `>` `typeLastDay`, compared as
   'YYYY-MM-DD' text). `heldType && !again` returns `has` as today; otherwise the code runs
   on as it does for a new person. `PlacedPerson` gains `again`. `linkDigest` is not
   changed: it already holds each given person's list day.
5. `memberships/wordsRepo.ts`, `readWords`. It takes the gym's `today`. The `holding` part
   counts, beside `holders`, the people who are row 7 by SQL: the pair's type is not
   repeating · not cancelled · not in use · `ends_on` not null · the day the list covers
   is on or after `today` and later than the greatest last day. Same join order as today
   (type, to its memberships, to their records: the comment there says why), grouped a
   person first, then a word. `again` rides on `link` and on `sameName`.
6. `memberships/wordsService.ts`. Thread `today` (`dayInTz(deps.now(), org.timezone)`)
   into every call of `words(...)`; `shown` sends `again`; the preview's counts send
   `again`. `linkWord`'s INSERT is not changed: a row-7 person is given a row exactly as a
   new person is, with `from_list` true.
7. Nothing else. Not the upload, not the confirm, not `heldOnList`, not the bills, not the
   routes' order or limits (they stay as 17a-iii left them, `members.confirm`).

**On the screen** (`apps/web/src/pages/console/membershipWordsView.js`, and
`components/console/MembershipFromList.jsx` only where the view cannot say it; the words
are the terminal's to judge against CLAUDE.md §4's screen rule, these are the starting ones):

- `typeTies`: a row's line gains, where `again > 0`, "5 have a later date on your list
  than the membership they had here." (1: "1 has"), and `give` is true where `waiting > 0`
  OR `again > 0`. The same for a word that is the type's own name and for `sameName`
  (today those two show nothing at `waiting === 0`). `first`, the button's label and
  everything else stay.
- The box: in the group a person is given in, a line while `counts.again > 0`: "5 of
  these people had {type} before. Your list now gives them a later date, so they get it
  again." Their own row already shows the new date (`personNote`). Nothing else moves.
- Walked in headless Edge before it is called done, at 1366 x 700 and 390 x 844, as a
  gym made that day through the real routes: Overview → Memberships → the row → the box →
  Give → the person's page → Members (CLAUDE.md §4, "No maze between pages").

**Tests, in this order.**

1. **The worst thing, written first**: `apps/api/test/membershipWords.again.routes.test.ts`
   (new), real Postgres, the real routes, the test's own clock at one fixed day. One gym
   with a one-time type and a pack linked to two words, a repeating type linked to a
   third, and a second gym. People, by name: never held it · holds one running · ended,
   and the list now gives a later date · ended, the list's date unchanged · cancelled by
   staff, the list now later · the repeating type, the list now later · ended and later,
   but holds a second of the type running · pack with no class left, last day ahead, the
   list unchanged · pack past its last day, the list later · ended, the list later but
   that day already past · a past member · the same word in the other gym. Assert the
   preview's groups and `again` person by person; press; assert exactly who holds a new
   row and that nobody holds two in use; the same press again answers 409
   `membership_link_done` and writes nothing; a fresh preview and press give nobody
   anything more. The stranger, the missing tick and the signed-out cases are already in
   `membershipWords.routes.test.ts` and stay green.
2. **The table**: `apps/api/test/membershipWords.place.test.ts` (new), pure, over rows 1
   to 7 for each kind (one time, pack, trial, repeating), a heading that says "renews"
   and one that says "ends", the day equal and one day either side, the last day of a
   month, and a person at 20 in use.
3. **The SQL facts against the rule**: in the routes file, memberships of every shape (each
   term unit, a month's end, days frozen, a pack used up, a repeating one stopped at the
   end of what is paid, one still to start): `type_in_use` and `type_last_day` equal what
   `heldMembershipFacts` says of the same rows on the same day.
4. **The row's number equals the box's**: for the gym of test 1, `again` on the word equals
   the preview's `counts.again` plus the row-7 people the box refused as `ended`, `full`
   or `day` on that day (none, in that gym, but for the one whose list day has passed:
   the row leaves that person out too).
5. **The second month, through the real import** (memory: "run the second month"): a file
   with an end date, Import, the type linked and given; the clock moved past that date;
   the same people in a second file with a later date, Import; then the words read, the
   preview and the press. After it the person's row on the Members list reads Active.
6. Web: `membershipWordsView.test.js` for the new lines and `give`, and the box's render
   test. Then `eslint` and the test run of every package touched (shared, api, web).

**Deliberate breaks, by hand, on the ONE rule "who is given it again", each shown RED in
test 1 with the output pasted, each file put back** (commit first: memory "commit before a
break run"): drop the cancelled check · make "later" into "later or equal" · drop the
in-use check. A fourth if one stays green: let a repeating type through.

**Cost at full size**, with `apps/api/tools/measure-membership-words-cost.ts`, before and
after, on mains (check the clock): the Memberships page's read, the box and the press, for
20 gyms of 200 and one of 2,000 where every person has held the type and half are row 7.
The numbers that matter are how long the thread is busy and the longest stall. `readWords`
once took a second on a wrong join; if its busy time grows by more than a few
milliseconds at 2,000, say so to Kd with the fix before review.

**Click-through for Kd.** A gym cannot reach row 7 by clicking alone (a membership has to
end first), so the terminal seeds, on the LOCAL database only, one gym with a one-time
type and three people whose membership from the list ended last week. Kd uploads a file
that gives two of them a later date and reads: the row's new line with "2" · the box with
those two and their dates, the third in the line "1 person already has 3 Months, or had
it before." · Give · both read
Active on Members and on their pages · the row's line gone · the box opened again offers
nobody.

**Review**: Risky, so the round of CLAUDE.md §2.6 by Kd's fresh terminal, run on the real
Postgres and Redis. The two extra passes: this job changes item 17's linking after its
passes ran (17h), so its commits are named in the files for item 18's passes, which read
the same membership tables (the terminal's call, Kd's to overrule).

#### 16.9.4 Job two, 21c-ii: Reports counts a membership that ended as left

**Size: Risky** (a rule that decides something about a person; other people's data).
Recommended Opus xhigh; if Kd's setting is high, say so and build on his word. After
21c-i has merged. No migration. No new package. No cost. No setting. The reply's shape
does not change: `membersReportSchema` keeps every field as it is.

**The plan to give Kd (ten lines):**

1. What a gym sees on Reports: somebody whose last membership here ended or was cancelled,
   with no new one, counts as left from that day. Active now, Left, churn, retention and
   average stay follow, and each figure's info line says so.
2. It happens by itself. Nobody presses anything, and nobody is taken off the list or
   out of the app.
3. The Members list does not change: it already shows these people as Ended or
   Cancelled, and Reports now counts exactly those people.
4. Never counted: anybody with a membership running, frozen or still to start; anybody
   who owes on a repeating membership; and anybody the gym only has its own file's words
   for ("Expired", "Lapsed"), who still leaves only when the gym removes them.
5. A new membership later makes them a member again, and Reports then shows them as
   never having left, as it already does for somebody removed and put back.
6. On the server: Reports asks the Members list's own rule who is over, so the two pages
   cannot disagree. No new table.
7. The worst thing this job could do to a real person: count a paying member as left, so
   the owner believes they have gone. That is the first test.
8. Other tests: a table of every class of case, midnight in two time zones, a gym with no
   memberships in the app reading exactly as before, three deliberate breaks, and the
   cost of Reports measured at 20 gyms of 200 and one of 2,000.
9. Size: Risky. Model: Opus xhigh recommended.

**The rule.** For a record on the list today (a past member is already counted by the day
they were removed, and that day wins):

| The Members list's row for them (`heldOnList`) | Reports |
|---|---|
| Active, Frozen or Not started (anything in use, owing or not) | a member |
| the gym's own words (case 2 or 4: nothing held here, or the list names a membership they never held here) | a member, as today |
| Ended | left on the membership's last day; for a pack used up before its last day, which stores no day, left TODAY (the day moves until the pack's own last day passes, then stays there) |
| Cancelled | left on the day it was cancelled |

The day they left is a day they were not a member at the START of the next month and are
counted among that month's leavers: a membership whose last day is 30 September leaves in
September and is not "at the start" of October. On its last day itself the person is
still a member. A new membership makes them a member again and the earlier ending is no
longer counted in any month ("counts as there the whole time", as for put back).

**On the server, file by file.**

1. `packages/shared/src/heldOnList.ts`. `heldOnList` keeps its inputs and its answer
   exactly. Beside it, export `heldLeftOn(input)` with the SAME input type, answering
   `string | null`: null wherever `heldOnList` answers null or a status in use; else the
   day from the table above, worked out from the very membership `heldOnList` names (the
   one `finishedLast` picks). Both functions call one inner function so the choice of
   that membership is written once. For "Ended": its `endsOn` where that is on or before
   `today`, else `today`. For "Cancelled": its `endsOn` (the cancel day), else `today`.
   `heldOnListSchema` is NOT changed (it is a wire shape; the list's replies stay as they
   are).
2. `memberships/onList.ts`. `HeldShown` (an interface inside the api, not a wire shape)
   gains `leftOn: string | null`; `bothReads` fills it from `heldLeftOn` in its second
   loop with the same `held`, `listedUnheld`, `today` and `owedSince` it gives
   `heldOnList`, and null in its first loop. Grep the api tests for exact `toEqual` on
   what `heldOnListOf` returns and add the field.
3. `reports/repo.ts`, `readMemberCounts`. It takes `Sql | TransactionSql` and a fifth
   argument, `gone: readonly { id: string; on: string }[]`. A new part,
   `gone AS (SELECT * FROM unnest(${ids}::uuid[], ${days}::date[]) AS g(id, left_on))`,
   LEFT JOINed to the entries in `people` on `g.id = e.id`. `people` keeps the removal
   day as `removed_on` and sets `left_on` to `COALESCE(removed_on, g.left_on)`. Every
   count reads `left_on` as today, **except** `list_changed_on`, which reads
   `removed_on`: its sentence on the page is about the list being changed.
4. `reports/service.ts`, `getMembersReport`. One `now`; `today = dayInTz(now,
   org.timezone)` (`../../gamification/streak.js`); then ONE transaction,
   `sql.begin("isolation level repeatable read read only", ...)`, in which it calls
   `heldOnListOf(tx, gymId, today, null)`, keeps the entries whose `leftOn` is not null,
   and passes them to `readMemberCounts(tx, ...)`. The leads read stays as it is.
5. `packages/shared/src/reports.ts`: comments only (`everLeft`, `left`, `leftOfStart` now
   also mean a membership that ended). `membersReportFrom` is not changed.
6. Nothing else. Not the attendance read, not the list's words or its Filter, not seats,
   invites or check-in (16d is the job that decides who a desk lets in).

**On the screen** (`apps/web/src/pages/console/reportsView.js`; words for a gym, a studio
and a trainer come from `words` as they do now; these are the starting words):

| Where | Today | After |
|---|---|---|
| Active now, its info | "Everyone on your member list today. Members you have removed are not counted." | "Everyone on your member list today, apart from members whose last membership here has ended or been cancelled. Members you have removed are not counted." |
| Left this month, its info | "Members removed from your member list in October. Someone you removed and later put back counts as a member the whole time. …" | "Members removed from your member list in October, and members whose last membership here ended or was cancelled in October with no new one (Members shows them as Ended or Cancelled). Someone put back, or given a new membership later, counts as a member the whole time. Records deleted for good are not counted." |
| Average stay, its info | "… from their join date to the day they were removed." | "… to the day they were removed or their membership ended." |
| While nobody has left (`nobodyRemoved`, and the three `nobody_left` lines) | "Nobody has been removed from your member list yet." | "Nobody has left yet: nobody has been removed from your member list, and no membership has ended." (each of the three reworded to match) |
| The note under the figures while nobody has left | "… count members you remove from your list or mark as left in an import. If you keep your list in other software, import it here each month to keep these true." | add, after the first sentence: "A membership you give here counts too, from the day it ends. A status from your own file, such as Expired, is not read." |

No new button, tile, chip or column. Walked in headless Edge at both sizes as a gym made
that day: Overview → Reports (the figures and each info line) → Members (the same people
read Ended or Cancelled) → a person's page → back.

**Tests, in this order.**

1. **The worst thing, written first**: `apps/api/test/reports.left.routes.test.ts` (new),
   real Postgres, the real route, the test's clock at one fixed day, two gyms. People, by
   name: a paid repeating member · a repeating member two months overdue · frozen · a
   membership starting next week · one that ended last month and a new one running now ·
   one whose last day is TODAY · one whose last day was yesterday · cancelled by staff on
   the 3rd · a repeating one stopped at the end of what was paid, last month · a pack with
   no class left and its last day next month · removed from the list on the 5th while
   holding a running membership · on the list from a file with the status "Expired" and
   no membership here · a membership here that ended, and the list naming one they never
   held here · never held anything · the neighbouring gym's leaver. Assert `activeNow`,
   `thisMonth.left` and each month's `left`, `activeAtStart` and `leftOfStart` as exact
   numbers worked out by hand in the test, so every person above is on one side or the
   other by name.
2. **The table**: `packages/shared/test/heldOnList.test.ts`, `heldLeftOn` over every class
   `heldOnList` has (its four cases; each status; two over, to prove the one that
   finished last is the one dated; a pack used up early and one past its day; `listedUnheld`
   set; an open bill, which must change nothing), and for every case asserting the pair:
   `heldLeftOn` is not null exactly when `heldOnList` says ended or cancelled.
3. **The two pages agree**: in the routes file, the people the Members list's own route
   returns with status "Ended" or "Cancelled" from the app's rule are exactly the people
   Reports stopped counting (compare ids from `heldOnListOf` with the hand-worked sets).
4. **The gym's own day**: Auckland and Los Angeles, half an hour either side of midnight:
   a membership whose last day is today there is a member; half an hour later, left.
5. **A gym with no memberships in the app reads exactly as before**:
   `reports.members.routes.test.ts` passes untouched (it seeds none).
6. Web: `reportsView.test.js` and `reports.render.test.jsx` for the new words; then
   `eslint` and the test run of every package touched.

**Deliberate breaks, on the ONE rule "who counts as left", each RED in test 1 with the
output pasted, each file put back**: `heldLeftOn` answers a day for somebody with a
membership in use · the service passes nobody to the count · the count takes the
membership's day before the removal's (the COALESCE the other way round).

**Cost at full size**, with `apps/api/tools/measure-reports-cost.ts` taught to give every
current person a membership, a third of them over (it seeds none today): the members read
before and after, for a gym of 200, the gym of 2,000 with 6,000 past records, and all 21
at one moment; time, how long the thread is busy, and the longest stall. Known before
building, from 18a-ii's run: everything the list works out for the 2,000 took 68.5 ms,
the thread busy 50.0 ms. Reports now pays that once a page open. State the number; if the
busy time at 2,000 passes 100 ms, tell Kd with a fix before review (the fix: break the
rule's loop into turns, as `placeInTurns` does).

**Click-through for Kd**: a gym with five people on the LOCAL servers, seeded so one
membership ended last month. He reads Reports (Active now 4, Left last month 1), opens
Members (that person "Ended"), gives them a membership on their page, reads Reports again
(Active now 5, nobody left), cancels another person's membership and reads Left this
month 1 and Members "Cancelled".

**Review**: Risky, so §2.6's round. Reports' two extra passes (item 21 is one feature)
run once when its last job is built; this job does not run them.

**Built 2026-10-11 (21c-ii), as above, with these differences.** `heldLeftOn` answers
one formula for both statuses: the membership's `endsOn` where that is on or before
`today`, else `today`, so a day is never later than today (a gym that moved its clock back
can hold one cancelled on what is now tomorrow). The words on the page are
`reportsView.js`'s, not the table's: the Left info line says "On your member list, their
status is Ended or Cancelled" (the menu calls that page "Members & staff"), and "A status
from your own file, such as Expired, is not counted" is in that info line as well as in
the note. The first test holds one more person, a free trial that ran out in July, so
that three full months each have somebody to count. Breaking the rule alone leaves the
routes test green, because `bothReads` never asks it about somebody with a membership in
use; the table goes red, and the routes test goes red when that second guard is broken.
The count has its own direct check that a removal's day wins and that another gym's
person moves nothing.

**Changed by round one of the review, 2026-10-11 (three Highs).** (1) Somebody the list
reads as Ended whom the gym's newest file gives a later date is NOT counted as left while
§16.9.3's box would renew them (`renewedByTheList`, the Memberships page's own SQL): the
gym renewed them in its other software. Once the day the file covered has passed with
nothing pressed, that day is the day they left. So "whoever Members reads as Ended is
who Reports counts as left" has this one exception, and Members has its sign for it.
(2) A pack used up before its last day is dated by the last class or personal training
session charged to it (`packLastClassDays`; `usedUpOn` on `HeldForList`), not by today, so
a month that has closed does not change; today stands in only where no class is recorded.
A pack is charged when a class is booked, so that last class may be still to come: until
the day after it the person has not left (`heldLeftOn` answers null, though the list reads
"Ended"), and from then they left on the class's day (the re-check, 2026-10-11).
`heldOnList` and the list's own row are unchanged. (3) The day is never before the day
the record itself was made (`readMemberCounts`): two records joined can leave an old
membership on a newer record. Also: the list's read no longer carries the day
(`HeldShown` is as it was); Reports asks `leftOnOf` inside its snapshot, and
`readMemberCounts` takes the caller's one `today`. Cost, measured on that code: one read
of a gym of 2,000 takes 162 ms and keeps the thread busy 49 to 51 ms; its five staff at
one moment stall it 104 to 150 ms (HANDOFF has the table).

#### 16.9.5 Not in these jobs

- **A repeating membership taken from a file, after the file's renewal day moves.** It
  reads "Payment due" from the period today falls in (RULINGS 2026-10-10), whatever a later
  file says, until staff record the payment here. It is never counted as left, so 21c is
  not wrong about it; whether a later file should settle it is a money question for Kd
  (ROADMAP Stage 1 item 10 holds the line).
- **Nothing tells staff after an import that the box has people to offer.** The row on
  Memberships is where they read it, as it is for new people with a linked name today.
- **Attendance's "visits a member a week"** still counts everybody "on your list since"
  the weeks began, as its own words say; 21d visits every part of Reports.
- A trial counted apart from members · the day a used-up pack's last class was taken ·
  a waiting time (dropped, §16.9.1).

#### 16.9.6 Job three, 21c-iii: tidy up members whose membership is over

*(Built 2026-10-11. Kd, at 21c-ii's click-through, asked for a sign atop Members so a gym
can keep its list clean, "in one go also one by one"; and to its plan: "go, yes to keep on
list". RULINGS 2026-10-11.)*

**Who the sign counts.** The current members Reports counts as left (§16.9.4): the Members
list reads them as Ended or Cancelled from a membership given here. One answer serves
Reports, the sign, its list and its Remove (`overNow`, `memberships/over.ts`). Never
counted: anybody with a membership in use, owing, frozen or still to start; anybody whose
renewal is waiting on the Memberships page (they are in that sign); a class pack whose last
booked class is still to come; anybody the gym has only its own file's word for. Also left
out, though Reports counts them as left: anybody staff chose to keep on the list (below),
and anybody whose membership is over with a bill still open (their row reads "Ended ·
Payment due"; staff record the payment or cancel the bill on their page, and they are on
the sign from then). Kd, 2026-10-12, shown both readings of the plan's word "owing":
"i agree there should be indication of it though other wise staff will get confused". So
they are held back, and the sign says so (below).

**The screen** (Members & staff, Your list):

| Where | Words |
|---|---|
| The sign | "3 memberships have ended or been cancelled" · **Review them** ("Review it" for one; "See who" in a gym that can only read) · "These members are still on your member list. Reports already counts them as having left." |
| The sign, once its list is shown | "For each member, renew their membership, remove them from your list, or keep them on it. To do the same for several at once, tick them first." |
| The sign, while anybody is held back because they owe | one more line: "1 more member has a membership that is over and still owes a payment, so is not counted above. Record the payment or cancel the bill on their page first." · **Show this member** ("Show these members"), which shows exactly them in the list, with the pill "Membership over, payment due" and no buttons under their rows: a row opens the person's page, where the bill is. While that list is shown the line reads "The list below shows the 1 member whose membership is over and who still owes a payment. …". Nobody kept on the list with that membership is counted in it: paying would not bring them onto the sign |
| The sign, when they are the only ones | "2 members with a membership that is over still owe a payment" · "Record the payment or cancel the bill on their page first. After that you can renew them, remove them from your list, or keep them on it, here." · **Show these members** |
| The list | the same Members list, showing only those people, with the pill "Membership ended or cancelled" |
| Under each row | **Renew** · **Remove** · **Keep on list**: three small buttons in one line under the name (`c-btn-xs`), never wider than the Name column |
| The bar, with people ticked | its usual buttons, and **Keep on list** |
| When nobody is left | "Nobody is left to review. Members who still owe a payment, and members you kept on your list, are not shown here." · **Show all members** |

- **Renew** opens that person's page with the Add membership form open and the
  membership they had already picked, where the gym still sells it.
- **Remove** is the Remove that exists: the box names who moves to Past members and who
  loses the app, and nobody moves before its red button. Asked from this list
  (`onlyOver`), the server moves only people whose membership is over when the box is made
  and again, under the gym's lock, when it is pressed; anybody else selected is named as
  staying ("Stay on your list: they have a membership now, or one waiting to be renewed.",
  or "Stay on your list: a payment is still due from them. Record it or cancel the bill on
  their page first.").
- **Keep on list** changes nothing about the person. The sign stops counting them, kept
  with the membership that is over now (`kept_listed_held_id`), so a later membership of
  theirs that ends is counted again. Reports still counts them as left. They are still
  found with Filter, under Status. The line above the list says who was kept, who had been
  kept already (a colleague got there first) and who is no longer on this list, each as its
  own sentence; the gym's record of who did what holds a row a person kept.
- Nothing is ever done by itself, and nobody is deleted.

**Reports keeps the day.** Somebody whose membership was already over when they are moved
to Past members left on that earlier day, not the day Remove was pressed: the step that
moves them stores it (`membership_ended_on`, migration 0097), by every way a person is
moved (Remove on the people selected, from the sign's list or the whole list; Remove on a
person's page; Remove on "In the app", for one person or the people ticked; an import's
leavers), and every way back clears it (Put back, a file that adds them again, added
again by hand). A month that has closed reads the same before and after a tidy-up.
Somebody removed while their membership was in use left on the day they were removed, as
before.

**Routes.** `GET /member-list` answers `over.count` and `over.owing` · `GET /member-list/entries` and a
"Select all" take `membership=over` or `membership=over_owing` · `POST /member-list/selected/remove-preview` and
`/remove` take `onlyOver: true` · `POST /member-list/selected/keep-listed`. Remove and
Keep on list asked from this list, and the Remove box asked from it, have their own
allowance: 600 an hour for one member of staff (a box and a press a person, so 300 people
removed one by one), the address counted a gym at a time. The list itself is read again
after each press, on the list's own read allowance of 600 an hour for one member of staff:
seen in the browser, one press is followed by five reads, three of them on that allowance,
so about 200 people an hour can be dealt with one by one. Past that, staff tick people
and act on them together, as the sign says.

### 16.10 Ready-made messages (ROADMAP Stage 2 item 28; `rulings/2026-12-08-28-ready-made-messages.md`)

*(ADDED 2026-12-08 as a plan: 28a, then 28b and 28c together as one job (joined 2026-12-11,
`rulings/2026-12-11-web-jobs-joined.md`), build it, each in a fresh terminal. 28a is built (2026-12-12): the automatic
messages, the four come-back lines and the follow-up emails read as below; come-back lines 5 and 6 wait for 28d, since a
phone on an older build shows nothing for a preset it does not know (`inboxPinnedNote` draws no note for it).)*

Kd asked how AI could save a business time. Most of what was offered was already built (At risk, the
automatic messages, the lead follow-up emails, the weekly summary, the import), and what was left was the one
empty box, **Send message** (16.8). His ruling: ready-made messages to pick from, with no AI, no outside
company and no cost for each use. Read at the plan: gym software's advice on how often to write to members
(one or two marketing messages a week at most, reminders and payment notices counted apart), and messaging
tools' usual ceiling of three a week to one person. None of Mindbody, Glofox or PushPress was found to hold a
gym to a number: unverified either way.

**The worst thing it could do to a real person (28b):** a business's words with "[day]" still in them in 200
inboxes; and an offer in the inbox of somebody who already had three that week. Both are 28b's first tests.

**28a, the words.** The automatic messages (16.2), the come-back lines (16.4) and the three follow-up emails
(16.3) read as the tables below word them; nothing else about them changes (who gets one, when, the gym's own
line, the switches). The come-back lines become six: the two new ones are new presets
(`GYM_NUDGE_PRESETS`, `GYM_COME_BACK_LINES`), and 28a's plan first reads what a phone on an OLDER build of
the app shows for a preset it does not know; if that is nothing, the two new lines wait for a way that an
older build can read, and the four are reworded only. The web folder cannot run the phone's tests: grep
`apps/mobile` for every sentence that changes.

**28b, ready-made messages in Send message.**
- **The list.** The Send message box (16.8) has **Ready-made messages**: the groups below, each message by
  its title. A press puts its words in the box, to be changed before sending; where the box already holds
  words staff typed, it asks before replacing them. The words live in `packages/shared`, one list, with each
  message's title, group, kind and countries.
- **A blank is never sent.** What staff must type is in square brackets ("[day]"). A message with a
  bracketed blank left in it is not sent: the box says which is left, and the server refuses it too, by the
  same pure rule.
- **Two kinds.** A **notice** is what a member needs to know (closed, a class cancelled or moved, a
  different trainer, maintenance, lost property, fees due). Everything else is an **offer or greeting**
  (`news`). A ready-made message carries its kind, and keeps it when its words are changed. A message typed
  from an empty box asks one question, in the box: whether members need to know this today.
- **Three offers or greetings a week to one member from one business** (Kd, 2026-12-08: *"3"*). Monday to
  Sunday on the business's own calendar, counted from what was sent to that person. A notice is never
  counted and always goes (Kd: *"wil essential messages be locked if that three limit is reached"*; no). The
  automatic messages and At risk's come-back messages are outside it, with their own rules (16.2, 16.4).
  Under "N won't get it" the box gains a reason, with the names as 16.8's other reasons have them: "Already
  had 3 offers or greetings from you this week. They can get the next one from Monday." The count is asked
  again with the gym's row held, at the send, as 16.8's `sendCount` is.
- **The business's day.** Offers and greetings keep 16.8's three a day for a business
  (`GYM_GROUP_MESSAGES_A_DAY`). Notices have a day's limit of their own, five (*the terminal's own, Kd's to
  overrule*), so that three offers by noon never stop "Closed today".
- **A business's own country's festivals** (Kd: *"in western world no one is going to say it for diwali eid
  etc"*). Read from the country saved for the business (`gyms.country`): India, the United States and Canada
  each have their own; every business has Happy New Year and Festival wishes, where staff type the
  festival's name; a business in another country, or with none saved, has those two only.
- **Save your card** is listed only at a business that takes cards through the app.
- **Left out on purpose:** a price-change message. Raising a price is 18w's, with the notice the place's
  law asks for; a ready-made line would read as that notice and is not one.
- Messages sent before 28b count as offers or greetings. Sent messages (16.8) says each message's kind.
- It reads a list of people: its cost at the biggest size the app allows is measured and said, as 16.8's was.
- The phone app changes nothing: the inbox shows the words.

**28c, a business's own ready-made messages.** In the Send message box, **Save as ready-made** keeps the
words in the box under a title the business gives it, with its kind; the business's own are the list's first
group, and each can be changed or removed (Remove asks first). A row of the business's own, fetched and
changed with the business in the `WHERE`; a stranger's request is refused, and its test is written first.

**The words.** In curly brackets, what the app fills in; in square brackets, what staff type. A message that
opens "Hi {name}," opens with the next word, capital first, for somebody with no name saved, as today.

| The automatic message (16.2) | Its words |
|---|---|
| Welcome | Welcome to {gym}, {name}. We're glad to have you with us. You'll find our messages here in your inbox. |
| Birthday | Happy birthday, {name}! Wishing you a great day from all of us at {gym}. |
| We miss you | Hi {name}, we haven't seen you at {gym} in a while and wanted to check in. We'd be glad to see you back whenever you're ready. |
| Trial check-in | Hi {name}, how is your trial at {gym} going so far? If you have any questions or would like help getting started, just let us know. |
| Class reminder, at the place | Hi {name}, a reminder that you're booked for {class} {when} at {gym}. See you there. |
| Class reminder, an online class | Hi {name}, a reminder that you're booked for {class} {when} with {gym}. This class is online. |
| Class reminder, a personal training session | Hi {name}, a reminder that you have a personal training session with {trainer} {when} at {gym}. See you there. |
| Ask for a review | Hi {name}, thank you for being a member of {gym}. If you have a minute, a short review would mean a lot to us. |
| Payment overdue, their own | Hi {name}, this is a reminder that your payment to {gym} is overdue. Please get in touch with us so we can help you settle it. |
| Payment overdue, for people they pay for | Hi {name}, this is a reminder that the payment to {gym} for {names} is overdue. Please get in touch with us so we can help you settle it. |
| Trial ending | Hi {name}, your trial at {gym} ends on {day}. We hope you've enjoyed it. If you'd like to continue, we'll be glad to help you choose a membership. |
| Membership ending, a class pack | Hi {name}, your class pack at {gym} is valid until {day}. If you'd like another pack, just let us know. |
| Membership ending, somebody who asked to stop | Hi {name}, a reminder that your membership at {gym} ends on {day}. Thank you for being a member. |
| Membership ending, everybody else | Hi {name}, your membership at {gym} ends on {day}. We'd be glad to have you stay. Let us know if you'd like to renew and we'll take care of the rest. |
| Milestone | Congratulations, {name}! You've now made {visits} visits to {gym}. Well done. |

A personal training reminder with no trainer's name leaves out "with {trainer}". Payment overdue for more than
one payment reads "the payments to {gym} for {names} are overdue"; where three long names would pass the 500 characters
a message may have, it names two, or one, and "N more" (28a: 520 at the app's longest, measured). Somebody who asked to stop is told the day
and never asked to stay. Milestone with no name opens "Congratulations!".

| The come-back line (16.4), 60 characters at most | |
|---|---|
| 1 | We miss you. Hope to see you soon. |
| 2 | The door is always open whenever you're ready. |
| 3 | It's never too late to start again. We're here to help. |
| 4 | Just checking in. How are you doing? |
| 5 | No pressure. Come back whenever it suits you. |
| 6 | We look forward to seeing you again. |

| The follow-up email (16.3) | Subject | Its two lines |
|---|---|---|
| 1 | Thank you for your interest in {gym} | Thank you for getting in touch. We'd be glad to show you around {gym} and answer any questions. / You're welcome to visit during our opening hours, or reply to this email to arrange a time. |
| 2 | Would you like to visit {gym}? | We're following up on your interest in joining. Would you like to come in for a tour or try a session? / Reply to this email with a day that suits you and we'll arrange it. |
| 3 | Still interested in {gym}? | This is our last follow-up email, so we won't write again unless we hear from you. / If you'd like to join or have any questions, reply to this email at any time. We'd be glad to welcome you. |

| Group | Title in the list | Kind | The ready-made message (28b) |
|---|---|---|---|
| Closed days | Closed for a holiday | notice | We're closed on [day] for [holiday]. We open again on [next day] at [time]. |
| Closed days | Closing early | notice | We're closing early on [day], at [time]. Please plan your visit before then. Thank you for understanding. |
| Closed days | Opening late | notice | We're opening late on [day], at [time]. We're sorry for any inconvenience and look forward to seeing you then. |
| Closed days | Closed today | notice | We're closed today because of [reason]. We expect to open again [when]. We're sorry for the short notice. |
| Timetable | Class cancelled | notice | [Class] on [day] at [time] is cancelled. We're sorry for the change. You can book another class in the app. |
| Timetable | Class time changed | notice | [Class] on [day] has moved to [new time]. If you're booked and the new time doesn't suit you, you can cancel your booking in the app. |
| Timetable | New class | offer or greeting | New class: [class] starts on [day] at [time]. Places are limited, so please book yours in the app. |
| Timetable | Different trainer | notice | [Class] on [day] at [time] will be taken by [trainer]. The class goes ahead as planned. |
| Timetable | Book before you come | offer or greeting | Classes are filling up quickly. Please book your place in the app before you come, so we can keep it for you. |
| Offers | Membership offer | offer or greeting | This month's offer: [offer], until [day]. Ask us for details when you're next in. |
| Offers | Bring a friend | offer or greeting | Bring a friend on [day] for a free session. Just give us their name at the front desk when you arrive. |
| Offers | Renew early | offer or greeting | Renew your membership before [day] and get [offer]. Ask us when you're next in. |
| Offers | Personal training | offer or greeting | Personal training is available with our trainers. To book a session or ask about packs, speak to us when you're next in. |
| Offers | Offer ending soon | offer or greeting | A reminder that [offer] ends on [day]. If you'd like to take it up, please ask us before then. |
| Festivals (every business) | Happy New Year | offer or greeting | Happy New Year from all of us. Our hours over the holiday: [hours]. We look forward to seeing you in the new year. |
| Festivals (every business) | Festival wishes | offer or greeting | Happy [festival] from all of us. Wishing you and your family a wonderful celebration. |
| Festivals (`IN`) | Happy Diwali | offer or greeting | Happy Diwali from all of us. Wishing you and your family a bright and joyful festival. |
| Festivals (`IN`) | Happy Holi | offer or greeting | Happy Holi from all of us. Wishing you and your family a colourful and joyful day. |
| Festivals (`IN`) | Eid Mubarak | offer or greeting | Eid Mubarak from all of us. Wishing you and your family a happy and peaceful Eid. |
| Festivals (`IN`) | Merry Christmas | offer or greeting | Merry Christmas from all of us. Wishing you and your family a happy holiday. |
| Festivals (`US`) | Happy Thanksgiving | offer or greeting | Happy Thanksgiving from all of us. Our hours over the holiday: [hours]. Enjoy the day with family and friends. |
| Festivals (`US`) | Happy holidays | offer or greeting | Happy holidays from all of us. Wishing you and your family a wonderful season. |
| Festivals (`US`) | Fourth of July | offer or greeting | Happy Fourth of July from all of us. Our hours for the holiday: [hours]. |
| Festivals (`CA`) | Happy Thanksgiving | offer or greeting | Happy Thanksgiving from all of us. Our hours over the holiday: [hours]. Enjoy the day with family and friends. |
| Festivals (`CA`) | Happy holidays | offer or greeting | Happy holidays from all of us. Wishing you and your family a wonderful season. |
| Festivals (`CA`) | Canada Day | offer or greeting | Happy Canada Day from all of us. Our hours for the holiday: [hours]. |
| Events and challenges | Event coming up | offer or greeting | Join us for [event] on [day] at [time]. Everyone is welcome. You'll find the details under Events in the app. |
| Events and challenges | Challenge starting | offer or greeting | Our [challenge] challenge starts on [day]. Join it in the app and see how you do alongside other members. |
| Events and challenges | Challenge results | offer or greeting | The [challenge] challenge has finished. Well done to everyone who took part. The results are in the app. |
| Events and challenges | Workshop | offer or greeting | [Trainer] is running a [topic] workshop on [day] at [time]. Places are limited, so ask us to save you one. |
| Around the place | Maintenance | notice | [Area] will be closed for maintenance from [first day] to [last day]. Everything else is open as usual. Thank you for your patience. |
| Around the place | New equipment | offer or greeting | New equipment has arrived: [equipment]. Come and try it, and ask any of our team if you'd like to be shown how to use it. |
| Around the place | House rule reminder | offer or greeting | A friendly reminder: [rule]. Thank you for helping us keep this a good place for everyone. |
| Around the place | Lost property | notice | We found [item] left behind on [day]. If it's yours, please ask at the front desk. |
| Payments and the app | Fees due | notice | A reminder that fees for [month] are due by [day]. Please pay before then to keep your membership active. Thank you. |
| Payments and the app | Save your card | offer or greeting | You can save a card in the app so your membership renews by itself. Open My membership in the app to add it. |
| Payments and the app | Check in with the app | offer or greeting | Please check in with the app when you arrive. Open your pass in the app and show it at the front desk. |

Before 28b builds, each message that names something in the member's app (Events, booking a class, My
membership, the pass) is read against the phone's own words, and the phone's word is used where they differ.

### 16.11 A page people join from, and its card (ROADMAP Stage 2 item 29, Q1 to Q12; `rulings/2026-12-08-q-join-page-and-card.md`, `rulings/2026-12-09-q3.md`)

*(ADDED 2026-12-08 as a plan. Nothing here is built yet. Each of Q1 to Q8 is built in a fresh terminal, and its
own plan settles what this section leaves open.)*

*(Since 2026-12-11, `rulings/2026-12-11-web-jobs-joined.md`: fewer jobs, the same things built. Q5 is built in Q4's
job, M11 in Q7's as its first step, Q12 in Q11's, and the ten styles (Q13) in four jobs. Each part below is still
built whole, with its own worst thing as a first test.)*

**Kd's idea.** Each business gets an attractive card with a QR code, to print and put up and to post on social
media. Scanning it opens a page of ours that describes the business (what it offers, its memberships, its
facilities) with an easy way to join. The page is designed by us, in several looks the business chooses from;
the business only fills in its details.

**What exists and is kept.** The business's public page, `/gyms/{slug}`, with its hours, About us, facilities,
photos, the Get in touch form, its robot check and its limits (16.3, 20c-iv); a lead becoming a member through
Add member (20e-ii-b-i); an invitation to an address as the only way into the app (§10); memberships and packs
with **Sold in the app**, Square's own payment page, refunds and chargebacks (§14.8, 18k, 18d-iv). This section
adds to that page; it builds no second page.

**The rule that keeps it safe.** A QR and a link open a public page and nothing more. Nobody becomes a member
by scanning, by sending a form, or by typing an address: only when staff add them, or when Square says their
payment is complete. That is why this does not bring back join codes (RULINGS 2026-09-21: a code worked for
whoever held it). The page's answers never say who a business has: a sent form always reads the same.

**Paying.** Both ways, the business's choice for each membership (Kd, 2026-12-08). **Pay at the front desk**
works for every business in every country, cash and UPI included, and is built first. **Pay online** is
Square's own payment page, so cards, Apple Pay and Google Pay as today, with Cash App Pay added for the United
States (Kd: *"only supporting card is insuffucuent"*); the button reads "Pay online", never "Pay by card". India
pays online by UPI through Razorpay once 18f is built (Kd: *"moust people will use upi"*); until then an Indian
business uses Pay at the front desk.

**Q1, memberships on the page, Join, and a free trial.**
- *The business.* In **Your website**, a list of its memberships and packs, each with a tick **Show on your page**;
  a trial it ticks is offered as a free trial. What the page says about a membership (its price and period, a
  joining fee, a minimum term, whether it renews) is worked out in ONE place, the one the phone's list of
  memberships sold in the app reads (18k-i), so the page, the phone and the console give one answer.
- *The visitor.* The page shows the memberships with **Join** on each, and **Try a free class** where the
  business offers a trial. Join opens a box under the membership pressed: name, email, phone (optional), the
  robot check and the form's own tick. Sent, it reads: "Done. Visit {business} to pay and start." Nothing is
  emailed to the address typed.
- *The server.* The form's own route and limits (16.3). The message kept on the lead carries what was asked
  for (join or free trial, and which membership). A person staff already have is never renamed, moved or
  re-contacted by a form (16.3's rule).
- *Staff.* Leads tags the person **Wants to join** or **Wants a free trial**, with the membership; Overview
  says how many are waiting, with a button to them. On the lead, **Add as member** opens Add member with the
  name, the email and that membership already filled; the invitation goes as it does today.
- *The worst thing:* a person made a member, or shown as one, by a form a stranger sent. Its first test sends
  forms for a stranger, a lead, a member and another business's member, and reads that nobody's record changed
  and every answer was the same.
- Risky. Its plan reads the privacy policy against what the form now keeps, and settles what the page says
  about the age the app is for (16 and over, 18 in India and where a country's law says so:
  `rulings/2026-12-05-14e-plan.md`).

**Q2, the business's logo.** One picture, uploaded in Your website through the photos' own checks (the first
bytes, the size cap, the file rebuilt from what draws the picture, a key the server makes; 20c-iv-b), kept as
`gyms.logo_key`, which exists and nothing writes yet. The page and the card show it; a business with none has
its name in the logo's place. Risky (an upload). Since 44a (Stage 5) it also shows in the
phone app, in the business's circle on the Gym tab, its invitation and its waiver: `GET /v1/orgs/{gym}/logo/{id}`
(the small copy where there is one) answers a member, somebody removed in the last 14 days and somebody whose
proved address it has invited; anybody else gets the same 404. Emails are a later job's.

**Q3, four looks and a colour.** The business picks one of four looks for its page and one colour from a fixed
list, and sees its own page in that look before Save. Every colour in the list reads at 7 to 1 or more in
every look, so no choice can make a page hard to read. The looks are drawn first, as pictures, with a real
business's details at a phone's size and a laptop's, and Kd sees them before they are built (he asked for
"very attractive"). `gym_pages` keeps the look and the colour, each text with a CHECK. More looks are added
later as data, never as a new page. Ordinary (it saves on the server).
- *As built (2026-12-09):* the looks Clean, Bold, Big photo and Calm; the colours orange, red, pink, purple, blue,
  teal, green, yellow and black; Clean and Orange until the business picks. Only the owner changes them, in Your
  website, where they wait for Save or Publish. The page has a menu bar (the logo or the name, a link to each part the page has,
  Join) and a footer with Back to top. A price comes to the page as its amount and its period, so the amount can be
  drawn big.
- **Your website, built full screen by questions** (Kd, 2026-12-09 and 2026-12-10, at Q3's click-throughs; it
  replaces the Edit bars built first). **Your website** has its own line in the menu, under People, for whoever keeps
  leads; Leads' **Your website** opens it, and the console names it so everywhere (Memberships' **On your website**,
  Leads' **From your website**). Memberships says **On your website** only while the website is live and shows its
  Memberships part; otherwise a ticked line reads **Ticked for your website**, and a line over the list says why (not
  published, or Memberships hidden) with **Open Your website** for the owner and who can for everyone else. It fills the window, the console's menu covered, with **Console** to go back. A
  website never saved starts with **Let's build your website** (**Start**, **Skip the questions**), then seven
  questions one at a time, the website building beside them, each with Back, Skip (puts that question back as it
  was) and Next: the headline, the logo, the big photo at the top, About us, the memberships (all ticked), the
  facilities, the look and colour; then **Here is your website**. The headline and About us start from the
  business's kind's own words (Kd's list, 2026-12-10), its town filled in, offered as ideas to change. A suggestion,
  and the memberships ticked, are filled in only when their own question opens and kept only with Next: a question
  skipped, or **Skip the questions**, publishes no words or memberships the business did not choose. **Publish**
  switches the website on after its photos and logo are sent. From then on
  Your website opens on the whole website, at a computer's width or a phone's; a part pressed opens its own box in
  the side panel (on a phone, scrolled into sight, and Done goes back down to the part), with Move up, Move down and
  Hide this part; a hidden part is listed under Hidden parts with Show. Nothing is online until **Publish**; **Save
  for later** keeps it unpublished; once live, **Save changes**, **Cancel changes** and **Take offline** (asked
  first). That bar is always in sight, under the panel or along the foot of a phone. Staff who keep leads but are not
  the owner see the website and its link, nothing to change. The parts are About us, Memberships, Facilities and
  Opening hours; the top (logo, name, headline, big photo) and Get in touch are always there. `gym_pages.parts`
  keeps which are shown and in what order; `gym_pages.headline` the headline (80 characters, one line).
- **Photos in their own part** (Kd, 2026-12-09: *"photos for a relevent section ... 2 3 photo for each section"*, each
  skippable). Each photo has its place (`gym_page_photos.place`: the big one at the top, About us, Memberships or
  Facilities, with a CHECK): one at the top, three in each part, counted under the business's lock and refused past
  that in the part's own words. Where they stand: "Where things sit", below; a part with photos and no
  words still shows. Photos saved before had no place: the oldest became the big one, the next three Facilities',
  then About us's, then Memberships'. A hidden part's photos are never sent nor served; the big one always is. The
  old Photos part is gone.
- *Photos on the public page* are shown at their own shape, whole, their frame the photo itself (Kd, 2026-12-10: *"it
  should adjust to pic ... not leave boxes like that"*, replacing 2026-12-09's trim to fit): a tall photo stands tall and a
  wide one lies wide, no higher than its place allows, with nothing around it or over it; a part's photos sit side by side
  at one height; a tap opens one full size. The logo is never trimmed, and Your website's own boxes show each photo
  the same way.
  A part's box keeps **All of your website** pinned at the top of the panel while it scrolls. The website's menu bar names as
  many parts as fit beside the logo and Join, from 760 px wide; narrower, the logo and Join.
- **Where things sit, in every look** (Kd, 2026-12-24, at Q13-b's click-throughs; `websiteLayout.js` works it out, `websiteLayout.css`
  draws it; a look has colours, letters and corners of its own, never a place). As the websites of gyms and studios are laid out: one
  part after another, all between the same two lines, with the same space over and under each.
  - *One part runs into the next* (Kd: *"sections boxes are to much hard cuted with visible strct outline making things look diveded by
    lines"*). The backgrounds take turns, each melting into the page at its two ends; Why choose us is a rounded panel in the business's
    own colour. No line stands between two parts or round a box, and no shadow, tape or tilted corner is cut off in a straight line.
    What keeps a line: a button, a tag, a box to type in, the foot's last row, and Comic's ink.
  - *Photos and words:* a part's photos stand beside its words, on the right, the next part's on the left, and so on down the page.
    Photos together 2.2 times as wide as tall or more lie in one row across the page. Photos of one row are of one height, each whole.
  - *Memberships:* cards of one size, their buttons level, up to four on a row (three in Your website and on a tablet), a short last row in
    the middle; the part's photos under them, beside "Not sure which one?". A price is always whole in its box: the longest of them sets
    the letters of all, and long ones ("₹1,20,000.00") stand fewer on a row on a small computer. *Facilities:* equal boxes, their photos under them.
  - *Trainers:* one is laid out as a part is, the photo beside the words; more are cards on one row, all their photos of one height,
    which slides to the page's own edges when it is too long.
  - *The week's hours:* seven boxes across the page, a list on a phone, above Get in touch; in a design that moves, beside the form.
    *The foot:* its links in columns.
  - *In a design that moves*, whose first screen is KWAZO's picture, the business's main photo stands beside About us, and About us's own
    beside Why choose us where that follows it, else under About us or in one row with the main one. With no About us it stands beside whatever part comes first, but never beside
    Memberships, Classes, Trainers or Opening hours, which take the whole width: then it has a row of its own.
  - *On a phone* one thing under another; photos, trainers and a moving design's memberships too wide for it slide sideways, of one height.
    In Your website each photo is in the frame of the part it is changed in, wherever it stands.
  - *Printed*, no piece is still on its way in: every part lies straight, none over another, and the last picture and a box are never
    split over two sheets.

**Q4, the card** (built 2026-12-19, `rulings/2026-12-18-q4.md`; Kd approved each design as pictures first).
- **Your card**, the first box in Your website's side panel, with a small picture of the business's own card and
  **Get your card** while the website is published; while it is off, a line to publish it first. Its box opens the
  card's choices in the panel and the card drawn large beside them (under the design and size on a phone).
- **Three designs**, which the business picks from, in its own colour whatever its website's look: **Big photo** (the
  photo clear across the top, the offer on a band of the colour under it), **Clean** (the photo behind, words on it)
  and **Calm** (the photo in an arch). Each in **two sizes**: **to print**, a page (A4; Letter in the United States and
  Canada), and **to post**, a square of 1080 for Instagram, Facebook and WhatsApp. Downloaded as a picture, or printed,
  made in the browser from the website as visitors see it.
- **What it says comes from the website, and is picked, never typed.** It starts filled in: the big line is the offer
  with its last day, else "Book a free trial", else "Join today"; the top photo; the first three Why choose us; the
  address and phone, where the website shows them; and a tab on the QR that says what scanning does. The business picks
  another big line (or none, or its headline) or photo (or none), ticks up to three Why choose us, the address and the
  phone. A point the design has no room for is named under the ticks. Each **Change** button opens that part of Your
  website, and **Back to your card** returns with the picks kept. No prices: a printed price is wrong the day it changes.
- **One QR on this card**, to the page (*the terminal's own, Kd's to overrule*). The older invite card, for
  people who are already members, with a QR for each app store (RULINGS 2026-09-13; ROADMAP After launch),
  stays a card of its own; its line "never shared on social media" was about the join code it carried, and this
  card carries none.
- **A printed QR is for good.** It holds the page's address on KWAZO's final website address, so Q4 waits for
  that address (Stage 4 item 1, as Stage 5's 13b does). A business's `slug` is never changed after it is made:
  nothing changes it today, and Q4 adds the test that keeps it so. A page switched off, or a business gone,
  opens a plain page that says the page is not available, never an error.
- **The QR is proved by reading it back**, as a phone does (`jsqr`), on every card the browser draws, before Download
  or Print is offered: a coloured QR that does not read back is drawn plain black, and one that still does not is
  refused. It is drawn with `qrcode-generator` 2.0.4 (MIT, no dependencies of its own, the phone app's version), which
  Kd took for the web at Q4's plan. The database refuses any change to a business's `slug`.
- *The worst thing:* a printed card that opens another business's page, or nothing. Ordinary.

**Q5, where people came from** (built in Q4's job). The printed card's QR, the posted card's and the copied link carry
a short word (`?from=print`, `post`, `link`); a visit with none, or with any other word, counts as Other. The
website sends one visit a tab after it has appeared, and takes the word off the address bar. Your website's **Open**
carries `yours`: the business looking at its own website is never counted, as website builders leave out their owners. **Visits in the last 30
days**, the second box in Your website's side panel, shows the visits and how many asked to join (Join or Book a trial
sent, or a payment page opened to join) in two big numbers, then each place with a bar, in the business's own days; read again when staff come back to the window or back to the page.
Counted as a number a day for each business and source: no address, no device and nothing about a person is kept with
it; one address counts at most 30 visits an hour to one website. Ordinary.

**Q6, the link looks right when shared, and Google can read it.** The website is drawn in the browser, so a
link pasted into WhatsApp, Instagram or Messages shows no name or picture, and a search engine reads an empty
page. For `/gyms/{slug}` the server answers the page's own title, a description, a picture (the main photo or
the logo) and the business's details in the form search engines read, for a page that is switched on, and the
plain not-available page otherwise. Everything a business typed is escaped before it is written into the
page. It changes how the website is served (`infra/Caddyfile`), so it is agreed with the folder that releases
the server (Stage 5 item 21) before it is built. Risky.

**Q14-a, one trip to open a website.** The page the server sends carries its own data: the very answer
`/v1/public/gyms/{slug}` gives, in a block of JSON the browser never runs (`#website-page`), every `<`, `>` and `&` in it
escaped, with the address it was written for. The website draws from it and asks for nothing more; it asks as before when
the block is not there, cannot be read or is another address's (the server that writes it away: the built page is sent as it
is). A website nobody sees carries only that. The page is never kept by a browser or a shared cache, as its data never was,
so Back shows today's prices and offer. A website's photos and logo are kept a year by a visitor's browser, since a new
picture always has a new address; a shared cache keeps one five minutes, until Stage 4 item 30 can clear one from
Cloudflare. *The worst thing:* a business's typed words running as code on the page where people pay. Risky.

**Q14-a, the first visit.** The page arrives already drawn: the server draws it with the website's own component before
sending it, from the very data the page carries, so there is one drawing and no second one that could show another price. The
website's build makes that component one file for the server (`website-draw-….mjs`, beside `gym.html`, which names it, so a
page and its drawing are always of one build), writes the page's styles into the page, and builds the website apart from the
console, so a visitor fetches none of the console's code. The lettering of the business's own look is asked for as the page
begins to arrive. When the page's code comes it takes over what is on the screen; nothing is drawn again, and nothing moves.
- *Until the code has come:* every link works; the menu's Join goes to the prices, and a membership's own Join to that
  membership, whose form opens by itself once the code is there, the page staying where the press took it (the address is
  tidied only once the page has finished loading); words typed in Get in touch are kept, and Send waits.
- *Photos wait for the code*, each in a place of its own shape in the look's line colour: the top's first, the others as the
  visitor nears them.
- *Days* follow the business's country, never the visitor's browser (33f-i, 2026-12-30): "December 27" for the United States,
  Canada and Japan, "27 December" for every other. `Accept-Language` is no longer read.
- *When it cannot be drawn* (no drawing file, or it fails) the page goes out as in the first half, and the browser draws it.
- No script is written into the page: its rule (`contentSecurityPolicy.js`) is unchanged.
- *The worst thing:* a wrong price shown, or a business's typed words running. Risky.

**Q13-a, Comic, the first moving design.** A fifth look, chosen, saved and published as the others are. The top of the website is
a comic page of a first visit, in five drawings made for the business's kind (a clinic gets the personal trainer's). Where it
moves (Q14-b) the page is held while the visitor scrolls: the view goes from picture to picture, each inked in as it is reached, then draws back to the
whole page, and the website goes on. A finger drives it as a wheel does.
- *What it says* is what visitors may see, and two short greetings from the people drawn: the name, the headline, the town and
  today's hours in the first picture, with See memberships; the business's reasons to choose it, its facilities and its hours in
  the next; the offer in the fifth. A part the business hides is hidden here too.
- *Photos* are whole, in every design: a frame is its photo's own shape, a row's photos share one height, and none is taller than
  the window or drawn more than half as big again as the photo is. FAQ takes up to three, as the other parts do, in every look.
- *Under it* every part of the website, each coming in once, where every look has it ("Where things sit"), the questions as speech, a
  strip of the drawings going past, and a last picture with the button to the memberships.
- *Memberships:* four, then the rest at See all, which works before the page's code has come and with none; printed, all of them.
- *Before the code comes* the first picture, the prices and Join are already there (Q14-a).
- *Limits, tested:* a visit's drawings and lettering are 450 KB or less on a phone and 900 KB or less on a computer, for every
  kind; no videos; every word at 7 to 1 or more in every colour.
- *A colour's name* is what is drawn: Black is called White on Bold, which draws it white.
- What the next designs share (the held screen, the coming in, the layout under it) is apart from Comic's own paint.
- *The worst thing:* it shows what the business hid, or hides a price or Join. Reviewed, at Kd's ask.

**Q13-b, X-ray, Paper cutouts, Liquid and Pull-back.** Four more looks that move, as Kd approved them in the demo of 2026-12-18, each
with KWAZO's own pictures for the business's kind (a clinic gets the personal trainer's). They share one first screen
(`websiteStage.jsx`): the picture, and beside it the business's name, headline, town and today's hours with the buttons; on a phone,
and on a tablet held upright, the words are under the picture.
- *X-ray:* a drawn room, and a line of light that crosses it as the visitor scrolls and shows its plan in white lines; a mouse
  over the picture looks through it. *Paper cutouts:* drawings taped to a board one after another, things cut out of paper drifting
  among them. *Liquid:* the business's colour flowing in dots that gather into a figure of its kind. *Pull-back:* close up on
  one thing, drawing back to the whole room.
- *As the visitor scrolls* the name gives way to stops, one at a time: About us (its first sentence), Memberships (three with their
  prices, and See all with how many there are), Facilities (six, fewer of long names, and how many more), Visit us (the address and today's hours) or
  Get in touch. All but Facilities have a button to that part of the page. They say only what is on the page below, never a part the business
  hides, and are not there on the still page, which has the parts themselves right under its first screen.
- *Every stop is whole in the window* at every size, from 280 wide, with the longest words a business may write: a low window
  shows fewer memberships of long words there, never a price cut off.
- *Under it* the parts each design's own way, one strip of its pictures going past, and a last picture with the way to begin. The
  business's own photos are whole, in frames of their own shape, as in Comic.
- *Liquid's flow* has shades of its own (`FLOW_COLOURS`), 4 to 1 or more on its dark page: no words are ever in them. Where a
  browser has no graphics the still dots stay.
- *In Your website* the look question shows each with a small picture of the business's kind and a line on what it does.
- *Limits, tested:* Comic's. The four add 3.7 KB to every website as it is sent, whatever its look.
- *The worst thing:* a style hides a price or a Join, or shows what the business hid. Every style, moving and still, is held to
  exactly what the same website gives in Clean, whole and with each part hidden in turn. Reviewed.

**Q13-c, Flyover, 3D gallery and Dots.** Three more looks that move, as Kd approved them in the demo of 2026-12-18, on Q13-b's first
screen: the same stops over the picture, the same still page, the same limits, and KWAZO's own pictures for the business's kind.
- *Flyover:* the business's kind of place seen from above, whole at first; then the view comes down and glides over it from the door to the
  far end. On a computer each stop has a drawing of its own moment; a phone never fetches them. It stands on the page's own paper, with no edge.
- *3D gallery:* a ring of ten cards that turns as the visitor scrolls, a card facing them at each stop. A mouse or a finger turns it too, and
  let go it comes to rest with a card in front; a finger moved up or down scrolls the page as ever. On a computer cards and
  photos lean a little towards the mouse, but never one whose Join is open.
- *The wheel's own photos* (Kd, 2026-12-24): under Look, once 3D gallery is picked, a line says whose pictures are on the wheel, with the button
  **Add photos to the wheel**. Up to 10 (`gym_page_photos.place` = `wheel`), each whole on a card of its own shape, and a press opens it full size.
  Under 5, KWAZO's rooms fill the cards left; from 5 on the wheel is the business's alone. They are sent and served to visitors only while the
  look is one that shows them (3D gallery, and Showroom and Drive since Q13-d); in another they are kept, and their box says visitors don't see them. Each has a small copy 640 px long.
- *In Your website* a Change button lies over each part and takes the mouse: whatever follows the mouse listens on the part (`hearsMouse`).
- *Dots:* a figure of the business's kind made of dots, before a sun of dots in the business's colour. They fly apart as the visitor
  scrolls and come together when they stop; a mouse, or a tap, pushes them aside. The device's graphics move them (`websiteGraphics.js`, which
  Liquid runs on too), slowly at rest and not at all out of sight; where a browser has none the still dots stay.
- *A special offer* over the page makes the first picture smaller, so it stands whole above the words on a phone.
- *A picture that fades into the page* ends 2 px inside its fade, in every style: cut at one edge with it, a hairline showed on many phones.
- *A small picture is never packed into the website's code* (`picturesAsFiles`): a visitor downloads the pictures of their own page alone.
- *The worst thing* and its tests: Q13-b's, for these three too. Reviewed.

**Q13-d, Showroom and Drive.** The last two looks that move, a 3D place each, as Kd passed them in the demo of 2026-12-25, on Q13-b's first
screen: the same stops, the same still page, the same limits.
- *Showroom:* scrolling walks in through the front door, past the desk and the photos on the wall, into the room people train in. A mouse, or a
  finger moved sideways, looks round; up and down scrolls the page as ever.
- *Drive:* a little town where people train, and a small car that scrolling takes round its track; people come first, the car second (Kd).
  Nobody drives it by hand: there is no button for it, on a phone or a computer (Kd). The car goes through nobody.
- *Every kind of business has its own of both* (Kd): the gym, the studio, the CrossFit box, the yoga studio, the Pilates studio and the personal trainer
  (a clinic has the trainer's), each with its own equipment, exercises, gate and sign. The business's name is over the door and its colour on
  the equipment.
- *Its own photos* are the wheel's (`GYM_PAGE_WHEEL_LOOKS`): on Showroom's walls and Drive's boards, each whole, KWAZO's filling the places left, a press
  opening one full size. They are sent and served to visitors in these two looks and 3D gallery, and in no other.
- *The still page* has a picture of the place in its colour with its name on the front, and **See our photos** where the business has added any.
- *How it is made:* no package and nothing downloaded from elsewhere. Each place is one packed file and one picture of its light, worked out
  beforehand (`apps/web/tools/website-worlds`), drawn by the device's graphics. Its code is fetched only by a page that moves. Where the graphics, the
  file or the browser fails, or the device takes its graphics back, the still picture stays, with every word and button on it.
- *At rest* nothing runs: people stop training five seconds after the last scroll, press or move of the mouse.
- *The worst thing* and its tests: Q13-b's, for these two too, with the place drawn and failing. Reviewed.

**Q14-b, the rule every moving design follows.** A website arrives as a still picture, whole and one screen tall, with the
business's parts right under it; the movement comes after, for whoever can have it.
- *It moves* once the page's code is there, for a visitor still at the top. One who has scrolled on, or was sent to a part of the
  page by a link or an early press, keeps the still picture for the visit: nothing moves under them. Back and Reload bring them to
  where they were, every time, unless they have begun to do something on the page since.
  A phone turned on its side, or a window of another shape, leaves them at the part they were reading.
- *It stays a still picture* where the device asks for less motion, from the first moment; on a phone with 2 GB of memory or
  less, where its browser says so; and once the first second of movement stutters (fewer than 48 frames), when the page next
  rests with no finger on it. The page stays where it is; in the comic itself the view goes back to the whole comic page there,
  rather than stutter on through it. The same words, prices, Join and links are on both.
- *On a computer* the page arrives close up on the first picture, where the movement starts. Where it then stays still, that
  view stays while it is in sight, and is the whole comic page once it is not; a device set to less motion has the whole page from
  the first moment.
- *In Your website* the owner sees it move, as most visitors do. On a device set to less motion it stands still, and under Look:
  "This device is set to less motion, so Comic stays still here. Most visitors see it move." with **Show it moving**; then "Comic
  moves as you scroll your website here." with **Keep it still**.
- *What a new design must pass* (`apps/web/tools/website-speed.mjs`, run on the laptop, its result kept beside it and read by GitHub's
  tests, which refuse a moving design without one): scrolled from top to foot, 45 frames a second or more on an ordinary phone
  and 50 on a computer; on a weak phone the same 45, or it has turned itself still; 450 KB of drawings and lettering at most on
  a phone, 900 on a computer; and on its still page every price and Join can be seen and pressed. A design that has changed since it
  was measured is measured again. A design built of the shared pieces (`websiteMotion.js`) keeps the rule by itself, and its styles
  stand behind `data-motion='on'`.
- *What it taught Comic:* parts come in by what the browser can move without drawing them again, and on a phone a photo lands
  already in colour, not in ink first.
- *The worst thing:* the still picture leaves out a price or a Join. Tested in every moving design, on every road to it.

**Q7, pay online when joining.** For a membership or pack the business shows on its page and has switched on for
online payment there (Q4; until then, the lines sold in the app), Join offers **Pay online**.
- Your website turns it on or off (Q4; Kd, 2026-12-19): each membership in the "Your memberships" question and its box
  is a box of its own, with **Online payment**, On or Off, a switch and one line saying what visitors do ("Visitors
  choose: pay online when they join, or pay at the front desk." / "Visitors send their details and pay at the front
  desk."). It is the website's own setting, saved with its Save by whoever may save the website (only the switches
  changed are sent), never a free line or a trial, in the business's history; Sell in the app is the app's and is not
  changed by it. A line made free on the price list stops being paid online, in its history too. While Square is not set
  up, a line that is Off says so with Connect Square, and one that is On says Waiting for Square and can still be turned
  off. A saved line says On only when visitors can pay for it now; otherwise Not working, with the reason (its price not in
  Square's money, no plan, Square to reconnect). A member the app holds who pays on the website for a line the app does
  not sell is sent to the front desk.
- The visitor gives a name and an email, and proves the email with a code sent to it (hashed, ten minutes, one
  use, the entry points' own limits), so a paid membership never lands on a mistyped or a stranger's address;
  reads the business's agreement and ticks it, as the phone's Buy does; then pays on Square's own page. The
  server works out the first payment (the price, a joining fee, tax, a part month) with the code that works it
  out for the phone (18k-iv), and nothing the browser sends sets an amount.
- Only when Square says that order's one payment is COMPLETED for exactly that amount: the person is on Your
  list, "Joined from your page", holding the membership with its bill paid, and the invitation to the app goes
  to the proved address. A page closed unpaid adds nobody. The same press twice makes one page and one
  payment; Square's message arriving twice changes nothing.
- A membership that renews takes its first payment here. Its later bills are paid as any member's without a
  saved card are, and the app asks them to save one (18d-vii): Square saves only a card typed for that purpose.
- **Cash App Pay** is switched on for a business in the United States: the payment reads "Paid with Cash App",
  and its refund is proved in Square's test area first. **Bank transfer stays off** (M11). Afterpay stays off.
- *The worst thing:* money taken and no membership, or a membership given and no money. Risky, with the two
  extra passes (CLAUDE.md §6) over Q1 and Q7 together before any real person pays. M11 is built in this job, first (joined 2026-12-11).

**Q8, UPI in India.** Pay online through Razorpay's page for an Indian business, once 18f is built. Risky.

**Q9 to Q12, what a professional site has** (Kd, 2026-12-09: *"yes add all nine also they should be able to publish
photis of theur business , facilities , peoples, about them and other thing a professional site has"*). Built after
Q3, in this order, then Q5 onwards. Each part shows on the page only when the business has filled it in, and its
menu bar gains a link to it.
- **Q9, the business's own words.** A headline under the name, up to four highlights, an offer with its end date
  (gone from the page after it), questions and answers, and links to Instagram, Facebook, TikTok, YouTube and a
  website; and the address, phone and email already in Settings, each with a **Show on your page** tick, the phone
  with a "This number is on WhatsApp" tick. *The worst thing:* a link that sends visitors somewhere harmful: only a
  proper https link to that service's own address is taken. Ordinary.
  *As built, Q9-a (2026-12-10; Q9 split in two, the highlights, the offer and the questions and answers are Q9-b):*
  question 7 of 8, **How people reach you**, and the Get in touch part's box hold the address, phone and email as
  Settings keeps them, each with a **Show on your website** tick (the page is "your website" since Q3) that starts
  off and cannot be ticked while its box is empty; a detail emptied, in Settings or here, is unticked on the server
  in the same save, and one typed into an empty box comes in unticked. WhatsApp is shown only with the phone, its
  button opening a chat with the number read in the business's country; where the number cannot be read so, the
  preview draws no button either and the tick says to write it with its country code. A detail typed there is saved
  through Settings' own save, and its checks, before the website. The five link boxes take a full link or a name
  (`@name`); each is kept only as that service's own address, rebuilt from its parts with nothing after a `?`, so no
  link can send a visitor on elsewhere (`packages/shared/src/pageLinks.ts`, tried on the links of eight real gym
  websites). The Website box takes any public https address the same way, and refuses a short link, an address that
  goes through another site first (a link copied from a post or a search) and a social media page, which has its own
  box. A CHECK on each column refuses any other form, and a page draws a link only if the same rule reads it back
  unchanged. A refused
  link says under its box how to copy the right one, and holds Next, Publish and Save, the bar naming the box with
  an Open Get in touch button. A visitor sees the ticked details in Get in touch (Directions to Google Maps, Call,
  WhatsApp, the email) and the links as buttons there and again at the foot, each opening in a new tab; nothing is
  sent to Google or WhatsApp unless the visitor presses it. Settings says "Also shown on your website." under a
  detail the live website shows, read again after its own save and when staff come back to the window.
  *As built, Q9-b (2026-12-10):* three more questions, 11 in all, each skippable and each its part's own box on the
  whole website: **Why choose us** (after About us; up to 4 highlights, a title of 40 characters and a line of 120),
  **A special offer** (after the memberships; a title of 60, a line of 200 and its last day) and the **FAQ**, its
  questions and answers (after the facilities; up to 8, a question of 150 and an answer of 600 that keeps its lines; one
  name, FAQ, in the menu, on the website and in Your website). Why choose us and the FAQ are parts like the others, moved and hidden the same way; a page saved before has them
  in place, empty, so nothing new shows until the business fills them in. Nothing is written for the business: the
  ideas of Kd's list for its kind (six highlights and five questions; none for a clinic) are buttons it presses, and a
  blank in square brackets ("[price]") holds Next, Publish and Save until it is filled in or taken out, the bar naming
  the box with an Open button; the server refuses one too. The offer is words only (prices and Join stay as they are,
  and the box says to give it at the front desk); its last day is the business's today to a year ahead, picked on a
  calendar. Visitors see it, as a band of the business's colour at the very top, over the logo and the menu ("Ends 31
  January"; Kd, at the click-through: *"special offer coming below logo and other button"*), the whole band one press to
  where the menu's own button goes (Join or Book a trial to the memberships, else Ask about this offer to the form; Kd: *"nothing
  happens when cliking in the offer"*), through the
  end of that day where the business is, and then it comes off by itself; Your website says "Your offer ended on …"
  and the box asks for a new last day or Remove the offer. Why choose us shows its highlights as ticked lines; each
  question opens to its answer. The menu bar names a part only once it has something in it, and shows its names only
  where they fit on one line (two from 760 px, five from 1,000, six or seven from 1,240). Get in touch is said once at the top: the
  menu's link where it names its parts, else the top's own button (Kd: *"there are way too many get in touch multiple
  time"*). Each look has fonts of its own, kept in the
  app so a visitor's browser asks nobody else for them (Kd, 2026-12-10: *"the txt fonts needs to be attractive not
  general fonts"*): Clean, Plus Jakarta Sans; Bold, Barlow Condensed over Barlow; Big photo, Archivo drawn wide over
  Manrope; Calm, Fraunces over Lora.
- **Q10, photos in groups and sections of its own.** Up to 30 photos in groups (Our gym, Facilities, Classes, Our
  people), a photo beside About us, and up to 6 sections of the business's own ("Kids classes"), each a title, words
  and a photo. Risky (uploads).
  *As built, Q10 (2026-12-11; the photos in each part went into Q3):* up to 6 sections of the business's own, each a
  title of up to 40 characters (its heading and its name in the menu), words of up to 1,000 that keep their lines, and
  up to 3 photos, drawn at their own shape. Asked after the FAQ ("Sections of your own", question 10 of 12, skippable;
  the ideas for its kind are titles it presses, none for a clinic) and added on the whole website with Add a section.
  Each is a part like the others, moved, hidden and shown again the same way; one with no title holds Save, the bar
  naming it. Remove *its title* asks first, and on Save its words, photos and their files go: a Save names the sections
  it removes and those it adds, and one changed in another window since (added there and not sent, or removed there and
  sent again) refuses the Save, "Your sections were changed somewhere else, and now show those changes. Check them and
  press Save again.": the builder lays this window's changes on the page as it now is, so Save pressed again does only
  what this window did. Its photos stay in it (none is made the big photo). Visitors see only the sections the parts name; the menu names the parts only where
  their names fit on one line, worked out from the names' length, so a long title leaves the names out.
- **Q11, coaches.** A photo, a name, a role and a few lines each, linked to one of the business's staff or typed
  for a coach with no account, shown only once a tick says the coach agreed to be on the page. Risky (a real
  person's photo).
- **Q12, classes and this week's timetable**, read from Classes; a coach's name shows only for a coach Q11 put on
  the page. Ordinary.
  *As built, Q11 with Q12 (2026-12-11):* two questions, "Your classes" after the special offer and the coaches (the kind's
  word: "Your trainers", "Your team") after the facilities, 14 in all; both are parts moved, hidden and shown like the
  others. Up to 12 coaches (`gym_page_coaches`, migration 0276), each picked from the staff or typed, a name of up to 60,
  a role of up to 40, words of up to 300 and one photo (`coach:<id>`), shown only while ticked as agreed, the part
  shown and, for one linked to the staff, still on it with an active account and ticked since they last joined it (one who
  leaves and is taken on again is ticked again); a Save names the coaches it removes and adds and each coach's version as
  loaded, and another window's change is refused in words as sections' are, never written over. A coach's photo stays
  with its coach. The timetable is the next 7 days from the business's
  own today, read live: no class already over, none of an archived kind, at most 100 a day (a fuller day says so), the
  descriptions of the kinds listed, Cancelled and Online said and no video link sent; a coach is named only where shown.
  A website saved before keeps Classes hidden and gets an empty Coaches above its FAQ. The menu bar names as many parts
  as fit (`menuPlan`), where it named all or none; the foot links every part.
  *Since Q13-b (2026-12-24, Kd: "in trainer i tried adding mote trainer and photis non wokred"):* a person not ticked yet is drawn in Your
  website's preview with **Not shown** on them, never on the website. Save changes asks about whoever is new or changed and not ticked,
  "Has {name} agreed to be on your website?", **Yes, show them** or **Not yet**; the foot then names who is not shown, with a button to
  their own box, whose tick stands at its top. A tick is for the person it was given for: when a ticked person's name is changed (but for
  capitals and spaces) or they get a new photo, Save asks again, and Not yet takes the tick off. The server dates the agreement from
  the new name.

**M11 (item 27), bank transfer switched off on Square's payment page** (Kd, 2026-12-08: *"ok bank transfer off"*).
- *What was found, planning Q7.* The payment page the app makes says no to Cash App Pay and Afterpay and says
  nothing about a bank transfer (`createPaymentLink`). Square's page on optional checkout settings, read
  2026-12-08: "ACH defaults on for eligible sellers without a saved preference and for new eligible one-time USD
  links when the seller accepts ACH", and "PENDING means the transfer is processing; FAILED means it didn't
  complete. A checkout confirmation or redirect doesn't confirm payment completion." Its page on bank transfer
  payments: only in the United States and in USD; "It can take up to two to three business days to complete the
  payment". The app holds a payment page for 15 minutes and records a payment only once it is COMPLETED, so
  today a member who chose a bank transfer could be told "Not paid" with the money on its way. Read, not yet
  tried: M11 starts by trying it in Square's test area.
- *The fix.* One more choice said out loud on every payment page, bank transfer off (`bank_account: false`),
  with the test that reads it. Risky (money), and small.
- *Why off, and not taken.* Kd first asked for it to be taken (*"i think it needs to be added if square allows
  as many bysuness uses it"*). Read the same day: what PushPress, Zen Planner and ABC Fitness offer is a bank
  account saved once and charged by itself every month, and Square's page gives only one payment at a time,
  by hand, taking days. Square's own words: "Only credit cards and debit cards can be saved as cards on file",
  and "ACH payments aren't available through the Subscriptions API because bank account sources cannot be
  stored on file and charged later." So the one-at-a-time kind is left off, and **automatic monthly payment
  from a bank account** is ROADMAP's After launch line: its plan first asks Square whether it allows that for
  our app (18d-ii's note of 2026-10-20 says Square switches it on for an app when asked, in the United States
  only: not confirmed since), and reads a bank-payment company such as GoCardless (§14.8's table) if not.
- A member who pays the business from their own bank is recorded by staff as today: Record payment, Bank
  transfer.

### 16.12 Send on WhatsApp (ROADMAP Stage 2 item 31; `rulings/2026-12-25-web-jobs-plan.md`)

*(ADDED 2026-12-25 as a plan; nothing is built. 31a, then 31b, then 31c the two extra passes, in the second web
folder.)*

Kd asked for "Automatic WhatsApp reminders". The automatic messages (16.2) reach only somebody who has the app, and
16.1 sends nothing outside it. WhatsApp sent by the app itself is Meta's paid service: a charge for every message
(reported for India at about ₹0.115 for a reminder and ₹0.86 for an offer) and a registered company that Meta has
verified, which KWAZO is not yet. Kd took the free way (*"your way of free is i agree"*): **staff press a button,
WhatsApp opens on their own phone or computer with the words already written, and staff press Send.** The app sends
nothing, pays nothing and needs nobody's approval. It is WhatsApp's own link, "click to chat", the one a business's
website already uses (16.11, `packages/shared/src/gymPage.ts`), and it is how lead follow-ups by hand already work
(16.3: the app says who is due, staff send from their own mailbox).

**The worst thing it could do to a real person (31a):** WhatsApp opens on the wrong person's number, or with words
that name the wrong day or the wrong amount, and staff send it. So ONE pure rule in `packages/shared` builds the
link from one person's own row, and its table test is written first.

**31a. The link's one rule, and a person's page.**
- **The rule.** From one person, one occasion and the business: the link `https://wa.me/<digits>?text=<words>`,
  or the reason there is none. The digits are the person's own phone with its country code and nothing else: a
  number kept with its code (the member list's, 9.5) is used as it is, and one without is read with the business's
  country by the rule the website's WhatsApp link uses. A number that cannot be read gives no link and the words
  "Add the country code to this number", with a button that opens the box where the phone is changed. The words
  are percent-encoded whole, so an "&" or a new line in them cannot cut the message short or add to the link.
- **The words** are the ones the app already has for that occasion, exactly, filled in for that person: the
  automatic message's words (16.10's table) for Welcome, Trial check-in, Trial ending, Membership ending, Payment
  overdue, Birthday and We miss you; the come-back line staff pick (16.4); a lead's follow-up email's lines for its
  step, without the subject (16.3). One wording for one thing. **Message on WhatsApp** opens an empty chat.
- **Which occasions are offered** for a person is read from the same rules that decide the automatic messages and
  the lists (a membership ending, a payment overdue, a trial ending, somebody At risk), never worked out a second
  time in the screen.
- **A person's page.** Beside the phone number, **Send on WhatsApp**: a box under the button lists what is true of
  them now ("Membership ends on 2 Jan", "Payment overdue") and Message on WhatsApp, each showing its words before
  the press. With no phone number the button is not drawn, and the line "No phone number" has **Add phone**, which
  opens that box.
- **After the press** the page says, in that place, "WhatsApp opened · 25 Dec · Maya". The app knows the press and
  never that the message was sent, so it never says "Sent". The press is kept (the business, the person or lead,
  the occasion, who, when) and is in Staff activity (4d). A second press the same day shows the first before it
  opens, so two staff do not write to one person twice.
- **Who may press it:** whoever may send that person a message today (16.8), and for a lead whoever may send its
  follow-up (16.3). A stranger's request for a link is refused, and its test is written first.
- Nothing leaves the app until staff press, and then only that person's number and those words go to WhatsApp, in
  the staff member's own browser. The privacy policy's words are read against that in 31a's pull request.

**31b. Every list where somebody is due.** The same button, by the same rule, on every console list that names a
person with something due: Overview's cards, Members' rows, At risk (16.4) and Leads (16.3, each follow-up step
beside "send from your own email"). The job's plan lists every such place from the code first. One press for each
person: WhatsApp's link opens one chat, so nothing is sent to many at once, and a list of more than one says so in a
line ("WhatsApp opens one chat at a time."). A list never grows the page (CLAUDE.md §4, a busy day).

**31c. The two extra passes** (CLAUDE.md §6), once, over 31a and 31b: it sends a person's number and words out.

**Not built, and kept in ROADMAP's After launch:** WhatsApp sent by the app itself. The usual way is that each
business connects its own WhatsApp number and pays Meta for its own messages. Its plan starts with Meta's price a
message that day, the sum at the launch size, and the company registration Meta asks for.

**Where the facts came from (read 2026-12-25).** WhatsApp's help page "How to use click to chat"
(faq.whatsapp.com/5913398998672934): `wa.me/<number>` with the number in full international format, digits only, and
`?text=` with the words URL-encoded; without a number WhatsApp asks which contact. Meta's prices: its pricing page for
the WhatsApp Business Platform was not opened; the figures are AiSensy's and the Free Press Journal's. Indian gym
software sells the paid way (WATI, AiSensy, Interakt and the apps built on them); no page was found that documents a
one-press send from the business's own number, so this design rests on WhatsApp's own link and on 16.3, not on what
another gym app does.

## 17. The console's look

Kd, 2026-09-26: the LOOK of every console page redesigned — layout, sizes, fonts, text
colours — drawn first and looked at before the app changed, with the rules every later
page follows. Approved: *"i like all of them"*; both looks, with a switch: *"both design
will have option to switch like dark mode light mode"*; and nothing taken away: *"do not
delete the exsiting features and buttons etc"* (RULINGS 2026-09-26). Built as ROADMAP
R1–R8: R1 the menu, the font and the colours; then one page per job.

### 17.1 Where the drawings are

- `docs/design/console/pages/` — one file a screen, dark (`Name.src.html`; Overview's four
  are finished files, `Overview*.dc.html`). `docs/design/console/shared/` — `helmet.html`
  (every colour and building block), `rail.html`, `topbar.html`, `tabbar.html` (the menus).
  In a page file `<!--HELMET-->` and `<!--TOPBAR-->` stand for those files,
  `<!--RAIL:members-->` for the menu with Members lit (`none`: no gym, so "Gym console"
  where the gym's name goes and no pages) and `<!--TABBAR:members-->` for the phone's
  tabs; the light look of a page is the same file with `t-dark` changed to `t-light`.
- **The third look's boards (2026-11-18): `docs/design/console-v3/` (§17.11). Where a page has a board there, it stands over both older ones.**
- **The second look's boards (2026-10-18): `docs/design/console-v2/` (§17.10). Where a page has both, the new board stands.**
- Pictures of all 56 drawings, dark and light: `D:\Projects\ai-home-gym-design\2-all-pages\`
  on Kd's computer. The design canvas: https://claude.ai/artifact/1Rioe5nc9f132HarZ6x69y
  (Kd's; read it with the Artifact tool).
- Members is drawn again by 5b-v (2026-09-27): its 17 files and what each shows are in §18.1; `MembersApp` is gone.
- Not drawn: Staff (4a rebuilt it; 23c-ii built it on Members → Staff from the blocks), the marking-attendance switch, the edit
  forms, Merge duplicate, Bulk edit, Change size and the payment prompts. The job that
  restyles their page draws them from the same building blocks (17.6).

### 17.2 The twelve rules

1. **One page, one job.** The title says where you are, top left. The one main button sits
   top right; on a phone, just under the title.
2. **The key number is the biggest thing.** What a gym checks most is big and bold. Its
   label is small and calm.
3. **Orange means "press here".** One solid orange button per box at most. A second
   important action is pale orange; the rest are outlined. In the menu, orange shows where
   you are.
4. **Colour always has a meaning.** Green is good, amber is "look at this", red is a
   problem, and each class keeps its own colour. Always with a word, never colour alone.
5. **Things that belong together share a box.** Each box has one clear title, and a box
   holds one kind of thing.
6. **One font, a fixed set of sizes.** Archivo everywhere. Titles and big numbers in its
   wider bold style. Three greys for all text.
7. **The same gaps everywhere.** 24 pixels between boxes and inside them (20 on a phone);
   48 at the sides of the page (16 on a phone).
8. **Big enough for a thumb.** On a phone every button and row is at least 44 pixels tall.
   Pick from a list or calendar instead of typing.
9. **One pattern for pop-ups.** One person or thing opens in a side panel on a computer and
   a full page on a phone. A question or a choice opens in the middle, or from the bottom
   on a phone.
10. **Lists look the same everywhere.** Search and filters on top, the count on the right,
    rows that open, "Load more" at the bottom.
11. **Every page in both looks.** Dark and light, switched from the menu, with Auto
    following the device. The menu stays dark in both.
12. **A gym's words.** Say it the way a gym would. No sentences that explain how the app
    works inside.

### 17.3 Colours

A page names a colour and never writes one: `apps/web/src/components/console/console.css`
holds both looks under `.t-dark` and `.t-light`, and the shell puts one of the two on its
root. The menu's colours (`--rail-*`) are the same in both looks.

| Name | What it is for | Dark | Light |
|---|---|---|---|
| `--page` | the page | #0C0B0A | #F5F3EF |
| `--card` | a box | #151311 | #FFFFFF |
| `--t1` · `--t2` · `--t3` | main text · second text · hints and small print | #F4F1EC · #B8B0A6 · #8B847B | #1B1815 · #57504A · #736C64 |
| `--accent` | orange: press here | #FF8A1F | #FF8A1F |
| `--soft-t` on `--soft` | pale orange: the second action | #FF9F45 on #2A1A0C | #9A4508 on #FFE9D2 |
| `--good` · `--warn` · `--bad` | good · look at this · a problem (each with its `-bg`) | #46D993 · #F2C35B · #FF7B6E | #177A48 · #7A5600 · #C23A2E |
| `--link` | a link inside text | #FF9F45 | #A84D08 (the drawing's #B45309, a shade darker) |
| `--cl-*` | a class's own colour: orange, blue, green, purple, red, teal, amber, slate | see `console.css` | see `console.css` |

Every text colour (`--t1`, `--t2`, `--t3`, `--link`, `--good`, `--warn`, `--bad`) on the
page, a box, a raised box (`--raise`) and a sheet, each tag on its own background, and the
words on an orange, pale orange or picked button, is 4.5 to 1 or more in both looks: 34
pairs a look, measured 2026-09-26 with the WCAG contrast formula and checked on every push
by `apps/web/src/components/console/consoleCss.test.js`. The lowest are the light look's
third text on a raised box and red tag (4.55 each), its third text on the page (4.67) and
the dark look's third text on a raised box (4.69). The drawing's light link, #B45309,
measured 4.42 on a raised box, so the app's is #A84D08 (4.95 there, 5.08 on the page).
The banner above every page takes its colours from the same names (`c-banner-danger`,
`c-banner-warn`, `c-banner-info`).

### 17.4 Text

One font, Archivo, kept in the app (`apps/web/src/assets/fonts/archivo`, SIL Open Font
License); titles and big numbers use its wider bold (`font-stretch: 108%`). The sizes, and
nothing between them: big number 48 (phone 44), 40 inside a pop-up · page title 34 (phone
28) · box title 18 · words 15 · labels 14 · small 13 · the phone's tab names 12. Classes:
`c-big`, `c-big-sm`, `c-h1` (34, and 28 under 768 px), `c-h2`, `c-h3`, `c-sub`,
`c-eyebrow`, `c-s12`–`c-s16`, `c-w5`–`c-w7`, `c-t1`–`c-t3`, `c-lk`, `c-num`, `c-ell`. The
title classes carry their own colour, because `index.css` makes every heading white.

### 17.5 The menu (R1)

On a computer (768 px and wider) the menu is on the left: the gym's name at the top with
its city and type under it — tapping it opens "Your organisations" — then the pages this
person may open, then **Your organisations**, and at the bottom their name, their role and
**Sign out**. On a phone the gym's name is on a bar at the top (tapping it opens "Your
organisations"), and the bottom holds up to four tabs and **More**. More holds the pages
that are not tabs, **Your organisations**, the person's name and role, and **Sign out**.
Where there is no gym yet (your organisations, create) the menu says "Gym console" and
holds the name and Sign out, and the gym box says "Gym console" too while the gym is being
read or when the address is not one of the person's gyms; on a phone the top bar holds "Gym console" and Sign out, and
there are no tabs.

| Page | Drawn for whoever holds | On a phone |
|---|---|---|
| Overview (was "Gym") | everyone | tab |
| Members (Clients for a studio or trainer); **"Members & staff"** for whoever holds `staff.manage`, since 23c-ii | everyone | tab, as the one word "Members" |
| Memberships (23c-i) | `memberships.manage` | More |
| Leads | `members.confirm` | More |
| Attendance | `attendance.read` | tab |
| Classes | `schedule.manage` | tab |
| Settings | `org.manage` or `schedule.manage` (`staff.manage` until 23c-ii: staff are on Members → Staff) | More |

Pages added since R1, each in `consoleMenu.js` with its own tick: Personal training (every
member of staff), Updates and Events (`posts.manage`), Leaderboard and Challenges
(`leaderboard.manage`), all under More on a phone.

**Buttons, not words (23d, 2026-10-07; RULINGS that day, "the console is made easy to find
one's way in").** A sentence that sends staff to another place has a button that opens that
exact place, with its box open and in view. `consolePlaces.js` is the one list of those
places, each with its address and the rule that opens it, the menu's own; `PlaceLink` is the
button. Somebody who cannot open a place gets no button, and the sentence says who can.
**Every button opens its place in this same tab** (Kd at the click-through, RULINGS
2026-10-07: new tabs "become a pile of tabs"; a link inside an app opens where it is, and a
new tab is for an outside site). A button that sits in a form or a box holding something
typed **asks first**, in place: "You'll leave this page, and what you typed here won't be
saved." with Leave this page and Stay here. **The gym's postal address, which stops an
invitation, is typed where it is asked for** (`PostalAddressBox`: Invite, and a person's
page), saved by the route Settings uses, so nobody leaves that page and the people ticked
are kept. A box that sends staff to Memberships reads again when they come back to its tab
(`useCameBack`, which hears a switch of tab as well as of window).

| Sentence, on | Button | Opens |
|---|---|---|
| Invite, and a person's page: the gym has no postal address | none: **Postal address** and **Save address**, there | nothing; the count is read again |
| Memberships: the country is not set | Set your country | Settings, Gym details open, at the country |
| Your website → Opening hours, pressed | Change opening hours (asks first while the website has changes not saved) | Settings, When we're open, open |
| A lead's follow-up: where replies go | Change reply address (asks first while the lead has typing not saved) | Settings, Follow-up emails to leads, open |
| Settings → Follow-up emails: the rest wait on Leads | Open Leads (asks first while a change there is not saved) | Leads |
| A person's Memberships box (a name with no price here; a type not given; no types to pick) | Open Memberships | Memberships |
| Add member, in a gym with nothing to sell (23a-ii) | Set up memberships (asks first once something is typed) | Memberships |
| The Remove box: staff who keep their staff access | Open the Staff tab (somebody who cannot open it reads "The owner can remove someone from staff.") | Members → Staff |
| Leaderboard → a person → Add a visit: "For today, use Check in on Attendance" | Open Attendance (asks first once a day is picked) | Attendance |
| Personal training: an empty member list in the picker | Open Members | Members |
| Personal training: a class in a trainer's time off (their week; the time-off box, which asks first) | Open the Calendar | Classes → Calendar, on that class's week (`&week=`) |
| Classes: sessions a class would go over | Open Personal training (asks first) | Personal training |
| The banner: pay, choose a plan or change size "under Plan on the Overview" | Open Plan | Overview, at the plan (`#plan`) |
| An invitation not sent because the business name can't be used in an email (a person's page; Members → Staff → Invited) (23d-ii) | Open Gym details (on a person's page it asks first while a form is open; anybody else reads "The owner can change the name in Gym details.") | Settings, Gym details, open |
| Import members and Import leads: phone numbers left out, no country set (23d-ii) | Set your country (asks first; anybody else reads "The owner can set the country in Gym details.") | Settings, Gym details open, at the country |
| A person's page: "Not them?" refused, they are staff or have a complimentary place (23d-ii) | Open the Staff tab (anybody else reads "The owner can change their access."); the sentence ends "so their access isn't changed here." | Members → Staff |
| Settings → Follow-up emails: no postal address; the name can't be shown in an email (23d-ii) | Add your postal address · Open Gym details | that box, higher up the same page; the box reads its facts again when Gym details saves, keeping what is typed |

The server's own sentences name no place in words since 23d-ii, and a link to a section counts each press, also one to the section already named ("Change it to the name in words, then
invite them again."); the screen adds the button or who can (`sentencePlace` in
`consolePlaces.js`, drawn by `SentencePlace`).

Settings' sections take a link by their `id` (`gym-details`, `opening-hours`,
`check-in-devices`, `follow-up-emails`), and `postal-address` and `country` are boxes inside
the details. Not a button: "You can add yourself later from Members", said while a gym is
being created, when there is no gym to open; and a person's own page, named in sentences
about several people at once.

Every page appears for exactly the people it appeared for before R1; drawing a page is not
the permission — every route refuses on its own. The More tab is lit on More and on a page
reached from it. The prompts drawn from the shell (the plan prompt, the smaller-size
question) and the banner above every page are unchanged by R1 and restyled with Overview
(R4). `apps/web/src/pages/console/consoleMenu.js` holds the rule, and
`consoleMenu.render.test.jsx` draws every mix of the five permissions and checks that the
menu, and the phone's tabs with More, each hold exactly the pages above.

### 17.6 A page

The title top left and the page's one main button top right (on a phone, under the
title); search and filters under the title; the main work in a wide column and side facts
in a narrow one; one column on a phone. A page's padding is `c-page`: 48 at the sides and
24 between boxes on a computer, 16 and 20 on a phone. The building blocks, in
`console.css`: `c-card` (a box) and `c-row` (a row in it, 44 px or more) · `c-btn` with
`c-btn-p` (orange, one a box), `c-btn-soft` (pale orange), `c-btn-s` (outlined),
`c-btn-danger`, `c-btn-ghost`, `c-btn-lg`, `c-btn-sm`, and `c-btn-link` and `c-btn-quiet`
(an action written as a word, orange or grey: a time slot's Edit and Cancel) · `c-icon-btn` · `c-chip` and
`c-chip-on`, with `c-n` for its count · `c-tag` with `-good`, `-warn`, `-bad`, `-plain`,
`-soft` · `c-tc` (a time in a grey box) · `c-field`, `c-label`, `c-hint`, `c-input`,
`c-sel`, `c-area`, `c-search` · `c-check`, `c-switch` · `c-utabs` and `c-utab` (tabs
across a page) · `c-th` (a table heading) · `c-sheet` (a panel or pop-up) · `c-callout`
(the amber "look at this" box) · `c-seg` and `c-seg2` (Light · Dark · Auto). Every class
starts `c-` because the member pages already use `.card`, `.btn` and `.label` for other
things. Rule 8 holds whatever a drawing shows: under 768 px every `c-btn` (`c-btn-sm`
included), `c-chip` and `c-icon-btn` is at least 44 px tall, an icon button 44 px wide
too, and `consoleCss.test.js` checks it with the widths each bar shows at. Icons are the
line icons the app already uses (`lucide-react`), never emoji.

### 17.7 Both looks, and the switch

**As built, 33b (2026-12-28).** **Appearance: Light · Dark · Auto** sits in the menu that opens under your name on a
computer, and on More on a phone. It is kept on the device (`kwazo.console.look`), not on the account; Auto follows the
device as it changes; nobody chose is Dark, as before. Every console page, the sign-in page, the invitation and alert
pages, the check-in desk, `/admin` and the shared computer's lock follow it (`useConsoleLook.js`). Pages outside the
console (the legal pages, a business's website) keep their own look. What is below is how it was planned.

A page is drawn once; `.t-dark` or `.t-light` on the shell's root picks the colours. The
switch — **Light · Dark · Auto**, Auto following the device — sits at the bottom of the
menu on a computer and on More on a phone, as drawn, and is built by whichever of R2–R8
is built LAST, once every page is in both looks, so nobody meets a half-finished page; its
plan says where the choice is kept. Until then a development build shows a page in the
light look when its address ends in `?look=light`, which is how each job's click-through
shows a finished page in light.

### 17.8 Restyling a page (R2–R8), and new pages

- A restyle changes how a page looks, never what it does: every button, field, message,
  count and permission it has today stays (RULINGS 2026-09-26). What the drawing lacks and
  the page has is kept, drawn from the same building blocks; words change only where the
  drawing changed them and RULINGS allow.
- A page is restyled only after Folder A's last planned job on it (ROADMAP R4–R8 say
  which), so the two folders never change one page at once.
- From R1 on, a NEW console page, or a new box on a page already restyled, is built in the
  new look in both folders. A new box on a page not yet restyled follows that page's
  current look, and its page's R-job restyles it with the rest.
- The pieces several pages share — the loading and failed boxes, the "are you sure" line,
  a folding section (`ConsoleStates.jsx`) and the date and time pickers — draw the new look
  when a restyled page passes `newLook`, and the old one otherwise, so a page not yet
  restyled keeps its look until its own R-job (R2, 2026-09-26).

### 17.9 Where the facts came from

The drawings: 17.1. The two font files are the ones Google Fonts serves (Archivo v25,
Inter v20, with Google's own character ranges), and their SIL Open Font License 1.1 texts
come from github.com/google/fonts; both fetched 2026-09-26. They are kept in the app
because a page that loads Google's fonts sends each visitor's internet address to Google,
which Landgericht München I found a breach of the GDPR on 20 January 2022 (3 O 17493/20).

### 17.10 The second look (Kd, 2026-10-18)

Kd, 2026-10-18 (web folder 1, a planning terminal): every console page drawn again, so that
no box, button or line of words piles on another, as designs he approves before anything is
built (*"DO NOT CHANGE JUST GIVE ME THE DESGINS TO LOOK AT"*). Members & staff was first left
out, then chosen too. Approved: *"excellent i ma really impressed"* · *"rest i agree"* ·
*"i like your design just need this that is not chnaging functionaly and feature"*
(`rulings/2026-10-18-console-redesign-v2.md`). Built as ROADMAP item 22's V jobs. Where this
section and §17.2–§17.8 differ, this one stands; anything it does not mention stays as §17 says.

- **The boards.** 101 boards on Kd's design canvas
  (https://claude.ai/artifact/UXjYcm75LYDxVZSJP2ndv9, private to him), copied into
  `docs/design/console-v2/`: one `Name.dc.html` a screen; `kit.css`, the tokens and building
  blocks they share; `canvas.json`, the twelve pages and each board's title. The README there
  names the V job of every board. The first page (`Main`, `Before`, `Anatomy`) holds the
  rules, real pictures of what was wrong, and one page explained.
- **Fourteen rules** (`Main`): 1 a person gets a whole page, not a strip in the corner ·
  2 who and what state top left, the main button top right · 3 what belongs together sits
  together: 8 pixels between a label and its box, 20 between boxes, 32 between groups ·
  4 one orange button per box; a second important action pale orange, the rest outlined ·
  5 red is last and kept apart, and asks first, naming who changes · 6 forms never push the
  page around (below) · 7 fewer choices at once: the menu in five groups (Today, People,
  Money, Community, Manage), long pages with tabs or a side list · 8 a summary first, detail
  on a press · 9 one list for one thing, said once · 10 five text sizes (32 page title, 18 box
  title, 15 words, 13 small print, 40 the number that matters), three greys, contrast 4.5 to 1
  or more · 11 a status is a word in a colour · 12 on a phone every button at least 44 pixels
  tall, quick forms rise from the bottom, the main button stays at the foot · 13 the words
  follow the kind of business · 14 it looks new and works the same.
- **Where a box opens.** Under its button for one to three questions. From the right for a
  form of four fields or more: the panel scrolls as one page and only Save stays at its foot,
  with "You have changes that aren't saved." while something is (Kd, 2026-10-16, a lead's
  panel). In the middle for a question before a change to people or money, naming who
  changes. A page of its own for a big setup (a membership type, a challenge, a new gym), in
  numbered parts with a summary that fills in.
- **Rule 13, the words.** Every word naming the place, its people or its staff comes from
  `orgWords` (`packages/shared/src/orgWords.ts`), as the app already does: a gym's members
  and trainers, a boutique studio's clients and coaches, a CrossFit box's members and coaches,
  a yoga studio's members and trainers, a Pilates studio's clients and instructors. The boards
  show a gym called Northside Strength; the owner's own name is used wherever they show it.
- **Rule 14, looks only.** Every button and what it does, every field, message and question,
  who can see and do what, and every rule and number the app works out stay. Only where things
  sit, their size, colour and grouping, and where a box opens, change. Nothing is added and
  nothing is taken away; the one-press picks above Members press the same choice in Filter.
  What a board lacks and the page has is kept, drawn from the same blocks (§17.8).
- **Demo data.** The boards use the demo gym's figures where they exist and examples where it
  has none (the community pages show members using the app); a board's numbers are not facts
  about any gym, and the page shows its own.
- **A phone.** Each V job draws its pages on a phone too: the `Phone*` and `MembersNewPhone`
  boards show Overview, a member's page, Record a payment, Add member, Attendance, Sell,
  Classes, Members and More; other pages follow the same rules.

### 17.11 The third look (Kd, 2026-11-18)

Kd, 2026-11-17 and 2026-11-18 (the web folder, a planning terminal): the second look was
reviewed with nothing built, and he judged it hard to find one's way in and not good-looking
enough beside the member app (*"THE STRUCTURE LAY OUT ETC NEEDS TO BE BETTER AND MODERN AND
LIKE TRADTIONAL CRMS , USER EXPERIENCE IS UTMOST PRORITY"*). Nine boards were drawn and
approved (*"LOOKS GOOD"*) after his corrections: flat colour, standard words, Connect Square
shown first, every fitness business (`rulings/2026-11-18-console-look-3.md`). Built as ROADMAP
item 22's V1-c to V1-f, V0-d, then V2a to V11. Where this section and §17.2–§17.10 differ, this
one stands; anything it does not mention stays as §17 says.

- **The boards.** `docs/design/console-v3/`: one `Name.dc.html` a screen, `kit3.css` the colours
  and building blocks, `canvas.json` each board's title and size, and a README naming each
  board's job. The canvas: https://claude.ai/artifact/FC7WVSbtkJvrEw5ttTZfUi. Where a page has a
  board there, it stands over its second-look board. A page with no board there yet keeps its
  second-look board's layout and takes the third look's colours, blocks and words, until V0-d
  draws it. Nobody has looked at the boards drawn: the builder's own walk is the check.
- **Eight rules** (`Main`): 1 one family with the member app: Inter, soft glass boxes, round
  buttons, flat colour with no gradient, no glow and no haze · 2 a bar across the top of every
  page: Search, New and the bell · 3 the menu shows what needs attention: a count beside a page
  only when something waits · 4 every page opens the same way: a small label, the page title,
  one primary button on the right, then round tabs · 5 quiet for normal, colour for exceptions ·
  6 standard words, for every fitness business · 7 payments have one home, and setup comes
  first · 8 it looks new and works the same.
- **Words and colours.** One font, Inter, already kept in the app (§17.9); Archivo stays only
  on a page not yet restyled. Sizes, AMENDED 2026-11-19 (Kd, V1-f's click-through: *"should not
  be reqquring magnifying glass to see"*; CLAUDE.md §4 "Read without leaning in"): label 12
  (small capitals, orange), every other word 14 or more (a note, a second line, a hint, a
  button), a line's title 15, box title 17, page title 28, and 32 for the figure that matters;
  only a count, a tag, initials, Ctrl K and the phone's tab names are 12 (11 on a 280 px cover).
  The boards' 11, 12 and 13 give way to these. Three greys, each 7 to 1 or more. A box has corners of 18 px and a button has round ends. On
  the dark look a box is a little lighter than the page with a soft edge; on the light look it
  is white with a soft shadow, and the menu is light too (this replaces "the menu stays dark in
  both", §17.2 rule 11). Orange is a primary action and the page you are on; green is paid,
  done, in the app; gold needs attention; red is overdue, failed or a change that asks first;
  blue is for charts and figures and never a button. `kit3.css` is where the values start;
  `console.css` takes them by name, and `consoleCss.test.js` measures every text colour on the
  ground it lands on, mixed, at 7 to 1 or more in both looks (4.5 until 2026-11-19; a disabled
  control's words keep 4.5).
- **Buttons.** A page has one primary button, top right (`btn-main`). A box has one at most
  (`btn-p`). A second important action is pale orange; the rest are outlined or plain words.
  Red is set apart and always asks first (§17.10's rule 5 stays).
- **A status.** The normal state is plain words ("Active · Paid", "Not in the app"). A tag is
  for the exception only: payment due, overdue, frozen, ended, new. Somebody in the app has a
  green dot.
- **The bar across the top** (`Overview`), on every page at 768 px and wider: **Search**,
  **New**, and a **bell** with a count. On a phone the top bar holds the business's name, a
  search button and the bell, and the five tabs stay as V1-a built them (`Phone`).
  - **New** lists what this person may add, each opening the place it already has
    (`consolePlaces.js`): Add member, Add lead, New sale, Add class, Check in, a post. It makes
    nothing itself.
  - **The bell** opens "Needs attention", the same list Overview shows, from any page. Something new slides out of it as a
    small note with its button, stays 8 seconds and folds back in, once a visit for each kind of thing (Kd, 2027-01-02,
    `rulings/2027-01-02-32a-ii.md`).
- **The menu.** V1-a's five groups stay. Added: a count beside a page only when something
  waits (new leads, members at risk, failed payments, a reported post; Overview's is the number
  of kinds waiting) · a group folds when its heading is pressed and stays as that person left
  it on that device; nothing is ever folded for them · a line is 32 px tall with a mouse and
  44 on touch (§17.13) · the foot is the person's name, which opens Your account, Your businesses,
  the Light · Dark · Auto switch once it is on (§17.7), and Sign out · **Payments overview** is
  the first line under Money, with a "Set up" tag until a payment provider is connected. The
  counts come from one route (V1-d), whose plan names its size and measures its cost at 20
  businesses of 200 (CLAUDE.md §4); the menu reads it again as "Pages stay current by
  themselves" says, never on a timer at scale.
- **Search** (`Search`, V1-e) opens from the bar, from Ctrl K (⌘K on a Mac) and from the
  phone's search button. Results come in groups: **People** (members or clients, leads, staff),
  **Pages**, **Actions**, **Settings**. Before anything is typed: **Recent** and **Quick
  actions**. Enter opens the result; an action opens its place with its box open, as a
  `PlaceLink` does. One list holds every place with the words people use for it, built on
  `consolePlaces.js`: every page, tab and Settings section and each box that list can open,
  each with its name and other words (money: payments, billing, revenue, sales, card, refund,
  tax). It shows only what this person may open, by the menu's own rules, and people come from
  the lists' own search with the business in the `WHERE`. Its plan names its size; a new route
  ships with its stranger test and its cost at full size.
- **Overview** (`Overview`, V5): a small label with the day, a greeting as the title, and
  **Check in** as the primary button for whoever may. **Needs attention** is one line for each
  kind of thing with its count, its money and its button: chargebacks, failed payments,
  payment due, refunds to review, payments to review, cancelled in the app. A line opens in
  place to the box Overview has for it today, so every sentence and button of that box is kept;
  with nothing waiting it reads "Nothing needs attention" in green. Four boxes answer four
  different questions: Check-ins today · Revenue today (the Sell page's own figure, for whoever
  may open Sell) · Payment due · Members in the app. Getting started, Attendance, Today's
  check-ins, Streaks, Plan, Last 7 days and Details stay.
- **Payments overview** (`Money`, `MoneySetup`, V1-f): a new page that gathers; nothing moves
  to it. Today's revenue and how it was paid, what needs attention, and one line for every
  payment page and setting under Daily · Products and pricing · Setup and reports. A line opens
  its exact place (`consolePlaces.js`), says its state ("3 outstanding", "Connected") and says
  where it lives ("in Settings", "in Reports"). A line is drawn for whoever may open its place,
  and the page for whoever has one line. Each figure is read from the route its own page reads.
  **Before a payment provider is connected**, Connect Square leads the page with its three
  steps (connect, pair a Terminal, request cards on file) and a line saying what already works
  without it: recording cash, bank transfers and payments taken on the business's own card
  machine. Whoever may not connect it reads who can, with no button. The same rule holds for
  any feature that needs setup: the setup is shown first, on the feature's own page.
- **A member's page** (`Person`, V2a): three columns at 1280 px and wider (who they are · what
  they have · who pays and their card), two below that, one on a phone. Under the name, one
  strip for the next step, the first of these that applies: a payment overdue or due, with
  Record payment · no membership, with Add membership · an agreement or waiver not signed,
  with its button · not in the app, with Invite to app · otherwise "Nothing due" in green. The
  strip's button is the page's own and opens the same box; the button also stays where it is.
  Notes sit in the first column, under Contact details.
- **The word list** (`Main`). The console says what business and fitness software already
  says. Each V job changes its own page's words, the server's sentences among them, and the
  tests that read them; nothing changes what a button does.

  | Was | Is |
  |---|---|
  | Start here · done | Getting started · complete |
  | Check someone in | Check in |
  | Needs you | Needs attention |
  | Taken today | Revenue today |
  | Who came today | Today's check-ins |
  | Who's turning up · different people | Attendance · unique visitors |
  | On a roll | Streaks |
  | left to pay · was due | due · due date |
  | owed | outstanding |
  | Who pays · Choose who pays | Payer · Change payer |
  | Bought at the desk | Purchases |
  | Download | Export |
  | Type card instead | Enter card manually |
  | Pause automatic payments | Pause autopay |
  | Give a meal plan | Assign meal plan |
  | Ask members to add their card | Request cards on file |
  | See · Open (a page) | View |
  | Quick picks | Quick filters |
  | Your organisations · organisation | Your businesses · business, or the kind's own word |
  | Organisation console (before a business is known) | Business console |
  | What is it? · About it | Type of business · Business details |
  | ticked by itself · by itself | ticked automatically · automatically |
  | When we're open | Opening hours |
  | How members reach you | Contact details |
  | What you sell | Price list |
  | Nothing taken yet today | No sales yet today |
  | How many (a sale) | Quantity |
  | Note a refund | Record a refund |
  | Heard of you from | Source |
  | Place · Places (an event) | Location · Capacity |
  | Make it online | Add a video link |
  | Get started. (sign-in page) | Sign in or create an account |
  | Timezone | Time zone |
  | at once (straight away) | right away |
  | your Members list | your list |
  | INR, USD (a sentence) | Indian rupees (₹), US dollars ($) |
  | repeating membership | recurring membership |
  | seat, place (a plan's limit) | counts towards your plan's member limit |

  Kept as they are: Payment due, Overdue, Active, Paid, Frozen, Ended, Your list, In the app,
  Staff, Past members, Card on file, and every page's name in the menu.
- **Every fitness business.** The product is "KWAZO console", never "gym console". Every word
  naming the business, its people or its staff comes from `orgWords` (§17.10 rule 13): a search
  box in a studio reads "Search clients, pages or actions". A sentence the console writes
  itself says "business" where it cannot name the kind.
- **Fewer words at first glance.** A sentence that tells staff what to do stays in view. A
  sentence that explains how a figure is worked out sits one press away, word for word as it
  is today. Empty figures with the same reason share one line. A warning about people or
  money is never folded.
- **What does not change** (§17.10 rule 14, amended). Every button and what it does, every
  field, message and question, who can see and do what, and every rule and number the app
  works out stay. Nothing is taken away. What the app already knows may be shown in a new place
  where it helps (a count in the menu, the strip under a name, a line on Payments overview),
  and three things are new: search, the counts' route, and Payments overview.
- **A phone and every screen shape.** Each job draws its pages on a phone too and walks them
  at the shapes of `rulings/2026-11-16-v1-a.md`.

### 17.12 The new look (Kd, 2026-12-27, *"EXCELLENT DESIGN"*; built by 33b, 2026-12-28)

The picture: `docs/design/console-sweep/approved-look.html`. The pieces, working: `/console-kit` on a local copy. Where
this differs from §17.11, this stands: it replaces "the rest are outlined" and "the normal state is plain words". Layout,
words, buttons, permissions and Inter are §17.11's; still flat colour, no gradient, no glow.

- **Boxes** are told apart by a soft fill, never an outline: 22 px corners, 14 to 18 inside one. An input, a tick and
  the one chosen keep an edge of 3 to 1.
- **Buttons.** 44 px, the page's main one 48, never under 36 on a crowded line. One orange a box, a second one pale
  orange, the rest a soft grey fill (a shade further off on a grey or coloured box, `--btn-in`). Red (`c-btn-d`, or
  `c-btn-away` for a small one) only for what ends or removes something kept; taking a line off a form not yet saved, or
  undoing, is grey. A button dips a little when pressed, and a press at its very edge still counts; only what is itself pressed dips, never
  a chip that holds buttons.
- **Each part of the menu has its colour** (`c-part-…`): Overview orange, Today amber, People blue, Money green,
  Community violet, Manage pink. It colours the group's heading, its lit line, its page's small label, its icons' tiles
  and its empty pages. Orange stays the main button's.
- **A person's initials** keep one of six soft colours, worked out from the name (`personTone.js`), so it is the same on
  every page and device and nothing is stored.
- **A status is a pill, and always its word** (`StatusPill`): green Active, Paid, Joined; amber Payment due; red Overdue;
  blue Frozen, New; violet On trial, each with a dot; grey Ended, Cancelled, Contacted, Lost, Not in the app and pale
  orange Not started, with none. **Only a status the app itself gives has a colour**: the business's own words from its
  file ("Active" beside "Defaulter") are plain pills, one for each word, since the app cannot know what they mean.
  `statusWords.render.test.jsx` holds this, that no status is told by colour alone, and that each reads at 7 to 1 in both looks.
- **An empty page** has a picture in its part's colour and its plain line (`EmptyPage`); its button is the page's own.
- **What cannot be pressed just now** turns the "off" colour (4.5 to 1), never a whole line faded.
- **One slim round scroll bar**, wider under the mouse; Your website's two long panes keep their wide one.
- **The new controls**: `PickList` (chips when four or fewer; `PickField` with its label; a unit beside a number stays a
  list), `ChoiceCards`, `TickLine`, `TickBox`, `CountInput`, `AmountInput`, `DatePick` and `TimePick`. Each sends the
  value the browser's own control sent, and works by keys. In Windows high contrast, which drops every fill, the one
  chosen has the system's own edge. On every page since 33c-ii: no console file may draw a browser's own
  (`consoleCss.test.js`).
- **The ways to pay** (`PayWays`, 33c-ii) are buttons all in sight, wherever a payment, a refund or a charge asks. In a box
  each keeps its place: one that comes while the box is open goes after the others and takes no press for its first
  second, and one that goes away stays, switched off, and is no longer the one chosen, even if it comes back. The same for a
  saved card that another has replaced, and for a Terminal picked and since unpaired: staff choose again
  (`payFormView.js`). On Sell they are one line, Terminal first. Enter on a way, a chip or a card chooses it, the one already
  marked too, and never sends the form.
- **What opens is seen whole** (33c-i): a list opens where it has room, a calendar keeps seven days of 44 px and moves left
  only to stay inside its box, and a box, a question or a row just added comes into sight clear of a pinned bar
  (`floating.js`, `intoView.js`).
- **The keys keep their place** (33c-i): an arrow key picks every number it passes, so only a mouse or a thumb closes the time
  box by completing a time, and the keys end with Done or Escape; a day picked, cleared or left with Escape puts the keys
  back on the date, and the time box opens with them on the hour that is picked.
- **A time zone** reads as a place and its hours from GMT, "India · GMT+5:30" (`timeZoneWords.js`, `ZonePick`, `ZoneNow`), and is
  saved as the same code. A new business gets its country's where the country has one main zone; the United States, Canada
  and Australia take the computer's own if it is one of theirs, or ask. Never worked out from the city's name.

### 17.13 The frame every page shares (33d-i, 2026-12-29)

Measured at 1366 × 609, a laptop's window with the browser's own bars. Where this differs from §17.5, §17.10 and §17.11, this
stands.

- **The menu.** A line is 32 px and a heading 26 with a mouse, 44 on touch. **Settings is at the foot**, above the person's
  name, always in sight; on a phone it stays under Manage in More. While the list is longer than its window a strip under it
  names the parts further down ("Money, Community, Manage"; past three, "People, Money and more"), and a press goes on; at the end it is gone and its room stays
  empty, so nothing moves under the finger. It is for the mouse and the thumb: the keys bring each line into sight by
  themselves. At 1920 × 950 the whole menu shows.
- **The collapsed menu.** Pressing the business's name at the top of the menu, or its two arrows, collapses the menu, and
  pressing it again opens it. Collapsed it is one column 72 px wide with everything centred on the same line: each page its
  picture, its name beside the pointer or the keys (`RailTip`), what waits on the picture's corner, and a thin line where a
  group's heading was; every page shows, folded or not. On a tablet's width, or where nothing can point (touch), it is 112
  px and each name is under its picture. A tablet held upright (768 to 1023 wide, 600 tall or more) opens collapsed and
  anything wider opens whole; this device keeps a change for each of the two by itself (`slimMenu.js`). Your organisations
  is under the person's name at the foot.
- **Edges.** In the open menu every line, the strip, Settings and the person's name start and end at the same place, and the
  scroll bar keeps to the menu's own edge.
- **A window under 600 tall**: the whole menu scrolls and its foot stays over it.
- **A notice above the page** is one line on a computer, its button and its close on the same line. Its words are 128 letters
  or fewer beside a button and 145 without one, which `planNotices.render.test.jsx` holds.
- **Who sees a plan's notice** (it replaces who §4.2 implies): the days left of a trial and how full the plan is (Members' "35 of 100
  members" too) show only to whoever manages the plan. A failed or overdue payment, a full plan, and an ended trial or plan show to all staff.
- **A page's title block**: the small label, then the title with its one line beside it, or under it where there is no room.
- **On a phone the business's name** still opens Your organisations, with an arrow pointing on; the two arrows of a list are
  only for what opens a list there.
- **Settings' list** is as tall as the window below it (`fitWindow.js`).
- **The plan box** shows its sizes in two columns where there is room, and its foot says "More plans below" while one is under it.
- **A panel is titled with its button's words, and its second button is "Cancel"**; one that only shows or lists keeps
  "Close". Taking away a time slot or a session is named whole, "Cancel time slot", so the two are never confused.

### 17.14 Lists as lines, and the weeks (33d-ii, 2026-12-29)

Where this differs from §13.3, §13.5, §17.5 and §18, this stands. Nothing a card had is gone: it is on its line, or inside it.

- **A line that opens** (`OpenLine`, `useOpenLines`): a class, a membership. Pressing anywhere on it opens it in place; its name is the
  button the keys use, and a button on the line keeps its own press. What needs somebody (a class with no time slots, an online class with
  no link, a membership's people to give it to, a question just asked) shows while it is closed. A list of one starts open.
- **A search box** over a list of lines past ten (`LineSearch`, `lineMatches.js`): every word typed is somewhere on the line, in its
  description or its coach. It asks the server nothing.
- **Classes.** A class's line has its colour, name, how many time slots it has and its next day; opened, everything its card had. One just
  added or restored is open and says to add its time slots. With no tab in the address the page opens on **Calendar** once a class has a
  day it can show, else on Classes, decided once a visit (`openingView`); `?view=list` and `?view=week` are the two tabs. A class whose time
  slots all start later than the Calendar shows says "Starts 8 Apr 2027" on its line. "Archive this class?" stays in sight while the line
  is closed; a time slot's own question is inside, and the closed line says it waits.
- **The Calendar.** Its two steps are "Previous week" and "Next week" in words. A week with nothing on it has "Next class: Mon 4 Jan", which
  opens that week: the first day after it with a class still to come, inside the weeks the page can show (`nextClassDay`).
- **Every week starts on Monday**, Personal training's too: the server moves the day asked for back to its Monday. Nothing on a day gone by,
  or past the last bookable day, is free.
- **Memberships.** A membership's line has its name, kind, where it is sold, price, Edit and Archive; opened, the rest.
- **Members.** Each person's line is shorter, their membership's words side by side; the quick filters are one line that slides on a phone;
  Load more is a full-size button in the middle beside "Showing 100 of 183".
- **Memberships the list says people have, not on their pages yet** (`toGiveLines`): a line above Members' list for each, with "Give them
  Monthly", until everybody who can be given it has it; past three, the rest in one line. Names on the list that are not set up have one line, at a business
  that has set some up; a name that is an archived membership's own (`archivedName`) is left out, and Memberships says "You archived
  Founders". Names that could not be read are said as that on Memberships, with Try again, never as nothing to set up. The bell counts the same people (`membershipsToGive`). Both count only whom the box would give it to today
  (`toGive`, by `linkHeldMembership`, the box's own rule), so neither ever names somebody who has it.
- **A side panel's** "You have changes that aren't saved." wraps beside its buttons, never under them.

### 17.15 A person's page (33e, 2026-12-30)

Where this differs from §17.11 ("A member's page") and §14.2, this stands. Nothing is gone from the page, and what a payment records
or a signature keeps is unchanged.

- **Two columns, not three**, where the page is 700 px wide or more: contact details, tags, notes, payer, card on file and fitness plans
  on the left (360 px from 960 px); memberships, bills and purchases on the right. One column on a phone. Every button is 44 px or more,
  and Cancel membership stands beside the others.
- **Contact details**: each value under its label. An email address goes on to the next line only at its @ or a dot. A phone number is on
  one line, a space drawn between its groups, never typed: copied, it is the number as it is kept, so a search finds it
  (`contactParts.js`).
- **Record payment opens where it was pressed**: under the strip below their name (whose own button waits while it is open), or inside the
  bill or fee it is for. Its Record payment and Cancel are held in sight, with what stops it ("Choose a payment method.", a card
  declined) right over them; a line the form adds (which Terminal, the card that is charged) is brought clear of them. What it did, or why it was refused, is said in that place until
  something else is done; Cancel gives the keys back to the button pressed.
- **Two or more memberships, earlier ones counted, are each a box of their own** (Kd, 2026-12-30), 16 px apart like the page's other boxes, under a box
  with "Memberships" and Add membership; the bills say whose they are ("Bills for Weekly"). One is one box. **The name is the largest thing in it**
  (Kd, 2026-12-30): 22 px, orange beside an orange badge, with nothing drawn behind it (`.c-held-top`); not orange for one that is over or a past member's.
- **Bills are a year of months** (33e-ii; Kd's yes to the drawing, `docs/design/console-sweep/bills-calendar.html`): twelve months, each
  with what its bill says; pressed, its bill opens under them with View receipt, More and Record payment. Arrows change the year; a dot
  on one is a bill that way still to be paid, and its name says "payment due". It opens on the bill to be paid, else the newest.
  - A bill stands in the month its days start in. A month's word is the bill's own ("Part refunded", "Chargeback lost"). With several
    (weekly) it is how many say the one to act on first: Overdue, Due, Refund pending, Chargeback lost, Refunded, Part refunded, Paid,
    Voided. **A month never says Paid while a bill in it is owed**, and a part-paid bill says Due or Overdue. One rule for the bill and
    its month (`billReads`, `billMonths` in `packages/shared/src/memberBillRules.ts`), worked out by the server from every bill.
  - Several in a month are lines, one open at a time. A bill whose box is open stays, whatever month is pressed. When its payment is
    saved, or refused for good, the bill's own month is on view again with what happened said on the bill.
  - Billed once a year or longer, or only once: a short list, no months (`billedOnceAYear`).
  - Record payment is on the page whatever month is on view: in the bill to be paid, or below when that bill is not on view.
  - A chargeback, or a refund to the card with no answer, on a bill whose month says Paid is said in a line with View bill
    (`paymentAsks`), and Overview's Chargebacks opens the page on that bill, as Failed payments, Refunds to review and Payments to
    review do on theirs.
  - The page is sent every month, the newest 12 bills and any bill that still needs something. An older year is read when it is opened:
    `GET …/memberships/:membershipId/bills?year=2026`, or `?paymentId=` for the year holding one payment, for staff who may record
    payments only. While it loads it says "Loading bills…"; a read that fails says so, with Try again. A year read
    before the page's newest answer is only drawn, while it is read again: what is still to be done is never taken from it.
- "Show older notes" has "Show fewer notes" beside it. What opens closes again.
- **Where else they can sign** is said beside Sign waiver and Sign agreement, in the strip, on the membership's own line and on the page that
  opens after Add membership: "They can sign it here, or in the app.", or "… in the app when they join." for somebody not in it yet.
  For the agreement it is the server's answer (`agreementInApp`, by `ownRecord`'s rule): under 18, paid for by somebody else, or two
  accounts on one record sign only at the front desk, and the page then says nothing about the app, nor why. It is read again when
  their payer or details are saved, on this screen or another, and when they join or leave the app.
- **The notices over the Members list** ("1 membership can be renewed", "Review them") are one box: the first, and "Show all 5 notices" at its
  end, which opens the rest inside the box, scrolling past 45 % of the window's height, and closes them again. The one about the list as it
  is filtered now stays drawn. Every notice keeps its words and its button.
- **A page handed to the member to sign** (`SignPage`, a waiver or a membership agreement): the whole window, with only the paper, who
  signs, their name, the tick and the buttons. The console behind it is hidden whole (`data-signing`), not only covered: no menu, notes,
  bills or names, by eye, by the keys, by the browser's Find or by a screen reader. Escape does nothing. The
  browser's first Back leaves it open; a second in a row, or a reload, would leave the app, and there the browser asks first (a page
  cannot hold those itself; a sign-in that has ended leaves without asking). It stays up whatever changes meanwhile: a membership
  cancelled on another screen while its agreement is being signed. "Still there?" on a shared computer is the one box over it. Signed, it says "Thank you. The waiver is signed. Please hand this screen back.", and **Done**, at the other end from where Sign
  was, brings the console back. An agreement opened by itself after Add membership says "Membership added." first.
- **"Member added. Add their membership now."** goes once they have a membership.
- **Attendance**: the box is "Check someone in"; its day's line runs under both fields, so the people found stand higher, each with a
  full-size Check in.

### 17.16 The words, and one way to write a day and a time (33f-i, 2026-12-30)

The words are the table in §17.11, which gains this job's lines. `standardWords.test.js` holds the table's old words that have no
other use and fails when one comes back, or when "organisation" is in anything a person reads. The legal documents keep their own words. No feature, button, field or permission changed.

- **A day** is written "3 Jan 2027" on every console page, and "3 Jan" where the year is this one. **A time** follows the business's own
  choice in Settings, Opening hours: "18:00" or "6:00 PM", never "6:00 pm"; a start and an end have a space each side of the dash. Both come
  from `apps/web/src/utils/dayAndTime.js`, never from the browser's language. A page under a business reads its time zone and clock from
  `businessClock.js`, so an instant is read on the business's clock and not on the computer's. `daysAndTimes.test.js` holds midnight,
  noon and late evening in both clocks and several time zones, and fails when a page writes a day or a time without naming the time
  zone. Read on the reader's own clock instead: the plan the business pays KWAZO for (its trial's end, its dates and deadlines, for
  whoever pays, in the 12 or 24 hours the business chose); a join code's end date, picked on that computer and saved as the end of
  that day there; and a staff invitation as the invited person reads it, before the business is open to them. Overview's heading
  keeps its weekday, and a message or an email to a member
  keeps its long date, as does a Refer a friend gift ("until 31 December 2026"), whose sentence the member and the friend read too.
- **Money in a sentence** is named by the business's own country: "New prices are in US dollars ($)."
- **A count says who it counts**: "183 members on your list", "35 of 100 members in the app".
- **A menu line** shows its page's one-line description when it is pointed at, the words search already shows, and screen readers read it.
- **Not done there:** Settings' own sections said "members" to a business whose people are "clients" until 33f-ii (§17.17).

### 17.17 The missing next steps (33f-ii, 2026-12-31)

Where this differs from §17.11, §16.10 or the website builder's sections, this stands. No feature, button, field, route or permission is gone.

- **Every sentence of the console is in the business's own word.** It is written once, for members, and goes through `say`
  (`apps/web/src/utils/ownWords.js`), as a translation library's `t` does; the shell says whose words they are. A gym, a CrossFit box
  and a yoga studio read "members"; a studio, a Pilates studio, a trainer and a clinic read "clients". What is put into a sentence (a
  name, a membership called "Member Gold") is never changed; "staff member" stays, and so does "the member app", the app's name.
  A server's reply is already put together and may hold such a name, so only the phrases the server is known to use are changed in
  it (`sayReply`), a permission's name among them as Settings shows it; `ownWords.replies.test.js` reads the server's own sentences
  and fails on one it does not know. `ownWords.guard.test.js` fails on a console sentence, or one kept in the shared package, that says
  "member" without `say`. A CSV file's column names, the public website's ready-made words, the legal documents and the member app keep theirs.
- **The website builder's questions can be left and come back to.** Leaving with answers not saved offers Save for later (Save changes
  where the website is live), Leave without saving, and Stay. Save for later keeps the answers with the website still not online, and never
  puts one online; the same computer opens it again on the question it was left on. The browser's Back asks the same.
- **Only Publish and Take offline change whether visitors see the website.** Any other save says what it was when that window read it
  (`shownWas`), and the server refuses it where somebody has published or taken it offline since, saving nothing and saying which
  happened. What was typed stays on the page, what that window never changed is read again, and the button becomes the one that fits.
- **Automatic messages is a list.** Each message is one line: its name, when it is sent, and its switch. A press opens it under the line. A
  problem in a closed message is said on its line.
- **What opens closes again.** A list's View all becomes View fewer in the same place, and the button stays where it was pressed
  (`ViewAll.jsx`, `heldPress`). What was typed in a row that is put away is still there when it is opened again.
- **Personal training's first step** leads with Add a trainer, with the only staff member already picked; Invite staff is beside it.
- **A person's page closes from the menu.** A press on the lit menu line under it goes back to the list, and asks first over a change not saved.
  A note typed and not saved is asked about on every way out: that line, its own way back, the browser's Back, a link, and another
  person, Add, a tab or a search opened on the Members page itself. View all in Members, pressed in search, closes the person and shows the list.
- **Failed payments in a country with no card payments** says "Card and UPI payments are coming soon." (India) or the same without UPI, with no
  button to connect Square; with no country chosen, its button opens the country's own box.
- **Staff who cannot open the member list** read who their Members page counts: "Members who use the app", "3 members in the app", and that
  those who haven't joined the app aren't listed there.

### 17.18 Getting in and out (33g, 2027-01-01)

Where this differs from §17.5 or §17.11, this stands. No feature, button, field, route or permission is gone.

- **One business opens by itself.** Somebody who owns or works for exactly one business goes straight to its Overview after signing in, by
  the emailed code, by Google, or by opening the site's own address while still signed in. Two or more: Your businesses. None: Create your
  business. A business they are only a member of does not count. The one business they have, closed by KWAZO, opens the page that says why.
- **What goes first.** A console page they were opening when asked to sign in still opens. A staff invitation they have not answered is shown
  first, on Your businesses; one they said No thanks to holds nobody there.
- **Only signing in does this.** Your businesses stays under the person's name, and in More on a phone, for everybody, with Create another on it;
  pressed there it always shows the list. Once the list has been shown nothing moves by itself, on Back and after a reload too.
- **Whose business it is** is asked of the server again at each sign-in, never taken from what the page kept of the last visit or the last person.
  Where their businesses cannot be read, or have not answered in 8 seconds, the page says so with Try again, and nothing opens until it is
  pressed or the page is opened again; where the invitations cannot be, the list opens.
- **A sign-out the server has not heard** (no connection, or the page closed meanwhile). The browser may still hold that person's sign-in, so it
  is kept in the browser that a sign-out is owed: every page loaded after that asks for it again first and opens nobody's account. The
  sign-in page, the admin page and a check-in desk say "KWAZO couldn't finish signing out on this device. Check the internet connection, then
  press Try again." The next person can sign in meanwhile, which replaces the old sign-in; Continue with Google finishes the sign-out first.
  After a shared computer's own 30 minutes it is owed the same way, and the sign-in page says only why they were signed out.
- **Switch person asks.** At the top of the page, under the person's name, in More and in a phone's top bar it opens a box under itself (from the
  bottom on a phone): "Sign out so somebody else can sign in on this device?", with Sign out and Stay signed in. Escape or a press
  beside it closes it. A press in its first half second answers nothing, so a double press only asks. A page holding changes not saved
  asks about them after Sign out is pressed. Sign out itself does not ask.

## 18. Members, redesigned (5b-v)

Planned 2026-09-27 (RULINGS 2026-09-26, "Members is redesigned before anything more is built
on it"), after 5b-iii's click-through measured the same people in two tabs, 14 labels for
where someone stands with the app, 79 phrases in all, and buttons acting on people the screen
never named. The words and the layout are the planning terminal's judgement (CLAUDE.md §3,
§4 "Screens a new gym understands"); every feature Members had is kept (18.9). It is built in
the console's new look (§17), so it is also Members' restyle (ROADMAP R8, folded in).

**AMENDED 2026-09-28, after 5b-v-a-i merged (RULINGS 2026-09-28, three lines)** — where anything
below says otherwise, this wins:
- **The two tabs stay** ("Your list" · **In the app**, renamed from "Using the app"); 5b-v-a-ii
  is not built. Someone in the app who isn't on the list stays on the In the app tab with its
  amber "Not on your list" tag. Where 18.5 gives the bar to "Not on your list", 5b-v-b-ii gives
  it to the In the app tab.
- **The toolbar's Invite to app stays** and chooses by the Filter's words, as it did; the tick
  boxes, "Select all" and the bar come beside it, and the bar's Invite reaches only the people
  selected (5b-v-b-i). "Remove from app" in 18.5 and 18.6 is One Remove (2026-09-27): the bar's
  Remove moves each selected member to past members and ends their app, in 5b-v-b-ii.
- **Built in 5b-v-b-i:** a selection is the rows ticked (`kind: "ticked"`, at most 500 ids) or a
  "Select all" (`kind: "all"`: the list's filter and search, the count and a digest of exactly
  who, from `POST …/member-list/selection`). Invite's numbers, its page and the press, and
  `POST …/member-list/export.csv`, take it; a "Select all" whose filter now matches anyone else
  is refused with 409 `selection_changed` and the new count and digest, and nothing is done
  (`memberList/selection.ts`). The file is 5b-iii's (formula cells guarded, email and phone as
  checked, "Past member since" when past members are in it), named "Active members
  2026-09-28.csv" for a Select all and "Selected members …" for rows ticked.
- **Built in 5b-v-b-ii: Remove on the people selected.** The bar's **Remove** ("Remove from app"
  on Past members; "Remove" on the In the app tab, which now has tick boxes too, ticked one by
  one, at most 500) opens the box of 18.6: "You selected 4 members." · "4 will move to past
  members" and names · "2 will lose access to the app" and names · "3 won't change", a line per
  reason (Owner and staff keep the app · Keep the app: on your list with their own details ·
  Keep the app: they share an email with someone still on your list · Not in the app · No
  longer on your list) · the large-change tick (more than 10 and more than 10 % of the paid
  places, or of the list) · **Remove 4 members** (red). One rule decides it, for the box and the
  press (`memberList/removeSelected.ts`): a record's person loses the app when the record is
  certainly theirs (`whose.ts`), or when a family's shared email has EVERY one of its records
  ticked (whichever is theirs was ticked; at 20 or more records on one email, never); staff and
  complimentary places never. The press carries the box's digest; if anyone changed, nobody is
  removed and the answer is the new box (409 `remove_changed`); "These members were already
  removed" only while that earlier press's work still stands. Put back undoes each person.
  Routes: `POST …/member-list/selected/remove-preview`, `…/selected/remove`,
  `POST …/members/selected/remove-preview`, `…/members/selected/remove`; the presses have
  their own limit (30 an hour each, 120 from one address). The box says why only some lose
  the app ("Only people who use the app lose access. The other 1 doesn't use the app, so only
  their details move."), from the server's count of moving records nobody in the app uses;
  on In the app, someone NOT ticked whose record moves with a ticked person is named ("Keep
  the app: their record is the same as someone you selected…"). Also from Kd's click-through:
  on a computer the toolbar and the bar stay at the top of the screen as the list scrolls, and
  Back to top / Go to the bottom buttons sit at the bottom right. Cost at the ceiling (10,000
  on the list, 2,000 in the app; mains): the box for everyone 431–481 ms (a 1.09 MB reply of
  names), 500 ticked 62–74 ms; Remove 500 272–294 ms; removing 8,250 at once 2.0 s; answering
  nobody at most 47 ms throughout. A gym of 200: at most 291 ms, 17 ms.
- **The "plan was full" line says when, and how the plan stands now** (Kd, 2026-09-28): "Noah
  tried to join on 27 Sep, when your plan was full. 496 places are free now, so ask Noah to try
  again." · "… It's still full: upgrade your plan or remove a member who has left, then ask
  Noah to try again." · "… Your plan has free places now …" (no cap) · "… You have no active
  plan now, so nobody can join until you choose one." Never "all 500 places are in use".
- **Built in 5b-v-c: a person's page** in the new look, a side panel on a computer and the
  whole screen on a phone. One orange button by state (Invite to app · Send again · Invite
  again · Edit · Put back on your list); under More, Remove ("When they have left your
  gym", One Remove: the drawing's separate "Move to past members" and "Remove from app"
  items are gone) and Merge duplicate. **Invite to app asks first**: "Invite Ava Thompson to
  the app?" / "One email goes to … with a link to the app." · **Send invitation** · Cancel.
  A past member still in the app has the amber line with **Remove from app** on the page.
  Sections Contact · Membership · Custom fields · App. Someone in the app not on your list
  whose email a member on the list holds gets **Open their details** (the roster's
  `offList.sameEmailEntryId`, this gym's record only).
- **An import's "They've left" ends the person's app** in the same step (One Remove), each
  missing person marked by staff, the box naming who loses the app; Put back gives both back
  (5b-v-d; amends §9.2 principle 1).

**AMENDED 2026-09-28, the words** (Kd: *"use standard words this is not a school project … a
professional software will not have this kind thing"*). Plain, neutral product wording, as
email and gym software write it; where a quote below differs, these words win:
- **Invite:** "Invite members to the app"; "20 of 38 members will receive an invitation email ·
  18 not included" ("All 38 members will receive an invitation email"; "No members to invite ·
  38 not included", and then the Not included tab opens first); tabs **Recipients** · **Not
  included**; columns Name · Status · Membership · Email (or Reason); "Filtered by Status:
  Active"; reasons "No email address" (Add an email address to invite them.), "Under 18 (can
  be invited from 1 May 2030)" ("Under 16" where the business invites from 16, 14e-ii), "Already in the app", "Shares an email address with Arjun
  Shah, who is being invited", "Invitation sent · 22 Sep" (To resend, open their page.),
  "Email address bounces", "Shared email address (such as info@)", "Unsubscribed from your
  emails"; after Send, "20 invitations are being sent." and "Share the invitation".
- **A person's page:** "Remove Olivia Bennett?" / "They'll be moved to past members and lose
  access to your gym in the app. Their details are kept, and you can put them back at any
  time."; a past member, "Remove Grace Hall's app access?"; Not this person, "Remove du's app
  access?" with **Remove access**; notices "Member added.", "Changes saved.", "Moved to past
  members. Their details are kept.", "App access removed. …", "Restored to your member list.",
  "Invitation sent. It will arrive within a few minutes."; under the business's age, "This member
  is under 18. The app is for ages 18 and over, so they can't be invited yet." and "They can be invited from 14 March 2028, when they turn 18. If
  the date of birth is incorrect, select Edit to update it." (16 in both where the business
  invites from 16, 14e-ii)
- **Lines:** an invitation email that did not go, "Invitation not sent: …" (for example "…this
  member wasn't on your list when it was due. Invite them again."); a full plan, "Noah tried
  to join, but all 500 places on your plan are in use. Upgrade your plan or remove a member
  who has left, then ask Noah to try again."; a wrong address, "The recipient at … says they
  aren't Jacob. Confirm Jacob's email address."; a past member in the app, "Grace is a past
  member but still uses the app. Remove them if they've left."
- **The list and Import:** "3 need attention" and the Filter's **Needs attention**; "No members
  match."; "13 of 14 columns matched" and "Examples are from the first row of your file.";
  "03/04/2024 is read as 3 April 2024" with **Change to 4 March 2024**; "Added manually · 20
  Sep"; "Your file should include all current members, so members missing from it have
  usually left. Members added manually may not be in your export yet."

**AMENDED 2026-09-28, round one of 5b-v-a-i** (the review's six Highs; built in the same job,
and where anything below says otherwise, this wins):
- **A family's shared email the list can't place (row 1e).** Someone in the app who joined
  with no record, on an email (or phone) that several current records hold, under a name on
  none of them: every one of those rows reads **In the app** in amber with "Mum uses the app
  with the email address Leo Park and Maria Park share, so we can't tell which of them it is.
  Give each of them their own email address." (Needs attention). No record is theirs for
  certain (`membersAgainstList`'s `unsure`, `whose.ts`): Remove on either record leaves their
  app, Not {name}? is not offered and is refused, "Using the app" opens no record for them
  ("On your list as Leo Park or Maria Park") and its Remove ends their app only. Once one
  record holds the email, it is theirs.
- **A past record reads In the app only when it is certainly the person's** — the one they
  joined with, when no current record keeps them on the list (Remove's own rule). A past
  record whose email someone else in the app uses reads 1c ("Maria Park uses the app with
  this email address.") and nobody's app ends with it.
- **A removal is read only onto its own record.** Removing someone with a record keeps that
  record on the closed membership (`gym_members.removed_entry_id`, migration 0048); only that
  record reads "Removed from app · 28 Sep" (row 4) and counts under the Filter's Removed from
  app. Another record at the address reads "Someone using this email address was removed
  from the app · 28 Sep" (row 4b).
- **Not {name}? marks the address the account used as somebody else's**
  (`gym_invites.wrong_person_at`): its invitation stays stopped, nothing is sent to it again
  (Send again refused, `wrong_person`; Invite answers "already invited"), and the record reads
  **Not in the app** with "Someone else uses daniel@… Confirm Daniel's email address." in red
  (row 2) until its email is changed. The box: "du uses the app as Daniel Wu. If du isn't
  Daniel Wu, remove their access…".
- **Boxes name people:** Remove says whose app access ends ("…Ada L will lose access to your
  gym in the app.") and who keeps it ("Mum keeps app access: we can't tell whether they are Ada
  Lovelace."); "Using the app"'s Remove says "moved to past members" only when the server named
  the record it moves, else "Remove Tom Reed's app access?".
- **A stopped invitation offers Invite again, asked first** (RULINGS 2026-09-26), never Send
  again: "You removed Olivia Bennett from the app on 26 September 2026. They'll get one
  invitation email at …". 1c and 1d leave the Filter's Not invited yet (Invite can't reach
  them). Invite's page continues after the last person shown (a keyset on the list's order),
  and each person shows once. "Using the app"'s search finds the list's name of any current
  record on a person's proved email or stated phone. Studio and trainer words: the new
  sentences say "this person" or the organisation's own word ("Past client since").

**AMENDED 2026-09-27, at 5b-v-a-i's click-through (RULINGS 2026-09-27).** Kd: *"clean like the
leads … i dont want thing to be deleted … just fix the vague invite and delete list delete
app confusion"*. Built in 5b-v-a-i, and where this section says otherwise, this wins:
- **Laid out as Leads is.** One tag per row: the App word (18.4), amber or red with a ⚠ when
  something needs checking, the sentence on the person's page (and on hover). Check these is
  one quiet "⚠ 4 need checking" link beside the count, not a box. No button inside a row:
  "Using the app" rows are a name, "In the app since 7 Sep 2026" and one tag (Complimentary ·
  Not on your list); the row opens the person's panel (as a lead's),
  which holds Add to your list / Put back on your list and Remove. "Using the app" has
  "Search by name" (the name they signed up with, and the list's name for staff who see the
  list; never by email) with the count beside it.
- **One Remove** (both doors: a member's page, and a person in the app). Removing someone on
  the list moves their record to past members AND ends their app in one transaction
  (`memberList/oneRemove.ts`), their place freed; only the people whose record it certainly
  is (`memberList/whose.ts`), never a household member on their own record, never someone on
  a family's shared email the list can't place, never staff or a complimentary place. **Put
  back undoes both** (RULINGS 2026-09-27; this line said the opposite until round one): the
  record comes back, and so does the app of whoever staff removed WITH it
  (`gym_members.removed_entry_id`), when the plan has a place for every one of them —
  otherwise the notice says there was no free place, and the page offers Invite again. The
  box: "Remove Olivia Bennett?" /
  "They move to past members and can't use the app with your gym any more. Their details are
  kept, and Put back brings them back." Someone in the app not on the list: "Remove Nia Cole
  from the app? They can't use the app with your gym any more, and they keep their own
  workouts." A role with the list's tick but not `members.remove` is refused on a record
  whose person is in the app, and the reverse ("…your role can't…").
- **Invite is a page, laid out as the list is** (Kd's second click-through: *"it should show
  like a normal dashboard just like your list … showing every details and reason that is
  understandable by human"*, and "Everyone on your list" over "Invite 20" read as a
  contradiction). One line whose numbers add up: "20 of the 38 members on your list will get
  an email invitation. 18 won't." ("…the 30 members you chose…" when words are ticked, with
  "You chose: Status: Active" under it). Two tabs, **Will get an email 20 · Won't get one
  18**, each a table of Name · Status · Membership · The email goes to (or Why they won't get
  one), a hundred at a time with Load more; a row opens the person's page over Invite's.
  Each reason in the words the person's own row uses, and what to do: "No email address ·
  Add one on their page to invite them", "Under 18 · can be invited from 1 May 2030",
  "Already in the app", "Maria Park uses the app with this email.", "Same email as Arjun
  Shah, who gets this invitation", "Invitation sent · 22 Sep · To send it again, open their
  page.", "Removed from app · 26 Sep", "Unsubscribed from your emails", "A shared address,
  such as info@". `GET …/member-list/invites/people?group=reach|left_out&cursor=` is worked
  out by the walk that makes the count and the press (`invites/people.ts`), so the page and
  the Send button cannot disagree. The tick reads "These are Iron House Gym's members, and I
  have permission to email them." Selecting people by hand stays 5b-v-b.
- **Built at the second click-through too** (RULINGS 2026-09-27): an import's "aren't in
  this file" people are shown at once, each with what the list says of them today —
  "Cancelled · Gold · Ended 31 Aug · Unpaid", "Uses the app", "Added by hand · 20 Sep" — and
  "Your file should hold everyone who is a member today, so people missing from it have
  usually left. Anyone added by hand may simply not be in the system you exported from yet."
  A date column's own proof (a day over 12) beats a switch remembered from an earlier file;
  where nothing in the file settles it the line reads "We read 03/04/2024 as 3 April 2024"
  with **Read as 4 March 2024 instead**, which also puts it back; "We understood 13 of your
  14 columns", its examples "from the first row of your file". The Filter's App choices add
  **Not invited yet** and **Removed from app**. An under-18's page adds "They can be invited
  from 14 March 2028, when they turn 18. If the date of birth is wrong, press Edit to change
  it."; a full plan's line adds "Free a place — a bigger plan, or remove someone who has left
  — then ask Noah to tap Join again."
- **One page for one person.** In "Using the app", somebody with a record of their own
  opens the same page as on "Your list" (the current record §9.7 matches them to, else the
  past record they joined with; never a past record found only by a shared email, which can
  be a relative's); the rest keep their panel. A past member still in the app (a whole-list
  import never ends anybody's app) has **Remove** there: "Remove Grace Hall from the app?
  They're already a past member. This ends their app with your gym, and they keep their own
  workouts." Remove's box says the app ends only when Remove's own rule says it will
  (`removeEndsApp`).
- **The email on the list is the link; names are never compared (RULINGS 2026-09-28).** Kd:
  *"daniel wu enter the name as du , but the email is correct , now how on earth gym staff
  will know du is daniel wu"*. As GymMaster, Gym Insight and Gymdesk do (their help pages,
  read that day: the app finds the member's account by the email on file; GymMaster's "member
  must have correct email to login; this is their username"), the person who proves the
  email on a record is that record's person, whatever name they give the app. So there is no
  "Signed up in the app as … Check this is them" any more, on a row, a page or the roster
  (it amends 2026-09-23 (A)). A person's page lists who uses the app with it under the name
  they gave the app ("du joined 7 September 2026"), with **Not Daniel Wu?** beside each for
  staff who know it is somebody else — a relative on a family address, a stranger at a
  mistyped one. It asks first ("du isn't Daniel Wu? du signed up in the app with the email
  address on Daniel Wu's record. They lose the app with your gym. Daniel Wu stays on your
  list: check their email address, change it with Edit, then invite them again.") and takes
  out that one account: the record stays, the address that account signed in with is marked
  as somebody else's (its invitation stopped for good; round one, AMENDED above), and it needs
  the `members.remove` tick. Never offered for a family's shared email the list can't place. "Using the app" shows "On your list as Daniel Wu" beside
  the name they gave the app, and marks nothing. A stranger at a mistyped address is stopped
  where they can be — the invitation's own "It's not me" — which reaches the list as "Whoever
  gets email at … says they aren't Daniel". No join codes: a code tells nobody who someone is
  (staff would see "du" waiting all the same), where a proved email ties them to a record.
- **An invitation whose email never went is not "Invited"** (Kd: *"Not sent: this address
  was no longer on your list … what is trying to say?"*): it reads **Not in the app**, amber,
  with the reason in words that say the email was not sent, and what to press ("The
  invitation email wasn't sent: this person wasn't on your list when it was due to go. Press
  Invite to send it now."), and counts under Not invited yet; an email that went and bounced
  stays **Invited** · "This email bounced…". (The line Kd saw was false: a test run's sender,
  sharing the local database, had skipped his local gym's waiting invitations under its own
  address key. A test's sender now touches only its own gyms, `gymIds`, as the sweeps do.)

### 18.1 The drawings

`docs/design/console/pages/`, the §17.1 format (dark; `t-light` for the light look), 17 files
that replace Members' drawings of 2026-09-26 (`MembersApp`, the "Using the app" tab, is gone):

| File | What it shows |
|---|---|
| `MembersList` | The one list: every App word on a row, the "Check these" box, search, Filter, the count |
| `MembersSelected` | Everyone on the page selected: the action bar and "Select all 312 members" |
| `MembersInvite` · `MembersRemove` | The two boxes that name who changes and who doesn't |
| `MembersNotOnList` | People in the app who aren't on your list, and the "Owner and staff" box |
| `MembersPast` | Past members, two selected |
| `MembersFilter` · `MembersFilterPhone` | The Filter, in the middle on a computer, from the bottom on a phone |
| `MemberPerson` · `MemberPersonPhone` | A member's page: in the app with More open; not invited, asking before the invitation |
| `MemberPast` · `MemberAppOnly` | A past member still in the app; someone in the app who isn't on your list |
| `MembersImport` | Review, with "who has left" marked person by person (5b-iii-b) |
| `MembersPhone` · `MembersPhoneSelected` | The list on a phone; three selected with the bar at the bottom |
| `MembersTrainer` · `MembersEmpty` | What a trainer sees; a new gym with no list yet |

The drawings' words are the words to build. Where a drawing and this section differ, this
section wins and the drawing is corrected in the same job.

### 18.2 The page

- **Title** "Members" ("Clients" for a studio or trainer, `orgWords`), and under it the gym's
  name and the plan meter: "146 of 500 members in the app" (paid places, as the meter counts
  today; amber at 90 %, and "your gym is full, so nobody else can join yet" with **Change
  size** for `billing.manage`, as today). **Import** (outlined) and **Add member** (orange)
  top right; on a phone under the title.
- **Check these** (amber box, only when a line has a number): "1 invitation reached the wrong
  person · See who" (App filter: Wrong email) and "3 people use the app but aren't on your
  list · See who" (Show: Not on your list). 5b-iv adds its "2 people may be on your list
  twice · Review" line here. It replaces today's "Not me" box and the group rows.
- **Search** ("Search by name, email, phone or member number"), **Filter**, and the count on the
  right ("312 members", "118 members match", "40 past members", "3 people").
- **One list.** Rows are the gym's members; each person appears once. Columns: tick box ·
  Name (email, else phone) · Status · Membership · Renews or ends ("Renews 3 Oct", "Ends 30
  Sep", "Ended 31 Aug" once past) · Payment · App · ›. A row opens the person (18.7). On a
  phone each row is a card with the tick box on the left and "Active · Gold · Renews 3 Oct ·
  Paid" as one line. *(23a-i, 2026-10-07: for somebody who holds a membership in the app
  those four say what it says, "Active · Gold Monthly +1 · Renews 6 Nov · Payment due", and
  the Filter reads the same; Payment is one of Payment due · Not due yet · Paid · Free;
  §13.2 has the rule.)*
- **Show** (in the Filter, one choice): **Members** (the list, the default) · **Past members** ·
  **Not on your list** — people in the app with no current member at their details (paid
  places, amber, with the reason and the fix on the row: "Moved to past members on 3 Sep" +
  **Put back on your list**, "Was on an earlier list" or "Not on any list you imported" + **Add
  to your list**, and "Arjun Shah on your list has the same email"). Owner and staff in the app
  who aren't on the list sit below in their own box, "Owner and staff in the app · 1", "They
  use the app free and don't need to be on your list.", tagged **Complimentary**, and are not
  counted as "Not on your list".
- **The "Using the app" tab is gone.** A person in the app who is on the list is their member
  row; one who isn't is under Not on your list. A trainer (no `members.confirm`) sees one list
  of the people in the app (`MembersTrainer`: name, "In the app since", Complimentary), with
  no tick boxes and no list details, as the roster shows them today.
- **A gym with no list yet**: "Your list is empty" / "Import your members from a spreadsheet,
  or add them one at a time." with **Import members** and **Add member**, and below it
  "Already in the app · 3" (today's roster).
- "Waiting to join" (join-code requests) stays above the list, restyled, until 3c switches it
  off. Every state a read-only gym has today stays (18.9).

### 18.3 One name for one thing

| The thing | The word on every screen | Never |
|---|---|---|
| A person on the gym's list | member (client for a studio or trainer) | record, entry, person on your list |
| Someone the gym took off its list | past member · "Past member since 3 Sep 2026" | former, removed from list, taken off |
| Taking someone off | **Move to past members** | Remove from list, Take off the list |
| Bringing them back | **Put back on your list** | Put back, Put back on list, restore |
| Deleting a past member | **Delete for good** | erase |
| One person twice | **Merge duplicate** | join records |
| Using the member app through the gym | **In the app** · "In the app since 12 Aug 2026" | Uses the app, Joined, Using the app |
| Emailing the link | **Invite to app**; the email is an invitation | Send invites, Invite N members |
| Ending someone's app use | **Remove from app** · "Removed from app · 26 Sep" | Remove, Remove all, Invitation stopped |
| In the app, no member at their details | **Not on your list** | unlisted, no longer listed, never listed |
| Adding such a person | **Add to your list** | Put on the list, Add to list |
| Owner or staff in the app free | **Complimentary** | free seat |
| The gym's own extra columns | **Custom fields** | extra fields, own columns |
| The gym's three kinds of word | **Status · Membership · Payment status** | Payment (as a heading) |
| People ticked | "3 selected" · **Select all 312 members** · **Clear** | ticked, chosen |
| The file | **Download CSV** | Export |

"Selected", the banner and the tick box at the top left are Gmail's and HubSpot's own
wording (18.12); "Download" is Glofox's and TeamUp's.

### 18.4 The App word — ONE function, one table test

**AMENDED 2026-09-27, at 5b-v-a-i's click-through** (Kd: *"confusing list with too many
information"*; RULINGS 2026-09-27). The ten rows below are now the REASONS `appReason` finds,
first match wins, exactly as the table says. A screen shows **three words**: **In the app**
(rows 1, 1b) · **Invited** (3 waiting, 8 didn't arrive, 9) · **Not in the app** (1c, 1d, 2, 4,
5, 6, 7, 10), and the reason as the one line under it: a red or amber line (1 two people on one row,
two people, 1b, 2, 3, 8) asks staff to check something and is shown on the list under the
row; every other line only explains ("Invitation sent · 22 Sep", "Removed from app · 26 Sep",
"Left the app", "Declined the invitation", "Unsubscribed from your emails", "Not invited yet",
"No email address", "Under 18" or "Under 16" (14e-ii), "Maria Park uses the app with this email.") and is shown on
the person's own page only. The Filter's App choices are **In the app · Invited · Not in the
app · Needs checking** (everyone with a red or amber line), and Check these reads "3 members
need checking · See who" (Needs checking). Every product read that day shows about this
much: TeamUp one "Unclaimed" pill, Trainerize a "Pending" folder.

Every member row, the person's page, the Filter's App chips and their counts read ONE pure
function on the server (it decides something about a person, so CLAUDE.md §4's table test,
with cases from real invitation histories, including states the table has never seen, which
must come out as a word and never throw). First match wins:

| # | When | Word (colour) | Second line |
|---|---|---|---|
| 1 | A current member row reaches someone in the app (§9.7's one-row-per-person match) | **In the app** (green) | Two people in the app on one row: "Maria Park and Leo Park use the app with these details." (amber). Names are never compared (AMENDED 2026-09-28). |
| 1b | A past member row whose person is still in the app | **In the app** (amber) | "Grace still uses the app through your gym. Remove them from the app if they've left." |
| 1c | Nobody in the app on this row, but someone in the app with this row's email is matched to another row (a household) | **Not invited** (grey) | "Maria Park uses the app with this email." (the other row's name) |
| 1d | A current row with an email whose date of birth makes them under the business's age by the gym's day (18, or 16 by its country, 14e-ii) | **Not invited** (grey) | "Under 18" or "Under 16" — whatever the address's invitation says: Invite never reaches them, so it was a parent's or came before the date was corrected |
| 2 | Invitation declined as "Not me" | **Wrong email** (red) | "Whoever gets email at {email} says they aren't {first name}. Check the address with {first name}." |
| 3 | Invitation waiting for a place | **Waiting for a place** (amber) | "{First name} tapped Join, but all {cap} places in your plan are taken." |
| 4 | Invitation stopped with a removed date | **Removed from app · 26 Sep** (grey) | — |
| 5 | Invitation accepted, not in the app now, no removed date | **Left the app** (grey) | — |
| 6 | The person unsubscribed, or marked an invitation as spam | **Unsubscribed** (grey) | spam only: "Marked your invitation as spam." |
| 7 | Declined | **Declined** (grey) | — |
| 8 | Email bounced, failed or refused, or not sent for an address, delivery or gym reason | **Email didn't arrive** (amber) | the reason's sentence (`MEMBER_INVITE_EMAIL_RESULT_WORDS` / `…_REASON_WORDS`), e.g. "The email bounced. Check the address with Emma." |
| 9 | Invitation waiting (queued, sending, sent, delivered, or not known) | **Invited** (grey) | the day, "22 Sep"; not known: "We couldn't confirm this email went. Only send it again if they say they didn't get it." |
| 10 | Never invited, or the invitation was cancelled when they were moved to past members | **Not invited** (grey) | "No email address" · "Under 18" or "Under 16" (the list's date of birth, the gym's today, the business's age) · "Invitation cancelled" |

**Built in 5b-v-a-i (2026-09-27):** `appWord` in `apps/api/src/modules/orgs/memberList/appWord.ts`,
its facts gathered in `appViews.ts`, its table in `memberList.appWord.unit.test.ts` (the
spec's rows, the local databases' real invitation histories, and every combination of
invitation facts the types allow). Two things building it settled. **A household's person is
the row with their own name** (§9.7's match, both `membersAgainstList` and `reconcile`): of
the current rows on a member's proved email or stated phone, the one whose name is the name
they signed up with (the same words in any order) — so when Maria joins on the email she
shares with her son Leo, typed in first, her row reads "In the app" and his reads 1c. Under a
name on neither row (AMENDED 2026-09-28, round one: "Mum", or "Maria") the list can't say
whose she is, and both rows read 1e. **An invitation belongs to an address, not a person**, so 1c and 1d come
before every invitation row: without them the son read "Left the app" or "Invited" from his
mother's invitation. The line's colour is its own (`lineTone`): red for Wrong email, amber
for 1, 1b, 3 and 8's lines (under the whole row), plain for the rest (under the word).

Ten words where there were fourteen tags, each with at most one second line; the "Not sent:"
sentences stay as the second line of #8 and on the person's page. The Filter's App chips are
these words with their counts over the current members (Show: Members) — #1 In the app · #9
Invited · #10 Not invited · #8 · #2 · #3 · #7 · #6 · #4 (and #5 only while it holds anyone).

### 18.5 Selecting, and the action bar

- A tick box on every row (44 px on a phone); the heading's box selects everyone shown. Then
  the line under the bar: "All 100 members on this page are selected. **Select all 312
  members**" (or "… that match" with a filter or search), then "All 312 members are selected.
  **Clear**". A search or filter change clears the selection.
- With one or more selected, the table's heading row becomes the bar: "3 selected" ·
  **Invite to app** (pale orange) · **Remove from app** · **Download CSV** · **Clear**. Past
  members: Remove from app · Download CSV. Not on your list: Remove from app. A trainer has
  no tick boxes. A read-only gym's bar holds Download CSV only. On a phone the bar sits above
  the tabs, three buttons of icon and words.
- **Nothing happens to anyone who was not selected.** A press sends either the selected rows'
  ids (a page at most) or, after "Select all", the filter and search with the count and a
  digest of who they were (as "Remove all" does today); if the set has moved, nothing happens
  and the box shows the new names.
- Today's "Invite 41 members", "Remove N from the app" and the group rows' "Remove N from the
  app" become this bar: the same actions on the people selected.

### 18.6 The boxes

Before anything emails, removes or changes people, a box (middle on a computer, from the
bottom on a phone) names who will change and who won't, a reason a line: a few names, "and N
more", **See all** (the names, 100 at a time).

- **Invite to the app** (`MembersInvite`): "You selected all 312 members." · the big number
  "41 will get an email invitation" and names · "271 won't": Already in the app · Invited before
  · No email address · Under 18 (Under 16 where the business invites from 16) · Unsubscribed · Their address bounces (and the other skip
  reasons the server has, each its own line) · "Each gets one email from Iron House Gym with a
  link to the app." · the tick "These are Iron House Gym's members, and I have permission to email them." (RULINGS 2026-09-27; `MEMBER_INVITE_PERMISSION_WORDS` changes with it) ·
  Cancel · **Send 41 invitations**. After: today's "41 invitations are on the way.", the batches
  line, "Share it yourself too" and Done.
- **Remove from the app** (`MembersRemove`): "You selected 4 members." · "2 will be removed
  from the app" and names · "They stay on your list. They keep their workouts and the free
  app, and the app tells them they're no longer a member of Iron House Gym." · "2 won't": Not
  in the app · Complimentary (owner or staff) · "Another member at their email is still on
  your list" (5b-iii's rule, 18.10) · over the large-change line (more than 10, or 10 % of the
  paid places) the tick "Yes, remove 60 of your 146 members in the app." shown up front ·
  Cancel · **Remove 2 from the app** (red). After: "2 members removed from the app."
- **Download CSV** has no box: it changes nobody, and the bar already says how many. The file is
  named for what it holds, as 5b-iii built ("Cancelled members 2026-09-26.csv"; "Selected
  members …" for rows picked by hand).
- **One person** (their page): **Invite to app** asks "Invite Ava Thompson to the app?" / "One
  email goes to ava.thompson@example.com with a link to the app." / **Send invitation** ·
  Cancel (today it sent at once; Send again and Invite again already asked). **Move to past
  members**: "Move Olivia Bennett to past members?" / "Their details are kept, and you can put
  them back." + "Their invitation stops working." when one is waiting + "They stay in the app
  until you remove them from the app." when in the app / **Move to past members** · Keep as a
  member. **Remove from app**: "Remove Olivia Bennett from the app?" / "They stay on your list.
  They keep their workouts and the free app, and the app tells them they're no longer a member
  of Iron House Gym." / **Remove from app** (red) · Cancel. Send again, Invite again, Delete for
  good keep today's words.

### 18.7 A person's page

A side panel on a computer, the whole screen on a phone (§17.2 rule 9), closed only by its X.
Name, App word (and its line), then the buttons by state:

| The person | Buttons | More |
|---|---|---|
| Not invited, with an email | **Invite to app** (orange) · Edit | Move to past members · Merge duplicate |
| Invited | Edit · **Send again** | Share the invitation · Move to past members · Merge duplicate |
| Removed from app, or invitation cancelled | Edit · **Invite again** | Move to past members · Merge duplicate |
| In the app | **Edit** | Move to past members · Merge duplicate · Remove from app (red, `members.remove`) |
| Past member | **Put back on your list** | Edit · Merge duplicate · Delete for good; still in the app: the amber line with **Remove from app** |
| Not on your list | **Put back on your list** or **Add to your list** · **Remove from app** | — ("Open their details" when a member has the same email) |

Sections: Contact · Membership · Custom fields · App ("In the app since", Visits "14 · last 25
Sep", the invitation's line). "Changed by hand" under a field and the "An import asks before
it writes over these." line stay. The Add member and Edit forms keep every field, hint, date
picker and both buttons (Add member · Add and invite), drawn in the new look. *(23a-ii,
2026-10-07: Add member asks for the membership straight after name, email and phone; the
typed Status, Membership, Payment status and End or renewal date are asked only where the
gym has no price list, and shown under Details and in Edit only for somebody the app holds
no membership for: §13.2.)*

### 18.8 Import: who has left, person by person (5b-iii-b)

Upload and Review keep every step, line, warning, tick and error they have (18.9). The
missing-people card becomes: "4 of your 340 members aren't in this file" / "Mark each one.
Those who have left become past members." · **Select:** the Status words of the missing people
with counts · a list with tick boxes, each row the name, their status and "in the app", and its
mark: **Left**, **Still a member** or **Not marked yet** · with any selected, "1 selected ·
**They've left** · **Still a member**" · the tally "2 left · 1 still a member · 1 not marked
yet". The permission tick reads "These are Iron House Gym's members, and I have permission to store their details." (RULINGS 2026-09-27). Nothing is marked for staff. Import waits until everyone is marked ("Mark Leo Park
first. Nobody is emailed."). Over the large-change line the number of leavers is typed, as
today. The confirm sends who left and who stays, with the digest of the missing set; a set
that moved is refused as `list_changed`, nothing applied.

**Built in 5b-v-d-i (2026-09-28), as Kd ruled at its click-through (RULINGS 2026-09-28, amended 2026-09-29):**
Review keeps the look it had: the number of new members above, then this card with the
names of the people the file leaves out and their details, and its two answers, **They've
left** and **They're still members**. The one addition is a tick beside each name: They've
left moves the people ticked ("Move the 2 ticked to past members"), or everyone when nobody
is ticked, as before; They're still members keeps everyone and opens no box. Import waits for
one of the two answers; a line under the status words says "Tick the people who have left. If
you tick nobody, They've left moves everyone.", and with people ticked They're still members
reads "Keep all 5 on the list, ticked or not". When the wrong-file check asks about They're
still members (app members whose email the file changes), its number is typed on the card.
Each person's details name what each word is ("Status: Cancelled ·
Membership: Gold · Payment: Paid"; the line above: "Status: Active 20 · Frozen 5"), and above
the card Review shows, beside the new members, how many are already on the list, each with
See who (RULINGS 2026-09-29). Import with anyone leaving opens a box first, as
Remove does (18.6): who moves to past members, who loses the app with them, who keeps it and
why, how many stay; the large-change number is typed there. It is Remove's own rule on the
records marked Left, worked out before the file is applied, with one exception that ends
nobody's app by mistake: someone in the app whose email or phone the file itself writes to (a
record added or brought back there, or one whose name, email or phone changes) keeps the app,
named "Keep the app for now: someone in this file has the same email or phone", because once
the file is in, a different record may be theirs. The press carries the box's digest; a box
that moved is refused as `leavers_changed` with the new box, nothing applied.

**5b-v-d-ii (RULINGS 2026-09-29):** people added in this app (by hand, or from the app) whom no
file has held yet are counted apart beside the new members ("1 added manually, not in this
file", See who); each is ticked to stay, with Untick all, and anyone unticked moves to past
members through the same box. The card, its number and status line, and They've left are about
the file's own people only, and the card is not shown when only people added here are missing.
An import makes every record it holds the file's (`source` becomes `upload`).

### 18.9 Every feature kept

| Today | In the redesign |
|---|---|
| "Your list" and "Using the app" tabs | One list; Show: Members · Past members · Not on your list; a trainer's list (18.2) |
| 14 row tags, 79 standing phrases | 10 App words, one second line each (18.4); every "Not sent:" and "didn't arrive" sentence kept as a line |
| "Not me" box | "Check these" line → App: Wrong email |
| Group rows "N using the app … Remove N from the app" | "Check these" line → Not on your list; select → Remove from app |
| Roster row: Joined date, "On your list as", Complimentary, Remove, Put back on list, Add to list (Check this is them: gone 2026-09-28, names are never compared) | Member row ("In the app"); a person's page names who uses the app with it, with Not {name}?; Not on your list rows and page; Owner and staff box; Remove from app in the bar and on the page |
| Search, Filter (Status, Membership, Payment, App, Past members), Showing pills, Clear, counts | Kept; App gains the ten words; Show gains Not on your list |
| Invite N members (by words) + its box, tick, sent screen, share text | The bar's Invite to app on selected people, the same box with names |
| Remove N from the app (by words) + its box and large-change tick | The bar's Remove from app, the same box with names |
| Download CSV on the total line | The bar's Download CSV |
| Seat meter, Change size, read-only note, "Waiting to join" queue | Kept, restyled (the queue until 3c) |
| Person page: Edit, Invite, Send again, Invite again, Share the invitation, Remove from list, Put back on list, Merge duplicate (find, compare, Swap, Merge), Delete for good, Go ahead anyway, Open that record, every notice and refusal | Kept (18.7), renamed per 18.3; Invite now asks first; Remove from app added to the page |
| Add member form: every field, hints, date pickers, Ends or renews, custom fields, Add and invite | Kept, restyled |
| Import: Upload/Paste, Review tiles and names, columns panel, dates Swap, never-kept lines, warnings, hand-edit tick, permission tick, typed number, Done, every error | Kept, restyled; the missing-people question per person (18.8) |
| Empty list, loading and failure cards, Load more everywhere | Kept, restyled |

### 18.10 The four build jobs, each Opus xhigh with its review round

| Job | What a gym sees | The server | The worst thing, the first test |
|---|---|---|---|
| **5b-v-a · The one list** | The page in the new look: one list, the ten App words, Check these, Show (Members · Past members · Not on your list, Owner and staff), the Filter, a trainer's list, the empty list. Today's Invite N, Remove N, group Remove and Download stay as they are, restyled, until 5b-v-b | The App word function (18.4) with its table test; the App filter and its counts; the matched person's signed-up name on a member row; Not on your list and Owner and staff from the roster's own facts, paged; 5b-iii's stopped invitation with `removedAt` for every removal, taken from the paused branch | A member row showing someone else's app state — the son's row "In the app" when only his mother joined on that email — or a false word, so staff remove or chase the wrong person |
| **5b-v-b · Select and act** | Tick boxes, Select all 312, the bar, the Invite and Remove boxes with names, Download CSV of the selected | Invite, Remove from app and the file take `{entryIds}` (a page at most) or `{filter, query, expectedCount, digest, version}`; their previews return names by reason, paged; 5b-iii's remove rule and export taken from the paused branch; the old by-words buttons go into the bar | Someone emailed or removed who was not selected — a select-all whose set moved, an Active mother removed with her Cancelled son, the owner removed |
| **5b-v-c · A person's page** | 18.7 and 18.6's one-person boxes in the new look; Invite asks first; Remove from app on the page; the page for someone not on your list; Add member and Edit restyled | None new beyond calling existing routes (the roster's Remove, the list's writes) | An answer for one person landing on another's page, or a button acting on the person opened before — two people opened one after the other, the first answering late |
| **5b-v-d · Import, who has left** | 18.8 in the new look | The confirm takes the marks per person with the missing set's digest | Someone never marked "Left" becoming a past member, or someone marked "Left" staying |

**5b-v-a is two pull requests** (split 2026-09-27: the first half alone adds 2,165 lines):
**5b-v-a-i** the page in the new look, the App word, Check these ("reached the wrong person"),
the Filter with Show (Members · Past members) and the App words, the empty list — the "Using
the app" tab kept, restyled; **5b-v-a-ii** the ONE Remove (RULINGS 2026-09-27: removing a
member makes them a past member and ends their app, one step; Put back undoes both; the tabs
become **Members · Past members**), Show: Not on your list with Owner and staff, Check
these' second line, a trainer's list, and the "Using the app" tab folded in. The worst thing
is the same for both.

Each merges before the next starts, then 5b-iv (possible duplicates) and 5c. PR #121 (5b-iii,
a draft) stays open until 5b-v-b has taken its last server part, then is closed unmerged.

### 18.11 Cost at full size

Each job measures, with a command, how long the server answers nobody at 10,000 members and
2,000 in the app (the cap) and at 20 gyms of 200 (§4 "Cost at full size"): 5b-v-a one page of
names with the App word and the Filter's counts; 5b-v-b a preview and a press of "Select all"
at the cap; 5b-v-d a confirm with 1,000 marks.

### 18.12 Where the facts came from (read 2026-09-26, the vendors' own help pages)

Gmail: "All 50 conversations on this page are selected. Select all 2,000 conversations in
Inbox." (support.google.com/mail/answer/7401). HubSpot: "select the checkbox at the top left of
the table … click the Select all [number] [records] link" and "At the top of the table, select
from the following actions" (knowledge.hubspot.com/records/bulk-edit-records); delete asks to
"enter the number of records". Wodify: "Click the uppermost checkbox … a clickable link to
Select All Items will appear". Gymdesk: "Check all" and an "Actions" button (Change status,
Delete, Compose Email, Send Text); "export it as a PDF or CSV file". Glofox: "Actions" →
"Download" a CSV. TeamUp: an "Unclaimed" marker on each customer not yet in the app, a
"claimed or unclaimed" filter, "Resend Invite Email". PushPress: "Ex-Member", "Blocked?" to
end app access, "Contacts with an unsubscribe status will automatically be excluded from the
send". Zen Planner: "Alumni". None of these confirmation boxes lists names; this app does,
because CLAUDE.md §4 asks it to. None offers "who has left" on an import; this app does,
because RULINGS 2026-09-17 and 2026-09-26 ask it to.

### 18.13 Staff notes and tags (5d; RULINGS 2026-10-08)

On a person's page, under Memberships: **Tags**, then **Notes**. Built in two jobs: 5d-i is
the person's page; 5d-ii is tags as a filter on Members, tagging everybody ticked, and
renaming or deleting one of the gym's tags.

- **A note** is up to 2,000 characters, kept with who wrote it and when, shown newest
  first. It is deleted (the box asks first), never edited, as PushPress's staff notes are.
  Staff add up to 200 to a person. A note that looks like it holds a payment card number
  is refused in a sentence (§11's never-keep list), read with every script's digits as
  plain ones, every run of spaces and marks between two digits as one space (a new line,
  " - ", ":", "|", "*", and "+" unless it starts a phone number), digits typed one at a
  time put together, and characters nobody can see both dropped and as a space; the note
  of a writer whose account is gone reads "Someone no longer here". Its day is the gym's
  own day. A note with nothing in it a person can see is refused as empty; the joiners
  Hindi and Persian words are written with are kept.
- **A page of notes.** A reply carries the newest 200 notes and `notesTotal`, every note
  the person has. When there are more, the box says "Showing the newest 200 of 400 notes."
  with **Show older notes**, which brings the next 200
  (`GET …/entries/:entryId/notes/older?before=` the oldest note shown; `more` says whether
  older ones are left). So no reply grows with what joins leave on a person.
- **A tag** is the gym's own word, up to 30 characters, one name once in a gym whatever its
  capitals. Add tag offers the gym's other tags to pick, then a box for a new one. A person
  is given 20 at most and a gym has 100. Taking a tag off a person asks first and leaves
  it among the gym's. A tag that looks like a card number is refused as a note is. So
  that two tags never look the same, a name is kept in its plain form (full-width letters
  become ordinary ones) with everything nobody can see dropped: joiners and direction
  marks, the soft hyphen, variation selectors, and the letters and the braille cell drawn
  as a blank; a name with nothing left, or only an accent, is refused. (A Hindi tag typed
  with a joiner is kept without it, and a family emoji as its separate faces.) A tag PICKED on a person's page is sent
  by its id, so one a colleague has renamed is still that tag and one a colleague has
  deleted is "not there any more", never made again; only a typed name can make a tag.
- **Who.** Read by the gym's staff who may open the person's page (`members.confirm`);
  written by the same staff while the gym has a plan. A trainer without that tick, a
  member, another gym and nobody signed in get nothing. A past member's notes and tags are
  kept and can still be added to.
- **Never sent out.** Notes and tags are in no reply but their own
  (`GET …/member-list/entries/:entryId/notes`), so not in the person's page read, the
  list, the CSV download, an email, or the member's app; the audit log keeps that a note
  was added or deleted and by whom, never its words. Under the Notes box: "Only your staff
  see notes. Keep health details to what staff need to know." A file's medical notes are
  still never kept (§11).
- **Their own allowance.** Notes and tags are 1,200 writes an hour a person (4,800 an
  address), apart from the allowance for adding and changing members, so a gym tagging its
  200 people is not stopped and does not stop its other work. The address is counted a gym
  at a time (whatever capitals its id is typed in), so one gym's staff never use up another
  gym's at a shared address.
- **With the record.** Joining two records moves both people's notes and tags to the kept
  one (a tag both had is one tag), so a joined record can hold more than 200 notes and 20
  tags; it then takes no more until some are removed, and the sentence says "200 notes or
  more". A record deleted for good takes its notes and its tags
  with it; the gym's tags stay. A gym's deletion removes them all. A press's key guards
  that press until its note is deleted: the same request arriving again after the delete
  saves the note again.
- **Tables** (`0083`): `gym_member_notes`, `gym_member_tags`, `gym_member_entry_tags`,
  each with its gym.
- **A person left with 10,000 notes by joins**, measured (the same tool, 2026-10-09, 20
  runs; the machine was slower that hour, a usual page 13 ms): the page sent is 421 kB;
  one read 29 ms, the thread busy 11 ms; twenty staff reading it at the same moment 180 ms
  in all, longest stall 18 ms; the next page back 31 ms; another person's usual page asked
  for while ten read that page waited 96 ms (worst 161 ms). Before the page had a size, the
  security pass measured that wait at 4.3 s.
- **Cost at full size**, measured (`tools/measure-member-notes-cost.ts`, 20 gyms of 200,
  on mains at 2,592 MHz, 20 runs): a usual page (5 notes, 3 tags) 6 ms, the thread busy
  2 ms; the fullest page staff can fill without a join (199 notes of 2,000 characters, 19 tags) 9 ms, the
  thread busy 3 ms; a hundred staff reading the fullest page at the same moment 598 ms in
  all, longest stall 19 ms; saving then deleting the longest note there 116 ms for the two,
  the thread busy 13 ms; a tag put on and taken off 126 ms for the two, the thread busy
  14 ms.
- **On the Members list (5d-ii).** Read and changed by the same staff as above.
  - *A filter.* The Filter box has a **Tag** group: the gym's tags somebody in the view
    holds, each with its count (members, or past members when those are shown); one tag at
    a time, together with the other filters and the search. "Showing:" has a pill, "Tag:
    VIP". A list row, the CSV download and Invite still carry no tag: a CSV of the people a
    tag shows is named "Selected members", never "All members" and never the tag's word. The
    toolbar's Invite, with nobody ticked, still reaches everyone the gym's own words choose
    (§18.5): it does not follow the tag, as it does not follow the search or the App words;
    the bar's Invite, after ticking, reaches the people ticked.
  - *The people selected.* The action bar has **Tags**. Its box asks "Add a tag" or "Take a
    tag off", then which (one of the gym's, or a new name), and then names who will get it
    or lose it and who won't change, with the reason: already have it · don't have it ·
    already hold 20 · no longer on the list (counted, never named). Only its button changes
    anybody, and only people who were selected; the answer says how many changed. A record
    of another gym among the ids is "no longer on the list". A "Select all" that has moved
    changes nobody (`selection_changed`). The box carries the first 100 names of each group
    and counts the rest in one line ("and 9,995 more" under the five shown). A new tag is made only when somebody gets it:
    with nobody to give it to, the press is refused in a sentence (`tag_for_nobody`).
  - *Manage tags*, from the Filter box: each tag with who holds it ("On 12 members and 2
    past members"), **Rename** (everybody who holds it keeps it; a name another tag has, in
    any capitals, is refused) and **Delete**, which first names the people it comes off and
    says they stay on the list. The press says how many people the box named
    (`DELETE …/tags/:tagId?people=`); with the gym held, a tag that is now on more or fewer
    is not deleted (409 `tag_people_changed`, with the gym's tags as they stand), and the
    box names the people again before another press. A deleted tag stops being the list's
    filter; a renamed one keeps filtering under its new name.
  - *Routes*: `GET …/member-list/tags` · `GET …/member-list/entries?tag=` ·
    `POST …/member-list/selected/tags-preview` and `…/selected/tags` · `PATCH` and
    `DELETE …/member-list/tags/:tagId`. Writes need a plan and count against the notes
    and tags allowance, one a press. The audit log keeps a tag's id and how many people,
    never its name.
  - *Cost at full size*, measured (`tools/measure-member-tags-cost.ts`, on mains at
    2,592 MHz). **20 gyms of 200**, 99 tags a gym, 20 runs: the gym's tags with their counts
    23 ms, the thread busy 5 ms (a hundred staff at the same moment 160 ms in all, longest
    stall 13 ms); a page of the list shown by a tag 61 ms, the thread busy 13 ms (with no
    tag asked 52 ms, 12 ms); Select all 200 and the box 78 ms, the thread busy 13 ms; a tag
    on all 200 then off all 200, 356 ms for the two, the thread busy 41 ms; a rename there
    and back 170 ms, the thread busy 14 ms; a new tag made on all 200 then deleted 371 ms
    for the two, the thread busy 31 ms. **One gym of 10,000**, the most a list can hold, 5
    runs: the tags with their counts 117 ms, the thread busy 2 ms; a page of the list shown
    by a tag all 10,000 hold 186 ms, the thread busy 47 ms (with no tag asked 88 ms, 11 ms),
    and a hundred staff of that one gym reading it at the same moment keep the thread busy
    3.5 s in all, longest stall 193 ms; Select all 10,000 and the box 495 ms, the thread
    busy 147 ms; a tag on all 10,000 then off, 2.9 s for the two with the gym's row held,
    the thread busy 290 ms; a new tag made on all 10,000 then deleted 1.2 s, the thread
    busy 100 ms.
  - *Just after a big upload or a big press* Postgres's own counts of the tables are up to
    a minute old, and a statement that joined the tags to the list then took about a
    minute on 10,000 people (measured: the counts 62 s, the people selected 38 s). So each
    read here asks one table, the list's tag filter is given the records' ids as its other
    filters are, and a press that tags 1,000 people or more first has Postgres count the
    list again if it has moved, before the gym is held (`analyseEntriesIfMoved`, the
    worker's own step). Measured in that state on 10,000: the counts 0.1 to 0.2 s, the
    people selected 0.1 to 0.2 s, the count and the write together 1.3 and 4.0 s where the
    write alone was 11 s.
- **Read first** (2026-10-08, the vendors' own help pages): PushPress, "Staff App: Member
  Notes" (each note shows the staff member and the date; editing is not possible; Delete
  from the three dots). Gymdesk, "Tag management" (tags are "visible only to managers and
  staff"; added on a profile by picking one or making a new one; managed on one screen that
  counts each tag's people).

## 19. Staff hours and pay (ROADMAP Stage 2 item 32; `rulings/2026-12-25-web-jobs-plan.md`)

*(ADDED 2026-12-25 as a plan. 32a was split on 2026-12-27: 32a-i, then 32a-ii, 32b, 32c, and 32d the two extra
passes, in the second web folder, all before item 31. 32b was split on 2027-01-02: 32b-i, the classes and sessions, and 32b-ii, the pay, which is off
until an owner turns it on (`rulings/2027-01-02-32b-i.md`). Built: 32a-i, 32a-ii and 32b-i. It takes "staff pay" out of ROADMAP's After launch list, where RULINGS 2026-10-08 had put it.)*

Kd asked for "Staff and trainer management", "salaries" and "Staff timesheets". Managing staff is built: staff are
invited by email with a role (10.3), an owner removes them, Staff activity says who did what (4d), a class names its
coach (13.3), personal training is booked by trainer (13.5), and Reports says what each staff member took in (16.5).
What is missing is **the hours they worked and what they are owed**: 16.5 says "the value of sessions a coach ran is
payroll and is not built".

**What real gym software does** (their own help pages, read 2026-12-25; sources at the end). A rate for each staff
member, and a report of what each earned for chosen dates, to download for the accountant or the payroll program.
None of them sends the money or works out tax.

| | Hours | Pay |
|---|---|---|
| Mindbody | A time clock: staff clock in and out; one permission to see and change clock-ins, another to see pay | A class paid flat, by each client or as a share of its income; appointment and hourly rates; each line opens its roster |
| Gymdesk | Hourly staff log their own hours; an owner, or a manager with the payroll permission, logs and changes anybody's | An hourly rate and a session rate; "estimated gross pay"; a download; it "doesn't run payroll, withhold taxes, or file forms" |
| PushPress | None | A flat rate a class coached, an extra rate each member who checks in, a rate for an assistant coach; an appointment a fixed amount or a share of its price; a download |
| Exercise.com | Staff clock in and out; an admin can clock somebody in; a report to download | A rate for each kind of work |
| Indian gym software | Staff attendance, with leave, late and half-day marks | A monthly salary, advances and deductions, a commission a session, a payslip |

KWAZO builds the same core: staff clock themselves in, a manager can correct, an owner sets rates, the app works out
the sum, the owner marks it paid, and there is a statement to print and a download. **It never sends money and never
works out tax, provident fund, insurance or overtime**, and its pages say so.

**The worst thing it could do to a real person.** Somebody reads another person's pay, or changes another person's
hours; or a sum is wrong and somebody is underpaid on the app's word. Each job's first test is the first of these for
its own routes: a trainer, a manager without the tick, and a stranger from another business each get 403 or 404.

**Who sees what** (32a to 32c; the server decides, the screen only hides).
- The owner and co-owners: everyone's hours and pay, and every setting.
- Anybody on staff the owner ticked **Manage staff hours** (32a-ii) or **Can see and manage staff pay** (32b-ii) for, a manager or not: two ticks,
  off at the start, as Mindbody and Gymdesk keep them apart. Who records hours, and the week's first day, stay the owner's.
- Every staff member: their own hours and their own pay statements, and nobody else's.

**32a. Staff hours.** Built in two halves (Kd, 2026-12-27, `rulings/2026-12-27-32a-i.md`). 32a-i: Records hours, Clock in
and Clock out, the missed clock-out, and the page, read by the owner and co-owners and by each person for themselves.
32a-ii: the manager's tick, approving hours, corrections, their lines in Staff activity, and the download.
- **When a finish is asked for** (32a-i). Open more than 14 hours, an entry is a missed clock-out: only a typed finish
  closes it. From 10 hours, or on a later day than it began, Clock out first asks "Did you finish just now?". A typed
  finish is after the clock-in, not in the future, and within 24 hours of the clock-in. Minutes are the difference
  between the two times as shown, so a day adds up to what the screen says. A period is 62 days at most. A typed finish
  for an entry that already has another is refused, saying which one stands. In the hour the clocks go back, a typed
  time is the first of the two after the clock-in. An entry left open by somebody taken off the staff is a missed
  clock-out at once, since they can no longer clock out.
- **Switched on for a person** by the owner, on that staff member's row: **Records hours**. Only they get the button.
- **Clock in, Clock out**: one button in the console, on a computer or in a phone's browser (the phone app has no
  console, RULINGS 2026-09-21). It shows "Clocked in since 9:02 am". A break is a clock out and a clock in.
- **A missed clock-out is never guessed.** An entry left open counts no hours. The next time that person opens the
  console it asks, before anything else can be clocked: "You did not clock out on 24 Dec. When did you finish?" What
  they type is kept and marked "added later". An owner or a ticked manager can set it instead.
- **Hours are approved before they count towards pay** (32a-ii; Kd, 2027-01-02, `rulings/2026-12-27-32a-i.md`), as Deputy and Homebase have it. On Staff
  hours, for the period shown, an owner, a co-owner or a ticked manager approves everybody's hours together or one person's. Nobody but an owner
  approves their own hours, an owner's, or those of anybody else who holds the tick, and an approval of everybody leaves them out and says so. A time
  typed in later and a shift of 10 hours or more are marked, so they are looked at first; neither is held back by itself. An
  entry with no clock-out cannot be approved until it has a finish, and an approved entry that is changed needs approving again. The person reads which
  of theirs are approved, and by whom; whoever can approve is told when a week has ended with hours waiting, with a button to them; each approval is in Staff
  activity. 32b-ii, the pay, takes approved hours alone. An approval is of what was on the screen: the page sends a mark of the shifts it showed, and hours that
  changed since are refused and shown again, never approved unseen. The bell counts weeks that have ended, the oldest eight at most.
- **Corrections.** An owner or a ticked manager adds, changes or removes anybody's entry, with a reason that is
  asked for; the staff member changes nothing once it is closed, and reads on their own page every change, oldest first:
  who, why and the times before it, for a removed shift too. Every change is in
  Staff activity (4d) with who, when, and the old and new times; the reason, which is free words about a person, is kept with the hours alone. A ticked
  manager corrects their own too, and an owner approves it. Two shifts of one person never overlap: the database refuses it, and the screen says which
  hours the new ones run into. A correction sent with times somebody else has changed since is refused.
- **The page, Staff hours** (Your hours, for somebody who reads only their own, and Your hours and classes where they also teach; named Hours and pay until 32b-i), its own line in the menu (it is used every week): for a chosen period, each person
  with their days, each day's hours and each week's total; a person's own page for themselves. The week starts on
  the day the business picks, in the business's time zone, and a shift that passes midnight belongs to the day it
  began. A period's list scrolls inside its box (CLAUDE.md §4, a busy day).
- **Download** the period as an Excel file, Export hours: each shift with its hours, its approval and by whom, and a sheet of each person's totals, in
  hours and minutes and in decimal hours for a payroll program.
- **Kept** as the business's payments are kept, and never purged sooner: the United States asks an employer to keep
  time records two years and pay records three.
- **Not built in 32a, kept for later:** clocking in by scanning a pass at the front desk · leave, late and half-day
  marks. A business that pays a monthly salary takes unpaid days off with a deduction in 32c.

**32b-i. The classes and personal training sessions each person gave, beside their hours** (Kd, 2027-01-02, `rulings/2027-01-02-32b-i.md`). Hours
alone do not say what somebody paid by the class or the session gave. For every business, with nothing to turn on and no money in it.
- **The page's two tabs.** *Summary*: a line a person with Hours, Classes, Attendees and Personal training ("1 missed by the member"), and a total; above it, how many items
  there are to review. A person's line opens their own panel. *Hours*: 32a's days and weeks. Each member of staff reads the same
  of themselves under Your hours and classes, and nobody else's.
- **One person, as three buttons** (Kd, 2027-01-02): Hours, Classes, Personal training, each with its figure and one line under it ("Not approved yet" · "6 attendees" ·
  "1 missed by the member · 1 not marked"). The one pressed shows what is behind it, right under them; one with nothing in it cannot be pressed, and one that could not be
  read says so, never "None". An empty week offers *Show last week*.
- **The days shown are always in two calendars beside the period**, First day and Last day, for staff and for the owner (Kd, 2027-01-02). A day picked on either is read at once; the
  other end stays, or moves along where the two no longer make a period of 62 days or fewer. Nothing after today can be picked.
- **Who did not come is always named as the member**: "Member attended", "Member no-show", "Member cancelled late", in the business's own word, on the page and in the file. A bare
  "No-show" on a trainer's page reads as the trainer's.
- **What counts**, decided once on the server (`staffHours/workRepo.ts`) and read from there by the page, the panel, the menu's count and the file:

  | | Counts | Does not |
  |---|---|---|
  | A class | It is over, it was not cancelled, and somebody is named as its coach that day | Open gym · one still running · one cancelled before it started |
  | A class nobody coached | Once its coach is chosen | Until then, for anybody |
  | A class on a day the business was closed | Once somebody was marked Attended in it, or staff say it took place | Until then |
  | A class somebody else took | For whoever taught it: "Covered for Meera Shah" | For whoever was on the timetable |
  | An attendee | Marked Attended in a class that counts | Booked only, or a no-show |
  | A session | Marked Attended | No-shows and late cancellations, shown as missed · not marked yet · cancelled in time |

  Where nobody in any of somebody's classes is marked either way, their attendees are a dash, never a nought.
- **Items to review**, each one card that says which class, when, whose, and what is wrong, with the buttons that settle it there: classes without a coach ·
  classes on a day the business was closed · classes with people not marked an hour after the end · sessions not marked · people whose hours are not
  approved or have no clock-out. A business that names no coaches, or marks nobody, is never asked to (looked for in the days shown and the month before).
  The oldest hundred of a kind are named, and the page says of how many. A card that is dealt with stays, and says how the class is now.
- **Change coach**, on a class that has started, in the calendar, the review and a person's classes, for whoever manages the timetable: another member of staff, somebody
  who worked here before, *It took place without a coach*, or *It did not take place*, which names who is booked and ends their bookings as cancelling the
  class does. Several of the same class at the same time can be settled together. What it was before is in Staff activity. A class somebody
  else changed meanwhile is refused and shown as it is now.
- **Who sees what.** Everybody's: whoever has Manage staff hours. Correcting a class or marking anybody's session: whoever manages the timetable. Somebody
  with the first alone reads what is wrong and who can correct it, never the name of the member a session was with. A session says who marked it, since a
  trainer may mark their own.
- **The bell and the menu** count what waits in the weeks that have ended, the last eight at most, and open the page on exactly those days.
- **The file** has two more sheets, Classes and Personal training, and the totals have the same figures as the Summary. It names no member.
- The marks are **Attended** and **No-show** on every page; the button read "Came" until now.
- **Not built:** two coaches of one class, or an assistant coach. A class counts for one person.

**32b-ii. Staff pay: the rates and the sum.** Off until an owner turns it on (Kd, 2027-01-02): until then nothing about pay is shown to anybody but the one card
that offers it to an owner. It counts what 32b-i counts.
- **A person's rates**, set by the owner on that staff member's row, any of them together: a **monthly salary** · an
  **hourly rate** (times 32a's hours) · a rate for **each class taught** · a rate for **each person who came** to
  their class, alone or on top of the class rate · a rate for **each personal training session**. Amounts are in the
  business's currency, in whole minor units.
- **The pay period** is the business's pick: a month (where it starts), two weeks, twice a month or a week.
- **What counts**, each read from the one place that already decides it:
  - A class: one that took place with them as that day's coach (13.3); a cancelled class counts nothing.
  - A person who came: somebody marked as there for that class (13.6), never somebody only booked.
  - A session: one marked done; and a late cancel or a no-show that took a session from the member, by the same
    statuses the membership's limit already counts (13.5), while the owner's switch **Pay for a late cancel or a
    no-show** is on, as it starts.
  - Hours: closed entries only.
  - A monthly salary in a period shorter than a month is that share of it by days; the plan fixes the rounding
    (half up to the minor unit, as bills are) with a table test over every period and month length.
- **The Pay page**, for a period: each person, their lines with the count and the rate ("12 classes × ₹300", "86
  hours × ₹120", "20 sessions × ₹200") and a total. Each line opens what is behind it: those classes, those
  sessions, those hours. Above the list: "Estimated pay before tax. KWAZO does not pay staff or work out tax."
- A rate changed later moves nothing already marked paid (32c); an open period is worked out with each rate as it
  was on each day.
- Reports' "money by staff" (16.5) stays what each person took in; the two pages each link to the other.
- **Cost at full size** is measured and said: a period of a business's classes, sessions and hours read for every
  staff member at the biggest size the app allows, and how long the server answers nobody while it does.
- **Not built in 32b-ii, kept for later:** a trainer's pay as a share of what the member paid for a session (a
  session's price is not always one number) · rates in steps by how many came.

**32c. Staff pay: adjustments, paid, the statement, the download.**
- **Adjustments** on a person's period: **Bonus**, **Advance** (money already given, taken off) and **Deduction**,
  each an amount and a note.
- **Mark as paid**: the day, how (cash, bank transfer, UPI, cheque, other) and a note. It keeps the figures as they
  stood and locks that person's period: its hours, lines and adjustments can no longer change. The owner's **Undo
  paid** opens it again and is in Staff activity. The request is safe to send twice.
- **A pay statement** to print, laid out for paper as a receipt is: the business, the person, the period, each
  line, the adjustments, the total, when and how it was paid, and "A summary of pay. Not a tax document."
- Each staff member reads their own statements under their own hours.
- **Download** a period for the accountant or a payroll program: a row a person a line.
- A staff member who is removed keeps their past hours and statements, for the owner.

**32d. The two extra passes** (CLAUDE.md §6), once, over 32a to 32c, before a business uses it: money and other
people's data.

**The privacy policy** (`packages/shared/src/legal.ts`) changes in 32a's, 32b-i's and 32b-ii's pull requests: hours worked, classes
and sessions given, pay rates and pay are new things kept about a person. The agreement with businesses changes in 32b-ii's.

**Where the facts came from (read 2026-12-25).** Mindbody "Time Clock report" and "Payroll report"; Gymdesk "Staff
payroll" (docs.gymdesk.com/help/payroll); PushPress "Payroll report: set up, view and export staff compensation",
and its own comparison page for "no time clock"; Exercise.com "Time tracking overview"; Glofox "Managing multiple
instructors and pay rates"; for India, Easy Gym Software's staff page and Petpooja's guide to payroll for gyms
(vendors' own pages, not checked against the products). The United States Department of Labor's Fact Sheet 21: hours
worked each day and the total each workweek are kept, by any method that is complete and accurate, time cards two
years and pay records three. Zen Planner's and Wodify's pages were not found. Whether Mindbody pays staff for a late
cancel or a no-show was not read: 32b's plan reads it before the switch's starting value is fixed.


Database DDL & Mongo→PG migration** (now carrying: §2.1 columns, Part 2B's
`calc_version`/dishware/corrections tables, Part 2's definition tables,
and the two catalog decisions — Mountain Pose & Brisk Walking) · Part 5 —
Billing & webhooks (+ Micro-tier pricing ratification) · Part 6 — Mobile ·
Part 7 — Retention playbook · Part 8 — Ops runbook.*
