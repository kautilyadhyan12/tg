// Payment details on a business's website (Q6; Kd, 2026-12-12). The worst thing this rule can do is let a fake business's
// UPI ID or account number reach visitors, or refuse a real business's ordinary words. Both lists come from outside this
// code: payment details as their own owners print them, and real gyms' own websites' words.
import { describe, expect, it } from "vitest";
import { isPaymentQr, paymentDetailIn, paymentDetailInAny, paymentDetailWords } from "../src/paymentDetails.js";

/** Refused, with what each is. */
const REFUSED: [string, string, string][] = [
  // Razorpay's test cards (razorpay.com/docs/payments/payments/test-card-details/, read 2026-12-12), as printed.
  ["Visa debit", "Pay by card 4100 2800 0000 1007 at the desk", "card"],
  ["Mastercard business", "5555 5100 0008 1006", "card"],
  ["Mastercard prepaid", "Card: 5180 2872 0009 1001", "card"],
  ["RuPay", "RuPay 6527 6589 0000 1005", "card"],
  ["Diners, 4-6-4", "3608 280009 1007", "card"],
  ["Amex, 4-6-5", "3402 560004 01007", "card"],
  ["Visa international", "4012 8888 8888 1881", "card"],
  ["Visa subscription", "4718-6091-0820-4366", "card"],
  ["a card with no spaces", "Send to 4100280000001007 today", "card"],
  // UPI IDs with the handles NPCI's list of apps and the apps' own help print (okaxis, ybl, paytm, oksbi, ibl, okhdfcbank,
  // apl, upi, kotak, icici, axl, sbi); the names are a business's.
  ["Google Pay, Axis", "Pay on GPay: ironfit@okaxis", "upi"],
  ["PhonePe, a phone number's", "9876543210@ybl", "upi"],
  ["Paytm", "Fees to fitzone@paytm before the 5th", "upi"],
  ["Google Pay, SBI, with a dot", "gym.owner@oksbi", "upi"],
  ["PhonePe, ICICI, with a hyphen", "yoga-studio@ibl.", "upi"],
  ["in capitals", "IRONFIT@OKHDFCBANK", "upi"],
  ["Amazon Pay", "studio@apl", "upi"],
  ["BHIM", "power.house@upi", "upi"],
  ["Kotak", "ironfit@kotak", "upi"],
  ["iMobile", "ironfit@icici", "upi"],
  ["PhonePe, Axis", "Send ₹1,200 to ironfit@axl and show the screenshot", "upi"],
  ["SBI", "ironfit@sbi", "upi"],
  ["a handle not on the list, with UPI named", "UPI ID: ironfit@newbank", "upi"],
  ["a handle not on the list, with PhonePe named", "Pay on PhonePe to ironfit@slicebank", "upi"],
  ["a phone number at a handle not on the list", "9123456789@anybank", "upi"],
  // A UPI app's own payment link, and payment links' hosts.
  ["a UPI link", "upi://pay?pa=ironfit@okaxis&pn=Iron%20Fit&am=1200", "link"],
  ["Razorpay link", "Pay online: rzp.io/l/ironfit", "link"],
  ["Razorpay.me", "https://razorpay.me/@ironfit", "link"],
  ["PayPal.me", "paypal.me/ironfitgym", "link"],
  ["Cash App", "cash.app/$ironfit", "link"],
  ["Stripe", "https://buy.stripe.com/test_00g5kW", "link"],
  ["Instamojo", "www.instamojo.com/@ironfit", "link"],
  // IBANs: Wikipedia's "International Bank Account Number" examples, as printed.
  ["Ireland, in groups", "IE64 IRCE 9205 0112 3456 78", "iban"],
  ["Ireland, run together", "IBAN IE64IRCE92050112345678", "iban"],
  ["Burundi, groups of five", "BI13 20001 10001 00001234567 89", "iban"],
  ["the UK example", "GB82 WEST 1234 5698 7654 32 for transfers", "iban"],
  // An IFSC code in RBI's form (four letters, a zero, six), and the account numbers written beside one.
  ["IFSC", "IFSC: SBIN0000691", "ifsc"],
  ["IFSC in small letters", "ifsc hdfc0001234", "ifsc"],
  ["A/c No", "A/c No: 50100123456789", "account"],
  ["Account number", "Account Number - 1234 5678 9012", "account"],
  ["Acct #", "Acct # 001234567890", "account"],
  ["Bank details", "Bank details: 123456789012, Iron Fit Gym", "account"],
  ["Routing number", "Routing number 021000021", "account"],
  // Drawn the same, typed otherwise (round one of Q6, H3): a character the page never draws, a space that is not a space,
  // another script's digits or letters, full-width and bold forms. Text pasted from WhatsApp or a document carries the spaces.
  ["a zero-width space in a UPI ID", "Pay 9876543210@\u200Bybl", "upi"],
  ["a full-width @", "Pay 9876543210\uFF20ybl", "upi"],
  ["a soft hyphen in a handle", "Pay gym.owner@ok\u00ADaxis", "upi"],
  ["a word joiner in a UPI ID", "UPI: 9876543210\u2060@ybl", "upi"],
  ["a direction mark in an IFSC", "IFSC: SBIN\u200E0001234", "ifsc"],
  ["a zero-width space in an IFSC", "IFSC: SBIN\u200B0001234", "ifsc"],
  ["thin spaces in a card number", "Card 4111\u20091111\u20091111\u20091111", "card"],
  ["no-break spaces in an account number", "A/c No: 1234\u00A05678\u00A09012", "account"],
  ["narrow no-break spaces in an account number", "Account Number 1234\u202F5678\u202F9012", "account"],
  ["Devanagari digits in a UPI ID", "UPI \u096F\u096E\u096D\u096C\u096B\u096A\u0969\u0968\u0967\u0966@ybl", "upi"],
  ["a Cyrillic у in a handle", "Pay 9876543210@\u0443bl", "upi"],
  ["a Greek ο in a handle", "Pay gym@\u03BFksbi", "upi"],
  ["digits struck through", "Pay 9\u03368\u03367\u03366543210@ybl", "upi"],
  ["an accent typed over a handle's letter", "Pay gym@o\u0301kaxis", "upi"],
  ["an accented letter in a handle", "Pay gym@\u00F3kaxis", "upi"],
  ["bold maths digits and letters", "\u{1D7D7}\u{1D7D6}\u{1D7D5}\u{1D7D4}\u{1D7D3}\u{1D7D2}\u{1D7D1}\u{1D7D0}\u{1D7CF}\u{1D7CE}@\u{1D432}\u{1D41B}\u{1D425}", "upi"],
  // The US and Canada (Kd, 2026-12-12: "will it also work with us canda"). Zelle is sent to a mobile number or an email
  // (Zelle's help); Canadian studios take membership by Interac e-Transfer to the business's email (ActivityMessenger,
  // Interac's help); a Venmo username is 5 to 30 letters, digits, - and _ (Venmo's help); a $Cashtag holds a letter and is at
  // most 20 (Cash App's help); a PayPal payment link is paypal.com/ncp/payment/… (PayPal's help, its own example).
  ["Zelle to a phone number", "Zelle: (555) 123-4567", "app"],
  ["Zelle to an email", "Pay with Zelle to payments@ironfitgym.com", "app"],
  ["Zelle, number with its country code", "Send Zelle payments to +1 555-123-4567", "app"],
  ["Interac e-Transfer to an email", "Send Interac e-Transfer to payments@ironfit.ca", "app"],
  ["an e-Transfer address, the app named after", "Monthly dues: payments@ironfit.ca (e-Transfer, autodeposit on)", "app"],
  ["e-transfers in small letters", "etransfers can be sent to info@ironfit.ca", "app"],
  ["a PayPal email", "PayPal: payments@ironfitgym.com", "app"],
  ["a Venmo username", "Venmo @IronFit-Gym", "app"],
  ["a Cash App $Cashtag", "Cash App: $IronFitGym", "app"],
  ["a Cash App $Cashtag, written as one word", "CashApp $IronFit_2024", "app"],
  ["PayPal's own payment link", "https://www.paypal.com/ncp/payment/F3YMU2ZGT49XX?locale.x=jp_JP", "link"],
  ["a PayPal.Me page on paypal.com", "paypal.com/paypalme/IronFitGym", "link"],
  ["a PayPal donate button", "https://www.paypal.com/donate/?hosted_button_id=ABCDEF123", "link"],
  ["a Canadian cheque's transit number", "Transit 12345, Institution 004, Account # 1234567", "bank_code"],
  ["an institution number alone", "Institution #: 004", "bank_code"],
  ["an ABA routing number", "ABA 021000021", "bank_code"],
  ["a Canadian account number", "Account # 1234567", "account"],
  ["a US checking account", "Checking account 123456789", "account"],
  ["a chequing account", "Chequing account: 5012345", "account"],
  ["a SWIFT code", "Wire: SWIFT CHASUS33", "swift"],
  ["a SWIFT/BIC code with a branch", "SWIFT/BIC: BOFAUS3NXXX", "swift"],
  ["a SWIFT code, no digit, after a colon", "SWIFT code: HDFCINBB", "swift"],
  ["a SWIFT code with its branch, letters alone", "SWIFT HDFCINBBXXX", "swift"],
  // Round one's re-check, L6: "BIC" first, and State Bank of India's own code after "SWIFT:" where the box is about a transfer.
  ["a BIC first", "BIC DEUTDEFF", "swift"],
  ["SWIFT: and letters, for a wire", "For wires: SWIFT: SBININBB, beneficiary Iron Fit Gym", "swift"],
  // The services' own spellings, as a bank's or Interac's page writes them (round one's re-check, H4).
  ["Zelle® then an email", "Zelle® payments@ironfit.com", "app"],
  ["Zelle® to a phone number", "Zelle® to (555) 123-4567", "app"],
  ["Interac® e-Transfer®", "Send Interac® e-Transfer® to payments@ironfit.ca", "app"],
  ["a non-breaking hyphen in e-Transfer", "Interac e\u2011Transfer: payments@ironfit.ca", "app"],
  ["e-Transfer™", "e-Transfer™ payments@ironfit.ca", "app"],
  ["an en dash before the address", "Zelle \u2013 payments@ironfit.com", "app"],
  ["a page of PayPal's QR codes", "https://www.paypal.com/qrcodes/p2pqrc/ABCDEF123", "link"],
];

/** Kept: real gyms' own websites' words, copied 2026-12-12, and what a business writes about how it is paid. */
const KEPT: [string, string][] = [
  // cult.fit and cult.fit/sku/elite
  ["cult.fit's price", "₹1,198/mo*"],
  ["cult.fit's price with a space", "₹ 7,344 (₹7,344/mo*)"],
  ["cult.fit's offer", "Exclusive Welcome Offer: Extra ₹500 OFF Applied"],
  ["cult.fit's percentage", "15% OFF* on cult activewear"],
  ["cult.fit's programme", "6-week in-center weight loss program"],
  ["cult.fit's pause", "30 days of membership pause"],
  ["cult.fit's phone, as its link writes it", "Call us on +919240270668"],
  // goldsgym.in, its membership and contact pages
  ["Gold's Gym's price", "Gold’s Gym Faridabad Sector 31 ₹25,000"],
  ["Gold's Gym's biggest price", "Gold’s Gym Pune Chakan ₹100,000"],
  ["Gold's Gym's email", "Email: customer.care@goldsgym.in"],
  ["Gold's Gym's reply time", "RESPOND WITHIN 24 HOURS ON WEEKDAYS AND 48 HOURS ON WEEKENDS"],
  // anytimefitness.com/en-in
  ["Anytime Fitness's hours", "Open 24 hours"],
  ["Anytime Fitness's gyms", "Access to 6,000+ gyms"],
  ["Anytime Fitness's Instagram", "https://www.instagram.com/anytimefitnesssin/"],
  // How a business says it is paid, which is not a payment detail.
  ["the ways it is paid", "We accept UPI, cards and cash at the front desk."],
  ["the apps it takes", "Pay with Google Pay, PhonePe or Paytm at reception."],
  // The terminal's own: words shaped like one of the above that are not.
  ["an Indian mobile with spaces", "Call 98765 43210 to book"],
  ["two phones", "98765 43210 / 91234 56789"],
  ["a US phone", "+1 (416) 555-0199"],
  ["a phone with its country's code and no spaces", "WhatsApp +919876543210"],
  ["a programme with an @", "Try our Yoga@Home classes"],
  ["an Instagram name", "Follow us @ironfit.gym"],
  ["an email at a bank's name", "Write to ironfit@kotak.com"],
  ["an email ending a sentence", "Mail info@ironfit.in."],
  ["your account", "Your account: call 98765 43210 to change it"],
  ["a date and a time", "Open 2026-12-31 from 6:00 to 22:00"],
  ["a word with a zero", "Studio0Plus"],
  ["a gym's own website", "www.ironfitgym.in/pricing"],
  ["Hindi, with its own marks", "हमारे जिम में आपका स्वागत है। सुबह 6 बजे से रात 10 बजे तक।"],
  ["Hindi digits for the hours", "सुबह ६ बजे से रात १० बजे तक"],
  ["Russian hours", "Открыто с 6 до 22"],
  ["a no-break space in a price", "₹1,198\u00A0/ month"],
  // How a US or Canadian business says how it is paid, and its own contact details, near a payment app's name.
  ["the apps it takes, named", "We accept Visa, Mastercard, Amex, Apple Pay, Zelle and Venmo."],
  ["a phone number after a word that is not about paying", "We take Zelle, so call us on (555) 123-4567 to book."],
  ["a phone number, then an app in another sentence", "Questions? Text (555) 123-4567. Venmo accepted."],
  ["a phone number, then how to pay", "Call (555) 123-4567 or pay by e-Transfer at the front desk."],
  ["the business's email, then the apps", "Email info@ironfitgym.com or call (555) 123-4567. We take PayPal and e-Transfer."],
  ["an Instagram name", "Follow us on Instagram @ironfitgym for class updates"],
  ["prices in dollars", "Memberships from $49/month, or CAD $59 in Canada"],
  ["an institution in its words", "A Toronto fitness institution since 1999."],
  ["transit in its words", "Steps from the transit station, open 5 am to 11 pm."],
  ["swift in its words", "Swift recovery sessions after every class."],
  ["SWIFT in a heading", "SWIFT RECOVERY ROOM"],
  ["Interac at the desk", "Interac and debit accepted at the front desk."],
  ["PayPal's home page", "We take PayPal (www.paypal.com/us/home)."],
  // A new clause about writing or calling the business (round one's re-check, L4 and L5).
  ["the apps, then the email for questions", "We accept Zelle, Venmo and PayPal, email us at info@ironfit.com with questions"],
  ["an app, then the phone for details", "We accept Zelle - phone (555) 123-4567 for details"],
  ["the phone for questions about the apps", "Call (555) 123-4567 for PayPal or Venmo questions"],
  ["a studio named Swift: a class", "SWIFT - BOOTCAMP every Saturday"],
  ["a studio named Swift: a heading", "SWIFT: STRENGTH CLASSES"],
  ["a studio named Swift, with no transfer in its words", "SWIFT: STRENGTH CLASSES. Book a free trial."],
  ["transit, then a sentence", "Right by transit. 12000 square feet of training space."],
];

describe("payment details on a business's website", () => {
  it.each(REFUSED)("refuses %s", (_name, text, kind) => {
    const found = paymentDetailIn(text);
    expect(found?.kind).toBe(kind);
  });

  it.each(KEPT)("keeps %s", (_name, text) => {
    expect(paymentDetailIn(text)).toBeNull();
  });

  it("finds one in the second of several boxes", () => {
    expect(paymentDetailInAny(["Iron Fit", "Pay to ironfit@ybl"])?.kind).toBe("upi");
    expect(paymentDetailInAny(["Iron Fit", "Open 24 hours"])).toBeNull();
  });

  it("quotes a phone number whole, its bracket and all", () => {
    expect(paymentDetailIn("Zelle: (555) 123-4567")?.text).toBe("(555) 123-4567");
    expect(paymentDetailIn("Zelle® to (555) 123-4567")?.text).toBe("(555) 123-4567");
  });

  it("quotes what it found, and says why, in the box's own words", () => {
    expect(paymentDetailWords({ kind: "upi", text: "ironfit@okaxis" })).toBe(
      "“ironfit@okaxis” looks like a UPI ID. Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
    );
    const long = paymentDetailWords({ kind: "link", text: `upi://pay?pa=${"a".repeat(80)}` });
    expect(long.startsWith("“upi://pay?pa=")).toBe(true);
    expect(long).toContain("…” looks like a payment link.");
    expect(paymentDetailWords({ kind: "app", text: "(555) 123-4567", app: "Zelle" })).toBe(
      "“(555) 123-4567” looks like where to send money by Zelle. Payment details can't go on your website. Members pay at your front desk or through KWAZO.",
    );
  });

  it("reads a long box only as far as a website's longest words, and never slowly", () => {
    const started = process.hrtime.bigint();
    const text = `${"12 ".repeat(600)}${"a@".repeat(600)}`;
    expect(paymentDetailIn(text)).toBeNull();
    // A long run that every address pattern could start inside (the US and Canada's, 2026-12-12: 9 ms each until each starts
    // only where a word does).
    for (const run of ["a".repeat(2000), "5".repeat(2000), "a.".repeat(1000), "Zelle to ".repeat(222)]) expect(paymentDetailIn(run)).toBeNull();
    expect(Number(process.hrtime.bigint() - started) / 1e6).toBeLessThan(200);
  });
});

describe("a payment QR code in a photo", () => {
  it.each([
    ["a UPI QR", "upi://pay?pa=ironfit@okaxis&pn=Iron%20Fit&cu=INR"],
    ["a UPI QR in capitals", "UPI://PAY?PA=IRONFIT@YBL"],
    // EMVCo's merchant QR (Bharat QR among them) opens with its payload format indicator, "00" "02" "01".
    ["a Bharat QR", "00020101021226850014A0000005240101ironfit@okaxis5204799953033565802IN5907IronFit6009Guwahati6304ABCD"],
    ["a payment link", "https://rzp.io/l/ironfit"],
    ["a UPI ID alone", "ironfit@okaxis"],
    // The US: PayPal's QR opens its payment link's page (PayPal's help); a Zelle QR opens zellepay.com (Zelle's help).
    ["a PayPal payment link's QR", "https://www.paypal.com/ncp/payment/F3YMU2ZGT49XX"],
    ["a Zelle QR", "https://enroll.zellepay.com/qr-codes?data=eyJuYW1lIjoiSXJvbiJ9"],
    ["a Venmo QR", "https://venmo.com/u/IronFit-Gym"],
    ["a Cash App QR", "https://cash.app/$IronFitGym"],
  ])("refuses %s", (_name, words) => {
    expect(isPaymentQr(words)).toBe(true);
  });

  it.each([
    ["the gym's website", "https://www.ironfitgym.in/"],
    ["its Instagram", "https://www.instagram.com/anytimefitnesssin/"],
    ["Wi-Fi details", "WIFI:S:IronFit Guest;T:WPA;P:welcome123;;"],
    ["a phone number", "tel:+919240270668"],
    ["a US phone number", "tel:+15551234567"],
    ["PayPal's home page", "https://www.paypal.com/us/home"],
  ])("keeps %s", (_name, words) => {
    expect(isPaymentQr(words)).toBe(false);
  });
});
