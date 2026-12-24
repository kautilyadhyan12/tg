-- Three more of the website styles of Kd's video, kept as looks like the nine before them: Flyover, 3D gallery and Dots
-- (ROADMAP Stage 2 item 29, Q13-c; `rulings/2026-12-24-q13c.md`). Hand-written, as `0016` onwards are; its journal entry is
-- part of this commit.
--
-- Only the list of looks a page may keep grows: every page keeps the look it had.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_look_check",
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm','comic','xray','cutouts','liquid','pull','flyover','gallery','dots'));
--> statement-breakpoint
-- 3D gallery's wheel holds up to ten photos the business adds for it (Kd, 2026-12-24), in a place of their own, `wheel`: 53 photos at
-- most on a page. Every photo keeps the place it had.
ALTER TABLE "gym_page_photos" DROP CONSTRAINT "gym_page_photos_place_check",
  ADD CONSTRAINT "gym_page_photos_place_check" CHECK ("place" IN ('main','about','memberships','facilities','faq','wheel','own','coach')
    AND ("place" = 'own') = ("section_id" IS NOT NULL) AND ("place" = 'coach') = ("coach_id" IS NOT NULL)),
  DROP CONSTRAINT "gym_page_photos_position_check",
  ADD CONSTRAINT "gym_page_photos_position_check" CHECK ("position" BETWEEN 0 AND 52);
