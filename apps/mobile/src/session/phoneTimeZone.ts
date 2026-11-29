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
