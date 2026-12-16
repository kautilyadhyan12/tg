// Apple's refresh token for a sign-in, locked before it reaches the database (ROADMAP Stage 5 41k-i): AES-256-GCM under
// `APPLE_SIGN_IN_TOKENS_KEY`, with what the token is as the authenticated data, so the box opens nothing else locked
// under the same key. `v1.` names the scheme, so a second key can be added beside it one day. The token is only ever
// sent back to Apple, to make it forget the sign-in.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface AppleTokenBox {
  lock(refreshToken: string): string;
  /** Null when it does not open: another key, or changed bytes. */
  open(sealed: string): string | null;
}

const SCHEME = "v1";
const WHAT = Buffer.from("apple-sign-in:refresh", "utf8");

export function createAppleTokenBox(keyBase64: string): AppleTokenBox {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) throw new Error("APPLE_SIGN_IN_TOKENS_KEY must be 32 bytes");
  return {
    lock(refreshToken) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(WHAT);
      const body = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
      return [SCHEME, iv.toString("base64url"), body.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
    },
    open(sealed) {
      const parts = sealed.split(".");
      if (parts.length !== 4 || parts[0] !== SCHEME) return null;
      const [, ivText = "", bodyText = "", tagText = ""] = parts;
      const iv = Buffer.from(ivText, "base64url");
      const tag = Buffer.from(tagText, "base64url");
      if (iv.length !== 12 || tag.length !== 16) return null;
      try {
        const decipher = createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAAD(WHAT);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(Buffer.from(bodyText, "base64url")), decipher.final()]).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}
