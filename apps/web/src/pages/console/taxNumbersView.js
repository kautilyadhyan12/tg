// The numbers on a business's receipts, as the Taxes box on Sell and on Memberships shows and asks for them (spec Part 3
// §14.9; ROADMAP 30a-i; Kd, 2026-12-26): the business's own tax number with its registered name, each tax's number, and
// its licence numbers. Pure: which number is which (`ownNumberOf`, `numberOfTax`, `numbersOfNoTax`), what is refused
// (`readTaxDetails`) and its words are the server's own.
import {
  GST_REGISTRATION_WORDS,
  LICENCE_NUMBERS_MAX,
  NO_TAX_DETAILS,
  TAX_DETAILS_WORDS,
  TAX_NUMBERS_MOVED_ON,
  followTaxes,
  licenceNumbersOf,
  numberKindOfTax,
  numberOfTax,
  numbersOfNoTax,
  ownNumberKind,
  ownNumberOf,
  readNumberOfTax,
  readTaxDetails,
  taxNameForCountry,
  taxNumberAskedIn,
  taxNumberInSentence,
  taxNumberLabel,
  taxNumberNameFor,
} from '@app/shared';
import { ratesLabel } from './sellView';

const text = (value) => (typeof value === 'string' ? value : '');
const inUS = (country) => text(country).trim().toUpperCase() === 'US';
/** Spain's VAT number is its NIF with the country's letters before it. */
const oneOf = (kind) => (kind === 'nif' ? 'vat' : kind);
const kindName = (kind) => taxNumberLabel({ kind, label: null, value: '', taxRateId: null });
const CARE = 'Never a Social Security number.';

// ── A tax's row and its form ─────────────────────────────────────────────────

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

/** Whether a tax by this name shows the business's own number. */
const sharesOwn = (country, name) => {
  const own = ownNumberKind(country);
  return own !== null && name.trim() !== '' && oneOf(numberKindOfTax(country, name)) === oneOf(own);
};

/** What the form's number box is called: the business's own number by its name ("GSTIN") where this tax shows it, and a
 *  second registration's by its own ("QST number"). */
export function rateNumberLabel(country, draft) {
  if (sharesOwn(country, draft.name)) return kindName(ownNumberKind(country));
  const kind = draft.name.trim() === '' ? 'other' : numberKindOfTax(country, draft.name);
  return kind === 'other' ? 'Tax number' : kindName(kind);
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
  const care = inUS(country) ? ` ${CARE}` : '';
  if (draft.name.trim() === '') return `Shown on your receipts from the day you save.${care}`;
  const { mine, after } = withForm(tax, country, draft);
  const kind = numberKindOfTax(country, mine.name);
  const shared = kind === 'other' ? [] : after.filter((r) => r.id !== mine.id && oneOf(numberKindOfTax(country, r.name)) === oneOf(kind));
  if (sharesOwn(country, mine.name)) {
    const name = kindName(ownNumberKind(country));
    const also = shared.length === 0 ? '' : ` ${ratesLabel(shared)} ${shared.length === 1 ? 'uses' : 'use'} the same one.`;
    const empty = rateNumberShown(tax, country, draft).trim() === '';
    const has = ownNumberOf(tax.numbers ?? [], country) !== null;
    // Emptied here, the business's own number stays: it is taken off where it is kept.
    const left = !empty ? '' : has ? ` Your ${name} stays on your receipts. To remove it, press Edit beside it under "Shown on every receipt".` : ' No number yet? Save without it and add it later.';
    const goes = numberLostByName(tax, country, draft);
    return `Your business has one ${name}, shown at the top of every receipt.${also}${left}${goes === null ? '' : ` ${goes} comes off your receipts when you save, as ${mine.name} shows your ${name}.`}${care}`;
  }
  if (rateNumberShown(tax, country, draft).trim() === '') {
    if (isWanted(kind, country)) return 'Receipts that charge this tax should show it. No number yet? Save without it and add it later.';
    return `Leave it empty if this tax has no number.${care}`;
  }
  const also = shared.length === 0 ? '' : ` ${ratesLabel(shared)} ${shared.length === 1 ? 'uses' : 'use'} the same number.`;
  return `Your receipts call it "${taxNumberNameFor(country, mine.name)}".${also}${care}`;
}

/** The number of its own a tax loses when it is renamed to one that shows the business's ("Bottle fee" to "CGST"): "Tax
 *  number 555", or null. */
function numberLostByName(tax, country, draft) {
  if (draft.id === null) return null;
  const was = (tax.rates ?? []).find((r) => r.id === draft.id);
  const held = was === undefined ? null : numberOfTax(tax.numbers ?? [], country, was);
  if (held === null || held === ownNumberOf(tax.numbers ?? [], country)) return null;
  return withForm(tax, country, draft).numbers.includes(held) ? null : `${taxNumberLabel(held)} ${held.value}`;
}

/** The number this tax has by the name in the form, as the page reads it now. The form keeps it as `numberWas` at the
 *  first key typed in its number box: the page reads again whenever the window is come back to, and a number worked out
 *  at Save would be the newest compared with itself. */
export const rateNumberWas = (tax, country, draft) => rateNumberShown(tax, country, { ...draft, number: null }).trim();
/** The form with its number typed: `numberWas` is what the box showed before the first key. */
export const withNumberTyped = (tax, country, draft, value) => ({ ...draft, number: value, numberWas: typeof draft.number === 'string' && typeof draft.numberWas === 'string' ? draft.numberWas : rateNumberWas(tax, country, draft) });
/** The form with its name typed. A new name can make the box another number's ("HTS" to "GST" shows the business's
 *  own): what it opened with is then that number's. */
export function withNameTyped(tax, country, draft, name) {
  const next = { ...draft, name };
  if (typeof draft.number !== 'string') return next;
  const [before, after] = [rateNumberWas(tax, country, draft), rateNumberWas(tax, country, next)];
  return before === after ? next : { ...next, numberWas: after };
}
/** The form after a save refused because its number was changed elsewhere: it starts again from the newest. */
export const withNumberRead = (tax, country, draft) => (draft === null || typeof draft.number !== 'string' ? draft : { ...draft, numberWas: rateNumberWas(tax, country, draft) });

/** The form's body with its number as the server takes it: the number the form opened with beside the one typed, so a
 *  page left open never puts an older number back; and no number at all where the business's own was emptied, which a
 *  tax's form never takes off. */
export function rateNumberBody(tax, country, draft, body) {
  if (typeof body.number !== 'string') return body;
  const was = typeof draft.numberWas === 'string' ? draft.numberWas : rateNumberWas(tax, country, draft);
  if (body.number === '' && was !== '' && sharesOwn(country, draft.name) && ownNumberOf(tax.numbers ?? [], country) !== null) {
    return Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'number'));
  }
  return { ...body, numberWas: was === '' ? null : was };
}

/** Said under a tax once its form is saved with only its number changed. `before` and `after`: its number's line. */
export function rateNumberNote(before, after) {
  if (before === after) return 'Saved.';
  if (after === null) return numberRemovedNote(before);
  return NUMBER_SAVED;
}
/** "GSTIN removed. …": `line` is the number as its row shows it, "GSTIN 27AAACI4798L3ZW". */
export const numberRemovedNote = (line) => `${line} removed. New receipts won't show it. Receipts you've already given keep it.`;
/** Under the list, where the line somebody had open is no longer there. */
export const NUMBER_CHANGED_ELSEWHERE = 'That number was changed on another page. These are your numbers now.';

/** What is wrong with the number typed, in the server's words, or null. */
export function rateNumberProblem(tax, country, draft) {
  if (typeof draft.number !== 'string' || draft.name.trim() === '') return null;
  const { mine, numbers } = withForm(tax, country, draft);
  const read = readNumberOfTax(numbers, country, mine, draft.number);
  return read.ok ? null : TAX_DETAILS_WORDS[read.problem];
}

/** The number that goes when this tax is removed, for its question; null where it has none, another tax keeps it or it
 *  is the business's own, which stays. */
export function numberRemovedWith(tax, country, rate) {
  const held = numberOfTax(tax.numbers ?? [], country, rate);
  if (held === null) return null;
  const left = followTaxes(tax.numbers, country, tax.rates, tax.rates.filter((r) => r.id !== rate.id));
  return left.includes(held) ? null : `${taxNumberLabel(held)} ${held.value}`;
}

// ── At the top of every receipt: the business's own number, its registered name and its licence numbers ──────────────

/** The business's own tax number as the box shows it: what it is called here, and the number or null. `name` is null in
 *  a country the app has no kind for. */
export function ownNumberLine(tax, country) {
  const kind = ownNumberKind(country);
  return { name: kind === null ? null : kindName(kind), value: ownNumberOf(tax.numbers ?? [], country)?.value ?? null };
}

/** Said where there is none yet, with its button's words. */
export function ownNumberMissing(country) {
  const kind = ownNumberKind(country);
  if (kind === null) return null;
  const name = kindName(kind);
  const asked = taxNumberAskedIn(country);
  if (asked === null) return { title: `${name}: not added`, line: "Add it if your receipts should show your Tax ID.", button: `Add a ${name}` };
  const inSentence = taxNumberInSentence(kind);
  return { title: `${name}: not added`, line: `Receipts that charge ${taxNameForCountry(country) ?? 'tax'} should show your ${inSentence}.`, button: `Add your ${inSentence}` };
}

/** Under the own number's box. */
export function ownNumberHint(country) {
  const kind = ownNumberKind(country);
  if (kind === 'gstin') return '15 letters and numbers, as on your GST certificate.';
  if (kind === 'us_tax_id') return `Your EIN, for example 12-3456789. ${CARE}`;
  return 'As it is written on your tax registration.';
}
export const REGISTERED_NAME_HINT = 'Only if your business is registered under a different name. Shown under your business name on receipts.';
export const RECEIPTS_FROM_NOW = "New receipts show these from the day you save. Receipts you've already given don't change.";
export const NUMBER_SAVED = "Saved. New receipts show it. Receipts you've already given don't change.";

/** The business's tax details with India's answer about GST, which the server sends beside them (`gstRegistration` on
 *  the business, and on the answer to a save): an app already on a phone refuses tax details with a field it does not
 *  know. Null for whoever may not change them. */
export function withGstRegistration(taxDetails, gstRegistration) {
  if (taxDetails === null || taxDetails === undefined) return null;
  const pick = gstRegistration ?? null;
  return pick === null ? taxDetails : { ...taxDetails, gstRegistration: pick };
}
export const orgTaxDetails = (org) => withGstRegistration(org?.taxDetails ?? null, org?.gstRegistration ?? null);

/** What the page holds of the business's numbers: the numbers as the Taxes box last read them, and the registered name
 *  as the console did. Null for whoever may not change them. */
export function heldDetails(tax, details) {
  if (details === null || details === undefined) return null;
  return { registeredName: details.registeredName ?? null, numbers: tax.numbers ?? [], gstRegistration: details.gstRegistration ?? null };
}

/** `gstRegistration`: India's pick where the form asked it; left out, the business keeps the one it has. */
const send = (held, country, rates, numbers, registeredName, gstRegistration) => {
  const read = readTaxDetails(gstRegistration === undefined ? { registeredName, numbers } : { registeredName, numbers, gstRegistration }, country, held, rates);
  return read.ok ? { body: { ...read.details, was: held }, problem: null } : { body: null, problem: TAX_DETAILS_WORDS[read.problem] };
};

/** Said under the business's own number once its form is saved: what was taken off is said to be removed. `own`: its
 *  line before; `had`: the registered name before; `typed`: the form. */
export function ownSavedNote(own, had, typed) {
  const gone = [own.value !== null && typed.number.trim() === '' ? `${own.name} ${own.value}` : null, had !== null && typed.registeredName.trim() === '' ? 'Registered name' : null].filter((x) => x !== null);
  if (gone.length === 0) return NUMBER_SAVED;
  return `${gone.join(' and ')} removed. New receipts won't show ${gone.length === 1 ? 'it' : 'them'}. Receipts you've already given keep ${gone.length === 1 ? 'it' : 'them'}.`;
}

/** What saving the own number's form sends, or what is wrong with it. An empty number takes it off. */
export function ownNumberPatch(held, country, rates, typed) {
  const kind = ownNumberKind(country);
  const was = ownNumberOf(held.numbers, country);
  const asksPick = asksGstRegistration(country);
  if (asksPick && (typed.gstRegistration ?? null) === null) return { body: null, problem: GST_REGISTRATION_ASK };
  // A business that is not registered has no GSTIN: what is in the box goes with the pick.
  const value = asksPick && typed.gstRegistration === 'not_registered' ? '' : typed.number.trim();
  const rest = held.numbers.filter((n) => n !== was);
  // Its own place is kept, so a receipt's lines keep their order.
  const at = was === null ? 0 : held.numbers.indexOf(was);
  const numbers = kind === null || value === '' ? rest : [...rest.slice(0, at), { kind: was?.kind ?? kind, label: null, value: typed.number, taxRateId: null }, ...rest.slice(at)];
  return send(held, country, rates, numbers, typed.registeredName.trim() === '' ? null : typed.registeredName, asksPick ? typed.gstRegistration : undefined);
}

// ── India: how the business is registered for GST (30a-ii) ──────────────────────────────────────────────────────────

/** Whether this country's papers are named by how the business is registered: India's. */
export const asksGstRegistration = (country) => ownNumberKind(country) === 'gstin';
export const GST_REGISTRATION_TITLE = 'Is your business registered for GST?';
export const GST_REGISTRATION_ASK = 'Answer Yes or No: is your business registered for GST?';
/** The question's two answers, as accounting software in India asks it. Yes is asked for the GSTIN. */
export const gstRegistrationChoices = () => [
  { value: 'yes', name: 'Yes', line: 'You have a GSTIN. Your customers get a tax invoice.' },
  { value: 'no', name: 'No', line: 'Your customers get a receipt.' },
];
/** Under Yes: the one thing the app cannot work out from the GSTIN. */
export const COMPOSITION_TICK = 'My business is under the composition scheme';
export const COMPOSITION_TICK_HINT = "Tick this only if your GST certificate says Composition. You don't add GST to your prices, and your customers get a bill of supply.";
/** What the form starts with: the answer saved, or Yes for a business that already has its GSTIN. */
export const gstRegistrationStart = (saved, number) => saved ?? ((number ?? '') === '' ? null : 'registered');
/** The form's answer and tick, as the one of three the business is saved with. */
export const gstRegistrationOf = (answer, composition) => (answer === 'no' ? 'not_registered' : answer === 'yes' ? (composition ? 'composition' : 'registered') : null);
export const gstAnswerOf = (pick) => (pick === null ? null : pick === 'not_registered' ? 'no' : 'yes');
/** Said to a composition business that still adds a tax to its prices. */
export const COMPOSITION_WITH_TAXES = "A business in the composition scheme doesn't charge GST. Remove GST from your taxes below.";

/** Under the business's own number: what it picked and what its papers are, or that it has not picked yet with the
 *  button that asks. Null in every other country. `warn`: a composition business with a tax still on its prices. */
export function gstRegistrationLine(held, country, rates, said = null) {
  if (!asksGstRegistration(country)) return null;
  // `said`: the business's answer as every member of staff reads it, for whoever may not change the details.
  const pick = held?.gstRegistration ?? said ?? null;
  if (pick === null) return { pick, line: 'Is your business registered for GST? Answer once, so your customers get the right receipt.', button: 'Set up GST', warn: null };
  const words = GST_REGISTRATION_WORDS[pick];
  return { pick, line: `${words.name}. ${words.line}`, button: null, warn: pick === 'composition' && (rates ?? []).length > 0 ? COMPOSITION_WITH_TAXES : null };
}

/** The numbers under the business's own that no tax here has: its licence numbers, and one of a kind no tax uses. */
export const noTaxNumbers = (tax, country) => numbersOfNoTax(tax.numbers ?? [], country, tax.rates);
export const isLicenceNumber = (n) => n.kind === 'other' && (n.taxRateId ?? null) === null;
export const canAddLicence = (tax) => licenceNumbersOf(tax.numbers ?? []).length < LICENCE_NUMBERS_MAX;
/** Under the numbers, for staff who may change taxes and not the numbers on receipts. */
export const NUMBERS_NOT_YOURS = "Changing the numbers on receipts isn't part of your role. Ask the owner to change them.";
export const LICENCES_FULL = TAX_DETAILS_WORDS.too_many_licences;
export const LICENCE_ABOUT =
  'For a licence or registration your business must show on its receipts. It is printed at the top of every receipt, under your address. This is not a tax and charges nothing. To charge a tax, press Add a tax.';

/** What adding, changing or removing one of those sends, or what is wrong with it. `number`: the one changed, null to add
 *  one; `next`: what was typed, null to take it off. */
export function licencePatch(held, country, rates, number, next) {
  if (number === null) return send(held, country, rates, [...held.numbers, { kind: 'other', label: next.label, value: next.value, taxRateId: null }], held.registeredName);
  const at = held.numbers.findIndex((n) => n.kind === number.kind && n.label === number.label && n.value === number.value && (n.taxRateId ?? null) === (number.taxRateId ?? null));
  if (at === -1) return { body: null, problem: TAX_NUMBERS_MOVED_ON };
  const numbers = next === null ? held.numbers.filter((_, i) => i !== at) : held.numbers.map((n, i) => (i === at ? { ...n, ...next } : n));
  return send(held, country, rates, numbers, held.registeredName);
}

// ── On a receipt that charged tax and shows no number ─────────────────────────

/** The number this business's receipts should show and don't, for whoever may add it: its kind, the line that says so
 *  and the button. Null for a business that has it, a country that asks for none, and anybody who may not change it
 *  (`taxDetails` is sent only to whoever may). */
export function missingTaxNumber(org) {
  const details = org?.taxDetails ?? null;
  if (details === null) return null;
  const kind = taxNumberAskedIn(org.country);
  // A business that has said it is not registered for GST is asked for no GSTIN.
  if (kind === 'gstin' && (org.gstRegistration ?? null) === 'not_registered') return null;
  if (kind === null || (details ?? NO_TAX_DETAILS).numbers.some((n) => oneOf(n.kind) === oneOf(kind))) return null;
  const name = taxNumberInSentence(kind);
  return { kind, name, line: `Your ${name} isn't on your receipts yet.`, button: `Add your ${name}` };
}

/** India: said under that line once a GSTIN is saved from a receipt by a business that has not answered about GST. Its
 *  papers stay receipts until it does, so the screen says so, with the button that opens the question. */
export const GST_STILL_TO_ANSWER = 'One thing left: say whether your business is registered for GST, so your customers get a tax invoice.';
export const asksGstAfterNumber = (org, kind) => kind === 'gstin' && asksGstRegistration(org?.country) && (org?.gstRegistration ?? null) === null;

/** What is said once it is saved from a receipt given before it. */
export const taxNumberSavedLine = (name) => `Saved. Your receipts show your ${name} from now on. This one was given before, so it stays as it was.`;
