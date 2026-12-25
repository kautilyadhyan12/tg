-- A photo that was taken away stays away (ROADMAP Stage 5 items 44d, 44e; the feature's data-integrity pass, 2026-12-25). The
-- phone's key of every picture a person has had, so that a late copy of the request that added one does not bring it back.
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
CREATE TABLE "user_picture_keys" (
	"user_id" uuid NOT NULL,
	"picture_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_picture_keys_pk" PRIMARY KEY("user_id","picture_key"),
	CONSTRAINT "user_picture_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade
);--> statement-breakpoint
INSERT INTO "user_picture_keys" ("user_id", "picture_key", "created_at") SELECT "user_id", "picture_key", "created_at" FROM "user_pictures";
