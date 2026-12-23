-- The first of the website styles of Kd's video, Comic, kept as a look like the four before it (ROADMAP Stage 2 item 29,
-- Q13-a; `rulings/2026-12-09-q3.md`). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Only the list of looks a page may keep grows: every page keeps the look it had.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_look_check",
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm','comic'));
--> statement-breakpoint
-- FAQ may hold up to three photos, as the other parts do (Kd, 2026-12-23, `rulings/2026-12-18-q13a.md`): 43 photos at most on a
-- page. Every photo keeps its place.
ALTER TABLE "gym_page_photos" DROP CONSTRAINT "gym_page_photos_place_check",
  ADD CONSTRAINT "gym_page_photos_place_check" CHECK ("place" IN ('main','about','memberships','facilities','faq','own','coach')
    AND ("place" = 'own') = ("section_id" IS NOT NULL) AND ("place" = 'coach') = ("coach_id" IS NOT NULL)),
  DROP CONSTRAINT "gym_page_photos_position_check",
  ADD CONSTRAINT "gym_page_photos_position_check" CHECK ("position" BETWEEN 0 AND 42);
