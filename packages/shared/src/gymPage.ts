// A GYM'S OWN PAGE AND ITS ENQUIRY FORM — spec Part 3 §16.3; ROADMAP 20c-iv-a;
// RULINGS 2026-09-28.
//
// A page of ours, at `/gyms/{slug}`, that a gym links to from Instagram, WhatsApp or
// its own website (and may show inside its website with the code it copies). It shows
// the gym's name, town, opening hours, its own "About us" and the facilities it ticked,
// and a form. A person who sends the form becomes one of the gym's leads, or, when a
// lead already has their email or phone, a message on that lead. Off until the gym
// switches it on. Up to ten photos of the gym (20c-iv-b).
import { z } from "zod";
import { pageMembershipSchema } from "./forSale.js";
import { leadSourceSchema, pageAskSchema, type LeadSource, type PageAsk } from "./leads.js";
import { MEMBERSHIP_TYPES_MAX } from "./memberships.js";
import {
  MEMBER_LIST_MAX_EMAIL_CHARS,
  MEMBER_LIST_MAX_NAME_CHARS,
  MEMBER_LIST_MAX_TYPED_PHONE_CHARS,
} from "./memberList.js";
import { gymHoursSchema, orgTypeSchema } from "./orgs.js";
import { GYM_PAGE_LINK_MAX_CHARS, GYM_PAGE_NO_LINKS, gymPageLinksSchema } from "./pageLinks.js";
import { ROBOT_CHECK_TOKEN_MAX_CHARS } from "./robotCheck.js";

/** The facilities a gym may tick, in the order the page lists them. The amenity
 *  lists of gym directories (ClassPass, Google's business profile) name the same. */
export const GYM_FACILITIES = [
  "free_weights",
  "weight_machines",
  "cardio",
  "functional_area",
  "group_classes",
  "personal_training",
  "studio",
  "pool",
  "sauna",
  "changing_rooms",
  "showers",
  "lockers",
  "towels",
  "drinking_water",
  "air_conditioning",
  "wifi",
  "parking",
  "women_only_area",
  "wheelchair_access",
  "childcare",
  "cafe",
] as const;
export const gymFacilitySchema = z.enum(GYM_FACILITIES);
export type GymFacility = z.infer<typeof gymFacilitySchema>;

/** A facility as a gym typed it: spaces tidied, and the list's own facility when the
 *  words are one of the list's ("showers" is Showers), so nothing is on the page twice. */
export function typedFacility(text: string): { kind: "listed"; facility: GymFacility } | { kind: "own"; name: string } | null {
  const name = text.replace(/\s+/g, " ").trim();
  if (name === "") return null;
  const listed = GYM_FACILITIES.find((facility) => GYM_FACILITY_WORDS[facility].toLowerCase() === name.toLowerCase());
  return listed === undefined ? { kind: "own", name } : { kind: "listed", facility: listed };
}

export const GYM_FACILITY_WORDS: Record<GymFacility, string> = {
  free_weights: "Free weights",
  weight_machines: "Weight machines",
  cardio: "Cardio machines",
  functional_area: "Functional training area",
  group_classes: "Group classes",
  personal_training: "Personal training",
  studio: "Studio for yoga or pilates",
  pool: "Swimming pool",
  sauna: "Sauna or steam room",
  changing_rooms: "Changing rooms",
  showers: "Showers",
  lockers: "Lockers",
  towels: "Towels",
  drinking_water: "Drinking water",
  air_conditioning: "Air conditioning",
  wifi: "Wi-Fi",
  parking: "Parking",
  women_only_area: "Women-only area",
  wheelchair_access: "Wheelchair access",
  childcare: "Childcare",
  cafe: "Café or juice bar",
};

export const GYM_PAGE_MAX_ABOUT_CHARS = 1000;
/** Facilities a gym adds of its own, beside the list's, and how long each may be. */
export const GYM_PAGE_MAX_OWN_FACILITIES = 10;
export const GYM_PAGE_MAX_OWN_FACILITY_CHARS = 40;
const ownFacilitySchema = z.string().trim().min(1).max(GYM_PAGE_MAX_OWN_FACILITY_CHARS);
export const GYM_ENQUIRY_MAX_MESSAGE_CHARS = 1000;
/** The messages one lead keeps from the form, newest first; an older one goes. */
export const GYM_ENQUIRIES_KEPT_PER_LEAD = 20;

// ── PHOTOS (20c-iv-b; RULINGS 2026-09-28: "just for people to see facilities") ──

/** Where a photo sits on the page (Q3; Kd, 2026-12-09: "photos for a relevant section not like photos stack together
 *  somewhere ... like 2 3 photo for each section"): the big one at the top, or one of a part's own. */
export const GYM_PAGE_PHOTO_PLACES = ["main", "about", "memberships", "facilities"] as const;
export const gymPagePhotoPlaceSchema = z.enum(GYM_PAGE_PHOTO_PLACES);
export type GymPagePhotoPlace = z.infer<typeof gymPagePhotoPlaceSchema>;
/** How many photos each place shows: one at the top, three in a part. */
export const GYM_PAGE_PHOTOS_PER_PLACE: Record<GymPagePhotoPlace, number> = { main: 1, about: 3, memberships: 3, facilities: 3 };

// ── SECTIONS OF THE BUSINESS'S OWN (ROADMAP Stage 2 item 29, Q10; spec Part 3 §16.11) ──
//
// Up to six, such as Kids classes (Kd, 2026-12-09: "will the gym be able to add some extra section like kids class ... may be
// we should give upto a limit"), each a title, its words and up to three photos. A section is a part of the page like the
// others: named in the page's list of parts by its id, moved, hidden, and its photos shown only while it is.

export const GYM_PAGE_MAX_SECTIONS = 6;
export const GYM_PAGE_SECTION_TITLE_CHARS = 40;
export const GYM_PAGE_SECTION_WORDS_CHARS = 1000;
export const GYM_PAGE_PHOTOS_PER_SECTION = 3;

/** A section's id: the browser makes it when the section is added, so its photos can name it in the same Save. Written in
 *  small letters, as the database writes it back. */
export const gymPageSectionIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
export const gymPageSectionSchema = z
  .object({ id: gymPageSectionIdSchema, title: z.string().max(GYM_PAGE_SECTION_TITLE_CHARS), words: z.string().max(GYM_PAGE_SECTION_WORDS_CHARS) })
  .strict();
export type GymPageSection = z.infer<typeof gymPageSectionSchema>;
export const gymPageSectionsSchema = z
  .array(gymPageSectionSchema)
  .max(GYM_PAGE_MAX_SECTIONS)
  .refine((list) => new Set(list.map((one) => one.id)).size === list.length, { message: "a section twice" });

/** Where a photo is: one of the places above, or one of the business's own sections by its id. */
export const gymPagePhotoSpotSchema = z.union([gymPagePhotoPlaceSchema, gymPageSectionIdSchema]);
/** A fixed place's name, or a section's id. */
export type GymPagePhotoSpot = GymPagePhotoPlace | (string & {});
/** Whether a spot is one of the fixed places, not a section. */
export const isPhotoPlace = (spot: string): spot is GymPagePhotoPlace => (GYM_PAGE_PHOTO_PLACES as readonly string[]).includes(spot);
/** How many photos a spot shows: a section three, a fixed place its own number. */
export const photosPerSpot = (spot: string): number => (isPhotoPlace(spot) ? GYM_PAGE_PHOTOS_PER_PLACE[spot] : GYM_PAGE_PHOTOS_PER_SECTION);

/** What staff read when a section cannot be kept or found. */
export const SECTION_WORDS = {
  needs_title: "Give this section a title, or remove it.",
  changed: "Your sections were changed somewhere else, and now show those changes. Check them and press Save again.",
  /** The same refusal when the page could not be read again, so the builder cannot show those changes. */
  changed_unread: "Your sections were changed somewhere else. Refresh this page to see those changes.",
  not_found: "This section has been removed. Press Cancel changes and make your change again.",
} as const;

/** A section as it is kept: its title one line, its words with their lines. */
export const tidySection = (s: GymPageSection): GymPageSection => ({ id: s.id, title: oneLine(s.title), words: tidyAnswer(s.words) });
/** Why a section cannot be kept: one with no title has no heading and no name in the menu. */
export const sectionProblem = (s: GymPageSection): "needs_title" | null => (oneLine(s.title) === "" ? "needs_title" : null);

export const GYM_PAGE_PHOTO_PLACE_WORDS: Record<GymPagePhotoPlace, string> = {
  main: "The big photo at the top",
  about: "About us",
  memberships: "Memberships",
  facilities: "Facilities",
};

/** The most photos one page shows (every place and every section full), and how big each may be once the browser has shrunk
 *  it. */
export const GYM_PAGE_MAX_PLACE_PHOTOS = GYM_PAGE_PHOTO_PLACES.reduce((sum, place) => sum + GYM_PAGE_PHOTOS_PER_PLACE[place], 0);
export const GYM_PAGE_MAX_PHOTOS = GYM_PAGE_MAX_PLACE_PHOTOS + GYM_PAGE_MAX_SECTIONS * GYM_PAGE_PHOTOS_PER_SECTION;
export const GYM_PAGE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** Longest side the browser shrinks a photo to before it is sent. */
export const GYM_PAGE_PHOTO_SEND_SIDE = 2000;
/** What the server takes from anything that did not go through the browser's shrink. */
export const GYM_PAGE_PHOTO_MAX_SIDE = 8000;
export const GYM_PAGE_PHOTO_MAX_PIXELS = 40_000_000;
export const GYM_PAGE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type GymPagePhotoType = (typeof GYM_PAGE_PHOTO_TYPES)[number];

/** One photo on a page, in the page's order (an event's poster and a post's photo are the same). Its picture is at
 *  `/v1/orgs/{gymId}/page/photos/{id}` for staff and `/v1/public/gyms/{slug}/photos/{id}`
 *  for anybody while the page is on. */
export const gymPagePhotoSchema = z
  .object({
    id: z.uuid(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })
  .strict();
export type GymPagePhoto = z.infer<typeof gymPagePhotoSchema>;
/** A page's photo with its place (Q3), or the id of the section it is in (Q10). */
export const gymPagePlacedPhotoSchema = gymPagePhotoSchema.extend({ place: gymPagePhotoSpotSchema }).strict();
export type GymPagePlacedPhoto = z.infer<typeof gymPagePlacedPhotoSchema>;
/** A photo as staff see it: with the key the browser sent it under, so a photo whose
 *  reply was lost is recognised as kept, never sent twice. */
export const gymPageStaffPhotoSchema = gymPagePlacedPhotoSchema.extend({ uploadKey: z.uuid() }).strict();
export type GymPageStaffPhoto = z.infer<typeof gymPageStaffPhotoSchema>;

/** The photo's bytes as base64 (the member file's transport: JSON, no multipart). */
export const addGymPagePhotoRequestSchema = z
  .object({
    contentBase64: z
      .string()
      .min(4)
      .max(Math.ceil(GYM_PAGE_PHOTO_MAX_BYTES / 3) * 4)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    /** The browser's key for this one picked photo; the same key again is the same photo. */
    uploadKey: z.uuid(),
    /** Where it goes, a place or a section already saved: it is put last there. */
    place: gymPagePhotoSpotSchema,
  })
  .strict();
export type AddGymPagePhotoRequest = z.infer<typeof addGymPagePhotoRequestSchema>;
export const gymPagePhotoResponseSchema = z.object({ photo: gymPageStaffPhotoSchema }).strict();

/** Each place's and each section's photos, no more than it shows. */
export const fitsPlaces = (places: readonly string[]): boolean => places.every((spot) => places.filter((one) => one === spot).length <= photosPerSpot(spot));

/** The page's photos in a new order and places: every photo it has, each once. */
export const orderGymPagePhotosRequestSchema = z
  .object({
    photos: z
      .array(z.object({ id: z.uuid(), place: gymPagePhotoSpotSchema }).strict())
      .max(GYM_PAGE_MAX_PHOTOS)
      .refine((list) => new Set(list.map((p) => p.id)).size === list.length, { message: "a photo twice" })
      .refine((list) => fitsPlaces(list.map((p) => p.place)), { message: "too many photos in one place" }),
  })
  .strict();
export type OrderGymPagePhotosRequest = z.infer<typeof orderGymPagePhotosRequestSchema>;
export const gymPagePhotosResponseSchema = z.object({ photos: z.array(gymPageStaffPhotoSchema).max(GYM_PAGE_MAX_PHOTOS) }).strict();

/** What staff read when a photo cannot be added or moved. */
export const GYM_PAGE_PHOTO_WORDS = {
  too_big: "This photo is bigger than 2 MB. Choose a smaller one.",
  not_a_photo: "Choose a photo saved as JPEG, PNG or WebP.",
  damaged: "We couldn't read this photo. Choose another, or save it again and add it.",
  too_many_pixels: "This photo is too large. Choose a smaller one.",
  full: "This part of your website has as many photos as it can show. Remove one to add another.",
  changed: "Your photos were changed somewhere else. Press Cancel changes and make your change again.",
  not_found: "This photo has already been removed.",
} as const;

/** What staff read when a place already has every photo it shows; a section is named by its title. */
export const photoPlaceFullWords = (place: GymPagePhotoSpot, sectionTitle = "This section"): string =>
  place === "main"
    ? "Your website already has a big photo at the top. Remove it to add another."
    : `${isPhotoPlace(place) ? GYM_PAGE_PHOTO_PLACE_WORDS[place] : sectionTitle} shows up to ${String(photosPerSpot(place))} photos. Remove one to add another.`;

// ── THE BUSINESS'S LOGO (ROADMAP Stage 2 item 29, Q2; spec Part 3 §16.11) ──
//
// One picture, through the photos' own checks, shown at the top of the page and on its card (Q4). A new logo has a new id,
// so a browser never shows the old one from its cache.

/** Longest side the browser sends a logo at: sharp on a printed poster. */
export const GYM_LOGO_SEND_SIDE = 1200;
/** Under this on its longest side, Your page says the logo may look blurry when printed. */
export const GYM_LOGO_SHARP_SIDE = 500;

/** The page's logo. Its picture is at `/v1/orgs/{gymId}/page/logo/{id}` for staff and `/v1/public/gyms/{slug}/logo/{id}` while
 *  the page is on. */
export const gymPageLogoSchema = z.object({ id: z.uuid() }).strict();
export type GymPageLogo = z.infer<typeof gymPageLogoSchema>;

/** A logo's bytes as base64, as a photo's are sent. A new one takes the old one's place. */
export const setGymPageLogoRequestSchema = addGymPagePhotoRequestSchema.pick({ contentBase64: true }).strict();
export type SetGymPageLogoRequest = z.infer<typeof setGymPageLogoRequestSchema>;
export const gymPageLogoResponseSchema = z.object({ logo: gymPageLogoSchema.nullable() }).strict();
export type GymPageLogoResponse = z.infer<typeof gymPageLogoResponseSchema>;

/** What staff read when a logo cannot be saved or shown. */
export const GYM_PAGE_LOGO_WORDS = {
  too_big: "This logo is bigger than 2 MB. Choose a smaller file.",
  not_a_photo: "Choose a logo saved as PNG, JPEG or WebP.",
  damaged: "We couldn't read this logo. Choose another file, or save it again and choose it.",
  too_many_pixels: "This logo is too large. Choose a smaller file.",
  not_found: "This logo has been changed or removed. Press Cancel changes and make your change again.",
} as const;

// ── MEMBERSHIPS ON THE PAGE, AND JOIN (ROADMAP Stage 2 item 29, Q1; spec Part 3 §16.11) ──
//
// The business ticks the lines of its price list its page shows; each has Join (a trial its own button). A sent Join is
// a message on the business's leads like any other, saying what was asked for. Nobody becomes a member by it: staff add
// them, and they pay at the front desk.

/** A live line of the price list in Your page, for its "Show on your page" tick: worded as the page words it, so the
 *  preview (Q3) shows it as visitors will. */
export const gymPageMembershipChoiceSchema = pageMembershipSchema.extend({ shown: z.boolean() }).strict();
export type GymPageMembershipChoice = z.infer<typeof gymPageMembershipChoiceSchema>;

/** Join's own part of the form: what is asked for, and which line. */
export const gymEnquiryAskSchema = z.object({ kind: pageAskSchema, typeId: z.uuid() }).strict();
export type GymEnquiryAsk = z.infer<typeof gymEnquiryAskSchema>;

/** A line's button on the page. */
export const joinButtonWords = (ask: PageAsk, free: boolean): string => (ask === "join" ? "Join" : free ? "Book a free trial" : "Book a trial");

/** What the box under a pressed button says, and what it says once sent. Nothing is emailed to the address typed. */
export const JOIN_WORDS = {
  heading: "Memberships",
  intro: (gym: string, _ask: PageAsk, free: boolean): string =>
    free ? `Send your details and ${gym} will be in touch to arrange it.` : `Send your details, then pay when you visit ${gym}.`,
  // A free line never asks anybody to pay: a free membership or pack as much as a free trial.
  done: (gym: string, ask: PageAsk, free: boolean): string =>
    !free
      ? `Done. Visit ${gym} to pay and start.`
      : ask === "trial"
        ? `Done. ${gym} will be in touch to arrange your free trial.`
        : `Done. ${gym} will be in touch to get you started.`,
} as const;

/** What staff read in Your page about its memberships. */
export const GYM_PAGE_MEMBERSHIP_WORDS = {
  changed: "Your price list was changed somewhere else. Check the memberships ticked and press Save again.",
} as const;

// ── THE PAGE'S LOOK AND COLOUR (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11) ──
//
// The business picks one of four looks and one colour. Every colour reads at 7 to 1 or more in every look: the shades
// themselves are the web's (`apps/web/src/pages/gymPageLooks.js`), measured by its test. More looks are added here as data.

export const GYM_PAGE_LOOKS = ["clean", "bold", "photo", "calm"] as const;
export const gymPageLookSchema = z.enum(GYM_PAGE_LOOKS);
export type GymPageLook = z.infer<typeof gymPageLookSchema>;
export const GYM_PAGE_LOOK_WORDS: Record<GymPageLook, string> = { clean: "Clean", bold: "Bold", photo: "Big photo", calm: "Calm" };

export const GYM_PAGE_COLOURS = ["orange", "red", "pink", "purple", "blue", "teal", "green", "yellow", "black"] as const;
export const gymPageColourSchema = z.enum(GYM_PAGE_COLOURS);
export type GymPageColour = z.infer<typeof gymPageColourSchema>;
export const GYM_PAGE_COLOUR_WORDS: Record<GymPageColour, string> = {
  orange: "Orange",
  red: "Red",
  pink: "Pink",
  purple: "Purple",
  blue: "Blue",
  teal: "Teal",
  green: "Green",
  yellow: "Yellow",
  black: "Black",
};
/** A page never given a look: what every page looked like before Q3. */
export const GYM_PAGE_DEFAULT_LOOK: GymPageLook = "clean";
export const GYM_PAGE_DEFAULT_COLOUR: GymPageColour = "orange";

// ── THE PAGE'S PARTS (Q3) ──────────────────────────────────────────────────────
//
// The parts a business moves up and down its page, or hides, in the order it chose. The top (the headline, the main
// photo, the special offer) and Get in touch stay where they are. A part not in the list is hidden, with its photos. Later
// jobs add their parts here (Q11, Q12). The business's own sections (Q10) are in the same list, each by its id.

export const GYM_PAGE_PARTS = ["about", "highlights", "memberships", "facilities", "faq", "hours"] as const;
export const gymPagePartSchema = z.enum(GYM_PAGE_PARTS);
export type GymPagePart = z.infer<typeof gymPagePartSchema>;
export const GYM_PAGE_PART_WORDS: Record<GymPagePart, string> = {
  about: "About us",
  highlights: "Why choose us",
  memberships: "Memberships",
  facilities: "Facilities",
  faq: "FAQ",
  hours: "Opening hours",
};

/** The big line at the top of the page, over its photo (Q3, from Q9). */
export const GYM_PAGE_MAX_HEADLINE_CHARS = 80;
/** A page never given an order: every part, as the page drew them before Q3. */
export const GYM_PAGE_DEFAULT_PARTS: readonly GymPagePart[] = GYM_PAGE_PARTS;
/** A part in the page's list: one of the parts above, or one of the business's own sections by its id (Q10). */
export const gymPageListedPartSchema = z.union([gymPagePartSchema, gymPageSectionIdSchema]);
export type GymPageListedPart = GymPagePart | (string & {});
/** Whether a part in the list is a section of the business's own. */
export const isSectionPart = (part: string): boolean => !(GYM_PAGE_PARTS as readonly string[]).includes(part);
export const gymPagePartsSchema = z
  .array(gymPageListedPartSchema)
  .max(GYM_PAGE_PARTS.length + GYM_PAGE_MAX_SECTIONS)
  .refine((list) => new Set(list).size === list.length, { message: "a part twice" });

// ── HOW PEOPLE REACH THE BUSINESS (ROADMAP Stage 2 item 29, Q9-a; spec Part 3 §16.11) ──
//
// The address, phone and email are the business's own, kept in Settings (where members and emails read them too). The
// website shows each only while its own tick says so, and every tick starts off: a trainer's home address or own mobile
// is never put online by a tick nobody pressed. WhatsApp is the shown phone's, so it is never on without it.

export const gymPageReachSchema = z.object({ address: z.boolean(), phone: z.boolean(), whatsapp: z.boolean(), email: z.boolean() }).strict();
export type GymPageReach = z.infer<typeof gymPageReachSchema>;
export const GYM_PAGE_NO_REACH: GymPageReach = { address: false, phone: false, whatsapp: false, email: false };

/** WhatsApp's own link (`wa.me`) wants the number's digits with its country code. */
const WHATSAPP_DIGITS = /^[1-9][0-9]{6,14}$/;

/** The business's address, phone and email as Settings keeps them, for Your website's boxes; and the phone's number as
 *  WhatsApp's link would carry it, read with the business's country (null where it cannot be), so the console's preview
 *  draws a WhatsApp button only where a visitor gets one. */
export const gymPageContactSchema = z
  .object({ address: z.string().nullable(), phone: z.string().nullable(), email: z.string().nullable(), whatsapp: z.string().regex(WHATSAPP_DIGITS).nullable() })
  .strict();
export type GymPageContact = z.infer<typeof gymPageContactSchema>;
export const GYM_PAGE_NO_CONTACT: GymPageContact = { address: null, phone: null, email: null, whatsapp: null };

/** What a visitor reads in Get in touch: only what the business ticked and has. */
export const publicGymReachSchema = z
  .object({
    address: z.string().nullable(),
    phone: z.string().nullable(),
    /** The shown phone's number for WhatsApp's own link (`wa.me`): its digits with the country code; null when the phone
     *  is not shown, WhatsApp is not ticked, or the number cannot be read with its country. */
    whatsapp: z.string().regex(WHATSAPP_DIGITS).nullable(),
    email: z.string().nullable(),
  })
  .strict();
export type PublicGymReach = z.infer<typeof publicGymReachSchema>;
export const PUBLIC_GYM_NO_REACH: PublicGymReach = { address: null, phone: null, whatsapp: null, email: null };

// ── THE BUSINESS'S OWN WORDS (ROADMAP Stage 2 item 29, Q9-b; spec Part 3 §16.11) ──
//
// Up to four highlights (Why choose us), one special offer with its last day, and up to eight questions and answers. The
// ideas Your website offers for each kind of business are pressed to be added, never added for it, and some carry blanks in
// square brackets ("[price]"): nothing with a blank left in it is kept, so a visitor never reads one. The offer is words
// only (prices and Join stay as the price list has them), shown through its last day in the business's own time zone.

export const GYM_PAGE_MAX_HIGHLIGHTS = 4;
export const GYM_PAGE_HIGHLIGHT_TITLE_CHARS = 40;
export const GYM_PAGE_HIGHLIGHT_LINE_CHARS = 120;
export const GYM_PAGE_MAX_QUESTIONS = 8;
export const GYM_PAGE_QUESTION_CHARS = 150;
export const GYM_PAGE_ANSWER_CHARS = 600;
export const GYM_PAGE_OFFER_TITLE_CHARS = 60;
export const GYM_PAGE_OFFER_LINE_CHARS = 200;
/** The furthest an offer's last day may be: a year from today. */
export const GYM_PAGE_OFFER_MAX_DAYS = 365;

export const gymPageHighlightSchema = z
  .object({ title: z.string().max(GYM_PAGE_HIGHLIGHT_TITLE_CHARS), line: z.string().max(GYM_PAGE_HIGHLIGHT_LINE_CHARS) })
  .strict();
export type GymPageHighlight = z.infer<typeof gymPageHighlightSchema>;
export const gymPageQuestionSchema = z.object({ question: z.string().max(GYM_PAGE_QUESTION_CHARS), answer: z.string().max(GYM_PAGE_ANSWER_CHARS) }).strict();
export type GymPageQuestion = z.infer<typeof gymPageQuestionSchema>;
/** The special offer: its title, a line, and its last day (a day in the business's own calendar). */
export const gymPageOfferSchema = z
  .object({ title: z.string().max(GYM_PAGE_OFFER_TITLE_CHARS), line: z.string().max(GYM_PAGE_OFFER_LINE_CHARS), ends: z.iso.date() })
  .strict();
export type GymPageOffer = z.infer<typeof gymPageOfferSchema>;

/** Why a highlight, a question or the offer cannot be kept as typed. */
export type OwnWordsProblem = "needs_title" | "needs_question" | "needs_answer" | "blank" | "offer_needs_title" | "offer_past" | "offer_far";
export const OWN_WORDS: Record<OwnWordsProblem, string> = {
  needs_title: "Give this highlight a title, or remove it.",
  needs_question: "Write the question, or remove it.",
  needs_answer: "Write the answer, or remove this question.",
  blank: "Fill in the words in square brackets, or take them out.",
  offer_needs_title: "Give your offer a title, or remove the offer.",
  offer_past: "Pick today or a later day.",
  offer_far: "Pick a day within a year from today.",
};

/** Words in square brackets, left from an idea to fill in. */
export const hasBlank = (text: string): boolean => /\[[^[\]]*\]/.test(text);

/** One line as it is kept: its spaces tidied. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
/** An answer as it is kept: each line's spaces tidied, no more than one empty line between two. */
export const tidyAnswer = (text: string): string =>
  text
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export const tidyHighlight = (h: GymPageHighlight): GymPageHighlight => ({ title: oneLine(h.title), line: oneLine(h.line) });
export const tidyQuestion = (q: GymPageQuestion): GymPageQuestion => ({ question: oneLine(q.question), answer: tidyAnswer(q.answer) });
export const tidyOffer = (o: GymPageOffer): GymPageOffer => ({ title: oneLine(o.title), line: oneLine(o.line), ends: o.ends });

/** An empty highlight or question is dropped, not refused: the owner pressed Add and wrote nothing. */
export const emptyHighlight = (h: GymPageHighlight): boolean => oneLine(h.title) === "" && oneLine(h.line) === "";
export const emptyQuestion = (q: GymPageQuestion): boolean => oneLine(q.question) === "" && oneLine(q.answer) === "";

export function highlightProblem(typed: GymPageHighlight): OwnWordsProblem | null {
  const h = tidyHighlight(typed);
  if (h.title === "") return "needs_title";
  return hasBlank(h.title) || hasBlank(h.line) ? "blank" : null;
}

export function questionProblem(typed: GymPageQuestion): OwnWordsProblem | null {
  const q = tidyQuestion(typed);
  if (q.question === "") return "needs_question";
  if (q.answer === "") return "needs_answer";
  return hasBlank(q.question) || hasBlank(q.answer) ? "blank" : null;
}

/** A day `days` after an ISO day (`2026-12-10`), as an ISO day. */
export function dayAfter(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
}

/** What is wrong with the offer when it is saved on `today`, the business's own day; null when nothing is. Its last day
 *  may be today, and no further than a year on. */
export function offerProblem(typed: GymPageOffer, today: string): OwnWordsProblem | null {
  const o = tidyOffer(typed);
  if (o.title === "") return "offer_needs_title";
  if (hasBlank(o.title) || hasBlank(o.line)) return "blank";
  if (o.ends < today) return "offer_past";
  if (o.ends > dayAfter(today, GYM_PAGE_OFFER_MAX_DAYS)) return "offer_far";
  return null;
}

/** Whether visitors see the offer on `today`, the business's own day: through its last day, never after. */
export const offerShows = (offer: GymPageOffer | null, today: string): boolean => offer !== null && today <= offer.ends;

/** The links as Your website sends them, as typed: an empty one clears it. The server keeps each only as its service's own
 *  address (`readPageLink`). */
export const typedGymPageLinksSchema = z
  .object({
    instagram: z.string().max(GYM_PAGE_LINK_MAX_CHARS),
    facebook: z.string().max(GYM_PAGE_LINK_MAX_CHARS),
    tiktok: z.string().max(GYM_PAGE_LINK_MAX_CHARS),
    youtube: z.string().max(GYM_PAGE_LINK_MAX_CHARS),
    website: z.string().max(GYM_PAGE_LINK_MAX_CHARS),
  })
  .strict();
export type TypedGymPageLinks = z.infer<typeof typedGymPageLinksSchema>;

/** The gym's page as its staff see it in the console. */
export const gymPageSchema = z
  .object({
    shown: z.boolean(),
    /** The big line at the top; empty, the page's name stands alone. */
    headline: z.string().max(GYM_PAGE_MAX_HEADLINE_CHARS).default(""),
    about: z.string().max(GYM_PAGE_MAX_ABOUT_CHARS),
    facilities: z.array(gymFacilitySchema).max(GYM_FACILITIES.length),
    /** The gym's own facilities, in the order it added them. */
    ownFacilities: z.array(z.string()).max(GYM_PAGE_MAX_OWN_FACILITIES),
    /** The page's photos, each in its place, in the page's order. */
    photos: z.array(gymPageStaffPhotoSchema).max(GYM_PAGE_MAX_PHOTOS),
    /** The business's logo (Q2), or null: the page shows its name alone. */
    logo: gymPageLogoSchema.nullable().default(null),
    /** The page's address is `/gyms/{slug}`. */
    slug: z.string().min(1),
    /** This person may change the page (the owner's `org.manage`); others see it. */
    mayChange: z.boolean(),
    /** The price list's live lines, each with whether the page shows it (Q1), in the page's order. */
    memberships: z.array(gymPageMembershipChoiceSchema).max(MEMBERSHIP_TYPES_MAX).default([]),
    /** The page's look and colour (Q3). */
    look: gymPageLookSchema.default(GYM_PAGE_DEFAULT_LOOK),
    colour: gymPageColourSchema.default(GYM_PAGE_DEFAULT_COLOUR),
    /** The parts the page shows, in its order (Q3). */
    parts: gymPagePartsSchema.default([...GYM_PAGE_DEFAULT_PARTS]),
    /** Whether the page has ever been saved: until it has, Your page starts with its first steps (Q3). */
    setUp: z.boolean().default(true),
    /** Which of the address, phone, WhatsApp and email the page shows (Q9-a). */
    reach: gymPageReachSchema.default(GYM_PAGE_NO_REACH),
    /** The address, phone and email as Settings keeps them (Q9-a). */
    contact: gymPageContactSchema.default(GYM_PAGE_NO_CONTACT),
    /** The business's links, each its service's own address (Q9-a). */
    links: gymPageLinksSchema.default(GYM_PAGE_NO_LINKS),
    /** Why choose us, the special offer (or null; kept after its last day, until changed) and the questions and answers (Q9-b). */
    highlights: z.array(gymPageHighlightSchema).max(GYM_PAGE_MAX_HIGHLIGHTS).default([]),
    offer: gymPageOfferSchema.nullable().default(null),
    questions: z.array(gymPageQuestionSchema).max(GYM_PAGE_MAX_QUESTIONS).default([]),
    /** The business's own sections (Q10), shown or hidden: the list of parts says which, and where. */
    sections: z.array(gymPageSectionSchema).max(GYM_PAGE_MAX_SECTIONS).default([]),
  })
  .strict();
export type GymPage = z.infer<typeof gymPageSchema>;
export const gymPageResponseSchema = z.object({ page: gymPageSchema }).strict();
export type GymPageResponse = z.infer<typeof gymPageResponseSchema>;

export const setGymPageRequestSchema = z
  .object({
    shown: z.boolean(),
    /** Left out, it stays as it is. */
    headline: z.string().max(GYM_PAGE_MAX_HEADLINE_CHARS).optional(),
    about: z.string().max(GYM_PAGE_MAX_ABOUT_CHARS),
    facilities: z
      .array(gymFacilitySchema)
      .max(GYM_FACILITIES.length)
      .refine((list) => new Set(list).size === list.length, { message: "a facility twice" }),
    ownFacilities: z
      .array(ownFacilitySchema)
      .max(GYM_PAGE_MAX_OWN_FACILITIES)
      .refine((list) => new Set(list.map((name) => name.toLowerCase())).size === list.length, { message: "a facility twice" }),
    /** The lines the page shows (Q1): every one named, none other. Left out, they stay as they are. */
    shownMemberships: z
      .array(z.uuid())
      .max(MEMBERSHIP_TYPES_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { message: "a membership twice" })
      .optional(),
    /** The page's look and colour (Q3). Left out, they stay as they are. */
    look: gymPageLookSchema.optional(),
    colour: gymPageColourSchema.optional(),
    /** The parts the page shows, in its order (Q3). Left out, they stay as they are. */
    parts: gymPagePartsSchema.optional(),
    /** Which of the address, phone, WhatsApp and email the page shows (Q9-a). Left out, they stay as they are. */
    reach: gymPageReachSchema.optional(),
    /** The links as typed (Q9-a). Left out, they stay as they are. */
    links: typedGymPageLinksSchema.optional(),
    /** Why choose us, the special offer (null: none) and the questions and answers, as typed (Q9-b). Each left out stays as
     *  it is. */
    highlights: z.array(gymPageHighlightSchema).max(GYM_PAGE_MAX_HIGHLIGHTS).optional(),
    offer: gymPageOfferSchema.nullable().optional(),
    questions: z.array(gymPageQuestionSchema).max(GYM_PAGE_MAX_QUESTIONS).optional(),
    /** Every section of the business's own, as typed (Q10). Left out, they stay as they are. The list of parts names a
     *  section only if it is here, or kept. */
    sections: gymPageSectionsSchema.optional(),
    /** The sections the business removed since it loaded the page, by id: only these go, with their photos. A section the
     *  business has that is neither sent nor named here refuses the Save, so a window opened earlier never removes one
     *  added somewhere else since. Read only with `sections`. */
    sectionsRemoved: z.array(gymPageSectionIdSchema).max(GYM_PAGE_MAX_SECTIONS).optional(),
    /** The sections added in this window since it loaded the page, by id. A section sent that the business no longer has
     *  and that is not named here was removed somewhere else since: the Save is refused rather than put it back. Read only
     *  with `sections`. */
    sectionsAdded: z.array(gymPageSectionIdSchema).max(GYM_PAGE_MAX_SECTIONS).optional(),
  })
  .strict();
export type SetGymPageRequest = z.infer<typeof setGymPageRequestSchema>;

/** What anybody with the link sees. Nothing on it is about a person. */
export const publicGymPageSchema = z
  .object({
    name: z.string(),
    city: z.string().nullable(),
    orgType: orgTypeSchema,
    headline: z.string().default(""),
    about: z.string(),
    facilities: z.array(gymFacilitySchema),
    ownFacilities: z.array(z.string()),
    /** The photos of the parts it shows, each in its place; the top's always. */
    photos: z.array(gymPagePlacedPhotoSchema).max(GYM_PAGE_MAX_PHOTOS),
    /** The business's logo (Q2), shown above its name; null shows the name alone. */
    logo: gymPageLogoSchema.nullable().default(null),
    hours: gymHoursSchema,
    /** The robot check's public site key, for the widget. */
    robotCheckKey: z.string().min(1),
    /** The lines the business shows, each with Join (Q1). */
    memberships: z.array(pageMembershipSchema).max(MEMBERSHIP_TYPES_MAX).default([]),
    /** The look and colour the business picked (Q3). */
    look: gymPageLookSchema.default(GYM_PAGE_DEFAULT_LOOK),
    colour: gymPageColourSchema.default(GYM_PAGE_DEFAULT_COLOUR),
    /** The parts the page shows, in the business's order (Q3); one it hid is not here. */
    parts: gymPagePartsSchema.default([...GYM_PAGE_DEFAULT_PARTS]),
    /** The address, phone, WhatsApp and email the business ticked (Q9-a). */
    reach: publicGymReachSchema.default(PUBLIC_GYM_NO_REACH),
    /** The business's links (Q9-a): the page draws only one `shownPageLink` reads back unchanged. */
    links: gymPageLinksSchema.default(GYM_PAGE_NO_LINKS),
    /** Why choose us and the questions and answers, empty while their part is hidden; the special offer only through its
     *  last day (Q9-b). */
    highlights: z.array(gymPageHighlightSchema).max(GYM_PAGE_MAX_HIGHLIGHTS).default([]),
    offer: gymPageOfferSchema.nullable().default(null),
    questions: z.array(gymPageQuestionSchema).max(GYM_PAGE_MAX_QUESTIONS).default([]),
    /** The business's own sections the page shows (Q10); one it hid is not here. */
    sections: z.array(gymPageSectionSchema).max(GYM_PAGE_MAX_SECTIONS).default([]),
  })
  .strict();
export type PublicGymPage = z.infer<typeof publicGymPageSchema>;
export const publicGymPageResponseSchema = z.object({ page: publicGymPageSchema }).strict();
export type PublicGymPageResponse = z.infer<typeof publicGymPageResponseSchema>;

/** The form. `trap` is a field no person sees or fills: a robot that fills every
 *  field fills it, and its enquiry is dropped without a word. */
export const gymEnquiryRequestSchema = z
  .object({
    fullName: z.string().max(MEMBER_LIST_MAX_NAME_CHARS),
    email: z.string().max(MEMBER_LIST_MAX_EMAIL_CHARS).optional(),
    phone: z.string().max(MEMBER_LIST_MAX_TYPED_PHONE_CHARS).optional(),
    source: leadSourceSchema.optional(),
    message: z.string().max(GYM_ENQUIRY_MAX_MESSAGE_CHARS).optional(),
    mayEmail: z.boolean().optional(),
    trap: z.string().max(200).optional(),
    robotToken: z.string().min(1).max(ROBOT_CHECK_TOKEN_MAX_CHARS),
    /** Sent from Join (Q1); an email address is needed with it. */
    ask: gymEnquiryAskSchema.optional(),
  })
  .strict();
export type GymEnquiryRequest = z.infer<typeof gymEnquiryRequestSchema>;

/** The same answer whether the person was new, already a lead, or a robot's fill of
 *  the hidden field: the form never says who a gym already has. */
export const gymEnquiryResponseSchema = z.object({ received: z.literal(true) }).strict();
export type GymEnquiryResponse = z.infer<typeof gymEnquiryResponseSchema>;

/** Where a person heard of the gym, in the words the form offers them. */
export const ENQUIRY_SOURCE_WORDS: Record<LeadSource, string> = {
  walk_in: "Walked past",
  website: "Your website",
  social: "Social media",
  friend: "A friend",
  other: "Somewhere else",
};

/** One message from the form, on the lead it was kept with. */
export const leadEnquirySchema = z
  .object({
    id: z.uuid(),
    /** As the person typed them this time; the lead's own may differ. */
    fullName: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    source: leadSourceSchema.nullable(),
    message: z.string(),
    mayEmail: z.boolean(),
    /** Sent with Join (Q1): what was asked for, and the membership's name then. */
    ask: z.object({ kind: pageAskSchema, name: z.string().min(1) }).strict().nullable().default(null),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export type LeadEnquiry = z.infer<typeof leadEnquirySchema>;
export const leadEnquiriesResponseSchema = z.object({ enquiries: z.array(leadEnquirySchema) }).strict();
export type LeadEnquiriesResponse = z.infer<typeof leadEnquiriesResponseSchema>;

/** The words a person using the form reads. */
export const ENQUIRY_WORDS = {
  not_found: "This page isn't available.",
  needs_name: "Add your name.",
  needs_contact: "Add your email address or phone number, so they can reach you.",
  needs_email: "Add your email address to hear from them by email.",
  bad_email: "Check your email address.",
  bad_phone: "Check your phone number.",
  card_number: "That looks like a payment card number. Please take it out and send again.",
  robot: "We couldn't check that you're not a robot. Please try again.",
  /** The robot check's script did not load (a blocker, or a network that stops it). */
  robot_blocked: (gym: string): string =>
    `The robot check didn't load. Turn off any ad blocker for this page and reload it, or contact ${gym} directly.`,
  robot_unavailable: "We couldn't send your message just now. Please try again in a minute.",
  full: "This page can't take messages right now. Please contact them directly.",
  too_many: "Too many messages have been sent from here. Please try again later.",
  /** The page's own hourly allowance, spent only by sends that passed the robot check. */
  page_busy: "This page is getting a lot of messages. Please try again in an hour, or contact them directly.",
  /** Join for a line the business has stopped showing since the page was opened (Q1). */
  not_offered: "This membership isn't offered here any more. Reload the page to see what is.",
  /** Join needs an address: the business's invitation to the app goes to it. */
  join_needs_email: "Add your email address.",
} as const;
