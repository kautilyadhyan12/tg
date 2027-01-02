<!--
Part 2 v2.1 — Form Engine & Exercise Definition System (keystone)
Extracted from aihomegym.pdf (pdftotext). Hard line-wraps and occasional
table/DDL wrapping are extraction artifacts, not content changes. When an
exact value (price, threshold, SQL) looks garbled, verify against the PDF.
This file is spec — BINDING. Do not modify; record deviations in DECISIONS.md.
-->

# AI Home Gym — Part 2: The Form Engine & Exercise Definition System (EDS)

**Full engineering specification · v2.1 · follows Architecture v1 (§5, §22
Phase 1, §23 Part 2)**
**Audience:** Kd (solo developer, owner)
**Status:** This is the keystone spec. Every later deliverable — the
mobile app, all remaining exercises, offline mode, anti-cheat, and the gym
demo — depends on what is defined here. It is written to be followed
without needing the v1 doc open, but it never contradicts v1.

**Changelog v2.1** (evidence-verified reconciliation): catalog corrected
to the definitive **58 exercises** from `scripts/seed_exercises.py` —
media-alias ghosts removed (`soldierpress`, `hamstring` were Shoulder
Press / Hamstring Stretch media, confirmed by decoding GIF frames), five
genuinely missing entries added (Warrior II, Bridge Pose, Arm Circles,
Mountain Pose, Brisk Walking), `tracking: "pose"|"timer"` field added to
the schema, Appendix B converted to a resolved evidence log, §9.1 gains
the formal video-derived threshold protocol, §8.2 gains the dead-ONNX
cleanup item. Companion document: **Part 2B — The Trust Layer** (calories,
meal-photo portions, recommendations, predictions).

**AMENDED 2026-10-12 (RULINGS that day; §11 below).** How an exercise is made is Kd's
own way now: he names it and gives one or two good-form links, and records nothing
himself. §9.1's 3 to 5 videos and self-recorded fault clips, §7.3's six self-recorded
traces and §10's cadence are replaced by §11, which also says what the code held that
day and which tools come first. Where this Part differs from §11, §11 wins.

---

## 0. What this document locks in place

Architecture v1 made two decisions this document now specifies completely:

**D1** — all pose analysis runs on-device (browser and phone), inside one
shared, pure TypeScript package `@app/engine`. The server never sees
keypoints during a workout; it receives only compact set summaries.

**D2** — exercises are data, not code. One generic engine interprets
declarative Exercise Definitions. Shipping exercise #14 or #59 is
publishing a config, not writing a Python function or deploying anything.

I have verified this spec line-by-line against your actual code. Every
threshold your squat, jump-squat and chair-squat analyzers use today
(`form_analyzer.py`, `angles.py`, `rep_counter.py`, the
`_StandingCalibration` and chair-depth calibration in `pose_ws.py`)
appears in this document explicitly, mapped to the field of the new system
that carries it. **Nothing you validated with real footage is lost or

changed — it is translated.** Where this spec proposes numbers for the 50+
exercises that don't exist yet, they are clearly marked *starting values,
to be tuned via recorded traces* — never presented as validated.

One correction to v1 while we're here (small, but you should rotate these
too): beyond the secrets v1 listed, the archive also contains real values
for `VITE_LOCATIONIQ_KEY` (this one ships **inside the public browser
bundle** — anyone can read it from your JS today), `RAPIDAPI_KEY`, and
`USDA_API_KEY`. Rotate all three along with the rest, and move geocoding
behind the server `geo` module exactly as v1 §6.1 already plans.

---

## 1. Scope, non-goals, and the six invariants

### 1.1 In scope

The engine package (`packages/engine`), its input/output contracts, the
eight-stage per-frame pipeline, the signal library, the calibration
modules, the rep and hold state machines, the fault DSL, the scoring
model, the Exercise Definition JSON schema, the 12 family templates, the
complete mapping of your real catalog onto those templates, the
golden-trace test harness, the Python→TypeScript parity protocol, and the
authoring/publishing workflow that gets you from 3 exercises to 59.

### 1.2 Non-goals

No UI specification (the existing `ActiveWorkout` surface survives; it
consumes engine events). No ML classifiers — the CTR-GCN/ST-GCN/YOLO work
stays parked in `ml-training/` as a research track exactly as v1 §1.3
ruled; the rule engine is the product. No server code — the sync
endpoint's contract is restated here only so the engine's output is
unambiguous.

### 1.3 The six invariants (violating any of these is a build failure, not
a style issue)

**I1 — Purity.** `@app/engine` imports nothing platform-specific: no DOM,
no React, no React Native, no Node APIs, no timers, no `Date.now()`. Time

enters only through frame timestamps. This is what lets the identical code
run in the browser, in Hermes on a phone, and in the Node test runner.

**I2 — Determinism.** Same frame sequence in → same events out,
bit-for-bit, on every platform, every run. No randomness, no wall-clock
reads, no locale-dependent formatting. Determinism is what makes golden
traces (§7) and server-side replay audits (v1 §14) possible at all.

**I3 — One canonical skeleton.** The engine consumes exactly the BlazePose
33-landmark layout, on every platform. If a future mobile pose provider
emits a different layout, the *adapter* converts it before the engine ever
sees it; the engine never branches on platform.

**I4 — Versioned everything.** Every session records `engineVersion`
(semver of the package) and `defsVersion` (bundle number) — both already
appear in the v1 §5.3 sync payload. A definition declares
`minEngineVersion`; a client whose engine is older simply doesn't offer
that exercise. No silent behavioral drift, ever.

**I5 — Performance budget.** Per-frame evaluation (stages 2–8, i.e.
everything after pose inference itself) must run in **≤ 3 ms p95 on a
mid-range Android (₹12k class)** and allocate no growing memory across a
30-minute session. Pose inference (MediaPipe/BlazePose) is outside this
budget — it dominates and is the pose provider's cost. The budget is
enforced by a benchmark test in CI (§7.6), not by hope.

**I6 — Fail soft, never silently wrong.** Missing landmarks, NaN, dropped
frames, fps collapse — every degraded input maps to a defined behavior in
this spec (usually: hold state, don't count, surface a visibility hint).
An exception escaping the engine is a P0 bug; an incorrectly counted rep
because inputs were garbage is also a bug. The correct response to garbage
is *no decision*, exactly the principle your current `RepCounter.update()`
already applies when the angle is `None`.

---

## 2. Canonical data contracts

### 2.1 `PoseFrame` — the engine's only input during a set

**Since 2026-10-31 (§11.8):** a session takes a `CameraFrame`, a `PoseFrame` plus the picture's `aspect`. A trace header also carries `aspect`, though the example in §7.1 does not show it; rep numbers in §4 and §8.1 are the old ones, and the definition files hold today's.

One frame from the pose provider:

```jsonc
{
    "t": 123456.7,          // monotonic ms since session start (float). NOT
wall-clock.
    "kp": [ [x, y, z, vis], /* × 33 */ ]
}
```

Landmark semantics (identical to what MediaPipe Tasks gives you today, and
what your `KP` map in `angles.py` indexes):

| Field | Range / convention |
|---|---|
| `x`, `y` | Normalized image coordinates in [0, 1]. Origin top-left, **y
increases downward** (your elevation code already depends on this: "risen
above standing" = y decreased). |
| `z` | BlazePose relative depth, roughly hip-origin, same scale as x.
Used sparingly (§3.4) — it is the noisiest channel. |
| `vis` | Visibility/presence score [0, 1]. The engine's visibility gate
(§3.2) uses your existing threshold of **0.3**. |
| Index layout | BlazePose 33: 0 nose … 11/12 shoulders, 13/14 elbows,
15/16 wrists, 23/24 hips, 25/26 knees, 27/28 ankles, 29/30 heels, 31/32
foot index. The engine ships this index map as a frozen constant; it is
the same table your `angles.py` `KP` dict encodes. |

Frame-rate contract: the engine accepts **8–40 fps** and adapts (all
temporal logic below is specified in milliseconds, then converted to
frames using measured inter-frame deltas — never hardcoded frame counts at
an assumed fps). The target remains ~15 fps analysis / ~30 fps overlay,
exactly your current web throttling; those numbers now live in the *pose
provider adapters*, not in the engine.

### 2.2 Mirroring and left/right policy (this bites every camera app — pin
it now)

- "left_*" always means the **person's anatomical left**, which is
MediaPipe's convention. It usually appears on the *right side of the
image* for a front-facing camera.

- Front cameras typically render a mirrored *preview*. The rule: **mirror
only the drawn overlay, never the coordinates.** The engine always
receives un-mirrored provider coordinates. (Your current pipeline already
behaves this way implicitly; making it a stated rule prevents the classic
mobile bug where someone mirrors the landmark array to "fix" the overlay
and silently flips every left/right and valgus sign.)
- Signals that live in image-space (valgus x-positions) keep your
documented convention: signs are in image space, and the
*baseline-relative delta* is what carries meaning — which is precisely why
your `standing_baseline` calibration design is correct and survives
unchanged.

### 2.3 Session inputs

A session is created with: the resolved **ExerciseDefinition** (already
parsed and lint-validated, §4), optional **carry-over calibration** from a
previous set of the same exercise in the same workout (so set 2 doesn't
recalibrate — your `active_sessions` reconnect-persistence behavior,
reproduced locally), and an optional **user profile hint** block
(reserved: height, mobility limitations — v2 territory, ignored by engine
v1).

### 2.4 Outputs — three event levels plus one document

**FrameResult** (every analyzed frame; feeds the overlay and live UI):
`phase`, `repCount`, `isActive`, `view`, `visibilityOk`, `liveCue`
(nullable message key), `signals` (the small set the definition declares,
for debug/telemetry overlays), `calibrationState` (`pending | ready`).

**RepEvent** (at the moment a rep is credited): `repIndex`, `score`
(0–100), `faults` (array of fault ids observed in that rep cycle),
`durationMs`, `phaseTimings` (ms in descent/bottom/ascent), `romExtreme`
(e.g. min knee angle reached), `view`.

**HoldTick / HoldEvent** (isometric family only): accumulated qualifying
ms, in-band or out-of-band, ended-hold summary.

**SetSummary** (at set end — this is *the only thing that leaves the
device*, byte-compatible with v1 §5.3):

```jsonc
{
    "exercise": "squat", "setIndex": 1, "reps": 12, "durationMs": 48000,
    "avgFormScore": 84, "repScores": [90, 88, 76, ...],
    "faultCounts": { "shallow_depth": 2, "knee_valgus": 1 },
    "tempoMsAvg": 3900,
    "romStats": { "metricMinAvg": 96 },
    "view": "side",
    "holdMs": null,                       // isometrics: qualifying hold time
    "calibration": { "usedStandingBaseline": true, "chairDepthTarget": null
},
    "engineVersion": "1.0.0", "definitionVersion": 5
}
```

Design note: per-rep scores stay as a small array inside the set (matches
v1 §7.1's "no billion-row rep_events table"); everything a screen or a gym
report needs is derivable from SetSummary.

---

## 3. The pipeline — eight stages, fully specified

Order per frame: **ingest → condition → view → signals → calibration → FSM
→ faults → score/emit.** Each stage below states its algorithm, its
parameters with defaults, and its failure behavior. Parameters marked ⚙
are overridable per-definition; everything else is engine-global.

### 3.1 Ingest & validation

Port of your `_valid_keypoints` verbatim: exactly 33 entries, each with ≥4
finite numbers (NaN check `v !== v`). Additionally: `t` must be finite and
strictly greater than the previous frame's `t` (out-of-order frames are
dropped, counted in a session diagnostic). An invalid frame is **dropped
silently** — state holds, nothing counts, no event. Three consecutive
invalid frames flip `visibilityOk=false` on FrameResult so the UI can show
"step back into frame" (your existing "cannot see your legs clearly"
behavior, generalized).

### 3.2 Conditioning: smoothing + visibility gating

- **Angle smoothing:** rolling mean over a **7-frame window** — your
`RepCounter.angle_buffer` value, kept. Implemented as a per-signal ring
buffer; window is time-aware (falls back to fewer samples at low fps
rather than stretching latency).
- **Two smoothing channels, deliberately:** FSM/fault evaluation reads
*smoothed* signals; the **elevation signals used for airborne detection
read raw** values with only a 3-frame spike filter. Reason: a 7-frame mean
at 15 fps is ~470 ms of lag, and a jump-squat flight phase is often
300–500 ms — heavy smoothing would erase the very event you're detecting.
Your current server code effectively gets away with this because elevation
is computed per-frame from geometry; the engine makes the raw-path
explicit so nobody "optimizes" it away later.
- **Visibility gating with hysteresis:** a landmark is *usable* when `vis
≥ 0.30` (your threshold) and becomes *unusable* only when `vis < 0.15` —
the 0.15 gap stops flicker at the boundary from toggling signals on/off
every frame. A signal whose required landmarks are unusable returns `null`
for the frame; consumers of `null` follow §3.6's no-decision rule.

### 3.3 View classifier

Direct port of your `detect_view` — it is measured against labeled clips
and the clusters don't overlap, so it stays:

- Reference height = |ankle_y − shoulder_y| (distance-invariant
normalizer).
- `shoulder_width_norm` and `hip_width_norm` = x-spans divided by that
height.
- **side** if both < 0.15 · **front** if shoulder > 0.20 or hip > 0.15 ·
else **unknown**. Requires shoulders, hips, one ankle visible; otherwise
**unknown**.

Two engine-level additions:

1. **Hysteresis:** the reported view changes only after the new
classification persists **10 consecutive frames** (~0.7 s at 15 fps).
Prevents mid-rep view flapping when someone rotates slightly, which would
otherwise toggle view-scoped faults (valgus) on and off within one rep.
2. **View policy per definition** (⚙): `views: ["front","side"]` plus
`preferredView` and `requireView` flags. If a definition *requires* a view

(e.g. valgus coaching genuinely needs front), the UI gets a `liveCue:
"cue.turn_to_front"` instead of silently skipping checks. `quarter` (~45°)
is not a v1 output class — your measured clusters are binary + unknown; a
quarter stance lands in `unknown` and simply gets the view-agnostic
checks, which is safe. (Recorded as a v1.1 candidate, not scope creep
now.)

### 3.4 Signal library v1

A *signal* is a named, typed, per-frame scalar with a declared formula,
view validity, smoothing channel, and calibration dependency. Definitions
declare which signals they need; the engine computes **only those** (perf
budget I5). The v1 library — 22 signals — covers every exercise in §6.
Formulas are exact where ported from your code.

| # | Signal | Formula / source | Valid views | Needs calibration | Notes
|
|---|---|---|---|---|---|
| 1–6 | `knee_L/R`, `hip_L/R`, `elbow_L/R` | Interior angle at joint via
your 3-point `calculate_angle` (arccos of normalized dot product, degrees)
| any | — | The workhorses. `hip` = shoulder–hip–knee. |
| 7–8 | `shoulder_L/R` | Interior angle elbow–shoulder–hip | any | — |
Drives raises, presses, jacks. |
| 9 | `knee_avg` | Mean of visible knee angles (1 or 2) | any | — | Your
`_analyze_squat` uses exactly this. |
| 10 | `trunk_incline` | Angle of shoulder→hip vector from vertical,
degrees; prefers left pair, falls back right — your
`incline_from_vertical` | any (best side) | — | 0 = upright. |
| 11 | `shin_incline` | Knee→ankle vector from vertical, same helper |
side | — | Used in *relative* lean checks (trunk vs shin). |
| 12–13 | `valgus_L/R` | `(knee_x − ankle_x) / hip_width` — your
validated-notebook formula, image-space sign | front | — | Raw stance
value. |
| 14–15 | `valgus_delta_L/R` | Raw minus **standing-baseline** value |
front | standing_baseline | Negative = inward drift. The only valgus
numbers rules may reference. |
| 16 | `hip_elevation` | `(baseline_hip_y − hip_y) / torso_height`, **raw
channel** | any | standing_baseline | Positive = airborne rising. Your
jump-squat signal, normalized exactly as captured by
`_StandingCalibration`. |

| 17 | `ankle_elevation` | Same construction on ankles, raw channel | any
| standing_baseline | Confirms true flight (both feet leave). |
| 18 | `body_line` | Angle at hip between shoulder→hip and hip→ankle
vectors; 180 = straight body | side | — | Plank/push-up sag-or-pike. Your
current plank rule (`left_hip` 160–180) is this signal by another name. |
| 19 | `elbow_under_shoulder` | \|elbow_x − shoulder_x\| / torso_height |
side | — | Plank stacking cue. |
| 20 | `cadence` | Cycle events per minute from the FSM (§3.6 cadence
mode) | any | — | Derived, not geometric. |
| 21 | `stillness` | Windowed (700 ms) mean displacement of hip+shoulder
midpoints, torso-normalized | any | — | Hold quality for
isometrics/stretch holds; also the "person is set up and ready" detector.
|
| 22 | `symmetry_knee` / `symmetry_elbow` | \|L − R\| of the smoothed
pair, degrees | front | — | Uneven press/curl/squat cue; only evaluated
when both sides usable. |

Reliability annotations ship with the library (and drive the risk notes in
§6): `z` is used by **no** v1 signal (too noisy — rotation-type exercises
are handled via x-span oscillation instead, see russian twist in §6);
prone/supine poses (superman, cobra, bridges) reduce landmark confidence,
so their definitions require the side view and lean on hip/knee/shoulder
angles that survive it.

Adding a signal later = adding one pure function + its row here + trace
coverage. Signals are versioned with the engine (I4), not with
definitions.

### 3.5 Calibration modules

Calibration exists so checks are *relative to this person's own body and
setup* rather than absolute cutoffs — the single smartest property of your
current squat system, generalized. Three modules in v1:

**C1 `standing_baseline` — port, unchanged semantics.** Arms automatically
when smoothed knee ≥ **160°** (`STANDING_KNEE_MIN`); captures after **8
consecutive** qualifying frames; buffers reset on any non-qualifying frame
— your exact `_StandingCalibration` state machine. Captures: `valgus_L/R`
baselines (front view), `hip_y`, `ankle_y`, `shoulder_y`, and
`torso_height = |shoulder_y − hip_y|`. Lifetime: the exercise session;

**carried across sets** of the same exercise in the same workout (§2.3),
matching today's reconnect-surviving server sessions. Invalidations that
force re-capture: view flips front↔side, or subject-lost for > 3 s (the
person who walks back into frame may be standing elsewhere).

**C2 `adaptive_target` — port of chair-depth calibration.** Observes the
metric extreme (min knee angle) across the **first 2 completed reps**,
sets `session_target` = mean of those extremes, clamped to a
definition-declared range (⚙ chair squat: clamp [80°, 120°], fallback
**100°** = your `CHAIR_FALLBACK_TARGET`). Until it fires, scoring uses the
fallback — precisely today's early-rep behavior. Declared generically so
any "target-depth, not max-depth" exercise (step-up height, wall-sit
angle) can reuse it.

**C3 `floor_reference` — new, tiny.** For supine/prone starts (glute
bridge, superman, leg raises): captures resting `hip_y` / `shoulder_y`
during the first **1 s of stillness** (signal 21 below threshold). Gives
bridges and leg raises the same "relative to your own setup" quality —
camera height and mat position stop mattering.

UI contract: `calibrationState: "pending"` on FrameResult until required
modules are ready; the UI shows the "stand still facing the camera" beat
your users already experience implicitly. Faults that depend on an unready
calibration are **not evaluated** (no decision on missing data, I6) —
depth and rep counting still work, exactly as today.

### 3.6 Rep & hold state machines

One generic FSM, four modes (⚙ `rep.mode`). All modes share the
anti-garbage guards, which are straight ports of your `RepCounter`
hardening:

- Null metric this frame → **hold state, count nothing, mark
`isActive:false`** (your None-angle rule).
- Debounce: state must persist **≥ 3 frames down / ≥ 2 frames up**
(time-normalized at low fps).
- **Minimum rep interval 450 ms** engine-wide, and per-definition
`minRepMs` / `maxRepMs` (⚙) on top — the same numbers the server later
uses for plausibility validation (v1 §14), so honest clients can't trip
anti-cheat.

- **Bilateral gate** (⚙, on by default for two-leg knee metrics): the
*other* knee must be ≤ **150°** when both are visible — your
one-legged-phantom-squat rejector, kept, including its
fall-back-to-single-knee-when-occluded behavior.

**Mode A — `alternating_threshold`** (squats, push-ups, curls, presses…).
Metric + `upAt`/`downAt` hysteresis + `countOn: "up" | "down"`. Phase
model derived for free: `top` (≥ upAt), `descent` (falling between),
`bottom` (rising-edge of local minimum, captured as the ROM-extreme
event), `ascent`. Faults may scope to phases; "at bottom" faults evaluate
once per rep at the captured extreme (this is how depth scoring becomes
per-rep instead of per-frame noise).

**Mode B — `hold`** (plank, wall sit, side plank, stretch holds). Enter
qualifying hold when metric inside `holdBand` **and** `stillness` below
threshold for `enterMs` (default 700 ms); accumulate qualifying ms; exit
when out-of-band for `exitMs` (default 500 ms — brief wobbles don't reset
a plank, which is today's biggest hold-UX complaint pattern in every
competitor). Emits HoldTicks (UI timer) and per-hold summaries. "Reps" for
isometrics = number of qualifying holds; the headline number is `holdMs`.

**Mode C — `alternating_sides`** (lunges, Bulgarian split squat, step-ups,
cycling crunch). Two Mode-A sub-machines, one per side; frame routes to
the side whose metric is *more flexed*; total = L + R with per-side counts
kept (the UI can show 6+6). A side-switch mid-descent voids that partial
rep (no double-count exploit, no confusion when someone alternates legs
freely).

**Mode D — `cadence`** (jumping jacks, high knees, mountain climbers,
skipping…). Counts *cycles* of a periodic signal: rising-edge crossings of
the signal's own rolling midline, accepted only when peak-to-trough
amplitude ≥ `minAmplitude` (⚙) and instantaneous cadence within
`[minCadence, maxCadence]` (⚙). Robust to the ROM sloppiness that's
*normal* in conditioning moves, and cheap. Reports cadence (signal 20) for
pace cues.

### 3.7 Fault rules — the DSL

A fault rule is data. Full shape:

```jsonc
{
    "id": "knee_valgus",
    "view": "front",                    // optional; omit = any view
    "phase": ["descent", "ascent"],     // optional; omit = any phase
    "when":   "valgus_delta_min < -0.15",// condition (grammar below)
    "sustainMs": 0,                     // condition must hold this long (0
= instant)
    "perRep": true,                     // fire at most once per rep cycle
    "severity": 20,                     // score deduction weight (§3.8)
    "severe": "valgus_delta_min < -0.30", // optional: forces rep
'incorrect' regardless of score
    "msg": "fault.squat.valgus",        // message key — localization &
voice for free
    "cueCooldownMs": 4000               // don't re-speak/re-show within
this window
}
```

**Condition grammar** (kept deliberately small — every operator below is
required by some exercise in §6, and nothing else is included):
comparisons `< <= > >= ==` between a signal reference and a number;
boolean `&&`, `||`, parentheses; signal refs may take per-rep aggregates
`_min`, `_max`, `_avg` (evaluated at rep completion, e.g. `knee_avg_min >
130` = your shallow-depth check) or calibration refs (`target`, from C2,
e.g. `knee_avg_min > target + 25` = your chair shallow-margin check).
That's the whole grammar. It is parsed **once at definition load** into an
expression tree — zero per-frame parsing (I5). The linter (§9.2) rejects
unknown signals, view-invalid signals (valgus in a side-only definition),
and unsatisfiable ranges at authoring time, not at runtime in a gym.

**Runtime semantics.** Frame-scoped rules evaluate on smoothed signals
each frame within their phase/view scope, honoring `sustainMs` (a lean
must persist ~300 ms to fault — single-frame noise never speaks).
Rep-scoped rules (`_min/_max/_avg`, `perRep`) evaluate exactly once at rep
completion. Fired faults join the current rep's fault set; `severe`
conditions additionally mark the rep incorrect — the generalization of
your `severe_faults` list (trunk > 60° and valgus < −0.30 both port as
`severe` expressions).

**Coaching output policy — port of your best UX decision.** At most **2
corrections** surfaced at a time, deduplicated, ordered by severity —
exactly your `deduped[:2]`. Voice gets only the single worst, throttled by
`cueCooldownMs`. Message *keys*, not strings: the engine emits
`fault.squat.depth`; the client's locale table renders
English/Hindi/Assamese text and TTS. Appendix A seeds the key catalog from
your current correction strings so nothing regresses.

### 3.8 Scoring

Two-layer model that reproduces your squat scorer exactly and generalizes
it:

**Layer 1 — component curves.** A definition declares scoring components,
each mapping a signal (or rep-aggregate) through a **piecewise-linear band
curve** — the declarative form of your `_score_depth` /
`_score_trunk_lean` / `_score_valgus` functions. Example, squat depth,
which is *numerically identical* to `_score_depth`:

```jsonc
{ "component": "depth", "input": "knee_avg_min",
 "curve": [ [100, 100], [130, 30], [155, 0] ],     // ≤100°→100 pts …
≥155°→component inactive
 "inactiveAbove": 155 }                               // standing = no depth
opinion (your None)
```

Trunk lean ports as `[[45,100],[75,0]]` (100 down to 0 across your 30°
falloff); valgus as a curve on `|valgus_delta_min|`:
`[[0.15,100],[0.30,0]]`, inactive for outward drift. Chair depth uses C2's
`target`: full credit ≤ `target+10`, linear to 40 at `target+25`, then
your low-credit tail — the three chair constants (`TOLERANCE 10`,
`SHALLOW_MARGIN 25`, standing cutoff 155) become curve parameters.

**Layer 2 — aggregation.** Per-rep score = **mean of active components**
(your rule), **80 neutral** when none are active (your
standing-between-reps rule), floored at a definition `floor` (default 0;
squat keeps behavior via curves). `formCorrect` per rep = score ≥ **70**
and no `severe` fault — verbatim. Set `avgFormScore` = mean of rep scores.
Session **Form Score™** (the v1 §21 retention anchor) = exposure-weighted

mean across the workout — computed by the engine so web, mobile, and the
server's audit replays can never disagree about the headline number.

Isometrics score differently (they have no reps): hold score = `% of hold
time in-band` (0–100) with a stillness bonus band (up to +10, capped 100);
definition declares the band. Wall-sit example in §6.

### 3.9 Emission & the set lifecycle

`startSet(definition, carryOverCalibration?) → feedFrame(PoseFrame) →
endSet() : SetSummary`. `endSet` is idempotent; an abandoned set (app
killed) is reconstructed from the last emitted RepEvents by the client
shell — the engine additionally exposes `snapshot()` (plain-JSON state)
every 5 s to the shell for exactly this, replacing the server-side session
store's crash-resilience role.

---

## 4. The Exercise Definition schema

Field-by-field. One definition = one exercise = one JSON document,
validated by the linter (§9.2) before it can be published. (Schema
formalized as JSON-Schema/Zod in `packages/shared` — the table below is
the human contract.)

| Field | Type / constraints | Meaning |
|---|---|---|
| `key` | slug, unique, immutable | e.g. `chair_squat`. Aliases list
absorbs your existing plural keys (`chair_squats`) so old clients/URLs
keep working. |
| `version` | int, monotonic | Bumped on any behavioral change. Appears in
every SetSummary. |
| `minEngineVersion` | semver | Client gate (I4). |
| `family` | enum of §5 | Template this definition instantiates. |
| `name`, `muscles`, `equipment`, `difficulty`, `mediaRef` | catalog
metadata | Carried for the library UI; not read by the engine. |
| `views` | array: front/side | Allowed views. |
| `preferredView`, `requireView` | slug / bool | §3.3 policy;
`requireView` triggers the turn-cue. |

| `calibration` | array of C1/C2/C3 refs + params | e.g. `[{ "module":
"adaptive_target", "clamp": [80,120], "fallback": 100, "observeReps": 2
}]`. |
| `signals` | array of §3.4 names | Everything the engine must compute.
Linter cross-checks every rule/curve reference against this list. |
| `rep` | object | `mode` (A–D §3.6) + mode params: `metric`, `upAt`,
`downAt`, `countOn`, `minRepMs`, `maxRepMs`, `bilateralGate`, `holdBand`,
`enterMs`, `exitMs`, `cadenceSignal`, `minAmplitude`, `minCadence`,
`maxCadence`, `perSide`. |
| `phases` | array | Names for Mode A phases (UI + fault scoping). |
| `faults` | array of §3.7 rules | The coaching brain. |
| `scoring` | object | Components with curves (§3.8), `floor`, `neutral`
(default 80), `correctAt` (default 70), isometric band if Mode B. |
| `setup` | object | Pre-set guidance: `cameraHint` key ("place phone
sideways, 3 m away, full body visible"), `positionCheck` (a boolean signal
condition that must hold before the set arms — e.g. body horizontal for
planks). Kills the #1 real-world failure mode: wrong camera placement. |
| `safety` | object | `contraindicationNote` key + `maxRecommendedReps`
(UI nudge only, never a hard block). |
| `status` | draft / beta / live | Publishing state (§9.3). |

**Worked example — `squat` v5, expressing today's Python behavior
exactly** (this is the parity target for §7.5; abbreviated to the
load-bearing parts):

```jsonc
{
    "key": "squat", "version": 5, "minEngineVersion": "1.0.0", "family":
"squat_pattern",
    "tracking": "pose",
    "views": ["front", "side"], "preferredView": "side", "requireView":
false,
    "calibration": [{ "module": "standing_baseline" }],
    "signals": ["knee_avg", "knee_L", "knee_R", "trunk_incline",
                  "valgus_delta_L", "valgus_delta_R"],
    "rep": { "mode": "alternating_threshold", "metric": "knee_avg",
             "upAt": 160, "downAt": 100, "countOn": "up",
             "minRepMs": 900, "maxRepMs": 12000, "bilateralGate": 150 },
    "phases": ["standing", "descent", "bottom", "ascent"],
    "faults": [

         { "id": "shallow_depth", "when": "knee_avg_min > 130", "perRep": true,
          "severity": 25, "msg": "fault.squat.depth" },
         { "id": "trunk_lean", "when": "trunk_incline > 45", "sustainMs": 300,
          "severe": "trunk_incline > 60", "severity": 20, "msg":
"fault.squat.lean" },
         { "id": "knee_valgus", "view": "front", "phase": ["descent","ascent"],
          "when": "valgus_delta_min < -0.15", "severe": "valgus_delta_min <
-0.30",
          "perRep": true, "severity": 20, "msg": "fault.squat.valgus" }
    ],
    "scoring": {
         "components": [
          { "component": "depth", "input": "knee_avg_min",
              "curve": [[100,100],[130,30],[155,0]], "inactiveAbove": 155 },
          { "component": "trunk", "input": "trunk_incline",
              "curve": [[45,100],[75,0]] },
          { "component": "valgus", "input": "abs(valgus_delta_min)", "view":
"front",
              "curve": [[0.15,100],[0.30,0]], "inactiveWhenPositiveDrift": true
}
         ],
         "neutral": 80, "correctAt": 70
    },
    "setup": { "cameraHint": "setup.squat.camera" },
    "status": "live"
}
```

**`tracking` (added v1.1):** `"pose" | "timer"`, default `"pose"`. Your
seed already contains one non-camera entry (Brisk Walking, `ai_supported:
false`), so the schema must represent it honestly rather than pretending
every catalog row is pose-tracked. `"timer"` entries carry no
`signals`/`fsm`/`faults`/`scoring` blocks — the linter *rejects* them if
present — and the app renders duration logging instead of the camera flow.
This is also the future home of GPS-tracked entries on mobile (`"gps"`
reserved, not implemented). One enum field now prevents a class of "why is
the camera opening for walking?" bugs later.

---

## 5. The 12 family templates

A template = a pre-filled definition (FSM mode, phase model, default fault
set, required signals, calibration, view policy) exposing a small
parameter surface. Authoring exercise #23 means picking its template and
filling parameters — hours, not weeks. v1 sketched ~11 families; building
the real mapping against your actual catalog (§6) refined that to **12** —
the deltas: bridges split from hinge (supine FSM + C3, not standing),
holds split from mobility (a plank and a hamstring stretch share an FSM
but not a fault philosophy), single-joint isolations unified
(curl/extension/raise/calf-raise are one template with the metric
swapped), and a dedicated cadence family for conditioning moves.

| # | Template | FSM mode | Default metric | Core default faults | Calib.
| Views |
|---|---|---|---|---|---|---|
| F1 | `squat_pattern` | A | `knee_avg` 160/100 | shallow depth, trunk
lean, valgus (front) | C1 | front+side |
| F2 | `hinge` | A | `trunk_incline` (hip-driven: down = incline rises
while knees stay > 140) | knees-bend-too-much (turns it into a squat), ROM
short, jerk (tempo min) | C1 | **side req.** |
| F3 | `bridge_supine` | A (inverted: countOn "up" = hips peak) |
`hip_elevation` vs C3 floor | incomplete lockout (hip angle < 160 at top),
feet drift, hold-at-top missing | C3 | side req. |
| F4 | `lunge_split` | C (per-side) | front `knee` 160/100 | front knee
past toe (shin incline > 25 side-view), torso lean, shallow back knee | C1
| side pref. |
| F5 | `push_horizontal` | A | `elbow_avg` 160/90 | half reps (elbow_min >
110), hip sag (body_line < 160), hip pike (> 195 equiv.), flared symmetry
| — | side req. |
| F6 | `push_vertical` | A | `elbow_avg` 160/90 | incomplete lockout,
asymmetric press (symmetry_elbow > 15), trunk lean-back > 20 | C1 | front
pref. |
| F7 | `pull` | A | `elbow_avg` 160/70 | partial ROM, kip (hip_elevation
oscillation), chin-short | C1 | front |
| F8 | `isolation_single_joint` | A | configured joint (elbow / shoulder /
heel-elev.) | partial ROM both ends, swing (trunk_incline oscillation >
10), speed | C1 for elevation variants | front/side per exercise |

| F9 | `core_dynamic` | A or C | `hip_avg` or knee-to-chest proxy | ROM
short, momentum (maxCadence), lower-back arch (body_line on leg raises) |
C3 | side req. |
| F10 | `hold_isometric` | B | exercise band (body_line 160–180 plank;
knee 80–100 wall-sit) | out-of-band (implicit), sag/pike cues, elbow
stacking | C1/C3 | side (plank), front (wall-sit ok) |
| F11 | `cadence_conditioning` | D | exercise periodic signal | amplitude
too small ("knees higher"), cadence out of band | C1 | front pref. |
| F12 | `mobility_hold_flow` | B (or D for cat-cow) | pose-specific band,
generous | none scored harshly — coaching tone is encouragement + hold
timer; score = hold time attained | — | per pose |

Template defaults are starting values; every concrete exercise tunes via
traces (§7). F12 deliberately has a different *product* posture: stretches
are guided-and-timed, not graded — grading a hamstring stretch's ROM
without knowing the user's history reads as punishment, and these are your
retention-friendly rest-day content (v1 §21 #14 territory).

---

## 6. The complete catalog mapping — every exercise, its template, its
starting parameters, its risks

Ground truth (verified, v1.1): the canonical catalog is
`scripts/seed_exercises.py`, which seeds **exactly 58 exercises** into
Mongo — matching your dashboard count. The earlier "57" was an artifact of
counting media *filenames*: several misspelled GIF basenames (`hillraise`
→ Heel Raises, `soldierpress2.gif` → Shoulder Press's second demo,
`hamstring2.gif` → Hamstring Stretch's second demo, `truckjump` → Tuck
Jumps) are media aliases inside `frontend/src/utils/exerciseMedia.js`, not
separate exercises — confirmed by decoding the GIF frames themselves. Two
seeded exercises (**Mountain Pose**, **Brisk Walking**) are hidden by the
frontend's `REMOVED_EXERCISES` set, so the visible library is 56; both
remain in this mapping because they exist in the system of record and need
an explicit migration decision (§6, Tier 3). `arnold_shoulder_press` has a
rep-counter config but is **not** in the 58 — it's noted as a ready-made
expansion candidate, not counted.

**Tiers:** T1 = the 12-exercise gym-demo set (v1 Phase 4 bar) — chosen for
landmark reliability, camera simplicity, and coverage of the movements a

skeptical trainer will actually test. T2 = next 17. T3 = remainder.    ✅=
validated logic exists today and ports with its numbers.

**Tier 1 — the demo dozen**

| Exercise | Family | Rep metric & thresholds | Primary faults (starting
values) | View / Calib | Risk notes |
|---|---|---|---|---|---|
| squat ✅ | F1 | knee_avg 160/100, count up | depth >130 · lean >45
(severe 60) · valgus −0.15/−0.30 | F+S / C1 | None — parity target. |
| chair squat ✅ | F1 | knee 155/110 | shallow > target+25 · lean: >50
**and** trunk−shin >20 | F+S / C1+C2 | None — parity target. |
| jump squat ✅ | F1+airborne | knee 160/130 | no-flight (hip_elev <0.15
in cycle) · stiff landing (knee >130 at touchdown) · shallow load (<40°
flex) · lean 50(+shin 15)/55 front | F+S / C1 | Raw-channel elevation
(§3.2) is mandatory. |
| push-up | F5 | elbow 160/90 (your config) | half-rep elbow_min>110 · hip
sag body_line<160 (your 160–180 rule) · pike | S req / — | Wrist landmarks
jitter on the floor — metric uses elbows only. |
| wall push-up | F5 | elbow 155/95 | half-rep · hips-to-wall
(trunk_incline < 10 means standing too upright) | S / — |
Beginner-critical for gym demos; easiest camera setup in the catalog. |
| lunge | F4 | front knee 160/100 (your config) | front-knee-past-toe
shin>25 · torso lean >20 · back-knee shallow | S pref / C1 |
Side-detection of *which* leg is forward comes free from Mode C routing. |
| glute bridge | F3 | hip_elevation vs floor, top = lockout | no lockout
(hip angle <160 at peak) · partial height (<60% of calibrated best) | S
req / C3 | Supine landmark confidence drops — require side, mark first
release beta. |
| plank | F10 | hold: body_line 160–180 (your band) | sag <160 · pike
>posture-max · elbow not under shoulder | S req / — | Your existing rule
set maps 1:1 to the hold band. |
| wall sit | F10 | hold: knee 80–100 | too-high knee>110 sustained · heels
lifting (ankle_elev) | F or S / C1 | Very reliable; great demo. |
| bicep curl | F8 (elbow) | elbow 150/60 (your config) | partial ROM
(min>70 or max<140, your 50–160 band) · swing trunk osc >10 | F / C1 |
Dumbbell occlusion of wrist is fine — elbow drives everything. |
| shoulder press | F6 | elbow 160/90 (your config) | lockout short
(max<160, your 80–170 band) · asym >15° · lean-back >20 | F / C1 | |

| high knees | F11 | cadence on knee_L/R alternation | amplitude: knee
must pass hip height ("higher!") · cadence <100/min | F / C1 | Amplitude
via hip-relative knee_y — visibility-robust. |

**Tier 2 — next 17** (compressed: metric → faults → view · risk)

| Exercise | Family | Spec seed |
|---|---|---|
| deadlift (RDL pattern) | F2 | hip-hinge: trunk_incline rises to 60–90
while knee stays >140 → faults: knees-collapse-to-squat (knee<120
mid-rep), ROM short, tempo-jerk · **S req** · Honest limitation, stated
in-app: spine *rounding* is not directly measurable from 33 landmarks — we
coach hinge *pattern*, and say so. Never oversell; trainers respect the
honesty in a demo. |
| hip thrust | F3 | as glute bridge with bench setup hint; lockout hip
≥170 · S · bench occludes hips at bottom — positionCheck gates start. |
| bulgarian split squat | F4 | per-side, front knee 160/95; balance fault
via stillness spikes · S · rear-foot elevation makes ankle vis low —
metric ignores rear ankle. |
| step up | F4 | per-side knee 160/100 + hip_elevation gain; fault:
push-off-with-floor-leg (bilateral gate inverted) · S · needs C2-style
height target — reuse `adaptive_target` on hip_elevation. |
| calf raises | F8 (heel-elev) | heel/ankle_elevation vs C1, up/down on
elevation band | partial raise, bounce (maxCadence) · S · smallest ROM in
catalog — raw channel + generous bands; beta until traces confirm. |
| crunch | F9 | shoulder-lift proxy (shoulder_y drop vs C3) or hip angle
140/110 · faults: neck-pull unobservable (excluded — don't fake it),
momentum cadence cap · S. |
| leg raises | F9 | hip angle 170/95 lying · lower-back arch via body_line
during descent · S / C3. |
| mountain climber | F11 | cadence on alternating knee-to-chest;
plank-line fault from F10 rules concurrently · S · the one exercise
combining two templates' fault sets — supported: faults are just rules. |
| jumping jack | F11 | cadence on wrist-above-head + stance width
oscillation; amplitude faults ("arms all the way up") · F. |
| superman | F9 (prone) | chest+thigh elevation vs C3 floor, hold-ish reps
· S req · prone = worst-case landmark confidence; **beta**, generous
thresholds. |
| side plank | F10 | body_line lateral (shoulder-hip-ankle) 160–180,
per-side holds · S · elbow-under-shoulder check reused. |

| tricep dips | F6 | elbow 160/80; shoulder-shrug fault (shoulder_y rise)
· S · bench occlusion — camera hint critical. |
| lateral raises | F8 (shoulder) | shoulder abduction 20/80–90; fault:
shrug, swing, over-raise >100 · F. |
| russian twist | F9 (rotation) | oscillation of shoulder-line x-span
(side-to-side), Mode D counting; fault: feet-down (if variant), tempo · F
· rotation via x-span oscillation, **not z** (I-noisy) — twist *depth* is
approximate; framed as tempo/count coach. |
| tricep extension | F8 (elbow, overhead) | elbow 160/70 overhead;
elbow-flare via symmetry+elbow_x drift · S. |
| lunge jump | F4+D hybrid | per-side landing detection + flight (hip_elev
raw) · S · uses jump-squat's airborne module verbatim. |
| skipping rope | F11 | cadence on ankle/hip elevation micro-oscillation;
rope invisible — count jumps, coach rhythm only, never "form" · F · set
expectations in-app copy. |

**Tier 3 — remaining 29** (one line each; 28 pose-tracked through the same
pipeline, 1 timer-only)

pull-up (F7 — hardest camera story in the catalog: bar height forces
low-angle camera; kip detection via hip_elevation oscillation; ship late,
beta, with explicit camera hint) · bench press (F5 side-view low camera;
bar path not visible — elbow ROM + tempo only, stated honestly) · pike
push-up (F6) · resistance band pull (F7, wrist-x span 0.4→1.1
torso-widths) · burpees (F11 composite cycle: floor→jump detection chain)
· plank jack (F11 + F10 concurrent) · skater jump (F11 lateral hip_x
oscillation) · tuck jump *(media alias `truckjump` — confirmed from GIF
frames)* (F11 + airborne + knee-to-chest amplitude) · jogging in place
(F11) · flutter kick (F9 cadence on alternating ankle_y, small amplitude —
beta) · bicycle crunch (F9 per-side) · seated leg raise (F9) · heel raise
*(media alias `hillraise` — GIF frames show unsupported standing heel
raise; distinct catalog entry from Calf Raises, which is the supported
variant)* (F8, elevation vs C1, generous bands, beta until traces) · **arm
circles** (F11/F8 hybrid: wrist circular oscillation via wrist_y + wrist_x
phase, Mode D cadence; amplitude fault "full circles" via wrist-path span;
F view — trivially reliable, good warm-up demo) · **mountain pose** (F12
posture hold: stillness score + trunk_incline < 5° + arms-at-side;
currently hidden by frontend `REMOVED_EXERCISES` — *migration decision:*
reinstate as a 30s "posture reset" between mobility flows, or drop from
the Postgres seed; both are one-line changes) · **brisk walking**

(`tracking: "timer"` — the catalog's one non-camera entry, already
`ai_supported: false` in your seed; no pose definition; at migration
either reclassify under the running/steps module (mobile GPS) or
timer-only logging on web — do **not** delete: gym walking-warmup programs
reference it) · **mobility thirteen** (F12): cat-cow (Mode D slow cycles
on trunk flexion oscillation), child's pose, cobra, downward dog (body
inverted-V: hip angle 60–100 band), **bridge pose** (supine backbend
*hold* — same landmark story as glute bridge but F12 hold semantics, not
F3 reps: hip_elevation ≥ calibrated band sustained; S req / C3; beta with
superman), hamstring stretch *(its second demo GIF is the misnamed
`hamstring2.gif` — one entry, not two)*, hip-flexor stretch, seated
forward bend, shoulder stretch, world's greatest stretch (3-position flow
= sequenced holds — the only *sequenced* definition; template supports
ordered hold stages), tree pose (stillness-scored balance hold — great
share-card moment), warrior I (front knee 100–130 + arms-overhead band),
**warrior II** (front knee 100–130 + arms-horizontal band via wrist_y ≈
shoulder_y ±0.05 torso-heights + stance width > 1.4 shoulder-widths; F
view — the width signal makes it *front*-view unlike Warrior I) — all:
generous bands, timer-first UX, no harsh scoring.

*Expansion candidate (not in the 58):* `arnold_shoulder_press` — a
validated rep-counter config (160/90) already exists with no catalog entry
or media; adding it later is one seed row + one definition inheriting
shoulder press with rotation unscored.

Coverage check: **12 + 17 + 29 = 58 — every seeded exercise mapped, zero
open slots.** (Shoulder Press's strict variant and the "hamstring curl"
that earlier drafts listed were media-alias ghosts, now removed; Warrior
II, Bridge Pose, Arm Circles, Mountain Pose, and Brisk Walking were the
genuinely missing five.) Live visible today = 56 (58 − the two
`REMOVED_EXERCISES`).

---

## 7. The golden-trace harness — how "no bugs" is actually engineered

This is the quality system. Budget ~2 days to build; it protects every
exercise forever after.

### 7.1 Trace file format

One recorded session = one file: a JSON header + JSONL frames (streams
cheaply, diffs cleanly in git):

```jsonc
// header line
{ "traceVersion": 1, "exercise": "squat", "recordedWith": { "engine":
"1.0.0", "defs": 41 },
 "device": "poco-x5", "platform": "web", "fps": 15.2, "view": "side",
 "label": "clean_10_reps",
 "expected": { "reps": 10, "faultsExact": {}, "scoreRange": [82, 95],
                 "formCorrectAll": true } }
// then one PoseFrame per line
{ "t": 0.0,   "kp": [ ... ] }
{ "t": 66.9, "kp": [ ... ] }
```

`expected` is authored by *you watching the video once* and locking the
truth — after that, CI is the reviewer. Raw video is never stored (privacy
invariant); the trace is stick-figure data only, ~1–2 MB per 10-minute
session uncompressed, ~150 KB gzipped in the repo.

### 7.2 Recording mode

A dev-flag in the web app (and later mobile) adds a "record trace" toggle
to ActiveWorkout: it tees the exact PoseFrames the engine consumes into a
downloadable file. Because it captures *engine input*, a trace recorded on
web replays identically on mobile CI — that's I2 and I3 doing their job.

### 7.3 Required fixture matrix — per exercise, before it may leave `beta`

At least **6 traces**: (1) clean set, 8–12 reps · (2–3) one trace per
*major* fault, deliberately performed · (4) occlusion/interruption — walk
partially out of frame mid-set, return · (5) wrong-view attempt
(front-only exercise done side-on) — expected: cue fires, nothing
miscounts · (6) speed extremes — rushed reps and grinding-slow reps.
Isometrics swap (6) for a wobble-and-recover hold. The matrix is a
checklist in the authoring workflow (§9.1), not folklore.

### 7.4 Assertions & tolerances

Rep count: **exact**. Fault multiset: **exact** for scripted-fault traces;
clean traces assert *empty*. Scores: within the trace's declared
`scoreRange` (±5-point authoring slack absorbs smoothing-window edge
effects). Hold time: ±700 ms. Phase sequences: optionally asserted for
FSM-sensitive traces. A failing assertion names the first divergent frame
— debugging is "open frame 412", not archaeology.

### 7.5 The parity protocol (Python → TypeScript port gate)

**Since 2026-10-31 (§11.8):** the Python outputs stay in the `.responses.jsonl` files and check the formulas; a trace's `expected` no longer holds them.

Before `pose_ws.py` is decommissioned: (1) run the *current* system in a
capture mode that logs, per frame, both the incoming keypoints and the
server's full response; (2) record **≥ 6 squat, 4 jump-squat, 4
chair-squat** real sessions this way, across front and side views,
including your known real footage cases (the chair-squat clips bottoming
at ~62° and ~71–90° that your comments cite); (3) these become traces
whose `expected` values are *the Python outputs*; (4) the TS engine must
match rep counts exactly and scores within ±3 before the port is called
done. This converts "I think the port is faithful" into a green checkmark.

### 7.6 CI wiring & the performance gate

Every push: lint definitions → unit tests (signal formulas against
hand-computed geometry fixtures) → **replay all traces** → perf bench
(replay a 10-minute trace in a tight loop; assert p95 frame cost ≤ 3 ms
scaled to the CI baseline machine, and stable heap) → fuzz pass (random
NaN injection, landmark dropout bursts, fps jitter 8–40 on a clean trace;
assert: no throw, no count *increase*, recovery after signal returns). A
threshold tweak that would break squat counting fails the build before any
gym member ever sees it — this, concretely, is the "no bug" machinery.

---

## 8. Porting plan — nothing validated gets lost

### 8.1 Constant-preservation table (the audit trail for the port PR)

| Today (file · constant) | Value | Lands in |
|---|---|---|
| rep_counter squat up/down | 160 / 100 | squat `rep.upAt/downAt` |

| rep_counter jump squat down | 130 | jump_squat `rep.downAt` (+ rationale
comment carried into def description) |
| rep_counter chair up/down | 155 / 110 | chair_squat `rep` |
| smoothing window | 7 frames | engine conditioning (§3.2) |
| min down / up frames | 3 / 2 | FSM debounce defaults |
| bilateral engage angle | 150° | `bilateralGate` default |
| min rep interval | 0.45 s | engine floor; defs add `minRepMs: 900` |
| SQUAT_STANDING_KNEE_MIN / SHALLOW / PARALLEL | 155 / 130 / 100 | depth
curve `[[100,100],[130,30],[155,0]]` |
| SQUAT_TRUNK_LEAN_MAX (+severe) | 45 (+15→60) | trunk fault
`when`/`severe` + curve `[[45,100],[75,0]]` |
| VALGUS flag / severe | 0.15 / 0.30 | valgus fault + curve |
| neutral score / correct bar / corrections cap | 80 / ≥70 / 2 | scoring
`neutral`, `correctAt`; coaching policy |
| _StandingCalibration frames / knee min | 8 / 160° | C1 params |
| CHAIR fallback / tolerance / shallow margin / standing | 100 / 10 / 25 /
155 | C2 fallback + chair curves |
| CHAIR trunk absolute / shin delta | 50 / 20 | chair lean fault (relative
check) |
| JUMP airborne elevation / stiff landing / loading depth / lean S+F |
0.15 / 130 / 140 / 50+15, 55 | jump_squat airborne module + faults |
| visibility threshold | 0.3 | conditioning gate (+0.15 hysteresis floor,
new) |
| view thresholds | side <0.15/<0.15 · front >0.20 or >0.15 | view
classifier (§3.3) |
| FORM_RULES bands (push-up, lunge, plank, curls, presses) | as coded |
T1/T2 definitions' starting fault bands (§6) |

### 8.2 Sequence (fits v1 Phase 1, weeks 2–4)

Week 2: engine skeleton — contracts, conditioning, view, signals 1–17, C1,
Mode A, DSL parser, scorer; harness built; parity traces recorded *first*
(while the Python path still runs). Week 3: squat/jump/chair definitions
to parity green; C2, airborne module; web `usePoseDetection` swapped to
local engine behind a flag (the hook's public API barely changes —
`ActiveWorkout` mostly doesn't notice); `/v1/workouts/sync` live. Week 4:
Modes B–D, C3, signals 18–22; T1's nine new exercises drafted to `beta`;
flag flipped, WS path deleted. Exit = v1 Phase 1's acceptance line: full
workout with the API server switched off, then a clean sync.

**Cleanup item (verified dead code, v1.1):**
`frontend/src/ai/FormClassifier.js` and the 17 MB
`public/models/ctr_gcn_clean_ensemble_quant.onnx` it loads are imported by
**nothing** in the app — a remnant of the ML-classifier path you correctly
abandoned for rule-based (the right call: no server inference cost, no
dataset-limitation ceiling, deterministic and auditable). Delete both plus
the `onnxruntime-web` dependency in Week 2. It costs nothing at runtime
today but is 17 MB of deploy weight, a misleading signal to future-you,
and a dependency with its own security-update surface.

---

## 9. Definition lifecycle: authoring → publishing → rollback

### 9.1 Authoring workflow (the production line)

Pick exercise → copy family template → fill parameters (§6 row is the
seed) → derive/verify thresholds via the protocol below → self-record the
§7.3 fixture matrix → adjust until traces green locally → PR (definitions
are code-reviewed data; the diff *is* the behavioral change) → CI green →
status `beta`.

**The threshold-derivation protocol (v1.1 — your existing method,
formalized and upgraded).** The method that produced the validated
squat/chair/jump thresholds — extract joint angles from good-form videos
in Colab, cross-check against published exercise research — is the right
method; MediaPipe-measured numbers beat textbook numbers because they
include MediaPipe's own systematic biases. Keep it, with four upgrades
that fix its blind spots:

1. **3–5 good-form videos, not 2** — different body proportions (limb
ratios, torso length) shift measured angles by 5–15° for the *same*
quality of movement. Two videos give you the center of the distribution;
they cannot give you its width. From 3–5 sources, take the **p10–p90
band** of the target metric at each phase (bottom, lockout, etc.), not a
single value. The pass threshold sits at the *permissive* edge of the
band; the coaching-cue threshold sits at the strict edge. Where a
subject's own standing baseline matters more than the population (valgus,
chair depth), the C1/C2 calibration modules absorb the variance — that's
what they're for.

2. **2–3 deliberate-fault videos per fault rule** — record yourself
intentionally shallow, intentionally leaning, intentionally caving the
knees. A fault threshold set only from good reps is a guess about where
"bad" begins; a threshold set with true fault positives is a measurement.
Every fault rule in a definition must have at least one trace where it
fires and one where it correctly stays silent (this is already the §7.3
fixture requirement — the fault videos are those fixtures).
3. **Research pass is corroboration, not source** — the desk-research step
(published ROM norms, coaching standards) stays, but its role is to
*sanity-check* the video-derived band, flag safety-relevant limits (e.g.,
knee-past-toe conventions), and supply coaching language. When research
and your measured band disagree, trust the measurement and write one line
in the definition PR explaining the delta — that line is gold six months
later.
4. **Numbers land in the definition JSON, never in code** — the Colab
notebook's output is a filled §4 definition (plus its band evidence pasted
into the PR description). The same session's videos become the golden
traces. One recording session per exercise therefore yields the thresholds
*and* the regression fixtures — that's the whole production line for the
2–3/week cadence in §10.

### 9.2 The linter (runs in CI and on publish)

Rejects: unknown signal references; rules/components referencing signals
absent from `signals`; view-scoped rules in definitions that exclude that
view; curves not monotonic in x; `upAt ≤ downAt`; hold bands inverted;
missing `msg` keys or keys absent from the locale table; `severe` without
a base fault; missing camera hint; fixture matrix incomplete for a `live`
promotion. Every rejection message says which field and why — authoring
stays a one-person-friendly loop.

### 9.3 Publishing & staged rollout

Definitions live in Postgres (`exercise_definitions`, v1 §7.1) and ship as
the **signed, ETag-cached bundle** (v1 §5.2): `beta` definitions are
included only for flagged users (you + consenting pilot-gym members — one
feature flag); `live` for everyone. Promotion `beta → live` requires:
fixture matrix complete, ≥ 1 week of beta telemetry with fault-rate and
reps-per-set distributions inside expected bands (a fault firing on 95% of
reps means the threshold is wrong, not that everyone squats badly — the

telemetry check catches exactly this). Rollback = repoint the bundle to
the previous version row; clients pick it up on next fetch; no deploy, no
app-store anything, in either direction.

### 9.4 Post-publish telemetry to watch (per definition, on your admin
panel)

Fault-rate per fault id (distribution, not average) · reps-per-set
distribution vs. family norm · % sessions ending < 60 s (rage-quit proxy —
usually a setup/camera problem) · view distribution vs. `preferredView` ·
score histogram shape. These five catch every bad-threshold incident class
I can anticipate, cheaply.

---

## 10. Production cadence, and definitions of done

**Cadence:** with templates and harness in place, budget **2–3
exercises/week** sustainably (each ≈ half a day of parameterization + one
recording session + tuning). T1's nine new exercises land inside v1 Phase
4's window; T2 completes ~5 weeks later; the full 59 well inside a quarter
— while the gym pilots run on T1, which is the point: gyms buy on 12
solid, not 59 (unchanged conclusion from the business discussion).

**Definition of done — engine v1:** all §1.3 invariants enforced in CI ·
parity traces green (§7.5) · perf gate green on the mid-Android profile ·
fuzz pass green · web app runs a full offline workout through the local
engine · sync payload byte-matches §2.4.

**Definition of done — any exercise:** linter green · fixture matrix
complete and green · beta telemetry week clean · camera-hint copy + all
message keys in EN (HI/AS keys may lag but must exist) · §6 risk note
either resolved or surfaced as honest in-app copy.

---

## 11. The exercise line (planned 2026-10-12; Kd, RULINGS that day; ROADMAP Stage 5 items 50 to 65)

Written by a planning terminal that read the engine, the web's workout pages and Kd's
own video folder that day. No code. Where §7.3, §9.1, §10 or Part 6 §3 differ from this
section, this section wins. **Since 2026-11-16 the counting and the form check are made
fresh: §12 wins where this section differs. The same day the Exercise Library and the
Workout section were made fresh: §13 wins for them.** Exercise folder 1 builds the camera and the form rules
(items 50 to 55); exercise folder 2 builds the Exercise Library and the Workout section
(items 60 to 65).

### 11.1 What the code holds today (read 2026-10-12, spot-checked, not run)

- **The camera counts 3 of the 58:** squat, chair squat, jump squat. Only rep mode A
  (`alternating_threshold`) is built: `compile.ts` refuses a hold, alternating sides,
  cadence, `tracking: "timer"` and the floor reference. There is no airborne check, so
  jump squat is a knee angle of 160/130 and nothing asks that the feet left the floor.
- **One rule can reach the screen.** A frame-scoped rule gives the live cue; a per-rep
  rule is only counted in the set's summary and is shown nowhere (`faults.ts`,
  `evaluateFrame` skips it). The three definitions hold one frame-scoped rule, squat's
  `trunk_lean`. Chair squat and jump squat hold one per-rep, front-view knee rule each,
  under a camera hint that says side-on, so they give no advice and "Good Form" shows
  whenever no cue is live. Squat's `shallow_depth` cannot fire on a rep that counted.
- **What the web feeds the engine:** at most 15 frames a second (`FEED_INTERVAL_MS` 67),
  image landmarks only (`worldLandmarks` are read nowhere), one pose, and nothing picks
  which person is the user; the person check is not an identity check. Follow-along is
  not built. A workout in progress lives in memory only.
- **Three sizes of the pose model in three places:** the web runs `full`, Kd's video
  tools `heavy`, the archived `feed_video.py` `lite`; the person check's 0.923 was
  measured on `lite`.
- **The voice** picks its line by a keyword in the cue's text (`voice.js`), so the cue
  "Cannot see your legs clearly — step back…" is spoken as "Keep your chest up".
- **The exercise list is in three places**, joined by slug: `exerciseCatalog.ts`,
  `exerciseContent.ts`, and the `exercises` table with muscles, equipment and difficulty
  NULL. The web bundles its definitions and never asks `/v1/exercise-definitions`. A GIF
  is found by the exercise's display name; the GIFs are 259 MB with no licence record.
- **A workout:** no weight anywhere; the 22 timed exercises are given "12 reps"; the
  typed name is saved nowhere; saved workouts read the old backend; the summary shows no
  set; the records are three for a whole workout and none for an exercise; the
  difficulty stars are sent nowhere.
- **Tools in the repo:** `packages/engine/scripts` (`measure-pose`, `measure-rest`,
  `validate-trace`, `bench`, `lint-defs`), the web's trace recorder
  (`VITE_TRACE_RECORD`), ten traces. No tool turns a video into a trace without the old
  Python server.

What is right and stays: exercises are data; the engine is pure and the same code can
run on the laptop, in the tests and on the phone (I1 to I3); golden traces gate every
change; the workout save is safe to send twice.

### 11.2 The tools, built before any new exercise

1. **A video to a trace.** One command for every exercise: a video file in, a trace out
   (§7.1's format, with the world landmarks beside the image ones), made with the SAME
   model file and settings the phone runs (tool 5 decides them). Python with MediaPipe is
   on Kd's laptop already and may stay the extractor; nothing but landmarks comes from it.
   **As built (50b, 2026-11-01):** `corepack pnpm --filter @app/engine measure-video "<video>" --exercise <key> [--reps <counted by eye>]` writes the trace, `report.json` and pictures to `measured/<label>/`, which git ignores; inside a checkout it writes nowhere else, and it refuses a folder holding files it did not make. A frame where the model found nobody stays in the trace with an empty `kp`, as the app feeds it; world points are `wkp`; a trace nobody has counted has `expected.reps` -1 and cannot pass as a stored test. The model is Kd's heavy one until item 51 picks.
2. **Measured by the app's own engine.** The trace is replayed through `@app/engine`
   (§7), and the numbers that set a rule are the engine's own signals, never a second
   copy of the maths. Kd's `analyze*.py` measure angles their own way: a cross-check,
   never the source.
3. **Pictures a terminal can look at.** A terminal cannot watch a video. The tool writes
   still frames with the skeleton, the signals and the engine's decision drawn on them,
   at the bottom of each rep and at each fired rule, and a chart of the signals over time.
4. **The cross-check.** Every exercise's definition is replayed on every other
   exercise's trace. A count there is a named twin (a chair squat is a squat) or a fault
   to fix.
5. **The camera test on Kd's phone** (item 51; Part 6 §3.2's bars, on an ordinary recent
   phone): each candidate's speed, heat, battery and memory over 20 minutes, and a video
   file run through the phone's own path and compared with tool 1's trace.
6. **The clip line** (item 62): the original shortened, the generated clip made small
   (one shape, 16:9, no sound), a still picture cut from it, and the clip run through
   tools 1 and 2: it must count its reps with no fault.
7. **One exercise list on the server** (item 60): name, muscles, equipment, how it is
   counted (camera · by hand · timed), where the phone goes, its clip, steps and
   mistakes, sent with the definitions.
8. **The engine's missing parts** (item 52; §11.5).

### 11.3 How one exercise is made (Kd's rules)

1. Kd says the name.
2. The terminal says where the phone goes and which way the person faces, and whether
   the selfie camera can count it and judge it. If it cannot, the exercise gets the clip,
   the steps and counting by hand, and the Library says so.
3. Kd gives one or two good-form links. The terminal looks for a coach's "common
   mistakes" clip of the same exercise. A free-to-use clip is used first where one exists.
4. The videos stay on his laptop and never go to git. Tools 1 to 3 measure them. For the iPhone's proof alone
   (ROADMAP Stage 5 41h) they may be uploaded to a place of their own that the checks read (Kd, 2026-12-05, `rulings/2026-12-05-iphone-plan.md`).
5. The terminal reads proper sources on the form (NSCA, ACSM, ACE, published studies;
   never a random article) and lists EVERY common mistake. Each is either checked by the
   camera or marked "the camera cannot see this from here".
6. The exercise is written as data: how it is counted, its rules, its words, each number
   traced to a measurement or a source.
7. The checks of §11.6.
8. The terminal writes the picture prompt (his character, male or female, with the
   equipment) and the Google Flow prompt. Kd makes the clip. The clip passes tool 6.
9. Kd's test, the real path: pick it in the Library, add it to a workout, do it in front
   of the selfie camera.

### 11.4 The order of exercises, and what the camera cannot do

The first seven (item 54): squat, chair squat and jump squat, which the engine has, then
bicep curl, bicycle crunch, barbell bench press and dumbbell bench press; Kd's folder
holds videos for six of the seven. Then the rest of the 58, family by family (§5), so
each kind of counting is built once. Then common gym exercises (barbell, dumbbell, cable,
machine), then Pilates and studio, then others. He names them as it goes.

Before any work on an exercise the terminal answers two questions: can a phone standing
2 to 3 metres away count it, and can it judge it? Where equipment hides the body, the
movement is too small, or the person faces away, the honest answer is the clip, the
steps and counting by hand. Some are only timed (meditation), with no form check.

The two exercise folders take different families, so two terminals never write one
definition. A definition is one file, found by the tools without a hand-kept index.

### 11.5 The engine on the phone

The terminal's own choices. Each is kept only if a measurement on clips says it is
better, and the number is shown to Kd.

- **One model everywhere**, chosen by tool 5. Every threshold is measured with it.
- **A leaning phone.** The adapter passes the phone's gravity reading with the frames,
  and the engine works in gravity-aligned coordinates. The engine stays pure: gravity is
  an input, like the frame.
- **Steadier points.** A one-euro filter on the landmarks is measured against today's
  7-frame mean on the fast clips. Today only the rep metric is smoothed.
- **World landmarks.** Joint angles from them are measured against the image ones across
  camera angles, and used only where steadier.
- **The rate:** as many frames a second as the phone holds steady in tool 5. The
  engine's frame counts (3 down, 2 up, 8 standing, 10 for the view) become times.
- **One person.** More than one pose is asked for, the person who starts the set is
  followed, and counting pauses, never counts, while they are hidden (Kd's busy gym).
- **Every rule can speak.** A per-rep rule reaches the screen at the rep's end; a spoken
  line belongs to its rule's own key, never to a keyword; a rep that fails to count says
  why ("not counted: go lower").
- **Set-up is checked, not ticked:** the whole body in view, the distance, the light,
  the phone's lean, the view the definition asks for. The set arms when it passes.
  **Replaced 2026-10-18 (Kd; §11.8 step 4):** nothing waits for a check to pass; the
  reference picture shows how to set up, with one line.
- **The screen is for somebody 2 to 3 metres from a phone:** the count and the colour
  carry it, the voice says the rest, a short sound marks each counted rep. Its look is
  shown to Kd as pictures first (item 53).
- **The kinds still to build:** hold, alternating sides, cadence, timed only, the
  airborne check, the floor reference (§3.5, §3.6), and Stage 4 item 6's faults.

### 11.6 The checks, and the review

An exercise leaves the line when: (a) its own good-form trace counts exactly what a
person counts by eye, with no fault; (b) each mistake clip fires its mistake; (c) the
cross-check is clean; (d) §7.6's fuzz and performance gates hold; (e) its generated clip
passes tool 6; (f) Kd has done it on the phone from the Library. Accuracy is told to him
as those numbers, never as a promise.

The tools and the engine are jobs like any other, reviewed as CLAUDE.md §2 says. An
exercise is checked by (a) to (f), and a fresh terminal reviews a whole FAMILY of
exercises at once, never each one (RULINGS 2026-10-12).

### 11.7 Kd's own folder, outside git

`D:\vidoe referene` (his spelling), made 2026-09-28 to 2026-10-01: `tools/analyze.py`
(bicycle crunch), `analyze_squat.py`, `analyze_curl.py` (which takes `--bad`, a wrong-way
clip, so a rule's number sits between right and wrong), `pose_landmarker_heavy.task`;
`character/male` and `character/female`; and for each exercise a reference video, a
`reference_profile.json` and a `VEO_PROMPT.md` (a start picture, then Google Flow, Veo
3.1, frames to video, 16:9, 8 seconds, then checked and looped). Six exercises have
material: squat, chair squat, bicep curl, bicycle crunch, barbell bench press, dumbbell
bench press.

A terminal reads that folder and never changes it unasked. A video never goes to git (but item 4 above, 41h). A
trace is body points only (§7.1) and may; so may a definition and a tool.

The web's camera page reads this same engine. Until Kd says the web's five workout pages
may go, an engine change keeps their tests green; the terminal asks him when the phone's
Workout section has passed his test.

### 11.8 The workout's steps and the live form engineering (Kd, 2026-10-18)

Written by a planning terminal in exercise folder 1 (Opus 5.5, max) with Kd's answers of
that day (`rulings/2026-10-18-exercise-flow-plan.md`); no code. **Nothing in the plan of
2026-10-12 changes:** the jobs, their order and the rulings stay, and this section says how
the person's steps and the live form analysis work inside items 50 to 55 and 60 to 65 (Kd:
*"I JUST ASKED YOU IMPROVE THE ENGINEERING OF REAL TIME FORM ANALSYSIS AND THE STEPS THAT
USER FOLLOW"*). Where §11.5 differs, this section wins. The member web's workout pages were
read as a reference for the idea only.

**The steps (Kd's answers)**
1. The Workout tab says **Choose the plan you want**: the app's plan, the gym's plan (Part 3
   §15.7) or the person's own, made from the Exercise Library with Add to workout. Nobody
   adds an exercise of their own (RULINGS 2026-08-16 stands).
2. **Start** opens ONE screen for the whole workout: each exercise with its sets (reps,
   time, weight), the rest timer and the next exercise (item 64).
3. The person picks **Camera** or **Count manually** once a workout, as its first exercise the camera
   counts starts; the exercises after it keep the choice, and a new workout asks again (Kd, 2026-12-17,
   53j; every exercise asked until then). Count this set myself stays on the camera screen (RULINGS 2026-08-07).
4. With the camera, the exercise's reference picture shows where the phone goes and which
   way to face, with one line: "Set up your phone like the picture. From another angle the
   count may be wrong." The set starts at once; nothing waits for a check to pass. If the
   camera loses the person during the set, the screen says so.
5. A set's target (reps, time, weight) comes from the chosen plan or from what the person
   sets, never from last time. The set ends by itself at its target, or on Done; the rest,
   the next set and the next exercise follow with nothing to press from 3 m away.
6. A timed exercise gets a timer; where the camera can judge the position (a plank), the
   timer runs only while it is held right. Machines: some by hand, some by camera, settled
   for each exercise when it is built (§11.3 step 2).
7. The person is told what stays private (below), to build trust (Kd): on the screen before
   the phone first asks for the camera, and in one short line on the camera screen.

**The engineering** (the terminal's own; each kept only if the measuring line says it is
better, and the number is shown to Kd)
- **Only on the phone.** The camera works only in the phone app; the laptop only measures
  reference videos (item 50). Today's ordinary phones are the target, measured on Kd's
  (item 51): the strongest pose model that runs smoothly there, on the phone's graphics
  chip. Part 6 §3.5's floor and test phones are not the target (Kd: *"WE ARE NOT
  TARGETTING NOKIA PHONES THOSE OLD BOXES"*).
- **True proportions, item 50's first part.** Found 2026-10-18: `PoseFrame` carries x
  divided by the picture's width and y by its height, and `geometry.ts` measures angles on
  them as if the picture were square (the archived `angles.py` did the same). With the
  engine's own formula, a true knee angle of 115° reads 139° on a 16:9 picture and 86° on a
  9:16 one, and a true 160° reads 169° and 145°; the view classifier's width ratios move
  the same way. The frame carries the picture's shape, angles are taken in true
  proportions, the three web definitions are measured again so the web's tests stay green
  (§11.7), and every number after it is measured that way. **As built (50a, 2026-10-31):** `CameraFrame` is a `PoseFrame` plus `aspect` (width / height); a session rescales x once; a frame without a usable shape decides nothing; a trace's header says its shape. Measured again so far: each rep's up and down lines and squat's depth curve; the other angle numbers are measured with item 52.
- **One person locked on (item 52).** More than one pose is asked for. The set's person is
  the one standing where the reference picture shows, nearest the phone (the largest);
  when two stand there, the screen asks one to raise a hand (Microsoft's own Xbox study,
  CHI 2014, found a raised open hand the best way to engage). The lock keeps that body's
  limb-length ratios and its place, in memory and only for the workout, and follows the
  pose that matches; any other is ignored. Hidden or unsure, counting pauses: it never
  guesses and never switches. A chair, a poster, a mirror or a TV is never chosen (the
  person gate and the start rule). No camera fitness product read on 2026-10-18 publishes
  how it does this; Exer's help asks for one person in view.
- **Like machine learning, with rules.** Every number is set from measured videos, good and
  wrong. Each person is judged against their own standing position and first reps (§3.5's
  C1 and C2). A rep or a mistake is decided only when two separate signs agree (a knee
  angle and the hip's height); a point seen poorly is not used and the decision waits.
- **The voice coach.** Pre-recorded lines, made by Kd by hand on ElevenLabs' Starter plan
  (about $6 a month), never through their API. Lines made on the free plan, or with a
  model ElevenLabs marks beta, may not be used in an app (ElevenLabs' help centre, read
  2026-10-18). The terminal writes the script: the shared lines (numbers, ready, rest, next,
  praise) once, with item 53; each exercise's own lines when that exercise is built
  (§11.3). A script is a table (when it plays, the line, the file name), two or three
  wordings a line, with the one voice and its settings named once so every line sounds the
  same. The coach knows the set: the count ("Halfway", "Last two"), one correction at a
  time and only between reps, praise when it is earned ("Better — that's the depth" once a
  mistake is fixed), another wording when a mistake comes back, encouragement when reps
  slow near the end, the rest and what is next. **It is never wrong out loud** (Kd: *"IF
  THE VOICE GIVES WRONG INPUT THAT WILL BE BIG NEGATIVE POINT"*): a correction plays only
  for a rule that fired from the view it was made for, held long enough or on more than
  one rep; unsure is silent; a line belongs to its rule's key (§11.5). The phone's music is
  lowered, not stopped, while it speaks.
- **Battery, and never a crash.** The camera and the pose model run only during a set and
  sleep during the rest; the voice plays files on the phone. Item 51 measures battery, heat
  and memory over 20 minutes and shows Kd the numbers. A camera or model failure turns
  that set into Count myself and the workout goes on, kept on the phone at every step
  (item 61).
- **Privacy** (Kd: *"NOTHING SHOULD BE ONLINE OR ANYTHING EVERYTHING REMANS TO THE USER
  ONLY EXCPET THE END RESULT WHCIH USERS CAN SHARE"*). The video and the body points stay
  on the phone, are never stored and never sent, crash reports included. Only the finished
  workout's numbers (sets, reps, time, weight, form score) are saved to the account;
  sharing is the person's own tap.
- **Thousands at once.** Each phone counts for itself, so the server does nothing during a
  set. It receives one small save when a workout ends (`POST /v1/workouts/sync`, safe to
  send twice), measured with many arriving at once before launch (CLAUDE.md §4, "Cost at
  full size"). Clips and voice lines are downloaded once and kept on the phone.
- **Share** (ROADMAP Stage 5 item 39): after a workout, a meal photo or a run, the person
  takes or picks a photo and the stats are drawn on it, as Strava and Hevy do; the picture
  is made on the phone and goes out through the phone's own share menu.

**Proof, added to §11.6:** each mistake video plays its own line, and no correction plays
on a good-form video; crowd tests made from real videos (a person walking past, crossing
in front, a class side by side, a mirror) leave the count unchanged; each video is
replayed the ways the world changes it (the phone tilted, nearer, farther, fewer frames a
second, shaky points, a passer-by) and the count must not change. Kd gets these as
numbers for each exercise.

## 12. The movement engine, made fresh (Kd, 2026-11-16; `rulings/2026-11-16-movement-engine.md`)

Written by a planning terminal in exercise folder 1 (Fable 5.2, max) and reviewed once at
Kd's ask before his *"go"*. No code. **Where §3 to §5, §8, §11.2 tool 4, §11.3, §11.5 or §11.6
differ from this section, this section wins.** Exercise folder 2 re-made its own side the same
day; the two meet at the exercise's file (§12.3) and the set's summary (§2.4).

**Why.** At 50c's click-through Kd stood on one leg, bent the other in the air, and a squat
counted. The counter (`fsm.ts`, a straight port of the old Python `RepCounter`) decides a rep
from one knee's angle, and its check of the other knee runs only when both knees are seen.
Measured that day: on Kd's own squat video one knee alone was usable in 74 of 164 frames, on
his chair squat video in 112 of 112; a one-leg lift drawn on a real standing body counted 3
of 3 under the squat, chair squat and jump squat rules with the far knee hidden, and 0 with
both seen. 50c had only added an upright check on top of that counter; its pull request
(#434) was closed unmerged. Kd: *"it just build a wrapper on top of the exsiting bugs"* ·
*"regad them as worthless as we need to do everything fresh"*.

**What is replaced.** The old engine's counting and judging (§3.2 to §3.8), its definition
format (§4), the 12 templates (§5) and the three definitions (squat, chair squat, jump
squat). The new engine is built beside the old one and shares none of its counting code.
`packages/engine` as it is today is touched no more: the web's five workout pages keep it
until Kd says they may go (§11.7).

**What stays.** §1.3's invariants (pure, the same frames in give the same events out,
garbage decides nothing, an exercise is data, engine code never names an exercise); §2.4's
outputs, so the workout save, calories, XP, challenges and boards read a set as they do
today (`SetSummary`; fields may be added, none removed); a video to body points (50b) and
true proportions (50a); §11.8's steps, privacy and the voice made by hand; §9.3's staged
release. Everything a person can do today stays: exercises are added as data, the camera
counts, each rep is scored, the set and the workout are summed up.

### 12.1 The five principles

1. **Count only what matches.** The engine never works from a list of wrong movements. A
   rep counts, and advice is given, only while what the camera sees matches the chosen
   exercise; every other movement, whatever it is, gets no count and no word (but, since 53n, how to
   do the exercise after three of them in a row: §12.6). Kd: walking and standing on one leg were *"only the strnge shape"*, not the
   rule.
2. **More than angles** (Kd: *"the camera only depend on correct angle … will not be a
   correct judgement"*). An exercise's file says which of these matter for it, and the mix
   differs for every exercise:

   | What the engine looks at | In a squat, for example |
   |---|---|
   | Where the body is | standing, both feet on the floor |
   | What moves together | knees and hips bend while the hips sink |
   | What stays still | the feet do not lift or travel |
   | The path and the order | hips and chest come up together |
   | Speed and rhythm | not a drop, not a bounce |
   | Left against right | both sides move alike |
   | The person's own body | depth judged from their own standing height and first reps |
   | How sure the camera is | a part it sees poorly decides nothing |

3. **Three questions, in order, every frame.** Can I see this person well enough? Is the
   body in this exercise's position and moving its way? Only then: count, and judge form.
   A "no" stops everything after it.
4. **Counting is a little forgiving; advice is strict.** A real rep of a different body is
   not thrown away for a small difference, and every rep that did not count carries its
   reason for the screen ("Go lower to count", "Turn side-on", "Can't see your feet"). A
   correction is spoken only when the engine is sure (§12.6). "Count this set myself" and
   changing the count by hand stay.
5. **Accuracy is held by proof, never by Kd's test of each exercise** (about 200 are
   planned, many on machines; §12.5).

### 12.2 The stages

One frame in: the picture's points and the model's 3D points for up to several people, how
sure the model is of each, the time, the picture's shape, and which way is down (the phone's
own sensor; a reference video is taken as upright).

1. **One person locked on** (§11.8's rule; job 52d). The frame format carries several people
   from the first job. As built in 52d-i: §12.5 "As built, one person locked on"; a turn or a step in the middle of a
   set, 52d-ii: §12.5 "As built, a turn or a step in the middle of a set".
2. **Is this body possible?** Bones keep their length, joints do not jump, left and right do
   not swap. An impossible frame decides nothing. The model's own "how sure" is never
   trusted alone: a chair once read 0.99, and Kd's barbell video holds a mirror with the
   man's reflection.
3. **Steady points**, with every wait a time, never a count of frames.
4. **The body's picture:** one fixed list of body measures, the same for every exercise
   (joint angles, the trunk against "down", how high the hips are above what the body
   stands or lies on as a share of the leg, where hands and feet are, left against right),
   each with how sure it is. It is worked out once for a video and every movement is then
   checked against it, so the proof table stays fast.
5. **The movement matcher** reads the exercise's movement (§12.3) and answers question 2:
   in position or not, how far through the rep, how well it matches, and why not.
6. **The form judge** runs only inside a matched rep, on the mistakes that exercise names.
7. **The coach** picks at most one line (§12.6). **The summary** is §2.4's.

**Flat picture or 3D: measured, never assumed.** On 2026-11-16, with the heavy model: Kd's
dumbbell bench press clip, filmed from the head end, reads the trunk 171° from upright on
the flat picture and 90° (lying, right) in 3D; his barbell bench press video, filmed from
the feet, reads 1° flat and 31° in 3D where the truth is about 90°. So 3D helps and is not
enough: **each exercise fixes where the phone stands, so that its movement runs across the
picture** (§11.8 step 4's reference picture), and job 50c measures every body measure both
ways on real videos and keeps the steadier.

**As built, stages 2 and 3 (50c-ii, 2026-11-17).** `PossibleBody` (`packages/movement/src/body`)
takes one person a frame and says, for each of the 33 points, used or refused and why: nobody
found, no 3D points, hidden (the model gives it less than an even chance of being seen), off the
picture, settling (the body's first half second, or a bone not yet known), unchecked (what it
hangs from cannot be seen or is not used), a broken bone, a jump, a swap. Every check compares
the body with itself. Each point hangs from a parent on the way to the trunk (shoulder, elbow,
wrist, fingers; hip, knee, ankle, foot; both shoulders, nose, face) and is used only while the
bone to its parent keeps its own length within 0.3 of the same body's trunk (0.25 until 51c) and the parent is
used: a wrong elbow takes its forearm and hand with it, a wrong wrist never takes the elbow, and
a hand, foot or head moved in one piece cannot vouch for itself. The trunk's corners are checked
by the trunk's bones. A bone learns its length from frames in which it held; a new steady length
replaces it only after being seen as long as the old one had been seen holding, at least half a
second and at most 3 s, counting only time the bone is seen (a few lone looks never add up), so a
wrong first look is soon replaced and a wrong pose is refused for up to 3 s (held longer, it gets
in: a known limit). A person gone longer than 3 s, or a clock that went back, is
a new body. The allowance is a share of the trunk,
not of the bone: on Kd's videos the model's error does not grow with a bone's length. A point
faster than 20 m/s across the picture has jumped (a kick's foot, the fastest part of a person, is
measured at 12 to 18 m/s); left and right have swapped when each side lies where the other was a
moment before, the two at least a fifth of the trunk apart; either is used again only after it
stays at its new place for 0.2 s. `SteadyPoints` is the one-euro filter on the used points, on
the frames' times: on Kd's videos that set numbers it takes out 21 to 54 in 100 of a used big joint's
shake on the picture and 32 to 73 in 3D (51c; 42 to 84 before), and it trails a hand moving at 1 m/s by 2.3 cm at most. `body-check` sets the fitted
numbers from Kd's videos that set numbers, each from all of them but one and tried on the one left out, and draws every
refused frame. What it cannot catch: a slow wrong pose the model is sure of (the squat video's
lifted ankle at 2.8 to 3.8 s passes in all 30 frames; job 52a's two signs); a wrong head at a
right distance from the shoulders (a head moved at random is used in 16 to 22 in 100 frames since 51c, 12 to 14 at 0.25; no measure reads the head); at
8 frames a second only a move of more than 2.5 m is a jump; the follower used until job 52d may
follow a reflection (since 51c the model itself follows one body; see "As built, measured again"). What it costs: a point whose parent is hidden decides nothing, 0 to 6 in 100
of the big joints on the videos that set numbers (most, the far ankle while the far knee is hidden).

**As built, stage 4 (50c-iii, 2026-11-17).** `BodyMeasures` (`packages/movement/src/body`) takes
the steady points of each frame and gives one fixed list of 38 measures, the same for every
exercise: ten joint angles (elbows, shoulders, hips, knees, ankles), nine leans against "down"
(the trunk from upright; upper arms, forearms, thighs and shins from hanging), six heights above
the floor in the body's own legs (hips, shoulders, wrists, ankles), two widths in its own trunks
(hands apart, feet apart), and eleven left-against-right differences. **Both readings are kept,
never one chosen here:** each measure is read on the flat picture and from the 3D points, and
each movement uses the one that is steadier from its own phone place (job 52a), since neither is
always the better. Measured on Kd's six videos with `measure-check`: side on, the near side is
read flat in every frame it is read in 3D, and the flat reading shakes less for most measures (the
squat's knee 0.22° against 0.40° in 3D); side on, the 3D arms read 15° to 25° away from the flat
picture where the arm lies across it (the squat's straight arms 25° more bent); from the head end
of the bench, the lying man's trunk is refused flat in 319 of 321 frames (the two given read 110°
and 111°, lying) and read lying in 3D in all 321. **How sure.** `shown` is how much of each part
it measures the flat picture shows, its length on the picture against its own length in 3D, parts
laid end to end included, how much of "down" the picture shows for a lean or a height, the lines
from the foot to the hips and on to the points for a height, and the line between the two points
for a width. Below half, the flat reading is not given: the picture's own shake could turn the part
any way. Above half a share proves nothing (round one and its re-check): two parts each shown 0.94
of themselves can bend 40° towards the camera and look straight, and side on a limb bone reads
steadily longer or shorter on the picture than in 3D, each by its own amount (the curl's upper arm
1.38 of itself, the squat's far shin 0.81), so a length can hide a turn. So a flat reading is given
only while it agrees with its 3D reading (`off`, the difference): **within 30° for an angle, 0.15 of
a leg or trunk for a height or width**, each the difference not passed in 95 frames of 100 where
the picture shows every part at cos 10° of its length or more (the 3D points' own error: measured
25.9° and 0.124), raised to the next 5° or 0.05, set by `measure-check` from Kd's videos that set numbers
(from three of them and tried on the fourth: three folds set 30°, one 25°; on the one left out 93
to 99 in 100 of its flat angles are given). A height is compared above the foot seen in that frame,
in both readings, since the 3D floor is placed by the picture and remembered. What it gives,
measured: a squat filmed from the front, whose knee bends towards the camera and looks straight, is
refused once the bend passes 30°, with the arms hanging or reaching to the phone (a knee bent to
120° is never read straight); side on, the squat's and chair squat's near leg, trunk and heights
are given flat in every frame, the curl's elbow in 145 of 159 (where its 3D arm is more than 30°
off, two models that disagree decide nothing); a flat angle at the edge is given up to 30° off (the
chair squat's folded arm, pointing at the camera, 24° flat and 49° in 3D in the middle); the
squat's feet apart, across her body, never; from the feet of the bench the trunk in 221 of 596
frames, 82° in the middle where lying is 90° (59° in 3D, the video's "down" taken as upright). How
sure a movement needs a reading is its own number, set from its own videos (52a). **Heights**
stand on a remembered floor, where the lowest heel or toes have been: it drops at once to a lower
foot, and rises to the feet only after they have been seen above it for a second, longer than a
body stays up in a jump of 1.1 m (0.95 s), and only when they show the body moved: both feet seen
above it, or one foot as far below the hips in 3D as when it last stood on the floor, within 0.05 of
a leg (a standing foot's drop shakes by 0.042 in 95 frames of 100 on the squat video). So one foot
lifted while the other is hidden leaves the hips at standing height, and a step back from the phone
moves the floor a second later, at once when the body's size on the picture changes by more than
0.15 (while a person stays in place it changes by 4 to 11 in 100 on Kd's videos). A height is read
only while a foot is in view. Checked from outside the code: on the squat, every number of Kd's own
`analyze_squat.py` (2026-09-28, measured its own way on the heavy model's points, and checked on the heavy model's own file since 51c) is met within 3°, the 3D knee within 3.5° since 51c (each rep's deepest knee
within 0.6°, the hips' drop within 0.03 of a leg). The same videos at half the frames a second: 0
to 1 in 100 readings differ on the videos that set numbers, and 95 in 100 lie within 0.9° to 2.7°. About
105 microseconds a frame on the laptop (the phone's number is job 51's). What it cannot do yet:
heights for a body lying with its feet in the air (the floor is the feet; job 52c's floor work); a
floor first seen, or set afresh, under a lifted foot while the other is hidden; for a second after
a step, heights stand on the old floor; from the head end of the bench, where the legs are seen in
6 frames of 100 and the stand-in follower changes bodies (his size on the picture jumps up to
threefold within 3 s), the hips' height is read flat in 8 frames, 4 of them below the floor, with
the 3D reading agreeing: the leg points themselves are wrong (52d); a reference video's "down" is
taken as upright, so a camera looking down at a bench gives its 3D leans no true "down" (the phone
gives its own).

### 12.3 A movement, and an exercise on top of it

Many exercises are one movement with other equipment (a squat with a barbell, with a
dumbbell, to a chair). So there are two files.

- **A movement:** where the body is, what moves together and how far, what stays still, the
  path and the order, the speed, the kind of counting (a rep · one side at a time · a hold ·
  a fast rhythm · timed only · a jump), and where the phone stands. Built and proven once.
- **An exercise:** the movement it uses, its own ranges, its mistakes from proper sources
  (each checked by the camera, or marked "the camera cannot see this from here"), its words
  and voice lines, and one honest level, which the Library shows: **the camera counts and
  coaches · the camera counts only · count by hand or timer** (a machine that hides the
  body is the third).

Exercises of one movement are twins by declaration: a count of one on the other's video is
expected, never a fault. Every number in either file names where it came from (which
videos, or which source). Adding or removing an exercise changes no engine code.

### 12.4 How one exercise is made (it replaces §11.3 where they differ)

1. Kd names it. The terminal says where the phone stands, which way the person faces, and
   which of the three levels it expects.
2. Kd gives **3 to 5 videos of different people**, filmed from about there with the whole
   body in the picture (1 or 2 for a twin of a movement already proven), and a research
   file on its form; a coach's "common mistakes" video where one exists. He records nothing
   himself, and the terminal does not go looking for videos (Kd: *"that will consume more
   tokken"*).
3. The line measures them (50b). **The numbers are set from all the people but one and
   tested on the one left out, in turn**, so the score says how the exercise does on a body
   it has never seen.
4. The research file says which mistakes matter and what good form is; the numbers of a
   rule come from measuring the videos, since an article's angle is not measured the way
   the camera measures it. A safety claim is checked against one proper source (§11.3
   step 5).
5. The proof of §12.5, then the voice script (§12.6); the clip (§11.3 step 8) is the page job's (the list below). **Two lines are
   recorded for every exercise, together: its how-to (`how_<exercise>`) and its name
   (`name_<exercise>`, written as it is said, "Easy bar curl.")**, which the coach says after "Next
   exercise." (Kd, 2026-12-17, 53j). An exercise with no name recorded fails GitHub's checks
   (`voice.test.ts`; a Library exercise with no camera file, `cameraLibraryJoin.test.ts`), so no
   terminal has to be reminded. **Its line in `CAMERA_EXERCISES` says what of the body the camera needs (`needs`: "whole" or
   "upper") and whether the person can step back (`spot`: "free" or "fixed")** (53l): the app does not compile without them. An
   exercise that needs something else in view (the legs alone, at a machine) adds that word to `BodyNeeded` (`inPicture.ts`) and
   records its two lines, "Step back until ..." and "Move the phone back until ...", in its own job.

**What every finished camera exercise has** (Kd, 2026-12-27, `rulings/2026-12-27-exercise-list.md`). Both exercise folders. An
exercise job's plan shows Kd this list as a small table, each part marked done, planned or left to the page job; an exercise is not
finished while one is missing. **A job in any folder that gives exercises something new adds its line here in the same pull request**,
and to the check where a test can see it.

**Two kinds of job make it, never one job both** (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`). The page, the pictures, the app on the
phone and the walk cost a job nearly the same for two exercises as for fourteen, so they are done for many exercises together.

- **A camera job** is the camera's work alone: the parts marked "camera" below. It makes no Library page, picture or clip. It names
  each of its exercises in `apps/mobile/test/waitingForPage.ts` (`WAITING_FOR_PAGE`): by its camera file's id, or, for a hold, which has
  no camera file, by the `key` of its line in `CAMERA_EXERCISES`. Its camera is KWAZO Pro's: which exercises are free is Kd's fixed
  list of 20 (63h, §13.2), and no job adds to it.
- **A page job** makes the parts marked "page" for the exercises that wait, as many as Kd says, when he says, in whichever exercise
  folder he asks. It takes each off the waiting list, and writes how common each is (`lifts`, §13.2).
- **No member meets an exercise that waits**: the camera opens only from an exercise's page (`cameraFor`), and Try the camera is in a
  folder's own copy alone. Every exercise job's plan and its last message say how many wait, by name.

| The part | Its job | Where it is | What catches it missing |
|---|---|---|---|
| Its reference, the clip and picture members see, watched whole and held against its research file and the real videos: the right exercise, good form, where the phone stands, and, held beside the real video it was made from, nobody real in it (65l); what is wrong told to Kd, who decides whether it is made again (Kd, 2026-12-28, `rulings/2026-12-28-54o-i.md`) | camera, before its plan; the page job again, before it uses them | Kd's `final` folder, `D:\vidoe referene\<exercise>\final` | by eye, named clip by clip in the plan |
| The camera counts it, proven on Kd's real videos and read the same by the phone (§12.5) | camera | `packages/movement/movements`, `exercises` | the proof |
| Every common mistake of its research file, checked or marked with why; its page shows the same list | camera; its page shows the list once the page job makes it | its camera file, its Library file | `cameraLibraryJoin.test.ts` |
| Its line in the app: what of the body the camera needs, who moves back, where the phone goes | camera, with `libraryId: null`; the page job joins it to its page | `CAMERA_EXERCISES` | the app does not compile; `finishedExercise.test.ts` |
| Whether its body lies wide, from its real videos, so that somebody cut off at the sides of an upright phone may be told it can be turned (53q-ii, §12.6) | camera: name its videos in `scripts/bodyShape.ts`, then `body-shape --write` | `packages/movement/wide-exercises.json` | `bodyShape.test.ts` |
| Its Library page: the name, other names, what it is in plain words, steps, muscles, equipment, level, sources (§13.2) | page | `packages/shared/library/exercises` | `finishedExercise.test.ts` |
| Its picture, its clip, and the picture with the body's lines, shown before the camera starts | page | `apps/api/tools/library-media.ts`, from Kd's `final` folder | `finishedExercise.test.ts` |
| The coach's voice: its name and how to do it, recorded by Kd | camera | `packages/movement/voice` | `finishedExercise.test.ts` |
| How common it is: its count of lifts on Strength Level, its page there and the day it was read, or `null` where the site has none for this very exercise; it is the Library's order (63h) | page | `lifts` in its Library file | the Library's check refuses a file that does not say |
| The form score: how far, how steady, how still a proper rep is, from the real videos (§13.10) | camera | `quality` in the movement's file, by `quality-check` | the file is refused without it |
| The form report: the words for a rep that went less far | camera | `RANGE_WORDS` | `finishedExercise.test.ts`, `formReport.test.ts` |
| The form report's tags on the right parts of its picture | page | the report's page | by eye, on the phone |
| A lift counted with the weight in the near hand is one hand a set | page | `changeHandsEachSet` | `cameraLibraryJoin.test.ts` |
| A short look on Kd's phone, in the folder's own copy: each new exercise opens its camera screen from Try the camera | camera | | by eye, in the job's own sheet |
| Walked on Kd's phone in four shapes: the page, the picture before the camera, the camera opened, and its report from a sample workout | page |  | by eye, in the job's own sheet |
| Its pictures and clips copied to the online server before the next update's seed | page | `RUNBOOK/test-server.md` | named in the job's handoff |

`finishedExercise.test.ts` (`apps/mobile/test`) starts from the camera files on the disk, so no hand-kept list can leave one out: a
camera file with no page is red unless `WAITING_FOR_PAGE` names it, and there it owes every "camera" part a test can see. So is a
line of `CAMERA_EXERCISES` with no camera file and no page, but the three that were in Try the camera alone before 2026-12-28 (the
plain lunge, sit-up and hip thrust; the L-Sit, a fourth until 54q-ii, waits for its page). One named
there that has a page is red, so the list is always what is true and a half-made page is never let through as waiting. An
exercise is let off the camera there only by Kd's own ruling that it is counted by hand.

### 12.5 The proof table (it replaces §11.2 tool 4 and §11.6)

For every exercise, on real videos:

- its own good-form videos count what a person counts by eye, and **no correction is
  spoken on them**;
- each mistake video fires its own mistake and plays its own line, and no other;
- **every other movement's videos count 0 and say nothing**, with the parts of every video
  before and after the set, and a small set of everyday clips found once;
- each video is replayed the ways the world changes it (nearer, farther, the phone tilted,
  fewer frames a second, shaky points, a passer-by) and **as a phone lower, higher or
  turned would see it**, redrawn from the 3D points; the count must hold. The redraw is
  kept only if, drawn from the phone's own place, it lands on the original points. **Since
  2026-11-20 the phone standing on the floor is the first place a count must hold** (Kd:
  most members will stand it there), proven on real floor videos where there are any, and
  the redraw is kept only if it also reads as those real videos do ("As measured and
  planned, a phone on the floor", below);
- §7.6's fuzz and speed gates.

The table runs on GitHub for ALL exercises whenever an exercise or the engine changes. One
page lists every exercise with its real numbers. **The phone tests itself** (job 51): every
exercise's videos are played through the phone's own pose model while it sits on the
cable, and its counts must match the laptop's.

**As built, the phone test (51a, 2026-11-17 and 18; `rulings/2026-11-17-51a.md`).** A folder's
copy of the app holds a test screen, opened only from the laptop's cable, that plays the kept
videos, or the laptop's own decoded pictures of them, through Google's own Android library
(MediaPipe Tasks `tasks-vision` 1.0.0, the laptop's own release line, from the app's own Android
code in `apps/mobile/modules/phone-test`; the store's app holds none of it) on the very frames
the laptop read. `corepack pnpm --filter @app/movement phone-test` sends the files, takes one
file a run back and deletes everything on the phone. A run is **not comparable**, and nothing
in it used, when it read other pictures or ran other settings, or reads its person a wrong way
(a picture late or early, mirrored, the sides swapped, no 3D); **compared only** when the phone
decoded the video itself, which judges its video decoder as well as its chip; **the same** when,
on the laptop's own pictures, it lies within a tenth of the model's own shake from the laptop in
99 of 100 big joints, no joint in any frame further than the shake in 3D or four times it on the
picture, and gives a reading the laptop does not in at most 1 of 1,000; otherwise it
**differs**. A file naming another plan, video or model than the run's is refused, and each kind
of run clears its old files before it sends anything. Whether a chip that differs counts the same is the proof table's question (from
52a: the laptop's count, reason for each rep not counted and spoken line), never this test's.
The library sends Google usage reports by itself (never a picture or a point); a copy's
manifest takes away the transport's only sender. Measured on Kd's phone (motorola moto g35 5G,
Android 15), 66 runs:
- **3D points, and up to four people, from every model on both chips**; where the laptop found
  more than one person, the phone found as many in 16 to 58 frames of 100.
- **The main chip gives the laptop's numbers**: on the laptop's own pictures of the chair squat,
  all three sizes, 0.15 to 0.18 mm in 99 of 100 big joints in 3D (0.02 mm in the middle, where
  the model itself shakes 9 to 11 mm a frame), its largest 3D gap 0.03 to 0.05 of the shake, and
  0 to 1 of 17,024 readings given by one only. Not bit for bit (two processors round their last
  digits apart): on the picture lone joints in single frames reach 1.9 times the shake (one hip
  in 2,121, its 3D unmoved). The same in use. The
  **graphics chip differs**: 49 to 58 mm in 99 of 100 there; phone against phone on the same
  pictures, asked for one person, its big joints lie 0.9 to 2.2 cm from the main chip's in 95
  of 100 on the three standing videos and 2.9 to 5.1 cm on the floor video, the flat near-side
  knee, hip and trunk lean spreading 0.5° to 1.1° with full and leaning 0.3° or less, but one
  far knee in 3D leaning 3.6° (full, chair squat). Decoding the files itself, the phone lies 1
  to 6.5 cm from the laptop even on the main chip: that is its video decoder, and a live
  camera's pictures are not decoded from a file.
- **One picture takes**, the middle, asked for one person / for six: lite 42 / 71 ms on the
  graphics chip and 69 / 128 ms on the main chip, full 54 / 83 and 100 / 151, heavy 137 / 167 and
  278 / 335; a model starts in 0.3 to 1.5 s. The main chip ran on the library's own number of
  cores, which is one (51b-i measured it), on a still screen with no camera.
  Heavy cannot run live on this phone on either chip.
- **Asked for one person, the model shakes 2 to 5 times less** than asked for six (on the laptop,
  a used big joint's middle frame-to-frame shake in 3D: 0.9 to 4.4 mm against 4.9 to 11.2 mm on
  the standing videos, 8.6 to 13.1 against 18.0 to 30.6 mm on the floor), and one against six
  moves big joints 5 to 12 cm in 95 of 100. Every kept file and every number 50c fitted was made
  asked for six, until 51c measured them again asked for one.
- **The sizes read the body apart, most where a limb points at the camera**: full against heavy,
  asked for one, the flat near-side knee, hip and trunk lean by 1.7° or less and spread 2.8° to
  5.4°, the 3D elbow leaning 10° to 40°. Neither is known to be right there: heavy reads the
  squat's straight arm 25° bent in 3D (§12.2).
- 51a picks nothing; job 51b picks on the live selfie camera.

**As built, the main chip on more cores (51b-i, 2026-11-18).** The library's Android door has no
cores setting; its own settings have one (XNNPACK's number of threads), reached from the app's own
debug code (`PhoneTestCores.java`, in the library's package, which only replaces the chip's part of
the settings and refuses anything but the main chip). A run names its cores in its file; a file on
other cores than the run asked for is never judged as it, nor one asked for 2 or more cores that kept
1.3 or fewer busy (the file says back the plan's number; only the cores busy show the phone took them).
Each picture's reading also writes the app's time on the cores, so a run says how many it kept busy.
Measured on Kd's phone (a Unisoc UMS9620, eight cores: four at 2.2 GHz, four at 2.0;
`measured/phone-test/phone-facts-51b-i.txt`), 40 runs, asked for one person, on the laptop's own
pictures of the four one-person videos:
- **The library's own number is one core** (1.03 to 1.05 busy), and its numbers are XNNPACK's on one core.
- **More cores change nothing in the numbers**: on 1, 2 and 4 cores every point of every picture is
  the library's own, digit for digit, on all four videos with both models (33,495 points a model).
- **They make it faster** (the middle / 95 in 100 of a reading, over the four videos): full 103 / 123 ms
  on its own, 68 / 83 on 2 cores (1.54 to 1.66 busy), **52 / 68 on 4** (2.25 to 2.68 busy); lite 80 / 98,
  54 / 70, 44 / 59; the graphics chip full 69 / 77, lite 51 / 57. Full on 4 cores is faster than full on
  the graphics chip in the middle on the three 1080-wide videos (49 to 56 ms against 68 to 72), not on
  the 720 by 1280 chair squat (47 against 46); lite on the graphics chip is the faster in 95 of 100 (57
  against 59) and on the chair squat (33 against 40). 51a read the graphics chip faster (full 54, lite 42
  ms, the phone decoding the videos itself, thermal status 1); here it read the laptop's pictures, at
  thermal 1 on the squat and 2 after, and the squat's full run was 72 ms at 1: why is not known. Which
  is faster live is 51b-ii's. Seen from outside (`top -H`) during a 4-core run: three helper threads of
  the library at about 27% each beside the test's own. Android's thermal status reached 2 ("moderate"),
  on the charging cable.
- **Asked for one person, no chip gives the laptop's numbers, the main chip included**: the library
  looks for the body where its last points were, so the last digits two processors round apart are
  carried from picture to picture and grow (the squat's hip 0.01 mm apart in the first picture, up to
  7 mm later). That the main chip is the laptop's model holds asked for six (51a), where it looks afresh
  in every picture. So the laptop's numbers are judged on a phone by the count and the reasons (52a),
  never by its points. How far apart, big joints in 3D in 95 of 100 (standing videos / floor video), and
  the flat knees, hips and trunk lean, the largest lean and spread:

  | | full model | lite model |
  |---|---|---|
  | the phone's main chip against the laptop | 1.3 to 1.4 cm / 4.0 cm; lean 0.3° or less; spread 0.4° to 1.3° standing, 3.9° on the floor | 1.8 to 2.2 cm / 4.4 cm; lean up to 1.3° (the squat's right hip and knee); spread up to 10.3° standing (the squat's right knee; 5.6° otherwise), 4.0° on the floor |
  | the graphics chip against the main chip | 1.4 to 1.8 cm / 3.9 cm; lean 0.4° or less; spread 0.4° to 1.7° standing, 2.9° on the floor; the largest in any picture 5.6 cm standing, 50.4 cm on the floor | 1.9 to 2.1 cm / 4.6 cm; lean 0.4° or less; spread up to 4.6° standing, 3.9° on the floor; the largest in any picture 8.2 cm standing, 14.1 cm on the floor |

  The graphics chip is about as far from the main chip as the main chip is from the laptop (full: 1.4 to
  1.8 cm against 1.3 to 1.4); lite is up to twice as far as full, so 52a's "largest gap on a chip the app
  allows" is lite's numbers wherever lite is allowed.
- 51b-i picks nothing; the live runs are 51b-ii's: full on the main chip on 4 cores, full on the
  graphics chip, lite on the main chip on 4 cores.

**As built, the live camera (51b-ii, 2026-11-18).** A folder's copy holds a second test screen, opened only from
the laptop's cable (`PhoneTestLive.kt`), that runs the phone's own camera as the camera screen will: CameraX's newest
picture at 480 by 640, turned upright and mirrored for the selfie camera as Google's own Android sample does, the
library's live mode (it drops a picture while it is busy), asked for one person, the camera and the skeleton drawn.
`corepack pnpm --filter @app/movement phone-live` sends the plan and the models, lets the copy use the camera (and
takes it back after, when the copy did not have it), shows one still picture of a person and then Kd's four one-person
videos full screen on the laptop for the phone's camera, keeps the laptop awake, waits for the phone to come back to
the cable, takes its files back and deletes everything it sent. Nobody exercises and nobody is filmed, and no picture
is ever written: a run writes, each second, the camera's pictures, the model's answers, those that found the body, the
wait from a picture to its answer and the app's time on the cores; each minute, heat, battery and memory. Each set-up
of the ladder runs 20 minutes off the charger, cooling between runs (at least 10 minutes, until the phone is no warmer
than at the first run's start, at most 30); a run the cable goes into is dropped and made again. `phoneLive.ts` judges
each run: **not fair** when it is not that step's run (its plan, step, camera, model, people, chip, cores or picture
size), is short of 20 minutes by its count or by its real length, had the charger in at any moment, saw the body in fewer
than 80 in 100 answers in any minute, or kept 2.7 cores or fewer busy when asked for 4 (the app's own camera, turning and
drawing kept 1.65 busy with the model on the graphics chip, so one core more; 51b-i's 1.3 was set with no camera; a
main-chip step asked for another number of cores has no bar and is never judged); or, having fallen short, when the
model was waiting for the camera (it answered 95 in 100 of the camera's pictures), the battery saver was on, the
battery fell to 15%, it started above Android's thermal status "light" or with the battery above 40 °C (the first run
included, so a test started on a hot phone is never stepped past), or it started warmer than the first run; **holds**
when, fair, every minute answers 15 times a second or more, over each second's real length; otherwise it **falls
short**. A step with a note of a failed start is not fair, a still body is read only as the look the plan asked for, and
files kept beside another plan are refused. The pick is the first step that holds, every step above it having fallen
short in a fair run: a step not run fairly is run again, never stepped past. Measured on Kd's phone (moto g35 5G), the
phone facing the laptop's screen, the second try (the first ran its first run on the charger and was stopped):
- **Full on the main chip on 4 cores held** (3.82 cores busy): 24.6 to 25.3 answers a second in its first four minutes,
  then, the phone warm, 17.4 to 20.0 in every minute after (its slowest second 8); the wait from a picture to its answer
  74 ms in the middle, 94 to 96 once warm; the body found in 89 to 94 in 100 answers; 7% of the battery in 20 minutes
  (69% to 62%), the battery 32.8 to 37.8 °C, Android's thermal status 1 at the start and 2 after; the app 242 to 343 MB,
  no growth, 712 to 1,041 MB of the phone left free. **It is the pick.** Its margin over 15 is about a sixth in its
  slowest minute (17.4) and a fifth to a quarter in the other warm minutes (18.2 to 18.8), before the camera screen adds
  the engine, the voice and its own drawing: job 53 measures it again on the real screen.
- **Full on the graphics chip** answered 27.1 to 28.1 a second on 1.65 cores, cooler (31.8 to 33.3 °C, thermal 1 until
  minute 15), 6% of the battery; **not fair**: the camera saw the body in only 57 to 77 in 100 of its answers. **Lite on
  the main chip on 4 cores** answered 18.1 to 29.8 a second on 3.30 cores, 8% of the battery; **not fair** the same way
  (62 to 81 in 100 in its first ten minutes, 94 to 96 after). Why the body was lost in those two runs and not in the first
  is not known; neither changes the pick, since both stand below it.
- **A still body, from the laptop's screen** (not a person in the room), full on the main chip on 4 cores, on the
  cable: the back camera 24.3 answers a second, its used big joints shaking 1.4 mm in 3D in the middle; the selfie camera
  25.7 a second, 2.1 mm. (The first try's report gave 2.7 mm and 2.1 mm; its files were not kept.) The selfie camera is
  not steadier than the back one here; how either reads a person 2 to 3 m away is job 53's.
- **The selfie camera's picture is mirrored before the model reads it**, as Google's own Android sample does, so the
  model's left is the person's right. It changes neither speed nor shake; the form rules compare left against right, so
  job 53 decides knowingly how the camera screen hands the picture over.
- Nothing chosen is Android's alone: the same model and the library's own settings exist on an iPhone, which gets its own
  test (§12.5, 51a).

**As built, the kept videos measured again (51c, 2026-11-18; `rulings/2026-11-18-51c.md`).** Every kept file is now
what the phone runs reads: Google's full model, asked for one person, at 30 frames a second
(`scripts/keptVideos.ts` names the model; `measure-points` makes that by default and `--keep` refuses any other). Asked
for one, the model gives one body in every frame whoever it is, so **which videos may set a fitted number is written,
never inferred**: a video sets numbers only when a terminal has drawn it (16 frames spread over the whole video) and
seen the person exercising in each frame drawn (`KEPT_VIDEOS`, with what the pictures showed), that look names the very
file by its SHA-256 (a file measured again sets nothing until it is looked at again), the file is the phone's model
asked for one person at 30 frames a second, every frame holds one body whose size can be read, and **the plain sign of a
changed body** finds none: the body's middle moving faster than a jump's take-off (5 m/s; for a jump of 1.1 m,
√(2 · 9.81 · 1.1) = 4.6) or its size on the picture jumping by more than 1.25 times from one frame to the next
(`bodyChanges`, `scripts/follow.ts`; across a frame with nobody, the body after is judged against the body before). Measured: on the six new files the middle moves at most 1.5 m/s and the size at most
1.12 times, and the sign finds nothing; on the old six-person bench files, with the stand-in follower, it finds 80
changes each (up to 27.6 m/s and 4.5 times); a woman put in the squatting woman's place 0.38 m off is found (11.3 m/s);
another body of the same size in the same place is not (job 52d). A video nobody has looked at sets nothing.
- **The two bench videos follow the right man** in every one of 16 frames drawn each (never the reflection), and still
  set no number: filmed from the ends of the bench, the model marks the head-end man's knees and feet hidden in 98 frames
  of 100 and puts the barbell man's knees off the picture in 64 and his feet below it in all. They try the refusals.
- **The numbers set again by their rules**: the bone allowance 0.3 of the trunk (was 0.25); steady on the picture 2 Hz at
  rest +10 Hz a m/s (was 0.5 +10), in 3D 0.05 Hz +20 (was 0.05 +10); the angle limit 30°, the length limit 0.15 and the
  floor's size change 0.15 unchanged. Set from three of the four and tried on the fourth: the bone 3 of 4 folds, the picture
  4 of 4, 3D 2 of 4 (without the chair squat the other three set 0.25 Hz +10, which leaves her moving joints 1.14 cm
  further off than the model's own shake, over the rule's 1 cm: the 3D setting rests on the four together). **The bicycle crunch sets the bone allowance**: twisting, his far leg straightens and its 3D length
  changes, so at 0.25 his real left knee and foot are refused in 16 frames from 0.6 to 1.5 s (1.1 in 100 of his sure
  joints, above the rule's 1 in 200); without him the others set 0.2. The price: a head moved at random is used in 16 to
  22 frames of 100 (12 to 14 at 0.25); no measure reads the head.
- **Found**: at 0.57 s of the crunch the phone's model swaps his legs for two frames (his left knee thrown 16.6 m/s and
  back at 13; a knee in a crunch moves 0.4 to 3): the check refuses both legs as swapped until 1.1 s. Drawn 1.3 times
  bigger the same throw passes the jump limit, is refused as a jump, the swap is not seen and his wrong right leg is used
  for a few frames (a known limit, 52a). From the side, the phone's model marks the squatting woman's far knee hidden in
  every frame, so her feet apart is read in no frame (the heavy model read it in 3D in 73).
- **Against Kd's own squat measuring** (made on the heavy model): the engine's measuring, on the heavy model's own file
  (`test/outside`), within 3° and the 3D knee within 3.5° (its looser 3D steadying reaches 2.1° to 3.2° deeper at the
  bottom than his median filter); the phone's model on the same video, from his numbers: the deepest knee 0.2° to 2.8°,
  the hip 0.9° to 3.0°, standing, the knee 4.3° and 4.8°, the hip 0.5° and 2.3°.
- **The body's half-rate and steadiness**: at half the frames a second, 0 to 0.7 in 100 of big joints answered
  differently (the bench videos now 0.2 and 0.4, from 3.2 and 3.3); readings 0 to 1 in 100, 95 in 100 within 0.5° to
  2.1°.

**As built, the movement matcher and the squat (52a-i, 2026-11-19; `rulings/2026-11-19-52a-i.md`).** A movement is
a file (`packages/movement/movements/squat.json`, checked by `movementSchema` in `@app/shared` and by `checkMovement`
before it is trusted: rule names of letters, digits and spaces, one depth rule above 0, the drive and a rise on a height,
"apart" on a left-against-right measure, a rep's time over the rep). It names the drive (the measure whose fall is the
rep: for the squat, the hips' height, read on the picture only, since from the front the 3D heights drift by up to a
third of a leg while a person stands still), what standing tall is (knees within 20° of straight, the trunk within 20° of
upright, not fitted), and its rules, each read in the person's own terms. **Two roles:** a "count" rule says how far a
rep went (depth, knees bent): a rep that fell short, having gone at least three quarters of the way on every count rule,
is not counted and says why; a "match" rule says what kind of movement it was (hips and knees bending together, chest up,
feet stay down, feet stay in place, stance holds, hips alike): a rep that breaks one, or a dip that never tried, is
another movement, with no count and no word. A rule the camera must see is unseen, and the rep decides nothing, when its
readings break off anywhere in the rep or the 0.3 s after it for longer than 0.1 s or one and a half frame steps; one
marked "when seen" (stance holds, hips alike) is checked only where the phone's place shows it. A left-against-right
reading counts only when the picture and the 3D points both see the sides differ (a man's leg pointing at the camera read
173° on the picture and 137° in 3D). The feet are read on the picture against the body's size while standing (from the
front the size read from the thighs lags about a second behind a squat, and still feet and hips seemed to move): heels
and toes for where they stand, from the top of the rep before; for leaving the floor, each foot's rise above the lowest
place it reached in the same rep (never from the top before: in reps with no pause a hop's feet are already leaving the
floor as the rep before comes back up), its heel and toes both, and both feet where both are seen (side on, the far foot
wanders 4 to 5 cm at the bottom of a real squat), a point back from hiding starting afresh. Standing is the highest still
standing remembered; a
lower one is taken only once held for a second, so a slow descent never becomes the new standing; a repeated frame
decides nothing; at the end of a set a rep counts only once back up for 0.3 s (on Kd's four squat-jump videos the feet
leave the floor from 0.17 s before to 0.2 s after the hips are three quarters up, in 18 take-offs of 19). `MovementMatcher`
(`packages/movement/src/movement`) is pure, about 22 microseconds a frame in the middle and 60 at most on the laptop (measured after round one).
**The numbers** are set by `movement-check` from eight people (Kd's folder `D:\exercise video collection`, 2026-11-19,
and his reference squat), from the reps counted by eye (the deepest dips of each video, as many as were counted): a count
rule a quarter of the way back towards standing from the shallowest rep; a match rule beyond the furthest rep by half its
distance from the middle rep; each person left out in turn. **Measured:** the eight people (2 side on, 4 from the front,
2 in between; 24 reps) count what was counted by eye with the squat's numbers and with themselves left out, and the same
at 7.5, 8 and 10 frames a second; the chair squat (2) and the kettlebell goblet squat (2) count right with every set of
numbers; 28 videos of other movements (jumps, squat jacks, lunges, split squats, step-ups, deadlifts, Romanian deadlifts,
swings, good mornings, rows, calf raises, presses, curls, a crunch, two bench presses) count 0 with every set of numbers
and are given no word; a real squat turned by hand into a hop of 5 to 15 cm at the top, or with the feet carried out
wide, counts 0, and so does the hop with the feet or the whole body hidden in the air, and hops of 10 and 12 cm starting
0.2 s before each rep is back in five reps with no pause. The limit: leaving the floor is told from about 3 cm. **Then fresh**, 39 videos never looked at while
the rules were first chosen: 33 of 34 other movements count 0; **a kettlebell push press counts 3 of its 4 dips** (knees
120° to 127°, the hips 0.15 to 0.19 of a leg down, as deep as the shallowest squat of the eight): open, for 52b, where the
squat's depth is set from its form standard; of three squat variants on a still camera, the plate goblet squat (4) and a
Smith machine clip that starts low (0) count right, and **the barbell front squat counts 2 of 3** since round one's
re-check (her third rep, rising in the video's last 0.3 s, reads both feet 3.1 cm up, over the 3 cm number: open, a missed
rep, for 52a-ii); two whose camera pans or tilts are reported, never judged
(a moving camera makes still feet look as if they moved). Each video is played with its first and last pictures held
for a second (a live set starts and ends with the person in view; the engine learns a body in its first half second).
The 72 files take 7.7 MB in git (§12.7: where 200 exercises' files live is job 54's). The squat is not passing until the
two open cases are closed; nobody uses it before job 53.

**As built, the replays (52a-ii-a, 2026-11-19; `rulings/2026-11-19-52a-ii-a.md`).** `scripts/replays.ts` plays each judged
video again: **nearer** (up to 1.3 times bigger, the whole body kept in the picture; a video whose body cannot grow 1.05
times is not counted as tried), **farther** (0.6), **tilted** 15° each way ("down" as the phone's sensor gives it), **15 and
8 pictures a second**, **uneven** (each picture 1 to 4 camera pictures after the last, as live mode drops them), **shaky**
(every point 1 cm afresh, 95 in 100), **the chip's gap** (every point moved by the very gap the chosen set-up, full on the
main chip on 4 cores, read from the laptop on the same pictures of the squat and the chair squat, 51b-i; kept as body points
in `test/phone-points` under labels of their own: the foot points 0.7 to 1.1 cm up or down in 95 of 100, heel and toes mostly
together; a drift drawn by hand, each point alone, was harsher than the phone), and **a passer-by** about 1 m from the phone
hiding everything under them (0.45 of the picture's width) for 0.8 s, between reps and at a rep's bottom (with no rep, the
video's middle and where the hips are lowest), taking at most the one rep it covers. `movement-check --replays` prints the
table. **The numbers are set from the eight people as filmed and as each replay that changes only how the camera reads a
body** (all but the passer-by): set from the videos alone, two fresh videos lost reps as filmed. Measured: under each of the
11 held replays every other movement (61 videos) counts 0 and is given no word; the 13 squat videos with a count by eye
count 35 of 35, every person also with themselves left out of the numbers, but where a passer-by covers a rep (the one
between reps 34, the one at a bottom 23: each rep it hid decides nothing). Shown, never held: the graphics chip's gap 35 of
35; the small model's 9 of 35, and one kettlebell swing counts 1; 3 pictures in 10 dropped at random 33 of 35.
**Jumps, true to gravity** (in the air 2·√(2h/g), the whole body carried up; `test/movementHops*.test.ts`), on three squat
videos (side on; in between with no pause between reps; from the front), taking off from 0.2 s before to 0.2 s after a rep
is back up, as filmed, at 15 and 8 pictures a second and with pictures skipped unevenly: **no jump of 8 cm or more is
counted** (Kd's four squat-jump videos lift the ankles 12 to 34 cm); jumps of 10 and 15 cm with the feet hidden or the
pictures missing for 130 to 240 ms round their top, or one foot lost at take-off and the other in the air, are never counted;
a jump from the bottom is refused from 8 cm where both feet are seen. **Known limits, in plain sight:** smaller hops (4 to
6 cm) may count, the feet's own wobble at this camera being up to 4 cm; side on, with only the near foot seen, a jump from
the bottom counts up to 10 cm and is refused from 12 (the model slides that foot 2.6 to 4.4 cm up the picture at the bottom
itself): a squat done with a hop, never a squat jump. **What changed in the matcher:** the feet are read as the model gave
them (steadying trails a fast foot); a foot point's rise is from where it rests, its lowest place on the picture over the
whole rep, worked out when the rep is judged (the way up and the 0.4 s after hold the floor before a take-off and after a
landing), never below 0; a foot is up only when its heel and toes are, the body only when both feet are where both are read,
and at the bottom only with both feet read; a foot point hidden longer than a break reads nothing for the rest of the rep;
a rep whose feet are hidden at the moment it would be judged waits for them, and one that ends hidden decides nothing; the
break that leaves "feet stay down" unseen, pictures in it or none, is the longest that hides no 10 cm jump
(`PROMISED_JUMP`, with a centimetre of room; 2·√(2(0.10 − 0.04 − 0.01)/g), 202 ms); the moment after a rep is 0.4 s (the measured take-offs reach 0.2 s, and a
12 cm jump then rises past twice the feet's number); once back up, a rep is no longer dropped for the hips being unread. The
fresh barbell front squat counts 3 of 3 (was 2; looked at for this, so no longer a fresh test). The numbers: depth 0.16, knees
125°, hips and knees together 34°, chest 56°, feet down 4 cm, in place 0.10, stance 0.24, hips alike 42°. **The body check:**
the crunch's legs thrown onto each other at 0.57 s (the left onto the right's place, the right only part way) were used at his
own size and drawn 1.3 times bigger; a swap is now each side nearer the other's last place and the two together twice as
well explained, and a point back near its last used place is used again at once: refused at 0.57 s at both sizes, used at
0.60 s, and every verdict the same at 1.3 times. On the laptop the replay and jump test files take 30 to 75 s each.

**As built, the phone's own runs judged (52a-iii, 2026-11-20; `rulings/2026-11-20-52a-iii.md`).** The chosen set-up (full model,
main chip, 4 cores, asked for one person) read the laptop's own pictures of all 78 proof videos on Kd's phone (`phone-test
--pictures laptop --people 1 --models full --chips cpu --threads 4`, nine batches named by `--kind`, 19,793 pictures for the 74
not run before; 55 minutes of the phone, about 9 pictures a second with the pictures' decoding). `keep-phone-points` keeps each
run as body points in `test/phone-points` (76 new files, 8.0 MB), so GitHub judges them again whenever the engine changes, with
no phone. `phoneCounts.ts` plays each video through the movement twice, from the laptop's kept file and from the phone's, and
calls the phone **the same** only when a person would be told the same: the count, and every rep that says something (counted;
short, with its rule; unseen) in the same order, verdict, rule and place; a dip read as another movement says nothing and is not
compared. A phone file is judged only when it is the phone's reading, from the chosen set-up, under the kept file's phone label,
of the kept file's very frames; anything else is refused, and a video with no phone run never passes (`phone-counts` prints the
table). The coach's lines are compared once 52b and 53 make them. **Measured:** 74 of 78 the same: the 13 squat videos with a
count by eye count 35 of 35 on the phone as on the laptop, every other movement counts 0 on both, the push press's open case
counts 3 on both. **Open, in plain sight** (`phoneOpen`, each with the judge's exact words for it: any other difference fails
the table). On three other movements both count 0 and call nothing short, but one side marks one dip "the camera could not see
the feet" (its feet's rule reads nothing) where the other says nothing: on a barbell Romanian deadlift and a dumbbell step-up
the laptop finds no dip at all and the phone finds one (the deadlift's in its last five frames as he leaves the picture, its hips
and knees 54° apart where the rule is 34°; the step-up's as he steps onto the box, the knees straight at 174°, a dip that never
tried, the foot points seen as well as the laptop's); on a kettlebell deadlift the laptop marks its dip so (hips and knees 79°
apart) and the phone reads a shorter dip there as another movement, silent. Each dip's seen readings already make it another
movement or a dip that never tried: whether such a dip is called unseen at all, and whether an unseen dip says anything on the
screen, is the reason for a rep not counted (52b). On `sumo_squat_1`, reported and never judged (a card hides him at 0.33 s), he
goes from rep to rep with almost no pause at the top: the hips' height above the floor lies within 0.01 of a leg on both
readings in 144 of 148 frames of his first 5 s (0.017 at most); the phone's reads him standing still at 1.97 s and counts one
sumo squat (2.1 to 3.0 s), the laptop's not until 5.8 s and counts none: a squat twin's rep at the edge of standing still, for
54, never another movement counted. Every time here is the video's own. **Kept only as the phone's reading of those very
pictures** (`phoneKeep.ts`, after round one): the pinned model asked for one person with the laptop's settings, the set-up its
name says, the laptop's pictures at the kept file's size, the plan its folder kept and the pictures that plan gave; and
`test/phone-points/manifest.json` names, for each file, the kept file it was read against, so a proof video measured again is
refused, never judged against a phone run of its old pictures.

**As measured and planned, a phone on the floor (2026-11-20; `rulings/2026-11-20-floor-phone-plan.md`; a planning terminal,
no code).** Every squat video until that day was a web clip filmed from about hip height. Kd then filmed 14 of his own, never
asked for (they stay on his laptop; measured with the laptop's line from even copies at 30 pictures a second; the body points
in `measured/`, the tables, scripts and pictures in exercise folder 1's `reviews/floor-phone`, none of it in git): squats from
a phone standing on the floor, on a shiny floor (side on, half turned and from the front, 3 each) and on a dull one (3 side on,
after one deep squat held 5 s); 10 squats from a raised phone (its height not measured); and the usual positions of other
exercises, from the floor and from the raised phone, upright and on its long side: standing and turning round, sitting cross-legged, on all fours,
lying with a leg raised, sitting down on a chair and getting up, one leg lifted beside a chair. **Measured, with the engine as
merged that day:** the body is found in 85 to 100 pictures of 100 in every video. The squat counts 0 of 9 on the shiny floor
as filmed (each way of facing played as a set of its own: side on 0 of 3, half turned 0 of 3, from the front 3 of 3), 1 of 3 on
the dull floor, and from the raised phone 6 of 10 as filmed and 9 of 10 by sets; on the eleven videos with no squat it counts
0. With "feet stay down" and "feet stay in place" taken out, the shiny floor counts 9 of 9 by sets and the raised phone 10 of
10, with the numbers set from the eight hip-height people: from the floor the knees, hips, chest and depth read right. Three
readings are wrong, all near the floor:
- **The foot points wander.** Side on, the near foot's heel and toes move together 4 to 5 cm down the picture on the way down
  and on the way up; half turned on the shiny floor a toes' point lies up to 8.7 cm under the foot, on the floor's reflection
  by the pictures. A foot's resting place is the lowest it was in the rep (`liftOf`), so "feet stay down" reads 6 to 8 cm on
  properly done reps where its number is 4; "feet stay in place" reads 0.12 to 0.13 where its number is 0.10.
- **The floor line follows them.** The remembered floor (`Floor`: the lowest heel or toes, taken at once, rising only after a
  second) lies up to 7.6 cm under the lowest foot point seen in the same frame, so every height moves while the person stands.
- **The body's own leg is not steady.** It is the middle of the last 3 s of the 3D points, and between its 2nd and 98th
  hundredth it spreads 22 and 76 in 100 over the two floor videos (11 from the raised phone; 1 to 13 on the 21 hip-height
  squat-family files). On the dull floor the hips' height while he stands reads 1.08 to 1.13 before a squat and 1.30 to 1.32
  after it, where a rep begins at a drop of 0.08 and is back within 0.08: a rep opens while he stands, and two real squats are
  one dip (15.7 to 23.5 s).

Also seen, and not 52a-ii-b's: in one take he turns between the ways of facing, and the first rep after a turn is lost or
merged (nobody turns in the middle of a set: 52d); sitting down on a chair and getting up, a chair squat's movement, is found
as no dip at all, the phone upright or on its side (54); `measure-points` stops at its drawing step on a phone's own recording,
whose frame times are uneven (52a-ii-b-i mends it).

**Planned (ROADMAP 52a-ii-b, in two jobs).** *52a-ii-b-i, the feet, the floor line and standing read steadily from a low
phone.* The cause is found first, each of the three readings measured again in the building terminal, and mended where it
lies, in the body measures and the matcher that every exercise shares, never by loosening the squat's numbers until his videos
pass. The rules of the mend: a resting place, a floor and a body's own length are the middle of what was seen over a time,
never the one lowest or newest reading; a foot point under the floor is refused, never made the new floor (garbage decides
nothing); a body's leg does not change within a set. The squat's numbers are then set again by `movement-check` from the
readings as mended, his videos among the people (one person, both rooms left out together, unless Kd says they are two), and
every number 50c fitted that the mend touches by its own tool. First tests, written first: his three squat videos count their
squats, each way of facing as a set of its own (9, 3 and 10), the first set from the video's first picture, as he walks back
from the phone; then every jump test of 52a-ii-a holds as it stands, and the same true-to-gravity jumps drawn on his floor
videos are never counted from 8 cm; the 35 reps of the 13 squat videos, every other movement under the 11 replays and the
phone's kept runs as before; his eleven other videos count 0. His squat videos are good-form videos: no advice is ever spoken
on them (52b). His videos are kept as body points only, under labels that name nobody. *52a-ii-b-ii, the floor view for every
other exercise.* Each proof video is replayed as a low phone would see it: the 3D points drawn from a lower place as a change
added to the picture's own points, so that from the phone's own place the picture comes back exactly, and the foot wander
measured on his floor videos, as the chip's gap was measured, never drawn by hand. It is kept only if a hip-height squat
replayed so reads as his real floor squats do (he squats from the floor and from the raised phone); otherwise it is not used,
and the table says so. With it, one table of what a floor phone sees of each kind of position (his eleven videos: the ankles
are used in 29 of 100 found pictures sitting cross-legged, 61 on all fours, 91 lying), for 52c and for 54's "can a phone on the
floor count it". **Limits, in plain sight:** the floor is proven on one man in two rooms; the replay is an estimate; a floor
phone in front of a live person is tried at job 53.

**As built, the feet, the floor line and standing from a low phone (52a-ii-b-i, 2026-11-20; `rulings/2026-11-20-52a-ii-b-i.md`).**
His 14 videos are kept as body points in `test/movement-points` (`floor_phone_test`, `usual_v02` to `usual_v14`; 5.3 MB) and
each way he faced is a set of its own (`cut` in `scripts/movementVideos.ts`), the engine started afresh for it. Eight of his
sets were drawn (16 pictures each, the one man followed in each) and set the squat's numbers with the eight people of 52a;
the first set, from his first picture at the phone, finds nobody in some frames and is judged only. **The three readings,
measured again and mended where they lie:** the body's own leg and trunk are the middle of every reading of them in the last
minute, each side's reading in each frame one reading, the leg only while its knee is within 30° of straight (held over 3 s
from both sides' middles his leg spread 37 in 100 on one video, as the far leg came and went, read short at the bottom; held
so, 1 to 3 in 100 on his squat videos, 0 to 2 on the squat videos of 52a, the trunk at most 6); the floor is the middle of
where the lowest foot stood over the last 2 s, a foot point under it moving it only once it has stood there for most of that,
or at once after a step down, when the foot is as far below the hips as when it stood both in 3D and on the picture (the
floor lay at most 5.0 cm under the lowest foot point seen on his shiny floor, 3.0 cm on the dull one, from 8.0 and 4.9,
before round one), or at once to where the lowest foot has stood still for 0.3 s, above or below it, with every knee seen
within 30° of straight (round one: walking back from the phone, the floor had followed his feet up the picture over a second);
a foot point rests where it was lowest in the rep, but never more than 1 cm (`FOOT_ROOM`) under where the foot stands, the
lower of the moment before the rep and the middle of where it stood once back up. **And the feet's travel:** a foot moved as
far as its heel and toes moved the same way (his shiny floor's toe point lay 9 cm down on the reflection while the heel point
rose 5 cm); where the feet stand is the middle of the last moment before the rep, never the instant the rep before came back
up (a squat jack's feet are still out then); a foot point that comes into view during a rep decides nothing (the far foot
showed for a frame 29 cm from where it stood); in the moment after a rep only both feet moving together is a jump (he turned
to the phone 0.4 s after his last squat); a next rep begun before a rep's moment after is over starts only once the hips are
past the line a rep starts at by the shake of standing (a person back up to just that line began a "next rep" one picture
later, and a 20 cm jump in the moment after was never judged); standing ready is taken only while the lowest foot stands on
the floor line (walking back, a standing taken while the floor caught up read his hips 0.12 to 0.19 of a leg too high, and
two squats were one). **Two rules made right in passing:** "knees and hips together" refuses the knees
bending far more than the hips, as "hips and knees together" refuses the other way (a Smith machine split squat, its knees
62° more bent than its hips, had been refused only by its foot points' noise); a match rule's room is half the furthest
rep's distance from the middle of each person's own middle rep, each person counted once, and its number is rounded towards
the reps (counted rep by rep, his sets, 42 in 100 of the reps, opened the room on the other side, and a kettlebell swing
was counted with pictures skipped). "Feet stay down" is never above `LIFT_CEILING`, an 8 cm jump seen at 8 pictures a second
less 2 cm (0.04): with his floor squats among the people the usual room put it at 6 cm, where 22 of 270 jumps drawn on the
three squat videos of 52a-ii-a were counted. The numbers: depth 0.16, knees 125°, hips and knees together 34°, knees and hips
together −57°, chest 52°, feet down 0.04, in place 0.07, stance 0.21, hips alike 41°. **Measured:** his squats count 9 of 9,
3 of 3 and 10 of 10 by sets (3, 1 and 9 before), none called short; his eleven other videos count 0; the 13 squat videos of 52a
count 35 of 35; every other movement counts 0 with every set of numbers and under every replay that must hold; jumps true to
gravity of 8, 10 and 12 cm at five take-off times, seen six ways, on three squat videos of 52a (270): none counted, as before;
on all nine of his sets, floor and raised (810): 55 counted, 37 of 8 cm, 14 of 10 and 4 of 12, most taking off 0.1 to 0.2 s
before the rep is back up, six of them as filmed, each written in `movementHops.test.ts`; of 15 and 20 cm on his nine sets
(540), none. Side on with one foot seen, a jump from the bottom is refused from 10 cm (12 before). His two sets that begin at
the phone, begun at every picture of his walk back (40 starts to 1.3 s, 106 to 3.5 s), count every squat
(`movementWalkBack.test.ts`). Three replays change the pace (the reps in three quarters of the time, 1.5 and twice as
slowly): every squat set holds but five rows, and every other movement counts 0 but a squat jack slowed, written below. **The phone's own reading** (his 14 videos read on Kd's phone
in three batches, 29 minutes of the phone, kept in `test/phone-points`, 5.1 MB): 91 of the 99 proof sets the same as the
laptop (the 78 older videos 76, 74 before the job). His squats on the phone: 19 of 22, one fewer in three sets, each written
(`phoneOpen`): side on, the body check relearns his near knee's length after he walks back from the lens until 4.9 s (the
laptop's 4.1 s), and his first squat at 5.0 s is never begun (53); half turned, a squat's feet read 4 cm up where the
laptop's read 3 (52a-ii-b-ii); on the dull floor the phone's model puts his near foot 10 cm up for one picture as a squat
begins (52a-ii-b-ii; letting a foot reading count only where a picture beside it agrees let 14 of 540 drawn jumps count, and
was not kept). Five others are a dip of another movement marked unseen on one side or for another reason, no count on either
(52b). On the laptop, before round one, the measures
take 148 to 203 microseconds a frame in the middle, the matcher 17 to 23. **Open, in plain sight, each with its job:** the 55
jumps above (52a-ii-b-ii); his first set, side on on the shiny floor, under 8 a second, uneven pictures, shake, the chip's gap
and the reps done faster, and with his own videos left out (52a-ii-b-ii), its foot points reading 3 to 4 cm up as filmed
against a rule held at 4 by the jumps; his half-turned floor set done 1.5, 2 or 3 times as slowly, its third squat's feet
over the 4 cm, and his first raised pair done 3 times as slowly (not a replay: about nine seconds a squat), 1 of 2
(52a-ii-b-ii); a squat jack done 1.5 or 2 times as slowly, counted twice: still long enough between jacks to be read
standing, its feet under the rules and its stance read nowhere (52b-i); his last raised pair under shake, the chip's gap and 1.5 times as slowly with his videos left out
(52a-ii-b-ii); `prisoner_squat_2` with its person left out, and twice as slowly so, and the plate goblet squat under uneven
pictures, both at the line half the depth sets (52b-i); his sit-and-stand on a chair when a passer-by hides the sitting (54,
the chair squat); with the camera left on across his turns his three videos count 8 of 9, 3 of 3 and 8 of 10, the standing
of one way of facing kept after a turn (52d); a body new within 3 s keeps the one before's leg and trunk for up to a minute
(52d). Tried in round one and not kept, for 52a-ii-b-ii: reading a foot's rise only from the foot points seen since the rep
began, wherever any is, with the floor moved by feet above it only once they stand still, brought the drawn jumps counted on
his nine sets to 24 of 1,080, two as filmed (53 with the floor change alone); but on its own it made the eight
people's readings set "feet stay down" at 3 cm without him, and four of his sets miscounted with him left out under 13
replays.

**As built, the floor view (52a-ii-b-ii-a, 2026-11-21; `rulings/2026-11-21-52a-ii-b-ii-a.md`).** `onTheFloor` in
`scripts/replays.ts` redraws a video as a phone standing upright on the floor would see it. The replay "on the floor" is
**shown, not held**: it would be held once a man's own squats from a raised phone, redrawn, read as his real floor squats do,
and at none of his six leans do they yet (below). It is not tried on a video filmed from the floor (`floor` in
`movementVideos.ts`) and sets no number (the squat's stay as 52a-ii-b-i set them). **How it draws.** Each frame's 3D points
are laid where the picture has the body, as far from the phone as the body's size on the picture says through a phone's usual
main lens (26 mm in 35 mm terms: fitted to each video from its own points, the best lens lay anywhere from 1 to 8 picture
heights with almost the same fit, and on his floor video it put the phone 6 to 12 m from him where the 26 mm lens puts it
1.8 m). The phone is moved straight down to 15 cm above the floor (a phone 16 to 17 cm tall on its short end; not measured),
leaned back 14°, and stepped back by quarter metres where the whole body would not be in the picture; each point is moved on
the picture by how far its 3D place moves between the two phones, and how far the picture's point lies from its 3D place (the
pose model's own wobble) grows or shrinks as the body does, one number for the video from the hips. Drawn from the phone's
own place the picture, the 3D points and "down" come back exactly (tested point for point), and a body the phone saw exactly
lands within 1 cm of where the floor phone sees it (tested). The 3D points and "down" turn with the phone, as the model and the
sensor would give them. Four things, each found on a video and mended: the 3D points are centred between the hips, so the feet
keep one distance from the phone and the hips move about them (laid on the hips instead, the squat videos' planted feet read 5
to 27 cm lifted); a foot that stays where it stands on the picture keeps its 3D place, the model's own beyond 10 cm and in
proportion between 5 and 10 (on a sumo squat the 3D points put one foot 30 cm forward and the other back on every rep, as if
she twisted: redrawn, her planted foot points slid 7 to 10 cm up and down the picture; held, her feet read 0.6 to 1.1 cm
moved); standing tall the hips are over the feet, and only bending knees move them back (turning between his sets, the 3D
points put his feet 18 cm in front of his hips for half a second, and his standing read 8 cm taller than once he stood still);
the wobble shrinks with the body (kept at its old size, a foot's wobble read 1.3 to 1.5 cm more travel on the body the floor
phone, further away, sees smaller; scaled point by point and picture by picture instead, it added travel of its own wherever a
foot passed between held and moving). **How his phone stood** (`phoneLean`, from where his feet and his size lie on the
picture in the pictures he stands tall in): leaning back 6.4° in his first floor video and 12.6 to 14.5° in his five other
upright ones, 1.6 to 1.9 m from him; 14 is their middle. **Not yet as his floor reads** (`faithful`; `floor-view` prints it,
`movementFloorView.test.ts` pins it). It would be held when his ten raised squats, redrawn, all count, none called short,
and each of four readings is taken at least half way from his raised sets' reading towards the middle of his four real floor
sets, the middle of the five redrawn sets never past the furthest floor set (each set past it is listed, never hidden by the
middle):

| Leaning back | His raised squats counted | Short of his floor on |
|---|---|---|
| 6.4° (his first video) and 6.5° | 9 of 10 | feet stay down; hips, picture against 3D, below standing and standing |
| 12.6° and 13.7° | 10 of 10 | feet stay down |
| 14° (the replay) | 10 of 10 | feet stay down; hips, picture against 3D, standing |
| 14.3°, 14.4° and 14.5° | 9 of 10 | feet stay in place |

At 14°: "feet stay down" 1.7 cm (his raised sets as filmed 1.3; his floor sets 2.0, 2.3 in the middle, 2.9; half way is 1.8);
"feet stay in place" 2.4 cm (1.7; 1.4, 3.1, 3.6); the picture's hips against the 3D hips in 95 of 100 pictures below standing
0.088 of a leg (0.063; 0.061, 0.081, 0.103) and standing 0.088 (0.097; 0.052, 0.077, 0.141; half way 0.087). Every one moves
towards his floor's, and three of his five sets lie past every floor set on one reading or more: feet travel his pairs at 22
and 30 s, the hips below standing his pair at 22 s, standing his front-on pair. At 14.3 to 14.5° one squat of his pair at 22 s
is lost: from the floor it begins at 0.8 s instead of 1.7, while he still settles after turning to face the phone, and takes
the settling feet in. The redraw takes "feet stay down" only 4 tenths of the way from his raised phone to his floor: the rest is
most likely the pose model's own wander near the floor, which the redraw does not draw (the plan's foot wander measured on his
floor videos, left out here as it seemed to count twice); 52a-ii-b-ii-b adds it and checks again. The readings of how he moved
are shown and not checked: a phone changes them (the knees and the trunk are read on the picture first), but part of each gap
is how he moved, his raised and floor squats not being the same squats ("knees bent" 58.5° raised as filmed, 55.7 redrawn, his
floor 50.6; "chest up" 28.8, 27.7, 30.2). **How the check came to be:** first written to judge every reading, it failed both
leans then tried, on "knees bent" (taken 4 of 10 degrees towards the floor) and "chest up" (moved away); it was changed to
judge only the readings above, and as changed it held at 14° alone of the leans tried; round one's review showed it held only
at the middle of his leans and hid sets past the floor's, and found the redraw's wobble kept at its old size; mended (every
lean, every set listed, an even count's middle the mean of its two middle values), it holds at none, as the table says.
**Measured under the floor view, shown:** every other movement counts 0 and says nothing (64 videos tried); jumps true to
gravity of 8, 10 and 12 cm at five take-off times on three squat videos, seen from the floor as filmed and at 8 pictures a
second, are never counted; on his five raised sets, 14 of the same 150 cases count a rep nobody did from the floor, four of
them cases the raised phone refuses (from the raised phone itself 12 of 150, 52a-ii-b-i's open jumps), each pinned; of the 18 squat sets tried, 16 count by eye (pinned too), and two do
not: his pair at 22 s with his own videos left out (its first squat's feet 6.7 cm moved, past his floor's 3.6, as above), and
the barbell front squat 2 of 3 (the squat she rises from in the video's last 0.3 s decides nothing: her picture's hips and 3D
hips 0.18 of a leg apart, past the 0.15 the picture is trusted within; the redraw keeps a hip-height phone's 3D points, where
a real floor phone's model reads its own). **What a floor phone sees** (`positionsTable`,
his eleven other videos as filmed; of every 100 pictures the body is found in, a part used on one side / on both, and the
hips' height and each knee given on the picture):

| His video | Phone | Found | Hips | Knees | Ankles | Heels and toes | Hips height | Knees (left, right) |
|---|---|---|---|---|---|---|---|---|
| stands and turns round | floor, upright | 96 | 99/99 | 99/85 | 99/83 | 99/83 | 95 | 94, 88 |
| stands and turns round | floor, long side | 90 | 98/98 | 93/89 | 92/88 | 91/88 | 90 | 91, 89 |
| sits cross-legged, turns round | floor, upright | 99 | 98/98 | 84/56 | 29/20 | 29/20 | 23 | 16, 16 |
| on all fours, turns round | floor, long side | 100 | 99/99 | 96/60 | 61/13 | 61/13 | 53 | 21, 25 |
| lies, raises a leg, sits up | floor, long side | 100 | 99/99 | 96/32 | 91/25 | 91/24 | 91 | 24, 87 |
| sits on a chair, gets up, sits | floor, upright | 93 | 98/98 | 97/21 | 93/18 | 93/18 | 89 | 38, 69 |
| one leg lifted at a chair | floor, upright | 97 | 96/96 | 90/87 | 89/72 | 89/72 | 78 | 84, 73 |
| sits on a chair, gets up, sits | floor, long side | 85 | 98/98 | 97/33 | 97/23 | 97/23 | 94 | 66, 52 |
| sits on a chair, one knee on it | raised, upright | 98 | 99/99 | 99/81 | 98/50 | 97/49 | 94 | 54, 75 |
| lies on a bed, raises a leg | raised, long side | 94 | 98/98 | 92/41 | 74/26 | 74/25 | 73 | 26, 73 |
| stands and turns round | raised, upright | 96 | 98/98 | 98/86 | 94/81 | 92/79 | 85 | 89, 85 |

From the floor, sitting cross-legged hides the feet in 71 found pictures of 100 and the hips' height in 77; on all fours,
both ankles are seen in 13: what floor work can count from a floor phone is 52c's and 54's question, and this table their
start. **Limits, in plain sight:** one man, one phone, two rooms; the lens and the lens's height are taken, not measured; the
redraw keeps the hip-height phone's 3D points and its model's own errors; a real floor phone in front of a live person is
tried at job 53.

**As built, the floor's own foot wander (52a-ii-b-ii-b-i, 2026-11-21; `rulings/2026-11-21-52a-ii-b-ii-b-i.md`).** The floor
view's gap to his floor was most likely the pose model's own wander near the floor, which the redraw does not draw. It is
measured on his four floor sets (`wanderOf`, `floorWander` in `scripts/replays.ts`): each squat the squat counts on its
own, from half a second before it to half a second after, each foot point's place on the picture against where it lay
while he stood tall in the half second before that squat, in his body's size then. A planted foot does not move in a
properly done squat, so every move is the model's; a person may step or turn between squats (round one found that, on
his dull floor, he turns round between his second and third squats, his heel 35 cm across, which a place taken over
the whole set had read as wander; a set of its own each way since 52a-ii-b-ii-b-ii, below).
While his knees are straight around a squat, no floor set's foot point lies 10 cm from where it stood (pinned). His five
raised sets are measured the same way, since the redraw already carries their wander: over his squats the foot points
spread 3.2 cm across and 3.9 down on his floor, 2.5 and 2.6 from his raised phone (root mean square, `floor-view` prints
it). **Tried first, not kept** (measured once, on code not kept and before round one's mend, so no number is given): carried
on in time, as the chip's gap is, it put the wander of a squat's bottom on his standing feet. **Tried as built:** in step
with each foot's own knee, the middle of each foot point's wander at each 5° of the knee's bend, his floor sets' less his
raised sets' (`faithful(lean, …, wander)`, `floor-view` prints it, `movementFloorView.test.ts` pins it). **It loses squats
his real floor counts** (his four floor sets count 12 of 12) **and still does not read as his floor**, every way:

| Wander taken from | His raised squats counted (of 10) | "Feet stay in place" (his floor 0.014 to 0.036) | Short of his floor on |
|---|---|---|---|
| none (as 52a-ii-b-ii-a left it), 14° | 10 | 0.024 | feet stay down (0.017; his floor 0.020 to 0.029); hips, picture against 3D, standing |
| all four floor sets, 14° | 8 | 0.032 | feet stay down (0.016); hips, picture against 3D, standing |
| all four, at his six leans (6.4° to 14.5°; without it 9 or 10) | 7 to 9 | 0.027 to 0.033 | feet stay down at every lean; the hips readings at all but 12.6° |
| all but one, each in turn, 14° | 7 to 9 | 0.032 to 0.040 | in each fold one to four of the judged readings |
| one floor set alone, 14° | 4, 10, 7 and 7 | 0.029 to 0.082 | in each two or three |

The wander depends on the set: from his side-on set on the shiny floor 4 of his 10 raised squats count and their feet read
8.2 cm moved; from his half-turned set all 10 count, yet both hips readings fall short. With one floor set for each of two
of his three ways of facing, a wander matched to the way a person faces could never be tried on a set it was not measured
from. **So the floor view stays shown, never held, and the replay "on the floor" adds no wander.** Kept so that the trial
can be made again when more floor videos exist (job 53's live tries). **Limits, in plain sight:** one man, four floor sets;
a phone on the floor is proven only on his real floor videos (52a-ii-b-i) and, for the other exercises, waits for job 53's
live tries and 54's own videos.

**As built, the floor mended in the engine (52a-ii-b-ii-b-ii, 2026-11-22; `rulings/2026-11-22-52a-ii-b-ii-b-ii.md`).** Measured
first, on his sets frame by frame, what let the drawn jumps through: the lesser of the two feet, read where both are, was a
foot the model reads poorly. Side on, the far foot, hidden behind the near one while he stands, shows during a squat where the
model guesses it; on his raised phone one foot's toe point slides 8 cm down the picture as he stands up while its heel rises.
Read so, such a far foot rested where it stood once back up, and in a jump from the top the feet are in the air for most
of that moment, so it read the jump at a few centimetres. **Two rules in the matcher, the squat's numbers untouched:** a foot
point not seen in the moment before the rep rests where it was lowest in the rep, never where it stood once back up; and away
from the bottom of a rep, where both feet are read, a foot whose heel and toes rise apart by more than 3 cm (`FOOT_ENDS_AGREE`)
while the other's agree is set aside and the other foot decides. At the bottom both feet are read together as before: set
aside there too, a weight-plate goblet squat shaken 1 cm lost a squat. First built as "such a foot point decides nothing away
from the bottom": round one found it refused a proper squat (his last raised pair, his left foot hidden while he stood and
seen through each squat: his right foot read alone, its toe point sliding as he stood up, 4.7 cm, and his first squat lost),
so the far foot stays in the reading and only its resting place changed; with that foot hidden while he stands, on every
judged squat set and either foot, heel or toes, the counts are the engine's before the job, case for case. **His dull-floor set is two:**
from 16.9 to 19.0 s he turns round, through facing the phone, to side on the other way (his shoulder line in 3D from 73 to
-75°), so his first two squats (9.8 to 17.5 s) and his third (19.2 to 23.2 s) are each a set of their own; his ten sets count
2 and 1 there, as by eye. **Measured:** jumps of 8 to 12 cm drawn on his ten sets, 9 of 900 counted (55 without the two
rules, 39 with either alone; the 3 cm: 9 at 3, 10 at 2.5, 11 at 3.5, 16 at 2, 14 at 4, 25 at 5), all 8 cm, all on his shiny
floor, taking off 0.1 or 0.2 s before the rep is back up, one of them as filmed; of 15 and 20 cm, none of 780 on his ten sets
and the three squat videos of 52a-ii-a; the 270 jumps on those three, and the jumps from the bottom, none, as before. Every
squat set counts as before, as filmed and under every held replay, with every person's numbers and with each left out, and
the squat's numbers are as they were; every other movement counts 0 as before, but a squat jack done twice as slowly now 1
(was 2: open, 52b-i); under the small model's gap, shown only (the app does not use that model), 27 of 57 squats, 29 before:
each sumo squat loses one, one foot's heel and toes set apart by its noise and the other foot alone reading 4.5 and 5.1 cm (the
heel-and-toe rule off, 29); the phone's own runs, 92 of 100 sets the same (his squats 19 of 22, as before). The floor view, judged
against his five floor sets, still does not read as his floor at any lean and stays shown (`movementFloorView.test.ts` pins
each lean and fold again; with his first shiny set left out of the wander, 7 of his 10 raised squats, 8 before round one's
fix); at the replay's lean the hips below standing now go past his floor's (0.088 of a leg redrawn, his
floor 0.073, his raised phone 0.063); jumps drawn on his raised sets seen from the floor, 4 of 150 counted (14 before), none
from the raised phone itself (12 before). **Tried and not kept,
each measured:** a jump read against where the feet were just before and just after it (his squats right but one rep under
three replays, 158 of 810 jumps), or against the higher of where they stood before the rep and where they settled after, with the rep judged
only once the feet are down (114); the knees rising and falling with the feet (119, and a real squat lost); the hips rising
above standing (a proper squat's hips stand up to 0.18 of a leg above the standing first taken); the hips rising and falling
in the moment after (two of his open rows put right, yet a Smith machine split squat's step, a foot up while the hips stay,
counted); a middle of each foot point over 0.1 s (6 more jumps of 810, and the phone's one-picture foot on his dull floor is
read by the feet's travel too). **Open, for job 53's live tries of a floor phone, each written on its video:** side on, on
his shiny floor, the model settles his near foot's points 4 to 5 cm higher on the picture after each squat he stands up from,
so a reading of the foot points that keeps these squats measures an 8 cm jump at 4 cm or under (the 9 jumps above), and his
first set under 8 pictures a second, uneven pictures, shake, the chip's gap and the reps done faster still loses squats;
half turned, his toe point lies on the floor's reflection, up to 8 cm down the picture, and his third squat there done 1.5 or
2 times as slowly, and on the phone as filmed, reads its feet over 4 cm; on the phone his dull floor's second squat, a foot
put 10 cm up for one picture; and with his videos left out, "feet stay in place" set at 5 cm from the eight people filmed at
hip height, under his first set's and his last raised pair's 5 to 6 cm.

**As built, how deep a squat must go, and why a rep did not count (52b-i, 2026-11-22; `rulings/2026-11-22-52b-i.md`).**
**How deep, from the form standard, never from how shallow anybody went.** A count rule may now be set from its exercise's
form standard (`standard` in the movement's file): the standard's own line, moved the forgiving way by the camera's own room
on that reading where it has one, and `movement-check` writes where each came from. *The knees:* a quarter squat bends them
to an inner angle of 110° to 140°, a half squat to 80° to 100°, a parallel squat to 60° to 70° (Front. Sports Act. Living
2024, a scoping review of the deep squat, PMC11618833; Kd's research file asks for about 90°), so the line is the quarter
squat's deepest end, 110°, plus the camera's own room (the forgiving way): how much the same rep's bottom knee reads differently between a video
as filmed and each replay that sets numbers, each replayed rep paired with the filmed rep it overlaps most in time, 3.88° in
99 reps of 100 (313 reps paired; paired by their order, 2.78° on 303): a rep read at 114° or deeper counts (113° to 116° with
one person left out). *The hips:* a hip stands no higher above its ankle than a leg bent so allows, thigh and shin of equal
length (Drillis and Contini, as Winter gives them: 0.245 and 0.246 of the height), so at the knees' 114° they have sunk at
least 1 − sin 57° = 0.161 of a leg; that is already the least the body allows, so it has no room of
its own: 0.16 in every fold (0.16 to 0.23 with one person left out before, and the lines a rep starts and is back up at
moved with it). *Measured:* every proper squat of the 23 squat sets with a count by eye reads its knees at 107.4° or deeper,
as filmed and under every held replay; all 23 count by eye; none is told to go lower, as filmed, under any held replay or
in the phone's own runs. The kettlebell push press counts 0 (3 of its 4 dips before; its knees 120° to 127°); its dips that
went three quarters of the way are told "Go lower to count.": the squat's movement does not read the arms, so to the camera
they are a quarter squat, told as a quarter squat is (written on its video, `told`; no other movement is told to go lower,
and as filmed none says anything).
Kd's ruling after five ways of telling it apart were measured and none kept every proper squat (its knees, its speed, the
hands' rise, the arm pointing up, the last two together; the rulings file has each number): keep it. The
shallowest man of the nine counts his 3 with his own videos left out, and so done twice as slowly (2 before). **Back up once
standing tall.** A rep is also back up once the person stands tall again: for the whole of the last 0.2 s every condition of
the movement's standing ready held (both knees within 20° of straight, the trunk within 20° of upright), each read on both
sides, and the hips still, however low they read against the standing first taken; and a rep never begins while the person
stands tall. The weight-plate goblet squat, her hips 0.09 of a leg under her first standing while she stood between her
third and fourth reps with her knees straight, counts 4 with pictures skipped (3 before). Found while building: read on the
knee seen alone, a passer-by hiding a barbell lunge's front leg left its straight back knee in view, the lunge read as
standing between two halves of one dip, and the second half passed every rule but the knees, by under a degree; so both
sides must be read. Three of the 23 squat sets begin a rep later than before, each one that had begun while the person
still stood (prisoner squat 1's third, 0.47 s before he moved; the plate goblet squat's fourth; his last raised pair's
second, 0.9 s). Through the floor view, shown only and still read as his floor at no lean, his raised squats count 10 of
10 at 14.3° to 14.5° (9 before), his pair at 22 s with his videos left out 2 (1 before), 3 of 150 drawn jumps on his
raised sets (4 before), and his raised sets' foot wander reads 1.7 cm across (2.5 before: the half second before that
squat, its foot's reference, had not been his standing). **What the camera saw decides first.** A rep's verdict, in order: a
dip whose seen readings make it another movement (a rule seen and broken that says what kind of movement it was), or that
never tried, says nothing, whatever else the camera could not see; only then does a rule the camera must see and could not
leave it undecided, saying what it could not see; then a count rule not reached makes it short, with its words. So a dip of
another movement the camera could not judge says what it could not see: under the held replays 13 dips of 6 such videos say
"Keep your whole body in view." (none as filmed), since the rule that would show them another movement is the one unseen. A rep whose hips were lost from view on its way
is judged on what was seen of it the same way, otherwise undecided by the depth's own rule; a rep longer than 15 s is
another movement. Counting is the same in every order. The five other movements whose dips one side called "the camera
could not see" (52a-iii, 52a-ii-b-i: a barbell Romanian deadlift, a barbell lunge, a man turning round three times) are
silent on both, and the phone's own runs are the same as the laptop's on 97 of 100 sets (92 before), the three left his
floor squats, each written for job 53. **The words for the screen**, in the movement's file, one short whole sentence
each, the file refused without them: a count rule says "Go lower to count." when a rep that tried falls short of it; a rule
the camera must see says "Keep your whole body in view.", the feet's two rules too (a passer-by hides the whole body, and
"Keep your feet in view." would have told him so at the bottom of every one of the 23 squat sets).
`RepResult.reason` carries them; another movement and a dip that never tried carry none. **Open, each written on its
video:** a squat jack done 1.5 or 2 times as slowly counts 2 and 1 (52c): the standing before each is taken as his feet
jump out, both feet moving 3.9 to 4.1 cm in that 0.2 s, where a real squat's feet move up to 3.8 cm in the standing taken
before it, so the feet's stillness cannot tell them apart; his first shiny-floor set under five replays, his slowed
half-turned set, his last raised pair under shake and the chip's gap with his videos left out (53); his sit-and-stand with a
passer-by (54). The fresh kettlebell front squat, reported and never judged since its camera moves, counts 1 of its 3 by
eye (0 before). Under the small model's gap, shown only, 30 of 57 squats (27 before). On the laptop the matcher takes 19 to
40 microseconds a frame in the middle, master's 17 to 43, measured the same hour. **Found, not changed:** the measuring run
that sets the numbers (`measuringMovement`) keeps every rule with no number, so its break for the feet is 0.1 s, not the
squat's 0.2 s; on master's engine it gave no rep at all to set numbers from on 20 of the 22 squat sets with reps under
uneven pictures and on 11 at 8 a second, most likely for that break (52b-ii, which sets numbers next).

**As built, the squat's form check (52b-ii-a, 2026-11-22; `rulings/2026-11-22-52b-ii-a.md`).** **An exercise's camera
file** (`packages/movement/exercises/squat.json`, checked by `exerciseCameraSchema` in `@app/shared` and by `checkExercise`
against its movement) lists every common mistake of its research file (Kd's "Normal Squat (Bodyweight Squat) Guide", its
eleven) and the Library's (ACE's feet that shift), under the Library's own ids where it has them (§13.3), each marked one of
four: **checked** by the camera; left to the **counting** (quarter reps: "knees bent", told "Go lower to count."; feet that
shift: "feet stay in place", another movement); **cannot see**, with why, measured where it can be; **not checked** yet, with
why and the job that will. **The form judge** (`packages/movement/src/movement/form.ts`) runs inside a counted rep only, on
the rep's own frames from its start to back up, and reads the picture only: a 3D reading alone never gives advice. A mistake
is read at the bottom (the middle of the matcher's own bottom frames, seen in at least half of them), on the way up against
the bottom (from the deepest frame until half way back up), or over the rep (its furthest, seen for at least 0.3 s), as it is
or against the person's own standing before the rep; a lean ("side") only where the body stands side on, its hips' line
showing at most 0.57 of itself on the picture (a new measure, "hips apart"; at the bottom of the 23 squat sets, side on 0.14
to 0.53, from the front 0.61 to 1.00), and a width ("front") wherever the picture shows the body's line across. A body turned
from the phone shows a lean or a width shorter than it is (a lean's forward line √(1 − share²) of itself, a width the hips'
share), so a rep is fine only when the largest the mistake could truly be at that turn stays inside its line, and otherwise
unseen (round one: a half-turned body had been read fine; on the 57 counted reps of the 23 sets, the lean is fine on 26 and
unseen on 31, the knees fine on 16 and unseen on 41). `RepResult.form` carries, for each checked mistake of a counted rep,
made, fine or unseen ("the camera cannot see this from here", for that rep). **A line** is set by `form-check` from the same reps the
movement's numbers are set from (the nine people, as filmed and as each replay that sets numbers), never nearer the reps than
the further out of the form standard's line and the furthest proper rep, each moved out by the camera's own room on that
reading (in 99 reps of 100), rounded outward; each person left out in turn; `form-check` prints, and the file says, how many
reps as filmed and how many people read each mistake, the line resting on them alone. **Checked:** *leaning too far forward*, the trunk
at the bottom side on, at most 46 degrees (the research file's 30 to 45 moderate, plus 0.41 of room; the furthest proper rep
40.06, of 118; 46 in every fold; read on 14 reps as filmed of three people, the light-gym woman, the green-mat man and the
man filmed from the floor); *knees caving inward*, the knees' width less the feet's against standing, over the rep, at
least -0.06 of a trunk (never closer together than they stood, ACE's knees over the second toes, less 0.05 of room; the
furthest proper rep 0, of 144; -0.11 to -0.03 in the folds; read on 17 reps as filmed of six people, three prisoner
squatters, the two sumo squatters, whose wide stance is "not checked", and the floor man). From the front the bottom of a squat points the thighs at the
phone and its knees' width is never read there, so it is read on the way down and up (on 16 counted reps of the 23 good-form sets; the 17 above are the measuring run's reps of
the sets that set numbers). **Measured:** on the 23 good-form squat sets (the eight people, the twins, his floor and raised
sets) no mistake is marked, as filmed and under each of the 14 held replays, with every person's numbers and with their own
left out (600 runs), nor in the phone's own runs of the same pictures, which mark what the laptop marks on every rep both
count, paired by when it was (the three sets the phone counts one fewer on included, round one); every other
movement's dips carry no form check. Drawn onto every rep of those sets that reads it (`scripts/mistakes.ts`: the trunk turned
forward about the hips, or the knees carried towards each other, in 3D and on the picture through a 26 mm lens, growing with
the knees' bend), each mistake searched to just past its line (2 degrees, 0.03 of a trunk) is marked on all its reps (26 for
the lean, 16 for the knees), each still counted, with no other mistake; just short of its line none is; and the reading
follows the drawing (each rep's lean moves within a quarter of the degrees drawn; frame by frame in each set, the knees'
width moves by 0.95 to 1.26 of what the drawing carried there in the middle, and never the other way). The counter takes 35
to 98 microseconds a frame with the form check, 21 to 95 without, in two runs (66 and 55 in the middle, the 23 sets, measured
the same hour). **Not checked, each measured:** *hips rising before the chest* (the chest's lean half way out of the bottom against
the bottom: his proper floor squats read 3.1 to 4.2 degrees, once 12.6, and a line set from the eight others alone, all
filmed from hip height, lies at 3) and *knees shooting far forward with the hips high* (side on, the shins' lean less the
thighs' at the bottom: his proper squats -17 to -29, the eight others -32 at most, their line -30): each line set without him
marks his proper squats, and he is the only person filmed from the floor (53's live tries, 54); the stance's width is the sumo
squat's own (54, with the twins). **Cannot see:** heels lifting (the heel point alone wanders up to 11.5 cm on proper squats
from the floor, 5.1 from hip height), bouncing (proper squats stay at the bottom for as little as 0.10 s), the lower back
rounding (no point on the spine), the knees locked hard, the breath held. **Found while building, mended:** from the front,
knees drawn caving in read as knees far forward (a knee moving sideways turns the thigh and shin on the picture as a forward
lean does), hence "side"; the knees' width needed half a rep's frames, which a front-on rep only just gave, so the knees drawn
in a little were no longer seen, hence 0.3 s. **Limits, in plain sight:** a counted squat is told it leans too far from 46 to
52 degrees; past 52 the movement's own "chest up" reads it as another movement, neither counted nor told (Kd's ruling of
2026-11-16), until 52b-ii-b, which tells it "Keep your chest up." when it is a squat in every other way (Kd, 2026-11-23); the
knees caving in is read only facing the phone or half turned; the lean's line rests on three people and the research file's
"moderate, about 30 to 45 degrees", a usual range rather than a source that names a mistake, so before the coach says it (53)
it is backed by a primary source or Kd's ruling, or set from more side-on bodies.

**As built, "Keep your chest up.", each rep's score and the set's summary (52b-ii-b with 52b-iii, 2026-11-23;
`rulings/2026-11-23-52b-ii-b.md`).** **Past "chest up".** A checked mistake may name the movement's match rule that refuses a rep it
has gone that far past (`refused` in the camera file: leaning too far forward, "chest up", "Keep your chest up."); `checkExercise`
refuses a rule that is not a match rule read where the mistake is read, as the same value of the same measures, its line further out
the same way, and two mistakes on one rule. A rep that breaks that rule alone, every other rule seen and held and every count rule
reached, in a set that has already counted a rep of the movement, is **refused**: not counted, told the words, its form check that
mistake made; but only when the form judge, reading the picture as the mistake is read (a lean side on), finds it past the rule's
own line too. Before the set has counted a rep, facing the phone, half turned, with any other rule broken or anything unseen, it
says nothing, as another movement does (round one: under the floor view, shown and not held, a kettlebell swing's first dip, half
turned at 0.56, broke "chest up" alone and was told it; every other movement counts 0, so it can never be told now). *Measured:* as
filmed, no rep of the 100 videos is told it; nor under any of the 18 replays, held or shown, any other movement's dip (73 videos),
nor under the 14 held replays any good-form squat set, with every person's numbers and with their own left out. The lean drawn onto
the side-on squat reps that read it (`scripts/mistakes.ts`), 2 degrees past chest up on every rep but each set's first (15 reps of
11 sets): 13 are told it; the other 2 (`squat_normal_2` at 3.0 s, the chair squat at 4.5 s) are silent, since a trunk turned that far
forward about the hips folds their hips far past their knees and "hips and knees together" reads a hinge (each drawn 12 degrees
further: another movement by that rule); each set's first rep drawn 8 degrees past it is not counted and says nothing. 2 degrees
short of it, on all 26 reps, 25 count with the lean marked, and the plate goblet squat's first is already a hinge, silent. Facing
the phone, the chest drawn 40 degrees forward on every rep but the first, nobody is told (the picture cannot see a lean from the
front). **Each rep's score** (`repScore`): of the checked mistakes the camera could see in a
counted rep, the share that were fine, out of 100; one it could not see counts neither way, and a rep in which it saw none has no
score (side on the squat is scored on the lean, facing the phone on the knees). **The set's summary** (`SetRecord`, given every frame
the matcher returns): §2.4's fields in the server's own shape (`engineSetSummarySchema`): the reps counted; each scored rep's score
and their mean, null with none; each mistake made in a counted rep or in a rep refused for it; the time from the first picture to
the last, and the time watched (each gap between pictures counted up to 0.5 s, the matcher's `lost`, after a picture that read the
person); a counted rep's own time, from half way down to back up, the mean; the count rules' readings, the mean; "side" when side on
by the middle of the reps' turns at the bottom, else "front", half turned included (§2.4 has no third way); the movement engine's
version, 2.0.0, and the camera file's own `version`, raised whenever it or its movement's file changes (a test pins both files' hash
beside it). A
clock that went back is a new set, as it is to the matcher. **The two marks** a member reads beside a mistake (Kd, 2026-11-23;
`mistakeMark`): "Checked by the camera" (checked, or left to the counting) and "Not checked by the camera" (cannot see, or not checked
yet). **The measuring run now reads with the movement's own break** (`breakOf`: the squat's 202 ms, which hides no 10 cm jump, where
the measuring movement alone took the plain 0.1 s), so uneven pictures and 8 a second give their reps (430 reps set the numbers, 356
before; every squat set that sets numbers gives reps under both). The numbers it set, kept by Kd: the knees' line 116 (the camera's
room 5.13 degrees on 387 pairs, 3.88 on 313 before: 114); the stance 0.22 (0.21); knees caving inward at least -0.12 of a trunk
(room 0.10 on 148 reps, the furthest proper rep -0.02; -0.06 before), so a small cave is no longer called; the lean stays 46. **The
hips' line stays 0.16**, the least a leg bent to 114 degrees allows (1 − sin 57), no longer the knees' own line: at 116 it would be
0.152, so 0.15, and a rep starts and is back at lines set from it (half of it, and a quarter of a rep's own depth); so low, on GitHub's
run, his first shiny-floor set at 15 a second and his walk back begun at 3.23 s each lost a squat, two running together, and 14 of
the floor view's pinned readings moved; at 0.16 every one is as before (`movementDepth.test.ts` pins the lost squat at 0.15). With
these numbers every squat set counts as by eye as filmed and under every held replay, every other movement 0, the kettlebell push
press 0, jumps and the floor view as before, and the phone's own runs are the same as the laptop's on 97 of 100 sets, as before. On a
half-turned sumo rep (`sumo_squat_2b` at 7.7 s) knees drawn in just under what passes -0.15 leave the knees' width in sight too
briefly, so the camera says nothing there, and at 0.12 m it marks them. **Open:** the coach's line for each mistake, and how often a
correction is spoken (53).

**As built, a jump in a fast rhythm, and one side at a time (52c-i, 2026-11-23; `rulings/2026-11-23-52c-i.md`).** **The kinds
of counting** (`counting` in a movement's file, `MOVEMENT_COUNTINGS`): "rep" (the squat), "fast rhythm", "jump" and "one side at a
time"; holds, timed only and floor work are 52c-ii's. Two movements are built on them, each from Kd's own videos and research
files, with no engine code naming either: the squat jump (`movements/squat-jump.json`, four people, `squat/Squat Jump`) and the
lunge (`movements/lunge.json`, forward and reverse lunges of six people, `Kettlebell Forward Lunge`, `Barbell Forward Lunge`,
`Weight-Plate Forward Lunge`, `Dumbbell Reverse Lunge`). **A standing read on the move** (fast rhythm, jump): squat jumpers never
stand still (in all four videos the engine as it was never took a standing), so where a person stands is also read from the
pictures of the last 2 s in which they stood upright on the floor (every condition of standing ready held, read on both sides, the
feet on the floor line), the middle of them, with no stillness asked; the last one read is kept while none comes (at 8 pictures a
second the one to five pictures a jumper is upright on the floor between two jumps are often never taken). **A jump** is a match
rule, "feet leave the floor", at least 8 cm, the smallest jump the squat never counts (`NEVER_JUMP`), so no rep is both a squat and a
squat jump (between the squat's 4 cm and 8 cm, neither); it is read only in pictures where both feet are read, heel and toes, and
the whole body was carried up, the hips above where the person stands by more than the shake of standing (on the picture, or in
3D where the picture gives none: in the air it often gives none for the first 0.1 s), each foot resting where it stood while the
hips were down in the dip (the moments before and after a rep, which the squat uses, are in the air in a run of jumps: her jumps,
the ankles 0.26 of a leg up, read 3 to 6 cm so); and its height is its highest picture held up by a picture beside it with both feet
at least 4 cm up (`JUMP_SUPPORT`, half the 8 cm): a jump is in the air 2·√(2h/g), so at 8 pictures a second the pictures beside the top
of a 12 cm jump, Kd's lowest, are at least 4.3 cm up, while both feet thrown up the picture for one frame as a squat filmed from the
front stands up had each squat counted as a squat jump (`movementKinds.test.ts`; taken as the least of two pictures in a row instead,
a woman's 15 cm jump read 7 cm at 8 a second). Nor is a man stepping out of a split squat with one foot read a jump. **One side at a time**: a rep's side
(`RepResult.side`) is the leg whose shin stands the more upright over the rep's lower half (`side` in the file: "shins, left
against right", the working side the "less"), in the frames whose picture and 3D readings agree on which side is larger, the side
most of them say, never guessed on a tie; it is the pose model's own left and right, so the selfie camera's mirror swaps it, and
the camera screen turns it back (53; tested on a mirrored video, every leg the other). **Two new ways a rule reads:** "lower half"
(the frames at least half as deep as the deepest: a lunge's legs are split all through it, and at the very bottom its back knee is
often hidden, so at 15 pictures a second "legs split" went unread on a reverse lunge); and `seen` "or another movement", a match
rule the camera must see, unseen making the rep another movement with no word: side on, a lunge's far leg hides behind the near one
only when the legs are together, and until then a squat filmed side on, done where a lunge was chosen, was told "Keep your whole
body in view." on 12 dips of 6 videos as filmed, and a split squat done where a squat jump was chosen, "Jump higher to count.".
**What kind of movement a dip is** (the chest, the stance, the hips alike) is set from the squat's nine people as well as the
movement's own (`alsoFrom`): four squat-jump people alone set "chest up" from 45 to 62 degrees with one left out. **Found and
mended in passing:** the plain break 0.1 s became 0.2 s (`MatchLimits.gap`; the phone's live mode leaves up to 133 ms between two
pictures, and every movement without "feet stay down", the squat's 202 ms, lost its feet at such a gap); a rep's first picture
step comes from the pictures just before it (at 8 a second a squat jump's feet were lost at its second picture); the measuring run
never takes a dip short of three quarters of its measuring depth as a rep (a replay that lost a lunge took its 0.09 step in its
place); and the plain sign of a changed body allows a trunk moving straight up or down (under 1 m/s across) up to 8 m/s, a jump's
take-off or landing (5.1 to 7.1 m/s on the four squat-jump videos, at most 0.6 across), every real change of body on the files
moving 2.2 m/s or more across, so all twelve swaps of the videos that set numbers and the bench file's six are still told. The
squat's numbers and table are as before. **The numbers** (`movement-check`, each person left out in turn): the squat jump, depth at
least 0.10 of a leg (the knees' own line, 128, by the hips' geometry, 1 − sin 64°), knees at most 128 degrees (the research file's
"about 90 to 120", 120 plus the camera's room), chest up at most 65, the jump at least 0.08 m (its people's smallest, under every replay,
0.12), stance holds 0.23 and hips alike 43 of a trunk and degrees; the lunge, depth at least 0.26, knees at most 120 (from its people's shallowest: no source gives the shallowest lunge that is one), legs split at
least 25 degrees (its people's narrowest 45), chest up at most 57. **Measured:** the squat jump
counts its four people's 16 jumps as filmed and under every held replay (12 of 16 where a passer-by hides one at a time, as it must;
15 of 16 done twice as slowly, written: gravity sets a jump's time in the air); the lunge counts 26 of 26 lunges of eight people as
filmed and under every held replay (the half-turned woman's first lunge, begun 0.2 s into her video at the very edge of standing
tall, lost shaken or slowed: written), every counted lunge given the leg the pictures show in front (13 left, 13 right, by eye,
and the phone's runs give each the same leg);
every other movement Kd's folders hold (97 videos under the squat jump, 88 under the lunge, the squat's own among them) counts 0 and
is told nothing, as filmed and under every held replay, with every person's numbers and with each left out, but Kd's two squat
jacks under the squat jump (3 and 2: each of his wide squats ends with a jump up as his feet come in; written, 54); the phone's own
runs count and speak as the laptop's on 101 of 101 videos under the lunge and 99 of 101 under the squat jump (the two squat jacks).
**Each video, by eye:** a squat jump clip begins low, cut from a set; it is played from the first picture of the person upright on
the floor, held a second as every first picture is, where a live set begins standing; a man's rooftop lunges are two takes joined by
a fade, each a set of its own. **Open, each written on its video:** with her own videos left out, the woman who leans 51 to 54 degrees
counts 1 of 4 squat jumps ("chest up" set at 51 from the others); with his left out, the side-on barbell man's shins read 46 apart
and he counts 1 of 2 (the line set at 49); the Smith machine split squat, a twin of the lunge, stays split between reps and is seldom
standing tall, 4 of 10 by eye (54); the squat jack as Kd's research file describes it stays low and never jumps up, and his two videos
stand up between jacks, so it is not made here (54).

**As built, floor work, holds and timed only (52c-ii, 2026-11-24; `rulings/2026-11-24-52c-ii.md`).** **Floor work** is a rep
counted from a body lying or seated low, with no new kind of counting: a movement's drive (`drive`) may now go `toward` "lower" or
"higher", on an angle as well as a height (never a width or a left-against-right measure), and an angle's stillness is 3 degrees
(`MatchLimits.stillAngle`: the same as 0.03 of a leg at the end of a trunk; a still lying, seated or held body's trunk lean moved at
most 1.2 degrees in any 0.2 s on six still spans); standing ready waits for the feet on the floor line only where the drive is a
height. A set may end at the far end of its last rep (`lastRep`): a rep held still out there when the set ends is judged then (a man
still sat up after his third sit-up as his video ends: 3 of 3; without it, 2). **The sit-up** (`movements/sit-up.json`): the trunk's
lean falls from lying as the trunk comes up; lying back is the trunk 60 degrees or more from upright **and the thighs within 20 of
level or above**, since the trunk's lean alone is the same bent forward: with the trunk alone, deadlifts, Romanian deadlifts, good
mornings and a swing counted up to 3 each as sit-ups (lying for a sit-up the thighs read 83 to 176 degrees from hanging, bent
forward 10 to 44), **and the shins 20 degrees or more from hanging**, since at the top of a hip thrust the trunk and thighs read so too (lying for a sit-up the shins read 28 to 90 degrees, at the top of a hip thrust 0 to 11; without it, the phone's own reading of a man sliding down off his hip-thrust bench counted a sit-up). Its depth is 45 degrees, the end of a crunch's whole range in Kd's "Decline Sit-Up" file (30 to 45), used as it
is, told "Sit up higher to count."; "thighs stay" at most 55 degrees and "hips stay down" at most 0.21 of a leg, each set from the
people (without the hips' rule a dumbbell hip thrust's lowering, its trunk falling 46 degrees, counts). **Measured:** six people (four
weighted sit-ups, a decline sit-up and Kd's own straight-leg sit-ups from a phone on the floor and on a bed, found in two of his
"usual positions" videos: lying flat, sitting up and lying back twice each) count 16 of 16 as filmed and under all 14 held replays and
the four shown; every other video (114) counts 0 and is told nothing, with every set of numbers; written: the man filmed from his feet
counts 0 with his own video left out (his hips read 0.15 moved, the others at most 0.11). A decline sit-up whose trunk comes up 25 to
35 degrees by the camera, a decline crunch by the research file's own measure, is reported. **The hip thrust**
(`movements/hip-thrust.json`): the hips' height rises from low; its start is the knees and hips each bent 130 degrees or less and
the trunk 65 or less from upright, the back on the bench and short of lying (and the shoulders 0.2 of a leg above the hips, the shins within 15 degrees of upright: a man sat up on the floor for a sit-up read as its start under uneven pictures; first built on the knees alone, its start also held at
the top of a thrust, so a thrust split in two, and a sit-up lying down read as a short hip thrust and was told so); depth 0.15 of a leg,
"hips open" 146, "back on the bench" at least 39 (a body that stood up reads under 20), "shoulders stay" at most 0.15. Of Kd's four
videos two are judged, 5 of 5 as filmed and under 12 of the 14 held replays, and two reported (filmed from in front and above, the hips'
height is not read at the top of each thrust; the other, the model loses the man). **Not passing yet:** each of the two women alone
sets a line the other misses (side on the trunk reads level at 92 degrees, facing the phone 57; facing the phone the shoulders barely
move), so both count 0 with themselves left out, and the one facing the phone loses thrusts done 1.5 and 2 times as slowly (her hips'
height not read near the bottom): all written, for 54's videos. **A hold** (`holdMovementSchema`, `HoldMatcher`): a clock that runs
only while every condition of the position holds, each read; the position must hold for a whole second before it is a hold, that
second counted too (`HOLD_LIMITS.settle`); the picture a condition breaks in, and every one after, is never held time; unread
pictures between two held ones are bridged, and counted, while that gap is no longer than 0.2 s, and a longer gap ends the hold (so a
hold's time can be a little more than the time watched, never more than the set); a clock that goes back is a new set, its old time
dropped, and a repeated picture decides nothing. `HoldRecord` gives a hold's set its `holdMs` (§2.4), no reps and no form score yet. **The
L-sit** (`movements/l-sit.json`, numbers by `hold-check` from every picture held by eye): thighs at least 71 degrees from hanging, trunk
at most 9, knees at least 155, elbows at least 165, the arms down within 18. His two videos are timed 7.87 and 3.10 s, as the
pictures show (the second's clock stops at the last picture before the video cuts to him hanging his knees), as filmed and under all 14
held replays (within 0.25 s, less what a passer-by hides, stretched when done slower or faster); every other video (120: the leg and
knee raises on the bars, a captain's chair, sitting on a chair, the support hold, lying) is timed 0. **Not passing yet:** two people,
so each counts 0 with himself left out (one's legs a little below level, the other leaning 6 to 8 degrees forward): written. And
nothing in its position reads the body as held up off the floor (round one): a long sit on the floor, the legs straight and the hands on
the floor by the hips, reads as an L-sit (at the top of a straight-leg sit-up four of its five conditions hold, the plate held overhead
failing the fifth); 54 adds a reading that tells held up from on the floor, with a long-sit video among the proof, or makes it timed
only, as the support hold is. Both of his
clips are of the full L-sit, the legs straight; the tuck L-sit his research file describes is a seated body's shape (54). **Timed only**
(`timedMovementSchema`): a plain timer, the camera judging nothing, with why. **The support hold** (`movements/support-hold.json`) is
timed only: made as a hold from his video it times him 6.60 s, and 28 of the 121 other videos, 75 s in all (people standing, calf
raises, deadlifts): to the camera it is standing with the arms by the sides. The movement engine is 2.1.0. Of his 21 new videos (13 of
these exercises, 8 others lying or held on the bars), 2.1 MB of body points. **The phone's own runs** of the 21 (the chosen set-up on the
laptop's pictures, 10 minutes of Kd's phone, kept in `test/phone-points`): under the sit-up and the L-sit every one of the 122 proof
videos counts, says and is timed as on the laptop; under the hip thrust two differ, both filmed from the front and written on each (the
barbell man's first thrust seen on the phone where the laptop could not; the Smith machine woman's hips read up again after her last
thrust, which would tell her "Push your hips higher to count."); under the squat, the squat jump and the lunge, the new videos read the
same on both (119 of 122 under the squat, the same three of his floor squats written as before).

**As built, one person locked on (52d-i, 2026-11-25; `rulings/2026-11-25-52d-i.md`).** Asked for one person the phone's
model gives one body in every picture, whoever it is. `OnePerson` (`packages/movement/src/body/person.ts`) is now the
engine's first stage: picture by picture it says which body is the set's person, and only that body reaches the stages
after it, so a body it refuses counts nothing, is told nothing and adds no time held. `CameraSet` (`src/movement/camera.ts`)
runs a set as the phone will, the lock first, every stage after it, and tells the lock the moment the set first counts (its
first counted rep, or its first held second); the proof's own run is held the same as it on every proof set
(`movementCamera.test.ts`). Nothing in it is any exercise's own: every movement gets it, with the same numbers. **Measured
first: the body's own proportions cannot tell two people apart** (`lock-check`: the 3D length of each bone as a share of the
trunk, the middle of each of 122 proof sets): one man's own 22 sets spread over nearly all of everybody's (the thigh 0.75 to
0.98 of his trunk, every set's 5th to 95th hundredth 0.73 to 0.90; the shin 0.71 to 0.91 against 0.69 to 0.87; the
shoulders 0.56 to 0.79 against 0.57 to 0.80), and one second's middle within one set moves 10 to 17 in 100 of itself. So the
lock reads where the trunk's middle lies on the picture and the body's size there (`bodySize`, picture heights a metre, from
the trunk and the legs; the arms only where fewer than four of those are sure, since one arm guessed in a new place each
picture, read too, made the size jump on Kd's reference videos). **Before the set has counted** the person is the body the
model follows, through a walk back from the phone or to a machine: a body that came bit by bit from their newest look (the
plain sign of 51c, now the engine's `bodyChange`), or one within the room below of it, is them. A body found after a picture
with nobody that is none of these is a new person, and every stage starts afresh with it (`fresh` on the checked, steady and
measured body; the matcher and a hold's clock start again as at a clock that went back), so it never borrows the body
before's bones, leg or floor (52a-ii-b-i's known limit, closed); on his own videos the sign fires on him so, walking back
from the phone unseen for a moment and found again 1.3 to 1.8 times smaller. A body that came all at once with no picture of
nobody between (a passer-by walking in front) is withheld while the person may come back, and the person then goes on as
they were; followed 3 s (the body check's memory of bones) while the person is not seen, it is the person instead, afresh.
**Once the set has counted** the person is a body within 0.95 m of where their trunk's middle lay over the second before,
at 1.35 times their size there or less either way; any other body counts nothing, however long it stays. A body that came
all at once from outside that place (the model changes bodies all at once) stays another while it goes on, into the place
too, followed up to a jump's 8 m/s in any direction and across pictures with nobody or whose size cannot be read, until it
has stood in the place for 3 s or has not been seen for 3 s: two bodies at the place at one size cannot be told apart, one
that stays there is the person far more often than one crossing it, and held longer a member the model goes back to there
would be refused for the rest of the set (round one). Every body seen outside the place is held so, the person who stepped
out of it too, who back in their place waits 3 s. A held body reaches no further than a jump's speed over one picture at
the slowest rate the engine takes (125 ms, about 1 m), however long it was unseen: judged over the whole time, after a third
of a second of nobody it reached 2.6 m, and the person found again in their place after a passer-by beside them was refused
3 s (round one's re-check). A body whose size cannot be read decides nothing; a set that has counted never starts afresh. **The two numbers** are set by `lock-check` from every proof set the camera
counts or times (778, as filmed and under the 14 replays that must hold), from the moment it counted to the last rep it told
the person about: the furthest anybody's trunk went from their place 0.72 m (a squat jump done 1.5 times as slowly), the
middle set's 0.33; the most their size changed 1.25 times, the middle set's 1.08; each bound beyond the furthest set by half
its distance from the middle set, rounded up. **Measured, the worst thing first** (`onePerson.test.ts`): six members' sets
(two squats, a lunge, a squat jump, a sit-up, a hip thrust) and the L-sit's hold, each with another person's real reps of the
same movement put in front of the phone as the model would follow them, 1.6 times the member's size at their place, 0.6
of it, 1.8 m beside, and 1.8 m beside at 0.8 (the member drawn further back, as the "farther" replay does, so that a stranger
fits): on every one of the 22 cases a picture has room for, the stranger counts and is told exactly as nobody there would be,
and the camera reads nobody in each of their pictures, the proof's own run the camera's on each; so does the member's own
reflection behind them (0.55 of their size) and beside them (1.2 m, 0.8); a stranger of each member's size who comes in all
at once 1.5 m beside and walks through their place (1.6 s within the room), with every picture read, every third of nobody,
or every third's size unreadable; a stranger who walks in and stays is taken only once 3 s in the place, never before; the
member back where a stranger stood is the member again within 3 s, on all six; a stranger 1.2, 1.5 or 2 m beside the member
for 0.5 s, then nobody for 3 or 10 pictures, then the member in their place, counts as with nobody there, on all six; a
passer-by nearer the phone just before the first squat is withheld and the set counts as with nobody passing. Lying side on, a body fills the picture's width, and a neighbour 1.8 m along it is off the picture (three
cases, listed); on the bars the second man is not timed alone put nearer or beside (three). **Deliberate breaks**, each
run red and put back, after the re-check: the set never telling the lock it counted (71 of the worst-thing tests red); no
place, size alone (46 red); no hold on a body seen outside the place (33 red). **The whole proof before and after** (every video under every movement the camera
counts or times, as filmed and under all 18 replays, 13,908 runs, the engine as merged against the lock; and every case a
later change of the lock decides otherwise, run again): 16 differ, all on his own floor videos where he walks from the phone.
His walk-back set counts 2 of 3 under uneven pictures (0 before) and done faster (1 before), still open (53). His
sit-and-stand on a chair (`usual_v08`) counts its second sit-and-stand, 13.8 to 17.1 s, a chair squat by eye and the squat's
twin: before, the standing taken at the phone, him found again 1.3 to 1.8 times smaller, was kept and no dip ever began;
written open for 54, with its count under each replay. The phone's own runs: his walk-back set now counts 3 of 3 on the phone as
on the laptop (the body learned while he was at the lens, whose knee the body check refused until 4.9 s, is forgotten when he
is found again smaller), so 20 of his 22 floor squats on the phone; `usual_v08` counts its chair squat on both, the phone also
telling his first sit to go lower (written). Through the floor view, shown only, his floor sets read through the lock move its
readings: from 12.6 to 14.5 degrees "feet stay down" alone falls short of his floor, his standing hips now within reach; with
the measured wander added, every judged reading is within reach from 12.6 degrees and 2 of his 10 raised squats are lost; on all
fours a floor phone sees one ankle in 60 found pictures of 100 (61 before); it is held at no lean (`movementFloorView.test.ts`).
On the old six-person barbell file the lock keeps the man in the three frames where the stand-in follower jumped between
bodies. **Limits, in plain sight:** a body of the member's size whose trunk
lies within 0.95 m of their place when the model changes to them is taken for them (a stranger squatting 0.5 m beside; a
neighbour lunging 1.1 m beside, 0.95 m away mid-lunge), so a neighbour doing a moving exercise is never taken only beyond about
1.7 m; a body of the member's size that walks into their place and stays there 3 s is taken (the walk-in that squats there
for 9 s counts 1 or 2 of their reps on four pairs); a member who steps out of their place and walks back is counted again 3 s
after being back in it, and one found again within about 1 m of where a held body was last seen waits as long (a stranger
1.0 m beside, just outside the room, then a moment of nobody: the member refused 3 s, 2 of 3 squats counted on two squat sets;
from 1.1 m nothing is lost); a member
who comes back to another place, more than 0.95 m from it, is not counted again in that set (52d-ii); before the set has counted, whoever the model follows is the person (a stranger who squats first is counted, and the
member after them is not): job 53's screen shows whose body the camera follows and, with two people there, asks one to raise
a hand (§11.8); a step to another place in the middle of a set leaves the place (52d-ii); walking to a machine, and a
neighbour already in view while the member is at the phone, are tried on the phone at job 53.

**As built, a turn or a step in the middle of a set (52d-ii, 2026-11-26; `rulings/2026-11-26-52d-ii.md`).** Nothing in it is any
exercise's own: every movement gets both, with the same numbers, and no exercise's numbers changed. **Measured first:** his three
floor videos played whole, the camera left on across his turns, counted 8 of 9, 3 of 3 and 8 of 10. The two squats lost from the
raised phone were his first two after turning from side on to face the phone: the standing taken side on was kept (a standing
found within its shake is the same standing, and a lower one is taken only once held a second, which his dips never left time
for), and facing the phone his hips read 0.18 of a leg lower on the picture, so dips began while he stood and his squats were read
against the standing of before. **A turn.** `facing.ts` reads which way the body faces: the line from the right hip to the left in
3D, turned about "down", against the line across the phone's view (0 facing the phone, about 90 or -90 side on, 180 with the back
to it; none while the hips' line stands along "down"). A standing keeps the way the person faced when it was taken, and the highest
standing keeps its own (otherwise a standing found within its shake half way through a turn took the turn's way, and his raised
set's turn read 39 degrees where his facing had moved 74). Between reps, a standing found facing further than `MatchLimits.turned` from
the way the highest standing was taken has turned: it replaces it at once, higher or lower, and the highest standing, the
stillness held below it, where the feet were last seen at a top and every standing read on the move are forgotten, as at the
start of a set, the count going on. Until such a standing is found the old one stays (`MatchFrame.turned` says how far the
person faces from it, the middle of the last 0.2 s). **The number**, 50 degrees since 54g (45 until then), is set by `turn-check` (`scripts/turnCheck.ts`) as the lock's are: on every
proof set of a movement counted by reps, of its own videos and its twins', as filmed and under each replay that must hold (715),
with no turn replacing anything, from the first counted rep to the last rep told, the furthest a person faced between reps from
their standing's way: the furthest set 30.2 degrees (a kettlebell lunger, whose trunk turns as she steps), the middle set 4.5
(since 54g 31.2, the same lunger's set shaken now counted whole, the middle 3.4: 45.1, so 50);
beyond the furthest by half its distance from the middle, rounded up to 5 (`onePersonProof.test.ts` holds it to the rule). Between
his sets he turns 22 to 143 degrees (from each set's middle way): all but the 22, which lost no squat, past 45; at 50 (54g) his
sets played whole count the same, 10, 3 and 8 (`turnAndStep.test.ts`). **Measured:** played whole, his raised set counts 10 of 10 (8 with the turn taken out),
his dull-floor set 3 of 3, and his shiny-floor set 8 of 9, as before, each told nothing. **Open, in plain sight:** on his shiny
floor his first squat after turning from side on to half turned is still lost: he stands still 0.2 s after the turn, the camera
takes his standing, and 0.15 s later the model reads his hips 0.09 of a leg lower, so a rep begins while he stands, his feet
still settling, and takes in his squat (13.5 to 16.0 s, "feet stay down"). Tried and not kept: after a turn, waiting for the
person to stand still half a second (the floor's own 0.3 s wait and the 0.2 s of standing) before a standing is taken; his
shiny-floor squat then counted, but his raised set, whose hips sway 4 cm in the second before his first squat after a turn, lost
it instead. Tried first and not kept: the standing forgotten at the moment the person had turned, and learned afresh: on GitHub's run his
raised set begun at six pictures of his walk back from the phone (0.63 to 0.90 s) counted 1 of its 2, since he turned side on
and squatted before he had stood still long enough for a standing, and none was left to count from. For job 53's live tries,
with more people turning.

**A step.** Once a set has counted the lock now follows the person picture by picture wherever they walk, as it did before the
set counted: a body that goes on from their newest look a moment before (`walks`: the plain sign of 51c finding no change, with
no more than `walkGap`, 250 ms, one lost picture at 8 a second, between two looks, and reaching no further than the plain sign's
5 m/s over one picture at 8 a second, 0.625 m, however long the gap) is the person, and the one that goes on comes first. And the
person has two places: where they exercised in the second before the set counted, which stays theirs for the set, and where they
were over their last second followed (`OnePerson.where`), which goes with them and is theirs only for `takeOver`, 3 s, after their
newest look (round one: never forgotten, the spot where a member walked out of the picture took anybody who came in there later,
at once). A body found after the camera lost the person for longer than `walkGap` is the person only at one of the two; every
other body is held as 52d-i holds it, and so is every other body in a picture the person is given in, each with a hold of its
own, its time in a place counted only once the person has gone (round one: a neighbour doing their reps 2 m from where a member
exercised, seen beside them as the member walked 1.2 m towards them and given nothing, was taken 0.8 m from where the member
stood the moment the member left the picture, 3 counted against 1; its re-check: with only the nearest held, a second body there
was taken, 4 against 1). Each hold goes on in the body nearest where it was, of those within its reach that no newer hold has
taken; and a body that goes on from the person's newest look a moment before, nearer it than a hold's, is the person's (the
member back beside their last look, a body seen with them 0.4 m further on, `onePerson.test.ts`). **Tried first and not
kept, each measured:** a walk held as another body, its new place made theirs once it had stood there 3 s, as a stranger's is
in the person's place: the stages after the lock then saw nobody for more than 3 s and forgot the body's bones, leg and trunk,
and after a step the hip thrust and the sit-up counted nothing more; one place that goes with the person: once the model had
changed to a neighbour lunging 1.1 m beside the member (52d-i's limit), the place went with the neighbour, and the set counted 3
where 52d-i's lock and the lock as built count 5 (the neighbour's reps, the limit, among them): the member, back where they
exercised, was no longer at their place. **The worst thing first** (`turnAndStep.test.ts`): six members' sets (two squats, a lunge, a squat
jump, a sit-up, a hip thrust), each cut the picture after its first counted rep was judged, as the phone would see them standing
further back, with a step drawn on their own picture (1 m/s, 30 pictures a second) and another person's real reps of the same
movement put in as the model would follow them: the model changing all at once to a stranger 1.8 m the other side of the
member's place as the member walks 1.0 m aside; a passer-by nearer the phone, 1.6 times the member's size, who stops in the
member's place; the camera losing the walking member for a second (the plain sign alone would reach 5 m in it) and finding a
stranger 1.8 m the other side; the member
walking 1.8 m aside and back, then a stranger where they had walked to; the camera losing the walking member, 1.2 m aside, for 4
s, then a stranger where they were. On each of the 19 cases a picture has room for, the
stranger counts and is told exactly as nobody there would be, the camera reads nobody in each of their pictures, and the proof's
own run is the camera's. Not tried, measured: lying side on, a body fills the picture's width, and a stranger 1.8 m along it is
off the picture or counts nothing alone there (the sit-up's and the hip thrust's three each); the lunge's and the squat jump's
stranger 1.8 m the other way counts nothing alone there (two each). **With other people in the picture** (several bodies a
picture, as the model gives when asked for more than one): the squatters and the lunger walking 1.2 m towards a neighbour doing
their reps 2 m from the member's place, standing half a second and leaving the picture: the neighbour counts as nobody there
would, and is never given; the same with somebody also standing still just behind where they stopped: both count as nobody; each stepping 1.5 m aside with another person walking the same way 1 m behind them, through the
member's place: every picture gives the member. **Then the member:** each of the four standing members, who
walks 1.5 m aside between two reps (the lunger 1.5, every one with room), stands a second and does the rest of the set there,
counts and is told exactly as if they had stood as long in their own place, is followed in every picture, and the place they
walked to is theirs; lost for half a second as they walk and found within a stride of where they were, they count as if they
had stayed. **Limits, in plain sight** (pinned): a stranger the model changes to all at once in the member's own place after the
member walked away, or found within a stride of where the member was when the camera lost them, is taken for them; a stranger
who stood 0.5 m beside the member, found alone right at the member's last spot within 250 ms of their newest look after the
camera lost everybody for a moment, is the member's and followed as they walk (the second re-check: 4 counted against 1 in 25 of
27 runs; held instead whenever no other body is in the picture, the member back beside their own last look was refused); and once the
model has changed to a stranger at a place of the member's (52d-i's limit), the stranger is followed wherever they walk and
counted there. Before 52d-ii a body seen outside the place, the member walking out of it included, was held and taken only after
standing 3 s in the place: a member who stepped out and walked back waited 3 s; now they are followed in every picture.
**The whole proof before and after** (every video under every movement the camera counts or times, as filmed and under all 18
replays, 13,908 runs, the engine as merged against this job's last commit): 1 differs. Under the small model's gap, shown only
(the app does not use that model), his first raised pair counts 0 of its 2 squats (1 before). His sit-and-stand on a chair
(`usual_v08`) counts as it did after 52d-i in every run, and the phone's own runs read as the laptop's as before under every
movement (under the squat 119 of 122 the same, the same three open).
**Deliberate breaks**, each run red and put back: the follow without the plain sign (12 of the worst-thing tests red); without
its gap and reach (2 red, the second unseen; added after a break that stayed green, following a refused body's look, which
52d-i's hold on a body that came all at once already refuses); the walked-to place following any body seen (14 red); and,
for round one's two rules, the walked-to place never forgotten (7 red) and a body beside the member never held (3 red), and
for its re-check, only the nearest body beside the member held (3 red).

**As built, the camera screen counts a set (53a, 2026-11-26; `rulings/2026-11-26-53a.md`).** The app itself now holds the
camera: `modules/pose-camera` (the store's app included) gives each newest picture of the selfie camera to Google's pose
library in its live mode, as 51b-ii picked it: the full model, asked for one person, at the sureness every kept file was
measured with (0.5), at 480 by 640, on the main chip's 4 cores (`PoseCameraCores`, the phone test's `PhoneTestCores` under
its own name): the pick the phone proof counts with (`phoneCounts.ts`, "cpu.t4"); the graphics chip is taken only once the
proof passes on its own points (53a's round one). The screen shows each picture the
model has read, across its view and mirrored as a selfie camera shows a person, and the phone itself draws the body's lines,
joints, corners and a tag over them ("YOU" since 53q-i) on it in the same frame, by the app's own rules, words and colours handed over once
(`BODY_RULES`, `BODY_DRAWING`): drawn by the app's script they reached the screen after the picture and fell further behind
(Kd: "the lines lagging a lot again"). The model reads the picture as the
camera took it, upright and **never mirrored**, as the proof videos were filmed, so its left is the person's own left (51b-ii
mirrored it, as Google's sample does). The model file is fetched by the build at its pinned address and refused unless its
size and SHA-256 are the laptop's (`build.gradle`, the same numbers as `phoneRun.ts`); it is never in git. Each answer goes to
the screen with the picture's size, the phone's clock and Android's gravity reading, and is gone: the module writes no file,
reaches nothing on the internet and logs only counts (`test/poseCamera.test.ts` reads its code, since GitHub never builds the
app), and every build takes away the library's own sender of usage reports (`plugins/noUsageReports.js`, the store's app
too since 53a). **On the screen's side** (`apps/mobile/src/camera`), each answer is made the engine's frame and checked by its
schema (`frameOf`; anything broken is no frame at all), "down" being the gravity reading turned into the selfie picture's own
frame (`downOf`: the reading turned first from the phone's own axes into the screen's, by the screen's turn the module sends
with each answer, as on a tablet held upright; then (gx, gy, −gz) over its size; none while the phone is moved, its size more
than 2 m/s² from Earth's, or with a turn that is not a quarter turn), and the
set is the engine's own `CameraSet` (`LiveSet`), which also keeps its summary where the exercise has a camera file. Every
exercise gets this one screen; only what it counts is the exercise's own. **What it shows** (Kd's drawing of 2026-11-26):
until the person first stands ready, where the phone goes ("Place your phone like the picture, then get into position." since 53l) and where it may stand;
then the count in the top left in lit digits with no unlit ones behind them (carved numerals since 53p, "As built, the camera
screen's look" in §12.6), green for 0.6 s with the workout's rep sound at
each counted rep; the exercise's reference clip in the top right; the person's own lines, joints and corners while the
lock follows them; and one line at the foot, only while there is something to say: a rep's reason in its movement's own words
for 4 s (amber for a rep that fell short, red for what the camera could not see), or "The camera can't see you." once the
person has been unseen 2 s. A tap opens a box from the bottom with the count by hand, the target and the weight, Set done,
Pause (the camera and model then rest, and nothing seen counts), Sound, End, Reset set (the set starts again: its count, its
time held and its form score), Count this set myself and Skip exercise, and the line "The video stays on your phone. It is
never saved or sent." (§11.8, step 7), there and never over the person. A camera or model that stops says "The camera stopped. Count this set yourself." and the set goes on by hand with
what it had counted. **Until 64b** a folder's copy tries it from Me, "Try the camera": one set of the squat, the kettlebell
goblet squat (its twin), the squat jump, the lunge, the sit-up, the hip thrust or the L-sit's hold, nothing of it saved; the
movement files ride in the app until the Library's download carries them (§13.3). **Measured on the laptop:** played to the
screen's own pieces as the module hands them over, every kept frame comes back the same frame; six real sets (a prisoner squat,
a goblet squat, a squat jump, a forward lunge, a weighted sit-up, a dumbbell hip thrust) count exactly what the engine's own
proof counts for them and what was counted by eye, each counted rep flashing once; a barbell deadlift seen as a squat counts 0
and says nothing; the L-sit's time held is the engine's; the push press's short dips say "Go lower to count." for 4 s.
**The worst thing first** (`test/screens/camera.test.tsx`): a whole set of a real person's squats played to the screen from
Me, Try the camera, makes no request, writes no file and logs nothing. **Deliberate breaks**, each run red and put back: the
module keeping each answer in the app's own folder (red), and anywhere else through `kotlin.io` (green at first: the check
then named every way of writing a file, and it went red); the screen posting each answer to the internet (347 calls caught);
the screen keeping each answer in a person's file (red); the store's app built without taking away the usage reports (two
tests red).
**On Kd's phone** (moto g35, a folder's development copy, 2026-11-26 and 27): the selfie camera fills the screen and the
model answers 26 to 31 times a second with nobody in front, 17 to 21 with a body; the laptop playing a prisoner squat video
to it, the squat counted 10, ended the set by itself and said "Set done · 10 reps · Form score 100", the body's lines and
corners on the person; the reference picture, and the goblet squat's clip playing, in the corner; the four shapes (his own,
an opened folding phone, a small phone, the largest text) fit, his settings put back as read. **Twenty minutes in front of
the video, on the laptop's cable** (the squat jump chosen, so the set never ends): the first run fell from 17 to 5 to 10
answers a second after 8 minutes, with the script thread at 49% of a core and Android's memory clean-up at 47% (two new
pictures a frame, the whole screen drawn for each), the app's memory climbing from 845 to 1,030 MB; mended (the camera's
picture memory made once, a ring of three turned pictures, plain number arrays, only the body redrawn for each picture), the
second run kept its memory level (778 to 900 MB) and its script thread at 18%, yet fell the same way after 9 minutes: the
phone, charging and at 55 °C on its chip, had capped its chip at 768 of 2,002 to 2,210 MHz, the camera's own driver using
nearly a core at 30 pictures a second. The third run, off the charger, held 15 to 20 answers a second for 8 minutes and
fell to 6 to 8 once the phone had capped its chip at 768 MHz, and Kd saw the lines trail the body. So the camera now films
one stream only, the model's, at its steadiest speed no faster than 24 (the selfie camera's 20 to 20, where it had taken 8
to 20), and the phone draws the body on each picture the model read. On the graphics chip, off the charger, the model
answered 19.2 to 20.2 a second for 8½ minutes with her body in every answer, for 1% of the battery, and Kd saw the lines stay
on her body through a whole set of 10 (2026-11-27); but when every proof video was read on the graphics chip in 53e, 4
were told worse than on the main chip, so the app reads on the main chip ("As tried, the graphics chip", below). A set is a minute or two and the camera rests
between sets (§11.8), so the long runs are the hardest case, never the usual one. On this development copy the script runs
in its slower checking mode; a store build's would be faster.

**As built, the coach's voice (53b-i, 2026-11-27; `rulings/2026-11-27-53b-i.md`).** **The lines are data**
(`packages/movement/voice/lines.json`, checked by `voiceSchema` in `@app/shared`): 17 lines, 35 wordings, each line named
by what it is said for (`when`): a "rule" line is found by the very words a movement or an exercise file gives the screen
(a rep's reason, a mistake's correction, the first wording being those words), so one phrase is one thing everywhere; the
set's own lines (Halfway, Two more, Last one, Set complete, the person lost, That one counts, Better) one each; and the
workout's four (Get ready, Rest, Next exercise, Workout complete), recorded now for 64b so that Kd records once. A test holds
every sentence the files can put on the screen to a line, and every rule line to a file that says it. **A mistake's
correction** is in its exercise's camera file (`coach`: its words, or `silent` with why; the words of a rep it refuses are
the same words): the squat's knees caving inward says "Keep your knees in line with your toes." (ACE's knees over the
second toes); its lean is silent, since no published source gives a fixed lean as a mistake (the research file's 30 to 45
degrees is a usual range) and the one that names it, Myer et al. 2014 (Strength Cond J; the trunk about parallel to the
shins), read on the squat's nine people sets a line at 23 degrees of trunk past shin, the furthest proper rep 20.8, and 12
to 25 with one person left out: proper squats of the people left out would be told. A rep refused past "chest up" still
says "Keep your chest up.", as its screen does since 52b-ii-b. **The coach** (`Coach`, `packages/movement/src/coach`, pure,
in the set's own time) reads what the engine decided and says at most one line: a rep's reason on the first such rep and
every other one after while the same reason comes back; what the camera could not see from the second rep running (one
hidden rep, a passer-by, is nobody's fault); a correction once the mistake was made in two counted reps running (a rep where
it was unseen neither breaks nor adds), the camera file's order first, its run then starting again so the same correction
never follows itself, and again only after twice as many reps running as the time before (the 2nd, the 6th, the 14th; a rep
done right says "Better." and does not take that back: 53h, the camera hunt's B8), in its next wording when it comes back; "Better." on the first counted rep where a corrected mistake
is seen fine, "That one counts." on the first counted rep after a reason; the count against the set's target as the screen
shows it, the person's own changes included ("Halfway." from 8 reps or 20 s held, "Two more." from 4, "Last one."); "Set
complete." at the end; the person lost once, and not again within 10 s. A correction outranks praise, praise the count; a
line that only encourages is left out within 0.8 s of the line before, about the length of the short count lines (a quiet of 2 s lost every "Last
one." of Kd's squat jumps, about a second apart). The camera screen shows a correction or praise at its foot as it is said,
in the page's own dark; the count's lines are the digits'. The voice follows Sound on or off. **The player**
(`sound/soundNative.ts`, expo-audio, the one player of §13.6) asks for "duckOthers" for each clip, in which expo-audio asks
Android for focus that lets other sound go quieter and gives it back once nothing plays, and goes back to mixing when the
clip ends; a clip asked for while another speaks waits, and a newer one takes its place. **The recording**: the script is
printed by `voice-script` in three parts of 12, 12 and 11 wordings; Kd's chosen model, Eleven v4, takes no SSML break tag
(his first take of `<break time="1.5s" />` left 0.3 to 0.5 s between lines), so each wording is a paragraph with "[long
pause]" between (0.46 to 1.99 s measured; a pause inside "Better. That one counts." 0.52 s). `voice-cut` cuts a part at its
`n - 1` longest pauses of at least 0.45 s, refuses a clip with no speech in it (quieter than -45 LUFS as recorded: the
reader makes up "you" on silence), evens loudness in two passes of EBU R128 to -16 LUFS, keeps AAC at 96 kb/s, and reads
each clip back, half a second of silence put either side of the reader's copy, with whisper.cpp 1.9.5 (on the laptop only,
outside git): `ggml-base.en`, then `ggml-small.en` where the first did not hear it (each stumbled on one short clip the
other heard right; neither turns another line into a clip's very words): a clip is kept only when its words, lower case
with no punctuation, are exactly its wording's, and one refusal writes nothing. The 35 clips take 679 KB in the app. `voice/heard.json` keeps what
each clip was heard saying under its bytes' SHA-256, and a test checks every clip in the app against it; `--redo <clip>`
takes one wording generated again on its own. Found on the way, each caught by the read-back: the first cut took each clip
after its fades were timed on the whole part's clock, and silenced 32 of 35 clips; "Workout complete." was heard "Workout
completes." and made again alone. **Measured:** on the 23 good-form squat sets as filmed and under each of the 14 held
replays, with every person's numbers and their own left out (600 runs), the coach says nothing, every mistake the camera
checks spoken; each checked mistake drawn just past its line onto every rep of real squats that reads it is told its own
correction after the second rep it is made in and every second one after, and nothing else, and just short of it nothing;
every other movement under the 14 held replays is told no more than its screen already says (a dip the camera could not
see, the push press's "Go lower to count."), never a correction, praise or the count; the phone's own runs give the laptop's
lines on every proof video but `usual_v08` (open for 54, written). Played to the screen's own pieces, six real sets with their
count as the target hear only the count's lines, a deadlift seen as a squat hears nothing, the push press hears "Go lower to
count." in turn of its wordings; a whole set played to the camera screen still makes no request, writes no file and logs
nothing. **Deliberate breaks**, each run red and put back: a correction after one rep (8 red), a mistake the camera could not
see taken as made (2 red), a clip kept when it only starts with its words (2 red). **On Kd's phone** (moto g35, a folder's
development copy, 2026-11-27; the laptop playing the prisoner squat clip on repeat): with the phone standing, the set
counted to its target of 10, ended by itself, and Kd heard "Set complete."; Android's own record of sound focus shows the
app asking for it four times in that set (16:49:22, :32, :34 and :36, as "Halfway.", "Two more.", "Last one." and "Set
complete." would fall). **Found there, not this job's:** held by hand in front of the clip, some squats counted and some
did not, and the count stopped at 4 or 5 (Kd). Measured on the laptop: the same clip with its whole picture swaying as a
hand does counts 3 of 3 at 0.2 cm of sway and 0 of 3 from 0.5 cm (she stands about 11 cm tall on the laptop, so half a
centimetre reads as her feet moved about 8 cm, another movement); and a phone moved in a set puts the person at another
place in its picture, where the lock (52d) no longer takes them. A member's phone stands still and the person is life
size, but a phone knocked over in a set would stay silent for the rest of it: job 53c. Not walked on the phone: a
correction or praise shown at the foot (no clip of a real mistake), and the four shapes (the foot's line is the piece 53a
fitted).

**As built, Follow along (53b-ii, 2026-11-27; `rulings/2026-11-27-53b-ii.md`).** The other way to do a set, for a room where
the camera may not be able to follow the person (RULINGS 2026-08-17): the person picks it, the app never switches by itself,
and nothing is ever counted from the clip. **The way in** (Kd's drawing of 2026-11-27): on the camera screen the exercise's
clip in the corner, and a "Follow along" button under it, open it; while the person sets up, "In a busy room? Tap the clip to
follow along." stands under the set-up words, before every camera set, whatever the room, since the app cannot know a room
is crowded. An exercise with no clip and no picture offers none. **The camera off:** following, the camera screen is gone, so
its camera view is no longer drawn and the phone's camera is let go, and a camera screen that has gone does nothing with an
answer still on its way (no count, no sound, no word). "Camera off · Tap to turn on" brings the camera back until the set has
ended. **The screen:** the clip fills the phone under the timer, shown whole as its picture is, the timer's lit digits in the
top left (GET READY amber, TIME LEFT red, PAUSED), the exercise and its set at the foot; its box (the time, the weight, Set
done with the time followed, Pause, Sound, End, Reset set, Count this set myself, Skip exercise) opens from a button at the
foot, "Time, weight, pause", or a tap anywhere. **The box's button** (Kd's click-through: a tap anywhere opened the camera's
box, and nobody would know): the camera screen's foot now has one too, "Reps, weight, pause" ("Time, weight, pause" for a
hold), while the person sets up as well, so a target is set before the first rep; it waits under the box while it is open. **The timer**
(`apps/mobile/src/camera/followAlong.ts`, pure, table-tested): 10 s to get ready, as a timed set in a workout has (Start now
skips it), then the set's own time: a set of reps at 3 s a rep (10 reps, 30 s; at least 5 s, at most an hour), a hold its own
time; changed in the camera box's steps of a time (5 s under a minute); the set's clock moves on by the time that passed,
never back, and not while paused; shortened past what was followed, it ends there. **At its end** the person is asked "How
many reps did you do?", the count starting from the time followed at the same 3 s a rep and moved only by their own presses;
a hold asks nothing. **What it sounds:** a beep at each of the last 3 s of the get-ready and of the set, the rising "go" as
the set starts, "Get ready." as it begins and on Reset set, "Halfway." at half of a set of 20 s or more (the coach's own rule
for a hold), "Set complete." at the end; none while paused, and none for a reading that comes more than 1.5 s late (the app
away); Sound off silences it. **A switch starts the set again**, with its target and weight: Follow along, "Camera off · Tap to
turn on", and Count this set myself from it; a set is counted one way, never the camera's reps and the person's own count of
the clip added together. Nothing of it is saved in Try the camera; what a workout keeps of a set followed is 64b's. **Found
in passing:** once the camera had stopped or the set was counted by hand, the camera's box was drawn at the top of the
screen (nothing above it held its place); it now stays at the foot. **Measured:** the timer's 21 cases; the camera screen's
28, 10 of them Follow along's, the worst thing first (Follow along takes the camera away, and a whole set of squats the
camera saw just before counts nothing, sounds nothing and is not the set's when the camera comes back; with the gone
screen's check taken out both its tests go red). **On Kd's phone** (moto g35, Exercise 1, 2026-11-27, the Kettlebell Goblet
Squat): the clip in the corner and its button opened Follow along; Android's own camera record showed the camera let go as
it opened and taken again on "Camera off · Tap to turn on", and its camera light was off in every picture of Follow along;
the get-ready, the set, the time lengthened to 35 s, Pause held at 00:06, the end asked from 12 reps; Android's record of
sound focus has "Get ready.", "Halfway." 25 s later and "Set complete." at the end; Count this set myself and End as above.
Fixed on the walk: the button's words on one line at his text size, the timer's digits made 72 high so "Camera off · Tap to
turn on" sits beside them on his phone, no way back to the camera once the set has ended. The four shapes fit (his own, an
opened folding phone, a small phone where the camera's button goes under the timer, the largest text), his settings put
back as read (1080x2400, 400, 1.15, animations 1.0).

**As built, the phone moved in a set (53c, 2026-11-28; `rulings/2026-11-28-53c.md`).** Every number the engine reads is a
place on the picture, and a phone knocked, picked up or held by hand moves the whole picture: at 53b-i, held by hand, some
squats counted and the count stopped at 4 or 5, silent. **The phone's own turning:** the camera module reads Android's
calibrated gyroscope and sends with each answer how far the phone turned since the answer before, radians about its own
three axes (`spin`; none from a phone without one, or after a gap in its readings), checked with the answer
(`poseCameraEventSchema`: none or three numbers, refused past three before any is read) and given to the engine's frame (`movementFrameSchema.spin`: absent for a
reference video, null where the live phone cannot say). **The rule** (`PhoneMotion`, `packages/movement/src/movement/phone.ts`,
pure, the first thing `CameraSet` does, every movement the same): the phone is **moving** when over the last half second it
turned more than 1.5 degrees (it points elsewhere) or 3 degrees in all (shaken), or when it **trembles** as a hand does:
in every quarter second of the last 1.5 s its turning went back and forth at least 0.09 degrees (each answer against its
quarter's own mean, so a gyroscope's steady drift and any steady turn are not back and forth). While it moves no picture
reaches the stages after it: nothing counts, nobody is read. It stands **again** after a whole second under 0.5 degrees in
all and not trembling, and then the stages that measure the body start afresh (its floor, its standing, a rep under way, all
read on the old picture), the count and a hold's time going on from where they were. **Who the person is does not start
afresh** once the set has counted: the lock (52d) keeps their place and size, and on the moved phone's picture looks for them
where they were (round one: started afresh with the rest, the lock took whoever it found first, a stranger beside the
member, and did so after every Pause); before the set has counted, it starts afresh too. After a second with no picture
(Pause, the app away, a camera that stalled) the turning meanwhile is not known: the body stages start afresh only if the
phone was moving when the pictures stopped, or its tilt ("down") is more than 2 degrees from what it was (his still phone's gravity reading moved at most 1.03 degrees in
4.5 minutes, 0.36 after it was laid down; picked up and laid flat on the desk again it read 0.74 from before, so a phone put
back at the same tilt is not seen, and the person, still the set's, is found at their place). **The numbers are Kd's phone's
own readings** (moto g35, its lsm6dsoq gyroscope, the camera screen open; `test/phone-motion`, the turning and the times
only): lying still on a desk for two minutes it turned 0.06 to 0.09 degrees in each half second (its own drift, about 0.14
a second) and 0.06 to 0.14 in all, once 0.6 and 1.4 (not known why); with the desk tapped hard beside it 0.18 in all; held in
his hand 1 to 13 degrees in all in most half seconds, its steadiest moments 0.4 to 0.7. 1.5 degrees is where a squat's picture
starts to be another movement (53b-i's sway: 0.2 cm on an 11 cm person kept every squat, 0.5 cm lost every one, 0.7 and 1.7
degrees of a body 1.7 m tall 2.5 m from the phone). **The trembling, added at Kd's walk:** held steadily in his hand, under the
first two lines, the phone counted a whole set and was never told, where the job's line says a phone held by hand is told;
the smallest quarter second's back and forth over 1.5 s read at most 0.042 degrees lying still and 0.051 with the desk tapped,
at least 0.152 in his hand (0.44 in the middle), under 0.05 the moment it was laid down: 0.09 lies about 1.7 times from each.
First built on the turning with the gyroscope's drift estimated over the last seconds and taken out: a hand's sway in that
estimate kept a phone just laid down trembling up to 2 s, and the member's next rep was lost. **On the screen:** once the set
has seen the person ready, "Keep the phone still." at the foot in red while it moves, and the coach says it once, not again
within 10 s (`Coach.moved`; it outranks every other line); "The camera can't see you." is not said while it moves. While the
person sets up, the set-up's heading becomes "Keep the phone still." once the phone has moved 5 s in a row, the line saying
where the phone stands staying under it, and the coach says it once (`SET_UP_STILL_MS`: his own put-down took 3 s from its
first turning to lying still, and a phone counts as standing 1.5 s after it lies still); a phone put in its place says nothing.
**The voice** (`phone_still`, "moved"): "Keep the phone still." and "Stand the phone and keep it still.", Korina on Eleven v4
as every line, cut by `voice-cut --new`, which cuts only the wordings with no clip yet and keeps every clip already heard,
byte for byte (both heard by base.en; 37 clips, 735 KB). **Measured, the worst thing first** (`phoneMoved.test.ts`): six members'
sets (two squats, a lunge, a squat jump, a sit-up, a hip thrust), picked up after the picture their first counted rep was
judged in and held 3 s (his hand's own reading) while a stranger does real reps of the same movement at the member's very
place and size (where the lock would take them for the member: with the phone taken as standing, it does), then laid down 0.3
m aside: each counts and is told exactly as with nobody there, the stranger is read in at most the pick-up's first three
pictures (before the hand turned it 1.5 degrees), and the member, 3 s back at their place, is counted every rep of their own
set. **Round one's two cases** (the review ran them): the two sumo squatters, a stranger's real squats 1.07 to 1.15 m beside
the member's place (0.3 picture heights, at 0.8 to 1.3 times their size; outside the lock's 0.95 m), after a 2 s Pause on a
phone that never moved, with and without a gyroscope, and after the phone was picked up and put back: counted and told as
with nobody there, and after a Pause exactly as before 53c; a Pause after which the phone stands tilted 3 degrees otherwise:
the body measured afresh, the member's whole count, the stranger nobody. The other way (`phoneMovedProof.test.ts`, part of
the proof): every proof set under its own movement, 119, and the
L-sit's holds, played with his still phone's readings (its blip, then the desk tapped), count, say and time exactly as
before and are never called moving. On his readings: lying still and tapped, never moving nor trembling; picked up, moving
within 0.2 s and in every picture while held; held from the start, caught within 1.6 s wherever in the holding; laid down,
standing again once, about a second after it lay still. **Deliberate breaks**, each run red and put back: pictures read while
moving (the stranger's reps added, 4 against 3, 7 against 5); the set's person thrown away with the other stages when the phone
stands again, as first built (round one's cases red, the stranger counted, 5 against 3); the turn that is moving a tenth of what
was measured (his still phone moving); the trembling line ten times what was measured (first green: the test's hand shook far
past the line; his real hand and a tremor just either side of 0.09 were added, and it went red); every second with no picture
taken as a moved phone (only the tilt rule's own test red: the member's protection no longer rests on it). The
rule costs 24 microseconds a picture on the laptop in the middle (his hand's reading, 929 answers, 20 rounds). **On Kd's phone**
(Exercise 1, a folder's development copy, 2026-11-28): the module's answers carry the turning, about 20 a second; held steadily
in his hand facing the laptop's clip it counted a whole set (before the trembling); with it, held in his hand from the start
the heading read "Keep the phone still." about 7 s after the camera opened and Android's record shows the one sound asked for,
he heard it, and laid flat it went back to "Step back until the camera sees you like the picture.". Not walked: a phone
knocked in the middle of a counted set (he had nothing to stand the phone against). **Limits, in plain sight:** a rep the
person has just finished, the phone moved before the camera judged it (0.3 to 0.4 s after it), is lost (pinned: a sumo
squatter's 2 of 3); 52d's own limit, a stranger of the member's size within 0.95 m of their place is taken for them, holds
across a Pause as before 53c (pinned: at 0.89 to 0.96 m, 0.8 times their size, one squat counted, before 53c too) and, once the
phone has moved, around the place where the member was on the old picture (pinned: the phone put back 0.3 m aside, a stranger
within that room read as the member for one dip the camera could not see whole, nothing counted); a phone laid down turned so
far that the member is no longer within that room waits for them there (pinned: 1.5 m away, nothing more counted; after 2 s,
while the camera sees somebody it does not take, the foot says "Turn the phone back towards you." where it would say "The
camera can't see you.", false while they stand in view, and the coach says nothing, having no recorded line for it: the
re-check's Low; "Count this set myself" goes on by hand); a phone counts as standing 1.5 s after
it lies still and the body is then measured afresh, so a rep begun at once may be lost; the pick-up's first tenth of a second
is read; a phone moved without turning (slid along a shelf) is not seen by a gyroscope; a still phone whose gyroscope drifts 3
degrees a second or more would be called moving (his drifts 0.14); a phone with no gyroscope is checked only by its tilt
across a gap with no picture; his readings are from a desk, never a phone standing on a floor near someone jumping (§12.9).

**As built, back in place after a Pause (53d, 2026-11-29; the engine's bug hunt of that day, A1 to A5; `rulings/2026-11-29-53d.md`).**
Once a set has counted, a body outside the member's place is held as somebody else until it has stood 3 s in the place
(52d-i, Kd's ruled price against a stranger). Every Pause sends the member to the phone and back, so after Resume they stood
about 2 s in their place refused (measured on five proof sets: 1.8 to 2.1 s), a squat begun then was lost with no word, and the
screen said "The camera can't see you." from the first answer after Resume (the clock had run on while no answer was read).
**The lock decides exactly what it decided**; only what it says is new: `PersonFrame.waiting`, true where every body in the
picture is held and one of them, in this picture, stands in one of the person's places with its 3 s running (a hold kept from
an earlier picture does not count: it may stand where nobody now is). The screen (`LiveSet`), once the set has seen the person
ready, the first that holds: (1) somebody waiting in the place, "Stand still where you started." at the foot in the page's own dark,
silent; (2) somebody it does not take, seen in a row for less than 6 s (`WALK_BACK_MS`: 2 to 3 m at an easy walk and a turn,
then the place's 3 s), no line; (3) after that, the phone having moved, "Turn the phone back towards you."; (4) unseen 2 s, "The
camera can't see you.", said aloud as before. An answer more than a second after the one before (`PHONE_LIMITS.stopped`: a
Pause, the app away) starts the 2 s afresh. The answer in which the camera has had the person again for half a second in a row
(`HAD_MS`, 53h: one picture at the picture's edge is not the person back) after (1), (3), (4), "Hold still so the camera can
find you." or "Keep the phone still." is `back`, once for each wait, the line staying until then; the camera screen plays the
short "go" sound then, with Sound on: start now. "Keep the phone still." still wins over all of
these. **Four small faults with it:** Try the camera shows no form score beside a count made or changed by hand (Count this set
myself, or a rep put right in the box); the camera allowed or taken away in the phone's settings is read again when the app
comes back to the front and when an exercise is picked; Reset set silences the coach, in Try the camera and in the workout;
once the phone stands again, the new matcher is told the set has counted (`countedBefore`), so "Keep your chest up." is said
at the next rep that earns it, not one counted rep later. **Tested** (`onePerson.test.ts`, `phoneMoved.test.ts`,
`cameraLive.test.ts`, `screens/camera.test.tsx`, `screens/workoutCamera.test.tsx`): the worst thing first, the screen silent
while the member is truly gone or "Stand still" said for a stranger: with nobody in view the lost line and its voice 2 s after
the member was last seen, as before; with a stranger 1.2 m beside the place, 6 s after the stranger is first seen, and never
"Stand still" nor the "go" sound; after a Pause with nobody, 2 s after the first answer, not at it. A 10 s Pause, the member's
own standing picture walking back from twice their size to their own over 3 s: no lost line, nothing said, "Stand still where you
started." from the picture the place starts holding them to the one before it takes them (its 3 s), `back` in one answer, and all
three squats counted; the same with the phone standing 3 degrees otherwise after the Pause: no "Turn the phone back" while
walking back, and, put back so far that they stand 1.3 m off their place, it comes 6 s after they are first seen. No video in
Kd's folders holds a squat refused for its chest, so his own side-on set (`usual_v11`) is used with its second squat's upper
body turned 25 degrees further forward as deep as it goes: refused "Keep your chest up." with the phone never moved, and the
same after it was picked up, held 1.5 s and laid back. **Deliberate breaks**, each run red and put back: the gap rule taken out
(3 tests red); no walking-back time (3 red); the set's count not passed to the new matcher (the chest test red). **On the
phone** (Kd's, Exercise 1): the camera taken away for good and then allowed with the app open, Squat picked again opens the
camera at once; the walk back after a Pause is proved by the tests above only (a set that counts needs the phone standing).

**As set again by the mended tools (52e, 2026-11-29; the engine's bug hunt of that day, part C; `rulings/2026-11-29-52e.md`).**
Every tool that sets a number takes the middle of an even count as the mean of the two in the middle (two of them took the
upper one), "15 a second" takes the picture nearest each step (it ran 33, 67 and 100 ms apart), the lock and the turn are set
from each movement's own judged sets with no known wrong count, and a set whose person sets the numbers is tried with that
person left out under the replays and in the form proof whether or not the set itself sets any (the floor man's first set:
written on it, 2 of 3 under six replays, 1 under a passer-by at the bottom, each pinned, for 54). Numbers moved, kept by Kd: the squat's
knees 115 (116; room 4.99 degrees), hips alike 43 (41), knees caving inward at least -0.11 (-0.12; the camera file is version
3); the squat jump's knees 127 (128) and chest 66 (65); the lunge's legs split 27 (25); the hip thrust's back on the bench 47
(39) and shoulders stay 0.17 (0.15); the L-sit's thighs 74 (71), trunk 10 (9), knees 156 (155), elbows 166 (165), shoulders 20
(18). The lock (0.95 m, 1.35) and the turn (45) do not move. No proper squat set changes its count under any held replay, and
no other movement's video counts. Written for 54, each on its video: the L-sit timed 7.40 s on the phone's reading against the
laptop's 7.87 (the phone reads his knees 155.2 to 155.5 for 0.1 s); the Smith machine hip thrust 1 of 2 at 15 a second; the
barbell lunge 0 of 2 with his own videos left out (1 before); the floor view counts one more 8 cm jump (4 of 150, shown, not
held); the chair sit-and-stand (open) counts 1 at 15 a second and says "Go lower to count." once. Better: the feet-end sit-up 1
of 2 with him left out (0), the front-facing hip thrust the same on the phone, 6 of the 8 cm jumps on his floor squats counted
where 9 were, and every knee cave drawn just past its line now marked. **The length limit stays 0.15, kept by Kd:** read as
the engine refuses a picture's reading (`Reading.off`: a height above the foot seen in that picture, not above the
remembered floor) its rule says 0.10, but tried at 0.10 with the movements' numbers a proper squat set counted 3 of 5, a
proper lunge set 0 of 3 and a kettlebell swing counted a squat; at 0.15 each counts right.

**As tried, the graphics chip (53e, 2026-11-30; `rulings/2026-11-30-53e.md`).** Kd's phone read the laptop's own pictures of
every proof video (113 files) on its graphics chip, the full model asked for one person (the phone test's `--chips gpu`: 109 in 13
batches in 83 minutes on the charger, the other 4 in 51b-i's run), and each was judged under the squat, the squat jump, the lunge, the sit-up and the hip
thrust by what a person would be told, as the main chip's runs are (`phone-counts`). Its points sit a median 0.97 cm from the
laptop's (95th 5.61) where the main chip's sit 0.73 (5.38), and reps near a rule's line tip over both ways. Told worse than
on the main chip: the floor man's second set (`floor_phone_test 13.9-21.1 s`) counts 1 of 3 (the main chip 2), the Smith
machine hip thrust `hip_thrust_smith_1` 1 of 2 (2), `decline_sit_up_2` adds "Sit up higher to count." at 6.5 s, and the
kettlebell push press under the squat names depth where the laptop names the knees as why a dip did not count. Told better:
the second set of his floor squats (`usual_v04 9.8-17.5 s`) 2 of 2 (1), the barbell hip thrust as the laptop (the main chip
counts a thrust the laptop does not see), and Kd's first squat jack 2 under the squat jump (the laptop 3, the main chip 4; by
eye 0). His chair sit-and-stand (`usual_v08`) counts 0 where the laptop counts 1 (the main chip 1, after "Go lower to
count."); the lunge is the same on every video. So the camera stays on the main chip's 4 cores, by the gate Kd said "go" to;
the L-sit's clock and the squat's form marks were not judged on it, the counts having decided. The readings, the two-chip
judge and its test are kept outside git, on Kd's laptop only (exercise folder 1's `measured/53e-graphics-chip`), to judge
the graphics chip again with no phone. The engine hunt's B3 (hold a picture back while the model is busy) was measured on the main chip in 53f, next.

**As measured, the warm phone (53f, 2026-11-30; the engine hunt's B3).** The pose library's live mode keeps one picture
being read and one waiting, and a newer picture throws the waiting one away with no answer (tasks-core 1.0.0's `TaskInfo`: a
`FlowLimiterCalculator`, at most 1 in flight and 1 in its queue). The camera screen copied and turned every picture before
handing it over, so on a warm phone about half of them were copied for nothing. Since 53f a picture is held back, before it is
copied, while two are out (`Handover.kt`, `OUT_MOST` 2); one out 500 ms with no answer is taken as lost, so an answer that
never comes cannot stop the camera for good (checked on the laptop by `tools/check-kotlin.ps1 handover`, which plays the rule
against the library's live mode at 40 to 200 ms a reading). Holding back while one is out was not tried again: the model then
waits for the camera after each answer (53a: 11 a second on the graphics chip where it gives 20). Measured on Kd's moto g35 5G,
lying flat, the screen on, the camera's picture replaced inside the app by one still picture of a standing person from the
squat reference video (the camera itself still filming at its 20 a second), the copy's measuring switch kept outside git
(exercise folder 1's `measured/53f-warm-phone`):
- **Cool** (45 ms from a picture to its answer): the camera's 20 pictures a second are all answered, so nothing is thrown away
  either way. In one reading of the app's threads (`top`, `cool-readings.txt`), the copying thread took a tenth of one core.
- **Off the charger, 10 minutes each, cooling between** (at least 10 minutes, until the battery was no warmer than at the first
  run's start, at most 30): today's way 33.6 to 35.1 °C, the app 3.28 cores, 5% of the battery; the new way 33.6 to 35.4 °C, 3.45
  cores, 4%; today's way again 34.5 to 35.5 °C (its cooling stopped at 30 minutes, 0.9 °C warmer than the first start), 3.45
  cores, 5%; Android's thermal status 2 in every minute after the first. **Not cooler**: the two runs of today's way differ by
  more than the new way differs from either. The answers a second of these runs were lost (a log filter that kept only
  warnings), so they were measured next, side by side.
- **Warm (the battery 37.6 °C), on the cable, the two ways switched every 30 seconds for 8 minutes**, each switch's first 2
  seconds left out: today's way 10.9 answers a second (its slowest second 5), 20.0 pictures copied a second, 9 thrown away;
  the new way 11.4 (its slowest second 7), 11.4 copied, none thrown away and none lost; from a picture to its answer 132 ms in
  the middle against 136 (90 in 100 within 158 against 159). Each 30 seconds of the new way gave 10.9 to 11.6 a second, today's
  9.3 to 11.4. In the 57 seconds after the 8 minutes, the new way left on, it gave 10.7 a second and its slowest
  second was 5, as low as today's way (`ab.py side-by-side-camera.txt 1796035781` gives the 8 minutes; without the time, the
  whole log: 11.2 against 10.9). So the new way stays: no fewer answers, 9 copies a second saved, and the screen 4 ms later. A copy of the library on the laptop had said 50 ms or more; it is not used for that.
- Not measured: a phone whose camera films at 24 a second (Kd's films at 20), and the long run off the charger with its answers
  a second.

**As measured, the lag (53i, 2026-12-01 and 02; the camera hunt's A4; `rulings/2026-12-02-53i.md`).** Testers said the
camera lagged; Kd: *"poco phone lagged camera the lines lagged"* (the model not known). Since 53a the lines are drawn on the
very picture the model read, so they cannot trail that picture: what a person sees is the whole picture, lines and all,
trailing them. Measured on Kd's moto g35 5G (4 slow cores, `cpu_capacity` 377, and 4 fast, 1022 to 1024), on the cable, lying
flat, a squat from the proof's videos fed in place of the camera's pixels at 20 a second (the camera itself still filming),
the age of the picture on the screen read from the camera's own clock (its time source the phone's), the copy's measuring
switch kept outside git (exercise folder 1's `measured/53i-lag`, with its README):
- **Cool**: the camera's 20 pictures a second shown, each 104 ms after the camera took it. **After about 25 minutes** of camera
  the phone held every core at 768 MHz (Android's thermal status 2): 8.7 to 8.9 a second, each 265 ms old. That is the lag.
- **Handing over only once the model is free** (one out): hot 180 ms old but 7.3 a second; cool no younger and 13 a second
  (19.8 with two out). **Two cores** (a slower chip) 17.7 a second, 133 ms; **six** (Kd's four fast and two slow, as a phone of
  two fast cores and six slow is given four) 16.0, its slowest second 6; **the camera at 30 a second** (forced) 16.9, 130 ms;
  hot, the camera's speed made no difference. The sound made no difference to the script's stalls (100 to 500 ms about once a
  rep, up to 2 s with the set's box open, the same with the sound off) and the script's delay did not grow in 9 minutes.
- **Opening the camera** read the whole model file and built the model before the camera started: 1.5 s black the first time,
  0.65 to 0.9 s at each reopening cool, 1.6 to 1.7 s hot.

**Built (53i):** a picture is not handed over to wait while the camera will give a newer one before the model is free (the
quickest of the last 5 readings against the longest of the last 5 camera gaps, `Handover.kt`); the next model is made ahead
once none is in use, while the person rests, each opening still on a model of its own that read no other set's pictures,
and let go when the app is hidden or the phone is short of memory (`Ahead.kt`); the camera starts at once beside it; the model reads on the fast cores only (`cpu_capacity` at half the
strongest or more, 1 to 4; a phone that does not say keeps 4; `FastCores.kt`). Each is checked on the laptop
(`tools/check-kotlin.ps1 handover`, `fast-cores`, `ahead`). The brief's other two fixes were not built: a camera at 30 a
second refused a picture under 1000/24 ms after the last would have kept every second picture, 15 a second, and the script's
delay did not grow, the condition for dropping answers to it.

**As measured, after** (the same feed, old and new switched every 30 seconds; the first 4 seconds after each switch left
out): cool, the same within the spread (16.8 a second against 17.5, 112 ms against 110; at 30 a second, 19.8 to 21.1 against
21.8 to 21.9, 122 to 124 ms both). Hot, every core held at 768 MHz, younger and more in two pairs of three: 8.8 a second and
255 ms against 8.1 and 275, 9.7 and 229 against 7.4 and 283; the third, the new way's window as the cores were being held,
7.9 a second and 284 ms, older than both of the old way's. (The warm run's last minutes left no readings: its workout
ended.) The camera back after a 3-second Pause on the warm phone: its model ready 10 to 17 ms after the opening, the picture
shown after 0.72, 0.88, 1.30 and 1.66 s, all of it now the camera's own start (1.6 to 1.7 s before, hot, the model built in
it). Reopened at once (no rest in which to make one ahead), the camera and the model starting together: 0.47 to 0.68 s in 23
of 25 reopenings (1.0 s once, 1.3 s once as its cores were held); hot, 1.25 to 1.72 s (1.6 to 1.7 s before). The day's first opening
1.05 s.
- Not measured: a phone of two fast cores (none here; Kd's has four, so its count is unchanged), the model's own memory
  (three `dumpsys meminfo` readings, `mem-*.txt` beside the logs, were taken while Kd's phone swapped 0.3 to 0.8 GB and cannot
  part it out; the model file is 9,398,198 bytes), and the store's build (the measuring copies are the developers' builds,
  whose script is slower). The model kept ready is let go when the app is hidden or Android says the phone is short of
  memory (round one's H2), and none is made for a camera closed while the app is hidden (the re-check's N1). Not checkable on Kd's phone that day: a sentence going on
  after Home (B6) and the phone's own camera app taken in a set (C2), since Android closed the app within seconds of Home
  (92 MB free); "Hold still…" never stuck with the feet at the picture's edge (B12): the set-up took her and the set said
  "Keep your whole body in view.".

**As built, the squat's family (54a, 2026-12-01; `rulings/2026-12-01-54a.md`).** Kd's squat folder first: the prisoner
squat and the sumo squat on the squat's movement, the squat jump on its own, each a camera file of its research file's ten
common mistakes, every one checked by the camera or marked with why (`exercises/prisoner_squat.json`, `sumo_squat.json`,
`squat_jump.json`); the squat jack, a new kind of counting, is 54b. **What the camera checks:** on the prisoner squat, what the
squat checks, to the same line (knees caving inward, leaning too far forward); on the sumo squat, knees caving inward, its
lean not (round one: its own standard is a slight lean of 10 to 20 degrees, half the squat's, and a lean is read only side
on, where none of its three videos is filmed); `squatFamily.test.ts` holds every mistake two exercises of a movement check
to one reading and one line, and the squat's form proof already runs those checks on every good-form squat video, the four
prisoner squatters and the two sumo squatters among them. **What it does not, measured:**
the prisoner squat's elbows dropping forward: with the hands behind the head the 3D points put the elbows 0.22 to 0.30 of a
trunk nearer together than the picture does (the middle, on three of the four people; 0.40 to 0.47 in 95 pictures of 100),
past the 0.15 within which the engine takes a width from the picture, so it is read in 28 to 97 of 235 to 318 pictures; the
sumo squat's feet too narrow: on the picture alone the feet stand 1.9 to 2.9 times as wide as the shoulders in the sumo
videos and 0.7 to 1.6 times in the other squats facing the phone, but both sumo squatters stand half turned, where the
picture and the 3D points disagree on the shoulders' width by 0.24 to 0.35, so the engine reads their shoulders in no
picture; on the squat jump, knees caving inward (only the one jumper facing the phone reads it, on 1 rep, and the line set
without him marks his own proper rep), squatting too deep (the four jumpers bend their knees to 55 to 105 degrees, two
below the research file's 90 on proper jumps), the arm swing (the most the arms reach, which the form check does not read)
and soft landings (a joint's angle, which it does not read either). So the squat jump is counted and coached on nothing yet:
"the camera coaches" (the Library's level, the workout's "Live form check") is read from a camera file that checks at least
one mistake, never from having one (`coaches`). **The judge, made safe both ways:** a mistake is "made" only when it is
past its line at any turn of the body (a lean, or a gap closing below nothing, as before; a width that must be at least a
line above nothing never, when a turned body only shows it narrower). **Measured:** as filmed, the four prisoner squatters'
13 reps, the two sumo squatters' 6 and the four squat jumpers' 16 all count as by eye under their own files, no mistake is
marked and the coach, every check spoken, says nothing. Kd's squat folder's `squat3.mp4` (2026-11-20), never measured until
this job, counts 0 of its 3 squats: its camera tilts with each squat (the floor under him rises 29 pixels, 3.9 in 100 of
the picture, at each bottom, as far as his feet seem to) and it holds two cuts (8.87 and 17.53 s), so it is not kept, as a
moving camera's video is never judged.

**As built, every wait told (54a, 2026-12-01).** Kd, after his goblet squat took about 3 s to count again when he turned to
its other side: *"it should be said with the voice ... other wise they would think it is a fault"*. Measured first, on his
own turns between squats (his dull floor and his raised phone, played whole through the lock, the laptop's reading and the
phone's): the camera reads his standing again 0.1 to 0.3 s after he stands still facing the new way, and the lock never
refuses him; the 3 s on the phone was most likely the lock's own 3 s in the place (52d-i), whose line the screen showed
silently. Now, on the camera screen (`LiveSet`, `waitsForStill`): while the person sets up in their start position (every
condition of it held, the drive read: `MatchFrame.poised`) and not yet ready for a second (`SETTLE_MS`), and once
counting, between reps, in it and turned past 50 degrees (45 until 54g) from the way their standing was read for a second, the screen says "Hold still so the camera can find you." (the set-up's words, or the line
at the foot) and the coach says it once, not again within 10 s; their place holding them after a Pause, "Stand still where
you started." is said aloud as well as shown; and the short "go" sound plays the answer the camera can count, the first
ready included. A hold has no such wait. Played whole through the screen, his two turn videos, as filmed and twice as
slowly, say no wait and count every squat; a barbell deadlift seen as a squat, bent over the bar as it sets up, is told nothing: out of the
start position it is no wait, and the set-up's words stay (round one; first built, it was told to hold still). No proof
video holds such a wait (on every one a person in the start position is read ready within a second), so it is proven on her
own standing picture bounced 4 cm up and down for 3 s: "Hold still so the camera can find you." from a second in, once,
and "go" when it stops.

**As built, the squat jack (54b, 2026-12-02; `rulings/2026-12-02-54b.md`).** Kd's two squat-jack videos: each man jumps his
feet out into a wide squat and back in, standing up between jacks. Kd ruled that is how it is done and that his videos are
followed where the research file differs (it calls standing up a mistake, "Stay low"), so the camera file leaves that one
out and the coach never says "Stay low". Its own movement (`movements/squat-jack.json`), counted in a fast rhythm from the
hips' drop as the squat jump is, with a new reading, `spread`: how much wider the two feet's middles stand across the
picture at the bottom than at their narrowest before (since the rep before began, or since its lowest where it counted;
since the person last stood still; 2 s at most), against the body's size, read only where both feet show both ends and the
rep faced the phone past side on at its bottom (its middle turn there past 0.57 of the hips' line), since side on the
width points at the phone. "Feet go wide": at least 0.13 (Kd's 90 jack reps, as filmed and under the replays that set
numbers, read 0.17 at the least). "Hips stay off the floor": the hips drop no further than 0.59 of a leg (his deepest jack,
0.56; a man sitting down cross-legged, 0.82, was told "Keep your whole body in view." until it). The squat and the squat
jump read the same width as a backstop, "feet stay in line", at most 0.13, the squat jack's own line used as it is, so a
dip is one or the other and never both (the squat's people's furthest rep reads 0.04, the squat jump's 0.08). **Measured:**
his videos count 5 and 4 (the second played from 1.3 s: it opens on a jack begun before the video, and played whole his
standing came from one picture, which 8 pictures a second never take), with each man left out too, as filmed, under every
replay that must hold, and on the phone's own reading; every other movement counts 0 under the squat jack, filmed and
replayed, and is told nothing. Under the squat jump his jacks, counted 3 and 2 since 52c-i, count 0, and 0 on the phone (4
and 1 before); under the squat, his second jack slowed, counted 2 and 1, counts 0. One case is written: under the squat
jump, a passer-by hiding his feet from 4.1 to 4.5 s, as they come together before his third jack, the width reads 0.10 and
the jack counts as one squat jump (54). **What the camera checks:** nothing yet, so it counts the squat jack and does not
coach it: knees caving in reads on none of his 9 jacks; soft landings are a joint's angle; feet too narrow needs the
shoulders' width, unread; sinking too deep, his own jacks bend the knees to 61 to 98 degrees; the rest the picture cannot
show. The person lock stays as it was: every jack set stays inside its room (read at most 1.28 times as large or small,
his first jack with a passer-by hiding part of him), but the jacks never widen it (`LOCK_SETTERS`): set from them too, its
size room would be 1.40, at which the lock follows a man's reflection on the six-person barbell file, so the jacks' own
margin inside it is 0.07 (1.28 against 1.35), from one replay of one video: job 54's next squat-jack videos run
`lock-check` first. **Round one (the review of 54b):** the two feet's width alone counted one foot stepped out to the side
(a side-step squat), so a second reading, `outward`, asks each foot to move out to its own side from its own innermost
place in the same frames, the lesser of the two: "both feet jump out", at least 0.06 (his jacks' least, 0.08); one foot out
and the other still reads nothing. And side on, every proper jack was another movement with no word: a movement counted
only facing the phone (a rule asking the feet to go wide) now reads a person ready only facing it (the hips' line past 0.5
of itself, as its narrowest is read), and their start position held side on (`MatchFrame.sideOn`) is a wait the camera
screen shows and the coach says once from a second in, "Turn to face the phone." (`FACE_WORDS`; Kd's ruling of 2026-12-01,
every wait said aloud), as they set up and between reps. With no picture of its own, the set-up says where the phone goes with
no word of a picture (since 53l; "Step back until the camera sees all of you, head to feet." until then). **Its re-check:** a person read standing a little
turned (past 0.5) whose jacks never turned past side on (0.57) at the bottom still got no word; now, once a jack is another
movement only because its width went unread at a side-on bottom, they are told the same as they stand, until they face the
phone past 0.57 or a jack counts. Kd's second man, standing at 0.56 and opening to 0.65 to 0.73 at the bottom, never is.

**As built, the Smith machine split squat (54g, 2026-12-04; `rulings/2026-12-03-54g.md`).** The Smith Machine Split Squat of
Kd's Smith machines folder, on the lunge's movement ("the lunge's, staying split between reps", §12.8), a camera file of its
research file's 17 mistakes (three of them two each, as the Smith machine squat splits them: 20 in the camera's list), with
its how-to (voice lines version 9). Its reference video, the clip members are shown, is filmed facing the phone and half
turned (a man, 3 split squats on his right leg) and must be exact there (Kd, 2026-12-03). **The start position:** the lunge
stood ready on the mean of both knees within 20 degrees of straight, and the reference never did: between reps his back knee
stays bent, 123 to 132 degrees at each top, so it counted 0. A position may now read "most", the largest of the measures it
names, and the lunge stands ready on its straighter knee at the same 160 (the usual line, not fitted): standing tall, or in a
split stance. Its first top reads 164. **The numbers**, set from 9 people since the three split squats judged by eye set them
too: depth 0.26 and chest up 57 unchanged, knees bent 119 (was 120), legs split 26 (was 27: the side-on split squat man's
shins read 38.8 apart at the least as filmed, 36.6 under a replay that sets numbers, where the lunges' least was 44.7).
**Kept out:** the usual room put "legs split" at 17, and Kd's floor-phone squat, whose only rule against it is that one,
reads its shins 14.2 apart as filmed and 16.8 under the replays: a match rule now never sits nearer another movement's rep,
as filmed, that only it keeps out than its own furthest rep, half way between the two (`keptOut` in
`scripts/movementCheck.ts`; 26, and 26 or 30 with one person left out). No other movement's line moves. **Found on the way:**
Kd's plate lunge reference holds 4 lunges, the first begun in its first picture with soft knees (the front one 158), before
the camera has seen him stand: as filmed it counts 3, played 1.5 or 2 times as slowly or from a phone on the floor 4, the
step's landing standing still past 160. It is tested from 3.1 s, where he first stands tall, as a live set begins (Kd,
2026-12-04). **Measured:** each split squat judged by eye counts every rep with nothing marked and nothing said, as filmed,
under every replay that must hold and from a phone on the floor, with its person left out of the numbers too: the reference 3
of 3, the side-on man 3 of 3, the woman from behind 1 of 1, which a passer-by walking past hides, silently. The phone's own
reading counts, marks and says what the laptop's does on all three; Split Squat3, whose camera moves and hides his far leg,
is an open case under the lunge (0 of 2, on the laptop and the phone) and counts 0 under every other movement. Every lunge
counts as before under every replay that must hold (the kettlebell lunger slowed 2 of 3, as on master), and every other
movement 0. The lock's numbers do not move; the turn's, by its rule, goes from 45 to 50 (the kettlebell lunger's shaken set,
now counted whole, turns 31.2 between lunges), and the man who turns between his squat sets still counts 10, 3 and 8. **What
the camera checks:** the lunge's lean side on (47, the plate lunge's line, silent); none of the three split squat videos
stands side on enough at the bottom (the hips show 0.64 to 0.89 of their width), the reference among them, so there the
camera counts only. **What it does not check** (each on its page, with why in its file): the front foot under the bar, the
stance's length, a tightrope stance, weight on the back leg, pushing off the back foot, the front heel, the front knee caving
in (one split squat filmed from behind: no line from one person), the hips rising first, an arched back, the back knee
slamming, the safety stops and hooks, weight, rushing (the file's 2 to 3 seconds is a tempo: the whole of each proper rep
takes 1.2 to 2.1 s), a bounce, locked knees, breath, and switching legs without racking.

**As built, the Smith machine squat and hip thrust (54f, 2026-12-03; `rulings/2026-12-03-54f.md`).** Two of Kd's Smith
machines folder: the Smith Machine Squat on the squat's movement and the Smith Machine Hip Thrust on the hip thrust's, each a
camera file of its research file's mistakes (17 and 12), with its how-to (voice lines version 8). As in 54c each reference
video sets where the phone stands and must be exact (Kd, 2026-12-03): the squat's is filmed half turned (a man, 3 squats), the
hip thrust's facing her feet (a woman, 2 thrusts). **The squat** keeps the squat's rules and lines; of Kd's other Smith squats one, facing
the phone, counts its 2 by eye, one whose camera moves is reported, and one that starts at the bottom counts 0. From the reference's place the camera
counts only: half turned, the picture gives the knees' width in 6 of 458 frames and no side-on lean, so "knees caving in"
(front, the squat's -0.11) and "leaning too far forward" (side, 46, silent) say "unseen" there and nothing is marked.
**The hip thrust** is counted by the angle at both hips opening (a measure of its own, "both hips", the middle of the two
hips the picture gives), no longer the hips' height: facing the feet the picture does not give the hips' height for up to
half a second at the top of a thrust (the reference, played slower, lost a thrust), and from in front and above for more
than a second (the barbell man, reported until now), where the hips' angle breaks off for 0.1 s at most. A thrust counts
when the hips open 35 degrees from the seated start and past 147; "back on the bench" is set from the research file's level
trunk, 40 from upright (49 since 54m-i, "As built, the curls"; not fitted: from the front a level trunk reads 57.6 at the least on the picture, and fitted with the
reference left out it is 62 and refuses her). Of other movements' reps that reach the thrust's depth and hips open, the
furthest reads 34.5 (Kd standing up from a chair, the phone on the floor), and the least any moves its shoulders is 0.288,
past "shoulders stay" (0.21; a counted thrust 0.164 at the most): both rooms are held by a test. The reference ends two pictures early: at 8.27 s her video jumps to another take for two
pictures (her hips higher), which a phone's live picture never does and which, played slower, read as a half thrust told
"Push your hips higher to count."; cut there, it is a set to 8.2 s, after her second thrust. **Measured:** each reference
counts every rep with nothing marked and nothing said, as filmed, under every replay that must hold and from a phone on
the floor; the squat's loses one squat under a passer-by at the bottom, silent, as 54c's goblet squat does. Every judged hip
thrust (three people, 8 thrusts) counts each, with its person left out too, as filmed and under every held replay, a
passer-by at the bottom hiding at most the thrust it covers; the three Smith squats and the barbell hip thrust count 0 and say nothing under every other movement and
replay. The lock's and the turn's numbers do not move with the four new proper sets. The phone's own reading counts, marks and
says what the laptop's does on both references and on every judged Smith squat and hip thrust (129 of 133 proof videos the
same under the squat); the two reported videos whose pictures fail differ, each as written on it (the moving camera's Smith
squat, 3 on the phone and 2 on the laptop; the second Smith machine hip thrust, 2 and 1). **What the camera does not check**
(each on its page, with why in its file): the squat's safety stops, hooks, heels, rounded back, depth control, bounce, bar
on the neck, weight, locked knees, breath and leaning on the track; the hip thrust's arched back, feet and neck, pad, heels,
knees, bench height, momentum, weight and racking. Short of lockout is the count's own word.

**As built, the front raise and the overhead press (54d, 2026-12-03; `rulings/2026-12-02-54d.md`).** Kd's Weight-Plate
Front Raise and Weight-Plate Overhead Press, each a movement of its own (`front-raise`, `overhead-press`), counted from the
arms while the legs stay still, each a camera file of its research file's mistakes (seven and eight), with its how-to (voice
lines version 7; Kd, 2026-12-03, *"to count to count etc not needed"*: the new lines name the move and not the count). As
in 54c each reference video sets where the phone stands and must be exact: both are filmed side on, the front raise's woman
(2 raises) and the press's man (3 presses). A rep starts only from standing tall: the knees within 20 degrees of straight,
the trunk within 20 of upright and the hips at least 0.6 of a leg above the floor, so a person sitting on the floor is never
read as ready. **The front raise** counts once both upper arms pass 51 degrees from hanging, well short of shoulder height,
so every proper raise counts (Kd's read 71 to 96 as filmed). Past 117 degrees the rep is another movement (the research
file's "lifting too high"): eye level is 111 by Winter's body proportions, and a phone on the floor reads a raise higher (a
half-turned man's shoulder-height raise, 93.8 as filmed, reads 111.6), so the line is halfway from eye level to the press's
top, 123, and a rep between the two is neither. **The press** counts when the upper arms pass 123 degrees (straight arms above the head's top, from
the same proportions) and the elbows straighten past 131; a press stopped about halfway at the elbows is told "Straighten your arms
overhead.". The research file's "soft lockout", a few degrees short of straight, is not checked: Kd's people's fully extended
presses read 158 to 178 degrees at the elbow as filmed and 156 from the floor, so a line between would refuse proper presses.
"Arms overhead" is a match rule and says nothing: a front raise with bent arms is ready as a press, and "Press all the way up." would
be said to it; so a press stopped in front of the face is another movement, with no count and no word. In both a knee bending more
than 20 degrees (a push press, the research file's "leg drive", or a squat) makes the rep another movement, with no count
and no word, and so does a rep whose legs the picture loses. Each has one fitted line of its own that keeps strays out: the
front raise's hips stay within 0.07 of a leg, the press's hands level within 0.24 of a leg (the plate halo reads 0.34 or more).
**Measured:** each reference counts every rep with nothing marked and nothing said, as filmed, under every replay that must
hold and from a phone on the floor; the one rep either loses is under a passer-by at the bottom, whose legs hide that rep,
which is then another movement and silent, as 54c's goblet squat loses its hidden squat. The other plate videos (two half-turned
men raising, a half-turned woman and a man facing the phone pressing) count by eye; a kettlebell press and a barbell press,
never setting a number, count 3 each; every other proof video counts 0 and says nothing under both. The phone's own reading of
all six plate videos counts, marks and says what the laptop's does (127 of 130 proof videos the same on both). Two known
cases are written on their videos: with the man in the maroon top left out, the hips line falls to 0.06 and his own 0.064
drops a raise under the "uneven" replay; with the press's woman left out, the hands line falls to 0.17 and her 0.206 drops a
press under the chip's gap. From the floor every plate raise and press counts. **What the camera does
not check** (each "Not checked by the camera" on its page, with why in its file): leaning back and swinging, side on, as only one
person of each is filmed so; locked elbows in the raise; the press's soft lockout; shrugging; lowering too fast (a rep's lowering half is not timed
alone); bent wrists; a plate too heavy; the press's forward arc and flared elbows.

**As built, the weight-plate exercises (54c, 2026-12-02; `rulings/2026-12-02-54c.md`).** The three of Kd's Weight plates
folder that movements already proven count: the plate goblet squat on the squat's movement, the plate forward lunge on the
lunge's, the weighted sit-up on the sit-up's, each a camera file of its research file's eight mistakes, with its how-to
(voice lines version 6). Kd ruled that each exercise's reference video, the clip members are shown, sets where the phone
stands and must be exact, and that the other videos keep the count and the form check steady when the angle differs. All
three references are filmed side on: the goblet squat's woman (4 squats), the lunge's man (3 lunges, his second turning
too far to read its lean), the sit-up's woman, the plate held overhead at arm's length (2). **Measured:** each counts every
rep with nothing marked and nothing said, as filmed, under every replay that must hold, from a phone on the floor and on
the phone's own reading; the one rep any of them loses is the goblet squat's first, hidden by a passer-by at the bottom,
as that replay allows. Two goblet squats filmed facing the phone (`goblet_squat_plate_1` and `_2`, 2 each) were measured
for 54c: counted under the squat, 0 and silent under every other movement. **What the camera checks:** the goblet squat,
what the squat checks, to the squat's own lines (knees caving in facing the phone; leaning too far forward side on, which
the reference reads 35 to 38 degrees against the squat's 46). The plate drifting from the chest is not checked: the arms
are all the camera sees of it, and the squat's people hold theirs 11 to 102 degrees forward at the bottom. The lunge,
leaning too far forward, side on at its bottom, at most 47 degrees: the squat's research range, 45, moved by the camera's
own room (1.44). From the lunge's people alone the line rests on one woman, whose proper reverse lunges lean 25 to 28, and
without her is 18, which marks them; so the lean's line is the squat research file's 45 plus the camera's room, 46 to 47
whoever is left out. The lunge's own "chest up", which refuses the rep, is set from the squat's people too (`alsoFrom`): from
the lunge's people alone, with one of them left out, it fell inside the lean's line, and form-check's left-out runs now set
it as the proof does. The lean is marked and not spoken (no source gives a lunge's lean
as a number); past the lunge's own "chest up" (57), once the set has counted, the rep is told "Keep your chest up." In 315
runs of the good-form lunges (as filmed and under the 14 replays that must hold, each person left out too) nothing is
marked, told or said. Drawn onto the real lunges 2 degrees past the line, 12 of the 14 that read it are marked and still
counted; the barbell man, facing right and a little away, leaves the side-on view before he reads past 41, and stays
unmarked; 2 degrees short, none is marked; past "chest up", 6 are told it and 2 that the picture no longer reads side on
are silent. The front knee caving in is not checked (in a lunge the picture's width mixes with the step: a proper
kettlebell lunge reads 0.39 past standing), nor the step's length (the front shin is not read alone). The weighted sit-up
checks nothing yet, so the camera counts it and does not coach it: momentum and dropping back are speeds (proper sit-ups
rise in 0.5 to 1.4 s and lower in 0.6 to 1.3, against the research file's 2 to 3), and a plate held out is how three of
its four videos hold it, the reference among them, which Kd's ruling follows.

**As built, the how-to and encouragement (54a, 2026-12-01).** Kd: *"the coach should advice the user how to do the exercises
any way that is what a human coach would do"* · *"a human coach would also give encouragements"*, then *"yes add both"* to
the boundary that a correction is still said only for what the camera saw. **The how-to:** each camera file may hold `cue`,
its research file's own procedure in one or two short sentences with that source, said once while the first set of the exercise
the camera counts in a workout is set up (round one: the first set counted by hand, the second hears it; Try the camera's
every set), when nothing else is to be said: the squat "Feet
shoulder-width apart. Push your hips back and keep your chest up.", the prisoner squat "Hands behind your head, elbows wide.
Push your hips back, chest up.", the sumo squat "Take a wide stance, toes turned out. Keep your chest up as you sit down.",
the squat jump "Sink into a half squat, then jump straight up. Land softly with bent knees." An exercise with no camera file
has none yet. **Encouragement**, each only for what the camera saw (`Coach`): "Good form. Keep it up." after 3 counted reps
in a row in which every checked mistake the camera saw was done right, at least one seen (then 5 more), shown at the foot as
"Better." is; "Keep pushing. Stay strong." once a set, when a counted rep takes 1.5 times the middle of the set's first three
(measured on Kd's proper sets of 4 reps or more: each later rep 0.81 to 1.17 times it); "Set complete. Great form." at the
end of a set of 2 counted reps or more, every one so; a rep refused for a mistake, or one short ("Go lower to count.", a
quarter rep, the file's "counting" mistake), breaks a praise run and great form (round one). The count's lines outrank the push, the push praise; neither is said
on the rep that reaches the target, nor within the quiet after another line; an exercise whose form the camera does not
check (the squat jump) never hears praise or great form. The proof's coach check (`saidOf`) leaves the two that encourage
out, so that "nothing said" on a good-form video still means no correction and no reason; the coach's own tests hold each.
The squat's camera file is version 4. Voice lines version 3: the two waits, the four how-tos, the three encouragements,
14 wordings recorded by Kd.

An exercise that does not pass is published as "count by hand", never with a wrong camera
count. Kd tries one exercise of each kind of movement on the phone, about a dozen, never
each one. After launch the server sees, for each exercise, how often members changed the
camera's count or left the camera for "Count this set myself" (numbers of the finished set
only, inside the privacy ruling of 2026-10-18), and a weak exercise is switched to "count
by hand" with no new app version. The bar an exercise must reach is set from the first
movements' real numbers and written here then; until then it is not a number.

**As built, the line's two tools (54j, 2026-12-03; `rulings/2026-12-03-54j.md`).** **The video check.** Kd's videos are
what he can find: many are joined from several takes, some fade from one to the next, some are filmed by a hand or by a
camera that follows the person. A phone standing still films none of these, and earlier jobs found each by eye, one at a
time. `corepack pnpm --filter @app/movement video-check "<video or folder>"` now finds them before a video is measured
for an exercise: points.py `check` reads, for each measured frame, the room (the picture with the person's box, grown by
15% on every side, left out): how much it changed from the frame before and in how many of its patches (an 8 by 8 grid), how it
moved since the picture a second before, and how much it changed since. `scripts/videoCheck.ts` judges those numbers and
the body points into **another take** (the room changes all at once, five times its usual change around it, and either
most of its patches changed or six of the body's points jumped 10 cm farther in that one frame than in the frames either
side: a caption, a title or a screen recording's taskbar changes only the patches it covers, and the body does not
jump), **a fade** (over a second the room, lined up by the camera's move, becomes another), **a moving camera** (in a
second the room slides past 8 cm at the person, zooms past 4% or turns past 2 degrees; or, added up second by second, it
drifts past 3 cm, 5% or 2 degrees, the 3 cm twice the most a phone standing still reads, under a hand's slow drift; or
the person grows or shrinks past 15% in the picture), the feet outside the picture
and a room too plain to read (both told, never a fault), and **the clean part**, the longest stretch with no take, fade
or moving camera. A move is read only from 20 corners or more, a quarter of those followed, not bunched in one place: a
caption sliding over a plain white wall is no move (`squat_jump_3`), and a room too plain to read says so. A video an
exercise plays only in part is judged on that part, as its own video (`judgePart`). A folder named `final` is skipped, and
`measure-points --keep` refuses a clip from one: Kd's generated clips there show the member where to stand the phone and
never set a rule (his ruling of 2026-12-03). `measure-points` runs the check on every video it measures and says what it
found, and records the video's SHA-256 beside the measuring; `--keep` writes the check beside the kept body points
(`test/video-checks/<label>.json`, the signals rounded once, tied to the body-points file and the video by their
SHA-256), and `keep-video-checks` writes them for the files kept before. A check is written only for the very video
measured: the SHA-256 recorded, or, for a measuring made before that, the video measured again giving the kept file's
own body points (the model gives the very same numbers for the same pictures). `test/videoCheckVideos.test.ts` judges
every kept video: each cut, fade and moving camera seen by eye is found, each caption, taskbar and mirror seen by eye is
no take, each phone standing still seen by eye has no moving camera, and a video that sets numbers has nothing in the part
it plays, or its entry names each kind the check found there and says why it stands (`checked`). **The tests' video
counts.** `corepack pnpm --filter @app/movement video-counts` writes
`test/video-counts.json` from the video lists, and the tests read each size with `countOf`; how many reps count right
stays written by hand.

**As built, the proof keeps what it has read (54v, 2026-12-04; `rulings/2026-12-04-54v.md`).** Reading a video's body
(the lock, the possible-body check, the steady points and the measures: `scripts/bodyReading.ts`, 190 ms a reading,
measured on 140 readings of the proof videos as filmed and replayed; the job's handoff names the script)
is most of a proof's time, and every proof file, every measuring command and every run read the same videos and replays
again. Nothing about how a number is set changes, nor any engine file. **The numbers set once in a run:** `fit` remembers
what it set for the very same movement and videos (each video named by its body-points file's SHA-256 and the part played,
or by every number of its pictures), so a proof file that asks for the same folds again, as each `replayTable` call did,
gets them at once; on GitHub too. **Each reading kept on the laptop:** `scripts/keptReadings.ts` keeps it, packed (0.70 MB a
reading on average: 2,084 MB in 2,971 files after the commands below), under `packages/movement/node_modules/.cache/readings`, and uses it again only for the very same pictures (the
SHA-256 of every number of them, written one fixed way: Node's own serializer wrote the same pictures two ways) under the
very same body-reading code (every file `bodyReading.ts` loads, found by following its imports as TypeScript's own parser reads them, into @app/shared only to
`pose.ts`, which defines what it takes; the keeping file itself; Node's version; the format's number). Read back it costs
43 ms (8 to key it, 35 to read and unpack it, the same measure). Only the latest code's readings are kept, at most 4 GB (checked at a run's first write and every 500 after); 2.1 GB after the commands below. GitHub keeps nothing
(`CI` set); `MOVEMENT_KEEP=off` keeps nothing on the laptop; deleting the folder empties it. `test/keptReadings.test.ts`
holds the worst it could do: a kept reading refused once one number of one picture, the replay, its seed, the reps a
passer-by is placed at or one character of the code changes; every engine file the reading loads when it runs in the key;
and every proof video as filmed and every replay of the floor man's squat set read back number for number. **Measured on
the laptop** (`master` before; after, the first run, then again straight after; each passed as before, and lock-check,
turn-check and movement-check print every line as before): the split squat's proof 233 s, 163 s with nothing kept, 93 s;
the lunge's replays 448 s, 728 s with nothing kept, 281 s (`master` 568 s with the other folder's tests running, as they
were during that 728); the weight plates' proof 676, 480, 440 s; the walk-back with one person's proof 326, 245, 180 s;
lock-check 210, 146, 106 s; turn-check 174, 117, 122 s; movement-check lunge 111, 88, 83 s; movementKinds 417, 291,
212 s. Kept, the eight take 1,517 s against 2,595. A run with nothing kept pays about 38 ms a reading to key and keep it,
which first runs after a change to the body-reading code pay.

**As built, the calf raise (54h, 2026-12-04; `rulings/2026-12-04-54h.md`).** Kd's three calf raises, one movement
(`movements/calf-raise.json`, new) with three exercises on it, each a camera file of its research file's mistakes (12, 6 and 7)
and its how-to (voice lines version 10): the Smith Machine Standing Calf Raise, the Calf Raise and the Standing Dumbbell Calf
Raise, with the references Kd named (Smith-Machine Standing Calf Raise2, from behind and a little to his left; calf raise1,
side on; Standing Dumbbell Calf Raise1, from the front and a little turned). Nine people: seven judged by eye (2 to 4 calf
raises each), two whose camera moves, reported. **What a calf raise is to the camera.** Every point it rests on is a foot's,
the model's weakest: measured first, the hips' height over the floor fails on a step (the floor follows the heels hung
below the toes, at once, when they stand still 0.3 s), the model's 3D foot barely moves (a woman's heel 5.1 cm over its toes
on the picture, 1.9 in 3D), and the heel alone wanders 3 to 4 cm on a curl or a press. So three new measures, a foot's own
(`FOOT_MEASURES`, kept out of the engine's own limits): **the heels' lift** over their own toes (the drive), **the hips over
the toes**, and **the hips up the picture** (where the picture has them, the phone standing still); and two signs must agree:
the heels rise 0.05 of a leg or more ("Rise higher onto your toes to count." from three quarters of it), while the hips rise
up the picture 0.04 and over the toes 0.02 ("body rises", "body over the toes": unseen, another movement, silent), the knees
straight (a change of 20 degrees at most, read where the picture shows the knee: from the front the 3D model bends straight
legs to 135 to 145), the trunk within 20 of upright, the hips no higher than 0.14 over standing (a jump's rise 0.15 to 0.40)
and the stance held (0.2 of a trunk; a man turning round reads 0.35 to 0.40). **A movement told by its drive alone**
(`startPosition` "held all through the rep", in the movement's file): the knees stay straight from the heels' lowest to
their highest, so standing tall says nothing of where the rep is: it neither ends a rep nor stops one beginning (without it
the Smith reference counts 4 of its 2, each rise split at its top); after another movement or a rep the camera could not see,
where the person stood is forgotten and the next rep waits for them to stand still again (a man's own floor squats: he stood
up 5 cm higher on the picture, his foot points settled anew, and a rise measured from before the squat was a calf raise); and
the person stands only with the hips still on the picture too (standing up slowly, his heels were still while his hips rose).
**Facing the phone squarely** (within `FACING_HIDES_HEELS`, 30 degrees; 54h's review) each heel lies behind its own foot and
shin and the model guesses it: a drive on the heels' lift is not read there, nothing is counted and no rep is called short,
and the camera screen says "Turn a little to one side so the camera can see your heels." (`MatchFrame.heelsHidden`), as the
squat jack's says to face the phone; no recorded line says it, so the coach is silent. Measured, the middle 80 of every 100
frames: the dumbbell calf raise filmed straight from the front faces 18 to 20 degrees off, its reference, a little turned, 43
to 45, side on 82 to 86, and from behind, where the heel is the nearest point of the foot and seen rising, 116 to 151; no
video lies between 20 and 42, so a phone 30 to 40 degrees off is untried (54k-iv, a calf raise filmed about 35 degrees off
if one is found). A rep lost because the person turned to face the phone squarely says nothing of itself; the turn line
follows once it is over.
**The tools:** the reps on a foot's own drive are found from half of `MEASURING_FOOT` (0.04 of a leg, against the squat's
0.15), and the depth line is never under `FOOT_LEAST`, 0.05: while the straight-front video's hidden heels were read, a
quarter back from the shallowest rep gave 0.03, at which a rep starts within the 0.022 of a leg the heel rests above where it
first stood, and a barbell press rising 0.030 onto its toes was told to rise higher; read no longer, the people's shallowest
gives 0.055, rounded the forgiving way to 0.05. A how-to, spoken and never shown, may run to 110 characters (`SPOKEN_MOST`;
every other voice line and every sentence the screen shows stays within 80, `SHOWN_MOST`, since the screen shows the first
wording of some): Kd's three are 94 to 99, 6.1 to 6.5 s as recorded, and the phone gives a clip 9 s before it frees the
voice (`LONGEST_CLIP_MS`, 8 s before). The lock (0.95 m, 1.35) and the turn (50 degrees) do not
move: the calf raise is held inside both and widens neither (its sets 0.11 m and 1.06 times at most; from straight behind at
15 pictures a second its facing wobbles 46 degrees, which set from it would have made the turn 70). **Measured:** as filmed
every judged calf raise counts by eye, the three references exactly, and the coach says only the count; under every replay
that must hold and from a phone on the floor the references count exactly but one case, and every other movement Kd's
folders hold counts 0 and is told nothing, with every person's numbers and with each left out, but one; the phone's own
reading counts and says what the laptop does on all nine. **Written in plain sight, each on its video:** the Smith reference
with pictures dropped unevenly counts 3 (its first picture already rises, which a live set never does; played from where his
heels are first down, 2.75 or 3.5 s, it loses one of its two under other replays instead); the dumbbell calf raise filmed
straight from the front counts 0 of 2, told only to turn a little (its heels, hidden behind its feet, read 0.042 to 0.048
rising, under the line, until they were not read there), where its reference, a little turned, counts 4 of 4; under the
overhead press, the Smith reference done twice as slowly, his hands at the bar at the top of the picture all through and his
elbows guessed at its edge, reads as a press that reached overhead with bent arms and is told "Straighten your arms
overhead." (`told`, under the press; never counted); the Smith calf raise from behind and to his
left, done twice as slowly, 1 of 2; the one from straight behind, farther and with himself left out, 1 of 2; and a man turning
round on his own video, done twice as slowly, rises 4 cm onto his toes and is told to rise higher (`told`, under the calf
raise; never counted). **Tried and not kept, each measured:** the hips' height or their place on the picture as the drive (the
floor, and the camera's drift); a stillness of 1 cm for the heels (the Smith reference counted 1); a standing kept whole within
its shake (with the camera's drift the fit set the hips' rise at -0.16); the heels' resting place after each counted rep as the
new start (the dumbbell reference's second calf raise read short). **What the camera does not check** (each on its page, with
why in its file): bouncing and rushing (speeds: proper calf raises take 0.76 to 3.7 s, the files' tempo 3 to 5), the knees
locked, the ankles rolling, a lean under 20 degrees (no source gives a line; proper ones lean 0.5 to 7.4), the bar on the neck,
the step, the weight, the breath and racking. Short reps are the count's own rule and a bent knee another movement's, so the
camera counts the three and coaches none yet. The Library's Standing Dumbbell Calf Raise opens its camera, and its page
shows the camera file's seven mistakes, in its order (§13.3's one list; 54h's review); the other two are in Try the camera
until the Library holds them.

**As built, the squats with a weight (54k-i, 2026-12-08; `rulings/2026-12-08-54k-i.md`).** Kd's eight folders of squats with a
barbell, kettlebells or a pipe (§12.8 "The families"), each a twin of the squat on its movement and a camera file of its
research file's every mistake, checked by the camera or marked with why (`exercises/barbell_back_squat.json`,
`barbell_front_squat`, `kettlebell_front_squat`, `kettlebell_goblet_squat`, `barbell_zercher_squat`, `pvc_front_squat`,
`barbell_overhead_squat`, `pvc_overhead_squat`), with its how-to (voice lines version 11, Kd's recording). The squat's numbers
and lines do not move. **The videos:** 30 in his folders, 4 kept before; 26 measured, each counted by eye from pictures 3 a
second and the person followed by the model in every picture `measure-points` drew. Reported, never judged, as a moving
camera's video is: the back squat's clip source, `Barbell Back Squat1` (its camera slides up to 33 cm a second through each
squat; 0 of 2), a Zercher squat of two takes and a fade, two overhead squats (a moving camera; three takes of two people) and
the two fresh videos of 52a. **Where each phone stands**, proven hardest: each reference video, its clip's source; for the
back squat `Barbell Back Squat2` (half turned, a still camera) and for the kettlebell front squat `Kettlebell Front Squat1`
(facing the phone), its clip source holding no whole squat (it starts at the bottom and jumps, at 4.2 s, from his last bottom
to him standing with the bells down: played to there, it counts 0 and says nothing under every replay). Played from where the
person first stands, as a live set begins (the camera counts nothing and says "Hold still so the camera can find you." until
it has seen them stand still, 54a), as the plate lunge's reference is (Kd, 2026-12-04): the overhead squat's reference from
2.15 s and a PVC front squat from 1.75 s (each begins at the bottom of a squat and stands under a second before the first:
played whole, 2 of 3); a side-on PVC overhead squat from 2.2 s (he stands under 0.7 s before
his first squat, a play button over his legs for most of it); an overhead squat to 9.4 s (its fourth squat still rising as the video ends). **Measured:** each judged
video, 22, counts by eye as filmed under its own file, nothing marked, the coach saying only the count and praise; every other
movement counts 0 on all 30 and says nothing; each reference counts every squat under every replay that must hold, a passer-by
hiding at most one, and from a phone on the floor, but the Zercher squat's (0 of 4, each told "Keep your whole body in
view."): its knees fold to 47 degrees, the deepest of the eight, and through each bottom the redraw's picture and the
hip-height phone's 3D points it keeps put the hips more than 0.15 of a leg apart for 0.8 s, as the barbell front squat's last
(52a-ii-b-ii-a); the floor view is shown, not held. The lock (0.95 m, 1.35, from 1,105 sets) and the turn (50, from 1,224) do
not move. **What the camera checks:** on each, what the squat checks, to its lines (knees caving inward, facing the phone or
half turned; leaning too far forward, side on, silent), read where the place shows it: from the goblet squat's reference, side
on, the lean; from the kettlebell front squat's, facing the phone, the knees; from the PVC overhead squat's, half turned,
neither. **What it does not, measured (each on its page):** the front rack's elbows dropping (the upper arm points at the phone:
proper racks read 18 to 92 degrees from hanging standing, 0.5 to 69 at the bottom, on five videos), the kettlebell rack's elbows
flaring (10 to 64 on three people), the goblet's bell drifting (the one side-on goblet squatter's arms 33 to 44 at the bottom),
the Zercher's elbows and a lean back at the top, the overhead bar drifting forward (side on, the overhead arm given by the
picture in 28 of 166 pictures), the elbows bending overhead (proper reps 148 to 180 from the front, and no line can be set from
the squat's people, none holding the arms overhead), a narrow grip (the hands' width given in 0 to 15 of 150 pictures), a
shift to one side; heels, the back's shape, the wrists, the head, the breath and the weight, as for the squat. **The lunge's
"legs split" moves from 26 to 29** by its own rule (`keptOut`): a half-turned PVC front squat's shins read 19.5 degrees apart as
filmed, nearer a split stance than the floor man's squat (14.2), and the line sits half way to the split squats' narrowest
(36.61); its two camera files are raised (the plate lunge 3, the Smith machine split squat 2), and every lunge and split squat
counts as before. **Written in plain sight, each on its video:** a kettlebell goblet squat whose man is back up only in its last
pictures, with pictures dropped unevenly, 0 of 1; and **the low camera**, `pvc overhead squat6`, a man on a platform filmed from
near the floor, 1 of his 5 squats counted: the model guesses his right foot's toe point up to 21 cm from where it first stood and its
heel up to 14 cm (as 54w measured them on every picture; 27 and 12 cm were written here first), so "feet stay in place" reads his planted feet 8.5 to 12.1 cm moved (its line 0.07). **Tried and not kept, each measured,
for 54w (exercise folder 1's `reviews/54k-i-feet` keeps the three matchers):** setting the squat's numbers with him among the people
put that line at 0.17 ("chest up" 54, "knees and hips together" -54), and under the replays that must hold a kettlebell snatch
(farther) and two squat jumps (shaky; twice as slow) were counted; reading each foot only while its own knee is within 30 degrees
of straight counted his 5, but a squat jack drawn landing wide and a foot drawn stepping 12 cm in a rep counted too; a foot moved
only as far as its heel and toes moved alike (a foot is rigid) counted his 5 and kept every drawn case out, but the squat's own
people then read their feet so still that `movement-check` set "feet stay in place" at 0.04, which refuses two proper squats of
the floor man's first set and an overhead squat: 54w reads the feet one way in the measuring run and the counter, and tries the
Zercher squat's deep bottoms from a floor phone.
Try the camera has the seven new squats; the Library's Kettlebell Goblet Squat opens its own camera file, and its page shows that
file's ten mistakes, in its order (§13.3's one list). **The phone's own reading** (the 26 new videos on Kd's phone, 21 minutes, kept in `test/phone-points`): every one of the 30 counts
and says under the squat what the laptop's does (163 proof videos, 159 the same, the 4 others the cases written before).

**As built, a low phone's foot points (54w, 2026-12-08; `rulings/2026-12-08-54w.md`).** 54k-i's low camera, `pvc overhead
squat6` (a man on a platform filmed from near the floor), counted 1 of his 5 proper squats. **Measured first, picture by
picture:** as his shins fold over his feet at each bottom the pose model guesses his right foot, the shoes in plain view and
planted: its length on the picture falls to 0.47 of what it was standing, its toe point up to 21 cm from where it stood
before his first squat and its heel 14, as the model gave them, read on every picture; and 0.2 to 0.33 s after his second squat is back up it throws both his feet about 10 cm apart for a fifth of a
second, while five pictures drawn from 5.6 to 6.2 s show them planted. Read as given, the first made four squats another
movement ("feet stay in place"), the second the fourth. **Three rules in the matcher, every movement's; the squat's numbers set
again by its own tool:** while a foot's own knee is bent to 90 degrees or deeper, its inner angle 90 or less (`SHIN_OVER_FOOT`, the middle of a half squat's
80 to 100, which folds the shin over the foot) it is read only as far as it moved whole, its heel and toes taken along their
mean move, the lesser, less how far they parted beyond the model's own play between them (`FOOT_ENDS_AGREE`, 3 cm: a foot does
not stretch); less bent, as before, since there the parting of a foot's ends is all the reading has of a kettlebell snatch's
dip (its knees at 102 degrees, its one foot seen) and of a squat jump done twice as slowly, each of which every other rule of
the squat lets through (read whole everywhere, both were counted under the replays that must hold); inside the rep each
picture's reading is the middle of the last break (0.2 s: a reading held for less than a break decides nothing, as a part
hidden for less than one does not; on the phone's own reading the floor man's right foot was thrown 6.2 cm for two pictures
as he stood up from a raised-phone squat, where the laptop's read 2.3); and once back up the feet are the middle, over the
moment after (0.4 s), of how far every foot the camera reads moved, both where both are read (one foot moving as the rep ends
is a step or a turn towards the phone, and the rep was done), the one seen where only one is (a foot still out once the person
stands is feet that shifted; from a floor phone it is often the first place they show, the shins having hidden them until
then), counted only as far as it had already moved as the person came back up (the furthest the rep read over the last break:
round one found a member who walks to the phone as they stand from their last squat, side on with the far foot hidden, had
that squat refused; a 15 cm step begun from 0.1 s before back up to 0.1 s after, or 30 cm from back up, now leaves every squat
of the floor man's side-on and half-turned floor sets counted). Before, the moment after was read picture by picture and only with both feet seen. `movement-check` rounds the feet's
travel to half a centimetre, as a foot's own drive (54h): rounded towards the reps by a whole one, the room beyond the furthest
rep lost most of itself. **"Feet stay in place" 0.06** (0.07), from the same nine people as filmed and under every replay that
sets numbers, 430 reps (the furthest 0.0465, the floor man's dull-floor set with pictures dropped unevenly; the middle of the people's middles 0.0141; 0.0627 rounded towards the reps). **Measured:** the low camera counts 5 of 5 as filmed, nothing marked, its feet read 1.9 to 3.3 cm
moved, and 5 of 5 on the phone's own reading (1.9 to 4.3); under shaky points, the chip's gap and the squats done faster, 3, 4 and 4 of 5,
each squat lost to "feet stay down" (his feet read up to 4.0 cm off the floor as filmed, at the 4 cm line the jumps hold),
written open on the video as on the floor man's first set. The floor man's first set counts 3 of 3 also with his own videos
left out (2 before; its `leftOutOpen` closed), and under every held replay as many with him left out as with everyone (one
fewer under ten of them before). Every other squat set as before, as filmed and under every held replay; every other movement
0 with every set of numbers, as filmed and under every held replay; every jump test as before. **The worst thing first**
(`lowPhoneFeet.test.ts`): on seven sets (the low camera; the floor man's three floor sets and his raised pair; a woman side on
and a man facing the phone from hip height), every foot the camera reads there, one or both, apart or one way, 8 and 12 cm
across the picture at the body's standing size: feet that shift out on the way down and are still out once back up are another
movement in every drawn squat, nothing said (today's matcher counted one, the facing floor set's right foot at 8 cm); both
feet thrown 10 cm apart for 0.15 s just after each squat refuse none (today's refused such a throw of 0.1 s on four of the
seven sets). **Limits, in plain sight (pinned):** a foot moved out and back only while the camera guesses at it, at a bottom
with the shin over it, is not seen moving: of the same grid so drawn, five count a squat (the low camera's right foot at 8 cm,
2 squats; the floor man's half-turned near foot, its heel and toes parting 7 to 14 cm at each bottom, 3 at 8 cm and 2 at 12;
his side-on near foot and his facing set's right foot at 8 cm, 1 each), where today's matcher counts two (his facing set's
right foot and his raised pair's left, 8 cm, one squat each); a far foot hidden behind the near one side on (its heel and
toes used in 0 to 10 pictures of 100 on three of the sets) is never seen to move, as before. His sit-and-stand on a chair
(open, 54) counts 0 as filmed since its feet read 6.8 cm moved (1 before), and 0 under every held replay but 15 a second (1).
**The floor view's Zercher squat (0 of 4) is the redraw's, not the counter's:** as filmed its hips' height is given in every
one of its 152 pictures with a knee at 90 degrees or deeper; redrawn from the floor, in 20 of 159 (the picture and the
hip-height phone's 3D points it keeps 0.15 to 0.22 of a leg apart); the low camera, its knees down to about 20 degrees, in all
162. The low camera is marked filmed from the floor, so the floor view does not redraw it again. Through the floor view, shown
only, more of the floor man's raised squats count with the floor's wander (8 to 10 of 10 with each floor set left out, 7 to 9
before; 9 at 12.6 to 14.5 degrees with all five, 8 before), and from his dull floor's first set alone it would pass, the others
not: it stays shown, never held. The thirteen camera files on the squat's movement are raised one version.

**As built, the overhead presses (54k-ii, 2026-12-09; `rulings/2026-12-08-54k-ii.md`).** Kd's five folders of presses are three
exercises (his "a": each "strict" folder is the same exercise as its partner, as its research file says), each a camera file of
its research files' every mistake (`exercises/barbell_overhead_press.json` 9, `kettlebell_overhead_press.json` 11,
`dumbbell_shoulder_press.json` 12) with its how-to (voice lines version 12), on the press's movement with 54d's plate press
(version 2). **The videos:** 17 in his folders, 2 kept by 54d; 15 measured, one of two takes side by side cut into its two halves on
the laptop (never kept), and four of his 54s folders measured as other movements (three barbell push presses, a push jerk). Two
cut at the hips with a moving camera are reported, never judged; a kettlebell press cut above the knees is never read standing and
counts 0. Five that open with the weight overhead or mid-press are played from where the weight first rests at the start, as a live
set begins (Kd, 2026-12-08, of 54k-i's). **The press mended, measured first:** as 54d left it, Kd's barbell push press filmed facing
the phone counted 2 of 2, his barbell strict presses side on counted 0, and a half-turned man in a rack lost his presses at the top.
- **A push press dips its knees before the arms rise**: on 12 dips (his push presses, the push jerk and two kettlebell presses driven
  from the legs) the knees are bent deepest 0 to 0.33 s before the arms pass half way to a rep, where the rep begins. "Legs still"
  now reads the half second before each rep too (`before`, 500 ms, a change over the whole rep only; never from before the person
  was first found standing still, nor from before the legs' last still moment, 0.2 s within 3 degrees: round one, a member who
  shuffled their feet, stood still and pressed had that press refused), the middle over 0.1 s (at 8 pictures a second the middle of a 0.2 s break read the facing push
  press's first dip 7.1 degrees, 14.5 as filmed; at 30 a second it is still the middle of three, so one picture's throw decides
  nothing); knees unseen there longer than a break leave the rule unseen (a passer-by hid that dip, and it counted). Its line is
  set from the people, **10 degrees** (furthest proper press 8.76; 54d's 20, set by hand from the squat's quarter squat, let the
  facing push press through, its knees bending towards the phone read 14.5 and 19.5 on the picture; side on 36 to 52, the push
  jerk 37 to 40, Kd's one-bell kettlebell press 19 to 32).
- **A joint's resting angle carried** (every movement with a change rule): a watched angle a still moment did not read is taken
  from where the same person last stood still, never a height and never across a turn: the rack man's right knee was read while
  he stood still and only his left once he pressed, and "legs still" read neither.
- **The arms read in 3D where the picture refuses them** (`drive.read` "either", the press alone): at the top the rack man's arms
  and his 3D points disagreed by more than 30 degrees for 1.3 s. A rep begins and comes back only on the picture's reading (or by
  standing still again), and where the person stands is read in 3D only while every condition of standing ready is read: read in
  3D at the top, the side-on woman's first lowering from overhead counted a press, her near hand hidden.
- **The elbows at the chest checked where seen** (`seen` "when-seen" on a ready condition): side on, a barbell's plate hides the
  near hand. **The press's own stillness** (`still`, 8 degrees; a height's is never more than 0.3 of a leg): proper pressers' arms move 0.1 to 7.1 degrees in their stillest
  0.2 s at the chest (26 rests), and the shared 3 refused the first press of three of them.
- "Arms straight" stays **131** by hand (from the people 119, and there a kettlebell halo's bent arms, 112, and the Smith calf raise's
  hands at its bar, 113, would be told to straighten them; proper lockouts read 134.3 to 177.7, 29 presses); "hands level"
  **0.28**, over the whole rep (over its upper half a kettlebell halo's hands read level and it was told).
**Measured:** as filmed every press set counts by eye, nothing marked, the coach saying only the count and praise, but three written
on their videos (the rack man's first take, his right hand misread 0.4 to 0.66 of a leg low behind a plate for four pictures, 1 of
2; his second, a caption over his thighs, 0 of 1; a man side on from behind whose knees straighten 11 degrees as he presses, the
small push from the legs his research file asks not to make, 1 of 2). Every push press, the push jerk, the kettlebell press driven
from a dip and both halos count 0 under the press and are told nothing, with every person's numbers and with each left out; every
other movement too. Under every replay that must hold the 29 judged sets count by eye but two rows written on their videos: the
facing push press at 8 pictures a second (its first dip read 7.6, under the line: 1 of 2 refused) and a facing dumbbell take with
pictures dropped unevenly (never still at the start, 0 of 1); from a phone on the floor (shown) every one counts. The small model's
gap (the app does not use it) loses most presses to "legs still". Under the squat two push presses' dips, quarter squats, are told
"Go lower to count." (`told`, as the kettlebell push press's). **What the camera checks:** leg drive, by "legs still". **What it
does not, measured or seen (each on its page):** leaning back (the camera's lean of the trunk has no direction, and side on a lean
forward at the top would be marked as one, round one; proper presses lean up to 6.7 degrees, the strict press's research file asks
under about 5 to 10), flared elbows (Kd's own proper dumbbell presses press with the elbows out), the soft lockout, the weight's path, the
grip, the head, shrugging, the wrists, dropping, rushing, the weight and the core. The kettlebell press counts both arms together,
never one arm (no video of one). Try the camera has the three new presses (seen on Kd's phone in its own shape, an opened fold, a
small phone and the largest text; the Barbell Overhead Press's camera opens and plays its how-to). Under the calf raise two
pressers coming up onto their toes at lockout are told "Rise higher onto your toes to count." under one replay each (`told`), and
a rack take is played to 11.7 s, where its last press begins, cut off by the video's end. **The phone's own reading** (the 20 new
videos on Kd's phone, 11 minutes, kept in `test/phone-points`): every press video counts, marks and says under the press what the
laptop does but the rack's first take, whose hand the phone misreads behind the plate at his first press too (0 of 2 there, each
another movement, silent); under the squat a push press's dip is told "Go lower to count." on both, by the squat's depth on the
laptop and its knees on the phone (`phoneOpen`).

**As built, the lunges and the step-up (54k-iii, 2026-12-09; `rulings/2026-12-09-54k-iii.md`).** Kd's four folders: three lunges
on the lunge's movement and the dumbbell step-up, a movement of its own (`movements/step-up.json`), each a camera file of its
research file's every mistake with its how-to (voice lines version 13). **The lunges** (`exercises/kettlebell_forward_lunge.json` 10,
`barbell_forward_lunge.json` 7, `dumbbell_reverse_lunge.json` 9): every video of their folders was the lunge's since 52c-i, so no
video is new and no lunge number moves; each checks leaning too far forward side on, on the plate lunge's reading and line (47,
silent; past "chest up" told "Keep your chest up."), and marks every other mistake with why (the step's length and the front knee
as the plate lunge's; the kettlebell's bell drifting, the arms holding the bell at the chest or two at the sides on Kd's three
videos; the reverse lunge's step too long and back heel). Their references, each its clip's source: Kettlebell Forward Lunge1, Barbell
Forward Lunge2's second take, Dumbbell Reverse Lunge.mp4. Measured on Kd's two moving-camera barbell lunge parts, which 54j left
setting numbers until this job: without them only "knees bent" moves (119 to 110; the shallowest lunge, 103.84 degrees, is
theirs), a joint's own angle, which a camera sliding along beside a person does not change, so they keep setting numbers.
**The step-up.** Two women (Dumbbell Step-Up1, the clip's source, and Step-Up2; the old copy's Dumbbell Step-Up.mp4 is mostly a
one-arm dumbbell row and stays another movement), 2 step-ups each by eye, both side on. Measured first (`reviews/54k-iii` in exercise
folder 1, outside git): the hips rise up the picture by about the box's own height, 0.37 to 0.46 of a leg on a box standing the
working ankle 0.31 above the other, 0.50 to 0.55 on a bench at 0.45 to 0.51; the start position is one foot up on the box, and a woman
may keep it there between step-ups or put it down. **The movement:** the drive is the hips' place on the picture (54h's measure) rising;
**the start position**, every condition its own line, none fitted: one ankle at least 0.15 of a leg above the other (half the lower
box), the thigh on the box raised 30 degrees more than the other (on the lowest box a thigh rises about 45; the women 44 and more),
the straighter knee within 45 degrees of straight (the women 141 at the least), the trunk within 20 of upright, the hips 0.6 of a leg
above the floor. The knee's and the thigh's were added for two traps found on the way: a facing squat's bottom reads the ankles 0.18
of a leg apart (its straighter knee 121 at most), a kettlebell push press's dip 0.19 to 0.24 apart with one knee at 137 (its thighs 5
to 16 apart), and standing up from either was a step-up. **All the way up** is a new reading, a share (`share` in the movement's
file): the rise as a share of how far apart the ankles stood in the start position, read where the rise is read (the picture's
reading where it gives one, else the 3D reading; round one found the smaller of the two let a climb half way up count, the second
woman's box reading in 3D at 0.53 to 0.89 of the picture's), so a low step and a high bench are each all the way up at 1; the line
is three quarters of 1, the share every count line takes of its shallowest rep (the women's shallowest 0.87; fitted from the two it
would be 0.65, and 0.65 to 0.97 with one left out); "Stand all the way up on
the box to count." from three quarters of that. "Depth" 0.11, the least that allows on the lowest box, is the line a rep starts at (half
of it) and comes back by. At the top the trunk within 20 degrees of upright ("chest up"), and the feet within a metre of where they
stood, where the camera sees them ("feet stay by the box"; a trailing foot moved 0.62 m at most; a walk to the phone and back further).
With two women no line is fitted (each from one woman: chest up 2 to 5 degrees, the feet 0.44 to 0.68 m), so each rests on its stated
reason and the women's readings are written beside it. **The matcher, for this drive alone:** a drive on the hips' place on the
picture waits for no floor line (54h's measure stands on none: the reference woman stood still in her start position from 1.03 to
1.67 s read off the floor line in every picture, and her first step-up was never begun); and a movement whose start position is
"left as the rep begins" begins a rep only within half a second of the person being in it (Kd's own `usual_v12`: a knee on a chair read
as a foot up on a box, and seconds later his walk towards the raised phone, played 1.5 or 2 times as slowly, was a step-up lost from
view, told "Keep your whole body in view."). The calf raise's "held all through the rep" was tried first and not kept: a foot put back
on the box between step-ups lifted the hips past the line a rep starts at under three replays, that small "rep" was another movement,
the start position was forgotten and the next step-up lost. **Which leg is not told:** the pose model swaps the second woman's legs
from picture to picture while she stands split (her ankles' places on the picture change sides at 0.1, 0.5, 0.7, 3.0, 3.2 and 3.4 s), so
the step-up is counted as plain reps. **Measured:** both women count 2 of 2 as filmed, with each left out, under every replay that must
hold and every replay shown (the floor view included), nothing said; every other video of Kd's folders counts 0 under the step-up and
is told nothing, as filmed, under every held replay and with every set of numbers; each lunge set counts by eye under each of the three
lunge files, nothing marked or said; the four references count every rep under every held replay and from a phone on the floor (none
lost); the phone's own reading of every lunge and step-up video counts, marks and says what the laptop's does. The lock (0.95 m,
1.35) and the turn (50) do not move: the step-up is held inside the lock's room (its sets 0.37 m and 1.07 times at most) and never
widens it; the turn's furthest set is still 31.2 degrees (1,426 sets). **What the step-up's camera file does not check** (each on its
page, with why): pushing off the trailing leg, a box too high, leaning forward (a "slight hinge" gives no line, and two women set
none), the knee caving in (both videos side on), part of the foot on the box, dropping down quickly (the women lower in under a
second; the file's 2 to 3 seconds is a tempo), the dumbbells swinging, the hips shifting: the camera counts it and coaches none yet.
Try the camera has the four.

**As built, the hip thrusts and the decline sit-up (54k-iv, 2026-12-09; `rulings/2026-12-09-54k-iv.md`).** Kd's three folders, each an
exercise on a movement already proven, each a camera file of its research file's every mistake with its how-to (voice lines version
14, Kd's recording): the Barbell Hip Thrust and the Dumbbell Hip Thrust on the hip thrust's movement (`exercises/barbell_hip_thrust.json`
7, `dumbbell_hip_thrust.json` 7), the Decline Sit-Up on the sit-up's (`exercises/decline_sit_up.json` 14). Every video of their folders
was measured in 52c-ii, and all but the second decline video judged since, so no video is new and no movement or number moves. Their references, each its clip's
source: Barbell Hip Thrust.mp4 (from in front of his feet and above, 3 thrusts), dumbbell Hip Thrust.mp4 (side on, 3) and decline sit
up1.mp4 (side on, played from where he first lies back, 2). **Measured:** each reference counts every rep as filmed, under every
replay that must hold and from a phone on the floor, nothing marked and nothing said, but the dumbbell thrust a passer-by at the bottom
hides, which is told "Keep your whole body in view." as any rep hidden from the camera is; under the new files every judged hip thrust
(three people, 8 thrusts) and every judged sit-up (six people, 16 sit-ups, Kd's own straight-leg floor sit-ups among them) counts by eye,
nothing marked, the coach saying only the count; every other video of Kd's folders counts 0 and is told nothing under each; the phone's
own reading of every hip thrust and sit-up video counts, marks and says what the laptop's does. **Kd's second decline video** (reported,
never judged; Kd: "LEAVE IT"): by the video's own drawn line he comes up about 60 degrees from lying, two whole sit-ups, but the pose
model puts his shoulders low, near his ribs, so the engine's depth reads 31.6 and 32.7, under three quarters of the sit-up's 45: each
rise is a dip that never tried, with no count and no word. **A decline crunch:** a rise the engine reads from 33.75 to 45 is told "Sit
up higher to count." once (drawn crunches in `hipThrustsSitUp.test.ts`), and twice when it pauses about 0.4 s at a top that still reads
as lying back, the trunk 60 degrees or more from upright: the pause ends the rise and the way down reads as a second short rise (the
sit-up's own counting since 52c-ii; written, open). **What the
camera does not check** (each on its page, with why): the hip thrusts' arched back, feet too close or too far (their knees read 87 to
127 degrees near the top on Kd's three people, each thrust's frames within 5 degrees of its most open hips, where the research file asks about 90, and no source gives a line), pushing through the
toes, the knees caving in, looking up, and the bar, dumbbell or bench moving; short of lockout is the count's own rule ("Push your hips
higher to count."). The decline sit-up's fourteen: the neck and the head, momentum, rising as one stiff block, dropping back (the
reference lowers in 0.9 s, the file asks 2 to 3), the bench's slope, the weight, the foot pads, straight legs (the reference's knees 104
to 122 degrees near the top, its frames within 10 degrees of its most upright trunk, Kd's own straight-leg sit-ups 155 to 180, but no source gives the line and one person sets none), the lower
back, bouncing, the breath, rushing and the arms: the camera counts the three and coaches none yet. A calf raise filmed about 35 degrees
from straight in front, 54h's untried place, is in none of Kd's folders (none added since 2026-12-04): still untried. Try the camera has
the three.

**As built, the deadlifts (54l-i, 2026-12-10; `rulings/2026-12-10-54l-i.md`).** Kd's five deadlift folders and his two Romanian
deadlift folders, seven exercises on one movement of their own (`movements/deadlift.json`), each a camera file of its research
file's every mistake with its how-to (voice lines version 15, Kd's recording): the Conventional Barbell Deadlift, the Sumo
Barbell Deadlift, the Kettlebell Deadlift, the Barbell Rack Pull, the PVC Snatch-Grip Deadlift, the Barbell Romanian Deadlift
and the Dumbbell Romanian Deadlift. **One movement, measured first:** at the deepest moment of each rep his kettlebell
deadlifts bend the knees to 134 to 155 degrees and his Romanian deadlifts to 126 to 164, his conventional deadlifts to 79 to
139, his PVC snatch-grip deadlifts to 101 to 115 and his sumo deadlifts to 89 to 154, so no knee line parts them, and by Kd's
rule (one movement, one job, 54i) the two Romanian deadlift folders came in from 54l-ii; the good morning (the hands stay at
the shoulders) and the 45-degree hip extension (on a bench) stay there. **The videos:** 21, 13 kept before as other movements'
and 8 measured (the five sumo deadlifts, the second PVC and the second rack pull), each counted by eye from pictures three a
second and drawn with the model's points, the one lifter followed in every picture. A video that begins at the bottom, the
weight on the floor, is played from where the person first stands, as a live set begins; the kettlebell deadlift that flashes
white in the middle of a rep is two sets; the PVC snatch-grip deadlift is played to its end screen, the rack pull's reference
from 3.1 to 8.1 s, where its hand-held camera only drifts. Two barbell Romanian deadlifts whose camera slides 10 to 11 cm a
second are reported, never judged (the barbell Romanian deadlift's reference among them, which holds no whole rep: Barbell
Romanian Deadlift2, half turned, is proven in its place). Judged: 20 sets of 19 people, 39 reps.
- **The drive is the shoulders' height falling** (`drive.read` "either", as the press's): from the front a trunk leaning
  towards the phone shows on the picture upright and shorter, and its lean is refused there (a woman's PVC deadlift facing the
  phone, the picture's lean given up from 46 degrees in 3D), so a rep driven by the trunk's lean never began; the shoulders'
  height is read on the picture from every side until deep in the hinge. **Standing ready:** the straighter knee within 20
  degrees of straight (the Romanian deadlifts' research files start standing with soft knees, and the kettlebell reference's
  first picture reads her far knee 147 and her near 167), the trunk within 20 of upright, and the hands no more than a third of a
  leg above the hips where the camera sees them, half way from his deadlifters' highest (0.22; a wide snatch grip holds the bar at
  the hip crease) to a good morning's lowest (0.45): a clean racked at the shoulders, a swing's top and a snatch overhead hold them
  0.6 to 1.26 above, so none is ever ready. First built on the arms' angle (at most 45 degrees from hanging), which a wide grip
  spreads out to the sides: his PVC deadlift facing the phone stands with the arms 33 degrees out (54l's review, H2).
- **The rules,** set by `movement-check` from the 19 people as filmed and under the replays that set numbers (388 reps), each
  person left out in turn: depth, the shoulders sunk at least 0.30 of a leg (the shallowest rep 0.40: the rack pull filmed facing
  the phone), told "Go lower to count." from three quarters of it; and six match rules, another movement with no word when
  broken: "trunk leans" at least 27 degrees at the bottom (a squat with the arms hanging), "trunk above level" at most 91 there
  (Kd's own sit-and-stand video at 8 pictures a second ends with him folding down to his floor phone, his trunk at 128, and was told
  "Keep your whole body in view."), "arms hang" at most 43 degrees over
  the rep and "arms straight" at least 114 (a swing, a row, every squat Kd's folders hold, a good morning), both read where the
  camera sees the arms (a barbell's plate stands in front of them side on), "hands stay low", the hands no more than 0.30 of a
  leg above where they hung standing, over the rep and the moment after it, where the camera sees them, set by its reason (a
  deadlift ends with the weight hanging where it hung, his deadlifters' hands rising 0.09 at the most; a clean, a snatch or a high
  pull raises them 0.64 to 1.1 just after the pull: about a third of the way), and "hips stay up" at least 0.57 of a leg at the
  bottom (sitting down).
- **Tried and not kept, each measured:** the trunk's lean as the drive (from the front no rep began); "hips bend more than the
  knees" (a sumo deadlift facing the phone reads its knees and hips 15 to 17 degrees apart, as a squat does, and with him left
  out his pulls counted 0); the feet staying down and in place (at the bottom of a pull the plates or the bell stand in front of
  the feet: a conventional deadlift's feet read 10 to 12 cm lifted and a half-turned sumo woman's 49 to 53 cm moved, and
  without either rule no other movement counts); a pace rule (a kettlebell snatch's hinge, filmed farther, lasts 0.87 s, and a line
  set from the people at 0.9 s refused a facing sumo pull at 8 pictures a second and the PVC man's pull done faster with him left out);
  both arm lines at 60 degrees, for wider grips (slowed kettlebell swings then counted 2 and 3); the arms' change from standing
  (proper deadlifts move them up to 34 degrees, and with one person left out her pulls counted 0).
- **Measured:** every judged set counts by eye as filmed, with each person left out, under every replay that must hold (a
  passer-by hides at most the rep it covers) and from a phone on the floor (shown), nothing marked and the coach saying only the
  count; each reference exact under every held replay and from the floor, but the rack pull's one rep in its part played, which
  the passer-by between reps hides, silently; every other movement's video measured from Kd's folders counts 0 under the deadlift and is told
  nothing, as filmed and under every held replay, with every set of numbers, the pulls nearest a deadlift among them (two sumo
  deadlift high pulls and a hang power clean from 54t's folders, measured at 54l's review); every other movement counts 0 and says nothing on
  all 21 deadlift videos as filmed. The small model's gap (shown, the app does not use it) loses 5 of 39. The squat, the closest
  movement, counts one sumo deadlift filmed facing the phone with pictures dropped unevenly: his pulls, the hips low, move as a
  sumo squat holding a weight between the legs does, and only his feet, the plates in front of them, keep it out as filmed. It is
  written on his video as the squat's known case (`replayOpen`), until such a sumo squat is filmed (54, the squat's twins). A
  backstop on the hands hanging below the hips was built and taken out at 54l's review (H1): the sumo squat's own research file
  holds a dumbbell or kettlebell between the legs, which it would have refused. Three more pulls from 54t's folders were measured
  at the review and left out of the list for 54t: under the deadlift as first built Kd's Barbell Power Snatch1 counted one pull,
  his hands rising overhead just after it (now refused by "hands stay low"); under the squat it and his Barbell Hang Power Clean1
  count one each, their catch a quarter squat, and his Dumbbell Power Clean1 is told "Go lower to count.". **The lock and the turn:** the deadlift's sets stay inside the lock's room (0.41 m
  and 1.14 times at most against 0.95 and 1.35) and are held inside it, never widening it; a half-turned man's standing between
  his Romanian deadlifts reads 35.8 degrees from his first, inside the turn's 50, and set from it the turn would be 55, so the
  deadlift is held inside the turn too, as the calf raise is (54h). **What the camera does not check** (each on its page, with
  why): every mistake of the seven files (57 in all), so the camera counts the seven and coaches none yet: the back's shape and
  the head (no point on the spine, no measure of the head), the bar or bell drifting (not a body point; no video shows it), the
  hips rising first and too low or too high at the start (no video shows them), bending the knees too much (Kd's proper reps bend
  them 101 to 164 degrees, his PVC videos past the PVC file's own range), leaning back at the top (the trunk's lean has no
  direction, 54k-ii), jerking the weight up, the stance, the toes, the heels, the grip, the elbows short of 114, shrugging, soft or
  locked knees, rushing and the weight. **Limits, in plain sight:** with the arms and the hands hidden all through, their rules
  decide nothing, so a half squat leaning past 27 degrees, the hips above 0.57 of a leg, would count; a snatch grip wider than his
  facing woman's, filmed facing the phone, may read the arms past 43 degrees out and be refused, silently (side on, where the PVC
  deadlift's clip stands the phone, his grip reads 15 to 18); the two moving-camera Romanian
  deadlifts are no longer judged under any movement. **The phone's own reading** (the 8 new videos on Kd's phone, 5 minutes, kept in
  `test/phone-points`): on all 21 deadlift videos it counts, marks and says what the laptop's does under each of the seven files.
  Try the camera has the seven; the Library's Dumbbell Romanian Deadlift opens
  its camera file, and its page shows that file's seven mistakes, in its order (§13.3's one list).

**As built, the good morning and the hip extension (54l-ii, 2026-12-10; `rulings/2026-12-10-54l-ii.md`).** Kd's Barbell Good
Morning folder and his 45-Degree Hip Extension folder, two exercises on two movements of their own (`movements/good-morning.json`,
`movements/hip-extension.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 16,
Kd's recording): the Barbell Good Morning (`exercises/barbell_good_morning.json`, 8: the research file's last mistake split in two)
and the 45-Degree Hip Extension (`exercises/hip_extension_45_degree.json`, 14). **Two movements, measured first:** the hips fold
in both, the knees nearly straight, the hands at the shoulders or the chest, but a good morning's shoulders sink 0.26 to 0.65 of
a leg and a hip extension's 0.76 to 1.03, and a depth line low enough for the lighter good mornings merged the hip extension's
reps whose top between them sits 0.1 of a leg lower than the first: so a movement each, in one job. **The videos:** 7, the 3
good mornings kept before as every other movement's (54l's), and the 4 hip extensions measured; 5 people, 14 reps by eye from
pictures three a second, drawn with the model's points (8 or 16 pictures, the one lifter followed in each, the right-hand whole
man of the good morning filmed as two views side by side). The good morning's clip was made from Barbell Good Morning1, whose
first picture is only the start of the bow, nearly standing: one rep. 45-Degree Hip Extension1 jumps to another take at 0.53 and
6.40 s and is played between; the second begins under a play button and is played from 0.4 s. Three of the four hip extensions
are one man, the third his wrong-form video (Kd: *"there is a wrong form video as well delibaretley"*).
- **The good morning** is the shoulders' height falling (`drive.read` "either", as the deadlift's); standing ready, the
  straighter knee within 20 degrees of straight, the trunk within 20 of upright and the hands at most half a leg below the
  shoulders where seen (a bar across the upper back holds them level; a deadlift's or a swing's hang most of an arm below, so
  neither is ever ready). Every line is set from a reason, not fitted, so leaving one of three people out moves none: depth 0.16
  of a leg (the research file's lightest, the torso "just below 45 degrees from horizontal": 1 - cos 45 degrees of a trunk 0.56 to
  0.65 of the leg), told "Go lower to count." from three quarters of it; "hips bend" at most 134 at the bottom, "knees stay
  straight" at least 116 there, "hands stay high" at most 0.5 below the shoulders over the rep and "legs stay still" at most 75
  degrees of the thighs' tilt, each about half way from Kd's people's furthest proper rep (111, 131, 0.22, 42 as filmed and 48 from
  the floor) to the nearest other movement it keeps out (a press's dip 157, a squat's or a lunge's knees 101 across 147 reps, a
  kettlebell swing's hands 0.70, a captain's chair straight-leg raise's thighs 105, which only a slowed replay brought in).
- **The hip extension** is the trunk's lean turning down (`drive` "trunk lean", toward higher, "either"): on the bench the
  heights need a foot in the picture and the wrong-form man's feet sit in its corner, so his video tilted 15 degrees lost its
  height; and leaning back past straight only makes the lean smaller. Standing ready, the knees straight, the hips open within
  30 degrees, the thighs on the pad 25 to 65 degrees from hanging (45 give or take 20; lying flat reads 80 or more) and the hands
  at the chest. Depth 58 (the research file's "about 60-90 degrees of hip bend", the thighs held still so the trunk turns as far,
  less the camera's room of 1), told "Go lower to count." from three quarters of it; "hips bend" at most 120 (the research file's
  60 degrees), "legs stay still" at most 20 (about three times the most Kd's people's thighs moved, 7) and "hands stay high" at most 0.5.
- **Tried and not kept, each measured:** one movement for both (above); the hips' angle as the rep (it reads the man facing the
  phone fairly, but has no direction, so his leaning back past straight at the top read as the hips bending again and lost a
  rep); the trunk's lean as the good morning's rep (from the front no rep began, as the deadlift found); the good morning's hips'
  height kept up (from a phone on the floor his proper good mornings read the hips sinking 0.23 to 0.26, past its 0.21; the knees
  alone keep every squat out); every line fitted from the people (with one of three or two left out, the depth, the hands and the
  hips moved past the left-out man's own reps).
- **One mistake checked, leaning back past a straight line at the top** (the hip extension's research file: "Stop when your body
  is in a straight line ... Don't lean back past this"): the thighs' lean less the trunk's, side on, read **at the top**, a new
  place to read a mistake: the rep's own top, the frames from where the rep before came back up (or the set began) to where
  this one began, those within a quarter of the depth of their highest, the middle of them (`at` "top", the shared file format;
  `topReading`, the form judge), since a rep's own frames end as soon as it is back up, a moment before the lean back. First
  read from where the person last stood still: that standing, once a lean back was the highest, held for every later rep, so a
  member who leant back once and then did as told was marked on every rep and told again (54l-ii's review, H1, measured on drawn
  sets); and a top passed through, never held still, was never read (L1). Only frames in the start position: read from every
  frame, a person standing beside the bench before getting on, the trunk upright, read higher than any top on it and was the
  first rep's top (the re-check, H2); and a set's first rep reads only the frames within that quarter of the depth of where the
  person stood ready, so the climb onto the bench, the thighs on the pad before the trunk came down to their line, is no top (the
  second re-check, L5; first tried as only frames after the person first stood still, which lost the wrong-form video's first
  top under three held replays). Kd's proper tops read -24 to +1.4 degrees, his wrong-form video 14.7 and 16.8 as filmed
  (14.0 to 16.9 under the held replays); the line is at most 10, half way to that video (only two people's proper
  tops set it, and a correction is never spoken in doubt; set from that very video, so it is no left-out proof of the line), and
  the coach says "Stop when your body is in a straight line." once two reps running show it. A rep is judged on the top before
  it, so a lean back is marked on the rep after it and the set's last top is never read. A video that shows a mistake (`MovementVideo.shows`) sets no line for it and
  is never a good-form video for it (`formCheck.ts` `shownRows`).
- **Measured:** every judged set counts by eye as filmed, with each person left out, under every replay that must hold (a
  passer-by hides at most the rep it covers) and from a phone on the floor (shown), nothing marked and the coach saying only the
  count on the proper ones (but the hip extension's reference, whose one rep a passer-by at its bottom hides, told "Keep your
  whole body in view.", as any rep hidden from the camera is); the wrong-form video marked on every rep it counts and told once, as filmed and under every held
  replay, each person left out (but a passer-by at the bottom of a rep, which leaves one rep and says nothing); every other
  movement's video counts 0 under both and is told nothing, as filmed and under every held replay, with every set of numbers,
  the other new movement's among them; and the good morning's and hip extension's videos count 0 under every other movement. The
  phone's own reading of all 7 (the 4 new on Kd's phone, 152 s) counts, marks and says what the laptop's does under both. The
  small model's gap (shown, the app does not use it) loses one rep under each. Both movements' sets stay inside the lock's room
  (0.37 m and 1.20 times at most against 0.95 and 1.35) and are held inside it; the turn's number stays 50 with them (1,530 sets,
  the furthest 31.2 degrees), so neither is held inside the turn.
- **What the camera does not check** (each on its page, with why): the good morning's eight but its depth ("Cutting the range
  short", the count's own rule): the back's shape, the head, the weight and the bar (no point for any), the knees' bend (Kd's
  proper reps 131 to 168 degrees, past the research file's 10 to 20), leaning back at the top (the trunk's lean has no direction
  standing, 54k-ii) and dropping too fast (no source gives a pace); the hip extension's thirteen others: the pad and the ankle
  rollers, the back's and the shoulders' shape, the head and the neck, the weight, the breath, a hard knee lock (it reads as a
  straight one), momentum, rushing and lowering too fast (Kd's people lower in 1.3 to 2.7 seconds, the research file asks 2 to 3).
  So the camera counts the good morning only and coaches the hip extension's one. **Limits, in plain sight:** the hip extension's
  numbers rest on two people, three of its videos one man; the leaning-back line on two people's proper tops. Try the camera has
  the two; neither has a Library page yet.
**As built, the curls (54m-i, 2026-12-10; `rulings/2026-12-10-54m-i.md`).** Kd's eight curl folders, eight exercises on one movement
of their own (`movements/curl.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 17,
Kd's recording): the Barbell Curl (the Library's own), the Standing EZ-Bar Curl, the Seated Dumbbell Curl, the Incline Dumbbell Curl,
the EZ-Bar Preacher Curl, the Dumbbell Preacher Curl, the Dumbbell Hammer Preacher Curl and the Cable Preacher Curl. Their references,
each its clip's source: Barbell Biceps Curl.mp4, Standing EZ-Bar Biceps Curl2, Seated Dumbbell Biceps Curl correct and Incline Dumbbell
Biceps Curlcorrect2 (side on), EZ-Bar Preacher Curl3 before its cut at 4.2 s (side on), Dumbbell Preacher Curl1 (from the front),
Dumbbell Hammer Preacher Curl2 (three quarters) and Cable Preacher Curl2 (from the front left).
- **Read on each arm by itself** (the engine's `Movement.drive.sides` "each"; `BothSides` in matcher.ts): a matcher for each arm, every
  measure of both sides read on that arm alone, and their reps joined: a rep of either arm is a rep, and reps of both lying together
  (each from half way up to back down) for at least 0.7 of the shorter are one (`MatchLimits.together`, since round one: any overlap
  at all joined arms taking turns, so that six alternating curls counted three), judged as the arm judged furthest along, of two alike
  the one whose drive went further. Measured on every curl video under every held replay and every other movement's video, two arms'
  reps that count or say something lie together for 0.96 of the shorter at the least; arms taking turns, the next starting as the
  other reaches its top, for under 0.45. A rep judged on one arm while the other is in a rep that could still be one with it waits for
  that rep, or until it can no longer be, so an arm read short is never told so while the other counted, and a curl taking its turn is
  told as it comes back. The set's end gives what is left a rep a call. A one-arm preacher curl's other arm rests bent on the pad, its forearm as low as the working arm's at the
  bottom (Dumbbell Preacher Curl1: 31 to 43 degrees from hanging, the working arm's 30 at its lowest), so the two arms read together
  rose half as far. Two measures of both sides are new: "forearms lean" and "both elbows".
- **The drive is the forearm's lean from hanging** (read "either"): side on, the elbow's angle is refused on the picture at the top of
  most curls, where the forearm and the upper arm cross, but the forearm's lean is given. **Standing ready:** the forearm within 90
  degrees of hanging (the hand below the elbow), the upper arm below level (80), and the elbow within 60 degrees of straight where it is
  read (120: a preacher curl starts short of lockout), so the top of a curl is never a start and a weight held at the chest never ready.
- **The rules,** set by `movement-check` from the 17 people as filmed and under the replays that set numbers (365 reps), each person
  left out in turn: **depth**, the forearm rising at least 47 degrees from where it hung, and **curled up**, up to at least 78 from
  hanging (since round one not fitted: half way between the shallowest proper curl, 85.89 as filmed and under every held replay, and
  the furthest other movement's rep it refuses, 70.90, Kd getting up from a chair; fitted it was 71, and 94 with an incline curler left
  out, who was then told to curl higher on two of his four curls), both told "Curl all the way up to count." when short; and five match rules, another movement with no word when broken:
  **elbow bends** to 133 at most at the top (a straight-arm raise), **upper arm stays** within 51 degrees of where it hung (a front
  raise with bent elbows moves it 61 and 71, a hang clean 67), **trunk still** within 47 (a swing, a clean from the floor; since round
  one not fitted: half way between the furthest proper curl, 42.58, and Kd sitting up on a bed, 51.91, under every held replay), **hips
  stay** within 0.37 of a leg on the picture (`hips up the picture`, not over the floor: half way between the furthest proper curl,
  0.33, and the least a squat with curled arms moves them, 0.42, Kd's sumo squat; at a preacher bench the pad hides the feet, and the
  hips over the floor read up to 0.45 under a far phone), and **takes its time**, half a second at least from half way up to back down
  (Kd's quickest curl 1.07 s; the hands on a barbell behind the neck flicker 0.1 to 0.3 s in the pose model's points).
- **The engine's own fix:** a count rule whose start position is already past its line asks nothing of how far the rep went, only
  where it ends (`verdictOf`). Kd's EZ-bar preacher curler's forearm rests forward on the pad at 78 degrees, past "curled up" before he
  curls, and his curl was read as never tried.
- **Since 54s-i, a sixth match rule, arms stay low** (`rulings/2026-12-11-54s-i.md`): over a curl neither arm goes past 96 degrees from
  hanging ("higher upper arm lean", the arm raised higher, read whole on each side's curl; the curlers' highest 77.07, 84 to 96 with
  each person left out). The kettlebell push press's reference counted 2 curls on its free arm, held out for balance and bending
  (its elbow 164 to 111 degrees, its forearm 30 to 125 from hanging) while the other arm drove the bell overhead (171), each arm read
  alone. "Elbow bends" 133 and "upper arm stays" 51 are the tool's again once her reps are kept out; the eight camera files are
  raised once more, the four that check the elbows (54m-i-b, below) to 3 and the four preacher curls to 2.
- **The tools:** a drive on the forearms is measured in steps of 40 degrees (`MEASURING_FOREARM`), not the trunk's 15: his facing
  EZ-bar curler's forearm hangs at 3 degrees as his video begins and rests at 16 to 24 between curls, and with 15 two of his curls read
  as one and a 20-degree wobble of the bar was taken as his third.
- **Tried and not kept, each measured:** "legs still" on the knees (seated side on, his knees read moving past its 20 degrees and refused the
  seated man's proper curls); "hips stay" over the floor (above); a rule that the upper arm stays below level ("upper arm stays" makes it needless); Kd's two curls with the elbows swinging forward (Seated Dumbbell Biceps Curl wrong, Incline Dumbbell Biceps Curlwrong form)
  setting the numbers: their upper arms move 57 and 42 degrees and past level, as far as a front raise's, and set from them "upper arm
  stays" let the front raise and the hang clean in. They are reported, never judged.
- **Measured:** every judged set counts by eye as filmed (18 sets of 17 people, 37 curls), with each person left out too,
  nothing marked and the coach saying only the count; every other movement's video counts 0 under the curl and is told nothing, as
  filmed, with every set of numbers, but four moments of Kd's floor videos, written below. The videos: 23 of Kd's, 20 measured (three kept before as other
  movements'), and his bicep curl reference of 2026-11-16; Barbell Biceps Curl1 (it ends half way down) and Incline Dumbbell Biceps
  Curlcorrect1 (three takes, its camera moving) are reported; so are Standing EZ-Bar Biceps Curl.mp4, whose camera follows him, sliding up to 10 cm a second, and Curlcorrect3, whose forearm the pose model puts at 60 to 70 degrees
  from hanging at the top of each curl where the pictures show the dumbbell at his shoulder.
- **What the camera does not check** (each on its page, with why; since 54m-i-b the four curls without a pad check the elbows
  drifting forward, below): every mistake of the eight files (60 in all), so the camera counts
  the eight and coaches none yet; a curl cut short is the count's own rule ("Curl all the way up to count."). The elbows drifting
  forward: one of Kd's wrong reps reads as a proper one, and past the curl's own line a curl is a front raise's movement. The swing (the
  trunk's lean has no direction, 54k-ii), the lowering's pace, the wrists and the grip (the hand points are not used for form), the
  shoulders, the head, the bench's slope and the seat's height, the weight and the stack.
- **Limits and known cases, in plain sight:** four moments of Kd's own floor videos are a curl's movement with no weight, and the camera
  cannot see a weight: facing the phone he lifts a forearm as he sinks into a squat (counted 1), after a squat he lifts a hand (1),
  sitting cross-legged he raises a hand to his chin (2), with a knee on a chair he waves (4, and told "Curl all the way up to count."
  four times and "Keep your whole body in view." once; its curls, triceps extensions and bench presses say "upper body" since 53l). Since round one no other video is told anything as filmed (getting up from a
  chair and sitting up on a bed were told the curl's words: "curled up" at 78 leaves their forearms short of three quarters of the way,
  never tried, and "trunk still" at 47 refuses the bed's sitting up). No job removes them yet; the curls are published counting
  with them written, Kd's ruling at round one. At a preacher bench the trunk and the hips are read through the pad. **Each reference** counts every curl as filmed, under every replay that must hold and from a phone on the floor, nothing marked
  and nothing said, but three, each written: the EZ-bar preacher reference's one curl in its part played is the one the passer-by
  between reps hides; the hammer preacher reference begins mid-set, his arm turning at the bottom with no pause, and at 15 and 8
  pictures a second, with pictures dropped unevenly or the curl done faster, his one curl has no start (a live set begins held
  still); the cable reference, filmed close with her hips and legs below the picture, loses both curls redrawn from the floor.
  **The phone's own reading** (the 20 new videos on Kd's phone, 11 minutes, kept in `test/phone-points` by `keep-phone-points`, which
  now keeps another folder's phone files as written where this folder's measuring does not hold their runs): on every curl video it
  counts, marks and says what the laptop's does under each of the eight files, but three, written: the dumbbell preacher curler of
  Preacher Curl2 holds still at the bottom 0.13 s before his first curl, where a start needs 0.2, and the phone finds no start
  there; the split-picture incline curler's elbow is read nearly straight in 3D at the top of his third curl, which the phone counts
  twice; and on the reported Curlcorrect3 the phone tells one curl to curl higher (since round one; its forearm read low at the
  top).
- **Under the replays,** each written on its video (`replayOpen` under the curl), no job yet: the hammer and dumbbell preacher videos
  begin mid-set, the arm turning at the bottom with no pause, and with fewer, uneven or chip-moved pictures, or the curl done faster,
  their first curl has no start; and curl-shaped arm movements with no weight, which last a curl's half second only played 1.5 or 2
  times as slowly, shaken, moved by the chip's gap or passed in front of, count 1 to 4 on six other videos: the hands on a barbell
  behind the neck (a barbell lunge) or across the back (a back squat), an arm swung while he turns round, between squats, or as he sits
  up on the floor or a bed (Kd's floor videos). A tighter time than half a second would lose his quickest curl played faster (0.8 s).
  Told the curl's words under some replays, never as filmed, each written (`told`): getting up from a chair and sitting up on a bed
  ("Curl all the way up to count."), turning round, an arm going out of sight ("Keep your whole body in view.", "upper body" since 53l).
- **From a phone on the floor** (the redraw, shown, not held, `curlsProof.test.ts`): every judged set counts by eye, nothing said, but
  four, written there with the rule that loses each: the incline curler of Curlcorrect5 3 of 4 and the cable reference 0 of 2 ("hips
  stay"), EZ-Bar Preacher Curl1 1 of 2 ("elbow bends"), and Dumbbell Preacher Curl2 0 of 2 (it begins mid-set: no curl begins).
- **The hip thrust, moved by a curl video:** Kd's close cable preacher curl (Cable Preacher Curl1), its legs out of the picture,
  reaches the hip thrust's depth and hips open, moves its shoulders 0.189 (under "shoulders stay", 0.21) and, at 15 pictures a
  second, reads 41.0 on "back on the bench" (40 until then): every line held, it was told "Keep your whole body in view." only
  because the legs left the picture. "Back on the bench" is now 49, half way between it and the hip thrust's own least under every
  held replay (57.0), 8 from each; the three hip thrust camera files are raised to version 2. As filmed it reads 21.1, refused by
  that line alone.

**As built, the curls' elbows correction (54m-i-b, 2026-12-11; `rulings/2026-12-11-54m-i-b.md`).** The Barbell Curl, the Standing
EZ-Bar Curl, the Seated Dumbbell Curl and the Incline Dumbbell Curl check "Elbows drifting forward" (`elbows_drift`); the four preacher
curls do not, their pad holding the elbows. Once a curl of the set has counted, a curl whose upper arm swings forward past the curl's
own "upper arm stays" (51 degrees from where it hung), the curl in every other way, is not counted and is told "Keep your elbows at your
sides." (voice lines version 18, its two wordings cut from Kd's recording of 2026-12-10, each heard saying its words); a drift short of
it counts with nothing said. The four files are version 2 (3 since 54s-i's "arms stay low"), and the Library's Barbell Curl reads "Live form check".
- **Every exercise gets:** a lean read side on may be taken against standing, the change from where the person stood ready
  (`checkExercise`). Both leans are shown short of themselves at their own turns (`trueMost`), so the judge keeps the standing's turn
  beside its reading (`Standing.formTurn`, the middle of the turns of the frames that gave it) and reads the change as made only when
  even its least true size (each reading less the furthest the standing could be) is past the line, fine only when even its furthest
  (the furthest each reading could be, less the standing as read) is inside it, and otherwise unseen; a standing whose turn is not
  known decides nothing. A movement's "change" rule may refuse a mistake taken against standing on the same measures, read where it is
  read, its line no nearer (`refusedWrong`), as a rule read as it is refuses one taken against nothing. Readings taken any other way are
  as before. `scripts/mistakes.ts` draws the elbows drifting (`elbowsForward`: each upper arm, its forearm and hand turned forward about
  the shoulder, growing with that elbow's bend).
- **The line is the curl's own, not fitted:** `form-check` fits 45 from the furthest proper rep (42.4, Kd's seated curler, as filmed
  and under the replays that set numbers) plus the camera's room (2.32 on 179 reps), and 40 with him left out, which then marks his
  own proper curl (41.51). A proper curl moves the upper arm as far as Kd's two wrong-form curls (41.8 counted, and 56.6), so no line
  inside the curl parts them, and only a swing past the curl's own line is called.
- **Measured:** as filmed, every curl video under each of the eight files counts as before with nothing marked or said (on a side-on
  proper curl the elbows read fine: the barbell reference 14 and 9, the seated reference 25 and 42); no other movement's video is told
  the words under any of the four files, as filmed, nor with the set taken as having counted a curl already (round one: the gate
  "a curl has counted" open), nor under any of the 18 replays with the barbell curl's (197 videos, 3,168 runs,
  measured once); each reference under every replay that must hold and from a phone on the floor, and the phone's own readings of
  every curl video under each file, as before. Drawn on the curls after the first of five side-on proper sets (the barbell, EZ-bar,
  seated and incline references and Incline Dumbbell Biceps Curlcorrect5), each swung to read 53 is refused and told the words, and
  the coach says them; each swung to read 49 counts, nothing marked, nothing said (`curlsProof.test.ts`).
- **Kd's two wrong-form videos:** the seated curler's first curl swings 57 degrees, the set's first, so another movement with no word;
  his second reads 42 and counts, fine. The incline one is another movement by "hips stay" as before.
- **Limits, in plain sight:** nothing is told before a curl has counted, as "Keep your chest up." (a front raise with bent elbows
  moves the upper arm 61 and 71, Kd's floor videos raise and wave a hand); a drift short of 51 is never called; facing the phone the
  swing points at the camera and is not read; with both arms seen, one swung past the line and the other within it, the two are one
  curl judged as the arm judged furthest along: counted, nothing said.
**As built, the triceps extensions (54m-ii, 2026-12-12; `rulings/2026-12-12-54m-ii.md`).** Kd's three triceps folders, three exercises
on one movement of their own (`movements/triceps-extension.json`), each a camera file of its research file's every mistake with its
how-to (voice lines version 19, Kd's recording): the Dumbbell Overhead Triceps Extension (`exercises/dumbbell_overhead_triceps_extension.json`,
14 mistakes; seated or standing, one dumbbell in both hands), the Incline Dumbbell Triceps Extension (`incline_dumbbell_triceps_extension.json`,
14) and the Lying EZ-Bar Triceps Extension (`lying_ez_bar_triceps_extension.json`, 7). Their clips' sources: Dumbbell overhead Triceps
Extension2 (standing, side on) and 3 (seated, half turned), Incline Dumbbell Triceps Extension4 (three quarters from his right) and Lying
EZ-Bar Triceps Extension correct (side on). **The videos:** 11, ten measured and one kept before as another movement's (the lying clip's
source), each counted by eye from pictures three a second and drawn with the model's points (8 pictures, the one person followed in each).
Reported, never judged: the overhead extension filmed from behind by a zooming camera, the incline one filmed close by a moving hand, and the
lying "wrong1" clip, whose man lowers 0.8 s after the pose model first finds him. Judged: 7 sets of 7 people, 17 reps; 5 people set numbers
(the two lying men's videos each have pictures with nobody, so they set none and are a fresh test).
- **Read on each arm by itself** (`drive.sides` "each", the curl's): a dumbbell in both hands, two dumbbells together or one arm.
- **The drive is the forearm's lean, lowered** (read "either"): from the arm extended overhead, up from an incline bench or up from lying,
  the forearm drops behind the head or towards the forehead as the elbow bends; a press, a bench press or a pullover moves the upper arm
  instead. **Standing ready:** the forearm within 45 degrees of straight up (135 from hanging; his people's tops read 141 at the least, and a
  rep lowered short of the count's line never ends at its own bottom as a start), the upper arm raised (120) and the elbow within 60
  degrees of straight where read (120).
- **The rules,** set by `movement-check` from the 5 people as filmed and under the replays that set numbers (140 reps), each person left out
  in turn: **depth**, the forearm lowered at least 43 degrees ("Go lower to count.", the squat's own line); and five match rules, another
  movement with no word when broken: **upper arm stays** within 45 degrees of where it stood (a pullover's swing), **arms stay up**, the
  higher upper arm at least 92 degrees from hanging all through the rep (not fitted: half way between the lowest a proper rep holds it,
  102.05, Kd's incline man in red letting his elbows travel forward at the bottom, and the highest another movement's rep reads that every
  other rule lets through, 83.41, a split jerk's bar lowered from overhead to the shoulders, as filmed and under every held replay; fitted
  it was 78, and 116 with the incline man left out), **trunk still** within 20 (not fitted: his people's 5.08 at most, fitted 6), **hips
  stay** within 0.40 of a leg on the picture (not fitted: his people's 0.29, the incline man filmed by a drifting hand; with him left out
  fitted 0.16) and **takes its time**, half a second at least (the curl's; Kd's quickest 1.33 s). Of the five, only "arms stay up" keeps
  any other movement's rep out alone: a bar lowered from overhead to the shoulders bends the elbows as an extension does (a push jerk from
  the front counted one before it), and facing the phone the racked upper arms are read in 3D only.
- **The how-tos** (Kd's recording of 2026-12-12, each read back saying its own words): "Dumbbell overhead in both hands, upper arms by your
  ears. Lower it behind your head, then straighten your arms." (111 characters: the spoken how-to's limit, `SPOKEN_MOST`, is 120 since,
  110 before), "Lie back, arms straight up, palms facing in. Lower the weights beside your head, then straighten your arms." and "Bar over your
  shoulders, elbows pointing up. Lower it toward your forehead, then straighten your arms." His two correction lines ("Keep your elbows
  pointing up.", "Move only your forearms.") were cut from the recording: nothing checks the upper arms moving (below).
- **Measured:** as filmed every judged set counts by eye under each of the three files, with each person left out too, nothing marked and
  the coach saying only the count; every other movement's video counts 0 under the triceps extension and is told nothing, as filmed, with
  every set of numbers and under every held replay, the curls, presses, push presses, jerks, front raises, halos, bench and floor presses,
  squats and Kd's floor videos among them; the curl counts none of the eleven; under every held replay every judged set counts by eye, but
  the lying man filmed from beyond his head under the chip's gap, written on his video (his clip begins at the bottom and his arms are up for
  0.3 s only before his one rep: never seen held still, no start).
- **The lying clip's source, in plain sight** (`open` under the triceps extension): the pose model, on the laptop and on the phone,
  finds nobody in the 108 of its 334 pictures where the bar goes behind his head, side on, at each bottom, so no rep is seen whole:
  counted 0 of 2, told "Keep your whole body in view." ("upper body" since 53l) at each bottom. Why is not known from Kd's videos: the same drawn man lowering
  the bar to his forehead, the plate over his face, is found throughout and counts 2 of 2; only this video has a green disc drawn
  behind his head; the lying man filmed from beyond his head, the bar behind it, counts his one; no unpainted person side on lowering
  behind the head is among them (round one, H1: the first explanation, a face hidden, did not hold). **Kd's ruling:** the clip
  members are shown demonstrates that very rep, so the Lying EZ-Bar Triceps Extension is counted by hand, not offered on the
  camera (Try the camera lists the overhead and incline ones), until a real side-on video lowered behind the head shows the camera
  holds a person; its camera file, how-to and proof stay, ready for that.
- **Where each phone stands, and on the phone:** each clip's source (and, for the lying extension, the painted man lowering to his
  forehead, the clip's direction) counts every rep under every replay that must hold and from a phone on the floor, nothing marked, nothing
  said; every judged set redrawn from the floor counts by eye (shown, not held); the phone's own reading of all eleven (the ten new on Kd's
  phone, 359 s, `phone-test --kind triceps`, kept by `keep-phone-points`) counts, marks and says what the laptop's does under each file, but
  the lying clip's source, which the phone loses too, at slightly different pictures (`phoneOpen`).
- **Kd's two "wrong" lying videos** hold the upper arms straight up and lower the bar to the forehead, which his lying research file allows
  ("arms vertical or tilted a few degrees back toward your head"; "toward your forehead or just behind your head"): they show none of its
  named mistakes, so the painted one is judged as a proper set (2 of 2) and the TikTok one is reported for its short start.
- **What the camera does not check** (each on its page, with why): every mistake of the three files (35 in all), so the camera counts the
  overhead and incline extensions and coaches none yet (the lying one is counted by hand, above): the upper arms moving (no video in his folders shows it; past 45 degrees it is another movement, with no word),
  the elbows flaring (their width lies along the camera's line from the side), lowering too deep, locking out hard, bouncing, rushing, the
  bench's slope (the trunk's lean on it gives the slope, his incline men's benches 30 to 43 degrees, but no video shows one set wrong), a
  lean back, the back's arch or the hips lifting, the wrists, the head, the shoulders, the breath, the weight and getting it into place; a
  rep lowered short is the count's own rule ("Go lower to count.").
**As built, the bench presses (54n-i, 2026-12-12; `rulings/2026-12-12-54n-i.md`).** Kd's six bench press folders, seven exercises on
one movement of their own (`movements/bench-press.json`), each a camera file of its research file's every mistake with its how-to
(voice lines version 20, Kd's recording): the Flat Bench Press in his three grips, each its own exercise with its own clip
(`exercises/flat_bench_press_close_grip.json`, `_medium_grip`, `_wide_grip`, 6 mistakes each), the Incline Barbell Bench Press (his two
incline folders, one in a rack, one exercise, `incline_barbell_bench_press.json`, 9), the Decline Barbell Bench Press
(`decline_barbell_bench_press.json`, 10), the Decline Dumbbell Bench Press (`decline_dumbbell_bench_press.json`, 6) and the Close-Grip
Kettlebell Floor Press (`close_grip_kettlebell_floor_press.json`, 6). Their clips' sources: the three reps of Flat Barbell Bench Press's
second take, one a grip (from the foot of the bench and above), Incline Barbell Bench Press (with a suitable rack)2 (from his front right
and above), the top half of Decline Barbell Bench Press (with a suitable rack)3 and Decline Dumbbell Bench Press1 (from the head of the
bench and above) and Close-Grip Kettlebell Floor Press (side on at floor level). **The videos:** 12 measured (the decline barbell video
that holds the same set filmed two ways, one above the other, cut apart on the laptop and never kept), two floor presses kept before as
other movements', and his two bench press clips of 2026-10-01 (`barbell_bench_press_reference`, `dumbbell_bench_press_reference_head_end`),
each counted by eye from pictures three or four a second and drawn with the model's points. Judged: 14 sets of 8 people, 30 reps; the flat
video's first take, the hands sliding out along the bar at the top, a set that counts 0; its second take, one rep a grip, each grip a set of
its own (a set keeps one grip); the head-end dumbbell clip in two sets, elbows flared to 90 and then tucked. Reported, never judged: the
incline coaching video (from his feet the model follows the coach standing behind the bench), and two filmed by a moving hand.
- **The drive is the upper arms' lean, lowered from pointing up** (read "either"): side on and from either end of the bench the elbow's
  own angle is refused on the picture at the bottom of many presses and read up to 30 degrees too open in 3D, while the upper arms'
  lean is given. **Standing ready:** the upper arms within 55 degrees of pointing straight up (125, half way between the highest a bottom reads, 117, the
  phone's reading of his close-grip rep in 3D, and the lowest a top reads, 133: a bottom held still 0.2 s is never back at the top), the elbows within 53 of straight
  where read (127: half way between his side-on decline presser's pause on the way down, 124 shaken or done twice as slowly, which
  read as back at the top and split a press in two, and the lowest top, 129, his flat medium grip's under the phone chip's gap) and the trunk lying back, 23 degrees or more from upright where read (a standing press is never ready).
- **The rules,** set by `movement-check` from the 7 people who set numbers, as filmed and under the replays that set numbers (230 reps),
  each person left out in turn: **depth**, the upper arms lowered at least 32 degrees ("Go lower to count.", the squat's own line; Kd's
  people's shallowest 43.88, the decline barbell from the head of the bench, where the arms reach the camera's way); and five match
  rules, another movement with no word when broken: **forearms upright**, the forearms at least 30 degrees higher than the upper arms at
  the bottom, each side read on its own (the research files' forearms vertical at the bottom; not fitted: half way between his close-grip
  rep from the foot of the bench, 39.8 on the laptop and 33.8 on the phone, read in 3D with the arms pointing at it, and the triceps
  extensions it alone keeps out as filmed, 4 to 14, his incline presser's; a lying extension reads -40; fitted it was 30, and 58 with the
  bald decline presser left out, refusing his own presses), **elbows bend** at most 140 at the bottom (a sixth rule beside it since 54n-ii, "hands do not open"; not
  fitted: a chest fly or a pullover keeps the arms almost straight; fitted it was 121, refusing his close-grip rep read in 3D at 124.5),
  **lying back** at least 23 over the rep (not fitted: half way between a weighted sit-up's 20.4, its arms moving as a press's do with a
  passer-by hiding its top, where "trunk still" reads nothing, and his incline presser's least, 27.4, whose picture's down is not the
  room's; a standing press reads 6.7 at most; fitted it was -5), **trunk still** within 20 (not fitted: his people's 6.83 at most; a sit-up moves 54 or
  more) and **takes its time**, half a second at least (the curl's; his quickest 0.87 s).
- **The tools:** a drive lowering the upper arms is measured in steps of 40 degrees (`MEASURING_UPPER_ARM`), not the trunk's 15: the hands
  sliding along the bar at the top move the upper arms about 30 degrees, and a floor presser's arm handed from the picture to the 3D points
  broke a press into dips. The front raise and the overhead press, which raise the arms, keep the 15 their numbers were set with (with
  40 the press's fitting found 220 reps where its file says 212, its numbers the same). `voice-cut` reads a lone ten (20 to 90) as its word, as it
  read one to ten (whisper hears "thirty degrees" as "30 degrees").
- **The lock mended (52d), every exercise's:** before a set has counted, a body that goes on from the person's look before their newest
  is them too (`OnePerson`), so one picture's thrown size after the set's first decides nothing. A set's very first picture thrown still
  teaches the lock that size, and the true body is then held as somebody else until the lock's 3 s (the phone's reading of the flat
  video's picture at 6.20 s does so: the close-grip set is played from 6.25 s, written on it); for a later lock job. Seen along the bench from its foot a lying body's size is
  read from little of it, and the flat video throws it 1.25 to 1.57 times in single pictures, 13 times in 12.8 s; one inside the room
  at his place (1.32) became his newest look, the next, back to his own size, was 1.35 times from it, went on from nothing, and he was
  withheld as somebody else for up to 2 s (his first take 59 pictures, his wide-grip rep lost). Once a set has counted, its place
  already took such a picture. `onePersonThrownSize.test.ts` holds his first take and his wide-grip rep followed, and three squat sets
  with a picture's size drawn 1.33 times the one before and the next 1.37 smaller each followed and counted as before (each red with the
  mend taken out: 59, 49 and 90 pictures withheld).
- **Measured:** as filmed every judged set counts by eye under each of the seven files, with each person left out too, nothing marked and
  the coach saying only the count; every other movement's video counts 0 under the bench press and is told nothing, as filmed, with every
  set of numbers and under every held replay, the overhead presses, push presses, triceps extensions, curls, sit-ups and squats among
  them, but the one case written below; the overhead press, triceps extension, curl, sit-up, push press and front raise count none of
  the bench videos and tell them nothing as filmed. Under every held replay every judged set counts by eye (30 of 30, 29 where a
  passer-by hides one between reps); each clip's source exactly, nothing marked or said, under every held replay and from a phone on the
  floor (shown, every judged set 30 of 30). The phone's own reading of the 12 new videos (Kd's phone, 826 s, `phone-test --kind bench`,
  kept by `keep-phone-points`) counts, marks and says what the laptop's does on 259 of the 260 proof videos under the bench press, the
  incline coaching video's one difference written on it (reported, never judged), and under the squat 255 of 260, the five open cases
  as before. The small model's gap (shown; the app does not use it) loses 5 of 30 and counts an incline triceps extension twice. The
  lock's numbers (0.95 m, 1.35) are set from six other movements and do not move.
- **A known case, written on its video:** under the bench press the incline triceps extension's first lowering (Incline Dumbbell Triceps
  Extension4, as its video begins), done 1.5 or 2 times as slowly, counts one press: its upper arms drop 39 degrees and its forearms
  stand 30.3 above them at the bottom, at the line; as filmed it is refused for its speed (0.47 s). A line above it (38) refused the
  phone's reading of the close-grip rep at its own clip's place (33.8), a proper press.
- **Written open, each on its video, counted 0 and told nothing, none a clip's source:** Decline Barbell Bench Press (with a suitable
  rack)1, filmed from above his head (as the bar comes down the body check refuses his shoulders and arms, their lengths breaking from
  the top's, 0.83 to 1.6 s, so his one rep is never seen whole; the take change cuts off his second); Close-Grip Kettlebell Floor Press1
  (side on, his upper arms point at the phone at each bottom, the picture refuses them and the 3D points read them 25 to 50 degrees
  above level, so each press reads as dips of 17 to 23 degrees); his barbell bench press clip filmed low from his feet (the picture and
  the 3D points both read his trunk upright, 0 to 1.7 degrees: from there a lying press and a standing press look alike, and "lying
  back" refuses every press).
- **Limits, in plain sight:** "lying back" alone keeps the overhead presses out (every arm rule matches a press lowered to the shoulders),
  and it reads only where the picture or the 3D points give the trunk, so a standing press whose trunk is read nowhere would count; no
  video shows one, and a standing body's trunk is read in every proof video. A phone low at the foot of the bench reads a lying body as
  standing and counts nothing (the clip filmed from there, written open); the movement's own place says raised. A floor press
  whose upper arms point at the phone counts nothing either (`floor_press_kettlebell_1`, written open); its place says the elbows along
  the floor. The incline presser's
  trunk, read from his front right on pictures whose down is not the room's, reads 27.4 at the least against the line's 23.
  Played slower, the triceps extension tells two bench videos one word each and counts neither (the flat bench's hands sliding out
  along the bar, the decline dumbbell press's upper arms unread), written on each as told.
- **What the camera does not check** (each on its page, with why): every mistake of the seven files, so the camera counts the seven and
  coaches none yet: flared elbows (on his one video that shows them flared to 90, the head-end dumbbell clip, the camera reads the upper
  arm against the trunk at 56.9 to 58.1 degrees at the flared bottoms and 52.1 to 58.9 at the tucked ones, in 3D only; the elbows' width
  is not a body measure; the two elbows clips were cut from his recording), bouncing, the hips lifting, the bench's slope (his videos'
  pictures are not level: his incline reads the trunk 28 to 35 degrees from upright on a bench of about 45), where the bar touches, the
  bell drifting to the face, uneven pressing, the wrists, the thumbs, the shoulder blades, the head and the breath, the weight, the spotter
  and getting the weights into place. Try the camera has the seven; none has a Library page yet (the Library's Bench Press, dumbbells,
  waits for the Flat Dumbbell Bench Press's research file).
**As built, the dumbbell chest flies (54n-ii, 2026-12-22; `rulings/2026-12-22-54n-ii.md`).** Kd's Decline and Incline Dumbbell Chest Fly
folders, two exercises on one movement of their own (`movements/chest-fly.json`), each a camera file of its research file's every mistake
with its how-to (voice lines version 25, Kd's recording): the Decline Dumbbell Chest Fly (`exercises/decline_dumbbell_chest_fly.json`, 12)
and the Incline (`incline_dumbbell_chest_fly.json`, 11). **The machine chest fly and the machine chest press are 54n-iii:** measured with
these, a machine fly filmed side on (4 of its 5 videos) reads like a press and the machine press is a press sitting up: neither is this
movement. **The videos:** 7 measured, 6 judged, 14 reps of 5 men, each counted by eye from pictures at 4 a second; 4 men set the numbers.
- **The incline fly's phone goes in front of the bench, a few steps past the feet.** From behind it, where the exercise's own clip is
  filmed, the bench's back hides the body: the model finds nobody in 162 of that video's 275 pictures, cut close, turned upside down or
  asked for weaker guesses too, and it counts 0 of 2 (written open). So the coach says it with the clip on the screen as well
  (`Place.side` "in front": "Place your phone in front of the bench, a few steps past your feet."), before the first set and in place of "No
  reps counted yet", whose words send a member to the picture's angle. The screen says it before the set as well, for somebody with the sound off, and so do
  the kettlebell swings' and the snatch's own place lines (`placeWords`; found on Kd's phone: only the coach said them). The decline's phone goes at the head of the bench, as its clip is; it has no place line of its own yet, so until its
  picture is on the screen the member is told only "where it can see you": the line is 54n-iii's, with its recording.
- **The drive is the upper arms' lean, lowered from pointing up,** the bench press's. **Standing ready:** its upper arms 125 and elbows 127,
  and the hands within 1.2 trunks of each other, which must be read: a fly begins with the dumbbells together over the chest (0.40 to 0.82), a bar
  held at a medium or wide grip never does (1.22 to 1.64).
- **Three things a movement file may say since this job** (`movementDefinition.ts`): **moved**, how far a measure went from where the person stood
  ready, more or less, read in 3D where the picture gives none (at a fly's top the arms point at the phone); **fold**, how far a joint
  closed for each degree the drive went, the same at any depth; and **only**, a rule asked of no rep but those a second reading lies within,
  for another movement told by two things together, either of which a proper rep may do alone.
- **The rules,** set by `movement-check`, each person left out in turn: **depth**, the upper arms lowered at least 57 degrees ("Go lower to
  count."; Kd's people's shallowest 76.81); and match rules, another movement with no word when broken: **hands open**, at least 0.55 trunks
  further apart at the bottom than at the top (flies 0.99, a dumbbell press 0.44 at the most); **hands end wide**, 1.0 or more at the bottom (flies
  1.54, part way down 1.25; his narrow-grip press 0.81, its hands misread nearly together at the top, which counted as a fly under 3 of the held replays without it); **elbows keep their bend**, a fold of 0.95 at the most (a press
  folds its elbows as far as the upper arms come down, 0.98 or more; a fly 0.57 at its bottom, 0.92 part way down); **forearms lean out**, 170 at
  the most, asked only once the arms are lowered 57 degrees (flies 168 there, a press 171 or more); **elbows stay open**, 92 or more over the lower
  half (flies 103 at the least; a seated shoulder press, 81); **trunk still** within 20 and **takes its time**, half a second. All but depth
  are not fitted: each lies between the two movements it parts, its numbers beside it.
- **A fly that stops short is told so.** The first rules were set from full bottoms, and half way down a fly's forearms still stand nearly
  upright: the reviewer turned Kd's 14 reps round at every picture of the way down, and 64 of 85 short ones got no word, 29 of 325 deep
  enough did not count. Turned so with a third of a second's hold, 333 of 333 deep enough count and 79 of 85 short ones are told "Go lower to
  count."; the six others lie 45 to 47 degrees down, as the hands are first read.
- **The bench press counted flies, and no longer does.** Its "elbows bend" let two men's through, 2 of a decline's 3 and an incline's 4 of 4.
  One rule keeps them out, **hands do not open**: 0.9 trunks at the most further apart at the bottom than at the top (flies 0.99 at the
  least), asked only where the forearms lean out, 163 or less (flies 154 at the most, dumbbell presses 171 at the least). A bar's hands stay where they grip
  it, so no grip is too wide; dumbbells that touch at the top open the hands as far as a fly, the forearms upright. (First built on how wide
  the hands are, 1.85 trunks: the reviewer drew Kd's presses on wider grips and it refused them.) Every judged press counts as before: as filmed, each
  person left out, under every held replay, from the floor, and drawn on a grip 0.1 to 0.4 of the shoulders wider on each side, but
  his narrow-grip rep, whose hands are misread nearly together at the top (drawn 0.25 wider they seem to open 0.92, and it is lost).
- **Two limits left:** one dumbbell press drawn with its bells touching at the top and its elbows flared counts 1 of its 3 reps as a fly at 8
  pictures a second, its forearms at 169.4 against 170 (1 of the reviewer's 800 drawn tries; no real press does, under any held replay). And a fly stopped part way under the bench press, its hands not yet 0.9 apart, can still count there as a press (32 of the 418
  turned reps; 153 before this job); one done in full never does.
- **Measured:** every judged fly counts by eye under both files, as filmed, with its person left out, under every held replay and from a phone on
  the floor, nothing marked or said; every other movement's video counts 0 under the fly and is told nothing, as filmed, with every set
  of numbers and under every held replay (7,215 rows for the fly and the bench press on all the other videos), with no
  open row. Every other movement counts none of the flies as filmed.
  The phone's own reading of the 7 videos (Kd's phone, 344 s, `phone-test --kind flies`, kept by `keep-phone-points`) counts and says what the
  laptop's does on all 282 proof videos under the fly.
- **Known cases, written on their videos:** the triceps extension, played a decline fly 1.5 times as slowly, counts one (one forearm opening out
  reads as lowered 43.1 against its 43: it has no line on how far the elbows bend), and tells it "Go lower to count." at 15 pictures a
  second and twice as slowly.
- **What the camera does not check:** every mistake of the two files, so the camera counts the flies and coaches none yet. **"Arms too
  straight" was planned for the incline and dropped by its own condition** (kept only if it never speaks on a proper fly): drawn large at the
  bottom, his "wrong form" video's elbows still bend 35 to 40 degrees (140 and 145), more than the research file's own soft bend, 15 to 30, an
  elbow of 150 to 165. A line would part it from his proper incline flies (101 to 108), but every textbook fly would be corrected with it; no video shows an arm locked straight. The
  engine too refuses a joint's angle for a form line facing the phone (widths alone there, 52b). Kd's three recorded lines for it are kept.
- **The proof table's memory:** `proofTable` plays each other movement's video from a copy of its pictures, so its working readings go with
  its row. Kept for every video at once they came to 3.8 GB of a test's 4 (what the program still held after a forced clean-up at the end of one table), and `movementKinds.test.ts` and `movementKindsLunge.test.ts` ran out with these
  7 videos added; now 2.4 GB, every table the same to the last digit (the squat jump's, the lunge's and the bench press's compared).
**As built, the machine chest fly and the machine chest press (54n-iii, 2026-12-27; `rulings/2026-12-27-54n-iii.md`).** Kd's Multi-Gym Chest Fly
and Multi-Gym Chest Press folders, two exercises on two movements of their own (`movements/machine-fly.json`, `movements/machine-press.json`), each
a camera file of its research file's every mistake with its how-to (voice lines version 28, Kd's recordings): the Machine Chest Fly
(`exercises/machine_chest_fly.json`, 13: the research file's twelve, the too-heavy, short one split in two) and the Machine Chest Press
(`machine_chest_press.json`, 12). Each rep starts the way the machine does, a fly from the arms open, a press from the hands at the chest, so ten pushes
count ten. **The videos:** 9 measured, each counted by eye from pictures at 3 or 4 a second. Judged: one fly from in front (3 reps, its clip's source) and
three presses from in front and to one side (9 reps of 3 men; Press3, its clip's source, is played from 6.0 s, where his hands are first closed on the
handles at his chest, to 15.15). Written open, counted 0 and told nothing: two flies side on, the far hand hidden, and a press filmed almost straight in
front. Reported: two flies under 3 s with no whole rep. With one flyer every line of the fly is written from a stated reason, never fitted.
- **What every movement gets:** a drive may read how far apart two parts are (`drive.measure` "hands apart"; its stillness 0.05 of a trunk, `stillWidth`),
  never the hips' own line, which only a turn changes; and a body measure, **the straighter elbow** (`STRAIGHTER_ELBOW`): of two arms pushing one
  machine's handles, the near one points at the lens and its reading comes and goes on the picture, nearly 60 degrees more bent than the far arm's when
  it comes, which threw the middle of the two and cut one press in two. Where the picture gives neither, the middle of both in 3D. **No reading while
  the likely straighter arm is lost for a moment** (`straighterNow`, round one, 2026-12-28): the far arm, still straight, went unread on the way back, the near one read
  105 where it had read 162, and one press ended and another began: Press3 counted 4 or 5 of its 3 in 14 of 20 copies of the phone's reading with every point shaken
  1 cm, and 4 with the phone 8 degrees or more further round. So nothing is read, for at most 0.4 s, where the elbow read bends 10 degrees or more below what was
  read just before and the arm unread was itself that much straighter then, or still lies so in 3D. The other movements do not read it.
- **The fly is counted from how far apart the hands are,** from open (2.12 to 2.39 trunks) to together (0.32 to 0.35): standing ready, the hands 1.5
  apart or more, the forearms level and the elbows nearly straight; **depth** 1 trunk and **hands together** within 0.9 ("Bring the handles together to
  count."). Another movement, silent: the elbows opening 15 or more (a press), the upper arms past 105 or the forearms past 120 (a dumbbell fly on a
  bench), and **hands stay up**, the forearms at least 40 degrees from hanging all through the rep (read only as the hands met, a kettlebell snatch
  facing the phone counted one at 8 pictures a second).
- **The press is counted from the straighter elbow** opening from the chest (91 in the middle) to nearly straight (158 or more): **depth** 41 degrees, the same with
  each person left out, and **arms almost straight** 125, half way between the two ("Push until your arms are almost straight to count."). Standing ready
  asks for both hands seen, 0.7 apart or more (a fly's meet at 0.53 at the most), the forearms neither hanging nor racked, and the thighs level where
  seen. Another movement, silent: the upper arms not coming up (10), the forearms or the upper arms overhead (140, 123), the hands past 1.7 apart or
  unseen (a fly's open arms; the near arm alone seemed to press while a man rested), and **stays sat down** (a lifter standing up from a clean's catch).
- **Tried and not kept, each measured:** the press from the upper arms' lean (the near arm's reading, 28 to 37 on the picture and 55 to 58 in 3D, came and
  went between two presses, and they read as more: 4 to 9 counted of his 5 under six held replays); each arm by itself (the far arm unread for up to 0.8 s at every lockout, the near one's guesses:
  3 of 5 and 0 of 4 as filmed); a line low enough for the woman facing the phone, whose elbows open 19 to 35 degrees where the others' open 56 to 95 (two presses then
  ran together, or a slow way back was taken as standing ready half way and counted twice).
- **Measured:** every judged set counts by eye under its own file, nothing marked or said, as filmed, with each person left out, under every replay that
  must hold, and done three and four times as slowly; neither is ever counted as the other; every other movement's video counts 0 under both and is told nothing, as filmed
  and under every held replay (7,336 rows on 299 other sets). From a phone on the floor (shown) 11 of the 12 reps count. Every other movement counts
  0 on the nine videos, as filmed and under every held replay; the curl tells one, done twice as slowly, "Curl all the way up to count." (written on it).
  The phone's own reading of the nine (Kd's phone, 306 s, `phone-test --kind machine`, kept by `keep-phone-points`) counts and says what the laptop's does
  under both files.
- **Shaken and turned** (round one; `test/helpers/shakenAndTurned.ts`, held by `machineChestProof.test.ts`): with every point shaken 1 cm afresh, 40 draws of the laptop's reading
  and 40 of the phone's for each presser, and with the phone 6 to 18 degrees further round either way, no press is counted twice; the first of Press2's four is
  lost in 3 of 40 and at most turns (he rests 0.7 s before it, his far arm hidden). The fly counts its 3 in 20 draws of each reading.
- **The form score:** every proper set scores 100, as filmed and under every replay that sets numbers; the rooms are the least the rule gives.
- **Limits, in plain sight:** the fly counts from in front only and the press from in front and a little to one side, where each one's picture shows
  the phone; from the side a fly and a press are one arm going out and back, so neither begins; almost straight in front the arms point at the lens and a press counts nothing. A pec deck with
  pads for the forearms, the elbows square, is not counted: the page says so. One arm at a time is not counted. The fly rests on one man. A seated row
  is the press's arm movement begun from the other end: 54o-i measures the two against each other. The fly's phone may stand about 30 degrees off facing: turned further to one side
  its open hands are read in 3D only and no rep begins (3 counted at 12 degrees more than filmed, 2 at 14, none from 16; the other way 3 still at 40). A press with the hands nearer than about 31 cm or
  wider than about 75 (0.7 and 1.7 of a trunk of 44 cm) counts nothing and is told nothing. After a full first rep, reps that stop well short of the start run together and are told nothing, as in
  every movement (the matcher's quarter rule): a press about 30 degrees or more short of the chest, a fly 0.5 of a trunk or more short of open.
**As built, the rows (54o-i, 2026-12-28; `rulings/2026-12-28-54o-i.md`).** Kd's Bent-Over Barbell Row, One-Arm Kettlebell Row, low row cable
and seated plate loaded low row folders, four exercises on two movements of their own (`movements/bent-over-row.json`, `movements/seated-row.json`),
each a camera file of its research file's every mistake with its how-to (voice lines version 31, Kd's recording): the Bent-Over Barbell Row
(`exercises/bent_over_barbell_row.json`, 6), the One-Arm Kettlebell Row (`one_arm_kettlebell_row.json`, 10), the Seated Cable Row
(`seated_cable_row.json`, 11, the one on weight and range split in two) and the Plate-Loaded Low Row (`plate_loaded_low_row.json`, 10). His fifth folder,
"seated row variation look at vid", is the cable row with other handles (his go to the plan): its two videos, each one man filmed twice in one picture, were cut
into their four views on the laptop, never kept, and make that row's count stronger. The first camera job: no page, picture or clip; the four wait for theirs.
**The videos:** 15, two kept before as other movements' and 13 measured, each counted by eye from pictures at 2 to 6 a second. Judged: 8 bent-over sets of 6
people, 14 rows, and 9 seated sets of 6 people, 40 rows; a plate row filmed by somebody walking round the man is reported.
- **Two movements, measured first.** Bent over, the arm hangs and the elbow goes up: the upper arm turns from 2 to 32 degrees from hanging to 82 to 108, the forearm
  hanging all through. Seated, the arm is held out and the elbow comes back past the body, so the upper arm's lean falls and rises again: there the elbow's own
  angle is the rep, 144 to 180 degrees held out and 40 to 97 pulled (one short first row 115).
- **Each arm by itself** (`drive.sides` "each", the curl's): one arm rowing with the other braced on a bench, two arms on one bar, or the far arm hidden, is one row.
- **The bent-over row** begins only bent over (the trunk 30 to 110 degrees from upright), the arm hanging and all but straight. **Depth** 50 degrees ("Pull your elbows
  further back to count."). Another movement, silent: the elbow not bent (125), the forearm raised as in a curl (65), standing up out of it (the trunk under 20 from
  upright, or moved 45), or the thighs past 60 from hanging: a burpee let down slowly on planted hands draws the elbows back as a row does, its body to the floor (its thighs 76 or more, rowers' 42 at the most;
  found as 54u was taken in: one row counted under a replay or more of each of its four videos).
- **The seated row** begins straight from the arms held out (`startPosition` "left as the rep begins", its stillness 5 degrees), sat down, the back no more than 48 degrees
  from upright, the upper arm 10 to 92 from hanging, the forearm 35 to 112. **Depth** 44 degrees, the same words. Another movement, silent: the forearm turning more than 0.7 for each degree the
  elbow closes (a curl's 0.89 or more, a row's 0.48 at the most), the forearm past 125 or under 45, the arm not come back (62), standing up, the back moved 50.
- **High or low handles (round one, H1).** The start was first set to his four machines (the upper arm 25 to 74, the forearm to 95): drawn with the handles 6 to 10 degrees higher or lower
  (`armsRaised`), sets counted nothing. A row from high handles goes as a chest press machine's comes back, and the arms part them nowhere; the hips do. With the arms held out Kd's rowers' hips read 54 to 109
  degrees, reaching forward, and a machine press's or fly's 110 or more from where it was filmed, the back on its pad. So the hips where the rep began (a reading of its own, `stood`) are at most 130, and at most 105
  where it began with the upper arms 74 or more from hanging or the forearms 95 or more. Handles 14 degrees higher or lower now count on every set but the lowest machine's, which loses one of 5 from 6 lower and
  3 of 5 at 14 lower on the phone's reading.
- **One row, not two (round one, H2).** The phone 28 to 45 degrees further round, the hidden far elbow is read out and back once more as the near arm lets the bar go: seven rows counted eleven. Where a movement
  says its hidden arm may be misread (`drive.hiddenArm`, the seated row alone, both hands on one handle), two arms' reps are one too where one is at most 0.6 as long as the other and at least 0.45 of it lies inside it (`MatchLimits`
  `brief`, `inside`; the misread ones 0.24 to 0.54 as long). Every other movement joins as before: on the curl it took a quick curl of one arm, begun as the other was let down, for part of that one (the re-check, B1). Two arms
  taking turns at the seated row still count two. Past about 50 degrees off side on, the wide bar can still count one too many.
- **One correction, on the two bent-over rows:** the trunk rising 23 degrees or more from where the row began, side on: "Keep your torso still as you pull." after the second. The
  furthest proper row rises 17.1, the camera's room 5.6; nothing is marked on any good row, each person left out too. Drawn on three real sets, rows rising 30 count and are told,
  rows rising 19.5 are not. No video shows it: the coach's own take of it is not read by the model.
- **None on the cable row for swinging the back** (the plan he agreed to): the clip members are shown swings about 60 degrees, his research file allows 5 to 10.
- **Two older movements mended.** The machine press counted 12 of 22 cable rows filmed from the side and a little in front, the way back from a pull being a push: a rep whose
  upper arms end 78 degrees or less from hanging must end with the hips at least 110 ("back on the pad where the arms end low"; rows hold the arms out at 70 at the most, presses end at 79 at the least, their hips 111 to 116).
  Its first line, on the arms alone, lost presses from handles 15 degrees lower (round one, L2). As filmed no row counts as a press; from 20 degrees further in front the rope row still counts 2 or 3 of its 4,
  and from about 40 the row with two handles 1. The curl told rowers "Curl all the way up to count.": "forearm does the bending", the elbow closing at most 1.6 degrees for each the forearm rises (curls 1.12 at the
  most, rows 1.96 at the least). So as filmed; from a phone 10 to 20 degrees further round the rope row still counts 1 or 2 curls of
  its 4, the wide bar 1 or 2 of 7 at 20, and one plate set is told to curl higher (round one, L1). Its "elbow bends" is the tool's 130 now (133), the rows on its list; no real curl reads over 121.3. Their nine camera files go up a version.
- **The tools:** a drive on both elbows is measured in steps of 40 degrees (`MEASURING_ELBOW`); a row standing up can be drawn (`standUpPulling`), and both arms held higher or lower (`armsRaised`); the voice reader takes "freehand" as "free hand".
- **Measured:** every judged set counts by eye under both its files, as filmed, with its person left out, under every replay that must hold but one row written on its video, from a phone
  on the floor, and done three and four times as slowly; nothing marked or said. Every other movement's video counts 0 under both and is told nothing, as filmed and under every held
  replay (8,064 rows), but the three written below; no other movement counts a row under any (7,140 rows), and one word is told (the curl, the rope row at half speed).
- **Shaken and turned** (`test/helpers/shakenAndTurned.ts`): with every point shaken 1 cm afresh, 20 draws of the laptop's reading and 20 of the phone's for each of the 17 sets, and with the phone 8 to 35
  degrees further round either way, no row is ever counted twice; one of the green machine's five is lost in a few draws. Every bent-over set holds its count at every such angle; the seated ones but where `rowsProof.test.ts`
  writes it, angle by angle: four of the nine sets, all with the phone carried the one way. The phone's own reading of the 15 new files (Kd's phone, 810 s, `phone-test --kind
  rows`, kept by `keep-phone-points`) counts and says what the laptop's does on all 18 sets under the four files. Every proper set scores 100, but one whose first row is shorter, 94.
- **Written open, each on its video:** the rope row at 8 pictures a second loses one of 4 (the picture gives neither elbow as he pulls). A pec machine used with Seated Row chosen, filmed from the side, counts
  one: one arm opening is an arm pulling back there, and every line that kept it out lost real rows (from in front it never counts since round one: its hips). A moment of one of Kd's floor
  videos, and one of a burpee at half speed, are told a word by the bent-over row, one replay each.
- **What the camera does not check** (each with why in its file): the back's shape, the shoulder blades, which muscle pulls, the bar's path, flared elbows, a twist, the pace, the pad, the seat, the grip and the weight.
- **Limits, in plain sight:** the bent-over row from the side or up to 35 degrees off where Kd's were filmed. The seated row from the side, to about 45 degrees round in front and about 20 behind; the rope row,
  its elbows high, to about 20 in front. Handles more than about 14 degrees above or below his machines', or above the shoulders, are not tried, and a rower sat with the hips opened past 105 degrees at high handles counts nothing. With the bell in the far hand nothing counts and nothing is said, so the coach says before the first set to hold it in the hand nearer the phone.
  A row with the back nearer upright than 30 degrees never begins.
**As built, the pulls from above (54o-ii, 2027-01-01; `rulings/2027-01-01-54o-ii.md`).** Kd's Multi-Gym Lat Pulldown, reverse grip Lat Pulldown, atraught arm
Lat Pulldown and cable face pull folders, four exercises on three movements of their own (`movements/lat-pulldown.json`, `straight-arm-pulldown.json`,
`face-pull.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 35, Kd's recordings): the Lat Pulldown
(`exercises/lat_pulldown.json`, 14), the Reverse-Grip Lat Pulldown (`reverse_grip_lat_pulldown.json`, 15), the Straight-Arm Lat Pulldown
(`straight_arm_lat_pulldown.json`, 13) and the Cable Face Pull (`cable_face_pull.json`, 12). A camera job: no page, picture or clip; the four wait for theirs,
and their camera is KWAZO Pro's. **The videos:** 12, all new, each counted by eye from pictures at 3 to 5 a second: 14 lat pulldowns of 4 people, 9
straight-arm pulldowns of 3, 4 face pulls of 2, and 2 more filmed from straight behind. Kd took four others out of his folders that day; nothing is kept of them.
- **Three movements, measured first.** All start with the arms held up or out, and none moves like a row. In a lat pulldown the upper arm comes down from 113 to 171
  degrees from hanging to 15 to 54, the hand staying above the elbow. In a straight-arm pulldown it comes down as far with the elbow kept open (150 or more on the
  picture), the trunk leaning 19 to 54 degrees forward. In a face pull the upper arm stays level and the elbow closes, 156 or more to about 70. Either grip of the
  lat pulldown is one movement: the camera does not see which way the palms face.
- **Each arm by itself** (`drive.sides` "each", the curl's), one bar or rope in both hands (`drive.hiddenArm`, the seated row's).
- **The lat pulldown** counts from 74 degrees of the upper arm coming down ("Pull the bar down to your upper chest to count."). **Sat down is what tells it from an
  overhead press lowered from the top:** the thighs must be seen at least 45 degrees from hanging, so this one exercise of the arms needs the legs in the picture
  (`needs` "whole"); asked only where seen, five of Kd's presses filmed with the legs out of the picture counted 1 to 3. The trunk at most 22 degrees from upright as it
  begins, half way to an incline bench's 27 (its flies and presses lower the arms the same way); the knees open 57 or more, half way to a Sots presser's deep squat.
  It begins with the upper arm 110 degrees or more from hanging and the forearm 135. Another movement, silent: the elbow left open (122), the hand below the elbow (67),
  the trunk moving 40, and the hands opening 0.75 of a trunk or more from overhead to the chest: on a bar they stay where they grip it, however wide, and in a fly they open.
- **The straight-arm pulldown** counts from 75 degrees ("Bring your hands down to your thighs to count."; "the bar" until 54p). It begins leaning forward 10 degrees or more, half
  way between the research file's least, 15, and the 5 Kd's front raisers stand within: a front raise lowered from the top brings the arms down the same way. Another movement, silent: the elbow bent at the
  thighs (121), the forearm not down (67), the knees moving 25, the trunk 30.
- **The face pull** counts from 65 degrees of the elbow closing ("Pull the rope to your face to count."). Another movement, silent: the upper arm under 62 from hanging at the
  face, between a machine press's 61 from further round and his least, 64 (a rope row's is 52); the forearm under 107 (the hands at the chest, as a machine press's); the trunk moving 25. One man is filmed
  from the side, so its lines are written from stated reasons, never fitted.
- **In the engine, for the face pull alone today** (no other movement is read arm by arm and may begin so): a movement read arm by arm may begin a rep in 3D where its file says so (`drive.begins`, until now never handed to each arm): from the
  side the picture stops giving an elbow as soon as it closes, and his first face pull was never begun. And a rep seen going out in 3D alone may begin if he stood ready when it was first seen, not
  a break later, when it is believed: with pictures dropped unevenly he was out of the start position too long by then, and one of his two was lost in 17 draws of 60, none since.
- **Three corrections, each tried on every proper rep and drawn, no video showing the mistake.** *Bending the elbows* in the straight-arm pulldown: the forearm's lean past the upper
  arm's by more than 60 degrees anywhere in the pull, side on: counted, and "Keep your arms almost straight." after the second. `form-check` sets 52, and 36 with the clip's own woman
  left out, which marked one of her good reps under one replay: a line that near is not sure of somebody new. *Leaning back* in the lat pulldowns, past the movement's own 40
  ("Keep your back still as you pull."), and *the elbows dropping* in the face pull, past its own 62 ("Keep your elbows high."): refused and told once the set has counted one, as
  the curls' elbows are; one person is filmed side on for each, so no nearer line is set. Of elbows drawn dropped, 18 to 30 degrees are told; 12 and 15, and 35 or more, lose the pull in silence. The lat pulldown has words of its own because the rows' second wording, "Stay bent over",
  is false of somebody sat down.
- **Where the phone goes.** The lat pulldown counts from in front and to one side, from behind and from the side, so no place is named. The straight-arm pulldown and the face pull:
  "side on to you". **The face pull's clip is drawn from behind**, and there the camera guesses the elbow (76 to 139 degrees while he holds the rope still at his face): both his pulls
  count as filmed, at 15 pictures a second and shaken, but one or none with the phone 4 degrees further round one way or 8 the other, at 8 pictures a second, with pictures dropped unevenly or slowed, and a word may be told. So the
  side is said with its picture on the screen too (`Place.overPicture`). From straight behind his back hides both arms: 0 of 2, told only to hold still (written open).
- **Measured:** every judged set counts by eye under its own file, as filmed, with its person left out, under every replay that must hold but the three written on the face pull from behind, and from a
  phone on the floor, nothing marked or said. Every other movement's video counts 0 under the three, as filmed and under every held replay (12,642 rows, and 495 on the leg machines'), and one word is
  told (the face pull, at a clean and jerk's rack under one replay, written on it); no other movement counts or says anything on the 12 (6,300 rows, and 720 under the leg machines).
- **Shaken, turned, at other speeds and other machines:** on the laptop's reading and the phone's, twenty shakes of 1 cm, the phone 1 to 36 degrees further round either way, a degree at a time, and both arms held
  10 and 14 degrees higher and lower all through lose nothing and add nothing on any set but the face pull from behind, two readings of 1,460 aside: on the phone's, one straight-arm pull is lost at 30
  degrees and one not seen whole at 24, each at that degree alone, where the reading goes over from the picture to 3D as the pull begins; from seven tenths of its time to four times it, turned 12 degrees and not, and with an arm or
  both hidden for 0.2 to 1 s about the bottom, no pull is ever two.
- **The phone's own reading,** on Kd's Android, of all 12 (432 s, 2027-01-02): the laptop's count and words on every one, under each of the four files.
- **The form score:** every proper set scores 100, as filmed and under every replay that sets numbers.
- **Round one (2027-01-02; 7 High, 7 Low).** With the phone further round than it was filmed from, other exercises counted as pulls: a machine chest press as a lat pulldown (8 to 28 degrees round, 1 to 3 of 4)
  and as a face pull, an incline fly as a lat pulldown (4 of 4), and a straight-arm pull as a front raise (1 to 2 of 3). Closed by the two start lines and the line on the hands above, the face pull's elbows at 62 in place of 58, and the front raise's
  lean at its start, 15 in place of 20 (its version 4). Every other movement's video, 10 and 20 degrees further round either way, now counts 0 under the three but two, once each at one angle and left written
  (a Sots press; an overhead triceps extension filmed from behind): the line that would refuse either lies where a member's own pull could (`pullsTurnedProof.test.ts`). A proper straight-arm pull at a 15 degree lean,
  the least the research file asks for, was lost in silence; drawn so, all three women now count 3 of 3.
- **The re-check (1 High):** the face pull's first mend read how high the hands stand over the shoulders, in legs; the one man filmed from the side shows none, and drawn with his legs in view he lost 17 and 22 of 25
  good sets on the two readings. Taken out for the elbows' 62, which keeps all 100, legs in view and not. Left written: one press counted once as a face pull at 8 degrees further round on the laptop's reading, and one told
  to pull the bar lower from about 25 to 28, never counted.
- **What the camera does not check** (each with why in its file): the bar behind the neck, the grip's width and the palms, the shoulder blades, which muscle pulls, the back's shape, the pad, the wrists,
  the head, how fast the bar goes back, the breath and the weight.
- **Limits, in plain sight:** the face pull rests on one man filmed from the side, two reps. **A barbell or machine press done sitting down, with Lat Pulldown chosen, would count:** lowered
  from overhead it is the same movement, and no line parts them (Kd's standing presses drawn sat down: 15 of 21 sets count 1 or 2; a dumbbell press's hands mostly open too little to tell). No video shows one. Kd accepts it
  (2027-01-02): it takes picking the wrong exercise. A
  straight-arm pulldown done standing upright (under 10 degrees) never begins, and nothing is said but "No reps counted yet.". A pull that takes over 15 s
  is another movement.
**As built, the straight arms (54p, 2027-01-02; `rulings/2027-01-02-54p.md`).** Kd's Weight-Plate Halo, Kettlebell Halo, PVC Shoulder Pass-Through and Chest-Supported Dumbbell
Reverse Fly folders, four exercises on three movements of their own (`movements/halo.json`, `pass-through.json`, `reverse-fly.json`), each a camera file of its research file's every
mistake with its how-to (voice lines version 37, Kd's recording): the Weight-Plate Halo (`exercises/weight_plate_halo.json`, 8), the Kettlebell Halo (`kettlebell_halo.json`, 5), the PVC
Shoulder Pass-Through (`pvc_shoulder_pass_through.json`, 9) and the Chest-Supported Dumbbell Reverse Fly (`chest_supported_dumbbell_reverse_fly.json`, 5). A camera job: no page, picture or clip;
the four wait for theirs, and their camera is KWAZO Pro's. **The videos:** 13, two of them kept before as other movements', each counted by eye from pictures at 3 to 5 a second: 14
circles of 6 people, 9 pass-throughs of 4 and 7 reverse flies of 3.
- **The halo is counted from the higher arm** (`drive` "higher upper arm lean"), from the weight at the chest. One circle, either way round, is one. **What makes it a circle is that the weight passes
  one ear and then the other:** the arm across the face is the higher first, and the other arm after it, 28 degrees or more each way (Kd's people 52 or more); taken behind the head and back the same
  way, or straight over and down behind, it passes one ear or neither. Count: 80 degrees up, both arms 115 or more at once ("Circle all the way around your head to count."), and where the second arm is never read so, another movement: a one-arm kettlebell push press passed the rest under four replays. Another movement, silent: no arm past
  149, the hands more than 0.82 of a trunk over the shoulders (`hands over shoulders`, a new measure every movement may use: in trunks, so that it is read with the legs out of the picture), the
  hands 1.55 apart, the trunk moving 25, and, where no elbow is folded past 105, the forearms pointing up past 155. That last is for a halo filmed from the side, whose far arm shows for half of the circle: a
  press's forearms point straight up all the way. Tried and not kept: the hands' place round the head seen from above (facing the phone the plate's sides read 0.06 to 0.3 of a trunk from it, and the way round
  wandered), and the elbows alone (from the side a wide plate opens the near one to 157).
- **The pass-through is counted from each arm's way round its own shoulder** (`arms round`, new): 0 hanging, 90 in front, 180 overhead, 270 behind and on to 360. An arm's lean from hanging is the same in front as
  behind, a pipe at the thighs and one behind the hips both 20 to 35, so the way is followed on from picture to picture, in 3D, in the body's own frame. Kd's people go from 0 to 48 round to 336 to 358 and back, whatever
  the phone's place. Over, down behind to 290 or more ("Take the pipe all the way behind you to count.", told from 240) and back over is one; it may take 30 seconds. Drawn on three of them: arms swung in circles
  either way, 1 to 4 seconds a circle, and arms raised overhead and let down, count nothing and say nothing.
- **The reverse fly is counted from each upper arm rising out to the side,** 67 degrees or more ("Raise your arms to shoulder height to count."; the same with each person left out), the body leaning forward 20 or more all
  through, the hands 1.1 trunks further apart than they hung (Kd's people 1.45 or more), the elbows 105 or more (126): a kettlebell row with the elbow thrown out reads 0.85 and 100. Somebody standing who raises the arms to the sides is never ready. Done bent over with no bench it counts the same.
- **Where the phone goes.** The halos count from in front, half turned and from the side, so no place is named; the pass-through says "side on to you"; the reverse fly has a place of its own, `Place.side` "head end": "Place
  your phone in front of the bench, where it can see your face."
- **Three corrections, each drawn and tried on every proper rep; no video shows the mistakes.** The torso moving 20 degrees or more in a halo, seen side on alone ("Keep your torso still.", and past the movement's own 25 the same
  words); the elbows bending as the pipe goes behind, the forearm 55 degrees nearer hanging than the upper arm, side on ("Keep your arms straight."); and the same by 50 at the top of a reverse fly, from in front ("Keep your
  arms almost straight."). **For the last, the form judge may now read the forearm against its own upper arm from in front** (`checkExercise`; until then widths alone): arms held out to the sides lie across the picture there.
- **Changes every movement gets.** A count rule on how far a rep reached may now be one whose unseen reading makes the rep another movement (`seen` "or another movement"), until then a match rule's alone. A rule on how far a rep reached (`at` "reached"), read only where seen, is asked nothing where its readings broke off before its line. The higher arm (`higherNow`) is waited for, half
  a second, while either arm just read well above the other is out of sight, not only the one last read as the higher: with the rising arm hidden for 0.4 s one circle was two. It changes the reading in 1 to 46
  pictures of 43 other kept videos, each time to none in place of the lower arm's. **An arm unread and found again overhead just as the other has come down is the same raise** (`foundAgain`), and the arm that came down is read until it is down too: with one arm hidden for 0.6 s behind the head,
  one circle was two. It changes 5 other kept videos, 1 to 8 pictures each. And the number tool has steps for the two new drives.
- **The straight-arm pulldown mended:** it counted 4 of the 7 reverse flies, straight arms let down in front of a leaning body being its own movement. It now asks that the hands begin no more than 1.75 trunks apart (flies 2.10 to
  2.83; its own people 0.65). Its words say "your hands", since one of them pulls a rope. Its camera file is version 2.
- **Measured:** every judged set counts by eye under its own files, as filmed, with its person left out, under every replay that must hold and from a phone on the floor, nothing marked or said. Every other movement's video counts 0
  under the three and is told nothing, as filmed, under every held replay and with the phone 10 and 20 degrees further round either way. No older movement counts a rep of the 13 as filmed; three say or count
  something under some replays, each written on its video (the face pull; the calf raise, where the phone slid beside a woman).
- **Shaken, turned, at other speeds:** twenty shakes of 1 cm, the phone to 30 degrees further round either way, from seven tenths of its time to four times it, and an arm or both hidden for 0.2 to 1 s about the bottom: no rep is ever two.
  **On the phone** (moto g35, 2027-01-02, its own pose model reading the 11 new videos): every set as by eye, as filmed, nothing said; the same limits as the laptop's, and the halo from the side
  loses one of its two done a fifth quicker. An arm hidden for 0.8 s or more loses the rep and never adds one, but in 3 of 1,080 drawn on the phone's reading, all one circle with an arm gone for a second or more.
- **The form score:** every proper set scores 100, as filmed and under every replay that sets numbers.
- **What the camera does not check** (each with why in its file): the head, the shoulder blades, the wrists, the lower back's shape, the grip's width, how wide the circle or the elbows are, the pace, the weight, the breath and pain.
- **Limits, in plain sight:** the halo filmed from the side rests on one woman; from 35 degrees further behind than side on one of her two is lost. No video shows any of the three mistakes. A set of pass-throughs begun and ended
  with the arms behind counts one fewer than the passes made: each counts as the pipe comes back to the front. The torso's correction is never said of a halo seen from in front. Seen from 10 to 20 degrees further round,
  a reverse fly done with the Barbell Power Snatch or the Bent-Over Barbell Row chosen counts once on one video each.
**As built, the push press and the jerks (54s-i, 2026-12-11; `rulings/2026-12-11-54s-i.md`).** Kd's Barbell Push Press, Kettlebell
Push Press, Barbell Push Jerk and Barbell Split Jerk folders, four exercises on one movement of their own (`movements/push-press.json`),
each a camera file of its research file's every mistake with its how-to (voice lines version 18 with the curls' elbows correction, Kd's recording): the Barbell Push
Press (`exercises/barbell_push_press.json`, 12), the Kettlebell Push Press (`kettlebell_push_press.json`, 12), the Barbell Push Jerk
(`barbell_push_jerk.json`, 15) and the Barbell Split Jerk (`barbell_split_jerk.json`, 17). **One movement, measured first:** from the
rack the knees dip and drive and the arms finish straight overhead; a jerk bends the knees again, or splits the feet, to catch the
bar, which no rule asks or refuses, so the four are twins. **The videos:** 18 in his folders, 5 kept before as other movements'
(54k-ii's three barbell push presses and a push jerk, 52a's fresh kettlebell push press) and 13 measured, and his Kettlebell Overhead
Press1, whose man dips and drives each press from his legs (54k-ii: "a push press, never counted as a press"), now the push press's
own: 19 sets, each counted by eye from pictures three a second and drawn with the model's points (16 pictures, the one lifter
followed in each). Most are cut from continuous sets, the bar lowered straight into the next dip with no still moment in the rack:
a video that begins in a dip or with the weight overhead is played from where the weight first rests at the shoulders, as a live
set begins (the push press's reference from 2.1 s; the split jerk's reference, which opens at the bottom of her dip, from 0.45 s, so
the knees the camera reads for her rep are her split). Reported, never judged: a split jerk that opens in its dip with no standing
before it, and one whose camera slides. Judged: 16 sets of 16 people, 34 reps; 17 people set numbers.
- **The arm raised higher, read whole** (`HIGHER_ARM` in the body measures, every movement's to use): Kd's three kettlebell push
  presses each press one bell with one arm, the free arm held out anywhere from hanging to level, and the middle of both arms read
  a one-arm press at about half its height. "higher upper arm lean" is the arm whose lean reads higher, each on the picture where
  the picture gives it, else in 3D, with that arm's readings as they are (first built as the higher of the arms the picture gives,
  a bell arm read in 3D only as it rose had the free arm's 33 degrees on the picture, and a rep read as back down half way up);
  "higher arm elbow" is that same arm's elbow, never the straighter one, which the free arm held straight would give. The drive is the
  higher arm rising (`read` "either", as the press's); "arms straight" (131) and "arms overhead" (123) read it, the press's lines.
- **Standing ready in the rack:** the knees within 20 degrees of straight, the trunk within 20 of upright, the hips 0.6 of a leg up,
  the higher arm at most 100 degrees from hanging (his people's racks 15 to 92; overhead starts at 123), and the more bent elbow at
  most 120 where seen, with a new reading, "least", the smallest of its measures: a hand at the shoulder while the free arm is held
  out straight. First built on the lower arm at most level, the free arm held low made a bell held overhead read as back in the rack.
- **The legs drive** ("knees dip", a match rule, another movement with no word when broken or unseen): the knees bend at least
  12 degrees, read over the second before the rep and on through the rep to its top, a new place a rule is read (`at` "before
  the bottom"), its furthest, with a new reading, "fall": how far a joint bent below where it stood, never how far it straightened.
  Each piece was measured on a real video first. A one-arm kettlebell presser lifts his elbows into his dip, the arm a third of the
  way up as his knees bend, so the dip is read to the top. The strict barbell presser filmed from behind stands on soft knees (167
  degrees), dips them 7, drives them straight and bends them 15 again as he presses: any change of the knees read him as a push
  press under two replays (farther, tilted right), so a fall, which reads him 7.5. A woman's shallow dip kept her knees past standing
  tall's 160 while her arms sank with the bar, and a man's held its bottom with his bell settled, so each standing was taken at the
  dip's bottom: a new standing now keeps a fall's knees where they stood when it finds them bent more than half the rule's line below
  the straightest it found them standing over the rule's second before, never from longer ago (`carried`; round one: knees locked
  for 1.2 s after unracking and then held soft read three later strict presses as dips of 13, all counted), and a fall is read from the straightest the knees were held still in the moment before or where the person stood
  (`fallFrom`; a passing straightening, a strict presser's knees snapped straight for a third of a second as he re-racked, is no
  reference). Done twice as slowly, a push press's knees straighten and hold still while the arms are still rising, so for this rule a
  person stands still again only with the arms at rest where they stood ready and the knees within the rule's line of their
  straightest (`lastStill`). Set by `movement-check` half way from the nearest strict press, as filmed, to the shallowest push press
  (the nearest strict press 8.4 degrees, the shallowest push press 13.9, as filmed and under the replays that set numbers; 12 to 18 with one person left out); the press refuses a rep whose knees bend past 10 (54k-ii), read over its own moment, so between 10 and 12 a rep is
  neither, and a drawn strict press on soft knees, locked first or not, is never the push press's: a fall's reference is never
  straighter than the joint read over the moment before (the re-check: knees held at 158 or 160, below standing ready's line, so that
  no new standing was taken, read three strict presses from the standing of seconds before as dips of 19 and 21, all counted). A dip already seen past its line stands
  where the knees are lost after it; one never seen deep enough is unseen, another movement.
- **Two mends every movement gets:** a count rule the person already met standing asks nothing of how far a rep tried (a facing
  man's bar in the rack read on the arm whose elbow the 3D points gave at 134 degrees, past "arms straight", and every push press
  of his was silent); and a set may end with the weight held overhead (`lastRep`, as the sit-up's), four of his videos ending so.
- **Measured:** as filmed every judged set counts by eye, with each person left out but the one written (the woman who dips the
  least, 16 and 21 degrees facing the phone, 1 of 2 with herself left out, the line then 18), nothing marked and the coach saying
  only the count; every other movement's video counts 0 under the push press and is told nothing, as filmed and under every held
  replay, with every set of numbers, the strict presses, the halos, the front raises, the squats, lunges, deadlifts, swings, the
  snatch, the clean and the high pulls among them; under every held replay every judged set counts by eye (a passer-by hides at
  most the rep it covers) but the kettlebell man's, written (below); each reference exact under every held replay and from a phone
  on the floor (shown), but the split jerk's one rep a passer-by between reps hides, silently. The phone's own reading of all 19
  (the 13 new on Kd's phone, 411 s) counts, marks and says what the laptop's does: the facing man in the bandana is played from 1.63 s,
  where both readings have the bar down on his shoulders (at 1.6 s the phone's reading still had his arm at 102 degrees, past the
  rack's 100, and he was never ready). The small model's gap (shown; the app does not use it) loses 8 of 34 and counts strict
  presses and a halo. **Under the other movements:** the squat tells six push presses' dips "Go lower to count." (a quarter squat
  to it; 52b-i, kept), written on each; the squat jump counts the drive of two split jerks, the feet jumping 12 and 17 cm into the
  split, and the lunge counts one split landing deep enough on the phone's reading and under five replays (15 and 8 pictures a
  second, uneven, a passer-by, one at the bottom; as filmed the laptop's stops just short, told "Go lower to count."), each
  written open for 54t-ii, whose clean and jerk splits the same way: the lunge and the squat jump read no arms, and a bar held
  overhead tells a jerk from them; the squat jack tells split landings "Go lower to count." and counts one under two replays
  (15 a second, uneven), written; the curl counted the kettlebell push press's free arm, and gained "arms stay low" (the curls'
  section above). A split jerk whose video ends in the dip of a jerk it cuts off is played to before that dip, as such a video is
  (the squat counted it). **Two of GitHub's machines more:** the sit-up's and the hip thrust's proof each on a machine of its own (together 23 minutes on master before the push presses' videos joined
  every table); the squat jump's and squat jack's kinds tests and the lunge's and calf raise's are two files (`movementKinds`,
  `movementKindsLunge`): the four tables together took 3.4 GB of a test's 4 GB as GitHub builds them, and more on the laptop,
  where it ran out.
- **What the camera does not check** (each on its page, with why): every mistake of the four files (56 in all), so the camera counts
  the four and coaches none yet: dipping too deep (his people dip to 98 to 163 degrees, 9 of the 17 past the research files' 120 on
  proper reps), leaning forward in the dip or back at the top (the trunk's lean has no direction, 54k-ii), a pause, the order of the
  legs and the arms, the heels, the bar's path, the rack's elbows, the knees caving, a soft lockout (proper lockouts read 154.5 or
  straighter), the landing, the catch's depth and stance, the split's length and width, the feet, the wrists, the grip and the weight.
- **Limits, in plain sight:** facing the phone a barbell or bell in the rack points the upper arms at the lens, read in 3D only, and a
  rep comes back down only on the picture or once the person stands tall: the push jerk whose video ends as he takes the bar back on
  his shoulders counts 1 of 2 (`open`), and the kettlebell man's last two presses run together at 8 pictures a second and with pictures
  dropped unevenly (`replayOpen`); a live set that pauses in the rack, as both research files ask, stands tall there. A thruster's deep
  squat into a press is 54s-ii's, measured against this movement there. Try the camera has the four; none has a Library page yet.

**As built, the thrusters and the Sots press (54s-ii, 2026-12-12; `rulings/2026-12-12-54s-ii.md`).** Kd's Barbell Thruster, Kettlebell
Thruster and Barbell Sots Press Behind The Neck folders, three exercises on two movements of their own (`movements/thruster.json`,
`movements/sots-press.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 19, Kd's
recording): the Barbell Thruster (`exercises/barbell_thruster.json`, 12), the Kettlebell Thruster (`kettlebell_thruster.json`, 13: his
three videos each hold one bell by the horns at the chest, the research file's goblet thruster) and the Barbell Sots Press
(`barbell_sots_press.json`, 11). Their references, each its clip's source: Barbell Thruster1 (half turned), Kettlebell Thruster.mp4 and
Sots Press Behind The Neck2 (from the front, a little turned). **The videos:** 11, all measured for this job, each counted by eye from
pictures three a second and drawn with the model's points (16 pictures, the one lifter followed in each): 9 thruster videos of 9 people,
26 thrusters judged (Kettlebell Thruster2, filmed from the floor with her feet below the picture, reported, never judged; Barbell
Thruster4, a caption over his shins and feet all through, judged and setting no number), 2 Sots press videos of 2 men, 4 presses. A video
that begins in a squat, with the weight overhead or with a clean from the floor is played from where the weight first rests at the
shoulders; Barbell Thruster2 from 2.3 s, past the play button that sits over his legs for its first second, where the model read a leg
split and the lunge and the squat jack each counted his first squat.
- **Measured first, the worst thing:** before this job the squat counted 20 of the thrusters as squats (it reads no arms) and the push
  press 12 (its dip has no floor), each as filmed. Of the push press's 19 sets the deepest dip sinks the hips 0.39 of a leg (a split jerk),
  the shallowest thruster squat 0.45 (the knees overlap: a split jerk bends them 79 degrees, a thruster 75); a squat's arms climb from its
  bottom at most 79.25 degrees within its moment after, a thruster's at least 87.66, rack to overhead.
- **The thruster is counted as a squat is**, from the hips (`drive` the hips' height), standing tall wherever the weight is: five of the
  nine people lower the bar straight into the next squat and never stand still with it at the shoulders, and their standing is taken at
  lockout. A thruster counts when the hips sink 0.42 of a leg (half way from the deepest push press dip to the shallowest thruster; the
  research files: at least parallel; "Go lower to count." from three quarters of it), the arm climbs at least 89 degrees from the bottom
  ("arms climb", half way from the most another movement climbs, Kd's own squat with his arms raised overhead as he stood, 86.2, to the
  least a thruster does, 92.72), finishes overhead (123) and the elbow straight (131, "Straighten your arms overhead."), the press's lines.
  The squat's own match rules keep their reasons, set from the thruster's people and the squat's (`alsoFrom`, as the squat jump's), but
  "knees and hips together", the squat's own -57 (fitted it refused a heavy thruster of Barbell Thruster4, -50.3). Left out, each measured:
  "feet stay down" (at lockout some come up onto their toes, and its reading wanders 5 to 12 cm over the thruster's second), "feet stay in
  place" (over that second people step after their reps: Kd's squatters' feet read 0.18) and "feet stay in line": a split jerk, a jump or
  a jack climbs its arms too little.
- **What every movement gets, in the engine and the file format:** a reading `climb`, how far measures rose from the rep's own bottom to
  the most they reached after it, read as standing ready reads them and never against a standing a run of reps takes at the top; a place
  to read a rule, `at` "after the bottom", from the deepest frame on through the moment after, its furthest the way the rule asks; a
  movement's own moment after (`after`, ms: the thruster's elbows straighten 0.13 to 0.47 s after the squat stands, and the matcher's 0.4 s
  judged their press half way, so it reads a second and its count comes about a second after the squat stands, after the bar locks out); a place `at` "before the depth", the moment
  before the rep and the rep until it first goes as deep as its depth line; and a fall seen past an "at most" line decides as one seen
  past an "at least" line does, however its readings break off after (a run of kettlebell thrusters, the bell passing her face). From
  round one's review, a reading after the bottom or a climb the camera must see, short of its line where its readings broke off (for
  longer than a break, or the newest frame unread), decides nothing: framed with the head at the top of the picture, a proper thruster
  whose hands rose out of it as the bar locked out was told "Straighten your arms overhead."; it is now told "Keep your whole body in
  view.", as a push press is, or, its arm seen climbing too little, is another movement, silent. A rule read only where seen keeps what
  was seen: a squat's arms that never rose stay another movement under the thruster, silent.
- **Under the squat a thruster's squat counts as a squat (Kd's ruling, round one's review).** Without the bar the camera cannot tell a
  thruster from a squat whose arms rise overhead as the person stands (Kd's own, `usual_v11` 30 to 39 s). Measured on every squat and
  thruster as filmed and under every replay, the arm's climb from the bottom (his, done faster, 86.43; a thruster's least 87.66), the
  elbows' straightening (his 62, Barbell Thruster3's 56), both together (63 against 56) and the elbows' bend at the bottom (82 against
  Barbell Thruster5's 82 from the floor) all overlap: a squat line between them ("no press", 83.5) refused his proper squat done a little
  faster. So the squat is as it was, its camera files with it; a thruster's squat counts (20 of the 26 as filmed, never more than its
  reps, two whose legs a caption covers none), written on each thruster video; and a push press's dip under the squat is told "Go lower
  to count." as 52b-i ruled.
- **The push press gains "dip stays short"**: the hips sink at most 0.42 of a leg, read "before the depth", over the two seconds before the arms rise and on
  until they first pass level: one second let a thruster done twice as slowly through, its squat's bottom earlier; read to the arms' top it
  took in a split jerk's own catch (the hips 0.49 to 0.53 down as the bar locks out, under four replays); read only before the rep it
  missed one woman's first thruster, whose elbows rise in the rack as she sinks so that her rep begins in the squat. It is the job's
  closest line: the push presses' own deepest dip reads 0.41 (0.42 with each person left out), so a new push press or jerk video is
  measured against it first. Its "knees dip" is
  written from its reason, 12, as 54s-i set it (half way from the nearest strict press, 8.43, to the shallowest push press, 13.85): fitted
  again, the thrusters, read part way down by the tool's shallower measuring depth, took its kept-out case away. So the woman who dips
  least (54s-i: 1 of 2 with herself left out, the line then 17) counts 2 of 2. Its four camera files are raised one version.
- **The Sots press** is a press made sitting still at the bottom of a deep squat: standing ready is the squat's bottom, both knees bent past
  75 degrees, the hips 0.4 to 0.8 of a leg above the floor (sitting cross-legged on the floor reads 0.11 to 0.37), the trunk within 30 of
  upright and the bar on the upper back (the higher arm at most 100, an elbow bent past 120); a rep is the higher arm rising 60 degrees to
  overhead (123) with the elbow straight (131), the press's lines, the knees still within 10 (the research file: no leg drive; the press's
  own line) and the hips staying low (0.8). With two men every line is set from a stated reason, never fitted.
- **What the camera does not check** (each on its page, with why): all three count and coach nothing yet. On the thrusters, knees caving
  inward and leaning forward, the squat's two checks, were read on one man's 4 reps and one woman's 2 as filmed (the others face the phone
  or stand half turned), so no line is set; the rest as the push press's (the order of legs and arms, a pause, the rack's elbows, the bar's
  path, a soft lockout, a hard landing, leaning back, heels, the back's shape, wrists, weight). Squatting too shallow is the count's own rule;
  the Sots press's leg drive is another movement.
- **Measured** (each with its proof): as filmed every judged set counts by eye under its own files, with each person left out, nothing
  marked and the coach saying only the count; under every replay that must hold, every judged set counts by eye but one row written on its
  video (Barbell Thruster6 done twice as slowly, her first thruster's arms climbing 87.4, 2 of 3); each reference counts every rep under
  every held replay and from a phone on the floor; every other video counts 0 under both movements and is told nothing, as filmed and under
  every held replay (3,165 and 3,255 rows); every thruster and Sots press counts 0 under the squat, the push press and the press as filmed.
  The phone's own reading of all 11 (Kd's phone, 507 s) counts and says what the laptop does under both movements, the squat and the push
  press.
- **The lock and the turn:** both movements' sets are held inside the lock's room (the thrusters' furthest 0.62 m and 1.16 times against
  0.95 and 1.35, 1,120 setting sets) and never widen it; the turn's furthest set is still 31.2 degrees (1,918 sets), its number 50.
- **Limits, in plain sight, each written on its video:** under the thruster, Kd's own squat with his arms raised overhead as he stands
  (86.2) is 2.8 under its "arms climb", refused. Under the squat, Barbell Thruster4 (a caption over his legs) is told to keep his whole
  body in view by the laptop's reading alone. The lunge reads no arms: Barbell Thruster2's shins read up to 25.2 degrees apart
  beside a caption printed on the floor, which moves the lunge's "legs split" from 29 to 31 by its own rule (`keptOut`); no replay counts it
  then, and the lunge's five camera files go up a version. Barbell Thruster1 is played to 10.6 s, before she lowers the bar to the floor (the video check reads her grow 17% in
  the picture over it). The Sots press rests on two men. The thruster's replay proof is two files, its own videos and the others' (one
  table ran past a test's 4 GB; `underEveryHeldReplay`'s `part`), and each left-out table a file of its own. Try the camera has the three;
  none has a Library page yet.

**As built, each replayed video read once (54x, 2026-12-12; `rulings/2026-12-12-54x.md`).** Until now every movement had a
replay table of its own, in a proof file and on a GitHub machine of its own, and each made and read every replayed video
for itself: 20 of the proof's 26 machines, 226 of its 280 machine minutes a run (`master`'s run of 2026-12-12), growing
with the videos times the movements. Measured that day on the laptop: reading a replayed video's body (the lock, the
possible-body check, the steady points, the measures) takes 145 ms and a movement's own counting on that reading 8 to 12,
so the reading is 95 in 100 of a row's time, and it is the same whatever the movement. **`replayTables`**
(`scripts/movementCheck.ts`) works several movements' tables out together, video by video: each replay's pictures are made
once and their body read once, and every movement counts on that one reading, each with its own camera file where it has
one and with its person left out where the video is its own. Only a replay placed by the reps a movement counted (the two
passers-by, `Replay.byReps`) is made again, once for each different set of reps: for every movement that counts nothing on
the video, once. `replayTable` is `replayTables` of one movement, so every other caller is as it was. The rows are the same
rows in the same order: 1,008 rows of 18 movements on 4 videos took 231 s the old way and 20 s this way, none different.
**Nothing is remembered between runs**, so nothing can be out of date (the job was first written as "the proof remembers
what has not changed": counted run by run from GitHub's own times, that would have saved 34 in 100, and nothing on a run
that changed the engine, as 8 of the last 12 exercise jobs did). **The proof files:** one for each group of videos
(`test/helpers/videoGroups.ts`: the squat's; the squat's kin, set from the squat's people too; the presses; the hinges; the
arms; since 54o-i the chest and back; everyday clips; and "rest", every other video, a new movement's too), each playing its videos under every replay for
every movement (`test/helpers/replayProofs.ts`): the 15 movements of `test/helpers/heldReplayCases.ts`, which holds what
each one's own file held (how many videos, the rows written on other movements' videos, the rows a replay leaves untried),
the two floor-work movements, the squat with its camera file on every other movement, and the weight-plate lunge's file on
every other movement under the shown replays too. Each check is the one its own file made, held to the rows of the group; a
list written for a whole table is held, in each file, to the rows that file plays. `test/replayProofParts.test.ts` holds
what the split could lose: every video in one group and every group with its file, a movement's own videos in one group,
every movement that counts reps with its table, every written row naming a held replay and a video its movement judges,
and as many other movements' videos under each table as its own file asked for. The squat's table on its own videos
(`movementReplays.test.ts`), the holds' and the floor view's are as they were. **The worst thing first**
(`test/replayTables.test.ts`): every row worked out together is the very row worked out alone, as each table was until now
(the old function kept there line for line, its numbers with a person left out set for it alone, never taken from what
the tables kept), none missing, in the same order: a movement whose two people set its numbers,
one set from the squat's people too, the squat's file on other movements, the plate lunge's under all 18 replays; and
the other movements' reps read for several movements off one reading are those read for one alone; a table whose own
replays are not some of those given, in their order, is refused; and `replays.test.ts` holds that only the two passers-by
make other pictures for other reps, on a drawn set of reps and on two real squat sets with the reps the squat counts. **The numbers:** a movement's
numbers with each person left out are set once, in the file that plays its own videos; the other movements' reps they are
kept clear of are read for all of a file's movements off one reading of each video; the proof list is read once a run
(read afresh it is 14 s and 0.9 GB, which every `replayTable` call paid), and what a movement's numbers were set from (5 MB
for each video as each replay, measured) is let go once they are set: several movements' at once ran past a run's 4 GB.
**Measured on the laptop, from zero** (nothing kept): the seven files take 196, 182, 226, 269, 232, 190 and 184 s, 24.7
minutes in all, 2,784 checks. **GitHub** runs the proof on eleven machines where there were 26
(`packages/movement/vitest.config.ts`): three for the replay files, four for the exercises' references, and "person",
"camera", "holds-floor" and "rest" as before: on the job's own pull request the proof took 100 machine minutes where it
took 280, the three replay machines 17, and the whole run 18 minutes from its first part to its last where it took 42.

**As built, the kettlebell swings and the snatch (54t-i, 2026-12-21; `rulings/2026-12-21-54t-i.md`).** Kd's Two-Handed Kettlebell
Swing, One-Handed Kettlebell Swing and Kettlebell Snatch folders, three exercises on two movements of their own (`movements/swing.json`,
`movements/kettlebell-snatch.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 24,
Kd's recording): the Two-Handed Kettlebell Swing (`exercises/two_handed_kettlebell_swing.json`, 9), the One-Handed Kettlebell Swing
(`one_handed_kettlebell_swing.json`, 10) and the Kettlebell Snatch (`kettlebell_snatch.json`, 12). Their references, each its clip's
source, all side on: Two-Handed Kettlebell Swing.mp4 (the blonde woman), One-Handed Kettlebell Swing2 (a drawn man, played from 0.6 s, past
its play button) and Kettlebell Snatch.mp4 (the bearded man, his feet below the picture nearly all through). **The videos:** 9, the 5 kept
before as every other movement's (54l's) and 4 measured, each counted by eye from pictures three a second and drawn with the model's points
(16 pictures, the one lifter followed in each). A rep is from standing tall, down, and back up: a swing set begun bent over the bell counts
from its first top, as a deadlift begun at the floor does. Judged: 6 swing sets of 6 people, 13 swings (the ThinkFit man's video jumps to
another take at 4.43 s and is played to 4.4; he begins it half bent, his trunk 21 degrees forward and his knees at 129 to 143, so his first
swing begins low), and 1 snatch set, 4 snatches. Reported, never judged: the man in the beanie, whose hand-held camera follows him closer,
sliding up to 24 cm a second, so the floor every height stands on moves with it (his hands read 1.79 legs up at the bottom of his first
snatch). Written in plain sight: the woman snatching facing the phone (below).
- **Two movements, each counted from the trunk's lean** (`drive` "trunk lean", toward higher, "either"): the hips fold, the trunk bending
  forward, and stand tall again; read on the picture from the side in every one of the nine videos, the snatch man's feet cut off included
  (his trunk and his near arm read in 247 of 262 pictures, his hips' height in 36). Counted from the shoulders' height instead, the
  deadlift's drive, the swing let squats, good mornings and a lunge in (a squat sinks the shoulders too). Standing ready: the straighter
  knee within 20 degrees of straight, the trunk within 20 of upright and the hips 0.6 of a leg above the floor, the push press's line (two
  of Kd's own floor videos, sitting up with the legs straight, read as standing tall without it); the snatch reads all three only where the
  camera sees them. Nothing is asked of the arms: at the top of a swing the bell floats anywhere from the chest to the eyes.
- **The swing's lines**, each but two set from a stated reason: depth, the trunk at least 24 degrees forward (fitted, a quarter of the way
  back from the shallowest swing, 32.89; "Go lower to count."); "bell swings back" at the bottom, the arm pointing back at least 23 degrees
  from hanging (half way from a hang power clean's bar hanging at the thighs, 13.1, to the least a swing's arm points back, 34.67); "bell
  rises" after the bottom, at least 58 (half way from a deadlift's arms, 43, to the lowest swing top, 72.80); "bell below overhead" after the
  bottom, at most 142 (half way from the highest swing, 124.77, the blonde woman's bell at her eyes, to the lowest snatch lockout, 158.73);
  "hands low" at the bottom, the lower hand at most 1.13 of a leg up, which the camera must see or the rep is another movement (half way from
  the highest swing's, 1.08, to an arms-forward squat's 1.19 and a good morning's 1.20; a good morning's hands hidden behind the head read
  nothing); and "hips sink little" (fitted, 0.36 of a leg). The arm and hand lines the camera must see, or the rep is another movement, silent (under a passer-by, deadlifts and one of Kd's floor videos whose arms it hid were told to keep the whole body in view). Each line keeps out one movement measured on the videos: the hang power clean,
  the deadlifts, the good mornings with the hands shown and hidden, the squats, the snatch.
- **The snatch's lines:** the swing's depth, hands and hips (its "hips sink little" set from the swing's six people too, `alsoFrom`); "arm
  overhead" after the bottom at least 142, the swing's line the other way; "arm hangs" at the bottom, the bell arm at most 91 from hanging
  (half way from the most a snatch's points back, 45.90, to a bench presser's arms pressing up as a passer-by jolts his reading, 136.6, his old
  reference filmed from his feet); both arm lines the camera must see, or the rep is another movement, silent (under a passer-by a swing's arm
  hidden after its bottom was told "Keep your whole body in view."). With its one setting person every line is from its reason or the swing's
  people, so his four snatches are counted by lines he set none of.
- **The moment after:** the swing reads a second past its rep (its bell tops 0.3 to 0.5 s after the trunk stands, a snatch's 0.6 to 0.8), as
  the thruster does; the snatch 1.5 s, the most a movement may (its bell locks out 1.2 to 1.4 s after the trunk stands done twice as slowly),
  so its count comes as the bell drops.
- **What every movement gets:** a reading "after the bottom" with "at most" is the most it reached there (until now the least, which no
  movement read: a bell passing overhead read as kept under the line, drawn in `swings.test.ts`); and `movement-check` sets a line from its
  stated reason with no rep of the movement's own to read it (the snatch with its one setting person left out).
- **What the camera does not check** (each on its page, with why): every mistake of the three files (31 in all), so the camera counts the
  three and coaches none yet: no folder holds a wrong-form video. Refused by the counting, silent: squatting the swing or the hike (the hips
  sinking past 0.36), the swing taken overhead, a snatch stopped short of overhead. Not seen or not set from these videos: the back's shape,
  the head, leaning back at the top (the trunk's lean has no direction standing, 54k-ii), the arms doing the work, the bell's path and its
  landing on the forearm, the hike, twisting and leaning sideways, the shoulder pulled or shrugged, the wrist, the grip, the free arm and the
  weight.
- **Measured:** as filmed every judged set counts by eye under its own files, with each person left out, nothing marked and the coach saying
  only the count; the two swings' files count each other's sets (twins); under every replay that must hold every swing and snatch counts by
  eye (a passer-by hides at most the rep it covers, silently: a swing or snatch whose arm the camera cannot see is another movement); each reference exact under every held replay and
  from a phone on the floor; every other movement's video counts 0 under both, as filmed and under every held replay, but the rows written
  (below); every swing and snatch counts 0 under the deadlift, the good morning, the hip extension, the squat, the lunge, the push press, the
  press and the thruster, as filmed. The phone's own reading of all 9 (the 4 new on Kd's phone, 88 s) counts, marks and says what the laptop
  does under the three files, the deadlift and the good morning.
- **The lock and the turn:** both movements' sets stay inside the lock's room (0.43 m and 1.15 times at most against 0.95 and 1.35, 104 sets)
  and are held inside it; the turn's number stays 50 with them (2022 sets, the furthest 31.2 degrees).
- **Limits, in plain sight, each written on its video:** facing the phone a hinge leans its trunk straight at it, which the picture refuses
  from about 40 degrees in 3D, and a rep begins only on the picture's own reading of the drive (54l-i's finding), so the woman snatching
  facing the phone counts 0 of 2, silent: the swing and the snatch are counted side on or half turned, where their clips stand the phone (a
  phone in front is also in the bell's path). Under the swing, the bearded man's snatch done twice as slowly, his lockout past the swing's
  second, counts two. Under the snatch, whose standing reads the knees and hips only where seen, four videos whose body leaves the picture
  mid-rep (two Romanian deadlifts fading out, two of Kd's floor videos ending at the phone) are told "Keep your whole body in view.", never a
  count; the swing tells the white-room Romanian deadlift so. Under the squat, drawn from a phone on the floor (shown, not held), the man
  by the window's second swing reads as a squat (his knees at 105 degrees, his chest 35 forward; the squat reads no arms, and a sumo squat
  holds its weight between the legs too): written on his video for the squat's own job; as filmed and under every held replay the squat counts
  none of the 13. The snatch rests on one judged man: Kd's call, the camera counts it (*"I
  recommend yes. yes"*). Try the camera has the three; none has a Library page yet.
- **Where the phone goes (round one's review, H1 and H2).** Every one-handed swing and snatch in Kd's folders holds the bell in the hand
  nearer the phone. With it in the far hand, side on, the body hides the arm that holds it, and the camera sees only the free arm, another
  movement's: measured on three of his videos with the bell arm marked unseen, 0 of 2, 0 of 2 and 0 of 4, nothing said (`swings.test.ts`).
  And with no picture of its own an exercise was told "Stand your phone a few steps away, facing you.", false for these three. So before
  an exercise's first camera set the coach now says, where it has no picture (`Place.side` in `apps/mobile/src/camera/setUpGuide.ts`,
  `side` in `CAMERA_EXERCISES`): the two-handed swing, "Stand your phone a few steps away, side on to you." (`place_phone_side_on`); the
  one-handed swing and the snatch, "Stand side on to your phone, the bell in the hand nearer it." (`place_phone_near_hand`), two wordings
  each, Kd's recording; a member changing hands turns round, and where no rep has counted after a while (the line "No reps counted
  yet", 53l) the same line is said again in its place (the re-check's L7: a member who changed hands for the next set). With a picture, "Place your phone like the picture." as before. Every other
  exercise says what it said: the other side-on movements with no picture (the deadlifts, the good morning and others) still hear "facing
  you", for their own jobs.

**As built, the cleans (54t-ii, 2026-12-21; `rulings/2026-12-21-54t-ii.md`).** Kd's crossfit folders Barbell Clean and Jerk, Barbell
Hang Power Clean, Dumbbell Power Clean and Barbell Sumo Deadlift High Pull, four exercises on three movements of their own
(`movements/clean.json`, `movements/high-pull.json`, `movements/clean-and-jerk.json`), each a camera file of its research file's every
mistake with its how-to (voice lines version 25, Kd's recordings): the Barbell Hang Power Clean (`exercises/barbell_hang_power_clean.json`,
5), the Dumbbell Power Clean (`dumbbell_power_clean.json`, 12), the Barbell Sumo Deadlift High Pull (`barbell_sumo_deadlift_high_pull.json`,
11) and the Barbell Clean and Jerk (`barbell_clean_and_jerk.json`, 13). Their references, each its clip's source: Barbell Hang Power Clean1
(side on), Dumbbell Power Clean1 (facing, played from 1.5 s), Barbell Sumo Deadlift High Pull3 and Barbell Clean and Jerk4 (half turned,
played to 11.9 s). **The videos:** 20, the 3 kept before as every other movement's (54l's) and 17 new, each counted by eye from 16 pictures
drawn with the model's points. Judged: 8 clean sets of 8 people, 14 cleans; 5 high pull sets of 5 people, 14 pulls; 3 clean and jerks of 3.
Reported, never judged: two high pulls that reach only the lower chest or the belly, and two clean and jerks whose camera moves.
- **Three movements, each counted from both hands' height** (`drive` "wrists height", a new measure: the two wrists' heights above the
  floor, legs; toward higher, "either"). Standing ready: the arms hanging (the forearms within 45 degrees of hanging) and straight (the more
  bent elbow within 40 of straight where seen), the hips 0.45 of a leg above the floor where seen; each rep is left as it begins
  (`startPosition`), so a set begun at the floor counts from its first pull. The forearms' lean, tried first, is refused on the picture in a
  dumbbell rack facing the phone.
- **The catch ("sink", a new reading for every movement):** how far a measure falls below its highest since the hands were last at their
  lowest, each measure followed alone (side on the far knee comes and goes), from the moment before the rep (1.5 s) until the hands leave
  their top, and only once they are past half way up: the dip before the drive and the scoop at the knees come with the weight still low.
  The hands' lowest is the one just before the rep, within half their travel, never the rep before's way down: a touch-and-go high pull's
  knees bending as the bar goes back to the floor read as a catch.
- **From a phone on the floor (round one, H1),** where most members stand it, the picture refuses the height of hands down by the shins, and
  a rep ended only on the picture's reading: three dumbbell cleans in a row were one long rep, and counted nothing. A movement whose start
  position is left as the rep begins now ends its rep in that position too, every condition of it read and held longer than a break, the
  hands back in 3D. All 16 judged sets count by eye at four leans a real floor phone stood at (6.4 to 14.5 degrees; `cleansProof.test.ts`).
- **The clean's lines:** depth, the hands at least 0.47 of a leg up (fitted; "Catch it on your shoulders to count."); the hands at the
  shoulders (at most 0.2 of a leg below them); the elbows bent (at most 144, fitted); below overhead after the bottom (145); the catch, the
  knees bending again at least 24 degrees, half way between a high pull's most, 12.98, and a clean's least, 35.06 (a catch in a quarter
  squat or higher, the research file's words: a line on the hips' sink refused every light, high catch, round one's H2; a weight brought up
  with the knees hardly giving is a muscle clean, another lift, silent); standing tall from the top on; the weight held (the hands sink
  at most 0.5; a prisoner squat's go down with the body, 0.79). After the bottom, on a line that tells one
  movement from another a reading held for less than a break decides nothing (the 3D points throw an arm overhead for one picture, Barbell
  Hang Power Clean3, which the snatch counted); on a line that judges how far the rep went the most it reached decides, as before (a
  thruster's brief lockout done twice as slowly).
- **The high pull's lines,** each from a stated reason (the number tool finds their reps with a step of its own, `MEASURING_HANDS`: with
  the hips' it read a touch-and-go set as one dip): depth 0.6
  ("Pull the bar up to your upper chest to count."; it said chin until 65g), the hands at the chin (0.3), the elbows leading (141, half way to a one-handed swing's
  148.64), below overhead (145), no catch (24) and no hips sink (0.17), standing tall, the shoulders shrugging (0.19, half way to a
  standing curl's 0.15) and upright at the top (30).
- **The clean and jerk's lines:** the press's arms overhead (123, silent: a clean with no jerk is another movement) and arms straight (131,
  "Straighten your arms overhead."), two lifts in one rep (at least 4 s, the bar back down in it; a split jerk read by it, 3.1 s), the clean's catch (24)
  and depth 0.6. Its rep may last 30 s (`longest`, a new field for every movement; 15 s if left out): Kd's three take 7.7 to 13.2 s.
- **Mended so that no clean is counted** (before, as filmed: the push press 5, the squat 6, the swing 4, the lunge 2, the curl 2, the
  deadlift 2, the kettlebell snatch 1): the swing's arms stay straight after its bottom (79; a dumbbell rack 93.26); the curl's trunk is read
  from a second before; the deadlift's hands stay down after its bottom (0.27 of a leg under the shoulders; its highest 0.38 under, a wide
  snatch grip from the floor, a dumbbell clean's 0.15); the lunge's
  arms stay low (133) and its hands climb little (1.1), and its "legs split" is written as its standard (31); the squat jump's arms stay
  low after its bottom (127; an overhead squat's bar 159.66), so the split jerks' landings 54s-i left to this job (Barbell Split
  Jerk3 and 5) count 0 and are told nothing under the lunge and the squat jump, but the first
  played 1.5 or 2 times as slowly, which the squat jump counts once (written on his video). Their 23 camera files' versions are raised.
- **Measured:** as filmed every judged set counts by eye under its own files, nothing marked and the coach saying only the count; the two
  cleans' files count each other's sets (twins); under every replay that must hold every clean, high pull and clean and jerk counts by eye;
  each reference exact under every held replay and from a phone on the floor; the phone's own reading of the 17 new videos (Kd's phone,
  423 s) counts and says what the laptop does, but four rows written on their videos (`phoneOpen`).
- **Limits, in plain sight, each written on its video:** the push press counts each clean and jerk's jerk once (a split jerk, its twin);
  the deadlift one hang clean's dip (a Romanian deadlift to the knee); the curl one of Dumbbell Power Clean1's two cleans as filmed and one
  of Dumbbell Power Clean3's with a passer-by, the forearms rising from the thighs to the shoulders as a curl's (each line tried against
  them refused a proper seated curl, round one's H3; a clean there is told nothing, by a line of a third kind, "words", which decides only
  whether a refused rep may be told a mistake's words, never the count: the hips sinking into the catch, 0.21 of a leg); the squat a clean's catch on 3 videos as filmed and on 3 more under
  some replays, the squat jack on 3 under replays, and two of Dumbbell Power Clean3's on the
  phone's reading as filmed (Kd ruled 2026-12-22 that a clean's catch counts as a squat, as a thruster's does); two sumo high pulls are sumo
  squats holding a weight between the legs to the squat (54l's H1), Barbell Sumo Deadlift High Pull5 counted 2, High Pull7 short of it by
  0.12 of a degree and once from a phone on the floor (shown); under some replays a sumo high pull is
  counted by the deadlift, the curl and the calf raise, and a clean and jerk played slowly by the high pull; with a passer-by hiding the
  shoulders, whose shrug keeps a raise or a curl out, the high pull counts two plate front raises and an EZ-bar curl (read always, the
  shrug lost the high pull's own reps played slower). A single dumbbell, which the research file allows, is not counted: the count reads the
  middle of both hands (its how-to says dumbbells). A clean and jerk quicker than 4 s, bar down and all, is not counted, silent.
  Try the camera has the four; none has a Library page yet.

**As built, the snatches (54t-iii, 2026-12-27; `rulings/2026-12-27-54t-iii.md`).** Kd's crossfit folders Barbell Power Snatch, Barbell Squat
Snatch, Dumbbell Squat Snatch and Barbell Snatch Balance, four exercises on three movements of their own (`movements/snatch.json`,
`movements/squat-snatch.json`, `movements/snatch-balance.json`), each a camera file of its research file's every mistake with its how-to (voice
lines version 29, Kd's recording): the Barbell Power Snatch (`exercises/barbell_power_snatch.json`, 10), the Barbell Squat Snatch
(`barbell_squat_snatch.json`, 12), the Dumbbell Squat Snatch (`dumbbell_squat_snatch.json`, 12) and the Barbell Snatch Balance
(`barbell_snatch_balance.json`, 11, one of them, a half squat, the counting's own). Their references, each its clip's source: Barbell Power
Snatch1 and Barbell Snatch Balance1 (facing), Barbell Squat Snatch1 (half turned), Dumbbell Squat Snatch4 (side on). **The videos:** 15, all
new, each counted by eye from 16 pictures drawn with the model's points. Judged: 2 power snatch sets of 2 people, 4 snatches; 7 squat snatch
sets of 6, 10; 4 snatch balance sets of 3, 5. Reported, never judged: Dumbbell Squat Snatch2 and 5, the dumbbell in the hand away from the phone,
its elbow read in 44 and 47 of 100 pictures (54t-i's near hand).
- **The snatch and the squat snatch, counted from each hand's own height** (`drive` "wrists height", "each"; toward higher, "either"), so a bar
  and one dumbbell are one movement: standing ready as a clean's (the forearm within 45 degrees of hanging, the elbow within 40 of straight, the
  hips 0.3 of a leg up or more: a lifter sets up at the bar with them at 0.39), the hand still within 0.15 of a leg (`still`: a dumbbell lowered and
  lifted again within half a second is never stiller, and at 0.1 the set was lost with the phone 3 to 8 degrees further round). Their lines: depth, the hands rising 1.0 of a leg ("Take it all the way overhead to count."; the least, from
  the hang, 1.38); the upper arm 115 degrees from hanging or more at the top (a snatch 130.60 at the least, a wide overhead squat 119); one lift
  (below); standing tall from the top on. **The snatch** has two more, each telling it from a pull: the elbows straight (141, the high pull's own
  line the other way) and a catch, the hips sinking 0.1 of a leg or more. **The squat snatch** has two: the clean's own catch, the
  knees bending again 24 degrees or more, so that a high pull is told nothing; and a full squat, the hips sinking 0.36 or more ("Catch it in a
  full squat to count."), between a power snatch's most, 0.31, and a squat snatch's least, 0.39.
- **"One lift", and a new reading for every movement ("held"):** how long, seconds, in one stretch, the body held a position on the way to the
  rep's bottom, a break shorter than a break may be bridged. The position here is the hand at shoulder height with the arm below overhead. A
  snatch passes it in 0.13 to 0.33 s; a clean and jerk rests the bar there 3.87 to 7.13. No other reading parts the two: a snatch caught in a
  full squat holds the bar no higher above the floor than a clean racked by somebody standing. Until this job the clean and jerk counted three of
  the four barbell squat snatch videos; it now asks a rest of 1 s or more ("rests on the shoulders") and the snatches one of 1 s or less, so
  every lift is one or the other.
- **The snatch balance, counted from the hips as the squat is:** depth 0.36, the squat snatch's line; at the bottom the arms overhead (110) and
  straight (104, half way to a prisoner squat's 77); in the two seconds before, the bar on the shoulders for 0.7 s or more ("held") and the hands
  never hanging (at most 0.1 s, "held"); the shins within 22 degrees of each other, half way between an overhead squat's 18 and a split jerk's 27.
- **Begun in 3D where a movement says so (`drive.begins` "either", the snatch balance alone):** from a phone standing nearly upright on the floor she
  drops so fast that the picture stops giving the hips' height before they are half way to the line, and a rep began only on the picture: Barbell
  Snatch Balance4 counted 0 at five of nine leans tried, 3 to 14.5 degrees. Its rep now also begins once the hips have read past that line
  in 3D for longer than a break, the picture refusing them; one picture's 3D throw, or three, begins nothing. She counts at all nine.
- **Never forgotten behind the plates (every movement whose start position is left as the rep begins):** as a bar leaves the floor its plates can
  hide a half-turned lifter's feet, and no height is read without a foot. Over half a second of it the person was waited for afresh, though the
  arms were plainly hanging, and Barbell Squat Snatch4 pulled 1.5 times as slowly counted 0. In the start position the person is now never lost.
- **Two arms' reps joined by the longest they share (every movement read on each arm: the curls, the triceps extensions, the two snatches;
  round one, H1):** one arm's reading went out and back for a picture as the lift began, and the other arm's rep was joined with that stray, the first
  it lay together with; its own arm's rep then counted alone, and with the phone 18 to 26 degrees further round one snatch was two (Barbell Squat
  Snatch1). A rep is now joined with the one of the other arm it shares the longest time with, judged before it, in the same picture or still in progress.
- **Shaken and turned:** no held replay turns the phone, so the snatches' proof does: every judged set on both readings, twenty shakes of 1 cm and the phone to
  24 degrees further round either way, in steps of 2 and less, counts by eye. At 30 one is lost (Barbell Squat Snatch4).
- **Measured:** as filmed every judged set counts by eye under its own files, nothing marked and the coach saying only the count; the two squat
  snatches' files count each other's sets (twins); under every replay that must hold every snatch and snatch balance counts by eye, each
  person's own videos left out of the numbers too; every other video of the 323 counts 0 under the three, but the rows written. The form score:
  every proper set 100, as filmed and under every replay (179 runs, none moved). On Kd's phone's own reading of the 15 videos (898 s of phone time, 50 ms a picture) every set is counted, marked and told as on the laptop, under the four files
  and under the clean and jerk, the clean, the push press, the kettlebell snatch and the squat: no difference to write.
- **Limits, in plain sight, each written on its video:** a dumbbell in the hand away from the phone is not counted (two of Kd's five sets); the
  snatch counts every squat snatch, the same lift caught lower, and a kettlebell snatch caught in a dip (one as filmed, reported; another under seven replays); the squat counts a
  snatch's catch on 7 videos as filmed and a snatch balance's squat on one, and under some replays on 3 more, one of them from the
  floor view too (Kd ruled 2026-12-22 that a
  clean's catch counts as a squat, and said go to a plan that said a snatch's does), and tells two snatch balancers "Go lower to count." as
  their knees give under the bar coming down; the push press counts each snatch balance facing or half turned the same way as the jerk it
  begins as: a line on how far the hips drop would refuse a deep split jerk (0.48 of a leg against a snatch balance's 0.51); a power snatch
  short of a full squat is told so under the squat snatch; the kettlebell snatch counts one dumbbell snatch swung from between the legs, the
  good morning one bend (not since 54q-i) and the calf raise one drive onto the toes of a snatch balance; and under some replays the thruster one power snatch,
  the swing one dumbbell snatch, and the curl's "Curl all the way up to count." is told to one snatch balancer. A catch higher than 0.1 of a
  leg is a muscle snatch, another lift, silent. On the phone's own reading one split jerk (Barbell Split Jerk7, filmed by a sliding
  camera) counts one under the snatch and is told to catch it in a full squat under the squat snatch. A bar pressed up from the upper back and, within 0.6 s, taken down in an overhead squat counts as
  a snatch balance (drawn, on no video): only how long the bar stands overhead parts the two.
- **The coach says where the dumbbell goes:** `Place.side` "near hand, dumbbell": "Stand side on to your phone, the dumbbell in the hand nearer
  it." (`place_phone_near_hand_dumbbell`), the kettlebell's line saying "bell". The Dumbbell Squat Snatch is one hand a set (`changeHandsEachSet`).
- **Their Library pages** came with them (the list of §12.4): checked against CrossFit's pages on the power snatch, the snatch and the dumbbell
  power snatch and Catalyst Athletics' on the snatch balance, BarBend's on a missed snatch and the NSCA's on lowering the dumbbell; ExRx's refuse a reader without a browser and are not named. Starters: the Barbell
  Power Snatch, the Dumbbell Squat Snatch and the Barbell Snatch Balance, one for each movement.

**As built, the bar-facing burpee (54u, 2026-12-28; `rulings/2026-12-28-54u.md`).** Kd's crossfit folder Bar-Facing Burpee, one exercise on
a movement of its own (`movements/burpee.json`), with its camera file of its research file's every mistake and its how-to
(`exercises/bar_facing_burpee.json`, 10; voice lines version 30, Kd's recording). The first camera job (§12.4): no Library page, picture or
clip; it waits for a page job (`waitingForPage.ts`) and is its movement's free exercise. Its reference is its clip's source, Bar-Facing
Burpee4, side on from the end of the bar. **The videos:** four, all new, each counted by eye from 16 pictures drawn with the model's points:
11 burpees of 4 men, all side on. The folder held six; Kd took two out that day, and nothing is kept of them, so no video is filmed from
half in front.
- **The shoulders' place on the picture is the drive** (`shoulders up the picture`, a new measure for every movement; toward lower,
  "either"): a person who stands filling an upright phone's picture lies down with their feet out of the side of it, and no height over the
  floor is read without a foot. Counted from the picture's middle, not its top as the hips' place is, so a body's size misread in a fast
  turn moves it little.
- **Nobody stands still, and one of the four never stands upright:** a burpee starts on the feet with the hands off the floor (the hips 0.6
  of a leg up, the hands 0.5), read on the move as a squat jump's is, with no floor line asked of a drive that stands on none.
- **Its lines,** each from a stated reason, never fitted: depth, the shoulders down 0.7 of a leg, where hands on the floor put them ("Go
  lower to count.", hardly ever said: a rep that never got so low was no burpee, and is another movement with no word, below); **chest
  down**, the shoulders within 0.44 of a leg of the hands (`shoulders over hands`, new: 0.05 to 0.26 on the floor, 0.62 over straight arms;
  "Lower your chest to the floor to count."); **the jump**, 0.16 m ("Jump over the bar with both feet to count."); and, another movement and
  silent, the trunk 50 to 135 degrees from upright (never head down, as somebody who bends to pick up their phone) and both shins 67 or more
  at the bottom (his four's 78 at the least; the most of any other exercise 57).
- **What every movement may use:** a **hop** that ends a rep: how far both ankles rise over the line from where they left the floor to where
  they land, once the person is up, whatever the feet did before. An ankle the camera loses lies between where it was read before and after,
  so a step's standing foot stays down; one it never read on one side of the hop leaves the other to count only as far as the hips rose with
  it. Where no foot was seen to stay down for longer than a break, the camera may have missed the jump, and says so, never that there was
  none. `reached`, the furthest a rep went anywhere it was down; `shortAlways`, a rule told however little of it was done, since somebody
  who steps over the bar has not half jumped it. A rep that ends in a hop is judged as the person lands. It waits for their jump for 8 s of
  standing upright (`after.standing`), and bent over, hands on the knees, for as long as the rep may last, 30 s: tired people rest there
  first. Only a rep that has been the movement until then is waited for, as low as it asks and breaking no rule that says it was another:
  any other is judged another movement, with no word, as soon as the person is up, so squats done with the burpee chosen are three other
  movements in a row and the member is told how to do a burpee (98 of 100 such kept sets). One never jumped is told so at the end of that
  wait, or as they go down again.
- **`travels`, for a movement that carries the person about (the burpee alone):** the lock gives a person 0.95 m round one place, and a
  burpee moves the trunk about 2 m. Lost for a picture or two (0.25 s, not counting the time somebody passes in front of them), they are
  found again anywhere they were followed in the last 10 s, and nobody who comes there later is. Without it one man was somebody else for
  the rest of his set under three replays. Every other movement's lock is as it was.
- **The report's range** is whole for every counted burpee (`quality.range.met`): it counts only with the chest on the floor, and how low
  the shoulders lie on the picture beside another rep's says where the phone stands.
- **Measured:** as filmed each set counts by eye, nothing marked, the coach saying only the count, with each person left out too; under
  every replay that must hold, but one row; from a phone on the floor at six leans, 3 to 14.5 degrees; every point shaken 1 cm, twenty
  draws; the phone 2 to 24 degrees further round either way. Every other movement's video counts 0 under it, and no other movement counts a
  burpee or says a word, as filmed and under every held replay. On the phone's own reading of the four (Kd's phone, 227 s, 69 ms a picture)
  every set counts by eye as filmed, under every held replay, under the twenty shakes and at every turn to 24 degrees. The form score: every
  set 100, none moved.
- **Drawn, since no video shows it:** the jumps taken out, one foot always down: 0, told to jump; six tenths of each jump: all counted;
  stopped in the plank: not counted, told to lower the chest; the standing foot unread for up to 0.4 s of a step, as filmed, and stepped
  over from the floor at 6 to 15 degrees: 0, on both readings; a rest bent over for 1 to 20 s before the jump: all counted; the feet hidden
  through a jump: "Keep your whole body in view.", never that they did not jump.
- **Limits, in plain sight:** the camera does not see the bar, so a burpee that ends in a jump on the spot counts, and landing on the bar is
  not seen; a leap off one foot counts as a jump does. A step whose standing foot stays hidden for 0.3 s or more seen from the floor, or 0.8
  s and more as filmed, may count: of three men's drawn steps one man's did, and another's with it hidden for 1.6 s. Lost whole for longer
  than 0.25 s in the middle of a burpee, the person may be held as somebody else for some reps, as in every movement (the longest real loss
  on the four videos is 67 ms); and a partner doing burpees 1.2 to 2.2 m beside them, right by the bar, read in their stead in the next
  pictures as they are lost, can be taken for them. All four are filmed side on: turned 26 degrees and more by drawing, some reps are lost,
  and the most a member is told is to keep the whole body in view. At 8 pictures a second the fastest man counts 3 of 4 on the laptop's
  reading, not on the phone's (written on his video). A person lying side on needs about 4 m of width, so the phone stands 3 to 4 m away.

**As built, the leg machines (54r, 2027-01-01; `rulings/2027-01-01-54r.md`).** Kd's leg extension, lying Leg Curl, Multi-Gym Leg Curl (done standing) and horizontal leg press
folders, four exercises on four movements of their own (`movements/leg-extension.json`, `lying-leg-curl.json`, `standing-leg-curl.json`, `leg-press.json`), each a camera file of
its research file's every mistake with its how-to (voice lines version 33, Kd's recording): the Leg Extension (`exercises/leg_extension.json`, 11), the Lying Leg Curl
(`lying_leg_curl.json`, 13), the Standing Leg Curl (`standing_leg_curl.json`, 13) and the Horizontal Leg Press (`horizontal_leg_press.json`, 13), the one on weight and short reps
split in two in the last three. A camera job: no page, picture or clip; the four wait for theirs, and their camera is KWAZO Pro's. **The videos:** 11, all new, each counted by
eye from pictures at 2 to 4 a second. Judged: 10 sets of 9 people, 21 reps (the man on the orange lying machine and on the orange standing one taken for one). A fourth lying
video, of the legs alone and then another machine, went out of Kd's folder that day and is not used.
- **Four movements, measured first.** All four are told by the knee with the trunk all but still; what parts them is where the body is and what goes with the knee. Leg extension:
  sat up, the thighs still on the seat, the shin swinging up with the knee. Leg press: the knees drawn up above the hips and the feet out on a plate, the hips opening with the
  knees. Lying curl: face down, the trunk 86 to 96 degrees from upright. Standing curl: the thigh hanging, moving 9 degrees at the most, where the lying one's is read to move up
  to 32 (the far leg, seen for a picture or two behind the near one); one line for both let lunges in or lost proper lying curls.
- **The leg extension and the leg press, each leg by itself** (`drive.sides` "each", on a new measure of both sides, `both knees`, with `thighs lean` and `shins lean`): one leg
  or two, the far one read or hidden. A rep begins with the knees bent, as the machine does, and ready ends under where a rep is told it stopped short (112 and 108 degrees): with
  120, a leg raised over five seconds still stood ready at 118, and a proper rep was cut in two and told to straighten further. **The leg extension** counts when the knee opens
  30 degrees and comes to 125 or more ("Straighten your legs further to count."): a man filmed from a little in front reads 144 with his legs straight, one side on 167. Another
  movement, silent: the thighs under 45 degrees from hanging (standing up), moving 30, or the shin swinging up less than 0.6 for each degree of the knee (`fold`). **The leg
  press**: 45 degrees and to 125 ("Push until your legs are almost straight to count."); silent: the hips not opening (15), the thighs under 60 or the shins under 45 from hanging
  (standing up), the trunk moving 20.
- **The curls, by the more bent knee** (`more bent knee`, and that leg's own thigh, `more bent knee thigh lean`; new measures, every movement's to use): as a standing curl
  reaches its top the curled shin passes behind the knee and the model changes the two legs' names for a moment (82 and 170 degrees, then 158 and 86, then 81 and 176), so the
  curling leg read by its name was three curls. Whichever leg it is called, the curling one is the more bent. **One leg read alone is not taken for it** (`bentNow`) where the two
  legs had just been read 45 degrees or more apart and it is over 10 degrees straighter than the more bent knee last given: that is the standing leg, whatever the model calls it,
  as the curled one hides. Nothing is read then for up to 0.6 s, in 3D either, longer than a rep whose drive goes unread is waited for, so a curl whose top is out of sight for
  half a second and more may count nothing and be told "Keep your whole body in view." (now and then "Curl all the way up to count."), and seldom two (4 of the re-check's 192
  plays with the whole curled leg hidden for most of a second about the top, 37 before); at 1.5 s, a man standing still after his curl was 1.7 s in being found ready (the
  re-check, N1). At 30 degrees apart a lying curl's far leg, misread behind the near for a picture or two, was waited for, and a proper curl lost. **A curl is over only once the
  leg has stayed back for 0.05 s** (`Movement.backFor`, a new field any movement may have): on the phone's reading of Kd's first lying curl the knee on its way down went from 109
  degrees to 150 in one picture and back to 142, and done 1.7 times as slowly that one picture ended the rep and the rest was another (both round one); at 0.15 s ten quick curls
  with no pause ran together. Both count from 60 degrees of closing ("Curl all the way up to count.").
- **Where the phone goes: the side.** From half in front (leg extension1, its clip's source) the roller lies over both feet with the legs out and the model guesses them: with the
  other rules it counted 2 as filmed, 0 to 3 with the phone 4 degrees further round, and told a man his straight legs were not. The shin's swing keeps the camera silent there,
  and the member is told "Stand your phone a few steps away, side on to you.", with the leg extension's picture on the screen too (`Place.overPicture`), since its clip is drawn
  from that very place. The standing curl has a line of its own, "Stand side on to your phone, the working leg nearer it." (`place_phone_near_leg`): with the far leg working, the
  standing one hides it between two curls, and by drawing some are lost.
- **One correction, on the lying curl:** the trunk tilted head down 13 degrees or more from where it lay, at the top of the curl, side on: "Keep your hips down on the bench."
  after the second. Lying, unlike upright, the trunk's lean has a direction. Kd's three people's proper curls tilt it 7.0 at the most; the line is a reason's (hips lifted about
  10 cm), no video showing the mistake. Tried first and not kept: the trunk against the thigh, which read a good first curl 29 degrees off. **Not built, as the plan allowed:**
  rocking back on the leg extension, since near upright forward and back read alike.
- **Measured:** every judged set counts by eye under its own file, as filmed, with its person left out, under every replay that must hold, from a phone on the floor, and done
  three and four times as slowly, on the laptop's reading and on the phone's, nothing marked or said but "Keep your whole body in view." of a rep somebody walked in front of.
  Every other movement's video counts 0 under the four, as filmed and under every held replay, and one word is told (the standing curl, a man standing on one leg who puts the
  other knee on a chair, played slower, written on his video). (21,075 rows, played again under each file changed after them.)
- **Shaken and turned:** every point shaken 1 cm, twenty draws of each reading, no set moves (with the lying curl's stillness at 5 degrees, two draws lost a man's both curls, who
  turns without resting; with 7, a man on the floor drawing his knees up slowly was told to curl further: 6). From seven tenths of its time to four times it, on both readings,
  turned 12 degrees and not, never one more. With the phone carried to 32 degrees further round, either way, no rep is ever two; what counts less there is written in
  `legMachinesProof.test.ts`: the leg extension filmed from a little in front loses its reps from 8 to 12 degrees further in front, silent, and the other from 32; a lying curl
  one of two at 32; a standing curl held at its top out of sight is told "Keep your whole body in view." from 20.
- **The form score:** every proper set scores 100, as filmed and under every replay that sets numbers. What stayed still and how far each rep came back are compared for the leg
  press alone: no set of the other three has reps enough.
- **What the camera does not check** (each with why in its file): the pad, the pivot, the plate, the weight and the stops, the back's shape, which muscle works, locked knees, the
  pace, the toes, one leg against the other (from the side the near hides the far) and pain.
- **Limits, in plain sight:** the leg extension rests on two men's three reps, both filmed a little in front of side on. The standing curl rests on two men. No video shows the
  mistake the camera corrects. Hands moving before a leg press can count as an arm curl or a seated row to those two (leg press3, written on his video). **The camera cannot
  tell:** feet swung idly in the leg extension's seat, the knees between 88 and 118 degrees, from half reps, and tells them "Straighten your legs further to count."; a standing
  thigh stretch, the heel pulled to the seat and let go, from a standing leg curl, and counts it. Curls lowered less far than the first rest (to 135 degrees from a rest at 170)
  count nothing, in silence, as in every movement: back is measured from where the set began. A working leg out of sight each time it bends past about 110 degrees can be told
  "Curl all the way up to count." or counted wrongly: the member is asked to stand with it nearer the phone. A proper standing curl can be refused where the standing leg alone
  goes out of sight on its way down (14 of 128 plays, no video as filmed), and is told "Keep your whole body in view."

**As built, the dips and the L-Sit (54q-ii, 2027-01-02; `rulings/2027-01-02-54q-ii.md`).** Kd's Parallel-Bar Dip, Band-Assisted Parallel-Bar Dip and Weighted Parallel-Bar Dip
folders, three exercises on one movement of their own (`movements/dip.json`), each a camera file of its research file's every mistake with its how-to (voice lines version 34, Kd's
recording): the Parallel-Bar Dip (`exercises/parallel_bar_dip.json`, 8), the Band-Assisted (`band_assisted_parallel_bar_dip.json`, 8) and the Weighted
(`weighted_parallel_bar_dip.json`, 9). His Tuck L-Sit folder is the L-Sit's (both its videos and its clip show straight legs; the tuck waits for a clip), and his Support Hold stays
a plain timer. A camera job: the four wait for their pages, and the Support Hold needs one too. **The videos:** 5 dips, all new, counted by eye from pictures at 4 and 5 a second. Judged: 4
sets of 4 people, 12 dips. Reported: Parallel-Bar Dip2, whose camera zooms with him (its one dip counts).
- **The drive is the upper arms' lean from hanging, each arm by itself** (`drive.sides` "each", `hiddenArm` "may be misread", both hands on fixed bars): 7 to 38 degrees at the top, 90 to
  109 at the bottom, read on the picture in every video, the far arm seen or not. **Nothing is asked of the legs or the floor:** with the knees bent in a band the body's own leg is never
  seen straight, and behind the bars the model guesses the feet.
- **Standing ready:** the upper arm within 50 degrees of hanging, the elbow read and 115 or more (behind a barbell on the shoulders the hands are never seen, and a lunge counted one dip
  with pictures dropped unevenly until it was asked), the forearm within 45 of hanging, the trunk within 40 of upright.
- **Count:** the upper arms to 75 degrees from hanging, 15 short of the research files' level, since the 3D points read an arm up to 16 short of the picture from half in front ("Go lower to
  count." from three quarters of it). **Another movement, silent:** the elbow not bent (120), the forearm past 60 from hanging, the trunk past 65 from upright, under half a second, and
  **hands stay on the bars**, below. No line is fitted: each is stated, its reason beside it, and leaving one person out moves none.
- **The hands' place on the picture, a new measure for every movement** (`hands up the picture`, and each hand's; in trunks, counted from the picture's middle): in a dip the body sinks
  between still hands, and in every pull, row or raise it is the hands that move. Kd's dippers' move 0.01 to 0.10 of a trunk in a dip; the same dips drawn with the body still and the hands
  coming up, as somebody standing draws weights up beside them, 0.60 to 0.90, and that rule alone (0.3) keeps them out, while the hands are seen. It is the picture's own place, so it is compared with nothing in 3D.
- **One correction, on all three:** the thighs swung 32 degrees or more from where they hung, side on: "Keep your legs still." after the second. No video shows it; the line is a reason's (a
  third of the way to level). Proper dips read 10.5 at the most, 14 from 30 degrees further round. From half in front it says nothing.
- **The L-Sit's five lines are stated too** (`fitted: false`, a new mark hold-check leaves alone): the thighs at least 65 degrees from hanging, the trunk at most 20, the knees 150 and the
  elbows 145 or more, the arms within 35 of the trunk. The knees were 140 until round one (H1): a leg raise on the bars done half as fast was timed 2.5 s, its knees giving. Fitted beyond two men, each man alone set lines that timed the other 0, and the phone's reading of one lost half a second. Now both are
  timed as held, each with himself left out and on the phone's own reading, and every other video 0.
- **A hold's and a timer's how-to** is in its movement's file (`howTo`, with the exercise's id word), since neither has a camera file: the coach, the recording's script and the server's
  publishing read it there.
- **Measured:** every judged set counts by eye under its three files, as filmed, with its person left out, under every replay, from a phone on the floor, every point shaken 1 cm (twenty
  draws), the phone to 50 degrees further round either way, and from six tenths of its time to four times it; nothing marked or said. Every other video counts 0 and is told nothing, as
  filmed and under every held replay (359 sets, 14 replays); no other movement counts a dip or says a word to one (2,072 rows). On the phone's own reading of the five (Kd's phone, 188 s, `phone-test --kind dips`, kept by
  `keep-phone-points`) every set counts the same, as filmed and in every one of these. The form score: every set 100.
- **The worst thing:** climbing down from the bars, and back up onto them after up to 10 s, counts nothing and says nothing (his own support hold's end, and drawn back).
- **What the camera does not check** (each with why in its file): how deep is too deep (the shoulder's own), shoulders shrugged or rolled forward, dropping fast, flared elbows (from the side they
  point at the camera), the chest and the head, a bounce, the band, the weight and its chain.
- **Limits, in plain sight:** on bars low enough to stand between with the shoulders well over the hands, stepping down and jumping up again within 15 s may count one. An arm out of sight for
  more than half a second at the bottom leaves that dip uncounted, told "Keep your upper body in view." A bench dip counts as a dip. Somebody standing who draws the arms back as in a dip, the hands
  going out of sight a quarter of the way, can count one: asked to see the elbow at the bottom, real dips with the hand hidden there were lost (round one, L2). Somebody sat on the floor or on a seat with both legs held
  straight out, the hands by the hips, can be timed as an L-Sit (the leg extension machine from 30 degrees further round, 2 s), and so can a leg raise on the bars done three times as slowly as filmed, or one and a half times as slowly with the phone 30 degrees or more further round (1.0 to 1.3 s on the phone's reading, 3 to 4 s on the laptop's): the bars are no body point.

**As built, the leg raises and the reverse crunch (54q-i, 2027-01-02; `rulings/2027-01-02-54q-i.md`).** Kd's three captain's-chair folders, his two parallel-bar ones and his Decline-Bench Reverse Crunch,
six exercises on two movements, each a camera file of its research file's every mistake with its how-to (voice lines version 36, Kd's recording). On `movements/leg-raise.json`: the Captain's Chair Knee Raise (5
mistakes), Oblique Knee Raise (13) and Straight-Leg Raise (7), the Parallel-Bar Knee Raise (9) and Leg Raise (10). On `movements/reverse-crunch.json`: the Decline-Bench Reverse Crunch (14). A camera job: all six wait
for their pages. **The videos:** 17, counted by eye from pictures. Judged: 14 sets of 12 people, 31 raises; 3 sets of 3 people, 9 curls. Three of the bars' videos are on a captain's chair and count for it. One reverse
crunch is two good parts of its video joined (Kd's word, that day). Captain's Chair Straight-Leg Raise2 went out of his folder that day and nothing is kept of it. Two reverse crunches whose hips stay on the bench are held as what must NOT count.
- **The leg raise's drive is both thighs' lean from hanging** (`thighs lean`), begun in 3D or on the picture. **Standing ready:** the thighs within 35 degrees of hanging and neither past 45, the trunk within 35 of upright, the upper arms within 60 of hanging.
- **Count:** the thighs to 75 degrees from hanging, 15 short of level as the dip's line is (Kd's ten people whose videos set numbers reach 87 or more); short of it, "Lift your legs higher to count." **Another movement, silent:** either leg left hanging while the other comes up
  (a step-up, a march), the body going down the picture (sitting down, a squat), the shoulders rising, the hands leaving their hold, the trunk past 50, under 0.3 s. Every line is stated, its reason beside it, and leaving one person out moves none.
- **The body's place on the picture** is read from the picture's middle (`hips over the middle`, new, beside the shoulders' own): counted from the top, a leg read 3.5% shorter between two raises sent hips hanging still 0.09 of a leg down, and a raise was lost.
- **One correction, on both straight-leg raises:** the shin folded back 52 degrees or more from the thigh's line at the top, side on: "Keep your legs straight." after the second. Kd's own knee raises, done with a straight-leg raise chosen, are all marked; his proper ones never, to 50 degrees further round.
- **Tried and not kept:** the oblique's "Lift your knees toward one side.". His one raiser's knees go 0.19 to 0.38 of a trunk to the side in 3D, and straight raises by others up to 0.17.
- **The reverse crunch's drive is both hips closing** (`both hips`), lying with the head at the high end (the trunk 45 to 84 degrees from upright), the hands behind the head. **Count:** the hips close by 26 degrees AND the trunk tips by 13 as the hips leave the bench; the legs alone are told "Curl your hips off the bench to count."
  The woman whose hips stay down reads 8 to 12, good ones 22 to 48. **Another movement, silent:** the head end coming up 15 degrees or more (a sit-up), under half a second.
- **The good morning needs its trunk to lean** (20 degrees at the bottom, new; its version 4): a captain's chair straight-leg raise seen from the front counted as one. His good mornings lean 33 to 76, that raise 2 to 13.
- **The next rep may begin half way back** (`nextRep`, new, these two movements alone). A rep was over only once the drive was back within a quarter of the way to where the person first hung, or still: ten raises drawn with the legs lowered to
  32 degrees from hanging, and no pause, were one long rep and none counted, where his people lower theirs to 31 at the most. Now a rep that reached its depth is over too once the drive has come half way back, for a tenth of a second, and goes out again, or stays
  there still for a second: ten of ten drawn, lowered to 32, 36, 40 and 44 degrees, the knees to the hips or to the chest, at 1.5 to 4 s each; and each of his people's own first raise, lowered a third of the way short and up again five times, five on both readings at 1.5 s each or slower. The form score says "Legs not lowered". **Not tried on the older movements** (`handoff/2027-01-02-54q-i.md`).
- **After a stop on the way down the next rep begins only as the limb goes out again from there** (round one, H1): a raise stopped for a second half way down was over, and the legs let down the rest of the way were a second one, counted or told to lift higher. Stopped for 1.3 or 2 s at a fifth to two thirds of the way,
  every set on both readings counts its own and nothing is said.
- **The engine:** a rep that may begin in 3D (the face pull, the snatch balance, the leg raise) no longer waits afresh after one picture with nothing read: on the phone's own reading a raise towards the phone was begun on its way down and told to lift higher. How long a position was held may be read over the whole rep, how far a measure moved at the furthest the rep reached, and the furthest from the rep's own pictures alone, so a next rep begun at once is no "unseen".
- **The worst thing:** sitting down and standing up, stepping up, climbing off the machine: nothing counts and nothing is said (`legRaises.test.ts`, its first tests).
- **Measured:** every judged set counts by eye, on the laptop's reading and the phone's own (387 s, `phone-test --kind leg-raises`): as filmed, under every held replay, from a phone on the floor, every point shaken 1 cm (twenty draws), the whole body
  drawn in the picture, a limb out of sight for up to a second, the raises to 50 degrees further round and from seven tenths of their time to three times it, the curls to 24 degrees and to twice. Every other video counts 0, as filmed, under every held replay and 10 and 20
  degrees further round, and is told nothing but the rows below. The form score: every proper set 96 or more.
- **Limits, in plain sight:** all five raises are one movement, so a knee raise counts with a straight-leg raise chosen (and is told to keep the legs straight, side on). A raise quicker than about one in a second and a quarter, turned round sharply with the legs still at 40 degrees, may be lost, with no word. **A foot put up on a step while
  the standing leg is never seen may count one raise,** or be told to lift higher: the camera reads one leg then, as it does a raise whose far leg is hidden (no video reads so as filmed; `step_up_dumbbell` does with that leg's points taken out). On the phone's reading alone one oblique raise counts a squat jump, with the squat jump chosen. A strict straight-leg raise
  done with another exercise chosen is never noticed as another movement (53n): only the hips bend, and one part of the body alone is never taken for one. A raise at four times its real time (over nine seconds) may be lost. **The reverse crunch is counted side on:** from 30
  degrees round one may be lost, past 40 one may count two, and at six seconds a rep one man is told once to curl his hips. Told a word, never counted: the two crunches whose hips stay down (as they should be), a decline sit-up from 10 to 20 degrees further round, a man at a
  preacher bench at half speed, a man at an incline triceps extension as somebody passes. A leg raise on the bars slowed to one and a half times its time is timed by the L-Sit for the seconds its legs are level (4 to 6 s over three): for that long it is one.


### 12.6 The coach's voice (added to §11.8)

**Amended 2026-12-16 and 2026-12-17 (Kd, `rulings/2026-12-16-53j-plan.md`, `rulings/2026-12-17-53j.md`):** encouragement and an
exercise's how-to may be said by the clock in a rest, and an encouraging line may fill a long silence during reps. Every line
that says what the member did (a correction, "Good form") stays only for what the camera has just seen, as below. A line heard
every set has many wordings, not two or three, since a member who trains every day tires of one.

**As built, the coach through the whole workout (53j, 2026-12-17).**
- **The rest's lines go by the workout's clock** (`WorkoutCoach`, `apps/mobile/src/camera/workoutCoach.ts`, pure), however the set
  was counted: from each press and tick of the workout (`RunStoreSetup.heard`), its screen up or put away. As a set ends: "Set
  complete." (or the camera's "Set complete. Great form."), then, where a rest of 30 s or more follows, "Rest." and one line of
  encouragement (none after "Great form.", nor after a set ended with nothing done); the workout's last set "Workout complete." alone. Near the rest's end: 19 s before it
  "Next exercise." and its name where another comes, then how to do it; 14 s before it how to do the same exercise; 5.5 s before it "Get ready.",
  where the next set begins by itself (not before the question how an exercise is counted, nor before Follow along, whose own
  timer says it). Between them nothing. A rest under 30 s before the same exercise has the set's end and "Get ready.". **A new exercise is
  always announced, whatever its rest** (Kd, whose rests were 15 s: *"the next exrcise and how to do it etc is not talking when
  after a rest a new exrcise comes"*): in a rest under 30 s right after the set's end, "Next exercise.", its name and, from 15 s, how
  to do it, with "Get ready." only where it has room (from 22 s, or where no how-to is due); a rest cut short before the exercise was
  announced announces it at once. With no rest, "Set complete." and, where another exercise begins at once, "Next exercise." and its
  name; where the camera counts it, its own screen says the rest once it sees the person (53l, below). Skip
  rest, Pause, End and Skip exercise stop the voice; a clock read more than 1.5 s late says nothing (the app away); paused or with
  sound off nothing is said. A set followed with its clip has "Set complete." from its own timer and the rest's lines once the
  person has given their reps. The clips fit their places: a test holds the longest recorded ones to it.
- **During reps** (`Coach`): on the first counted rep after four with nothing said, and at least 6 s of silence, "Keep going." (a
  set of 20 at its 5th and 15th; a set of 10 hears what it did before); never on a rep the camera saw a mistake in, nor one rep
  before praise is earned. After a line the next rep is quiet, unless what is due must be heard: a rep's reason, a correction, the
  answer to either ("Better.", "That one counts.") or "Last one."; "Halfway." and "Two more." are left out then, and praise and
  encouragement also give way to a count line due on the next rep. Every set of 1 to 60 reps, its form seen or not: never more than
  five counted reps with nothing said, never two running but for "Last one." (`coach.test.ts`).
- **During a hold:** "Halfway." from 20 s as before, and "Keep holding." after 15 s held with nothing said, never within 5 s of
  "Halfway." to come or of the end.
- **The wordings:** every line said each set has 6, the encouragement at a set's end 17, "Keep going." 10, "Keep holding." 5 (none that says how the
  member did: round one, L3). How often a line was said is
  kept for the whole workout (one map, handed to each set's `Coach`), so every wording is heard before one comes back; the order is the
  workout's own, worked out from its id (`wordingAt`). Until 53j each set counted from nothing, so the second wordings of the count's
  lines were never heard.
- **The how-to** (Kd, 2026-12-17): counted as said only once its clip is heard to the end, so one cut off by Skip rest or Pause is still
  owed; once in a workout at most. **Where the exercise starts it is said in every workout** (Kd, 2026-12-22,
  `rulings/2026-12-22-53n.md`; in the first three alone until 53n): a workout's first exercise as its first camera set is set up (54a),
  every later one in the rest that names it, after "Next exercise." and its name; said in one of the two, not in the other; missed there (Skip
  rest, Pause, sound off, a rest too short, its clip not come yet), in the next rest between its sets (round one, L1). A workout's first
  exercise counted by hand, which has no such start, has it between its sets in the first five workouts with
  it, then no more until it has not been done for 30 days (`howTos.ts`; a file of the person's own on the phone, never sent, removed with
  the account).
- **Later exercises** need nothing: an exercise that joins the Library with a camera file says its `cue` in the rest (a test holds
  each to it); one counted by hand with no how-to recorded has the rest's other lines.
- **The player** (`VoiceQueue`) says several clips one after the other. A line of the camera's that comes meanwhile is said between two
  of them, so the next exercise's name is never lost to "Hold still for a moment." (round one, H5); a set's end takes the place of all
  that waits; a rest's line goes behind. A clip has
  a player of the phone's only while it is said (`OneClip`): until 53j each clip heard kept its own, an ExoPlayer with its decoder and
  sound track, for as long as the app was open, which many wordings would have turned into dozens. The 279 clips were about 10 MB in
  the app; since 53k it holds 3.3 MB of them (below).
- **Every clip is as loud as every other** (Kd: *"some sound are loud some are very low even when the volume is same level"*): -16 LUFS to
  1 LU, measured on the kept file itself, written in `heard.json` and held by a test. Until 53j `voice-cut` evened them with ffmpeg's
  loudnorm, which fails on anything shorter than its 3 s window: all 68 clips of 3 s or more were right, 183 of the 211 shorter ones 1
  to 54 LU too quiet ("That one counts." all but silent) since 53b-i. The tool now sets each clip's gain from its own measured
  loudness, holds its peaks under -1.5 dB and measures the result. `voice-cut --find <recordings>` looks for every wording with no good
  clip by its words, in any recordings, in any order; the original recordings are kept in `measured/voice-recordings` (outside git).

**As built, each exercise's own voice downloaded (53k, 2026-12-17; `rulings/2026-12-17-53k.md`).** An exercise's name and its how-to are
not in the app: the app stays the same size however many exercises there are.
- **Where they are:** in git beside the lines they say, `packages/movement/voice/clips` (`voice-cut` puts each clip where it belongs),
  so they go up with the server's own image and nobody copies them. The app's own clips, every other line's, stay in
  `apps/mobile/assets/voice`. Asked for as a picture is, by their own sha256, at the same address (`/v1/library/media/<sha256>.m4a`,
  signed in, and only where a published exercise names it).
- **Which clip is whose** is never typed: publishing reads it from what each clip was heard saying (`heard.json`), the name from the
  exercise's own name line, the how-to from the clip heard saying the very words of its own camera file's `cue`
  (`exerciseVoiceOf`). The Library's entry carries both files (`voice`), a workout keeps them from its Start, and the coach says
  those files and no others. An exercise that joins the Library later needs nothing more than its recordings.
- **When it comes:** by itself, with nothing pressed and nothing shown: as the exercise's page opens (Start is on it), as it is added
  to My Workout or My Workout opens holding it, and as a workout starts; one that has not come is asked for again at each set's end.
  A line of its own for the voice, two at a time, so that it never waits behind pictures and clips.
- **Not here yet, or no internet:** that line is left unsaid, "Next exercise." still said, and the how-to stays owed.
- **Try the camera** (a folder's copy alone) has every how-to built in, since most exercises whose camera work is done are not in the
  Library yet. A release build leaves them out (`tryClips.ts`): 142 clips in its bundle, 3.3 MB, none of them an exercise's.
- **On a member's phone (53k):** about 0.1 MB an exercise, 0.35 MB with its picture and clip (measured on the 13 that have both): about
  70 MB for all of 200, kept only for the exercises they open or add.

**As built, the coach says where the phone goes (53l, 2026-12-17; `rulings/2026-12-17-53l-plan.md`, `rulings/2026-12-17-53l.md`).** For
somebody who has never used the camera, from the moment its screen opens until their reps count (`SetUpGuide`,
`apps/mobile/src/camera/setUpGuide.ts`, pure). Each line only while what the camera sees calls for it:

| When | The coach says (its first wording) | How often |
|---|---|---|
| The camera screen opens | "Place your phone like the picture. Match the same angle." | the first camera set of an exercise, in its first three workouts, then again after 30 days without it: counted beside the how-to, by itself (`placeOf`, the same file) |
| The person is seen | how to do the exercise | the first camera set of an exercise, in every workout (53n), unless the rest before said it; never now to an empty room |
| 8 s after the phone stands (or after it was told where to), nobody seen, or a part the exercise needs out of the picture for 2 s | "Step back until your whole body is in view.", or "upper body"; "Move the phone back until ..." where the person cannot step back; "Move the phone back, or turn it on its side." where turning it would hold them (53q-ii, below) | once a set |
| All of them seen, 6 s out of the start position | "Copy the starting position in the picture." | once a set |
| 20 s in view, moving (`Stillness`), no rep counted | "No reps counted yet. Make sure the camera sees you from the same angle as the person in the picture." | once a set |

- **What the camera needs, and who moves, is each exercise's own** (Kd: *"some exercises do not need whole body"*): `needs` and `spot`
  in `CAMERA_EXERCISES`, which the app does not compile without, and a test holds each to its movement's own words. "Upper" for a
  movement that reads the arms and the trunk alone (the curl, the triceps extension, the bench press), whose rep lost from view
  now says "Keep your upper body in view."; "fixed" at a bench, a machine, a box, a rack or a loaded bar, or lying on the
  floor: nobody with a bar on their shoulders is told to walk backwards.
- **Out of the picture is not hidden** (`inPicture`): the model puts a part past the picture's edge outside it, or says it is not
  present; one behind a bench it puts inside, present. Only the first is told.
- **An exercise with no picture** (the barbell curl, 2026-12-17) has lines of its own that name none.
- **Nobody who cannot step back is told to, by any line:** lost from view in the middle of a set they hear "The camera can't see you." alone,
  never its other wording, "Step back into view of the camera." (round one, H1: the line is older than this rule).
- **Somebody else in the picture is not them gone:** while another body is held back as a stranger, "step back" waits (round one, H2).
- **Moving or still** (`Stillness`): two of the shoulders, hips and knees past 6 cm, or, where an arm drives the movement, a hand past 20. One part
  alone may be the model's guess of one it cannot see: a barbell squatter standing still had a hidden elbow and wrist wander 14 and 16 cm.
  Real people standing moved 2 to 5 cm, and 4 to 13 of a hand; a calf raise rises 7 to 13, a hand in an arm's rep goes 16 to 73.
- **Silent** to somebody standing still however long, whose reps count, during a rep, after a rep was told why it did not
  count, and while the voice says anything else (`soundNative.speaking`); a hold, which has no reps, never hears the last. Nothing is dropped for
  having waited. The screen shows the same words, sound on or off, for as long as they are true ("No reps counted yet. Use the
  same angle as the picture.", since the coach's own line is too long to read from 3 m).
- **Where the numbers come from:** on the kept videos of proper reps the longest anybody took to get into position, once in view, was
  4.0 s, and from ready to the first counted rep 10.2 s; Kd stood in his place 3.5 s after putting his phone down.
- **"Keep the phone still."** waits until 8 s after they were told where the phone goes: it is moving because they are putting it there.

**As built, how to do it after three other movements (53n, 2026-12-22; `rulings/2026-12-22-53n.md`).** Kd: *"after three movements in a row
that are not the exercise, the coach says how to do it, once a set"*. The one word another movement gets: the exercise's own how-to (its
`cue`), never that the movement was wrong, and it still counts nothing. For every exercise the camera counts by reps, with nothing of its
own to set: one that has no how-to recorded fails a test.
- **The whole body is watched, not the chosen exercise's drive** (`RepeatedMovement`, `packages/movement/src/movement/repeated.ts`;
  `CameraFrame.others`). The matcher reads one joint: to a squat, somebody curling a bar stands still. Of 2,352 pairs of a kept set of
  three reps or more and another movement chosen, the matcher saw three others in 508 (22 in 100); this sees them in 2,148 (91). Of
  the rest, 72 are two calf raise sets, too small (7 to 13 cm) to be told from standing, and one short floor press; most others are made
  before the camera has read the person standing still, through the chosen exercise's own start position and depth.
- **What a movement is:** one of the big parts (hips, shoulders, trunk, knees, upper arms, forearms, elbows, hands) goes out at least so far
  and comes back, in 0.5 s or more, with a second part moving in the same time, since the model guesses at one hidden part alone and
  no exercise moves only one. An arm goes further than those of somebody at rest: Kd, standing with his hands on the move, swung his
  upper arms 38 degrees and his forearms 50 (`usual_v02`), so theirs are 50 and 60. **Three in a row:** each at most twice as far and 2.5 times as long as the one before, at most 4 s
  after it, begun in the same place (30 cm across, 15 in 100 of the body's size), so that a towel, a hand to the face or a walk to the
  phone is not an exercise done wrongly.
- **The matcher has the last word.** A rep it judged the exercise's, counted or told why not, ends the run, and nothing is said while a
  rep is under way. Until it has read the person standing still it judges no rep, their own proper ones neither (round one, H1: walked
  back from the phone and begun at once, 13 of 98 proper sets were told): a movement from the exercise's start position to its whole
  depth and back may then be a rep, and ends the run too (`MatchFrame.unjudged`); and after the phone is knocked in a set whose reps
  counted, all they do is taken for theirs until they are read standing again.
- **When it is said** (`SetUpGuide`): in any workout, the how-to heard before or not, reps counted before or not; once the voice is quiet and
  the camera waits for nothing else; movements made while the how-to is said (8 s) are not the three. "No reps counted yet." (53l) comes
  after it, 8 s later than it would. The screen shows the coach's own words for the same 8 s, sound on or off.
- **Never to somebody doing it properly whose reps count:** the first picture held a second, as somebody who stands still first: as filmed,
  one of the 234 kept sets counted by eye, a bench press filmed from the feet of which the camera counts no rep; as a phone sees them (8
  pictures a second, uneven, shaken, the chip's gap, a passer-by, twice as slowly, from the floor: 1,629 sets), 10, of four sets: three of
  which the camera counts no rep then, and a kettlebell thruster from the floor, one of three. Begun at once, with no picture held: 2 of
  234 at 8 pictures a second, 3 at 15 and uneven, 2 of 225 from the floor, no rep counted in any (that bench press, a clean and jerk, a
  split squat begun in its split stance). The phone knocked between two copies of a set, 98 sets: that bench press alone. Kd's three long
  videos whole, turning and walking to his phone: never; sitting down on a chair and getting up three times running (`usual_v12`) is
  three other movements, and is told. A weight picked up from the floor before the exercise is one other movement: counted 0 and told
  nothing in all 128 sets tried (one pick-up, then a set of each of 23 movements), but where it is the exercise itself. Known open: a dumbbell press done one arm at a time counts nothing (older
  than this) and is told, fairly, to press both.
- **A hold** has no reps: it keeps the lines it has.

**As built, begun before standing still (53o, 2026-12-22; `rulings/2026-12-22-53o.md`).** Every rep is measured from where the person
stood still, 0.2 s of it. Somebody who walks back from the phone and begins at once has given the camera no such moment: their reps count
nothing, and until 53o they heard no reason before "No reps counted yet." at 20 s. For every exercise the camera counts by reps, with
nothing of its own to set:
- **As they begin a second rep with no pause before it**, the screen and the coach say "Hold still so the camera can find you."
  (`MatchFrame.early`: not yet read standing, going out from the start position as far as a rep begins, having done so and come back once
  already; `LiveSet`). Neither rep counts. They hold still, "go" sounds, and every rep from there counts one by one. The same after the phone
  is knocked in the middle of a set, at the foot.
- **Never as the first rep ends** (round one, H1). Most people pause there for a moment, and the camera reads them by itself: told then, they
  were asked to stop in the middle of a rep that counted. They lose that first rep, hear "go", and are told nothing.
- **Only while it is true:** the words go in the picture in which the camera reads the person, and where the coach is still saying them he is
  stopped before "go" (`LiveView.hush`). Gone too as the phone moves, when the person is lost, and 8 s after the last such rep began. Said once
  the voice is quiet, and not at all where the person has been read by then; again no sooner than 10 s after, as a rep begins. Meanwhile the
  first how-to is not begun and nobody is asked to copy the starting position, which they pass through in each rep; where the coach then says
  how to do the exercise again, or that no reps are counted, the screen shows that instead.
- **Never searching for ever** (Kd, 2026-12-23: *"it needs to be accurate though otherwise users will be waiting forever and camera will be
  searching forever"*). Until 53o nothing followed "Hold still" for somebody the camera could not read. Now, asked for 8 s in all and still not
  read, they hear "No reps counted yet. Make sure the camera sees you from the same angle ..." at once and not at 20 s, and 8 s later the screen
  says "Still not counting? Tap the screen to count this set yourself.", until the camera has them; meanwhile they are asked nothing more. In a
  set that had counted, the phone knocked in the middle, it follows "Hold still" by itself, after 16 s. Somebody the camera has, or never asked,
  sees it only after 20 s more of trying since they were told of the angle, for 8 s at a time: they may be at rest, or about to do their first
  good rep (the re-check, N1). It goes in the very answer in which the camera reads them or a rep counts, and once the phone has been moving for a
  second, which starts every one of these waits afresh; a knock does not. **Measured:** begun at once and then holding still between reps, 211 of the 220 sets that could be
  played so are found, half at once, 99 in 100 within 0.8 s, all within 0.9 (8 and 15 pictures a second, a point's shake added); the other 9
  stand out of the start position, or in and out of it, and are told so. `begunAtOnce.test.ts` holds it on every kept set.
- **Found once, then turned to the side** (Kd's question, 2026-12-23): nobody is asked again for having turned; the moment's stillness (0.2 s)
  most people have before their first rep is enough (§12.5, "a turn or a step"). Measured on the standing exercises, each person redrawn a
  quarter turn away and read standing there, then turned into place over 0.7 s: beginning at once, 113 of 125 sets count all their reps, after
  half a second 120, after a second 123. **Known open:** the other 12 lose a rep or more, most only the first, with no word.
- **The reps before it are never added back** (Kd: a count that goes from 0 to 3 looks like a fault). Tried on the laptop and left out for a
  second reason: read again against the standing found later, a hang clean, two squat jumps, two clean and jerks and a thruster each counted
  a rep of another exercise. Reading where they stand on the move instead, with no stillness asked, let 52 pairs of a set and another movement count where 21
  did. The stillness is what keeps other movements out.
- **Measured** on the 234 kept sets counted by eye, 15 pictures a second, the camera kept from reading them standing until their first rep was
  under way: 213 lose reps. 183 are read by themselves after that rep (182 lose it alone), 27 are told, 3 neither (one rep, or a split stance).
  Played from their first picture, at 8 and 15 a second, the camera had one of those told within a second. Never read standing at all: every
  set of two reps or more that count told within a second of the second beginning, but two (one at the third; the split stance never). Standing still first: nobody told. Another movement than the exercise, begun at
  once: told in 5 of 100 pairs; it is true of them too, and they count nothing, as before.
- **Known open:** a rep begun in the camera's first half second, while it learns the body, is seen by nobody and lost with no word. Played
  from their very first picture, 116 sets lose reps and 52 of them are not told, this among the reasons.

**As built, the camera screen's look (53p, 2026-12-23; Kd's drawing of 2026-12-24,
`rulings/2026-12-24-44-places-redesign-plan.md`).** What the screen says, when it says it, what it counts and what is heard
are as they were (`test/screens/cameraLook.test.tsx` reads every line in its order, and the screen before it passes the same
test). What is drawn: the count in the carved numerals of Achievements (Cinzel), white, as tall as the lit digits were or as
tall as its room lets it be, green for the 0.6 s of a counted rep; the clip in the corner itself, 5 points from the side and
4 under the status bar, whole in its own shape, with "Follow along" as a tab joined to its foot, ringed in orange while
setting up, the tab wider to the left where its words would else be under 12 points (`followTabWide`); the box round the person in bright green on a wider dark line, its words on a green tag over its middle, drawn by
the phone's own code on Android and iPhone alike (`BODY_SIZES`, `TAG_WORDS`; each corner's arm never past a quarter of the box
either way, so somebody lying down keeps four corners; the tag never off the screen, under the count and past the torch's lane,
`tagTop` and `tagLeft`, where it would lie behind them); the coach's words, the set-up's, "Paused" and the camera's own end
in white with a dark outline straight on the picture, never on a dark box (Kd, `rulings/2026-12-23-53p.md`); a rep that did not
count amber and out of view red, as before, each with a mark; and the box's button with End in one bar the picture shows through. The question before the camera (53m-i) draws the
same green box. Two things are new, both in the drawing Kd passed: **the torch's lane** up the left edge (`lane.ts`: a notch
for each rep of a target of 20 or fewer, for a hold every 5 s or as far apart as keeps them to 20; the torch at the reps or
whole seconds done; the wreath over it lit at the target; its foot always in one place, but over the words where more is said there than one line), and **a dot for each set** beside the title. Neither decides
anything, and neither moves with a picture of the camera: the screen is drawn again only when what it says changes, which is
the job's first test. A light round the phone's edge and a "+1" were drawn and refused. **What it costs the phone** (Kd's moto g35, 3.4 GB of memory,
2026-12-23; a recorded woman's squat fed to the camera in its pictures' place, the old and the new look in turn every 10 s for
four minutes, the camera and the model left running between them): in the first hundred seconds, the phone quiet, 18.4, 19.5,
12.4, 18.9 and 18.2 pictures a second with the old look and 18.6, 19.2, 16.1, 19.9 and 13.2 with the new: level, 17.5
against 17.4, and level in the drawing thread's time, 13.1 against 13.3 ms a picture. Over the whole run the new was as fast or
faster in 13 of 17 neighbouring turns, but the phone had slowed by then, so no more is claimed than no slower. As first
built it took up to 21 against 14: Android lays every picture of the camera under the words afresh and draws large letters, soft
edges and a path's round corners again each time. So the count, the title and the outlined words are kept drawn (`KEPT`, made
again only when they change), and the box's corners are shapes the graphics chip draws by itself, never a path (`corners` in
`PoseCameraView.kt`). After about two minutes the test copy slowed with either look, the phone short of memory; with his real camera and
the new look alone it fell from 20 pictures a second to 5 or 6 within 12 seconds, its fast cores held at 1.23 of 2.21 GHz by its
heat and two other apps at work. The old look was not run beside that one, so it says nothing of either.

**As built, the camera screen turned with the phone (53q-i, 2026-12-30; `rulings/2026-12-29-phone-on-its-side-plan.md`,
`rulings/2026-12-30-53q-i.md`).** The camera screen is upright or on its side, whichever way the phone is laid, on Android and iPhone; every
other screen of a phone stays upright, but, since 53q-ii, the two others read from a distance (below). **Which way** is the phone's own gravity, read by
`modules/screen-turn` about eight times a second while the camera screen is on, so it works with the phone's screen turning switched off;
the rule is `phoneWay.ts`: within 30 degrees of a way, held 300 ms, and none (the way stays) for a phone within 37 degrees of flat, between
two ways or upside down. Android's own rule says a phone tipped 30 degrees sideways while lying in the hand is on its side; ours does not.
**When:** freely while the person sets up and while the set is paused; once the set counts, only while the phone itself moves
or for a second after an answer that could not say whether it had (`LiveSet.mayTurn`, 53c's gyroscope: the camera's first answer after a
Resume or a turn, since the phone may have been laid down while the camera was starting; a phone with no gyroscope turns by its tilt alone), so
one standing in a set never turns. The camera starts once
the phone has said how it is held and the screen is shown so, and after 0.9 s whichever way it is (`useCameraWay`). A big screen turns by
itself, as before. **What the camera reads:** the picture is set up again for each turn, 480 by 640 upright as ever and 640 by 480 on its side,
upright for the person both ways. **The count:** eight exercises on real people's sets count the same reps at the same moments with the same
words both ways (`cameraTurned.test.ts`). A turn in the middle of a set lost every rep after it, as the engine stood: the person's place and
size are kept in picture heights, and on the turned picture the same person is 1.33 times their size and up to 0.8 m from their place, past what
the lock allows (1.35 times, 0.95 m). So a picture of another shape starts the body stages afresh as a moved phone does, and the lock's
places and looks are carried over to it (`OnePerson.reshaped`; the same pixels, from the picture's middle); a stranger 1.3 m beside
the member still never takes the set. A reference video's picture never changes shape, so no count of the proof can change by it.
**The look** (`CameraSet.tsx`, Kd's drawing of 2026-12-30): the picture edge to edge, under the phone's hole too, the phone's clock hidden;
the count, its target under it and the torch's lane at the left; the clip in its own shape, wide or tall, Follow along and the set's name at
the right; the line and the bar between them. The words are smaller than upright, Kd's own ask (the coach 24 against 34, a long line 20, the
amber and red line 22 against 30, the set-up 19 and 14). The set's box has its rows beside its buttons (`CameraBox`). To fill the screen the
picture is cut above and below, about 0.4 of it as upright cuts the sides; three quarters of the cut is above, since a body on the floor or a
bench is low on the picture (on Kd's wide videos the floor press lies between 0.59 and 0.83 of its height, the dumbbell hip thrust 0.38 and
0.85). The camera reads all of it. **On Kd's phone** (Exercise 1, 2026-12-30, its own screen turning switched off): a recorded woman's
hip thrusts in the camera's place were counted upright and on its side, and paused at 6, turned, went on to 7, 8 and 9; each picture cost the
app 323 ms of chip time upright and 321 on its side (three turns each way in turn, the model 111 and 112 of them), so the wide
screen does not slow the camera; the phone, short of memory, varied far more by itself.

**As built, whichever way the phone stands (53q-ii, 2026-12-30; `rulings/2026-12-30-53q-ii.md`).** Kd: people turn a phone where it suits
them and the room they are in; *"in whatevr the way they keep the mibile thngs should work properly"*. So the app never says which way to
stand it, on no page, in no rest and by no voice, but in the one line below.
- **The other two screens read from a distance turn with it** (`useTurnsWithPhone`, 53q-i's rule at any moment, since no camera counts on
  them): Follow along, and the rest before or after a set the camera counts or that is followed. So a phone laid on its side stays so from
  the first set to the last; it is upright again as the workout leaves them. A rest before a followed set is, upright, the workout's own
  page as before, and on its side the wide rest. Screens used in the hand (the question, a set counted by hand, the results) stay upright.
- **On its side** (Kd's drawings): the rest has the time and the set at the left, the clip, what comes next and the buttons at the right;
  Follow along has the timer and its buttons at the left and the clip from the phone's top to its foot beside them. Every button upright
  has is there, on the screen or in its box, Put workout away too; the workout's name and time, and the heart rate of somebody with a
  monitor, stand on the workout's own page alone, never on a camera's screen or rest. The moment a phone takes to say its camera may be used
  keeps the screen as it is turned. The rest says what the next set is: the camera, again or for the first time, or Follow along again. Its clip, both
  ways up, is the exercise that comes next: the same one while sets of it are left, the next one once they are done (Kd, 2026-12-30). **The clip is always shown whole**, 9 by 16 or 16 by 9, its own wall and floor running on to the sides (41 of the
  Library's clips are tall and 47 wide).
- **The one line: "Move the phone back, or turn it on its side."** It takes the place of "Move the phone back until ..." only where all of
  this holds for 2 s, 8 s after the phone stood: the phone stands upright; the exercise's body lies wide; what the exercise needs is cut
  off at the picture's sides, left and right together past one of them (open arms, a hand past each side as a fly begins, are not a body lying
  across the picture), and nothing of it below or above; and the phone turned where it stands would hold all of it, with a tenth of its picture's
  height to spare over and under them, since the set moves them (`turnedHolds`, `packages/movement/src/body/inPicture.ts`). Once a set, and nothing after it but the usual lines. A sit-up whose ends are cut off a
  little still counts, and hears nothing.
- **Which exercises lie wide** is worked out from their real videos, never typed: how wide the whole body lies for how tall over the set, the
  middle of each person's videos, then of the people; 1.1 or more is wide (from there a turned phone stands a tenth nearer, or more). Not one whose people stand up within the rep, on their
  feet in over a tenth of the set (the burpee, 27 to 49 in 100 pictures): a turned phone's lower picture loses them each time. A
  video whose body runs off the picture in half its frames measures nothing. `body-shape --write` puts them into
  `packages/movement/wide-exercises.json`, which the app reads; `bodyShape.test.ts` holds the file to the videos and is red for a camera
  file whose videos are not named (`VIDEOS_OF`). Eleven on 2026-12-30, one of them counted by hand.
- **Measured:** four of Kd's sets, six crops, as a phone standing too near sees them, read by the phone's own model: a part past the picture's
  side is put past it, and feet under the picture under it. Over every exercise's sets, seen from 75 places each, wherever the rule says turned
  the turned picture holds every part (`turnedHolds.test.ts`). And over the whole set, counted as the app counts it: told from 281 places,
  the turned phone counted more reps than the upright one in 135, as many in 146 and fewer in none (`setUpGuide.test.ts`). With the phone off
  to one side or the other too, 2,444 places in all (2026-12-30): more in 1,309, as many in 1,130, fewer in 5: three of a floor press, where
  the second re-check found the like to come of the test's own jump from the end of a set to its start (without it the turned phone counted 4 of
  4), and two of a hip extension, not found again in 294 tellings.

- **Only what is happening in front of the camera** (Kd: *"it should not be static like say
  this line after this line … it should be relevent to the scene"*). A line belongs to one
  thing the engine detects and plays only when that has just happened; nothing plays on a
  timer or in a fixed order. A correction needs the mistake on more than one rep, or held
  long enough, from a phone place that can see it; unsure is silent; good form gets no
  correction. One correction at a time, between reps, the most important first; when the
  mistake is fixed the coach says so; when it returns, another wording; never the same
  line rep after rep. With no line for what happened, the coach is silent, never a
  near-enough line.
- **Proper wording** (Kd: Opus's wording through the project was *"very cheap … like
  talking with friend"*). The terms certified coaches use; a correction says what to do in
  a few words; calm; no slang, hype or jokes; one phrase for one thing in every exercise;
  two or three wordings a line, many for a line heard every set (53j); always a whole sentence, never glued from pieces. The
  register: "Lower your hips to knee level." · "Keep your chest up." · "Keep your knees in
  line with your toes." · "Slower on the way down." · "Better. That's the depth." · "Two
  more." · "Set complete. Rest."
- **Made once where it can be.** The shared lines (the counts, rest, praise, and the advice
  most exercises share) are recorded once, with job 53; an exercise adds only the lines no
  other has.
- **One paste, one download.** The terminal gives a script as one text; Kd generates it on
  his ElevenLabs plan (never the API) and downloads one file; a laptop tool cuts it into
  its lines, names them, evens the loudness, and **reads each cut clip back as text to
  check it says its own line**, since a clip cut or named wrongly would speak the wrong
  advice. If a batch does not cut cleanly, its failed lines are generated one at a time
  (tried at 53b-i: §12.5 "As built, the coach's voice"). The read-back needs a free speech-reading tool on the laptop: Kd's yes in
  that job's plan. The script's size is counted against his plan's monthly allowance when
  the first one is written.

### 12.7 Body points, small enough to keep

The body points of four of Kd's videos take 1.7 MB as stored today (measured 2026-11-16),
so 200 exercises with several videos each would be hundreds of MB. Job 50c makes a compact
file for them. A video never goes to git (§11.7).

**As built (50c-i, 2026-11-16).** The engine made fresh lives in `packages/movement`, beside
the old one. Its frame is `movementFrameSchema` in `@app/shared`: the time, the picture's
shape, which way is down (a unit vector in the picture's own frame; a reference video is
`[0, 1, 0]`), and every person the model found, up to six, in no particular order, each
with 33 picture points `[x, y, depth, visibility, presence]` and 33 3D points in metres (or
none). `corepack pnpm --filter @app/movement measure-points "<video>" --keep` turns a video
into a `.bodypoints` file (`scripts/bodyPoints.ts` says its bytes) at 30 frames a second,
asking the model for six people (since 51c: the phone's own full model, asked for one). Each number is rounded once: 1/100,000 of the picture,
1/10,000 for depth and both kinds of sureness, 0.01 mm in 3D, a tenth of a millisecond;
the file says its own rounding and is read by it, so a later change of the steps cannot
read a kept file wrong.
On four of Kd's videos the model's own frame-to-frame shake was at least 0.0009 of the
picture, 0.019 of depth and 1.5 mm in 3D, and the rounding moved no joint angle of a
well-seen joint by more than 0.03°. A damaged file (a check number, a format number, every
length) is refused whole. Measured on his six reference videos: 2,054 frames, 2,406 people
across them, 1.2 MB kept against 13.6 MB as the model gave them (since 51c, asked for one person: 2,048
people, 0.85 MB kept); 502 bytes for each person
in a frame against 2,525 a frame in the old trace files; about 14 KB a second of video for
one person, so 200 exercises with four 15-second videos each would be about 160 MB. Where
they are kept once there are that many is job 52a's or 54's question.

### 12.8 The jobs (ROADMAP Stage 5, exercise folder 1; ROADMAP wins where they differ)

| Job | What it builds |
|---|---|
| 50c | The body's picture: the frame's new inputs, compact files, "is this body possible", steady points, the body measures (each read flat and in 3D, with how much of it the picture shows) |
| 51 | The phone test: model and library, speed, heat and battery, 3D points, several people; the phone testing itself on the videos |
| 52a | The movement matcher and the proof table, with the squat movement made fresh as the first proof |
| 52b | The form judge, the reason for a rep not counted, the summary |
| 52c | The other kinds of counting: one side at a time, holds, fast rhythm, jumps, floor work |
| 52d | One person locked on (a busy gym, mirrors) |
| 53 | The camera screen, the shared voice lines and the tool that cuts and checks them |
| 54 | Exercises, movement by movement, towards about 200; no fixed first list |

The phone test is second on purpose: if the phone cannot give 3D points and several people
at speed, the design changes before the matcher is built. Each job is built in a fresh
terminal (Kd, 2026-11-16).

**The families (54i, 2026-12-03; `rulings/2026-12-03-54i.md`).** Kd's video folders are sorted by equipment; job 54 is
built by movement. His 113 exercise folders (358 videos and 112 research files, counted that day by a command, every folder
placed once) are sorted below by how the body moves, in the order the jobs are built: first the folders that movements
already proven count, then the new movements, the ones most members do first and the fast lifts last. **One job is one
movement with all its exercises, never a fixed number** (Kd's yes that day): a job that measures two of its folders as
different movements says so and splits, and one that measures a later family as its own movement takes those folders as
twins. A movement's numbers are set from every person in its family's folders, so a folder of one or two videos is enough
where its family holds more people (§12.4 step 2). The sorting is by each folder's name, and by pictures of its videos
where the name does not settle it: the Multi-Gym Leg Curl is done standing, bent over a pad; "seated row variation" is the
seated cable row with other grips; "calf raise" holds no weight. Which level an exercise reaches (§12.3) is its own job's
measurement, never read from this table.

| Job | The movement | Kd's folders (videos in each) | Exercises | Videos |
|---|---|---|---|---|
| made | Made in 54a to 54f | squat normal (3) · Prisoner Squat (4) · sumo squat (2) · Weight-Plate Goblet Squat (3) · Smith-Machine Squat (4) · Squat Jump (4) · squat jack (2) · Weight-Plate Forward Lunge (1) · Weight-Plate Overhead Press (4) · Weight-Plate Front Raise (3) · Smith-Machine Hip Thrust (2) · Weight-Plate Weighted Sit-Up (4) | 12 | 36 |
| 54g | The lunge's, staying split between reps | Smith-Machine Split Squat (4) | 1 | 4 |
| 54h | The calf raise, new (the three calf raises together, Kd, 2026-12-04) | Smith-Machine Standing Calf Raise (4) · calf raise (2) · Standing Dumbbell Calf Raise (3) | 3 | 9 |
| 54k-i | The squat's | Barbell Back Squat (4) · Barbell Front Squat (2) · Kettlebell Front Squat (4) · Kettlebell Goblet Squat (3) · Barbell Zercher Squat (3) · PVC Front Squat (4) · Barbell Overhead Squat (4) · pvc overhead squat (6) | 8 | 30 |
| 54k-ii | The overhead press's | Barbell Overhead Press (2) · Barbell Strict Shoulder Press (5) · Kettlebell Overhead Press (3) · Dumbbell Shoulder Press standing (4) · Dumbbell Strict Shoulder Press (3) | 5 | 17 |
| 54k-iii | The lunge's; the step-up new | Kettlebell Forward Lunge (3) · Barbell Forward Lunge (2) · Dumbbell Reverse Lunge (2) · Dumbbell Step-Up (2) | 4 | 9 |
| 54k-iv | The hip thrust's and the sit-up's (the calf raises made in 54h) | Barbell Hip Thrust (1) · dumbbell Hip Thrust (1) · decline sit up (2) | 3 | 4 |
| 54l-i | The deadlift, new, and the Romanian deadlift with it (one movement, measured 2026-12-10) | Conventional Barbell Deadlift (2) · Sumo Barbell Deadlift (5) · Kettlebell Deadlift (3) · Barbell Rack Pull (2) · PVC Snatch-Grip Deadlift (2) · Barbell Romanian Deadlift (3) · Dumbbell Romanian Deadlift (4) | 7 | 21 |
| 54l-ii | The good morning and the hip extension on a bench, new: two movements (measured 2026-12-10) | Barbell Good Morning (3) · 45-Degree Hip Extension (4) | 2 | 7 |
| 54m-i | The curl, new: the elbow bends, the upper arm stays; tried as one movement standing, seated and at a preacher bench | Barbell Biceps Curl (2) · Standing EZ-Bar Biceps Curl (3) · Seated Dumbbell Biceps Curl (2) · Incline Dumbbell Biceps Curl (6) · EZ-Bar Preacher Curl (4) · Dumbbell Preacher Curl (2) · Dumbbell Hammer Preacher Curl (2) · Cable Preacher Curl (2) | 8 | 23 |
| 54m-ii | The triceps extension, new | Dumbbell overhead Triceps Extension (3) · Incline Dumbbell Triceps Extension (4) · Lying EZ-Bar Triceps Extension (4) | 3 | 11 |
| 54n-i | The bench press, new: lying, the arms press up | Flat Barbell Bench Press (1) · Incline Barbell Bench Press (1) · Incline Barbell Bench Press (with a suitable rack) (2) · Decline Barbell Bench Press (with a suitable rack) (3) · Decline Dumbbell Bench Press (3) · Close-Grip Kettlebell Floor Press (3) | 6 | 13 |
| 54n-ii | The dumbbell chest fly, new | Incline Dumbbell Chest Fly (1, and 3 Kd found for 54n-ii) · Decline Dumbbell Chest Fly (3) | 2 | 4 |
| 54n-iii | The chest fly and the press at a machine, new (measured apart from the dumbbell flies 2026-12-22) | Multi-Gym Chest Fly (5) · Multi-Gym Chest Press (4) | 2 | 9 |
| 54o-i | The row, new: bent over and seated, two movements (measured 2026-12-28) | Bent-Over Barbell Row (3) · One-Arm Kettlebell Row (4) · low row cable, with seated row variation look at vid (4) · seated plate loaded low row (4) | 4 | 15 |
| 54o-ii | The pull from above, new: three movements (measured 2027-01-01) | Multi-Gym Lat Pulldown (3) · reverse grip Lat Pulldown (3) · atraught arm Lat Pulldown (3) · cable face pull (3) (Kd took four out on 2027-01-01) | 4 | 12 |
| 54p | Straight arms, new: the halo, the pass-through, the reverse fly (three movements, measured 2027-01-02) | Weight-Plate Halo (3) · Kettlebell Halo (3) · PVC Shoulder Pass-Through (4) · Chest-Supported Dumbbell Reverse Fly (3) | 4 | 13 |
| 54q-i | The leg raise, new: the body held up or lying, the legs rise | Captain's Chair Knee Raise (2) · Captain's Chair Oblique Knee Raise (1) · Captain's Chair Straight-Leg Raise (3) · Parallel-Bar Knee Raise (4) · Parallel-Bar Leg Raise (3) · Decline-Bench Reverse Crunch (5) (two movements, measured 2027-01-02) | 6 | 18 |
| 54q-ii | The dip, new; the support hold (timed only, 52c-ii) and the L-sit (both videos of the tuck's folder show the legs straight) | Parallel-Bar Dip (2) · Band-Assisted Parallel-Bar Dip (2) · Weighted Parallel-Bar Dip (1) · Parallel-Bar Support Hold (1) · Parallel-Bar Tuck L-Sit (2) | 5 | 8 |
| 54r | The knee alone at a machine, and the leg press, new: four movements (measured 2027-01-01) | leg extension (3) · lying Leg Curl (4; one went out of his folder that day) · Multi-Gym Leg Curl (2) · horizontal leg press (3) | 4 | 12 |
| 54s-i | The push press and the jerk, new: the legs drive, the arms press | Barbell Push Press (5) · Kettlebell Push Press (3) · Barbell Push Jerk (3) · Barbell Split Jerk (7) | 4 | 18 |
| 54s-ii | The squat into a press, new | Barbell Thruster (6) · Kettlebell Thruster (3) · Barbell Sots Press Behind The Neck (2) | 3 | 11 |
| 54t-i | The kettlebell swing and snatch, new | Two-Handed Kettlebell Swing (3) · One-Handed Kettlebell Swing (3) · Kettlebell Snatch (3) | 3 | 9 |
| 54t-ii | The clean, new | Barbell Clean and Jerk (5) · Barbell Hang Power Clean (5) · Dumbbell Power Clean (3) · Barbell Sumo Deadlift High Pull (7) | 4 | 20 |
| 54t-iii | The snatch, new | Barbell Power Snatch (2) · Barbell Squat Snatch (4) · Dumbbell Squat Snatch (5) · Barbell Snatch Balance (4) | 4 | 15 |
| 54u | The burpee, new | Bar-Facing Burpee (6; Kd took two out on 2026-12-28, 4 used) | 1 | 6 |

Written here for their jobs: three pairs of folders read as one exercise under two names (the two Incline Barbell Bench
Press folders; Barbell Overhead Press and Barbell Strict Shoulder Press; Dumbbell Shoulder Press standing and Dumbbell
Strict Shoulder Press), Kd's to settle in each pair's job; one video, `Flat Dumbbell Bench Press.mp4`, lies outside any
exercise folder with no research file, and "seated row variation look at vid" has no research file either; the weight-plate
halo, 54e until this job, is one of 54p's four.

**Two folders (Kd, 2026-12-10; `rulings/2026-12-10-exercise-split.md`).** The 17 families left after 54l-i are built in two folders at once, sorted so
that movements that look alike are measured in one folder, one after the other:

| Folder | Its families, in order | Jobs | Exercises | Videos |
|---|---|---|---|---|
| Exercise folder 1: standing, the whole body, fast | 54l-ii · 54s-i · 54s-ii · 54t-i · 54t-ii · 54t-iii · 54u | 7 | 21 | 86 |
| Exercise folder 2: the arms, a bench, cables, bars and machines | 54m-i · 54m-ii · 54n-i · 54n-ii · 54n-iii · 54o-i · 54o-ii · 54p · 54q-i · 54q-ii · 54r | 11 | 49 | 142 |

- Folder 1's are fewer and the hardest. Done first, it takes folder 2's from the bottom (54r, then 54q-ii, then 54q-i:
  they look like nothing left in its own list), where no branch or pull request is open for that job.
- Two pairs that look alike lie across the folders, and the order keeps them apart: the curl (first in folder 2) is on
  `master` before the clean (fifth in folder 1), and the good morning (first in folder 1) before the bent-over row (fifth in
  folder 2).
- What keeps one folder's movement from counting the other's exercise is what keeps any movement from it: every
  movement is counted on every kept video it judges, under every replay that must hold (§12.5), and `master` takes a branch only when it holds the newest
  `master` and that proof is green. So the folder that merges second finds a clash, and mends it, in whichever movement
  the mend belongs, and says so in its handoff.
- A mend that changes a movement's numbers or the engine after the job's review goes back to that same reviewer
  terminal before the merge: it is the one change the split would otherwise let through unread.
- The voice lines keep one version number (`voice/lines.json`): the folder that merges second takes `master`'s and adds one.
- Each folder measures its own videos into its own `measured/` folder; nothing is copied between them.
- Since 54x a new movement has no replay file of its own: it is one entry in `test/helpers/heldReplayCases.ts` (how many
  of its own videos, and each row written on another movement's video), its videos join the "rest" group by themselves
  (`test/helpers/videoGroups.ts`; a chest or back movement is named for "chest-and-back" there, since "rest" is the longest), and its exercises' references join one of the "references" parts of
  `packages/movement/vitest.config.ts`. A branch begun before 54x that brings a `movementKindsReplays<Movement>.test.ts`
  turns it into that entry when it takes `master` in.

### 12.9 Not measured yet

How the phone counts what its own live camera sees, rather than the laptop's pictures of a video (job 53; on the laptop's
pictures of all 78 proof videos it counts and speaks as the laptop on 74, the other four open in §12.5, 52a-iii) · whether full on the main chip still holds 15 a second with the camera
screen's engine, voice and drawing, and how the selfie camera reads a person in the room (job 53) · (whether one long recording cuts cleanly into lines: in parts, at 53b-i) · a phone standing on a floor while somebody jumps or stamps near it, and a phone knocked in the middle of a counted set on the real phone (53c measured a desk, a tap and a hand only) · a busy room in front of the live phone: a neighbour, a passer-by, a mirror, a walk to a machine, a step and a turn in a set
(52d-i is proven on real videos with a second person put into them, 52d-ii's step drawn on them and its turn on his own floor
videos; job 53) · whether a video redrawn from another
phone place is faithful (52a-ii-b-ii-a: drawn as a change added to the picture, it comes back exactly from its own place; his raised squats, redrawn from the floor, move every phone-changed reading towards his real floor squats but not yet far enough at any of his six leans, so it is shown, not held; the pose model's foot wander measured on his four floor sets and added lost squats his real floor counts and still did not read as it, 52a-ii-b-ii-b-i, so it stays shown until more floor videos exist) · the lens of a web clip (taken as 26 mm) and how high a phone's lens stands on the floor (taken as 15 cm) · a floor phone on anybody but the one man of 2026-11-20, and on a floor that is neither his shiny nor his dull one (job 53's live tries) · what the hips do in a real one-leg lift: on the drawn
one they moved at most 0.026 of the trunk's length, while the smallest rise in a real rep
on twelve squat-family videos was 0.110 of the leg's length, under the old rules (job 52a
measures both again with the new engine).

The turn limit (50 degrees since 54g) and the lock's two numbers (0.95 m, 1.35 times) are set from every person's sets together,
the left-out person's too; the furthest set reads 31.2 degrees. So the runs with one person left out of the numbers use
them as they are, never set without that person (52e).

## 13. The Exercise Library and the Workout section, made fresh (Kd, 2026-11-16; `rulings/2026-11-16-exercise-library.md`)

Written by a planning terminal in exercise folder 2 (Fable 5.2) after it read the server,
the member web's workout pages and the phone app that day, and §12 whole. No code. **Where
§11.1, §11.2 tools 6 and 7, §11.4's "different families", Part 4 §3.4 and §3.5, or Part 6
§16.3's "built once, with the workout (item 61)" differ from this section, this section
wins. It never wins over §12, which is not changed by it, nor over §11.8's steps and
privacy, which are Kd's answers and stand.**

**Why.** Kd: *"when i say build the next thing it just build a wrapper on top of the
exsiting bugs and unstructred ai slop code"*. Measured on 2026-11-16:

- One exercise's facts sit in five places: `exerciseCatalog.ts`, `exerciseContent.ts`
  (2,359 lines, a straight copy of the old seed), the `exercises` table (muscles, equipment
  and difficulty empty), the web's `messages.en.js`, and rules that read a family code. Two
  of those rules disagree on "reps or seconds" for 11 of the 58.
- Muscles are free text: 22 different words for the main muscle and 28 for the others.
  Equipment reads "None" for 50 of 58, Skipping Rope and Chair Squats among them.
- A workout keeps no weight, no name and no target. Saved workouts read the switched-off
  backend. The 22 timed exercises are given "12 reps". A set of an exercise the server does
  not know is dropped in silence while the workout is kept. Calories have three formulas,
  chosen by the shape of what was sent. Records are three for a whole workout, none for an
  exercise.
- On the phone, "Exercises" and "My Workout" are two "Coming soon" cards; four features
  each keep their own copy of "kept on the phone until the server has it".

**What is replaced, for all new code.** The five places above as the source of an
exercise's facts; `GET /v1/exercises` and `/v1/exercise-definitions` as what the phone
reads; `POST /v1/workouts/sync` as how the phone saves; the three records of a whole
workout; `workout_templates`' shape.

**What stays.** The saved data: every exercise's row and id, every workout and set. The old
routes, tables' old columns and shared files exactly as they are, for the web's frozen
pages, until Kd says those pages may go; then they go together. §2.4's `SetSummary`. The
level curve, the streak, the meal ideas' rules and the stretches (RULINGS 2026-07-24,
2026-08-06 and its amendments). Nobody adds an exercise of their own (RULINGS 2026-08-16).
Everything a member can do today (§13.8).

### 13.1 The principles

1. **One fact, one place.** Everything the Library knows about an exercise is in that
   exercise's own file. Nothing is typed twice, and nothing is worked out from a code that
   means something else.
2. **New code never uses the old exercise code.** A lint rule refuses an import of
   `exerciseCatalog`, `exerciseContent` or the family-code helpers from `apps/mobile` and
   from the new server modules, so it is GitHub that holds this, not a promise. The server
   and phone code that use them today (`goals/service.ts`, `orgs/challenges/service.ts`,
   `summaryContent.ts`, `Goals.tsx`) move to the new facts in the job that reaches each.
3. **The camera's facts are exercise folder 1's** (§12.3): what the camera can do for an
   exercise, where the phone stands, which mistakes it checks. This side reads them and
   never types them again (§13.3).
4. **Adding or removing an exercise is data.** No new app version, no code change, and a
   removed exercise is retired, never deleted: old workouts still show its name.
5. **The server works out what has value**: calories, XP, records. What a phone reports is
   held inside limits.
6. **What a person does is kept on the phone until the server has it**, by ONE shared
   piece, and a workout in progress is written to the phone at every step.
7. **An installed app never breaks on new data.** A word list may grow: a phone that meets
   a word it does not know shows it plainly and goes on.

### 13.2 An exercise's file (the Library's part)

One file for each exercise, named by its id word, in `packages/shared/library/exercises/`
(job 60a), with the Compendium table beside it (`packages/shared/library/compendium.json`).
The tools find the files by reading the folder: there is no hand-kept list. The word lists
and the file's rules are `packages/shared/src/library/`; its check runs in that package's
tests, so GitHub refuses a faulty file.

| Fact | Rule |
|---|---|
| Id word | lower case, never changed, never used again for another exercise; an exercise that continues from the old 58 keeps its row and id |
| Name, other names | the other names are for search ("press-up" finds Push-up) |
| Kind | one of: strength · cardio · plyometrics · stretching · mobility · yoga · Pilates (60a, from the old web's 11 categories and the public list's 7: body areas are the muscle filter, "bodyweight" the equipment filter, HIIT and endurance are cardio, powerlifting, Olympic lifting and strongman are strength; "Rehabilitation" is dropped, a health claim for a fitness app) |
| Muscles | three rows, each from the file's named source: main (what it calls primary), also worked (its other movers), keeps you steady (what it calls stabilisers). ONE fixed list of specific muscles (63a, Kd 2026-11-19: *"accurate specific"*): every muscle seen on the body's surface, each a shape of the phone's figures (front, side and rear deltoid; upper and lower chest; the three visible quadriceps heads; the two hamstrings; gastrocnemius and soleus; and so on), and the deep ones a source names (rotator cuff, transverse abdominis), which light the shape over them. `packages/shared/src/library/words.ts` holds the list and each muscle's plain name and anatomical name. At most 12 main and 14 steadying since 65g (a jerk's source names that many) |
| Equipment | from one fixed list (60a): barbell, dumbbell, kettlebell, EZ curl bar, weight plate, PVC pipe (65c), cable machine, machine, Smith machine, resistance band, pull-up bar, dip bars, gymnastic rings, suspension trainer, bench, box, step, chair, jump rope, medicine ball, exercise ball, foam roller, mat, treadmill, rowing machine, exercise bike; empty means none, and a wall or the floor is not equipment |
| Level | beginner · intermediate · advanced |
| A set is measured in | reps or time. This is what a set's target is, said once; it replaces every family-code rule |
| Weight | a set never takes one · may · usually does |
| Each side | whether a set is done for each side. Not where the legs take turns within a set (the lunges and the step-up, 65c): their number is for both legs together, as the camera counts it, their steps say to change legs, and their file says `sidesTakeTurns`, so that no one-rep max is estimated from both legs' reps (never with each side; the check refuses both). A lift the camera counts only with the weight in the hand nearer the phone (the one-handed swing, the kettlebell snatch; 65g) is one hand a set and the other the next: `changeHandsEachSet`, its number one hand's, its sets even |
| Starting numbers | the sets and target offered when it is added to a workout; the person changes them |
| Energy (MET) | the file names a code of the 2024 Adult Compendium of Physical Activities; the MET is read from the Compendium table, copied from the Compendium's own pages, and is never typed in an exercise's file (60a) |
| About, steps, mistakes, cautions | in proper wording, each from a named proper source (§11.3 step 5); a caution is its own fact, never a step, and as strong as its source says it (60a); text is kept by language, English first |
| Clip, still picture | each named by its own sha256, with its shape (and the clip's length, the picture's edge colour); made by job 62a's command from Kd's `final` folder; null until it is ("As built in 62a" below) |
| Status | live · retired. Before launch a file may simply be deleted (Kd, 2026-11-17: no real members yet); after it, an exercise is retired |
| How common it is | `lifts` (63h; Kd, `rulings/2026-12-29-no-card-until-pro.md`): how many of its lifts people have logged on Strength Level, the page that says so and the day it was read. Never left out: `null` where the site has no page for this very exercise (one page is one exercise's; the check refuses a second). It is the Library's order, most common first (§13.6); no number of it is shown |
| Free | `"starter": true` on Kd's fixed 20 (63h; `rulings/2026-12-29-no-card-until-pro.md`, `rulings/2026-12-29-63h.md`): the camera counts them on the free plan too, and every other exercise only on KWAZO Pro and a paying business's plan. Missing is not free, and a new exercise is never free by itself: the list, held by name in `cameraStarters.test.ts`, changes only by Kd's word. No equipment: Squat, Squat Jump, Squat Jack, Calf Raise, Prisoner Squat, Sumo Squat. With equipment: Flat Bench Press (Medium Grip), Barbell Back Squat, Conventional Barbell Deadlift, Barbell Overhead Press, Barbell Curl, Incline Barbell Bench Press, Bent-Over Barbell Row, Dumbbell Shoulder Press, Barbell Front Squat, Barbell Hip Thrust, Barbell Romanian Deadlift, Sumo Barbell Deadlift, Machine Chest Press, Seated Cable Row. Until 63h it was one exercise of each movement, which "starter" and "its movement's free exercise" still mean in the "As built" notes before it |

An exercise's page is written and checked for this file (job 65); the old text is never
copied across in bulk. A draft may start from the public-domain list free-exercise-db (the
Unlicense; 876 exercises with muscles, equipment and steps, read 2026-11-16) and is then
checked against proper sources.

### 13.3 Where the two exercise folders meet

§12 names two places: the exercise's file and the set's summary. This is what this side
gives and expects there. Nothing here changes §12; where 52a's or 53's plan needs it
otherwise, that plan says so and this section is amended.

- **The level.** The Library shows §12.3's three levels in its words: the camera counts and
  coaches · the camera counts only · count by hand or timer. It is read from folder 1's
  data for that exercise. An exercise with no camera data is "count by hand or timer". The
  old three definitions do not make an exercise camera-counted on the phone.
- **Camera data rides the same download, unopened.** Folder 1's movement and exercise files
  are checked by folder 1's own code when the list is published, and sent to the phone as
  they are, with their versions and §9.3's beta and live. A level lowered on the server
  reaches every phone with no new app version (§12.5).
- **One list of mistakes.** Until an exercise has camera data, its mistakes are words in
  its Library file. Once its camera data lists them with "checked by the camera" or "the
  camera cannot see this from here", that list is the one shown, and publishing refuses
  two lists. Beside each the member reads one of two marks (Kd, 2026-11-23; `mistakeMark`
  in `@app/shared`): "Checked by the camera" or "Not checked by the camera".
- **A set's summary** is taken as §2.4 gives it; fields may be added there, and this side
  reads none it does not know.
- **The camera screen** (job 53). The workout asks for one set to be counted and gets back
  that set's summary, or "count by hand". A camera failure turns the set into by hand and
  the workout goes on (§11.8).
- **For §12.5's numbers after launch** a saved set keeps the camera's own count beside the
  final count, and whether the person left the camera to count by hand.
- **Pictures and sound.** Job 62's store may also hold the reference pictures and the voice
  lines, if folder 1's jobs choose it.

### 13.4 Publishing, and the phone's download (job 60)

- **Publishing is a part of its own**, run when the server is deployed and by the local
  seed. It reads every exercise file and refuses the whole publish, naming the file and the
  fact, for: a word outside a fixed list, a missing fact, two exercises sharing a name or
  other name, a number outside its limits, a Compendium code the table does not hold, a
  misspelt fact. The same check runs on GitHub, so a faulty file never merges (60a). A
  deleted file is not refused (Kd, 2026-11-17); 60b keeps the row of an exercise whose file
  is gone, hidden, while saved sets still name it.
- It writes each exercise's row (its id, status and the facts the server reckons with) and,
  only when the content changed, one new numbered copy of the whole list for each of beta
  and live. A published copy is never changed. There is no going back to an older copy (Kd,
  2026-11-18; "As built in 60b" below).
- **One download** for a signed-in phone: the whole list, the retired ones marked so that
  history can name them, and folder 1's camera data. It carries its own fingerprint, and a
  phone that already holds it is answered "not changed". Its size at 200 exercises is
  measured in job 60 and written here.
- The old routes are left as they are, with nothing added, but for one clause in the old save
  route ("As built in 60b" below).

**As built in 60b (2026-11-18).** Publishing is `apps/api/src/modules/library/publish.ts`, run by
the seed after the old rows. The download is `GET /v1/library` (`libraryDownloadSchema` in
`packages/shared`): the fingerprint, the copy's number and the list; a signed-out caller gets 401.
- **Rows.** `library_exercises` holds one row for each published exercise: its status, its MET read
  from the Compendium table, its code, reps or time, weight, each side, and its whole entry. An
  exercise that continues from the old 58 (squat, plank) keeps its `exercises` row and id; the old
  58 rows and their own MET are not changed (squat 6.0 there, 3.0 in the Library). Any other gets a
  new `exercises` row with none of the old camera facts, 'hidden' to the old routes (migration
  0243). New code reckons with the Library's MET. The old save route counts a set of such an
  exercise as unknown, as it does any name it does not know.
- **A deleted file.** A Library row is never deleted: it is the one place a gone exercise's name
  is kept. While a saved set names it, it is 'hidden' and the download carries its last entry so
  that history names it; one of the old 58 is always 'hidden', because the old save route can
  still name it. Otherwise it is 'removed': out of the download, its entry kept. Every publish asks
  again about every gone row, so a set that arrives later brings it back as 'hidden'. Its
  `exercises` row stays, so its id word is never given to another exercise. "Named" means a saved
  set today; job 61 adds its saved workouts to that check and takes the publish lock shared while it
  saves, so no set lands between a publish's question and its answer. A save that names a 'removed'
  exercise is kept (61a, round one): the phone did that workout before the file was deleted, and the
  next publish finds the set and brings the exercise back as 'hidden'.
- **Copies.** `library_copies` holds each copy's exact text, so the fingerprint is the text's
  sha256. A copy is added for each of live and beta only when the text changed; beta is the
  `beta_definitions` flag's list, the one rule the old definitions use too, and while beta has no
  copy a tester gets live. A phone's tag is compared weakly (RFC 9110 §13.1.2). There is no going
  back to an older copy (Kd, 2026-11-18: no real members yet): a mistake is fixed in the file and
  published again. One publish runs at a time; a second waits and then finds nothing changed.
- **Measured at 200 exercises** (2026-11-18, `apps/api/tools/measure-library.ts`, local database,
  five runs, medians): publishing a new list of 200, 101.5 ms in all, of which 21.7 ms holds its
  process; it runs in the seed's own process at a deploy, never in the api. The download is
  343.5 KB as the api sends it. Compressed, the real list is 606 bytes an exercise (1,730 as sent),
  so about 120 KB at most for 200 different exercises (the 7.2 KB the tool prints is of copies of
  three files and too low). A download's own work in the api: 5.6 ms the first time a copy is read
  (its fingerprint and its check), then 0.3 ms from memory.
- **For job 63:** the phone reads `libraryDownloadSchema`, which refuses a word it does not know;
  principle 7 asks the phone to show such a word plainly and go on, so the phone's own reading of an
  entry is looser than the server's.

**As built in 62a (2026-11-24; `rulings/2026-11-24-62a.md`).** It replaces §11.2 tool 6 but for its last part, which is 62c.
- **Kd's `final` folder.** Each exercise's folder in `D:\vidoe referene` holds a `final` folder (`final_<x>` where one exercise has
  two) with `final.mp4` and `final.png` of one shape, tall or wide. The picture is that `final.png`, never a frame of the clip. A
  clip outside a `final` folder is not finished and is never read.
- **The command.** `corepack pnpm --filter api exec tsx tools/library-media.ts "<exercise folder>" <id> [--write]` makes the clip
  (H.264 main, yuv420p, no sound, none of the original's own details, CRF 28, slow, fast start) and the picture (WebP quality
  90), each 1280 on its long side at most in its own shape, names each by its sha256 in `media/library/` (git ignores `media/`),
  measures the colour round the picture's edge, and writes a sheet (the picture, then a frame of the clip a second) to
  `media/sheets/<id>.png`. The terminal looks at the sheet; with `--write` the command names both in the exercise's file. An
  automatic check of the clip against the picture was measured and does not work (62a's plan): the look is the check, and a real
  person filmed in a real gym is never published.
- **Measured** (2026-11-24, the three exercises): clips 3,048 to 5,243 KB → 144 to 186 KB, pictures 1,317 to 1,632 KB → 29 to
  37 KB; 596 KB for the three. The server's check of a file before it sends it (its sha256): 0.28 to 0.34 ms a clip, 0.06 to
  0.07 ms a picture, once for each phone, which keeps it.
- **Where they are kept.** The server's own disk (`LIBRARY_MEDIA_DIR`, unset: `media/library/` at the repository's root) until
  Cloudflare R2 (Stage 4 item 4). `GET /v1/library/media/<sha256>.<webp|mp4|m4a>` (the voice, `.m4a`: §12.6, 53k), signed in: 400 for any other name; 404 for a file no
  live, retired or hidden exercise names, one the server does not hold, or one whose bytes are not its name's sha256 and what its
  ending says (logged by its name alone); 304 to a phone that holds it; kept a year. A server without the files answers 404 and
  the phone keeps the picture's own plain wall and floor.
- **The check.** One exercise's picture or clip is never named by a second, and a clip and its picture are one shape; the phone's
  reading takes a picture or clip it cannot read as none.
- **The phone.** It fetches a picture with the person's token the first time its exercise is shown, keeps it only when its
  sha256 is its name, in the documents folder under that name (the app's content, nobody's data, so it is kept for everybody on
  the phone), and never asks again. Until then its own plain wall and floor stand alone (on its page its small picture where that
  has come), never another exercise's photo; the app's picture of its kind is only for an exercise with none (21o; Kd,
  2026-12-29). What the screen shows large is fetched in a line of its own, its pictures and its clips apart and the newest
  asked first, ahead of the lists' small pictures (four at a time) and a workout's files. The
  exercise's page shows its picture whole under the top buttons, its own edge colour from the top of the phone and to both sides,
  the name under it; the card fits it whole beside the small muscle box, the kind word on a dark backing; My Workout, Saved
  workouts, the calendar's day and the workout's sets show it small. The workout screen's big picture changes in 62b, with the
  clip.

**As built in 62b (2026-11-25; `rulings/2026-11-25-62b.md`, Kd's drawing "Exercise Clips on the Phone").**
- **KWAZO in every clip.** The command lays the app's wordmark (`apps/api/tools/library-mark.png`, its white pill, made by
  `library-mark.py` from `look/Wordmark.tsx`'s font and colours) into the clip itself, bottom-left, the pill 9.5 % of the clip's
  short side tall and 4 % in (`markPlace`); `--mark-right` puts it bottom-right for a clip whose person reaches that corner, which
  the terminal decides from the sheet, and the clip's file says which (`mark`, left where a file made before says none). Still
  pictures carry no mark.
- **A clip's grey meets its picture's.** On the walk Kd's clips were 2 to 8 shades off their pictures' grey (#CDCDCD on #D5D5D5,
  #D5D9D4 on #D1D1D1, #B2B2B0 on #B8B6B7, as the command printed them), which showed as a box round the clip. The command measures the clip's grey round its edge (a frame each
  second) and moves its colours by the difference before the mark is laid (`greyShift`, refused past 24 shades as not from one
  final folder); the phone melts only the clip's last few per cent into the grey, short of the mark. The three clips were made
  again (141 to 203 KB) and meet their pictures' grey within 2 shades.
- **The player** is expo-video 57.0.5 (`library/clipPlayer.tsx`), loaded only where the phone has it (`library/clipNative.ts`): a
  copy built before shows the picture. It plays the file the phone keeps (62a's sha256-checked download), so no Range request is
  needed and a clip plays with no internet once it has come; looping, muted and mixing, so the person's music plays on (a muted
  player never asks Android for the sound); the screen is never kept on by it; drawn as part of the page (texture view).
- **One clip, one player.** Each exercise's clip has a player of its own and shows only from its own first frame, over its
  picture; the kept-file hook never gives the last file's address for a new one (`useKeptFile`), so moving on in a workout shows
  the new exercise's clip, its picture while the clip is still coming, and never the last one's.
- **The page:** the clip over the picture, the same box; a pause button at the band's foot on the side away from KWAZO ("Pause the
  clip" / "Play the clip"). With the phone's Remove animations on it waits for Play, and nothing moves before that setting is read.
  The page and a workout show the clip by one rule: once the clip has come, over the exercise's own picture or its plain wall and floor.
- **A workout:** the exercise's own picture whole at the top on its own grey, the top's buttons above it, the clip over it, the
  line above the name and the name under it (`workoutPictureHeight`: its shape at the phone's width, at most 29 % of the screen's
  height, never under 160); an exercise with no picture of its own keeps the band of 64a-ii. In a rest it is the exercise coming up
  next; paused, the clip stops on its frame; with Remove animations on, the picture alone. Every exercise's picture and clip is
  asked for when the workout opens.
- **What the phone keeps:** every clip and picture once shown, in the documents folder; about 45 MB at most for 200 exercises (62a's
  mean sizes), so no limit is set.
- **Measured on Kd's phone** (2026-11-25, the development copy, a workout with the clip playing): the video player 8 % and its
  decoder 4.5 % of one core, beside the app's own 38 %; the phone's sound-focus list empty while a clip played (no request from the
  app), so the person's music plays on.

**As built in 65a (2026-12-02; `rulings/2026-12-02-65a.md`).** The squat's family, the first exercises folder 1 made (54a, 54b).
- **Four pages** (Prisoner Squat, Sumo Squat, Squat Jump, Squat Jack), from Kd's research files, checked against NASM's and ACE's
  pages and named in each file; each mistake keeps the id its camera file gives it, so the one list of §13.3 can join them.
- **The camera's list joins each to its Library file by its id** (`libraryId` in `apps/mobile/src/camera/cameraExercises.ts`): its
  page's Start, its filter level and the workout's camera read its own camera file. `cameraLibraryJoin.test.ts` refuses a camera
  file whose exercise the Library holds left unjoined, two camera exercises naming one Library exercise, and a camera file naming
  another exercise than the one it is joined to.
- **Each picture and clip stands in one room with the screen round it.** Kd's pictures stand the person on a floor before a wall,
  lighter part way down than at its top (the Squat Jack's clip 30 shades), so one colour round them read as a box. The command
  (`apps/api/tools/library-media.ts`) reads from each file its top colour, its floor line and colour where the floor meets the
  wall at its sides, and its wall down each side as nine colours from its top to that line (Kd's walls are lit from one side:
  the Squat Jack's clip 23 shades apart); writes them in its file (`wall` with `left` and `right`, and `floor`, for the picture
  and for the clip, each its own); melts the file's sides (7 %), foot (4 %) and top (4 %, or fewer to stop 1 % short of the
  person's highest row: the Prisoner Squat's hair reaches row 11 of 1280, so her picture's top is not melted) into them; and
  refuses a file whose left edge, right edge, foot or top is more than 6 shades off them (`edgeOff`; a clip drifts up to 4
  on a plain stretch). The phone draws the same behind the picture on the card, the page, the workout and the camera's
  reference, and behind the clip (`PictureGround`): each side's wall down its own half (the halves meet behind the picture),
  the floor running on under the band's foot. A file with neither keeps its one colour, as before 65a. Nothing measures that
  a person stays out of the side and foot melts (a floor's own mottling is 43 off it, a person 60): the sheet is looked at.
- **The Squat's page shows its camera file's twelve mistakes**, in its order (it showed four); `cameraLibraryJoin.test.ts`
  refuses a joined page whose mistakes are not its camera file's. A page holds at most 20, the most a copy of the app already installed reads (a page with more would vanish from it); a
  camera file may name 24, and its page is then refused at publishing until older copies are gone.
- **Measured** (the clip line's own command): five clips 10.5 MB → 1.1 MB (171 to 278 KB, re-made after the review), five pictures 9.5 MB → 0.2 MB (25 to
  48 KB); the same encoding without the mark and the grey move, against Kd's own clips at the same size, SSIM 0.991 to 0.994. The Sumo Squat's KWAZO is bottom-right: her left toes reach
  the bottom-left corner.

**As built in 65b (2026-12-05; `rulings/2026-12-05-65b.md`).** The Smith machine's four exercises and the plain Calf Raise, the
next exercise folder 1 made (54f, 54g, 54h).
- **Five pages** (Smith Machine Squat, Smith Machine Hip Thrust, Smith Machine Split Squat, Smith Machine Standing Calf Raise,
  Calf Raise), from Kd's research files, checked against ExRx's, ACE's and NASM's pages named in each file (neither ACE nor NASM
  has a page for a Smith machine lift: ExRx's Smith squat and Smith calf raise, its barbell split squat and hip thrust, ACE's and
  NASM's pages for the same movement); each joined to its camera file, its mistakes the camera file's in its order (the split
  squat's 20, a page's most). The Standing Dumbbell Calf Raise's other names are its own ("Dumbbell calf raise", "Dumbbell heel
  raise"): "Calf raise" and "Standing calf raise" are the plain Calf Raise's, and the page shows its other names under its name.
- **A picture whose edges show a machine** (`--one-colour`). Kd's four Smith machine pictures have the frame across their top and
  down their sides, and their floors meet the frame, not a wall, 1013 to 1161 rows of 1280 down at the two sides, so 65a's floor
  line refused all four. Made with `--one-colour`, the phone runs one colour round the picture and its clip, the median of the
  outer 2 % of the picture's four edges (`borderColour`), with no wall and no floor (as a file made before 65a), and their sides
  (7 %), foot (4 %) and whole top (4 %) melt into it, so each stands softly on that colour. 65a's room, each side's colours read
  7 % in, was mocked on the four first and laid stripes of the frame's black down the screen beside them. The clip keeps its own
  colours, its edges melting into the picture's colour (the squat's clip stands in another room, 25 shades lighter round its
  edges). The person's highest row cannot be read by colour where a machine stands (the frame's outline, a brace's highlight and
  a bolt were each taken for the person, measured 2026-12-05), so the top always melts and the sheet shows the head clear of it.
  The Calf Raise's desk crosses its left edge in both its files, so it is made the same way.
- **The Calf Raise's `final` folder** is made from Kd's two files (his choice, 2026-12-05), in `media/staging/calf raise/final/`
  (git ignores it): his `Supported Calf Raise Starting Position.png` (1672×941) cut tall round her at her place and size in the
  clip's first frame (her hair's top 9.4 % down and its middle 59.2 % across; the plain wall's top row carried up 85 rows and the
  floor's foot row down 62, then cut 612×1088), and his `calf_raise_final.mp4` (360×640) sharpened as his other finals are
  (Lanczos to 1080×1920, unsharp 5:5:0.8:3:3:0.3, CRF 17). The clip's desk is not the picture's table.

**As built in 65c (2026-12-24; `rulings/2026-12-24-65c.md`).** Eight squats, four lunges and the step-up, the first of the 63
camera exercises that had no page.
- **Thirteen pages** (Barbell Back, Front, Overhead and Zercher Squat; Kettlebell Front Squat; PVC Front and Overhead Squat; Plate
  Goblet Squat; Barbell, Kettlebell and Plate Forward Lunge; Dumbbell Reverse Lunge; Dumbbell Step-Up), from Kd's research files,
  checked against the pages of ExRx, CrossFit, NASM and ACE named in each file (the Zercher squat's is BarBend's guide: ExRx's page
  of it refuses a reader without an account, and neither ACE nor NASM has one); each joined to its camera file, its mistakes the
  camera file's in its order.
- **A clip in another room than its picture** (`--own-room`): Kd's Barbell Front Squat clip stands before a mid-grey wall (#8B8D8C)
  and its picture before a near-white one (#DCDCDC), his Kettlebell Forward Lunge's (#9FA5A3) against #D1D1D6, past the 24 shades a
  clip's grey may be moved; 65b's one colour laid a fogged frame round the front squat. The clip keeps its own colours, its own
  wall and floor are written in its file, and the phone runs them round it once it plays, its own wall's top above it in place
  of its picture's (`ClipOver`; the same colour for every clip made before), up behind the page's and a workout's top buttons too (`above`).
- **A wide picture's card** (the first in the Library): the picture stops short of the small muscle box, and its floor line is worked out
  for that width, not the card's (`PictureGround`'s `beside`); a tall picture's is unchanged.
- **A floor too close to its wall to be read** (`--no-floor`): the Dumbbell Reverse Lunge's picture steps 13 to 20 shades at its
  floor, read at row 1048 on its left and 1112 on its right; each side's nine colours run from top to foot instead.
- **A clip that cuts the person off** (`--cut-off`): the Barbell Forward Lunge's cuts his hair and his feet, the Kettlebell Forward
  Lunge's vignette reads as a person at its top; the whole top and foot melt, the 8 rows along each all wall and floor
  (`CUT_OFF_CLEAR`: melted from the first row, 7.4 shades off at the top and 6.9 at the foot; 2.0 with it).
- **A thing crossing a side is no shading of the wall** (`wallClear`): the front squat's bar passes its clip's right edge and read
  as one stop 46 shades darker than those above and below it; a stop 24 or more off two neighbours that agree within 16 takes the
  colour half way between them. Done for a clip's walls and a picture's.
- **No estimated one-rep max where the legs take turns** (round one, H2): 10 lunges at 40 kg are 5 on each leg, and Epley's formula said
  53.3 kg for 46.7. The server reads `sidesTakeTurns` from the exercise's published row with its sets (`training/records.ts`), so neither
  its records nor a "New record" name one; its heaviest, most reps and most lifted are kept. The row is opened once for each set sent,
  never for each ever done: 46,800 sets of three exercises over five years, 184 ms of the database's time (445 opened for each;
  medians of 5, the laptop's Postgres, 2026-12-24).

**As built in 62d (2026-12-24; `rulings/2026-12-24-62d.md`).** KWAZO see-through on the wall behind the person, in every clip and every
still picture, so that nobody can take them for their own app. The corner's KWAZO stays.
- **The word** is the app's wordmark alone (`apps/api/tools/library-word.png`, made by `library-mark.py --word`), white, 42 % of it over
  the wall's own colour, 62 % of the file's width (a wide one's 105 % of its height), its middle 38 % down: as Kd saw it. The clip
  command lays it in the clip, the page's picture, the small picture made from that, and the camera question's.
- **Where the wall is** is worked out in every frame (`wallFit`, `wallOpen` in `library-media-lib.ts`): a smooth surface through what is
  plain down the frame's sides and along its top, fitted again to all that agrees with it above the floor. What is 14 to 22 shades off
  that surface is no longer wall. What stays still through the clip is not asked: a body that hardly moves (a calf raise's) stays
  still too, and the letters would lie on it.
- **Never over the body.** The phone's own pose model says where the body is in each frame (`library-pose.py body`); nothing within 0.6 % of
  the short side of it is lettered, whatever its colour (a grey shirt), and nothing off the wall's colour is lettered, whoever the
  model sees (a plate, a bar). The made files are then read again against Kd's own frames, each frame's body read alone, and refused
  where more than 20 pixels of it are lighter in a patch (`wordOnBody`). The 26: 0 in every frame.
- **Where the person or a machine hides it** (under a quarter of it showing at some moment, in the clip or its picture) it goes up to the
  height that shows most at its least, one height for a clip and its picture: the Barbell Front Squat and the four on the Smith
  machine, 7 to 18 % down. `--word-at <share>` gives a height by hand. On the Smith Machine Squat 30 % of it shows at its least.
- **A clip has as many frames as Kd's**: his Weight Plate Forward Lunge says 7.667 s for its 184 frames and came out with 185, the word
  a frame out of step; the check refused it.
- **The question's points** are read in the frame before the word is on it: with it, the model took an O beside a hand for the hand.
- **Measured:** all 104 files of the 26 exercises 6.5 MB (6.4 before); a run of the command 70 to 155 s on Kd's laptop, one at a time.

**As built in 65d (2026-12-24; `rulings/2026-12-24-65d.md`).** The deadlifts, two hip thrusts, the good morning, the hip extension and
two sit-ups.
- **Twelve pages** (Conventional, Sumo and Barbell Romanian Deadlift; Kettlebell Deadlift; Barbell Rack Pull; PVC Snatch-Grip Deadlift;
  Barbell and Dumbbell Hip Thrust; Barbell Good Morning; 45-Degree Hip Extension; Decline and Weighted Sit-Up), from Kd's research
  files, checked against the pages of ExRx, CrossFit, NASM and ACE named in each file; PureGym's guides for the rack pull and the dumbbell
  hip thrust (ExRx's rack pull and sumo pages refuse a reader without an account), and BarBend's and Torokhtiy's for the snatch grip. Each
  is joined to its camera file, its mistakes the camera file's in its order. The good morning, the hip extension and the weighted
  sit-up are their movements' starters.
- **A snatch-grip deadlift's knees:** Kd's file bends them 15 to 30 degrees and his clip about 75, as the two guides teach (hips at or just
  above level with the knees); the page says to push the hips back first and to bend the knees once the pipe is past them.
- **A thing two or three colours tall at a side** (`wallClear`, `THING_STOPS_MOST`): whole plates reach both edges of the good morning clip and
  ran down the screen as dark smears; taken out where the wall above and below agrees and is itself two colours tall. Of the 84
  walls published before 65d none changes.
- **A floor line given by hand** (`--floor-at <picture's row>,<clip's row>`): the Barbell Hip Thrust's floor is 39 % down, above where a line
  is looked for (40 %), and the Weighted Sit-Up's mat has a sharper edge below its floor's line.
- **A clip that cuts the person off at a side** (`--cut-off-side`): the Weighted Sit-Up's cuts her hair off at its right edge, 7.8 shades off
  melted from the first column; the 8 columns along each side are all wall and floor.
- **A side a thing stands all down** (`--side-from <left|right>`): the rack's post is at the left edge of the Barbell Rack Pull's clip, and her
  hair tinted the right of the Weighted Sit-Up's; the wall and floor are read from the clean side and run down both. With a floor known,
  one to three colours down to it that are far off the wall above (the bar's far plate standing on the floor line) are a thing too. The
  rack pull stands in its own room so, never in 65b's one colour, which showed it as a box on the phone.
- **The camera question keeps the head on the phone** (`stillPlace`, `noseAcross`): the Hip Extension's body lies across its picture, and
  his head, out beyond the camera's corners, was 45 points off the phone's edge. A head out at a side counts as the body's, and the picture is
  made smaller or moved across only where it, with room for its hair, would be cut off: the Hip Extension on every phone, and the Kettlebell
  Deadlift and the Decline Sit-Up on some, by their hair alone. No other exercise moves.
- **The muscle's tag ends inside its box** (`MuscleLeader`, `reach`): "Lower back", the first main muscle of the Hip Extension and the Rack Pull,
  was drawn past it. It is not seen until its width is known.

**As built in 65e (2026-12-24; `rulings/2026-12-24-65e.md`).** The shoulder presses, the front raise, the bench and floor presses and the
chest flies.
- **Fourteen pages** (Barbell, Kettlebell and Plate Overhead Press; Dumbbell Shoulder Press; Plate Front Raise; Flat Bench Press in three grips;
  Incline Barbell, Decline Barbell and Decline Dumbbell Bench Press; Close-Grip Kettlebell Floor Press; Decline and Incline Dumbbell Chest
  Fly), from Kd's research files, checked against the pages of ExRx, CrossFit, NASM, PureGym and Muscle & Strength named in each file, and for the
  grip's width a study of the bench press's shoulder loads (Frontiers in Physiology, 2024). Each is joined to its camera file, its
  mistakes the camera file's in its order. The shoulder press, the plate raise, the medium-grip bench press and the incline fly are their
  movements' starters.
- **Every clip as Kd made it** (his words, the ruling), its fault told to him once; the pages' words are the research's.
- **The three flat bench presses' camera question has no lines** (`--no-lines`): filmed from the head of the bench, the pose model puts his legs on his
  head at every moment tried (0.05, 0.9, 1.6 and 2.0 s of each clip), and finds nobody in the close grip's at two of them.
- **A picture whose top or foot is cut off** (`--cut-off-picture`): the rack's posts run off the top of the Incline Barbell Bench Press's picture and
  his shins off its foot; `--cut-off` melts the clip's alone.
- **A picture whose person nearly touches its top** is made from a working copy in `media/staging/` with its plain wall carried up (the Dumbbell
  Shoulder Press: 72 of 1152 rows; its dumbbells stood 5 rows from the top, and its wall is 8 shades darker at its corners). The Decline
  Dumbbell Bench Press has no `final` folder: its square picture's plain wall is carried out at both sides to its clip's shape.

**As built in 65f (2026-12-25; `rulings/2026-12-25-65f.md`).** The curls and the triceps extensions.
- **Ten pages** (Standing EZ-Bar, Seated Dumbbell, Incline Dumbbell, EZ-Bar Preacher, Dumbbell Preacher, Dumbbell Hammer Preacher and Cable
  Preacher Curl; Dumbbell Overhead, Incline Dumbbell and Lying EZ-Bar Triceps Extension), from Kd's research files, checked against the pages of
  ExRx, ACE and Muscle & Strength named in each file, and the Barbell Curl's clip and picture, its words as they were. Nine are joined to their
  camera files, their mistakes the camera file's in its order. The Lying EZ-Bar is counted by hand (Kd, 2026-12-12), its mistakes its file's.
- **The Dumbbell Overhead Triceps Extension shows Kd's standing clip** (his word) and is its movement's starter; its page says to stand or sit.
- **A one-arm preacher curl's number is for both arms** (`sidesTakeTurns`, 65c's step-up): the camera ends a set at it, so its page says to do half
  with one arm, then change arms, its sets read "3 × 20 reps · half each side" (as the lunges' and the step-up's), and no one-rep max is estimated.
- **The page's label and the Library's filter say what the camera can do on every plan** (`countedBy`, `COUNTED_WORDS`; Kd, 2026-12-25): "Auto rep
  count & form check" where it gives a form score (since 65i-a every exercise it counts in reps), "Manual tracking" where it does not count.
- **A curl's camera question is a moment before its top** (`--at`): at the top the plate or the dumbbell hides the hand, and the model puts the
  wrist on the shoulder (the Standing EZ-Bar's, the Dumbbell Preacher's) or loses it (the Barbell Curl's).

**As built in 65g (2026-12-25; `rulings/2026-12-25-65g.md`).** The fast lifts, the last of the 63 camera exercises that had no page.
- **Fourteen pages** (Barbell and Kettlebell Push Press; Barbell Push Jerk and Split Jerk; Barbell and Kettlebell Thruster; Barbell Sots Press;
  Two-Handed and One-Handed Kettlebell Swing; Kettlebell Snatch; Barbell Hang Power Clean; Dumbbell Power Clean; Barbell Sumo Deadlift High Pull;
  Barbell Clean and Jerk), from Kd's research files, checked against the pages of ExRx, CrossFit, ACE, PureGym, Catalyst Athletics and BarBend named
  in each file. Each is joined to its camera file, its mistakes the camera file's in its order. Eight are their movements' starters.
- **One hand a set** (`changeHandsEachSet`): the camera counts a one-handed swing or snatch only with the bell in the hand nearer the phone (54t-i), so
  65f's half with each hand would lose its second half. Those two and the kettlebell push press are 4 sets, one hand each; the line beside Start and in
  My Workout reads "4 × 8 reps · change hands each set", and in the workout every set after the first "Set 2 of 4 · 8 reps · change hands" in the
  rest before it (`RunExercise.changeHands`); the two counted side on say to turn round when changing hands. The number is one hand's, so a
  one-rep max may be estimated from it. The check refuses it with each side or with sides that take turns.
- **The high pull stops at the upper chest, the elbows no higher than the shoulders**, for everybody (Schoenfeld, Kolber and Haimes, 2011: the joint
  is pinched most with the upper arm between 70 and 120 degrees; those with impingement only as high as is painless, or not at all). The page and
  the coach say so alike: the coach's how-to and its line to count said "chin" and "elbows high" until this job's review, and were recorded again
  (`pull_to_chest`, voice lines 27). No number of the movement changed: a pull with the upper arms level counts, drawn and as one of Kd's five
  people did it (her arm at 75 degrees, her hands 0.19 of a leg below her shoulders).
- **Energy:** the swings and the snatch, a swing carried on overhead, use the Compendium's kettlebell swings (02058, 9.8 MET); the rest its explosive
  lifts (02052, 5.0).
- **A press's camera question shows the arms overhead** (`--at`): with the bar on the shoulders the lines of the arms lie over each other.

**As built in 65l (2026-12-29; `rulings/2026-12-29-65l.md`).** The first page job: the five exercises the rows and the burpee (54o-i, 54u) left waiting.
- **Five pages** (Bar-Facing Burpee; Bent-Over Barbell Row; One-Arm Kettlebell Row; Seated Cable Row; Plate-Loaded Low Row), from Kd's research files,
  checked against the pages of CrossFit, ExRx, PureGym, ACE, Nuffield Health, Western University and RRC Polytech named in each file. Each is joined to its
  camera file, its mistakes the camera file's in its order. Three are their movements' starters, as their camera jobs chose. Nothing waits for a page.
- **The burpee is cardio** (its energy the Compendium's burpees, 02020, 7.5 MET); its page says that a step over the bar is not counted with the camera.
- **The kettlebell row is one hand a set** (`changeHandsEachSet`). At a bench, turning round is not enough to keep the bell in the hand nearer the phone: its
  page sends the person to the other end of the bench.
- **The low row's seat** is set by where the hands finish, beside the lower ribs: the sources differ on where its handles begin (Kd's file mid-chest, Western
  University the hips).
- **The arm that pulls** (`holdingArm`, `apps/mobile/src/camera/bodyParts.ts`): in a row no hand comes up to its shoulder, so the report had no Range tag for the
  kettlebell row; with neither hand raised it is the arm whose elbow is drawn higher, read only where both arms are seen whole.
- **A clip with a real person in it was found and made again.** The Seated Cable Row's was the man of the video it was made from, his shirt and shoes taken off
  by the maker: his face, his wristband, his shorts' logo. It had been passed as looking like a photo. A clip is held beside its real video from now on (§12.4's list). The
  new one was made from a copy of that video with the man painted out as a grey figure (`reviews/65l-walk/faceless.py`, not in git), and nothing of him came through.

**As built in 53m-i (2026-12-18; `rulings/2026-12-18-53m-plan.md`, `rulings/2026-12-18-53m-i.md`; planned for 1000 to 2000
exercises).** Two more files of each exercise, made in the clip's own step so that nobody has to remember them.
- **The picture small for the lists** (`picture.small`: file, width, height, bytes), the made picture scaled to 432 on its long
  side (244×432 for Kd's tall pictures, sharp in the Library card's 124-point box at 3.5 dots a point), WebP quality 80, 3 to 13 KB
  (the squat's 4 KB against its 34 KB picture). The Library's list, My Workout, the saved workouts, the calendar and a workout's
  own list show it, at the picture's shape on the picture's own wall and floor; the exercise's page and the camera's corner show
  the picture. An exercise published before shows its picture in the lists, as before. At 2000 exercises the lists' pictures are
  about 12 MB downloaded instead of 84 (both measured from the 13 made that day).
- **The camera question's picture** (`tracked`: file, width, height, bytes, points): one frame of `final.mp4` at the clip's own
  size, WebP quality 80 (11 to 42 KB), with no mark and no lines, at the movement's deepest moment (`deepestFrame`: the frame
  whose elbows, hips and knees seen are bent the most on the screen, of those with 8 of the camera's 12 joints seen; a squat's
  bottom, a curl's top, wherever the clip starts); `--at <seconds>` where that reads badly, as for a calf raise, which bends
  2 to 23 degrees over its whole clip against 32 to 113 for a squat, and is given its top. Its 33 points are read again in that
  very frame as made, by the phone's own model (`pose_landmarker_full.task`, its sha256 pinned with the phone test's), each kept to
  a thousandth where the camera would draw it (seen and in the picture, 0.5) and none where not; `--no-lines` publishes it with
  none where the second sheet shows them wrong. A real person is never read: a folder among Kd's videos of real people or in
  `measured/` is refused, final or not. About 0.55 KB of the Library's download an exercise.
- **An exercise published before** is made with `--keep`: its clip and picture kept as published (the command makes the same
  bytes from the same folder, and refuses a new name for either without `--replace`, or every phone would download it again),
  the small picture from the published picture's own bytes (`--from` another exercise folder's media, checked by its sha256).
- **The question** is Kd's drawing (`docs/design/phone/pages/camera-question.webp`) where the exercise's question picture is on
  the phone as the question opens: a page of its own, the picture from the top of the phone, dimmed a little, its body whole and
  as large as the room between the phone's clock and the words lets it be, the camera's own lines, rings and corners drawn
  on it by the phone (`BODY_RULES`, `BODY_SIZES`, the camera's own numbers), darkening into the page; then the exercise's name
  alone, the same words and buttons as the box, the drawing's small white lock (every other camera screen keeps 53l's orange
  one). The body always lies in the room between the clock and the darkened foot (`stillPlace`): a body standing at full height
  (the calf raises) is shown a little smaller than the screen, its edges melting into the page, never cut to fill it. The
  picture's band is held at the size it opened with, so words that change (KWAZO Pro's line) never move it. Not on the phone
  yet, or none: 53l's box. Looked for once as each question opens, so a picture that comes while it is read never changes the
  screen. It is asked for ahead, with the exercise's voice: as its page opens and for every exercise in My Workout (asked for
  only as the workout opened, a member's first camera workout met the box, found on Kd's phone); the workout asks for every
  exercise's small and question picture as it opens too, and the clean-up keeps them while the Library names them.
- **The server** sends both only where a published exercise names them. It keeps the files the Library names in memory and
  reads them again only when a publish has added a copy (one numbering for both channels): read on every request, the check went
  through every exercise's row, 67 ms of the database's time a picture at 2000 exercises before this job and 110 ms with the two
  new places, where a phone scrolling the Library asks for one a card; now 0.015 to 0.07 ms a picture, and one read of about
  105 ms after a publish (all measured 2026-12-18 on the laptop's Postgres, 2000 entries the size of the squat's).
- **Published as Kd made them** (2026-12-05): the Smith squat's clip bends the knees to 104 degrees where its reference video
  bends to 55, and the hips to 121 where it bends to 87 (Kd's `motion_check.py`), in a lifelike room with trainers on the
  barefoot man; the split squat's shows a tattoo, the hip thrust's another bench, both more lifelike than their pictures.
- **Measured** (the command, 2026-12-05): five clips 10.2 MB → 1.0 MB (127 to 298 KB), five pictures 8.5 MB → 0.28 MB (28 to
  82 KB), 1.29 MB in all.
- **The cautions drop down** (Kd's drawing, 2026-12-05; it replaces 63a's one alert each): above the tabs, one Safety row,
  folded as the page opens, showing the warning sign and how many there are, on every tab; pressed, they open under it, each
  whole and in its file's order, a red dot before each; pressed again they fold. An exercise with none has no row.
- **The Library's fixed bar lets go at once** (Kd's click-through): after a thumb's flick back to the top it stayed over the
  Library's picture for about a second (recorded on his phone, 2026-12-05: nine frames at eight a second, the page back at
  the top), because every card and its muscle figure was drawn again as the bar changed while the page passed Find by
  muscle. The cards are now drawn again only when what they show changes (`Cards`, `LibraryPart.tsx`), and the page checks
  where it is when a scroll comes to rest; recorded again, the bar lets go within one frame. Its look and who may press it
  follow one state, as before: a first fix that had the phone show and hide it alone let it be seen in one place while
  presses went to another (round one's review). A press made 0.3 s after a flick down lands on the fixed bar's chip, and one
  after a flick up on the bar in the page (recorded).

**As built in 53m-ii (2026-12-18; `rulings/2026-12-18-53m-ii.md`; planned for 1000 to 2000 exercises).** The exercises' downloads
on a phone (`library-media`: pictures, the lists' small pictures, the question pictures, clips and voice clips) are kept within a
room of their own, so that the whole app stays under Kd's 200 MB on a member's phone (the app alone read 107 MB on his after
21h-i) and something else growing never costs a member an exercise they use.
- **The room is 40 MB** (Kd) of the files' own bytes, a million bytes to a MB (`mediaRoom.ts`, `ROOM_BYTES`). At 2000
  exercises the lists' small pictures are about 12 MB of it, and each exercise opened about 0.35 MB more (measured on the 13 published).
- **Past it, the file shown on a screen longest ago goes first**, then the next, until the folder fits; of one day, by name. The
  day each file was last shown is a note in the same folder (`shown.json`, by file; it names nobody): a file is marked the first time
  a screen shows it (or it lands) each time the app is opened, never at each drawing, and the note is written 5 seconds after the first
  mark. A file the note does not hold counts from the day it came; a note that cannot be read, the same.
- **Never removed, whatever room they take:** every file of an exercise in My Workout, in a saved workout (the phone's copy, and a
  save not yet on the server), in the workout being done or a finished one not yet on the server, or done in a workout in the last
  90 days, of anybody who has used the app on this phone; a file shown since the app was opened; a download in flight. "Done" is a
  workout ended with a set of it (Kd: never "opened", which would let a member's browsing fill the room and keep it full), noted in
  the person's own `exercises-done-<id>.json` (on the phone alone, removed with the account; each time the app opens for the
  person every date 90 days old is removed from it, and one ahead of the phone's clock taken as now) and, for camera sets before this job,
  read from the coach's note (53j). All of those past 40 MB together: the folder stays over and nothing is removed. A removed file
  comes back the next time a screen asks for it.
- **When:** after the clean-up, once for each fresh answer of the Library. Under 40 MB it is one look at the folder's whole size;
  only past it are the folder's files and everybody's own files read.
- **Read by name, through Expo's older file calls** (`expo-file-system/legacy`: the folder's size, its names, each file's size and
  date, and the deletes), the clean-up's listing too: the newer calls make an object of each file on the app's own thread.
  Measured on Kd's phone (moto g35, the Exercise 1 copy), with a made person's Library of 2000 exercises and 2,662 files (60.5 MB):
  built first with the newer calls, the clean-up's listing held the app 5.4 s and the room's 12.6 s; with the older calls, past
  40 MB the room removed 1,333 files in 4.9 s with the app never held more than 104 ms, the clean-up took 99 ms, and under 40 MB
  the room took 119 ms (held at most 46 ms). The 90 files of the made person's 15 exercises in use, shown longest ago of all, all
  stayed; the folder ended at 39.89 MB; Kd's own 61 files were untouched.
- **Found, not this job's:** the clean-up reads every Library copy kept on the phone again at each fresh answer (since 53h); a
  2000-exercise copy held the app 2.2 s there on Kd's phone.

**As built in 53m-iii (2026-12-19; `rulings/2026-12-19-53m-iii.md`; planned for 1000 to 2000 exercises).** The Library kept on
the phone is read once while its file stays as it is, and a slice at a time.
- **One reading for every page** (`store.ts`, `readKept`): the Library, My Workout, a workout and the camera's question, its
  summary, History and the share card all share the copy read from the person's file, held until the file's size or time
  changes. A newer copy from the server is held as it is written, so no page reads the file again for it; its exercises are
  checked once (until then twice: once to accept the reply, once to read it).
- **A slice at a time:** a reading gives the phone back for a moment after each 50 ms (`slices`, `SLICE_MS`), so a press is
  answered well inside the tenth of a second it takes to feel at once. Measured on Kd's phone (moto g35, the Exercise 1 copy)
  with a made person's 2000-exercise copy (9.4 MB), four pages reading it and the clean-up reading every copy twice:
  - master: every page and every clean-up held the app 2.2 to 2.5 s, each time; the heap grew to 126 MB.
  - 53m-iii, a usual open: the first page had the copy in 2.7 s with the app held 92 ms at most; the other three pages 18 to 21 ms;
    the clean-up 37 to 84 ms (held 40 ms at most); the heap 80 MB.
  - 53m-iii, the first open after the update (a copy kept on one line): the first page 2.8 s, held 286 ms at most (the one-line
    copy read whole, once), then kept again by line after the pages had it.
  - Slices of 12 ms were tried first: each give-back cost about a frame on that phone, and the first page took 4.6 s.
- **Kept one exercise to a line:** a first line with the download's frame and how many exercises follow, then each exercise as it
  came, so a newer phone still reads facts this one skips. A copy kept before (the download on one line) is still read, whole, and
  kept again one exercise to a line after the pages have it, while its file is still the one read. An app from before 53m-iii
  cannot read a copy kept by line: it asks the server for the whole Library once, as on a first open. A copy
  with a line lost or broken is none, never a Library short of exercises, as its fingerprint would keep the whole one from coming
  again.
- **Held:** one copy whole at a time, the person signed in's (about 27 MB at 2000 exercises on the laptop; before, each page held
  its own). The clean-up and the room (53m-ii) read each other copy on the phone once while its file stays as it is, and hold only
  its exercises' file names (0.26 MB for 2000 exercises of 6 files each, on the laptop).

### 13.5 What a workout keeps (job 61)

- **The save** is one whole workout under the id the phone made. Sent twice it is one
  workout, and XP and the streak are given once. Somebody else's id is refused as not
  found. The old save route stays for the web, untouched.
- **A workout:** its name, start and end, the person's time zone, what it was started from
  (their saved workout, the app's plan, the gym's plan, or nothing), the effort stars, and
  the heart rate from a connected monitor (Kd, 2026-11-12).
- **A set:** the exercise, its place in the workout, its target and what was done (reps or
  seconds, and weight), the rest taken, how it was counted (camera · by hand · timer), and
  for a camera set the summary of §2.4 with the two facts of §13.3. Weight is kept in whole
  grams and shown in the person's kg or lb.
- **An exercise the server does not know refuses the whole save with a reason the phone
  understands.** The phone keeps the workout, reads the list again and sends it again.
  Nothing is dropped in silence.
- **Limits and reckoning.** Reps, weight, time and the number of sets are held inside
  limits, time against the workout's own length, and the route has its own rate limit. The
  server reckons calories with ONE formula with a version number (MET, the person's weight,
  the active time), XP by the kept level curve, and the records.
- **Records for each exercise**, worked out from the sets when read and never stored:
  heaviest weight, most reps, best set by estimated one-rep max (Epley's formula, named on
  the screen as an estimate), longest hold, most lifted in one workout. "New record" is
  told against everything before that workout.
- **A planned workout** is one shape: a name and, in order, exercises with their sets,
  targets, weight and rest. A person's saved workouts use it now (list, save, delete, with
  a limit for each person); the app's weekly plan (item 36) and the gym's plan (Stage 2's
  24b) use the same shape when their folders build them.
- **History:** a month, a day's workouts, and one workout set by set.
- **The other readers** (goals, XP, the boards, the gym's numbers) keep reading the same
  tables; a new column is empty for an old row, and a camera set is still marked as the
  engine's so none of them changes. Every new column or table joins the privacy download
  and delete lists and the policy's words in the same pull request.

**As built in 61a (2026-11-18).** The save is `POST /v1/workouts` (`workoutSaveSchema` in
`packages/shared`, `apps/api/src/modules/training/`); its Idempotency-Key is the workout's id.
- **Answers:** 201 saved · 200 saved already · 400 a broken phone (a NUL character included), naming
  its fields and never its values · 404 somebody else's id · 422 `unknown_exercise` with the id words · 429 past ten a minute
  for the person (never counted by address).
- **Kept** (migration 0244, new columns on `workouts` and `workout_sets`, empty on every old row): the
  name, end, time zone, what it was started from, the effort stars, the heart rate's average and
  highest (the readings are not kept, as a run's); for a set its unit, target, weight in grams, rest
  after it and how it was counted. Reps done stay in `reps` and time done in `hold_ms`; a set by hand
  or timer is `log_only`; `engine_version` is the app's version, as the old route's means. Counted by
  camera is refused until job 64b adds it with the set's summary.
- **Known exercise:** any exercise with a Library row, a removed one included (the next publish brings
  it back as 'hidden'); only an id word the Library never had is refused. The save holds the publish
  lock shared, so no set lands between a publish's question and its answer. Once its fields pass the
  shared schema, an id already the person's is answered "duplicate" before anything else is asked (its
  end, its exercises), so a saved workout sent again is never refused later.
- **A set is kept in its own unit and weight**, as the phone's list had them, whatever the Library
  says when it arrives: refusing it would leave a finished workout that can never be saved after a
  Library edit. Job 61b's records read each set by its own unit.
- **Time zone:** kept by its own name as the server spells it ("asia/kolkata" is kept as Asia/Calcutta,
  Etc/GMT-3 as itself). One the server cannot use (not a zone, or an offset such as +05:30, which
  Postgres reads with the opposite sign) is kept as none and never refuses the workout; a day is then
  worked out in the person's own zone.
- **Limits:** 200 sets; 1,000 reps; four hours a set; 1,000 kg; an hour's rest; 12 hours a workout; its
  sets and rests within its length, with a second a set of slack; a time done no more than a second
  past its set; an end no more than five minutes past the server's clock. The phone measures the
  length with its steady clock.
- **Calories:** version 4 (`training/calories.ts`): a set's time at its exercise's Library MET, a set
  with nothing done and every rest at REST_MET 1.8, a pause at nothing, all spent against the
  workout's length in the order of the sets. XP and the streak are worked out again from history after
  the commit, as for the old route, so a second send gives nothing twice.
- **Old readers:** the old exercise mix (`/v1/progress/distribution`) leaves out an exercise with no old
  family; the history, a workout's page and its summary read a new workout unchanged.
- **Measured** (2026-11-18, `apps/api/tools/measure-workout-save.ts`, local database, the api's pool of
  10): a usual save (20 sets, an hour of heart rate, 51 KB) holds the server 7.2 ms, the biggest (200
  sets, 12 hours of heart rate, 652 KB) 46.3 ms; 199 people saving at the same instant took 3.0 s in
  all, 2.5 s each (median), and the server answered nobody for at most 15.8 ms at a time.

**As built in 61b (2026-11-18).** Four reads beside the save (`apps/api/src/modules/training/history.ts`,
shapes in `packages/shared/src/library/workoutHistory.ts`), each the person's own:
- **Routes:** `GET /v1/training/month?month=YYYY-MM` (the days and how many workouts on each) ·
  `GET /v1/training/days/:day` (that day's workouts in the order they started, the first 100, with `total`) ·
  `GET /v1/training/workouts/:id` (set by set, with its new records) · `GET /v1/training/exercises/:exercise/records`.
  Somebody else's workout, a broken id and an exercise the server never had are 404; a bad month or day 400;
  120 reads a minute for the person, never by address.
- **A day** is the day in the zone the workout was done in, or in the person's own zone for one kept without one. The person's
  own zone is read by its name, once, for the plan's days too; one kept as an offset ("+05:30", which Postgres
  reads with the opposite sign) is UTC, in the old history's reads as well.
- **Free plan:** the month, the day and the records read back the old history's days (`historyGate`, the same
  rule) and say so in `limitedToDays`. A workout's own page opens whatever its age, as the old one does, and its
  "New record" is told against everything before it: told against only part of the past, it could call a set a
  record that is not one.
- **The rule** (`training/records.ts`, pure, table-tested): a set with nothing done is no record; a set is read in
  its own unit (an old set with a hold is in time); heaviest, most reps, best estimated one-rep max (Epley, sets of
  1 to 10 reps with a weight), most lifted in one workout (reps sets), longest hold and heaviest in time; a tie
  keeps the first time it was reached; "New record" needs something of that kind before it to beat, so the first
  time is not a record. An exercise the Library never had is named null; the phone shows its id word.
- **Measured** (2026-11-18, `apps/api/tools/measure-training-history.ts`, local database, 846,622 sets in the
  table): for a person of 1,560 workouts and 46,800 sets, the server answered nobody for at most 4.9 ms on a
  month, 2.7 ms on a day, 16.7 ms on their newest workout with its new records against five years, 16.4 ms on an
  exercise's records over five years. The database sends only the first set of each way a set was done, and each
  workout's lifted total: reading every set held the server 75.6 ms.

**As built in 61c (2026-11-19).** A person's saved workouts (`apps/api/src/modules/training/saved.ts` and
`savedRepo.ts`; the shape is `plannedWorkoutSchema` in `packages/shared/src/library/plannedWorkout.ts`, which
items 36 and 24b take as it is):
- **The shape:** a name (1 to 60 characters) and 1 to 50 exercises in order, each with its unit (reps or time, as
  the phone's list had it) and 1 or more sets of a target, a weight in grams (or none) and the rest after it (or
  none); 200 sets at most in all. The same exercise may come twice.
- **Routes:** `GET /v1/training/saved` (the list, the most recently changed first: each one's exercises' id words
  in order, each once, and its number of sets; with `most`) · `GET /v1/training/saved/:id` (one, whole) ·
  `PUT /v1/training/saved/:id` (save, or save a change, under the phone's own id) · `DELETE /v1/training/saved/:id`.
  Somebody else's saved workout is 404 to all four; a broken id is 404 to a read or a delete and 400 to a save.
  Saves and deletes 30 a minute for the person, reads within the 120 of the history; never by address.
- **A save** answers 201 created, or 200 `updated`, `unchanged` (the server holds this change or a newer one, by
  the phone's `editedAt`, so a late send never undoes a newer change) or `removed` (the person deleted it; nothing
  is kept and the phone forgets it), with the `editedAt` the server holds (one finer than a millisecond is
  refused, as a broken phone, so what is kept is what reads back): an
  "unchanged" whose `editedAt` differs from the phone's tells it to read the saved workout again. A save and a
  delete of one id take a lock on the id, whoever sends them, so an id has one owner. 422 `unknown_exercise` as for a workout; 409 `saved_workouts_full` past
  **50 for each person, on every plan** (Kd, 2026-11-19; since 21e-iv-b the person's plan's, below), counted under the person's own lock so two at the same
  instant cannot both pass; 400 for an `editedAt` more than five minutes past the server's clock. It holds the
  publish lock shared, as a workout's save does.
- **A delete** answers 204, sent twice too, and for an id the server does not hold yet: the id is kept with its
  owner (`saved_workout_removed_ids`, as `meal_removed_ids`), so a save of it still on its way keeps nothing. A
  person's newest 1,000 are kept and the oldest go, so deletes cannot add rows for ever.
- **Kept** (migration 0245): `saved_workouts`, `saved_workout_sets` (no user_id of its own, collected with its
  saved workout by the cascade) and `saved_workout_removed_ids`, all three in the privacy download and delete
  lists and the policy's words. The old `workout_templates` is left as it is. A publish asks of saved workouts
  too: an exercise one names stays 'hidden' while its file is gone.
- **Measured** (2026-11-19, `apps/api/tools/measure-saved-workouts.ts`, local database, 209,750 saved sets in the
  table, the api's pool of 10): for a person at the limit (50 of 200 sets), the server answered nobody for at
  most 7.0 ms on the list (8 KB), 6.3 ms on one (13 KB), 5.4 ms on a new one, 5.9 ms on a change and 2.2 ms on a
  delete; 200 people saving 200 sets at the same instant took 0.9 s in all and the server answered nobody for at
  most 23.7 ms. The publish's question was measured over this folder's 3 Library rows only (2.6 ms).

**As built in 21e-iv-b (2026-12-14; Kd, `rulings/2026-12-14-21e-iv-b.md`: "2 saved workout and 5 exercies per workout").** The
free plan saves 2 workouts of 5 exercises each; KWAZO Pro and a paying business's plan 50 of 50 (`savedLimitsFor`, from the
person's `pro_features`, read in the save's own transaction). The list says both (`most`, `exercisesMost`). A save of more
exercises than the plan saves is 409 `saved_workout_too_long` with `most`, unless the saved workout already holds at least as
many (`exercisesSaveable`: one made longer while the person paid keeps its count, or fewer, and never grows); a third new one
is 409 `saved_workouts_full` with the plan's `most`. Both carry a `message`: before, `saved_workouts_full` had none, and the
phone read it as no answer and said the workout waited on the phone. Nothing is deleted when a plan ends. Only saving is
limited: My Workout still holds and starts 50 exercises for everybody. On the phone, the line under Start workout says "The free
plan saves workouts of up to 5 exercises. This one has 6. You can still start it." or "You have 2 saved workouts, the most the free
plan keeps. Delete one to save this one.", each with the dim See KWAZO Pro; Make a copy says the same and is not offered; See all
says "1 saved workout of 2 on the free plan" (or "3 saved workouts. The free plan keeps 2."). The limits are the server's last
word, kept with the phone's copy of the list; until it has said them (a phone that never read the list, an older server), a save
is sent and the server's refusal says why.

**As built in 64a-ii-b (2026-11-22; Kd's "yes" of 2026-11-21).** A workout counts its time trained, never its pauses: the
save carries `trainedMs` (the time the workout's screen showed, every pause and every away-time past 10 minutes left out), no
longer than its length and never shorter than its sets and rests (a second a set of slack), a whole number of milliseconds up to 12
hours, else 400. The server keeps it as `workouts.duration_ms`, which Hours Trained, the minutes challenges, goals and the gym's
numbers read; the start and end stay the workout's own, and the calories are unchanged (version 4: a pause was never charged). A
workout kept on a phone before it sent the field still saves, counting its sets and rests within its length (`trainedMsOf` in
`packages/shared`). Workouts saved before it keep the length they were saved with: only the folders' own test accounts have any,
as the testers' store version (17 November) has no Start workout.

**As built in 64b-i (2026-11-28; `rulings/2026-11-28-64b-i.md`).** The save takes a set counted by the camera: `counted:
"camera"` with `camera` (`cameraSetSchema` in `packages/shared`), present on a camera set and on no other, else 400.
- **What it carries:** `done`, the camera's own count in the set's own unit (reps, or whole seconds held), whatever the person
  changed by hand; `left`, "chosen" (Count this set myself) or "camera_stopped", null when the camera counted to the end;
  `engineVersion`; and `summary`, the movement engine's §2.4 summary less the set's own fields (`definitionVersion`,
  `repScores`, `faultCounts`, `watchedMs`, `tempoMsAvg`, `romStats`, `view`), null for an exercise the camera counts with no
  camera file of its own (the squat's twins until job 54). A set done with Follow along is the person's count or a timer's,
  never the camera's.
- **Nothing of the body:** every object is strict, so a picture, body points, the old summary's free-form `calibration` or a
  form score of the phone's own refuses the whole save, the reply naming the field, never its value. A mistake is named by
  the camera file's own id rule and a count reading by its movement's rule-name rule, at most 32 mistakes and 8 readings, a
  reading within ±1000: 33 body points cannot ride in as readings. Each counted rep at most one score (none for a hold), at
  most 10,000 in one workout (`repScoresMost`), which job 64b-ii's phone keeps to. A hold's camera time is no longer than
  the set lasted (a second of rounding).
- **A body of many keys costs nothing (round one):** Zod checks every key of a record and names every unknown key of a strict
  object, so a record of 131,594 keys held the server 522 ms and answered 500. The route counts every object's keys in the
  body's text before parsing it (`countJsonObjectMembers`, `objectMembersMost` 15,000 for this route alone; the biggest save
  the schema takes has 12,412) and answers 413; a record's keys are counted before any is read; a refused save's reply
  names at most ten problems and at most five unknown keys of each (`saveIssueWords`). Measured: the reviewer's body refused
  in 7.1 ms; the worst bodies within the count (14,950 bad record keys, or unknown keys on a set or a summary) 8.5 to 13.6 ms,
  their replies at most 144 characters.
- **What the server works out:** each camera set's form score, the mean of its reps' scores rounded (`setFormScore`), null with
  none, never a good one; the workout's, the mean of its camera sets' scores (`workoutFormScore`, the old route's rule), which
  XP's form bonus and the badges read; the time watched kept no longer than the set lasted.
- **Kept** (migration 0249): a camera set is `mode` 'engine' with its facts in the columns the old route fills; new
  `camera_done` and `left_camera`. The database refuses, whoever writes it: the camera's facts on any other set, a camera set
  that is not the engine's or has no count or engine of its own, a set by hand or by timer that is not 'log_only' (and so can
  carry no score); the provenance check widened by one case only (a camera set with no camera file names its engine and
  carries no score). The privacy download carries the new columns (`SELECT s.*`), the delete removes them with the workout, and
  the policy's §3.6 names them.
- **History** (`GET /v1/training/workouts/:id`) gives each set's `formScore` and the workout's, none for a stored one outside 0
  to 100 (nothing in the database bounds the old import's numbers, and the phone would refuse the workout); the web's old
  workout page reads a camera set as the engine's, with its score.
- **Cost, measured** (`tools/measure-workout-save.ts`, on the charger, the other folder working): a usual save (20 sets, 7 by the
  camera, an hour of heart rate, 53 KB) holds the server 7.9 ms; the biggest the schema takes (200 camera sets at their most and
  12 hours of heart rate, 1,134 KB) 88.6 ms to check, and written alone it answered nobody for at most 80.4 ms; 199 people saving
  at once took 4.6 s, the server answering nobody for at most 24.1 ms at a time. The route's body limit is 1.5 MB for it (a
  test builds the biggest save, 1.19 MB, and holds it under the body and list limits).
- **Not in 64b-i:** the phone's side, Camera or Count myself in the workout (64b-ii); which exercises the camera may count is
  not checked by the server until the Library's download carries the camera files (§13.3).

### 13.6 The phone (jobs 63 and 64)

- **The list is kept on the phone** and searched there, so search answers at once and works
  with no internet after the first open. Search reads names, other names, muscles and
  equipment, with name matches first. Filters: muscle, equipment, level, kind, and how it is
  counted (the three levels).
- **An exercise's page:** the clip or its still picture, the level in one line, equipment,
  muscles, about, steps, mistakes (each with its tick or "the camera cannot see this from
  here" once folder 1 has it), the person's own records, and Add to workout.
- **The Workout tab** follows §11.8's steps as Kd gave them: Choose the plan you want (the
  app's, the gym's, your own); one screen for the whole workout; Camera or Count myself
  picked every time; a set's target from the plan or the person, never from last time; the
  set ends by itself at its target.
- **The workout's steps are one pure piece**: the same presses in give the same state out,
  tested as a table (start, a set done, rest, skip, pause, stop, the phone closed and
  opened). The screen only draws it. It is written to the phone at every step, so a dead
  battery loses nothing.
- **Kept until saved, built once.** One shared piece holds what waits for the server, with
  the three answers the app already knows (saved · refused · no answer). Job 64a builds it
  with the workout. The four older copies (meals, weigh-ins, runs, minutes) are not
  rewritten here.
- **Ids** are made from the phone's proper random source, never `Math.random`.
- **Goals' exercise picker** reads this list (names, and "measured in reps") from job 63.
- Sound in a workout uses one player, shared with job 53; whichever job comes first asks
  Kd for the package. (64a-vi came first: expo-audio 57.0.5, `apps/mobile/src/sound/soundNative.ts`, Kd's "go".)

**As built in 63a (2026-11-19).** Workout → Exercises is the Library (`apps/mobile/src/screens/library/`, rules in
`apps/mobile/src/library/`), drawn from Kd's approved drawing of that day.
- **The figures** are Kd's own four line drawings (male and female, front and back, made in ChatGPT), each half mirrored
  onto the other and every closed shape named as a muscle by `apps/mobile/tools/figures/trace.py`, which writes
  `src/library/figures.ts`. A test holds them to the word list: every muscle is drawn or lights a drawn one, and the male
  and female figures show the same muscles. The figure is the person's own, from their setup answer, with no switch (Kd,
  2026-11-19: a man never sees the female figure, a woman never the male one); "other", "prefer not to say" or none show
  the male figure.
- **The list kept on the phone:** the newest download in one file for everybody (`library.json`), shown at once; each open
  asks `GET /v1/library` with its fingerprint (If-None-Match) and 304 keeps it. With no copy and no internet the page says
  "Couldn't load the exercises" with Try again. The phone reads the download through `readPhoneLibrary`
  (`packages/shared`): any short word is taken, one exercise that cannot be read is left out, and one whose cautions cannot
  be read is left out, never shown without them. Only live exercises are listed.
- **Search** (`search.ts`, table-tested): the name (whole, its start, every word starting a word of it, then held in it with
  spaces and marks aside), then another name, then the muscles it works (main and also, never the steadying row), its
  equipment or kind; within each the most common first (63h; A to Z until then). A search made of a muscle's plain name ("biceps") reads plain names only, so the
  hamstring's "biceps femoris" does not answer it.
- **A card:** a picture (the app's own of that exercise, else of its kind, until job 62) shown whole in its own colours
  inside the card's top, never cut and never faded (Kd), a small figure lit, the level as plates, the main muscles' plain
  names, the starting target and the intensity as flames: the Compendium's own bands on the MET, light under 3.0,
  moderate to 5.9, vigorous from 6.0. Kinds offered are only those the Library holds.
- **The page:** the facts strip (sets × reps or time, level, intensity, equipment; none shown as the dumbbell struck
  through), every caution above the tabs (one alert each), then Muscles (front and back lit, a line naming the first main
  muscle, the three rows in gym terms: Primary, Secondary, Stabilisers), Instructions (one step a card, swiped, then
  About) and Mistakes (a mistake's first sentence as what goes wrong, the rest as the fix), then ⓘ Sources, which opens
  the list from the bottom. How it is counted reads "Manual tracking" for every exercise until exercise folder 1's 52a
  publishes camera data and its shape.
- **Round one (2026-11-19):** a copy is served by its frame and fingerprint, never checked again against today's word
  lists (`libraryCopyFrameSchema`), and a publish carries on a stored entry of an exercise whose file is gone in the words
  it was written under (`storedLibraryEntrySchema`), so a list may change without refusing what was published before. No
  figure is drawn until the person's setup answer is known; the answer the server last gave is kept on the phone for that
  person (`figure-<id>.txt`) and the kept Library is one file a person (`library-<id>.json`), both removed with the
  account. A Library not yet published (404) reads "Exercises aren't available yet". Search takes the muscle words people
  type ("quads", "core").
- **Not in 63a:** the filter button and "Find by muscle" (63b); records, calories a minute and Add to workout (63c).

**As built in 63h (2026-12-29; `rulings/2026-12-29-no-card-until-pro.md`, `rulings/2026-12-29-63h.md`).** The Library, its filters and Find by
muscle list the most common exercise first, by `lifts` (§13.2); one with no count comes after the counted ones, and those and any two alike
are A to Z. A search keeps its best match first, then the most common. The line over the cards, where one is shown, says "Most common
first" where two or more of them have a count, "A to Z" where none has, and no order otherwise or for one exercise (`orderWords`). A list kept on the phone from before the counts is A to Z until the next one comes. The camera is free on 20 exercises by name
(§13.2, "Free"). A workout already under way keeps the camera it began with: the mark is in the workout, never read again from the list.

**As built in 63b (2026-11-19, Kd's second drawing after his click-through).** Two screens, each from its own place on
the Library. **Find by muscle** (`FindByMuscle.tsx`; from the card, which shows the person's own figure front and back and
hides while searching or while a filter other than the kind is on): the person's own figure fills the screen, Front or
Back; two fingers zoom it about the fingers (up to four times), one finger moves it while zoomed, a double tap zooms in
where it lands and back out, and Fit body puts it back (`src/library/stage.ts`). Every muscle can be tapped: a tap is read
against each shape's outline (`muscleAt` in `figure.ts`), never by the shape's own press, so a double tap or a moving
finger picks nothing. One tap picks that exact muscle (the vastus lateralis, not the whole quadriceps; a deep muscle
belongs to the drawn one over it) and the same tap lets it go. Underneath, at once: the group's name over the muscle's
own (`muscleFamily`, `muscleTitle` in `words.ts`: "Quadriceps" over "Vastus lateralis"), how many exercises, and each as a
row (Primary or Secondary, level, starting target) that opens its page over the body; a muscle no exercise works says "No
exercises for this muscle yet." Show in Library puts it on the Library as a tag. **Filters** (`Filters.tsx`; from the
filter button): Muscle as one row that opens the same body ("Use this muscle"; its rows there are lines, not buttons), then
Equipment (No equipment first), Level, How it is counted and Kind as chips, only the values the Library holds, each with
its count; a choice already on is always shown, lit, even where the search has taken its exercises away (its count 0),
so it can be let go. Two choices in one group mean either, choices in different groups mean both, and a choice's count is
the exercises that have it with every other group's choices kept (`src/library/filters.ts`, table-tested). The counts are
taken within the search, so "Show 2 exercises" opens exactly two. Muscles are those an exercise works (main and also), never the
steadying row. Changes show on the Library only by Show; the ✕ leaves it as it was. On the Library each choice is a tag
with ×, and Clear all; the kind chips and Kind are one choice (a chip picks its kind alone, and a lit chip lets it go).
Where the search finds exercises that the filters hide, the Library says "No exercises match these filters", never that
nothing matches the word. The body screen is a window of its own on Android, so it
has its own gesture root. Until the setup answer is known there is no figure, so no Muscle row. Not yet: picking a muscle
with a screen reader.

**As built in 63c (2026-11-20, Kd's fifth drawing that day).** On an exercise's page, under the facts strip and its cautions:
- **Calories a minute** for the person's newest weight, the one a saved workout's calories are reckoned at (`kcalPerMinute` in
  `packages/shared`, held to the server's `kcalForSave` by a test): "About 5 kcal a minute for you, at 82 kg"; with no weight,
  "About 4 kcal a minute at 70 kg" and Add your weight, which opens Progress on Body; closing it asks for the weight again. No
  line until setup's answer is heard.
- **Your records**, read from the server (`GET /v1/training/exercises/:exercise/records`, which since 63c also gives `recent`:
  the person's latest seven workouts of the exercise in which something was done, each with its own best of each kind, by the
  same rule as the records), drawn as the gym's own things (`screens/library/Records.tsx`, rules in `library/records.ts`,
  table-tested). Heaviest as the loaded bar: a standard 20 kg bar with the standard plates a side (red 25, blue 20, yellow 15,
  green 10, white 5, the change plates the same) that make the weight exactly, and the estimated one-rep max (Epley, named as
  an estimate) as outlined plates beyond them, rounded down; drawn only for a barbell exercise in kilograms from 20 kg with every
  plate on the sleeve, else the number alone, and the estimate's plates left off where they would not fit. Each day shown is the
  workout's own (`days` in the answer, in the zone it was done in), as History tells it. No one-rep max is shown below the heaviest weight lifted. Most reps (red), best volume (amber, all sets of one
  workout) and longest hold (green) on the LED wall timer; the last times as its bars, each lit as far as it came to the
  record, the record's own workout in red with "PR". Which record leads: a time exercise its longest hold; one in reps its
  heaviest where the person has lifted a weight in it, else most reps. None yet: one line ("Your best set shows here after
  your first workout."), no box. A free plan's records say "From your last 90 days".
- **Add to workout** held at the foot: added once, pressed again it comes out, with "N in My Workout" and Open.
- **My Workout**, the Workout tab's second part, its count on its button: the exercises added, in that order, each opening its
  page, each with its ✕; one no longer in the Library says so. Kept on the phone in a file of each person's own
  (`my-workout-<id>.json`), removed with the account; at most 50. Start workout reads "Coming soon" until 64a.
- **Not in 63c:** Goals' exercise picker on this list (its job is Kd's to place).

**As built in 64a-i (2026-11-20, Kd's drawing of that day).** My Workout is now set up before it is done:
- **Kept on the phone** in the same file (`my-workout-<id>.json`, removed with the account), now `{ v: 2, name, items }`:
  each exercise in order with its plan (its unit and its sets, each a target, a weight in grams or none, and the rest
  after it), checked by `plannedExerciseSchema` and at most 10 sets. An exercise nobody has changed keeps no plan and
  shows the Library's starting numbers (its sets of its reps or time, no weight, 60 s of rest). 63c's `{ v: 1, ids }`
  is read as exercises on those numbers, so the update loses nobody's list; a plan that cannot be read leaves its
  exercise on them.
- **The page:** the workout's name over the picture (typed in place, 60 characters, "Name this workout" until named),
  and under it "3 exercises · about 14 min · about 95 kcal": a rep at 3 s, a set "each side" twice, the rest after
  every set but the workout's very last, calories as a saved workout's (MET × kg × hours, rests at 1.8,
  `KCAL_REST_MET` held to the server's by a test); where the person has given no weight, "about 95 kcal at 70 kg" with
  Add your weight, as the exercise's page says it (round one, H2); none until the weight is heard or where one
  exercise's MET is not known. Each row says its sets ("3 × 10 reps · 20 kg · rest 1:00", "4 sets · 10, 10, 10, 6
  reps · 35 to 40 kg · rest 1:00", "on some sets" where a set has none). Reorder puts up and down in place of ✕; Clear
  asks first and keeps the name; Add exercises opens the Library.
- **Setting up one exercise** (`SetUpSheet.tsx`, rules `library/workoutSetup.ts`, table-tested): a box from the
  bottom, About and Done at its foot.
  - **The weight**, the same for every exercise and offered on every exercise from "None" (Kd's click-through: *"weight
    needs to be a symbol tha can go with any exercises for representing weight not a barbell"*): a bumper plate in the
    app's orange, light running deep as its main buttons, with a soft orange glow and a steel hub, the number above the
    hub and the unit below, a small pop when it changes; black rubber reading "NONE" for no weight (Kd turned down a red
    face and a black one: *"orange type vibe better"*). Always the same size, so the box never moves under a press.
    − and + go 2.5 kg or 5 lb (a barbell exercise's + from none gives the empty 20 kg or 45 lb bar), up to 1,000 kg.
  - **Type a weight**, under the plate or a tap on the plate (Kd: *"a manually writing weight with a option should also
    be there"*), types it with the number keyboard, to one decimal: "47,5" is read, empty or 0 is no weight, words say
    "Enter a weight such as 47.5." and past 1,000 kg "Enter a weight up to 1,000 kg.". What is typed is kept by every
    way of leaving it (Done, ✕, the background, Back, About, another set, + or −); Done keeps the box open where it
    cannot be read (round one, H1 and L2).
  - **Sets** (amber), **reps or time** (red) and **rest** (green) on the LED wall timer, each with − and +. Time goes
    5 s a press under a minute, 15 s to five minutes, 30 s past it, from 5 s to an hour; reps 1 to 1,000; rest 15 s a
    press, to 10 minutes; sets 1 to 10, a new one a copy of the last.
  - **The sets**, always listed under the controls, "Every set" at the top: the line picked is what the controls
    change, and they always show its real numbers; a press on Every set gives every set the first set's number after
    it (Kd's click-through: "--" and "varies" with presses that changed nothing he could see).
  - **Your records** on the exercise's page keep 63c's loaded bar, with the chrome 1.25 kg change plate added so every
    2.5 kg step is drawn there.
- **The phone's reading of an exercise** now keeps `set.weight` and `set.eachSide` (`phoneLibraryEntrySchema`).
- **Not in 64a-i:** Start workout reads "Coming soon" until 64a-ii; saving it as a saved workout is 64a-iv.

**As built in 64a-ii (2026-11-21, Kd's drawing of that day).** Start workout on My Workout does the workout:
- **The steps** are one pure piece (`apps/mobile/src/library/workoutRun.ts`, table-tested): every press carries the phone's clock, and
  the workout's own clocks (`totalMs`, and `activeMs` less every pause) move on by the time that passed, never back. A set by hand
  counts reps (+, or a tap on the red number) and ends by itself at its target, or on Set done, which keeps the reps shown or the
  target where none were counted; a set measured in time is a timer ending by itself at its target, Set done keeping the time held.
  Then its rest, then the next set by itself; a timed set with no rest before it gets 10 s to get ready (Start now skips it). The
  set's target and weight change right there; −15 and +15 change a rest, Skip rest ends it, and the set just done by hand can be
  put right during it. Reset set, Skip exercise, Pause (every clock stops), End with a question: End and save keeps the sets done,
  Discard workout keeps nothing (Kd: the browser's Stop lost the workout). Every phase that ended while the app was away ends at its
  own time, in order; away more than 10 minutes, the workout comes back paused from when it was last seen.
- **Kept on the phone** in a file of the person's own (`workout-now-<id>.json`, `workoutRunSchema` in `packages/shared`), written at
  every press and every 15 s while the clocks run; removed with the account. It holds each exercise as it was at Start, so the
  workout goes on with no internet and whatever the Library says meanwhile.
- **Kept until saved, built once** (`apps/mobile/src/session/waitingList.ts`): the one shared piece; anything sent whole under its own
  id is written to the person's file before it is sent, sent oldest first, and taken out only when the server answered. Saved ·
  refused (words for the person) · not now (no answer, 401, 422, 429, 5xx), tried after 15 s, then twice as long each time up to 5
  minutes, and at once when the app opens or comes back. A finished workout goes to it (`workouts-<id>.json`, at most 100), and only
  once it is there is the workout's own file emptied; a phone that dies between the two hands it over again, kept once by its id.
  Then `POST /v1/workouts` (61a) with the workout's id as its Idempotency-Key, made by `expo-crypto`. Its sets: by hand `hand`, a
  timer `timer`; `startedFrom` "none" until 64a-iv; no heart rate until 64a-vi; at most 12 hours long, never shorter than its sets
  and rests; its time trained beside it since 64a-ii-b (§13.5).
- **The screen** (`apps/mobile/src/screens/workout/`): over every tab, as a run is; the exercise's picture with "Exercise 1 of 3 · Set 2
  of 3" (in a rest, "Coming up next" and that set), the LED wall timer (reps red, target amber, the rest's ring green, get-ready
  amber, PAUSED with a capital D), the set-up box's weight plate, Next up, one main button saying what it keeps. The screen stays
  awake. Put away (the arrow, or Back), a bar over every tab says "Workout in progress" and opens it again, and My Workout says Open
  workout. Its last screen: Workout complete, its time, sets and exercises, and "Saved to your account", "Saving…", "Saved on this
  phone" (no answer), or "This workout couldn't be saved." (also on My Workout until OK).
- **Round one (2026-11-21):** a workout ending more than five minutes past the server's clock (a phone whose clock runs fast)
  is answered 400 `not_ended_yet` (`WORKOUT_NOT_ENDED`), its own word, and the phone sends it again later, never refusing it for
  good; a set or a rest left open is kept as no longer than the 12 hours a save allows, so a workout is always one the server and
  the phone's file take; a finished workout the waiting list could not keep (full, or its write failed) stays in the workout's own
  file, is handed over again every 15 s and at each open, and Start workout waits for it ("Your last workout is still being kept on
  this phone. Try again in a moment."); a workout of more than 200 sets does the first 200, and My Workout says so; "Saved on this
  phone · It goes to your account as soon as it can."; the time shown is the time trained, every pause left out.
- **Not in 64a-ii:** the summary (64a-iii), saved workouts (64a-iv), history (64a-v), heart rate and sounds (64a-vi), the camera (64b).

**As built in 64a-iii (2026-11-21, Kd's drawing of that day, its fonts and glow brought down at his word).** A workout's last
screen (`apps/mobile/src/screens/workout/Summary.tsx`, words `afterWords.ts`, table-tested):
- **What the phone holds shows at once, with no internet:** confetti (none under Reduce motion), the wall timer with the time,
  calories and sets (calories unlit until the server's are known), whether it is saved, then three tabs. **Sets:** every set
  done, exercise by exercise, "8 reps of 10" where a set stopped short, the weight, what each exercise lifted in all, a gold PR
  on the set that made a record. **Recover:** the cool-down stretches and the water reminder (500 ml in 30 minutes, 17 fl oz
  beside it in imperial). `Finished` now carries the sets done and the exercises as they were at Start.
- **What the server works out** fills in once the workout is saved: `GET /v1/training/workouts/:id/summary`
  (`workoutAfterSchema`, `apps/api/src/modules/training/summary.ts`), the person's own workout only (somebody else's, a broken
  id or none is 404), within the 120 reads a minute of the history. It gives the calories the save worked out and the weight
  they are reckoned at (null: 70 kg, said so, with Add your weight), the stars as kept, XP earned (the workout's 50 and its form
  bonus, 30 where it made its week count and 100 where it made it perfect, Part 7 §3.5) with the level now, the
  streak now, each new record with what it was (61b's records, the heaviest, the estimate and most lifted in grams, most reps,
  the longest hold in seconds), and the meal ideas after a workout (the one rule of 34d-ii) with the allergy warning, which
  the phone's reading refuses empty, so no idea is drawn without it. **Results:** XP with where it came from, the level bar,
  the streak, New records under a bell, and How hard was it?. Waiting: "Adding up your XP and records…"; on the phone: "…
  show here once this workout reaches your account."; unread: "Couldn't load your XP and records." with Try again.
- **The stars** (Too easy, Easy, Just right, Challenging, Very hard): `PUT /v1/training/workouts/:id/effort`
  (`workoutEffortSchema`, 1 to 5), 200 with what the workout holds, 404 for somebody else's, 30 a minute for the person.
  On the phone each press waits in the one shared list (`library/effortSaving.ts`, `workout-effort-<id>.json`, removed with the
  account) under its own id, sent in the order pressed so the last pressed is kept, and only once its workout is on the server.
  A 404 or 400 is let go with no words (nothing the person could do); no answer, 401, 429 and 5xx are tried again.
- **The stretches** (`stretchesFor` in `packages/shared`): the old summary's words, picked by the plain names of the Library's
  main muscles of the workout's exercises, read from the Library kept on the phone. The old summary route and its
  `summaryContent.ts` stay as they are for the web's frozen page.
- **New workout** closes the screen onto Workout → Exercises; Done onto where the person was.
- **Round one (2026-11-21):** the weight beside the calories is the one the save worked them out at, kept on the workout
  (`kcal_weight_grams`, migration 0246, empty where none was given; a weigh-in after the save never changes the line); a
  person who has given a weight since reads "Your weight is saved. Your next workouts use it." in place of Add your weight;
  the XP adds the badges the save awarded (`forBadges`: a badge a workout can earn, never a meal's, awarded within 10 s of
  the workout's save and before the person's next workout or run; "· 50 for a badge"); the streak says "Train this week to keep it." where this week does not count yet (`streak.thisWeek`, 45a); a press of the
  stars counts as waiting until the server has it, and one the full list could not keep says "These stars couldn't be saved.
  Try again later."; a refused workout's Results says "This workout wasn't saved, so it earns no XP or records."; the shared
  waiting list takes `ready`, so stars waiting for their workout keep their place and never hold up another workout's.
- **Not in 64a-iii:** the form score and grade (64b, with the camera); the share card (item 39).

**As built in 64a-iv (2026-11-22, Kd's drawing of that day).** A person's saved workouts on the phone (61c's routes):
- **On My Workout** (`apps/mobile/src/screens/library/SavedPart.tsx`, one place on the page whatever My Workout holds): under Start
  workout, **Save workout**, which opens a box with the name (the same name as at the top of My Workout) and "3 exercises · 9 sets",
  then Save; "✓ Saved" once My Workout is exactly the saved workout it holds, and **Save changes** once it is not, whose box offers
  "Save changes to Leg day" and "Save as a new workout". What is saved is what Start workout does: each exercise the Library still
  offers, with its sets as set up (`toPlanned`); one no longer in the Library is left out, and the box says so. At 50 (the server's
  `most`) the box says "You have 50 saved workouts, the most you can keep. Delete one to save this one." with See saved workouts; past
  200 sets it says so. Under it, **Saved workouts**: the newest three (the first exercise's picture, the name, "3 exercises · 9 sets",
  the names), See all N (every one, in a box from the bottom, "4 saved workouts of 50"), the one My Workout holds marked In My Workout.
- **Load:** a press puts it in My Workout ("Push day is in My Workout."), asking first only where something would be lost (My Workout
  holds exercises that are not exactly the saved workout it holds), and asking to save it first, as any app does (Kd's click-through):
  "Save changes to Push day?" (or "Save Legs?") · "Your changes to Push day aren't saved. Pull day then takes its place in My Workout." ·
  Save and load Pull day · Don't save · Cancel. **Create workout**, beside Save workout, asks a name ("Create workout", Create) and
  gives an empty My Workout under it ("Pull is ready. Add exercises from the Library."), asking the same question first where My Workout
  holds what is not saved. The pen beside My Workout's name opens it for typing, as a tap on the name does. My Workout keeps which saved workout it holds (`from` in `my-workout-<id>.json`) until Clear,
  another load, or that one's delete; an exercise twice keeps its first place, and an exercise's first 10 sets (`fromSaved`). One
  this phone does not hold whole is read from the server; with no internet, "Couldn't load Push day. Check your internet connection
  and try again."; one gone, "Push day is no longer in your saved workouts."
- **Saved or not (round one, H1):** judged against what My Workout last loaded or saved (`base` beside `from`, `savedState`),
  never against the list alone. Where the account holds a newer change of it, made on another device, and nothing was changed
  here: "Push day was changed on another device." with Load the newer one, and loading another asks nothing; where both changed,
  the save boxes say "Push day was changed on another device. Saving replaces that change." A loaded saved workout holding an
  exercise since removed from the Library reads as saved; a save leaves that exercise out and says so. Create workout shows on an
  empty My Workout too. The `edited_ahead` answer carries `serverTime`, and the phone stamps the change again with it (still after
  the change it last heard of) and sends it at once.
- **Delete:** the bin asks first ("Delete Push day?" · "It's removed from your saved workouts." and, for the one My Workout holds, "My
  Workout keeps its exercises."), then "Push day was deleted."
- **Kept on the phone** (`apps/mobile/src/library/savedWorkouts.ts`, table-tested): the person's list as last heard
  (`saved-workouts-<id>.json`, with the whole of each one this phone saved or loaded at that change), so it opens with no internet,
  and each save and delete in the one shared waiting list (`saved-changes-<id>.json`, at most 200), sent from the moment the tabs open,
  in the order made, every 15 s and when the app comes back; both removed with the account. The list shown is the copy with every
  change still waiting laid over it; a list the server sent before a change's answer is asked for again, so a saved workout never
  vanishes. A change's time is the phone's clock and always after the change the phone last heard of. Answers: saved; `removed`
  (deleted on another phone) forgotten; `unchanged` with another time (a newer change elsewhere) reads the list again; no answer,
  401, 422, 429, 5xx and `edited_ahead` tried again; 409 says "You can keep 50 saved workouts. Delete one, then save this one again."
  on My Workout until OK; any other refusal "This workout couldn't be saved." A delete answered 404 is let go.
- **The server:** a change made more than five minutes past its clock is answered 400 `edited_ahead` (`SAVED_EDITED_AHEAD`), its own
  word, so a phone whose clock runs fast keeps it and sends it again once the server's clock has passed it, never losing it.
- **A workout started from a saved workout** (My Workout holds one still in the list) is sent as `startedFrom: "saved"`; the workout's
  file keeps the mark (`workoutRunSchema.startedFrom`, absent for one kept before).
- **The policy** says the phone keeps a copy of saved workouts and each save or delete until it reaches the server.

**As built in 64a-v (2026-11-22, Kd's drawing of that day).** History is Me → Progress → Calendar, the one place a person's
workouts are kept day by day (Part 6 §2: Progress holds history), with doors to it:
- **The calendar's days** are 61b's rule since 64a-v: `GET /v1/training/days?from=YYYY-MM-DD&to=YYYY-MM-DD` (`historyRangeQuerySchema`,
  both days included, at most 366, else 400; the person's own; within the history's 120 reads a minute) counts each workout on
  the day in the zone it was done in, as the month, the day and an exercise's records do; the phone asks for the year that ends on
  its today. The old `/v1/progress/heatmap` stays for the web. The year is read again each time the server takes a finished workout,
  and while finished workouts wait on the phone the calendar says "1 workout is saved on this phone. It shows here once it reaches
  your account."
- **A day** (`GET /v1/training/days/:day`): its workouts, each with its picture (its first exercise's), its name ("Workout" for one
  never named), "7:05 am · 42 min · 9 sets" (a workout under a minute is "1 min", never "0 min"), its exercises ("Bench Press,
  Barbell Curl and Plank", past three "… and 2 more"), and its calories. An exercise is named by ONE rule on the day and on the
  workout's page (`serverFirst`, round one L2): the server's Library name (the day's read carries `exerciseNames` since 64a-v),
  then the Library kept on the phone (`useNamed`), then its id word made readable. Today's box, which lies over the calendar,
  says the workouts still on the phone itself, never "No workout this day" (round one H1), and the day open is read again when
  the server takes one; pages read again from the newest workout sent (`useSentCount`), as the waiting list keeps only 50 ids.
- **One workout** (`apps/mobile/src/screens/workout/PastWorkout.tsx`, `GET /v1/training/workouts/:id`): the screen after a workout's
  own pieces (`WorkoutParts.tsx`, shared with the summary): the wall timer with the time trained, calories and sets, "About 238
  kcal for you, at 82 kg" (the weight the save used, `kcalWeightKg` on the read since 64a-v), how hard it was as the stars kept,
  the heart rate where one was kept, the new records with what each was (`recordValues` and Epley's formula now in
  `packages/shared`, one rule for both screens), then every set, exercise by exercise, a gold PR on the set that made a record.
  A workout of any age opens. Not found: "This workout is no longer in your history."; unread: "Your workout couldn't load." with
  Try again. An answer for a workout left, coming late, is never drawn on the next one's page.
- **Doors:** Today's Recent Activity names a workout as the person did (the old `/v1/workouts` list carries `name` since 64a-v) and
  opens it, as a run's row opens the run; a row that opens a page has an arrow. My Workout has **History** ("Your past workouts,
  day by day") under the saved workouts, opening Progress on the calendar.
- **Measured** (2026-11-22, `apps/api/tools/measure-training-history.ts`, local database, 846,685 sets in the table): for the person
  of five years, the calendar's year held the server answering nobody for at most 1.8 ms (a free plan's 90 days, 2 KB) and 1.2 ms
  (all 365 days, 8 KB).
- **Not in 64a-v:** stars given from History; a workout deleted or repeated from History (neither the web nor the phone has them).

**As built in 64a-vi (2026-11-23, Kd's drawing of that day).** Heart rate and sounds in a workout:
- **Heart rate** from the person's own saved monitor (37f-i), on the workout's screen in a row under the exercise's name, beside
  Sound (Kd's click-through: the top's buttons are one row over the picture, each on its own see-through backing) (`heart/HeartPill.tsx`, shared with
  the run's pill, larger): "142 bpm · Zone 3" in the zone's colour where a maximum heart rate is known, "No signal"
  where there is no reading in the last 5 s, never 0 or an old number; none at all with no monitor. Kept with the workout
  (`workoutRunSchema.heart`, `withHeart` in `library/workoutRun.ts`, table-tested): only while its clocks run, never while paused,
  after more than 10 minutes away, before the workout was last moved on, or once it is done; each reading on the workout's whole
  clock by when it came, one a second at most, none past 12 hours; the save sends only those within its length, so a heart rate
  never makes the server refuse a workout. The workout takes its readings from a queue of its own (`heartQueue` in
  `heart/monitor.ts`), so a run and a workout on at once each get every reading; a monitor being tried, another device and a
  reading with no heart behind it never reach it. The monitor is held connected while a workout is on. The server is unchanged
  (61a keeps the average and highest); the summary shows "Heart rate 138 average · 171 highest" worked out on the phone by the
  server's own rule (`heartSums`), the same line as History (`HeartLine`), and none with under a minute of it.
- **Sounds** (`library/workoutSounds.ts`, pure and table-tested; the browser's four tones, made as the app's own files by
  `apps/mobile/tools/make-workout-sounds.mjs`): a tick for a rep counted by +, two beeps when a set ends, a beep at each of the last
  3 seconds of a rest, a get-ready or a set measured in time, a rising "go" when the next set starts after a rest or a get-ready,
  except a set the camera counts or the question of how it is counted (53h: the camera's own "go" says when it can count).
  None while paused, for Pause or Resume, on coming back to the app, or after a tick more than 1.5 s late. The one player
  (`sound/soundNative.ts`, expo-audio 57.0.5) mixes with the person's music, never pausing it, and asks for no microphone; a copy
  of the app built before it plays nothing. Sound on or off beside the heart rate, kept for the person
  (`workout-sounds-<id>.json`, removed with the account). Sounds play while the app is open; with the phone locked or the app
  left, a rest ends silently.
- **My Workout** has "Heart rate monitor" under History, opening the same box as Settings and the Running page, whose words now
  say runs or workouts.
- **Found on the walk and fixed:** while a workout ran, every page reading the workout layer (the Dashboard, My Workout, the
  calendar) was drawn again four times a second, as the layer's value held the ticking workout (since 64a-ii; `master` the
  same): on Kd's phone the app's JavaScript ran at 100 % and presses landed seconds late. Pages now get the workout's place,
  changed only when something happens (`placeKey`); a page showing its time draws `WorkoutClock` alone, as often as the
  workout's screen. Measured on the phone (development copy): 22 to 50 % on the workout screen, 0 to 11 % on the Dashboard.
  A sound's first play in a session comes 0.5 to 1.3 s after the screen in the development copy (each file loaded from the
  bundler at first use), later ones 0.1 to 0.2 s; loading them ahead lost the set's end once on the phone and was taken out.
- **Not in 64a-vi:** a heart rate chart or zones kept for a workout (a run's 37f-ii-a); a notification when a rest ends with the
  phone locked.

**As built in 64b-ii (2026-11-28, Kd's drawing of that day and his own words for its question; `rulings/2026-11-28-64b-ii.md`).**
The camera in the workout (§11.8 steps 3 to 6):
- **Which exercises:** those the camera counts on this phone, the same way the Library measures them (`cameraFor`: today the
  Squat, judged by its camera file, and the Kettlebell Goblet Squat, counted by the squat's movement with no form rules of its
  own), marked as Start workout is pressed (`RunExercise.camera`); a phone without the camera's module marks none.
- **The question,** once a workout, as the first such exercise starts (`asking`; the set, or a hold's get-ready, waits
  for it): a box at the foot (since 53m-i, Kd's drawing where the exercise's question picture is on the phone: "As built in 53m-i"), headed by the exercise's name alone (Kd, 2026-12-17, 53l; "Live form check" until then), "Your camera checks your form, counts your reps and
  gives feedback." (Kd, 2026-12-17, 53l; "Your camera counts your reps and gives feedback." where it has no form rules), "Your phone processes the camera feed. KWAZO never saves the video or sends it to servers or any third
  party.", Start with camera, Count manually. An exercise with no form rules is never promised a
  form check (Kd, of a title "Live rep count": *"remove it"*).
  The camera turned off for the app: "Camera access is off", Open
  settings. The answer is kept for every exercise after it in this workout (`choice`; Kd, 2026-12-17, 53j), which the box says where
  the camera counts another ("Your choice is kept for this whole workout."); a new workout asks again. Start with camera in a set by
  hand changes it from there on. An exercise the camera does not count is by hand and leaves the choice as it was; Follow along is
  for its own exercise. On the free plan the exercises that are not among the 20 free (§13.2) are by hand, and the first set of each says
  why, with See KWAZO Pro (`proOnly`); the camera wanted at such an exercise still counts the free ones after it. The plan is read as
  each exercise begins and never kept in the workout, so KWAZO Pro bought in the middle counts from the next one. Where a camera set
  begins and the phone has not allowed its camera, the workout asks again, and Start with camera asks the phone (`askAgain`); once the
  camera has counted in the set, the rest of it is by hand.
- **The steps** (`workoutRun.ts`, table-tested in `test/workoutCamera.test.ts`): chosen, each set is counted by the camera
  (`cam`: what the set took of the camera's count, none while paused, the person's own + and − beside it), and a hold is timed
  by the camera with no get-ready. At its target the screen ends the set with what the camera judged (`cameraDone`, the
  engine's summary in the save's shape, `cameraSummaryOf`): the set is saved `counted: "camera"` with its facts (64b-i), the
  only set that is. A judgement the save would refuse (more scores than reps, past 10,000 rep scores in a workout, a name
  outside the files' rules) is kept as none. Count this set myself and the camera stopping leave the camera for the rest of
  that set (`leave`), kept as the camera's set with what it had judged by then, a hold going on as the workout's timer from the
  time the camera saw it held; the next set is the camera's again. Follow along puts the camera off; the set is then the
  person's own count, or the timer's, never the camera's, and the exercise's next sets start in Follow along too, until
  "Camera off · Tap to turn on" (Kd's click-through: the camera came back on at the next set of a busy room). Its own Count this set myself is for that
  one set, on the workout's own screen; the next set is followed again (`own`). Start with camera on a set counted by hand keeps its reps and counts
  on from them.
- **The screens** (`screens/workout/WorkoutCamera.tsx`): the camera screen of 53a and its box, unchanged, inside the
  workout's own window; the rest after a camera set, read from 3 m: the countdown in big green digits, "Camera off", "Set 1
  complete", its reps and form score as lit numbers, Next up, "The camera starts again when the rest ends.", Skip rest, and a
  box with the rest's −15 and +15, the set just done put right, Pause, Sound and End. The camera's set and its engine are kept
  while the workout is put away (`createCameraKeep`); the camera is off while it is. A set counted by hand offers Start with
  camera between Reset set and Skip exercise; after the camera stopped it says "The camera stopped. Count this set yourself."
  The coach says "Set complete." as a camera set ends, "Workout complete." at the workout's last.
- **One answer on every page** (found on Kd's phone, 64b-ii's walk): an exercise's page and the Library's filter said "Manual
  tracking" for every exercise while the workout offered the camera. Both now read the same list (`countedBy` from
  `cameraFor`): "Auto rep count & form check" where the camera gives a form score (since 65i-a every exercise it counts in reps), Kd's words
  since 65f ("Live form check" and "Automatic rep counts" before), "Manual tracking" for the rest. The question's main button keeps its words on one line; on a small phone or at the largest text
  Count manually goes under it.
- **The worst thing first:** a form score kept for a set no camera watched, or the camera on while the screen says it is off.
  `test/workoutCamera.test.ts`'s first block (seven ways to do a set without the camera, the camera saying all along that it
  counted) and `test/screens/workoutCamera.test.tsx`'s first block (Count manually turns no camera on; a real set of squats
  saves its numbers and nothing of the body; no camera in the rest).
- **One privacy sentence** (Kd, 2026-11-28): that sentence is every camera screen's (`CAMERA_PRIVACY`, drawn by `CameraPrivacy` since 53l: a
  lock beside it, as bright as the words it stands with; never said aloud, Kd, 2026-12-17): the question, the
  camera's box and the first-time screen, in place of 53a's "The video stays on your phone. It is never saved or sent."
- **What the camera says is one set's alone:** each count, end and leaving carries the camera set it is of (`cameraSetOf`: the
  set's place among the workout's sets and when it began) and is taken by that set only, so nothing still on its way from the
  set before, or from before Reset set, becomes the next set's; the camera's screen is one set's and says its end once. A
  camera set or a followed set ended while paused leaves the workout paused. On a phone without the camera every exercise is
  counted by hand on its page and in the filter (`cameraHere`), as its workout is.
- **Not in 64b-ii:** the form score after the workout and in History (64b-ii-b); the coach's "Rest." and "Next exercise."
  lines, recorded for 64b and said since 53j (§12.6).

**As built in 63e (2026-11-29, Kd's drawing of that day; `rulings/2026-11-29-63e.md`).** One exercise, from the Library itself:
- **The plus** on every exercise's card in the Library, in its picture's top corner (the corner the muscle box and the kind leave
  free): one press adds it to My Workout on its starting numbers, the plus then a tick and My Workout's count one more; a press on
  the tick takes it out. The card and its page read the same list, so the tick and "Added to workout" always agree. The card and
  its plus are two buttons side by side, so a screen reader reaches both.
- **Start** beside Add to workout on an exercise's page (`oneExercise`): that exercise alone, at once, on the Library's starting
  numbers (the page's "3×12"), on the workout's own screen, the workout named after the exercise, and saved as any workout.
  Where the camera counts it, the workout asks first, as one started from My Workout does, in the same words (Kd: *"do not give
  any option like it is done in my workout ?"*, answered: the same question, nothing picked for the person). My Workout is never
  read or changed. While a workout goes on, Start reads Open workout and opens that one: a second never starts over it. Its Done
  comes back to the page it was started from.
- **Back from the first question** (Kd's click-through: he went back without picking and found a workout in progress): leaving
  the workout's first question before anything was done undoes the start (`notBegun`), from an exercise's Start and from My
  Workout's Start workout alike; a later question, a set already done, is put away as before.
- **My Workout full** (50, as a saved workout holds): the plus and Add to workout open "My Workout is full" · "It holds 50
  exercises. Remove one to add another." · Open My Workout, where before the press did nothing (`addPress`).
- **The worst thing first:** Start throwing away a workout in progress or changing My Workout. `test/startOne.test.ts` (every
  exercise of the Library starts alone on its page's numbers; the plus never past a full My Workout) and
  `test/screens/library.test.tsx`'s 63e block (My Workout's file the same byte for byte after Start; put away, every page offers
  Open workout, which opens the same workout).

**As built in 64b-ii-b (2026-11-29, Kd's drawing of that day; `rulings/2026-11-29-64b-ii-b.md`).** The form score after the
workout and in History:
- **After the workout,** Results opens with a box (`FormBox`, `screens/workout/WorkoutParts.tsx`; words `formWords.ts`): "Form
  score", the workout's score in lit digits, "Grade A · Great", "Squat · 3 sets with the camera", and under "Feedback" each mistake
  the camera saw, its camera file's name, what to do (the coach's words, or the words a rep it refused was told) and "5 reps", the
  most reps first; with none seen, since 65i-a, "Your reps matched your best ones." at 100 (no line for a single rep) and "Some reps did not match your best ones." under it. The phone works it out from what it holds by the server's
  own rule (`setFormScore`, `workoutFormScore`), so it shows with no internet and History gives the same number. **Sets** shows each
  judged set's "Form 91" and the exercise's "3 sets · Form score 88".
- **The grade** is the old web's ladder (`formGrade` in `packages/shared`): 90 A+ Excellent, 80 A Great, 70 B Good, 60 C Needs
  work, under 60 D Keep practicing; none for no score or anything outside 0 to 100.
- **A mistake's reps** are said alone ("5 reps"), never "of 36": the engine counts a mistake in a rep it refused too
  (`faultCounts`), so no true "of" exists. For the same reason (round one, H1) the mistakes are read from every set the
  camera judged, scored or not: a set whose every rep was refused has mistakes and no score, and "N sets with the camera"
  counts it. The score is lit by its grade (`gradeLight`): green for A+ and A, amber for B and C, red for D, on the box, each
  set and the rest after a camera set.
- **History** (`GET /v1/training/workouts/:id`) sends each set's `formCheck`: the reps the camera scored and its mistakes by the
  camera files' id words, only for a set the phone's camera counted and judged (`counted` 'camera' written by the save); none for
  the old web's camera sets, whose engine named its own (knee_valgus, trunk_lean), and none for anything the columns hold that the
  reply's shape refuses. The workout's page shows the same box from the workout's kept score; where any scored set has no
  `formCheck`, nothing is said of mistakes, never that there were none.
- **XP:** the after-workout reply names the form bonus apart (`forForm`, `formBonusXp`: 20 from 80, 50 at 100); `forWorkout` is
  the workout's 50 alone; the total is unchanged. The XP line reads "50 for the workout · 20 for form · 30 for the week" (45a).
- **End in sight** (Kd's click-through: would a person know End is inside "Rest, reps, pause"?): on a workout's three camera
  screens (a set the camera counts, Follow along, the rest after a camera set) End sits beside the box's button (`BoxFoot`), as
  the workout's own screen always shows it, and opens the same "End workout?"; it stays in the box too. Try the camera is
  unchanged.
- **The worst thing first:** no box, score or grade for a workout the camera did not judge (by hand, by timer, Follow along, the
  goblet squat it counts with no form rules, a hold, a set with no rep scored). `apps/mobile/test/formWords.test.ts`'s first block
  and the 64b-ii-b blocks of `test/screens/workoutCamera.test.tsx` (the real squat video) and `progress.test.tsx`.

### 13.7 The jobs (ROADMAP Stage 5, exercise folder 2; ROADMAP wins where they differ)

| Job | What it builds | Waits for |
|---|---|---|
| 60a | One file for each exercise, the word lists, the check that refuses a faulty file, the lint rule | nothing |
| 60b | The list on the server: publishing, its rows, one download for the phone | 60a |
| 61 | What a workout keeps: the save, saved workouts, records, history | 60 |
| 63 | The Exercise Library on the phone | 60 |
| 64a | Build a workout, do it by hand or by timer, the summary, history | 61, 63 |
| 62 | The clip line, and where clips are kept | 60; its check of a clip against its exercise's rules waits for folder 1's 52a and 52b |
| 64b | The camera in the workout | 64a and folder 1's 53 |
| 65 | Each exercise's Library page, towards about 200 | 60; alongside the rest |

The numbers stay because other lists point at them (items 36, 38 and 39, Stage 2's 24b).
All camera rules are folder 1's job 54; this folder writes none. Which exercises the
Library holds is Kd's list: job 65 brings him names to cross out or add.

### 13.8 Nothing a member can do today is lost

Read in the member web on 2026-11-16. Each line is ticked by the job named.

| What a member does today | Job |
|---|---|
| Search exercises; filter by category and difficulty; A to Z (the most common first since 63h); 20 at a time with Load more; "none found" with Clear filters; "could not load" with Try again | 63 |
| An exercise's card and page: picture, clips, difficulty, equipment, calories a minute, reps or time, sets, about, how to do it, common mistakes, main and other muscles; a link that opens one exercise | 63 (clips: 62b) |
| What the camera can do for it, said on the card (was "AI Supported") | 63, from folder 1's data |
| Add to workout, no repeats; My Workout with its count | 63, 64a |
| Name a workout; its exercises, estimated time and calories; move up and down, remove; sets, reps or time, rest; Clear; Add more | 64a |
| Save a workout, list saved ones, load, delete with a question first | 61, 64a |
| Start; camera or count myself | 64a, 64b |
| The timer, "Exercise 2 of 5", the exercise's clip beside it, target and done, +1, change the target, reset the set, Complete set, Skip exercise, Pause and Resume, stop with a question first, Next up, the screen kept awake | 64a |
| The rest ring, 15 seconds more or less, Skip rest, Coming up next, the next set starting by itself; the sounds at a rep, a set's end and the last 3 seconds | 64a |
| Setting up the camera; the camera's count, skeleton, one correction, the form score, Count this set myself, the voice and its switch | folder 1's 53, opened by 64b |
| After it: the confetti, time, calories as an estimate, exercises, form, grade, XP and level, streak, personal records, effort stars, meal ideas with the allergy caution, stretches, the water reminder, New workout | 64a |
| The share card | feature folder 2's item 39 |
| History: the calendar's days and a day's workouts; recent workouts | 61, 64a |

Better than today, said to Kd on 2026-11-16: weight for each set; a timer for a timed
exercise where it was "12 reps"; the name and the stars saved; records for each exercise;
a workout that survives a dead phone; a summary set by set.

### 13.9 Not measured yet

The download's size and the publish time at 200 exercises (measured in 60b, §13.4) · many saves arriving at
once (measured in 61a, §13.5) · history and records for five years (measured in 61b, §13.5) · what keeping clips costs each month
(Stage 4 item 4: about 52 MB for 200 exercises, measured in 62a's plan; R2's free allowance not yet read). Where they are
kept is the server's own disk (62a). Kd's hand time: about 30 minutes between his finished clips while he works (the middle of
the gaps under 90 minutes between the saved times of his 45 `final` clips, 62a), so about 75 hours for the 150 still to make.

### 13.10 The form score for every camera exercise, and the form report (planned 2026-12-25; ROADMAP 65i-a, 65i-b, 65i-c, 65j)

Written by a planning terminal in exercise folder 2 (Fable 5.2, xhigh) at Kd's ask, for building terminals on Opus 5.6
xhigh; no code. Kd, 2026-12-25: *"a form score for evry exercises that works with camera , and after a exercises or workout
is complete it needs to give soem analysis (just like a docotor analses report ans tells patient ...) so that user can
improve and see progress ... these analysis needs to be acurate and shold be helpful to the users also needs to be visually
impressive"*. His decisions: `rulings/2026-12-25-65i-plan.md`. **Where 13.3, 13.5 or 13.6 say an exercise with no checked
mistake has no form score, this section wins once 65i-a is built.** The scripts that measured 13.10.1 and their saved
numbers are in exercise folder 2, outside git: `reviews/65i-plan/` (`measure.ts`, `reps.json`, `reps-replays.json`,
`look1.mjs` to `look3.mjs`, `score2.mjs`, `census.mjs`, `angles.mjs`), with the drawing's own page (`drawing/index.html`).

#### 13.10.1 What was measured before designing (all by commands run on 2026-12-25)

| Question | Answer |
|---|---|
| How many camera exercises, and how many give a score today | 77 exercise files on 25 rep movements; 23 have a mistake the camera checks and so a score; 54 have none (`census.mjs`) |
| What a counted rep already carries | every rule's reading (`RepResult.readings`), its standing, its start and end; every movement has a count rule named "depth" (the drive's own range) |
| The proof videos | 276 kept files play under their own movement, 550 counted reps; 239 proper videos count at least one rep (212 people). A video holds 0 to 5 counted reps: 59 hold one, 88 two, 73 three, 19 four, 4 five. There is no long set |
| Reps that tried and fell short ("short") in all of them | 1 |
| How far proper reps go past the line where a rep counts | the middle rep goes 1.5 to 5 times the line's distance from standing (squat depth: 3.4 times; the shallowest proper squat 1.4 times) |
| **Is range the same from every phone place?** | **No.** One decline bench press filmed from two places at once reads 48 to 50 degrees from the head end and 92 to 97 from the side (`bench_decline_barbell_3_head`, `_3_side`). The same man's squats read 0.46 to 0.66 of a leg from five places |
| The same rep under the nine camera replays (nearer, farther, tilted both ways, 15 and 8 a second, uneven, shaky, the chip's gap) | its depth changes by under 1 in 100 for nearer, farther and tilted; at 8 a second by up to 17 in 100 (95 of 100 reps) |
| The same rep's depth **as a share of the deepest rep of its own set**, under those replays | 95 of 100 change by 0.01 to 0.15, by movement (squat 0.06, deadlift 0.04, curl 0.04, bench press 0.03, lunge 0.15, step-up 0.15, squat jack 0.15) |
| The same rep's time under those replays | 95 of 100 within 67 to 200 ms; the step-up 700, the clean 733, the push press 367 |
| A "stays still" rule's reading (trunk still, upper arm stays, feet stay in place ...) under those replays | 95 of 100 within 0.01 to 0.20 of the rule's own line (one, the high pull's "shoulders rise", 1.35: not used) |
| Proper people's rep time | a squat 0.73 to 3.67 s, a curl 1.0 to 3.1 s, a bench press 0.57 to 2.9 s: no line parts "too fast" from proper |
| Kd's wrong-form videos | six files. The camera counts four of them as proper reps, as their own jobs wrote (54m-i-b: "proper curls move the upper arm as far as Kd's wrong-form curls"); one is another movement (no count); one, the hip extension, fires its checked mistake |
| The score of 13.10.3, tried on every proper video (`score2.mjs`) | 239 videos: 195 score 100, 216 score 95 or more, 229 score 90 or more, 9 score 80 to 89, 1 scores 47 (a kettlebell lunge whose three reps read 0.32, 0.40, 0.69) |
| That score for the same video under the nine replays | 2,064 runs: 1,838 unchanged, 1,951 within 2 points, 1,999 within 5; 95 of 100 within 3; the most 50 (a rep misread at 8 a second) |
| That score on the wrong-form videos, with no mistake checked | 100, 100, 100 and 94: they are not told apart |

#### 13.10.2 What follows from the numbers (the design's reasons)

1. **A score cannot grade range against one fixed "full range" mark.** The reading doubles with the phone's place. So the
   score compares each rep with **the person's own best reps of the same set**: the phone, the body and the model's own
   habits are the same for every rep of a set, and the measured error of that comparison is small (2 to 15 in 100).
2. **A score cannot grade speed against one fixed pace.** Proper people span a fivefold range. So pace is compared with
   the set's own pace, and shown as a number, never judged against a stranger's.
3. **A counted rep has already passed the exercise's rules.** The line where a rep counts is the form standard's own
   (the squat: knees to 115 degrees or deeper, from a published source), and a rep counts only inside every "match" rule
   (chest up, feet in place, trunk still). The score is about what lies inside those lines: did every rep hold the form
   of the person's best reps.
4. **Kd's wrong-form videos cannot be the test** (ROADMAP's line of 2026-12-25 said "his wrong-form ones lower"): there
   are six over 77 exercises and the camera reads four as proper. This is said to Kd once, with the test that replaces
   it (13.10.7). Where the camera checks a mistake (23 exercises) the score falls as it does today.
5. **What the camera does not check is not listed in the report** (Kd, 2026-12-25, of the first drawing: *"Not checked by
   the camera not needed i think we do not need to over expose our weaknesses"*). It is not hidden either: the
   exercise's own Library page already marks every mistake "Checked by the camera" or "Not checked by the camera"
   (`MISTAKE_MARKS`), and the report's "How to do it" opens that page.

#### 13.10.3 The score

**As built, 13.10.12 wins where it differs** (the set's best, the rooms, what is not compared).

One score for each counted rep, 0 to 100; a set's score is the mean of its reps' (the server's `setFormScore`, unchanged);
a workout's the mean of its sets' (`workoutFormScore`, unchanged). So History, XP, the badges, the gym's numbers and the
rest screen keep working with no change of rule. What changes is how a rep's score is made.

**A rep is scored on four parts, and its score is its lowest part** (a rep is as good as its weakest point):

| Part | What it asks | How it is read | When it is 100 | How it falls |
|---|---|---|---|---|
| **Range** | Did this rep go as far as the person's best reps of this set? | the rep's "depth" reading as a share of the set's own best (the deepest for a set of 3 or fewer; the reading 80 in 100 of its reps lie under, for more; for a movement counted one side at a time, each side against its own side's best) | the share is within the movement's `room` of 1 | in a straight line to 0 at half the best depth |
| **Tempo** | Was this rep rushed against the set's own pace? | the rep's time as a share of the set's middle rep time | 0.6 of the pace or slower | in a straight line to 0 at 0.2 of the pace. A slow rep never loses points |
| **Stability** | Did what stays still stay as still as in the first reps? | for each of the movement's "stays still" rules named in its file, the rep's reading less the middle of the set's first three reps', as a share of the rule's line; the largest of them | within `room` (reps 1 to 3 are always 100) | in a straight line to 0 at the rule's own line |
| **Technique** | Did the rep make a mistake the camera checks? | today's rule, unchanged: of the exercise's checked mistakes seen in the rep, the share that were fine | none made | as today. Not there at all for an exercise with no checked mistake, or a rep in which none was seen |

- Every counted rep now has a score (Range and Tempo are always read). A rep not counted has none, as today, and never
  lowers the score: *a properly done rep the counter refuses is the counter's fault*.
- A set of one rep scores 100 unless a checked mistake was made: there is nothing to compare it with. Said in the spec.
- Every number (`room` for each part, which rules are "stays still") lives in the movement's file with where it came
  from, set by a tool from the kept videos, as every other number is (13.10.5). The numbers used in 13.10.1's trial: Range's room
  twice the measured 95-in-100 change and never under 0.10; Tempo 0.6 and 0.2; Stability 0.30.
- **Not built, and why:** grading depth against a published mark (phone place, 13.10.2, point 1); left against right (side on, the
  near and far leg read differently); pace against a standard (13.10.2, point 2); comparing a set with the set before (a person
  moves the phone between sets); a hold (no reps; its own job). Each can be added as a part later without changing the
  rule "the lowest part".

#### 13.10.4 The report (what a member sees)

**After each camera set** (the rest screen that exists): its reps and score in lit digits, as today. The only change:
every camera exercise shows one. Nothing new is said aloud.

**After the workout, Results** (and the same on the workout's page in History): the Form box becomes the way in.
The workout's score in lit digits with its grade (the ladder of `formGrade`, unchanged), then one row for each exercise
the camera scored: its picture, name, "3 sets · 36 reps", its score. Pressing a row opens that exercise's report.

**An exercise's report** (a page of its own; Kd's drawing `docs/design/phone/pages/form-report.webp`, its three pictures):
1. **The picture with the camera's lines**: the exercise's own tracked picture (the one the camera's question uses,
   `tracked` in its Library file) with the body's lines and three small tags where the camera looked (Range at the part that moves, Stability at the part that stays
   still, the checked mistake's own part), each with a green or amber dot; under it the exercise's name, the score in lit
   digits, the grade, and "5 more than last time" where there is a last time.
2. **Your reps**: one trace for each set, like a heart monitor's strip. Each rep is a wave: as tall as it went against
   the person's best (a dashed line), as wide as it took. A wave is green, amber or red by its score (`gradeLight`'s
   bands). It is drawn from four numbers a rep (13.10.6), nothing invented.
3. **How your 34 reps held**: four counts in the wall timer's own lit digits, as Results shows Time, Kcal and Sets:
   RANGE, TEMPO, STABILITY, TECHNIQUE, each the reps that held that part, "of 34" under it, green when every rep did
   and amber when not. Three counts, no Technique, for an exercise with no mistake the camera checks.
4. **What stood out**: at most three rows, never sentences: a few words and where, the worst first (13.10.6's rules). A
   checked mistake ("Knees came in" · "5 reps"); reps short of the person's best ("19% less deep" · "Set 2, reps 8 to
   12"); rushed reps ("Rushed" · "Set 3, rep 4"); what began to move, in the stability rule's own two words ("Feet
   shifted" · "Set 3, from rep 8"). Only where fewer than three stood out, and never lowering anything: a slower finish
   ("Slower finish" · "2.9 s, from 2.2 s") and reps that did not count ("Not counted" · "2 reps"). With nothing to say,
   one row: "Every rep matched your best one."
5. **Next time**: one line. The checked mistake's own coaching words where one was made; else the weakest part's line
   ("Take every rep as deep as your first ones." · "Keep the same pace on every rep." · the stability rule's own words
   from the movement's file).
6. **Your last workouts**: this exercise's score in the person's last workouts that scored it (up to 8), as one line.
7. At the foot: "How to do it" (the exercise's own Library page) beside Done.

Kd passed pictures 1 and 2 of the drawing as drawn (*"pic 1 , pic 2 perfect"*) and asked for picture 3 with fewer words
(*"curentlooking like to be too much text"*); it was drawn again as above the same day.

Words are the terminal's own judgement against CLAUDE.md §4's screen rules; every sentence is built from a pure function
with a table test, and none is written by an AI model at run time.

#### 13.10.5 The engine (job 65i-a) — `packages/movement`, `packages/shared`

- `RepResult` gains `bottom`: the time of the rep's deepest frame (the matcher already holds the rep's frames with how
  far down each was). Counting is untouched: the proof table's counts must come out the same, shown by running it.
- New pure file `src/movement/quality.ts`: `qualityOf(reps, movement, exercise)` gives, for each counted rep, its four
  parts and its score, and the set's facts (13.10.6). `SetRecord.summary()` uses it; `repScore` goes. Engine version 2.2.0.
- A movement's file gains `quality` (schema in `packages/shared/src/movementDefinition.ts`, strict; it comes in by
  `@app/shared/movement`): Range's room; Tempo's two shares; and each "stays still" rule used, with its room and its words
  (what stood out, and next time), each number with its `from`. Where a tag stands on the picture is never written in
  a file: one table in the engine says which part of the body each of the 38 measures is about (`hips`, `knees`,
  `trunk`, `elbows`, `shoulders`, `feet`, `hands`), and the drive's, the rule's or the mistake's own measures give it. A rule is used for Stability only when it is read over
  the whole rep, has an "at most" line, and its measured change under the replays is under its room (13.10.1).
- New tool `quality-check` (beside `form-check`): measures each room from every proper video as filmed against each
  replay that changes only how the camera reads a body, with each person left out in turn where a number is set from
  people; writes the numbers with `--write`; prints the proof rows.
- **The proof** (a part of the proof run, and its table in the spec):
  1. every proper video's set score as filmed is 90 or more, each lower one named in plain sight with what its pictures
     show (the 10 of 13.10.1 are looked at by eye first: a first rep read shallow from an unsettled standing is the engine's
     fault and is mended there, not hidden);
  2. under every replay that must hold, a video's score stays within 5 points in at least 95 of 100, the number shown;
  3. changes drawn on real proper videos lower the right part and no other: a rep made shallower (its bottom frames
     cut), a rep made faster (its own frames' times squeezed), a lean growing rep by rep (`mistakes.ts` `leanForward`
     with `perRep`);
  4. a long set made by playing a video's own reps four times over scores as the video does;
  5. the six wrong-form videos' scores are printed as they are; the hip extension's is lowered by its checked mistake;
  6. on the phone's own pictures of the kept videos (`phone-counts`), the score is within the same 5 points.
- The 23 exercises that score today: a rep scored before can only stay or fall (more is looked at); one whose mistakes the camera could not see had
  no score and now has one, which may lift its set. On the kept videos, of 443 sets scored before, 438 are the same and 5 lower.
- The label: every exercise the camera counts in reps now gives a score, so each says "Auto rep count & form check"
  (Kd, 2026-12-25: "once an exercise gives a score its label is the long one"); `coaches()` reads "gives a score".
- Tests that pin "no score for an exercise with no form rules" change to "a score, and no Technique part".
- **Worst thing:** a member told that good reps were poor. First test: every proper video, as filmed and under each
  replay, never under 80.

#### 13.10.6 What is kept, and the rules that read it (jobs 65i-b and 65i-c)

**As built in 65i-b, 13.10.13 wins where it differs.**

**A camera set's summary gains `quality`** (optional and strict in `cameraSummarySchema`; an older phone sends none):
for each counted rep, in order, as plain arrays of whole numbers of one length (the reps scored): `range`, `tempo`,
`stability` (0 to 100), `technique` (0 to 100, or none), `depth` (its share of the set's best, 0 to 100), `at` (ms from
the set's first picture), `outMs` and `backMs` (to the bottom, and back); and for the set: `steadyRule` (the "stays
still" rule that moved most, by its file's name, or none) and `short` (reps that tried and fell short, by rule name).
Numbers and the files' own names only: never a body point.

- **Server (65i-b):** one new column on `workout_sets` (`quality jsonb`, null on every other set, a CHECK that only a
  camera set carries it); the save keeps it as checked; History's set gains it (anything outside its shape is sent as
  none); one new route, `GET /v1/training/exercises/:exercise/form`: the signed-in person's last 8 workouts that scored
  this exercise (date, score), owner in the WHERE, the stranger's test, the read limit. The privacy download and the
  delete carry the column; `legal.ts` names "each rep's range and time". Cost measured with
  `tools/measure-workout-save.ts` at the biggest save the schema takes (today 1.19 MB under a 1.5 MB limit: eight
  arrays a set add to it, so the limits are measured again and the arrays capped if they must be).
- **The report's rules (65i-c), pure, in `packages/shared/src/library/formReport.ts`:** `formReport(sets, files)` gives
  the parts' counts, what stood out (codes with their numbers, in the order of 13.10.4, point 4, at most three) and next time. One
  function for the workout just done and for History, so both say the same. A table test over every class of case
  before review: no quality kept (an old workout: today's box, unchanged), one rep, every rep perfect, a fade, uneven
  reps, rushed reps, a slow finish, each stability rule, a mistake with and without words, reps not counted, several
  sets, several exercises.
- **Phone (65i-c):** the Form box and the exercise's report (13.10.4), built from the drawing Kd passes; the trace and the
  capsules drawn with the look's own pieces; motion by `look/Motion.tsx` (the score counts up, the trace draws once),
  off under Reduce motion; four shapes; a walk on Kd's phone with a recorded person in the camera's place; the iPhone
  walk's list. A workout saved before 65i shows today's box.

#### 13.10.7 What "accurate" means here, in one place

- The score is the camera's own readings, compared inside one set. Its error is measured: the same video scores within
  3 points in 95 of 100 camera changes (13.10.1), and that number is printed in the spec's table and kept true by the proof.
- It is proven on 239 proper videos of 212 people (high), on drawn changes (the right part falls), and on a long set
  made from real reps. It is **not** proven on a real person tiring through a long set: Kd's videos hold 1 to 5 reps.
  After launch the kept numbers of real sets (no pictures) show how real sets score, and the rooms are set again.
- It does not judge what the camera does not check. The exercise's own Library page marks those things; the report
  does not list them (Kd, 13.10.2, point 5).

#### 13.10.8 The jobs

| Job | What a member sees after it | Size, model |
|---|---|---|
| **65i-a** The score for every camera exercise | every camera set ends with a form score, on the rest screen, after the workout and in History, in today's screens; all 77 say "Auto rep count & form check" | Ordinary (a rule that thresholds: its table and the proof before review) · Opus 5.6 xhigh |
| **65i-b** The server keeps each rep's numbers | nothing new on a screen; a workout's saved numbers and an exercise's past scores are there for the report | Ordinary, with a migration and a new route (the stranger's test) · Opus 5.6 xhigh |
| **65k** How far each rep comes back (as built: 13.10.14) | a rep that never comes all the way back, and a set that tires, no longer score 100 | Ordinary · before the form report (Kd, 2026-12-26: *"put 65k before the form report"*) |
| **65i-c** The form report | the Form box, each exercise's report, and it in History | a screen with the person's own numbers: one review · Opus 5.6 xhigh · built from the drawing Kd passed, every difference told to him before his click-through |
| **65j** More mistakes checked from the angles (13.10.9) | on more exercises a mistake lowers the score and is named in the report | one job a family, each its own plan; after 65i-c, its place Kd's to say |

65i-b's column and route may be built in the same terminal as 65i-c only if both stay small; the plan of 65i-b says.
65g (the fast lifts' Library pages) went first (Kd, 2026-12-25, `rulings/2026-12-25-65g.md`).

#### 13.10.9 Judging form from the angles themselves (Kd's question, 2026-12-25)

Kd: *"each exercises does some movement and those movment creates angels etc we already have them is it possiblwe to
judge form form those measurement are we doing that here or should we even do it ?"* Measured that day (`angles.mjs`):

- **The angles already judge form in three places.** A rep counts only inside every rule of its movement, 3 to 10 of
  them, 6.4 in the middle (depth, knees bent, chest up, elbows, feet ...). 35 named mistakes are checked by their own
  angle on 23 exercises, and 40 more are enforced by the count itself. The new score compares the same angles rep
  against rep.
- **What is not done: marking an angle against one ideal number.** The same man's squats, filmed from five places,
  bend his knees to 49 to 68 degrees; the same bench press reads 49 and 95 degrees of range from two places; the
  squat's chest lean reads 35 degrees side on and 11 from the front. A line with room each side survives that (a rep
  counts or not); a mark out of 100 for the angle would not.
- **Where more is possible: more checked mistakes.** The 77 files name 750 mistakes: 35 checked, 40 enforced by the
  count, 349 "not checked", 326 "cannot see". Of the 349, 121 say no video shows the mistake and 116 say proper reps
  read the same as the mistake. The first kind can be opened the way the squat's two were: a published number, the
  mistake drawn onto proper videos, proper videos never marked. Each one added lowers the score through Technique by
  itself, with no change to the report.
- **Job 65j** (Kd's go, 2026-12-25): after 65i-c, one job for each family that goes back over its "not checked"
  mistakes that have a published number, and proves or refuses each on the kept videos. Not part of 65i.

#### 13.10.10 Kd's decisions (2026-12-25; `rulings/2026-12-25-65i-plan.md`)

1. The score is made of Range, Tempo, Stability and, where the camera checks one, Technique; his wrong-form videos are
   not its test (13.10.2, point 4).
2. With every camera workout scored, every camera workout can earn the form XP (20 from a score of 80, 50 at 100) and
   count for the Form Master medal; before, only 23 exercises could. The XP rule stays as it is.
3. The drawing: pictures 1 and 2 as first drawn, picture 3 as drawn again with fewer words; no list of what the camera
   does not check.
4. Three jobs, in the order of 13.10.8, each on Opus 5.6 xhigh; then 65j, a job a family.

#### 13.10.11 Not measured yet

A real person tiring through a set of ten reps or more (Kd's videos hold 0 to 5) · the score on the phone's own pictures
against the laptop's (measured since: 13.10.12) · the save's size and time with each rep's numbers in it (measured since: 13.10.13) · the
report on an iPhone (the walk's list, 65i-c) · whether a first rep read shallow is the person or an unsettled standing
(the ten proper videos under 90, looked at by eye in 65i-a: 13.10.12).

#### 13.10.12 As built in 65i-a (2026-12-25)

`packages/movement/src/movement/quality.ts` (`qualityOf`), each movement file's `quality`, engine 2.2.0; every camera file's version
up by one. Counting is untouched: all 276 videos give the same counts and the same readings as before (648 reps compared).

**What the plan's rule got wrong, found on the videos.** Six of the ten low scores were a first rep begun part way that got as far as the
others; one was a rep the camera misread as too deep, taken as the best; the rest were a pace read from two reps, a video that jumps, and
one man who really raised unevenly. Then, on sets made longer from the same reps, a set whose every third or fourth rep reads deeper
scored 52 and 80; with the elbows drawn swinging in the second half of a set of curls, the strict first reps scored 34 to 45; and with the
later reps held 2 or 3 s, the first ones read as rushed, sets down to 63 (round one). So no rep is held to more than the first three did.

| | As built |
|---|---|
| **Range** | the kinder of two readings: how far the rep went from where it started, and how far it got to, measured from the tallest start |
| **The set's best** | what four in ten of the reps do or pass, never the deepest alone, and never more than the first three reps did; of two reps, the middle |
| **Tempo** | from three whole reps on: 0.6 of the set's middle time, or of its first three reps' where that is shorter, loses nothing, 0.2 everything; one pair for every movement (995 in 1000 proper reps take 0.62 or longer). Not timed, and no mark for the others: a rep still out as the set ended (`cameBack`), or whose furthest the camera did not see |
| **Stability** | the rooms are what proper people's own reps differ by, 0.45 to 0.55 of each rule's line, not the trial's 0.30; none at all (null) for a movement with no such rule (the lunge, the deadlift, the step-up, the push press, the cleans, the high pull, the squat jack, the kettlebell snatch, the Sots press) |
| **Technique** | as before |
| **Never compared for Range and Stability, so nothing lost** | reps of another arm or leg; reps after the phone was moved or the person turned (`RepDrive.place`); a rep whose furthest the camera did not see, somebody walking past at its bottom (`furthestSeen`) |

**What it cannot tell:** in a set of three with two shallow reps, which were the good ones, so nothing is lost; a set shallow from its first
rep to its last, if every rep counts, scores 100. **How far a rep comes back** (read since 65k: 13.10.14): arms not straightened between curls, a press
not locked out, a squat not stood up. Reps drawn stopping 15 to 25 in 100 short of the top, from the fourth on, score 100 on all 12 videos tried (round one): held there
for two seconds the drive's reading says so and "how far it got to" hides it, passed in a third of a second no reading does. A reading of its
own is job 65k.

**The numbers** are set by `quality-check` (`corepack pnpm --filter @app/movement quality-check [movement ...] [--write] [--held]`, about 8
minutes for all): Range's room is the shortfall 95 in 100 proper reps stay within, between 0.10 and 0.19 (0.15 for the lunge, 0.14 the swing,
0.12 the front raise, 0.10 the rest). **A movement added later:** give its file `quality` with each "stays still" rule's two words, run the tool
with `--write`, and add it to one of the three `quality*Proof.test.ts` files (a test is red until it is).

**The proof** (its own part on GitHub, `quality`):

| Step | Result |
|---|---|
| 222 proper sets of 25 movements, as filmed | 217 score 100, 221 score 90 or more, the least 85 (a front raise whose video jumps) |
| the same under the 14 held replays, 3,010 runs | 2,951 the same score, 3,000 within 5 points; 2 under 80, one kettlebell lunge whose video begins in the middle of a step |
| each person left out of the numbers | the same lines hold |
| the last rep of six or more drawn three tenths less deep | its Range falls in 54 of 59 sets |
| drawn two and a half times as fast | its Tempo falls in 71 of 82, and in 73 of 85 since the machine fly and press (54n-iii). The fly's does not: his own reps take 1.2 to 1.6 s, and the fast one is read as 0.63 of his pace, which a proper rep may take |
| every rep from the fourth on held 2 s at its furthest (the bar rested on the floor, a squat paused) | the first three lose nothing, no set under 90 |
| the elbows drawn swinging in a set's second half | the strict reps lose nothing; Stability falls where the swing goes far enough |
| 161 proper sets done four times over | 95 or more in over 98 of 100; under 90 only the video that jumps |
| the phone's own pictures | 98 in 100 within 5 points; under 80 only that lunge |
| Kd's wrong-form videos | three score 100, two count no rep; the hip extension's falls by its checked mistake |

The known cases are listed with their reasons in `test/helpers/qualityProofs.ts`. A real set of ten squats by one man, turning between
pairs, scores 98 or more (`qualityReps.test.ts`).

**On the phone:** no new screen. Where no mistake was seen the form box says "Your reps matched your best ones." at 100 (nothing for a
single rep, and never "every rep": one lower rep of a long set is lost in the rounding) and "Some reps did not match your best ones." under it, else the mistakes as before. It never says the form was great: 100 is reps
alike, and three of Kd's wrong-form videos score it. The coach says "Great form." at a set's end only where its score is 80 or more. `coaches()`
now means "gives a form score".

**For 65i-b:** a rep's `bottom`, `start` and `end` give `at`, `outMs` and `backMs`; `RepQuality.depth` its share of the best; `SetQuality.moved`
is `steadyRule`. `stability` may be null, as `technique` may. The table of body parts for the picture's tags (13.10.5) is left to 65i-c, which
draws them.

#### 13.10.13 As built in 65i-b (2026-12-26)

No screen changed. The engine works the numbers out (`numbersOf` in `quality.ts`, `SetRecord.quality()`), the phone sends them with the set
(`cameraSummaryOf`), the server keeps them, History sends them back.

- **The shape** (`setQualitySchema` in `packages/shared/src/library/workoutSave.ts`): `range`, `tempo`, `stability`, `technique`, `depth`, `at`,
  `outMs`, `backMs`, `steadyRule` and `short`, as 13.10.6 says. `stability` is null for the whole set where the movement has nothing that stays still;
  `technique` is null for the whole set where no rep had a mistake checked, and null at a rep where the camera saw none it could check.
  **What the camera did not measure is null, never a number** (round one): at a rep whose furthest point it did not see (`RepDrive.furthestSeen`), `depth`,
  `outMs` and `backMs`; at one that never came back (`cameBack`), `backMs`. Such a rep loses nothing in the score, so `range` or `tempo` is 100 there all the
  same: the report draws no height or time for it and leaves it out of what stood out. Of the kept videos' 550 counted reps, 17.
  Every list holds the same reps, and as many as `repScores`; else the save is refused (400).
- **A workout is never lost for its numbers:** the phone checks them by the save's own schema first and leaves out any the server would refuse; the
  set keeps its score. The biggest save grew from 1.13 MB to 1.78 MB, so the route takes 2 MB (1.5 before), 18,000 keys (15,000) and
  nine list items a scored rep (one). A test builds that save and sends it.
- **`at`, `outMs` and `backMs` are the camera's own clock**, which runs on through a pause, so they are never held against how long the set lasted.
- **Kept** (migration 0298): `workout_sets.quality`, `json` rather than the plan's `jsonb`: it is only read whole, and 10 real squat reps take 459 bytes
  as json, 1,176 as jsonb. The database refuses it on any set the camera did not count and score. It joins the privacy download and delete with its
  set, and the policy's 3.6 (`legal.unit.test.ts` holds each number to its words).
- **History's set** gains `quality`, null for a set kept without it or holding anything outside its shape. A phone older than a number the server
  learns later reads the ones it knows; one that cannot read them at all reads none, and the workout still opens.
- **`GET /v1/training/exercises/:exercise/form`:** the person's latest 8 workouts that scored the exercise, the earliest first: id, start, day (as
  History tells a day) and score, the mean of its camera sets of that exercise. Within a free plan's days, as the records are, and says so
  (`limitedToDays`). Only workouts whose reps' numbers were kept: an earlier score is another rule's, and a line through both would show a
  change that never was. An exercise the server never had is 404; the reads' own limit, 120 a minute for the person.
- **Every kept video** (one run on the laptop): 259 sets, 550 counted reps, none refused by the schema.
- **Measured** (on the charger, local database): a usual save (20 sets, 7 by the camera, 57 KB) holds the server 9.0 to 10.1 ms, against 4.6 to 9.2 without
  the numbers; the biggest the schema takes, 76 to 83 ms to check (53 to 59), answering nobody for at most 107 ms (89); 199 people saving at once, at most
  15.8 ms. Broken bodies within the limits are refused in at most 18 ms. For a person of 1,561 workouts and 47,000 sets the form scores took 10 ms on
  a free plan and 22 ms over five years, answering nobody for at most 16.1 ms; an exercise never scored, 17 ms; the other reads as before.

#### 13.10.14 As built in 65k (2026-12-26): how far each rep comes back, and a set that tires

No screen changed; counting is untouched (all 276 videos, 648 reps judged, and the proper sets under every held replay, 8,327 reps: every one as before).
Engine 2.3.0; every camera file's version up by one. **Where 13.10.3, 13.10.6, 13.10.12 or 13.10.13 differ, this wins.**

- **What was wrong.** A rep that stopped short on its way back (arms not straightened, a squat not stood up) scored 100. So did nearly every rep of
  a set that tired: it was held to what four in ten of ALL its reps did, which were its own tired ones. Drawn three tenths less deep from the
  fourth rep on, 415 of 487 lost nothing.
- **The set's best** is what four in ten of its first FIVE reps do or pass, never more than the middle of the first three. Up to five reps that is
  the rule as it was. On 6,660 proper sets of twelve made of the videos' own reps in a chance order, 24 score under 90 (14 by the old rule, 35 held to
  the first three alone); of the tired reps 96 in 100 lose, 2 by the old rule.
- **The way back** (`RepDrive.before`, `WayBack`): the next rep to begin on an arm tells the highest the drive was read since the furthest point of
  that arm's rep before, since only then is that way back over. Null where its readings broke off beside that highest for longer than a break may
  be, and where the rep was taken as back (the elbow straight) while the picture gave no forearm and the 3D points read it half way up. Of 4,251
  proper reps with another after them, 305 are so.
- **Read in the score** (`cameTo`, `backsOf`): up to the next COUNTED rep, whatever lay between (an arm wobbling on its slow way down was taken for
  another movement for a picture, half way); two ways, each rep having the kinder: where it came back to, as a share of how far the reps go, and
  how far it travelled from its own furthest point; against the set's first reps by their order, as above, alike reps only: one unread among them is
  left out, never made up for by a later one (on Kd's phone the first of nine curls was lost so, and the short ones after it lost next to nothing).
  **Not compared:** the set's last rep
  (the weight is then put down), one before a turn or a moved phone, one whose way back or furthest point the camera lost.
- **Two arms working together** (the curls, the triceps extensions; round one) **are scored on one arm all through** (`RepDrive.other`, `onOneArm`). A rep of
  both is told as whichever arm went further that time; scored on the arm told, a set fell into a left one and a right one, the later one's tired reps
  its own first ones, and 14 tired curls scored 100. The arm is the one the camera saw whole in more reps; of two seen about as often (0.8), the one
  whose reps lost less (a cable curler's equal curls read 132 and 83 degrees by turns on one arm, 107 and 101 on the other). A rep that arm did not count,
  as every other of arms taking turns, stays with its own. On 432 proper runs of these movements no score changed, and of 1,440 sets of twelve in
  a chance order as many score under 90 as before (52); the four drawn sets that hid their tired reps went from 100, 99, 93 and 89 to 79, 59, 79 and 83.
- **Range is the lower of its two ends**; no fifth part, so the report keeps its four counts. A movement's file gains `quality.back`: its room (0.10
  for each: 95 in 100 proper reps come back to within 0.001 to 0.062 of the first ones) and two or three words with what to do next time, for the
  report ("Not lowered all the way"; the squat jump's are "Jumped lower"), true of every exercise on that movement and never against its own coaching
  (round one: a preacher curl is not told to straighten the arms its coaching says never to lock). Null for the step-up, the Sots press and the clean and jerk: no proper
  video holds three such reps.
- **Kept:** `back` in a set's numbers (`setQualitySchema`), a share out of 100 a rep, null where not compared, null for the whole set where the movement
  asks nothing; absent from a set kept before. No migration. The policy's 3.6 says "how far it came back". An exercise's past scores leave out
  every set of engine 2.2.0's, scored by the old rule, also beside newer ones in one workout, the app updated in the middle of it (told by the engine's version: opening each set's numbers for it took 141 ms over five years).
- **Measured** (local database): the biggest save 1.84 MB of the 2 MB let in, 16,212 keys, ten lists a scored rep; it holds the server 83 ms, a usual one (57 KB)
  7.8. The past scores of five years take 43 ms, a free plan's days 11; nobody unanswered for more than 16.2 ms.

| Proof (the `quality` part on GitHub) | Result |
|---|---|
| 222 proper sets as filmed | 217 score 100, 221 score 90 or more, the least 85: as before |
| the same under the 14 held replays, 3,010 runs | 2,951 the same score, 3,000 within 5 points; 2 under 80, the same lunge |
| how far proper reps come back, under every replay, 3,946 reps | 95 in 100 within 0.022 of the first ones, 99 in 100 within 0.042; one past 0.10 |
| the phone's own pictures of 221 proper sets | 220 within 5 points of the laptop's; under 90 only the lunge, the front raise and the thruster of before |
| every rep from the fourth on three tenths less deep | 138 of 164 lose 10 points or more; the first three nothing. Set by set, only two lose nothing: a lunge (its fourth rep is that leg's third) and a deadlifter who works into his set |
| every rep from the fourth on stopping a quarter short of the top | passed in 0.3 s, 52 of 59 lose 10 points or more; held there, 47 of 62; the first three nothing |
| proper sets done four times over | under 90: the video that jumps, and one hip thrust whose video is cut before her hips are down |

**What it cannot tell:** one arm tiring while the other goes on as before; a set short of the top from its very first rep; the last rep's way back; a calf raise whose heels stop a little short of the floor (1.5 cm: 0
of 4 drawn seen); in a set that changes at its second or third rep (of each leg, where the legs take turns), which were the good ones, so those lose less. A squat that stops well short of
standing (a quarter of its depth: 39 of 44 drawn sets) is not taken as over by the counter: the next is part of it, with no count and no word.

#### 13.10.15 As built in 65i-c (2026-12-26): the form report

On the phone alone; the server, the engine and the movements are untouched. **Where 13.10.4, 13.10.5 or 13.10.6 differ, this wins.** In
`apps/mobile/src/screens/workout`: `formReport.ts` (what is said), `reportShapes.ts` (where the drawings lie), `ReportPage.tsx` (the page); and
`src/camera/bodyParts.ts` (which part of the body each of the engine's measures is about). They are the phone's and not `packages/shared`'s: nothing
else reads them, and the movement's proof does not run for a change of words.

- **One function for both ways in** (`reportOf`): the workout just done, from what the phone holds, and one opened from History. A test holds the two to
  the same words.
- **The Form box** has a row for each exercise the camera judged, pressed for its report ("See report", and the row glows softly three times as the box comes up, each
  fainter, then never again: Kd at the click-through; no glow with the phone's Remove animations on); what it said of mistakes is in the report. A workout kept without its
  reps' numbers has the box it had, with nothing to open. An exercise whose every rep was refused has its row with no score.
- **A part of a rep holds from 95 of 100 up** (round one): a loss under that is inside what the camera itself misreads (3,000 of 3,010 runs of proper sets under its replays stayed
  within 5 points, §13.10.12), so the rep is not told of, not counted out and not lit amber. A lunger's first rep that lost 2 points was told "16% less deep" under a score of 99.
- **What stood out**, at most three: the mistakes, most reps first; then what cost the reps' scores the most over the workout, told of the set it cost the most in;
  then, lowering nothing, "Too short to count" (with the coach's own words as Next time) and "Slower finish". A rep that lost range is told by the end that
  fell shorter against its room (`quality.range`, `quality.back`). A slower finish: the middle of a set's last three whole reps a quarter and half a second
  longer than its first three's, from six whole reps on.
- **What stays still:** a set keeps the ONE rule that moved the most, not each rep's own. Where a movement has more than one (the squat, sit-up, front raise, curl and triceps
  extension) and several reps moved, the row names the set alone ("Feet shifted · Set 3"), never the reps, which may have lost it by another rule. **For the next change of the kept
  numbers:** the rule of each rep, and the mistakes' view.
- **How far a rep went, in its movement's own words** (`RANGE_WORDS`: "19% less deep", "Curled 19% less"), each read beside every exercise's own steps. They say "your best
  ones", never "your first ones": of the 243 kept sets two begin with a short rep, and were being sent back to it. A test is red for a movement without its words.
- **The four counts** leave out a rep nobody measured and a set too short to compare: Range from two measured reps in a set, Tempo from three whole ones, Stability from four (the
  first three are what the others are held to, and count as held); where reps may be of two sides, each compared with its own side's alone, Range from four and Stability from seven, since which was whose is not
  kept. So a tile may say "of 33" beside "of 34", and one with nothing to compare is left out.
- **With nothing to say**: "Every rep matched your best one.", only where every rep was compared and lost nothing; "Your reps came close to your best ones." where some lost a point or
  a few; with one rep a set, "Do 2 or more reps in a set to compare them.", and with too few to compare, "Do more reps in a set to compare them."; and no Next time.
- **The waves:** as wide as `outMs` and `backMs`, as tall as `depth`, down only as far as `back` where that is short of its movement's room; the pause between two reps is drawn short; at most 20 on a
  strip. A rep the camera did not see in full is a grey mark, said under the waves.
- **The picture** is the camera question's own (`tracked`), its clip's wall and floor run to the phone's edges, so that a tall picture is never a column on black. The tags
  are Range at the part that moves, Stability at the part that stays still, and a mistake's own part: the one made most, in amber, else the one the exercise checks, in green. The twelve
  squats that check one mistake from the front and one from the side have none until one is made: from one place the camera sees one of the two, and which is not kept. They
  are placed by rule on each picture (`placeTags`): off the head, the joints, Back and each other. Tried on all 74 pictures with the body's lines and four shapes of phone; on
  a folding phone's cover (280 wide, the largest text) four of them touch one joint. The three flat bench presses, whose lines read wrong, have none.
- **Your last workouts:** the line of 13.10.13's route; "5 more than last time" only against the workout the server gives before this one, and only where its score for this workout is the
  one shown. Not saved yet, it says so.
- **How to do it** opens the exercise's page on its instructions with nothing to start or add. Pages that read the server (`useRead`) now work over the workout's own
  screen, which lies in none of the tabs: "Add your weight" there had closed the app.
- **The iPhone walk's list** has the report (`34-form-report.yaml`), its workout two sets with the camera's numbers.

---

## Appendix A — Message-key seed (from your current strings, so nothing
regresses)

`fault.squat.depth` "Squat lower — aim to get your hips level with your
knees" · `fault.squat.lean` "Keep your chest up — you're leaning too far
forward" · `fault.squat.valgus` "Push your knees out — don't let them cave
inward" · `fault.body.visibility` "Cannot see your legs clearly — step
back so your full body is in frame" · `fault.pushup.depth` "Lower your
chest closer to the floor" · `fault.pushup.line` "Keep your body in a
straight line" · `fault.pushup.sag` "Don't let your hips sag" ·
`fault.lunge.frontknee` "Bend your front knee to 90 degrees" ·
`fault.lunge.backknee` "Bend your back knee toward the floor" ·
`fault.lunge.torso` "Keep your torso upright" · `fault.plank.hips` "Raise
your hips — keep body straight" / "Don't let your hips drop" ·
`fault.plank.elbows` "Keep elbows directly under shoulders" ·
`fault.curl.rom` "Full range of motion — curl all the way up" ·
`fault.press.lockout` "Press all the way up" · plus new
`cue.turn_to_front`, `cue.turn_to_side`, `setup.<exercise>.camera` family.
Hindi/Assamese columns are a translation task, not an engineering one —
schedule with a native speaker before T1 goes to pilot gyms (it's a
demo-day differentiator, v1 §21 #10).

## Appendix B — Reconciliation log (RESOLVED, v1.1 — evidence-verified
against your repo)

All six questions closed. Method: decoded frames from every ambiguous GIF,
cross-referenced `frontend/src/utils/exerciseMedia.js` (the name→media
map), and treated `scripts/seed_exercises.py` (58 entries, unique-name
index) as the canonical catalog.

1. `hillraise` → **Heel Raises** — real catalog entry (seed line ~1424).
GIF frames show an unsupported standing heel raise; `exerciseMedia.js`
maps the files to the `'heel raises'` key. Distinct from **Calf Raises**
(the supported/holding-on variant per its own GIF). *Not* hill sprints —
no running content in the media; hill/incline running belongs to the GPS
module if you ever want it.
2. `hamstring2.gif` → the **second demo GIF of Hamstring Stretch**, not a
separate hamstring-curl exercise (`'hamstring stretch': [...,
'hamstringstretch1.gif', 'hamstring2.gif']`). The "hamstring curl" row in
earlier drafts was a ghost — removed.
3. `soldierpress` → **media alias of Shoulder Press** (`'shoulder press':
['soldierpress.jpg', 'shoulderpress1.gif', 'soldierpress2.gif']`). GIF
confirms a standing overhead press. The separate "military press" row was

a ghost — removed; the strict-form lean-back fault (≤10°) is now simply
part of the single Shoulder Press definition.
4. `truckjump` → **Tuck Jumps**, real entry, confirmed from GIF frames
(knees-to-chest airborne). Misspelling only.
5. Count: **58, not 59 or 57.** The seed script is unambiguous (58
inserts, unique index on `name`). Your dashboard figure was correct. The
five entries earlier drafts missed: Warrior II, Bridge Pose, Arm Circles,
Mountain Pose, Brisk Walking — all now mapped in §6. The frontend hides
Mountain Pose + Brisk Walking via `REMOVED_EXERCISES`, hence 56 visible.
Nothing is missing; no exercises need inventing.
6. T1 demo-dozen: stands as specified in §6 (no objection raised).
Swappable at any time — T1 membership is a tag on the definition, not
engine structure.

**Two product decisions surfaced by the reconciliation (make them during
Part 4's migration, both one-liners):** (a) Mountain Pose — reinstate as a
posture-reset hold or drop from the Postgres seed; (b) Brisk Walking —
reclassify `tracking: "timer"` on web and fold into the running module on
mobile, or timer-only forever.

*— End of Part 2. Next deliverables, one at a time as agreed (v1 §23):
Part 3 Gym Dashboard screen-by-screen · Part 4 Database DDL & migration ·
Part 5 Billing & webhooks · Part 6 Mobile deep spec · Part 7 Retention
playbook · Part 8 Ops runbook.*
