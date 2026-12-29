import { ACCOUNT_BLOCKED, accountBlockedWords, blockReasonSchema } from '@app/shared';
import { tabStore } from './sharedComputer';

// A PERSON KWAZO HAS BLOCKED (ROADMAP Stage 2 item 14e). Their sign-in ends by itself, so the sign-in page this tab opens next
// says why. Kept in the tab, not in the page, as the shared computer's own line is (sharedComputer.js): the page is loaded
// afresh on the way there.
const NOTICE_KEY = 'aihg.accountBlocked';

/** The server would not renew this tab's sign-in: kept only where it says the person is blocked, in the server's own words. */
export function noteIfBlocked(refusal, store = tabStore()) {
  if (refusal?.error !== ACCOUNT_BLOCKED || typeof refusal.message !== 'string' || store === null) return;
  try {
    store.setItem(NOTICE_KEY, refusal.message);
  } catch {
    // A browser that keeps nothing: signing in again says it.
  }
}

export function readBlockedNotice(store = tabStore()) {
  try {
    return store?.getItem(NOTICE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function forgetBlockedNotice(store = tabStore()) {
  try {
    store?.removeItem(NOTICE_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** What the server's address says when Google's sign-in was refused for a block: the reason's own name, whose words are ours. */
export function blockedByAddress(params) {
  if (params.get('error') !== ACCOUNT_BLOCKED) return null;
  const reason = blockReasonSchema.safeParse(params.get('reason'));
  return reason.success ? accountBlockedWords(reason.data) : null;
}
