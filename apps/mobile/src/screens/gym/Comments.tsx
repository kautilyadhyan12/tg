import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import {
  GYM_POST_COMMENT_DRAFT_MOST,
  GYM_POST_COMMENT_WORDS,
  addedGymPostCommentResponseSchema,
  blockedGymPostCommenterResponseSchema,
  gymPostCommentsResponseSchema,
  reactToGymPostCommentResponseSchema,
  removedGymPostCommentResponseSchema,
  reportedGymPostCommentResponseSchema,
  type GymClockFormat,
  type GymMemberPosting,
  type GymPost,
  type GymPostComment,
  type GymPostCommentReportReason,
  type GymPostReaction,
} from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { ByLine, OptionRow, WriterCircle, type WritingPlace } from "./ByLine";
import { newRequestKey } from "./classesView";
import {
  COMMENT_REPORT_REASONS,
  REPLY_TARGET_GONE,
  canSendComment,
  cannotComment,
  commentBlockPath,
  commentDraftsText,
  commentReactionPath,
  commentRemoveBox,
  commentRemovePath,
  commentReportBox,
  commentReportPath,
  commentRoom,
  COMMENT_MAY_BE_UP,
  differsFromKept,
  dropsAKeptComment,
  REPLY_UP_ABOVE_GONE,
  FIRST_COMMENT_UP,
  KEPT_COMMENTS_FULL,
  commentsPath,
  goneWith,
  hasKeptWords,
  merged,
  readCommentDrafts,
  repliesButton,
  repliesPath,
  withComment,
  withFirstPage,
  withKept,
  type KeptComment,
  type KeptComments,
} from "./commentsView";
import { draftFolder } from "./postDraftFiles";
import { askPicturesAgain } from "./personPictures";
import { Reactions, useBusyIds, writingAction } from "./Reactions";
import { ReportFields } from "./ReportFields";
import { authorName, blockBox, canBlock, couldNotRead, hiddenOwnNote, memberPostAction, postedText, pressFailed, reportNoteLine, withReaction } from "./updatesView";

// Comments and replies on a post (ROADMAP Stage 5 17e; spec Part 3 §15.2): a box from the bottom of Updates. The browser
// has no such screen, so this is the terminal's design, as Instagram's: the words oldest first and the place to write at
// the bottom. What a member writes is kept on the phone until the server has it, under one key, and never sent by itself.

/** One person's unsent comments at one place. Every page open on them shares this, so none writes over another's. */
interface KeptStore {
  folder: ReturnType<typeof draftFolder>;
  now: KeptComments;
  listeners: Set<(drafts: KeptComments) => void>;
  queue: Promise<unknown>;
}
const keptStores = new Map<string, KeptStore>();
/** The writes still going in for a store whose last page has closed. */
const lastWrites = new Map<string, Promise<unknown>>();

function openKeptStore(me: string, gymId: string, listener: (drafts: KeptComments) => void): { store: KeptStore; close: () => void } {
  const key = `${me}:${gymId}`;
  const open = keptStores.get(key);
  const store: KeptStore = open ?? { folder: draftFolder(me, gymId, "comment-draft"), now: {}, listeners: new Set(), queue: Promise.resolve() };
  store.listeners.add(listener);
  if (open === undefined) {
    keptStores.set(key, store);
    // What the last page to close wrote is in the file by the time this is read: draftFolder's writes go in as they are made.
    store.queue = lastWrites.get(key) ?? Promise.resolve();
    store.queue = store.queue
      .then(() => store.folder.read())
      .then(readCommentDrafts, (): KeptComments => ({}))
      .then((read) => {
        store.now = read;
        for (const tell of store.listeners) tell(store.now);
      });
  } else {
    void store.queue.then(() => {
      if (store.listeners.has(listener)) listener(store.now);
    });
  }
  return {
    store,
    close: () => {
      store.listeners.delete(listener);
      if (store.listeners.size === 0) {
        lastWrites.set(key, store.queue);
        keptStores.delete(key);
      }
    },
  };
}

/** One person's unsent comments at one place, one a post. Each change is written in order. */
export function useKeptComments(me: string | null, gymId: string) {
  const [drafts, setDrafts] = useState<KeptComments | undefined>(undefined);
  const store = useRef<KeptStore | null>(null);

  useEffect(() => {
    setDrafts(undefined);
    if (me === null) {
      store.current = null;
      return undefined;
    }
    const opened = openKeptStore(me, gymId, setDrafts);
    store.current = opened.store;
    return opened.close;
  }, [me, gymId]);

  const put = useCallback((postId: string, next: KeptComment | null) => {
    const here = store.current;
    if (here === null) return;
    here.now = withKept(here.now, postId, next);
    for (const tell of here.listeners) tell(here.now);
    const text = commentDraftsText(here.now);
    here.queue = here.queue.then(() => here.folder.write(text)).catch(() => undefined);
  }, []);

  return { drafts, put, of: (postId: string): KeptComment | undefined => store.current?.now[postId] };
}
export type KeptCommentsHook = ReturnType<typeof useKeptComments>;

/** Words on a post that has gone can never be sent: theirs are the first to go when the phone holds too many. */
function markKeptPostGone(put: KeptCommentsHook["put"], of: KeptCommentsHook["of"], postId: string): void {
  const draft = of(postId);
  if (draft !== undefined && draft.postGone !== true) put(postId, { ...draft, postGone: true });
}

export interface CommentsPlace {
  id: string;
  name: string;
  clockFormat: GymClockFormat;
  logoId?: string | null;
}

interface CommentsBoxProps {
  post: GymPost | null;
  place: CommentsPlace;
  gymName: string;
  kept: KeptCommentsHook;
  zone: string;
  onClose: () => void;
  /** The post now has this many more, or fewer, comments shown. */
  onCount: (postId: string, change: number) => void;
  onCommenting: (commenting: GymMemberPosting) => void;
  /** A person was blocked here: the page takes their posts off and reads again. */
  onBlocked: (authorId: string) => void;
  /** The post itself has gone. */
  onPostGone: (postId: string) => void;
}

export function CommentsBox({ post, place, gymName, kept, zone, onClose, onCount, onCommenting, onBlocked, onPostGone }: CommentsBoxProps) {
  // Kept up while a comment is on its way, so it is said here. The wait has an end.
  const [sending, setSending] = useState(false);
  const close = () => {
    if (!sending) onClose();
  };
  return (
    <Sheet open={post !== null} title="Comments" onClose={close}>
      {post === null ? null : (
        <Body key={post.id} post={post} place={place} gymName={gymName} kept={kept} zone={zone} sending={sending} setSending={setSending} onCount={onCount} onCommenting={onCommenting} onBlocked={onBlocked} onPostGone={onPostGone} />
      )}
    </Sheet>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; text: string } | { kind: "ok"; comments: GymPostComment[]; next: string | null; commenting: GymMemberPosting };
interface Under {
  open: boolean;
  busy: boolean;
  failed: boolean;
  comments: GymPostComment[];
  next: string | null;
}
const noneUnder: Under = { open: false, busy: false, failed: false, comments: [], next: null };

type Asking = { kind: "menu" | "report" | "block" | "remove"; comment: GymPostComment };

function Body({
  post,
  place,
  gymName,
  kept,
  zone,
  sending,
  setSending,
  onCount,
  onCommenting,
  onBlocked,
  onPostGone,
}: Omit<CommentsBoxProps, "post" | "onClose"> & { post: GymPost; sending: boolean; setSending: (sending: boolean) => void }) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [under, setUnder] = useState<Readonly<Record<string, Under | undefined>>>({});
  const [more, setMore] = useState<{ busy: boolean; failed: boolean }>({ busy: false, failed: false });
  const reacting = useBusyIds();
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [typing, setTyping] = useState(false);
  const list = useRef<FlatList<GymPostComment>>(null);
  const live = useRef(true);
  const started = useRef(0);
  // How many presses have changed what is on the screen: a read begun before one may not hold it.
  const presses = useRef(0);
  const pressMoved = () => {
    started.current += 1;
    presses.current += 1;
  };
  const pressed = useRef(false);
  const postId = post.id;
  const gymId = place.id;
  const draft = kept.drafts?.[postId];
  const body = draft?.body ?? "";
  const putKept = kept.put;
  const keptNow = useRef(kept.of);
  keptNow.current = kept.of;
  const ofKept = useCallback((id: string) => keptNow.current(id), []);

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: commentsPath(gymId, postId) }, gymPostCommentsResponseSchema);
      if (!live.current || number !== started.current) return;
      if (answer.kind === "ok") {
        const { comments, next, commenting } = answer.data;
        setHeld((h) => ({ kind: "ok", ...withFirstPage(h.kind === "ok" ? h : { comments: [], next: null }, { comments, next }), commenting }));
        onCommenting(commenting);
      } else if (answer.kind === "refused" && answer.error === "post_not_found") {
        onPostGone(postId);
        markKeptPostGone(putKept, ofKept, postId);
        setHeld({ kind: "failed", text: answer.message });
      } else if (answer.kind === "refused" && answer.status === 404) {
        setHeld({ kind: "failed", text: couldNotRead(404, gymName) });
      } else if (!quiet) {
        setHeld({ kind: "failed", text: "Couldn't load the comments." });
      }
    },
    [session, gymId, postId, gymName, putKept, ofKept, onCommenting, onPostGone],
  );

  useEffect(() => {
    live.current = true;
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);

  const changeTop = (fn: (comments: GymPostComment[]) => GymPostComment[]) => {
    setHeld((h) => (h.kind === "ok" ? { ...h, comments: fn(h.comments) } : h));
  };
  const changeUnder = (parentId: string, fn: (u: Under) => Under) => {
    setUnder((all) => ({ ...all, [parentId]: fn(all[parentId] ?? noneUnder) }));
  };
  /** The comment or reply changed wherever it is. */
  const changeOne = (comment: GymPostComment) => {
    if (comment.parentId === null) changeTop((c) => withComment(c, comment));
    else changeUnder(comment.parentId, (u) => ({ ...u, comments: withComment(u.comments, comment) }));
  };
  /** It has gone, for whatever reason: it and what is under it leave the screen. */
  const dropOne = (comment: GymPostComment) => {
    if (comment.parentId === null) {
      changeTop((c) => c.filter((x) => x.id !== comment.id));
    } else {
      const parentId = comment.parentId;
      changeUnder(parentId, (u) => ({ ...u, comments: u.comments.filter((x) => x.id !== comment.id) }));
      changeTop((c) => c.map((x) => (x.id === parentId ? { ...x, replyCount: Math.max(0, x.replyCount - 1) } : x)));
    }
  };

  const showMore = async (next: string) => {
    setMore({ busy: true, failed: false });
    const before = presses.current;
    const answer = await session.signedIn({ method: "GET", path: commentsPath(gymId, postId, next) }, gymPostCommentsResponseSchema);
    if (!live.current) return;
    if (before !== presses.current) {
      setMore({ busy: false, failed: false });
      return;
    }
    if (answer.kind === "ok") {
      setHeld((h) => (h.kind === "ok" ? { ...h, comments: merged(h.comments, answer.data.comments), next: answer.data.next } : h));
      setMore({ busy: false, failed: false });
    } else {
      setMore({ busy: false, failed: true });
    }
  };

  /** `quiet`: a 404 here says nothing, as the person's own reply is up whatever has happened above it. */
  const readReplies = async (parentId: string, after: string | null, { quiet = false, again = false }: { quiet?: boolean; again?: boolean } = {}) => {
    changeUnder(parentId, (u) => ({ ...u, open: true, busy: true, failed: false }));
    const before = presses.current;
    const answer = await session.signedIn({ method: "GET", path: repliesPath(gymId, parentId, after) }, gymPostCommentsResponseSchema);
    if (!live.current) return;
    if (before !== presses.current) {
      // The button is there to press again; a first page, which it would not read again, is read once more.
      changeUnder(parentId, (u) => ({ ...u, busy: false, open: u.open && u.comments.length > 0 }));
      if (after === null && !again) void readReplies(parentId, null, { quiet, again: true });
      return;
    }
    if (answer.kind === "ok") {
      changeUnder(parentId, (u) => ({ ...u, busy: false, comments: merged(u.comments, answer.data.comments), next: answer.data.next }));
    } else if (answer.kind === "refused" && answer.status === 404 && quiet) {
      changeUnder(parentId, (u) => ({ ...u, busy: false }));
    } else if (answer.kind === "refused" && answer.status === 404) {
      void load(true);
      changeUnder(parentId, (u) => ({ ...u, busy: false, open: false }));
      changeTop((c) => c.filter((x) => x.id !== parentId));
      setSaid({ text: GYM_POST_COMMENT_WORDS.not_found, bad: false });
    } else changeUnder(parentId, (u) => ({ ...u, busy: false, failed: true }));
  };

  const readRepliesAgain = async (parentId: string) => {
    const before = presses.current;
    const answer = await session.signedIn({ method: "GET", path: repliesPath(gymId, parentId) }, gymPostCommentsResponseSchema);
    if (!live.current) return;
    // A press since: what is on the screen holds it, and this read may not.
    if (before !== presses.current) return;
    if (answer.kind === "ok") changeUnder(parentId, (u) => ({ ...u, comments: answer.data.comments, next: answer.data.next }));
    else if (answer.kind === "refused" && answer.status === 404) changeUnder(parentId, (u) => ({ ...u, comments: [], next: null, open: false }));
  };

  /** A press found the comment gone: it leaves the screen, and the page's count is put right by its next read. */
  const foundGone = (comment: GymPostComment) => {
    pressMoved();
    dropOne(comment);
    onCount(postId, -goneWith(comment));
    setSaid({ text: GYM_POST_COMMENT_WORDS.not_found, bad: false });
  };

  const onReact = async (comment: GymPostComment, tapped: GymPostReaction) => {
    const next = withReaction(comment, tapped);
    reacting.add(comment.id);
    setSaid(null);
    pressMoved();
    changeOne(next);
    const answer = await session.signedIn({ method: "PUT", path: commentReactionPath(gymId, comment.id), body: { reaction: next.mine } }, reactToGymPostCommentResponseSchema);
    if (!live.current) return;
    reacting.remove(comment.id);
    pressMoved();
    if (answer.kind === "ok") {
      changeOne({ ...next, reactions: answer.data.reactions, mine: answer.data.mine });
    } else if (answer.kind === "refused" && answer.status === 404) {
      foundGone(comment);
    } else {
      changeOne(comment);
      setSaid({ text: answer.kind === "refused" ? answer.message : "Couldn't save your reaction. Please try again.", bad: true });
      // The press may have reached the server with only its answer lost: the server says what it holds.
      if (answer.kind === "no_answer") {
        void load(true);
        if (comment.parentId !== null) void readRepliesAgain(comment.parentId);
      }
    }
  };

  const setDraft = (next: Partial<KeptComment>) => {
    const had = kept.of(postId);
    if (had === undefined && dropsAKeptComment(kept.drafts ?? {}, postId)) setSaid({ text: KEPT_COMMENTS_FULL, bad: true });
    const base: KeptComment = had ?? { commentKey: newRequestKey(), body: "", replyTo: null };
    // A change after a send whose answer never came: the server would answer with it as it first was.
    kept.put(postId, { ...base, ...next, ...(base.sent === true ? { changed: true, ...("replyTo" in next ? { replyMoved: true } : {}) } : {}) });
  };

  const commenting = held.kind === "ok" ? held.commenting : null;
  const blocked = commenting === null ? null : cannotComment(commenting, gymName);
  const room = commentRoom(body);

  const send = async () => {
    const mine = kept.of(postId);
    if (pressed.current || mine === undefined || !canSendComment(mine.body)) return;
    pressed.current = true;
    setSending(true);
    setSaid(null);
    const changed = mine.changed === true;
    const sentBefore = mine.sent === true;
    kept.put(postId, { ...mine, sent: true });
    const answer = await session.signedIn(
      { method: "POST", path: commentsPath(gymId, postId), body: { commentKey: mine.commentKey, body: mine.body.trim(), ...(mine.replyTo === null ? {} : { replyTo: mine.replyTo.id }) } },
      addedGymPostCommentResponseSchema,
    );
    pressed.current = false;
    setSending(false);
    if (answer.kind === "ok") {
      const { comment, firstKept } = answer.data;
      pressMoved();
      if (!firstKept && changed && differsFromKept(mine, comment)) {
        // An earlier send made it, as it first was. What they have written since is theirs, under a key of its own.
        kept.put(postId, { commentKey: newRequestKey(), body: mine.body, replyTo: mine.replyTo });
        setSaid({ text: FIRST_COMMENT_UP, bad: false });
      } else {
        kept.put(postId, null);
      }
      if (firstKept) onCount(postId, 1);
      if (comment.parentId === null) {
        changeTop((c) => merged(c, [comment]));
        if (live.current) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 0);
      } else {
        const parentId = comment.parentId;
        if (firstKept) changeTop((c) => c.map((x) => (x.id === parentId ? { ...x, replyCount: x.replyCount + 1 } : x)));
        changeUnder(parentId, (u) => ({ ...u, open: true, comments: merged(u.comments, [comment]) }));
        if ((under[parentId]?.comments.length ?? 0) === 0) void readReplies(parentId, null, { quiet: !firstKept });
        // Sent again, it is answered with the reply though the comment above has gone from this person's screen.
        if (!firstKept && held.kind === "ok" && !held.comments.some((c) => c.id === parentId)) setSaid({ text: REPLY_UP_ABOVE_GONE, bad: false });
      }
      return;
    }
    if (answer.kind === "no_answer") {
      setSaid({ text: "No connection. Your comment is kept. Try again.", bad: true });
      return;
    }
    const now = kept.of(postId);
    const clean: KeptComment | null = now === undefined ? null : { commentKey: now.commentKey, body: now.body, replyTo: now.replyTo };
    if (answer.error === "comment_not_found") {
      // What it answers has gone, or it went up after a lost reply and was removed since: the words are still theirs.
      if (clean !== null) kept.put(postId, { ...clean, commentKey: newRequestKey(), replyTo: null });
      setSaid({ text: mine.replyTo === null ? `${answer.message} Press Send to post it again.` : REPLY_TARGET_GONE, bad: true });
      void load(true);
      return;
    }
    // Refused after an earlier send whose answer never came: that send may still have made it.
    if (clean !== null && !sentBefore) kept.put(postId, clean);
    if (answer.error === "post_not_found") {
      onPostGone(postId);
      markKeptPostGone(putKept, ofKept, postId);
    }
    setSaid({ text: answer.status === 404 && answer.error !== "post_not_found" ? couldNotRead(404, gymName) : pressFailed(answer.message), bad: true });
    if (answer.status === 403 || answer.status === 404) void load(true);
  };

  const replyTo = (comment: GymPostComment) => {
    setSaid(null);
    setTyping(true);
    setDraft({ replyTo: { id: comment.id, name: authorName(comment, gymName) } });
  };

  const row = (comment: GymPostComment) => (
    <CommentRow
      comment={comment}
      place={place}
      gymName={gymName}
      posted={postedText(comment.createdAt, new Date(), zone, place.clockFormat)}
      busy={reacting.has(comment.id)}
      canReply={commenting === "on"}
      onReact={(r) => void onReact(comment, r)}
      onReply={() => {
        replyTo(comment);
      }}
      onMenu={() => {
        setAsking({ kind: "menu", comment });
      }}
    />
  );

  const { height } = useWindowDimensions();

  return (
    <>
      {held.kind === "loading" ? (
        <Txt kind="small">Loading…</Txt>
      ) : held.kind === "failed" ? (
        <View style={styles.gap}>
          <Txt colour="badText">{held.text}</Txt>
          <Button
            label="Try again"
            kind="plain"
            small
            onPress={() => {
              setHeld({ kind: "loading" });
              void load(false);
            }}
          />
        </View>
      ) : (
        <FlatList
          ref={list}
          testID="comments-list"
          style={styles.list}
          keyboardShouldPersistTaps="handled"
          data={held.comments}
          keyExtractor={(c) => c.id}
          ListEmptyComponent={
            <Txt kind="strong" style={styles.none}>
              {blocked === null ? "No comments yet. Write the first one." : "No comments yet."}
            </Txt>
          }
          renderItem={({ item: comment, index }) => {
            const u = under[comment.id] ?? noneUnder;
            const shown = u.open;
            return (
              <View testID={`comment-${comment.id}`} style={[styles.comment, index === 0 ? null : styles.rule]}>
                {row(comment)}
                {comment.replyCount > 0 || u.comments.length > 0 ? (
                  <View>
                    <Button
                      label={repliesButton(comment.replyCount, shown)}
                      kind="link"
                      busy={u.busy && u.comments.length === 0}
                      onPress={() => {
                        if (shown) changeUnder(comment.id, (x) => ({ ...x, open: false }));
                        else if (u.comments.length === 0) void readReplies(comment.id, null);
                        else changeUnder(comment.id, (x) => ({ ...x, open: true }));
                      }}
                      style={styles.replies}
                    />
                    {!shown ? null : (
                      // Beside a thin line down from the comment they answer.
                      <View style={styles.under}>
                        {u.comments.map((reply) => (
                          <View key={reply.id} testID={`comment-${reply.id}`} style={styles.reply}>
                            {row(reply)}
                          </View>
                        ))}
                        {u.next !== null ? <Button label="Show more replies" kind="link" busy={u.busy} onPress={() => void readReplies(comment.id, u.next)} style={styles.start} /> : null}
                        {u.failed ? <Txt colour="badText">Couldn't load the replies.</Txt> : null}
                      </View>
                    )}
                  </View>
                ) : null}
              </View>
            );
          }}
          ListFooterComponent={
            held.next === null ? null : (
              <View style={styles.middle}>
                <Button label="Show more comments" kind="plain" small busy={more.busy} onPress={() => void showMore(held.next ?? "")} />
                {more.failed ? <Txt colour="badText">Couldn't load more.</Txt> : null}
              </View>
            )
          }
        />
      )}
      {said === null ? null : (
        <View testID="comments-said">
          <Txt colour={said.bad ? "badText" : "text"}>{said.text}</Txt>
        </View>
      )}
      {held.kind !== "ok" ? null : blocked !== null ? (
        <View style={[styles.gap, styles.foot]}>
          <View testID="comments-closed">
            <Txt colour="text">{blocked}</Txt>
          </View>
          {!hasKeptWords(draft) ? null : (
            <View style={styles.gap}>
              <Txt kind="small">{draft?.sent === true ? COMMENT_MAY_BE_UP : "Your unsent comment"}</Txt>
              <ScrollView style={{ maxHeight: height * 0.2 }}>
                <Txt colour="text">{body}</Txt>
              </ScrollView>
              <Button
                label="Discard"
                kind="quiet"
                onPress={() => {
                  kept.put(postId, null);
                }}
                style={styles.start}
              />
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.write, styles.foot]} pointerEvents={sending ? "none" : "auto"}>
          {draft?.replyTo == null ? null : (
            <View style={styles.replying}>
              <Txt kind="small" numberOfLines={1} colour="text" style={[styles.grow, styles.semibold]}>
                <Txt kind="small" colour="orange" style={styles.semibold}>
                  {"Replying to "}
                </Txt>
                {draft.replyTo.name}
              </Txt>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Stop replying to ${draft.replyTo.name}`}
                hitSlop={10}
                onPress={() => {
                  setDraft({ replyTo: null });
                }}
              >
                <Icon name="x" size={16} colour="textSoft" />
              </Pressable>
            </View>
          )}
          <View style={styles.writeRow}>
            <View style={styles.grow}>
              <Field
                key={draft?.replyTo?.id ?? "comment"}
                label="Your comment"
                bare
                value={body}
                onChange={(next) => {
                  setSaid((was) => (was?.text === KEPT_COMMENTS_FULL ? was : null));
                  setDraft({ body: next });
                }}
                placeholder={draft?.replyTo == null ? "Write a comment" : `Reply to ${draft.replyTo.name}`}
                lines={2}
                maxLength={GYM_POST_COMMENT_DRAFT_MOST}
                ready={typing}
              />
            </View>
            <Button label="Send" greyOff style={styles.send} busy={sending} disabled={!canSendComment(body)} onPress={() => void send()} />
          </View>
          {room.text === null ? null : (
            <Txt kind="small" colour={room.over ? "badText" : "textSoft"} style={styles.right}>
              {room.text}
            </Txt>
          )}
        </View>
      )}
      <CommentAsk
        asking={asking}
        setAsking={setAsking}
        gymId={gymId}
        gymName={gymName}
        onRemoved={(comment) => {
          pressMoved();
          dropOne(comment);
          onCount(postId, -goneWith(comment));
        }}
        onReported={(comment) => {
          pressMoved();
          changeOne({ ...comment, reported: true });
        }}
        onBlocked={(comment) => {
          const authorId = comment.authorId;
          if (authorId === null) return;
          pressMoved();
          const keep = (c: GymPostComment) => !(c.fromMember && c.authorId === authorId);
          // A kept reply to that person answers nobody now.
          const answering = kept.of(postId)?.replyTo?.id;
          const shownNow = [...(held.kind === "ok" ? held.comments : []), ...Object.values(under).flatMap((u) => u?.comments ?? [])];
          if (answering !== undefined && shownNow.some((c) => c.id === answering && !keep(c))) setDraft({ replyTo: null });
          changeTop((all) => all.filter(keep));
          setUnder((all) => Object.fromEntries(Object.entries(all).map(([id, u]) => [id, u === undefined ? u : { ...u, comments: u.comments.filter(keep).map((c) => (c.replyingTo === comment.author.name ? { ...c, replyingTo: null } : c)) }])));
          onBlocked(authorId);
          askPicturesAgain(gymId);
          void load(true);
          // What stays may name them or count their reaction: each open list is read as the server says it now.
          for (const [id, u] of Object.entries(under)) if (u !== undefined && u.comments.length > 0 && id !== comment.id) void readRepliesAgain(id);
        }}
        onGone={foundGone}
      />
    </>
  );
}

function CommentRow({
  comment,
  place,
  gymName,
  posted,
  busy,
  canReply,
  onReact,
  onReply,
  onMenu,
}: {
  comment: GymPostComment;
  place: WritingPlace;
  gymName: string;
  posted: string;
  busy: boolean;
  canReply: boolean;
  onReact: (reaction: GymPostReaction) => void;
  onReply: () => void;
  onMenu: () => void;
}) {
  const hidden = hiddenOwnNote(comment, gymName);
  const name = authorName(comment, gymName);
  const hasMenu = memberPostAction(comment) !== null || canBlock(comment);
  const [picking, setPicking] = useState(false);
  return (
    <View style={styles.row}>
      <WriterCircle writing={comment} place={place} gymName={gymName} size={comment.parentId === null ? 36 : 30} />
      <View style={styles.grow}>
        <ByLine writing={comment} gymName={gymName} posted={posted} beside={sizes.edge * 2 + (comment.parentId === null ? 46 : 85)} testID={`comment-by-${comment.id}`} menuSay={`More about this comment by ${name}`} {...(hasMenu ? { onMenu } : {})} />
        {hidden === null ? null : (
          <Txt kind="small" colour="orange" style={styles.semibold}>
            {hidden}
          </Txt>
        )}
        <Txt colour="text" style={styles.words}>
          {comment.replyingTo === null ? null : (
            <Txt colour="orange" style={[styles.words, styles.semibold]}>{`${comment.replyingTo} `}</Txt>
          )}
          {comment.body}
        </Txt>
        <View style={styles.actions}>
          <Reactions item={comment} what="comment" busy={busy} onReact={onReact} onPicking={setPicking} />
          {picking || !canReply ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${name}`} onPress={onReply} style={writingAction.row}>
              <Txt kind="small" colour="textSoft" style={styles.semibold}>
                Reply
              </Txt>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

type Step = { kind: "ask" } | { kind: "busy" } | { kind: "done"; text: string } | { kind: "failed"; text: string };

/** What can be done about one comment, then Remove, Report or Block asked in the middle box, which says what happened. */
function CommentAsk({
  asking,
  setAsking,
  gymId,
  gymName,
  onRemoved,
  onReported,
  onBlocked,
  onGone,
}: {
  asking: Asking | null;
  setAsking: (next: Asking | null) => void;
  gymId: string;
  gymName: string;
  onRemoved: (comment: GymPostComment) => void;
  onReported: (comment: GymPostComment) => void;
  onBlocked: (comment: GymPostComment) => void;
  onGone: (comment: GymPostComment) => void;
}) {
  const { session } = useSession();
  const [step, setStep] = useState<Step>({ kind: "ask" });
  const [reason, setReason] = useState<GymPostCommentReportReason | null>(null);
  const [note, setNote] = useState("");
  const open = useRef<Asking | null>(null);
  open.current = asking;

  useEffect(() => {
    setStep({ kind: "ask" });
    setReason(null);
    setNote("");
  }, [asking]);

  const close = () => {
    setAsking(null);
  };
  if (asking === null) return <Sheet open={false} title="" place="middle" onClose={close}>{null}</Sheet>;
  const { comment, kind } = asking;

  if (kind === "menu") {
    const action = memberPostAction(comment);
    return (
      <Sheet open title={authorName(comment, gymName)} place="middle" onClose={close}>
        <View testID="comment-menu">
          {action === "remove" ? <OptionRow first icon="trash" label={comment.parentId === null ? "Remove comment" : "Remove reply"} onPress={() => { setAsking({ kind: "remove", comment }); }} /> : null}
          {action === "report" ? <OptionRow first icon="flag" label="Report" onPress={() => { setAsking({ kind: "report", comment }); }} /> : null}
          {action === "reported" ? <OptionRow first icon="flag" label="Reported" colour="textFaint" onPress={null} /> : null}
          {canBlock(comment) ? <OptionRow first={action === null} icon="ban" label={`Block ${authorName(comment, gymName)}`} onPress={() => { setAsking({ kind: "block", comment }); }} /> : null}
        </View>
      </Sheet>
    );
  }

  const remove = kind === "remove" ? commentRemoveBox(comment) : null;
  const blockAsk = kind === "block" ? blockBox(comment, gymName) : null;
  const report = commentReportBox(gymName);
  const room = reportNoteLine(note);
  const title = remove?.title ?? blockAsk?.title ?? report.title;
  const working = step.kind === "busy";

  const send = async () => {
    const mine = asking;
    setStep({ kind: "busy" });
    const answer =
      kind === "remove"
        ? await session.signedIn({ method: "DELETE", path: commentRemovePath(gymId, comment.id) }, removedGymPostCommentResponseSchema)
        : kind === "block"
          ? await session.signedIn({ method: "PUT", path: commentBlockPath(gymId, comment.id) }, blockedGymPostCommenterResponseSchema)
          : await session.signedIn({ method: "POST", path: commentReportPath(gymId, comment.id), body: note.trim() === "" ? { reason } : { reason, note: note.trim() } }, reportedGymPostCommentResponseSchema);
    const here = open.current === mine;
    const missing = answer.kind === "refused" && answer.error === "comment_not_found";
    // A removal sent again after a lost reply finds it already gone: it was removed.
    if (answer.kind === "ok" || (missing && kind === "remove")) {
      if (kind === "remove") onRemoved(comment);
      else if (kind === "block") onBlocked(comment);
      else onReported(comment);
      if (here) setStep({ kind: "done", text: remove?.done ?? blockAsk?.done ?? report.done });
      return;
    }
    if (missing) onGone(comment);
    if (here) setStep({ kind: "failed", text: pressFailed(answer.kind === "refused" ? answer.message : null) });
  };

  return (
    <Sheet open title={title} place="middle" onClose={close}>
      {step.kind === "done" ? (
        <View testID="comment-ask-done" style={styles.gap}>
          <Txt colour="goodText">{step.text}</Txt>
          <Button label="Done" kind="quiet" style={styles.middle} onPress={close} />
        </View>
      ) : (
        <View testID="comment-ask" style={styles.gap}>
          {kind === "report" ? (
            <ReportFields line={report.line} noteLabel={report.noteLabel} notePlaceholder={report.notePlaceholder} reasons={COMMENT_REPORT_REASONS} reason={reason} onReason={setReason} note={note} onNote={setNote} disabled={working} />
          ) : (
            <View style={styles.lines}>
              {(remove === null ? (blockAsk?.lines ?? []) : [remove.line]).map((line) => (
                <Txt key={line} colour="text">
                  {line}
                </Txt>
              ))}
            </View>
          )}
          {step.kind === "failed" ? <Txt colour="badText">{step.text}</Txt> : null}
          <View style={styles.buttons}>
            <Button
              label={remove?.confirm ?? blockAsk?.confirm ?? report.confirm}
              kind={kind === "remove" ? "danger" : "main"}
              wide
              greyOff
              busy={working}
              disabled={kind === "report" && (reason === null || room.over)}
              onPress={() => void send()}
            />
            <Button label={remove?.cancel ?? blockAsk?.cancel ?? report.cancel} kind="quiet" style={styles.middle} disabled={working} onPress={close} />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { flexShrink: 1 },
  gap: { gap: 10 },
  lines: { gap: 8 },
  none: { textAlign: "center", paddingVertical: 24 },
  grow: { flex: 1 },
  semibold: { fontFamily: fonts.semibold },
  start: { alignSelf: "flex-start" },
  middle: { alignSelf: "center", alignItems: "center", gap: 8 },
  right: { textAlign: "right" },
  comment: { paddingTop: 14, paddingBottom: 4 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  replies: { alignSelf: "flex-start", marginLeft: 42 },
  under: { marginLeft: 17, paddingLeft: 28, borderLeftWidth: 1, borderLeftColor: colours.lineStrong },
  reply: { paddingTop: 8 },
  row: { flexDirection: "row", gap: 10 },
  words: { fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 22 },
  // The box to write in never moves: under the list, on a line of its own.
  foot: { borderTopWidth: 1, borderTopColor: colours.line, paddingTop: 12 },
  write: { gap: 8 },
  writeRow: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  // Level with the foot of the box, however many lines it has grown to.
  send: { alignSelf: "flex-end" },
  replying: { flexDirection: "row", alignItems: "center", gap: 8 },
  buttons: { gap: 6 },
});
