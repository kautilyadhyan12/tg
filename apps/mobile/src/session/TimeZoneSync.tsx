import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { userProfileResponseSchema } from "@app/shared";
import { phoneTimeZone, zoneToSave } from "./phoneTimeZone";
import { useSession } from "./SessionProvider";

export { phoneTimeZone };

/** Whether the server keys this person's days by the zone the phone is in now: "waiting" while it is asked or told,
 *  "failed" when it could not be reached. A zone the server does not know, which it answers by keeping the old one, is
 *  "kept": its days are the best there are, as on every other page. */
export type ZoneKept = "waiting" | "kept" | "failed";
interface Zone { saved: number; kept: ZoneKept; check: () => void }

const ZoneContext = createContext<Zone>({ saved: 0, kept: "waiting", check: () => undefined });

/** How many times this person's zone was saved since the app opened: a page keyed by day reads again
 *  when it moves. */
export const useZoneSaved = () => useContext(ZoneContext).saved;
export const useZone = () => useContext(ZoneContext);

/** The server keys a person's days in their own time zone, and keeps UTC until told one: a workout at
 *  5 in the morning in India is the day before in UTC. Once signed in, the phone tells it its own, as
 *  the browser does, and again whenever the app comes back to the front in another zone (43a: after a
 *  flight, another day's workout read as today's). */
export function TimeZoneSync({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [saved, setSaved] = useState(0);
  const [kept, setKept] = useState<ZoneKept>("waiting");

  const checker = useMemo(() => {
    const run: { live: boolean; away: boolean; account: string | null | undefined; refused: string | null } = { live: false, away: false, account: undefined, refused: null };
    // `live` is asked again after each wait: left by a sign-out or another person meanwhile, the answer is nobody's.
    const live = () => run.live;
    const tell = async (): Promise<ZoneKept> => {
      if (run.account === undefined) {
        const profile = await session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema);
        if (!live() || profile.kind !== "ok") return "failed";
        run.account = profile.data.user.timezone;
      }
      const zone = zoneToSave(run.account, phoneTimeZone());
      if (zone === null || zone === run.refused) return "kept";
      const changed = await session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { timezone: zone } }, userProfileResponseSchema);
      if (!live()) return "failed";
      if (changed.kind === "ok") {
        // What the server kept, not what it was asked: a zone it does not know leaves the account as it was.
        run.account = changed.data.user.timezone;
        if (zoneToSave(run.account, zone) === null) setSaved((n) => n + 1);
        else run.refused = zone;
        return "kept";
      }
      if (changed.kind === "refused" && changed.status === 400) {
        run.refused = zone;
        return "kept";
      }
      return "failed";
    };
    const check = () => {
      if (!live() || run.away) return;
      const zone = run.account === undefined ? undefined : zoneToSave(run.account, phoneTimeZone());
      if (zone === null || (zone !== undefined && zone === run.refused)) {
        setKept("kept");
        return;
      }
      run.away = true;
      setKept("waiting");
      void tell().then((now) => {
        run.away = false;
        if (live()) setKept(now);
      });
    };
    return { run, check };
  }, [session]);

  useEffect(() => {
    checker.run.live = true;
    checker.check();
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") checker.check();
    });
    return () => {
      checker.run.live = false;
      heard.remove();
    };
  }, [checker]);

  const zone = useMemo(() => ({ saved, kept, check: checker.check }), [saved, kept, checker]);
  return <ZoneContext.Provider value={zone}>{children}</ZoneContext.Provider>;
}
