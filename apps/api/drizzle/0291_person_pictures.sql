-- A person's own picture (ROADMAP Stage 5 item 44d; Kd, 2026-12-24): one a person, shown in their circle to the people of
-- a business they belong to. Its reports, and its being hidden from a business's members while the staff decide, are kept by
-- the person and the business, never by the one photo: changing or adding it again must not undo them. Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
CREATE TABLE "user_pictures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"picture_key" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_pictures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade,
	CONSTRAINT "user_pictures_user_uq" UNIQUE("user_id"),
	CONSTRAINT "user_pictures_storage_key_uq" UNIQUE("storage_key"),
	CONSTRAINT "user_pictures_type_check" CHECK ("content_type" IN ('image/jpeg','image/png','image/webp')),
	CONSTRAINT "user_pictures_size_check" CHECK ("byte_size" BETWEEN 1 AND 204800),
	CONSTRAINT "user_pictures_width_check" CHECK ("width" BETWEEN 1 AND 512),
	CONSTRAINT "user_pictures_height_check" CHECK ("height" BETWEEN 1 AND 512)
);--> statement-breakpoint
CREATE TABLE "user_picture_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"person_user_id" uuid NOT NULL,
	"picture_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "user_picture_reports_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "user_picture_reports_person_user_id_users_id_fk" FOREIGN KEY ("person_user_id") REFERENCES "users"("id") ON DELETE cascade,
	CONSTRAINT "user_picture_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade,
	CONSTRAINT "user_picture_reports_one_each_uq" UNIQUE("gym_id","picture_id","user_id"),
	CONSTRAINT "user_picture_reports_reason_check" CHECK ("reason" IN ('unkind','photo_of_someone','nudity','spam','other')),
	CONSTRAINT "user_picture_reports_note_check" CHECK (char_length("note") BETWEEN 1 AND 300)
);--> statement-breakpoint
CREATE INDEX "user_picture_reports_open_idx" ON "user_picture_reports" ("gym_id","person_user_id") WHERE "closed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "user_picture_reports_person_idx" ON "user_picture_reports" ("person_user_id");--> statement-breakpoint
CREATE INDEX "user_picture_reports_user_idx" ON "user_picture_reports" ("user_id");--> statement-breakpoint
CREATE TABLE "user_picture_holds" (
	"gym_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_picture_holds_pk" PRIMARY KEY("gym_id","user_id"),
	CONSTRAINT "user_picture_holds_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "user_picture_holds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX "user_picture_holds_user_idx" ON "user_picture_holds" ("user_id");
