import { useEffect, useState } from "react";
import type { BadgeList } from "@app/shared";
import { Sheet } from "../../look/Sheet";
import { useSession } from "../../session/SessionProvider";
import type { Read } from "../dashboard/useRead";
import { badgeMoment, type BadgeMoment } from "./achievementsRules";
import { MomentBox, momentTitle } from "./BadgeBoxes";
import { badgesSeen, noteBadgesSeen } from "./badgesSeen";

/** A badge reached since the person last looked, shown once over Achievements (45b, Kd's drawing): noted as shown the moment
 *  it is put on the screen. `free`: the shelves are on the screen, the page slid in, and no other box is open over them. A
 *  piece of its own, so that a change of tab draws no medal again. */
export function BadgeReached({ read, free }: { read: Read<BadgeList>; free: boolean }) {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const badges = read.kind === "ok" ? read.data.badges : null;
  const [moment, setMoment] = useState<BadgeMoment | null>(null);
  useEffect(() => {
    if (!free || badges === null || me === null || moment !== null) return;
    const found = badgeMoment(badges, badgesSeen(me), new Date());
    if (found.seen !== null) noteBadgesSeen(me, found.seen);
    if (found.moment !== null) setMoment(found.moment);
  }, [free, badges, me, moment]);
  const done = () => {
    setMoment(null);
  };
  return (
    <Sheet open={moment !== null} bare title={moment === null ? "" : momentTitle(moment)} onClose={done}>
      {moment === null ? null : <MomentBox m={moment} onDone={done} />}
    </Sheet>
  );
}
