# Handoff · 2026-12-09 · what a business pays: the plan for its jobs (feature folder 1; a planning terminal; branch `business-prices-plan`)

Kd's decisions: `rulings/2026-12-09-business-prices-plan.md`. No code, no test, no package. Planned on Fable 5.2 at high (the rulebook names max for a planning terminal; Kd's setting).

- **Why:** Kd asked whether food scans are the app's main cost, then whether a small business is charged fairly, then what India can pay. The answers became decisions: two smaller dollar sizes, a rupee list of India's own with 3 scans a day, a pack of extra scans, and the server's move to Hetzner.
- **Done:** the rulings file; ROADMAP's Stage 3 item 4 (4a to 4d), Stage 4 item 30 and Stage 5 item 21i; RULINGS 2026-09-22, 2026-09-24 and 2026-09-29 marked in place.
- **Measured, with commands, that day:** a scan $0.000176 (2026-10-31). The whole app's fixed bills about $43 a month today (server about $22 on AWS's credit to 2027-05-09, Resend Pro $20 from the first paying business, the domain $11.17 a year), about $31 on Hetzner (its price read by web search only, €5.49 to €8.49 for a CX33, the sites disagreeing: read Hetzner's own page in item 30's plan). Worst case left, dollars at 7 scans a day and Paddle's 5 % + 50¢: $33.15 · $50.30 · $65.61 · $102.02 · $150.04 · $207.56 · $284.08 for 50 to 2,000, and $27.61 · $39.22 · $43.43 · $46.58 · $39.16 · $41.24 · $62.32 at four times the scan price. Rupees at 3 a day: in the rulings file.
- **As it is on `master` today** (read, not run): `apps/api/src/db/seed.ts` holds `GYM_BANDS`, five sizes, each a dollar row and a rupee row (`org_b1_us_m` … `org_b5_in_m`) sharing one `gymMemberEntitlements` (7 scans a day); a row carries its `paddle_price_id` or `razorpay_plan_id`, made by `apps/api/tools/paddle-prices.ts` and `razorpay-plans.ts`. A trial takes "the smallest size with a trial" and holds `min(its limit, GYM_TRIAL_MEMBERS)`, 100 since 2026-09-30 (`orgs/repo.ts` `startGymTrial`, `billing/repo.ts` `freeTrialSeatCap`). Every list of sizes is read by currency, `active = true`, in order of the member limit (`listOrgPlansForCurrency`, `smallestFittingPlan`). The console's Change size (`PlanChoiceDialog.jsx`, `billingView.js`) draws what the server sends. No public page shows a price. `legal.ts` names no price.
- **Next:** 4a in feature folder 1 (Kd: *"in this folder is fine"*), started by name, then 4b, 4c and 4d; this folder's `FOLDER.md` says so. 21i waits for 21e-i, 21e-ii and 4b. Item 30 waits for both stores.
- **Open, not this plan's:** the three things offered and not answered (the rulings file's last line). A monthly budget limit in the OpenAI account, offered twice, costs nothing and is Kd's own few clicks. Stage 4 item 22 (the scanner's daily ceiling) matters more at India's prices: before the first Indian business pays.

## The plan

Every job below is **Risky** (money, or everyone's data) and is planned for **Opus 5.5 at xhigh**. Each changes its own part of the spec (Part 5 §1.2's table, Part 6 §7).

### 4a · Two smaller sizes in dollars

- **Seen:** Change size lists seven sizes, from "Up to 50 members · $39" up. A new business's trial still says 100 members.
- **Worst thing:** a new business's free trial stops at 50 members, since the trial takes the smallest size. First test: a business made today lets its 100th member in and refuses its 101st, on both currencies.
- **Must not miss:**
  - The trial's size becomes "the smallest size that holds the trial's own member limit", as a query, in `startGymTrial` and `freeTrialSeatCap` together; the three deliberate breaks are on this rule.
  - The new rows take new codes. `org_b1` to `org_b5` are never renumbered: Paddle's prices and every subscription hang off them.
  - A table test over every size and both edges of each (0, 50, 51, 100, 101, 200, 201 members; trialing and paying; a bigger size, a smaller one, the smallest that fits), before review.
  - **A guard test over the seed's own rows:** every active business size leaves money when every member uses every scan every day of 30, at four times the measured scan price, after the provider's fee. The measured price, the fee and their dates are named in the test. Whoever lowers a price or raises a limit meets a red test first.
  - `tools/paddle-prices.ts` against Paddle's test account makes the two prices; subscribe, a bigger size and a smaller size are run there, not only read. The live account's two prices are made the day it is used (`RUNBOOK/cutover.md` gets the line).
  - The walk: a business made that day, Overview to Plan, Change size, every button, at 1366×768.

### 4b · India's own price list

- **Seen:** an Indian business's Change size lists five sizes, ₹799 to ₹6,499. At 1,000 members the page says more than 1,000 is by arrangement, with a Contact us button. Its members read "3 photo scans a day".
- **Worst thing:** an Indian business is charged an amount that is not on the list (the old ₹7,500), a member of a dollar business is cut to 3, or a business outside India pays ₹1,499 for what costs $79. First tests: the amount Razorpay's test account is asked for, for each size; a dollar business's member still has 7; Razorpay's international test card starts no rupee plan.
- **Must not miss:**
  - **New rows, never new prices on the old rows.** Razorpay's plans cannot be changed, and a subscription on an old row would go on charging ₹7,500 under a row that says ₹1,499. The five old rupee rows are switched off as the retired ones are, never deleted.
  - A business on a free trial under an old rupee row is moved to the new list's trial row by a step that is safe to run twice. A paying test subscription stays on its old row until it changes size or ends; its Change size offers the new list only, and a smaller size waiting on an old row is settled in the plan.
  - The 3 scans live on the rupee rows' own member entitlements, so the server decides. Every place that says the number reads it from the server (`invitations.ts`, the food screen's "left today"): tested at 3. Say how long the kept answer in Redis takes to change for somebody already signed in.
  - The top of India's list is 1,000: the join that finds it full, the smallest-that-fits rule when nothing fits, and the emails about sizes each say Contact us with its button, never a sentence that needs another page.
  - **The rupee list is paid only from India.** Read in Razorpay's documents how a payment says its card is foreign and prove it on the test account before relying on it. A foreign card starts no plan and takes no money that is not given back; the page says why in one sentence, with a button to change the country. The same check when a card is changed (1d-ii) and when a size changes (1d-iii). UPI and a bank mandate are Indian already. A table test over an Indian card, a foreign card, UPI, a mandate and a reply that does not say.
  - `tools/razorpay-plans.ts` on the test account makes five plans; subscribe, bigger and smaller are run there with real windows.
  - The guard test takes the rupee rows: Razorpay's card fee (2.9 % and GST on it) and the rate, named with their dates. Up to 200 has ₹98 to spare at four times: a weaker rupee is the first thing that eats it.
  - Every rupee size is now under Razorpay's ₹15,000 a debit, so 1d-iv (UPI AutoPay) no longer needs a bank mandate for the big sizes: its line is put right.
  - No new data about a person: `legal.ts` is read again and left.

### 4c · The two extra passes over 4a and 4b

Each in a fresh terminal of its own, before a business pays on the new list.

### 4d · The country already filled in (a screen job, Opus 5.5 at high, no review)

- **Seen:** making a business, the Country box already reads the owner's country; the line under it still says it decides the currency. Touches nobody: it changes no business that exists.
- **Must not miss:** worked out from the browser's time zone (`detectTimezone` is already in `consoleView.js`) against the countries we serve, one small table tested with real zone names from outside the code, including zones of countries not on the list; a zone that matches none leaves "Choose a country" as today. No IP lookup, no GPS, nothing sent or kept: `legal.ts` is left. Never a hidden choice: the owner sees the box and can change it, and Settings' Country is not touched. The walk: a new business from sign-up, with the laptop's zone set to India, the United States and one we do not serve.

### 21i · Extra photo scans (100 for ₹49), after 21e-i, 21e-ii and 4b

- **Seen:** when the day's 3 scans are used, a box under the scan button: "100 more scans · ₹49", Buy, Not now. After buying, the count of extra scans left shows where today's count does.
- **Worst thing:** a person pays ₹49 and gets no scans, or one message from the store read twice gives 200. First tests: the same purchase told three times adds 100 once; a purchase told before the person's phone asks is still there.
- **Must not miss:**
  - **A ledger, never a bare number:** a row for each pack bought (+100, unique on the store's own purchase id), each scan used (−1) and each refund; what is left is their sum.
  - A scan takes from the day's own 3 first, then the pack, in one statement with the day's count: two scans sent at once cannot spend one extra scan twice, and a photo the app cannot read gives it back, as today.
  - The server holds 15 a day for everybody and decides who is offered a pack (a member of a business on the rupee list). The phone only shows.
  - A refund takes back what is unused and never takes the count below nothing.
  - The store's message comes through 21e-i's reader (RevenueCat's one-time purchases); the pack is sold in India only, at ₹49, on Google Play. The App Store's is 41l's.
  - `legal.ts` and Play's Data safety form: a purchase is kept. A migration (one).
  - **For Kd in its plan:** whether a person in India with no business can buy it; whether a pack ever runs out (the terminal's: never).
  - Its sum: 100 scans cost us ₹1.67 (₹6.68 at four times); about ₹34 of the ₹49 reaches us, an estimate until Google's Indian tax is read in the plan.
- **Split:** 21i-i the server, 21i-ii the phone. Its two extra passes ride 21e-v if that has not run, else run alone.

### Stage 4 item 30 · The server moves to Hetzner

- **When:** once KWAZO is live on Google Play and the App Store, before any business is approached.
- **Worst thing:** somebody's data lost or left behind in the move. First: a restore of the newest backup onto the new server, counted against the old one table by table, before anything points at it.
- **Must not miss:** Stage 4 item 2 (the restore drill) first; the region put to Kd with numbers (2026-10-27's advice was US East with the database beside it, never ruled); the machine and its price read on Hetzner's own page that day; secrets moved by hand, never through a file in git; the old server kept, switched off for sign-ins, until the new one has run a week (the terminal's own); the worker's day-14 purge and the nightly food lists seen running there; `RUNBOOK/cutover.md` followed and corrected.

- ROADMAP lines as first written: none replaced; items 4, 30 and 21i are new.
