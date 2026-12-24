import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image, Animated, AppState, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import * as Brightness from "expo-brightness";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import type { CheckinPassResponse } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, objects, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { useMotion } from "../../look/Motion";
import { BADGE_HANGS, BADGE_SIDE, MIDDLE_INSET, badgeHangs, passSide } from "../../look/sizing";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import type { Answer } from "../../session/calls";
import { PASS_GOOD_MS, PASS_QUIET_CELLS, nextPassDelayMs, passCells, passChangesInMs, passLeft, passPath } from "./passView";
import { untilNextWindowMs } from "./phonePass";
import { lettersOf } from "./PlaceCircle";
import { usePageSize } from "../../look/Sides";

// The member's pass (spec Part 3 §12.2): the code the front desk reads. One pass a person, good at
// every place they belong to, new every 30 seconds and taken once. It is never kept on the phone.
//
// It asks only while it is open and the app is in front. A pass is never left on screen to be
// scanned stale: it comes off when its renewal fails, and 30 seconds after it was asked for when
// the next has not arrived, whatever the reason. While it is open the screen stays awake and at
// full brightness, so a desk's camera reads it in poor light; both go back when it closes.
//
// With no signal (ROADMAP Stage 5 item 15c) the phone shows the pass it makes itself with this
// sign-in's key, new each window: when the server cannot be reached, and while its answer is more
// than two seconds away (a phone opened with no signal tries for a while before it says so). With
// it on screen the server is asked again every 25 seconds and when the app comes back to the front,
// and the server's pass, once it comes, is shown instead.
//
// It is a member's badge on a lanyard over the whole screen (44a, Kd's drawing): the strap and its gold clip, the member's
// letters and name, the code on plain white, and a bar that runs down to when the code changes. The code itself is drawn
// as it was before the badge, cell for cell and as large: a desk's scanner reads that alone.

export const PASS_PATH = "/v1/users/me/checkin-pass";
export const PASS_COULD_NOT = "We couldn’t get your pass just now. Please try again.";
export const PASS_GETTING = "Getting your pass…";
export const PASS_OFFLINE = "You’re offline. Show this at the desk.";
/** How long the server's pass is waited for before the phone's own is shown. */
export const OWN_PASS_AFTER_MS = 2_000;
/** How often the server is asked again while the phone's own pass is on screen with no signal. */
export const OFFLINE_ASK_AGAIN_MS = 25_000;

const AWAKE_TAG = "pass";

export type FetchPass = () => Promise<Answer<CheckinPassResponse>>;
/** This window's pass made by the phone itself, or null when it cannot make one. */
export type MakeOwnPass = (nowMs: number) => string | null;
/** `offline`: the server could not be reached, rather than refused. */
type Shown = { status: "loading" } | { status: "ready"; pass: string; changesAt: number } | { status: "failed"; message: string; offline: boolean };
const LOADING: Shown = { status: "loading" };

interface PassSheetProps {
  open: boolean;
  /** The member's own name, on the badge; null while they have typed none. */
  name: string | null;
  /** Their own photo's file on this phone (44d); null for their letters. */
  picture?: string | null;
  /** A personal trainer scans it themselves; anywhere else it is the scanner at the desk. */
  trainer: boolean;
  onClose: () => void;
  fetchPass: FetchPass;
  /** Null until the server has given this sign-in its key. */
  makeOwnPass: MakeOwnPass | null;
}

export function PassSheet({ open, name, picture = null, trainer, onClose, fetchPass, makeOwnPass }: PassSheetProps) {
  return (
    <Modal visible={open} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open ? <PassBody name={name} picture={picture} trainer={trainer} onClose={onClose} fetchPass={fetchPass} makeOwnPass={makeOwnPass} /> : null}
    </Modal>
  );
}

function PassBody({ name, picture = null, trainer, onClose, fetchPass, makeOwnPass }: Omit<PassSheetProps, "open">) {
  const [shown, setShown] = useState<Shown>(LOADING);
  // Bumped by Try again, which starts the asking over.
  const [attempt, setAttempt] = useState(0);
  const own = useOwnPass(makeOwnPass);
  // Read by the asking below, which is not started again when it changes.
  const canOwn = useRef(false);
  canOwn.current = own !== null;
  // The server's pass has been waited for long enough to show the phone's own.
  const [slow, setSlow] = useState(false);
  useBrightAndAwake();

  useEffect(() => {
    setSlow(false);
    const wait = setTimeout(() => {
      setSlow(true);
    }, OWN_PASS_AFTER_MS);
    return () => {
      clearTimeout(wait);
    };
  }, [attempt]);

  useEffect(() => {
    let stopped = false;
    let asking = false;
    let failed = false;
    let next: ReturnType<typeof setTimeout> | null = null;
    let stale: ReturnType<typeof setTimeout> | null = null;
    // When the pass on screen was asked for, by this phone's clock, or null with none shown: its 30
    // seconds run from when the server made it, not from when it arrived.
    let shownAt: number | null = null;

    const takeOff = () => {
      stale = null;
      if (stopped || shownAt === null) return;
      shownAt = null;
      setShown((held) => (held.status === "ready" ? LOADING : held));
    };

    const ask = async () => {
      next = null;
      if (asking) return;
      asking = true;
      const askedAt = Date.now();
      const answer = await fetchPass();
      asking = false;
      if (stopped) return;
      if (stale !== null) clearTimeout(stale);
      stale = null;
      if (answer.kind !== "ok") {
        // The old pass goes with the failure.
        shownAt = null;
        const offline = answer.kind === "no_answer";
        setShown({
          status: "failed",
          message: answer.kind === "refused" && answer.message !== "" ? answer.message : PASS_COULD_NOT,
          offline,
        });
        // With no signal and the phone's own pass on screen, the server is asked again, so its pass
        // and its words come back with the signal. Otherwise nothing asks again by itself: Try again does.
        if (offline && canOwn.current) {
          if (AppState.currentState !== "background") next = setTimeout(() => void ask(), OFFLINE_ASK_AGAIN_MS);
          return;
        }
        failed = true;
        return;
      }
      const age = Date.now() - askedAt;
      shownAt = askedAt;
      // A slow answer has used up part of the wait already.
      const wait = Math.max(1_000, nextPassDelayMs(answer.data.refreshAt, Date.now()) - age);
      const now = Date.now();
      setShown({ status: "ready", pass: answer.data.pass, changesAt: now + passChangesInMs(answer.data.refreshAt, now, wait) });
      stale = setTimeout(takeOff, Math.max(0, PASS_GOOD_MS - age));
      // Not "active": the state the app starts in may not be known yet, and a pass on screen is in front.
      if (AppState.currentState !== "background") {
        next = setTimeout(() => void ask(), wait);
      }
    };

    // In the background it asks nothing. Back in front, a pass past its 30 seconds comes off at once
    // and the next is asked for.
    const moved = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        if (next !== null) clearTimeout(next);
        next = null;
        return;
      }
      if (failed) return;
      if (shownAt !== null && Date.now() - shownAt >= PASS_GOOD_MS) {
        if (stale !== null) clearTimeout(stale);
        takeOff();
      }
      if (next === null) void ask();
    });

    void ask();
    return () => {
      stopped = true;
      if (next !== null) clearTimeout(next);
      if (stale !== null) clearTimeout(stale);
      moved.remove();
    };
  }, [attempt, fetchPass]);

  // The phone's own pass, while the server's is slow or out of reach; never over a refusal.
  const usesOwn = own !== null && (shown.status === "loading" ? slow : shown.status === "failed" && shown.offline);
  const ready = usesOwn ? { ...own, offline: shown.status === "failed" } : shown.status === "ready" ? { ...shown, offline: false } : null;
  const failed = ready === null && shown.status === "failed" ? shown.message : null;
  return (
    <Badge name={name} picture={picture} cold={failed !== null} onClose={onClose}>
      {ready !== null ? (
        <ReadyPass pass={ready.pass} changesAt={ready.changesAt} trainer={trainer} offline={ready.offline} />
      ) : failed !== null ? (
        <View style={styles.middle}>
          <Square dashed>
            <Txt colour="inkBad" style={styles.said}>
              {failed}
            </Txt>
          </Square>
          <Button
            label="Try again"
            small
            style={styles.again}
            onPress={() => {
              setShown(LOADING);
              setAttempt((n) => n + 1);
            }}
          />
        </View>
      ) : (
        <View style={styles.middle}>
          <Square>
            <Txt colour="inkFaint" style={styles.said}>
              {PASS_GETTING}
            </Txt>
          </Square>
        </View>
      )}
    </Badge>
  );
}

/** How wide the code is drawn, and so its badge: a whole number of points a cell, so no cell's edge is blurred into the
 *  next, and as large as the screen gave it before the badge. */
function useCodeSide(cellsAcross: number): number {
  const { width, height } = usePageSize();
  return Math.max(1, Math.floor(passSide(width, height, MIDDLE_INSET) / cellsAcross)) * cellsAcross;
}
/** A pass's code, its clear border included: 33 cells and 4 each side. The badge is as wide before the code has come. */
const CELLS_ACROSS = 41;

/** The badge over the whole screen: its strap from the top of the phone to a gold clip, the member's letters and name, and
 *  under them what the pass is now. `cold`: there is no pass, so the strap and the light are grey and nobody holds it up. */
function Badge({ name, picture, cold, onClose, children }: { name: string | null; picture: string | null; cold: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = usePageSize();
  const [broken, setBroken] = useState<string | null>(null);
  const hangs = badgeHangs(height);
  const wide = useCodeSide(CELLS_ACROSS) + BADGE_SIDE * 2;
  return (
    <View testID="pass-page" accessibilityViewIsModal style={styles.page}>
      <Glow cold={cold} />
      <ScrollView testID="pass-scroll" contentContainerStyle={[styles.scroll, { paddingTop: hangs, paddingBottom: insets.bottom + 24 }]} bounces={false}>
        <Strap cold={cold} top={hangs - BADGE_HANGS} />
        <View testID="pass-badge" style={[styles.badge, { width: wide }]}>
          <View testID="pass-head" style={styles.head}>
            <View style={styles.stripes} pointerEvents="none">
              <View style={[styles.stripe, styles.stripeWide]} />
              <View style={[styles.stripe, styles.stripeThin]} />
            </View>
            <View style={styles.slot} />
            <View style={styles.face}>
              {picture !== null && picture !== broken ? (
                <Image
                  testID="pass-picture"
                  source={{ uri: picture }}
                  resizeMode="cover"
                  accessible={false}
                  onError={() => {
                    setBroken(picture);
                  }}
                  style={styles.picture}
                />
              ) : name === null ? (
                <Icon name="user" size={24} colour="goldFoil" />
              ) : (
                <Txt colour="goldFoil" style={styles.letters}>
                  {lettersOf(name)}
                </Txt>
              )}
            </View>
            <View style={styles.grow}>
              {name === null ? null : (
                <Txt colour="text" numberOfLines={2} style={styles.name}>
                  {name}
                </Txt>
              )}
              <Txt kind="printed" colour="goldFoil">
                Member
              </Txt>
            </View>
          </View>
          {children}
        </View>
      </ScrollView>
      <View testID="pass-bar" style={[styles.bar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Txt kind="h2" style={styles.title}>
          Your pass
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
          <Icon name="x" size={18} />
        </Pressable>
      </View>
    </View>
  );
}

/** The warm light behind the badge; grey with no pass. */
function Glow({ cold }: { cold: boolean }) {
  const colour = cold ? colours.text : colours.orange;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="passGlow" cx="50%" cy="46%" rx="70%" ry="36%">
            <Stop offset="0" stopColor={colour} stopOpacity={cold ? 0.08 : 0.26} />
            <Stop offset="1" stopColor={colour} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#passGlow)" />
      </Svg>
    </View>
  );
}

/** The two ends of the strap, from the top of the phone to the gold clip the badge hangs on. */
function Strap({ cold, top }: { cold: boolean; top: number }) {
  const [edge, body, light] = cold ? [colours.strapGreyDeep, colours.strapGrey, colours.strapGreyLight] : [colours.strapDeep, colours.orange, colours.strapLight];
  return (
    <View testID="pass-strap" style={[styles.strap, { top }]} pointerEvents="none">
      <Svg width={150} height={150} viewBox="0 0 150 150">
        <Defs>
          <LinearGradient id="strap" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={edge} />
            <Stop offset="0.26" stopColor={body} />
            <Stop offset="0.5" stopColor={light} />
            <Stop offset="0.74" stopColor={body} />
            <Stop offset="1" stopColor={edge} />
          </LinearGradient>
        </Defs>
        <G transform="rotate(-15 35 -20)">
          <Path d="M22 -20h26v200h-26z" fill="url(#strap)" />
        </G>
        <G transform="rotate(15 115 -20)">
          <Path d="M102 -20h26v200h-26z" fill="url(#strap)" />
        </G>
      </Svg>
      <View style={styles.clip} />
      <View style={styles.tongue} />
    </View>
  );
}

/** Where the code will be, or would have been: a soft striped square, or a dashed one. It is the code's own size, and grows
 *  with its words. */
function Square({ dashed = false, children }: { dashed?: boolean; children: ReactNode }) {
  const side = useCodeSide(CELLS_ACROSS) - BADGE_SIDE * 2;
  return (
    <View style={[styles.square, { width: side, minHeight: side }, dashed ? styles.squareDashed : styles.squareWaiting]}>
      {dashed ? null : (
        <Svg width={side} height={side} style={styles.squareStripes}>
          {Array.from({ length: Math.ceil((side * 2) / 40) }, (_, at) => (
            <Path key={at} d={`M${String(at * 40 - side)} ${String(side)}L${String(at * 40)} 0`} stroke={colours.stripeDark} strokeWidth={14} />
          ))}
        </Svg>
      )}
      {children}
    </View>
  );
}

function ReadyPass({ pass, changesAt, trainer, offline }: { pass: string; changesAt: number; trainer: boolean; offline: boolean }) {
  return (
    <View testID="pass-ready" style={styles.ready}>
      <PassCode pass={pass} />
      <TimeLeft changesAt={changesAt} />
      <View style={styles.words}>
        <Txt kind="paperStrong" style={styles.centre}>
          {trainer ? "Hold this up for your trainer to scan." : "Hold this up to the scanner to check in."}
        </Txt>
        <Txt kind="paperSmall" colour={offline ? "inkOrange" : "inkSoft"} style={[styles.centre, offline ? styles.offline : null]}>
          {offline ? PASS_OFFLINE : "It changes every 30 seconds."}
        </Txt>
      </View>
    </View>
  );
}

/** The bar that runs down to when the code changes. Not drawn where the phone's animations are off: the words under it say
 *  the same. */
function TimeLeft({ changesAt }: { changesAt: number }) {
  const moves = useMotion();
  const left = useRef(new Animated.Value(passLeft(changesAt, Date.now()))).current;
  useEffect(() => {
    if (!moves) return undefined;
    const now = Date.now();
    left.setValue(passLeft(changesAt, now));
    const run = Animated.timing(left, { toValue: 0, duration: Math.max(0, changesAt - now), easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => {
      run.stop();
    };
  }, [changesAt, left, moves]);
  if (!moves) return <View style={styles.noTime} />;
  return (
    <View testID="pass-time" style={styles.time} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.timeLeft, { transform: [{ scaleX: left }] }]} />
    </View>
  );
}

interface OwnPass {
  pass: string;
  /** When this window ends, and the next pass is made. */
  changesAt: number;
}

/** The phone's own pass for this window, made again as each window begins and when the app comes
 *  back to the front (a phone in the background may not have woken for it), or null. */
function useOwnPass(makeOwnPass: MakeOwnPass | null): OwnPass | null {
  const [own, setOwn] = useState<OwnPass | null>(() => ownPassAt(makeOwnPass, Date.now()));
  useEffect(() => {
    if (makeOwnPass === null) {
      setOwn(null);
      return;
    }
    let next: ReturnType<typeof setTimeout> | null = null;
    const make = () => {
      if (next !== null) clearTimeout(next);
      const now = Date.now();
      setOwn(ownPassAt(makeOwnPass, now));
      next = setTimeout(make, untilNextWindowMs(now));
    };
    make();
    const moved = AppState.addEventListener("change", (state) => {
      if (state === "active") make();
    });
    return () => {
      if (next !== null) clearTimeout(next);
      moved.remove();
    };
  }, [makeOwnPass]);
  return own;
}

function ownPassAt(makeOwnPass: MakeOwnPass | null, nowMs: number): OwnPass | null {
  const pass = makeOwnPass?.(nowMs) ?? null;
  return pass === null ? null : { pass, changesAt: nowMs + untilNextWindowMs(nowMs) };
}

function PassCode({ pass }: { pass: string }) {
  const cells = passCells(pass);
  const across = (cells?.length ?? 0) + PASS_QUIET_CELLS * 2;
  const side = useCodeSide(across);
  if (cells === null) {
    return (
      <Txt colour="inkBad" style={styles.said}>
        {PASS_COULD_NOT}
      </Txt>
    );
  }
  return (
    // Black on white whatever the app's colours: that is what a scanner reads.
    <View accessible accessibilityRole="image" accessibilityLabel="Your check-in pass" style={[styles.code, { width: side, height: side }]}>
      <Svg width={side} height={side} viewBox={`0 0 ${String(across)} ${String(across)}`}>
        <Rect testID="pass-white" width={across} height={across} fill={colours.passLight} />
        <Path testID="pass-code" d={passPath(cells)} fill={colours.passDark} />
      </Svg>
    </View>
  );
}

/** The screen kept awake and at full brightness while the pass is open, and put back when it closes.
 *  Android brightens this app's own window and gives the phone's setting back on close. Elsewhere the
 *  brightness is the whole phone's: the brightness before is kept and set again on close, and while
 *  the app is in the background, so other apps are not left bright. A phone that can do neither still
 *  shows the pass. */
function useBrightAndAwake() {
  useEffect(() => {
    const android = Platform.OS === "android";
    let before: number | null = null;
    // One change at a time, in order: a close straight after opening waits for the brightening.
    let last: Promise<unknown> = Promise.resolve();
    const then = (step: () => Promise<unknown> | undefined) => {
      last = last.then(step).catch(() => undefined);
    };
    const brighten = () => {
      then(async () => {
        if (!android) before = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      });
    };
    const giveBack = () => {
      then(() => (android ? Brightness.restoreSystemBrightnessAsync() : before === null ? undefined : Brightness.setBrightnessAsync(before)));
    };
    void activateKeepAwakeAsync(AWAKE_TAG).catch(() => undefined);
    brighten();
    const moved = android
      ? null
      : AppState.addEventListener("change", (state) => {
          if (state === "active") brighten();
          else if (state === "background") giveBack();
        });
    return () => {
      moved?.remove();
      void deactivateKeepAwake(AWAKE_TAG).catch(() => undefined);
      giveBack();
    };
  }, []);
}

const FACE = 58;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  scroll: { flexGrow: 1, alignItems: "center" },
  // Held over the badge, so Close is there however far a small phone has scrolled.
  bar: { position: "absolute", left: sizes.edge, right: sizes.edge, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 18, ...WHOLE_LETTERS, letterSpacing: 0 },
  close: { width: sizes.press, height: sizes.press, borderRadius: sizes.press / 2, alignItems: "center", justifyContent: "center", backgroundColor: colours.raised, borderWidth: 1, borderColor: colours.lineStrong },
  strap: { position: "absolute", alignSelf: "center", width: 150, height: BADGE_HANGS + 12, zIndex: 2 },
  clip: { position: "absolute", top: 132, alignSelf: "center", width: 70, height: 34, borderRadius: 9, backgroundColor: colours.goldFoil, experimental_backgroundImage: objects.gold, boxShadow: shadows.metal },
  tongue: { position: "absolute", top: 160, alignSelf: "center", width: 16, height: 18, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, backgroundColor: colours.goldFoil, experimental_backgroundImage: objects.goldTongue },
  badge: { borderRadius: 24, overflow: "hidden", backgroundColor: colours.passLight, boxShadow: shadows.badge },
  head: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 98, paddingTop: 26, paddingHorizontal: 18, paddingBottom: 14, overflow: "hidden", backgroundColor: colours.board, experimental_backgroundImage: objects.dark },
  stripes: { position: "absolute", top: 0, right: 0, bottom: 0, width: 120, overflow: "hidden" },
  stripe: { position: "absolute", top: -60, height: 260, transform: [{ rotate: "31deg" }], experimental_backgroundImage: objects.stripe },
  stripeWide: { right: 30, width: 46, opacity: 0.9 },
  stripeThin: { right: 4, width: 9, opacity: 0.55 },
  slot: { position: "absolute", top: 9, left: "50%", marginLeft: -22, width: 44, height: 9, borderRadius: 5, backgroundColor: colours.page },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 2.5, borderColor: colours.goldFoil, backgroundColor: colours.raised, alignItems: "center", justifyContent: "center" },
  picture: { width: FACE - 5, height: FACE - 5, borderRadius: FACE / 2 },
  letters: { width: FACE, textAlign: "center", fontFamily: fonts.bold, fontSize: 19, ...WHOLE_LETTERS },
  grow: { flex: 1, gap: 2 },
  // The badge's stripes run at the head's right: a long name lies over them, on a shade.
  name: { fontFamily: fonts.bold, fontSize: 17, ...WHOLE_LETTERS, textShadowColor: colours.wordShadow, textShadowRadius: 6 },
  middle: { alignItems: "center", gap: 18, paddingTop: 16, paddingBottom: 24 },
  square: { borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center", paddingHorizontal: 26, paddingVertical: 20 },
  squareWaiting: { backgroundColor: colours.stripeLight },
  squareStripes: { position: "absolute", top: 0, left: 0 },
  squareDashed: { borderWidth: 2, borderStyle: "dashed", borderColor: colours.dashOnPaper },
  said: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, textAlign: "center" },
  again: { alignSelf: "center" },
  ready: { alignItems: "center", paddingTop: 6 },
  code: { alignSelf: "center", backgroundColor: colours.passLight },
  time: { alignSelf: "stretch", marginTop: 4, marginHorizontal: BADGE_SIDE + 16, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: colours.barEmpty },
  timeLeft: { width: "100%", height: 6, borderRadius: 3, backgroundColor: colours.orange, transformOrigin: "left", experimental_backgroundImage: objects.strip },
  noTime: { height: 10 },
  words: { alignSelf: "stretch", gap: 4, paddingTop: 12, paddingHorizontal: 34, paddingBottom: 20 },
  offline: { fontFamily: fonts.bold },
  centre: { textAlign: "center" },
});
