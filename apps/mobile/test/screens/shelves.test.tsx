import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Shelves } from "../../src/look/Shelves";

/** A number of a style, as it is drawn. */
function styled(style: unknown, key: string): number {
  const flat: unknown = StyleSheet.flatten(style as object);
  const value: unknown = typeof flat === "object" && flat !== null ? (flat as Record<string, unknown>)[key] : undefined;
  return typeof value === "number" ? value : 0;
}

describe("a thing's name under its shelf (44a): no word is ever cut in two", () => {
  // The widest word as the phone measured it, in a box of 109 whose sides keep 4 each: 101 for the words.
  it.each([
    ["fits with room to spare", 80, false],
    ["fits exactly", 101, false],
    ["fits the box but not between its sides (Leaderboar / d, a small phone at its largest text)", 105, true],
    ["is wider than the box", 140, true],
  ])("a word that %s", async (_, widest, smaller) => {
    const view = await render(<Shelves rows={[[{ picture: "gymleaderboard", label: "Leaderboard", say: "Leaderboard at Iron House", onPress: () => undefined }]]} />);
    const name = screen.getByTestId("shelf-name");
    // The words twice: measured where nobody sees them, and drawn.
    const words = () => {
      const [measured, drawn] = screen.getAllByText("Leaderboard", { includeHiddenElements: true });
      if (measured === undefined || drawn === undefined) throw new Error("the name was expected twice");
      return { measured, size: styled(drawn.props.style, "fontSize") };
    };
    const whole = words().size;
    await fireEvent(name, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 109, height: 17 } } });
    await fireEvent(words().measured, "textLayout", { nativeEvent: { lines: [{ width: widest }] } });
    const { size } = words();
    expect(size < whole).toBe(smaller);
    // As wide as it is now drawn, it stands between the box's sides.
    expect((widest * size) / whole).toBeLessThanOrEqual(109 - styled(name.props.style, "paddingHorizontal") * 2);
    await view.unmount();
  });
});
