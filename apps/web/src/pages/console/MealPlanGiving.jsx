import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, UserPlus } from 'lucide-react';
import { MEMBER_LIST_SELECTION_CHANGED_WORDS } from '@app/shared';
import { errorText, selectionChanged } from '../../api/orgsApi';
import { mealPlansService } from '../../api/mealPlansApi';
import { runPlansService } from '../../api/runPlansApi';
import { Names } from './MemberListRemove';
import { Refusal } from './MemberListTags';
import { AskSheet } from '../../components/console/ConsoleBoxes';
import { FITNESS_PLAN_WORDS, GIVE_WORDS, giveWordsFor, groupLabel, peopleCount, planPath, plansPath, throughLine, toLabel } from './mealPlansView';

// WHO GETS A MEAL PLAN (ROADMAP Stage 2 24a-ii; spec Part 6 §16.6) OR A RUN PLAN (24c). On a plan's
// page: who it is given to, Give to members (everybody, a membership, a tag, or members chosen on
// Members), and Stop. On Members and a person's page: the box that gives a plan to the people ticked.
// Each box first names who will get it and what it changes for them; nothing happens before its button.
// One set of boxes for both kinds: `planKind` picks the calls and the words.

const asGroup = (g) => ({ kind: g.kind, name: g.name });
const serviceFor = (planKind) => (planKind === 'run' ? runPlansService : mealPlansService);
const PLAN_KINDS = ['meal', 'run'];

/** The box before a press: who will get the plan, and what changes for them. */
function PreviewLines({ preview, words, kind, give = GIVE_WORDS }) {
  const to = kind === null ? null : toLabel({ kind, name: preview.groupName });
  return (
    <div className="flex flex-col gap-2" data-testid="give-preview">
      <p className="c-s15 c-t1">{give.willGet(preview.count, preview.plan.name, words, preview.people.length > 0)}</p>
      {preview.count > 0 ? <Names people={preview.people} total={preview.count} testId="give-names" /> : null}
      {preview.count > 0 && preview.already === preview.count ? <p className="c-s14 c-t2">{give.already(preview.plan.name, preview.count)}</p> : null}
      {preview.switching > 0 ? <p className="c-s14 c-t2">{give.switching(preview.switching, preview.plan.name)}</p> : null}
      {preview.replaces !== null && to !== null ? <p className="c-s14 c-t2">{give.replaces(to, preview.replaces, preview.plan.name)}</p> : null}
      {preview.gone > 0 ? <p className="c-s14 c-t2">{give.gone(preview.gone)}</p> : null}
      {kind !== null ? <p className="c-s14 c-t2">{give.later(kind)}</p> : null}
    </div>
  );
}

/** Give to members, under its button: a group, then who it reaches, then Give. */
function GiveBox({ gymId, planKind, plan, words, membersTo, membershipsTo, onGiven, onClose }) {
  const service = serviceFor(planKind);
  const gw = giveWordsFor(planKind);
  const [choices, setChoices] = useState(null);
  const [kind, setKind] = useState('everyone');
  const [typeId, setTypeId] = useState('');
  const [tagId, setTagId] = useState('');
  /** The answer for one choice: shown only while that choice is picked. */
  const [answered, setAnswered] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const name = useId();

  useEffect(() => {
    let live = true;
    service.groups(gymId).then(
      (c) => {
        if (!live) return;
        setChoices(c);
        setTypeId(c.membershipTypes[0]?.id ?? '');
        setTagId(c.tags[0]?.id ?? '');
      },
      (err) => {
        if (live) setError(errorText(err, "We couldn't load your memberships and tags. Please try again."));
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, service]);

  const to =
    kind === 'everyone'
      ? { kind: 'everyone' }
      : kind === 'membership_type' && typeId !== ''
        ? { kind: 'membership_type', membershipTypeId: typeId }
        : kind === 'tag' && tagId !== ''
          ? { kind: 'tag', tagId }
          : null;
  const toKey = to === null ? '' : JSON.stringify(to);
  const preview = answered !== null && answered.key === toKey ? answered.preview : null;

  useEffect(() => {
    if (toKey === '') return undefined;
    let live = true;
    service.givePreview(gymId, plan.id, JSON.parse(toKey)).then(
      (p) => {
        if (live) setAnswered({ key: toKey, preview: p });
      },
      (err) => {
        if (live) setError(errorText(err, "We couldn't work out who would get it. Please try again."));
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, plan.id, toKey, service]);

  const give = async () => {
    if (to === null || preview === null) return;
    setBusy(true);
    setError(null);
    try {
      const given = await service.give(gymId, plan.id, to);
      onGiven(given, gw.given(plan.name, toLabel({ kind: to.kind, name: preview.groupName })));
    } catch (err) {
      setError(errorText(err, "We couldn't give this plan. Please try again."));
      setBusy(false);
    }
  };

  const option = (value, label) => (
    <label className="flex items-center gap-3 c-s15 c-t1" style={{ minHeight: 44 }}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={kind === value}
        disabled={busy}
        onChange={() => {
          setKind(value);
          setError(null);
        }}
      />
      {label}
    </label>
  );

  return (
    <section className="c-card p-5 flex flex-col gap-4" data-testid="give-box" aria-label={gw.choose(plan.name)}>
      <h3 className="c-s16 c-w6 c-t1">{gw.choose(plan.name)}</h3>
      {choices === null && error === null ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
      {choices !== null ? (
        <div className="flex flex-col">
          {option('everyone', gw.everyone)}
          {option('membership_type', gw.membership)}
          {kind === 'membership_type' ? (
            choices.membershipTypes.length === 0 ? (
              <div className="flex flex-col gap-2 pl-7 pb-2">
                <p className="c-s14 c-t2">{gw.noMemberships}</p>
                {membershipsTo !== null ? (
                  <Link to={membershipsTo} className="c-btn c-btn-s c-btn-sm self-start">
                    Open Memberships
                  </Link>
                ) : (
                  <p className="c-s14 c-t2">{gw.noMembershipsAsk}</p>
                )}
              </div>
            ) : (
              <label className="c-field pl-7 pb-2">
                <span className="c-label">{gw.pickMembership}</span>
                <select className="c-input" style={{ maxWidth: 320 }} value={typeId} disabled={busy} onChange={(e) => setTypeId(e.target.value)}>
                  {choices.membershipTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )
          ) : null}
          {option('tag', gw.tag)}
          {kind === 'tag' ? (
            choices.tags.length === 0 ? (
              <div className="flex flex-col gap-2 pl-7 pb-2">
                <p className="c-s14 c-t2">{gw.noTags}</p>
                {membersTo !== null ? (
                  <Link to={membersTo} className="c-btn c-btn-s c-btn-sm self-start">
                    Open Members
                  </Link>
                ) : null}
              </div>
            ) : (
              <label className="c-field pl-7 pb-2">
                <span className="c-label">{gw.pickTag}</span>
                <select className="c-input" style={{ maxWidth: 320 }} value={tagId} disabled={busy} onChange={(e) => setTagId(e.target.value)}>
                  {choices.tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )
          ) : null}
          {option('members', gw.members)}
          {kind === 'members' ? (
            <div className="flex flex-col gap-2 pl-7 pb-2">
              <p className="c-s14 c-t2">{gw.chooseHow}</p>
              {membersTo !== null ? (
                <Link to={membersTo} className="c-btn c-btn-s c-btn-sm self-start">
                  {gw.chooseButton}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {to !== null && preview === null && error === null ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
      {to !== null && preview !== null ? <PreviewLines preview={preview} words={words} kind={to.kind} give={gw} /> : null}
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <div className="flex flex-wrap gap-2">
        {to !== null ? (
          <button type="button" onClick={give} disabled={busy || preview === null} className="c-btn c-btn-p" data-testid="give-press">
            {busy ? 'Giving…' : gw.press(preview?.count ?? 0, words)}
          </button>
        ) : null}
        <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-quiet">
          Cancel
        </button>
      </div>
    </section>
  );
}

/** Stop giving, asked first in the place it was pressed. */
function StopAsk({ question, why, busy, onStop, onKeep }) {
  return (
    <div className="flex flex-col gap-2 pt-2" role="group" aria-label={question}>
      <p className="c-s15 c-w6 c-t1">{question}</p>
      <p className="c-s14 c-t2">{why}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onStop} disabled={busy} className="c-btn c-btn-danger c-btn-sm">
          Stop giving
        </button>
        <button type="button" onClick={onKeep} disabled={busy} className="c-btn c-btn-quiet c-btn-sm">
          Keep it
        </button>
      </div>
    </div>
  );
}

/** A plan's Who gets it: its groups, its chosen members, Give to members and Stop. */
export function GivenSection({ gymId, planKind = 'meal', plan, given, readOnly, words, membersTo, membershipsTo, onGiven, onOpenBox, boxOpen, onCloseBox }) {
  const service = serviceFor(planKind);
  const gw = giveWordsFor(planKind);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const stop = async (audienceIds, to) => {
    setBusy(true);
    setError(null);
    try {
      onGiven(await service.stop(gymId, plan.id, audienceIds));
      setAsking(null);
      setNotice(gw.stopped(plan.name, to));
    } catch (err) {
      setError(errorText(err, "We couldn't stop giving this plan. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const nothing = given !== null && given.groups.length === 0 && given.chosen === 0;
  return (
    <section className="c-card p-5 md:p-6 flex flex-col gap-4" aria-label={gw.heading} data-testid="given">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="c-h2">{gw.heading}</h2>
          {given !== null && !nothing ? <p className="c-s14 c-t2">{gw.getsNow(given.gets, words)}</p> : null}
        </div>
        {!readOnly && !boxOpen ? (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setAsking(null);
              onOpenBox();
            }}
            className="c-btn c-btn-p self-start md:self-auto"
          >
            <UserPlus aria-hidden="true" className="w-[18px] h-[18px]" />
            {gw.give}
          </button>
        ) : null}
      </div>
      {boxOpen ? (
        <GiveBox
          gymId={gymId}
          planKind={planKind}
          plan={plan}
          words={words}
          membersTo={membersTo}
          membershipsTo={membershipsTo}
          onClose={onCloseBox}
          onGiven={(next, line) => {
            onGiven(next);
            onCloseBox();
            setNotice(line);
          }}
        />
      ) : null}
      {notice !== null ? (
        <p className="c-s14 c-w6" role="status" style={{ color: 'var(--good)' }}>
          {notice}
        </p>
      ) : null}
      {error !== null ? <Refusal>{error}</Refusal> : null}
      {given === null ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
      {nothing ? <p className="c-s15 c-t2">{gw.none}</p> : null}
      {given !== null && given.groups.length > 0 ? (
        <ul className="flex flex-col gap-3" data-testid="given-groups">
          {given.groups.map((g) => {
            const to = toLabel(asGroup(g));
            return (
              <li key={g.audienceId} className="flex flex-col gap-1 pb-3 border-b" style={{ borderColor: 'var(--line)' }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="c-s15 c-w6 c-t1">{groupLabel(asGroup(g))}</p>
                    <p className="c-s14 c-t2">{gw.groupSize(g, words)}</p>
                    {g.gets < g.size ? <p className="c-s14 c-t2">{gw.newer(g)}</p> : null}
                  </div>
                  {!readOnly && asking !== g.audienceId ? (
                    <button type="button" onClick={() => setAsking(g.audienceId)} disabled={busy} className="c-btn c-btn-quiet c-btn-away c-btn-sm">
                      {gw.stop}
                    </button>
                  ) : null}
                </div>
                {asking === g.audienceId ? (
                  <StopAsk why={gw.stopWhy} question={gw.stopAsk(plan.name, to)} busy={busy} onStop={() => void stop([g.audienceId], to)} onKeep={() => setAsking(null)} />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {given !== null && given.chosen > 0 && given.members.length === 0 ? (
        <div className="flex flex-col gap-1" data-testid="given-members">
          <h3 className="c-s15 c-w6 c-t1">{gw.chosen(given.chosen)}</h3>
          <p className="c-s14 c-t2">{gw.namesHidden}</p>
        </div>
      ) : null}
      {given !== null && given.members.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="given-members">
          <div className="flex items-center justify-between gap-3">
            <h3 className="c-s15 c-w6 c-t1">{gw.chosen(given.members.length)}</h3>
            {!readOnly && given.members.length > 1 && asking !== 'members' ? (
              <button type="button" onClick={() => setAsking('members')} disabled={busy} className="c-btn c-btn-quiet c-btn-away c-btn-sm">
                {gw.stopAll}
              </button>
            ) : null}
          </div>
          {asking === 'members' ? (
            <StopAsk why={gw.stopWhy}
              question={gw.stopAsk(plan.name, peopleCount(given.members.length, words))}
              busy={busy}
              onStop={() => void stop(given.members.map((m) => m.audienceId), peopleCount(given.members.length, words))}
              onKeep={() => setAsking(null)}
            />
          ) : null}
          <ul className="flex flex-col gap-2">
            {given.members.map((m) => (
              <li key={m.audienceId} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="c-s15 c-t1 c-ell">{m.name || 'No name'}</p>
                    {m.instead !== null ? <p className="c-s14 c-t2">{gw.instead(m.instead)}</p> : null}
                  </div>
                  {!readOnly && asking !== m.audienceId ? (
                    <button type="button" onClick={() => setAsking(m.audienceId)} disabled={busy} className="c-btn c-btn-quiet c-btn-away c-btn-sm">
                      {gw.stop}
                    </button>
                  ) : null}
                </div>
                {asking === m.audienceId ? (
                  <StopAsk why={gw.stopWhy} question={gw.stopAsk(plan.name, m.name || 'this member')} busy={busy} onStop={() => void stop([m.audienceId], m.name || 'this member')} onKeep={() => setAsking(null)} />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Every plan the sheet offers, of its kind (one kind, from a person's row) or of both (Members' bar). */
function usePlans(gymId, kinds) {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState(null);
  const key = kinds.join(',');
  useEffect(() => {
    let live = true;
    Promise.all(key.split(',').map((k) => serviceFor(k).list(gymId).then((list) => list.plans.map((p) => ({ ...p, planKind: k }))))).then(
      (lists) => {
        if (live) setPlans(lists.flat());
      },
      (err) => {
        if (live) setError(errorText(err, "We couldn't load your plans. Please try again."));
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, key]);
  return { plans, error };
}

const pickValue = (p) => `${p.planKind}:${p.id}`;

/** Give a plan to the people selected on Members (any kind, picked from one list grouped by kind), or to
 *  one person from their page (`planKind`, that kind's alone). */
export function GivePlanSheet({ gymId, gymSlug, selection, words, planKind = null, onSelectionChanged, onClose, onGiven = () => {} }) {
  const kinds = planKind === null ? PLAN_KINDS : [planKind];
  const { plans, error: listError } = usePlans(gymId, kinds);
  const [picked, setPicked] = useState('');
  const [answered, setAnswered] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const fieldId = useId();
  const chosen = plans?.find((p) => pickValue(p) === picked) ?? null;
  const gw = giveWordsFor(chosen?.planKind ?? planKind ?? 'meal');
  const one = planKind === null ? null : giveWordsFor(planKind);
  const shown = error ?? listError;

  const preview = answered !== null && answered.picked === picked ? answered.preview : null;

  useEffect(() => {
    if (chosen === null) return undefined;
    let live = true;
    serviceFor(chosen.planKind).previewSelected(gymId, chosen.id, selection).then(
      (p) => {
        if (live) setAnswered({ picked, preview: p });
      },
      (err) => {
        if (!live) return;
        const fresh = selectionChanged(err);
        if (fresh !== null) {
          setError(MEMBER_LIST_SELECTION_CHANGED_WORDS);
          onSelectionChanged?.(fresh);
          return;
        }
        setError(errorText(err, "We couldn't work out who would get it. Please try again."));
      },
    );
    return () => {
      live = false;
    };
    // The box is opened for one selection and closed before another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, picked]);

  const give = async () => {
    if (preview === null || chosen === null) return;
    setBusy(true);
    setError(null);
    try {
      const given = await serviceFor(chosen.planKind).giveSelected(gymId, chosen.id, selection);
      setDone({ ...given, planId: chosen.id, planKind: chosen.planKind });
      onGiven(given);
    } catch (err) {
      const fresh = selectionChanged(err);
      if (fresh !== null) {
        setError(MEMBER_LIST_SELECTION_CHANGED_WORDS);
        onSelectionChanged?.(fresh);
      } else {
        setError(errorText(err, "We couldn't give this plan. Please try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  const footer =
    done !== null ? (
      <button type="button" onClick={onClose} className="c-btn c-btn-p c-btn-lg">
        Done
      </button>
    ) : (
      <>
        {plans !== null && plans.length > 0 ? (
          <button type="button" onClick={give} disabled={busy || preview === null || preview.count === 0} className="c-btn c-btn-p c-btn-lg md:order-2" data-testid="give-selected-press">
            {busy ? 'Giving…' : gw.press(preview?.count ?? 0, words)}
          </button>
        ) : null}
        <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-s c-btn-lg md:order-1">
          Cancel
        </button>
      </>
    );

  const byKind = (k) => (plans ?? []).filter((p) => p.planKind === k);
  return (
    <AskSheet title={one === null ? FITNESS_PLAN_WORDS.sheetTitle : one.sheetTitle} testId="give-plan" onClose={onClose} busy={busy} footer={footer}>
      {done !== null ? (
        <div className="flex flex-col gap-3">
          <p className="c-s15 c-w6" role="status" style={{ color: 'var(--good)' }}>
            {gw.givenMembers(done.plan, done.count, words)}
          </p>
          <Link to={planPath(gymSlug, done.planKind, done.planId)} className="c-btn c-btn-s c-btn-sm self-start">
            {gw.openPlan(done.plan)}
          </Link>
        </div>
      ) : (
        <>
          {plans === null && shown === null ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
          {plans !== null && plans.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p className="c-s15 c-t2">{one === null ? FITNESS_PLAN_WORDS.none : one.noPlans}</p>
              <Link to={plansPath(gymSlug, planKind ?? 'meal')} className="c-btn c-btn-s c-btn-sm self-start">
                {one === null ? FITNESS_PLAN_WORDS.write : one.writePlan}
              </Link>
            </div>
          ) : null}
          {plans !== null && plans.length > 0 ? (
            <div className="c-field">
              <label className="c-label" htmlFor={fieldId}>
                {one === null ? FITNESS_PLAN_WORDS.pick : one.pickPlan}
              </label>
              <select
                id={fieldId}
                className="c-input"
                value={picked}
                disabled={busy}
                onChange={(e) => {
                  setPicked(e.target.value);
                  setError(null);
                }}
              >
                <option value="">{one === null ? FITNESS_PLAN_WORDS.pickFirst : one.pickPlanFirst}</option>
                {one !== null
                  ? plans.map((p) => (
                      <option key={pickValue(p)} value={pickValue(p)}>
                        {p.name}
                      </option>
                    ))
                  : PLAN_KINDS.filter((k) => byKind(k).length > 0).map((k) => (
                      <optgroup key={k} label={FITNESS_PLAN_WORDS.group[k]}>
                        {byKind(k).map((p) => (
                          <option key={pickValue(p)} value={pickValue(p)}>
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </select>
            </div>
          ) : null}
          {chosen !== null && preview === null && shown === null ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
          {preview !== null ? <PreviewLines preview={preview} words={words} kind={null} give={gw} /> : null}
          {shown !== null ? <Refusal>{shown}</Refusal> : null}
        </>
      )}
    </AskSheet>
  );
}

/** One kind's line on a person's page: the plan they get, and through which group; Assign or Change opens
 *  the sheet for that kind. */
function PersonPlanRow({ gymId, gymSlug, entryId, words, readOnly, planKind }) {
  const gw = giveWordsFor(planKind);
  const [state, setState] = useState({ loading: true, answer: null, error: null });
  const [giving, setGiving] = useState(false);
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let live = true;
    serviceFor(planKind).forRecord(gymId, entryId).then(
      (answer) => {
        if (live) setState({ loading: false, answer, error: null });
      },
      (err) => {
        if (live) setState({ loading: false, answer: null, error: errorText(err, `We couldn't load their ${planKind} plan.`) });
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, entryId, reads, planKind]);
  const plan = state.answer?.plan ?? null;
  const through = throughLine(state.answer?.through ?? null);
  return (
    <div className="flex flex-col gap-1" data-testid={`person-${planKind}-plan`}>
      <p className="c-s14 c-w6 c-t2">{gw.personHeading}</p>
      {state.loading ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
      {state.error !== null ? <p className="c-s14 c-t2">{state.error}</p> : null}
      {!state.loading && state.error === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {plan !== null ? (
              <Link to={planPath(gymSlug, planKind, plan.id)} className="c-s15 c-w6 c-lk">
                {plan.name}
              </Link>
            ) : (
              <p className="c-s15 c-t2">{gw.personNone}</p>
            )}
            {through !== null ? <p className="c-s14 c-t2">{through}</p> : null}
          </div>
          {!readOnly ? (
            <button type="button" onClick={() => setGiving(true)} className="c-btn c-btn-s c-btn-sm" aria-label={plan === null ? gw.personGive : `Change ${planKind} plan`}>
              {plan === null ? gw.personGive : gw.personChange}
            </button>
          ) : null}
        </div>
      ) : null}
      {giving ? (
        <GivePlanSheet
          gymId={gymId}
          gymSlug={gymSlug}
          planKind={planKind}
          selection={{ kind: 'ticked', entryIds: [entryId] }}
          words={words}
          onGiven={() => setReads((n) => n + 1)}
          onClose={() => setGiving(false)}
        />
      ) : null}
    </div>
  );
}

/** A person's page: the meal plan and the run plan they get. */
export function PersonPlans({ gymId, gymSlug, entryId, words, readOnly }) {
  return (
    <section className="c-card px-4 py-3 md:px-5 md:py-4 flex flex-col gap-3" data-testid="person-plans">
      <h3 className="c-h2">{FITNESS_PLAN_WORDS.heading}</h3>
      {PLAN_KINDS.map((k) => (
        <PersonPlanRow key={k} gymId={gymId} gymSlug={gymSlug} entryId={entryId} words={words} readOnly={readOnly} planKind={k} />
      ))}
    </section>
  );
}
