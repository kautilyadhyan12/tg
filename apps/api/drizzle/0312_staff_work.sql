-- The classes and personal training sessions each person on the staff gave, beside their hours (spec Part 3 §19; ROADMAP
-- Stage 2 item 32b-i, 2027-01-02). Forward-only. Hand-written; its journal entry is part of this commit.
--
-- `confirmed_at` and `confirmed_by`: once a class has started, staff said how it stands: it took place, and who taught it,
-- or, with its status cancelled, it did not. `covered_for_user_id`: whose class it was before somebody else took it.
-- `attendance_left`: nobody will be asked again who attended.
-- `marked_by`: who marked a personal training session Attended or No-show. Every column is null, or false, for what is there
-- now, so nothing that exists changes. The index finds one person's classes, and whether a business names coaches at all.
ALTER TABLE "gym_class_sessions" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gym_class_sessions" ADD COLUMN "confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "gym_class_sessions" ADD COLUMN "covered_for_user_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_class_sessions" ADD COLUMN "attendance_left" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gym_class_sessions" ADD CONSTRAINT "gym_class_sessions_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "gym_class_sessions" ADD CONSTRAINT "gym_class_sessions_covered_for_user_id_users_id_fk" FOREIGN KEY ("covered_for_user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "gym_class_sessions_coach_idx" ON "gym_class_sessions" ("gym_id","coach_user_id","starts_at") WHERE "coach_user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "gym_pt_appointments" ADD COLUMN "marked_by" uuid;--> statement-breakpoint
ALTER TABLE "gym_pt_appointments" ADD CONSTRAINT "gym_pt_appointments_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "users"("id") ON DELETE set null;
