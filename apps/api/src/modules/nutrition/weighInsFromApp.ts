// Which weighings from another app are kept (ROADMAP Stage 5 item 40c): pure, so every kind of case is tested alone
// (`weighInsFromApp.unit.test.ts`). The repo reads what the person already has and writes what this says to keep, under
// the person's own lock, so two sends at once are decided one after the other.
import { hundredths, sameWeighing, weighInInRange, type WeighInStatus } from "@app/shared";

/** How far ahead of the server's clock a weighing may be dated, as a weigh-in logged in KWAZO may: a phone's clock a few
 *  hours wrong is still believed; a weighing dated further ahead would stay the person's weight, as the newest, for days. */
export const WEIGH_IN_AHEAD_MOST_MS = 24 * 60 * 60 * 1000;

export interface Weighing {
  atMs: number;
  kg: number;
}

export interface IncomingWeighIn extends Weighing {
  id: string;
}

export interface WeighInsSeen {
  /** Ids already kept, and whose: the person's own ("mine") or somebody else's ("other"). */
  kept: ReadonlyMap<string, "mine" | "other">;
  /** Ids removed, by anybody: a late send of one keeps nothing. */
  removedIds: ReadonlySet<string>;
  /** The person's own weighings near the ones sent: logged in KWAZO, typed, or from any app. */
  weighings: readonly Weighing[];
  /** The weighings from apps the person removed from Body, near the ones sent. */
  removedWeighings: readonly Weighing[];
}

/** A weight as it is kept: to the hundredth of a kilogram. */
export const keptKg = (kg: number): number => hundredths(kg) / 100;

/** What becomes of each weighing sent, in the order sent. Decided in time order, so of one weighing told twice in the
 *  same send, the first is kept and the other is "same". */
export function decideWeighIns(incoming: readonly IncomingWeighIn[], seen: WeighInsSeen, nowMs: number): Map<string, WeighInStatus> {
  const out = new Map<string, WeighInStatus>();
  const weighings: Weighing[] = [...seen.weighings];
  const inTime = [...incoming].sort((a, b) => a.atMs - b.atMs);
  for (const w of inTime) {
    const at = { atMs: w.atMs, kg: keptKg(w.kg) };
    const owner = seen.kept.get(w.id);
    let status: WeighInStatus;
    if (seen.removedIds.has(w.id)) status = "removed";
    else if (owner === "mine") status = "had";
    else if (owner === "other") status = "refused";
    else if (!weighInInRange(w.kg) || !Number.isFinite(w.atMs) || w.atMs > nowMs + WEIGH_IN_AHEAD_MOST_MS) status = "refused";
    else if (weighings.some((k) => sameWeighing(k, at))) status = "same";
    else if (seen.removedWeighings.some((k) => sameWeighing(k, at))) status = "removed";
    else {
      status = "added";
      weighings.push(at);
    }
    out.set(w.id, status);
  }
  return out;
}
