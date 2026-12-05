// Which kept notes (`audit_log` actions) every owner is emailed about, and where each is put right (Kd, 2026-12-04;
// rulings/2026-12-05-owner-alerts.md): the Square account connected, changed or disconnected; the member list
// downloaded; an owner asked for, added or handed the business; staff invited, joining, added, given another role or
// other permissions, or removed. A note written with no person behind it (a sweep) is never an alert, and neither is a
// person leaving the staff by deleting their own account (`users/repo.ts` writes that note itself).
import type { OwnerAlertPutBack } from "@app/shared";

export const OWNER_ALERT_ACTIONS: Readonly<Record<string, OwnerAlertPutBack>> = {
  "org.payments_square_connected": "payments",
  "org.payments_square_connected_again": "payments",
  "org.payments_square_location_set": "payments",
  "org.payments_square_disconnected": "payments",
  "org.member_list_exported": "activity",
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

/** The routes that write those notes: once its reply has gone, such a request emails the owners at once, naming the
 *  browser it was made in (send.ts `alertsAfterReply`). A route missing here still has its alert sent, by the worker
 *  within six minutes, without the browser; `ownerAlerts.test.ts` checks every route here exists. */
export const OWNER_ALERT_ROUTES: ReadonlySet<string> = new Set([
  "POST /v1/payments/square/finish",
  "PUT /v1/orgs/:gymId/payments/square/location",
  "DELETE /v1/orgs/:gymId/payments/square",
  "POST /v1/orgs/:gymId/member-list/export.csv",
  "POST /v1/orgs/:gymId/staff/:userId/co-owner-request",
  "POST /v1/orgs/:gymId/co-owner-request/:requestId/accept",
  "POST /v1/orgs/:gymId/staff/:userId/owner-request",
  "POST /v1/orgs/:gymId/owner-request/:requestId/accept",
  "POST /v1/orgs/:gymId/staff/invites",
  "POST /v1/orgs/staff-invitations/:invitationId/accept",
  "POST /v1/orgs/:gymId/staff",
  "PATCH /v1/orgs/:gymId/staff/:userId",
  "PUT /v1/orgs/:gymId/staff/:userId/privileges",
  "DELETE /v1/orgs/:gymId/staff/:userId",
  "DELETE /v1/orgs/:gymId/members/:userId",
]);
