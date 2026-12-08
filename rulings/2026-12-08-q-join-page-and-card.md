# Rulings · 2026-12-08 · item 29, a page people join from, and its card: the plan (the web folder)

What was done: `handoff/2026-12-08-q-join-page-and-card.md`. The design: spec Part 3 §16.11.

## Product direction

- 2026-12-08 · **Each business gets an attractive card with a QR, and the page it opens is where people join** (Kd: *"what if
  each business gets a card (these card needs to be designed attractively which they can print out) they can put these cards
  in ther social media or sites or prints out and places physically, cards will contain a qr code and when people scans the qr
  they are directed to a page describing that business what they offer,memebrships facilities etc all the information and easy
  sign up option"*; and of the page: *"has to be very attarctive , also will have many custom template the business can choose
  which to use) business will only fill the thing details"*). He left the engineering and the improvements to the terminal
  (*"whetehr it can be made better , that is for you to decide"*), read the whole plan as a story, and said: *"yes plan is
  correct"*, then *"go make proepr plan and engineering"*.
- 2026-12-08 · **Both ways to pay, the business choosing for each membership; Pay at the front desk built first** (Kd could
  not decide and asked for *"the way which is more convient and easy for both business and cutomers"*; told both, as gym
  software does, the front desk first because it works for every business in every country: *"yes plan is correct"*).
- 2026-12-08 · **Pay online is more than cards** (Kd: *"some people may use instant payment methods or apple pay or other kind
  of pay ment ... only supporting card is insuffucuent also any way it will be done by square , as for india i think moust
  people will use upi"*). Square's own page: cards, Apple Pay and Google Pay as today, Cash App Pay added for the United
  States; UPI in India through Razorpay once 18f is built. The button reads "Pay online".
- 2026-12-08 · **This card may be posted on social media.** RULINGS 2026-09-13's "never shared on social media" was about the
  invite card's join code; this card's QR opens a public page and lets nobody in. That older card, for members, with a QR for
  each app store, stays a card of its own.
- 2026-12-08 · *The terminal's own, Kd's to overrule:* nobody becomes a member by scanning or by sending a form, only when
  staff add them or Square says paid, which is why this is not join codes again (RULINGS 2026-09-21) · the page already
  built (20c-iv) is added to, never built a second time · four looks to begin with and a fixed list of colours that all read
  clearly, more looks later · the looks are shown to Kd as pictures before they are built · one QR on this card · the card
  waits for the website's final address, and a business's page address never changes · an email is proved by a code before
  anybody pays online · Afterpay stays off · the jobs' order (ROADMAP item 29).

## Money

- 2026-12-08 · **M11: a bank transfer on Square's payment page is taken properly, not switched off** (Kd, to the terminal's
  recommendation to switch it off: *"i think it needs to be added if square allows as many bysuness uses it"*). Found while Kd
  asked why Cash App Pay was off (no reason was ever written; 18k-ii-a chose cards, Apple Pay and Google Pay): Square offers a
  bank transfer by default to a business in the United States that may take one, it takes up to three business days, and the
  app waits 15 minutes for a payment, so a member could be told "Not paid" with the money on its way. Read in Square's
  documentation and the code, not yet tried. The bill reads "Payment on its way" until Square says paid or failed.
- 2026-12-08 · *The terminal's own, Kd's to overrule:* somebody joining online who pays by bank transfer is a member when the
  money arrives, and the page says so before they choose · if M11 is not built before the first real member pays in the app,
  bank transfer is switched off until it is.
