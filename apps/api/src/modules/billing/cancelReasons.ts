// Why a business's plan row ended (`subscriptions.cancel_reason`), as both the billing code and the business's own
// (`orgs/repo.ts`) read it. It imports nothing, so either may.

/** A paid plan whose grace ran out while Paddle or Razorpay still retries: paying the old bill opens it again. */
export const GRACE_EXPIRED = "grace_expired";
/** A payment set aside because the business had more members, when it landed, than the size it paid for (4a-ii's second
 *  review): people may join between Subscribe and the payment, as the free trial lets them. It is cancelled and refunded
 *  as a second plan is, and the business keeps what it had. */
export const TOO_MANY_MEMBERS = "too_many_members";
/** A payment set aside because it came from a card from outside India, on India's price list (4b-ii). */
export const FOREIGN_CARD = "foreign_card";

/** Every reason a payment is set aside for: it was never the business's plan, so it is cancelled, what it took is refunded,
 *  and nothing that asks about the business's own plans counts it. */
export const SET_ASIDE_REASONS: readonly string[] = ["duplicate", TOO_MANY_MEMBERS, FOREIGN_CARD];
export const isSetAside = (cancelReason: string | null | undefined): boolean => cancelReason != null && SET_ASIDE_REASONS.includes(cancelReason);
