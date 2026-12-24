-- A member's photo is checked before anybody sees it (ROADMAP Stage 5 item 44e; Kd, 2026-12-24). One the check refuses is not
-- kept, unless its person asks the staff: then the post, or their own picture, waits hidden from the moment kept here.
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Apart from `hidden_at` and `user_picture_holds`, which are the reports' and end when those are answered or their reporter's
-- account is deleted: neither may show a photo the check refused.
ALTER TABLE "gym_posts" ADD COLUMN "photos_asked_at" timestamp with time zone,
  ADD CONSTRAINT "gym_posts_photos_asked_check" CHECK ("photos_asked_at" IS NULL OR "by_member");--> statement-breakpoint
CREATE INDEX "gym_posts_photos_asked_idx" ON "gym_posts" ("gym_id","photos_asked_at") WHERE "photos_asked_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "user_pictures" ADD COLUMN "asked_at" timestamp with time zone;--> statement-breakpoint
-- A business whose staff have allowed the picture; for its own members only, and gone with the picture.
CREATE TABLE "user_picture_allows" (
	"gym_id" uuid NOT NULL,
	"picture_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_picture_allows_pk" PRIMARY KEY("gym_id","picture_id"),
	CONSTRAINT "user_picture_allows_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "user_picture_allows_picture_id_user_pictures_id_fk" FOREIGN KEY ("picture_id") REFERENCES "user_pictures"("id") ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX "user_picture_allows_picture_idx" ON "user_picture_allows" ("picture_id");
