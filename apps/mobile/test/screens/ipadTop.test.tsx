import { render, screen } from "@testing-library/react-native";
import { Dimensions, Platform, Text } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { IpadTop } from "../../src/look/IpadTop";
import { IPAD_BUTTONS } from "../../src/look/sizing";

// The wiring of `ipadButtons` (test/sizing.test.ts holds the rule): what every page reads as its top.
function Top() {
  return <Text>{`top ${String(useSafeAreaInsets().top)}`}</Text>;
}
const CLOCK = { top: 32, bottom: 20, left: 0, right: 0 };
const page = (
  <SafeAreaInsetsContext.Provider value={CLOCK}>
    <IpadTop>
      <Top />
    </IpadTop>
  </SafeAreaInsetsContext.Provider>
);
const was = Dimensions.get("screen");
const constants = Object.getOwnPropertyDescriptor(Platform, "constants");
afterEach(() => {
  Dimensions.set({ screen: was, window: Dimensions.get("window") });
  if (constants !== undefined) Object.defineProperty(Platform, "constants", constants);
});
const phone = (systemName: string, screenWidth: number) => {
  Object.defineProperty(Platform, "constants", { configurable: true, get: () => ({ systemName }) });
  Dimensions.set({ screen: { ...was, width: screenWidth }, window: Dimensions.get("window") });
};

test("in an iPad's window every page's top stands under the window's buttons", async () => {
  phone("iPadOS", Dimensions.get("window").width * 2);
  await render(page);
  expect(screen.getByText(`top ${String(CLOCK.top + IPAD_BUTTONS)}`)).toBeTruthy();
});

test("on an iPhone, and on an iPad showing the app alone, the top is the phone's own", async () => {
  phone("iOS", Dimensions.get("window").width);
  await render(page);
  expect(screen.getByText("top 32")).toBeTruthy();
  phone("iPadOS", Dimensions.get("window").width);
  await screen.rerender(page);
  expect(screen.getByText("top 32")).toBeTruthy();
});
