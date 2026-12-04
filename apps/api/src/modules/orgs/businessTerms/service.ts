// KWAZO's Business Terms and Data Processing Agreement accepted for a business (ROADMAP Stage 4 item 15c).
//
// Only an owner of the business, a co-owner included, reads or accepts them (Business Terms 15.1, "Account Owner"):
// anybody else on the staff is refused, and a stranger gets the same 404 as for a business that does not exist. One
// owner's Accept is the business's. Nobody is ever blocked: the Terms say continued use after a version's date is
// acceptance (12.2), so the console only asks.
import type { Sql } from "postgres";
import {
  BUSINESS_DOCUMENTS,
  BUSINESS_DOCUMENT_KEYS,
  BUSINESS_DOCUMENT_STORED,
  BUSINESS_TERMS_CHANGED_MESSAGE,
  businessTermsResponseSchema,
  isBusinessAgreedCurrent,
  type BusinessAgreed,
  type BusinessTermsResponse,
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { OrgsError, requireStaff } from "../service.js";
import * as repo from "./repo.js";

export interface BusinessTermsDeps {
  sql: Sql;
}

/** The business's own owners only. */
async function requireOwner(deps: BusinessTermsDeps, gymId: string, userId: string): Promise<void> {
  const { role, org } = await requireStaff(deps, gymId, userId);
  if (role !== "owner") {
    throw new OrgsError(403, "forbidden", `Only an owner of ${org.name} can accept KWAZO's Business Terms for it.`);
  }
}

/** A dotted version as numbers, so "10" is newer than "9". */
function versionOrder(a: string, b: string): number {
  const [aMajor = 0, aMinor = 0] = a.split(".").map(Number);
  const [bMajor = 0, bMinor = 0] = b.split(".").map(Number);
  return aMajor - bMajor || aMinor - bMinor;
}

export function toResponse(rows: readonly repo.AcceptanceRow[]): BusinessTermsResponse {
  const documents = BUSINESS_DOCUMENT_KEYS.map((key) => {
    const current = BUSINESS_DOCUMENTS[key];
    const mine = rows
      .filter((r) => r.document === BUSINESS_DOCUMENT_STORED[key])
      .sort((a, b) => versionOrder(b.version, a.version) || b.acceptedAt.getTime() - a.acceptedAt.getTime());
    const newest = mine[0];
    return {
      key,
      version: current.version,
      updatedOn: current.updatedOn,
      accepted: newest === undefined ? null : { version: newest.version, at: newest.acceptedAt.toISOString(), by: newest.acceptedBy },
    };
  });
  return businessTermsResponseSchema.parse({
    businessTerms: {
      documents,
      toAccept: documents.some((d) => d.accepted?.version !== d.version),
      acceptedBefore: rows.length > 0,
    },
  });
}

export async function getBusinessTerms(deps: BusinessTermsDeps, userId: string, gymId: string): Promise<BusinessTermsResponse> {
  await requireOwner(deps, gymId, userId);
  return toResponse(await repo.readAcceptances(deps.sql, gymId));
}

/** An owner accepts the versions they were shown, which must be today's. The same versions again record nothing new. */
export async function acceptBusinessTerms(
  deps: BusinessTermsDeps,
  userId: string,
  gymId: string,
  agreed: BusinessAgreed,
): Promise<BusinessTermsResponse> {
  await requireOwner(deps, gymId, userId);
  if (!isBusinessAgreedCurrent(agreed)) throw new OrgsError(409, "business_terms_changed", BUSINESS_TERMS_CHANGED_MESSAGE);
  const rows = await deps.sql.begin(async (tx) => {
    // Read again, and held until this commits: an owner removed or made a manager at the same moment accepts nothing.
    const still = await tx`SELECT 1 FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId} AND role = 'owner' FOR SHARE`;
    if (still.length === 0) throw new OrgsError(403, "forbidden", "Only an owner of this business can accept KWAZO's Business Terms for it.");
    const added = await repo.insertAcceptances(tx, gymId, userId, agreed);
    if (added > 0) {
      await insertAudit(tx, {
        actorUserId: userId,
        gymId,
        action: "org.business_terms_accepted",
        targetType: "gym",
        targetId: gymId,
        meta: { businessTerms: agreed.businessTerms, dataAgreement: agreed.dataAgreement },
      });
    }
    return await repo.readAcceptances(tx, gymId);
  });
  return toResponse(rows);
}
