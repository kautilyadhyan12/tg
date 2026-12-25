# Rulings · 2026-12-25 · tax numbers on receipts, Send on WhatsApp, staff hours and pay: the plan (feature folder 1, a planning terminal)

What was done, and the plan for the jobs: `handoff/2026-12-25-web-jobs-plan.md`. The design: spec Part 3 §14.9, §16.12 and §19. No code.

## Gyms and the console

- 2026-12-25 · **Three things are added to the console, and none may add a bill** (Kd, after a video of somebody
  else's gym software and a list he wrote: *"GST billing - GST-compliant invoices for india ,biometric compatibility
  or support arrangements,(global) - Automatic WhatsApp reminders(global) - Staff and trainer management(global) -
  salaries(global) Staff timesheets(global) i think we should add them what is your recommendation however we need
  to see if it going to add expenses for adding those thing then we need to reconsider"*). Shown what is built
  already and what each would cost, he kept three: *"GST invoices for india ... WhatsApp reminders your way of free
  is i agree ... Staff and trainer management Salaries and timesheets"*, then *"just tell me the jobs that we need
  to build now"*. They are ROADMAP Stage 2 items 30, 31 and 32. None uses an outside service or adds a monthly cost.
- 2026-12-25 · **WhatsApp the free way** (Kd: *"WhatsApp reminders your way of free is i agree"*). Staff press a
  button, WhatsApp opens on their own phone or computer with the words written, and staff press Send. The app sends
  nothing outside it, so RULINGS 2026-09-22 stands and is marked there. WhatsApp sent by the app itself, which Meta
  charges for by the message, is kept under After launch.
- 2026-12-25 · **Staff pay and staff hours are before launch.** Staff pay was After launch since RULINGS 2026-10-08
  (marked there); staff hours are new. The app works out what each person is owed and never sends the money or works
  out tax, as told that day.
- 2026-12-25 · **The plan is researched and follows what real software does** (Kd: *"make proper plan for this web
  jobs and will be donen by the web folder in the other laptop also while making plan for theeses jobs do proper
  reesearch and plan accurately properly with industry standrd and what is practised in actual world so it is
  convient for the businesses"*). What was read, and what was not, is at the end of each spec section.
- 2026-12-25 · **For the United States nothing is added to a receipt** (Kd: *"what about usa ?"*, then *"what other
  manhement apps do for usa , just sameas kwazo ?"*). Told: there is no national sales tax or tax number; New York,
  Texas, Florida and California ask for the tax as its own line, which a receipt already has; PushPress, Mindbody,
  Gymdesk, Glofox and Wodify do as KWAZO does, the business typing its own rates. The tax number box is optional there.
- 2026-12-25 · **Not taken now, as told to Kd:** door machines stay After launch (RULINGS 2026-09-17) · the video's
  AI that talks to leads is not built (2026-12-08: ready-made messages, not AI).
- 2026-12-25 · *The terminal's own, Kd's to overrule:*
  - A receipt keeps the tax numbers and the name it had on the day it was taken; a number saved later is not put on
    an earlier receipt.
  - India's document names come from one pick (Registered, Composition scheme, Not registered): Tax invoice, Bill of
    supply, Receipt, and Credit note for a refund of a tax invoice. The app suggests no rate and no HSN or SAC code.
  - Only India's GSTIN is judged by its shape; other countries' numbers are kept as typed.
  - A buyer's tax number is a company's only; a person's own identity number is refused (spec §11.2).
  - WhatsApp's words are the ones the app already has for that occasion, unchanged. The page says "WhatsApp opened",
    never "Sent".
  - Who sees pay: the owner and co-owners; a manager only with the owner's tick, one tick for hours and one for pay;
    every staff member their own.
  - A missed clock-out is asked about and never guessed.
  - The rates are a monthly salary, an hour, a class, a person who came and a personal training session. A late
    cancel or a no-show that took a session from the member is paid while the owner's switch is on, as it starts.
  - Mark as paid locks that person's period; the owner can undo it.
  - Kept for later, when a business asks: clocking in by a pass at the front desk · leave and half-day marks · a
    trainer's pay as a share of a session's price · rates in steps.
  - Offered from the video and not ruled, kept under After launch: one page that compares an owner's locations ·
    an offer to people whose membership ended long ago.

## How work is done

- 2026-12-25 · **The web folders on the second laptop build it** (Kd: *"will be donen by the web folder in the other
  laptop"*). *The terminal's own, Kd's to overrule:* the web folder, which keeps payments, takes item 30 next after
  the job it has open; the second web folder, which keeps messages, takes item 31 next after the job it has open,
  then item 32. The member's receipt in the phone app (30c) is feature folder 1's, as Stage 5 item 16e.
- 2026-12-25 · **The plan was written into the records and sent to GitHub on his word** (asked *"Shall I write the
  plan into the roadmap and spec files and send it to GitHub?"*: *"yes"*).
