// The phone's own time zone: read for the account (`TimeZoneSync.tsx`) and kept with a run at Start (37u, the second
// running hunt's G2), one reading for both.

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
