import {
  MEMBER_PAYMENT_METHOD_WORDS,
  paymentMethodsByHand,
  PRODUCTS_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_STOCK_MAX,
  SALE_QUANTITY_MAX,
  SALE_VOID_REASONS,
  SALE_VOID_REASON_WORDS,
  NAME_SOCIAL_SECURITY,
  TAX_NAME_MAX,
  TAX_RATES_MAX,
  taxNameHoldsSocialSecurity,
  billAmounts,
  pcmToTaxRateText,
  discountOff,
  formatMinor,
  memberGiftBillLine,
  isVisibleText,
  minorToPriceText,
  priceToMinor,
  saleAmounts,
  saleBaskets,
  taxNameForCountry,
  SALES_TAX_PCM_MAX,
  taxRateToPcm,
  currencyName,
} from '@app/shared';
import { sentTime } from './memberListPeople';
import { shortDay, voidedLine } from './memberBillsView';
import { saleRefundTag } from './saleRefundView';
import { say } from '../../utils/ownWords';

// THE SELL PAGE'S WORDS AND SUMS (spec Part 3 §14.3; ROADMAP 18b-i). Every sentence the
// page says is made here, from what the server sent; the page only draws them. The total
// shown is worked out by the same rule the server uses (`saleAmounts`), and the server
// refuses a sale that no longer comes to it.

const holds = (privileges, privilege) => Array.isArray(privileges) && privileges.includes(privilege);

/** May record a sale: the tick for recording what members pay. */
export function canSell(privileges) {
  return holds(privileges, 'billing.members');
}

/** May change the products and the tax: the tick for what the gym sells and its prices. */
export function canManageProducts(privileges) {
  return holds(privileges, 'memberships.manage');
}

/** Who has the Sell page in their menu: whoever may do either. */
export function canOpenSell(privileges) {
  return canSell(privileges) || canManageProducts(privileges);
}

/** May give a membership as paid from this page: the person's page asks the same two. */
export function canSellMemberships(privileges) {
  return canSell(privileges) && holds(privileges, 'members.confirm');
}

export const NO_SELLING_LINE = 'You can change products and tax here, but you can\'t record a sale. Ask the owner to turn on "Record members\' payments" for you.';
export const NO_MANAGING_LINE = 'The owner, or staff who can change membership types and prices, can add and change products and tax.';
export const SELL_REFUSED = "Your role doesn't allow you to sell or to change products. Ask the owner if you need to.";
/** What the desk does before pressing Take payment, in the words of how it is paid (Kd, 2026-12-01: the line it replaced,
 *  "Take the money yourself", read as nonsense). The app records the sale; it charges nobody. Null while the sale is empty:
 *  the sale's own line then says to add a product. */
export function saleHint(method, total) {
  if (total === null) return null;
  switch (method) {
    case 'cash':
      return `Collect ${total} in cash, then press Take payment to record the sale.`;
    case 'card_at_desk':
      return `Take ${total} on your own card machine, then press Take payment to record the sale.`;
    case 'bank_transfer':
      return `Check that ${total} has reached your bank, then press Take payment to record the sale.`;
    case 'upi':
      return `Check that ${total} has arrived by UPI, then press Take payment to record the sale.`;
    default:
      return `Collect ${total}, then press Take payment to record the sale.`;
  }
}

/** The products whose name holds what was typed, in the list's own order; all of them for nothing typed. */
export function productsMatching(products, typed) {
  const words = typed.trim().toLowerCase();
  return words === '' ? products : products.filter((p) => p.name.toLowerCase().includes(words));
}

/** How a sale is paid by hand at a gym in this country: UPI in India alone (18r). */
export const payChoicesFor = (country) => paymentMethodsByHand(country ?? null).map((value) => ({ value, label: MEMBER_PAYMENT_METHOD_WORDS[value] }));
export const methodWords = (method) => MEMBER_PAYMENT_METHOD_WORDS[method] ?? String(method);
/** Inside a sentence: "Bank transfer" reads "bank transfer", and "UPI" stays "UPI". */
const inSentence = (words) => (/^[A-Z]{2,}\b/.test(words) ? words : words.toLowerCase());

/** "8.25%" for 8250, "9.975%" for 9975. */
export function taxPercent(pcm) {
  return `${pcmToTaxRateText(pcm)}%`;
}

/** The gym's rate of this id, or null: no tax, or a rate since removed. */
export function rateById(tax, rateId) {
  if (rateId === null || rateId === undefined) return null;
  return tax.rates.find((r) => r.id === rateId) ?? null;
}

/** "GST 18%": a rate as every list and bill names it. */
export function rateLabel(rate) {
  return `${rate.name} ${taxPercent(rate.pcm)}`;
}

/** The gym's rates a product charges, in its order (18b-v-a); a rate since removed is left out. */
export function productRates(tax, product) {
  return (product.taxRateIds ?? []).map((id) => rateById(tax, id)).filter((r) => r !== null);
}

/** "GST 5% and QST 9.975%": a list of rates in one phrase. */
export function ratesLabel(rates) {
  const labels = rates.map(rateLabel);
  return labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** What this many of a product comes to, with its rates, by the server's own rule. */
export function productAmounts(product, quantity, tax, discountMinor = 0) {
  const rates = productRates(tax, product);
  const amounts = saleAmounts({ unitPriceMinor: product.priceMinor, quantity, taxPcms: rates.map((r) => r.pcm), taxIncluded: tax.included, discountMinor });
  return { rates, amounts };
}

/** One product as the picker reads it: "Water · $1.99", with how many are left where the
 *  gym counts them. */
export function productOption(product) {
  const price = formatMinor(product.priceMinor, product.currency);
  if (product.stock === null) return `${product.name} · ${price}`;
  return product.stock === 0 ? `${product.name} · ${price} · out of stock` : `${product.name} · ${price} · ${String(product.stock)} left`;
}

/** Sell's four tabs (V4a-i; the Sell board). */
export const SELL_TABS = [
  { key: 'register', label: 'Register' },
  { key: 'products', label: 'Products' },
  { key: 'tax', label: 'Tax' },
  { key: 'discounts', label: 'Discounts' },
];

/** The tab an address opens: "#products", "#tax" or "#discounts" (Search, Payments overview), or
 *  Products where a person's page or a sale sent staff to a product; Register otherwise. */
export function sellTabFor(hash, state) {
  const section = typeof hash === 'string' && hash.startsWith('#') ? hash.slice(1) : '';
  if (section === 'products' || section === 'tax' || section === 'discounts') return section;
  if (state?.showProducts === true || (typeof state?.productId === 'string' && state.productId !== '')) return 'products';
  return 'register';
}

/** The tab a line on the Register names ("… under Products …", "… under Discounts …"), so a button
 *  beside it opens that tab; null for a line that names none. */
export function sellTabNamed(line) {
  if (typeof line !== 'string') return null;
  if (/ under Products[ .,]/.test(line)) return SELL_TABS[1];
  if (/ under Discounts[ .,]/.test(line)) return SELL_TABS[3];
  return null;
}

/** A product's tile on Sell's till (V4a-i): its price, how many are left where it is counted, and
 *  "plus tax" where a tax the gym has is added on top of the price. */
export function productTileFacts(product, tax) {
  const parts = [formatMinor(product.priceMinor, product.currency)];
  if (product.stock !== null) parts.push(product.stock === 0 ? 'out of stock' : `${String(product.stock)} left`);
  const rates = new Set((tax?.rates ?? []).map((r) => r.id));
  if (tax !== null && tax !== undefined && !tax.included && (product.taxRateIds ?? []).some((id) => rates.has(id))) parts.push('plus tax');
  return parts.join(' · ');
}

/** "2 in sale" on a product's tile, as the sale's line has it; null when it is not in the sale. */
export function tileInSale(lines, productId) {
  const line = lines.find((l) => l.productId === productId);
  if (line === undefined) return null;
  const text = line.quantityText.trim();
  return /^\d{1,2}$/.test(text) && Number(text) > 0 ? `${text} in sale` : 'In the sale';
}

/** How many of a product one sale can hold: the stock count where there is one. */
export function quantityMax(product) {
  if (product === null || product === undefined || product.stock === null) return SALE_QUANTITY_MAX;
  return Math.min(SALE_QUANTITY_MAX, product.stock);
}

/** What a discount takes off this many of a product; 0 with no discount. */
export function discountMinorFor(product, quantity, discount) {
  if (product === null || product === undefined || discount === null || discount === undefined || !Number.isInteger(quantity)) return 0;
  return discountOff(discount, product.priceMinor * quantity);
}

/** What the sale comes to, as the lines above the button; null where there is nothing to
 *  add up. `total` is the number sent with the sale. `discount` is the one picked, if any. */
export function saleSummary(product, quantity, tax, discount = null) {
  if (product === null || product === undefined) return null;
  const off = discountMinorFor(product, quantity, discount);
  const { rates, amounts } = productAmounts(product, quantity, tax, off);
  if (!amounts.ok) return null;
  const money = (minor) => formatMinor(minor, product.currency);
  const lines = [];
  const taxOnTop = amounts.taxMinor > 0 && !tax.included;
  if (discount !== null) {
    lines.push({ label: 'Price', value: money(product.priceMinor * quantity) });
    lines.push({ label: `Discount (${discount.name})`, value: `-${money(off)}` });
  } else if (taxOnTop) {
    lines.push({ label: 'Price', value: money(amounts.netMinor) });
  }
  if (taxOnTop) rates.forEach((rate, i) => lines.push({ label: rateLabel(rate), value: money(amounts.taxParts[i] ?? 0) }));
  lines.push({ label: 'Total', value: money(amounts.totalMinor), strong: true });
  if (amounts.taxMinor > 0 && tax.included) rates.forEach((rate, i) => lines.push({ label: `Includes ${rateLabel(rate)}`, value: money(amounts.taxParts[i] ?? 0) }));
  return { totalMinor: amounts.totalMinor, total: money(amounts.totalMinor), lines };
}

/** Said of a product still priced in the money the gym used before it changed country. */
export function productCurrencyLine(product, currency) {
  return `${product.name} is priced in ${currencyName(product.currency)}, and you now sell in ${currencyName(currency)}. Open ${product.name} under Products and save its price in ${currencyName(currency)}.`;
}

/** Why the Take payment button is off, or null where it can be pressed. */
export function saleProblem({ product, quantity, who, person, currency, discount = null, tax = null }) {
  if (product === null || product === undefined) return 'Pick a product.';
  // Taxes past 30% together (18b-v-a): the server sells it at no total, so say why and where.
  if (tax !== null && productRates(tax, product).reduce((n, r) => n + r.pcm, 0) > SALES_TAX_PCM_MAX) {
    return `The taxes on ${product.name} come to more than 30% together. Press Edit on ${product.name} under Products and untick one.`;
  }
  // Priced before the gym changed its country: the server will not sell it either.
  if (typeof currency === 'string' && product.currency !== currency) return productCurrencyLine(product, currency);
  if (product.stock === 0) return `${product.name} is out of stock. Change its stock count under Products if you have more.`;
  if (!Number.isInteger(quantity) || quantity < 1) return 'Enter how many, 1 or more.';
  if (quantity > SALE_QUANTITY_MAX) return `One sale can hold up to ${String(SALE_QUANTITY_MAX)}.`;
  if (product.stock !== null && quantity > product.stock) return `Only ${String(product.stock)} left in stock.`;
  if (who === 'member' && (person === null || person === undefined)) return say('Find and pick the member, or choose Walk-in.');
  // The server sells nothing for nothing either, and spends no use on nothing off.
  if (discount !== null && discountMinorFor(product, quantity, discount) >= product.priceMinor * quantity) {
    return `${discount.name} takes off the whole price, so there is nothing to pay. Choose No discount, or another one.`;
  }
  if (discount !== null && discountMinorFor(product, quantity, discount) === 0) {
    return `${discount.name} takes nothing off this price. Choose No discount, or another one.`;
  }
  return null;
}

/** A sale's lines as one sale (18q): a basket from `saleBaskets`, or one line read alone. */
const asBasket = (sale) =>
  Array.isArray(sale.lines) ? sale : { receiptNumber: sale.receiptNumber, first: sale, lines: [sale], totalMinor: sale.totalMinor, taxMinor: sale.taxMinor, refundedMinor: sale.refundedMinor ?? 0 };

/** "1 × Protein bar, 2 × Water": a sale's products, in the order they were rung up. */
export function basketTitle(sale) {
  return asBasket(sale)
    .lines.map((line) => `${String(line.quantity)} × ${line.itemName}`)
    .join(', ');
}

/** Each discount on a sale's lines, as one product's sale says it; null for none. */
export function basketDiscountWords(sale) {
  const words = asBasket(sale)
    .lines.map(saleDiscountWords)
    .filter((w) => w !== null);
  return words.length === 0 ? null : words.join('. ');
}

/** Said in the same place once a sale is recorded. */
export function soldWords(sale) {
  const basket = asBasket(sale);
  const first = basket.first;
  const to = first.person === null ? 'a walk-in' : first.person.name;
  // "Terminal" is the device's name, kept as Square writes it (18d-vi-b-ii).
  const sold = `Sold: ${basketTitle(basket)} to ${to}. ${formatMinor(basket.totalMinor, first.currency)}, ${first.method === 'terminal' ? 'card on the Terminal' : inSentence(methodWords(first.method))}.`;
  const off = basketDiscountWords(basket);
  return off === null ? sold : `${sold} ${off}.`;
}

/** "Summer sale: $0.80 off", for a sale made with a discount; null for one made without. */
export function saleDiscountWords(sale) {
  if (sale.discountName === null || sale.discountName === undefined) return null;
  // A member's Refer a friend gift names the friend it was for inviting (20e-ii-b-ii-a).
  if (typeof sale.giftFor === 'string') return memberGiftBillLine(sale.discountMinor, sale.currency, sale.giftFor);
  return `${sale.discountName}: ${formatMinor(sale.discountMinor, sale.currency)} off`;
}

/** One person the search found, as their button reads. */
export function personOption(person) {
  const parts = [person.name];
  if (person.memberNumber !== null && person.memberNumber !== '') parts.push(`No. ${person.memberNumber}`);
  if (person.email !== null && person.email !== '') parts.push(person.email);
  if (person.past) parts.push(say('Past member'));
  return parts.join(' · ');
}

const count = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** Whether the list is another day's than today (18p): its words then name the day. */
const pastDay = (page) => typeof page.day === 'string' && page.day !== page.today;

/** The list's heading: "Today", or the day picked. */
export function takingsHeading(page) {
  return pastDay(page) ? shortDay(page.day) : 'Today';
}

/** How a total was paid: "Cash $1.99 · Card at the desk $49.99". */
const howWords = (t, money) => {
  const how = [];
  if (t.cash > 0) how.push(`Cash ${money(t.cash)}`);
  if (t.upi > 0) how.push(`UPI ${money(t.upi)}`);
  if (t.card_at_desk > 0) how.push(`Card at the desk ${money(t.card_at_desk)}`);
  if (t.bank_transfer > 0) how.push(`Bank transfer ${money(t.bank_transfer)}`);
  // Named as each payment's own row names it.
  if (t.link > 0) how.push(`${methodWords('link')} ${money(t.link)}`);
  if (t.company > 0) how.push(`${methodWords('company')} ${money(t.company)}`);
  if (t.terminal > 0) how.push(`${methodWords('terminal')} ${money(t.terminal)}`);
  if ((t.app ?? 0) > 0) how.push(`${methodWords('app')} ${money(t.app)}`);
  if ((t.online ?? 0) > 0) how.push(`${methodWords('online')} ${money(t.online)}`);
  if ((t.cash_app ?? 0) > 0) how.push(`${methodWords('cash_app')} ${money(t.cash_app)}`);
  return how.join(' · ');
};

/** "a, b and c". */
const listed = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/** The kinds the day's list is split into (18q-ii), as the tabs above it name them. */
export const TAKINGS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'products', label: 'Products' },
  { key: 'memberships', label: 'Memberships' },
  { key: 'fees', label: 'Fees' },
];

const KIND_WORDS = {
  products: { one: 'sale', many: 'sales', title: 'Products', none: 'No product sales' },
  memberships: { one: 'membership payment', many: 'membership payments', title: 'Memberships', none: 'No membership payments' },
  fees: { one: 'fee', many: 'fees', title: 'Fees', none: 'No fees taken' },
};

const NO_KIND = { count: 0, totalMinor: 0, cash: 0, upi: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, terminal: 0, refundedMinor: 0, otherCurrency: 0, notShown: 0 };
/** One kind's share of the day, as the server added it up. */
export const kindTotals = (page, key) => page.kinds?.[key] ?? NO_KIND;

/** What a tab says beside its name: the money it holds. */
export function takingsTabTotal(page, key) {
  return formatMinor(key === 'all' ? page.totals.totalMinor : kindTotals(page, key).totalMinor, page.currency ?? 'USD');
}

/** The line above the day's list: how much was taken and how, for the whole day or one kind. */
export function takingsWords(page, key = 'all') {
  const { totals, currency } = page;
  const past = pastDay(page);
  const money = (minor) => formatMinor(minor, currency ?? 'USD');
  if (key !== 'all') {
    const t = kindTotals(page, key);
    const words = KIND_WORDS[key];
    if (t.count === 0 && t.otherCurrency === 0) return past ? `${words.none} on ${shortDay(page.day)}.` : `${words.none} yet today.`;
    // Only rows in another money: nothing in the gym's own, and the note under it says why they are listed.
    if (t.count === 0) return `${words.title} ${past ? `on ${shortDay(page.day)}` : 'today'}: ${money(0)}.`;
    return `${words.title} ${past ? `on ${shortDay(page.day)}` : 'today'}: ${money(t.totalMinor)} from ${count(t.count, words.one, words.many)}. ${howWords(t, money)}.`;
  }
  if (totals.count === 0 && totals.payments === 0) {
    if (totals.otherCurrency > 0) return `${past ? `Revenue on ${shortDay(page.day)}` : 'Revenue today'}: ${money(0)}.`;
    return past ? `No sales on ${shortDay(page.day)}.` : 'No sales yet today.';
  }
  const what = [];
  if (totals.count > 0) what.push(count(totals.count, 'sale', 'sales'));
  const fees = kindTotals(page, 'fees').count;
  if (totals.payments - fees > 0) what.push(count(totals.payments - fees, 'membership payment', 'membership payments'));
  if (fees > 0) what.push(count(fees, 'fee', 'fees'));
  return `${past ? `Revenue on ${shortDay(page.day)}` : 'Revenue today'}: ${money(totals.totalMinor)} from ${listed(what)}. ${howWords(totals, money)}.`;
}

/** The smaller lines under it, each only where it is true. */
export function takingsNotes(page, key = 'all') {
  const { currency } = page;
  const all = key === 'all';
  const kind = kindTotals(page, key);
  const totals = all ? page.totals : { ...kind, taxMinor: key === 'products' ? page.totals.taxMinor : 0, discountMinor: key === 'products' ? (page.totals.discountMinor ?? 0) : 0 };
  const money = (minor) => formatMinor(minor, currency ?? 'USD');
  const notes = [];
  const past = pastDay(page);
  const that = past ? 'that day' : 'today';
  if (totals.taxMinor > 0) notes.push(`${money(totals.taxMinor)} of the product sales is tax.`);
  if (totals.discountMinor > 0) notes.push(`Discounts took ${money(totals.discountMinor)} off ${past ? "that day's" : "today's"} product sales. The total above is what was paid.`);
  if (totals.refundedMinor > 0) notes.push(`Refunds recorded ${that}: ${money(totals.refundedMinor)}. They are not taken off the total above.`);
  if (totals.otherCurrency > 0) {
    notes.push(
      `${count(totals.otherCurrency, `sale or payment ${that} was`, `sales or payments ${that} were`)} taken in another currency. ${totals.otherCurrency === 1 ? 'It is' : 'They are'} listed below and not added to the total above.`,
    );
  }
  const hidden = all ? page.salesNotShown + page.paymentsNotShown : kind.notShown;
  if (hidden > 0) notes.push(`The list shows the newest. ${count(hidden, 'earlier one is', 'earlier ones are')} not listed.`);
  return notes;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Mon 16 Nov": the day the Revenue card is for. */
export function weekdayDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${shortDay(day, false)}`;
}

/** The ways money comes in, in the order the Revenue card lists them. */
const METHOD_ORDER = ['terminal', 'cash', 'upi', 'card_at_desk', 'bank_transfer', 'link', 'company', 'app'];

/** The Revenue card (V4a-ii, the boards `Sell` and `SellDay`): the day's total, what it came from,
 *  and each way it was paid. The gym's own ways by hand are listed even at nothing, as a till's
 *  end-of-day sheet does; another way only where money came in by it. */
export function dayRevenue(page, country = null) {
  const { totals, currency } = page;
  const past = pastDay(page);
  const day = typeof page.day === 'string' ? page.day : page.today;
  const money = (minor) => formatMinor(minor, currency ?? 'USD');
  const what = [];
  if (totals.count > 0) what.push(count(totals.count, 'sale', 'sales'));
  const fees = kindTotals(page, 'fees').count;
  if (totals.payments - fees > 0) what.push(count(totals.payments - fees, 'membership payment', 'membership payments'));
  if (fees > 0) what.push(count(fees, 'fee', 'fees'));
  const byHand = new Set(paymentMethodsByHand(country ?? null));
  const methods = METHOD_ORDER.filter((m) => (totals[m] ?? 0) > 0 || byHand.has(m)).map((m) => ({ key: m, label: methodWords(m), amount: money(totals[m] ?? 0) }));
  const nothing = totals.count === 0 && totals.payments === 0;
  return {
    title: past ? `Revenue on ${shortDay(day)}` : 'Revenue today',
    day: weekdayDay(day),
    total: money(totals.totalMinor),
    from: nothing ? (totals.otherCurrency > 0 ? null : past ? `No sales on ${shortDay(day, false)}.` : 'No sales yet today.') : `From ${listed(what)}`,
    methods: nothing && totals.otherCurrency === 0 ? [] : methods,
  };
}

/** Over the day's list: "Today's sales", and how many the open tab holds, the newest first. Where the server
 *  sent only the newest (`SALES_SHOWN` of each kind), it says the newest N of the day's whole number (round one, H1). */
export function salesHeading(page, rows, key = 'all') {
  const past = pastDay(page);
  const n = rows.length;
  const hidden = key === 'all' ? (page.salesNotShown ?? 0) + (page.paymentsNotShown ?? 0) : (kindTotals(page, key).notShown ?? 0);
  const total = n + hidden;
  const when = past ? 'that day' : 'today';
  const num = (x) => x.toLocaleString('en');
  return {
    title: past ? `Sales on ${shortDay(page.day)}` : "Today's sales",
    sub: total === 0 ? null : hidden > 0 ? `The newest ${num(n)} of ${num(total)} ${when}` : `${num(n)} ${when} · the newest first`,
  };
}

/** Who a sale or payment was for: their name, a walk-in, or somebody whose record was
 *  deleted for good since (18m), whose money still counts. */
export function takingsPerson(person, deleted) {
  if (person !== null) return person.name;
  return deleted ? say('A deleted member') : 'Walk-in';
}

/** "Refunded" once all of a sale went back, "Part refunded" while some did; null for none. */
export function basketRefundTag(sale) {
  const basket = asBasket(sale);
  // Square has not finished: the money is not back yet, whatever part of the sale it is.
  if (basket.lines.some((line) => (line.refunds ?? []).some((r) => r.voided === null && r.square?.state === 'pending'))) return 'Refund pending';
  // Each line's refunds, as the server counts them; a line read without them has none.
  const refundedMinor = basket.lines.reduce((n, line) => n + (line.refundedMinor ?? 0), 0);
  return saleRefundTag({ ...basket.first, totalMinor: basket.totalMinor, refundedMinor, refunds: basket.lines.flatMap((line) => line.refunds ?? []) });
}

/** Today's product sales and membership payments as one list, newest first: a sale of several
 *  products is one row (18q). */
export function takingsRows(page, timeZone, clockFormat) {
  const facts = (who, method, at, by, discount = null) =>
    [who, methodWords(method), discount, sentTime(at, timeZone, clockFormat), by === null ? null : `by ${by}`].filter((x) => x !== null && x !== '').join(' · ');
  const sales = saleBaskets(page.sales).map((basket) => {
    const sale = basket.first;
    return {
      key: `sale-${sale.id}`,
      kind: 'sale',
      group: 'products',
      at: sale.soldAt,
      title: basketTitle(basket),
      amount: formatMinor(basket.totalMinor, sale.currency),
      facts: facts(takingsPerson(sale.person, sale.personDeleted === true), sale.method, sale.soldAt, sale.by, basketDiscountWords(basket)),
      person: sale.person,
      undone: sale.undone,
      voided: saleVoidedLine(sale),
      refundTag: basketRefundTag(basket),
      canUndo: sale.canUndo,
      canRefund: basket.lines.some((line) => line.canRefund === true),
      toCard: basket.lines.some((line) => line.toCard === true),
      receiptNumber: basket.receiptNumber,
      sale,
      basket,
    };
  });
  const payments = (page.payments ?? []).map((payment) => ({
    key: `payment-${payment.id}`,
    kind: 'payment',
    // A fee is named for what it was for ("Late cancel fee · Spin"), never as a membership.
    group: payment.kind === 'fee' ? 'fees' : 'memberships',
    at: payment.paidAt,
    title: payment.kind === 'fee' ? payment.typeName : `${payment.typeName} (membership)`,
    amount: formatMinor(payment.amountMinor, payment.currency),
    facts: facts(takingsPerson(payment.person, true), payment.method, payment.paidAt, payment.by),
    person: payment.person,
    undone: false,
    voided: null,
    refundTag: null,
    canUndo: false,
    canRefund: false,
    toCard: false,
    receiptNumber: payment.receiptNumber,
    sale: null,
    basket: null,
  }));
  return [...sales, ...payments].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** The rows of one tab: every row for All, or only those of its kind. */
export function rowsOfKind(rows, key) {
  return key === 'all' ? rows : rows.filter((row) => row.group === key);
}

/** Where a membership payment or a fee is voided or refunded: the member's page. */
export function takingsPaymentsNote(rows) {
  const memberships = rows.some((r) => r.group === 'memberships');
  const fees = rows.some((r) => r.group === 'fees');
  if (memberships && fees) return say("To void or refund a membership payment, or to void a fee, open the member's page.");
  if (memberships) return say("To void or refund a membership payment, open the member's page.");
  if (fees) return say("To void a fee, open the member's page.");
  return null;
}

/** Why a sale was voided, for a list to pick from (18o). */
export const SALE_VOID_CHOICES = SALE_VOID_REASONS.map((value) => ({ value, label: SALE_VOID_REASON_WORDS[value] }));

/** "Voided 15 Oct 2026 by Priya Desk · Brought back", or null for a sale that stands. */
export function saleVoidedLine(sale) {
  if (!sale.undone) return null;
  // A sale read before the server sent who voided it says only that it was.
  return sale.voided === null || sale.voided === undefined ? 'Voided' : voidedLine(sale.voided, SALE_VOID_REASON_WORDS);
}

/** What the Void sale box asks: every product of the sale is voided. */
export function voidSaleQuestion(sale) {
  const basket = asBasket(sale);
  return `Void this sale? ${basketTitle(basket)}, ${formatMinor(basket.totalMinor, basket.first.currency)}. It will no longer count in today's total, and it stays in the list crossed out. If you took the money, give it back yourself.`;
}

/** The done line of a void. */
export function saleVoidedWords(sale) {
  return `Sale voided: ${basketTitle(sale)}. It no longer counts in today's total.`;
}

/** "$0.18 GST", or "$5.00 GST and $9.98 QST": the tax in a sale, by the names it was charged
 *  under; null for none. */
export function saleTaxWords(sale) {
  if (sale.taxMinor <= 0) return null;
  const taxes = sale.taxes ?? [];
  if (taxes.length === 0) return `${formatMinor(sale.taxMinor, sale.currency)} tax`;
  const words = taxes.map((t) => `${formatMinor(t.minor, sale.currency)} ${t.name ?? 'tax'}`);
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** One purchase on a person's page: a sale, every product of it (18q). */
export function purchaseLine(sold) {
  const basket = asBasket(sold);
  const sale = basket.first;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sale.soldOn);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const when = day === null ? sale.soldOn : `${String(Number(day[3]))} ${months[Number(day[2]) - 1] ?? ''} ${day[1]}`;
  const tax = basket.lines.length === 1 ? saleTaxWords(sale) : basket.taxMinor > 0 ? `${formatMinor(basket.taxMinor, sale.currency)} tax` : null;
  return {
    title: basketTitle(basket),
    amount: formatMinor(basket.totalMinor, sale.currency),
    facts: [when, methodWords(sale.method), basketDiscountWords(basket), tax].filter((x) => x !== null).join(' · '),
    undone: sale.undone,
    voided: saleVoidedLine(sale),
    refundTag: basketRefundTag(basket),
    receiptNumber: basket.receiptNumber,
  };
}

// ── Products and tax ─────────────────────────────────────────────────────────

export const TOO_MANY_PRODUCTS = `You can have ${String(PRODUCTS_MAX)} products for sale. Archive one you no longer sell first.`;
export const HIDDEN_TEXT = 'Something hidden was pasted in with this. Delete it and type it again.';

/** A new product charges the gym's tax where it has one rate, and asks where it has several. */
export function emptyProductDraft(tax) {
  const only = tax !== undefined && tax.rates.length === 1 ? [tax.rates[0].id] : [];
  return { id: null, name: '', price: '', taxRateIds: only, counts: false, stock: '', updatedAt: null };
}

export function draftFromProduct(product) {
  return {
    id: product.id,
    name: product.name,
    price: minorToPriceText(product.priceMinor, product.currency),
    taxRateIds: [...(product.taxRateIds ?? [])],
    counts: product.stock !== null,
    stock: product.stock === null ? '' : String(product.stock),
    updatedAt: product.updatedAt,
  };
}

/** A price as it would be typed in this money: "9.99", or "500" where there are no cents. */
export function priceExample(currency) {
  return minorToPriceText(999, currency);
}

/** "14.975%": rates added up, to say what a product's taxes come to together. */
export function togetherPercent(rates) {
  return taxPercent(rates.reduce((n, r) => n + r.pcm, 0));
}

/** What is wrong with a product form, by box; empty where it can be saved. `rates` are the
 *  gym's, to say what the taxes ticked come to together. */
export function productProblems(draft, currency, rates = []) {
  const problems = {};
  const name = draft.name.trim();
  if (name === '') problems.name = 'Give the product a name.';
  else if (name.length > PRODUCT_NAME_MAX) problems.name = `Keep the name to ${String(PRODUCT_NAME_MAX)} characters.`;
  // A line break, or a character that draws nothing, pasted in with the name.
  else if (!isVisibleText(draft.name.trim())) problems.name = HIDDEN_TEXT;
  const minor = priceToMinor(draft.price, currency);
  if (minor === null || minor < 1) problems.price = `Enter the price as a number above 0, like ${priceExample(currency)}.`;
  if (draft.counts) {
    const text = draft.stock.trim();
    const n = /^\d{1,6}$/.test(text) ? Number(text) : null;
    if (n === null || n > PRODUCT_STOCK_MAX) problems.stock = `Enter how many you have, from 0 to ${PRODUCT_STOCK_MAX.toLocaleString('en')}.`;
  }
  const ticked = rates.filter((r) => draft.taxRateIds.includes(r.id));
  if (ticked.reduce((n, r) => n + r.pcm, 0) > SALES_TAX_PCM_MAX) {
    problems.tax = `These taxes come to ${togetherPercent(ticked)} together. A product's taxes can come to 30% at most. Untick one.`;
  }
  return problems;
}

/** The form as the server takes it. Call only with no problems. The rates go in the order they
 *  were picked, the order a receipt names them: those the product already had keep their places,
 *  and one ticked now goes after them, as a rate's Choose box adds it. */
export function productBody(draft, currency) {
  const body = {
    name: draft.name.trim(),
    priceMinor: priceToMinor(draft.price, currency),
    taxRateIds: [...draft.taxRateIds],
    stock: draft.counts ? Number(draft.stock.trim()) : null,
  };
  return draft.id === null ? body : { ...body, updatedAt: draft.updatedAt };
}

/** Said once an archived product is put back. Where its taxes came to more than 30% together (a rate
 *  was raised while it was archived), the server took its last ones off: say which (18b-v-a). */
export function restoredWords(product, page) {
  const now = page.products.find((p) => p.id === product.id);
  const taken = productRates(page.tax, product).filter((r) => now !== undefined && !(now.taxRateIds ?? []).includes(r.id));
  if (taken.length === 0) return `${product.name} is for sale again.`;
  const were = taken.length === 1 ? 'was' : 'were';
  return `${product.name} is for sale again. ${ratesLabel(taken)} ${were} taken off it, as its taxes came to more than 30% together. Press Edit on ${product.name} to check its tax.`;
}

/** One product in the Products list. */
export function productRow(product, tax, currency) {
  const facts = [formatMinor(product.priceMinor, product.currency)];
  if (typeof currency === 'string' && product.currency !== currency) facts.push(`priced in ${currencyName(product.currency)}: save its price in ${currencyName(currency)} to sell it`);
  const rates = productRates(tax, product);
  if (tax.rates.length > 0) facts.push(rates.length === 0 ? 'no tax' : tax.included ? `${ratesLabel(rates)} included` : `plus ${ratesLabel(rates)}`);
  facts.push(product.stock === null ? 'stock not counted' : product.stock === 0 ? 'out of stock' : `${String(product.stock)} in stock`);
  return facts.join(' · ');
}

// ── Tax ─────────────────────────────────────────────────────────────────────

export const TOO_MANY_RATES = `You can have ${String(TAX_RATES_MAX)} taxes. Remove one you no longer charge first.`;
export const RATE_HINT = 'Use the tax name and rate registered with your tax authority.';

/** What the tax name box shows in grey: the gym country's own tax, never a rate (18b-iv). */
export function taxNameHint(country) {
  return taxNameForCountry(country ?? null) ?? '';
}
export const RATE_CHANGE_NOTE = 'A new rate is charged on sales and bills from now on. Sales and bills already made keep the tax they were made with.';

/** Said in a rate's Change form: who else a new percentage reaches (round one, L2). */
export function rateChangeNote(rate) {
  if (rate === null || rate === undefined || rate.memberships === 0) return RATE_CHANGE_NOTE;
  const who = rate.memberships === 1 ? say("the 1 member's membership") : say`the ${String(rate.memberships)} members' memberships`;
  const verb = rate.memberships === 1 ? 'charges' : 'charge';
  return `${RATE_CHANGE_NOTE} The next bill of ${who} that ${verb} ${rate.name} changes too.`;
}

/** The two ways a gym charges tax, each with an example in the gym's own money, at the
 *  gym's own first rate where it has one (Kd's click-through: "how is tax 10% decided"). */
export function taxModes(currency, rate = null) {
  const money = (minor) => formatMinor(minor, currency ?? 'USD');
  const pcm = rate === null || rate === undefined ? 10000 : rate.pcm;
  const name = rate === null || rate === undefined ? 'a 10% tax' : rateLabel(rate);
  const price = 10000;
  const onTop = billAmounts(price, { rates: [{ name: 'Tax', pcm }], included: false });
  const inside = billAmounts(price, { rates: [{ name: 'Tax', pcm }], included: true });
  const example = rate === null || rate === undefined ? 'For example, with a 10% tax' : `With ${name}`;
  return [
    {
      value: 'added',
      label: 'Added on top of the price',
      hint: `${example}, a price of ${money(price)} costs the customer ${money(onTop.ok ? onTop.totalMinor : price)}. Standard in the United States and Canada.`,
    },
    {
      value: 'included',
      label: 'Already included in the price',
      hint: `${example}, a price of ${money(price)} costs the customer ${money(price)}, and ${money(inside.ok ? inside.taxMinor : 0)} of it is tax. Standard where VAT, GST or consumption tax applies.`,
    },
  ];
}

/** What a rate's "Choose" box lists: the gym's membership types or its products, each
 *  ticked where it charges this rate. Each keeps its other rates, and says them (18b-v-a;
 *  18b-v-b). */
export function chargeChoices(page, rate, use) {
  if (use === 'products') {
    return page.products.map((item) => {
      const others = productRates(page.tax, item).filter((r) => r.id !== rate.id);
      return { id: item.id, name: item.name, on: (item.taxRateIds ?? []).includes(rate.id), note: others.length === 0 ? null : `Also charges ${ratesLabel(others)}` };
    });
  }
  // A free membership opens no bill, so it is not offered.
  return page.membershipTypes
    .filter((item) => item.free !== true)
    .map((item) => {
      const others = productRates(page.tax, item).filter((r) => r.id !== rate.id);
      return { id: item.id, name: item.name, on: (item.taxRateIds ?? []).includes(rate.id), note: others.length === 0 ? null : `Also charges ${ratesLabel(others)}` };
    });
}

/** Said once a rate's list is saved, in the box it was saved in. */
export function chargedWords(rate, names) {
  const label = rateLabel(rate);
  if (names.length === 0) return `${label} is not charged on anything now.`;
  const shown = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${String(names.length - 3)} more`;
  return `${label} is now charged on ${shown}.`;
}

/** What the gym's tax is, in one sentence. */
export function taxLine(tax) {
  if (tax.rates.length === 0) return 'You charge no tax yet. Press Add a tax if you need to charge one.';
  return tax.included
    ? 'Your prices include the tax. Each sale and each bill shows how much of it is tax.'
    : 'Tax is added on top of the price of each product and membership that charges it.';
}

const counted = (n, one, many) => `${String(n)} ${n === 1 ? one : many}`;

/** What a rate is charged on, in one line. */
export function rateUses(rate) {
  const parts = [
    rate.products > 0 ? counted(rate.products, 'product', 'products') : null,
    rate.membershipTypes > 0 ? counted(rate.membershipTypes, 'membership type', 'membership types') : null,
    rate.memberships > 0 ? counted(rate.memberships, say("member's membership"), say("members' memberships")) : null,
  ].filter((p) => p !== null);
  if (parts.length === 0) return 'Not charged on anything yet.';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Charged on ${list}.`;
}

/** The half a rate is not charged on, said beside the half it is (30a-i): a rate set for the products reads as if the
 *  memberships charged it too. Null where both do, or neither. */
export function rateLeavesOut(rate) {
  // Members sold it before it was unticked still pay it, so only the new ones are left out.
  if (rate.products > 0 && rate.membershipTypes === 0) return rate.memberships > 0 ? 'Not charged on new memberships.' : 'Not charged on any membership.';
  if (rate.products === 0 && rate.membershipTypes > 0) return 'Not charged on any product.';
  return null;
}

/** What to do first, where products or membership types charge a rate: untick it on them (18b-v-b). */
function takeOffWords(products, types, them) {
  return products > 0 || types > 0 ? ` Untick it on ${them} first.` : '';
}

/** Why a rate cannot be removed now, or null where it can. */
export function rateRemoveBlock(rate) {
  if (rate.products === 0 && rate.membershipTypes === 0 && rate.memberships === 0) return null;
  const change = takeOffWords(rate.products, rate.membershipTypes, 'those');
  const held = rate.memberships > 0 ? ` A membership keeps the tax it was sold with, so ${rate.name} can be removed once nobody holds one.` : '';
  return `${rate.name} can't be removed: ${rateUses(rate).replace(/^Charged on /, 'it is charged on ')}${change}${held}`;
}

/** `number`: the tax's number on receipts as typed (30a-i); null until it is, and the box then shows the one it has. */
export function emptyRateDraft() {
  return { id: null, name: '', rate: '', number: null };
}

export function draftFromRate(rate) {
  return { id: rate.id, name: rate.name, rate: pcmToTaxRateText(rate.pcm), number: null };
}

/** What is wrong with a rate form, by box; empty where it can be saved. The name's line
 *  names the gym country's own tax where it has one. */
export function rateProblems(draft, country = null) {
  const problems = {};
  const name = draft.name.trim();
  const suggested = taxNameForCountry(country ?? null);
  if (name === '') problems.name = suggested === null ? 'Enter a tax name.' : `Enter a tax name, such as ${suggested}.`;
  else if (name.length > TAX_NAME_MAX) problems.name = `Keep the name to ${String(TAX_NAME_MAX)} characters.`;
  else if (!isVisibleText(name)) problems.name = HIDDEN_TEXT;
  // A tax's name is printed on every receipt that charges it.
  else if (taxNameHoldsSocialSecurity(name)) problems.name = NAME_SOCIAL_SECURITY;
  const pcm = taxRateToPcm(draft.rate);
  if (pcm === null || pcm < 1) problems.rate = 'Enter a rate from 0.001 to 30, with up to three decimal places.';
  return problems;
}

/** The rate form as the server takes it. Call only with no problems. */
export function rateBody(draft) {
  return { name: draft.name.trim(), pcm: taxRateToPcm(draft.rate), ...(typeof draft.number === 'string' ? { number: draft.number.trim() } : {}) };
}

/** A question's sentence split for a box in the middle: "Void this sale?" its title, the rest under it. */
export function questionParts(text) {
  const at = text.indexOf('? ');
  return at < 0 ? { title: text, body: null } : { title: text.slice(0, at + 1), body: text.slice(at + 2) };
}
