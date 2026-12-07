# 2026-12-07 · The member pages leave the website, part 1: sign-in opens the console only (the web folder; branch `member-web-off-1`)

- **Why:** members use the phone app; Kd: *"delete the web part called train"* (`rulings/2026-12-07-member-web-off-1.md`).
  Part 1 of ROADMAP Stage 4 item 29. **Risky** (sign-in). No server change, no migration, no package, no money.
- **Worst thing, first test:** a business owner signs in and meets a broken or blank console page, or a member's invitation
  link leads nowhere. `apps/web/src/appRoutes.render.test.jsx` draws the whole route table: each of 29 console addresses
  opens its page signed in and Sign in signed out (kept for after), 22 kept pages open, 20 old member addresses open Sign in
  or the console.
- **Built:** Sign in has no doors and one line; every step of signing in (the form, Google's landing, the page guarding it,
  a second tab, Switch person) asks `afterSignIn`: the console page asked for (19b-ii), else the console. The guard has no
  member gates. 19 member routes leave App.jsx. A member's invitation link says to open the app. AuthContext no longer
  touches the member pages' stores, so part 2 is deletion only.
- **Verified:** 14 web test files run together, 1063 passed (appRoutes 124); eslint clean on the changed files but for 5
  react-refresh errors in AuthContext.jsx that master has too (GitHub does not lint web); gitleaks clean. Three deliberate
  breaks of the core rule, each red and put back: `afterSignIn` to /dashboard (8 red), /my-gyms put back (1 red), Sell's
  route taken out (1 red).
- **Walked** (`apps/api/.cost/member-web-off/walk.mjs`, untracked; headless Edge, 3000, 5183): the front page's free trial,
  Sign in with no Train, a new address to Create, Create, the trial, 24 console pages with no link to a member page, 8 old
  member addresses to the console, sign out, old addresses to Sign in, a kept page after sign-in, both invitation links; at
  1366x768 and a phone, nothing sideways. Every website address the server's emails and the phone app open has its page.
- **Open:** round one of the review (`reviews/member-web-off-1-1-review.md`). **Next:** part 2 (29b), then the feature's two
  extra passes.
- **GitHub, first push:** one red, `joinGym.render.test.jsx` read App.jsx's old `/org/join` route; it reads the new table
  now (a7b3b559b). The other 5,875 web tests passed.
- **Round one** (a fresh terminal, `reviews/member-web-off-1-2-findings.md`): one High, two Lows, two weak tests. H-1:
  restore account, an email change put back and a sign-in alert ended on a main Sign in that now opens the console, and
  Create for a member. Each now puts "Open the KWAZO app on your phone and sign in there." first, with one link, "Sign in
  to manage your business" (tests red first in ca77f6da3, 7 failed; fixed in f79fd951a). The restore page's old name is
  gone; the email change's phone line, used nowhere now, left the shared words. Google's landing is drawn in a test (red
  with it sent to /dashboard: 3 of 4). Pictures of the three pages at 1366x768 and a phone, both looks
  (`apps/api/.cost/member-web-off/look.mjs`). L-1, web workouts queued offline in a browser: part 2 drops them with the
  queue, said in its plan (before launch: test accounts only). L-2, naming the business on the member's invitation page:
  not done (`rulings/`).
- **Re-check** (the same terminal, ca77f6da3 to de6d886b4): every finding closed, nothing Critical or High open. One Low,
  fixed with no further re-check: the sign-in alert's "Sign in" word, drawn by no page now, left the shared words.
- **Merged** 2026-12-07 (PR #758), on Kd's *"merge"*, once GitHub's checks were green; ROADMAP Stage 4 item 29a. Its
  long ROADMAP line: Sign-in opens the console only, and a member's invitation link says to open the app.
