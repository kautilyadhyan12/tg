-- A business's registered name and tax numbers, on its receipts (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-i,
-- 2026-12-25). Each save is a row of its own in `gym_tax_details`, never changed: `gyms.tax_details_id` is the one the
-- business has now, and each payment, refund and sale keeps the one it had as its row was written, so a receipt goes on
-- saying what was true on its day. Every key carries `gym_id`: the database itself refuses a receipt that points at
-- another business's numbers. Every receipt from before this has none. Forward-only. Hand-written, as `0016` onwards
-- are; its journal entry is part of this commit.
CREATE TABLE "gym_tax_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"registered_name" text,
	"numbers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_tax_details_gym_id_uq" UNIQUE("gym_id","id"),
	CONSTRAINT "gym_tax_details_name_check" CHECK ("registered_name" IS NULL OR char_length("registered_name") BETWEEN 1 AND 120),
	CONSTRAINT "gym_tax_details_numbers_check" CHECK (jsonb_typeof("numbers") = 'array' AND jsonb_array_length("numbers") <= 20),
	CONSTRAINT "gym_tax_details_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade
);--> statement-breakpoint
ALTER TABLE "gyms" ADD COLUMN "tax_details_id" uuid;--> statement-breakpoint
ALTER TABLE "gyms" ADD CONSTRAINT "gyms_tax_details_fk" FOREIGN KEY ("id","tax_details_id") REFERENCES "gym_tax_details"("gym_id","id");--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD COLUMN "tax_details_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD CONSTRAINT "gym_member_payments_tax_details_fk" FOREIGN KEY ("gym_id","tax_details_id") REFERENCES "gym_tax_details"("gym_id","id");--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD COLUMN "tax_details_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD CONSTRAINT "gym_member_refunds_tax_details_fk" FOREIGN KEY ("gym_id","tax_details_id") REFERENCES "gym_tax_details"("gym_id","id");--> statement-breakpoint
ALTER TABLE "gym_sales" ADD COLUMN "tax_details_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_sales" ADD CONSTRAINT "gym_sales_tax_details_fk" FOREIGN KEY ("gym_id","tax_details_id") REFERENCES "gym_tax_details"("gym_id","id");--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD COLUMN "tax_details_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD CONSTRAINT "gym_sale_refunds_tax_details_fk" FOREIGN KEY ("gym_id","tax_details_id") REFERENCES "gym_tax_details"("gym_id","id");
