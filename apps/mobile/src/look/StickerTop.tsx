import { useRef, useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./Button";
import { colours, objects, shadows, sizes } from "./colours";
import { Icon } from "./Icon";
import { pictures, stickerStands, type PictureName } from "./pictures";
import { StandLight } from "./Shelves";
import { BACK_TOP, SHELF, TOP_ROW, stickerOnShelf, stickerTopHeight } from "./sizing";
import { FadesAtTop } from "./TopStrip";
import { Txt } from "./Txt";
import { useNow, useWatched, type Watched } from "./watched";

// The pages inside the Gym tab (43f-ii, Kd 2026-12-21; one line on its shelf since 44a): a black band from the top of the
// phone, and in one line the Back button, the place's name over the page's title, and the page's sticker standing on the
// app's own shelf at the right in a soft light.

/** The bar that holds the Back button once the page has scrolled. */
const BACK_BAR = BACK_TOP + sizes.press + 8;
/** Under the page's row in the bar, and the bar's own line. */
const BAR_ROW_FOOT = 8;
const BAR_LINE = 1;
/** How far a page scrolls before its band's line begins to slide under the Back button. */
const BAND_PAST = stickerTopHeight(0) - BACK_BAR;

/** A picture with no empty edge of its own. */
const WHOLE = { width: 1, height: 1, right: 0, foot: 0 };

/** The band. It grows with its words (the largest text), never cuts them. */
/** `bleed`: it sits in a list that keeps the page's edge, and runs past that edge to the phone's (a place measured in the
 *  list, such as a class a notification opened, is then measured from the list's own top). */
export function StickerTop({ sticker, eyebrow, title, bleed = false }: { sticker: PictureName; eyebrow: string; title: string; bleed?: boolean }) {
  const top = useSafeAreaInsets().top;
  const at = stickerOnShelf(stickerStands[sticker] ?? WHOLE);
  return (
    <View testID="sticker-top" style={[styles.band, bleed ? styles.bleed : null, { paddingTop: top }]}>
      {/* Kept to the band: the picture's own black runs on below the sticker's foot. */}
      <View style={styles.stands} pointerEvents="none">
        <Image testID="sticker-top-picture" source={pictures[sticker]} resizeMode="contain" style={[styles.sticker, { width: at.side, height: at.side, right: at.right, bottom: at.bottom }]} accessible={false} />
      </View>
      <View style={[styles.light, { width: at.wide + 60 }]} pointerEvents="none">
        <StandLight />
      </View>
      <View style={styles.shelf} pointerEvents="none" />
      {/* Between the Back button and the sticker, each on one line: a long title draws smaller to fit whole. */}
      <FadesAtTop testID="picture-title" style={[styles.words, { marginRight: at.wide + 12 }]}>
        <Txt kind="eyebrow" numberOfLines={1}>
          {eyebrow}
        </Txt>
        <Txt kind="h1" numberOfLines={1} fit>
          {title}
        </Txt>
      </FadesAtTop>
    </View>
  );
}

/** Whether the page has scrolled its band under the Back button, which then gets a bar so it never sits on the rows. */
export function useBandScrolled(): { scrolled: boolean; onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void } {
  const [scrolled, setScrolled] = useState(false);
  return {
    scrolled,
    onScroll: (event) => {
      setScrolled(event.nativeEvent.contentOffset.y > BAND_PAST);
    },
  };
}

/** How much of the top of the page the Back bar covers once the band has scrolled away: a place scrolled to for the member
 *  (a class or an event a notification opened, Card on file) is scrolled this much less, so it shows under the bar. */
export function useBackBarHeight(): number {
  return useSafeAreaInsets().top + BACK_BAR;
}

interface Scrolled {
  /** The band has gone under the Back button. */
  band: boolean;
  /** The page's own row has gone under the bar, which then holds it. */
  row: boolean;
}

/** A page whose list scrolls under Back and, where it has one, under a row that stays at the top (the seven days, 44c). What
 *  has scrolled away is told to `PinnedBack` alone, never drawing the list again. `onRow`: the row's own layout, measured from
 *  the list's top. `covered`: how much of the screen's top the bar takes with that row in it, so that a place scrolled to for
 *  the person shows under it. */
export function usePinnedRow(): { scrolled: Watched<Scrolled>; onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void; onRow: (event: LayoutChangeEvent) => void; covered: () => number } {
  const bar = useBackBarHeight();
  const rowAt = useRef<number | null>(null);
  const rowTall = useRef<number | null>(null);
  const { watched, change } = useWatched<Scrolled>({ band: false, row: false }, (x, y) => x.band === y.band && x.row === y.row);
  return {
    scrolled: watched,
    onScroll: (event) => {
      const { y } = event.nativeEvent.contentOffset;
      change({ band: y > BAND_PAST, row: rowAt.current !== null && y > rowAt.current - bar });
    },
    onRow: (event) => {
      rowAt.current = event.nativeEvent.layout.y;
      rowTall.current = event.nativeEvent.layout.height;
    },
    covered: () => bar + (rowTall.current === null ? 0 : rowTall.current + BAR_ROW_FOOT + BAR_LINE),
  };
}

/** Back over such a page, its bar, and the page's row in the bar once it has scrolled away. */
export function PinnedBack({ title, scrolled, onClose, children }: { title: string; scrolled: Watched<Scrolled>; onClose: () => void; children?: ReactNode }) {
  const now = useNow(scrolled);
  return (
    <BackOver title={title} scrolled={now.band} onClose={onClose}>
      {now.row ? children : null}
    </BackOver>
  );
}

/** The Back button over the band, and the page's title in a bar behind it once the band has scrolled away, with the page's
 *  own row under it (`children`) where it has one. Drawn before the list, so a screen reader reaches Back first, and held
 *  over it. */
export function BackOver({ title, scrolled, onClose, children }: { title: string; scrolled: boolean; onClose: () => void; children?: ReactNode }) {
  const top = useSafeAreaInsets().top;
  return (
    <>
      {scrolled ? (
        <View testID="back-bar" style={styles.bar}>
          <View style={[styles.barTitle, { minHeight: top + BACK_BAR }]}>
            <Txt kind="h3" numberOfLines={1}>
              {title}
            </Txt>
          </View>
          {children === undefined || children === null ? null : <View style={styles.barRow}>{children}</View>}
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[styles.back, { top: top + BACK_TOP }]}>
        <Icon name="back" size={18} />
      </Pressable>
    </>
  );
}

/** A page with nothing in it yet: one box, one bold line, one soft line, and its button where it has one. */
export function EmptyBox({ bold, soft, button, testID }: { bold: string; soft?: string | null; button?: { label: string; say?: string; onPress: () => void } | null; testID?: string }) {
  return (
    <View testID={testID ?? "empty-box"} style={styles.empty}>
      <Txt kind="strong" style={styles.centre}>
        {bold}
      </Txt>
      {soft === undefined || soft === null ? null : (
        <Txt kind="body" style={styles.centre}>
          {soft}
        </Txt>
      )}
      {button === undefined || button === null ? null : (
        <Button label={button.label} kind="soft" small style={styles.emptyButton} onPress={button.onPress} {...(button.say === undefined ? {} : { say: button.say })} />
      )}
    </View>
  );
}

/** A row of a page inside the Gym tab, as the Dashboard's boxes: its words at the left, a fact or a button at the right. */
export function Row({ left, right, testID, children }: { left: ReactNode; right?: ReactNode; testID?: string; children?: ReactNode }) {
  return (
    <View testID={testID} style={styles.box}>
      <View style={styles.split}>
        <View style={styles.grow}>{left}</View>
        {right === undefined || right === null ? null : <View style={styles.right}>{right}</View>}
      </View>
      {children}
    </View>
  );
}

/** The line that says the times are the place's, not the phone's: soft, with a clock. */
export function ZoneLine({ words }: { words: string }) {
  return (
    <View style={styles.zone}>
      <Icon name="clock" size={14} colour="textSoft" />
      <Txt kind="small" style={styles.grow}>
        {words}
      </Txt>
    </View>
  );
}

export const gymPage = StyleSheet.create({
  /** The rows under the band. */
  list: { paddingHorizontal: sizes.edge, gap: 10 },
  box: { backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, borderRadius: 18, padding: 14, gap: 8 },
});

const styles = StyleSheet.create({
  band: { backgroundColor: colours.pictureBlack, paddingHorizontal: sizes.edge, paddingBottom: SHELF, marginBottom: 12 },
  bleed: { marginHorizontal: -sizes.edge },
  stands: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" },
  sticker: { position: "absolute" },
  light: { position: "absolute", right: -18, bottom: SHELF, height: TOP_ROW },
  shelf: { position: "absolute", left: -4, right: -4, bottom: 0, height: SHELF, borderRadius: 3, experimental_backgroundImage: objects.shelf, boxShadow: shadows.shelf },
  words: { minHeight: TOP_ROW, justifyContent: "center", gap: 2, marginLeft: sizes.press + 12, paddingVertical: 6 },
  back: {
    position: "absolute",
    zIndex: 3,
    // Held over the list on Android too; the elevation casts no shadow.
    elevation: 3,
    shadowColor: "transparent",
    left: sizes.edge,
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.press / 2,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  bar: {
    position: "absolute",
    zIndex: 2,
    elevation: 2,
    shadowColor: "transparent",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colours.page,
    borderBottomWidth: BAR_LINE,
    borderBottomColor: colours.lineStrong,
  },
  barTitle: { justifyContent: "flex-end", paddingLeft: sizes.edge + sizes.press + 12, paddingRight: sizes.edge, paddingBottom: 8 + (sizes.press - 20) / 2 },
  barRow: { paddingHorizontal: sizes.edge, paddingBottom: BAR_ROW_FOOT },
  empty: { backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, borderRadius: 18, paddingVertical: 26, paddingHorizontal: 22, gap: 6, alignItems: "center" },
  centre: { textAlign: "center" },
  emptyButton: { marginTop: 10 },
  box: { backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, borderRadius: 18, padding: 14, gap: 8 },
  split: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  right: { alignItems: "flex-end", flexShrink: 0, maxWidth: "50%" },
  zone: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
});
