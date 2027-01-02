import { MEMBER_PAYMENT_METHOD_WORDS, formatMinor, paperDocumentName, pcmToTaxRateText } from '@app/shared';
import { billDays, shortDay } from './memberBillsView';
import { say } from '../../utils/ownWords';

// A RECEIPT'S WORDS (spec Part 3 §14.3; ROADMAP 18g-i). Every line a receipt prints is made
// here from what the server sent; the box only draws them. A receipt is what a front desk
// to and how it was paid. It never names the staff member who took it.
// to, how it was paid and who took it.

const methodWords = (method) => MEMBER_PAYMENT_METHOD_WORDS[method] ?? String(method);
/** Inside a sentence: "Card at the desk" reads "card at the desk"; "UPI" and the name "Cash App" keep their capitals. */
const lower = (words) => (/^[A-Z]{2,}\b/.test(words) || words.startsWith('Cash App') ? words : `${words.charAt(0).toLowerCase()}${words.slice(1)}`);

/** What the paper is called: the server says when a country's law gives it a name of its own (30a-i, 30a-ii). */
const paperName = (receipt) => paperDocumentName(receipt.document ?? 'receipt', receipt.kind === 'refund');

/** A paper by its number: its own where its kind counts by itself ("INV-12"), else the business's one count ("#12"). */
const numbered = (paper, number) => (typeof paper === 'string' ? paper : `#${String(number)}`);

/** "Receipt #12", "Refund receipt #13", "Tax invoice INV-12" or "Credit note CN-3". */
export function receiptTitle(receipt) {
  return `${paperName(receipt)} ${numbered(receipt.paper, receipt.number)}`;
}

/** "Receipt #57": the number every list shows it by, said on a paper that has a number of its own; else null. */
export function receiptReference(receipt) {
  return typeof receipt.paper === 'string' ? `Receipt #${String(receipt.number)}` : null;
}

/** A sentence the law asks a business's papers to carry (India's composition scheme); else null. */
export const receiptLegalNote = (receipt) => receipt.gym.note ?? null;

/** What the number is called on the paper. */
const NUMBER_LABEL = { tax_invoice: 'Invoice no.', bill_of_supply: 'Bill no.', credit_note: 'Credit note no.', adjustment_note: 'Adjustment note no.' };

/** The paper's name, as its heading: "Tax invoice", "Credit note", "Receipt". */
export const receiptKind = (receipt) => paperName(receipt);

/** The rows under the heading, a name and its value each: the paper's number, the number every list shows it by,
 *  its day, India's place of supply, who it is for and who paid. The box on screen and the printed paper draw these
 *  same rows. */
export function receiptMeta(receipt) {
  const rows = [{ label: NUMBER_LABEL[receipt.document] ?? 'Receipt no.', value: typeof receipt.paper === 'string' ? receipt.paper : String(receipt.number) }];
  const reference = receiptReference(receipt);
  if (reference !== null) rows.push({ label: 'Our reference', value: reference });
  rows.push({ label: 'Date', value: receiptDay(receipt) });
  const place = receipt.gym.placeOfSupply ?? null;
  if (place !== null) rows.push({ label: 'Place of supply', value: place });
  rows.push({ label: 'For', value: receiptPerson(receipt) });
  const payer = receiptPayer(receipt);
  if (payer !== null) rows.push({ label: payer.label, value: payer.name, payer: true });
  return rows;
}

/** Which of a receipt's lines are small print: the tax inside a price, and what is left without it. */
export const isSmallLine = (line) => line.amount === null || /^(Includes |Before tax$)|in this payment$/.test(line.label);

/** The name the business is registered under, where it is not the one on its door; else null. */
export function receiptRegisteredName(receipt) {
  const name = receipt.gym.registeredName ?? null;
  return name === null || name.trim().toLowerCase() === receipt.gym.name.trim().toLowerCase() ? null : name;
}

/** "GST/HST number 123456789 RT0001": each tax number the business had on the receipt's day. */
export const receiptTaxNumbers = (receipt) => (receipt.gym.taxNumbers ?? []).map((n) => `${n.label} ${n.value}`);

/** Whether a sale or a payment charged any tax. A refund's receipt prints none. */
export function receiptChargesTax(receipt) {
  if (receipt.kind === 'refund') return false;
  const amounts = receipt.kind === 'sale' ? receipt.lines.map((line) => line.amounts) : [receipt.amounts];
  return amounts.some((a) => (a.taxes ?? []).some((t) => t.minor > 0));
}

/** What the button that opens one says, and who it is for, for a screen reader. */
export const RECEIPT_BUTTON = 'View receipt';
export function receiptButtonLabel(number, what) {
  return `View receipt #${String(number)}${what ? ` for ${what}` : ''}`;
}

/** Said at the top of a receipt staff voided: its number stands, and it no longer counts. */
export function cancelledLine(receipt) {
  if (!receipt.cancelled) return null;
  if (receipt.kind === 'sale') return 'Voided. This sale no longer counts.';
  if (receipt.kind === 'refund') return 'Voided. This refund no longer counts.';
  return 'Voided. This payment no longer counts.';
}

/** "Gold Monthly, 15 Oct – 14 Nov 2026": the membership type by its own name (which may
 *  already say "membership"), and the days paid for; a membership of one period has none. */
const membershipLabel = (item) =>
  item.covers === null ? item.name : `${item.name}, ${billDays(item.covers)}${item.part === true ? ' (part month)' : ''}`;

const tax = (t) => `${t.name ?? 'Tax'} ${pcmToTaxRateText(t.pcm)}%`;

/** The taxes added on top of a price, and those inside it (18b-v-a: one line each). */
const onTopOf = (amounts) => (amounts.taxes ?? []).filter((t) => !t.included);
const insideOf = (amounts) => (amounts.taxes ?? []).filter((t) => t.included);

/** What was paid without the tax inside it: a paper that says what the price holds says what is left (30a-i). */
const beforeTax = (totalMinor, inside, money) => (inside > 0 ? [{ label: 'Before tax', amount: money(totalMinor - inside) }] : []);

/** The lines of a receipt, top to bottom: each a label and, where it has one, an amount.
 *  `strong` is the line that says what was paid or given back; `mark`, under a product of a sale that charged tax, is
 *  the tax that product was charged. `taxDetail` off leaves out what 30a-i added, as the phone app still draws it
 *  (Stage 5 item 16e): each product's mark, the subtotal before a tax added on top, and the price before a tax inside it. */
export function receiptLines(receipt, { taxDetail = true } = {}) {
  const money = (minor) => formatMinor(minor, receipt.currency);
  const lines = [];
  if (receipt.kind === 'refund') {
    // A credit note or an adjustment note names the paper it gives back for and its day, and says the tax given back.
    const note = taxDetail && (receipt.document === 'credit_note' || receipt.document === 'adjustment_note');
    const forNumber = numbered(taxDetail ? receipt.forPaper : null, receipt.forReceipt);
    if (note) {
      const forName = paperDocumentName(receipt.forDocument ?? 'receipt', false).toLowerCase();
      const forDay = typeof receipt.forOn === 'string' ? ` of ${shortDay(receipt.forOn)}` : '';
      lines.push({ label: `For ${forName} ${forNumber}${forDay}`, amount: null });
    } else {
      // Money back on a paper with a name of its own says that name, whatever this refund is called.
      const forName = taxDetail ? paperDocumentName(receipt.forDocument ?? 'receipt', false).toLowerCase() : 'receipt';
      lines.push({ label: `Refund for ${forName} ${forNumber}`, amount: null });
    }
    lines.push({ label: membershipLabel(receipt.item), amount: null });
    const taxes = note ? (receipt.taxes ?? []) : [];
    if (taxes.length > 0) {
      lines.push({ label: 'Before tax', amount: money(receipt.refundedMinor - taxes.reduce((n, t) => n + t.minor, 0)) });
      for (const t of taxes) lines.push({ label: tax(t), amount: money(t.minor) });
    }
    lines.push({ label: `Given back by ${lower(methodWords(receipt.method))}`, amount: money(receipt.refundedMinor), strong: true });
    return lines;
  }
  if (receipt.kind === 'sale' && receipt.lines.length > 1) return basketLines(receipt, money, taxDetail);
  const amounts = receipt.kind === 'sale' ? receipt.lines[0].amounts : receipt.amounts;
  // A joining fee (18t) is a line of its own, after the membership and its discount.
  const fee = receipt.kind === 'payment' && receipt.joiningFeeMinor > 0 ? receipt.joiningFeeMinor : 0;
  // A change of membership (18x): its full price, then the unused days of the one before off it.
  const credit = receipt.kind === 'payment' && receipt.changeCredit !== null && receipt.changeCredit !== undefined ? receipt.changeCredit : null;
  if (receipt.kind === 'sale') {
    lines.push(productLine(receipt.lines[0], money));
  } else {
    lines.push({ label: membershipLabel(receipt.item), amount: money(amounts.listedMinor - fee + (credit?.minor ?? 0)) });
  }
  if (credit !== null) lines.push({ label: `Unused days of ${credit.fromName}`, amount: `−${money(credit.minor)}` });
  if (amounts.discount !== null) lines.push({ label: `Discount: ${amounts.discount.name}`, amount: `−${money(amounts.discount.minor)}` });
  if (fee > 0) lines.push({ label: 'Joining fee', amount: money(fee) });
  const added = onTopOf(amounts).reduce((n, t) => n + t.minor, 0);
  if (taxDetail && added > 0 && lines.length > 1) lines.push({ label: 'Subtotal', amount: money(amounts.totalMinor - added) });
  for (const t of onTopOf(amounts)) lines.push({ label: tax(t), amount: money(t.minor) });
  lines.push({ label: receipt.kind === 'payment' && receipt.balance !== null ? 'Bill total' : 'Total', amount: money(amounts.totalMinor), total: true });
  for (const t of insideOf(amounts)) lines.push({ label: `Includes ${tax(t)}`, amount: money(t.minor) });
  if (taxDetail) lines.push(...beforeTax(amounts.totalMinor, insideOf(amounts).reduce((n, t) => n + t.minor, 0), money));
  if (receipt.kind === 'sale') {
    lines.push({ label: `Paid by ${lower(methodWords(receipt.method))}`, amount: money(amounts.totalMinor), strong: true });
    return lines;
  }
  if (receipt.balance !== null && receipt.balance.paidBeforeMinor > 0) lines.push({ label: 'Paid before', amount: money(receipt.balance.paidBeforeMinor) });
  lines.push({ label: `Paid by ${lower(methodWords(receipt.method))}`, amount: money(receipt.paidMinor), strong: true });
  // One payment of several on a tax invoice (30a-ii): the tax inside this payment's own money.
  if (taxDetail) for (const t of receipt.paidTaxes ?? []) lines.push({ label: `${tax(t)} in this payment`, amount: money(t.minor) });
  if (receipt.balance !== null) lines.push({ label: 'Left to pay', amount: money(receipt.balance.leftMinor) });
  return lines;
}

const productLine = (line, money) => {
  const each = line.quantity > 1 ? ` at ${money(line.unitPriceMinor)} each` : '';
  return { label: `${String(line.quantity)} × ${line.name}${each}`, amount: money(line.amounts.listedMinor) };
};

/** A sale of several products (18q), as a till's slip: each product with its discount under
 *  it, what they come to and each tax added on top by its rate, the total, each tax inside
 *  the prices, and how it was paid. Where any of them was taxed, each says what tax it was charged or that it was
 *  charged none, as New York asks of a receipt, and Japan and the United Kingdom of more than one rate. */
function basketLines(receipt, money, taxDetail) {
  const lines = [];
  const marked = taxDetail && receiptChargesTax(receipt);
  const taxes = new Map();
  let subtotal = 0;
  for (const line of receipt.lines) {
    const { amounts } = line;
    const mark = (amounts.taxes ?? []).length === 0 ? 'No tax' : amounts.taxes.map(tax).join(', ');
    lines.push(marked ? { ...productLine(line, money), mark } : productLine(line, money));
    if (amounts.discount !== null) lines.push({ label: `Discount: ${amounts.discount.name}`, amount: `−${money(amounts.discount.minor)}` });
    subtotal += amounts.totalMinor - onTopOf(amounts).reduce((n, t) => n + t.minor, 0);
    for (const t of amounts.taxes ?? []) {
      const key = `${t.included ? 'in' : 'on'} ${tax(t)}`;
      taxes.set(key, { tax: t, minor: (taxes.get(key)?.minor ?? 0) + t.minor });
    }
  }
  const onTop = [...taxes.values()].filter((t) => !t.tax.included);
  const inside = [...taxes.values()].filter((t) => t.tax.included);
  if (onTop.length > 0) {
    lines.push({ label: 'Subtotal', amount: money(subtotal) });
    for (const t of onTop) lines.push({ label: tax(t.tax), amount: money(t.minor) });
  }
  lines.push({ label: 'Total', amount: money(receipt.totalMinor), total: true });
  for (const t of inside) lines.push({ label: `Includes ${tax(t.tax)}`, amount: money(t.minor) });
  if (taxDetail) lines.push(...beforeTax(receipt.totalMinor, inside.reduce((n, t) => n + t.minor, 0), money));
  lines.push({ label: `Paid by ${lower(methodWords(receipt.method))}`, amount: money(receipt.totalMinor), strong: true });
  return lines;
}

/** The notes under the lines: the refunds noted against a payment or a sale (18p). */
export function receiptNotes(receipt) {
  const money = (minor) => formatMinor(minor, receipt.currency);
  const notes = [];
  if (receipt.kind === 'payment' || receipt.kind === 'sale') {
    for (const r of receipt.refunds ?? []) {
      const what = typeof r.item === 'string' ? ` for ${r.item}` : '';
      const paper = paperDocumentName(r.document ?? 'receipt', true).toLowerCase();
      notes.push(`${money(r.amountMinor)} given back${what} on ${shortDay(r.on)} (${paper} ${numbered(r.paper, r.number)}).`);
    }
  }
  return notes;
}

/** Who it is for: their name, a walk-in, or somebody whose record was deleted for good. */
export function receiptPerson(receipt) {
  if (receipt.person !== null) return receipt.person;
  return receipt.personDeleted ? say('A deleted member') : 'Walk-in';
}

/** Who paid, where somebody else on the gym's list pays for this person (18i): "Paid by
 *  Priya Sharma", or on a refund "Given back to Priya Sharma". Null where they paid for
 *  themselves, and on a sale. */
export function receiptPayer(receipt) {
  const label = receipt.kind === 'refund' ? 'Given back to' : 'Paid by';
  if (receipt.paidByDeleted === true) return { label, name: say('A deleted member') };
  if (receipt.paidBy === null || receipt.paidBy === undefined) return null;
  const name = receipt.paidBy.trim() === '' ? 'No name' : receipt.paidBy;
  return { label, name };
}

/** "15 Oct 2026". */
export function receiptDay(receipt) {
  return shortDay(receipt.on);
}

/** Said where the gym has typed no postal address: a receipt is printed without one. */
export function noAddressLine(words) {
  return `Your ${words.it}'s address is not on its receipts yet.`;
}

// ── The receipt on paper ─────────────────────────────────────────────────────

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The paper's own stylesheet: a receipt as a front desk prints it, on A4, Letter or a
 *  receipt printer's roll alike. Nothing of the console's is used, so neither look reaches it. */
const PAPER_CSS = `
@page { margin: 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.35; }
.r { max-width: 110mm; margin: 0 auto; }
.head { text-align: center; padding-bottom: 8pt; border-bottom: 1.5pt solid #111; }
.gym { font-size: 16pt; font-weight: 700; }
.addr { margin-top: 2pt; font-size: 9.5pt; color: #333; white-space: pre-line; }
.legal { margin-top: 2pt; font-size: 10pt; overflow-wrap: anywhere; }
.mark { font-size: 9.5pt; color: #333; }
.kind { margin-top: 8pt; font-size: 11pt; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
.cancel { margin-top: 8pt; padding: 5pt 6pt; border: 1.5pt solid #111; text-align: center; font-weight: 700; }
table { width: 100%; border-collapse: collapse; }
.meta { margin: 8pt 0 10pt; font-size: 10pt; }
.meta td { padding: 1.5pt 0; vertical-align: top; }
.meta td + td { text-align: right; }
.items th { padding: 0 0 4pt; border-bottom: 1pt solid #111; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.06em; text-align: left; text-transform: uppercase; }
.items td { padding: 4pt 0; vertical-align: top; }
.items .amt { padding-left: 10pt; text-align: right; white-space: nowrap; }
.items tr.total td { padding-top: 6pt; border-top: 1pt solid #111; font-size: 12.5pt; font-weight: 700; }
.items tr.strong td { font-weight: 700; }
.items tr.plain td { padding-top: 1pt; padding-bottom: 1pt; font-size: 9.5pt; color: #333; }
.notes { margin-top: 10pt; padding-top: 6pt; border-top: 0.75pt solid #bbb; font-size: 9.5pt; color: #333; }
.notes p { margin: 0 0 2pt; }
.foot { margin-top: 14pt; padding-top: 6pt; border-top: 0.75pt dashed #999; font-size: 9.5pt; color: #333; text-align: center; }
`;

/** The receipt as a page of its own, to print or save as a PDF: the gym at the top, the
 *  receipt's number, day and who it is for, its lines with their amounts, then its notes.
 *  The same lines the box on screen draws (`receiptLines`), so the two never differ. */
export function receiptPrintHtml(receipt) {
  const e = escapeHtml;
  const rows = receiptLines(receipt)
    .map((line) => {
      if (line.amount === null) return `<tr class="plain"><td colspan="2">${e(line.label)}</td></tr>`;
      const kind = line.total ? 'total' : line.strong ? 'strong' : isSmallLine(line) ? 'plain' : '';
      const mark = line.mark === undefined ? '' : `<div class="mark">${e(line.mark)}</div>`;
      return `<tr${kind === '' ? '' : ` class="${kind}"`}><td>${e(line.label)}${mark}</td><td class="amt">${e(line.amount)}</td></tr>`;
    })
    .join('');
  const cancelled = cancelledLine(receipt);
  const notes = receiptNotes(receipt);
  const registered = receiptRegisteredName(receipt);
  const legal = (line) => `<div class="legal">${e(line)}</div>`;
  const note = receiptLegalNote(receipt);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${e(`${receiptTitle(receipt)} · ${receipt.gym.name}`)}</title><style>${PAPER_CSS}</style></head><body><div class="r">
<div class="head"><div class="gym">${e(receipt.gym.name)}</div>${registered === null ? '' : legal(registered)}${receipt.gym.address === null ? '' : `<div class="addr">${e(receipt.gym.address)}</div>`}${receiptTaxNumbers(receipt).map(legal).join('')}<div class="kind">${e(paperName(receipt))}</div>${note === null ? '' : legal(note)}</div>
${cancelled === null ? '' : `<div class="cancel">${e(cancelled)}</div>`}
<table class="meta">${receiptMeta(receipt).map((row) => `<tr><td>${e(row.label)}</td><td>${e(row.value)}</td></tr>`).join('')}</table>
<table class="items"><thead><tr><th>Description</th><th class="amt">Amount</th></tr></thead><tbody>${rows}</tbody></table>
${notes.length === 0 ? '' : `<div class="notes">${notes.map((n) => `<p>${e(n)}</p>`).join('')}</div>`}
<div class="foot">Thank you.</div>
</div></body></html>`;
}
