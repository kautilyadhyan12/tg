// LEADS — spec Part 3 §16.3; ROADMAP Stage 2 item 20c-i.
//
// People who asked about a gym and have not joined. Staff keep the list by hand: a
// status, where the person heard of the gym, notes. "Joined" puts the person on the
// member list, linked to a record already there when it is the same person
// (`leadJoinDecision` on the server), and never makes a second copy of them.
// The three follow-up emails (20c-ii) are sent by the gym from its own mailbox: the
// app says when each is due and keeps what staff marked as sent. With "Send them for
// me" on (20c-v) the app sends them itself, for up to 100 new leads a gym a month.
// Leads from a file are 20c-iii's.
import { z } from "zod";
import {
  MEMBER_LIST_MAX_EMAIL_CHARS,
  MEMBER_LIST_MAX_NAME_CHARS,
  MEMBER_LIST_MAX_TYPED_PHONE_CHARS,
} from "./memberList.js";
import { friendGiftSchema, leadFriendGiftSchema } from "./friendGift.js";
import { leadMemberGiftSchema, memberGiftOnSchema } from "./memberGift.js";

export const LEAD_STATUSES = ["new", "contacted", "on_trial", "joined", "lost"] as const;
export const leadStatusSchema = z.enum(LEAD_STATUSES);
export type LeadStatus = z.infer<typeof leadStatusSchema>;

/** Every status but "joined", which only the Joined action sets: it links a
 *  member record, and a status alone cannot. */
export const leadSettableStatusSchema = z.enum(["new", "contacted", "on_trial", "lost"]);
export type LeadSettableStatus = z.infer<typeof leadSettableStatusSchema>;

export const LEAD_SOURCES = ["walk_in", "website", "social", "friend", "other"] as const;
export const leadSourceSchema = z.enum(LEAD_SOURCES);
export type LeadSource = z.infer<typeof leadSourceSchema>;

export const LEAD_MAX_NOTES_CHARS = 2000;
export const LEAD_QUERY_MAX_CHARS = 120;
/** Leads a page of the list holds. */
export const LEADS_PAGE = 100;
/** The most leads one gym keeps: the member list's own ceiling (§9.4). */
export const LEADS_MAX_PER_GYM = 10000;

/** Follow-up emails a lead gets, at most: day 0, day 3 and day 7 (RULINGS 2026-09-27). */
export const LEAD_FOLLOW_UPS = 3;

/** New leads a gym's follow-ups are sent for by the app in one of the gym's months, on
 *  every plan (RULINGS 2026-09-27). A lead counts once, when the app first emails it. */
export const LEAD_EMAILS_PER_MONTH = 100;

/** Why the app did not send a follow-up it was due to send (20c-v). The email waits for
 *  staff, as it did before the switch. */
export const LEAD_EMAIL_NOT_SENT = [
  "unsubscribed",
  "complained",
  "bounced",
  "refused",
  "on_member_list",
  "bad_address",
  "shared_address",
  "no_mail_domain",
  "could_not_send",
  /** The gym's emails to people who asked on its page are paused: some bounced or were
   *  marked as spam (RULINGS 2026-09-30). The gym's own emails go on. */
  "page_emails_stopped",
] as const;
export type LeadEmailNotSent = (typeof LEAD_EMAIL_NOT_SENT)[number];

/** The end of "Not sent for you: …", said to staff. */
export const LEAD_EMAIL_NOT_SENT_WORDS: Record<LeadEmailNotSent, string> = {
  unsubscribed: "they asked not to get your emails through KWAZO",
  complained: "they marked one of your emails as spam",
  bounced: "emails to this address bounce",
  refused: "our email service won't send to this address",
  on_member_list: "this email address is on your member list",
  bad_address: "this doesn't look like a working email address",
  shared_address: "it's a shared address, like info@, which we don't email for you",
  no_mail_domain: "this address can't receive email",
  could_not_send: "our email service didn't take it",
  page_emails_stopped: "emails to people who asked on your website are paused, because some bounced or were marked as spam",
};

/** The three follow-up emails' words, the same whoever sends them: the lead's panel
 *  writes them into the gym's own email (20c-ii) and the app sends them (20c-v).
 *  `gymName` is the gym's name as shown; the greeting and sign-off are the caller's. */
export function leadFollowUpLetter(step: number, gymName: string): { subject: string; lines: string[] } | null {
  switch (step) {
    case 1:
      return {
        subject: `Thank you for your interest in ${gymName}`,
        lines: [
          `Thank you for getting in touch. We'd be glad to show you around ${gymName} and answer any questions.`,
          "You're welcome to visit during our opening hours, or reply to this email to arrange a time.",
        ],
      };
    case 2:
      return {
        subject: `Would you like to visit ${gymName}?`,
        lines: [
          "We're following up on your interest in joining. Would you like to come in for a tour or try a session?",
          "Reply to this email with a day that suits you and we'll arrange it.",
        ],
      };
    case 3:
      return {
        subject: `Still interested in ${gymName}?`,
        lines: [
          "This is our last follow-up email, so we won't write again unless we hear from you.",
          "If you'd like to join or have any questions, reply to this email at any time. We'd be glad to welcome you.",
        ],
      };
    default:
      return null;
  }
}

/** "Hi Priya," from a lead's full name, or "Hi," when it has no first word. */
export function leadGreeting(firstName: string): string {
  return firstName === "" ? "Hi," : `Hi ${firstName},`;
}

/** The first word of a lead's name. */
export const leadFirstName = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? "";

/** Settings → Follow-up emails to leads (20c-v). `usedThisMonth` counts new leads the
 *  app has emailed in the gym's month; `hasPostalAddress`, `stopped` and `appSending`
 *  say why it may not send. */
export const leadEmailSettingsSchema = z
  .object({
    sendForMe: z.boolean(),
    replyTo: z.string().nullable(),
    perMonth: z.number().int().positive(),
    usedThisMonth: z.number().int().nonnegative(),
    hasPostalAddress: z.boolean(),
    stopped: z.boolean(),
    /** Whether emails through the app can go at all: "paused" by the operator's kill
     *  switch, or "off" when sending is not set up. */
    appSending: z.enum(["on", "paused", "off"]),
  })
  .strict();
export type LeadEmailSettings = z.infer<typeof leadEmailSettingsSchema>;

export const leadEmailSettingsResponseSchema = z.object({ settings: leadEmailSettingsSchema }).strict();

/** Replies go to `replyTo`, the gym's own address: the app's sending address has no
 *  inbox. Needed while the switch is on. */
export const updateLeadEmailSettingsRequestSchema = z
  .object({
    sendForMe: z.boolean(),
    replyTo: z.string().trim().toLowerCase().max(254).pipe(z.email()).nullable(),
  })
  .strict()
  .refine((body) => !body.sendForMe || body.replyTo !== null, { message: "replyTo is needed to switch it on", path: ["replyTo"] });
export type UpdateLeadEmailSettingsRequest = z.infer<typeof updateLeadEmailSettingsRequestSchema>;

export const LEAD_EMAIL_SETTINGS_WORDS = {
  needs_postal_address: "Add your postal address first. The law asks for it at the foot of these emails.",
  gym_name: "An email can't show your business name as it is written. Change it to the name in words first.",
  sending_stopped:
    "Your emails through KWAZO are stopped, because too many bounced or one was marked as spam. Send follow-ups yourself from each lead's panel.",
  paused: "Emails through KWAZO are paused just now. Until they start again, your leads' follow-ups wait for you on the Leads page.",
  invites_off: "Emails through KWAZO aren't set up yet, so this can't be switched on.",
} as const;

export const leadFollowUpSchema = z
  .object({
    /** How many staff have marked as sent, 0 to 3. */
    sent: z.number().int().min(0).max(LEAD_FOLLOW_UPS),
    /** The gym's day the next one is due (YYYY-MM-DD), or null when none is: the lead
     *  is not New, has not said yes to email, or has had all three. */
    dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    /** Due today or earlier, by the gym's clock: only then may it be sent. */
    dueNow: z.boolean(),
    /** Its day has passed without it being marked sent. */
    overdue: z.boolean(),
    lastSentAt: z.iso.datetime({ offset: true }).nullable(),
    /** Who sends the next one (20c-v): the app, with "Send them for me" on, emails able
     *  to go and room in the month, or staff. Null when none is due. */
    by: z.enum(["app", "you"]).nullable().default(null),
    /** When the app sends a due one: later today, tomorrow morning (after 20:00 by the
     *  gym's clock), or it is waiting (held for another try, or its day has passed).
     *  Null unless `by` is "app" and it is due now. */
    appWhen: z.enum(["today", "tomorrow", "waiting"]).nullable().default(null),
    /** Why the app did not send the next one, which staff may then send themselves. */
    notSent: z.enum(LEAD_EMAIL_NOT_SENT).nullable().default(null),
    /** When the person asked this gym to stop emailing them through the app: Stop
     *  pressed in an email, or an email marked as spam. */
    optedOutAt: z.iso.datetime({ offset: true }).nullable().default(null),
    /** How: Stop pressed, or an email marked as spam (20c-v-b). */
    optedOutHow: z.enum(["unsubscribed", "complained"]).nullable().default(null),
  })
  .strict();
export type LeadFollowUp = z.infer<typeof leadFollowUpSchema>;

export const LEAD_STATUS_WORDS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  on_trial: "On trial",
  joined: "Joined",
  lost: "Lost",
};

export const LEAD_SOURCE_WORDS: Record<LeadSource, string> = {
  walk_in: "Walked in",
  website: "Website",
  social: "Social media",
  friend: "A friend",
  other: "Other",
};

/** Who sent a lead, as Leads shows it. */
export const leadInvitedBySchema = z
  .object({
    /** Null where the member has since deleted their account. */
    name: z.string().nullable(),
    /** They are still a member of this business. */
    member: z.boolean(),
  })
  .strict();
export type LeadInvitedBy = z.infer<typeof leadInvitedBySchema>;

/** "Invited by Maya Patel", and what has changed about them since. `person` is what the business calls one of its people. */
export function invitedByWords(by: LeadInvitedBy, person = "member"): string {
  if (by.name === null) return `Invited by a ${person} who has since deleted their account`;
  return by.member ? `Invited by ${by.name}` : `Invited by ${by.name}, who is no longer a ${person}`;
}

/** Add member (20e-ii-b-i): the lead not yet joined who has the email or phone typed, so
 *  staff see who they are adding. `sameName`: the lead has the name typed too, and is marked
 *  Joined by itself; otherwise staff tick that it is the same person. `friendGift`: Refer a
 *  friend's gift a NEW member they invited is given, filled in on their membership. */
export const leadMatchSchema = z
  .object({
    id: z.uuid(),
    fullName: z.string(),
    sameName: z.boolean(),
    invitedBy: leadInvitedBySchema.nullable(),
    friendGift: friendGiftSchema.nullable(),
  })
  .strict();
export type LeadMatch = z.infer<typeof leadMatchSchema>;
export const leadMatchResponseSchema = z.object({ lead: leadMatchSchema.nullable() }).strict();
export type LeadMatchResponse = z.infer<typeof leadMatchResponseSchema>;
export const leadMatchQuerySchema = z
  .object({
    fullName: z.string().max(MEMBER_LIST_MAX_NAME_CHARS).optional(),
    email: z.string().max(MEMBER_LIST_MAX_EMAIL_CHARS).optional(),
    phone: z.string().max(MEMBER_LIST_MAX_TYPED_PHONE_CHARS).optional(),
  })
  .strict();
export type LeadMatchQuery = z.infer<typeof leadMatchQuerySchema>;

/** Add member's line about the lead, under the email and phone. */
export function leadMatchLine(lead: LeadMatch, person = "member"): string {
  const by = lead.invitedBy === null ? "" : `, ${invitedByWords(lead.invitedBy, person).replace(/^Invited/, "invited")}`;
  return lead.sameName
    ? `${lead.fullName} is in Leads${by}. Adding them marks them Joined.`
    : `${lead.fullName} in Leads has this email or phone${by}.`;
}

/** What Join on the gym's own page asks for (Q1): a membership or a pack, or a trial. */
export const PAGE_ASKS = ["join", "trial"] as const;
export const pageAskSchema = z.enum(PAGE_ASKS);
export type PageAsk = z.infer<typeof pageAskSchema>;

/** What the person last asked for with Join on the gym's page (Q1): the membership's name as it was then, and the
 *  membership while the gym still has it. `askedAs`: the name typed with it, which may not be the lead's own (a Join is
 *  matched to a lead by its email or phone). `waiting`: staff have not answered it yet (`wantsWaitingSql`), the rule
 *  Leads' tag and chip and Needs attention all read. */
export const leadWantsSchema = z
  .object({
    kind: pageAskSchema,
    name: z.string().min(1),
    typeId: z.uuid().nullable(),
    at: z.iso.datetime({ offset: true }),
    askedAs: z.string().min(1),
    waiting: z.boolean(),
  })
  .strict();
export type LeadWants = z.infer<typeof leadWantsSchema>;

export const leadSchema = z
  .object({
    id: z.uuid(),
    fullName: z.string().min(1).max(MEMBER_LIST_MAX_NAME_CHARS),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    source: leadSourceSchema,
    status: leadStatusSchema,
    notes: z.string().max(LEAD_MAX_NOTES_CHARS),
    /** The person said the gym may email them ("Happy to hear from us"). Only a
     *  lead with an email has it; changing the email clears it. The follow-up
     *  emails (20c-ii) go only to these leads. */
    mayEmail: z.boolean(),
    /** The member record a joined lead is on the list as; null otherwise, and null
     *  when that record has since been deleted. */
    entryId: z.uuid().nullable(),
    /** That record is on the list now: false when it was taken off or deleted. */
    onList: z.boolean(),
    createdAt: z.iso.datetime({ offset: true }),
    statusChangedAt: z.iso.datetime({ offset: true }),
    followUp: leadFollowUpSchema,
    /** When the person last sent the gym page's form (20c-iv-a), or null. Absent from
     *  an answer written before the form existed, so it defaults to null. */
    enquiredAt: z.iso.datetime({ offset: true }).nullable().default(null),
    /** A New lead's address that emails cannot reach — it bounces, or the email service
     *  refuses it (its own list, which a spam report anywhere can put an address on, so
     *  never called a bounce) — or who marked one of this gym's emails as spam and has not
     *  been ticked again since (20c-v-b). Shown on the list, so staff need not open each
     *  lead to find it. */
    emailProblem: z.enum(["bounced", "refused", "complained"]).nullable().default(null),
    /** The member whose invite link brought the lead (20e-ii-a), or null. */
    invitedBy: leadInvitedBySchema.nullable().default(null),
    /** What they last asked for with Join on the gym's page (Q1), or null. */
    wants: leadWantsSchema.nullable().default(null),
    /** Refer a friend's gift for a joined lead a member invited (20e-ii-b-i): given, why
     *  not, or where it will be filled in. Only on one lead's own read; null in the list. */
    friendGift: leadFriendGiftSchema.nullable().default(null),
    /** What became of the inviting member's own gift for this friend (20e-ii-b-ii-a), with
     *  that member's name (null where their account is gone); null where none was given. */
    memberGift: z
      .object({
        gift: leadMemberGiftSchema,
        memberName: z.string().min(1).nullable(),
        /** What a waiting gift of money comes off (20e-ii-b-ii-b). */
        on: memberGiftOnSchema.default("membership"),
      })
      .strict()
      .nullable()
      .default(null),
  })
  .strict();
export type Lead = z.infer<typeof leadSchema>;

export const leadsQuerySchema = z
  .object({
    status: leadStatusSchema.optional(),
    q: z.string().max(LEAD_QUERY_MAX_CHARS).optional(),
    /** `due`: only leads due a follow-up email today or earlier. `problem`: only New
     *  leads with an email problem (`emailProblem`). `wants`: only those waiting for staff after asking to join or
     *  for a trial on the gym's page (Q1). */
    followUp: z.enum(["due", "problem", "wants"]).optional(),
    cursor: z.string().max(400).optional(),
  })
  .strict();
export type LeadsQuery = z.infer<typeof leadsQuerySchema>;

export const leadCountsSchema = z
  .object({
    all: z.number().int().nonnegative(),
    new: z.number().int().nonnegative(),
    contacted: z.number().int().nonnegative(),
    on_trial: z.number().int().nonnegative(),
    joined: z.number().int().nonnegative(),
    lost: z.number().int().nonnegative(),
    /** Leads due a follow-up email today or earlier. */
    followUpsDue: z.number().int().nonnegative(),
    /** New leads with an email problem (20c-v-b). */
    emailProblems: z.number().int().nonnegative(),
    /** Leads waiting for staff after asking to join or for a trial on the gym's page (Q1). */
    wants: z.number().int().nonnegative().default(0),
  })
  .strict();
export type LeadCounts = z.infer<typeof leadCountsSchema>;

export const leadsResponseSchema = z
  .object({
    leads: z.array(leadSchema),
    /** How many leads match the status and search, over every page. */
    total: z.number().int().nonnegative(),
    cursor: z.string().nullable(),
    /** The gym's leads by status, before the search. */
    counts: leadCountsSchema,
    /** The gym's emails through the app are stopped for bounces or a complaint (§9.12):
     *  the Leads page says so, not only Settings. */
    sendingStopped: z.boolean().default(false),
    /** The app's emails to people who asked on the gym's page are paused for bounces or spam
     *  reports; its other emails go on (RULINGS 2026-09-30). */
    pageEmailsStopped: z.boolean().default(false),
    /** Messages the gym's page turned away in the last hour because it was busy. */
    pageTurnedAway: z.number().int().nonnegative().default(0),
  })
  .strict();
export type LeadsResponse = z.infer<typeof leadsResponseSchema>;

export const leadResponseSchema = z.object({ lead: leadSchema }).strict();
export type LeadResponse = z.infer<typeof leadResponseSchema>;

export const createLeadRequestSchema = z
  .object({
    fullName: z.string().max(MEMBER_LIST_MAX_NAME_CHARS),
    email: z.string().max(MEMBER_LIST_MAX_EMAIL_CHARS).optional(),
    phone: z.string().max(MEMBER_LIST_MAX_TYPED_PHONE_CHARS).optional(),
    source: leadSourceSchema,
    notes: z.string().max(LEAD_MAX_NOTES_CHARS).optional(),
    mayEmail: z.boolean().optional(),
  })
  .strict();
export type CreateLeadRequest = z.infer<typeof createLeadRequestSchema>;

/** A field left out is left alone; `null` empties the email or the phone. */
export const updateLeadRequestSchema = z
  .object({
    fullName: z.string().max(MEMBER_LIST_MAX_NAME_CHARS).optional(),
    email: z.string().max(MEMBER_LIST_MAX_EMAIL_CHARS).nullable().optional(),
    phone: z.string().max(MEMBER_LIST_MAX_TYPED_PHONE_CHARS).nullable().optional(),
    source: leadSourceSchema.optional(),
    notes: z.string().max(LEAD_MAX_NOTES_CHARS).optional(),
    status: leadSettableStatusSchema.optional(),
    mayEmail: z.boolean().optional(),
    /** The status the panel was showing when it was saved: if somebody has moved the lead on
     *  since (marked it Joined, say), the save is refused and the panel looks again, so an
     *  old panel never undoes what another person did. Not a change on its own. */
    fromStatus: leadStatusSchema.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).some((key) => key !== "fromStatus"), { message: "nothing to change" });
export type UpdateLeadRequest = z.infer<typeof updateLeadRequestSchema>;

/** Joined. Empty: the server decides. `entryId`: staff chose that record as this
 *  person. `asNew`: staff said none of the records shown is them. */
export const joinLeadRequestSchema = z
  .object({
    entryId: z.uuid().optional(),
    asNew: z.literal(true).optional(),
  })
  .strict()
  .refine((body) => !(body.entryId !== undefined && body.asNew !== undefined), { message: "one choice at a time" });
export type JoinLeadRequest = z.infer<typeof joinLeadRequestSchema>;

/** Staff sent follow-up email `step` from the gym's mailbox, to `email`: the address
 *  their panel showed, which must still be the lead's. The same request twice changes
 *  nothing the second time. */
export const leadFollowUpSentRequestSchema = z
  .object({
    step: z.number().int().min(1).max(LEAD_FOLLOW_UPS),
    email: z.string().min(1).max(MEMBER_LIST_MAX_EMAIL_CHARS),
  })
  .strict();
export type LeadFollowUpSentRequest = z.infer<typeof leadFollowUpSentRequestSchema>;

/** A record on the list that shares the lead's email or phone. */
export const leadJoinCandidateSchema = z
  .object({
    entryId: z.uuid(),
    fullName: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    /** Taken off the list; choosing it puts it back. */
    former: z.boolean(),
  })
  .strict();
export type LeadJoinCandidate = z.infer<typeof leadJoinCandidateSchema>;

export const LEAD_JOIN_OUTCOMES = ["linked", "added", "restored", "already_joined"] as const;

export const joinLeadResponseSchema = z
  .object({
    lead: leadSchema,
    outcome: z.enum(LEAD_JOIN_OUTCOMES),
  })
  .strict();
export type JoinLeadResponse = z.infer<typeof joinLeadResponseSchema>;

/** The 409 when records share the lead's email or phone and the server will not
 *  guess which, if any, is this person. */
export const LEAD_JOIN_CHOOSE_ERROR = "lead_join_choose";
/** The 409 when the record staff chose no longer shares the lead's contact: the
 *  list changed while they chose. `candidates` is the list as it is now. */
export const LEAD_JOIN_STALE_ERROR = "lead_join_stale";
export const leadJoinChooseSchema = z
  .object({
    error: z.enum([LEAD_JOIN_CHOOSE_ERROR, LEAD_JOIN_STALE_ERROR]),
    message: z.string(),
    candidates: z.array(leadJoinCandidateSchema),
    requestId: z.string(),
  })
  .strict();
export type LeadJoinChoose = z.infer<typeof leadJoinChooseSchema>;

/** The most candidates a choice lists. */
export const LEAD_JOIN_MAX_CANDIDATES = 10;

/** Lines the Leads list says about the gym's page (the passes over 20c, 2026-09-30). */
export const LEAD_LIST_WORDS = {
  pageEmailsStopped:
    "Emails we send for you to people who asked on your website are paused, because some bounced or were marked as spam. Your other emails go on. Their follow-ups are in Email due, for you to send.",
  pageTurnedAway: (n: number): string =>
    `Your website turned away ${n === 1 ? "1 message" : `${n.toLocaleString("en")} messages`} in the last hour because it was getting a lot of them. They were asked to try again later.`,
} as const;

export const LEAD_WORDS = {
  lead_not_found: "That lead could not be found.",
  needs_name: "Add the person's name.",
  needs_contact: "Add an email address or a phone number, so you can reach them.",
  needs_email: "Add their email address first. The tick is their yes to being emailed at it.",
  lead_exists: "This person is already one of your leads.",
  leads_full: `You have ${LEADS_MAX_PER_GYM.toLocaleString("en")} leads, the most you can keep. Delete the ones you no longer need, then add this one.`,
  notes_card: "The notes look like they hold a payment card number. We never store card details, so nothing was saved.",
  join_choose: "Somebody on your list has the same email or phone. Choose the record that is this person, or add them as someone new.",
  join_stale: "Your list changed while you were choosing. Choose again.",
  follow_up_not_due: "This lead isn't waiting for that follow-up email. It may have been marked already, or the lead changed.",
  follow_up_sent_for_you: "This email is being sent for you, so there's nothing to mark.",
  lead_changed: "Somebody changed this lead while you had it open. Look at it again, then make your change.",
  join_exact:
    "Your list already has a record with exactly this name and contact. If it is this person, choose it. If not, change the lead's name, email or phone first.",
} as const;

// ── Delete the leads selected (20c-vii) ──────────────────────────────────────
//
// Staff tick leads, or tick the page and press "Select all 1,240 leads", then Delete. A box
// names who goes before anything does; the press carries the box's digest, and if anyone
// selected has changed since, nothing is deleted and the answer carries the new box. Nothing
// happens to a lead that was not selected (CLAUDE.md §4), as on the member list (§18.5).

const leadDigestSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** The most leads ticked one by one. Past it, "Select all" sends the filter instead. */
export const LEADS_TICKED_MAX = 500;

/** What `GET /leads` filters by, without the page's cursor: the set "Select all" means. */
export const leadsFilterSchema = leadsQuerySchema.omit({ cursor: true });
export type LeadsFilter = z.infer<typeof leadsFilterSchema>;

/** Either the leads ticked one by one, or everyone a filter matched when staff pressed
 *  "Select all": the count and a digest of exactly who they were. */
export const leadSelectionSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("ticked"),
      leadIds: z.array(z.uuid()).min(1).max(LEADS_TICKED_MAX),
    })
    .strict(),
  z
    .object({
      kind: z.literal("all"),
      filter: leadsFilterSchema,
      count: z.number().int().min(0),
      digest: leadDigestSchema,
    })
    .strict(),
]);
export type LeadSelection = z.infer<typeof leadSelectionSchema>;

/** "Select all": who the filter matches now, as a count and a digest to send back. */
export const leadsSelectAllRequestSchema = z.object({ filter: leadsFilterSchema }).strict();
export type LeadsSelectAllRequest = z.infer<typeof leadsSelectAllRequestSchema>;

export const leadsSelectedAllSchema = z.object({ count: z.number().int().min(0), digest: leadDigestSchema }).strict();
export type LeadsSelectedAll = z.infer<typeof leadsSelectedAllSchema>;
export const leadsSelectedAllResponseSchema = z.object({ selection: leadsSelectedAllSchema }).strict();

/** A "Select all" whose filter matches other leads now: nothing was done. */
export const leadsSelectionChangedSchema = z.object({
  error: z.literal("selection_changed"),
  message: z.string(),
  count: z.number().int().min(0),
  digest: leadDigestSchema,
  requestId: z.string().optional(),
});

/** The box: every lead the press deletes, newest first as the list shows them, and how
 *  many selected are no longer there. `digest` names exactly these leads. */
export const leadsDeletePreviewSchema = z
  .object({
    selected: z.number().int().min(0),
    leads: z.array(z.object({ id: z.uuid(), name: z.string() }).strict()),
    gone: z.number().int().min(0),
    digest: leadDigestSchema,
  })
  .strict();
export type LeadsDeletePreview = z.infer<typeof leadsDeletePreviewSchema>;
export const leadsDeletePreviewResponseSchema = z.object({ preview: leadsDeletePreviewSchema }).strict();

export const leadsDeletePreviewRequestSchema = z.object({ selection: leadSelectionSchema }).strict();
export type LeadsDeletePreviewRequest = z.infer<typeof leadsDeletePreviewRequestSchema>;

/** Press Delete: the selection and the box's digest. */
export const leadsDeleteRequestSchema = z.object({ selection: leadSelectionSchema, digest: leadDigestSchema }).strict();
export type LeadsDeleteRequest = z.infer<typeof leadsDeleteRequestSchema>;

/** Done. `alreadyDeleted` answers the same press again (a retry, or a colleague's): that
 *  press did it, and nothing was done now. */
export const leadsDeletedSchema = z.object({ deleted: z.number().int().min(0), alreadyDeleted: z.boolean() }).strict();
export type LeadsDeleted = z.infer<typeof leadsDeletedSchema>;
export const leadsDeletedResponseSchema = z.object({ deleted: leadsDeletedSchema }).strict();

/** The press's refusal when the box moved: nothing deleted, the new box. */
export const leadsDeleteChangedSchema = z.object({
  error: z.literal("leads_changed"),
  message: z.string(),
  preview: leadsDeletePreviewSchema,
  requestId: z.string().optional(),
});

export const LEADS_DELETE_WORDS = {
  selection_changed: "The leads you selected have changed, so nothing was done. Check who is selected now and try again.",
  leads_changed: "Some of these leads changed since you opened this, so nothing was deleted. Check who will be deleted now.",
} as const;
