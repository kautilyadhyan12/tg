# Handoff · 2026-12-29 · No card until KWAZO Pro, the 20 free camera exercises, the Library's order, six faults (feature folder 1, a planning terminal)

- **Why:** Kd asked whether a person's free plan should become a 7-day free trial. It ended with no trial, a fixed list of
  20 free camera exercises, the Library's order, and six faults he named. Rulings: the file of the same name. No code.
- **What was read, `origin/master` at 2be960e6:** the free plan is 3 photo scans a month (`db/seed.ts`), 2 route suggestions
  a month, 7 days of history, 2 saved workouts of 5; 30 of the Library's 84 exercises carried `starter`; the camera has a
  file for 83 of the 84 (not Plank) and for 5 with no page yet; 6 camera exercises need no equipment. The Library with no
  search is A to Z (`apps/mobile/src/library/search.ts`).
- **63h, the plan Kd said yes to** (feature folder 1 by his word the same day; one job, Ordinary, Opus 5.6 xhigh: a rule that
  picks what is free; both exercise folders add exercise files meanwhile, so whoever merges second takes `master` in):
  1. A free person's camera counts the ruling's 20; on any other exercise Start with camera says "Live form check comes
     with KWAZO Pro." as 21e-iv-b built it. Counting by hand stays free on all.
  2. `starter` stays on exactly those 20 files and comes off the others; a test holds the list by name: 20, each one a
     camera exercise with a page, 6 with no equipment.
  3. `apps/mobile/test/finishedExercise.test.ts`, `waitingForPage.ts`'s `FREE_EXERCISE` and spec Part 2 §12.4's list stop
     asking for a free exercise for each movement, in the same pull request.
  4. Each exercise's file gets its Strength Level count and the day it was read; the Library with no search lists highest
     first, uncounted ones after, A to Z; `searchExercises` keeps its tiers and orders inside a tier the same way.
  5. **Worst thing:** somebody who pays (KWAZO Pro, a paying business's member, a phone that cannot tell the plan) is
     refused the camera on an exercise. The first test.
  6. No new package, no cost, nobody's list read; sizes judged at 1,000 to 2,000 exercises.
- **The counts, read 2026-12-29** from each page's own line ("strength standards are based on N lifts",
  `strengthlevel.com/strength-standards/<name>`): bench-press 48,718,584 · squat 24,988,444 · deadlift 22,978,599 ·
  shoulder-press 5,644,500 · barbell-curl 2,565,545 · incline-bench-press 2,165,292 · dumbbell-shoulder-press 2,106,645 ·
  front-squat 1,597,959 · hip-thrust 1,221,785 · romanian-deadlift 1,151,417 · sumo-deadlift 852,835 · chest-press 822,882
  · machine-chest-fly 487,945 · clean-and-jerk 471,772; next would be ez-bar-curl 457,832. No equipment: bodyweight-squat
  547,653 · bodyweight-calf-raise 175,423 · squat-jump 151,606 · sumo-squat 112,642; Squat Jack and Prisoner Squat have no
  page. The site is people who log weights: barbell lifts lead, and it has no kettlebell or plate pages.
- **Shown and not chosen:** nine no-equipment exercises that would make "15 of 20" (push-ups 2,928,475 · crunches 659,540 ·
  sit-ups 645,823 · jumping-jack 227,062 · lunge 193,244 · burpees 181,740 · russian-twist 167,464 · lying-leg-raise 164,010
  · glute-bridge 163,297); Kd chose 6 and 14 of what exists.
- **The six faults, each as found in the code that day** (1, 2, 3 and 5 are ROADMAP 21o, ONE job; the numbers 39f, 62e and
  21p below were folded into it the same day):
  1. **39f, no Share where a run is saved.** Share is drawn only on the Running tab's "is saved." line, once the server has
     the run (`RunningTab.tsx`, the `savedRow`), and on the run's own page. A workout's `Summary.tsx` shows Share on the same
     page once it is saved, camera or by hand, so only the run is at fault.
  2. **21o, the word EXAMPLE.** `ExampleMark` in `screens/pro/ProTeaser.tsx` (and its own row in `proExamples.tsx`), at
     21e-iii's eight places: Dashboard, Food, Nutrients, own numbers, predictions, pace, the run plan twice.
  3. **62e, every exercise shows one picture to a new person.** `ExerciseImage.tsx` draws the app's picture of the
     exercise's kind until the exercise's own has come to the phone (65a). Measure first how long the own picture takes on
     a new install, and whether it comes at all on the store's app.
  4. **"Can't reach the server" in the store's app: not found.** The online server answered that day (`/health` 200 in
     1.5 s; known routes 401 without sign-in). Kd was asked which pages show it.
  5. **21p, a person with no business shown a business's things.** Settings draws its Leaderboards part with Hide me for
     everybody (`Settings.tsx`, `BoardsPart`; only its last line looks at `belongs`). The job walks the whole app as a
     person with no business for the rest.
  6. **New badges: never asked to be built.** The rules for points, badges and the streak were passed on paper on
     2026-12-23 (feature folder 2's `reviews/2026-12-23-rewards/rules.md`) and recorded as Kd's to name
     (`rulings/2026-12-24-44-places-redesign-plan.md`). Kd was asked whether to build them now.
- **Open:** Kd's answers to faults 4 and 6. **Next, in feature folder 1, at "build the next thing" (Kd):** 21o (the four faults, one
  screen job, Opus 5.6 high) → 63h → 45a → 45b, then 21n-i as before.
- **Item 45, the rewards, redone.** The rules Kd passed on paper are feature folder 2's `reviews/2026-12-23-rewards/rules.md`:
  21 badges in up to four stages, the streak in weeks with its freezes, the points table, the screens and words that change,
  and what the builder must know. Beside it: `badges-1` to `badges-3` (the shelves, a badge, an upgrade), `medals_new.py` and
  `medals/` (72 new pictures; what they add to the app's size is not measured), and `rewards-1` to `rewards-3` (the Dashboard,
  after a workout, notifications), which were drawn and NOT passed: 45b shows Kd those before building them. Open inside the
  rules, his at the build: whether the planned days are ringed or only counted, and a shortest workout that earns points (not
  checked). The worst thing, its first tests: a badge or level shown that was not earned, one taken away, or a reward for
  training with no rest or for eating too little.
