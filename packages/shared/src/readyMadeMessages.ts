// READY-MADE MESSAGES (spec Part 3 §16.10; ROADMAP Stage 2 item 28, 28b with 28c).
//
// Messages a business picks in Send message instead of typing, with no AI and no cost for
// each use. What staff fill in is in square brackets, and a message with a bracket left in it
// is never sent (`groupMessageBlanks`). Each message carries its kind, a notice or an offer or
// greeting (news), and keeps it when its words are changed. A business sees its own country's
// festivals; "Save your card" only where it takes cards through the app. A business also
// keeps its own: those shapes are below the list.
import { z } from "zod";
import { gymGroupMessageKindSchema, type GymGroupMessageKind } from "./gymGroupMessages.js";
import { GYM_MESSAGE_BODY_MAX } from "./gymMessages.js";

/** The list's groups, in the order the box shows them. A business's own come first. */
export const READY_MADE_GROUPS = [
  { key: "closed", title: "Closed days" },
  { key: "timetable", title: "Timetable" },
  { key: "offers", title: "Offers" },
  { key: "festivals", title: "Festivals" },
  { key: "events", title: "Events and challenges" },
  { key: "place", title: "Around the place" },
  { key: "payments", title: "Payments and the app" },
] as const;
export type ReadyMadeGroupKey = (typeof READY_MADE_GROUPS)[number]["key"];
/** The heading of a business's own saved messages, the list's first group. */
export const READY_MADE_OWN_TITLE = "Your ready-made messages";

export interface ReadyMadeMessage {
  key: string;
  group: ReadyMadeGroupKey;
  title: string;
  kind: GymGroupMessageKind;
  words: string;
  /** The countries whose businesses see it (`gyms.country`); null for every business. */
  countries: readonly string[] | null;
  /** Listed only where the business takes cards through the app. */
  cardsOnly: boolean;
}

const one = (
  key: string,
  group: ReadyMadeGroupKey,
  title: string,
  kind: GymGroupMessageKind,
  words: string,
  more: { countries?: readonly string[]; cardsOnly?: boolean } = {},
): ReadyMadeMessage => ({ key, group, title, kind, words, countries: more.countries ?? null, cardsOnly: more.cardsOnly ?? false });

/** Every ready-made message, in the box's order (spec §16.10's table). Words that name a
 *  place in the member's app use the phone's own names: Events, My membership, the pass. */
export const READY_MADE_MESSAGES: readonly ReadyMadeMessage[] = [
  one("closed-holiday", "closed", "Closed for a holiday", "notice", "We're closed on [day] for [holiday]. We open again on [next day] at [time]."),
  one("closing-early", "closed", "Closing early", "notice", "We're closing early on [day], at [time]. Please plan your visit before then. Thank you for understanding."),
  one("opening-late", "closed", "Opening late", "notice", "We're opening late on [day], at [time]. We're sorry for any inconvenience and look forward to seeing you then."),
  one("closed-today", "closed", "Closed today", "notice", "We're closed today because of [reason]. We expect to open again [when]. We're sorry for the short notice."),
  one("class-cancelled", "timetable", "Class cancelled", "notice", "[Class] on [day] at [time] is cancelled. We're sorry for the change. You can book another class in the app."),
  one(
    "class-moved",
    "timetable",
    "Class time changed",
    "notice",
    "[Class] on [day] has moved to [new time]. If you're booked and the new time doesn't suit you, you can cancel your booking in the app.",
  ),
  one("new-class", "timetable", "New class", "news", "New class: [class] starts on [day] at [time]. Places are limited, so please book yours in the app."),
  one("different-trainer", "timetable", "Different trainer", "notice", "[Class] on [day] at [time] will be taken by [trainer]. The class goes ahead as planned."),
  one("book-first", "timetable", "Book before you come", "news", "Classes are filling up quickly. Please book your place in the app before you come, so we can keep it for you."),
  one("membership-offer", "offers", "Membership offer", "news", "This month's offer: [offer], until [day]. Ask us for details when you're next in."),
  one("bring-a-friend", "offers", "Bring a friend", "news", "Bring a friend on [day] for a free session. Just give us their name at the front desk when you arrive."),
  one("renew-early", "offers", "Renew early", "news", "Renew your membership before [day] and get [offer]. Ask us when you're next in."),
  one(
    "personal-training",
    "offers",
    "Personal training",
    "news",
    "Personal training is available with our trainers. To book a session or ask about packs, speak to us when you're next in.",
  ),
  one("offer-ending", "offers", "Offer ending soon", "news", "A reminder that [offer] ends on [day]. If you'd like to take it up, please ask us before then."),
  one("new-year", "festivals", "Happy New Year", "news", "Happy New Year from all of us. Our hours over the holiday: [hours]. We look forward to seeing you in the new year."),
  one("festival-wishes", "festivals", "Festival wishes", "news", "Happy [festival] from all of us. Wishing you and your family a wonderful celebration."),
  one("diwali", "festivals", "Happy Diwali", "news", "Happy Diwali from all of us. Wishing you and your family a bright and joyful festival.", { countries: ["IN"] }),
  one("holi", "festivals", "Happy Holi", "news", "Happy Holi from all of us. Wishing you and your family a colourful and joyful day.", { countries: ["IN"] }),
  one("eid", "festivals", "Eid Mubarak", "news", "Eid Mubarak from all of us. Wishing you and your family a happy and peaceful Eid.", { countries: ["IN"] }),
  one("christmas", "festivals", "Merry Christmas", "news", "Merry Christmas from all of us. Wishing you and your family a happy holiday.", { countries: ["IN"] }),
  one(
    "thanksgiving",
    "festivals",
    "Happy Thanksgiving",
    "news",
    "Happy Thanksgiving from all of us. Our hours over the holiday: [hours]. Enjoy the day with family and friends.",
    { countries: ["US", "CA"] },
  ),
  one("holidays", "festivals", "Happy holidays", "news", "Happy holidays from all of us. Wishing you and your family a wonderful season.", { countries: ["US", "CA"] }),
  one("fourth-of-july", "festivals", "Fourth of July", "news", "Happy Fourth of July from all of us. Our hours for the holiday: [hours].", { countries: ["US"] }),
  one("canada-day", "festivals", "Canada Day", "news", "Happy Canada Day from all of us. Our hours for the holiday: [hours].", { countries: ["CA"] }),
  one("event", "events", "Event coming up", "news", "Join us for [event] on [day] at [time]. Everyone is welcome. You'll find the details under Events in the app."),
  one("challenge-starting", "events", "Challenge starting", "news", "Our [challenge] challenge starts on [day]. Join it in the app and see how you do alongside other members."),
  one("challenge-results", "events", "Challenge results", "news", "The [challenge] challenge has finished. Well done to everyone who took part. The results are in the app."),
  one("workshop", "events", "Workshop", "news", "[Trainer] is running a [topic] workshop on [day] at [time]. Places are limited, so ask us to save you one."),
  one(
    "maintenance",
    "place",
    "Maintenance",
    "notice",
    "[Area] will be closed for maintenance from [first day] to [last day]. Everything else is open as usual. Thank you for your patience.",
  ),
  one(
    "new-equipment",
    "place",
    "New equipment",
    "news",
    "New equipment has arrived: [equipment]. Come and try it, and ask any of our team if you'd like to be shown how to use it.",
  ),
  one("house-rule", "place", "House rule reminder", "news", "A friendly reminder: [rule]. Thank you for helping us keep this a good place for everyone."),
  one("lost-property", "place", "Lost property", "notice", "We found [item] left behind on [day]. If it's yours, please ask at the front desk."),
  one("fees-due", "payments", "Fees due", "notice", "A reminder that fees for [month] are due by [day]. Please pay before then to keep your membership active. Thank you."),
  one(
    "save-your-card",
    "payments",
    "Save your card",
    "news",
    "You can save a card in the app so your membership renews automatically. Open My membership in the app to add it.",
    { cardsOnly: true },
  ),
  one("check-in", "payments", "Check in with the app", "news", "Please check in with the app when you arrive. Open your pass in the app and show it at the front desk."),
];

/** Where a business is and what it offers, as the list reads it. */
export interface ReadyMadePlace {
  /** The country saved for the business (`gyms.country`), or null. */
  country: string | null;
  /** It takes cards through the app now. */
  cardsInApp: boolean;
}

/** The ready-made messages this business sees, in the box's order: every business's, its own
 *  country's festivals, and "Save your card" only where it takes cards through the app. */
export function readyMadeMessagesFor(place: ReadyMadePlace): ReadyMadeMessage[] {
  return READY_MADE_MESSAGES.filter(
    (message) => (message.countries === null || (place.country !== null && message.countries.includes(place.country))) && (!message.cardsOnly || place.cardsInApp),
  );
}

// ── A BUSINESS'S OWN (28c) ──

/** The longest title of a business's own ready-made message. */
export const GYM_READY_MADE_TITLE_MAX = 60;
/** How many of its own ready-made messages a business may keep. */
export const GYM_READY_MADE_OWN_MAX = 50;

/** A title as kept: one line, one space between words. */
export function tidyReadyMadeTitle(title: string): string {
  return title.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
}

export const gymOwnReadyMadeSchema = z
  .object({
    id: z.uuid(),
    title: z.string().min(1),
    kind: gymGroupMessageKindSchema,
    words: z.string().min(1),
  })
  .strict();
export type GymOwnReadyMade = z.infer<typeof gymOwnReadyMadeSchema>;

/** What the box's list is made of: the business's own, and what decides which of the app's
 *  it sees. */
export const gymReadyMadeListSchema = z
  .object({
    own: z.array(gymOwnReadyMadeSchema).max(GYM_READY_MADE_OWN_MAX),
    country: z.string().regex(/^[A-Z]{2}$/u).nullable(),
    cardsInApp: z.boolean(),
  })
  .strict();
export type GymReadyMadeList = z.infer<typeof gymReadyMadeListSchema>;

export const gymReadyMadeResponseSchema = z.object({ readyMade: gymReadyMadeListSchema }).strict();

/** Save as ready-made, or Change. Longer than allowed, so that one over is told so in a sentence. */
export const gymOwnReadyMadeRequestSchema = z
  .object({
    title: z.string().max(GYM_READY_MADE_TITLE_MAX * 8),
    kind: gymGroupMessageKindSchema,
    words: z.string().max(GYM_MESSAGE_BODY_MAX * 8),
  })
  .strict();
export type GymOwnReadyMadeRequest = z.infer<typeof gymOwnReadyMadeRequestSchema>;

export const gymOwnReadyMadeParamsSchema = z.object({ gymId: z.uuid(), messageId: z.uuid() }).strict();

/** The list after a save, with the one saved. */
export const gymOwnReadyMadeSavedResponseSchema = z.object({ readyMade: gymReadyMadeListSchema, saved: gymOwnReadyMadeSchema }).strict();

/** What staff read when their own ready-made message cannot be saved, by the server's code. */
export const GYM_READY_MADE_WORDS = {
  title_empty: "Give it a title, so you can find it in the list.",
  title_too_long: `A title can be up to ${String(GYM_READY_MADE_TITLE_MAX)} characters. Make it shorter and try again.`,
  title_taken: (title: string): string => `You already have a ready-made message called “${title}”. Give this one another title.`,
  full: `You can keep up to ${String(GYM_READY_MADE_OWN_MAX)} ready-made messages of your own. Remove one you no longer use, then save this one.`,
  not_found: "That ready-made message has been removed, so it's no longer in your list.",
} as const;
