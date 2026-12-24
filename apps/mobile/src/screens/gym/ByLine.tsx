import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { GymPost } from "@app/shared";
import { colours, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { usePageSize } from "../../look/Sides";
import { MOST_TEXT_GROWTH } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { PersonCircle } from "./PersonCircle";
import { PlaceCircle } from "./PlaceCircle";
import { authorInitials, authorName, authorTag, canOpenPerson, personLink, timeGoesUnder } from "./updatesView";

// Who wrote it and when, the same for a post and a comment (44d; Kd: "MAY BE POSTS SHOULD BE LIKE TWITTER"): their circle in a
// column of its own at the left, and beside it one line with the name, "Staff" and the time.

/** The business the page is about, for a post nobody's name is on. */
export interface WritingPlace {
  id: string;
  logoId?: string | null;
}

type Written = Pick<GymPost, "author" | "fromMember" | "authorId">;

/** The writer's circle: a member's own picture or letters; staff's letters on orange; the business's own picture where the post
 *  has no person's name on it. */
export function WriterCircle({ writing, place, gymName, size, onPerson }: { writing: Written; place: WritingPlace; gymName: string; size: number; onPerson?: (() => void) | undefined }) {
  const circle =
    !writing.fromMember && writing.author.name === null ? (
      <PlaceCircle gymId={place.id} name={gymName} logoId={place.logoId ?? null} size={size} />
    ) : (
      <PersonCircle person={{ userId: writing.fromMember ? writing.authorId : null, initials: authorInitials(writing, gymName) }} size={size} tone={writing.fromMember ? "member" : "staff"} />
    );
  // The name beside it says the same thing to a screen reader.
  return onPerson === undefined || !canOpenPerson(writing) ? (
    <View>{circle}</View>
  ) : (
    <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={onPerson}>
      {circle}
    </Pressable>
  );
}

/** What stands beside the line's words: the dots, and the pin. */
const MENU_WIDE = 40;
const PIN_WIDE = 24;

/** `beside`: how much of the page's width is not this line's: its edges, the circle, and what a reply is moved in by. */
export function ByLine({ writing, gymName, posted, beside, testID, pinned = false, onPerson, onMenu, menuSay }: { writing: Written; gymName: string; posted: string; beside: number; testID: string; pinned?: boolean; onPerson?: (() => void) | undefined; onMenu?: (() => void) | undefined; menuSay: string }) {
  const { width, fontScale } = usePageSize();
  const tag = authorTag(writing);
  const name = authorName(writing, gymName);
  const when = [...(tag === null ? [] : [tag]), posted].join(" · ");
  const room = width - beside - (onMenu === undefined ? 0 : MENU_WIDE) - (pinned ? PIN_WIDE : 0);
  const stacked = timeGoesUnder(name, when, room, Math.min(MOST_TEXT_GROWTH, Math.max(1, fontScale)));
  const words = (
    <>
      <Txt kind="h3" numberOfLines={1} style={styles.name}>
        {name}
      </Txt>
      <Txt kind="small" numberOfLines={1} style={styles.when}>
        {stacked ? when : `· ${when}`}
      </Txt>
    </>
  );
  const line = [styles.words, stacked ? styles.stacked : null];
  return (
    <View style={styles.line}>
      {onPerson !== undefined && canOpenPerson(writing) ? (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={personLink(writing)} hitSlop={{ top: 12, bottom: 4 }} onPress={onPerson} style={line}>
          {words}
        </Pressable>
      ) : (
        <View style={line}>{words}</View>
      )}
      {pinned ? (
        <View testID="pinned" accessible accessibilityLabel="Pinned" style={styles.pin}>
          <Icon name="pushpin" size={16} colour="orange" filled />
        </View>
      ) : null}
      {onMenu === undefined ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={menuSay} hitSlop={MENU_SLOP} onPress={onMenu} style={styles.menu}>
          <Icon name="more" size={18} colour="textSoft" />
        </Pressable>
      )}
    </View>
  );
}
/** Drawn 32 tall beside one line of words, and pressed over 44. */
const MENU_SLOP = { top: 6, bottom: 6, left: 4, right: 8 };

/** One thing that can be done, in a box of options: a symbol and its words, a line between each and the next. */
export function OptionRow({ icon, label, say, first = false, colour = "text", testID, onPress }: { icon: IconName; label: string; say?: string; first?: boolean; colour?: "text" | "badText" | "textFaint"; testID?: string; onPress: (() => void) | null }) {
  const inside: ReactNode = (
    <>
      <Icon name={icon} size={18} colour={colour} />
      <Txt kind="strong" colour={colour} style={styles.grow}>
        {label}
      </Txt>
    </>
  );
  const row = [styles.option, first ? null : styles.rule];
  return onPress === null ? (
    <View testID={testID} style={row}>
      {inside}
    </View>
  ) : (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={say ?? label} onPress={onPress} style={({ pressed }) => [row, pressed ? styles.pressed : null]}>
      {inside}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  words: { flex: 1, flexDirection: "row", alignItems: "baseline", gap: 6 },
  stacked: { flexDirection: "column", alignItems: "flex-start", gap: 0 },
  // A long name ends in "…" so that the time always shows.
  name: { flexShrink: 1 },
  when: { flexShrink: 0, maxWidth: "100%" },
  pin: { transform: [{ rotate: "35deg" }] },
  menu: { minWidth: 32, minHeight: 32, alignItems: "flex-end", justifyContent: "center" },
  option: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingVertical: 8 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  pressed: { opacity: 0.7 },
  grow: { flex: 1, minHeight: sizes.press / 2 },
});
