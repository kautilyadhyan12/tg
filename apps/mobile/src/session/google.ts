import { Platform } from "react-native";
import { GoogleOneTapSignIn } from "react-native-nitro-google-signin";
import googleIphone from "../../googleIphone.json";

// The one file that knows Google's package (Android's Credential Manager; on an iPhone, Google's own sign-in, 41k-i). It
// hands back Google's signed answer and nothing else: the server checks it, never the phone. On an iPhone the package
// also needs KWAZO's iPhone client at Google, whose address the app opens Google's page back to (app.config.ts).

/** What Google's own box answered: its signed answer, closed by the person, or broken. */
export type GoogleAnswer = { kind: "token"; idToken: string } | { kind: "closed" } | { kind: "failed" };

/** `clientId` and `nonce` are the server's, from its start of the sign-in. */
export type AskGoogle = (clientId: string, nonce: string) => Promise<GoogleAnswer>;

export const askGoogle: AskGoogle = async (clientId, nonce) => {
  try {
    // The answer is made for the server's client either way (Google's iPhone package's serverClientID), so the server
    // checks an iPhone's answer as it checks Android's.
    GoogleOneTapSignIn.configure(Platform.OS === "ios" ? { webClientId: clientId, iosClientId: googleIphone.clientId, nonce } : { webClientId: clientId, nonce });
    // The accounts on the phone, from the bottom; a phone with none gets Google's own box to add one.
    let answer = await GoogleOneTapSignIn.createAccount();
    if (answer.type === "noSavedCredentialFound") answer = await GoogleOneTapSignIn.presentExplicitSignIn();
    if (answer.type !== "success" || answer.data === null) return { kind: "closed" };
    return { kind: "token", idToken: answer.data.idToken };
  } catch {
    return { kind: "failed" };
  } finally {
    // The package keeps its own copy of the answer; ours is the server's session.
    await GoogleOneTapSignIn.signOut().catch(() => undefined);
  }
};
