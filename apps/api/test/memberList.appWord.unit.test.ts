// THE APP WORD, as a table (spec Part 3 §18.4; ROADMAP 5b-v-a-i). `appReason` decides WHY a
// person is where they are and `appWord` shows it as one of three words; they decide what
// a gym's staff read about a person, so every row of the spec's table is a case, the
// invitation histories found in the local databases on 2026-09-27 are cases, and every
// combination of invitation facts the types allow is swept for a word that is never
// false about the facts it was given.
import { describe, expect, it } from "vitest";
import {
  MEMBER_INVITE_EMAIL_REASON_WORDS,
  memberInviteEmailReasonSchema,
  memberInviteEmailResultSchema,
  memberInviteEmailStateSchema,
  memberInviteStateSchema,
  type MemberListInvitation,
} from "@app/shared";
import { appReason, appWord, type AppReasonKind, type AppWordInput } from "../src/modules/orgs/memberList/appWord.js";

const AT = "2026-09-22T10:00:00.000Z";
const REMOVED = "2026-09-26T09:30:00.000Z";

const base: AppWordInput = {
  fullName: "Emma Hart",
  email: "emma@example.com",
  dateOfBirth: null,
  former: false,
  inApp: [],
  unsure: [],
  sharedWith: null,
  invitation: null,
  optedOut: null,
  places: { live: true, cap: 500, used: 500 },
  today: "2026-09-27",
  timeZone: "Europe/London",
  inviteAge: 18,
  person: "member",
};

const invitation = (over: Partial<MemberListInvitation> = {}): MemberListInvitation => ({
  state: "pending",
  invitedAt: AT,
  email: null,
  sentAgain: 0,
  waitingSince: null,
  notMeAt: null,
  removedAt: null,
  addressRemovedAt: null,
  wrongPersonAt: null,
  ...over,
});
type Email = NonNullable<MemberListInvitation["email"]>;
const email = (over: Partial<Email> = {}): Email => ({ state: "sent", reason: null, at: AT, result: null, ...over });

const reason = (over: Partial<AppWordInput>) => appReason({ ...base, ...over });
const word = (over: Partial<AppWordInput>) => appWord({ ...base, ...over });

describe("the spec's table, one case a row (§18.4)", () => {
  const cases: [string, Partial<AppWordInput>, ReturnType<typeof appReason>][] = [
    ["1 in the app, same name", { inApp: [{ name: "Emma Hart" }] }, { reason: "in_app", tone: "green", at: null, line: null, lineTone: "plain" }],
    [
      // The email on the list is the link; a name proves nothing (RULINGS 2026-09-28).
      "1 in the app under another name, read plainly",
      { fullName: "Daniel Wu", inApp: [{ name: "du" }] },
      { reason: "in_app", tone: "green", at: null, line: null, lineTone: "plain" },
    ],
    [
      "1 two people in the app on one record",
      { fullName: "Maria Park", inApp: [{ name: "Maria Park" }, { name: "Leo Park" }] },
      { reason: "in_app", tone: "green", at: null, line: "Maria Park and Leo Park use the app with these details.", lineTone: "amber" },
    ],
    [
      "1b a past member still in the app",
      { fullName: "Grace Hall", former: true, inApp: [{ name: "Grace Hall" }] },
      { reason: "in_app", tone: "amber", at: null, line: "Grace is a past member but still uses the app. Remove them if they've left.", lineTone: "amber" },
    ],
    [
      "2 wrong email",
      { invitation: invitation({ state: "declined", notMeAt: AT }) },
      { reason: "wrong_email", tone: "red", at: null, line: "The recipient at emma@example.com says they aren't Emma. Confirm Emma's email address.", lineTone: "red" },
    ],
    [
      // Staff said the person using it is somebody else ("Not Emma?"): stopped, never sent again.
      "2 wrong email, said by staff",
      { invitation: invitation({ state: "withdrawn", wrongPersonAt: AT }) },
      { reason: "wrong_email", tone: "red", at: null, line: "Someone else uses emma@example.com. Confirm Emma's email address.", lineTone: "red" },
    ],
    [
      "3 waiting for a place",
      { invitation: invitation({ waitingSince: AT }) },
      { reason: "waiting", tone: "amber", at: null, line: "Emma tried to join on 22 Sep, when your plan was full. It's still full: upgrade your plan or remove a member who has left, then ask Emma to try again.", lineTone: "amber" },
    ],
    ["4 removed from app", { invitation: invitation({ state: "withdrawn", removedAt: REMOVED }) }, { reason: "removed", tone: "grey", at: REMOVED, line: null, lineTone: "plain" }],
    [
      // Somebody else who used the address was removed: said of the address, never of this person.
      "4b someone else at the address removed",
      { invitation: invitation({ state: "withdrawn", addressRemovedAt: REMOVED }) },
      { reason: "address_removed", tone: "grey", at: REMOVED, line: null, lineTone: "plain" },
    ],
    ["5 left the app", { invitation: invitation({ state: "accepted" }) }, { reason: "left", tone: "grey", at: null, line: null, lineTone: "plain" }],
    ["6 unsubscribed", { invitation: invitation({ email: email() }), optedOut: "unsubscribed" }, { reason: "unsubscribed", tone: "grey", at: null, line: null, lineTone: "plain" }],
    [
      "6 marked as spam",
      { invitation: invitation({ email: email({ result: "complained" }) }) },
      { reason: "unsubscribed", tone: "grey", at: null, line: "Marked your invitation as spam.", lineTone: "plain" },
    ],
    ["7 declined", { invitation: invitation({ state: "declined" }) }, { reason: "declined", tone: "grey", at: null, line: null, lineTone: "plain" }],
    [
      "8 bounced after it went",
      { invitation: invitation({ email: email({ result: "bounced" }) }) },
      { reason: "not_arrived", tone: "amber", at: null, line: "Invitation bounced: this address doesn't accept email. Confirm it with them.", lineTone: "amber" },
    ],
    [
      // Never emailed, so not "Invited" (Kd, 2026-09-27: "Invited · Not sent" said two things).
      "8 not sent: bad address",
      { invitation: invitation({ email: email({ state: "skipped", reason: "bad_address" }) }) },
      { reason: "not_sent", tone: "grey", at: null, line: MEMBER_INVITE_EMAIL_REASON_WORDS.bad_address, lineTone: "amber" },
    ],
    [
      "8 not sent: not on the list when it was due",
      { invitation: invitation({ email: email({ state: "skipped", reason: "not_on_list" }) }) },
      { reason: "not_sent", tone: "grey", at: null, line: MEMBER_INVITE_EMAIL_REASON_WORDS.not_on_list, lineTone: "amber" },
    ],
    [
      "8 not sent: the email service refused it for a week",
      { invitation: invitation({ email: email({ state: "failed", reason: "provider_refused" }) }) },
      { reason: "not_sent", tone: "grey", at: null, line: MEMBER_INVITE_EMAIL_REASON_WORDS.provider_refused, lineTone: "amber" },
    ],
    ["9 invited, the email went", { invitation: invitation({ email: email({ result: "delivered" }) }) }, { reason: "invited", tone: "grey", at: AT, line: null, lineTone: "plain" }],
    ["9 invited, still queued", { invitation: invitation({ email: email({ state: "queued" }) }) }, { reason: "invited", tone: "grey", at: AT, line: null, lineTone: "plain" }],
    [
      "9 not known whether it went",
      { invitation: invitation({ email: email({ state: "skipped", reason: "send_unknown" }) }) },
      { reason: "invited", tone: "grey", at: AT, line: MEMBER_INVITE_EMAIL_REASON_WORDS.send_unknown, lineTone: "plain" },
    ],
    ["10 never invited", {}, { reason: "not_invited", tone: "grey", at: null, line: null, lineTone: "plain" }],
    ["10 no email address", { email: null }, { reason: "not_invited", tone: "grey", at: null, line: "No email address", lineTone: "plain" }],
    ["1d under 18 by the gym's day", { dateOfBirth: "2008-09-28" }, { reason: "under_age", tone: "grey", at: null, line: "Under 18", lineTone: "plain" }],
    ["10 eighteen today", { dateOfBirth: "2008-09-27" }, { reason: "not_invited", tone: "grey", at: null, line: null, lineTone: "plain" }],
    // A business whose country's age is 16 (14e-ii).
    ["1d under 16 by the gym's day, where it invites from 16", { dateOfBirth: "2010-09-28", inviteAge: 16 }, { reason: "under_age", tone: "grey", at: null, line: "Under 16", lineTone: "plain" }],
    ["10 sixteen today, where it invites from 16", { dateOfBirth: "2010-09-27", inviteAge: 16 }, { reason: "not_invited", tone: "grey", at: null, line: null, lineTone: "plain" }],
    ["10 seventeen, where it invites from 16", { dateOfBirth: "2009-09-28", inviteAge: 16 }, { reason: "not_invited", tone: "grey", at: null, line: null, lineTone: "plain" }],
    [
      "10 invitation cancelled when moved to past members",
      { former: true, invitation: invitation({ state: "withdrawn" }) },
      { reason: "not_invited", tone: "grey", at: null, line: "Invitation cancelled", lineTone: "plain" },
    ],
  ];
  it.each(cases)("%s", (_name, over, expected) => {
    expect(reason(over)).toEqual(expected);
  });
});

// Kd, 2026-09-28: seeded data showed Noah "all 500 places are in use" with 4 in the app. The
// line says WHEN they tried, and how the plan stands NOW, never a stale "full".
describe("someone who tried to join when the plan was full", () => {
  const noah = { fullName: "Noah Brown", email: "noah@example.com" };
  const tried = (waitingSince: string, over: Partial<AppWordInput> = {}) =>
    reason({ ...noah, invitation: invitation({ waitingSince }), ...over }).line;
  const cases: [string, string, Partial<AppWordInput>, string][] = [
    ["still full", "2026-09-27T09:00:00.000Z", {}, "Noah tried to join on 27 Sep, when your plan was full. It's still full: upgrade your plan or remove a member who has left, then ask Noah to try again."],
    ["over the cap after a smaller size", "2026-09-27T09:00:00.000Z", { places: { live: true, cap: 200, used: 214 } }, "Noah tried to join on 27 Sep, when your plan was full. It's still full: upgrade your plan or remove a member who has left, then ask Noah to try again."],
    ["places free now", "2026-09-27T09:00:00.000Z", { places: { live: true, cap: 500, used: 4 } }, "Noah tried to join on 27 Sep, when your plan was full. Your plan has room for 496 more now, so ask Noah to try again."],
    ["one place free", "2026-09-27T09:00:00.000Z", { places: { live: true, cap: 500, used: 499 } }, "Noah tried to join on 27 Sep, when your plan was full. Your plan has room for 1 more now, so ask Noah to try again."],
    ["a plan with no cap now", "2026-09-27T09:00:00.000Z", { places: { live: true, cap: null, used: 900 } }, "Noah tried to join on 27 Sep, when your plan was full. Your plan has room now, so ask Noah to try again."],
    ["no active plan now", "2026-09-27T09:00:00.000Z", { places: { live: false, cap: null, used: 4 } }, "Noah tried to join on 27 Sep, when your plan was full. You have no active plan now, so nobody can join until you choose one."],
    ["last year", "2025-12-31T12:00:00.000Z", {}, "Noah tried to join on 31 Dec 2025, when your plan was full. It's still full: upgrade your plan or remove a member who has left, then ask Noah to try again."],
    // 23:30 in UTC is already the next morning at a gym in India.
    ["the gym's own day, not UTC's", "2026-09-26T23:30:00.000Z", { timeZone: "Asia/Kolkata", places: { live: true, cap: 500, used: 4 } }, "Noah tried to join on 27 Sep, when your plan was full. Your plan has room for 496 more now, so ask Noah to try again."],
  ];
  it.each(cases)("%s", (_name, since, over, line) => {
    expect(tried(since, over)).toBe(line);
    // A studio reads its own word, and nothing else changes.
    expect(tried(since, { ...over, person: "client" })).toBe(line.replace("remove a member who", "remove a client who"));
  });

  it("a past client still in the app, in the studio's own word", () => {
    expect(reason({ fullName: "Grace Hall", former: true, inApp: [{ name: "Grace Hall" }], person: "client" }).line).toBe("Grace is a past client but still uses the app. Remove them if they've left.");
  });

  it("never says the plan is full while places are free", () => {
    for (let used = 0; used <= 12; used += 1) {
      for (const cap of [null, 1, 5, 10]) {
        for (const live of [true, false]) {
          const line = tried("2026-09-27T09:00:00.000Z", { places: { live, cap, used } }) ?? "";
          const free = live && (cap === null || used < cap);
          expect(/Your plan has room (for \d+ more )?now, so ask Noah to try again\.$/.test(line), `${String(live)} ${String(cap)} ${String(used)}`).toBe(free);
          expect(line.includes("still full"), `${String(live)} ${String(cap)} ${String(used)}`).toBe(live && cap !== null && used >= cap);
          expect(line).not.toMatch(/places on your plan are in use/);
        }
      }
    }
  });
});

describe("a household: two records on one email, the person in the app matched to the other", () => {
  it("the other record says who uses the email, never their 'Left the app' or 'Invited'", () => {
    for (const state of memberInviteStateSchema.options) {
      const out = reason({ fullName: "Leo Park", sharedWith: "Maria Park", invitation: invitation({ state }) });
      expect(out, state).toEqual({ reason: "shares_email", tone: "grey", at: null, line: "Maria Park uses the app with this email address.", lineTone: "plain" });
    }
  });
  it("a record that reaches someone itself still reads 'In the app'", () => {
    expect(reason({ sharedWith: "Maria Park", inApp: [{ name: "Emma Hart" }] }).reason).toBe("in_app");
  });
});

describe("a household the list can't place: the person in the app gave a name on none of the records (round one, High-1)", () => {
  // The names families really sign up with, and the ones this rule has never heard of.
  const given = ["Mum", "Maria", "M Park", "du", "The Parks", "张伟"];
  it.each(given)("signed up as %s: every record on the email says so, in amber, and none claims them", (name) => {
    const unsure = [{ name, by: "email" as const, records: ["Leo Park", "Maria Park"] }];
    for (const fullName of ["Leo Park", "Maria Park"]) {
      for (const state of [null, ...memberInviteStateSchema.options]) {
        const out = appWord({ ...base, fullName, unsure, invitation: state === null ? null : invitation({ state }) });
        expect(out, `${fullName} ${String(state)}`).toEqual({
          word: "in_app",
          tone: "amber",
          at: null,
          line: `${name} uses the app with the email address Leo Park and Maria Park share, so we can't tell which of them it is. Give each of them their own email address.`,
          lineTone: "amber",
        });
      }
    }
  });
  it("three records, and a phone number", () => {
    expect(reason({ unsure: [{ name: "Ivy", by: "phone", records: ["Leo Park", "Maria Park", "Ivy Park"] }] }).line).toBe(
      "Ivy uses the app with the phone number Leo Park, Maria Park and Ivy Park share, so we can't tell which of them it is. Give each of them their own email address.",
    );
  });
  it("someone certainly on the record comes first", () => {
    expect(reason({ inApp: [{ name: "Emma Hart" }], unsure: [{ name: "Mum", by: "email", records: ["Emma Hart", "Leo Hart"] }] })).toEqual({
      reason: "in_app",
      tone: "green",
      at: null,
      line: null,
      lineTone: "plain",
    });
  });
});

describe("someone the list says is under the business's age", () => {
  const child = { fullName: "Leo Park", dateOfBirth: "2012-05-01" };
  it("reads 'Not in the app · Under 18', or 'Under 16' where the business invites from 16, whatever their address's invitation says: it was a parent's, or came before the date was corrected", () => {
    for (const inviteAge of [18, 16]) {
      for (const state of memberInviteStateSchema.options) {
        for (const over of [{}, { notMeAt: AT }, { waitingSince: AT }, { removedAt: REMOVED }, { wrongPersonAt: AT }, { email: email() }]) {
          expect(word({ ...child, inviteAge, invitation: invitation({ state, ...over }) }), `${String(inviteAge)} ${state} ${JSON.stringify(over)}`).toEqual({
            word: "not_in_app",
            tone: "grey",
            at: null,
            line: `Under ${String(inviteAge)}`,
            lineTone: "plain",
          });
          expect(reason({ ...child, inviteAge, invitation: invitation({ state, ...over }) }).reason).toBe("under_age");
        }
      }
    }
  });
  it("still reads 'In the app' when they are, and a past member's day of birth is not judged", () => {
    expect(reason({ ...child, inApp: [{ name: "Leo Park" }] }).reason).toBe("in_app");
    expect(reason({ ...child, former: true, invitation: invitation({ state: "accepted" }) }).reason).toBe("left");
  });
});

describe("the names people really give the app never make a line (RULINGS 2026-09-28: the email is the link)", () => {
  // list name, the name given to the app: the ways people write their own name (W3C's
  // "Personal names around the world"), a short form, an initial, a name made from the
  // address, another script, a word that is no name at all (Kd's "du").
  const cases: [string, string][] = [
    ["Priya Shah", "Shah, Priya"],
    ["Seán O'Neill", "Sean ONeill"],
    ["Daniel Wu", "Dan Wu"],
    ["Daniel Wu", "du"],
    ["Robert Reedman", "Rob Reed"],
    ["Mary Smith", "mary.smith"],
    ["Anil Kumar Velikkakathu", "Anil V."],
    ["Jo Jimenez", "Jo J."],
    ["Zhang Wei", "张伟"],
    ["Leo Park", "Mum"],
  ];
  it.each(cases)("%s in the app as %s", (list, given) => {
    expect(reason({ fullName: list, inApp: [{ name: given }] })).toEqual({ reason: "in_app", tone: "green", at: null, line: null, lineTone: "plain" });
  });
});

describe("the invitation histories found in the local databases, 2026-09-27", () => {
  // Each: the invitation's state, its newest email's state, reason and result, as queried.
  const found: [MemberListInvitation["state"], Email["state"] | null, Email["reason"], Email["result"], string][] = [
    ["withdrawn", null, null, null, "not_invited"],
    ["accepted", null, null, null, "left"],
    ["accepted", "skipped", "invitation_closed", null, "left"],
    ["declined", null, null, null, "declined"],
    ["pending", "skipped", "gym_not_active", null, "not_sent"],
    ["declined", "skipped", "invitation_closed", null, "declined"],
    ["declined", "skipped", "gym_not_active", null, "declined"],
    ["accepted", "skipped", "not_on_list", null, "left"],
  ];
  it.each(found)("%s, newest email %s %s %s → %s", (state, emailState, why, result, expected) => {
    const inv = invitation({ state, email: emailState === null ? null : email({ state: emailState, reason: why, result }) });
    expect(reason({ invitation: inv }).reason).toBe(expected);
  });
  it("the gym-reason email says why in the gym's words", () => {
    const inv = invitation({ email: email({ state: "skipped", reason: "gym_not_active" }) });
    expect(reason({ invitation: inv }).line).toBe(MEMBER_INVITE_EMAIL_REASON_WORDS.gym_not_active);
  });
});

describe("every combination of invitation facts the types allow: a word, and never a false one", () => {
  const emails: (Email | null)[] = [null];
  for (const state of memberInviteEmailStateSchema.options) {
    for (const reason of [null, ...memberInviteEmailReasonSchema.options]) {
      for (const result of [null, ...memberInviteEmailResultSchema.options]) emails.push(email({ state, reason, result }));
    }
  }
  const invitations: (MemberListInvitation | null)[] = [null];
  for (const state of memberInviteStateSchema.options) {
    for (const waitingSince of [null, AT]) {
      for (const notMeAt of [null, AT]) {
        for (const removedAt of [null, REMOVED]) {
          for (const mail of emails) invitations.push(invitation({ state, waitingSince, notMeAt, removedAt, email: mail }));
          // Whose removal, and staff's "someone else", against every other fact, with an
          // email of each kind (the full email sweep above has them unset).
          for (const addressRemovedAt of [null, REMOVED]) {
            for (const wrongPersonAt of [null, AT]) {
              if (addressRemovedAt === null && wrongPersonAt === null) continue;
              for (const mail of [null, email(), email({ state: "skipped", reason: "not_on_list" }), email({ result: "bounced" })]) {
                invitations.push(invitation({ state, waitingSince, notMeAt, removedAt, addressRemovedAt, wrongPersonAt, email: mail }));
              }
            }
          }
        }
      }
    }
  }

  it(`${String(invitations.length * 3 * 2)} combinations`, () => {
    let checked = 0;
    for (const inv of invitations) {
      for (const optedOut of [null, "unsubscribed", "complained"] as const) {
        for (const former of [false, true]) {
          const out = reason({ invitation: inv, optedOut, former });
          const where = JSON.stringify({ inv, optedOut, former });
          expect(out.reason, where).not.toBe("in_app");
          if (out.reason === "removed") expect(inv?.state === "withdrawn" && inv.removedAt !== null, where).toBe(true);
          // Somebody else's removal is never read as this person's, nor theirs as somebody else's.
          if (out.reason === "address_removed") expect(inv?.state === "withdrawn" && inv.removedAt === null && inv.addressRemovedAt !== null, where).toBe(true);
          if (out.reason === "left") expect(inv?.state, where).toBe("accepted");
          if (out.reason === "wrong_email") {
            expect((inv?.state === "declined" && inv.notMeAt !== null) || (inv?.state === "withdrawn" && inv.wrongPersonAt !== null), where).toBe(true);
          }
          // An address staff said is somebody else's is never offered as "Removed from app".
          if (inv?.state === "withdrawn" && inv.wrongPersonAt !== null) expect(out.reason, where).toBe("wrong_email");
          if (out.reason === "waiting") expect(inv?.state === "pending" && inv.waitingSince !== null, where).toBe(true);
          if (out.reason === "declined") expect(inv?.state, where).toBe("declined");
          if (out.reason === "invited" || out.reason === "not_arrived" || out.reason === "not_sent") expect(inv?.state, where).toBe("pending");
          // "Invited" only once an email went, may have gone, or is on its way.
          if (out.reason === "not_sent") expect(inv?.email?.state === "skipped" || inv?.email?.state === "failed", where).toBe(true);
          if (inv === null) expect(["not_invited", "unsubscribed"], where).toContain(out.reason);
          checked += 1;
          // Someone in the app on the record is always "In the app", whatever the invitation says.
          expect(reason({ invitation: inv, optedOut, former, inApp: [{ name: "Emma Hart" }] }).reason, where).toBe("in_app");
        }
      }
    }
    expect(checked).toBe(invitations.length * 6);
  });
});

describe("the three words a screen shows (Kd, 2026-09-27: the list showed too much)", () => {
  const shown: [string, Partial<AppWordInput>, ReturnType<typeof appWord>][] = [
    ["in the app", { inApp: [{ name: "Emma Hart" }] }, { word: "in_app", tone: "green", at: null, line: null, lineTone: "plain" }],
    [
      "in the app under another name, plainly",
      { fullName: "Daniel Wu", inApp: [{ name: "Dan Wu" }] },
      { word: "in_app", tone: "green", at: null, line: null, lineTone: "plain" },
    ],
    ["invited, the day on their page", { invitation: invitation({ email: email({ result: "delivered" }) }) }, { word: "invited", tone: "grey", at: AT, line: "Invitation sent", lineTone: "plain" }],
    [
      "invited, the email bounced: a line to check",
      { invitation: invitation({ email: email({ result: "bounced" }) }) },
      { word: "invited", tone: "grey", at: null, line: "Invitation bounced: this address doesn't accept email. Confirm it with them.", lineTone: "amber" },
    ],
    [
      "invited, waiting for a place: a line to check",
      { invitation: invitation({ waitingSince: AT }) },
      { word: "invited", tone: "grey", at: null, line: "Emma tried to join on 22 Sep, when your plan was full. It's still full: upgrade your plan or remove a member who has left, then ask Emma to try again.", lineTone: "amber" },
    ],
    [
      "wrong email: not in the app, a red line to check",
      { invitation: invitation({ state: "declined", notMeAt: AT }) },
      { word: "not_in_app", tone: "grey", at: null, line: "The recipient at emma@example.com says they aren't Emma. Confirm Emma's email address.", lineTone: "red" },
    ],
    ["removed from the app, with its day", { invitation: invitation({ state: "withdrawn", removedAt: REMOVED }) }, { word: "not_in_app", tone: "grey", at: REMOVED, line: "Removed from app", lineTone: "plain" }],
    [
      "someone else at the address removed, with its day",
      { invitation: invitation({ state: "withdrawn", addressRemovedAt: REMOVED }) },
      { word: "not_in_app", tone: "grey", at: REMOVED, line: "Someone using this email address was removed from the app", lineTone: "plain" },
    ],
    ["left the app", { invitation: invitation({ state: "accepted" }) }, { word: "not_in_app", tone: "grey", at: null, line: "Left the app", lineTone: "plain" }],
    ["declined", { invitation: invitation({ state: "declined" }) }, { word: "not_in_app", tone: "grey", at: null, line: "Declined the invitation", lineTone: "plain" }],
    ["unsubscribed", { optedOut: "unsubscribed" }, { word: "not_in_app", tone: "grey", at: null, line: "Unsubscribed from your emails", lineTone: "plain" }],
    ["never invited", {}, { word: "not_in_app", tone: "grey", at: null, line: "Not invited yet", lineTone: "plain" }],
    ["no email address", { email: null }, { word: "not_in_app", tone: "grey", at: null, line: "No email address", lineTone: "plain" }],
    [
      "the son on his mother's email",
      { fullName: "Leo Park", sharedWith: "Maria Park", invitation: invitation({ state: "accepted" }) },
      { word: "not_in_app", tone: "grey", at: null, line: "Maria Park uses the app with this email address.", lineTone: "plain" },
    ],
  ];
  it.each(shown)("%s", (_name, over, expected) => {
    expect(word(over)).toEqual(expected);
  });

  it("every reason lands on exactly one of the three words, and only someone in the app reads In the app", () => {
    const where: Record<AppReasonKind, string> = {
      in_app: "in_app",
      in_app_unsure: "in_app",
      shares_email: "not_in_app",
      under_age: "not_in_app",
      address_removed: "not_in_app",
      waiting: "invited",
      not_arrived: "invited",
      not_sent: "not_in_app",
      invited: "invited",
      wrong_email: "not_in_app",
      removed: "not_in_app",
      left: "not_in_app",
      unsubscribed: "not_in_app",
      declined: "not_in_app",
      not_invited: "not_in_app",
    };
    const states = [null, ...memberInviteStateSchema.options];
    for (const state of states) {
      for (const over of [
        {},
        { notMeAt: AT },
        { waitingSince: AT },
        { removedAt: REMOVED },
        { addressRemovedAt: REMOVED },
        { wrongPersonAt: AT },
        { email: email({ result: "bounced" }) },
      ]) {
        for (const inApp of [[], [{ name: "Emma Hart" }]]) {
          const input = { invitation: state === null ? null : invitation({ state, ...over }), inApp };
          const found = reason(input);
          const out = word(input);
          expect(out.word, JSON.stringify(input)).toBe(where[found.reason]);
          expect(out.word === "in_app", JSON.stringify(input)).toBe(inApp.length > 0);
          // Never a word with nothing to say why, except In the app.
          if (out.word !== "in_app") expect(out.line, JSON.stringify(input)).not.toBeNull();
        }
      }
    }
  });
});
