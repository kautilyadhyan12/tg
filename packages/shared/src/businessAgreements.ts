// KWAZO's Business Terms and Data Processing Agreement, accepted for a business (ROADMAP Stage 4 item 15c).
//
// The person who presses Create ticks one box for both documents, and becomes the business's owner. When a document's
// version moves (`BUSINESS_DOCUMENTS` in legalBusiness.ts), or for a business made before 15c, its owners are asked on
// Overview; one owner's Accept is the business's. Only an owner, a co-owner included, may accept (Business Terms 15.1).
// A business that accepted an earlier version also has its owners emailed, and the new version takes effect for it at
// least 30 days after that email (15d).
//
// The request carries the versions the person was shown: the server keeps them only when they are the current ones, so
// a page left open across a change can never record a version nobody read.
import { z } from "zod";

/** The two documents, by `BUSINESS_DOCUMENTS`' own keys, in the order they are shown. */
export const BUSINESS_DOCUMENT_KEYS = ["businessTerms", "dataAgreement"] as const;
export type BusinessDocumentKey = (typeof BUSINESS_DOCUMENT_KEYS)[number];

/** What the database keeps for each (`gym_business_agreements.document`). */
export const BUSINESS_DOCUMENT_STORED: Readonly<Record<BusinessDocumentKey, "business_terms" | "data_agreement">> = {
  businessTerms: "business_terms",
  dataAgreement: "data_agreement",
};

/** A document's version: "1", "2", "2.1". The database holds the same CHECK. */
export const businessDocumentVersionSchema = z.string().regex(/^[0-9]{1,4}(\.[0-9]{1,4})?$/);

/** The version of each document the person was shown when they ticked or pressed Accept. */
export const businessAgreedSchema = z
  .object({
    businessTerms: businessDocumentVersionSchema,
    dataAgreement: businessDocumentVersionSchema,
  })
  .strict();
export type BusinessAgreed = z.infer<typeof businessAgreedSchema>;

/** POST /v1/orgs/:gymId/business-terms: an owner accepts the current versions for the business. */
export const acceptBusinessTermsRequestSchema = z.object({ agreed: businessAgreedSchema }).strict();
export type AcceptBusinessTermsRequest = z.infer<typeof acceptBusinessTermsRequestSchema>;

/** One acceptance: when, and the name of the owner who accepted (null for an account since deleted). */
export const businessAcceptanceSchema = z.object({
  version: businessDocumentVersionSchema,
  at: z.iso.datetime(),
  by: z.string().nullable(),
});
export type BusinessAcceptance = z.infer<typeof businessAcceptanceSchema>;

/** GET and POST /v1/orgs/:gymId/business-terms, for the business's owners only. */
export const businessTermsResponseSchema = z.object({
  businessTerms: z.object({
    documents: z.array(
      z.object({
        key: z.enum(BUSINESS_DOCUMENT_KEYS),
        /** The current version and the day it took effect. */
        version: businessDocumentVersionSchema,
        updatedOn: z.iso.date(),
        /** What the current version changes, in one sentence; null for the first version (15d). */
        changes: z.string().max(300).nullable(),
        /** The newest version this business accepted (the current one, or an earlier one), or null for none. */
        accepted: businessAcceptanceSchema.nullable(),
        /** The day the current version takes effect for THIS business, once its owners were emailed about it (15d): at
         *  least 30 days after the email, never before `updatedOn`. Null when the business accepted it, never accepted
         *  any version, or has not been told yet. */
        takesEffectOn: z.iso.date().nullable(),
      }),
    ),
    /** A current version is not accepted yet: Overview asks the owners. */
    toAccept: z.boolean(),
    /** The business has accepted some version before: "have changed", not "accept" for the first time. */
    acceptedBefore: z.boolean(),
  }),
});
export type BusinessTermsResponse = z.infer<typeof businessTermsResponseSchema>;

/** The refusal when the versions sent are not the current ones (409 `business_terms_changed`). */
export const BUSINESS_TERMS_CHANGED_MESSAGE =
  "KWAZO's Business Terms or Data Processing Agreement changed while this page was open. Reload the page to read the new version.";
