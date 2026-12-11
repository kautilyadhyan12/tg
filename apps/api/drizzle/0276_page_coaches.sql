-- Coaches, and classes with the week's timetable, on the business's website (ROADMAP Stage 2 item 29, Q11 with Q12 joined into
-- it; spec Part 3 §16.11). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Up to twelve coaches a business, each a name, a role and a few lines, in the website's order. One is a member of the
-- business's staff (`staff_user_id`) or a name typed for somebody without an account (NULL). `agreed_at` is when the business
-- ticked that the coach agreed to be on its website: NULL is not agreed, and such a coach is shown to nobody. A member of
-- staff is one coach at most. The id is made by the browser when the coach is added, so a photo can name it in the same Save.
-- `version` is counted up each time the coach is changed: a Save names the version it loaded, and one older is refused, so a
-- window loaded before can never put back a tick taken off since. `agreed_staff_since` is when the staff membership the tick
-- was given in began (`gym_staff.created_at`): somebody who leaves and is taken on again starts a new one, and the tick they
-- gave before does not count until the business ticks it again.
-- A user row is never deleted (an erasure keeps it, anonymised), so `ON DELETE CASCADE` on the link is a backstop: a coach
-- never turns into a typed one, shown under a name nobody agreed to.
CREATE TABLE "gym_page_coaches" (
  "id" uuid PRIMARY KEY,
  "gym_id" uuid NOT NULL REFERENCES "gyms"("id") ON DELETE CASCADE,
  "staff_user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "role" text NOT NULL DEFAULT '',
  "words" text NOT NULL DEFAULT '',
  "position" smallint NOT NULL,
  "agreed_at" timestamptz,
  "agreed_staff_since" timestamptz,
  "version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "gym_page_coaches_gym_uq" UNIQUE ("gym_id", "id"),
  CONSTRAINT "gym_page_coaches_version_check" CHECK ("version" >= 1),
  CONSTRAINT "gym_page_coaches_agreed_staff_check" CHECK ("agreed_staff_since" IS NULL OR ("agreed_at" IS NOT NULL AND "staff_user_id" IS NOT NULL)),
  CONSTRAINT "gym_page_coaches_name_check" CHECK (char_length("name") BETWEEN 1 AND 60),
  CONSTRAINT "gym_page_coaches_role_check" CHECK (char_length("role") <= 40),
  CONSTRAINT "gym_page_coaches_words_check" CHECK (char_length("words") <= 300),
  CONSTRAINT "gym_page_coaches_position_check" CHECK ("position" BETWEEN 0 AND 11)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "gym_page_coaches_staff_uq" ON "gym_page_coaches" ("gym_id", "staff_user_id") WHERE "staff_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "gym_page_coaches_gym_idx" ON "gym_page_coaches" ("gym_id", "position");
--> statement-breakpoint
-- A coach's photo is in the place 'coach', with its coach: one of the SAME business's, and it goes when its coach goes. One a
-- coach: 40 photos at most on a page.
ALTER TABLE "gym_page_photos" ADD COLUMN "coach_id" uuid,
  ADD CONSTRAINT "gym_page_photos_coach_fk" FOREIGN KEY ("gym_id", "coach_id") REFERENCES "gym_page_coaches"("gym_id", "id") ON DELETE CASCADE,
  DROP CONSTRAINT "gym_page_photos_place_check",
  ADD CONSTRAINT "gym_page_photos_place_check" CHECK ("place" IN ('main','about','memberships','facilities','own','coach')
    AND ("place" = 'own') = ("section_id" IS NOT NULL) AND ("place" = 'coach') = ("coach_id" IS NOT NULL)),
  DROP CONSTRAINT "gym_page_photos_position_check",
  ADD CONSTRAINT "gym_page_photos_position_check" CHECK ("position" BETWEEN 0 AND 39);
--> statement-breakpoint
CREATE UNIQUE INDEX "gym_page_photos_one_per_coach" ON "gym_page_photos" ("gym_id", "coach_id") WHERE "coach_id" IS NOT NULL;
--> statement-breakpoint
-- The page's parts: the eight named ones and the business's own sections by their ids, each once, at most fourteen.
ALTER TABLE "gym_pages" DROP CONSTRAINT "gym_pages_parts_check";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "gym_page_parts_ok"("parts" text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT cardinality("parts") <= 14
    AND array_position("parts", NULL) IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM unnest("parts") AS p(part)
      WHERE p.part NOT IN ('about','highlights','memberships','classes','facilities','coaches','faq','hours')
        AND p.part !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    AND (SELECT count(DISTINCT p.part) FROM unnest("parts") AS p(part)) = cardinality("parts")
$$;
--> statement-breakpoint
-- A website saved before keeps its own order and what it hid. Coaches comes in just above the FAQ (else above the opening
-- hours when they end the page, else at the end), empty, so visitors see nothing new until the business adds a coach who
-- agreed. Classes is not added: the timetable already exists, and the business shows it when it chooses.
UPDATE "gym_pages" SET "parts" = CASE
  WHEN array_position("parts", 'faq') IS NOT NULL
    THEN "parts"[1:array_position("parts", 'faq') - 1] || ARRAY['coaches'] || "parts"[array_position("parts", 'faq'):]
  WHEN "parts"[cardinality("parts")] = 'hours' THEN "parts"[1:cardinality("parts") - 1] || ARRAY['coaches', 'hours']
  ELSE "parts" || ARRAY['coaches']
END;
--> statement-breakpoint
ALTER TABLE "gym_pages" ALTER COLUMN "parts" SET DEFAULT '{about,highlights,memberships,classes,facilities,coaches,faq,hours}',
  ADD CONSTRAINT "gym_pages_parts_check" CHECK (gym_page_parts_ok("parts"));
