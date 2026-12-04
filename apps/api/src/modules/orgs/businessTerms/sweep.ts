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
// the claim back and the next run tries again, with a new day. An email that reached some owners and not others is
// marked sent and keeps the others' account ids, never their addresses: each later run claims them (`repo.claimRetries`)
// and emails them the same day while it is still 30 days or more away (`notice.stillInTime`), then forgets them. A claim
// an hour old with nothing marked is taken again (a second email over none). Claims are stamped by the database's clock,
// and the day is worked out from that stamp. A send whose answer never came (a timeout) counts as not sent, though it may
// have gone: with one owner, the next run may email again naming a later day, which is the day that applies and the one
// the console shows. A business with no owner who can be emailed gets no claim, forgets any owner an earlier email
// missed, and is counted in the run's last line. One business's fault never stops the others; the worker fails the run so it is seen and retried.
//
// The worker runs it hourly (`worker.ts`), from the invitations' sender, never the sign-in codes'.
import type { Sql } from "postgres";
import { BUSINESS_DOCUMENTS, BUSINESS_DOCUMENT_KEYS, BUSINESS_DOCUMENT_STORED, type BusinessDocumentFacts, type BusinessDocumentKey } from "@app/shared";
import type { EmailTransport } from "../../../email/resend.js";
import { termsNoticeEmail, type NoticeDocument } from "./email.js";
import { documentsToTell, stillInTime, takesEffectOn } from "./notice.js";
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
  /** Businesses with an owner this run's email did not reach; tried again next run. */
  notSent: number;
  /** Businesses with no owner who can be emailed (an active account with a proved address); asked again next run. */
  noOwner: number;
  /** Businesses whose step raised. */
  failed: number;
}

const STORED_TO_KEY = new Map<string, BusinessDocumentKey>(BUSINESS_DOCUMENT_KEYS.map((key) => [BUSINESS_DOCUMENT_STORED[key], key]));

/** A document an email went about, with the owners it did not reach. */
type Retry = { document: NoticeDocument; ownerIds: readonly string[] };

type Claimed = {
  business: repo.NoticeBusiness;
  claimedAt: Date;
  /** Documents no owner has been emailed about: every owner is. */
  fresh: NoticeDocument[];
  retries: Retry[];
  /** Owners not reached before it was too late to give them 30 days. */
  gaveUp: string[];
};

/** A claimed row as the email names it, or null when its version is not the one to tell now. */
function noticeDocument(
  row: { document: string; version: string; takesEffectOn: string },
  documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>,
): NoticeDocument | null {
  const key = STORED_TO_KEY.get(row.document);
  if (key === undefined || documents[key].version !== row.version) return null;
  return { key, version: row.version, changes: documents[key].changes, takesEffectOn: row.takesEffectOn };
}

const byKey = (a: NoticeDocument, b: NoticeDocument): number => BUSINESS_DOCUMENT_KEYS.indexOf(a.key) - BUSINESS_DOCUMENT_KEYS.indexOf(b.key);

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
    const fresh = held.flatMap((row) => noticeDocument(row, documents) ?? []).sort(byKey);
    const retries: Retry[] = [];
    const gaveUp: string[] = [];
    for (const row of await repo.claimRetries(tx, gymId, at, CLAIM_STALE_MS)) {
      const document = noticeDocument(row, documents);
      if (document !== null && keys.includes(document.key) && stillInTime(row.takesEffectOn, at, business.timezone)) {
        retries.push({ document, ownerIds: row.retryOwnerIds });
        continue;
      }
      // Too late to give them 30 days, or no longer waiting: never emailed now.
      if (document !== null && keys.includes(document.key)) gaveUp.push(...row.retryOwnerIds);
      await repo.setRetries(tx, gymId, at, row, 0, []);
    }
    return fresh.length === 0 && retries.length === 0 && gaveUp.length === 0 ? null : { business, claimedAt: at, fresh, retries, gaveUp: [...new Set(gaveUp)] };
  });
}

/** One business: claimed, one email to each owner naming what is new to them, marked. */
async function tellBusiness(
  deps: BusinessTermsNoticeDeps,
  gymId: string,
  documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>,
  result: BusinessTermsNoticeResult,
): Promise<void> {
  const owners = await repo.ownersToTell(deps.sql, gymId);
  if (owners.length === 0) {
    // Owners an earlier email missed are no longer owners, or can no longer be emailed: forgotten, as below.
    await repo.forgetRetries(deps.sql, gymId, CLAIM_STALE_MS);
    result.noOwner += 1;
    return;
  }
  const claimed = await claim(deps, gymId, documents);
  if (claimed === null) return;
  if (claimed.gaveUp.length > 0) {
    deps.log.error(
      { event: "orgs.business_terms_notice.owners_not_reached", gymId, userIds: claimed.gaveUp },
      "owners an email about new Business Terms did not reach were not reached in time",
    );
  }
  const reviewLink = `${deps.mail.webOrigin}/console/${encodeURIComponent(claimed.business.slug)}/settings#${SETTINGS_ANCHOR}`;
  const reached = new Set<string>();
  const missed: string[] = [];
  for (const owner of owners) {
    const theirs = [...claimed.fresh, ...claimed.retries.filter((r) => r.ownerIds.includes(owner.id)).map((r) => r.document)].sort(byKey);
    if (theirs.length === 0) continue;
    try {
      await deps.mail.transport.send(
        termsNoticeEmail({ to: owner.email, ownerName: owner.name, businessName: claimed.business.name, documents: theirs, reviewLink }),
      );
      reached.add(owner.id);
    } catch (err) {
      missed.push(owner.id);
      // Never the address.
      deps.log.error(
        { event: "orgs.business_terms_notice.email_failed", gymId, userId: owner.id, errName: err instanceof Error ? err.name : typeof err },
        "an email about new Business Terms could not be sent",
      );
    }
  }
  let held = true;
  if (claimed.fresh.length > 0) {
    if (reached.size === 0) await repo.releaseNotices(deps.sql, gymId, claimed.claimedAt);
    else held = (await repo.markNoticesSent(deps.sql, gymId, claimed.claimedAt, reached.size, missed)) > 0;
  }
  // An owner who is no longer one, or can no longer be emailed, is forgotten.
  const current = new Set(owners.map((o) => o.id));
  for (const retry of claimed.retries) {
    const row = { document: BUSINESS_DOCUMENT_STORED[retry.document.key], version: retry.document.version };
    const now = retry.ownerIds.filter((id) => reached.has(id)).length;
    const still = retry.ownerIds.filter((id) => current.has(id) && !reached.has(id));
    held = (await repo.setRetries(deps.sql, gymId, claimed.claimedAt, row, now, still)) && held;
  }
  if (!held) {
    // Another run took the claim over while this one sent.
    deps.log.info({ event: "orgs.business_terms_notice.sent_not_marked", gymId }, "an email about new Business Terms went under a claim no longer held");
    return;
  }
  if (reached.size > 0) result.told += 1;
  result.emails += reached.size;
  if (missed.length > 0) result.notSent += 1;
}

export async function sweepBusinessTermsNotices(
  deps: BusinessTermsNoticeDeps,
  opts: BusinessTermsNoticeOptions = {},
): Promise<BusinessTermsNoticeResult> {
  const documents = opts.documents ?? BUSINESS_DOCUMENTS;
  const result: BusinessTermsNoticeResult = { due: 0, told: 0, emails: 0, notSent: 0, noOwner: 0, failed: 0 };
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
