// The camera screen's camera: this app's own code in `modules/pose-camera`, Android's (ROADMAP Stage 5 53a) and the
// iPhone's (41g), under one name and sending the same answers. There is none on a copy of the app built before them, nor in
// the tests, which hand in their own (test/screens/setup.js): with none, the camera screen is never offered and a set is
// counted by hand.
import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import type { NativeSyntheticEvent, StyleProp, ViewStyle } from "react-native";
import type { PoseEvent } from "./poseFrame";
import type { BodyRules } from "./skeleton";

/** How the phone draws the body it finds over the picture it read it from: the rules (`BODY_RULES`), the words on the
 *  tag over the corners, and the look's colours, each made the phone's own number: `gold` a joint's dot, `box` the corners and
 *  the tag, `boxEdge` the dark line under both, `onBox` the tag's words. `tagTop` and `tagLeft`: how far down and across the screen the tag may not pass, for
 *  the count and the torch's lane drawn over it. */
export interface BodyDrawing extends BodyRules {
  readonly words: string;
  readonly font: string;
  readonly wordsSize: number;
  readonly wordsLine: number;
  readonly wordsSpacing: number;
  readonly wordsGrowth: number;
  readonly line: number;
  readonly glow: number;
  readonly halo: number;
  readonly joint: number;
  readonly gold: number;
  readonly box: number;
  readonly boxEdge: number;
  readonly onBox: number;
  readonly tagTop: number;
  readonly tagLeft: number;
}

export interface PoseCameraProps {
  /** The camera and the model run while true. */
  active: boolean;
  /** Handed over once. */
  drawing: BodyDrawing;
  /** Each answer of the model (read through `frameOf`). */
  onPose: (e: NativeSyntheticEvent<PoseEvent>) => void;
  /** The camera or the model stopped: "camera" or "model". */
  onProblem: (e: NativeSyntheticEvent<{ reason: string }>) => void;
  style?: StyleProp<ViewStyle>;
}

/** The camera's view, or null on a phone without it. */
export const PoseCameraView: ComponentType<PoseCameraProps> | null =
  requireOptionalNativeModule("PoseCamera") === null ? null : requireNativeView<PoseCameraProps>("PoseCamera");
