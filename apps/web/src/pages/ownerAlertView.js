// The page an owner alert email's button opens (owner alerts, 2026-12-05). Pure.
import { OWNER_ALERT_WORDS as W, ownerAlertDoneBefore } from '@app/shared';
import { placeTo } from './console/consolePlaces';

export { undoTokenFromHash as ownerAlertTokenFromHash } from './undoEmailChangeView';

/** "5 Dec 2026 at 5:15 pm", in the reader's own time: the browser's. */
export function whenText(iso) {
  const at = new Date(iso);
  try {
    const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(at);
    const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
    return `${date} at ${time}`;
  } catch {
    return `${at.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
  }
}

const PLACE = { payments: 'payments', staff: 'staff', activity: 'staffActivity' };

/** Where the change is put right, in the business's console. */
export const putRightTo = (page) => placeTo(page.gymSlug, PLACE[page.putBack] ?? 'staffActivity') ?? '/console';

/** The open page's title, sentence, the two answers and what No does. */
export function openWords(page) {
  return page.isYou
    ? { title: W.pageTitleYou, noticed: W.noticedYou, yes: W.yesYou, no: W.noYou, explain: W.noExplainYou }
    : { title: W.pageTitleOther, noticed: W.noticedOther(page.business), yes: W.yesOther, no: W.noOther(page.actor), explain: W.noExplainOther(page.actor) };
}

/** The activity's facts, as the email lists them. */
export function factRows(page) {
  return [
    ...(page.isYou ? [] : [{ label: W.who, value: page.actor }]),
    { label: W.what, value: page.line },
    { label: W.business, value: page.business },
    { label: W.when, value: whenText(page.at) },
    { label: W.browser, value: page.browser ?? W.noBrowser },
  ];
}

/** What the done page says: this press did it, or who did, and when. */
export function doneLine(page) {
  const when = whenText(page.stoppedAt);
  if (page.justNow) return page.isYou ? W.doneYou : W.doneOther(page.actor);
  if (page.isYou) return page.stoppedBy === null ? W.doneBeforeSelf(when) : W.doneBeforeByOther(page.stoppedBy, when);
  return page.stoppedBy === null ? W.doneBeforeYou(page.actor, when) : ownerAlertDoneBefore(page.stoppedBy, page.actor, when);
}
