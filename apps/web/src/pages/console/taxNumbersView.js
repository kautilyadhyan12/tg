// A tax and its number, as Sell, Memberships, Settings and a receipt show and ask for them (spec Part 3 §14.9; ROADMAP
// 30a-i; Kd, 2026-12-26: one thing, the same on every page). Pure: which number is a tax's (`numberOfTax`), what is
// refused (`readTaxDetails`) and its words are the server's own.
import {
  NO_TAX_DETAILS,
  TAX_DETAILS_WORDS,
  TAX_NUMBERS_MAX,
  TAX_NUMBERS_MOVED_ON,
  followTaxes,
  numberKindOfTax,
  numberOfTax,
  readNumberOfTax,
  readTaxDetails,
  taxNumberAskedIn,
  taxNumberInSentence,
  taxNumberKindsFor,
  taxNumberLabel,
  taxNumberNameFor,
} from '@app/shared';
import { ratesLabel } from './sellView';

const text = (value) => (typeof value === 'string' ? value : '');
const inUS = (country) => text(country).trim().toUpperCase() === 'US';
/** Spain's VAT number is its NIF with the country's letters before it. */
const oneOf = (kind) => (kind === 'nif' ? 'vat' : kind);

// ── On Sell and Memberships: a tax's row and its form ─────────────────────────

/** "GSTIN 27AAACI4798L3ZW" under a tax, or null where it has none. */
export function rateNumberLine(tax, country, rate) {
  const held = numberOfTax(tax.numbers ?? [], country, rate);
  return held === null ? null : `${taxNumberLabel(held)} ${held.value}`;
}

const NEW = 'new';
/** The taxes and numbers as they would be with this form saved, its number left alone. */
function withForm({ rates, numbers }, country, draft) {
  const mine = { id: draft.id ?? NEW, name: draft.name.trim() };
  const after = draft.id === null ? [...rates, mine] : rates.map((r) => (r.id === draft.id ? { ...r, ...mine } : r));
  return { mine, after, numbers: followTaxes(numbers ?? [], country, rates, after) };
}

/** What the form's number box shows: what was typed, or the number this tax has by the name in the form. One that shares a
 *  number the business already has ("SGST" beside CGST) shows it at once. */
export function rateNumberShown(tax, country, draft) {
  if (typeof draft.number === 'string') return draft.number;
  if (draft.name.trim() === '') return '';
  const { mine, numbers } = withForm(tax, country, draft);
  return numberOfTax(numbers, country, mine)?.value ?? '';
}

/** Whether receipts that charge a tax should show this number of it: the country's own, and Quebec's beside Canada's. */
const isWanted = (kind, country) => kind === 'qst' || oneOf(kind) === oneOf(taxNumberAskedIn(country));

/** Under the box. Empty: whether this tax needs one, since it is never held back for want of it (a business may be waiting
 *  for its number). Filled: what a receipt calls it, and which other taxes it is the number of. */
export function rateNumberHint(tax, country, draft) {
  const care = inUS(country) ? ' Never a Social Security number.' : '';
  if (draft.name.trim() === '') return `Shown on your receipts from the day you save.${care}`;
  const { mine, after } = withForm(tax, country, draft);
  const kind = numberKindOfTax(country, mine.name);
  if (rateNumberShown(tax, country, draft).trim() === '') {
    if (isWanted(kind, country)) return 'Receipts that charge this tax should show it. No number yet? Save without it and add it later.';
    return `Leave it empty if this tax has no number.${care}`;
  }
  const shared = kind === 'other' ? [] : after.filter((r) => r.id !== mine.id && oneOf(numberKindOfTax(country, r.name)) === oneOf(kind));
  const also = shared.length === 0 ? '' : ` ${ratesLabel(shared)} ${shared.length === 1 ? 'uses' : 'use'} the same number.`;
  return `Your receipts call it "${taxNumberNameFor(country, mine.name)}".${also}${care}`;
}

/** What is wrong with the number typed, in the server's words, or null. */
export function rateNumberProblem(tax, country, draft) {
  if (typeof draft.number !== 'string' || draft.name.trim() === '') return null;
  const { mine, numbers } = withForm(tax, country, draft);
  const read = readNumberOfTax(numbers, country, mine, draft.number);
  return read.ok ? null : TAX_DETAILS_WORDS[read.problem];
}

/** The number that goes when this tax is removed, for its question; null where it has none or another tax keeps it. */
export function numberRemovedWith(tax, country, rate) {
  const held = numberOfTax(tax.numbers ?? [], country, rate);
  if (held === null) return null;
  const left = followTaxes(tax.numbers, country, tax.rates, tax.rates.filter((r) => r.id !== rate.id));
  return left.includes(held) ? null : `${taxNumberLabel(held)} ${held.value}`;
}

/** The numbers receipts show that no tax on the page has: one typed in Settings by a name of its own, or the country's own
 *  before there is a tax it goes with. With the taxes' rows, the page shows every number a receipt does. */
export function numbersWithNoTax(tax, country) {
  const numbers = tax.numbers ?? [];
  const used = tax.rates.map((rate) => numberOfTax(numbers, country, rate));
  return numbers.filter((n) => !used.includes(n));
}

/** What changing one of those sends, or what is wrong with it: `next` is what was typed over it, null to take it off. */
export function otherNumberPatch(held, country, rates, number, next) {
  const at = held.numbers.findIndex((n) => n.kind === number.kind && n.label === number.label && n.value === number.value);
  if (at === -1) return { body: null, problem: TAX_NUMBERS_MOVED_ON };
  const numbers = next === null ? held.numbers.filter((_, i) => i !== at) : held.numbers.map((n, i) => (i === at ? { ...n, ...next } : n));
  const read = readTaxDetails({ registeredName: held.registeredName, numbers }, country, held, rates);
  return read.ok ? { body: { ...read.details, was: held }, problem: null } : { body: null, problem: TAX_DETAILS_WORDS[read.problem] };
}

// ── In Settings ──────────────────────────────────────────────────────────────

/** What the boxes hold: `held` is what the business has, `values` what was typed over the number of a tax or of a kind the
 *  country has, by `keyOf`, and `others` the numbers that are no tax's, each with a name of its own. */
export function taxDraft(org) {
  const held = org?.taxDetails ?? NO_TAX_DETAILS;
  return { held, registeredName: text(held.registeredName), values: {}, others: othersOf(held) };
}
const isPlain = (n) => n.kind === 'other' && (n.taxRateId ?? null) === null;
const othersOf = (held) => held.numbers.filter(isPlain).map((n, i) => ({ id: i + 1, label: n.label ?? '', value: n.value }));
const keyOf = (n) => (n.taxRateId ? `tax:${n.taxRateId}` : `kind:${n.kind}`);
const kindOfKey = (key) => (key.startsWith('kind:') ? key.slice(5) : null);
const heldAt = (draft, key) => draft.held.numbers.find((n) => !isPlain(n) && keyOf(n) === key) ?? null;
const kindName = (kind) => taxNumberLabel({ kind, label: null, value: '', taxRateId: null });

/** The boxes Settings shows: one for each number the taxes charged go with, first the country's own (there before any tax
 *  is), then any of another kind the business has. `title` names the taxes; null where none goes with it. */
export function taxRows(draft, country, taxes) {
  const rows = [];
  const add = (key, name, tax) => {
    const kind = kindOfKey(key);
    const row = rows.find((r) => r.key === key || (kind !== null && kindOfKey(r.key) !== null && oneOf(kindOfKey(r.key)) === oneOf(kind)));
    if (row !== undefined) row.taxes.push(...(tax === null ? [] : [tax]));
    else rows.push({ key, name, taxes: tax === null ? [] : [tax] });
  };
  for (const tax of taxes) {
    const has = numberOfTax(draft.held.numbers, country, tax);
    const kind = numberKindOfTax(country, tax.name);
    const key = has !== null ? keyOf(has) : kind === 'other' ? `tax:${tax.id}` : `kind:${kind}`;
    add(key, has !== null ? taxNumberLabel(has) : taxNumberNameFor(country, tax.name), tax);
  }
  const asked = taxNumberAskedIn(country);
  if (asked !== null) add(`kind:${asked}`, kindName(asked), null);
  for (const n of draft.held.numbers) if (!isPlain(n)) add(keyOf(n), taxNumberLabel(n), null);
  for (const [key, typed] of Object.entries(draft.values)) if (kindOfKey(key) !== null && typed.trim() !== '') add(key, kindName(kindOfKey(key)), null);
  const first = rows.findIndex((r) => asked !== null && kindOfKey(r.key) !== null && oneOf(kindOfKey(r.key)) === oneOf(asked));
  const ordered = first > 0 ? [rows[first], ...rows.slice(0, first), ...rows.slice(first + 1)] : rows;
  return ordered.map((r) => ({ key: r.key, name: r.name, title: r.taxes.length === 0 ? null : ratesLabel(r.taxes), value: draft.values[r.key] ?? heldAt(draft, r.key)?.value ?? '' }));
}

/** Typed back to what it was, nothing is changed. */
export function typeTaxNumber(draft, key, value) {
  const values = { ...draft.values };
  if (value === (heldAt(draft, key)?.value ?? '')) delete values[key];
  else values[key] = value;
  return { ...draft, values };
}

/** The draft after another country is picked: a number typed for the old one's own kind waits in the new one's box. */
export function taxDraftIn(draft, country) {
  const [own] = taxNumberKindsFor(country);
  const values = {};
  for (const [key, typed] of Object.entries(draft.values)) {
    const kind = kindOfKey(key);
    const moves = kind !== null && heldAt(draft, key) === null && !taxNumberKindsFor(country).includes(kind) && own !== 'other';
    values[moves ? `kind:${own}` : key] = typed;
  }
  return { ...draft, values };
}

const nextId = (rows) => rows.reduce((n, row) => Math.max(n, row.id), 0) + 1;
export const addOtherNumber = (draft) => ({ ...draft, others: [...draft.others, { id: nextId(draft.others), label: '', value: '' }] });
export const removeOtherNumber = (draft, id) => ({ ...draft, others: draft.others.filter((row) => row.id !== id) });
export const changeOtherNumber = (draft, id, change) => ({ ...draft, others: draft.others.map((row) => (row.id === id ? { ...row, ...change } : row)) });
/** Room is kept for a number of every tax the business can have. */
export const canAddOther = (draft) => draft.others.length < TAX_NUMBERS_MAX / 2;

const isBlank = (row) => row.label.trim() === '' && row.value.trim() === '';
/** What was typed, as it is to be: the taxes' numbers, then the rest. An empty box is no number. */
function typedOf(draft, country, taxes) {
  const numbers = [];
  for (const n of draft.held.numbers) if (!isPlain(n)) numbers.push({ ...n, value: draft.values[keyOf(n)] ?? n.value });
  for (const [key, value] of Object.entries(draft.values)) {
    if (heldAt(draft, key) !== null) continue;
    const kind = kindOfKey(key);
    const tax = taxes.find((t) => key === `tax:${t.id}`);
    if (kind !== null) numbers.push({ kind, label: null, value, taxRateId: null });
    else if (tax !== undefined) numbers.push({ kind: 'other', label: taxNumberNameFor(country, tax.name), value, taxRateId: tax.id });
  }
  return {
    registeredName: draft.registeredName.trim() === '' ? null : draft.registeredName,
    numbers: [...numbers.filter((n) => n.value.trim() !== ''), ...draft.others.filter((row) => !isBlank(row)).map(({ label, value }) => ({ kind: 'other', label, value, taxRateId: null }))],
  };
}

const written = (draft) => JSON.stringify([draft.held, draft.registeredName, Object.entries(draft.values).sort(), draft.others.filter((row) => !isBlank(row)).map((row) => [row.label, row.value])]);
export const sameTaxDraft = (a, b) => written(a) === written(b);

/** The business's numbers changed on another page while this form was being typed in: what was typed stays, and every box
 *  nobody touched shows the newest. `last` is the form as it was filled, `fresh` as it would be filled now. */
export function rebaseTaxDraft(draft, last, fresh) {
  const id = (row) => `${row.label}\n${row.value}`;
  const has = (rows, row) => rows.some((r) => id(r) === id(row));
  const kept = fresh.others.filter((row) => !has(last.others, row) || has(draft.others, row));
  const typed = draft.others.filter((row) => !has(last.others, row) && !has(fresh.others, row));
  return {
    held: fresh.held,
    registeredName: draft.registeredName === last.registeredName ? fresh.registeredName : draft.registeredName,
    values: draft.values,
    others: [...kept, ...typed].map((row, i) => ({ ...row, id: i + 1 })),
  };
}

const readDraft = (draft, country, taxes) => readTaxDetails(typedOf(draft, country, taxes), country, draft.held, [...taxes, ...unread(draft, taxes)]);
/** A tax whose number is held and whose own row has not been read yet is not taken for one that is gone. */
const unread = (draft, taxes) => draft.held.numbers.filter((n) => n.taxRateId && !taxes.some((t) => t.id === n.taxRateId)).map((n) => ({ id: n.taxRateId, name: (n.label ?? '').replace(/ number$/, '') }));

/** What is wrong with what was typed, in the server's own words, or null. */
export function taxDraftProblem(draft, country, taxes = []) {
  const read = readDraft(draft, country, taxes);
  return read.ok ? null : TAX_DETAILS_WORDS[read.problem];
}

const inAnyOrder = (details) => JSON.stringify([details.registeredName, details.numbers.map((n) => JSON.stringify([n.kind, n.label, n.value, n.taxRateId ?? null])).sort()]);
/** What to send, or null where nothing changed. Something typed wrongly is a change too: Save says why it is off. */
export function taxPatch(draft, country, taxes = []) {
  const read = readDraft(draft, country, taxes);
  if (!read.ok) return { ...typedOf(draft, country, taxes), was: draft.held };
  return inAnyOrder(read.details) === inAnyOrder(draft.held) ? null : { ...read.details, was: draft.held };
}

export const TAX_NUMBERS_HINT = "Shown on your receipts from the day you save. Receipts you've already given don't change.";
export const TAX_NUMBERS_HINT_US = 'Optional in the United States. Use your EIN or your state tax number, never your Social Security number.';
export const taxNumbersHint = (country) => (inUS(country) ? `${TAX_NUMBERS_HINT_US} ${TAX_NUMBERS_HINT}` : TAX_NUMBERS_HINT);
export const REGISTERED_NAME_HINT = 'Only if your business is registered under a different name. Shown under your business name on receipts.';

// ── On a receipt that charged tax and shows no number ─────────────────────────

/** The number this business's receipts should show and don't, for whoever may add it: its kind, the line that says so
 *  and the button. Null for a business that has it, a country that asks for none, and anybody who may not change it
 *  (`taxDetails` is sent only to whoever may). */
export function missingTaxNumber(org) {
  if (org?.taxDetails === null || org?.taxDetails === undefined) return null;
  const kind = taxNumberAskedIn(org.country);
  if (kind === null || org.taxDetails.numbers.some((n) => oneOf(n.kind) === oneOf(kind))) return null;
  const name = taxNumberInSentence(kind);
  return { kind, name, line: `Your ${name} isn't on your receipts yet.`, button: `Add your ${name}` };
}

/** What is said once it is saved from a receipt given before it. */
export const taxNumberSavedLine = (name) => `Saved. Your receipts show your ${name} from now on. This one was given before, so it stays as it was.`;
