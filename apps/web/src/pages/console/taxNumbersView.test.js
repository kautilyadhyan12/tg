import { describe, expect, it } from 'vitest';
import { SUPPORTED_COUNTRIES, TAX_DETAILS_WORDS } from '@app/shared';
import { gymDetailsDraft, gymDetailsPatch, gymDetailsProblem, sameGymDetails } from './gymDetailsView';
import {
  TAX_NUMBERS_HINT,
  addTaxRow,
  canAddTaxRow,
  changeTaxRow,
  missingTaxNumber,
  removeTaxRow,
  sameTaxDraft,
  taxDraft,
  taxDraftIn,
  taxDraftProblem,
  taxKindOptions,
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
    expect(taxKindOptions('GB', { kind: 'vat' }).map((o) => o.label)).toEqual(['VAT number', 'Another number']);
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
