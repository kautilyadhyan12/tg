// A member's own membership agreement on the phone (ROADMAP Stage 5 item 20c; spec Part 3 §14.8): the words the
// Membership agreement page, the Gym tab's ask and My membership use, apart from the screens so the tests can read them.
import { MY_AGREEMENTS_TO_SIGN_MAX, MY_AGREEMENT_WORDS, type AgreementEmailed, type MyAgreementResponse, type MyMembershipAgreement } from "@app/shared";
import { signedDay } from "./waiverView";

export const agreementPath = (gymId: string, membershipId: string): string =>
  `/v1/orgs/${encodeURIComponent(gymId)}/memberships/${encodeURIComponent(membershipId)}/agreement/mine`;
export const agreementSignPath = (gymId: string, membershipId: string): string => `${agreementPath(gymId, membershipId)}/sign`;

export const AGREEMENT_PAGE_TITLE = "Membership agreement";
/** Over the membership's own lines on its page, and waiting in the box for the name (44b, as drawn). */
export const THE_DETAILS = "The details";
export const YOUR_FULL_NAME = "Your full name";
export const AGREEMENT_ASK_TITLE = "Sign your membership agreement";
export const agreementAskLine = (business: string, membership: string): string => `${business} asks you to sign the agreement for ${membership}.`;
/** More than one to sign: one ask, which opens My membership, where each has its own Sign. */
export const AGREEMENTS_ASK_TITLE = "Sign your membership agreements";
export const agreementsAskLine = (business: string, names: readonly string[]): string => {
  const [first, ...rest] = names;
  if (first === undefined) return "";
  // The server sends at most MY_AGREEMENTS_TO_SIGN_MAX: at the cap, the true number is not known.
  const others = names.length >= MY_AGREEMENTS_TO_SIGN_MAX ? "more" : rest.length === 1 ? (rest[0] ?? "") : `${String(rest.length)} more`;
  return `${business} asks you to sign the agreements for ${first} and ${others}.`;
};

/** The heading over the business's own words: the agreement's name where it has one. */
export const termsHeading = (business: string, name: string | null): string => name ?? `${business}’s terms`;

export const agreementDoneTitle = (business: string): string => `You signed ${business}’s membership agreement.`;

/** What became of the copy, said under "Signed on …". */
export function copyLine(emailed: AgreementEmailed, business: string): string {
  if (emailed === "sent") return "A copy was emailed to you.";
  if (emailed === "no_email") return `${business} has no email address for you, so no copy was emailed.`;
  return `Your copy couldn't be emailed. Ask ${business} to send it to you.`;
}

export const agreementSignedLine = (signed: { name: string; at: string }, timeZone: string | undefined): string =>
  `Signed on ${signedDay(signed.at, timeZone)} as ${signed.name}.`;

/** What the page says where there is nothing to sign in the app. */
export function notInAppLine(view: MyAgreementResponse): string {
  if (view.state === "at_desk" && view.why !== null) return MY_AGREEMENT_WORDS[view.why];
  return "There is nothing to sign for this membership.";
}

/** `other`: an answer came back, but for another business or membership. */
export function agreementNotRead(status: number | "other" | null): string {
  if (status === 404) return "We couldn't find this membership.";
  if (status === 429) return "Too many tries. Please wait a few minutes and try again.";
  if (status === "other") return "We couldn't load the agreement. Please try again.";
  return "We couldn't load the agreement. Check your connection and try again.";
}

/** The Agreement line's fact on My membership (44b): the day it was signed, or that it waits for the person. Its page, where
 *  it opens one, says who signed it, and what was signed; where it opens none (somebody else pays: what was signed holds the
 *  price), who signed is said here. */
export function agreementFact(a: MyMembershipAgreement, shortDay: (day: string) => string): { text: string; waits: boolean; opens: "Sign" | "View" | null } {
  if (a.state === "to_sign") return { text: "To sign", waits: true, opens: "Sign" };
  if (a.state === "signed") {
    const day = a.signedOn === null ? "Signed" : `Signed ${shortDay(a.signedOn)}`;
    return a.view ? { text: day, waits: false, opens: "View" } : { text: a.signedName === null ? day : `${day} as ${a.signedName}`, waits: false, opens: null };
  }
  return { text: a.why === null ? "Sign it at the front desk." : MY_AGREEMENT_WORDS[a.why], waits: true, opens: null };
}

/** The booking stop's words, where the member can sign in the app: the button beside them opens it. */
export const UNSIGNED_SIGN_HERE = "Your membership agreement isn't signed yet. Sign it to book.";
export const SIGN_AGREEMENT_BUTTON = "Sign agreement";
