import { File, Paths } from "expo-file-system";
import { isForgotten } from "../../session/personFiles";

// The newest badge day this phone has shown a person in "Badge upgraded" (45b), so each is shown once. The file names the
// person, so deleting their account removes it with their other files (`forgetPersonFiles`).

const fileFor = (userId: string) => new File(Paths.document, `badges-seen-${userId}.txt`);
/** Kept in this run of the app too, so that a phone that cannot write never shows the same badge again and again. */
const here = new Map<string, string>();

export function badgesSeen(userId: string): string | null {
  const held = here.get(userId);
  if (held !== undefined) return held;
  try {
    const file = fileFor(userId);
    const kept = file.exists ? file.textSync().trim() : "";
    return Number.isFinite(Date.parse(kept)) ? kept : null;
  } catch {
    return null;
  }
}

export function noteBadgesSeen(userId: string, seen: string): void {
  if (isForgotten(userId) || badgesSeen(userId) === seen) return;
  here.set(userId, seen);
  try {
    const file = fileFor(userId);
    if (!file.exists) file.create();
    file.write(seen);
  } catch {
    // Kept for this run of the app alone.
  }
}

/** For the tests: as the app starting again. */
export function forgetBadgesHere(): void {
  here.clear();
}
