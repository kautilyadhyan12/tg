import { Directory, File, Paths } from "expo-file-system";
import type { PhotoSignIn } from "./photoFiles";

// A business's logo on this phone (44a). It is read with the person's sign-in and kept in the app's own cache under its id:
// a new logo has a new id, so one kept is never out of date, and a phone with no signal still shows it. React Native's own
// picture sends no headers on Android, so it is downloaded and shown from the file, as Updates' photos are. All of them go
// when nobody is signed in: which businesses somebody belongs to is theirs.

const folder = () => new Directory(Paths.cache, "place-logos");

const asked = new Map<string, Promise<string>>();

/** Forgets every logo: nobody is signed in. One that cannot be emptied now is tried again at the next of those. */
export function forgetPlaceLogos(): void {
  asked.clear();
  try {
    const here = folder();
    if (here.exists) here.delete();
  } catch {
    // Never a reason to take the app down.
  }
}

async function read(url: string, logoId: string, signIn: PhotoSignIn): Promise<string> {
  const here = folder();
  const kept = new File(here, logoId);
  if (kept.exists) return kept.uri;
  await signIn.refreshIfDue();
  const token = signIn.accessToken();
  if (token === null) throw new Error("Nobody is signed in.");
  here.create({ intermediates: true, idempotent: true });
  // Under a name of its own until it is whole: a download cut short is never taken for the logo.
  const coming = new File(here, `${logoId}.part`);
  await File.downloadFileAsync(url, coming, { headers: { authorization: `Bearer ${token}` }, idempotent: true });
  await coming.move(kept, { overwrite: true });
  return new File(here, logoId).uri;
}

/** The logo's file on this phone: one download for each logo, whoever asks; refused where it did not come, and asked again
 *  the next time a page shows it. */
export function placeLogo(url: string, logoId: string, signIn: PhotoSignIn): Promise<string> {
  const had = asked.get(logoId);
  if (had !== undefined) return had;
  const next = read(url, logoId, signIn);
  asked.set(logoId, next);
  next.catch(() => {
    if (asked.get(logoId) === next) asked.delete(logoId);
  });
  return next;
}
