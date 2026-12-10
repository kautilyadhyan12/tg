// A gym's own page in the database (ROADMAP 20c-iv-a). Every statement names its gym;
// the public reader finds it by the slug in the page's address.
import type { Sql, TransactionSql } from "postgres";
import { gymPagePhotoPlaceSchema, type GymPageLinks, type GymPagePhotoPlace, type GymPageReach } from "@app/shared";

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
}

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
  parts: ["about", "memberships", "facilities", "hours"],
  reach: { address: false, phone: false, whatsapp: false, email: false },
  links: { instagram: null, facebook: null, tiktok: null, youtube: null, website: null },
};

/** The gym's page, or null when it has never been saved. */
export async function pageFor(sql: SqlOrTx, gymId: string): Promise<PageRow | null> {
  const rows = await sql<
    ({ shown: boolean; headline: string; about: string; facilities: string[]; own_facilities: string[]; look: string; colour: string; parts: string[] } & ReachDbRow)[]
  >`SELECT shown, headline, about, facilities, own_facilities, look, colour, parts,
           show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website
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
      };
}

/** What Save writes: a headline, look, colour, list of parts, set of ticks or set of links of null stays as it is (a new
 *  page's: the column's own). */
export type PageWrite = Omit<PageRow, "headline" | "look" | "colour" | "parts" | "reach" | "links"> & {
  headline: string | null;
  look: string | null;
  colour: string | null;
  parts: string[] | null;
  reach: GymPageReach | null;
  links: GymPageLinks | null;
};

export interface WrittenPage {
  headline: string;
  look: string;
  colour: string;
  parts: string[];
  reach: GymPageReach;
  links: GymPageLinks;
}

/** Writes the page and answers its headline, look, colour, parts, ticks and links as they now are. */
export async function writePage(tx: TransactionSql, gymId: string, page: PageWrite, at: Date): Promise<WrittenPage> {
  const r = page.reach;
  const l = page.links;
  const rows = await tx<({ headline: string; look: string; colour: string; parts: string[] } & ReachDbRow)[]>`
    INSERT INTO gym_pages (gym_id, shown, headline, about, facilities, own_facilities, look, colour, parts,
                           show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website, updated_at)
    VALUES (${gymId}, ${page.shown}, COALESCE(${page.headline}::text, ''), ${page.about}, ${page.facilities}::text[], ${page.ownFacilities}::text[],
            COALESCE(${page.look}::text, 'clean'), COALESCE(${page.colour}::text, 'orange'),
            COALESCE(${page.parts}::text[], '{about,memberships,facilities,hours}'::text[]),
            ${r?.address ?? false}, ${r?.phone ?? false}, ${r?.whatsapp ?? false}, ${r?.email ?? false},
            ${l?.instagram ?? null}, ${l?.facebook ?? null}, ${l?.tiktok ?? null}, ${l?.youtube ?? null}, ${l?.website ?? null}, ${at})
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
        updated_at = EXCLUDED.updated_at
    RETURNING headline, look, colour, parts, show_address, show_phone, phone_whatsapp, show_email, instagram, facebook, tiktok, youtube, website`;
  const row = rows[0];
  if (row === undefined) throw new Error("gym_pages: the write answered no row");
  return { headline: row.headline, look: row.look, colour: row.colour, parts: row.parts, reach: reachOf(row), links: linksOf(row) };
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
  place: GymPagePhotoPlace;
}

type PhotoDbRow = { id: string; storage_key: string; content_type: string; width: number; height: number; upload_key: string; place: string };
const photoRow = (r: PhotoDbRow): PhotoRow => ({
  id: r.id,
  storageKey: r.storage_key,
  contentType: r.content_type,
  width: r.width,
  height: r.height,
  uploadKey: r.upload_key,
  // The column's own check holds it to the list.
  place: gymPagePhotoPlaceSchema.parse(r.place),
});

/** A gym's photos in the page's order. */
export async function photosFor(sql: SqlOrTx, gymId: string): Promise<PhotoRow[]> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place
    FROM gym_page_photos WHERE gym_id = ${gymId}
    ORDER BY position`;
  return rows.map(photoRow);
}

/** One of this gym's photos, or null — never another gym's. */
export async function photoOf(sql: SqlOrTx, gymId: string, photoId: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place
    FROM gym_page_photos WHERE gym_id = ${gymId} AND id = ${photoId}`;
  const r = rows[0];
  return r === undefined ? null : photoRow(r);
}

/** The photo this gym already keeps under the browser's key, or null. */
export async function photoByUploadKey(sql: SqlOrTx, gymId: string, uploadKey: string): Promise<PhotoRow | null> {
  const rows = await sql<PhotoDbRow[]>`
    SELECT id, storage_key, content_type, width, height, upload_key, place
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
  },
  addedBy: string,
  at: Date,
): Promise<void> {
  await tx`
    INSERT INTO gym_page_photos (id, gym_id, storage_key, content_type, byte_size, width, height, position, upload_key, place, added_by, created_at)
    VALUES (${photo.id}, ${gymId}, ${photo.storageKey}, ${photo.contentType}, ${photo.byteSize},
            ${photo.width}, ${photo.height}, ${photo.position}, ${photo.uploadKey}, ${photo.place}, ${addedBy}, ${at})`;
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
export async function setPhotoOrder(tx: TransactionSql, gymId: string, photos: readonly { id: string; place: GymPagePhotoPlace }[]): Promise<void> {
  const ids = photos.map((p) => p.id);
  const places = photos.map((p) => p.place);
  const positions = photos.map((_, i) => i);
  for (const toMain of [false, true]) {
    await tx`
      UPDATE gym_page_photos p SET position = o.position, place = o.place
      FROM unnest(${ids}::uuid[], ${places}::text[], ${positions}::int[]) AS o(id, place, position)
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
      look: string;
      colour: string;
      parts: string[];
      postal_address: string | null;
      contact_phone: string | null;
      contact_email: string | null;
    } & ReachDbRow)[]
  >`
    SELECT g.id AS gym_id, g.name, g.city, g.org_type, g.country, g.timezone,
           p.headline, p.about, p.facilities, p.own_facilities, g.logo_key, p.look, p.colour, p.parts,
           g.postal_address, g.contact_phone, g.contact_email,
           p.show_address, p.show_phone, p.phone_whatsapp, p.show_email, p.instagram, p.facebook, p.tiktok, p.youtube, p.website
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
    reach: reachOf(row),
    links: linksOf(row),
    contact: { address: row.postal_address, phone: row.contact_phone, email: row.contact_email },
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
