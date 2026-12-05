// The page a new sign-in alert email's button opens (new sign-in alerts, 2026-12-06). Pure.
import { SIGN_IN_ALERT_WORDS as W } from '@app/shared';
import { whenText } from './ownerAlertView';

export { undoTokenFromHash as signInAlertTokenFromHash } from './undoEmailChangeView';

/** The sign-in's details, as the email lists them, the time in the reader's own zone. */
export function factRows(page) {
  return [
    { label: W.account, value: page.account },
    { label: W.when, value: whenText(page.at) },
    { label: W.device, value: page.device ?? W.noDevice },
    { label: W.method, value: W.methods[page.method] },
  ];
}

/** What the done page says: this press did it, or when it was done before. */
export const doneLine = (page) => (page.justNow ? W.done : W.doneBefore(whenText(page.stoppedAt)));

/** How to put it right: the email account the codes go to, or the Google Account. */
export const nextLine = (page) => W.next[page.method](page.account);
