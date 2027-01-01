# Handoff · 2027-01-01 · The release for Apple, to the submission (feature folder 2, branch `release-for-apple`)

Why: Kd's goal is the submission, not another round of testing (`rulings/2027-01-01-release-for-apple.md`).

1. **Built (41q):** `APPLE_REVIEW_SIGN_INS`, Apple's reviewers' three made-up people, each address with a code that never changes. It signs in, and deletes that account
   from Settings (`reviewersCode`, `apps/api/src/modules/auth/codes.ts`). Nothing else takes it: not the website's Delete page, Change email or the Square box.
2. **Worst thing:** a fixed code opening or deleting a real person's account. The first test tries every fixed code at a real person's account, signing in and deleting,
   and at each other's (`apps/api/test/auth.reviewSignIns.test.ts`). Three deliberate breaks of the rule, each red.
3. **A deleted one is put back** by `apps/api/tools/reviewers-again.ts`, its membership with it (`bringReviewerBack`; `RUNBOOK/test-server.md`).
4. **KWAZO Demo Gym needs no plan:** its free trial (to 28 February 2027) began before trials had 5 scans in all, so its members have the plan's own 7 a day
   (read on the online server: `trial_member_scans` is null there; `freeTrialMeter`).
5. **New Year's Day turned three phone tests red on every branch** (`updates.test.tsx`, `achievements.test.tsx`): the app says the year on a past year's date and they
   expected none. The tests take the year now; the app was right.
6. **Round one** (`reviews/41q-2-findings.md`): no Critical or High, seven Lows and three test gaps, all fixed. The command told a moved or vanished account as if nothing were
   wrong; it says which now, and a test runs the command itself. Taking out its 14-day limit turns that test red.
7. **iPhone build 13** (1.0.0, from 708b5869; no later commit here changes the app) passed every check and went to Apple on 2027-01-01.
8. **The re-check** (`reviews/41q-4-verdict.md`): *"Nothing Critical or High is open: the round ends here."* All seven Lows and the three test gaps closed.
9. **Square for the online server, in its test mode:** a new application, "KWAZO online test" (the web folders keep "KWAZO"), its return address `https://getkwazo.com/connect/square`, its
   messages to `https://api.getkwazo.com/v1/webhooks/square`, every event ticked (the server keeps the ten it uses and answers the rest). Its settings are in `~/.kwazo/square-online-test.txt`.
10. **Open:** the release itself and 41m, in `FOLDER.md`'s list.

**2027-01-01 · Merged as PR #965** (Kd: *"merge"*).

## The job's ROADMAP line, as it stood before the merge

- 41q. [ ] **Apple's reviewers' three sign-ins** (Alex, Sam, Jordan, each with a code that never changes and deletes the account too). Risky.
