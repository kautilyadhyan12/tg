import { BUSINESS_DOCUMENTS, legalDayText } from '@app/shared';
import { noteDay } from './memberListPeople';

// KWAZO'S BUSINESS TERMS, ACCEPTED FOR A BUSINESS (ROADMAP Stage 4 item 15c): the words of the tick on
// Create, the box on Overview and the section in Settings. Only an owner, a co-owner included, sees or
// accepts them (Business Terms 15.1); one owner's Accept is the business's.

/** Each document's name, the same on every screen and on its public page. */
export const BUSINESS_DOC_NAMES = {
  businessTerms: 'Business Terms',
  dataAgreement: 'Data Processing Agreement',
};

/** Whether this person may read and accept them for the business: any owner, a co-owner included. */
export function isAnOwner(org) {
  return org?.staffRole === 'owner';
}

/** "Version 1 · Last updated 3 December 2026", as the document's own page says. */
export function docVersionLine(key) {
  const doc = BUSINESS_DOCUMENTS[key];
  return `Version ${doc.version} · Last updated ${legalDayText(doc.updatedOn)}`;
}

/** Overview's box: its title and sentence, or null when nothing waits. `today` is "YYYY-MM-DD". */
export function termsAsk(terms, gymName, today) {
  if (terms == null || terms.toAccept !== true) return null;
  if (terms.acceptedBefore !== true) {
    return {
      title: "Accept KWAZO's Business Terms",
      line: `${gymName} hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet. Read them, then accept them for ${gymName}.`,
    };
  }
  const changed = terms.documents.filter((doc) => doc.accepted?.version !== doc.version);
  const both = changed.length > 1;
  const name = BUSINESS_DOC_NAMES[changed[0]?.key] ?? BUSINESS_DOC_NAMES.businessTerms;
  const latest = changed.map((doc) => doc.updatedOn).sort().at(-1) ?? today;
  const takes = latest > today ? ` The new ${both ? 'versions take' : 'version takes'} effect on ${legalDayText(latest)}.` : '';
  return {
    title: both ? "KWAZO's Business Terms have changed" : `KWAZO's ${name} has changed`,
    line: both
      ? `KWAZO's Business Terms and Data Processing Agreement have changed since ${gymName} accepted them. Read the new versions, then accept them for ${gymName}.${takes}`
      : `KWAZO's ${name} has changed since ${gymName} accepted it. Read the new version, then accept it for ${gymName}.${takes}`,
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

/** The section's line in Settings' side list. */
export function termsSideLine(terms) {
  if (terms == null) return undefined;
  return terms.toAccept ? 'Waiting to be accepted' : 'Accepted';
}

/** What is said in the box once an owner has accepted. */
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
