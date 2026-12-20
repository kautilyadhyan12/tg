// Whose run plan (ROADMAP Stage 5 items 37d-iii-b and 37w; spec Part 6 §16.6): the app's plan, each gym's the
// person is a member of, or their own week, kept on the server, so the Dashboard, the Running page and a
// second phone show the same one.
import { useCallback, useEffect, useRef, useState } from "react";
import { RUN_PLAN_SHOWS_GYMS, runPlanResponseSchema, type MyGymRunPlan, type PlanDay, type RunChoice, type RunPlanResponse } from "@app/shared";
import { ChoiceSwitch } from "../../look/ChoiceSwitch";
import { useSession } from "../../session/SessionProvider";
import { useRead } from "../dashboard/useRead";
import type { PlanRead } from "./RunPlanBox";

// gyms=1: this app shows a gym's run plan, so a plan the server shows it is kept as reached the member (37w).
const RUN_PLAN_READ = `/v1/geo/run-plan${RUN_PLAN_SHOWS_GYMS}`;
export const RUN_CHOICE_PATH = `/v1/geo/run-plan/choice${RUN_PLAN_SHOWS_GYMS}`;
export const OWN_PLAN_PATH = `/v1/geo/run-plan/own${RUN_PLAN_SHOWS_GYMS}`;
const NO_CONNECTION = "No connection. Try again.";

/** A pick as shown: a gym's names the gym. */
export type RunShown = { choice: RunChoice; gymId: null } | { choice: "gym"; gymId: string };
/** The pick the server shows: a gym's where it names one, else Suggested or My plan. */
export const runShownOf = (data: Pick<RunPlanResponse, "choice" | "gymChoice">): RunShown =>
  data.gymChoice !== null ? { choice: "gym", gymId: data.gymChoice } : { choice: data.choice, gymId: null };
const same = (a: RunShown, b: RunShown): boolean => a.choice === b.choice && a.gymId === b.gymId;

/** The days of the app's plan or the person's own week, whichever is picked; null for a gym's, whose days are
 *  its own (`shownGym`). */
export function shownDays(data: RunPlanResponse, shown: RunShown = runShownOf(data)): PlanDay[] | null {
  if (shown.choice === "gym") return null;
  if (shown.choice === "mine") return data.own?.days ?? null;
  return data.plan !== null && data.plan.kind !== "none" ? data.plan.days : null;
}

/** The gym picked, with its plan for the person (or none); null where the pick is not a gym's. */
export const shownGym = (data: RunPlanResponse, shown: RunShown): MyGymRunPlan | null =>
  shown.choice === "gym" ? (data.gyms.find((g) => g.gymId === shown.gymId) ?? null) : null;

export const isSafeMode = (data: RunPlanResponse): boolean => data.plan?.kind === "none" && data.plan.why === "safe_mode";

/** The run plan read, and a reply the person's own change brought shown until a read begun after it lands. */
export function useRunPlan(fresh: number): { read: PlanRead; took: (data: RunPlanResponse) => void } {
  const { read, again, begun, shownFrom } = useRead(RUN_PLAN_READ, runPlanResponseSchema, fresh);
  const [answered, setAnswered] = useState<{ data: RunPlanResponse; after: number } | null>(null);
  useEffect(() => {
    if (answered !== null && shownFrom > answered.after) setAnswered(null);
  }, [answered, shownFrom]);
  const took = useCallback((data: RunPlanResponse) => { setAnswered({ data, after: begun() }); }, [begun]);
  const data = answered?.data ?? (read.kind === "ok" ? read.data : null);
  return { read: data !== null ? { kind: "ok", data } : read.kind === "failed" ? { kind: "failed", again } : { kind: "loading" }, took };
}

/** The pick shown: the one being sent, then the server's. A pick that gets no answer goes back, and says so. */
export function useRunChoice(read: PlanRead, took: (data: RunPlanResponse) => void) {
  const { session } = useSession();
  const [sending, setSending] = useState<RunShown | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const away = useRef(false);
  const fromRead = read.kind === "ok" ? runShownOf(read.data) : null;
  const shown = sending ?? fromRead;
  const pick = useCallback(
    async (next: RunShown) => {
      if (away.current || (shown !== null && same(next, shown))) return;
      away.current = true;
      setSending(next);
      setTrouble(null);
      const body = next.choice === "gym" ? { choice: "gym", gymId: next.gymId } : { choice: next.choice };
      const answer = await session.signedIn({ method: "PUT", path: RUN_CHOICE_PATH, body }, runPlanResponseSchema);
      away.current = false;
      setSending(null);
      if (answer.kind === "ok") {
        took(answer.data);
        return;
      }
      setTrouble(answer.kind === "no_answer" || answer.message === "" ? NO_CONNECTION : answer.message);
    },
    [session, shown, took],
  );
  return { shown, pick, trouble };
}

/** Suggested, each gym the person is a member of, by its name, and My plan, as Food's switch has them. */
export function RunChoiceRow({ shown, pick, trouble, gyms }: {
  shown: RunShown;
  pick: (c: RunShown) => Promise<void>;
  trouble: string | null;
  gyms: readonly Pick<MyGymRunPlan, "gymId" | "name">[];
}) {
  const choices: { key: string; label: string; to: RunShown }[] = [
    { key: "suggested", label: "Suggested", to: { choice: "suggested", gymId: null } },
    ...gyms.map((g) => ({ key: g.gymId, label: g.name, to: { choice: "gym" as const, gymId: g.gymId } })),
    { key: "mine", label: "My plan", to: { choice: "mine", gymId: null } },
  ];
  return <ChoiceSwitch said="Whose run plan" trouble={trouble} choices={choices.map((c) => ({ key: c.key, label: c.label, place: c.to.choice === "gym", on: same(shown, c.to), onPress: () => { void pick(c.to); } }))} />;
}
