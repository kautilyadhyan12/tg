# 2026-12-04 · The old password sign-in, closed on the server (the web folder; branch `old-password-sign-in`)

- **Why:** the one door left from before that no screen uses; its sign-up told a stranger whether an address had an
  account. Kd: *"close the old password sign in also, write the plan"*, then *"GO"* (`rulings/2026-12-04-old-password-sign-in.md`).
  **Risky** (sign-in, and it changes real accounts). One migration (`0263_old_passwords_wiped`), no package, no money.
- **Worst thing, first test** (`apps/api/test/oldPasswordSignIn.test.ts`, committed before the code in 421f92e49): somebody who
  only ever used a password is locked out. An account made by the old sign-up, never confirmed, with a workout, its password
  wiped by 0263's own statement: a code signs it into the SAME account, name and workout there, the old password opens
  nothing; the same confirmed, and typed in other capitals.
- **Built:** `buildApp` opens the six doors (register, login, verify-email, forgot, reset and change password) only when told
  `oldPasswordSignIn`; `src/index.ts` never is, a production build refuses it. The tests get it from a vitest setup file
  (`test/openOldPasswordSignIn.ts`), the seven cost tools pass it, the local walks use `tools/local-api.ts` (the same server,
  doors open, refusing a database not on this computer). 0263 wipes every account's password; `admin_passwords` untouched.
  The website's Register and Forgot password pages and its six unused calls deleted; `/register` and `/forgot-password` still
  open Get started. 0263 also ends a sign-in still open on an address never proved. No first-proof defence deleted: the test servers use them, and the first code sign-in of an address still
  ends any session begun with a password before. The privacy policy names no account password: unchanged.
- **Verified:** api tsc 0, eslint 0 on every changed file; web eslint on the changed files shows only AuthContext.jsx's 5
  `react-refresh` errors, the same on master (CI does not lint the web). Tests one file at a time: the worst thing 4/4, the
  closed doors 5/5, 0263 on fixture rows 1/1, the old doors on a test build (`auth.routes`) 23/23; web: the sign-in files 70/70,
  the files that read the routes 60/60. Four deliberate breaks of "never on the real server", each red and put back: the routes
  ignore the switch, the builder always on (both: register 500, not 404), `src/index.ts` passing it (the source scan), no
  production refusal. Local database: 595 of 3,234 accounts held a password, 0 after 0263; 462 sign-ins open on addresses never proved, 0.
- **Walked:** the real entry on the local database: the six doors 404, the code door 200. Headless Edge at 1366×768
  (`apps/api/.cost/old-password/walk.mjs`, untracked): `/register` and `/forgot-password` open Get started, no password field; an
  old account wiped by 0263 signs in with a code into the same account, its workout there. `tools/local-api.ts`: register 201,
  login 200; a database elsewhere refused.
- **Cost:** 0263 is two UPDATEs, run once when the database takes it. On temporary copies with every index, on this laptop's
  Postgres, each account with a password and three open sign-ins: 146 + 40 ms for 4,000 accounts (launch shape), 7.2 + 14.3 s
  for 100,000. Only a sign-in of an account it is changing waits on it.
- **Round one** (`reviews/old-password-sign-in-2-findings.md`): no Critical or High. H1, a sign-in begun with a password on an
  address never proved outlived the wipe and renewed itself: first High, made Low by Kd (no real users yet); 0263 now ends it,
  with a test that goes red without it (204, not 401), shown. L1 a comment's path, L2 the walks' api's host check in lower case.
  Fixed in 6bf523dcb; no re-check (no Critical or High). The tests run 0263 on temporary copies of all three tables it names.
- **Merged** 2026-12-05 on Kd's "merge" (PR #742). The two extra passes over sign-in are owed before anybody uses it: the
  terminal's call, once over this job, the shared computer and owner alerts together, after the last of them.
- **Open:** moving the tests off the doors and deleting the password code (a tidy-up nobody sees). Next in this folder:
  `reviews/shared-computer-PLAN.md`, then `reviews/owner-alerts-PLAN.md` (both change sign-in).

ROADMAP's line, as first written: *24. [ ] **The old password sign-in closed on the server** (Kd, 2026-12-04; the web folder,
built now on his word): its six doors answer "not found" on the real server and every account password is wiped; a code opens
the same account. Tests keep the doors.*
