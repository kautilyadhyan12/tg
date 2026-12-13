-- Sections of the business's own on its website (ROADMAP Stage 2 item 29, Q10; spec Part 3 §16.11). Hand-written, as `0016`
-- onwards are; its journal entry is part of this commit.
--
-- Up to six a business, such as Kids classes: a title and its words. Its id is made by the browser when the section is
-- added, so its photos can name it in the same Save; the server counts them under the business's lock.
CREATE TABLE "gym_page_sections" (
  "id" uuid PRIMARY KEY,
  "gym_id" uuid NOT NULL REFERENCES "gyms"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "words" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "gym_page_sections_gym_uq" UNIQUE ("gym_id", "id"),
  CONSTRAINT "gym_page_sections_title_check" CHECK (char_length("title") BETWEEN 1 AND 40),
  CONSTRAINT "gym_page_sections_words_check" CHECK (char_length("words") <= 1000)
);
--> statement-breakpoint
-- A photo in a section is in the place 'own', with its section: one of the SAME business's, so no photo can sit in another
-- business's section, and it goes when its section goes. Up to three a section: 28 photos at most on a page.
ALTER TABLE "gym_page_photos" ADD COLUMN "section_id" uuid,
  ADD CONSTRAINT "gym_page_photos_section_fk" FOREIGN KEY ("gym_id", "section_id") REFERENCES "gym_page_sections"("gym_id", "id") ON DELETE CASCADE,
  DROP CONSTRAINT "gym_page_photos_place_check",
  ADD CONSTRAINT "gym_page_photos_place_check" CHECK ("place" IN ('main','about','memberships','facilities','own') AND ("place" = 'own') = ("section_id" IS NOT NULL)),
  DROP CONSTRAINT "gym_page_photos_position_check",
  ADD CONSTRAINT "gym_page_photos_position_check" CHECK ("position" BETWEEN 0 AND 27);
--> statement-breakpoint
CREATE INDEX "gym_page_photos_section_idx" ON "gym_page_photos" ("gym_id", "section_id") WHERE "section_id" IS NOT NULL;
--> statement-breakpoint
-- The page's parts: the six named ones and the business's own sections by their ids, each once, at most twelve. A CHECK
-- takes no subquery, so the rule is a function of the list alone; that each id is one of the business's own sections is
-- the server's, under the business's lock.
CREATE FUNCTION "gym_page_parts_ok"("parts" text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT cardinality("parts") <= 12
    AND array_position("parts", NULL) IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM unnest("parts") AS p(part)
      WHERE p.part NOT IN ('about','highlights','memberships','facilities','faq','hours')
        AND p.part !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    AND (SELECT count(DISTINCT p.part) FROM unnest("parts") AS p(part)) = cardinality("parts")
$$;
--> statement-breakpoint
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_parts_check",
  ADD CONSTRAINT "gym_pages_parts_check" CHECK (gym_page_parts_ok("parts"));
