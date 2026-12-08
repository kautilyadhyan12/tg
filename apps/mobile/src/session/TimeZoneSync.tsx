import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { userProfileResponseSchema } from "@app/shared";
import { phoneTimeZone, zoneToSave } from "./phoneTimeZone";
import { useSession } from "./SessionProvider";

export { phoneTimeZone };

const ZoneSaved = createContext(0);

/** How many times this person's zone was saved since the app opened: a page keyed by day reads again
 *  when it moves. */
export const useZoneSaved = () => useContext(ZoneSaved);

/** The server keys a person's days in their own time zone, and keeps UTC until told one: a workout at
 *  5 in the morning in India is the day before in UTC. Once signed in, the phone tells it its own, as
 *  the browser does. */
export function TimeZoneSync({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    // Left by a sign-out or another person while a reply was away: its answer is nobody's.
    const run = { live: true };
    const live = () => run.live;
    void (async () => {
      const profile = await session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema);
      if (!live() || profile.kind !== "ok") return;
      const zone = zoneToSave(profile.data.user.timezone, phoneTimeZone());
      if (zone === null) return;
      const changed = await session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { timezone: zone } }, userProfileResponseSchema);
      if (live() && changed.kind === "ok") setSaved((n) => n + 1);
    })();
    return () => {
      run.live = false;
    };
  }, [session]);

  return <ZoneSaved.Provider value={saved}>{children}</ZoneSaved.Provider>;
}
