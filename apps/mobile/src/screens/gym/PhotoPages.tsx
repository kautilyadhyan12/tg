import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FlatList, GestureHandlerRootView } from "react-native-gesture-handler";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { ZoomPhoto } from "./ZoomPhoto";

interface PhotoPagesProps {
  /** Open while it is not null: which photo is shown, and of what. */
  viewing: { listKey: string; ids: readonly string[]; index: number } | null;
  photo: (id: string) => ReactNode;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** One picture that is not one of several (a person's own photo, 38b): no "1 of 1" over it. */
  alone?: boolean;
}

/** Photos one at a time, the whole screen; slid left and right (Kd's click-through, 2026-10-30), and stepped by a screen
 *  reader's swipe up and down. A post's photos, and a post's photos before it goes up. */
export function PhotoPages({ viewing, photo, onIndex, onClose, alone = false }: PhotoPagesProps) {
  const insets = useSafeAreaInsets();
  const ids = viewing?.ids ?? [];
  const index = viewing === null ? 0 : Math.min(viewing.index, ids.length - 1);
  // One photo is the width the viewer is given.
  const [width, setWidth] = useState(0);
  const list = useRef<FlatList<string>>(null);
  // A photo being zoomed holds the pages still.
  const [held, setHeld] = useState(false);
  // A zoom goes with the page when it closes.
  const open = viewing !== null;
  useEffect(() => {
    if (!open) setHeld(false);
  }, [open]);
  const go = (to: number) => {
    if (to < 0 || to >= ids.length) return;
    onIndex(to);
    list.current?.scrollToIndex({ index: to, animated: true });
  };
  const counted = ids.length === 0 ? "" : alone ? "Photo" : `Photo ${String(index + 1)} of ${String(ids.length)}`;
  return (
    <Modal visible={viewing !== null} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView testID="photo-viewer" style={[styles.viewer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.head}>
          <Txt kind="h3" style={styles.grow}>
            {counted}
          </Txt>
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={styles.close}>
            <Icon name="x" size={18} />
          </Pressable>
        </View>
        <View
          testID="photo-pages"
          style={styles.grow}
          onLayout={(e) => {
            const next = e.nativeEvent.layout.width;
            // A new width starts the row again, and any zoom with it.
            if (next !== width) setHeld(false);
            setWidth(next);
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={counted}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => {
            go(e.nativeEvent.actionName === "increment" ? index + 1 : index - 1);
          }}
        >
          {viewing === null || width === 0 ? null : (
            <FlatList
              // A new width (a folding phone opening) starts the row again, on the photo it was on.
              key={`${viewing.listKey}-${String(width)}`}
              ref={list}
              testID="photo-list"
              data={ids}
              horizontal
              pagingEnabled
              scrollEnabled={!held}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(id) => id}
              initialScrollIndex={index}
              getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
              onMomentumScrollEnd={(e) => {
                onIndex(Math.round(e.nativeEvent.contentOffset.x / width));
              }}
              renderItem={({ item }) => (
                <View style={{ width, height: "100%" }}>
                  <ZoomPhoto onHeld={setHeld}>{photo(item)}</ZoomPhoto>
                </View>
              )}
            />
          )}
        </View>
        {ids.length < 2 ? null : (
          <View style={styles.dots}>
            {ids.map((id, i) => (
              <View key={id} style={[styles.dot, i === index ? styles.dotOn : null]} />
            ))}
          </View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Black all round and the photo from edge to edge, so that the photo is the whole thing.
  viewer: { flex: 1, backgroundColor: colours.pictureBlack, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: sizes.edge },
  grow: { flex: 1 },
  close: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    backgroundColor: colours.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  dots: { flexDirection: "row", justifyContent: "center", gap: 7 },
  dot: { width: 6, height: 6, borderRadius: sizes.round, backgroundColor: colours.dotOff },
  dotOn: { width: 16, backgroundColor: colours.text },
});
