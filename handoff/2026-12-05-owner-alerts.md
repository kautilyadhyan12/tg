# 2026-12-05 · Owners told of risky changes, and a code before the Square account changes (the web folder; branch `owner-alerts`)

- **Why:** a profile somebody else is using can change where a business's money goes or who runs it. Plan
  `reviews/owner-alerts-PLAN.md`, Kd: *"go"* (`rulings/2026-12-05-owner-alerts.md`). **Risky** (sign-in, other people's data,
  sends data out). One migration (`0265_owner_alerts`), no package, no money.
- **Worst thing, first test** (`apps/api/test/freshCode.square.test.ts`, committed before the code in 40625955c): the server
  refuses to start, finish, choose a location for or disconnect a Square connection unless THAT sign-in typed an emailed code
  in the last 10 minutes; Google and another sign-in's code never count. Since Kd's "first time free": once the business
  has had a Square account; its first account and that account's location ask for no code, each business on its own.
- **Built:** server: `sign_in_codes.family_id` and the `confirm` purpose; `auth/fresh.ts` (one rule, the database's clock; the
  admin door keeps its half); `POST /v1/auth/confirm-code` and `/check`; the four Square routes refuse with
  `fresh_code_needed`. `owner_alerts` and `owner_alert_emails`, written with the kept note in one transaction; the request
  sends once its reply has gone, with the browser; the worker (`orgs.owner_alerts`, every 5 minutes) sends the rest, tries 10
  times, deletes after 30 days; `/v1/owner-alert/read` and `/stop` (the link's own HMAC token, its hash kept). Website: the
  "Confirm it's you" box under Connect, Reconnect, Use this location and Disconnect, and on the page Square returns to;
  `/owner-alert`, in the third look. Privacy policy 3.2, 10.4 and what is kept after deletion.
- **Verified:** api and shared tsc 0, eslint 0; web eslint 0 on the changed files. api, one file at a time: freshCode.square 6,
  ownerAlerts 8, ownerAlerts.unit 25 (real browsers' names), payments.routes 22, squareTerminals 9, admin.routes 38, legal.unit
  30, legalFactsKept 3, privacy.purge 37; the other older Square files gain `freshCodeFixture.ts` and run on GitHub. web:
  freshCode 7, ownerAlert 11, paymentsPanel 41, squareReturn 4, deleteAccountPage 8, legalPage 22, authApi 12, consolePlaces 45,
  consoleCss 198. Three deliberate breaks, each red and put back: any sign-in's confirm code (test 1), 20 minutes (tests 2
  and 3), no check in finish (test 3). After "first time free", three more: the past read from the connection held now, so a
  Disconnect forgets it (5 tests red); every location free (test 3); the finish never asking (tests 3 and 5).
- **GitHub's first run** found two things the laptop's did not: the sweep of every word set (`kindFreeSentences`) calls a
  set's functions with two words, so the three-part sentences read "undefined" (now functions of their own, swept whole);
  and `db.migration.test` listed the sign-in codes' three rules (now four, and what the new one refuses). Fixed in 81274cb62.
- **Walked** (`apps/api/.cost/owner-alerts/walk.mjs`, untracked; headless Edge, 3000 with Square's test keys, 5183): a business
  made on Create, trial started; its first Connect Square goes straight to Square's page with no code; as a business that had
  Square before, Connect Square asks in a box under the button; Cancel changes nothing; the code, then
  Square's page; Sam removed from the staff; Ben and Priya emailed at once, Sam never; Ben opens the link signed out:
  nothing done by opening it; Sign Priya Shah out; she has no live sign-in; Open the Staff tab, sign in, lands on the Staff
  tab; the link again says who and when; a phone at 390. It found and this job fixed: the done page's tick on a line of its
  own, and "You'll be asked to sign in first" for somebody already signed in. The email shown as pictures, both versions.
- **Cost** (`apps/api/.cost/owner-alerts/cost.ts`, 20 businesses of three owners, one of ten, an email service answering at
  once): a press and its emails, thread busy 15.6 ms (10 owners 22.9), longest block 5.0 ms (7.4); a worker run of 50 alerts,
  150 emails, 1.9 s, busy 422 ms in the worker's own process, longest block 14.0 ms; the day's delete of 840 of 13,753, 18.8 ms.
- **Kd's click-through** found the page and email not worded as professional sites word them, and the time shown in the
  business's zone unnamed (5:45 am, his 5:15 pm). Rewritten as security alerts are (`rulings/2026-12-05-owner-alerts.md`):
  "Security alert", the facts, Yes and No on the page; the email's time names its zone, the page's is the reader's own.
  Walked again (13 steps) and both emails' pictures looked at; page test 12, email unit 26, ownerAlerts 8 (its clean-up hook
  timed out once with Kd's servers up and 3.5 GB free; with them stopped, 8 passed clean in 43 s). Then "Browser" became "Device", and the long address under the
  email's button went (the plain-text email keeps it).
- **Round one** (`reviews/owner-alerts-2-findings.md`): 2 High, 3 Low, 5 weak tests, all fixed, each test red first. H1, two
  requests by one person at once took each other's alerts and printed the wrong device: each request now keeps its own
  list (`ownerAlerts/scope.ts`, from its handler on), which also ends the hand-kept list of routes. H2, a dated line for an
  owner who secured their own account earlier. A used link closes when expired or its owner is not one; a Square refusal
  after the Confirm box says its sign-in ran out; the 10 minutes tested to the second; a manager with every permission.
- **Re-check** (`reviews/owner-alerts-4-verdict.md`): every finding closed, nothing Critical or High open; the reviewer's own
  probe, 10 rounds of two browsers at once, 0 wrong devices (round one: 9 of 10).
- **Open:** the two extra passes over sign-in (this job and shared computer). A later job emails on a sign-in
  from a new browser.
- **Merged** 2026-12-05, PR #748, on Kd's "merge". ROADMAP's line as it stood: **Owners told of risky changes, and a code before the Square account changes** (Kd, 2026-12-05, `rulings/2026-12-05-owner-alerts.md`): every owner emailed when Square, owners, staff or what staff may do change or the member list is downloaded, with a button that signs that person out everywhere; a new emailed code before Square is changed, reconnected or disconnected (a business's first connection asks none). The web folder. Risky.
- **Next in this folder:** the job Kd names.
