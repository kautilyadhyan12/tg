-- Three more of the website styles of Kd's video, kept as looks like the nine before them: Flyover, 3D gallery and Dots
-- (ROADMAP Stage 2 item 29, Q13-c; `rulings/2026-12-24-q13c.md`). Hand-written, as `0016` onwards are; its journal entry is
-- part of this commit.
--
-- Only the list of looks a page may keep grows: every page keeps the look it had.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_look_check",
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm','comic','xray','cutouts','liquid','pull','flyover','gallery','dots'));
