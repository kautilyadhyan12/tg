// A test person who has agreed to AI Photo Analysis (ROADMAP Stage 5 item 41n): since then no photo of anybody else's goes to
// the scanner or the photo check, so a suite about either gives its people this first. The asking itself, and what is refused
// without it, are tested in `aiPhotos.routes.test.ts`.
import type { Sql } from "postgres";

export async function allowAiPhotos(sql: Sql, userId: string): Promise<void> {
  await sql`UPDATE users SET ai_food_photos_allowed = true, ai_community_photos_allowed = true WHERE id = ${userId}`;
}

/** `allowAiPhotos` for a person known by their address. */
export async function allowAiPhotosByEmail(sql: Sql, email: string): Promise<void> {
  await sql`UPDATE users SET ai_food_photos_allowed = true, ai_community_photos_allowed = true WHERE email = ${email}`;
}
