// The registered name and tax numbers on a business's receipts, as Settings and a receipt ask for them (spec Part 3
// §14.9; ROADMAP 30a-i). Pure: the rule for what is refused, and its words, are the server's own (`readTaxDetails`).
import { NO_TAX_DETAILS, TAX_DETAILS_WORDS, TAX_NUMBERS_MAX, TAX_NUMBER_LABEL_MAX, readTaxDetails, sameTaxDetails, taxNameForCountry, taxNumberAskedIn, taxNumberInSentence, taxNumberKindLabel, taxNumberKindsFor, taxNumberLabel } from '@app/shared';
import { ratesLabel } from './sellView';

const text = (value) => (typeof value === 'string' ? value : '');
/** What the business has now; none from an api too old to send it. */
const heldBy = (org) => org?.taxDetails ?? NO_TAX_DETAILS;

// ── A tax set on Sell or Memberships, and its number here ────────────────────
const lower = (words) => words.trim().toLowerCase();
/** The same taxes as Canada, France and Spain also write them: GST, QST and PST in French or by a province's name, and VAT.
 *  One missing here is only offered a number by its own name. */
const ALSO_CALLED = { gst_hst: ['tps', 'tvh'], qst: ['tvq'], pst: ['rst', 'tvp'], vat: ['tva', 'iva'] };
const firstWord = (name) => name.split(/[^\p{L}]+/u)[0];
/** The country's usual tax by its own name, or a part or a rate of it: "GST" is also "CGST", "SGST" and "GST 18". */
const isUsualTax = (name, country) => {
  const usual = lower(taxNameForCountry(country) ?? '');
  return usual !== '' && (name.endsWith(usual) || name.startsWith(`${usual} `) || firstWord(name) === usual);
};
/** The number one tax goes with, as `{ kind, label }`: the country's own where the tax is its usual one or the number's name
 *  holds it ("HST" is in "GST/HST number"), and otherwise a number by the tax's own name ("Bottle fee number"). */
function numberOfTax(country, rate) {
  const name = lower(rate.name);
  const kinds = taxNumberKindsFor(country).filter((kind) => kind !== 'other');
  if (kinds.length > 0 && isUsualTax(name, country)) return { kind: kinds[0], label: '' };
  const named = kinds.find((kind) => lower(taxNumberKindLabel(kind)).split(/[^\p{L}\p{N}]+/u).includes(firstWord(name)) || (ALSO_CALLED[kind] ?? []).includes(firstWord(name)));
  if (named !== undefined) return { kind: named, label: '' };
  const label = `${rate.name.trim()} number`;
  return { kind: 'other', label: label.length <= TAX_NUMBER_LABEL_MAX ? label : rate.name.trim() };
}
/** Spain's VAT number is its NIF with the country's letters before it. */
const oneOf = (kind) => (kind === 'nif' ? 'vat' : kind);
const sameNumber = (a, b) => oneOf(a.kind) === oneOf(b.kind) && (a.kind !== 'other' || lower(a.label ?? '') === lower(b.label ?? ''));
/** The business's own taxes that its country's list has no number for, each by its own name, once. */
export function ownTaxLabels(country, rates) {
  return [...new Set((rates ?? []).map((rate) => numberOfTax(country, rate)).filter((n) => n.kind === 'other').map((n) => n.label))];
}

/** A row nothing has been typed in. `named`: its name is one of the business's own taxes, picked and not typed, so the row
 *  holds nothing until its number does. */
const blankRow = (kind, id) => ({ id, kind, label: '', value: '' });
const isBlank = (row) => row.value.trim() === '' && (row.kind !== 'other' || row.named === true || row.label.trim() === '');
/** One of the business's own taxes, picked here or saved before, and not a name being typed now. */
export const isOwnTax = (row, own) => row.kind === 'other' && row.typing !== true && own.includes(row.label);
const nextId = (rows) => rows.reduce((n, row) => Math.max(n, row.id), 0) + 1;

/** The boxes as Settings opens them. A country whose receipts must show a number opens with that number's box ready to
 *  type in; the United States, where none is needed, opens with only the button that adds one. */
export function taxDraft(org) {
  const held = heldBy(org);
  const rows = held.numbers.map((n, i) => ({ id: i + 1, kind: n.kind, label: n.label ?? '', value: n.value }));
  const asked = taxNumberAskedIn(org?.country);
  return { registeredName: text(held.registeredName), rows: rows.length === 0 && asked !== null ? [blankRow(asked, 1)] : rows };
}

/** The draft after another country is picked: what was typed stays, and an empty box asks for the new country's number. */
export function taxDraftIn(draft, country) {
  const typed = draft.rows.filter((row) => !isBlank(row));
  const asked = taxNumberAskedIn(country);
  return { ...draft, rows: typed.length === 0 && asked !== null ? [blankRow(asked, nextId(draft.rows))] : typed };
}

/** Another box: the number of a tax the business charges and has no box for, then a kind of its country not used yet. */
export function addTaxRow(draft, country, rates = []) {
  const id = nextId(draft.rows);
  const next = rates.map((rate) => numberOfTax(country, rate)).find((n) => !draft.rows.some((row) => sameNumber(n, row)));
  const row = next === undefined ? blankRow(taxNumberKindsFor(country).find((k) => !draft.rows.some((r) => r.kind === k)) ?? 'other', id) : next.kind === 'other' ? { ...blankRow('other', id), label: next.label, named: true } : blankRow(next.kind, id);
  return { ...draft, rows: [...draft.rows, row] };
}
const OWN = 'own:';
/** What the Type list shows as picked for a row, and the row's change once another is picked. */
export const taxKindPicked = (row, own) => (isOwnTax(row, own) ? `${OWN}${row.label}` : row.kind);
export function pickTaxKind(row, picked, own) {
  if (picked.startsWith(OWN)) return { kind: 'other', label: picked.slice(OWN.length), named: true, typing: false };
  return { kind: picked, label: isOwnTax(row, own) ? '' : row.label, named: false, typing: false };
}
export const removeTaxRow = (draft, id) => ({ ...draft, rows: draft.rows.filter((row) => row.id !== id) });
export const changeTaxRow = (draft, id, change) => ({ ...draft, rows: draft.rows.map((row) => (row.id === id ? { ...row, ...change } : row)) });
export const canAddTaxRow = (draft) => draft.rows.length < TAX_NUMBERS_MAX;

/** What was typed, as it is sent: an empty box is nothing. */
const typedOf = (draft) => ({
  registeredName: draft.registeredName.trim() === '' ? null : draft.registeredName,
  numbers: draft.rows.filter((row) => !isBlank(row)).map((row) => ({ kind: row.kind, label: row.kind === 'other' ? row.label : null, value: row.value })),
});

export const sameTaxDraft = (a, b) => JSON.stringify(typedOf(a)) === JSON.stringify(typedOf(b));

/** What is wrong with what was typed, in the server's own words, or null. */
export function taxDraftProblem(draft, country, org) {
  const read = readTaxDetails(typedOf(draft), country, heldBy(org));
  return read.ok ? null : TAX_DETAILS_WORDS[read.problem];
}

/** What to send, or null where nothing changed. Something typed wrongly is a change too: Save says why it is off. */
export function taxPatch(draft, country, org) {
  const typed = typedOf(draft);
  const read = readTaxDetails(typed, country, heldBy(org));
  if (!read.ok) return typed;
  return sameTaxDetails(read.details, heldBy(org)) ? null : read.details;
}

/** The kinds one row offers: its country's, and its own where it was saved before the business changed country. */
export function taxKindOptions(country, row, own = []) {
  const kinds = taxNumberKindsFor(country);
  const options = (kinds.includes(row.kind) ? kinds : [row.kind, ...kinds]).map((value) => ({ value, label: taxNumberKindLabel(value) }));
  // The business's own taxes come before Other, which is a name typed by hand.
  const other = options.findIndex((o) => o.value === 'other');
  return [...options.slice(0, other), ...own.map((label) => ({ value: `${OWN}${label}`, label })), ...options.slice(other)];
}

/** Said over the boxes in Settings: the taxes set on Sell and Memberships. Null where there are none. */
export const taxesChargedLine = (rates) => (rates.length === 0 ? null : `Taxes you charge: ${ratesLabel(rates)}.`);

export const TAX_NUMBERS_HINT = "Shown on your receipts from the day you save. Receipts you've already given don't change.";
export const TAX_NUMBERS_HINT_US = "Optional in the United States. Use your EIN, never your Social Security number.";
export const taxNumbersHint = (country) => (text(country).trim().toUpperCase() === 'US' ? `${TAX_NUMBERS_HINT_US} ${TAX_NUMBERS_HINT}` : TAX_NUMBERS_HINT);
export const REGISTERED_NAME_HINT = 'Only if your business is registered under a different name. Shown under your business name on receipts.';

/** The number this business's receipts should show and don't, for whoever may add it: its kind, the line that says so
 *  and the button. Null for a business that has one, a country that asks for none, and anybody who may not change it
 *  (`taxDetails` is sent only to whoever may). */
export function missingTaxNumber(org) {
  if (org?.taxDetails === null || org?.taxDetails === undefined || org.taxDetails.numbers.length > 0) return null;
  const kind = taxNumberAskedIn(org.country);
  if (kind === null) return null;
  const name = taxNumberInSentence(kind);
  return { kind, name, line: `Your ${name} isn't on your receipts yet.`, button: `Add your ${name}` };
}

const THREE_AT_MOST = 'A receipt shows three at most';
/** Said in Settings where the button that adds one was. */
export const TAX_NUMBERS_FULL = `${THREE_AT_MOST}. Remove one to add another.`;

const listed = (words) => (words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
/** Said beside the tax rates, for whoever may change the numbers: which are on the receipts, and the taxes that have none,
 *  since such a tax may have a number of its own. Null for a business with no number at all (`missingTaxNumber` speaks
 *  there) and for whoever may not change them. */
export function numbersOnReceipts(org, rates) {
  const held = org?.taxDetails?.numbers ?? [];
  if (held.length === 0) return null;
  const without = org.country === 'US' ? [] : rates.filter((rate) => !held.some((n) => sameNumber(numberOfTax(org.country, rate), n))).map((rate) => rate.name);
  const line = `On your receipts: ${listed(held.map((n) => `${taxNumberLabel(n)} ${n.value}`))}.`;
  if (without.length === 0) return line;
  const one = without.length === 1;
  const next = held.length >= TAX_NUMBERS_MAX ? `remove one of these first. ${THREE_AT_MOST}.` : `add ${one ? 'it' : 'them'} too.`;
  return `${line} If ${listed(without)} ${one ? 'has a tax number of its own' : 'have tax numbers of their own'}, ${next}`;
}

/** The number a tax leaves on the receipts once it is renamed or removed, or null: the number is a thing of its own, and
 *  nothing else takes it off. `after` is the taxes charged from then on; one that shares the number still speaks for it. */
export function numberLeft(org, rate, after) {
  const own = numberOfTax(org?.country, rate);
  if (after.some((r) => sameNumber(numberOfTax(org?.country, r), own))) return null;
  const held = (org?.taxDetails?.numbers ?? []).find((n) => sameNumber(own, n));
  return held === undefined ? null : `${taxNumberLabel(held)} ${held.value}`;
}

/** What is said once it is saved from a receipt given before it. */
export const taxNumberSavedLine = (name) => `Saved. Your receipts show your ${name} from now on. This one was given before, so it stays as it was.`;
