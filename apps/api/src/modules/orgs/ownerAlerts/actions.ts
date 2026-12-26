// Which kept notes (`audit_log` actions) every owner is emailed about, and where each is put right (Kd, 2026-12-04;
// rulings/2026-12-05-owner-alerts.md): the Square account connected, changed or disconnected; the member list
// downloaded; an owner asked for, added or handed the business; staff invited, joining, added, given another role or
// other permissions, or removed; the registered name or tax numbers on its receipts changed (30a-i). A note written with no person behind it (a sweep) is never an alert, and neither is a
// person leaving the staff by deleting their own account (`users/repo.ts` writes that note itself).
import type { OwnerAlertPutBack } from "@app/shared";

export const OWNER_ALERT_ACTIONS: Readonly<Record<string, OwnerAlertPutBack>> = {
  "org.payments_square_connected": "payments",
  "org.payments_square_connected_again": "payments",
  "org.payments_square_location_set": "payments",
  "org.payments_square_disconnected": "payments",
  "org.member_list_exported": "activity",
  "org.tax_numbers_changed": "details",
  "org.co_owner_requested": "staff",
  "org.co_owner_accepted": "staff",
  "org.owner_requested": "staff",
  "org.owner_handed_over": "staff",
  "org.staff_invited": "staff",
  "org.staff_invite_accepted": "staff",
  "org.staff_added": "staff",
  "org.staff_role_changed": "staff",
  "org.staff_privileges_changed": "staff",
  "org.staff_removed": "staff",
};

export const isOwnerAlertAction = (action: string): boolean => Object.hasOwn(OWNER_ALERT_ACTIONS, action);

/** Where an alert's change is put right; a note of another kind never reaches here. */
export const putBackOf = (action: string): OwnerAlertPutBack => OWNER_ALERT_ACTIONS[action] ?? "activity";

/** The Square changes: always emailed at once, never held for a summary, and never the start of a run (Kd, 2026-12-06). */
export const AT_ONCE_ACTIONS: readonly string[] = Object.keys(OWNER_ALERT_ACTIONS).filter((action) => OWNER_ALERT_ACTIONS[action] === "payments");

/** Where a summary's changes are put right: their own place when they share one, else Staff activity, which lists all. */
export function putBackOfAll(actions: readonly string[]): OwnerAlertPutBack {
  const places = new Set(actions.map(putBackOf));
  const [only] = places;
  return places.size === 1 && only !== undefined ? only : "activity";
}
