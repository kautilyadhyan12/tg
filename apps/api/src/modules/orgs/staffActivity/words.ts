// What each note the server keeps (`audit_log`) says on Staff activity (ROADMAP 4d), as one
// short sentence about what the worker did. The worker's name is shown beside it, so a
// sentence never names them.
//
// Every action the server writes is in exactly one of the two lists below: a sentence, or
// "not something staff did" (a member's own press, or the app on its own). The census test
// reads the source for every action written and fails on one that is in neither.
import { LEAD_STATUS_WORDS, MEMBER_PAYMENT_METHOD_WORDS, cardName, clockWords, dayOfMonthWords, formatMinor, hoursWords, type GymClockFormat, type OrgWords } from "@app/shared";

/** What a sentence is given: the note's own details, and the name of who or what it is
 *  about, looked up at this gym (null when it no longer exists). */
export interface Said {
  meta: Readonly<Record<string, unknown>>;
  about: string | null;
  words: OrgWords;
  /** The gym's currency, for a price note written without one. */
  currency: string;
  /** Who paid, or who pays, where the note names a payer's record (18i), looked up at this gym as
   *  `about` is: null when that record no longer exists. */
  payer?: string | null;
  /** The clock the business reads its times on. */
  clock?: GymClockFormat;
}

const text = (s: Said, key: string): string | null => {
  const v = s.meta[key];
  return typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : null;
};
const count = (s: Said, key: string): number | null => {
  const v = s.meta[key];
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d{1,15}$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) ? n : null;
};
/** "the membership agreement", or another of the business's agreements by name (18u-ii-a). */
const agreementOf = (s: Said): string => {
  const name = text(s, "agreement");
  return name === null ? "the membership agreement" : `the agreement ${name}`;
};
/** " and 2 more products", for a sale of several (18q); nothing for a sale of one. */
const others = (s: Said): string => {
  const n = count(s, "others");
  return n === null || n < 1 ? "" : ` and ${String(n)} more ${n === 1 ? "product" : "products"}`;
};
const money = (s: Said, key: string): string | null => {
  const minor = count(s, key);
  return minor === null ? null : formatMinor(minor, text(s, "currency") ?? s.currency);
};
const quoted = (name: string | null): string => (name === null ? "" : ` “${name}”`);
/** "Visa ending 1111", from a card note's brand and last four (18d-ii). */
const cardOf = (s: Said, brandKey: string, last4Key: string): string | null => {
  const brand = text(s, brandKey);
  const last4 = text(s, last4Key);
  return brand === null || last4 === null || !/^[0-9]{4}$/.test(last4) ? null : cardName({ brand, last4 });
};
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-13" → "13 Oct 2026". */
export function dayWords(day: string | null): string | null {
  const m = day === null ? null : /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (m === null || m[1] === undefined || m[2] === undefined || m[3] === undefined) return null;
  const month = MONTHS[Number(m[2]) - 1];
  return month === undefined ? null : `${String(Number(m[3]))} ${month} ${m[1]}`;
}
const onDay = (s: Said, key: string): string => {
  const day = dayWords(text(s, key));
  return day === null ? "" : ` on ${day}`;
};
const people = (n: number | null, words: OrgWords): string => (n === null ? `some ${words.people}` : n === 1 ? `1 ${words.person}` : `${String(n)} ${words.people}`);
const plural = (n: number | null, one: string, many: string): string => (n === null ? many : n === 1 ? `1 ${one}` : `${String(n)} ${many}`);
// `owner` on an invitation or a role change is a co-owner's (4b-i): the gym's own owner is never invited.
const ROLE_WORDS: Readonly<Record<string, string>> = { owner: "Co-owner", manager: "Manager", trainer: "Trainer" };
const roleOf = (s: Said, nameKey: string, roleKey: string): string | null => text(s, nameKey) ?? (ROLE_WORDS[text(s, roleKey) ?? ""] ?? null);
const asRole = (s: Said, nameKey: string, roleKey: string): string => {
  const role = roleOf(s, nameKey, roleKey);
  return role === null ? "" : ` as ${role}`;
};
const STATUS_WORDS: Readonly<Record<string, string>> = { attended: "attended", no_show: "a no-show", booked: "booked", cancelled: "cancelled", late_cancelled: "a late cancel", waitlisted: "on the waitlist" };

/** Who it is about, when the note names a person; otherwise a few plain words. */
const person = (s: Said): string => s.about ?? `a ${s.words.person} no longer on your list`;
const thing = (s: Said, fallback: string): string => s.about ?? fallback;
/** "Amit Rao's visit", or "the visit of a member no longer on your list". */
const whose = (s: Said, noun: string): string => (s.about === null ? `the ${noun} of a ${s.words.person} no longer on your list` : `${s.about}'s ${noun}`);
const lead = (s: Said): string => (s.about === null ? "a lead since deleted" : `the lead ${s.about}`);

/** Whose staff hours a note is about: a worker, never somebody on the list. */
const worker = (s: Said): string => s.about ?? "a person no longer on your staff";
/** "24 Dec 2026, 9:00 AM to 5:30 PM", from the times a staff-hours note kept (32a-ii); null when they are not there. */
const shiftOf = (s: Said, prefix: "was" | "now"): string | null => {
  const day = text(s, `${prefix}Day`);
  const from = text(s, `${prefix}From`);
  if (dayWords(day) === null || from === null) return null;
  const clock = s.clock ?? "12h";
  const to = text(s, `${prefix}To`);
  const toDay = text(s, `${prefix}ToDay`);
  const end = to === null ? " with no clock-out" : ` to ${clockWords(to, clock)}${toDay === day ? "" : ` on ${dayWords(toDay) ?? "another day"}`}`;
  return `${dayWords(day) ?? ""}, ${clockWords(from, clock)}${end}`;
};
/** " for 21 Dec 2026 to 27 Dec 2026". */
const forDays = (s: Said): string => {
  const from = dayWords(text(s, "from"));
  const to = dayWords(text(s, "to"));
  return from === null || to === null ? "" : from === to ? ` for ${from}` : ` for ${from} to ${to}`;
};

/** A name change and a price change, as gym software says them. */
function renamedOrRepriced(s: Said, noun: string): string {
  const before = text(s, "before");
  const after = text(s, "after") ?? before;
  const from = money(s, "priceBefore");
  const to = money(s, "priceAfter");
  if (before !== null && after !== null && before !== after) {
    return from !== null && to !== null && from !== to ? `Renamed the ${noun} “${before}” to “${after}” and changed its price from ${from} to ${to}` : `Renamed the ${noun} “${before}” to “${after}”`;
  }
  if (from !== null && to !== null && from !== to) return `Changed the price of${quoted(after)} from ${from} to ${to}`;
  return `Changed the ${noun}${quoted(after)}`;
}

/** " of $20.00", or nothing. */
const amountOf = (s: Said): string => {
  const amount = money(s, "amountMinor");
  return amount === null ? "" : ` of ${amount}`;
};
const pay = (s: Said): string => {
  const amount = money(s, "amountMinor");
  return amount === null ? "a payment" : `a payment of ${amount}`;
};
/** "Priya Sharma for Aarav Sharma", where somebody else on the list paid for them (18i): both
 *  as their records are named now; a payer's record that is gone reads as nobody on the list. */
const payerOf = (s: Said): string => s.payer ?? `a ${s.words.person} no longer on your list`;
const fromWhom = (s: Said): string => (text(s, "paidByEntryId") === null ? person(s) : `${payerOf(s)} for ${person(s)}`);
const methodWords = (s: Said): string => {
  const method = text(s, "method");
  const said = method === null ? undefined : (MEMBER_PAYMENT_METHOD_WORDS as Readonly<Record<string, string>>)[method];
  return said === undefined ? "" : ` (${said})`;
};
/** "late cancel fee", from a fee's note (18h-i). */
const feeOf = (s: Said): string => {
  const fee = text(s, "fee");
  return fee === "no_show" ? "no-show fee" : fee === "freeze" ? "freeze fee" : fee === "leave_early" ? "early cancellation fee" : "late cancel fee";
};
const membershipOf = (s: Said): string => {
  const type = text(s, "type");
  return type === null ? "membership" : `${type} membership`;
};

/** What was changed on receipts (`taxDetailsChanged`); "numbers" is how it was kept before the three were told apart. */
const TAX_CHANGE_LINES: Readonly<Record<string, string>> = {
  registered_name: "Changed the registered name on receipts",
  licences: "Changed the licence numbers on receipts",
  tax_numbers: "Changed the tax numbers on receipts",
  gst_registration: "Changed the GST registration on receipts",
  numbers: "Changed the tax numbers on receipts",
  "registered_name+licences": "Changed the registered name and licence numbers on receipts",
  "registered_name+tax_numbers": "Changed the registered name and tax numbers on receipts",
  "licences+tax_numbers": "Changed the tax numbers and licence numbers on receipts",
  "registered_name+licences+tax_numbers": "Changed the registered name and the numbers on receipts",
};
/** India's answer about GST changed with something else (30a-ii): the others' own line, and it. */
const taxChangeLine = (changed: string): string | undefined => {
  const known = TAX_CHANGE_LINES[changed];
  const rest = changed.split("+").filter((part) => part !== "gst_registration").join("+");
  if (known !== undefined || rest === changed) return known;
  const others = TAX_CHANGE_LINES[rest];
  return others === undefined ? undefined : `${others.replace(/ on receipts$/, "")} and the GST registration on receipts`;
};

/** The sentence for every action staff take. */
export const STAFF_LINES: Readonly<Record<string, (s: Said) => string>> = {
  // The gym and its staff
  "org.created": (s) => `Set up the ${s.words.it} in the app`,
  "org.updated": (s) => `Changed the ${s.words.it}'s details`,
  "org.tax_numbers_changed": (s) => taxChangeLine(text(s, "changed") ?? "") ?? "Changed the numbers on receipts",
  "org.trial_started": () => "Started the free trial",
  "org.staff_added": (s) => `Added ${person(s)} to the staff${asRole(s, "roleName", "role")}`,
  "org.staff_removed": (s) => (text(s, "removedWith") === "account_deleted" ? "Left the staff by deleting their account" : `Removed ${person(s)} from the staff`),
  "org.staff_role_changed": (s) => {
    const to = roleOf(s, "toName", "to");
    return to === null ? `Changed ${whose(s, "role")}` : `Changed ${whose(s, "role")} to ${to}`;
  },
  "org.staff_privileges_changed": (s) => `Changed what ${person(s)} can do`,
  "org.staff_hours_on": (s) => `Switched on Records hours for ${person(s)}`,
  "org.staff_hours_off": (s) => `Switched off Records hours for ${person(s)}`,
  "org.staff_hours_week_start": (s) => {
    const day = WEEKDAY_NAMES[(count(s, "weekStart") ?? 0) - 1];
    return day === undefined ? "Changed the day the week starts for staff hours" : `Changed the day the week starts for staff hours to ${day}`;
  },
  "org.staff_hours_approved": (s) => {
    const n = count(s, "people");
    const minutes = count(s, "minutes");
    const whom = n === null || s.about !== null ? `${worker(s)}'s hours` : n === 1 ? "1 person's hours" : `${String(n)} people's hours`;
    return `Approved ${whom}${forDays(s)}${minutes === null ? "" : `: ${hoursWords(minutes)}`}`;
  },
  "org.staff_hours_added": (s) => {
    const now = shiftOf(s, "now");
    return `Added hours for ${worker(s)}${now === null ? "" : `: ${now}`}`;
  },
  "org.staff_hours_changed": (s) => {
    const was = shiftOf(s, "was");
    const now = shiftOf(s, "now");
    return was === null || now === null ? `Changed hours for ${worker(s)}` : `Changed hours for ${worker(s)} from ${was}, to ${now}`;
  },
  "org.staff_hours_removed": (s) => {
    const was = shiftOf(s, "was");
    return `Removed hours for ${worker(s)}${was === null ? "" : `: ${was}`}`;
  },
  "org.staff_hours_exported": (s) => `Exported staff hours${forDays(s)}`,
  // An owner pressed the button in an owner alert's email (owner alerts, 2026-12-05).
  "org.owner_alert_signed_out": (s) => `Signed ${s.about ?? "a person no longer on your staff"} out of KWAZO everywhere from a security email`,
  "org.co_owner_requested": (s) => `Asked ${person(s)} to be a co-owner`,
  "org.co_owner_request_cancelled": (s) => `Cancelled the request to ${person(s)} to be a co-owner`,
  "org.co_owner_accepted": () => "Became a co-owner",
  "org.co_owner_request_declined": () => "Said no to being a co-owner",
  "org.owner_requested": (s) => `Asked ${person(s)} to be the owner`,
  "org.owner_request_cancelled": (s) => `Cancelled the request to ${person(s)} to be the owner`,
  "org.owner_request_declined": () => "Said no to being the owner",
  "org.owner_handed_over": (s) => `Became the owner of the ${s.words.it}`,
  "org.staff_invited": (s) => `Invited ${thing(s, "somebody")} to the staff${asRole(s, "roleName", "role")}`,
  "org.staff_invite_cancelled": (s) => `Cancelled the staff invitation to ${thing(s, "somebody")}`,
  "org.staff_invite_resent": (s) => `Sent the staff invitation to ${thing(s, "somebody")} again`,
  "org.staff_invite_accepted": (s) => `Joined the staff${asRole(s, "roleName", "role")}`,
  "org.staff_role_created": (s) => `Made the staff role${quoted(text(s, "name"))}`,
  "org.staff_role_deleted": (s) => `Deleted the staff role${quoted(text(s, "name"))}`,
  "org.hours_set": () => "Changed the opening hours",
  "org.day_closed": (s) => `Marked the ${s.words.it} closed${onDay(s, "day")}`,
  "org.day_reopened": (s) => `Marked the ${s.words.it} open again${onDay(s, "day")}`,
  "org.start_here_hidden": () => "Hid the Getting started list",
  "org.business_terms_accepted": () => "Accepted KWAZO's Business Terms and Data Processing Agreement",
  "org.start_here_shown": () => "Showed the Getting started list again",
  // The gym's own Square account (18d-i).
  "org.payments_square_connected": (s) => `Connected Square${quoted(text(s, "business"))}`,
  "org.payments_square_location_set": (s) => `Chose the Square location${quoted(text(s, "location"))}`,
  "org.payments_square_disconnected": (s) => `Disconnected Square${quoted(text(s, "business"))}`,
  // Square Terminals (18d-ii-b-i).
  "org.payments_square_connected_again": (s) => `Reconnected Square${quoted(text(s, "business"))}`,
  "org.payments_square_terminal_paired": (s) => {
    const serial = text(s, "serial");
    return serial === null ? "Added a simulated Square Terminal" : `Paired Square Terminal ${serial}`;
  },
  "org.payments_square_terminal_moved": (s) => {
    const serial = text(s, "serial");
    const to = text(s, "to");
    const which = serial === null ? "A simulated Square Terminal" : `Square Terminal ${serial}`;
    return to === null ? `${which} was paired elsewhere` : `${which} was paired with ${to}`;
  },
  "org.payments_square_terminal_removed": (s) => {
    const serial = text(s, "serial");
    return serial === null ? "Removed a simulated Square Terminal" : `Removed Square Terminal ${serial}`;
  },

  // Joining
  "org.member_joined": (s) => `Accepted ${whose(s, "request to join")}`,
  "org.join_rejected": (s) => `Turned down ${whose(s, "request to join")}`,
  "org.code_created": (s) => `Made the join code${quoted(s.about)}`,
  "org.code_updated": (s) => `Changed the join code${quoted(s.about)}`,
  "org.code_rotated": (s) => `Replaced the join code${quoted(s.about)} with a new one`,
  "org.code_removed": (s) => `Removed the join code${quoted(s.about)}`,

  // People in the app
  "org.member_removed": (s) => `Removed ${person(s)} from the app`,
  "org.member_restored": (s) => `Put ${person(s)} back in the app`,
  "org.member_nudged": (s) => `Sent ${person(s)} a come-back message`,
  "org.member_cheered": (s) => `Cheered ${person(s)} on`,
  "org.at_risk_settings_changed": () => "Changed who counts as at risk",
  "org.at_risk_message_sent": (s) => `Sent ${person(s)} a message from At risk`,
  "org.posting_stopped": (s) => `Stopped ${person(s)} from posting updates`,
  "org.posting_allowed": (s) => `Let ${person(s)} post updates again`,
  "leaderboard.taken_off": (s) => `Took ${person(s)} off the leaderboard`,
  "leaderboard.put_back": (s) => `Put ${person(s)} back on the leaderboard`,
  "leaderboard.boards_changed": () => "Changed which leaderboards are shown",

  // The member list
  "org.member_list_confirmed": (s) => `Uploaded the ${s.words.person} list`,
  "org.member_list_entry_added": (s) => `Added ${person(s)} to the ${s.words.person} list`,
  "org.member_list_entry_changed": (s) => `Changed ${whose(s, "details")}`,
  "org.member_list_review_checked": (s) => `Checked ${whose(s, "details")}`,
  "org.member_list_entry_restored": (s) => `Put ${person(s)} back on the ${s.words.person} list`,
  "org.member_list_entry_taken_off": (s) => `Took ${person(s)} off the ${s.words.person} list`,
  "org.member_list_entry_deleted": (s) => (s.about === null ? `Deleted a ${s.words.person} from the list` : `Deleted ${s.about} from the ${s.words.person} list`),
  "org.member_list_entries_merged": (s) => `Merged two records of ${person(s)} into one`,
  "org.member_list_not_duplicates": (s) => `Marked ${person(s)} as not a duplicate`,
  "org.member_list_entry_kept_listed": (s) => `Kept ${person(s)} on the ${s.words.person} list`,
  "org.member_list_unlisted_removed": (s) => `Removed ${people(count(s, "removed"), s.words)} who are no longer on the list from the app`,
  "org.member_list_selected_removed": (s) => `Took ${people(count(s, "moved"), s.words)} off the ${s.words.person} list`,
  "org.member_list_exported": (s) => `Downloaded the ${s.words.person} list`,
  "org.payments_downloaded": (s) => {
    const from = dayWords(text(s, "from"));
    const to = dayWords(text(s, "to"));
    if (s.meta.everyDay === "yes" || from === null || to === null) return "Downloaded every payment";
    return from === to ? `Downloaded the payments of ${from}` : `Downloaded the payments from ${from} to ${to}`;
  },
  "org.member_list_invited": (s) => `Invited ${s.words.people} on the list to the app`,
  "org.member_list_entry_invited": (s) => `Invited ${person(s)} to the app`,
  "org.member_list_invite_sent_again": (s) => `Sent ${whose(s, "invitation to the app")} again`,
  "org.member_note_added": (s) => `Added a note to ${person(s)}`,
  "org.member_note_deleted": (s) => `Deleted a note on ${person(s)}`,
  "org.member_tag_added": (s) => `Added a tag to ${person(s)}`,
  "org.member_tag_removed": (s) => `Removed a tag from ${person(s)}`,
  "org.member_tag_added_to_selected": (s) => `Added the tag${quoted(s.about)} to ${people(count(s, "people"), s.words)}`,
  "org.member_tag_removed_from_selected": (s) => `Took the tag${quoted(s.about)} off ${people(count(s, "people"), s.words)}`,
  "org.member_tag_renamed": (s) => `Renamed a tag${s.about === null ? "" : ` to “${s.about}”`}`,
  "org.member_tag_deleted": (s) => `Deleted a tag used by ${people(count(s, "people"), s.words)}`,
  "org.pt_sessions_ended": (s) => `Ended ${plural(count(s, "ptSessionsEnded"), "personal training session", "personal training sessions")} of people who left the list`,

  // Memberships and money
  "org.membership_type_created": (s) => {
    const price = money(s, "priceMinor");
    return `Added the membership${quoted(text(s, "name"))}${price === null ? "" : ` at ${price}`}`;
  },
  "org.membership_type_updated": (s) => renamedOrRepriced(s, "membership"),
  "org.membership_type_archived": (s) => `Archived the membership${quoted(text(s, "name"))}`,
  "org.membership_type_restored": (s) => `Put the membership${quoted(text(s, "name"))} back on sale`,
  "org.membership_word_linked": (s) => `Matched “${text(s, "word") ?? "a word"}” on the list to the membership${quoted(text(s, "type"))}`,
  "org.membership_word_unlinked": (s) => `Stopped matching “${text(s, "word") ?? "a word"}” on the list to a membership`,
  "org.held_membership_given": (s) => `Gave ${person(s)} the ${membershipOf(s)}`,
  // Since 18a-i staff only take a bare paid mark back (`undoMark`); the hourly run moves it on.
  "org.held_membership_paid": (s) => {
    const before = count(s, "paidBefore");
    const after = count(s, "paidAfter");
    return before !== null && after !== null && after < before ? `Took back a paid mark on ${whose(s, membershipOf(s))}` : `Marked ${whose(s, membershipOf(s))} as paid`;
  },
  // Frozen where the gym charges a freeze fee and staff unticked it: a waiver, said so (18z).
  "org.held_membership_frozen": (s) =>
    `Froze ${whose(s, membershipOf(s))}${(count(s, "freezeFeeOffered") ?? 0) > 0 && count(s, "freezeFeeMinor") === 0 ? " with no freeze fee" : ""}`,
  "org.held_membership_unfrozen": (s) => `Unfroze ${whose(s, membershipOf(s))}`,
  "org.held_membership_cancelled": (s) => `Cancelled ${whose(s, membershipOf(s))}`,
  // A cancel undone, so it renews again (18l-ii-a; staff's own Undo cancel is 18l-ii-b).
  "org.held_membership_kept": (s) => `Reactivated ${whose(s, membershipOf(s))}`,
  "org.held_membership_changed": (s) => {
    const to = text(s, "toType");
    return `Changed ${whose(s, membershipOf(s))}${to === null ? "" : ` to ${to}`}`;
  },
  "org.member_payment_recorded": (s) => `Recorded ${pay(s)} from ${fromWhom(s)}${methodWords(s)}`,
  // Square took the money on the Terminal, and the bill had changed meanwhile (18d-vi-a).
  // Square's answer could not be read past its time, so the money may have been taken (18d-vi-a).
  // A sale at Sell (18d-vi-b-ii) is named as one: it may be a walk-in's.
  // A member's payment page in the app, closed by staff from the person's page (18k-ii-a).
  "org.app_payment_closed": (s) => `Closed the payment page in the app for ${whose(s, text(s, "purchase") === "true" ? "purchase" : "bill")}`,
  // A purchase in the app that gave nothing, checked in Square by staff (18k-iii-a).
  "org.app_purchase_checked": (s) => `Marked ${whose(s, "app purchase")} as resolved`,
  "org.terminal_payment_unchecked": (s) =>
    text(s, "sale") === "true"
      ? `Started a sale${amountOf(s)} on a Square Terminal that couldn't be checked. Check it in Square`
      : `Started ${pay(s)} from ${person(s)} on a Square Terminal that couldn't be checked. Check it in Square`,
  "org.terminal_payment_not_recorded": (s) =>
    text(s, "sale") === "true"
      ? text(s, "why") === "key_taken"
        ? `Took a sale${amountOf(s)} on a Square Terminal that another sale was recorded under, so it isn't recorded. Check it in Square`
        : `Square took another amount than asked for a sale on a Square Terminal, so the sale isn't recorded. Refund it in Square`
      : text(s, "why") === "amount_differs"
      ? `Square took another amount than asked from ${person(s)} on a Square Terminal, so it isn't recorded. Refund it in Square`
      : text(s, "feeBillId") === null
        ? `Took ${pay(s)} from ${person(s)} on a Square Terminal, but the bill had changed, so it isn't recorded. Check it in Square`
        : `Took ${pay(s)} from ${person(s)} on a Square Terminal for a fee no longer owed, so it isn't recorded. Refund it in Square`,
  // A card on file charged from Record payment (18d-iii-i): what Square said, when it was not paid.
  "org.card_charge_declined": (s) => `${cardOf(s, "brand", "last4") ?? "The card on file"} was declined for ${pay(s)} from ${person(s)}`,
  "org.card_charge_refused": (s) => `Square wouldn't charge ${cardOf(s, "brand", "last4") ?? "the card on file"} for ${pay(s)} from ${person(s)}. Check the card on file and your Square account`,
  "org.card_charge_unchecked": (s) => `Charged ${cardOf(s, "brand", "last4") ?? "the card on file"} for ${pay(s)} from ${person(s)}, but Square never answered. Check it in Square`,
  "org.card_charge_not_recorded": (s) =>
    text(s, "why") === "amount_differs"
      ? `Square took another amount than asked from ${cardOf(s, "brand", "last4") ?? "the card on file"} for ${person(s)}, so it isn't recorded. Refund it in Square`
      : text(s, "why") === "not_ours"
        ? `Square answered a charge to ${cardOf(s, "brand", "last4") ?? "the card on file"} for ${person(s)} with a payment that doesn't match it, so it isn't recorded. Check it in Square`
        : `Charged ${cardOf(s, "brand", "last4") ?? "the card on file"} for ${pay(s)} from ${person(s)}, but the bill had changed, so it isn't recorded. Check it in Square`,
  // A payment taken in Square's own app taken off the bill it was put on (18d-iii-b-i).
  "org.member_payment_undone": (s) =>
    text(s, "reason") === "not_this_bill" ? `Took ${pay(s)} taken in Square Point of Sale off ${whose(s, "bill")}` : `Undid ${pay(s)} from ${person(s)}`,
  "org.member_bill_cancelled": (s) => {
    const amount = money(s, "amountMinor");
    return `Cancelled ${whose(s, "bill")}${amount === null ? "" : ` of ${amount}`}`;
  },
  "org.member_refund_noted": (s) => {
    const amount = money(s, "amountMinor");
    return `Recorded a refund${amount === null ? "" : ` of ${amount}`} to ${person(s)}${methodWords(s)}`;
  },
  "org.member_refund_sent": (s) => {
    const amount = money(s, "amountMinor");
    return `Refunded${amount === null ? "" : ` ${amount}`} to ${cardOf(s, "brand", "last4") ?? "the card"} for ${person(s)}`;
  },
  "org.sale_refund_in_square": (s) => {
    const amount = money(s, "amountMinor");
    return `${amount ?? "A refund"} of a sale of ${text(s, "product") ?? "a product"} was refunded in Square to ${cardOf(s, "brand", "last4") ?? "the card"}`;
  },
  "org.sale_refund_chargeback": (s) => {
    const amount = money(s, "amountMinor");
    return `${amount ?? "A payment"} of a sale of ${text(s, "product") ?? "a product"} went back to ${cardOf(s, "brand", "last4") ?? "the card"} because a chargeback was lost`;
  },
  "org.sale_chargeback_to_place": (s) => {
    const amount = money(s, "amountMinor");
    return `A chargeback of ${amount ?? "some money"} on a sale was lost, and its product is still to be chosen`;
  },
  "org.sale_chargeback_placed": (s) => {
    const amount = money(s, "amountMinor");
    return `Said that a lost chargeback of ${amount ?? "some money"} was for ${text(s, "product") ?? "a product"}`;
  },
  "org.sale_refund_placed": (s) => {
    const amount = money(s, "amountMinor");
    return `Said that ${amount ?? "a refund"} refunded in Square was for ${text(s, "product") ?? "a product"}`;
  },
  "org.sale_refund_to_place": (s) => {
    const amount = money(s, "amountMinor");
    return `${amount ?? "A refund"} of a sale was refunded in Square, and its product is still to be chosen`;
  },
  "org.sale_refund_replaced": (s) => {
    const amount = money(s, "amountMinor");
    return `A recorded refund${amount === null ? "" : ` of ${amount}`} on a sale of ${text(s, "product") ?? "a product"} was replaced by Square's own record`;
  },
  "org.member_refund_in_square": (s) => {
    const amount = money(s, "amountMinor");
    return `${amount ?? "A refund"} was refunded in Square to ${cardOf(s, "brand", "last4") ?? "the card"} for ${person(s)}`;
  },
  "org.chargeback": (s) => {
    const amount = money(s, "amountMinor");
    const state = text(s, "state");
    const noun = state?.startsWith("INQUIRY") === true ? "A bank inquiry" : "A chargeback";
    const what = amount === null ? noun : `${noun} of ${amount}`;
    const on = text(s, "entryId") === null ? "" : ` for ${person(s)}`;
    switch (state) {
      case "INQUIRY_CLOSED":
        return `${what}${on} was closed by the bank`;
      case "WON":
        return `${what}${on} was won`;
      case "LOST":
        return `${what}${on} was lost`;
      case "ACCEPTED":
        return `${what}${on} was accepted in Square`;
      case "PROCESSING":
      case "INQUIRY_PROCESSING":
        return `${what}${on} is being reviewed by the bank`;
      default:
        return `${what}${on} came in from Square`;
    }
  },
  "org.member_refund_chargeback": (s) => {
    const amount = money(s, "amountMinor");
    return `${amount ?? "A payment"} went back to ${cardOf(s, "brand", "last4") ?? "the card"} for ${person(s)} because a chargeback was lost`;
  },
  "org.chargeback_charges_started": (s) => `Automatic payments were resumed for ${person(s)} after a lost chargeback`,
  "org.autopay_paused": (s) => `Automatic payments were paused for ${person(s)}. Their card stays saved`,
  "org.autopay_resumed": (s) => `Automatic payments were resumed for ${person(s)}`,
  "org.autopay_pause_ended_by_payer": (s) => `The pause of automatic payments for ${person(s)} ended, as somebody else now pays for them`,
  "org.member_refund_replaced": (s) => {
    const amount = money(s, "amountMinor");
    return `A recorded refund${amount === null ? "" : ` of ${amount}`} for ${person(s)} was replaced by Square's own record`;
  },
  "org.member_refund_failed": (s) => {
    const amount = money(s, "amountMinor");
    return `Square could not refund${amount === null ? "" : ` ${amount}`} to ${person(s)}. No money went back`;
  },
  "org.member_refund_undone": (s) => {
    const amount = money(s, "amountMinor");
    return `Undid a refund${amount === null ? "" : ` of ${amount}`} to ${person(s)}`;
  },
  "org.bill_settings_changed": () => "Changed when an unpaid bill shows as Payment due",
  "org.bill_day_changed": (s) => {
    const day = count(s, "billDay");
    return day === null ? "Stopped billing new memberships on one day of the month" : `Set new memberships to be billed on the ${dayOfMonthWords(day)} of each month`;
  },
  "org.freeze_fee_changed": (s) => {
    const fee = count(s, "freezeFeeMinor");
    return fee === null || fee === 0 ? "Stopped charging a freeze fee" : "Changed the freeze fee charged each month a membership is frozen";
  },
  "org.card_expiry_reminders_changed": (s) =>
    text(s, "cardExpiryReminders") === "on" ? "Turned on reminder emails before a saved card expires" : "Turned off reminder emails before a saved card expires",
  "org.member_fee_paid": (s) => `Recorded ${pay(s)} from ${fromWhom(s)} for a ${feeOf(s)}${methodWords(s)}`,
  "org.member_fee_waived": (s) => {
    const amount = money(s, "amountMinor");
    return `Waived ${whose(s, feeOf(s))}${amount === null ? "" : ` of ${amount}`}`;
  },
  "org.member_fee_kept": (s) => {
    const amount = money(s, "amountMinor");
    return `Kept ${whose(s, feeOf(s))}${amount === null ? "" : ` of ${amount}`}, no longer owed`;
  },
  "org.refund_not_needed": (s) => {
    const amount = money(s, "amountMinor");
    const what = text(s, "product");
    return `Marked no refund needed${amount === null ? "" : ` on ${amount}`} for ${what ?? person(s)}`;
  },
  "org.member_fee_payment_voided": (s) =>
    text(s, "reason") === "not_this_bill" ? `Took ${pay(s)} taken in Square Point of Sale off ${whose(s, feeOf(s))}` : `Voided ${pay(s)} from ${person(s)} for a ${feeOf(s)}`,
  "org.member_payer_set": (s) => `Set ${payerOf(s)} to pay for ${person(s)}`,
  "org.member_payer_removed": (s) => `Stopped ${payerOf(s)} paying for ${person(s)}`,
  "org.member_card_saved": (s) => {
    const before = cardOf(s, "replacedBrand", "replacedLast4");
    // Saved on the gym's Square Terminal (18d-ii-b-ii): the person agreed and gave the card there.
    const where = text(s, "via") === "terminal" ? " on a Square Terminal" : "";
    return `Saved ${cardOf(s, "brand", "last4") ?? "a card"} for ${person(s)}${where}${before === null ? "" : `, in place of ${before}`}`;
  },
  "org.member_card_removed": (s) => `Removed ${cardOf(s, "brand", "last4") ?? "a card"} from ${person(s)}`,
  "org.product_created": (s) => {
    const price = money(s, "priceMinor");
    return `Added the product${quoted(text(s, "name"))}${price === null ? "" : ` at ${price}`}`;
  },
  "org.product_updated": (s) => renamedOrRepriced(s, "product"),
  "org.product_archived": (s) => `Archived the product${quoted(text(s, "name"))}`,
  "org.product_restored": (s) => `Put the product${quoted(text(s, "name"))} back on sale`,
  "org.sale_recorded": (s) => {
    const total = money(s, "totalMinor");
    const what = `${String(count(s, "quantity") ?? 1)} × ${text(s, "product") ?? "a product"}${others(s)}`;
    return `Sold ${what}${total === null ? "" : ` for ${total}`}${s.about === null ? "" : ` to ${s.about}`}${methodWords(s)}`;
  },
  "org.sale_undone": (s) => `Undid the sale of ${String(count(s, "quantity") ?? 1)} × ${text(s, "product") ?? "a product"}${others(s)}`,
  "org.sale_refund_noted": (s) => {
    const amount = money(s, "amountMinor");
    return `Recorded a refund${amount === null ? "" : ` of ${amount}`} for ${text(s, "product") ?? "a product"}${methodWords(s)}`;
  },
  "org.sale_refund_sent": (s) => {
    const amount = money(s, "amountMinor");
    return `Refunded${amount === null ? "" : ` ${amount}`} to ${cardOf(s, "brand", "last4") ?? "the card"} for ${text(s, "product") ?? "a product"}`;
  },
  "org.sale_refund_failed": (s) => {
    const amount = money(s, "amountMinor");
    return `Square could not refund${amount === null ? "" : ` ${amount}`} for ${text(s, "product") ?? "a product"}. No money went back`;
  },
  "org.sale_refund_undone": (s) => {
    const amount = money(s, "amountMinor");
    return `Undid a refund${amount === null ? "" : ` of ${amount}`} for ${text(s, "product") ?? "a product"}`;
  },
  "org.tax_rate_created": (s) => `Added the tax${quoted(text(s, "name"))}`,
  "org.tax_rate_updated": (s) => `Changed the tax${quoted(text(s, "after") ?? text(s, "before"))}`,
  "org.tax_rate_removed": (s) => `Removed the tax${quoted(text(s, "name"))}`,
  "org.tax_rate_charged_on": (s) => `Changed what the tax${quoted(text(s, "name"))} is charged on`,
  "org.sales_tax_changed": () => "Changed whether prices include tax",
  "org.discount_created": (s) => `Added the discount${quoted(text(s, "name"))}`,
  "org.discount_updated": (s) => `Changed the discount${quoted(text(s, "name") ?? text(s, "before"))}`,
  "org.discount_archived": (s) => `Archived the discount${quoted(text(s, "name"))}`,
  "org.discount_restored": (s) => `Put the discount${quoted(text(s, "name"))} back in use`,

  // Your plan for this app
  "billing.checkout_started": () => "Started paying for your plan",
  "billing.cancel_requested": () => "Asked to cancel your plan",
  "billing.cancel_withdrawn": () => "Kept your plan going instead of cancelling it",
  "billing.size_change_scheduled": () => "Chose a smaller plan from the next bill",
  "billing.size_change_started": () => "Started changing the size of your plan",
  "billing.size_change_kept": () => "Kept the size of your plan as it was",
  "billing.size_checkout_started": () => "Started changing the size of your plan",
  "billing.size_scheduled": () => "Chose a smaller plan from the next bill",

  // Classes
  "org.class_type_created": (s) => `Added the class${quoted(text(s, "name"))}`,
  "org.class_type_updated": (s) => {
    const before = text(s, "before");
    const after = text(s, "after");
    return before !== null && after !== null && before !== after ? `Renamed the class “${before}” to “${after}”` : `Changed the class${quoted(after ?? before)}`;
  },
  "org.class_type_archived": (s) => `Archived the class${quoted(text(s, "name"))}`,
  "org.class_type_restored": (s) => `Put the class${quoted(text(s, "name"))} back`,
  "org.class_schedule_created": (s) => `Added${quoted(text(s, "classType") ?? s.about)} to the timetable`,
  "org.class_schedule_moved": (s) => `Changed${quoted(s.about)} on the timetable`,
  "org.class_schedule_updated": (s) => `Changed${quoted(s.about)} on the timetable`,
  "org.class_schedule_ended": (s) => `Took${quoted(s.about)} off the timetable`,
  "org.class_schedule_online_changed": (s) => `Changed whether${quoted(s.about)} is online`,
  "org.class_session_changed": (s) => `Changed one${quoted(s.about)} class${onDay(s, "date")}`,
  "org.class_session_cancelled": (s) => `Cancelled${quoted(s.about)}${onDay(s, "date")}`,
  "org.class_session_restored": (s) => `Put${quoted(s.about)} back on${onDay(s, "date")}`,
  // Who taught a class that is over, and whether it took place (32b-i).
  "org.class_coach_recorded": (s) => `Recorded ${worker(s)} as the coach of${quoted(text(s, "className"))}${onDay(s, "date")}`,
  "org.class_no_coach_recorded": (s) => `Recorded that${quoted(s.about)}${onDay(s, "date")} took place without a coach`,
  "org.class_took_place": (s) => `Recorded that${quoted(s.about)}${onDay(s, "date")} took place`,
  "org.class_not_held": (s) => `Recorded that${quoted(s.about)}${onDay(s, "date")} did not take place`,
  "org.class_left_unmarked": (s) => `Left attendance unmarked for${quoted(s.about)}${onDay(s, "date")}`,
  "org.class_session_online_changed": (s) => `Changed whether one${quoted(s.about)} class is online`,
  "org.class_booking_marked": (s) => {
    const status = STATUS_WORDS[text(s, "status") ?? ""];
    return status === undefined ? `Changed ${whose(s, "class booking")}` : `Marked ${person(s)} as ${status} in a class`;
  },
  "org.class_booking_removed": (s) => `Removed ${whose(s, "class booking")}`,
  "org.booking_settings_changed": () => "Changed the booking rules",

  // Personal training
  "org.trainer_hours_saved": (s) => `Changed ${whose(s, "hours for personal training")}`,
  "org.trainer_time_off_added": (s) => {
    const from = dayWords(text(s, "from"));
    const to = dayWords(text(s, "to"));
    return `Added time off for ${person(s)}${from === null ? "" : to === null || to === from ? ` on ${from}` : ` from ${from} to ${to}`}`;
  },
  "org.trainer_time_off_removed": (s) => `Removed time off for ${person(s)}`,
  "org.pt_booked": (s) => `Booked a personal training session for ${person(s)}${onDay(s, "on")}`,
  "org.pt_cancelled": (s) => `Cancelled ${whose(s, "personal training session")}`,
  "org.pt_marked": (s) => {
    const status = STATUS_WORDS[text(s, "status") ?? ""];
    return status === undefined ? `Changed ${whose(s, "personal training session")}` : `Marked ${whose(s, "personal training session")} as ${status}`;
  },

  // Check-in and visits
  "org.checkin_device_added": (s) => `Added the check-in device${quoted(s.about)}`,
  "org.checkin_device_link": (s) => `Made a new set-up link for the check-in device${quoted(s.about)}`,
  "org.checkin_device_off": (s) => `Switched off the check-in device${quoted(s.about)}`,
  "org.checkin_rules_changed": () => "Changed who can check in",
  "attendance.visit_added": (s) => `Added a visit for ${person(s)}${onDay(s, "day")}`,
  "attendance.visit_removed": (s) => `Removed ${whose(s, "visit")}${onDay(s, "day")}`,
  "org.waiver_signed": (s) =>
    text(s, "signer") === "guardian" ? `Had ${whose(s, "parent or guardian")} sign the waiver at the desk` : `Had ${person(s)} sign the waiver at the desk`,
  "org.waiver_saved": () => "Saved the waiver",
  "org.waiver_stopped": () => "Stopped asking for the waiver",
  "org.waiver_in_use_again": () => "Started asking for the waiver again",
  // The membership agreement (18u-i): signed at the desk for one membership.
  "org.agreement_signed": (s) =>
    text(s, "signer") === "guardian"
      ? `Had ${whose(s, "parent or guardian")} sign the membership agreement at the desk`
      : `Had ${person(s)} sign the membership agreement at the desk`,
  // Signing from afar (18u-ii-b): the link staff emailed. The signing itself has nobody at the desk (NOT_STAFF).
  "org.agreement_link_sent": (s) => `Emailed ${person(s)} a link to sign the membership agreement`,
  // Another of the business's agreements (18u-ii-a) names itself.
  "org.agreement_saved": (s) => `Saved ${agreementOf(s)}`,
  "org.agreement_stopped": (s) => `Stopped asking for ${agreementOf(s)}`,
  "org.agreement_in_use_again": (s) => `Started asking for ${agreementOf(s)} again`,
  "org.agreement_added": (s) => `Added the agreement ${text(s, "agreement") ?? ""}`.trimEnd(),
  // Before they book (18u-iv): meta `unsigned` is "let_book -> stop" or the other way.
  "org.agreement_bookings_changed": (s) =>
    (text(s, "unsigned") ?? "").endsWith("stop")
      ? `Stopped new bookings until ${s.words.people} sign their membership agreement`
      : `Let ${s.words.people} book before they sign their membership agreement`,

  // Leads
  "org.lead_added": (s) => `Added ${lead(s)}`,
  "org.lead_changed": (s) => {
    const status = text(s, "status");
    const said = status === null ? undefined : (LEAD_STATUS_WORDS as Readonly<Record<string, string>>)[status];
    return said === undefined ? `Changed ${lead(s)}` : `Marked ${lead(s)} as ${said}`;
  },
  "org.lead_follow_up_sent": (s) => `Marked a follow-up email as sent to ${lead(s)}`,
  "org.lead_deleted": (s) => (s.about === null ? "Deleted a lead" : `Deleted the lead ${s.about}`),
  "org.leads_selected_deleted": (s) => `Deleted ${plural(count(s, "deleted"), "lead", "leads")}`,
  "org.lead_joined": (s) => `Marked ${lead(s)} as Joined`,
  "org.lead_emails_changed": () => "Changed the follow-up emails to leads",
  "org.referrals_changed": (s) => (text(s, "on") === "false" ? "Switched off Refer a friend" : "Changed Refer a friend"),
  "org.leads_imported": (s) => `Added ${plural(count(s, "added"), "lead", "leads")} from a file`,

  // Updates, events and challenges
  "org.post_added": () => "Posted an update",
  "org.post_pinned": () => "Pinned an update",
  "org.post_unpinned": () => "Unpinned an update",
  "org.post_removed": () => "Removed an update",
  "org.post_kept": () => "Kept an update that was reported",
  "org.picture_removed": (s) => `Removed ${whose(s, "photo")}`,
  "org.picture_allowed": (s) => `Allowed ${whose(s, "photo")}`,
  "org.post_photos_allowed": () => "Allowed the photos on an update",
  "org.picture_kept": (s) => `Kept ${whose(s, "photo")} that was reported`,
  "org.member_posts_on": (s) => `Let ${s.words.people} post updates`,
  "org.member_posts_off": (s) => `Stopped ${s.words.people} from posting updates`,
  "org.comment_added": () => "Wrote a comment on an update",
  "org.comment_removed": () => "Removed a comment on an update",
  "org.comment_kept": () => "Kept a comment that was reported",
  "org.member_comments_on": (s) => `Let ${s.words.people} comment on updates`,
  "org.member_comments_off": (s) => `Stopped ${s.words.people} from commenting on updates`,
  "org.page_changed": (s) => `Changed the ${s.words.it}'s page`,
  "org.page_photo_added": (s) => `Added a photo to the ${s.words.it}'s page`,
  "org.page_photo_removed": (s) => `Removed a photo from the ${s.words.it}'s page`,
  "org.page_photos_ordered": (s) => `Changed the order of the photos on the ${s.words.it}'s page`,
  "org.page_logo_added": (s) => `Added the ${s.words.it}'s logo`,
  "org.page_logo_changed": (s) => `Changed the ${s.words.it}'s logo`,
  "org.page_logo_removed": (s) => `Removed the ${s.words.it}'s logo`,
  "org.event_added": (s) => `Added the event${quoted(s.about)}`,
  "org.event_changed": (s) => `Changed the event${quoted(s.about)}`,
  "org.event_cancelled": (s) => `Cancelled the event${quoted(s.about)}`,
  "org.event_uncancelled": (s) => `Put the event${quoted(s.about)} back on`,
  "org.event_person_removed": (s) => `Took somebody off the event${quoted(s.about)}`,
  "org.challenge_added": (s) => `Started the challenge${quoted(s.about)}`,
  "org.challenge_changed": (s) => `Changed the challenge${quoted(s.about)}`,
  "org.challenge_cancelled": (s) => `Cancelled the challenge${quoted(s.about)}`,
  "org.challenge_uncancelled": (s) => `Put the challenge${quoted(s.about)} back on`,
  "org.challenge_scores_set": (s) => `Entered scores for ${people(count(s, "people"), s.words)} in the challenge${quoted(s.about)}`,
  "org.challenge_teams_set": (s) => `Put ${people(count(s, "people"), s.words)} into teams in the challenge${quoted(s.about)}`,

  // Messages
  "org.group_message_sent": (s) => {
    const kind = text(s, "kind");
    const what = kind === "notice" ? "a notice" : kind === "news" ? "an offer or greeting" : "a message";
    return `Sent ${what} to ${people(count(s, "people"), s.words)}`;
  },
  // A business's own ready-made messages (28c): their titles and words are kept out of the log.
  "org.ready_made_saved": (s) => `Saved ${text(s, "kind") === "notice" ? "a notice" : text(s, "kind") === "news" ? "an offer or greeting" : "a message"} as a ready-made message`,
  "org.ready_made_changed": () => "Changed a ready-made message",
  "org.ready_made_removed": () => "Removed a ready-made message",
  "org.card_request_sent": (s) => `Asked ${people(count(s, "people"), s.words)} to add their card in the app`,
  "org.message_settings_changed": (s) => `Changed which messages ${s.words.people} get`,
};

/** Notes that are not something staff did: a member's own press, a visitor's form, the
 *  payment provider, or the app on its own. Never on Staff activity. */
export const NOT_STAFF: ReadonlySet<string> = new Set([
  // KWAZO took the business's website down, or put it back, from the admin page (Q6).
  "org.page_taken_down",
  "org.page_put_back",
  "org.join_applied",
  "org.join_nudged",
  "org.join_expired",
  "org.invitation_accepted",
  "org.invitation_declined",
  "org.invitation_not_me",
  "org.staff_invite_declined",
  "member.pt_booked",
  "member.pt_cancelled",
  "org.member_post_added",
  "org.member_post_removed",
  "org.member_comment_removed",
  "org.lead_enquiry",
  // The person signs from the emailed link, with nobody at the desk (18u-ii-b).
  "org.agreement_signed_by_link",
  // The member, or whoever pays for them, cancels in the app (18l): said on the person's page and Overview instead.
  "org.held_membership_cancelled_in_app",
  // The member, or whoever pays for them, keeps it in the app (18l-ii-a), said as the cancel is.
  "org.held_membership_kept_in_app",
  // The member signs in the app (20c).
  "member.agreement_signed",
  "org.lead_unsubscribed",
  "org.lead_complained",
  "org.restored",
  "org.archived",
  "org.trial_expired",
  "org.trial_ended_first_people",
  "org.trial_look",
  "org.member_list_deleted",
  "org.member_bills_opened",
  "org.member_fees_opened",
  "org.member_fees_removed",
  "org.held_membership_count_moved",
  "org.challenge_result_posted",
  "org.referral_member_gift_given",
  "org.referral_member_gift_used",
  "org.referral_member_gift_taken_back",
  "org.referral_member_gift_waiting_again",
  "org.held_membership_gift_days_added",
  "org.held_membership_gift_days_taken_back",
  "org.payments_square_removed_in_square",
  "org.payments_square_stopped",
  "member.card_saved",
  "member.card_removed",
  // A member paying a bill on Square's own page in the app (18k-ii-a): the payment shows on their page.
  "member.app_payment_paid",
  "member.app_payment_not_recorded",
  // A member buying a line in the app (18k-iii-a): the membership shows on their page.
  "member.app_purchase_paid",
  "member.app_purchase_not_recorded",
  "org.member_card_removed_in_square",
  "billing.trial_replaced",
  "billing.size_replaced",
  "billing.plan_followed",
  "billing.duplicate",
  // A payment that landed with more members than its size (4a-ii): the worker sets it aside, and the owner is told then.
  "billing.too_many_members",
  // A payment from a card from outside India, on India's prices (4b-ii): set aside the same way.
  "billing.foreign_card",
  "billing.trial_started",
  "billing.converted",
  "billing.activated",
  "billing.payment_failed",
  "billing.recovered",
  "billing.plan_changed",
  "billing.cancel_scheduled",
  "billing.renewed",
  "billing.updated",
  "billing.ended",
  "billing.reactivated",
  "billing.grace_ended",
  "billing.size_change_not_made",
  "billing.size_change_fitted",
  "billing.size_change_decided",
  "user.purged",
]);

/** Every action shown, for the database's own filter. */
export const STAFF_ACTIONS: readonly string[] = Object.keys(STAFF_LINES);
