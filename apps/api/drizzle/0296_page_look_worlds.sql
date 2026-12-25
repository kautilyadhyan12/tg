-- The last two of the website styles of Kd's video, the 3D worlds: Showroom and Drive (ROADMAP Stage 2 item 29, Q13-d;
-- `rulings/2026-12-25-q13d.md`). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Only the list of looks a page may keep grows: every page keeps the look it had, and every photo its place.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_look_check",
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm','comic','xray','cutouts','liquid','pull','flyover','gallery','dots','showroom','drive'));
