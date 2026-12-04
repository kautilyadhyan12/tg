// The words of KWAZO's Business Terms on Overview and in Settings (ROADMAP Stage 4 item 15c; what changes and the
// business's own day, 15d), every case.
import { describe, expect, it } from 'vitest';
import { BUSINESS_DOCUMENTS, legalDayText } from '@app/shared';
import { docStatusLine, docTag, docVersionLine, isAnOwner, readerTitle, termsAsk, termsSideLine, tickWords, todayIn } from './businessTermsView';

const BT = BUSINESS_DOCUMENTS.businessTerms;
const DPA = BUSINESS_DOCUMENTS.dataAgreement;
const AT = '2026-12-04T10:00:00.000Z';
const doc = (key, version, updatedOn, accepted, more = {}) => ({ key, version, updatedOn, changes: null, accepted, takesEffectOn: null, ...more });
const OLD = { version: '1', at: AT, by: 'Kd' };
const terms = (documents, acceptedBefore) => ({
  documents,
  toAccept: documents.some((d) => d.accepted?.version !== d.version),
  acceptedBefore,
});

describe('who sees them: any owner, a co-owner included, and nobody else', () => {
  it.each([
    ['the owner', { staffRole: 'owner', coOwner: false }, true],
    ['a co-owner', { staffRole: 'owner', coOwner: true }, true],
    ['a manager', { staffRole: 'manager' }, false],
    ['a trainer', { staffRole: 'trainer' }, false],
    ['a member', { staffRole: null }, false],
    ['nothing read yet', null, false],
  ])('%s', (_who, org, may) => {
    expect(isAnOwner(org)).toBe(may);
  });
});

describe('what waits to be agreed to', () => {
  it('asks nothing while every version is accepted, or before the read', () => {
    expect(termsAsk(null, 'Iron House', '2026-12-04')).toBeNull();
    const done = terms([doc('businessTerms', '1', '2026-12-03', { version: '1', at: AT, by: 'Kd' }), doc('dataAgreement', '1', '2026-12-03', { version: '1', at: AT, by: 'Kd' })], true);
    expect(termsAsk(done, 'Iron House', '2026-12-04')).toBeNull();
  });

  it('a business that never accepted: both documents', () => {
    const never = terms([doc('businessTerms', '1', '2026-12-03', null), doc('dataAgreement', '1', '2026-12-03', null)], false);
    expect(termsAsk(never, 'Iron House', '2026-12-04')).toEqual({
      keys: ['businessTerms', 'dataAgreement'],
      renewed: false,
      line: "Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet.",
      banner: "Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet.",
    });
  });

  it('one changed, its owners emailed: what changes, and the day the email named for this business', () => {
    const one = terms(
      [
        doc('businessTerms', '1', '2026-12-03', OLD),
        doc('dataAgreement', '2', '2027-01-03', OLD, { changes: "Cloudflare will also store your business's photos.", takesEffectOn: '2027-01-06' }),
      ],
      true,
    );
    expect(termsAsk(one, 'Iron House', '2026-12-10')).toEqual({
      keys: ['dataAgreement'],
      renewed: true,
      line: "KWAZO's Data Processing Agreement has changed since Iron House accepted it. Cloudflare will also store your business's photos. The new version takes effect for Iron House on 6 January 2027.",
      banner: "KWAZO's Data Processing Agreement has changed. The new version takes effect for Iron House on 6 January 2027.",
    });
  });

  it("not emailed yet: no day, not even the document's own, which a business told late does not have", () => {
    const waiting = terms([doc('businessTerms', '1', '2026-12-03', OLD), doc('dataAgreement', '2', '2027-01-03', OLD)], true);
    expect(termsAsk(waiting, 'Iron House', '2026-12-10')).toEqual({
      keys: ['dataAgreement'],
      renewed: true,
      line: "KWAZO's Data Processing Agreement has changed since Iron House accepted it.",
      banner: "KWAZO's Data Processing Agreement has changed.",
    });
  });

  it('both changed, on one day: both named, each change said, the day said once', () => {
    const both = terms(
      [
        doc('businessTerms', '2', '2027-01-10', OLD, { changes: 'Fees are billed on the first of the month.', takesEffectOn: '2027-01-10' }),
        doc('dataAgreement', '2', '2027-01-10', OLD, { changes: "Cloudflare will also store your business's photos.", takesEffectOn: '2027-01-10' }),
      ],
      true,
    );
    expect(termsAsk(both, 'Iron House', '2026-12-10')).toEqual({
      keys: ['businessTerms', 'dataAgreement'],
      renewed: true,
      line: "KWAZO's Business Terms and Data Processing Agreement have changed since Iron House accepted them. Fees are billed on the first of the month. Cloudflare will also store your business's photos. The new versions take effect for Iron House on 10 January 2027.",
      banner: "KWAZO's Business Terms and Data Processing Agreement have changed. The new versions take effect for Iron House on 10 January 2027.",
    });
  });

  it('both changed, on two days: the first one, as "from"', () => {
    const both = terms(
      [doc('businessTerms', '2', '2027-01-10', OLD, { takesEffectOn: '2027-01-10' }), doc('dataAgreement', '2', '2027-01-03', OLD, { takesEffectOn: '2027-01-05' })],
      true,
    );
    expect(termsAsk(both, 'Iron House', '2026-12-10')?.banner).toBe(
      "KWAZO's Business Terms and Data Processing Agreement have changed. The new versions take effect for Iron House from 5 January 2027.",
    );
  });

  it('the day has come and nobody accepted: it applies, and is still asked', () => {
    const one = terms([doc('businessTerms', '1', '2026-12-03', OLD), doc('dataAgreement', '2', '2027-01-03', OLD, { takesEffectOn: '2027-01-06' })], true);
    expect(termsAsk(one, 'Iron House', '2027-01-06')?.banner).toBe("KWAZO's Data Processing Agreement has changed. The new version has applied to Iron House since 6 January 2027.");
  });
});

describe("Settings' lines", () => {
  it.each([
    ['none accepted', null, 'Not accepted yet.'],
    ['this version, by a person', { version: '1', at: AT, by: 'Kd Baruah' }, 'Accepted by Kd Baruah on 4 December 2026.'],
    ['this version, by an account since deleted', { version: '1', at: AT, by: null }, 'Accepted by a deleted account on 4 December 2026.'],
    ['an earlier version', { version: '0', at: AT, by: 'Kd Baruah' }, 'Version 0 accepted by Kd Baruah on 4 December 2026. Version 1 is waiting to be accepted.'],
  ])('%s', (_case, accepted, line) => {
    expect(docStatusLine(doc('businessTerms', '1', '2026-12-03', accepted), 'Europe/London')).toBe(line);
  });

  it.each([
    ['emailed, the day ahead', '2027-01-06', 'Version 0 accepted by Kd on 4 December 2026. Version 1 takes effect on 6 January 2027 and is waiting to be accepted.'],
    ['emailed, the day come', '2026-12-10', 'Version 0 accepted by Kd on 4 December 2026. Version 1 has applied since 10 December 2026 and is waiting to be accepted.'],
    ['not emailed yet', null, 'Version 0 accepted by Kd on 4 December 2026. Version 1 is waiting to be accepted.'],
  ])('a new version: %s', (_case, takesEffectOn, line) => {
    expect(docStatusLine(doc('businessTerms', '1', '2026-12-03', { version: '0', at: AT, by: 'Kd' }, { takesEffectOn }), 'Europe/London', '2026-12-10')).toBe(line);
  });

  it('the day is the business’s own', () => {
    // 23:30 on 3 December in London is already 4 December in Kolkata.
    expect(docStatusLine(doc('businessTerms', '1', '2026-12-03', { version: '1', at: '2026-12-03T23:30:00.000Z', by: 'Kd' }), 'Asia/Kolkata')).toBe(
      'Accepted by Kd on 4 December 2026.',
    );
  });

  it.each([
    ['none accepted', null, { label: 'Not accepted', tone: 'warn' }],
    ['an earlier version', { version: '0', at: AT, by: 'Kd' }, { label: 'New version', tone: 'warn' }],
    ['this version', { version: '1', at: AT, by: 'Kd' }, { label: 'Accepted', tone: 'good' }],
  ])('its tag: %s', (_case, accepted, tag) => {
    expect(docTag(doc('businessTerms', '1', '2026-12-03', accepted))).toEqual(tag);
  });

  it("the reading box's title", () => {
    expect(readerTitle('businessTerms')).toBe("KWAZO's Business Terms");
    expect(readerTitle('dataAgreement')).toBe("KWAZO's Data Processing Agreement");
  });

  it.each([
    ['sign-up, both', 2, false, 'Iron House', { before: "I agree to KWAZO's", after: ' for Iron House.' }],
    ['sign-up, no name typed yet', 2, false, 'your gym', { before: "I agree to KWAZO's", after: ' for your gym.' }],
    ['one new version', 1, true, 'Iron House', { before: "I agree to the new version of KWAZO's", after: ' for Iron House.' }],
    ['two new versions', 2, true, 'Iron House', { before: "I agree to the new versions of KWAZO's", after: ' for Iron House.' }],
  ])("the tick's words: %s", (_case, count, renewed, forName, words) => {
    expect(tickWords(count, renewed, forName)).toEqual(words);
  });

  it("the side list's line, and each document's version line", () => {
    expect(termsSideLine(null)).toBeUndefined();
    expect(termsSideLine({ toAccept: true })).toBe('Waiting to be accepted');
    expect(termsSideLine({ toAccept: false })).toBe('Accepted');
    expect(docVersionLine('businessTerms')).toBe(`Version ${BT.version} · Last updated ${legalDayText(BT.updatedOn)}`);
    expect(docVersionLine('dataAgreement')).toBe(`Version ${DPA.version} · Last updated ${legalDayText(DPA.updatedOn)}`);
  });

  it('today in the business’s own time zone', () => {
    expect(todayIn('Asia/Kolkata', new Date('2026-12-03T20:00:00.000Z'))).toBe('2026-12-04');
    expect(todayIn('America/Chicago', new Date('2026-12-04T03:00:00.000Z'))).toBe('2026-12-03');
    expect(todayIn('Not/A_Zone', new Date('2026-12-04T03:00:00.000Z'))).toBe('2026-12-04');
  });
});
