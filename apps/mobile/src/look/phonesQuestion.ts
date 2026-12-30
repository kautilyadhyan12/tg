import { useEffect, useState, type RefObject } from "react";
import type { PermissionResponse } from "expo-camera";

// The phone's own question about the camera, asked as the camera opens and not after a page of ours with a button to it (Kd,
// 2026-12-30; ROADMAP Stage 5 item 41n). Our page is for somebody who said no: what the camera is for, and the way back.

/** Asks once for each opening, where the phone may still be asked. True while its box is up, so nothing is drawn behind it.
 *  `askedThisOpening`: for a camera drawn more than once in one opening (again after each photo); whoever opens it holds it. */
export function usePhonesQuestion(permission: PermissionResponse | null, ask: () => Promise<PermissionResponse>, askedThisOpening?: RefObject<boolean>): boolean {
  const [box, setBox] = useState<"not_yet" | "up" | "answered">(() => (askedThisOpening?.current === true ? "answered" : "not_yet"));
  const mayAsk = permission !== null && !permission.granted && permission.canAskAgain;
  useEffect(() => {
    if (!mayAsk || box !== "not_yet") return;
    if (askedThisOpening !== undefined) askedThisOpening.current = true;
    setBox("up");
    void ask()
      .catch(() => undefined)
      .finally(() => {
        setBox("answered");
      });
  }, [mayAsk, box, ask, askedThisOpening]);
  return box === "up" || (box === "not_yet" && mayAsk);
}
