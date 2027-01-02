// The sets the leg raises' and the reverse crunch's two proof files play (54q-i), each as the laptop read it and as the phone's own pose model did.
import type { MovementFrame } from "@app/shared/movement";
import { proofVideos, readMovement, type ProofVideo } from "../../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../../scripts/movementVideos.js";
import { phoneFrames } from "./shakenAndTurned.js";

export const NAMES = ["leg-raise", "reverse-crunch"] as const;
export const MOVES = { "leg-raise": readMovement("leg-raise"), "reverse-crunch": readMovement("reverse-crunch") } as const;
export const HIDDEN = "Keep your whole body in view.";
export const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
/** Every judged set, by its label, its movement and its video. */
export const SETS = NAMES.flatMap((name) => proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === name && e.reps !== null)).map((v) => [v.video.label, name, v] as const));
/** A set as the laptop read it, and as the phone's own pose model did. */
export const readings = (v: ProofVideo): (readonly ["laptop" | "phone", readonly MovementFrame[]])[] => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]];
