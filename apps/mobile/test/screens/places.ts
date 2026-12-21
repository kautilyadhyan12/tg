import { fireEvent, screen, waitFor } from "@testing-library/react-native";

/** The Gym tab shows one place at a time (43e): the place named is picked on its switch, where there is one, once the
 *  places are read. */
export async function showPlace(name: string): Promise<void> {
  await waitFor(() => {
    expect(screen.queryAllByRole("button", { name: /^My membership at / }).length).toBeGreaterThan(0);
  });
  const radio = screen.queryByRole("radio", { name });
  const state: unknown = radio?.props.accessibilityState;
  const on = typeof state === "object" && state !== null && "selected" in state && state.selected === true;
  if (radio !== null && !on) await fireEvent.press(radio);
}
