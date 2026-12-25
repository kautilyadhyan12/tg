// Whether a person has opened KWAZO Pro on this phone (ROADMAP Stage 5 21e-ii). RevenueCat is started only for them:
// at the page, and then at each start of the app, so a payment Google finishes later (paid in cash, or by a bank) is
// completed and confirmed while the app runs. Somebody who never opened it is never named to RevenueCat by this phone.
// The note names the person, so deleting their account removes it with their other files (`forgetPersonFiles`). It holds
// their store id (21e-v), so that the app starting with no signal still finishes a payment.
import { storeIdSchema } from "@app/shared";
import { File, Paths } from "expo-file-system";

const noteFor = (userId: string) => new File(Paths.document, `store-used-${userId}`);

export function noteUsedHere(userId: string, storeId: string): void {
  try {
    if (storeIdNoted(userId) === storeId) return;
    const note = noteFor(userId);
    if (!note.exists) note.create();
    note.write(storeId);
  } catch {
    // Started again at the page next time; never a reason to take the app down.
  }
}

/** Their store id as this phone keeps it; null where it keeps none (a note from before 21e-v holds nothing). */
export function storeIdNoted(userId: string): string | null {
  try {
    const note = noteFor(userId);
    return note.exists ? (storeIdSchema.safeParse(note.textSync()).data ?? null) : null;
  } catch {
    return null;
  }
}

export function usedHere(userId: string): boolean {
  try {
    return noteFor(userId).exists;
  } catch {
    return false;
  }
}
