-- A business's acceptance of KWAZO's Business Terms and Data Processing Agreement (ROADMAP Stage 4 item 15c). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- One row for each document and version a business accepted: which business, which document, which version, who accepted
-- it (an owner of the business) and when. The first acceptance of a version is the business's; a second owner pressing
-- Accept for the same version keeps the first row. A business made before 15c has no row, and its owners are asked.
-- The account stays linked as every staff record is: deleting the account leaves a tombstone, so the row then shows a
-- deleted account. The rows go with the business.
CREATE TABLE "gym_business_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_by" uuid NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_business_agreements_version_key" UNIQUE("gym_id","document","version"),
	CONSTRAINT "gym_business_agreements_document_check" CHECK ("document" IN ('business_terms','data_agreement')),
	CONSTRAINT "gym_business_agreements_version_check" CHECK ("version" ~ '^[0-9]{1,4}(\.[0-9]{1,4})?$')
);--> statement-breakpoint
ALTER TABLE "gym_business_agreements" ADD CONSTRAINT "gym_business_agreements_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_business_agreements" ADD CONSTRAINT "gym_business_agreements_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
