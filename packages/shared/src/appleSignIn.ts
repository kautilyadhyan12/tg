// SIGN IN WITH APPLE (ROADMAP Stage 5 41k-i; spec Part 6 §16.1). On an iPhone the app asks Apple itself (Apple's own box,
// Face ID) with a one-time word the server gave it, and sends the server Apple's signed answer. The server checks the
// answer against Apple's own keys and keeps nothing the phone says about who the person is. What crosses from the phone
// and from Apple is parsed here; the server's half is `apps/api/src/modules/auth/apple.ts`.
import { z } from "zod";
import { oneTimeTokenSchema } from "./auth.js";
import { applePushKeyFileSchema } from "./phoneNotifications.js";
import { deviceKeySchema } from "./signInAlerts.js";

/** Who signs Apple's answers, and the address of Apple's sign-in service. */
export const APPLE_SIGN_IN_ISSUER = "https://appleid.apple.com";

/** The server's start of an Apple sign-in: the one-time word Apple writes into its answer, so each answer signs in once. */
export const applePhoneStartResponseSchema = z.object({ nonce: oneTimeTokenSchema });
export type ApplePhoneStartResponse = z.infer<typeof applePhoneStartResponseSchema>;

/** A name as Apple's box hands it to the app: the first time only, typed by the person, so a display name and no more. */
const appleNamePartSchema = z.string().trim().max(100);

/** Apple's answer as the iPhone got it. `authorizationCode` lets the server ask Apple for the sign-in's own token, which
 *  it keeps so that deleting the account can tell Apple to forget KWAZO (Apple's rule for apps that offer it). */
export const applePhoneSignInRequestSchema = z
  .object({
    identityToken: z.string().min(1).max(8192),
    authorizationCode: z.string().min(1).max(1024).optional(),
    givenName: appleNamePartSchema.optional(),
    familyName: appleNamePartSchema.optional(),
    deviceKey: deviceKeySchema.optional(),
  })
  .strict();
export type ApplePhoneSignInRequest = z.infer<typeof applePhoneSignInRequestSchema>;

/** Apple's public keys (`GET https://appleid.apple.com/auth/keys`): RSA keys, each named by its `kid`. */
export const appleKeysSchema = z
  .object({
    keys: z
      .array(
        z
          .object({
            kty: z.literal("RSA"),
            kid: z.string().min(1).max(100),
            n: z.string().min(1).max(2000),
            e: z.string().min(1).max(20),
          })
          .strip(),
      )
      .min(1)
      .max(50),
  })
  .strip();
export type AppleKeys = z.infer<typeof appleKeysSchema>;

/** Apple writes a yes or no either as true and false, or as the words "true" and "false" (Apple's "Authenticating users
 *  with Sign in with Apple"): both are read, and anything else is no answer. */
const appleYesNoSchema = z.union([z.boolean(), z.enum(["true", "false"]).transform((word) => word === "true")]);

/** What the server reads of Apple's signed answer once its signature, issuer, audience and time are checked. The email
 *  may be the person's own or a hidden one Apple forwards (`@privaterelay.appleid.com`, `@private.icloud.com`); Apple
 *  may leave it out after the first sign-in, and marks it unconfirmed for some school and work accounts. */
export const appleIdTokenClaimsSchema = z
  .object({
    sub: z.string().min(1).max(255),
    email: z.string().trim().min(3).max(254).optional(),
    email_verified: appleYesNoSchema.optional(),
    is_private_email: appleYesNoSchema.optional(),
    nonce: z.string().max(255).optional(),
  })
  .strip();

/** Apple's answer to the server's exchange of an authorization code (`POST https://appleid.apple.com/auth/token`). */
export const appleTokenAnswerSchema = z
  .object({
    id_token: z.string().min(1).max(8192),
    refresh_token: z.string().min(1).max(2048).optional(),
  })
  .strip();

/** Apple's refusal of a token request: one word (`invalid_grant`, `invalid_client`, `invalid_request`). */
export const appleTokenErrorSchema = z.object({ error: z.string().min(1).max(100) }).strip();

/** The key Apple's developer site downloads for Sign in with Apple: a `.p8` file, the same shape as its notification key. */
export const appleSignInKeyFileSchema = applePushKeyFileSchema;

/** The phone's sentence when Apple's sign-in is refused or cannot be used: what to do instead, never why. */
export const APPLE_PHONE_WORDS = {
  apple_not_configured: "Sign in with Apple isn’t available. Sign in with your email.",
  apple_down: "Sign in with Apple isn’t working right now. Try again, or sign in with your email.",
  apple_failed: "Sign in with Apple didn’t work. Try again, or sign in with your email.",
  apple_no_email: "Apple didn’t share a confirmed email address. Sign in with your email instead.",
} as const;
