import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { Modal } from "./Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, shadows, sheetBandShade, sizes } from "./colours";
import { Icon } from "./Icon";
import { Rise } from "./Motion";
import { pictures, type PictureName } from "./pictures";
import { MIDDLE_INSET, READABLE } from "./sizing";
import { Txt, WHOLE_LETTERS } from "./Txt";

/** A step back inside a box: true where it went back a step, false where it had none to go. */
type Step = () => boolean;
type Steps = { add: (depth: number, step: Step) => () => void };
const BackSteps = createContext<Steps | null>(null);

/** The phone's back button goes back one step inside the box, as Android's own apps do (Kd's
 *  click-through, 32b-ii-b: back from a dish's Edit closed the whole box). `depth` says how deep the
 *  step sits: the deepest step that can go back does, and the box closes only where none can. */
export function useSheetBack(depth: number, step: Step): void {
  const steps = useContext(BackSteps);
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => (steps === null ? undefined : steps.add(depth, () => latest.current())), [steps, depth]);
}

/** A drawing of the look's by its name, or a picture of a page's own (an Achievements painting). */
export type SheetPicture = { name: PictureName; focus: number } | { source: ImageSourcePropType; focus: number; whole?: boolean };

interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Said small after the title: "· optional" (44b). */
  titleNote?: string;
  /** "middle": a box in the middle of the screen, for a thing to be shown rather than answered (a receipt). */
  place?: "bottom" | "middle";
  /** The box's own step back, after any deeper one (`useSheetBack`): true where it went back a step. */
  onBack?: () => boolean;
  /** A drawing across the box's top, its title lying on its foot (Progress's boxes, 35c-i). `focus`
   *  is how far down the drawing the band looks: 0 its top, 1 its foot. */
  picture?: SheetPicture;
  /** A small round picture before the title: the meal a Food box is for (32c-ii-a, Kd's drawing 3). */
  thumb?: PictureName;
  /** With a `picture`: a thing standing on its foot, the title under it (a badge's medal, 45b, as drawn). */
  standing?: ReactNode;
  /** After the title: a badge's stage. */
  tag?: ReactNode;
  /** The box says itself, large, and has its own one button (a badge just reached, 45b): no title and no ✕ drawn; `title` is
   *  what a screen reader calls it. */
  bare?: boolean;
  /** Once the box is up, and once it has left the screen (`Modal`), for what must wait for either. */
  onShow?: (() => void) | undefined;
  onGone?: (() => void) | undefined;
}

/** The box from the bottom, or in the middle (`place`): a question, or a short task, over the page it
 *  was opened from. */
export function Sheet({ open, title, onClose, children, place = "bottom", onBack, picture, thumb, titleNote, standing, tag, bare = false, onShow, onGone }: SheetProps) {
  const middle = place === "middle";
  const [sheetWidth, setSheetWidth] = useState(0);
  const bandTall = picture !== undefined && "source" in picture && picture.whole === true ? wholeTall(picture.source, sheetWidth) : BAND_TALL;
  const insets = useSafeAreaInsets();
  const registered = useRef<{ depth: number; step: Step }[]>([]);
  const steps = useMemo<Steps>(
    () => ({
      add: (depth, step) => {
        const entry = { depth, step };
        registered.current.push(entry);
        return () => {
          registered.current = registered.current.filter((e) => e !== entry);
        };
      },
    }),
    [],
  );
  const back = useCallback(() => {
    const deepest = [...registered.current].sort((a, b) => b.depth - a.depth);
    if (deepest.some((e) => e.step()) || onBack?.() === true) return;
    onClose();
  }, [onClose, onBack]);
  const close = (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={[styles.close, picture === undefined ? null : styles.closeOnPicture]}>
      <Icon name="x" size={18} />
    </Pressable>
  );
  return (
    <Modal
      visible={open}
      transparent
      ground={colours.scrim}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={back}
      onShow={onShow}
      onGone={onGone}
      testID="sheet"
    >
      <Pressable accessible={false} onPress={onClose} style={styles.scrim} />
      {/* Lifted over the keyboard, so a box being typed in is never under it. */}
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={[styles.lift, { paddingTop: insets.top + SHEET_TOP_GAP }, middle ? styles.liftMiddle : null]}>
        <View
          accessibilityViewIsModal
          testID="sheet-box"
          aria-label={bare ? title : undefined}
          style={[styles.sheet, middle ? styles.sheetMiddle : { paddingBottom: insets.bottom + 24 }]}
          onLayout={(e) => {
            setSheetWidth(e.nativeEvent.layout.width);
          }}
        >
          {picture === undefined || middle ? null : <SheetBand picture={picture} tall={bandTall} />}
          {middle ? null : <View style={styles.grab} />}
          {picture === undefined || middle ? null : <View style={{ height: bandTall - (standing === undefined ? BAND_TALL - BAND_ROOM : STANDS_FROM) }} />}
          {standing === undefined ? null : (
            <View style={styles.stands}>
              {standing}
              {close}
            </View>
          )}
          {bare ? null : <View style={styles.head}>
            {thumb === undefined ? null : (
              <View style={styles.thumb}>
                <Image source={pictures[thumb]} resizeMode="cover" accessible={false} style={styles.thumbPicture} />
              </View>
            )}
            <Txt kind="h2" style={[tag === undefined ? styles.title : styles.titleTagged, picture === undefined ? null : styles.titleOnPicture]}>
              {title}
              {titleNote === undefined ? null : (
                <Txt kind="small" style={WHOLE_LETTERS}>
                  {` ${titleNote}`}
                </Txt>
              )}
            </Txt>
            {tag}
            {standing === undefined ? close : null}
          </View>}
          <BackSteps.Provider value={steps}>{children}</BackSteps.Provider>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A box in the middle of the page, drawn on the page itself and not in a window of its own: an iPhone asked for a window
 *  while another is closing (Square's page, the bank's) never shows it, and how a payment ended must never be missed (44b's
 *  round one, H5). It says itself, large, so it has no title and no ✕; `title` is what a screen reader calls it. Drawn last in
 *  its page, whose other parts are given `underBox`; the phone's back button is the page's to hand to `onClose`. What a window
 *  gets from the phone it does itself: the keyboard is put away, and a screen reader is told that it is there. */
export function PageBox({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    Keyboard.dismiss();
  }, []);
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(title);
  }, [title]);
  return (
    <View testID="page-box" accessibilityViewIsModal style={styles.overPage}>
      <Pressable accessible={false} onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={[styles.lift, styles.liftMiddle, { paddingTop: insets.top + SHEET_TOP_GAP }]}>
        <Rise style={styles.rises}>
          <View testID="sheet-box" aria-label={title} accessibilityLiveRegion="polite" style={[styles.sheet, styles.sheetMiddle, styles.pageBox]}>
            {children}
          </View>
        </Rise>
      </View>
    </View>
  );
}

/** For what a page draws under its `PageBox`: a screen reader leaves it alone while the box is up. */
export const underBox = (up: boolean) => (up ? ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const) : {});

/** The drawing across a box's top: as wide as the box, its height from the drawing's own shape, moved
 *  up by `focus` of what overhangs the band. */
function SheetBand({ picture, tall: band }: { picture: SheetPicture; tall: number }) {
  const [width, setWidth] = useState(0);
  const source = "source" in picture ? picture.source : pictures[picture.name];
  const size = Image.resolveAssetSource(source);
  const tall = size.width > 0 && size.height > 0 ? (width * size.height) / size.width : band;
  const lift = Math.max(0, tall - band) * picture.focus;
  return (
    <View
      pointerEvents="none"
      style={[styles.band, { height: band }]}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
      }}
    >
      {width === 0 ? null : (
        <Image source={source} resizeMode="cover" accessible={false} style={{ position: "absolute", left: 0, width, top: -lift, height: Math.max(tall, band) }} />
      )}
      <View style={[StyleSheet.absoluteFill, styles.bandShade]} />
    </View>
  );
}

/** A whole picture's band: as tall as the picture at the box's width, so none of it is cut. */
function wholeTall(source: ImageSourcePropType, width: number): number {
  const size = Image.resolveAssetSource(source);
  return width > 0 && size.width > 0 && size.height > 0 ? Math.max((width * size.height) / size.width, BAND_TALL) : BAND_TALL;
}

/** The drawing's band, and the room the title waits under it: the title's foot on the band's. */
const BAND_TALL = 150;
const BAND_ROOM = 58;
/** What stands on the drawing's foot begins this far above it, the ✕ level with it. */
const STANDS_FROM = 118;

/** A tall box stops this far under the clock; its list scrolls (`flexShrink` on the box). */
const SHEET_TOP_GAP = 8;

const styles = StyleSheet.create({
  // Pressed to close; the dim itself is the box's ground, painted once across the whole screen (`Modal`'s `ground`, 41j-i).
  scrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  lift: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "flex-end" },
  // On a wide screen a box stays a column in the middle (`READABLE`), never stretched from side to side.
  sheet: {
    ...READABLE,
    flexShrink: 1,
    gap: 14,
    paddingTop: 10,
    paddingHorizontal: sizes.edge,
    backgroundColor: colours.box,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colours.lineStrong,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    boxShadow: shadows.sheet,
  },
  overPage: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colours.scrim },
  rises: { width: "100%", flexShrink: 1 },
  pageBox: { backgroundColor: colours.resultBox, overflow: "hidden" },
  liftMiddle: { justifyContent: "center", paddingHorizontal: sizes.edge },
  sheetMiddle: { paddingTop: 16, paddingBottom: 20, paddingHorizontal: MIDDLE_INSET - sizes.edge, borderBottomWidth: 1, borderRadius: 24 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 999, backgroundColor: colours.grab },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { flex: 1 },
  titleTagged: { flexShrink: 1 },
  stands: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  thumb: { width: 44, height: 44, borderRadius: 22, overflow: "hidden", borderWidth: 2, borderColor: colours.lineStrong, boxShadow: shadows.chip },
  thumbPicture: { width: "100%", height: "100%" },
  titleOnPicture: { textShadowColor: colours.wordShadow, textShadowRadius: 8 },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: BAND_TALL, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  bandShade: { experimental_backgroundImage: sheetBandShade },
  closeOnPicture: { backgroundColor: colours.overPicture, borderColor: colours.lineStrong },
  close: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.fill,
    alignItems: "center",
    justifyContent: "center",
  },
});
