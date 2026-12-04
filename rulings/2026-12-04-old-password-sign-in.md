# Rulings · 2026-12-04 · The old password sign-in, closed on the server (the web folder)

What was done: `handoff/2026-12-04-old-password-sign-in.md`.

## Getting in

- 2026-12-04 · **Close the old password sign-in on the server.** Put to him on 2026-12-03 he said *"will decide later"*
  (`handoff/2026-12-03-15a.md`); on 2026-12-04, told it is the one door left from before that no screen uses, and that its
  sign-up tells a stranger whether an email has an account: *"close the old password sign in also, write the plan"*.
  Shown the plan (the six doors answer "not found" on the real server; every account password wiped, never to come back;
  whoever made an account with a password signs in with a code to the same email, into the same account; the Register and
  Forgot password pages, already switched off, deleted with the website's calls; his admin page's own password kept; the
  tests keep using the doors to make their people, on test servers only; Risky, Opus xhigh), Kd: *"GO"*.
- 2026-12-04 · **Businesses and members keep the emailed code and Google; no password comes back**
  (`reviews/shared-computer-PLAN.md`).

## The terminal's own, Kd's to overrule

- 2026-12-04 · **How the doors stay for tests only:** `buildApp` opens them only when told `oldPasswordSignIn`; the tests
  (a vitest setup file), the cost tools that build the app themselves and `tools/local-api.ts`, the api for the local walks
  in `apps/api/.cost`, tell it; `src/index.ts`, the real server's entry, never does, and a production build refuses it.
  `tools/local-api.ts` refuses a database not on this computer. Moving the tests off the doors and deleting the password
  code is a later tidy-up job nobody sees.
- 2026-12-04 · **The wipe** (migration 0263) clears every account's password, deleted accounts' too. A sign-in still open
  on an address proved stays open; one on an address never proved ends with it, since only a password could have begun it
  (round one's H1, made Low by Kd: *"BUT THERE IS NO REAL USERS"*, fixed with the rest).
