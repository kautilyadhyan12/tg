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
export type PaymentDetailKind = "upi" | "ifsc" | "iban" | "card" | "account" | "link" | "app" | "swift" | "bank_code";

/** One found: its kind and the words as a visitor reads them, to quote back under the box. */
export interface PaymentDetail {
  kind: PaymentDetailKind;
  text: string;
  /** For an app's payment address: the app, as people name it ("Zelle", "Interac e-Transfer"). */
  app?: string;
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

/** PayPal's own pages that take a payment for whoever made them, on paypal.com, a country's part of it or not: a payment
 *  link and its QR code (`/ncp/payment/F3YMU2ZGT49XX`, PayPal's help, read 2026-12-12), a PayPal.Me page, a donate button,
 *  an old payment button, an invoice, and a QR code's own page (\`/qrcodes/…\`: what PayPal's app puts in its QR is unverified,
 *  and a page of PayPal's QR codes is one to pay at). Its other pages only name PayPal. */
const PAYPAL_PAYS = /^\/(?:[a-z]{2}\/)?(?:ncp\/payment|paypalme|donate|cgi-bin\/webscr|invoice\/p|qrcodes)(?:[/?#]|$)/i;

/** Whether an address takes a payment: a payment link's host, or one of PayPal's paying pages. */
export function isPaymentAddress(host: string, rest: string): boolean {
  if (isPaymentHost(host)) return true;
  const lower = host.toLowerCase().replace(/^www\./, "");
  return (lower === "paypal.com" || lower.endsWith(".paypal.com")) && PAYPAL_PAYS.test(rest);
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
 *  "Bank details", "Checking account", "Chequing account"), then 7 to 18 digits (a Canadian account is 7 to 12), spaces or
 *  dashes between groups allowed. "Account" alone is not enough: "your account, call 98765 43210" is a phone number. */
const ACCOUNT =
  /(?<![A-Za-z])(a\/c|acct|acc(?:ount)?\s*(?:no|number|num|#)|bank\s+(?:a\/c|account|details)|routing|(?:checking|chequing|savings)\s+(?:account|a\/c|acct))(?![A-Za-z])[^0-9\n]{0,24}?([0-9](?:[ -]?[0-9]){6,17})(?![0-9])/gi;

function accountIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(ACCOUNT)) return { kind: "account", text: found[2] ?? found[0] };
  return null;
}

// ── A BANK'S OWN NUMBERS: A CANADIAN CHEQUE'S TRANSIT AND INSTITUTION, A US ROUTING NUMBER, A SWIFT CODE ──
/** "Transit 12345", "Institution # 004", "ABA 021000021": the word, then only a sign, then the number. "An institution since
 *  1999" has a word between, and "Right by transit. 12000 square feet" a sentence's end: both are kept. */
const BANK_CODE = /(?<![A-Za-z])(transit|institution|inst\.|aba|rtn)\s*(?:no\.?|number|num|#|code)?\s*[:#-]?\s*([0-9]{3,9})(?![0-9])/gi;

/** A routing number's own check: 3, 7 and 1 times its digits in turn make a whole ten (the ABA's form). */
function abaValid(digits: string): boolean {
  if (digits.length !== 9) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * ([3, 7, 1][i % 3] ?? 0);
  return sum % 10 === 0;
}

function bankCodeIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(BANK_CODE)) {
    const word = (found[1] ?? "").toLowerCase();
    const digits = found[2] ?? "";
    const fits = word === "transit" ? digits.length === 5 : word.startsWith("inst") ? digits.length === 3 : abaValid(digits);
    if (fits) return { kind: "bank_code", text: found[0].trim() };
  }
  return null;
}

/** "SWIFT: CHASUS33", "SWIFT/BIC CHASUS33XXX": a bank's four letters, its country's two, two of its place, three of a branch
 *  or none, in capitals as a code is written (ISO 9362). A code of letters alone is one only where "code" or "BIC" says so,
 *  with its branch's three (eleven in all), or after "SWIFT" and a sign in a box about a bank transfer: in small letters it is
 *  a word ("swift recovery"), and a studio named Swift writes "SWIFT RECOVERY ROOM", "SWIFT - BOOTCAMP" and "SWIFT: STRENGTH":
 *  all are kept. */
const SWIFT = /(?<![A-Za-z])(swift|bic)(\s*\/\s*bic)?(\s*code)?\s*([:#-])?\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)(?![A-Za-z0-9])/gi;

/** Two-letter country codes (ISO 3166-1 and the few older ones banks still meet), as Node's own list names them. */
const COUNTRY_CODES: ReadonlySet<string> = new Set(
  `
  AC AD AE AF AG AI AL AM AN AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BU BV BW
  BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CP CQ CR CS CU CV CW CX CY CZ DD DE DG DJ DK DM DO DY DZ EA EC EE EG EH
  ER ES ET EU EZ FI FJ FK FM FO FR FX GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU HV
  IC ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA
  MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NH NI NL NO NP NR NU NZ OM PA PE
  PF PG PH PK PL PM PN PR PS PT PW PY QA QO RE RH RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SU
  SV SX SY SZ TA TC TD TF TG TH TJ TK TL TM TN TO TP TR TT TV TW TZ UA UG UK UM UN US UY UZ VA VC VD VE VG VI VN VU
  WF WS XA XB XK YD YE YT YU ZA ZM ZR ZW
`
    .trim()
    .split(/\s+/),
);

/** Words of a bank transfer: where one stands, "SWIFT:" and a code of letters with a country in its fifth and sixth is one. */
const BANK_WORDS = /(?<![A-Za-z])(bank|wire|account|a\/c|acct|iban|beneficiary|routing)(?![A-Za-z])/i;

function swiftIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(SWIFT)) {
    const code = found[5] ?? "";
    // Round one's re-check, L6: "BIC DEUTDEFF", and "SWIFT: SBININBB" with a bank word in the box.
    const marked =
      (found[1] ?? "").toLowerCase() === "bic" ||
      found[2] !== undefined ||
      found[3] !== undefined ||
      /[0-9]/.test(code) ||
      code.length === 11 ||
      (found[4] !== undefined && COUNTRY_CODES.has(code.slice(4, 6).toUpperCase()) && BANK_WORDS.test(text));
    if (code === code.toUpperCase() && /^[A-Z]{6}/.test(code) && marked) return { kind: "swift", text: code };
  }
  return null;
}

// ── AN APP'S PAYMENT ADDRESS: ZELLE, INTERAC E-TRANSFER, PAYPAL, VENMO, CASH APP ──
/** Zelle and Interac e-Transfer are sent to an ordinary email or mobile number, PayPal to an email, Venmo to an @username
 *  (5 to 30 letters, digits, - and _: Venmo's help), Cash App to a $Cashtag (at most 20, one a letter: Cash App's help).
 *  So an email, a phone number, an @username or a $Cashtag is one only when the app is named right beside it, with nothing
 *  between but signs and the words people write there ("Zelle: (555) 123-4567", "Send Interac e-Transfer to
 *  payments@ironfit.ca"), or after it with only a sign, "via" or "by" ("payments@ironfit.ca (e-Transfer)"). "We accept Zelle"
 *  names no address, "We take Zelle, so call us on (555) 123-4567" has "call" between, and "Call (555) 123-4567 or pay by
 *  e-Transfer" has "or pay", and "Zelle, email us at info@ironfit.com" a new clause about writing to the business: all are kept,
 *  as is the business's own email elsewhere. */
const APP = String.raw`(zelle|venmo|cash\s?app|paypal|interac(?:\s+e-?\s?transfers?)?|e-?\s?transfers?|etransfers?)`;
const NEAR = String.raw`(?:[\s:;)\[\]=>]|\((?![0-9])|[,-](?!\s*(?:email|e-mail|call|phone|text|contact|mobile|cell|whatsapp|message|questions)(?![A-Za-z]))|(?<![A-Za-z])(?:to|at|is|via|using|with|on|send|sent|pay|payments?|transfers?|e-?transfers?|our|us|me|the|account|id|username|user|handle|email|e-mail|address|number|phone|mobile|cell|can|be|please|accepted|by|name|tag|cashtag)(?![A-Za-z])){0,16}`;
const NEAR_BEFORE = String.raw`(?:[\s:;,()\[\]=>-]|(?<![A-Za-z])(?:via|by|through|using)(?![A-Za-z])){0,8}`;
const ADDRESS_OF_APP = String.raw`((?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}|(?<![0-9])(?:\+?1[\s.-]?)?\(?[2-9][0-9]{2}\)?[\s.-]?[0-9]{3}[\s.-]?[0-9]{4}(?![0-9])|(?<![A-Za-z0-9])@[A-Za-z0-9_-]{5,30}(?![A-Za-z0-9_-])|(?<![A-Za-z0-9])\$(?=[A-Za-z0-9_]{0,19}[A-Za-z])[A-Za-z0-9_]{1,20}(?![A-Za-z0-9_]))`;
const APP_THEN_ADDRESS = new RegExp(`(?<![A-Za-z])${APP}(?![A-Za-z])${NEAR}${ADDRESS_OF_APP}`, "gi");
const ADDRESS_THEN_APP = new RegExp(`${ADDRESS_OF_APP}${NEAR_BEFORE}(?<![A-Za-z])${APP}(?![A-Za-z])`, "gi");

/** The app as people name it. */
function appName(word: string): string {
  const lower = word.toLowerCase().replace(/\s+/g, "");
  if (lower === "zelle") return "Zelle";
  if (lower === "venmo") return "Venmo";
  if (lower === "cashapp") return "Cash App";
  if (lower === "paypal") return "PayPal";
  return "Interac e-Transfer";
}

function appIn(text: string): PaymentDetail | null {
  for (const found of text.matchAll(APP_THEN_ADDRESS)) return { kind: "app", text: found[2] ?? found[0], app: appName(found[1] ?? "") };
  for (const found of text.matchAll(ADDRESS_THEN_APP)) return { kind: "app", text: found[1] ?? found[0], app: appName(found[2] ?? "") };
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
    const host = found[1] ?? "";
    const rest = found[0].slice(found[0].indexOf(host) + host.length);
    if (isPaymentAddress(host, rest)) return { kind: "link", text: found[0] };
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
 *  folded and accents taken off, ® and ™ dropped and every dash a hyphen (a full-width ＠ is @, bold maths letters are letters, ó is o, typed whole or as o and its
 *  accent), what is never drawn taken out (a zero-width space, a soft hyphen, a direction mark), every space a space, any
 *  script's digits 0 to 9, and Cyrillic and Greek letters drawn as Latin ones read as Latin (round one of Q6, H3: one
 *  invisible character got a UPI ID past the check). */
export function readableForPayment(typed: string): string {
  return typed
    // A name's marks ("Zelle®", "Interac® e-Transfer®", "e-Transfer™"; NFKD would make ™ the letters TM) go, and every
    // hyphen and dash is "-" (round one's re-check, H4: the services' own spellings got an address past the check).
    .replace(/[\u00AE\u2120\u2122]/gu, "")
    .replace(/[\u2010-\u2015\u2212]/gu, "-")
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
  return linkIn(text) ?? upiIn(text) ?? appIn(text) ?? ibanIn(text) ?? ifscIn(text) ?? swiftIn(text) ?? bankCodeIn(text) ?? accountIn(text) ?? cardIn(text);
}

/** The first payment detail in any of several boxes' words, or null. */
export function paymentDetailInAny(texts: readonly string[]): PaymentDetail | null {
  for (const text of texts) {
    const found = paymentDetailIn(text);
    if (found !== null) return found;
  }
  return null;
}

const KIND_WORDS: Record<Exclude<PaymentDetailKind, "app">, string> = {
  upi: "a UPI ID",
  ifsc: "a bank's IFSC code",
  iban: "a bank account number (IBAN)",
  card: "a card number",
  account: "a bank account number",
  link: "a payment link",
  swift: "a bank's SWIFT code",
  bank_code: "a bank's transit, institution or routing number",
};

export const PAYMENT_DETAILS_WORDS = {
  refused: "Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
  qr: "has a payment QR code in it. Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
} as const;

/** What the business reads under the box: what was found, quoted, and why it cannot stay. */
export function paymentDetailWords(found: PaymentDetail): string {
  const quoted = found.text.length > 40 ? `${found.text.slice(0, 39)}…` : found.text;
  const what = found.kind === "app" ? `where to send money by ${found.app ?? "a payment app"}` : KIND_WORDS[found.kind];
  return `“${quoted}” looks like ${what}. ${PAYMENT_DETAILS_WORDS.refused}`;
}

/** Whether a QR code's words are a payment's: a UPI payment (`upi://pay?pa=…`), a shop's payment QR in EMVCo's form, which
 *  Bharat QR and most countries' bank QRs use (it opens with "000201"), a payment link, a Zelle QR code (it opens zellepay.com:
 *  Zelle's help, read 2026-12-12), or an app's payment address. */
export function isPaymentQr(words: string): boolean {
  const text = words.trim();
  if (/^upi:/i.test(text)) return true;
  if (text.startsWith("000201")) return true;
  if (/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:zellepay|zelle)\.com(?:[/?#]|$)/i.test(text)) return true;
  return linkIn(text) !== null || upiIn(text) !== null || appIn(text) !== null;
}
