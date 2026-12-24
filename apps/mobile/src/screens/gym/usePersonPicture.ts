import { createContext, useContext, useEffect, useState } from "react";
import { personPicturePath, type PersonPicture } from "@app/shared";
import { useSession } from "../../session/SessionProvider";
import { CopyContext } from "../ThisCopy";
import { pictureFile, pictureNow, watchPicture } from "./personPictures";

/** The business whose people a page draws: a person's picture is shown at a business, never by itself (44d). With none, every
 *  circle is letters. */
export const PicturesAt = createContext<string | null>(null);

/** What the server last said of one person's picture at the page's business: null for none to show, undefined before it has
 *  answered. `userId` null: nobody to ask about. */
export function usePersonPicture(userId: string | null): PersonPicture | null | undefined {
  const { session } = useSession();
  const gymId = useContext(PicturesAt);
  const [, changed] = useState(0);
  useEffect(() => {
    if (gymId === null || userId === null) return undefined;
    return watchPicture(session, gymId, userId, () => {
      changed((n) => n + 1);
    });
  }, [session, gymId, userId]);
  return gymId === null || userId === null ? null : pictureNow(gymId, userId);
}

/** A picture's file on this phone, from its address; null until it has come, or where it did not. */
export function usePictureFile(path: string | null, pictureId: string | null): string | null {
  const { session } = useSession();
  const apiUrl = useContext(CopyContext).extra?.apiUrl;
  const [held, setHeld] = useState<{ pictureId: string; uri: string } | null>(null);
  useEffect(() => {
    if (path === null || pictureId === null || apiUrl === undefined) return undefined;
    let live = true;
    pictureFile(`${apiUrl}${path}`, pictureId, session).then(
      (uri) => {
        if (live) setHeld({ pictureId, uri });
      },
      // Not here now: the letters stay, and it is asked again the next time a page shows it.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [apiUrl, path, pictureId, session]);
  // One picture is never drawn for another, nor one that has been taken away.
  return held !== null && held.pictureId === pictureId ? held.uri : null;
}

/** The file of one person's picture at the page's business, or null for their letters. */
export function usePersonPictureFile(userId: string | null): string | null {
  const gymId = useContext(PicturesAt);
  const picture = usePersonPicture(userId);
  const pictureId = picture?.pictureId ?? null;
  return usePictureFile(gymId === null || pictureId === null ? null : personPicturePath(gymId, pictureId), pictureId);
}
