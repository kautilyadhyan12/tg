import { useCallback, useEffect, useId, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { errorCode, errorStatus, errorText } from '../../api/orgsApi';
import { runPlansService } from '../../api/runPlansApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { Field } from './ClassFields';
import { GivenSection } from './MealPlanGiving';
import PlanTabs from './PlanTabs';
import { placeFor } from './consolePlaces';
import { DAY_NAMES, PLAN_WORDS, byLine, giveWordsFor, givenLine } from './mealPlansView';
import {
  C25K_COUNT, GYM_RUN_PLAN_NAME_MAX, RUN_KINDS, RUN_PLAN_WORDS, c25kName, distanceRows, distanceText, runAs, runDetail, runTitle, runsLine, unitsFor,
} from './runPlansView';
import { useConsoleOrg } from './useConsoleOrg';
import { orgWords, viewerPrivileges } from './consoleView';
import { consoleIsReadOnly, readOnlyNote } from './billingView';

// RUN PLANS: the run plans a gym gives its members (ROADMAP Stage 2 24c; spec Part 6 §16.6), a tab of
// Fitness plans beside Meal plans. The list of the gym's run plans, and one plan written a day at a time:
// each day a rest day or a run a member could pick for their own week on the phone; and who it is given
// to, as a meal plan is. `plans.manage`'s; the server refuses anyone else whatever this screen shows.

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

function NewPlanBox({ gymId, onMade, onClose }) {
  const [name, setName] = useState('');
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
      onMade(await runPlansService.create(gymId, id, name.trim()));
    } catch (err) {
      setError(errorText(err, "We couldn't make this plan. Please try again."));
      setSaving(false);
    }
  };
  return (
    <section className="c-card p-5 flex flex-col gap-3" data-testid="new-run-plan">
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
      <Notice notice={null} error={error} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={create} disabled={saving} className="c-btn c-btn-p">
          {saving ? 'Making…' : 'Make plan'}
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
  const units = unitsFor(org.country);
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
              <p className="c-s15 c-t2">{readOnly ? 'No run plans yet.' : RUN_PLAN_WORDS.none}</p>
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
                      <p className="c-s14 c-t2">{`${runsLine(p.runs, p.weekM, units)} · ${byLine(p, org.timezone)}`}</p>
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

/** One day's box, under its row: a rest day or a kind of run, its distance or its Couch to 5K run, what
 *  the member will be guided through, and Save. */
function DayBox({ dayName, start, week, at, units, busy, leaving, onSave, onClose, onDirty, onLeave, onStay }) {
  const [run, setRun] = useState(start);
  const name = useId();
  const distanceId = useId();
  const c25kId = useId();
  const dirty = !sameRun(run, start);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const draftWeek = week.map((r, i) => (i === at ? run : r));
  const rows = run !== null && run.kind !== 'walk_run' ? distanceRows(run.kind, units) : [];
  const detail = runDetail(run, draftWeek, units);
  return (
    <div className="c-callout flex flex-col gap-4" data-testid="day-box" role="group" aria-label={dayName}>
      <fieldset className="flex flex-col gap-1">
        <legend className="c-label">Run</legend>
        <div className="flex flex-wrap gap-x-5">
          {RUN_KINDS.map((k) => (
            <label key={k.name} className="flex items-center gap-2 c-s15 c-t1" style={{ minHeight: 44 }}>
              <input type="radio" name={name} checked={(run?.kind ?? null) === k.kind} disabled={busy} onChange={() => setRun(runAs(k.kind, run, units))} />
              {k.name}
            </label>
          ))}
        </div>
      </fieldset>
      {run !== null && run.kind !== 'walk_run' ? (
        <div className="c-field">
          <label className="c-label" htmlFor={distanceId}>
            Distance
          </label>
          <select id={distanceId} className="c-input" style={{ maxWidth: 200 }} value={run.m} disabled={busy} onChange={(e) => setRun({ kind: run.kind, m: Number(e.target.value) })}>
            {rows.map((m) => (
              <option key={m} value={m}>
                {distanceText(m, units)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {run?.kind === 'walk_run' ? (
        <div className="c-field">
          <label className="c-label" htmlFor={c25kId}>
            Couch to 5K
          </label>
          <select id={c25kId} className="c-input" style={{ maxWidth: 240 }} value={run.index} disabled={busy} onChange={(e) => setRun({ kind: 'walk_run', index: Number(e.target.value) })}>
            {Array.from({ length: C25K_COUNT }, (_, i) => (
              <option key={i} value={i}>
                {c25kName(i)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {detail !== null ? <p className="c-s14 c-t2" data-testid="day-detail">{detail}</p> : null}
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
  const units = unitsFor(org.country);
  const [state, setState] = useState({ loading: true, error: null, refused: false, gone: false, plan: null });
  /** What is open: `{ kind: 'day', at, version, start }`, `{ kind: 'rename' }`, `{ kind: 'delete' }`, `{ kind: 'give' }`. */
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

  const week = plan.days.map((d) => d.run);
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
  /** A day saved from its box, at that day's version as the box opened it, so a change made by somebody else
   *  since is refused and never laid over. Refused or deleted, the box closes and the day is shown as it is now. */
  const saveDay = async (opened, run) => {
    setBusy(true);
    try {
      const next = await runPlansService.putDay(gymId, planId, opened.at + 1, { changeId: newId(), version: opened.version, run });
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
    say(RUN_PLAN_WORDS.daySaved(DAY_NAMES[opened.at]));
  };
  const rename = async () => {
    setBusy(true);
    try {
      const next = await runPlansService.rename(gymId, planId, name.trim());
      setState((s) => ({ ...s, plan: next }));
      setOpen(null);
      say(RUN_PLAN_WORDS.renamed);
    } catch (err) {
      await failed(err, "We couldn't save the name. Please try again.");
    } finally {
      setBusy(false);
    }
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
  const openDay = (at) => {
    say(null);
    const day = plan.days[at];
    setOpen({ kind: 'day', at, version: day.version, start: day.run });
  };
  const editing = open?.kind === 'day' ? open : null;

  return (
    <Page>
      <Link to={listTo} className="c-s14 c-w6 c-lk inline-flex items-center gap-1 self-start">
        <ChevronLeft aria-hidden="true" className="w-4 h-4" />
        All run plans
      </Link>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between min-w-0">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">{plan.name}</h1>
          <p className="c-sub">{`${runsLine(plan.runs, plan.weekM, units)} · ${byLine(plan, org.timezone)}`}</p>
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
              className="c-btn c-btn-quiet c-btn-sm"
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

      <section className="c-card p-5 md:p-6 flex flex-col gap-4" aria-label={RUN_PLAN_WORDS.weekHeading}>
        <div className="flex flex-col gap-1">
          <h2 className="c-h2">{RUN_PLAN_WORDS.weekHeading}</h2>
          <p className="c-s14 c-t2">{`${RUN_PLAN_WORDS.weekNote} ${RUN_PLAN_WORDS.units(units)}`}</p>
        </div>
        {open === null || open.kind === 'day' || open.kind === 'give' ? <Notice notice={notice} error={error} /> : null}
        <ul className="flex flex-col">
          {plan.days.map((d, at) => {
            const dayName = DAY_NAMES[at];
            const detail = runDetail(d.run, week, units);
            const here = editing !== null && editing.at === at;
            return (
              <li key={dayName} className="flex flex-col gap-3 py-3 border-b" style={{ borderColor: 'var(--line)' }} data-testid={`day-${String(at + 1)}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="c-s15 c-w6 c-t1">{dayName}</h3>
                    <p className={d.run === null ? 'c-s15 c-t2' : 'c-s15 c-t1'}>{runTitle(d.run, units)}</p>
                    {detail !== null ? <p className="c-s14 c-t2">{detail}</p> : null}
                  </div>
                  {!readOnly && !here ? (
                    <button type="button" onClick={guard(() => openDay(at))} disabled={busy} className="c-btn c-btn-s c-btn-sm" aria-label={`Change ${dayName}`}>
                      Change
                    </button>
                  ) : null}
                </div>
                {here ? (
                  <DayBox
                    key={`${String(at)}-${editing.version}`}
                    dayName={dayName}
                    start={editing.start}
                    week={week}
                    at={at}
                    units={units}
                    busy={busy}
                    leaving={leaving !== null}
                    onSave={(run) => void saveDay(editing, run)}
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
