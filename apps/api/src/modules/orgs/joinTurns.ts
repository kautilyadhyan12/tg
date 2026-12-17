// One business's answers to its invitations (Join, No thanks, Not me) go through one at a time (ROADMAP Stage 3 4c; the
// security pass, L2 and N2).
//
// Each holds its business's lock from start to end, so two can never be written together anyway. Waiting for that lock
// inside a transaction held one of the server's few database connections (`DATABASE_POOL_MAX`) for each person waiting: 40
// people pressing Join at one business's talk left every other business waiting about a second, 180 up to 13. They wait
// here instead, holding nothing. Each server process keeps its own line, as each has its own connections.

const last = new Map<string, Promise<void>>();

/** Run `work` once every earlier one of this business, in this process, is over, however each of them ended. */
export async function inJoinTurn<T>(gymId: string, work: () => Promise<T>): Promise<T> {
  const before = last.get(gymId) ?? Promise.resolve();
  const running = before.then(work);
  const over = running.then(
    () => undefined,
    () => undefined,
  );
  last.set(gymId, over);
  try {
    return await running;
  } finally {
    if (last.get(gymId) === over) last.delete(gymId);
  }
}

/** How many businesses have somebody joining now: for the test that nothing is kept once they are done. */
export const businessesJoining = (): number => last.size;
