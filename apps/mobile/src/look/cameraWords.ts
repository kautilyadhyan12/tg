/** The camera screens' words when the person turned the camera off for the app in Android's own box:
 *  only the phone's settings can turn it back on (18b-i). */
export const CAMERA_OFF = {
  title: "Camera access is off",
  line: "Turn on the camera for this app in your phone’s settings.",
} as const;

/** What stays private, in Kd's words (2026-11-28): the one sentence every camera screen of the workout says, the first-time
 *  screen, the camera's box and the workout's question alike. */
export const CAMERA_PRIVACY = "Your phone processes the camera feed. KWAZO never saves the video or sends it to servers or any third party.";
