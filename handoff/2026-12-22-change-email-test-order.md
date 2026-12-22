# 2026-12-22 · The Undo and sign-in race test, red once on GitHub (feature folder 1)

- **Why:** `apps/api/test/users.changeEmail.routes.test.ts:849` went red once (run 51002409588, branch `cleans`, which
  changed nothing in the server). Kd asked whether the test or the sign-in was at fault. The test was.
- **What was wrong:** it let the person's row go once "two requests are waiting", counted over the whole database, where
  GitHub runs other test files too. Counted early, the sign-in finished before the Undo arrived. The Undo then ends that
  sign-in, so she was safe, but the test allowed one order only.
- **Built, tests only:** `holdRow` counts the requests behind its own row; the race takes either order and checks that
  nobody is left signed in on her account; a new test for the sign-in that finishes first.
- **Verified:** the file 30 of 30; typecheck and lint clean. With another request waiting and the Undo 300 ms late, the old
  test failed 21 of 21 and the new one passes. Two deliberate breaks (a sign-in that does not check the address; an Undo
  that ends no sign-in) turn it red.
- **Not proved:** which request was counted on GitHub that day; its log does not say.
- **Open:** other test files count waiting requests over the whole database too (`git grep "datname = current_database()" --
  apps/api/test`). None is known to have failed for it; `apps/api/test/heldLock.ts` is the way to put one right.
- **Next in this folder:** as before, the first unticked job of items 10 to 21.
