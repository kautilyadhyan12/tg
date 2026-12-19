import { act, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Across } from "../../src/look/Across";
import { Button } from "../../src/look/Button";
import { sizes } from "../../src/look/colours";
import { CoverPage } from "../../src/look/CoverPage";
import { Page } from "../../src/look/Page";
import { PictureTop, WholePictureTop } from "../../src/look/PictureTop";
import { Sheet } from "../../src/look/Sheet";
import { PAGE_MOST, READABLE_MOST } from "../../src/look/sizing";

// KWAZO on big screens (ROADMAP Stage 5 21h-iii-a): a tablet or an opened folding phone turns with the hand. A page uses the
// screen up to a column of `PAGE_MOST` in the middle, its boxes several a row (Kd's click-through: a 640 column left half a
// tablet empty); a form, a box from the bottom and a page's one button stay `READABLE_MOST` wide; the page's own picture runs
// edge to edge. Kd's phone
// and every other phone are narrower than the column, so their pages are as they were. The real look on a turned screen is
// proved on Kd's phone made a tablet; this proves which part of a page is held to the column and which is not.

/** An element the test draws. */
type Drawn = ReturnType<typeof screen.getByTestId>;
const style = (node: Drawn): ViewStyle => StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
const within = (node: Drawn, outer: Drawn): boolean => {
  for (let at: Drawn | null = node; at !== null; at = at.parent) if (at === outer) return true;
  return false;
};
/** The column's own style: as wide as there is room for, up to the column, in the middle. */
const isColumn = (node: Drawn, most: number): void => {
  expect(style(node).maxWidth).toBe(most);
  expect(style(node).width).toBe("100%");
  expect(style(node).alignSelf).toBe("center");
};

const was = Dimensions.get("window");
/** Android's Pixel Tablet on its side, in its own points (2560x1600 at xhdpi). */
const TABLET = { ...was, width: 1280, height: 800 };

beforeEach(async () => {
  await act(() => {
    Dimensions.set({ window: TABLET });
  });
});
afterEach(async () => {
  await act(() => {
    Dimensions.set({ window: was });
  });
});

describe("a tab's page on a tablet on its side", () => {
  it("keeps its boxes a column in the middle, and its own picture across the whole screen", async () => {
    await render(
      <Page top={<PictureTop picture="greekrun" tall={0.62} title="Workout" />}>
        <Text>Leg day</Text>
      </Page>,
    );
    isColumn(screen.getByTestId("page-boxes"), PAGE_MOST);
    expect(within(screen.getByText("Leg day"), screen.getByTestId("page-boxes"))).toBe(true);
    const top = screen.getByTestId("page-top");
    expect(within(top, screen.getByTestId("page-boxes"))).toBe(false);
    // Its photo (a wide one, 0.62 of its width) is drawn across the whole screen, from its left edge.
    const photo = style(screen.getByTestId("picture-top-photo"));
    expect(photo.width).toBe(1280);
    expect(photo.left).toBe(0);
    expect(screen.queryAllByTestId("picture-top-blur")).toHaveLength(0);
  });

  it("draws a tall photo (the camera page's squat) as wide as shows a third of it, in the middle, its own picture blurred at its sides", async () => {
    await render(
      <Page top={<PictureTop picture="squat" tall={1.775} band={1.25} title="Count with the camera" />}>
        <Text>Squat</Text>
      </Page>,
    );
    const photo = style(screen.getByTestId("picture-top-photo"));
    expect(photo.width).toBe(744);
    expect(photo.left).toBe((1280 - 744) / 2);
    // Its sides are the same picture, across the whole width, blurred; the seams where they meet are softened.
    const blur = screen.getByTestId("picture-top-blur");
    expect(blur.props.source).toEqual(screen.getByTestId("picture-top-photo").props.source);
    expect(style(blur).width).toBe(1280);
    expect(screen.getAllByTestId("picture-top-seam")).toHaveLength(2);
  });

  it("fills the width with the Workout tab's painting, as a banner, where drawn whole it would leave the sides empty", async () => {
    await render(
      <Page top={<WholePictureTop picture="elder" eyebrow="Exercise Library" title="Exercises" />}>
        <Text>Squat</Text>
      </Page>,
    );
    const painting = style(screen.getByTestId("whole-top-picture"));
    expect(screen.getByTestId("whole-top-picture").props.resizeMode).toBe("cover");
    expect(painting.left).toBe(0);
    expect(painting.width).toBe(1280);
    expect(screen.queryAllByTestId("whole-top-side")).toHaveLength(0);
  });

  it("lays the picture's title in line with the column under it, not at the screen's edge", async () => {
    await render(
      <Page top={<PictureTop picture="greekrun" tall={0.62} title="Workout" />}>
        <Text>Leg day</Text>
      </Page>,
    );
    const words = style(screen.getByTestId("picture-words"));
    expect(words.left).toBe((1280 - PAGE_MOST) / 2 + sizes.edge);
    expect(words.right).toBe((1280 - PAGE_MOST) / 2 + sizes.edge);
  });

  it("keeps a page's fixed bar (the Library's tabs and search) in the same column", async () => {
    await render(
      <Page bar={() => <Text>Search</Text>}>
        <Text>Squat</Text>
      </Page>,
    );
    // Drawn twice, in the page and fixed over it once scrolled (`Page`'s bar): both copies.
    const lines = screen.getAllByTestId("page-bar-lines", { includeHiddenElements: true });
    expect(lines).toHaveLength(2);
    // Inside the bar's own edge, so as wide as the boxes' insides under it.
    for (const copy of lines) isColumn(copy, PAGE_MOST - sizes.edge * 2);
  });
});

describe("a box from the bottom on a tablet on its side", () => {
  it("is a column in the middle, never stretched from side to side", async () => {
    await render(
      <Sheet open title="Log a set" onClose={() => undefined}>
        <Button label="Save set" onPress={() => undefined} />
      </Sheet>,
    );
    isColumn(screen.getByTestId("sheet-box"), READABLE_MOST);
    expect(within(screen.getByText("Save set"), screen.getByTestId("sheet-box"))).toBe(true);
  });

  it("in the middle of the screen (the check-in pass), the same", async () => {
    await render(
      <Sheet open place="middle" title="Your pass" onClose={() => undefined}>
        <View />
      </Sheet>,
    );
    isColumn(screen.getByTestId("sheet-box"), READABLE_MOST);
  });
});

describe("a page over the app on a tablet on its side", () => {
  it("keeps what it says and its one button in the column, as wide inside the page's edge as a tab page's boxes", async () => {
    await render(
      <CoverPage open title="Buy" picture="greekrun" onClose={() => undefined} foot={<Button label="Pay" onPress={() => undefined} />}>
        <Text>Monthly</Text>
      </CoverPage>,
    );
    isColumn(screen.getByTestId("cover-column"), PAGE_MOST - sizes.edge * 2);
    expect(within(screen.getByText("Monthly"), screen.getByTestId("cover-column"))).toBe(true);
    isColumn(screen.getByTestId("cover-foot"), READABLE_MOST - sizes.edge * 2);
    expect(within(screen.getByText("Pay"), screen.getByTestId("cover-foot"))).toBe(true);
    // Its picture is not in the column: it runs across the screen.
    expect(within(screen.getByTestId("cover-top"), screen.getByTestId("cover-column"))).toBe(false);
  });

  it("without a picture, the same column", async () => {
    await render(
      <CoverPage open title="Classes" onClose={() => undefined}>
        <Text>Yoga</Text>
      </CoverPage>,
    );
    isColumn(screen.getByTestId("cover-column"), PAGE_MOST - sizes.edge * 2);
  });
});

describe("a phone's page is as it was", () => {
  it("Kd's phone (432 points) is narrower than the column, so nothing on it is narrowed or moved", async () => {
    await act(() => {
      Dimensions.set({ window: { ...was, width: 432, height: 960 } });
    });
    await render(
      <Page top={<PictureTop picture="greekrun" tall={0.62} title="Workout" />}>
        <Text>Leg day</Text>
      </Page>,
    );
    expect(432).toBeLessThan(READABLE_MOST);
    const words = style(screen.getByTestId("picture-words"));
    expect(words.left).toBe(sizes.edge);
    expect(words.right).toBe(sizes.edge);
  });
});

describe("boxes side by side on a tablet, one under another on a phone", () => {
  it("two boxes share a row on a tablet on its side, each its half", async () => {
    await render(
      <Across least={440} most={2} testID="pair">
        <Text>Experience</Text>
        <Text>This Week</Text>
      </Across>,
    );
    const row = screen.getByText("Experience").parent?.parent;
    if (row === null || row === undefined) throw new Error("Each box sits in its own share of a row.");
    expect(within(screen.getByText("This Week"), row)).toBe(true);
    expect(style(row).flexDirection).toBe("row");
  });

  it("on Kd's phone they stay one under another, as they always were, with nothing round them", async () => {
    await act(() => {
      Dimensions.set({ window: { ...was, width: 432, height: 960 } });
    });
    await render(
      <View testID="page">
        <Across least={440} most={2} testID="pair">
          <Text>Experience</Text>
          <Text>This Week</Text>
        </Across>
      </View>,
    );
    expect(screen.queryByTestId("pair")).toBeNull();
    expect(screen.getByText("Experience").parent).toBe(screen.getByTestId("page"));
  });
});
