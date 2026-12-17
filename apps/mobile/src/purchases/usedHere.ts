// Whether a person has opened KWAZO Pro on this phone (ROADMAP Stage 5 21e-ii). RevenueCat is started only for them:
// at the page, and then at each start of the app, so a payment Google finishes later (paid in cash, or by a bank) is
// completed and confirmed while the app runs. Somebody who never opened it is never named to RevenueCat by this phone.
// The note names the person, so deleting their account removes it with their other files (`forgetPersonFiles`).
import { File, Paths } from "expo-file-system";

const noteFor = (userId: string) => new File(Paths.document, `store-used-${userId}`);

export function noteUsedHere(userId: string): void {
  try {
    const note = noteFor(userId);
    if (!note.exists) note.create();
  } catch {
    // Started again at the page next time; never a reason to take the app down.
  }
}

export function usedHere(userId: string): boolean {
  try {
    return noteFor(userId).exists;
  } catch {
    return false;
  }
}
