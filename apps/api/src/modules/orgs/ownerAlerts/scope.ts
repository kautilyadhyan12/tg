// The alerts a request writes, kept for that request alone, so its own first try sends exactly those and names the
// device it was made on (owner alerts; round one H1): never another request's by the same person at the same moment.
import { AsyncLocalStorage } from "node:async_hooks";

const written = new AsyncLocalStorage<string[]>();
const byRequest = new WeakMap<object, string[]>();

/** Runs the rest of a request (its handler, after its body is read) with its own empty list. */
export function withAlertList(req: object, next: () => void): void {
  const list: string[] = [];
  byRequest.set(req, list);
  written.run(list, next);
}

/** Where an alert is written: kept for the request writing it, if a request is. The worker's are nobody's. */
export function noteAlertsWritten(ids: readonly string[]): void {
  written.getStore()?.push(...ids);
}

/** The alerts this request wrote. Some may have been undone with their change; those are simply not found. */
export const alertsWrittenBy = (req: object): readonly string[] => byRequest.get(req) ?? [];
