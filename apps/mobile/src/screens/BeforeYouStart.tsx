import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  DISCLAIMER_WORDINGS,
  MONTH_NAMES,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
  TURNED_AWAY_HOURS,
  dateBoxOrder,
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
import { Sheet } from "../look/Sheet";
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
// phone, so the app opens with no internet. The date and the ticks go to the server together when the
// person says the date is right, so nothing is kept before the server knows the age, and somebody under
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
  const [month, setMonth] = useState<number | null>(null);
  const [year, setYear] = useState("");
  const [picking, setPicking] = useState(false);
  const [noteTicked, setNoteTicked] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [parentAgreed, setParentAgreed] = useState(false);
  /** The server said under 18 where the phone's own day did not (a birthday across time zones). */
  const [parentAsked, setParentAsked] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
  const filled = day.trim() !== "" && month !== null && year.trim().length === 4;
  const notADate = filled && (dateOfBirth === null || dateOfBirth > phoneToday());
  const minor = parentAsked || (dateOfBirth !== null && under18On(dateOfBirth, phoneToday()));
  const ready = dateOfBirth !== null && !notADate && noteTicked && agreed && (!minor || parentAgreed);

  const openLegal = (page: LegalPage) => {
    const url = legalUrl(webUrl, page);
    if (url !== null) Linking.openURL(url).catch(() => undefined);
  };

  /** The date and every tick, together; only after "Yes, continue". */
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
    setConfirming(false);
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

  const box = (which: "day" | "month" | "year") => {
    if (which === "month") {
      return (
        <Pressable
          key="month"
          accessibilityRole="button"
          accessibilityLabel={month === null ? START_WORDS.month : `${START_WORDS.month}, ${MONTH_NAMES[month - 1] ?? ""}`}
          onPress={() => {
            setPicking(true);
          }}
          style={[styles.box, styles.monthBox, picking ? styles.boxOn : null]}
        >
          <Txt style={[styles.boxWords, month === null ? styles.boxEmpty : null]}>
            {month === null ? START_WORDS.month : (MONTH_NAMES[month - 1] ?? "")}
          </Txt>
          <Icon name="down" size={14} colour="textFaint" />
        </Pressable>
      );
    }
    const isDay = which === "day";
    return (
      <TextInput
        key={which}
        accessibilityLabel={isDay ? START_WORDS.day : START_WORDS.year}
        placeholder={isDay ? START_WORDS.day : START_WORDS.year}
        placeholderTextColor={colours.textFaint}
        value={isDay ? day : year}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, "").slice(0, isDay ? 2 : 4);
          if (isDay) setDay(digits);
          else setYear(digits);
        }}
        keyboardType="number-pad"
        maxLength={isDay ? 2 : 4}
        style={[styles.box, isDay ? styles.dayBox : styles.yearBox, styles.boxWords]}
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
        <View style={styles.boxes}>{dateBoxOrder(phoneLanguageTag()).map(box)}</View>
        {notADate ? <Txt colour="badText">{START_WORDS.notADate}</Txt> : null}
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
        onPress={() => {
          setProblem("");
          setConfirming(true);
        }}
      />
      <Button
        label="Sign out"
        kind="quiet"
        icon="logout"
        style={styles.middle}
        disabled={busy}
        onPress={() => void session.signOut()}
      />

      <Sheet
        open={picking}
        title={START_WORDS.month}
        onClose={() => {
          setPicking(false);
        }}
      >
        <View style={styles.months}>
          {MONTH_NAMES.map((name, i) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityState={{ selected: month === i + 1 }}
              onPress={() => {
                setMonth(i + 1);
                setPicking(false);
              }}
              style={[styles.monthChoice, month === i + 1 ? styles.monthPicked : null]}
            >
              <Txt colour={month === i + 1 ? "orangeLight" : "text"} style={styles.monthWords}>
                {name}
              </Txt>
            </Pressable>
          ))}
        </View>
      </Sheet>

      <Sheet
        open={confirming}
        title={START_WORDS.confirmTitle}
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
      >
        <View style={styles.ask}>
          <Txt kind="big">{dateOfBirth === null ? "" : dateOfBirthText(dateOfBirth)}</Txt>
          <Txt kind="small">{START_WORDS.confirmNote}</Txt>
          {problem === "" ? null : <Txt colour="badText">{problem}</Txt>}
          <Button label={START_WORDS.confirmYes} wide busy={busy} onPress={() => void send()} />
          <Button
            label={START_WORDS.confirmChange}
            kind="plain"
            wide
            disabled={busy}
            onPress={() => {
              setConfirming(false);
            }}
          />
        </View>
      </Sheet>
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
  boxOn: { borderColor: colours.fieldOnLine, backgroundColor: colours.fieldOn },
  dayBox: { flex: 2 },
  monthBox: { flex: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  yearBox: { flex: 3 },
  boxWords: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colours.text },
  boxEmpty: { color: colours.textFaint },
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
  months: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  monthChoice: {
    flexBasis: "31%",
    flexGrow: 1,
    minHeight: sizes.press,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.fill,
    borderWidth: 1,
    borderColor: colours.fill,
  },
  monthPicked: { backgroundColor: colours.orangeFill, borderColor: colours.orangeLine },
  monthWords: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  ask: { gap: 14 },
});
