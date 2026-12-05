import { useContext, useEffect, useState, type ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { START_WORDS } from "@app/shared";
import { Logo } from "../look/Card";
import { colours, sizes } from "../look/colours";
import { fonts, Txt } from "../look/Txt";
import type { KeyStore } from "../session/session";
import { legalUrl } from "./legalLinks";
import { CopyContext } from "./ThisCopy";

// Somebody Before you start turned away (14e-i): their account is already gone and nothing about them
// kept. For a day this phone shows only the sorry, in place of the sign-in, so the same person cannot
// sign in again at once and type an older year. Only the instant it ends is kept, never who it was.

type Seen = { kind: "reading" } | { kind: "sorry" } | { kind: "open" };

export function TurnedAwayGate({ store, children }: { store: KeyStore; children: ReactNode }) {
  const [seen, setSeen] = useState<Seen>({ kind: "reading" });
  useEffect(() => {
    // Left before the store answered: its answer is nobody's.
    const run = { live: true };
    void (async () => {
      const until = await store.read().catch(() => null);
      const ends = until === null ? Number.NaN : Date.parse(until);
      if (!run.live) return;
      if (Number.isFinite(ends) && ends > Date.now()) {
        setSeen({ kind: "sorry" });
        return;
      }
      setSeen({ kind: "open" });
      // The day is over: the instant goes too.
      if (until !== null) await store.clear().catch(() => undefined);
    })();
    return () => {
      run.live = false;
    };
  }, [store]);
  if (seen.kind === "reading") return <View style={styles.page} />;
  if (seen.kind === "sorry") return <TurnedAway />;
  return <>{children}</>;
}

function TurnedAway() {
  const insets = useSafeAreaInsets();
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const privacy = legalUrl(webUrl, "privacy");
  return (
    <View style={[styles.page, styles.fill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.brand}>
        <Logo />
        <Txt kind="strong" style={styles.brandName}>
          KWAZO
        </Txt>
      </View>
      <Txt kind="h1">{START_WORDS.turnedAwayTitle}</Txt>
      <Txt>{START_WORDS.turnedAwayText}</Txt>
      {privacy === null ? null : (
        <Txt kind="small" colour="orange" onPress={() => { Linking.openURL(privacy).catch(() => undefined); }}>
          Privacy Policy
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  fill: { justifyContent: "center", paddingHorizontal: sizes.edge, gap: 16 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandName: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
});
