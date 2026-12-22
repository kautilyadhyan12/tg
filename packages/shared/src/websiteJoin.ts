// PAY ONLINE WHEN JOINING, FROM A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7; spec Part 3 §16.11; Kd, 2026-12-08,
// `rulings/2026-12-08-q-join-page-and-card.md`).
//
// A visitor joins a membership or pack the business shows on its website AND sells in the app: they give their name, email
// and phone, read the business's agreement and tick it, prove their email with a code, and pay on Square's own page. They
// are on the business's list, holding the membership with its first bill paid, only once Square says that page's one
// payment is exactly what was shown. Nothing the browser sends sets an amount: the server works it out as the phone's Buy
// does (`forSaleWorked`), and refuses a press that names another.
import { z } from "zod";
import { authEmailSchema, signInCodeSchema } from "./auth.js";
import { forSaleAgreementSchema, forSaleItemSchema } from "./forSale.js";
import { MEMBER_LIST_MAX_NAME_CHARS, MEMBER_LIST_MAX_TYPED_PHONE_CHARS } from "./memberList.js";
import { factsKeySchema } from "./membershipAgreement.js";
import { websiteFromSchema } from "./websiteVisits.js";

const minorSchema = z.number().int().min(0).max(99_999_999);

/** Join's box asks for the line as this visitor would pay for it: their name goes into the agreement's own lines. */
export const websiteJoinQuoteRequestSchema = z
  .object({ typeId: z.uuid(), name: z.string().max(MEMBER_LIST_MAX_NAME_CHARS) })
  .strict();
export type WebsiteJoinQuoteRequest = z.infer<typeof websiteJoinQuoteRequestSchema>;

/** The line as the visitor reads it before they pay: what they pay today and after, its agreement's lines, the key of
 *  those details (sent back with Pay), and the agreement to read and tick, if the line asks for one. */
export const websiteJoinLineSchema = forSaleItemSchema.extend({ factsKey: factsKeySchema, agreement: forSaleAgreementSchema.nullable() }).strict();
export type WebsiteJoinLine = z.infer<typeof websiteJoinLineSchema>;

/** `cashApp`: Square's page takes Cash App Pay too (a business in the United States). */
export const websiteJoinQuoteResponseSchema = z
  .object({ gym: z.object({ name: z.string().min(1) }).strict(), line: websiteJoinLineSchema, cashApp: z.boolean() })
  .strict();
export type WebsiteJoinQuoteResponse = z.infer<typeof websiteJoinQuoteResponseSchema>;

/** Pay: what the box showed, who they are, the code emailed to them, and the tick that they are 18 or over. The agreement is
 *  signed with the name typed, by the person themselves. The same press sent twice is one page (`requestKey`). */
export const websiteJoinPayRequestSchema = z
  .object({
    requestKey: z.uuid(),
    typeId: z.uuid(),
    amountMinor: minorSchema,
    factsKey: factsKeySchema,
    name: z.string().max(MEMBER_LIST_MAX_NAME_CHARS),
    email: authEmailSchema,
    phone: z.string().max(MEMBER_LIST_MAX_TYPED_PHONE_CHARS).nullable(),
    code: signInCodeSchema,
    adult: z.literal(true),
    agreement: z.object({ agreementId: z.uuid() }).strict().nullable(),
    /** The word the website was opened with (Q5): read only to count an asked to join, never by the payment. */
    from: websiteFromSchema,
  })
  .strict();
export type WebsiteJoinPayRequest = z.infer<typeof websiteJoinPayRequestSchema>;

/** A payment from the website as its page follows it: `open` while Square's page can be paid (its address), `paid` once the
 *  membership is theirs, `closed` with nothing taken, `check` where Square may have taken money and nothing was given, so
 *  the business checks it. `invited`: paid, and the invitation to the app emailed to them. */
export const websiteJoinPaymentSchema = z
  .object({
    id: z.uuid(),
    state: z.enum(["open", "paid", "closed", "check"]),
    url: z.url().max(300).nullable(),
    name: z.string().min(1),
    gymName: z.string().min(1),
    invited: z.boolean(),
  })
  .strict();
export type WebsiteJoinPayment = z.infer<typeof websiteJoinPaymentSchema>;
export const websiteJoinPaymentResponseSchema = z.object({ payment: websiteJoinPaymentSchema }).strict();
export type WebsiteJoinPaymentResponse = z.infer<typeof websiteJoinPaymentResponseSchema>;

/** The address Square sends the buyer back to: the website, naming the payment, which its page then asks about. */
export const WEBSITE_JOIN_PAID_PARAM = "paid";

/** What the box and the server say, in the words of somebody who has never opened the app. */
export const WEBSITE_JOIN_WORDS = {
  intro: (gym: string): string => `Join ${gym} online and pay now.`,
  payOnline: "Pay online instead",
  atDesk: (gym: string): string => `Or send your details and pay when you visit ${gym}`,
  adult: "I'm 18 or older",
  adultHint: "Under 18? Join at the front desk with a parent or guardian.",
  agree: (agreement: string): string => `I have read and agree to ${agreement}`,
  agreementName: (gym: string, name: string | null): string => name ?? `${gym}'s membership agreement`,
  sendCode: "Email me a code",
  codeFirst: "We'll email you a code to confirm your email address.",
  dueToday: "Due today",
  codeSent: (email: string): string => `We sent a 6-digit code to ${email}. Enter it to pay.`,
  pay: (amount: string): string => `Pay ${amount}`,
  cashApp: "Pay by card, Apple Pay, Google Pay or Cash App. Payments are processed securely by Square.",
  noCashApp: "Pay by card, Apple Pay or Google Pay. Payments are processed securely by Square.",
  toSquare: "Taking you to Square…",
  /** The answers to Pay. */
  not_offered: (gym: string): string => `${gym} doesn't take payments online right now. Visit ${gym} to pay and join.`,
  in_app: (gym: string): string => `You're already a member of ${gym} in the KWAZO app. Buy this in the app.`,
  /** The same for a line the iPhone app does not sell (41l-ii, `iphoneSales.ts`): Apple's rule binds the app, not the website. */
  in_app_online: (gym: string): string => `You're already a member of ${gym} in the KWAZO app. Buy this in the app on Android, or at the front desk.`,
  /** The same for a line paid for online on the website that the app does not sell (Q4: the website's own setting). */
  in_app_desk: (gym: string): string => `You're already a member of ${gym} in the KWAZO app. Buy this at the front desk.`,
  under_18: "As you're under 18, join at the front desk with a parent or guardian.",
  already_held: (name: string): string => `You already have ${name}.`,
  owed: (amount: string, gym: string): string => `You owe ${amount} at ${gym}. Pay it at the front desk, then join.`,
  too_many: "You have as many memberships here as the app allows. Ask the front desk.",
  front_desk: (gym: string): string => `Ask ${gym}'s front desk to add this for you.`,
  other_open: "A payment page for this email is already open. Finish that payment, or try again in 15 minutes.",
  changed: "What you're joining has changed. Look at it again.",
  agreement_changed: (gym: string): string => `${gym} has changed its agreement. Read it again.`,
  check_first: (gym: string): string => `${gym} is checking your last payment here. Ask the front desk before you pay again.`,
  too_late: "It's too late today to buy this. Try again tomorrow.",
  refused: "Square couldn't open a payment page. Please try again.",
  square_down: "We couldn't reach Square. Please try again in a minute.",
  /** The website's page once Square sends them back. */
  waiting: "Checking your payment…",
  /** Past 90 seconds with no word from Square: the server goes on asking Square without them (Kd, 2026-12-12). */
  stillConfirming: "Your payment is still being confirmed",
  stillConfirmingLine: "You can close this page. Square emails your receipt, and you'll be a member as soon as your payment is confirmed.",
  paid: (gym: string, name: string): string => `You're a member of ${gym}. ${name} is yours.`,
  invited: "We've emailed you an invitation to the KWAZO app.",
  notInvited: (gym: string): string => `Ask ${gym} about the KWAZO app.`,
  closed: "Your payment didn't go through, so nothing was taken. You can try again.",
  check: (gym: string): string => `We couldn't confirm your payment. ${gym} has been told and will check it.`,
  not_found: "We couldn't find that payment.",
} as const;
