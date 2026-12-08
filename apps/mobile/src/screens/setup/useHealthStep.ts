import { useCallback, useEffect, useRef, useState } from "react";
import {
  CURRENT_DISCLAIMER_VERSION,
  consentListResponseSchema,
  consentRecordResponseSchema,
  type ConsentListResponse,
  deriveHealthFlags,
  healthScreeningResponseSchema,
  type HealthScreening,
  type PutHealthScreeningRequest,
} from "@app/shared";
import { appVersion } from "../../appExtra";
import { useSession } from "../../session/SessionProvider";

// Setup's health screen (ROADMAP Stage 5 item 14b): the one health question on its own route
// (GET and PUT /v1/users/me/health-screening), and the tick beside its note, kept in the consent
// log (POST /v1/users/me/consents); the plan screen's tick beside its own note too (14c). The browser's own rules (`useHealthScreening`,
// `useDisclaimerTap`): an answer shows at once and the server's reply replaces it; a save that
// fails puts back what the server holds, so the screen never keeps an answer it refused.

export const HEALTH_PATH = "/v1/users/me/health-screening";
export const CONSENTS_PATH = "/v1/users/me/consents";
export const NOTE_VERSION = CURRENT_DISCLAIMER_VERSION.health_step;
export const PLAN_NOTE_VERSION = CURRENT_DISCLAIMER_VERSION.plan_screen;
export const ANSWER_FAILED = "Couldn’t save that answer. Check your connection and try again.";
export const TICK_FAILED = "Couldn’t record that just now. Please try again.";

type Status = "loading" | "ready" | "failed";

type Tick = Pick<ConsentListResponse["consents"][number], "purpose" | "wordingVersion" | "recordedAt">;

/** Whether the log holds a tick on these words made in this round of setup (14f): `since` is when the round began, null
 *  while no answer is kept (none counts: a tick before it belongs to an earlier round, cleared by Start setup again), and
 *  undefined from a server that does not say (every tick counts, as before). */
export function tickedSince(log: readonly Tick[], purpose: string, version: string, since: string | null | undefined): boolean {
  if (since === null) return false;
  const from = since === undefined ? null : Date.parse(since);
  return log.some((c) => c.purpose === purpose && c.wordingVersion === version && (from === null || Date.parse(c.recordedAt) >= from));
}

interface State {
  status: Status;
  /** The answer as it stood when setup opened: where the person lands. */
  first: HealthScreening | null;
  screening: HealthScreening | null;
  saving: boolean;
  /** The consent log as it loaded: the ticks are read from it against the round's start. A log that does not load is empty,
   *  which only asks for the ticks again. */
  log: readonly Tick[];
  /** Ticked here, on today's words: the server took it. */
  tickedHere: boolean;
  /** Yes tapped and "Check first" not yet picked: nothing is saved, and the question is not answered. */
  pendingYes: boolean;
  ticking: boolean;
  planTickedHere: boolean;
  planTicking: boolean;
  problem: string | null;
}

/** `since`: when this round of setup began (the setup answers' `startedAt`). */
export function useHealthStep(since: string | null | undefined) {
  const { session } = useSession();
  const [state, setState] = useState<State>({
    status: "loading",
    first: null,
    screening: null,
    saving: false,
    log: [],
    tickedHere: false,
    pendingYes: false,
    ticking: false,
    planTickedHere: false,
    planTicking: false,
    problem: null,
  });
  // What the SERVER last said, which a failed save falls back to.
  const stored = useRef<HealthScreening | null>(null);

  const load = useCallback(async () => {
    const [health, log] = await Promise.all([
      session.signedIn({ method: "GET", path: HEALTH_PATH }, healthScreeningResponseSchema),
      session.signedIn({ method: "GET", path: CONSENTS_PATH }, consentListResponseSchema),
    ]);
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
      log: log.kind === "ok" ? log.data.consents : s.log,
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

  /** The tick beside the health note, kept in the log the moment it is made. */
  const tick = useCallback(async () => {
    setState((s) => ({ ...s, ticking: true, problem: null }));
    const reply = await session.signedIn(
      { method: "POST", path: CONSENTS_PATH, body: { purpose: "health_step", wordingVersion: NOTE_VERSION, appVersion: appVersion() } },
      consentRecordResponseSchema,
    );
    setState((s) => ({ ...s, ticking: false, tickedHere: s.tickedHere || reply.kind === "ok", problem: reply.kind === "ok" ? null : TICK_FAILED }));
  }, [session]);

  /** The tick beside the plan's note, the same way. */
  const tickPlan = useCallback(async () => {
    setState((s) => ({ ...s, planTicking: true, problem: null }));
    const reply = await session.signedIn(
      { method: "POST", path: CONSENTS_PATH, body: { purpose: "plan_screen", wordingVersion: PLAN_NOTE_VERSION, appVersion: appVersion() } },
      consentRecordResponseSchema,
    );
    setState((s) => ({
      ...s,
      planTicking: false,
      planTickedHere: s.planTickedHere || reply.kind === "ok",
      problem: reply.kind === "ok" ? null : TICK_FAILED,
    }));
  }, [session]);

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

  const { log, tickedHere, planTickedHere, ...rest } = state;
  /** The tick beside the health note, on today's words, made in this round of setup. */
  const ticked = tickedHere || tickedSince(log, "health_step", NOTE_VERSION, since);
  return {
    ...rest,
    ticked,
    /** The tick as the log had it when setup opened: where the person lands, so a tick never moves them on. Null until loaded. */
    firstTicked: state.status === "ready" ? tickedSince(log, "health_step", NOTE_VERSION, since) : null,
    /** The tick beside the plan's note, the same way. */
    planTicked: planTickedHere || tickedSince(log, "plan_screen", PLAN_NOTE_VERSION, since),
    answer,
    tick,
    tickPlan,
    retry,
    openYes,
    forget,
  };
}

export type HealthStep = ReturnType<typeof useHealthStep>;
