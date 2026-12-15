import { useMemo } from "react";
import type { CameraReach } from "../../camera/cameraExercises";
import { PoseCameraView } from "../../camera/poseCameraNative";
import { useProState } from "../pro/ProState";

/** Where the camera counts for the person signed in, on this phone (ROADMAP Stage 5 21e-iv-b): on the free plan, as the
 *  server says, only each movement's starter exercise; on KWAZO Pro, a paying business's plan, and while the plan is not
 *  known (no signal, a server that does not say), every exercise it counts. */
export function useCameraReach(): CameraReach {
  const starterOnly = useProState().now === "free";
  return useMemo(() => ({ here: PoseCameraView !== null, starterOnly }), [starterOnly]);
}
