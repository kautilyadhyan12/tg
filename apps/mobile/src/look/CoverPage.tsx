import type { ReactNode } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Modal } from "./Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, sizes } from "./colours";
import { BACK_TOP, PAGE_COLUMN, PAGE_MOST, READABLE, READABLE_MOST } from "./sizing";
import { Icon } from "./Icon";
import type { PictureName, WholeTopName } from "./pictures";
import { PictureTop, WholePictureTop } from "./PictureTop";
import { underBox } from "./Sheet";
import { useFreedSides } from "./Sides";
import { STRIP_THROTTLE, StripPicture, useTopStrip } from "./TopStrip";
import { Txt } from "./Txt";

interface CoverPageProps {
  open: boolean;
  /** The bar's small title. */
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Held at the bottom while the page scrolls: the page's one action. */
  foot?: ReactNode;
  /** Words on the bar's right, across from the ✕, such as Find exercises' Clear all. */
  action?: ReactNode;
  /** The page's own picture across its top, the title over it and the ✕ on it, in place of the bar. */
  picture?: PictureName;
  /** The picture's height for the phone's width: a band, unless its figures need more. */
  tall?: number;
  /** An arrow back in place of the ✕ on the page's own top, as every page inside the Gym tab has (44a); "onPicture": over a picture
   *  that is light there, on the ✕'s own dark round (the form report's wall, 65i-c). */
  back?: boolean | "onPicture";
  /** The title beside the ✕ in place of the middle (the invitation's page, 44a, as drawn). */
  titleAtStart?: boolean;
  /** The bar as a page of one membership or one thing for sale has it (44b, as drawn): its button in a round at the left, the
   *  title beside it with these words under it (null for the title alone), and a line under the bar. */
  under?: string | null;
  /** In place of `picture`, a picture shown whole on every phone (31j), the title over its foot and the ✕ on it. */
  whole?: WholeTopName;
  /** The most of the screen `whole` takes: less than a page picture's share, for a page that must fit one screen (21e-ii). */
  wholeMost?: number;
  /** False: the page draws its own title under the picture, on its own ground, where a light picture would hide it (21e-ii). */
  titleOnPicture?: boolean;
  /** How the page's picture is darkened under its title and the phone's clock (PictureTop's `fade`). */
  fade?: "words" | "light" | "lightWords";
  /** A page's own top drawn by the page, edge to edge, in place of the bar; the ✕ lies on it. */
  hero?: ReactNode;
  /** On a page with its own picture: a button across from the ✕, level with it (a run's Share, 39a). */
  pictureAction?: ReactNode;
  /** Scrolled near its foot: a long list reads its next part (Your runs, 37c-i). */
  onNearEnd?: () => void;
  /** A box drawn on the page, over all of it (`PageBox`); what is under it is not read out meanwhile. */
  box?: ReactNode;
  /** Once the page has left the screen. */
  onGone?: (() => void) | undefined;
  /** The height of the part of the page that shows between the bar and the foot. */
  onSeenHeight?: (height: number) => void;
}

/** The ✕'s gap from the phone's clock, and from the bar's foot under it. */
const CLOSE_GAP = 8;
/** Room at the bar's end for a button across from the ✕ (a run's Share). */
const ACTION_ROOM = 140;

/** How near the foot, in points, a scroll asks for the next part. */
const NEAR_END = 600;

/** A page that opens over the tab for one task, closed by its ✕, its action held at the bottom. A page with its own picture
 *  runs under the phone's clock: scrolled, the page's own colour comes in behind the clock (`TopStrip`, 41b-ii), at the
 *  picture's foot, after the picture's own title has faded (21j). */
export function CoverPage({ open, title, onClose, children, foot, action, picture, tall = 0.62, whole, wholeMost, titleOnPicture = true, titleAtStart = false, back = false, under, fade, hero, pictureAction, onNearEnd, onSeenHeight, box = null, onGone }: CoverPageProps) {
  const insets = useSafeAreaInsets();
  // On a wide screen the ✕ and the button across from it stay clear of a camera's hole at the screen's edge (round one, L1).
  const freed = useFreedSides();
  const top = hero !== undefined || picture !== undefined || whole !== undefined;
  // Scrolled, its ✕ (and a button across from it) sit on a bar of their own with the page's title, never on the boxes.
  // Its title in the middle, as this page's own bar has it where there is no picture (41b-ii's round one, L4).
  const side = Math.max(CLOSE_GAP + sizes.press + 12, pictureAction === undefined ? 0 : ACTION_ROOM);
  const isBack = back !== false;
  const gap = isBack ? BACK_TOP : CLOSE_GAP;
  const strip = useTopStrip({ above: gap, under: CLOSE_GAP, title, align: "centre", left: side, right: side });
  return (
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose} onGone={onGone}>
      <KeyboardAvoidingView accessibilityViewIsModal={box === null} {...underBox(box !== null)} behavior="padding" style={styles.page}>
        {under !== undefined ? (
          <View testID="cover-bar" style={[styles.linedBar, { paddingTop: insets.top + 8, paddingLeft: sizes.edge + freed.left, paddingRight: sizes.edge + freed.right }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={isBack ? "Back" : "Close"} testID={`close-${title}`} onPress={onClose} style={[styles.close, styles.round]}>
              <Icon name={isBack ? "back" : "x"} size={18} />
            </Pressable>
            <View style={styles.barWords}>
              <Txt kind="h3" numberOfLines={under === null ? 2 : 1}>
                {title}
              </Txt>
              {under === null ? null : (
                <Txt kind="small" numberOfLines={2}>
                  {under}
                </Txt>
              )}
            </View>
          </View>
        ) : !top ? (
          <View style={[styles.bar, { paddingTop: insets.top + 8, paddingLeft: 8 + freed.left, paddingRight: 8 + freed.right }]}>
            <View style={action === undefined ? null : styles.side}>
              <Pressable accessibilityRole="button" accessibilityLabel="Close"
            testID={`close-${title}`} onPress={onClose} style={styles.close}>
                <Icon name="x" size={20} />
              </Pressable>
            </View>
            <Txt kind="h3" numberOfLines={1} style={[styles.title, titleAtStart ? styles.titleStart : null]}>
              {title}
            </Txt>
            {action === undefined ? <View style={styles.close} /> : <View style={[styles.side, styles.sideEnd]}>{action}</View>}
          </View>
        ) : null}
        <ScrollView
          testID="cover-body"
          keyboardShouldPersistTaps="handled"
          {...(onSeenHeight === undefined ? {} : { onLayout: (e: LayoutChangeEvent) => { onSeenHeight(e.nativeEvent.layout.height); } })}
          contentContainerStyle={[styles.body, top ? styles.underPicture : under === undefined ? null : styles.underLine]}
          {...(onNearEnd === undefined && !top
            ? {}
            : {
                scrollEventThrottle: top ? STRIP_THROTTLE : 250,
                onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                  if (top) strip.scrolled(contentOffset.y);
                  if (onNearEnd !== undefined && layoutMeasurement.height + contentOffset.y >= contentSize.height - NEAR_END) onNearEnd();
                },
              })}
        >
          {/* The page's whole top, its own drawing or its picture, is what may run under the clock. */}
          {top ? (
            <StripPicture strip={strip} testID="cover-top" style={styles.bleed}>
              {hero !== undefined ? hero : whole !== undefined ? <WholePictureTop picture={whole} {...(titleOnPicture ? { title } : {})} fade={fade} {...(wholeMost === undefined ? {} : { most: wholeMost })} /> : picture === undefined ? null : <PictureTop picture={picture} tall={tall} title={title} fade={fade} />}
            </StripPicture>
          ) : null}
          {/* On a wide screen what the page says stays a column in the middle; its picture still runs across. */}
          <View testID="cover-column" style={[styles.column, top ? styles.columnUnderPicture : null]}>
            {children}
          </View>
        </ScrollView>
        {top ? strip.strip : null}
        {!top ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            testID={`close-${title}`}
            onPress={onClose}
            style={[styles.close, isBack ? styles.back : styles.onPicture, back === "onPicture" ? styles.backDark : null, { top: insets.top + gap, left: (isBack ? sizes.edge : 8) + freed.left }]}
          >
            <Icon name={isBack ? "back" : "x"} size={isBack ? 18 : 20} />
          </Pressable>
        )}
        {!top || pictureAction === undefined ? null : <View style={[styles.onPictureEnd, { top: insets.top + CLOSE_GAP, right: sizes.edge + freed.right }]}>{pictureAction}</View>}
        {foot === undefined ? null : (
          <View style={[styles.foot, under === undefined ? null : styles.footRaised, { paddingBottom: insets.bottom + 12 }]}>
            <View testID="cover-foot" style={styles.footLines}>
              {foot}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
      {box}
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  linedBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colours.line },
  round: { backgroundColor: colours.fill, borderWidth: 1, borderColor: colours.lineStrong },
  barWords: { flex: 1, gap: 1 },
  close: { width: sizes.press, height: sizes.press, alignItems: "center", justifyContent: "center", borderRadius: sizes.round },
  title: { flex: 1, textAlign: "center" },
  titleStart: { textAlign: "left" },
  // With words across from the ✕, both sides are one width, so the title stays in the middle.
  side: { width: 92 },
  sideEnd: { alignItems: "flex-end" },
  body: { paddingHorizontal: sizes.edge, paddingTop: 8, paddingBottom: 24, gap: 24 },
  underPicture: { paddingTop: 0, gap: 16 },
  underLine: { paddingTop: 16 },
  // Inside the page's edge already, so as wide as a tab page's boxes inside theirs.
  column: { ...PAGE_COLUMN, maxWidth: PAGE_MOST - sizes.edge * 2, gap: 24 },
  columnUnderPicture: { gap: 16 },
  bleed: { marginHorizontal: -sizes.edge },
  onPicture: { position: "absolute", left: 8, backgroundColor: colours.veil },
  // As the Back button of every page inside the Gym tab (StickerTop).
  back: { position: "absolute", borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.fill },
  backDark: { backgroundColor: colours.veil },
  onPictureEnd: { position: "absolute", right: sizes.edge, minHeight: sizes.press, justifyContent: "center" },
  // Its one action stays a button's width, never a bar across a tablet.
  footLines: { ...READABLE, maxWidth: READABLE_MOST - sizes.edge * 2, gap: 6 },
  footRaised: { backgroundColor: colours.footBar },
  foot: {
    paddingTop: 12,
    paddingHorizontal: sizes.edge,
    borderTopWidth: 1,
    borderTopColor: colours.line,
    backgroundColor: colours.page,
  },
});
