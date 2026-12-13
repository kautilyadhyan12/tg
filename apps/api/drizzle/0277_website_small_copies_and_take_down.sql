-- A business's website shared, light and safe (ROADMAP Stage 2 item 29, Q6; spec Part 3 §16.11; Kd, 2026-12-12,
-- rulings/2026-12-12-q6-plan.md). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Each photo's and the logo's small copy, made by the browser as it is added: what a phone's screen and a shared link's
-- preview show. Its file is beside the photo's own, under the same key with `-small` before its ending; these columns say
-- it is there, its type and its size. A photo added before has none and is sent whole. A small copy is never bigger than
-- its photo.
ALTER TABLE "gym_page_photos" ADD COLUMN "small_type" text;
ALTER TABLE "gym_page_photos" ADD COLUMN "small_width" integer;
ALTER TABLE "gym_page_photos" ADD COLUMN "small_height" integer;
ALTER TABLE "gym_page_photos" ADD CONSTRAINT "gym_page_photos_small_check" CHECK (
  ("small_type" IS NULL AND "small_width" IS NULL AND "small_height" IS NULL)
  OR ("small_type" IN ('image/jpeg','image/png','image/webp')
      AND "small_width" BETWEEN 1 AND 1200 AND "small_height" BETWEEN 1 AND 1200
      AND "small_width" <= "width" AND "small_height" <= "height")
);
ALTER TABLE "gyms" ADD COLUMN "logo_small_type" text;
ALTER TABLE "gyms" ADD CONSTRAINT "gyms_logo_small_type_check" CHECK (
  "logo_small_type" IS NULL OR ("logo_small_type" IN ('image/jpeg','image/png','image/webp') AND "logo_key" IS NOT NULL)
);
--
-- Take this website down, from Kd's admin page: when KWAZO took the website offline, or NULL. While it is set the website is
-- shown to nobody, whatever the business saves or publishes, and only the admin page clears it.
ALTER TABLE "gym_pages" ADD COLUMN "taken_down_at" timestamptz;
--
-- Report this page (Kd, 2026-12-12, at Q6's click-through): what a visitor chose and wrote about a business's website, for
-- Kd's admin page. The page is the one the form was sent from; nobody is asked who they are, and no address or device is
-- kept. A report goes with its business. `handled_at`: when Kd marked it done.
CREATE TABLE "website_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "gym_id" uuid NOT NULL REFERENCES "gyms"("id") ON DELETE CASCADE,
  "reason" text NOT NULL,
  "details" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "handled_at" timestamptz,
  CONSTRAINT "website_reports_reason_check" CHECK ("reason" IN ('scam','false','not_theirs','illegal','other')),
  CONSTRAINT "website_reports_details_check" CHECK (char_length("details") <= 1000)
);
CREATE INDEX "website_reports_open_idx" ON "website_reports" ("created_at" DESC, "id") WHERE "handled_at" IS NULL;
CREATE INDEX "website_reports_gym_idx" ON "website_reports" ("gym_id");
