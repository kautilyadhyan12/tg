import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";

// My membership as one card and its lines (44b): how a test gets to what used to be on the one long page.

export const membershipPage = () => within(screen.getByTestId("membership-page"));
/** What one of its pages holds. */
export const inside = (page: "payments" | "terms" | "fees" | "purchases" | "card" | "person") => within(screen.getByTestId(`page-${page}`));

/** Opens Payments, Terms or the like from the line a screen reader calls `say`. */
export async function openLine(say: string, page: Parameters<typeof inside>[0]) {
  await fireEvent.press(await membershipPage().findByRole("button", { name: say }));
  await screen.findByTestId(`page-${page}`);
  return inside(page);
}
export const openPayments = (membership: string) => openLine(`Payments for ${membership}`, "payments");
export const openTerms = (membership: string) => openLine(`Terms of ${membership}`, "terms");
export const openFees = () => openLine("Fees", "fees");
export const openPurchases = () => openLine("Purchases", "purchases");
/** Card on file, from the Card line; where it is open already, as it is. */
export const openCard = () => (screen.queryByTestId("page-card") === null ? openLine("Card on file", "card") : Promise.resolve(inside("card")));
export const openPerson = (name: string) => openLine(name, "person");

/** Back from a page of My membership to what is under it, by its title. */
export async function backFrom(title: string) {
  await fireEvent.press(screen.getByTestId(`close-${title}`));
  await waitFor(() => {
    expect(screen.queryByTestId(`close-${title}`)).toBeNull();
  });
}

/** Brings a membership looking out behind the card to the front; nothing where it is there already. */
export async function bringForward(id: string, name: string) {
  await waitFor(() => {
    expect(membershipPage().queryAllByTestId(/^held-/).length).toBeGreaterThan(0);
  });
  if (screen.queryByTestId(`membership-${id}`) === null) await fireEvent.press(membershipPage().getByRole("button", { name: new RegExp(`^Show ${name}(,|$)`) }));
  return within(await screen.findByTestId(`membership-${id}`));
}
