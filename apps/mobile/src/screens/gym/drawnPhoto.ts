import { ImageManipulator, SaveFormat, type ImageManipulatorContext, type ImageRef } from "expo-image-manipulator";
import { POST_PHOTO_QUALITIES, postPhotoToSend, type PostPhotoReading } from "./postDraft";

/** A member's photo as it goes up, a post's and their own: drawn as a WebP at the first quality that fits. `draw`: cut or made
 *  smaller. A see-through picture is made solid first, by way of a JPEG, which has no see-through part: what is behind it is
 *  the phone's own black, as the app's dark page is. */
export async function drawnToSend(upright: ImageRef, draw: (context: ImageManipulatorContext) => void, maxBytes: number): Promise<PostPhotoReading> {
  let from: ImageRef = upright;
  let last: PostPhotoReading = { ok: false, problem: "unreadable" };
  for (const quality of POST_PHOTO_QUALITIES) {
    last = await drawnOnce(from, draw, quality, maxBytes);
    if (!last.ok && last.problem === "see_through" && from === upright) {
      const solid = await upright.saveAsync({ format: SaveFormat.JPEG, compress: 1 });
      from = await ImageManipulator.manipulate(solid.uri).renderAsync();
      last = await drawnOnce(from, draw, quality, maxBytes);
    }
    if (last.ok || last.problem !== "too_big") return last;
  }
  return last;
}

async function drawnOnce(from: ImageRef, draw: (context: ImageManipulatorContext) => void, quality: number, maxBytes: number): Promise<PostPhotoReading> {
  const context = ImageManipulator.manipulate(from);
  draw(context);
  const small = await context.renderAsync();
  const saved = await small.saveAsync({ format: SaveFormat.WEBP, compress: quality, base64: true });
  return postPhotoToSend(saved.base64 ?? "", maxBytes);
}
