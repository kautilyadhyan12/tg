// A run's elevation gain on its summary (ROADMAP Stage 5 item 37b-ii). The heights are the server's
// (its height map, apps/api/src/modules/geo/heights.adapter.ts), so the summary asks it with the very
// points Save will send; the server keeps nothing of the ask. While it is asked, "Working out…"; with no number, "--".
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runClimbResponseSchema, type RunClimbRequest, type Units } from "@app/shared";
import type { Session } from "../../session/session";

/** While a piece of the map is still coming, or there is no signal, the summary asks again this often
 *  (CLAUDE.md §4: every 30 seconds while waiting, for at most 15 minutes). */
export const CLIMB_ASK_AGAIN_MS = 30_000;
export const CLIMB_ASK_FOR_MS = 15 * 60_000;

/** `hills`: the line behind the pace chart (37c-iii), at the pace line's places. `later`: asked for CLIMB_ASK_FOR_MS
 *  with no number, and asked again when the app next comes back to the front. */
export type ClimbShown = { kind: "asking" } | { kind: "done"; m: number; hills: readonly number[] } | { kind: "none" } | { kind: "later" };

const FEET_PER_METRE = 1 / 0.3048;

/** "28 m", or "92 ft" for a person who runs in miles; "Working out…" while it is asked (the second running hunt, F3);
 *  "--" with no number. */
export function climbWords(climb: ClimbShown, units: Units): string {
  if (climb.kind === "asking") return "Working out…";
  if (climb.kind !== "done") return "--";
  return units === "imperial" ? `${String(Math.round(climb.m * FEET_PER_METRE))} ft` : `${String(climb.m)} m`;
}

/** The run's climb, as the server works it out from `ask`; asked again while it is not known yet. The run's points can
 *  still change after Finish (points Android hands over late, 37g's `takeLate`), and then it is asked afresh with them,
 *  as Save sends them (the second running hunt, F2); given up on, it is asked once more each time the app comes back to
 *  the front (F3). */
export function useRunClimb(session: Session | null, ask: RunClimbRequest): ClimbShown {
  const [climb, setClimb] = useState<ClimbShown>({ kind: "asking" });
  const asked = useRef(ask);
  useEffect(() => {
    asked.current = ask;
  });
  // What the server is asked about: the run's points, pauses, still stretches and length.
  const run = `${String(ask.points.length)}:${String(ask.pauses.length)}:${String(ask.still?.length ?? 0)}:${String(ask.elapsedMs)}`;
  // The run an answer that holds was given for: not asked again for it.
  const answeredFor = useRef<string | null>(null);
  const [fronts, setFronts] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setFronts((n) => n + 1);
    });
    return () => {
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (session === null || answeredFor.current === run) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    setClimb({ kind: "asking" });
    const again = () => {
      if (Date.now() - startedAt + CLIMB_ASK_AGAIN_MS > CLIMB_ASK_FOR_MS) {
        setClimb({ kind: "later" });
        return;
      }
      timer = setTimeout(() => void once(), CLIMB_ASK_AGAIN_MS);
    };
    const once = async () => {
      const answer = await session.signedIn({ method: "POST", path: "/v1/geo/runs/climb", body: asked.current, waitMs: 60_000 }, runClimbResponseSchema);
      if (stopped) return;
      if (answer.kind === "ok") {
        if (answer.data.climb.state === "waiting") {
          again();
          return;
        }
        answeredFor.current = run;
        setClimb(answer.data.climb.state === "done" ? { kind: "done", m: answer.data.climb.m, hills: answer.data.climb.hills } : { kind: "none" });
        return;
      }
      // A lost connection, a sign-in being renewed, too many at once, or a fault of the server's: again.
      if (answer.kind === "no_answer" || answer.status === 401 || answer.status === 429 || answer.status >= 500) again();
      else {
        answeredFor.current = run;
        setClimb({ kind: "none" });
      }
    };
    void once();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [session, run, fronts]);
  return climb;
}
