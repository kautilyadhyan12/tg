-- Time zones by the names every database knows (ROADMAP Stage 5 item 42; Kd, 2026-12-08: "THE APPLICATION BOTH WEB AND APP IS
-- BUILT FOR ENTIRE WORLD NOT ONLY INDIA"). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- IANA renames a zone now and then and keeps the old name as a link. Postgres images from 2026-12-08 on (Debian 13, which
-- leaves the old names to a package it does not install) refuse 113 of them, "Asia/Calcutta", "Europe/Kiev", "Asia/Saigon"
-- and "US/Eastern" among them, and every day worked out in one is an error. The server keeps today's name from now on
-- (`currentZoneName`, packages/shared/src/timeZones.ts); this rewrites the names already kept, in the eight places a zone is
-- kept, from the same list (`test/timeZones.migration.unit.test.ts` reads both). Only the spelling changes: each pair is
-- one zone on one clock. A name in other letters ("asia/calcutta") is rewritten too.
CREATE TEMP TABLE "zone_renames" ("old_name" text PRIMARY KEY, "new_name" text NOT NULL);
--> statement-breakpoint
INSERT INTO "zone_renames" ("old_name", "new_name") VALUES
  ('Africa/Asmera', 'Africa/Asmara'), ('America/Argentina/ComodRivadavia', 'America/Argentina/Catamarca'),
  ('America/Buenos_Aires', 'America/Argentina/Buenos_Aires'), ('America/Catamarca', 'America/Argentina/Catamarca'),
  ('America/Cordoba', 'America/Argentina/Cordoba'), ('America/Fort_Wayne', 'America/Indiana/Indianapolis'),
  ('America/Godthab', 'America/Nuuk'), ('America/Indianapolis', 'America/Indiana/Indianapolis'),
  ('America/Jujuy', 'America/Argentina/Jujuy'), ('America/Knox_IN', 'America/Indiana/Knox'),
  ('America/Louisville', 'America/Kentucky/Louisville'), ('America/Mendoza', 'America/Argentina/Mendoza'),
  ('America/Rosario', 'America/Argentina/Cordoba'), ('Antarctica/South_Pole', 'Antarctica/McMurdo'),
  ('Asia/Ashkhabad', 'Asia/Ashgabat'), ('Asia/Calcutta', 'Asia/Kolkata'), ('Asia/Choibalsan', 'Asia/Ulaanbaatar'),
  ('Asia/Chungking', 'Asia/Shanghai'), ('Asia/Dacca', 'Asia/Dhaka'), ('Asia/Katmandu', 'Asia/Kathmandu'),
  ('Asia/Macao', 'Asia/Macau'), ('Asia/Rangoon', 'Asia/Yangon'), ('Asia/Saigon', 'Asia/Ho_Chi_Minh'),
  ('Asia/Thimbu', 'Asia/Thimphu'), ('Asia/Ujung_Pandang', 'Asia/Makassar'), ('Asia/Ulan_Bator', 'Asia/Ulaanbaatar'),
  ('Atlantic/Faeroe', 'Atlantic/Faroe'), ('Australia/ACT', 'Australia/Sydney'),
  ('Australia/LHI', 'Australia/Lord_Howe'), ('Australia/NSW', 'Australia/Sydney'),
  ('Australia/North', 'Australia/Darwin'), ('Australia/Queensland', 'Australia/Brisbane'),
  ('Australia/South', 'Australia/Adelaide'), ('Australia/Tasmania', 'Australia/Hobart'),
  ('Australia/Victoria', 'Australia/Melbourne'), ('Australia/West', 'Australia/Perth'),
  ('Brazil/Acre', 'America/Rio_Branco'), ('Brazil/DeNoronha', 'America/Noronha'), ('Brazil/East', 'America/Sao_Paulo'),
  ('Brazil/West', 'America/Manaus'), ('CET', 'Europe/Brussels'), ('CST6CDT', 'America/Chicago'),
  ('Canada/Atlantic', 'America/Halifax'), ('Canada/Central', 'America/Winnipeg'), ('Canada/Eastern', 'America/Toronto'),
  ('Canada/Mountain', 'America/Edmonton'), ('Canada/Newfoundland', 'America/St_Johns'),
  ('Canada/Pacific', 'America/Vancouver'), ('Canada/Saskatchewan', 'America/Regina'),
  ('Canada/Yukon', 'America/Whitehorse'), ('Chile/Continental', 'America/Santiago'),
  ('Chile/EasterIsland', 'Pacific/Easter'), ('Cuba', 'America/Havana'), ('EET', 'Europe/Athens'),
  ('EST', 'America/Panama'), ('EST5EDT', 'America/New_York'), ('Egypt', 'Africa/Cairo'), ('Eire', 'Europe/Dublin'),
  ('Europe/Kiev', 'Europe/Kyiv'), ('Europe/Uzhgorod', 'Europe/Kyiv'), ('Europe/Zaporozhye', 'Europe/Kyiv'),
  ('GB', 'Europe/London'), ('GB-Eire', 'Europe/London'), ('GMT+0', 'Etc/GMT'), ('GMT-0', 'Etc/GMT'),
  ('GMT0', 'Etc/GMT'), ('Greenwich', 'Etc/GMT'), ('HST', 'Pacific/Honolulu'), ('Hongkong', 'Asia/Hong_Kong'),
  ('Iceland', 'Atlantic/Reykjavik'), ('Iran', 'Asia/Tehran'), ('Israel', 'Asia/Jerusalem'),
  ('Jamaica', 'America/Jamaica'), ('Japan', 'Asia/Tokyo'), ('Kwajalein', 'Pacific/Kwajalein'),
  ('Libya', 'Africa/Tripoli'), ('MET', 'Europe/Brussels'), ('MST', 'America/Phoenix'), ('MST7MDT', 'America/Denver'),
  ('Mexico/BajaNorte', 'America/Tijuana'), ('Mexico/BajaSur', 'America/Mazatlan'),
  ('Mexico/General', 'America/Mexico_City'), ('NZ', 'Pacific/Auckland'), ('NZ-CHAT', 'Pacific/Chatham'),
  ('Navajo', 'America/Denver'), ('PRC', 'Asia/Shanghai'), ('PST8PDT', 'America/Los_Angeles'),
  ('Pacific/Enderbury', 'Pacific/Kanton'), ('Pacific/Ponape', 'Pacific/Pohnpei'), ('Pacific/Truk', 'Pacific/Chuuk'),
  ('Poland', 'Europe/Warsaw'), ('Portugal', 'Europe/Lisbon'), ('ROC', 'Asia/Taipei'), ('ROK', 'Asia/Seoul'),
  ('Singapore', 'Asia/Singapore'), ('Turkey', 'Europe/Istanbul'), ('UCT', 'Etc/UTC'),
  ('US/Alaska', 'America/Anchorage'), ('US/Aleutian', 'America/Adak'), ('US/Arizona', 'America/Phoenix'),
  ('US/Central', 'America/Chicago'), ('US/East-Indiana', 'America/Indiana/Indianapolis'),
  ('US/Eastern', 'America/New_York'), ('US/Hawaii', 'Pacific/Honolulu'), ('US/Indiana-Starke', 'America/Indiana/Knox'),
  ('US/Michigan', 'America/Detroit'), ('US/Mountain', 'America/Denver'), ('US/Pacific', 'America/Los_Angeles'),
  ('US/Samoa', 'Pacific/Pago_Pago'), ('Universal', 'Etc/UTC'), ('W-SU', 'Europe/Moscow'), ('WET', 'Europe/Lisbon'),
  ('Zulu', 'Etc/UTC');
--> statement-breakpoint
UPDATE "users" SET "timezone" = z."new_name" FROM "zone_renames" z WHERE lower("users"."timezone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "gyms" SET "timezone" = z."new_name" FROM "zone_renames" z WHERE lower("gyms"."timezone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "workouts" SET "time_zone" = z."new_name" FROM "zone_renames" z WHERE lower("workouts"."time_zone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "runs" SET "time_zone" = z."new_name" FROM "zone_renames" z WHERE lower("runs"."time_zone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "app_workouts" SET "time_zone" = z."new_name" FROM "zone_renames" z WHERE lower("app_workouts"."time_zone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "weekly_challenges" SET "time_zone" = z."new_name" FROM "zone_renames" z WHERE lower("weekly_challenges"."time_zone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "step_days" SET "zone" = z."new_name" FROM "zone_renames" z WHERE lower("step_days"."zone") = lower(z."old_name");
--> statement-breakpoint
UPDATE "app_minutes" SET "zone" = z."new_name" FROM "zone_renames" z WHERE lower("app_minutes"."zone") = lower(z."old_name");
--> statement-breakpoint
DROP TABLE "zone_renames";
