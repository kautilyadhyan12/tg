import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { orgWords, type FormerOrg, type MyInvitation, type MyOrg } from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Card";
import { colours, objects, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { placeLine } from "../Invitation";
import { PlaceCircle } from "./PlaceCircle";

// The place shown, as a card with Show my pass, and the one line under it that opens every other thing there is about the
// person's places (44a; Kd at its click-through, 2026-12-23: "what are you trying to make a mix veg?"): a place's page is
// that place's alone. Another place, what it asks them to sign, an invitation and a place that removed them are all in the
// list, and a count on the line says something there waits for them.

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

/** What a place asks the person to sign, in a few words for the list; null for nothing. */
export function toSignWords(place: Pick<MyOrg, "waiver" | "agreementsToSign">): string | null {
  const agreement = place.agreementsToSign.length === 0 ? null : place.agreementsToSign.length === 1 ? "greement" : "greements";
  if (place.waiver === "to_sign") return agreement === null ? "Waiver to sign" : `Waiver and a${agreement} to sign`;
  return agreement === null ? null : `A${agreement} to sign`;
}

interface PlacesLineProps {
  places: readonly MyOrg[];
  shownId: string;
  heading: string;
  invitations: readonly MyInvitation[];
  /** The places that lately removed them. */
  left: readonly FormerOrg[];
  onPick: (id: string) => void;
  onInvitation: (invitation: MyInvitation) => void;
}

/** What the line says of the places that lately removed them, or null: the place they had is gone from the page, and that is
 *  never silent. Nothing waits for them there, so it is not in the orange count. */
export const endedWords = (left: number): string | null => (left === 0 ? null : left === 1 ? "1 membership ended" : `${String(left)} memberships ended`);

/** The line under the place's card, and the list it opens: each place with its own circle, its kind and what it asks them to
 *  sign, a tick on the one shown; then their invitations; then a place that removed them. Not drawn where the place shown is
 *  all there is. */
export function PlacesLine({ places, shownId, heading, invitations, left, onPick, onInvitation }: PlacesLineProps) {
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  if (places.length < 2 && invitations.length === 0 && left.length === 0) return null;
  const waiting = places.filter((place) => place.id !== shownId && toSignWords(place) !== null).length + invitations.filter((one) => one.state === "pending").length;
  const words =
    places.length > 1 ? `${String(places.length)} places · choose another` : invitations.length > 0 ? `${String(invitations.length)} invitation${invitations.length === 1 ? "" : "s"}` : "Your places";
  const ended = endedWords(left.length);
  return (
    <>
      <Pressable
        testID="places-line"
        accessibilityRole="button"
        accessibilityLabel={[words, ...(waiting === 0 ? [] : [`${String(waiting)} waiting for you`]), ...(ended === null ? [] : [ended])].join(", ")}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(true);
        }}
        style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
      >
        <View style={styles.lineWords}>
          <Txt colour="text" style={styles.lineFirst}>
            {words}
          </Txt>
          {ended === null ? null : <Txt kind="small">{ended}</Txt>}
        </View>
        {waiting === 0 ? null : (
          <View style={styles.dot}>
            <Txt colour="onStrip" style={styles.count}>
              {String(waiting)}
            </Txt>
          </View>
        )}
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
          {places.map((place, i) => {
            const kind = placeLine(place.orgType, place.city);
            const toSign = toSignWords(place);
            return (
              <Pressable
                key={place.id}
                accessibilityRole="radio"
                accessibilityLabel={`${place.name}, ${kind}${toSign === null ? "" : `, ${toSign}`}`}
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
                  <Txt kind="small">{kind}</Txt>
                  {toSign === null ? null : (
                    <Txt kind="small" colour="orange" style={styles.toSign}>
                      {toSign}
                    </Txt>
                  )}
                </View>
                {place.id === shownId ? <Icon name="check" size={18} colour="orange" /> : null}
              </Pressable>
            );
          })}
          {invitations.length === 0 ? null : (
            <Txt kind="eyebrow" style={styles.part}>
              Invitations
            </Txt>
          )}
          {invitations.map((invitation, i) => (
            <Pressable
              key={invitation.id}
              accessibilityRole="button"
              accessibilityLabel={`View invitation from ${invitation.gym.name}`}
              onPress={() => {
                setOpen(false);
                onInvitation(invitation);
              }}
              style={({ pressed }) => [styles.row, i === 0 ? null : styles.rowLine, pressed ? styles.pressed : null]}
            >
              <PlaceCircle gymId={invitation.gym.id} name={invitation.gym.name} logoId={invitation.gym.logoId} size={42} />
              <View style={styles.grow}>
                <Txt kind="strong" numberOfLines={2}>
                  {invitation.gym.name}
                </Txt>
                <Txt kind="small">{placeLine(invitation.gym.orgType, invitation.gym.city)}</Txt>
                <Txt kind="small" colour={invitation.state === "pending" ? "orange" : "textSoft"} style={styles.toSign}>
                  {invitation.state === "pending" ? "Invited" : "Declined"}
                </Txt>
              </View>
              <Icon name="go" size={16} colour="textSoft" />
            </Pressable>
          ))}
          {left.length === 0 ? null : <View style={styles.leftGap} />}
          {left.map((org) => (
            <PlaceLeft key={org.id} org={org} />
          ))}
        </ScrollView>
      </Sheet>
    </>
  );
}

/** A place that lately removed them: its name and that sentence, faint, with nothing to press. */
export function PlaceLeft({ org }: { org: FormerOrg }) {
  return (
    <View testID={`place-left-${org.id}`} style={styles.gone}>
      <PlaceCircle gymId={org.id} name={org.name} logoId={org.logoId} size={40} />
      <View style={styles.grow}>
        <Txt kind="h3" numberOfLines={1}>
          {org.name}
        </Txt>
        <Txt kind="small">
          You’re no longer a {orgWords(org.orgType).person} of {org.name}
        </Txt>
      </View>
    </View>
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
  name: { fontSize: 20, ...WHOLE_LETTERS, letterSpacing: -0.3 },
  sub: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 4, marginTop: 3 },
  kind: { flexShrink: 1 },
  // The words beside the button; under it where the two do not fit side by side.
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 6 },
  say: { flexGrow: 100, flexShrink: 1, flexBasis: 160 },
  // As wide as its words beside the sentence; the whole row where it stands under it.
  pass: { flexGrow: 1 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: sizes.press, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.fill },
  lineWords: { flex: 1, paddingVertical: 8 },
  lineFirst: { fontFamily: fonts.semibold },
  dot: { minWidth: 22, minHeight: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colours.orange },
  count: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 17 },
  toSign: { fontFamily: fonts.semibold },
  part: { marginTop: 18, marginBottom: 4 },
  leftGap: { height: 14 },
  gone: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderStyle: "dashed", borderColor: colours.grab },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10 },
  rowLine: { borderTopWidth: 1, borderTopColor: colours.line },
  waitingCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: colours.track },
  pressed: { opacity: 0.85 },
});
