-- The email to a business's owners about a new version of KWAZO's Business Terms or Data Processing Agreement (ROADMAP
-- Stage 4 item 15d). Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- Numbered 0261: written as 0260, and `0260_weigh_ins_from_app` reached master first.
--
-- One row for each business, document and version: when a run claimed it to send, the day the email names (the new
-- version takes effect for that business from then on), and once it went, when and to how many owners. The addresses
-- are never kept. A run claims the row before it emails, so a second run never emails again; an email that went to
-- nobody deletes its claim, and the next run tries again with a new day. An owner it did not reach while it reached
-- another is kept by account id in `retry_owner_ids`, and later runs email them the same day while it is still 30 days
-- or more away; then the id goes. The rows go with the business.
CREATE TABLE "gym_business_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"claimed_at" timestamp with time zone NOT NULL,
	"takes_effect_on" date NOT NULL,
	"sent_at" timestamp with time zone,
	"recipients" integer,
	"retry_owner_ids" uuid[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "gym_business_notices_version_key" UNIQUE("gym_id","document","version"),
	CONSTRAINT "gym_business_notices_document_check" CHECK ("document" IN ('business_terms','data_agreement')),
	CONSTRAINT "gym_business_notices_version_check" CHECK ("version" ~ '^[0-9]{1,4}(\.[0-9]{1,4})?$'),
	CONSTRAINT "gym_business_notices_sent_check" CHECK (("sent_at" IS NULL) = ("recipients" IS NULL) AND ("recipients" IS NULL OR "recipients" > 0)),
	CONSTRAINT "gym_business_notices_retry_check" CHECK ("sent_at" IS NOT NULL OR cardinality("retry_owner_ids") = 0)
);--> statement-breakpoint
ALTER TABLE "gym_business_notices" ADD CONSTRAINT "gym_business_notices_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;
