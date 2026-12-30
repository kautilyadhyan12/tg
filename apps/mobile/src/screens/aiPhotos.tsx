import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Switch, View } from "react-native";
import { AI_PHOTO_USES, AI_PHOTOS_NOT_AGREED, AI_PHOTOS_PATH, AI_PHOTOS_VERSION, AI_PHOTOS_WORDS, aiPhotosResponseSchema, type AiPhotoUse, type AiPhotosResponse } from "@app/shared";
import { appVersion } from "../appExtra";
import { Button } from "../look/Button";
import { colours } from "../look/colours";
import { Txt } from "../look/Txt";
import type { Session } from "../session/session";
import { useSession } from "../session/SessionProvider";
import { NO_ANSWER } from "./SignIn";

// AI Photo Analysis (ROADMAP Stage 5 item 41n; Kd, 2026-12-30): a photo goes to OpenAI only once its person has agreed. They
// are asked under the photo itself, the first time, in the words of what it is for: a meal's or a label's before it is read;
// their own before it is saved or a post's before it goes up, one yes for the two. Settings turns each off and on. The server holds the answer and refuses a photo without it; this
// phone keeps only what the server last said, for this sign-in, so that nobody is asked twice.

const known = new WeakMap<Session, { userId: string; now: AiPhotosResponse }>();

/** What the server last said of this person; null where it has not been asked. */
export function knownAiPhotos(session: Session, userId: string, use: AiPhotoUse): boolean | null {
  const held = known.get(session);
  return held !== undefined && held.userId === userId ? held.now[use] : null;
}

/** May this person's photo go, for this use? "no": they are asked first. A yes already known is not asked of the server again: it refuses the
 *  photo itself where the person has turned it off on another phone (`turnedOffElsewhere`). */
export async function mayShareAiPhotos(session: Session, userId: string, use: AiPhotoUse): Promise<"yes" | "no" | "no_answer"> {
  if (knownAiPhotos(session, userId, use) === true) return "yes";
  const answer = await session.signedIn({ method: "GET", path: AI_PHOTOS_PATH }, aiPhotosResponseSchema);
  if (answer.kind !== "ok") return "no_answer";
  known.set(session, { userId, now: answer.data });
  return answer.data[use] ? "yes" : "no";
}

/** True where the server refused a photo because its person has not agreed; what was known is then forgotten. */
export function turnedOffElsewhere(session: Session, error: string): boolean {
  if (error !== AI_PHOTOS_NOT_AGREED) return false;
  known.delete(session);
  return true;
}

/** Keeps the person's answer on the server: what it then holds, or what to say. */
async function saveAiPhotos(session: Session, userId: string, use: AiPhotoUse, allowed: boolean): Promise<AiPhotosResponse | string> {
  const body = allowed ? { use, allowed, wordingVersion: AI_PHOTOS_VERSION, appVersion: appVersion() } : { use, allowed, appVersion: appVersion() };
  const answer = await session.signedIn({ method: "PUT", path: AI_PHOTOS_PATH, body }, aiPhotosResponseSchema);
  if (answer.kind !== "ok") return answer.kind === "refused" ? answer.message : NO_ANSWER;
  known.set(session, { userId, now: answer.data });
  return answer.data;
}

/** Under the photo, before it goes anywhere: what is shared, with whom and why, the button that agrees and goes on, and
 *  Cancel, which sends nothing. */
export function AskAiPhotos({ use, agree, onAgreed, onCancel }: { use: AiPhotoUse; agree: string; onAgreed: () => void; onCancel: () => void }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const press = async () => {
    if (me === null || busy) return;
    setBusy(true);
    setFailed(null);
    const saved = await saveAiPhotos(session, me, use, true);
    if (!live.current) return;
    setBusy(false);
    if (typeof saved === "string") setFailed(saved);
    else onAgreed();
  };
  return (
    <View testID="ai-photos-ask" accessibilityLiveRegion="polite" style={styles.ask}>
      <Txt colour="text" style={styles.centre}>
        {AI_PHOTOS_WORDS.ask[use]}
      </Txt>
      {failed === null ? null : (
        <Txt kind="small" colour="badText" style={styles.centre}>
          {failed}
        </Txt>
      )}
      <Button label={agree} wide busy={busy} onPress={() => void press()} />
      <Button label="Cancel" kind="quiet" style={styles.middle} disabled={busy} onPress={onCancel} />
    </View>
  );
}

type Setting = { kind: "loading" } | { kind: "failed" } | { kind: "ok"; now: AiPhotosResponse };

/** The person's answers as Settings reads them, and a switch's press. */
export function useAiPhotosSetting() {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [now, setNow] = useState<Setting>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // Raised by each read and each press, so an answer still on its way is never shown over a newer one.
  const newest = useRef(0);
  const live = useRef(true);
  const load = useCallback(async () => {
    if (me === null) return;
    newest.current += 1;
    const mine = newest.current;
    const answer = await session.signedIn({ method: "GET", path: AI_PHOTOS_PATH }, aiPhotosResponseSchema);
    if (!live.current || mine !== newest.current) return;
    if (answer.kind === "ok") {
      known.set(session, { userId: me, now: answer.data });
      setNow({ kind: "ok", now: answer.data });
    } else setNow((was) => (was.kind === "ok" ? was : { kind: "failed" }));
  }, [session, me]);
  useEffect(() => {
    live.current = true;
    void load();
    // Another phone may have changed it.
    const back = AppState.addEventListener("change", (next) => {
      if (next === "active") void load();
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);
  const flip = async (use: AiPhotoUse, allowed: boolean) => {
    if (me === null || busy) return;
    newest.current += 1;
    setBusy(true);
    setSaid(null);
    const saved = await saveAiPhotos(session, me, use, allowed);
    newest.current += 1;
    if (!live.current) return;
    setBusy(false);
    if (typeof saved !== "string") {
      setNow({ kind: "ok", now: saved });
      return;
    }
    setSaid(saved);
    // The save may have reached the server: the switch shows what the server holds.
    void load();
  };
  return { now, busy, said, load, flip };
}

/** Settings' two switches. They show only the server's last answer; not known, there is no switch to read wrongly. */
export function AiPhotosSwitches({ now, busy, said, load, flip }: ReturnType<typeof useAiPhotosSetting>) {
  if (now.kind === "loading") return null;
  if (now.kind === "failed") {
    return (
      <View style={styles.between}>
        <Txt kind="small" style={styles.grow}>
          Couldn’t load this setting.
        </Txt>
        <Button label="Try again" kind="link" say={`Try ${AI_PHOTOS_WORDS.title} again`} onPress={() => void load()} />
      </View>
    );
  }
  return (
    <View style={styles.setting}>
      {AI_PHOTO_USES.map((use) => (
        <View key={use} style={styles.between}>
          <View style={styles.grow}>
            <Txt kind="h3">{AI_PHOTOS_WORDS.setting[use].label}</Txt>
            <Txt kind="small">{now.now[use] ? AI_PHOTOS_WORDS.setting[use].on : AI_PHOTOS_WORDS.off}</Txt>
          </View>
          <Switch
            testID={`switch-ai-${use}`}
            accessibilityLabel={`${AI_PHOTOS_WORDS.title}, ${AI_PHOTOS_WORDS.setting[use].label}`}
            value={now.now[use]}
            disabled={busy}
            onValueChange={(allowed) => void flip(use, allowed)}
            trackColor={{ false: colours.lineStrong, true: colours.orange }}
            thumbColor={colours.text}
          />
        </View>
      ))}
      {said === null ? null : (
        <Txt kind="small" colour="badText">
          {said}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { gap: 10 },
  centre: { textAlign: "center" },
  middle: { alignSelf: "center" },
  grow: { flex: 1 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  setting: { gap: 14 },
});
