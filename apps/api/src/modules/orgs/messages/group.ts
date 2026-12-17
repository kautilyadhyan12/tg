// A MESSAGE TO A CHOSEN GROUP (spec Part 3 §16.8; ROADMAP 20f-i).
//
// Staff tick people on the Members list, read who will get it and who won't, type one
// message, and it lands in each person's inbox in the app. `groupMessagePlan` is the ONE
// rule that decides who is sent it: only somebody selected, on this gym's list now, with
// one live app account that has not switched these messages off. An offer or greeting
// (`news`, 28b) also leaves out whoever already had `GYM_OFFERS_A_WEEK` from this gym this
// week (`newsMessagePlan`); a notice always goes. A blank ("[day]") is never sent.
//
// Gates in CLAUDE.md §4's order: privilege (and a live plan, for the send), then the rate
// limit, then the handler.
import {
  GYM_GROUP_MESSAGES_A_DAY,
  GYM_GROUP_MESSAGE_BOX_NAMES_MAX,
  GYM_NOTICES_A_DAY,
  GYM_OFFERS_A_WEEK,
  GYM_GROUP_MESSAGE_PROBLEM_WORDS,
  GYM_GROUP_MESSAGE_WORDS,
  GYM_MESSAGE_KEPT_DAYS,
  GYM_SENT_MESSAGES_KEPT_DAYS,
  GYM_SENT_MESSAGES_PAGE,
  groupMessageBlankWords,
  groupMessageBlanks,
  groupMessageProblem,
  tidyGroupMessage,
  type GymGroupMessageDone,
  type GymGroupMessageKind,
  type GymGroupMessageKeptReason,
  type GymGroupMessagePerson,
  type GymGroupMessagePreview,
  type GymGroupMessagePreviewRequest,
  type GymGroupMessageSendRequest,
  type GymSentMessagePeople,
  type GymSentMessagesPage,
  type GymSentMessagesQuery,
} from "@app/shared";
import { createHash } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { insertAudit } from "../repo.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import { lockGym } from "../memberList/repo.js";
import { selectedIds } from "../memberList/selection.js";
import type { MemberListDeps } from "../memberList/service.js";
import { badWordsIn } from "../posts/badWords.js";
import * as groupRepo from "./groupRepo.js";
import { gymNow } from "./repo.js";

export interface GroupPlan {
  /** Who is sent it, each with the one account it goes to. */
  send: (GymGroupMessagePerson & { userId: string })[];
  kept: { reason: GymGroupMessageKeptReason; people: GymGroupMessagePerson[]; count: number }[];
}

/** WHO A MESSAGE GOES TO. `rows` are the selected records that are still this gym's;
 *  `selected` is how many were selected. Only somebody in `rows` can be sent it, and only
 *  to the one account on their record: a former member, somebody with no app account,
 *  a record two accounts share (it is nobody's), and somebody who switched these messages
 *  off are each kept out, with the reason. */
export function groupMessagePlan(rows: readonly groupRepo.GroupStateRow[], selected: number): GroupPlan {
  const send: GroupPlan["send"] = [];
  const groups = new Map<GymGroupMessageKeptReason, GymGroupMessagePerson[]>();
  const keep = (reason: GymGroupMessageKeptReason, person: GymGroupMessagePerson): void => {
    groups.set(reason, [...(groups.get(reason) ?? []), person]);
  };
  const taken = new Set<string>();
  for (const row of rows) {
    const person = { entryId: row.entryId, name: row.name };
    const [userId, ...others] = row.userIds;
    if (row.former) keep("former", person);
    else if (userId === undefined) keep("not_in_app", person);
    else if (others.length > 0 || taken.has(userId)) keep("shared", person);
    else if (row.off) keep("switched_off", person);
    else {
      taken.add(userId);
      send.push({ ...person, userId });
    }
  }
  const order: readonly GymGroupMessageKeptReason[] = ["not_in_app", "switched_off", "shared", "former"];
  const kept = order.flatMap((reason) => {
    const people = groups.get(reason);
    return people === undefined ? [] : [{ reason, people, count: people.length }];
  });
  const gone = selected - rows.length;
  if (gone > 0) kept.push({ reason: "gone", people: [], count: gone });
  return { send, kept };
}

/** WHO AN OFFER OR GREETING GOES TO: who a notice goes to, but those who already had
 *  `GYM_OFFERS_A_WEEK` offers or greetings from this gym this week, who are kept out with
 *  that reason. `offersThisWeek` is how many each account has had, by the account. */
export function newsMessagePlan(plan: GroupPlan, offersThisWeek: ReadonlyMap<string, number>): GroupPlan & { weekFull: GymGroupMessagePerson[] } {
  const send: GroupPlan["send"] = [];
  const weekFull: GymGroupMessagePerson[] = [];
  for (const person of plan.send) {
    if ((offersThisWeek.get(person.userId) ?? 0) >= GYM_OFFERS_A_WEEK) weekFull.push({ entryId: person.entryId, name: person.name });
    else send.push(person);
  }
  if (weekFull.length === 0) return { send, kept: plan.kept, weekFull };
  // Named with the other reasons, before the count of those no longer on the list.
  const kept = [...plan.kept.filter((group) => group.reason !== "gone"), { reason: "week_full" as const, people: weekFull, count: weekFull.length }, ...plan.kept.filter((group) => group.reason === "gone")];
  return { send, kept, weekFull };
}

/** Who exactly the box will send it to: the gym, and each record with the app account it
 *  goes to, in order. */
function sendDigestOf(gymId: string, send: readonly { entryId: string; userId: string }[]): string {
  return createHash("sha256")
    .update([gymId, "group-send", ...send.map((person) => `${person.entryId}:${person.userId}`).sort()].join("\n"), "utf8")
    .digest("hex");
}

/** How many more of each kind the gym can send today. */
const leftOf = (sent: groupRepo.SentToday): { leftToday: number; noticesLeftToday: number } => ({
  leftToday: Math.max(0, GYM_GROUP_MESSAGES_A_DAY - sent.news),
  noticesLeftToday: Math.max(0, GYM_NOTICES_A_DAY - sent.notice),
});

const firstNames = (people: readonly GymGroupMessagePerson[]): GymGroupMessagePerson[] =>
  people.slice(0, GYM_GROUP_MESSAGE_BOX_NAMES_MAX).map(({ entryId, name }) => ({ entryId, name }));

/** Both kinds' people, the offers and greetings each account has had this week read once. */
async function plansOf(
  sql: Sql | TransactionSql,
  gymId: string,
  ids: readonly string[],
  today: string,
): Promise<{ notice: GroupPlan; news: ReturnType<typeof newsMessagePlan> }> {
  const notice = groupMessagePlan(await groupRepo.groupStateOf(sql, gymId, ids), ids.length);
  const had = await groupRepo.offersThisWeek(
    sql,
    gymId,
    notice.send.map((person) => person.userId),
    today,
  );
  return { notice, news: newsMessagePlan(notice, had) };
}

function previewOf(gymId: string, plans: { notice: GroupPlan; news: ReturnType<typeof newsMessagePlan> }, selected: number, sentToday: groupRepo.SentToday): GymGroupMessagePreview {
  // The box names the first people of each group and counts the rest.
  const { notice, news } = plans;
  return {
    selected,
    sendCount: notice.send.length,
    send: firstNames(notice.send),
    kept: notice.kept.map((group) => ({ ...group, people: firstNames(group.people) })),
    sendDigest: sendDigestOf(gymId, notice.send),
    news: {
      sendCount: news.send.length,
      send: firstNames(news.send),
      weekFull: { count: news.weekFull.length, people: firstNames(news.weekFull) },
      sendDigest: sendDigestOf(gymId, news.send),
    },
    ...leftOf(sentToday),
  };
}

const gymNotFound = (): OrgsError => new OrgsError(404, "org_not_found", "Organisation not found.");

/** The box before the message is written. Null when the rate limit has answered. */
export async function previewGroupMessage(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  request: GymGroupMessagePreviewRequest,
  limit: () => Promise<boolean>,
): Promise<GymGroupMessagePreview | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const ids = await selectedIds(deps, gymId, request.selection, userId);
  const gym = await gymNow(deps.sql, gymId, deps.now());
  if (gym === null) throw gymNotFound();
  const [plans, sentToday] = await Promise.all([plansOf(deps.sql, gymId, ids, gym.today), groupRepo.sentOnDay(deps.sql, gymId, gym.today)]);
  return previewOf(gymId, plans, ids.length, sentToday);
}

/** The people who would get it are not the ones the box named: nothing was sent, and this
 *  is the box as it now stands. */
export class GroupPeopleChanged extends Error {
  constructor(readonly preview: GymGroupMessagePreview) {
    super("group_message_people_changed");
  }
}

/** Send the message to the people selected. A "Select all" is resolved first, against its
 *  own digest (`selection_changed`); who is sent it is then worked out again with the gym
 *  held, for the message's kind, and it goes only if those are exactly the people the box
 *  named. A blank left in it and nothing goes. The same box pressed twice sends once. Null
 *  when the rate limit has answered. */
export async function sendGroupMessage(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  request: GymGroupMessageSendRequest,
  limit: () => Promise<boolean>,
): Promise<GymGroupMessageDone | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const body = tidyGroupMessage(request.body);
  const problem = groupMessageProblem(body);
  if (problem !== null) throw new OrgsError(400, `group_message_${problem}`, GYM_GROUP_MESSAGE_PROBLEM_WORDS[problem]);
  const blanks = groupMessageBlanks(body);
  if (blanks.length > 0) throw new OrgsError(400, "group_message_blank", groupMessageBlankWords(blanks));
  const words = badWordsIn(body);
  if (words.length > 0) throw new OrgsError(400, "group_message_bad_words", GYM_GROUP_MESSAGE_WORDS.bad_words(words));
  const kind: GymGroupMessageKind = request.kind;
  const ids = await selectedIds(deps, gymId, request.selection, userId);
  return await deps.sql.begin(async (tx): Promise<GymGroupMessageDone> => {
    // The gym's row: a join, a removal and another send wait, so the day's count and the
    // people are read once and are what is written.
    await lockGym(tx, gymId);
    const now = deps.now();
    const gym = await gymNow(tx, gymId, now);
    if (gym === null) throw gymNotFound();
    const sentToday = await groupRepo.sentOnDay(tx, gymId, gym.today);
    const before = await groupRepo.byKey(tx, gymId, request.key);
    if (before !== null) {
      // The same press again. With other words, or as the other kind, it is another message, and it has not gone.
      if (before.body !== body || (before.kind ?? "news") !== kind) throw new OrgsError(409, "group_message_earlier_sent", GYM_GROUP_MESSAGE_WORDS.earlier_sent(before.people));
      return { sent: before.people, kept: [], ...leftOf(sentToday) };
    }
    if (kind === "news" && sentToday.news >= GYM_GROUP_MESSAGES_A_DAY) throw new OrgsError(409, "group_messages_day_full", GYM_GROUP_MESSAGE_WORDS.day_full);
    if (kind === "notice" && sentToday.notice >= GYM_NOTICES_A_DAY) throw new OrgsError(409, "group_notices_day_full", GYM_GROUP_MESSAGE_WORDS.notices_day_full);
    // Who already had three this week is read here, with the gym held: another send waits.
    const plans = await plansOf(tx, gymId, ids, gym.today);
    const plan = plans[kind];
    if (plan.send.length !== request.sendCount || sendDigestOf(gymId, plan.send) !== request.sendDigest) {
      throw new GroupPeopleChanged(previewOf(gymId, plans, ids.length, sentToday));
    }
    const written = await groupRepo.insertGroupMessage(
      tx,
      { gymId, sentBy: userId, body, kind, gymDay: gym.today, sendKey: request.key, userIds: plan.send.map((person) => person.userId) },
      now,
      GYM_MESSAGE_KEPT_DAYS,
    );
    if (written.sent === 0) throw new OrgsError(409, "group_message_nobody", GYM_GROUP_MESSAGE_WORDS.nobody);
    // The words are in the message's own row, never in the audit log.
    await insertAudit(tx, {
      actorUserId: userId,
      gymId,
      action: "org.group_message_sent",
      targetType: "group_message",
      targetId: written.id,
      meta: { people: String(written.sent), kind },
    });
    const after = { ...sentToday, [kind]: sentToday[kind] + 1 };
    return { sent: written.sent, kept: plan.kept.map(({ reason, count }) => ({ reason, count })), ...leftOf(after) };
  });
}

// ── THE LIST OF SENT MESSAGES (20f-ii) ──

/** A message sent at or before this instant is no longer kept. */
export function sentMessagesKeptSince(now: Date): Date {
  return new Date(now.getTime() - GYM_SENT_MESSAGES_KEPT_DAYS * 86_400_000);
}

/** The gym's sent messages, a page at a time, for staff who may send one. A gym on no plan
 *  reads it. Who got a message is a count here. Null when the rate limit has answered. */
export async function readSentMessages(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  query: GymSentMessagesQuery,
  limit: () => Promise<boolean>,
): Promise<GymSentMessagesPage | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const now = deps.now();
  const gym = await gymNow(deps.sql, gymId, now);
  if (gym === null) throw gymNotFound();
  const [rows, sentToday] = await Promise.all([
    groupRepo.sentMessages(deps.sql, gymId, sentMessagesKeptSince(now), query.after ?? null, GYM_SENT_MESSAGES_PAGE + 1),
    groupRepo.sentOnDay(deps.sql, gymId, gym.today),
  ]);
  const shown = rows.slice(0, GYM_SENT_MESSAGES_PAGE);
  return {
    messages: shown.map((row) => ({
      id: row.id,
      kind: row.onePerson ? ("come_back" as const) : row.kind,
      body: row.body,
      sentByName: row.sentByName,
      sentAt: row.sentAt.toISOString(),
      people: row.people,
    })),
    next: rows.length > GYM_SENT_MESSAGES_PAGE ? (shown[shown.length - 1]?.id ?? null) : null,
    ...leftOf(sentToday),
  };
}

/** WHO ONE SENT MESSAGE WENT TO, by name, for staff who may send one: the people who hold
 *  a copy of it at this gym. A message of another gym, or one past its year, is not found.
 *  Null when the rate limit has answered. */
export async function readSentMessagePeople(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  messageId: string,
  limit: () => Promise<boolean>,
): Promise<GymSentMessagePeople | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const sent = await groupRepo.sentMessagePeopleCount(deps.sql, gymId, messageId, sentMessagesKeptSince(deps.now()));
  if (sent === null) throw new OrgsError(404, "group_message_not_found", "We couldn't find that message. It may have been removed after a year.");
  const got = await groupRepo.sentMessagePeople(deps.sql, gymId, messageId, GYM_GROUP_MESSAGE_BOX_NAMES_MAX);
  return { people: got.people, named: got.named, gone: Math.max(0, sent - got.named) };
}

/** The hourly tidy-up: messages past their year go, with every copy. */
export async function forgetOldGroupMessages(sql: Sql, now: Date): Promise<{ messages: number; copies: number }> {
  return await groupRepo.forgetGroupMessages(sql, sentMessagesKeptSince(now));
}
