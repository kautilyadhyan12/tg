// THE WORST THING THE BUSINESS TERMS AND THE DATA PROCESSING AGREEMENT COULD DO TO A REAL PERSON (ROADMAP Stage 4
// item 15a): promise a business, and through it its members, something the app does not do: a deletion period that
// is not the sweep's, a company that receives members' details and is not named, a security measure the code does
// not have, or an audit or certificate KWAZO has never had. So the two documents are held here to the code's own
// numbers, lists and files, from outside the documents, and a change to the list of companies fails until the
// agreement's version moves (the version is what asks a business's owner to agree again, 15c).
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BACKUP_KEEP_DAYS,
  BACKUP_MOST_DAYS,
  BUSINESS_DOCUMENTS,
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
    expect(OUTSIDE_SERVICES.filter((s) => !s.businessData).map((s) => s.id)).toEqual(["openai", "google_sign_in", "openfreemap", "openstreetmap", "paddle_razorpay"]);
  });

  it("a change to that list fails here until the agreement's version moves, so every business's owner is asked again", () => {
    expect({ version: BUSINESS_DOCUMENTS.dataAgreement.version, companies: OUTSIDE_SERVICES.filter((s) => s.businessData).map((s) => s.name), host: LEGAL_FACTS.hosting }).toEqual({
      version: "1",
      companies: ["Resend", "Google Firebase", "Cloudflare", "Sentry", "Square"],
      host: { company: "Amazon Web Services (AWS)", place: "Sydney, Australia" },
    });
  });

  it("every period they give is the one the app keeps: the trial, the inactive business's deletion and its two notices, the backups", () => {
    const terms = text(businessTerms());
    const dpa = text(dataProcessingAgreement());
    expect(terms).toContain(`(${String(GYM_TRIAL_DAYS)}) days`);
    for (const doc of [terms, dpa]) {
      expect(doc).toContain(`(${String(GONE_AFTER_MONTHS)}) consecutive months`);
      expect(doc).toContain(`(${String(FIRST_NOTICE_DAYS)}) days`);
      expect(doc).toContain(`(${String(LAST_NOTICE_DAYS)}) days`);
    }
    expect(dpa).toContain(`(${String(BACKUP_KEEP_DAYS)}) days`);
    expect(dpa).toContain(`(${String(BACKUP_MOST_DAYS)}) days`);
    expect(dpa).toContain(LEGAL_FACTS.hosting?.place ?? "(no place chosen)");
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
      { claim: "verified against that business", file: "apps/api/src/modules/orgs/service.ts", shows: /export (async )?function holdsPrivilege/ },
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
      for (const m of text(doc).matchAll(/(?<!its )Sections? (\d+(?:\.\d+)?)( of the (?:Business Terms|Data Processing Agreement))?/g)) {
        const target = m[2] === undefined ? mine : other;
        if (!target.defined.has(m[1] ?? "")) missing.push(`${doc.title}: ${m[0]}`);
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

describe("all five documents name KWAZO in the standard form (Kd, 2026-12-03)", () => {
  const docs = [privacyPolicy(), termsOfUse(), washingtonHealthDataPolicy(), businessTerms(), dataProcessingAgreement()];

  it("the three everybody accepts open with KWAZO, the two contracts with the person trading as KWAZO; never a sole proprietor", () => {
    for (const d of docs.slice(0, 3)) expect(d.lead.join(" ")).toContain(KWAZO_IS);
    for (const d of docs.slice(3)) expect(d.lead[0]).toContain(`between ${KWAZO_PARTY}, and the`);
    expect(KWAZO_IS).toContain(`${LEGAL_OWNER}, trading as KWAZO`);
    expect(KWAZO_PARTY).toContain(`${LEGAL_OWNER}, trading as KWAZO`);
    expect(docs.filter((d) => /sole proprietor/i.test(text(d))).map((d) => d.title)).toEqual([]);
  });

  it("none calls KWAZO a health app", () => {
    expect(docs.filter((d) => /health app|medical app|health application/i.test(text(d))).map((d) => d.title)).toEqual([]);
  });

  it("each business document carries its own version and date", () => {
    expect(businessTerms().version).toBe(BUSINESS_DOCUMENTS.businessTerms.version);
    expect(businessTerms().updatedOn).toBe(BUSINESS_DOCUMENTS.businessTerms.updatedOn);
    expect(dataProcessingAgreement().version).toBe(BUSINESS_DOCUMENTS.dataAgreement.version);
    expect(dataProcessingAgreement().updatedOn).toBe(BUSINESS_DOCUMENTS.dataAgreement.updatedOn);
  });
});
