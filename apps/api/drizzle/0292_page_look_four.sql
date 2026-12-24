-- Four more of the website styles of Kd's video, kept as looks like the five before them: X-ray, Paper cutouts, Liquid and
-- Pull-back (ROADMAP Stage 2 item 29, Q13-b; `rulings/2026-12-23-q13b.md`). Hand-written, as `0016` onwards are; its journal
-- entry is part of this commit.
--
-- Only the list of looks a page may keep grows: every page keeps the look it had.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_look_check",
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm','comic','xray','cutouts','liquid','pull'));
