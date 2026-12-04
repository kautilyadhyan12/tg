// KWAZO's Business Terms and Data Processing Agreement accepted for a business (ROADMAP Stage 4 item 15c): the only file
// that reads or writes `gym_business_agreements` apart from Create's own transaction (orgs/repo.createOrgAttempt).
import type { Sql, TransactionSql } from "postgres";
import { BUSINESS_DOCUMENT_KEYS, BUSINESS_DOCUMENT_STORED, type BusinessAgreed } from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

export interface AcceptanceRow {
  document: string;
  version: string;
  acceptedAt: Date;
  /** The owner's name while their account is active; null once it is deleted or being deleted. */
  acceptedBy: string | null;
}

/** Every acceptance this business has, the newest first. A business holds a few rows: two for each version. */
export async function readAcceptances(sql: SqlOrTx, gymId: string): Promise<AcceptanceRow[]> {
  const rows = await sql<{ document: string; version: string; accepted_at: Date; accepted_by: string | null }[]>`
    SELECT a.document, a.version, a.accepted_at,
           CASE WHEN u.status = 'active' THEN u.display_name END AS accepted_by
    FROM gym_business_agreements a
    JOIN users u ON u.id = a.accepted_by
    WHERE a.gym_id = ${gymId}
    ORDER BY a.accepted_at DESC, a.id`;
  return rows.map((r) => ({ document: r.document, version: r.version, acceptedAt: r.accepted_at, acceptedBy: r.accepted_by }));
}

/** The business accepts these versions. A version it already accepted keeps its first row, so the same press twice, or
 *  two owners at once, record it once. Returns how many rows were new. */
export async function insertAcceptances(tx: TransactionSql, gymId: string, userId: string, agreed: BusinessAgreed): Promise<number> {
  let added = 0;
  for (const key of BUSINESS_DOCUMENT_KEYS) {
    const rows = await tx`
      INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by)
      VALUES (${gymId}, ${BUSINESS_DOCUMENT_STORED[key]}, ${agreed[key]}, ${userId})
      ON CONFLICT (gym_id, document, version) DO NOTHING
      RETURNING id`;
    added += rows.length;
  }
  return added;
}
