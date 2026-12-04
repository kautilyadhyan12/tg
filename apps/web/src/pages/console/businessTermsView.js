import { BUSINESS_DOCUMENTS, BUSINESS_DOCUMENT_KEYS, legalDayText } from '@app/shared';
import { noteDay } from './memberListPeople';

// KWAZO'S BUSINESS TERMS, ACCEPTED FOR A BUSINESS (ROADMAP Stage 4 item 15c): the words of the box that shows each
// document to be read to its end and agreed to (on Create, and when an owner opens the console while a version
// waits), the reminder above the page after Later, and the section in Settings. Only an owner, a co-owner included,
// sees or accepts them (Business Terms 15.1); one owner's Agree is the business's.

/** Each document's name, the same on every screen and on its public page. */
export const BUSINESS_DOC_NAMES = {
  businessTerms: 'Business Terms',
  dataAgreement: 'Data Processing Agreement',
};

/** Under the box's Agree while the document has not been read to its end. */
export const READ_TO_END = 'Scroll to the end to agree.';

/** Whether this person may read and accept them for the business: any owner, a co-owner included. */
export function isAnOwner(org) {
  return org?.staffRole === 'owner';
}

/** "Version 1 · Last updated 3 December 2026", as the document's own page says. */
export function docVersionLine(key) {
  const doc = BUSINESS_DOCUMENTS[key];
  return `Version ${doc.version} · Last updated ${legalDayText(doc.updatedOn)}`;
}

/** The box's title for one document. */
export function readerTitle(key) {
  return `KWAZO's ${BUSINESS_DOC_NAMES[key]}`;
}

/** The line under it: which of the documents this is, when there is more than one, and its version. */
export function readerSub(key, step, steps) {
  return steps > 1 ? `${String(step)} of ${String(steps)} · ${docVersionLine(key)}` : docVersionLine(key);
}

/** What waits to be agreed to for the business, or null when nothing does: the documents, in order, the box's
 *  first line, and the reminder above the page after Later. `today` is "YYYY-MM-DD". */
export function termsAsk(terms, gymName, today) {
  if (terms == null || terms.toAccept !== true) return null;
  if (terms.acceptedBefore !== true) {
    return {
      keys: [...BUSINESS_DOCUMENT_KEYS],
      line: `${gymName} hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet. Read each one to the end, then agree to it for ${gymName}.`,
      banner: `${gymName} hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet.`,
    };
  }
  const changed = terms.documents.filter((doc) => doc.accepted?.version !== doc.version);
  const both = changed.length > 1;
  const name = BUSINESS_DOC_NAMES[changed[0]?.key] ?? BUSINESS_DOC_NAMES.businessTerms;
  const latest = changed.map((doc) => doc.updatedOn).sort().at(-1) ?? today;
  const takes = latest > today ? ` The new ${both ? 'versions take' : 'version takes'} effect on ${legalDayText(latest)}.` : '';
  return {
    keys: changed.map((doc) => doc.key),
    line: both
      ? `KWAZO's Business Terms and Data Processing Agreement have changed since ${gymName} accepted them. Read each one to the end, then agree to it for ${gymName}.${takes}`
      : `KWAZO's ${name} has changed since ${gymName} accepted it. Read the new version to the end, then agree to it for ${gymName}.${takes}`,
    banner: both
      ? `KWAZO's Business Terms and Data Processing Agreement have changed.${takes}`
      : `KWAZO's ${name} has changed.${takes}`,
  };
}

/** One document's line in Settings: who accepted which version, and when, in the business's own time zone. */
export function docStatusLine(doc, timeZone) {
  const accepted = doc.accepted;
  if (accepted == null) return 'Not accepted yet.';
  const who = accepted.by ?? 'a deleted account';
  const day = noteDay(accepted.at, timeZone);
  if (accepted.version === doc.version) return `Accepted by ${who} on ${day}.`;
  return `Version ${accepted.version} accepted by ${who} on ${day}. Version ${doc.version} is waiting to be accepted.`;
}

/** Each document's tag in Settings. */
export function docTag(doc) {
  if (doc.accepted == null) return { label: 'Not accepted', tone: 'warn' };
  if (doc.accepted.version !== doc.version) return { label: 'New version', tone: 'warn' };
  return { label: 'Accepted', tone: 'good' };
}

/** The section's line in Settings' side list. */
export function termsSideLine(terms) {
  if (terms == null) return undefined;
  return terms.toAccept ? 'Waiting to be accepted' : 'Accepted';
}

/** What is said once an owner has agreed, where they pressed Agree. */
export function acceptedSaid(gymName) {
  return `You accepted KWAZO's Business Terms and Data Processing Agreement for ${gymName}.`;
}

/** Today in the business's own time zone, "YYYY-MM-DD", for a version that takes effect later. */
export function todayIn(timeZone, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
