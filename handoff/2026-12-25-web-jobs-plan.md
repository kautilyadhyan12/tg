# Handoff · 2026-12-25 · tax numbers on receipts, Send on WhatsApp, staff hours and pay: the plan for their jobs (feature folder 1; a planning terminal; branch `web-jobs-plan`)

Kd's decisions: `rulings/2026-12-25-web-jobs-plan.md`. No code, no test, no package. Planned on Fable 5.2 (Kd's setting).

- **Why:** Kd sent a video of somebody else's gym software and a list of what he thought KWAZO lacked (GST invoices, door machines, automatic WhatsApp, staff management, salaries, timesheets), asking what to add and whether any of it adds a cost. Most of the video is built already (Leads and their follow-ups, the automatic messages, At risk, Reports). Three things were not, and cost nothing to add.
- **Done:** the rulings file; spec Part 3 §14.9 (tax numbers), §16.12 (Send on WhatsApp) and §19 (staff hours and pay), each ending with what was read and what was NOT; ROADMAP's Stage 2 items 30, 31 and 32, Stage 5 item 16e, the web folders' line in Stage 2's header and two lines of After launch; RULINGS 2026-09-22 and 2026-10-08 marked in place.
- **Read that day, in the code** (not run): a receipt holds the business's name and address only (`packages/shared/src/receipts.ts`); one count numbers payments, sales and refunds (spec §14.3, 18g-i); the app suggests a tax's name for a country and never a rate (`packages/shared/src/register.ts`); a business's website already builds WhatsApp's link (`packages/shared/src/gymPage.ts`); the nine automatic messages start switched on and go to the app's inbox only (`packages/shared/src/gymMessages.ts`); a lead's follow-ups by the app start switched off (`apps/api/src/db/schema/leads.ts`); roles are owner, manager and trainer (`packages/shared/src/orgs.ts`).
- **Read that day, on the web:** every source is named at the end of its spec section. The numbers there are other people's (Meta's prices from two third-party pages, India's 5% rate from tax sites): none was measured here.
- **Not verified, and owed by the job that needs it:** the Indian government's own notice of the 5% rate · Rule 53 for a credit note · whether an Indian business's refunds need a number series of their own (§14.9's open question, for 30a's plan) · how many digits of an HSN code a small business prints · Quebec's QST number on a receipt · the United States beyond four States · Australia's, the United Kingdom's, Europe's and Japan's own tax pages · whether Mindbody pays staff for a no-show (32b's switch) · Zen Planner's and Wodify's pay pages.
- **Next:** the web folder takes 30a after the job it has open; the second web folder takes 31a after the job it has open, then 31b, 31c and item 32. Feature folder 1 builds Stage 5 item 16e once 30a has merged.
- **Open, not this plan's:** offered from the video and not ruled (the rulings file's last lines): one page that compares an owner's locations, and an offer to people whose membership ended long ago.

## The plan

Each job's design is its spec section; below is only what a builder must not miss. Every job but 31b is **Risky** and planned for **Opus xhigh**; 31b is Ordinary, Opus high. None needs a new package or an outside account.

### 30a · The business's tax numbers, and India's tax invoice (the web folder)

- **Seen:** in Settings, beside the business's address, Tax numbers. An Indian business picks GSTIN and types it; its receipts from that day read "Tax invoice" with the GSTIN, "Place of supply: Assam (18)" and each line's HSN or SAC code where one was typed. A Canadian business picks GST/HST number. A business in the United States need type nothing.
- **Worst thing:** a receipt with a wrong tax number, or another business's. First test: a stranger cannot read or change a business's tax numbers, and a receipt never shows another business's.
- **Must not miss:** a receipt keeps the numbers and the name of its own day · the GSTIN's rule is tested against real published numbers and wrong ones, from outside the code · §14.9's open question about refunds' numbers is answered in the plan, before code · the phone app reads the same shared shape, so the new fields default to nothing and an older build of the app still reads a receipt.

### 30b · A buyer's company tax number, and tax for the accountant (the web folder)

- **Seen:** on a person's page, "Their company's tax number"; their receipts print it as the buyer's.
- **Worst thing:** a person's own government identity number kept in the app. First test: real shapes of personal numbers from several countries are refused with a sentence, and so are shapes the list has never met.
- **Must not miss:** read what Reports and the payments download already show before adding a tax summary · the privacy policy's words in the same pull request.

### Stage 5 item 16e · The member's receipt in the phone app (feature folder 1)

- **Seen:** the receipt in My membership reads as the desk's does: its name, the tax numbers, the place of supply, the codes. Walked on the phone in the four shapes.

### 31a · The link's one rule, and Send on WhatsApp on a person's page (the second web folder)

- **Seen:** on Ravi's page, Send on WhatsApp beside his phone; a box lists "Membership ends on 2 Jan" with its words; a press opens WhatsApp with them typed; the page then says "WhatsApp opened · 25 Dec · Maya".
- **Worst thing:** WhatsApp opens on the wrong person's number, or with the wrong day or amount. First test: the rule's table, with numbers as real exports hold them (with and without a country code, spaces, brackets, a leading zero) and words that hold "&", "#", "+" and a new line.
- **Must not miss:** the words are §16.10's, unchanged · which occasions show is read from the rules that already decide them · the page never says "Sent".

### 31b · The same button on every list where somebody is due (the second web folder)

- **Seen:** the button on Overview's cards, Members' rows, At risk and Leads. One press a person, and the list says WhatsApp opens one chat at a time.
- **Must not miss:** the plan lists every such place from the code first · the walk fills each list to its biggest size.

### 32a · Staff hours (the second web folder)

- **Seen:** Arjun presses Clock in and Clock out; Hours and pay shows each person's hours by day and week; a missed clock-out is asked about the next time he opens the console; a manager the owner ticked corrects an entry with a reason.
- **Worst thing:** somebody reads or changes another person's hours. First test: a trainer, a manager without the tick and a stranger each get 403 or 404 on every route.
- **Must not miss:** the week's first day and the day a shift belongs to are the business's time zone's · every change is in Staff activity · the privacy policy.

### 32b · Staff pay: the rates and the sum (the second web folder)

- **Seen:** the owner gives Arjun ₹15,000 a month and ₹200 a personal training session; the Pay page reads "₹15,000 + 20 sessions × ₹200 = ₹19,000", and the sessions line opens those 20 sessions.
- **Worst thing:** somebody reads another person's pay, or a sum is wrong. First test: the stranger test above on every route; then a table test of the sum over every kind of rate, every period and month length, a cancelled class, a no-show and an open clock-in.
- **Must not miss:** each count is read from the one place that already decides it (a class's coach of that day, who came, a session's status) · cost at full size, with how long the server answers nobody · the deliberate breaks are on the rule that says who may read a person's pay.

### 32c · Staff pay: adjustments, paid, the statement and the download (the second web folder)

- **Seen:** the owner takes off a ₹2,000 advance, presses Mark as paid, prints Arjun's pay statement; Arjun reads only his own.
- **Must not miss:** Mark as paid is safe to send twice and locks that person's period · the statement says it is not a tax document.

### 30d, 31c, 32d · The two extra passes

Each once over its own item, in two fresh terminals of their own, before a business uses it (CLAUDE.md §6).

## To start a job on the second laptop

In the web folder: `Build 30a: ROADMAP Stage 2 item 30. Read rulings/2026-12-25-web-jobs-plan.md, handoff/2026-12-25-web-jobs-plan.md and spec Part 3 §14.9 first.`

In the second web folder: `Build 31a: ROADMAP Stage 2 item 31. Read rulings/2026-12-25-web-jobs-plan.md, handoff/2026-12-25-web-jobs-plan.md and spec Part 3 §16.12 first.`
