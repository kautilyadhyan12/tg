import { describe, expect, it } from 'vitest';
import { SUPPORTED_COUNTRIES, TAX_DETAILS_WORDS } from '@app/shared';
import { gymDetailsDraft, gymDetailsPatch, gymDetailsProblem, sameGymDetails } from './gymDetailsView';
import {
  TAX_NUMBERS_HINT,
  addTaxRow,
  canAddTaxRow,
  changeTaxRow,
  isOwnTax,
  missingTaxNumber,
  numberLeft,
  numbersOnReceipts,
  ownTaxLabels,
  pickTaxKind,
  removeTaxRow,
  sameTaxDraft,
  taxDraft,
  taxDraftIn,
  taxDraftProblem,
  taxKindOptions,
  taxKindPicked,
  taxesChargedLine,
  taxNumbersHint,
  taxPatch,
} from './taxNumbersView';

// THE TAX NUMBERS ON A BUSINESS'S RECEIPTS, as Settings and a receipt ask for them (ROADMAP 30a-i): which box opens in
// each country, what is sent, and that nothing is sent, or said to be unsaved, where nothing was typed.

const none = { registeredName: null, numbers: [] };
const org = (country, taxDetails = none) => ({ id: 'g1', name: 'Iron House', orgType: 'gym', city: 'Toronto', country, timezone: 'America/Toronto', locale: 'en', currencyDisplay: 'CAD', postalAddress: null, contactPhone: null, contactEmail: null, billingMobile: null, taxDetails });
const GST = { kind: 'gst_hst', label: null, value: '123456789 RT0001' };

describe('the boxes Settings opens', () => {
  it("a country whose receipts must show a number opens on that number's box; the United States and an unknown one on none", () => {
    const opened = Object.fromEntries(SUPPORTED_COUNTRIES.map((c) => [c, taxDraft(org(c)).rows.map((r) => r.kind).join()]));
    expect(opened).toEqual({ IN: 'gstin', US: '', CA: 'gst_hst', GB: 'vat', IE: 'vat', FR: 'vat', ES: 'nif', AU: 'abn', JP: 'jp_registration' });
    expect(taxDraft(org(null)).rows).toEqual([]);
    expect(taxDraft(undefined)).toEqual({ registeredName: '', rows: [] });
  });

  it('a business that has some opens on them; an empty box is nothing typed, so nothing is unsaved', () => {
    const held = org('CA', { registeredName: 'Iron House Inc.', numbers: [GST, { kind: 'other', label: 'Licence', value: '44' }] });
    const draft = taxDraft(held);
    expect(draft).toEqual({ registeredName: 'Iron House Inc.', rows: [{ id: 1, kind: 'gst_hst', label: '', value: '123456789 RT0001' }, { id: 2, kind: 'other', label: 'Licence', value: '44' }] });
    expect(taxPatch(draft, 'CA', held)).toBeNull();
    for (const country of SUPPORTED_COUNTRIES) {
      const fresh = org(country);
      expect(gymDetailsPatch(gymDetailsDraft(fresh), fresh), country).toBeNull();
      expect(gymDetailsProblem(gymDetailsDraft(fresh), 'gym', fresh)).toBeNull();
    }
  });

  it('three at most, each new one a kind not used yet; Remove takes only its own', () => {
    let draft = addTaxRow(taxDraft(org('CA')), 'CA');
    draft = addTaxRow(draft, 'CA');
    expect(draft.rows.map((r) => [r.id, r.kind])).toEqual([[1, 'gst_hst'], [2, 'qst'], [3, 'pst']]);
    expect(canAddTaxRow(draft)).toBe(false);
    draft = removeTaxRow(draft, 2);
    expect(addTaxRow(draft, 'CA').rows.map((r) => [r.id, r.kind])).toEqual([[1, 'gst_hst'], [3, 'pst'], [4, 'qst']]);
    // The last kind left is one the business names itself.
    expect(addTaxRow(addTaxRow(addTaxRow({ registeredName: '', rows: [] }, 'GB'), 'GB'), 'GB').rows.map((r) => r.kind)).toEqual(['vat', 'other', 'other']);
  });

  it("another country picked: an empty box asks for its number, and what was typed stays to be put right", () => {
    expect(taxDraftIn(taxDraft(org('CA')), 'GB').rows.map((r) => r.kind)).toEqual(['vat']);
    expect(taxDraftIn(taxDraft(org('CA')), 'US').rows).toEqual([]);
    expect(taxDraftIn(taxDraft(org('US')), 'IN').rows.map((r) => r.kind)).toEqual(['gstin']);
    const typed = changeTaxRow(taxDraft(org('CA')), 1, { value: '123456789 RT0001' });
    const moved = taxDraftIn(typed, 'GB');
    expect(moved.rows).toEqual(typed.rows);
    expect(taxDraftProblem(moved, 'GB', org('CA'))).toBe(TAX_DETAILS_WORDS.kind_not_here);
    // Its own kind stays among the choices, or the box would be blank.
    expect(taxKindOptions('GB', moved.rows[0]).map((o) => o.value)).toEqual(['gst_hst', 'vat', 'other']);
    expect(taxKindOptions('GB', { kind: 'vat' }).map((o) => o.label)).toEqual(['VAT number', 'Other']);
  });
});

describe('a tax set on Sell or Memberships, and its number (Kd, 2026-12-25)', () => {
  const rate = (name, pcm = 5000) => ({ id: name, name, pcm });
  const goesWith = (country, name) => {
    const row = addTaxRow({ registeredName: '', rows: [] }, country, [rate(name)]).rows[0];
    return row.kind === 'other' ? row.label : row.kind;
  };

  it("each country's real taxes go with that country's own number, and one nobody has listed with a number by its own name", () => {
    for (const [country, name, number] of [
      ['US', 'Sales tax', 'us_tax_id'], ['US', 'State sales tax', 'us_tax_id'], ['US', 'City tax', 'City tax number'],
      ['CA', 'GST', 'gst_hst'], ['CA', 'HST', 'gst_hst'], ['CA', 'hst 13', 'gst_hst'], ['CA', 'GST/HST', 'gst_hst'], ['CA', 'TPS', 'gst_hst'],
      ['CA', 'QST', 'qst'], ['CA', 'TVQ', 'qst'], ['CA', 'PST', 'pst'], ['CA', 'PST (BC)', 'pst'], ['CA', 'RST', 'pst'],
      ['CA', 'Bottle fee', 'Bottle fee number'], ['CA', 'jhfjhg', 'jhfjhg number'],
      ['GB', 'VAT', 'vat'], ['GB', 'VAT 20', 'vat'], ['GB', 'Reduced VAT', 'vat'], ['GB', 'Private levy', 'Private levy number'], ['IE', 'VAT', 'vat'],
      ['FR', 'TVA', 'vat'], ['FR', 'TVA 5.5', 'vat'], ['ES', 'VAT', 'nif'], ['ES', 'IVA', 'vat'], ['ES', 'IGIC', 'IGIC number'],
      ['AU', 'GST', 'abn'], ['JP', 'Consumption tax', 'jp_registration'], ['JP', 'Consumption tax 8', 'jp_registration'], ['JP', '消費税', '消費税 number'],
      ['IN', 'GST', 'gstin'], ['IN', 'CGST', 'gstin'], ['IN', 'SGST', 'gstin'], ['IN', 'IGST', 'gstin'], ['IN', 'UTGST', 'gstin'], ['IN', 'Cess', 'Cess number'],
      // A name with no room left for "number" keeps to its own.
      ['CA', 'Municipal amusement surcharge', 'Municipal amusement surcharge'],
    ]) expect([country, name, goesWith(country, name)]).toEqual([country, name, number]);
  });

  it('is a choice of its own in the Type list, before Other, and Add another number opens on it; a tax of the country is not said twice', () => {
    const rates = [rate('HST', 13000), rate('jhfjhg')];
    const own = ownTaxLabels('CA', rates);
    expect(own).toEqual(['jhfjhg number']);
    expect(taxKindOptions('CA', { kind: 'gst_hst' }, own).map((o) => o.label)).toEqual(['GST/HST number', 'QST number', 'PST number', 'jhfjhg number', 'Other']);
    const opened = taxDraft(org('CA'));
    const draft = addTaxRow(opened, 'CA', rates);
    expect(taxKindPicked(draft.rows[1], own)).toBe('own:jhfjhg number');
    // Nothing is unsaved, and nothing is wrong, until its number is typed; then it is sent by its name.
    expect(sameTaxDraft(opened, draft)).toBe(true);
    expect(taxPatch(draft, 'CA', org('CA'))).toBeNull();
    const typed = changeTaxRow(draft, 2, { value: '555' });
    expect(taxPatch(typed, 'CA', org('CA'))).toEqual({ registeredName: null, numbers: [{ kind: 'other', label: 'jhfjhg number', value: '555' }] });
    // Once every tax has its box, the next is a kind of the country, as before.
    expect(addTaxRow(draft, 'CA', rates).rows[2].kind).toBe('qst');
  });

  it('another type picked, and back: Other starts with no name, a name being typed keeps its box, and a saved one is known again', () => {
    const own = ['jhfjhg number'];
    const row = { id: 1, kind: 'gst_hst', label: '', value: '555' };
    const picked = { ...row, ...pickTaxKind(row, 'own:jhfjhg number', own) };
    expect([picked.kind, picked.label, isOwnTax(picked, own)]).toEqual(['other', 'jhfjhg number', true]);
    const other = { ...picked, ...pickTaxKind(picked, 'other', own) };
    expect([other.kind, other.label, isOwnTax(other, own)]).toEqual(['other', '', false]);
    expect(isOwnTax({ ...other, label: 'jhfjhg number', typing: true }, own)).toBe(false);
    expect(isOwnTax(taxDraft(org('CA', { registeredName: null, numbers: [{ kind: 'other', label: 'jhfjhg number', value: '555' }] })).rows[0], own)).toBe(true);
    // The tax was removed, or its name changed: the number stays, under the name it was saved with.
    expect(isOwnTax({ id: 1, kind: 'other', label: 'jhfjhg number', value: '555' }, [])).toBe(false);
  });

  it('Settings names the taxes charged, and Sell and Memberships name the numbers on the receipts and the taxes with none', () => {
    const rates = [rate('HST', 13000), rate('jhfjhg')];
    expect(taxesChargedLine([])).toBeNull();
    expect(taxesChargedLine(rates)).toBe('Taxes you charge: HST 13% and jhfjhg 5%.');
    const held = (...numbers) => org('CA', { registeredName: null, numbers });
    const own = { kind: 'other', label: 'jhfjhg number', value: '555' };
    expect(numbersOnReceipts(held(), rates)).toBeNull();
    expect(numbersOnReceipts(org('CA', null), rates)).toBeNull();
    expect(numbersOnReceipts(held(GST), rates)).toBe('On your receipts: GST/HST number 123456789 RT0001. If jhfjhg has a tax number of its own, add it too.');
    expect(numbersOnReceipts(held(GST), [...rates, rate('PST')])).toBe('On your receipts: GST/HST number 123456789 RT0001. If jhfjhg and PST have tax numbers of their own, add them too.');
    expect(numbersOnReceipts(held(GST, own), rates)).toBe('On your receipts: GST/HST number 123456789 RT0001 and jhfjhg number 555.');
    // Three held is the most, so a fourth has no button in Settings: the line says what to do about it.
    expect(numbersOnReceipts(held(GST, { kind: 'other', label: 'a', value: '1' }, { kind: 'other', label: 'b', value: '2' }), rates)).toBe('On your receipts: GST/HST number 123456789 RT0001, a 1 and b 2. If jhfjhg has a tax number of its own, remove one of these first. A receipt shows three at most.');
    // India's one GSTIN is for each part of its GST, Spain's NIF and VAT number are one, and the United States asks for none.
    expect(numbersOnReceipts({ ...org('IN'), taxDetails: { registeredName: null, numbers: [{ kind: 'gstin', label: null, value: '18AABCU9603R1ZM' }] } }, [rate('CGST'), rate('SGST')])).toBe('On your receipts: GSTIN 18AABCU9603R1ZM.');
    expect(numbersOnReceipts({ ...org('ES'), taxDetails: { registeredName: null, numbers: [{ kind: 'nif', label: null, value: 'B12345678' }] } }, [rate('IVA', 21000)])).toBe('On your receipts: NIF B12345678.');
    expect(numbersOnReceipts({ ...org('US'), taxDetails: { registeredName: null, numbers: [{ kind: 'us_tax_id', label: null, value: '12-3456789' }] } }, [rate('City tax')])).toBe('On your receipts: Tax ID 12-3456789.');
  });
});

describe('the number a tax leaves on receipts once it is renamed or removed', () => {
  const rate = (name) => ({ id: name, name, pcm: 5000 });
  const own = { kind: 'other', label: 'jhfjhg number', value: '555' };
  const ca = org('CA', { registeredName: null, numbers: [GST, own] });

  it('is said while no tax left goes with it, and never where another still does, it has none, or it may not be read', () => {
    expect(numberLeft(ca, rate('jhfjhg'), [rate('HST')])).toBe('jhfjhg number 555');
    expect(numberLeft(ca, rate('jhfjhg'), [rate('HST'), rate('City tax')])).toBe('jhfjhg number 555');
    expect(numberLeft(ca, rate('jhfjhg'), [rate('JHFJHG')])).toBeNull();
    // GST and HST share one number: it is left only once neither is charged.
    expect(numberLeft(ca, rate('HST'), [rate('GST')])).toBeNull();
    expect(numberLeft(ca, rate('HST'), [])).toBe('GST/HST number 123456789 RT0001');
    expect(numberLeft(ca, rate('PST'), [])).toBeNull();
    expect(numberLeft(org('CA', null), rate('jhfjhg'), [])).toBeNull();
    expect(numberLeft(null, rate('jhfjhg'), [])).toBeNull();
  });
});

describe('what is sent', () => {
  it('all of them as they are to be, tidied, and only where something changed', () => {
    const held = org('CA', { registeredName: null, numbers: [GST] });
    const draft = gymDetailsDraft(held);
    expect(gymDetailsPatch({ ...draft, tax: changeTaxRow(draft.tax, 1, { value: ' 123456789  RT0001 ' }) }, held)).toBeNull();
    const added = { ...draft, tax: { ...addTaxRow(draft.tax, 'CA'), registeredName: ' Iron House Inc. ' } };
    const typed = { ...added, tax: changeTaxRow(added.tax, 2, { value: '1234567890 TQ0001' }) };
    expect(gymDetailsPatch(typed, held)).toEqual({ taxDetails: { registeredName: 'Iron House Inc.', numbers: [GST, { kind: 'qst', label: null, value: '1234567890 TQ0001' }] } });
    expect(gymDetailsPatch({ ...draft, tax: removeTaxRow(draft.tax, 1) }, held)).toEqual({ taxDetails: none });
    expect(sameGymDetails(draft, typed)).toBe(false);
    expect(sameGymDetails(draft, gymDetailsDraft(held))).toBe(true);
    // A box added and left empty is no change.
    expect(sameTaxDraft(draft.tax, addTaxRow(draft.tax, 'CA'))).toBe(true);
  });

  it('a Social Security number stops the Save, in words that say what to type', () => {
    const us = org('US');
    const draft = gymDetailsDraft(us);
    const typed = { ...draft, tax: changeTaxRow(addTaxRow(draft.tax, 'US'), 1, { value: '078-05-1120' }) };
    expect(typed.tax.rows[0].kind).toBe('us_tax_id');
    expect(gymDetailsProblem(typed, 'gym', us)).toBe(TAX_DETAILS_WORDS.social_security);
    // It counts as something typed, so Save is there to say why it is off.
    expect(gymDetailsPatch(typed, us)).not.toBeNull();
    expect(gymDetailsProblem({ ...typed, tax: changeTaxRow(typed.tax, 1, { value: '94-2404110' }) }, 'gym', us)).toBeNull();
  });

  it('nothing is sent for whoever is not sent them, or by an api too old to have them', () => {
    for (const taxDetails of [null, undefined]) {
      const hidden = { ...org('CA'), taxDetails };
      const draft = gymDetailsDraft(hidden);
      expect(gymDetailsPatch({ ...draft, city: 'Ottawa', tax: changeTaxRow(draft.tax, 1, { value: '1' }) }, hidden)).toEqual({ city: 'Ottawa' });
    }
  });
});

describe('a number a receipt is missing', () => {
  it("is asked for by its country's name, only of whoever may add it, and never in the United States", () => {
    expect(missingTaxNumber(org('CA'))).toEqual({ kind: 'gst_hst', name: 'GST/HST number', line: "Your GST/HST number isn't on your receipts yet.", button: 'Add your GST/HST number' });
    expect(missingTaxNumber(org('IN')).button).toBe('Add your GSTIN');
    expect(missingTaxNumber(org('JP')).button).toBe('Add your registration number');
    expect(missingTaxNumber(org('US'))).toBeNull();
    expect(missingTaxNumber(org(null))).toBeNull();
    expect(missingTaxNumber(org('CA', { registeredName: null, numbers: [GST] }))).toBeNull();
    // Staff who may not change it are sent none of it, and are asked for nothing.
    expect(missingTaxNumber(org('CA', null))).toBeNull();
    expect(missingTaxNumber(undefined)).toBeNull();
  });

  it('the United States is told it is optional, and never to use a Social Security number', () => {
    expect(taxNumbersHint('US')).toContain('Optional');
    expect(taxNumbersHint('US')).toContain('never your Social Security number');
    expect(taxNumbersHint('CA')).toBe(TAX_NUMBERS_HINT);
  });
});
