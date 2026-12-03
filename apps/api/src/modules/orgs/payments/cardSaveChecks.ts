// A press of Save card whose card was never kept (ROADMAP item 27, M8; brief 6b of the payments hunt): its answer from Square
// was lost, or something failed after Square saved the card. Square may have saved it, and nobody holds it. Every press is
// written down before Square is asked, and every typed card is marked at Square with its press's key
// (`cardPressMark`), so the worker, a quarter of an hour later, asks Square for the cards with that mark and owes a stop to each
// one still on that no record holds (`cardsToStop`). The same press sent again first gives back that card and takes the check
// in the transaction that keeps it (`takeSaveCheck`); a press sent again after its card was stopped is not kept. Both happen
// under the gym's lock, so one comes after the other. Safe to run twice: each check is leased, and looked into once.
import { lockGym } from "../memberList/repo.js";
import { sendOwedCardDisables } from "./cards.js";
import { cardPressMark, cardsToStop } from "./cardSaveCheckRule.js";
import * as checks from "./cardSaveChecksRepo.js";
import * as cards from "./cardsRepo.js";
import * as repo from "./repo.js";
import { REVOKE_MAX_TRIES, REVOKE_RETRY_MS, accessContext, type PaymentsDeps } from "./service.js";
import type { SquareSettings } from "./settings.js";
import type { SquareCard } from "@app/shared";
import { rowGuard } from "./workGuard.js";

export const CARD_SAVE_CHECKS = {
  perRun: 50,
  leaseMs: 5 * 60_000,
  /** One press makes one card: more pages than this is not a press of ours, and is looked into again. */
  pages: 4,
  /** A check looked into is kept this long, so the same press sent again from a page left open is not kept as a card the
   *  app told Square to stop. Square's one-time card token is long spent by then. */
  keepLookedMs: 7 * 24 * 60 * 60_000,
} as const;

export interface CardSaveCheckRun {
  looked: number;
  stopped: number;
  deferred: number;
  givenUp: number;
}

type Listed = { kind: "ok"; cards: SquareCard[] } | { kind: "unknown" };

async function listMarked(square: SquareSettings, token: string, mark: string): Promise<Listed> {
  const listed: SquareCard[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < CARD_SAVE_CHECKS.pages; page++) {
    const result = await square.api.listCards(token, { referenceId: mark, cursor });
    // A card Square sent that cannot be read may be the press's: nothing is decided until it can be.
    if (result.kind !== "ok" || result.value.unread > 0) return { kind: "unknown" };
    listed.push(...result.value.cards);
    cursor = result.value.cursor;
    if (cursor === null) return { kind: "ok", cards: listed };
  }
  return { kind: "unknown" };
}

/** Look into the presses that are due; `gymIds`: only these gyms', for a test sharing its database. */
export async function processCardSaveChecks(deps: PaymentsDeps, square: SquareSettings, gymIds: readonly string[] | null = null): Promise<CardSaveCheckRun> {
  const run: CardSaveCheckRun = { looked: 0, stopped: 0, deferred: 0, givenUp: 0 };
  const now = deps.now();
  const guard = rowGuard(deps.log, "cardSaveChecks");
  for (const due of await checks.claimDueSaveChecks(deps.sql, square.environment, now, CARD_SAVE_CHECKS.leaseMs, CARD_SAVE_CHECKS.perRun, gymIds)) {
    try {
      const row = await repo.readConnection(deps.sql, due.gymId, square.environment);
      const token = row?.state === "connected" && row.accountId === due.accountId && row.accessToken !== null ? square.tokens.open(row.accessToken, accessContext(due.gymId)) : null;
      // Connected to another Square account since, or not at all: the press's account cannot be asked from here.
      if (token === null) {
        await checks.markLooked(deps.sql, due.gymId, due.id, false, now);
        deps.log.warn({ event: "square.card_save_check_unreachable", checkId: due.id }, "a lost card save is in a Square account this gym is no longer connected to");
        run.givenUp += 1;
        continue;
      }
      const mark = cardPressMark(due.requestKey);
      const listed = await listMarked(square, token, mark);
      if (listed.kind === "unknown") {
        if (due.tries + 1 >= REVOKE_MAX_TRIES) {
          await checks.markLooked(deps.sql, due.gymId, due.id, false, now);
          deps.log.error({ event: "square.card_save_check_given_up", checkId: due.id }, "Square could not be asked about a lost card save; given up");
          run.givenUp += 1;
        } else {
          await checks.deferSaveCheck(deps.sql, due.gymId, due.id, new Date(now.getTime() + REVOKE_RETRY_MS * 2 ** Math.min(due.tries, 6)));
          run.deferred += 1;
        }
        continue;
      }
      const owed = await deps.sql.begin(async (tx) => {
        await lockGym(tx, due.gymId);
        if (!(await checks.stillWaiting(tx, due.gymId, due.id))) return null;
        const held = await checks.heldCards(
          tx,
          square.environment,
          due.accountId,
          listed.cards.map((c) => c.id),
        );
        const stop = cardsToStop(listed.cards, { mark, accountId: due.accountId, held });
        const ids: string[] = [];
        for (const cardId of stop) ids.push(await cards.oweDisable(tx, { gymId: due.gymId, environment: square.environment, accountId: due.accountId, cardId, notBefore: now }));
        await checks.markLooked(tx, due.gymId, due.id, stop.length > 0, now);
        return ids;
      });
      if (owed === null) continue;
      run.looked += 1;
      run.stopped += owed.length;
      if (owed.length > 0) {
        deps.log.info({ event: "square.card_save_check_stopped", checkId: due.id, cards: owed.length }, "a card from a lost save that nobody keeps is owed its stop");
        await sendOwedCardDisables(deps, square, owed);
      }
    } catch (err) {
      guard.failed(err, { gymId: due.gymId, checkId: due.id });
    }
  }
  await checks.forgetLookedSaveChecks(deps.sql, square.environment, new Date(now.getTime() - CARD_SAVE_CHECKS.keepLookedMs), gymIds);
  guard.done();
  return run;
}
