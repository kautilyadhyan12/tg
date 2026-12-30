<!--
Part 6 — Mobile App (Expo/React Native)
Extracted from aihomegym.pdf (pdftotext). Hard line-wraps and occasional
table/DDL wrapping are extraction artifacts, not content changes. When an
exact value (price, threshold, SQL) looks garbled, verify against the PDF.
This file is spec — BINDING. Do not modify; record deviations in DECISIONS.md.
-->

# Part 6 — Mobile App (Expo / React Native): Full Specification

**Prerequisites:** Architecture v1 §12 · Part 2 (PoseFrame §2.1, mirroring
§2.2, outputs §2.4, bundle §9.3, perf gate §7.6) · Part 4
(client-generated IDs = sync idempotency) · Part 5 (§4.3 RevenueCat, §5.4
cross-channel guards) · Part 2B (provisional calories §2.2, barcode path
§3.5).

**Scope:** the developer-workflow change · app architecture & screen
parity · the pose pipeline with a pass/fail spike protocol · the offline
sync protocol in full · background-GPS Running · push, IAP, auth, assets ·
EAS build/update pipeline · store listings & privacy labels · testing,
sequence, risks.

**AMENDED 2026-09-22 (RULINGS 2026-09-21 and 2026-09-22; Parts 1 and 8 of Kd's
planning document).** Where this Part differs, RULINGS wins. The phone app is the
MEMBER's alone: no console in it (the console is the browser's). `apps/mobile` was
empty on that day. It is built in two versions. **First**: sign-in (code, Google,
Apple) with ONE phone at a time (Part 3 §10.5) · "Before you start" · the invitations
waiting for the signed-in address and Join, with the food-and-weight switch (Part 3
§10.2, §15.7) · setup · the pass (Part 3 §12.2) · classes and booking (Part 3 §13) ·
the gym's shared page (Part 3 §15) · the inbox and push (Part 3 §16.1) · meal scan,
the food search and the rings · a workout logged by hand. **Second**: the camera
coach (§3) · running (§5) · the offline layer (§4) · paying inside the app (§7). The
support floor is an ORDINARY RECENT phone — the ₹10–12k device of §3.2, §3.5 and §14's
acceptance line is dropped (Kd, 2026-09-22) — and §3.2's two-day spike stays as a test
of the pose LIBRARY on such a phone. Android and iPhone are one Expo app; Kd works on
Windows, so iPhone builds run in EAS's cloud. The member web stays as the testing
place until the phone app holds everything, and is deleted then.

**AMENDED 2026-10-12 (RULINGS that day; §16 below).** The two versions above are ONE
list now: the phone app gets every member feature except the chatbot, and the Exercise
Library, the Workout section and camera form tracking are planned in Part 2 §11. Google's
closed test starts when the app is completely built, not with a small first build. Apple
sign-in comes with the iPhone version. §3.6's automatic step-down is not built. Where
this Part differs from §16, §16 wins.

## 0. Amendments & locked context

1. **Engine thread placement** (amends v1 §12's "landmarks stay in
worklet-land"): the engine runs **on the JS thread** in v1 of the app; the
worklet ships only the landmark array across. Measured honestly: one
`PoseFrame` is 33×4 floats = **528 bytes**; at 20 Hz that's ~10 KB/s of
marshalling — nothing. What worklet-hosting the engine would cost is real:
no Sentry, no debugger, a restricted JS runtime, and every engine bugfix
becoming a worklet-compat question. Moving the engine into the worklet
(via `react-native-worklets-core`) is the documented **escape hatch if
profiling ever shows bridge pressure — not the default.** The engine's
purity (Part 2 invariants) is what makes this a config choice instead of a
rewrite.
2. **AMENDED 2026-11-17 (Stage 5 item 51a, `rulings/2026-11-17-51a.md`):** Google's MediaPipe
Tasks for Android is called from the app's own Android code, with no wrapper package between;
what it measured on Kd's phone is in Part 2 §12.5, "As built, the phone test".
**Pose-provider candidate order ratified** (§3.2):
`react-native-mediapipe` (MediaPipe Tasks wrapper — full 33-landmark
parity with web) first, `react-native-fast-tflite` second, own native
module last. The 17-keypoint MoveNet path is **rejected up front**: it
lacks heels and foot-index, which silently kills `knee_over_toe`,
`ankle_angle`, and `heel_elev` — i.e., lunges, calf raises, and parts of
T2. Landmark-set parity is not negotiable; it's what lets golden traces
and definitions transfer unmodified.
3. **Android-first ship.** iOS follows 2–4 weeks later through EAS +
TestFlight — **no Mac required at any step** (EAS builds iOS in the cloud;
you test on a physical iPhone via TestFlight). Apple Individual developer
account ($99/yr) is the only prerequisite; start that enrollment now
(review lead times, like Part 5's open items).

What's already decided and merely referenced here: Expo + **EAS
dev-client, not Expo Go** (v1 §12 — pose needs native modules Expo Go
can't load); shared `@app/engine` + `@app/shared`; SQLite offline-first;
RC for IAP; Running is mobile-only with web showing the install prompt.

---

## 1. The workflow change (read this first — it's the only disruption to
how you build today)

Your current loop (Expo Go on your Android) becomes, **once**:
1. `eas build --profile development --platform android` → cloud-builds a
**custom dev client APK** (~15 min) → install on your phone.
2. Daily loop is unchanged in feel: `npx expo start --dev-client` → scan
QR → fast refresh exactly as in Expo Go.
3. Rebuild the dev client **only when native deps change** (add/upgrade
vision-camera, mediapipe, RC, location) — expect a handful of rebuilds
during Phase 5, then rarely.

Windows is fine for everything: Android dev needs no Android Studio (EAS
builds remotely; `adb` optional for logs), and iOS never touches your
machine. Build profiles (in `eas.json`): `development` (dev client,
internal), `preview` (release-mode APK/IPA for testers + the pilot gym),
`production` (store artifacts). Secrets (RC keys, Sentry DSN, API URL)
come from EAS env per profile — never committed, per standing doctrine.

---

## 2. App architecture & screen inventory

**Position in the monorepo:** `apps/mobile` consumes `packages/engine`
(pose logic, untouched) and `packages/shared` (zod types, API client) —
the entire point of v1 §4's layout. State: React Query (server) + zustand
(session) matching web; persistence via the §4 SQLite layer. Navigation:
expo-router. Capability flags from one `platform.ts` (`runTracking: true`,
`barcodeScan: true`, `poseAvailable: detected at runtime` — §3.6).

**Tabs:** Home (today, streak, quick-start) · **Workout** (library →
ActiveWorkout) · **Run** (mobile-only) · Coach · Progress (history, PRs,
body log) · Profile (settings, billing, org membership).

| Surface | Parity with web | Mobile-specific |
|---|---|---|
| ActiveWorkout | same engine, same events, same UI logic ported to RN +
Skia overlay | camera pipeline §3; landscape lock per definition `setup` |
| Library / detail | same (bundle-driven) | demo videos streamed §9 |

| Coach / Nutrition | same endpoints, quotas | **barcode scan** (2B §3.5:
OpenFoodFacts path — mobile finally unlocks it), camera meal capture |
| Progress / Templates / Gamification | same | — |
| Run suite | web shows browse-only + install prompt (v1 §12) | live
tracking §5, planner, schedules |
| Org membership | join-by-code + **"What {org} can see" sheet** +
leaderboard opt-out (Part 3 §2.4/§4.4 obligations) | QR-scan join (poster
QRs) |
| Billing | reads entitlements; **no prices for org plans ever shown
in-app** (Part 5 §2 — B2B stays off-store) | RC paywall for Pro (§7) |

---

## 3. The pose pipeline (camera → landmarks → engine → UI)

### 3.1 Dataflow & threading

```
VisionCamera (720p, target 30 fps, front cam default)
 └─ frame processor (worklet):      pose model → 33 landmarks + confidences
         └─ shared value (latest landmarks)    ──►   Skia overlay draws at UI
rate (decoupled)
         └─ runOnJS @ inference rate (≤ 24 Hz): Float32Array(132) + t +
aspect + mirrored
               └─ PoseProvider adapter → PoseFrame (Part 2 §2.1,
mirrored=true for front cam per §2.2)
                    └─ @app/engine.push() → FrameResult / RepEvent / cues
→ UI + voice
```

Rules: the **overlay never waits for the engine** (draws the latest shared
landmarks — camera feels 60 fps even if inference is 20); the engine
consumes every frame it receives and is fps-agnostic by construction (Part
2 time-constant smoothing); inference is frame-dropping (process-latest,
never queue — a backlog of stale frames is worse than a lower rate).

### 3.2 The spike (2 days, run before any screen is built) — pass/fail
bars

Build one throwaway **Benchmark screen**: camera + candidate pipeline +
counters (inference ms p50/p95, delivered Hz, JS-thread FPS, memory,
battery %, thermal state) + a "record trace" button (Part 2 §7.2 format —
the recorder ships in the spike because its output *is* the parity
evidence).

| Bar | Pass | Fail action |
|---|---|---|
| Throughput | ≥ 20 Hz landmarks sustained **20 min**, mid-device (§3.5) |
try `lite` model variant → next candidate |
| Thermal | no throttle-crash; ≥ 15 Hz at minute 20 | drop camera to 24
fps / 640p → next candidate |
| UI health | JS thread ≥ 50 fps during session | move overlay fully to
Skia/worklet side (it should already be) |
| Battery | ≤ 20 % drain / 20-min session | resolution/model step-down |
| **Landmark parity** | replay one recorded video through web MediaPipe
*and* the device pipeline → per-landmark RMSE small enough that the three
✅ exercises' golden traces produce **identical rep counts and fault
sets** on-device | candidate rejected regardless of speed — parity is the
contract |
| Memory | stable over 20 min (no creep > 100 MB) | leak hunt or reject |

Candidate order per §0.2. Deliverable: a one-page decision record (numbers
per bar per candidate) committed to the repo — the same discipline as
definition rationales.

### 3.3 Model & camera configuration

BlazePose **full** as default, **lite** as the automatic step-down (§3.6);
1280×720, front camera, `mirrored=true` end-to-end (the Part 2 §2.2 policy
means the engine and definitions never know which camera);
landscape-orientation prompt driven by the definition's `setup` block
exactly like web. Torch off, exposure auto, focus continuous.

### 3.4 Performance budget (per frame, mid-device)

Inference ≤ 35 ms (full) / ≤ 22 ms (lite) · worklet→JS marshal ≤ 1 ms ·
adapter ≤ 0.5 ms · engine ≤ 1.5 ms (Part 2 §7.6 gate, unchanged — same
number web and mobile) · UI event handling ≤ 2 ms. Total JS-side ≤ 5
ms/frame keeps the thread breathing at 20 Hz with 10× headroom.

### 3.5 Device matrix & support floor

**Not the target since 2026-10-18 (Kd; Part 2 §11.8): today's ordinary phones, measured
on his own (Stage 5 item 51).**

Test trio: your Android · one ₹10–12k 4 GB device (Redmi/Realme class —
**the pilot gym's median phone**; buy one, it's the most valuable ₹11k in
this project) · one Android 10 / 3 GB floor unit. Support floor: Android
9+, 3 GB; iOS: iPhone XR+ (trivially clears every bar). `minSdkVersion`
26, but capability detection decides features, not SDK level.

### 3.6 Graceful degradation ladder (runtime, automatic, honest)

full model → lite model (delivered Hz < 15 for 10 s) → 640p (still < 15) →
**log-only mode**: pose unavailable on this device → manual rep counting
UI + honest copy ("Form checking needs a bit more phone than this one —
your workout still counts"). Degradation events → PostHog with device
model, so the support floor is data, not guesswork. A user on a weak phone
gets a working app, never a slideshow.
---

## 4. Offline-first data layer & the sync protocol (in full)

**Doctrine:** the phone is a *client-side ledger* of things the user did,
append-only, eventually delivered. Nothing here is a distributed-systems
problem because Part 4 made every entity **client-ID'd and idempotent** —
there are no conflicts to resolve, only deliveries to complete. Offline
never blocks a workout: pose, logging, streak-provisional, and cached
history all work in airplane mode; only metered features
(coach/meal/route-gen) honestly require a network, and say so.

### 4.1 SQLite schema (expo-sqlite; mirrors, not masters)

```sql
local_workouts(id TEXT PK, payload TEXT, started_at INT, synced INT
DEFAULT 0);
local_runs(id TEXT PK, payload TEXT, points BLOB, started_at INT, synced
INT DEFAULT 0);
sync_queue(id TEXT PK, kind TEXT, entity_id TEXT, attempts INT DEFAULT 0,
           next_attempt_at INT, last_error TEXT, status TEXT DEFAULT
'pending');

cached_bundle(channel TEXT PK, version INT, sha256 TEXT, json TEXT,
fetched_at INT);
cached_entitlements(json TEXT, etag TEXT, fetched_at INT);
cached_history(page_key TEXT PK, json TEXT, fetched_at INT);
kv(key TEXT PK, value TEXT);          -- profile, streak-provisional,
flags
```

### 4.2 Write path

`engine.endSet()` → SetSummaries accumulate in the session → workout
finish → **one transaction**: insert `local_workouts` (id = client UUID,
Part 4 §3.5) + enqueue `sync_queue(kind:'workout')` → UI shows the workout
instantly with a subtle "pending ↻" badge. Runs identical (`kind:'run'`,
GPS points crash-safe per §5.3). App-kill mid-set loses at most the
in-progress set — an accepted, stated bound (summaries exist only at set
end by design).

### 4.3 Delivery engine

Triggers: connectivity regained (NetInfo) · app foreground · immediately
post-enqueue · a 15-min background fetch (best-effort; OS-throttled —
treated as bonus, never relied on). Per item: `POST /v1/workouts/sync` (or
`/runs/sync`) → **any 2xx or 409 ⇒ delivered** (server `ON CONFLICT DO
NOTHING` returns canonical state; a retry of a delivered item is a no-op
by construction) → mark `synced`, reconcile server-computed fields (kcal
per 2B §2.2, streak, achievements) into caches. Failures: network/5xx →
exponential backoff with jitter (1 m → 2 h cap), forever (append-only data
never expires from the queue); 4xx validation → park item
`status:'rejected'`, surface in Profile → "sync issues" with a
*send-report* action (this is a bug in our code, not the user's problem —
the report is for you). Battery courtesy: batch flushes, never hold a
wakelock for sync.

### 4.4 Read path & caches

History/progress/leaderboards: server truth, cursor-cached in
`cached_history`, stale-while-revalidate; pending locals overlay on top
with the badge. **Definition bundle:** boot uses cache instantly;
background `GET /v1/exercise-definitions` with `If-None-Match` (Part 2

§9.3); new bundle → applied on next session start (never mid-set);
`minEngineVersion` filter as specced. **Entitlements offline:** last-known
doc honored up to **72 h** stale for UI gating; past that, gate as
free-tier for anything metered (which is offline-dead anyway) —
pose/logging never gate. Clock skew: client timestamps stand; server
clamps `started_at` > now+24 h and flags `quality_flags:['clock_skew']`
(Part 4 field).

### 4.5 Housekeeping & multi-device

Synced locals pruned after 90 days; queue > 200 pending → gentle "you've
been offline a while" note. Two phones, one account: append-only makes it
safe; streaks/achievements are **server-computed at sync** (authoritative)
with client-provisional display — the only place a second device can
"surprise" you is a streak looking better after sync, which is the good
direction.

---

## 5. Running (mobile-only; the feature web advertises but doesn't have)

### 5.1 Permissions (the compliance-critical flow — Play rejects apps that
fumble this)

Foreground-only first: start a run → `ACCESS_FINE_LOCATION` request with
one prior in-app screen stating exactly why. Background is asked **only**
when the user enables "keep tracking with screen off" — preceded by Play's
required **prominent disclosure** screen (our copy: "AI Home Gym collects
location data to record your running route even when the screen is off or
the app is closed. Routes are private to you — never shared with your gym
or anyone else."), then the OS "Allow all the time" step. iOS mirrors:
WhenInUse → Always upgrade with
`NSLocationAlwaysAndWhenInUseUsageDescription` in the same words. **Play's
background-location review** requires a screen-recording of this exact
flow + a policy declaration — deliverable in §12, prepared before
submission, not after rejection.

### 5.2 Tracking mechanics

expo-location + TaskManager background task · accuracy High,
`distanceInterval: 5 m` / `timeInterval: 3 s` · **Android foreground
service** with persistent notification (pause/stop actions) and
`foregroundServiceType: 'location'` declared (Android 14 requirement) ·
auto-pause when speed < 0.7 m/s for 30 s (resume on movement) · GPS-loss:
keep timing, flag the gap, straight-line the *display* only — distance
uses measured points, honesty per Trust doctrine (no invented meters).

### 5.3 Data & save

Points stream to `local_runs.points` (crash-safe: a killed app recovers
the partial run on next launch and offers save/discard) → on stop:
polyline-encode, splits computed on device (port of `scoring.py`, v1 §12),
**pace-based MET** kcal (running rows from the Compendium keyed by avg
pace; provisional on device, server recompute at sync stamps
`kcal_calc_version` — the Part 2B pattern, third use) → route name via
server geo cache at sync (cached reverse-geocode; does **not** consume the
`route_gen` quota — that quota is the planner's). Battery target ≤ 8 %/30
min tracked.

### 5.4 Planner & privacy

Route planner (ORS loop generation) is the `route_gen`-quota'd feature,
cached per v1 §6.1. Privacy: GPS data is org-invisible (Part 4 §3.9), and
**share cards trim 200 m from both route ends** by default — the map thumb
shows your run, not your front door. **Replaced 2026-12-06 (Kd, `rulings/2026-12-06-39a.md`):** a share card
shows the route as a line with no map, so it is drawn whole, nothing cut (*"as no map is shown it is just
line no cuting is needed"*).

---

## 6. Push notifications

expo-notifications → token → `POST /v1/push-tokens` (Part 4 table).
Android channels: `workout-reminders`, `streaks`, `org`, `billing`
(user-mutable in OS settings — respect it, don't re-ask). All
send-decisions, caps, and quiet hours are **server-side** (v1 §15); the
app only renders and deep-links (`aihg://workout/...`,
`aihg://org/join?code=`). Notification taps land logged-in or route
through auth first — deep links never dead-end on a login wall.

**On an iPhone (ROADMAP Stage 5 41j-ii, 2026-12-16; `apps/api/src/modules/push/apns.adapter.ts`).** The server sends an
iPhone's notifications through Apple's own service (HTTP/2, signed in with the team's key, `APNS_KEY_FILE`,
`APNS_KEY_ID`, `APNS_TEAM_ID`; `APNS_TOPIC` the app's bundle ID), and Android's through Firebase, by the platform each
address was given with: `android`, `ios` (Apple's own service: the App Store and TestFlight) or `ios-sandbox` (Apple's test
service: a laptop's copy). The same notifications, words, switches and hours as Android's; the next for the same thing
replaces the last (`apns-collapse-id`, Android's tag); each kind kept together (`thread-id`, Android's channel). Apple
draws them itself, with the app closed too, so the app cannot check first who one is for as Android's does: the server
sends only to an address given under a phone sign-in still open, the address moves to whoever signs in next on that
iPhone, and Sign out tells the iPhone to take none. Each carries the person it was sent to, and the app, open or tapped,
shows and opens only those of the person signed in. Words past Apple's limit (4,096 bytes) are shortened, ending "…".
Apple's "Unregistered", "ExpiredToken" and "BadDeviceToken" forget the address; anything else keeps it.

**Two companies, two runs (41k-iii, 2026-12-26; `push/minute.ts`).** Each minute the worker tells Android's phones and
iPhones side by side, in runs of their own, so Apple or Google slow, down or without a key holds back only its own phones.
A service that takes none of five sends running is not asked for a minute, then two, four, at most eight; an address whose
notification was not taken is asked again after 1, 2, 4 ... minutes (four hours at most), and at once when the app is
opened there. A business's own notifications (messages, classes and events, comments, payments) go through Apple only once
its Data Processing Agreement names Apple: an owner accepted version 2, or the day it takes effect for that business has
come; the person's own (reminders, streak, badges, summary) always may.

## 7. IAP (RevenueCat — mechanics; policy already in Part 5)

Configure RC with **our user UUID** at login (Part 5 §4.3 — deterministic
restores/transfers) · entitlement id `pro` · paywall placements:
locked-exercise tap, metered-quota hit, Progress-history gate — each
records `paywall_viewed{trigger}` (Part 5 §13) · Restore Purchases on
login + paywall · the §5.4 cross-channel guards verbatim (web-Pro hides
purchase; IAP-Pro shows "managed in your app store" on web) · sandbox test
list: purchase, renewal (accelerated), billing-issue grace, cancel,
restore on second device, PRODUCT_CHANGE m↔y — each asserting our
`subscriptions` row lands correctly via the RC webhook, because the app
never writes entitlements (Part 5 §10).

**As built (ROADMAP Stage 5 21e-ii, 2026-12-13; `apps/mobile/src/purchases`, `src/screens/pro`, `apps/api/src/modules/subscription`).**
Settings' **Subscription** part (under the person's name) reads `GET /v1/subscription`: Free with See KWAZO Pro; KWAZO Pro
Monthly or Yearly, Renews or Ends and Manage in Google Play (Fix in Google Play while a payment is retried); a member of a business only "Included with {business}", never set against KWAZO Pro; somebody with a renewing plan of their own at a business whose own plan is not ending also reads "{business} includes KWAZO for its members. Your own plan renews until you cancel it." (41n). The KWAZO Pro page lists
Kd's seven lines, Monthly and Yearly (the store's own prices; nothing picked until one is tapped), Continue through Google
Play's box and Restore purchases, on one screen. RevenueCat's package (react-native-purchases 11.1.0) is started only for
a person who opened the page on that phone, by their store id (21e-v: a random one the server makes for RevenueCat alone,
kept on the phone, never the KWAZO id other members see), then at each start of the app there; it is never signed out
(its sign-out makes an anonymous id that, with the project's "transfer" restore setting, would take the purchase); the
next person is switched to by `logIn`, and a purchase is made only while RevenueCat holds the signed-in person.
Diagnostics and device identifiers are off. After a purchase or a restore the phone asks `POST /v1/subscription/check`,
where the server reads the person's own record at RevenueCat (ten a minute a person); only its answer says "You have
KWAZO Pro". Only Google Play and the App Store give the plan (14c: a plan given in RevenueCat's dashboard gives nothing); RevenueCat's Test Store, which a
laptop's copy uses (its key from `~/.kwazo`, never in git), gives nothing. `subscriptions.store` (0279) keeps the
selling store. Delete account warns while a store plan renews; an account removed for good has its plan ended and its
RevenueCat record deleted (`DELETE /v1/subscribers`, queued in the purge's transaction). An iPhone sells nothing until 41l.

**As built (ROADMAP Stage 5 41l, 2026-12-16; `src/purchases/seller.ts`, `words.ts`).** An iPhone sells KWAZO Pro and the
extra photo scans through the App Store with the same page, box and package: RevenueCat's key says the store (`goog_` Google
Play's, `appl_` the App Store's, `test_` the Test Store's on either phone), and a key of the other phone's store sells
nothing. The words that name the store are each store's own: "the App Store", "Apple Account" ("This Apple Account already
has KWAZO Pro.", "No KWAZO Pro was found on this Apple Account.", "The App Store has your payment."), and a purchase that
waits on an iPhone is one waiting to be approved (Ask to Buy): "The App Store is waiting for your purchase to be approved."
The renew line says "until you cancel it in the App Store"; Settings says Manage in the App Store for a plan bought there,
wherever it is read, and Manage in Google Play for one bought on Android. The iPhone's store app carries
`IPHONE_PURCHASES_KEY` (`app.config.ts`), null until the release that sells on the iPhone (`RUNBOOK/app-store.md`, "Paying
through the App Store"); until then its page says "Not available on this phone yet." What a business sells its members
in the app is paid through Square: for what is used at the business, Apple's 3.1.3(e), *"If your app enables people to
purchase physical goods or services that will be consumed outside of the app, you must use purchase methods other than
in-app purchase to collect those payments, such as Apple Pay or traditional credit card entry."* A live online class (17g),
joined from the app with a pack or membership bought there, is not that: 3.1.3(d), *"One-to-few and one-to-many real-time
services must use in-app purchase."* Kd's option 1 (`rulings/2026-12-16-41l.md`), narrowed by him the same evening
(`rulings/2026-12-16-41l-ii.md`). **As built (41l-ii; in every country since 41n, 2026-12-30):** on an iPhone, a membership or pack
that can book an online class on the timetable (a class not ended, or a time slot still running, of a class type it
includes; a gym-floor membership books the open-gym ones) reads, and where Buy was it says "Not available for purchase in
the app."; its bills say "Payment is not available in the app." where Pay now was; its cancel box says what is still owed
without where to pay it. Where a card saved now would pay for it (the member's or a member's they pay for; it renews on
the card, or has a bill still open, whatever became of the membership), no card is added or updated in the app ("Cards cannot be added in the app."; Buy's card step says "Payment is not available in the
app."); Buy's "you owe" says "It must be paid before you buy this."; and an online class's refusal names no front desk.
Nothing more is said. The business's website tells such a member to buy it in the app on Android, or at the front desk. Fees, which buy nothing, are paid as before; so is everything else, and
everything on Android. The iPhone asks with `iphone=true` and the server marks what is kept out (`notOnIphone`,
`packages/shared/src/iphoneSales.ts`), so a phone built before reads as it did. The console says it under Online class at a
business in a Square country.
A member's KWAZO Pro is bought by the business, not by the member; 41m's review notes say so, and that anybody may buy
KWAZO Pro in the app through Apple. Read 2026-12-16 at developer.apple.com/app-store/review/guidelines.

**As built (ROADMAP Stage 5 41n, 2026-12-30; Kd's design, `rulings/2026-12-30-41n.md`): AI Photo Analysis.** Apple's
5.1.2(i): *"You must clearly disclose where personal data will be shared with third parties, including with third-party AI,
and obtain explicit permission before doing so."* The first photo a person takes or picks that would go to OpenAI stays on
the phone, and under it stand what it is shared for, the button that agrees and goes on, and Cancel, which sends nothing.
Two uses, each with its own sentence and its own yes, asked once (Kd, 2026-12-31): a meal or a label, "Photos are shared with
OpenAI for food recognition.", Agree & Analyse; their own photo or a post's, "Photos are shared with OpenAI for content
moderation. Nudity and offensive content are not allowed.", Agree & Save or Agree & Post. Settings' AI Photo Analysis has a
switch for each, which says while off what turning it on shares. The server keeps the answers (`users.ai_food_photos_allowed`, `users.ai_community_photos_allowed`, each
change in `consent_log`) and refuses every photo without its own (403 `ai_photos_not_agreed`) before a scan is used, and asks again just before each photo goes. A camera that takes a photo asks with the phone's own box as it opens; our page is for after a no.

**As built (ROADMAP Stage 5 21e-iii, 2026-12-14; Kd's drawing, `reviews/21e-iii-drawing`; `src/screens/pro`).** Whether
the person has what only KWAZO Pro has is read from `GET /v1/entitlements/me` as the tabs open, when the app comes back
to the front, after a purchase or a check, and when a read is refused `pro_only`; a paid read is held while it is not
known. A free person sees, in that box alone, a look of the thing from one fixed example (never their own numbers),
fading into the box's ground, and over it KWAZO Pro, a line from Kd's own list and See KWAZO Pro. The word EXAMPLE is not on
it (21o; Kd, 2026-12-29), so nothing in a look may read as the person's own: Nutrients, daily numbers, predictions and a
pace have no number, the sample plans are "Meal plan" and "Run plan", never "Your plan", the meal has no calories and no food
an allergy law names (US, EU), and the sample week is week 1 with no run done.
See KWAZO Pro opens the KWAZO Pro page: What to eat and Recommended For You's Food, My own daily numbers, the Nutrients page (the
day's, a meal's, a photo scan's), the Training plan box and Recommended For You's Running, a run's pace chart (saved and
right after a run) and Progress's predictions. The phone asks for none of them. Meal ideas after a workout stay free.

**As built (ROADMAP Stage 5 21e-iv-a, 2026-12-14; `src/screens/pro/PastDays.tsx`).** The free plan shows a person's last 7
whole days (`history_days`, read from the same `GET /v1/entitlements/me`); the server sends nothing older of workouts,
runs (the list, its months and count, the calendar, the records), the food diary, 30 days of food, body measurements or a
watch's gym workouts, and deletes nothing. Under Your runs, in its calendar, on the Food page in place of an older day's
macros and meals, under 30 days of food, under Body and under the workout calendar (month and year), one note says
"Showing your last 7 days", that any older ones are still saved, and See KWAZO Pro; once on a page: an older day's 30 days
of food say only "KWAZO Pro shows all 30 days." under the note above. The running records say "From your last 7 days".
The note's See KWAZO Pro is the dim button (`soft`), never the glowing main one; Food's Week box picks its span with a grey
switch (`GreySegments`, 7 days or 30 days) and its figure with words and an orange line (`WordTabs`), not orange chips
(Kd, 2026-12-14, `rulings/2026-12-14-21e-iv-a.md`). The same answer says when the days begin (`history_from`, the
server's own instant), and the phone marks a day by it, never by its own clock: a day wholly before it is faint on both
calendars and takes no press, and is the note on Food; a day whose first hours are before it (the server counting in another
zone) keeps what it has, with the note under it. Your runs' month lines give no total on a limited plan.
Nothing is said to a payer, or while the plan is not known. A run just finished is a new record against every run.

**As built (ROADMAP Stage 5 21e-iv-b, 2026-12-14; Kd, `rulings/2026-12-14-21e-iv-b.md`).** The free plan saves 2 workouts of 5
exercises (Part 2 §13.5, "As built in 21e-iv-b"): the line under Start workout, Make a copy and See all say so with the dim See
KWAZO Pro (`SeeProButton`), and a longer workout is still started. The camera counts Kd's 20 free exercises alone on the
free plan (since 63h, 2026-12-29; one of each movement until then; `starter` on the Library file, Part 2 §13.2): `useCameraReach` (the same `GET /v1/entitlements/me`) gives `cameraHere`
the plan. Since 65f (Kd, 2026-12-25, `rulings/2026-12-25-65f.md`) an exercise's page and the Library's filter say what the camera does for
it on every plan ("Auto rep count & form check" where it gives a form score, since 65i-a every exercise it counts in reps), "Manual
tracking" only where the camera does not count it; on an exercise the
free plan leaves to KWAZO Pro, over Start and Add to workout one row says so in the tag's own words ("Auto
rep count & form check come with KWAZO Pro.") beside See KWAZO Pro. Its workout still asks
Start with camera or Count manually (Kd's click-through); choosing the camera says the same line in that box with See KWAZO Pro,
and Start with camera during a set counted by hand says it under the set's links. Pressed into, the Library's search scrolls its
bar to the top of the screen (`Page`'s `barUp`), so what it finds shows over the keyboard as it is typed. While the plan is not known (no signal, an older server) the camera counts every exercise it counts, so nobody who pays
is locked out by a lost signal. A Library copy published before the mark has no free exercise until the seed publishes it again.

## 8. Auth on mobile

Refresh token in **SecureStore** (Keychain/Keystore), access token in
memory only · Google Sign-In via `@react-native-google-signin` (dev-client
native module) → ID token → existing `auth_identities` exchange — same
table, same backend path as web (Part 4 §3.1) · session revocation honored
(401 + refresh-family reuse → local logout everywhere) · optional
biometric app-lock deferred to a fast-follow (flagged, not built).

## 9. Assets (the 58-demo problem)

Bundling 58 GIFs would be a 150+ MB app — instead: **convert once** GIF →
MP4 (H.264) + WebP poster (~80–90 % smaller), upload to R2 `app-assets/`
behind Cloudflare CDN with immutable cache headers → app bundles only T1
posters (~1 MB) and streams the rest with expo-image/av caching. Library
works offline for anything ever viewed; never for never-viewed T3 videos —
acceptable and stated. The conversion script lives in `infra/` and runs in
CI when assets change.
---

## 10. Observability

Sentry RN with EAS source maps, every event tagged `{engineVersion,
bundleVersion, deviceModel, poseTier: full|lite|logonly}` · performance
transactions on pose sessions (delivered Hz, dropped frames, degradation
events) · PostHog RN mirroring the v1 §16 taxonomy + mobile-only events
(`pose_degraded{step}`, `offline_workout`, `sync_delivered{age_s}`,
`bg_location_granted`) · a hidden **Diagnostics screen** (7 taps on

version): delivered Hz live, model tier, bundle version, queue depth, last
sync, and **"run device parity check"** — replays the bundled squat golden
trace through the installed engine and asserts rep/fault equality (the
Part 2 harness, shipped in the app; when a gym owner's phone "counts
wrong," this button answers *engine or camera?* in 30 seconds).

## 11. EAS pipeline & release trains

`runtimeVersion: { policy: 'fingerprint' }` — OTA updates apply only to
compatible native builds, mechanically (the classic OTA-crash footgun
deleted by config) · channels: `preview` (pilot gym testers) and
`production`, mapped per build profile · **release trains:** JS-only
changes ship OTA weekly (definitions already bypass releases entirely via
the bundle — Part 2's design doing its job); native changes batch into a
monthly store release; store submits via `eas submit` both platforms ·
versioning `1.x.y` app / build numbers auto-incremented by EAS · rollout:
Android staged 10 % → 50 % → 100 % with a 24 h Sentry-crash gate between
steps; halt = one dashboard toggle.

## 12. Store listings, privacy labels & review-proofing (what on-device
processing has earned)

**The two sentences that define the listing (and are architecturally
true):** *"Your camera is processed entirely on your phone — workout video
never leaves your device."* and *"Meal photos are analyzed and immediately
discarded — never stored."*

**Google Play Data Safety (exact rows):** Location (precise) — collected,
not shared, optional, users can delete · Photos — collected (meal photos
are transmitted for analysis), **ephemeral processing**, not stored, not
shared · Health & fitness (workout activity) — collected, not shared,
deletable · Personal info (name, email) — collected, account ·
**Camera/pose video — NOT declared as collected, because it never leaves
the device** (on-device processing is exempt; this row's absence *is* the
selling point) · No data sold; no ads; encrypted in transit; deletion
available in-app (Part 4 §5.2).
**Apple privacy nutrition label:** Health & Fitness, Contact Info,
Location — linked to identity, App Functionality only · Photos — App
Functionality, not linked beyond the meal log it creates · **Tracking:
none → no ATT prompt.**

**Permission strings (same words both platforms, honesty doctrine):**
Camera — "AI Home Gym checks your exercise form on your device. Video
never leaves your phone." · Location Always — the §5.1 disclosure copy ·
Notifications — standard.
**Review-proofing checklist:** background-location screen-recording +
policy declaration (§5.1) ready **at first submission** · Android 14
FGS-type declaration · demo account with seeded data for reviewers ·
health-content disclaimer ("general fitness guidance, not medical advice")
in listing + onboarding — doubly load-bearing given the clinic segment's
positioning boundary (Part 2B §7) · age rating: no restricted content; IAP
declared · target API level current.

## 13. Testing

Layered exactly like the rest of the system: **engine** — untouched, Node
golden traces already gate it (Part 2 §7) · **device parity** — §10's
on-device trace replay, run in CI on one real device via EAS + Maestro
cloud lane, and manually on the §3.5 trio before any store release · **E2E
(Maestro)** — flows: signup→first workout offline→airplane-off→sync
verified server-side · join-by-code + visibility sheet · paywall→sandbox
purchase→entitlement flip · run with backgrounding→save→route named ·
degradation ladder forced via debug flag · **sync engine** — unit-tested
with a mock network: dedupe on 409, backoff schedule, park-on-4xx,
crash-recovery of a partial run · **beta ramp** — internal (you) →
`preview` channel to the pilot gym's members (v1 Phase 5's closed Android
test) with the §10 diagnostics screen as your remote eyes.

## 14. Build sequence (Phase 5, weeks 10–14 — expanded to working
granularity)

**W10:** dev-client stands up (§1) · spike days 1–2 (§3.2) with decision
record · Benchmark screen kept as the Diagnostics seed. **W11:**
ActiveWorkout on-device (camera→engine→overlay→voice) · SQLite layer +
write path · auth + SecureStore. **W12:** sync engine + reconciliation ·
library/progress/coach/nutrition screens on shared client · bundle caching
· barcode scan. **W13:** Running end-to-end (§5, permissions flow filmed
for Play) · push · RC paywall + sandbox suite. **W14:** asset pipeline ·
store listings/labels/review pack (§12) · Maestro flows green · `preview`
build to pilot-gym testers · staged production rollout begins.

**Acceptance (v1 Phase 5 line, now fully expanded):** a member on the
₹10–12k device completes a **full offline workout at ≥ 20 Hz pose**,
thermally stable for 20 minutes, and it syncs cleanly later
(409-idempotent) · the three    ✅ exercises pass the on-device parity check
byte-for-byte with web · a real outdoor run records through screen-off,
survives an app kill, saves with splits + cached route name, and never
appears to any org · sandbox IAP flips `subscriptions` via webhook with
both cross-channel guards proven · background-location review pack
accepted by Play on first submission · crash-free sessions ≥ 99.5 % across
the beta week.

## 15. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Pose perf on low-end Android | §3.6 ladder + log-only floor; support
floor is telemetry-driven, not hoped |
| `react-native-mediapipe` maintenance risk (community wrapper) | adapter
isolates it (PoseProvider interface); fallback candidates pre-ordered
§0.2; worst case = own thin native module over MediaPipe Tasks (bounded,
documented) |
| Play background-location rejection | §5.1 disclosure + §12 review pack
prepared pre-submission; feature degrades to screen-on tracking if ever
forced |
| OTA/native mismatch crashes | fingerprint runtimeVersion (§11) makes the
mismatch impossible to ship |
| GIF/app-size bloat | §9 pipeline; app stays < 60 MB installed |
| Two-store release overhead (solo dev) | Android-first (§0.3); iOS rides
the same EAS pipeline when Android is proven |

---

## 16. The plan of 2026-10-12 (Kd, RULINGS that day; ROADMAP Stage 5)

Written by a planning terminal that read the member web and the server that day. No
code. Where an earlier section of this Part differs, this section wins.

### 16.1 What the phone app is

Every member feature except the chatbot, in ONE list (2026-09-22's first and second
version are gone), and the exercises, which are Part 2 §11. One Expo app for Android and
iPhone from one code, the member's alone. Android first. The iPhone version, with Apple
sign-in, is ROADMAP Stage 5 item 41 (Kd, 2026-12-05, `rulings/2026-12-05-iphone-plan.md`): built with no
iPhone and no Mac, on GitHub's Mac and Apple's simulator, the copy for a real iPhone made in EAS's cloud,
because his laptop is Windows; a borrowed iPhone proves the rest in one sitting. Since 41a GitHub's Mac builds a folder's
copy for the simulator at every phone change (`.github/workflows/iphone.yml`; not at one to `packages/shared` alone, since 2026-12-24), opens it and keeps a picture of its first
screen, has Google's pose library read one clip against the laptop's reading, and fails on any sentence before a
permission that is not the app's own (`IPHONE_ASKS`, `apps/mobile/app.config.ts`). Since 41c a run's voice, its motion,
its compass and an indoor run's steps have an iPhone half of their own (`modules/run-voice/ios`, `modules/run-motion/ios`)
that hands the shared code what Android's hands it (the shake in m/s², Android's rotation matrix, a step total that only
rises; Motion & Fitness asked before an indoor run); their sums are checked on GitHub's Mac against real iPhone recordings,
and the borrowed iPhone proves the rest. Since 41d an outdoor run goes on with an iPhone's screen locked, on location
"While Using the App" alone (never "Always"; the "location" and "audio" background modes, the iPhone's location mark at
the top); an indoor run asks for no location, so a locked iPhone stops the app (or closes it), and at unlock the steps of
that time are asked of the iPhone's own count every five seconds, nothing decided until they are in, and the lines due
meanwhile are let go: the result is right at unlock, the voice quiet while locked (Kd, 2026-12-11,
`rulings/2026-12-11-41d.md`). Since 41f-i the runs and gym workouts a watch's app saves in Apple Health come in on an
iPhone as Android's come from Google Health Connect (`modules/apple-health`, HealthKit, read only): each of Apple's
workout kinds is a run, a gym workout or passed over (`packages/shared/src/appleHealth.ts`, every kind checked against
Apple's SDK on GitHub's Mac); Apple never says what KWAZO may read and an app cannot take Apple's permission back, so only
the person's own Set up lets anything be read, and Disconnect says where to turn KWAZO off in Apple Health. Since 41f-ii
the Steps box and Body read Apple Health too: each day's steps as Apple Health adds them up (a step seen by the iPhone and
a watch counted once, the iPhone's own days), and the weighings a smart scale's app saved there, in kilograms whatever unit
it used, Apple's Health app's own sent as Apple Health; Apple's box is asked about workouts, steps and weight each on its
own, and where nothing comes the place says to check Apple Health, with Open Apple Health. Since 41g the camera screen
counts on an iPhone as on Android (`modules/pose-camera/ios`): the same model file, fetched and checked by its SHA-256 at
the build, the same settings, the selfie camera's picture upright and unmirrored for the model and mirrored on the
screen, the body drawn on the very picture read, and each answer in Android's numbers (gravity in m/s², the screen's turn
in Android's degrees), so the counting and the form check are one code; the moment the app leaves the front the picture is
taken off the screen, so the iPhone's app switcher keeps no still of the person, and Google's pose library sends no
usage report. On GitHub's Mac a clip stands in for the camera in the check's own build alone, and the answers must agree
with the laptop's reading of it; the real selfie camera waits for the borrowed iPhone. Since 41h the iPhone's reading
is proven against Android's on all of Kd's proof videos, when asked by hand (`what: videos`): the videos are read from a
private repository of their own with a read-only key and never leave GitHub's Mac; the Mac makes the very pixels
Android's phone test read (`apps/mobile/scripts/iphonePictures.py`: the video's YUV pixels, the same everywhere, turned to
colour by FFmpeg's x86 arithmetic, which the Mac's own decoder does not do; all 255 videos, 77,009 frames, checked pixel
for pixel on the laptop), the app's own pose library reads them in the simulator, and every video is played under every
movement and every exercise from both readings. Kd accepted the first clean reading (2026-12-15), shown its 21 videos
told apart by name: on the same picture the two libraries give the same points, and over a set they part on 21 videos,
as many as Android does from the laptop; on another exercise's video the iPhone counts or speaks where Android is quiet on
3 and the other way round on 4; on the person's own exercise, against the eye, the iPhone is right on 5 where Android is
wrong and wrong on 3 where Android is right; counted as a person counts by eye, the iPhone 196 of 208, Android 194. The
proof is kept (`apps/mobile/test/fixtures/iphone-videos/proof.json`): a later reading may tell apart only its 112
judgings, word for word, and must count as the eye does at least as often as Android; it names its pose library, and a new
one is read again before it stands. Since 41j-i every page keeps clear of what an iPhone keeps at its sides
(`apps/mobile/src/look/Sides.tsx`): the opened iPhone Duo keeps 84 points on its right for its clock and battery (iOS
27.2, measured), and what sizes itself from the screen's width reads the page's width inside them; a phone held upright
keeps nothing there. The walk pictures every screen on iOS 27 on four iPhones, the Duo among them. Google's closed test
(12 testers, 14 days) starts when the app is completely built. From 2026-10-12 a member feature is built for
the phone only.

### 16.2 What the member web holds today (read in the code 2026-10-12, not run)

**Works on the new server:** sign-in by code and by Google with the robot check, "Before
you start", the invitations gate, setup (eleven screens), Nutrition (search, measures,
the photo scan, a person's own ring numbers, saved dishes), Progress but for its
predictions, My Gyms (the pass, the days you came, Inbox with Contact the gym and the
switches, Updates, a person's profile, Events, Leaderboard, Challenges, Classes, Personal
training), Settings (profile, fitness, health, gym, account), the workout save and its
summary.

**Dead, because it reads the old backend (`mlApi`):** Running's four pages and the run
bar · on the Dashboard: Recommended For You, Weekly Challenges, the rank in Your Rank,
Latest Badges · Achievements' three tabs · Progress's AI Predictions · saved workouts ·
the profile photo. Settings → Notifications saves nothing, and says so.

**On the server with no screen:** the streak's freezes and the 20 badges of
`/v1/gamification/me` (the web reads only its XP) · `/v1/users/me/export` · `/v1/geo/*`
(routes and runs, read only: no route records a run) · `/v1/exercise-definitions` ·
renaming and deleting a saved dish.

**No server at all for:** a profile photo · saved workouts (the table `workout_templates`
has no routes; made fresh in 61c, `/v1/training/saved`, Part 2 §13.5) · the badge list, a global board · predictions (built in 35a) and weekly challenges (built in 35b) ·
recommendations · notification preferences · recording a run.

**Sign-in on the server:** `authenticate` already takes `Authorization: Bearer` as well
as the cookie. The refresh route reads its token only from the cookie, and no reply body
carries a token. Nothing ends an older session, so "one phone at a time" (Part 3 §10.5)
is still to build. The side menu has ten lines and no breakpoint.

### 16.3 How the app is built

The terminal's own choices, each a job's to better with a reason.

- **Typed, and one place for shapes.** `apps/mobile` is TypeScript under the shared
  strict config. It reads `@app/shared`'s Zod shapes and parses every reply with them, so
  a changed shape fails the build or one parse, never a blank screen. The web's axios
  clients are not shared.
- **One look, drawn first** (item 11; **replaced 2026-10-13 by §16.3a: the member web's
  own design, dark only**): the console's named colours and Archivo, light and
  dark, and the building blocks every screen uses. Five tabs: Today · Workout · Food ·
  Gym · Me. Progress and Settings are under Me, Running under Workout. A person with no
  gym reads, on Gym, how an invitation reaches them.
- **Sign-in** (item 12; §8): the refresh token in SecureStore, the access token in
  memory. The server's sign-in learns a phone client (`refresh_tokens.client`, Part 3
  §10.5), which alone is sent its tokens in the reply. Risky: the two extra passes.
  **Built in 12b-i (2026-10-13):** `apps/mobile/src/session/`. The app opens on "Get
  started" (an email, the 6-digit code) and, signed in, on the five tabs. The key store
  holds the refresh token and the person, so the app opens signed in with no internet.
  Only this api's own 401 signs anybody out: no answer, a late one, or a reply that is
  not this api's never does. One refresh at a time, sent again after 2, 5 and 10 seconds
  when it had no answer, on opening and on coming back after ten minutes; a reply lost
  costs nothing, since the server takes the same token again (Part 3 §10.5). A code asked
  for inside the server's minute opens the code step as "Enter your code.", never as a
  code just sent. Sign out is on Me, asks first, and forgets on the phone before it tells
  the server. A screen's signed-in requests take `session.accessToken()`. **Built in 12b-ii:** the robot check. Past 20 codes an hour from one
  address the server asks for it; Cloudflare Turnstile's box opens in a box from the bottom,
  in a small page the app writes (Cloudflare's script and nothing else) on the api's own
  address, and its answer sends the code with no second press. A failed check, a check that
  does not load and an answer that runs out each draw a new box; closing it leaves the
  server's sentence under the email box, and Continue opens it again. A link in the box
  opens in the phone's browser. **Built in 12c:** "Before you start". After sign-in
  the phone asks the server (`signUpDisclaimerAgreed`); until this person has ticked today's
  words, the browser's note stands in front of the tabs. The tick is kept on the server the
  moment it is made and Continue waits for it; a tick the server confirmed is kept with the
  sign-in, so a person who ticked opens with no internet. No answer, a late one or a refusal
  is never a tick. A signed-in request (`session.signedIn`) is only ever sent, or sent again
  after a refresh, as the person who made it. **Built in 14e-i** (Kd, 2026-12-05; `rulings/2026-12-05-14e-i.md`): Before you start asks
  a date of birth once, picked on three wheels in a box from the bottom with no typing (each wheel
  starts on its own name, Done waits for all three, a day past the month's end moves back; the
  month first where the phone's region is the US; the website's three lists do the same), the
  fitness notice in v5 (no age named anywhere before the date is given) and one button, "Agree and
  continue", under the line "By pressing Agree and continue, you agree to the Terms of Use and the
  Privacy Policy, and confirm you've read the note above." (Kd, 2026-12-05: no ticks); under 18 on
  the phone's own day, a parent's box and tick. Agree and continue sends the date, every agreement, the phone's time zone and language tag in one request
  (`POST /v1/users/me/start`). The server works the app's age out from the two (`appAge.ts`: 16
  where the law was read, 18 in India and anywhere unread, the higher winning); under it the
  account goes as Delete account takes it and the Day-14 purge runs for it at once, and the phone
  shows only "Sorry, you can't use KWAZO yet" in place of Get started for a day (an instant under
  its own key, nothing of the person). Otherwise the date is kept once and never changed in the
  app, each agreement with its version; the gate (`signUpDisclaimerAgreed`) is the date plus
  today's notice, Terms, Privacy Policy and, under 18, parent's wording, and the phone keeps
  `START_VERSION` once the server has said so. Setup's About you shows the age as a line, Settings'
  Account the date of birth with where to write if it is wrong, and the Updates box, for somebody
  under 18 by the one answer (their date of birth or a business's list), no photo buttons and the
  line "You can add photos to posts once you're 18." The website's member pages ask the same. **Built in 14f** (Kd, 2026-12-05 and
  2026-12-07; `rulings/2026-12-07-14f.md`): a shorter setup. In front of the tabs it asks only what the first plan needs: Your goal,
  About you, Your target (only for Lose or Gain), Your week (the days, the length and the normal day, which had a screen of its
  own) and Health, then Your plan: six steps, five for somebody keeping their weight. Nothing is removed, and nothing waits to be
  found: the rest is asked by the first action that needs it, in a box from the bottom whose last button says what was pressed and
  then does it (`screens/askFirst.tsx`). Food's two (how you eat, meals a day) before Scan food, Search or a meal added, and by the
  meal ideas, Make my plan and Swap; Workout's (level, push-ups, plank, then where and with what) as Exercises or My Workout opens
  and before an exercise's Start, Start workout and the run's START. ✕ leaves it for now; the next such press asks again. What
  to eat's first line and Workout's, under its switch, say the answers with Change; Me → Your plan lists every answer too. The
  server's finish needs the plan's own inputs and the health question; with a food answer missing no route picks a meal for the
  person (`needs_answers`), and after a workout the ideas are ones anybody eats. The notes' ticks count from when the round of
  setup began (the answers' `startedAt`), so Start setup again asks them again. Setup's words and scales read at 7 to 1 or more.
  Every action that logs or adds food asks Food's two first, a plan's Log meal and Build my own included. The diets read
  "Vegetarian, no eggs", "Vegetarian, eats eggs", "No restrictions" and "Vegan" (one meaning in the US and in India); the
  equipment is the exercise list's kit cut to what people have (13 answers since migration 0269), with "Full gym" ticking every
  piece and reading as one.
  **Built in 12d:** Google. "Continue with
  Google" under Continue, as the browser draws it, opens Google's own box from the bottom
  (Android's Credential Manager; `apps/mobile/src/session/google.ts` alone knows the
  package). The phone first asks the server for a one-time word and the client id, Google
  writes the word into its signed answer, and the server checks the answer itself
  (signature, issuer, the website's client id as audience, time, a confirmed email) and
  takes the word once, so a copied answer signs nobody in. A new address gets its account,
  a known one its own (the browser's same three steps), as a phone. Each copy of the app is
  an Android client in Google's console (its id and the debug key's SHA-1).
  **Built in 41k-i (2026-12-16): Sign in with Apple, and Google, on an iPhone.** Apple's own "Continue with Apple" button
  (Apple draws it, white, round at its ends) above Google's, on an iPhone alone; Apple's box and Face ID, and the server
  checks Apple's signed answer as it checks Google's: one of Apple's published keys, made for `com.kwazo.app`, by Apple, in
  date, carrying a one-time word signed for Apple's door alone and taken once (`apps/api/src/modules/auth/apple.ts`). The
  person is found by Apple's own id, else by the address Apple vouches for (an unconfirmed one is refused), else gets a new
  account named as Apple's box gave the first time; an answer with no address signs in only somebody Apple already linked.
  "Hide My Email" gives the account Apple's forwarding address, which the Gym tab shows and Change email swaps; KWAZO's
  sending addresses are registered with Apple so its emails reach it. Apple's token for the sign-in is kept locked
  (AES-256-GCM, `APPLE_SIGN_IN_TOKENS_KEY`), and deleting the account owes Apple a forget in the deletion's own step, which
  the worker sends until Apple answers (Apple's rule); Undo this change drops an Apple link made since the change, and
  Change email one made while an earlier change could still be undone, the person's own staying. A sign-in refused after
  Apple's box said yes gives its code back to Apple at once. Google on
  an iPhone is Google's own sign-in page, through the package's own plugin and KWAZO's iPhone client at Google
  (`apps/mobile/googleIphone.json`); its answer is made for the server's client, so the server checks it unchanged. An
  iPhone keeps the key store after the app is deleted, so the first open of a new install signs out a sign-in an earlier
  install left: never shown, and owed to the server, which ends it.
- **Kept on the phone until the server has it** (§4): what a person DOES (a workout, a
  meal, a weigh-in, a run) is written to the phone first and sent when the internet is
  there, each route safe to call twice. Built once, with the workout (item 61), then used
  by the rest. A lost connection never signs anybody out and never loses what they did.
- **Notifications** (item 18; §6) are sent by the server through Firebase, and to an iPhone through Apple (41j-ii). The six
  switches the web only drew become real ones, kept on the server (item 38).
- **No automatic step-down** (RULINGS 2026-08-17 and 2026-10-12): §3.6's ladder is not
  built. The pose model is chosen once, by item 51's test; a phone that cannot keep up
  is told so, and counts by hand.
- **Four copies on one phone.** Each folder installs its OWN copy of the app on Kd's one
  phone (its own application id, the folder's name under the icon), talking to that
  folder's api through the USB cable (`adb reverse`). Each folder's `FOLDER.md` names its
  ports. Metro's usual port, 8081, is taken on his laptop. **Built in item 10:** a
  folder writes its copy's word (`feature1`, `feature2`, `exercise1`, `exercise2`) in
  `apps/mobile/.copy`, which git ignores; `copies.json` holds each copy's name and ports;
  the Android project is made from `app.config.ts` on each build and is never in git.
  The store's app gets its own name and id with item 21.
- **Walked on the real phone.** Before Kd is asked to click through, the terminal walks
  the whole task on the phone itself (CLAUDE.md §4), and says what it saw.

### 16.3a The look, as drawn (item 11a, 2026-10-13)

**The phone app keeps the MEMBER WEB's design** (Kd, 2026-10-13,
`rulings/2026-10-13-stage5-11a-phone-look-pictures.md`): its colours, its font, its
pictures and its boxes in their order, fitted to a phone. Dark only, as the member web
is. This replaces §16.3's "the console's named colours and Archivo, light and dark".

- **Where:** `docs/design/phone/pages/`, one file a screen (`Name.src.html`), and
  `docs/design/phone/shared/`: `helmet.html` (every colour and building block),
  `tabbar.html`, `icons.json` (Lucide's line icons), `images.json` (each picture's
  address on the canvas). `python build.py <out folder> <folder of pictures>` makes
  them. The design canvas: https://claude.ai/artifact/Q8H9SQHG7bMfmp9sJRMPCQ (Kd's).
  On his laptop, in `D:/Projects/ai-home-gym-design/4-phone/`: `member-web/` (pictures
  of the web pages as they are), `img/` (the small pictures), `shots-member-design/`.
- **Drawn:** Today (the Dashboard) · Workout (Exercises, and My Workout) · Food
  (Nutrition, and Add to a meal as a box from the bottom) · Gym (My gyms, with a gym and
  with none) · Me (Settings, Progress, Achievements) · one sheet of rules and pieces.
  Not drawn: Running and the workout itself (items 37, 53 and 64 draw theirs from the
  same pieces). The AI Coach is not in the phone app.
- **From the member web** (`apps/web/tailwind.config.js`, `src/index.css`): page
  #0A0908, box #121110, raised #1A1815, lines white at 6% and 10%, orange #FF8A1F to
  #FFB347 for what is pressed, green #22c55e, red #ef4444, gold #FFD66B; Inter.
- **Fitted to a phone:** a web row of four boxes is two and two; a row of picture cards
  swipes sideways; a page's pages (Exercises · My Workout · Running) are three buttons
  at its top; the side menu's pages sit under the five tabs. A main button 48 tall,
  nothing pressed under 44, no words under 11.
- **The pictures:** the web's own, made small (31 of them: 47,597 KB as the web ships
  them, 1,036 KB at 900 pixels on the long side as WebP, measured 2026-10-13). 11b
  ships them in the app that way and never the web's full-size files.
- **The first tab is named Dashboard**, the member web's own word, not Today (Kd,
  2026-10-13, `rulings/2026-10-13-stage5-11b-phone-look-in-app.md`): Dashboard ·
  Workout · Food · Gym · Me. Where this file or ROADMAP says "Today" of the tab or its
  screen, it is the Dashboard.
- **In the app (item 11b, 2026-10-13):** `apps/mobile/src/look/` holds the look, and a
  screen takes everything from it by name: `colours.ts` (every colour and size; a test
  fails a screen that writes its own), `Txt` (every word, Inter), `Icon`
  (`icons.json`, the drawn file's copy), `Button`, `Card`, `PictureCard`, `Badge`,
  `Pill`, `Page`, `TabBar`, and `pictures.ts` (the 31 pictures in `assets/pictures/`).
  A piece a feature needs first (a chip, a field, a ring, a box from the bottom) is
  added there by that feature's job, from `helmet.html`. The tabs are React Navigation's
  bottom tabs (`src/App.tsx`, `TABS`); a page under a tab is added to that tab. Screen
  tests are jest's, in `test/screens/`; rules that need no screen stay on vitest.
- **Get started, and what it added to the look (item 12b-i, 2026-10-13):** the browser's
  sign-in page fitted to a phone (`src/screens/SignIn.tsx`, read beside
  `apps/web/src/pages/Login.jsx`): its athlete picture filling the top and running into
  the page; under it, by the thumb, the mark, "Get started.", one line, the email box and
  the glowing button. The browser's box of words over the picture, its label above the
  email box and its line under the button are left off: on a phone they crowded the screen
  (Kd, 2026-10-14). The code step's heading is "Check your email.". The picture takes the
  room the form leaves and makes way when the keyboard opens. A button's ends are round
  (`sizes.round`; `helmet.html`'s `.btn` was changed to match). The picture is `getstarted`, cut from
  the web's `exercises/lifting.jpg` by `compact.py` (1141 by 1200, 97 KB); it is not
  on the design canvas. New pieces: `Field` (the browser's typing box; its edge turns
  orange while typed in), `Sheet` (the box from the bottom), `Logo`, `Avatar`, a
  button's `link` and `quiet` kinds (words with no box), its `busy`, and the main
  button's glow (`shadows` in `colours.ts`, as `helmet.html` draws `.btn-p`). A tab
  whose feature is not built shows its picture and one row ending "Coming soon". No
  tab's page has its tab's name as a heading (Kd, 2026-10-14): the Dashboard opens on
  the browser's greeting and the person's name, as 11a drew it (`greetingAt`), Workout
  and Food on their pictures, Me on the person's card; Gym keeps "My gyms", as drawn.
  A page's own picture is `PictureTop`: edge to edge from the top of the phone, running
  into the page, never a box, with the page's first words over it (the Dashboard's
  greeting and name; "Exercise Library"; "Nutrition"). `Page` takes it as `top`. Gym's
  picture is Kd's to add. A new account is not told "Your account is ready" (his word). Me has
  the person's initial, name and email, and Sign out, which asks in a box from the
  bottom. **CLAUDE.md §4, "A phone screen is the browser's screen", is the rule.**

### 16.4 The order

ROADMAP Stage 5: feature folder 1, items 10 to 21 · feature folder 2, items 30 to 38.
Item 10 is first; item 30 needs no phone and starts beside it. Every phone screen waits
for items 10, 11 and 12. A numbered item is a step of one or more jobs, split by the
terminal that reaches it.

### 16.5 Kd's own steps, each when its job comes

His phone on USB with USB debugging on, and its make and model (item 10) · Windows' long
file names switched on, one command as administrator, if a build asks for it (item 10) ·
a Firebase project (item 18) · a Cloudflare account for clips and photos (item 62; Stage
4 item 4) · the Google Play developer account and twelve testers, when the app is
completely built (item 21) · the Apple developer account and an iPhone (item 21).

### 16.6 Recommended For You: three choices for each kind (planned 2026-11-03, job 31c)

Kd's rulings: `rulings/2026-11-02-34e-ii-b.md` (the kinds, the three sources, "scientific accurate and
user specific") and `rulings/2026-11-03-31c.md` (how a gym gives a plan, allergies, the order). The jobs:
ROADMAP Stage 5's 31d to 31g, 36 and 37, and Stage 2's item 24. What was read and measured:
`handoff/2026-11-03-31c.md`.

**What a person sees.** The Dashboard's box keeps its drawing (34d-iii): the picture on the right, small
words on the left. Across its top, one tab for each kind the app can suggest: **Food** now; **Workout**
joins with item 36's weekly plan and **Running** with item 37's run plan; a later feature that suggests
something adds its own tab in its own job. A kind not built yet has no tab. Under the tabs, one row of
three choices:

| Choice | What it holds | When it is there |
|---|---|---|
| **Suggested** | the app's own, by the rules below | always; where an answer is missing, a button to that exact question |
| **The gym's name** | the plan the gym gave this person, with who wrote it ("By Sam") | for a member of a gym, once item 24's job for that kind is built; a gym that gave none: "Iron House hasn't given you a meal plan." with Contact the gym, already on a message to them |
| **My plan** | the person's own: Food, the meal plan of 34e-ii; Workout, their own week; Running, their own run plan | always; with none yet, Build my own, opening the week |

The choice is one for each kind, kept on the server, so the Dashboard, Food's What to eat next and a
second phone show the same one. It starts at the gym's plan where a gym has given one, else at My plan
where the person has one, else at Suggested. The box shows one thing from that choice (the next meal,
today's session, today's run) and its one main button: Log meal opens Food at What to eat next (Kd,
2026-11-02), Start opens the workout, Start run the run; See all opens that choice's own page.

**What every choice keeps** (RULINGS 2026-09-07; CLAUDE.md §4). No calorie cut under 18, in pregnancy or
for a flagged heart, blood-pressure or diabetes answer: a gym's or a person's own meal plan whose day is
under what that person may eat says so in one line beside it and is never changed. Safe mode shows no
workout or run from any choice until a professional's clearance, and says why. Every food suggestion,
whoever wrote it, carries the allergy line, "Have a food allergy? Always check the label." *(AMENDED
2026-11-03, `rulings/2026-11-03-31f.md`: no allergy question, so no meal is marked for a person's own.)*

**Suggested: food (31d).** The day's numbers stay the plan calculator's (`plan/maths.ts`: Mifflin–St
Jeor, ISSN 2017, Iraki 2019, Morton 2018), inside or above the 1.2–1.6 g/kg of protein a day of the
Dietary Guidelines for Americans 2025–2030. Measured on 2026-11-03 (`suggest.ts`, four people, four diets,
60 days, four meals a day): the ideas follow calories and diet only, so a 100 kg person losing weight
(200 g of protein a day, 50 g a meal) was offered less than the meal's share in 86 % of ideas eating meat
and in 100 % as a vegetarian or vegan; a 60 kg person keeping weight, in 31 % to 57 %. From 31d the
ideas, and the app's own week, are drawn for the person:
1. **Protein for this meal, from this person.** The day's protein still to eat, shared across the meals
   still to come: never under 0.25 g/kg for a meal (ISSN 2017: "0.25 g of a high-quality protein per kg
   of body weight, or an absolute dose of 20–40 g", spread "every 3–4 h"), aimed at 0.4 g/kg and at most
   0.55 (Schoenfeld and Aragon, JISSN 2018). An idea is drawn for its protein as well as its calories;
   where the diet's foods cannot reach the meal's least at its calories, the idea with the most protein
   is offered.
2. **What is eaten today counts**: the protein logged so far, not only its calories.
3. **The meal after a workout**, within two hours: carbohydrate with protein of about 0.3 g/kg (Thomas,
   Erdman and Burke 2016, the joint position of the Academy of Nutrition and Dietetics, Dietitians of
   Canada and the ACSM). 34d-ii's after-workout ideas are drawn by the same rule.
4. **The meal's time.** Breakfast and a snack are a bowl, toast or eggs; a plate or a dish is lunch or
   dinner, as the week already does (`dietPlan.ts`), now in the day's ideas too. Oats are offered cooked,
   with milk or yogurt (Kd, 2026-11-02: oats are "mixed with milk").
5. **Foods as they are eaten.** Every suggested food is cooked or ready to eat: no dry grain, raw meat,
   fish, egg or bean. Its test reads every suggested food's own name and table words against words from
   outside labels that the list has never held ("dry", "uncooked", "raw", "flour", "powder"), fruit and
   salad vegetables apart.
6. **Allergies: warn only** (Kd, 2026-11-03, `rulings/2026-11-03-31f.md`; RULINGS 2026-09-09). The app
   asks no allergy question and leaves no food out for one; "Have a food allergy? Always check the
   label." stays on every suggestion. A packaged food still shows the allergens its pack lists (33b-iii).
   Job 31e, which would have asked, is dropped.
7. **Sugar.** Sweets and sugary drinks stay out (RULINGS 2026-09-12); 31d's plan reads the Dietary
   Guidelines 2025–2030's limit on added sugars in its primary text and checks the foods against it.
8. **Why, in one short line** under the idea, so it never reads as out of nowhere: "41 g protein · your
   share for this meal".

**Suggested: workout (item 36).** Built from setup's answers (fitness level, push-ups, plank, days,
minutes, equipment, places) and the workouts done. Since 14f setup no longer asks the level, the two checks, the places or the
equipment: Workout asks them as Exercises or My Workout opens and before a Start, and this page asks whichever are still open
the same way before it makes a week. Every major muscle group at least two days a week;
about 10 sets a week for each to build muscle, 2–3 sets at heavier loads for strength (ACSM's 2026
position stand on resistance training, *Medicine & Science in Sports & Exercise*, April 2026; read in its
primary text at item 36's plan); 150–300 minutes of moderate activity a week or 75–150 vigorous, and an
hour a day on average under 18 (WHO 2020). Today's session is the plan's; a missed one moves (6b).

**Suggested: running (item 37).** ROADMAP 7b's rules (RULINGS 2026-09-10), and one more: no single run
more than 10 % longer than the longest run of the last 30 days (Frandsen and colleagues, *BJSM* 2025,
5,205 runners: runs past that raised overuse injuries by 52 % to 128 %, while the week-to-week increase
showed almost no link).

**The gym's plan (Stage 2's item 24, the web folder).** Staff write a plan once and tick who gets it:
everybody, a group, or members they pick, with tick boxes and one action bar as Members already has; a
member in two of a gym's audiences for one kind gets the newest. A meal plan is a week of meals from the
food list, own foods allowed, priced by the server as a person's own (34e-ii-b); a workout plan, sessions
from the exercise list (item 60); a run plan, days of runs. The member sees it as written, with the
author's name, and the app never resizes it; what every choice keeps still holds. The gym sees nothing
new of the member's: food and weight stay behind the member's own tap (RULINGS 2026-09-22). Who may write
one: staff with the Plans tick, the owner by default. A gym of 200 giving one plan to everybody is one
plan and one audience, never 200 copies; its cost is measured at that job's plan.

---

*— End of Part 6. Queue: **Part 7 — Retention & Growth Playbook** (exact
mechanics, triggers, and copy for the v1 §21 set: Form Score™, streak
freezes, TV-mode leagues, WhatsApp share cards, referral, programs, recap
engine) · Part 8 — Ops runbook.*
