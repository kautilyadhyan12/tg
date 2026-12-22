import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { sizes } from "./colours";
import { usePageSize } from "./Sides";
import { acrossFor } from "./sizing";

/** How many boxes a row of this page holds (`acrossFor`): a phone's own number on a phone; on a wide screen as many as fit
 *  at `least` points each, up to `most` (21h-iii-a). */
export function useAcross(phone: number, least: number, most: number): number {
  return acrossFor(usePageSize().width, phone, least, most);
}

/** Boxes side by side on a wide screen, `least` points or more each, up to `most` a row; one under another on a phone, as
 *  always. An unfilled last row keeps each box its share. Nothing a box says or does changes. */
export function Across({ children, least, most, gap = sizes.gap, testID }: { children: ReactNode; least: number; most: number; gap?: number; testID?: string }) {
  const across = useAcross(1, least, most);
  const boxes = Children.toArray(children);
  if (across <= 1) return <>{boxes}</>;
  const rows: ReactNode[][] = [];
  for (let i = 0; i < boxes.length; i += across) rows.push(boxes.slice(i, i + across));
  return (
    <View testID={testID} style={{ gap }}>
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, { gap }]}>
          {row.map((box, k) => (
            <View key={k} style={styles.cell}>
              {box}
            </View>
          ))}
          {Array.from({ length: across - row.length }, (_, k) => (
            <View key={`room${String(k)}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch" },
  cell: { flex: 1, minWidth: 0 },
});
