import { act, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Button } from "../../src/look/Button";
import { colours } from "../../src/look/colours";
import { CoverPage } from "../../src/look/CoverPage";
import { Sheet } from "../../src/look/Sheet";
import { pageWidth, Sides, usePageSize } from "../../src/look/Sides";

// The opened iPhone Duo (ROADMAP Stage 5 41j-i): its clock and battery run down its right edge, over the page, and the app
// drew under them (41b-iii's pictures: a workout's Share, setup's Sign out, two of Settings' switches); a press there opens
// Apple's Control Center. iOS 27.2 tells an app to keep 84 points clear on that side (measured on the line to the Duo,
// 2026-12-16: top 0, left 0, bottom 34, right 84). Every other phone held upright keeps nothing at its sides.
const DUO = { top: 0, left: 0, bottom: 34, right: 84 };
const IPHONE = { top: 47, left: 0, bottom: 34, right: 0 };
let mockInsets = DUO;
jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: Record<string, unknown> }>("react-native-safe-area-context/jest/mock").default;
  return { ...mock, useSafeAreaInsets: () => mockInsets };
});

/** An element the test draws. */
type Drawn = ReturnType<typeof screen.getByTestId>;
const style = (node: Drawn): ViewStyle => StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
const within = (node: Drawn, outer: Drawn): boolean => {
  for (let at: Drawn | null = node; at !== null; at = at.parent) if (at === outer) return true;
  return false;
};

afterEach(() => {
  mockInsets = DUO;
});

describe("the page's width inside the phone's sides", () => {
  it.each([
    ["the opened iPhone Duo, its clock on the right", 466, { left: 0, right: 84 }, 382],
    ["an iPhone held upright", 402, { left: 0, right: 0 }, 402],
    ["an Android phone", 412, { left: 0, right: 0 }, 412],
    ["the Duo with its clock on the left (Split View's other side)", 466, { left: 84, right: 0 }, 382],
    ["both sides kept", 466, { left: 20, right: 84 }, 362],
    ["a side the phone cannot read", 466, { left: Number.NaN, right: 84 }, 382],
    ["a side below nothing", 466, { left: -30, right: 0 }, 466],
    ["sides wider than the window", 60, { left: 40, right: 40 }, 0],
  ])("%s: %s points wide, sides %j, a page of %s", (_, window, sides, width) => {
    expect(pageWidth(window, sides)).toBe(width);
  });

  it("is what a screen sizing itself from the width reads, never the whole window", async () => {
    const was = Dimensions.get("window");
    function Width() {
      return <Text testID="width">{usePageSize().width}</Text>;
    }
    await act(() => {
      Dimensions.set({ window: { ...was, width: 466, height: 678 } });
    });
    try {
      await render(<Width />);
      expect(screen.getByTestId("width").props.children).toBe(382);
    } finally {
      await act(() => {
        Dimensions.set({ window: was });
      });
    }
  });
});

describe("a page keeps clear of the Duo's clock", () => {
  // The worst of it: a button a person presses lies under the clock, and the press opens Apple's Control Center.
  it("lays a page's Close and Share inside the Duo's right side, in the page's own colour", async () => {
    await render(
      <CoverPage open title="Leg day" picture="greekrun" onClose={() => undefined} pictureAction={<Button label="Share Leg day" onPress={() => undefined} />}>
        <View />
      </CoverPage>,
    );
    const sides = screen.getByTestId("sides");
    expect(style(sides).paddingRight).toBe(84);
    expect(style(sides).paddingLeft).toBe(0);
    expect(style(sides).backgroundColor).toBeDefined();
    const inner = sides.children[0];
    if (typeof inner === "string" || inner === undefined) throw new Error("Sides draws a view inside its sides.");
    // Everything the page draws is inside the inner view, whose box the padding narrows: a button placed on its edge
    // lies inside too, never at the window's own edge.
    expect(style(inner)).toEqual({ flex: 1 });
    for (const pressed of [screen.getByText("Share Leg day"), screen.getByLabelText("Close")]) expect(within(pressed, inner)).toBe(true);
  });

  // Round one, L1: a box from the bottom dims the page; the Duo's strip beside it is dimmed alike, and the box, its Close
  // among it, lies inside, clear of the clock when the box is tall.
  it("dims the Duo's strip beside a box from the bottom as it dims the page, and lays the box inside", async () => {
    await render(
      <Sheet open title="Log measurements" onClose={() => undefined}>
        <Text>Weight</Text>
      </Sheet>,
    );
    const sides = screen.getByTestId("sides");
    expect(style(sides).paddingRight).toBe(84);
    expect(style(sides).backgroundColor).toBe(colours.scrim);
    const inner = sides.children[0];
    if (typeof inner === "string" || inner === undefined) throw new Error("Sides draws a view inside its sides.");
    for (const pressed of [screen.getByText("Weight"), screen.getByLabelText("Close")]) expect(within(pressed, inner)).toBe(true);
  });

  // The re-check's N1: the dim is painted once, by the ground across the whole screen; nothing inside paints it again, on
  // the Duo or on a phone that keeps nothing at its sides (twice over, a page behind a box went 88 % black from 66 %).
  it.each([
    ["the Duo", DUO],
    ["an iPhone held upright", IPHONE],
  ])("dims the page behind a box from the bottom once, on %s", async (_, sides) => {
    mockInsets = sides;
    await render(
      <Sheet open title="Log measurements" onClose={() => undefined}>
        <Text>Weight</Text>
      </Sheet>,
    );
    const ground = screen.getByTestId("sides");
    expect(style(ground).backgroundColor).toBe(colours.scrim);
    const under = (node: Drawn): Drawn[] => node.children.flatMap((child) => (typeof child === "string" ? [] : [child, ...under(child)]));
    // An element with no style of its own paints nothing.
    const painted = under(ground).filter((node) => node.props.style !== undefined && style(node).backgroundColor === colours.scrim);
    expect(painted).toHaveLength(0);
  });

  it("changes nothing on a phone that keeps nothing at its sides", async () => {
    mockInsets = IPHONE;
    await render(
      <Sides>
        <Text>Inside</Text>
      </Sides>,
    );
    const sides = screen.getByTestId("sides");
    expect(style(sides).paddingRight).toBe(0);
    expect(style(sides).paddingLeft).toBe(0);
    // A box that opens over the page shows what lies behind it at its sides: no colour of its own.
    expect(style(sides).backgroundColor).toBeUndefined();
  });
});

// 21h-iii-a round one, L1: on a wide screen whose column's margin is wider than the side a phone keeps (its camera's hole), the
// page's colour runs to the edge (`sideKept`), and a button placed at the screen's edge keeps clear of that side itself.
describe("a camera's hole at the side of a wide screen", () => {
  const HOLE = { top: 24, left: 57, bottom: 24, right: 0 };

  it("the page runs to the edge, and a page's ✕ stays clear of the hole", async () => {
    mockInsets = HOLE;
    const was = Dimensions.get("window");
    await act(() => {
      Dimensions.set({ window: { ...was, width: 1280, height: 800 } });
    });
    try {
      await render(
        <CoverPage open title="Leg day" picture="greekrun" onClose={() => undefined} pictureAction={<Button label="Share Leg day" onPress={() => undefined} />}>
          <View />
        </CoverPage>,
      );
      expect(style(screen.getByTestId("sides")).paddingLeft).toBe(0);
      const closes = screen.getAllByTestId("close-Leg day");
      expect(closes.length).toBeGreaterThan(0);
      for (const close of closes) expect(style(close).left).toBe(8 + 57);
    } finally {
      await act(() => {
        Dimensions.set({ window: was });
      });
    }
  });

  it("on the opened iPhone Duo the page keeps the clock's side itself, and its ✕ stands where it always did", async () => {
    mockInsets = DUO;
    await render(
      <CoverPage open title="Leg day" picture="greekrun" onClose={() => undefined}>
        <View />
      </CoverPage>,
    );
    expect(style(screen.getByTestId("sides")).paddingRight).toBe(84);
    for (const close of screen.getAllByTestId("close-Leg day")) expect(style(close).left).toBe(8);
  });
});
