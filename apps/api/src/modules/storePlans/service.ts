// The worker's half of RevenueCat's messages (ROADMAP Stage 5 21e-i): each kept message names
// people, by their store ids; for each, RevenueCat is asked for the person's plan and its answer is
// written through the one rule (`rule.ts`). Safe to run twice and side by side: an event is leased and
// finished by its lease, each person's write holds their lock, and an answer older than the newest one
// acted on for that person is dropped whole, even when the newest changed nothing (`repo.noteAnswer`).
// A live plan whose paid time has ended with no word from RevenueCat is asked about again, so a
// message lost after RevenueCat's last retry never leaves a plan on.
import { storeIdSchema } from "@app/shared";
import type { Sql } from "postgres";
import type { RedisLike } from "../../redis.js";
import { bustEntitlements } from "../entitlements/service.js";
import { applyScanPacks } from "../scanPacks/service.js";
import * as webhooks from "../webhooks/repo.js";
import type { RevenueCatApi } from "./revenuecat.js";
import * as repo from "./repo.js";
import { answeredAtOf, decideStoreRow, ownerOf, readStorePlan, type Reading, type StoreDecision } from "./rule.js";

export interface StorePlanLog {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

export interface StorePlanDeps {
  sql: Sql;
  /** The api's own Redis: a changed plan clears the person's 60-second memory of what they get. */
  redis: RedisLike;
  revenueCat: RevenueCatApi;
  log: StorePlanLog;
  now: () => Date;
}

export const STORE_EVENTS = {
  perRun: 200,
  leaseMs: 5 * 60 * 1000,
  /** RevenueCat could not be asked: try again this long after, and at the last wait for as long as it takes. A
   *  message is never given up: the one lost might be the only word of what somebody paid (21e-v). */
  retryAfterMs: [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000],
  /** Sentry hears once of a message still waiting after this many tries, most of a day. */
  sayAtTry: 12,
  keepDays: 90,
  /** A live plan this long past its end with no newer answer is asked about again: Google Play
   *  renews at the end of the paid time and RevenueCat's own message normally arrives in minutes. */
  overdueAfterMs: 60 * 60 * 1000,
  overduePerRun: 200,
  /** An overdue check that finished without settling the plan is taken up again this long after. */
  overdueQuietMs: 60 * 60 * 1000,
  /** A purchase held back beside another plan of the person's own is asked about again this long after. */
  besideOtherAgainMs: 24 * 60 * 60 * 1000,
  /** A record nobody holds waits this long after its message for the buyer to claim it before anybody else
   *  it names may (the re-check's L6). RevenueCat delivers a purchase's own message within seconds. */
  claimWaitMs: 10 * 60 * 1000,
} as const;

/** `wait`: the record is nobody's yet and this person is not its buyer; asked about again after the wait. `unreachable`:
 *  RevenueCat did not answer, or refused our key, as it would for anybody; `unreadable`: its answer about this person
 *  does not parse. */
export type ApplyOutcome = "applied" | "unchanged" | "unreachable" | "unreadable" | "not_ours" | "beside_other" | "wait";

/** Ask RevenueCat about one person, by their store id, and write its answer. When the record RevenueCat answers with belongs
 *  to another of our people (`ownerOf`), this person gets nothing of it and the record is written onto
 *  its owner instead, once. */
export async function applyStorePlan(
  deps: StorePlanDeps,
  storeId: string,
  opts: { followOwner?: boolean; mayClaim?: boolean } = {},
): Promise<ApplyOutcome> {
  const followOwner = opts.followOwner ?? true;
  const userId = await repo.personOf(deps.sql, storeId, deps.now());
  if (userId === null) {
    deps.log.warn({ event: "store_plan.unknown_person" }, "RevenueCat named a person this server does not have");
    return "not_ours";
  }
  const answer = await deps.revenueCat.customer(storeId);
  if (answer.kind !== "ok") {
    const fields = { event: "store_plan.revenuecat_unavailable", status: answer.status, why: answer.why };
    // A refused key or an answer that no longer parses will not mend itself: Sentry hears of it.
    if (answer.why === "refused" || answer.why === "unreadable") deps.log.error(fields, "RevenueCat could not be asked about a plan");
    else deps.log.warn(fields, "RevenueCat could not be asked about a plan");
    return answer.why === "unreadable" ? "unreadable" : "unreachable";
  }
  const recordId = answer.customer.subscriber.original_app_user_id;
  const recorded = readStorePlan(answer.customer);
  // Somebody may have paid for something this server does not sell, or been given it for life: Kd must look.
  if (recorded.kind === "unknown") {
    deps.log.error({ event: "store_plan.unreadable_plan", why: recorded.why, productId: recorded.productId }, "a store plan this server cannot read");
  }
  if (recorded.kind === "plan" && recorded.plan.unknownProduct !== null) {
    deps.log.error({ event: "store_plan.unreadable_plan", why: "product", productId: recorded.plan.unknownProduct }, "a store plan this server cannot read");
  }
  const now = deps.now();
  const decision = await deps.sql.begin(async (tx): Promise<{ decided: StoreDecision; reading: Reading; packs: boolean } | "wait" | "older" | "removed"> => {
    // The record's lock first, then the person's: one record is claimed by one person, in turn.
    await repo.lockRecord(tx, recordId);
    await repo.lockPerson(tx, userId);
    // Removed for good while RevenueCat was being asked: nothing is written, and the record the asking may have made
    // again is deleted again.
    if (!(await repo.holdAccount(tx, userId, now))) {
      await repo.queueStoreForgetAgain(tx, storeId, answeredAtOf(recorded));
      return "removed";
    }
    const owner = ownerOf({
      askedFor: userId,
      firstKnownAs: storeIdSchema.safeParse(recordId).success ? await repo.personOf(tx, recordId, now) : null,
      claimedBy: await repo.recordClaim(tx, recordId),
      mayClaim: opts.mayClaim ?? true,
    });
    // Nobody holds the record yet and this person is not its buyer: nothing is written until the buyer claims it.
    if (owner === null) return "wait";
    // A later answer about this person was acted on already: this one says nothing, of the plan or of the scans.
    if (!(await repo.noteAnswer(tx, userId, answeredAtOf(recorded)))) return "older";
    const reading: Reading = owner === userId ? recorded : { kind: "another", owner, answeredAt: answeredAtOf(recorded) };
    // Extra photo scans the record's owner bought (21i-i), under the same two locks: each pack once, a refund's take-back.
    const packs = owner === userId ? await applyScanPacks(tx, { userId, recordId, customer: answer.customer, now, log: deps.log }) : false;
    const row = await repo.readStoreRow(tx, userId);
    const otherLive = await repo.otherLiveOwnPlan(tx, userId);
    const decided = decideStoreRow({ row, reading, otherLive });
    if (decided.kind === "insert") {
      const rowId = await repo.insertStoreRow(tx, { userId, recordId, plan: decided.plan, now });
      await repo.noteChange(tx, { rowId, event: decided.event, planCode: decided.plan.planCode, status: decided.plan.status, sandbox: decided.plan.sandbox });
      return { decided, reading, packs };
    }
    if (decided.kind === "update" && row !== null) {
      const own = reading.kind === "plan" ? recordId : null;
      const written = await repo.updateStoreRow(tx, { rowId: row.id, userId, to: decided.to, now, recordId: own });
      if (!written) throw new Error("the store plan row changed under its lock");
      const sandbox = reading.kind === "plan" ? reading.plan.sandbox : null;
      await repo.noteChange(tx, { rowId: row.id, event: decided.event, planCode: decided.to.planCode, status: decided.to.status, sandbox });
    }
    return { decided, reading, packs };
  });
  if (decision === "wait") return "wait";
  if (decision === "older" || decision === "removed") {
    deps.log.info({ event: `store_plan.answer_${decision}` }, "RevenueCat's answer was not written");
    return "unchanged";
  }
  const { reading } = decision;
  // One purchase, one person: this person is held by RevenueCat in a record another of ours has. That
  // happens only by an alias between two of our ids (a restore set to alias), so Sentry hears of it.
  if (reading.kind === "another") {
    deps.log.error({ event: "store_plan.record_of_another" }, "RevenueCat answered with a record another person of ours holds");
  }
  let outcome: ApplyOutcome = decision.packs ? "applied" : "unchanged";
  if (decision.decided.kind === "ignore") {
    if (decision.decided.reason === "beside_other") {
      deps.log.error({ event: "store_plan.beside_other" }, "a store plan was not written: the person has another plan of their own");
      outcome = "beside_other";
    }
  } else {
    await bustEntitlements(deps.redis, userId);
    deps.log.info({ event: `store_plan.${decision.decided.event}` }, "a store plan changed");
    outcome = "applied";
  }
  if (reading.kind === "another" && followOwner) {
    const ownersStoreId = await repo.storeIdOf(deps.sql, reading.owner);
    const owners = ownersStoreId === null ? "unchanged" : await applyStorePlan(deps, ownersStoreId, { followOwner: false });
    if (owners === "unreachable" || owners === "unreadable") return owners;
    if (owners === "applied" && outcome === "unchanged") return "applied";
  }
  return outcome;
}

/** A person's account removed for good (21e-ii): RevenueCat is asked to delete their record. True when it is gone
 *  (or there was nothing to do); false to try again later. An account still here, or one that can still be brought
 *  back, is never forgotten. */
export async function forgetAtStore(deps: StorePlanDeps, storeId: string): Promise<boolean> {
  if (await repo.storeIdHeld(deps.sql, storeId)) {
    deps.log.error({ event: "store_plan.forget_refused" }, "RevenueCat was not asked to forget a person whose account is still here");
    return true;
  }
  // RevenueCat's read makes the customer when it has none (api-v1/customers: "creates a new customer if it doesn't exist"),
  // so a removed account that never bought shows for a moment in its charts; the deletion below removes it at once.
  // Only a record that is the person's own: an id RevenueCat holds as an alias of another customer's record (21e-i's
  // L6, two of ours in one anonymous record) would take that whole customer with it (round one's L4). Kept, and said.
  const record = await deps.revenueCat.customer(storeId);
  if (record.kind !== "ok") {
    const fields = { event: "store_plan.forget_unavailable", status: record.status, why: record.why };
    // A refused key or an answer that no longer parses will not mend itself: Sentry hears of it (as applyStorePlan does).
    if (record.why === "refused" || record.why === "unreadable") deps.log.error(fields, "RevenueCat could not be asked whose record it is");
    else deps.log.warn(fields, "RevenueCat could not be asked whose record it is");
    return false;
  }
  if (record.customer.subscriber.original_app_user_id !== storeId) {
    deps.log.error({ event: "store_plan.forget_shared" }, "a removed account's id is held in another customer's record at RevenueCat; it was not deleted");
    return true;
  }
  const answer = await deps.revenueCat.forget(storeId);
  if (answer.kind === "gone") {
    deps.log.info({ event: "store_plan.forgotten" }, "a removed account's RevenueCat record was deleted");
    return true;
  }
  const fields = { event: "store_plan.forget_unavailable", status: answer.status, why: answer.why };
  if (answer.why === "refused") deps.log.error(fields, "RevenueCat could not be asked to forget a removed account");
  else deps.log.warn(fields, "RevenueCat could not be asked to forget a removed account");
  return false;
}

export interface StoreEventsRun {
  applied: number;
  unchanged: number;
  deferred: number;
  givenUp: number;
  forgotten: number;
  /** Live plans past their end, queued to be asked about again. */
  overdue: number;
}

/** The worker's minute: overdue plans queued, then every due event, then old events forgotten. */
export async function processStoreEvents(deps: StorePlanDeps): Promise<StoreEventsRun> {
  const run: StoreEventsRun = { applied: 0, unchanged: 0, deferred: 0, givenUp: 0, forgotten: 0, overdue: 0 };
  const overdue = await repo.overdueStorePlans(deps.sql, { now: deps.now(), slackMs: STORE_EVENTS.overdueAfterMs, limit: STORE_EVENTS.overduePerRun });
  for (const plan of overdue) {
    // One per person and paid time, kept once however many runs find it; one that finished without
    // settling the plan (an answer that changed nothing) is taken up again an hour later,
    // so a plan past its end is never left on for want of an answer.
    await webhooks.keepOrRearmRevenueCatEvent(deps.sql, {
      eventId: `due:${plan.storeId}:${String(plan.periodEnd.getTime())}`,
      payload: { type: "OVERDUE", storeIds: [plan.storeId], buyer: plan.storeId },
      now: deps.now(),
      quietMs: STORE_EVENTS.overdueQuietMs,
    });
  }
  run.overdue = overdue.length;

  for (let taken = 0; taken < STORE_EVENTS.perRun; taken++) {
    const event = await webhooks.claimDueRevenueCatEvent(deps.sql, deps.now(), STORE_EVENTS.leaseMs);
    if (event === null) break;
    if (event.payload === null) {
      await webhooks.finishEvent(deps.sql, event, "failed", deps.now());
      deps.log.warn({ event: "store_plan.event_unreadable", webhookEventId: event.id }, "a kept RevenueCat event no longer parses");
      run.givenUp += 1;
      continue;
    }
    let retry = false;
    let wait = false;
    let applied = false;
    // The buyer a purchase's message names claims a record nobody holds at once; anybody else it names, once
    // the wait is over. An event with no buyer (the store's other messages) waits too.
    const waited = deps.now().getTime() - event.receivedAt.getTime() >= STORE_EVENTS.claimWaitMs;
    const forget = event.payload.type === repo.STORE_FORGET_TYPE;
    // The buyer first: until RevenueCat has answered about them, nobody else the message names may claim the record,
    // however long ago it came (21e-v).
    const { storeIds, buyer } = event.payload;
    const inTurn = [...storeIds.filter((id) => id === buyer), ...storeIds.filter((id) => id !== buyer)];
    let buyerUnanswered = false;
    let unreachableInARow = 0;
    try {
      for (const storeId of inTurn) {
        if (forget) {
          if (!(await forgetAtStore(deps, storeId))) retry = true;
          continue;
        }
        const outcome = await applyStorePlan(deps, storeId, { mayClaim: storeId === buyer || (waited && !buyerUnanswered) });
        if (outcome === "unreachable" || outcome === "unreadable") {
          retry = true;
          if (storeId === buyer) buyerUnanswered = true;
        }
        // One person it will not answer about never holds up the others the message names; two in a row, and it would not
        // answer about the rest either: they are asked about on the next try.
        unreachableInARow = outcome === "unreachable" ? unreachableInARow + 1 : 0;
        if (unreachableInARow === 2) break;
        if (outcome === "wait") wait = true;
        if (outcome === "applied") applied = true;
        if (outcome === "beside_other") {
          // Written once the other plan has ended: asked about again the next day, and each day after.
          const at = new Date(deps.now().getTime() + STORE_EVENTS.besideOtherAgainMs);
          await webhooks.keepRevenueCatEvent(deps.sql, {
            eventId: `beside:${storeId}:${at.toISOString().slice(0, 10)}`,
            payload: { type: "BESIDE_OTHER", storeIds: [storeId], buyer: storeId },
            notBefore: at,
          });
        }
      }
    } catch (err) {
      // One person's failed write never stops the minute: this event is tried again.
      deps.log.error({ event: "store_plan.event_failed", webhookEventId: event.id, errName: err instanceof Error ? err.name : typeof err }, "a RevenueCat event could not be written");
      retry = true;
    }
    if (wait && !retry) {
      // Taken up again once the wait for the buyer is over; no try is spent.
      await webhooks.deferEvent(deps.sql, event, new Date(event.receivedAt.getTime() + STORE_EVENTS.claimWaitMs), false);
      run.deferred += 1;
      continue;
    }
    if (retry) {
      if (event.tries + 1 === STORE_EVENTS.sayAtTry) {
        deps.log.error({ event: "store_plan.event_still_waiting", webhookEventId: event.id }, "RevenueCat has not answered about an event for most of a day; still asking");
      }
      const waitMs = STORE_EVENTS.retryAfterMs[Math.min(event.tries, STORE_EVENTS.retryAfterMs.length - 1)] ?? 60_000;
      await webhooks.deferEvent(deps.sql, event, new Date(deps.now().getTime() + waitMs), true);
      run.deferred += 1;
      continue;
    }
    await webhooks.finishEvent(deps.sql, event, "done", deps.now());
    if (applied) run.applied += 1;
    else run.unchanged += 1;
  }
  const keepSince = new Date(deps.now().getTime() - STORE_EVENTS.keepDays * 24 * 60 * 60 * 1000);
  run.forgotten = await webhooks.forgetOldRevenueCatEvents(deps.sql, keepSince, 1000);
  return run;
}
