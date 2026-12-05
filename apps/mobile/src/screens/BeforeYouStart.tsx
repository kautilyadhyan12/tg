import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  DISCLAIMER_WORDINGS,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
  TURNED_AWAY_HOURS,
  dateBoxOrder,
  dateBoxWhole,
  dateOfBirthText,
  startResponseSchema,
  typedDateOfBirth,
  under18On,
  userProfileResponseSchema,
} from "@app/shared";
import { appVersion } from "../appExtra";
import { CopyContext } from "./ThisCopy";
import { Button } from "../look/Button";
import { Card, Logo } from "../look/Card";
import { colours, orangeGradient, sizes } from "../look/colours";
import { Icon } from "../look/Icon";
import { Tick } from "../look/Tick";
import { fonts, Txt } from "../look/Txt";
import { phoneLanguageTag, phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import type { KeyStore } from "../session/session";
import { legalUrl, type LegalPage } from "./legalLinks";
import { NO_ANSWER } from "./SignIn";

// "Before you start" (RULINGS 2026-09-14; ROADMAP Stage 5 items 12c and 14e-i): the date of birth, the
// fitness notice and "I agree", the first screen after sign-in. Nothing of the app is shown until the
// server holds all of it in today's words; once it has said so, the mark is kept with the sign-in on the
// phone, so the app opens with no internet. The date and the ticks go to the server together on Continue,
// so nothing is kept before the server knows the age, and somebody under
// the app's age is turned away there: the account is gone, and this phone shows only the sorry for a day.
// No line names the app's age before a date is given (Google Play's neutral age screen).

export { START_VERSION };
const noteWords = DISCLAIMER_WORDINGS.sign_up[CURRENT_DISCLAIMER_VERSION.sign_up];
if (noteWords === undefined) throw new Error(`no words for the sign-up note ${CURRENT_DISCLAIMER_VERSION.sign_up}`);
export const NOTE_WORDS = noteWords;

/** How long the server is waited for before the screen is shown anyway, ready to fill in. */
export const NOTE_CHECK_WAIT_MS = 3_000;

type Phase = "checking" | "ask" | "through";

/** The tabs, once the server has said this person gave everything Before you start asks; until then, the screen. */
export function SignUpNoteGate({ turnedAway, children }: { turnedAway: KeyStore; children: ReactNode }) {
  const { session } = useSession();
  const [phase, setPhase] = useState<Phase>(() => (session.signUpNote() === START_VERSION ? "through" : "checking"));
  const [offline, setOffline] = useState(false);
  // Asked once, when this person's app opens; its answer counts even after the screen is shown.
  const [checkServer] = useState(phase === "checking");

  useEffect(() => {
    if (!checkServer) return;
    // Left by a sign-out or another person while the server was away: its answer is nobody's.
    const run = { live: true };
    const shown = setTimeout(() => {
      if (run.live) setPhase((now) => (now === "checking" ? "ask" : now));
    }, NOTE_CHECK_WAIT_MS);
    void (async () => {
      const answer = await session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema);
      if (!run.live) return;
      if (answer.kind === "ok" && answer.data.user.signUpDisclaimerAgreed) {
        setPhase("through");
        await session.keepSignUpNote(START_VERSION);
        return;
      }
      setOffline(answer.kind !== "ok");
      setPhase((now) => (now === "through" ? now : "ask"));
    })();
    return () => {
      run.live = false;
      clearTimeout(shown);
    };
  }, [checkServer, session]);

  if (phase === "through") return <>{children}</>;
  if (phase === "checking") return <View style={styles.page} />;
  return (
    <BeforeYouStart
      problemAtStart={offline ? NO_ANSWER : ""}
      turnedAway={turnedAway}
      onThrough={() => {
        setPhase("through");
      }}
    />
  );
}

/** Today on the phone's own calendar, 'YYYY-MM-DD'. */
function phoneToday(): string {
  const now = new Date();
  return `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function BeforeYouStart({
  problemAtStart,
  turnedAway,
  onThrough,
}: {
  problemAtStart: string;
  turnedAway: KeyStore;
  onThrough: () => void;
}) {
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const order = dateBoxOrder(phoneLanguageTag());
  const boxRefs = useRef<Partial<Record<"day" | "month" | "year", TextInput | null>>>({});
  const [noteTicked, setNoteTicked] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [parentAgreed, setParentAgreed] = useState(false);
  /** The server said under 18 where the phone's own day did not (a birthday across time zones). */
  const [parentAsked, setParentAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(problemAtStart);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    setProblem(problemAtStart);
  }, [problemAtStart]);

  const dateOfBirth = typedDateOfBirth(day, month, year);
  const filled = day.trim() !== "" && month.trim() !== "" && year.trim().length === 4;
  const notADate = filled && (dateOfBirth === null || dateOfBirth > phoneToday());
  const minor = parentAsked || (dateOfBirth !== null && under18On(dateOfBirth, phoneToday()));
  const ready = dateOfBirth !== null && !notADate && noteTicked && agreed && (!minor || parentAgreed);

  const openLegal = (page: LegalPage) => {
    const url = legalUrl(webUrl, page);
    if (url !== null) Linking.openURL(url).catch(() => undefined);
  };

  /** The date and every tick, together, on Continue. */
  const send = async () => {
    if (dateOfBirth === null) return;
    setBusy(true);
    setProblem("");
    const answer = await session.signedIn(
      {
        method: "POST",
        path: "/v1/users/me/start",
        body: {
          dateOfBirth,
          timeZone: phoneTimeZone(),
          locale: phoneLanguageTag(),
          agreed: {
            note: CURRENT_DISCLAIMER_VERSION.sign_up,
            terms: TERMS_VERSION,
            privacy: PRIVACY_VERSION,
            ...(minor ? { parent: CURRENT_PARENT_VERSION } : {}),
          },
          appVersion: appVersion(),
        },
      },
      startResponseSchema,
    );
    if (!live.current) return;
    setBusy(false);
    if (answer.kind === "ok" && answer.data.result === "started") {
      await session.keepSignUpNote(START_VERSION);
      onThrough();
      return;
    }
    if (answer.kind === "ok") {
      // Turned away: this phone shows only the sorry for a day, then the account's sign-in is ended here.
      await turnedAway.write(new Date(Date.now() + TURNED_AWAY_HOURS * 60 * 60 * 1000).toISOString()).catch(() => undefined);
      await session.accountDeleted(START_WORDS.turnedAwayTitle);
      return;
    }
    if (answer.kind === "refused" && answer.error === "parent_needed") setParentAsked(true);
    setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
  };

  const valueOf = { day, month, year };
  const setterOf = { day: setDay, month: setMonth, year: setYear };
  const labelOf = { day: START_WORDS.day, month: START_WORDS.month, year: START_WORDS.year };

  /** Typed on the number pad; a whole box hands over to the next, and the last one puts the keyboard away. */
  const box = (which: "day" | "month" | "year", at: number) => {
    const length = which === "year" ? 4 : 2;
    return (
      <TextInput
        key={which}
        ref={(input) => {
          boxRefs.current[which] = input;
        }}
        accessibilityLabel={labelOf[which]}
        placeholder={labelOf[which]}
        placeholderTextColor={colours.textFaint}
        value={valueOf[which]}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, "").slice(0, length);
          setterOf[which](digits);
          if (digits.length > valueOf[which].length && dateBoxWhole(which, digits)) {
            const next = order[at + 1];
            if (next === undefined) Keyboard.dismiss();
            else boxRefs.current[next]?.focus();
          }
        }}
        onKeyPress={({ nativeEvent }) => {
          // Backspace in an empty box goes back to the one before.
          const before = order[at - 1];
          if (nativeEvent.key === "Backspace" && valueOf[which] === "" && before !== undefined) boxRefs.current[before]?.focus();
        }}
        keyboardType="number-pad"
        maxLength={length}
        returnKeyType={at === order.length - 1 ? "done" : "next"}
        style={[styles.box, which === "year" ? styles.yearBox : styles.dayBox, styles.boxWords]}
      />
    );
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.fill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.brand}>
        <Logo />
        <Txt kind="strong" style={styles.brandName}>
          KWAZO
        </Txt>
      </View>

      <Txt kind="hero">{START_WORDS.heading}</Txt>

      <Card style={styles.card}>
        <Txt kind="eyebrow">{START_WORDS.dateLabel}</Txt>
        <View style={styles.boxes}>{order.map(box)}</View>
        {notADate ? <Txt colour="badText">{START_WORDS.notADate}</Txt> : null}
        {dateOfBirth !== null && !notADate ? <Txt colour="textSoft">{dateOfBirthText(dateOfBirth)}</Txt> : null}
      </Card>

      <Card style={styles.card}>
        <Txt colour="text" style={styles.words}>
          {NOTE_WORDS}
        </Txt>
        <Tick
          label={START_WORDS.noteTick}
          ticked={noteTicked}
          onPress={() => {
            setNoteTicked((now) => !now);
          }}
          testID="note-tick-box"
        />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${START_WORDS.agreeBefore}${START_WORDS.terms}${START_WORDS.agreeMiddle}${START_WORDS.privacy}`}
          accessibilityState={{ checked: agreed }}
          onPress={() => {
            setAgreed((now) => !now);
          }}
          style={styles.tickRow}
        >
          <View style={[styles.tickBox, agreed ? styles.tickOn : null]}>{agreed ? <Icon name="check" size={13} colour="onOrange" /> : null}</View>
          <Txt colour={agreed ? "text" : "textSoft"} style={styles.tickWords}>
            {START_WORDS.agreeBefore}
            <Txt colour="orange" style={styles.tickWords} onPress={() => { openLegal("terms"); }}>
              {START_WORDS.terms}
            </Txt>
            {START_WORDS.agreeMiddle}
            <Txt colour="orange" style={styles.tickWords} onPress={() => { openLegal("privacy"); }}>
              {START_WORDS.privacy}
            </Txt>
          </Txt>
        </Pressable>
        {minor ? (
          <View style={styles.parent}>
            <Txt kind="strong">{START_WORDS.parentTitle}</Txt>
            <Txt kind="small">{START_WORDS.parentText}</Txt>
            <Tick
              label={START_WORDS.parentTick}
              ticked={parentAgreed}
              onPress={() => {
                setParentAgreed((now) => !now);
              }}
            />
          </View>
        ) : null}
        {ready ? null : <Txt kind="tiny">{START_WORDS.stillToDo}</Txt>}
      </Card>

      {problem === "" ? null : <Txt colour="badText">{problem}</Txt>}

      <Button
        label="Continue"
        wide
        disabled={!ready}
        busy={busy}
        onPress={() => void send()}
      />
      <Button
        label="Sign out"
        kind="quiet"
        icon="logout"
        style={styles.middle}
        disabled={busy}
        onPress={() => void session.signOut()}
      />

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  fill: { flexGrow: 1, justifyContent: "center", paddingHorizontal: sizes.edge, gap: 20 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandName: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
  card: { padding: 18, gap: 14 },
  words: { fontSize: 14, lineHeight: 22 },
  middle: { alignSelf: "center" },
  boxes: { flexDirection: "row", gap: 10 },
  box: {
    minHeight: sizes.button,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.fieldLine,
    backgroundColor: colours.field,
    paddingHorizontal: 14,
    color: colours.text,
  },
  dayBox: { flex: 2 },
  yearBox: { flex: 3 },
  boxWords: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colours.text },
  tickRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.press },
  tickBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colours.textFaint,
    alignItems: "center",
    justifyContent: "center",
  },
  tickOn: { borderColor: colours.orange, backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  tickWords: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  parent: {
    gap: 6,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    backgroundColor: colours.orangeFill,
  },
});
