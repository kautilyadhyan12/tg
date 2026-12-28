import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, Info, Loader2, Plus, ReceiptText, Search, TriangleAlert } from 'lucide-react';
import { registerService } from '../../api/registerApi';
import { orgService, errorStatus, errorText } from '../../api/orgsApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import PersonFinder from '../../components/console/PersonFinder';
import { useConsoleOrg } from './useConsoleOrg';
import { canRemoveMembers, orgWords, viewerPrivileges } from './consoleView';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import { placeFor } from './consolePlaces';
import { useSectionLink } from './useSectionLink';
import MemberListPerson from './MemberListPerson';
import { Refusal } from './MemberListTags';
import SellDiscounts from './SellDiscounts';
import SellProducts from './SellProducts';
import TaxRates from './TaxRates';
import ReceiptBox from '../../components/console/ReceiptBox';
import DatePick from '../../components/console/DatePick';
import MoreMenu from '../../components/console/MoreMenu';
import { MiddleBox } from '../../components/console/ConsoleBoxes';
import { usePhone } from '../../components/console/usePhone';
import { BasketRefundBox, SaleRefundLines, SquareRefundsToPlace } from './SaleRefunds';
import { saleBasketMenu, saleRefundPick } from './saleRefundMenu';
import { SALE_MENU_WORDS, saleSaidNow, salesWaitOnSquare } from './saleRefundView';
import { useReadWhileSquareWaits } from './useReadWhileSquareWaits';
import { RECEIPT_BUTTON, receiptButtonLabel } from './receiptView';
import { discountOption, offeredDiscounts, oldMoneySaleLine } from './sellDiscountsView';
import { addToBasket, applyBasketCode, basketBody, basketCodeNote, basketCountWords, basketView, withFriendGift, withLineDiscount, withoutDiscount } from './sellBasketView';
import { FriendGiftNote, MemberGiftNote } from './FriendGift';
import TerminalPayBox from './TerminalPayBox';
import { cardTerminalSerial } from './memberCardView';
import { TERMINAL_METHOD, TERMINAL_SALE_HINT, TERMINAL_SALE_LOST, mayHavePaid, payTerminalName, terminalOutcomeTone, terminalPayOutcomeLine, tillSetupView } from './terminalPayView';
import { CARD_REFUND_LATE_LINE, SALE_LINES_MAX, formatMinor, saleBaskets } from '@app/shared';
import {
  NO_SELLING_LINE,
  methodWords,
  payChoicesFor,
  productsMatching,
  saleHint,
  SELL_REFUSED,
  canOpenSell,
  canSellMemberships,
  personOption,
  productTileFacts,
  tileInSale,
  quantityMax,
  soldWords,
  rowsOfKind,
  dayRevenue,
  questionParts,
  salesHeading,
  takingsNotes,
  takingsPaymentsNote,
  takingsRows,
  takingsTabTotal,
  takingsWords,
  TAKINGS_TABS,
  SALE_VOID_CHOICES,
  SELL_TABS,
  sellTabFor,
  sellTabNamed,
  saleVoidedWords,
  voidSaleQuestion,
} from './sellView';
import EmptyPage from '../../components/console/EmptyPage';

// SELL (spec Part 3 §14.3; ROADMAP 18b-i, 18b-ii-a): the desk's register. Staff pick what
// is sold, who it is for, a discount if there is one, and how it was paid, and press once. Where
// the gym has a Square Terminal, Card on Terminal comes first and takes the money there (18d-vi-b-ii). The menu draws the line for whoever
// may sell or change products; the address can be typed by anybody, so somebody without
// either tick is told, and nothing is asked for them.

const LINE = { borderTop: '1px solid var(--line)' };
const newKey = () => globalThis.crypto.randomUUID();
/** How long the page has to be still before the sale's own Take payment answers a press that follows the bar's. */
const STILL_MS = 700;
/** How many of today's rows are drawn before "Show all". The total above counts every one. */
const TAKINGS_FOLDED = 10;
const REFUND_SALE_NOT_SHOWN = 'This sale is too far down that day to be shown here. Check it in your Square Dashboard.';

/** Who is buying: a walk-in, or a member found by name. `mustPick`: a membership has to be
 *  somebody's. */
function WhoPicker({ gymId, who, setWho, person, setPerson, mustPick, disabled, addMemberTo }) {
  const group = useId();
  const member = mustPick || who === 'member';
  // The box to find them in opens under the press, which can be behind the bar at the foot of the window.
  const finder = useRef(null);
  const finding = !mustPick && member && person === null;
  useEffect(() => {
    if (finding) finder.current?.scrollIntoView?.({ block: 'nearest' });
  }, [finding]);

  return (
    <fieldset className="c-buyer flex flex-col gap-2" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="c-label">{mustPick ? 'Who is it for?' : 'Who is buying?'}</legend>
      {!mustPick ? (
        <div className="flex flex-wrap gap-x-6">
          <label className="flex items-center gap-3 c-s15 c-t1" style={{ minHeight: 44 }}>
            <input type="radio" name={group} checked={who === 'walkin'} disabled={disabled} onChange={() => setWho('walkin')} />
            Walk-in (not on your list)
          </label>
          <label className="flex items-center gap-3 c-s15 c-t1" style={{ minHeight: 44 }}>
            <input type="radio" name={group} checked={who === 'member'} disabled={disabled} onChange={() => setWho('member')} />
            A member
          </label>
        </div>
      ) : null}
      {member && person !== null ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="c-s15 c-w6 c-t1 m-0" data-testid="sell-person">
            {personOption(person)}
          </p>
          <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={disabled} onClick={() => setPerson(null)}>
            Change
          </button>
        </div>
      ) : null}
      {member && person === null ? (
        <div ref={finder} className="c-find-buyer">
          <PersonFinder
            gymId={gymId}
            onPick={setPerson}
            disabled={disabled}
            addMemberTo={addMemberTo}
            nobody={mustPick ? 'Nobody on your list matches. Add them to your list first.' : 'Nobody on your list matches. Add them to your list first, or choose Walk-in.'}
          />
        </div>
      ) : null}
    </fieldset>
  );
}

/** WHAT THE BOX SHOWS ONCE A SALE IS RECORDED (Kd's click-through, RULINGS 2026-10-12): the
 *  form is gone, so a second press cannot sell again, and the next sale starts with its
 *  own button. */
function SaleRecorded({ words, note, onNew, children, below = null }) {
  // A basket's form is long and this box is short: it is brought into sight, so the desk reads
  // that the sale went through where it pressed (18q).
  const box = useRef(null);
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <div ref={box} className="c-strip c-strip-good" style={{ alignItems: 'flex-start' }} role="status" data-testid="sale-done">
      <span className="c-pay-ic c-pay-ic-good" aria-hidden="true">
        <Check className="w-5 h-5" />
      </span>
      <div className="c-strip-words">
        <p className="c-h3 m-0">Sale recorded</p>
        <p className="c-s15 c-t1 m-0">{words}</p>
        <p className="c-s14 c-t2 m-0">{note}</p>
      </div>
      <div className="flex flex-wrap gap-2 w-full">
        <button type="button" className="c-btn c-btn-p" onClick={onNew}>
          <Plus aria-hidden="true" className="w-4 h-4" />
          New sale
        </button>
        {children}
      </div>
      {below}
    </div>
  );
}

/** How it was paid: each method a button of its own, all of them in sight, the chosen one marked (33a). */
function PayPicker({ method, setMethod, choices, disabled }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="c-label">
        Payment method
      </span>
      <div role="radiogroup" aria-labelledby={id} className="c-ways" style={{ '--ways': choices.length }}>
        {choices.map((c) => (
          <label key={c.value} className="c-way">
            <input
              type="radio"
              name={id}
              value={c.value}
              checked={method === c.value}
              disabled={disabled}
              onChange={() => setMethod(c.value)}
              // Pressing the one already marked is choosing it too: a Terminal found a moment later must not replace it.
              onClick={() => {
                if (method === c.value) setMethod(c.value);
              }}
            />
            <span className="c-way-face">{c.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** One product in the basket: how many, its discount if the gym has any, what it comes to, and
 *  Remove. */
/** A line that names one of Sell's tabs, with the button that opens it (§4: never "under …" alone). */
function TabLine({ text, onOpenTab, role }) {
  const tab = sellTabNamed(text);
  return (
    <div className="flex flex-col gap-2">
      <p className="c-s14 c-t2 m-0" role={role}>
        {text}
      </p>
      {tab !== null && onOpenTab !== null ? (
        <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={() => onOpenTab(tab.key)}>
          {`Open ${tab.label}`}
        </button>
      ) : null}
    </div>
  );
}

function BasketLine({ row, offered, disabled, onQuantity, onDiscount, onRemove, onOpenTab }) {
  const quantityId = useId();
  const discountId = useId();
  const { product } = row;
  if (product === null) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3" style={LINE} data-testid="basket-line">
        <TabLine text={row.problem} onOpenTab={onOpenTab} />
        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={disabled} aria-label="Remove the product no longer on sale" onClick={onRemove}>
          Remove
        </button>
      </li>
    );
  }
  const each = formatMinor(product.priceMinor, product.currency);
  return (
    <li className="flex flex-col gap-2 py-3" style={LINE} data-testid="basket-line">
      <div className="flex items-start justify-between gap-3">
        <p className="m-0 min-w-0 flex flex-wrap items-baseline gap-x-2">
          <span className="c-s15 c-w6 c-t1">{product.name}</span>
          <span className="c-s14 c-t2">{`${each} each`}</span>
        </p>
        {row.amount !== null ? <span className="c-s15 c-w6 c-t1 c-num whitespace-nowrap">{row.amount}</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <label className="c-label" htmlFor={quantityId}>
            How many
          </label>
          <input
            id={quantityId}
            className="c-input"
            style={{ width: 76 }}
            type="number"
            inputMode="numeric"
            min={1}
            max={quantityMax(product)}
            value={row.quantityText}
            disabled={disabled}
            onChange={(e) => onQuantity(e.target.value)}
          />
        </div>
        <button type="button" className="c-btn c-btn-s c-btn-sm ml-auto" disabled={disabled} aria-label={`Remove ${product.name}`} onClick={onRemove}>
          Remove
        </button>
        {offered && row.gift === null ? (
          <div className="c-field w-full">
            <label className="c-label" htmlFor={discountId}>
              Discount
            </label>
            {row.usable.length === 0 ? (
              <p id={discountId} className="c-s14 c-t2 m-0">
                No discount applies to this product today.
              </p>
            ) : (
              <select id={discountId} className="c-input" value={row.discount === null ? '' : row.discount.id} disabled={disabled} onChange={(e) => onDiscount(e.target.value)}>
                <option value="">No discount</option>
                {row.usable.map((d) => (
                  <option key={d.id} value={d.id}>
                    {discountOption(d)}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}
      </div>
      {row.offWords !== null ? <p className="c-s14 c-t2 m-0">{row.offWords}</p> : null}
      {row.problem !== null ? <TabLine text={row.problem} onOpenTab={onOpenTab} /> : null}
    </li>
  );
}

/** A BASKET (18q): products added one by one, each its own line with how many and its own
 *  discount, then who is buying and how they paid, and one press records the whole sale. */
function ProductSale({ gymId, org, page: gymPage, locked, firstPerson, addMemberTo, paymentsTo, canAdd, onAddProduct, onPage, below = null, onOpenTab = null }) {
  const [lines, setLines] = useState([]);
  const [find, setFind] = useState('');
  const [who, setWho] = useState(firstPerson === null ? 'walkin' : 'member');
  const [person, setPerson] = useState(firstPerson);
  const [method, setMethod] = useState('cash');
  const [key, setKey] = useState(newKey);
  const [state, setState] = useState({ busy: false, error: null, done: null });
  /** The gym's Square and Terminals (18d-vi-b-ii), as the server says them; null until it does. */
  const [till, setTill] = useState(null);
  /** Payment method picked by hand: until then Card on Terminal is first where there is a Terminal. */
  const [methodPicked, setMethodPicked] = useState(false);
  const [terminalId, setTerminalId] = useState(null);
  /** The sale this form sent to the Terminal, { payment }, until it ends and is closed. */
  const [onTill, setOnTill] = useState(null);
  /** Sales left waiting on a Terminal when Sell was closed: shown again above the form. */
  const [resumed, setResumed] = useState([]);
  /** A press whose answer never came, by its key: the basket waits until it is checked again. */
  const [lostKey, setLostKey] = useState(null);
  const finished = useRef(null);
  const [code, setCode] = useState({ text: '', note: null, appliedId: null });
  /** Refer a friend's gift for the person picked, where they are a friend a member invited
   *  (20e-ii-b-i), and the buyer's own gift (20e-ii-b-ii-a): each filled in, with Remove. */
  const [giftRead, setGiftRead] = useState(null);
  const [friendGiftRemoved, setFriendGiftRemoved] = useState(false);
  const [giftRemoved, setGiftRemoved] = useState(false);
  const buyerId = who === 'member' && person !== null ? person.entryId : null;
  const gift = giftRead !== null && giftRead.buyerId === buyerId ? giftRead.gift : null;
  const memberGift = giftRead !== null && giftRead.buyerId === buyerId ? giftRead.memberGift : null;
  useEffect(() => {
    if (buyerId === null) return undefined;
    let live = true;
    registerService.friendGift(gymId, buyerId).then(
      (res) => {
        if (!live) return;
        const found = res.friendGift !== null && res.friendGift.discount.forProducts ? res.friendGift : null;
        setGiftRead({ buyerId, gift: found, memberGift: res.memberGift ?? null });
        setGiftRemoved(false);
        setFriendGiftRemoved(false);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gymId, buyerId]);
  // The gift is offered for its own friend only; any other discount as the gym set it.
  const page = gift === null ? gymPage : { ...gymPage, friendGiftId: gift.discount.id };
  // Refer a friend's gift goes on the dearest product it fits, never over a discount staff
  // picked, until staff press Remove.
  const shownLines = gift !== null && !friendGiftRemoved ? withFriendGift(lines, page, gift.discount.id) : lines;
  const codeId = useId();
  const terminalPickId = useId();
  const saleBox = useRef(null);
  const takeButton = useRef(null);
  const answerBox = useRef(null);
  const payPart = useRef(null);
  const phone = usePhone();
  /** Whether the sale's own Take payment is in sight: the bar at the foot of the window then steps aside. */
  const [takeSeen, setTakeSeen] = useState(false);
  /** What a wheel over the sale moves: 'later' the page, 'own' the sale alone, 'both' the sale and then the page. */
  const [scrolls, setScrolls] = useState('both');
  /** Goes up with each press of the bar, and with each too soon after it; 0 while the sale's own button answers. */
  const [tooSoon, setTooSoon] = useState(0);
  const noProducts = gymPage.products.length === 0;
  const saleOpen = state.done === null;
  const hasLines = lines.length > 0;
  // Beside the products, the sale and the page scroll apart (Kd, 2026-12-27). While the foot of the sale is still below the
  // window, a wheel over it moves the page, which brings all of it up; from then on it moves only the sale.
  useEffect(() => {
    const el = saleBox.current;
    if (el === null || typeof IntersectionObserver !== 'function') return undefined;
    const watch = new IntersectionObserver(
      (seen) => {
        if ((seen.at(-1)?.intersectionRatio ?? 0) >= 0.99) setScrolls('own');
        else setScrolls(el.scrollTop > 0 ? 'both' : 'later');
      },
      // Its top may be above the window: only its foot counts.
      { threshold: [0, 0.99], rootMargin: '4000px 0px 0px 0px' },
    );
    watch.observe(el);
    // The keys can scroll it inside before the page has brought it up: its top must stay in a wheel's reach.
    const inside = () => setScrolls((was) => (was === 'own' ? was : el.scrollTop > 0 ? 'both' : 'later'));
    el.addEventListener('scroll', inside, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener('scroll', inside);
    };
  }, [noProducts]);
  // The bar's press brings the sale's own button under the same finger, so the second press of a double one would record the
  // sale by a method nobody has looked at. That button waits until the page has been still for a moment.
  useEffect(() => {
    if (tooSoon === 0) return undefined;
    let timer;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setTooSoon(0), STILL_MS);
    };
    wait();
    document.addEventListener('scroll', wait, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener('scroll', wait, { capture: true });
    };
  }, [tooSoon]);

  useEffect(() => {
    let live = true;
    orgService.getTerminalSales(gymId).then(
      (res) => {
        if (!live) return;
        setTill(res.data);
        setResumed(res.data.waiting);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gymId]);
  // Behind a phone's tabs (64 px) is not in sight.
  useEffect(() => {
    const el = takeButton.current;
    if (!hasLines || el === null || typeof IntersectionObserver !== 'function') return undefined;
    const watch = new IntersectionObserver((seen) => setTakeSeen((seen.at(-1)?.intersectionRatio ?? 0) >= 0.95), {
      threshold: [0, 0.95],
      rootMargin: phone ? '0px 0px -64px 0px' : '0px',
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [hasLines, saleOpen, phone]);

  const terminals = till?.terminals ?? [];
  const payChoices = payChoicesFor(org.country);
  const methodChoices = terminals.length > 0 ? [{ value: TERMINAL_METHOD, label: 'Card on Terminal' }, ...payChoices] : payChoices;
  const wanted = methodPicked ? method : terminals.length > 0 ? TERMINAL_METHOD : method;
  const chosen = wanted === TERMINAL_METHOD && terminals.length === 0 ? 'cash' : wanted;
  const onTerminal = chosen === TERMINAL_METHOD;
  const pickedTerminal = terminals.length === 1 ? terminals[0] : terminals.find((t) => t.id === terminalId);
  const waiting = onTill !== null && onTill.payment.step !== 'done';
  const setup = tillSetupView(till, org.name);
  const buyerName = who === 'member' && person !== null ? person.name : null;

  const view = basketView({ page, lines: shownLines, who, person, memberGift, giftRemoved, country: org.country ?? null });
  // What came of a press is under the button: brought into sight, as the sale recorded is, and again where the page read
  // after a refusal puts a line above it (what is out of stock) and pushes it down.
  const answer = state.error ?? lostKey ?? (onTill === null ? null : `${onTill.payment.id} ${onTill.payment.step === 'done' ? 'ended' : 'waiting'}`);
  const refusedWhy = state.error === null ? null : view.problem;
  useEffect(() => {
    if (answer !== null) answerBox.current?.scrollIntoView?.({ block: 'nearest' });
  }, [answer, refusedWhy]);

  // The button names the total and the method that are sent when it is pressed (33a).
  const takeName = onTerminal ? 'Take payment on Terminal' : 'Take payment';
  const takeWords = view.summary === null ? takeName : `${takeName} · ${view.summary.total}${onTerminal ? '' : ` · ${methodWords(chosen)}`}`;
  const offered = offeredDiscounts(page).length > 0;
  const hasCodes = offeredDiscounts(page).some((d) => d.code !== null);
  const codeNote = basketCodeNote(page, view.rows, code);
  const oldMoney = oldMoneySaleLine(page);
  const giftOn = gift === null ? -1 : shownLines.findIndex((l) => l.discountId === gift.discount.id);
  const giftFits = gift !== null && view.rows.some((r) => r.usable.some((d) => d.id === gift.discount.id));
  const giftLine = view.giftAt === -1 ? null : (view.rows[view.giftAt] ?? null);
  const touched = () => setState((was) => (was.error === null && was.done === null ? was : { ...was, error: null, done: null }));
  const change = (next) => {
    setLines(next);
    touched();
  };
  const applyCode = () => {
    const found = applyBasketCode(page, shownLines, code.text);
    if (found.discount !== null) setLines(found.lines);
    setCode((was) => ({ ...was, note: found.note, appliedId: found.discount === null ? null : found.discount.id }));
    touched();
  };

  /** The bar's Take payment: the payment method and the sale's own button come into sight. Nothing is recorded by it. */
  const showPayment = () => {
    setTooSoon((n) => n + 1);
    takeButton.current?.scrollIntoView?.({ block: 'nearest' });
    payPart.current?.querySelector('input:checked')?.focus({ preventScroll: true });
  };

  /** A new sale: the form as it first opened. */
  const clearForm = () => {
    setKey(newKey());
    setLines([]);
    setWho('walkin');
    setPerson(null);
    setGiftRemoved(false);
    setFriendGiftRemoved(false);
    setGiftRead(null);
    setCode({ text: '', note: null, appliedId: null });
  };

  /** Take payment on Terminal (18d-vi-b-ii): the basket goes to the Terminal, and the box under the
   *  button follows it. A refusal names why, and nothing was charged. */
  const sendToTerminal = async (requestKey) => {
    if (view.problem !== null || view.summary === null) return;
    if (pickedTerminal === undefined) {
      setState({ busy: false, error: 'Choose a Terminal.', done: null });
      return;
    }
    const b = basketBody(view, { requestKey, entryId: buyerId, method: TERMINAL_METHOD });
    setState({ busy: true, error: null, done: null });
    try {
      const res = await orgService.startTerminalSale(gymId, { terminalId: pickedTerminal.id, requestKey: b.requestKey, entryId: b.entryId, totalMinor: b.totalMinor, lines: b.lines });
      setOnTill({ payment: res.data.payment });
      setState({ busy: false, error: null, done: null });
      // The same press asked again after its answer was lost may already be paid (the worker records
      // it): said as any paid one is, never left looking unpaid.
      if (res.data.payment.step === 'done' && res.data.payment.outcome === 'paid') void paidOnTerminal(res.data.payment);
    } catch (err) {
      const status = errorStatus(err);
      // No answer, or a server fault: the press may have reached the Terminal. The same key asked
      // again is answered with that press, so nothing else is offered until it is.
      if (status === null || status >= 500) {
        setLostKey(requestKey);
        setState({ busy: false, error: null, done: null });
        return;
      }
      setState({ busy: false, error: errorText(err, "We couldn't reach the Terminal. Try again."), done: null });
      if (status === 409) {
        setKey(newKey());
        registerService.get(gymId).then(onPage, () => undefined);
      }
    }
  };

  /** Square took the money and the sale is recorded: said as a sale by hand is, with its receipt. */
  const paidOnTerminal = async (payment) => {
    if (finished.current === payment.id) return;
    finished.current = payment.id;
    const next = await registerService.get(gymId).catch(() => null);
    const sold = next === null ? undefined : saleBaskets(next.sales).find((b) => b.receiptNumber === payment.receiptNumber);
    setOnTill(null);
    clearForm();
    setState({ busy: false, error: null, done: sold === undefined ? terminalPayOutcomeLine(payment, buyerName, payment.amountMinor) : soldWords(sold), receiptNumber: payment.receiptNumber, receiptOpen: false, onTerminal: true });
    if (next !== null) onPage(next);
  };
  const onTillAnswer = (payment) => {
    setOnTill((was) => (was === null || was.payment.id !== payment.id || was.payment.step === 'done' ? was : { payment }));
    if (payment.step === 'done' && payment.outcome === 'paid') void paidOnTerminal(payment);
  };

  const sell = async () => {
    if (view.problem !== null || view.summary === null) return;
    if (onTerminal) {
      await sendToTerminal(key);
      return;
    }
    setState({ busy: true, error: null, done: null });
    try {
      const answer = await registerService.sell(gymId, basketBody(view, { requestKey: key, entryId: buyerId, method: chosen }));
      const sold = saleBaskets(answer.register.sales).find((b) => b.receiptNumber === answer.receiptNumber);
      setState({ busy: false, error: null, done: sold === undefined ? 'Sold.' : soldWords(sold), receiptNumber: answer.receiptNumber, receiptOpen: false });
      // A Terminal payment that did not go through was this sale's: the next one does not open on it.
      setOnTill((was) => (was === null || mayHavePaid(was.payment) ? was : null));
      clearForm();
      onPage(answer.register);
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't record that sale. Nothing was sold: try again."), done: null });
      // A refusal of this form's own key is final: the next press is a new sale.
      if (errorStatus(err) === 409) {
        setKey(newKey());
        registerService.get(gymId).then(onPage, () => undefined);
      }
    }
  };

  const number = state.done === null ? null : (state.receiptNumber ?? null);
  const recorded =
    state.done === null ? null : (
      <SaleRecorded
        words={state.done}
        note={
          state.onTerminal === true
            ? "It is in today's list below. To give the money back, press Refund on its row."
            : "It is in today's list below. If it was a mistake, press ⋯ on its row, then Void sale."
        }
        onNew={() => setState({ busy: false, error: null, done: null })}
        below={number !== null && state.receiptOpen ? <ReceiptBox gymId={gymId} gym={org} number={number} onClose={() => setState((was) => ({ ...was, receiptOpen: false }))} inMiddle /> : null}
      >
        {number !== null ? (
          <button
            type="button"
            className="c-btn c-btn-s"
            aria-haspopup="dialog"
            aria-label={receiptButtonLabel(number, 'this sale')}
            onClick={() => setState((was) => ({ ...was, receiptOpen: true }))}
          >
            <ReceiptText aria-hidden="true" className="w-4 h-4" />
            {RECEIPT_BUTTON}
          </button>
        ) : null}
      </SaleRecorded>
    );

  // No products yet: the same till with no sale in it, so what is under it is never drawn afresh.
  const empty = page.products.length === 0 && recorded === null;
  const full = lines.length >= SALE_LINES_MAX;
  const still = locked || state.busy || waiting || lostKey !== null;
  const found = productsMatching(page.products, find);
  const canAddTile = (p) => !still && !(full && tileInSale(shownLines, p.id) === null);
  // Enter with one product left adds it, and the box is cleared for the next, as a till's search does.
  const addOnlyMatch = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const only = found.length === 1 ? found[0] : undefined;
    if (only === undefined || !canAddTile(only)) return;
    change(addToBasket(shownLines, only));
    setFind('');
  };
  return (
    <div className="c-till-wrap">
      <div className={empty ? 'c-till c-till-empty' : 'c-till'}>
      <section className="c-card p-4 md:p-5 flex flex-col gap-4 c-till-pick" aria-label="Pick a product">
        {empty ? (
          <>
            <h2 className="c-h2">Products</h2>
            <EmptyPage page="sell" words="You have no products yet. Add what you sell at the desk, such as water or a towel, and it appears here." />
            {canAdd ? (
              <button type="button" className="c-btn c-btn-p c-btn-lg self-start" disabled={locked} onClick={onAddProduct}>
                Add your first product
              </button>
            ) : (
              <p className="c-s14 c-t3 m-0">The owner, or staff who can change membership types and prices, can add products.</p>
            )}
          </>
        ) : (
          <>
        <div className="c-till-head">
          <div className="flex flex-col gap-1 min-w-0">
            <h2 className="c-h2">Products</h2>
            <p className="c-s14 c-t2 m-0">Press a product to add it to the sale.</p>
          </div>
          {canAdd ? (
            <button type="button" className="c-btn c-btn-s" disabled={locked} onClick={onAddProduct}>
              Add a product
            </button>
          ) : null}
        </div>
        <label className="c-search w-full md:w-[340px]">
          <Search aria-hidden="true" className="w-[18px] h-[18px]" />
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            maxLength={100}
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={addOnlyMatch}
            className="c-input"
          />
        </label>
        {found.length === 0 ? <p className="c-s14 c-t2 m-0">{`No product matches "${find.trim()}".`}</p> : null}
        <ul className="c-tiles" aria-label="Products to add">
          {found.map((p) => {
            const inSale = tileInSale(shownLines, p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={inSale === null ? 'c-tile' : 'c-tile c-tile-on'}
                  data-product={p.id}
                  disabled={!canAddTile(p)}
                  aria-label={`Add ${p.name} · ${productTileFacts(p, page.tax)}${inSale === null ? '' : `, ${inSale}`}`}
                  onClick={() => change(addToBasket(shownLines, p))}
                >
                  <span className="c-s15 c-w6 c-t1">{p.name}</span>
                  <span className="c-s14 c-t2 c-num">{productTileFacts(p, page.tax)}</span>
                  {inSale !== null ? <span className="c-tag c-tag-soft">{inSale}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
        {full ? <p className="c-s14 c-t2 m-0">{`One sale can hold up to ${String(SALE_LINES_MAX)} products. Take payment for these, then start a new sale.`}</p> : null}
        {oldMoney !== null ? <TabLine text={oldMoney} onOpenTab={onOpenTab} /> : null}
          </>
        )}
      </section>

      {empty ? null : (

      <section
        ref={saleBox}
        className={scrolls === 'both' ? 'c-card c-till-sale' : `c-card c-till-sale c-till-sale-${scrolls}`}
        aria-label="New sale"
        // A browser does not scroll for a field it takes to be in the window, though the bar is over it.
        onKeyUp={(e) => {
          if (e.key === 'Tab') e.target.scrollIntoView?.({ block: 'nearest' });
        }}
      >
        {recorded !== null ? (
          <div className="c-sale-b">
            <h2 className="c-h2">New sale</h2>
            {recorded}
          </div>
        ) : (
          <>
            <div className="c-sale-b">
              <h2 className="c-h2">New sale</h2>
              <WhoPicker
                gymId={gymId}
                who={who}
                setWho={(next) => {
                  setWho(next);
                  touched();
                }}
                person={person}
                setPerson={(next) => {
                  setPerson(next);
                  touched();
                }}
                mustPick={false}
                disabled={still}
                addMemberTo={addMemberTo}
              />
              {resumed.map((payment) => (
                <ResumedSale key={payment.id} gymId={gymId} payment={payment} showName onPaid={() => registerService.get(gymId).then(onPage, () => undefined)} onClose={() => setResumed((was) => was.filter((w) => w.id !== payment.id))} />
              ))}
              {view.rows.length > 0 ? (
                <div className="flex flex-col">
                  <h3 className="c-label m-0 mb-2">In this sale</h3>
                  <ul className="list-none m-0 p-0 flex flex-col" aria-label="In this sale">
                    {view.rows.map((row) => (
                      <BasketLine
                        key={row.key}
                        row={row}
                        offered={offered}
                        onOpenTab={onOpenTab}
                        disabled={still}
                        onQuantity={(text) => change(shownLines.map((l, i) => (i === row.index ? { ...l, quantityText: text } : l)))}
                        onDiscount={(id) => {
                          if (gift !== null && row.discount !== null && row.discount.id === gift.discount.id) setFriendGiftRemoved(true);
                          change(withLineDiscount(shownLines, row.index, id, page));
                          setCode((was) => ({ ...was, note: null, appliedId: null }));
                        }}
                        onRemove={() => change(shownLines.filter((_, i) => i !== row.index))}
                      />
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="c-s14 c-t2 m-0">Nothing in this sale yet. Press a product to add it.</p>
              )}

              {view.rows.length > 0 && gift !== null ? (
                <FriendGiftNote
                  gift={gift}
                  applied={giftOn !== -1}
                  fits={giftFits}
                  what={view.rows.length === 1 ? (view.rows[0]?.product?.name ?? null) : 'these products'}
                  onRemove={() => {
                    setFriendGiftRemoved(true);
                    change(withoutDiscount(shownLines, gift.discount.id));
                  }}
                  onPutBack={() => {
                    setFriendGiftRemoved(false);
                    change(withFriendGift(shownLines, page, gift.discount.id));
                  }}
                  disabled={still}
                />
              ) : null}
              {view.rows.length > 0 && memberGift !== null ? (
                <MemberGiftNote
                  gift={memberGift}
                  applied={giftLine !== null}
                  fits={view.giftFits}
                  what={view.rows.length === 1 ? (view.rows[0]?.product?.name ?? null) : 'these products'}
                  onRemove={() => {
                    setGiftRemoved(true);
                    touched();
                  }}
                  onPutBack={() => {
                    setGiftRemoved(false);
                    touched();
                  }}
                  disabled={still}
                />
              ) : null}
              {view.rows.length > 0 && hasCodes ? (
                <div className="c-field">
                  <label className="c-label" htmlFor={codeId}>
                    Promo code
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id={codeId}
                      className="c-input"
                      style={{ maxWidth: 220, textTransform: 'uppercase' }}
                      value={code.text}
                      maxLength={40}
                      autoComplete="off"
                      disabled={still}
                      onChange={(e) => setCode({ text: e.target.value, note: null, appliedId: null })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') applyCode();
                      }}
                    />
                    <button type="button" className="c-btn c-btn-s c-btn-lg" disabled={still} onClick={applyCode}>
                      Apply
                    </button>
                  </div>
                  {codeNote !== null ? (
                    <TabLine text={codeNote} onOpenTab={onOpenTab} role="status" />
                  ) : (
                    <p className="c-s14 c-t3 m-0">If the customer gives a code, type it here and press Apply.</p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="c-sale-f" data-testid="sale-foot">
              {setup !== null ? (
                <div className="c-strip c-strip-plain" data-testid="sell-terminal-setup">
                  <p className="c-strip-words c-s14 c-t1 m-0">{setup.line}</p>
                  {setup.button !== null && paymentsTo !== null ? (
                    <Link to={paymentsTo} className="c-btn c-btn-s">
                      {setup.button}
                    </Link>
                  ) : null}
                </div>
              ) : null}

              {view.summary !== null ? (
                <dl className="flex flex-col gap-1 m-0" data-testid="sale-summary">
                  {view.summary.lines.map((line) => (
                    <div key={line.label} className="flex justify-between gap-4">
                      <dt className={line.strong ? 'c-s16 c-w7 c-t1' : 'c-s14 c-t2'}>{line.label}</dt>
                      <dd className={`m-0 c-num ${line.strong ? 'c-s16 c-w7 c-t1' : 'c-s14 c-t2'}`}>{line.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              {/* The payment method, what to collect, then the button: nobody comes to the button without passing the method it
                  records (33a). Nothing here is held over the rest of the sale: the bar below does that. */}
              <div ref={payPart} className={hasLines ? 'c-sale-pay c-sale-pay-on' : 'c-sale-pay'} data-testid="sale-pay">
                <PayPicker
                  method={chosen}
                  setMethod={(next) => {
                    setMethod(next);
                    setMethodPicked(true);
                    touched();
                  }}
                  choices={methodChoices}
                  disabled={still}
                />
                {onTerminal && terminals.length > 1 ? (
                  <div className="c-field">
                    <label className="c-label" htmlFor={terminalPickId}>
                      Terminal
                    </label>
                    <select id={terminalPickId} className="c-input" value={terminalId ?? ''} disabled={still} onChange={(e) => setTerminalId(e.target.value === '' ? null : e.target.value)}>
                      <option value="">Choose a Terminal</option>
                      {terminals.map((t) => (
                        <option key={t.id} value={t.id}>
                          {cardTerminalSerial(t) === null ? payTerminalName(t) : `${payTerminalName(t)} · ${cardTerminalSerial(t)}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {onTerminal ? (
                  <p className="c-s14 c-t3 m-0">{TERMINAL_SALE_HINT}</p>
                ) : saleHint(chosen, view.summary === null ? null : view.summary.total) !== null ? (
                  <p className="c-s14 c-t2 m-0" data-testid="sale-hint">
                    {saleHint(chosen, view.summary === null ? null : view.summary.total)}
                  </p>
                ) : null}
                {view.problem !== null && lines.length > 0 && view.rows.every((r) => r.problem === null) ? <TabLine text={view.problem} onOpenTab={onOpenTab} /> : null}
                <div className="c-sale-take">
                  <button
                    ref={takeButton}
                    type="button"
                    className="c-btn c-btn-p c-btn-lg c-btn-take"
                    disabled={still || view.problem !== null || view.summary === null}
                    aria-disabled={tooSoon === 0 ? undefined : true}
                    onClick={() => {
                      if (tooSoon === 0) void sell();
                      else setTooSoon((n) => n + 1);
                    }}
                  >
                    {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                    {state.busy ? (onTerminal ? 'Sending…' : 'Recording…') : takeWords}
                  </button>
                </div>
              </div>

              <div ref={answerBox} className="c-sale-after">
              {lostKey !== null ? (
                <div className="c-strip c-strip-warn" data-testid="terminal-pay-lost">
                  <p className="c-strip-words c-s14 c-t1 m-0" role="alert">
                    {TERMINAL_SALE_LOST}
                  </p>
                  <div>
                    <button
                      type="button"
                      className="c-btn c-btn-s"
                      disabled={state.busy}
                      onClick={() => {
                        const again = lostKey;
                        setLostKey(null);
                        void sendToTerminal(again);
                      }}
                    >
                      {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                      Check again
                    </button>
                  </div>
                </div>
              ) : null}
              {onTill !== null && onTill.payment.step !== 'done' ? (
                <TerminalPayBox gymId={gymId} entryId={null} payment={onTill.payment} name={buyerName} showName={terminals.length > 1} onAnswer={onTillAnswer} onEnded={(why) => setState({ busy: false, error: why, done: null })} />
              ) : null}
              {onTill !== null && onTill.payment.step === 'done' && onTill.payment.outcome !== 'paid' ? (
                <div className={`c-strip c-strip-${terminalOutcomeTone(onTill.payment)}`} data-testid="terminal-pay-ended" data-tone={terminalOutcomeTone(onTill.payment)}>
                  <OutcomeIcon tone={terminalOutcomeTone(onTill.payment)} />
                  <p className="c-strip-words c-s14 c-t1 m-0" role="alert">
                    {terminalPayOutcomeLine(onTill.payment, buyerName, onTill.payment.amountMinor)}
                  </p>
                  <div className="flex flex-wrap gap-2 w-full">
                    {!mayHavePaid(onTill.payment) && pickedTerminal !== undefined ? (
                      <button
                        type="button"
                        className="c-btn c-btn-p"
                        disabled={state.busy}
                        onClick={() => {
                          const next = newKey();
                          setKey(next);
                          void sendToTerminal(next);
                        }}
                      >
                        {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                        Try again
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="c-btn c-btn-s"
                      disabled={state.busy}
                      onClick={() => {
                        setOnTill(null);
                        setKey(newKey());
                        if (!mayHavePaid(onTill.payment)) {
                          setMethod('cash');
                          setMethodPicked(true);
                        }
                      }}
                    >
                      {mayHavePaid(onTill.payment) ? 'Close' : 'Record another way'}
                    </button>
                  </div>
                </div>
              ) : null}
              {state.error !== null ? <Refusal>{state.error}</Refusal> : null}
              </div>
            </div>
          </>
        )}
      </section>

      )}

      <div className="c-till-below">{below}</div>
      </div>

      {/* This bar stays at the foot of the window until the sale's own button is in sight: beside the products a sale can be
          longer than the window, and on a tablet and a phone it is under every product. It records nothing. */}
      {hasLines && saleOpen ? (
        <section className={takeSeen ? 'c-till-bar c-till-bar-off' : 'c-till-bar'} aria-label="Sale so far">
          <p className="c-till-bar-words m-0">
            {view.summary !== null ? <span className="c-s16 c-w7 c-t1 c-num">{view.summary.total}</span> : null}
            <span className="c-s14 c-t2">{basketCountWords(view.rows)}</span>
          </p>
          <button type="button" className="c-btn c-btn-p c-btn-lg" onClick={showPayment}>
            Take payment
          </button>
        </section>
      ) : null}
    </div>
  );
}

const OUTCOME_ICONS = { good: Check, plain: Info, warn: TriangleAlert, bad: TriangleAlert };
const OUTCOME_COLOURS = { good: 'var(--good)', plain: 'var(--t2)', warn: 'var(--warn)', bad: 'var(--bad)' };
/** The mark at the start of a Terminal payment's ending, in its colour. */
function OutcomeIcon({ tone }) {
  const Icon = OUTCOME_ICONS[tone] ?? Info;
  return <Icon aria-hidden="true" className="w-5 h-5 flex-shrink-0" style={{ color: OUTCOME_COLOURS[tone] ?? 'var(--t2)' }} />;
}

/** A sale left waiting on a Terminal when Sell was closed (18d-vi-b-ii): its box until it ends, then
 *  how it ended, with Close. */
function ResumedSale({ gymId, payment: first, showName, onPaid, onClose }) {
  const [payment, setPayment] = useState(first);
  const [problem, setProblem] = useState(null);
  const answer = (next) => {
    setPayment((was) => (was.step === 'done' ? was : next));
    if (next.step === 'done' && next.outcome === 'paid') onPaid();
  };
  if (payment.step !== 'done') {
    return (
      <div className="flex flex-col gap-2">
        <TerminalPayBox gymId={gymId} entryId={null} payment={payment} name={null} showName={showName} onAnswer={answer} onEnded={setProblem} />
        {problem !== null ? <Refusal>{problem}</Refusal> : null}
      </div>
    );
  }
  return (
    <div className={`c-strip c-strip-${terminalOutcomeTone(payment)}`} data-testid="terminal-sale-resumed" data-tone={terminalOutcomeTone(payment)}>
      <OutcomeIcon tone={terminalOutcomeTone(payment)} />
      <p className="c-strip-words c-s14 c-t1 m-0" role="status">
        {payment.outcome === 'paid' ? `${terminalPayOutcomeLine(payment, null, payment.amountMinor)} It is in today's list below.` : terminalPayOutcomeLine(payment, null, payment.amountMinor)}
      </p>
      <div>
        <button type="button" className="c-btn c-btn-s" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/** Memberships are sold on the member's own page (Kd, 2026-10-14): find them here, and
 *  their page opens with Add membership already open. */
function MembershipFinder({ gymId, words, locked, addMemberTo, onOpen }) {
  const [person, setPerson] = useState(null);
  return (
    <section id="sell-membership" className="c-card p-4 md:p-5 flex flex-col gap-4" aria-label="Sell a membership">
      <div className="flex flex-col gap-1">
        <h2 className="c-h2">Sell a membership</h2>
        <p className="c-s14 c-t2 m-0">Memberships are sold on the {words.person}&apos;s own page, where you pick the membership, a discount if there is one, and the payment method.</p>
      </div>
      <WhoPicker gymId={gymId} who="member" setWho={() => undefined} person={person} setPerson={setPerson} mustPick disabled={locked} addMemberTo={addMemberTo} />
      {person !== null ? (
        <button
          type="button"
          className="c-btn c-btn-p c-btn-lg self-start"
          disabled={locked}
          onClick={() => {
            onOpen(person.entryId);
            setPerson(null);
          }}
        >
          {`Add a membership for ${person.name}`}
        </button>
      ) : null}
    </section>
  );
}

/** Change stock count on a person's page opens Sell at its products. */
function ScrollHere({ target }) {
  useEffect(() => {
    target.current?.scrollIntoView?.({ block: 'start' });
  }, [target]);
  return null;
}

/** The day's product sales and membership payments, newest first, with the day's total: today,
 *  or an earlier day picked to find a sale to refund (18p). */
/** Which day the Revenue card and the list show: "View another day" opens a calendar; on another day, Back to today. */
function DayButtons({ pick, today, onDay }) {
  const onToday = pick === null || pick === today;
  return (
    <>
      {!onToday ? (
        <button type="button" className="c-btn c-btn-s" onClick={() => onDay(null)}>
          Back to today
        </button>
      ) : null}
      <DatePick label="View another day" button="View another day" value={pick ?? today} min="2000-01-01" max={today} today={today} onChange={(day) => onDay(day === today ? null : day)} newLook />
    </>
  );
}

function Takings({ gymId, org, page, pick, onDay, between = null, locked, canOpenPeople, onOpenPerson, onPage, onReload, squareEveryMs, refundSale = null, onStock }) {
  /** Another day's list is read here, apart from the page; `pick` is the day picked, null for today. */
  const [other, setOther] = useState({ day: null, page: null, error: null });
  const onToday = pick === null || pick === page.today;
  const shownPage = onToday ? page : other.day === pick ? other.page : null;
  const [asking, setAsking] = useState(null);
  /** The Void sale box's reason, and whether Void sale was pressed with none picked. */
  const [voidReason, setVoidReason] = useState({ reason: '', tried: false });
  /** The sale whose refund box is open, by its row's key, and whether it sends the money to the card. */
  const [refunding, setRefunding] = useState(null);
  /** A refund on its way: the box in the middle stays until its answer. */
  const [refundSending, setRefundSending] = useState(false);
  /** The row whose receipt is open, by its key. */
  const [receiptFor, setReceiptFor] = useState(null);
  const [state, setState] = useState({ busy: false, error: null, done: null });
  const [all, setAll] = useState(false);
  /** Which kind of the day's takings is shown (18q-ii): all, products, memberships or fees. */
  const [tab, setTab] = useState('all');
  const phone = usePhone();

  // Another day picked, here or at the top of the page: what was open on the last one closes.
  const [seenPick, setSeenPick] = useState(pick);
  if (seenPick !== pick) {
    setSeenPick(pick);
    setAsking(null);
    setRefunding(null);
    setReceiptFor(null);
    setAll(false);
    setState({ busy: false, error: null, done: null });
  }

  const loadOther = useCallback(
    (day) =>
      registerService.get(gymId, day).then(
        (next) => setOther({ day, page: next, error: null }),
        (err) => setOther({ day, page: null, error: errorText(err, "We couldn't load that day's sales.") }),
      ),
    [gymId],
  );
  useEffect(() => {
    if (pick !== null && pick !== page.today) void loadOther(pick);
  }, [pick, page.today, loadOther]);

  // A refund to the card still with Square: the worker tells no page, so this one reads again by itself for a while.
  useReadWhileSquareWaits(
    salesWaitOnSquare(shownPage?.sales),
    () => {
      void onReload();
      if (!onToday) void loadOther(pick);
    },
    squareEveryMs,
  );
  /** What a refund or a void of a refund did, said where it was done; the list is read again. */
  const doneHere = (key) => (words, sent) => {
    setRefunding(null);
    setRefundSending(false);
    setState({ busy: false, error: null, done: { key, words, sent: sent ?? null, read: shownPage } });
    // Today's list says the refunds noted today, whichever day's sale they were for.
    void onReload();
    if (!onToday) void loadOther(pick);
  };

  const askVoid = (key) => {
    setVoidReason({ reason: '', tried: false });
    setRefunding(null);
    setState((was) => ({ ...was, error: null }));
    setAsking(key);
  };

  const voidSale = async (row) => {
    if (voidReason.reason === '') {
      setVoidReason((v) => ({ ...v, tried: true }));
      return;
    }
    setState({ busy: true, error: null, done: null });
    try {
      onPage(await registerService.voidSale(gymId, row.sale.id, { reason: voidReason.reason }));
      setState({ busy: false, error: null, done: { key: row.key, words: saleVoidedWords(row.basket) } });
      setAsking(null);
    } catch (err) {
      // Said inside the box, which stays open: the page behind it is covered.
      setState({ busy: false, error: errorText(err, "We couldn't void that sale. Try again."), done: null });
    }
  };

  const rows = shownPage === null ? [] : rowsOfKind(takingsRows(shownPage, org.timezone, org.clockFormat), tab);
  const paymentsNote = takingsPaymentsNote(rows);
  const shown = all ? rows : rows.slice(0, TAKINGS_FOLDED);
  // Refunds to review: the sale's Refund to card box, as its own button opens it, or the sale alone where it opens nothing.
  const [refundRow, setRefundRow] = useState(null);
  if (refundSale !== null && refundRow === null && shownPage !== null) {
    const row = rows.find((r) => (r.basket?.lines ?? []).some((line) => line.id === refundSale.saleId));
    setRefundRow(row?.key ?? 'none');
    if (row !== undefined) {
      setAll(true);
      if (refundSale.open) setRefunding({ saleId: row.key, toCard: true });
    }
  }
  const refundNote = refundRow === null || refundSale === null || (pick ?? page.today) !== refundSale.day ? null : refundRow === 'none' ? REFUND_SALE_NOT_SHOWN : refundSale.open || (refundSale.place ?? null) !== null ? null : CARD_REFUND_LATE_LINE;
  useEffect(() => {
    if (refundRow !== null) document.querySelector(`[data-sale-row="${refundRow}"]`)?.scrollIntoView?.({ block: 'center' });
  }, [refundRow]);

  const revenue = shownPage === null ? null : dayRevenue(shownPage, org.country ?? null);
  const heading = shownPage === null ? null : salesHeading(shownPage, rows, tab);
  const loadingOrFailed =
    other.error !== null && shownPage === null ? (
      <Refusal>{other.error}</Refusal>
    ) : (
      <p className="c-s14 c-t2 m-0">Loading that day…</p>
    );

  return (
    <>
      <section id="takings" className="c-card p-4 md:p-5 flex flex-col gap-4" aria-label={revenue?.title ?? 'Revenue'} data-testid="revenue-card">
        <div className="c-page-headrow">
          <div className="flex flex-col gap-1 min-w-0">
            <h2 className="c-h2">{revenue?.title ?? '…'}</h2>
            {revenue !== null ? <p className="c-s14 c-t2 m-0">{revenue.day}</p> : null}
          </div>
          <div className="c-page-headrow-a">
            <DayButtons pick={pick} today={page.today} onDay={onDay} />
          </div>
        </div>
        {revenue === null ? (
          loadingOrFailed
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <p className="c-big m-0 c-t1" data-testid="revenue-total">
                {revenue.total}
              </p>
              {revenue.from !== null ? (
                <p className="c-s14 c-t2 m-0" data-testid="revenue-from">
                  {revenue.from}
                </p>
              ) : null}
            </div>
            {revenue.methods.length > 0 ? (
              <dl className="c-rev-ways" aria-label="How it was paid">
                {revenue.methods.map((m) => (
                  <div key={m.key}>
                    <dt className="c-s14 c-t2">{m.label}</dt>
                    <dd className="m-0 c-s15 c-w6 c-t1 c-num">{m.amount}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {takingsNotes(shownPage, 'all').map((note) => (
              <p key={note} className="c-s14 c-t2 m-0">
                {note}
              </p>
            ))}
          </>
        )}
      </section>

      {between}

      <section className="c-card" aria-label={onToday ? "Today's takings" : 'Takings on another day'} data-testid="takings-list">
        <div className="flex flex-col gap-3 p-4 md:p-5">
          <div className="flex flex-col gap-1">
            <h2 className="c-h2">{heading?.title ?? '…'}</h2>
            {heading?.sub != null ? <p className="c-s14 c-t2 m-0">{heading.sub}</p> : null}
          </div>
          {shownPage === null ? (
            loadingOrFailed
          ) : (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of sale">
                {TAKINGS_TABS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={tab === key}
                    className={tab === key ? 'c-chip c-chip-on' : 'c-chip'}
                    onClick={() => {
                      setTab(key);
                      setAll(false);
                    }}
                  >
                    {label}
                    <span className="c-n">{takingsTabTotal(shownPage, key)}</span>
                  </button>
                ))}
              </div>
              {/* All is the Revenue card above; a kind says its own share here. */}
              {tab === 'all' ? null : (
                <>
                  <p className="c-s15 c-w6 c-t1 m-0" data-testid="takings-line">
                    {takingsWords(shownPage, tab)}
                  </p>
                  {takingsNotes(shownPage, tab).map((note) => (
                    <p key={note} className="c-s14 c-t2 m-0">
                      {note}
                    </p>
                  ))}
                </>
              )}
            </>
          )}
          {state.error !== null && asking === null ? <Refusal>{state.error}</Refusal> : null}
          {refundNote !== null ? (
            <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }} role="status" data-testid="sale-review-note">
              {refundNote}
            </p>
          ) : null}
        </div>
        {rows.length > 0 ? (
          <ul className="list-none m-0 p-0">
            {shown.map((row) => {
              const menu = saleBasketMenu(row.basket, row.title, (toCard) => {
                setAsking(null);
                setRefunding({ saleId: row.key, toCard });
              });
              const items = locked ? [] : [...menu.items];
              if (row.canUndo && !locked) items.push({ ...SALE_MENU_WORDS.voidSale, danger: true, onPick: () => askVoid(row.key) });
              const opensPerson = row.person !== null && canOpenPeople;
              // On a phone the row's ⋯ holds every one of its buttons (the PhoneSell board).
              const phoneItems = [
                { label: RECEIPT_BUTTON, onPick: () => setReceiptFor(row.key) },
                ...(opensPerson ? [{ label: 'Open their page', onPick: () => onOpenPerson(row.person.entryId) }] : []),
                ...items,
              ];
              const said = state.done !== null && state.done.key === row.key ? saleSaidNow(state.done, row.basket, state.done.read !== shownPage) : null;
              const question = asking === row.key && row.sale !== null ? questionParts(voidSaleQuestion(row.basket)) : null;
              return (
                <li key={row.key} className="flex flex-col gap-2 p-4" style={LINE} data-testid="takings-row" data-sale-row={row.key}>
                  <div className="c-sale-row">
                    <div className="c-sale-row-words">
                      <p className="c-s15 c-w6 c-t1 m-0">
                        <span style={row.undone ? { textDecoration: 'line-through' } : undefined}>{row.title}</span>
                        {row.undone ? <span className="c-tag c-tag-plain ml-2">Voided</span> : null}
                        {row.refundTag !== null ? <span className="c-tag c-tag-warn ml-2">{row.refundTag}</span> : null}
                      </p>
                      <p className="c-s14 c-t2 m-0">{row.facts}</p>
                      {row.voided !== null ? <p className="c-s14 c-t2 m-0">{row.voided}</p> : null}
                    </div>
                    <div className="c-sale-row-end">
                      <span className="c-sale-row-money" style={row.undone ? { textDecoration: 'line-through', color: 'var(--t2)' } : undefined}>
                        {row.amount}
                      </span>
                      {phone ? <MoreMenu label={null} alignRight ariaLabel={`More for the sale of ${row.title}`} items={phoneItems} disabled={state.busy} /> : null}
                    </div>
                  </div>
                  {/* Kd's click-through: the amount alone at the right, the same edge on every row; the buttons on a line
                      of their own, always in the same order, so nothing zig-zags from one row to the next. */}
                  {phone ? null : (
                    <div className="c-sale-row-acts">
                      <button
                        type="button"
                        className="c-btn c-btn-s c-btn-sm"
                        aria-haspopup="dialog"
                        aria-label={receiptButtonLabel(row.receiptNumber, row.title)}
                        onClick={() => setReceiptFor(row.key)}
                      >
                        {RECEIPT_BUTTON}
                      </button>
                      {opensPerson ? (
                        <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={() => onOpenPerson(row.person.entryId)} aria-label={`Open ${row.person.name}'s page`}>
                          Open their page
                        </button>
                      ) : null}
                      {items.length > 0 ? <MoreMenu label={menu.label} compact={menu.label !== null} alignRight={false} ariaLabel={menu.ariaLabel} items={items} disabled={state.busy} /> : null}
                    </div>
                  )}
                  {said !== null ? (
                    <p className="c-s14 c-t1 c-w6 m-0" role="status">
                      {said}
                    </p>
                  ) : null}
                  {receiptFor === row.key ? <ReceiptBox gymId={gymId} gym={org} number={row.receiptNumber} onClose={() => setReceiptFor(null)} inMiddle /> : null}
                  {saleRefundPick(refunding, row.key) !== null && row.basket !== null ? (
                    <MiddleBox label={SALE_MENU_WORDS.refund.label} busy={refundSending} onClose={() => setRefunding(null)} testId="sale-refund-middle">
                      <BasketRefundBox
                        gymId={gymId}
                        country={org.country}
                        basket={row.basket}
                        who={row.sale.person?.name ?? null}
                        toCard={refunding.toCard}
                        paymentsTo={placeFor(org.slug, viewerPrivileges(org), 'payments')}
                        onSending={setRefundSending}
                        onDone={doneHere(row.key)}
                        onStopped={() => {
                          void onReload();
                          if (!onToday) void loadOther(pick);
                        }}
                        onClose={() => setRefunding(null)}
                      />
                    </MiddleBox>
                  ) : null}
                  {question !== null ? (
                    <MiddleBox label={question.title} busy={state.busy} error={state.error} onClose={() => setAsking(null)} testId="void-sale-middle">
                      <form
                        noValidate
                        className="c-inbox flex flex-col gap-3"
                        data-testid="void-sale"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!state.busy) void voidSale(row);
                        }}
                      >
                        <p className="c-inbox-t c-s15 c-w6 c-t1 m-0">{question.title}</p>
                        {question.body !== null ? <p className="c-s14 c-t2 m-0">{question.body}</p> : null}
                        <label className="c-field">
                          <span className="c-label">Why are you voiding it?</span>
                          <select className="c-sel" value={voidReason.reason} onChange={(e) => setVoidReason({ reason: e.target.value, tried: false })}>
                            <option value="">Choose one</option>
                            {SALE_VOID_CHOICES.map((reason) => (
                              <option key={reason.value} value={reason.value}>
                                {reason.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {voidReason.tried ? (
                          <span className="c-s14" style={{ color: 'var(--bad)' }} role="alert">
                            Pick why you are voiding it.
                          </span>
                        ) : null}
                        <div className="c-inbox-a">
                          <button type="submit" disabled={state.busy} className="c-btn c-btn-danger">
                            {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                            Void sale
                          </button>
                          <button type="button" onClick={() => setAsking(null)} disabled={state.busy} className="c-btn c-btn-s" data-autofocus>
                            Keep it
                          </button>
                        </div>
                      </form>
                    </MiddleBox>
                  ) : null}
                  {row.basket !== null ? <SquareRefundsToPlace key={`${row.key}-${refundSale?.place ?? ''}`} gymId={gymId} basket={row.basket} canAct={!locked && page.canSell} opened={refundSale?.place ?? null} onDone={doneHere(row.key)} /> : null}
                  {row.basket !== null
                    ? row.basket.lines.map((line) => (
                        <SaleRefundLines key={line.id} gymId={gymId} gym={org} sale={line} named={row.basket.lines.length > 1} canAct={!locked && page.canSell} onDone={doneHere(row.key)} onStock={onStock} />
                      ))
                    : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {rows.length > TAKINGS_FOLDED ? (
          <div className="p-4" style={LINE}>
            <button type="button" className="c-btn c-btn-s c-btn-lg w-full md:w-auto" aria-expanded={all} onClick={() => setAll((was) => !was)}>
              {all ? `Show only the newest ${String(TAKINGS_FOLDED)}` : `Show all ${String(rows.length)}`}
            </button>
          </div>
        ) : null}
        {paymentsNote !== null ? (
          <p className="px-4 py-3 c-s14 c-t2 m-0" style={LINE}>
            {paymentsNote}
          </p>
        ) : null}
      </section>
    </>
  );
}

export default function Sell() {
  const { orgSlug } = useParams();
  const location = useLocation();
  const { loading: orgLoading, error: orgError, org, notFound, reload } = useConsoleOrg(orgSlug);
  const gymId = org?.id ?? null;
  const may = canOpenSell(viewerPrivileges(org));
  // Each answer carries the gym it was asked for, so another gym's sales are never drawn.
  const [state, setState] = useState({ gymId: null, error: null, refused: false, page: null });
  // Search's Products line opens Sell at its Products box ("/sell#products").
  useSectionLink(state.page !== null);
  // Register, Products, Tax and Discounts (V4a-i): an address or a press elsewhere can open any of them.
  const [opened, setOpened] = useState(() => ({ key: location.key, tab: sellTabFor(location.hash, location.state) }));
  if (opened.key !== location.key) setOpened({ key: location.key, tab: sellTabFor(location.hash, location.state) });
  const tab = opened.key === location.key ? opened.tab : sellTabFor(location.hash, location.state);
  const setTab = (next) => setOpened({ key: location.key, tab: next });
  const tabsId = useId();
  const [addAsk, setAddAsk] = useState(0);
  const [personId, setPersonId] = useState(null);
  /** Their page opens with Add membership open: it was opened to sell one. */
  const [personAdds, setPersonAdds] = useState(false);
  const [columns, setColumns] = useState(null);
  /** The day the Revenue card and the list show; null is today. Opened from Overview's Refunds to review: that sale's day. */
  const [day, setDay] = useState(() => location.state?.refundSale?.day ?? null);
  // Sell a membership at the top of the page: its card, once the Register is drawn, and its name box.
  const [toMembership, setToMembership] = useState(0);
  useEffect(() => {
    if (toMembership === 0) return;
    const card = document.getElementById('sell-membership');
    card?.scrollIntoView?.({ block: 'start' });
    card?.querySelector('input')?.focus({ preventScroll: true });
  }, [toMembership]);
  const productsRef = useRef(null);
  // Scrolled to once the Products tab is drawn, never in the press that opens it (round one, L1).
  const [toProducts, setToProducts] = useState(0);
  useEffect(() => {
    if (toProducts > 0) productsRef.current?.scrollIntoView?.({ block: 'start' });
  }, [toProducts]);
  // Change stock count: that product's Change, opened from a sale or a person's page.
  const [changeAsk, setChangeAsk] = useState({ productId: location.state?.productId ?? null, n: location.state?.productId ? 1 : 0 });
  // A person's page can lead here with them already picked.
  const sent = location.state?.sellTo;
  const firstPerson = sent && typeof sent.entryId === 'string' && typeof sent.name === 'string' ? { entryId: sent.entryId, name: sent.name, email: null, memberNumber: null, past: sent.past === true } : null;

  const load = useCallback(() => {
    if (gymId === null || !may) return Promise.resolve();
    return registerService.get(gymId).then(
      (page) => setState({ gymId, error: null, refused: false, page }),
      (err) => setState((was) => ({ gymId, error: errorText(err, "We couldn't load this page."), refused: errorStatus(err) === 403, page: was.gymId === gymId ? was.page : null })),
    );
  }, [gymId, may]);

  useEffect(() => {
    load();
    // A desk leaves this tab open for days: "Today" is read again whenever it is looked at.
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [load]);

  const openPerson = (entryId, adds = false) => {
    setPersonId(entryId);
    setPersonAdds(adds);
    if (columns === null && gymId !== null) {
      orgService.getMemberList(gymId).then(
        (res) => setColumns(res.data.list),
        () => undefined,
      );
    }
  };

  if (orgLoading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your organisation…" newLook />
      </div>
    );
  }
  if (orgError !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={orgError} onRetry={reload} newLook />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find an organisation you run at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your organisations
          </Link>
        </section>
      </div>
    );
  }

  const privileges = viewerPrivileges(org);
  const words = orgWords(org.orgType);
  const readOnly = consoleIsReadOnly(org);
  const mine = state.gymId === gymId ? state : { gymId, error: null, refused: false, page: null };
  const refused = !may || mine.refused;
  const page = mine.page;
  const setPage = (next) => setState({ gymId, error: null, refused: false, page: next });
  const sellsMemberships = canSellMemberships(privileges);
  const addProduct = () => {
    setTab('products');
    setAddAsk((n) => n + 1);
    setToProducts((n) => n + 1);
  };

  return (
    <div className="c-page c-sell">
      <header className="c-page-headrow">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Sell</h1>
          <p className="c-sub">{`Record what ${org.name} sells at the desk.`}</p>
        </div>
        {!refused && page !== null && page.canSell ? (
          <div className="c-page-headrow-a">
            <DayButtons
              pick={day}
              today={page.today}
              onDay={(next) => {
                setTab('register');
                setDay(next);
              }}
            />
            {sellsMemberships ? (
              <button
                type="button"
                className="c-btn c-btn-s"
                onClick={() => {
                  setTab('register');
                  setToMembership((n) => n + 1);
                }}
              >
                Sell a membership
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {refused ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{SELL_REFUSED}</p>
        </section>
      ) : page === null ? (
        mine.error !== null ? (
          <ConsoleFailed message={mine.error} onRetry={load} newLook />
        ) : (
          <ConsoleLoading label="Loading this page…" newLook />
        )
      ) : (
        <>
          {mine.error !== null ? <ConsoleFailed message={mine.error} onRetry={load} newLook /> : null}
          {readOnly ? <p className="c-s14 c-t3">{readOnlyNote(org.orgType)}</p> : null}

          <div className="c-utabs" role="tablist" aria-label="Sell">
            {SELL_TABS.map(({ key, label }) => (
              <button
                key={key}
                id={`${tabsId}-${key}`}
                type="button"
                role="tab"
                aria-selected={tab === key}
                aria-controls={`${tabsId}-${key}-panel`}
                onClick={() => setTab(key)}
                className={tab === key ? 'c-utab c-utab-on' : 'c-utab'}
              >
                {label}
                {key === 'products' ? (
                  <>
                    {' '}
                    <span className="c-n">{String(page.products.length)}</span>
                  </>
                ) : null}
              </button>
            ))}
          </div>

          {/* Every tab stays drawn, hidden while another is open, so what was typed in one is still there. */}
          <div role="tabpanel" id={`${tabsId}-register-panel`} aria-labelledby={`${tabsId}-register`} hidden={tab !== 'register'}>
            {page.canSell ? (
              <ProductSale
                key={`product-${gymId}`}
                gymId={gymId}
                org={org}
                page={page}
                locked={readOnly}
                firstPerson={firstPerson}
                addMemberTo={placeFor(orgSlug, privileges, 'addMember')}
                paymentsTo={placeFor(orgSlug, privileges, 'payments')}
                canAdd={page.canManage}
                onAddProduct={addProduct}
                onOpenTab={setTab}
                onPage={setPage}
                below={
                  <>
                    <Takings
                      gymId={gymId}
                      org={org}
                      page={page}
                      pick={day}
                      onDay={setDay}
                      between={sellsMemberships ? <MembershipFinder gymId={gymId} words={words} locked={readOnly} addMemberTo={placeFor(orgSlug, privileges, 'addMember')} onOpen={(entryId) => openPerson(entryId, true)} /> : null}
                      locked={readOnly}
                      canOpenPeople={sellsMemberships}
                      onOpenPerson={openPerson}
                      onPage={setPage}
                      onReload={load}
                      refundSale={location.state?.refundSale ?? null}
                      onStock={
                        page.canManage && !readOnly
                          ? (productId) => {
                              setTab('products');
                              setChangeAsk((was) => ({ productId, n: was.n + 1 }));
                              setToProducts((n) => n + 1);
                            }
                          : null
                      }
                    />
                  </>
                }
              />
            ) : (
              <section className="c-card p-5 md:p-6">
                <p className="c-s15 c-t2">{NO_SELLING_LINE}</p>
              </section>
            )}
          </div>

          <div role="tabpanel" id={`${tabsId}-products-panel`} aria-labelledby={`${tabsId}-products`} hidden={tab !== 'products'} ref={productsRef}>
            {location.state?.showProducts === true ? <ScrollHere target={productsRef} /> : null}
            <SellProducts key={`products-${gymId}`} gymId={gymId} country={org.country ?? null} page={page} locked={readOnly} lockedNote={readOnlyNote(org.orgType)} countryTo={placeFor(orgSlug, privileges, 'country')} addAsk={addAsk} changeAsk={changeAsk} onPage={setPage} />
          </div>
          <div role="tabpanel" id={`${tabsId}-tax-panel`} aria-labelledby={`${tabsId}-tax`} hidden={tab !== 'tax'}>
            <TaxRates key={`tax-${gymId}`} gymId={gymId} org={org} country={org.country ?? null} page={page} locked={readOnly} lockedNote={readOnlyNote(org.orgType)} onPage={setPage} />
          </div>
          <div role="tabpanel" id={`${tabsId}-discounts-panel`} aria-labelledby={`${tabsId}-discounts`} hidden={tab !== 'discounts'}>
            <SellDiscounts
              key={`discounts-${gymId}`}
              gymId={gymId}
              page={page}
              locked={readOnly}
              lockedNote={readOnlyNote(org.orgType)}
              membershipsTo={placeFor(orgSlug, privileges, 'memberships')}
              otherTo={placeFor(orgSlug, privileges, 'memberships')}
              referralTo={placeFor(orgSlug, privileges, 'referrals')}
              onPage={setPage}
            />
          </div>
        </>
      )}

      {personId !== null && gymId !== null ? (
        <MemberListPerson
          key={personId}
          gymId={gymId}
          gym={org}
          entryId={personId}
          list={columns}
          words={words}
          readOnly={readOnly}
          canRemove={canRemoveMembers(privileges)}
          addMembership={personAdds}
          onClose={() => setPersonId(null)}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}
