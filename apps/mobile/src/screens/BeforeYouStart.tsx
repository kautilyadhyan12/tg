import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  DISCLAIMER_WORDINGS,
  MONTH_SHORT,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
  TURNED_AWAY_HOURS,
  birthYears,
  dateBoxOrder,
  dateOfBirthText,
  daysInMonth,
  startResponseSchema,
  typedDateOfBirth,
  under18On,
  userProfileResponseSchema,
} from "@app/shared";
import { appVersion } from "../appExtra";
import { CopyContext } from "./ThisCopy";
import { Button } from "../look/Button";
import { Card, Logo } from "../look/Card";
import { colours, sizes } from "../look/colours";
import { Icon } from "../look/Icon";
import { Sheet } from "../look/Sheet";
import { Tick } from "../look/Tick";
import { fonts, Txt } from "../look/Txt";
import { Wheel, Wheels } from "../look/Wheel";
import { phoneLanguageTag, phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import type { KeyStore } from "../session/session";
import { legalUrl, type LegalPage } from "./legalLinks";
import { NO_ANSWER } from "./SignIn";

// "Before you start" (RULINGS 2026-09-14; ROADMAP Stage 5 items 12c and 14e-i): the date of birth, picked on
// three wheels with no typing, the fitness notice and one "Agree and continue" (Kd, 2026-12-05), the first
// screen after sign-in. Nothing of the app is shown until the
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
  /** The date of birth the server already holds (14e-i keeps it once): a new version of the Terms or the Privacy Policy
   *  then asks only for Agree and continue, never the date again (14e-i-b). Null while not known. */
  const [kept, setKept] = useState<string | null>(null);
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
      if (answer.kind === "ok") setKept(answer.data.user.dateOfBirth);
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
      kept={kept}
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

type Part = "day" | "month" | "year";

function BeforeYouStart({
  kept,
  problemAtStart,
  turnedAway,
  onThrough,
}: {
  kept: string | null;
  problemAtStart: string;
  turnedAway: KeyStore;
  onThrough: () => void;
}) {
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const order = dateBoxOrder(phoneLanguageTag());
  const [years] = useState(() => birthYears(Number(phoneToday().slice(0, 4))));
  /** The date as picked; null until Done. */
  const [picked, setPicked] = useState<{ day: number; month: number; year: number } | null>(null);
  /** The wheels while the box is open: 0 is the wheel's own name, nothing chosen yet. */
  const [at, setAt] = useState<Record<Part, number>>({ day: 0, month: 0, year: 0 });
  const [picking, setPicking] = useState(false);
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

  const dateOfBirth = kept ?? (picked === null ? null : typedDateOfBirth(String(picked.day), String(picked.month), String(picked.year)));
  const notADate = kept === null && picked !== null && (dateOfBirth === null || dateOfBirth > phoneToday());
  const minor = parentAsked || (dateOfBirth !== null && under18On(dateOfBirth, phoneToday()));
  const ready = dateOfBirth !== null && !notADate && (!minor || parentAgreed);
  const stillToDo = dateOfBirth === null || notADate ? START_WORDS.stillToDo : minor && !parentAgreed ? START_WORDS.parentStillToDo : "";

  const openLegal = (page: LegalPage) => {
    const url = legalUrl(webUrl, page);
    if (url !== null) Linking.openURL(url).catch(() => undefined);
  };

  /** The date and every agreement, together, on Agree and continue. */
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

  // The wheels: each starts on its own name, so nothing is chosen until the person turns it.
  const monthAt = at.month === 0 ? null : at.month;
  const yearAt = at.year === 0 ? null : (years[at.year - 1] ?? null);
  const days = daysInMonth(monthAt, yearAt);
  const rowsOf: Record<Part, string[]> = {
    day: [START_WORDS.day, ...Array.from({ length: days }, (_, i) => String(i + 1))],
    month: [START_WORDS.month, ...MONTH_SHORT],
    year: [START_WORDS.year, ...years.map(String)],
  };
  const labelOf: Record<Part, string> = { day: START_WORDS.day, month: START_WORDS.month, year: START_WORDS.year };
  const growOf: Record<Part, number> = { day: 2, month: 3, year: 3 };
  const turn = (part: Part, index: number) => {
    setAt((now) => {
      const next = { ...now, [part]: index };
      // A day past the month's end (31 April) moves back to its last day.
      const lastDay = daysInMonth(next.month === 0 ? null : next.month, next.year === 0 ? null : (years[next.year - 1] ?? null));
      return next.day > lastDay ? { ...next, day: lastDay } : next;
    });
  };
  const allTurned = at.day !== 0 && at.month !== 0 && at.year !== 0;
  const open = () => {
    setAt(
      picked === null
        ? { day: 0, month: 0, year: 0 }
        : { day: picked.day, month: picked.month, year: Math.max(0, years.indexOf(picked.year) + 1) },
    );
    setPicking(true);
  };
  /** The one box: the parts in the phone's own order until a date is picked, then the date in words. */
  const shown = dateOfBirth === null ? null : dateOfBirthText(dateOfBirth);
  const emptyWords = order.map((part) => labelOf[part]).join(" / ");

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
        {kept !== null ? (
          // Already given: a plain line, never a box that looks pressable and cannot change.
          <Txt colour="text" style={styles.keptWords}>
            {dateOfBirthText(kept)}
          </Txt>
        ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown === null ? START_WORDS.dateLabel : `${START_WORDS.dateLabel}, ${shown}`}
          onPress={open}
          style={[styles.box, picking ? styles.boxOn : null]}
          testID="date-of-birth-box"
        >
          <Txt numberOfLines={1} style={[styles.boxWords, shown === null ? styles.boxEmpty : null]}>
            {shown ?? emptyWords}
          </Txt>
          <Icon name="down" size={14} colour="textFaint" />
        </Pressable>
        )}
        {notADate ? <Txt colour="badText">{START_WORDS.notADate}</Txt> : null}
      </Card>

      <Card style={styles.card}>
        <Txt colour="text" style={styles.words}>
          {NOTE_WORDS}
        </Txt>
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
      </Card>

      {problem === "" ? null : <Txt colour="badText">{problem}</Txt>}

      <View style={styles.agree}>
        {stillToDo === "" ? null : <Txt colour="textSoft">{stillToDo}</Txt>}
        <Txt colour="textSoft" style={styles.agreeWords}>
          {START_WORDS.agreeBefore}
          <Txt colour="orange" style={styles.agreeWords} onPress={() => { openLegal("terms"); }}>
            {START_WORDS.terms}
          </Txt>
          {START_WORDS.agreeMiddle}
          <Txt colour="orange" style={styles.agreeWords} onPress={() => { openLegal("privacy"); }}>
            {START_WORDS.privacy}
          </Txt>
          {START_WORDS.agreeAfter}
        </Txt>
        <Button label={START_WORDS.agreeButton} wide disabled={!ready} busy={busy} onPress={() => void send()} />
      </View>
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
        title={START_WORDS.dateLabel}
        onClose={() => {
          setPicking(false);
        }}
      >
        <Wheels wide>
          {order.map((part) => (
            <Wheel
              key={part}
              label={labelOf[part]}
              rows={rowsOf[part]}
              index={Math.min(at[part], rowsOf[part].length - 1)}
              onPick={(index) => {
                turn(part, index);
              }}
              grow={growOf[part]}
            />
          ))}
        </Wheels>
        <Button
          label={START_WORDS.done}
          wide
          disabled={!allTurned}
          onPress={() => {
            const year = years[at.year - 1];
            if (year !== undefined) setPicked({ day: at.day, month: at.month, year });
            setPicking(false);
          }}
        />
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
  box: {
    minHeight: sizes.button,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.fieldLine,
    backgroundColor: colours.field,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  boxOn: { borderColor: colours.fieldOnLine, backgroundColor: colours.fieldOn },
  boxWords: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colours.text },
  boxEmpty: { color: colours.textFaint },
  keptWords: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: colours.text },
  agree: { gap: 12 },
  agreeWords: { fontSize: 14, lineHeight: 20 },
  parent: {
    gap: 6,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    backgroundColor: colours.orangeFill,
  },
});
