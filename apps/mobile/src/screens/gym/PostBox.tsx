import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ImageManipulator } from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import { GYM_POST_DRAFT_MOST, GYM_POST_MAX_PHOTOS, GYM_POST_PHONE_PHOTO_MAX_BYTES, GYM_POST_PHONE_PHOTO_SIDE, PHOTO_REFUSED, START_WORDS, addedGymPostResponseSchema, userProfileResponseSchema, type GymPost } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { ASK_MOST } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { AskAiPhotos, mayShareAiPhotos, turnedOffElsewhere } from "../aiPhotos";
import { fitWithin } from "../food/photo";
import { newRequestKey } from "./classesView";
import { drawnToSend } from "./drawnPhoto";
import { draftFileText, hasWork, photoTrouble, photosLine, postHint, differsFromKept, FIRST_POST_UP, POST_MAY_BE_UP, POST_UP, postAsked, postAsking, readDraftFile, removedAndKept, type DraftPost, type PostPhotoReading } from "./postDraft";
import { PhotoPages } from "./PhotoPages";
import { draftFolder, removeSourcePhoto } from "./postDraftFiles";
import { PostCamera } from "./PostCamera";
import { addOwnPath, canPost, charsLine, couldNotRead, missingThing, pressFailed } from "./updatesView";

// A member writes a post on Updates (spec Part 3 §15.2; ROADMAP Stage 5 17b): words and up to four photos, in a box from
// the bottom of the page. What they wrote is kept on the phone until the server has it, under one key, so a post sent
// again after a lost reply is one post. It is never sent by itself: a post goes up when its writer presses Post. Somebody who
// has not agreed to share photos is asked under the post, before its photos go anywhere (41n).

/** A post of four photos on a slow connection is given this long. */
const SEND_WAIT_MS = 120_000;

/** A photo drawn no longer than 1,080 px on its longest side as a WebP, at the first quality that fits, and rebuilt
 *  by the cleaner. The first drawing turns it the way up the camera said. */
async function drawnForPost(uri: string): Promise<PostPhotoReading> {
  const upright = await ImageManipulator.manipulate(uri).renderAsync();
  const size = fitWithin(upright.width, upright.height, GYM_POST_PHONE_PHOTO_SIDE);
  return await drawnToSend(
    upright,
    (context) => {
      if (size.width !== upright.width || size.height !== upright.height) context.resize(size);
    },
    GYM_POST_PHONE_PHOTO_MAX_BYTES,
  );
}

export interface KeptPost {
  /** The post kept, or null; undefined until the file is read. */
  draft: DraftPost | null | undefined;
  setBody: (body: string) => void;
  /** Puts a cleaned photo on the post: false where there is no room, or its file could not be kept. */
  addPhoto: (base64: string) => Promise<boolean>;
  removePhoto: (name: string) => void;
  photoUri: (name: string) => string;
  /** Each photo as base64, in order; null where one cannot be read. */
  readPhotos: () => Promise<string[] | null>;
  clear: () => void;
  /** It is on its way under its key. */
  markSent: () => void;
  /** The server has said it keeps nothing under its key. */
  markNotSent: () => void;
  /** The key is spent: the post goes under a new one. */
  newKey: () => void;
}

/** One person's unsent post at one place. Each change is written in order. */
export function useKeptPost(me: string | null, gymId: string): KeptPost {
  const [draft, setDraft] = useState<DraftPost | null | undefined>(undefined);
  const now = useRef<DraftPost | null>(null);
  const folder = useRef(me === null ? null : draftFolder(me, gymId));
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(<T,>(work: () => T | Promise<T>): Promise<T> => {
    const next = queue.current.then(work);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    const here = me === null ? null : draftFolder(me, gymId);
    folder.current = here;
    now.current = null;
    setDraft(undefined);
    if (here === null) return undefined;
    let stale = false;
    void here.read().then(
      (text) => {
        if (stale) return;
        const read = readDraftFile(text);
        // A photo whose file has gone is off the post; the rest of it stands.
        const found = read === null ? null : { ...read, photos: read.photos.filter((name) => here.hasPhoto(name)) };
        now.current = found !== null && hasWork(found) ? found : null;
        setDraft(now.current);
      },
      () => {
        if (!stale) setDraft(null);
      },
    );
    return () => {
      stale = true;
    };
  }, [me, gymId]);

  const put = useCallback(
    (next: DraftPost) => {
      const here = folder.current;
      now.current = hasWork(next) ? next : null;
      setDraft(now.current);
      if (here === null) return;
      const empty = now.current === null;
      void inTurn(() => {
        if (empty) here.clear();
        else return here.write(draftFileText(next));
        return undefined;
      }).catch(() => undefined);
    },
    [inTurn],
  );
  const current = (): DraftPost => now.current ?? { postKey: newRequestKey(), body: "", photos: [] };
  // A change after a send whose answer never came.
  const touched = (draft: DraftPost): DraftPost => (draft.sent === true ? { ...draft, changed: true } : draft);
  const photosTouched = (draft: DraftPost): DraftPost => (draft.sent === true ? { ...draft, changed: true, photosChanged: true } : draft);
  const withoutSend = (draft: DraftPost): DraftPost => ({ postKey: draft.postKey, body: draft.body, photos: draft.photos });

  return {
    draft,
    setBody: (body) => {
      put(touched({ ...current(), body }));
    },
    addPhoto: async (base64) => {
      const here = folder.current;
      if (here === null) return false;
      const name = `${newRequestKey()}.webp`;
      if (current().photos.length >= GYM_POST_MAX_PHOTOS) return false;
      try {
        await inTurn(() => {
          here.addPhoto(name, base64);
        });
      } catch {
        return false;
      }
      const had = current();
      if (had.photos.length >= GYM_POST_MAX_PHOTOS) return false;
      put(photosTouched({ ...had, photos: [...had.photos, name] }));
      return true;
    },
    removePhoto: (name) => {
      const had = current();
      put(photosTouched({ ...had, photos: had.photos.filter((p) => p !== name) }));
      const here = folder.current;
      if (here !== null) void inTurn(() => { here.removePhoto(name); }).catch(() => undefined);
    },
    photoUri: (name) => folder.current?.photoUri(name) ?? "",
    readPhotos: async () => {
      const here = folder.current;
      if (here === null) return null;
      const names = now.current?.photos ?? [];
      try {
        return await inTurn(() => Promise.all(names.map((name) => here.readPhoto(name))));
      } catch {
        return null;
      }
    },
    markSent: () => {
      if (now.current !== null) put({ ...now.current, sent: true });
    },
    markNotSent: () => {
      if (now.current !== null) put(withoutSend(now.current));
    },
    newKey: () => {
      if (now.current !== null) put({ ...withoutSend(now.current), postKey: newRequestKey() });
    },
    clear: () => {
      const here = folder.current;
      now.current = null;
      setDraft(null);
      if (here !== null) void inTurn(() => { here.clear(); }).catch(() => undefined);
    },
  };
}

interface PostBoxProps {
  open: boolean;
  gymId: string;
  gymName: string;
  kept: KeptPost;
  /** The gym lets this member post now; otherwise the post can only be read and thrown away. */
  mayPost: boolean;
  onClose: () => void;
  /** A post is up. With no note, the box stays open: it holds words that are not on that post. */
  onPosted: (post: GymPost, note: string | null) => void;
  /** The gym or the person's place in it has changed: the page reads again. */
  onRefused: () => void;
}

export function PostBox({ open, gymId, gymName, kept, mayPost, onClose, onPosted, onRefused }: PostBoxProps) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { height } = useWindowDimensions();
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  // The photo looked at before the post goes up.
  const [viewing, setViewing] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  /** The check refused a photo on the post as it is now, so its writer may ask the staff (44e). */
  const [mayAsk, setMayAsk] = useState(false);
  const refuse = (words: string | null, ask = false) => {
    setRefused(words);
    setMayAsk(ask);
  };
  /** The post waits for Agree (41n): the press it goes on with. */
  const [agreeing, setAgreeing] = useState<{ askStaff: boolean } | null>(null);
  /** Their yes is being saved: the post is held as it is, as while it is sent. */
  const [agreeBusy, setAgreeBusy] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const [discarding, setDiscarding] = useState(false);
  const pressed = useRef(false);
  /** Under 18 by the app's one answer (14e-i): words, and no photos. Null until the server has said; the
   *  photo buttons wait for it, and the server refuses a photo from somebody under 18 whatever this shows. */
  const [minor, setMinor] = useState<boolean | null>(null);
  useEffect(() => {
    if (!open || !mayPost) return;
    let live = true;
    void session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema).then((answer) => {
      if (live) setMinor(answer.kind === "ok" ? answer.data.user.under18 : null);
    });
    return () => {
      live = false;
    };
  }, [open, mayPost, session]);

  // Cleared as it closes: what happens while it is closed is still said when it opens.
  useEffect(() => {
    if (open) return;
    setTrouble(null);
    refuse(null);
    setDiscarding(false);
    setAgreeing(null);
  }, [open]);

  const draft = kept.draft ?? null;
  const body = draft?.body ?? "";
  const photos = draft?.photos ?? [];
  const chars = charsLine(body);
  const room = GYM_POST_MAX_PHOTOS - photos.length;

  const takeIn = async (uris: readonly string[]) => {
    setAdding(true);
    const fresh = uris.slice(0, room);
    let unreadable = 0;
    let tooBig = 0;
    for (const uri of fresh) {
      try {
        const read = await drawnForPost(uri);
        if (!read.ok) {
          if (read.problem === "too_big") tooBig += 1;
          else unreadable += 1;
        } else if (!(await kept.addPhoto(read.base64))) {
          unreadable += 1;
        } else {
          removeSourcePhoto(uri);
        }
      } catch {
        unreadable += 1;
      }
    }
    setAdding(false);
    setTrouble(photoTrouble({ unreadable, tooBig, left: uris.length - fresh.length }));
  };

  const fromGallery = async () => {
    setTrouble(null);
    refuse(null);
    try {
      const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false, allowsMultipleSelection: room > 1, selectionLimit: room });
      if (!picked.canceled) await takeIn(picked.assets.map((asset) => asset.uri));
    } catch {
      setAdding(false);
      setTrouble("Couldn't open your photos. Close the app, open it again, and try once more. Your post is kept.");
    }
  };

  const send = async (askStaff = false) => {
    if (pressed.current || draft === null || me === null) return;
    pressed.current = true;
    setSending(true);
    refuse(null);
    setTrouble(null);
    setAgreeing(null);
    if (photos.length > 0) {
      const may = await mayShareAiPhotos(session, me, "community");
      if (may !== "yes") {
        pressed.current = false;
        setSending(false);
        if (may === "no") setAgreeing({ askStaff });
        else refuse("No connection. Your post is kept. Try again.");
        return;
      }
    }
    const sentBody = draft.body;
    const changed = draft.changed === true;
    const sentBefore = draft.sent === true;
    const pictures = await kept.readPhotos();
    if (pictures === null) {
      pressed.current = false;
      setSending(false);
      refuse("A photo on this post couldn't be read. Take it off and try again.");
      return;
    }
    kept.markSent();
    const answer = await session.signedIn(
      { method: "POST", path: addOwnPath(gymId), body: { postKey: draft.postKey, body: sentBody, photos: pictures, ...(askStaff ? { askStaff } : {}) }, waitMs: SEND_WAIT_MS },
      addedGymPostResponseSchema,
    );
    pressed.current = false;
    setSending(false);
    if (answer.kind === "ok") {
      if (!answer.data.firstKept && changed && differsFromKept({ ...draft, body: sentBody }, answer.data.post)) {
        kept.newKey();
        setTrouble(FIRST_POST_UP);
        onPosted(answer.data.post, null);
        return;
      }
      kept.clear();
      onPosted(answer.data.post, answer.data.post.hidden ? postAsked(gymName) : POST_UP);
      return;
    }
    if (answer.kind === "no_answer") {
      refuse("No connection. Your post is kept. Try again.");
      return;
    }
    const missing = missingThing(answer);
    if (missing === "post") {
      // It went up after a lost reply and was removed since: the words and photos are still theirs to post.
      kept.newKey();
      refuse(removedAndKept(answer.message));
      return;
    }
    if (!sentBefore) kept.markNotSent();
    if (turnedOffElsewhere(session, answer.error)) {
      setAgreeing({ askStaff });
      return;
    }
    refuse(missing !== null ? couldNotRead(404, gymName) : sentBefore && answer.status === 403 ? POST_MAY_BE_UP : pressFailed(answer.message), answer.error === PHOTO_REFUSED);
    if (missing !== null || answer.status === 403) onRefused();
  };

  // Closing waits for the answer: the post's fate is said here. Its wait has an end, and it is kept meanwhile.
  const close = () => {
    if (!sending && !agreeBusy) onClose();
  };

  return (
    <Sheet open={open} title={mayPost ? "Write a post" : draft?.sent === true ? "Your post" : "Your unsent post"} onClose={close}>
      {discarding ? null : <ScrollView
        ref={scroll}
        testID="post-box"
        style={{ maxHeight: height * ASK_MOST }}
        contentContainerStyle={styles.box}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          // Why it did not go, and what can be done, are at the foot: on a small phone that is past the box's edge.
          if (refused !== null) scroll.current?.scrollToEnd({ animated: true });
        }}
      >
        <View pointerEvents={sending || agreeBusy ? "none" : "auto"} style={styles.box}>
          <Field
            label="Your post"
            bare
            disabled={sending || agreeBusy}
            value={body}
            onChange={(next) => {
              refuse(null);
              kept.setBody(next);
            }}
            placeholder={`Share something with ${gymName}`}
            lines={4}
            maxLength={GYM_POST_DRAFT_MOST}
          />
          <Txt kind="small" colour={chars.over ? "badText" : "textSoft"} style={styles.right}>
            {chars.text}
          </Txt>
          {photos.length === 0 ? null : (
            <View style={styles.photos} accessibilityLabel="Photos on this post">
              {photos.map((name, i) => (
                <View key={name} style={styles.photo}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Look at photo ${String(i + 1)} of ${String(photos.length)}`}
                    onPress={() => {
                      setViewing(i);
                    }}
                    style={styles.fill}
                  >
                    <Image testID={`draft-photo-${String(i + 1)}`} source={{ uri: kept.photoUri(name) }} resizeMode="cover" style={styles.fill} accessible={false} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Take photo ${String(i + 1)} off this post`}
                    hitSlop={9}
                    onPress={() => {
                      setTrouble(null);
                      refuse(null);
                      kept.removePhoto(name);
                    }}
                    style={styles.off}
                  >
                    <Icon name="x" size={14} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          {mayPost && minor === true ? (
            <View style={styles.lockRow}>
              <Icon name="lock" size={14} colour="textSoft" />
              <Txt style={styles.noPhotos}>{START_WORDS.noPhotos}</Txt>
            </View>
          ) : null}
          {mayPost && minor !== true ? (
            <View style={styles.photoPart}>
              <View style={styles.adds}>
                <Button label={adding ? "Adding…" : "Add photos"} kind="plain" small icon="image" style={styles.add} disabled={adding || sending || room <= 0} onPress={() => void fromGallery()} />
                <Button label="Take a photo" kind="plain" small icon="camera" style={styles.add} disabled={adding || sending || room <= 0} onPress={() => {
                    setTrouble(null);
                    refuse(null);
                    setCamera(true);
                  }} />
              </View>
              <Txt kind="small" style={styles.right}>
                {photosLine(photos.length)}
              </Txt>
            </View>
          ) : null}
          {trouble === null ? null : <Txt colour="text">{trouble}</Txt>}
          {refused === null ? null : <Txt colour="badText">{refused}</Txt>}
          {mayAsk ? (
            <View style={styles.photoPart}>
              <Button label="Ask the staff to check it" kind="plain" small onPress={() => void send(true)} />
              <Txt kind="small">{postAsking(gymName)}</Txt>
            </View>
          ) : null}
          {refused === null && !mayPost && draft?.sent === true ? <Txt>{POST_MAY_BE_UP}</Txt> : null}
          {/* Not beside the staff's button, where the post would wait for them. */}
          {mayPost && !mayAsk ? <Txt kind="small">{postHint(gymName)}</Txt> : null}
        </View>
      </ScrollView>}
      {discarding ? (
        <View style={styles.box}>
          <Txt colour="text">Discard this post? It can't be brought back.</Txt>
          <View style={styles.answers}>
            <Button
              label="Discard post"
              kind="danger"
              wide
              onPress={() => {
                kept.clear();
                onClose();
              }}
            />
            <Button
              label="Keep it"
              kind="quiet"
              style={styles.middle}
              onPress={() => {
                setDiscarding(false);
              }}
            />
          </View>
        </View>
      ) : agreeing !== null && photos.length > 0 ? (
        <AskAiPhotos
          use="community"
          agree="Agree & Post"
          disabled={adding}
          onBusy={setAgreeBusy}
          onAgreed={() => void send(agreeing.askStaff)}
          onCancel={() => {
            setAgreeing(null);
          }}
        />
      ) : (
        <View style={styles.buttons}>
          {draft !== null && hasWork(draft) ? (
            <Button
              label="Discard"
              kind="quiet"
              disabled={sending || adding}
              onPress={() => {
                setDiscarding(true);
              }}
            />
          ) : null}
          {mayPost ? <Button label="Post" greyOff style={styles.post} busy={sending} disabled={adding || !canPost(body, photos)} onPress={() => void send()} /> : null}
        </View>
      )}
      <PhotoPages
        viewing={viewing === null || photos.length === 0 ? null : { listKey: "draft", ids: photos, index: viewing }}
        photo={(name) => <Image source={{ uri: kept.photoUri(name) }} resizeMode="contain" style={styles.whole} accessible={false} />}
        onIndex={setViewing}
        onClose={() => {
          setViewing(null);
        }}
      />
      <PostCamera
        forPost
        open={camera}
        onPhoto={(uri) => {
          setCamera(false);
          void takeIn([uri]);
        }}
        onClose={() => {
          setCamera(false);
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  photos: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 12, paddingTop: 8, paddingRight: 8 },
  photo: { width: "22.5%", aspectRatio: 1 },
  fill: { width: "100%", height: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: colours.fill },
  whole: { width: "100%", height: "100%" },
  // Over the photo's corner.
  off: {
    position: "absolute",
    top: -8,
    right: -8,
    width: 26,
    height: 26,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.raised,
    alignItems: "center",
    justifyContent: "center",
  },
  photoPart: { gap: 8 },
  adds: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  add: { flexGrow: 1, alignSelf: "auto" },
  right: { textAlign: "right" },
  lockRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: sizes.press },
  noPhotos: { flex: 1 },
  buttons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 20, rowGap: 8 },
  post: { marginLeft: "auto" },
  answers: { gap: 6 },
  middle: { alignSelf: "center" },
});
