-- A paper's own number where a country's law asks for a run with none skipped (spec Part 3 §14.9; ROADMAP Stage 2 item
-- 30a-ii, 2026-12-26). India: tax invoices (INV), bills of supply (BOS) and credit notes (CN) each count by themselves;
-- Spain: receipts (F) and refunds (R). `gym_paper_counts` is the last number given in each run of a business, moved
-- under the business's row lock in the transaction that writes the row, so a transaction rolled back gives its number
-- back. Each payment, refund and sale keeps its run and its number beside `receipt_number`, which stays the business's
-- one count for every paper. `gym_tax_details.gst_registration` is India's pick, kept by the day like the numbers.
-- Every paper from before this has no run. Forward-only. Hand-written; its journal entry is part of this commit.
ALTER TABLE "gym_tax_details" ADD COLUMN "gst_registration" text;--> statement-breakpoint
ALTER TABLE "gym_tax_details" ADD CONSTRAINT "gym_tax_details_gst_registration_check" CHECK ("gst_registration" IS NULL OR "gst_registration" IN ('registered', 'composition', 'not_registered'));--> statement-breakpoint
CREATE TABLE "gym_paper_counts" (
	"gym_id" uuid NOT NULL,
	"series" text NOT NULL,
	"issued" integer NOT NULL,
	CONSTRAINT "gym_paper_counts_pk" PRIMARY KEY("gym_id","series"),
	CONSTRAINT "gym_paper_counts_series_check" CHECK ("series" IN ('INV', 'BOS', 'CN', 'F', 'R')),
	CONSTRAINT "gym_paper_counts_issued_check" CHECK ("issued" >= 1),
	CONSTRAINT "gym_paper_counts_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade
);--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD COLUMN "paper_series" text;--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD COLUMN "paper_number" integer;--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD CONSTRAINT "gym_member_payments_paper_check" CHECK (("paper_series" IS NULL) = ("paper_number" IS NULL) AND ("paper_series" IS NULL OR ("paper_series" IN ('INV', 'BOS', 'F') AND "paper_number" >= 1)));--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD CONSTRAINT "gym_member_payments_paper_uq" UNIQUE("gym_id","paper_series","paper_number");--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD COLUMN "paper_series" text;--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD COLUMN "paper_number" integer;--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD CONSTRAINT "gym_member_refunds_paper_check" CHECK (("paper_series" IS NULL) = ("paper_number" IS NULL) AND ("paper_series" IS NULL OR ("paper_series" IN ('CN', 'R') AND "paper_number" >= 1)));--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD CONSTRAINT "gym_member_refunds_paper_uq" UNIQUE("gym_id","paper_series","paper_number");--> statement-breakpoint
ALTER TABLE "gym_sales" ADD COLUMN "paper_series" text;--> statement-breakpoint
ALTER TABLE "gym_sales" ADD COLUMN "paper_number" integer;--> statement-breakpoint
ALTER TABLE "gym_sales" ADD CONSTRAINT "gym_sales_paper_check" CHECK (("paper_series" IS NULL) = ("paper_number" IS NULL) AND ("paper_series" IS NULL OR ("paper_series" IN ('INV', 'BOS', 'F') AND "paper_number" >= 1)));--> statement-breakpoint
ALTER TABLE "gym_sales" ADD CONSTRAINT "gym_sales_paper_uq" UNIQUE("gym_id","paper_series","paper_number","line_no");--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD COLUMN "paper_series" text;--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD COLUMN "paper_number" integer;--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD CONSTRAINT "gym_sale_refunds_paper_check" CHECK (("paper_series" IS NULL) = ("paper_number" IS NULL) AND ("paper_series" IS NULL OR ("paper_series" IN ('CN', 'R') AND "paper_number" >= 1)));--> statement-breakpoint
ALTER TABLE "gym_sale_refunds" ADD CONSTRAINT "gym_sale_refunds_paper_uq" UNIQUE("gym_id","paper_series","paper_number");
