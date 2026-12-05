import { render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text } from "react-native";
import { CoverPage } from "../../src/look/CoverPage";
import { WholePictureTop } from "../../src/look/PictureTop";
import type { WholeTopName } from "../../src/look/pictures";

// 31j: a page's own top picture drawn whole (Kd, 2026-12-05: "the pictures should not be cut and should come fully"). The
// walk on Kd's phone found the picture, laid out by its four edges alone, drawn at its own size, cut at the sides and
// spilling under the boxes: so the picture is told its exact size and place, and these check it is. The numbers are
// worked out by hand: the box is the picture's shape for the width, at most 55 % of the screen's height; the picture is
// drawn at that height, and what is left of the width is shared between its two sides.

const window = Dimensions.get("window");
const whole = Dimensions.get("screen");

/** As if on a phone of this size (dp); the test's own size is put back after each test, once it has looked. */
function onPhone(width: number, height: number): void {
  Dimensions.set({ window: { ...window, width, height }, screen: { ...whole, width, height } });
}

// The testing library takes each test's drawing down after it by itself.
afterEach(() => {
  Dimensions.set({ window, screen: whole });
});

const cases: [string, number, number, WholeTopName, number, number, number][] = [
  // name, phone width, phone height, picture, box height, room at each side, the picture's drawn width
  ["the runner poster, a phone like Kd's: 55 % of 960 is 528, drawn 352 wide", 432, 960, "greenrunner", 528, 40, 352],
  ["the runner poster, an opened folding phone", 690, 830, "greenrunner", 457, 193, 304],
  ["the runner poster, a small phone", 360, 760, "greenrunner", 418, 41, 278],
  ["the flow diagram, a tablet", 800, 1280, "fitnessflow", 704, 165, 470],
  ["the dumbbell painting, a phone like Kd's: its own shape, edge to edge", 432, 960, "elder", 288, 0, 432],
  ["the dumbbell painting, an opened folding phone", 690, 830, "elder", 457, 2, 686],
];

describe("a page's own top picture is drawn whole on every phone (31j)", () => {
  it.each(cases)("%s", async (_name, width, height, picture, box, side, drawn) => {
    onPhone(width, height);
    await render(<WholePictureTop picture={picture} />);
    expect(StyleSheet.flatten(screen.getByTestId("whole-top").props.style)).toMatchObject({ height: box });
    const image = screen.getByTestId("whole-top-picture");
    // Fitted whole inside its own place, never cut to fill it.
    expect(image.props.resizeMode).toBe("contain");
    expect(StyleSheet.flatten(image.props.style)).toMatchObject({ position: "absolute", top: 0, left: side, width: drawn, height: box });
    // Where there is room at the sides, the picture's edges melt into its ground on both; where there is none, nothing.
    expect(screen.queryAllByTestId("whole-top-side")).toHaveLength(side >= 1 ? 2 : 0);
  });

  it("Settings' page over Me shows its flow diagram whole, with the page's title on it", async () => {
    onPhone(432, 960);
    await render(
      <CoverPage open title="Settings" whole="fitnessflow" fade="light" onClose={() => undefined}>
        <Text>Your name</Text>
      </CoverPage>,
    );
    const image = screen.getByTestId("whole-top-picture");
    expect(image.props.resizeMode).toBe("contain");
    expect(StyleSheet.flatten(image.props.style)).toMatchObject({ left: 40, width: 352, height: 528 });
    expect(screen.getByText("Settings")).toBeTruthy();
    expect(screen.getByText("Your name")).toBeTruthy();
  });
});
