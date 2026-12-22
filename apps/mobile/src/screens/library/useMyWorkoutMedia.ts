import type { PhoneLibrary } from "@app/shared";
import { useMemo } from "react";
import { questionPictureOf } from "../../camera/cameraExercises";
import { voiceFiles } from "../../library/store";
import { useKeepMedia } from "./ExerciseImage";

/** The own voice of every exercise in My Workout (ROADMAP Stage 5 53k), asked for as soon as it is added, on whichever part of
 *  the Workout tab that was: the coach names an exercise and says how to do it from a file on this phone, and a workout may be
 *  done with no internet. A saved workout opened is My Workout's too. Its camera question's picture with it (53m-i): asked for
 *  only as the workout opens, it was never there for the first question, and a member's first camera workout met 53l's box,
 *  not Kd's drawing (53m-i's walk). About 20 KB an exercise, of those about to be done alone. */
export function useMyWorkoutMedia(library: PhoneLibrary | null, list: readonly string[]): void {
  const files = useMemo(() => {
    const wanted = new Set(list);
    return (library?.exercises ?? []).flatMap((e) => {
      if (!wanted.has(e.id)) return [];
      const question = questionPictureOf(e);
      return question === null ? voiceFiles(e.voice) : [...voiceFiles(e.voice), question];
    });
  }, [library, list]);
  useKeepMedia(files);
}
