import { useEffect, useRef, useState } from "react";

// What changes as a page scrolls and is drawn by one small part of it, such as the bar behind Back (44c). It is told to that
// part alone: kept as the page's own state it drew a hundred rows again each time the bar came or went, and the bar came late.

export interface Watched<T> {
  now: T;
  tell: ((next: T) => void) | null;
}

/** The page's end: `change` says what is so now; the same again says nothing. */
export function useWatched<T>(first: T, same: (a: T, b: T) => boolean = Object.is): { watched: Watched<T>; change: (next: T) => void } {
  const watched = useRef<Watched<T>>({ now: first, tell: null }).current;
  return {
    watched,
    change: (next) => {
      if (same(watched.now, next)) return;
      watched.now = next;
      watched.tell?.(next);
    },
  };
}

/** The small part's end: what is so now, drawn again when it changes. */
export function useNow<T>(watched: Watched<T>): T {
  const [now, setNow] = useState<T>(watched.now);
  useEffect(() => {
    // It may have changed between this part's drawing and its listening.
    setNow(watched.now);
    watched.tell = setNow;
    return () => {
      watched.tell = null;
    };
  }, [watched]);
  return now;
}
