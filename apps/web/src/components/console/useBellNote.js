import { useCallback, useEffect, useRef, useState } from 'react';

// THE BELL'S NOTE (Kd, 2027-01-02, at 32a-ii's click-through): something new that needs attention slides out of the bell,
// stays a few seconds and folds back in. Each kind of thing is said once a visit, and again only after it was dealt with
// and came back; the bell's count and its list stay as they are.

/** How long it waits for the page to settle, how long it stays, and how long folding takes. */
export const NOTE_AFTER_MS = 800;
export const NOTE_STAYS_MS = 8000;
export const NOTE_FOLDS_MS = 200;

const NONE = { at: null, keys: [] };
/** What was already said, for a browser that keeps nothing. */
const saidHere = new Map();

function readSaid(at) {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(at) ?? 'null');
    return Array.isArray(kept) ? kept : [];
  } catch {
    // A browser that refuses storage: what this page remembers itself.
    return saidHere.get(at) ?? [];
  }
}

function keepSaid(at, keys) {
  saidHere.set(at, keys);
  try {
    window.sessionStorage.setItem(at, JSON.stringify(keys));
  } catch {
    // Kept above.
  }
}

/** The note's words for the kinds that are new, from the bell's lines as they are now; null when none of them waits. */
export function noteOf(lines, keys) {
  const fresh = lines.filter((line) => keys.includes(line.key));
  const first = fresh[0];
  if (first === undefined) return null;
  if (fresh.length === 1) return { title: first.title, note: first.note, tone: first.tone, button: first.button, to: first.to };
  const more = fresh.length - 1;
  return { title: `${String(fresh.length)} items need attention`, note: `${first.title}, and ${String(more)} more`, tone: first.tone, button: 'View', to: null };
}

/** `lines`: the bell's. `ready`: the server has answered for this business. Nothing is said while it has not. */
export function useBellNote(lines, gymId, userId, ready) {
  const [fresh, setFresh] = useState(NONE);
  const [folding, setFolding] = useState(false);
  const [held, setHeld] = useState(false);
  const [away, setAway] = useState(() => document.hidden);
  const at = ready && gymId && userId ? `aihg_bell_${userId}_${gymId}` : null;
  const keys = lines.map((line) => line.key).join('|');
  /** The one waiting to come out. */
  const coming = useRef(null);

  useEffect(() => {
    if (at === null) return undefined;
    const now = keys === '' ? [] : keys.split('|');
    const said = readSaid(at);
    const came = now.filter((key) => !said.includes(key));
    if (came.length === 0) {
      keepSaid(at, now);
      return undefined;
    }
    const timer = setTimeout(() => {
      coming.current = null;
      keepSaid(at, now);
      setFolding(false);
      setHeld(false);
      setFresh({ at, keys: came });
    }, NOTE_AFTER_MS);
    coming.current = timer;
    return () => clearTimeout(timer);
  }, [at, keys]);

  useEffect(() => {
    const look = () => setAway(document.hidden);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  const note = at !== null && fresh.at === at ? noteOf(lines, fresh.keys) : null;
  const out = note !== null;
  // Somebody reading it, or in another tab, keeps it out.
  useEffect(() => {
    if (!out || folding || held || away) return undefined;
    const timer = setTimeout(() => setFolding(true), NOTE_STAYS_MS);
    return () => clearTimeout(timer);
  }, [out, folding, held, away, fresh]);
  useEffect(() => {
    if (!folding) return undefined;
    const timer = setTimeout(() => {
      setFresh(NONE);
      setFolding(false);
    }, NOTE_FOLDS_MS);
    return () => clearTimeout(timer);
  }, [folding]);

  const fold = useCallback(() => setFolding(true), []);
  // The bell's own list was opened, or the note's button pressed: all of it has been read, and one still to come stays in.
  const drop = useCallback(() => {
    clearTimeout(coming.current);
    if (at !== null) keepSaid(at, keys === '' ? [] : keys.split('|'));
    setFresh(NONE);
    setFolding(false);
  }, [at, keys]);
  return { note, folding, hold: setHeld, fold, drop };
}
