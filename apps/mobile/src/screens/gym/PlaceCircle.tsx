import { useContext, useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { placeLogoPath } from "@app/shared";
import { colours, objects } from "../../look/colours";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { CopyContext } from "../ThisCopy";
import { placeLogo } from "./placeLogos";

/** The first letters of a name's first two words: "Asana Studio Austin" is AS, "Zoë" is Z. */
export function lettersOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

/** A picture this much wider than tall, or taller than wide, is a wordmark: shown whole on white, never cut to the circle. */
const NEARLY_SQUARE = 1.25;

/** A business in its circle (44a; Kd, 2026-12-24: "in circle the studio or gym profile should be"): its own logo, the one
 *  staff add on its website, or its letters on orange where it has none, or until its logo has come. */
export function PlaceCircle({ gymId, name, logoId, size, ring = false }: { gymId: string; name: string; logoId: string | null; size: number; ring?: boolean }) {
  const uri = usePlaceLogo(gymId, logoId);
  // A file the phone cannot draw leaves the letters.
  const [broken, setBroken] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const round = { width: size, height: size, borderRadius: size / 2 };
  const shown = uri !== null && uri !== broken;
  return (
    <View testID={`place-circle-${gymId}`} style={[styles.circle, round, ring ? styles.ring : null, shown ? styles.ground : styles.letters]}>
      {shown ? (
        <Image
          testID={`place-logo-${gymId}`}
          source={{ uri }}
          resizeMode={whole ? "contain" : "cover"}
          accessible={false}
          onLoad={(event) => {
            const { width, height } = event.nativeEvent.source;
            setWhole(width > 0 && height > 0 && Math.max(width / height, height / width) > NEARLY_SQUARE);
          }}
          onError={() => {
            setBroken(uri);
          }}
          style={whole ? { width: size * 0.8, height: size * 0.8 } : { width: size, height: size }}
        />
      ) : (
        // The circle's whole width: measured to its own letters, a rounded width cut "LP" to "L.." on an opened fold.
        <Txt colour="onOrange" numberOfLines={1} style={{ width: size, textAlign: "center", fontFamily: fonts.bold, fontSize: Math.round(size * 0.36), lineHeight: Math.round(size * 0.46) }}>
          {lettersOf(name)}
        </Txt>
      )}
    </View>
  );
}

/** The logo's file on this phone, or null until it has come (or where there is none). */
function usePlaceLogo(gymId: string, logoId: string | null): string | null {
  const { session } = useSession();
  const apiUrl = useContext(CopyContext).extra?.apiUrl;
  const [held, setHeld] = useState<{ logoId: string; uri: string } | null>(null);
  useEffect(() => {
    if (logoId === null || apiUrl === undefined) return undefined;
    let live = true;
    placeLogo(`${apiUrl}${placeLogoPath(gymId, logoId)}`, logoId, session).then(
      (uri) => {
        if (live) setHeld({ logoId, uri });
      },
      // Not here now: the letters stay, and it is asked again the next time a page shows it.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [apiUrl, gymId, logoId, session]);
  // One business's logo is never drawn for another, nor an old one for a new.
  return held !== null && held.logoId === logoId ? held.uri : null;
}

const styles = StyleSheet.create({
  circle: { overflow: "hidden", alignItems: "center", justifyContent: "center", flexShrink: 0, borderWidth: 0, borderColor: colours.placeRing },
  ring: { borderWidth: 2 },
  ground: { backgroundColor: colours.light },
  letters: { backgroundColor: colours.orange, experimental_backgroundImage: objects.letters },
});
