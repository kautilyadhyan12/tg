// A share card straight into an Instagram story (ROADMAP Stage 5 39d): this app's Android code in `modules/instagram-story`.
// There is none on an iPhone yet (Stage 5 item 41), nor in the tests, which hand in their own (test/screens/setup.js);
// a phone without it is offered no Instagram story.
import { requireOptionalNativeModule } from "expo";

export interface StoryPictures {
  /** KWAZO's Meta App ID, which Instagram asks every app for since January 2023. */
  appId: string;
  /** The card's words, a see-through PNG in the app's cache: the story's sticker. */
  sticker: string;
  /** The person's photo, a JPEG in the app's cache, behind the sticker; none: the story is the app's dark colour. */
  backdrop: string | null;
  /** The story's colour from its top to its bottom where there is no photo: the look's own, as a "#" and six hex digits. */
  top: string;
  bottom: string;
}

export interface InstagramStoryNative {
  /** True when Instagram is on the phone and takes a story from another app. */
  available(): boolean;
  /** Opens Instagram's story screen with the pictures: false only when Instagram is not there to open; it throws when the app
   *  cannot open it now, or a picture is not the app's own. */
  open(pictures: StoryPictures): Promise<boolean>;
}

export const instagramStoryNative: InstagramStoryNative | null = requireOptionalNativeModule<InstagramStoryNative>("InstagramStory");
