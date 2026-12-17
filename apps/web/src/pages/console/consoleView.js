// Pure view helpers for the gym console. No React, no network — the screens
// import these and the tests exercise them directly, which is the pattern
// `exerciseLibraryView.js` and `progressClamp.js` already set here.
//
// Everything in this file exists to stop the console asserting something it
// does not know: a country the server would refuse, a timezone that is not the
// user's own, a member count taken off one page of a cursor walk, or a join
// code printed as usable when the join path will turn it away.
import { ROLE_PRIVILEGES, SUPPORTED_COUNTRIES, isServedCountry, normaliseIndianMobile, orgWords } from '@app/shared';

/** Region names from the browser's own database rather than a table typed here.
 *  A hand-written name table is a second place to be wrong about a country's
 *  name, and it goes stale; `Intl` already ships one. Falls back to the raw
 *  two-letter code, which is plainer but never fewer options. */
function regionNamer() {
  let dn;
  try {
    dn = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    return (code) => code;
  }
  return (code) => {
    try {
      return dn.of(code) ?? code;
    } catch {
      return code;
    }
  };
}

/** A gym stored in a country that has left the business list (18s): Gym details says so
 *  under the picker, which shows no country for it. null for any other gym. */
export function closedCountryLine(country, orgType) {
  if (typeof country !== 'string' || country.trim() === '' || isServedCountry(country)) return null;
  return `We no longer take businesses in ${regionNamer()(country.trim().toUpperCase())}. If your ${orgWords(orgType).it} is in another country, choose it here.`;
}

/** The country picker's options — built from the SERVER'S OWN supported list.
 *
 *  This is the whole point of the helper. `SUPPORTED_COUNTRIES` is the same
 *  export the API's `currencyForCountry` is built on, so the picker cannot
 *  offer a country that org-create then refuses with "we're not open there
 *  yet". A list sourced from anywhere else — a copy, a fuller ISO list, a
 *  guess — reintroduces exactly that dead end, and it is why `OWED.md` says
 *  this in as many words.
 *
 *  Sorted by the NAME a person reads, not by the code they never see. */
export function countryOptions() {
  const name = regionNamer();
  return SUPPORTED_COUNTRIES.map((value) => ({ value, label: name(value) })).sort((a, b) =>
    a.label.localeCompare(b.label, 'en'),
  );
}

/** The device's IANA zone, or null when the environment cannot say.
 *
 *  NEVER a guess. Assuming a zone is precisely the defect the user-timezone
 *  card was written to fix, and here it would decide what "today" means for a
 *  whole gym's daily figures — permanently, since the value is written into the
 *  org row at creation. */
export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Every IANA zone this runtime knows, with `detected` GUARANTEED to be in it.
 *
 *  The guarantee is measured, not defensive habit: on the Node this repo runs,
 *  `Intl.supportedValuesOf('timeZone')` contains `Asia/Calcutta` and NOT
 *  `Asia/Kolkata`, while Chrome has been recorded reporting `Asia/Calcutta`
 *  from `resolvedOptions()` on this machine. Which member of an alias pair a
 *  runtime calls canonical is not something this code can predict — and a
 *  picker that quietly lacks the user's own zone selects somebody else's
 *  instead, which is the wrong-day-boundary bug arriving through the front
 *  door.
 *
 *  An empty result is a real answer, not an error: the caller renders a plain
 *  text box instead of a picker, and the server validates whatever is typed. */
export function timezoneOptions(detected) {
  let zones;
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = [];
  }
  if (!Array.isArray(zones)) zones = [];
  if (typeof detected === 'string' && detected !== '' && !zones.includes(detected)) {
    return [detected, ...zones];
  }
  return zones;
}

/** Part 3 §2.2: the console shows only the gyms the caller is STAFF of.
 *
 *  A row with `staffRole: null` is somewhere the caller is merely a member —
 *  the server answers 404 to every console read on it (membership is not
 *  staffing), so listing it here would hand an owner a door that opens onto an
 *  error. The member-facing view of "gyms I belong to" is a different screen
 *  and is not built. */
export function manageableOrgs(orgs) {
  return (orgs ?? []).filter((o) => o?.staffRole != null);
}

/** WHAT THE VIEWER MAY DO AT THIS GYM — the one place the console turns an org
 *  row into a set of powers, so no screen has to decide what an absent field
 *  means (T3 round 1 C/H-1).
 *
 *  **Absent is NOT the same as empty and the difference is load-bearing.**
 *  `privileges` is optional on the response for the expand-then-contract reason
 *  every other added field here is (:12660): absent means the api is older than
 *  this bundle, and the honest fallback is **the role's own defaults** — exactly
 *  what shipped before the ticks, and right for every row nobody has ticked.
 *  Falling back to "no powers" would strip a real manager's controls the moment
 *  the web deployed first. An EMPTY ARRAY is a real answer and is returned as
 *  one: somebody who staffs nothing has no powers here.
 *
 *  Mirrors `effectivePrivileges` on the Staff screen, which answers the same
 *  question about SOMEBODY ELSE's row. Both defer to `ROLE_PRIVILEGES` from
 *  `@app/shared` rather than a table written here — a second copy would be a
 *  second answer to "what may a trainer do". */
export function viewerPrivileges(org) {
  if (Array.isArray(org?.privileges)) return org.privileges;
  return ROLE_PRIVILEGES[org?.staffRole] ?? [];
}

/** Whether this person keeps the business's own list (`members.confirm`): Members' list and
 *  its Add and Import, and Leads. */
export function keepsMemberList(privileges) {
  return Array.isArray(privileges) && privileges.includes('members.confirm');
}

/** WHO MAY SEE A REMOVE CONTROL ON THE ROSTER.
 *
 *  Part 3 §4.3's member table ends with the rule verbatim: *"Trainer role:
 *  pre-filtered to their group(s), Remove hidden."* A trainer of a `gym` IS
 *  served the whole roster (:10010) and may read every row on it — what they
 *  may not do is end a membership, and the server already refuses them.
 *
 *  **IT ASKS FOR THE POWER, NOT THE JOB TITLE, AND T3 ROUND 1 IS WHY.** This
 *  read `staffRole === 'owner' || staffRole === 'manager'`, which was the same
 *  answer as the server's for as long as nothing could grant a tick. The ticks
 *  card made those two questions come apart: `removeOrgMember` gates on
 *  `members.remove`, an owner can now tick that onto a trainer, and this screen
 *  went on asking the title — so the tick bought a power with no button
 *  anywhere. :11429's seam, which the server has honoured since :11891,
 *  finally reaching the client.
 *
 *  **Hiding is not the enforcement and is not pretending to be** (R3.3): the
 *  403 stays exactly where it was. This stops a console DRAWING a control it
 *  knows will be refused — and, now, from HIDING one it has been told about. */
export function canRemoveMembers(privileges) {
  return Array.isArray(privileges) && privileges.includes('members.remove');
}

/** DOES THIS ROSTER ROW COST THE GYM A PLACE? — Kd's finding at the staff
 *  re-smoke (:14953): *"when a member is added as a staff there badge should
 *  also show complimentary"*.
 *
 *  He was right, and only about the SCREEN. The gym has charged nothing for a
 *  staff member since :14401 — `claimSeat` excludes them from the count — but
 *  the badge read the `complimentary` flag alone, which is deliberately never
 *  written for staff (it means "did not JOIN"). So a trainer sat on the roster
 *  looking exactly like somebody occupying a paid place, and an owner could not
 *  see which of their places were free.
 *
 *  **THE SERVER DECIDES THIS, NOT THIS FUNCTION** (R3.1). `takesSeat` is
 *  derived by the same rule the seat cap counts with, so the badge and the door
 *  cannot disagree. What is left here is one fallback and it is deliberate:
 *  when the field is ABSENT — an API older than this web build, which
 *  `orgMemberSchema` permits for :12660's expand-then-contract reason — we fall
 *  back to `complimentary`, i.e. exactly what shipped before this card. The
 *  alternative was defaulting to "takes a seat", which during that window would
 *  strip the OWNER's badge and offer a Remove the server refuses.
 *
 *  Answers false for a row it cannot read at all: a badge is a claim, and
 *  claiming a place is free is the direction that costs a gym money. */
export function seatIsFree(member) {
  if (!member || typeof member !== 'object') return false;
  if (typeof member.takesSeat === 'boolean') return member.takesSeat === false;
  return member.complimentary === true;
}

/** The tag on a person in the app who also runs the gym: "Owner", "Staff · Trainer",
 *  "Staff · Front desk" (Kd's 4a-ii click-through: staff looked like members). Null for a
 *  member, and for a row from a server that does not say. */
export function staffTag(member, words) {
  const staff = member?.staff;
  if (!staff || typeof staff !== 'object') return null;
  if (staff.role === 'owner') return staff.coOwner === true ? 'Co-owner' : 'Owner';
  return `Staff · ${staffRoleText(staff.role, staff.roleName, words)}`;
}

/** A role in words: "Owner", "Co-owner" (4b-i), "Manager", "Trainer" ("Coach" at a studio),
 *  or the gym's own. */
export function staffRoleText(role, roleName, words, coOwner = false) {
  if (role === 'owner') return coOwner === true ? 'Co-owner' : 'Owner';
  return roleName || (role === 'manager' ? 'Manager' : words.coachCap);
}

/** REMOVING SOMEBODY WHO ALSO RUNS THE GYM (ROADMAP 4a-ii), or null for a member only
 *  (and for a row from a server that does not say: then Remove stays as it was). Staff
 *  and member are separate: the owner chooses whether they lose the console too; an
 *  owner always stays the owner. Only someone who manages staff is offered it. */
export function staffRemoveView(member, words, viewer = { isOwner: false, userId: null }) {
  const staff = member?.staff;
  if (!staff || typeof staff !== 'object') return null;
  const name = member.displayName;
  const isSelf = viewer.userId !== null && viewer.userId === member.userId;
  // An owner's row (4b-i): the owner's place is theirs alone to give up, a co-owner's the
  // owner's or their own. The server refuses anybody else (`owner_row_locked`).
  if (staff.role === 'owner' && !viewer.isOwner && !isSelf) {
    return { isOwner: true, locked: true, staffLine: `Only the owner can remove ${name} from the app.`, tickLabel: null, keepLine: null, goLine: null };
  }
  if (staff.role === 'owner' && staff.coOwner !== true) {
    return {
      isOwner: true,
      staffLine: `${name} owns this ${words.it}. They stay the owner and keep the console.`,
      tickLabel: null,
      keepLine: null,
      goLine: null,
    };
  }
  if (staff.role === 'owner' && isSelf) {
    return {
      isOwner: false,
      staffLine: `You're a co-owner of this ${words.it}.`,
      tickLabel: 'Also leave the staff',
      keepLine: 'You stay a co-owner and can still open the console.',
      goLine: "You stop being a co-owner and can't open the console any more.",
    };
  }
  if (staff.role === 'owner') {
    return {
      isOwner: false,
      staffLine: `${name} is a co-owner of this ${words.it}.`,
      tickLabel: `Also remove ${name} from staff`,
      keepLine: 'They stay a co-owner and can still open the console. You can change this on the Staff tab.',
      goLine: "They stop being a co-owner and can't open the console any more.",
    };
  }
  const role = staff.roleName || (staff.role === 'manager' ? 'manager' : words.coach);
  return {
    isOwner: false,
    staffLine: `${name} is also staff here (${role}).`,
    tickLabel: `Also remove ${name} from staff`,
    keepLine: `They keep their staff access and can still open the console. You can change this on the Staff tab.`,
    goLine: `They lose their staff access too and can't open the console any more.`,
  };
}

/** The org with this slug, or null. The console's URLs are `/console/:orgSlug`
 *  (Part 3 §3.1) while the API is keyed by uuid, so the slug is resolved
 *  against the caller's own org list — which means an unknown slug and a gym
 *  the caller does not staff are indistinguishable here, exactly as the server
 *  intends them to be. */
export function findOrgBySlug(orgs, slug) {
  return manageableOrgs(orgs).find((o) => o.slug === slug) ?? null;
}

/** Can a member actually join with this code RIGHT NOW?
 *
 *  The three refusals mirror the join path's, statement for statement (paused ·
 *  expired · uses at max_uses). A console that printed a code under "share this
 *  with your members" when the server will refuse it is promising something
 *  untrue, which is the severity rule's own example.
 *
 *  `now` is injected so a test does not race the clock. A malformed
 *  `expiresAt` compares false and leaves the code live — the server writes ISO
 *  instants, and guessing that an unreadable date means "expired" would take a
 *  working code away from a gym. */
export function codeState(code, now = Date.now()) {
  if (!code) return { live: false, reason: 'unknown', label: 'Unknown' };
  if (code.paused) return { live: false, reason: 'paused', label: 'Paused' };
  const expiresAt = code.expiresAt == null ? null : new Date(code.expiresAt).getTime();
  if (expiresAt !== null && !Number.isNaN(expiresAt) && expiresAt <= now) {
    return { live: false, reason: 'expired', label: 'Expired' };
  }
  // `joined` is people who are IN through this code, which is what the server
  // measures the limit against (Kd's smoke, 2026-08-21) — the old `uses` counter
  // kept a code "fully used" after the people it let in had left.
  if (code.maxUses != null && code.joined >= code.maxUses) {
    return { live: false, reason: 'exhausted', label: 'Fully used' };
  }
  return { live: true, reason: null, label: 'Active' };
}

/** What to print for "how many members", given ONE page of the cursor walk.
 *
 *  With `nextCursor` set, the rows in hand are not the whole roster, so the
 *  length of `items` is not the member count — printing it as one would put a
 *  wrong number in front of a gym owner. A bound is the honest thing to say. */
export function memberCountLabel(page, orgType) {
  if (!page || !Array.isArray(page.items)) return null;
  const words = orgWords(orgType);
  const n = page.items.length;
  if (page.nextCursor != null) return `${n}+ ${words.people}`;
  return n === 1 ? `1 ${words.person}` : `${n} ${words.people}`;
}

/** "3 people waiting", from the SERVER'S exact count.
 *
 *  It takes a number and not a page, deliberately: `pendingCount` is a count
 *  over the whole queue, and the moment this function could see `items` a later
 *  edit could reach for `items.length` — which says "3 people waiting" on a
 *  page of 3 out of 90. The type is the guard.
 *
 *  A non-number is null rather than zero: "nobody is waiting" is a claim, and a
 *  reader that could not read the count has no business making it. */
export function waitingCountLabel(pendingCount) {
  if (typeof pendingCount !== 'number' || !Number.isFinite(pendingCount)) return null;
  const n = Math.max(0, Math.trunc(pendingCount));
  return n === 1 ? '1 person waiting' : `${n} people waiting`;
}

/** How many people have JOINED, as opposed to how many memberships exist.
 *
 *  An owner who trains at their own gym holds a membership (an ordinary seat since
 *  §10.4; a complimentary one before), so a brand-new gym can have one membership and
 *  nobody has joined it. Returns null when the page is truncated, because then the
 *  answer is not knowable from what is in hand. */
export function joinedCount(page) {
  if (!page || !Array.isArray(page.items)) return null;
  if (page.nextCursor != null) return null;
  return page.items.filter((m) => m?.complimentary !== true && m?.staff?.role !== 'owner').length;
}

/** "Do you train here too?" on Create your organisation (spec Part 3 §10.4): yes gives
 *  the owner the member app on one of the places, no the console only. */
export function trainsHereChoices(orgType) {
  const words = orgWords(orgType);
  return {
    question: 'Do you train here too?',
    options: [
      {
        value: true,
        label: 'Yes, I train here too',
        hint: `You get the member app on your phone. It takes one of your ${words.people}' places, like any ${words.person}.`,
      },
      {
        value: false,
        label: 'No, I only run it',
        hint: `You get the console only. You can add yourself later from ${words.peopleCap}.`,
      },
    ],
  };
}

/** Said wherever the city is missing: New business, and Gym details when one is emptied. */
export const cityNeededWords = (orgType) => `Type the city your ${orgWords(orgType).it} is in.`;

/** What New business still needs, as one sentence about the first thing missing from the top of the page; null when Create
 *  can be pressed. Create is off exactly while this says something, so a button that is off always has its reason beside it. */
export function newBusinessMissing({ name, city, country, mobile, timezone, zonesListed, trainsHere, agreed }, orgType) {
  const { it } = orgWords(orgType);
  if (name.trim() === '') return `Type your ${it}'s name.`;
  if (city.trim() === '') return cityNeededWords(orgType);
  if (country === '') return `Choose the country your ${it} is in.`;
  if (country === 'IN' && mobile.trim() === '') return 'Type your mobile number.';
  if (country === 'IN' && normaliseIndianMobile(mobile) === null) return 'Check your mobile number.';
  if (timezone.trim() === '') return zonesListed ? 'Choose your timezone.' : 'Type your timezone, for example America/Chicago.';
  if (trainsHere === null) return 'Choose whether you train here too.';
  return agreed ? null : 'Tick the box above to agree.';
}

/** T3 L-4: WHICH code the console puts on screen under "Join code".
 *
 *  The list is oldest-first, so `codes[0]` is the gym's original "Front Desk"
 *  code. That is right today — it is the only one — and becomes wrong the moment
 *  rotate/expire lands, because a rotated gym would keep showing the RETIRED
 *  code to hand out. The first LIVE code is the honest answer.
 *
 *  Falls back to the oldest when none is live, deliberately: a gym whose only
 *  code is paused must still SEE it, with the paused state on it, rather than
 *  being told it has no code at all. */
export function codeToShow(codes, now = Date.now()) {
  const list = Array.isArray(codes) ? codes : [];
  return list.find((c) => codeState(c, now).live) ?? list[0] ?? null;
}

/** T3 L-5: "1 member" sitting directly above "Nobody has joined yet" is two true
 *  sentences that read as a contradiction. Both are right — the one membership
 *  is the owner's own complimentary seat (§4.0 step 6) — so the fix is to say
 *  WHOSE it is, not to change either number.
 *
 *  ROUND 2 Low-3: "(you)" USED TO BE INFERRED, and an inference on screen is a
 *  claim. The first version printed it whenever the single membership was
 *  complimentary, which is true today only because the sole `INSERT INTO
 *  gym_staff` in the tree writes `owner` (`repo.ts:160`, grep-verified) — so the
 *  only person who can reach this screen IS the person that seat belongs to.
 *  **The day a staff-invite route lands, a manager opening a new gym would read
 *  "1 member (you)" about somebody else's seat.** Same latent shape as the L-3
 *  finding this round already fixed on the argument that a screen unable to
 *  express an API guarantee is the client half of the same defect.
 *
 *  So the viewer is now PASSED IN and compared, and the claim is checked rather
 *  than deduced. An unknown viewer falls back to the plain count: "1 member" is
 *  true for everybody, and saying less is the only safe direction here. */
export function memberCountLine(page, viewerUserId = null, orgType = undefined) {
  const label = memberCountLabel(page, orgType);
  if (label === null) return null;
  const items = Array.isArray(page?.items) ? page.items : [];
  // TRUNCATION GUARD, and it is here because REMOVING IT SHIPPED A DEFECT.
  // The first version of this fix keyed on `joinedCount(page) === 0`, which is
  // null on a truncated page and so fell through; the round-2 rewrite dropped
  // that and would have printed "1 member (you)" on a page-of-one out of a
  // roster of hundreds — a wrong number, which is the thing this whole file
  // exists to prevent. The existing "leaves every other case exactly as it was"
  // test caught it (:6277's class: a fix creating a defect).
  const whole = page?.nextCursor == null;
  const only = whole && items.length === 1 ? items[0] : null;
  const isViewersOwnSeat = only != null && typeof viewerUserId === 'string' && only.userId === viewerUserId;
  return isViewersOwnSeat ? `1 ${orgWords(orgType).person} (you)` : label;
}

/** T3 L-6: the database's own words are not the screen's words. `org_type` and
 *  `role` are stored vocabularies (Part 3 §2.1/§2.2); printing `gym` or `owner`
 *  raw is the schema leaking onto a page a gym owner reads.
 *
 *  Unknown values fall back to the raw string rather than to a guess — a role
 *  this app does not know about is better shown as itself than relabelled. */
const ORG_TYPE_WORDS = {
  gym: 'Gym',
  studio: 'Boutique studio',
  crossfit_box: 'CrossFit',
  yoga_studio: 'Yoga studio',
  pilates_studio: 'Pilates studio',
  personal_trainer: 'Personal trainer',
  clinic: 'Clinic',
};
const ROLE_WORDS = { owner: 'Owner', manager: 'Manager' };

export function orgTypeLabel(orgType) {
  return Object.hasOwn(ORG_TYPE_WORDS, orgType ?? '') ? ORG_TYPE_WORDS[orgType] : (orgType ?? '');
}

/** WHAT SOMEBODY'S JOB IS CALLED HERE — and the third role's name follows the
 *  ORG TYPE (Part 3 §2.2: gym Trainer, studio Coach; roadmap 2b puts a personal
 *  trainer's assistant on the studio's side, with the clients).
 *
 *  `owner` and `manager` are the same word everywhere, so only `trainer` is
 *  looked up. **The org type is passed in and never guessed**: a missing one
 *  yields the gym's word, which is what every console said before this card and
 *  is right for the type that is not a variation of anything. */
export function roleLabel(role, orgType, coOwner = false) {
  if (role === 'owner' && coOwner === true) return 'Co-owner';
  if (role === 'trainer') return orgWords(orgType).coachCap;
  return Object.hasOwn(ROLE_WORDS, role ?? '') ? ROLE_WORDS[role] : (role ?? '');
}

/** A join date, in the VIEWER's own locale.
 *
 *  The locale argument is deliberately left `undefined`. Four sites in this app
 *  force `'en-IN'` or `'en-US'` on every user on earth and have their own owed
 *  line naming each of them; this is not the place to add a fifth. */
export function formatJoinedAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** WHY A MEMBER IS NOT ON THE GYM'S LIST, in the gym's words (ROADMAP 3a-vi-b), from
 *  the server's `offList`: the reason, the other name on their address if there is
 *  one and that member's record (for "Open their details", 5b-v-c), and what the button
 *  that puts it right says. Null when they are not off it. */
export function offListView(offList) {
  if (!offList) return null;
  const reason =
    offList.reason === 'taken_off' && offList.at
      ? `taken off ${formatJoinedAt(offList.at)}`
      : offList.reason === 'never_listed'
        ? 'not on any list you have imported'
        : 'was on an earlier list';
  return {
    line: `Not on your list · ${reason}`,
    // A record with no name still holds the address (round one of 5b-v-c, L4).
    sameEmail: offList.sameEmailName
      ? `${offList.sameEmailName} on your list has the same email`
      : offList.sameEmailEntryId
        ? 'Someone on your list has the same email'
        : null,
    sameEmailEntryId: offList.sameEmailEntryId ?? null,
    // Only their own record taken off can be put back; otherwise a record is made.
    button: offList.reason === 'taken_off' ? 'Put back on your list' : 'Add to your list',
  };
}

/** The label of the code somebody joined through — Part 3 §2.1's group
 *  mechanism. Nullable in the contract, so an em dash rather than a fabricated
 *  "Front Desk". */
export function groupLabelText(member) {
  const label = member?.groupLabel;
  return typeof label === 'string' && label !== '' ? label : '—';
}

/** Part 3 §4.0 step 1's org-type picker — Kd's five kinds of business
 *  (2026-10-16, ROADMAP 5f). A clinic (2026-08-18) and a trainer working alone
 *  (2026-10-16) are absent, and the create schema is narrowed to match, so an
 *  added option here would be refused by the server. */
export const ORG_TYPE_CHOICES = [
  { value: 'gym', label: 'Gym', hint: 'A gym or fitness centre with members' },
  { value: 'studio', label: 'Boutique studio', hint: 'Small group classes with clients' },
  { value: 'crossfit_box', label: 'CrossFit', hint: 'Coached classes with members' },
  { value: 'yoga_studio', label: 'Yoga studio', hint: 'Yoga classes with members' },
  { value: 'pilates_studio', label: 'Pilates studio', hint: 'Mat and reformer classes with clients' },
];

/** THE WORDS EVERY ORG-TYPE SENTENCE IS BUILT FROM — and they live in
 *  `@app/shared`, not here.
 *
 *  They started in this file for the create screen alone (a trainer has
 *  CLIENTS, not members — Kd 2026-09-07: *"a trainer's clients join by code
 *  like members"*). Roadmap item 2b takes them to every other screen, and the
 *  SERVER speaks too: the join door's refusals are the API's sentences, printed
 *  verbatim by `JoinGymPanel`. Two tables would be two answers to "what is this
 *  place called", so there is one, and this is a re-export of it. */
export { orgWords };

/** THE CLOCK'S WORDS LIVE IN `utils/joinClock.js` and are re-exported here.
 *
 *  T3 round 1, Low-7: they were written in this file and the member's DASHBOARD
 *  card imported them from it, which says the wrong thing about what depends on
 *  what. Moved rather than duplicated — one function for both screens is what
 *  stops the gym's queue and the member's card quoting different deadlines for
 *  one request. The re-export keeps this module's own consumers (and its tests)
 *  pointing at one name. */
export { expiresInLabel, nudgedLabel, waitingForLabel } from '../../utils/joinClock';
