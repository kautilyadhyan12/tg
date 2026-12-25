// The check of a member's photo (ROADMAP Stage 5 item 44e), answered "fine" for every photo: for tests and cost tools about
// something else. The check itself is tested in `photoCheck.routes.test.ts`.
import type { PhotoCheck } from "../src/modules/orgs/photoCheck/check.js";

export const PHOTOS_FINE: PhotoCheck = { check: () => Promise.resolve("fine") };
