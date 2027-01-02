# The console, used as a person would: what was found (2026-12-27, the web folder)

Kd asked for the console to be tested "like a human", for four things: can somebody find their way, are the words
professional and clear to somebody new, does a long list break the page, and are the buttons big, in sight and easy.
Nothing may be deleted or made to work differently.

**How it was done.** Chrome at Kd's real page, 1366 × 609, then a phone, 390 × 844. A real mouse, real keys and the wheel;
every picture is of the window only. Two businesses on this folder's local database: one made that morning by a new owner
("Riverside Fitness Sweep", India, signed in with a code), and a busy one ("US Square test": 183 people on its list,
19 memberships on its price list, 32 classes, 37 products). 104 pictures, in `apps/api/.cost/sweep/pics/`; the ones that
matter most are in `reviews/screen-sweep-pics/` (both on the web laptop only, never in git; a picture named below is there). Every finding below is SEEN on the screen unless it says READ (in the
code). Nothing in the repository was changed; the servers and the browser were stopped at the end.

**What it covered, and what it did not.** Covered: signing in, creating a business, the plan box, Overview, the menu,
search, New, the bell, the account menus; the first view of all 19 menu pages in both businesses; seven tasks from start
to end (add a membership to the price list, add a member, give them a membership, record a payment, check somebody in,
start a sale, set opening hours); five pages on the phone. The second sitting, the same day (section E below), pressed
what the first left: all fourteen parts of Settings, the website builder's questions, the front desk's own page, adding a
class and a time slot, setting up personal training, the forms for events, challenges, posts and meal plans, a lead's
side panel, an import of a real file from its first screen to its last, inviting a trainer and using the console as that
trainer, three more window shapes, and the public website. 178 pictures in all. The third sitting, the same day (section F), did
most of the rest: the light look, a check-in device from Add device to the desk's own screen, a personal training
session booked to its end, an event saved, a website part changed and published, a manager's console, and three small
phones. 213 pictures in all. The fourth sitting, the same day (section G), did the rest: a challenge saved, a meal plan's
meals, a run plan, Duplicates, and the sixteen remaining device shapes. 244 pictures in all. The fifth sitting, the same day (section H), pressed through the smaller actions inside
the pages: freezing, unfreezing, changing and cancelling a membership, undoing a payment, a cash sale to its end, acting
on several ticked members, and the public website's enquiry form through to Leads. 262 pictures in all. The sixth sitting, the same day
(section I), wrote and signed a waiver, went through Reports, Failed payments and At risk in the busy business, wrote a
post, undid a check-in and opened Add lead and Edit member. 277 pictures in all. **Still not pressed:** taking a card
payment, which needs Square's test mode and Kd's own words ("try card payments"); and signing a membership agreement
on the screen, which follows the waiver's pattern.

**No fault was found that shows one person's details to another or changes the wrong person. One was found that writes
money down wrongly: H1, a sale recorded as cash in one press, with the payment method out of sight.** The seven
tasks all worked. What follows is about finding, reading and reaching.

## The findings, most harmful first

### A. Finding your way

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| A1 | The left menu, every page | Of the menu's 19 pages, 8 are in sight. Money, Community, Reports and Settings are reached only by scrolling inside the menu; a thin bar is the only hint. | Measured: the menu's box shows 428 px of 960. A new owner looks for Settings or Payments and does not see them. | `p1-14-overview`, `p1-16-menu-c` |
| A2 | The top of every page | Half the window is used before the page says anything. New business: first content at 295 px of 609. Busy business (two notices stacked): 350 px. On arrival, Overview's five numbers show only their top edge, Members shows no member at all, and the Classes calendar starts at 600 px. | A person lands on a page and sees its name, not its content. | `b-overview`, `b-members`, `b-calendar` |
| A3 | Record payment on a person's page | Pressing the orange Record payment at the top scrolls down to a small form squeezed into the 364 px middle column; its Record payment and Back buttons are cut off by the foot of the window. | A money task whose buttons are out of sight. CLAUDE.md §4: a box opens under the thing pressed, and Save is always in sight. | `t2-04-record-payment` |
| A4 | Settings, on arrival | Three things scroll side by side (the menu, Settings' own list, the form) under a pinned Save bar. The form shows Gym name and half of City; Settings' list shows about 4 of its 14 lines. | "Squeezed with scroll", Kd's words of 2026-12-25 on New sale. Once scrolled it is good. | `e-settings`, `t6-02-hours-set` |
| A5 | "Switch person" (top right, every page) | One press signs you out and shows the sign-in page. No question first. The account menu offers "Switch person" and "Sign out" together and says nothing of the difference. | A new owner presses it to see what it is and loses their place. The button is Kd's ruling of 2026-12-05 and stays: this is question 2 below. | `p1-25-switch-person` |
| A6 | After every sign-in | An owner with one business lands on "Your organisations", a list of one, and must press Open. | An extra page each morning. Question 1 below. | `p1-28-your-orgs` |
| A7 | Failed payments, in a business in India | The page says "Cards on file are charged through Square. Connect Square to charge members' saved cards." with a Connect Square button. The button opens Settings, which says card payments are "Coming soon in India". | The page offers what this business cannot have: a line that is false for the reader. | `t7-01-connect-square` |
| A8 | Check in on Attendance | The person found and their Check in button (32 px high) appear at the very foot of the window. The box's title, "Check in", is itself a button that folds the box away, with the same words as the action. | The front desk's main job of the day sits at the window's edge. | `t3-01-find` |
| A9 | The business's name, top left | It is drawn with up-and-down arrows like a pick-one list, but pressing it leaves the page for "Your organisations". | It looks like one control and behaves like another. | `p1-14-overview` |

### B. Lists that grow

| # | Where | What the person meets | Measured | Picture |
|---|---|---|---|---|
| B1 | Members, a busy business | Rows are 73 px high, about 5 in a window. The first 100 people make a page 8,113 px tall (13 windows); a small "Load more" sits at the very end, on the left, with no "100 of 183". On a phone the same list is 15,966 px. | 183 on the list. The search box and the quick filters stay pinned while scrolling, which is good. | `b-members-b`, `b-members-end`, `m-members-b` |
| B2 | Classes | Every class is a large card, two across, each with Edit class, Archive, Time slots and Add time slot. 32 classes make 4,587 px (7.5 windows). No search. | 32 classes. | `b-classes` |
| B3 | Memberships | Each membership on the price list is a tall line; 19 make 3,001 px. No search. | 19 memberships. | (not copied: `b-memberships`) |
| B4 | A person's page | Three narrow columns. The middle one holds every membership and every bill and keeps growing (2,318 px with 2 memberships and 4 bills); the left and right columns end early and leave black space beside it. A year of monthly bills makes it far longer. | 2,318 px. | `b-member-b`, `b-member-c` |
| B5 | The plan box (first sign-in) | The list of plans scrolls inside its box at Kd's window: it shows 575 px of 938, and the last plans are cut. | 575 of 938 px. | (`p1-12-after-create`) |
| B6 | The phone, every page | The two notices take about 250 px at the top of every page. On Sell the first product is at 745 px of 844. | 745 px. | `m-sell` |

On a laptop, Sell is the model to copy: its sale box stays in sight and "Take payment · $15.00" is pinned (`b-sell-sale`).
On a tablet or a phone it is not: see G1.

### C. Buttons, boxes and forms

| # | Where | What the person meets | Size (READ, counted in the code) | Picture |
|---|---|---|---|---|
| C1 | Pick-one lists | Two looks. Country is the console's own styled list; Membership type, Payment method, Time zone, Coach and many more are the browser's plain grey list. | `<select` 77 times in 33 files | `t2-04-record-payment`, `b-add-class` |
| C2 | Pick-one dots | "Walk-in / A member" on Sell, "12-hour / 24-hour" and "Open 24 hours / Set opening times" in Settings use the browser's 13 px dot, some of them inside large styled boxes. | `type="radio"` 28 times in 16 files | `b-sell-sale`, `t6-02-hours-set` |
| C3 | Dates | "Day they came" on Attendance and "Closed on a date" in Settings are the browser's date box. It showed 12/27/2026, American order, in an Indian business. The rule (2026-10-06) is the console's own calendar, never this box. | 5 in 5 files, four of them the console's: `Attendance.jsx`, `AttendanceCheckIn.jsx`, `LeaderboardPerson.jsx`, `OpeningHoursPanel.jsx` | `e-attendance` |
| C4 | Time zone | Creating a business and Gym details ask for the time zone from about 420 codes such as "Asia/Calcutta" and "America/Indiana/Knox". An owner does not know theirs. The app already knows the country and city. | the same list in two places | `p1-06-create-c` |
| C5 | Buttons inside boxes | Record payment, Change membership, Freeze, Cancel membership, Edit, Archive and Check in are 32 px high. "Change booking rules" is a 20 px line of text. A bill's other actions (Refund and more) are behind a bare "⋯". "Cancel membership" sits alone on a line of its own. | 32 px; 20 px | `b-member-c` |
| C6 | A person's contact details | A phone number breaks in the middle ("+9198123456 / 78") and is not spaced; an email address breaks in the middle of a word over four lines. | — | `t2-03-member-page`, `b-member-b` |
| C7 | Three kinds of form | A side panel (Add member, New class), a form inside the page (Record payment), and a box in the middle (Import). Add member's second button is "Cancel", New class's is "Close". The button says "Add class", the panel it opens says "New class". | — | `b-add-class` |
| C8 | Import members | The first screen names no columns and offers no sample file, so a new owner cannot tell whether their file will do before trying. | — | (`t5-01-import`) |

### D. Words

| # | What | Examples, as read on the screen |
|---|---|---|
| D1 | Three names for the business | "Create your organisation", "Your organisations", "Switch to another organisation"; "Gym console"; "for your gym"; "fitness business". The ruling of 2026-11-18 is "business", or the kind's own word. READ: "organisation" 100 times in 35 files (code notes included). |
| D2 | Shorthand that needs the builder's knowledge | "It takes one of your members' places, like any member." · "you pay today and get its full size at once" · "Times are your gym's own." · "the time zone its day ends on" · "Charged in the app, not applied here" · "Your trial is past its end date. Your members keep your gym's features while it is still running." · "the list cannot tell them from everybody else" · "A session is booked on it." |
| D3 | Childlike, where business software has a standard word | "Each one is ticked by itself once it's done" (automatically) · "gets a bill for each period, by itself" · "Bring your members in" (Import your members) · "Say when you're open" (Set your opening hours) · "call or write to you" (contact you) · "carries on until it ends" · "Nothing taken yet today" (No sales yet today) · "What is it?" (Type of business) · "About it" (Business details) · "Name it" · "No, I only run it" · "Which worker did what" (staff member) · "Heard of you from" (Source) · "How many" (Quantity). READ: "by itself" 77 times in 44 files, "worker" 41 in 14 (code notes included). |
| D4 | Codes shown raw | "New prices are in INR." · "Currency INR" · "Asia/Kolkata time" on Classes, Personal training, Overview and Settings, while the create form called the same place "Asia/Calcutta". |
| D5 | One thing, several names | The price list: "Memberships" (menu), "Price list" (tab), "What you sell" (heading), "Add a membership type" (button), all in one window. · "Opening hours" in Getting started, "When we're open" in Settings. · "How members reach you" (Contact details). · "Sign out" in one place, "Switch person" in another. |
| D6 | Numbers that seem to disagree | Busy Overview: "141 members with a payment due", "35 of 100 members" and "35 members", for a list of 183. Each is right, and nothing says the first counts the list and the others count people in the app. Members' tabs "Your list" and "In the app" carry the same unexplained difference. |
| D7 | Empty pages are not alike | Members' empty page has a picture, a line and two buttons. Classes says only "No classes yet." |
| D8 | A line that stays after it stops being true | "Member added. Add their membership now." is still shown after the membership is added (`t2-03-member-page`). |
| D9 | The sign-in page | Its heading is "Get started." for somebody coming back. The "shared computer" tick comes before Email. The Terms line is cut by the foot of the window (the page is 682 px in a 609 window). |
| D10 | Where things sit in the menu | "Your website" is under People. "Classes" is under Today though it is the whole timetable, and opens on its set-up list, not its calendar. "At risk" does not say of what. "Updates" are posts to members. Search already has a clear line for each page ("Members who have stopped coming") that the menu lacks. |

## E. The second sitting (2026-12-27)

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| E1 | After an import, pressing Done | The import's last screen says "Still to do: 2 members have Monthly on your member list, but it is not on their pages yet" with its button. Press Done instead, and Members shows those people with "—" under Status and no line about what is left; the bell says "Nothing needs attention"; Overview says nothing. Memberships and each person's own page do say it, well. The last screen also names Monthly and not Quarterly, which one person had. | CLAUDE.md §4: at every step where a person can leave, the page they land on still says what is left, with its button. This is the fault Kd found on 2026-10-11, one page further on. | `i-05-done`, `i-06-members-after`, `i-08-rows` |
| E2 | The website builder's 14 questions | Leave part-way (the Console button, or the browser's back) and the only choices are "Leave without saving" and "Stay here". Come back and it starts at question 1 with the answers gone. "Save for later" exists, but only after the last question. | Answers typed are lost with no way to keep them. | `w-01-q1`, `w-04-leave`, `w-05-after-questions` |
| E3 | Settings, Automatic messages | All ten messages are drawn fully open in one form: 4,615 px, 7.5 windows. To switch off the last one you scroll past nine. | A list that grows the page (Kd's third point). | `s-Automatic-mess` |
| E4 | Classes, Calendar, on a Sunday | It opens on the week that ends today and says "No classes this week.", though the next class is tomorrow. Nothing points forward; the two arrows have no words. | A new owner who has just added a class reads that it is not there. | `c-05-calendar` |
| E5 | The menu, on bigger screens | It does not fit on a full-size monitor either: at 1920 × 950 its box shows 769 px of 960. On a tablet held upright (768 wide) it keeps its full width, a third of the screen, the title breaks as "Members / & staff", and no member is in sight in 950 px. | A1 is not only a small-laptop fault. | `z-wide-members`, `z-tablet-members` |
| E6 | Personal training, set-up | Step 1 is "Add a trainer and set their hours", and its orange button is "Invite staff", which leads away; the control that does the step is one box lower, a grey list and a greyed "Set their hours". With one person on staff the list still asks "Choose a member of staff". | The step's button does not do the step. | `pt-02`, `pt-03-hours` |
| E7 | Dates | Two orders in one business: "until Jan 3, 2027" (Staff), "Ends Jan 11" (Overview), and "27 Dec 2026" everywhere else. | One thing, one way of writing it. | `st-06-trainer-console` |
| E8 | The week | Classes shows Monday to Sunday (21 – 27 Dec). Personal training shows Sunday to Saturday (27 Dec – 2 Jan). | Two calendars in one menu group disagree about when a week starts. | `c-05-calendar` |
| E9 | Start time, on every timetable form | Two small browser lists, hour and minute, 24-hour only ("18 : 00"). Settings has a 12-hour or 24-hour choice; whether these lists follow it was not checked. | Part of C1: the browser's list where the console has its own. | `c-04-slot-filled` |
| E10 | Add event | "Place (optional)", where it is held, sits directly above "Places", how many can come. | Two boxes one letter apart. Standard: "Location" and "Capacity". | `ev-02-form` |
| E11 | A class's time slot and session | A button reads "Make it online". Online what? (It adds a video link.) | Vague (Kd's second point). | `c-08-session` |
| E12 | A trainer's console | Members reads "0 members. Nobody has joined yet." in a business with four people on its list (a trainer is shown only people who use the app, and the page does not say so). A trainer also reads the owner's notice, "Free trial — 15 days left.", and "0 of 1,000 members in the app". Personal training tells the trainer about themselves: "Ravi Nath (you) has no hours yet. Set their hours to book sessions." | A line that reads false to the person it is shown to. | `st-06-trainer-console`, `st-07-trainer-members` |
| E13 | The public website's enquiry form | "How did you hear about us?" offers the visitor "Your website". | Written from the business's side: "This website". The public reads this one. | (`pub-01`) |
| E14 | Small things | "1 member match". Back links ("All challenges", "All meal plans") are 20 px lines of text. "Sent messages" is 12 px below the window on arrival at a busy Members. Add a challenge is a whole page of its own, a fourth kind of form beside C7's three. | — | `ch-02-form` |

**Seen and good, to keep:** the front desk page's plain "Sign out to use this as a check-in desk" and why; the import's
review screen ("7 of 7 columns matched · See columns", "Nobody is emailed."); a lead's side panel; Invite staff, with a
line for each thing a role can do, and the invitation the new person reads; the website builder's short questions with
ideas to press and the website drawn beside them; Updates; the empty Challenges page, which says what a challenge is;
"Review it" on Members, which filters the list in place with Renew, Remove and Keep on list; the meal plan's "Vegetarian
week is ready. Add its meals, a day at a time."

**The light look** cannot be chosen by a person yet (READ, `pages/console/consoleMenu.js:112`). Kd, 2026-12-27: *"IT
SHOULD BE WAS PLANNED DONT KNOW WHY WAS NOT BUILT"*. Traced: it was put off by V1-a on 2026-11-16 until every page was
in both looks, V11-f finished the pages on 2026-11-30 and did not turn it on, and no work-list line was left. It is job
33b in the plan; section F says what the light look itself looks like.

## F. The third sitting (2026-12-27)

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| F1 | The calendar that picks a day, inside a side panel (Add event) | It opens downward and its last row is hidden behind the pinned Add event bar. On 27 December the only days that can be picked besides today, 28 to 31, are exactly the hidden row. Each day is a 30 px wide target. | The days a person needs cannot be seen without knowing to scroll the panel. | `ev-03-datepick` |
| F2 | Times | Two ways in one business: an event reads "10:00 am – 12:00 pm"; a class reads "18:00–19:00" and a personal training session "09:00 – 10:00". The event's time was picked from 24-hour lists. | One thing, one way of writing it (with E7, dates). | `ev-07-saved`, `pt-12-booked` |
| F3 | A staff member's panel, Make manager | Pressing it asks "Make Ravi Nath a manager?", and the two answer buttons are hidden behind the pinned bar, which shows a greyed "Save permissions" that does nothing. | A person presses the only button in sight and nothing happens. | `mg-02-manager` |
| F4 | A trainer's weekly hours | Each day's hours are four small browser lists (from hour, from minute, to hour, to minute): up to 28 lists for a week. | Part of C1 and E9. | `pt-04-add-hours` |
| F5 | Personal training, one page, two limits | "Members can book up to 7 days ahead" at the top; "Sessions can be booked up to Sat 20 Feb" beside the week. The second is the staff's own limit, and nothing says so. | Vague (Kd's second point). | `pt-12-booked` |
| F6 | Small things | The booking box jumps from the middle of the window to its top between its two steps. A manager, like a trainer (E12), reads the owner's trial notice. "On the staff since Dec 27, 2026" (E7 again). | — | `pt-11-confirm` |

**The light look** was opened on this laptop's local copy (`?look=light`) on eight pages of the busy business. Overview,
Members, Sell and Settings were looked at closely: fully drawn, clean, nothing dark left behind (`lt-overview`,
`lt-members`, `lt-sell`, `lt-settings`). It is ready for its switch (job 33b); the browser's blue pick-one dot stands
out more in it (C2).

**Seen and good, to keep:** adding a check-in device ("Open this link on Front desk … in a browser nobody is signed in
to … It works once, until 12:00") and the desk's own screen; the personal training booking, which says who, when, on
which membership, and "The app doesn't tell them yet. Let them know yourself."; an event's refusal ("Pick the time it
ends: the hour and the minute.") and "Event added. Your members can see it now."; the website's part editors and its
one-press Publish; Payments overview's list of every payment page; no page scrolls sideways on a 360, 320 or 280 px phone.

## G. The fourth sitting (2026-12-27)

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| G1 | Sell, on a tablet or a phone | Press a product and its card says "1 in sale". The sale itself, with its total and "Take payment · $15.00", is not in the window: it sits under all 37 products, 2,341 px down on an upright tablet (window 1,180) and 3,432 px down on a phone (window 844). On a laptop the sale sits beside the products and stays in sight. | The front desk's tablet is where Sell is used most, and there the person cannot see what they have rung up or how to take the money. Section B called Sell "the model to copy": that holds on a laptop only. | `tb-01-sell-pressed`, `tb-02-phone-sell-pressed` |
| G2 | The day picker, again (F1) | Add a challenge: First day's last row (28 to 31 December) and Last day's 31 January are behind the pinned Add challenge bar. | F1 is in the shared day picker, so it is in every form that has a pinned bar. | (`ch-03-firstday`) |
| G3 | The menu, on every size | Measured on sixteen more shapes: the menu fits whole on two of them (2560 × 1300 and 1024 × 1366). On the common laptops it shows 439 to 599 px of 960; on an upright tablet 999 of 1,172. | A1 and E5, now measured across the range. | `zz-820x1180-sell`, `zz-2560x1300-sell` |
| G4 | A meal plan, Add a meal | The form opens under the button, but below the foot of the window: the page does not move to show it. | A box that opens out of sight. | (`mp-01-add-meal`) |

**Measured and good:** no page scrolls sideways on any of the twenty-four shapes looked at over the four sittings
(Overview, Members, Settings and Sell of the busy business). **Seen and good, to keep:** Add a challenge's plain choices
with "Your challenge so far" beside them; the meal plan's food search, its totals for the day and "Breakfast saved to
Monday."; the run plan's five starting points; Duplicates' "Nobody is merged unless you merge them."

**Checked against a ruling, and not a fault:** a food from the app's own list (peanuts, a peanut butter sandwich) shows
no "Contains …" line in a meal plan. That is as ruled on 2026-09-09 and 2026-11-03 (no allergen tags on plain foods; a
caution line in their place; a packaged food shows its label's allergens), and the page carries "Have a food allergy?
Always check the label."

## H. The fifth sitting (2026-12-27)

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| H1 | Sell, the sale box, at 1366 × 609 | The box shows who is buying, the item and the pinned "Take payment · ₹20.00". "Payment method" (Cash, already chosen; UPI; Card at the desk; Bank transfer) and the line "Collect ₹20.00 in cash, then press Take payment to record the sale." are BELOW that button and below the window: the list's top is at 647 px in a 609 px window. One press, and: "Sale recorded. Sold: 1 × Water 500 ml to a walk-in. ₹20.00, cash." | A UPI or card sale is written down as cash unless the person knows to scroll first. The day's cash total is then wrong. **The most harmful finding of the sweep.** | `se-05-sale-box`, `se-04-pay` |
| H2 | The public website's timetable | Dates the American way on an Indian business's own website: "Today Dec 27", "Tomorrow Dec 28", "Today, Sunday December 27". | E7, and the public reads this one. | `pb-01` |
| H3 | The boxes that ask before acting | Their second button has three names: "Back" (Freeze, Note a refund), "Keep it" (Cancel membership), "Cancel" (Change membership, which is a side panel where the others are boxes in the middle). | C7: one kind of box, one name. "Keep it" beside "Cancel membership" is right and stays. | `a-02-freeze`, `a-07-cancel` |
| H4 | Small things | The "⋯" menu beside a payment opens downward and its second line, Void payment, is cut by the foot of the window. "Note a refund" (standard: "Record a refund"). Adding the first product from the Register lands on the Products tab, and the person finds their own way back. "Price in INR" with the example "9.99". A lead from the website reads "Other" under Source beside its tag "From your website". | — | `a-04-more` |

**Seen and very good, to keep exactly:** every action on a membership asks first, names the person and says what will
happen and what can be undone ("every day it was frozen is added back, so Arjun Das loses no days"; "It only writes the
refund in your records: give the money back yourself."; "Cancelling on 26 January 2027 can be undone until then;
stopping it today can't."). Acting on several ticked members names who will change and who will not, with the reason
("Nobody you selected can get a message. 2 · Not in the app yet … Invite them to the app"). A visitor's enquiry arrives
in Leads as "From your website" and on the bell as "1 new lead · Not contacted yet". These boxes are the standard the
rest of the console should be brought up to.

## I. The sixth sitting (2026-12-27)

| # | Where | What the person meets | Why it is a fault | Picture |
|---|---|---|---|---|
| I1 | Signing a waiver at the desk | "Sign waiver" at the top of a person's page scrolls down to a box in the narrow left column, 258 px wide: "Hand this screen to Arjun Das. They read the waiver and sign it themselves." The member is handed the staff's console: the whole menu beside the waiver, their bills beside it, and the Notes box ("Only your staff see notes") directly above it in the same column. The waiver's own words are read in that 258 px box while two thirds of the window is empty. | A legal paper read in a sliver, on a screen that shows the member what "only your staff" are meant to see about them. | `wv-03-signing` |
| I2 | H1, measured again in the busy business | Take payment at 549 px; the payment method (Cash, Card at the desk, Bank transfer; Cash chosen) at 897 px; the window 609. | H1 is in every country's Sell, not only India's. | `se-06-us-sale-box` |
| I3 | Settings, on arrival (A4, measured) | The side list's last lines are below the foot of the window, and turning the wheel over the list does not reach them: the page has to be scrolled as well. Waiver stayed 108 px below the window after two tries. | Two scrolls to reach one line. | — |
| I4 | Words | Settings says "open the member on Members & staff and go to App" to see who has signed; that part of the person's page is called "Waiver". After signing: "kept with their record" (the screen rule's word is their page, never "record"). Reports: "Visits a member a week". A post reads "27 Dec, 12:02 pm" where Overview reads "10:12" (F2). Failed payments' small labels (Card, Failed on, Reason, Next step) are 13 px. | — | `wv-05-signed` |

**Seen and good, to keep:** Reports' careful words ("Not enough data yet. Retention is worked out over the same 3 full
months as churn; you have 1 so far."; "5 more are marked Payment due on your member list, with no amount in the app.")
and its "On this page" list; Failed payments' "Next step" on every line; At risk saying its own rule and letting it be
set; "Posted. Your members can see it now."; a check-in's Remove asking under its own row; Edit member's "Nothing changes
until you press Save." The waiver itself saves and signs correctly: "Waiver signed at the desk on 27 December 2026 as
Arjun Das."

## J. What Kd saw himself, after the sixth sitting (2026-12-27)

His words: *"SOME BOXES BUTTONS , SCROLL UP DOWN LIKE OPTIONS ARROWS AGREMENTBOXES AND OTHER THINGS LIKE THESE , THEIR
DESIGNS ARE STUCK IN SOME OLD ERA WINDOWS LIEK DESIGN IN VERY SMALL THAT YOU HAVE TO BE PRECISE WITH YOUR MOUSE TO CLIK
THEM ... ALSO BOXES BUTTONS LISTS LOOK LIKE HARDCORE SOVIET ARCHITECTURE WE NEED TO MAKE THEM SWEET INTERESTING CUTE"*.

| # | Where | What the person meets | Measured | Job |
|---|---|---|---|---|
| J1 | Tick boxes, number boxes, scroll bars | The browser's own small square for a tick (the agreement under a waiver among them), its tiny up and down arrows on a number, and its wide bar with an arrow at each end on boxes that scroll. C1 to C3 had the lists, dots and dates; these three were missed by the sweep. | the square 28 times in 17 files; number boxes 4 in 2; 17 of 32 scrolling rules with no slim bar | 33b, 33c |
| J2 | Every page | Boxes, buttons and lists are one dark grey with an outline round everything; nothing is told apart by colour, and the dangerous button looks like the others. | — (his judgement; the picture is `approved-look.html`) | 33b (Kd approved the picture: *"EXCELLENT DESIGN"*) |

## What is good, and must stay as it is

- Getting started on Overview: seven steps, each with its own button.
- Search (Ctrl K) and the New button.
- Forms that refuse to save: they scroll to the box, say why beside it, and say "Not saved yet. Fix what is marked in red above." beside the button.
- Add member opening the person's page with Add a membership already open.
- Members: the pinned search and quick filters, tick boxes with one action bar, the Filter panel with its counts.
- Sell on a laptop: the sale that stays in sight with the total on its button (G1 brings the same to tablets and phones).
- Settings once scrolled: the list beside the form, "Not saved" on its line, the pinned Save bar with "You have changes that aren't saved."
- Reports' "On this page" list. The phone's tab bar and More page.

## The questions that are Kd's

1. **An owner with one business: open it straight after signing in? ANSWERED, Kd, 2026-12-27: *"yes open it straight
   away"*.** It is in job 33g. "Your organisations" stays in the account menu for anyone with more than one.
2. **"Switch person": ask before signing out? ANSWERED, Kd, 2026-12-27: *"yes it should ask"*. It is in job 33g.** Recommended: keep the button and its place (your ruling of 2026-12-05),
   and add one small box under it: "Sign out so somebody else can sign in on this computer?" with Sign out and Stay
   signed in. Nothing else about it changes.
3. **ANSWERED, Kd, 2026-12-27: *"yes add other fitness business"* (job 33h; it changes his ruling of 2026-10-16, which
   the question should have named).** A business that is none of the five kinds (Gym, Boutique studio, CrossFit, Yoga studio, Pilates studio): a personal
   trainer's studio or a martial arts school finds no kind for itself. Recommended: add "Other fitness business". This
   one adds a choice.
4. **Staff cannot book a member into a class. ANSWERED, Kd, 2026-12-27: *"I AGREE"* (build it, as a job of its own on
   the work list; ROADMAP Stage 2 item 17j).** A session's panel shows "Who is booked" and offers Edit, Make it online
   and Cancel class, with no way to add the member who phoned or is standing at the desk (READ: the console has no such
   control; personal training does have it). Members book for themselves in the app. Recommended: add "Book a member"
   to that panel, as personal training has, since a front desk is asked for this every day. It is a new thing the
   console does, so it is a roadmap job of its own and yours to say; no sweep job builds it.
