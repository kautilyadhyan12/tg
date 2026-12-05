# 2026-12-05 · Shared computer and Switch person (the web folder; branch `shared-computer`)

- **Why:** Kd's example: five staff, one desk computer; the owner opens KWAZO in the morning in whichever profile signed in
  last. Plan `reviews/shared-computer-PLAN.md`, Kd: *"go"* (`rulings/2026-12-05-shared-computer.md`). **Risky** (sign-in).
  One migration (`0264_shared_computer_sign_ins`), no package, no money.
- **Worst thing, first test** (`apps/api/test/sharedComputer.test.ts`, committed before the code in 9dcae88d9): a shared
  computer stays open in the last person's profile. The server refuses a shared sign-in at 30 minutes 1 second unused, the
  access token and the refresh alike, with no page timer ever run; still-here cannot bring it back.
- **Built:** server: `refresh_tokens.shared_computer` and `last_used_at` (a CHECK: only a website sign-in, always with a time);
  `activeUserInSession`, `sessionLive` and `refresh` refuse one unused for `SHARED_COMPUTER_RULES.idleMinutes`; only
  `POST /v1/auth/still-here` moves the time; rotation carries the mark; cookies until the browser closes; the tick through
  the code (refused with `client: "phone"`) and Google (a `.shared` mark on the state); `/me` says `sharedComputer`. Website:
  the tick on the sign-in page, kept on the computer; `SharedComputerLock` (use in any tab, still-here at most once a minute,
  "Still there?" at 29 minutes, signed out at 30, the reason kept in the tab for the sign-in page, the business door from the
  console); who is signed in and Switch person at the top of every console page, the You menu, More, and the phone's top bar
  on Your organisations. Privacy policy 3.2 and 13.1, its date 2026-12-05.
- **Verified:** shared and api tsc 0; api and shared eslint 0; web eslint on the changed files shows only the 8 errors already
  on master (AuthContext 5, RunContext 2, TransitionContext 1). api, one file at a time: sharedComputer 10/10, auth.code 24,
  auth.routes 23, auth.google 9, auth.google.unit 17, auth.phone 27 (its list of the browser reply's fields gains
  `sharedComputer`), auth.googlePhone 24, admin.routes 38, users.routes 9, legal 51 (two files). shared: 216. web: the clock and
  the box 30, the sign-in page 38, the console menu and its look 738, console and gymSwitch 177, sign-out 3, five more 72,
  the policy page 22. Three deliberate breaks of the 30 minutes, each red and put back.
- **Walked** (`apps/api/.cost/shared-computer/walk.mjs`, untracked; headless Edge on 3000 and 5183): a business made on Create;
  Sam ticks and signs in; the box at 29 minutes; Stay signed in moves the server's time; at 30 minutes the sign-in page says
  why, ticked, at the business door; Switch person, then Priya signs in as herself, her laptop still signed in; a desk left
  with the page closed is refused by the server; the top bar at 1366, 1280, 1100, 1024 and 768; a phone at 390 and 320. It
  found and this job fixed: no name or Switch person on Your organisations; the reason lost when a refused read reloads the
  sign-in page; the name cut at 1100 and 1280; Search sliding under the menu at 768.
- **Cost:** on a copy of `refresh_tokens` grown to 1,000,000 rows, this laptop: 0264's four statements 234, 9, 343 and 798 ms;
  the last scans the table but blocks no sign-in. The check on every signed-in request reads the same index, 4 buffers,
  0.051 ms before and 0.052 ms after.
- **Round one** (`reviews/shared-computer-2-findings.md`): two Highs, two Lows, four weak tests, all fixed. A sign-out or
  sign-in in one tab now reaches the browser's other tabs (a mark in the browser's store): signed out there, the sign-in page,
  saying why only for the 30 minutes; somebody else signed in there, the page opens again as them. A computer woken after the
  30 minutes signs out at the first mouse move. A shared computer's live updates line ends at its next heartbeat once the 30
  minutes run. Walked in two tabs of headless Edge (`two-tabs.mjs`, untracked).
- **Re-check** (`reviews/shared-computer-4-verdict.md`): all closed, nothing Critical or High. Its one new Low, tabs of one
  person opening together reloading each other (4, 2, 4 and 1 loads), fixed: one load each, measured with its four-tab walk.
- **Open:** the two extra passes over sign-in run later, with the owner alerts job.
- **Click-through** passed (Kd, 2026-12-05): Sam ticked, Switch person, the other tab followed, Priya. It changed the tick's
  words to "This is a shared computer" and the 30 minutes said.
- **Merged** 2026-12-05, PR #745. Its ROADMAP line (item 25) was: a Shared computer tick on the sign-in page signs out after
  30 minutes nobody used it, the server refusing it too; every console page names who is signed in, with Switch person. The
  web folder, built now because Kd asked. Risky.
- **Next in this folder:** the job Kd names.
