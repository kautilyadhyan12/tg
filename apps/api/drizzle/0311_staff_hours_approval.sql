-- Approving and correcting staff hours (spec Part 3 §19; ROADMAP Stage 2 item 32a-ii, 2027-01-02). Forward-only.
-- Hand-written; its journal entry is part of this commit.
--
-- `gym_staff_hours_approvals` is one press of Approve: whose hours (one person's, or everybody's when `user_id` is null),
-- for which days, and how much. An entry that is approved names it; an entry changed afterwards names none again.
-- `gym_staff_hours_changes` is one correction by an owner or whoever they allow: hours added, changed or removed, with the
-- reason. It has no link to the entry itself, which a removal deletes. `key` is one press, so a press sent twice is one.
CREATE TABLE "gym_staff_hours_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"approved_by" uuid NOT NULL,
	"user_id" uuid,
	"from_day" date NOT NULL,
	"to_day" date NOT NULL,
	"people" integer NOT NULL,
	"entries" integer NOT NULL,
	"minutes" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gym_staff_hours_approvals_key_uq" UNIQUE("gym_id","key"),
	CONSTRAINT "gym_staff_hours_approvals_days_check" CHECK ("from_day" <= "to_day"),
	CONSTRAINT "gym_staff_hours_approvals_counts_check" CHECK ("people" >= 1 AND "entries" >= "people" AND "minutes" >= 0),
	CONSTRAINT "gym_staff_hours_approvals_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "gym_staff_hours_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "gym_staff_hours_approvals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id")
);--> statement-breakpoint
CREATE TABLE "gym_staff_hours_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" uuid NOT NULL,
	"changed_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"work_day" date NOT NULL,
	"was_in" timestamp with time zone,
	"was_out" timestamp with time zone,
	"now_in" timestamp with time zone,
	"now_out" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gym_staff_hours_changes_key_uq" UNIQUE("gym_id","key"),
	CONSTRAINT "gym_staff_hours_changes_kind_check" CHECK ("kind" IN ('added','changed','removed')),
	CONSTRAINT "gym_staff_hours_changes_reason_check" CHECK (char_length("reason") BETWEEN 1 AND 200),
	CONSTRAINT "gym_staff_hours_changes_times_check" CHECK (
		("kind" = 'added') = ("was_in" IS NULL)
		AND ("kind" = 'removed') = ("now_in" IS NULL)
		AND ("now_in" IS NULL) = ("now_out" IS NULL)
		AND ("was_in" IS NOT NULL OR "was_out" IS NULL)
	),
	CONSTRAINT "gym_staff_hours_changes_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "gym_staff_hours_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id"),
	CONSTRAINT "gym_staff_hours_changes_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "users"("id")
);--> statement-breakpoint
CREATE INDEX "gym_staff_hours_changes_entry_idx" ON "gym_staff_hours_changes" ("entry_id","created_at");--> statement-breakpoint
CREATE INDEX "gym_staff_hours_changes_removed_idx" ON "gym_staff_hours_changes" ("gym_id","user_id","work_day") WHERE "kind" = 'removed';--> statement-breakpoint

ALTER TABLE "gym_staff_hours" ADD COLUMN "approval_id" uuid;--> statement-breakpoint
ALTER TABLE "gym_staff_hours" ADD CONSTRAINT "gym_staff_hours_approval_id_fk" FOREIGN KEY ("approval_id") REFERENCES "gym_staff_hours_approvals"("id");--> statement-breakpoint
-- An entry with no clock-out is never approved.
ALTER TABLE "gym_staff_hours" ADD CONSTRAINT "gym_staff_hours_approved_check" CHECK ("approval_id" IS NULL OR "clocked_out_at" IS NOT NULL);--> statement-breakpoint
-- Nobody works two shifts at once: no minute of a person's is ever counted twice. One still open holds every time after it
-- began. Clocking alone could not overlap; hours typed by somebody else can. The extension is 0079's.
ALTER TABLE "gym_staff_hours" ADD CONSTRAINT "gym_staff_hours_no_overlap" EXCLUDE USING gist (
	"gym_id" WITH =, "user_id" WITH =, tstzrange("clocked_in_at", "clocked_out_at") WITH &&
);--> statement-breakpoint
CREATE INDEX "gym_staff_hours_approval_idx" ON "gym_staff_hours" ("approval_id") WHERE "approval_id" IS NOT NULL;--> statement-breakpoint
-- What still waits, for the bell and the page.
CREATE INDEX "gym_staff_hours_waiting_idx" ON "gym_staff_hours" ("gym_id","work_day") WHERE "approval_id" IS NULL;--> statement-breakpoint

-- An eighteenth privilege, `hours.manage`: see, approve, correct and export everybody's hours. The owner by default (a NULL
-- set reads its role's defaults, which gain it in the code); the owner ticks it for anyone else. The list below is
-- `ORG_PRIVILEGES` in `@app/shared`, and `db.migration.test.ts` reads the deployed predicate against it.
ALTER TABLE "gym_staff" DROP CONSTRAINT "gym_staff_privileges_check";--> statement-breakpoint
ALTER TABLE "gym_staff" ADD CONSTRAINT "gym_staff_privileges_check" CHECK ("gym_staff"."privileges" IS NULL OR "gym_staff"."privileges" <@ ARRAY['members.read','codes.invite','codes.manage','members.confirm','members.remove','staff.manage','org.manage','billing.manage','attendance.read','schedule.manage','attendance.mark','leaderboard.manage','memberships.manage','posts.manage','reports.read','billing.members','plans.manage','hours.manage']::text[]);--> statement-breakpoint

-- An owner's stored set holds every tick an owner has: theirs gains this one too. 32a-i let whoever held `staff.manage`, an
-- owner alone, read everybody's hours.
UPDATE "gym_staff"
SET "privileges" = array_append("privileges", 'hours.manage')
WHERE "role" = 'owner'
  AND "privileges" IS NOT NULL
  AND NOT ("privileges" @> ARRAY['hours.manage']::text[]);
