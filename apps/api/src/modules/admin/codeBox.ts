// A free trial code, locked before it reaches the database, so that Kd's admin page can show it until it is used and a copy of
// the database cannot (ROADMAP Stage 2 item 14d; Kd, 2026-12-29: "codes if i dont copy them they are gone"). AES-256-GCM, as
// `orgs/payments/tokenBox.ts`, under a key worked out from `JWT_SECRET` for this one use, with the code's own hash as the
// authenticated data, so a lock opens on no other row. A new `JWT_SECRET` opens none of the old ones: they still work for the
// businesses that hold them, and the page says it cannot show them.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export interface CodeBox {
  lock(code: string, codeHash: string): string;
  /** Null when it does not open: another key, another row, or changed bytes. */
  open(sealed: string, codeHash: string): string | null;
}

const SCHEME = "v1";
const aad = (codeHash: string): Buffer => Buffer.from(`trial-code:${codeHash}`, "utf8");

export function createCodeBox(secret: string): CodeBox {
  const key = Buffer.from(hkdfSync("sha256", secret, "", "free trial codes v1", 32));
  return {
    lock(code, codeHash) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(aad(codeHash));
      const body = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
      return [SCHEME, iv.toString("base64url"), body.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
    },
    open(sealed, codeHash) {
      const [scheme, ivText = "", bodyText = "", tagText = "", ...rest] = sealed.split(".");
      const iv = Buffer.from(ivText, "base64url");
      const tag = Buffer.from(tagText, "base64url");
      if (scheme !== SCHEME || rest.length > 0 || iv.length !== 12 || tag.length !== 16) return null;
      try {
        const decipher = createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAAD(aad(codeHash));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(Buffer.from(bodyText, "base64url")), decipher.final()]).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}
