import * as AppleAuthentication from "expo-apple-authentication";
import { Platform } from "react-native";

// The one file that knows Apple's sign-in package (41k-i). It hands back Apple's signed answer and, the first time only,
// the name the person chose to share: the server checks the answer, never the phone.

/** What Apple's own box answered: its signed answer, closed by the person, or broken. */
export type AppleAnswer =
  | { kind: "token"; identityToken: string; authorizationCode: string | null; givenName: string | null; familyName: string | null }
  | { kind: "closed" }
  | { kind: "failed" };

/** `nonce` is the server's one-time word, from its start of the sign-in. */
export type AskApple = (nonce: string) => Promise<AppleAnswer>;

/** Apple's box closed by the person (Expo's own word for it). */
const CLOSED = "ERR_REQUEST_CANCELED";

const namePart = (part: string | null | undefined): string | null => {
  const trimmed = (part ?? "").trim();
  return trimmed === "" ? null : trimmed.slice(0, 100);
};

export const askApple: AskApple = async (nonce) => {
  try {
    const answer = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce,
    });
    if (answer.identityToken === null) return { kind: "failed" };
    return {
      kind: "token",
      identityToken: answer.identityToken,
      authorizationCode: answer.authorizationCode,
      givenName: namePart(answer.fullName?.givenName),
      familyName: namePart(answer.fullName?.familyName),
    };
  } catch (err) {
    return typeof err === "object" && err !== null && "code" in err && err.code === CLOSED ? { kind: "closed" } : { kind: "failed" };
  }
};

/** Sign in with Apple is offered on an iPhone alone, where Apple's own box is. */
export const appleOnThisPhone = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
};
