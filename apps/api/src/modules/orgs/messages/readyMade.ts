// A BUSINESS'S OWN READY-MADE MESSAGES (spec Part 3 §16.10; ROADMAP 28c).
//
// The worst thing this could do to a real person: one business reading, changing or removing
// another's saved messages. Every read and write names the business in its `WHERE`, behind the
// same privilege as Send message; an id of another business's message is not found.
//
// Gates in CLAUDE.md §4's order: privilege (a writable one, for a change), then the rate limit,
// then the handler. Its words are checked as a message's are, but a "[day]" may stay: it is
// filled in at the send.
import {
  GYM_GROUP_MESSAGE_PROBLEM_WORDS,
  GYM_GROUP_MESSAGE_WORDS,
  GYM_READY_MADE_OWN_MAX,
  GYM_READY_MADE_TITLE_MAX,
  GYM_READY_MADE_WORDS,
  gymMessageLength,
  groupMessageProblem,
  tidyGroupMessage,
  tidyReadyMadeTitle,
  type GymOwnReadyMade,
  type GymOwnReadyMadeRequest,
  type GymReadyMadeList,
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import { lockGym } from "../memberList/repo.js";
import type { MemberListDeps } from "../memberList/service.js";
import { cardsAccountOf } from "../payments/cardRequestsRepo.js";
import { badWordsIn } from "../posts/badWords.js";
import * as repo from "./readyMadeRepo.js";

const notFound = (): OrgsError => new OrgsError(404, "ready_made_not_found", GYM_READY_MADE_WORDS.not_found);

/** The words as kept, or the reason they cannot be. */
function checked(request: GymOwnReadyMadeRequest): repo.OwnReadyMadeWords {
  const title = tidyReadyMadeTitle(request.title);
  if (title === "") throw new OrgsError(400, "ready_made_title_empty", GYM_READY_MADE_WORDS.title_empty);
  if (gymMessageLength(title) > GYM_READY_MADE_TITLE_MAX) throw new OrgsError(400, "ready_made_title_too_long", GYM_READY_MADE_WORDS.title_too_long);
  const words = tidyGroupMessage(request.words);
  const problem = groupMessageProblem(words);
  if (problem !== null) throw new OrgsError(400, `group_message_${problem}`, GYM_GROUP_MESSAGE_PROBLEM_WORDS[problem]);
  const bad = badWordsIn(words);
  if (bad.length > 0) throw new OrgsError(400, "group_message_bad_words", GYM_GROUP_MESSAGE_WORDS.bad_words(bad));
  return { title, kind: request.kind, words };
}

/** The box's list: the business's own, its country, and whether it takes cards in the app. */
async function listOf(deps: MemberListDeps, gymId: string): Promise<GymReadyMadeList> {
  const [own, country, cards] = await Promise.all([
    repo.ownOf(deps.sql, gymId),
    repo.countryOf(deps.sql, gymId),
    cardsAccountOf(deps.sql, deps.cardsEnvironment ?? null, gymId),
  ]);
  return { own, country, cardsInApp: cards !== null };
}

/** For staff who may send a message. Null when the rate limit has answered. */
export async function readReadyMade(deps: MemberListDeps, userId: string, gymId: string, limit: () => Promise<boolean>): Promise<GymReadyMadeList | null> {
  await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  return await listOf(deps, gymId);
}

/** Save as ready-made: the words under a new title, with their kind. The gym's row is held,
 *  so two saves of one title, or past the most a business keeps, never both go in. */
export async function saveReadyMade(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  request: GymOwnReadyMadeRequest,
  limit: () => Promise<boolean>,
): Promise<{ readyMade: GymReadyMadeList; saved: GymOwnReadyMade } | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const words = checked(request);
  const saved = await deps.sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    if ((await repo.idByTitle(tx, gymId, words.title)) !== null) throw new OrgsError(409, "ready_made_title_taken", GYM_READY_MADE_WORDS.title_taken(words.title));
    if ((await repo.countOf(tx, gymId)) >= GYM_READY_MADE_OWN_MAX) throw new OrgsError(409, "ready_made_full", GYM_READY_MADE_WORDS.full);
    const row = await repo.insertOwn(tx, gymId, userId, words, deps.now());
    // The words are in the message's own row, never in the audit log.
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.ready_made_saved", targetType: "ready_made_message", targetId: row.id, meta: { kind: row.kind } });
    return row;
  });
  return { readyMade: await listOf(deps, gymId), saved };
}

/** Change: the business's own message, found with the business. */
export async function changeReadyMade(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  messageId: string,
  request: GymOwnReadyMadeRequest,
  limit: () => Promise<boolean>,
): Promise<{ readyMade: GymReadyMadeList; saved: GymOwnReadyMade } | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const words = checked(request);
  const saved = await deps.sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    const other = await repo.idByTitle(tx, gymId, words.title);
    if (other !== null && other !== messageId) throw new OrgsError(409, "ready_made_title_taken", GYM_READY_MADE_WORDS.title_taken(words.title));
    const row = await repo.updateOwn(tx, gymId, messageId, words, deps.now());
    if (row === null) throw notFound();
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.ready_made_changed", targetType: "ready_made_message", targetId: row.id, meta: { kind: row.kind } });
    return row;
  });
  return { readyMade: await listOf(deps, gymId), saved };
}

/** Remove: the business's own message, found with the business. */
export async function removeReadyMade(
  deps: MemberListDeps,
  userId: string,
  gymId: string,
  messageId: string,
  limit: () => Promise<boolean>,
): Promise<GymReadyMadeList | null> {
  await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  await deps.sql.begin(async (tx) => {
    if (!(await repo.deleteOwn(tx, gymId, messageId))) throw notFound();
    await insertAudit(tx, { actorUserId: userId, gymId, action: "org.ready_made_removed", targetType: "ready_made_message", targetId: messageId, meta: {} });
  });
  return await listOf(deps, gymId);
}
