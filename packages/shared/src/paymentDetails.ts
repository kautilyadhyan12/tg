// PAYMENT DETAILS NEVER GO ON A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12,
// `rulings/2026-12-12-q6-plan.md`). A fake business taking money is the fraud most likely to get the websites' address
// reported, and payment details are what it needs. So a UPI ID, a bank's IFSC code, an IBAN, a card number, a bank account
// number or a payment link in any box of the website is refused: by the server when it is saved, and under its box before
// Save. A payment QR code in a photo or the logo is refused by the browser as it makes the picture ready (`isPaymentQr`).
//
// Each is read by how it is written first: a card's issuer and Luhn's check, an IBAN's own check digits, an IFSC's eleven
// characters with its fifth a zero, a UPI ID's `name@handle` with nothing after the handle that makes an email's domain.
// The words are the backstop: the handles the UPI apps use, and the words a business writes before an account number.
// Words that only say how a business is paid ("We accept UPI and cards") are not payment details and are kept.

/** What a payment detail found is. */
export type PaymentDetailKind = "upi" | "ifsc" | "iban" | "card" | "account" | "link";

/** One found: its kind and the words as a visitor reads them, to quote back under the box. */
export interface PaymentDetail {
  kind: PaymentDetailKind;
  text: string;
}

/** The handles of UPI IDs, after the "@": each app's or bank's own, as NPCI's list of apps and the apps' own help print
 *  them (read 2026-12-12: npci.org.in's third-party apps, Chargebee's Razorpay AutoPay list, Angel One's list from NPCI). */
export const UPI_HANDLES: ReadonlySet<string> = new Set([
  "okaxis", "okhdfcbank", "okicici", "oksbi", "ybl", "ibl", "axl", "paytm", "upi", "apl", "yapl", "yesg", "indus", "axisbank",
  "sliceaxis", "barodampay", "boi", "dlb", "cnrb", "icici", "nsdl", "postbank", "ikwik", "dbs", "pz", "rbl", "idbi", "aubank",
  "bandhan", "kbl", "federal", "sbi", "uco", "yesbank", "citi", "citigold", "freecharge", "hsbc", "indianbank", "allbank",
  "kotak", "unionbankofindia", "uboi", "unionbank", "sib",
]);

/** Hosts of payment links: a page that takes the money for whoever made the link. */
const PAYMENT_HOSTS = [
  "razorpay.me", "rzp.io", "pages.razorpay.com", "paytm.me", "p.paytm.me", "phon.pe", "paypal.me", "cash.app", "venmo.com",
  "buy.stripe.com", "square.link", "checkout.square.site", "imjo.in", "instamojo.com", "payu.in", "u.payu.in",
] as const;

/** Whether a web address's host takes payments for whoever made its link. */
export function isPaymentHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/^www\./, "");
  return PAYMENT_HOSTS.some((one) => lower === one || lower.endsWith(`.${one}`));
}

/** The longest box read: a website's longest words are 1,000 characters, and nothing longer is ever saved. */
const MOST_CHARS = 2000;

// ── UPI ──
/** `name@handle`: a name of letters, digits, dots, hyphens and underscores, a handle of letters (and digits after them), and
 *  nothing after the handle but a space, a sign or the end: an email's handle goes on with a dot and its domain's ending. */
const UPI_ID = /(?<![A-Za-z0-9._%+-])([A-Za-z0-9][A-Za-z0-9._-]{0,255})@([A-Za-z][A-Za-z0-9]{1,63})(?![A-Za-z0-9@]|\.[A-Za-z0-9])/g;
/** A box that names UPI or a UPI app: there, any `name@handle` is read as a UPI ID, the app's handle known or not. */
const UPI_WORDS = /(?<![A-Za-z])(upi|vpa|bhim|g\s?pay|google\s?pay|phone\s?pe|paytm|amazon\s?pay|cred\s?pay)(?![A-Za-z])/i;

function upiIn(text: string): PaymentDetail | null {
  const namesUpi = UPI_WORDS.test(text);
  for (const found of text.matchAll(UPI_ID)) {
    const name = found[1] ?? "";
    const handle = (found[2] ?? "").toLowerCase();
    // A phone number's UPI ID ("9876543210@ybl") is one whatever its handle.
    if (namesUpi || UPI_HANDLES.has(handle) || /^[0-9]{10,}$/.test(name)) return { kind: "upi", text: found[0] };
  }
  return null;
}

// ── A BANK'S IFSC CODE ──
/** Four letters of the bank, a zero, six of the branch (RBI's form). Written in any case. */
const IFSC = /(?<![A-Za-z0-9])([A-Za-z]{4}0[A-Za-z0-9]{6})(?![A-Za-z0-9])/g;

function ifscIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(IFSC)) {
    const code = found[1] ?? "";
    // Written all in capitals or all in small letters, as a code is copied; a word in mixed case ("Studio0Plus") is not one.
    if (code === code.toUpperCase() || code === code.toLowerCase()) return { kind: "ifsc", text: code };
  }
  return null;
}

// ── IBAN ──
/** A country's two letters, two check digits, then the account in groups as people write it. */
const IBAN_RUN = /(?<![A-Za-z0-9])[A-Za-z]{2}[0-9]{2}(?:[ -]?[A-Za-z0-9]{1,5}){2,9}/g;

/** ISO 13616's check: the number with its first four characters moved to the end, letters as 10 to 35, leaves 1 over 97. */
function ibanValid(squashed: string): boolean {
  if (squashed.length < 15 || squashed.length > 34) return false;
  const moved = squashed.slice(4) + squashed.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const code = ch.charCodeAt(0);
    const value = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const digit of value) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

function ibanIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(IBAN_RUN)) {
    // The run as people write it may take in the next word too: each length at a group's end is tried.
    const groups = found[0].split(/[ -]/);
    let squashed = "";
    let written = "";
    for (const group of groups) {
      squashed += group.toUpperCase();
      written = written === "" ? group : `${written} ${group}`;
      if (/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(squashed) && ibanValid(squashed)) return { kind: "iban", text: written };
    }
  }
  return null;
}

// ── A CARD NUMBER ──
/** 13 to 19 digits, with a space or a dash between groups as people write them. */
const DIGIT_RUN = /(?<![0-9])[0-9](?:[ -]?[0-9]){12,18}(?![0-9])/g;

function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    const doubled = i % 2 === 1 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

/** Whether a number starts as an issued card's does (Visa, Mastercard, Amex, Discover, Diners, JCB, UnionPay, Maestro and
 *  RuPay): Luhn's check alone passes one number in ten, and the start keeps phone numbers and the like out. */
function issuerStart(digits: string): boolean {
  switch (digits[0]) {
    case "4":
    case "5":
    case "6":
      return true;
    case "3":
      return digits[1] !== "1" && digits[1] !== "2" && digits[1] !== "3";
    case "2": {
      const first4 = Number(digits.slice(0, 4));
      return first4 >= 2221 && first4 <= 2720;
    }
    case "8":
      return digits[1] === "1" || digits[1] === "2";
    default:
      return false;
  }
}

function cardIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(DIGIT_RUN)) {
    const at = found.index;
    // Straight after a "+" it is a phone number with its country's code.
    if (at > 0 && text[at - 1] === "+") continue;
    const digits = found[0].replace(/[^0-9]/g, "");
    if (issuerStart(digits) && luhnValid(digits)) return { kind: "card", text: found[0] };
  }
  return null;
}

// ── A BANK ACCOUNT NUMBER ──
/** The words a business writes just before an account number ("A/c No:", "Account number", "Acct #", "Routing number",
 *  "Bank details"), then 8 to 18 digits, spaces or dashes between groups allowed. "Account" alone is not enough: "your
 *  account, call 98765 43210" is a phone number. */
const ACCOUNT =
  /(?<![A-Za-z])(a\/c|acct|acc(?:ount)?\s*(?:no|number|num|#)|bank\s+(?:a\/c|account|details)|routing)(?![A-Za-z])[^0-9\n]{0,24}?([0-9](?:[ -]?[0-9]){7,17})(?![0-9])/gi;

function accountIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(ACCOUNT)) return { kind: "account", text: found[2] ?? found[0] };
  return null;
}

// ── A PAYMENT LINK ──
/** `upi://` (a UPI app's own payment link), or an address on a payment link's host. */
const UPI_LINK = /upi:\/\/\S*/i;
const ADDRESS = /(?<![A-Za-z0-9.@-])(?:https?:\/\/)?((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})(?:[/:?#][^\s]*)?/g;

function linkIn(text: string): PaymentDetail | null {
  const upi = UPI_LINK.exec(text);
  if (upi !== null) return { kind: "link", text: upi[0] };
  for (const found of text.matchAll(ADDRESS)) {
    if (isPaymentHost(found[1] ?? "")) return { kind: "link", text: found[0] };
  }
  return null;
}

/** Letters other scripts draw as Latin ones (Cyrillic and Greek), read as the Latin letter a visitor would type. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  // Cyrillic small: а е о р с у х і ј ѕ ԁ һ ӏ ԛ ԝ; Latin script g; Greek small: ο ν ι κ ρ υ χ α
  // Cyrillic capital: А В Е К М Н О Р С Т Х У І Ј Ѕ Ԛ Ԝ; Greek capital: Α Β Ε Ζ Η Ι Κ Μ Ν Ο Ρ Τ Υ Χ
  "\u0430": "a", "\u0435": "e", "\u043E": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y", "\u0445": "x",
  "\u0456": "i", "\u0458": "j", "\u0455": "s", "\u0501": "d", "\u04BB": "h", "\u04CF": "l", "\u051B": "q",
  "\u051D": "w", "\u0261": "g", "\u03BF": "o", "\u03BD": "v", "\u03B9": "i", "\u03BA": "k", "\u03C1": "p",
  "\u03C5": "u", "\u03C7": "x", "\u03B1": "a", "\u0410": "A", "\u0412": "B", "\u0415": "E", "\u041A": "K",
  "\u041C": "M", "\u041D": "H", "\u041E": "O", "\u0420": "P", "\u0421": "C", "\u0422": "T", "\u0425": "X",
  "\u0423": "Y", "\u0406": "I", "\u0408": "J", "\u0405": "S", "\u051A": "Q", "\u051C": "W", "\u0391": "A",
  "\u0392": "B", "\u0395": "E", "\u0396": "Z", "\u0397": "H", "\u0399": "I", "\u039A": "K", "\u039C": "M",
  "\u039D": "N", "\u039F": "O", "\u03A1": "P", "\u03A4": "T", "\u03A5": "Y", "\u03A7": "X",
};
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKALIKES).join("")}]`, "gu");

/** A digit of any script as 0 to 9: each script's ten are in a row from its zero. */
function digitOf(d: string): string {
  const at = d.codePointAt(0) ?? 0;
  let zero = at;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return String((at - zero) % 10);
}

/** The words as a visitor reads them, to look for a payment detail in; what was typed is kept as typed. Compatibility forms
 *  folded and accents taken off (a full-width ＠ is @, bold maths letters are letters, ó is o, typed whole or as o and its
 *  accent), what is never drawn taken out (a zero-width space, a soft hyphen, a direction mark), every space a space, any
 *  script's digits 0 to 9, and Cyrillic and Greek letters drawn as Latin ones read as Latin (round one of Q6, H3: one
 *  invisible character got a UPI ID past the check). */
export function readableForPayment(typed: string): string {
  return typed
    .normalize("NFKD")
    .replace(/[\p{Cf}\p{Mn}\p{Me}]/gu, "")
    .replace(/\p{Zs}/gu, " ")
    .replace(/[^\P{Nd}0-9]/gu, digitOf)
    .replace(LOOKALIKE, (c) => LOOKALIKES[c] ?? c);
}

/** The first payment detail in what a business typed, or null. */
export function paymentDetailIn(typed: string): PaymentDetail | null {
  const text = readableForPayment(typed.length > MOST_CHARS ? typed.slice(0, MOST_CHARS) : typed);
  // A link before the UPI ID inside it, and an account number before a card: each is quoted whole, as what it is.
  return linkIn(text) ?? upiIn(text) ?? ibanIn(text) ?? ifscIn(text) ?? accountIn(text) ?? cardIn(text);
}

/** The first payment detail in any of several boxes' words, or null. */
export function paymentDetailInAny(texts: readonly string[]): PaymentDetail | null {
  for (const text of texts) {
    const found = paymentDetailIn(text);
    if (found !== null) return found;
  }
  return null;
}

const KIND_WORDS: Record<PaymentDetailKind, string> = {
  upi: "a UPI ID",
  ifsc: "a bank's IFSC code",
  iban: "a bank account number (IBAN)",
  card: "a card number",
  account: "a bank account number",
  link: "a payment link",
};

export const PAYMENT_DETAILS_WORDS = {
  refused: "Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
  qr: "has a payment QR code in it. Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
} as const;

/** What the business reads under the box: what was found, quoted, and why it cannot stay. */
export function paymentDetailWords(found: PaymentDetail): string {
  const quoted = found.text.length > 40 ? `${found.text.slice(0, 39)}…` : found.text;
  return `“${quoted}” looks like ${KIND_WORDS[found.kind]}. ${PAYMENT_DETAILS_WORDS.refused}`;
}

/** Whether a QR code's words are a payment's: a UPI payment (`upi://pay?pa=…`), a shop's payment QR in EMVCo's form, which
 *  Bharat QR and most countries' bank QRs use (it opens with "000201"), or a payment link. */
export function isPaymentQr(words: string): boolean {
  const text = words.trim();
  if (/^upi:/i.test(text)) return true;
  if (text.startsWith("000201")) return true;
  return linkIn(text) !== null || upiIn(text) !== null;
}
