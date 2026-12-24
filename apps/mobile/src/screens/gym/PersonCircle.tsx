import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { boardLook, colours, medalShades } from "../../look/colours";
import { fonts, Txt } from "../../look/Txt";
import { Wreath } from "../../look/Wreath";
import { usePersonPictureFile } from "./usePersonPicture";

/** `staff` and `member`: who wrote a post or a comment. `face`: a person at the top of their own page. */
export type CircleTone = "plain" | "gold" | "silver" | "bronze" | "mine" | "staff" | "member" | "face";

/** A person in their circle, wherever the app shows them: their own picture (44d) at a page's business (`PicturesAt`), or
 *  their letters where they have none, or until it has come. On a board the circle is the metal of their place, and orange for
 *  the person holding the phone; round a picture that is its ring. `userId` null: letters alone. */
export function PersonCircle({ person, size, tone = "plain", glow = false, wreath = false }: { person: { userId: string | null; initials: string }; size: number; tone?: CircleTone; glow?: boolean; wreath?: boolean }) {
  const uri = usePersonPictureFile(person.userId);
  // A file the phone cannot draw leaves the letters.
  const [broken, setBroken] = useState<string | null>(null);
  const shown = uri !== null && uri !== broken;
  const round = { width: size, height: size, borderRadius: size / 2 };
  // The wreath's leaves stand round a circle 54 across in a box of 78.
  const leaves = Math.round((size * 78) / 54);
  const letters = Math.round(size * (tone === "staff" || tone === "member" || tone === "face" ? 0.31 : 0.36));
  const ring = tone === "face" ? FACE_RING : shown ? RING[tone] : 0;
  const inside = size - ring * 2;
  return (
    <View testID={`person-${person.userId ?? "letters"}`} style={[styles.circle, round, styles[tone], glow && tone === "gold" ? styles.goldGlow : null, glow && tone === "mine" ? styles.mineGlow : null]}>
      {wreath ? (
        <View testID="wreath" style={[styles.wreath, { left: (size - leaves) / 2, top: (size - leaves) / 2 }]} pointerEvents="none">
          <Wreath size={leaves} />
        </View>
      ) : null}
      {shown ? (
        <Image
          testID={`person-picture-${person.userId ?? ""}`}
          source={{ uri }}
          resizeMode="cover"
          accessible={false}
          onError={() => {
            setBroken(uri);
          }}
          style={{ width: inside, height: inside, borderRadius: inside / 2 }}
        />
      ) : (
        // The circle's whole width: measured to its own letters, a rounded width cut two letters to "L.." on an opened fold.
        <Txt colour={LETTERS[tone]} numberOfLines={1} fit style={{ width: size - 4, textAlign: "center", fontFamily: fonts.bold, fontSize: letters, lineHeight: Math.round(letters * 1.3) }}>
          {person.initials}
        </Txt>
      )}
    </View>
  );
}

const LETTERS = { plain: "textSoft", mine: "onOrange", gold: "onBar", silver: "onBar", bronze: "onBar", staff: "orange", member: "text", face: "orange" } as const;
const FACE_RING = 5;
/** How much of the circle a picture leaves for its ring. */
const RING: Record<CircleTone, number> = { plain: 0, gold: 3, silver: 3, bronze: 3, mine: 3, staff: 1, member: 1, face: FACE_RING };

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
  wreath: { position: "absolute" },
  plain: { backgroundColor: colours.fill },
  gold: { backgroundColor: colours.goldFoil, experimental_backgroundImage: medalShades.gold },
  silver: { backgroundColor: colours.lightLine, experimental_backgroundImage: medalShades.silver },
  bronze: { backgroundColor: boardLook.bronzeNumber, experimental_backgroundImage: medalShades.bronze },
  mine: { backgroundColor: colours.orange },
  staff: { backgroundColor: colours.orangeFill, borderWidth: 1, borderColor: colours.orangeLine },
  member: { backgroundColor: colours.fill, borderWidth: 1, borderColor: colours.lineStrong },
  face: { borderWidth: 2, borderColor: colours.orange, backgroundColor: colours.raised },
  goldGlow: { boxShadow: boardLook.goldGlow },
  mineGlow: { boxShadow: boardLook.mineGlow },
});
