// The camera question's picture on the screen itself (65d, round one T2): the screen hands the head's place to the rule that sets the
// picture (`stillPlace`), whose own cases are in questionPicture.test.ts. The worst thing: a person shown how to do an exercise with
// the head cut off at the phone's edge.
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { QuestionPicture, type Tracked } from "../../src/screens/camera/QuestionPicture";

const tracked = (JSON.parse(readFileSync(`${__dirname}/../../../../packages/shared/library/exercises/hip_extension_45_degree.json`, "utf8")) as { tracked: Tracked }).tracked;
/** Where his hair ends in the picture, of its width: 308 of 1280 pixels, read off the picture. */
const HAIR = 308 / 1280;

it.each([
  ["Kd's phone", 411, 567],
  ["a small phone", 360, 471],
  ["an opened folding phone", 690, 514],
])("the 45-degree hip extension's question on %s: his whole head is on the phone", async (_, width, height) => {
  await render(<QuestionPicture uri="file:///frame.webp" tracked={tracked} width={width} height={height} clearTop={36} clearFoot={Math.round(height * 0.18)} />);
  const picture = screen.getByTestId("camera-ask-picture").children[0];
  if (picture === undefined || typeof picture === "string") throw new Error("the question has no picture");
  const at = StyleSheet.flatten(picture.props.style) as { left: number; width: number };
  expect(at.left + HAIR * at.width).toBeGreaterThanOrEqual(0);
});
