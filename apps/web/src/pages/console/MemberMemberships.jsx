import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MiddleBox, SidePanel } from '../../components/console/ConsoleBoxes';
import { growsInView, intoView } from '../../components/console/intoView';
import { Link, useInRouterContext } from 'react-router-dom';
import { Check, CreditCard, IdCard, Loader2, Plus } from 'lucide-react';
import { MEMBER_FEE_WORDS, UNDO_CANCEL_BUTTON, UNDO_CANCEL_WORDS, appCancelLine, billMonth, billedOnceAYear, formatMinor, memberGiftDaysLine, paidThroughSquare, undoCancelDoneLine, currencySymbol } from '@app/shared';
import { orgService, errorCode, errorStatus, errorText } from '../../api/orgsApi';
import ChoiceCards from '../../components/console/ChoiceCards';
import PayWays from '../../components/console/PayWays';
import PickField from '../../components/console/PickField';
import PlaceLink from '../../components/console/PlaceLink';
import PtSessionsEnding from '../../components/console/PtSessionsEnding';
import ReceiptBox from '../../components/console/ReceiptBox';
import MoreMenu from '../../components/console/MoreMenu';
import OpenLine from '../../components/console/OpenLine';
import BillsYear, { BillsHeading } from './BillsYear';
import { billsOfMonth, holdsMonth, monthOnView, readSince, withYears } from './billsYearView';
import { RECEIPT_BUTTON, receiptButtonLabel } from './receiptView';
import MembershipChoice from './MembershipChoice';
import { Tick } from './MemberListUpload';
import TerminalPayBox from './TerminalPayBox';
import { cardTerminalSerial } from './memberCardView';
import { TERMINAL_LOST_ANSWER, TERMINAL_METHOD, keepCardTickLine, mayHavePaid, payTerminalName, terminalKeepLine, terminalPayDetail, terminalPayOutcomeLine } from './terminalPayView';
import { asksTerminal, heldAgainst, terminalToUse } from './payFormView';
import { CARD_CHARGE_LOST_ANSWER, CARD_ON_FILE_METHOD, cardChargeOutcome, cardOnFileDetail, cardOnFileLabel, cardOnFileStoppedLine } from './cardChargeView';
import { JoiningFeeTick, MembershipDiscountPicker, MembershipTotal } from './MembershipDiscount';
import { NO_CODE, discountsForType, heldDiscountLine, heldTaxLine, membershipSummary, pickedDiscount } from './sellDiscountsView';
import { FriendGiftNote, MemberGiftNote, MemberGiftWaiting } from './FriendGift';
import { useCameBack } from './useCameBack';
import { useLiveNews } from './liveNews';
import { ENDING_NOT_TOLD, bookingsStoppedLine } from './bookingsEndView';
import { contractLine, coolingOffLine, leaveFeeLine, noticeLine, termLine } from './membershipTypesView';
import { changeBody, changeChoice, changeCreditLine, changeDoneWords, changeEndingWords, changeForm, changeLine, showsChange, squareSetUpLine } from './membershipChangeView';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import CardRefundBox from './CardRefundBox';
import ChargebackLines, { ChargeStopHolder } from './ChargebackLines';
import { cardRefundSaidNow, refundReasonsFor, waitsOnSquare } from './cardRefundView';
import MembershipAgreement from './MembershipAgreement';
import AppBuying from './AppBuying';
import { noteDay } from './memberListPeople';
import { reminderStatusLine } from './renewalReminderView';
import { keepPriceWords, priceRaiseLine } from './priceRaiseView';
import {
  ENDING_CLASSES_SHOWN,
  ENDING_MOVED,
  ENDING_MOVED_WITH_SESSIONS,
  askWords,
  RELEASE_CHOICES,
  contractShownLine,
  changedMindLine,
  coolingOffShownLine,
  coolingOffWords,
  leaveFeeShownLine,
  leftEarlyLine,
  releaseShownLine,
  noticeShownLine,
  noticeWaivedLine,
  classesLine,
  datesLine,
  doneWords,
  endingWords,
  giveBody,
  joiningFeeFor,
  isLive,
  listedRow,
  endingConfirm,
  membershipBookingsAsked,
  membershipChoice,
  newRequestKey,
  paymentLine,
  statusTag,
  firstBillPart,
  FREEZE_FEE_WHO,
  freezeDoneWords,
  freezeFeeAsk,
  freezeFeeLine,
} from './heldMembershipsView';
import {
  CANCEL_REASONS,
  NO_PAYMENTS_LINE,
  paymentMethodsFor,
  PAYMENT_VOID_CHOICES,
  REFUND_REASON_CHOICES,
  REFUND_VOID_CHOICES,
  MENU_WORDS,
  billOfPayment,
  billRow,
  billToCancel,
  cancelBillBody,
  cancelBillWords,
  feePaidWords,
  feePayBody,
  feePayDraft,
  feeTakeWords,
  feeOfPayment,
  feeRefundWords,
  feeRow,
  feesOwed,
  paidWords,
  payLabel,
  paymentBody,
  paymentDraft,
  paymentOf,
  paymentVoidedWords,
  paymentWords,
  refundBody,
  refundDraft,
  refundWords,
  refundedWords,
  undoWords,
  voidBody,
  voidFeePaymentWords,
  voidRefundWords,
  waiveFeeWords,
  billAsksLine,
  BOX_CHANGED,
  BOX_OPEN_AGAIN,
  BOX_UNCONFIRMED,
  pressOutcomeUnknown,
  billStillCancellable,
  feeStill,
  payStillOwed,
  undoStill,
  undoTarget,
  APP_CLOSE_BUTTON,
  APP_CLOSE_WORDS,
  APP_CLOSE_FEE_WORDS,
  appPageOpenOn,
  appCheckNotice,
  payCheckLine,
  appPayingNotice,
  feeAppCheckNotice,
  feeAppPayingNotice,
} from './memberBillsView';
import { say } from '../../utils/ownWords';

// A PERSON'S MEMBERSHIPS, on their page (spec Part 3 §13.2; ROADMAP 17a-ii): what they
// hold from the gym's price list, each with the one or two buttons its state calls for,
// and Add membership. Every date and every "can" is the server's, worked out on the gym's
// own day; a press asks first, in a box under the membership it is about, naming the person.
// A cancel that would end classes booked with the membership asks once more, naming them
// (ROADMAP 17c-iii).
//
// Under each membership are its bills (spec Part 3 §14.2; ROADMAP 18a-i), for staff who
// hold the payments tick: what each is for, Paid, Due or Overdue, and the payments
// recorded against it. Record payment takes an amount and how it was paid; a membership
// that is over and still owes a bill stays in the list above the fold until it is paid.
// The bills are a year of months (33e-ii; `BillsYear`): the month on view has its bills under it, and the bills of an older
// year are read when it is opened. Billed once a year or only once, they are a short list.
// Each bill is a box of its own: its days, amount and tag across the top, its payments
// in columns under them, a refund indented under its payment, and Record payment inside
// the bill it is for (ROADMAP 18a-ii). Each line keeps one everyday button (View receipt,
// Record payment) and puts what fixes a mistake or gives money back in a More list of its own,
// each item saying what it does: Record a refund and Void payment on a payment, Void refund
// on a refund, Void bill on a bill (Kd's click-through of 18o). A payment, refund or bill
// voided stays where it was, marked, with who voided it, when and why, each picked from a
// list (ROADMAP 18o). A button named "Cancel …" is only ever a membership ending; "Cancel" alone shuts the box it is in.
// What acts on the whole membership (Freeze, Cancel membership) is in one bar under a line. Each press opens a box that names the person,
// the amount and what does and does not change.
//
// Drawn only where there is something to show: a gym with no membership types, and a
// person who holds none, see no box at all (a gym that keeps its other software uses
// none of this).
//
// The page draws it with the person as its `key`, so another person is a fresh box: no
// question, notice or form of the one before stays. An answer is kept with the record it
// is about and drawn only for that record.

const TAG_TONES = { green: 'c-tag-good', blue: 'c-tag-info', orange: 'c-tag-warn', red: 'c-tag-bad', soft: 'c-tag-soft', plain: 'c-tag-plain' };
/** The same tones as the edge of a bill's box and the colour of a line of words. */
const TONE_COLOURS = { green: 'var(--good)', blue: 'var(--info)', orange: 'var(--warn)', red: 'var(--bad)', soft: 'var(--soft-t)', plain: 'var(--raise-line)' };
const MAIN = 'c-btn c-btn-p';
const PLAIN = 'c-btn c-btn-s';
const REFUND_NOT_SHOWN = "This payment isn't on this page. It may be too old, or it may have changed.";
const CARD = 'c-card px-4 py-3 md:px-5 md:py-4';
const SMALL = 'c-btn c-btn-s c-btn-sm';

/** A gym with no memberships set up yet: what a person's page says, and for staff who cannot set
 *  them up, who can. */
export const NONE_TO_SELL = 'No memberships set up yet.';
export const NONE_TO_SELL_ASK = 'No memberships set up yet. Ask the owner to set them up.';
const DANGER = 'c-btn c-btn-danger';
const LINK = 'c-btn c-btn-link c-btn-sm';
// A small button's colour says what kind of thing it does: taking a payment is the
// page's main colour, ending a membership is red, and the rest (Freeze, View receipt, ⋯)
// stay plain. In a ⋯ list a void is red and a refund plain.
const PAY = 'c-btn c-btn-p c-btn-sm';
const STOP = 'c-btn c-btn-danger c-btn-sm';
/** The questions asked in the middle, before money or a membership changes (V2b-ii; spec Part 3
 *  §17.11, "Where a box opens"). Record a payment and Take payment stay under their button. */
const IN_MIDDLE = new Set(['freeze', 'unfreeze', 'cancel', 'undo', 'undoCancel', 'cancelBill', 'refund', 'cardRefund', 'voidRefund', 'waiveFee', 'voidFeePayment']);
/** Record payment at each of its steps, drawn where it was pressed. */
const PAY_BOXES = new Set(['pay', 'payFee', 'terminalPay']);
/** Of the ones in the middle, those a bill, a payment or a fee draws, never the membership's own bar. */
const IN_MIDDLE_FROM_A_BILL = new Set(['cancelBill', 'refund', 'cardRefund', 'voidRefund', 'waiveFee', 'voidFeePayment']);
/** A payment or refund staff voided: crossed out, in the page's quiet colour. */
const VOIDED = { color: 'var(--t3)', textDecoration: 'line-through' };
// A payment or a refund: columns with its button at the end; on a phone, one under another.
// Side by side where there is room, else the buttons wrap under the words: a member's page puts this box in a
// column of its own (V2a), narrower than the window says.
const LINE = 'flex flex-col gap-1.5 md:flex-row md:flex-wrap md:items-center md:gap-x-3';
/** A cancel in the app not kept, on a membership still running: only the member can undo it (18l-ii-b). */
const appCancelStands = (m) => m.appCancel !== null && m.appCancel !== undefined && m.appCancel.keptOn === null && (m.view.status === 'active' || m.view.status === 'frozen');
/** Refusals that mean the page is out of date: it is read again. */
const STALE_CODES = ['held_membership_changed', 'membership_type_not_found', 'bill_has_payment', 'refund_too_much', 'refund_not_settled', 'member_fee_changed', 'cooling_off_over', 'undo_cancel_changed', 'undo_cancel_refused'];
/** A card on file that may not be charged again yet, or at all (18d-iii-ii-a): said under its button. */
const CARD_RETRY_REFUSALS = ['card_charge_wait', 'card_charge_stopped', 'card_charge_tried_out'];

// `nothingNow`: for somebody with nothing in use, what their row on the list says of the
// one that finished last ("Gold Monthly · Cancelled 7 Oct"). The ones that are over are
// folded away, so without it the page would say nothing where the list says "Cancelled".
// `managesTypes`: whether this member of staff may open the Memberships page; a sentence
// names it only for somebody who can, and `membershipsTo` is the page's address for the
// button under that sentence (null: no button).
/** The Add membership form as it opens: the gym's one type already picked, from today. */
/** Refer a friend's gift is filled in for the friend it is for (20e-ii-b-i), with Remove. */
const giftId = (shown) => (shown?.friendGift?.discount.forMemberships === true ? shown.friendGift.discount.id : '');
const addForm = (types, today, discountId = '') => ({ requestKey: newRequestKey(), typeId: types.length === 1 ? types[0].id : '', startsOn: today, paid: false, method: '', discountId, code: NO_CODE, joiningFee: 'auto' });

export default function MemberMemberships({
  gymId,
  gym = null,
  entryId,
  name,
  readOnly,
  clockFormat,
  onChanged,
  nothingNow = null,
  managesTypes = true,
  membershipsTo = null,
  addNow = false,
  /** With `addNow`: the line of the price list to pick already, where it is still sold (Q1: what a lead asked for on the
   *  page). */
  addType = null,
  /** Opened by Take payment on Failed payments (18d-iii-ii-b): { membershipId, feeBillId }, the
   *  bill whose Record payment is open already, once, when their memberships have loaded. */
  payNow = null,
  refundNow = null,
  /** Opened by Overview's Payments to review (18k-vi, M5): the line to bring into view, `bill:`, `fee:`, `purchase:` or
   *  `square:` and its id, once, when their memberships have loaded. */
  checkNow = null,
  /** How often the Terminal's box asks the server; the box's own unless a test says. */
  checkEveryMs,
  squareEveryMs = 30_000,
  /** The record has an email address: its memberships' agreements can be signed from an emailed link (18u-ii-b). */
  hasEmail = false,
  /** A Terminal payment asked to keep the card: Card on file reads again (18d-vi-c). */
  onCardAsked = null,
  /** Told this box's answer each time it changes, null while there is none: the strip under the
   *  person's name reads it (V2a), so the two never disagree. */
  onHeld = null,
  /** A press of the strip's button (V2a): { n, what: 'pay' | 'add' | 'agreement', membershipId, feeBillId },
   *  `n` new each press. It opens the box this box's own button opens, and brings it into view. */
  stripAsk = null,
  /** A number the person's page changes when it has saved what this answer reads (their payer, their details): it is read again. */
  readAgain = 0,
  /** The place under that strip (33e): Record payment pressed there opens there, not down in the bills. Null: it opens in the bill. */
  paySlot = null,
}) {
  const payMethods = paymentMethodsFor(gym?.country);
  /** The answer on screen, and the record it is about: never shown under another. */
  const [held, setHeld] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  /** What is open: null, { what: 'add' } or { what, id } for a question on one membership. */
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  /** Add or Change membership's answers as its panel opened with them: Close asks first once one has changed. */
  const [startedAs, setStartedAs] = useState(null);
  const addFormId = useId();
  const changeFormId = useId();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  /** Undo cancellation's box (18l-ii-b): { id, ask, error, requestKey }, read when it opens. */
  const [undoAsk, setUndoAsk] = useState(null);
  /** Close payment page (18k-ii-a), on one membership: { membershipId, busy, said }, said in the place it was pressed. */
  const [appClose, setAppClose] = useState(null);
  /** The notice that says a card was not kept from a Terminal payment: Open Card on file is offered under that notice alone. */
  const [cardNotKept, setCardNotKept] = useState(null);
  const [chargesStarted, setChargesStarted] = useState(null);
  /** Where `notice` belongs when it is about one payment: { paymentId, line, sent }, said under that payment, where it was pressed.
   *  `sent`: Square's answer to a Refund to card, so the sentence follows the refund. */
  const [saidAt, setSaidAt] = useState(null);
  /** Refund to card is on its way to Square: its box in the middle stays open until Square answers. */
  const [cardSending, setCardSending] = useState(false);
  const [refusal, setRefusal] = useState(null);
  const [showPast, setShowPast] = useState(false);
  /** The membership whose agreement box is open (18u-i): { id, justGiven }, or null. */
  const [agreementFor, setAgreementFor] = useState(null);
  /** The membership whose agreement a member is signing on this screen, as it was drawn, or null. */
  const [signingOn, setSigningOn] = useState(null);
  /** The receipt open under its payment or refund, by its number. */
  const [receiptFor, setReceiptFor] = useState(null);
  const toggleReceipt = (number) => setReceiptFor((was) => (was === number ? null : number));
  /** The classes a cancel would end, when the server asked: { id, later, ending, all, moved }.
   *  `moved`: asked again after the box's own button, since the classes had changed. */
  const [ending, setEnding] = useState(null);
  // The cancel last sent, so the bookings it would end are confirmed with the same choice (18v-i).
  const cancelSent = useRef(null);
  // Why a member is let out of their contract, picked in the Cancel box (18v-i).
  const [release, setRelease] = useState({ reason: '', tried: false });
  /** The Record payment form: { requestKey, amount, method, tried }, for the membership in `open`. */
  const [payForm, setPayForm] = useState(null);
  /** Where Record payment was pressed (33e): its box opens there, through the Terminal's wait, and what it said stays
   *  there: { strip, id, periodIndex, feeBillId }. `strip`: under the strip below their name; otherwise inside the bill
   *  or fee it is for. Null once anything else has been done. */
  const [payAt, setPayAt] = useState(null);
  /** Where Record payment was, once its Cancel is pressed: the button it was opened with has the keys again. */
  const payLeft = useRef(null);
  useEffect(() => {
    const at = payLeft.current;
    if (open !== null || at === null) return;
    payLeft.current = null;
    const from =
      at.strip && paySlot !== null
        ? paySlot.previousElementSibling?.querySelector('button')
        : document.querySelector(`[data-held-id="${at.id}"] [data-pays="${String(at.feeBillId ?? at.periodIndex)}"]`);
    from?.focus({ preventScroll: true });
  }, [open, paySlot]);
  /** The Void bill box: { reason, tried }, for the membership in `open`. */
  const [billForm, setBillForm] = useState(null);
  /** The Record a refund form: { paymentId, requestKey, amount, method, reason, tried }. */
  const [refundForm, setRefundForm] = useState(null);
  /** The Void payment and Void refund boxes: { reason, tried }, for the membership in `open`. */
  const [voidForm, setVoidForm] = useState(null);
  // The Freeze box's tick for its fee (18z): ticked each time the box opens.
  const [freezeCharge, setFreezeCharge] = useState(true);
  /** What staff pressed in each membership's year of bills, by its id: { month, period, line } (`monthOnView`; 33e-ii).
   *  `line`: the bill open in a month with several, null for none; undefined: the one to be paid. */
  const [billsAt, setBillsAt] = useState({});
  const lookAt = (id, at) => setBillsAt((was) => ({ ...was, [id]: at }));
  const lookAtBill = (m, bill) => lookAt(m.id, { month: billMonth(bill), period: null, line: bill.id });
  const lookAtPayment = (m, paymentId) => {
    const bill = billOfPayment(m, paymentId);
    if (bill !== null) lookAtBill(m, bill);
  };
  /** View bill's button goes as it is pressed: the bill it opened has the keys next. */
  const billLookedAt = useRef(null);
  const viewBill = (m, bill) => {
    billLookedAt.current = bill.id;
    lookAtBill(m, bill);
  };
  useEffect(() => {
    if (billLookedAt.current === null) return;
    document.querySelector(`[data-bill="${billLookedAt.current}"]`)?.focus();
    billLookedAt.current = null;
  }, [billsAt]);
  /** The years of bills read since the page's own answer, and those that could not be: `withYears`; { [key]: the answer it
   *  was asked after }. `yearAsked`: the answer each was last asked after, so each is asked for once. */
  const [years, setYears] = useState({});
  const [yearsFailed, setYearsFailed] = useState({});
  const yearAsked = useRef({});
  /** Overview's Refund, on a payment older than the bills the page was sent, once its year has been looked for:
   *  { for: refundNow, failed }. `failed`: it could not be read, so nothing is known of the payment. */
  const [refundLooked, setRefundLooked] = useState(null);
  /** A fee's own form (18h-i): { what: 'payFee' | 'waiveFee' | 'voidFeePayment', billId,
   *  requestKey, method, tried }, for the membership in `open`. */
  const [feeForm, setFeeForm] = useState(null);
  /** The Change membership box (18x): { requestKey, typeId, when, paid, method }, for the membership in `open`. */
  const [changeDraft, setChangeDraft] = useState(null);
  const addedNow = useRef(false);
  /** Take payment on Terminal (18d-vi-a): the Terminals a bill can be paid on, and the payment the
   *  open box follows, { membershipId, feeBillId, payment, terminalId }, until it ends. `feeBillId`:
   *  a late cancel or no-show fee's (18d-vi-b-i), whose box is drawn under that fee. */
  const [terminals, setTerminals] = useState({ entryId: null, list: [], square: 'not_offered', isOwner: false, cardOnFile: null, keepsCard: false });
  const routed = useInRouterContext();
  const paymentsTo = routed ? placeFor(gym?.slug, viewerPrivileges(gym), 'payments') : null;
  // Booking rules, where a gym stops new bookings while a payment is overdue (17i).
  const bookingRulesTo = routed ? placeFor(gym?.slug, viewerPrivileges(gym), 'overdueBookings') : null;
  const [terminalPay, setTerminalPay] = useState(null);
  /** Charge card on file (18d-iii-i): a press that did not take the money, said in its own box:
   *  { membershipId, feeBillId, line }. */
  const [chargeSaid, setChargeSaid] = useState(null);
  /** Counts each opening of a Record payment box: the Terminals and the card on file are read again
   *  then, so a card saved in Card on file a moment before is offered (18d-iii-i). */
  const [payOpened, setPayOpened] = useState(0);
  /** The server's answer as the page's own reads got it, kept as it arrives: what a read after live
   *  news is compared with (Stage 4 item 18), so news that comes before the page has drawn the
   *  first answer still knows what changed. */
  const lastAnswer = useRef(null);
  /** Numbers each read of the memberships, the first one too: an answer is drawn unless a newer one
   *  already is, so a newer read that fails leaves the older answer on screen. */
  const readSeq = useRef(0);
  const drawnSeq = useRef(0);
  /** The membership a press of a box got no sure answer for (M2), as { id }: a box opened on it before the page has read
   *  the person again cannot confirm either. Only a read started after it was set clears it: that read shows what the press
   *  did. `unsureNow` is the same, for a read to note as it starts. */
  const [unsure, setUnsure] = useState(null);
  const unsureNow = useRef(null);
  useEffect(() => {
    unsureNow.current = unsure;
  });

  useEffect(() => {
    let live = true;
    const asked = ++readSeq.current;
    const markAtStart = unsureNow.current;
    orgService.getHeldMemberships(gymId, entryId).then(
      (res) => {
        if (!live || asked <= drawnSeq.current) return;
        drawnSeq.current = asked;
        // Started after an unsure press: it shows what that press did, so boxes opened from now start fresh.
        if (markAtStart !== null) setUnsure((u) => (u === markAtStart ? null : u));
        lastAnswer.current = JSON.stringify({ entryId, ...res.data });
        setHeld({ entryId, ...res.data });
      },
      (err) => {
        if (live) setLoadError(errorText(err, "We couldn't load this person's memberships."));
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, entryId, attempt]);

  /** The server's answer, and the same with the years of bills read since. */
  const answered = held !== null && held.entryId === entryId ? held : null;
  const shown = useMemo(() => withYears(answered, years), [answered, years]);
  /** The same without the years read before that answer: how things stand now, for anything still to be done (`readSince`). */
  const standing = useMemo(() => withYears(answered, readSince(answered, years)), [answered, years]);
  useEffect(() => {
    onHeld?.(answered);
  }, [onHeld, answered]);
  /** The month of a membership's bills on view. */
  const monthOf = (m) => monthOnView(m.billing, billsAt[m.id]);
  /** One year of a membership's bills, asked for by the year or by a payment on one of its bills. Resolves to whether the
   *  server answered: that there is no such payment is an answer. */
  const readYear = (after, membershipId, asked) => {
    const keep = (year, bills) => {
      yearAsked.current[`${membershipId}:${year}`] = after;
      setYears((was) => ({ ...was, [membershipId]: { ...was[membershipId], [year]: { of: after, bills } } }));
    };
    if (asked.year !== undefined) yearAsked.current[`${membershipId}:${asked.year}`] = after;
    return orgService.getMembershipBillsOfYear(gymId, entryId, membershipId, asked).then(
      (res) => {
        // A newer read of the same year has been asked for since: that one is drawn.
        if (asked.year !== undefined && yearAsked.current[`${membershipId}:${asked.year}`] !== after) return true;
        keep(String(res.data.year), res.data.bills);
        return true;
      },
      (err) => {
        if (asked.year !== undefined) setYearsFailed((was) => ({ ...was, [`${membershipId}:${asked.year}`]: after }));
        return errorStatus(err) === 404;
      },
    );
  };
  // A month with bills the page was not sent: its year is read, and again after each newer answer while it is on view.
  const monthsToRead = (shown?.memberships ?? [])
    .flatMap((m, i) => {
      const sent = answered.memberships[i].billing;
      const month = sent === null || billedOnceAYear(m) ? null : monthOf(m);
      return month === null || holdsMonth(sent, month) ? [] : [`${m.id}:${month.slice(0, 4)}`];
    })
    .join(' ');
  const readYearNow = useRef(readYear);
  useEffect(() => {
    readYearNow.current = readYear;
  });
  useEffect(() => {
    if (answered === null || monthsToRead === '') return;
    for (const key of monthsToRead.split(' ')) {
      const [membershipId, year] = key.split(':');
      if (yearAsked.current[key] !== answered) void readYearNow.current(answered, membershipId, { year });
    }
  }, [answered, monthsToRead]);
  // Live updates (ROADMAP Stage 4 item 18): when the person signs from an emailed link in another
  // window or on their phone, or another member of staff changes their memberships, the server tells
  // this page and it reads them again, quietly; and again when its line opens after being away, or
  // when staff come back to a tab that had no line. An answer that changed tells the person's page
  // and the Members list behind it too, as a change made here does, so the two never disagree.
  /** What is on screen: a save made here is drawn already, and its own news changes nothing. */
  const shownNow = useRef(null);
  useEffect(() => {
    shownNow.current = answered;
  });
  // A refund to the card still with Square: the worker's answer tells no page, so this one reads again every 30 seconds, for
  // at most 15 minutes, and again whenever staff come back to it (CLAUDE.md §4, Pages stay current by themselves). The year on
  // view counts while it is read again: without it the wait would stop and start afresh at every answer, and never end.
  const waitingOnSquare = waitsOnSquare(withYears(answered, readSince(answered, years, monthsToRead.split(' ')))?.memberships);
  const readQuietly = useRef(() => undefined);
  useEffect(() => {
    if (!waitingOnSquare) return undefined;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > 15 * 60_000) {
        clearInterval(timer);
        return;
      }
      readQuietly.current();
    }, squareEveryMs);
    return () => clearInterval(timer);
  }, [waitingOnSquare, squareEveryMs]);
  /** Why the server will not open the line: said under the heading until it opens. */
  const [liveRefused, setLiveRefused] = useState(null);
  useLiveNews(gymId, (message) => {
    if (message.what === 'refused') {
      setLiveRefused(message.message);
      return;
    }
    if (message.what === 'ready') setLiveRefused(null);
    const readAll = message.what === 'ready' || message.what === 'cameBack';
    // `people`: their age, or joining or leaving the app, decides where they may sign.
    if (!readAll && message.what !== 'people' && !(message.what === 'memberships' && message.entryId === entryId)) return;
    readQuietly.current();
  });
  const readAgainSeen = useRef(readAgain);
  useEffect(() => {
    if (readAgainSeen.current === readAgain) return;
    readAgainSeen.current = readAgain;
    readQuietly.current();
  }, [readAgain]);
  useEffect(() => {
    readQuietly.current = () => {
      const asked = ++readSeq.current;
      const markAtStart = unsureNow.current;
      orgService.getHeldMemberships(gymId, entryId).then(
        (res) => {
          if (asked <= drawnSeq.current) return;
          drawnSeq.current = asked;
          if (markAtStart !== null) setUnsure((u) => (u === markAtStart ? null : u));
          const next = { entryId, ...res.data };
          const now = JSON.stringify(next);
          const before = lastAnswer.current;
          lastAnswer.current = now;
          setHeld(next);
          const drawn = shownNow.current === null ? null : JSON.stringify(shownNow.current);
          if (before !== null && before !== now && drawn !== now) onChanged?.();
        },
        () => undefined,
      );
    };
  });
  const canBillHere = shown?.canBill === true;
  useEffect(() => {
    if (!canBillHere) return undefined;
    let live = true;
    orgService.getTerminalPayments(gymId, entryId).then(
      (res) => {
        if (!live) return;
        const now = { terminals: res.data.terminals, cardOnFile: res.data.cardOnFile ?? null };
        setTerminals({ entryId, list: now.terminals, square: res.data.square, isOwner: res.data.isOwner, cardOnFile: now.cardOnFile, keepsCard: res.data.keepsCard === true });
        // A payment is never sent by a way, a card or a Terminal other than the one staff chose.
        setPayForm((f) => heldAgainst(f, now));
        setFeeForm((f) => heldAgainst(f, now));
        // One waiting for this person, pressed here before or on another screen: its box is open.
        const waiting = res.data.waiting[0];
        if (waiting !== undefined) {
          // The bill it is for, as this page reads it now: Try again sends no other (M2).
          const periodIndex = waiting.feeBillId === null ? (shownNow.current?.memberships.find((x) => x.id === waiting.membershipId)?.billing?.pay?.periodIndex ?? null) : null;
          setTerminalPay((was) => was ?? { membershipId: waiting.membershipId, feeBillId: waiting.feeBillId, payment: waiting, periodIndex });
          setOpen((was) => was ?? { what: 'terminalPay', id: waiting.membershipId });
          if (periodIndex !== null) lookAt(waiting.membershipId, { month: null, period: periodIndex });
          // Where it was pressed, only if that is the bill or the fee it is for.
          const isFor = (at) => at.id === waiting.membershipId && at.feeBillId === waiting.feeBillId && (waiting.feeBillId !== null || at.periodIndex === periodIndex);
          setPayAt((was) => (was !== null && isFor(was) ? was : { strip: false, id: waiting.membershipId, periodIndex, feeBillId: waiting.feeBillId }));
        }
      },
      // Without them the form offers only the ways recorded by hand.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gymId, entryId, canBillHere, attempt, payOpened]);
  const terminalList = terminals.entryId === entryId ? terminals.list : [];
  // The card Record payment can charge, theirs or their payer's (18d-iii-i).
  const cardOnFile = terminals.entryId === entryId ? terminals.cardOnFile : null;
  /** Record payment's ways: the gym's Terminal, then the card on file, then the ways recorded by hand. */
  const payMethodsWithSquare = [
    ...(terminalList.length > 0 ? [{ value: TERMINAL_METHOD, label: 'Card on Terminal' }] : []),
    ...(cardOnFile !== null ? [{ value: CARD_ON_FILE_METHOD, label: cardOnFileLabel(cardOnFile), disabled: cardOnFile.stopped === true }] : []),
    ...payMethods,
  ];
  /** A way chosen in a form, with the card it was chosen for. */
  const wayChosen = (method) => ({ method, cardRef: cardOnFile?.ref });
  /** Which Terminal, where the gym has several; `form` holds its id. */
  const renderTerminalPick = (form, setForm) => (
    <PickField
      label="Terminal"
      placeholder="Choose one"
      options={terminalList.map((t) => ({ value: t.id, label: cardTerminalSerial(t) === null ? payTerminalName(t) : `${payTerminalName(t)} · ${cardTerminalSerial(t)}` }))}
      value={form.terminalId ?? ''}
      onChange={(terminalId) => setForm((f) => ({ ...f, terminalId }))}
    />
  );
  // Square not set up yet (18x, Kd 2026-10-22): the payment forms say so, with Connect Square for the owner.
  const squareLine = terminals.entryId === entryId ? squareSetUpLine(terminals.square, terminals.isOwner, gym?.name ?? 'this gym') : null;
  const renderSquareLine = () =>
    squareLine === null ? null : (
      <div className="flex flex-wrap items-center gap-2" data-testid="held-connect-square">
        <span className="c-s14 c-t2">{squareLine.line}</span>
        {squareLine.button !== null && paymentsTo !== null ? (
          <Link to={paymentsTo} className={SMALL}>
            {squareLine.button}
          </Link>
        ) : null}
      </div>
    );
  // Opened by "Add membership" on the Members list's own row (21c-iii): the form is open
  // already, once, when their memberships have loaded.
  const addsNow = addNow && !readOnly && shown !== null && !shown.past;
  useEffect(() => {
    if (!addsNow || addedNow.current) return;
    addedNow.current = true;
    // The membership that ended last is picked already, where the gym still sells it:
    // staff change it only if the person is taking something else.
    const lastDayOf = (m) => m.view.endsOn ?? m.startsOn;
    const had = shown.memberships
      .filter((m) => !isLive(m))
      .sort((a, b) => (lastDayOf(a) < lastDayOf(b) ? 1 : lastDayOf(a) > lastDayOf(b) ? -1 : 0))
      .slice(0, 1)
      .find((m) => shown.types.some((t) => t.id === m.typeId));
    const form = addForm(shown.types, shown.today, giftId(shown));
    const asked = addType !== null && shown.types.some((t) => t.id === addType) ? addType : null;
    const picked = asked !== null ? { ...form, typeId: asked } : had === undefined || form.typeId !== '' ? form : { ...form, typeId: had.typeId };
    // What it opened with, so a change to it is asked about before the panel closes.
    setStartedAs(JSON.stringify(picked));
    setForm(picked);
    setOpen({ what: 'add' });
  }, [addsNow, shown, addType]);
  // Opened by Take payment on Failed payments: that bill's Record payment, as its own button
  // opens it, once their memberships have loaded, then brought into view.
  const [paidNow, setPaidNow] = useState(false);
  if (payNow !== null && !readOnly && shown !== null && !paidNow) {
    setPaidNow(true);
    const m = shown.memberships.find((x) => x.id === payNow.membershipId);
    const fee = m?.billing && payNow.feeBillId !== null ? (m.billing.fees ?? []).find((x) => x.id === payNow.feeBillId) : undefined;
    if (fee !== undefined) {
      setPayOpened((n) => n + 1);
      setFeeForm({ what: 'payFee', ...feePayDraft(fee, newRequestKey), tried: false });
      setVoidForm(null);
      setOpen({ what: 'payFee', id: m.id });
      setPayAt({ strip: false, id: m.id, periodIndex: null, feeBillId: fee.id });
    } else if (m?.billing && payNow.feeBillId === null && m.billing.pay !== null) {
      setPayOpened((n) => n + 1);
      setPayForm({ ...paymentDraft(m, newRequestKey), tried: false });
      setOpen({ what: 'pay', id: m.id });
      setPayAt({ strip: false, id: m.id, periodIndex: m.billing.pay.periodIndex, feeBillId: null });
      lookAt(m.id, { month: null, period: m.billing.pay.periodIndex });
    }
  }
  // Opened by Refund on Overview's Refunds to review: the box of that payment, as its own button opens it, or Void payment for a
  // fee paid by hand.
  const [refundedNow, setRefundedNow] = useState(false);
  // Its payment may be on a bill older than those the page was sent: that year is read first, once.
  const refundOn = refundNow === null || readOnly || shown === null || refundedNow || refundNow.voidFeeId !== null ? undefined : shown.memberships.find((x) => x.id === refundNow.membershipId);
  const refundNotHere = refundOn !== undefined && refundOn.billing !== null && refundOn.billing.billsNotShown > 0 && paymentOf(refundOn, refundNow.paymentId) === null;
  const refundLooks = refundNotHere && refundLooked?.for !== refundNow;
  // Once that has failed its box opens only from Try again, or from the payment itself: never by itself over what staff do next.
  const refundFailed = refundNow !== null && !refundedNow && refundLooked?.for === refundNow && refundLooked.failed;
  const refundAskedFor = (paymentId) => {
    if (paymentId === refundNow?.paymentId) setRefundedNow(true);
  };
  const looksFor = useRef(null);
  useEffect(() => {
    if (!refundLooks || looksFor.current === refundNow) return;
    looksFor.current = refundNow;
    void readYearNow.current(answered, refundNow.membershipId, { paymentId: refundNow.paymentId }).then((read) => setRefundLooked({ for: refundNow, failed: !read }));
  }, [refundLooks, refundNow, answered]);
  const lookAgainForRefund = () => {
    looksFor.current = null;
    setRefundLooked(null);
  };
  if (refundNow !== null && !readOnly && shown !== null && !refundedNow && !refundLooks && !refundFailed) {
    setRefundedNow(true);
    // A membership with a refund to give back has often ended, and sits in the earlier ones.
    setShowPast(true);
    const m = shown.memberships.find((x) => x.id === refundNow.membershipId);
    const fee = m?.billing && refundNow.voidFeeId !== null ? (m.billing.fees ?? []).find((x) => x.id === refundNow.voidFeeId && x.can.voidPaymentId !== null) : undefined;
    if (fee !== undefined) {
      setFeeForm({ what: 'voidFeePayment', ...feePayDraft(fee, newRequestKey), tried: false });
      setVoidForm({ reason: '', tried: false });
      setOpen({ what: 'voidFeePayment', id: m.id });
    } else if (m?.billing && refundNow.voidFeeId === null && paymentOf(m, refundNow.paymentId) !== null && !paidThroughSquare(paymentOf(m, refundNow.paymentId).method)) {
      // Paid by hand, on a membership cancelled in its cooling-off period (18v-iii): Record a refund, its reason picked.
      lookAtPayment(m, refundNow.paymentId);
      setRefundForm({ ...refundDraft(m, paymentOf(m, refundNow.paymentId), newRequestKey), reason: 'leaving', tried: false });
      setOpen({ what: 'refund', id: m.id });
    } else if (m?.billing && refundNow.voidFeeId === null && paymentOf(m, refundNow.paymentId) !== null) {
      lookAtPayment(m, refundNow.paymentId);
      setOpen({ what: 'cardRefund', id: m.id, paymentId: refundNow.paymentId });
    } else {
      setNotice(refundNow.voidFeeId === null ? `${REFUND_NOT_SHOWN} Check it in your Square Dashboard.` : REFUND_NOT_SHOWN);
    }
  }
  // Opened by Overview's Payments to review or Chargebacks: that line, brought into view. A payment to review is only ever said
  // on a membership that owes (its bill or fee), which is drawn with the ones in use even once it is over.
  const [checkedNow, setCheckedNow] = useState(false);
  if (checkNow !== null && shown !== null && !checkedNow) {
    setCheckedNow(true);
    // A chargeback is on a bill already paid, so its membership may be among the earlier ones.
    if (checkNow.startsWith('chargeback:')) setShowPast(true);
    // On a bill, or a chargeback on its payment: the month it stands in.
    for (const m of shown.memberships) {
      const bill = (m.billing?.bills ?? []).find((b) => checkNow === `square:${b.id}` || b.payments.some((p) => p.chargebacks.some((c) => checkNow === `chargeback:${c.id}`)));
      if (bill !== undefined) lookAtBill(m, bill);
    }
  }
  useEffect(() => {
    if (!checkedNow || checkNow === null) return;
    document.querySelector(`[data-check="${checkNow}"]`)?.scrollIntoView?.({ block: 'center' });
  }, [checkedNow, checkNow]);
  const scrolledNow = useRef(false);
  const payOpenNow = (paidNow && (open?.what === 'pay' || open?.what === 'payFee')) || (refundedNow && (open?.what === 'cardRefund' || open?.what === 'voidFeePayment' || open?.what === 'refund')) || (addsNow && open?.what === 'add');
  useEffect(() => {
    if (!payOpenNow || scrolledNow.current) return;
    scrolledNow.current = true;
    document.querySelector('[data-testid="held-pay"], [data-testid="held-fee-pay"], [data-testid="card-refund-box"], [data-testid="held-fee-void"], [data-testid="held-refund-form"], [data-testid="held-add"]')?.scrollIntoView?.({ block: 'center' });
  }, [payOpenNow]);
  // What their list says their membership is, where they do not hold it here.
  const listed = shown === null ? null : listedRow(shown.listed, name, managesTypes);
  // A box that sends staff to Memberships reads again when they come back to this tab, so
  // a type set up in another one is here to pick: while its button is on screen, on the
  // list's own row or in the Add membership form of a gym with no types.
  const sendsToMemberships =
    listed?.toMemberships === true ||
    (shown !== null && shown.types.length === 0 && (open?.what === 'add' || shown.memberships.length === 0));
  useCameBack(membershipsTo !== null && sendsToMemberships, () => setAttempt((n) => n + 1));
  /** The strip's last press this box has seen. A box drawn afresh (after Edit, or for another record) takes the
   *  press it was drawn with as seen, so only a new press opens anything. `askOpened`: the press it answered,
   *  whose box is brought into view. */
  const [askSeen, setAskSeen] = useState(stripAsk);
  const [askOpened, setAskOpened] = useState(null);
  useEffect(() => {
    // Record payment brings its own box into view, under the strip.
    if (askOpened === null || (askOpened.what === 'pay' && paySlot !== null)) return;
    const row = askOpened.membershipId === undefined ? null : document.querySelector(`[data-held-id="${askOpened.membershipId}"]`);
    (row ?? document.querySelector('[data-testid="held-add"]'))?.scrollIntoView?.({ block: 'center' });
  }, [askOpened, paySlot]);

  if (loadError !== null && shown === null) {
    return (
      <section className="c-card px-4 py-3 md:px-5 md:py-4 flex flex-col gap-2" data-testid="held-memberships">
        <h3 className="c-h2">Memberships</h3>
        <p className="c-s14 c-t2 m-0">{loadError}</p>
        <div>
          <button
            type="button"
            className={SMALL}
            onClick={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }
  if (shown === null) return null;
  /** The gym's price list, as it was when these memberships were read. */
  // Each with the gym's day of the month it bills everyone on (18y), as the Add box works it out.
  const types = shown.types.map((t) => ({ ...t, billDay: shown.billDay ?? null }));
  // A gym that sells nothing here yet, and a person holding nothing: the box says so, with the
  // button to Memberships for whoever may set them up (Kd, 2026-10-21: "there is no option to
  // sell membership did you dele that option").
  const nothingToSell = types.length === 0 && shown.memberships.length === 0;

  const today = shown.today;
  /** A bill of it can be paid now, or a fee of it is owed: one that is over and still owes
   *  is not folded away. */
  // One cancelled in its cooling-off period with money left to refund is not folded away either (18v-iii).
  const owes = (m) => m.billing !== null && (m.billing.pay !== null || feesOwed(m).length > 0 || m.billing.coolingOffRefund !== null);
  // One with a box open stays where it is, so a box whose bill was paid elsewhere says so instead of vanishing (M2).
  const boxOn = (m) => open !== null && open.id === m.id;
  // One being signed stays too, over or gone from the answer altogether: the page in the member's hands is drawn by its row.
  const staysPut = (m) => isLive(m) || owes(m) || boxOn(m) || signingOn?.id === m.id;
  const signingGone = signingOn !== null && !shown.memberships.some((m) => m.id === signingOn.id);
  const live = [...shown.memberships, ...(signingGone ? [signingOn] : [])].filter(staysPut);
  const over = shown.memberships.filter((m) => !staysPut(m));
  const canAct = !readOnly && !shown.past;
  // Two or more, earlier ones counted: each has a box of its own, or one reads as part of the one above it (Kd, 2026-12-30).
  const apart = live.length + over.length > 1;

  // Where Record payment's box stands, and what it said (33e). A membership folded away once it is paid says it at the top.
  const payOn = payAt === null ? undefined : (payAt.strip && paySlot !== null) || showPast ? shown.memberships.find((x) => x.id === payAt.id) : live.find((x) => x.id === payAt.id);
  const payBill = payOn === undefined || payAt.feeBillId !== null ? undefined : (payOn.billing?.bills ?? []).find((b) => b.periodIndex === payAt.periodIndex);
  const payPlace =
    payOn === undefined
      ? null
      : payAt.strip && paySlot !== null
        ? 'strip'
        : payAt.feeBillId !== null
          ? ((payOn.billing?.fees ?? []).some((f) => f.id === payAt.feeBillId) ? 'fee' : 'under')
          : payBill !== undefined
            ? 'bill'
            : 'under';

  /** Once Record payment's box has closed with something to say, saved or refused for good: its bill's month is on view again,
   *  whatever month was pressed while the box was open, since that is where it is said. */
  const lookAtPaid = () => {
    if (payAt === null || payAt.feeBillId !== null) return;
    const { id, periodIndex } = payAt;
    setBillsAt((was) => ({ ...was, [id]: { month: payBill === undefined ? (was[id]?.month ?? null) : billMonth(payBill), period: periodIndex } }));
  };

  /** A box's own press whose outcome is not known (`pressOutcomeUnknown`): the box keeps that, so a change the page reads
   *  next is never said to be somebody else's, with nothing done (M2). */
  const BOX_PRESSES = ['pay', 'payFee', 'waiveFee', 'voidFeePayment', 'undo', 'cancelBill'];
  const markUnconfirmed = (what, membershipId) => {
    if (!BOX_PRESSES.includes(what)) return;
    const mark = (f) => (f === null ? f : { ...f, unconfirmed: true });
    if (what === 'pay') setPayForm(mark);
    else if (what === 'undo') setVoidForm(mark);
    else if (what === 'cancelBill') setBillForm(mark);
    else setFeeForm(mark);
    // And any box opened on this membership before the page reads it again (Back, then a fresh box).
    if (membershipId !== null && membershipId !== undefined) setUnsure({ id: membershipId });
  };
  /** What a box opening on this membership carries: unconfirmed while a press on it is still unsure. */
  const unsureFor = (m) => (unsure !== null && unsure.id === m.id ? { unconfirmed: true } : {});

  /** A write: its answer is kept for the person it was asked about. `said` is the line
   *  shown when it is done, where the press has its own. */
  const run = async (what, m, work, said = null) => {
    const asked = entryId;
    const before = new Set((held?.memberships ?? []).map((x) => x.id));
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    if (what !== 'pay' && what !== 'payFee') setPayAt(null);
    try {
      const res = await work();
      setHeld({ entryId: asked, ...res.data });
      // A write answered: its data is newer than any unsure press, so boxes opened from now start fresh.
      setUnsure(null);
      // A membership just given is signed there and then, where the business asks for the
      // agreement its line of the price list uses (18u-i, 18u-ii-a): its box opens under it, with Sign later.
      if (what === 'give') {
        const given = res.data.memberships.find((x) => !before.has(x.id) && x.agreement === null && x.agreementAsked === true);
        setAgreementFor(given === undefined ? null : { id: given.id, justGiven: true });
      }
      setOpen(null);
      setForm(null);
      setEnding(null);
      setPayForm(null);
      setBillForm(null);
      setRefundForm(null);
      setVoidForm(null);
      setFeeForm(null);
      setChangeDraft(null);
      // What a press says when done may read the server's answer (a void's "owes … again").
      setNotice(typeof said === 'function' ? said(res.data) : (said ?? doneWords(what, m)));
      if (what === 'pay') lookAtPaid();
      // The list behind this page says what the person holds (23a-i): it reads again.
      onChanged?.();
    } catch (err) {
      if (pressOutcomeUnknown(err)) markUnconfirmed(what, m?.id);
      // Classes are booked with it: the box names them and waits for its own button.
      const booked = m === null ? null : membershipBookingsAsked(err);
      if (booked !== null) {
        setEnding({
          id: m.id,
          what,
          later:
            what === 'cancelContract'
              ? (m.view.can.cancelAtContractEnd ?? true)
              : what === 'cancelNotice'
                ? (m.view.can.cancelAfterNotice ?? true)
                : what === 'cancelEarly'
                  ? ((d) => (d !== null && d > today ? d : false))(m.view.can.leaveEarly?.endsOn ?? null)
                  : what === 'cancelLater',
          change: what === 'change',
          ending: booked,
          all: false,
          moved: ending !== null && ending.id === m.id,
        });
        return;
      }
      setEnding(null);
      setRefusal(errorText(err, "We couldn't save that. Please try again."));
      // A discount refused or changed: read the discounts again, and keep the form open.
      const code = errorCode(err);
      if (what === 'give' && typeof code === 'string' && (code.startsWith('discount_') || code === 'membership_discount_changed' || code === 'membership_price_changed' || code === 'membership_minimum_term_changed' || code === 'membership_notice_changed' || code === 'membership_leave_fee_changed' || code === 'membership_cooling_off_changed')) {
        setAttempt((n) => n + 1);
      }
      // The gym's billing day changed (18y): read it again, and keep the box open with its new total.
      if (code === 'membership_bill_day_changed') setAttempt((n) => n + 1);
      // The gym's freeze fee changed (18z): read it again, and keep the box open with the new fee.
      if (code === 'membership_freeze_fee_changed') setAttempt((n) => n + 1);
      // Somebody else changed it first: show it as it is now.
      if (STALE_CODES.includes(errorCode(err))) {
        if (what === 'pay') lookAtPaid();
        setOpen(null);
        setPayForm(null);
        setBillForm(null);
        setRefundForm(null);
        setVoidForm(null);
        setFeeForm(null);
        setChangeDraft(null);
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const change = (what, m, path, body) => {
    if (path === 'cancel') cancelSent.current = body;
    return run(what, m, () => orgService.changeHeldMembership(gymId, entryId, m.id, path, body));
  };

  const ask = (what, m) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    // Void payment and Undo mark paid keep what they were opened for (M2), and the bill it is on.
    const undo = what === 'undo' ? undoTarget(m) : null;
    setVoidForm({ reason: '', tried: false, undo: undo === null ? null : { ...undo, billId: undo.kind === 'payment' ? (billOfPayment(m, undo.paymentId)?.id ?? null) : null }, ...unsureFor(m) });
    setFreezeCharge(true);
    setRelease({ reason: '', tried: false });
    setOpen({ what, id: m.id });
  };

  const startAdd = () => {
    setNotice(null);
    setRefusal(null);
    const fresh = addForm(types, today, giftId(shown));
    setStartedAs(JSON.stringify(fresh));
    setForm(fresh);
    setOpen({ what: 'add' });
  };


  /** `strip`: pressed in the strip under their name. */
  const startPay = (m, strip = false) => {
    setPayOpened((n) => n + 1);
    setPayAt({ strip, id: m.id, periodIndex: m.billing?.pay?.periodIndex ?? null, feeBillId: null });
    // Its bill's month comes on view; with no bill yet, the one on view stays until the payment has made it.
    if (m.billing !== null) lookAt(m.id, { month: monthOf(m), period: m.billing.pay?.periodIndex ?? null });
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    setPayForm({ ...paymentDraft(m, newRequestKey), tried: false, ...unsureFor(m) });
    setOpen({ what: 'pay', id: m.id });
  };

  const startChange = (m) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    const fresh = changeForm(types, m);
    setStartedAs(JSON.stringify(fresh));
    setChangeDraft(fresh);
    setOpen({ what: 'change', id: m.id });
  };

  /** Undo cancellation (18l-ii-b): its box opens under the membership and reads what undoing it would do. */
  const startUndoCancel = (m) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    const asked = { id: m.id, ask: null, error: null, requestKey: newRequestKey() };
    setUndoAsk(asked);
    setOpen({ what: 'undoCancel', id: m.id });
    orgService.getUndoCancel(gymId, entryId, m.id).then(
      (res) => setUndoAsk((u) => (u === null || u.requestKey !== asked.requestKey ? u : { ...u, ask: res.data })),
      (err) => setUndoAsk((u) => (u === null || u.requestKey !== asked.requestKey ? u : { ...u, error: errorText(err, "We couldn't read this membership. Please try again.") })),
    );
  };

  const renderUndoCancel = (m) => {
    if (undoAsk === null || undoAsk.id !== m.id) return null;
    const ask = undoAsk.ask;
    const choice = ask?.choice ?? null;
    return (
      <div className="c-inbox flex flex-col gap-2" data-testid="held-ask-undoCancel">
        {ask === null ? (
          undoAsk.error === null ? (
            <p className="c-s14 c-t2 m-0 flex items-center gap-2">
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
              Reading this membership…
            </p>
          ) : (
            <p className="c-s14 c-t1 m-0" role="alert">
              {undoAsk.error}
            </p>
          )
        ) : (
          <>
            <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{ask.question}</p>
            {(choice?.lines ?? []).map((line) => (
              <p key={line} className="c-s14 c-t2 m-0">
                {line}
              </p>
            ))}
            {ask.notes.map((note) => (
              <p key={note} className="c-s14 c-w5 c-t1 m-0" data-testid="held-undo-cancel-note">
                {note}
              </p>
            ))}
          </>
        )}
        <div className="c-inbox-a">
          {choice !== null ? (
            <button
              type="button"
              className={MAIN}
              disabled={busy}
              onClick={() =>
                void run('undoCancel', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'undo-cancel', { requestKey: undoAsk.requestKey, key: choice.key }), undoCancelDoneLine(m.typeName))
              }
            >
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {choice.button}
            </button>
          ) : null}
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            {choice !== null ? UNDO_CANCEL_WORDS.dismiss : 'Close'}
          </button>
        </div>
      </div>
    );
  };

  const startCancelBill = (m) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    // The bill it voids, kept as it opens (M2).
    setBillForm({ reason: '', tried: false, billId: m.billing?.cancel?.billId ?? null, ...unsureFor(m) });
    const bill = billToCancel(m);
    if (bill !== null) lookAtBill(m, bill);
    setOpen({ what: 'cancelBill', id: m.id });
  };

  const startRefund = (m, paymentId) => {
    const payment = paymentOf(m, paymentId);
    if (payment === null) return;
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    refundAskedFor(paymentId);
    lookAtPayment(m, paymentId);
    setRefundForm({ ...refundDraft(m, payment, newRequestKey), tried: false });
    setOpen({ what: 'refund', id: m.id });
  };

  /** Refund on a membership cancelled in its cooling-off period (18v-iii): the box of the payment the server named,
   *  Refund to card where Square took it, else Record a refund with its reason picked. */
  const startCoolingOffRefund = (m) => {
    const paymentId = m.billing?.coolingOffRefund?.paymentId ?? null;
    const payment = paymentId === null ? null : paymentOf(m, paymentId);
    if (payment === null) return;
    if (paidThroughSquare(payment.method)) {
      startCardRefund(m, paymentId);
      return;
    }
    startRefund(m, paymentId);
    setRefundForm((f) => (f === null ? f : { ...f, reason: 'leaving' }));
  };

  /** Refund to card (18d-iv-a): its box opens under the payment, and asks Square about it. */
  const startCardRefund = (m, paymentId) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    refundAskedFor(paymentId);
    lookAtPayment(m, paymentId);
    setOpen({ what: 'cardRefund', id: m.id, paymentId });
  };

  const askVoidRefund = (m, paymentId, refundId) => {
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    lookAtPayment(m, paymentId);
    setVoidForm({ reason: '', tried: false });
    setOpen({ what: 'voidRefund', id: m.id, paymentId, refundId });
  };

  const close = () => {
    payLeft.current = open !== null && PAY_BOXES.has(open.what) ? payAt : null;
    setRefusal(null);
    setUndoAsk(null);
    setChargeSaid(null);
    setTerminalPay(null);
    setOpen(null);
    setForm(null);
    setEnding(null);
    setPayForm(null);
    setBillForm(null);
    setRefundForm(null);
    setVoidForm(null);
    setFeeForm(null);
    setChangeDraft(null);
    setStartedAs(null);
  };

  /** A question box drawn in the middle, its own buttons kept; Escape and pressing outside are its Keep it. */
  const middle = (box, label = undefined) =>
    box === null ? null : (
      <MiddleBox onClose={close} busy={busy} error={refusal} label={label}>
        {box}
      </MiddleBox>
    );

  /** Drawn in place of a box whose bill, fee or payment changed while it was open (M2): nothing is
   *  sent, and Open again opens a fresh box on what stands now, where there is one. */
  const renderChanged = (line, again) => (
    <div ref={intoView} className="c-inbox flex flex-col gap-3" data-testid="held-box-changed">
      <p className="c-inbox-t c-s15 c-w6 c-t1 m-0" role="alert">
        {line}
      </p>
      <div className="c-inbox-a">
        {again !== null ? (
          <button type="button" className={MAIN} disabled={busy} onClick={again}>
            {BOX_OPEN_AGAIN}
          </button>
        ) : null}
        <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
          Close
        </button>
      </div>
    </div>
  );
  /** Whether Record payment can open on this membership now. */
  const payOpens = (m) => !readOnly && m.billing !== null && m.billing.pay !== null && !appPageOpenOn(m);
  /** A fee's box whose fee is no longer listed (taken off meanwhile): the line it says, by what it was for. */
  const feeChangedLine = () =>
    feeForm.unconfirmed === true
      ? feeForm.what === 'waiveFee'
        ? BOX_UNCONFIRMED.feeWaive
        : feeForm.what === 'voidFeePayment'
          ? BOX_UNCONFIRMED.voidPayment
          : BOX_UNCONFIRMED.feePayment
      : feeForm.what === 'waiveFee'
      ? BOX_CHANGED.feeWaive
      : feeForm.what === 'voidFeePayment'
        ? BOX_CHANGED.voidPayment
        : feeForm.method === TERMINAL_METHOD
          ? BOX_CHANGED.feeTerminal
          : feeForm.method === CARD_ON_FILE_METHOD
            ? BOX_CHANGED.feeCharge
            : BOX_CHANGED.feeRecord;
  /** The bill a Void bill or Void payment box is open on, by its id, or null. */
  const boxBillOf = (here) =>
    here === null ? null : here.what === 'cancelBill' ? (billForm?.billId ?? null) : here.what === 'undo' && voidForm?.undo?.kind === 'payment' ? voidForm.undo.billId : null;
  /** The same for every box drawn inside a bill: Record payment's and the refund ones too. */
  const boxBillIn = (m) => {
    const here = open !== null && open.id === m.id ? open : null;
    if (here === null) return null;
    if (PAY_BOXES.has(here.what)) return payPlace === 'bill' && payAt.id === m.id ? payBill.id : null;
    const refunds = here.what === 'refund' ? refundForm?.paymentId : here.what === 'cardRefund' || here.what === 'voidRefund' ? here.paymentId : undefined;
    return refunds === undefined ? boxBillOf(here) : (billOfPayment(m, refunds)?.id ?? null);
  };
  /** What is drawn of a membership's bills, null where it has none: { month, rows, state } (33e-ii). `month`: the one on
   *  view, null for a short list. `rows`: its bills, newest first, each { bill, open, folds }: with several in the month each
   *  is a line that opens. The bill a box is open on stays, whatever month is pressed or read meanwhile (M2). */
  const billsView = (m) => {
    const billing = m.billing;
    if (billing === null || billing.bills.length === 0) return null;
    if (billedOnceAYear(m)) return { month: null, state: 'whole', rows: billing.bills.map((bill) => ({ bill, open: true, folds: false })) };
    const month = monthOf(m);
    const year = month.slice(0, 4);
    const sent = answered.memberships.find((x) => x.id === m.id)?.billing ?? billing;
    const read = { fresh: years[m.id]?.[year]?.of === answered, failed: yearsFailed[`${m.id}:${year}`] === answered };
    const { bills, state } = billsOfMonth(sent, billing, month, read);
    const boxId = boxBillIn(m);
    const paidId = payPlace === 'bill' && payAt.id === m.id ? payBill.id : null;
    // What a press has just said is under its bill: that one stays while its month is on view, though its year could not be
    // read again since.
    const saidId = notice !== null && saidAt?.line === notice ? (billOfPayment(m, saidAt.paymentId)?.id ?? null) : null;
    const stays = billing.bills.filter((b) => !bills.some((x) => x.id === b.id) && (b.id === boxId || (billMonth(b) === month && (b.id === paidId || b.id === saidId))));
    const several = (billing.months.find((x) => x.month === month)?.bills ?? 0) > 1;
    const pressed = billsAt[m.id]?.line;
    const line = pressed === undefined ? (bills.find((b) => b.periodIndex === billing.pay?.periodIndex)?.id ?? null) : pressed;
    const rows = [...bills, ...stays]
      .sort((a, b) => b.periodIndex - a.periodIndex)
      .map((bill) => {
        const folds = several && bill.id !== boxId && billMonth(bill) === month;
        return { bill, open: !folds || bill.id === line || bill.id === paidId, folds };
      });
    return { month, rows, state };
  };
  /** The bills not on view with something to see to that their month does not say (`paymentAsks`), each with its line. */
  const asksElsewhere = (m, view) =>
    view.month === null
      ? []
      : (standing.memberships.find((x) => x.id === m.id)?.billing?.bills ?? [])
          .filter((bill) => !view.rows.some((row) => row.open && row.bill.id === bill.id))
          .map((bill) => ({ bill, line: billAsksLine(bill) }))
          .filter(({ line }) => line !== null);
  /** Opens or closes one bill's line in a month with several. */
  const toggleBill = (m, { bill, open: isOpen }) => {
    // What was said when it was paid goes with it.
    if (isOpen && payPlace === 'bill' && payAt.id === m.id && payBill.id === bill.id) {
      setPayAt(null);
      setNotice(null);
    }
    lookAt(m.id, { month: billMonth(bill), period: null, line: isOpen ? null : bill.id });
  };
  /** A Void bill or Void payment box whose bill, or payment, is no longer on the membership's bills: it is drawn under
   *  the membership. A voided payment stays on its bill, crossed out, so the box stays under it. */
  const boxBillGone = (m) => {
    const here = open !== null && open.id === m.id ? open : null;
    if (here === null || !(here.what === 'cancelBill' || (here.what === 'undo' && voidForm?.undo?.kind === 'payment'))) return false;
    const id = boxBillOf(here);
    const bill = id === null ? undefined : (m.billing?.bills ?? []).find((b) => b.id === id);
    if (bill === undefined) return true;
    if (here.what === 'cancelBill') return false;
    return ![...bill.payments, ...(bill.voidedPayments ?? [])].some((p) => p.id === voidForm.undo.paymentId);
  };
  const FEE_BOXES = ['payFee', 'waiveFee', 'voidFeePayment'];
  /** The fee box open on this membership, where its fee is no longer listed. */
  const feeGone = (m) => open !== null && open.id === m.id && FEE_BOXES.includes(open.what) && feeForm !== null && !(m.billing?.fees ?? []).some((f) => f.id === feeForm.billId);

  /** A fee's own box, opened by its button: pay it, waive it, or void its payment. */
  const startFee = (m, what, fee, strip = false) => {
    if (what === 'payFee') setPayOpened((n) => n + 1);
    setPayAt(what === 'payFee' ? { strip, id: m.id, periodIndex: null, feeBillId: fee.id } : null);
    setNotice(null);
    setRefusal(null);
    setEnding(null);
    setFeeForm({ what, ...feePayDraft(fee, newRequestKey), tried: false, ...unsureFor(m) });
    // Void payment asks why in the box every void uses.
    setVoidForm(what === 'voidFeePayment' ? { reason: '', tried: false } : null);
    setOpen({ what, id: m.id });
  };

  // The strip under the name was pressed (V2a): the same box this box's own button opens.
  if (stripAsk !== null && stripAsk.n !== askSeen?.n) {
    setAskSeen(stripAsk);
    setAskOpened(stripAsk);
    const m = stripAsk.membershipId === undefined ? undefined : shown.memberships.find((x) => x.id === stripAsk.membershipId);
    if (stripAsk.what === 'add') {
      if (canAct && !nothingToSell) startAdd();
    } else if (stripAsk.what === 'agreement' && m !== undefined) {
      setAgreementFor({ id: m.id, justGiven: false });
    } else if (stripAsk.what === 'pay' && m !== undefined && !readOnly && m.billing !== null && !appPageOpenOn(m)) {
      const fee = stripAsk.feeBillId === null ? undefined : (m.billing.fees ?? []).find((x) => x.id === stripAsk.feeBillId && x.can.pay);
      if (fee !== undefined) startFee(m, 'payFee', fee, true);
      else if (stripAsk.feeBillId === null && m.billing.pay !== null) startPay(m, true);
    }
  }

  /** What stops a payment form, or why a card was refused: over its buttons, inside the bar that keeps them in sight. */
  const payFormSays = (stops, refused) => (
    <>
      {stops !== null ? (
        <span className="c-s14 w-full" style={{ color: 'var(--bad)' }} role="alert">
          {stops}
        </span>
      ) : null}
      {refused !== null ? (
        <span className="c-s14 w-full" style={{ color: 'var(--bad)' }} role="alert" data-testid="card-charge-said">
          {refused}
        </span>
      ) : null}
    </>
  );

  /** The box a fee's button opened, drawn inside that fee. */
  const renderFeeBox = (m, fee) => {
    const path = `fees/${encodeURIComponent(fee.id)}`;
    // Paid, waived or changed elsewhere while it was open (M2): said in its place, and nothing is sent.
    if (!busy && !feeStill(fee, feeForm)) {
      const again =
        feeForm.unconfirmed === true ? null
        : feeForm.what === 'payFee' ? (fee.can.pay && !readOnly ? () => startFee(m, 'payFee', fee, payAt?.strip) : null)
        : feeForm.what === 'waiveFee' ? (fee.can.waive && !readOnly ? () => startFee(m, 'waiveFee', fee) : null)
        : fee.can.voidPaymentId !== null && !readOnly ? () => startFee(m, 'voidFeePayment', fee) : null;
      const box = renderChanged(feeChangedLine(), again);
      return feeForm.what === 'payFee' ? box : middle(box);
    }
    if (feeForm.what === 'payFee') {
      const onTerminal = feeForm.method === TERMINAL_METHOD;
      const onCard = feeForm.method === CARD_ON_FILE_METHOD;
      const { problem, body } = onTerminal || onCard ? { problem: null, body: { requestKey: feeForm.requestKey, amountMinor: feeForm.amountMinor } } : feePayBody(feeForm, fee);
      const pickedTerminal = terminalToUse(terminalList, feeForm.terminalId);
      const terminalProblem = onTerminal && pickedTerminal === undefined ? 'Choose a Terminal.' : null;
      const said = chargeSaid !== null && chargeSaid.feeBillId === fee.id ? chargeSaid.line : null;
      const take = feeTakeWords(fee, m.currency);
      return (
        <form
          noValidate
          className="c-inbox flex flex-col gap-3"
          data-testid="held-fee-pay"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (body === null || terminalProblem !== null) {
              setFeeForm((f) => ({ ...f, tried: true }));
              return;
            }
            if (onTerminal) {
              void startTerminalFee(m, fee, pickedTerminal.id, body.requestKey, body.amountMinor);
              return;
            }
            if (onCard) {
              void chargeCard(m, fee, { requestKey: body.requestKey, amountMinor: body.amountMinor, cardRef: cardOnFile.ref });
              return;
            }
            void run('payFee', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, `${path}/payments`, body), feePaidWords(fee, m.currency));
          }}
        >
          <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{onTerminal || onCard ? take.title : `Record ${formatMinor(fee.amountMinor, m.currency)} for the ${MEMBER_FEE_WORDS[fee.fee].toLowerCase()}`}</p>
          {onTerminal ? <p className="c-s14 c-t2 m-0">{terminalPayDetail(name, take.about)}</p> : null}
          {onCard ? <p className="c-s14 c-t2 m-0">{cardOnFileDetail(cardOnFile, fee.amountMinor, m.currency, name)}</p> : null}
          <PayWays value={feeForm.method} onChange={(method) => setFeeForm((f) => ({ ...f, ...wayChosen(method) }))} choices={payMethodsWithSquare} />
          {cardOnFileStoppedLine(cardOnFile) !== null ? <p className="c-s14 c-t2 m-0">{cardOnFileStoppedLine(cardOnFile)}</p> : null}
          {onTerminal && asksTerminal(terminalList, feeForm.terminalId) ? renderTerminalPick(feeForm, setFeeForm) : null}
          <div className="c-inbox-a">
            {payFormSays(feeForm.tried ? (problem ?? terminalProblem) : null, said)}
            <button type="submit" className={MAIN} disabled={busy}>
              {busy ? (
                <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
              ) : onTerminal || onCard ? (
                <CreditCard aria-hidden="true" className="w-4 h-4" />
              ) : null}
              {onTerminal ? 'Take payment on Terminal' : onCard ? `Charge ${formatMinor(fee.amountMinor, m.currency)}` : 'Record payment'}
            </button>
            <button type="button" className={PLAIN} disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      );
    }
    if (feeForm.what === 'waiveFee') {
      const words = waiveFeeWords(fee, m.currency, name);
      return middle(
        <div className="c-inbox flex flex-col gap-3" data-testid="held-fee-waive">
          <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.question}</p>
          <p className="c-s14 c-t2 m-0">{words.detail}</p>
          <div className="c-inbox-a">
            <button
              type="button"
              className={DANGER}
              disabled={busy}
              onClick={() => void run('waiveFee', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, `${path}/waive`, {}), words.done)}
            >
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {words.button}
            </button>
            <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
              Keep it
            </button>
          </div>
        </div>
      );
    }
    // The payment the box named as it opened, never the one the page reads now (M2).
    const voidPath = `${path}/payments/${encodeURIComponent(feeForm.voidPaymentId)}/void`;
    const words = voidFeePaymentWords(fee, m.currency, name);
    return renderVoid(m, words, PAYMENT_VOID_CHOICES, 'held-fee-void', (body) =>
      run('voidFeePayment', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, voidPath, body), words.done),
    );
  };

  /** What a payment's ⋯ offers for giving its money back, on a period's bill or a fee (18d-iv-b-i). */
  const refundMenu = (m, p, acts) => {
    const items = [];
    if (acts && p.voided === null && p.toCard) items.push({ ...(p.method === 'cash_app' ? MENU_WORDS.cashAppRefund : MENU_WORDS.cardRefund), onPick: () => startCardRefund(m, p.id) });
    if (acts && p.voided === null && p.refundable) items.push({ ...(p.toCard ? MENU_WORDS.refundElsewhere : MENU_WORDS.refund), onPick: () => startRefund(m, p.id) });
    return items;
  };

  /** A payment's button: a payment taken through Square says Refund, in the word Square's own dashboard uses, so nobody has
   *  to guess it is there; a payment by hand says More. */
  const paymentMenu = (p, items) =>
    items.length === 0 ? null : (
      <MoreMenu
        label={p.toCard ? 'Refund' : 'More'}
        compact
        alignRight
        ariaLabel={p.toCard ? `Refund the payment of ${p.amount}` : `More for the payment of ${p.amount}`}
        items={items}
        disabled={busy}
      />
    );

  /** What a refund did, said under the payment it was pressed on: the page may be far from the top of the membership. */
  const saidUnder = (m, paymentId) => {
    if (notice === null || saidAt?.paymentId !== paymentId || saidAt.line !== notice) return null;
    const line = cardRefundSaidNow(saidAt.sent, paymentOf(m, paymentId), notice, saidAt.read !== paymentOf(m, paymentId));
    if (line === null) return null;
    return (
      <p className="c-s14 c-w5 m-0 flex items-center gap-2" style={{ color: 'var(--good)' }} role="status" data-testid="held-payment-said">
        <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
        {line}
      </p>
    );
  };

  /** Record a refund and Refund to card, drawn under the payment they are about. */
  const refundBoxUnder = (m, paymentId) => {
    const here = open !== null && open.id === m.id ? open : null;
    if (here === null) return null;
    if (here.what === 'refund' && refundForm !== null && refundForm.paymentId === paymentId) return renderRefund(m);
    if (here.what === 'cardRefund' && here.paymentId === paymentId) {
      const payment = paymentOf(m, paymentId);
      if (payment === null) return null;
      const fee = feeOfPayment(m, paymentId);
      // Escape or pressing outside, even while a Terminal waits: the page reads again, so it says where the refund stands.
      return (
        <MiddleBox
          onClose={() => {
            readQuietly.current();
            setOpen(null);
          }}
          busy={busy || cardSending}
          error={refusal}
          label={payment.method === 'cash_app' ? 'Refund to Cash App' : 'Refund to card'}
        >
        <CardRefundBox
          gymId={gymId}
          entryId={entryId}
          m={m}
          payment={payment}
          fee={fee === null ? null : feeRefundWords(fee)}
          name={name}
          live={isLive(m)}
          paymentsTo={paymentsTo}
          onClose={() => setOpen(null)}
          onNote={() => startRefund(m, paymentId)}
          onStopped={() => readQuietly.current()}
          onSending={setCardSending}
          onDone={(words, sent) => {
            setOpen(null);
            setPayAt(null);
            setSaidAt({ paymentId, line: words, sent, read: payment });
            setNotice(words);
            setAttempt((n) => n + 1);
            onChanged?.();
          }}
        />
        </MiddleBox>
      );
    }
    return null;
  };

  /** The refunds under a payment, each with its receipt and, for one noted by hand, Void refund. */
  const renderRefundLines = (m, p, acts) => {
    const here = open !== null && open.id === m.id ? open : null;
    return (
      <>
        {p.refunds.map((r) => (
          <div
            key={r.id}
            className={`${LINE} pl-3`}
            style={{ borderLeft: `2px solid ${r.voided === null ? 'var(--bad)' : 'var(--raise-line)'}` }}
            data-testid={r.voided === null ? 'held-refund' : 'held-voided-refund'}
          >
            <span className="c-s14 c-w6 whitespace-nowrap" style={r.voided === null ? { color: 'var(--bad)' } : VOIDED}>
              {r.amount}
            </span>
            <span className="c-s14 c-t2 md:flex-[1_1_10rem] min-w-0 flex flex-col">
              <span>{r.detail}</span>
              {r.note === null ? null : <span style={{ color: 'var(--warn)' }}>{r.note}</span>}
              {r.voided === null ? null : <span>{r.voided}</span>}
            </span>
            <span className="flex items-center gap-2 self-start md:self-auto">
              <button
                type="button"
                className={SMALL}
                aria-expanded={receiptFor === r.receiptNumber}
                aria-label={receiptButtonLabel(r.receiptNumber, `the refund of ${r.amount}`)}
                onClick={() => toggleReceipt(r.receiptNumber)}
              >
                {RECEIPT_BUTTON}
              </button>
              {acts && r.voided === null && p.voided === null && !r.toCard ? (
                <MoreMenu
                  label="More"
                  compact
                  alignRight
                  ariaLabel={`More for the refund of ${r.money}, receipt #${String(r.receiptNumber)}`}
                  items={[{ ...MENU_WORDS.voidRefund, danger: true, onPick: () => askVoidRefund(m, p.id, r.id) }]}
                  disabled={busy}
                />
              ) : null}
            </span>
          </div>
        ))}
        {p.refunds.some((r) => r.receiptNumber === receiptFor) ? <ReceiptBox gymId={gymId} gym={gym} number={receiptFor} onClose={() => setReceiptFor(null)} inMiddle /> : null}
        {here !== null && here.what === 'voidRefund' && voidForm !== null && here.paymentId === p.id ? renderVoidRefund(m) : null}
      </>
    );
  };

  /** A membership's late cancel and no-show fees (18h-i), each a box of its own under its
   *  bills: what it was for, Record payment and Waive fee while it is owed, and its payment
   *  with its receipt, Refund to card and Record a refund where Square took it (18d-iv-b-i), or
   *  Void payment where it was taken by hand. */
  const renderFees = (m) => {
    const fees = m.billing?.fees ?? [];
    if (fees.length === 0) return null;
    const acts = !readOnly && !(open !== null && open.id === m.id);
    const here = open !== null && open.id === m.id && feeForm !== null ? feeForm : null;
    const boxInFee = payBoxAt(m, 'fee');
    const SPLIT = { borderTop: '1px solid var(--line)' };
    return (
      <div className="flex flex-col gap-2 pt-2" data-testid="held-fees">
        <h5 className="c-h3">
          Fees
        </h5>
        <ul className="m-0 p-0 list-none flex flex-col gap-2">
          {fees.map((fee) => {
            const row = feeRow(fee, m.currency, today);
            const notes = [row.about, row.tax, row.when, row.waived].filter((line) => line !== null);
            return (
              <li
                key={row.id}
                className="flex flex-col rounded-[12px]"
                style={{ background: 'var(--inner)', borderLeft: `3px solid ${TONE_COLOURS[row.tone]}` }}
                data-testid="held-fee"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                  <span className="c-s14 c-w6 c-t1 flex-1" style={{ minWidth: 150 }}>
                    {row.title}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="c-s14 c-w6 c-t1 whitespace-nowrap">{row.amount}</span>
                    <span className={`c-tag ${TAG_TONES[row.tone]} whitespace-nowrap`}>{row.tag}</span>
                  </span>
                </div>
                <div className="flex flex-col px-3 pb-2.5">
                  {notes.map((line) => (
                    <span key={line} className="c-s14 c-t2" style={row.tone === 'red' && line === row.when ? { color: 'var(--bad)' } : undefined}>
                      {line}
                    </span>
                  ))}
                  {row.declined !== null ? (
                    <span className="c-s14 c-w5" style={{ color: 'var(--bad)' }} data-testid="held-fee-declined" data-check={`square:${row.id}`}>
                      {row.declined}
                    </span>
                  ) : null}
                  <ChargeStopHolder holder={row.stopHolder} gym={gym} />
                  {row.charging !== null ? <span className="c-s14 c-t2">{row.charging}</span> : null}
                </div>
                {renderFeeAppPaying(m, fee)}
                {row.payments.map((p) => (
                  <div key={p.id} className="flex flex-col gap-2 px-3 py-2" style={SPLIT} data-testid={p.voided === null ? 'held-fee-payment' : 'held-fee-voided-payment'}>
                    <div className={LINE}>
                      <span className="c-s14 c-w6 whitespace-nowrap" style={p.voided === null ? { minWidth: 84, color: 'var(--good)' } : { minWidth: 84, ...VOIDED }}>
                        {p.amount}
                      </span>
                      <span className="c-s14 c-t2 md:flex-[1_1_10rem] min-w-0 flex flex-col">
                        <span>{p.detail}</span>
                        {p.voided === null ? null : <span>{p.voided}</span>}
                      </span>
                      <span className="flex items-center gap-2 self-start md:self-auto">
                        <button
                          type="button"
                          className={SMALL}
                          aria-expanded={receiptFor === p.receiptNumber}
                          aria-label={receiptButtonLabel(p.receiptNumber, `the payment of ${p.amount}`)}
                          onClick={() => toggleReceipt(p.receiptNumber)}
                        >
                          {RECEIPT_BUTTON}
                        </button>
                        {(() => {
                          const items = refundMenu(m, p, acts);
                          if (acts && p.voided === null && p.id === row.voidPaymentId) {
                            items.push({ label: 'Void payment', hint: 'It was recorded by mistake. The fee is outstanding again.', danger: true, onPick: () => startFee(m, 'voidFeePayment', fee) });
                          }
                          return paymentMenu(p, items);
                        })()}
                      </span>
                    </div>
                    {p.cardRefund !== null ? (
                      <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }} data-testid="held-card-refund-open">
                        {p.cardRefund}
                      </span>
                    ) : null}
                    <ChargebackLines lines={p.chargebacks ?? []} gymId={gymId} said={chargesStarted} onStarted={readOnly ? null : (done) => { setChargesStarted(done); setAttempt((n) => n + 1); }} />
                    {receiptFor === p.receiptNumber ? <ReceiptBox gymId={gymId} gym={gym} number={p.receiptNumber} onClose={() => setReceiptFor(null)} inMiddle /> : null}
                    {saidUnder(m, p.id)}
                    {refundBoxUnder(m, p.id)}
                    {renderRefundLines(m, p, acts)}
                  </div>
                ))}
                {acts && (row.canPay || row.canWaive) ? (
                  <div className="flex flex-wrap gap-2 px-3 py-2.5" style={SPLIT}>
                    {row.canPay ? (
                      <button type="button" className={PAY} disabled={busy} data-pays={fee.id} onClick={() => startFee(m, 'payFee', fee)}>
                        {`Record payment · ${row.amount}`}
                      </button>
                    ) : null}
                    {row.canWaive ? (
                      <button type="button" className={SMALL} disabled={busy} onClick={() => startFee(m, 'waiveFee', fee)}>
                        Waive fee
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {here !== null && here.what !== 'payFee' && here.billId === fee.id ? (
                  <div className="px-3 py-2.5" style={SPLIT}>
                    {renderFeeBox(m, fee)}
                  </div>
                ) : null}
                {payAt?.feeBillId === fee.id && boxInFee !== null ? (
                  <div className="px-3 py-2.5" style={SPLIT}>
                    {boxInFee}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };


  /** Void payment and Void refund: what is voided, what changes, and why, picked. */
  const renderVoid = (m, words, choices, testId, send) => {
    const { problem, body } = voidBody(voidForm);
    return middle(
      <form
        noValidate
        className="c-inbox flex flex-col gap-3"
        data-testid={testId}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (body === null) {
            setVoidForm((f) => ({ ...f, tried: true }));
            return;
          }
          void send(body);
        }}
      >
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.question}</p>
        <p className="c-s14 c-t2 m-0">{words.detail}</p>
        <PickField label={words.label} placeholder="Choose one" options={choices} value={voidForm.reason} onChange={(reason) => setVoidForm((f) => ({ ...f, reason }))} />
        {voidForm.tried && problem !== null ? (
          <span className="c-s14" style={{ color: 'var(--bad)' }} role="alert">
            {problem}
          </span>
        ) : null}
        <div className="c-inbox-a">
          <button type="submit" className={DANGER} disabled={busy}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {words.button}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            Keep it
          </button>
        </div>
      </form>
    );
  };

  /** Void bill: whose it is, what stops being owed, and why. */
  const renderCancelBill = (m) => {
    // The bill the box was opened for (M2); another voided, paid or changed meanwhile is said so, and nothing is sent.
    const bill = (m.billing?.bills ?? []).find((b) => b.id === billForm.billId) ?? null;
    if (bill === null || (!busy && !billStillCancellable(m, billForm.billId))) {
      if (billForm.unconfirmed === true) return middle(renderChanged(BOX_UNCONFIRMED.voidBill, null));
      return middle(renderChanged(BOX_CHANGED.voidBill, !readOnly && !appPageOpenOn(m) && billToCancel(m) !== null ? () => startCancelBill(m) : null));
    }
    const words = cancelBillWords(m, name, isLive(m), bill);
    const { problem, body } = cancelBillBody(billForm);
    return middle(
      <form
        noValidate
        className="c-inbox flex flex-col gap-3"
        data-testid="held-cancel-bill"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (body === null) {
            setBillForm((f) => ({ ...f, tried: true }));
            return;
          }
          void run('cancelBill', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, `bills/${encodeURIComponent(billForm.billId)}/cancel`, body), words.done);
        }}
      >
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.question}</p>
        <p className="c-s14 c-t2 m-0">{words.detail}</p>
        <PickField label="Why are you voiding it?" placeholder="Choose one" options={CANCEL_REASONS} value={billForm.reason} onChange={(reason) => setBillForm((f) => ({ ...f, reason }))} />
        {billForm.tried && problem !== null ? (
          <span className="c-s14" style={{ color: 'var(--bad)' }} role="alert">
            {problem}
          </span>
        ) : null}
        <div className="c-inbox-a">
          <button type="submit" className={DANGER} disabled={busy}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {words.button}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            Keep it
          </button>
        </div>
      </form>
    );
  };

  /** Record a refund: the amount, starting at what can be refunded, how and why. */
  const renderRefund = (m) => {
    const payment = paymentOf(m, refundForm.paymentId);
    if (payment === null) return null;
    const words = refundWords(m, name, payment, isLive(m));
    const { problem, body } = refundBody(m, payment, refundForm);
    return middle(
      <form
        noValidate
        className="c-inbox flex flex-col gap-3"
        data-testid="held-refund-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (body === null) {
            setRefundForm((f) => ({ ...f, tried: true }));
            return;
          }
          setSaidAt({ paymentId: payment.id, line: refundedWords(m, body.amountMinor) });
          void run(
            'refund',
            m,
            () => orgService.changeHeldMembership(gymId, entryId, m.id, `payments/${encodeURIComponent(payment.id)}/refunds`, body),
            refundedWords(m, body.amountMinor),
          );
        }}
      >
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.title}</p>
        <p className="c-s14 c-t2 m-0">{words.detail}</p>
        <label className="c-field">
          <span className="c-label">{`Amount given back (${currencySymbol(m.currency)})`}</span>
          <input
            className="c-input"
            type="text"
            inputMode="decimal"
            value={refundForm.amount}
            onChange={(e) => setRefundForm((f) => ({ ...f, amount: e.target.value.slice(0, 12) }))}
          />
        </label>
        <PayWays label="How you gave it back" value={refundForm.method} onChange={(method) => setRefundForm((f) => ({ ...f, method }))} choices={payMethods} />
        <PickField
          label="Why it was refunded"
          placeholder="Choose one"
          options={refundReasonsFor(feeOfPayment(m, refundForm.paymentId), REFUND_REASON_CHOICES)}
          value={refundForm.reason}
          onChange={(reason) => setRefundForm((f) => ({ ...f, reason }))}
        />
        {refundForm.tried && problem !== null ? (
          <span className="c-s14" style={{ color: 'var(--bad)' }} role="alert">
            {problem}
          </span>
        ) : null}
        <div className="c-inbox-a">
          <button type="submit" className={MAIN} disabled={busy}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Check aria-hidden="true" className="w-4 h-4" />}
            Record refund
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            Cancel
          </button>
        </div>
      </form>
    );
  };

  /** Void refund: one refund noted by mistake. */
  const renderVoidRefund = (m) => {
    const words = voidRefundWords(m, name, open.paymentId, open.refundId);
    const path = `payments/${encodeURIComponent(open.paymentId)}/refunds/${encodeURIComponent(open.refundId)}/void`;
    return renderVoid(m, words, REFUND_VOID_CHOICES, 'held-void-refund', (body) =>
      run('voidRefund', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, path, body), words.done),
    );
  };

  /** Take payment on Terminal (18d-vi-a): the amount goes to the chosen Terminal, and the box
   *  under it waits for the person. */
  const startTerminal = async (m, terminalId, body, keepCard) => {
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    setChargeSaid(null);
    try {
      const res = await orgService.startTerminalPayment(gymId, entryId, m.id, { terminalId, requestKey: body.requestKey, periodIndex: body.periodIndex, amountMinor: body.amountMinor, keepCard });
      setTerminalPay({ membershipId: m.id, feeBillId: null, payment: res.data.payment, terminalId, periodIndex: body.periodIndex });
      setOpen({ what: 'terminalPay', id: m.id });
    } catch (err) {
      if (pressOutcomeUnknown(err)) markUnconfirmed('pay', m.id);
      // No answer at all: said under the button, where pressing again with the same key sends nothing twice (M2).
      if (err?.response === undefined) {
        setChargeSaid({ membershipId: m.id, feeBillId: null, line: TERMINAL_LOST_ANSWER });
        return;
      }
      setRefusal(errorText(err, "We couldn't reach the Terminal. Try again."));
      if (STALE_CODES.includes(errorCode(err))) {
        close();
        lookAtPaid();
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  /** Take payment on Terminal for a late cancel or no-show fee (18d-vi-b-i): all of it, and the box
   *  under the fee waits for the person. */
  const startTerminalFee = async (m, fee, terminalId, requestKey, amountMinor) => {
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    setChargeSaid(null);
    try {
      const res = await orgService.startTerminalFeePayment(gymId, entryId, m.id, fee.id, { terminalId, requestKey, amountMinor });
      setFeeForm(null);
      setTerminalPay({ membershipId: m.id, feeBillId: fee.id, payment: res.data.payment, terminalId, periodIndex: null });
      setOpen({ what: 'terminalPay', id: m.id });
    } catch (err) {
      if (pressOutcomeUnknown(err)) markUnconfirmed('payFee', m.id);
      if (err?.response === undefined) {
        setChargeSaid({ membershipId: m.id, feeBillId: fee.id, line: TERMINAL_LOST_ANSWER });
        return;
      }
      setRefusal(errorText(err, "We couldn't reach the Terminal. Try again."));
      if (STALE_CODES.includes(errorCode(err))) {
        close();
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  /** Charge card on file (18d-iii-i): Square answers in the same press. Paid: the box closes and the
   *  bill is read again. Not paid: the box stays open saying why, ready for another way, with a new key
   *  so the next press is a press of its own. */
  const chargeCard = async (m, fee, body) => {
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    setChargeSaid(null);
    try {
      const res =
        fee === null
          ? await orgService.chargeCardOnFile(gymId, entryId, m.id, body)
          : await orgService.chargeFeeToCardOnFile(gymId, entryId, m.id, fee.id, body);
      const said = cardChargeOutcome(res.data.charge, name);
      if (said.good) {
        close();
        lookAtPaid();
        setNotice(said.line);
      } else {
        setChargeSaid({ membershipId: m.id, feeBillId: fee === null ? null : fee.id, line: said.line });
        if (fee === null) setPayForm((f) => (f === null ? f : { ...f, requestKey: newRequestKey(), method: '', tried: false }));
        else setFeeForm((f) => (f === null ? f : { ...f, requestKey: newRequestKey(), method: '', tried: false }));
      }
      setAttempt((n) => n + 1);
      onChanged?.();
    } catch (err) {
      // The card may not be charged again yet, or at all (18d-iii-ii-a): said under the button pressed.
      if (CARD_RETRY_REFUSALS.includes(errorCode(err))) {
        setChargeSaid({ membershipId: m.id, feeBillId: fee === null ? null : fee.id, line: errorText(err, '') });
        return;
      }
      if (pressOutcomeUnknown(err)) markUnconfirmed(fee === null ? 'pay' : 'payFee', m.id);
      // No answer at all: said under the button, never "check your connection" (M2), since the card may have been charged.
      if (err?.response === undefined) {
        setChargeSaid({ membershipId: m.id, feeBillId: fee === null ? null : fee.id, line: CARD_CHARGE_LOST_ANSWER });
        return;
      }
      setRefusal(errorText(err, CARD_CHARGE_LOST_ANSWER));
      if (STALE_CODES.includes(errorCode(err)) || errorCode(err) === 'card_charge_card_changed') {
        close();
        lookAtPaid();
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  /** Where the payment the box follows stands now; when it is paid, the bill is read again. A
   *  payment only moves forward: an ask's answer sent before Cancel's never takes it back. */
  const onTerminalAnswer = (payment) => {
    const endsNow = terminalPay !== null && terminalPay.payment.id === payment.id && terminalPay.payment.step !== 'done' && payment.step === 'done';
    setTerminalPay((was) => (was === null || was.payment.id !== payment.id || was.payment.step === 'done' ? was : { ...was, payment }));
    // A fee's payment that ended with nothing paid lets go of a fee staff took off meanwhile (M4): its fees are read again.
    if (endsNow && payment.outcome !== 'paid' && (payment.feeBillId ?? null) !== null) {
      setAttempt((n) => n + 1);
      onChanged?.();
    }
    if (payment.step !== 'done' || payment.outcome !== 'paid') return;
    lookAtPaid();
    setTerminalPay(null);
    setOpen(null);
    setPayForm(null);
    setFeeForm(null);
    // What was left on the bill, as on screen while it waited: the bill is read again only after.
    const owedOn = shown?.memberships.find((x) => x.id === payment.membershipId)?.billing?.pay;
    const kept = terminalKeepLine(payment, name);
    const line = kept === null ? terminalPayOutcomeLine(payment, name, owedOn?.leftMinor ?? payment.amountMinor) : `${terminalPayOutcomeLine(payment, name, owedOn?.leftMinor ?? payment.amountMinor)} ${kept}`;
    setNotice(line);
    setCardNotKept(['not_saved', 'square_refused', 'declined'].includes(payment.card?.step) ? line : null);
    if (payment.card != null) onCardAsked?.();
    setAttempt((n) => n + 1);
    onChanged?.();
  };

  /** The Terminal's box: waiting for the person, or how it ended. */
  const renderTerminalWait = (m) =>
    terminalPay.payment.step === 'done' ? (
      renderTerminalEnded(m)
    ) : (
      <TerminalPayBox
        gymId={gymId}
        entryId={entryId}
        payment={terminalPay.payment}
        name={name}
        showName={terminalList.length > 1}
        notOwed={terminalPay.feeBillId !== null && !(m.billing?.fees ?? []).some((f) => f.id === terminalPay.feeBillId)}
        onAnswer={onTerminalAnswer}
        checkEveryMs={checkEveryMs}
        onEnded={(line) => {
          close();
          lookAtPaid();
          setRefusal(line);
        }}
      />
    );

  /** A payment on the Terminal that ended without being paid: why, and what next. */
  const renderTerminalEnded = (m) => {
    const { payment } = terminalPay;
    const paidMaybe = mayHavePaid(payment);
    const again = terminalList.find((t) => t.id === (terminalPay.terminalId ?? payment.terminal?.id));
    const fee = terminalPay.feeBillId === null ? null : ((m.billing?.fees ?? []).find((f) => f.id === terminalPay.feeBillId) ?? null);
    // A fee still owed, at the amount sent: the same again, or another way in its own box.
    const feeOwed = fee !== null && fee.can.pay && fee.amountMinor === payment.amountMinor;
    const owed = terminalPay.feeBillId === null ? (m.billing?.pay ?? null) : null;
    // Try again goes to the bill the payment was sent for, and only while that bill is still the one owed (M2).
    const sentFor = terminalPay.periodIndex ?? null;
    const sameBill = owed !== null && (sentFor === null || owed.periodIndex === sentFor);
    const billChanged = terminalPay.feeBillId === null && !paidMaybe && !sameBill;
    const canAgain = !paidMaybe && again !== undefined && ((sameBill && owed.leftMinor >= payment.amountMinor) || feeOwed);
    return (
      <div className="c-inbox flex flex-col gap-3" data-testid="terminal-pay-ended">
        <p className="c-s14 m-0" style={{ color: paidMaybe ? 'var(--t1)' : 'var(--bad)' }} role="alert">
          {terminalPayOutcomeLine(payment, name, owed?.leftMinor ?? payment.amountMinor)}
        </p>
        {billChanged ? (
          <p className="c-s14 c-t1 m-0" data-testid="held-box-changed">
            {BOX_CHANGED.terminalEnded}
          </p>
        ) : null}
        <div className="c-inbox-a">
          {canAgain ? (
            <button
              type="button"
              className={PAY}
              disabled={busy}
              onClick={() =>
                void (feeOwed
                  ? startTerminalFee(m, fee, again.id, newRequestKey(), payment.amountMinor)
                  : startTerminal(m, again.id, { requestKey: newRequestKey(), periodIndex: sentFor ?? owed.periodIndex, amountMinor: payment.amountMinor }, payment.card != null))
              }
            >
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Try again
            </button>
          ) : null}
          {!paidMaybe && (owed !== null || feeOwed) ? (
            <button
              type="button"
              className={SMALL}
              disabled={busy}
              onClick={() => {
                setTerminalPay(null);
                if (feeOwed) startFee(m, 'payFee', fee, payAt?.strip);
                else startPay(m, payAt?.strip);
              }}
            >
              Record another way
            </button>
          ) : null}
          <button
            type="button"
            className={SMALL}
            disabled={busy}
            onClick={() => {
              close();
              setAttempt((n) => n + 1);
            }}
          >
            {paidMaybe ? 'Done' : 'Close'}
          </button>
        </div>
      </div>
    );
  };

  /** Record payment: the amount, starting at what is left, and how it was paid. Where the gym has
   *  a Square Terminal, Card on Terminal comes first, and takes the money there. */
  const renderPay = (m) => {
    // The bill the box was opened for (M2). Paid, part paid or gone since: said in its place, and nothing
    // is recorded, charged or sent to the Terminal. Not while its own press is waiting for its answer.
    const target = payForm.target ?? null;
    if (target === null || (!busy && !payStillOwed(m, target))) {
      // Its own press may have made the change: never "Nothing was …", and nothing to open again.
      if (payForm.unconfirmed === true) return renderChanged(BOX_UNCONFIRMED.payment, null);
      const line = payForm.method === TERMINAL_METHOD ? BOX_CHANGED.terminal : payForm.method === CARD_ON_FILE_METHOD ? BOX_CHANGED.charge : BOX_CHANGED.record;
      return renderChanged(line, payOpens(m) ? () => startPay(m, payAt?.strip) : null);
    }
    const words = paymentWords(m, name, today, target);
    const onTerminal = payForm.method === TERMINAL_METHOD;
    const onCard = payForm.method === CARD_ON_FILE_METHOD;
    const { problem, body } = paymentBody(m, payForm);
    const pickedTerminal = terminalToUse(terminalList, payForm.terminalId);
    const terminalProblem = onTerminal && pickedTerminal === undefined ? 'Choose a Terminal.' : null;
    // A membership that renews, paid by the person themselves: the card they pay with can be kept (18d-vi-c).
    const keepOffered = onTerminal && m.kind === 'recurring' && m.view.renewsOn !== null && terminals.keepsCard;
    const keepTicked = payForm.keepCard ?? cardOnFile === null;
    const said = chargeSaid !== null && chargeSaid.membershipId === m.id && chargeSaid.feeBillId === null ? chargeSaid.line : null;
    return (
      <form
        noValidate
        className="c-inbox flex flex-col gap-3"
        data-testid="held-pay"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (body === null || terminalProblem !== null) {
            setPayForm((f) => ({ ...f, tried: true }));
            return;
          }
          if (onTerminal) {
            void startTerminal(m, pickedTerminal.id, body, keepOffered && keepTicked);
            return;
          }
          if (onCard) {
            void chargeCard(m, null, { requestKey: body.requestKey, periodIndex: body.periodIndex, amountMinor: body.amountMinor, cardRef: cardOnFile.ref });
            return;
          }
          void run('pay', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'payments', body), paidWords(m, target, body.amountMinor));
        }}
      >
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{onTerminal || onCard ? words.takeTitle : words.title}</p>
        <p className="c-s14 c-t2 m-0">{onTerminal ? terminalPayDetail(name, words.left) : onCard ? words.left : words.detail}</p>
        <label className="c-field">
          <span className="c-label">{`Amount paid (${currencySymbol(m.currency)})`}</span>
          <input
            className="c-input"
            type="text"
            inputMode="decimal"
            value={payForm.amount}
            onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value.slice(0, 12) }))}
          />
        </label>
        <PayWays value={payForm.method} onChange={(method) => setPayForm((f) => ({ ...f, ...wayChosen(method) }))} choices={payMethodsWithSquare} />
        {renderSquareLine()}
        {cardOnFileStoppedLine(cardOnFile) !== null ? <p className="c-s14 c-t2 m-0">{cardOnFileStoppedLine(cardOnFile)}</p> : null}
        {onTerminal && asksTerminal(terminalList, payForm.terminalId) ? renderTerminalPick(payForm, setPayForm) : null}
        {keepOffered ? (
          <Tick checked={keepTicked} onChange={(keepCard) => setPayForm((f) => ({ ...f, keepCard }))}>
            {keepCardTickLine(cardOnFile)}
          </Tick>
        ) : null}
        {onCard ? <p className="c-s14 c-t2 m-0">{cardOnFileDetail(cardOnFile, body?.amountMinor ?? null, m.currency, name)}</p> : null}
        <div className="c-inbox-a">
          {payFormSays(payForm.tried ? (problem ?? terminalProblem) : null, said)}
          <button type="submit" className={MAIN} disabled={busy}>
            {busy ? (
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
            ) : onTerminal || onCard ? (
              <CreditCard aria-hidden="true" className="w-4 h-4" />
            ) : (
              <Check aria-hidden="true" className="w-4 h-4" />
            )}
            {onTerminal ? 'Take payment on Terminal' : onCard ? (body === null ? 'Charge card' : `Charge ${formatMinor(body.amountMinor, m.currency)}`) : 'Record payment'}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    );
  };

  /** Close payment page (18k-ii-a): Square deletes the member's page, unless it was paid just before; said here, under the
   *  bill, or under the fee it was pressed under (`fee`, 18k-ii-b). */
  const closeAppPage = async (m, fee = null) => {
    const feeId = fee === null ? null : fee.id;
    const words = fee === null ? APP_CLOSE_WORDS : APP_CLOSE_FEE_WORDS;
    setAppClose({ membershipId: m.id, feeId, busy: true, said: null });
    try {
      const res = await orgService.closeAppPayment(gymId, entryId, m.id);
      setAppClose({ membershipId: m.id, feeId, busy: false, said: words[res.data.outcome], ended: res.data.outcome !== 'waiting' });
    } catch (err) {
      setAppClose({ membershipId: m.id, feeId, busy: false, said: errorText(err, "We couldn't close the payment page. Try again.") });
    }
    readQuietly.current();
    onChanged?.();
  };

  /** A member paying this fee in the app (18k-ii-b), under the fee: who, until when, and Close payment page; and a page for
   *  it that ended with money Square may have taken that is not on it. */
  const renderFeeAppPaying = (m, fee) => {
    const said = appClose !== null && appClose.membershipId === m.id && appClose.feeId === fee.id ? appClose.said : null;
    const open = said !== null && appClose.ended === true ? null : feeAppPayingNotice(fee, gym?.timezone ?? null, clockFormat);
    const check = feeAppCheckNotice(fee, m.currency);
    if (open === null && said === null && check === null) return null;
    return (
      <div className="flex flex-col items-start gap-1.5 px-3 pb-2.5" data-testid="held-fee-app-payment">
        {check !== null ? (
          <span className="c-s14 c-w5" style={{ color: 'var(--bad)' }} data-testid="held-fee-app-check" data-check={`fee:${fee.id}`}>
            {check}
          </span>
        ) : null}
        {open !== null ? (
          <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }}>
            {open.line}
          </span>
        ) : null}
        {open !== null && canAct && !readOnly ? (
          <button type="button" className={SMALL} disabled={appClose?.busy === true} onClick={() => void closeAppPage(m, fee)}>
            {APP_CLOSE_BUTTON}
          </button>
        ) : null}
        {said !== null ? (
          <span className="c-s14 c-t2" role="status">
            {said}
          </span>
        ) : null}
      </div>
    );
  };

  /** A member paying this membership in the app (18k-ii-a): who, until when, and Close payment page for staff who take
   *  payments; nothing else on the membership can be paid or changed meanwhile. */
  const renderAppPaying = (m) => {
    const said = appClose !== null && appClose.membershipId === m.id && (appClose.feeId ?? null) === null ? appClose.said : null;
    // Once Square has said how it ended, the line goes at once, before the page reads again.
    const open = said !== null && appClose.ended === true ? null : appPayingNotice(m, gym?.timezone ?? null, clockFormat);
    const check = appCheckNotice(m);
    // The period being paid has no bill yet: what its bill would say of Square is said here (M5).
    const pay = m.billing?.pay ?? null;
    const square = payCheckLine(pay);
    if (open === null && said === null && check === null && square === null) return null;
    return (
      <div className="flex flex-col items-start gap-1.5 pt-1" data-testid="held-app-payment">
        {check !== null ? (
          <span className="c-s14 c-w5" style={{ color: 'var(--bad)' }} data-testid="held-app-check" data-check={`bill:${m.id}`}>
            {check}
          </span>
        ) : null}
        {square !== null ? (
          <span className="c-s14 c-w5" style={{ color: 'var(--bad)' }} data-testid="held-pay-check" data-check={`square:${m.id}:${String(pay.periodIndex)}`}>
            {square}
          </span>
        ) : null}
        {open !== null ? (
          <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }}>
            {open.line}
          </span>
        ) : null}
        {open !== null && canAct && !readOnly ? (
          <button type="button" className={SMALL} disabled={appClose?.busy === true} onClick={() => void closeAppPage(m)}>
            {APP_CLOSE_BUTTON}
          </button>
        ) : null}
        {said !== null ? (
          <span className="c-s14 c-t2" role="status">
            {said}
          </span>
        ) : null}
      </div>
    );
  };

  /** A membership's bills as a year of months, those of the month on view under it, each a box of its own; or, billed once a
   *  year or only once, all of them (33e-ii). `view`: `billsView`. `payHere`: Record payment is drawn inside the bill it is for. */
  const renderBills = (m, view, payHere) => {
    if (view === null) return null;
    const billing = m.billing;
    // A box a ⋯ opened is drawn inside the line it is about, never under the whole membership: that
    // bill stays drawn while the box is open, whatever the page reads meanwhile (M2).
    const here = open !== null && open.id === m.id ? open : null;
    const payBillId = payPlace === 'bill' && payAt.id === m.id ? payBill.id : null;
    const boxInBill = payBoxAt(m, 'bill');
    const rows = view.rows.map((row) => ({ ...billRow(row.bill, m.currency, today), credit: changeCreditLine(row.bill, m), line: row }));
    // Staff who can change things here act on a bill, and not while another box is open
    // under this membership.
    const acts = !readOnly && !(open !== null && open.id === m.id);
    const cancelId = billToCancel(m)?.id ?? null;
    // The one payment that can be voided now: its ⋯ offers Void payment.
    const voidId = canAct && billing.undo?.kind === 'payment' ? billing.undo.paymentId : null;
    // Void payment's box stays under the payment it was opened for (M2).
    const voidingId = here !== null && here.what === 'undo' && voidForm?.undo?.kind === 'payment' ? voidForm.undo.paymentId : null;
    const boxUnderPayment = (paymentId) => (voidingId !== null && voidingId === paymentId ? renderAsk(m) : refundBoxUnder(m, paymentId));
    const SPLIT = { borderTop: '1px solid var(--line)' };
    // Its name may be off the screen by the time its bills are on it, so with two or more the bills say whose they are.
    const whose = apart ? m.typeName : null;
    return (
      <div className="flex flex-col gap-2 pt-2" data-testid="held-bills">
        {view.month === null ? (
          <BillsHeading whose={whose} />
        ) : (
          <BillsYear whose={whose} months={billing.months} month={view.month} onMonth={(month) => lookAt(m.id, { month, period: null })} />
        )}
        {asksElsewhere(m, view).map(({ bill, line }) => (
          <div key={bill.id} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="held-bills-elsewhere">
            <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }}>
              {line}
            </span>
            <button type="button" className={SMALL} onClick={() => viewBill(m, bill)}>
              View bill
            </button>
          </div>
        ))}
        <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-busy={view.state === 'reading' ? 'true' : undefined}>
          {rows.map((row) => {
            const drawn = row.line.open;
            const pays = drawn && acts && payHere && billing.pay !== null && billing.pay.periodIndex === row.periodIndex;
            const notes = [row.credit, row.joiningFee, row.gift, row.tax, row.when, row.cancelled].filter((line) => line !== null && line !== undefined);
            return (
              <li
                key={row.id}
                className="flex flex-col rounded-[12px]"
                style={{ background: 'var(--inner)', borderLeft: `3px solid ${TONE_COLOURS[row.tone]}` }}
                data-testid="held-bill"
                data-bill={row.id}
                tabIndex={-1}
              >
                {row.line.folds ? (
                  <div className="pl-3 pr-4 py-2">
                    <OpenLine
                      open={drawn}
                      onToggle={() => toggleBill(m, row.line)}
                      panelId={`held-bill-${row.id}`}
                      level="h6"
                      name={row.days}
                      side={
                        <span className="flex items-center gap-2">
                          <span className="c-s14 c-w6 c-t1 whitespace-nowrap">{row.amount}</span>
                          <span className={`c-tag ${TAG_TONES[row.tone]} whitespace-nowrap`}>{row.tag}</span>
                        </span>
                      }
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                    <span className="c-s14 c-w6 c-t1 flex-1" style={{ minWidth: 150 }}>
                      {row.days}
                    </span>
                    {/* One piece, so on a phone the amount and its tag wrap together. */}
                    <span className="flex items-center gap-2">
                      <span className="c-s14 c-w6 c-t1 whitespace-nowrap">{row.amount}</span>
                      <span className={`c-tag ${TAG_TONES[row.tone]} whitespace-nowrap`}>{row.tag}</span>
                    </span>
                  </div>
                )}
                {!drawn ? null : (
                  <div id={`held-bill-${row.id}`} className="flex flex-col">
                    {notes.length > 0 || row.left !== null || row.declined !== null || row.charging !== null ? (
                      <div className="flex flex-col px-3 pb-2.5">
                        {notes.map((line) => (
                          <span key={line} className="c-s14 c-t2" style={row.tone === 'red' ? { color: 'var(--bad)' } : undefined}>
                            {line}
                          </span>
                        ))}
                        {row.declined !== null ? (
                          <span className="c-s14 c-w5" style={{ color: 'var(--bad)' }} data-testid="held-bill-declined" data-check={`square:${row.id}`}>
                            {row.declined}
                          </span>
                        ) : null}
                        <ChargeStopHolder holder={row.stopHolder} gym={gym} />
                        {row.charging !== null ? <span className="c-s14 c-t2">{row.charging}</span> : null}
                        {row.left !== null ? (
                          <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }}>
                            {row.left}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {row.payments.map((p) => (
                      <div key={p.id} className="flex flex-col gap-2 px-3 py-2" style={SPLIT} data-testid={p.voided === null ? 'held-bill-payment' : 'held-voided-payment'}>
                        <div className={LINE}>
                          {/* Money in is green; money given back, below, is red; a void is crossed out in grey. */}
                          <span className="c-s14 c-w6 whitespace-nowrap" style={p.voided === null ? { minWidth: 84, color: 'var(--good)' } : { minWidth: 84, ...VOIDED }}>
                            {p.amount}
                          </span>
                          <span className="c-s14 c-t2 md:flex-[1_1_10rem] min-w-0 flex flex-col">
                            <span>{p.detail}</span>
                            {p.voided === null ? null : <span>{p.voided}</span>}
                          </span>
                          <span className="flex items-center gap-2 self-start md:self-auto">
                            <button
                              type="button"
                              className={SMALL}
                              aria-expanded={receiptFor === p.receiptNumber}
                              aria-label={receiptButtonLabel(p.receiptNumber, `the payment of ${p.amount}`)}
                              onClick={() => toggleReceipt(p.receiptNumber)}
                            >
                              {RECEIPT_BUTTON}
                            </button>
                            {(() => {
                              const items = refundMenu(m, p, acts);
                              if (acts && p.voided === null && p.id === voidId) {
                                items.push({ ...MENU_WORDS.voidPayment, danger: true, onPick: () => ask('undo', m) });
                              }
                              return paymentMenu(p, items);
                            })()}
                          </span>
                        </div>
                        {p.cardRefund !== null ? (
                          <span className="c-s14 c-w5" style={{ color: 'var(--warn)' }} data-testid="held-card-refund-open">
                            {p.cardRefund}
                          </span>
                        ) : null}
                        <ChargebackLines lines={p.chargebacks ?? []} gymId={gymId} said={chargesStarted} onStarted={readOnly ? null : (done) => { setChargesStarted(done); setAttempt((n) => n + 1); }} />
                        {receiptFor === p.receiptNumber ? <ReceiptBox gymId={gymId} gym={gym} number={p.receiptNumber} onClose={() => setReceiptFor(null)} inMiddle /> : null}
                        {saidUnder(m, p.id)}
                        {boxUnderPayment(p.id)}
                        {renderRefundLines(m, p, acts)}
                      </div>
                    ))}
                    {pays ? (
                      <div className="flex flex-wrap gap-2 px-3 py-2.5" style={SPLIT}>
                        <button type="button" className={PAY} disabled={busy} data-pays={row.periodIndex} onClick={() => startPay(m)}>
                          {payLabel(m, today)}
                        </button>
                        {cancelId === row.id ? (
                          <MoreMenu
                            label="More"
                            compact
                            ariaLabel={`More for the bill ${row.days}`}
                            items={[{ ...MENU_WORDS.voidBill, danger: true, onPick: () => startCancelBill(m) }]}
                            disabled={busy}
                          />
                        ) : null}
                      </div>
                    ) : null}
                    {payBillId === row.id && boxInBill !== null ? (
                      <div className="px-3 py-2.5" style={SPLIT}>
                        {boxInBill}
                      </div>
                    ) : null}
                    {here !== null && here.what === 'cancelBill' && billForm !== null && billForm.billId === row.id ? (
                      <div className="px-3 py-2.5" style={SPLIT}>
                        {renderCancelBill(m)}
                      </div>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {view.state === 'reading' ? (
          <p className="c-s14 c-t2 m-0 flex items-center gap-2" role="status">
            <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
            Loading bills…
          </p>
        ) : null}
        {view.state === 'failed' ? (
          <div className="flex flex-wrap items-center gap-2" role="alert" data-testid="held-bills-failed">
            <span className="c-s14 c-t1">We couldn&apos;t load all the bills for this month.</span>
            <button
              type="button"
              className={SMALL}
              onClick={() => {
                const year = view.month.slice(0, 4);
                setYearsFailed((was) => ({ ...was, [`${m.id}:${year}`]: null }));
                void readYear(answered, m.id, { year });
              }}
            >
              Try again
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  /** The second question of a cancel: the classes booked with the membership. */
  const renderEnding = (m) => {
    if (ending.change) return renderChangeEnding(m);
    const words = endingWords(ending.ending, m, name, ending.later, clockFormat);
    const rows = ending.all ? words.rows : words.rows.slice(0, ENDING_CLASSES_SHOWN);
    const hidden = words.rows.length - rows.length;
    // Read at the press, never while drawing: the choice the first cancel sent.
    const body = () => ({ ...(cancelSent.current ?? { when: ending.later ? 'period_end' : 'today' }), ...endingConfirm(ending.ending) });
    const classes = ending.ending.booked > 0;
    const sessions = ending.ending.ptSessions ?? null;
    return (
      <div
        role="group"
        aria-label="Bookings that will end"
        className="c-inbox flex flex-col gap-2"
        data-testid="held-ending"
      >
        {ending.moved ? (
          <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }} role="status">
            {sessions !== null ? ENDING_MOVED_WITH_SESSIONS : ENDING_MOVED}
          </p>
        ) : null}
        {classes ? (
          <>
            <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.title}</p>
            <p className="c-s14 c-t2 m-0">{words.change}</p>
            <ul className="m-0 p-0 list-none flex flex-col gap-1" style={ending.all ? { maxHeight: 220, overflowY: 'auto' } : undefined}>
              {rows.map((row) => (
                <li key={row.id} className="c-s15 c-t1 c-ell">
                  {row.line}
                </li>
              ))}
            </ul>
            {hidden > 0 ? (
              <p className="c-s14 c-t2 m-0">
                {`and ${(hidden + words.unlisted).toLocaleString('en')} more · `}
                <button type="button" className="c-btn-link c-w6" onClick={() => setEnding({ ...ending, all: true })}>
                  View all
                </button>
              </p>
            ) : words.unlisted > 0 ? (
              <p className="c-s14 c-t2 m-0">{`and ${words.unlisted.toLocaleString('en')} more`}</p>
            ) : null}
            <p className="c-s14 c-t2 m-0">{words.kept}</p>
            {/* Said once: with sessions, their own line below says it for both. */}
            {sessions === null ? (
              <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }}>
                {ENDING_NOT_TOLD}
              </p>
            ) : null}
          </>
        ) : (
          <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.ptTitle}</p>
        )}
        {/* The personal training sessions booked on it end too (17e-iv-a). */}
        {sessions !== null ? (
          <>
            <PtSessionsEnding ending={sessions} clockFormat={clockFormat} onePerson />
            <p className="c-s14 c-t2 m-0">{words.ptKept}</p>
          </>
        ) : null}
        <div className="c-inbox-a">
          <button type="button" className={DANGER} disabled={busy} onClick={() => void change(ending.what ?? (ending.later ? 'cancelLater' : 'cancel'), m, 'cancel', body())}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {words.button}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            Keep it
          </button>
        </div>
      </div>
    );
  };

  /** The second question of a change (18x): the bookings the new membership does not cover. */
  const renderChangeEnding = (m) => {
    const choice = changeDraft === null ? null : changeChoice(m, types, changeDraft, shown.taxIncluded, today, name);
    if (choice === null || choice.blocked !== null || choice.type === null || !choice.ready) return null;
    const words = endingWords(ending.ending, m, name, false, clockFormat);
    const asked = changeEndingWords(ending.ending, m, name, choice.type.name);
    const rows = ending.all ? words.rows : words.rows.slice(0, ENDING_CLASSES_SHOWN);
    const hidden = words.rows.length - rows.length;
    const sessions = ending.ending.ptSessions ?? null;
    const body = { ...changeBody(changeDraft, choice), ...endingConfirm(ending.ending) };
    return (
      <div role="group" aria-label="Bookings that will end" className="rounded-[14px] p-3 flex flex-col gap-2" style={{ background: 'var(--raise)' }} data-testid="held-change-ending">
        {ending.moved ? (
          <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }} role="status">
            {sessions !== null ? ENDING_MOVED_WITH_SESSIONS : ENDING_MOVED}
          </p>
        ) : null}
        <p className="c-s15 c-w6 c-t1 m-0">{asked.title}</p>
        {ending.ending.booked > 0 ? (
          <>
            <p className="c-s14 c-t2 m-0">{words.change}</p>
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {rows.map((row) => (
                <li key={row.id} className="c-s15 c-t1 c-ell">
                  {row.line}
                </li>
              ))}
            </ul>
            {hidden > 0 ? (
              <p className="c-s14 c-t2 m-0">
                {`and ${(hidden + words.unlisted).toLocaleString('en')} more · `}
                <button type="button" className="c-btn-link c-w6" onClick={() => setEnding({ ...ending, all: true })}>
                  View all
                </button>
              </p>
            ) : null}
          </>
        ) : null}
        {sessions !== null ? <PtSessionsEnding ending={sessions} clockFormat={clockFormat} onePerson /> : null}
        <p className="c-s14 c-t2 m-0">{asked.kept}</p>
        <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }}>
          {ENDING_NOT_TOLD}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={DANGER}
            disabled={busy}
            onClick={() => void run('change', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'change', body), changeDoneWords(m, choice))}
          >
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {asked.button}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </div>
    );
  };

  /** CHANGE MEMBERSHIP (18x): the new type, today or on the next payment date, and the total. */
  const renderChange = (m) => {
    const choice = changeChoice(m, types, changeDraft, shown.taxIncluded, today, name);
    const set = (next) => setChangeDraft((f) => ({ ...f, ...next }));
    if (choice.blocked !== null) {
      return (
        <div className="rounded-[14px] p-3 flex flex-col gap-2" style={{ background: 'var(--raise)' }} data-testid="held-change">
          <p className="c-s15 c-w6 c-t1 m-0">{`Change ${name}'s ${m.typeName}`}</p>
          <p className="c-s14 c-t2 m-0">{choice.blocked}</p>
          <div className="flex flex-wrap gap-2">
            {choice.reason === 'unpaid' && m.billing?.pay !== null && m.billing?.pay !== undefined ? (
              <button type="button" className={MAIN} disabled={busy} onClick={() => startPay(m)}>
                {payLabel(m, today)}
              </button>
            ) : null}
            {choice.reason === 'frozen' && m.view.can.unfreeze ? (
              <button type="button" className={MAIN} disabled={busy} onClick={() => ask('unfreeze', m)}>
                Unfreeze
              </button>
            ) : null}
            <button type="button" className={PLAIN} disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      );
    }
    // A form of four fields or more: from the right (§17.11), its button at the panel's foot.
    return changePanel(
      m,
      <form
        id={changeFormId}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!choice.ready || busy) return;
          void run('change', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'change', changeBody(changeDraft, choice)), changeDoneWords(m, choice));
        }}
      >
        {choice.targets.length === 0 ? (
          <>
            <p className="c-s14 c-t2 m-0">
              {managesTypes ? 'There is no other membership to change to. Add one in Memberships.' : 'There is no other membership to change to. Ask the owner to add one.'}
            </p>
            {managesTypes ? <PlaceLink to={membershipsTo}>Open Memberships</PlaceLink> : null}
          </>
        ) : (
          <>
            <PickField
              label="New membership"
              placeholder="Choose one"
              options={choice.targets.map((t) => ({ value: t.id, label: `${t.name} · ${termLine(t)}` }))}
              value={changeDraft.typeId}
              onChange={(typeId) => set({ typeId })}
            />
            {choice.options.length > 0 ? (
              <div className="c-field">
                <span className="c-label" aria-hidden="true">
                  When
                </span>
                <ChoiceCards
                  stack
                  label="When"
                  choices={choice.options.map((o) => ({ value: o.value, title: o.label, line: o.detail, disabled: !o.ok }))}
                  value={choice.when}
                  onChange={(when) => set({ when })}
                />
              </div>
            ) : null}
            {contractLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-change-minimum-term">
                {contractLine(choice.type)}
              </p>
            ) : null}
            {leaveFeeLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-change-leave-fee">
                {leaveFeeLine(choice.type)}
              </p>
            ) : null}
            {noticeLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-change-notice">
                {noticeLine(choice.type)}
              </p>
            ) : null}
            {choice.paidLabel !== null ? (
              <div className="flex flex-col gap-2">
                <Tick checked={changeDraft.paid} onChange={(paid) => set({ paid })}>
                  {choice.paidLabel}
                </Tick>
                {changeDraft.paid ? <PayWays value={changeDraft.method} onChange={(method) => set({ method })} choices={payMethods} /> : null}
                {renderSquareLine()}
              </div>
            ) : null}
            <MembershipTotal summary={choice.summary} />
          </>
        )}
      </form>,
      choice.targets.length > 0 ? { ready: choice.ready } : null,
      false,
    );
  };

  const refusalLine = () => (
    <p className="c-s14 c-t1 m-0 rounded-[14px] p-3" style={{ background: 'var(--bad-bg)' }} role="alert">
      {refusal}
    </p>
  );
  /** What the last press did, or why it was refused, each brought into view as it is said; null where there is nothing to
   *  say. A refusal is said inside a box drawn over the page. */
  const saidLines = () => {
    const done = notice !== null && saidAt?.line !== notice;
    const refused = refusal !== null && !panelOpen && !(open !== null && IN_MIDDLE.has(open.what));
    if (!done && !refused && !(notice !== null && cardNotKept === notice)) return null;
    return (
      <>
        {done ? (
          <p key={notice} ref={intoView} className="c-s14 c-w5 m-0 flex items-center gap-2" style={{ color: 'var(--good)' }} role="status">
            <Check aria-hidden="true" className="w-4 h-4" />
            {notice}
          </p>
        ) : null}
        {notice !== null && cardNotKept === notice ? (
          <div>
            <button type="button" className={SMALL} onClick={() => document.querySelector('[data-testid="card-on-file"]')?.scrollIntoView({ block: 'center' })}>
              View Card on file
            </button>
          </div>
        ) : null}
        {refused ? (
          <div key={refusal} ref={intoView}>
            {refusalLine()}
          </div>
        ) : null}
      </>
    );
  };

  /** Record payment's box at whichever step it is: its form, the Terminal's wait, or what changed meanwhile. */
  const payBox = (m) => {
    if (open === null || open.id !== m.id) return null;
    if (open.what === 'pay') return payForm === null ? null : renderPay(m);
    if (open.what === 'terminalPay') return terminalPay === null ? null : renderTerminalWait(m);
    if (open.what !== 'payFee' || feeForm === null) return null;
    const fee = (m.billing?.fees ?? []).find((f) => f.id === feeForm.billId);
    return fee === undefined ? renderChanged(feeChangedLine(), null) : renderFeeBox(m, fee);
  };
  /** The box and what it said, drawn where it was pressed (`payPlace`); null anywhere else. */
  const payBoxAt = (m, place) => {
    if (payPlace !== place || payAt.id !== m.id) return null;
    const box = payBox(m);
    const said = saidLines();
    if (box === null && said === null) return null;
    return (
      <div className="c-paying" data-testid="pay-box" data-open={box === null ? undefined : 'yes'}>
        {said}
        {box === null ? null : (
          <div key={open.what} ref={growsInView}>
            {box}
          </div>
        )}
      </div>
    );
  };

  /** In a panel, a refusal is said at its top, where the form is: the page behind it is covered. */
  const panelRefusal = () => (refusal !== null ? refusalLine() : null);

  /** Change membership's panel: its form, or the bookings the change would end, asked in the
   *  same panel with that question's own buttons. `save` null draws no Change membership. */
  const changePanel = (m, content, save, ownButtons) => (
    <SidePanel
      title={`Change ${name}'s ${m.typeName} to another membership`}
      sub="Nothing changes until you press Change membership."
      onClose={close}
      unsaved={startedAs !== null && JSON.stringify(changeDraft) !== startedAs}
      formId={save !== null ? changeFormId : undefined}
      saveLabel={save !== null ? 'Change membership' : null}
      saveDisabled={save === null || !save.ready}
      busy={busy}
      cancelLabel={ownButtons ? null : 'Cancel'}
      testId="held-change"
    >
      {panelRefusal()}
      {content}
    </SidePanel>
  );

  // Undo cancellation reads its question from the server first: named by its button until it has.
  const renderAsk = (m) => middle(askBox(m), open?.what === 'undoCancel' ? UNDO_CANCEL_BUTTON : undefined);

  const askBox = (m) => {
    if (ending !== null && ending.id === m.id) return renderEnding(m);
    if (open.what === 'undoCancel') return renderUndoCancel(m);
    // What the box was opened for (M2), never what can be taken back as the page reads now.
    const undo = open.what === 'undo' ? (voidForm?.undo ?? null) : null;
    if (open.what === 'undo' && undo === null) return null;
    if (undo !== null && !busy && !undoStill(m, undo)) {
      if (voidForm.unconfirmed === true) return renderChanged(undo.kind === 'payment' ? BOX_UNCONFIRMED.voidPayment : BOX_UNCONFIRMED.undoMark, null);
      return renderChanged(undo.kind === 'payment' ? BOX_CHANGED.voidPayment : BOX_CHANGED.undoMark, canAct && undoTarget(m) !== null ? () => ask('undo', m) : null);
    }
    const words = undo !== null ? undoWords(m, name, undo) : askWords(open.what, m, name, today);
    if (words === null) return null;
    // A recorded payment is voided by its id, with a reason picked; an older mark is taken
    // back by the count it goes back to.
    if (undo !== null && undo.kind === 'payment') {
      if (voidForm === null) return null;
      const path = `payments/${encodeURIComponent(undo.paymentId)}/void`;
      const billId = undo.billId;
      const said = (data) => paymentVoidedWords(data?.memberships?.find((x) => x.id === m.id) ?? null, name, billId);
      return renderVoid(m, words, PAYMENT_VOID_CHOICES, 'held-void-payment', (body) =>
        run('undo', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, path, body), said),
      );
    }
    const act = {
      undo: () => run('undo', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'paid', { paidPeriods: undo.paidPeriods }), words.done),
      // The fee the box showed, or none where staff unticked it (18z).
      freeze: () => {
        const fee = freezeFeeAsk(m, name, today);
        const charged = fee !== null && (freezeCharge || !shown.canBill);
        return run('freeze', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'freeze', { feeMinor: charged ? m.freezeFeeMinor : 0 }), (data) =>
          freezeDoneWords(data, m, name, today, charged ? m.freezeFeeMinor : 0),
        );
      },
      unfreeze: () => change('unfreeze', m, 'unfreeze'),
      cancel: () => change('cancel', m, 'cancel', { when: 'today' }),
    }[open.what];
    const cancelling = open.what === 'cancel';
    if (cancelling && words.releaseButton !== undefined) return renderContractCancel(m, words);
    return (
      <div className="c-inbox flex flex-col gap-2" data-testid={`held-ask-${open.what}`}>
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.question}</p>
        {cancelling ? renderCoolingOff(m) : null}
        <p className="c-s14 c-t2 m-0">{words.detail}</p>
        {open.what === 'freeze' && freezeFeeAsk(m, name, today) !== null ? (
          <div className="flex flex-col gap-2" data-testid="held-freeze-fee">
            <p className="c-s14 c-w5 c-t1 m-0">{freezeFeeAsk(m, name, today).line}</p>
            {/* Freezing with no fee is a waiver: staff who record payments only. */}
            {shown.canBill ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={freezeCharge}
                onClick={() => setFreezeCharge(!freezeCharge)}
                disabled={busy}
                className="self-start flex items-start gap-3 min-h-11 text-left"
              >
                <span className={freezeCharge ? 'c-check c-check-on mt-px' : 'c-check mt-px'}>
                  {freezeCharge ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}
                </span>
                <span className="c-s15 c-w5 c-t1">{freezeFeeAsk(m, name, today).tick}</span>
              </button>
            ) : (
              <p className="c-s14 c-t2 m-0">{FREEZE_FEE_WHO}</p>
            )}
          </div>
        ) : null}
        <div className="c-inbox-a">
          {cancelling && words.laterButton !== null ? (
            <button type="button" className={MAIN} disabled={busy} onClick={() => void change('cancelLater', m, 'cancel', { when: 'period_end' })}>
              {words.laterButton}
            </button>
          ) : null}
          <button type="button" className={cancelling ? DANGER : MAIN} disabled={busy} onClick={() => void act()}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {words.button}
          </button>
          <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
            {cancelling ? 'Keep it' : 'Cancel'}
          </button>
        </div>
      </div>
    );
  };

  /** Cancel with a full refund, first in the Cancel box while its cooling-off period is open (18v-iii). */
  const renderCoolingOff = (m) => {
    const cool = coolingOffWords(m, name);
    if (cool.coolButton === null) return null;
    return (
      <div className="flex flex-col gap-2 pb-3 mb-1" style={{ borderBottom: '1px solid var(--line)' }} data-testid="held-cooling-off">
        <p className="c-s14 c-w5 c-t1 m-0">{cool.coolLine}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={DANGER} disabled={busy} onClick={() => void change('cancelCoolingOff', m, 'cancel', { when: 'cooling_off' })}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {cool.coolButton}
          </button>
        </div>
      </div>
    );
  };

  /** Cancel inside a running contract (18v-i): End with the contract, or release them with a reason. */
  const renderContractCancel = (m, words) => {
    const releaseWith = (what, when) => {
      if (release.reason === '') {
        setRelease((r) => ({ ...r, tried: true }));
        return;
      }
      void change(what, m, 'cancel', { when, release: release.reason });
    };
    const missing = release.tried && release.reason === '';
    return (
      <div className="c-inbox flex flex-col gap-2" data-testid="held-ask-cancel">
        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{words.question}</p>
        {renderCoolingOff(m)}
        <p className="c-s14 c-t2 m-0">{words.detail}</p>
        {words.endButton !== null ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={MAIN} disabled={busy} onClick={() => void change(words.endDone, m, 'cancel', { when: words.endWhen })}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {words.endButton}
            </button>
          </div>
        ) : null}
        {words.leaveButton ? (
          <div className="flex flex-col gap-2 pt-2" data-testid="held-leave-early">
            <p className="c-s14 c-t2 m-0">{words.leaveLine}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={PLAIN}
                disabled={busy}
                onClick={() => void change('cancelEarly', m, 'cancel', { when: 'leave_early', leaveFeeMinor: m.view.can.leaveEarly.feeMinor })}
              >
                {words.leaveButton}
              </button>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-2 pt-2" data-testid="held-release">
          <PickField
            label={words.releaseQuestion}
            placeholder="Pick a reason"
            options={RELEASE_CHOICES}
            value={release.reason}
            onChange={(reason) => setRelease({ reason, tried: false })}
            disabled={busy}
            invalid={missing}
            width={280}
          />
          {missing ? (
            <p className="c-s14 c-w5 m-0" style={{ color: 'var(--bad)' }} role="alert">
              {words.releaseMissing}
            </p>
          ) : null}
          <div className="c-inbox-a">
            {words.releaseLaterButton !== null ? (
              <button type="button" className={PLAIN} disabled={busy} onClick={() => releaseWith('cancelLater', 'period_end')}>
                {words.releaseLaterButton}
              </button>
            ) : null}
            <button type="button" className={DANGER} disabled={busy} onClick={() => releaseWith('cancel', 'today')}>
              {words.releaseButton}
            </button>
            <button type="button" className={PLAIN} disabled={busy} onClick={close} data-autofocus>
              Keep it
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderOne = (m) => {
    const tag = statusTag(m, shown.past);
    const pay = paymentLine(m, today);
    const classes = classesLine(m);
    const asking = open !== null && open.id === m.id;
    const can = m.view.can;
    const inUse = canAct && isLive(m);
    // A bill left owing is paid whatever became of the membership or the person.
    // Not while a member is paying on this membership in the app (18k-ii-b): Close payment page is what is offered then.
    const canPay = !readOnly && owes(m) && !appPageOpenOn(m);
    // A payment recorded by mistake is voided from its own ⋯, on a membership that is over
    // too; an older mark with no payment behind it is taken back from here.
    const canUndo = canAct && m.billing !== null && m.billing.undo?.kind === 'mark';
    const undoLink = canUndo ? (
      <button type="button" className={LINK} disabled={busy} onClick={() => ask('undo', m)}>
        {undoWords(m, name, m.billing.undo).link}
      </button>
    ) : null;
    // Record payment sits inside the bill it is for; where that period has no bill yet
    // (a payment taken early), it is in the bar with what acts on the whole membership.
    // Only a fee can be owed with no period to pay: cancelled early and paid to its last day (18v-ii-b).
    const payPeriod = canPay && m.billing.pay !== null;
    // It is in the bar too while that bill is not on view: another month is, or its line is closed (33e-ii).
    const bills = billsView(m);
    const payInBill = payPeriod && bills !== null && bills.rows.some((row) => row.open && row.bill.periodIndex === m.billing.pay.periodIndex);
    const payButton =
      payPeriod && !payInBill ? (
        <button type="button" className={PAY} disabled={busy} data-pays={m.billing.pay.periodIndex} onClick={() => startPay(m)}>
          {payLabel(m, today)}
        </button>
      ) : null;
    const BAR = 'flex flex-wrap gap-2 pt-3 mt-1';
    const BAR_LINE = { borderTop: '1px solid var(--line)' };
    return (
      <li
        key={m.id}
        className={apart ? `${CARD} flex flex-col gap-1.5` : 'py-3 flex flex-col gap-1.5'}
        style={apart ? undefined : { borderTop: '1px solid var(--line)' }}
        data-testid="held-membership"
        data-held-id={m.id}
      >
        <div className={isLive(m) && !shown.past ? 'c-held-top' : 'c-held-top c-held-top-over'}>
          <span className="c-held-mark" aria-hidden="true">
            <IdCard className="w-5 h-5" />
          </span>
          <h4 className="c-held-name">{m.typeName}</h4>
          <span className={`c-tag ${TAG_TONES[tag.tone]} whitespace-nowrap`}>{tag.tag}</span>
        </div>
        {/* Its price, its dates and its payment, side by side where they fit (the Person board). */}
        <div className="c-held-facts" data-testid="held-facts">
          <div className="c-held-fact">
            <span className="c-s14 c-t2">Price</span>
            <span className="c-s14 c-w6 c-t1">{termLine(m)}</span>
            {heldDiscountLine(m) !== null ? <span className="c-s14 c-t2">{heldDiscountLine(m)}</span> : null}
            {heldTaxLine(m) !== null ? <span className="c-s14 c-t2">{heldTaxLine(m)}</span> : null}
          </div>
          <div className="c-held-fact">
            <span className="c-s14 c-t2">Dates</span>
            <span className="c-s14 c-w6 c-t1">{[datesLine(m), classes].filter((part) => part !== null).join(' · ')}</span>
          </div>
          {pay !== null ? (
            <div className={pay.overdue === true ? 'c-held-fact c-held-fact-bad' : pay.due ? 'c-held-fact c-held-fact-warn' : 'c-held-fact'}>
              <span className="c-s14 c-held-fact-label">Payment</span>
              <span className="c-s14 c-w6 c-held-fact-value" data-testid="held-payment">
                {pay.text}
              </span>
            </div>
          ) : null}
        </div>
        {freezeFeeLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-freeze-fee-line">
            {freezeFeeLine(m)}
          </span>
        ) : null}
        {contractShownLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-contract-line">
            {contractShownLine(m)}
          </span>
        ) : null}
        {leaveFeeShownLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-leave-fee-line">
            {leaveFeeShownLine(m)}
          </span>
        ) : null}
        {m.appCancel ? (
          <span className="c-s14 c-t2" data-testid="held-app-cancel-line">
            {appCancelStands(m) ? `${appCancelLine(m.appCancel)} · ${UNDO_CANCEL_WORDS.inApp}` : appCancelLine(m.appCancel)}
          </span>
        ) : null}
        {releaseShownLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-release-line">
            {releaseShownLine(m)}
          </span>
        ) : null}
        {leftEarlyLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-left-early-line">
            {leftEarlyLine(m)}
          </span>
        ) : null}
        {noticeShownLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-notice-line">
            {noticeShownLine(m)}
          </span>
        ) : null}
        {noticeWaivedLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-notice-waived-line">
            {noticeWaivedLine(m)}
          </span>
        ) : null}
        {coolingOffShownLine(m) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-cooling-off-line">
            {coolingOffShownLine(m)}
          </span>
        ) : null}
        {changedMindLine(m) !== null ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="held-changed-mind-line">
            <span className="c-s14 c-w5" style={changedMindLine(m).refund ? { color: 'var(--warn)' } : undefined}>
              {changedMindLine(m).text}
            </span>
            {changedMindLine(m).refund && !readOnly && !asking ? (
              <button type="button" className={PAY} disabled={busy} onClick={() => startCoolingOffRefund(m)}>
                Refund
              </button>
            ) : null}
          </span>
        ) : null}
        {changeLine(m, today) !== null ? (
          <span className="c-s14 c-t2" data-testid="held-change-line">
            {changeLine(m, today)}
          </span>
        ) : null}
        {/* Refer a friend's free days (20e-ii-b-ii-b): why its dates moved, and for whom. */}
        {(m.freeDays ?? []).map((d, i) => (
          <span key={`free-days-${String(i)}`} className="c-s14 c-t2" data-testid="held-free-days">
            {memberGiftDaysLine(d.days, d.friendName)}
          </span>
        ))}
        {/* Its reminders (18v-iv): emailed, when they will be, or why they cannot be. */}
        {(shown.renewalReminders ?? [])
          .filter((r) => r.membershipId === m.id)
          .map((r) => ({ when: r.when, line: reminderStatusLine(r.status, r.when) }))
          .filter((r) => r.line !== null)
          .map((r) => (
            <span key={r.when} className="c-s14 c-t2" data-testid="held-renewal-reminder">
              {r.line}
            </span>
          ))}
        {/* A higher price to come (18w): from when, its notice, or why it stays; Keep for whoever changes prices. */}
        {(shown.priceRaises ?? [])
          .filter((r) => r.membershipId === m.id && priceRaiseLine(r.status, m.currency) !== null)
          .map((r) => (
            <span key="price-raise" className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="held-price-raise">
              <span className="c-s14 c-t2">{priceRaiseLine(r.status, m.currency)}</span>
              {r.canKeep && !readOnly && !asking && viewerPrivileges(gym).includes('memberships.manage') ? (
                <button
                  type="button"
                  className={SMALL}
                  disabled={busy}
                  onClick={() => void run('keepPrice', m, () => orgService.changeHeldMembership(gymId, entryId, m.id, 'price-raise/keep', {}), keepPriceWords(r.status, m.currency).done)}
                >
                  {keepPriceWords(r.status, m.currency).button}
                </button>
              ) : null}
            </span>
          ))}
        <MembershipAgreement
          gymId={gymId}
          entryId={entryId}
          membership={m}
          inUse={m.agreementAsked === true}
          signable={!shown.past && (m.view.status === 'active' || m.view.status === 'upcoming')}
          stopsBookings={shown.unsignedStopsBookings === true}
          inApp={shown.agreementInApp}
          onSigning={setSigningOn}
          readOnly={readOnly}
          open={agreementFor?.id === m.id}
          justGiven={agreementFor?.id === m.id && agreementFor.justGiven}
          onOpen={() => setAgreementFor({ id: m.id, justGiven: false })}
          onClose={() => setAgreementFor(null)}
          onSigned={(at) => {
            setHeld((h) => (h === null || h.entryId !== entryId ? h : { ...h, memberships: h.memberships.map((x) => (x.id === m.id ? { ...x, agreement: { at } } : x)) }));
            setAgreementFor(null);
          }}
          when={(iso) => noteDay(iso, gym?.timezone ?? null)}
          hasEmail={hasEmail}
          onLinkSent={(link) =>
            setHeld((h) => (h === null || h.entryId !== entryId ? h : { ...h, memberships: h.memberships.map((x) => (x.id === m.id ? { ...x, agreementLink: link } : x)) }))
          }
        />
        {renderAppPaying(m)}
        {renderBills(m, bills, payInBill)}
        {renderFees(m)}
        {inUse && !shown.canBill && can.markPaid !== null ? (
          <p className="c-s14 c-t2 m-0" data-testid="held-no-payments">
            {say(NO_PAYMENTS_LINE)}
          </p>
        ) : null}
        {/* A question in the middle (V2b-ii) is drawn over the page: the membership's own buttons stay behind it. */}
        {asking && IN_MIDDLE.has(open.what) && !IN_MIDDLE_FROM_A_BILL.has(open.what) && !(open.what === 'undo' && voidForm?.undo?.kind === 'payment' && !boxBillGone(m)) ? renderAsk(m) : null}
        {/* A box whose bill or fee is no longer listed at all says so here, under the membership (M2). */}
        {asking && open.what === 'cancelBill' && billForm !== null && boxBillGone(m) ? renderCancelBill(m) : null}
        {asking && open.what !== 'payFee' && feeGone(m) ? middle(renderChanged(feeChangedLine(), null)) : null}
        {/* A period with no bill yet; a bill or fee no longer listed (marked Attended meanwhile): its box, and what it said. */}
        {payBoxAt(m, 'under')}
        {asking && !IN_MIDDLE.has(open.what) ? (
          PAY_BOXES.has(open.what) ? null : open.what === 'change' && changeDraft !== null ? (
            ending !== null && ending.id === m.id && renderEnding(m) !== null ? changePanel(m, renderEnding(m), null, true) : renderChange(m)
          ) : (
            renderAsk(m)
          )
        ) : !inUse && (payButton !== null || canUndo) ? (
          <div className={BAR} style={BAR_LINE}>
            {payButton}
            {undoLink}
          </div>
        ) : inUse && (payButton !== null || can.freeze || can.unfreeze || can.cancel || canUndo || showsChange(m) || (m.undoCancel === true && !appCancelStands(m))) ? (
          <div className={BAR} style={BAR_LINE}>
            {payButton}
            {showsChange(m) ? (
              <button type="button" className={SMALL} disabled={busy} onClick={() => startChange(m)}>
                Change membership
              </button>
            ) : null}
            {can.freeze ? (
              <button type="button" className={SMALL} disabled={busy} onClick={() => ask('freeze', m)}>
                Freeze
              </button>
            ) : null}
            {can.unfreeze ? (
              <button type="button" className={SMALL} disabled={busy} onClick={() => ask('unfreeze', m)}>
                Unfreeze
              </button>
            ) : null}
            {/* A cancel the front desk made to end on a later day (18l-ii-b); never one made in the app. */}
            {(m.undoCancel === true && !appCancelStands(m)) ? (
              <button type="button" className={SMALL} disabled={busy} onClick={() => startUndoCancel(m)}>
                {UNDO_CANCEL_BUTTON}
              </button>
            ) : null}
            {can.cancel ? (
              <button type="button" className={STOP} disabled={busy} onClick={() => ask('cancel', m)}>
                Cancel membership
              </button>
            ) : null}
            {undoLink}
          </div>
        ) : null}
      </li>
    );
  };

  const renderAdd = () => {
    const choice = membershipChoice(types, form, today);
    const gift = shown.canBill && shown.friendGift?.discount.forMemberships === true ? shown.friendGift : null;
    const offers = {
      discounts: gift === null ? shown.discounts : [...shown.discounts, gift.discount],
      friendGiftId: gift === null ? null : gift.discount.id,
      today,
      currency: choice.type === null ? null : choice.type.currency,
      canManage: managesTypes,
    };
    const free = choice.type !== null && choice.type.priceMinor === 0;
    // A discount is used by whoever takes payments; the server sends nobody else any.
    const discount = choice.type === null || free || !shown.canBill ? null : pickedDiscount(offers, choice.type, form.discountId);
    // The person's own Refer a friend gift (20e-ii-b-ii-a), filled in unless Removed: only one
    // off a membership (one off products is Sell's, 20e-ii-b-ii-b).
    const memberGift = shown.canBill && !free && shown.memberGift !== null && shown.memberGift !== undefined ? shown.memberGift : null;
    // Where the gym bills everyone on one day (18y), the first bill is the part month before it.
    const part = choice.problem === null ? firstBillPart(choice.type, form.startsOn, today) : null;
    const giftFits = memberGift !== null && choice.type !== null && membershipSummary(choice.type, discount, shown.taxIncluded, memberGift, 0, part)?.giftOffMinor > 0;
    const giftUsed = giftFits && form.memberGiftOff !== true ? memberGift : null;
    const fee = joiningFeeFor(choice.type, form.joiningFee, shown.canBill, shown.memberships.some(isLive));
    const summary = choice.type === null ? null : membershipSummary(choice.type, discount, shown.taxIncluded, giftUsed, fee.feeMinor, part);
    const ready = choice.type !== null && choice.problem === null && summary !== null;
    // Nothing to choose from: a short answer under the button, not a form.
    if (types.length === 0) {
      return (
        <div className="rounded-[14px] p-3 flex flex-col gap-3" style={{ background: 'var(--raise)' }} data-testid="held-add">
          <p className="c-s15 c-w6 c-t1 m-0">Add a membership for {name}</p>
          <p className="c-s14 c-t2 m-0">
            {managesTypes ? 'You have no membership types yet. Add them in Memberships.' : 'There are no membership types yet. Ask the owner to add them.'}
          </p>
          <PlaceLink to={membershipsTo}>Open Memberships</PlaceLink>
          <div>
            <button type="button" className={PLAIN} disabled={busy} onClick={close}>
              Close
            </button>
          </div>
        </div>
      );
    }
    // A form of four fields or more: from the right (§17.11), its button at the panel's foot.
    return (
      <SidePanel
        title={`Add a membership for ${name}`}
        sub="Nothing is added until you press Add membership."
        onClose={close}
        unsaved={startedAs !== null && JSON.stringify(form) !== startedAs}
        formId={addFormId}
        saveLabel="Add membership"
        saveDisabled={!ready}
        busy={busy}
        cancelLabel="Cancel"
        testId="held-add"
      >
        {panelRefusal()}
        <form
          id={addFormId}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready || busy) return;
            // Given owed: the line it leaves says where its payment is recorded (Kd, 2026-11-04).
            void run('give', null, () => orgService.giveHeldMembership(gymId, entryId, giveBody(form.requestKey, choice.type, form, discount, summary, giftUsed, fee.feeMinor)), free ? null : doneWords('giveOwed'));
          }}
        >
            <MembershipChoice
              types={types}
              today={today}
              value={form}
              canBill={shown.canBill}
              onChange={(next) => setForm((f) => ({ ...f, ...next, ...(next.typeId !== undefined && next.typeId !== f.typeId ? { code: { ...f.code, note: null, appliedId: null }, joiningFee: 'auto' } : {}) }))}
            />
            <JoiningFeeTick type={choice.type} fee={fee} onChange={(joiningFee) => setForm((f) => ({ ...f, joiningFee }))} />
            {contractLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-add-minimum-term">
                {contractLine(choice.type)}
              </p>
            ) : null}
            {leaveFeeLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-add-leave-fee">
                {leaveFeeLine(choice.type)}
              </p>
            ) : null}
            {noticeLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-add-notice">
                {noticeLine(choice.type)}
              </p>
            ) : null}
            {coolingOffLine(choice.type) !== null ? (
              <p className="c-s14 c-t2 m-0" data-testid="held-add-cooling-off">
                {coolingOffLine(choice.type)}
              </p>
            ) : null}
            {gift !== null && choice.type !== null && !free ? (
              <FriendGiftNote
                gift={gift}
                applied={discount !== null && discount.id === gift.discount.id}
                fits={discountsForType(offers, choice.type).some((d) => d.id === gift.discount.id)}
                what={choice.type.name}
                onRemove={() => setForm((f) => ({ ...f, discountId: '', code: NO_CODE }))}
                onPutBack={() => setForm((f) => ({ ...f, discountId: gift.discount.id, code: NO_CODE }))}
                disabled={busy}
              />
            ) : null}
            {memberGift !== null && choice.type !== null ? (
              <MemberGiftNote
                gift={memberGift}
                applied={giftUsed !== null}
                fits={giftFits}
                what={choice.type.name}
                onRemove={() => setForm((f) => ({ ...f, memberGiftOff: true }))}
                onPutBack={() => setForm((f) => ({ ...f, memberGiftOff: false }))}
                disabled={busy}
              />
            ) : null}
            {choice.type !== null && !free && shown.canBill ? (
              <MembershipDiscountPicker
                page={offers}
                type={choice.type}
                discountId={form.discountId}
                setDiscountId={(id) => setForm((f) => ({ ...f, discountId: id }))}
                code={form.code}
                setCode={(code) => setForm((f) => ({ ...f, code }))}
                disabled={busy}
              />
            ) : null}
            <MembershipTotal summary={summary !== null && summary.shows ? summary : null} />
        </form>
      </SidePanel>
    );
  };

  // Add membership's or Change membership's panel is open over the page.
  const changing = open !== null && open.what === 'change' && changeDraft !== null ? (shown.memberships.find((x) => x.id === open.id) ?? null) : null;
  const panelOpen =
    (open !== null && open.what === 'add' && form !== null && types.length > 0) ||
    (changing !== null && changeChoice(changing, types, changeDraft, shown.taxIncluded, today, name).blocked === null);

  const LIST = apart ? 'm-0 p-0 list-none flex flex-col gap-4' : 'm-0 p-0 list-none flex flex-col';
  return (
    <section className={apart ? 'flex flex-col gap-4' : `${CARD} flex flex-col gap-2`} data-testid="held-memberships">
      <div className={apart ? `${CARD} flex flex-col gap-2` : 'contents'}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="c-h2 flex-1 min-w-0">Memberships</h3>
        {canAct && open === null && !nothingToSell ? (
          <button type="button" className={SMALL} onClick={startAdd} disabled={busy}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add membership
          </button>
        ) : null}
      </div>
      {liveRefused !== null ? (
        <p role="status" className="c-s14 c-t2 m-0" data-testid="held-live-refused">
          {liveRefused}
        </p>
      ) : null}
      {shown.canBill && open === null ? (
        <AppBuying
          gymId={gymId}
          entryId={entryId}
          shown={shown}
          timezone={gym?.timezone ?? null}
          clockFormat={clockFormat}
          canAct={!readOnly}
          onChanged={() => {
            readQuietly.current();
            onChanged?.();
          }}
        />
      ) : null}
      {shown.canBill && shown.memberGift !== null && shown.memberGift !== undefined && open === null ? <MemberGiftWaiting gift={shown.memberGift} /> : null}
      {shown.canBill && shown.memberGiftAtSell !== null && shown.memberGiftAtSell !== undefined && open === null ? <MemberGiftWaiting gift={shown.memberGiftAtSell} /> : null}
      {shown.bookingsStopped === true && open === null ? (
        <p className="c-s14 c-t2 m-0 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="bookings-stopped">
          <span>{bookingsStoppedLine(`${name.charAt(0).toUpperCase()}${name.slice(1)}`)}</span>
          {bookingRulesTo === null ? (
            <span className="c-t3">Staff who manage the timetable can change this in Booking rules.</span>
          ) : (
            <PlaceLink to={bookingRulesTo} className="c-lk c-w6">
              Booking rules
            </PlaceLink>
          )}
        </p>
      ) : null}
      {shown.past && shown.memberships.length > 0 ? (
        <p className="c-s14 c-t2 m-0" data-testid="held-past-note">
          {say`${name.charAt(0).toUpperCase()}${name.slice(1)} is a past member, so these are not in use. Put them back on your list to use them again.`}
        </p>
      ) : null}
      {payPlace === null ? saidLines() : null}
      {refundFailed ? (
        <div ref={intoView} className="flex flex-wrap items-center gap-2" role="alert" data-testid="held-refund-failed">
          <span className="c-s14 c-t1">We couldn&apos;t open this refund.</span>
          <button type="button" className={SMALL} onClick={lookAgainForRefund}>
            Try again
          </button>
        </div>
      ) : null}
      {payPlace === 'strip' ? createPortal(payBoxAt(payOn, 'strip'), paySlot) : null}
      {open !== null && open.what === 'add' && form !== null ? renderAdd() : null}
      {listed !== null ? (
        <div className="py-3 flex flex-col gap-1.5" style={{ borderTop: '1px solid var(--line)' }} data-testid="held-listed">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="c-s15 c-w6 c-t1 break-words min-w-0">{listed.title}</span>
            <span className="c-tag c-tag-plain whitespace-nowrap">{listed.tag}</span>
          </div>
          <span className="c-s14 c-t2">{listed.from}</span>
          <span className="c-s14 c-t2">{listed.note}</span>
          {listed.toMemberships ? <PlaceLink to={membershipsTo}>Open Memberships</PlaceLink> : null}
        </div>
      ) : null}
      {nothingToSell && listed === null ? (
        <div className="flex flex-col gap-2 items-start" data-testid="held-none-to-sell">
          <p className="c-s14 c-t2 m-0">{managesTypes ? NONE_TO_SELL : NONE_TO_SELL_ASK}</p>
          {managesTypes ? <PlaceLink to={membershipsTo}>Set up memberships</PlaceLink> : null}
        </div>
      ) : null}
      {!nothingToSell && live.length === 0 && over.length === 0 && open === null && listed === null ? <p className="c-s14 c-t3 m-0">No membership yet.</p> : null}
      {nothingNow !== null && live.length === 0 && over.length > 0 && !shown.past ? (
        <p className="c-s14 c-t2 m-0" data-testid="held-nothing-now">
          {`No membership now. ${nothingNow}`}
        </p>
      ) : null}
      </div>
      {live.length > 0 ? <ul className={LIST}>{live.map(renderOne)}</ul> : null}
      {over.length > 0 ? (
        <div className={apart ? 'flex flex-col gap-4' : 'flex flex-col'}>
          <button
            type="button"
            className={apart ? 'c-btn c-btn-link c-btn-sm self-start ml-4 md:ml-5' : 'c-btn c-btn-link c-btn-sm self-start'}
            aria-expanded={showPast}
            onClick={() => setShowPast((v) => !v)}
          >
            {showPast ? 'Hide' : 'Show'}{' '}
            {over.length + shown.earlierNotShown === 1 ? '1 earlier membership' : `${String(over.length + shown.earlierNotShown)} earlier memberships`}
          </button>
          {showPast ? <ul className={LIST}>{over.map(renderOne)}</ul> : null}
          {showPast && shown.earlierNotShown > 0 ? (
            <p className={apart ? 'c-s14 c-t3 m-0 px-4 md:px-5' : 'c-s14 c-t3 m-0'} data-testid="held-older">
              {shown.earlierNotShown === 1 ? '1 older one is not shown.' : `${String(shown.earlierNotShown)} older ones are not shown.`}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
