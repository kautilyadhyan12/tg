// A GYM'S OWN PAGE, ITS PHOTOS AND ITS ENQUIRY FORM — spec Part 3 §16.3; ROADMAP
// 20c-iv-a, 20c-iv-b.
//
// The worst thing this could do to a real person: put somebody's enquiry on another
// gym's leads, or tell a stranger who a gym already has. So a message is written only
// to the gym whose page it came from, found by the page's own address, and the form
// answers the same `received` whether the person was new, already a lead, or a robot
// filling the hidden field.
//
// Staff read the page with the Leads gate (`members.confirm`); only the owner's
// `org.manage` changes it. The public page shows only when switched on, for an open gym
// on a trial or a paid plan; anything else is the same 404.
import { randomUUID } from "node:crypto";
import {
  SOLD_IN_APP_KINDS,
  ENQUIRY_WORDS,
  GYM_ENQUIRIES_KEPT_PER_LEAD,
  GYM_PAGE_DEFAULT_COLOUR,
  GYM_PAGE_DEFAULT_LOOK,
  GYM_PAGE_MEMBERSHIP_WORDS,
  GYM_PAGE_SWITCHED_WORDS,
  gymPageColourSchema,
  gymPageLookSchema,
  gymPagePartSchema,
  pageMembership,
  type GymPageColour,
  type GymPageLook,
  type GymPagePart,
  type GymEnquiryAsk,
  type GymPageMembershipChoice,
  type PageAsk,
  type PageMembership,
  GYM_FACILITIES,
  GYM_PAGE_LINKS,
  GYM_PAGE_LOGO_WORDS,
  pageLinkWords,
  readPageLink,
  shownPageLink,
  type GymPageLinks,
  type GymPageContact,
  type GymPageReach,
  type PublicGymReach,
  type TypedGymPageLinks,
  GYM_PAGE_MAX_HEADLINE_CHARS,
  GYM_PAGE_MAX_HIGHLIGHTS,
  GYM_PAGE_MAX_QUESTIONS,
  OWN_WORDS,
  emptyHighlight,
  emptyQuestion,
  gymPageHighlightSchema,
  gymPageOfferSchema,
  gymPageQuestionSchema,
  highlightProblem,
  offerProblem,
  offerShows,
  questionProblem,
  tidyHighlight,
  tidyOffer,
  tidyQuestion,
  type GymPageHighlight,
  type GymPageOffer,
  type GymPageQuestion,
  type OwnWordsProblem,
  GYM_PAGE_PHOTO_WORDS,
  GYM_LOGO_SMALL_SIDE,
  GYM_PAGE_SMALL_MAX_BYTES,
  GYM_PAGE_SMALL_SIDE,
  showsWheel,
  paymentDetailWords,
  websitePaymentDetails,
  COACH_WORDS,
  coachOfSpot,
  coachProblem,
  tidyCoach,
  type GymPageCoach,
  type GymPageStaffCoach,
  type PublicGymCoach,
  type PublicTimetable,
  type StaffTimetable,
  SECTION_WORDS,
  isPhotoPlace,
  isSectionPart,
  photoPlaceFullWords,
  photosPerSpot,
  sectionProblem,
  tidySection,
  type GymPagePhotoSpot,
  type GymPagePhotoType,
  type GymPageSection,
  type GymPageLogo,
  type GymPagePlacedPhoto,
  type GymPageStaffPhoto,
  LEADS_MAX_PER_GYM,
  orgTypeSchema,
  typedFacility,
  type GymEnquiryRequest,
  type GymFacility,
  type GymPage,
  type PublicGymPage,
  type SetGymPageRequest,
} from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { dayInTz } from "../../gamification/streak.js";
import { getGymHours, gymHasLivePlan, insertAudit } from "../repo.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege, toGymHours } from "../service.js";
import { holdsCard } from "../memberList/byHand.js";
import { readCountry, readPhone } from "../memberList/phone.js";
import { lockGym } from "../memberList/repo.js";
import * as leadsRepo from "../leads/repo.js";
import { cleanContact, followUpValues } from "../leads/service.js";
import { cleanPhoto, type PhotoProblem } from "./photoBytes.js";
import { logoKey, photoKey, readLogoKey, smallKeyOf, smallKeysOf, type PhotoStore } from "./photoStore.js";
import * as repo from "./repo.js";
import * as referralsRepo from "../referrals/repo.js";
import { priceListForPage, shownOnPage, shownOnPageLine, type SoldLine } from "../payments/forSaleRepo.js";
import { taxIncludedOf } from "../register/taxRepo.js";
import type { RobotCheck } from "./robotCheck.js";
import { countAsked } from "./visits.js";

export interface GymPageDeps {
  sql: Sql;
  now: () => Date;
  robotCheck: RobotCheck;
  photos: PhotoStore;
  /** A file left behind after its row went is said here, never thrown at the person. */
  log: { warn: (obj: object, msg: string) => void };
  /** The key a lead's address is kept under, for the Leads list's email problems (20c-v-b). */
  addressKey: Buffer | null;
  /** The website's own address for a slug (Q6): on the websites' address where the server has one. */
  pageAddress: (slug: string) => string;
  /** The lines Join may offer Pay online for now (Q7); none where it is not given. */
  onlineJoin?: (gymId: string) => Promise<{ ids: ReadonlySet<string>; currency: string | null }>;
}

type Limit = () => Promise<boolean>;

const notFound = (): OrgsError => new OrgsError(404, "page_not_found", ENQUIRY_WORDS.not_found);

/** The form stops taking new people once the gym holds this many leads its page made that
 *  are still New: a tenth of the gym's 10,000, so staff always have room. */
export const PAGE_NEW_LEADS_MAX = 1000;

/** Messages a gym's page turned away in the last hour (it was busy), for its Leads page. */
export const pageTurnedAwayKey = (slug: string): string => `rl:gym_enquiry_turned_away:${slug}`;

/** The facilities the app knows, in the page's order: a word dropped from the list
 *  later is never shown. */
const known = (stored: readonly string[]): GymFacility[] => GYM_FACILITIES.filter((facility) => stored.includes(facility));

/** The ticks and the gym's own facilities as they are kept: one of its own that is the
 *  list's words becomes that tick, and one it typed twice is kept once. */
function facilitiesFrom(body: SetGymPageRequest): { facilities: GymFacility[]; ownFacilities: string[] } {
  const ticked = new Set<string>(body.facilities);
  const own: string[] = [];
  for (const typed of body.ownFacilities) {
    const read = typedFacility(typed);
    if (read === null) continue;
    if (read.kind === "listed") ticked.add(read.facility);
    else if (!own.some((name) => name.toLowerCase() === read.name.toLowerCase())) own.push(read.name);
  }
  return { facilities: known([...ticked]), ownFacilities: own };
}

// ── MEMBERSHIPS ON THE PAGE (Q1; spec Part 3 §16.11) ──
//
// The owner ticks the price list's lines the page shows; each is worded by `pageMembership`, as the phone's list and the
// agreement word it. A Join names one of them, and is kept on the business's leads like any other message.

const worded = (line: SoldLine, taxIncluded: boolean): PageMembership =>
  pageMembership({ type: line.type, included: line.included, taxes: line.taxes, taxIncluded });

type OnlineJoin = (gymId: string) => Promise<{ ids: ReadonlySet<string>; currency: string | null }>;
type OnlineNow = { ids: ReadonlySet<string>; currency: string | null };

/** Pay online (Q7): a line sold in the app, at a price, while the business takes payments in the app; never a free one. */
const withOnline = (m: PageMembership, online: ReadonlySet<string>): PageMembership => ({ ...m, online: !m.free && m.ask !== "trial" && online.has(m.typeId) });
const onlineOf = (gymId: string, onlineJoin?: OnlineJoin): Promise<OnlineNow> => onlineJoin?.(gymId) ?? Promise.resolve({ ids: new Set<string>(), currency: null });

/** The lines the page shows, as anybody reads them. */
async function pageMemberships(sql: Sql, gymId: string, onlineJoin?: OnlineJoin): Promise<PageMembership[]> {
  const [lines, taxIncluded, online] = await Promise.all([shownOnPage(sql, gymId), taxIncludedOf(sql, gymId), onlineOf(gymId, onlineJoin)]);
  return taxIncluded === null ? [] : lines.map((line) => withOnline(worded(line, taxIncluded), online.ids));
}

/** Every live line, for Your page's "Show on your page" ticks, each saying whether visitors could pay for it online. */
async function membershipChoices(sql: Sql, gymId: string, onlineJoin?: OnlineJoin): Promise<GymPageMembershipChoice[]> {
  const [lines, taxIncluded, online] = await Promise.all([priceListForPage(sql, gymId), taxIncludedOf(sql, gymId), onlineOf(gymId, onlineJoin)]);
  if (taxIncluded === null) return [];
  // Why one switched on is not paid for online, so Your website says the true reason (Q4).
  const squareOff = online.currency === null && lines.some((line) => line.payOnline) ? ((await gymHasLivePlan(sql, gymId)) ? "square" : "plan") : null;
  return lines.map((line) => {
    const m = withOnline(worded(line, taxIncluded), online.ids);
    const whyNotOnline = !line.payOnline || m.online ? null : (squareOff ?? (online.currency !== line.type.currency ? "currency" : "square"));
    return { ...m, shown: line.shown, payOnline: line.payOnline, whyNotOnline };
  });
}

/** The line a Join names, while the page shows it and it is of the kind asked (a trial for a trial, else a membership or a
 *  pack), with its name now. Anything else is one refusal: the page changed since it was opened. */
async function askedLine(sql: Sql | TransactionSql, gymId: string, ask: GymEnquiryAsk): Promise<{ kind: PageAsk; typeId: string; name: string }> {
  const line = await shownOnPageLine(sql, gymId, ask.typeId);
  if (line === null || (line.kind === "trial") !== (ask.kind === "trial")) throw new OrgsError(409, "not_offered", ENQUIRY_WORDS.not_offered);
  return { kind: ask.kind, typeId: ask.typeId, name: line.name };
}

export async function getGymPage(deps: Pick<GymPageDeps, "sql" | "now" | "pageAddress" | "onlineJoin">, userId: string, gymId: string, limit: Limit): Promise<GymPage | null> {
  const { org, privileges } = await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const saved = await repo.pageFor(deps.sql, gymId);
  const page = saved ?? repo.EMPTY_PAGE;
  const contact = await repo.contactOf(deps.sql, gymId);
  const sections = await repo.sectionsFor(deps.sql, gymId);
  return {
    setUp: saved !== null,
    shown: page.shown,
    headline: page.headline,
    about: page.about,
    facilities: known(page.facilities),
    ownFacilities: page.ownFacilities,
    photos: shownPhotos(await repo.photosFor(deps.sql, gymId)),
    logo: logoOf(await repo.logoWithSmall(deps.sql, gymId)),
    slug: org.slug,
    address: deps.pageAddress(org.slug),
    takenDownAt: (await repo.takenDownAt(deps.sql, gymId))?.toISOString() ?? null,
    mayChange: privileges.includes("org.manage"),
    memberships: await membershipChoices(deps.sql, gymId, deps.onlineJoin),
    ...lookOf(page, sections),
    reach: withDetails(page.reach, contact),
    contact: staffContact(contact, org.country),
    links: shownLinks(page.links),
    ...ownWords(page.words),
    sections,
    ...(await teamAndClasses(deps, gymId)),
  };
}

// ── COACHES, AND CLASSES WITH THE TIMETABLE (Q11, with Q12 joined into it; spec Part 3 §16.11) ──
//
// The worst thing here: a real person's photo or name on a website without their agreement: before the business ticks that
// they agreed, after the tick is taken off, after they leave its staff or their account goes, on another business's website,
// or on the timetable when the website does not show them. So visitors are sent a coach only while the Coaches part shows,
// the tick is on and, for a member of staff, they are still on the business's staff with an active account; a coach's photo
// is served under the same rule; and the timetable names a class's coach only from the coaches sent, by the name the business
// wrote for its website. A coach names a member of staff only of the same business, checked under its lock.

/** Whether visitors see this coach: ticked as agreed, and a linked one still on the business's staff. */
const coachShown = (c: repo.CoachRow): boolean => c.agreedAt !== null && c.onStaff;

const staffCoach = (c: repo.CoachRow): GymPageStaffCoach => ({
  id: c.id,
  staffUserId: c.staffUserId,
  name: c.name,
  role: c.role,
  words: c.words,
  agreed: c.agreedAt !== null,
  version: c.version,
  onStaff: c.onStaff,
});

/** The coaches, the staff to link them to and the next seven days of classes, as Your website reads them. */
async function teamAndClasses(
  deps: Pick<GymPageDeps, "sql" | "now">,
  gymId: string,
): Promise<{ coaches: GymPageStaffCoach[]; staff: GymPage["staff"]; timetable: StaffTimetable | null }> {
  const [coaches, staff, timetable] = await Promise.all([
    repo.coachesFor(deps.sql, gymId),
    repo.staffChoices(deps.sql, gymId),
    repo.timetableFor(deps.sql, gymId, deps.now()),
  ]);
  return { coaches: coaches.map(staffCoach), staff, timetable };
}

/** The timetable as a visitor reads it: a class's coach named only when the website shows them, by the name it shows. */
function publicTimetable(timetable: StaffTimetable, shown: readonly repo.CoachRow[]): PublicTimetable {
  const names = new Map(shown.flatMap((c) => (c.staffUserId === null ? [] : [[c.staffUserId, c.name] as const])));
  return {
    today: timetable.today,
    clockFormat: timetable.clockFormat,
    cutDays: timetable.cutDays,
    kinds: timetable.kinds,
    classes: timetable.classes.map(({ coachUserId, ...one }) => ({ ...one, coach: coachUserId === null ? null : (names.get(coachUserId) ?? null) })),
  };
}

/** The coaches as they are kept: tidied, a member of staff written in small letters, one with no name refused. */
function keptCoaches(typed: readonly GymPageCoach[]): GymPageCoach[] {
  for (const coach of typed) {
    if (coachProblem(coach) !== null) throw new OrgsError(400, "coach_needs_name", COACH_WORDS.needs_name);
  }
  return typed.map((coach) => ({ ...tidyCoach(coach), staffUserId: coach.staffUserId?.toLowerCase() ?? null }));
}

const coachesChanged = (): OrgsError => new OrgsError(409, "coaches_changed", COACH_WORDS.changed);

/** Under the business's lock: the coaches become those sent, in that order (null: as they are), each one named removed going
 *  with its photo. Refused as the sections are when they were changed somewhere else since the page was loaded: one the
 *  business has that is neither sent nor named removed, or one sent that it no longer has and that is not named added; and
 *  one sent whose version is not the one kept, so a window loaded before never writes back over a tick taken off since. A
 *  coach newly linked to a member of staff must be on its staff now; one keeping the link it had is kept, and shown only while
 *  that person is on its staff. A tick kept on the same person keeps when it was given; a tick on somebody else is given now.
 *  Answers how many were removed and ticked, and the removed photos' files. */
async function writeTeam(
  tx: TransactionSql,
  gymId: string,
  coaches: readonly GymPageCoach[] | null,
  change: { removed: readonly string[]; added: readonly string[] },
  at: Date,
): Promise<{ removed: number; agreed: number; files: string[] }> {
  if (coaches === null) return { removed: 0, agreed: 0, files: [] };
  const before = await repo.coachesFor(tx, gymId);
  const had = before.map((one) => one.id);
  const ids = coaches.map((one) => one.id);
  const gone = had.filter((id) => !ids.includes(id));
  if (gone.some((id) => !change.removed.includes(id))) throw coachesChanged();
  if (ids.some((id) => !had.includes(id) && !change.added.includes(id))) throw coachesChanged();
  const was = (id: string): repo.CoachRow | undefined => before.find((one) => one.id === id);
  if (coaches.some((one) => { const kept = was(one.id); return kept !== undefined && kept.version !== one.version; })) throw coachesChanged();
  const linked = coaches.flatMap((one) => (one.staffUserId !== null && was(one.id)?.staffUserId !== one.staffUserId ? [one.staffUserId] : []));
  const onStaff = await repo.onStaffNow(tx, gymId, linked);
  if (linked.some((userId) => !onStaff.includes(userId))) throw new OrgsError(400, "coach_not_staff", COACH_WORDS.not_staff);
  const files = await repo.deleteCoaches(tx, gymId, gone);
  // The photos left are numbered again from 0, so the next one added goes last.
  if (files.length > 0) await repo.setPhotoOrder(tx, gymId, (await repo.photosFor(tx, gymId)).map((p) => ({ id: p.id, place: p.place })));
  const writes = coaches.map((one) => {
    const kept = was(one.id);
    // Somebody typed by hand is known by the name alone: under another, the business has just said that this person agreed.
    const same = kept !== undefined && kept.staffUserId === one.staffUserId && kept.agreedAt !== null && kept.name.toLowerCase() === one.name.toLowerCase();
    const changed =
      kept !== undefined &&
      (kept.tickVoid ||
        kept.staffUserId !== one.staffUserId ||
        kept.name !== one.name ||
        kept.role !== one.role ||
        kept.words !== one.words ||
        (kept.agreedAt !== null) !== one.agreed);
    return { id: one.id, staffUserId: one.staffUserId, name: one.name, role: one.role, words: one.words, agreedAt: !one.agreed ? null : same ? kept.agreedAt : at, changed };
  });
  // An id that is another business's is never written: the whole Save is refused.
  if ((await repo.writeCoaches(tx, gymId, writes, at)) !== coaches.length) throw coachesChanged();
  return { removed: gone.length, agreed: writes.filter((one) => one.agreedAt !== null).length, files };
}

// ── THE BUSINESS'S OWN WORDS (Q9-b; spec Part 3 §16.11) ──
//
// The worst thing here: a special offer still on the website after its last day, so somebody comes in for a price the
// business no longer gives. So the public page sends the offer only through its last day in the business's own time zone
// (`offerShows`), and a Save refuses a last day already gone there. Nothing with a [blank] left from an idea is kept.

/** The items of a stored list its schema reads, up to `max`; anything else is left out. */
function readList<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, raw: unknown, max: number): T[] {
  if (!Array.isArray(raw)) return [];
  const read: T[] = [];
  for (const item of raw) {
    const one = schema.safeParse(item);
    if (one.success) read.push(one.data);
  }
  return read.slice(0, max);
}

/** The business's own words as staff and visitors read them. */
function ownWords(words: repo.OwnWordsRow): { highlights: GymPageHighlight[]; questions: GymPageQuestion[]; offer: GymPageOffer | null } {
  const offer = gymPageOfferSchema.safeParse(words.offer);
  return {
    highlights: readList(gymPageHighlightSchema, words.highlights, GYM_PAGE_MAX_HIGHLIGHTS),
    questions: readList(gymPageQuestionSchema, words.questions, GYM_PAGE_MAX_QUESTIONS),
    offer: offer.success ? offer.data : null,
  };
}

const ownWordsRefused = (problem: OwnWordsProblem): OrgsError => new OrgsError(400, problem, OWN_WORDS[problem]);

/** The highlights as they are kept: tidied, an empty one dropped, one with no title or a [blank] refused. */
function keptHighlights(typed: readonly GymPageHighlight[]): GymPageHighlight[] {
  const kept = typed.filter((h) => !emptyHighlight(h));
  for (const h of kept) {
    const problem = highlightProblem(h);
    if (problem !== null) throw ownWordsRefused(problem);
  }
  return kept.map(tidyHighlight);
}

/** The questions as they are kept: tidied, an empty one dropped, one without its question or answer, or with a [blank],
 *  refused. */
function keptQuestions(typed: readonly GymPageQuestion[]): GymPageQuestion[] {
  const kept = typed.filter((q) => !emptyQuestion(q));
  for (const q of kept) {
    const problem = questionProblem(q);
    if (problem !== null) throw ownWordsRefused(problem);
  }
  return kept.map(tidyQuestion);
}

/** The offer as it is kept, read on `today`, the business's own day: its last day from today to a year on. */
function keptOffer(typed: GymPageOffer | null, today: string): GymPageOffer | null {
  if (typed === null) return null;
  const problem = offerProblem(typed, today);
  if (problem !== null) throw ownWordsRefused(problem);
  return tidyOffer(typed);
}

// ── HOW PEOPLE REACH THE BUSINESS (Q9-a; spec Part 3 §16.11) ──
//
// The worst thing here: a visitor sent somewhere harmful by a link on the page, or a trainer's home address or own mobile
// put online by a tick nobody pressed. So a link is kept only as its service's own address (`readPageLink`), and drawn only
// while it still reads back as itself; and the address, phone and email Settings keeps reach a visitor only while the
// business's own tick shows each, WhatsApp only with the phone.

/** The links as the page shows them: one the rule no longer reads back unchanged is left out. */
const shownLinks = (links: GymPageLinks): GymPageLinks => ({
  instagram: shownPageLink("instagram", links.instagram),
  facebook: shownPageLink("facebook", links.facebook),
  tiktok: shownPageLink("tiktok", links.tiktok),
  youtube: shownPageLink("youtube", links.youtube),
  website: shownPageLink("website", links.website),
});

/** The typed links as they are kept: each its service's own address, or refused in the business's own words. */
function keptLinks(typed: TypedGymPageLinks): GymPageLinks {
  const kept: GymPageLinks = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };
  for (const link of GYM_PAGE_LINKS) {
    const read = readPageLink(link, typed[link]);
    if (!read.ok) throw new OrgsError(400, "bad_link", pageLinkWords(link, read.problem));
    kept[link] = read.url;
  }
  return kept;
}

type Details = Awaited<ReturnType<typeof repo.contactOf>>;

/** The ticks as they are kept: WhatsApp only with the phone shown, since its link carries the number. */
const keptReach = (reach: GymPageReach): GymPageReach => ({ ...reach, whatsapp: reach.whatsapp && reach.phone });

/** The ticks with what Settings holds: a tick beside an empty detail is off, so the next detail typed there is never shown
 *  by a tick pressed for an earlier one. */
const withDetails = (reach: GymPageReach, details: Details): GymPageReach => {
  const phone = reach.phone && details.phone !== null;
  return { address: reach.address && details.address !== null, phone, whatsapp: reach.whatsapp && phone, email: reach.email && details.email !== null };
};

/** A phone's number for WhatsApp's link: read with the business's country, as a member list's numbers are, and written as
 *  its digits with the country code. Null for a number that cannot be read so: it gets no WhatsApp button. */
function whatsappOf(phone: string | null, country: string | null): string | null {
  const e164 = phone === null ? null : readPhone(phone, readCountry(country)).e164;
  return e164 === null ? null : e164.slice(1);
}

/** Settings' details as Your website's boxes read them, with the number WhatsApp's button would carry. */
const staffContact = (details: Details, country: string | null): GymPageContact => ({ ...details, whatsapp: whatsappOf(details.phone, country) });

/** What a visitor reads in Get in touch: what Settings has, each only while its own tick shows it. */
function publicReach(page: repo.ShownPageRow): PublicGymReach {
  const { contact } = page;
  const reach = withDetails(page.reach, contact);
  const phone = reach.phone ? contact.phone : null;
  return {
    address: reach.address ? contact.address : null,
    phone,
    whatsapp: reach.whatsapp ? whatsappOf(phone, page.country) : null,
    email: reach.email ? contact.email : null,
  };
}

/** The page's look, colour and parts; a look or colour the lists no longer have is the first page's, and a part they no
 *  longer have, one named twice, or a section that is not one of the business's own (Q10) is left out (Q3). */
const lookOf = (
  page: { look: string; colour: string; parts: readonly string[] },
  sections: readonly Pick<GymPageSection, "id">[],
): { look: GymPageLook; colour: GymPageColour; parts: string[] } => ({
  look: gymPageLookSchema.catch(GYM_PAGE_DEFAULT_LOOK).parse(page.look),
  colour: gymPageColourSchema.catch(GYM_PAGE_DEFAULT_COLOUR).parse(page.colour),
  parts: knownParts(page.parts, sections),
});

function knownParts(stored: readonly string[], sections: readonly Pick<GymPageSection, "id">[]): string[] {
  const parts: string[] = [];
  for (const one of stored) {
    const known = isSectionPart(one) ? sections.some((section) => section.id === one) : gymPagePartSchema.safeParse(one).success;
    if (known && !parts.includes(one)) parts.push(one);
  }
  return parts;
}

/** The photos as staff see them, with each one's upload key. */
const shownPhotos = (rows: readonly repo.PhotoRow[]): GymPageStaffPhoto[] =>
  rows.map((r) => ({ id: r.id, width: r.width, height: r.height, place: r.place, small: smallOf(r), uploadKey: r.uploadKey }));
/** A photo's small copy's size (Q6), or null. */
const smallOf = (r: repo.PhotoRow): { width: number; height: number } | null => (r.small === null ? null : { width: r.small.width, height: r.small.height });
/** The photos as anybody sees them: the picture, its size and its place, nothing else. */
const publicPhotos = (rows: readonly repo.PhotoRow[]): GymPagePlacedPhoto[] =>
  rows.map((r) => ({ id: r.id, width: r.width, height: r.height, place: r.place, small: smallOf(r) }));

/** Whether visitors see a photo in this place: the top's always, a part's or a section's only while the page shows it (Q3,
 *  Q10), a coach's only while the Coaches part shows and the coach is one of `coaches`, those visitors see (Q11), and the wheel's
 *  only while the page is in a look that shows them (Q13-c, Q13-d). */
export function placeShown(place: GymPagePhotoSpot, { look, parts }: { look: GymPageLook; parts: readonly string[] }, coaches: readonly string[]): boolean {
  if (place === "main") return true;
  if (place === "wheel") return showsWheel(look);
  const coach = coachOfSpot(place);
  return coach === null ? parts.includes(place) : parts.includes("coaches") && coaches.includes(coach);
}

// ── SECTIONS OF THE BUSINESS'S OWN (Q10; spec Part 3 §16.11) ──
//
// The worst thing here: a section the business removed or hid still showing its words or photos to visitors, or one
// business's photo put in another business's section. So a Save sends every section the business keeps, and one it left out
// goes in the same transaction with its photos (their files after the commit); a hidden section is sent to nobody and its
// photos are not served; and a photo names a section only of its own business, which the database holds too.

/** The sections as they are kept: tidied, one without a title refused. */
function keptSections(typed: readonly GymPageSection[]): GymPageSection[] {
  for (const section of typed) {
    if (sectionProblem(section) !== null) throw new OrgsError(400, "section_needs_title", SECTION_WORDS.needs_title);
  }
  return typed.map(tidySection);
}

const sectionsChanged = (): OrgsError => new OrgsError(409, "sections_changed", SECTION_WORDS.changed);

/** The headline as it is kept: one line, its spaces tidied. */
const tidyHeadline = (typed: string): string => typed.replace(/\s+/g, " ").trim().slice(0, GYM_PAGE_MAX_HEADLINE_CHARS);

export async function setGymPage(
  deps: Pick<GymPageDeps, "sql" | "now" | "photos" | "log" | "pageAddress" | "onlineJoin">,
  userId: string,
  gymId: string,
  body: SetGymPageRequest,
  limit: Limit,
): Promise<GymPage | null> {
  const { org } = await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const today = dayInTz(deps.now(), org.timezone);
  // An offer whose last day has passed is refused, unless it is the one already kept, sent back unchanged: that one is left
  // as it is (read under the lock, below).
  const pastOffer = body.offer !== undefined && body.offer !== null && offerProblem(body.offer, today) === "offer_past" ? tidyOffer(body.offer) : null;
  const page: repo.PageWrite = {
    shown: body.shown,
    headline: body.headline === undefined ? null : tidyHeadline(body.headline),
    about: body.about.trim(),
    ...facilitiesFrom(body),
    look: body.look ?? null,
    colour: body.colour ?? null,
    parts: body.parts ?? null,
    reach: body.reach === undefined ? null : keptReach(body.reach),
    // Read before anything is written: a link refused leaves the whole page as it was.
    links: body.links === undefined ? null : keptLinks(body.links),
    // Likewise the business's own words (Q9-b); the offer's last day is read in the business's own time zone.
    highlights: body.highlights === undefined ? null : keptHighlights(body.highlights),
    questions: body.questions === undefined ? null : keptQuestions(body.questions),
    offer: body.offer === undefined || pastOffer !== null ? null : { set: keptOffer(body.offer, today) },
  };
  // Likewise the sections (Q10): every one the business keeps, and those it removed, which go with their photos.
  const sections = body.sections === undefined ? null : keptSections(body.sections);
  const sectionsChange = { removed: body.sectionsRemoved ?? [], added: body.sectionsAdded ?? [] };
  // And the coaches (Q11): every one the business keeps, in its order, and those it removed, which go with their photos.
  const coaches = body.coaches === undefined ? null : keptCoaches(body.coaches);
  const coachesChange = { removed: body.coachesRemoved ?? [], added: body.coachesAdded ?? [] };
  // Payment details never go on a website (Q6; Kd, 2026-12-12): any box holding one refuses the whole Save, in its own words.
  const payment = Object.values(
    websitePaymentDetails({
      headline: body.headline,
      about: body.about,
      ownFacilities: body.ownFacilities,
      highlights: body.highlights,
      questions: body.questions,
      offer: body.offer,
      sections: body.sections,
      coaches: body.coaches,
    }),
  )[0];
  if (payment !== undefined) throw new OrgsError(400, "payment_details", paymentDetailWords(payment));
  const shownMemberships = body.shownMemberships ?? null;
  const payOnline = body.payOnline ?? null;
  const saved = await deps.sql.begin(async (tx) => {
    // The gym's lock, as a Join's own check takes it: a line unticked here, Memberships hidden or the website taken offline
    // is never added to a lead after this commits.
    await lockGym(tx, gymId);
    // Save for later never takes a website offline that was published since this window read it, nor does Save changes put one
    // back that was taken offline: only a Save that says so switches it.
    if (body.shownWas === body.shown && ((await repo.pageFor(tx, gymId))?.shown ?? false) !== body.shown) {
      throw new OrgsError(409, "website_switched", body.shown ? GYM_PAGE_SWITCHED_WORDS.offline : GYM_PAGE_SWITCHED_WORDS.published);
    }
    if (pastOffer !== null) {
      const kept = (await repo.pageFor(tx, gymId))?.words.offer ?? null;
      if (kept === null || kept.title !== pastOffer.title || kept.line !== pastOffer.line || kept.ends !== pastOffer.ends) {
        throw ownWordsRefused("offer_past");
      }
    }
    // Read under the lock Settings' own Save takes: a tick beside a detail Settings has not got is kept off.
    const details = await repo.contactOf(tx, gymId);
    const own = await writeSections(tx, gymId, sections, sectionsChange, deps.now());
    const team = await writeTeam(tx, gymId, coaches, coachesChange, deps.now());
    // A section the list of parts names is one of the business's own; a section removed leaves the list too.
    let parts = page.parts;
    if (parts !== null && parts.some((part) => isSectionPart(part) && !own.ids.includes(part))) throw sectionsChanged();
    if (parts === null && own.removed > 0) parts = ((await repo.pageFor(tx, gymId))?.parts ?? []).filter((part) => !isSectionPart(part) || own.ids.includes(part));
    let membershipsChanged = 0;
    if (shownMemberships !== null) {
      // Every line named is a live one of this gym's: one archived or added elsewhere since is refused, never guessed at.
      const live = await repo.liveTypeIds(tx, gymId, shownMemberships);
      if (live.length !== shownMemberships.length) throw new OrgsError(409, "memberships_changed", GYM_PAGE_MEMBERSHIP_WORDS.changed);
      membershipsChanged = await repo.setShownOnPage(tx, gymId, shownMemberships);
    }
    const onlineChanged = payOnline === null ? 0 : await writePayOnline(tx, gymId, userId, payOnline);
    const written = await repo.writePage(tx, gymId, { ...page, parts, reach: page.reach === null ? null : withDetails(page.reach, details) }, deps.now());
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.page_changed",
      targetType: "gym",
      targetId: gymId,
      meta: {
        shown: String(page.shown),
        look: written.look,
        colour: written.colour,
        parts: written.parts.join(" "),
        ...(page.reach === null ? {} : { reach: (["address", "phone", "whatsapp", "email"] as const).filter((k) => written.reach[k]).join(" ") }),
        ...(page.links === null ? {} : { links: GYM_PAGE_LINKS.filter((link) => written.links[link] !== null).join(" ") }),
        ...(page.highlights === null ? {} : { highlights: String(page.highlights.length) }),
        ...(page.questions === null ? {} : { questions: String(page.questions.length) }),
        ...(page.offer === null ? {} : { offer: page.offer.set === null ? "none" : `ends ${page.offer.set.ends}` }),
        ...(sections === null ? {} : { sections: String(sections.length), sectionsRemoved: String(own.removed) }),
        ...(coaches === null ? {} : { coaches: String(coaches.length), coachesAgreed: String(team.agreed), coachesRemoved: String(team.removed) }),
        ...(shownMemberships === null ? {} : { memberships: String(shownMemberships.length), membershipsChanged: String(membershipsChanged) }),
        ...(payOnline === null ? {} : { payOnlineChanged: String(onlineChanged) }),
      },
    });
    return { written, details, files: [...own.files, ...team.files] };
  });
  // A removed section's photo files go after the commit, so the business's lock is not held across storage.
  await removeFiles(deps, saved.files);
  const kept = await repo.sectionsFor(deps.sql, gymId);
  return {
    shown: page.shown,
    headline: saved.written.headline,
    about: page.about,
    ownFacilities: page.ownFacilities,
    ...lookOf(saved.written, kept),
    reach: withDetails(saved.written.reach, saved.details),
    contact: staffContact(saved.details, org.country),
    links: shownLinks(saved.written.links),
    ...ownWords(saved.written.words),
    setUp: true,
    facilities: known(page.facilities),
    photos: shownPhotos(await repo.photosFor(deps.sql, gymId)),
    logo: logoOf(await repo.logoWithSmall(deps.sql, gymId)),
    slug: org.slug,
    address: deps.pageAddress(org.slug),
    takenDownAt: (await repo.takenDownAt(deps.sql, gymId))?.toISOString() ?? null,
    mayChange: true,
    memberships: await membershipChoices(deps.sql, gymId, deps.onlineJoin),
    sections: kept,
    ...(await teamAndClasses(deps, gymId)),
  };
}

/** A line visitors could pay for: neither free nor a trial. */
const payable = (line: { kind: string; priceMinor: number }): boolean => SOLD_IN_APP_KINDS.some((kind) => kind === line.kind) && line.priceMinor > 0;

/** Online payment on Your website (Q4; Kd, 2026-12-19): the lines visitors may pay for when they join from the website, the
 *  website's own setting, saved with it by whoever may save it; Sell in the app is the app's and is never changed here. Only
 *  the switches this Save changed are sent, so a page loaded before another Save never undoes it. Every line named is a live
 *  one of this business's, and one switched on has something to pay. A payment already started finishes as it began (what it
 *  buys is kept with it). Each change is in the business's history. Answers how many lines changed. */
async function writePayOnline(tx: TransactionSql, gymId: string, userId: string, change: { on: readonly string[]; off: readonly string[] }): Promise<number> {
  const lines = await repo.saleLines(tx, gymId);
  const on = new Set(change.on);
  const named = [...change.on, ...change.off];
  if (named.some((id) => !lines.some((line) => line.id === id))) throw new OrgsError(409, "memberships_changed", GYM_PAGE_MEMBERSHIP_WORDS.changed);
  if (lines.some((line) => on.has(line.id) && !payable(line))) throw new OrgsError(400, "not_payable_online", GYM_PAGE_MEMBERSHIP_WORDS.notPayable);
  const changes = lines.filter((line) => named.includes(line.id) && line.payOnline !== on.has(line.id));
  for (const line of changes) {
    await repo.setPaidOnWebsite(tx, gymId, line.id, on.has(line.id));
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.membership_type_updated",
      targetType: "gym_membership_type",
      targetId: line.id,
      meta: { before: line.name, after: line.name, paidOnWebsiteBefore: String(line.payOnline), paidOnWebsiteAfter: String(on.has(line.id)), from: "website" },
    });
  }
  return changes.length;
}

/** Under the business's lock: the sections become those sent (null: as they are), each one named removed going with its
 *  photos. The Save is refused when the sections were changed somewhere else since its page was loaded: one the business
 *  has that is neither sent nor named removed (added elsewhere: never removed unseen), or one sent that the business no
 *  longer has and that is not named added (removed elsewhere: never put back). Answers the business's section ids now, how
 *  many went, and their photos' files. */
async function writeSections(
  tx: TransactionSql,
  gymId: string,
  sections: readonly GymPageSection[] | null,
  change: { removed: readonly string[]; added: readonly string[] },
  at: Date,
): Promise<{ ids: string[]; removed: number; files: string[] }> {
  const before = (await repo.sectionsFor(tx, gymId)).map((one) => one.id);
  if (sections === null) return { ids: before, removed: 0, files: [] };
  const ids = sections.map((one) => one.id);
  const gone = before.filter((id) => !ids.includes(id));
  if (gone.some((id) => !change.removed.includes(id))) throw sectionsChanged();
  if (ids.some((id) => !before.includes(id) && !change.added.includes(id))) throw sectionsChanged();
  const files = await repo.deleteSections(tx, gymId, gone);
  // The photos left are numbered again from 0, so the next one added goes last.
  if (files.length > 0) await repo.setPhotoOrder(tx, gymId, (await repo.photosFor(tx, gymId)).map((p) => ({ id: p.id, place: p.place })));
  // An id that is another business's is never written: the whole Save is refused.
  if ((await repo.writeSections(tx, gymId, sections, at)) !== sections.length) throw sectionsChanged();
  return { ids, removed: gone.length, files };
}

// ── PHOTOS (20c-iv-b) ─────────────────────────────────────────────────────────
//
// Only the owner's `org.manage` adds, removes or moves one; staff with the Leads gate
// see them. A photo is cleaned (`photoBytes.ts`) before anything is stored: what is
// kept is the picture, never where it was taken.

export const PHOTO_PROBLEM_STATUS: Record<PhotoProblem, { code: string; message: string }> = {
  too_big: { code: "photo_too_big", message: GYM_PAGE_PHOTO_WORDS.too_big },
  not_a_photo: { code: "photo_not_a_photo", message: GYM_PAGE_PHOTO_WORDS.not_a_photo },
  damaged: { code: "photo_damaged", message: GYM_PAGE_PHOTO_WORDS.damaged },
  too_many_pixels: { code: "photo_too_large", message: GYM_PAGE_PHOTO_WORDS.too_many_pixels },
  not_solid: { code: "photo_not_solid", message: GYM_PAGE_PHOTO_WORDS.not_solid },
};

/** Removes files whose rows are gone. A file that will not go is left and said in the
 *  log: nothing points at it, so nobody can be shown it. */
async function removeFiles(deps: Pick<GymPageDeps, "photos" | "log">, keys: readonly string[]): Promise<void> {
  // A photo's or the logo's small copy goes with it (Q6), whatever its type; one that is not there is no error.
  for (const key of keys.flatMap((one) => [one, ...smallKeysOf(one)])) {
    try {
      await deps.photos.remove(key);
    } catch (err) {
      deps.log.warn({ event: "gym_page.photo_left_behind", err }, "a removed photo's file could not be deleted");
    }
  }
}

/** A small copy the browser made (Q6), cleaned as a photo is, held to its own limits, and never another picture's shape or
 *  bigger than its photo: null for none sent. */
function smallCopy(bytes: Uint8Array | null, full: { width: number; height: number }, side: number, words: Record<PhotoProblem, { code: string; message: string }>): repo.PhotoSmall & { bytes: Uint8Array } | null {
  if (bytes === null) return null;
  const read = cleanPhoto(bytes, { maxBytes: GYM_PAGE_SMALL_MAX_BYTES, maxSide: side });
  const sameShape =
    read.ok && read.width <= full.width && read.height <= full.height && Math.abs(read.width * full.height - read.height * full.width) <= 2 * Math.max(full.width, full.height);
  if (!read.ok || !sameShape) {
    const problem = words[read.ok ? "damaged" : read.problem];
    throw new OrgsError(400, problem.code, problem.message);
  }
  return { type: read.type, width: read.width, height: read.height, bytes: read.bytes };
}

export async function addPhoto(
  deps: GymPageDeps,
  userId: string,
  gymId: string,
  bytes: Uint8Array,
  smallBytes: Uint8Array | null,
  uploadKey: string,
  place: GymPagePhotoSpot,
  limit: Limit,
): Promise<GymPageStaffPhoto | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  // Sent before (its reply lost on the way back): the photo already kept, nothing more.
  const kept = await repo.photoByUploadKey(deps.sql, gymId, uploadKey);
  if (kept !== null) return shownPhotos([kept])[0] ?? null;
  const read = cleanPhoto(bytes);
  if (!read.ok) {
    const problem = PHOTO_PROBLEM_STATUS[read.problem];
    throw new OrgsError(400, problem.code, problem.message);
  }
  // A quick answer for a full place, or a section that is not the business's, before the file is written; the count under
  // the lock below is the one that decides.
  const small = smallCopy(smallBytes, read, GYM_PAGE_SMALL_SIDE, PHOTO_PROBLEM_STATUS);
  const title = await spotTitle(deps.sql, gymId, place);
  if (isFull(await repo.photosFor(deps.sql, gymId), place)) throw placeFull(place, title);
  const id = randomUUID();
  const key = photoKey(gymId, id, read.type);
  let saved: { photo: GymPageStaffPhoto; twin: boolean };
  try {
    await deps.photos.put(key, read.bytes);
    if (small !== null) await deps.photos.put(smallKeyOf(key, small.type), small.bytes);
    saved = await deps.sql.begin(async (tx) => {
      await lockGym(tx, gymId);
      // The same key sent twice at once: the second waits here and finds the first.
      const first = await repo.photoByUploadKey(tx, gymId, uploadKey);
      if (first !== null) return { photo: { id: first.id, width: first.width, height: first.height, place: first.place, small: smallOf(first), uploadKey }, twin: true };
      const named = await spotTitle(tx, gymId, place);
      const now = await repo.photosFor(tx, gymId);
      if (isFull(now, place)) throw placeFull(place, named);
      await repo.insertPhoto(
        tx,
        gymId,
        {
          id,
          storageKey: key,
          contentType: read.type,
          byteSize: read.bytes.length,
          width: read.width,
          height: read.height,
          position: now.length,
          uploadKey,
          place,
          small: small === null ? null : { type: small.type, width: small.width, height: small.height },
        },
        userId,
        deps.now(),
      );
      await insertAudit(tx, { actorUserId: userId, gymId, action: "org.page_photo_added", targetType: "gym", targetId: gymId, meta: { photo: id, place } });
      return { photo: { id, width: read.width, height: read.height, place, small: small === null ? null : { width: small.width, height: small.height }, uploadKey }, twin: false };
    });
  } catch (err) {
    await removeFiles(deps, [key]);
    throw err;
  }
  // The twin's file goes after the commit, so the gym's lock is not held across storage.
  if (saved.twin) await removeFiles(deps, [key]);
  return saved.photo;
}

/** Whether this place or section already has every photo it shows. */
const isFull = (photos: readonly repo.PhotoRow[], place: GymPagePhotoSpot): boolean => photos.filter((p) => p.place === place).length >= photosPerSpot(place);
const placeFull = (place: GymPagePhotoSpot, title: string | undefined): OrgsError => new OrgsError(409, "photos_full", photoPlaceFullWords(place, title));

/** A section's title, for the words of a full one; a place has none. A section that is not this business's own (removed,
 *  or never its) is refused. */
async function spotTitle(sql: Sql | TransactionSql, gymId: string, place: GymPagePhotoSpot): Promise<string | undefined> {
  if (isPhotoPlace(place)) return undefined;
  // A coach's photo (Q11): one of this business's coaches, named by the name it wrote.
  const coachId = coachOfSpot(place);
  if (coachId !== null) {
    const coach = (await repo.coachesFor(sql, gymId)).find((one) => one.id === coachId);
    if (coach === undefined) throw new OrgsError(404, "coach_not_found", COACH_WORDS.not_found);
    return coach.name;
  }
  const section = (await repo.sectionsFor(sql, gymId)).find((one) => one.id === place);
  if (section === undefined) throw new OrgsError(404, "section_not_found", SECTION_WORDS.not_found);
  return section.title;
}

export async function removePhoto(deps: GymPageDeps, userId: string, gymId: string, photoId: string, limit: Limit): Promise<GymPageStaffPhoto[] | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const { key, photos } = await deps.sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    const removed = await repo.deletePhoto(tx, gymId, photoId);
    if (removed === null) throw new OrgsError(404, "photo_not_found", GYM_PAGE_PHOTO_WORDS.not_found);
    const left = await repo.photosFor(tx, gymId);
    await repo.setPhotoOrder(
      tx,
      gymId,
      left.map((p) => ({ id: p.id, place: p.place })),
    );
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.page_photo_removed", targetType: "gym", targetId: gymId, meta: { photo: photoId } });
    return { key: removed, photos: left };
  });
  await removeFiles(deps, [key]);
  return shownPhotos(photos);
}

/** The page's photos in a new order and places (the request's schema holds each place to its most). The list must be
 *  exactly the photos the page has now: one added or removed elsewhere in the meantime is refused, never guessed at. */
export async function orderPhotos(
  deps: GymPageDeps,
  userId: string,
  gymId: string,
  order: readonly { id: string; place: GymPagePhotoSpot }[],
  limit: Limit,
): Promise<GymPageStaffPhoto[] | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const photos = await deps.sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    const now = await repo.photosFor(tx, gymId);
    // Every photo named, and (the request's schema refuses an id twice) no other.
    const same = now.length === order.length && now.every((p) => order.some((o) => o.id === p.id));
    if (!same) throw new OrgsError(409, "photos_changed", GYM_PAGE_PHOTO_WORDS.changed);
    // A photo moved into a section only of this business's own: one removed in the meantime, or another's, is refused.
    const named = [...new Set(order.map((o) => o.place).filter((place) => !isPhotoPlace(place) && coachOfSpot(place) === null))];
    if ((await repo.ownSectionIds(tx, gymId, named)).length !== named.length) throw new OrgsError(409, "photos_changed", GYM_PAGE_PHOTO_WORDS.changed);
    // A coach's photo stays with its coach (Q11): never moved to another coach or another part, and none moved onto a coach.
    const placeOf = new Map(now.map((p) => [p.id, p.place]));
    const moved = order.some((o) => {
      const was = placeOf.get(o.id);
      return (coachOfSpot(o.place) !== null || (was !== undefined && coachOfSpot(was) !== null)) && o.place !== was;
    });
    if (moved) throw new OrgsError(409, "photos_changed", GYM_PAGE_PHOTO_WORDS.changed);
    await repo.setPhotoOrder(tx, gymId, order);
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.page_photos_ordered", targetType: "gym", targetId: gymId, meta: {} });
    return await repo.photosFor(tx, gymId);
  });
  return shownPhotos(photos);
}

export interface PhotoFile {
  contentType: string;
  bytes: Uint8Array;
}

async function fileFor(deps: Pick<GymPageDeps, "photos">, photo: repo.PhotoRow | null): Promise<PhotoFile | null> {
  if (photo === null) return null;
  const bytes = await deps.photos.get(photo.storageKey);
  return bytes === null ? null : { contentType: photo.contentType, bytes };
}

/** A photo's small copy (Q6); the photo itself where it has none, so a page or a preview that asks for one always gets a
 *  picture. */
async function smallFileFor(deps: Pick<GymPageDeps, "photos">, photo: repo.PhotoRow): Promise<PhotoFile | null> {
  if (photo.small === null) return fileFor(deps, photo);
  const bytes = await deps.photos.get(smallKeyOf(photo.storageKey, photo.small.type));
  return bytes === null ? fileFor(deps, photo) : { contentType: photo.small.type, bytes };
}

/** A photo for staff, whether the page is on or off. */
export async function staffPhoto(deps: GymPageDeps, userId: string, gymId: string, photoId: string, limit: Limit): Promise<PhotoFile | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const file = await fileFor(deps, await repo.photoOf(deps.sql, gymId, photoId));
  if (file === null) throw new OrgsError(404, "photo_not_found", GYM_PAGE_PHOTO_WORDS.not_found);
  return file;
}

/** A photo on a page that is on: the same 404 as the page for anything else. */
export async function publicPhoto(deps: GymPageDeps, slug: string, photoId: string, small = false): Promise<PhotoFile> {
  const page = await livePage(deps.sql, slug);
  if (page === null) throw notFound();
  // A hidden part's photos are not the page's to show (Q3): the top's always is. A coach's only while visitors see them (Q11).
  const photo = await repo.photoOf(deps.sql, page.gymId, photoId);
  if (photo === null) throw notFound();
  const coach = coachOfSpot(photo.place);
  const drawn = lookOf(page, isPhotoPlace(photo.place) || coach !== null ? [] : [{ id: photo.place }]);
  const team = coach === null ? [] : (await repo.coachesFor(deps.sql, page.gymId)).filter(coachShown).map((one) => one.id);
  if (!placeShown(photo.place, drawn, team)) throw notFound();
  const file = small ? await smallFileFor(deps, photo) : await fileFor(deps, photo);
  if (file === null) throw notFound();
  return file;
}

// ── THE LOGO (Q2; spec Part 3 §16.11) ─────────────────────────────────────────
//
// One picture, through a photo's own cleaning, kept as `gyms.logo_key`. Only the owner's `org.manage` changes it; staff with
// the Leads gate see it. A new logo is written under a new key, swapped in under the gym's lock, and the old file goes after the
// commit, so two saves at once leave one logo and no file that nothing points at.

const LOGO_PROBLEM_STATUS: Record<PhotoProblem, { code: string; message: string }> = {
  too_big: { code: "photo_too_big", message: GYM_PAGE_LOGO_WORDS.too_big },
  not_a_photo: { code: "photo_not_a_photo", message: GYM_PAGE_LOGO_WORDS.not_a_photo },
  damaged: { code: "photo_damaged", message: GYM_PAGE_LOGO_WORDS.damaged },
  too_many_pixels: { code: "photo_too_large", message: GYM_PAGE_LOGO_WORDS.too_many_pixels },
  // Only a photo that is checked is asked to be solid; a logo may be see-through.
  not_solid: PHOTO_PROBLEM_STATUS.not_solid,
};

/** The logo as the page's readers see it: its id and whether it has a small copy (Q6), nothing else. */
function logoOf(logo: { key: string | null; smallType: string | null }): GymPageLogo | null {
  const read = logo.key === null ? null : readLogoKey(logo.key);
  return read === null ? null : { id: read.id, small: logo.smallType !== null };
}

export async function setLogo(
  deps: GymPageDeps,
  userId: string,
  gymId: string,
  bytes: Uint8Array,
  smallBytes: Uint8Array | null,
  limit: Limit,
): Promise<GymPageLogo | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const read = cleanPhoto(bytes);
  if (!read.ok) {
    const problem = LOGO_PROBLEM_STATUS[read.problem];
    throw new OrgsError(400, problem.code, problem.message);
  }
  const small = smallCopy(smallBytes, read, GYM_LOGO_SMALL_SIDE, LOGO_PROBLEM_STATUS);
  const id = randomUUID();
  const key = logoKey(gymId, id, read.type);
  let replaced: string | null;
  try {
    await deps.photos.put(key, read.bytes);
    if (small !== null) await deps.photos.put(smallKeyOf(key, small.type), small.bytes);
    replaced = await deps.sql.begin(async (tx) => {
      await lockGym(tx, gymId);
      const before = await repo.logoKeyOf(tx, gymId);
      await repo.setLogoKey(tx, gymId, key, small?.type ?? null);
      // A first logo is added; one in place of another is changed.
      const action = before === null ? "org.page_logo_added" : "org.page_logo_changed";
      await insertAudit(tx, { actorUserId: userId, gymId, action, targetType: "gym", targetId: gymId, meta: { logo: id } });
      return before;
    });
  } catch (err) {
    await removeFiles(deps, [key]);
    throw err;
  }
  if (replaced !== null) await removeFiles(deps, [replaced]);
  return { id, small: small !== null };
}

/** No logo: the page shows the business's name alone. Removing a logo already gone is what was asked, and changes nothing. */
export async function removeLogo(deps: GymPageDeps, userId: string, gymId: string, limit: Limit): Promise<"removed" | null> {
  await requireWritablePrivilege(deps, gymId, userId, "org.manage");
  if (!(await limit())) return null;
  const removed = await deps.sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    const before = await repo.logoKeyOf(tx, gymId);
    if (before === null) return null;
    await repo.setLogoKey(tx, gymId, null, null);
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.page_logo_removed", targetType: "gym", targetId: gymId, meta: {} });
    return before;
  });
  if (removed !== null) await removeFiles(deps, [removed]);
  return "removed";
}

/** The logo's file while it is this gym's logo under that id; null otherwise. */
export async function logoFile(deps: Pick<GymPageDeps, "photos">, key: string | null, logoId: string): Promise<PhotoFile | null> {
  const read = key === null ? null : readLogoKey(key);
  if (key === null || read === null || read.id !== logoId.toLowerCase()) return null;
  const bytes = await deps.photos.get(key);
  return bytes === null ? null : { contentType: read.contentType, bytes };
}

/** The logo's small copy (Q6) while it is this gym's logo under that id; the logo itself where it has none. */
export async function smallLogoFile(deps: Pick<GymPageDeps, "photos">, key: string | null, smallType: GymPagePhotoType | null, logoId: string): Promise<PhotoFile | null> {
  const whole = await logoFile(deps, key, logoId);
  if (whole === null || key === null || smallType === null) return whole;
  const bytes = await deps.photos.get(smallKeyOf(key, smallType));
  return bytes === null ? whole : { contentType: smallType, bytes };
}

/** The logo for staff, whether the page is on or off. */
export async function staffLogo(deps: GymPageDeps, userId: string, gymId: string, logoId: string, limit: Limit): Promise<PhotoFile | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const file = await logoFile(deps, await repo.logoKeyOf(deps.sql, gymId), logoId);
  if (file === null) throw new OrgsError(404, "logo_not_found", GYM_PAGE_LOGO_WORDS.not_found);
  return file;
}

/** The logo on a page that is on: the same 404 as the page for anything else. */
export async function publicLogo(deps: GymPageDeps, slug: string, logoId: string, small = false): Promise<PhotoFile> {
  const page = await livePage(deps.sql, slug);
  if (page === null) throw notFound();
  const file = small ? await smallLogoFile(deps, page.logoKey, page.logoSmallType, logoId) : await logoFile(deps, page.logoKey, logoId);
  if (file === null) throw notFound();
  return file;
}

/** A page switched on, of an open gym on a trial or a paid plan; null otherwise. */
export async function livePage(sql: Sql, slug: string): Promise<repo.ShownPageRow | null> {
  const page = await repo.shownPageBySlug(sql, slug);
  if (page === null || !(await gymHasLivePlan(sql, page.gymId))) return null;
  return page;
}

export async function publicPage(deps: Pick<GymPageDeps, "sql" | "robotCheck" | "now" | "onlineJoin">, slug: string): Promise<PublicGymPage> {
  const page = await livePage(deps.sql, slug);
  if (page === null) throw notFound();
  const hours = await getGymHours(deps.sql, page.gymId);
  if (hours === null) throw notFound();
  const gymHours = toGymHours(hours);
  const today = dayInTz(deps.now(), page.timezone);
  // A part the business hid is not sent at all, with its photos, not only left out of the drawing (Q3). The main photo
  // is the top's, so it always stays; the opening hours give the top its "Open today" line.
  const sections = await repo.sectionsFor(deps.sql, page.gymId);
  const { look, colour, parts } = lookOf(page, sections);
  const showing = (part: GymPagePart): boolean => parts.includes(part);
  const photos = publicPhotos(await repo.photosFor(deps.sql, page.gymId));
  const words = ownWords(page.words);
  // The coaches visitors see (Q11): none while the part is hidden; else those ticked as agreed and still on the staff.
  const team = showing("coaches") ? (await repo.coachesFor(deps.sql, page.gymId)).filter(coachShown) : [];
  const timetable = showing("classes") ? await repo.timetableFor(deps.sql, page.gymId, deps.now()) : null;
  return {
    name: page.name,
    city: page.city,
    country: page.country,
    orgType: orgTypeSchema.parse(page.orgType),
    headline: page.headline,
    about: showing("about") ? page.about : "",
    facilities: showing("facilities") ? known(page.facilities) : [],
    ownFacilities: showing("facilities") ? page.ownFacilities : [],
    photos: photos.filter((photo) => placeShown(photo.place, { look, parts }, team.map((one) => one.id))),
    logo: logoOf({ key: page.logoKey, smallType: page.logoSmallType }),
    // The week as the gym's members see it; the week a gym open all day keeps
    // aside for later is the console's alone.
    // Only today's closure: the notes further ahead were written for members.
    hours: { ...gymHours, savedWeek: [], closures: gymHours.closures.filter((closure) => closure.day === today) },
    robotCheckKey: deps.robotCheck.siteKey,
    memberships: showing("memberships") ? await pageMemberships(deps.sql, page.gymId, deps.onlineJoin) : [],
    look,
    colour,
    parts,
    reach: publicReach(page),
    links: shownLinks(page.links),
    highlights: showing("highlights") ? words.highlights : [],
    questions: showing("faq") ? words.questions : [],
    // Through its last day in the business's own time zone, never after (Q9-b).
    offer: offerShows(words.offer, today) ? words.offer : null,
    // A section hidden is not sent, words or photos (Q10).
    sections: sections.filter((section) => parts.includes(section.id)),
    coaches: team.map((one): PublicGymCoach => ({ id: one.id, name: one.name, role: one.role, words: one.words })),
    timetable: timetable === null ? null : publicTimetable(timetable, team),
  };
}

/** The member list's own rules for a name, email and phone, answered in the words a
 *  person filling the form reads. */
function visitorContact(
  body: Pick<GymEnquiryRequest, "fullName" | "email" | "phone">,
  country: string | null,
): { fullName: string; email: string | null; phone: string | null } {
  try {
    return cleanContact({ fullName: body.fullName, email: body.email ?? null, phone: body.phone ?? null }, country);
  } catch (err) {
    if (!(err instanceof OrgsError)) throw err;
    const words: Record<string, string> = {
      needs_name: ENQUIRY_WORDS.needs_name,
      needs_contact: ENQUIRY_WORDS.needs_contact,
      bad_email: ENQUIRY_WORDS.bad_email,
      bad_phone: ENQUIRY_WORDS.bad_phone,
      card_number: ENQUIRY_WORDS.card_number,
    };
    throw new OrgsError(400, err.code, words[err.code] ?? ENQUIRY_WORDS.needs_contact);
  }
}

/** Where a message from a form goes: the gym, and, from a member's invite link, that member
 *  (20e-ii-a). The invite's form says "A friend" itself. */
export interface EnquiryTarget {
  gymId: string;
  country: string | null;
  timezone: string;
  referrerId: string | null;
}

/** What either form sends: the page's form, or the invite page's, which has no source. */
type EnquiryBody = Omit<GymEnquiryRequest, "source"> & { source?: GymEnquiryRequest["source"] };

export interface EnquiryLimits {
  robotRoom: Limit;
  robotFailed: () => Promise<void>;
  address: Limit;
  page: () => Promise<boolean>;
}

/** A message from the gym's own page: to the gym whose page is at `slug`, while it is on. */
export async function sendEnquiry(deps: GymPageDeps, slug: string, body: GymEnquiryRequest, limits: EnquiryLimits): Promise<"received" | null> {
  return await takeEnquiry(deps, body, limits, async () => {
    const page = await livePage(deps.sql, slug);
    return page === null ? null : { gymId: page.gymId, country: page.country, timezone: page.timezone, referrerId: null };
  });
}

/** A message from a form. A lead with its email (else its phone) keeps it, and is
 *  left exactly as staff keep it: a stranger can type anybody's email, so the form never
 *  changes a lead's name, contact, status, "Happy to hear from us" or who invited them —
 *  the person's tick is kept on the message, for staff to act on. Nobody else is a lead
 *  yet: they become one, New, as the form's own, ticked by their own tick, and marked with
 *  the member whose link they came by while that member still is one and the gym's offer
 *  is still on, unless it is the member's own email or phone. Answered `received` in every
 *  case, and a full gym refuses everybody alike, so the reply never says who a gym has.
 *
 *  Order: this address's failed robot checks at this page (too many, and it is refused
 *  before the check is asked again), the hidden field, the robot check (a failure counted
 *  apart), then the address's allowance and the page's own, the write. Only a send that
 *  passed the robot check spends either allowance, so robots cannot use them up for the
 *  people who come after them (the security pass over 20c, 2026-09-30). */
export async function takeEnquiry(
  deps: GymPageDeps,
  body: EnquiryBody,
  limits: EnquiryLimits,
  find: () => Promise<EnquiryTarget | null>,
): Promise<"received" | null> {
  if (!(await limits.robotRoom())) return null;
  // The field no person sees: filled, it was a robot, and nothing is kept.
  if ((body.trap ?? "").trim() !== "") {
    await limits.robotFailed();
    return "received";
  }
  const checked = await deps.robotCheck.verify(body.robotToken, "enquiry");
  if (checked === "unavailable") throw new OrgsError(503, "robot_check_unavailable", ENQUIRY_WORDS.robot_unavailable);
  if (checked === "failed") {
    await limits.robotFailed();
    throw new OrgsError(400, "robot_check_failed", ENQUIRY_WORDS.robot);
  }
  if (!(await limits.address())) return null;

  const target = await find();
  if (target === null) throw notFound();
  const contact = visitorContact(body, target.country);
  const message = (body.message ?? "").trim();
  if (holdsCard(message)) throw new OrgsError(400, "card_number", ENQUIRY_WORDS.card_number);
  const mayEmail = body.mayEmail === true;
  if (mayEmail && contact.email === null) throw new OrgsError(400, "needs_email", ENQUIRY_WORDS.needs_email);
  // Join (Q1): the business's invitation to the app goes to an address, and the line must still be on the page. Checked
  // before the page's allowance is spent, and again under the gym's lock below.
  const ask = body.ask ?? null;
  if (ask !== null && contact.email === null) throw new OrgsError(400, "join_needs_email", ENQUIRY_WORDS.join_needs_email);
  if (ask !== null) await askedLine(deps.sql, target.gymId, ask);
  if (!(await limits.page())) throw new OrgsError(429, "page_busy", ENQUIRY_WORDS.page_busy);
  const source = target.referrerId === null ? (body.source ?? null) : "friend";
  const at = deps.now();

  await deps.sql.begin(async (tx) => {
    await lockGym(tx, target.gymId);
    // Before anybody is looked up: a full gym answers everybody the same. The form has a
    // ceiling of its own, far under the gym's, so a flood of it can never leave staff
    // unable to add a walk-in (the security pass over 20c, 2026-09-30).
    if (
      (await leadsRepo.countLeads(tx, target.gymId)) >= LEADS_MAX_PER_GYM ||
      (await leadsRepo.countPageNewLeads(tx, target.gymId)) >= PAGE_NEW_LEADS_MAX
    ) {
      throw new OrgsError(409, "enquiries_full", ENQUIRY_WORDS.full);
    }
    const asked = ask === null ? null : await askedLine(tx, target.gymId, ask);
    const lead = await leadsRepo.lockLeadForContact(tx, target.gymId, contact);
    let leadId: string;
    let referred = false;
    if (lead !== null) {
      leadId = lead.id;
    } else {
      const referredBy = target.referrerId === null ? null : await inviter(tx, target.gymId, target.referrerId, contact);
      referred = referredBy !== null;
      const okAt = mayEmail ? at : null;
      const inserted = await leadsRepo.insertLead(
        tx,
        target.gymId,
        {
          ...contact,
          source: source ?? "other",
          notes: "",
          emailOkAt: okAt,
          ...followUpValues({ status: "new", emailOkAt: okAt, sent: 0, lastAt: null }, target.timezone),
        },
        null,
        deps.addressKey,
        at,
        true,
        referredBy,
      );
      leadId = inserted.id;
    }
    // A Join or trial sent from the website is an asked to join, from where the website was opened (Q5): each person once on
    // the business's day, however often they send it. The invite page's form carries no Join.
    const askedBefore = asked !== null && lead !== null && (await leadsRepo.askedOnDay(tx, target.gymId, leadId, target.timezone, at));
    await leadsRepo.addEnquiry(tx, target.gymId, leadId, { ...contact, source, message, mayEmail, ask: asked }, at, GYM_ENQUIRIES_KEPT_PER_LEAD);
    if (asked !== null && !askedBefore && target.referrerId === null) await countAsked(tx, target.gymId, target.timezone, body.from, at);
    await insertAudit(tx, {
      actorUserId: null,
      gymId: target.gymId,
      action: "org.lead_enquiry",
      targetType: "lead",
      targetId: leadId,
      meta: {
        lead: lead === null ? "new" : "existing",
        mayEmail: String(mayEmail),
        ...(target.referrerId === null ? {} : { invited: String(referred) }),
        ...(asked === null ? {} : { ask: asked.kind }),
      },
    });
  });
  return "received";
}

/** The member a new lead is marked as invited by: the link's member while they still are
 *  one and the offer is still on, and never for their own email or phone. */
async function inviter(
  tx: Parameters<typeof referralsRepo.referrerNow>[0],
  gymId: string,
  referrerId: string,
  contact: { email: string | null; phone: string | null },
): Promise<string | null> {
  const now = await referralsRepo.referrerNow(tx, gymId, referrerId);
  if (now === null) return null;
  // An address with a "+tag" is the same mailbox: maya+gym@ is maya@ (round one, L1). A
  // backstop, not the gate: the member's gift still waits for a second person to join and pay.
  const sameEmail = contact.email !== null && now.email !== null && mailbox(contact.email) === mailbox(now.email);
  const samePhone = contact.phone !== null && now.statedPhone !== null && contact.phone === now.statedPhone;
  return sameEmail || samePhone ? null : referrerId;
}

/** An address as one mailbox: lower case, without a "+tag" before the "@". */
function mailbox(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return email.toLowerCase();
  const local = email.slice(0, at).split("+")[0] ?? "";
  return `${local}${email.slice(at)}`.toLowerCase();
}
