// The browser an owner alert names ("Chrome on Windows"), from the request's User-Agent, as Google's and Microsoft's
// security emails name it. Only the browser's and the system's names are kept, never the header itself. Order
// matters: Edge, Opera and Samsung Internet also say "Chrome", and Chrome also says "Safari". A browser it does not
// know is "Unknown browser"; no header at all is null, which the email says as "Not recorded".
const BROWSERS: readonly { name: string; test: RegExp }[] = [
  { name: "Edge", test: /\bEdg(?:e|A|iOS)?\// },
  { name: "Opera", test: /\b(?:OPR|Opera|OPiOS)\// },
  { name: "Samsung Internet", test: /\bSamsungBrowser\// },
  { name: "Firefox", test: /\b(?:Firefox|FxiOS)\// },
  { name: "Chrome", test: /\b(?:Chrome|CriOS)\// },
  { name: "Safari", test: /\bVersion\/[\d.]+.*\bSafari\// },
];

const SYSTEMS: readonly { name: string; test: RegExp }[] = [
  { name: "iPhone", test: /\biPhone\b/ },
  { name: "iPad", test: /\biPad\b/ },
  { name: "Android", test: /\bAndroid\b/ },
  { name: "ChromeOS", test: /\bCrOS\b/ },
  { name: "Windows", test: /\bWindows\b/ },
  { name: "Mac", test: /\bMacintosh\b|\bMac OS X\b/ },
  { name: "Linux", test: /\bLinux\b/ },
];

export function browserName(userAgent: string | undefined | null): string | null {
  const ua = (userAgent ?? "").slice(0, 512);
  if (ua.trim() === "") return null;
  const browser = BROWSERS.find((b) => b.test.test(ua))?.name ?? null;
  const system = SYSTEMS.find((s) => s.test.test(ua))?.name ?? null;
  if (browser === null) return system === null ? "Unknown browser" : `Unknown browser on ${system}`;
  return system === null ? browser : `${browser} on ${system}`;
}
