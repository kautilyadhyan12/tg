// The words in the emails. Plain text first (every client shows it), a small
// HTML twin for the ones that render it. The two CODE emails carry no link at
// all: a code is typed, never clicked, so there is nothing there to phish
// with. The deletion-undo email carries exactly one link, to our own origin.
import { leadFollowUpLetter, leadGreeting, withArticle } from "@app/shared";
import type { EmailMessage } from "./resend.js";
import { BRAND, memberEmail, type EmailBlock } from "./layout.js";

// The app's own name in every email it sends (KWAZO since 2026-10-17; the rename of the app's own emails, 21c-i).
const APP_NAME = BRAND;

const paragraph = (text: string): EmailBlock => ({ kind: "paragraph", text });

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function codeMessage(to: string, subject: string, lead: string, code: string, minutes: number): EmailMessage {
  const text =
    `${lead}\n\n` +
    `${code}\n\n` +
    `It works for ${String(minutes)} minutes and only once. ` +
    `If you did not ask for it, you can ignore this email.\n\n— ${APP_NAME}`;
  const html =
    `<p>${escapeHtml(lead)}</p>` +
    `<p style="font-size:28px;font-weight:700;letter-spacing:6px;font-family:monospace">${escapeHtml(code)}</p>` +
    `<p>It works for ${String(minutes)} minutes and only once. If you did not ask for it, you can ignore this email.</p>` +
    `<p>— ${APP_NAME}</p>`;
  return { to, subject, text, html };
}

export function signInCodeEmail(to: string, code: string, minutes: number): EmailMessage {
  return codeMessage(to, `${code} is your ${APP_NAME} code`, "Your sign-in code:", code, minutes);
}

export function deleteAccountCodeEmail(to: string, code: string, minutes: number): EmailMessage {
  return codeMessage(
    to,
    `${code} is your ${APP_NAME} account-deletion code`,
    `Someone asked to delete the ${APP_NAME} account that uses this email address. If there is one, type this code to confirm it was you:`,
    code,
    minutes,
  );
}

/** Joining a business from its website (Q7): the code proves the address before they pay. No link, as every code email;
 *  the business's name is the only thing about the purchase it carries. */
export function websiteJoinCodeEmail(to: string, code: string, minutes: number, gymName: string): EmailMessage {
  return codeMessage(to, `${code} is your code to join ${gymName.slice(0, 80)}`, `Type this code on ${gymName.slice(0, 80)}'s website to confirm your email and pay:`, code, minutes);
}

/** Confirm it's you (owner alerts, 2026-12-05): a signed-in person asked for it in the console, before changing the
 *  business's Square account. No link, as every code email. */
export function confirmCodeEmail(to: string, code: string, minutes: number): EmailMessage {
  const lead = `Type this code in ${APP_NAME} to confirm it's you:`;
  const tail = `It works for ${String(minutes)} minutes and only once. If you didn't request this code, someone may be trying to use your ${APP_NAME} account. Don't share this code with anyone.`;
  const text = `${lead}

${code}

${tail}

— ${APP_NAME}`;
  const html =
    `<p>${escapeHtml(lead)}</p>` +
    `<p style="font-size:28px;font-weight:700;letter-spacing:6px;font-family:monospace">${escapeHtml(code)}</p>` +
    `<p>${escapeHtml(tail)}</p>` +
    `<p>— ${APP_NAME}</p>`;
  return { to, subject: `${code} is your ${APP_NAME} code`, text, html };
}

/** Change email (19c): the code goes to the NEW address. */
export function changeEmailCodeEmail(to: string, code: string, minutes: number): EmailMessage {
  return codeMessage(
    to,
    `${code} is your ${APP_NAME} code`,
    `Someone asked to use this address for their ${APP_NAME} account. Type this code to confirm it's yours:`,
    code,
    minutes,
  );
}

/** Change email asked for an address that already has an account: it gets this instead of a code,
 *  and the screen says the same either way, so nobody learns which addresses have one. */
export function emailInUseEmail(to: string): EmailMessage {
  const lines = [
    `Someone asked to use this address for their ${APP_NAME} account, but it already has an account, so nothing was changed.`,
    "If it was you, sign in with this address instead. If it wasn't, you can ignore this email.",
  ];
  const text = `${lines.join("\n\n")}\n\n— ${APP_NAME}`;
  const html = `${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}<p>— ${APP_NAME}</p>`;
  return { to, subject: `This address already has a ${APP_NAME} account`, text, html };
}

/** "k***@example.com": enough for the old address's owner to know the new one, not the whole of it. */
export function maskedAddress(email: string): string {
  const at = email.lastIndexOf("@");
  return at <= 0 ? "***" : `${email.slice(0, 1)}***${email.slice(at)}`;
}

/** Change email (19c): the OLD address is told, as banks and Google tell it. */
export function emailChangedEmail(words: {
  to: string;
  newAddress: string;
  supportEmail: string | null;
  /** Undo this change (item 19's security pass, H1): the page that puts the account back. */
  undoLink: string;
  days: number;
}): EmailMessage {
  const lead = `The email address of your ${APP_NAME} account was changed to ${maskedAddress(words.newAddress)}. You now sign in with that address.`;
  const yours = "If you did this, there is nothing to do.";
  const undo = `If you didn't, press Undo this change within ${String(words.days)} days. Your account goes back to this address, and everyone signed in to it is signed out:`;
  const help = words.supportEmail === null ? null : `If you need help, write to us at ${words.supportEmail}.`;
  const text = [lead, yours, `${undo}\n${words.undoLink}`, ...(help === null ? [] : [help])].join("\n\n") + `\n\n— ${APP_NAME}`;
  const html =
    `<p>${escapeHtml(lead)}</p><p>${escapeHtml(yours)}</p><p>${escapeHtml(undo)}</p>` +
    `<p><a href="${escapeHtml(words.undoLink)}">Undo this change</a></p>` +
    (help === null ? "" : `<p>${escapeHtml(help)}</p>`) +
    `<p>— ${APP_NAME}</p>`;
  return { to: words.to, subject: `Your ${APP_NAME} email address was changed`, text, html };
}

/** A From line naming the gym, on our invitations' own mailbox (CAN-SPAM names the gym as the
 *  sender). `configured` is INVITE_EMAIL_FROM. The characters RFC 5322 treats as special are left
 *  out of the display name, so it needs no quoting. */
function fromLine(configured: string, gymName: string, appName: string): string {
  const open = configured.lastIndexOf("<");
  const box = open >= 0 ? configured.slice(open + 1, configured.lastIndexOf(">")) : configured;
  const name = `${gymName} via ${appName}`.replace(/[()<>[\]:;@\\,."]/g, "").replace(/\s+/g, " ").trim();
  return `${name} <${box}>`;
}

/** The From line of every email a gym sends its members: "Iron House via KWAZO". */
export const memberInviteFrom = (configured: string, gymName: string): string => fromLine(configured, gymName, BRAND);

/** The From line of a staff invitation: "Iron House via KWAZO". */
export const staffInviteFrom = (configured: string, gymName: string): string => fromLine(configured, gymName, APP_NAME);

/** A gym's invitation to a person on its list (Part 3 §9.12). The words are fixed;
 *  the gym's name, city and postal address arrive already cleaned (`cleanGymText`),
 *  and every link is to our own origins. The join link carries no token: joining
 *  needs a sign-in with this same address. */
export function memberInviteEmail(words: {
  to: string;
  gymName: string;
  gymCity: string | null;
  postalAddress: string;
  joinLink: string;
  /** "Not me": a page that tells the gym this address is not its member's. */
  notMeLink: string;
  unsubscribeLink: string;
}): EmailMessage {
  const gym = words.gymName;
  const where = words.gymCity === null || words.gymCity === "" ? gym : `${gym} in ${words.gymCity}`;
  const lead = `${where} has invited you to ${BRAND}, the app its members use.`;
  return memberEmail({
    to: words.to,
    subject: `You're a member of ${gym} — get the app`,
    gymName: gym,
    preheader: lead,
    heading: `Join ${gym} in the app`,
    greeting: null,
    body: [
      paragraph(lead),
      paragraph(`To join ${gym} in the app, sign in with this email address, ${words.to}.`),
      { kind: "button", label: `Join ${gym}`, href: words.joinLink, showLink: true },
      paragraph("This invitation only works when you sign in with this email address."),
      { kind: "link", text: `Not a member of ${gym}?`, label: `Let ${gym} know`, href: words.notMeLink },
    ],
    contact: null,
    why: `You're receiving this because ${gym} has you on its member list and asked us to invite you. We won't send you another unless you ask ${gym} for one.`,
    postalAddress: words.postalAddress,
    unsubscribeHref: words.unsubscribeLink,
  });
}

/** The invitation to the app for somebody who has just joined on the business's website and paid (Q7; Kd, 2026-12-12): a
 *  welcome. The address is their own, proved with a code, so it has no "Not a member?" line. */
export function websiteJoinWelcomeEmail(words: {
  to: string;
  gymName: string;
  gymCity: string | null;
  postalAddress: string;
  joinLink: string;
  unsubscribeLink: string;
}): EmailMessage {
  const gym = words.gymName;
  const where = words.gymCity === null || words.gymCity === "" ? gym : `${gym} in ${words.gymCity}`;
  const lead = `Thanks for joining ${where}. We're glad to have you as a member.`;
  return memberEmail({
    to: words.to,
    subject: `Welcome to ${gym} — get the app`,
    gymName: gym,
    preheader: lead,
    heading: `Welcome to ${gym}`,
    greeting: null,
    body: [
      paragraph(lead),
      paragraph(`To see your membership, get the ${BRAND} app and sign in with this email address, ${words.to}.`),
      { kind: "button", label: "Get started", href: words.joinLink, showLink: true },
      paragraph("Your payment receipt comes from Square in a separate email."),
    ],
    contact: null,
    why: `You're receiving this because you joined ${gym} on its website. We won't send you another unless you ask ${gym} for one.`,
    postalAddress: words.postalAddress,
    unsubscribeHref: words.unsubscribeLink,
  });
}

/** A gym's invitation to help run it (Part 3 §10.3; ROADMAP 4a-i). Fixed words; the
 *  inviter's name, the gym's name and the role arrive already cleaned (`cleanGymText`),
 *  and the one link is to our own sign-in page. It carries no token: accepting needs a
 *  sign-in with this same address. */
export function staffInviteEmail(words: {
  to: string;
  inviterName: string;
  gymName: string;
  role: string;
  days: number;
  signInLink: string;
}): EmailMessage {
  const gym = words.gymName;
  const who = words.inviterName === "" ? gym : words.inviterName;
  const lines = {
    lead: `${who} invited you to help run ${gym} as ${withArticle(words.role)}.`,
    how: `Sign in with this email address, ${words.to}, and press Accept:`,
    only: `The invitation works for ${String(words.days)} days, and only for someone who signs in with this address.`,
    ignore: "If you weren't expecting it, you can ignore this email.",
    footer: `Sent by ${APP_NAME} on behalf of ${gym}.`,
  };
  const text = `${lines.lead}\n\n${lines.how}\n${words.signInLink}\n\n${lines.only}\n\n${lines.ignore}\n\n${lines.footer}\n`;
  const link = (href: string) => `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>`;
  const html =
    `<p>${escapeHtml(lines.lead)}</p>` +
    `<p>${escapeHtml(lines.how)}<br>${link(words.signInLink)}</p>` +
    `<p>${escapeHtml(lines.only)}</p>` +
    `<p>${escapeHtml(lines.ignore)}</p>` +
    `<p style="color:#666;font-size:12px">${escapeHtml(lines.footer)}</p>`;
  return { to: words.to, subject: `Help run ${gym} on ${APP_NAME}`, text, html };
}

/** The gym's owner asks one of its staff to be a co-owner (ROADMAP 4b-i). The names arrive
 *  already cleaned (`cleanGymText`), and the one link is to our own console, with no token:
 *  answering needs a sign-in as this person. */
export function coOwnerRequestEmail(words: { to: string; ownerName: string; gymName: string; days: number; consoleLink: string }): EmailMessage {
  const gym = words.gymName;
  const who = words.ownerName === "" ? `The owner of ${gym}` : words.ownerName;
  const lines = {
    lead: `${who} asked you to be a co-owner of ${gym}.`,
    what: "A co-owner can do everything in the console, except add, change or remove co-owners.",
    how: `Sign in with this email address, ${words.to}, and press Accept on the Overview:`,
    only: `The request works for ${String(words.days)} days.`,
    ignore: "If you weren't expecting it, you can ignore this email.",
    footer: `Sent by ${APP_NAME} on behalf of ${gym}.`,
  };
  const text = `${lines.lead}\n\n${lines.what}\n\n${lines.how}\n${words.consoleLink}\n\n${lines.only}\n\n${lines.ignore}\n\n${lines.footer}\n`;
  const link = (href: string) => `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>`;
  const html =
    `<p>${escapeHtml(lines.lead)}</p>` +
    `<p>${escapeHtml(lines.what)}</p>` +
    `<p>${escapeHtml(lines.how)}<br>${link(words.consoleLink)}</p>` +
    `<p>${escapeHtml(lines.only)}</p>` +
    `<p>${escapeHtml(lines.ignore)}</p>` +
    `<p style="color:#666;font-size:12px">${escapeHtml(lines.footer)}</p>`;
  return { to: words.to, subject: `Be a co-owner of ${gym}`, text, html };
}

/** The gym's owner asks one of its co-owners to be its owner (ROADMAP 4b-ii). As the
 *  co-owner's email: cleaned names, one link to our own console, no token. */
export function ownerRequestEmail(words: { to: string; ownerName: string; gymName: string; days: number; consoleLink: string }): EmailMessage {
  const gym = words.gymName;
  const who = words.ownerName === "" ? `The owner of ${gym}` : words.ownerName;
  const lines = {
    lead: `${who} asked you to be the owner of ${gym}.`,
    what: `As the owner you can also add and remove co-owners. ${who} stays on as a co-owner.`,
    how: `Sign in with this email address, ${words.to}, and press Accept on the Overview:`,
    only: `The request works for ${String(words.days)} days.`,
    ignore: "If you weren't expecting it, you can ignore this email.",
    footer: `Sent by ${APP_NAME} on behalf of ${gym}.`,
  };
  const text = `${lines.lead}

${lines.what}

${lines.how}
${words.consoleLink}

${lines.only}

${lines.ignore}

${lines.footer}
`;
  const link = (href: string) => `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>`;
  const html =
    `<p>${escapeHtml(lines.lead)}</p>` +
    `<p>${escapeHtml(lines.what)}</p>` +
    `<p>${escapeHtml(lines.how)}<br>${link(words.consoleLink)}</p>` +
    `<p>${escapeHtml(lines.only)}</p>` +
    `<p>${escapeHtml(lines.ignore)}</p>` +
    `<p style="color:#666;font-size:12px">${escapeHtml(lines.footer)}</p>`;
  return { to: words.to, subject: `Be the owner of ${gym}`, text, html };
}

/** A lead's follow-up email `step`, sent by the app for the gym (Part 3 §16.3; ROADMAP
 *  20c-v): the letter the lead's panel writes (`leadFollowUpLetter`), signed by the gym,
 *  then who sent it, the gym's postal address and the Stop link. The name, gym name and
 *  address arrive already cleaned (`cleanGymText`), so none can carry a link. Null for a
 *  step that has no letter. */
export function leadFollowUpEmail(words: {
  to: string;
  step: number;
  firstName: string;
  gymName: string;
  postalAddress: string;
  unsubscribeLink: string;
}): EmailMessage | null {
  const letter = leadFollowUpLetter(words.step, words.gymName);
  if (letter === null) return null;
  const gym = words.gymName;
  return memberEmail({
    to: words.to,
    subject: letter.subject,
    gymName: gym,
    preheader: letter.lines[0] ?? letter.subject,
    heading: LEAD_HEADING[words.step] ?? letter.subject,
    greeting: leadGreeting(words.firstName),
    body: letter.lines.map((text) => paragraph(text)),
    contact: null,
    why: `You're receiving this because you asked ${gym} about joining and said they could email you.`,
    postalAddress: words.postalAddress,
    unsubscribeHref: words.unsubscribeLink,
  });
}

/** Each follow-up's heading, short, so it never repeats the letter's first sentence. */
const LEAD_HEADING: Record<number, string> = { 1: "Come and see us", 2: "Would you like to visit?", 3: "Still interested in joining?" };

/** Part 4 §5.2's Day-0 undo email: the one link, to our own restore page,
 *  and the number of days it stays good for — interpolated from the caller,
 *  never restated here, so the email can never promise a window the code
 *  does not keep. */
export function accountDeletionEmail(
  to: string,
  displayName: string,
  restoreLink: string,
  days: number,
): EmailMessage {
  const lead = `${displayName}, your ${APP_NAME} account is scheduled for deletion.`;
  const body =
    `If this was you, there is nothing to do: your data will be permanently removed after ${String(days)} days.\n\n` +
    `If you change your mind, open this link within ${String(days)} days to get your account back:\n\n` +
    `${restoreLink}\n\n` +
    `If you did not ask for this, use the link to keep your account, then sign in and check your settings.`;
  const text = `${lead}\n\n${body}\n\n— ${APP_NAME}`;
  const html =
    `<p>${escapeHtml(lead)}</p>` +
    `<p>If this was you, there is nothing to do: your data will be permanently removed after ${String(days)} days.</p>` +
    `<p>If you change your mind, open this link within ${String(days)} days to get your account back:</p>` +
    `<p><a href="${escapeHtml(restoreLink)}">${escapeHtml(restoreLink)}</a></p>` +
    `<p>If you did not ask for this, use the link to keep your account, then sign in and check your settings.</p>` +
    `<p>— ${APP_NAME}</p>`;
  return { to, subject: `Your ${APP_NAME} account will be deleted in ${String(days)} days`, text, html };
}

/** A card payment that did not go through (18d-iii-ii-a; spec Part 3 §14.8): to whoever's card it
 *  is, from the gym, with at least 7 days to pay another way (Visa). Every line arrives worded and
 *  cleaned by the sender (`cardNotices.ts`); the gym's name, a person's name and the gym's contact
 *  details are the only text that is not ours, and none carries a link. */
export function cardDeclinedEmail(words: {
  to: string;
  gymName: string;
  greeting: string;
  /** "Your $25.00 membership payment to Iron Gym could not be processed." */
  what: string;
  /** "Your Visa ending in 1111 was declined on October 23. The card did not have enough funds." */
  why: string;
  /** "We will retry this payment automatically on October 26."; null where the email cannot say. */
  next: string | null;
  /** "Please make your payment by October 30 using one of the following options:" */
  payBy: string;
  /** The ways to pay, one bullet each. */
  options: readonly string[];
  /** "If you have any questions, you can call 555 0100 or email desk@irongym.com." or null. */
  contact: string | null;
}): EmailMessage {
  return memberEmail({
    to: words.to,
    subject: `Your payment to ${words.gymName} could not be processed`,
    gymName: words.gymName,
    preheader: words.what,
    heading: "Your payment could not be processed",
    greeting: words.greeting,
    body: [
      ...[words.what, words.why, words.next].filter((line): line is string => line !== null).map((text) => paragraph(text)),
      paragraph(words.payBy),
      { kind: "bullets", items: words.options },
    ],
    contact: words.contact,
    why: `You're receiving this because a payment you agreed to with ${words.gymName} did not go through.`,
  });
}

/** A card on file that expires this month (18d-iii-c): to its holder, from the gym, where the gym
 *  switched these reminders on. Every line arrives worded and cleaned by the sender
 *  (`cardExpiry.ts`); none carries a link. */
export function cardExpiringEmail(words: {
  to: string;
  gymName: string;
  greeting: string;
  /** "Your Visa ending in 1111 expires at the end of November 2026." */
  what: string;
  /** "It pays for your membership at Iron Gym." */
  paysFor: string;
  /** "To avoid any interruption to your payments, please give Iron Gym your new card before then at the front desk." */
  ask: string;
  /** "If you have any questions, you can call 555 0100 or email desk@irongym.com." or null. */
  contact: string | null;
}): EmailMessage {
  return memberEmail({
    to: words.to,
    subject: `Your card on file with ${words.gymName} expires this month`,
    gymName: words.gymName,
    preheader: words.what,
    heading: "Your card on file expires this month",
    greeting: words.greeting,
    body: [paragraph(`${words.what} ${words.paysFor}`), paragraph(words.ask)],
    contact: words.contact,
    why: `You're receiving this because you saved a card with ${words.gymName}.`,
  });
}

/** The gym asks the member to add a card in the app (ROADMAP 18d-vii), sent with the message in their inbox. The gym
 *  name and the membership names arrive already cleaned. */
export function cardRequestEmail(words: {
  to: string;
  gymName: string;
  greeting: string;
  /** "Iron Gym asks you to add a card for your Gold Monthly membership." */
  ask: string;
  /** "Once it is added, it is charged automatically each time the membership renews." */
  then: string;
  /** "If you have any questions, you can call 555 0100 or email desk@irongym.com." or null. */
  contact: string | null;
  /** They pay for somebody else's membership: "the memberships you pay for", everywhere in it (round one, L2). */
  others: boolean;
}): EmailMessage {
  const what = words.others ? "the memberships you pay for" : "your membership";
  return memberEmail({
    to: words.to,
    subject: `${words.gymName} asks you to add a card for ${what}`,
    gymName: words.gymName,
    preheader: words.ask,
    heading: words.others ? "Add a card for the memberships you pay for" : "Add a card for your membership",
    greeting: words.greeting,
    body: [
      paragraph(`${words.ask} ${words.then}`),
      { kind: "steps", title: "How to add it", items: ["Open the app on your phone.", "Go to My membership.", "Tap Add card."] },
    ],
    contact: words.contact,
    why: `You're receiving this because ${words.gymName} asked you to add a card for ${what}.`,
  });
}

/** The reminder before a membership renews or its minimum term ends (ROADMAP 18v-iv), and the notice of a price raise
 *  (18w), sent by the gym to whoever pays for it. The words are `renewalReminderWords`'s or `priceRaiseWords`'s, from
 *  names already cleaned. */
export function renewalReminderEmail(words: {
  to: string;
  gymName: string;
  greeting: string;
  subject: string;
  /** "Upcoming membership renewal": short, and the same whoever pays. */
  heading: string;
  lines: readonly string[];
  /** "If you have any questions, you can call 555 0100 or email desk@irongym.com." or null. */
  contact: string | null;
}): EmailMessage {
  return memberEmail({
    to: words.to,
    subject: words.subject,
    gymName: words.gymName,
    preheader: words.lines[0] ?? words.subject,
    heading: words.heading,
    greeting: words.greeting,
    body: words.lines.map((text) => paragraph(text)),
    contact: words.contact,
    why: `You're receiving this because you have or pay for a membership with ${words.gymName}.`,
  });
}

/** The copy of a membership agreement a person signed at the desk (ROADMAP 18u-i): the
 *  details the app filled in, the business's own words and the signature, as signed. The
 *  business's words are kept exactly and never made into links. The gym name arrives
 *  already cleaned (`gymNameForEmail`). */
export function membershipAgreementEmail(words: {
  to: string;
  gymName: string;
  signedName: string;
  byGuardian: boolean;
  signedOn: string;
  facts: readonly { label: string; value: string }[];
  text: string;
  /** The name of the business's other agreement; null for its main one. */
  agreementName: string | null;
}): EmailMessage {
  const gym = words.gymName;
  const lead = `Here is the membership agreement signed with ${gym} on ${words.signedOn}. Keep this email as your copy.`;
  return memberEmail({
    to: words.to,
    subject: `Your membership agreement with ${gym}`,
    gymName: gym,
    preheader: lead,
    heading: "Your membership agreement",
    greeting: null,
    body: [
      paragraph(lead),
      { kind: "details", title: "The membership", rows: words.facts },
      { kind: "document", title: words.agreementName ?? `${gym}'s terms`, text: words.text },
      paragraph(`Signed by ${words.signedName}${words.byGuardian ? ", parent or guardian," : ""} on ${words.signedOn}.`),
    ],
    contact: null,
    why: `You're receiving this as your copy of a membership agreement signed with ${gym}.`,
  });
}

/** The link to sign a membership agreement from afar (ROADMAP 18u-ii-b), sent by the business to
 *  the address on the person's record. The gym and membership names arrive already cleaned
 *  (`gymNameForEmail`); the one link is to our own website, with the token after "#", so no
 *  server's log keeps it. */
export function agreementLinkEmail(words: {
  to: string;
  gymName: string;
  membershipName: string;
  /** The last day it works, in the business's own calendar: "7 Nov 2026". */
  worksUntil: string;
  signLink: string;
}): EmailMessage {
  const gym = words.gymName;
  const lead = `${gym} has asked you to read and sign your membership agreement for ${words.membershipName}.`;
  return memberEmail({
    to: words.to,
    subject: `Sign your membership agreement with ${gym}`,
    gymName: gym,
    preheader: lead,
    heading: "Sign your membership agreement",
    greeting: null,
    body: [
      paragraph(lead),
      paragraph("Open this link to read the agreement and sign it:"),
      { kind: "button", label: "Read and sign", href: words.signLink, showLink: true },
      paragraph(`The link works until ${words.worksUntil}. Once you sign, a copy is emailed to you.`),
      paragraph(`If you weren't expecting this email, you can ignore it, or contact ${gym}.`),
    ],
    contact: null,
    why: `You're receiving this because ${gym} asked you to sign your membership agreement.`,
  });
}

/** A membership cancelled in the app (ROADMAP 18l), to the account that pressed Cancel: the day and time it was
 *  cancelled, and the box's own sentences, so the email says what the screen said. The gym's name arrives already
 *  cleaned (`gymNameForEmail`). */
export function membershipCancelledEmail(words: {
  to: string;
  gymName: string;
  membershipName: string;
  /** "11 Nov 2026 at 14:05", on the business's own clock. */
  cancelledAt: string;
  /** "Cancelled. Gold Monthly ends on 30 Nov 2026." */
  done: string;
  lines: readonly string[];
  notes: readonly string[];
}): EmailMessage {
  const gym = words.gymName;
  const lead = `You cancelled ${words.membershipName} at ${gym} in the app on ${words.cancelledAt}. Keep this email as your confirmation.`;
  return memberEmail({
    to: words.to,
    subject: `${words.membershipName} at ${gym} is cancelled`,
    gymName: gym,
    preheader: words.done,
    heading: "Your membership is cancelled",
    greeting: null,
    body: [lead, words.done, ...words.lines, ...words.notes].map((text) => paragraph(text)),
    contact: null,
    why: `You're receiving this because you cancelled a membership with ${gym} in the app.`,
  });
}

/** A membership kept in the app after it was cancelled there (ROADMAP 18l-ii-a), to the account that pressed Keep: the
 *  day and time, and the keep box's own sentences, so the email says what the screen said. */
export function membershipKeptEmail(words: {
  to: string;
  gymName: string;
  membershipName: string;
  /** "13 Nov 2026 at 14:05", on the business's own clock. */
  keptAt: string;
  /** "Cancellation removed. Gold Monthly will keep renewing until you cancel." */
  done: string;
  lines: readonly string[];
}): EmailMessage {
  const gym = words.gymName;
  const lead = `You removed your cancellation of ${words.membershipName} at ${gym} in the app on ${words.keptAt}. Keep this email as your confirmation.`;
  return memberEmail({
    to: words.to,
    subject: `Your cancellation of ${words.membershipName} at ${gym} is removed`,
    gymName: gym,
    preheader: words.done,
    heading: "Your cancellation is removed",
    greeting: null,
    body: [lead, words.done, ...words.lines].map((text) => paragraph(text)),
    contact: null,
    why: `You're receiving this because you removed a cancellation with ${gym} in the app.`,
  });
}
