# 2026-12-06 · An email when an account signs in on a new browser or phone (the web folder; branch `new-sign-in-alert`)

- **Why:** the owner alerts job left it open: somebody using a person's account was found only by what they changed. Plan
  `reviews/new-sign-in-alert-PLAN.md`, Kd: *"go"*, the words to be the industry's own (`rulings/2026-12-06-new-sign-in-alert.md`).
  **Risky** (sign-in, sends data out). One migration (`0267_sign_in_alerts`), no package, no money.
- **Worst thing, first test** (`apps/api/test/signInAlerts.test.ts`, committed red before the code in 3a7c13d52): a
  stranger's sign-in emails the account's owner and nobody else; the same browser again, a new account's first sign-in and
  another person's browser send nothing; No signs the account out everywhere and keeps its own browsers known.
- **Built:** server: a `knownBrowser` cookie (64 random characters, only its SHA-256 kept, 400 days) on the website's code and
  Google sign-ins and its refresh; `known_browsers` and `sign_in_alerts`, the alert written in the sign-in's own transaction
  under the account's row lock (at most 10 a day); the email sent once the reply has gone, the worker
  (`auth.sign_in_alerts`, every 5 minutes) sending the rest, 10 tries, deleting alerts after 30 days and browsers after 400;
  `/v1/sign-in-alert/read` and `/stop` (the link's own HMAC token, its hash kept, 7 days). Website: `/sign-in-alert`, "Was
  this you?", in the third look. Privacy policy 3.2, 13.1 and the cookie list (dated 2026-12-06); deletion takes both
  tables; neither is in the export. The code email before a Square change says "account", not "profile".
- **Verified:** api and shared tsc 0, eslint 0; web eslint 0 on the changed files. api, one file at a time:
  signInAlerts 11, signInAlerts.unit + legal.unit + legalFactsKept 51, auth.code 24, auth.google 9, auth.googlePhone 24,
  auth.phone 27, auth.routes 23, sharedComputer 11, ownerAlerts 8, privacy.purge 37, privacy.export 12, db.migration 55. web:
  signInAlert 10, ownerAlert 13, authApi 13, consoleCss 199. Three deliberate breaks, each red and put back: the
  known check not limited to the account, Google passing no browser, No forgetting every browser.
- **Walked** (`apps/api/.cost/new-sign-in-alert/walk.mjs`, untracked; headless Edge, 3000, 5183): a new account's first
  browser and its second sign-in send nothing; Firefox on Linux sends one email with its device, and again after a sign-out
  nothing; the link opened signed out changes nothing and leaves no token in the address bar; Yes changes nothing; No signs
  every sign-in out, keeps her laptop known; Sign in opens the sign-in page; the link again says when, with no button; a
  phone at 390 in both looks; past 7 days shows nothing of the sign-in. The email shown as pictures, laptop and phone.
- **Cost** (`apps/api/.cost/new-sign-in-alert/cost.ts`, 4,000 accounts with 3 browsers and two months of alerts, one with
  500 browsers, on mains): a sign-in on a new browser adds 16.0 ms, thread busy 4.1 ms (500 browsers 7.0), longest block
  13.5 ms; the send after the reply 13.2 ms, busy 5.5; a worker run of 50 emails and 20,005 old rows deleted 487 ms, busy
  266 ms in the worker's own process, longest block 13.8 ms.
- **Kd's click-through** (his own Chrome and an incognito window, on this folder's servers): one email for the new browser,
  its page, Yes, No signing every sign-in out, his own Chrome again sending nothing. Nothing to fix.
- **Round one** (`reviews/new-sign-in-alert-2-findings.md`): 2 High, 5 Low, 4 weak tests, all fixed, each test red first.
  H1, No took only the alert's row, so a refresh part-way through kept the stranger a live token: it takes the account's
  row first now, as every other ending of sign-ins does (race test). H2, a phone sign-in was told "a device you haven't
  used before": "in the KWAZO app" now. One row for the phone, not one a sign-in; the alert keeps the address it was
  signed in with and goes there; "on iOS"; learning a browser cannot fail a refresh; a try that raises counts toward
  ten. Three breaks of the weak tests, each red: no push delete, the cookie on "/", the request's retry never set. Then
  signInAlerts 15, signInAlerts.unit 20, legal 31, legalFactsKept 3, signInAlert page 10, db.migration 55, auth.phone 27,
  auth.googlePhone 24, privacy.purge 37. The policy's 3.2 and 13.1 name the app and the address the email goes to.
- **Re-check** (`reviews/new-sign-in-alert-4-verdict.md`): every finding closed, nothing Critical or High open; the reviewer's
  own race against the fixed No ended the refresh's new token (round one: left live). Nothing broken by a fix.
- **Open:** the two extra passes over sign-in (owner alerts, shared computer and this job), once, before anybody uses them.
  The phone app sends no key yet, so every phone sign-in after the first emails: ROADMAP Stage 5 item 12f.
- **Merged** 2026-12-06, PR #753, on Kd's "merge". ROADMAP's line as it stood: **An email when an account signs in on a new browser or phone** (Kd, 2026-12-06, `rulings/2026-12-06-new-sign-in-alert.md`): whoever signs in where their account has never been is emailed at once, as the industry's new sign-in alerts are, with one button whose page signs the account out everywhere. The web folder. Risky.
- **Next in this folder:** the job Kd names.
