// The phone's own code that turns the camera screen with the phone (`modules/screen-turn`, Android's and the iPhone's; ROADMAP Stage 5
// 53q-i), under one name on both. There is none on a copy of the app built before it, nor in the tests, which hand in their own
// (test/screens/setup.js): with none, the camera screen stays upright, as it always was.
import { requireOptionalNativeModule } from "expo";
import type { Way } from "./phoneWay";

export interface ScreenTurnNative {
  /** Shows the app upright, or on its side with the phone's top to the left or to the right. A big screen is never held a way. */
  turnTo: (way: Way) => Promise<void>;
  /** How the phone is held, about eight times a second while somebody listens (read through `wayOf`). */
  addListener: (event: "onTilt", heard: (tilt: { gravity?: unknown }) => void) => { remove: () => void };
}

export const screenTurnNative: ScreenTurnNative | null = requireOptionalNativeModule<ScreenTurnNative>("ScreenTurn");
