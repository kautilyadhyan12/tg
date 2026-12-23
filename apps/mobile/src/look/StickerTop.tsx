import { useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./Button";
import { colours, objects, shadows, sizes } from "./colours";
import { Icon, type IconName } from "./Icon";
import { pictures, stickerStands, type PictureName } from "./pictures";
import { usePageSize } from "./Sides";
import { StandLight } from "./Shelves";
import { SHELF, stickerOnShelf, stickerTopHeight } from "./sizing";
import { FadesAtTop } from "./TopStrip";
import { Txt } from "./Txt";

// The pages inside the Gym tab (43f-ii, Kd 2026-12-21; on its shelf since 44a): a black band from the top of the phone, and
// at its foot the app's own shelf: the page's sticker stands on it at the right in a soft light, the place's name and the
// page's title at the left.

/** The Back button's place under the phone's clock, and the bar that holds it once the page has scrolled. */
const BACK_TOP = 12;
const BACK_BAR = BACK_TOP + sizes.press + 8;

/** A picture with no empty edge of its own. */
const WHOLE = { width: 1, height: 1, right: 0, foot: 0 };

/** The band. It grows with its words (the largest text), never cuts them. */
/** `bleed`: it sits in a list that keeps the page's edge, and runs past that edge to the phone's (a place measured in the
 *  list, such as a class a notification opened, is then measured from the list's own top). */
export function StickerTop({ sticker, eyebrow, title, bleed = false }: { sticker: PictureName; eyebrow: string; title: string; bleed?: boolean }) {
  const { width, height } = usePageSize();
  const top = useSafeAreaInsets().top;
  const band = stickerTopHeight(width, height);
  const at = stickerOnShelf(band, stickerStands[sticker] ?? WHOLE);
  return (
    <View testID="sticker-top" style={[styles.band, bleed ? styles.bleed : null, { minHeight: band, paddingTop: top + BACK_BAR }]}>
      {/* Kept to the band: the picture's own black runs on below the sticker's foot. */}
      <View style={styles.stands} pointerEvents="none">
        <Image testID="sticker-top-picture" source={pictures[sticker]} resizeMode="contain" style={[styles.sticker, { width: at.side, height: at.side, right: at.right, bottom: at.bottom }]} accessible={false} />
      </View>
      <View style={[styles.light, { height: band * 0.7 }]} pointerEvents="none">
        <StandLight />
      </View>
      <View style={styles.shelf} pointerEvents="none" />
      <FadesAtTop testID="picture-title" style={styles.words}>
        {/* A shade behind the words: on a narrow phone the title runs over the sticker's foot. */}
        <Txt kind="eyebrow" numberOfLines={1} style={styles.shade}>
          {eyebrow}
        </Txt>
        <Txt kind="h1" style={styles.shade}>
          {title}
        </Txt>
      </FadesAtTop>
    </View>
  );
}

/** Whether the page has scrolled its band under the Back button, which then gets a bar so it never sits on the rows. */
export function useBandScrolled(): { scrolled: boolean; onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void } {
  const { width, height } = usePageSize();
  const top = useSafeAreaInsets().top;
  const [scrolled, setScrolled] = useState(false);
  const past = stickerTopHeight(width, height) - top - BACK_BAR;
  return {
    scrolled,
    onScroll: (event) => {
      setScrolled(event.nativeEvent.contentOffset.y > past);
    },
  };
}

/** How much of the top of the page the Back bar covers once the band has scrolled away: a place scrolled to for the member
 *  (a class or an event a notification opened, Card on file) is scrolled this much less, so it shows under the bar. */
export function useBackBarHeight(): number {
  return useSafeAreaInsets().top + BACK_BAR;
}

/** The Back button over the band, and the page's title in a bar behind it once the band has scrolled away. Drawn before the
 *  list, so a screen reader reaches Back first, and held over it. */
export function BackOver({ title, scrolled, onClose }: { title: string; scrolled: boolean; onClose: () => void }) {
  const top = useSafeAreaInsets().top;
  return (
    <>
      {scrolled ? (
        <View testID="back-bar" style={[styles.bar, { minHeight: top + BACK_BAR }]}>
          <Txt kind="h3" numberOfLines={1}>
            {title}
          </Txt>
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

/** A box that opens something: its icon, its words and an arrow (Inbox's "Choose what … can send you"). */
export function LinkRow({ icon, label, say, onPress }: { icon: IconName; label: string; say?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say ?? label} onPress={onPress} style={({ pressed }) => [styles.box, styles.split, pressed ? styles.pressed : null]}>
      <View style={styles.badge}>
        <Icon name={icon} size={16} colour="orange" />
      </View>
      <Txt kind="strong" style={styles.grow}>
        {label}
      </Txt>
      <Icon name="go" size={16} colour="textSoft" />
    </Pressable>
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
  band: { backgroundColor: colours.pictureBlack, justifyContent: "flex-end", paddingHorizontal: sizes.edge, paddingBottom: SHELF + 14, marginBottom: 12 },
  bleed: { marginHorizontal: -sizes.edge },
  stands: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" },
  sticker: { position: "absolute" },
  light: { position: "absolute", right: -14, bottom: SHELF, width: 230 },
  shelf: { position: "absolute", left: -4, right: -4, bottom: 0, height: SHELF, borderRadius: 3, experimental_backgroundImage: objects.shelf, boxShadow: shadows.shelf },
  words: { gap: 4 },
  shade: { textShadowColor: colours.wordShadow, textShadowRadius: 8 },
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
    justifyContent: "flex-end",
    paddingLeft: sizes.edge + sizes.press + 12,
    paddingRight: sizes.edge,
    paddingBottom: 8 + (sizes.press - 20) / 2,
    backgroundColor: colours.page,
    borderBottomWidth: 1,
    borderBottomColor: colours.lineStrong,
  },
  empty: { backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, borderRadius: 18, paddingVertical: 26, paddingHorizontal: 22, gap: 6, alignItems: "center" },
  centre: { textAlign: "center" },
  emptyButton: { marginTop: 10 },
  box: { backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, borderRadius: 18, padding: 14, gap: 8 },
  split: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  right: { alignItems: "flex-end", flexShrink: 0, maxWidth: "50%" },
  pressed: { opacity: 0.85 },
  badge: { width: 32, height: 32, borderRadius: 16, backgroundColor: colours.orangeFill, alignItems: "center", justifyContent: "center" },
  zone: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
});
