import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import type { MyOrg } from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Card";
import { colours, objects, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { placeLine } from "../Invitation";
import { PlaceCircle } from "./PlaceCircle";

// The places somebody belongs to, as cards (44a, Kd's drawing of 2026-12-22): the one shown lies in front with Show my
// pass, and the next look out behind it, their names on their edges; a press brings one to the front. With three or more
// one line under the cards opens the list of them all.

/** The place in front: who it is, that the person is a member, what it asks them to sign, and their pass. */
export function PlaceCard({ place, onPass, children }: { place: MyOrg; onPass: () => void; children: ReactNode }) {
  return (
    <View testID={`place-card-${place.id}`} style={styles.card}>
      <View style={styles.arcs} pointerEvents="none">
        <Svg width={260} height={260} viewBox="0 0 260 260" fill="none" stroke={colours.placeArcs} strokeWidth={1}>
          <Circle cx="130" cy="130" r="128" />
          <Circle cx="150" cy="120" r="84" />
          <Circle cx="172" cy="106" r="46" />
          <Path d="M130 0v260M0 130h260" />
        </Svg>
      </View>
      <View style={styles.head}>
        <PlaceCircle gymId={place.id} name={place.name} logoId={place.logoId} size={50} ring />
        <View style={styles.grow}>
          <Txt kind="h2" numberOfLines={2} style={styles.name}>
            {place.name}
          </Txt>
          <View style={styles.sub}>
            <Txt kind="small" numberOfLines={1} style={styles.kind}>
              {placeLine(place.orgType, place.city)}
            </Txt>
            <Pill label="Member" tone="good" icon="check" />
          </View>
        </View>
      </View>
      {children}
      <View style={styles.foot}>
        <Txt kind="small" style={styles.say}>
          {place.orgType === "personal_trainer" ? "Show your pass to your trainer when you arrive." : "Show your pass at the front desk when you arrive."}
        </Txt>
        <Button label="Show my pass" style={styles.pass} onPress={onPass} />
      </View>
    </View>
  );
}

/** How many cards look out behind the front one, and how far each runs on under the card before it. */
const BEHIND = 2;
const BACK_UNDER = 22;

/** The cards behind the front one, the next places in their order, over it on the page and under it in the pile. */
export function PlacesBehind({ places, shownId, onPick }: { places: readonly MyOrg[]; shownId: string; onPick: (id: string) => void }) {
  const at = places.findIndex((place) => place.id === shownId);
  const next = [...places.slice(at + 1), ...places.slice(0, Math.max(0, at))].slice(0, BEHIND);
  return (
    <View>
      {next.map((place, i) => (
        <Pressable
          key={place.id}
          testID={`place-behind-${place.id}`}
          accessibilityRole="button"
          accessibilityLabel={`Show ${place.name}`}
          onPress={() => {
            onPick(place.id);
          }}
          style={({ pressed }) => [styles.back, { marginHorizontal: 12 * (next.length - i) }, pressed ? styles.pressed : null]}
        >
          <Txt colour="text" numberOfLines={1} style={styles.backName}>
            {place.name}
          </Txt>
          <Icon name="go" size={15} colour="textSoft" />
        </Pressable>
      ))}
    </View>
  );
}

/** With three places or more, the line that opens them all: each with its own circle and its kind, a tick on the one shown. */
export function PlacesLine({ places, shownId, heading, onPick }: { places: readonly MyOrg[]; shownId: string; heading: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  const line = `${String(places.length)} places · choose another`;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={line}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(true);
        }}
        style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
      >
        <Txt colour="text" style={styles.lineWords}>
          {line}
        </Txt>
        <Icon name="down" size={16} colour="textSoft" />
      </Pressable>
      <Sheet
        open={open}
        title={heading}
        onClose={() => {
          setOpen(false);
        }}
      >
        <ScrollView testID="places-list" style={{ maxHeight: height * 0.62 }}>
          {places.map((place, i) => (
            <Pressable
              key={place.id}
              accessibilityRole="radio"
              accessibilityLabel={`${place.name}, ${placeLine(place.orgType, place.city)}`}
              accessibilityState={{ selected: place.id === shownId }}
              onPress={() => {
                setOpen(false);
                onPick(place.id);
              }}
              style={({ pressed }) => [styles.row, i === 0 ? null : styles.rowLine, pressed ? styles.pressed : null]}
            >
              <PlaceCircle gymId={place.id} name={place.name} logoId={place.logoId} size={42} />
              <View style={styles.grow}>
                <Txt kind="strong" numberOfLines={2}>
                  {place.name}
                </Txt>
                <Txt kind="small">{placeLine(place.orgType, place.city)}</Txt>
              </View>
              {place.id === shownId ? <Icon name="check" size={18} colour="orange" /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </>
  );
}

/** The card while the places are still being read: its own shape in soft grey. */
export function WaitingCard() {
  return (
    <View testID="place-waiting" style={styles.card}>
      <View style={styles.head}>
        <View style={styles.waitingCircle} />
        <View style={styles.grow}>
          <SoftBar kind="h3" width="70%" />
          <SoftBar kind="small" width="44%" />
        </View>
      </View>
      <View style={styles.foot}>
        <SoftBar kind="hero" width="42%" />
        <SoftBar kind="hero" width="40%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colours.placeEdge,
    overflow: "hidden",
    backgroundColor: colours.box,
    experimental_backgroundImage: objects.place,
    boxShadow: shadows.object,
  },
  arcs: { position: "absolute", right: -40, top: -50 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  name: { fontSize: 20, lineHeight: 25, letterSpacing: -0.3 },
  sub: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 4, marginTop: 3 },
  kind: { flexShrink: 1 },
  // The words beside the button; under it where the two do not fit side by side.
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 6 },
  say: { flexGrow: 100, flexShrink: 1, flexBasis: 160 },
  // As wide as its words beside the sentence; the whole row where it stands under it.
  pass: { flexGrow: 1 },
  // Each looks out by its name's height and runs on under the next.
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: sizes.press + BACK_UNDER,
    paddingBottom: BACK_UNDER,
    paddingHorizontal: 16,
    marginBottom: -BACK_UNDER,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: colours.placeEdgeSoft,
    backgroundColor: colours.box,
    experimental_backgroundImage: objects.placeBehind,
  },
  backName: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: sizes.press, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.fill },
  lineWords: { flex: 1, fontFamily: fonts.semibold },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10 },
  rowLine: { borderTopWidth: 1, borderTopColor: colours.line },
  waitingCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: colours.track },
  pressed: { opacity: 0.85 },
});
