import type { PhoneLibrary } from "@app/shared";
import { useMemo } from "react";
import { voiceFiles } from "../../library/store";
import { useKeepMedia } from "./ExerciseImage";

/** The own voice of every exercise in My Workout (ROADMAP Stage 5 53k), asked for as soon as it is added, on whichever part of
 *  the Workout tab that was: the coach names an exercise and says how to do it from a file on this phone, and a workout may be
 *  done with no internet. A saved workout opened is My Workout's too. */
export function useMyWorkoutVoices(library: PhoneLibrary | null, list: readonly string[]): void {
  const files = useMemo(() => {
    const wanted = new Set(list);
    return (library?.exercises ?? []).flatMap((e) => (wanted.has(e.id) ? voiceFiles(e.voice) : []));
  }, [library, list]);
  useKeepMedia(files);
}
