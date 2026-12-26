// THE WORST THING THE BUSINESS TERMS AND THE DATA PROCESSING AGREEMENT COULD DO TO A REAL PERSON (ROADMAP Stage 4
// item 15a): promise a business, and through it its members, something the app does not do: a deletion period that
// is not the sweep's, a company that receives members' details and is not named, a security measure the code does
// not have, or an audit or certificate KWAZO has never had. So the two documents are held here to the code's own
// numbers, lists and files, from outside the documents, and a change to the list of companies fails until the
// agreement's version moves (the version is what asks a business's owner to agree again, 15c).
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APPLE_PUSH_AGREEMENT,
  BACKUP_KEEP_DAYS,
  BACKUP_MOST_DAYS,
  BILLING_STAFF_WORDS,
  BUSINESS_DOCUMENTS,
  BUSINESS_TERMS_NOTICE_DAYS,
  GYM_GONE_NOTICE_PRIVILEGES,
  GYM_TRIAL_DAYS,
  KWAZO_IS,
  KWAZO_PARTY,
  LEGAL_FACTS,
  LEGAL_OWNER,
  OUTSIDE_SERVICES,
  SUBPROCESSOR_HEADQUARTERS,
  businessTerms,
  dataProcessingAgreement,
  privacyPolicy,
  termsOfUse,
  washingtonHealthDataPolicy,
  type LegalDocument,
  type LegalSection,
} from "@app/shared";
import { FIRST_NOTICE_DAYS, GONE_AFTER_MONTHS, LAST_NOTICE_DAYS } from "../src/modules/orgs/goneForGood/sweep.js";

const text = (d: LegalDocument): string => JSON.stringify(d);
const section = (d: LegalDocument, id: string): LegalSection => {
  const found = d.sections.find((s) => s.id === id);
  if (found === undefined) throw new Error(`no section ${id}`);
  return found;
};
/** The text of numbered clause `n` ("8.7"), wherever it is in the document. */
const clause = (d: LegalDocument, n: string): string => {
  for (const s of d.sections) for (const b of s.blocks) if (b.kind === "p" && b.text.startsWith(`${n}. `)) return b.text;
  throw new Error(`no clause ${n}`);
};
const listItem = (d: LegalDocument, id: string, start: string): string => {
  for (const b of section(d, id).blocks) {
    if (b.kind !== "list") continue;
    const hit = b.items.find((i) => i.startsWith(start));
    if (hit !== undefined) return hit;
  }
  throw new Error(`no item "${start}" in ${id}`);
};
/** "(30) days" as a pattern, the number in figures after its words. */
const days = (n: number): string => `[a-z-]+ \\(${String(n)}\\) days`;
const repoFile = (path: string): string => {
  const url = new URL(`../../../${path}`, import.meta.url);
  return existsSync(url) ? readFileSync(url, "utf8") : "";
};

describe("the Business Terms and the Data Processing Agreement say only what KWAZO does", () => {
  it("every company that can receive a person's details, and the server's host, is on the agreement's list of subprocessors", () => {
    const table = section(dataProcessingAgreement(), "subprocessors").blocks.find((b) => b.kind === "table");
    if (table?.kind !== "table") throw new Error("the subprocessors section has no table");
    const listed = table.rows.map((r) => r[0]);
    const host = LEGAL_FACTS.hosting?.company ?? "(no host chosen)";
    const business = OUTSIDE_SERVICES.filter((s) => s.businessData);
    expect(listed).toEqual([host, ...business.map((s) => s.name)]);
    // What each one does and receives is the Privacy Policy's own sentence, so the two can never say different things.
    for (const s of business) expect(table.rows).toContainEqual([s.name, s.forWhat, s.gets, SUBPROCESSOR_HEADQUARTERS[s.id]]);
    expect(business.filter((s) => (SUBPROCESSOR_HEADQUARTERS[s.id] ?? "") === "").map((s) => s.id)).toEqual([]);
    // Those not listed serve people's own accounts or KWAZO's own billing, never a business's records.
    expect(OUTSIDE_SERVICES.filter((s) => !s.businessData).map((s) => s.id)).toEqual(["openai", "google_sign_in", "apple_sign_in", "openfreemap", "paddle_razorpay", "revenuecat"]);
  });

  // Security H1 of the two passes over the iPhone (41k-iii): `push/repo.ts` hands Apple a business's own notifications only
  // from this version, or this day. While version 2 is the current one, both are the document's own.
  it("the version and day Apple may carry a business's notifications from are the agreement's that first lists Apple", () => {
    expect(OUTSIDE_SERVICES.find((s) => s.id === "apple_push")?.businessData).toBe(true);
    const { version, updatedOn } = BUSINESS_DOCUMENTS.dataAgreement;
    expect(Number(version)).toBeGreaterThanOrEqual(APPLE_PUSH_AGREEMENT.version);
    if (version === "2") expect(APPLE_PUSH_AGREEMENT).toEqual({ version: 2, from: updatedOn });
  });

  it("a change to that list fails here until the agreement's version moves, so every business's owner is asked again", () => {
    expect({ version: BUSINESS_DOCUMENTS.dataAgreement.version, companies: OUTSIDE_SERVICES.filter((s) => s.businessData).map((s) => s.name), host: LEGAL_FACTS.hosting }).toEqual({
      version: "2",
      companies: ["Resend", "Google Firebase", "Apple Push Notification service", "Cloudflare", "Sentry", "Square"],
      host: { company: "Amazon Web Services (AWS)", place: "Sydney, Australia" },
    });
  });

  it("every period they give is the one the app keeps, in the clause that gives it: the trial, the inactive business's deletion and its two notices, the backups", () => {
    const terms = businessTerms();
    const dpa = dataProcessingAgreement();
    expect(clause(terms, "3.1")).toMatch(new RegExp(`for ${days(GYM_TRIAL_DAYS)}`));
    for (const inactive of [clause(terms, "8.7"), clause(dpa, "10.3")]) {
      expect(inactive).toMatch(new RegExp(`for [a-z-]+ \\(${String(GONE_AFTER_MONTHS)}\\) consecutive months`));
      expect(inactive).toMatch(new RegExp(`at least ${days(FIRST_NOTICE_DAYS)}, and again at least ${days(LAST_NOTICE_DAYS)}, before the deletion date`));
    }
    const backups = listItem(dpa, "security", "Backups:");
    expect(backups).toMatch(new RegExp(`retained for ${days(BACKUP_KEEP_DAYS)}`));
    expect(backups).toMatch(new RegExp(`erased from all backup copies within ${days(BACKUP_MOST_DAYS)}`));
    expect(clause(dpa, "10.1")).toMatch(new RegExp(`erased from all backup copies within ${days(BACKUP_MOST_DAYS)}`));
    expect(text(dpa)).toContain(LEGAL_FACTS.hosting?.place ?? "(no place chosen)");
    // A new version: the owners are emailed this many days before it takes effect (15d, `businessTerms/notice.ts`).
    expect(clause(terms, "12.2")).toMatch(new RegExp(`at least ${days(BUSINESS_TERMS_NOTICE_DAYS)} before it takes effect, by email to the Account Owner`));
    expect(clause(dpa, "5.2")).toMatch(new RegExp(`at least ${days(BUSINESS_TERMS_NOTICE_DAYS)} before the change takes effect`));
    expect(clause(dpa, "5.2")).toContain("notifying the Account Owner by email");
  });

  it("the business answers for the taxes it enters, KWAZO gives no tax advice, and its own tax numbers are the one government number it may enter (30a-i)", () => {
    const taxes = clause(businessTerms(), "4.4");
    expect(taxes).toContain("Customer is responsible for the tax names, tax rates, and tax numbers that it enters into the Services and for the taxes that it charges its Members");
    expect(taxes).toContain("KWAZO calculates tax from the rates that Customer enters, and does not provide tax advice");
    const prohibited = clause(businessTerms(), "5.3");
    expect(prohibited).toContain("government identification numbers");
    expect(prohibited).toContain("Customer's own business tax registration numbers, entered to be shown on its receipts, are permitted.");
    // The sentence owners are emailed with names the clause that changed, and the one the version before it added.
    expect(BUSINESS_DOCUMENTS.businessTerms.changes).toMatch(/Section 4\.4.*Section 5\.6/);
  });

  it("the Billing Staff promised the inactive-business emails are the people the sweep emails, from one list of permissions", () => {
    const definition = clause(businessTerms(), "15.3");
    expect(Object.keys(BILLING_STAFF_WORDS).sort()).toEqual([...GYM_GONE_NOTICE_PRIVILEGES].sort());
    for (const p of GYM_GONE_NOTICE_PRIVILEGES) expect(definition).toContain(BILLING_STAFF_WORDS[p] ?? `(no words for ${p})`);
    for (const doc of [businessTerms(), dataProcessingAgreement()]) expect(text(doc)).toContain("notify Customer's Billing Staff by email");
    // The sweep reads that same list, never a copy of its own.
    const sweep = repoFile("apps/api/src/modules/orgs/goneForGood/sweep.ts");
    expect(sweep).toMatch(/for \(const p of GYM_GONE_NOTICE_PRIVILEGES\)/);
    expect(sweep).not.toMatch(/"billing\.manage"|"members\.confirm"/);
  });

  it("deleting a former member's record keeps what the agreement says it keeps, and nothing it says goes stays", () => {
    const body = /export async function deleteEntry\([\s\S]*?\r?\n}\r?\n/.exec(repoFile("apps/api/src/modules/orgs/memberList/repo.ts"))?.[0] ?? "";
    for (const kept of ["letGoOfDeskSignatures", "letGoOfAgreementSignatures", "keepPaidMemberships"]) expect(body, kept).toContain(`await ${kept}(`);
    expect(body).toMatch(/UPDATE gym_attendance SET entry_id = NULL[\s\S]*?user_id IS NOT NULL/);
    expect(body).toContain("onlyPast");
    const said = clause(dataProcessingAgreement(), "10.1");
    for (const words of ["record of a former Member", "waivers and membership agreements that the Member signed", "bills, payments, refunds, and receipts", "the Member's own KWAZO account"]) expect(said).toContain(words);
    expect(clause(dataProcessingAgreement(), "10.4")).toContain("or Customer deletes a Member's record");
  });

  it("every security measure the agreement names is in the code or the server's own runbook", () => {
    const measures = section(dataProcessingAgreement(), "security");
    const said = JSON.stringify(measures);
    // Each claim, and where the repository shows it is true. A claim with no evidence here is not written.
    const EVIDENCE: readonly { claim: string; file: string; shows: RegExp }[] = [
      { claim: "HTTPS", file: "RUNBOOK/test-server.md", shows: /Caddy makes its own certificates/ },
      { claim: "encrypted disk", file: "RUNBOOK/test-server.md", shows: /encrypted disk/ },
      { claim: "separate storage location", file: "RUNBOOK/test-server.md", shows: /S3 bucket `kwazo-backups/ },
      { claim: "firewalls restrict access", file: "RUNBOOK/test-server.md", shows: /AWS security group and `ufw`: 22, 80, 443 only/ },
      // The guard every business route calls answers 404 to anybody who is not that business's staff, and the route tests
      // prove it per route (CLAUDE.md §4: each route ships a stranger's test); this is one of them.
      { claim: "verified against that business", file: "apps/api/src/modules/orgs/service.ts", shows: /export async function requireStaff[\s\S]*?OrgsError\(404, "org_not_found"/ },
      { claim: "verified against that business", file: "apps/api/test/memberList.overdue.routes.test.ts", shows: /another gym's owner reads none of it/ },
      { claim: "Google Sign-In", file: "apps/api/src/modules/auth/routes.ts", shows: /app\.post\("\/v1\/auth\/google\/phone"/ },
      { claim: "cryptographic key", file: "RUNBOOK/test-server.md", shows: /SSH by key alone/ },
      { claim: "stored only in hashed form", file: "apps/api/src/modules/auth/codes.ts", shows: /codeHash: signInCodeHash\(/ },
      { claim: "httpOnly cookies", file: "apps/api/src/modules/auth/tokens.ts", shows: /httpOnly: true/ },
      { claim: "secure storage", file: "apps/mobile/src/session/keyStore.ts", shows: /SecureStore/ },
      { claim: "removed from error reports before they are sent", file: "apps/api/src/app.ts", shows: /captureException\(scrubbedForSentry\(/ },
      { claim: "are discarded and not stored", file: "packages/shared/src/memberList.ts", shows: /payment_card: "Not kept[\s\S]*bank_details[\s\S]*government_id[\s\S]*password_or_pin[\s\S]*medical: "Not kept/ },
      { claim: "audit log", file: "apps/api/src/db/schema/ops.ts", shows: /"audit_log"/ },
    ];
    expect(EVIDENCE.filter((e) => !said.includes(e.claim))).toEqual([]);
    expect(EVIDENCE.filter((e) => !e.shows.test(repoFile(e.file))).map((e) => e.file)).toEqual([]);
    // The Privacy Policy's security section (15b) names the measures that protect a person's own information: each is one
    // of the claims above, with the same evidence.
    const privacy = JSON.stringify(section(privacyPolicy(), "security"));
    const PRIVACY_CLAIMS = ["HTTPS", "encrypted disk", "separate storage location", "firewalls restrict access", "verified against that business", "cryptographic key", "stored only in hashed form", "httpOnly cookies", "secure storage", "removed from error reports before they are sent"];
    expect(PRIVACY_CLAIMS.filter((c) => !EVIDENCE.some((e) => e.claim === c))).toEqual([]);
    expect(PRIVACY_CLAIMS.filter((c) => !privacy.includes(c))).toEqual([]);
  });

  it("neither promises an audit, a certificate or insurance KWAZO does not have", () => {
    for (const doc of [businessTerms(), dataProcessingAgreement()]) {
      expect(text(doc)).not.toMatch(/SOC ?2|ISO ?27001|ISO\/IEC|independent (third[- ]party )?audit|certified|insur|uptime of|99\.\d/i);
    }
  });

  it("members' payments are Square's: Razorpay is named only for the business's own KWAZO plan, until its member payments are built (18f)", () => {
    const terms = businessTerms();
    const members = JSON.stringify(section(terms, "member-payments"));
    expect(members).toContain("Square");
    expect(members).not.toContain("Razorpay");
    expect(members).toContain("does not charge a commission");
    // A chargeback is answered in Square: the console shows it and its date, and has no way to answer it.
    expect(clause(terms, "4.4")).toContain("Customer responds to a chargeback in its Square account");
    expect(repoFile("apps/api/src/modules/orgs/payments/chargebacks.ts")).toMatch(/answers in Square/);
    expect(JSON.stringify(section(terms, "fees"))).toMatch(/Paddle[\s\S]*Merchant of Record[\s\S]*Razorpay/);
  });

  it("the Common Paper agreements each is built from are credited, with their version", () => {
    expect(text(businessTerms())).toContain("Common Paper Cloud Service Agreement Standard Terms Version 3.0");
    expect(text(businessTerms())).toContain("https://commonpaper.com/standards/cloud-service-agreement/3.0/");
    expect(text(dataProcessingAgreement())).toContain("Common Paper Data Processing Agreement Standard Terms Version 1.1");
    expect(text(dataProcessingAgreement())).toContain("https://commonpaper.com/standards/data-processing-agreement/1.1/");
  });
});

describe("every clause is numbered in order, and every reference names a clause that exists", () => {
  type Numbered = { defined: Set<string>; order: string[] };
  const numbered = (d: LegalDocument): Numbered => {
    const defined = new Set<string>();
    const order: string[] = [];
    for (const s of d.sections) {
      const head = /^(\d+)\. /.exec(s.heading)?.[1];
      if (head === undefined) continue;
      defined.add(head);
      const clauses = s.blocks.flatMap((b) => (b.kind === "p" ? [/^(\d+\.\d+)\. /.exec(b.text)?.[1]] : [])).filter((n): n is string => n !== undefined);
      expect(clauses, `section ${head}`).toEqual(clauses.map((_, i) => `${head}.${String(i + 1)}`));
      for (const c of clauses) defined.add(c);
      order.push(head);
    }
    return { defined, order };
  };
  const terms = businessTerms();
  const dpa = dataProcessingAgreement();
  const own = { terms: numbered(terms), dpa: numbered(dpa) };

  it("sections run 1, 2, 3 … and each section's clauses run N.1, N.2 …", () => {
    for (const { order } of [own.terms, own.dpa]) expect(order).toEqual(order.map((_, i) => String(i + 1)));
  });

  it("each 'Section x.y' points to a clause of the document it names", () => {
    const missing: string[] = [];
    const pairs: [LegalDocument, Numbered, Numbered][] = [[terms, own.terms, own.dpa], [dpa, own.dpa, own.terms]];
    for (const [doc, mine, other] of pairs) {
      // "Sections 3, 5, and 7": every number of the list, not only the first.
      for (const m of text(doc).matchAll(/(?<!its )Sections? (\d+(?:\.\d+)?(?:(?:,| and|, and) \d+(?:\.\d+)?)*)( of the (?:Business Terms|Data Processing Agreement))?/g)) {
        const target = m[2] === undefined ? mine : other;
        for (const n of (m[1] ?? "").split(/,? and |, /)) if (!target.defined.has(n)) missing.push(`${doc.title}: ${m[0]} (${n})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("the Business Terms' survival clause lists only clauses that exist", () => {
    const survival = JSON.stringify(section(terms, "term")).match(/\d+\.\d+\. Survival\.[^"]*/)?.[0] ?? "";
    expect(survival).not.toBe("");
    for (const n of survival.match(/\b\d+(?:\.\d+)?\b/g) ?? []) expect(own.terms.defined.has(n), n).toBe(true);
  });
});

describe("all five documents say who KWAZO is in law, in the standard form, never in their first sentence (Kd, 2026-12-03 and 2026-12-04)", () => {
  const docs = [privacyPolicy(), termsOfUse(), washingtonHealthDataPolicy(), businessTerms(), dataProcessingAgreement()];
  const blocksOf = (s: LegalSection): string => s.blocks.map((b) => (b.kind === "p" ? b.text : "")).join("\n");

  // The worst thing moving the name could do: leave a contract that no longer says who it is with. Each document names
  // the person trading as KWAZO, in full, where it defines KWAZO or gives its contact details.
  it.each([
    ["the Privacy Policy", privacyPolicy(), "contact", `16.1. KWAZO is provided by ${LEGAL_OWNER}, trading as KWAZO, based in India.`],
    ["the Terms of Use", termsOfUse(), "contact", `15.1. "KWAZO," "we," "us," and "our" in these Terms mean ${LEGAL_OWNER}, trading as KWAZO, based in India.`],
    ["the Washington policy", washingtonHealthDataPolicy(), "contact", `7.1. KWAZO is provided by ${LEGAL_OWNER}, trading as KWAZO, based in India.`],
    ["the Business Terms", businessTerms(), "definitions", `15.6. "KWAZO" means ${LEGAL_OWNER}, trading as KWAZO, based in India.`],
    ["the Data Processing Agreement", dataProcessingAgreement(), "definitions", `14.5. "KWAZO" means ${LEGAL_OWNER}, trading as KWAZO, based in India.`],
  ])("%s names the person trading as KWAZO", (_name, doc, id, line) => {
    expect(blocksOf(section(doc, id)).split("\n")).toContain(line);
    expect(KWAZO_PARTY).toBe("Kautilya Darshan Baruah, trading as KWAZO, based in India");
  });

  it("no first sentence names him, says where he is, or calls him a sole proprietor; the contracts are between KWAZO and the business", () => {
    for (const d of docs) expect(d.lead.join(" ")).not.toContain(LEGAL_OWNER);
    for (const d of docs) expect(d.lead.join(" ")).not.toContain("based in India");
    for (const d of docs.slice(0, 3)) expect(d.lead.join(" ")).toContain(KWAZO_IS);
    expect(businessTerms().lead[0]).toContain("form a binding agreement between KWAZO and the gym, fitness studio, or other fitness business");
    expect(dataProcessingAgreement().lead[0]).toContain("forms part of the Business Terms between KWAZO and the fitness business that has accepted those Terms");
    expect(docs.filter((d) => /sole proprietor/i.test(text(d))).map((d) => d.title)).toEqual([]);
  });

  it("none calls KWAZO a health app", () => {
    expect(docs.filter((d) => /health app|medical app|health application/i.test(text(d))).map((d) => d.title)).toEqual([]);
  });

  it("a new version says what changes in one whole sentence, for the owners' email and the console; the first says nothing (15d)", () => {
    for (const doc of Object.values(BUSINESS_DOCUMENTS)) {
      if (doc.version === "1") expect(doc.changes).toBeNull();
      else expect(doc.changes ?? "").toMatch(/^[A-Z].{10,240}\.$/);
    }
  });

  it("each business document carries its own version and date", () => {
    expect(businessTerms().version).toBe(BUSINESS_DOCUMENTS.businessTerms.version);
    expect(businessTerms().updatedOn).toBe(BUSINESS_DOCUMENTS.businessTerms.updatedOn);
    expect(dataProcessingAgreement().version).toBe(BUSINESS_DOCUMENTS.dataAgreement.version);
    expect(dataProcessingAgreement().updatedOn).toBe(BUSINESS_DOCUMENTS.dataAgreement.updatedOn);
  });
});
