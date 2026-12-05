// Somebody Before you start turned away (14e-i): their account is gone and nothing about them kept. For a day
// this browser shows only the sorry in place of the sign-in, so the same person cannot sign in again at once and
// type an older year. Only the instant it ends is kept, never who it was.
import { TURNED_AWAY_HOURS } from '@app/shared';

const KEY = 'kwazo-turned-away-until';

/** True while this browser shows only the sorry; an instant that has passed is forgotten. */
export function turnedAwayNow(now = Date.now()) {
  let until;
  try {
    until = window.localStorage.getItem(KEY);
  } catch {
    return false;
  }
  const ends = until === null ? Number.NaN : Date.parse(until);
  if (Number.isFinite(ends) && ends > now) return true;
  if (until !== null) {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      // A browser that keeps nothing keeps no sorry either.
    }
  }
  return false;
}

/** From now, for a day. */
export function keepTurnedAway(now = Date.now()) {
  try {
    window.localStorage.setItem(KEY, new Date(now + TURNED_AWAY_HOURS * 60 * 60 * 1000).toISOString());
  } catch {
    // A browser that keeps nothing: the server has already deleted the account.
  }
}
