import type { Say } from "@app/movement";
import { loadTryClips } from "./tryClips";
import { clipOf, type Clip } from "./voice";

// Every exercise's how-to, for Try the camera in a folder's copy (ROADMAP Stage 5 53k). In the app a member uses, an exercise's
// voice is downloaded with it, and only the Library's exercises can be; most exercises whose camera work is done are not in it
// yet, and their how-to is heard in Try the camera alone.

let clips: Readonly<Record<string, readonly number[]>> | null = null;

/** Reads the clips in, before the first set is set up; only a folder's copy has any. */
export function loadTryHowTos(): void {
  void loadTryClips().then(
    (made) => {
      clips = made;
    },
    () => undefined,
  );
}

/** The clip of what the camera's coach says in Try the camera, an exercise's how-to among them. */
export function tryClipOf(say: Say, built = clips): Clip | null {
  const clip = clipOf(say);
  if (clip === null || say.kind !== "how to") return clip;
  const from = built?.[clip.id]?.[clip.index];
  return from === undefined ? null : { ...clip, from };
}
