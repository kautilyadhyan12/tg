// The phone's own time zone: read for the account (`TimeZoneSync.tsx`) and kept with a run at Start (37u, the second
// running hunt's G2), one reading for both.
import { sameZone } from "@app/shared";

/** The phone's own time zone, an IANA name ("Asia/Kolkata"); null when the phone does not say. */
export function phoneTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === "string" ? zone : null;
  } catch {
    return null;
  }
}

/** The phone's language tag ("en-IN"): its region says where the phone is set, beside its time zone (14e-i).
 *  Null when the phone does not say. */
export function phoneLanguageTag(): string | null {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale;
    return typeof tag === "string" && tag !== "" ? tag : null;
  } catch {
    return null;
  }
}

/** The zone to save, or null to leave it, as the browser decides (`apps/web/src/api/userApi.js`):
 *  nothing when the phone does not say or already agrees, however each spells it (the server keeps
 *  "Asia/Kolkata" where a phone may say "Asia/Calcutta", item 42); trimmed and within the server's 64. */
export function zoneToSave(stored: string | null, phone: string | null): string | null {
  if (phone === null) return null;
  const zone = phone.trim();
  if (zone === "" || zone.length > 64) return null;
  const kept = (stored ?? "").trim();
  return zone === kept || sameZone(zone, kept) ? null : zone;
}
