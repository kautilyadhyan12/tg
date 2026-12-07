import { deviceKeySchema } from "@app/shared";
import type { KeyStore } from "./session";

/** The phone's own key (ROADMAP Stage 5 item 12f): 32 random bytes written in hex, made the first time it is asked for
 *  and kept in the phone's key store through every sign-out, so that signing in here again is not taken for a new phone
 *  and emailed as one. The server keeps only its SHA-256. Null when the key store cannot keep it: the sign-in goes on
 *  without it, and is emailed as a phone that sends none. A key store that cannot be read is never written over, so a
 *  key kept there is not lost to a passing fault. One key is made at a time: two asks at once wait for the same one. */
export function deviceKeyFrom(store: KeyStore, randomBytes: (count: number) => Promise<Uint8Array>): () => Promise<string | null> {
  let known: string | null = null;
  let asking: Promise<string | null> | null = null;

  const readOrMake = async (): Promise<string | null> => {
    let kept: string | null;
    try {
      kept = await store.read();
    } catch {
      return null;
    }
    if (kept !== null && deviceKeySchema.safeParse(kept).success) return kept;
    try {
      const bytes = await randomBytes(32);
      if (bytes.length !== 32) return null;
      const made = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      await store.write(made);
      return made;
    } catch {
      return null;
    }
  };

  return () => {
    if (known !== null) return Promise.resolve(known);
    asking ??= readOrMake().then((key) => {
      known = key;
      asking = null;
      return key;
    });
    return asking;
  };
}
