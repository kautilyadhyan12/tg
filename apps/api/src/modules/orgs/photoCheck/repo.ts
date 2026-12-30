// Members' photos as the check needs them, in the database (ROADMAP Stage 5 item 44e).
import type { Sql } from "postgres";

/** Every member's photo now shown that no staff have decided on: people's own, and those on posts they wrote as members.
 *  `where`: whose or which post, by id alone. `agreed`: its person agrees to OpenAI checking them (41n). */
export async function photosNotAsked(sql: Sql): Promise<{ storageKey: string; where: string; agreed: boolean }[]> {
  const rows = await sql<{ storage_key: string; place: string; agreed: boolean }[]>`
    SELECT p.storage_key, 'the own photo of person ' || p.user_id AS place, u.ai_community_photos_allowed AS agreed FROM user_pictures p
    JOIN users u ON u.id = p.user_id WHERE p.asked_at IS NULL
    UNION ALL
    SELECT ph.storage_key, 'a photo on post ' || p.id || ' at business ' || p.gym_id, COALESCE(u.ai_community_photos_allowed, false) FROM gym_post_photos ph
    JOIN gym_posts p ON p.gym_id = ph.gym_id AND p.id = ph.post_id
    LEFT JOIN users u ON u.id = p.author_user_id
    WHERE p.by_member AND p.removed_at IS NULL AND p.photos_asked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.gym_id = p.gym_id AND a.action = 'org.post_photos_allowed' AND a.target_id = p.id::text)
    ORDER BY place`;
  return rows.map((r) => ({ storageKey: r.storage_key, where: r.place, agreed: r.agreed }));
}
