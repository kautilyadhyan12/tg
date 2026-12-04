// The email to a business's owners before a new version of KWAZO's Business Terms or Data Processing Agreement takes
// effect for it (ROADMAP Stage 4 item 15d; Business Terms 12.2 and 12.3, Data Processing Agreement 5.2): what changes,
// the day it takes effect for THIS business, Review and accept, what happens if nobody does, and how to leave before
// then. KWAZO's own letter (`kwazoEmail`): KWAZO at the top and as the signature. The one link is to our own console.
import { BUSINESS_TERMS_NOTICE_DAYS, LEGAL_FACTS, legalDayText, type BusinessDocumentKey } from "@app/shared";
import type { EmailMessage } from "../../../email/resend.js";
import { BRAND, kwazoEmail, type EmailBlock } from "../../../email/layout.js";

/** Each document's name, as the console and its public page say it. */
export const DOCUMENT_NAMES: Readonly<Record<BusinessDocumentKey, string>> = {
  businessTerms: "Business Terms",
  dataAgreement: "Data Processing Agreement",
};

export interface NoticeDocument {
  key: BusinessDocumentKey;
  version: string;
  /** What changes, in one sentence, or null when the version has none written. */
  changes: string | null;
  /** "YYYY-MM-DD": the day it takes effect for this business. */
  takesEffectOn: string;
}

export interface TermsNoticeWords {
  to: string;
  /** The owner's name, or null for none. */
  ownerName: string | null;
  businessName: string;
  documents: readonly NoticeDocument[];
  /** Settings' KWAZO's Business Terms, at this business. */
  reviewLink: string;
}

/** A name as an email prints it: one line, no control characters. */
const oneLine = (s: string): string => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120);

export function termsNoticeEmail(w: TermsNoticeWords): EmailMessage {
  const business = oneLine(w.businessName) || "your business";
  const both = w.documents.length > 1;
  const names = w.documents.map((doc) => DOCUMENT_NAMES[doc.key]).join(" and ");
  const days = [...new Set(w.documents.map((doc) => doc.takesEffectOn))].sort();
  const first = legalDayText(days[0] ?? "");
  const oneDay = days.length === 1;
  const newVersion = both ? "new versions" : "new version";
  const firstName = w.ownerName === null ? "" : (oneLine(w.ownerName).split(" ")[0] ?? "");

  const details: EmailBlock[] = w.documents.map((doc) => ({
    kind: "details",
    title: `${DOCUMENT_NAMES[doc.key]}, version ${doc.version}`,
    rows: [
      { label: "What changes", value: doc.changes ?? "Read the new version for the details." },
      { label: `Takes effect for ${business}`, value: legalDayText(doc.takesEffectOn) },
    ],
  }));
  const body: EmailBlock[] = [
    {
      kind: "paragraph",
      text: `We're updating the ${names} that ${business} accepted. We're telling you at least ${String(BUSINESS_TERMS_NOTICE_DAYS)} days before the ${newVersion} ${both ? "take" : "takes"} effect, as our Business Terms promise.`,
    },
    ...details,
    { kind: "button", label: "Review and accept", href: w.reviewLink, showLink: true },
    {
      kind: "paragraph",
      text: `Any owner of ${business} can read the ${newVersion} and accept ${both ? "them" : "it"} in the console. If nobody does, ${both ? "they apply" : "it applies"} to ${business} ${oneDay ? `from ${first}` : "from the day shown for each"} while ${business} keeps using KWAZO.`,
    },
    {
      kind: "paragraph",
      text: `If you have questions, or ${business} doesn't agree to the changes, ${LEGAL_FACTS.supportEmail === null ? "contact KWAZO" : `email ${LEGAL_FACTS.supportEmail}`} before ${first}. ${business} can end its agreement with KWAZO before then, and we'll refund any fees it paid in advance for the time after it ends.`,
    },
  ];
  return kwazoEmail({
    to: w.to,
    subject: `Updates to KWAZO's ${names} for ${business}`,
    preheader: oneDay
      ? `The ${newVersion} ${both ? "take" : "takes"} effect for ${business} on ${first}.`
      : `The ${newVersion} take effect for ${business} from ${first}.`,
    heading: `We're updating our ${names}`,
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body,
    footer: `Sent by ${BRAND} to the owners of ${business}.`,
    why: `You're receiving this because you're an owner of ${business} on ${BRAND}.`,
  });
}
