import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";

/** The place whose card is on the Gym tab, by the name its things are read with; null before the places are read. */
export function placeInFront(): string | null {
  const own: unknown = screen.queryAllByRole("button", { name: /^My membership at / })[0]?.props.accessibilityLabel;
  return typeof own === "string" ? own.replace("My membership at ", "") : null;
}

/** Opens the list of the person's places from the line under the card (44a). */
export async function openPlaces() {
  await fireEvent.press(await screen.findByTestId("places-line"));
  return within(await screen.findByTestId("places-list"));
}

/** The Gym tab shows one place at a time (43e): the place named is picked in the list of them all, once they are read. */
export async function showPlace(name: string): Promise<void> {
  await waitFor(() => {
    expect(placeInFront()).not.toBeNull();
  });
  if (placeInFront() === name) return;
  const list = await openPlaces();
  await fireEvent.press(list.getByRole("radio", { name: new RegExp(`^${name}, `) }));
  await waitFor(() => {
    expect(placeInFront()).toBe(name);
  });
}
