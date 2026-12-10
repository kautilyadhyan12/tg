-- How people reach a business from its own website (ROADMAP Stage 2 item 29, Q9-a; spec Part 3 §16.11). Hand-written, as
-- `0016` onwards are; its journal entry is part of this commit.
--
-- The address, phone and email stay where Settings keeps them (`gyms`), which members and emails read too. The page keeps
-- only whether it shows each: every tick off until the business presses it, so nobody's home address or own mobile is put
-- online by a tick nobody pressed, and WhatsApp only with the phone shown, since its link carries the number. The links
-- are each kept as the service's own address (`readPageLink` in packages/shared); these checks hold each to its own host
-- and its own form: a name with a letter or digit in it, %-codes only for letters of other languages, and a website with
-- nothing after a "?" or a "#".
ALTER TABLE "gym_pages" ADD COLUMN "show_address" boolean NOT NULL DEFAULT false, ADD COLUMN "show_phone" boolean NOT NULL DEFAULT false,
  ADD COLUMN "phone_whatsapp" boolean NOT NULL DEFAULT false, ADD COLUMN "show_email" boolean NOT NULL DEFAULT false,
  ADD COLUMN "instagram" text, ADD COLUMN "facebook" text, ADD COLUMN "tiktok" text, ADD COLUMN "youtube" text, ADD COLUMN "website" text;
--> statement-breakpoint
ALTER TABLE "gym_pages"
  ADD CONSTRAINT "gym_pages_whatsapp_check" CHECK (NOT "phone_whatsapp" OR "show_phone"),
  ADD CONSTRAINT "gym_pages_instagram_check" CHECK ("instagram" IS NULL OR "instagram" ~ '^https://www\.instagram\.com/(?=[A-Za-z0-9._]{1,30}/$)(?=[^/]*[A-Za-z0-9])[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*/$'),
  ADD CONSTRAINT "gym_pages_facebook_check" CHECK ("facebook" IS NULL OR (char_length("facebook") <= 300
    AND "facebook" ~ '^https://www\.facebook\.com/(profile\.php\?id=[0-9]{5,20}|([A-Za-z0-9._/-]|%[89A-Fa-f][0-9A-Fa-f])+)$'
    AND "facebook" ~ '[A-Za-z0-9][^/]*/?$')),
  ADD CONSTRAINT "gym_pages_tiktok_check" CHECK ("tiktok" IS NULL OR "tiktok" ~ '^https://((vm|vt)\.tiktok\.com/[A-Za-z0-9]{5,20}/|www\.tiktok\.com/t/[A-Za-z0-9]{5,20}/|www\.tiktok\.com/@(?=[A-Za-z0-9._]*[A-Za-z0-9])[A-Za-z0-9._]{0,23}[A-Za-z0-9_])$'),
  ADD CONSTRAINT "gym_pages_youtube_check" CHECK ("youtube" IS NULL OR (char_length("youtube") <= 300
    AND "youtube" ~ '^https://(www\.youtube\.com|youtu\.be)/(([A-Za-z0-9.@_/-]|%[89A-Fa-f][0-9A-Fa-f])+|watch\?v=[A-Za-z0-9_-]{11})$'
    AND "youtube" ~ '[A-Za-z0-9][^/]*/?$')),
  ADD CONSTRAINT "gym_pages_website_check" CHECK ("website" IS NULL OR (char_length("website") <= 300
    AND "website" ~ '^https://[a-z0-9.-]+\.[a-z0-9-]+/[^[:space:]?#]*$'));
