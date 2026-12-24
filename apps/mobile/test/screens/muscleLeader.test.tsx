// The tag on the page's muscle figure (65d): "Lower back" was drawn past the edge of its box, on the first pages whose main
// muscle it is. The worst thing: a muscle's name cut off at the phone's edge at the largest text.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { MuscleLeader } from "../../src/screens/library/MuscleFigure";

const leftOf = () => (StyleSheet.flatten(screen.getByTestId("muscle-tag").props.style) as { left: number }).left;

describe("the muscle's tag stays inside its box", () => {
  it.each([
    ["Lower back", 88],
    ["Hamstrings, at the largest text", 140],
  ])("%s, too wide for the space beside the figure, moves left until it ends inside", async (name, wide) => {
    await render(<MuscleLeader sex="male" side="back" muscle="lower_back" name={name} width={150} reach={167} />);
    await fireEvent(screen.getByTestId("muscle-tag"), "layout", { nativeEvent: { layout: { width: wide, height: 26, x: 0, y: 0 } } });
    expect(leftOf()).toBe(167 - wide);
  });

  it("is not drawn past its box for a moment first: unseen, with its line, until its width is known; where nothing is near it shows at once", async () => {
    const { rerender } = await render(<MuscleLeader sex="male" side="back" muscle="lower_back" name="Lower back" width={150} reach={167} />);
    const seen = (id: string) => (StyleSheet.flatten(screen.getByTestId(id).props.style) as { opacity?: number }).opacity;
    expect([seen("muscle-tag"), seen("muscle-line")]).toEqual([0, 0]);
    await fireEvent(screen.getByTestId("muscle-tag"), "layout", { nativeEvent: { layout: { width: 88, height: 26, x: 0, y: 0 } } });
    expect([seen("muscle-tag"), seen("muscle-line")]).toEqual([1, 1]);
    await rerender(<MuscleLeader key="front" sex="male" side="back" muscle="lower_back" name="Lower back" width={150} reach={null} />);
    expect([seen("muscle-tag"), seen("muscle-line")]).toEqual([1, 1]);
  });

  it("a short one stays where it was, and one with no edge near (the front figure's) is never moved", async () => {
    const { rerender } = await render(<MuscleLeader sex="male" side="back" muscle="lower_back" name="Lats" width={150} reach={167} />);
    await fireEvent(screen.getByTestId("muscle-tag"), "layout", { nativeEvent: { layout: { width: 48, height: 26, x: 0, y: 0 } } });
    expect(leftOf()).toBe(107);
    await rerender(<MuscleLeader sex="male" side="back" muscle="lower_back" name="Lower back" width={150} reach={null} />);
    await fireEvent(screen.getByTestId("muscle-tag"), "layout", { nativeEvent: { layout: { width: 140, height: 26, x: 0, y: 0 } } });
    expect(leftOf()).toBe(107);
  });
});
