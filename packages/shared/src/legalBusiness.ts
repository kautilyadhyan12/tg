// KWAZO's two documents for the businesses that use it (ROADMAP Stage 4 item 15a): the Business Terms and the Data
// Processing Agreement. Built from Common Paper's free agreements (Kd, 2026-10-23, rulings/2026-10-23-18u-i.md), each
// credited at its foot as their licence asks, and written to read as a fitness business's own adviser would want:
// standard clause language, KWAZO's commitments first, balanced obligations (Kd, 2026-12-03, rulings/2026-12-03-15a.md).
//
// They say only what is true. Every period below is read from the number the app itself uses, the list of
// subprocessors from the Privacy Policy's own list, and every security measure is tied to the code or the server's
// runbook by apps/api/test/legalBusiness.unit.test.ts. A business's owner agrees to a VERSION (15c): a change to what a
// document promises moves its version, and the test fails when the list of subprocessors changes and the version has not.
import {
  BACKUP_KEEP_DAYS,
  BACKUP_MOST_DAYS,
  KWAZO_PARTY,
  LEGAL_FACTS,
  LEGAL_OWNER,
  LEGAL_PATHS,
  OUTSIDE_SERVICES,
  type LegalBlock,
  type LegalDocument,
  type LegalFacts,
} from "./legal.js";
import { BUSINESS_DOCUMENT_KEYS, type BusinessAgreed, type BusinessDocumentKey } from "./businessAgreements.js";
import { GYM_TRIAL_DAYS } from "./orgs.js";
import { GYM_GONE_AFTER_MONTHS, GYM_GONE_FIRST_NOTICE_DAYS, GYM_GONE_LAST_NOTICE_DAYS, GYM_GONE_NOTICE_PRIVILEGES } from "./privacy.js";

/** One business document's version: its number, the day it takes effect (the date the document itself shows), and what
 *  changes from the version before, in one whole sentence the owners' email and the console show (15d); null for
 *  version 1. */
export interface BusinessDocumentFacts {
  version: string;
  updatedOn: string;
  changes: string | null;
}

/** How many days before a new version takes effect for a business its owners are told, by email and in the console
 *  (Business Terms 12.2, Data Processing Agreement 5.2; 15d). */
export const BUSINESS_TERMS_NOTICE_DAYS = 30;

/** Each business document's version. Moving a version asks every business's owner to agree again (15c) and emails
 *  the owners of every business that accepted an earlier one (15d); a wording fix that changes no right or duty keeps
 *  it. A new version's `updatedOn` is at least 33 days after it is published: a business is told within the hour, and
 *  its own day is never fewer than 31 whole days after that (`businessTerms/notice.ts`), so the document's date holds
 *  for everybody told on time. */
export const BUSINESS_DOCUMENTS: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>> = {
  // Version 2 (Q6; Kd, 2026-12-12, rulings/2026-12-12-q6-plan.md): the website a business publishes, from 2027-01-18.
  // Version 3 (30a-i; Kd, 2026-12-25, rulings/2026-12-25-30a-i.md): the business answers for its taxes. Its sentence
  // names Section 5.6 too, for a business that agreed to version 1 and was never told of version 2.
  businessTerms: {
    version: "3",
    updatedOn: "2027-02-08",
    changes:
      "Adds that the business is responsible for the tax names, tax rates and tax numbers it enters and that KWAZO does not give tax advice (Section 4.4), and keeps Section 5.6 on the website a business publishes through KWAZO.",
  },
  // Version 2 (41j-ii; Kd, 2026-12-16, rulings/2026-12-16-41j-ii.md): Apple carries the app's notifications to iPhones.
  dataAgreement: {
    version: "2",
    updatedOn: "2027-01-18",
    changes:
      "Adds Apple Push Notification service to the list of subprocessors: it delivers the app's notifications, such as your business's messages and payment notices, to your members' iPhones.",
  },
};

/** The first version of the Data Processing Agreement that lists Apple Push Notification service, and the document's own
 *  day for it: until it is in force for a business, none of that business's notifications goes to an iPhone (41k-iii). A
 *  later version keeps both as they are. */
export const APPLE_PUSH_AGREEMENT = { version: 2, from: "2027-01-18" } as const;

/** The versions a business accepts today, as Create and Accept send them (15c). */
export function businessAgreedNow(): BusinessAgreed {
  return { businessTerms: BUSINESS_DOCUMENTS.businessTerms.version, dataAgreement: BUSINESS_DOCUMENTS.dataAgreement.version };
}

/** Whether the versions a person was shown are the current ones; anything else is refused, never kept. */
export function isBusinessAgreedCurrent(agreed: BusinessAgreed): boolean {
  return BUSINESS_DOCUMENT_KEYS.every((key) => agreed[key] === BUSINESS_DOCUMENTS[key].version);
}

/** Where each subprocessor that can receive a business's data has its headquarters. The test requires an entry for
 *  every service the Data Processing Agreement lists. */
export const SUBPROCESSOR_HEADQUARTERS: Readonly<Record<string, string>> = {
  resend: "United States",
  firebase: "United States",
  apple_push: "United States",
  cloudflare: "United States",
  sentry: "United States",
  square: "United States; payments are processed by the Square company serving Customer's country",
};

const p = (text: string): LegalBlock => ({ kind: "p", text });
const list = (...items: string[]): LegalBlock => ({ kind: "list", items });

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** A number as contracts write it, in words then figures: "thirty (30)". Up to 99. */
function inWords(n: number): string {
  const word = n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)] ?? ""}${n % 10 === 0 ? "" : `-${ONES[n % 10] ?? ""}`}`;
  return `${word ?? String(n)} (${String(n)})`;
}

const supportLine = (facts: LegalFacts): string =>
  facts.supportEmail === null ? "the contact email address shown on the KWAZO website" : facts.supportEmail;

const hostPlace = (facts: LegalFacts): string =>
  facts.hosting === null ? "the hosting provider named in the Data Processing Agreement" : `${facts.hosting.company} in ${facts.hosting.place}`;

/** The console's own words for each permission "Billing Staff" holds (staffView.js), the people the inactive-business
 *  emails go to (GYM_GONE_NOTICE_PRIVILEGES). The test requires words for every permission on that list. */
export const BILLING_STAFF_WORDS: Readonly<Record<string, string>> = {
  "billing.manage": "to manage its KWAZO plan and billing",
  "members.confirm": "to keep its member list",
};
const billingStaffMay = (): string => {
  const words = GYM_GONE_NOTICE_PRIVILEGES.map((p) => BILLING_STAFF_WORDS[p] ?? p);
  return `${words.length === 2 ? "both " : ""}${words.join(" and ")}`;
};

/** The inactive-business clause, the same in both documents. */
const inactiveBusiness = (): string =>
  `If Customer has no paid KWAZO plan and none of its Staff has signed in for ${inWords(GYM_GONE_AFTER_MONTHS)} consecutive months, KWAZO may delete Customer's member list, enquiries from prospective Members, and pending Staff invitations. KWAZO will first notify Customer's Billing Staff by email at least ${inWords(GYM_GONE_FIRST_NOTICE_DAYS)} days, and again at least ${inWords(GYM_GONE_LAST_NOTICE_DAYS)} days, before the deletion date; if KWAZO holds no verified email address for any of them, no deletion takes place. Signing in or starting a plan at any time before that date cancels the deletion, and Members' own KWAZO accounts are not affected.`;

export function businessTerms(facts: LegalFacts = LEGAL_FACTS): LegalDocument {
  const support = supportLine(facts);
  return {
    title: "Business Terms",
    version: BUSINESS_DOCUMENTS.businessTerms.version,
    updatedOn: BUSINESS_DOCUMENTS.businessTerms.updatedOn,
    lead: [
      `These Business Terms ("Terms") form a binding agreement between KWAZO and the gym, fitness studio, or other fitness business that creates a business account on KWAZO or uses its business features ("Customer").`,
      "KWAZO is a software platform that helps fitness businesses manage their members and memberships, classes and bookings, check-ins, payments, and communication with members, together with the KWAZO member app. These Terms set out what KWAZO commits to provide, how fees and payments work, and the responsibilities of each party.",
      "The Data Processing Agreement forms part of these Terms and governs how KWAZO processes personal data on Customer's behalf. The individual who accepts these Terms for a business confirms that they are authorised to do so on its behalf. Capitalised terms have the meanings given in Section 15.",
    ],
    sections: [
      {
        id: "commitments",
        heading: "1. KWAZO's Commitments",
        blocks: [
          p("1.1. Ownership of Customer Data. As between the parties, Customer retains all rights in Customer Data. KWAZO uses Customer Data only to provide and support the Services for Customer, as set out in these Terms and the Data Processing Agreement."),
          p("1.2. No sale of Customer Data. KWAZO does not sell or rent Customer Data and does not use the contact details in Customer's member list for its own marketing."),
          p("1.3. Member payments. Payments that Members make through KWAZO are processed by Square and settled to Customer's own Square account. KWAZO does not hold Members' funds and does not charge a commission on them."),
          p("1.4. Access to Customer Data. Customer may export its member list and payment records from the KWAZO console at any time, and may obtain a copy of all of its Customer Data on request, as described in Section 8.6."),
          p("1.5. Security. KWAZO protects Customer Data with the technical and organisational measures described in the Data Processing Agreement, including encryption in transit and at rest, and will notify Customer of a security incident affecting Customer Data as that agreement provides."),
          p("1.6. Transparency for Members. KWAZO shares a Member's app information with Customer only as the KWAZO Privacy Policy and the Member's own choices permit."),
          p("1.7. Notice of changes. KWAZO will give Customer advance notice of any material change to these Terms, as set out in Section 12."),
          p("1.8. Refunds. KWAZO will refund any prepaid Fees covering the remainder of the billing period if Customer terminates these Terms for KWAZO's uncured material breach, because it does not accept a material change to these Terms, or because it objects to a new subprocessor, or if KWAZO discontinues a paid Service, as set out in Section 8.5."),
        ],
      },
      {
        id: "services",
        heading: "2. Use of the Services",
        blocks: [
          p("2.1. Access. Subject to these Terms, Customer and its Staff may access and use the Services for Customer's business during its free trial and any paid plan."),
          p("2.2. Staff accounts. Customer decides which Staff may use the Services and what each of them may view and do. Customer is responsible for actions taken through its Staff accounts and for its Staff's compliance with these Terms. Customer will keep sign-in details secure and will promptly inform KWAZO if it suspects that an account has been compromised."),
          p("2.3. Member accounts. Members who use the KWAZO app hold their own accounts under the KWAZO Terms of Use and Privacy Policy. The personal fitness and nutrition information that a Member records in their own account belongs to that Member and is shared with Customer only as the Privacy Policy describes."),
          p("2.4. Updates to the Services. KWAZO may update the Services from time to time, provided that it does not materially reduce their core functionality during a paid billing period."),
          p(`2.5. Availability and support. KWAZO will use commercially reasonable efforts to keep the Services available, other than during maintenance and events beyond its reasonable control. Customer may contact KWAZO for assistance at ${support}, and KWAZO will respond within a reasonable time.`),
          p("2.6. Feedback and usage information. Customer may share feedback, which KWAZO may use freely to improve the Services. KWAZO may use information about how the Services are used to maintain and improve them, and discloses such information only in aggregated form that does not identify Customer or any individual."),
        ],
      },
      {
        id: "fees",
        heading: "3. Free Trial, Plans, and Fees",
        blocks: [
          p(`3.1. Free trial. A new Customer may use KWAZO free of charge for ${inWords(GYM_TRIAL_DAYS)} days. No payment details are required to start the trial. Free trials are limited to one for each Customer, and to one for each individual across all of the businesses they own.`),
          p("3.2. Plans. After the trial, continued use of paid features requires a KWAZO plan. Fees are as displayed in the KWAZO console at the time of purchase and are billed in advance for each billing period. KWAZO may change its Fees with effect from Customer's next billing period by giving the Account Owner at least thirty (30) days' notice by email."),
          p("3.3. Payment processing. Outside India, KWAZO plans are sold through Paddle.com, which acts as the Merchant of Record and reseller for those orders and handles billing, payment, invoicing, and applicable sales taxes; Paddle's buyer terms govern the payment transaction, and these Terms govern Customer's use of the Services. In India, plan payments are processed by Razorpay. KWAZO does not receive or store full payment card details for plan purchases."),
          p("3.4. Taxes. Fees are exclusive of taxes unless stated otherwise at checkout. Customer is responsible for the taxes that apply to its purchase, other than taxes on KWAZO's income. Where Paddle is the Merchant of Record, Paddle calculates and collects the applicable sales tax."),
          p("3.5. Renewal and cancellation. Plans renew automatically at the end of each billing period until cancelled. Customer may cancel at any time; cancellation takes effect at the end of the current billing period, and Customer retains access until then. Except as set out in Section 8.5 or required by Applicable Laws, Fees are non-refundable."),
          p(`3.6. Billing disputes. Customer must notify KWAZO in writing (email is sufficient) of any disputed charge within ${inWords(30)} days of the charge. The parties will work together in good faith to resolve the dispute, and Customer will pay any undisputed amounts when due.`),
        ],
      },
      {
        id: "member-payments",
        heading: "4. Member Payments",
        blocks: [
          p("4.1. Customer may connect its own Square account to accept card payments from Members through KWAZO, including payments at the front desk, payments in the KWAZO app, and saved cards for recurring memberships. These payments are processed by Square under Customer's own agreement with Square."),
          p("4.2. Funds from Member payments are settled by Square directly to Customer's Square account, in accordance with Customer's Square settings. KWAZO does not hold, receive, or control these funds and does not charge a commission on them."),
          p("4.3. Card details are entered into and stored by Square. KWAZO retains only the card brand, the last four digits, and the expiry date, so that Customer and its Members can recognise the card."),
          p("4.4. Customer sets its own prices, taxes, and refund and cancellation policies for Members. Customer is responsible for the tax names, tax rates, and tax numbers that it enters into the Services and for the taxes that it charges its Members; KWAZO calculates tax from the rates that Customer enters, and does not provide tax advice. Refunds and chargebacks on Member payments are handled between Customer, its Member, and Square. KWAZO provides tools in the console to issue refunds, and shows each chargeback with the date by which Square requires a response; Customer responds to a chargeback in its Square account."),
          p("4.5. Customer may also record payments that it receives outside KWAZO, such as cash received at the front desk."),
        ],
      },
      {
        id: "responsibilities",
        heading: "5. Customer Responsibilities",
        blocks: [
          p("5.1. Customer's business. Customer is responsible for the services it provides to its Members, including their instruction, supervision, and safety; for its prices, memberships, terms and conditions, waivers, and cancellation and refund policies; and for complying with the Applicable Laws that govern its business, including consumer protection laws. KWAZO provides software that helps Customer run its business and is not a party to the agreements between Customer and its Members."),
          p("5.2. Member information and messages. Customer confirms that it has the right to add its Members' information to the Services and to have KWAZO send invitations, receipts, reminders, and other messages to its Members on its behalf, and that it has given the notices and obtained the consents that Applicable Laws require, including the consent of a parent or guardian for a Member below the age of majority where required. Customer is responsible for the content of the messages it sends through the Services and for complying with the laws that govern electronic messages."),
          p("5.3. Prohibited data. Customer will not enter into the Services payment card numbers, bank account details, government identification numbers, passwords or access codes, medical or health records, other special categories of personal data, or personal data relating to criminal convictions. Customer's own business tax registration numbers, entered to be shown on its receipts, are permitted. KWAZO may delete such information without notice, and member-list imports automatically discard columns that appear to contain payment card numbers, bank account details, government identification numbers, passwords or access codes, or medical notes."),
          p("5.4. Acceptable use. Customer will not, and will not permit others to:"),
          list(
            "Copy, modify, reverse engineer, resell, or sublicense the Services, except as Applicable Laws permit.",
            "Access accounts or information that it is not authorised to access.",
            "Test the security of, interfere with, or disrupt the Services without KWAZO's written permission.",
            "Use the Services to send unlawful or unsolicited messages.",
            "Use the Services for any unlawful purpose.",
          ),
          p("5.5. Accurate information. Customer will keep its business details, including its name, country, and contact details, accurate and up to date."),
          p("5.6. Customer's website. If Customer publishes a website through the Services, Customer is responsible for everything on it, including its words, photos, logo, prices, and offers. Customer confirms that it owns that content or has permission to use it, that the content is accurate and lawful, and that the website does not show payment details, such as bank account numbers, UPI IDs, card numbers, or payment QR codes. KWAZO may refuse content that breaks this Section, and may take Customer's website offline, without notice where necessary, if KWAZO receives a complaint about it or reasonably believes that it breaks these Terms or Applicable Laws. KWAZO will tell the Account Owner when it does so, and will restore the website once the issue is resolved."),
        ],
      },
      {
        id: "data",
        heading: "6. Data Protection",
        blocks: [
          p("6.1. Each party will comply with the data protection laws that apply to it. For personal data that KWAZO processes on Customer's behalf, Customer is the controller and KWAZO is the processor, as set out in the Data Processing Agreement, which prevails over these Terms in the event of any conflict concerning the processing of personal data."),
          p(`6.2. Customer Data is hosted by ${hostPlace(facts)} and may be accessed from India to operate and support the Services. The Data Processing Agreement lists KWAZO's subprocessors, their locations, and the safeguards that apply to international transfers.`),
        ],
      },
      {
        id: "confidentiality",
        heading: "7. Confidentiality",
        blocks: [
          p("7.1. Each party may receive non-public information from the other that is identified as confidential or that should reasonably be understood to be confidential, including Customer Data and non-public information about the Services (\"Confidential Information\")."),
          p("7.2. The receiving party will use the other party's Confidential Information only to perform its obligations or exercise its rights under these Terms, will disclose it only to people who need to know it and are bound by equivalent confidentiality obligations, and will protect it with at least reasonable care."),
          p("7.3. These obligations do not apply to information that is or becomes public through no fault of the receiving party, that the receiving party already knew or developed independently, or that it received lawfully from a third party without a duty of confidentiality. A party may disclose Confidential Information where Applicable Laws require, after giving the other party reasonable notice where permitted."),
        ],
      },
      {
        id: "term",
        heading: "8. Term, Suspension, and Termination",
        blocks: [
          p("8.1. Term. These Terms take effect when Customer creates its business account and continue until terminated under this Section 8."),
          p("8.2. Termination by Customer. Customer may cancel its plan and stop using the Services at any time, and may terminate these Terms by notice to KWAZO."),
          p("8.3. Suspension. KWAZO may temporarily suspend Customer's access to the Services if Customer breaches Section 5.4, if KWAZO reasonably suspects fraud, or if Customer's use materially harms the Services or other users. KWAZO will notify Customer beforehand where practical, and will restore access promptly once the issue is resolved."),
          p(`8.4. Termination for breach. Either party may terminate these Terms if the other party materially breaches them and does not cure the breach within ${inWords(30)} days of written notice.`),
          p(`8.5. Refunds. If Customer terminates these Terms under Section 8.4 for KWAZO's breach, under Section 12.3, or under Section 5.2 of the Data Processing Agreement, KWAZO will refund any prepaid Fees covering the remainder of the billing period after the effective date of termination. If KWAZO discontinues a paid Service, it will give the Account Owner at least ${inWords(90)} days' prior notice by email and will refund any prepaid Fees covering the period after the date of discontinuation.`),
          p(`8.6. Return and deletion of Customer Data. At any time during the term, and within ${inWords(60)} days after these Terms end, Customer may ask KWAZO in writing for a copy of its Customer Data in a commonly used electronic format, and KWAZO will provide it within ${inWords(30)} days of the request. After these Terms end, KWAZO will delete Customer Data within ${inWords(60)} days of Customer's written request, subject to the Data Processing Agreement and to any retention that Applicable Laws require. If Customer makes no request, KWAZO retains Customer Data so that Customer can resume using the Services, subject to Section 8.7 and to deletion at any time on Customer's request.`),
          p(`8.7. Inactive accounts. ${inactiveBusiness()}`),
          p("8.8. Survival. Sections 3 (for Fees accrued before termination), 5.1, 7, 8.5, 8.6, 8.7, 9.4, 10, 11, 13, and 15 survive the end of these Terms."),
        ],
      },
      {
        id: "warranties",
        heading: "9. Warranties",
        blocks: [
          p("9.1. Each party warrants that it has the authority to enter into these Terms and will comply with the Applicable Laws that apply to it in performing them."),
          p("9.2. KWAZO warrants that it will provide the Services with reasonable skill and care and in accordance with these Terms."),
          p("9.3. Customer warrants that it has, and will continue to have, the rights necessary to submit Customer Data to the Services and to permit its use as described in these Terms."),
          p("9.4. Except as expressly set out in these Terms, and to the maximum extent permitted by Applicable Laws, neither party makes any other warranty, whether express or implied, including implied warranties of merchantability, fitness for a particular purpose, and non-infringement."),
        ],
      },
      {
        id: "liability",
        heading: "10. Limitation of Liability",
        blocks: [
          p("10.1. General cap. To the maximum extent permitted by Applicable Laws, and except as provided in Sections 10.2 and 10.4, each party's total liability arising out of or relating to these Terms will not exceed the greater of (a) the Fees paid or payable by Customer to KWAZO in the twelve (12) months before the event giving rise to the claim, or (b) one hundred United States dollars (USD 100)."),
          p("10.2. Increased cap. For each party's obligations under Section 11, and for each party's breach of Section 7 or of the Data Processing Agreement, that party's total liability will not exceed three (3) times the amount in Section 10.1."),
          p("10.3. Indirect damages. To the maximum extent permitted by Applicable Laws, neither party will be liable to the other for lost profits or revenues, or for indirect, consequential, special, or punitive damages, arising out of or relating to these Terms."),
          p("10.4. Exceptions. Nothing in these Terms limits (a) liability that cannot be limited under Applicable Laws; (b) liability for gross negligence, wilful misconduct, or fraud; or (c) Customer's obligation to pay Fees."),
        ],
      },
      {
        id: "indemnity",
        heading: "11. Indemnification",
        blocks: [
          p("11.1. By KWAZO. KWAZO will defend Customer against any claim by a third party alleging that the Services, as provided by KWAZO, infringe that third party's intellectual property rights, and will pay the damages and costs finally awarded or agreed in settlement. This obligation does not apply to claims arising from Customer Data, from modifications or combinations not made by KWAZO, or from use in breach of these Terms. If such a claim arises, KWAZO may obtain the right for Customer to continue using the Services, modify the Services so that they do not infringe, or end the affected Services and refund any prepaid Fees for the remaining period."),
          p("11.2. By Customer. Customer will defend KWAZO against any claim by a third party arising from (a) the services that Customer provides to its Members, including any claim of personal injury; (b) Customer's prices, memberships, policies, or dealings with its Members; (c) Customer Data, or Customer's breach of Section 5.2, except to the extent that the claim results from KWAZO's breach of these Terms or the Data Processing Agreement; or (d) Customer's breach of Applicable Laws, and will pay the damages and costs finally awarded or agreed in settlement."),
          p("11.3. Procedure. The party seeking protection will promptly notify the other party of the claim, provide reasonable assistance at the other party's expense, and allow the other party to control the defence and settlement. No settlement that admits fault on behalf of the protected party may be made without its prior written consent."),
        ],
      },
      {
        id: "changes",
        heading: "12. Changes to These Terms",
        blocks: [
          p("12.1. KWAZO may update these Terms or the Data Processing Agreement from time to time, for example to reflect new features, legal requirements, or changes to its subprocessors. Each version is numbered and dated."),
          p(`12.2. KWAZO will notify Customer of a material change at least ${inWords(BUSINESS_TERMS_NOTICE_DAYS)} days before it takes effect, by email to the Account Owner and in the KWAZO console, and will ask the Account Owner to review and accept the new version. If the new version has not been accepted by its effective date, Customer's continued use of the Services after that date constitutes acceptance. Changes required by Applicable Laws or to protect the security of the Services may take effect sooner.`),
          p("12.3. If Customer does not agree to a material change, it may terminate these Terms by notice to KWAZO before the change takes effect, and KWAZO will refund prepaid Fees in accordance with Section 8.5."),
        ],
      },
      {
        id: "general",
        heading: "13. General Terms",
        blocks: [
          p("13.1. Governing law and jurisdiction. These Terms are governed by the laws of India, and the courts of India have exclusive jurisdiction over any dispute arising out of or relating to them."),
          p("13.2. Entire agreement and order of precedence. These Terms, the Data Processing Agreement, and the plan details shown at purchase form the entire agreement between the parties regarding their subject matter. In the event of conflict, the Data Processing Agreement prevails for the processing of personal data, then these Terms, then the plan details. The KWAZO Privacy Policy and Terms of Use govern Members' and Staff members' own KWAZO accounts and are referred to in these Terms for information."),
          p("13.3. Documents. The Data Processing Agreement, the Privacy Policy, and the Terms of Use are published on the KWAZO website:"),
          { kind: "links", items: [
            { label: "Data Processing Agreement", to: LEGAL_PATHS.dataAgreement },
            { label: "Privacy Policy", to: LEGAL_PATHS.privacy },
            { label: "Terms of Use", to: LEGAL_PATHS.terms },
          ] },
          p("13.4. Assignment. Neither party may assign these Terms without the other party's prior written consent, except that either party may assign them upon notice to a successor in connection with a merger, reorganisation, or sale of its business, and KWAZO may assign them upon notice to a company established to operate KWAZO."),
          p(`13.5. Notices. Notices under these Terms are given by email: to Customer, at the email address of the Account Owner; and to KWAZO, at ${support}.`),
          p("13.6. Relationship. The parties are independent contractors. These Terms create no partnership, agency, or employment relationship, and no third party has rights under them, except as provided in the Data Processing Agreement."),
          p("13.7. Force majeure. Neither party is liable for a delay or failure to perform caused by events beyond its reasonable control, other than Customer's obligation to pay Fees."),
          p("13.8. Severability and waiver. If any provision of these Terms is held unenforceable, the remaining provisions remain in full force. A failure to enforce a provision is not a waiver of it."),
          p("13.9. Electronic acceptance. These Terms may be accepted electronically, and electronic acceptance has the same effect as a signature."),
        ],
      },
      {
        id: "contact",
        heading: "14. Contact",
        blocks: [
          p(`14.1. Questions about these Terms may be sent to ${support}.`),
          p(`14.2. Complaints about a website published through the Services, or other content on KWAZO, may be sent to ${LEGAL_OWNER}, who handles complaints for KWAZO, at ${support}. KWAZO acknowledges a complaint within 24 hours and resolves it within 15 days.`),
        ],
      },
      {
        id: "definitions",
        heading: "15. Definitions",
        blocks: [
          p("15.1. \"Account Owner\" means each individual who holds the owner role for Customer's business account."),
          p("15.2. \"Applicable Laws\" means the laws, regulations, and binding requirements of any government authority that apply to a party."),
          p(`15.3. "Billing Staff" means the Account Owner and the Staff whom Customer permits ${billingStaffMay()}.`),
          p("15.4. \"Customer Data\" means the data, information, and materials submitted to the Services by or on behalf of Customer or its Staff, including Customer's member list, membership, attendance, booking, and payment records, notes, and documents."),
          p("15.5. \"Fees\" means the amounts payable for Customer's KWAZO plan."),
          p(`15.6. "KWAZO" means ${KWAZO_PARTY}.`),
          p("15.7. \"Members\" means Customer's members, former members, and prospective members, whether or not they use the KWAZO app."),
          p("15.8. \"Services\" means the KWAZO console, the KWAZO member app, and the related features that KWAZO makes available to Customer."),
          p("15.9. \"Staff\" means the individuals whom Customer authorises to use the Services on its behalf, including owners, managers, front-desk staff, and trainers."),
        ],
      },
      {
        id: "source",
        heading: "Acknowledgement",
        blocks: [
          p("These Business Terms are based on the Common Paper Cloud Service Agreement Standard Terms Version 3.0, available at https://commonpaper.com/standards/cloud-service-agreement/3.0/, which Common Paper makes available under the Creative Commons Attribution 4.0 International licence (CC BY 4.0). KWAZO has adapted and modified that text."),
        ],
      },
    ],
  };
}

export function dataProcessingAgreement(facts: LegalFacts = LEGAL_FACTS): LegalDocument {
  const support = supportLine(facts);
  const host = facts.hosting;
  const subprocessors = OUTSIDE_SERVICES.filter((s) => s.businessData);
  return {
    title: "Data Processing Agreement",
    version: BUSINESS_DOCUMENTS.dataAgreement.version,
    updatedOn: BUSINESS_DOCUMENTS.dataAgreement.updatedOn,
    lead: [
      `This Data Processing Agreement ("DPA") forms part of the Business Terms between KWAZO and the fitness business that has accepted those Terms ("Customer").`,
      "It sets out how KWAZO processes personal data on Customer's behalf when Customer uses KWAZO to manage its members, prospective members, and staff, and the commitments KWAZO makes to protect that data. The parties will process Customer Personal Data in accordance with Applicable Data Protection Laws. This DPA sets out the terms required by Article 28(3) of the GDPR and of the UK GDPR, and constitutes the contract required by section 8(2) of India's Digital Personal Data Protection Act, 2023.",
    ],
    sections: [
      {
        id: "commitments",
        heading: "1. KWAZO's Commitments",
        blocks: [
          p("1.1. KWAZO will:"),
          list(
            "Process Customer Personal Data only on Customer's documented instructions, including the instructions Customer gives through its use of the Services.",
            "Not sell Customer Personal Data or use it for its own marketing.",
            "Ensure that every person authorised to process Customer Personal Data is bound by confidentiality.",
            "Protect Customer Personal Data with the security measures described in Section 7.",
            "Use only the subprocessors listed in Section 5, and give Customer advance notice of any change to them.",
            "Notify Customer of a Security Incident without undue delay, and no later than seventy-two (72) hours after becoming aware of it.",
            "Assist Customer in responding to individuals who exercise their data protection rights.",
            "Return or delete Customer Personal Data at Customer's request when the Services end, as described in Section 10.",
          ),
        ],
      },
      {
        id: "roles",
        heading: "2. Roles of the Parties",
        blocks: [
          p("2.1. Customer is the controller of Customer Personal Data, and KWAZO processes it on Customer's behalf as a processor. Under India's Digital Personal Data Protection Act, 2023, Customer is the data fiduciary and KWAZO is the data processor; under the California Consumer Privacy Act, Customer is the business and KWAZO is the service provider. Where Customer itself processes the data on behalf of another controller, KWAZO acts as Customer's subprocessor."),
          p("2.2. Members' own accounts. When a Member uses the KWAZO app, the information they record in their own account, such as workouts, meals, body measurements, and runs, is processed by KWAZO as an independent controller under the KWAZO Privacy Policy, and is shared with Customer only as that Policy and the Member's own choices allow. This DPA does not apply to that information."),
          p("2.3. Each party will comply with the Applicable Data Protection Laws that apply to it."),
        ],
      },
      {
        id: "details",
        heading: "3. Details of Processing",
        blocks: [
          {
            kind: "table",
            head: ["Item", "Details"],
            rows: [
              ["Subject matter", "Providing the Services under the Business Terms."],
              ["Duration", "For the term of the Business Terms and until deletion under Section 10."],
              ["Nature and purpose", "Storing, organising, displaying, and transmitting Customer Personal Data to provide membership management, check-in, class booking, payments, communication with Members, and related features; sending invitations, receipts, and reminders on Customer's behalf; providing support; and keeping the Services secure."],
              ["Data subjects", "Customer's Members, former Members, and prospective Members, including individuals whom Customer adds to its member list who do not use the KWAZO app; and Customer's Staff."],
              ["Personal data", "Names, email addresses, phone numbers, dates of birth, and member numbers; membership, attendance, class booking, payment, and billing records; the brand, last four digits, and expiry date of payment cards; notes and other details Customer chooses to record; waivers and agreements signed with Customer; enquiries from prospective Members; and Staff names, contact details, roles, and activity in the console."],
              ["Special categories", "None. Customer will not submit special categories of personal data, as defined in Article 9 of the GDPR, or personal data relating to criminal convictions and offences. Information that a Member chooses to share with Customer from their own account under Section 2.2 is not Customer Personal Data."],
              ["Frequency", "Continuous, for as long as Customer uses the Services."],
            ],
          },
        ],
      },
      {
        id: "customer",
        heading: "4. Customer's Instructions and Responsibilities",
        blocks: [
          p("4.1. Customer instructs KWAZO to process Customer Personal Data to provide the Services, as configured through Customer's use of the Services, as documented in the Business Terms, and as set out in any other written instruction that KWAZO acknowledges. Customer also authorises KWAZO to use information about how the Services are used to maintain and improve them, and to disclose it only in aggregated form that does not identify Customer or any individual. KWAZO will inform Customer if it believes an instruction infringes Applicable Data Protection Laws or if it cannot follow an instruction."),
          p("4.2. Customer has, and will maintain, a lawful basis for the personal data it provides, and has given the notices and obtained the consents that Applicable Data Protection Laws require, including for KWAZO to send invitations, receipts, reminders, and other messages to its Members on Customer's behalf."),
          p("4.3. Customer will not provide payment card numbers, bank account details, government identification numbers, passwords or access codes, medical or health records, other special categories of personal data, or personal data relating to criminal convictions. KWAZO may delete such information without notice, and member-list imports automatically discard columns that appear to contain payment card numbers, bank account details, government identification numbers, passwords or access codes, or medical notes."),
        ],
      },
      {
        id: "subprocessors",
        heading: "5. Subprocessors",
        blocks: [
          p("5.1. Customer authorises KWAZO to engage the subprocessors listed below. KWAZO will ensure that each subprocessor is bound by written terms that require it to protect personal data to a standard consistent with this DPA and to use it only to provide its services, and KWAZO remains responsible for each subprocessor's performance of those obligations."),
          p(`5.2. KWAZO will notify Customer of any intended addition or replacement of a subprocessor at least ${inWords(BUSINESS_TERMS_NOTICE_DAYS)} days before the change takes effect, by publishing a new version of this DPA and notifying the Account Owner by email and in the KWAZO console. Customer may object on reasonable data protection grounds during that notice period, and the parties will work together in good faith to resolve the objection. If they cannot resolve it, Customer may stop using the affected features or terminate the Business Terms before the change takes effect, and KWAZO will refund prepaid Fees in accordance with Section 8.5 of the Business Terms.`),
          p("5.3. Square processes Member payments under Customer's own agreement with Square. KWAZO's responsibility under Section 5.1 covers the details that KWAZO sends to Square to take and record each payment that Customer or its Members initiate."),
          p("5.4. In the table below, \"the user\" means the Member, prospective Member, or member of Staff concerned."),
          {
            kind: "table",
            head: ["Subprocessor", "Purpose", "Personal data received", "Location"],
            rows: [
              [
                host?.company ?? "Hosting provider (to be named before KWAZO is published)",
                "Hosts the KWAZO servers, database, and backup copies.",
                "All Customer Personal Data.",
                host?.place ?? "To be confirmed before KWAZO is published",
              ],
              ...subprocessors.map((s) => [s.name, s.forWhat, s.gets, SUBPROCESSOR_HEADQUARTERS[s.id] ?? ""]),
            ],
          },
          p("5.5. The other services named in the KWAZO Privacy Policy support Members' own accounts, or KWAZO's own billing of Customer for its plan, for which KWAZO acts as controller; they do not receive Customer Personal Data."),
        ],
      },
      {
        id: "transfers",
        heading: "6. International Transfers",
        blocks: [
          p(`6.1. Customer Personal Data is hosted by ${hostPlace(facts)}. KWAZO is operated from India, and Customer Personal Data may be accessed from India to operate and support the Services. Subprocessors process Customer Personal Data in the locations listed in Section 5; those that operate global networks, such as Cloudflare and Google Firebase, may also process it in other countries where their infrastructure is located.`),
          p("6.2. Where the GDPR applies and Customer Personal Data is transferred from the European Economic Area to a country without an adequacy decision, the parties are deemed to have entered into the EEA Standard Contractual Clauses, which are incorporated by reference: Module Two where Customer is a controller, and Module Three where Customer is a processor. The optional docking clause in Clause 7 does not apply; Option 2 of Clause 9 applies with the notice period in Section 5.2; the optional wording in Clause 11 does not apply; the competent supervisory authority under Clause 13 is that of the Member State in which Customer is established; the clauses are governed by the laws of Ireland under Clause 17; and the courts of Ireland are chosen under Clause 18. Sections 3, 5, and 7 of this DPA complete the clauses' Annexes, and the parties' details are those given in the Business Terms and in Customer's business account."),
          p("6.3. Where the UK GDPR applies, the parties are deemed to have entered into the UK Addendum, completed with the information in Section 6.2 and in Sections 3, 5, and 7. Neither party may end the UK Addendum under its Section 19."),
          p("6.4. Where Swiss data protection law applies, references to the GDPR in the EEA Standard Contractual Clauses are read as references to the Swiss Federal Act on Data Protection, and the competent supervisory authority includes the Swiss Federal Data Protection and Information Commissioner."),
          p("6.5. Where other Applicable Data Protection Laws require a transfer mechanism, the parties will cooperate to put appropriate safeguards in place, and KWAZO will provide reasonable assistance with any transfer impact assessment that Customer is required to carry out."),
        ],
      },
      {
        id: "security",
        heading: "7. Security Measures",
        blocks: [
          p("7.1. KWAZO maintains technical and organisational measures appropriate to the risk, including the following:"),
          list(
            "Encryption in transit: data sent to and from the Services is encrypted using HTTPS (TLS).",
            "Encryption at rest: Customer Personal Data is stored on encrypted disks in KWAZO's hosting environment.",
            `Backups: backup copies are made nightly and kept in a separate storage location with the hosting provider. Each copy is retained for ${inWords(BACKUP_KEEP_DAYS)} days, and data deleted from the Services is permanently erased from all backup copies within ${inWords(BACKUP_MOST_DAYS)} days.`,
            "Network security: firewalls restrict access to KWAZO's hosting environment to the connections required to provide the Services, and administrative access requires authentication with a cryptographic key.",
            "Logical separation: each request for a business's records is verified against that business and the role of the signed-in user, so that no business can access another business's records.",
            "Role-based access: Customer assigns each member of its Staff a role, and each role can view and act only within its permissions.",
            "Authentication: the KWAZO console and app sign people in either with single-use codes delivered by email, which expire and are stored only in hashed form, or with Google Sign-In; browser sessions use httpOnly cookies; the KWAZO app stores its sign-in in the device's secure storage; and sign-in attempts are rate-limited.",
            "Payment card data: card details are collected and held by Square, and KWAZO does not store full card numbers.",
            "Error monitoring: personal information is removed from error reports before they are sent to KWAZO's error-monitoring provider.",
            "Data minimisation: when a member list is imported, columns that appear to contain payment card numbers, bank account details, government identification numbers, passwords or access codes, or medical notes are discarded and not stored.",
            "Audit logging: significant actions taken by Staff are recorded in an audit log that shows who acted and when.",
            "Personnel: access to production systems is restricted to the individuals who operate KWAZO, each of whom is bound by confidentiality obligations.",
          ),
          p("7.2. KWAZO reviews these measures as the Services evolve and will not materially reduce the overall level of protection they provide."),
        ],
      },
      {
        id: "incidents",
        heading: "8. Security Incidents",
        blocks: [
          p("8.1. Upon becoming aware of a Security Incident, KWAZO will (a) notify Customer without undue delay, and no later than seventy-two (72) hours after becoming aware of it; (b) provide the information that Customer reasonably requires to meet its own obligations, including the nature of the incident, the categories and approximate number of individuals and records concerned, its likely consequences, and the measures taken or proposed, as that information becomes available; and (c) promptly take reasonable steps to contain, investigate, and remedy it."),
          p("8.2. KWAZO will send the notification to the Account Owner's email address and to any security contact that Customer designates by email to KWAZO."),
          p("8.3. KWAZO's notification of, or response to, a Security Incident is not an acknowledgement of fault or liability."),
        ],
      },
      {
        id: "assistance",
        heading: "9. Assistance and Audits",
        blocks: [
          p("9.1. Individuals' rights. Customer can view, correct, and delete its Members' records directly in the KWAZO console, and can export its member list and payment records there. If KWAZO receives a request from an individual about Customer Personal Data, KWAZO will direct the individual to Customer and will not respond to the request itself, except as Applicable Laws require. KWAZO will provide Customer with reasonable assistance in responding to such requests."),
          p("9.2. Requests from authorities. If KWAZO receives a request from a court or authority for Customer Personal Data, it will notify Customer unless the law prohibits it from doing so, and will disclose only what the law requires."),
          p("9.3. Assessments. Where Applicable Data Protection Laws require it, KWAZO will reasonably assist Customer with data protection impact assessments and consultations with supervisory authorities."),
          p("9.4. Information and audits. Upon Customer's written request, made no more than once a year unless a Security Incident or a supervisory authority requires otherwise, KWAZO will answer reasonable security and data protection questionnaires and provide the information reasonably necessary to demonstrate its compliance with this DPA. Where Applicable Data Protection Laws or the EEA Standard Contractual Clauses require it, KWAZO will also allow for and contribute to audits, including inspections, by Customer or an auditor that Customer mandates, on at least thirty (30) days' written notice, during normal business hours, at Customer's expense, subject to appropriate confidentiality obligations, and no more than once a year. Customer will first seek to satisfy its audit needs through the information described in this Section."),
        ],
      },
      {
        id: "deletion",
        heading: "10. Deletion and Return",
        blocks: [
          p(`10.1. During the term. Customer may delete the record of a former Member in the KWAZO console at any time; a current Member must first be removed from the member list. The record is removed from the Services immediately, except that (a) the waivers and membership agreements that the Member signed are kept as described in Section 10.4; (b) memberships on which a payment was made are kept, with their bills, payments, refunds, and receipts, as those of a deleted member; and (c) visits recorded on the Member's own KWAZO account remain part of that account. Deleted data is erased from all backup copies within ${inWords(BACKUP_MOST_DAYS)} days.`),
          p(`10.2. Return and deletion. At any time during the term, and within ${inWords(60)} days after the Business Terms end, Customer may ask KWAZO in writing for a copy of Customer Personal Data in a commonly used electronic format, which KWAZO will provide within ${inWords(30)} days of the request. After the Business Terms end, KWAZO will delete Customer Personal Data within ${inWords(60)} days of Customer's written request, unless Applicable Laws require KWAZO to retain it, and will certify the deletion on request. If Customer makes no request, Section 10.3 applies.`),
          p(`10.3. Inactive accounts. ${inactiveBusiness()}`),
          p("10.4. Retained records. Where a Member deletes their own KWAZO account, or Customer deletes a Member's record, KWAZO keeps the waivers and agreements that the Member signed with Customer for six (6) years, on Customer's behalf and as evidence of the agreement, after which they are deleted automatically, unless Customer asks KWAZO in writing to delete them sooner. KWAZO also keeps billing records for KWAZO plans for the period that tax laws require, and backup copies until they expire. KWAZO will continue to protect any retained data and will process it only for those purposes."),
        ],
      },
      {
        id: "us-laws",
        heading: "11. United States Privacy Laws",
        blocks: [
          p("11.1. Where the California Consumer Privacy Act or a similar state privacy law applies, KWAZO will not (a) sell or share Customer Personal Data; (b) retain, use, or disclose it for any purpose other than the business purposes set out in this DPA, or as the law otherwise permits; (c) retain, use, or disclose it outside the direct business relationship between Customer and KWAZO; or (d) combine it with personal data received from other sources, except as the law permits a service provider to do in order to provide the Services. KWAZO will notify Customer if it can no longer meet these obligations."),
        ],
      },
      {
        id: "liability",
        heading: "12. Liability",
        blocks: [
          p("12.1. Each party's liability arising out of or relating to this DPA is subject to Section 10 of the Business Terms, including its increased cap for breaches of this DPA, to the maximum extent permitted by Applicable Data Protection Laws."),
          p("12.2. This DPA does not limit any liability to an individual for their data protection rights under Applicable Data Protection Laws, or any liability between the parties under the EEA Standard Contractual Clauses or the UK Addendum."),
        ],
      },
      {
        id: "term",
        heading: "13. Order of Precedence and Term",
        blocks: [
          p("13.1. In the event of any conflict concerning the processing of personal data, the EEA Standard Contractual Clauses or the UK Addendum prevail over this DPA, and this DPA prevails over the Business Terms."),
          p("13.2. This DPA takes effect when Customer accepts the Business Terms and continues for as long as KWAZO processes Customer Personal Data."),
        ],
      },
      {
        id: "definitions",
        heading: "14. Definitions",
        blocks: [
          p("14.1. \"Applicable Data Protection Laws\" means the laws that govern the processing of personal data under this DPA, including the GDPR, the UK GDPR, India's Digital Personal Data Protection Act, 2023, the California Consumer Privacy Act, and similar laws."),
          p("14.2. \"Customer Personal Data\" means the personal data that Customer or its Staff provide to the Services, or that the Services collect on Customer's behalf, and that is processed under this DPA."),
          p("14.3. \"Security Incident\" means a breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorised disclosure of, or access to, Customer Personal Data."),
          p("14.4. \"EEA Standard Contractual Clauses\" means the clauses annexed to European Commission Implementing Decision (EU) 2021/914 of 4 June 2021, and \"UK Addendum\" means the International Data Transfer Addendum to those clauses issued by the UK Information Commissioner under section 119A(1) of the Data Protection Act 2018."),
          p(`14.5. "KWAZO" means ${KWAZO_PARTY}.`),
          p("14.6. \"GDPR\" means Regulation (EU) 2016/679, and \"UK GDPR\" means that Regulation as it forms part of the law of the United Kingdom. Other capitalised terms have the meanings given in the Business Terms."),
        ],
      },
      {
        id: "contact",
        heading: "15. Contact",
        blocks: [p(`15.1. Questions about this DPA, privacy, or security may be sent to ${support}.`)],
      },
      {
        id: "source",
        heading: "Acknowledgement",
        blocks: [
          p("This Data Processing Agreement is based on the Common Paper Data Processing Agreement Standard Terms Version 1.1, available at https://commonpaper.com/standards/data-processing-agreement/1.1/, which Common Paper makes available under the Creative Commons Attribution 4.0 International licence (CC BY 4.0). KWAZO has adapted and modified that text."),
        ],
      },
    ],
  };
}
