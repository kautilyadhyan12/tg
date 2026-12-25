// The registered name and tax numbers on a business's receipts, as Settings and a receipt ask for them (spec Part 3
// §14.9; ROADMAP 30a-i). Pure: the rule for what is refused, and its words, are the server's own (`readTaxDetails`).
import { NO_TAX_DETAILS, TAX_DETAILS_WORDS, TAX_NUMBERS_MAX, readTaxDetails, sameTaxDetails, taxNumberAskedIn, taxNumberInSentence, taxNumberKindLabel, taxNumberKindsFor } from '@app/shared';

const text = (value) => (typeof value === 'string' ? value : '');
/** What the business has now; none from an api too old to send it. */
const heldBy = (org) => org?.taxDetails ?? NO_TAX_DETAILS;

/** A row nothing has been typed in. */
const blankRow = (kind, id) => ({ id, kind, label: '', value: '' });
const isBlank = (row) => row.value.trim() === '' && (row.kind !== 'other' || row.label.trim() === '');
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

export const addTaxRow = (draft, country) => ({ ...draft, rows: [...draft.rows, blankRow(taxNumberKindsFor(country).find((k) => !draft.rows.some((row) => row.kind === k)) ?? 'other', nextId(draft.rows))] });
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
export function taxKindOptions(country, row) {
  const kinds = taxNumberKindsFor(country);
  return (kinds.includes(row.kind) ? kinds : [row.kind, ...kinds]).map((value) => ({ value, label: taxNumberKindLabel(value) }));
}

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

/** What is said once it is saved from a receipt given before it. */
export const taxNumberSavedLine = (name) => `Saved. Your receipts show your ${name} from now on. This one was given before, so it stays as it was.`;
