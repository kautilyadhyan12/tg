# The screen sweep: the fixes, as jobs (2026-12-27, the web folder)

Kd starts each in a new terminal in this folder with **build the next thing** (these jobs are next in its list, Kd,
2026-12-27) or **Fix the screen sweep as planned**. The terminal reads
this file and `docs/design/console-sweep/findings.md` (the letters A1 to J2 below are its findings), takes the first job of ROADMAP Stage 2 item 33 not ticked, in the order they are written (job 1 is the one fault that writes money
down wrongly), and builds it as any job (CLAUDE.md §2: a plan of ten lines to Kd, his "go", build, prove,
click-through, pull request). A job is done when its line in ROADMAP Stage 2 item 33 is ticked, on
the job's own pull request; nothing is marked here.

**The one rule over all of them (Kd, 2026-12-27):** *"WE DO NOT NEED TO DELETE OR ALTER ANY EXSITING FEATURES ITS
FUNCTIONALITY ETC THAT IS VERY IMPORTANT"*. Every job keeps every button, field, message, permission and route its
pages have, and what each of them does. A job moves, resizes, restyles and rewords; it never removes, hides or changes
what a press does. Where a fix seems to need a change in what something does, stop and ask Kd. The plan of each job
says so in one line, and its click-through names each control that moved and where it went.

**Before building, each job** looks at what the second web folder is changing (FOLDER.md), and says in one line where
both touch the same file. On 2026-12-27 it was on the branch `32a-i` (staff hours), which changes 22 web files, among them `ConsoleLayout.jsx`,
`console.css`, `consoleCss.test.js`, `Members.jsx`, `MembersStaffTab.jsx`, `MembersStaffPanels.jsx` and `More.jsx`: the
same files jobs 2, 3 and 4 change. **No job here waits for it** (Kd,
2026-12-27: *"32ai will be merged later first these jobs"*): 32a-i is built, pull request #920, and merges after these jobs,
taking `master` in and putting its own pages into the new look. Should it merge sooner after all, the job then open takes
`master` in, as any job.

**The tool.** `apps/api/.cost/sweep/` (ignored by git) holds what the sweep used: `serve.ps1` starts this folder's two
servers until a file named `stop` appears beside it; `b.mjs` keeps one Chrome open and drives it a step at a time with a
real mouse (`node b.mjs open`, then steps on stdin: `size 1366 609`, `go /console/<slug>`, `press <words>`, `at X Y`,
`type`, `wheel`, `shot <name>`, `scan`, `text`, `controls`; `node b.mjs close`). `press` refuses a button that is not in
sight, which is the test for "in sight". `scan` measures the page's height, boxes that scroll inside themselves, words
under 14 px, small targets and browser date boxes. `token.mts <slug>` signs the browser in as a local business's owner
without changing anything. The busy business is `us-square-test-2rg8`; look and open there, save nothing. Make a new
business for anything that saves. Take the turn first (`C:\Projects\tools\turn.ps1`), and give it back.

**Every job's proof**, besides its tests: the walk at 1366 × 609 first, then 1366 × 768 and 390 × 844, in a business made
that day and in the busy one, both looks, with before and after pictures put side by side for Kd's click-through.

**Eight jobs and one for the work list, since 2026-12-27.** Kd, shown twelve: *"CAN WE REDUCE THE JOBS NOT TALKING ABOUT
DISCADING OR REMOVING PLANNED THINGS WHILE REDUCING , HOWEVER QUALITY IS IMPORTANT WOULD NOT COMPROMISE ON QUALITY"*.
Sizing is the terminal's own call, so the twelve were joined by the files they change most, and each new
control is built once, already in the approved look. `console.css` and the big page files are still changed by more than
one job, one after another, which is why the order below is kept. Nothing was dropped: every finding letter is still under a job.

| Job now | In ROADMAP | Was | Why joined |
|---|---|---|---|
| 1. Sell | 33a | S10 | alone: a money form, one core rule |
| 2. The new look | 33b | S11, S8, and the new pieces of S4 | one job draws the look, its pieces and both looks' switch, and walks both looks once |
| 3. Every page uses the new controls | 33c | the rest of S4 | the pieces exist; this puts them on every page |
| 4. Pages that fit the window | 33d | S1, S2, and S7's calendar, week and plan-notice parts | the same files (the frame, Members, Classes), the same measuring walk |
| 5. A person's page | 33e | S3 | alone: two very long files |
| 5b. A person's bills as a year of months | 33e-ii | Kd, 2026-12-30 | alone: money, and a new read |
| 6. The words, and the missing next steps | 33f | S5, and the rest of S7 | both add or change the sentence or button a page is missing |
| 7. Getting in and out | 33g | S6 | alone: signing in and out, one core rule |
| 8. "Other fitness business" | 33h | S9 | alone: it adds a migration |
| Work list | 17j | staff book a member into a class | a new feature, never a sweep job |

**Do not join them further.** A job that touches money or signing in is checked the hard way on ONE rule (CLAUDE.md §2);
a wording change put inside it would wait for that review and make it bigger. A migration is one for each pull
request. And a job longer than one terminal can hold, or than Kd can check in one click-through, is built worse. A
terminal that finds its job is more than one terminal's work says so in its plan and splits it into halves a person
can see, as any job. The old numbers (S1 to S11) are kept in each heading because the findings file uses them.

---

## 1 · 33a. Sell: what is being paid, and how, always in sight (was S10; findings H1, G1, I2)

**Measured in both countries** (I2): India 647 px and the United States 897 px, in a 609 px window.

**Screens:** the Register on Sell (`pages/console/Sell*.jsx`), on a laptop, a tablet and a phone. It touches none of
the files the second web folder's 32a-i changes.

**The worst thing it could do to a real person:** record a sale with a payment method the person at the desk did not
choose. That is today's fault, and the first test.

**What the person sees after:**
- In the sale box, Payment method is ABOVE Take payment and in sight at 1366 × 609, as pressable choices in place of a
  hidden list, and the button says what it will record: "Take payment · ₹20.00 · Cash". The line "Collect ₹20.00 in
  cash, then press Take payment to record the sale." is in sight too. Cash stays the first choice where it is today;
  what each method records, and what Take payment does, do not change.
- On a tablet and on a phone, once a product is in the sale a bar stays at the foot of the window with the number of
  items, the total and Take payment; pressing it shows the sale, with the payment method, before anything is recorded.
- The laptop's layout, every product, the search, "Who is buying?", discounts and tax are unchanged.

**Tests:** red on today's code first: at 1366 × 609, add a product, and the payment method's control must be in sight
before `press Take payment` is allowed to pass; a render test that the button names the method chosen; at 820 × 1180
and 390 × 844 with 37 products, press a product, and Take payment must be in sight. A table test over every method
each country offers (Cash, UPI, Card at the desk, Bank transfer; and the United States' list) that the sale recorded
carries the method shown on the button.

**Size and model:** it is a money form and the rule "what is recorded is what was shown" is its core: Risky. The
worst-thing test, the review and its re-check, and that one rule broken on purpose two ways. One job. Opus xhigh.

## 2 · 33b. The new look: its pieces, its colours and the Light · Dark · Auto switch (was S11, S8 and the new pieces of S4; findings J1, J2)

One job draws the look once: the boxes, buttons and lists; the new controls as shared building blocks; and the switch
that lets a person choose the light look. Job 3 then puts the new controls on every page.

### The look (Kd approved the picture, 2026-12-27: *"EXCELLENT DESIGN"*)

Kd, in his words: *"THEIR DESIGNS ARE STUCK IN SOME OLD ERA WINDOWS LIEK DESIGN IN VERY SMALL THAT YOU HAVE TO BE
PRECISE WITH YOUR MOUSE TO CLIK THEM"* (that half is the new pieces below, and job 3) and *"BOXES BUTTONS LISTS LOOK LIKE HARDCORE
SOVIET ARCHITECTURE WE NEED TO MAKE THEM SWEET INTERESTING CUTE"* (this job, finding J2).

**The picture he approved:** `docs/design/console-sweep/approved-look.html`: each piece today beside proposed, the same
pieces in the light look, and Sell drawn whole at his window size under today's real picture. **Kd said yes to that picture on 2026-12-27 (*"EXCELLENT DESIGN"*), so the job builds what it shows**, and the builder looks at each page beside it (Kd, 2026-12-26: *"show me the pic then i
approve and you build in a new terminal"*).

**What changes, all of it in the shared building blocks, so every page changes at once:**
- Boxes are told apart by a soft fill, not by an outline round everything; corners a little rounder (22 px for a box,
  14 to 18 for what sits inside it).
- A button inside a box is 44 px (the main one 48, never under 36 on a crowded line). One orange button a box; red only
  for what ends or removes; the rest a soft grey fill. A button dips a little when pressed.
- Each part of the menu has a colour of its own (People blue, Money green, Community violet, Today amber), used for
  its group heading, its lit line, its icons' tiles and its empty pages. Orange stays the colour of the main button.
- A list's line is softly lit under the mouse, with round ends. A person's initials sit on one soft colour that is
  always theirs. A status is a coloured pill with a dot (Active green, Overdue red, Frozen blue).
- An empty page has a picture in its part's colour, one plain line, and the button that starts it.
- Line icons only, never emoji. Flat colour, no gradient, no glow, no haze (Kd, 2026-11-18): this job changes none of that.

**What does not change:** every button, field, message, permission and route; every word (job 6 owns the words); the
layout of every page (jobs 4 and 5 own that); Inter; both looks.

**It changes a ruling, so its plan says so:** the third look (2026-11-18, `rulings/2026-11-18-console-look-3.md`,
spec Part 3 §17.11) which Kd approved with *"LOOKS GOOD"*. His words of 2026-12-27 are newer; the job writes the new
ruling and adds the new pieces to `docs/design/console-v3` and §17.11.

**Tests:** `consoleCss.test.js` already measures every word colour at 7 to 1 in both looks: the new tints (blue,
green, violet, pink, amber, on their dark and light fills) are added to it and must pass before a page uses them (the
drawing's colours were not measured). A render test that a status pill always carries its word, never colour alone.

### The new controls, built once as shared building blocks (job 3 puts them on the pages)

- The pick-one list: the console's own (the one Country uses), rounded, each line a full-size target, the chosen one
  ticked. With four choices or fewer it is pressable chips with no list to open.
- The choice card, in place of the pick-one dot: press anywhere on it; the chosen one is outlined.
- The tick line: the console's own `c-check` with the whole line pressable, never only the square.
- The counted number: a minus and a plus beside it, each a full-size target; the number can still be typed.
- The slim rounded scroll bar with no arrows, wider under the mouse, on every box that scrolls and on the page itself
  (17 of the 32 scrolling rules in `console.css` have none today). Your website's two long panes keep their wide bar,
  which was made wide on purpose.
- Each piece is drawn in `docs/design/console-sweep/approved-look.html`, has a render test that it sends the same value as the
  browser's control it replaces, and works by keyboard as the browser's did (Tab, arrows, Space, Enter, Escape).

### The Light · Dark · Auto switch (Kd, 2026-12-27: *"IT SHOULD BE WAS PLANNED DONT KNOW WHY WAS NOT BUILT"*)

**Why it is missing (traced 2026-12-27).** Planned in RULINGS 2026-09-26 and spec Part 3 §17.7. V1-a put it off
(`rulings/2026-11-16-v1-a.md`: "The V job that finishes the last page turns it on", because 43 of 139 page files still
wrote dark colours). V11-f finished the last of the old look on 2026-11-30 (PR #697) and did not turn it on, and no
ROADMAP line was left for it. Nobody decided against it. Today `pages/console/consoleMenu.js:114` returns dark for
everyone; the light look is drawn and opens only on a local copy with `?look=light`.

**What the person sees after:** Light, Dark and Auto in the account menu, where spec §17.7 and §17.11 put it; the
choice is remembered on that device; Auto follows the device. Every console page, the sign-in page and the shared
computer's lock follow it. Before it is turned on the terminal walks every console page in the light look at
1366 × 609 and a phone (the sweep looked closely at four pages and found them finished), and fixes whatever it meets:
nobody is to meet a half-finished page (§17.7).

**Tests:** red first: `consoleLook` returns the person's choice in a real build; a table test over the three choices and
the device's own setting; `consoleCss.test.js` already measures both looks' colours and stays green.

**Order:** before job 3 and job 4, so that they build in the look that stays. **Size and model:** a screen job, no
personal data: its tests and Kd's click-through, mostly `console.css` and the shared blocks. Opus high. The walk looks
at every console page in both looks at 1366 × 609 and 390 × 844, and at Overview, Members, a person's page, Sell and
Settings beside the picture. Its pull request adds the new pieces to
`docs/design/console-v3` and §17.11, and its `rulings/` file.

## 3 · 33c. Every page uses the new controls (was the rest of S4; findings C1, C2, C3, C4, C5 elsewhere, C7, C8, D7, E9, the last two of E14, F1, F3, F4, G2, G4, H3, J1, the menu of H4)

**After job 2**, which builds the pieces this job puts on the pages.

**Screens:** every console form. Counted on 2026-12-27: the browser's pick-one list 77 times in 33 files, its dots 28
times in 16 files, its date and time boxes in `Attendance.jsx`, `AttendanceCheckIn.jsx`, `LeaderboardPerson.jsx` and
`OpeningHoursPanel.jsx`.

**What the person sees after:**
- Every pick-one list and every pick-one dot is the console's own, from job 2's pieces: none of the browser's is left.
- Every tick box is the console's own (`c-check`, which 14 files already use) and the whole line beside it can be
  pressed, never only the square (J1; counted 2026-12-27: the browser's own square 28 times in 17 files). The
  agreement line under a waiver is one of them.
- A number that is counted (how many, how many days) has a minus and a plus beside it, each a full-size target, and can
  still be typed; the browser's tiny arrows are gone (4 in 2 files).
- Every date is `DatePick` or `DateField`, and reads in the business's own order (27 Dec 2026).
- Time zone is filled in from the country and city and reads as a place and its hours from GMT ("India · GMT+5:30"),
  with a search for anyone who needs another. The value saved is the same code as today.
- A start time is the console's own time picker, and follows the business's 12-hour or 24-hour choice; a trainer's
  hours use it too, in place of four lists a day.
- The calendar that picks a day never opens behind a pinned bar: inside a panel it opens where all of it is in sight,
  and a day is a full-size target (it is the shared day picker, so Add event, Add a challenge and every other form are
  put right at once). A form that opens under a button scrolls into sight when it opens (Add a meal). A question a panel asks ("Make Ravi Nath a manager?") shows its answer buttons in
  sight, never behind the pinned bar.
- No button inside a box is under the console's standard height; "Change booking rules" is a button, and so are the
  back links ("All challenges", "All meal plans").
- A panel's title is its button's words, and its second button is "Cancel" everywhere.
- Import members' first screen names the columns it reads and offers a sample file to download.
- An empty page always has one line saying what the page is for and its button (Classes today says only "No classes yet.").

**Tests:** red first: `consoleCss.test.js` gains a check that no console page file holds `<select`, `type="radio"`, `type="checkbox"`, `type="number"`,
`type="date"` or `type="time"` outside the shared building blocks; a table test of the time zone's words for a dozen
real places, half of them not in any list in the code (CLAUDE.md §4, "The worst thing"); render tests that each
swapped control still sends the same value.

**Size and model:** many files, one kind of change. If the swap measures more than the 5,063 lines of V5-a, say so in
the plan and split by area (money pages; the rest); otherwise one job. Ordinary where a file shows people's details.
Opus high.

## 4 · 33d. Pages that fit the window (was S1, S2 and three parts of S7; findings A1, A2, A4, A9, B1, B2, B3, B5, B6, E1, E4, E5, E8, the plan notice of E12 and F6, G3, I3, and the calendar part of D10)

### The frame every page shares

**Screens:** the frame every console page shares: `components/console/ConsoleLayout.jsx` (517 lines) and `console.css`,
the notices above the top bar, each page's title block, Settings' first view, the plan box.

**What the person sees after:**
- The menu makes plain that it goes on: tighter lines so that more of its 19 pages are in sight at 609 high, a clear
  cue at its foot when more is below, and Settings always in sight. The ruling of 2026-11-16 (the list scrolls on its
  own, the foot stays) holds. Folding a group is still remembered.
- On a full-size monitor (1920 × 950) the whole menu is in sight with nothing to scroll; on a tablet held upright
  (768 wide) the menu no longer takes a third of the screen, and every page it has is still one press away.
- The notices above the page are one slim line each, and two of them do not take 135 px (desktop) or 250 px (phone).
  Each keeps its words' meaning, its button and its close.
- The title block is shorter. Aim, at 1366 × 609: the first real content starts by about 200 px in a new business and
  about 240 px with two notices (today 295 and 350). On arrival Overview shows its five numbers whole, Members shows
  its first people, and the Classes calendar shows its first day.
- Settings on arrival shows its form, not a strip of it.
- The business's name at the top left no longer looks like a pick-one list while behaving like a link; it does what
  it does today.
- The plan box shows every plan without scrolling inside itself at 609 high, or says plainly that there are more.
- A trainer or a manager is not shown the owner's plan notice or the plan's size, which they can do nothing about
  (E12, F6). Owners and whoever may manage the plan see them exactly as today.

**Tests:** `consoleMenu.render.test.jsx`, `settingsSideList.render.test.jsx` and `consoleCss.test.js` stay green; a new
walk check that goes red on today's code: at 1366 × 609, `press Settings` from Overview without scrolling the menu, and
the top of the first content box of Overview, Members and Classes within the aims above. A table test of who is
shown the plan notice (owner, co-owner, manager, trainer, a custom role with and without the permission).

### Lists that grow

**Screens:** `pages/console/Members.jsx` (983 lines) and its list, `Classes.jsx` (1,335), `Memberships.jsx` and its
price list.

**What the person sees after:**
- Members: lines about a third shorter, so that 8 or more people are in a window in place of 5; "Showing 100 of 183"
  beside Load more, which sits in the middle and is a full-size button; the same on the phone, where the five quick
  filters are one line that slides sideways in place of three. Load more itself, the tick boxes, the action bar,
  Filter and search work exactly as today.
- Members says what an import left to do, with its button, for as long as it is true: the same line Memberships
  shows today ("2 people on your member list have Monthly, but it is not on their pages yet. Give it to them"), read
  from the same place, and for every membership the file named, not only the first. The bell counts it.
- Classes: each class is one line (its name, its colour, how many time slots, its next session) that opens to show
  what the card shows today (Edit class, Archive, Time slots, Add time slot); a search box above once there are more
  than about ten. Nothing a card has is lost. Once a business has a class with a time slot, the page opens on
  Calendar; with none it opens on Classes, as today (the terminal's own choice; say it in the plan).
- The Classes calendar never says "No classes this week." without the next step: it adds "Next class: Mon 28 Dec" as a
  button that opens that week, and its two arrows are named (E4).
- Classes and Personal training start the week on the same day (E8; the terminal reads which one the spec names, and
  says so in the plan).
- Memberships: the price list in compact lines with the same Edit and Archive, and a search box past about ten.

**Tests:** red first: after an import that leaves memberships to give, Members shows the line and its button (and stops when they are given). A table test for which tab Classes opens on (no class; a class without a time slot; a class with one;
archived only). The calendar on the last day of a week with a class next week shows the button to it. Render tests that every control of a class card and a membership line is still reachable. The walk,
filled to the biggest size the app allows (CLAUDE.md §4, "A busy day never stretches the page"): the page's height for
100 members, 32 classes and 19 memberships before and after, at 1366 × 609 and 390 × 844.

**Size and model:** Members shows people's details and who sees the plan notice is a rule about roles, so Ordinary: its
tests and one review. One job; if the frame and the three lists measure more than one terminal's work, the plan says so
and splits it into the frame, then the lists. Opus high.

## 5 · 33e. A person's page (was S3; findings A3, A8, B4, C5 on this page, C6, D8, I1)

**Screens:** `MemberListPerson.jsx` (2,223 lines), `MemberMemberships.jsx` (3,084), `Attendance.jsx` and
`AttendanceCheckIn.jsx` for A8.

**What the person sees after:**
- Two columns at a laptop's width in place of three: contact details, tags and notes on one side; memberships, bills
  and purchases on the other; Payer and Fitness plans under the first. No column ends in black space beside a long one.
- A phone number is spaced and never breaks in the middle; an email address never breaks inside a word.
- Record payment opens its form directly under the button that was pressed, with Record payment and Back in sight
  without scrolling at 1366 × 609, and says what happened there. The money it records and its checks do not change.
- Signing a waiver (and a membership agreement, which is signed the same way) opens over the whole window: the paper's
  words at a width that reads like a page, the name box and "I have read this waiver and I agree to it." under them,
  and nothing else of the console in sight while the member holds the screen: no menu, no bills, no staff notes. The
  same fields, the same signing and what is kept do not change; Cancel brings the person's page back.
- Each membership shows its newest three bills and "Show all N bills", which opens the rest in place.
- The buttons inside the boxes are the console's standard height, not 32 px; "Cancel membership" sits with the others.
- "Member added. Add their membership now." goes once a membership is added.
- Attendance: the person found and their Check in button are well inside the window, and the button is full size.

**Tests:** red first: while a waiver is being signed, the Notes box and the menu are not in the page a member can see
(the worst thing here: a member reading what staff wrote about them); a render test that the Record payment form's buttons follow the pressed button; that "Member
added" is not shown once the person has a membership; that the fourth bill is behind "Show all". The walk presses
Record payment from the top bar and from a bill, at 1366 × 609, and `press Record payment` must find the form's own
button in sight.

**Size and model:** it shows people's details and moves a money form (what it records is untouched): Ordinary, one
review; the plan says Risky if anything in how a payment is recorded has to change. One job. Opus high.

## 5b · 33e-ii. A person's bills as a year of months (Kd, 2026-12-30: *"in the bills is there a better design that will be easier to navigate like a calender ? do show me before making"*, then *"go"* on the drawing)

**The drawing Kd approved:** `bills-calendar.html` (open it and press it; its bills are made up), `bills-calendar.png`, `bills-calendar-phone.png`.

**What the person sees after:**
- Under Bills, one year of twelve month boxes, six across (four on a phone), each with its month and its word: Paid (green), Due (yellow),
  Overdue (red), Refunded (orange). A month with no bill is an empty outline. A bill stands in the month its days start.
- Pressing a month opens its bill under the year, with everything a bill has now: its lines, View receipt, More, Record payment.
- Arrows change the year; a dot on an arrow says a bill that way still needs paying. It opens on the bill to be paid, or the newest.
- A month with several bills (paid by the week) says "4 paid", or what is not paid first ("1 due"), and lists them a line each; a line opens.
- A membership billed once a year or once only keeps a short list: twelve boxes would be nearly empty.
- Every year can be reached. Today the page has the newest 12 bills and any still owed (`BILLS_SHOWN`), and only counts the rest.
- "Show all bills" and "Show fewer bills" (33e) go, replaced by this. Nothing else on the page goes, and how a payment is recorded is unchanged.

**The server:** a year of one membership's bills, for staff who may record payments, with the owner in every query and a stranger refused; and
which years have bills, and which have one owed. Say what the biggest year costs (a daily or weekly membership).

**Decide in its plan:** the word on a month for every state a bill can have (part paid, part refunded, voided, refund on its way, chargeback
lost: `billRow`), and where a link straight to a bill lands (the strip, Failed payments, Refunds to review, a payment on a Terminal): each
opens its year and its month.

**Tests:** the worst thing first: a month reads Paid while a bill in it is not, or a bill owed cannot be found. A table over every bill state,
several in one month, a year's end, the year of a part month and the business's own day. **Size and model:** Risky (it is money, and other
people's bills); Opus xhigh.

## 6 · 33f. The words, and the missing next steps (was S5 and the rest of S7; findings A7, D1 to D6, D9, D10, E2, E3, E6, E7, E10, E11, E12, E13, the first of E14, F2, F5, F6's words, H2, the words of H4, I4)

**Screens:** every console page, the sign-in page, and the server's own words where a screen shows them
(`packages/shared`, `apps/api`: count all three, as the note "A census includes the server's words" says).

**What the person sees after:**
- One name for the business everywhere: "business", or the kind's own word through `orgWords` (ruling 2026-11-18).
  "Create your business", "Your businesses", "Switch to another business".
- The standard word in place of the childlike one, and a whole sentence in place of shorthand: the before → after
  table is the plan's first thing shown to Kd (findings D2 and D3 are its start, not its end).
- Money and time read as people say them: "₹" or "Indian rupees", "India time (GMT+5:30)", never "INR" or "Asia/Kolkata".
- A date is written one way everywhere ("3 Jan 2027"), and a time one way everywhere, following the business's 12-hour
  or 24-hour choice, each from one helper. Personal training says whose limit "up to Sat 20 Feb" is.
- Add event asks for "Location" and "Capacity"; "Make it online" says what it does ("Add a video link"); the public
  enquiry form offers "This website"; a trainer's pages speak to the trainer ("Set your hours") and say whose list
  they are looking at ("Members who use the app").
- One name for one thing: the price list, opening hours, contact details; the spec's word list (Part 3 §17.11) gains them.
- Overview and Members say which count is which: people on your list, and people who have joined the app.
- Failed payments, in a business whose country has no card payments yet, says so in place of "Connect Square", from the
  same place Settings reads it.
- The sign-in page reads right for somebody coming back; its Terms line is inside the window at 609 high.
- Whatever opens closes again (Kd, 2026-12-30, 33e's click-through): a list opened with View all or Show more has View fewer in the same
  place, on Classes, the class week, Personal training, Events, Challenges, the Leaderboard, Updates and At risk. A question's box is left:
  its own Cancel closes it.
- The menu's lines can be told apart: each has the one-line description search already shows, on hover and for screen
  readers. Moving "Your website" out of People, or renaming a menu line, is Kd's to say: bring it as one question.

**The missing next steps (from S7):**
- On a person's page the menu's "Members & staff" goes back to the list, as "← Members & staff" at its top does; it does nothing now (found in
  33e-ii's walk, 2026-12-30). An unsaved change asks first, as that link does.
- The website builder keeps the answers given so far (E2): "Save for later" is offered while answering, and "Leave your
  website?" offers it beside Leave without saving and Stay here. Coming back opens at the question they stopped on.
- Automatic messages is a list of ten lines (E3), each with its name, its On or Off switch and when it is sent; a line
  opens to show what today's form shows for it. Every switch, box and word stays; Save works as today.
- Personal training's step 1 has the button that does it (E6): it opens "Add a trainer", with the only person on staff
  already picked; "Invite staff" stays beside it.
- A trainer's Members page says whose list it is ("Members who use the app"), so "0 members" is never read as an empty
  business (E12).

**Tests:** red first, one for each of the three above: answers survive leaving and coming back; the tenth message's
switch is reachable without opening the other nine; step 1's button. A test that fails while "organisation" is in any string a person reads; a table test for Failed
payments over every country kind (cards live, cards coming, Square not connected, Square connected); the tests that
assert today's words are changed with them, never deleted.

**Size and model:** A7 decides what a page says from the business's country, so Ordinary: one review. Measure the
census first; if it is more than one terminal's work, split it into the words, then the missing next steps, and say so.
**Last of the screen jobs**, so that it also reads the words jobs 2 to 5 added. Opus high.

## 7 · 33g. Getting in and out (was S6; findings A5, A6)

**Question 1 is answered (Kd, 2026-12-27): *"yes open it straight away"*.** An owner with one business opens it straight
after signing in; "Your organisations" stays in the account menu for anyone with more than one. **Question 2 is answered too (Kd, 2026-12-27): *"yes it should ask"*.** "Switch person" opens a small box under itself, "Sign out so somebody
else can sign in on this computer?", with Sign out and Stay signed in; the button, its place and what it does stay as
ruled on 2026-12-05. Both answers are in `rulings/2026-12-27-screen-sweep.md`.

An owner with one business opens it straight after signing in, and "Switch person" asks before it signs out. Both
touch signing in and out, so this is its own job with its own worst thing (the wrong business opened; a shared
computer left signed in): Risky, Opus xhigh, with a table test over one business, several, none, and a staff member
of one who owns another.

## 8 · 33h. "Other fitness business" at sign-up (was S9; Kd, 2026-12-27: *"yes add other fitness business"*)

**It changes an earlier ruling, and the plan says so to Kd in one line.** On 2026-10-16 (`rulings/2026-10-16-5e-i.md`) Kd
kept five kinds, and offered barre, indoor cycling, HIIT, climbing, martial arts and dance said *"this is enough"*; run
and cycle clubs and a personal trainer working alone were ruled out. He was asked the 2026-12-27 question without being
reminded of that, so this job's plan reminds him and names what "Other fitness business" lets in. The newer ruling stands.

**What the person sees after:** a sixth choice, "Other fitness business", when creating a business and wherever the
kind is shown or changed. Its words are the plain ones ("business", "members", "staff", "coach") through `orgWords`;
the website's styles and every feature work for it as for a gym. The five kinds and their words are untouched.

**What changes on the server:** the kind's list in `packages/shared` (`createOrgTypeSchema` and every table keyed by
kind: grep the five kinds across `packages/shared`, `apps/api`, `apps/web` AND `apps/mobile`, 20 files on 2026-12-27),
and the database's CHECK on `gyms.org_type`, which needs a migration (the newest is `0132`'s list plus two closed kinds).

**Tests:** red first: creating a business of the new kind is accepted and reads back; a table test that EVERY table
keyed by kind has an entry for it (so no page prints "undefined"); the stranger and validation tests the route has.

**Size and model:** a server job with a migration and no personal data: Ordinary, one review. One job. Opus high.

## For the work list, not a sweep job: staff book a member into a class (Kd, 2026-12-27: *"I AGREE"*)

Asked whether staff should be able to book the member who phoned or is at the desk into a class, as personal training
already allows, with the recommendation "yes, as a job of its own on the work list", Kd: *"I AGREE"*. It is a new thing
the console does to a person (a booking, a place taken, perhaps a charge), so it is planned as its own job with its own
worst-thing line, never inside a sweep job. It is ROADMAP Stage 2 item 17j.

---

**Every question is answered;** nothing waits on Kd but each job's own "go". **What the sweep has not pressed:** taking a card payment (Square's test mode, and Kd's own words "try card payments")
and signing a membership agreement on the screen. Six sittings; each later one pressed further into the pages and
found less, but for H1.
