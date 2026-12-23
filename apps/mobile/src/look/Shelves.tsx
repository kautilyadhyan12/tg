import { useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { colours, objects, shadows, sizes } from "./colours";
import { pictures, type PictureName } from "./pictures";
import { SoftBar } from "./Waiting";
import { fonts, Txt } from "./Txt";

// The things a member opens at a place (44a, Kd's drawing): his stickers standing on the app's own shelves, a name under
// each and nothing else. A row holds what goes together and closes up where the business does not have a thing.

export interface ShelfThing {
  picture: PictureName;
  label: string;
  /** What a screen reader says: the thing and the place it is at. */
  say: string;
  /** How many new messages wait, on the sticker's corner; null for none. */
  count?: string | null;
  onPress: () => void;
}

/** The room a sticker stands in over its shelf, and the most of it the sticker takes. */
const STAND = 84;
const STICKER = { width: 84, height: 78 } as const;

export function Shelves({ rows }: { rows: readonly (readonly ShelfThing[])[] }) {
  return (
    <View style={styles.shelves}>
      {rows
        .filter((row) => row.length > 0)
        .map((row) => (
          <Shelf key={row.map((thing) => thing.label).join()}>
            {row.map((thing) => (
              <Thing key={thing.label} thing={thing} />
            ))}
          </Shelf>
        ))}
    </View>
  );
}

function Shelf({ children }: { children: ReactNode }) {
  return (
    <View>
      {/* The stickers' own black behind them, from the page's; it runs to the phone's sides, so no sticker shows its square. */}
      <View style={styles.wall} pointerEvents="none" />
      <View style={styles.ledge} pointerEvents="none" />
      <View style={styles.row}>{children}</View>
    </View>
  );
}

function Thing({ thing }: { thing: ShelfThing }) {
  const own = Image.resolveAssetSource(pictures[thing.picture]);
  const scale = own.width > 0 && own.height > 0 ? Math.min(STICKER.width / own.width, STICKER.height / own.height) : 1;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={thing.say} onPress={thing.onPress} style={({ pressed }) => [styles.thing, pressed ? styles.pressed : null]}>
      <View style={styles.stand}>
        <Image source={pictures[thing.picture]} resizeMode="contain" style={{ width: Math.round(own.width * scale), height: Math.round(own.height * scale) }} accessible={false} />
        <StandLight />
        {thing.count === undefined || thing.count === null ? null : (
          <View style={styles.dot}>
            <Txt colour="onStrip" style={styles.count}>
              {thing.count}
            </Txt>
          </View>
        )}
      </View>
      <WholeWords label={thing.label} />
    </Pressable>
  );
}

/** The soft light a sticker stands in, over its foot: over it, never behind, as its picture stands on black. `round`: a
 *  whole pool of it, for a sticker on no shelf. */
export function StandLight({ round = false }: { round?: boolean }) {
  return (
    <View style={styles.light} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="stand" cx="0.5" cy="0.5" rx="0.5" ry="0.5">
            <Stop offset="0" stopColor={colours.shelfLight} stopOpacity={0.14} />
            <Stop offset="1" stopColor={colours.shelfLight} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50" cy={round ? 50 : 96} rx="50" ry={round ? 50 : 60} fill="url(#stand)" />
      </Svg>
    </View>
  );
}

/** A thing's name, each word whole: the next line takes a word that does not fit, and where the widest word is wider than
 *  the room the whole name grows smaller together, never cut in two ("Leaderboa / rd", Kd's click-through of 43e) and
 *  never two sizes in one name (its review, L1). The words are measured once, one to a line, where nobody sees them. */
function WholeWords({ label }: { label: string }) {
  const [room, setRoom] = useState<number | null>(null);
  const [widest, setWidest] = useState<number | null>(null);
  const shrink = room === null || widest === null || widest <= room ? 1 : (room / widest) * SHRINK_SPARE;
  return (
    <View
      testID="shelf-name"
      style={styles.name}
      onLayout={(event) => {
        // Between its sides: a word that fits the box alone would still be cut.
        setRoom(event.nativeEvent.layout.width - NAME_SIDE * 2);
      }}
    >
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Txt
          kind="h3"
          style={styles.word}
          onTextLayout={(event) => {
            setWidest(Math.max(0, ...event.nativeEvent.lines.map((line) => line.width)));
          }}
        >
          {label.split(" ").filter((word) => word !== "").join("\n")}
        </Txt>
      </View>
      <Txt kind="h3" style={[styles.word, shrink < 1 ? { fontSize: NAME_SIZE * shrink, lineHeight: NAME_LINE * shrink } : null]}>
        {label}
      </Txt>
    </View>
  );
}

/** Two shelves with soft grey things on them, while a place is still being read. */
export function WaitingShelves() {
  return (
    <View style={styles.shelves} aria-hidden>
      {[4, 3].map((things) => (
        <Shelf key={things}>
          {Array.from({ length: things }, (_, at) => (
            <View key={at} style={styles.thing}>
              <View style={styles.stand}>
                <View style={styles.waiting} />
              </View>
              <View style={[styles.name, styles.waitingName]}>
                <SoftBar width={48} />
              </View>
            </View>
          ))}
        </Shelf>
      ))}
    </View>
  );
}

const NAME_SIZE = 13;
const NAME_LINE = 17;
const NAME_SIDE = 4;
/** A little under the measured room, so a shrunk word is never a hair too wide and cut after all. */
const SHRINK_SPARE = 0.97;
const LEDGE = 9;

const styles = StyleSheet.create({
  shelves: { gap: 20 },
  wall: { position: "absolute", left: -sizes.edge, right: -sizes.edge, top: -20, height: STAND + 20, experimental_backgroundImage: objects.wall },
  ledge: { position: "absolute", left: -4, right: -4, top: STAND, height: LEDGE, borderRadius: 3, experimental_backgroundImage: objects.shelf, boxShadow: shadows.shelf },
  row: { flexDirection: "row", justifyContent: "space-around" },
  thing: { flex: 1, maxWidth: 132, alignItems: "center" },
  stand: { height: STAND, minWidth: STICKER.width, alignItems: "center", justifyContent: "flex-end" },
  light: { position: "absolute", left: -8, right: -8, top: 8, bottom: 0 },
  dot: { position: "absolute", top: 0, right: -4, minWidth: 22, minHeight: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colours.orange },
  count: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 17 },
  name: { alignSelf: "stretch", marginTop: LEDGE + 9, paddingHorizontal: NAME_SIDE },
  word: { fontSize: NAME_SIZE, lineHeight: NAME_LINE, textAlign: "center" },
  // Off the thing, never seen: wide enough that no word of a name wraps while it is measured.
  measure: { position: "absolute", left: 0, top: 0, width: 1000, opacity: 0 },
  waiting: { width: 60, height: 60, borderRadius: 16, backgroundColor: colours.track },
  waitingName: { alignItems: "center" },
  pressed: { opacity: 0.85 },
});
