// Which cards a lost Save card press left switched on at Square (ROADMAP item 27, M8). Pure: what Square lists for the press's
// mark, the Square account it was asked in, and which of those cards a record holds now.
//
// THE WORST THING here is switching off the card a member uses: the one on their record, which their membership renews on.
// So a card is switched off only when it carries this press's own mark (a card the business added in its Square Dashboard,
// or saved by another press, never does), it is still on, it is in the account the press was made in, and no record anywhere
// holds it. Anything else is left as it is.
import type { SquareCard } from "@app/shared";

/** What a card saved by a press of Save card is marked with at Square: the press's own key, which the console sends again
 *  when it presses again after a lost answer. */
export const cardPressMark = (requestKey: string): string => `kwazo-press:${requestKey}`;

/** How long after a lost answer the app looks for the card: time for the person to press again on the same page, which
 *  gives back that card and keeps it. */
export const CARD_SAVE_LOOK_AFTER_MS = 15 * 60_000;

export function cardsToStop(listed: readonly SquareCard[], press: { mark: string; accountId: string; held: ReadonlySet<string> }): string[] {
  return listed
    .filter(
      (card) =>
        card.reference_id === press.mark &&
        card.enabled !== false &&
        (card.merchant_id === undefined || card.merchant_id === press.accountId) &&
        !press.held.has(card.id),
    )
    .map((card) => card.id);
}
