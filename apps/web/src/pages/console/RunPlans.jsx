import { useCallback, useEffect, useId, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { errorCode, errorStatus, errorText } from '../../api/orgsApi';
import { runPlansService } from '../../api/runPlansApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { Field } from './ClassFields';
import { GivenSection } from './MealPlanGiving';
import PlanTabs from './PlanTabs';
import { placeFor } from './consolePlaces';
import { DAY_NAMES, PLAN_WORDS, byLine, giveWordsFor, givenLine } from './mealPlansView';
import {
  C25K_COUNT, COUNT_ROWS, EFFORTS, GYM_RUN_NOTE_MAX, GYM_RUN_PLAN_NAME_MAX, GYM_RUN_PLAN_WEEKS_MOST, REP_DISTANCE_ROWS, REP_TIME_ROWS, REST_ROWS, RUN_KINDS,
  RUN_PLAN_WORDS, STARTS, TIME_ROWS, UNITS, WARM_ROWS, c25kName, distanceRows, distanceText, effortLine, isRunDay, minutes, repText, runAs, runParts, runTitle,
  runsCount, seconds, tooLongDays, weeksCount,
} from './runPlansView';
import { useConsoleOrg } from './useConsoleOrg';
import { orgWords, viewerPrivileges } from './consoleView';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import EmptyPage from '../../components/console/EmptyPage';

// RUN PLANS: the run plans a gym gives its members (ROADMAP Stage 2 24c; spec Part 6 §16.6), a tab of
// Fitness plans beside Meal plans. A plan starts from Couch to 5K, a 5K, 10K or half-marathon builder, or
// blank; its weeks are written a day at a time, each run with its effort and the coach's note; weeks are
// copied, added and taken out; it is given to members as a meal plan is. `plans.manage`'s; the server
// refuses anyone else whatever this screen shows.

const newId = () => globalThis.crypto.randomUUID();
const GIVE = giveWordsFor('run');

function Notice({ notice, error }) {
  return (
    <>
      {notice !== null ? (
        <p className="c-s14 c-w6" role="status" style={{ color: 'var(--good)' }}>
          {notice}
        </p>
      ) : null}
      {error !== null ? (
        <p className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      ) : null}
    </>
  );
}

function Page({ children }) {
  return <div className="c-page">{children}</div>;
}

/** Read again when staff come back to the window: another member of staff may have changed it. */
function useReadOnReturn(load) {
  useEffect(() => {
    load();
    const shown = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', shown);
    return () => document.removeEventListener('visibilitychange', shown);
  }, [load]);
}

/** Radio buttons in a row, each a label a finger can hit. */
function Choice({ legend, options, value, onChange, disabled }) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="c-label">{legend}</legend>
      <div className="flex flex-wrap gap-x-5">
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2 c-s15 c-t1" style={{ minHeight: 44 }}>
            <input type="radio" name={name} checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A list to pick from, under its label. A value the list does not offer (a ready-made plan's 3.3 km, or a
 *  run after the units changed) is added in its place, so the list always shows the run as it is. */
function Pick({ label, value, rows, shown, onChange, disabled, width = 200 }) {
  const id = useId();
  const all = rows.includes(value) ? rows : [...rows, value].sort((a, b) => a - b);
  return (
    <div className="c-field">
      <label className="c-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="c-input" style={{ maxWidth: width }} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {all.map((r) => (
          <option key={r} value={r}>
            {shown(r)}
          </option>
        ))}
      </select>
    </div>
  );
}

function NewPlanBox({ gymId, onMade, onClose }) {
  const [name, setName] = useState('');
  const [start, setStart] = useState('c25k');
  const [id] = useState(newId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const create = async () => {
    if (name.trim() === '') {
      setError('Give the plan a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onMade(await runPlansService.create(gymId, id, name.trim(), start));
    } catch (err) {
      setError(errorText(err, "We couldn't make this plan. Please try again."));
      setSaving(false);
    }
  };
  const radio = useId();
  return (
    <section className="c-card p-5 flex flex-col gap-4" data-testid="new-run-plan">
      <h2 className="c-s16 c-w6 c-t1">New run plan</h2>
      <Field label="Name">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          maxLength={GYM_RUN_PLAN_NAME_MAX}
          disabled={saving}
          className="c-input"
          placeholder="5K starter"
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="c-label">{RUN_PLAN_WORDS.startLabel}</legend>
        {STARTS.map((s) => (
          <label key={s.start} className="flex items-start gap-3 c-t1" style={{ minHeight: 44 }}>
            <input type="radio" name={radio} className="mt-1" checked={start === s.start} disabled={saving} onChange={() => setStart(s.start)} />
            <span className="flex flex-col">
              <span className="c-s15 c-w6">{s.name}</span>
              <span className="c-s14 c-t2">{s.line}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Notice notice={null} error={error} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={create} disabled={saving} className="c-btn c-btn-p">
          {saving ? 'Creating…' : 'Create plan'}
        </button>
        <button type="button" onClick={onClose} disabled={saving} className="c-btn c-btn-quiet">
          Cancel
        </button>
      </div>
    </section>
  );
}

function PlanList({ org, gymId, readOnly, words, notice: startNotice }) {
  const { orgSlug } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, error: null, refused: false, plans: null });
  const [adding, setAdding] = useState(false);
  const load = useCallback(
    () =>
      runPlansService.list(gymId).then(
        (list) => setState({ loading: false, error: null, refused: false, plans: list.plans }),
        (err) => setState((s) => ({ loading: false, error: errorText(err, "We couldn't load your run plans."), refused: errorStatus(err) === 403, plans: s.plans })),
      ),
    [gymId],
  );
  useReadOnReturn(load);
  const plans = state.plans;

  return (
    <Page>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between min-w-0">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Fitness plans</h1>
          <p className="c-sub">{PLAN_WORDS.pageSub(words)}</p>
        </div>
        {!readOnly && !state.refused && plans !== null && !adding ? (
          <button type="button" onClick={() => setAdding(true)} className="c-btn c-btn-p self-start md:self-auto">
            <Plus aria-hidden="true" className="w-[18px] h-[18px]" />
            New run plan
          </button>
        ) : null}
      </header>
      <PlanTabs on="run" />
      {readOnly && !state.refused ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{readOnlyNote(org?.orgType)}</p>
        </section>
      ) : null}
      {state.refused ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{PLAN_WORDS.refused}</p>
        </section>
      ) : (
        <>
          {adding ? (
            <NewPlanBox
              gymId={gymId}
              onClose={() => setAdding(false)}
              onMade={(plan) => navigate(`/console/${orgSlug}/plans/runs/${plan.id}`, { state: { notice: RUN_PLAN_WORDS.created(plan.name) } })}
            />
          ) : null}
          <Notice notice={startNotice} error={null} />
          {state.loading ? <ConsoleLoading label="Loading your run plans…" newLook /> : null}
          {!state.loading && plans === null ? <ConsoleFailed message={state.error} onRetry={load} newLook /> : null}
          {plans !== null && plans.length === 0 && !adding ? (
            <section className="c-card p-5 md:p-6">
              <EmptyPage page="plans" words={readOnly ? 'No run plans yet.' : RUN_PLAN_WORDS.none} />
            </section>
          ) : null}
          {plans !== null && plans.length > 0 ? (
            <section className="flex flex-col gap-3" aria-label="Run plans">
              <h2 className="c-s15 c-w6 c-t1">{`Run plans (${String(plans.length)})`}</h2>
              <ul className="flex flex-col gap-3">
                {plans.map((p) => (
                  <li key={p.id} className="c-card p-4 md:p-5 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                      <Link to={`/console/${orgSlug}/plans/runs/${p.id}`} className="c-s16 c-w6 c-lk">
                        {p.name}
                      </Link>
                      <p className="c-s14 c-t2">{`${weeksCount(p.weeks)} · ${runsCount(p.runs)} · ${byLine(p, org.timezone)}`}</p>
                      <p className="c-s14 c-t2" data-testid="plan-given">{givenLine(p, words)}</p>
                    </div>
                    <Link to={`/console/${orgSlug}/plans/runs/${p.id}`} className="c-btn c-btn-s c-btn-sm self-start md:self-auto">
                      Open
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </Page>
  );
}

const sameRun = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** One day's box, under its row: a rest day or a kind of run; its distance or time, or its warm-up, repeats
 *  and cool-down, or its Couch to 5K run; its effort; the coach's note; and Save. */
function DayBox({ dayName, start, units, busy, leaving, onSave, onClose, onDirty, onLeave, onStay }) {
  const [run, setRun] = useState(start);
  const noteId = useId();
  const dirty = !sameRun(run, start) && run !== null;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const set = (change) => setRun((r) => ({ ...r, ...change }));
  const parts = runParts(run);
  const timed = run !== null && (run.kind === 'easy' || run.kind === 'long') && 's' in run.go;
  const repTimed = run !== null && (run.kind === 'steady' || run.kind === 'fast') && 's' in run.reps.each;
  return (
    <div className="c-callout flex flex-col gap-4" data-testid="day-box" role="group" aria-label={dayName}>
      <Choice legend="Type of run" options={RUN_KINDS.map((k) => ({ value: k.kind, label: k.name }))} value={run?.kind ?? null} disabled={busy} onChange={(k) => setRun(runAs(k, run, units))} />
      {run !== null && (run.kind === 'easy' || run.kind === 'long') ? (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <Choice
            legend="How long"
            options={[{ value: 'm', label: 'Distance' }, { value: 's', label: 'Time' }]}
            value={timed ? 's' : 'm'}
            disabled={busy}
            onChange={(v) => set({ go: v === 's' ? { s: run.kind === 'long' ? 3600 : 1800 } : { m: run.kind === 'long' ? distanceRows(units)[18] : distanceRows(units)[8] } })}
          />
          {timed ? (
            <Pick label="Time" value={run.go.s} rows={TIME_ROWS} shown={minutes} disabled={busy} onChange={(s) => set({ go: { s } })} />
          ) : (
            <Pick label="Distance" value={run.go.m} rows={distanceRows(units)} shown={(m) => distanceText(m, units)} disabled={busy} onChange={(m) => set({ go: { m } })} />
          )}
        </div>
      ) : null}
      {run !== null && (run.kind === 'steady' || run.kind === 'fast') ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <Pick label="Warm-up" value={run.warmS} rows={WARM_ROWS} shown={(s) => (s === 0 ? 'None' : minutes(s))} disabled={busy} onChange={(warmS) => set({ warmS })} width={140} />
            <Pick label="Repeats" value={run.reps.count} rows={COUNT_ROWS} shown={(n) => `${String(n)} ×`} disabled={busy} onChange={(count) => set({ reps: { ...run.reps, count } })} width={120} />
            <Choice
              legend="Repeat length"
              options={[{ value: 'm', label: 'Distance' }, { value: 's', label: 'Time' }]}
              value={repTimed ? 's' : 'm'}
              disabled={busy}
              onChange={(v) => set({ reps: { ...run.reps, each: v === 's' ? { s: 180 } : { m: 400 } } })}
            />
          </div>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            {repTimed ? (
              <Pick label="Repeat time" value={run.reps.each.s} rows={REP_TIME_ROWS} shown={seconds} disabled={busy} onChange={(s) => set({ reps: { ...run.reps, each: { s } } })} width={160} />
            ) : (
              <Pick label="Repeat distance" value={run.reps.each.m} rows={REP_DISTANCE_ROWS} shown={(m) => repText({ m })} disabled={busy} onChange={(m) => set({ reps: { ...run.reps, each: { m } } })} width={160} />
            )}
            <Pick label="Recovery" value={run.reps.restS} rows={REST_ROWS} shown={(s) => (s === 0 ? 'None' : seconds(s))} disabled={busy} onChange={(restS) => set({ reps: { ...run.reps, restS } })} width={160} />
            <Pick label="Cool-down" value={run.coolS} rows={WARM_ROWS} shown={(s) => (s === 0 ? 'None' : minutes(s))} disabled={busy} onChange={(coolS) => set({ coolS })} width={140} />
          </div>
        </div>
      ) : null}
      {run?.kind === 'walk_run' ? (
        <Pick label="Couch to 5K" value={run.index} rows={Array.from({ length: C25K_COUNT }, (_, i) => i)} shown={c25kName} disabled={busy} onChange={(index) => set({ index })} width={240} />
      ) : null}
      {parts !== null ? <p className="c-s14 c-t2" data-testid="day-detail">{parts}</p> : null}
      {isRunDay(run) ? (
        <>
          <div className="flex flex-col gap-1">
            <Choice legend="Effort" options={EFFORTS.map((e) => ({ value: e.effort, label: e.name }))} value={run.effort} disabled={busy} onChange={(effort) => set({ effort })} />
            <p className="c-s14 c-t2">{effortLine(run.effort)}</p>
          </div>
          <div className="c-field">
            <label className="c-label" htmlFor={noteId}>
              {RUN_PLAN_WORDS.noteLabel}
            </label>
            <textarea
              id={noteId}
              className="c-input"
              rows={3}
              maxLength={GYM_RUN_NOTE_MAX}
              value={run.note}
              disabled={busy}
              placeholder={RUN_PLAN_WORDS.notePlaceholder}
              onChange={(e) => set({ note: e.target.value })}
            />
            <span className="c-s14 c-t2">{RUN_PLAN_WORDS.noteCount(run.note.length, GYM_RUN_NOTE_MAX)}</span>
          </div>
        </>
      ) : null}
      {leaving ? (
        <div className="flex flex-col gap-2" role="alertdialog" aria-label={RUN_PLAN_WORDS.leaveAsk}>
          <p className="c-s15 c-w6 c-t1">{RUN_PLAN_WORDS.leaveAsk}</p>
          <p className="c-s14 c-t2">{RUN_PLAN_WORDS.leaveWhy(dayName)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onSave(run)} disabled={busy} className="c-btn c-btn-p c-btn-sm">
              Save
            </button>
            <button type="button" onClick={onLeave} disabled={busy} className="c-btn c-btn-quiet c-btn-sm">
              Discard
            </button>
            <button type="button" onClick={onStay} disabled={busy} className="c-btn c-btn-quiet c-btn-sm">
              Keep editing
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onSave(run)} disabled={busy || !dirty} className="c-btn c-btn-p">
            {busy ? 'Saving…' : `Save ${dayName}`}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-quiet">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function PlanPage({ org, gymId, planId, readOnly, words, notice: startNotice }) {
  const { orgSlug } = useParams();
  const navigate = useNavigate();
  const listTo = `/console/${orgSlug}/plans/runs`;
  const [state, setState] = useState({ loading: true, error: null, refused: false, gone: false, plan: null });
  const [weekAt, setWeekAt] = useState(0);
  /** What is open: `{ kind: 'day', week, at, version, layout, start }`, `{ kind: 'rename' }`, `{ kind: 'delete' }`, `{ kind: 'give' }`, `{ kind: 'removeWeek' }`. */
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(startNotice);
  const [error, setError] = useState(null);
  const [name, setName] = useState('');
  /** The open day's box holds a change not saved yet. */
  const [boxHeld, setBoxHeld] = useState(false);
  /** Somewhere else was pressed while it did: `{ then }`, done once the box's question is answered. */
  const [leaving, setLeaving] = useState(null);
  const [given, setGiven] = useState(null);

  const load = useCallback(
    () =>
      runPlansService.get(gymId, planId).then(
        (plan) => setState({ loading: false, error: null, refused: false, gone: false, plan }),
        (err) =>
          setState((s) => ({
            loading: false,
            error: errorText(err, "We couldn't load this run plan."),
            refused: errorStatus(err) === 403,
            gone: errorStatus(err) === 404,
            plan: errorStatus(err) === 404 ? null : s.plan,
          })),
      ),
    [gymId, planId],
  );
  useReadOnReturn(load);
  const loadGiven = useCallback(
    () =>
      runPlansService.given(gymId, planId).then(
        (g) => setGiven(g),
        () => setGiven((was) => was),
      ),
    [gymId, planId],
  );
  useReadOnReturn(loadGiven);

  // While a day's box holds a change not saved, a link anywhere (the menu, All run plans) asks first, and so
  // does closing the tab.
  useEffect(() => {
    if (!boxHeld) return undefined;
    const onClick = (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (a === null || a.closest('[data-testid="day-box"]') !== null) return;
      const href = a.getAttribute('href');
      if (href === null || !href.startsWith('/')) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving({ then: () => navigate(href) });
    };
    const onUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [boxHeld, navigate]);

  const plan = state.plan;
  if (state.refused) {
    return (
      <Page>
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{PLAN_WORDS.refused}</p>
        </section>
      </Page>
    );
  }
  if (state.gone) {
    return (
      <Page>
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">{state.error}</p>
          <Link to={listTo} className="c-btn c-btn-s self-start">
            All run plans
          </Link>
        </section>
      </Page>
    );
  }
  if (plan === null) {
    return <Page>{state.loading ? <ConsoleLoading label="Loading this run plan…" newLook /> : <ConsoleFailed message={state.error} onRetry={load} newLook />}</Page>;
  }

  const units = plan.units;
  const at = Math.min(weekAt, plan.plan.length - 1);
  const week = plan.plan[at];
  const weekNo = at + 1;
  const flagged = tooLongDays(plan.plan.map((w) => w.days.map((d) => d.run)));
  const say = (n, e = null) => {
    setNotice(n);
    setError(e);
  };
  /** Anything pressed while a day's box holds a change not saved: the box's "Save your changes?" first. */
  const guard = (action) => () => {
    if (open?.kind === 'day' && boxHeld) setLeaving({ then: action });
    else action();
  };
  const closeBox = () => {
    setOpen(null);
    setBoxHeld(false);
  };
  const failed = async (err, fallback) => {
    say(null, errorText(err, fallback));
    // Changed or deleted by someone else meanwhile: show what is true now.
    if (errorCode(err) === 'plan_changed' || errorStatus(err) === 404) await load();
  };
  /** A press that changes the plan: the plan as it comes back, and a line in the same place. */
  const write = async (send, line, fallback) => {
    setBusy(true);
    try {
      const next = await send();
      setState((s) => ({ ...s, plan: next }));
      setOpen(null);
      say(typeof line === 'function' ? line(next) : line);
      return next;
    } catch (err) {
      setOpen(null);
      await failed(err, fallback);
      return null;
    } finally {
      setBusy(false);
    }
  };
  /** A day saved from its box, at that day's version as the box opened it, so a change made by somebody else
   *  since is refused and never laid over. Refused or deleted, the box closes and the day is shown as it is now. */
  const saveDay = async (opened, run) => {
    setBusy(true);
    try {
      const next = await runPlansService.putDay(gymId, planId, opened.week, opened.at + 1, { changeId: newId(), version: opened.version, layout: opened.layout, run });
      setState((s) => ({ ...s, plan: next }));
    } catch (err) {
      closeBox();
      setLeaving(null);
      setBusy(false);
      await failed(err, "We couldn't save this day. Please try again.");
      return;
    }
    setBusy(false);
    closeBox();
    const then = leaving?.then;
    setLeaving(null);
    then?.();
    say(RUN_PLAN_WORDS.daySaved(DAY_NAMES[opened.at], opened.week));
  };
  const rename = () => void write(() => runPlansService.change(gymId, planId, { name: name.trim() }), RUN_PLAN_WORDS.renamed, "We couldn't save the name. Please try again.");
  const setUnits = (next) => void write(() => runPlansService.change(gymId, planId, { units: next }), RUN_PLAN_WORDS.unitsSaved(next), "We couldn't change the units. Please try again.");
  const addWeek = async (copyOf) => {
    const next = await write(
      () => runPlansService.addWeek(gymId, planId, { changeId: newId(), version: plan.version, copyOf }),
      (p) => RUN_PLAN_WORDS.weekAdded(p.weeks, copyOf),
      "We couldn't add a week. Please try again.",
    );
    if (next !== null) setWeekAt(next.weeks - 1);
  };
  const removeWeek = async () => {
    const next = await write(() => runPlansService.removeWeek(gymId, planId, weekNo, { changeId: newId(), version: plan.version }), RUN_PLAN_WORDS.weekRemoved(weekNo), "We couldn't remove this week. Please try again.");
    if (next !== null) setWeekAt(Math.min(at, next.weeks - 1));
  };
  const remove = async () => {
    setBusy(true);
    try {
      await runPlansService.remove(gymId, planId);
      navigate(listTo, { state: { notice: RUN_PLAN_WORDS.deleted(plan.name) } });
    } catch (err) {
      setBusy(false);
      await failed(err, "We couldn't delete this plan. Please try again.");
    }
  };
  const openDay = (d) => {
    say(null);
    const day = week.days[d];
    setOpen({ kind: 'day', week: weekNo, at: d, version: day.version, layout: plan.layout, start: day.run });
  };
  const editing = open?.kind === 'day' && open.week === weekNo ? open : null;
  const full = plan.weeks >= GYM_RUN_PLAN_WEEKS_MOST;
  const weekRuns = week.days.filter((d) => isRunDay(d.run)).length;

  return (
    <Page>
      <Link to={listTo} className="c-s14 c-w6 c-lk inline-flex items-center gap-1 self-start">
        <ChevronLeft aria-hidden="true" className="w-4 h-4" />
        All run plans
      </Link>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between min-w-0">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">{plan.name}</h1>
          <p className="c-sub">{`${weeksCount(plan.weeks)} · ${runsCount(plan.runs)} · ${byLine(plan, org.timezone)}`}</p>
        </div>
        {!readOnly ? (
          <div className="flex gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={guard(() => {
                say(null);
                setName(plan.name);
                setOpen({ kind: 'rename' });
              })}
              className="c-btn c-btn-s c-btn-sm"
            >
              <Pencil aria-hidden="true" className="w-4 h-4" />
              Rename
            </button>
            <button
              type="button"
              onClick={guard(() => {
                say(null);
                setOpen({ kind: 'delete' });
              })}
              className="c-btn c-btn-quiet c-btn-away c-btn-sm"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4" />
              Delete
            </button>
          </div>
        ) : null}
      </header>

      {open?.kind === 'rename' ? (
        <section className="c-card p-5 flex flex-col gap-3">
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={GYM_RUN_PLAN_NAME_MAX} disabled={busy} className="c-input" />
          </Field>
          <Notice notice={null} error={error} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={rename} disabled={busy || name.trim() === ''} className="c-btn c-btn-p">
              Save name
            </button>
            <button type="button" onClick={() => setOpen(null)} disabled={busy} className="c-btn c-btn-quiet">
              Cancel
            </button>
          </div>
        </section>
      ) : null}
      {open?.kind === 'delete' ? (
        <section className="c-card p-5 flex flex-col gap-3" role="dialog" aria-label={RUN_PLAN_WORDS.deleteAsk(plan.name)}>
          <h2 className="c-s16 c-w6 c-t1">{RUN_PLAN_WORDS.deleteAsk(plan.name)}</h2>
          <p className="c-s14 c-t2">{GIVE.deleteWhy(given?.gets ?? 0, words)}</p>
          <Notice notice={null} error={error} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={remove} disabled={busy} className="c-btn c-btn-danger">
              Delete plan
            </button>
            <button type="button" onClick={() => setOpen(null)} disabled={busy} className="c-btn c-btn-quiet">
              Keep it
            </button>
          </div>
        </section>
      ) : null}

      <GivenSection
        gymId={gymId}
        planKind="run"
        plan={plan}
        given={given}
        readOnly={readOnly}
        words={words}
        membersTo={placeFor(orgSlug, viewerPrivileges(org), 'members')}
        membershipsTo={placeFor(orgSlug, viewerPrivileges(org), 'memberships')}
        onGiven={setGiven}
        boxOpen={open?.kind === 'give'}
        onOpenBox={guard(() => {
          say(null);
          setOpen({ kind: 'give' });
        })}
        onCloseBox={() => setOpen(null)}
      />

      <section className="c-card p-5 md:p-6 flex flex-col gap-4" aria-label={RUN_PLAN_WORDS.weeksHeading}>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="c-h2">{RUN_PLAN_WORDS.weeksHeading}</h2>
            <p className="c-s14 c-t2">{RUN_PLAN_WORDS.start(plan.weeks)}</p>
          </div>
          <div className="c-utabs" role="radiogroup" aria-label="Distances in">
            {UNITS.map((u) => (
              <button
                key={u.units}
                type="button"
                role="radio"
                aria-checked={units === u.units}
                disabled={readOnly || busy}
                onClick={units === u.units ? undefined : guard(() => setUnits(u.units))}
                className={units === u.units ? 'c-utab c-utab-on' : 'c-utab'}
              >
                {u.name}
              </button>
            ))}
          </div>
        </div>
        <div className="c-utabs" role="tablist" aria-label="Week">
          {plan.plan.map((w, i) => (
            <button
              key={w.week}
              type="button"
              role="tab"
              aria-selected={at === i}
              onClick={guard(() => {
                setWeekAt(i);
                setOpen((o) => (o?.kind === 'rename' || o?.kind === 'delete' || o?.kind === 'give' ? o : null));
                say(null);
              })}
              className={at === i ? 'c-utab c-utab-on' : 'c-utab'}
            >
              {`Week ${String(w.week)}`}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h3 className="c-s16 c-w6 c-t1">{`Week ${String(weekNo)} · ${runsCount(weekRuns)}`}</h3>
          {!readOnly ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={guard(() => void addWeek(weekNo))} disabled={busy || full} className="c-btn c-btn-s c-btn-sm">
                <Copy aria-hidden="true" className="w-4 h-4" />
                {RUN_PLAN_WORDS.copyWeek(weekNo)}
              </button>
              <button type="button" onClick={guard(() => void addWeek(null))} disabled={busy || full} className="c-btn c-btn-s c-btn-sm">
                <Plus aria-hidden="true" className="w-4 h-4" />
                {RUN_PLAN_WORDS.blankWeek}
              </button>
              {plan.weeks > 1 ? (
                <button
                  type="button"
                  onClick={guard(() => {
                    say(null);
                    setOpen({ kind: 'removeWeek' });
                  })}
                  disabled={busy}
                  className="c-btn c-btn-quiet c-btn-away c-btn-sm"
                >
                  <Trash2 aria-hidden="true" className="w-4 h-4" />
                  {RUN_PLAN_WORDS.removeWeek(weekNo)}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {full && !readOnly ? <p className="c-s14 c-t2">{RUN_PLAN_WORDS.weeksMost}</p> : null}
        {open?.kind === 'removeWeek' ? (
          <div className="c-callout flex flex-col gap-3" role="dialog" aria-label={RUN_PLAN_WORDS.removeAsk(weekNo)}>
            <p className="c-s15 c-w6 c-t1">{RUN_PLAN_WORDS.removeAsk(weekNo)}</p>
            <p className="c-s14 c-t2">{RUN_PLAN_WORDS.removeWhy(weekNo, plan.weeks)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void removeWeek()} disabled={busy} className="c-btn c-btn-danger c-btn-sm">
                Remove week
              </button>
              <button type="button" onClick={() => setOpen(null)} disabled={busy} className="c-btn c-btn-quiet c-btn-sm">
                Keep it
              </button>
            </div>
          </div>
        ) : null}
        {open === null || open.kind === 'day' || open.kind === 'give' || open.kind === 'removeWeek' ? <Notice notice={notice} error={error} /> : null}
        <ul className="flex flex-col">
          {week.days.map((d, i) => {
            const dayName = DAY_NAMES[i];
            const parts = runParts(d.run);
            const here = editing !== null && editing.at === i;
            const run = isRunDay(d.run) ? d.run : null;
            return (
              <li key={dayName} className="flex flex-col gap-3 py-3 border-b" style={{ borderColor: 'var(--line)' }} data-testid={`day-${String(i + 1)}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <h4 className="c-s15 c-w6 c-t1">{dayName}</h4>
                    <p className={run === null ? 'c-s15 c-t2' : 'c-s15 c-t1'}>{runTitle(d.run, units)}</p>
                    {parts !== null ? <p className="c-s14 c-t2">{parts}</p> : null}
                    {run !== null ? <p className="c-s14 c-t2">{effortLine(run.effort)}</p> : null}
                    {run !== null && run.note !== '' ? (
                      <p className="c-s14 c-t1" data-testid="day-note">
                        <span className="c-w6">{`${RUN_PLAN_WORDS.noteLabel}: `}</span>
                        {run.note}
                      </p>
                    ) : null}
                    {flagged.has(`${String(weekNo)}:${String(i + 1)}`) ? (
                      <p className="c-s14" style={{ color: 'var(--warn)' }} data-testid="too-long">
                        {RUN_PLAN_WORDS.tooLong}
                      </p>
                    ) : null}
                  </div>
                  {!readOnly && !here ? (
                    <button type="button" onClick={guard(() => openDay(i))} disabled={busy} className="c-btn c-btn-s c-btn-sm" aria-label={d.run === null ? `${RUN_PLAN_WORDS.addRun} on ${dayName}` : `Change ${dayName}`}>
                      {d.run === null ? RUN_PLAN_WORDS.addRun : 'Change'}
                    </button>
                  ) : null}
                </div>
                {here ? (
                  <DayBox
                    key={`${String(weekNo)}-${String(i)}-${editing.version}`}
                    dayName={dayName}
                    start={editing.start}
                    units={units}
                    busy={busy}
                    leaving={leaving !== null}
                    onSave={(next) => void saveDay(editing, next)}
                    onClose={closeBox}
                    onDirty={setBoxHeld}
                    onLeave={() => {
                      const then = leaving?.then;
                      setLeaving(null);
                      closeBox();
                      then?.();
                    }}
                    onStay={() => setLeaving(null)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
}

export default function RunPlans() {
  const { orgSlug, planId } = useParams();
  const notice = useLocation().state?.notice ?? null;
  const { loading, error, org, notFound, reload } = useConsoleOrg(orgSlug);
  const words = orgWords(org?.orgType);
  const readOnly = consoleIsReadOnly(org);
  if (loading) {
    return (
      <Page>
        <ConsoleLoading label="Loading your organisation…" newLook />
      </Page>
    );
  }
  if (error !== null) {
    return (
      <Page>
        <ConsoleFailed message={error} onRetry={reload} newLook />
      </Page>
    );
  }
  if (notFound) {
    return (
      <Page>
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find an organisation you run at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your organisations
          </Link>
        </section>
      </Page>
    );
  }
  return planId === undefined ? (
    <PlanList key="list" org={org} gymId={org.id} readOnly={readOnly} words={words} notice={notice} />
  ) : (
    <PlanPage key={planId} org={org} gymId={org.id} planId={planId} readOnly={readOnly} words={words} notice={notice} />
  );
}
