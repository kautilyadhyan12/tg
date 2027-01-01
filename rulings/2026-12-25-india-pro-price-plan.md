# Rulings · 2026-12-25 · India's own price for KWAZO Pro, and extra photo scans in every country (feature folder 1, a planning terminal)

What was done, and the plan for the job: `handoff/2026-12-25-india-pro-price-plan.md`. No code.

## Pricing, trials and money

- 2026-12-25 · **KWAZO Pro has its own price in India: ₹199 a month and ₹1,499 a year** (Kd: *"in india i think most
  oelle will not be able to afford it , i think for india we need to have lower price"*; shown ₹99 to ₹299 and the
  worst case of ₹199, then *"yes"*). Everywhere else stays $7.99 and $69.99 *(17 more countries have their own price since 2026-12-31, `rulings/2026-12-31-app-store-selling.md`)*. Replaces, for India, "one price in every
  country" (`rulings/2026-12-05-21e-plan.md`, marked there). Shown first: at $7.99 a person in India is charged about
  ₹758; Strava about ₹149 a month, HealthifyMe's Smart plan ₹499 and up, MyFitnessPal Premium about ₹299 to ₹619
  (other sites' figures, read by web search that day: rough).
- 2026-12-25 · **India's KWAZO Pro is the same plan, with the same 15 photo scans a day** (Kd asked to *"reduce the
  scans and other things that cost money"*; shown that all 15 scans every day cost ₹7.52 a month, ₹30 at four times,
  so scans do not decide the profit; he then asked for the worst case *"if we charge 199 rupess with 15 scan a day"*
  and said *"yes"*). Nothing a person gets differs by country.
- 2026-12-25 · **Who pays India's price is the store's own rule** (told: the country of the person's Google or Apple
  account and its payment method, as "the price follows the payment" of 2026-12-09; part of what his *"yes"* was to).
  The server never learns a person's country and never works out this money.
- 2026-12-25 · *(Replaced the same day for India's price: ₹99 there, `rulings/2026-12-25-21l.md`.)* **Extra photo scans are one thing sold in the whole world, India included: 150 scans for $1.99, paid
  once, each store showing $1.99 in its own country's money** (Kd: *"what about we keep $1.99 universal price mmebrs
  buys it through teh stores and also in the app of theri country price is shown equivalent to $1.99"*; then, of the
  terminal's reading that India would keep ₹49: *"no 1.99 universal mean the whole world inclusing india and scans
  should be i think 150"*). Replaces 100 scans for ₹49 (`rulings/2026-12-09-business-prices-plan.md`) and "India
  only" (`rulings/2026-12-15-21i-ii.md`), both marked there. Told once: for a member in India it goes from ₹49 to
  about ₹189, a scan from ₹0.49 to ₹1.26, beside KWAZO Pro at ₹199 a month.
- 2026-12-25 · **A member of any paying business can buy them, in any country** (Kd: *"i think it should also be
  available for outside inida pople who are memebr of a fitness business"*). A member outside India has 7 scans a day
  of their own, one in India 3; both stop at 15 a day with the extra ones, as built.
- 2026-12-25 · **A person on KWAZO Pro is not sold extra scans** (Kd asked for it, was told that Pro's 15 a day is
  already the most anybody may scan in a day, so they could never be used: *"not needed"*).
  `rulings/2026-12-15-21i-i.md`'s "only a member of a business can buy extra scans" stands; a person on the free plan
  is shown KWAZO Pro, as ruled.
- 2026-12-25 · **Money left for us in the worst case, as Kd was shown** (he asked *"even in worst of the worst case
  scenario what will be the profit left for us"*). Everything at once: every scan used every day (31 days, a year of
  366), each at four times the measured $0.000176, tax inside the price (18 % GST in India, 27 % in the highest-tax
  country), the store's fee with 18 % GST on it in India, RevenueCat's 1 %, ₹94.9 a dollar.

  | Sold | Google (15 %) | Apple (30 %) |
  |---|---|---|
  | KWAZO Pro in India, ₹199 a month | ₹100.4 | ₹65.1 |
  | KWAZO Pro in India, ₹1,499 a year | ₹623 | ₹358 |
  | Extra scans in India, about ₹189 | ₹114.7 | ₹81.3 |
  | Extra scans outside India, $1.99 | $1.21 | $0.97 |

  A price lowered, a number of scans raised or a new thing sold through the stores is checked against this first.
- 2026-12-25 · *The terminal's own, Kd's to overrule:*
  - *(Replaced the same day: ₹99, typed by hand, `rulings/2026-12-25-21l.md`.)* The rupee figure for the extra scans is each store's own conversion of $1.99 (about ₹189 at ₹94.9), never typed by
    hand; the stores are read on release day and what they show is written down.
  - The 150 scans are a new product in the stores, `kwazo_scans_150`. `kwazo_scans_100` was never on sale in either
    store; the server goes on knowing it, so that a test purchase already read is never taken for a refund.
  - A member of a business on its free trial is offered the extra scans once the trial's own are used, as a member of
    an Indian business is today.
  - Everything else about extra scans stays as built: used after the day's own, no end date, 15 a day in total, a
    refund taking back what is unused, never offered to somebody whose scans Kd set himself.

## Order of work

- 2026-12-25 · **Recorded and planned here, built in a new terminal** (Kd: *"yes , make the plan now propely proper
  top noth system design"*). ROADMAP Stage 5 21l, one job, in feature folder 1; 21i-iii (release day) proves it on
  Google Play. No second pair of extra passes: 21e-v ran them over paying on 2026-12-25 and round one runs this change
  (the terminal's own).
