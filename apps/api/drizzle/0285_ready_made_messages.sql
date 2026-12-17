-- Ready-made messages (ROADMAP Stage 2 item 28, 28b with 28c; spec Part 3 §16.10). Hand-written, as `0016` onwards are; its
-- journal entry is part of this commit.
--
-- Each message to a group says its kind: a notice, what a member needs to know, which always goes; or news, an offer or
-- greeting, of which one member gets at most 3 a week from one business. A message sent before this has no kind (NULL):
-- it counts as news, as spec §16.10 says, and Sent messages shows it with no kind, since nobody said what it was.
ALTER TABLE "gym_group_messages" ADD COLUMN "kind" text;
ALTER TABLE "gym_group_messages" ADD CONSTRAINT "gym_group_messages_kind_check" CHECK ("kind" IN ('notice','news'));
--
-- A business's own ready-made messages (28c): Save as ready-made in the Send message box keeps the words under a title the
-- business gives it, with its kind. Its words may hold a "[day]" for staff to fill in at the send. They go with the
-- business; who saved one is the business's record, kept as NULL when their account goes. One title once a business.
CREATE TABLE "gym_ready_made_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "gym_id" uuid NOT NULL REFERENCES "gyms"("id") ON DELETE cascade,
  "title" text NOT NULL,
  "kind" text NOT NULL,
  "body" text NOT NULL,
  "saved_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "gym_ready_made_messages_kind_check" CHECK ("kind" IN ('notice','news')),
  CONSTRAINT "gym_ready_made_messages_title_check" CHECK (char_length("title") BETWEEN 1 AND 60),
  CONSTRAINT "gym_ready_made_messages_body_check" CHECK (char_length("body") BETWEEN 1 AND 500)
);
CREATE UNIQUE INDEX "gym_ready_made_messages_title_uq" ON "gym_ready_made_messages" ("gym_id", lower("title"));
