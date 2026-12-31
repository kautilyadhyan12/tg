# Handoff · 2026-12-31 · The check, the iPad look, the App Store pictures and the video (feature folder 2, branch `app-store-check`)

Why: before anything goes to Apple one iPhone walks on the final version, an iPad is looked at, and the reviewer gets a video and a document
(`rulings/2026-12-31-app-store-first.md`, `rulings/2026-12-31-app-store-check.md`).

1. **The fault the filming found, fixed:** on an iPhone, Start on an exercise's own page seemed to do nothing. The workout began, but an iPhone opens
   no window of the tabs' while a page is up, so its screen came only once the page was closed. Now the page leaves first (`ExercisePage`,
   `over`), and what a box of questions goes on to waits for the box to go (`askFirst`). Android is as it was. No walk had pressed Start there:
   part 35 of the walk does now.
2. **A second fault, fixed for every page at once:** an iPhone told to close a page while a box it opened is still leaving closes only the box, and
   the page stays, empty, for good (React Native tells it once: `RCTModalHostViewComponentView.mm`). Start, then End with no set done, showed it.
   `look/Modal.tsx` (`useOneByOne`) now closes a page's boxes with it and the page once they have left, on an iPhone; setup's own window takes the
   same rule. `test/screens/oneByOne.test.tsx` holds it. **Seen on GitHub's iPhone, before and after:** End workout, and Delete run, each left a black screen with no
   way out but closing the app; with the fix each goes back to its page.
3. **Also put right:** the Food plate's "kcal eaten" ran over its middle's edge; the walk's part 63 pressed words an iPhone does not read; the
   walk's new part 35 presses Start on an exercise's page and ends that workout.
4. **A third fault, found by the look on an iPad (iPad Air 11-inch, iPadOS 27.2), fixed:** an iPad opens the iPhone app in a window and draws the window's own three buttons
   over the place of a page's ✕: pressing it opened them and the page never closed. In such a window every page's top now stands 32 points lower
   (`look/IpadTop.tsx`, `ipadButtons`); an iPhone, and an iPad showing the app alone, change nothing. Seen before and after on that iPad.
   The rest of the look: opens, signs in, all five tabs, Settings, a box with the keyboard. Maestro cannot read an iPhone app's words on an iPad, so it is pressed by place.
5. **Buying works on a pretend iPhone:** Apple's test shop is a `Configuration.storekit` put in the simulator's own folder (`Documents/Persistence/Octane/<bundle id>`,
   then `storekitd` restarted), with RevenueCat's real `appl_` key. The plan reaching the server was answered by a stand-in for RevenueCat.
6. **The camera counts on a pretend iPhone** only when it is told which way is down (a simulator has no gravity): the film's copy alone was given
   an upright reading. Six of six reps of Kd's blurred clip counted, form score 97.
7. **How it was filmed:** the walk's app on a line to GitHub's Mac, its settings made the store's own (no copy name, https through a door on that Mac), against the
   laptop's server and a copy of its database through the line. OpenAI and Square were not reached: a photo's answer is typed in, and Pay was not pressed.
8. **The film's and the document's sources** are in `reviews/app-store-video/` (git ignores it): `script.py` has every caption, `docwords.py` the document's words.
9. **Checks:** the one-iPhone walk (large, iOS 27.2) three times: green before the fixes (run 52933969001); 14 of 15 parts with the first two fixes, part 35's own first
   press being wrong (run 52969704676); then **green, 15 of 15, 103 pictures, no crash** (run 52981916098, at 8f23ded7). The iPad's fix came after it and changes nothing on
   an iPhone (`test/sizing.test.ts`, `test/screens/ipadTop.test.tsx`; seen on the iPad). The exact version Apple gets walks once more, at the release.
10. **Open, not this job's:** on an iPhone the camera's question ("Start with camera", "Count manually") has no way back but picking one (Android's is the back button);
   a made-up payment, a photo's answer and the board of Square's Pay were stand-ins, so Apple's own test shop on the release is still the first real purchase.
11. **Put right here:** line 8 of `handoff/2026-12-30-41n.md` is wrong: the page with a camera button of its own (`TryCamera`) is only in a folder's copy, never in the store's app.
12. **For 41m, Kd asked the same day whether the reviewer's gym pages are filled:** the online KWAZO Demo Gym is written down with one class (Morning Yoga) and one member only.
   Look at each page there as Sam, then fill Inbox, Updates (posts, comments), Classes (one booked), Events, Personal training (a coach with times), Challenges (one running),
   Leaderboard (3 members or more with visits: below 3 it shows nothing, as it did in the film's copy), My membership (with a receipt) and Buy, dated to outlast the review.
13. **Before anything is sent, every line of the document is tried on the online server with the three accounts** (Kd asked whether it will all work for the reviewer): not done, and today it
   would not. Owed there: this version released; Square connected in its test mode for the Demo Gym, so Sam can buy (no record says it is), with a test card in the notes (recommended to Kd; `SQUARE_ENV` is one for the whole server, so it goes to `production` before a real business takes cards, and a later review then needs a test mode of the Demo Gym's own); three fixed sign-in
   codes (the server knows one address); a staff sign-in to the console, given though Apple may not ask. The film's meal photo (1.15) shows a typed answer: film it again with OpenAI's own.
   TestFlight has two testers, both iPhone 13 on build 12, 6 sessions each, no crash (Kd's screenshot): both open the new build before it is sent, so "Tested devices" is true of it.
14. **Next (41m):** the release (server, Android, iPhone), then Apple's papers: the store page's words, the privacy answers, the three sign-ins, Notes, PDF and video.
