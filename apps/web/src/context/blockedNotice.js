import { ACCOUNT_BLOCKED, accountBlockedWords, blockReasonSchema } from '@app/shared';
import { tabStore } from './sharedComputer';

// A PERSON KWAZO HAS BLOCKED (ROADMAP Stage 2 item 14e). Their sign-in ends by itself, so the sign-in page this tab opens next
// says why. Kept in the tab, not in the page, as the shared computer's own line is (sharedComputer.js): the page that was open
// draws the sign-in page itself, and then the browser loads it afresh.
const NOTICE_KEY = 'aihg.accountBlocked';
/** How long the words are the answer to what was just pressed, on a slow connection too. After it whoever opens the sign-in page
 *  here is not told them: at a shared computer it may be somebody else. */
export const NOTICE_LASTS_MS = 30_000;

/** The server would not renew this tab's sign-in: kept only where it says the person is blocked, in the server's own words. */
export function noteIfBlocked(refusal, store = tabStore(), now = Date.now()) {
  if (refusal?.error !== ACCOUNT_BLOCKED || typeof refusal.message !== 'string') return;
  try {
    store?.setItem(NOTICE_KEY, JSON.stringify({ words: refusal.message, at: now }));
  } catch {
    // A browser that keeps nothing: signing in again says it.
  }
}

/** The words kept in the last NOTICE_LASTS_MS, or null. */
export function readBlockedNotice(store = tabStore(), now = Date.now()) {
  try {
    const kept = JSON.parse(store?.getItem(NOTICE_KEY) ?? 'null');
    return typeof kept?.words === 'string' && now >= kept.at && now - kept.at < NOTICE_LASTS_MS ? kept.words : null;
  } catch {
    return null;
  }
}

/** What the server's address says when Google's sign-in was refused for a block: the reason's own name, whose words are ours. */
export function blockedByAddress(params) {
  if (params.get('error') !== ACCOUNT_BLOCKED) return null;
  const reason = blockReasonSchema.safeParse(params.get('reason'));
  return reason.success ? accountBlockedWords(reason.data) : null;
}
