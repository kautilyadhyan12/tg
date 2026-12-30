// Members' photos as the check needs them, in the database (ROADMAP Stage 5 item 44e).
import type { Sql } from "postgres";

/** Every member's photo now shown that no staff have decided on: people's own, and those on posts they wrote as members.
 *  `where`: whose or which post, by id alone. `userId`: whose photo it is, who is asked as it is about to be sent (41n); null where their account has gone. */
export async function photosNotAsked(sql: Sql): Promise<{ storageKey: string; where: string; userId: string | null }[]> {
  const rows = await sql<{ storage_key: string; place: string; user_id: string | null }[]>`
    SELECT p.storage_key, 'the own photo of person ' || p.user_id AS place, p.user_id FROM user_pictures p WHERE p.asked_at IS NULL
    UNION ALL
    SELECT ph.storage_key, 'a photo on post ' || p.id || ' at business ' || p.gym_id, p.author_user_id FROM gym_post_photos ph
    JOIN gym_posts p ON p.gym_id = ph.gym_id AND p.id = ph.post_id
    WHERE p.by_member AND p.removed_at IS NULL AND p.photos_asked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.gym_id = p.gym_id AND a.action = 'org.post_photos_allowed' AND a.target_id = p.id::text)
    ORDER BY place`;
  return rows.map((r) => ({ storageKey: r.storage_key, where: r.place, userId: r.user_id }));
}
