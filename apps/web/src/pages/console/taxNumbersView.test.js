import { describe, expect, it } from 'vitest';
import { LICENCE_NUMBERS_MAX, SUPPORTED_COUNTRIES, TAX_DETAILS_WORDS, TAX_NUMBERS_MOVED_ON, numberOfTax, ownNumberOf } from '@app/shared';
import { gymDetailsDraft, gymDetailsPatch } from './gymDetailsView';
import {
  COMPOSITION_WITH_TAXES,
  GST_REGISTRATION_ASK,
  GST_STILL_TO_ANSWER,
  asksGstAfterNumber,
  orgTaxDetails,
  withGstRegistration,
  asksGstRegistration,
  canAddLicence,
  gstAnswerOf,
  gstRegistrationChoices,
  gstRegistrationOf,
  gstRegistrationStart,
  gstRegistrationLine,
  heldDetails,
  isLicenceNumber,
  licencePatch,
  missingTaxNumber,
  noTaxNumbers,
  numberRemovedWith,
  ownNumberHint,
  ownNumberLine,
  ownNumberMissing,
  ownNumberPatch,
  rateNumberBody,
  rateNumberHint,
  rateNumberLabel,
  rateNumberLine,
  rateNumberNote,
  rateNumberProblem,
  rateNumberShown,
  withNameTyped,
  withNumberTyped,
} from './taxNumbersView';

// THE NUMBERS ON A BUSINESS'S RECEIPTS, IN THE TAXES BOX (ROADMAP 30a-i; Kd, 2026-12-26): the business's own tax number,
// each tax's number and its licence numbers. The box is the same on Sell and on Memberships, and shows every number a
// receipt does.

const rate = (name, pcm = 5000) => ({ id: `id-${name}`, name, pcm });
const num = (kind, value, over = {}) => ({ kind, label: null, value, taxRateId: null, ...over });
const own = (name, value) => num('other', value, { label: `${name} number`, taxRateId: `id-${name}` });
const licence = (label, value) => num('other', value, { label });
const GST = num('gst_hst', '123456789 RT0001');
const GSTIN = num('gstin', '27AAACI4798L3ZW');
const LICENSE = licence('Business license', '4411');
const org = (country, numbers = []) => ({ id: 'g1', country, taxDetails: { registeredName: null, numbers } });
const form = (over) => ({ id: null, name: '', rate: '', number: null, ...over });

describe("the business's own tax number, at the top of every receipt", () => {
  it('is called by its country\'s name, with or without a tax', () => {
    const names = Object.fromEntries(SUPPORTED_COUNTRIES.map((c) => [c, ownNumberLine({ rates: [], numbers: [] }, c).name]));
    expect(names).toEqual({ US: 'Tax ID', CA: 'GST/HST number', GB: 'VAT number', IE: 'VAT number', FR: 'VAT number', ES: 'NIF', AU: 'ABN', JP: 'Registration number', IN: 'GSTIN' });
    expect(ownNumberLine({ rates: [], numbers: [LICENSE, GSTIN] }, 'IN')).toEqual({ name: 'GSTIN', value: '27AAACI4798L3ZW' });
    expect(ownNumberLine({ rates: [rate('CGST')], numbers: [GSTIN] }, 'IN').value).toBe('27AAACI4798L3ZW');
    // A licence number, a tax's own and Quebec's second number are never taken for it.
    expect(ownNumberLine({ rates: [rate('Cess')], numbers: [LICENSE, own('Cess', 'C-9'), num('qst', '9')] }, 'IN').value).toBeNull();
    expect(ownNumberLine({ rates: [] }, null)).toEqual({ name: null, value: null });
  });

  it('with none yet: whether receipts need one, and never needed in the United States', () => {
    expect(ownNumberMissing('IN')).toEqual({ title: 'GSTIN: not added', line: 'Receipts that charge GST should show your GSTIN.', button: 'Add your GSTIN' });
    expect(ownNumberMissing('CA').line).toBe('Receipts that charge GST should show your GST/HST number.');
    expect(ownNumberMissing('JP')).toMatchObject({ line: 'Receipts that charge Consumption tax should show your registration number.', button: 'Add your registration number' });
    expect(ownNumberMissing('US')).toEqual({ title: 'Tax ID: not added', line: "Add it if your receipts should show your Tax ID.", button: 'Add a Tax ID' });
    expect(ownNumberMissing(null)).toBeNull();
    expect(ownNumberHint('US')).toContain('Never a Social Security number.');
    expect(ownNumberHint('IN')).toContain('GST certificate');
  });

  it('saved by itself: every number, the registered name and what the page was showing are sent', () => {
    const held = { registeredName: null, numbers: [LICENSE, own('Cess', 'C-9')] };
    const rates = [rate('Cess')];
    const sent = ownNumberPatch(held, 'IN', rates, { number: ' 27aaaci4798l3zw ', registeredName: ' Shakti Fitness Private Limited ', gstRegistration: 'registered' });
    expect(sent).toEqual({ body: { registeredName: 'Shakti Fitness Private Limited', numbers: [GSTIN, LICENSE, own('Cess', 'C-9')], gstRegistration: 'registered', was: held }, problem: null });
    // Changed, it keeps its place; emptied, it is taken off and nothing else is.
    const has = { registeredName: 'Shakti Fitness Private Limited', numbers: [LICENSE, GSTIN, own('Cess', 'C-9')] };
    expect(ownNumberPatch(has, 'IN', rates, { number: '18AAECS4821K1Z5', registeredName: '', gstRegistration: 'composition' }).body).toEqual({ registeredName: null, numbers: [LICENSE, num('gstin', '18AAECS4821K1Z5'), own('Cess', 'C-9')], gstRegistration: 'composition', was: has });
    expect(ownNumberPatch(has, 'IN', rates, { number: '  ', registeredName: 'Shakti Fitness Private Limited', gstRegistration: 'not_registered' }).body.numbers).toEqual([LICENSE, own('Cess', 'C-9')]);
  });

  it('a wrong one is refused in the server\'s words, before anything is sent', () => {
    const none = { registeredName: null, numbers: [] };
    expect(ownNumberPatch(none, 'IN', [], { number: '27AAACI4798L3ZX', registeredName: '', gstRegistration: 'registered' })).toEqual({ body: null, problem: TAX_DETAILS_WORDS.gstin_wrong });
    expect(ownNumberPatch(none, 'US', [], { number: '078-05-1120', registeredName: '' }).problem).toBe(TAX_DETAILS_WORDS.social_security);
    expect(ownNumberPatch(none, 'US', [], { number: '123456789', registeredName: '' }).problem).toBe(TAX_DETAILS_WORDS.nine_digits);
    expect(ownNumberPatch(none, 'US', [], { number: '74-1234567', registeredName: '' }).body).toEqual({ registeredName: null, numbers: [num('us_tax_id', '74-1234567')], gstRegistration: null, was: none });
  });

  it('what the page holds is the numbers the box last read, and nothing for whoever may not change them', () => {
    const tax = { rates: [], numbers: [GSTIN] };
    expect(heldDetails(tax, { registeredName: 'A Ltd', numbers: [] })).toEqual({ registeredName: 'A Ltd', numbers: [GSTIN], gstRegistration: null });
    expect(heldDetails(tax, { registeredName: null, numbers: [], gstRegistration: 'composition' }).gstRegistration).toBe('composition');
    expect(heldDetails(tax, null)).toBeNull();
    expect(heldDetails(tax, undefined)).toBeNull();
  });
});

describe('licence numbers, under it', () => {
  const HST = rate('HST', 13000);
  const FEE = rate('Bottle fee');

  it('with the own number and the taxes, every number a receipt shows is on the page', () => {
    const plain = licence('KNLKNLKN', '789789');
    const numbers = [GST, plain, own(FEE.name, '555'), licence('TEST', '1')];
    const tax = { rates: [HST, FEE], numbers };
    expect(noTaxNumbers(tax, 'CA')).toEqual([plain, licence('TEST', '1')]);
    const shown = [ownNumberOf(numbers, 'CA'), ...tax.rates.map((r) => numberOfTax(numbers, 'CA', r)), ...noTaxNumbers(tax, 'CA')];
    for (const n of numbers) expect(shown).toContain(n);
    // The business's own number is its own line, never one of these, with a tax or without.
    expect(noTaxNumbers({ rates: [], numbers: [GST, plain] }, 'CA')).toEqual([plain]);
    expect(noTaxNumbers({ rates: [HST] }, 'CA')).toEqual([]);
    // A second registration's number no tax uses is listed too, and is said not to be a licence.
    expect(noTaxNumbers({ rates: [], numbers: [num('qst', '9')] }, 'CA').map(isLicenceNumber)).toEqual([false]);
    expect(isLicenceNumber(plain)).toBe(true);
    expect(isLicenceNumber(own('Cess', '1'))).toBe(false);
  });

  it('a licence number named like a tax stays a licence number, and the tax has no number of it', () => {
    const tax = { rates: [rate('City tax')], numbers: [licence('City tax', '7'), licence('City tax number', '8')] };
    expect(rateNumberLine(tax, 'US', tax.rates[0])).toBeNull();
    expect(noTaxNumbers(tax, 'US')).toEqual(tax.numbers);
  });

  it('adding, changing or removing one sends every number, the registered name and what they were; one gone meanwhile is said', () => {
    const plain = licence('KNLKNLKN', '789789');
    const held = { registeredName: 'Harbour Inc.', numbers: [GST, plain] };
    const patch = (number, next) => licencePatch(held, 'CA', [HST], number, next);
    expect(patch(null, { label: ' FSSAI Licence No. ', value: ' 10019011001234 ' })).toEqual({ body: { registeredName: 'Harbour Inc.', numbers: [GST, plain, licence('FSSAI Licence No.', '10019011001234')], gstRegistration: null, was: held }, problem: null });
    expect(patch(plain, { label: 'License', value: ' 42 ' })).toEqual({ body: { registeredName: 'Harbour Inc.', numbers: [GST, licence('License', '42')], gstRegistration: null, was: held }, problem: null });
    expect(patch(plain, null)).toEqual({ body: { registeredName: 'Harbour Inc.', numbers: [GST], gstRegistration: null, was: held }, problem: null });
    expect(patch(plain, { label: ' ', value: '1' })).toEqual({ body: null, problem: TAX_DETAILS_WORDS.label_missing });
    expect(patch(null, { label: 'Licence', value: '' })).toEqual({ body: null, problem: TAX_DETAILS_WORDS.number_missing });
    expect(patch(licence('Gone', '1'), null)).toEqual({ body: null, problem: TAX_NUMBERS_MOVED_ON });
  });

  it('a tax number is never added as a licence, and a Social Security number never at all', () => {
    const none = { registeredName: null, numbers: [] };
    for (const label of ['GSTIN', 'GST number', 'gst']) expect([label, licencePatch(none, 'IN', [], null, { label, value: '27AAACI4798L3ZX' }).problem]).toEqual([label, TAX_DETAILS_WORDS.label_is_tax_number]);
    expect(licencePatch(none, 'US', [], null, { label: 'SSN', value: '12-3456789' }).problem).toBe(TAX_DETAILS_WORDS.social_security);
    expect(licencePatch(none, 'US', [], null, { label: 'Business license', value: '078-05-1120' }).problem).toBe(TAX_DETAILS_WORDS.social_security);
  });

  it(`there are ${String(LICENCE_NUMBERS_MAX)} at most`, () => {
    const many = (n) => Array.from({ length: n }, (_, i) => licence('Licence', `L${String(i)}`));
    expect(canAddLicence({ rates: [], numbers: [GST, ...many(LICENCE_NUMBERS_MAX - 1)] })).toBe(true);
    expect(canAddLicence({ rates: [], numbers: many(LICENCE_NUMBERS_MAX) })).toBe(false);
    const held = { registeredName: null, numbers: many(LICENCE_NUMBERS_MAX) };
    expect(licencePatch(held, 'CA', [], null, { label: 'One more', value: '9' }).problem).toBe(TAX_DETAILS_WORDS.too_many_licences);
  });
});

describe("a tax's row and its form", () => {
  const HST = rate('HST', 13000);
  const FEE = rate('Bottle fee');
  const tax = { rates: [HST, FEE], numbers: [GST, own('Bottle fee', '555')], canNumber: true };

  it("every tax's row has its number: the business's own where it shares it, else its own", () => {
    expect(rateNumberLine(tax, 'CA', HST)).toBe('GST/HST number 123456789 RT0001');
    expect(rateNumberLine(tax, 'CA', FEE)).toBe('Bottle fee number 555');
    expect(rateNumberLine({ ...tax, numbers: [GST] }, 'CA', FEE)).toBeNull();
    expect(rateNumberLine({ rates: [HST] }, 'CA', HST)).toBeNull();
    const india = { rates: [rate('CGST'), rate('SGST')], numbers: [GSTIN] };
    expect(india.rates.map((r) => rateNumberLine(india, 'IN', r))).toEqual(['GSTIN 27AAACI4798L3ZW', 'GSTIN 27AAACI4798L3ZW']);
  });

  it('the number box is called by what it is once the name is typed', () => {
    const called = (country, name) => rateNumberLabel(country, form({ name }));
    expect([called('IN', 'CGST'), called('IN', 'SGST'), called('IN', 'GST 18'), called('CA', 'HST'), called('US', 'Sales tax'), called('AU', 'GST'), called('GB', 'VAT')]).toEqual(['GSTIN', 'GSTIN', 'GSTIN', 'GST/HST number', 'Tax ID', 'ABN', 'VAT number']);
    expect([called('CA', 'QST'), called('CA', 'qst')]).toEqual(['QST number', 'QST number']);
    for (const [country, name] of [['IN', ''], ['IN', 'Cess'], ['CA', 'Levy'], ['US', 'City tax'], [null, 'GST']]) expect([country, name, called(country, name)]).toEqual([country, name, 'Tax number']);
  });

  it('the form shows the number a tax has, one another tax already gave, and what was typed over it', () => {
    expect(rateNumberShown(tax, 'CA', form({ id: FEE.id, name: 'Bottle fee' }))).toBe('555');
    // Renamed in the box, it is still its number.
    expect(rateNumberShown(tax, 'CA', form({ id: FEE.id, name: 'Can fee' }))).toBe('555');
    const india = { rates: [rate('CGST', 2500)], numbers: [GSTIN], canNumber: true };
    expect(rateNumberShown(india, 'IN', form({ name: 'SGST' }))).toBe('27AAACI4798L3ZW');
    expect(rateNumberHint(india, 'IN', form({ name: 'SGST' }))).toBe('Your business has one GSTIN, shown at the top of every receipt. CGST 2.5% uses the same one.');
    // The business's own number is there before any tax: the first tax that shares it shows it.
    expect(rateNumberShown({ rates: [], numbers: [GSTIN] }, 'IN', form({ name: 'CGST' }))).toBe('27AAACI4798L3ZW');
    expect(rateNumberShown(india, 'IN', form({ name: 'Cess' }))).toBe('');
    expect(rateNumberShown(india, 'IN', form({ name: 'SGST', number: '' }))).toBe('');
    // Renamed away from the business's registration, it does not take that number with it.
    expect(rateNumberShown(india, 'IN', form({ id: india.rates[0].id, name: 'City tax' }))).toBe('');
    expect(rateNumberShown(tax, 'CA', form())).toBe('');
    expect(rateNumberHint(tax, 'CA', form())).toBe('Shown on your receipts from the day you save.');
    expect(rateNumberHint({ rates: [], numbers: [] }, 'US', form({ name: 'Sales tax', number: '94-2404110' }))).toBe('Your business has one Tax ID, shown at the top of every receipt. Never a Social Security number.');
    expect(rateNumberHint({ rates: [], numbers: [] }, 'US', form({ name: 'City tax', number: 'CT-1' }))).toBe('Your receipts call it "City tax number". Never a Social Security number.');
  });

  it("an empty number box says whether receipts need it, and that the tax can be saved without", () => {
    const none = { rates: [], numbers: [], canNumber: true };
    const said = (country, name) => rateNumberHint(none, country, form({ name }));
    expect(said('IN', 'CGST')).toBe('Your business has one GSTIN, shown at the top of every receipt. No number yet? Save without it and add it later.');
    expect(said('CA', 'HST')).toBe('Your business has one GST/HST number, shown at the top of every receipt. No number yet? Save without it and add it later.');
    expect(said('CA', 'QST')).toBe('Receipts that charge this tax should show it. No number yet? Save without it and add it later.');
    for (const [country, name] of [['IN', 'Cess'], ['CA', 'kjgkjhk'], ['CA', 'PST'], ['GB', 'Levy']]) expect([country, name, said(country, name)]).toEqual([country, name, 'Leave it empty if this tax has no number.']);
    expect(said('US', 'City tax')).toBe('Leave it empty if this tax has no number. Never a Social Security number.');
    for (const c of SUPPORTED_COUNTRIES) for (const name of ['Sales tax', 'GST', 'VAT', 'CGST', 'IVA', 'Consumption tax', 'Levy']) expect(said(c, name), `${c} ${name}`).not.toMatch(/optional/i);
  });

  it('a wrong number is said while it is typed, and only what was typed is judged', () => {
    const empty = { rates: [], numbers: [], canNumber: true };
    expect(rateNumberProblem(empty, 'US', form({ name: 'Sales tax', number: '078-05-1120' }))).toBe(TAX_DETAILS_WORDS.social_security);
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '27AAACI4798L3ZX' }))).toBe(TAX_DETAILS_WORDS.gstin_wrong);
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '27AAACI4798L3ZW' }))).toBeNull();
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '' }))).toBeNull();
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST' }))).toBeNull();
  });

  it("removing a tax names its own number that goes with it, and never the business's own, which stays", () => {
    expect(numberRemovedWith(tax, 'CA', FEE)).toBe('Bottle fee number 555');
    expect(numberRemovedWith(tax, 'CA', HST)).toBeNull();
    const india = { rates: [rate('CGST'), rate('SGST')], numbers: [GSTIN] };
    expect(numberRemovedWith(india, 'IN', india.rates[0])).toBeNull();
    expect(numberRemovedWith({ ...india, rates: [india.rates[0]] }, 'IN', india.rates[0])).toBeNull();
    // Quebec's second number goes with its last tax.
    const quebec = { rates: [rate('GST'), rate('QST')], numbers: [GST, num('qst', '1234567890 TQ0001')] };
    expect(numberRemovedWith(quebec, 'CA', quebec.rates[1])).toBe('QST number 1234567890 TQ0001');
    expect(numberRemovedWith({ rates: [FEE] }, 'CA', FEE)).toBeNull();
  });
});

describe("what a tax's form sends and says (round one)", () => {
  const gstin = num('gstin', '27AAACI4798L3ZW');
  const india = { rates: [rate('CGST', 2500), rate('Cess', 1000)], numbers: [gstin, own('Cess', '555')] };
  const draft = (name, number, id = `id-${name}`) => ({ id, name, rate: '2.5', number });
  const body = (number) => ({ name: 'x', pcm: 2500, ...(number === undefined ? {} : { number }) });

  it("the business's own number emptied in a tax's form is not sent: a tax never takes it off", () => {
    expect(rateNumberBody(india, 'IN', draft('CGST', ''), body(''))).toEqual(body());
    expect(rateNumberHint(india, 'IN', draft('CGST', ''))).toBe('Your business has one GSTIN, shown at the top of every receipt. Your GSTIN stays on your receipts. To remove it, press Edit beside it under "Shown on every receipt".');
    // With no number yet, the form says it can be saved without.
    const none = { rates: [rate('CGST', 2500)], numbers: [] };
    expect(rateNumberHint(none, 'IN', draft('CGST', null))).toBe('Your business has one GSTIN, shown at the top of every receipt. No number yet? Save without it and add it later.');
    expect(rateNumberBody(none, 'IN', draft('CGST', '27AAACI4798L3ZW'), body('27AAACI4798L3ZW'))).toEqual({ ...body('27AAACI4798L3ZW'), numberWas: null });
  });

  it('a number typed is sent with the one the form opened with, and one never touched is not sent', () => {
    expect(rateNumberBody(india, 'IN', draft('CGST', '29AAACI4798L3ZU'), body('29AAACI4798L3ZU'))).toEqual({ ...body('29AAACI4798L3ZU'), numberWas: '27AAACI4798L3ZW' });
    expect(rateNumberBody(india, 'IN', draft('Cess', ''), body(''))).toEqual({ ...body(''), numberWas: '555' });
    expect(rateNumberBody(india, 'IN', draft('Cess', null), body())).toEqual(body());
  });

  it('a tax renamed to one that shows the business\'s number is told its own comes off', () => {
    expect(rateNumberHint(india, 'IN', draft('SGST', null, 'id-Cess'))).toBe(
      'Your business has one GSTIN, shown at the top of every receipt. CGST 2.5% uses the same one. Cess number 555 comes off your receipts when you save, as SGST shows your GSTIN.',
    );
    expect(rateNumberHint(india, 'IN', draft('Cess', null))).not.toMatch(/comes off/);
  });

  it('the form keeps the number it opened with, and a new name that makes the box another number starts from that one', () => {
    const typed = withNumberTyped(india, 'IN', draft('Levy', null, null), '555');
    expect(typed).toMatchObject({ number: '555', numberWas: '' });
    // Typing more keeps what it opened with, whatever the page reads meanwhile.
    expect(withNumberTyped({ ...india, numbers: [] }, 'IN', typed, '5556').numberWas).toBe('');
    // Renamed to a tax that shows the business's GSTIN, it is judged against the GSTIN.
    expect(withNameTyped(india, 'IN', typed, 'IGST')).toMatchObject({ name: 'IGST', number: '555', numberWas: '27AAACI4798L3ZW' });
    expect(withNameTyped(india, 'IN', typed, 'Levy 2')).toMatchObject({ name: 'Levy 2', numberWas: '' });
    expect(rateNumberBody(india, 'IN', typed, body('555'))).toEqual({ ...body('555'), numberWas: null });
  });

  it('what is said after only the number changed: removed, saved, or nothing new', () => {
    expect(rateNumberNote('Cess number 555', null)).toBe("Cess number 555 removed. New receipts won't show it. Receipts you've already given keep it.");
    expect(rateNumberNote(null, 'Cess number 555')).toBe("Saved. New receipts show it. Receipts you've already given don't change.");
    expect(rateNumberNote('GSTIN 27AAACI4798L3ZW', 'GSTIN 27AAACI4798L3ZW')).toBe('Saved.');
  });
});

describe('a number a receipt is missing', () => {
  it("is asked for by its country's name, only of whoever may add it, and never in the United States", () => {
    expect(missingTaxNumber(org('CA'))).toEqual({ kind: 'gst_hst', name: 'GST/HST number', line: "Your GST/HST number isn't on your receipts yet.", button: 'Add your GST/HST number' });
    expect(missingTaxNumber(org('IN')).button).toBe('Add your GSTIN');
    expect(missingTaxNumber(org('JP')).button).toBe('Add your registration number');
    expect(missingTaxNumber(org('US'))).toBeNull();
    expect(missingTaxNumber(org(null))).toBeNull();
    expect(missingTaxNumber(org('CA', [GST]))).toBeNull();
    // A licence number does not stand in for it; Spain's VAT number does for its NIF.
    expect(missingTaxNumber(org('CA', [LICENSE])).kind).toBe('gst_hst');
    expect(missingTaxNumber(org('ES', [num('vat', 'ESB12345674')]))).toBeNull();
    // Staff who may not change it are sent none of it, and are asked for nothing.
    expect(missingTaxNumber({ ...org('CA'), taxDetails: null })).toBeNull();
    expect(missingTaxNumber(undefined)).toBeNull();
  });
});

describe('Settings has nothing about tax', () => {
  it("the details form neither holds nor sends a tax number", () => {
    const gym = { id: 'g1', name: 'Iron House', orgType: 'gym', city: 'Toronto', country: 'CA', timezone: 'America/Toronto', postalAddress: null, billingMobile: null, taxDetails: { registeredName: 'Iron House Inc.', numbers: [GST] } };
    const draft = gymDetailsDraft(gym);
    expect(Object.keys(draft)).not.toContain('tax');
    expect(gymDetailsPatch({ ...draft, city: 'Ottawa' }, gym)).toEqual({ city: 'Ottawa' });
  });
});

describe("India: how the business is registered for GST (30a-ii)", () => {
  const none = { registeredName: null, numbers: [], gstRegistration: null };
  const has = { registeredName: null, numbers: [GSTIN], gstRegistration: 'registered' };
  const typed = (over) => ({ number: '', registeredName: '', ...over });

  it('is asked in India alone, as Yes or No, with one tick for the composition scheme', () => {
    expect(SUPPORTED_COUNTRIES.filter((c) => asksGstRegistration(c))).toEqual(['IN']);
    expect(asksGstRegistration(null)).toBe(false);
    expect(gstRegistrationChoices()).toEqual([
      { value: 'yes', name: 'Yes', line: 'You have a GSTIN. Your customers get a tax invoice.' },
      { value: 'no', name: 'No', line: 'Your customers get a receipt.' },
    ]);
    // The answer and the tick are one of the three a business is saved with, and back.
    expect([gstRegistrationOf('yes', false), gstRegistrationOf('yes', true), gstRegistrationOf('no', true), gstRegistrationOf(null, false)]).toEqual(['registered', 'composition', 'not_registered', null]);
    expect(['registered', 'composition', 'not_registered', null].map(gstAnswerOf)).toEqual(['yes', 'yes', 'no', null]);
    // A business that already has its GSTIN starts on Yes; one with neither is asked.
    expect(gstRegistrationStart(null, '27AAACI4798L3ZW')).toBe('registered');
    expect(gstRegistrationStart(null, null)).toBeNull();
    expect(gstRegistrationStart('composition', '27AAACI4798L3ZW')).toBe('composition');
    expect(gstRegistrationStart('not_registered', null)).toBe('not_registered');
  });

  it('the form is not saved with none picked, nor with a pick that does not fit the GSTIN', () => {
    expect(ownNumberPatch(none, 'IN', [], typed({ number: '27AAACI4798L3ZW' }))).toEqual({ body: null, problem: GST_REGISTRATION_ASK });
    expect(ownNumberPatch(none, 'IN', [], typed({ gstRegistration: null, registeredName: 'Shakti Fitness' })).problem).toBe(GST_REGISTRATION_ASK);
    expect(ownNumberPatch(none, 'IN', [], typed({ gstRegistration: 'registered' })).problem).toBe(TAX_DETAILS_WORDS.gstin_needed);
    expect(ownNumberPatch(none, 'IN', [], typed({ gstRegistration: 'composition' })).problem).toBe(TAX_DETAILS_WORDS.gstin_needed);
    expect(ownNumberPatch(none, 'IN', [], typed({ gstRegistration: 'registered', number: '27AAACI4798L3ZW' })).body).toEqual({ registeredName: null, numbers: [GSTIN], gstRegistration: 'registered', was: none });
  });

  it('Not registered sends no GSTIN, whatever is still in its box', () => {
    expect(ownNumberPatch(has, 'IN', [], typed({ gstRegistration: 'not_registered', number: '27AAACI4798L3ZW' })).body).toEqual({ registeredName: null, numbers: [], gstRegistration: 'not_registered', was: has });
    expect(ownNumberPatch(none, 'IN', [], typed({ gstRegistration: 'not_registered' })).body).toMatchObject({ numbers: [], gstRegistration: 'not_registered' });
  });

  it('no other country sends a pick, and a licence number saved in India keeps the one it has', () => {
    expect(ownNumberPatch({ registeredName: null, numbers: [] }, 'CA', [], typed({ number: '123456789 RT0001' })).body.gstRegistration).toBeNull();
    expect(licencePatch(has, 'IN', [], null, { label: 'FSSAI licence', value: '10012011000001' }).body).toMatchObject({ gstRegistration: 'registered', numbers: [GSTIN, licence('FSSAI licence', '10012011000001')] });
  });

  it('under the GSTIN: what was picked and what the papers are, or the button that asks', () => {
    expect(gstRegistrationLine(none, 'IN', [])).toEqual({ pick: null, line: 'Is your business registered for GST? Answer once, so your customers get the right receipt.', button: 'Set up GST', warn: null });
    expect(gstRegistrationLine(has, 'IN', [rate('GST')])).toEqual({ pick: 'registered', line: 'Registered for GST. Your customers get a tax invoice.', button: null, warn: null });
    expect(gstRegistrationLine({ ...has, gstRegistration: 'composition' }, 'IN', []).line).toBe('Registered for GST under the composition scheme. Your customers get a bill of supply.');
    expect(gstRegistrationLine({ ...none, gstRegistration: 'not_registered' }, 'IN', []).line).toBe('Not registered for GST. Your customers get a receipt.');
    expect(gstRegistrationLine({ ...has, gstRegistration: 'composition' }, 'IN', [])).toMatchObject({ pick: 'composition', warn: null });
    expect(gstRegistrationLine({ ...has, gstRegistration: 'composition' }, 'IN', [rate('GST')]).warn).toBe(COMPOSITION_WITH_TAXES);
    expect(gstRegistrationLine(has, 'CA', [])).toBeNull();
    expect(gstRegistrationLine(null, 'IN', [])).toMatchObject({ pick: null, button: 'Set up GST' });
  });

  it("the answer is read beside the tax details, where the server sends it, and staff who may not change them read it too", () => {
    const details = { registeredName: null, numbers: [GSTIN] };
    expect(orgTaxDetails({ taxDetails: details, gstRegistration: 'composition' })).toEqual({ ...details, gstRegistration: 'composition' });
    // None said: the details as they came, the very object, so a page can tell whether the business was read again.
    expect(orgTaxDetails({ taxDetails: details, gstRegistration: null })).toBe(details);
    expect(orgTaxDetails({ taxDetails: details })).toBe(details);
    expect(orgTaxDetails({ taxDetails: null, gstRegistration: 'registered' })).toBeNull();
    expect(withGstRegistration(details, 'registered')).toEqual({ ...details, gstRegistration: 'registered' });
    // A manager without the business's details: the line says the answer, with no button of its own.
    expect(gstRegistrationLine(null, 'IN', [], 'not_registered')).toMatchObject({ pick: 'not_registered', button: null });
    expect(gstRegistrationLine(null, 'IN', [], 'registered').line).toBe('Registered for GST. Your customers get a tax invoice.');
    expect(gstRegistrationLine(null, 'CA', [], 'registered')).toBeNull();
  });

  it('India: a GSTIN typed on a receipt by a business that has not answered leaves the question, said there', () => {
    expect(asksGstAfterNumber({ country: 'IN', gstRegistration: null }, 'gstin')).toBe(true);
    expect(asksGstAfterNumber({ country: 'IN' }, 'gstin')).toBe(true);
    expect(asksGstAfterNumber({ country: 'IN', gstRegistration: 'registered' }, 'gstin')).toBe(false);
    expect(asksGstAfterNumber({ country: 'CA', gstRegistration: null }, 'gst_hst')).toBe(false);
    expect(GST_STILL_TO_ANSWER).toBe('One thing left: say whether your business is registered for GST, so your customers get a tax invoice.');
  });

  it('a business that said it is not registered is asked for no GSTIN on a receipt', () => {
    const india = (gstRegistration) => ({ id: 'g1', country: 'IN', taxDetails: { registeredName: null, numbers: [] }, gstRegistration });
    expect(missingTaxNumber(india(null))).toMatchObject({ kind: 'gstin' });
    expect(missingTaxNumber(india('not_registered'))).toBeNull();
  });
});
