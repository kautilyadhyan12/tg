// A gym's own page in the database (ROADMAP 20c-iv-a). Every statement names its gym;
// the public reader finds it by the slug in the page's address.
import type { Sql, TransactionSql } from "postgres";
import { gymPagePhotoPlaceSchema, type GymPagePhotoFocus, type GymPagePhotoPlace } from "@app/shared";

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
}

export const EMPTY_PAGE: PageRow = {
  shown: false,
  headline: "",
  about: "",
  facilities: [],
  ownFacilities: [],
  look: "clean",
  colour: "orange",
  parts: ["about", "memberships", "facilities", "hours"],
};

/** The gym's page, or null when it has never been saved. */
export async function pageFor(sql: SqlOrTx, gymId: string): Promise<PageRow | null> {
  const rows = await sql<
    { shown: boolean; headline: string; about: string; facilities: string[]; own_facilities: string[]; look: string; colour: string; parts: string[] }[]
  >`SELECT shown, headline, about, facilities, own_facilities, look, colour, parts FROM gym_pages WHERE gym_id = ${gymId}`;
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
      };
}

/** What Save writes: a headline, look, colour or list of parts of null stays as it is (a new page's: the column's own). */
export type PageWrite = Omit<PageRow, "headline" | "look" | "colour" | "parts"> & {
  headline: string | null;
  look: string | null;
  colour: string | null;
  parts: string[] | null;
};

/** Writes the page and answers its headline, look, colour and parts as they now are. */
export async function writePage(
  tx: TransactionSql,
  gymId: string,
  page: PageWrite,
  at: Date,
): Promise<{ headline: string; look: string; colour: string; parts: string[] }> {
  const rows = await tx<{ headline: string; look: string; colour: string; parts: string[] }[]>`
    INSERT INTO gym_pages (gym_id, shown, headline, about, facilities, own_facilities, look, colour, parts, updated_at)
    VALUES (${gymId}, ${page.shown}, COALESCE(${page.headline}::text, ''), ${page.about}, ${page.facilities}::text[], ${page.ownFacilities}::text[],
            COALESCE(${page.look}::text, 'clean'), COALESCE(${page.colour}::text, 'orange'),
            COALESCE(${page.parts}::text[], '{about,memberships,facilities,hours}'::text[]), ${at})
    ON CONFLICT (gym_id) DO UPDATE
    SET shown = EXCLUDED.shown, about = EXCLUDED.about, facilities = EXCLUDED.facilities,
        own_facilities = EXCLUDED.own_facilities, headline = COALESCE(${page.headline}::text, gym_pages.headline),
        look = COALESCE(${page.look}::text, gym_pages.look), colour = COALESCE(${page.colour}::text, gym_pages.colour),
        parts = COALESCE(${page.parts}::text[], gym_pages.parts),
        updated_at = EXCLUDED.updated_at
    RETURNING headline, look, colour, parts`;
  const row = rows[0];
  if (row === undefined) throw new Error("gym_pages: the write answered no row");
  return row;
}

// ── PHOTOS (20c-iv-b) ─────────────────────────────────────────────────────────

export interface PhotoRow {
  id: string;
  storageKey: string;
  contentType: string;
  width: number;
  height: number;
  uploadKey: string;
  place: GymPagePhotoPlace;
  focus: GymPagePhotoFocus;
}

type PhotoDbRow = {
  id: string;
  storage_key: string;
  content_type: string;
  width: number;
  height: number;
  upload_key: string;
  place: string;
  focus_x: number;
  focus_y: number;
};
const photoRow = (r: PhotoDbRow): PhotoRow => ({
  id: r.id,
  storageKey: r.storage_key,
  contentType: r.content_type,
  width: r.width,
  height: r.height,
  uploadKey: r.upload_key,
  // The column's own check holds it to the list.
  place: gymPagePhotoPlaceSchema.parse(r.place),
  focus: { x: r.focus_x, y: r.focus_y },
});

/** A gym's photos in the page's order. */
export async function photosFor(sql: SqlOrTx, gymId: string): Promise<PhotoRow[]> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, focus_x, focus_y
    FROM gym_page_photos WHERE gym_id = ${gymId}
    ORDER BY position`;
  return rows.map(photoRow);
}

/** One of this gym's photos, or null — never another gym's. */
export async function photoOf(sql: SqlOrTx, gymId: string, photoId: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, focus_x, focus_y
    FROM gym_page_photos WHERE gym_id = ${gymId} AND id = ${photoId}`;
  const r = rows[0];
  return r === undefined ? null : photoRow(r);
}

/** The photo this gym already keeps under the browser's key, or null. */
export async function photoByUploadKey(sql: SqlOrTx, gymId: string, uploadKey: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place, focus_x, focus_y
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
    place: GymPagePhotoPlace;
    focus: GymPagePhotoFocus;
  },
  addedBy: string,
  at: Date,
): Promise<void> {
  await tx`
    INSERT INTO gym_page_photos (id, gym_id, storage_key, content_type, byte_size, width, height, position, upload_key, place, focus_x, focus_y, added_by, created_at)
    VALUES (${photo.id}, ${gymId}, ${photo.storageKey}, ${photo.contentType}, ${photo.byteSize},
            ${photo.width}, ${photo.height}, ${photo.position}, ${photo.uploadKey}, ${photo.place}, ${photo.focus.x}, ${photo.focus.y}, ${addedBy}, ${at})`;
}

/** Deletes one of this gym's photos; its store key, or null when it had none. */
export async function deletePhoto(tx: TransactionSql, gymId: string, photoId: string): Promise<string | null> {
  const rows = await tx<{ storage_key: string }[]>`
    DELETE FROM gym_page_photos WHERE gym_id = ${gymId} AND id = ${photoId} RETURNING storage_key`;
  return rows[0]?.storage_key ?? null;
}

/** Numbers this gym's photos 0, 1, 2… in the order given, which is every photo it has, each in the place and with the
 *  point that always shows given. The
 *  position rule is checked at commit, so two photos can swap places; the top's photo moves in last, after the one it
 *  replaces has moved out, since that rule is checked at once. */
export async function setPhotoOrder(
  tx: TransactionSql,
  gymId: string,
  photos: readonly { id: string; place: GymPagePhotoPlace; focus: GymPagePhotoFocus }[],
): Promise<void> {
  const ids = photos.map((p) => p.id);
  const places = photos.map((p) => p.place);
  const positions = photos.map((_, i) => i);
  const xs = photos.map((p) => p.focus.x);
  const ys = photos.map((p) => p.focus.y);
  for (const toMain of [false, true]) {
    await tx`
      UPDATE gym_page_photos p SET position = o.position, place = o.place, focus_x = o.x, focus_y = o.y
      FROM unnest(${ids}::uuid[], ${places}::text[], ${positions}::int[], ${xs}::int[], ${ys}::int[]) AS o(id, place, position, x, y)
      WHERE p.gym_id = ${gymId} AND p.id = o.id AND (o.place = 'main') = ${toMain}`;
  }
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
}

/** A page that is switched on, of a gym that is open, by the slug in its address. */
export async function shownPageBySlug(sql: SqlOrTx, slug: string): Promise<ShownPageRow | null> {
  const rows = await sql<
    {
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
      look: string;
      colour: string;
      parts: string[];
    }[]
  >`
    SELECT g.id AS gym_id, g.name, g.city, g.org_type, g.country, g.timezone,
           p.headline, p.about, p.facilities, p.own_facilities, g.logo_key, p.look, p.colour, p.parts
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE g.slug = ${slug} AND p.shown AND g.status = 'active'`;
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
    look: row.look,
    colour: row.colour,
    parts: row.parts,
  };
}

// ── THE LOGO (Q2) ──

/** The business's logo in the photo store, or null when it has none. */
export async function logoKeyOf(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ logo_key: string | null }[]>`SELECT logo_key FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.logo_key ?? null;
}

/** The business's logo becomes this one (null: none). Called under the gym's lock, so the key read before it is the one replaced. */
export async function setLogoKey(tx: TransactionSql, gymId: string, key: string | null): Promise<void> {
  await tx`UPDATE gyms SET logo_key = ${key} WHERE id = ${gymId}`;
}

// ── MEMBERSHIPS ON THE PAGE (Q1) ──

/** Of these ids, the gym's own live lines of its price list. */
export async function liveTypeIds(tx: TransactionSql, gymId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM gym_membership_types WHERE gym_id = ${gymId} AND archived_at IS NULL AND id = ANY(${[...ids]}::uuid[])`;
  return rows.map((r) => r.id);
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
