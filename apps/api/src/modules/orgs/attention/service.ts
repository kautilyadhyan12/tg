// What waits for the business's staff (ROADMAP V1-d; spec Part 3 §17.11): the menu's counts
// and the bell's "Needs attention", in one read. Counts only. Each part is its own page's or
// box's figure, read by that page's own count, and is sent only to somebody holding the
// ticks that page's own route asks for:
//
//   chargebacks     Overview's box        `billing.members`
//   failedPayments  Failed payments       `members.confirm` and `billing.members`
//   paymentDue      Last 7 days, Members  `members.confirm`
//   refunds         Overview's box        `billing.members`
//   appPayments     Overview's box        `billing.members` and `members.confirm`
//   appCancels      Overview's box        `members.confirm`
//   newLeads        Leads                 `members.confirm`
//   wantToJoin      Leads' Join chip      `members.confirm`
//   membershipsToGive  Memberships' rows  `members.confirm`
//   atRisk          At risk               `members.read`
//   reported        Updates               `posts.manage`
//   askedPhotos     Updates               `posts.manage`
//   staffHours      Staff hours           `hours.manage`, and its classes and sessions `schedule.manage`
import type { Sql } from "postgres";
import { attentionResponseSchema, reviewCount, type Attention, type AttentionResponse, type OrgPrivilege } from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { countAtRisk } from "../atRisk/service.js";
import { countNewLeads, countWantsWaiting } from "../leads/repo.js";
import { readAppPaymentChecks } from "../memberships/appChecks.js";
import { heldAndOverIn } from "../memberships/over.js";
import { countToGive } from "../memberships/wordsRepo.js";
import { recentCancels } from "../myMembership/cancelRepo.js";
import { chargebacksToAnswer } from "../payments/chargebacksRepo.js";
import { failedTotals } from "../payments/failedPaymentsRepo.js";
import { refundsToReview } from "../payments/refundsToReviewRepo.js";
import { countAskedPosts, countReported } from "../posts/repo.js";
import { reportedComments } from "../posts/commentsRepo.js";
import { countAskedPictures, countReportedPictures } from "../pictures/repo.js";
import { requireStaff } from "../service.js";
import { endedToReview } from "../staffHours/work.js";
import { READ_SCOPE } from "../payments/chargebacks.js";
import { readConnection, readGym } from "../payments/repo.js";
import type { SquareEnvironment } from "../payments/square.js";
import { paymentDueIn } from "../week/service.js";

export interface AttentionDeps {
  sql: Sql;
  now: () => Date;
  /** This server's Square environment, or null where Square is not set up here. */
  squareEnvironment: SquareEnvironment | null;
}

export interface AttentionReader {
  timezone: string;
  privileges: readonly OrgPrivilege[];
  /** An owner or co-owner: the one reader whose own staff hours are theirs to approve. */
  owner: boolean;
}

/** Anybody on this business's staff, with the ticks they hold; anybody else is refused (404). */
export async function requireAttentionReader(deps: AttentionDeps, userId: string, gymId: string): Promise<AttentionReader> {
  const { org, role, privileges } = await requireStaff(deps, gymId, userId);
  return { timezone: org.timezone, privileges, owner: role === "owner" };
}

/** Overview's Chargebacks box, as `readChargebacks` reads it: its counts, and whether Square must be
 *  reconnected before chargebacks can be seen at all. */
async function readChargebacksPart(deps: AttentionDeps, gymId: string, userId: string, members: boolean, now: Date) {
  const [{ count, lostCount }, row, gym] = await Promise.all([
    chargebacksToAnswer(deps.sql, gymId, members, now, 0, 1),
    deps.squareEnvironment === null ? null : readConnection(deps.sql, gymId, deps.squareEnvironment),
    readGym(deps.sql, gymId),
  ]);
  return { count, lostCount, needsReconnect: row?.state === "connected" && !row.scopes.includes(READ_SCOPE), canReconnect: gym?.ownerUserId === userId };
}

/** The counts, for a business whose reader has been checked. */
export async function getAttention(deps: AttentionDeps, gymId: string, userId: string, reader: AttentionReader): Promise<AttentionResponse> {
  const now = deps.now();
  const today = dayInTz(now, reader.timezone);
  const may = (...ticks: OrgPrivilege[]): boolean => ticks.every((t) => reader.privileges.includes(t));
  const members = may("members.confirm");

  const [chargebacks, failedPayments, paymentDue, refunds, appPayments, appCancels, newLeads, wantToJoin, membershipsToGive, atRisk, reported, askedPhotos, staffHours] = await Promise.all([
    may("billing.members") ? readChargebacksPart(deps, gymId, userId, members, now) : null,
    may("members.confirm", "billing.members") ? failedTotals(deps.sql, gymId) : null,
    members
      ? deps.sql.begin("isolation level repeatable read read only", async (tx) => {
          const { held } = await heldAndOverIn(tx, gymId, today, null);
          return paymentDueIn(tx, gymId, today, held);
        })
      : null,
    may("billing.members") ? refundsToReview(deps.sql, gymId, members, now, 0, 1).then(({ count }) => ({ count })) : null,
    may("billing.members", "members.confirm")
      ? readAppPaymentChecks(deps, userId, gymId).then(({ rows, more }) => ({ count: rows.length, more }))
      : null,
    members ? recentCancels(deps.sql, gymId, now).then(({ count }) => ({ count })) : null,
    members ? countNewLeads(deps.sql, gymId).then((count) => ({ count })) : null,
    members ? countWantsWaiting(deps.sql, gymId).then((count) => ({ count })) : null,
    members ? countToGive(deps.sql, gymId, today).then((count) => ({ count })) : null,
    may("members.read") ? countAtRisk(deps.sql, gymId, now).then((count) => (count === null ? null : { count })) : null,
    may("posts.manage")
      ? Promise.all([countReported(deps.sql, gymId), reportedComments(deps.sql, gymId, 1), countReportedPictures(deps.sql, gymId, now)]).then(([posts, rows, pictures]) => ({
          posts,
          comments: rows[0]?.total ?? 0,
          pictures,
        }))
      : null,
    may("posts.manage") ? Promise.all([countAskedPosts(deps.sql, gymId), countAskedPictures(deps.sql, gymId, now)]).then(([posts, own]) => ({ count: posts + own })) : null,
    may("hours.manage")
      ? endedToReview(deps, gymId, { userId, owner: reader.owner, corrects: may("schedule.manage") }).then((r) =>
          r === null ? null : { count: reviewCount(r), classes: r.classes, sessions: r.sessions, toApprove: r.toApprove, noFinish: r.noFinish, from: r.from, to: r.to },
        )
      : null,
  ]);

  const attention: Attention = { chargebacks, failedPayments, paymentDue, refunds, appPayments, appCancels, newLeads, wantToJoin, membershipsToGive, atRisk, reported, askedPhotos, staffHours };
  return attentionResponseSchema.parse({ attention });
}
