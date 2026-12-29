// Part 3 §4.2's banner state machine, §4.3's seat meter, and who may start a
// trial — pure, so the arithmetic is proven next door and the screens only draw
// it. Same shape as `codesView.js` / `staffView.js` / `gymDetailsView.js`.
//
// ══ WHAT THIS FILE WILL NOT DO, and every line of it follows from these three:
//
// **1. IT NEVER OFFERS A BUTTON THAT GOES NOWHERE.** §4.2's table pairs each
// state with a CTA — *Add payment*, *Choose plan*, *Reactivate*, *Upgrade tier*
// — and every one of them opens a Billing screen that does not exist. :19016 is
// why it does not: Kd sequenced the console so that "only the Billing TAB waits
// for stage 8, while the seat cap, the trial and the banner go live in stage 1",
// which is this card. So the STATES ship and the CTAs do not, and the copy is
// written to be complete without them. A greyed or dead button is the defect
// §2.2's own rules warn about; an absent one states nothing.
//
// **2. IT NEVER SAYS A TRIAL HAS ENDED — and the REASON changed on 2026-08-28,
// while the behaviour did not.** This said *"because nothing ends one"*, which
// was :21353's measured Critical/High and stopped being true the same day the
// expiry sweep shipped (:22341): a worker now moves `trialing` → `expired` at
// 04:00. Corrected here rather than only where it was noticed (:5748) — a stale
// reason is worse than none, because the next reader takes it as evidence.
//
// **What is still true is that this file never announces an ended TRIAL**, and
// the reason is that it cannot tell one from a gym that never subscribed. The
// read it draws from serves only the LIVE statuses (`trialing`/`active`/
// `past_due`, §4.1's own set), so once the sweep moves the row the gym arrives
// with `subscription: null` — the same shape a gym that never had a plan
// arrives in. So the words below say *"this gym has no plan"*, which is true of
// both, and never *"your trial ended"*, which is true of one.
//
// **AND THE THIRD PARAGRAPH OF THIS BLOCK IS NOW WRONG TOO, so it is corrected
// rather than stepped over** (:5748, :22782). It said §4.2's "trial expired →
// grace" row and the read-only console "are still deferrals with their own
// `OWED.md` lines". The server half shipped 2026-08-29 (:23711) and the screens
// are this card: `consoleIsReadOnly` below is the state, `bannerFor` draws the
// row, and five panels grey their controls out on it. **The owner still meets
// the unskippable prompt** (`PlanModal`, :22215/:22697) rather than the banner —
// everything this file adds today is what the gym's STAFF see.
//
// **AND "an ended plan and a gym that never started one arrive here
// identically" IS NO LONGER TRUE EITHER.** That identity was :22341 §7's
// finding, and `/v1/orgs/mine` now carries `ownerTrialUsed` to break it
// (:22921) — which is the whole reason `planPromptFor` below can pick an arm.
//
// **3. IT GATES ON `status`, NEVER ON `trialEndsAt` BEING NULL.** That is
// :21353's Low-5, written into the shared schema in as many words: nothing
// clears the column when a subscription leaves `trialing`, so a paying gym
// answers with the date its OLD trial ran out. A reader keying on "is this field
// set" would put "Trial — 0 days left" on a gym that has been paying for a year.
// Unreachable today only because nothing leaves `trialing`; pinned by a test.
import { GYM_TRIAL_DAYS, LEGAL_FACTS, orgWords, PAID_PLAN_GRACE_DAYS, PLAN_CANCEL_DECIDE_HOURS, SMALLER_SIZE_DECIDE_HOURS } from '@app/shared';
import { calendarDaysBetween } from '../../utils/joinClock';
import { getItem, setItem } from '../../utils/storage';
import { viewerPrivileges } from './consoleView';

/** Part 3 §2.2's Billing row is `✔ | — | —` — the owner's alone by default.
 *
 *  **It asks for the POWER, not the job title, and :15534's C/H-1 is the cost of
 *  the alternative.** `billing.manage` is a TICK (migration `0015`, backfilled
 *  onto every owner), so an owner whose office manager handles invoices can hand
 *  it over — and a screen asking `staffRole === 'owner'` would hide the button
 *  from the person the server has just been told may press it. The same seam
 *  `canManageStaff` and `canManageOrg` already sit on.
 *
 *  **Hiding is not the enforcement** (R3.3): `startOrgTrial` calls
 *  `requirePrivilege(..., 'billing.manage')` and answers 403 regardless. This
 *  stops the console drawing a control it knows will be refused. */
export function canManageBilling(privileges) {
  return Array.isArray(privileges) && privileges.includes('billing.manage');
}

/** Is this gym on a plan at all? Null-safe against every unknown the contract
 *  permits — no subscription, a non-staff caller, an api too old to say — all of
 *  which the server collapses into `subscription: null` on purpose. */
export function hasLivePlan(org) {
  return org?.subscription != null;
}

/** IS THIS GYM'S CONSOLE READ-ONLY RIGHT NOW — Part 3 §4.2's *"the console stays
 *  read-only 14 days, then archived"*, and Kd's ruling of 2026-08-29 that it
 *  stops **every member of staff** rather than only whoever can pay (:23711).
 *
 *  **`true` AND NOTHING ELSE, WHICH IS THE ONE LINE TO READ TWICE.**
 *  `consoleReadOnly` is three-state and `null` means *"we could not ask"* — a
 *  plain member, or an api older than this bundle — **never "locked"** (C97's
 *  rule; the shared schema says so in as many words). Greying a control out on
 *  an unknown is a screen refusing something the server would have allowed, with
 *  no way for the person to find out which. So an unknown greys out NOTHING —
 *  safe precisely because **hiding is not the enforcement** (R3.3): a console
 *  that draws every control still cannot change a thing.
 *
 *  **IT IS NOT `!hasLivePlan(org)`.** That null has three causes and two of them
 *  are ignorance (the field above says so), so deriving the lock from it would
 *  grey a trainer's whole console out on a gym that is paying perfectly well. */
export function consoleIsReadOnly(org) {
  return org?.consoleReadOnly === true;
}

/** WHAT A GREYED CONTROL SAYS, AND THE ONLY PLACE IT IS WRITTEN.
 *
 *  **It is the SERVER's own sentence, verbatim** — `notOnPlanMessage` in
 *  `apps/api/src/modules/orgs/service.ts`, the message its 409 carries — for the
 *  reason every refusal on this console prints the server's words: the screen
 *  and the door must not come to say different things about one refusal. Five
 *  panels draw it, so it lives here rather than in five string literals
 *  (`seatLineText`'s precedent; :14493's Low-2 is what drift costs).
 *
 *  **No next step, because the product has none.** Nothing can put a gym back on
 *  a plan today — there is no payment path and one trial per OWNER ever — so a
 *  sentence naming one would be a promise with no code behind it (:5807).
 *
 *  **It is true for EVERY staff role, which is what Kd's ruling required of it.**
 *  A trainer reading it cannot subscribe, so it does not tell them to; and it is
 *  not *"ask your gym's owner"*, because the reader may BE the owner. */
export function readOnlyNote(orgType) {
  return `This ${orgWords(orgType).it} needs a plan before anything here can be changed.`;
}

/** THE WAITING QUEUE'S OWN SENTENCE, and it is a DIFFERENT fact from the note
 *  above — which is why it is not that one (:23928's Low-5).
 *
 *  `READ_ONLY_NOTE` is about the CONTROLS. This is about the PEOPLE: a lapsed
 *  gym's Confirm answers 409, so applicants sit in a queue nobody can clear, and
 *  a queue that says nothing is the console half of that dead end.
 *
 *  **THE SECOND SENTENCE ARRIVED 2026-08-30, IN THE COMMIT THAT MADE IT TRUE.**
 *  Card A shipped this constant with one sentence and wrote down why the
 *  obvious second one — *"they keep their place"* — was missing: Kd had ruled it
 *  on 2026-08-29, and it was NOT TRUE YET, because an application still died 14
 *  days after it was made whatever the gym's plan was doing
 *  (`APPLICATION_TTL_DAYS`). **Writing a reassurance before the behaviour exists
 *  is exactly :5807's class**, so two tests held it out — one on this constant
 *  and one at the screen — precisely so that the copy could not change until the
 *  code did. It now has: `sweep.ts`'s expiry holds while the gym has no live
 *  plan, and the waiting person's own card says so.
 *
 *  **AND IT STILL STOPS SHORT OF THE THING THAT IS NOT BUILT.** It does not say
 *  the waiting people will be let in when the gym comes back: nothing in this
 *  product can put a lapsed gym back on a plan, so a held request whose deadline
 *  has already passed needs the PAYMENT card to survive the first sweep after
 *  the gym subscribes (`OWED.md`). "They keep their place" is true today;
 *  "we'll confirm them for you later" would be the same defect one card on. */
export function readOnlyQueueNote(orgType) {
  return `Nobody can be let in until this ${orgWords(orgType).it} is on a plan. The people waiting keep their place.`;
}

/** §4.2's *"Trial expired → grace"* row, in words true of BOTH ways a gym
 *  arrives here.
 *
 *  **The spec's own copy is "Trial ended — members have moved to the free tier"
 *  and it is not used, for two measured reasons.** A gym that NEVER subscribed
 *  reaches this state too, and for them no trial ended and nobody "moved" — they
 *  were never on anything else. One console field answers both (`consoleReadOnly`
 *  asks whether there is a live plan, never how the gym got here), so one
 *  sentence has to be true of both or the banner is lying to half the gyms that
 *  see it.
 *
 *  **AND NO CTA, which is §4.2's other departure and the same one every other
 *  state here makes** — *Reactivate* opens a Billing screen that does not exist
 *  (rule 1 at the top of this file, :19016's sequencing). The sentence is
 *  complete without a button.
 *
 *  The members clause is kept because it is the consequence an owner most needs
 *  and it is Kd's own ruling: a lapsed gym's members fall back to the FREE app
 *  and are **never locked out** (:22215 §3.4). */
export function consoleReadOnlyBanner(orgType) {
  const words = orgWords(orgType);
  return `This ${words.it} has no plan. Nothing here can be changed, and your ${words.people} get the free app only.`;
}

/** The read-only banner when a paid plan's payment is overdue (its grace ended): the fix
 *  is paying what is owed, which opens everything again — on Paddle's page by updating the
 *  payment method, or with Pay now for a plan paid through Razorpay (1d-ii). Staff who cannot
 *  manage billing are told who can, never to press a button they are not shown. */
export function paymentOverdueBanner(orgType, canPay, through = 'paddle') {
  const until = `Payment overdue. Nothing here can be changed and your ${orgWords(orgType).people} get the free app only until`;
  if (!canPay) return `${until} whoever manages billing pays it.`;
  return through === 'razorpay' ? `${until} it is paid. Press Pay now to pay it.` : `${until} it is paid. Update your payment method to pay now.`;
}

/** Paid through Razorpay (an Indian gym, 1d-i). Its bill is paid, its card or bank account
 *  changed and the plan cancelled from the plan card (1d-ii); its size is not changed here yet. */
export function isPaidThroughRazorpay(org) {
  return org?.subscription?.paidThrough === 'razorpay';
}

/** A plan paid through Razorpay — live, or overdue with the console read-only — and a viewer
 *  who manages billing: Pay now and Update payment method are drawn for them. The server
 *  refuses anyone else. A plan handed over with its gym (4b-iii-b) is the old owner's mandate,
 *  and stops with its month: nothing is drawn. */
export function canManageRazorpayPlan(org) {
  return (
    canManageBilling(viewerPrivileges(org)) &&
    org?.subscription?.handedOverBy == null &&
    (isPaidThroughRazorpay(org) || (org?.paymentOverdue === true && org?.paymentOverdueThrough === 'razorpay'))
  );
}

/** Is a bill of the Razorpay plan owed: a payment failed (still in its grace), or the grace ran
 *  out and the console is read-only until it is paid. */
export function razorpayBillOwed(org) {
  return (
    (isPaidThroughRazorpay(org) && org?.subscription?.status === 'past_due') ||
    (org?.paymentOverdue === true && org?.paymentOverdueThrough === 'razorpay')
  );
}

/** What an Indian business is told when its card is from a bank outside India (4b-ii; Kd, 2026-12-17: named by the bank,
 *  since "an Indian card" was read as RuPay alone). `refused`: Razorpay's window refused it and took nothing. `change`: the
 *  same at Update payment method, which a business that owes a bill presses too (`owed`). `refunded`: it was taken and
 *  goes back. */
export function foreignCardWords(what, owed = false) {
  const use = 'Use a Visa, Mastercard or RuPay card from an Indian bank, UPI, or an Indian bank account.';
  if (what === 'change') {
    return `That card is from a bank outside India, so your payment method hasn’t changed. ${use}${owed ? " To pay the bill that's owed, press Pay now." : ''}`;
  }
  return what === 'refunded'
    ? `That card is from a bank outside India, so this payment will be refunded in full and nothing has changed. ${use}`
    : `That card is from a bank outside India, so you haven’t been charged. ${use}`;
}

/** MAY THIS VIEWER CANCEL THE RAZORPAY PLAN HERE? A live plan not already set to end. A new
 *  owner's plan not yet started has its own Cancel new plan (`canCancelFollowingPlan`). */
export function canCancelRazorpayPlan(org) {
  const sub = org?.subscription;
  return (
    canManageRazorpayPlan(org) &&
    !isFollowingPlan(sub) &&
    sub?.cancelAtPeriodEnd !== true &&
    (sub?.status === 'active' || sub?.status === 'trialing' || sub?.status === 'past_due') &&
    !consoleIsReadOnly(org)
  );
}

/** MAY THIS VIEWER KEEP A RAZORPAY PLAN SET TO END? Until the cancel goes to Razorpay, in the
 *  hours before the paid month ends (the server's `keepUntil`); Razorpay cannot take it back. */
export function canKeepRazorpayPlan(org, now = Date.now()) {
  const sub = org?.subscription;
  const until = Date.parse(sub?.keepUntil ?? '');
  return canManageRazorpayPlan(org) && sub?.cancelAtPeriodEnd === true && Number.isFinite(until) && until > now;
}

/** MAY THIS VIEWER KEEP A PADDLE PLAN SET TO END? Until the server's `keepUntil`, a few hours
 *  before it ends (1g): Keep my plan takes the cancel back at Paddle. Never a plan handed over
 *  with its gym, which is the old owner's to pay. */
export function canKeepPaddlePlan(org, now = Date.now()) {
  const sub = org?.subscription;
  const until = Date.parse(sub?.keepUntil ?? '');
  return (
    canManageBilling(viewerPrivileges(org)) &&
    sub?.paidThrough === 'paddle' &&
    sub?.handedOverBy == null &&
    sub?.cancelAtPeriodEnd === true &&
    Number.isFinite(until) &&
    until > now
  );
}

/** May this viewer keep this plan set to end, through whichever company it is paid. */
export function canKeepPlan(org, now = Date.now()) {
  return canKeepRazorpayPlan(org, now) || canKeepPaddlePlan(org, now);
}

/** The line under a plan set to end: until when it can be kept, or that it can't. A new owner's
 *  plan not yet started says it in its own line (`followingText`). */
export function planEndingText(org, now = Date.now()) {
  const sub = org?.subscription;
  if (sub?.paidThrough == null || sub?.cancelAtPeriodEnd !== true || sub?.handedOverBy != null || isFollowingPlan(sub)) return null;
  // Set to end by Cancel plan, or by a hand-over and then handed back: said without saying who.
  if (canKeepPlan(org, now)) return `This plan is set to end. You can keep it until ${momentLabel(sub.keepUntil)}.`;
  return "This plan is set to end and can't be kept now. You can choose a plan again once it ends.";
}

/** THE BOX BEFORE "CANCEL PLAN": when the plan ends, what is charged, and what happens to the
 *  members, in one line each (Kd, RULINGS 2026-09-26: a box names who changes before anything
 *  changes people). `{ title, lines, confirm }`, or null when the plan can't be cancelled here. */
export function cancelBox(org, now = Date.now()) {
  if (!canCancelRazorpayPlan(org)) return null;
  const sub = org.subscription;
  const words = orgWords(org?.orgType);
  const used = org?.seatsUsed;
  const counted = Number.isFinite(used) && used > 0;
  const people = counted ? `Your ${countOf(used, org?.orgType)}` : `Your ${words.people}`;
  const one = counted && used === 1;
  const keep = one ? 'keeps' : 'keep';
  const get = one ? 'gets' : 'get';
  if (sub.status === 'past_due') {
    return {
      title: 'Cancel your plan now?',
      lines: [
        "A payment didn't go through, so your plan ends now. The unpaid payment isn't collected, and nothing more is charged.",
        `${people} ${get} the free app only from now.`,
      ],
      confirm: 'Cancel plan now',
    };
  }
  const date = trialEndDateLabel(sub.currentPeriodEnd);
  const end = Date.parse(sub.currentPeriodEnd ?? '');
  const deadline = Number.isFinite(end) ? end - PLAN_CANCEL_DECIDE_HOURS * 60 * 60 * 1000 : null;
  const mind =
    deadline !== null && deadline > now
      ? `You can change your mind until ${momentLabel(new Date(deadline).toISOString())}.`
      : "It's too close to the end to change your mind after this.";
  if (sub.status === 'trialing') {
    return {
      title: 'Cancel your plan?',
      lines: [
        `Your plan ends with your free trial, on ${date ?? 'its last day'}. Nothing is charged.`,
        `${people} ${keep} everything until then.`,
        mind,
      ],
      confirm: 'Cancel plan',
    };
  }
  return {
    title: 'Cancel your plan?',
    lines: [
      `Your plan ends on ${date ?? 'the last day you paid for'}, the end of the month you paid for. Nothing more is charged.`,
      `${people} ${keep} everything until then.`,
      mind,
    ],
    confirm: 'Cancel plan',
  };
}

/** THE FREE TRIAL, OFFERED (4a-i; Kd, 2026-12-16): "Try every feature free for 15 days, for up to
 *  2,000 members." The number is the server's (`trialMembers`, the biggest size of the gym's own
 *  list); until it has said it, the sentence names none. */
export function trialOfferText(trialMembers, words) {
  const people = words?.people ?? 'members';
  return Number.isFinite(trialMembers) && trialMembers > 0
    ? `Try every feature free for ${GYM_TRIAL_DAYS} days, for up to ${trialMembers.toLocaleString()} ${people}.`
    : `Try every feature free for ${GYM_TRIAL_DAYS} days.`;
}

/** A business that is full at the biggest size it can buy (4a-i, a free trial; 4b-i, any plan): more
 *  members are by arrangement. The address to write to, from the legal facts. */
export function fullTrialContact() {
  return LEGAL_FACTS.supportEmail;
}

/** The biggest member limit on a price list the server sent (4b-i): what "More than 1,000 members?
 *  Write to us" names under the list. Null when the list is empty, or a size on it has no limit. */
export function biggestListSize(plans) {
  if (!Array.isArray(plans) || plans.length === 0) return null;
  let biggest = 0;
  for (const p of plans) {
    if (!Number.isFinite(p?.seatCap)) return null;
    biggest = Math.max(biggest, p.seatCap);
  }
  return biggest > 0 ? biggest : null;
}

/** A NEW OWNER'S PLAN, CHOSEN BEFORE THE PLAN HANDED OVER WITH THE GYM ENDED (4b-vi-a). It starts
 *  when that plan ends (`currentPeriodEnd`), its first payment then; nothing is charged before.
 *  Not a free trial, though the server holds it as one until that payment. */
export function isFollowingPlan(sub) {
  // Once its first payment is taken it is any paying plan.
  return sub?.followsPaidBy != null && sub.status === 'trialing';
}

/** The plan a new owner's plan follows, named for the person reading. */
export function followedPlanName(sub) {
  if (sub?.followsPaidByYou === true) return 'the plan you paid for';
  const who = typeof sub?.followsPaidBy === 'string' ? sub.followsPaidBy.trim() : '';
  return who === '' ? 'the plan before it' : `the plan ${who} paid for`;
}

/** MAY THIS VIEWER CHOOSE THE NEXT PLAN NOW? A plan handed over with its gym, paid through
 *  Paddle or Razorpay, until the server's `nextPlanUntil` (4b-vi). Whoever manages billing, but the person
 *  who paid for the plan being handed over; never on a read-only console. */
export function canChooseNextPlan(org, now = Date.now()) {
  const sub = org?.subscription;
  const until = Date.parse(sub?.nextPlanUntil ?? '');
  return (
    canManageBilling(viewerPrivileges(org)) &&
    sub?.handedOverByYou !== true &&
    Number.isFinite(until) &&
    until > now &&
    !consoleIsReadOnly(org)
  );
}

/** The line under a new owner's plan not yet started: when it starts and that nothing is charged
 *  until then; or, cancelled, that it won't start, and until when it can be kept. Null for any
 *  other plan, and for one handed over again (that line is `handedOverText`'s). */
export function followingText(org, now = Date.now()) {
  const sub = org?.subscription;
  if (!isFollowingPlan(sub) || sub.status !== 'trialing' || sub.handedOverBy != null) return null;
  const date = trialEndDateLabel(sub.currentPeriodEnd) ?? 'its first day';
  if (sub.cancelAtPeriodEnd === true) {
    return canKeepPlan(org, now)
      ? `This plan was cancelled before it started, so nothing is charged. To keep it, press Keep my plan before ${momentLabel(sub.keepUntil)}.`
      : `This plan was cancelled before it started, so nothing is charged. You can choose a plan again once the current one ends on ${date}.`;
  }
  // Razorpay's window took a small card or UPI check, given back: never "nothing is charged".
  if (sub.paidThrough === 'razorpay') return `Starts on ${date}, when ${followedPlanName(sub)} ends. Its first payment is taken then.`;
  return `Starts on ${date}, when ${followedPlanName(sub)} ends. Nothing is charged until then.`;
}

/** MAY THIS VIEWER CANCEL A NEW OWNER'S PLAN BEFORE IT STARTS? Paddle ends it with nothing
 *  charged (4b-vi-a); Razorpay is told in the hours before it would start, as Cancel plan tells it,
 *  and it can be kept until then (4b-vi-b). Any other plan paid through Paddle is cancelled on
 *  Paddle's own page. */
export function canCancelFollowingPlan(org) {
  const sub = org?.subscription;
  return (
    canManageBilling(viewerPrivileges(org)) &&
    isFollowingPlan(sub) &&
    (sub?.paidThrough === 'paddle' || sub?.paidThrough === 'razorpay') &&
    sub?.status === 'trialing' &&
    sub?.cancelAtPeriodEnd !== true &&
    sub?.handedOverBy == null &&
    !consoleIsReadOnly(org)
  );
}

/** THE BOX BEFORE "CANCEL NEW PLAN": that it won't start and nothing is charged, what the members
 *  keep and until when, and until when this can be undone. Null when it can't be cancelled here. */
export function followingCancelBox(org, now = Date.now()) {
  if (!canCancelFollowingPlan(org)) return null;
  const sub = org.subscription;
  const words = orgWords(org?.orgType);
  const used = org?.seatsUsed;
  const counted = Number.isFinite(used) && used > 0;
  const people = counted ? `Your ${countOf(used, org?.orgType)}` : `Your ${words.people}`;
  const one = counted && used === 1;
  const date = trialEndDateLabel(sub.currentPeriodEnd) ?? 'its first day';
  const end = Date.parse(sub.currentPeriodEnd ?? '');
  const deadline = Number.isFinite(end) ? end - PLAN_CANCEL_DECIDE_HOURS * 60 * 60 * 1000 : null;
  return {
    title: 'Cancel your new plan?',
    lines: [
      "It won't start, and nothing is charged.",
      `${people} ${one ? 'keeps' : 'keep'} everything until ${date}, when ${followedPlanName(sub)} ends. Then they get the free app only.`,
      deadline !== null && deadline > now
        ? `You can change your mind until ${momentLabel(new Date(deadline).toISOString())}.`
        : "It's too close to the start to change your mind after this.",
    ],
    confirm: 'Cancel new plan',
  };
}

/** THE LINE UNDER THE PRICES when the gym can pay online. An Indian gym pays through
 *  Razorpay with no GST added while Kd is not registered for it (Kd, RULINGS 2026-09-29);
 *  the ways to pay are Razorpay's own window's, which on Kd's account offered cards and bank
 *  mandates but not yet UPI (seen 2026-09-29), so none is promised here. Every other gym
 *  pays through Paddle, with tax added where the law asks. */
export function pricesNote(currency) {
  return currency === 'INR' ? 'Prices are a month, with no GST added.' : 'Prices are a month. Tax is added at checkout where it applies.';
}

/** HAS THIS GYM CHOSEN AND PAID FOR A PLAN THROUGH US? In a trial this is only a paid trial
 *  made before 2026-09-30, its card saved and the first payment taken when the trial ends;
 *  paying now ends the trial (Kd, RULINGS 2026-09-30). The server says so, and an api too old
 *  to say reads as no. */
export function isSubscribed(org) {
  return org?.subscription?.subscribed === true;
}

/** MAY THIS VIEWER PAY NOW, DURING THE FREE TRIAL? Only billing staff, only in the gym's
 *  own trial (not one already paid for), and never on a read-only console. The server
 *  refuses anyone else; this only stops a button it would refuse. */
export function canPayDuringTrial(org) {
  return canManageBilling(viewerPrivileges(org)) && isTrialing(org) && !isSubscribed(org) && !consoleIsReadOnly(org);
}

/** MAY THIS VIEWER CHANGE SIZE (bigger or smaller)? A plan paid through us, in good standing
 *  (a paid trial counts), not set to end. A plan paid through Razorpay moves to a bigger size in
 *  Razorpay's window once it is paying (1d-iii-a); a trial it paid for waits for its first payment. */
export function canChangeSize(org) {
  const sub = org?.subscription;
  return (
    canManageBilling(viewerPrivileges(org)) &&
    isSubscribed(org) &&
    // A new owner's plan not yet started was chosen at its size moments ago (4b-vi-a).
    !isFollowingPlan(sub) &&
    (sub?.status === 'active' || (sub?.status === 'trialing' && !isPaidThroughRazorpay(org))) &&
    sub?.cancelAtPeriodEnd !== true &&
    !consoleIsReadOnly(org)
  );
}

/** CAN A BIGGER SIZE MAKE ROOM TODAY? Only on a plan already paying: in a trial, even a
 *  paid one, the limit stays the trial's until the first payment (Kd, RULINGS 2026-09-25). */
export function canMakeRoomNow(org) {
  return canChangeSize(org) && org?.subscription?.status === 'active';
}

/** The size the gym has chosen: in a paid trial, the one that starts with the first payment. */
export function chosenSeatCap(sub) {
  return Number.isFinite(sub?.nextSeatCap) ? sub.nextSeatCap : (sub?.seatCap ?? null);
}

/** "Up to 500 members from 5 Oct." for a paid trial whose
 *  chosen size is bigger than the trial's; without a date once that first charge has failed
 *  (the size still waits for it); null otherwise. */
export function nextSizeText(sub, orgType) {
  if (!Number.isFinite(sub?.nextSeatCap)) return null;
  const date = sub.status === 'trialing' ? trialEndDateLabel(sub.currentPeriodEnd) : null;
  const who = orgWords(orgType).people;
  return date === null
    ? `Up to ${sub.nextSeatCap} ${who} once your first payment goes through.`
    : `Up to ${sub.nextSeatCap} ${who} from ${date}.`;
}

/** The plans bigger than the gym's size, smallest first as the server lists them. None
 *  when the gym's plan has no limit to grow past. */
export function biggerPlans(plans, seatCap) {
  if (!Array.isArray(plans) || !Number.isFinite(seatCap)) return [];
  return plans.filter((p) => p?.seatCap === null || (Number.isFinite(p?.seatCap) && p.seatCap > seatCap));
}

/** A count as a person reads it: "1,000". */
function count(n) {
  return Number(n).toLocaleString();
}

/** "1 member", "250 members" (or clients, in the organisation's own words). */
function countOf(n, orgType) {
  const words = orgWords(orgType);
  return `${count(n)} ${Number(n) === 1 ? words.person : words.people}`;
}

/** The size the gym is on and paying for: the plan's own, not a limit held for a moment. */
function paidSeatCap(sub) {
  return Number.isFinite(sub?.planSeatCap) ? sub.planSeatCap : (sub?.seatCap ?? null);
}

/** "25 Oct, 10:07 pm" in the viewer's own locale, or null. */
function momentLabel(iso) {
  const at = new Date(iso ?? '');
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** A PAID PLAN'S HEADLINE: "Up to 1,000 members · $199 a month". */
export function planHeadline(sub, orgType) {
  const words = orgWords(orgType);
  const cap = paidSeatCap(sub);
  const size = Number.isFinite(cap) ? `Up to ${countOf(cap, orgType)}` : `No ${words.person} limit`;
  const price = typeof sub?.priceLabel === 'string' && sub.priceLabel !== '' ? sub.priceLabel : null;
  return price === null ? size : `${size} · ${price} a month`;
}

/** A plan handed over with its gym (4b-iii-a): who paid for it, when it stops, and what comes
 *  next, said to the person reading it: the one who paid, the gym's owner, or anybody else on
 *  the staff. Null for any other plan. */
export function handedOverText(sub, org, now = Date.now()) {
  if (sub?.handedOverBy == null) return null;
  const date = trialEndDateLabel(sub.currentPeriodEnd);
  const trial = sub.status === 'trialing';
  // A new owner's plan handed on before it started (4b-vi-a): chosen, never paid for.
  const following = isFollowingPlan(sub);
  const when = date === null ? (trial ? 'it stops before its first payment' : "it doesn't renew") : `it stops on ${date}`;
  if (sub.handedOverByYou === true) {
    if (following) return `You chose this plan, and ${when}, before its first payment. You won't be charged.`;
    return trial ? `You started this plan's trial, and ${when}. You won't be charged.` : `You paid for this plan, and ${when}. You won't be charged again.`;
  }
  const who = sub.handedOverBy.trim() || 'The last owner';
  const what = following
    ? `${who} chose this plan, and ${when}, before its first payment`
    : trial
      ? `${who} started this plan's trial, and ${when}`
      : `${who} paid for this plan, and ${when}`;
  const isOwner = org?.staffRole === 'owner' && org?.coOwner !== true;
  const people = orgWords(org?.orgType).people;
  // The next plan can be chosen now, and starts when this one stops (4b-vi-a).
  if (canChooseNextPlan(org, now)) {
    return isOwner
      ? `${what}. Choose your plan now and it starts then, so your ${people} keep the app.`
      : `${what}. The next plan can be chosen now and starts then, so your ${people} keep the app.`;
  }
  return isOwner ? `${what}. Then choose your own plan and pay with your own card.` : `${what}. Then the owner chooses the next plan.`;
}

/** "Next payment $199 on 25 Oct" for a plan in good standing, "Ends 25 Oct" for one set to
 *  end; null when a smaller size is waiting (that line says what comes next) or there is no
 *  date. */
export function nextPaymentText(sub) {
  if (sub?.status !== 'active') return null;
  const date = trialEndDateLabel(sub.currentPeriodEnd);
  if (date === null) return null;
  if (sub.cancelAtPeriodEnd === true) return `Ends ${date}`;
  if (sub.pendingSize != null || typeof sub.priceLabel !== 'string') return null;
  return `Next payment ${sub.priceLabel} on ${date}`;
}

/** A smaller size waiting (Kd, RULINGS 2026-09-25): "Changing to 500 members ($129 a month)
 *  on 25 Oct". Null when none waits. */
export function pendingChangeText(sub, orgType) {
  const pending = sub?.pendingSize;
  if (pending == null) return null;
  const date = trialEndDateLabel(pending.from);
  const when = date === null ? 'at your next payment' : `on ${date}`;
  return `Changing to ${countOf(pending.seatCap, orgType)} (${pending.priceLabel} a month) ${when}`;
}

/** Whether the gym fits the smaller size waiting: how many to remove and by when, and where it
 *  moves otherwise (the smallest size that fits, or its own; through Razorpay always its own,
 *  as Razorpay charges only a size the gym approved — Kd, RULINGS 2026-10-01), or that it is
 *  ready. The members are counted at `decideAt`; until then the gym keeps its whole size. Null
 *  when none waits or the count is not known. */
export function pendingFit(org, now = Date.now()) {
  const sub = org?.subscription;
  const pending = sub?.pendingSize;
  const used = org?.seatsUsed;
  if (pending == null || !Number.isFinite(used)) return null;
  if (used <= pending.seatCap) return { tooMany: false, text: `Your ${orgWords(org?.orgType).people} fit.` };
  const otherwise = isPaidThroughRazorpay(org) ? null : (pending.ifTooMany ?? null);
  return { tooMany: true, text: tooManyWarning(used, pending.seatCap, pending.decideAt, sub, otherwise, org?.orgType, now) };
}

/** "You have 250 members. Remove 50 by 24 Oct, 11:30 pm to move to 200. If not, you move to 500
 *  members ($129 a month)." — or stay on the gym's own size when nothing smaller fits. */
function tooManyWarning(used, targetCap, decideAt, sub, fallback, orgType, now = Date.now()) {
  // Once the time has passed (an attempt at Paddle failed and is tried again), none is named:
  // the next attempt counts again.
  const at = new Date(decideAt ?? '').getTime();
  const by = Number.isNaN(at) || at <= now ? null : momentLabel(decideAt);
  const stayCap = paidSeatCap(sub);
  const otherwise =
    fallback != null
      ? `move to ${countOf(fallback.seatCap, orgType)} (${fallback.priceLabel} a month)`
      : `stay on ${Number.isFinite(stayCap) ? countOf(stayCap, orgType) : 'your size'}${typeof sub?.priceLabel === 'string' ? ` (${sub.priceLabel} a month)` : ''}`;
  return `You have ${countOf(used, orgType)}. Remove ${count(used - targetCap)}${by === null ? '' : ` by ${by}`} to move to ${count(targetCap)}. If not, you ${otherwise}.`;
}

/** Where a gym with `used` members would move from `onSize` if too many for what it asks: the
 *  smallest plan that holds them and is smaller than its own, as the server decides it. */
function fallbackPlan(plans, used, onSize) {
  const fits = plans.filter((p) => Number.isFinite(p?.seatCap) && p.seatCap >= used && (onSize === null || p.seatCap < onSize));
  fits.sort((a, b) => a.seatCap - b.seatCap);
  const plan = fits[0];
  return plan === undefined ? null : { seatCap: plan.seatCap, priceLabel: plan.priceLabel };
}

/** A bigger size than the one asked for was made: the gym had too many members for it. */
export function sizeFittedText(sub, orgType) {
  const fitted = sub?.sizeFitted;
  if (fitted == null) return null;
  const cap = paidSeatCap(sub);
  const size = Number.isFinite(cap) ? countOf(cap, orgType) : 'a bigger size';
  return `You had ${countOf(fitted.members, orgType)} when your size changed, more than ${count(fitted.askedSeatCap)}, so you moved to ${size}, the smallest size that fits. Change size again whenever you're ready.`;
}

/** THE LAST DAYS' QUESTION (Kd, RULINGS 2026-09-25): in the 3 days before a smaller size is
 *  decided, billing staff of a gym with too many members for it are asked to choose. What the
 *  pop-up says, or null when it has nothing to ask. Through Razorpay a gym that does not choose
 *  stays on its size (Kd, RULINGS 2026-10-01): the smallest size that fits is offered, and is
 *  approved in Razorpay's window like any other (`razorpay`). */
export const SIZE_DECISION_DAYS = 3;
export function sizeDecision(org, now = Date.now()) {
  const sub = org?.subscription;
  const pending = sub?.pendingSize;
  const used = org?.seatsUsed;
  if (!canChangeSize(org) || pending == null || !Number.isFinite(used) || used <= pending.seatCap) return null;
  const decideAt = new Date(pending.decideAt ?? '').getTime();
  if (Number.isNaN(decideAt) || now >= decideAt || now < decideAt - SIZE_DECISION_DAYS * 24 * 60 * 60 * 1000) return null;
  const orgType = org?.orgType;
  const on = trialEndDateLabel(pending.from);
  const fallback = pending.ifTooMany ?? null;
  const stay = { seatCap: paidSeatCap(sub), priceLabel: sub.priceLabel ?? null };
  const razorpay = isPaidThroughRazorpay(org);
  const stays = `If you don't choose, you'll stay on ${Number.isFinite(stay.seatCap) ? countOf(stay.seatCap, orgType) : 'your size'}.`;
  return {
    razorpay,
    question: `You asked to move to ${countOf(pending.seatCap, orgType)}${on === null ? '' : ` on ${on}`}, but you have ${count(used)}. What would you like to do?`,
    remove: `Remove ${countOf(used - pending.seatCap, orgType)}`,
    moveInstead: fallback === null ? null : { planCode: fallback.planCode, label: `Move to ${count(fallback.seatCap)} instead (${fallback.priceLabel} a month)` },
    stay: `Stay on ${Number.isFinite(stay.seatCap) ? count(stay.seatCap) : 'your size'}${stay.priceLabel === null ? '' : ` (${stay.priceLabel} a month)`}`,
    ifNothing:
      fallback === null || razorpay
        ? stays
        : `If you don't choose, ${on === null ? 'at your next payment' : `on ${on}`} you'll move to ${countOf(fallback.seatCap, orgType)} (${fallback.priceLabel} a month).`,
  };
}

/** The smaller size last chosen was not made: the gym had too many members when it was due. */
export function sizeKeptText(sub, orgType) {
  const kept = sub?.sizeKept;
  if (kept == null) return null;
  const cap = paidSeatCap(sub);
  const size = Number.isFinite(cap) ? countOf(cap, orgType) : 'your size';
  const price = typeof sub?.priceLabel === 'string' ? ` (${sub.priceLabel} a month)` : '';
  return `Size not changed: you had ${count(kept.members)}, more than ${count(kept.seatCap)}. You stay on ${size}${price}.`;
}

/** "Cancel this change" asks first: the box's words, or null when no smaller size waits. */
export function cancelChangeBox(sub, orgType) {
  const pending = sub?.pendingSize;
  if (pending == null) return null;
  const cap = paidSeatCap(sub);
  const size = Number.isFinite(cap) ? countOf(cap, orgType) : 'your size';
  const price = typeof sub?.priceLabel === 'string' ? ` (${sub.priceLabel} a month)` : '';
  return {
    title: `Cancel the move to ${countOf(pending.seatCap, orgType)}?`,
    line: `You stay on ${size}${price}.`,
    confirm: 'Cancel the change',
    back: 'Keep the change',
  };
}

/** Every size on the gym's price list, as Change size lists them: the gym's own, one waiting,
 *  and what choosing each other one does. A smaller size on a paying plan starts with the next
 *  payment, and its note says how many members to remove first; in a paid trial it is made at
 *  once, so it cannot be chosen while the gym has more members than it holds. */
export function sizeRows(plans, org) {
  const sub = org?.subscription;
  if (!Array.isArray(plans) || sub == null) return [];
  const trialing = sub.status === 'trialing';
  const onSize = trialing ? chosenSeatCap(sub) : paidSeatCap(sub);
  const waiting = sub.pendingSize?.seatCap ?? null;
  const used = org?.seatsUsed;
  const nextOn = trialEndDateLabel(sub.currentPeriodEnd);
  const razorpay = isPaidThroughRazorpay(org);
  // The gym's own row is its plan's, by code (4b-i): a size of the list at the same limit and another price is not its
  // plan. A server before 4b-i sends no code, and the limit decides, as it did.
  const ownCode = typeof sub.planCode === 'string' && sub.planCode !== '' ? sub.planCode : null;
  const waitingCode = typeof sub.pendingSize?.planCode === 'string' ? sub.pendingSize.planCode : null;
  const isOwn = (plan, cap) => (ownCode !== null ? plan?.code === ownCode : cap === onSize);
  const isWaiting = (plan, cap) => (waitingCode !== null ? plan?.code === waitingCode : cap !== null && cap === waiting);
  const rows = plans.map((plan) => {
    const cap = Number.isFinite(plan?.seatCap) ? plan.seatCap : null;
    if (isOwn(plan, cap)) return { plan, kind: 'current', note: 'Your size', warning: null, disabled: true };
    // A row at the gym's own limit that is not its plan: it is on a size of an earlier price list (India's before 4b-i,
    // which no real business ever paid), and a change to the same limit is no change of size. Shown, never pressable.
    if (cap !== null && cap === onSize) return { plan, kind: 'same', note: 'Same size as yours', warning: null, disabled: true };
    if (isWaiting(plan, cap)) {
      const on = trialEndDateLabel(sub.pendingSize.from);
      return { plan, kind: 'waiting', note: on === null ? 'Changing to this' : `Changing to this on ${on}`, warning: null, disabled: true };
    }
    if (cap === null || (onSize !== null && cap > onSize)) {
      return { plan, kind: 'bigger', note: trialing ? 'From your first payment' : 'Pay the difference now', warning: null, disabled: false };
    }
    const over = Number.isFinite(used) && used > cap;
    if (trialing) {
      return {
        plan,
        kind: 'smaller',
        note: 'Nothing to pay now',
        warning: over ? `You have ${countOf(used, org?.orgType)}. Remove ${count(used - cap)} to choose this size.` : null,
        disabled: over,
      };
    }
    const decideAt = nextDecideAt(sub.currentPeriodEnd);
    return {
      plan,
      kind: 'smaller',
      note: nextOn === null ? 'From your next payment' : `From ${nextOn}`,
      // Through Razorpay a gym with too many members on the day stays on its size (1d-iii-b).
      warning: over ? tooManyWarning(used, cap, decideAt, sub, razorpay ? null : fallbackPlan(plans, used, onSize), org?.orgType) : null,
      disabled: false,
    };
  });
  // A plan of an earlier price list (India's before 4b-i) is on no list the gym is sent: it is shown at its own limit,
  // with its own price, as the gym's own, so no row of today's list is taken for it.
  if (ownCode === null || plans.some((p) => p?.code === ownCode)) return rows;
  const ownCap = Number.isFinite(sub.planSeatCap) ? sub.planSeatCap : onSize;
  const own = {
    plan: { code: ownCode, seatCap: ownCap, priceLabel: sub.priceLabel, currency: plans[0]?.currency, interval: 'month' },
    kind: 'current',
    note: 'Your size',
    warning: null,
    disabled: true,
  };
  const at = rows.findIndex((r) => Number.isFinite(r.plan?.seatCap) && Number.isFinite(ownCap) && r.plan.seatCap >= ownCap);
  return at === -1 ? [...rows, own] : [...rows.slice(0, at), own, ...rows.slice(at)];
}

/** When a smaller size chosen now would be decided: its members counted, before the next payment. */
function nextDecideAt(periodEnd) {
  const at = new Date(periodEnd ?? '');
  if (Number.isNaN(at.getTime())) return null;
  return new Date(at.getTime() - SMALLER_SIZE_DECIDE_HOURS * 60 * 60 * 1000).toISOString();
}

/** A PAID TRIAL'S NEXT STEP, every date named (Kd at 1d-i's click-through: *"wording need to be
 *  precise"*): the last free day, the day the plan starts and its first payment is taken, and
 *  the month that payment covers, first and last day. "Free trial until 8 Oct. Your plan starts
 *  on 9 Oct, when ₹7,500 is charged for 9 Oct to 8 Nov." Null for anything
 *  else, or when the server has not said the price or the date. */
export function firstPaymentText(sub) {
  if (sub?.status !== 'trialing' || sub?.subscribed !== true || isFollowingPlan(sub)) return null;
  const date = trialEndDateLabel(sub.currentPeriodEnd);
  const price = typeof sub.priceLabel === 'string' && sub.priceLabel !== '' ? sub.priceLabel : null;
  if (date === null || price === null) return null;
  const start = new Date(sub.currentPeriodEnd);
  const lastFree = new Date(start.getTime());
  lastFree.setDate(lastFree.getDate() - 1);
  // The next payment is a month on, on the same day, or the month's last day when it has no
  // such day (31 Jan, then 28 Feb); the month paid for ends the day before it.
  const nextPayment = new Date(start.getTime());
  nextPayment.setDate(1);
  nextPayment.setMonth(nextPayment.getMonth() + 1);
  const daysInNext = new Date(nextPayment.getFullYear(), nextPayment.getMonth() + 1, 0).getDate();
  nextPayment.setDate(Math.min(start.getDate(), daysInNext));
  const lastPaid = new Date(nextPayment.getTime());
  lastPaid.setDate(lastPaid.getDate() - 1);
  const day = (d) => trialEndDateLabel(d.toISOString());
  return `Free trial until ${day(lastFree)}. Your plan starts on ${date}, when ${price} is charged for ${date} to ${day(lastPaid)}.`;
}

/** WHAT A BIGGER SIZE COSTS, IN ONE SENTENCE, from the server's preview of Paddle's own
 *  sums: now (with the tax shown when there is some) and from when. */
export function sizeChargeText(preview) {
  if (preview == null) return null;
  const price = `${preview.priceLabel} a month`;
  const due = preview.dueNow;
  const from = trialEndDateLabel(preview.nextPaymentAt);
  if (due == null) {
    return from === null ? `Nothing to pay now. Then ${price}.` : `Nothing to pay now. ${price} from ${from}.`;
  }
  const breakdown = due.taxLabel === null ? '' : ` (${due.subtotalLabel} plus ${due.taxLabel} tax)`;
  const then = from === null ? `then ${price}` : `then ${price} from ${from}`;
  return `You pay ${due.totalLabel} now${breakdown} for the rest of this month, ${then}.`;
}

/** Is this gym in its free trial RIGHT NOW?
 *
 *  The `status` question rule 3 at the top of this file exists for. Everything
 *  below that talks about a trial asks this and not "is there an end date". */
export function isTrialing(org) {
  // A new owner's plan waiting for its first payment is held as a trial, and is not one (4b-vi-a).
  return org?.subscription?.status === 'trialing' && !isFollowingPlan(org.subscription);
}

/** WHOLE LOCAL CALENDAR DAYS UNTIL THE TRIAL ENDS — 0 on the last day, negative
 *  once the date has passed, null when there is nothing readable to count.
 *
 *  **Calendar days, not elapsed milliseconds**, and `calendarDaysBetween` is
 *  imported rather than rewritten so this repo still has exactly one place a day
 *  comparison happens (`utils/joinClock.js`, whose own header records the four
 *  review rounds that rule cost). Flooring elapsed time here would put "3 days
 *  left" on screen at 3 days and 1 hour and flip the banner to amber a day late
 *  — a false promise about a deadline, which is where this project draws
 *  Critical (:13281).
 *
 *  **Negative is returned rather than clamped**, and the window it covers is now
 *  BOUNDED where it once was not. This said "nothing ends a trial, so a gym sits
 *  past its own end date indefinitely"; since 2026-08-28 the 04:00 sweep ends one
 *  (:22341), so a gym is past its end date only until that job next runs. The
 *  case is smaller and it is not gone, so the negative is still returned and
 *  `bannerFor` below still decides the words.
 *
 *  `timeZone`: the business's own, for our own free trial (`freeTrialZone`). */
export function trialDaysLeft(trialEndsAt, now = Date.now(), timeZone = undefined) {
  const at = new Date(trialEndsAt ?? '');
  if (Number.isNaN(at.getTime()) || !Number.isFinite(now)) return null;
  return calendarDaysBetween(now, at.getTime(), timeZone);
}

/** Whose clock a free trial's last day is read on: the business's. A trial Kd gave days to runs to the last second of its
 *  day there (14d), so on the clock of anybody further east it is already the next day, and the page would name a day later
 *  than the one given. A trial paid for ends at a payment, an instant on the viewer's clock as every payment's date is. */
export const freeTrialZone = (org) => (isSubscribed(org) ? undefined : org?.timezone);

/** The date the trial runs out, in the VIEWER's own locale, on `timeZone`'s clock (the viewer's own where none is given).
 *
 *  The locale argument is left `undefined` deliberately, exactly as
 *  `formatJoinedAt` leaves it: four sites in this app force `'en-IN'` or
 *  `'en-US'` on every user on earth and have their own owed line naming each of
 *  them. This is not the place to add a fifth. */
export function trialEndDateLabel(trialEndsAt, timeZone = undefined) {
  const at = new Date(trialEndsAt ?? '');
  if (Number.isNaN(at.getTime())) return null;
  const asked = { day: 'numeric', month: 'short' };
  try {
    return at.toLocaleDateString(undefined, { ...asked, timeZone });
  } catch {
    // A zone this browser cannot read.
    return at.toLocaleDateString(undefined, asked);
  }
}

/** §4.2's own threshold, quoted not recalled: *"Seat pressure | members ≥ 90 %
 *  of cap"* (`03-part3-org-console.md:303`). */
export const SEAT_PRESSURE_RATIO = 0.9;

/** §4.2's other one: *"Trial urgent | ≤ 3 days"* (`03-part3-org-console.md:296`). */
export const TRIAL_URGENT_DAYS = 3;

/** §4.3's header meter — `members / cap` — or null when there is no meter to
 *  draw.
 *
 *  **Null has to stay null and must never become a zero.** Three separate
 *  unknowns land here: the gym is on no plan (so nothing caps it — a tracked
 *  deferral, not an oversight), the plan is a capless tier (`plans.seat_cap` is
 *  nullable and a capless band is a real shape in the price book), or the caller
 *  was not told (`seatsUsed` is a staff fact). "0 of 0 seats" is a number nobody
 *  computed, which is the one thing the severity rule names outright.
 *
 *  `used` comes from the SERVER — the same count the seat cap refuses joins by —
 *  and is never derived from a roster page here. A page is fifty rows; a gym can
 *  have six hundred. */
export function seatMeter(org) {
  const cap = org?.subscription?.seatCap;
  const used = org?.seatsUsed;
  // ONE LINE CARRIES THIS, AND IT USED TO BE TWO. The first draft checked
  // `typeof x !== 'number'` and then checked `Number.isFinite` underneath it —
  // two guards, either sufficient, neither falsifiable, so mutant C88 came back
  // ALIVE against code that was perfectly correct. `Number.isFinite` does not
  // coerce, so it already answers false for null, undefined, a string and NaN
  // alike, and the typeof line was doing nothing at all.
  //
  // Deleted rather than kept as belt-and-braces, and the mutant moved onto the
  // line that does the work — :17676's standard, and :12343's J11 before it:
  // when a mutant survives, ask whether the guarantee is OBSERVABLE before
  // assuming the test is missing.
  if (!Number.isFinite(cap) || !Number.isFinite(used) || cap <= 0) return null;
  return {
    used,
    cap,
    /** True at §4.2's 90 % and at everything above it, full included. */
    pressure: used >= cap * SEAT_PRESSURE_RATIO,
    /** The gym cannot admit anybody else — `claimSeat` refuses at `used >= cap`,
     *  so this is the screen saying the same thing the door does. */
    full: used >= cap,
  };
}

/** THE SEAT METER'S SENTENCE, AND THE ONLY PLACE IT IS WRITTEN.
 *
 *  It had three homes — this file's banner, the Overview's trial card and the
 *  Members header — and the full-gym clause was spelled out twice with nothing
 *  anchoring the copies. Two of the three could drift into saying different
 *  things about the same gym on the same screen, which is :14493's Low-2 in
 *  copy rather than in SQL. The prefix was a third copy of the same shape.
 *
 *  Null in, null out, so every caller keeps drawing nothing for a gym with no
 *  meter rather than being handed an empty string to render.
 *
 *  **The trailing full stop now appears on all three surfaces.** Two of them
 *  had none; unifying the sentence is what makes one owner possible, and a
 *  meter that reads "42 of 300 members." on the roster and in the banner
 *  is the same true sentence in both places. */
export function seatLineText(meter, orgType) {
  if (meter === null || meter === undefined) return null;
  return meter.full
    ? `${meter.used.toLocaleString()} of ${meter.cap.toLocaleString()} ${orgWords(orgType).people} — your ${orgWords(orgType).it} is full, so nobody else can join yet.`
    : `${meter.used.toLocaleString()} of ${meter.cap.toLocaleString()} ${orgWords(orgType).people}.`;
}

/** Members' own meter line (spec Part 3 §18.2): "146 of 500 members in the app", and
 *  the full gym's clause from `seatLineText`. */
export function memberMeterText(meter, orgType) {
  if (meter === null || meter === undefined) return null;
  const w = orgWords(orgType);
  const line = `${meter.used.toLocaleString()} of ${meter.cap.toLocaleString()} ${w.people} in the app`;
  return meter.full ? `${line} — your ${w.it} is full, so nobody else can join yet.` : line;
}

/** The plan's size under Members' title: for whoever manages the plan, and for everybody once the app is full, since
 *  that stops whoever adds or invites people. */
export function planSizeLine(org) {
  const meter = seatMeter(org);
  if (meter === null) return null;
  return meter.full || canManageBilling(viewerPrivileges(org)) ? memberMeterText(meter, org?.orgType) : null;
}

/** A payment that failed, in one line: who tries again, what can be done now, and how long members keep the plan. */
function failedPaymentText(org, managesPlan) {
  const words = orgWords(org?.orgType);
  const keep = `Your ${words.people} keep everything for ${PAID_PLAN_GRACE_DAYS} days after it failed.`;
  const razorpay = isPaidThroughRazorpay(org);
  if (managesPlan) {
    return razorpay ? `Payment failed. Razorpay will try again, or you can pay now. ${keep}` : `Payment failed. Paddle will try your card again, or you can update it. ${keep}`;
  }
  return razorpay
    ? `Payment failed. Razorpay will try again, or whoever manages billing can pay it. ${keep}`
    : `Payment failed. Paddle will try again, or whoever manages billing can update the card. ${keep}`;
}

/** Part 3 §4.2, the persistent slot above every console screen. One banner or
 *  none.
 *
 *  **THE ORDER IS A DECISION AND §4.2 DOES NOT MAKE IT.** Its table lists states
 *  without saying which wins when two hold at once, and two routinely do — a gym
 *  three days from the end of its trial can also be at 95 % of its seats. One
 *  slot means one answer, so the ranking is: something has already gone wrong
 *  (`past_due`) · a deadline is close (`trial_urgent`) · something is happening
 *  now that stops people joining (`seat_pressure`) · a deadline is far
 *  (`trial_info`). The rule underneath it is "soonest thing the owner can do
 *  nothing about later", and it is recorded here so the next card does not
 *  re-derive a different one.
 *
 *  Returns `{ key, tone, text, dismissible }`, or null for §4.2's *"Healthy |
 *  else | no banner"*. `tone` is `'info' | 'warn' | 'danger'`; the screen owns
 *  the colours.
 *
 *  Every string here is complete without a button — see rule 1 at the top. Where a
 *  sentence sends the reader to Plan on the Overview it also carries `place: 'plan'`,
 *  and the banner puts a button to that card after it (ROADMAP 23d): the card exists,
 *  so the button goes somewhere. Only somebody who manages billing is sent there. */
export function bannerFor(org, now = Date.now()) {
  const sub = org?.subscription;
  const meter = seatMeter(org);
  // The plan's own news (a free trial, a nearly full plan) is for whoever manages the plan. What stops anybody's work is
  // for everybody: no plan, a payment overdue or failed, and a full app (Kd, 2026-12-29).
  const managesPlan = canManageBilling(viewerPrivileges(org));
  // THE WORDS COME OFF THE ORG THIS BANNER IS ABOUT, so no caller has to know
  // there is a vocabulary at all (roadmap 2b).
  const words = orgWords(org?.orgType);

  // §4.2's "Trial expired → grace" row, FIRST — and the position is
  // explicitness rather than a tie-break, which is worth saying plainly because
  // every other branch here IS a tie-break.
  //
  // It cannot collide with the four below: the server computes this field and
  // `subscription` off ONE lateral over the same three live statuses (:23711),
  // so `consoleReadOnly === true` means `subscription === null`, and `past_due`,
  // both trial branches and the seat meter all need a subscription to fire. It
  // is first because it is the most serious thing true of this gym, which is
  // where a reader expects to find it.
  if (consoleIsReadOnly(org)) {
    return {
      key: 'read_only',
      tone: 'danger',
      text:
        org?.paymentOverdue === true
          ? paymentOverdueBanner(org?.orgType, managesPlan, org?.paymentOverdueThrough ?? 'paddle')
          : consoleReadOnlyBanner(org?.orgType),
      // §4.2 gives this row no dismissal and it would be wrong to invent one:
      // the only dismissible state is `trial_info`, where putting the notice
      // away for a day costs the owner nothing. This one is about something the
      // gym cannot do until it acts.
      dismissible: false,
    };
  }

  if (sub?.status === 'past_due') {
    // Paddle retries the card by itself, Razorpay for three days (its docs, "Payment
    // Retries"); the days are the grace the worker gives a paying gym before its members
    // lose the plan (Part 5 §8, ROADMAP 1c-i).
    return {
      key: 'past_due',
      tone: 'warn',
      ...(managesPlan ? { place: 'plan' } : {}),
      text: failedPaymentText(org, managesPlan),
      dismissible: false,
    };
  }

  // A trial the gym has paid for needs no warning: the plan it chose starts by itself.
  if (managesPlan && isTrialing(org) && !isSubscribed(org)) {
    const days = trialDaysLeft(sub.trialEndsAt, now, freeTrialZone(org));
    if (days !== null && days <= TRIAL_URGENT_DAYS) {
      const date = trialEndDateLabel(sub.trialEndsAt, freeTrialZone(org));
      // §4.2: "amber, not dismissible". The second sentence is the spec's own
      // ("Members keep Pro features only if a plan is active") in the words this
      // product actually uses — nothing on this surface is called Pro, and a
      // gym owner reading an invented product name learns nothing.
      //
      // PAST THE DATE IS ITS OWN SENTENCE and it is deliberately not "your trial
      // has ended". **The sentence is unchanged and its reason is not** (rule 2
      // at the top): it used to be that nothing ended a trial, and since
      // 2026-08-28 the sweep does — but this branch is reached only while the
      // row still says `trialing`, i.e. in the window between the end date and
      // the next 04:00 run, and in that window the gym's members really do still
      // have the features. Once the sweep moves the row there is no live
      // subscription, so this function draws nothing and the owner meets the
      // unskippable prompt instead. Saying it had ended HERE would be false in
      // the direction that costs a gym its members' trust.
      const text =
        days < 0
          ? `Your trial is past its end date. Your ${words.people} keep your ${words.it}'s features while it is still running.`
          : canPayDuringTrial(org)
            ? `Trial ends ${date ?? 'soon'}. Choose a plan so your ${words.people} keep your ${words.it}'s features. You pay today, and it starts at once.`
            : `Trial ends ${date ?? 'soon'}. Your ${words.people} keep your ${words.it}'s features only while a plan is active.`;
      return { key: 'trial_urgent', tone: 'warn', text, dismissible: false, ...(days >= 0 && canPayDuringTrial(org) ? { place: 'plan' } : {}) };
    }
  }

  if (meter?.pressure === true && (managesPlan || meter.full)) {
    // A business that already holds the biggest size it can buy (`trialMembers` from the server,
    // the biggest size of its own list: 2,000 in dollars, 1,000 in rupees): more is by
    // arrangement, and the banner's button writes to us, for whoever manages billing. On its free
    // trial (4a-i), and paying too (4b-i): Change size would list no bigger size. A trial begun
    // before, or a plan, on a smaller limit can still choose a bigger size.
    const atBiggest = Number.isFinite(org?.trialMembers) && meter.cap >= org.trialMembers;
    const contact = atBiggest && managesPlan ? fullTrialContact() : null;
    const makeRoom = contact === null && canMakeRoomNow(org);
    return {
      key: 'seat_pressure',
      tone: 'warn',
      // The sentence comes from `seatLineText` — the banner is one of its three
      // readers, not its author.
      text:
        seatLineText(meter, org?.orgType) +
        (makeRoom
          ? ' Press Change size under Plan on the Overview.'
          : contact !== null
            ? ` To have more than ${meter.cap.toLocaleString()} ${words.people}, write to us.`
            : ''),
      ...(makeRoom ? { place: 'plan' } : {}),
      ...(contact !== null ? { mailto: contact } : {}),
      dismissible: false,
    };
  }

  if (managesPlan && isTrialing(org)) {
    const days = trialDaysLeft(sub.trialEndsAt, now, freeTrialZone(org));
    if (days === null) return null;
    // §4.2: "(dismissible/day)". The only dismissible state, and the only one
    // where dismissing is honest — the other three are about something the
    // owner is losing or is already unable to do.
    //
    // A free trial's last three days returned above; a paid trial's reach here, so
    // one day and the last day have their own words.
    const left = days <= 0 ? 'Free trial — last day.' : days === 1 ? 'Free trial — 1 day left.' : `Free trial — ${days} days left.`;
    const first = firstPaymentText(sub);
    return {
      key: 'trial_info',
      tone: 'info',
      text: first === null ? left : `${left} ${first}`,
      dismissible: true,
    };
  }

  return null;
}

/** WHICH FACE THE UNSKIPPABLE PROMPT SHOWS THIS GYM, OR `null` FOR NO PROMPT AT
 *  ALL — Kd's ruling of 2026-08-28 (:22215, :22697): *"whenver a gym is created
 *  there is trial pop up and they can not skip that after the trail ends there
 *  is subscription plan pop up they can not skip it"*, and the correction that
 *  settled its shape — *"a pop up in the middle of the screen is needed for free
 *  trial not a button"*.
 *
 *  Three answers, and every one of the four lines below is a ruling rather than
 *  a preference:
 *
 *  **`null` FOR ANYBODY WHO CANNOT PAY.** Kd ruled 2026-08-28 (:22921 §1) that
 *  the prompt stops only whoever holds `billing.manage` — a trainer or manager
 *  without it uses the console as normal. Blocking somebody who has no way to
 *  subscribe is :22215 §4's brick wall pointed at the wrong person. It asks the
 *  POWER through `viewerPrivileges` and never `staffRole === 'owner'`, which is
 *  :15534 C/H-1's shape and the seam `canManageBilling` already sits on.
 *
 *  **`null` FOR A GYM ON A LIVE PLAN, DECIDED BY STATUS AND NEVER BY A DATE.**
 *  `hasLivePlan` reads `subscription`, which the server builds from §4.1's three
 *  granting statuses only — so a trialling gym is past this line and a gym whose
 *  trial the 04:00 sweep has ended is not. That is :21580's rule (c) and it is
 *  also the whole answer to :22697 §4's second open question (what a gym sees
 *  between its trial ending and the sweep running): until the row moves, the gym
 *  still has its console, and §4.2's banner already says the trial is past its
 *  end date. **A reader keying on `trialEndsAt` instead would seal a PAYING gym
 *  out of its own console the day billing exists.**
 *
 *  **`'trial'` vs `'subscribe'` IS `ownerTrialUsed` AND NOTHING ELSE.** One
 *  trial per OWNER ever (Part 5 §12), so the owner of a second gym is shown the
 *  real plans rather than a button that can only answer 409 — Kd's ruling at
 *  :22697 §1, *"they will be showed subscription option that they can take and
 *  say that they alreday ahd a free trial"*.
 *
 *  **AND `null` FOR ANY OTHER VALUE, WHICH IS THE MOST IMPORTANT LINE HERE.**
 *  `ownerTrialUsed` is `.nullable().default(null)`: null means *"we could not
 *  ask"* — a non-staff caller, or an api older than this bundle — never "no".
 *  For every other field on that row an unknown state costs a sentence; behind a
 *  prompt that cannot be closed it would seal a person out of their own console
 *  over a field their server is simply too old to send. **So the test is for the
 *  two definite answers, and everything else draws nothing at all.** */
export function planPromptFor(org) {
  if (!canManageBilling(viewerPrivileges(org))) return null;
  if (hasLivePlan(org)) return null;
  // A paid plan owed money: the card pays it, and a new plan would charge twice.
  if (org?.paymentOverdue === true) return 'overdue';
  // One device, one trial (2c): a browser that started a free trial is offered none. A null
  // `deviceTrialUsed` (an older api) is no answer, so it takes nothing away.
  if (org?.ownerTrialUsed === false) return org?.deviceTrialUsed === true ? 'subscribe' : 'trial';
  if (org?.ownerTrialUsed === true) return 'subscribe';
  return null;
}

/** HOW MANY MEMBERS ONE PLAN ADMITS, as a sentence.
 *
 *  **The plan is identified by its seat cap because that is the only human fact
 *  its row carries** — `plans.name_key` holds `plan.org_b1_us_m` and this
 *  product has no translation table to resolve it against, so a name here would
 *  be a chat naming Kd's products (the shared schema says so in as many words).
 *
 *  **A null cap is a WORD and never a zero** (:5807): `plans.seat_cap` is
 *  nullable and a capless tier is a real shape in the price book, so "0 members"
 *  would be a number nobody computed printed against a plan that limits nobody. */
export function planSeatLabel(seatCap, orgType) {
  const words = orgWords(orgType);
  if (!Number.isFinite(seatCap) || seatCap <= 0) return `No ${words.person} limit`;
  return `Up to ${seatCap.toLocaleString()} ${seatCap === 1 ? words.person : words.people}`;
}

/** THE PRICE, AS THE SERVER WROTE IT, PLUS HOW OFTEN IT IS CHARGED.
 *
 *  `priceLabel` arrives already formatted and is the ONLY money field on the
 *  wire — there is deliberately no minor-unit integer beside it, so there is
 *  nothing here to divide by 100 (R10.4, R6.1). This function does no
 *  arithmetic; it puts two server facts in one sentence.
 *
 *  Every org row in today's book is monthly, and the list route filters to
 *  `interval = 'month'` for that reason — but the interval is PRINTED rather
 *  than assumed, because a price whose period is silent means something
 *  different the day an annual tier is seeded. */
export function planPriceText(plan) {
  const price = typeof plan?.priceLabel === 'string' ? plan.priceLabel : null;
  if (price === null || price === '') return null;
  return plan?.interval === 'year' ? `${price} a year` : `${price} a month`;
}

/** WHERE A DISMISSAL IS REMEMBERED.
 *
 *  Per GYM, because an owner with two gyms is told about each of them
 *  separately, and per USER by construction — `utils/storage.js` prefixes every
 *  key with the signed-in account's id, which is what stops a gym's shared
 *  front-desk browser carrying one person's dismissal into the next person's
 *  session (:618 T3 F1's own lesson, and the reason that helper exists). */
function dismissKey(gymId) {
  return `console_banner_dismissed_${gymId}`;
}

/** Has this gym's dismissible banner been put away TODAY?
 *
 *  **It stores the INSTANT and compares calendar days, rather than storing a day
 *  number.** Both work; this one keeps every day comparison in the repo going
 *  through `calendarDaysBetween`, which is the rule `joinClock.js` spent four
 *  review rounds arriving at. "Dismissed today stays dismissed, tomorrow it
 *  comes back" is then the same arithmetic the rest of the app uses for the word
 *  "today".
 *
 *  Storage that cannot be read is "not dismissed" — the safe direction. A banner
 *  that appears when it need not is a small annoyance; one that stays hidden
 *  when a trial is ending is the thing this whole file exists to prevent. */
export function bannerIsDismissed(gymId, key, now = Date.now()) {
  if (typeof gymId !== 'string' || gymId === '') return false;
  const saved = getItem(dismissKey(gymId), null);
  if (saved === null || typeof saved !== 'object') return false;
  if (saved.key !== key) return false;
  const at = Number(saved.at);
  if (!Number.isFinite(at)) return false;
  const days = calendarDaysBetween(at, now);
  // A stored instant in the FUTURE (a clock that moved backwards) reads as
  // dismissed today rather than as a reason to throw the record away.
  return days !== null && days <= 0;
}

/** Put it away until tomorrow. The banner's KEY is stored beside the instant so
 *  dismissing "27 days left" does not also silence the amber notice three weeks
 *  later — a different sentence is a different claim on the owner's attention. */
export function dismissBanner(gymId, key, now = Date.now()) {
  if (typeof gymId !== 'string' || gymId === '') return;
  setItem(dismissKey(gymId), { key, at: now });
}
