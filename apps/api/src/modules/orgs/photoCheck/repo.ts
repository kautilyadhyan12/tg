// Members' photos as the check needs them, in the database (ROADMAP Stage 5 item 44e).
import type { Sql } from "postgres";

/** Every member's photo now shown that no staff were asked about: people's own, and those on posts they wrote as members.
 *  `where`: whose or which post, by id alone. */
export async function photosNotAsked(sql: Sql): Promise<{ storageKey: string; where: string }[]> {
  const rows = await sql<{ storage_key: string; place: string }[]>`
    SELECT p.storage_key, 'the own photo of person ' || p.user_id AS place FROM user_pictures p WHERE p.asked_at IS NULL
    UNION ALL
    SELECT ph.storage_key, 'a photo on post ' || p.id || ' at business ' || p.gym_id FROM gym_post_photos ph
    JOIN gym_posts p ON p.gym_id = ph.gym_id AND p.id = ph.post_id
    WHERE p.by_member AND p.removed_at IS NULL AND p.photos_asked_at IS NULL
    ORDER BY place`;
  return rows.map((r) => ({ storageKey: r.storage_key, where: r.place }));
}
