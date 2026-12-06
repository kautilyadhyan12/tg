# 2026-12-06 · The two extra passes over sign-in, fixed (the web folder; branch `sign-in-passes`)

- **Why:** the security and data-integrity passes over the sign-in feature (#745 shared computer, #748 owner alerts, #753
  new sign-in alerts), run once before anybody uses it (`reviews/sign-in-security-findings.md`, `…-integrity-findings.md`):
  3 High (the owner alert's No outrun by a refresh, found by both; unlimited owner alerts; a refresh re-learning a browser
  after No) and 6 Low. Kd: *"Fix the findings"*; the summary email was his call (`rulings/2026-12-06-sign-in-passes.md`).
  **Risky** (sign-in, sends data out). One migration (`0268_owner_alert_summaries`), no package, no money.
- **Worst thing, first test** (committed red in 7f2567636): an owner presses No while the person's browser is part-way
  through a refresh, and the person stays signed in. Red before: one live sign-in left.
- **Built:** No takes the person's account row first and ends their phone's notification addresses. A run: one person's
  changes at a business within 10 minutes of an earlier one are held and gathered into one email per owner, its page
  listing them; Square never waits; adding staff, a role and permissions share 60 an hour per person. The sign-in alert page
  names the address the email went to; only an account's very first sign-in is quiet; a refresh learns its browser only
  while its new sign-in lives; still-here waits out a refresh and is ten a minute; alert emails carry one idempotency key.
- **Verified:** api and shared tsc 0, eslint 0; web eslint 0 on the changed files. api, one file at a time: ownerAlerts 10,
  signInAlerts 18, sharedComputer 13, ownerAlerts.unit + auth.code.unit 49, db.migration 55, auth.phone 27, legal.unit 31,
  orgs.routes 157 of 157 (its clean-up ran past its 10 s, nothing left behind; watched on GitHub). web: ownerAlert 16,
  consoleCss 199. Three deliberate breaks of No, each red and put back: no account lock, the lock after ending sign-ins, the
  push addresses kept.
- **Walked** (`apps/api/.cost/sign-in-passes/walk.mts`, untracked; headless Edge, 3000, 5183): five permission changes, one
  email at once and four held; the worker's one summary to each owner; its page at 1366 and on a phone in both looks, no
  sideways scroll; No signs the person out (0 live sign-ins). Found and fixed there: "10:40 pm to 10:40 pm" for a run inside
  one minute. The summary email as pictures.
- **Cost:** not a list of people. A summary reads its first ten changes and one count; a change's alert adds one look-up on
  a new index. Not measured.
- **Re-check** (the same two terminals, 7f2567636 to aca95aacc): every finding closed, nothing Critical or High open;
  four Lows, fixed with no further re-check (7e071bfb6, tests red first in ae77fcfe4). A summary lists the first change
  of each kind before any repeat (ten repeats had pushed a member list's download out of it). The staff changes' limit
  is taken once the person may change that business's staff, counted a business at a time at an address; every press,
  refused ones too, counts against the person alone, 600 an hour. The refresh's lock on a No still open has its own
  test (red with the lock removed: the browser known again); the race tests let go once the request waits on the held
  lock (`test/heldLock.ts`), not after 300 ms; the refused-owner test waits for Ben's refused try. ownerAlerts 12,
  signInAlerts 19, sharedComputer 13, orgs.routes 157 of 157 (its clean-up past 10 s again); tsc and eslint 0.
- **Merged** 2026-12-06 (PR #756), on Kd's *"merge"*, once GitHub's checks were green; ROADMAP Stage 4 item 28.
