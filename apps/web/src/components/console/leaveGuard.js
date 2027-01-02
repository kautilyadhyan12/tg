// MAY I LEAVE THIS PAGE? (V11-a). A page holding changes not saved (Settings) holds the way out
// while it does; whatever leaves the page by itself rather than by a link (a search result opened
// with Enter, Sign out) asks here first. `go` is what leaving does; the page asks the person and
// calls it only if they leave.

let ask = null;

/** Held by the page while it holds changes not saved; the returned function lets go. */
export function holdLeaving(onAsk) {
  ask = onAsk;
  return () => {
    if (ask === onAsk) ask = null;
  };
}

/** Leave now, or let the page ask first. Says whether it left at once. */
export function leaveOr(go) {
  if (ask === null) {
    go();
    return true;
  }
  ask(go);
  return false;
}
