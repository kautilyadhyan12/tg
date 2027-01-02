<!--
Part 5 — Billing & Entitlements
Extracted from aihomegym.pdf (pdftotext). Hard line-wraps and occasional
table/DDL wrapping are extraction artifacts, not content changes. When an
exact value (price, threshold, SQL) looks garbled, verify against the PDF.
This file is spec — BINDING. Do not modify; record deviations in DECISIONS.md.
-->

# Part 5 — Billing & Entitlements: Full Specification

**Prerequisites:** Architecture v1 (§9 plans, §10 payments doctrine) ·
Part 3 (§4.2 banner machine, §4.6 Billing screen, §6.3 worldwide) · Part 4
(§3.3 DDL, one-live-sub index, entitlements canon, §4.1 resolver).
**Scope:** final price books · provider adapters and their webhook state
machines · checkout, trial, pilot-code, plan-change, dunning,
cancel/refund flows · entitlement propagation · invoicing & tax hooks ·
abuse safeguards · the test matrix that makes money code boring.

**AMENDED 2026-09-22 (RULINGS that day, "What people pay US"; Part 5 of Kd's
planning document).** Where this Part differs, RULINGS wins: ONE gym price list for
every country, a month — up to 200 members $79 · up to 500 $129 · up to 1,000 $199 ·
up to 1,500 $279 · up to 2,100 $379 · above that, contact us — and the INR book and
the ₹449 individual price are gone; an individual pays $10 everywhere and has NO
trial: a free app with limits and THREE photo scans a month (15 a day on the $10 plan, Kd 2026-10-31); a gym's trial is 15 days, no
card, capped at 200 members; a gym member scans 7 times a day; Paddle sells for us
(5 % + 50¢ a payment, its page that day), gyms in the browser only; an individual
buying inside the phone app pays through Apple or Google. Money between a member and
their GYM is not this Part's: it is Part 3 §14.

**AMENDED 2026-12-16 (Kd, `rulings/2026-12-16-4a-i.md`; ROADMAP Stage 3 4a-i).** A
business's free trial is 15 days (10 since 2026-09-23), lets in up to the biggest size
of the business's own price list (2,000 today; 100 since 2026-09-30, 200 before), and
gives each member 5 photo scans for the whole trial, not a day; the plan's own number a
day starts with the plan (paying during the trial starts it at once). A business bigger
than the biggest size writes to us. A trial already running keeps what it began with.

**AMENDED 2026-12-16 (Kd, `rulings/2026-12-09-business-prices-plan.md`; ROADMAP Stage 3
4a-ii).** Two smaller sizes on the dollar list, under 200 members: up to 50 members $39 and
up to 100 $59 a month (`org_s50_us_m`, `org_s100_us_m`; the five bands keep their codes).
No size at 150. India's own list is 4b's. Every size must still leave money if every member
uses every scan every day of a 30-day month at four times the measured scan price, after the
payment company's fee and a twentieth of the app's fixed bills
(`apps/api/test/priceList.unit.test.ts`). A size is checked against the members when
Subscribe is pressed and again when the payment lands: during the free trial people may
join meanwhile, and a payment that lands with more members than its size holds is cancelled
and refunded in full, the business keeping what it had, and the owner told both numbers.

**AMENDED 2026-12-16 (Kd, `rulings/2026-12-09-business-prices-plan.md`; ROADMAP Stage 3
4b-i).** India has its own list, paid through Razorpay, with no GST until Kd is registered
(then on top): up to 50 members ₹799 · up to 100 ₹1,099 · up to 200 ₹1,499 · up to 500
₹3,499 · up to 1,000 ₹6,499 a month (`org_s50_in_m` to `org_s1000_in_m`); more than 1,000
writes to us, and the Change size box and a full business's banner say so with the address.
Each member of a business on it has 3 photo scans a day (7 on the dollar list), and a free
trial there holds up to 1,000. The 2026-09-23 rupee list (`org_b1_in_m` to `org_b5_in_m`,
₹7,500 to ₹36,500) is switched off, never deleted and never repriced: Razorpay's plans cannot
be changed. A business paying on one of its rows keeps that row, its price and its members'
7 a day until it changes size or its plan ends, and is offered India's list alone; a free
trial begun on one finishes as it began, and its members are told the list's 3 a day that
start with its plan. Every rupee size is under Razorpay's ₹15,000 a debit for cards and UPI.

**AMENDED 2026-12-17 (Kd, `rulings/2026-12-09-business-prices-plan.md` and `rulings/2026-12-17-4b-ii.md`; ROADMAP
Stage 3 4b-ii).** India's list is paid only from India: a Visa, Mastercard or RuPay card from an Indian bank, UPI, or an
Indian bank account. Two locks. (1) Razorpay's own setting "International payments" stays off on our account: its window
then refuses a card from a bank outside India at Subscribe, at the ₹5 card check and at a changed card, and takes nothing
(tried on the test account, 2026-12-17; `payment.failed`, reason `international_transaction_not_allowed`). The console says
why and what to use, under the size that was pressed or beside Confirm. (2) Our server reads where the newest payment
came from before it places a plan that has taken money (the payment's `international` and its card's, never the card's
`issuer`): one from outside India is set aside, cancelled and refunded (`cancel_reason` `foreign_card`, sync state
`foreign_card`), and a bigger size paid so leaves the business on its size. A business that has paid never waits on
Razorpay's word: a payment Razorpay answers about without saying starts the plan at once, one it does not answer about starts
it about ten minutes after it was paid, and either is reported to us. A plan that took money and was ended at Razorpay before it was
ever the business's is refunded, whoever paid it. On a plan already the business's, a month paid from outside India is
reported to us, its money kept and the plan left running; so is the first payment of a new owner's next plan and of a smaller
size, which are placed before they take anything.

**AMENDED 2026-12-17 (the two extra passes over this price list; ROADMAP Stage 3 4c, `rulings/2026-12-17-4c.md`).**
- A size is checked against the members when ANY new plan lands, a new owner's next plan included (4b-vi): its window stays
  payable for up to a month while the old plan's bigger size lets people in. Too many, and it is cancelled, nothing having been
  charged; the old plan stays, and the owner is told the two numbers counted at that moment.
- A payment set aside is not finished until as many paid bills name their payment as Razorpay says it took, so every refund
  is written down; after most of a day without that, we are told to give it back by hand.
- A business with a plan whose payment is overdue past its grace starts no free trial: it is told to pay, as Subscribe says. Where
  one is already beside it, paying the old bill opens the plan again and ends the trial.
- One business's payment message that fails is put off and reported to us by itself; the minute's other messages go on.
- A business that changes country on its free trial moves to that country's price list at once: the trial's limit and the scans its
  members are told of are the new list's; its days and its scans used stay. Nobody already in is removed.
- A payment set aside (`duplicate`, `too_many_members`, `foreign_card`) was never the business's plan: it holds neither its
  country nor another business's payment page.

## 0. Doctrine & schema addenda

**The one rule everything obeys (v1 §10, made operational):** a webhook is
a *doorbell*, never a *messenger*. On receipt: verify signature → dedupe
on `webhook_events(provider,event_id)` → ack 200 immediately → worker
**fetches the authoritative object from the provider API** → reconciles
local state through the §3 machine. Out-of-order delivery, duplicates, and
replay attacks all become non-events, because we never apply a webhook's
*payload* — only its *pointer*. The only exception is RevenueCat, whose
webhook body is itself the normalized truth feed (that is RC's product);
its adapter still dedupes and still treats the RC REST API as tiebreaker.

**Part 4 addendum A (small DDL deltas this part requires; fold into
migration `0002_billing`):**
```sql
ALTER TABLE subscriptions
 ADD COLUMN pending_plan_id uuid REFERENCES plans(id),    -- scheduled
downgrades / interval switches (§7)
 ADD COLUMN plan_change_at timestamptz,
 DROP CONSTRAINT subscriptions_provider_check,
 ADD CONSTRAINT subscriptions_provider_check CHECK (provider IN
('none','pilot','razorpay','stripe','revenuecat'));
 -- 'none' = card-less self-serve trial (§6.1); 'pilot' = hand-sold
extended trial (§6.2)
ALTER TABLE invoices ADD COLUMN tax_minor int NOT NULL DEFAULT 0, ADD
COLUMN invoice_no text UNIQUE;
CREATE TABLE billing_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_type text NOT NULL CHECK (owner_type IN ('user','gym')), owner_id
uuid NOT NULL,
 legal_name text, gstin text, address jsonb, country text NOT NULL,
billing_email citext,
 UNIQUE (owner_type, owner_id)
);
CREATE TABLE invoice_counters ( fy text PRIMARY KEY, next int NOT NULL );
-- sequential numbering per Indian FY (§11)
CREATE TABLE pilot_codes (
 code text PRIMARY KEY, plan_id uuid NOT NULL REFERENCES plans(id),
 trial_days smallint NOT NULL, max_redemptions int NOT NULL DEFAULT 1,
redeemed int NOT NULL DEFAULT 0,
 org_types text[], expires_at timestamptz, created_by uuid, note text
);

```

---

## 1. Pricing ratification (the final price books; all values are `plans`
seed rows — changing any is a data edit)

### 1.1 Consumer

| Plan | India (Razorpay) | International (Stripe) | Mobile (IAP via
RevenueCat) |
|---|---|---|---|
| Free | ₹0 — permanent (v1 §9.1 unchanged) | $0 | $0 |
| Pro monthly | **₹149/mo** | **$3.99/mo** | nearest store tier to web
price |
| Pro annual | **₹999/yr** (44% off — the anchor) | **$29.99/yr** |
nearest store tier |

IAP notes: enroll in **Apple's Small Business Program and Google's 15%
tier** before launch (both cut commission 30→15% at your scale — this is
free margin, application takes days); store price tiers may drift a few
percent from web — accept it, never advertise cross-channel price
matching. One RevenueCat entitlement id: `pro`.

### 1.2 Organizations — ratified, including Micro

**Retired (switched off, never deleted).** The six codes below sell nothing; a business's
price list is the amendments at the top of this Part (2026-09-22, and 2026-12-16's $39 for
50 members, $59 for 100 and India's own list) and RULINGS, read from `apps/api/src/db/seed.ts`.

| Plan code | Seats | India /mo | Intl /mo | Annual (both books) |
org_types |
|---|---|---|---|---|---|
| `org_micro` | ≤ 25 | **₹999** | **$19** | ×10 (2 months free) |
`{gym,studio}` |
| `org_micro_clinic` | ≤ 25 | **₹1,499** | **$29** | ×10 | `{clinic}` |
| `org_starter` | ≤ 100 | ₹1,499 | $39 | ×10 | all |
| `org_standard` | ≤ 150 | ₹1,999 | $59 | ×10 | all |
| `org_growth` | ≤ 400 | ₹3,499 | $99 | ×10 | all |
| `org_scale` | 400+ | ₹4,999 → custom | $149 → custom | ×10 | all |

**Micro rationale (closing Part 3's open item):** a ≤25-seat org's
worst-month metered cost is ~₹150–250 under the v1 §9.3 quotas → ₹999 nets
~₹750+, and it converts the 10–40-client PT studio that ₹1,499 would lose.

**Clinic Micro carries a ₹500 premium** because the segment carries real
extra weight — consent flow, elevated privacy posture, the Phase-2
adherence reporting it's buying into — and because clinicians anchor on
per-client value (₹60/client/mo is trivial against their session fees).
Larger clinics are rare enough that they take the standard ladder until
one asks for custom. **Annual org = 10× monthly**, offered from Starter up
and on Micro too (cash-flow + churn armor; the console upsells it at first
renewal). Currency book selection: `gyms.currency_display`/billing country
picks INR vs USD book; consumer book picked by payment country (provider
truth) with an IP/locale-based *display* default and a manual switcher
pre-checkout.

---

## 2. Provider topology (who owns what — no overlaps, no gaps)

| Surface | Provider | Instrument | Why |
|---|---|---|---|
| Consumer web, India | Razorpay Subscriptions | UPI Autopay preferred,
cards | you already run Razorpay (travels app); UPI Autopay is how India
actually subscribes |
| Consumer web, intl | Stripe Billing (Checkout + Customer Portal) | cards
| least-code path; portal offloads card-update/cancel UI |
| Consumer mobile | RevenueCat over Apple/Google IAP | store billing |
store rules require IAP for consumer digital subs (v1 §10) |
| Orgs, India | Razorpay Subscriptions (console web only) | UPI Autopay /
e-mandate / cards | B2B stays outside app stores entirely — zero
commission |
| Orgs, intl | Stripe Billing | cards | |
| Hand-sold pilots | internal (`provider='pilot'`) | none | §6.2 |

Merchant of record: you. Cross-provider invariants: **entitlements are
read only from our `subscriptions` table** (v1 §10, restated because it is
the whole design); Part 4's `subs_one_live_uq` makes a second live
subscription per owner *unrepresentable* — the §5 flows below are written
so every path respects it (mobile paywall hides IAP when a web sub is
live, and vice versa, §5.4).

---

## 3. The canonical subscription state machine (provider-agnostic; every
adapter compiles into these events)

**States** (Part 4 CHECK, unchanged): `trialing → active ⇄ past_due →
expired`, plus `canceled` (terminal-at-period-end) and direct `trialing →
expired` (card-less trial lapse).

**Normalized events → transitions → side-effects** (side-effect columns: E
= entitlement cache bust, N = notification per Part 3 §5.3 / v1 §15, A =
analytics per v1 §16, B = Part 3 §4.2 banner recomputes automatically from
state):

| Event (emitted by adapters or sweeps) | From → To | Side-effects |
|---|---|---|
| `TRIAL_STARTED` | ∅ → trialing | E · A `org_trial_started` · schedule
D-5/D-1 N |
| `PAYMENT_METHOD_ATTACHED` | trialing (provider none→rzp/stripe) | N
"you're set — first charge {date}" |
| `ACTIVATED` (first successful charge) | trialing/expired → active | E ·
invoice row · N receipt · A `subscribe_activated` |
| `RENEWED` (periodic charge ok) | active/past_due → active | invoice ·
`current_period_end` advance · E if was past_due |
| `PAYMENT_FAILED` | active → past_due | E (grace still grants, Part 4
§4.1) · N day-0 of dunning (§8) |
| `GRACE_EXPIRED` (sweep, day 5) | past_due → expired | E (degrade) · N ·
A `churned{reason:payment}` |
| `TRIAL_LAPSED` (sweep) | trialing → expired | E · Part 3 §4.2 read-only
path · A |
| `CANCEL_REQUESTED` | active → canceled (`cancel_at_period_end=true`) | N
confirm + paid-through date · A + reason survey |
| `PERIOD_ENDED` (sweep or provider) | canceled → expired | E · win-back N
(member-side prompts per v1 §8) |
| `UNCANCELED` | canceled → active | E · N |
| `PLAN_CHANGE_APPLIED` | any live (plan_id swap) | E · invoice
(proration, §7) · A |
| `REFUND_FULL_FIRST` | active → expired | invoice refunded · E · A |

Two sweeps own time-based edges (BullMQ repeatable, idempotent,
fake-clock-testable): the **grace sweep** (`past_due` older than 5 days →
`GRACE_EXPIRED`) and the **expiry sweep** (`trialing` past `trial_ends_at`

with `provider='none'|'pilot'` → `TRIAL_LAPSED`; `canceled` past
`current_period_end` → `PERIOD_ENDED`; also fires `pending_plan_id`
applications, §7). Every transition writes `audit_log`; illegal
transitions (e.g., `RENEWED` on `expired`) log + alert instead of applying
— that alert firing means an adapter bug, and it will be the first you
hear of it rather than a customer.
---

## 4. Provider adapters (each ≤ ~200 lines of mapping code; the state
machine does the thinking)

Adapter contract: `verifySignature(req) → dedupe → ack → enqueue{provider,
event_id, pointer}` then worker: `fetchAuthoritative(pointer) → normalize
→ apply(§3 event)`. Event names below are the current documented sets —
**the adapter is the only file that knows them**, so provider renames are
a one-file fix; verify against live docs at implementation.

### 4.1 Razorpay (consumer IN + orgs IN)

| Razorpay event | Normalized |
|---|---|
| `subscription.authenticated` | `PAYMENT_METHOD_ATTACHED` (mandate
approved) |
| `subscription.activated` / first `subscription.charged` | `ACTIVATED` |
| `subscription.charged` (subsequent) | `RENEWED` |
| `payment.failed` (sub context) / `subscription.pending` |
`PAYMENT_FAILED` |
| `subscription.halted` | ensure past_due (dunning continues; halted ≠
dead) |
| `subscription.cancelled` | `CANCEL_REQUESTED` (if user-initiated at
provider) or reconcile |
| `subscription.completed` | `PERIOD_ENDED` (fixed-count subs — we don't
use, reconcile only) |
| `refund.processed` | `REFUND_*` per §9 |

Mechanics: subscriptions created server-side against a Razorpay Plan
mirroring our `plans` row (mapping table in config, asserted at boot — a
mismatch fails deploy, not a customer); **UPI Autopay mandate** collected
via hosted checkout; card-less trials attach later with `start_at =
trial_ends_at` so the mandate charges only when the trial converts (§6.1).

Signature: `X-Razorpay-Signature` HMAC-SHA256 over raw body with the
webhook secret — verified before parsing, constant-time compare.

### 4.2 Stripe (consumer intl + orgs intl)

`checkout.session.completed` → attach/ACTIVATE per mode · `invoice.paid` →
`RENEWED`/`ACTIVATED` · `invoice.payment_failed` → `PAYMENT_FAILED` ·
`customer.subscription.updated` → reconcile (plan/interval/cancel flags) ·
`customer.subscription.deleted` → `PERIOD_ENDED`. Use **Stripe Checkout**
for purchase and **Customer Portal** for
card-update/cancel/interval-switch (portal configured to allow only our
plan set) — two redirects replace four screens of PCI-adjacent UI. Stripe
Smart Retries configured to 3 attempts over 5 days so provider dunning and
our §8 timeline coincide. Signature: `Stripe-Signature` with tolerance
window; raw-body route (no JSON middleware before verify — classic
footgun, flagged here so it never happens).

### 4.3 RevenueCat (consumer mobile)

`INITIAL_PURCHASE` → `ACTIVATED` · `RENEWAL` → `RENEWED` · `BILLING_ISSUE`
→ `PAYMENT_FAILED` (store grace ≈ our past_due; expiry date from RC is
authoritative) · `CANCELLATION` → `CANCEL_REQUESTED` (auto-renew off;
access continues) · `UNCANCELLATION` → `UNCANCELED` · `EXPIRATION` →
`PERIOD_ENDED`/`GRACE_EXPIRED` · `PRODUCT_CHANGE` → `PLAN_CHANGE_APPLIED`
· `TRANSFER` → move `provider_ref` between our users (RC app-user-id = the
person's store id, a random uuid made for RevenueCat alone since 21e-v, never
their user uuid — set at login, never anonymous, which is what makes
restore-purchases and transfers deterministic). Store receipts, prices,
and proration are the stores' problem; we mirror state and never compute
money for IAP.

**As built (ROADMAP Stage 5 21e-i, 2026-12-11; `apps/api/src/modules/storePlans`).**
The mapping above is not read event by event: RevenueCat's own advice is
to call `GET /v1/subscribers/{app_user_id}` after any webhook, so every
event, whatever its type, only names people, and the worker asks
RevenueCat for each one's record and mirrors it. The webhook checks
RevenueCat's HMAC (`X-RevenueCat-Webhook-Signature: t=…,v1=…` over
`<t>.<raw body>`, five minutes either way), keeps the event once by its id
(`webhook_events`, provider `revenuecat`, only the type and our people),
answers 200, and drops the dashboard's `TEST` and anything naming nobody of
ours (since 21e-v an id of ours is a person's store id exactly as Postgres writes it). The
record is read through entitlement `pro`: its product is
`kwazo_pro:monthly` (`pro_us_m`, $7.99, ₹199 in India) or `kwazo_pro:yearly` (`pro_us_y`,
$69.99, ₹1,499 in India); a plan given in RevenueCat's dashboard (`rc_promo_…`) counts as no purchase (14c); any other
product, or a plan with no end, changes nothing and is logged as an error.
The plan ends at the store's date, or at the end of the store's grace
while a payment is retried (`past_due`); a refund ends it at once; a cancel
keeps it to its date (`cancel_at_period_end`). One row a person:
`owner_type` 'user', `provider` 'revenuecat', `provider_ref` the RevenueCat
record it comes from (its `original_app_user_id`), unique, so one record is
one person's. Whose a record is: a record first known by one of our ids is
that person's (an id RevenueCat holds as an alias of it gets nothing); any
other record, first known by RevenueCat's anonymous id because the phone used
RevenueCat before sign-in, is the first of our people it was read for: the
buyer a purchase's message names (`INITIAL_PURCHASE`, `NON_RENEWING_PURCHASE`,
its `app_user_id`) at once, anybody else only ten minutes after the message.
Written under the record's lock, then the person's, an older answer never
over a newer one (`provider_updated_at` holds RevenueCat's
`request_date_ms`). A transfer is two people's records read again. A live row past its end by an
hour with no newer answer is asked about again by itself. The gym plans'
2-day grace never touches these rows. Store testers' purchases (sandbox)
grant the plan; nothing on our side counts them as money.

**As built (ROADMAP Stage 5 21i-i, 2026-12-15; `apps/api/src/modules/scanPacks`): extra photo scans.**
Paid once (Kd, 2026-12-09 and 2026-12-15, `rulings/2026-12-15-21i-i.md`); what is sold, for how much and to whom is
21l's, below (as first built: 100 for ₹49, to a member of a business on India's price list alone). Read
from the same RevenueCat record, in the same locked step as the plan above, from `non_subscriptions`: each
purchase from Google Play or the App Store gives its product's scans once, by RevenueCat's own purchase id
(`scan_packs`, unique); the Test Store and a plan given in RevenueCat's dashboard give none; a purchase that does not parse gives
nothing, lets none be taken back (21l), and never stops the plan being read. A purchase gone from a newer answer than the one that gave it
is refunded: it takes back what that pack has unused, packs spent oldest first, so a refund never reaches
another pack's scans; one back in a newer answer is given back. That RevenueCat takes a refunded purchase out
of the list, and keeps a consumed one in it, is UNVERIFIED (its documents do not say): 21i-iii proves both with
a licence tester's real purchase on release day, before any tester can buy. Whose a record is follows the plan's rule,
a pack holding a record as a plan does. Spending (`quotas/service.ts`): once the day's own scans are used,
one extra scan, with its own row beside the scan's `metered_uses` row (`scan_pack_uses`), under the person's
lock, never past 15 scans in a day (UTC, as the scan counter's day); a failed scan gives it back with its
use. `GET /v1/nutrition/scan-packs` answers `offered`, `onSale` (21l), `left`, `usableToday`, `mostADay`. Kept after an
account is removed for good, as a purchase's record; the uses are deleted with it; both are in Download
my data.

**As built (ROADMAP Stage 5 21e-v, 2026-12-25; the two extra passes over paying on both phones).**
*Whom RevenueCat knows.* RevenueCat's public key is inside every copy of the app, and with it anybody who knows a customer's
id can read and write that customer's record, so a person is never named there by their KWAZO id, which other members of a
business see. `store_people` (0297) gives each a random store id, made by `POST /v1/subscription/store-id` the first time they
open something the app sells, told to nobody else, kept on their phone, and deleted with the account once RevenueCat has been
asked to forget it. Somebody with none is never asked about. *Google's plan.* RevenueCat's messages join the base plan to the
product (`kwazo_pro:monthly`); its answer, which is what the server reads, sends `kwazo_pro` and `product_plan_identifier`
apart, and Google's two plans share one entry of `subscriptions`: `storePlanCode` reads them so. *The newest answer.*
`store_people.answered_at` keeps when RevenueCat answered the newest answer acted on, one that changed nothing included; an
older one arriving later writes nothing, of the plan or of the scans. *Never given up.* A message waits until RevenueCat
answers, however long (Sentry hears after 12 tries); until it has answered about a purchase's buyer, nobody else in the record
may claim it. *An account removed while RevenueCat is asked* is seen under its own lock: nothing is written, and the record is
deleted again. *A pack restored on another account* moves there with what it has unused, whichever of the two is read first;
what was spent stays spent. *The scan counter.* Each use's row names the window it was counted in (`metered_uses.counted_in`),
and the larger of the rows and Redis's count is the count, so a Redis that restarts empty gives no scans again; a failed scan's
row goes whatever Redis answers, and one of the plan's own given back takes the place of an extra one spent after it.

**As built (ROADMAP Stage 5 21i-ii, 2026-12-15; `apps/mobile/src/screens/food/scanPack.ts`, `ScanPackBox.tsx`): the
phone.** The meal camera says the day's own scans and the extra ones ("2 of 3 photo scans left today · 150 extra scans.",
"150 extra photo scans left."); extra scans are named only while usable or offered. Once both are used and the server offers the pack, "Get 150 more photo scans" (with the store's price once it is read, 21l) under the line,
and the shutter, open a box from the bottom: Google Play's own price, what the scans are (used after the day's own, no
end date, 15 a day in total), Buy, Not now. RevenueCat is started for the person when the box opens, by their store id, as
the KWAZO Pro page does. After Buy the server reads the purchase (`POST /v1/subscription/check`) and only a count of extra
scans grown past the one before the purchase says "Scans added"; otherwise "Payment received" or "Payment pending" with
Check again, said on the camera too until the count grows. A free person whose month's scans are used is shown See KWAZO
Pro there; a member of a business never is (Kd, 2026-12-13).

**As built (ROADMAP Stage 5 41l, 2026-12-16; `packages/shared/src/storePlans.ts`): the App Store.** A product counts only
by the name its own store sells it under (`storePlanCode`): Google Play's `kwazo_pro:monthly` and `kwazo_pro:yearly`, the
App Store's `kwazo_pro_monthly` and `kwazo_pro_yearly` (App Store Connect's subscription group KWAZO Pro, which has no base
plans). Google's name said to be sold by the App Store, or the other way, gives nothing,
as the Mac App Store and the Test Store do. Everything else is 21e-i's: the same webhook, record, rule and row, with
`subscriptions.store` `app_store`; Apple's Billing Grace Period read as `past_due`, its refund ending the plan at once, a
move to the yearly within the group a plan change. Apple's sandbox (TestFlight's testers, Apple's reviewers) gives the plan,
as Google's test cards do. The extra scans' product has the same id in both stores, and the App Store's count as
21i-i's always allowed.

**As built (ROADMAP Stage 5 21l, 2026-12-25; Kd, `rulings/2026-12-25-india-pro-price-plan.md`): what the stores sell, and for
how much.** KWAZO Pro is $7.99 a month and $69.99 a year, in India ₹199 and ₹1,499, and since 2026-12-31 its own price in 17 more
countries (`LOCAL_PRO_PRICES`; Kd, `rulings/2026-12-31-app-store-selling.md`): the same plan, its price the store's
own by the country of the person's store account, so the server never learns which was paid (`plans.price_minor` of
`pro_us_m` and `pro_us_y` is the dollar price, and nothing says it to a person or counts it as money). Extra photo scans are
150 for $1.99, and in India ₹99 (Kd, `rulings/2026-12-25-21l.md`), sold in every country: product `kwazo_scans_150`.
`SCAN_PACK_PRODUCTS` (`packages/shared/src/scanPacks.ts`) is every product that gives scans with its number; none is ever
taken off it (`kwazo_scans_100` still gives 100, and is never on sale), and a purchase gives its own product's scans. A held
pack is refunded only when its purchase is nowhere in the record, under any product; one listed under a product the server
does not know gives nothing, takes nothing back and is logged (`scan_pack.unknown_product`). Each purchase is read by itself: one
of ours that does not read is logged (`scan_pack.unreadable`), the others are given, and nothing is taken back on that answer. Offered to a member of any
business whose plan is live (`trialing`, `active`, `past_due`), in any currency, with fewer than 15 scans a day of their own;
never on KWAZO Pro or the free plan. `onSale` (`productId`, `scans`) tells the phone what to ask its
store for and the number to say, so the phone holds neither; until the store has said its price the camera's button says
none. A phone from before 21l reads the answer as not read and offers nothing. `STORE_PRICES` (`storePrices.ts`) is the one
written list of these prices, which both RUNBOOKs are read against, and `priceList.unit.test.ts` holds each to Kd's worst
case: every scan used every day at four times its measured cost, tax inside the price, the store's fee, RevenueCat's 1 %.

## 5. Checkout & payment-method flows

**5.1 Consumer web IN:** paywall (plan cards, annual pre-selected) → `POST
/v1/billing/checkout {plan_code}` (server prices everything; client-sent
amounts don't exist) → Razorpay hosted checkout → handler verifies payment
signature → optimistic "Pro active" UI while the webhook path confirms
(state machine remains the truth; UI reconciles within seconds).
**5.2 Consumer web intl:** same endpoint → Stripe Checkout redirect →
success URL → portal link stored on Billing page.

**5.3 Org (console Billing, Part 3 §4.6):** tier picker (org_type-filtered
per `plans.org_types`, annual toggle) → Razorpay/Stripe by currency book →
mandate/checkout → `ACTIVATED` flips the Part 3 banner machine out of
trial.
**5.4 Mobile:** RC Paywall → purchase → RC webhook `ACTIVATED`.
Cross-channel guards: paywall first calls `GET /v1/me/entitlements`; if
`source=web`, show "You're already Pro (manage on the web)" — no purchase
button; web Billing for `source=revenuecat` shows "Managed through your
app store" with deep links. Restore Purchases wired on login and on
paywall. This pair of guards is the entire defense against double-paying,
and it's tested in §14.

**One way only (Kd, 2026-12-29, `rulings/2026-12-29-14c.md`; ROADMAP Stage 2 item 14c).** A person has KWAZO Pro by buying
it in the app, through Google Play or the App Store. KWAZO gives nobody KWAZO Pro, more scans or more features, on either
phone: Apple's rule 3.1.1 says *"Apps may not use their own mechanisms to unlock content or functionality"*, and only what a
store's written rule plainly allows is built. So a plan given in RevenueCat's dashboard counts as no purchase
(`COUNTED_STORES`); a store's test purchase (a licence tester's, TestFlight's, a store's reviewer's) gives the plan, takes no
money and is never counted as paying (`subscriptions.sandbox`), and Kd's own numbers of scans and route plans for a person (14a-i) are gone: everybody has what their plan
gives. Businesses' own codes (§6.2) are not touched by this. The admin page says how each person has the app, counts and
filters each kind, and lists every change Kd made there from `audit_log` (What you did).

## 6. Trials & pilot codes

**6.1 Org self-serve (card-less 7-day, Part 3 §4.0):** signup → local
`trialing`, `provider='none'`, `trial_ends_at=+7d`. A trial holds 100
members; paying during it charges now, opens the plan's full size and ends
the trial (RULINGS 2026-09-30). Lapse without payment → `TRIAL_LAPSED` → Part
3's read-only grace.
Reactivation within 90 days of archive → new checkout
on the *same* subscription row (`expired → active` via `ACTIVATED`),
history intact.
**6.2 Free trial codes, as built** (Kd, 2026-12-29, `rulings/2026-12-29-14d.md`; ROADMAP Stage 2 item 14d; the older words below
are kept for their reasons). Kd makes codes on his admin page, for businesses only. A code for a longer first free trial (16 to
365 days, a note, a last day to use it) works once, for whichever business types it where it starts its free trial or chooses its
plan; it never gives a second one. A second-trial code is for one owner's email address: 15 days, used within 14. Both are rows of
`second_trial_codes`, looked up by a keyed hash (HMAC) and kept locked until used, both under keys worked out from `JWT_SECRET`, so
that his page can show and copy an unused one and a copy of the database gives none up; a code's first letters are kept once it is
used or cancelled. A new `JWT_SECRET` ends the unused ones, and the page says so. The trial is an ordinary free trial (`provider` 'none', 5 photo scans a member for the
whole of it), and the check on a business's first people leaves it alone. On the same page Kd moves a running free trial's last
day, or starts one again that ended and never paid (`subscriptions.trial_given_at`). Nobody is emailed, and a business that has
paid for a plan is never touched. A payment made in a provider's test mode is kept as one (`subscriptions.sandbox`) and never
counted as paying.

**6.2 as first written · Pilot codes (the hand-sold Jorhat play, v1 §9.2):** admin issues
`pilot_codes` rows (30–90 d, org-type-scoped, single-redemption default);
redeemed at onboarding step 2 → `trialing` with `provider='pilot'` and the
long `trial_ends_at`. Everything downstream — banners, D-5/D-1 nudges,
conversion checkout — is byte-identical to 6.1; a pilot is just a trial
with a longer fuse and a `note` telling you which gym owner shook your
hand. Consumer trials: **none** — permanent free tier is the funnel (v1
§9.1; unchanged, restated so nobody "helpfully" adds one later).

## 7. Plan changes & proration (the money-math rules, exhaustively)

| Change | Effect | Billing mechanics |
|---|---|---|
| **Org upgrade** (seat pressure / feature) | entitlements + seat cap
**immediately** | one-off proration charge now = `(new−old) ×
days_left/period_days` (minor-units, floor); provider plan swap scheduled
at cycle end (`pending_plan_id` + provider schedule API). Stripe: native
`proration_behavior=create_prorations` does both in one call. |

| **Org downgrade** | at period end | blocked while live non-complimentary
members > target cap (Part 3 §4.6 guided flow); else `pending_plan_id`,
applied by the expiry sweep → `PLAN_CHANGE_APPLIED` |
| Consumer **monthly → annual** | immediately | charge full year now;
`current_period_end = now + 1y + days_left_of_month` (remaining paid days
convert to bonus days — no refund math, user visibly wins) |
| Consumer **annual → monthly** | at period end | `pending_plan_id`;
Stripe portal handles its own book natively |
| Mobile any | store-managed | `PRODUCT_CHANGE` mirrors it; we never
compute |
| Currency-book switch | not supported in-place | cancel at period end →
resubscribe in new book (rare; support-documented) |

Property test (§14): for every (old, new, day-in-cycle) triple — proration
≥ 0, never exceeds new plan price, and upgrade-then-immediate-downgrade
never mints negative money.

## 8. Dunning & grace (one timeline, all providers)

Day 0 `PAYMENT_FAILED` → `past_due` (**entitlements keep granting** — Part
4 resolver; punishing a member mid-workout for their gym owner's expired
card is how you lose both) → notify owner/user (email + push; org: banner
turns red per Part 3 §4.2). Providers retry on their own schedules
(Razorpay auto-retry / Stripe Smart Retries ≈ 3 attempts); our nudges at
day 0, 2, 4 with an "update payment" deep link (Razorpay: fresh mandate
flow; Stripe: portal). Day 5 grace sweep → `GRACE_EXPIRED` → degrade +
honest copy ("members are on the free tier until payment resumes"). Any
successful charge at any point → `RENEWED` → instant restore. Org-side
dunning mail goes to `billing_profiles.billing_email` ∪ owner — the front
desk paying the bills is often not the owner reading the app.
## 9. Cancellation, refunds, disputes

**Cancel** is always *at period end* (access through what was paid;
`CANCEL_REQUESTED`); immediate termination exists only inside the refund
path. Consumer cancel: two taps, no retention screen (dark-pattern-free is
a brand asset; the win-back happens later via v1 §8's prompts, not at the
exit door). Org cancel: Part 3 §4.6's one honest retention screen
(pause-1-month · Micro downshift) → reason survey → confirm.
**Refund policy (ratified):** consumer — **7-day no-questions refund on
the first charge** of any plan (self-serve button on Billing;

`REFUND_FULL_FIRST` → expire; kills most disputes before they exist);
renewals — goodwill case-by-case via support, default no (they had 26+
notified days). Org — no refunds by default (they had a free trial);
pro-rata service-credit for verified outages, at your discretion, issued
as bonus days not money (simpler books). IAP — store-owned; support copy
links the store's refund page and we honor whatever `EXPIRATION` says.
**Disputes/chargebacks:** provider dispute webhook → sub to `past_due`
(freeze upside, don't nuke data) → alert you with an auto-assembled
evidence pack (signup IP/UA, `audit_log` trail, `usage_daily` showing
actual product use, invoices) — usage evidence wins the winnable ones and
takes the worker 0 minutes to compile. Two disputes on one owner → account
flagged, manual review before any new subscription.

## 10. Entitlement propagation (closing the loop)

Single choke point = Part 4 §4.1 resolver · Redis cache 60 s · **bust
triggers** (exhaustive): any §3 transition · `gym_members` insert/removal
· `plans.entitlements` edit (admin) · `pending_plan_id` application.
Clients read `GET /v1/me/entitlements` (ETag; returns effective doc +
`source: own|org|free` + `renewsAt`) to *shape UI*; the server re-derives
on every gated request regardless — client entitlements are a hint, never
an authority. Grace semantics restated once: `past_due` grants, `expired`
doesn't, and the 60-second cache is why a gym owner's payment fixing
itself feels instant to 150 members.

## 11. Invoicing & tax hooks (engineering now, CA later)

Every `ACTIVATED`/`RENEWED`/proration charge → worker renders **our own
invoice PDF** (org logo-free, sequential `invoice_no` per Indian FY from
`invoice_counters` — `2026-27/000041`), stores to R2 `invoices/`, emails
it, lists it on Billing (Part 3 §4.6). `billing_profiles` captures legal
name/GSTIN/address at first org checkout (optional for consumers).
`invoices.tax_minor` + a `tax_note` line on the PDF exist from day one so
enabling GST is a **data + template change, not a schema change**.   ⚠️ *Not
tax advice:* GST registration thresholds, SAC codes, place-of-supply for
the USD book, and export-of-services treatment are questions for your CA
before the first paid invoice — the schema above is deliberately shaped so
whatever they answer slots in.

## 12. Abuse & safety rails

Server-side pricing only (client sends `plan_code`, nothing else) · hosted
checkouts only (no raw card handling, no card-testing surface on our API)
· webhook raw-body + signature + dedupe (§4) · pilot codes
single-redemption, expiring, audit-logged · trial re-abuse (org deletes,
re-signs for another 7 days): allowed once — second trial for a matching
owner email/phone requires a pilot code (a soft gate that costs honest
users nothing) · provider/plan mapping asserted at boot (§4.1) · all money
mutations behind `Idempotency-Key` and written to `audit_log` (v1 §10) ·
secrets: separate webhook secrets per provider per environment, rotated
with the §0 doctrine that rotation is routine, not incident response.

## 13. Finance analytics

Events (v1 §16 taxonomy, money subset): `paywall_viewed{trigger}` ·
`checkout_started{plan,provider}` · `subscribe_activated` ·
`trial_converted{days_used}` · `plan_changed{from,to}` ·
`payment_failed/recovered` · `churned{reason}` · `refunded`. **MRR view**
(admin panel, next to the v1 §9.3 cost dashboard — margin on one screen):
```sql
CREATE VIEW mrr AS
SELECT p.audience, p.currency,
         sum(CASE p."interval" WHEN 'month' THEN p.price_minor ELSE
p.price_minor/12 END) AS mrr_minor,
         count(*) AS subs
FROM subscriptions s JOIN plans p ON p.id=s.plan_id
WHERE s.status IN ('active','past_due') GROUP BY 1,2;
```
Weekly finance digest to you: MRR by book, trials in flight, conversion %,
dunning saves, per-org cost vs revenue outliers.

## 14. Test matrix & acceptance criteria (money code graduates only
through this gate)

Sandbox suites per provider (Razorpay test mode, Stripe test clocks, RC
sandbox store): happy path trial→attach→activate→renew ×2 → cancel →
period end · dunning path with **fake clock** (fail day 0 → nudges 0/2/4 →
recover day 3 ⟂ expire day 5) · duplicate webhook ×5 → one transition
(dedupe) · **out-of-order** (`charged` before `activated`) → correct final
state via fetch-authoritative · replayed old event after refund → no

resurrection (illegal-transition alert fires) · cross-channel double-pay
guard both directions (§5.4) · seat-blocked downgrade → guided flow →
succeeds after removals · proration property test (§7) across 1,000 random
triples · card-less trial lapse → Part 3 read-only console → reactivation
restores history · pilot code full lifecycle · resolver flips within 60 s
of every §10 bust trigger (integration-timed) · one-live-sub invariant:
concurrent double-checkout race admits exactly one (DB test like Part 4's
seat race).
**Done when:** every row above is a green CI job against sandboxes · a
stranger can pay you in INR and USD on web and via IAP on a test device ·
you can narrate any subscription's life from `audit_log` alone · and
killing the worker mid-webhook-burst loses nothing (queue + dedupe replay
test).

## 15. Build mapping & open items

Lands in **v1 Phase 3** exactly as scheduled (weeks 6–8): §5 checkouts +
§4 adapters + §3 machine + sweeps + §6 trials/pilots are the Phase-3 core;
§11 invoicing and §13 digest ride the same phase's worker; §9 dispute pack
and annual-org upsell copy can trail by a sprint. **Open items (external,
start now — lead times, not code):** CA session (GST posture for INR +
export treatment for USD book) · Apple Small Business + Google 15%
enrollments · Razorpay live-mode KYC for subscriptions · Stripe account
activation for export receipts. None block Phase 1–2 engine work.

---

*— End of Part 5. Queue: **Part 6 — Mobile** (pose-pipeline spike
protocol, offline sync, RC integration test plan, store listings & privacy
labels) · Part 7 — Retention playbook · Part 8 — Ops runbook.*
