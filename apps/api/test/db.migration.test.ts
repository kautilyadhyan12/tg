// P0.3 migration/seed proof (runs against a real Postgres — Neon branch).
// Requires DATABASE_URL pointing at a database that has had `pnpm --filter api
// migrate` applied. Skips visibly when unset so unit CI stays green; the
// migration CI job / local Neon-branch run is where this executes.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { seed } from "../src/db/seed.js";
import { currentWeightKg } from "../src/modules/nutrition/repo.js";
import {
  GYM_CHEER_PRESETS,
  GYM_NUDGE_PRESETS,
  ORG_PRIVILEGES,
  consentLogPurposeSchema,
  dietSchema,
  equipmentSchema,
  fitnessGoalSchema,
  orgTypeSchema,
  weightGoalSchema,
  MEMBER_FILE_MAX_BYTES,
  MEMBER_LIST_PHONE_E164,
  memberListEntrySourceSchema,
  memberListModeSchema,
  memberListUploadStatusSchema,
} from "@app/shared";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

d("0001_init on a real database", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 2 });

  it("created every Part 4 §2 table", async () => {
    const expected = [
      "users", "auth_identities", "refresh_tokens",
      "gyms", "gym_codes", "gym_members", "gym_staff",
      "plans", "subscriptions", "invoices", "webhook_events",
      "exercises", "exercise_definitions", "definition_bundles",
      "workouts", "workout_sets", "workout_templates",
      "meal_logs", "user_dishware", "meal_log_corrections", "body_measurements",
      "streaks", "training_weeks", "achievements", "user_achievements", "challenges",
      "challenge_participants", "leaderboard_snapshots",
      "runs", "saved_routes", "run_schedules", "geo_cache",
      "usage_daily", "api_cost_events",
      "org_daily_stats", "gym_usage_reports",
      "push_tokens", "feature_flags", "audit_log", "trace_samples",
    ];
    const rows = await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    const present = new Set(rows.map((r) => r["tablename"] as string));
    for (const t of expected) {
      expect(present.has(t), `missing table: ${t}`).toBe(true);
    }
    const views = await sql`SELECT viewname FROM pg_views WHERE schemaname = 'public'`;
    expect(views.map((v) => v["viewname"] as string)).toContain("org_member_stats");
  });

  it("0005 adds meal origin with a default and strict CHECK", async () => {
    const columns = await sql`
      SELECT column_default, is_nullable FROM information_schema.columns
      WHERE table_schema='public' AND table_name='meal_logs' AND column_name='origin'`;
    expect(columns[0]?.["column_default"]).toContain("manual");
    expect(columns[0]?.["is_nullable"]).toBe("NO");
    const owner = await sql<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('p26a-origin-check') RETURNING id`;
    const ownerId = owner[0]?.id;
    if (ownerId === undefined) throw new Error("origin-check fixture insert failed");
    await expect(sql`INSERT INTO meal_logs
      (user_id,taken_at,items,kcal_point,kcal_low,kcal_high,portion_source,nutrition_sources,calc_version,origin)
      VALUES (${ownerId},now(),'[]',0,0,0,'default',ARRAY['curated'],1,'invalid')`).rejects.toMatchObject({ code: "23514" });
    await sql`DELETE FROM users WHERE id=${ownerId}`;
  });

  it("0006 adds user_fitness_profiles: 1:1 PK, ported CHECKs, cascade", async () => {
    // 1:1 with users — user_id IS the PK, no surrogate id.
    const pk = await sql`
      SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'user_fitness_profiles'::regclass AND i.indisprimary`;
    expect(pk.map((r) => r["attname"] as string)).toEqual(["user_id"]);

    const owner = await sql<{ id: string }[]>`
      INSERT INTO users (display_name) VALUES ('ofp-ddl-check') RETURNING id`;
    const ownerId = owner[0]?.id;
    if (ownerId === undefined) throw new Error("fitness-profile fixture insert failed");

    // Each CHECK holds the value set ported from the old Mongo model.
    for (const [col, bad] of [
      ["gender", "yes"],
      ["fitness_level", "expert"],
      ["preferred_workout_time", "midnight"],
    ] as const) {
      await expect(
        sql`INSERT INTO user_fitness_profiles (user_id, ${sql(col)}) VALUES (${ownerId}, ${bad})`,
      ).rejects.toMatchObject({ code: "23514" });
    }

    // NULL passes every CHECK — the wizard may save a partial profile.
    await sql`INSERT INTO user_fitness_profiles (user_id) VALUES (${ownerId})`;
    const defaulted = await sql`
      SELECT onboarding_completed FROM user_fitness_profiles WHERE user_id = ${ownerId}`;
    expect(defaulted[0]?.["onboarding_completed"]).toBe(false);

    // FK is ON DELETE CASCADE. NB this fires on a HARD delete only; Part 4 §5.2
    // tombstones the users row instead, so the Day-14 worker must delete this
    // table explicitly (DECISIONS 2026-07-15).
    await sql`DELETE FROM users WHERE id = ${ownerId}`;
    const orphans = await sql<{ n: string }[]>`
      SELECT count(*)::text AS n FROM user_fitness_profiles WHERE user_id = ${ownerId}`;
    expect(orphans[0]?.n).toBe("0");
  });

  // 120s: two full seed passes = many sequential round-trips over a WAN
  // pooler; 30s flaked once under load (P2.5a PROVE) — headroom, not a bug.
  //
  // THE BOOK ASSERTED HERE IS THE RULED ONE, and every number is traceable:
  //  · gym bands — RULINGS 2026-09-22 (up to 200 $79 · 500 $129 · 1,000 $199 ·
  //    1,500 $279 · 2,000 $379, the top band 2,000 since 2026-09-24) and 2026-09-24 (India's fixed rupees, raised to
  //    cover GST once registered).
  //  · seat_cap IS the band boundary in code (:17902 §4) — a cap asserted
  //    nowhere was how the old book stayed stale through two rulings.
  //  · individuals — $10 in every country, no trial (RULINGS 2026-09-22);
  //    yearly = 11x monthly (Kd, 2026-08-25). The rupee plan is retired.
  //  · gym trial 15 days — Kd, 2026-12-16 (rulings/2026-12-16-4a-i.md; 10 since RULINGS 2026-09-23 before).
  //  · scan/route allowances — paid 20/day, gym member 7/day, free 1/day
  //    (RULINGS 2026-09-15, 2026-09-22) and route_gen 2/day.
  it("seed is idempotent and matches the ruled price book", { timeout: 120_000 }, async () => {
    type PlanRow = {
      code: string;
      price_minor: number;
      currency: string;
      interval: string;
      seat_cap: number | null;
      trial_days: number;
      rank: number;
      active: boolean;
      entitlements: Record<string, unknown>;
      member_entitlements: Record<string, unknown> | null;
    };
    // EVERY READ IN THIS TEST IS SCOPED TO THE ROWS THE SEED OWNS, and that is
    // a CLASS fix rather than a one-line one (:1239).
    //
    // Round 2's Low-1 named the active-codes assertion below; running this file
    // together with `orgs.routes.test.ts` then failed HERE instead, on
    // `expected 22 to be 21` — the idempotency comparison counting that suite's
    // temporary `zz_orgs_cap1` row, which appeared between the two reads. Same
    // defect, one line up, found only because the two suites were run in ONE
    // invocation rather than separately. Nine files seed against one shared
    // database (:13746) and this file is one of the two that assert global
    // shape, so anything unscoped here is a race waiting for a parallel run.
    //
    // The scope is the seed's own naming convention, written out literally
    // rather than derived from `planRows` — a test whose inputs and subject
    // share a source proves only that the source is self-consistent (:3610).
    const readBook = async (): Promise<Map<string, PlanRow>> => {
      const rows = await sql<PlanRow[]>`
        SELECT code, price_minor, currency, "interval", seat_cap, trial_days, rank,
               active, entitlements, member_entitlements
        FROM plans
        WHERE code = 'free' OR code LIKE 'pro\_%' OR code LIKE 'org\_%'
        ORDER BY code`;
      return new Map(rows.map((r) => [r.code, r]));
    };

    // THE TEST BUILDS ITS OWN LEGACY ROW, and this is not housekeeping — it is
    // what makes the retirement OBSERVABLE ON ANY DATABASE.
    //
    // The retirement is an UPDATE, so it can only switch off a row that already
    // exists. On a database that never ran the old seed there is nothing to
    // retire, the statement matches nothing, and deleting it changes NOTHING —
    // measured: mutant O111 is RED against a database carrying the six legacy
    // rows and **ALIVE against a fresh one**. A guarantee whose verdict depends
    // on which database you point at is a guarantee nobody can rely on, and the
    // fresh-database ALIVE would read as "the retirement has no test" to the
    // next chat (:5104 F5, from the fixture side).
    //
    // So the precondition is created here rather than inherited: one real
    // legacy code, ACTIVE, with the pre-ruling price and cap it genuinely had.
    // That is exactly the state a long-lived database is in, and after seeding
    // it must come back inactive.
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, "interval",
                         seat_cap, trial_days, rank, entitlements, member_entitlements, active)
      VALUES ('org_micro', 'org', 'plan.org_micro', 99900, 'INR', 'month',
              25, 7, 10, '{}'::jsonb, '{}'::jsonb, true)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    // The same for the retired rupee individual plan, which a fresh database
    // never holds.
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, "interval",
                         seat_cap, trial_days, rank, entitlements, active)
      VALUES ('pro_in_m', 'consumer', 'plan.pro_in_m', 44900, 'INR', 'month',
              NULL, 7, 10, '{}'::jsonb, true)
      ON CONFLICT (code) DO UPDATE SET active = true`;

    await seed(url ?? "");
    const first = await readBook();
    await seed(url ?? "");
    const byCode = await readBook();
    // Idempotency is about the CONTENT, not the row count: a second pass that
    // repriced a row would have kept the count identical.
    expect(byCode.size).toBe(first.size);
    for (const [code, row] of first) expect(byCode.get(code), code).toEqual(row);

    const row = (code: string): PlanRow => {
      const r = byCode.get(code);
      expect(r, `missing plan ${code}`).toBeDefined();
      if (r === undefined) throw new Error(`missing plan ${code}`);
      return r;
    };
    const day = (limit: number) => ({ window: "day", limit });

    // ---- consumer -------------------------------------------------------
    const consumer: [string, number, string, string, number][] = [
      // code, price_minor, currency, interval, trial_days
      ["free", 0, "USD", "month", 0],
      ["pro_us_m", 799, "USD", "month", 0],
      ["pro_us_y", 6999, "USD", "year", 0],
    ];
    for (const [code, minor, currency, interval, trialDays] of consumer) {
      const r = row(code);
      expect(r.price_minor, `${code} price`).toBe(minor);
      expect(r.currency, `${code} currency`).toBe(currency);
      expect(r.interval, `${code} interval`).toBe(interval);
      expect(r.trial_days, `${code} trial days`).toBe(trialDays);
      expect(r.seat_cap, `${code} is not an org plan`).toBeNull();
      expect(r.active, `${code} active`).toBe(true);
    }
    expect(row("free").rank).toBe(0);
    expect(row("pro_us_m").rank).toBe(10);
    expect(row("pro_in_m").active, "the seed must retire the rupee individual plan").toBe(false);

    // ---- gym bands, both books -------------------------------------------
    // The dollar list's members get 7 photo scans a day; India's own list's 3 (Kd, 2026-12-09; 4b-i).
    const bands: [string, number, string, number, number][] = [
      // code, price_minor, currency, seat_cap, member scans a day
      ["org_s50_us_m", 3900, "USD", 50, 7],
      ["org_s100_us_m", 5900, "USD", 100, 7],
      ["org_b1_us_m", 7900, "USD", 200, 7],
      ["org_b2_us_m", 12900, "USD", 500, 7],
      ["org_b3_us_m", 19900, "USD", 1000, 7],
      ["org_b4_us_m", 27900, "USD", 1500, 7],
      ["org_b5_us_m", 37900, "USD", 2000, 7],
      ["org_s50_in_m", 79900, "INR", 50, 3],
      ["org_s100_in_m", 109900, "INR", 100, 3],
      ["org_s200_in_m", 149900, "INR", 200, 3],
      ["org_s500_in_m", 349900, "INR", 500, 3],
      ["org_s1000_in_m", 649900, "INR", 1000, 3],
    ];
    for (const [code, minor, currency, seatCap, scans] of bands) {
      const r = row(code);
      expect(r.price_minor, `${code} price`).toBe(minor);
      expect(r.currency, `${code} currency`).toBe(currency);
      expect(r.seat_cap, `${code} seat cap`).toBe(seatCap);
      expect(r.interval, `${code} interval`).toBe("month");
      expect(r.trial_days, `${code} trial days`).toBe(15);
      expect(r.rank, `${code} rank`).toBe(10);
      expect(r.active, `${code} active`).toBe(true);
      expect(r.member_entitlements?.["meal_scan"], `${code} member scans`).toEqual(day(scans));
    }

    // WHAT A GYM CAN BE SOLD IS EXACTLY THESE TWELVE, AND THIS IS THE ASSERTION
    // WITH THE MOST TEETH IN THE FILE. It fails three different ways at once:
    // a book that is ABSENT (the state this card found — no USD org row had
    // ever been seeded), an EXTRA active row (a retirement that did not stick,
    // or a code accidentally listed in both the seed and the retired list), and
    // a code that quietly changed name.
    //
    // **It replaced a per-code check of the six RETIRED rows, and the reason is
    // the T3 round-1 Critical (:5104's shape, one layer out): that check
    // required those rows to EXIST, and on a database that never held them the
    // retirement is an UPDATE matching nothing.** Six tests passed only because
    // the dev machine's database still carried pre-card rows — true of a RUN,
    // false of the code (:13746).
    //
    // **SCOPED TO THE SEED'S OWN `org_` NAMESPACE — round-2 Low-1, and it is a
    // RACE the first version could lose.** `orgs.routes.test.ts` creates a
    // one-seat plan `zz_orgs_cap1` for the length of its run, so an unscoped
    // count sees ELEVEN while that suite is running: nine files seed against
    // one shared database (:13746), and this is the second assertion in this
    // file to be caught by that. **Reproduced rather than reasoned: with that
    // row present this line failed, `received` ending `"zz_orgs_cap1"`.** It
    // also reddened the mutation harness's control, aborting a sweep before it
    // began. The prefix keeps every tooth — an absent book, an extra `org_`
    // row, a rename, a retirement that did not stick — while ignoring rows the
    // seed does not own.
    //
    // **CONSEQUENCE, so the next person naming a plan knows: the `org_` prefix
    // is now load-bearing.** An org plan seeded under a different prefix would
    // be invisible here. Every ruled code has it, and the seed builds them from
    // one template, so the convention is cheap to keep.
    const activeOrgCodes = await sql<{ code: string }[]>`
      SELECT code FROM plans
      WHERE audience = 'org' AND active AND code LIKE 'org\_%'
      ORDER BY code`;
    expect(activeOrgCodes.map((r) => r.code)).toEqual([
      "org_b1_us_m", "org_b2_us_m", "org_b3_us_m", "org_b4_us_m", "org_b5_us_m",
      "org_s1000_in_m", "org_s100_in_m", "org_s100_us_m", "org_s200_in_m", "org_s500_in_m",
      "org_s50_in_m", "org_s50_us_m",
    ]);
    // The 2026-09-23 rupee list is switched off, never deleted (4b-i): a database that held it still holds every row,
    // none of them on sale. On a database that never had it (GitHub's) there is nothing to switch off.
    const oldRupees = await sql<{ code: string; active: boolean }[]>`
      SELECT code, active FROM plans WHERE code IN ('org_b1_in_m','org_b2_in_m','org_b3_in_m','org_b4_in_m','org_b5_in_m')`;
    expect(oldRupees.filter((r) => r.active).map((r) => r.code), "an old rupee size on sale").toEqual([]);
    // The legacy row this test switched ON above must have been switched back
    // OFF by the seed — the retirement's own subject, named directly so the
    // failure says "the retirement did not fire" rather than "expected 11 codes".
    expect(row("org_micro").active, "the seed must retire a legacy plan row").toBe(false);

    // ---- allowances -------------------------------------------------------
    expect(row("pro_us_m").entitlements["meal_scan"], "paid scans").toEqual(day(15));
    expect(row("pro_us_m").entitlements["route_gen"], "paid routes").toEqual(day(2));
    expect(row("free").entitlements["meal_scan"], "free scans").toEqual({ window: "month", limit: 3 });
  });

  it("subs_one_live_uq rejects a second live subscription (23505)", async () => {
    const [user] = await sql`
      INSERT INTO users (display_name) VALUES ('uq-test') RETURNING id`;
    const [plan] = await sql`SELECT id FROM plans WHERE code = 'pro_us_m'`;
    const userId = user?.["id"] as string;
    const planId = plan?.["id"] as string;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('user', ${userId}, ${planId}, 'active', 'razorpay')`;
    let code = "";
    try {
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
        VALUES ('user', ${userId}, ${planId}, 'trialing', 'razorpay')`;
    } catch (e) {
      code = (e as { code?: string }).code ?? "";
    }
    expect(code).toBe("23505");
    // A non-live (canceled) row for the same owner is allowed — history stacks.
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('user', ${userId}, ${planId}, 'canceled', 'razorpay')`;
  });

  it("gym_members_live_uq blocks duplicate live membership but allows rejoin", async () => {
    const [owner] = await sql`INSERT INTO users (display_name) VALUES ('owner') RETURNING id`;
    const [member] = await sql`INSERT INTO users (display_name) VALUES ('member') RETURNING id`;
    const ownerId = owner?.["id"] as string;
    const memberId = member?.["id"] as string;
    const [gym] = await sql`
      INSERT INTO gyms (slug, name, owner_user_id)
      VALUES (${`uq-gym-${Date.now().toString()}`}, 'UQ Gym', ${ownerId}) RETURNING id`;
    const gymId = gym?.["id"] as string;
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${memberId})`;
    let code = "";
    try {
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${memberId})`;
    } catch (e) {
      code = (e as { code?: string }).code ?? "";
    }
    expect(code).toBe("23505");
    // Leave, then rejoin: history rows stack (Part 4 §3.2).
    await sql`
      UPDATE gym_members SET removed_at = now()
      WHERE gym_id = ${gymId} AND user_id = ${memberId} AND removed_at IS NULL`;
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${memberId})`;
    const rows = await sql`
      SELECT count(*)::int AS n FROM gym_members
      WHERE gym_id = ${gymId} AND user_id = ${memberId}`;
    expect(rows[0]?.["n"]).toBe(2);
  });

  // T3 round 1 F4 — the "belt" had no test. Every rejection in
  // workouts.sync.test.ts is Zod's, returning 400 before the DB is reached, so
  // nothing proved these three constraints existed, let alone bit. That absence
  // is precisely why F1 and F2 shipped: the card claimed "enforced twice" while
  // one of the two enforcements was wrong and the other was missing. These go
  // straight at the table, past every schema.
  it("0009 workout_sets CHECKs bite at the DB, not just at Zod", async () => {
    // R2 minor: clean BOTH fixtures up front, not only after. A run that dies
    // mid-test used to leak this user row, and the next run then failed on the
    // leftover instead of on the thing under test.
    await sql`DELETE FROM workouts WHERE user_id IN
      (SELECT id FROM users WHERE display_name = 'log-only-ddl-check')`;
    await sql`DELETE FROM users WHERE display_name = 'log-only-ddl-check'`;
    const owner = await sql<{ id: string }[]>`
      INSERT INTO users (display_name) VALUES ('log-only-ddl-check') RETURNING id`;
    const userId = owner[0]?.id;
    if (userId === undefined) throw new Error("log-only fixture insert failed");
    const ex = await sql<{ id: string }[]>`SELECT id FROM exercises WHERE slug = 'squat'`;
    const exerciseId = ex[0]?.id;
    if (exerciseId === undefined) throw new Error("squat must be seeded for this test");

    const workoutId = "dddddddd-1111-4111-8111-00000000dd01";
    // Clean BEFORE, not only after: a run that fails mid-test leaves the row
    // behind and every later run then dies on the PK instead of on the thing
    // under test — a fixture failure wearing the costume of a real one.
    await sql`DELETE FROM workouts WHERE id = ${workoutId}`;
    await sql`
      INSERT INTO workouts (id, user_id, started_at, platform, engine_version,
                            sets_count, total_reps, duration_ms)
      VALUES (${workoutId}, ${userId}, now(), 'web', '1.0.0', 0, 0, 0)`;

    /** One set row. Columns are listed explicitly rather than via the dynamic
     *  `sql({…})` helper, which cannot type `rep_scores` as smallint[]. */
    const insertSet = (
      setIndex: number,
      c: {
        mode?: string | null;
        reps?: number;
        avgFormScore?: number | null;
        repScores?: number[] | null;
        faultCounts?: Record<string, number>;
        engineVersion?: string | null;
        definitionVersion?: number | null;
      },
    ) => sql`
      INSERT INTO workout_sets (workout_id, user_id, exercise_id, started_at,
                                set_index, mode, reps, duration_ms,
                                avg_form_score, rep_scores, fault_counts,
                                engine_version, definition_version)
      VALUES (${workoutId}, ${userId}, ${exerciseId}, now(), ${setIndex},
              ${c.mode ?? null}, ${c.reps ?? 0}, 1000, ${c.avgFormScore ?? null},
              ${c.repScores ?? null}::smallint[],
              ${sql.json(c.faultCounts ?? {})}, ${c.engineVersion ?? null},
              ${c.definitionVersion ?? null})`;

    // R2-F2: every case names the constraint it expects. Without that, case 5
    // below was rejected by the PROVENANCE check, not the log-only one — so the
    // three score clauses of log_only_unscored_check could be deleted with the
    // suite still green. A rejection is only evidence for the rule that caused it.
    const rejects = (p: Promise<unknown>, constraint: string) =>
      expect(p).rejects.toMatchObject({ code: "23514", constraint_name: constraint });

    // mode_check: only the two ruled values exist.
    await rejects(insertSet(1, { mode: "guessed" }), "workout_sets_mode_check");

    // engine_provenance_check — F1's exact bypass: a fully SCORED set with NO
    // provenance and NO mode. The first version of this constraint accepted it,
    // because `NULL IS DISTINCT FROM 'engine'` is TRUE.
    await rejects(
      insertSet(2, { avgFormScore: 90, repScores: [90, 91] }),
      "workout_sets_engine_provenance_check",
    );
    // …and with mode declared, which the first version DID catch.
    await rejects(
      insertSet(3, { mode: "engine", avgFormScore: 90 }),
      "workout_sets_engine_provenance_check",
    );
    // R2-F3: a FAULT LIST is score evidence too, and was NOT covered — a row
    // with faults and no provenance was accepted until round 2.
    await rejects(
      insertSet(9, { faultCounts: { shallow_depth: 3 } }),
      "workout_sets_engine_provenance_check",
    );

    // log_only_unscored_check — F2's exact bypass: "nothing analysed this, and
    // here is the engine that analysed it". The first version accepted it.
    await rejects(
      insertSet(4, { mode: "log_only", engineVersion: "1.0.0", definitionVersion: 1 }),
      "workout_sets_log_only_unscored_check",
    );

    // The three SCORE clauses of log_only_unscored_check need the sibling out of
    // the way to be provable. A log-only row carrying a score ALSO lacks
    // provenance, so engine_provenance_check rejects it first and Postgres
    // reports THAT name — which is how round 2 found these three clauses had no
    // assertion of their own.
    //
    // Rather than drop the sibling (DDL inside a transaction takes a lock and
    // starved the pool), the DEPLOYED predicate is fetched from the catalog and
    // evaluated on its own against candidate rows. This runs the real
    // constraint expression — not a copy of it, which would drift — and needs
    // no locks, no transaction and no writes.
    const [defRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'workout_sets'::regclass
        AND conname = 'workout_sets_log_only_unscored_check'`;
    const predicate = defRow?.def.replace(/^CHECK\s*/i, "");
    if (predicate === undefined) throw new Error("log_only_unscored_check is not on the table");

    /** Evaluate the deployed predicate against one hypothetical row. */
    const holds = async (row: {
      avg_form_score: number | null;
      rep_scores: number[] | null;
      fault_counts: Record<string, number>;
    }): Promise<boolean | null> => {
      const [r] = await sql<{ ok: boolean | null }[]>`
        SELECT ${sql.unsafe(predicate)} AS ok
        FROM (VALUES (
          'log_only'::text,
          ${row.avg_form_score}::smallint,
          ${row.rep_scores}::smallint[],
          ${sql.json(row.fault_counts)}::jsonb,
          NULL::text,
          NULL::int
        )) AS t(mode, avg_form_score, rep_scores, fault_counts, engine_version,
                definition_version)`;
      return r?.ok ?? null;
    };

    // The honest log-only row satisfies it…
    expect(await holds({ avg_form_score: null, rep_scores: null, fault_counts: {} })).toBe(true);
    // …and each score clause on its own makes it FALSE. Delete any one of the
    // three from the constraint and the matching line here goes red.
    expect(
      await holds({ avg_form_score: 80, rep_scores: null, fault_counts: {} }),
      "avg_form_score clause is not load-bearing",
    ).toBe(false);
    expect(
      await holds({ avg_form_score: null, rep_scores: [80], fault_counts: {} }),
      "rep_scores clause is not load-bearing",
    ).toBe(false);
    expect(
      await holds({ avg_form_score: null, rep_scores: null, fault_counts: { shallow_depth: 1 } }),
      "fault_counts clause is not load-bearing",
    ).toBe(false);

    // A log-only row carrying a score is rejected in the REAL configuration
    // too — by whichever of the two fires first, which is all that matters here.
    await expect(
      insertSet(5, { mode: "log_only", avgFormScore: 80 }),
    ).rejects.toMatchObject({ code: "23514" });

    // The legitimate shapes still insert: log-only, engine, the migrate-mongo
    // shape (Part 4 §7: 'legacy-py' / 0), and a pre-0009-style row (mode NULL
    // with provenance present). None may be broken by a constraint added for a
    // different case.
    await insertSet(6, { mode: "log_only", reps: 10 });
    await insertSet(7, {
      mode: "engine",
      reps: 5,
      avgFormScore: 88,
      repScores: [88],
      engineVersion: "1.0.0",
      definitionVersion: 1,
    });
    await insertSet(8, {
      reps: 5,
      avgFormScore: 70,
      engineVersion: "legacy-py",
      definitionVersion: 0,
    });

    const kept = await sql`
      SELECT count(*)::int AS n FROM workout_sets WHERE workout_id = ${workoutId}`;
    expect(kept[0]?.["n"]).toBe(3);

    await sql`DELETE FROM workouts WHERE id = ${workoutId}`;
    await sql`DELETE FROM users WHERE id = ${userId}`;
  });

  /** T3 Low-5 — a PERMANENT GUARD (:5348 rule 5) for a class this repo has no
   *  other defence against: the SAME vocabulary written down twice.
   *
   *  `ORG_PRIVILEGES` in `@app/shared` and migration `0013`'s CHECK list the
   *  same six strings, and **nothing bound them**, so each direction of drift
   *  fails somewhere far from the edit:
   *    · add a privilege to the code without a migration ⇒ `createOrgAttempt`
   *      writes it into a role template and Postgres raises an unmapped 23514 —
   *      **CREATING A GYM 500s**, not merely appointing somebody;
   *    · drop one from the CHECK ⇒ `privilegesFor`'s filter silently narrows
   *      every stored row, and everybody quietly loses a power.
   *
   *  It reads the DEPLOYED predicate rather than a copy of the DDL — the
   *  `log_only_unscored_check` test's own lesson, one table over. */
  it("0013's privilege CHECK lists exactly the privileges the code knows", async () => {
    const [defRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_staff'::regclass
        AND conname = 'gym_staff_privileges_check'`;
    const def = defRow?.def;
    if (def === undefined) throw new Error("gym_staff_privileges_check is not on the table");

    // Every quoted string inside the deployed ARRAY[...] literal.
    //
    // **`[^']*` and not `[a-z][a-z.]*` — T3 round 2, Low-2.** The narrow pattern
    // silently skipped any privilege whose name falls outside `[a-z.]`, so a
    // `tv_token` added to the database was INVISIBLE to the guard and it stayed
    // green — a drift detector that cannot see half the vocabulary. The
    // reviewer measured it: `CHECK + tv.token` went RED, `CHECK + tv_token`
    // stayed GREEN. The catalogue :11429 names includes a TV-mode token, so
    // this was not a hypothetical shape.
    const inCheck = [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    expect(inCheck).toEqual([...ORG_PRIVILEGES].sort());
  });

  /** `0021`'s PRESET CHECK LISTS EXACTLY THE FOUR LINES THE CODE KNOWS — the
   *  privilege guard above, applied to Kd's :29961 ruling 4 the day the table was
   *  created rather than a card later.
   *
   *  **THE RULING IS *"no free-text box"*, AND THIS IS WHAT MAKES IT A PROPERTY
   *  OF THE DATABASE.** The Zod enum refuses a typed sentence at the boundary;
   *  this refuses one that arrives any other way, including from a future writer
   *  in this repo that never passes through the route.
   *
   *  **BOTH DIRECTIONS OF DRIFT FAIL SOMEWHERE FAR FROM THE EDIT, which is the
   *  reason this is pinned at all** (the privilege CHECK's own recorded shape):
   *    · add a fifth preset to `GYM_CHEER_PRESETS` without a migration ⇒ the
   *      route accepts it, the INSERT raises an unmapped 23514, and **pressing
   *      the button 500s**;
   *    · drop one from the CHECK ⇒ a preset the screen still offers becomes
   *      unsendable for one member of staff and nobody learns why.
   *
   *  It reads the DEPLOYED predicate, never a copy of the DDL — `pg_catalog` is
   *  also the only thing that can tell you the migration RAN, since a `.sql` file
   *  the journal does not name is applied silently and reports success
   *  (:28221 §6). */
  it("0021's preset CHECK lists exactly the cheer presets the code knows", async () => {
    const [defRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_cheers'::regclass
        AND conname = 'gym_cheers_preset_check'`;
    const def = defRow?.def;
    if (def === undefined) throw new Error("gym_cheers_preset_check is not on the table");

    // `[^']*` for the privilege guard's own recorded reason: a narrow character
    // class silently skips any name that falls outside it, which is a drift
    // detector that cannot see half its vocabulary.
    const inCheck = [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    expect(inCheck).toEqual([...GYM_CHEER_PRESETS].sort());
  });

  /** `0022`'s PRESET CHECK, the same guard on the same day for the same reason —
   *  Part 3 §4.1's nudge, whose four lines Kd approved at :36816.
   *
   *  **A COPY OF A GUARD IS NOT A GUARD FOR THE COPY**, which is why this is
   *  written out rather than folded into the test above with a loop: the two
   *  tables carry DIFFERENT vocabularies, and a parameterised version would pass
   *  if both constraints named the same four strings. `gym_nudges` naming the
   *  cheer's presets is precisely the mistake a copy-paste build makes.
   *
   *  **BOTH DIRECTIONS OF DRIFT FAIL FAR FROM THE EDIT**, exactly as above: a
   *  fifth name in `GYM_NUDGE_PRESETS` without a migration 500s the button on an
   *  unmapped 23514; a name dropped from the CHECK makes a line the screen still
   *  offers unsendable, and nobody learns why. */
  it("0022's preset CHECK lists exactly the nudge presets the code knows", async () => {
    const [defRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_nudges'::regclass
        AND conname = 'gym_nudges_preset_check'`;
    const def = defRow?.def;
    if (def === undefined) throw new Error("gym_nudges_preset_check is not on the table");

    const inCheck = [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    expect(inCheck).toEqual([...GYM_NUDGE_PRESETS].sort());
    // AND THE TWO TABLES DO NOT SHARE A VOCABULARY — the assertion that makes
    // the one above non-vacuous if a build ever copies the wrong array across.
    expect(inCheck).not.toEqual([...GYM_CHEER_PRESETS].sort());
  });

  /** `0023`'s SIGN-IN CODE TABLE, read back off the deployed catalogue like
   *  `0017`'s and `0019`'s — never off the `.sql`. The purpose CHECK is what
   *  keeps the sign-in door and the deletion confirmation two different keys
   *  (a code for one must never open the other); the attempts CHECK is the
   *  floor under "five wrong guesses". Both are proven by CAUSING them. */
  it("0023's sign-in code constraints exist on the deployed database", async () => {
    const rows = await sql<{ name: string; def: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid = 'sign_in_codes'::regclass AND contype = 'c'
      ORDER BY conname`;
    const byName = new Map(rows.map((r) => [r.name, r.def.replace(/\s+/g, " ")]));
    expect([...byName.keys()].sort()).toEqual(["sign_in_codes_attempts_check", "sign_in_codes_family_check", "sign_in_codes_purpose_check", "sign_in_codes_user_check"]);
    expect(byName.get("sign_in_codes_purpose_check")).toContain("'sign_in'");
    expect(byName.get("sign_in_codes_purpose_check")).toContain("'delete_account'");
    expect(byName.get("sign_in_codes_purpose_check")).toContain("'delete_account_web'");
    expect(byName.get("sign_in_codes_attempts_check")).toContain("attempts >= 0");

    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
      VALUES ('zz-0023@example.com', 'reset_password', repeat('0', 64), now())`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, attempts)
      VALUES ('zz-0023@example.com', 'sign_in', repeat('0', 64), now(), -1)`);
    // 0206: a change-email code is an account's; 0228: so is the app's delete code, and the website's is not.
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
      VALUES ('zz-0023@example.com', 'delete_account', repeat('0', 64), now())`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, user_id)
      VALUES ('zz-0023@example.com', 'delete_account_web', repeat('0', 64), now(), (SELECT id FROM users LIMIT 1))`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
      VALUES ('zz-0023@example.com', 'change_email', repeat('0', 64), now())`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, user_id)
      VALUES ('zz-0023@example.com', 'sign_in', repeat('0', 64), now(), (SELECT id FROM users LIMIT 1))`);
    // 0265: a confirm code is an account's, and only a used confirm code names the sign-in that typed it.
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
      VALUES ('zz-0023@example.com', 'confirm', repeat('0', 64), now())`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, used_at, family_id)
      VALUES ('zz-0023@example.com', 'sign_in', repeat('0', 64), now(), now(), gen_random_uuid())`);
    await refused(sql`
      INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, user_id, family_id)
      VALUES ('zz-0023@example.com', 'confirm', repeat('0', 64), now(), (SELECT id FROM users LIMIT 1), gen_random_uuid())`);
    // Positive control, rolled back: a legitimate row is accepted.
    let accepted = false;
    try {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
          VALUES ('zz-0023@example.com', 'delete_account_web', repeat('0', 64), now())`;
        accepted = true;
        throw new Error("ROLLBACK");
      });
    } catch {
      /* rolled back on purpose */
    }
    expect(accepted).toBe(true);
    // The address has no FK to users — by design (an address may have no account yet). The one FK is
    // 0206's `user_id`, which only a change-email code and the app's delete code hold.
    const fks = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'sign_in_codes'::regclass AND contype = 'f'`;
    expect(fks.map((fk) => fk.def)).toEqual(["FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"]);
  });

  /** `0024`'s ORG TYPE CHECK LISTS EXACTLY THE TYPES `orgTypeSchema` KNOWS — the
   *  guard `0021` and `0022` carry, for the same reason: a `.sql` file the
   *  journal does not name is applied silently and reports success.
   *
   *  Both directions fail far from the edit. A type in the enum without a
   *  migration 500s the create route on an unmapped 23514 (the route test
   *  covers that). A type in the CHECK without the enum is the direction only
   *  this test covers: a row written with it is refused on the way OUT at
   *  `repo.ts`'s parse, which turns every `/v1/orgs/mine` read into a 500 for
   *  everyone whose list contains that row. */
  it("0024's org type CHECK lists exactly the types orgTypeSchema knows", async () => {
    const [defRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gyms'::regclass AND conname = 'gyms_org_type_check'`;
    const def = defRow?.def;
    if (def === undefined) throw new Error("gyms_org_type_check is not on the table");

    const inCheck = [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    expect(inCheck).toEqual([...orgTypeSchema.options].sort());
    // The read side keeps `clinic` for legacy rows even though the door refuses
    // it — the assertion that keeps this test about the READ vocabulary.
    expect(inCheck).toContain("clinic");
  });

  /** `0025`'s TWO TABLES, read back off the deployed catalogue. The screening's
   *  second CHECK is the contradiction guard (a yes must choose; a no cannot be
   *  "cleared"); the consent purpose CHECK lists exactly the screens the shared
   *  enum knows. Both proven by CAUSING them, and the consent log's FK to users
   *  is NOT a cascade — the row is kept as proof after a purge. */
  it("0025's health screening and consent log constraints exist on the deployed database", async () => {
    const owner = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0025@example.com', 'zz 0025')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    const ownerId = owner[0]?.id ?? "";
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    try {
      await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${ownerId}, true, NULL)`);
      await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${ownerId}, false, 'cleared')`);
      await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${ownerId}, true, 'later')`);
      await refused(sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version) VALUES (${ownerId}, 'marketing', 'v1', 'w', 'a')`);

      const [defRow] = await sql<{ def: string }[]>`
        SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'consent_log'::regclass AND conname = 'consent_log_purpose_check'`;
      const inCheck = [...(defRow?.def ?? "").matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
      // Every purpose a row may carry: the three notes, and Before you start's agreements (0266, 14e-i).
      expect(inCheck).toEqual([...consentLogPurposeSchema.options].sort());

      const fk = await sql<{ confdeltype: string }[]>`
        SELECT confdeltype FROM pg_constraint WHERE conrelid = 'consent_log'::regclass AND contype = 'f'`;
      expect(fk.map((r) => r.confdeltype)).toEqual(["a"]); // NO ACTION: never cascades
      // One row per person: the primary key IS user_id, by name, not merely
      // "some primary key exists".
      const pk = await sql<{ attname: string }[]>`
        SELECT a.attname FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = 'user_health_screenings'::regclass AND i.indisprimary`;
      expect(pk.map((r) => r.attname)).toEqual(["user_id"]);
    } finally {
      await sql`DELETE FROM consent_log WHERE user_id = ${ownerId}`;
      await sql`DELETE FROM users WHERE id = ${ownerId}`;
    }
  });

  /** `0026`'s ONBOARDING v2 COLUMNS, read back off the deployed catalogue: the
   *  four left after 0028 dropped `main_goal` (0028's own tests below cover
   *  the weight choice that replaced it). Each CHECK is proven by CAUSING it,
   *  and NULL is proven to pass all four: a half-finished wizard is the normal
   *  state of this table. */
  it("0026's onboarding answer columns exist on the deployed database, with their CHECKs", async () => {
    const owner = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0026@example.com', 'zz 0026')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    const ownerId = owner[0]?.id ?? "";
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    try {
      await sql`INSERT INTO user_fitness_profiles (user_id) VALUES (${ownerId}) ON CONFLICT DO NOTHING`;
      // Every one of the four is NULLable — the wizard saves as it goes.
      const nulls = await sql<{ n: string }[]>`
        SELECT count(*)::text AS n FROM user_fitness_profiles
        WHERE user_id = ${ownerId} AND pace IS NULL
          AND day_activity IS NULL AND push_ups_max IS NULL AND plank_hold_seconds IS NULL`;
      expect(nulls[0]?.n).toBe("1");

      await refused(sql`UPDATE user_fitness_profiles SET pace = 'extreme' WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET day_activity = 'lying_down' WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET push_ups_max = -1 WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET push_ups_max = 501 WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET plank_hold_seconds = -1 WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET plank_hold_seconds = 3601 WHERE user_id = ${ownerId}`);
    } finally {
      await sql`DELETE FROM users WHERE id = ${ownerId}`;
    }
  });

  /** MIGRATION `0028`: screen 1's weight choice is stored, `main_goal` is gone,
   *  and the goals and the equipment are CHECKed, read back off the deployed
   *  catalogue.
   *
   *  Each value set carries the `0024` guard for the same reason: a `.sql`
   *  file the journal does not name is applied silently and reports success,
   *  and both directions of a drift fail far from the edit. A value in the
   *  enum without the migration 400s nothing and 500s the save on an unmapped
   *  23514; a value in the CHECK without the enum is the direction only this
   *  test covers — a row written with it is refused on the way OUT, at the
   *  service's parse, turning that person's every onboarding read into a 500.
   *  Each CHECK is also proven by CAUSING it, and NULL passes all three. */
  it("0028 stores the weight choice, drops main_goal, and checks the goals and the equipment", async () => {
    const [col] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'user_fitness_profiles' AND column_name = 'main_goal'`;
    expect(col?.n, "user_fitness_profiles.main_goal still exists").toBe(0);
    const valuesIn = async (name: string) => {
      const [row] = await sql<{ def: string }[]>`
        SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'user_fitness_profiles'::regclass AND conname = ${name}`;
      if (row === undefined) throw new Error(`${name} is not on the table`);
      return [...new Set([...row.def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]))].sort();
    };
    expect(await valuesIn("user_fitness_profiles_weight_goal_check")).toEqual([...weightGoalSchema.options].sort());
    expect(await valuesIn("user_fitness_profiles_fitness_goals_check")).toEqual([...fitnessGoalSchema.options].sort());
    expect(await valuesIn("user_fitness_profiles_available_equipment_check")).toEqual([...equipmentSchema.options].sort());

    const owner = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0028@example.com', 'zz 0028')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    const ownerId = owner[0]?.id ?? "";
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    try {
      await sql`INSERT INTO user_fitness_profiles (user_id) VALUES (${ownerId}) ON CONFLICT DO NOTHING`;
      const nulls = await sql<{ n: string }[]>`
        SELECT count(*)::text AS n FROM user_fitness_profiles
        WHERE user_id = ${ownerId} AND weight_goal IS NULL AND fitness_goals IS NULL AND available_equipment IS NULL`;
      expect(nulls[0]?.n).toBe("1");
      await refused(sql`UPDATE user_fitness_profiles SET weight_goal = 'keep' WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET fitness_goals = ARRAY['weight_loss'] WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['sofa'] WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['none', 'kettlebells'] WHERE user_id = ${ownerId}`);
      // A gym is a place since 0168, never equipment.
      await refused(sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['gym'] WHERE user_id = ${ownerId}`);
      await refused(sql`UPDATE user_fitness_profiles SET training_places = ARRAY['spa'] WHERE user_id = ${ownerId}`);
      // What the screens send is taken.
      await sql`
        UPDATE user_fitness_profiles
        SET weight_goal = 'maintain', fitness_goals = ARRAY['muscle_gain', 'balance'], available_equipment = ARRAY['kettlebells', 'dumbbells'],
            training_places = ARRAY['gym', 'yoga_studio', 'personal_trainer']
        WHERE user_id = ${ownerId}`;
      // 0269's pieces are taken beside the five of before (14f).
      await sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['barbell', 'bench', 'cable_machine', 'cardio_machines', 'dumbbells'] WHERE user_id = ${ownerId}`;
      await refused(sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['none', 'barbell'] WHERE user_id = ${ownerId}`);
      await sql`UPDATE user_fitness_profiles SET available_equipment = ARRAY['none'] WHERE user_id = ${ownerId}`;
    } finally {
      await sql`DELETE FROM users WHERE id = ${ownerId}`;
    }
  });

  /** MIGRATION `0168`'s data statement, read out of the shipped file and run on a TEMPORARY copy of the
   *  table (never the live one other suites write to): every "A gym" leaves the equipment and becomes the
   *  place Gym, the rest of the equipment stays, a row with no gym is left alone, and a second run finds
   *  nothing to do. Then the file's own two CHECKs go on over the result. All of it is rolled back. */
  it("0168 moves A gym from the equipment to the places, and keeps the rest of the equipment", async () => {
    const migration = await readFile(new URL("../drizzle/0168_training_places.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((c) => c.trim());
    const onCopy = (c: string) => c.replaceAll('"user_fitness_profiles"', '"ufp_0168"');
    const moves = chunks.filter((c) => c.includes('UPDATE "user_fitness_profiles"')).map(onCopy);
    const checks = chunks.filter((c) => c.includes("ADD CONSTRAINT")).map(onCopy);
    const [move] = moves;
    if (move === undefined || moves.length !== 1 || checks.length !== 2) {
      throw new Error("0168 no longer holds one data statement and two CHECKs");
    }
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE ufp_0168 (LIKE user_fitness_profiles INCLUDING DEFAULTS) ON COMMIT DROP`;
        const person = async (equipment: string[] | null): Promise<string> => {
          const [r] = await tx<{ user_id: string }[]>`
            INSERT INTO ufp_0168 (user_id, available_equipment) VALUES (gen_random_uuid(), ${equipment}) RETURNING user_id`;
          if (r === undefined) throw new Error("fixture insert failed");
          return r.user_id;
        };
        const gymAndKit = await person(["gym", "dumbbells", "pull_up_bar"]);
        const gymOnly = await person(["gym"]);
        const kitOnly = await person(["kettlebells"]);
        const nothing = await person(["none"]);
        const unasked = await person(null);
        await tx.unsafe(move);
        await tx.unsafe(move);
        for (const check of checks) await tx.unsafe(check);
        const rows = await tx<{ user_id: string; available_equipment: string[] | null; training_places: string[] | null }[]>`
          SELECT user_id, available_equipment, training_places FROM ufp_0168`;
        const of = (id: string) => {
          const r = rows.find((row) => row.user_id === id);
          return { equipment: r?.available_equipment, places: r?.training_places };
        };
        expect(of(gymAndKit)).toEqual({ equipment: ["dumbbells", "pull_up_bar"], places: ["gym"] });
        expect(of(gymOnly)).toEqual({ equipment: [], places: ["gym"] });
        expect(of(kitOnly)).toEqual({ equipment: ["kettlebells"], places: null });
        expect(of(nothing)).toEqual({ equipment: ["none"], places: null });
        expect(of(unasked)).toEqual({ equipment: null, places: null });
        throw new Error("ROLLBACK-0168-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0168-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0175`'s data statements, read out of the shipped file and run on TEMPORARY copies (never the live tables): a payment
   *  recorded from Square Point of Sale stays, as Card at the desk, without Square's id, and passes the new checks, one voided as
   *  Not this bill too, with its reason; a Terminal payment and a cash one are left alone; a customer Match linked goes and every
   *  other stays. All rolled back. */
  it("0175 turns Square Point of Sale payments into Card at the desk, and lets go of the customers Match linked", async () => {
    const migration = await readFile(new URL("../drizzle/0175_square_point_of_sale_out.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((c) => c.trim().replace(/^(?:--.*\r?\n)+/, "").trim());
    const one = (text: string): string => {
      const found = chunks.filter((c) => c.startsWith(text));
      if (found.length !== 1 || found[0] === undefined) throw new Error(`0175 no longer holds exactly one: ${text}`);
      return found[0];
    };
    const fill = one('UPDATE "gym_member_payments"').replaceAll('"gym_member_payments"', '"gmp_0175"');
    const checks = chunks.filter((c) => c.startsWith('ALTER TABLE "gym_member_payments" ADD CONSTRAINT')).map((c) => c.replaceAll('"gym_member_payments"', '"gmp_0175"'));
    const letGo = one('DELETE FROM "gym_square_customers"').replaceAll('"gym_square_customers"', '"gsc_0175"');
    expect(checks).toHaveLength(2);
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE gmp_0175 (LIKE gym_member_payments INCLUDING DEFAULTS) ON COMMIT DROP`;
        const gym = "00000000-0000-4000-8000-000000000175";
        const bill = randomUUID();
        let seq = 0;
        const pay = async (method: string, provider: string | null, id: string | null, voided: string | null): Promise<string> => {
          seq += 1;
          const [row] = await tx<{ id: string }[]>`
            INSERT INTO gmp_0175 (id, gym_id, bill_id, seq, amount_minor, currency, method, request_key, paid_on, receipt_number, provider, provider_payment_id, undone_at, void_reason)
            VALUES (gen_random_uuid(), ${gym}, ${bill}, ${seq}, 4999, 'USD', ${method}, gen_random_uuid(), '2026-10-30', ${seq}, ${provider}, ${id}, ${voided === null ? null : new Date()}, ${voided})
            RETURNING id`;
          return row?.id ?? "";
        };
        const standing = await pay("square_app", "square", "SQPAY1", null);
        const taken = await pay("square_app", "square", "SQPAY2", "not_this_bill");
        const terminal = await pay("terminal", "square", "SQPAY3", null);
        const cash = await pay("cash", null, null, null);
        await tx.unsafe(fill);
        for (const add of checks) await tx.unsafe(add);
        const rows = await tx<{ id: string; method: string; provider: string | null; provider_payment_id: string | null; void_reason: string | null }[]>`
          SELECT id, method, provider, provider_payment_id, void_reason FROM gmp_0175`;
        const of = (id: string) => rows.find((r) => r.id === id);
        expect(of(standing)).toMatchObject({ method: "card_at_desk", provider: null, provider_payment_id: null, void_reason: null });
        expect(of(taken)).toMatchObject({ method: "card_at_desk", provider: null, void_reason: "not_this_bill" });
        expect(of(terminal)).toMatchObject({ method: "terminal", provider: "square", provider_payment_id: "SQPAY3" });
        expect(of(cash)).toMatchObject({ method: "cash", provider: null });

        await tx`CREATE TEMP TABLE gsc_0175 (LIKE gym_square_customers INCLUDING DEFAULTS) ON COMMIT DROP`;
        await tx`ALTER TABLE gsc_0175 ADD COLUMN matched_at timestamptz`;
        const customer = async (customerId: string, matched: boolean) => {
          await tx`
            INSERT INTO gsc_0175 (gym_id, entry_id, environment, account_id, customer_id, matched_at)
            VALUES (${gym}, gen_random_uuid(), 'production', 'ACCT175', ${customerId}, ${matched ? new Date() : null})`;
        };
        await customer("CMATCHED", true);
        await customer("CMADE", false);
        await tx.unsafe(letGo);
        expect((await tx<{ customer_id: string }[]>`SELECT customer_id FROM gsc_0175`).map((r) => r.customer_id)).toEqual(["CMADE"]);
        throw new Error("rollback");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback") throw err;
      });
  });

  /** MIGRATION `0171`'s data statement, read out of the shipped file and run on a TEMPORARY copy of the table (never the live one other
   *  suites write to): a customer the app made before the reference id was kept carries its record's id, which is what it was made
   *  with; a customer Square already had (linked) carries none; one already marked keeps its mark; a second run finds nothing to do.
   *  Then the new table's own checks: one deletion owed a record, Square's ids only, and none for a gym that is gone. All rolled back. */
  it("0171 marks every customer the app made with the record's id, and leaves a linked customer unmarked", async () => {
    const migration = await readFile(new URL("../drizzle/0171_square_customer_deletes.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((c) => c.trim());
    const fills = chunks.filter((c) => c.includes('UPDATE "gym_square_customers"'));
    const [fill] = fills;
    if (fill === undefined || fills.length !== 1) throw new Error("0171 no longer holds exactly one data statement");
    const onCopy = fill.replaceAll('"gym_square_customers"', '"gsc_0171"');
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE gsc_0171 (LIKE gym_square_customers INCLUDING DEFAULTS) ON COMMIT DROP`;
        const gym = "00000000-0000-4000-8000-000000000171";
        const row = async (entryId: string, customerId: string | null, joined: boolean, madeAs: string | null) => {
          await tx`
            INSERT INTO gsc_0171 (gym_id, entry_id, environment, account_id, customer_id, making_key, joined_at, made_as)
            VALUES (${gym}, ${entryId}, 'production', 'ACCT171', ${customerId}, ${customerId === null ? randomUUID() : null}, ${joined ? new Date() : null}, ${madeAs})`;
        };
        const made = randomUUID();
        const linked = randomUUID();
        const making = randomUUID();
        const marked = randomUUID();
        const other = randomUUID();
        await row(made, "CMADE", false, null);
        await row(linked, "CLINKED", true, null);
        await row(making, null, false, null);
        await row(marked, "CMARKED", false, other);
        await tx.unsafe(onCopy);
        await tx.unsafe(onCopy);
        const rows = await tx<{ entry_id: string; made_as: string | null }[]>`SELECT entry_id, made_as FROM gsc_0171`;
        const of = (id: string) => rows.find((r) => r.entry_id === id)?.made_as;
        expect(of(made), "a customer the app made carries its record's id").toBe(made);
        expect(of(making), "a customer being made too").toBe(making);
        expect(of(linked), "a customer Square already had carries none").toBeNull();
        expect(of(marked), "one already marked keeps its mark").toBe(other);
        throw new Error("ROLLBACK-0171-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0171-FIXTURE") return;
        throw err;
      });
    // The owed deletions' own checks, on the live table inside a transaction that is rolled back.
    await sql
      .begin(async (tx) => {
        const [g] = await tx<{ id: string }[]>`SELECT id FROM gyms LIMIT 1`;
        if (g === undefined) return;
        const ref = randomUUID();
        const insert = (q: typeof tx, customerId: string | null, account: string, reference: string = ref) =>
          q`INSERT INTO gym_square_customer_deletes (gym_id, environment, account_id, customer_id, reference_id, not_before)
             VALUES (${g.id}, 'production', ${account}, ${customerId}, ${reference}, now())`;
        await insert(tx, "CCUST1", "ACCT171");
        // Each refusal in a savepoint of its own: a refused statement ends the transaction it is in.
        await expect(tx.savepoint((sp) => insert(sp, "CCUST1", "ACCT171")), "owed once for a record").rejects.toThrow(/gym_square_customer_deletes_reference_uq/);
        await expect(tx.savepoint((sp) => insert(sp, "../v2/payments", "ACCT171", randomUUID())), "Square's own characters only").rejects.toThrow(/gym_square_customer_deletes_ids_check/);
        await expect(tx.savepoint((sp) => insert(sp, "CCUST2", "not an account", randomUUID()))).rejects.toThrow(/gym_square_customer_deletes_ids_check/);
        throw new Error("ROLLBACK-0171-CHECKS");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0171-CHECKS") return;
        throw err;
      });
  });

  /** MIGRATION `0028`'s DATA STATEMENTS, read out of the shipped file and run
   *  on the old shapes they exist for — on a TEMPORARY copy of the table, so
   *  this test never locks or alters the live one that other suites are
   *  writing to at the same moment. The copy carries the old `main_goal`
   *  column and none of 0028's CHECKs; its weight-choice CHECK goes on, the
   *  old rows are built, and the three statements run — twice, to prove the
   *  second run finds nothing to do. Then the file's own two list CHECKs go on
   *  over the result. All of it is rolled back. One subject per branch:
   *  weight loss · build muscle, on the list, off it, and beside a Weight Loss
   *  tick (asked, never given a weight choice: RULINGS 2026-09-11) · a goal
   *  that kept the weight, with no list, and beside a Weight Loss tick · the
   *  old form (no main goal) with Weight Loss ticked, the same answer as
   *  "Lose weight" · a row with nothing to change · "none" beside equipment,
   *  "none" alone, and equipment alone. */
  it("0028 moves every old answer: weight loss to lose, the goals that kept the weight to maintain, Build muscle to asked", async () => {
    const migration = await readFile(new URL("../drizzle/0028_many_goals_and_a_gym.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((s) => s.trim());
    const onCopy = (s: string) => s.replaceAll('"user_fitness_profiles"', '"ufp_0028"');
    const moves = chunks.filter((s) => s.includes('UPDATE "user_fitness_profiles"')).map(onCopy);
    if (moves.length !== 3) throw new Error(`0028 no longer holds exactly three data statements (found ${String(moves.length)})`);
    const checks = chunks
      .filter((s) => /ADD CONSTRAINT "user_fitness_profiles_(weight_goal|fitness_goals|available_equipment)_check"/.test(s))
      .map(onCopy);
    const [weightCheck, ...listChecks] = checks;
    if (weightCheck === undefined || listChecks.length !== 2) {
      throw new Error(`0028 no longer adds its three CHECKs (found ${String(checks.length)})`);
    }

    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE ufp_0028 (LIKE user_fitness_profiles INCLUDING DEFAULTS) ON COMMIT DROP`;
        await tx`ALTER TABLE ufp_0028 ADD COLUMN main_goal text`;
        await tx.unsafe(weightCheck);
        const person = async (row: {
          mainGoal: string | null;
          goals: string[] | null;
          equipment?: string[];
          target?: number;
          pace?: string;
        }): Promise<string> => {
          const [r] = await tx<{ user_id: string }[]>`
            INSERT INTO ufp_0028 (user_id, main_goal, fitness_goals, available_equipment, target_weight_kg, pace)
            VALUES (gen_random_uuid(), ${row.mainGoal}, ${row.goals}, ${row.equipment ?? null}, ${row.target ?? null}, ${row.pace ?? null})
            RETURNING user_id`;
          if (r === undefined) throw new Error("fixture insert failed");
          return r.user_id;
        };
        const loser = await person({ mainGoal: "weight_loss", goals: ["weight_loss", "flexibility"], target: 65, pace: "steady" });
        const builder = await person({ mainGoal: "muscle_gain", goals: ["muscle_gain", "posture"], target: 75, pace: "steady" });
        const builderOffList = await person({ mainGoal: "muscle_gain", goals: ["posture"] });
        const builderTickedLoss = await person({ mainGoal: "muscle_gain", goals: ["weight_loss", "muscle_gain"] });
        const keeper = await person({ mainGoal: "flexibility", goals: null });
        const keeperTickedLoss = await person({ mainGoal: "flexibility", goals: ["weight_loss"] });
        const oldForm = await person({ mainGoal: null, goals: ["weight_loss", "muscle_gain", "stress_relief"] });
        const settled = await person({ mainGoal: null, goals: ["posture"] });
        const nonePair = await person({ mainGoal: null, goals: null, equipment: ["none", "dumbbells"] });
        const noneAlone = await person({ mainGoal: null, goals: null, equipment: ["none"] });
        const kit = await person({ mainGoal: null, goals: null, equipment: ["dumbbells", "kettlebells"] });

        const stateOf = async (userId: string) => {
          const [r] = await tx<
            {
              weight_goal: string | null;
              fitness_goals: string[] | null;
              available_equipment: string[] | null;
              target_weight_kg: string | null;
              pace: string | null;
            }[]
          >`
            SELECT weight_goal, fitness_goals, available_equipment, target_weight_kg, pace
            FROM ufp_0028 WHERE user_id = ${userId}`;
          return r;
        };
        const expected: [string, Record<string, unknown>][] = [
          [loser, { weight_goal: "lose", fitness_goals: ["flexibility"], target_weight_kg: "65.00", pace: "steady" }],
          // Asked, never given a weight choice; the target and pace stay.
          [builder, { weight_goal: null, fitness_goals: ["muscle_gain", "posture"], target_weight_kg: "75.00", pace: "steady" }],
          [builderOffList, { weight_goal: null, fitness_goals: ["muscle_gain", "posture"] }],
          // The main goal outranks a Weight Loss tick still on the old list.
          [builderTickedLoss, { weight_goal: null, fitness_goals: ["muscle_gain"] }],
          [keeper, { weight_goal: "maintain", fitness_goals: ["flexibility"] }],
          // Here too the main goal outranks the old Weight Loss tick: no calorie cut.
          [keeperTickedLoss, { weight_goal: "maintain", fitness_goals: ["flexibility"] }],
          // Weight Loss ticked on the old form is kept as "Lose weight".
          [oldForm, { weight_goal: "lose", fitness_goals: ["muscle_gain", "stress_relief"] }],
          [settled, { weight_goal: null, fitness_goals: ["posture"] }],
          [nonePair, { available_equipment: ["dumbbells"] }],
          [noneAlone, { available_equipment: ["none"] }],
          [kit, { available_equipment: ["dumbbells", "kettlebells"] }],
        ];
        for (let run = 1; run <= 2; run += 1) {
          for (const statement of moves) await tx.unsafe(statement);
          for (const [userId, state] of expected) expect(await stateOf(userId), `run ${String(run)}: ${userId}`).toMatchObject(state);
        }
        // The two list CHECKs 0028 adds hold over everything its statements left.
        for (const statement of listChecks) await tx.unsafe(statement);
        throw new Error("ROLLBACK-0028-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0028-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0027`: BODY WEIGHT HAS NO COPY. `users.weight_kg` is gone, the
   *  history's `source` has its CHECK, and an age under the app's floor is
   *  unanswered — all read back off the deployed catalogue. */
  it("0027 dropped users.weight_kg and checks body_measurements.source (0260 added 'health_connect')", async () => {
    const [col] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'weight_kg'`;
    expect(col?.n, "users.weight_kg still exists").toBe(0);

    const [def] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'body_measurements'::regclass AND conname = 'body_measurements_source_check'`;
    if (def === undefined) throw new Error("body_measurements_source_check is not on the table");
    const inCheck = [...def.def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    expect(inCheck).toEqual(["health_connect", "manual", "self_reported"]);

    const [u] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0027@example.com', 'zz 0027')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    if (u === undefined) throw new Error("fixture user insert failed");
    try {
      // The CHECK bites: a third value is refused, the two known ones are not.
      await expect(
        sql`INSERT INTO body_measurements (user_id, measured_at, source) VALUES (${u.id}, now(), 'imported')`,
      ).rejects.toMatchObject({ code: "23514" });
      await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source) VALUES (${u.id}, now(), 70, 'manual')`;
      await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source) VALUES (${u.id}, now(), 71, 'self_reported')`;
      // 0260 (40c): a weigh-in from another app names its app, and only such a weigh-in does.
      await expect(
        sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source) VALUES (${u.id}, now(), 72, 'health_connect')`,
      ).rejects.toMatchObject({ code: "23514" });
      await expect(
        sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source, from_app, from_package) VALUES (${u.id}, now(), 72, 'manual', 'Renpho', 'com.qingniu.renpho')`,
      ).rejects.toMatchObject({ code: "23514" });
      await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source, from_app, from_package) VALUES (${u.id}, now(), 72, 'health_connect', 'Renpho', 'com.qingniu.renpho')`;
      // A removed weighing keeps both its time and its weight, or neither.
      await expect(
        sql`INSERT INTO body_measurement_removed_ids (id, user_id, measured_at) VALUES (gen_random_uuid(), ${u.id}, now())`,
      ).rejects.toMatchObject({ code: "23514" });
      await expect(
        sql`INSERT INTO body_measurement_removed_ids (id, user_id, weight_kg) VALUES (gen_random_uuid(), ${u.id}, 72)`,
      ).rejects.toMatchObject({ code: "23514" });
      await sql`INSERT INTO body_measurement_removed_ids (id, user_id, measured_at, weight_kg) VALUES (gen_random_uuid(), ${u.id}, now(), 72)`;
      await sql`INSERT INTO body_measurement_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${u.id})`;
    } finally {
      await sql`DELETE FROM users WHERE id = ${u.id}`;
    }
  });

  /** MIGRATION `0027`'s PART 1 (0026's backfill, run once more before the
   *  column goes) and PART 4 (ages under 16 cleared). The legacy states are
   *  BUILT here — the column is re-added inside a transaction that is rolled
   *  back, since the deployed database no longer has it — and the statements
   *  are run **read out of the shipped file**. The subjects, one per branch of
   *  the two backfill statements plus those that must be left alone: a weight
   *  with no row · a weight with a newer, different row (the column was
   *  written directly after it) · an emptied column over a weighed row (a
   *  clear under the old code) · a weight whose newest row already carries it
   *  (untouched) · two SOFT-DELETED accounts still inside their undo window,
   *  one per statement · a purged tombstone (NULL column, no rows), untouched.
   *  Then the whole thing again, to prove it finds nothing the second time. */
  it("0027's backfill puts a typed row under every weight that had none, and only those; ages under 16 become unanswered", async () => {
    const migration = await readFile(new URL("../drizzle/0027_weight_one_source.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((s) => s.trim());
    const backfill = chunks.filter((s) => s.includes('INSERT INTO "body_measurements"'));
    if (backfill.length !== 2) {
      throw new Error(`0027 no longer contains exactly two backfill INSERTs (found ${String(backfill.length)})`);
    }
    const ageClear = chunks.find((s) => s.includes('UPDATE "user_fitness_profiles" SET "age" = NULL'));
    if (ageClear === undefined) throw new Error("0027 no longer clears ages under 16");

    await sql
      .begin(async (tx) => {
        await tx`ALTER TABLE users ADD COLUMN weight_kg numeric(5,2)`;
        // 0266 (14e-i) dropped the typed age for the date of birth: put back for 0027's run, rolled back with it.
        await tx`ALTER TABLE user_fitness_profiles ADD COLUMN age integer`;
        const user = async (name: string, weight: number | null, status = "active") => {
          const [u] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name, weight_kg, status) VALUES (${name}, ${weight}, ${status}) RETURNING id`;
          if (u === undefined) throw new Error(`${name} fixture insert failed`);
          return u.id;
        };
        const weighIn = async (userId: string, weight: number | null, at: string) => {
          await tx`
            INSERT INTO body_measurements (user_id, measured_at, weight_kg, metrics, source)
            VALUES (${userId}, ${at}, ${weight}, '{}', 'manual')`;
        };
        const noRow = await user("zz-0027-no-row", 80);
        const differs = await user("zz-0027-differs", 80);
        await weighIn(differs, 82, "2026-05-01T10:00:00Z");
        const emptied = await user("zz-0027-emptied", null);
        await weighIn(emptied, 82, "2026-05-01T10:00:00Z");
        const agrees = await user("zz-0027-agrees", 82);
        await weighIn(agrees, 82, "2026-05-01T10:00:00Z");
        const gone = await user("zz-0027-gone", 80, "deleted");
        await tx`UPDATE users SET deleted_at = now() WHERE id = ${gone}`;
        const goneEmptied = await user("zz-0027-gone-emptied", null, "deleted");
        await tx`UPDATE users SET deleted_at = now() WHERE id = ${goneEmptied}`;
        await weighIn(goneEmptied, 82, "2026-05-01T10:00:00Z");
        const purged = await user("zz-0027-purged", null, "deleted");
        // Part 4's subjects: an age from the old 13-and-over form, and one the app accepts.
        const young = await user("zz-0027-young", null);
        await tx`INSERT INTO user_fitness_profiles (user_id, age) VALUES (${young}, 15)`;
        const adult = await user("zz-0027-adult", null);
        await tx`INSERT INTO user_fitness_profiles (user_id, age) VALUES (${adult}, 16)`;

        const rowsOf = async (userId: string) =>
          tx<{ weight_kg: string | null; source: string; newest: boolean }[]>`
            SELECT weight_kg, source, measured_at > '2026-05-01T10:00:00Z' AS newest
            FROM body_measurements WHERE user_id = ${userId} AND source = 'self_reported'`;
        const ageOf = async (userId: string) =>
          (await tx<{ age: number | null }[]>`SELECT age FROM user_fitness_profiles WHERE user_id = ${userId}`)[0]?.age;

        for (let pass = 1; pass <= 2; pass += 1) {
          for (const s of backfill) await tx.unsafe(s);
          await tx.unsafe(ageClear);
          // Exactly the rows that make the one-source rule true, each the
          // newest thing in that person's history.
          expect(await rowsOf(noRow), `pass ${String(pass)}`).toEqual([{ weight_kg: "80.00", source: "self_reported", newest: true }]);
          expect(await rowsOf(differs), `pass ${String(pass)}`).toEqual([{ weight_kg: "80.00", source: "self_reported", newest: true }]);
          expect(await rowsOf(emptied), `pass ${String(pass)}`).toEqual([{ weight_kg: null, source: "self_reported", newest: true }]);
          expect(await rowsOf(agrees), `pass ${String(pass)}`).toEqual([]);
          expect(await rowsOf(gone), `pass ${String(pass)}`).toEqual([{ weight_kg: "80.00", source: "self_reported", newest: true }]);
          expect(await rowsOf(goneEmptied), `pass ${String(pass)}`).toEqual([{ weight_kg: null, source: "self_reported", newest: true }]);
          expect(await rowsOf(purged), `pass ${String(pass)}`).toEqual([]);
          expect(await ageOf(young), `pass ${String(pass)}`).toBeNull();
          expect(await ageOf(adult), `pass ${String(pass)}`).toBe(16);
        }

        // What the rows are FOR: once the column is gone, the live reader
        // every screen calls returns the number the column held, so nothing
        // vanishes — including for the soft-deleted person once restoreUser
        // brings them back.
        for (const [userId, expected] of [[noRow, 80], [differs, 80], [emptied, null], [agrees, 82], [gone, 80], [goneEmptied, null]] as const) {
          expect(await currentWeightKg(tx, userId), userId).toBe(expected);
        }
        throw new Error("ROLLBACK-0027-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0027-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0014`'s BACKFILL, and it is the one thing standing between the
   *  gym-details card and shipping DEAD.
   *
   *  `privilegesFor` prefers the STORED set over the role template, so an owner
   *  appointed before `org.manage` existed carries a set without it and is 403'd
   *  on their own gym — and the "change everyone on this role too?" button that
   *  would re-grant it belongs to a card that is not built. The template's own
   *  half is pinned in `orgs.routes.test.ts`; this is the half that covers rows
   *  that were already in the database when the migration landed.
   *
   *  **THE OBVIOUS VERSION OF THIS TEST CANNOT FAIL, and it was written and
   *  measured before this one replaced it.** "No owner row is missing the
   *  privilege" is a query that comes back empty on any database with no owner
   *  rows — and the local docker Postgres this suite is meant to run against has
   *  `owner_rows=0` (measured 2026-08-26). A green assertion over an empty set
   *  is :5104 F5's shape and :18652's C/H-3 exactly: a verdict that depends on
   *  which database you point it at is worse than a missing one.
   *
   *  **So the test BUILDS ITS OWN LEGACY ROW** (:18652's own fix for O111) — an
   *  owner carrying the pre-`0014` six — and runs the backfill **read out of the
   *  shipped migration file**, never a copy re-typed here. A guard that asserts
   *  a hand-written copy of the thing it guards is the defect :12227 recorded;
   *  reading the artifact is the same standard `pg_get_constraintdef` holds the
   *  CHECK to one test above.
   *
   *  Rolled back, so nothing this test creates survives it. */
  it("0014's backfill gives a pre-existing owner the new privilege", async () => {
    const migration = await readFile(
      new URL("../drizzle/0014_org_manage_and_country.sql", import.meta.url),
      "utf8",
    );
    // The statement, taken whole out of the file. `--> statement-breakpoint` is
    // drizzle's own separator, so each chunk is one statement exactly as the
    // migrator ran it — leading `--` comments and all, which Postgres ignores.
    //
    // Matched on `array_append` rather than on the chunk STARTING with UPDATE:
    // the statement is preceded by its own comment block, so the strict version
    // found nothing and this test failed loudly on its first run. That failure
    // is worth recording rather than tidying away — it is the proof that this
    // test genuinely reads the shipped file, which is the whole reason it is
    // written this way.
    const chunks = migration.split("--> statement-breakpoint").map((s) => s.trim());
    const matches = chunks.filter((s) => s.includes("array_append"));
    const backfill = matches[0];
    if (matches.length !== 1 || backfill === undefined || !backfill.includes("UPDATE")) {
      throw new Error(
        `0014 no longer contains exactly one backfill UPDATE (found ${String(matches.length)})`,
      );
    }

    const legacySix = [
      "codes.invite", "codes.manage", "members.confirm",
      "members.read", "members.remove", "staff.manage",
    ];

    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`
          INSERT INTO users (display_name) VALUES ('zz-0014-legacy-owner') RETURNING id`;
        const userId = user?.id;
        if (userId === undefined) throw new Error("legacy-owner fixture insert failed");
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id)
          VALUES ('zz-0014-legacy', 'zz 0014 legacy', ${userId}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("legacy-owner gym insert failed");
        await tx`
          INSERT INTO gym_staff (gym_id, user_id, role, privileges)
          VALUES (${gymId}, ${userId}, 'owner', ${legacySix})`;

        // THE SUBJECT EXISTS AND IS IN THE STATE THE BACKFILL IS FOR. Without
        // this the whole test could run against a row that already had the
        // privilege and still go green.
        const [before] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
        expect(before?.privileges).not.toContain("org.manage");

        await tx.unsafe(backfill);

        const [after] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
        expect(after?.privileges).toContain("org.manage");
        // Nothing else moved — a backfill that rewrote the set instead of adding
        // to it would take powers away from the very people it is repairing.
        for (const p of legacySix) expect(after?.privileges).toContain(p);

        throw new Error("ROLLBACK-0014-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0014-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0066`'s rename, on a copy of the table (the real one's index already refuses two
   *  of a name): the oldest device keeps its name, each other gets the start of its own id
   *  after it, a switched-off twin and another gym's are left alone, and the index builds. */
  it("0066 renames devices that share a name so its index builds, and leaves the rest", async () => {
    const migration = await readFile(new URL("../drizzle/0066_checkin_device_names.sql", import.meta.url), "utf8");
    const [rename, index] = migration.split("--> statement-breakpoint").map((s) => s.trim());
    if (rename === undefined || index === undefined || !rename.includes("UPDATE") || !index.includes("CREATE UNIQUE INDEX")) {
      throw new Error("0066 no longer holds its rename and its index");
    }
    const onCopy = (statement: string): string =>
      statement.replaceAll('"gym_checkin_devices_gym_name_uq"', '"zz_0066_name_uq"').replaceAll('"gym_checkin_devices"', '"zz_0066_devices"');
    const gymA = "00000000-0000-4000-8000-0000000066a1";
    const gymB = "00000000-0000-4000-8000-0000000066b1";
    const long = "L".repeat(60);

    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE zz_0066_devices (LIKE gym_checkin_devices INCLUDING DEFAULTS) ON COMMIT DROP`;
        const add = (id: string, gymId: string, name: string, minutesAgo: number, off = false) => tx`
          INSERT INTO zz_0066_devices (id, gym_id, name, created_at, switched_off_at)
          VALUES (${id}, ${gymId}, ${name}, now() - make_interval(mins => ${minutesAgo}), ${off ? tx`now()` : null})`;
        await add("11111111-0000-4000-8000-000000000001", gymA, "Front desk", 30);
        await add("22222222-0000-4000-8000-000000000002", gymA, "front DESK", 20);
        await add("33333333-0000-4000-8000-000000000003", gymA, "Front desk", 10, true);
        await add("44444444-0000-4000-8000-000000000004", gymB, "Front desk", 5);
        await add("55555555-0000-4000-8000-000000000005", gymA, long, 4);
        await add("66666666-0000-4000-8000-000000000006", gymA, long, 3);

        await tx.unsafe(onCopy(rename));
        await tx.unsafe(onCopy(rename));
        await tx.unsafe(onCopy(index));

        const rows = await tx<{ id: string; name: string }[]>`SELECT id, name FROM zz_0066_devices ORDER BY id`;
        expect(rows.map((r) => r.name)).toEqual([
          "Front desk",
          "front DESK (22222222)",
          "Front desk",
          "Front desk",
          long,
          `${"L".repeat(49)} (66666666)`,
        ]);
        expect(rows.every((r) => r.name.length <= 60)).toBe(true);
        throw new Error("ROLLBACK-0066-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0066-FIXTURE") return;
        throw err;
      });
  });

  /** `0064`'s backfill: an owner's and a manager's stored ticks gain "check people in";
   *  a trainer's, and a row reading its role's defaults, are left as they were. */
  it("0064's backfill gives owners and managers attendance.mark and nobody else", async () => {
    const migration = await readFile(new URL("../drizzle/0064_attendance_mark.sql", import.meta.url), "utf8");
    const matches = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    const backfill = matches.find((s) => /UPDATE "gym_staff"\s/.test(s));
    const invites = matches.find((s) => s.includes('UPDATE "gym_staff_invites"'));
    if (matches.length !== 2 || backfill === undefined || invites === undefined) {
      throw new Error(`0064 no longer contains its two backfill UPDATEs (found ${String(matches.length)})`);
    }
    const before = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults"]) {
          const [user] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name) VALUES (${`zz-0064-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0064 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0064', 'zz 0064', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0064 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;

        // Invitations: a manager's still waiting gets it; a trainer's, a gym's own role's and
        // a cancelled one are left alone.
        const invite = (email: string, role: string, roleName: string | null, state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, role_name, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, ${role}, ${before}, ${roleName}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0064-a@example.com", "manager", null, "pending");
        await invite("zz-0064-b@example.com", "trainer", null, "pending");
        await invite("zz-0064-c@example.com", "manager", "Front desk", "pending");
        await invite("zz-0064-d@example.com", "manager", null, "cancelled");

        await tx.unsafe(backfill);
        await tx.unsafe(backfill);
        await tx.unsafe(invites);
        await tx.unsafe(invites);

        const invited = await tx<{ email: string; privileges: string[] }[]>`
          SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`;
        expect(invited).toEqual([
          { email: "zz-0064-a@example.com", privileges: [...before, "attendance.mark"] },
          { email: "zz-0064-b@example.com", privileges: before },
          { email: "zz-0064-c@example.com", privileges: before },
          { email: "zz-0064-d@example.com", privileges: before },
        ]);

        const rows = await tx<{ display_name: string; privileges: string[] | null }[]>`
          SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
          WHERE s.gym_id = ${gymId} ORDER BY u.display_name`;
        expect(rows).toEqual([
          { display_name: "zz-0064-defaults", privileges: null },
          { display_name: "zz-0064-manager", privileges: [...before, "attendance.mark"] },
          { display_name: "zz-0064-owner", privileges: [...before, "attendance.mark"] },
          { display_name: "zz-0064-trainer", privileges: before },
        ]);
        throw new Error("ROLLBACK-0064-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0064-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0067`'s backfill: an owner's and a manager's stored ticks gain the Leaderboard page;
   *  a trainer's, and a row reading its role's defaults, are left as they were. */
  it("0067's backfill gives owners and managers leaderboard.manage and nobody else", async () => {
    const migration = await readFile(new URL("../drizzle/0067_leaderboard_console.sql", import.meta.url), "utf8");
    const matches = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    const backfill = matches.find((s) => /UPDATE "gym_staff"\s/.test(s));
    const invites = matches.find((s) => s.includes('UPDATE "gym_staff_invites"'));
    if (matches.length !== 2 || backfill === undefined || invites === undefined) {
      throw new Error(`0067 no longer contains its two backfill UPDATEs (found ${String(matches.length)})`);
    }
    const before = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults", "frontdesk"]) {
          const [user] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name) VALUES (${`zz-0067-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0067 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0067', 'zz 0067', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0067 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges, role_name) VALUES (${gymId}, ${ids.frontdesk ?? ""}, 'manager', ${before}, 'Front desk')`;

        // Invitations: a manager's still waiting gets it; a trainer's, a gym's own role's and
        // a cancelled one are left alone.
        const invite = (email: string, role: string, roleName: string | null, state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, role_name, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, ${role}, ${before}, ${roleName}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0067-a@example.com", "manager", null, "pending");
        await invite("zz-0067-b@example.com", "trainer", null, "pending");
        await invite("zz-0067-c@example.com", "manager", "Front desk", "pending");
        await invite("zz-0067-d@example.com", "manager", null, "cancelled");

        await tx.unsafe(backfill);
        await tx.unsafe(backfill);
        await tx.unsafe(invites);
        await tx.unsafe(invites);

        const invited = await tx<{ email: string; privileges: string[] }[]>`
          SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`;
        expect(invited).toEqual([
          { email: "zz-0067-a@example.com", privileges: [...before, "leaderboard.manage"] },
          { email: "zz-0067-b@example.com", privileges: before },
          { email: "zz-0067-c@example.com", privileges: before },
          { email: "zz-0067-d@example.com", privileges: before },
        ]);

        const rows = await tx<{ display_name: string; privileges: string[] | null }[]>`
          SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
          WHERE s.gym_id = ${gymId} ORDER BY u.display_name`;
        expect(rows).toEqual([
          { display_name: "zz-0067-defaults", privileges: null },
          // One of the gym's own roles: the owner chose its ticks.
          { display_name: "zz-0067-frontdesk", privileges: before },
          { display_name: "zz-0067-manager", privileges: [...before, "leaderboard.manage"] },
          { display_name: "zz-0067-owner", privileges: [...before, "leaderboard.manage"] },
          { display_name: "zz-0067-trainer", privileges: before },
        ]);
        throw new Error("ROLLBACK-0067-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0067-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0069`'s backfill: an owner's and a manager's stored ticks gain the price list;
   *  a trainer's, and a row reading its role's defaults, are left as they were. */
  it("0069's backfill gives owners and managers memberships.manage and nobody else", async () => {
    const migration = await readFile(new URL("../drizzle/0069_membership_types.sql", import.meta.url), "utf8");
    const matches = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    const backfill = matches.find((s) => /UPDATE "gym_staff"\s/.test(s));
    const invites = matches.find((s) => s.includes('UPDATE "gym_staff_invites"'));
    if (matches.length !== 2 || backfill === undefined || invites === undefined) {
      throw new Error(`0069 no longer contains its two backfill UPDATEs (found ${String(matches.length)})`);
    }
    const before = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults", "frontdesk"]) {
          const [user] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name) VALUES (${`zz-0069-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0069 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0069', 'zz 0069', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0069 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges, role_name) VALUES (${gymId}, ${ids.frontdesk ?? ""}, 'manager', ${before}, 'Front desk')`;

        // Invitations: a manager's still waiting gets it; a trainer's, a gym's own role's and
        // a cancelled one are left alone.
        const invite = (email: string, role: string, roleName: string | null, state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, role_name, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, ${role}, ${before}, ${roleName}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0069-a@example.com", "manager", null, "pending");
        await invite("zz-0069-b@example.com", "trainer", null, "pending");
        await invite("zz-0069-c@example.com", "manager", "Front desk", "pending");
        await invite("zz-0069-d@example.com", "manager", null, "cancelled");

        await tx.unsafe(backfill);
        await tx.unsafe(backfill);
        await tx.unsafe(invites);
        await tx.unsafe(invites);

        const invited = await tx<{ email: string; privileges: string[] }[]>`
          SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`;
        expect(invited).toEqual([
          { email: "zz-0069-a@example.com", privileges: [...before, "memberships.manage"] },
          { email: "zz-0069-b@example.com", privileges: before },
          { email: "zz-0069-c@example.com", privileges: before },
          { email: "zz-0069-d@example.com", privileges: before },
        ]);

        const rows = await tx<{ display_name: string; privileges: string[] | null }[]>`
          SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
          WHERE s.gym_id = ${gymId} ORDER BY u.display_name`;
        expect(rows).toEqual([
          { display_name: "zz-0069-defaults", privileges: null },
          // One of the gym's own roles: the owner chose its ticks.
          { display_name: "zz-0069-frontdesk", privileges: before },
          { display_name: "zz-0069-manager", privileges: [...before, "memberships.manage"] },
          { display_name: "zz-0069-owner", privileges: [...before, "memberships.manage"] },
          { display_name: "zz-0069-trainer", privileges: before },
        ]);
        throw new Error("ROLLBACK-0069-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0069-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0071`'s backfill: an owner's and a manager's stored ticks gain the Updates page;
   *  a trainer's, and a row reading its role's defaults, are left as they were. */
  it("0071's backfill gives owners and managers posts.manage and nobody else", async () => {
    const migration = await readFile(new URL("../drizzle/0071_gym_posts.sql", import.meta.url), "utf8");
    const matches = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    const backfill = matches.find((s) => /UPDATE "gym_staff"\s/.test(s));
    const invites = matches.find((s) => s.includes('UPDATE "gym_staff_invites"'));
    if (matches.length !== 2 || backfill === undefined || invites === undefined) {
      throw new Error(`0071 no longer contains its two backfill UPDATEs (found ${String(matches.length)})`);
    }
    const before = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults", "frontdesk"]) {
          const [user] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name) VALUES (${`zz-0071-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0071 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0071', 'zz 0071', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0071 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges, role_name) VALUES (${gymId}, ${ids.frontdesk ?? ""}, 'manager', ${before}, 'Front desk')`;

        // Invitations: a manager's still waiting gets it; a trainer's, a gym's own role's and
        // a cancelled one are left alone.
        const invite = (email: string, role: string, roleName: string | null, state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, role_name, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, ${role}, ${before}, ${roleName}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0071-a@example.com", "manager", null, "pending");
        await invite("zz-0071-b@example.com", "trainer", null, "pending");
        await invite("zz-0071-c@example.com", "manager", "Front desk", "pending");
        await invite("zz-0071-d@example.com", "manager", null, "cancelled");

        await tx.unsafe(backfill);
        await tx.unsafe(backfill);
        await tx.unsafe(invites);
        await tx.unsafe(invites);

        const invited = await tx<{ email: string; privileges: string[] }[]>`
          SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`;
        expect(invited).toEqual([
          { email: "zz-0071-a@example.com", privileges: [...before, "posts.manage"] },
          { email: "zz-0071-b@example.com", privileges: before },
          { email: "zz-0071-c@example.com", privileges: before },
          { email: "zz-0071-d@example.com", privileges: before },
        ]);

        const rows = await tx<{ display_name: string; privileges: string[] | null }[]>`
          SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
          WHERE s.gym_id = ${gymId} ORDER BY u.display_name`;
        expect(rows).toEqual([
          { display_name: "zz-0071-defaults", privileges: null },
          // One of the gym's own roles: the owner chose its ticks.
          { display_name: "zz-0071-frontdesk", privileges: before },
          { display_name: "zz-0071-manager", privileges: [...before, "posts.manage"] },
          { display_name: "zz-0071-owner", privileges: [...before, "posts.manage"] },
          { display_name: "zz-0071-trainer", privileges: before },
        ]);
        throw new Error("ROLLBACK-0071-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0071-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0091`'s backfill: an owner's and a manager's stored ticks gain the Reports page;
   *  a trainer's, and a row reading its role's defaults, are left as they were. */
  it("0091's backfill gives owners and managers reports.read and nobody else", async () => {
    const migration = await readFile(new URL("../drizzle/0091_reports_read.sql", import.meta.url), "utf8");
    const matches = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    const backfill = matches.find((s) => /UPDATE "gym_staff"\s/.test(s));
    const invites = matches.find((s) => s.includes('UPDATE "gym_staff_invites"'));
    if (matches.length !== 2 || backfill === undefined || invites === undefined) {
      throw new Error(`0091 no longer contains its two backfill UPDATEs (found ${String(matches.length)})`);
    }
    const before = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults", "frontdesk"]) {
          const [user] = await tx<{ id: string }[]>`
            INSERT INTO users (display_name) VALUES (${`zz-0091-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0091 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0091', 'zz 0091', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0091 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${before})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges, role_name) VALUES (${gymId}, ${ids.frontdesk ?? ""}, 'manager', ${before}, 'Front desk')`;

        // Invitations: a manager's still waiting gets it; a trainer's, a gym's own role's and
        // a cancelled one are left alone.
        const invite = (email: string, role: string, roleName: string | null, state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, role_name, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, ${role}, ${before}, ${roleName}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0091-a@example.com", "manager", null, "pending");
        await invite("zz-0091-b@example.com", "trainer", null, "pending");
        await invite("zz-0091-c@example.com", "manager", "Front desk", "pending");
        await invite("zz-0091-d@example.com", "manager", null, "cancelled");

        await tx.unsafe(backfill);
        await tx.unsafe(backfill);
        await tx.unsafe(invites);
        await tx.unsafe(invites);

        const invited = await tx<{ email: string; privileges: string[] }[]>`
          SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`;
        expect(invited).toEqual([
          { email: "zz-0091-a@example.com", privileges: [...before, "reports.read"] },
          { email: "zz-0091-b@example.com", privileges: before },
          { email: "zz-0091-c@example.com", privileges: before },
          { email: "zz-0091-d@example.com", privileges: before },
        ]);

        const rows = await tx<{ display_name: string; privileges: string[] | null }[]>`
          SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
          WHERE s.gym_id = ${gymId} ORDER BY u.display_name`;
        expect(rows).toEqual([
          { display_name: "zz-0091-defaults", privileges: null },
          // One of the gym's own roles: the owner chose its ticks.
          { display_name: "zz-0091-frontdesk", privileges: before },
          { display_name: "zz-0091-manager", privileges: [...before, "reports.read"] },
          { display_name: "zz-0091-owner", privileges: [...before, "reports.read"] },
          { display_name: "zz-0091-trainer", privileges: before },
        ]);
        throw new Error("ROLLBACK-0091-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0091-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `0093`'s backfill: whoever holds the list's tick in a stored set gains the payments
   *  tick, on staff, on an invitation still waiting and on a gym's own saved role;
   *  nobody without it does, and a row reading its role's defaults is left as it was. */
  it("0093's backfill gives billing.members to every stored set holding members.confirm, and to no other", async () => {
    const migration = await readFile(new URL("../drizzle/0093_member_bills.sql", import.meta.url), "utf8");
    const updates = migration
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.includes("array_append"));
    if (updates.length !== 3) throw new Error(`0093 no longer contains its three backfill UPDATEs (found ${String(updates.length)})`);
    const holds = ["members.read", "members.confirm"];
    const lacks = ["members.read", "attendance.read"];

    await sql
      .begin(async (tx) => {
        const ids: Record<string, string> = {};
        for (const name of ["owner", "manager", "trainer", "defaults", "desk"]) {
          const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES (${`zz-0093-${name}`}) RETURNING id`;
          if (user === undefined) throw new Error("0093 user insert failed");
          ids[name] = user.id;
        }
        const owner = ids.owner ?? "";
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id) VALUES ('zz-0093', 'zz 0093', ${owner}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("0093 gym insert failed");
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${owner}, 'owner', ${holds})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.manager ?? ""}, 'manager', ${lacks})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.trainer ?? ""}, 'trainer', ${holds})`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${ids.defaults ?? ""}, 'manager', NULL)`;
        await tx`INSERT INTO gym_staff (gym_id, user_id, role, privileges, role_name) VALUES (${gymId}, ${ids.desk ?? ""}, 'manager', ${holds}, 'Front desk')`;
        const invite = (email: string, privileges: string[], state: string) => tx`
          INSERT INTO gym_staff_invites (gym_id, email, role, privileges, created_at, expires_at, state, answered_at)
          VALUES (${gymId}, ${email}, 'manager', ${privileges}, now(), now() + interval '7 days', ${state},
                  ${state === "pending" ? null : tx`now()`})`;
        await invite("zz-0093-a@example.com", holds, "pending");
        await invite("zz-0093-b@example.com", lacks, "pending");
        await invite("zz-0093-c@example.com", holds, "cancelled");
        await tx`INSERT INTO gym_staff_roles (gym_id, name, privileges, created_at) VALUES (${gymId}, 'Front desk', ${holds}, now())`;
        await tx`INSERT INTO gym_staff_roles (gym_id, name, privileges, created_at) VALUES (${gymId}, 'Coach', ${lacks}, now())`;

        for (const update of [...updates, ...updates]) await tx.unsafe(update);

        const gained = [...holds, "billing.members"];
        expect(
          await tx<{ display_name: string; privileges: string[] | null }[]>`
            SELECT u.display_name, s.privileges FROM gym_staff s JOIN users u ON u.id = s.user_id
            WHERE s.gym_id = ${gymId} ORDER BY u.display_name`,
        ).toEqual([
          { display_name: "zz-0093-defaults", privileges: null },
          { display_name: "zz-0093-desk", privileges: gained },
          { display_name: "zz-0093-manager", privileges: lacks },
          { display_name: "zz-0093-owner", privileges: gained },
          { display_name: "zz-0093-trainer", privileges: gained },
        ]);
        expect(
          await tx<{ email: string; privileges: string[] }[]>`
            SELECT email::text AS email, privileges FROM gym_staff_invites WHERE gym_id = ${gymId} ORDER BY email`,
        ).toEqual([
          { email: "zz-0093-a@example.com", privileges: gained },
          { email: "zz-0093-b@example.com", privileges: lacks },
          { email: "zz-0093-c@example.com", privileges: holds },
        ]);
        expect(
          await tx<{ name: string; privileges: string[] }[]>`
            SELECT name::text AS name, privileges FROM gym_staff_roles WHERE gym_id = ${gymId} ORDER BY name`,
        ).toEqual([
          { name: "Coach", privileges: lacks },
          { name: "Front desk", privileges: gained },
        ]);
        throw new Error("ROLLBACK-0093-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0093-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  it("0093's bills and payments: each CHECK bites, one bill a period, one row a request and a company's id, and they name only their own gym's rows", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0093-bills') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const made: { gym: string; held: string }[] = [];
        for (const slug of ["zz-0093-a", "zz-0093-b"]) {
          const [gym] = await tx<{ id: string }[]>`INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, ${slug}, 'Europe/London', ${user.id}) RETURNING id`;
          if (gym === undefined) throw new Error("no gym");
          const [entry] = await tx<{ id: string }[]>`
            INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
            VALUES (${gym.id}, 'Zz Person', ${slug + "@example.com"}, ${"0".repeat(63) + slug.slice(-1)}, 'typed') RETURNING id`;
          const [type] = await tx<{ id: string }[]>`
            INSERT INTO gym_membership_types (gym_id, name, kind, price_minor, currency, term_count, term_unit, access)
            VALUES (${gym.id}, 'Gold', 'recurring', 4999, 'GBP', 1, 'month', 'all_classes') RETURNING id`;
          if (entry === undefined || type === undefined) throw new Error("no entry or type");
          const [held] = await tx<{ id: string }[]>`
            INSERT INTO gym_held_memberships (gym_id, entry_id, membership_type_id, request_key, kind, price_minor, currency, term_count, term_unit, starts_on, renews)
            VALUES (${gym.id}, ${entry.id}, ${type.id}, gen_random_uuid(), 'recurring', 4999, 'GBP', 1, 'month', '2026-01-15', true) RETURNING id`;
          if (held === undefined) throw new Error("no membership");
          made.push({ gym: gym.id, held: held.id });
        }
        const [one, two] = made;
        if (one === undefined || two === undefined) throw new Error("no gyms");

        /** Runs a statement that must be refused, inside a savepoint, and answers the constraint. */
        const refused = async (run: (sp: typeof tx) => Promise<unknown>): Promise<string> => {
          try {
            await tx.savepoint(async (sp) => {
              await run(sp);
            });
          } catch (err) {
            return (err as { constraint_name?: string }).constraint_name ?? "no constraint";
          }
          return "accepted";
        };
        const bill = (sp: typeof tx, over: Record<string, unknown> = {}) => {
          const b = { gym: one.gym, held: one.held, period: 0, amount: 4999, currency: "GBP", status: "open", ...over };
          return sp<{ id: string }[]>`
            INSERT INTO gym_member_bills (gym_id, held_membership_id, period_index, amount_minor, currency, due_on, status)
            VALUES (${b.gym}, ${b.held}, ${b.period}, ${b.amount}, ${b.currency}, '2026-01-15', ${b.status})
            RETURNING id`;
        };
        const [first] = await bill(tx);
        if (first === undefined) throw new Error("no bill");
        expect(await refused((sp) => bill(sp))).toBe("gym_member_bills_period_uq");
        expect(await refused((sp) => bill(sp, { period: 1, amount: 0 }))).toBe("gym_member_bills_amount_check");
        expect(await refused((sp) => bill(sp, { period: 1, currency: "gbp" }))).toBe("gym_member_bills_currency_check");
        expect(await refused((sp) => bill(sp, { period: 1, status: "overdue" }))).toBe("gym_member_bills_status_check");
        expect(await refused((sp) => bill(sp, { period: -1 }))).toBe("gym_member_bills_period_check");
        // The days a bill is for: both or neither, and never backwards.
        const covers = (sp: typeof tx, from: string | null, to: string | null) => sp`
          INSERT INTO gym_member_bills (gym_id, held_membership_id, period_index, amount_minor, currency, due_on, covers_from, covers_to)
          VALUES (${one.gym}, ${one.held}, 5, 4999, 'GBP', '2026-06-15', ${from}::date, ${to}::date)`;
        expect(await refused((sp) => covers(sp, "2026-06-15", null))).toBe("gym_member_bills_covers_check");
        expect(await refused((sp) => covers(sp, "2026-06-15", "2026-06-14"))).toBe("gym_member_bills_covers_check");
        // Another gym's membership under this gym's id.
        expect(await refused((sp) => bill(sp, { held: two.held, period: 1 }))).toBe("gym_member_bills_membership_fk");

        const key = "00000000-0000-4000-8000-000000009300";
        const payment = (sp: typeof tx, over: Record<string, unknown> = {}) => {
          const p = { gym: one.gym, bill: first.id, amount: 4999, method: "cash", provider: null, providerId: null, key, ...over };
          // The gym's next receipt number, taken as the app takes it (0114).
          return sp`
            WITH n AS (UPDATE gyms SET receipts_issued = receipts_issued + 1 WHERE id = ${p.gym} RETURNING receipts_issued AS number)
            INSERT INTO gym_member_payments (gym_id, bill_id, amount_minor, currency, method, provider, provider_payment_id, request_key, paid_on, receipt_number)
            SELECT ${p.gym}, ${p.bill}, ${p.amount}, 'GBP', ${p.method}, ${p.provider as string | null},
                   ${p.providerId as string | null}, ${p.key}, '2026-01-15', n.number FROM n`;
        };
        await payment(tx);
        const other = "00000000-0000-4000-8000-000000009301";
        expect(await refused((sp) => payment(sp))).toBe("gym_member_payments_request_uq");
        expect(await refused((sp) => payment(sp, { key: other, amount: 0 }))).toBe("gym_member_payments_amount_check");
        expect(await refused((sp) => payment(sp, { key: other, method: "cheque" }))).toBe("gym_member_payments_method_check");
        // A company's payment needs the company's id, and a hand-recorded one has none.
        expect(await refused((sp) => payment(sp, { key: other, method: "company" }))).toBe("gym_member_payments_provider_check");
        expect(await refused((sp) => payment(sp, { key: other, provider: "square", providerId: "p1" }))).toBe("gym_member_payments_provider_check");
        await payment(tx, { key: other, method: "company", provider: "square", providerId: "p1" });
        expect(
          await refused((sp) => payment(sp, { key: "00000000-0000-4000-8000-000000009302", method: "company", provider: "square", providerId: "p1" })),
        ).toBe("gym_member_payments_provider_uq");
        // This gym's bill under another gym's id.
        expect(await refused((sp) => payment(sp, { gym: two.gym, key: "00000000-0000-4000-8000-000000009303" }))).toBe("gym_member_payments_bill_fk");
        expect(await refused((sp) => sp`UPDATE gyms SET bills_overdue_days = 61 WHERE id = ${one.gym}`)).toBe("gyms_bills_overdue_days_check");

        // The membership gone, its bills and their payments go with it.
        await tx`DELETE FROM gym_held_memberships WHERE id = ${one.held}`;
        const [left] = await tx<{ bills: number; payments: number }[]>`
          SELECT (SELECT count(*)::int FROM gym_member_bills WHERE gym_id = ${one.gym}) AS bills,
                 (SELECT count(*)::int FROM gym_member_payments WHERE gym_id = ${one.gym}) AS payments`;
        expect(left).toEqual({ bills: 0, payments: 0 });
        throw new Error("ROLLBACK-0093-TABLES-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0093-TABLES-FIXTURE") return;
        throw err;
      });
  });

  it("0070's held memberships: each CHECK bites, a membership names only its own gym's record and type, and goes with its record", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0070-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gymOf = async (slug: string) => {
          const [gym] = await tx<{ id: string }[]>`
            INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0070', 'Europe/London', ${user.id}) RETURNING id`;
          if (gym === undefined) throw new Error("no gym");
          const [entry] = await tx<{ id: string }[]>`
            INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
            VALUES (${gym.id}, 'Zz Person', ${slug + "@example.com"}, ${"0".repeat(63) + slug.slice(-1)}, 'typed') RETURNING id`;
          const [type] = await tx<{ id: string }[]>`
            INSERT INTO gym_membership_types (gym_id, name, kind, price_minor, currency, term_count, term_unit, access)
            VALUES (${gym.id}, 'Gold', 'recurring', 4999, 'GBP', 1, 'month', 'all_classes') RETURNING id`;
          if (entry === undefined || type === undefined) throw new Error("no fixture");
          return { gym: gym.id, entry: entry.id, type: type.id };
        };
        const a = await gymOf("zz-0070-a");
        const b = await gymOf("zz-0070-b");

        const row = (over: Record<string, unknown> = {}) => ({
          gym_id: a.gym,
          entry_id: a.entry,
          membership_type_id: a.type,
          request_key: "00000000-0000-4000-8000-000000000070",
          kind: "recurring",
          price_minor: 4999,
          currency: "GBP",
          term_count: 1,
          term_unit: "month",
          pack_classes: null,
          pack_days: null,
          starts_on: "2026-10-04",
          frozen_days: 0,
          status: "active",
          frozen_on: null,
          cancelled_on: null,
          paid_periods: 1,
          paid_floor: 0,
          renews: true,
          classes_left: null,
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (over: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_held_memberships ${sp(row({ request_key: randomUUID(), ...over }))}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        const pack = { kind: "pack", term_count: null, term_unit: null, pack_classes: 10, pack_days: 60, classes_left: 10, renews: false };

        expect(await put({})).toBe("ok");
        expect(await put(pack)).toBe("ok");
        const refused: [string, Record<string, unknown>, string][] = [
          ["a status of its own", { status: "paused" }, "gym_held_memberships_status_check"],
          ["frozen with no day", { status: "frozen" }, "gym_held_memberships_frozen_check"],
          ["a frozen day while active", { frozen_on: "2026-10-05" }, "gym_held_memberships_frozen_check"],
          ["cancelled with no day", { status: "cancelled" }, "gym_held_memberships_cancelled_check"],
          ["fewer than no days frozen", { frozen_days: -1 }, "gym_held_memberships_frozen_days_check"],
          ["paid for fewer periods than it was given with", { paid_periods: 2, paid_floor: 3 }, "gym_held_memberships_paid_check"],
          ["a pack given with earlier periods", { ...pack, paid_periods: 1, paid_floor: 1 }, "gym_held_memberships_paid_check"],
          ["a pack with a term", { ...pack, term_count: 1, term_unit: "month" }, "gym_held_memberships_shape_check"],
          ["a pack with more classes left than it holds", { ...pack, classes_left: 11 }, "gym_held_memberships_shape_check"],
          ["a monthly counted in classes", { classes_left: 3 }, "gym_held_memberships_shape_check"],
          ["a repeating membership by the day", { term_unit: "day" }, "gym_held_memberships_shape_check"],
          ["a pack paid twice", { ...pack, paid_periods: 2 }, "gym_held_memberships_paid_check"],
          ["a free one marked paid", { price_minor: 0 }, "gym_held_memberships_paid_check"],
          ["a pack that renews", { ...pack, renews: true }, "gym_held_memberships_renews_check"],
          ["a price in no money", { currency: "gbp" }, "gym_held_memberships_currency_check"],
          ["the same request twice", { request_key: "00000000-0000-4000-8000-000000000070" }, "gym_held_memberships_request_uq"],
          ["another gym's record", { entry_id: b.entry }, "gym_held_memberships_entry_fk"],
          ["another gym's type", { membership_type_id: b.type }, "gym_held_memberships_type_fk"],
        ];
        expect(await put({ request_key: "00000000-0000-4000-8000-000000000070" })).toBe("ok");
        for (const [what, over, constraint] of refused) expect(await put(over), what).toBe(constraint);

        // A type somebody holds cannot be deleted; a record deleted takes its memberships.
        const deleteType = await tx
          .savepoint((sp) => sp`DELETE FROM gym_membership_types WHERE id = ${a.type}`)
          .then(() => "deleted", (err: unknown) => (err instanceof postgres.PostgresError ? (err.constraint_name ?? "") : String(err)));
        expect(deleteType).toBe("gym_held_memberships_type_fk");
        await tx`DELETE FROM gym_member_list_entries WHERE id = ${a.entry}`;
        expect(await tx`SELECT 1 FROM gym_held_memberships WHERE gym_id = ${a.gym}`).toHaveLength(0);
        throw new Error("ROLLBACK-0070-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0070-FIXTURE") return;
        throw err;
      });
  });

  it("0073's word links: one link a word whatever its capitals, only to the gym's own type, and a membership is from the list only when written so", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0073-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gymOf = async (slug: string) => {
          const [gym] = await tx<{ id: string }[]>`
            INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0073', 'Europe/London', ${user.id}) RETURNING id`;
          if (gym === undefined) throw new Error("no gym");
          const [entry] = await tx<{ id: string }[]>`
            INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
            VALUES (${gym.id}, 'Zz Person', ${slug + "@example.com"}, ${"0".repeat(63) + slug.slice(-1)}, 'typed') RETURNING id`;
          const [type] = await tx<{ id: string }[]>`
            INSERT INTO gym_membership_types (gym_id, name, kind, price_minor, currency, term_count, term_unit, access)
            VALUES (${gym.id}, 'Gold Monthly', 'recurring', 4999, 'GBP', 1, 'month', 'all_classes') RETURNING id`;
          if (entry === undefined || type === undefined) throw new Error("no fixture");
          return { gym: gym.id, entry: entry.id, type: type.id };
        };
        const a = await gymOf("zz-0073-a");
        const b = await gymOf("zz-0073-b");

        /** The constraint a link trips, or "ok". Each in its own savepoint. */
        const put = async (over: Record<string, unknown>): Promise<string> => {
          const row = { gym_id: a.gym, word_key: "gold", word: "Gold", membership_type_id: a.type, linked_by: user.id, ...over };
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_membership_word_links ${sp(row)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        expect(await put({})).toBe("ok");
        const refused: [string, Record<string, unknown>, string][] = [
          ["the same word again", {}, "gym_membership_word_links_pk"],
          ["the same word in capitals, under the same key", { word: "GOLD" }, "gym_membership_word_links_pk"],
          ["a key that is not the word folded", { word_key: "GOLD", word: "GOLD" }, "gym_membership_word_links_key_check"],
          ["a key of another word", { word_key: "silver" }, "gym_membership_word_links_key_check"],
          ["no word", { word_key: "", word: "" }, "gym_membership_word_links_word_check"],
          ["a word longer than a list keeps", { word_key: "x".repeat(41), word: "x".repeat(41) }, "gym_membership_word_links_word_check"],
          ["another gym's type", { word_key: "silver", word: "Silver", membership_type_id: b.type }, "gym_membership_word_links_type_fk"],
        ];
        for (const [what, over, constraint] of refused) expect(await put(over), what).toBe(constraint);
        // The other gym links the same word to its own type.
        expect(await put({ gym_id: b.gym, membership_type_id: b.type })).toBe("ok");

        // A membership written without the column is one given by hand.
        const [held] = await tx<{ from_list: boolean }[]>`
          INSERT INTO gym_held_memberships
            (gym_id, entry_id, membership_type_id, request_key, kind, price_minor, currency, term_count, term_unit, starts_on, renews)
          VALUES (${a.gym}, ${a.entry}, ${a.type}, ${randomUUID()}, 'recurring', 4999, 'GBP', 1, 'month', '2026-10-04', true)
          RETURNING from_list`;
        expect(held?.from_list).toBe(false);
        throw new Error("ROLLBACK-0073-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0073-FIXTURE") return;
        throw err;
      });
  });

  it("0075's bookings: one booking a person a class at a time, only this gym's class and record, and a class with a booking cannot be deleted", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0075-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gymOf = async (slug: string) => {
          const [gym] = await tx<{ id: string; opens: number; free: number; handover: number; waitlist: number }[]>`
            INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0075', 'Europe/London', ${user.id})
            RETURNING id, booking_opens_days AS opens, booking_free_cancel_minutes AS free, waitlist_handover_minutes AS handover, waitlist_max AS waitlist`;
          if (gym === undefined) throw new Error("no gym");
          // The starting values Kd agreed (RULINGS 2026-09-21): 7 days, 2 hours, 1 day, 20.
          expect([gym.opens, gym.free, gym.handover, gym.waitlist]).toEqual([7, 120, 1440, 20]);
          const [entry] = await tx<{ id: string }[]>`
            INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
            VALUES (${gym.id}, 'Zz Person', ${slug + "@example.com"}, ${"0".repeat(63) + slug.slice(-1)}, 'typed') RETURNING id`;
          const [type] = await tx<{ id: string }[]>`
            INSERT INTO gym_class_types (gym_id, name, minutes, places, colour) VALUES (${gym.id}, 'Spin', 45, 10, 'blue') RETURNING id`;
          if (entry === undefined || type === undefined) throw new Error("no fixture");
          const [session] = await tx<{ id: string }[]>`
            INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes, places)
            VALUES (${gym.id}, ${type.id}, '2026-10-10', 600, '2026-10-10T09:00:00Z', 45, 10) RETURNING id`;
          if (session === undefined) throw new Error("no class");
          return { gym: gym.id, entry: entry.id, session: session.id };
        };
        const a = await gymOf("zz-0075-a");
        const b = await gymOf("zz-0075-b");

        const at = "2026-10-07T09:00:00Z";
        const row = (over: Record<string, unknown> = {}) => ({
          gym_id: a.gym,
          session_id: a.session,
          user_id: user.id,
          entry_id: a.entry,
          status: "cancelled",
          request_key: randomUUID(),
          booked_at: at,
          cancelled_at: at,
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (over: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_class_bookings ${sp(row(over))}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        const booked = { status: "booked", cancelled_at: null };

        // Any number of cancelled ones, and one in use.
        expect(await put({})).toBe("ok");
        expect(await put({})).toBe("ok");
        expect(await put({ ...booked, request_key: "00000000-0000-4000-8000-000000000074", claim_key: "00000000-0000-4000-8000-000000000075" })).toBe("ok");
        const refused: [string, Record<string, unknown>, string][] = [
          ["a second booking of the class in use", booked, "gym_class_bookings_live_uq"],
          ["waiting while booked", { status: "waitlisted", booked_at: null, cancelled_at: null }, "gym_class_bookings_live_uq"],
          ["came, while booked", { status: "attended", cancelled_at: null }, "gym_class_bookings_live_uq"],
          ["a status of its own", { status: "held", cancelled_at: null }, "gym_class_bookings_status_check"],
          ["cancelled with no time", { cancelled_at: null }, "gym_class_bookings_cancelled_check"],
          ["a late cancel of nothing booked", { status: "late_cancelled", booked_at: null }, "gym_class_bookings_booked_check"],
          ["a pack charged for waiting", { pack_charged: true, booked_at: null }, "gym_class_bookings_pack_check"],
          ["the same request twice", { request_key: "00000000-0000-4000-8000-000000000074" }, "gym_class_bookings_request_uq"],
          ["a Claim's request twice", { claim_key: "00000000-0000-4000-8000-000000000075" }, "gym_class_bookings_claim_uq"],
          ["another gym's class", { session_id: b.session }, "gym_class_bookings_session_fk"],
          ["another gym's record", { entry_id: b.entry }, "gym_class_bookings_entry_fk"],
        ];
        for (const [what, over, constraint] of refused) expect(await put(over), what).toBe(constraint);
        // Booked in use: the time it was booked is required.
        const [live] = await tx<{ id: string }[]>`SELECT id FROM gym_class_bookings WHERE request_key = '00000000-0000-4000-8000-000000000074'`;
        const noTime = await tx
          .savepoint((sp) => sp`UPDATE gym_class_bookings SET booked_at = NULL WHERE id = ${live?.id ?? null}`)
          .then(() => "ok", (err: unknown) => (err instanceof postgres.PostgresError ? (err.constraint_name ?? "") : String(err)));
        expect(noTime).toBe("gym_class_bookings_booked_check");

        // A gym's settings stay inside their limits.
        for (const [column, value] of [["booking_opens_days", 0], ["booking_opens_days", 57], ["booking_free_cancel_minutes", -1], ["waitlist_handover_minutes", 10081], ["waitlist_max", 101]] as const) {
          const out = await tx
            .savepoint((sp) => sp`UPDATE gyms SET ${sp({ [column]: value })} WHERE id = ${a.gym}`)
            .then(() => "ok", (err: unknown) => (err instanceof postgres.PostgresError ? (err.constraint_name ?? "") : String(err)));
          expect(out, `${column} ${String(value)}`).toBe("gyms_booking_settings_check");
        }

        // A class with a booking cannot be deleted from under it; a deleted record lets its bookings go.
        const deleteClass = await tx
          .savepoint((sp) => sp`DELETE FROM gym_class_sessions WHERE id = ${a.session}`)
          .then(() => "deleted", (err: unknown) => (err instanceof postgres.PostgresError ? (err.constraint_name ?? "") : String(err)));
        expect(deleteClass).toBe("gym_class_bookings_session_fk");
        await tx`DELETE FROM gym_member_list_entries WHERE id = ${a.entry}`;
        const left = await tx<{ entry_id: string | null; gym_id: string }[]>`SELECT entry_id, gym_id FROM gym_class_bookings WHERE gym_id = ${a.gym}`;
        expect(left).toHaveLength(3);
        expect(left.every((r) => r.entry_id === null && r.gym_id === a.gym)).toBe(true);
        throw new Error("ROLLBACK-0075-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0075-FIXTURE") return;
        throw err;
      });
  });

  it("0080's places: one place a person an event at a time, only this gym's event and record, and a place goes with its event", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0080-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gymOf = async (slug: string) => {
          const [gym] = await tx<{ id: string }[]>`
            INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0080', 'Europe/London', ${user.id}) RETURNING id`;
          if (gym === undefined) throw new Error("no gym");
          const [entry] = await tx<{ id: string }[]>`
            INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
            VALUES (${gym.id}, 'Zz Person', ${slug + "@example.com"}, ${"0".repeat(63) + slug.slice(-1)}, 'typed') RETURNING id`;
          const [event] = await tx<{ id: string }[]>`
            INSERT INTO gym_events (gym_id, event_key, name, starts_on, start_minute, ends_on, end_minute, starts_at, ends_at, places)
            VALUES (${gym.id}, ${randomUUID()}, 'Open Day', '2026-10-17', 600, '2026-10-17', 780, '2026-10-17T09:00:00Z', '2026-10-17T12:00:00Z', 10)
            RETURNING id`;
          if (entry === undefined || event === undefined) throw new Error("no fixture");
          return { gym: gym.id, entry: entry.id, event: event.id };
        };
        const a = await gymOf("zz-0080-a");
        const b = await gymOf("zz-0080-b");

        const at = "2026-10-07T09:00:00Z";
        const row = (over: Record<string, unknown> = {}) => ({
          gym_id: a.gym,
          event_id: a.event,
          user_id: user.id,
          entry_id: a.entry,
          status: "cancelled",
          request_key: randomUUID(),
          coming_at: at,
          cancelled_at: at,
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (over: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_event_places ${sp(row(over))}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        const coming = { status: "coming", cancelled_at: null };

        // Any number given up, and one in use.
        expect(await put({})).toBe("ok");
        expect(await put({})).toBe("ok");
        expect(await put({ ...coming, request_key: "00000000-0000-4000-8000-000000000079", claim_key: "00000000-0000-4000-8000-000000000080" })).toBe("ok");
        const refused: [string, Record<string, unknown>, string][] = [
          ["a second place in use", coming, "gym_event_places_live_uq"],
          ["waiting while coming", { status: "waitlisted", coming_at: null, cancelled_at: null }, "gym_event_places_live_uq"],
          ["a status of its own", { status: "booked", cancelled_at: null }, "gym_event_places_status_check"],
          ["given up with no time", { cancelled_at: null }, "gym_event_places_cancelled_check"],
          ["the same request twice", { request_key: "00000000-0000-4000-8000-000000000079" }, "gym_event_places_request_uq"],
          ["a claim's request twice", { claim_key: "00000000-0000-4000-8000-000000000080" }, "gym_event_places_claim_uq"],
          ["another gym's event", { event_id: b.event }, "gym_event_places_event_fk"],
          ["another gym's record", { entry_id: b.entry }, "gym_event_places_entry_fk"],
        ];
        for (const [what, over, constraint] of refused) expect(await put(over), what).toBe(constraint);
        const [live] = await tx<{ id: string }[]>`SELECT id FROM gym_event_places WHERE request_key = '00000000-0000-4000-8000-000000000079'`;
        const noTime = await tx
          .savepoint((sp) => sp`UPDATE gym_event_places SET coming_at = NULL WHERE id = ${live?.id ?? null}`)
          .then(() => "ok", (err: unknown) => (err instanceof postgres.PostgresError ? (err.constraint_name ?? "") : String(err)));
        expect(noTime).toBe("gym_event_places_coming_check");

        // A deleted record lets its places go; the places go with their gym's event.
        await tx`DELETE FROM gym_member_list_entries WHERE id = ${a.entry}`;
        const left = await tx<{ entry_id: string | null }[]>`SELECT entry_id FROM gym_event_places WHERE gym_id = ${a.gym}`;
        expect(left).toHaveLength(3);
        expect(left.every((r) => r.entry_id === null)).toBe(true);
        await tx`DELETE FROM gym_events WHERE id = ${a.event}`;
        const [gone] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_event_places WHERE gym_id = ${a.gym}`;
        expect(gone?.n).toBe(0);
        throw new Error("ROLLBACK-0080-PLACES-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0080-PLACES-FIXTURE") return;
        throw err;
      });
  });

  it("0082's challenges: a target within its days, a person in a challenge once, only this gym's challenge, and who joined goes with it", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0082-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gymOf = async (slug: string) => {
          const [gym] = await tx<{ id: string }[]>`
            INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0082', 'Europe/London', ${user.id}) RETURNING id`;
          if (gym === undefined) throw new Error("no gym");
          return gym.id;
        };
        const a = await gymOf("zz-0082-a");
        const b = await gymOf("zz-0082-b");
        const row = (over: Record<string, unknown> = {}) => ({
          gym_id: a,
          challenge_key: randomUUID(),
          name: "October",
          subject: "gym_visits",
          measure: "days",
          counted_by: "app",
          starts_on: "2026-10-01",
          ends_on: "2026-10-31",
          target: null,
          who: "everyone",
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (table: "gym_challenges" | "gym_challenge_people", values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO ${sp(table)} ${sp(values)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        const key = "00000000-0000-4000-8000-000000000082";
        expect(await put("gym_challenges", row({ challenge_key: key, target: 31 }))).toBe("ok");
        expect(await put("gym_challenges", row({ starts_on: "2026-10-01", ends_on: "2027-10-01" }))).toBe("ok");
        const refused: [string, Record<string, unknown>, string][] = [
          ["the same key twice", { challenge_key: key }, "gym_challenges_key_uq"],
          ["a target above its days", { target: 32 }, "gym_challenges_target_check"],
          ["a target of nothing", { target: 0 }, "gym_challenges_target_check"],
          ["a last day before the first", { ends_on: "2026-09-30" }, "gym_challenges_days_check"],
          ["367 days", { ends_on: "2027-10-02" }, "gym_challenges_days_check"],
          ["a subject of a shape nobody uses", { subject: "Gym days" }, "gym_challenges_subject_check"],
          ["somebody else in it", { who: "staff" }, "gym_challenges_who_check"],
          ["no name", { name: "" }, "gym_challenges_name_check"],
        ];
        for (const [what, over, constraint] of refused) expect(await put("gym_challenges", row(over)), what).toBe(constraint);

        const [mine] = await tx<{ id: string }[]>`SELECT id FROM gym_challenges WHERE gym_id = ${a} AND challenge_key = ${key}`;
        if (mine === undefined) throw new Error("no challenge");
        const joined = { gym_id: a, challenge_id: mine.id, user_id: user.id };
        expect(await put("gym_challenge_people", joined)).toBe("ok");
        expect(await put("gym_challenge_people", joined), "joined twice").toBe("gym_challenge_people_pk");
        const [other] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0082-other') RETURNING id`;
        expect(await put("gym_challenge_people", { ...joined, user_id: other?.id ?? null, gym_id: b }), "under another gym").toBe("gym_challenge_people_challenge_fk");

        await tx`DELETE FROM gym_challenges WHERE id = ${mine.id}`;
        const [gone] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_challenge_people WHERE user_id = ${user.id}`;
        expect(gone?.n).toBe(0);
        throw new Error("ROLLBACK-0082-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0082-FIXTURE") return;
        throw err;
      });
  });

  it("0086's teams: a team's target past its days, a person in one team a challenge, only a team of that challenge, and a team's people go with it", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0086-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES ('zz-0086-a', 'zz 0086', 'Europe/London', ${user.id}) RETURNING id`;
        if (gym === undefined) throw new Error("no gym");
        const row = (over: Record<string, unknown> = {}) => ({
          gym_id: gym.id,
          challenge_key: randomUUID(),
          name: "October",
          subject: "gym_visits",
          measure: "days",
          counted_by: "app",
          starts_on: "2026-10-01",
          ends_on: "2026-10-07",
          target: null,
          who: "everyone",
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (table: "gym_challenges" | "gym_challenge_teams" | "gym_challenge_team_people", values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO ${sp(table)} ${sp(values)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        // A challenge kept before this migration is one people are in alone.
        const [alone] = await tx<{ id: string; teams: string }[]>`INSERT INTO gym_challenges ${tx(row())} RETURNING id, teams`;
        expect(alone?.teams).toBe("none");
        expect(await put("gym_challenges", row({ target: 8 })), "alone, a target past its seven days").toBe("gym_challenges_target_check");
        expect(await put("gym_challenges", row({ target: 300, teams: "staff" })), "in teams, a target past its days").toBe("ok");
        expect(await put("gym_challenges", row({ target: 1000001, teams: "members" }))).toBe("gym_challenges_target_check");
        expect(await put("gym_challenges", row({ teams: "pairs" }))).toBe("gym_challenges_teams_check");

        const [one] = await tx<{ id: string }[]>`INSERT INTO gym_challenges ${tx(row({ teams: "staff" }))} RETURNING id`;
        const [two] = await tx<{ id: string }[]>`INSERT INTO gym_challenges ${tx(row({ teams: "staff" }))} RETURNING id`;
        if (one === undefined || two === undefined) throw new Error("no challenge");
        const team = (challengeId: string, over: Record<string, unknown> = {}) => ({ gym_id: gym.id, challenge_id: challengeId, name: "Red", position: 0, ...over });
        const [red] = await tx<{ id: string }[]>`INSERT INTO gym_challenge_teams ${tx(team(one.id))} RETURNING id`;
        const [blue] = await tx<{ id: string }[]>`INSERT INTO gym_challenge_teams ${tx(team(one.id, { name: "Blue", position: 1 }))} RETURNING id`;
        const [theirs] = await tx<{ id: string }[]>`INSERT INTO gym_challenge_teams ${tx(team(two.id))} RETURNING id`;
        if (red === undefined || blue === undefined || theirs === undefined) throw new Error("no team");
        expect(await put("gym_challenge_teams", team(one.id, { name: "" }))).toBe("gym_challenge_teams_name_check");
        expect(await put("gym_challenge_teams", team(one.id, { position: 8 }))).toBe("gym_challenge_teams_position_check");
        expect(await put("gym_challenge_teams", team(randomUUID())), "a team of no challenge").toBe("gym_challenge_teams_challenge_fk");

        const person = (over: Record<string, unknown> = {}) => ({ gym_id: gym.id, challenge_id: one.id, team_id: red.id, user_id: user.id, ...over });
        expect(await put("gym_challenge_team_people", person())).toBe("ok");
        expect(await put("gym_challenge_team_people", person({ team_id: blue.id })), "in a second team of one challenge").toBe("gym_challenge_team_people_pk");
        expect(await put("gym_challenge_team_people", person({ challenge_id: two.id })), "in another challenge's team").toBe("gym_challenge_team_people_team_fk");
        expect(await put("gym_challenge_team_people", person({ challenge_id: two.id, team_id: theirs.id })), "the same person in another challenge").toBe("ok");

        await tx`DELETE FROM gym_challenge_teams WHERE id = ${red.id}`;
        const [left] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_challenge_team_people WHERE user_id = ${user.id}`;
        expect(left?.n, "only the removed team's people go").toBe(1);
        await tx`DELETE FROM gym_challenges WHERE id = ${two.id}`;
        const [teams] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_challenge_teams WHERE gym_id = ${gym.id}`;
        const [people] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_challenge_team_people WHERE user_id = ${user.id}`;
        expect([teams?.n, people?.n], "a challenge's teams and their people go with it").toEqual([1, 0]);
        throw new Error("ROLLBACK-0086-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0086-FIXTURE") return;
        throw err;
      });
  });

/** `0118`, on a copy of the table as it was before it (`0082` and `0086`'s shape and
   *  checks): every challenge a gym made is moved onto the list as it was counted, nothing
   *  else in its row changes, the checks hold in their new terms, and a value nobody knows
   *  stops the migration rather than becoming something. */
  it("0118 moves every kind of challenge onto the list as it was counted, and changes nothing else", async () => {
    const migration = await readFile(new URL("../drizzle/0118_challenge_subjects.sql", import.meta.url), "utf8");
    const statements = migration.split("--> statement-breakpoint").map((s) => s.trim());
    if (statements.length !== 16 || !statements.some((s) => s.startsWith('UPDATE "gym_challenges" SET'))) {
      throw new Error(`0118 no longer holds its sixteen statements (found ${String(statements.length)})`);
    }
    const onCopy = (statement: string): string => statement.replaceAll('"gym_challenges"', '"zz_0118_challenges"');
    /** The copy, as the table stood before `0118`. */
    const before = async (tx: postgres.TransactionSql): Promise<void> => {
      await tx`CREATE TEMP TABLE zz_0118_challenges (LIKE gym_challenges INCLUDING DEFAULTS) ON COMMIT DROP`;
      await tx`ALTER TABLE zz_0118_challenges DROP COLUMN subject, DROP COLUMN measure, DROP COLUMN counted_by, ADD COLUMN counts text NOT NULL`;
      await tx.unsafe(`ALTER TABLE zz_0118_challenges
        ADD CONSTRAINT "gym_challenges_counts_check" CHECK ("counts" IN ('gym_days','workout_days','own')),
        ADD CONSTRAINT "gym_challenges_target_check" CHECK ("target" IS NULL OR (("counts" = 'own' OR "teams" <> 'none') AND "target" BETWEEN 1 AND 1000000) OR ("counts" <> 'own' AND "teams" = 'none' AND "target" BETWEEN 1 AND "ends_on" - "starts_on" + 1)),
        ADD CONSTRAINT "gym_challenges_unit_check" CHECK (char_length("unit") <= 30 AND ("counts" = 'own') = ("unit" <> '')),
        ADD CONSTRAINT "gym_challenges_lowest_check" CHECK (NOT "lowest_wins" OR ("counts" = 'own' AND "target" IS NULL))`);
    };
    const gym = "00000000-0000-4000-8000-000000000118";
    const row = (name: string, counts: string, over: Record<string, unknown> = {}) => ({
      id: randomUUID(),
      gym_id: gym,
      challenge_key: randomUUID(),
      name,
      details: `About ${name}`,
      prize: "A towel",
      counts,
      starts_on: "2026-10-01",
      ends_on: "2026-10-07",
      target: null,
      who: "everyone",
      unit: "",
      lowest_wins: false,
      teams: "none",
      ...over,
    });
    const kinds = [
      row("gym days, most", "gym_days"),
      row("gym days, every day", "gym_days", { target: 7, who: "joined" }),
      row("gym days in teams, past its days", "gym_days", { target: 40, teams: "staff" }),
      row("workout days, most", "workout_days", { who: "joined" }),
      row("workout days, a target", "workout_days", { target: 3, teams: "members" }),
      row("push-ups, most", "own", { unit: "push-ups" }),
      row("boxes, a target", "own", { unit: "boxes", target: 500 }),
      row("5 km, lowest", "own", { unit: "seconds", lowest_wins: true, who: "joined" }),
      row("rowing teams, lowest", "own", { unit: "metres", lowest_wins: true, teams: "staff" }),
    ];
    const moved: Record<string, [string, string | null, string]> = { gym_days: ["gym_visits", "days", "app"], workout_days: ["workouts", "days", "app"], own: ["own", null, "staff"] };
    /** The constraint a statement trips, or "ok". */
    const put = async (tx: postgres.TransactionSql, values: Record<string, unknown>): Promise<string> => {
      try {
        await tx.savepoint((sp) => sp`INSERT INTO zz_0118_challenges ${sp(values)}`);
        return "ok";
      } catch (err) {
        return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
      }
    };

    await sql
      .begin(async (tx) => {
        await before(tx);
        for (const k of kinds) await tx`INSERT INTO zz_0118_challenges ${tx(k)}`;
        const was = await tx<Record<string, unknown>[]>`SELECT * FROM zz_0118_challenges ORDER BY name`;
        for (const statement of statements) await tx.unsafe(onCopy(statement));
        const now = await tx<Record<string, unknown>[]>`SELECT * FROM zz_0118_challenges ORDER BY name`;

        expect(now.length).toBe(kinds.length);
        for (const [i, after] of now.entries()) {
          const old = was[i] ?? {};
          const counts = String(old["counts"]);
          expect([after["name"], after["subject"], after["measure"], after["counted_by"]]).toEqual([old["name"], ...(moved[counts] ?? [])]);
          // Everything else in the row is as it was, and `counts` is gone.
          const rest = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !["counts", "subject", "measure", "counted_by"].includes(k)));
          expect(rest(after)).toEqual(rest(old));
          expect("counts" in after).toBe(false);
        }

        // The checks, in their new terms.
        const fresh = (over: Record<string, unknown>) => {
          const r: Record<string, unknown> = { ...row("x", "unused"), subject: "gym_visits", measure: "days", counted_by: "app", ...over };
          delete r["counts"];
          return r;
        };
        const cases: [string, Record<string, unknown>, string][] = [
          ["gym visits counted by the app", {}, "ok"],
          ["something the gym names, counted by its staff", { subject: "own", measure: null, counted_by: "staff", unit: "laps" }, "ok"],
          ["a subject of a shape nobody uses", { subject: "Gym days" }, "gym_challenges_subject_check"],
          ["a measure of a shape nobody uses", { measure: "Days!" }, "gym_challenges_subject_check"],
          ["no subject", { subject: null }, "zz_0118_challenges"],
          ["the app counting with no measure", { measure: null }, "gym_challenges_counted_by_check"],
          ["the staff counting a measure", { counted_by: "staff", unit: "visits" }, "gym_challenges_counted_by_check"],
          ["the camera as who counts it", { counted_by: "camera" }, "gym_challenges_counted_by_check"],
          ["a day-counted target past its seven days", { target: 8 }, "gym_challenges_target_check"],
          ["the same target in teams", { target: 8, teams: "staff" }, "ok"],
          ["a staff-counted target past its days", { subject: "own", measure: null, counted_by: "staff", unit: "laps", target: 500 }, "ok"],
          ["a target of nothing", { target: 0 }, "gym_challenges_target_check"],
          ["the app counting with a word", { unit: "visits" }, "gym_challenges_unit_check"],
          ["the staff counting with no word", { subject: "own", measure: null, counted_by: "staff" }, "gym_challenges_unit_check"],
          ["the lowest winning where the app counts", { lowest_wins: true }, "gym_challenges_lowest_check"],
          ["the lowest winning with a target", { subject: "own", measure: null, counted_by: "staff", unit: "laps", lowest_wins: true, target: 9 }, "gym_challenges_lowest_check"],
        ];
        for (const [what, over, constraint] of cases) {
          const got = await put(tx, fresh(over));
          expect(constraint === "zz_0118_challenges" ? got.includes("null value") : got === constraint, `${what}: ${got}`).toBe(true);
        }
        throw new Error("ROLLBACK-0118-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0118-FIXTURE") return;
        throw err;
      });

    // A kind nobody knows is never made into one: the migration stops.
    await sql
      .begin(async (tx) => {
        await before(tx);
        await tx`ALTER TABLE zz_0118_challenges DROP CONSTRAINT "gym_challenges_counts_check"`;
        await tx`INSERT INTO zz_0118_challenges ${tx(row("a streak", "streak"))}`;
        let stopped = "";
        for (const statement of statements) {
          try {
            await tx.savepoint((sp) => sp.unsafe(onCopy(statement)));
          } catch (err) {
            stopped = err instanceof postgres.PostgresError ? err.message : String(err);
            break;
          }
        }
        expect(stopped).toMatch(/subject.*null values|null values.*subject/u);
        throw new Error("ROLLBACK-0118-UNKNOWN");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0118-UNKNOWN") return;
        throw err;
      });
  });

  it("0087's result post: one a challenge for ever, only the gym's own post, only a challenge of that gym, and it goes with its challenge", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0087-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const gym = async (slug: string): Promise<string> => {
          const [row] = await tx<{ id: string }[]>`INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0087', 'Europe/London', ${user.id}) RETURNING id`;
          if (row === undefined) throw new Error("no gym");
          return row.id;
        };
        const mine = await gym("zz-0087-a");
        const theirs = await gym("zz-0087-b");
        const challenge = async (gymId: string): Promise<string> => {
          const [row] = await tx<{ id: string }[]>`
            INSERT INTO gym_challenges (gym_id, challenge_key, name, subject, measure, counted_by, starts_on, ends_on, who)
            VALUES (${gymId}, ${randomUUID()}, 'October', 'gym_visits', 'days', 'app', '2026-10-01', '2026-10-07', 'everyone') RETURNING id`;
          if (row === undefined) throw new Error("no challenge");
          return row.id;
        };
        const one = await challenge(mine);
        const other = await challenge(theirs);
        const post = (over: Record<string, unknown> = {}) => ({ gym_id: mine, post_key: randomUUID(), body: "October has ended.", ...over });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_posts ${sp(values)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        // A post kept before this migration announces no challenge, and any number may.
        const [plain] = await tx<{ challenge_id: string | null }[]>`INSERT INTO gym_posts ${tx(post())} RETURNING challenge_id`;
        expect(plain?.challenge_id).toBeNull();
        expect(await put(post())).toBe("ok");
        expect(await put(post({ challenge_id: one, by_member: true })), "a member's own post").toBe("gym_posts_challenge_gyms_check");
        expect(await put(post({ challenge_id: other })), "another gym's challenge").toBe("gym_posts_challenge_fk");
        expect(await put(post({ challenge_id: randomUUID() })), "a challenge that is nobody's").toBe("gym_posts_challenge_fk");
        expect(await put(post({ challenge_id: one }))).toBe("ok");
        expect(await put(post({ challenge_id: one })), "a second post for one challenge").toBe("gym_posts_challenge_uq");
        // Removed by staff, its row still holds the challenge's one place.
        await tx`UPDATE gym_posts SET removed_at = now() WHERE gym_id = ${mine} AND challenge_id = ${one}`;
        expect(await put(post({ challenge_id: one })), "a second post after the first was removed").toBe("gym_posts_challenge_uq");
        await tx`DELETE FROM gym_challenges WHERE id = ${one}`;
        const [left] = await tx<{ n: number; results: number }[]>`
          SELECT count(*)::int AS n, count(challenge_id)::int AS results FROM gym_posts WHERE gym_id = ${mine}`;
        expect([left?.n, left?.results], "a challenge's post goes with it; the gym's other posts stay").toEqual([2, 0]);
        throw new Error("ROLLBACK-0087-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0087-FIXTURE") return;
        throw err;
      });
  });

  it("0088's messages: one a gym, person, kind and occasion for ever, only the eight kinds, and they go with the gym or the person", async () => {
    await sql
      .begin(async (tx) => {
        const user = async (name: string): Promise<string> => {
          const [row] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES (${name}) RETURNING id`;
          if (row === undefined) throw new Error("no user");
          return row.id;
        };
        const owner = await user("zz-0088-owner");
        const maya = await user("zz-0088-maya");
        const bo = await user("zz-0088-bo");
        const gym = async (slug: string): Promise<string> => {
          const [row] = await tx<{ id: string }[]>`INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES (${slug}, 'zz 0088', 'Europe/London', ${owner}) RETURNING id`;
          if (row === undefined) throw new Error("no gym");
          return row.id;
        };
        const mine = await gym("zz-0088-a");
        const theirs = await gym("zz-0088-b");
        const message = (over: Record<string, unknown> = {}) => ({
          gym_id: mine,
          user_id: maya,
          kind: "welcome",
          occasion: "joined:2026-10-09",
          body: "Welcome.",
          gym_day: "2026-10-09",
          sent_at: "2026-10-09T06:30:00Z",
          expires_at: "2026-11-08T06:30:00Z",
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO gym_member_messages ${sp(values)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        expect(await put(message())).toBe("ok");
        expect(await put(message()), "the same occasion again").toBe("gym_member_messages_occasion_uq");
        expect(await put(message({ body: "Other words.", gym_day: "2026-10-10" })), "the same occasion on another day").toBe("gym_member_messages_occasion_uq");
        // Another person, another gym, another kind and another occasion are each their own message.
        expect(await put(message({ user_id: bo }))).toBe("ok");
        expect(await put(message({ gym_id: theirs }))).toBe("ok");
        expect(await put(message({ occasion: "joined:2026-11-20" }))).toBe("ok");
        for (const kind of ["payment_overdue", "membership_ending", "trial_ending", "trial_check_in", "birthday", "milestone", "miss_you", "class_reminder"]) {
          expect(await put(message({ kind })), kind).toBe("ok");
        }
        expect(await put(message({ kind: "advert", occasion: "x" })), "a kind that is not one").toBe("gym_member_messages_kind_check");
        expect(await put(message({ occasion: "" })), "no occasion").toBe("gym_member_messages_occasion_check");
        expect(await put(message({ occasion: "y", body: "" })), "no words").toBe("gym_member_messages_body_check");
        expect(await put(message({ occasion: "y", body: "x".repeat(501) })), "too many words").toBe("gym_member_messages_body_check");
        expect(await put(message({ occasion: "y", expires_at: "2026-10-09T06:30:00Z" })), "gone as it is sent").toBe("gym_member_messages_expires_check");
        const count = async (): Promise<number> => (await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_member_messages WHERE gym_id IN (${mine}, ${theirs})`)[0]?.n ?? -1;
        expect(await count()).toBe(12);
        // A person's messages go with their account, and a gym's with the gym.
        await tx`DELETE FROM users WHERE id = ${bo}`;
        expect(await count()).toBe(11);
        await tx`DELETE FROM gyms WHERE id = ${theirs}`;
        expect(await count()).toBe(10);
        throw new Error("ROLLBACK-0088-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0088-FIXTURE") return;
        throw err;
      });
  });

  it("0089's online classes: a time slot and a class start at the gym, and a link is kept only for an online one, as https and no longer than 500", async () => {
    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0089-owner') RETURNING id`;
        if (user === undefined) throw new Error("no user");
        const [gym] = await tx<{ id: string }[]>`INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES ('zz-0089-a', 'zz 0089', 'Europe/London', ${user.id}) RETURNING id`;
        if (gym === undefined) throw new Error("no gym");
        const [type] = await tx<{ id: string }[]>`
          INSERT INTO gym_class_types (gym_id, name, minutes, colour, open_gym) VALUES (${gym.id}, 'zz yoga', 45, 'blue', false) RETURNING id`;
        if (type === undefined) throw new Error("no class");
        const slot = (over: Record<string, unknown> = {}) => ({
          gym_id: gym.id,
          class_type_id: type.id,
          weekdays: [1],
          local_start_minute: 600,
          starts_on: "2026-10-19",
          minutes: 45,
          ...over,
        });
        const klass = (over: Record<string, unknown> = {}) => ({
          gym_id: gym.id,
          class_type_id: type.id,
          local_date: "2026-10-19",
          local_start_minute: 600,
          starts_at: "2026-10-19T09:00:00Z",
          minutes: 45,
          ...over,
        });
        /** The constraint an insert trips, or "ok". Each in its own savepoint. */
        const put = async (table: "gym_class_schedules" | "gym_class_sessions", values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`INSERT INTO ${sp(table)} ${sp(values)}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        // A row written as before this migration is a class at the gym.
        const [plain] = await tx<{ online: boolean; online_link: string | null }[]>`
          INSERT INTO gym_class_schedules ${tx(slot())} RETURNING online, online_link`;
        expect(plain).toEqual({ online: false, online_link: null });
        const [day] = await tx<{ online: boolean; online_link: string | null; online_alone: boolean }[]>`
          INSERT INTO gym_class_sessions ${tx(klass())} RETURNING online, online_link, online_alone`;
        expect(day).toEqual({ online: false, online_link: null, online_alone: false });
        const link = "https://zoom.us/j/5551112222";
        for (const [table, row, check] of [
          ["gym_class_schedules", slot, "gym_class_schedules_online_link_check"],
          ["gym_class_sessions", klass, "gym_class_sessions_online_link_check"],
        ] as const) {
          expect(await put(table, row({ online: true, online_link: link, local_start_minute: 601 }))).toBe("ok");
          expect(await put(table, row({ online: true, local_start_minute: 602 })), "online, the link added later").toBe("ok");
          expect(await put(table, row({ online_link: link })), "a link on a class at the gym").toBe(check);
          expect(await put(table, row({ online: true, online_link: "http://zoom.us/j/5551112222" })), "not https").toBe(check);
          expect(await put(table, row({ online: true, online_link: "zoom.us/j/5551112222" })), "no scheme").toBe(check);
          expect(await put(table, row({ online: true, online_link: `https://zoom.us/j/${"1".repeat(500)}` })), "too long").toBe(check);
        }
        throw new Error("ROLLBACK-0089-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0089-FIXTURE") return;
        throw err;
      });
  });

  it("0090's contact: a gym's phone and email for its members are each optional, a phone is digits and marks, an email has one @", async () => {
    await sql
      .begin(async (tx) => {
        const [owner] = await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('zz-0090-owner') RETURNING id`;
        if (owner === undefined) throw new Error("no user");
        const [gym] = await tx<{ id: string; contact_phone: string | null; contact_email: string | null }[]>`
          INSERT INTO gyms (slug, name, timezone, owner_user_id) VALUES ('zz-0090', 'zz 0090', 'Europe/London', ${owner.id})
          RETURNING id, contact_phone, contact_email`;
        if (gym === undefined) throw new Error("no gym");
        // A gym starts with neither.
        expect(gym).toMatchObject({ contact_phone: null, contact_email: null });
        /** The constraint an update trips, or "ok". Each in its own savepoint. */
        const set = async (values: Record<string, unknown>): Promise<string> => {
          try {
            await tx.savepoint((sp) => sp`UPDATE gyms SET ${sp(values)} WHERE id = ${gym.id}`);
            return "ok";
          } catch (err) {
            return err instanceof postgres.PostgresError ? (err.constraint_name ?? err.message) : String(err);
          }
        };
        for (const phone of ["020 7946 0958", "+44 20 7946 0958", "(212) 555-0123", "030/901820", "212.555.0123", "123456", "(+91) 98765 43210", "+44 (0)20 7946 0958"]) {
          expect(await set({ contact_phone: phone }), phone).toBe("ok");
        }
        for (const phone of ["", "12345", "ask at the desk", "020 7946 0958 ext 12", "020+7946 0958", "tel:02079460958", "1".repeat(31), "(((((123456", "------123456", "+ 123456", "++44 20 7946 0958"]) {
          expect(await set({ contact_phone: phone }), phone).toBe("gyms_contact_phone_check");
        }
        for (const email of ["hello@ironhouse.com", "a@b"]) {
          expect(await set({ contact_email: email }), email).toBe("ok");
        }
        for (const email of ["", "ab", "ironhouse.com", "hello @ironhouse.com", "a@b@c", `${"a".repeat(250)}@x.com`, "a@b?subject=x", "a@b.com&cc=c@d.com", "a@b.com,c@d.com", "<a@b.com>", "a%40b@c.com", "a@b.com#x", "a@b.com;c@d.com"]) {
          expect(await set({ contact_email: email }), email).toBe("gyms_contact_email_check");
        }
        // Each clears on its own, and neither is tied to the mobile for payments.
        expect(await set({ contact_phone: null, contact_email: "hello@ironhouse.com", billing_mobile: null })).toBe("ok");
        expect(await set({ contact_phone: "020 7946 0958", contact_email: null, billing_mobile: "+919876543210" })).toBe("ok");
        throw new Error("ROLLBACK-0090-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0090-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0015`'s BACKFILL, and it had NO GUARD AT ALL until T3 round 1
   *  (Low-1) — which is the highest-value item that round found.
   *
   *  **Measured before this test was written: delete `0015`'s UPDATE entirely and
   *  every suite stays green.** On a fresh database every owner row is written by
   *  `createOrg` from the role template, which already carries `billing.manage`,
   *  so no test anywhere has a PRE-`0015` subject. `O134` mutates the template,
   *  not the migration. The card's own SQL comment says *"Without this line the
   *  card ships DEAD"* — a claim nothing could falsify, which is exactly the
   *  shape rule 4 exists to catch.
   *
   *  Same construction as `0014`'s, deliberately: build the legacy row rather
   *  than hope one exists (:18652's fix for O111), and run the statement **read
   *  out of the shipped migration file** rather than a copy re-typed here
   *  (:12227). Rolled back, so nothing it creates survives it. */
  it("0015's backfill gives a pre-existing owner the billing privilege", async () => {
    const migration = await readFile(
      new URL("../drizzle/0015_billing_manage_and_provider_none.sql", import.meta.url),
      "utf8",
    );
    const chunks = migration.split("--> statement-breakpoint").map((s) => s.trim());
    const matches = chunks.filter((s) => s.includes("array_append"));
    const backfill = matches[0];
    if (matches.length !== 1 || backfill === undefined || !backfill.includes("UPDATE")) {
      throw new Error(
        `0015 no longer contains exactly one backfill UPDATE (found ${String(matches.length)})`,
      );
    }

    /** The seven an owner carried after `0014` and before `0015`.
     *
     *  **WRITTEN OUT RATHER THAN DERIVED FROM `ORG_PRIVILEGES`, and the change
     *  was made deliberately when the ninth privilege landed (:28107).** The
     *  derived version — *every privilege except `billing.manage`* — had two
     *  faults that both grew silently: the fixture row it built became
     *  HISTORICALLY IMPOSSIBLE (a 2026-08-27 owner could not hold
     *  `attendance.read`, minted five days later), and its own length assertion
     *  went on passing because it compared one moving number to another. **A
     *  variable called `legacySeven` holding eight names is :27659's shape — an
     *  instrument overstating what it did.**
     *
     *  This is a statement about WHAT `0015` FOUND when it ran, which is a fact
     *  about the past and cannot drift. Every privilege added since is
     *  irrelevant to it, and the count below is now a real check rather than an
     *  identity. */
    const legacySeven = [
      "members.read",
      "codes.invite",
      "codes.manage",
      "members.confirm",
      "members.remove",
      "staff.manage",
      "org.manage",
    ] as const;
    expect(legacySeven).toHaveLength(7);
    // Every one of them is still a real privilege — the fixture must not drift
    // into naming something the CHECK would refuse.
    for (const p of legacySeven) expect(ORG_PRIVILEGES).toContain(p);

    await sql
      .begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`
          INSERT INTO users (display_name) VALUES ('zz-0015-legacy-owner') RETURNING id`;
        const userId = user?.id;
        if (userId === undefined) throw new Error("legacy-owner fixture insert failed");
        const [gym] = await tx<{ id: string }[]>`
          INSERT INTO gyms (slug, name, owner_user_id)
          VALUES ('zz-0015-legacy', 'zz 0015 legacy', ${userId}) RETURNING id`;
        const gymId = gym?.id;
        if (gymId === undefined) throw new Error("legacy-owner gym insert failed");
        await tx`
          INSERT INTO gym_staff (gym_id, user_id, role, privileges)
          VALUES (${gymId}, ${userId}, 'owner', ${[...legacySeven]})`;

        // THE SUBJECT IS IN THE STATE THE BACKFILL IS FOR — without this the
        // test could run against a row that already had it and still go green.
        const [before] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
        expect(before?.privileges).not.toContain("billing.manage");

        await tx.unsafe(backfill);

        const [after] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
        expect(after?.privileges).toContain("billing.manage");
        // Nothing else moved. A backfill that REPLACED the set instead of
        // appending would strip seven powers off the very owners it repairs —
        // and the gym's last owner losing `staff.manage` is a lockout.
        for (const p of legacySeven) expect(after?.privileges).toContain(p);

        // A NON-OWNER IS UNTOUCHED. The statement's `role = 'owner'` is the
        // whole of its blast radius, and without this a backfill that dropped
        // that clause — handing every receptionist the billing tick — passes
        // every assertion above.
        const [staffUser] = await tx<{ id: string }[]>`
          INSERT INTO users (display_name) VALUES ('zz-0015-legacy-manager') RETURNING id`;
        const staffId = staffUser?.id;
        if (staffId === undefined) throw new Error("legacy-manager fixture insert failed");
        await tx`
          INSERT INTO gym_staff (gym_id, user_id, role, privileges)
          VALUES (${gymId}, ${staffId}, 'manager', ${[...legacySeven]})`;
        await tx.unsafe(backfill);
        const [manager] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${staffId}`;
        expect(manager?.privileges).not.toContain("billing.manage");

        // AND THE OWNER ROW IS UNCHANGED BY THE SECOND RUN — the migration's own
        // "idempotent by its own WHERE" claim. The run above is the second one,
        // so this test already EXERCISED idempotency and never asserted it
        // (T3 round 2, rule 4's list, item 3): without this, a backfill that
        // appended a DUPLICATE on every run would pass everything above.
        const [ownerAfterSecond] = await tx<{ privileges: string[] }[]>`
          SELECT privileges FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
        expect(ownerAfterSecond?.privileges).toEqual(after?.privileges);
        expect(
          ownerAfterSecond?.privileges.filter((p) => p === "billing.manage"),
        ).toHaveLength(1);

        throw new Error("ROLLBACK-0015-BACKFILL-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0015-BACKFILL-FIXTURE") return;
        throw err;
      });
  });

  /** `gyms.country` and its shape CHECK, proven by CAUSING it rather than by
   *  reading the DDL back — the same standard `0013`'s CHECK is held to.
   *
   *  The constraint is SHAPE ONLY (two capitals) on purpose: whether we are OPEN
   *  in a country is `supportedCountrySchema`'s answer, in code, and that list
   *  grows as Kd opens markets. A copy of it in DDL would need a migration per
   *  country and would go stale silently in between.
   *
   *  Inside a rolled-back transaction so the row never lands. */
  it("0014's country column refuses anything that is not two capitals", async () => {
    const refused: string[] = [];
    for (const bad of ["us", "USA", "U", "u1", ""]) {
      try {
        await sql.begin(async (tx) => {
          await tx`
            INSERT INTO gyms (slug, name, country, owner_user_id)
            VALUES (${`zz-country-check-${bad || "empty"}`}, 'zz country check', ${bad},
                    (SELECT id FROM users LIMIT 1))`;
          throw new Error("ROLLBACK-AFTER-UNEXPECTED-SUCCESS");
        });
      } catch (err) {
        const code = typeof err === "object" && err !== null && "code" in err ? err.code : null;
        if (code === "23514") refused.push(bad);
      }
    }
    expect(refused).toEqual(["us", "USA", "U", "u1", ""]);

    // POSITIVE CONTROL — without it a column that refused EVERYTHING would
    // satisfy the loop above (:7104's PG1: a table of only-should-fail rows is
    // satisfied by a constraint that passes nothing).
    let accepted = false;
    try {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO gyms (slug, name, country, owner_user_id)
          VALUES ('zz-country-check-ok', 'zz country check ok', 'DE',
                  (SELECT id FROM users LIMIT 1))`;
        accepted = true;
        throw new Error("ROLLBACK");
      });
    } catch {
      /* rolled back on purpose */
    }
    expect(accepted).toBe(true);
  });

  /** THE FOUR CHECKS AND THE UNIQUE READ BACK OUT OF THE DEPLOYED CATALOGUE,
   *  never off the migration file — :20222's lesson. A hand-written migration
   *  that was edited after it was applied, or applied to a database somebody had
   *  already touched, is invisible to a test that reads the `.sql`.
   *
   *  **The exact strings are the assertion.** A CHECK loosened from `> ` to `>=`
   *  or a range widened by one is exactly the class this card names as risk 4
   *  (the touching boundary), and it would leave every other test in the suite
   *  green. */
  it("0017's opening-hours constraints exist on the deployed database", async () => {
    const rows = await sql<{ name: string; def: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid IN ('gym_hours'::regclass, 'gym_closures'::regclass, 'gyms'::regclass)
        AND conname IN ('gym_hours_weekday_check', 'gym_hours_opens_check',
                        'gym_hours_closes_check', 'gym_hours_order_check',
                        'gym_closures_note_len_check', 'gyms_hours_mode_check')
      ORDER BY conname`;
    const byName = new Map(rows.map((r) => [r.name, r.def.replace(/\s+/g, " ")]));

    expect([...byName.keys()].sort()).toEqual([
      "gym_closures_note_len_check",
      "gym_hours_closes_check",
      "gym_hours_opens_check",
      "gym_hours_order_check",
      "gym_hours_weekday_check",
      "gyms_hours_mode_check",
    ]);

    // BOTH BOUNDS ON EVERY RANGE — T3 round 1's Low-8. The first version
    // asserted only the upper halves, so a CHECK loosened at the BOTTOM
    // (`opens_minute >= -600`, an hour before yesterday) stayed green here,
    // which is the exact class this test's own header names as its reason for
    // existing.
    expect(byName.get("gym_hours_weekday_check")).toContain("weekday >= 1");
    expect(byName.get("gym_hours_weekday_check")).toContain("weekday <= 7");
    expect(byName.get("gym_hours_opens_check")).toContain("opens_minute >= 0");
    expect(byName.get("gym_hours_opens_check")).toContain("opens_minute <= 1439");
    expect(byName.get("gym_hours_closes_check")).toContain("closes_minute >= 1");
    expect(byName.get("gym_hours_closes_check")).toContain("closes_minute <= 1440");
    // The strict `>` is what makes a zero-length session impossible; `>=` would
    // admit one and nothing else in the suite would notice.
    expect(byName.get("gym_hours_order_check")).toContain("closes_minute > opens_minute");
    expect(byName.get("gyms_hours_mode_check")).toContain("'unset'");
    expect(byName.get("gyms_hours_mode_check")).toContain("'open_24h'");
    expect(byName.get("gyms_hours_mode_check")).toContain("'scheduled'");

    const uq = await sql<{ def: string }[]>`
      SELECT indexdef AS def FROM pg_indexes
      WHERE tablename = 'gym_closures' AND indexname = 'gym_closures_gym_day_uq'`;
    expect(uq[0]?.def).toContain("UNIQUE");
    expect(uq[0]?.def).toMatch(/\(gym_id, day\)/);
  });

  /** `0019`'s ATTENDANCE CONSTRAINTS, read back off the deployed catalogue like
   *  `0017`'s (:20222) — never off the `.sql`, which says nothing about a
   *  database somebody has already touched.
   *
   *  **`gym_attendance_slot_key_agrees_check` IS THE ONE THAT MATTERS AND IT IS
   *  ASSERTED IN BOTH ARMS.** It is what makes Kd's ruling of 2026-09-01
   *  (:27992 — a second visit in a different session counts again) enforceable
   *  rather than remembered: a writer that sets `slot_key` to a constant
   *  silently reverts every gym to one visit a day, the UNIQUE still holding and
   *  every refusal test still green. A CHECK asserted in one arm only would be
   *  satisfied by a constraint that had lost the other. */
  it("0019's attendance constraints exist on the deployed database", async () => {
    const rows = await sql<{ name: string; def: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid = 'gym_attendance'::regclass
        AND contype = 'c'
      ORDER BY conname`;
    const byName = new Map(rows.map((r) => [r.name, r.def.replace(/\s+/g, " ")]));

    expect([...byName.keys()].sort()).toEqual([
      // 0068: only staff make a visit with no hour (one added on a later day).
      "gym_attendance_added_later_check",
      "gym_attendance_hours_status_check",
      // 0063: a desk's scan names its device; a visit names an account or a record.
      "gym_attendance_how_check",
      "gym_attendance_method_check",
      "gym_attendance_session_pairing_check",
      "gym_attendance_session_range_check",
      "gym_attendance_slot_key_agrees_check",
      "gym_attendance_who_check",
    ]);

    // ALL FIVE STATUSES, by name. A vocabulary that lost one would let a reader
    // store a state no screen has words for.
    for (const status of [
      "in_session",
      "open_24h",
      "outside_hours",
      "closed_day",
      "hours_unset",
    ]) {
      expect(byName.get("gym_attendance_hours_status_check")).toContain(`'${status}'`);
    }
    // `qr` is in the vocabulary BEFORE anything can write it (:26469 §4) — the
    // two ways in are stored as different things from day one, and widening a
    // CHECK on a live attendance table later is the migration nobody wants.
    expect(byName.get("gym_attendance_method_check")).toContain("'manual'");
    expect(byName.get("gym_attendance_method_check")).toContain("'qr'");
    for (const method of ["pass", "key_tag", "staff"]) {
      expect(byName.get("gym_attendance_method_check")).toContain(`'${method}'`);
    }
    expect(byName.get("gym_attendance_who_check")).toBe("CHECK (((user_id IS NOT NULL) OR (entry_id IS NOT NULL)))");
    expect(byName.get("gym_attendance_hours_status_check")).toContain("'added_later'");

    // 0068: a removed visit is kept in `gym_attendance_removed`, whose two lists are the
    // visit table's own. A value added to one and not the other would refuse a removal.
    const kept = await sql<{ name: string; def: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid = 'gym_attendance_removed'::regclass AND contype = 'c'`;
    const keptByName = new Map(kept.map((r) => [r.name, r.def.replace(/\s+/g, " ")]));
    expect(keptByName.get("gym_attendance_removed_method_check")).toBe(byName.get("gym_attendance_method_check"));
    expect(keptByName.get("gym_attendance_removed_hours_status_check")).toBe(byName.get("gym_attendance_hours_status_check"));

    // BOTH ARMS OF THE PAIRING: a window is present exactly when the status is
    // `in_session`. One arm alone admits a row that claims a session and names
    // none, which is the reader's whole premise.
    const pairing = byName.get("gym_attendance_session_pairing_check") ?? "";
    expect(pairing).toContain("session_opens_minute IS NOT NULL");
    expect(pairing).toContain("session_opens_minute IS NULL");
    expect(pairing).toContain("session_closes_minute > session_opens_minute");

    // BOTH BOUNDS ON BOTH ENDS — 0017's Low-8 lesson, applied to the copy. A
    // window that cannot hold what `gym_hours` holds is not a copy of it.
    const range = byName.get("gym_attendance_session_range_check") ?? "";
    expect(range).toContain("session_opens_minute >= 0");
    expect(range).toContain("session_opens_minute <= 1439");
    expect(range).toContain("session_closes_minute >= 1");
    expect(range).toContain("session_closes_minute <= 1440");

    // THE SLOT KEY AGREES WITH WHAT IT CLAIMS, in both arms.
    const slot = byName.get("gym_attendance_slot_key_agrees_check") ?? "";
    expect(slot).toContain("slot_key = hours_status");
    expect(slot).toMatch(/session_opens_minute\)?::text/);
    expect(slot).toMatch(/session_closes_minute\)?::text/);

    // THE UNIQUE IS THE RULING: a member, a gym, a DAY and a SLOT. Dropping
    // `slot_key` from it collapses two sessions into one visit; dropping `day`
    // makes a second visit tomorrow impossible.
    const uq = await sql<{ def: string }[]>`
      SELECT indexdef AS def FROM pg_indexes
      WHERE tablename = 'gym_attendance'
        AND indexname = 'gym_attendance_gym_user_day_slot_uq'`;
    expect(uq[0]?.def).toContain("UNIQUE");
    expect(uq[0]?.def).toMatch(/\(gym_id, user_id, day, slot_key\)/);

    // AND THE NINTH PRIVILEGE IS IN THE DDL, not merely in TypeScript. Without
    // this the card compiles, passes every unit test, and 500s the first time an
    // owner ticks the box — the failure the type system cannot see.
    const priv = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conname = 'gym_staff_privileges_check'`;
    expect(priv[0]?.def).toContain("attendance.read");
  });

  /** `0018`'s CLOCK COLUMN, read back off the deployed catalogue like `0017`'s
   *  (:20222) — never off the `.sql`, which says nothing about a database
   *  somebody has already touched.
   *
   *  **The DEFAULT is the assertion that matters.** Every gym alive on the day
   *  this landed already had its hours drawn on a 24-hour clock, so `24h`
   *  changes nothing anybody is looking at. A default of `12h` would silently
   *  re-render every existing gym's screens — :26736's rule ("nothing is
   *  invented on a gym's behalf") applied to a second column. */
  it("0018's clock column exists, is constrained, and defaults to the clock already on screen", async () => {
    const def = await sql<{ column_default: string | null; is_nullable: string }[]>`
      SELECT column_default, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'gyms' AND column_name = 'clock_format'`;
    expect(def[0]?.column_default).toContain("'24h'");
    expect(def[0]?.is_nullable).toBe('NO');

    const check = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gyms'::regclass AND conname = 'gyms_clock_format_check'`;
    const text = check[0]?.def.replace(/\s+/g, ' ');
    expect(text).toContain("'12h'");
    expect(text).toContain("'24h'");

    // A third value is refused AT THE DATABASE, not only by Zod — and the
    // positive control is the pair above being accepted, which the app's own
    // suites drive on every gym they make.
    let refused = false;
    try {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO gyms (slug, name, clock_format, owner_user_id)
          VALUES ('zz-clock-check', 'zz clock check', 'am_pm',
                  (SELECT id FROM users LIMIT 1))`;
        throw new Error('ROLLBACK-AFTER-UNEXPECTED-SUCCESS');
      });
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? err.code : null;
      if (code === '23514') refused = true;
    }
    expect(refused).toBe(true);
  });

  /** `0020` GIVES THE GYM'S DAY SOMEWHERE TO PUT ATTENDANCE, and this test is
   *  the readback :28221 §6 made mandatory: a hand-written migration the
   *  journal does not name is INVISIBLE to `drizzle-kit migrate`, which then
   *  prints *"migrations applied successfully"* having applied nothing. The
   *  failure is silent and GREEN, so the columns are asked of `pg_catalog`
   *  rather than assumed from the presence of a `.sql` file.
   *
   *  **THE DEFAULT IS HONEST ONLY BECAUSE THE TABLE WAS EMPTY.** A `DEFAULT 0`
   *  backfills every existing row with a claim — "nobody came that day" — and
   *  `org_daily_stats` had NO WRITER at all before this card, so the claim is
   *  about no rows. That is asserted rather than remembered: any row that
   *  predated the migration would carry a fabricated zero. */
  it("0020's visit columns exist on the deployed database and invented no history", async () => {
    const cols = await sql<
      { column_name: string; data_type: string; is_nullable: string; column_default: string | null }[]
    >`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'org_daily_stats' AND column_name IN ('visits', 'visitors')
      ORDER BY column_name`;
    expect(cols.map((c) => c.column_name)).toEqual(["visitors", "visits"]);
    for (const col of cols) {
      expect(col.data_type).toBe("integer");
      expect(col.is_nullable).toBe("NO");
      expect(col.column_default).toBe("0");
    }

    // The rollup writes `visits`/`visitors` and leaves `avg_form_score` NULL for
    // a day nobody was graded on — so a row whose scored_sets is 0 must not be
    // carrying a fabricated 0.0 average. Asserted over whatever the suite finds
    // rather than over a fixture: this is a guarantee about the WRITER, and a
    // row written by any other means would break it just as badly.
    const fabricated = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM org_daily_stats
      WHERE scored_sets = 0 AND avg_form_score IS NOT NULL`;
    expect(fabricated[0]?.n).toBe(0);

    // POSITIVE CONTROL, AND WITHOUT IT THE ASSERTION ABOVE IS VACUOUS.
    // `org_daily_stats` is empty outside the overview suite and its only writer
    // cleans up after itself, so that count runs over ZERO ROWS and is green
    // whatever the writer does — a test whose verdict depends on which suite
    // happens to be mid-run (:26947 §2's class: a name wider than its query).
    // A violating row is planted inside a rolled-back transaction to prove the
    // query can actually see one.
    let sawViolation = false;
    try {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO gyms (slug, name, owner_user_id)
          VALUES ('zz-ods-fabricated', 'zz ods fabricated', (SELECT id FROM users LIMIT 1))`;
        // EVERY WORKOUT-SIDE COLUMN IS NOT NULL WITH NO DEFAULT, and omitting
        // them refuses the row with a 23502 that this `catch` would have
        // swallowed into a silent `false`. Only `visits`/`visitors` default,
        // because `0020` added them to a table that already had rows to answer
        // for. The fixture was wrong about the product and the database said so.
        await tx`
          INSERT INTO org_daily_stats
            (gym_id, day, active_members, workouts, sets, total_reps, minutes,
             scored_sets, avg_form_score, new_members, removed_members)
          VALUES ((SELECT id FROM gyms WHERE slug = 'zz-ods-fabricated'),
                  DATE '2020-01-01', 0, 0, 0, 0, 0, 0, 42.0, 0, 0)`;
        const seen = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM org_daily_stats
          WHERE scored_sets = 0 AND avg_form_score IS NOT NULL`;
        sawViolation = (seen[0]?.n ?? 0) === 1;
        throw new Error("ROLLBACK");
      });
    } catch {
      /* rolled back on purpose */
    }
    expect(sawViolation).toBe(true);
  });

  /** `hours_mode` DEFAULTS TO `unset` AND NOTHING BACKFILLED IT — :26736's rule
   *  made checkable. A migration that helpfully wrote `'scheduled'` onto
   *  existing rows, or a DDL default of anything else, is how every gym in the
   *  database starts telling its members it is closed. */
  it("0017 leaves every existing gym saying nothing about its hours", async () => {
    const def = await sql<{ column_default: string | null; is_nullable: string }[]>`
      SELECT column_default, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'gyms' AND column_name = 'hours_mode'`;
    expect(def[0]?.column_default).toContain("'unset'");
    expect(def[0]?.is_nullable).toBe("NO");

    /** **THE MIGRATION FILE ITSELF CONTAINS NO WRITE, and this is the assertion
     *  that actually carries the guarantee — T3 round 1's Low-3.**
     *
     *  The live-data check below used to be the whole test, and it observed only
     *  `scheduled`-with-no-rows. **A migration that back-filled `open_24h` onto
     *  all 112 gyms — telling every member their gym never closes, which is
     *  :26736's falsehood in its loudest form — left it GREEN**, and so did the
     *  `column_default` assertion above, since a DDL default of `'unset'` plus a
     *  separate `UPDATE` satisfies both. The test's name claimed the guarantee;
     *  its query checked a corner of it.
     *
     *  Reading the shipped artefact is the same standard `pg_get_constraintdef`
     *  holds above, and unlike a live count it cannot be weakened by whatever
     *  else is in a shared database. */
    const sqlText = await readFile(
      new URL("../drizzle/0017_gym_hours.sql", import.meta.url),
      "utf8",
    );
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((chunk) =>
        chunk
          .split("\n")
          .filter((line) => !line.trimStart().startsWith("--"))
          .join("\n")
          .trim(),
      )
      .filter((chunk) => chunk.length > 0);
    expect(statements.length).toBeGreaterThan(0); // the split still yields something
    for (const statement of statements) {
      // ANCHORED AT THE START OF THE STATEMENT, not "contains the word". The
      // first version matched `ON DELETE cascade` inside the two foreign-key
      // ALTERs and failed on correct DDL — a guard that cries wolf gets deleted
      // by the next person, which is worse than not having it. A row-writing
      // statement BEGINS with its verb.
      expect(statement, "0017 must not write a row").not.toMatch(/^\s*(UPDATE|INSERT|DELETE)\b/i);
    }
    // The positive control for the anchor above: this migration DOES contain
    // `ON DELETE cascade`, so a naive "contains the word" check would be
    // satisfied by the wrong thing, and a future edit that loosened the regex
    // back would go unnoticed without this line.
    expect(sqlText).toMatch(/ON DELETE cascade/i);

    // AND THE LIVE HALF, now stated as the guarantee rather than a corner of it:
    // no gym holds a mode it was not given BY A PERSON — every real change goes
    // through `setGymHours`, which writes `org.hours_set` in the same
    // transaction. Scoped this way rather than as a whole-table count so a
    // sibling suite's own gyms cannot turn it red (:23128's shape); the hours
    // suite resets `hours_mode` before it deletes anything, so no teardown
    // window can violate it either.
    const invented = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM gyms g
      WHERE g.hours_mode <> 'unset'
        AND NOT EXISTS (
          SELECT 1 FROM audit_log a
          WHERE a.gym_id = g.id AND a.action = 'org.hours_set'
        )`;
    expect(invented[0]?.n).toBe(0);
  });

  /** MIGRATION `0029`: THE FREE-TEXT MEDICAL NOTES ARE GONE. Kd ruled the app
   *  never asks for a named condition and that the old box's stored text is
   *  wiped when the v2 health screen lands (RULINGS 2026-09-09); it landed at
   *  4b-i, so the column goes with everything in it. Read off the deployed
   *  catalogue, as 0027's drop is. */
  it("0029 dropped user_fitness_profiles.medical_conditions, and nothing may write it back", async () => {
    const [col] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'user_fitness_profiles' AND column_name = 'medical_conditions'`;
    expect(col?.n, "user_fitness_profiles.medical_conditions still exists").toBe(0);

    // A write to it is an error from the database itself (42703, undefined
    // column), not a value quietly dropped: there is nowhere left to put it.
    const [u] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0029@example.com', 'zz 0029')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    if (u === undefined) throw new Error("fixture user insert failed");
    try {
      await expect(
        sql`INSERT INTO user_fitness_profiles (user_id, medical_conditions) VALUES (${u.id}, 'knee injury')`,
      ).rejects.toMatchObject({ code: "42703" });
    } finally {
      await sql`DELETE FROM users WHERE id = ${u.id}`;
    }

    // The one health answer the app keeps is the screening's two columns, and
    // nothing on it is free text (RULINGS 2026-09-09).
    const columns = await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'user_health_screenings' ORDER BY column_name`;
    expect(columns.map((r) => r.column_name)).toEqual(["check_first", "created_at", "has_condition", "updated_at", "user_id"]);
  });

  /** MIGRATION `0030`: SCREEN 9'S TWO ANSWERS. The diet's value set is read
   *  back off the deployed catalogue and held against `dietSchema`, for the
   *  reason `0024` and `0028` are: a `.sql` file the journal does not name is
   *  applied silently and reports success, and a drift either way fails far
   *  from the edit — a value in the enum but not the CHECK 500s the save on an
   *  unmapped 23514, and one in the CHECK but not the enum is refused on the
   *  way OUT, turning that person's every onboarding read into a 500.
   *
   *  NO CUISINE COLUMN is asserted too (RULINGS 2026-09-12): the ruling is
   *  that the data does not exist, and a column added later "just in case" is
   *  exactly what it rules out.
   *
   *  Both CHECKs are proven by CAUSING them, and NULL passes both — the wizard
   *  is partial by design and nobody has ever been asked either question. */
  it("0030 stores the diet and the meals, checks both, and adds no cuisine column", async () => {
    const columns = await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'user_fitness_profiles' AND column_name IN ('diet', 'meals_per_day', 'cuisine', 'cuisines')
      ORDER BY column_name`;
    expect(columns.map((r) => r.column_name)).toEqual(["diet", "meals_per_day"]);

    const [row] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'user_fitness_profiles'::regclass AND conname = 'user_fitness_profiles_diet_check'`;
    if (row === undefined) throw new Error("user_fitness_profiles_diet_check is not on the table");
    const values = [...new Set([...row.def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]))].sort();
    expect(values).toEqual([...dietSchema.options].sort());

    const [u] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0030@example.com', 'zz 0030')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    const userId = u?.id ?? "";
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    try {
      await sql`INSERT INTO user_fitness_profiles (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`;
      const nulls = await sql<{ n: string }[]>`
        SELECT count(*)::text AS n FROM user_fitness_profiles
        WHERE user_id = ${userId} AND diet IS NULL AND meals_per_day IS NULL`;
      expect(nulls[0]?.n, "a fresh row is unanswered on both, with no default").toBe("1");
      await refused(sql`UPDATE user_fitness_profiles SET diet = 'pescatarian' WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_fitness_profiles SET diet = '' WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_fitness_profiles SET meals_per_day = 1 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_fitness_profiles SET meals_per_day = 7 WHERE user_id = ${userId}`);
      // What the screen sends is taken — every diet, and both ends of the rail.
      for (const diet of dietSchema.options) {
        await sql`UPDATE user_fitness_profiles SET diet = ${diet} WHERE user_id = ${userId}`;
      }
      for (const meals of [2, 6]) {
        await sql`UPDATE user_fitness_profiles SET meals_per_day = ${meals} WHERE user_id = ${userId}`;
      }
    } finally {
      await sql`DELETE FROM users WHERE id = ${userId}`;
    }
  });
  /** MIGRATION `0032`: THE RINGS' OWN NUMBERS (ROADMAP 7a-iv-e). One row per
   *  person, and the CHECKs are RAILS, not the rule — the calorie floor and "no
   *  cut below what keeps the weight" are computed per read against that
   *  person's plan, because the answers under a stored number move (a health
   *  yes, a birthday, a heavier body). A CHECK that froze today's answer into
   *  the table would be a second, staler rule, so what is pinned here is what
   *  the table itself must refuse for ever: a source it has no set behind, a
   *  half-filled set, 'own' with nothing typed, and numbers outside the range a
   *  day of eating can occupy. Each proven by CAUSING it. */
  it("0032 keeps one row of ring numbers per person, with its rails and its cascade", async () => {
    const [u] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES ('zz-0032@example.com', 'zz 0032')
      ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`;
    const userId = u?.id ?? "";
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    try {
      await sql`DELETE FROM user_nutrition_targets WHERE user_id = ${userId}`;
      // An absent row IS "the app's plan": nobody is written a row by default.
      const fresh = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM user_nutrition_targets WHERE user_id = ${userId}`;
      expect(fresh[0]?.n, "no row until the person touches the switch").toBe("0");

      await sql`INSERT INTO user_nutrition_targets (user_id) VALUES (${userId})`;
      const [row] = await sql<{ source: string; kcal: number | null }[]>`
        SELECT source, kcal FROM user_nutrition_targets WHERE user_id = ${userId}`;
      expect(row, "a row with nothing typed is the app's plan").toEqual({ source: "app", kcal: null });

      await refused(sql`UPDATE user_nutrition_targets SET source = 'gym' WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET source = 'own' WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = 2000 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = 2000, protein_g = 150, carbs_g = 200 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = 20001, protein_g = 150, carbs_g = 200, fat_g = 60 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = -1, protein_g = 150, carbs_g = 200, fat_g = 60 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = 2000, protein_g = 2001, carbs_g = 200, fat_g = 60 WHERE user_id = ${userId}`);
      await refused(sql`UPDATE user_nutrition_targets SET kcal = 2000, protein_g = 150, carbs_g = 200, fat_g = -1 WHERE user_id = ${userId}`);
      // What the screen sends is taken, at both ends of the rails.
      await sql`UPDATE user_nutrition_targets SET source = 'own', kcal = 2000, protein_g = 150, carbs_g = 200, fat_g = 60 WHERE user_id = ${userId}`;
      await sql`UPDATE user_nutrition_targets SET kcal = 0, protein_g = 0, carbs_g = 0, fat_g = 0 WHERE user_id = ${userId}`;
      await sql`UPDATE user_nutrition_targets SET kcal = 20000, protein_g = 2000, carbs_g = 2000, fat_g = 2000 WHERE user_id = ${userId}`;
      // Switching back keeps the numbers: 'app' beside a typed set is allowed.
      await sql`UPDATE user_nutrition_targets SET source = 'app' WHERE user_id = ${userId}`;

      // One row per person, by name — the upsert has no id to conflict on else.
      const pk = await sql<{ attname: string }[]>`
        SELECT a.attname FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = 'user_nutrition_targets'::regclass AND i.indisprimary`;
      expect(pk.map((r) => r.attname)).toEqual(["user_id"]);
      // CASCADE: defence in depth behind the Day-14 delete (privacy/repo.ts),
      // since §5.2 anonymises the users row rather than deleting it.
      const fk = await sql<{ confdeltype: string }[]>`
        SELECT confdeltype FROM pg_constraint WHERE conrelid = 'user_nutrition_targets'::regclass AND contype = 'f'`;
      expect(fk.map((r) => r.confdeltype)).toEqual(["c"]);
    } finally {
      await sql`DELETE FROM users WHERE id = ${userId}`;
    }
    // The cascade is real, not merely declared: the row went with the person.
    const left = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM user_nutrition_targets WHERE user_id = ${userId}`;
    expect(left[0]?.n).toBe("0");
  });
  /** `0033`'s THREE MEMBER-LIST TABLES (Part 3 §9.6) — the CHECKs read back
   *  against the shared constants they are supposed to be, and the two that are
   *  GUARANTEES rather than shapes driven at the database rather than trusted.
   *
   *  **THE ONE THAT MATTERS MOST HERE IS `rows_only_staged`.** "This upload is
   *  finished with, and it is still holding a member's name, email address and
   *  phone number" is a state no screen would ever show and no test outside this
   *  one would notice. The service and the repo both empty the column; the CHECK is
   *  what holds it for every later writer, including a hand-run statement during an
   *  incident. So it is driven here by trying to produce the state. */
  it("0033's member-list CHECKs bite at the database, and the phone shape is the shared one", async () => {
    // The phone column holds ONE shape, and it is `MEMBER_LIST_PHONE_E164` in
    // @app/shared — the same definition the reader clamps to and the row schema
    // refuses (review of PR #86). Read off the constraint, not off the migration
    // text, and compared with the code's own pattern: two copies that drift mean a
    // number the reader produces and the column rejects, which is a 500 on an
    // upload and nine thousand good members lost with it.
    const [phoneRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_member_list_entries'::regclass
        AND conname = 'gym_member_list_entries_phone_check'`;
    const phoneDef = phoneRow?.def;
    if (phoneDef === undefined) throw new Error("gym_member_list_entries_phone_check is not on the table");
    expect(phoneDef).toContain(MEMBER_LIST_PHONE_E164.source);

    // The membership's own column carries the SAME shape, because matching
    // compares the two directly.
    const [statedRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_members'::regclass AND conname = 'gym_members_stated_phone_check'`;
    expect(statedRow?.def).toContain(MEMBER_LIST_PHONE_E164.source);

    // The three word-lists in the DDL are the three enums in the code.
    const listed = async (table: string, constraint: string) => {
      const [row] = await sql<{ def: string }[]>`
        SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = ${table}::regclass AND conname = ${constraint}`;
      const def = row?.def;
      if (def === undefined) throw new Error(`${constraint} is not on ${table}`);
      // `[^']*` for the privilege guard's own recorded reason: a narrow character
      // class silently skips any name outside it.
      return [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
    };
    expect(await listed("gym_member_list_uploads", "gym_member_list_uploads_status_check")).toEqual(
      [...memberListUploadStatusSchema.options].sort(),
    );
    expect(await listed("gym_member_list_uploads", "gym_member_list_uploads_mode_check")).toEqual(
      [...memberListModeSchema.options].sort(),
    );
    expect(await listed("gym_member_list_entries", "gym_member_list_entries_source_check")).toEqual(
      [...memberListEntrySourceSchema.options].sort(),
    );

    // And the size limits are the shared ones, not numbers somebody typed twice.
    const [bytesRow] = await sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'gym_member_list_uploads'::regclass
        AND conname = 'gym_member_list_uploads_file_bytes_check'`;
    expect(bytesRow?.def).toContain(String(MEMBER_FILE_MAX_BYTES));

    // ── The guarantees, driven ────────────────────────────────────────────────
    const seeded = await sql<{ id: string }[]>`
      INSERT INTO users (display_name) VALUES ('mlist-0033-check') RETURNING id`;
    const owner = seeded[0]?.id;
    if (owner === undefined) throw new Error("member-list fixture insert failed");
    try {
      const [gym] = await sql<{ id: string }[]>`
        INSERT INTO gyms (slug, name, country, timezone, owner_user_id)
        VALUES (${`mlistmig-${owner.slice(0, 8)}`}, 'Migration List Gym', 'GB', 'Europe/London', ${owner})
        RETURNING id`;
      const gymId = gym?.id;
      if (gymId === undefined) throw new Error("could not seed a gym");

      const stage = async (status: string, rows: string | null) =>
        await sql`
          INSERT INTO gym_member_list_uploads
            (gym_id, uploaded_by_user_id, status, mode, file_kind, file_sha256, file_bytes,
             mapping, base_version, summary, rows, expires_at, confirmed_at)
          VALUES (${gymId}, ${owner}, ${status}, 'whole_list', 'csv', ${"b".repeat(64)}, 10,
                  '{}'::jsonb, 0, '{}'::jsonb, ${rows}::jsonb, now() + interval '1 hour',
                  ${status === "confirmed" ? sql`now()` : null})`;

      // A staged upload may hold the file's cells. That is the whole point of it.
      await stage("staged", '{"rows":[]}');
      // A FINISHED one may not, in any of the three finished states. Each is tried
      // separately: one rejected state would otherwise cover for two allowed ones.
      for (const status of ["confirmed", "superseded", "expired"]) {
        await expect(stage(status, '{"rows":[]}')).rejects.toThrow(/rows_only_staged/);
        // …and the same row with no cells is fine, so it is the CELLS being
        // refused and not the status.
        await stage(status, null);
      }

      // `confirmed_at` and `confirmed` stand or fall together, both ways round.
      await expect(
        sql`
          INSERT INTO gym_member_list_uploads
            (gym_id, uploaded_by_user_id, status, mode, file_kind, file_sha256, file_bytes,
             mapping, base_version, summary, expires_at, confirmed_at)
          VALUES (${gymId}, ${owner}, 'staged', 'add', 'csv', ${"c".repeat(64)}, 10,
                  '{}'::jsonb, 0, '{}'::jsonb, now(), now())`,
      ).rejects.toThrow(/confirmed_at/);

      // AN ENTRY WITH NO WAY TO REACH THE PERSON IS NOT A ROW. Somebody with
      // neither an address nor a phone number can be neither matched to an app
      // member nor invited, so the list has no use for them and the table says so.
      await expect(
        sql`
          INSERT INTO gym_member_list_entries (gym_id, full_name, identity_key, source)
          VALUES (${gymId}, 'Nobody Reachable', ${"d".repeat(64)}, 'upload')`,
      ).rejects.toThrow(/contact/);

      // ONE PERSON PER GYM, and the key is the name, email, phone and member
      // number — NOT the status, which is what makes "Active" becoming "Expired" a
      // change in place. Two rows of one key are refused; the same key in ANOTHER
      // gym is a different person and is not.
      const key = "e".repeat(64);
      await sql`
        INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source, status)
        VALUES (${gymId}, 'Ann Lee', 'ann-mig@example.com', ${key}, 'upload', 'Active')`;
      await expect(
        sql`
          INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source, status)
          VALUES (${gymId}, 'Ann Lee', 'ann-mig@example.com', ${key}, 'upload', 'Expired')`,
      ).rejects.toThrow(/identity_uq/);

      const [other] = await sql<{ id: string }[]>`
        INSERT INTO gyms (slug, name, country, timezone, owner_user_id)
        VALUES (${`mlistmig2-${owner.slice(0, 8)}`}, 'Other List Gym', 'GB', 'Europe/London', ${owner})
        RETURNING id`;
      await sql`
        INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
        VALUES (${other?.id ?? gymId}, 'Ann Lee', 'ann-mig@example.com', ${key}, 'upload')`;

      // THE LIST GOES WITH THE GYM — the cascade behind `archiveSweep.ts`'s own
      // delete, declared AND driven.
      await sql`INSERT INTO gym_member_lists (gym_id, version) VALUES (${gymId}, 1)`;
      await sql`DELETE FROM gyms WHERE id = ${gymId}`;
      const left = await sql<{ n: number }[]>`
        SELECT (SELECT count(*)::int FROM gym_member_list_entries WHERE gym_id = ${gymId})
             + (SELECT count(*)::int FROM gym_member_list_uploads WHERE gym_id = ${gymId})
             + (SELECT count(*)::int FROM gym_member_lists WHERE gym_id = ${gymId}) AS n`;
      expect(left[0]?.n).toBe(0);
    } finally {
      await sql`DELETE FROM gyms WHERE owner_user_id = ${owner}`;
      await sql`DELETE FROM users WHERE id = ${owner}`;
    }
  });

  /** `0034`'s ORDER COLUMN (Part 3 §9.7, §9.9). Three answers about a gym's own
   *  list hang on "which entry came first" — the spelling on a status chip, the
   *  order the chips come in, and which of a household sharing one address is
   *  marked as being in the app — and `0033` had nothing that could say. This
   *  reads the column back off the DEPLOYED database rather than off the
   *  migration text, because a default that did not land leaves every row with
   *  the same order and puts the coin toss straight back. */
  it("0034's listed_seq is NOT NULL, defaulted from its own sequence, and indexed per gym", async () => {
    const column = await sql<{ is_nullable: string; column_default: string | null; data_type: string }[]>`
      SELECT is_nullable, column_default, data_type
      FROM information_schema.columns
      WHERE table_name = 'gym_member_list_entries' AND column_name = 'listed_seq'`;
    expect(column[0], "listed_seq is on the table").toBeDefined();
    expect(column[0]?.is_nullable).toBe("NO");
    expect(column[0]?.data_type).toBe("bigint");
    expect(column[0]?.column_default ?? "").toContain("nextval(");

    const index = await sql<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes
      WHERE tablename = 'gym_member_list_entries'
        AND indexname = 'gym_member_list_entries_gym_seq_idx'`;
    expect(index[0], "the (gym_id, listed_seq) index is there").toBeDefined();
    expect(index[0]?.indexdef).toContain("gym_id");
    expect(index[0]?.indexdef).toContain("listed_seq");

    // AND IT REALLY COUNTS UP, which is the whole point: two rows written in one
    // statement must not share an order the way `created_at` does.
    const owner = randomUUID();
    const gymId = randomUUID();
    try {
      await sql`INSERT INTO users (id, email, display_name, password_hash)
        VALUES (${owner}, ${`m34-${owner}@example.com`}, 'M34', 'x')`;
      await sql`INSERT INTO gyms (id, slug, name, owner_user_id, country, timezone)
        VALUES (${gymId}, ${`m34-${gymId.slice(0, 8)}`}, 'M34 Gym', ${owner}, 'GB', 'Europe/London')`;
      await sql`
        INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
        VALUES (${gymId}, 'First',  ${`m34a-${gymId.slice(0, 8)}@example.com`}, ${"a".repeat(64)}, 'upload'),
               (${gymId}, 'Second', ${`m34b-${gymId.slice(0, 8)}@example.com`}, ${"b".repeat(64)}, 'upload')`;
      // The number is read under a name of its own: an output column called `listed_seq`
      // would be what ORDER BY sorts, as TEXT, and "10" sorts before "9" (it failed in CI
      // the day the two rows drew 9 and 10).
      const seqs = await sql<{ full_name: string; seq: string }[]>`
        SELECT full_name, listed_seq::text AS seq FROM gym_member_list_entries
        WHERE gym_id = ${gymId} ORDER BY listed_seq`;
      expect(seqs.map((r) => r.full_name)).toEqual(["First", "Second"]);
      expect(seqs[0]?.seq).not.toBe(seqs[1]?.seq);
    } finally {
      await sql`DELETE FROM gym_member_list_entries WHERE gym_id = ${gymId}`;
      await sql`DELETE FROM gyms WHERE id = ${gymId}`;
      await sql`DELETE FROM users WHERE id = ${owner}`;
    }
  });

  /** `0037`'s WIDER, DURABLE RECORD (Part 3 §11.1, §11.4; ROADMAP 3a-v-b). Read off the
   *  DEPLOYED database rather than the migration text, and the guarantees DRIVEN by
   *  trying to produce the state they forbid — which is the only way a CHECK that did not
   *  land shows up, since every writer above it is trying not to need it.
   *
   *  **THE ONE THAT MATTERS MOST IS `ends_on_kind_needs_day`.** "Renews" beside no date
   *  is half a sentence on a member's own page, and nothing else in the system would
   *  notice: the service pairs them, and this is what holds it for every later writer. */
  it("0037's wider record: the new CHECKs bite at the database, and the gym's catalogue is one row per key", async () => {
    const dayColumns = await sql<{ column_name: string; data_type: string; is_nullable: string }[]>`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'gym_member_list_entries'
        AND column_name IN ('joined_on', 'ends_on', 'date_of_birth')
      ORDER BY column_name`;
    // A PLAIN CALENDAR DAY AND NOT A TIMESTAMP. A birthday is the same day in every
    // country; a timestamp would need a zone to be read back, and day maths through a
    // zone that was never the gym's is what CLAUDE.md §4 forbids.
    expect(dayColumns.map((c) => c.column_name)).toEqual(["date_of_birth", "ends_on", "joined_on"]);
    expect(dayColumns.every((c) => c.data_type === "date")).toBe(true);
    expect(dayColumns.every((c) => c.is_nullable === "YES")).toBe(true);

    const defaults = await sql<{ column_name: string; column_default: string | null; is_nullable: string }[]>`
      SELECT column_name, column_default, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'gym_member_list_entries'
        AND column_name IN ('extra', 'hand_edited', 'former_at')
      ORDER BY column_name`;
    const by = new Map(defaults.map((c) => [c.column_name, c]));
    // Every row that existed before this migration says what is true of it: no wider
    // fields were ever read for it, it is ON the list, nobody has edited it by hand.
    expect(by.get("extra")?.column_default ?? "").toContain("'{}'");
    expect(by.get("extra")?.is_nullable).toBe("NO");
    expect(by.get("hand_edited")?.column_default ?? "").toContain("'{}'");
    expect(by.get("hand_edited")?.is_nullable).toBe("NO");
    expect(by.get("former_at")?.is_nullable).toBe("YES");

    const seeded = await sql<{ id: string }[]>`
      INSERT INTO users (display_name) VALUES ('mlist-0037-check') RETURNING id`;
    const owner = seeded[0]?.id;
    if (owner === undefined) throw new Error("member-list fixture insert failed");
    try {
      const [gym] = await sql<{ id: string }[]>`
        INSERT INTO gyms (slug, name, country, timezone, owner_user_id)
        VALUES (${`mlist35-${owner.slice(0, 8)}`}, 'Migration Kept Gym', 'GB', 'Europe/London', ${owner})
        RETURNING id`;
      const gymId = gym?.id;
      if (gymId === undefined) throw new Error("could not seed a gym");

      /** One entry, carrying whatever the case is about. A fresh identity key and
       *  address each time, so it is always the CHECK being driven and never the
       *  uniqueness `0033` already has. */
      let n = 0;
      const put = (kind: string, values: Record<string, unknown>) => {
        n += 1;
        return sql`
          INSERT INTO gym_member_list_entries ${sql({
            gym_id: gymId,
            full_name: `Kept ${kind}`,
            email: `k35-${String(n)}-${owner.slice(0, 8)}@example.com`,
            identity_key: String(n).padStart(64, "0"),
            source: "upload",
            ...values,
          })}`;
      };

      // "RENEWS" BESIDE NO DATE IS HALF A SENTENCE.
      await expect(put("kind alone", { ends_on_kind: "renews" })).rejects.toThrow(/ends_on_kind_needs_day/);
      // …and with a day it is fine, so it is the PAIRING being refused and not the word.
      await put("kind and day", { ends_on: "2027-04-02", ends_on_kind: "renews" });
      // Only the gym's own two words for it.
      await expect(put("a third word", { ends_on: "2027-04-02", ends_on_kind: "lapses" })).rejects.toThrow(
        /ends_on_kind_check/,
      );

      // THE GYM'S OWN WORDS ARE CAPPED THE WAY ITS STATUS WORD IS.
      await expect(put("long type", { membership_type: "g".repeat(41) })).rejects.toThrow(/membership_type_check/);
      await expect(put("long payment", { payment_status: "p".repeat(41) })).rejects.toThrow(/payment_status_check/);
      await put("at the cap", { membership_type: "g".repeat(40), payment_status: "p".repeat(40) });

      // THE GYM'S OWN COLUMNS ARE AN OBJECT OF KEYS, never a list and never a bare
      // value: the document is MERGED by key, and a jsonb array would merge into
      // nonsense with nothing saying so.
      await expect(put("an array", { extra: sql.json(["a", "b"]) })).rejects.toThrow(/extra_object_check/);
      await expect(put("a string", { extra: sql.json("a string") })).rejects.toThrow(/extra_object_check/);
      await put("an object", { extra: sql.json({ locker_no: "L-1" }) });

      // FIELD NAMES, AND NEVER MORE OF THEM THAN THERE ARE FIELDS.
      const names = Array.from({ length: 53 }, (_, i) => `f${String(i)}`);
      await expect(put("too many names", { hand_edited: names })).rejects.toThrow(/hand_edited_check/);
      await put("at the name cap", { hand_edited: names.slice(0, 52) });

      // ── THE GYM'S CATALOGUE OF ITS OWN COLUMNS ───────────────────────────────
      await sql`
        INSERT INTO gym_member_list_fields (gym_id, key, label, ord)
        VALUES (${gymId}, 'locker_no', 'Locker No', 0)`;
      // ONE ROW PER KEY PER GYM, which is what makes "add the fields this file brings"
      // safe to run twice.
      await expect(
        sql`INSERT INTO gym_member_list_fields (gym_id, key, label, ord)
            VALUES (${gymId}, 'locker_no', 'LOCKER NO', 5)`,
      ).rejects.toThrow(/gym_member_list_fields_key_uq/);
      // A key is what an entry's document is written under, so it can only be the one
      // shape a document key has.
      await expect(
        sql`INSERT INTO gym_member_list_fields (gym_id, key, label, ord)
            VALUES (${gymId}, 'Locker No', 'Locker No', 1)`,
      ).rejects.toThrow(/gym_member_list_fields_key_check/);
      await expect(
        sql`INSERT INTO gym_member_list_fields (gym_id, key, label, ord)
            VALUES (${gymId}, 'ok', ${"L".repeat(81)}, 1)`,
      ).rejects.toThrow(/gym_member_list_fields_label_check/);
      // …and the same key in ANOTHER gym is that gym's own column, not a clash.
      const [other] = await sql<{ id: string }[]>`
        INSERT INTO gyms (slug, name, country, timezone, owner_user_id)
        VALUES (${`mlist35b-${owner.slice(0, 8)}`}, 'Other Kept Gym', 'GB', 'Europe/London', ${owner})
        RETURNING id`;
      await sql`
        INSERT INTO gym_member_list_fields (gym_id, key, label, ord)
        VALUES (${other?.id ?? gymId}, 'locker_no', 'Locker', 0)`;

      // THE CATALOGUE GOES WITH THE GYM — the cascade behind `archiveSweep.ts`'s own
      // delete, declared AND driven. A catalogue outliving the gym it belongs to would
      // be the one row of this feature the sweep left behind.
      await sql`DELETE FROM gyms WHERE id = ${gymId}`;
      const left = await sql<{ n: number }[]>`
        SELECT (SELECT count(*)::int FROM gym_member_list_fields WHERE gym_id = ${gymId})
             + (SELECT count(*)::int FROM gym_member_list_entries WHERE gym_id = ${gymId}) AS n`;
      expect(left[0]?.n).toBe(0);
    } finally {
      await sql`DELETE FROM gyms WHERE owner_user_id = ${owner}`;
      await sql`DELETE FROM users WHERE id = ${owner}`;
    }
  });

});

d("0125 empties the chat coach's leftovers (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 2 });

  /** The plan and badge statements, taken out of the file and run on temporary copies
   *  of `plans`, `achievements` and `user_achievements` that still hold the coach's
   *  limit and the first-chat badge, as a database from before 0125 does. Run twice:
   *  the second run changes nothing. Rolled back. */
  it("0125 takes the coach limit off every plan and keeps the rest, and removes only the first-chat badge", async () => {
    const migration = await readFile(new URL("../drizzle/0125_coach_tables_dropped.sql", import.meta.url), "utf8");
    const chunks = migration.split("--> statement-breakpoint").map((s) => s.trim());
    const onCopy = (s: string) =>
      s.replaceAll('"user_achievements"', '"ua_0125"').replaceAll('"achievements"', '"ach_0125"').replaceAll('"plans"', '"plans_0125"');
    const data = chunks.filter((s) => !s.includes("DROP TABLE")).map((s) => onCopy(s.replace(/^(--[^\n]*\n)+/, "")));
    if (data.length !== 4) throw new Error(`0125 no longer holds exactly four data statements (found ${String(data.length)})`);
    const drops = chunks.filter((s) => s.includes("DROP TABLE"));
    expect(drops.map((s) => /DROP TABLE "(\w+)"/.exec(s)?.[1])).toEqual(["coach_messages", "coach_threads", "kb_chunks"]);

    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE plans_0125 ON COMMIT DROP AS SELECT code, entitlements, member_entitlements FROM plans`;
        await tx`CREATE TEMP TABLE ach_0125 ON COMMIT DROP AS SELECT code FROM achievements`;
        await tx`CREATE TEMP TABLE ua_0125 (user_id uuid NOT NULL, code text NOT NULL) ON COMMIT DROP`;
        const before = await tx<{ code: string; e: unknown; m: unknown }[]>`
          SELECT code, entitlements AS e, member_entitlements AS m FROM plans_0125 ORDER BY code`;
        expect(before.length).toBeGreaterThan(0);
        await tx`UPDATE plans_0125 SET entitlements = entitlements || '{"coach":{"window":"month","limit":5}}'`;
        await tx`UPDATE plans_0125 SET member_entitlements = member_entitlements || '{"coach":{"window":"day","limit":30}}'
                 WHERE member_entitlements IS NOT NULL`;
        await tx`INSERT INTO ach_0125 (code) VALUES ('first_chat')`;
        const someone = randomUUID();
        const another = randomUUID();
        await tx`INSERT INTO ua_0125 (user_id, code) VALUES
                 (${someone}, 'first_chat'), (${someone}, 'first_workout'), (${another}, 'first_workout')`;
        const badgesBefore = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM ach_0125`;

        for (let run = 1; run <= 2; run += 1) {
          for (const statement of data) await tx.unsafe(statement);
          const after = await tx<{ code: string; e: unknown; m: unknown }[]>`
            SELECT code, entitlements AS e, member_entitlements AS m FROM plans_0125 ORDER BY code`;
          expect(after, `run ${String(run)}`).toEqual(before);
          const badges = await tx<{ code: string }[]>`SELECT code FROM ach_0125 WHERE code = 'first_chat'`;
          expect(badges, `run ${String(run)}`).toEqual([]);
          const left = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM ach_0125`;
          expect(left[0]?.n, `run ${String(run)}`).toBe((badgesBefore[0]?.n ?? 0) - 1);
          const earned = await tx<{ user_id: string; code: string }[]>`SELECT user_id, code FROM ua_0125 ORDER BY user_id, code`;
          expect(earned.map((r) => [r.user_id === someone ? "someone" : "another", r.code]).sort(), `run ${String(run)}`).toEqual([
            ["another", "first_workout"],
            ["someone", "first_workout"],
          ]);
        }
        throw new Error("ROLLBACK-0125-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0125-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0274`: two new parts in every website saved before, each page's own order and hidden parts kept. Why choose us
   *  goes after About us (first where About us is hidden), FAQ before the opening hours when they end the page, else last.
   *  Run from the file itself on a copy, so a change to either CASE is read here. */
  it("0274 puts Why choose us after About us and FAQ before closing hours, in every saved order", async () => {
    const migration = await readFile(new URL("../drizzle/0274_page_own_words.sql", import.meta.url), "utf8");
    const updates = migration
      .split("--> statement-breakpoint")
      .map((chunk) => chunk.split("\n").filter((line) => !line.trimStart().startsWith("--")).join("\n").trim())
      .filter((chunk) => /^UPDATE\b/.test(chunk))
      .map((chunk) => chunk.replaceAll('"gym_pages"', '"gp_0274"'));
    if (updates.length !== 2) throw new Error(`0274 no longer holds exactly two UPDATE statements (found ${String(updates.length)})`);
    const cases: [string[], string[]][] = [
      [[], ["highlights", "faq"]],
      [["about"], ["about", "highlights", "faq"]],
      [["hours"], ["highlights", "faq", "hours"]],
      [["about", "hours"], ["about", "highlights", "faq", "hours"]],
      [["hours", "about"], ["hours", "about", "highlights", "faq"]],
      [["about", "memberships", "facilities", "hours"], ["about", "highlights", "memberships", "facilities", "faq", "hours"]],
      [["memberships", "facilities", "hours", "about"], ["memberships", "facilities", "hours", "about", "highlights", "faq"]],
      [["facilities"], ["highlights", "facilities", "faq"]],
      [["hours", "memberships"], ["highlights", "hours", "memberships", "faq"]],
      [["memberships", "about", "facilities"], ["memberships", "about", "highlights", "facilities", "faq"]],
    ];
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE gp_0274 (n int PRIMARY KEY, parts text[] NOT NULL) ON COMMIT DROP`;
        for (const [i, [before]] of cases.entries()) await tx`INSERT INTO gp_0274 (n, parts) VALUES (${i}, ${before}::text[])`;
        for (const statement of updates) await tx.unsafe(statement);
        const after = await tx<{ n: number; parts: string[] }[]>`SELECT n, parts FROM gp_0274 ORDER BY n`;
        expect(after.map((r) => r.parts)).toEqual(cases.map(([, want]) => want));
        // Each one is a list the new CHECK accepts.
        for (const r of after) {
          const ok = await tx<{ ok: boolean }[]>`
            SELECT (${r.parts}::text[] <@ ARRAY['about','highlights','memberships','facilities','faq','hours']::text[]
              AND cardinality(${r.parts}::text[]) <= 6) AS ok`;
          expect(ok[0]?.ok, r.parts.join(" ")).toBe(true);
          expect(new Set(r.parts).size, r.parts.join(" ")).toBe(r.parts.length);
        }
        throw new Error("ROLLBACK-0274-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0274-FIXTURE") return;
        throw err;
      });
  });

  /** MIGRATION `0306`: the streak is in weeks. "Longest 12 days" never reads as 12 weeks, a goal of 7 days is one week, no
   *  badge is touched, and no other goal. Run from the file itself on copies. */
  it("0306 empties the streaks and totals counted in days, turns streak goals into weeks, and names no badge", async () => {
    const migration = await readFile(new URL("../drizzle/0306_rewards.sql", import.meta.url), "utf8");
    const statements = migration
      .split("--> statement-breakpoint")
      .map((chunk) => chunk.split("\n").filter((line) => !line.trimStart().startsWith("--")).join("\n").trim());
    expect(statements.filter((x) => /achievements/.test(x))).toEqual([]);
    const copies = { streaks: "streaks_0306", user_xp: "xp_0306", user_goals: "goals_0306" };
    const data = statements
      .filter((x) => /^(DELETE|UPDATE)\b/.test(x) || x.includes("RENAME COLUMN"))
      .map((x) => Object.entries(copies).reduce((sqlText, [from, to]) => sqlText.replaceAll(`"${from}"`, `"${to}"`), x));
    expect(data).toHaveLength(4);
    const goals: [kind: string, target: number | null, after: number | null][] = [
      ["streak", 1, 1], ["streak", 7, 1], ["streak", 8, 2], ["streak", 14, 2], ["streak", 30, 5], ["streak", 1000, 143],
      ["training_days", 7, 7], ["reps_in_set", 30, 30], ["weight", null, null],
    ];
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE streaks_0306 (user_id int, longest int, last_activity_date date) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE xp_0306 (user_id int, total_xp int) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE goals_0306 (n int, kind text, target int) ON COMMIT DROP`;
        await tx`INSERT INTO streaks_0306 VALUES (1, 12, '2026-12-29')`;
        await tx`INSERT INTO xp_0306 VALUES (1, 5000)`;
        for (const [n, [kind, target]] of goals.entries()) await tx`INSERT INTO goals_0306 VALUES (${n}, ${kind}, ${target})`;
        for (const statement of data) await tx.unsafe(statement);
        expect(await tx`SELECT last_week FROM streaks_0306`).toHaveLength(0);
        expect(await tx`SELECT 1 FROM xp_0306`).toHaveLength(0);
        const after = await tx<{ target: number | null }[]>`SELECT target FROM goals_0306 ORDER BY n`;
        expect(after.map((r) => r.target)).toEqual(goals.map(([, , want]) => want));
        throw new Error("ROLLBACK-0306-FIXTURE");
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === "ROLLBACK-0306-FIXTURE") return;
        throw err;
      });
  });
});
