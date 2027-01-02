// The photos members added before 44e, checked once (`checkOldPhotos.ts` runs this). Each is sent only if its person agrees to
// it as it is about to go (41n): the list may be long, and somebody can turn it off while it is worked through.
import type { Sql } from "postgres";
import { cleanPhoto } from "@app/shared";
import { aiPhotosAllowed } from "../../users/repo.js";
import type { PhotoStore } from "../gymPage/photoStore.js";
import type { PhotoCheck } from "./check.js";
import { photosNotAsked } from "./repo.js";

/** How many got each answer. `name`: told of each that is not fine, by whose or which post it is alone. */
export async function checkOldPhotos(deps: { sql: Sql; photos: Pick<PhotoStore, "get">; check: PhotoCheck; name: (line: string) => void }): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const photo of await photosNotAsked(deps.sql)) {
    const { userId } = photo;
    const bytes = await deps.photos.get(photo.storageKey);
    const solid = bytes === null ? null : cleanPhoto(bytes, { solid: true });
    const answer =
      solid === null
        ? "no file"
        : !solid.ok
          ? "see-through or damaged"
          : await deps.check.check({ bytes: solid.bytes, contentType: solid.type }, async () => userId !== null && (await aiPhotosAllowed(deps.sql, userId)).community);
    const said = answer === "not_agreed" ? "not agreed" : answer;
    counts.set(said, (counts.get(said) ?? 0) + 1);
    if (said !== "fine") deps.name(`${said}: ${photo.where}`);
  }
  return counts;
}
