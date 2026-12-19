// A gym's own page in the database (ROADMAP 20c-iv-a). Every statement names its gym;
// the public reader finds it by the slug in the page's address.
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import {
  GYM_PAGE_PHOTO_TYPES,
  GYM_PAGE_STAFF_LISTED,
  GYM_PAGE_TIMETABLE_DAYS,
  GYM_PAGE_TIMETABLE_DAY_MAX,
  coachOfSpot,
  coachSpot,
  gymPagePhotoPlaceSchema,
  isPhotoPlace,
  type GymPageClassKind,
  type GymPageStaffChoice,
  type StaffTimetable,
  type GymPageHighlight,
  type GymPageLinks,
  type GymPageOffer,
  type GymPagePhotoSpot,
  type GymPagePhotoType,
  type GymPageQuestion,
  type GymPageReach,
  type GymPageSection,
} from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

export interface PageRow {
  shown: boolean;
  /** The big line at the top (Q3). */
  headline: string;
  about: string;
  /** As stored; the service keeps only the facilities it knows. */
  facilities: string[];
  /** The gym's own, in the order it added them. */
  ownFacilities: string[];
  /** The page's look and colour as stored (Q3); the service keeps only the ones it knows. */
  look: string;
  colour: string;
  /** The parts the page shows, in its order, as stored (Q3). */
  parts: string[];
  /** Which of the address, phone, WhatsApp and email Settings keeps the page shows (Q9-a). */
  reach: GymPageReach;
  /** Its links as stored (Q9-a); the service draws only those the rule reads back unchanged. */
  links: GymPageLinks;
  /** Why choose us, the questions and answers and the special offer as stored (Q9-b); the service keeps only what its
   *  schemas read. */
  words: OwnWordsRow;
}

/** The business's own words as stored (Q9-b). */
export interface OwnWordsRow {
  highlights: unknown;
  questions: unknown;
  offer: GymPageOffer | null;
}

/** The columns the business's own words are read from (Q9-b): the offer's last day as its ISO day. */
type WordsDbRow = { highlights: unknown; questions: unknown; offer_title: string | null; offer_line: string; offer_ends: string | null };
const wordsOf = (r: WordsDbRow): OwnWordsRow => ({
  highlights: r.highlights,
  questions: r.questions,
  offer: r.offer_title === null || r.offer_ends === null ? null : { title: r.offer_title, line: r.offer_line, ends: r.offer_ends },
});
const NO_WORDS: OwnWordsRow = { highlights: [], questions: [], offer: null };

/** The columns a page's ticks and links are read from (Q9-a). */
type ReachDbRow = {
  show_address: boolean;
  show_phone: boolean;
  phone_whatsapp: boolean;
  show_email: boolean;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  youtube: string | null;
  website: string | null;
};
const reachOf = (r: ReachDbRow): GymPageReach => ({ address: r.show_address, phone: r.show_phone, whatsapp: r.phone_whatsapp, email: r.show_email });
const linksOf = (r: ReachDbRow): GymPageLinks => ({ instagram: r.instagram, facebook: r.facebook, tiktok: r.tiktok, youtube: r.youtube, website: r.website });

export const EMPTY_PAGE: PageRow = {
  shown: false,
  headline: "",
  about: "",
  facilities: [],
  ownFacilities: [],
  look: "clean",
  colour: "orange",
  parts: ["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"],
  reach: { address: false, phone: false, whatsapp: false, email: false },
  links: { instagram: null, facebook: null, tiktok: null, youtube: null, website: null },
  words: NO_WORDS,
};

/** The gym's page, or null when it has never been saved. */
export async function pageFor(sql: SqlOrTx, gymId: string): Promise<PageRow | null> {
  const rows = await sql<
    ({ shown: boolean; headline: string; about: string; facilities: string[]; own_facilities: string[]; look: string; colour: string; parts: string[] } & ReachDbRow &
      WordsDbRow)[]
  >`SELECT shown, headline, about, facilities, own_facilities, look, colour, parts,
           show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website,
           highlights, questions, offer_title, offer_line, offer_ends::text AS offer_ends
    FROM gym_pages WHERE gym_id = ${gymId}`;
  const row = rows[0];
  return row === undefined
    ? null
    : {
        shown: row.shown,
        headline: row.headline,
        about: row.about,
        facilities: row.facilities,
        ownFacilities: row.own_facilities,
        look: row.look,
        colour: row.colour,
        parts: row.parts,
        reach: reachOf(row),
        links: linksOf(row),
        words: wordsOf(row),
      };
}

/** What Save writes: a headline, look, colour, list of parts, set of ticks or set of links of null stays as it is (a new
 *  page's: the column's own); so do the highlights and questions of null, and an offer of null (`{ set: null }` takes it
 *  away). */
export type PageWrite = Omit<PageRow, "headline" | "look" | "colour" | "parts" | "reach" | "links" | "words"> & {
  headline: string | null;
  look: string | null;
  colour: string | null;
  parts: string[] | null;
  reach: GymPageReach | null;
  links: GymPageLinks | null;
  highlights: GymPageHighlight[] | null;
  questions: GymPageQuestion[] | null;
  offer: { set: GymPageOffer | null } | null;
};

export interface WrittenPage {
  headline: string;
  look: string;
  colour: string;
  parts: string[];
  reach: GymPageReach;
  links: GymPageLinks;
  words: OwnWordsRow;
}

/** Writes the page and answers its headline, look, colour, parts, ticks, links and own words as they now are. */
export async function writePage(tx: TransactionSql, gymId: string, page: PageWrite, at: Date): Promise<WrittenPage> {
  const r = page.reach;
  const l = page.links;
  const highlights = page.highlights === null ? null : tx.json(page.highlights);
  const questions = page.questions === null ? null : tx.json(page.questions);
  const offer = page.offer?.set ?? null;
  const rows = await tx<({ headline: string; look: string; colour: string; parts: string[] } & ReachDbRow & WordsDbRow)[]>`
    INSERT INTO gym_pages (gym_id, shown, headline, about, facilities, own_facilities, look, colour, parts,
                           show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website,
                           highlights, questions, offer_title, offer_line, offer_ends, updated_at)
    VALUES (${gymId}, ${page.shown}, COALESCE(${page.headline}::text, ''), ${page.about}, ${page.facilities}::text[], ${page.ownFacilities}::text[],
            COALESCE(${page.look}::text, 'clean'), COALESCE(${page.colour}::text, 'orange'),
            COALESCE(${page.parts}::text[], '{about,highlights,memberships,classes,facilities,coaches,faq,hours}'::text[]),
            ${r?.address ?? false}, ${r?.phone ?? false}, ${r?.whatsapp ?? false}, ${r?.email ?? false},
            ${l?.instagram ?? null}, ${l?.facebook ?? null}, ${l?.tiktok ?? null}, ${l?.youtube ?? null}, ${l?.website ?? null},
            COALESCE(${highlights}::jsonb, '[]'::jsonb), COALESCE(${questions}::jsonb, '[]'::jsonb),
            ${offer?.title ?? null}, ${offer?.line ?? ""}, ${offer?.ends ?? null}::date, ${at})
    ON CONFLICT (gym_id) DO UPDATE
    SET shown = EXCLUDED.shown, about = EXCLUDED.about, facilities = EXCLUDED.facilities,
        own_facilities = EXCLUDED.own_facilities, headline = COALESCE(${page.headline}::text, gym_pages.headline),
        look = COALESCE(${page.look}::text, gym_pages.look), colour = COALESCE(${page.colour}::text, gym_pages.colour),
        parts = COALESCE(${page.parts}::text[], gym_pages.parts),
        show_address = CASE WHEN ${r !== null} THEN EXCLUDED.show_address ELSE gym_pages.show_address END,
        show_phone = CASE WHEN ${r !== null} THEN EXCLUDED.show_phone ELSE gym_pages.show_phone END,
        phone_whatsapp = CASE WHEN ${r !== null} THEN EXCLUDED.phone_whatsapp ELSE gym_pages.phone_whatsapp END,
        show_email = CASE WHEN ${r !== null} THEN EXCLUDED.show_email ELSE gym_pages.show_email END,
        instagram = CASE WHEN ${l !== null} THEN EXCLUDED.instagram ELSE gym_pages.instagram END,
        facebook = CASE WHEN ${l !== null} THEN EXCLUDED.facebook ELSE gym_pages.facebook END,
        tiktok = CASE WHEN ${l !== null} THEN EXCLUDED.tiktok ELSE gym_pages.tiktok END,
        youtube = CASE WHEN ${l !== null} THEN EXCLUDED.youtube ELSE gym_pages.youtube END,
        website = CASE WHEN ${l !== null} THEN EXCLUDED.website ELSE gym_pages.website END,
        highlights = COALESCE(${highlights}::jsonb, gym_pages.highlights),
        questions = COALESCE(${questions}::jsonb, gym_pages.questions),
        offer_title = CASE WHEN ${page.offer !== null} THEN EXCLUDED.offer_title ELSE gym_pages.offer_title END,
        offer_line = CASE WHEN ${page.offer !== null} THEN EXCLUDED.offer_line ELSE gym_pages.offer_line END,
        offer_ends = CASE WHEN ${page.offer !== null} THEN EXCLUDED.offer_ends ELSE gym_pages.offer_ends END,
        updated_at = EXCLUDED.updated_at
    RETURNING headline, look, colour, parts, show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website,
              highlights, questions, offer_title, offer_line, offer_ends::text AS offer_ends`;
  const row = rows[0];
  if (row === undefined) throw new Error("gym_pages: the write answered no row");
  return { headline: row.headline, look: row.look, colour: row.colour, parts: row.parts, reach: reachOf(row), links: linksOf(row), words: wordsOf(row) };
}

/** The business's address, phone and email as Settings keeps them (Q9-a). */
/** A detail emptied in Settings, or typed there into an empty box, comes off the website: its tick goes with it, and
 *  WhatsApp with the phone. So a detail typed in Settings later is shown only once its own tick is pressed. Under the gym's
 *  lock, which the website's own Save takes too. */
export async function untickNewDetails(tx: TransactionSql, gymId: string, fresh: { address: boolean; phone: boolean; email: boolean }): Promise<void> {
  if (!fresh.address && !fresh.phone && !fresh.email) return;
  await tx`
    UPDATE gym_pages SET
      show_address = show_address AND NOT ${fresh.address},
      show_phone = show_phone AND NOT ${fresh.phone},
      phone_whatsapp = phone_whatsapp AND NOT ${fresh.phone},
      show_email = show_email AND NOT ${fresh.email}
    WHERE gym_id = ${gymId}`;
}

export async function contactOf(sql: SqlOrTx, gymId: string): Promise<{ address: string | null; phone: string | null; email: string | null }> {
  const rows = await sql<{ postal_address: string | null; contact_phone: string | null; contact_email: string | null }[]>`
    SELECT postal_address, contact_phone, contact_email FROM gyms WHERE id = ${gymId}`;
  const row = rows[0];
  return { address: row?.postal_address ?? null, phone: row?.contact_phone ?? null, email: row?.contact_email ?? null };
}

// ── PHOTOS (20c-iv-b) ─────────────────────────────────────────────────────────

export interface PhotoRow {
  id: string;
  storageKey: string;
  contentType: string;
  width: number;
  height: number;
  uploadKey: string;
  /** Its place, the id of the business's own section it is in (Q10), or its coach's spot, `coach:{id}` (Q11). */
  place: GymPagePhotoSpot;
  /** Its small copy, made by the browser (Q6): its type and size; null for none. Its file is `smallKeyOf(storageKey, type)`. */
  small: PhotoSmall | null;
}

/** A photo's or the logo's small copy (Q6). */
export interface PhotoSmall {
  type: GymPagePhotoType;
  width: number;
  height: number;
}

type PhotoDbRow = {
  id: string;
  storage_key: string;
  content_type: string;
  width: number;
  height: number;
  upload_key: string;
  place: string;
  section_id: string | null;
  coach_id: string | null;
  small_type: string | null;
  small_width: number | null;
  small_height: number | null;
};
/** A type the columns' own check holds to the list. */
const photoTypeOf = (type: string): GymPagePhotoType => z.enum(GYM_PAGE_PHOTO_TYPES).parse(type);
const photoRow = (r: PhotoDbRow): PhotoRow => ({
  id: r.id,
  storageKey: r.storage_key,
  contentType: r.content_type,
  width: r.width,
  height: r.height,
  uploadKey: r.upload_key,
  // The column's own check holds it to the list, a section's photo ('own') to its section and a coach's ('coach') to its coach.
  place: r.coach_id !== null ? coachSpot(r.coach_id) : (r.section_id ?? gymPagePhotoPlaceSchema.parse(r.place)),
  small: r.small_type === null || r.small_width === null || r.small_height === null ? null : { type: photoTypeOf(r.small_type), width: r.small_width, height: r.small_height },
});

/** A place, section or coach as the photo's three columns keep it: a section's photo is in the place 'own', with its section; a
 *  coach's in the place 'coach', with its coach. */
function columnsOf(spot: GymPagePhotoSpot): { place: string; sectionId: string | null; coachId: string | null } {
  if (isPhotoPlace(spot)) return { place: spot, sectionId: null, coachId: null };
  const coach = coachOfSpot(spot);
  return coach === null ? { place: "own", sectionId: spot, coachId: null } : { place: "coach", sectionId: null, coachId: coach };
}

/** A gym's photos in the page's order. */
export async function photosFor(sql: SqlOrTx, gymId: string): Promise<PhotoRow[]> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, section_id, coach_id, small_type, small_width, small_height
    FROM gym_page_photos WHERE gym_id = ${gymId}
    ORDER BY position`;
  return rows.map(photoRow);
}

/** One of this gym's photos, or null — never another gym's. */
export async function photoOf(sql: SqlOrTx, gymId: string, photoId: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, section_id, coach_id, small_type, small_width, small_height
    FROM gym_page_photos WHERE gym_id = ${gymId} AND id = ${photoId}`;
  const r = rows[0];
  return r === undefined ? null : photoRow(r);
}

/** The photo this gym already keeps under the browser's key, or null. */
export async function photoByUploadKey(sql: SqlOrTx, gymId: string, uploadKey: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, section_id, coach_id, small_type, small_width, small_height
    FROM gym_page_photos WHERE gym_id = ${gymId} AND upload_key = ${uploadKey}`;
  const r = rows[0];
  return r === undefined ? null : photoRow(r);
}

export async function insertPhoto(
  tx: TransactionSql,
  gymId: string,
  photo: {
    id: string;
    storageKey: string;
    contentType: string;
    byteSize: number;
    width: number;
    height: number;
    position: number;
    uploadKey: string;
    place: GymPagePhotoSpot;
    small: PhotoSmall | null;
  },
  addedBy: string,
  at: Date,
): Promise<void> {
  const { place, sectionId, coachId } = columnsOf(photo.place);
  await tx`
    INSERT INTO gym_page_photos (id, gym_id, storage_key, content_type, byte_size, width, height, position, upload_key, place, section_id, coach_id,
                                 small_type, small_width, small_height, added_by, created_at)
    VALUES (${photo.id}, ${gymId}, ${photo.storageKey}, ${photo.contentType}, ${photo.byteSize},
            ${photo.width}, ${photo.height}, ${photo.position}, ${photo.uploadKey}, ${place}, ${sectionId}, ${coachId},
            ${photo.small?.type ?? null}, ${photo.small?.width ?? null}, ${photo.small?.height ?? null}, ${addedBy}, ${at})`;
}

/** Deletes one of this gym's photos; its store key, or null when it had none. */
export async function deletePhoto(tx: TransactionSql, gymId: string, photoId: string): Promise<string | null> {
  const rows = await tx<{ storage_key: string }[]>`
    DELETE FROM gym_page_photos WHERE gym_id = ${gymId} AND id = ${photoId} RETURNING storage_key`;
  return rows[0]?.storage_key ?? null;
}

/** Numbers this gym's photos 0, 1, 2… in the order given, which is every photo it has, each in the place given. The
 *  position rule is checked at commit, so two photos can swap places; the top's photo moves in last, after the one it
 *  replaces has moved out, since that rule is checked at once. */
export async function setPhotoOrder(tx: TransactionSql, gymId: string, photos: readonly { id: string; place: GymPagePhotoSpot }[]): Promise<void> {
  const ids = photos.map((p) => p.id);
  const columns = photos.map((p) => columnsOf(p.place));
  const places = columns.map((c) => c.place);
  // A section's or a coach's id as text, '' for none (an array of uuids with gaps in it is sent as text).
  const sections = columns.map((c) => c.sectionId ?? "");
  const coaches = columns.map((c) => c.coachId ?? "");
  const positions = photos.map((_, i) => i);
  for (const toMain of [false, true]) {
    await tx`
      UPDATE gym_page_photos p SET position = o.position, place = o.place, section_id = NULLIF(o.section, '')::uuid, coach_id = NULLIF(o.coach, '')::uuid
      FROM unnest(${ids}::uuid[], ${places}::text[], ${sections}::text[], ${coaches}::text[], ${positions}::int[]) AS o(id, place, section, coach, position)
      WHERE p.gym_id = ${gymId} AND p.id = o.id AND (o.place = 'main') = ${toMain}`;
  }
}

// ── SECTIONS OF THE BUSINESS'S OWN (Q10) ──

/** The business's own sections, oldest first; the page's list of parts says which are shown, and where. */
export async function sectionsFor(sql: SqlOrTx, gymId: string): Promise<GymPageSection[]> {
  const rows = await sql<GymPageSection[]>`
    SELECT id, title, words FROM gym_page_sections WHERE gym_id = ${gymId} ORDER BY created_at, id`;
  return rows.map((r) => ({ id: r.id, title: r.title, words: r.words }));
}

/** Writes these sections of this business, new ones in the order given, and answers how many were written: one whose id
 *  is already another business's is never touched, and not counted. */
export async function writeSections(tx: TransactionSql, gymId: string, sections: readonly GymPageSection[], at: Date): Promise<number> {
  if (sections.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO gym_page_sections (id, gym_id, title, words, created_at, updated_at)
    SELECT s.id, ${gymId}, s.title, s.words, ${at}::timestamptz + s.n * interval '1 microsecond', ${at}
    FROM unnest(${sections.map((one) => one.id)}::uuid[], ${sections.map((one) => one.title)}::text[], ${sections.map((one) => one.words)}::text[])
      WITH ORDINALITY AS s(id, title, words, n)
    ORDER BY s.n
    ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, words = EXCLUDED.words, updated_at = EXCLUDED.updated_at
      WHERE gym_page_sections.gym_id = EXCLUDED.gym_id
    RETURNING id`;
  return rows.length;
}

/** Of these ids, the ones that are this business's sections. */
export async function ownSectionIds(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string }[]>`SELECT id FROM gym_page_sections WHERE gym_id = ${gymId} AND id = ANY(${[...ids]}::uuid[])`;
  return rows.map((r) => r.id);
}

/** Deletes these sections of this business with their photos, and answers the photos' store keys, for their files to go
 *  after the commit. */
export async function deleteSections(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const photos = await tx<{ storage_key: string }[]>`
    DELETE FROM gym_page_photos WHERE gym_id = ${gymId} AND section_id = ANY(${[...ids]}::uuid[]) RETURNING storage_key`;
  await tx`DELETE FROM gym_page_sections WHERE gym_id = ${gymId} AND id = ANY(${[...ids]}::uuid[])`;
  return photos.map((r) => r.storage_key);
}

// ── COACHES (Q11) ──

export interface CoachRow {
  id: string;
  staffUserId: string | null;
  name: string;
  role: string;
  words: string;
  /** When the business ticked that they agreed to be on its website; null: not agreed, and shown to nobody. For a member of
   *  staff, a tick given before they left and were taken on again is read as null: it was not given in this membership. */
  agreedAt: Date | null;
  /** What staff read and a Save sends back: twice the version kept, less one while the tick stands, so a tick made void by
   *  a new staff membership reads as a change too, and a window loaded before it is refused. A Save over a void tick counts the
   *  kept version up, so this only ever grows. */
  version: number;
  /** The tick is there but was given before they left the staff and were taken on again: it does not count. */
  tickVoid: boolean;
  /** False for one linked to somebody no longer on the business's staff, or whose account is not active: shown to nobody. */
  onStaff: boolean;
}

/** The business's coaches in the website's order. A linked one is on its staff while the business has them as staff and their
 *  account is active, as the timetable names a class's coach; their tick counts only in the staff membership it was given in.
 *  One who has left keeps theirs, read with `onStaff` false, so Your website says why they are not shown. */
export async function coachesFor(sql: SqlOrTx, gymId: string): Promise<CoachRow[]> {
  const rows = await sql<
    { id: string; staff_user_id: string | null; name: string; role: string; words: string; agreed_at: Date | null; version: number; tick_void: boolean; on_staff: boolean }[]
  >`
    SELECT c.id, c.staff_user_id, c.name, c.role, c.words, c.agreed_at, c.version,
           (c.agreed_at IS NOT NULL AND s.user_id IS NOT NULL AND c.agreed_staff_since IS DISTINCT FROM s.created_at) AS tick_void,
           (c.staff_user_id IS NULL OR u.id IS NOT NULL) AS on_staff
    FROM gym_page_coaches c
    LEFT JOIN gym_staff s ON s.gym_id = c.gym_id AND s.user_id = c.staff_user_id
    LEFT JOIN users u ON u.id = s.user_id AND u.status = 'active'
    WHERE c.gym_id = ${gymId}
    ORDER BY c.position, c.id`;
  return rows.map((r) => ({
    id: r.id,
    staffUserId: r.staff_user_id,
    name: r.name,
    role: r.role,
    words: r.words,
    agreedAt: r.tick_void ? null : r.agreed_at,
    version: r.version * 2 - (r.tick_void ? 0 : 1),
    tickVoid: r.tick_void,
    onStaff: r.on_staff,
  }));
}

/** A coach as Save writes it: `agreedAt` null when not agreed; `changed` when anything but their place in the order differs
 *  from the coach kept, or a void tick is written over, which counts their version up. */
export interface CoachWrite {
  id: string;
  staffUserId: string | null;
  name: string;
  role: string;
  words: string;
  agreedAt: Date | null;
  changed: boolean;
}

/** Writes these coaches of this business in the order given, and answers how many were written: one whose id is already
 *  another business's is never touched, and not counted. A member of staff is one coach at most, so the links of those
 *  written are let go first, and two coaches can swap who they are in one Save. A ticked member of staff's tick is tied to
 *  the staff membership they have now; the version of each one changed is counted up. */
export async function writeCoaches(tx: TransactionSql, gymId: string, coaches: readonly CoachWrite[], at: Date): Promise<number> {
  if (coaches.length === 0) return 0;
  const ids = coaches.map((one) => one.id);
  await tx`
    UPDATE gym_page_coaches SET staff_user_id = NULL, agreed_staff_since = NULL
    WHERE gym_id = ${gymId} AND id = ANY(${ids}::uuid[]) AND staff_user_id IS NOT NULL`;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO gym_page_coaches (id, gym_id, staff_user_id, name, role, words, position, agreed_at, agreed_staff_since, created_at, updated_at)
    SELECT c.id, ${gymId}, NULLIF(c.staff, '')::uuid, c.name, c.role, c.words, (c.n - 1)::smallint, NULLIF(c.agreed, '')::timestamptz,
           CASE WHEN c.agreed = '' OR c.staff = '' THEN NULL
                ELSE (SELECT s.created_at FROM gym_staff s WHERE s.gym_id = ${gymId} AND s.user_id = c.staff::uuid) END,
           ${at}, ${at}
    FROM unnest(${ids}::uuid[], ${coaches.map((one) => one.staffUserId ?? "")}::text[], ${coaches.map((one) => one.name)}::text[],
                ${coaches.map((one) => one.role)}::text[], ${coaches.map((one) => one.words)}::text[],
                ${coaches.map((one) => one.agreedAt?.toISOString() ?? "")}::text[])
      WITH ORDINALITY AS c(id, staff, name, role, words, agreed, n)
    ORDER BY c.n
    ON CONFLICT (id) DO UPDATE SET staff_user_id = EXCLUDED.staff_user_id, name = EXCLUDED.name, role = EXCLUDED.role,
      words = EXCLUDED.words, position = EXCLUDED.position, agreed_at = EXCLUDED.agreed_at,
      agreed_staff_since = EXCLUDED.agreed_staff_since, updated_at = EXCLUDED.updated_at
      WHERE gym_page_coaches.gym_id = EXCLUDED.gym_id
    RETURNING id`;
  const changed = coaches.filter((one) => one.changed).map((one) => one.id);
  if (changed.length > 0) await tx`UPDATE gym_page_coaches SET version = version + 1 WHERE gym_id = ${gymId} AND id = ANY(${changed}::uuid[])`;
  return rows.length;
}

/** Of these ids, the ones that are this business's coaches. */
export async function ownCoachIds(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string }[]>`SELECT id FROM gym_page_coaches WHERE gym_id = ${gymId} AND id = ANY(${[...ids]}::uuid[])`;
  return rows.map((r) => r.id);
}

/** Deletes these coaches of this business with their photos, and answers the photos' store keys, for their files to go after
 *  the commit. */
export async function deleteCoaches(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const photos = await tx<{ storage_key: string }[]>`
    DELETE FROM gym_page_photos WHERE gym_id = ${gymId} AND coach_id = ANY(${[...ids]}::uuid[]) RETURNING storage_key`;
  await tx`DELETE FROM gym_page_coaches WHERE gym_id = ${gymId} AND id = ANY(${[...ids]}::uuid[])`;
  return photos.map((r) => r.storage_key);
}

/** The business's staff now, whose accounts are active: whom a coach can be linked to, by name. */
export async function staffChoices(sql: SqlOrTx, gymId: string): Promise<GymPageStaffChoice[]> {
  const rows = await sql<{ user_id: string; display_name: string }[]>`
    SELECT s.user_id, u.display_name
    FROM gym_staff s JOIN users u ON u.id = s.user_id AND u.status = 'active'
    WHERE s.gym_id = ${gymId}
    ORDER BY lower(u.display_name), s.user_id
    LIMIT ${GYM_PAGE_STAFF_LISTED}`;
  return rows.map((r) => ({ userId: r.user_id, name: r.display_name }));
}

/** Of these people, the ones on the business's staff now with an active account. */
export async function onStaffNow(tx: TransactionSql, gymId: string, userIds: readonly string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await tx<{ user_id: string }[]>`
    SELECT s.user_id FROM gym_staff s JOIN users u ON u.id = s.user_id AND u.status = 'active'
    WHERE s.gym_id = ${gymId} AND s.user_id = ANY(${[...userIds]}::uuid[])`;
  return rows.map((r) => r.user_id);
}

// ── THE TIMETABLE (Q11, with Q12) ──

/** The business's next seven days of classes, from Classes: from its today, in its own calendar, the classes already over left
 *  out, each day's first hundred in the timetable's order (a day with more is named in `cutDays`). Of an archived kind of
 *  class, none. Each class's coach by who they are; the caller names only a coach the website shows. Its online link is not
 *  read. Null for a business that is not there. */
export async function timetableFor(sql: SqlOrTx, gymId: string, now: Date): Promise<StaffTimetable | null> {
  const [gym] = await sql<{ timezone: string; clock_format: string; today: string }[]>`
    SELECT timezone, clock_format, (${now}::timestamptz AT TIME ZONE timezone)::date::text AS today FROM gyms WHERE id = ${gymId}`;
  if (gym === undefined) return null;
  const rows = await sql<
    { day: string; start_minute: number; minutes: number; name: string; status: string; online: boolean; coach_user_id: string | null; n: number; kind: string }[]
  >`
    SELECT * FROM (
      SELECT x.local_date::text AS day, x.local_start_minute AS start_minute, x.minutes, t.name, x.status, x.online,
             x.coach_user_id, t.id AS kind,
             row_number() OVER (PARTITION BY x.local_date ORDER BY x.local_start_minute, lower(t.name), x.id)::int AS n
      FROM gym_class_sessions x
      JOIN gym_class_types t ON t.id = x.class_type_id AND t.gym_id = x.gym_id AND t.archived_at IS NULL
      WHERE x.gym_id = ${gymId}
        AND x.starts_at >= (${gym.today}::date::timestamp AT TIME ZONE ${gym.timezone}) - interval '2 days'
        AND x.starts_at < ((${gym.today}::date + ${GYM_PAGE_TIMETABLE_DAYS}::int)::timestamp AT TIME ZONE ${gym.timezone}) + interval '2 days'
        AND x.local_date BETWEEN ${gym.today}::date AND ${gym.today}::date + ${GYM_PAGE_TIMETABLE_DAYS - 1}::int
        AND x.starts_at + make_interval(mins => x.minutes) > ${now}
    ) d
    WHERE d.n <= ${GYM_PAGE_TIMETABLE_DAY_MAX + 1}
    ORDER BY d.day, d.n`;
  const listed = rows.filter((r) => r.n <= GYM_PAGE_TIMETABLE_DAY_MAX);
  const cutDays = [...new Set(rows.filter((r) => r.n > GYM_PAGE_TIMETABLE_DAY_MAX).map((r) => r.day))];
  const kindIds = [...new Set(listed.map((r) => r.kind))];
  const kinds =
    kindIds.length === 0
      ? []
      : await sql<GymPageClassKind[]>`
          SELECT name, description FROM gym_class_types
          WHERE gym_id = ${gymId} AND id = ANY(${kindIds}::uuid[]) AND description IS NOT NULL
          ORDER BY lower(name), id`;
  return {
    today: gym.today,
    clockFormat: gym.clock_format === "12h" ? "12h" : "24h",
    cutDays,
    kinds: kinds.map((k) => ({ name: k.name, description: k.description })),
    classes: listed.map((r) => ({
      day: r.day,
      startMinute: r.start_minute,
      minutes: r.minutes,
      name: r.name,
      cancelled: r.status === "cancelled",
      online: r.online,
      coachUserId: r.coach_user_id,
    })),
  };
}

export interface ShownPageRow extends PageRow {
  gymId: string;
  name: string;
  city: string | null;
  orgType: string;
  country: string | null;
  timezone: string;
  /** The business's logo in the photo store, or null (Q2). */
  logoKey: string | null;
  /** Its small copy's type, or null for none (Q6). */
  logoSmallType: GymPagePhotoType | null;
  /** The address, phone and email Settings keeps; the service sends only those the page's ticks show (Q9-a). */
  contact: { address: string | null; phone: string | null; email: string | null };
}

/** A page that is switched on, of a gym that is open, by the slug in its address. */
export async function shownPageBySlug(sql: SqlOrTx, slug: string): Promise<ShownPageRow | null> {
  const rows = await sql<
    ({
      gym_id: string;
      name: string;
      city: string | null;
      org_type: string;
      country: string | null;
      timezone: string;
      headline: string;
      about: string;
      facilities: string[];
      own_facilities: string[];
      logo_key: string | null;
      logo_small_type: string | null;
      look: string;
      colour: string;
      parts: string[];
      postal_address: string | null;
      contact_phone: string | null;
      contact_email: string | null;
    } & ReachDbRow &
      WordsDbRow)[]
  >`
    SELECT g.id AS gym_id, g.name, g.city, g.org_type, g.country, g.timezone,
           p.headline, p.about, p.facilities, p.own_facilities, g.logo_key, g.logo_small_type, p.look, p.colour, p.parts,
           g.postal_address, g.contact_phone, g.contact_email,
           p.show_address, p.show_phone, p.phone_whatsapp, p.show_email, p.instagram, p.facebook, p.tiktok, p.youtube, p.website,
           p.highlights, p.questions, p.offer_title, p.offer_line, p.offer_ends::text AS offer_ends
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE g.slug = ${slug} AND p.shown AND p.taken_down_at IS NULL AND g.status = 'active'`;
  const row = rows[0];
  if (row === undefined) return null;
  return {
    gymId: row.gym_id,
    name: row.name,
    city: row.city,
    orgType: row.org_type,
    country: row.country,
    timezone: row.timezone,
    shown: true,
    headline: row.headline,
    about: row.about,
    facilities: row.facilities,
    ownFacilities: row.own_facilities,
    logoKey: row.logo_key,
    logoSmallType: row.logo_small_type === null ? null : photoTypeOf(row.logo_small_type),
    look: row.look,
    colour: row.colour,
    parts: row.parts,
    reach: reachOf(row),
    links: linksOf(row),
    words: wordsOf(row),
    contact: { address: row.postal_address, phone: row.contact_phone, email: row.contact_email },
  };
}

// ── THE LOGO (Q2) ──

/** The business's logo in the photo store, or null when it has none. */
export async function logoKeyOf(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ logo_key: string | null }[]>`SELECT logo_key FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.logo_key ?? null;
}

/** The business's logo and its small copy's type (Q6), or nulls. */
export async function logoWithSmall(sql: SqlOrTx, gymId: string): Promise<{ key: string | null; smallType: GymPagePhotoType | null }> {
  const rows = await sql<{ logo_key: string | null; logo_small_type: string | null }[]>`SELECT logo_key, logo_small_type FROM gyms WHERE id = ${gymId}`;
  const row = rows[0];
  if (row === undefined) return { key: null, smallType: null };
  return { key: row.logo_key, smallType: row.logo_small_type === null ? null : photoTypeOf(row.logo_small_type) };
}

/** The business's logo becomes this one (null: none), with its small copy's type (null: none). Called under the gym's lock, so
 *  the key read before it is the one replaced. */
export async function setLogoKey(tx: TransactionSql, gymId: string, key: string | null, smallType: GymPagePhotoType | null): Promise<void> {
  await tx`UPDATE gyms SET logo_key = ${key}, logo_small_type = ${key === null ? null : smallType} WHERE id = ${gymId}`;
}

// ── REPORT THIS PAGE, TAKE THIS WEBSITE DOWN, AND GOOGLE'S LIST OF PAGES (Q6) ──

/** A visitor's report of this business's website: what they chose and wrote. */
export async function insertReport(sql: SqlOrTx, gymId: string, reason: string, details: string): Promise<void> {
  await sql`INSERT INTO website_reports (gym_id, reason, details) VALUES (${gymId}, ${reason}, ${details})`;
}

/** When KWAZO took the business's website offline, or null (and null for a website never saved). */
export async function takenDownAt(sql: SqlOrTx, gymId: string): Promise<Date | null> {
  const rows = await sql<{ taken_down_at: Date | null }[]>`SELECT taken_down_at FROM gym_pages WHERE gym_id = ${gymId}`;
  return rows[0]?.taken_down_at ?? null;
}

/** Every website visitors see, for the list of pages Google reads: its address's name and when it last changed, the oldest
 *  name first, at most `limit`. Visitors see one switched on, not taken down, of an open business on a trial or a paid plan:
 *  `shownPageBySlug` and `gymHasLivePlan`'s own rules, in one statement. */
export async function liveWebsites(sql: SqlOrTx, limit: number): Promise<{ slug: string; updatedAt: Date }[]> {
  const rows = await sql<{ slug: string; updated_at: Date }[]>`
    SELECT g.slug, p.updated_at
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE p.shown AND p.taken_down_at IS NULL AND g.status = 'active'
      AND EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.owner_type = 'gym' AND s.owner_id = g.id AND s.status IN ('trialing','active','past_due'))
    ORDER BY g.slug
    LIMIT ${limit}`;
  return rows.map((r) => ({ slug: r.slug, updatedAt: r.updated_at }));
}

// ── MEMBERSHIPS ON THE PAGE (Q1) ──

/** Of these ids, the gym's own live lines of its price list. */
export async function liveTypeIds(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM gym_membership_types WHERE gym_id = ${gymId} AND archived_at IS NULL AND id = ANY(${[...ids]}::uuid[])`;
  return rows.map((r) => r.id);
}

/** The business's live lines as Online payment changes them (Q4): each with its name, kind, price and whether it is sold in
 *  the app, locked until the Save commits. */
export async function saleLines(tx: TransactionSql, gymId: string): Promise<{ id: string; name: string; kind: string; priceMinor: number; soldInApp: boolean }[]> {
  const rows = await tx<{ id: string; name: string; kind: string; price_minor: number; sold_in_app: boolean }[]>`
    SELECT id, name, kind, price_minor, sold_in_app FROM gym_membership_types
    WHERE gym_id = ${gymId} AND archived_at IS NULL
    ORDER BY id
    FOR UPDATE`;
  return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, priceMinor: r.price_minor, soldInApp: r.sold_in_app }));
}

/** One line sold in the app, or not. Its `updated_at` moves, as the price list's own Save moves it, so a membership form open
 *  elsewhere is told it changed. */
export async function setSoldInApp(tx: TransactionSql, gymId: string, typeId: string, on: boolean, at: Date): Promise<void> {
  await tx`UPDATE gym_membership_types SET sold_in_app = ${on}, updated_at = ${at} WHERE gym_id = ${gymId} AND id = ${typeId} AND archived_at IS NULL`;
}

/** The page shows exactly these live lines, and no other. A line's own \`updated_at\` is not touched: the tick is the page's,
 *  not the price list form's. Returns how many lines changed. */
export async function setShownOnPage(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<number> {
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_membership_types SET shown_on_page = (id = ANY(${[...ids]}::uuid[]))
    WHERE gym_id = ${gymId} AND archived_at IS NULL AND shown_on_page IS DISTINCT FROM (id = ANY(${[...ids]}::uuid[]))
    RETURNING id`;
  return rows.length;
}
