import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { Modal as PhoneModal, Platform, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Modal, useOneByOne } from "../../src/look/Modal";

// An iPhone told to close a page while a box it opened is still leaving closes only the box: the page stays, empty, for good
// (41p: End workout, on GitHub's iPhone). So there the page may be told only once its box has left.

const was = Platform.OS;
const on = (os: "ios" | "android") => Object.defineProperty(Platform, "OS", { value: os, configurable: true });
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: was, configurable: true });
});

/** A page with a box; `both` closes the two in the same moment, `page` only the page. */
function Page({ onGone }: { onGone?: () => void }) {
  const [page, setPage] = useState(true);
  const [box, setBox] = useState(true);
  return (
    <SafeAreaProvider>
      <Modal testID="page" visible={page} onRequestClose={() => undefined} {...(onGone === undefined ? {} : { onGone })}>
        <Text>The page</Text>
        <Modal testID="box" transparent visible={box} onRequestClose={() => undefined}>
          <Text
            onPress={() => {
              setBox(false);
              setPage(false);
            }}
          >
            both
          </Text>
          <Text
            onPress={() => {
              setPage(false);
            }}
          >
            page
          </Text>
        </Modal>
      </Modal>
    </SafeAreaProvider>
  );
}

const press = (name: string) => act(async () => { await fireEvent.press(screen.getByText(name)); });
const there = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true }) !== null;

test.each(["both", "page"])("on an iPhone the page leaves after its box, never with it (%s closed)", async (what) => {
  on("ios");
  const gone = jest.fn();
  await render(<Page onGone={gone} />);
  await press(what);
  expect(there("box")).toBe(false);
  expect(there("page")).toBe(true);
  expect(gone).not.toHaveBeenCalled();
  await waitFor(() => { expect(there("page")).toBe(false); }, { timeout: 3000 });
  await waitFor(() => { expect(gone).toHaveBeenCalledTimes(1); }, { timeout: 3000 });
});

test("on Android both leave at once", async () => {
  on("android");
  await render(<Page />);
  await press("both");
  expect(there("box")).toBe(false);
  expect(there("page")).toBe(false);
});

test("on an iPhone a page waits for a box taken off it while up, and for setup's own window", async () => {
  on("ios");
  function Own({ open }: { open: boolean }) {
    const { visible, gone } = useOneByOne(open);
    return <PhoneModal testID="own" visible={visible} onDismiss={gone} />;
  }
  function Both() {
    const [step, setStep] = useState(0);
    return (
      <SafeAreaProvider>
        <Modal testID="page" visible={step === 0} onRequestClose={() => undefined}>
          <Text onPress={() => { setStep(1); }}>done</Text>
          <Own open={step === 0} />
          {step === 0 ? <Modal testID="box" visible onRequestClose={() => undefined} /> : null}
        </Modal>
      </SafeAreaProvider>
    );
  }
  await render(<Both />);
  await press("done");
  expect(there("own")).toBe(false);
  expect(there("box")).toBe(false);
  expect(there("page")).toBe(true);
  await waitFor(() => { expect(there("page")).toBe(false); }, { timeout: 3000 });
});
