# Handoff · 2026-12-05 · The iPhone version's plan (feature folder 2; a planning terminal; branch `iphone-plan`)

Kd's decisions and the terminal's own: `rulings/2026-12-05-iphone-plan.md`. No code, no test, no package, no money.

- **Why:** Kd asked to start the iPhone version now, the features being nearly built on Android. He has no iPhone and no Mac,
  wants it fast, free, and planned so that no build or trial is wasted.
- **Done:** ROADMAP Stage 5 item 41, thirteen jobs (41a to 41m), in feature folder 2's list; 21e-vi, Stage 5's header, item
  12 and item 40 point at it; spec Part 6 §16.1's one sentence; `RUNBOOK/apple-developer-account.md` (Kd's sign-up).
  Kd made his Apple account that day (two-step sign-in on); the $99 is not paid.
- **Measured on `master` that day:** `apps/mobile/src` holds 77,599 lines shared by both phones. Eight pieces are Android
  only, with no iPhone file anywhere (`apps/mobile/modules`, Kotlin lines): `pose-camera` 1,470, `phone-test` 1,436,
  `heart-rate` 861, `run-motion` 590, `health-connect` 464, `run-voice` 407, `run-service` 256, `run-battery` 68. Each is
  loaded with `requireOptionalNativeModule` (22 places), so an iPhone finds nothing, not a crash; what each screen then
  shows is unread. `Platform.OS` is asked 8 times in 7 files; 13 screen files name Health Connect.
- **Read, not run:** `app.config.ts` gives iPhone its icon and nothing else (no id, `isIosBackgroundLocationEnabled: false`,
  location asked "while in use"). Notifications go by `apps/api/src/modules/push/fcm.adapter.ts` to the token of
  `getDevicePushTokenAsync`, which on an iPhone is Apple's, not Firebase's. The pose model is `pose_landmarker_full.task` on
  MediaPipe tasks-vision 1.0.0, on the CPU. `patches/expo-camera@57.0.6.patch` touches Android files only.
  `react-native-nitro-google-signin` has an `ios` folder.
- **Not known, and 41a or the job named finds out:** whether MediaPipe's iPhone library runs in the simulator on GitHub's
  Mac (41a); how long the build takes there, a part of the checks past 25 minutes going red (41a); Expo's page says location
  in the background on an iPhone needs "Always", and an indoor run has no location to keep the app awake (41d); whether
  Apple Health answers in the simulator (41f); what Apple asks when a renewal fails (before the first one).
- **Next in this folder: 41a**, Ordinary, Opus 5.5 high (no sign-in, money or people's data). Worst thing: a secret or a
  tester's address printed in a log anybody can read, the repository being public. 40e and item 36 stay in this folder's
  list; the order between them and item 41 is Kd's word.
- **What a builder must not miss:**
  - The repository is public: a check's log is public. 41a to 41h need no secret. From 41i Apple's key lives with Expo or in
    GitHub's secrets, never reaches a pull request from a fork, and only test accounts sign in there.
  - 41h reads Kd's own exercise videos: he ruled they may be uploaded for it. They go to a place of their own, private,
    never into this repository; the check reads it with a key that no pull request from a fork is given. Measure the folder
    first, upload only what the proof reads, and compare with Android's kept readings (`packages/movement/test/phone-points`).
  - 41h reads videos on the iPhone, which is `phone-test`'s work: only its video reader is needed, not its heat and battery runs.
  - An iPhone keeps what the key store holds after the app is deleted: 41k checks "one phone at a time" and sign-out there.
  - Apple's review: Sign in with Apple because Google's is offered; the person's own plan through Apple's purchase; what a
    business sells its members is a service used outside the app, the plan quoting Apple's rule exactly; delete my account,
    report and block are built; the reviewers' sign-in as on Google Play (`RUNBOOK/google-play.md`).
  - Every phone job in every folder is built for iPhone by 41a's check from then on: a red one is told to that job's terminal.
  - Each job changes its own part of the spec and, where it collects something new, `packages/shared/src/legal.ts` (41f).
- **The sitting with a borrowed iPhone, once, after 41l, from this list:** the camera opens, turned and mirrored rightly,
  and reads a person in front of it · a run with the screen locked, outdoors and indoors · the heart strap, the
  laptop playing the strap (`fake-heart-strap.ps1`) · a notification arriving with the app closed · Sign in with Apple and
  with Google · a test purchase and Restore · Apple Health asked and read · the pass, a meal photo and the scan. Kd does no
  exercise and stands no phone. Each fault is a job named then.
- **Going private:** before Kd makes the repository private, measure a month of checks (one full check was 160
  machine-minutes on run 47533156189; 1,625 runs in the 30 days to 2026-12-05, most of them small) and bring him the cost
  and the ways to cut it. A Mac minute is $0.062 there, so the iPhone check is the first to trim.
- **Open, not this plan's:** Kd's sign-up at Apple, once 41a is green.
- **Merged 2026-12-05, PR #751** on Kd's "merge". A planning job: no review round was due. His ruling on the videos (41h) came after the pull request was opened and rides on it.
- ROADMAP's line as first written: 21e-vi ended "The iPhone version with Apple sign-in after it."; Stage 5's header said
  "the iPhone version, with Apple sign-in, when Kd has the Apple developer account ($99 a year) and an iPhone".
