import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { initialsOf } from './memberListPeople';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { codesRetired, orgService, errorText, errorStatus } from '../../api/orgsApi';
import { readOnlyQueueNote } from './billingView';
import {
  expiresInLabel,
  nudgedLabel,
  waitingCountLabel,
  waitingForLabel,
} from './consoleView';
import { avatarClass } from './personTone';

// WHO IS WAITING TO JOIN — the front desk's half of the door (Kd ruling
// 2026-08-19: typing a code applies, it does not join).
//
// IT LIVES ON THE MEMBERS SCREEN AND NOT IN A TAB OF ITS OWN. Part 3 §3.1 fixes
// the console's nav at six sections and this is none of them; §4.3 gives the
// Members screen the job of "the 30-second walk-in join", which is exactly this
// list. The layout shows only sections that are BUILT, so inventing a seventh
// tab would be the first promise on that rail nothing stands behind.
//
// THE COUNT IS THE SERVER'S, NEVER `items.length`. `pendingCount` is an exact
// count over the whole queue; a page of 3 out of 90 printing "3 people waiting"
// is a wrong number in front of a gym owner, which is the one thing the
// severity rule names outright.
//
// THE CLOCK IS THE SERVER'S AND THE SCREEN ONLY READS IT (:11385, step 3).
// Every row says how long somebody has waited, when their request runs out, and
// whether they have asked again — and "Needs a decision" is the `gymNotifiedAt`
// column verbatim, i.e. the SAME fact the expiry statement consults before it
// may delete anything. Deriving that mark from the dates here instead would put
// a second opinion on screen about whether the gym was warned.
//
// NOTHING ON THIS SCREEN CLAIMS A MESSAGE WAS SENT. No email exists in this
// product and there is no web push, so a member's nudge ARRIVES HERE and
// nowhere else, and the wording says what they did rather than what we
// delivered.
//
// A TRAINER SEES NOTHING HERE, SILENTLY. Confirming is owner-and-manager
// (§2.2's remove/restore row, and Kd's "ok only owner and manager"), so the
// server answers 403 — and a console must not draw a control it will then be
// refused. Hiding is not the enforcement; the server already refused. Any OTHER
// failure DOES show, with a retry, because "we couldn't check" and "you may not
// see this" are different sentences and only one of them is about a connection.

function ApplicantRow({ applicant, busy, readOnly, onConfirm, onReject }) {
  // THE CLOCK, ON THE ROW. Every piece of it is derived from a field the SERVER
  // sent; the screen works nothing out for itself, so it cannot quote a
  // deadline the sweep disagrees with.
  const waiting = waitingForLabel(applicant.appliedAt);
  // **AND THE DEADLINE GOES WHEN THE GYM HAS NO PLAN, because the sweep no
  // longer acts on it** (:25092 §1(a); the expiry's `gymOnPlan` guard). `Expires
  // in 11 days` and `Due to expire` are both FALSE for a held row, and they sat
  // one line under `readOnlyQueueNote` — *"The people waiting keep their
  // place."* — contradicting it in the same viewport. :5807's class, found by
  // T3 round 1 on this card.
  //
  // **`readOnly` IS THE RIGHT QUESTION AND NOT AN APPROXIMATION OF ONE**: it is
  // `consoleIsReadOnly(org)`, i.e. the server's own `consoleReadOnly`, which is
  // `!gymHasLivePlan` over §4.1's three live statuses — the SAME rule the
  // expiry's guard reads. So it is true exactly when the sweep is holding the
  // row, and it is already on this component driving both greyed taps.
  //
  // **`waiting` STAYS.** How long somebody has been waiting is true whatever the
  // gym's plan is doing, and on a held row it is the only honest clock left —
  // the mirror of `GymMembershipCard`'s waiting card, which drops the countdown
  // and keeps the headline. This is the THIRD applicant-deadline surface; the
  // card's own claim that the countdown "is replaced wherever it appears" was a
  // stated limit nobody sourced, which is :25092 §2's recorded lesson repeating
  // inside the commit that recorded it.
  const expiring = readOnly ? null : expiresInLabel(applicant.expiresAt);
  const nudged = nudgedLabel(applicant.nudgedAt);
  // "NEEDS A DECISION" IS THE `gymNotifiedAt` COLUMN AND NOTHING ELSE — the
  // same fact the expiry statement reads before it may touch this row. A mark
  // computed here from the dates instead would be a second opinion about
  // whether the gym was warned, and the two could disagree on exactly the rows
  // where it matters.
  const flagged = typeof applicant.gymNotifiedAt === 'string';

  return (
    <li
      className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3.5 md:px-5 border-t first:border-t-0"
      style={{ borderColor: 'var(--line)' }}
      data-testid="applicant-row"
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span className={avatarClass(applicant.displayName, 'c-avatar-sm c-avatar-md flex-shrink-0')} aria-hidden="true">
          {initialsOf(applicant.displayName)}
        </span>
        <div className="flex flex-col gap-0.5 flex-1 min-w-0">
          <span className="c-s15 c-w6 c-t1 c-ell">{applicant.displayName}</span>
          {/* Under the name and never beside it, so the tag never cuts a name short. */}
          {flagged ? <span className="c-tag c-tag-warn self-start">Needs a decision</span> : null}
          {/* KD RULING 2026-08-21 — THE CODE'S LABEL IS OFF THIS ROW.
              He raised it during the clock smoke ("Front Desk" on every row) and
              was told what it is for: Part 3 §2.1's group mechanism, the thing
              that tells a big gym which desk, class or campaign somebody came
              through. He then ruled names off join codes altogether — *"this kind
              of names not needed men"* — which settles it, because EVERY code now
              carries the same default label and the field can no longer
              distinguish anything. It was noise while a gym had one code; it is
              noise permanently until names come back.
              **The no-removal rule's AUTHORISED path**: an explicit ruling against
              a cited cost. `groupLabelText` and the roster's own column are
              UNTOUCHED (R1.1) — this is the row he named. */}
          <span className="c-s14 c-t2">{[waiting, expiring].filter(Boolean).join(' · ')}</span>
          {nudged !== null ? (
            <span className="c-s14 c-w6" style={{ color: 'var(--warn)' }}>
              {nudged}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || readOnly}
          className="c-btn c-btn-soft"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Confirm
        </button>
        {/* REFUSING IS GREYED TOO, AND THAT IS NOT AN OVERSIGHT. Both taps are
            among the twelve doors the server closed (:23711) — `members.confirm`
            gates confirm AND reject — so a live "Not this person" would be the
            same 409 wearing a kinder label. It is also the right product answer:
            a gym that cannot let anybody in should not be tidying its queue
            either, because the person it turns away now cannot re-apply into a
            gym that is still lapsed. */}
        <button
          type="button"
          onClick={onReject}
          disabled={busy || readOnly}
          className="c-btn c-btn-s"
        >
          Not this person
        </button>
      </div>
    </li>
  );
}

export default function ApplicationsQueue({
  gymId,
  orgType,
  readOnly = false,
  onRosterChanged,
}) {
  const [state, setState] = useState({
    loading: true,
    error: null,
    forbidden: false,
    items: [],
    nextCursor: null,
    pendingCount: 0,
  });
  const [attempt, setAttempt] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    if (gymId === null) return undefined;
    let cancelled = false;
    orgService
      .getApplications(gymId, { limit: 50 })
      .then((res) => {
        if (cancelled) return;
        setState({
          loading: false,
          error: null,
          forbidden: false,
          items: res.data?.items ?? [],
          nextCursor: res.data?.nextCursor ?? null,
          pendingCount: res.data?.pendingCount ?? 0,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        // The refusal is RECORDED like any other failure and the `forbidden`
        // flag is what decides whether it is ever drawn. Suppressing it here as
        // well was the first draft, and the mutation audit showed the two
        // guards masking each other: with both in place, deleting either
        // changed nothing observable, so neither could be caught failing.
        // One of them does the work now (:5104 F5 — a protection that cannot
        // fail is the same defect with a comment on it).
        setState({
          loading: false,
          error: errorText(err, "We couldn't check who's waiting to join."),
          // Join codes switched off (ROADMAP 3c) is drawn as nothing, like a refusal.
          forbidden: errorStatus(err) === 403 || codesRetired(err),
          items: [],
          nextCursor: null,
          pendingCount: 0,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [gymId, attempt]);

  const refresh = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  // `changesRoster` is only true for CONFIRM. Refusing somebody adds nobody to
  // the member list, and re-reading it anyway would flash "Loading members…"
  // underneath a tap that changed nothing there — a screen implying something
  // moved when it did not.
  const decide = async (applicationId, call, changesRoster) => {
    setBusyId(applicationId);
    setActionError(null);
    try {
      await call();
      // The row leaves the list and the count follows it, so the two cannot
      // disagree while the page sits there. Both taps are idempotent
      // server-side, so a double press costs nothing.
      setState((prev) => ({
        ...prev,
        items: prev.items.filter((a) => a.id !== applicationId),
        pendingCount: Math.max(0, prev.pendingCount - 1),
      }));
      if (changesRoster) onRosterChanged();
    } catch (err) {
      // The server's own sentence, and some of them carry a number this screen
      // could not know — "Your plan covers 3 members and they are all taken.
      // Add a seat, then confirm again — this person is still waiting." The
      // refresh puts the true state back on screen underneath it.
      setActionError(errorText(err, "That didn't go through. Please try again."));
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const loadMore = async () => {
    if (gymId === null || state.nextCursor === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await orgService.getApplications(gymId, { limit: 50, cursor: state.nextCursor });
      setState((prev) => ({
        ...prev,
        items: [...prev.items, ...(res.data?.items ?? [])],
        nextCursor: res.data?.nextCursor ?? null,
        // The count comes back with every page and is the whole-queue figure,
        // so taking the newest reading keeps it honest as people are confirmed
        // elsewhere while this list is open.
        pendingCount: res.data?.pendingCount ?? prev.pendingCount,
      }));
    } catch (err) {
      setActionError(errorText(err, "We couldn't load any more."));
    } finally {
      setLoadingMore(false);
    }
  };

  // A trainer, or a gym with nobody waiting: no section at all. Nothing false
  // is said by its absence, and an empty "nobody is waiting" panel on every
  // roster would be a permanent reminder of a thing that mostly does not
  // happen.
  //
  // THIS LINE IS THE WHOLE GUARANTEE and it is ORDERED ABOVE the error branch
  // on purpose: a trainer's 403 is recorded like any other failure, and this is
  // what stops it being drawn at them. Delete it and the Members screen tells a
  // trainer "Your role doesn't allow that" over a roster they are perfectly
  // entitled to read — which is what mutant J11 measures.
  if (state.forbidden) return null;
  if (state.loading) return <ConsoleLoading label="Checking who's waiting…" newLook />;
  if (state.error !== null) return <ConsoleFailed message={state.error} onRetry={refresh} newLook />;
  if (state.items.length === 0 && state.pendingCount === 0) return null;

  return (
    <section className="c-card c-waiting overflow-hidden" aria-labelledby="waiting-title" data-testid="waiting-to-join">
      <div className="flex flex-col gap-1 px-4 pt-4 pb-3 md:px-5">
        <h2 id="waiting-title" className="c-h3">
          Waiting to join
        </h2>
        {/* THE INSTRUCTION IS WHAT GOES, and the COUNT is what stays. "Confirm
            the ones you recognise" over a queue whose Confirm answers 409 is the
            console telling somebody to press a dead button — so on a lapsed gym
            the count is stated plainly and the reason takes the next line, as
            its own sentence rather than spliced into this one. */}
        <p className="c-s14 c-t2">
          {waitingCountLabel(state.pendingCount)}
          {readOnly ? null : ' — confirm the ones you recognise.'}
        </p>
        {/* THE ONE THING THIS CARD OWES THE PEOPLE IN THE LIST (:23928's Low-5).
            A lapsed gym's queue is a dead end — they applied, nobody can let
            them in, and until today the console said nothing about it. It is
            drawn only where there IS a queue, because with nobody waiting there
            is nobody for the sentence to be about and §4.2's strip overhead
            already says the gym has no plan. */}
        {readOnly ? (
          <p className="c-s14 c-w6" style={{ color: 'var(--bad)' }}>
            {readOnlyQueueNote(orgType)}
          </p>
        ) : null}
      </div>

      {actionError !== null ? (
        <div className="px-4 pb-3 md:px-5">
          <ConsoleFailed message={actionError} onRetry={refresh} newLook />
        </div>
      ) : null}

      <ul className="border-t" style={{ borderColor: 'var(--line)' }}>
        {state.items.map((a) => (
          <ApplicantRow
            key={a.id}
            applicant={a}
            busy={busyId === a.id}
            readOnly={readOnly}
            onConfirm={() => decide(a.id, () => orgService.confirmApplication(gymId, a.id), true)}
            onReject={() => decide(a.id, () => orgService.rejectApplication(gymId, a.id), false)}
          />
        ))}
      </ul>

      {state.nextCursor !== null ? (
        <div className="px-4 py-3 md:px-5 border-t" style={{ borderColor: 'var(--line)' }}>
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="c-btn c-btn-s"
          >
            {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {loadingMore ? 'Loading…' : 'Show more'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
