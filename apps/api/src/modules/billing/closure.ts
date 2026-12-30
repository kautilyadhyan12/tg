// A CLOSED BUSINESS IS NOT CHARGED (ROADMAP Stage 2 item 14b; Kd, 2026-12-30, rulings/2026-12-30-14b.md): the plan it pays us for, at
// Paddle or Razorpay, takes no more payments from the moment Kd closes it. The month already paid runs out, nothing is refunded for
// it, and a payment taken after that moment goes back. Opened again before that month ends, the plan carries on as it was.
//
// The press asks the company at once; when it does not answer, the worker asks every minute until it does. Each step reads the
// company's own record first, so asking twice changes nothing.
//
// Closing and opening can cross at Paddle, whose answers take a moment. So a cancel is written on the closing BEFORE Paddle is asked
// (`cancel_asked_at`), only while the business is closed, one at a time; and while one is on its way, opening never counts its plan
// as settled, whatever Paddle says: the worker looks again until none is.
import { OrgsError } from "../orgs/service.js";
import * as repo from "./closureRepo.js";
import { findProviderSubscription, type PayProvider } from "./repo.js";
import {
  applyPaddleSubscription,
  applyRazorpaySubscription,
  closeSuperseded,
  endGymStrandedSizes,
  endOverdueRazorpay,
  keepLivePlan,
  razorpayPaidAfter,
  sendDueRazorpayCancels,
  stopAtPaddle,
  type BillingDeps,
  type StopAsks,
} from "./service.js";

/** One business's fault is its own: told to us, and asked again the next minute, while the others go on. */
async function onItsOwn<T>(deps: BillingDeps, gymId: string, act: () => Promise<T>): Promise<T | null> {
  try {
    return await act();
  } catch (err) {
    deps.log.error({ event: "billing.closed_plan_failed", gymId, errName: err instanceof Error ? err.name : typeof err }, "a closed business's plan could not be acted on; asking again");
    deps.report?.(err instanceof Error ? err : new Error("A closed business's plan could not be acted on: find it in the log as billing.closed_plan_failed."));
    return null;
  }
}

/** Before a closing is written: Paddle's own record of a plan that renews here. A cancel its owner asked for on Paddle's page
 *  a moment ago, its message not yet worked through, is then theirs, and opening again never takes it back. When Paddle does not
 *  answer, the closing goes by what is written here. */
export async function readPlanToClose(deps: BillingDeps, gymId: string): Promise<void> {
  const ref = await repo.renewingAtPaddle(deps.sql, gymId);
  if (ref !== null) await onItsOwn(deps, gymId, () => applyPaddleSubscription(deps, ref, false));
}

/** One plan of a closed business stopped, and whether its company now says so. */
async function stopPlan(deps: BillingDeps, plan: repo.ClosedPlan): Promise<boolean> {
  const { gymId, rowId, subscriptionRef, closedAt } = plan;
  if (plan.provider === "paddle") {
    let closureId: string | null = null;
    const asks: StopAsks = {
      start: async (owes) => {
        const ask = await repo.startAsking(deps.sql, { gymId, rowId, owes });
        closureId = ask.closureId;
        return ask.go;
      },
      answered: async () => {
        if (closureId !== null) await repo.askAnswered(deps.sql, closureId);
      },
    };
    const stopped = await stopAtPaddle(deps, { gymId, subscriptionRef, since: closedAt, why: "closed", asks }, async (over) => {
      // Overdue here and running at Paddle: paid before the closing, its word of it still to come. Read now, or it is asked for ever.
      if (!over && plan.overdue) await applyPaddleSubscription(deps, subscriptionRef, false);
      await repo.planStopped(deps.sql, { gymId, rowId, over, now: deps.now() });
    });
    // Opened again while Paddle was asked: its plan carries on from now, not from the worker's next minute.
    await carryOnPlans(deps, { gymId, provider: "paddle" });
    return stopped;
  }
  const razorpay = deps.razorpay ?? null;
  if (razorpay === null) return false;
  if (!(await repo.stillClosed(deps.sql, gymId))) return false;
  // Overdue by what is written here: Razorpay may have taken the payment since, its word of it still to come, so its own record is
  // read first. Paid, the plan runs, and when it was paid decides.
  if (plan.overdue && (await applyRazorpaySubscription(deps, subscriptionRef)) === "retry") return false;
  const row = plan.overdue ? await findProviderSubscription(deps.sql, "razorpay", subscriptionRef) : null;
  if (!plan.overdue || row?.status === "active" || row?.status === "trialing") {
    // The closing itself set to end the plan it saw running: this one runs again since, by a payment taken after the closing, which
    // goes back with the plan, or before it, Razorpay's word of it coming late.
    const paidSince = await razorpayPaidAfter(razorpay, subscriptionRef, closedAt);
    if (paidSince === null) return false;
    if (!paidSince) {
      // Ours alone to say until the hours before the month's end, when the worker sends it.
      await repo.planSetToEnd(deps.sql, { gymId, rowId });
      return true;
    }
  }
  if (!(await endOverdueRazorpay(deps, razorpay, { gymId, userId: null, rowId, subscriptionRef, since: closedAt }))) return false;
  await repo.overdueSettled(deps.sql, { gymId, rowId });
  return true;
}

/** The worker's minute: every closed business's plan that could still be charged. How many were stopped. */
export async function stopClosedPlans(deps: BillingDeps, only: { provider?: PayProvider; gymId?: string } = {}): Promise<number> {
  let stopped = 0;
  for (const plan of await repo.closedPlansToStop(deps.sql, { provider: only.provider ?? null, gymId: only.gymId ?? null, limit: 50 })) {
    if ((await onItsOwn(deps, plan.gymId, () => stopPlan(deps, plan))) === true) stopped += 1;
  }
  return stopped;
}

/** What the press on Close does at the payment companies, once the closing is written: `windows` are the payment windows it
 *  closed. "waiting": a company has not confirmed yet, and the worker goes on asking. */
export async function stopPlanOfClosed(deps: BillingDeps, input: { gymId: string; hadPlan: boolean; windows: readonly { provider: PayProvider; ref: string }[] }): Promise<"none" | "stopped" | "waiting"> {
  await closeSuperseded(deps, input.windows);
  const due = await repo.closedPlansToStop(deps.sql, { provider: null, gymId: input.gymId, limit: 10 });
  for (const plan of due) await stopPlan(deps, plan);
  if (input.hadPlan) {
    // Through Razorpay: a month that ends within hours is told now, and a smaller size waiting for the next month goes with it.
    await sendDueRazorpayCancels(deps, input.gymId);
    await endGymStrandedSizes(deps, input.gymId);
  }
  if (due.length === 0) return input.hadPlan ? "stopped" : "none";
  return (await repo.closedPlansToStop(deps.sql, { provider: null, gymId: input.gymId, limit: 1 })).length === 0 ? "stopped" : "waiting";
}

/** How long after an opening Paddle's refusal to carry the plan on is taken for a passing one (it locks a plan it is still working
 *  on), and asked again every minute. */
const REFUSED_FOR_MS = 24 * 60 * 60 * 1000;

/** The plan carries on where it can: refused for good where its month is over or about to be, which is "ends". While a cancel of
 *  ours may still be on its way to Paddle, it is "waiting", and looked at again. */
async function carryOn(deps: BillingDeps, plan: repo.PlanToCarryOn): Promise<"carries_on" | "ends" | "waiting"> {
  if (!plan.running) {
    await repo.carriedOn(deps.sql, plan.closureId);
    return "ends";
  }
  // Paddle's own record first: the closing's cancel may have reached it with its answer lost.
  if (plan.provider === "paddle" && (await applyPaddleSubscription(deps, plan.subscriptionRef, false)) === "retry") return "waiting";
  try {
    await keepLivePlan(deps, { gymId: plan.gymId, userId: null }, plan.timezone);
  } catch (err) {
    if (!(err instanceof OrgsError)) throw err;
    const passing = err.code === "keep_refused" && deps.now().getTime() - plan.openedAt.getTime() < REFUSED_FOR_MS;
    if (plan.asking || passing || err.code === "payments_unavailable" || err.code === "org_archived") return "waiting";
    deps.log.warn({ event: "billing.closed_plan_not_kept", gymId: plan.gymId, code: err.code }, "the plan of a business opened again could not carry on");
    await repo.carriedOn(deps.sql, plan.closureId);
    return "ends";
  }
  if (plan.asking) return "waiting";
  await repo.carriedOn(deps.sql, plan.closureId);
  return "carries_on";
}

/** What Open again does at the payment company; the worker's minute does it for every business still waiting. */
export async function carryOnPlans(deps: BillingDeps, only: { provider?: PayProvider; gymId?: string } = {}): Promise<("carries_on" | "ends" | "waiting")[]> {
  const done: ("carries_on" | "ends" | "waiting")[] = [];
  for (const plan of await repo.plansToCarryOn(deps.sql, { provider: only.provider ?? null, gymId: only.gymId ?? null, limit: 50 })) {
    done.push((await onItsOwn(deps, plan.gymId, () => carryOn(deps, plan))) ?? "waiting");
  }
  return done;
}
