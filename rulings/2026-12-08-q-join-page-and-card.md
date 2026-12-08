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

- 2026-12-08 · **M11: bank transfer is switched off on Square's payment page** (Kd: *"ok bank transfer off"*). Found while Kd
  asked why Cash App Pay was off (no reason was ever written; 18k-ii-a chose cards, Apple Pay and Google Pay): Square offers a
  bank transfer by default to a business in the United States that may take one, it takes up to three business days, and the
  app waits 15 minutes for a payment, so a member could be told "Not paid" with the money on its way. Read in Square's
  documentation and the code, not yet tried. He first asked for it to be taken (*"i think it needs to be added if square
  allows as many bysuness uses it"*), then asked *"is bank transfer off a better thing , whta do other softwares do ?"*: told
  that other gym software's bank payments are a bank account saved once and charged every month, which Square's page does
  not give (one payment at a time, by hand, over days), and that staff already record a bank transfer by hand.
- 2026-12-08 · **Automatic monthly payment from a bank account goes on the After launch list** (Kd asked *"why bank transfer
  was not build the monthly recuring one ? does square not support ?"*; told it was set aside on 2026-10-20,
  `rulings/2026-10-20-18d-ii.md`, and that Square's pages say a bank account cannot be saved and charged later). Its plan
  first asks Square whether it allows that for our app.
- 2026-12-08 · **Bank transfer stays in Record payment** (Kd, who first said of it *"off as well"*, then, told it is only how
  staff note a payment the business already has, with no money through the app, and that online transfers are 7 in 100 of
  Canada's payments: *"keep"*).

## How work is done

- 2026-12-08 · **Item 29 is built first, then item 28's three jobs; a new terminal is told only "build the next thing"** (Kd:
  *"we need to build the above thing first and then the 28 a or spmthing three jobs , in new terminal i will just say build
  the next thing"*). The web folder's order: Q1 → Q2 → Q3 → Q4 (it waits for the website's final address; the jobs after it go ahead until then) → Q5 → Q6 → M11 → Q7 → Q8 (after 18f); then 28a → 28b → 28c. This replaces "the order is the terminal's" in
  the lines above and item 28's "the web folder's next work" in `rulings/2026-12-08-28-ready-made-messages.md`. *The
  terminal's own:* M11 sits just before Q7, the job that needs it · 14e-ii (businesses invite members of 16 and 17), an older
  open job of the web folder's, comes after these unless Kd moves it.
