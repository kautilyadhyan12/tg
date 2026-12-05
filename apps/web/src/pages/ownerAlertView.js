// The page an owner alert email's button opens (owner alerts, 2026-12-05). Pure.
import { OWNER_ALERT_WORDS as W, ownerAlertDoneBefore, ownerAlertHappened } from '@app/shared';
import { placeTo } from './console/consolePlaces';

export { undoTokenFromHash as ownerAlertTokenFromHash } from './undoEmailChangeView';

/** "5 Dec 2026, 2:04 pm", in the business's own time. */
export function whenText(iso, timeZone) {
  const at = new Date(iso);
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
  } catch {
    return at.toISOString().replace('T', ' ').slice(0, 16);
  }
}

const PLACE = { payments: 'payments', staff: 'staff', activity: 'staffActivity' };

/** Where the change is put right, in the business's console. */
export const putRightTo = (page) => placeTo(page.gymSlug, PLACE[page.putBack] ?? 'staffActivity') ?? '/console';

/** The open page's title, sentence, explanation and button. */
export function openWords(page) {
  return page.isYou
    ? { title: W.pageTitleYou, happened: W.happenedYou(page.line, page.business), explain: W.youExplain, press: W.youPress }
    : { title: W.pageTitleOther(page.actor), happened: ownerAlertHappened(page.actor, page.line, page.business), explain: W.otherExplain(page.actor), press: W.otherPress(page.actor) };
}

/** What the done page says: this press did it, or who did, and when. */
export function doneLine(page) {
  const when = whenText(page.stoppedAt, page.timeZone);
  if (page.justNow) return page.isYou ? W.doneYou : W.doneOther(page.actor);
  if (page.isYou) return page.stoppedBy === null ? W.doneYou : W.doneBeforeByOther(page.stoppedBy, when);
  return page.stoppedBy === null ? W.doneBeforeYou(page.actor, when) : ownerAlertDoneBefore(page.stoppedBy, page.actor, when);
}
