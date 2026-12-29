// The replay tables on the "chest-and-back" group of videos (ROADMAP 54x): each replayed video read once, every movement counted on
// that one reading. helpers/replayProofs.ts says which videos and what is proven. One of the proof files (vitest.config.ts).
import { replayProofOn } from "./helpers/replayProofs.js";

replayProofOn("chest-and-back");
