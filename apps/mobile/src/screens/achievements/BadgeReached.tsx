import { useEffect, useState } from "react";
import type { BadgeList } from "@app/shared";
import { Sheet } from "../../look/Sheet";
import { useSession } from "../../session/SessionProvider";
import type { Read } from "../dashboard/useRead";
import { badgeMoment, type BadgeMoment } from "./achievementsRules";
import { MomentBox, momentTitle } from "./BadgeBoxes";
import { badgesSeen, noteBadgesSeen } from "./badgesSeen";

/** A badge reached since the person last looked, shown once over Achievements (45b, Kd's drawing). It is kept as shown once
 *  its window is up, so one the phone never put up is told next time (round one, H3). `free`: the shelves are on the screen,
 *  the page slid in, and every other window over them has left. A piece of its own, so that a change of tab draws no medal
 *  again. */
export function BadgeReached({ read, free }: { read: Read<BadgeList>; free: boolean }) {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const list = read.kind === "ok" ? read.data : null;
  const [told, setTold] = useState<{ moment: BadgeMoment; seen: string | null } | null>(null);
  // Its own window is still leaving: a badge that came meanwhile waits for it as for any other.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!free || leaving || list === null || me === null || told !== null) return;
    const { moment, seen } = badgeMoment(list.badges, badgesSeen(me), new Date(list.asOf));
    if (moment !== null) setTold({ moment, seen });
    else if (seen !== null) noteBadgesSeen(me, seen);
  }, [free, leaving, list, me, told]);
  const shown = () => {
    if (me !== null && told !== null && told.seen !== null) noteBadgesSeen(me, told.seen);
  };
  const done = () => {
    shown();
    setLeaving(true);
    setTold(null);
  };
  return (
    <Sheet open={told !== null} bare title={told === null ? "" : momentTitle(told.moment)} onClose={done} onShow={shown} onGone={() => { setLeaving(false); }}>
      {told === null ? null : <MomentBox m={told.moment} onDone={done} />}
    </Sheet>
  );
}
