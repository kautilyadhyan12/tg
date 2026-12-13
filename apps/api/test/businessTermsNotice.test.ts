// Owners emailed before a new version of KWAZO's Business Terms or Data Processing Agreement (ROADMAP Stage 4 item
// 15d), on real Postgres: the sweep the worker runs, scoped to this file's businesses (the sweep is table-wide).
//
// The first block is the worst thing this job could do to a real person: a business's email reaching somebody who is
// not one of ITS owners (a manager, a trainer, another business's owner, an address nobody proved), or naming a day
// fewer than 30 days after it went, so a business is held to terms it was not told of in time.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  BUSINESS_DOCUMENTS,
  BUSINESS_DOCUMENT_KEYS,
  BUSINESS_DOCUMENT_STORED,
  legalDayText,
  type BusinessDocumentFacts,
  type BusinessDocumentKey,
} from "@app/shared";
import type { EmailMessage } from "../src/email/resend.js";
import * as repo from "../src/modules/orgs/businessTerms/repo.js";
import { getBusinessTerms } from "../src/modules/orgs/businessTerms/service.js";
import { sweepBusinessTermsNotices } from "../src/modules/orgs/businessTerms/sweep.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PREFIX = "btn-t-";
const TIMEOUT = 120_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEB = "http://localhost:5173";

type Sent = EmailMessage & { at: Date };
type Documents = Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>;

/** The versions in force today, as a business that accepted them has them stored: never a number written here, which a new
 *  version would move (Q6 moved the Business Terms to 2). */
const TODAYS = { business_terms: BUSINESS_DOCUMENTS.businessTerms.version, data_agreement: BUSINESS_DOCUMENTS.dataAgreement.version };

/** "YYYY-MM-DD" in a time zone. */
const localDay = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** The first instant of `day` in `timeZone`, found by halving: the day after the last instant that is still before it. */
function startOfDay(day: string, timeZone: string): Date {
  let lo = Date.parse(`${day}T00:00:00Z`) - 15 * 60 * 60 * 1000;
  let hi = lo + 30 * 60 * 60 * 1000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (localDay(new Date(mid), timeZone) < day) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}

d("owners emailed before a new version of KWAZO's Business Terms (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  let seq = 0;
  const stamp = String(Date.now() % 1_000_000);

  const cleanup = async (): Promise<void> => {
    const gyms = sql`SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM gym_business_notices WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_business_agreements WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (SELECT id FROM users WHERE display_name LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM users WHERE display_name LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(cleanup, TIMEOUT);
  afterAll(async () => {
    await cleanup();
    await sql.end();
  }, TIMEOUT);

  interface Person {
    id: string;
    email: string;
  }
  /** An account. Its address proved (a sign-in code, Google or the link) unless `proved` is false. */
  const person = async (label: string, opts: { proved?: boolean; status?: "active" | "deleted" } = {}): Promise<Person> => {
    const email = `${PREFIX}${label}-${String(seq++)}-${stamp}@example.com`;
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, status) VALUES (${email}, ${`${PREFIX}${label}`}, ${opts.status ?? "active"}) RETURNING id`;
    if (row === undefined) throw new Error("no user");
    if (opts.proved ?? true) {
      await sql`
        INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
        VALUES (${row.id}, 'verify_email', md5(random()::text || ${row.id}), now(), now())`;
    }
    return { id: row.id, email };
  };

  interface Business {
    gymId: string;
    name: string;
    slug: string;
    timezone: string;
    owner: Person;
  }
  /** A business whose owner accepted `versions` of the two documents ("0" is earlier than any of today's); none for a
   *  business made before 15c. */
  const business = async (
    name: string,
    opts: {
      timezone?: string;
      versions?: { business_terms?: string; data_agreement?: string } | null;
      status?: "active" | "archived";
      ownerProved?: boolean;
    } = {},
  ): Promise<Business> => {
    const owner = await person(`owner-${name}`, { proved: opts.ownerProved ?? true });
    const slug = `${PREFIX}${String(seq++)}-${stamp}`;
    const timezone = opts.timezone ?? "Europe/London";
    const status = opts.status ?? "active";
    const [gym] = await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id, timezone, status, archived_at)
      VALUES (${slug}, ${name}, ${owner.id}, ${timezone}, ${status}, CASE WHEN ${status} = 'archived' THEN now() END) RETURNING id`;
    if (gym === undefined) throw new Error("no gym");
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gym.id}, ${owner.id}, 'owner')`;
    const versions = opts.versions === undefined ? { business_terms: "0", data_agreement: "0" } : opts.versions;
    for (const [document, version] of Object.entries(versions ?? {})) {
      await sql`
        INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by, accepted_at)
        VALUES (${gym.id}, ${document}, ${version}, ${owner.id}, now() - interval '200 days')`;
    }
    return { gymId: gym.id, name, slug, timezone, owner };
  };
  const staff = async (b: Business, who: Person, role: "owner" | "manager" | "trainer"): Promise<void> => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${b.gymId}, ${who.id}, ${role})`;
  };

  const mailbox = (fail: (to: string) => boolean = () => false) => {
    const sent: Sent[] = [];
    const transport = {
      send(message: EmailMessage): Promise<void> {
        if (fail(message.to)) return Promise.reject(new Error("the email service said no"));
        sent.push({ ...message, at: new Date() });
        return Promise.resolve();
      },
    };
    return { sent, transport };
  };
  /** A mailbox whose sends wait for `finish`; `began` once the first is asked for. */
  const heldMailbox = () => {
    const sent: Sent[] = [];
    let begin: () => void = () => undefined;
    const began = new Promise<void>((resolve) => {
      begin = resolve;
    });
    let finish: (ok: boolean) => void = () => undefined;
    const finished = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    const transport = {
      async send(message: EmailMessage): Promise<void> {
        begin();
        if (!(await finished)) throw new Error("the email service said no");
        sent.push({ ...message, at: new Date() });
      },
    };
    return {
      sent,
      transport,
      began,
      finish: (ok: boolean): void => {
        finish(ok);
      },
    };
  };
  type Log = { info: (obj: object) => void; error: (obj: object) => void };
  const quiet: Log = { info: () => undefined, error: () => undefined };
  const recorder = () => {
    const lines: Record<string, unknown>[] = [];
    const log: Log = {
      info: (obj) => {
        lines.push({ ...obj });
      },
      error: (obj) => {
        lines.push({ ...obj });
      },
    };
    return { lines, log };
  };
  const sweep = (transport: { send(m: EmailMessage): Promise<void> }, gymIds: readonly string[], documents?: Documents, log: Log = quiet) =>
    sweepBusinessTermsNotices({ sql, log, mail: { transport, webOrigin: WEB } }, { gymIds, ...(documents === undefined ? {} : { documents }) });

  interface NoticeRow {
    document: string;
    version: string;
    takes_effect_on: string;
    sent_at: Date | null;
    recipients: number | null;
    retry_owner_ids: string[];
  }
  const notices = (gymId: string) =>
    sql<NoticeRow[]>`
      SELECT document, version, takes_effect_on::text AS takes_effect_on, sent_at, recipients, retry_owner_ids::text[] AS retry_owner_ids
      FROM gym_business_notices WHERE gym_id = ${gymId} ORDER BY document`;

  describe("the worst thing: a business's email reaching somebody who is not its owner, or fewer than 30 days ahead", () => {
    it(
      "each business's own owners and co-owners, with a proved address, get one email naming their own business and a day 30 days or more after it went; nobody else gets one",
      async () => {
        const iron = await business("Btn Iron Gym", { timezone: "Asia/Kolkata" });
        const coOwner = await person("co-owner");
        const manager = await person("manager");
        const trainer = await person("trainer");
        const unproved = await person("owner-unproved", { proved: false });
        const deleted = await person("owner-deleted", { status: "deleted" });
        await staff(iron, coOwner, "owner");
        await staff(iron, manager, "manager");
        await staff(iron, trainer, "trainer");
        await staff(iron, unproved, "owner");
        await staff(iron, deleted, "owner");
        // A former owner: no longer on the staff.
        const former = await person("owner-former");
        const other = await business("Btn Other Gym", { timezone: "America/New_York" });
        const current = await business("Btn Current Gym", { versions: TODAYS });
        const never = await business("Btn Never Gym", { versions: null });
        const archived = await business("Btn Closed Gym", { status: "archived" });
        const unprovedOnly = await business("Btn Unproved Gym", { ownerProved: false });
        const ids = [iron, other, current, never, archived, unprovedOnly].map((b) => b.gymId);

        const box = mailbox();
        const result = await sweep(box.transport, ids);
        expect(result).toMatchObject({ due: 3, told: 2, emails: 3, notSent: 0, noOwner: 1, failed: 0 });

        const to = box.sent.map((m) => m.to).sort();
        expect(to).toEqual([iron.owner.email, coOwner.email, other.owner.email].sort());
        for (const nobody of [manager, trainer, unproved, deleted, former, current.owner, never.owner, archived.owner, unprovedOnly.owner]) {
          expect(to).not.toContain(nobody.email);
        }

        for (const [b, readers] of [
          [iron, [iron.owner.email, coOwner.email]],
          [other, [other.owner.email]],
        ] as const) {
          const rows = await notices(b.gymId);
          expect(rows.map((r) => [r.document, r.version, r.recipients])).toEqual([
            ["business_terms", BUSINESS_DOCUMENTS.businessTerms.version, readers.length],
            ["data_agreement", BUSINESS_DOCUMENTS.dataAgreement.version, readers.length],
          ]);
          // Each document on its own day: its version's own date where that is further away than the notice's.
          const days = rows.map((r) => r.takes_effect_on);
          expect(days[0] ?? "").not.toBe("");
          for (const [i, key] of BUSINESS_DOCUMENT_KEYS.entries()) expect((days[i] ?? "") >= BUSINESS_DOCUMENTS[key].updatedOn).toBe(true);
          const first = [...days].sort()[0] ?? "";
          for (const message of box.sent.filter((m) => (readers as readonly string[]).includes(m.to))) {
            // Its own business, never the other one, and the days it names.
            expect(message.text).toContain(b.name);
            expect(message.text).not.toContain(b === iron ? other.name : iron.name);
            for (const day of days) expect(message.text).toContain(legalDayText(day));
            expect(message.subject).toContain(b.name);
            // 30 whole days or more between the email going and the first day starting where the business is.
            expect(startOfDay(first, b.timezone).getTime() - message.at.getTime()).toBeGreaterThanOrEqual(30 * DAY_MS);
          }
        }
        expect(await notices(current.gymId)).toEqual([]);
        expect(await notices(never.gymId)).toEqual([]);
        expect(await notices(archived.gymId)).toEqual([]);
        // Nothing is written for a business with nobody to email: asked again next run.
        expect(await notices(unprovedOnly.gymId)).toEqual([]);

        // Again: nobody is emailed twice.
        const again = mailbox();
        expect(await sweep(again.transport, ids)).toMatchObject({ due: 1, emails: 0, noOwner: 1 });
        expect(again.sent).toEqual([]);
      },
      TIMEOUT,
    );

    it(
      "only the document that changed is named; a version whose own date is further away keeps its date, and its sentence of what changes is in the email",
      async () => {
        const studio = await business("Btn Studio", { versions: { business_terms: TODAYS.business_terms, data_agreement: "0" } });
        const documents: Documents = {
          businessTerms: BUSINESS_DOCUMENTS.businessTerms,
          dataAgreement: { version: "1", updatedOn: "2099-03-01", changes: "Cloudflare will also store your business's photos." },
        };
        const box = mailbox();
        await sweep(box.transport, [studio.gymId], documents);
        expect(box.sent.map((m) => m.to)).toEqual([studio.owner.email]);
        const [message] = box.sent;
        expect(message?.text).toContain("Data Processing Agreement");
        expect(message?.text).not.toContain("Business Terms, version");
        expect(message?.subject).toBe("Updates to KWAZO's Data Processing Agreement for Btn Studio");
        expect(message?.text).toContain("Cloudflare will also store your business's photos.");
        expect(message?.text).toContain("1 March 2099");
        expect((await notices(studio.gymId)).map((r) => [r.document, r.takes_effect_on])).toEqual([["data_agreement", "2099-03-01"]]);
      },
      TIMEOUT,
    );

    it(
      "two runs at the same moment email each owner once",
      async () => {
        const twice = await business("Btn Twice Gym");
        const coOwner = await person("co-owner-twice");
        await staff(twice, coOwner, "owner");
        const box = mailbox();
        const results = await Promise.all([sweep(box.transport, [twice.gymId]), sweep(box.transport, [twice.gymId])]);
        expect(box.sent.map((m) => m.to).sort()).toEqual([twice.owner.email, coOwner.email].sort());
        expect(results.reduce((n, r) => n + r.told, 0)).toBe(1);
        expect((await notices(twice.gymId)).map((r) => r.recipients)).toEqual([2, 2]);
      },
      TIMEOUT,
    );
  });

  describe("an email that could not go", () => {
    it(
      "an email that went to nobody gives its claim back, the console names no day, and the next run tries again",
      async () => {
        const failing = await business("Btn Failing Gym");
        const down = mailbox(() => true);
        expect(await sweep(down.transport, [failing.gymId])).toMatchObject({ told: 0, notSent: 1, emails: 0 });
        expect(await notices(failing.gymId)).toEqual([]);
        const asked = await getBusinessTerms({ sql }, failing.owner.id, failing.gymId);
        expect(asked.businessTerms.documents.map((doc) => doc.takesEffectOn)).toEqual([null, null]);

        const up = mailbox();
        expect(await sweep(up.transport, [failing.gymId])).toMatchObject({ told: 1, emails: 1 });
        expect(up.sent.map((m) => m.to)).toEqual([failing.owner.email]);
      },
      TIMEOUT,
    );

    it(
      "a claim an hour old with nothing sent is taken again; a newer one is left to the run that holds it",
      async () => {
        const held = await business("Btn Held Gym");
        const insertClaim = (ago: string) => sql`
          INSERT INTO gym_business_notices (gym_id, document, version, claimed_at, takes_effect_on)
          SELECT ${held.gymId}, d.document, d.version, now() - ${ago}::interval, '2027-01-01'
          FROM (VALUES ('business_terms', ${TODAYS.business_terms}), ('data_agreement', ${TODAYS.data_agreement})) AS d(document, version)`;
        await insertClaim("10 minutes");
        const first = mailbox();
        expect(await sweep(first.transport, [held.gymId])).toMatchObject({ emails: 0 });
        expect(first.sent).toEqual([]);

        await sql`UPDATE gym_business_notices SET claimed_at = now() - interval '61 minutes' WHERE gym_id = ${held.gymId}`;
        const second = mailbox();
        expect(await sweep(second.transport, [held.gymId])).toMatchObject({ told: 1, emails: 1 });
        const rows = await notices(held.gymId);
        // The day is worked out again from the new claim, never the old one's.
        expect(rows.every((r) => r.sent_at !== null && r.takes_effect_on > "2027-01-01")).toBe(true);
      },
      TIMEOUT,
    );
  });

  describe("an email that reached some owners and not others", () => {
    it(
      "an owner it did not reach is emailed the same day by a later run, once; nobody it reached is emailed again, and an owner who is no longer one is not",
      async () => {
        const partial = await business("Btn Partial Gym", { timezone: "Asia/Kolkata" });
        const missed = await person("co-owner-missed");
        const leaving = await person("co-owner-leaving");
        await staff(partial, missed, "owner");
        await staff(partial, leaving, "owner");
        const down = mailbox((to) => to === missed.email || to === leaving.email);
        expect(await sweep(down.transport, [partial.gymId])).toMatchObject({ told: 1, emails: 1, notSent: 1 });
        expect(down.sent.map((m) => m.to)).toEqual([partial.owner.email]);
        const rows = await notices(partial.gymId);
        const both = [missed.id, leaving.id].sort();
        expect(rows.map((r) => [r.recipients, [...r.retry_owner_ids].sort()])).toEqual([
          [1, both],
          [1, both],
        ]);
        // Each document on its own day (its version's own date where that is further away).
        const days = rows.map((r) => r.takes_effect_on);
        const first = [...days].sort()[0] ?? "";
        // The business was told: the console names the days.
        const asked = await getBusinessTerms({ sql }, partial.owner.id, partial.gymId);
        expect(asked.businessTerms.documents.map((doc) => doc.takesEffectOn)).toEqual(days);

        // Within the hour the first run's claim stands: nobody is emailed.
        const soon = mailbox();
        expect(await sweep(soon.transport, [partial.gymId])).toMatchObject({ emails: 0 });
        expect(soon.sent).toEqual([]);

        // One of them stops being an owner; an hour on, the other is emailed the same day, and nobody else.
        await sql`DELETE FROM gym_staff WHERE gym_id = ${partial.gymId} AND user_id = ${leaving.id}`;
        await sql`UPDATE gym_business_notices SET claimed_at = claimed_at - interval '61 minutes' WHERE gym_id = ${partial.gymId}`;
        const later = mailbox();
        expect(await sweep(later.transport, [partial.gymId])).toMatchObject({ told: 1, emails: 1, notSent: 0 });
        expect(later.sent.map((m) => m.to)).toEqual([missed.email]);
        const [message] = later.sent;
        expect(message?.subject).toBe("Updates to KWAZO's Business Terms and Data Processing Agreement for Btn Partial Gym");
        for (const day of days) expect(message?.text).toContain(legalDayText(day));
        expect(startOfDay(first, partial.timezone).getTime() - (message?.at.getTime() ?? Infinity)).toBeGreaterThanOrEqual(30 * DAY_MS);
        expect((await notices(partial.gymId)).map((r) => [r.takes_effect_on, r.recipients, r.retry_owner_ids])).toEqual(days.map((day) => [day, 2, []]));

        expect(await sweep(mailbox().transport, [partial.gymId])).toMatchObject({ due: 0, emails: 0 });
      },
      TIMEOUT,
    );

    it(
      "an owner still not reached once the day is fewer than 30 days away is never emailed it, and is logged by account, never by address",
      async () => {
        const late = await business("Btn Late Gym");
        const missed = await person("co-owner-late");
        await staff(late, missed, "owner");
        const first = recorder();
        await sweep(mailbox((to) => to === missed.email).transport, [late.gymId], undefined, first.log);
        expect(first.lines.find((l) => l["event"] === "orgs.business_terms_notice.email_failed")?.["userId"]).toBe(missed.id);

        // The day starts less than 30 days and an hour from now, where the business is.
        const tooSoon = localDay(new Date(Date.now() + 30 * DAY_MS), late.timezone);
        await sql`
          UPDATE gym_business_notices SET claimed_at = claimed_at - interval '61 minutes', takes_effect_on = ${tooSoon}::date
          WHERE gym_id = ${late.gymId}`;
        const second = recorder();
        const up = mailbox();
        expect(await sweep(up.transport, [late.gymId], undefined, second.log)).toMatchObject({ emails: 0 });
        expect(up.sent).toEqual([]);
        expect((await notices(late.gymId)).map((r) => r.retry_owner_ids)).toEqual([[], []]);
        expect(second.lines.find((l) => l["event"] === "orgs.business_terms_notice.owners_not_reached")?.["userIds"]).toEqual([missed.id]);
        expect(JSON.stringify([...first.lines, ...second.lines])).not.toContain(missed.email);

        expect(await sweep(mailbox().transport, [late.gymId])).toMatchObject({ due: 0 });
      },
      TIMEOUT,
    );

    it(
      "a business whose owners all leave after an email missed one of them forgets who was missed, and is not listed again",
      async () => {
        const gone = await business("Btn Gone Gym");
        const missed = await person("co-owner-gone");
        await staff(gone, missed, "owner");
        await sweep(mailbox((to) => to === missed.email).transport, [gone.gymId]);
        expect((await notices(gone.gymId)).map((r) => r.retry_owner_ids)).toEqual([[missed.id], [missed.id]]);

        await sql`DELETE FROM gym_staff WHERE gym_id = ${gone.gymId}`;
        // Within the hour the first run's claim stands: kept.
        expect(await sweep(mailbox().transport, [gone.gymId])).toMatchObject({ noOwner: 1, emails: 0 });
        expect((await notices(gone.gymId)).map((r) => r.retry_owner_ids)).toEqual([[missed.id], [missed.id]]);

        await sql`UPDATE gym_business_notices SET claimed_at = claimed_at - interval '61 minutes' WHERE gym_id = ${gone.gymId}`;
        expect(await sweep(mailbox().transport, [gone.gymId])).toMatchObject({ due: 1, noOwner: 1, emails: 0 });
        expect((await notices(gone.gymId)).map((r) => [r.recipients, r.retry_owner_ids])).toEqual([
          [1, []],
          [1, []],
        ]);
        expect(await sweep(mailbox().transport, [gone.gymId])).toMatchObject({ due: 0 });
      },
      TIMEOUT,
    );

    it(
      "a run whose claim was taken over while it sent marks nothing and gives nothing back: the run that took it over marks it, with the day its email named",
      async () => {
        for (const ok of [true, false]) {
          const taken = await business(`Btn Taken Gym ${ok ? "sent" : "failed"}`);
          const first = heldMailbox();
          const firstRun = sweep(first.transport, [taken.gymId]);
          await first.began;
          await sql`UPDATE gym_business_notices SET claimed_at = claimed_at - interval '61 minutes' WHERE gym_id = ${taken.gymId}`;
          const second = heldMailbox();
          const secondRun = sweep(second.transport, [taken.gymId]);
          await second.began;
          first.finish(ok);
          expect(await firstRun).toMatchObject({ told: 0 });
          second.finish(true);
          expect(await secondRun).toMatchObject({ told: 1, emails: 1 });
          const rows = await notices(taken.gymId);
          expect(rows.map((r) => r.recipients)).toEqual([1, 1]);
          expect(second.sent[0]?.text).toContain(legalDayText(rows[0]?.takes_effect_on ?? ""));
        }
      },
      TIMEOUT,
    );
  });

  describe("the worker's list of businesses, over the whole table", () => {
    it(
      "names a business that is due, and never one that accepted today's versions or is archived",
      async () => {
        const due = await business("Btn Due Gym");
        const current = await business("Btn Up To Date Gym", { versions: TODAYS });
        const archived = await business("Btn Archived Gym", { status: "archived" });
        const versions = BUSINESS_DOCUMENT_KEYS.map((key) => ({ document: BUSINESS_DOCUMENT_STORED[key], version: BUSINESS_DOCUMENTS[key].version }));
        const listed = await repo.dueBusinesses(sql, versions, null);
        expect(listed).toContain(due.gymId);
        expect(listed).not.toContain(current.gymId);
        expect(listed).not.toContain(archived.gymId);
      },
      TIMEOUT,
    );
  });

  describe("the console", () => {
    it(
      "an owner sees the day the new version takes effect for their business once the email went, and nothing once it is accepted",
      async () => {
        const shown = await business("Btn Shown Gym");
        const box = mailbox();
        await sweep(box.transport, [shown.gymId]);
        const rows = await notices(shown.gymId);
        const asked = await getBusinessTerms({ sql }, shown.owner.id, shown.gymId);
        expect(asked.businessTerms.toAccept).toBe(true);
        // Each document's own day, as its email named it.
        expect(asked.businessTerms.documents.map((doc) => doc.takesEffectOn)).toEqual(rows.map((r) => r.takes_effect_on));

        await sql`
          INSERT INTO gym_business_agreements (gym_id, document, version, accepted_by)
          VALUES (${shown.gymId}, 'business_terms', ${TODAYS.business_terms}, ${shown.owner.id}), (${shown.gymId}, 'data_agreement', ${TODAYS.data_agreement}, ${shown.owner.id})`;
        const after = await getBusinessTerms({ sql }, shown.owner.id, shown.gymId);
        expect(after.businessTerms.toAccept).toBe(false);
        expect(after.businessTerms.documents.map((doc) => doc.takesEffectOn)).toEqual([null, null]);
      },
      TIMEOUT,
    );

    it(
      "the email's button opens the business's own KWAZO Business Terms in Settings",
      async () => {
        const linked = await business("Btn Linked Gym");
        const box = mailbox();
        await sweep(box.transport, [linked.gymId]);
        expect(box.sent[0]?.text).toContain(`${WEB}/console/${linked.slug}/settings#kwazo-business-terms`);
      },
      TIMEOUT,
    );
  });
});
