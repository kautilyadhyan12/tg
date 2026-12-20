import { useCallback, useEffect, useRef, useState } from "react";
import {
  deriveHealthFlags,
  healthScreeningResponseSchema,
  type HealthScreening,
  type PutHealthScreeningRequest,
} from "@app/shared";
import { useSession } from "../../session/SessionProvider";

// Setup's health screen (ROADMAP Stage 5 item 14b): the one health question on its own route
// (GET and PUT /v1/users/me/health-screening). Its note and the plan's are plain words since 43b: Agree and continue on
// Before you start agrees to both (Kd, 2026-12-20). The browser's own rules (`useHealthScreening`): an answer shows at once and the server's reply replaces it; a save that
// fails puts back what the server holds, so the screen never keeps an answer it refused.

export const HEALTH_PATH = "/v1/users/me/health-screening";
export const ANSWER_FAILED = "Couldn’t save that answer. Check your connection and try again.";

type Status = "loading" | "ready" | "failed";

interface State {
  status: Status;
  /** The answer as it stood when setup opened: where the person lands. */
  first: HealthScreening | null;
  screening: HealthScreening | null;
  saving: boolean;
  /** Yes tapped and "Check first" not yet picked: nothing is saved, and the question is not answered. */
  pendingYes: boolean;
  problem: string | null;
}

export function useHealthStep() {
  const { session } = useSession();
  const [state, setState] = useState<State>({
    status: "loading",
    first: null,
    screening: null,
    saving: false,
    pendingYes: false,
    problem: null,
  });
  // What the SERVER last said, which a failed save falls back to.
  const stored = useRef<HealthScreening | null>(null);

  const load = useCallback(async () => {
    const health = await session.signedIn({ method: "GET", path: HEALTH_PATH }, healthScreeningResponseSchema);
    if (health.kind !== "ok") {
      setState((s) => ({ ...s, status: "failed" }));
      return;
    }
    const { healthScreening } = health.data;
    stored.current = healthScreening;
    setState((s) => ({
      ...s,
      status: "ready",
      first: s.first ?? healthScreening,
      screening: healthScreening,
    }));
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: "loading" }));
    void load();
  }, [load]);

  /** One answer, the whole screening. True when the server stored it. */
  const answer = useCallback(
    async (body: PutHealthScreeningRequest): Promise<boolean> => {
      const checkFirst = body.checkFirst ?? null;
      setState((s) => ({
        ...s,
        saving: true,
        pendingYes: false,
        problem: null,
        screening: {
          answered: true,
          hasCondition: body.hasCondition,
          checkFirst,
          ...deriveHealthFlags({ hasCondition: body.hasCondition, checkFirst }),
          updatedAt: null,
        },
      }));
      const reply = await session.signedIn({ method: "PUT", path: HEALTH_PATH, body }, healthScreeningResponseSchema);
      if (reply.kind === "ok") {
        stored.current = reply.data.healthScreening;
        setState((s) => ({ ...s, saving: false, screening: reply.data.healthScreening }));
        return true;
      }
      setState((s) => ({ ...s, saving: false, screening: stored.current, problem: ANSWER_FAILED }));
      return false;
    },
    [session],
  );

  /** Yes tapped over a stored No opens the two "Check first" answers; No or a save closes them. */
  const openYes = useCallback((open: boolean) => {
    setState((s) => ({ ...s, pendingYes: open }));
  }, []);

  /** A finish refused over the health question: the server holds no answer, whatever this
   *  screen believed (a reset on another device), so the stale one goes with the refusal. */
  const forget = useCallback(() => {
    const none: HealthScreening = { answered: false, hasCondition: null, checkFirst: null, safeMode: false, noCalorieCut: false, updatedAt: null };
    stored.current = none;
    setState((s) => ({ ...s, screening: none, pendingYes: false }));
  }, []);

  return {
    ...state,
    answer,
    retry,
    openYes,
    forget,
  };
}

export type HealthStep = ReturnType<typeof useHealthStep>;
