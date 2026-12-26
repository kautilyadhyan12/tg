// Which photo asked for goes on the card (ROADMAP Stage 5 39e, the integrity pass's H1). The phone closes its photo list
// first and hands the photo over after, seconds later for one kept in iCloud, so a photo can arrive once the page has
// closed, or once another was chosen since. Each ask has its number, in the order they were made: a photo goes on the card
// only when nothing asked for later is on it already, and never on another opening of the page. Pure.
export interface PhotoAsks {
  /** A new ask's number. */
  begin: () => number;
  /** The card says a photo is being added until this ask ends. */
  wait: (ask: number) => void;
  end: (ask: number) => void;
  /** The person gave it up (the camera closed): its photo never lands, however late it comes. */
  drop: (ask: number) => void;
  /** Its answer may still be used: nothing asked for later is on the card, and the page is the one it was asked on. */
  counts: (ask: number) => boolean;
  /** Its photo goes on the card now: false when it no longer counts. */
  lands: (ask: number) => boolean;
  /** One that still counts is on its way. */
  waiting: () => boolean;
  /** The page closed or opened: nothing asked before counts. */
  forgetAll: () => void;
}

export function photoAsks(): PhotoAsks {
  let last = 0;
  let landed = 0;
  const onTheWay = new Set<number>();
  const dropped = new Set<number>();
  const counts = (ask: number) => ask > landed && !dropped.has(ask);
  return {
    begin: () => {
      last += 1;
      return last;
    },
    wait: (ask) => {
      onTheWay.add(ask);
    },
    end: (ask) => {
      onTheWay.delete(ask);
    },
    drop: (ask) => {
      dropped.add(ask);
    },
    counts,
    lands: (ask) => {
      if (!counts(ask)) return false;
      landed = ask;
      return true;
    },
    waiting: () => [...onTheWay].some(counts),
    forgetAll: () => {
      landed = last;
      onTheWay.clear();
      dropped.clear();
    },
  };
}
