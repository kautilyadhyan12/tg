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

/** A summary's span, in the reader's own time: "5 Dec 2026 at 5:15 pm to 5:24 pm", each date said where the two differ,
 *  and the time once for a run inside one minute. */
export function whenSpanText(fromIso, toIso) {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  try {
    const dateOf = (at) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(at);
    const timeOf = (at) => new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
    const start = `${dateOf(from)} at ${timeOf(from)}`;
    const end = dateOf(to) === dateOf(from) ? timeOf(to) : `${dateOf(to)} at ${timeOf(to)}`;
    return end === timeOf(from) ? start : `${start} to ${end}`;
  } catch {
    const utc = (at) => at.toISOString().replace('T', ' ').slice(0, 16);
    return `${utc(from)} to ${utc(to)} UTC`;
  }
}

/** A summary: one person's run of changes, emailed as one (rulings/2026-12-06-sign-in-passes.md). */
const isSummary = (page) => (page.total ?? 1) > 1;

const PLACE = { payments: 'payments', details: 'taxNumbers', staff: 'staff', activity: 'staffActivity' };

/** Where the change is put right, in the business's console. */
export const putRightTo = (page) => placeTo(page.gymSlug, PLACE[page.putBack] ?? 'staffActivity') ?? '/console';

/** The open page's title, sentence, the two answers and what No does. */
export function openWords(page) {
  const many = isSummary(page);
  return page.isYou
    ? { title: W.pageTitleYou, noticed: many ? W.noticedManyYou(page.total) : W.noticedYou, yes: W.yesYou, no: W.noYou, explain: W.noExplainYou }
    : {
        title: W.pageTitleOther,
        noticed: many ? W.noticedManyOther(page.total, page.business) : W.noticedOther(page.business),
        yes: W.yesOther,
        no: W.noOther(page.actor),
        explain: W.noExplainOther(page.actor),
      };
}

/** The activity's facts, as the email lists them: a summary's changes are listed under them (changesList). */
export function factRows(page) {
  const many = isSummary(page);
  return [
    ...(page.isYou ? [] : [{ label: W.who, value: page.actor }]),
    ...(many ? [] : [{ label: W.what, value: page.line }]),
    { label: W.business, value: page.business },
    { label: W.when, value: many && page.lastAt ? whenSpanText(page.at, page.lastAt) : whenText(page.at) },
    { label: W.browser, value: page.browser ?? W.noBrowser },
  ];
}

/** A summary's changes, as its email lists them, and the line counting the rest; null for one change. */
export function changesList(page) {
  if (!isSummary(page)) return null;
  const items = [page.line, ...(page.more ?? [])];
  const unlisted = page.total - items.length;
  return { items, rest: unlisted > 0 ? W.moreChanges(unlisted) : null };
}

/** What the done page says: this press did it, or who did, and when. */
export function doneLine(page) {
  const when = whenText(page.stoppedAt);
  if (page.justNow) return page.isYou ? W.doneYou : W.doneOther(page.actor);
  if (page.isYou) return page.stoppedBy === null ? W.doneBeforeSelf(when) : W.doneBeforeByOther(page.stoppedBy, when);
  return page.stoppedBy === null ? W.doneBeforeYou(page.actor, when) : ownerAlertDoneBefore(page.stoppedBy, page.actor, when);
}
