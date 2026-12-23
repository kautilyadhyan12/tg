# 2026-12-23 · An old test that failed by chance (feature folder 1; branch `after-workout-test-chance`)

- **Why:** `nutrition.suggest.routes.test.ts`, "the ideas after a workout read the person's weight and time zone", went red on Q14-b's pull
  request (#882), which changes nothing it reads. Its second time: the first was on #613, 2026-11-21, its cause not found then.
- **The cause, measured:** it asks that one workout's ideas differ with and without the person's weight and region. For 53 of 60,000 made-up
  people (1 in 1,132) they come out the same, and the test makes a new person each run.
- **Mended:** four workouts, each the rule's own, and at least one of the four must differ. Of 60,000 people none had two alike.
- **Verified:** the file's 14 tests on the local Postgres, lint and typecheck exit 0. No code of the app changed.
