import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Keyboard, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { CoverPage } from "../../src/look/CoverPage";
import { DONE_SAYS, needsDoneBar } from "../../src/look/DoneBar";
import { Field } from "../../src/look/Field";
import { Page } from "../../src/look/Page";
import { stripShown } from "../../src/look/TopStrip";
import { Txt } from "../../src/look/Txt";
import { APPLE_HEALTH, healthStoreName } from "../../src/watch/healthName";

// What the iPhone's pictures showed, put right (ROADMAP Stage 5 item 41b-ii): a page scrolled under the phone's clock, an
// iPhone's keypad with no key that puts it away, and Android's names on an iPhone. Jest's phone is an iPhone unless a test
// says Android; its clock is an iPhone's here (the shared stand-in has none).
const CLOCK = 47;
jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: Record<string, unknown> }>("react-native-safe-area-context/jest/mock").default;
  return { ...mock, useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
});

const asAndroid = async (run: () => Promise<void>) => {
  const was = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  try {
    await run();
  } finally {
    Object.defineProperty(Platform, "OS", { value: was, configurable: true });
  }
};

describe("which keyboards an iPhone cannot put away", () => {
  it.each([
    ["ios", "number-pad", false, true],
    ["ios", "decimal-pad", false, true],
    ["ios", "numeric", false, true],
    ["ios", "phone-pad", false, true],
    ["ios", undefined, true, true],
    ["ios", "default", true, true],
    ["ios", undefined, false, false],
    ["ios", "default", false, false],
    ["ios", "email-address", false, false],
    ["ios", "url", false, false],
    ["android", "number-pad", false, false],
    ["android", "decimal-pad", false, false],
    ["android", undefined, true, false],
  ] as const)("%s, %s keyboard, several lines %s: a Done bar %s", (os, keyboard, many, needed) => {
    expect(needsDoneBar(os, keyboard, many)).toBe(needed);
  });

  // The class, not the cases: every box typed in, in the whole app, whose keyboard has no key that puts it away carries the
  // bar. A box drawn later without it fails here, before an iPhone shows it.
  it("every box in the app with a number keypad or several lines is tied to a Done bar", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (path.endsWith(".tsx")) files.push(path);
      }
    };
    walk(join(__dirname, "..", "..", "src"));
    const needing: string[] = [];
    const missing: string[] = [];
    for (const file of files) {
      for (const box of readFileSync(file, "utf8").matchAll(/<TextInput\b[\s\S]*?\/>/g)) {
        const words = box[0];
        if (!/keyboardType=(\{keyboard\}|"(number-pad|decimal-pad|numeric|phone-pad)")|\bmultiline\b/.test(words)) continue;
        const where = `${file.slice(file.indexOf("src"))}: ${/accessibilityLabel=\{?"?`?([^"`}\n]*)/.exec(words)?.[1] ?? "?"}`;
        needing.push(where);
        if (!words.includes("{...done.input}")) missing.push(where);
      }
    }
    // Field (every Field with a keypad or lines), the code boxes, an amount, a set's weight, the body's weight, a
    // treadmill's distance and a run's note.
    expect(needing.length).toBeGreaterThanOrEqual(7);
    expect(missing).toEqual([]);
  });
});

describe("a Field's Done bar", () => {
  it("on an iPhone, Done does what Android's own key does on the same keypad, then puts the keyboard away", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const done = jest.fn();
    await render(<Field label="Grams" value="120" onChange={() => undefined} keyboard="decimal-pad" onDone={done} />);
    const id: unknown = screen.getByLabelText("Grams").props.inputAccessoryViewID;
    expect(typeof id).toBe("string");
    await fireEvent.press(screen.getByRole("button", { name: DONE_SAYS }));
    expect(done).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  it("in a box of several lines, Done only puts the keyboard away: the words are not sent", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const done = jest.fn();
    await render(<Field label="Your note" value="Felt strong" onChange={() => undefined} lines={3} onDone={done} />);
    await fireEvent.press(screen.getByRole("button", { name: DONE_SAYS }));
    expect(done).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  it("a box with a return key of its own has no bar on an iPhone, and no box has one on Android", async () => {
    await render(<Field label="Email" value="" onChange={() => undefined} keyboard="email-address" />);
    expect(screen.getByLabelText("Email").props.inputAccessoryViewID).toBeUndefined();
    expect(screen.queryByRole("button", { name: DONE_SAYS })).toBeNull();
    await screen.unmount();
    await asAndroid(async () => {
      await render(<Field label="Grams" value="" onChange={() => undefined} keyboard="decimal-pad" />);
      expect(screen.getByLabelText("Grams").props.inputAccessoryViewID).toBeUndefined();
      expect(screen.queryByRole("button", { name: DONE_SAYS })).toBeNull();
    });
  });
});

describe("the strip behind the phone's clock", () => {
  // The strip's ground waits for nothing (foot 0): it is in over the page's first 16 of scrolling. A bar's title waits for
  // the page's picture, 300 tall, under a bar 47 tall: in over the 47 before the picture's foot reaches the bar's foot, at
  // 253.
  it.each([
    ["the ground: at the top, the picture runs under the clock", 0, 0, CLOCK, 0],
    ["the ground: halfway in", 8, 0, CLOCK, 0.5],
    ["the ground: in once the page has moved its gap", 16, 0, CLOCK, 1],
    ["the ground: far down", 2000, 0, CLOCK, 1],
    ["a title: the picture still under the bar", 206, 300, CLOCK, 0],
    ["a title: halfway in", 230, 300, CLOCK, 0.5],
    ["a title: the picture's foot at the bar's foot", 253, 300, CLOCK, 1],
    ["a title: far down", 2000, 300, CLOCK, 1],
    ["pulled down past the top", -40, 300, CLOCK, 0],
    ["a picture shorter than the bar", 16, 30, CLOCK, 1],
    ["a phone with no clock bar and no bar: nothing to cover", 500, 300, 0, 0],
    ["a scroll that is not a number", Number.NaN, 300, CLOCK, 0],
  ])("%s", (_case, y, foot, height, shown) => {
    expect(stripShown(y, foot, height)).toBe(shown);
  });

  const stripStyle = () => StyleSheet.flatten(screen.getByTestId("top-strip", { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>);
  const opacity = () => stripStyle().opacity;
  const scrollTo = async (inside: string, y: number) => {
    await fireEvent.scroll(screen.getByTestId(inside), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 3000 }, layoutMeasurement: { width: 390, height: 800 } } });
  };
  const layOut = async (id: string, height: number) => {
    await fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
  };

  // As an iPhone's own bars: in as soon as the page moves, so nothing on the page, its picture's own title and greeting
  // among them, is ever under the clock (the walk's My Workout had its title there, the strip waiting for the picture).
  it("a tab's page: none at the top, where its picture runs under the clock; in as soon as the page moves; none back at the top", async () => {
    await render(
      <Page top={<View style={{ height: 300 }} />}>
        <Txt>Your goals</Txt>
      </Page>,
    );
    const strip = screen.getByTestId("top-strip", { includeHiddenElements: true });
    expect(stripStyle().height).toBe(CLOCK);
    expect(strip.props.pointerEvents).toBe("none");
    expect(opacity()).toBe(0);
    await scrollTo("page-boxes", 8);
    expect(opacity()).toBe(0.5);
    await scrollTo("page-boxes", 40);
    expect(opacity()).toBe(1);
    await scrollTo("page-boxes", 0);
    expect(opacity()).toBe(0);
  });

  it("a tab's page with no picture: in as soon as its first box reaches the clock", async () => {
    await render(
      <Page>
        <Txt>My gyms</Txt>
      </Page>,
    );
    expect(opacity()).toBe(0);
    await scrollTo("page-boxes", 16);
    expect(opacity()).toBe(1);
  });

  // As the gym pages' own bars: scrolled, the ✕ that stays where it is sits on a bar with the page's title, never on the
  // boxes (Android's walk found it over "Breakfast"). The bar is the strip, reaching under the ✕: 8, the ✕'s 44, 8.
  it("a page opened over the tab with its own picture: its ✕ comes to sit on a bar with the page's title, and still closes", async () => {
    const onClose = jest.fn();
    await render(
      <CoverPage open title="Settings" onClose={onClose} hero={<View style={{ height: 300 }} />}>
        <Txt>Your name</Txt>
      </CoverPage>,
    );
    await layOut("cover-top", 300);
    expect(stripStyle().height).toBe(CLOCK + 60);
    expect(within(screen.getByTestId("top-strip", { includeHiddenElements: true })).getByText("Settings", { includeHiddenElements: true })).toBeTruthy();
    const titleShown = () => StyleSheet.flatten(screen.getByTestId("top-strip-title", { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>).opacity;
    expect(opacity()).toBe(0);
    expect(titleShown()).toBe(0);
    // The bar is in as soon as the page moves; its title waits while the picture's own title is still under the bar, and
    // is in once the picture's foot reaches the bar's foot, scrolled 300 less 107.
    await scrollTo("cover-body", 16);
    expect(opacity()).toBe(1);
    expect(titleShown()).toBe(0);
    await scrollTo("cover-body", 150);
    expect(titleShown()).toBe(0.6);
    await scrollTo("cover-body", 193);
    expect(titleShown()).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a tab's page has no bar: the strip is the clock's height alone, with no title", async () => {
    await render(
      <Page top={<View style={{ height: 300 }} />}>
        <Txt>Your goals</Txt>
      </Page>,
    );
    expect(stripStyle().height).toBe(CLOCK);
    expect(within(screen.getByTestId("top-strip", { includeHiddenElements: true })).queryByText(/./, { includeHiddenElements: true })).toBeNull();
  });

  it("a page opened over the tab with a bar of its own never runs under the clock: no strip", async () => {
    await render(
      <CoverPage open title="Find exercises" onClose={() => undefined}>
        <Txt>Chest</Txt>
      </CoverPage>,
    );
    expect(screen.queryByTestId("top-strip", { includeHiddenElements: true })).toBeNull();
  });
});

describe("an iPhone names Apple's own", () => {
  it.each([
    ["ios", APPLE_HEALTH],
    ["android", "Google Health Connect"],
  ])("%s: %s", (os, name) => {
    expect(healthStoreName(os)).toBe(name);
  });
});
