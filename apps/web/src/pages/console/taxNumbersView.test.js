import { describe, expect, it } from 'vitest';
import { SUPPORTED_COUNTRIES, TAX_DETAILS_WORDS, TAX_NUMBERS_MOVED_ON } from '@app/shared';
import { gymDetailsDraft, gymDetailsPatch, gymDetailsProblem, rebaseGymDetails, sameGymDetails } from './gymDetailsView';
import {
  TAX_NUMBERS_HINT,
  addOtherNumber,
  changeOtherNumber,
  missingTaxNumber,
  numberRemovedWith,
  numbersWithNoTax,
  otherNumberPatch,
  rateNumberHint,
  rateNumberLine,
  rateNumberProblem,
  rateNumberShown,
  removeOtherNumber,
  sameTaxDraft,
  taxDraft,
  taxDraftIn,
  taxDraftProblem,
  taxNumbersHint,
  taxPatch,
  taxRows,
  typeTaxNumber,
} from './taxNumbersView';

// A TAX AND ITS NUMBER, ONE THING ON EVERY PAGE (ROADMAP 30a-i; Kd, 2026-12-26). Every tax a business charges has its box in
// Settings and its number on Sell and Memberships, in every country, and the two never differ.

const none = { registeredName: null, numbers: [] };
const rate = (name, pcm = 5000) => ({ id: `id-${name}`, name, pcm });
const num = (kind, value, over = {}) => ({ kind, label: null, value, taxRateId: null, ...over });
const own = (name, value) => num('other', value, { label: `${name} number`, taxRateId: `id-${name}` });
const GST = num('gst_hst', '123456789 RT0001');
const LICENSE = num('other', '4411', { label: 'Business license' });
const org = (country, numbers = [], taxRates = []) => ({ id: 'g1', name: 'Iron House', orgType: 'gym', city: 'Toronto', country, timezone: 'America/Toronto', locale: 'en', currencyDisplay: 'CAD', postalAddress: null, contactPhone: null, contactEmail: null, billingMobile: null, taxDetails: { registeredName: null, numbers }, taxRates });
const shown = (gym, draft = taxDraft(gym)) => taxRows(draft, gym.country, gym.taxRates).map((r) => [r.title, r.name, r.value]);

describe('Settings lists every tax the business charges, each with the box for its number', () => {
  it("before any tax: the country's own number, and none in the United States or an unknown country", () => {
    const names = Object.fromEntries(SUPPORTED_COUNTRIES.map((c) => [c, shown(org(c)).map(([, name]) => name).join()]));
    expect(names).toEqual({ IN: 'GSTIN', US: '', CA: 'GST/HST number', GB: 'VAT number', IE: 'VAT number', FR: 'VAT number', ES: 'NIF', AU: 'ABN', JP: 'Registration number' });
    expect(shown(org(null))).toEqual([]);
    for (const country of SUPPORTED_COUNTRIES) {
      const fresh = org(country);
      expect(gymDetailsPatch(gymDetailsDraft(fresh), fresh), country).toBeNull();
      expect(gymDetailsProblem(gymDetailsDraft(fresh), 'gym', fresh)).toBeNull();
    }
  });

  it("each country's real taxes: one box where they share a number, one each where they don't", () => {
    for (const [country, taxes, rows] of [
      ['US', ['Sales tax', 'City tax', 'gst'], [['Sales tax 5%', 'Tax ID'], ['City tax 5%', 'City tax number'], ['gst 5%', 'gst number']]],
      ['US', ['State sales tax', 'Sales tax'], [['State sales tax 5% and Sales tax 5%', 'Tax ID']]],
      ['IN', ['CGST', 'SGST'], [['CGST 5% and SGST 5%', 'GSTIN']]],
      ['IN', ['Cess', 'IGST'], [['IGST 5%', 'GSTIN'], ['Cess 5%', 'Cess number']]],
      ['CA', ['kjgkjhk', 'HST'], [['HST 5%', 'GST/HST number'], ['kjgkjhk 5%', 'kjgkjhk number']]],
      ['CA', ['GST', 'QST'], [['GST 5%', 'GST/HST number'], ['QST 5%', 'QST number']]],
      ['CA', ['kjgkjhk'], [[null, 'GST/HST number'], ['kjgkjhk 5%', 'kjgkjhk number']]],
      ['ES', ['IVA', 'IGIC'], [['IVA 5%', 'VAT number'], ['IGIC 5%', 'IGIC number']]],
      ['AU', ['GST'], [['GST 5%', 'ABN']]],
      ['JP', ['Consumption tax', 'Consumption tax 8'], [['Consumption tax 5% and Consumption tax 8 5%', 'Registration number']]],
    ]) expect([country, taxes, shown(org(country, [], taxes.map((t) => rate(t)))).map(([title, name]) => [title, name])]).toEqual([country, taxes, rows]);
  });

  it('what is typed for a tax is sent as that tax\'s own, with what the page was showing', () => {
    const gym = org('CA', [GST], [rate('HST'), rate('kjgkjhk')]);
    const draft = taxDraft(gym);
    expect(shown(gym)).toEqual([['HST 5%', 'GST/HST number', '123456789 RT0001'], ['kjgkjhk 5%', 'kjgkjhk number', '']]);
    const typed = typeTaxNumber(draft, 'tax:id-kjgkjhk', '555');
    expect(shown(gym, typed)[1]).toEqual(['kjgkjhk 5%', 'kjgkjhk number', '555']);
    expect(taxPatch(typed, 'CA', gym.taxRates)).toEqual({ registeredName: null, numbers: [GST, own('kjgkjhk', '555')], was: gym.taxDetails });
    // Typed back as it was, or spaced differently, is no change; emptied, it is taken off.
    expect(taxPatch(typeTaxNumber(typed, 'tax:id-kjgkjhk', ''), 'CA', gym.taxRates)).toBeNull();
    expect(sameTaxDraft(draft, typeTaxNumber(typed, 'tax:id-kjgkjhk', ''))).toBe(true);
    expect(taxPatch(typeTaxNumber(draft, 'kind:gst_hst', ' 123456789  RT0001 '), 'CA', gym.taxRates)).toBeNull();
    expect(taxPatch(typeTaxNumber(draft, 'kind:gst_hst', ''), 'CA', gym.taxRates)).toEqual({ ...none, was: gym.taxDetails });
  });

  it('a number that is no tax\'s has a name of its own, and Remove takes only that one', () => {
    const gym = org('CA', [GST, LICENSE], [rate('HST')]);
    const draft = taxDraft(gym);
    expect(draft.others).toEqual([{ id: 1, label: 'Business license', value: '4411' }]);
    const two = changeOtherNumber(addOtherNumber(draft), 2, { label: 'Permit', value: '9' });
    expect(taxPatch(two, 'CA', gym.taxRates).numbers).toEqual([GST, LICENSE, num('other', '9', { label: 'Permit' })]);
    expect(taxPatch(removeOtherNumber(two, 1), 'CA', gym.taxRates).numbers).toEqual([GST, num('other', '9', { label: 'Permit' })]);
    // An empty box is nothing typed.
    expect(taxPatch(addOtherNumber(draft), 'CA', gym.taxRates)).toBeNull();
    expect(sameTaxDraft(draft, addOtherNumber(draft))).toBe(true);
  });

  it('the numbers changed on Sell while Settings is typed in: the boxes nobody touched show the newest, and nothing typed is lost', () => {
    const before = org('CA', [GST, LICENSE], [rate('HST'), rate('Bottle fee')]);
    const now = org('CA', [num('gst_hst', '555555555 RT0002'), own('Bottle fee', '7'), num('other', '1', { label: 'Permit' })], [rate('HST'), rate('Bottle fee')]);
    const last = gymDetailsDraft(before);
    const typing = { ...last, city: 'Ottawa', tax: addOtherNumber(last.tax) };
    const typed = { ...typing, tax: changeOtherNumber(typing.tax, 2, { label: 'Lift certificate', value: '12' }) };
    const after = rebaseGymDetails(typed, last, gymDetailsDraft(now));
    expect(shown(now, after.tax)).toEqual([['HST 5%', 'GST/HST number', '555555555 RT0002'], ['Bottle fee 5%', 'Bottle fee number', '7']]);
    expect(after.tax.others.map((r) => r.label)).toEqual(['Permit', 'Lift certificate']);
    expect(after.city).toBe('Ottawa');
    expect(gymDetailsPatch(after, now).taxDetails.was).toEqual(now.taxDetails);
    // Saved by this page: the answer is what was typed, and nothing is said twice.
    const answered = org('CA', [GST, LICENSE, num('other', '12', { label: 'Lift certificate' })], before.taxRates);
    expect(gymDetailsPatch({ ...rebaseGymDetails(typed, last, gymDetailsDraft(answered)), city: 'Toronto' }, answered)).toBeNull();
  });

  it('another country picked: what was typed for the old one\'s own number waits in the new one\'s box', () => {
    const gym = org('CA');
    const typed = typeTaxNumber(taxDraft(gym), 'kind:gst_hst', '18AABCU9603R1ZM');
    expect(taxRows(taxDraftIn(typed, 'IN'), 'IN', []).map((r) => [r.name, r.value])).toEqual([['GSTIN', '18AABCU9603R1ZM']]);
    expect(taxRows(taxDraftIn(taxDraft(gym), 'US'), 'US', [])).toEqual([]);
  });

  it('a Social Security number stops the Save, for a tax of the country and for one with a name of its own', () => {
    const us = org('US', [], [rate('Sales tax'), rate('lhlkh')]);
    const draft = gymDetailsDraft(us);
    for (const key of ['kind:us_tax_id', 'tax:id-lhlkh']) {
      const typed = { ...draft, tax: typeTaxNumber(draft.tax, key, '078-05-1120') };
      expect(gymDetailsProblem(typed, 'gym', us), key).toBe(TAX_DETAILS_WORDS.social_security);
      // It counts as something typed, so Save is there to say why it is off.
      expect(gymDetailsPatch(typed, us)).not.toBeNull();
      expect(gymDetailsProblem({ ...draft, tax: typeTaxNumber(draft.tax, key, '94-2404110') }, 'gym', us)).toBeNull();
    }
    expect(taxDraftProblem(typeTaxNumber(taxDraft(org('IN')), 'kind:gstin', '27AAACI4798L3ZX'), 'IN')).toBe(TAX_DETAILS_WORDS.gstin_wrong);
  });

  it('nothing is sent for whoever is not sent them, or by an api too old to have them', () => {
    for (const taxDetails of [null, undefined]) {
      const hidden = { ...org('CA'), taxDetails };
      const draft = gymDetailsDraft(hidden);
      expect(gymDetailsPatch({ ...draft, city: 'Ottawa', tax: typeTaxNumber(draft.tax, 'kind:gst_hst', '1') }, hidden)).toEqual({ city: 'Ottawa' });
    }
    const held = org('CA', [GST]);
    expect(sameGymDetails(gymDetailsDraft(held), gymDetailsDraft(held))).toBe(true);
    expect(sameGymDetails(gymDetailsDraft(held), gymDetailsDraft(org('CA')))).toBe(false);
  });
});

describe('Sell and Memberships show and ask for the same number', () => {
  const HST = rate('HST', 13000);
  const FEE = rate('Bottle fee');
  const tax = { rates: [HST, FEE], numbers: [GST, own('Bottle fee', '555')], canNumber: true };
  const form = (over) => ({ id: null, name: '', rate: '', number: null, ...over });

  it("every tax's row has its number, by the rule Settings uses", () => {
    expect(rateNumberLine(tax, 'CA', HST)).toBe('GST/HST number 123456789 RT0001');
    expect(rateNumberLine(tax, 'CA', FEE)).toBe('Bottle fee number 555');
    expect(rateNumberLine({ ...tax, numbers: [GST] }, 'CA', FEE)).toBeNull();
    expect(rateNumberLine({ rates: [HST] }, 'CA', HST)).toBeNull();
    for (const country of SUPPORTED_COUNTRIES) {
      const rates = ['Sales tax', 'GST', 'VAT', 'CGST', 'SGST', 'IVA', 'Consumption tax', 'Levy'].map((n) => rate(n));
      const gym = org(country, [], rates);
      let draft = taxDraft(gym);
      taxRows(draft, country, rates).forEach((r, i) => { draft = typeTaxNumber(draft, r.key, `X${i}`); });
      const boxes = taxRows(draft, country, rates);
      const numbers = Object.entries(draft.values).map(([key, value]) => (key.startsWith('kind:') ? num(key.slice(5), value) : own(key.slice(7), value)));
      for (const r of rates) {
        const box = boxes.find((b) => b.title?.split(/, | and /).includes(`${r.name} 5%`));
        expect([country, r.name, rateNumberLine({ rates, numbers }, country, r)]).toEqual([country, r.name, `${box?.name} ${box?.value}`]);
      }
    }
  });

  it('the form shows the number a tax has, one another tax already gave, and what was typed over it', () => {
    expect(rateNumberShown(tax, 'CA', form({ id: FEE.id, name: 'Bottle fee' }))).toBe('555');
    // Renamed in the box, it is still its number.
    expect(rateNumberShown(tax, 'CA', form({ id: FEE.id, name: 'Can fee' }))).toBe('555');
    const india = { rates: [rate('CGST', 2500)], numbers: [num('gstin', '27AAACI4798L3ZW')], canNumber: true };
    expect(rateNumberShown(india, 'IN', form({ name: 'SGST' }))).toBe('27AAACI4798L3ZW');
    expect(rateNumberHint(india, 'IN', form({ name: 'SGST' }))).toBe('Your receipts call it "GSTIN". CGST 2.5% uses the same number.');
    expect(rateNumberShown(india, 'IN', form({ name: 'Cess' }))).toBe('');
    expect(rateNumberShown(india, 'IN', form({ name: 'SGST', number: '' }))).toBe('');
    expect(rateNumberShown(tax, 'CA', form())).toBe('');
    expect(rateNumberHint(tax, 'CA', form())).toBe('Shown on your receipts from the day you save.');
    expect(rateNumberHint({ rates: [], numbers: [] }, 'US', form({ name: 'Sales tax', number: '94-2404110' }))).toBe('Your receipts call it "Tax ID". Never a Social Security number.');
  });

  it('an empty number box says whether receipts need it: the country\'s own do, a tax of the business\'s own and the United States do not', () => {
    const none = { rates: [], numbers: [], canNumber: true };
    const NEEDED = 'Receipts that charge this tax should show it. No number yet? Save without it and add it later.';
    const said = (country, name) => rateNumberHint(none, country, form({ name }));
    for (const [country, name] of [['IN', 'CGST'], ['IN', 'IGST'], ['CA', 'HST'], ['CA', 'GST'], ['CA', 'QST'], ['GB', 'VAT'], ['IE', 'VAT'], ['FR', 'VAT'], ['ES', 'IVA'], ['AU', 'GST'], ['JP', 'Consumption tax']]) expect([country, name, said(country, name)]).toEqual([country, name, NEEDED]);
    for (const [country, name] of [['IN', 'Cess'], ['CA', 'kjgkjhk'], ['CA', 'PST'], ['GB', 'Levy']]) expect([country, name, said(country, name)]).toEqual([country, name, 'Leave it empty if this tax has no number.']);
    for (const name of ['Sales tax', 'gst', 'City tax']) expect([name, said('US', name)]).toEqual([name, 'Leave it empty if this tax has no number. Never a Social Security number.']);
  });

  it('with the taxes, every number a receipt shows is on the page: one no tax has is listed after them', () => {
    const plain = num('other', '789789', { label: 'KNLKNLKN' });
    const numbers = [num('gst_hst', '123456789 RT0001'), plain, own(FEE.name, '555')];
    expect(numbersWithNoTax({ rates: [HST, FEE], numbers }, 'CA')).toEqual([plain]);
    // Before there is a tax it goes with, the country's own is one of them.
    expect(numbersWithNoTax({ rates: [], numbers: [numbers[0]] }, 'CA')).toEqual([numbers[0]]);
    expect(numbersWithNoTax({ rates: [HST] }, 'CA')).toEqual([]);
  });

  it('changing or removing one sends every number, the registered name and what they were; one gone meanwhile is said', () => {
    const plain = num('other', '789789', { label: 'KNLKNLKN' });
    const held = { registeredName: 'Harbour Inc.', numbers: [num('gst_hst', '123456789 RT0001'), plain] };
    const patch = (number, next) => otherNumberPatch(held, 'CA', [HST], number, next);
    expect(patch(plain, { label: 'License', value: ' 42 ' })).toEqual({ body: { registeredName: 'Harbour Inc.', numbers: [held.numbers[0], num('other', '42', { label: 'License' })], was: held }, problem: null });
    expect(patch(plain, null)).toEqual({ body: { registeredName: 'Harbour Inc.', numbers: [held.numbers[0]], was: held }, problem: null });
    expect(patch(plain, { label: ' ', value: '1' })).toEqual({ body: null, problem: TAX_DETAILS_WORDS.label_missing });
    expect(patch(num('other', '1', { label: 'Gone' }), null)).toEqual({ body: null, problem: TAX_NUMBERS_MOVED_ON });
  });

  it('a wrong number is said while it is typed, and only what was typed is judged', () => {
    const empty = { rates: [], numbers: [], canNumber: true };
    expect(rateNumberProblem(empty, 'US', form({ name: 'Sales tax', number: '078-05-1120' }))).toBe(TAX_DETAILS_WORDS.social_security);
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '27AAACI4798L3ZX' }))).toBe(TAX_DETAILS_WORDS.gstin_wrong);
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '27AAACI4798L3ZW' }))).toBeNull();
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST', number: '' }))).toBeNull();
    expect(rateNumberProblem(empty, 'IN', form({ name: 'CGST' }))).toBeNull();
  });

  it('removing a tax names the number that goes with it, and none while another tax still uses it', () => {
    expect(numberRemovedWith(tax, 'CA', FEE)).toBe('Bottle fee number 555');
    expect(numberRemovedWith(tax, 'CA', HST)).toBe('GST/HST number 123456789 RT0001');
    const india = { rates: [rate('CGST'), rate('SGST')], numbers: [num('gstin', '27AAACI4798L3ZW')] };
    expect(numberRemovedWith(india, 'IN', india.rates[0])).toBeNull();
    expect(numberRemovedWith({ ...india, rates: [india.rates[0]] }, 'IN', india.rates[0])).toBe('GSTIN 27AAACI4798L3ZW');
    expect(numberRemovedWith({ rates: [FEE] }, 'CA', FEE)).toBeNull();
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
    // A number that is not the country's own does not stand in for it; Spain's VAT number does for its NIF.
    expect(missingTaxNumber(org('CA', [LICENSE])).kind).toBe('gst_hst');
    expect(missingTaxNumber(org('ES', [num('vat', 'ESB12345674')]))).toBeNull();
    // Staff who may not change it are sent none of it, and are asked for nothing.
    expect(missingTaxNumber({ ...org('CA'), taxDetails: null })).toBeNull();
    expect(missingTaxNumber(undefined)).toBeNull();
  });

  it('the United States is told it is optional, and never to use a Social Security number', () => {
    expect(taxNumbersHint('US')).toContain('Optional');
    expect(taxNumbersHint('US')).toContain('never your Social Security number');
    expect(taxNumbersHint('CA')).toBe(TAX_NUMBERS_HINT);
  });
});
