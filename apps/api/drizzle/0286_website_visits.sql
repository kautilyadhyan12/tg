-- Where a business's website visitors came from (ROADMAP Stage 2 item 29, Q4 with Q5; spec Part 3 §16.11). Hand-written, as
-- `0016` onwards are; its journal entry is part of this commit.
--
-- A number a day for each business and source: how many times its website was opened, and how many asked to join, from its
-- printed card, its card posted, its copied link, or anywhere else. No address, no device and nothing about a person is kept.
-- The day is the business's own, in its time zone. It goes with its business.
CREATE TABLE "website_visit_days" (
  "gym_id" uuid NOT NULL REFERENCES "gyms"("id") ON DELETE cascade,
  "day" date NOT NULL,
  "source" text NOT NULL,
  "opened" integer NOT NULL DEFAULT 0,
  "asked" integer NOT NULL DEFAULT 0,
  CONSTRAINT "website_visit_days_pk" PRIMARY KEY ("gym_id", "day", "source"),
  CONSTRAINT "website_visit_days_source_check" CHECK ("source" IN ('print','post','link','other')),
  CONSTRAINT "website_visit_days_counts_check" CHECK ("opened" >= 0 AND "asked" >= 0)
);--> statement-breakpoint
--
-- A printed QR is for good, so a business's website address, made from its name when it joined, never changes: the
-- database refuses it, whatever asks.
CREATE FUNCTION "gyms_slug_never_changes"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'a business''s website address never changes' USING ERRCODE = 'check_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "gyms_slug_never_changes" BEFORE UPDATE OF "slug" ON "gyms"
FOR EACH ROW WHEN (OLD."slug" IS DISTINCT FROM NEW."slug") EXECUTE FUNCTION "gyms_slug_never_changes"();--> statement-breakpoint
--
-- Online payment on a business's website (Kd, 2026-12-19): the lines visitors may pay for when they join from it, switched on
-- Your website and never by Sell in the app, which is the app's alone. Only a line with something to pay. What a business has
-- today is kept: its website took payment online for the lines sold in the app (Q7), and goes on doing so until switched off.
ALTER TABLE "gym_membership_types" ADD COLUMN "paid_on_website" boolean NOT NULL DEFAULT false;--> statement-breakpoint
UPDATE "gym_membership_types" SET "paid_on_website" = true WHERE "sold_in_app";--> statement-breakpoint
ALTER TABLE "gym_membership_types" ADD CONSTRAINT "gym_membership_types_paid_on_website_check"
  CHECK (NOT "paid_on_website" OR ("kind" IN ('recurring','one_time','pack') AND "price_minor" > 0));
