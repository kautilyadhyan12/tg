# 2026-12-08 · Stage 2 item 28 (the web folder): ready-made messages, the plan (branch `28-ready-made-messages-plan`)

- **Why:** Kd asked how AI could save a business time. Read against the code, six of the eight ideas were built or partly
  built; the one empty box left was Send message (spec §16.8). He chose ready-made messages over AI: no cost for each use.
- **What this job is:** records only, no code. Spec Part 3 §16.10 (the design and all the words), ROADMAP item 28 (28a, 28b,
  28c) and an After launch line (Ask your business), `rulings/2026-12-08-28-ready-made-messages.md`.
- **Checked while planning, so the next terminal need not:** members cannot reply in the inbox (§16.1), so there is no reply
  box · At risk already has four ready-made lines and an own-message box (§16.4) · the import already asks "Pick which column
  is which" only when it cannot tell · a business's country is `gyms.country` · today's limits are one automatic message a
  day to a member between 08:00 and 21:00, one come-back message then 3 days, and three group messages a day a business
  (`GYM_GROUP_MESSAGES_A_DAY`), of any kind: that last one would stop "Closed today" after three offers, and 28b ends it.
- **The words were checked with a command:** the longest message is 149 characters before its blanks are filled (500
  allowed), no come-back line is over 60, none holds a web address or an @.
- **Open for 28a's plan:** what an OLDER build of the phone app shows for a come-back preset it does not know (§16.10 says
  what to do either way); the phone's tests pin some of these sentences and cannot be run from the web folder.
- **Open for 28b's plan:** the worst thing is a blank sent to many, and a fourth offer in a week; it adds a column for a
  message's kind (one migration), a new "won't get it" reason, and its cost at full size; each message that names a part of
  the member's app is read against the phone's own words first.
- **Next in this folder:** 28a, in a fresh terminal: `Build 28a`. Then `Build 28b`, then `Build 28c`.
- **2026-12-08, later the same day:** Kd put item 29 (the page people join from) before these three jobs (`rulings/2026-12-08-q-join-page-and-card.md`).
