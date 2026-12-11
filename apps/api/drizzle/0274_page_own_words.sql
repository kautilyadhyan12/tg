-- The business's own words on its website (ROADMAP Stage 2 item 29, Q9-b; spec Part 3 §16.11). Hand-written, as `0016`
-- onwards are; its journal entry is part of this commit.
--
-- Up to four highlights (Why choose us) and up to eight questions and answers, each a list of short texts; and one special
-- offer, its title and its last day together or neither. The server keeps nothing with a [blank] left in it and holds each
-- text to its length; these checks hold the lists to their counts.
ALTER TABLE "gym_pages" ADD COLUMN "highlights" jsonb NOT NULL DEFAULT '[]'::jsonb, ADD COLUMN "questions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "offer_title" text, ADD COLUMN "offer_line" text NOT NULL DEFAULT '', ADD COLUMN "offer_ends" date;
--> statement-breakpoint
ALTER TABLE "gym_pages"
  ADD CONSTRAINT "gym_pages_highlights_check" CHECK (jsonb_typeof("highlights") = 'array' AND jsonb_array_length("highlights") <= 4),
  ADD CONSTRAINT "gym_pages_questions_check" CHECK (jsonb_typeof("questions") = 'array' AND jsonb_array_length("questions") <= 8),
  ADD CONSTRAINT "gym_pages_offer_check" CHECK (("offer_title" IS NULL) = ("offer_ends" IS NULL) AND char_length("offer_title") <= 60
    AND char_length("offer_line") <= 200 AND ("offer_title" IS NOT NULL OR "offer_line" = ''));
--> statement-breakpoint
-- Two new parts: Why choose us after About us, and Questions and answers before the opening hours when they end the page.
-- A website saved before keeps its own order and what it hid; the new parts are empty, so visitors see nothing new until the
-- business writes them.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_parts_check";
--> statement-breakpoint
UPDATE "gym_pages" SET "parts" = CASE
  WHEN array_position("parts", 'about') IS NULL THEN ARRAY['highlights'] || "parts"
  ELSE "parts"[1:array_position("parts", 'about')] || ARRAY['highlights'] || "parts"[array_position("parts", 'about') + 1:]
END;
--> statement-breakpoint
UPDATE "gym_pages" SET "parts" = CASE
  WHEN "parts"[cardinality("parts")] = 'hours' THEN "parts"[1:cardinality("parts") - 1] || ARRAY['faq', 'hours']
  ELSE "parts" || ARRAY['faq']
END;
--> statement-breakpoint
ALTER TABLE "gym_pages" ALTER COLUMN "parts" SET DEFAULT '{about,highlights,memberships,facilities,faq,hours}',
  ADD CONSTRAINT "gym_pages_parts_check" CHECK ("parts" <@ ARRAY['about','highlights','memberships','facilities','faq','hours']::text[] AND cardinality("parts") <= 6
    AND NOT ("parts"[1] = ANY ("parts"[2:6]) OR "parts"[2] = ANY ("parts"[3:6]) OR "parts"[3] = ANY ("parts"[4:6])
      OR "parts"[4] = ANY ("parts"[5:6]) OR "parts"[5] = ANY ("parts"[6:6])));
