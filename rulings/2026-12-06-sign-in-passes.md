# Rulings · 2026-12-06 · The two extra passes over sign-in, fixed (the web folder)

What was done: `handoff/2026-12-06-sign-in-passes.md`. The findings: `reviews/sign-in-security-findings.md` and
`reviews/sign-in-integrity-findings.md`.

## Gyms and the console

- 2026-12-06 · **A run of changes is one email, not one each** (Kd: *"follw your recommendation"*, after *"these are rare
  cases and if it happens it wikll be the iresponsibilty of that person not us"* and being told the flood needs no stranger
  and can block the one email account every business's sign-in codes go from). The first change emails every owner at
  once, as before; the same person's further changes at that business in the next 10 minutes come as one email listing
  them; a Square change always emails at once; one person can add staff, change a role or change permissions 60 times an
  hour.

## The terminal's own, Kd's to overrule

- 2026-12-06 · **How the summary works:** a change within 10 minutes of an earlier one by the same person at the same
  business waits 10 minutes, then every waiting change of theirs there goes in one email (and one page) that says how many,
  names the span ("2:04 pm to 2:13 pm", or one time inside a minute), lists ten under Changes, the first of each kind before any repeat, and counts the rest
  ("And 49 more, all listed in Staff activity."), with up to three devices. A Square change neither waits nor starts a run.
  The page's What to do next is the changes' own place when they share one, else Staff activity.
- 2026-12-06 · **Only an account's very first sign-in is quiet** (Kd's "a new account's first sign-in sends nothing", read
  from the account rather than the request): an account a business made for somebody who had not signed in yet is quiet
  too; an account signed in before with no browser remembered (signed out when sign-in alerts were built, or every browser
  past 400 days) is told, one email each (security pass, L2).
- 2026-12-06 · **The sign-in alert's page names the address the email went to**, never the account's address now.
- 2026-12-06 · **"Still here" from a shared computer, ten a minute for one person**: the page sends one a minute at most.
- 2026-12-06 · **Alert emails carry one key across their tries** (a hash naming nothing), so an email the email service took
  without answering is not sent twice.
