import { fireEvent, screen, waitFor } from "@testing-library/react-native";

/** The place whose card lies in front on the Gym tab, by the name its things are read with; null before the places are read. */
export function placeInFront(): string | null {
  const own: unknown = screen.queryAllByRole("button", { name: /^My membership at / })[0]?.props.accessibilityLabel;
  return typeof own === "string" ? own.replace("My membership at ", "") : null;
}

/** The Gym tab shows one place at a time (43e): the place named is brought to the front, from the cards behind the front one
 *  (44a), or from the list of them all where it does not look out, once the places are read. */
export async function showPlace(name: string): Promise<void> {
  await waitFor(() => {
    expect(placeInFront()).not.toBeNull();
  });
  if (placeInFront() === name) return;
  const behind = screen.queryByRole("button", { name: `Show ${name}` });
  if (behind !== null) {
    await fireEvent.press(behind);
  } else {
    await fireEvent.press(screen.getByRole("button", { name: /places · choose another$/ }));
    await fireEvent.press(await screen.findByRole("radio", { name: new RegExp(`^${name}, `) }));
  }
  await waitFor(() => {
    expect(placeInFront()).toBe(name);
  });
}
