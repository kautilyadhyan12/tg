// Recommended For You keeps its shape (43a; Kd, 2026-12-21): whatever a place is called, however many places a person has and
// however long a meal is.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet, type TextStyle } from "react-native";
import { FoodLines, FromRow } from "../../src/screens/food/MealCard";
import { FoodChoiceRow } from "../../src/screens/food/FoodChoice";
import { RunChoiceRow } from "../../src/screens/running/RunChoice";

const LONG = "The Northside Strength and Conditioning Performance Centre";
const IRON = { gymId: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const NORTH = { gymId: "2c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: LONG };

describe.each([
  ["Food", FoodChoiceRow],
  ["Running", RunChoiceRow],
])("the switch on %s", (_name, Row) => {
  const draw = async (gyms: { gymId: string; name: string }[], on: string | null = null) => {
    const pick = jest.fn(() => Promise.resolve());
    await render(<Row shown={on === null ? { choice: "suggested", gymId: null } : { choice: "gym", gymId: on }} pick={pick} trouble={null} gyms={gyms} />);
    return pick;
  };

  it("one place with a long name: one line, and the name gives way, never the words beside it", async () => {
    await draw([NORTH]);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByText(LONG).props.numberOfLines).toBe(1);
    const shrink = (name: string) => (StyleSheet.flatten(screen.getByRole("radio", { name }).props.style as TextStyle)).flexShrink;
    expect(shrink(LONG)).toBe(1);
    expect(shrink("Suggested")).toBe(0);
    expect(shrink("My plan")).toBe(0);
    expect(StyleSheet.flatten(screen.getByLabelText(/^Whose/).props.style as TextStyle).flexWrap).toBeUndefined();
  });

  it("two places: one button that says there is more, and the box picks the one pressed", async () => {
    const pick = await draw([IRON, NORTH]);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Iron House and 1 more. Choose a place", selected: false }));
    await fireEvent.press(within(await screen.findByTestId("sheet")).getByRole("button", { name: LONG }));
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledWith({ choice: "gym", gymId: NORTH.gymId });
  });

  it("the place picked is the one the button names", async () => {
    await draw([IRON, NORTH], NORTH.gymId);
    expect(screen.getByRole("button", { name: `${LONG}. Choose a place`, selected: true })).toBeTruthy();
    expect(screen.getByText(LONG).props.numberOfLines).toBe(1);
  });

  it("many places scroll in their box", async () => {
    await draw(Array.from({ length: 12 }, (_, i) => ({ gymId: `${String(i).padStart(8, "0")}-5a6b-4c7d-8e9f-0a1b2c3d4e5f`, name: `Place ${String(i + 1)}` })));
    await fireEvent.press(screen.getByRole("button", { name: "Place 1 and 11 more. Choose a place" }));
    await screen.findByTestId("sheet");
    const list = screen.getByTestId("places-list");
    expect(Number(StyleSheet.flatten(list.props.style as TextStyle).maxHeight)).toBeGreaterThan(0);
    expect(within(list).getByRole("button", { name: "Place 12" })).toBeTruthy();
  });
});

describe("a meal's lines in the Dashboard's box", () => {
  const CHICKEN = "Chicken, broilers or fryers, breast, meat and skin, cooked, roasted";
  const most = { lines: 4, onMore: () => undefined };

  it("a food's long name takes two lines at most, and its amount is always whole", async () => {
    await render(<FoodLines foods={[{ name: CHICKEN, amount: "150 g" }, { name: "Rice", amount: "200 g" }]} most={most} />);
    expect(screen.getByText(CHICKEN).props.numberOfLines).toBe(2);
    expect(screen.getByText("150 g")).toBeTruthy();
  });

  it("the only food, with a long name, is held to the same two lines", async () => {
    await render(<FoodLines foods={[{ name: CHICKEN, amount: "150 g" }]} most={most} />);
    expect(screen.getByText(CHICKEN).props.numberOfLines).toBe(2);
    expect(screen.getByText("150 g")).toBeTruthy();
  });

  it("a gym's own names take two lines at most", async () => {
    await render(<FromRow cut badge={{ initials: "TN" }} title="Twelve Week High Protein Strength Plan for Busy People" sub={LONG} />);
    expect(screen.getByText(/^Twelve Week/).props.numberOfLines).toBe(2);
    expect(screen.getByText(LONG).props.numberOfLines).toBe(2);
  });
});
