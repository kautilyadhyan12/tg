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
6. **Open:** the release itself and 41m, in `FOLDER.md`'s list.
