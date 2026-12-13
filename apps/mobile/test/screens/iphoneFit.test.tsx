import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Keyboard, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Button } from "../../src/look/Button";
import { CoverPage } from "../../src/look/CoverPage";
import { DONE_SAYS, needsDoneBar } from "../../src/look/DoneBar";
import { Field } from "../../src/look/Field";
import { Page } from "../../src/look/Page";
import { WholePictureTop } from "../../src/look/PictureTop";
import { stripNow, stripShown, wordsShown } from "../../src/look/TopStrip";
import { Txt } from "../../src/look/Txt";
import { Hero as ProgressHero } from "../../src/screens/progress/parts";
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

  // The class, not the cases: every box typed in, in the whole app, whose keyboard has no key that puts it away is tied to
  // a bar its file draws, for that same keypad. A box drawn later without it fails here, before an iPhone shows it; so does
  // a box whose keypad this cannot read (round one's weak test 1).
  it("every box in the app with a number keypad or several lines is tied to a Done bar its file draws, for its own keypad", () => {
    const needing: string[] = [];
    const missing: string[] = [];
    const unread: string[] = [];
    for (const file of sourceFiles()) {
      const whole = readFileSync(file, "utf8");
      for (const box of whole.matchAll(/<(?:Animated\.)?TextInput\b[\s\S]*?\/>/g)) {
        const words = box[0];
        const where = `${file.slice(file.indexOf("src"))}: ${/accessibilityLabel=\{?"?`?([^"`}\n]*)/.exec(words)?.[1] ?? "?"}`;
        const keypad = /keyboardType=(\S+)/.exec(words)?.[1];
        // A keypad said any way but a plain word or Field's own pass-through, a keypad by inputMode, or props spread in
        // that could carry one: this cannot tell whether it needs the bar.
        const spread = [...words.matchAll(/\{\.\.\.([^}]+)\}/g)].map((m) => m[1]).filter((name) => name !== "done.input");
        if ((keypad !== undefined && !/^("[a-z-]+"|\{keyboard\})$/.test(keypad)) || /\binputMode=/.test(words) || spread.length > 0) {
          unread.push(where);
          continue;
        }
        const many = /\bmultiline\b/.test(words);
        const kind = keypad?.replace(/"/g, "");
        if (!many && kind !== "{keyboard}" && !["number-pad", "decimal-pad", "numeric", "phone-pad"].includes(kind ?? "")) continue;
        needing.push(where);
        // Tied to it, the bar drawn in the same file, and asked for this keypad (or for several lines).
        const asked = kind === "{keyboard}" ? /useDoneBar\(keyboard, many/.test(whole) : many ? /useDoneBar\([^,)]*, true\b/.test(whole) : whole.includes(`useDoneBar("${kind ?? ""}"`);
        if (!words.includes("{...done.input}") || !/done\.bar\}/.test(whole) || !asked) missing.push(where);
      }
    }
    // Field (every Field with a keypad or lines), the code boxes, an amount, a set's weight, the body's weight, a
    // treadmill's distance and a run's note.
    expect(needing.length).toBeGreaterThanOrEqual(7);
    expect(unread).toEqual([]);
    expect(missing).toEqual([]);
  });
});

/** Every screen file of the app. */
function sourceFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith(".tsx")) files.push(path);
    }
  };
  walk(join(__dirname, "..", "..", "src"));
  return files;
}

// The class again: a screen that draws its own picture at its top, under the phone's clock, gets the strip once it
// scrolls, unless the picture is a tab page's or a page opened over a tab (Page and CoverPage draw it), or the screen
// draws its own bar once scrolled (the gym pages). A strip or its scroll taken out of one fails here (round one's weak
// test 4).
describe("every picture under the phone's clock", () => {
  // Pictures at the top that never scroll (the camera's first screen is one picture and its buttons), and pictures drawn
  // as a Page's or a CoverPage's own top by another file: Food's (`top` of Food.tsx's Page), Achievements' and Progress'
  // (the `hero` of their CoverPages).
  const STILL = ["CameraFirst.tsx", "FoodTop.tsx", join("achievements", "parts.tsx"), join("progress", "parts.tsx")];
  it("is a Page's or a CoverPage's, has a bar of its own, or draws the strip with its scroll", () => {
    const bare: string[] = [];
    for (const file of sourceFiles()) {
      const whole = readFileSync(file, "utf8");
      if (!/<PictureTop\b|<WholePictureTop\b|<OwnTop\b|pictureTopHeight\(/.test(whole)) continue;
      if (/look[\\/](PictureTop|Page|CoverPage)\.tsx$/.test(file) || STILL.some((name) => file.endsWith(name))) continue;
      if (/<Page\b|<CoverPage\b/.test(whole) || /setScrolled\(/.test(whole)) continue;
      const strip = /const (\w+) = useTopStrip\(/.exec(whole)?.[1];
      // And the picture framed, so the strip waits for its foot and its words fade (21j): unframed, the black came over
      // the picture as soon as the page moved.
      if (strip === undefined || !whole.includes(`{${strip}.strip}`) || !whole.includes(`onScroll={${strip}.onScroll}`) || !whole.includes(`<StripPicture strip={${strip}}`)) bare.push(file.slice(file.indexOf("src")));
    }
    expect(bare).toEqual([]);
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

// 21j's worst thing (Kd, 2026-12-13): with the page's colour no longer covering the picture as soon as it moves, what lies
// on the picture slides up under the phone's clock, where a finger pulling down the phone's own notifications lands. A
// button nearly gone there must take no press: the Dashboard's Start Training must not start a workout.
describe("the worst thing: a button on a page's picture, nearly gone under the clock", () => {
  it("takes no press once nearly gone, and takes one again back at the top", async () => {
    const start = jest.fn();
    await render(
      <Page top={<WholePictureTop picture="greenrunner" fade="light" foot={<Button label="Start Training" compact onPress={start} />} />}>
        <Txt>Total Sessions</Txt>
      </Page>,
    );
    // As on Kd's phone: the picture 300 tall, Start Training resting 40 above its foot.
    await fireEvent(screen.getByTestId("page-top"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 300 } } });
    await fireEvent(screen.getByTestId("picture-words"), "layout", { nativeEvent: { layout: { x: 16, y: 260, width: 358, height: 34 } } });
    const scrollTo = async (y: number) => {
      await fireEvent.scroll(screen.getByTestId("page-boxes"), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 3000 }, layoutMeasurement: { width: 390, height: 800 } } });
    };
    await fireEvent.press(screen.getByRole("button", { name: "Start Training" }));
    expect(start).toHaveBeenCalledTimes(1);
    // Its top 8 above the clock's foot: a third of it shown, and no press; nor once it is under the clock.
    await scrollTo(260 - CLOCK - 8);
    await fireEvent.press(screen.getByRole("button", { name: "Start Training" }));
    await scrollTo(260);
    await fireEvent.press(screen.getByRole("button", { name: "Start Training" }));
    expect(start).toHaveBeenCalledTimes(1);
    // Half shown it is plainly there, and takes the press.
    await scrollTo(260 - CLOCK - 12);
    await fireEvent.press(screen.getByRole("button", { name: "Start Training" }));
    expect(start).toHaveBeenCalledTimes(2);
    await scrollTo(0);
    await fireEvent.press(screen.getByRole("button", { name: "Start Training" }));
    expect(start).toHaveBeenCalledTimes(3);
  });
});

describe("the strip behind the phone's clock", () => {
  // A page with no picture: its ground over the page's first 16 of scrolling, the page's colour over the page's colour.
  it.each([
    ["at the top", 0, 0],
    ["halfway in", 8, 0.5],
    ["in once the page has moved its gap", 16, 1],
    ["far down", 2000, 1],
    ["pulled down past the top", -40, 0],
    ["a scroll that is not a number", Number.NaN, 0],
  ])("no picture, %s", (_case, y, shown) => {
    expect(stripShown(y, 0, CLOCK)).toBe(shown);
    expect(stripNow(y, 0, CLOCK, CLOCK)).toEqual({ ground: shown, title: shown, shade: 0 });
  });

  // A picture 300 tall under a tab page's clock (47): nothing comes while the picture is under the clock but the soft shade;
  // the page's colour comes over the 40 before the picture's foot reaches the clock's, at 253, where the picture is near
  // the page's black already. Under a ✕'s bar (47, 8, the ✕'s 44, 8: 107), the bar's title takes the last 20 of that.
  it.each([
    ["at the top: the picture runs under the clock as it rests", 0, CLOCK, { ground: 0, title: 0, shade: 0 }],
    ["moved a little: no black, the shade coming", 8, CLOCK, { ground: 0, title: 0, shade: 0.2 }],
    ["moved its clock's height: the shade whole", 47, CLOCK, { ground: 0, title: 0, shade: 1 }],
    ["halfway down the picture: still no black", 150, CLOCK, { ground: 0, title: 0, shade: 1 }],
    ["the foot 40 under the clock's: the black starts", 213, CLOCK, { ground: 0, title: 0, shade: 1 }],
    ["halfway in, the shade going", 233, CLOCK, { ground: 0.5, title: 0, shade: 0.5 }],
    ["the foot at the clock's foot: in", 253, CLOCK, { ground: 1, title: 1, shade: 0 }],
    ["far down", 2000, CLOCK, { ground: 1, title: 1, shade: 0 }],
    ["pulled down past the top", -40, CLOCK, { ground: 0, title: 0, shade: 0 }],
    ["a bar: nothing as the page starts to move", 16, CLOCK + 60, { ground: 0, title: 0, shade: 0.3 }],
    ["a bar: the black starts 40 before", 153, CLOCK + 60, { ground: 0, title: 0, shade: 1 }],
    ["a bar: its title waits for the second half", 173, CLOCK + 60, { ground: 0.5, title: 0, shade: 0.5 }],
    ["a bar: both coming", 183, CLOCK + 60, { ground: 0.8, title: 0.5, shade: 0.2 }],
    ["a bar: the foot at the bar's foot", 193, CLOCK + 60, { ground: 1, title: 1, shade: 0 }],
  ])("a picture 300 tall, %s", (_case, y, height, shown) => {
    expect(stripNow(y, 300, height, CLOCK)).toEqual(shown);
  });

  it("a phone with no clock bar and no bar has nothing to cover, and no shade", () => {
    expect(stripNow(500, 300, 0, 0)).toEqual({ ground: 0, title: 0, shade: 0 });
    expect(stripNow(100, 300, 0, 0).shade).toBe(0);
  });

  // What lies on the picture fades as it nears the clock: gone before it reaches the strip's foot, over 24, or over the
  // room it rests in when that is less (a greeting 12 under the clock); beside a held ✕, before it reaches the clock.
  it.each([
    ["a greeting 12 under the clock, at rest", 0, 59, CLOCK, 1],
    ["a greeting, halfway", 6, 59, CLOCK, 0.5],
    ["a greeting at the clock's foot: gone", 12, 59, CLOCK, 0],
    ["a greeting, pulled down", -30, 59, CLOCK, 1],
    ["a title at a picture's foot, 24 before", 179, 250, CLOCK, 1],
    ["a title, halfway", 191, 250, CLOCK, 0.5],
    ["a title at the clock's foot: gone", 203, 250, CLOCK, 0],
    ["a title under a ✕'s bar, 24 before", 139, 270, CLOCK + 60, 1],
    ["a title under a ✕'s bar, halfway", 151, 270, CLOCK + 60, 0.5],
    ["a title at the bar's foot: gone", 163, 270, CLOCK + 60, 0],
    ["beside the ✕, at rest", 0, CLOCK + 8, CLOCK + 60, 1],
    ["beside the ✕, halfway to the clock", 4, CLOCK + 8, CLOCK + 60, 0.5],
    ["beside the ✕, at the clock's foot: gone", 8, CLOCK + 8, CLOCK + 60, 0],
    ["a scroll that is not a number", Number.NaN, 250, CLOCK, 1],
  ])("%s", (_case, y, at, edge, shown) => {
    expect(wordsShown(y, at, CLOCK, edge)).toBe(shown);
  });

  // Never two titles at once: the picture's own is gone before the bar's comes, under a ✕'s bar, for words resting from
  // 60 to 20 above the picture's foot (the least, one eyebrow line, 14 tall, rests 20 above it: the bar's title takes the
  // last 20); and never the page's colour over a button still there on a tab page.
  it("the picture's own title has gone before the bar's comes, and a button at a picture's foot before the black", () => {
    const both: string[] = [];
    for (let at = 240; at <= 280; at += 2) {
      for (let y = 0; y <= 300; y += 1) {
        if (wordsShown(y, at, CLOCK, CLOCK + 60) > 0 && stripNow(y, 300, CLOCK + 60, CLOCK).title > 0) both.push(`${String(at)} at ${String(y)}`);
      }
    }
    expect(both).toEqual([]);
    for (let y = 0; y <= 300; y += 1) {
      if (wordsShown(y, 300 - 40, CLOCK, CLOCK) > 0) expect(stripNow(y, 300, CLOCK, CLOCK).ground).toBe(0);
    }
  });

  const stripStyle = () => StyleSheet.flatten(screen.getByTestId("top-strip", { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>);
  const opacity = () => stripStyle().opacity;
  const shade = () => StyleSheet.flatten(screen.getByTestId("top-shade", { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>).opacity;
  const scrollTo = async (inside: string, y: number) => {
    await fireEvent.scroll(screen.getByTestId(inside), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 3000 }, layoutMeasurement: { width: 390, height: 800 } } });
  };
  const layOut = async (id: string, height: number, y = 0) => {
    await fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y, width: 390, height } } });
  };

  // Kd's "a black thing" as soon as the page moved: the page's colour now waits for the picture's foot.
  it("a tab's page: no black as it starts to move, the shade behind the clock, the page's colour only at the picture's foot, none back at the top", async () => {
    await render(
      <Page top={<View style={{ height: 300 }} />}>
        <Txt>Your goals</Txt>
      </Page>,
    );
    await layOut("page-top", 300);
    const strip = screen.getByTestId("top-strip", { includeHiddenElements: true });
    expect(stripStyle().height).toBe(CLOCK);
    expect(strip.props.pointerEvents).toBe("none");
    expect(screen.getByTestId("top-shade", { includeHiddenElements: true }).props.pointerEvents).toBe("none");
    expect(opacity()).toBe(0);
    expect(shade()).toBe(0);
    await scrollTo("page-boxes", 16);
    expect(opacity()).toBe(0);
    expect(shade()).toBe(0.3);
    await scrollTo("page-boxes", 150);
    expect(opacity()).toBe(0);
    expect(shade()).toBe(1);
    await scrollTo("page-boxes", 233);
    expect(opacity()).toBe(0.5);
    await scrollTo("page-boxes", 260);
    expect(opacity()).toBe(1);
    expect(shade()).toBe(0);
    await scrollTo("page-boxes", 0);
    expect(opacity()).toBe(0);
    expect(shade()).toBe(0);
  });

  it("a tab's page with no picture: in as soon as its first box reaches the clock, with no shade", async () => {
    await render(
      <Page>
        <Txt>My gyms</Txt>
      </Page>,
    );
    expect(screen.queryByTestId("page-top")).toBeNull();
    expect(opacity()).toBe(0);
    await scrollTo("page-boxes", 16);
    expect(opacity()).toBe(1);
    expect(shade()).toBe(0);
  });

  // A picture's words, wired: they fade as the page takes them toward the clock, and are back at the top.
  it("a tab's page: the picture's greeting fades as it nears the clock and is back at the top", async () => {
    await render(
      <Page top={<WholePictureTop picture="greenrunner" fade="light" above={<Txt>Good evening</Txt>} />}>
        <Txt>Total Sessions</Txt>
      </Page>,
    );
    await layOut("page-top", 300);
    await layOut("picture-above", 40, CLOCK + 12);
    const greeting = () => StyleSheet.flatten(screen.getByTestId("picture-above").props.style as StyleProp<ViewStyle>).opacity;
    expect(greeting()).toBe(1);
    await scrollTo("page-boxes", 6);
    expect(greeting()).toBe(0.5);
    await scrollTo("page-boxes", 12);
    expect(greeting()).toBe(0);
    await scrollTo("page-boxes", 0);
    expect(greeting()).toBe(1);
  });

  // As the gym pages' own bars: scrolled, the ✕ that stays where it is sits on a bar with the page's title, never on the
  // boxes (Android's walk found it over "Breakfast"). The bar is the strip, reaching under the ✕: 8, the ✕'s 44, 8. It
  // comes at the picture's foot, its title once the picture's own has gone.
  it("a page opened over the tab with its own picture: its ✕ stays on the picture, then comes to sit on a bar with the page's title, and still closes", async () => {
    const onClose = jest.fn();
    await render(
      <CoverPage open title="Settings" onClose={onClose} picture="exhero" tall={0.62}>
        <Txt>Your name</Txt>
      </CoverPage>,
    );
    await layOut("cover-top", 300);
    await layOut("picture-words", 26, 270);
    expect(stripStyle().height).toBe(CLOCK + 60);
    expect(within(screen.getByTestId("top-strip", { includeHiddenElements: true })).getByText("Settings", { includeHiddenElements: true })).toBeTruthy();
    const titleRow = () => StyleSheet.flatten(screen.getByTestId("top-strip-title", { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>);
    const titleShown = () => titleRow().opacity;
    const pictureTitle = () => StyleSheet.flatten(screen.getByTestId("picture-words").props.style as StyleProp<ViewStyle>).opacity;
    // The title on the ✕'s own row, level with it whatever the text's size, and in the middle as the page's own bar has
    // it where there is no picture (41b-ii's round one, L3 and L4).
    expect(titleRow()).toMatchObject({ top: CLOCK + 8, height: 44, justifyContent: "center", alignItems: "center", left: 64, right: 64 });
    expect(opacity()).toBe(0);
    expect(titleShown()).toBe(0);
    await scrollTo("cover-body", 16);
    expect(opacity()).toBe(0);
    expect(pictureTitle()).toBe(1);
    await scrollTo("cover-body", 151);
    expect(pictureTitle()).toBe(0.5);
    expect(titleShown()).toBe(0);
    await scrollTo("cover-body", 173);
    expect(pictureTitle()).toBe(0);
    expect(opacity()).toBe(0.5);
    expect(titleShown()).toBe(0);
    await scrollTo("cover-body", 193);
    expect(opacity()).toBe(1);
    expect(titleShown()).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The walk's Progress: its title, the line under it and its tabs faded as one, so the tabs went while far below the bar.
  // Each line of a hero fades as itself nears the bar: the tabs stay, and take a press, after the title has gone.
  it("a hero's tabs stay, and take a press, after its title has faded; they go only as they near the bar", async () => {
    const onTab = jest.fn();
    await render(
      <CoverPage open title="Progress" onClose={() => undefined} hero={<ProgressHero tab="overview" onTab={onTab} />}>
        <Txt>Predictions</Txt>
      </CoverPage>,
    );
    await layOut("cover-top", 400);
    // The words 140 above the hero's foot: the title's 70, its gap of 14, the tabs' 50.
    await layOut("hero-words", 136, 260);
    await layOut("hero-title", 70, 0);
    await layOut("hero-tabs", 50, 84);
    const shown = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>).opacity;
    // The title gone at the bar's foot, 260 less 107; the tabs, at 344, still whole.
    await scrollTo("cover-body", 153);
    expect(shown("hero-title")).toBe(0);
    expect(shown("hero-tabs")).toBe(1);
    expect(opacity()).toBe(0);
    await fireEvent.press(screen.getByRole("tab", { name: "Trends" }));
    expect(onTab).toHaveBeenCalledWith("trends");
    // Nearly at the bar, faded and no press; the black still waiting for the hero's foot.
    await scrollTo("cover-body", 230);
    expect(shown("hero-tabs")).toBe(0.3);
    expect(opacity()).toBe(0);
    await fireEvent.press(screen.getByRole("tab", { name: "Calendar" }));
    expect(onTab).toHaveBeenCalledTimes(1);
  });

  // The Library's bar, once it holds at the page's top, lies over the strip, so the strip never covers its search (41b-ii's
  // round one, weak test 3): what is drawn later is drawn over.
  it("a page whose bar holds at its top draws that bar over the strip", async () => {
    await render(
      <Page top={<View style={{ height: 300 }} />} bar={() => <Txt>Search exercises</Txt>}>
        <Txt>Squat</Txt>
      </Page>,
    );
    const order: string[] = [];
    const visit = (node: unknown): void => {
      if (node === null || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      const drawn = node as { props?: { testID?: unknown }; children?: unknown };
      if (typeof drawn.props?.testID === "string") order.push(drawn.props.testID);
      visit(drawn.children);
    };
    visit(screen.toJSON());
    expect(order.indexOf("top-strip")).toBeGreaterThan(-1);
    expect(order.indexOf("page-bar-kept")).toBeGreaterThan(order.indexOf("top-strip"));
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
