import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  DISCLAIMER_WORDINGS,
  LEGAL_FACTS,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
  startMarkCovers,
  TURNED_AWAY_HOURS,
  dateOfBirthText,
  startResponseSchema,
  under18On,
  userProfileResponseSchema,
} from "@app/shared";
import { appVersion } from "../appExtra";
import { CopyContext } from "./ThisCopy";
import { Button } from "../look/Button";
import { Card } from "../look/Card";
import { colours, sizes } from "../look/colours";
import { Icon } from "../look/Icon";
import { Sheet } from "../look/Sheet";
import { READABLE, READABLE_MOST } from "../look/sizing";
import { Tick } from "../look/Tick";
import { Txt } from "../look/Txt";
import { phoneLanguageTag, phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import type { KeyStore, Session } from "../session/session";
import { DateWheels, PART_LABEL, dateOf, phoneToday, useDateWheels, type Picked } from "./dateWheels";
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

/** Where this phone keeps until when the sorry stands, for Settings' Change too (14e-i-c); null in a test without one. */
export const TurnedAwayStore = createContext<KeyStore | null>(null);

/** Turned away (14e-i, and from Settings' Change, 14e-i-c): this phone shows only the sorry for a day, then the
 *  account's sign-in is ended here. */
export async function turnedAwayHere(store: KeyStore | null, session: Session): Promise<void> {
  if (store !== null) await store.write(new Date(Date.now() + TURNED_AWAY_HOURS * 60 * 60 * 1000).toISOString()).catch(() => undefined);
  await session.accountDeleted(START_WORDS.turnedAwayTitle);
}

/** The tabs, once the server has said this person gave everything Before you start asks; until then, the screen. */
export function SignUpNoteGate({ turnedAway, children }: { turnedAway: KeyStore; children: ReactNode }) {
  const { session } = useSession();
  // A later date of the Terms or the Privacy Policy lets them straight in, signal or not (Kd, 2026-12-06).
  const [phase, setPhase] = useState<Phase>(() => (startMarkCovers(session.signUpNote()) ? "through" : "checking"));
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

  if (phase === "through") return <TurnedAwayStore.Provider value={turnedAway}>{children}</TurnedAwayStore.Provider>;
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
  const wheels = useDateWheels();
  /** The date as picked; null until Done. */
  const [picked, setPicked] = useState<Picked | null>(null);
  const [picking, setPicking] = useState(false);
  /** The box that says a saved date of birth is put right by writing to KWAZO. */
  const [keptOpen, setKeptOpen] = useState(false);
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

  const dateOfBirth = kept ?? dateOf(picked);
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
      await turnedAwayHere(turnedAway, session);
      return;
    }
    if (answer.kind === "refused" && answer.error === "parent_needed") setParentAsked(true);
    setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
  };

  // The wheels: each starts on its own name, so nothing is chosen until the person turns it.
  const open = () => {
    wheels.startAt(picked);
    setPicking(true);
  };
  /** The one box: the parts in the phone's own order until a date is picked, then the date in words. */
  const shown = dateOfBirth === null ? null : dateOfBirthText(dateOfBirth);
  const emptyWords = wheels.order.map((part) => PART_LABEL[part]).join(" / ");

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.fill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      {/* Alone in the middle of the page (Kd, 2026-12-06: "image not needed box in middle"), in the app's own dark box, orange only
          where to press: Get started's orange box, with no picture round it, "is looking like a warning" (Kd, 2026-12-29). */}
      <Card raised testID="before-you-start" style={styles.box}>
        <Txt kind="h1">{START_WORDS.heading}</Txt>

        {kept !== null ? (
          // Already given: a press says it is changed in Settings (Kd at the click-through, 2026-12-06: "taping the date but not
          // working"; 14e-i-c).
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${START_WORDS.dateLabel}, ${dateOfBirthText(kept)}`}
            onPress={() => {
              setKeptOpen(true);
            }}
            style={[styles.date, keptOpen ? styles.dateOn : null]}
            testID="date-of-birth-kept"
          >
            <DateDot />
            <View style={styles.dateWords}>
              <Txt kind="small" colour="textSoft">
                {START_WORDS.dateLabel}
              </Txt>
              <Txt kind="strong">{dateOfBirthText(kept)}</Txt>
            </View>
            <Icon name="info" size={18} colour="textSoft" />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown === null ? START_WORDS.dateLabel : `${START_WORDS.dateLabel}, ${shown}`}
            onPress={open}
            style={[styles.date, picking ? styles.dateOn : null]}
            testID="date-of-birth-box"
          >
            <DateDot />
            <View style={styles.dateWords}>
              <Txt kind="small" colour="textSoft">
                {START_WORDS.dateLabel}
              </Txt>
              {shown === null ? (
                <Txt colour="text" numberOfLines={1}>
                  {emptyWords}
                </Txt>
              ) : (
                <Txt kind="strong" numberOfLines={1}>
                  {shown}
                </Txt>
              )}
            </View>
            <Icon name="down" size={16} colour="textSoft" />
          </Pressable>
        )}
        {notADate ? <Wrong words={START_WORDS.notADate} /> : null}

        <Txt kind="small" colour="text">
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

        {problem === "" ? null : <Wrong words={problem} />}
        {stillToDo === "" ? null : (
          <Txt kind="small" colour="textSoft">
            {stillToDo}
          </Txt>
        )}
        <Txt kind="small" colour="textSoft">
          {START_WORDS.agreeBefore}
          <Txt kind="small" colour="text" style={styles.legal} onPress={() => { openLegal("terms"); }}>
            {START_WORDS.terms}
          </Txt>
          {START_WORDS.agreeMiddle}
          <Txt kind="small" colour="text" style={styles.legal} onPress={() => { openLegal("privacy"); }}>
            {START_WORDS.privacy}
          </Txt>
          {START_WORDS.agreeAfter}
        </Txt>
        {/* Grey until the date is given, then lit. */}
        <Button label={START_WORDS.agreeButton} wide raised greyOff disabled={!ready} busy={busy} onPress={() => void send()} />
        {/* The space after the words: measured a hair too narrow on an opened folding phone, Android put "out" on a line of its own, out
            of sight (as on an exercise's page, 65g). */}
        <Button label="Sign out " say="Sign out" kind="quiet" style={styles.middle} disabled={busy} onPress={() => void session.signOut()} />
      </Card>

      <Sheet
        open={keptOpen}
        title={START_WORDS.dateLabel}
        onClose={() => {
          setKeptOpen(false);
        }}
      >
        <Txt kind="h2">{kept === null ? "" : dateOfBirthText(kept)}</Txt>
        <Txt>{START_WORDS.keptInSettings}</Txt>
        {kept !== null && under18On(kept, phoneToday()) && LEGAL_FACTS.supportEmail !== null ? (
          // Under 18, an older date is KWAZO's to change (Kd, 2026-12-06): Settings' own line, the address on a line of its own.
          <View>
            <Txt>{START_WORDS.adultByUs}</Txt>
            <Txt colour="orange" onPress={() => { Linking.openURL(`mailto:${LEGAL_FACTS.supportEmail ?? ""}`).catch(() => undefined); }}>
              {LEGAL_FACTS.supportEmail}
            </Txt>
          </View>
        ) : null}
      </Sheet>

      <Sheet
        open={picking}
        title={START_WORDS.dateLabel}
        onClose={() => {
          setPicking(false);
        }}
      >
        <DateWheels wheels={wheels} />
        <Button
          label={START_WORDS.done}
          wide
          disabled={wheels.picked === null}
          onPress={() => {
            if (wheels.picked !== null) setPicked(wheels.picked);
            setPicking(false);
          }}
        />
      </Sheet>
    </ScrollView>
  );
}

/** What went wrong, under what it is about. */
function Wrong({ words }: { words: string }) {
  return (
    <Txt kind="small" colour="badText">
      {words}
    </Txt>
  );
}

/** The calendar in its round, on the date's row. */
function DateDot() {
  return (
    <View style={styles.dot}>
      <Icon name="calendar" size={18} colour="orange" />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  fill: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 12 },
  // On a wide screen a column in the middle, as wide as a page's (21h-iii-a), never stretched across.
  box: { ...READABLE, maxWidth: READABLE_MOST, padding: 18, gap: 14 },
  date: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.button,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.field,
  },
  dateOn: { borderColor: colours.orange },
  dateWords: { flex: 1, gap: 2 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colours.orangeFill },
  parent: { gap: 6, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.fill },
  legal: { textDecorationLine: "underline" },
  middle: { alignSelf: "center" },
});
