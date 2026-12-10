-- The look and colour of a business's own page, its headline, and each photo's place on it (ROADMAP Stage 2 item 29, Q3;
-- spec Part 3 §16.11). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- One of four looks and one of nine colours, each a fixed list, and the parts the page shows in the business's order (a part
-- not listed is hidden). A page saved before this keeps how it looked: Clean, orange, every part in the first order.
ALTER TABLE "gym_pages" ADD COLUMN "look" text NOT NULL DEFAULT 'clean', ADD COLUMN "colour" text NOT NULL DEFAULT 'orange',
  ADD COLUMN "parts" text[] NOT NULL DEFAULT '{about,memberships,facilities,hours}', ADD COLUMN "headline" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "gym_pages"
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm')),
  ADD CONSTRAINT "gym_pages_colour_check" CHECK ("colour" IN ('orange','red','pink','purple','blue','teal','green','yellow','black')),
  ADD CONSTRAINT "gym_pages_parts_check" CHECK ("parts" <@ ARRAY['about','memberships','facilities','hours']::text[] AND cardinality("parts") <= 4),
  ADD CONSTRAINT "gym_pages_headline_check" CHECK (char_length("headline") <= 80);
--> statement-breakpoint
-- Each photo's place: the big one at the top, or one of About us, Memberships and Facilities, three each (Kd, 2026-12-09).
ALTER TABLE "gym_page_photos" ADD COLUMN "place" text NOT NULL DEFAULT 'facilities';
--> statement-breakpoint
-- A page's photos before this: the first was the big one at the top, and stays so; the next three are its facilities
-- (RULINGS 2026-09-28: "just for people to see facilities"), then three in About us, then three in Memberships.
UPDATE "gym_page_photos" p SET "place" = CASE WHEN o.n = 1 THEN 'main' WHEN o.n <= 4 THEN 'facilities' WHEN o.n <= 7 THEN 'about' ELSE 'memberships' END
FROM (SELECT "id", row_number() OVER (PARTITION BY "gym_id" ORDER BY "position") AS n FROM "gym_page_photos") o
WHERE p."id" = o."id";
--> statement-breakpoint
ALTER TABLE "gym_page_photos" ALTER COLUMN "place" DROP DEFAULT,
  ADD CONSTRAINT "gym_page_photos_place_check" CHECK ("place" IN ('main','about','memberships','facilities'));
--> statement-breakpoint
CREATE UNIQUE INDEX "gym_page_photos_one_main" ON "gym_page_photos" ("gym_id") WHERE "place" = 'main';
--> statement-breakpoint
-- The point of each photo that always stays in view, as percentages across and down; the middle until the business chooses
-- (Kd, 2026-12-10, at Q3's click-through: a tall photo at the top of the page lost what mattered in it).
ALTER TABLE "gym_page_photos" ADD COLUMN "focus_x" smallint NOT NULL DEFAULT 50, ADD COLUMN "focus_y" smallint NOT NULL DEFAULT 50,
  ADD CONSTRAINT "gym_page_photos_focus_check" CHECK ("focus_x" BETWEEN 0 AND 100 AND "focus_y" BETWEEN 0 AND 100);
