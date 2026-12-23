import { fireEvent, screen } from "@testing-library/react-native";

// Which window of the phone a thing is drawn in. An iPhone opens a window only from the one that is on top, and closes two at
// once badly (44b's round one, H5), so what lies inside what is held by tests.

type Drawn = ReturnType<typeof screen.getByTestId>;
const isWindow = (node: Drawn): boolean => node.props["visible"] === true && typeof node.props["onRequestClose"] === "function";

/** The windows round what has this testID, its own first. */
export function windowsOf(testID: string): Drawn[] {
  const found: Drawn[] = [];
  for (let node: Drawn | null = screen.getByTestId(testID, { includeHiddenElements: true }); node !== null; node = node.parent) if (isWindow(node)) found.push(node);
  return found;
}

/** The phone's own back button, which speaks to the window on top. */
export async function phoneBack() {
  const top = screen.container.queryAll(isWindow).at(-1);
  if (top === undefined) throw new Error("no window open");
  await fireEvent(top, "requestClose");
}
