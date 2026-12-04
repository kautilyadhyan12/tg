// OWNERS EMAILED BEFORE A NEW VERSION (ROADMAP Stage 4 item 15d; Business Terms 12.2, Data Processing Agreement 5.2).
// When KWAZO moves a document's version (`BUSINESS_DOCUMENTS`), every business that accepted an earlier version of it
// has its owners emailed once: what changes, and the day the new version takes effect for that business, at least 30
// days after the email (`notice.ts`). The console shows the same day (`service.ts`). A business that never accepted a
// document is asked in the console instead (15c): nothing it agreed to is changing. Nobody is ever blocked.
//
// Who: everybody holding the owner role at that business, co-owners included, with an active account and a proved
// address (`repo.ownersToTell`); never a manager or a trainer, never another business's owner.
//
// Once: a run claims the business's rows before it emails (`repo.claimNotices`, one statement, so of two runs at once
// only one holds a row), sends after the claim's transaction, and marks them sent. An email that went to nobody gives
// the claim back and the next run tries again, with a new day. A claim an hour old with nothing marked sent is taken
// again (a second email over none). Claims are stamped by the database's clock, and the day is worked out from that
// stamp. One business's fault never stops the others; the worker fails the run so it is seen and retried.
//
// The worker runs it hourly (`worker.ts`), from the invitations' sender, never the sign-in codes'.
import type { Sql } from "postgres";
import { BUSINESS_DOCUMENTS, BUSINESS_DOCUMENT_KEYS, BUSINESS_DOCUMENT_STORED, type BusinessDocumentFacts, type BusinessDocumentKey } from "@app/shared";
import type { EmailTransport } from "../../../email/resend.js";
import { termsNoticeEmail, type NoticeDocument } from "./email.js";
import { documentsToTell, takesEffectOn } from "./notice.js";
import * as repo from "./repo.js";

/** A claim this old with nothing marked sent is taken again. */
export const CLAIM_STALE_MS = 60 * 60 * 1000;

/** Settings' KWAZO's Business Terms (`consolePlaces.js` SETTINGS_SECTION.businessTerms). */
const SETTINGS_ANCHOR = "kwazo-business-terms";

export interface BusinessTermsNoticeDeps {
  sql: Sql;
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };
  mail: { transport: EmailTransport; webOrigin: string };
}

export interface BusinessTermsNoticeOptions {
  /** Bound the run to named businesses (tests: the sweep is table-wide). Omitted = every business. */
  gymIds?: readonly string[];
  /** The documents' versions; omitted = today's (`BUSINESS_DOCUMENTS`). Tests name a version further on. */
  documents?: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>;
}

export interface BusinessTermsNoticeResult {
  /** Businesses with a document whose email has not gone. */
  due: number;
  /** Businesses whose owners this run emailed. */
  told: number;
  /** Emails sent, one an owner. */
  emails: number;
  /** Businesses whose email could go to nobody; tried again next run. */
  notSent: number;
  /** Businesses whose step raised. */
  failed: number;
}

const STORED_TO_KEY = new Map<string, BusinessDocumentKey>(BUSINESS_DOCUMENT_KEYS.map((key) => [BUSINESS_DOCUMENT_STORED[key], key]));

type Claimed = { business: repo.NoticeBusiness; claimedAt: Date; documents: NoticeDocument[] };

/** Under one transaction: what this business is to be told now, and the claim on it. Null when nothing is, or another
 *  run holds it. */
async function claim(
  deps: BusinessTermsNoticeDeps,
  gymId: string,
  documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>,
): Promise<Claimed | null> {
  return await deps.sql.begin(async (tx): Promise<Claimed | null> => {
    const business = await repo.noticeBusiness(tx, gymId);
    if (business === null) return null;
    // Asked again here: an owner may have accepted since the list was read.
    const keys = documentsToTell(await repo.readAcceptances(tx, gymId), documents, BUSINESS_DOCUMENT_STORED);
    if (keys.length === 0) return null;
    const at = await repo.claimClock(tx);
    const held = await repo.claimNotices(
      tx,
      gymId,
      keys.map((key) => ({
        document: BUSINESS_DOCUMENT_STORED[key],
        version: documents[key].version,
        takesEffectOn: takesEffectOn(documents[key].updatedOn, at, business.timezone),
      })),
      at,
      CLAIM_STALE_MS,
    );
    const told: NoticeDocument[] = [];
    for (const row of held) {
      const key = STORED_TO_KEY.get(row.document);
      if (key !== undefined) told.push({ key, version: row.version, changes: documents[key].changes, takesEffectOn: row.takesEffectOn });
    }
    told.sort((a, b) => BUSINESS_DOCUMENT_KEYS.indexOf(a.key) - BUSINESS_DOCUMENT_KEYS.indexOf(b.key));
    return told.length === 0 ? null : { business, claimedAt: at, documents: told };
  });
}

/** One business: claimed, emailed, marked. */
async function tellBusiness(
  deps: BusinessTermsNoticeDeps,
  gymId: string,
  documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>,
  result: BusinessTermsNoticeResult,
): Promise<void> {
  const claimed = await claim(deps, gymId, documents);
  if (claimed === null) return;
  const owners = await repo.ownersToTell(deps.sql, gymId);
  const reviewLink = `${deps.mail.webOrigin}/console/${encodeURIComponent(claimed.business.slug)}/settings#${SETTINGS_ANCHOR}`;
  let sent = 0;
  for (const owner of owners) {
    try {
      await deps.mail.transport.send(
        termsNoticeEmail({ to: owner.email, ownerName: owner.name, businessName: claimed.business.name, documents: claimed.documents, reviewLink }),
      );
      sent += 1;
    } catch (err) {
      // Never the address.
      deps.log.error(
        { event: "orgs.business_terms_notice.email_failed", gymId, errName: err instanceof Error ? err.name : typeof err },
        "an email about new Business Terms could not be sent",
      );
    }
  }
  if (sent === 0) {
    await repo.releaseNotices(deps.sql, gymId, claimed.claimedAt);
    if (owners.length === 0) {
      deps.log.info({ event: "orgs.business_terms_notice.nobody_to_email", gymId }, "a business has no owner who can be emailed about new Business Terms");
    }
    result.notSent += 1;
    return;
  }
  if ((await repo.markNoticesSent(deps.sql, gymId, claimed.claimedAt, sent)) === 0) {
    // Another run took the claim over while this one sent.
    deps.log.info({ event: "orgs.business_terms_notice.sent_not_marked", gymId }, "an email about new Business Terms went under a claim no longer held");
    return;
  }
  result.told += 1;
  result.emails += sent;
}

export async function sweepBusinessTermsNotices(
  deps: BusinessTermsNoticeDeps,
  opts: BusinessTermsNoticeOptions = {},
): Promise<BusinessTermsNoticeResult> {
  const documents = opts.documents ?? BUSINESS_DOCUMENTS;
  const result: BusinessTermsNoticeResult = { due: 0, told: 0, emails: 0, notSent: 0, failed: 0 };
  const current = BUSINESS_DOCUMENT_KEYS.map((key) => ({ document: BUSINESS_DOCUMENT_STORED[key], version: documents[key].version }));
  const due = await repo.dueBusinesses(deps.sql, current, opts.gymIds ?? null);
  result.due = due.length;
  for (const gymId of due) {
    try {
      await tellBusiness(deps, gymId, documents, result);
    } catch (err) {
      // Tried again on the next run; a claim left behind is taken again once it is an hour old.
      result.failed += 1;
      deps.log.error(
        { event: "orgs.business_terms_notice.business_failed", gymId, errName: err instanceof Error ? err.name : typeof err },
        "a business could not be told about new Business Terms",
      );
    }
  }
  deps.log.info({ ...result, event: "orgs.business_terms_notice.finished" }, "business terms notices finished");
  return result;
}
