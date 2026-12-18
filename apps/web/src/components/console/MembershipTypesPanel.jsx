import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MEMBERSHIP_DESCRIPTION_MAX, MEMBERSHIP_NAME_MAX, aCoach, formatMinor, pcmToTaxRateText, orgWords } from '@app/shared';
import { Loader2, Plus } from 'lucide-react';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { viewerPrivileges } from '../../pages/console/consoleView';
import { placeFor } from '../../pages/console/consolePlaces';
import {
  accessChoices,
  descriptionExample,
  KIND_CHOICES,
  LIMIT_PERIOD_CHOICES,
  PT_LIMIT_CHOICES,
  canLimitPt,
  draftLimitsPt,
  NOT_SAVED,
  TOO_MANY_TYPES,
  archivedNote,
  canAddType,
  classOptions,
  draftBody,
  draftFromType,
  draftIncludesPt,
  draftProblems,
  emptyDraft,
  firstProblem,
  includesLine,
  kindTag,
  MEMBERSHIP_TABS,
  packForPtOnly,
  priceParts,
  priceExample,
  termLine,
  typeTaxLine,
  togetherText,
  restoredTypeWords,
  joiningFeeLine,
  usesJoiningFee,
  contractHint,
  contractLine,
  leaveFeeLine,
  noticeHint,
  noticeLine,
  coolingOffHint,
  coolingOffLine,
  sellInAppHint,
  soldInAppWords,
  squareSellState,
  usesSellInApp,
  termUnitOptions,
  typesSummary,
  withChoice,
  typeSummary,
} from '../../pages/console/membershipTypesView';
import { MEMBER_LIST_MAX_STATUS_CHARS } from '@app/shared';
import { formWordsFor, notSetUp, typeTies, withSetUpCount } from '../../pages/console/membershipWordsView';
import { ConfirmInline, ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { StepsPage } from './ConsoleBoxes';
import BillSettingsCard from './BillSettingsCard';
import MembershipDiscounts from '../../pages/console/MembershipDiscounts';
import { NewRateInline } from '../../pages/console/TaxRates';
import PlaceLink from './PlaceLink';
import { GiveBox, NotSetUp, TypeTies } from './MembershipFromList';
import { otherAgreementTo, priceAgreementLine } from '../../pages/console/agreementView';
import { useListMemberships } from './useListMemberships';
import { RAISE_FEW, RAISE_NOTICE_OPTIONS, raiseAsk, raiseAsked, raiseBox, raisedNote } from '../../pages/console/priceRaiseView';
import {
  REMINDER_FEW,
  REMINDER_WORDS,
  reminderDayOptions,
  reminderLines,
  renewalReminderBox,
} from '../../pages/console/renewalReminderView';

// THE MEMBERSHIPS PAGE (spec Part 3 §13.1; ROADMAP 17a-i, a page of its own since 23c-i),
// on `memberships.manage` as the server gates the changes. What the gym sells: a name, a
// kind, a price in the gym's own money, how long it lasts or how many classes it holds,
// and what it includes. Nothing is deleted: a type is archived and can be put back. The
// form saves with its own button and nothing in it is saved before that.
//
// The memberships a gym's member list names are part of this one list (17a-iii;
// `MembershipFromList.jsx`): a name that is no type yet is set up here, with this same
// form, and a type the list's people should hold says so on its own row.
//
// Drawn from `console.css` in the third look (spec Part 3 §17.11; V4b-i, board `Memberships`):
// three tabs, the price list with Billing rules under it, Discounts and Tax; each type a box of
// its own with its price on the right. A new type's form opens under the title; a type being
// changed, and a list's name being set up, open their form where they are. Who gets a type
// is asked in a box in the middle (`GiveBox`).

const TICK = { accentColor: 'var(--accent)' };
const BAD = { color: 'var(--bad)' };
const LINE = { borderTop: '1px solid var(--line)' };

function Problem({ text }) {
  if (!text) return null;
  return (
    <p className="c-s14 m-0" style={BAD}>
      {text}
    </p>
  );
}

function Field({ id, label, children, problem }) {
  return (
    <div className="c-field">
      <label htmlFor={id} className="c-label">
        {label}
      </label>
      {children}
      <Problem text={problem} />
    </div>
  );
}

/** The page's title and the line under it: a new type, a type being changed, or a name from the member list. */
function typeFormTitle(editing, forWord) {
  return editing ? 'Edit membership type' : (forWord?.heading ?? 'Add a membership type');
}
function typeFormHint(editing, forWord) {
  if (forWord?.hint) return forWord.hint;
  return editing
    ? 'Make it your own: give it your name and price, then say how it is paid and what it includes.'
    : 'Give it your name and price, then say how it is paid and what it includes.';
}
const formKey = (draft) => JSON.stringify({ ...draft, raiseOffer: null });

/** One group of the reminder's box: a few names, then See all. */
function ReminderGroup({ group }) {
  const [all, setAll] = useState(false);
  const shown = all ? group.people : group.people.slice(0, REMINDER_FEW);
  const more = group.people.length - shown.length;
  return (
    <div className="flex flex-col gap-1" data-testid={`reminder-${group.key}`}>
      <span className="c-s14 c-w6 c-t1">{group.title}</span>
      <ul className="m-0 pl-5 c-s14 c-t2 flex flex-col gap-0.5">
        {shown.map((p) => (
          <li key={p.entryId}>{p.line}</li>
        ))}
      </ul>
      {more > 0 ? (
        <button type="button" className="c-btn c-btn-link c-s14 self-start" onClick={() => setAll(true)}>
          {`and ${String(more)} more · See all`}
        </button>
      ) : null}
    </div>
  );
}

/** One of a line's reminders (18v-iv): how many days before, and on a line already on the list, who it would email
 *  before anything is saved. `when`: before every renewal, or before the minimum term ends. */
function ReminderField({ gymId, draft, set, problem, id, when }) {
  const field = when === 'term_end' ? 'termReminderDays' : 'renewalReminderDays';
  const words = REMINDER_WORDS[when];
  const days = draft[field] ?? '';
  const dayOptions = reminderDayOptions(when, draft.termCount, draft.termUnit);
  const ready = days !== '' && dayOptions.some((o) => o.value === days);
  // The answer is kept with the pick it was for: a box from an earlier pick is never shown.
  const key = draft.id === null || !ready ? null : `${draft.id}|${when}|${days}`;
  const [answer, setAnswer] = useState({ key: null, data: null, failed: false });
  useEffect(() => {
    if (key === null) return undefined;
    let live = true;
    orgService
      .previewRenewalReminder(gymId, draft.id, { when, days: Number(days) })
      .then((res) => {
        if (live) setAnswer({ key, data: res.data, failed: false });
      })
      .catch(() => {
        if (live) setAnswer({ key, data: null, failed: true });
      });
    return () => {
      live = false;
    };
  }, [gymId, draft.id, when, days, key]);
  const current = key !== null && answer.key === key;
  const previewFailed = current && answer.failed;
  const box = renewalReminderBox(current ? answer.data : null, when);
  return (
    <Field id={id(`reminder-${when}`)} label={words.label} problem={problem}>
      <select
        id={id(`reminder-${when}`)}
        aria-invalid={problem ? 'true' : undefined}
        value={days}
        onChange={(event) => set({ [field]: event.target.value })}
        className="c-input"
        style={{ maxWidth: 280 }}
      >
        {dayOptions.some((o) => o.value === days) ? null : <option value={days}>Choose</option>}
        {dayOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <p className="c-s14 c-t3 m-0">{words.hint}</p>
      {previewFailed ? <p className="c-s14 c-t2 m-0">{"We couldn't load who gets the reminder. You can still save."}</p> : null}
      {box !== null ? (
        <div className="rounded-[14px] p-3 flex flex-col gap-2" style={{ background: 'var(--raise)', border: '1px solid var(--raise-line)' }} data-testid={`reminder-box-${when}`}>
          <span className="c-s14 c-w6 c-t1">{box.heading}</span>
          {box.empty !== null ? <span className="c-s14 c-t2">{box.empty}</span> : null}
          {box.groups.map((group) => (
            <ReminderGroup key={group.key} group={group} />
          ))}
        </div>
      ) : null}
    </Field>
  );
}

/** One group of the raise's box: a few names, then See all; those who pay the new price each with a tick. */
function RaiseGroup({ group, busy, onTick }) {
  const [all, setAll] = useState(false);
  const shown = all ? group.people : group.people.slice(0, RAISE_FEW);
  const more = group.people.length - shown.length;
  return (
    <div className="flex flex-col gap-1" data-testid={`raise-${group.key}`}>
      <span className="c-s14 c-w6 c-t1">{group.title}</span>
      {group.key === 'goes_up' ? (
        <ul className="m-0 p-0 list-none flex flex-col">
          {shown.map((p) => (
            <li key={p.membershipId}>
              <label className="flex items-start gap-3 min-h-11 py-1.5 c-s14 c-t2">
                <input
                  type="checkbox"
                  className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                  style={TICK}
                  checked={p.ticked === true}
                  disabled={busy}
                  onChange={(event) => onTick(p.membershipId, event.target.checked)}
                />
                <span>{p.line}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="m-0 pl-5 c-s14 c-t2 flex flex-col gap-0.5">
          {shown.map((p) => (
            <li key={p.membershipId}>{p.line}</li>
          ))}
        </ul>
      )}
      {more > 0 ? (
        <button type="button" className="c-btn c-btn-link c-s14 self-start" onClick={() => setAll(true)}>
          {`and ${String(more)} more · See all`}
        </button>
      ) : null}
    </div>
  );
}

/** Members already on a line whose price goes up (18w): they keep their price, or pay the new one from their first
 *  payment after the notice. The box names who pays it, each ticked, and who won't with the reason. Asked only where
 *  somebody holds the line; nothing is saved before Save. */
function RaiseField({ gymId, draft, setDraft, currency, problem, id, busy }) {
  const ask = raiseAsk(draft, currency);
  const key = ask === null ? null : ask.key;
  useEffect(() => {
    if (ask === null) return undefined;
    let live = true;
    // Asked once the price has stopped changing, not at every key pressed.
    const timer = setTimeout(() => {
      orgService
        .previewPriceRaise(gymId, draft.id, { priceMinor: ask.priceMinor, noticeDays: ask.noticeDays })
        .then((res) => {
          if (live) setDraft((d) => ({ ...d, raiseOffer: { key, people: res.data.people, currency: res.data.currency, failed: false } }));
        })
        .catch(() => {
          if (live) setDraft((d) => ({ ...d, raiseOffer: { key, people: [], currency, failed: true } }));
        });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // The answer belongs to the price and notice asked about (`key`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, draft.id, key]);
  const box = raiseBox(draft, currency);
  if (ask === null || box === null) return null;
  if (box.failed) {
    return <p className="c-s14 c-t2 m-0">{"We couldn't load who is on it, so the members already on it keep their price. You can still save."}</p>;
  }
  // Once answered, the question stays while a new notice's list loads.
  if (!raiseAsked(draft, currency) && !(box.loading && draft.raiseChoice !== '')) return null;
  const was = formatMinor(draft.savedPriceMinor, currency);
  const pick = (value) => setDraft((d) => ({ ...d, raiseChoice: value }));
  const tick = (membershipId, on) =>
    setDraft((d) => ({ ...d, raiseUnticked: on ? d.raiseUnticked.filter((x) => x !== membershipId) : [...d.raiseUnticked, membershipId] }));
  const choices = [
    { value: 'keep', label: `Keep their price`, hint: `They go on paying ${was}. Only members who join from now on pay the new price.` },
    { value: 'raise', label: 'Move them to the new price', hint: 'From each one\'s first payment after the notice, never inside a minimum term. Whoever pays is emailed first.' },
  ];
  return (
    <fieldset className="c-field m-0 p-0" style={{ border: 0 }} data-testid="raise-field">
      <legend className="c-label">Members already on it</legend>
      <div role="radiogroup" aria-label="Members already on it" className="flex flex-col gap-2">
        {choices.map((c, i) => {
          const picked = draft.raiseChoice === c.value;
          return (
            <label
              key={c.value}
              className="flex items-start gap-3 rounded-[10px] px-3 py-2.5 min-h-11"
              style={{ background: picked ? 'var(--soft)' : 'transparent', border: `1px solid ${picked ? 'var(--accent)' : 'var(--ctl-line)'}` }}
            >
              <input
                type="radio"
                name={id('raise')}
                className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                style={TICK}
                value={c.value}
                checked={picked}
                aria-invalid={problem && i === 0 ? 'true' : undefined}
                onChange={() => pick(c.value)}
              />
              <span className="flex flex-col">
                <span className="c-s15 c-w6 c-t1">{c.label}</span>
                <span className="c-s14 c-t2">{c.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {draft.raiseChoice === 'raise' ? (
        <>
          <Field id={id('raise-notice')} label="Email them">
            <select
              id={id('raise-notice')}
              value={draft.raiseNotice}
              onChange={(event) => setDraft((d) => ({ ...d, raiseNotice: event.target.value }))}
              className="c-input"
              style={{ maxWidth: 280 }}
            >
              {RAISE_NOTICE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="c-s14 c-t3 m-0">Before each one&apos;s first payment at the new price, with both prices, the day and how to cancel.</p>
          </Field>
          {box.loading ? (
            <p className="c-s14 c-t2 m-0">Loading who is on it…</p>
          ) : (
            <div className="rounded-[14px] p-3 flex flex-col gap-2" style={{ background: 'var(--raise)', border: '1px solid var(--raise-line)' }} data-testid="raise-box">
              <span className="c-s14 c-w6 c-t1">Who pays the new price</span>
              {box.groups.map((group) => (
                <RaiseGroup key={group.key} group={group} busy={busy} onTick={tick} />
              ))}
            </div>
          )}
        </>
      ) : null}
      <Problem text={problem} />
    </fieldset>
  );
}

/** Sell in the app (18k-i): the tick, what it does, and while Square still has to be set up, the button to that place
 *  for whoever may and a sentence for whoever may not. A line already sold stays unticked-able whatever Square's state. */
function SellInAppField({ draft, set, problem, busy, sell }) {
  const hint = sellInAppHint(sell.state, sell.canConnect, draft.choice);
  const blocked = draft.soldInApp !== true && sell.state !== null && sell.state !== 'ready';
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-start gap-3 min-h-11 c-s15 c-t1">
        <input
          type="checkbox"
          className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
          style={TICK}
          checked={draft.soldInApp === true}
          disabled={busy || blocked}
          aria-invalid={problem ? 'true' : undefined}
          onChange={(event) => set({ soldInApp: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span>Sell in the app</span>
          <span className="c-s14 c-t2">{hint.text}</span>
        </span>
      </label>
      {hint.button !== null ? (
        <PlaceLink to={sell.paymentsTo} guard>
          {hint.button}
        </PlaceLink>
      ) : null}
      <Problem text={problem} />
    </div>
  );
}

function TypeForm({ gymId, orgType, country, currency, options, taxRates, onRateAdded, draft, setDraft, problems, refused, busy, forWord, error, summary, sell, header, onSave, onCancel }) {
  const [addingRate, setAddingRate] = useState(false);
  const editing = draft.id !== null;
  const title = typeFormTitle(editing, forWord);
  const id = (name) => `membership-${name}-${gymId}`;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const text = (key) => (event) => set({ [key]: event.target.value });
  const choice = draft.choice;
  const hasTerm = choice === 'recurring' || choice === 'one_time' || choice === 'trial';
  const picksClasses = !(hasTerm && draft.access === 'gym_only') && options.length > 0;
  const tickedRates = taxRates.filter((r) => draft.taxRateIds.includes(r.id));
  // Saved in the order the form lists them, which is the order every bill and receipt names them in.
  const tickRate = (rateId, on) => {
    const next = on ? [...draft.taxRateIds, rateId] : draft.taxRateIds.filter((x) => x !== rateId);
    set({ taxRateIds: taxRates.filter((r) => next.includes(r.id)).map((r) => r.id) });
  };
  const toggleClass = (classId) =>
    set({ classIds: draft.classIds.includes(classId) ? draft.classIds.filter((c) => c !== classId) : [...draft.classIds, classId] });
  const first = firstProblem(problems);
  const formRef = useRef(null);
  // What was opened, to say when something has changed and is not saved yet (the reply's list of who is on it aside).
  const [opened] = useState(() => formKey(draft));
  const changed = editing && formKey(draft) !== opened;
  // Closing or reloading the tab with something typed asks first, as the browser does (as on a lead's page).
  const typed = formKey(draft) !== opened;
  useEffect(() => {
    if (!typed) return undefined;
    const ask = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [typed]);

  // A refused save shows its first wrong box: the button is at the bottom of a long form,
  // and a sentence under a box that has scrolled away is a sentence nobody reads. Once a
  // press, never while the person types.
  useEffect(() => {
    if (refused === 0) return;
    const box = formRef.current?.querySelector('[aria-invalid="true"]');
    if (!box) return;
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
    box.focus({ preventScroll: true });
  }, [refused]);

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      className="flex flex-col gap-5"
      aria-label={title}
    >
      {header}
      <StepsPage
        summaryTitle={editing ? "You're changing" : "You're adding"}
        summary={summary.lines.map((line) => ({ label: line.label, value: Array.isArray(line.value) ? line.value.map((text) => <span key={text} className="block">{text}</span>) : line.value }))}
        parts={[
          { key: 'name', title: 'Name it', children: (<>
      <Field id={id('name')} label="Name" problem={problems?.name}>
        <input
          id={id('name')}
          aria-invalid={problems?.name ? 'true' : undefined}
          value={draft.name}
          maxLength={MEMBERSHIP_NAME_MAX}
          onChange={text('name')}
          placeholder="For example: Gold Monthly"
          className="c-input"
        />
      </Field>

      <Field id={id('description')} label="Description (optional)" problem={problems?.description}>
        <input
          id={id('description')}
          aria-invalid={problems?.description ? 'true' : undefined}
          value={draft.description}
          maxLength={MEMBERSHIP_DESCRIPTION_MAX}
          onChange={text('description')}
          placeholder={descriptionExample(orgType)}
          className="c-input"
        />
      </Field>
          </>) },
          { key: 'paid', title: 'How is it paid?', children: (
        <div role="radiogroup" aria-label="How is it paid?" className="flex flex-col gap-2">
          {KIND_CHOICES.map((k) => {
            const picked = choice === k.value;
            return (
              <label
                key={k.value}
                className="flex items-start gap-3 rounded-[10px] px-3 py-2.5 min-h-11"
                style={{
                  background: picked ? 'var(--soft)' : 'transparent',
                  border: `1px solid ${picked ? 'var(--accent)' : 'var(--ctl-line)'}`,
                  opacity: editing && !picked ? 0.5 : 1,
                }}
              >
                <input
                  type="radio"
                  name={id('kind')}
                  className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                  style={TICK}
                  value={k.value}
                  checked={picked}
                  disabled={editing}
                  onChange={() => setDraft((d) => withChoice(d, k.value))}
                />
                <span className="flex flex-col">
                  <span className="c-s15 c-w6 c-t1">{k.label}</span>
                  <span className="c-s14 c-t2">{k.hint}</span>
                </span>
              </label>
            );
          })}
          {/* Said while adding too, when there is still a choice to make (Kd's click-through). */}
          <p className="c-s14 c-t2 m-0">
            {editing
              ? "How it is paid can't be changed once it is saved. To sell it another way, archive this one and add a new one."
              : "How it is paid can't be changed once it is saved. To sell it another way later, archive this one and add a new one."}
          </p>
        </div>
          ) },
          { key: 'price', title: 'Price and payment', children: (<>

        <Field id={id('price')} label={`Price (${currency})`} problem={problems?.price}>
          <input
            id={id('price')}
            aria-invalid={problems?.price ? 'true' : undefined}
            value={draft.price}
            inputMode="decimal"
            onChange={text('price')}
            placeholder={`For example: ${priceExample(currency)}`}
            className="c-input"
            style={{ maxWidth: 240 }}
          />
        </Field>

        {editing ? <RaiseField gymId={gymId} draft={draft} setDraft={setDraft} currency={currency} problem={problems?.raise} id={id} busy={busy} /> : null}

        {usesJoiningFee(choice) ? (
          <Field id={id('joining-fee')} label={`Joining fee (${currency})`} problem={problems?.joiningFee}>
            <input
              id={id('joining-fee')}
              aria-invalid={problems?.joiningFee ? 'true' : undefined}
              value={draft.joiningFee}
              inputMode="decimal"
              onChange={text('joiningFee')}
              placeholder="None"
              className="c-input"
              style={{ maxWidth: 240 }}
            />
            <p className="c-s14 c-t3 m-0">Charged once, on the first bill. Leave it empty for none.</p>
          </Field>
        ) : null}

        <fieldset className="c-field m-0 p-0" style={{ border: 0 }}>
          <legend className="c-label">Tax</legend>
          {taxRates.length > 0 ? <p className="c-s14 c-t3 m-0">Tick each tax charged on this membership. Leave all unticked for no tax.</p> : null}
          {taxRates.map((rate) => (
            <label key={rate.id} className="flex items-center gap-3 c-s15 c-t1" style={{ minHeight: 44 }}>
              <input type="checkbox" checked={draft.taxRateIds.includes(rate.id)} aria-invalid={problems?.tax ? 'true' : undefined} disabled={busy} onChange={(e) => tickRate(rate.id, e.target.checked)} />
              {`${rate.name} ${pcmToTaxRateText(rate.pcm)}%`}
            </label>
          ))}
          {tickedRates.length > 1 && !problems?.tax ? <p className="c-s14 c-t2 m-0">{`Together: ${togetherText(tickedRates)}`}</p> : null}
          {problems?.tax ? <p className="c-s14 m-0" style={BAD}>{problems.tax}</p> : null}
          {addingRate ? null : (
            <p className="c-s14 c-t3 m-0 flex flex-wrap items-center gap-2">
              {[taxRates.length === 0 ? 'You have no tax rates yet.' : null, editing ? 'Members who already hold it keep the taxes they were sold with.' : null].filter((line) => line !== null).join(' ') || null}
              <button type="button" className="c-btn-link c-s14 c-w6" style={{ minHeight: 44 }} disabled={busy} onClick={() => setAddingRate(true)}>
                Add a tax rate
              </button>
            </p>
          )}
        </fieldset>
        {addingRate ? (
          <NewRateInline
            gymId={gymId}
            country={country}
            onAdded={(rate) => {
              setAddingRate(false);
              onRateAdded(rate);
              set({ taxRateIds: [...draft.taxRateIds.filter((x) => x !== rate.id), rate.id] });
            }}
            onCancel={() => setAddingRate(false)}
          />
        ) : null}

        {hasTerm ? (
          <Field
            id={id('term-count')}
            label={choice === 'recurring' ? 'Charged every' : 'How long it lasts'}
            problem={problems?.termCount}
          >
            <div className="flex gap-2" style={{ maxWidth: 360 }}>
              <input
                id={id('term-count')}
                aria-invalid={problems?.termCount ? 'true' : undefined}
                value={draft.termCount}
                inputMode="numeric"
                onChange={text('termCount')}
                className="c-input"
                style={{ width: 104, flexShrink: 0 }}
              />
              <select
                aria-label={choice === 'recurring' ? 'Charged every: weeks, months or years' : 'How long it lasts: days, weeks, months or years'}
                value={draft.termUnit}
                onChange={text('termUnit')}
                className="c-input"
              >
                {termUnitOptions(choice).map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </Field>
        ) : null}

        {choice === 'recurring' ? (
          <Field id={id('contract')} label="Minimum term" problem={problems?.contractPeriods}>
            <select id={id('contract')} value={draft.contract} onChange={text('contract')} className="c-input" style={{ maxWidth: 280 }}>
              <option value="none">No minimum term</option>
              <option value="fixed">A minimum term</option>
            </select>
            {draft.contract === 'fixed' ? (
              <div className="flex flex-wrap items-center gap-2" style={{ maxWidth: 520 }}>
                <input
                  id={id('contract-periods')}
                  aria-label="How many payments the minimum term runs for"
                  aria-invalid={problems?.contractPeriods ? 'true' : undefined}
                  value={draft.contractPeriods}
                  inputMode="numeric"
                  onChange={text('contractPeriods')}
                  className="c-input"
                  style={{ width: 104, flexShrink: 0 }}
                />
                <span className="c-s15 c-t1">payments, then</span>
                <select aria-label="After the minimum term" value={draft.contractThen} onChange={text('contractThen')} className="c-input" style={{ maxWidth: 280 }}>
                  <option value="renews">it renews until they cancel</option>
                  <option value="ends">it ends</option>
                </select>
              </div>
            ) : null}
            <p className="c-s14 c-t3 m-0">
              {[
                draft.contract === 'fixed' ? contractHint(draft) : 'Members can cancel at any time.',
                editing ? 'Members who already hold it keep the minimum term they joined on.' : null,
              ]
                .filter((line) => line !== null)
                .join(' ')}
            </p>
          </Field>
        ) : null}

        {choice === 'recurring' && draft.contract === 'fixed' ? (
          <Field id={id('leave-fee')} label={`Early cancellation fee (${currency})`} problem={problems?.leaveFee}>
            <input
              id={id('leave-fee')}
              aria-invalid={problems?.leaveFee ? 'true' : undefined}
              value={draft.leaveFee}
              inputMode="decimal"
              onChange={text('leaveFee')}
              placeholder="None"
              className="c-input"
              style={{ maxWidth: 240 }}
            />
            <p className="c-s14 c-t3 m-0">
              {[
                'Added once to the bills of a member you cancel early, inside the minimum term. Members you release for a reason, such as moving away, pay none. Leave it empty for none.',
                editing ? 'Members who already hold it keep the fee they joined on.' : null,
              ]
                .filter((line) => line !== null)
                .join(' ')}
            </p>
          </Field>
        ) : null}

        {choice === 'recurring' ? (
          <Field id={id('notice')} label="Notice to cancel" problem={problems?.noticeDays}>
            <div className="flex flex-wrap items-center gap-2" style={{ maxWidth: 520 }}>
              <input
                id={id('notice')}
                aria-invalid={problems?.noticeDays ? 'true' : undefined}
                value={draft.noticeDays}
                inputMode="numeric"
                onChange={text('noticeDays')}
                className="c-input"
                style={{ width: 104, flexShrink: 0 }}
              />
              <span className="c-s15 c-t1">days</span>
            </div>
            <p className="c-s14 c-t3 m-0">
              {[noticeHint(draft), editing ? 'Members who already hold it keep the notice they joined on.' : null]
                .filter((line) => line !== null)
                .join(' ')}
            </p>
          </Field>
        ) : null}

        <Field id={id('cooling-off')} label="Cooling-off period" problem={problems?.coolingOffDays}>
          <div className="flex flex-wrap items-center gap-2" style={{ maxWidth: 520 }}>
            <input
              id={id('cooling-off')}
              aria-invalid={problems?.coolingOffDays ? 'true' : undefined}
              value={draft.coolingOffDays}
              inputMode="numeric"
              onChange={text('coolingOffDays')}
              className="c-input"
              style={{ width: 104, flexShrink: 0 }}
            />
            <span className="c-s15 c-t1">days</span>
          </div>
          <p className="c-s14 c-t3 m-0">
            {[coolingOffHint(draft), editing ? 'Members who already hold it keep the cooling-off period they joined on.' : null]
              .filter((line) => line !== null)
              .join(' ')}
          </p>
        </Field>

        {choice === 'recurring' ? <ReminderField gymId={gymId} draft={draft} set={set} problem={problems?.renewalReminderDays} id={id} when="every_renewal" /> : null}
        {choice === 'recurring' && draft.contract === 'fixed' ? <ReminderField gymId={gymId} draft={draft} set={set} problem={problems?.termReminderDays} id={id} when="term_end" /> : null}

        {choice === 'pack' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" style={{ maxWidth: 480 }}>
            <Field id={id('pack-classes')} label="Classes in the pack" problem={problems?.packClasses}>
              <input id={id('pack-classes')} aria-invalid={problems?.packClasses ? 'true' : undefined} value={draft.packClasses} inputMode="numeric" onChange={text('packClasses')} className="c-input" />
            </Field>
            <Field id={id('pack-days')} label="Days to use them in" problem={problems?.packDays}>
              <input id={id('pack-days')} aria-invalid={problems?.packDays ? 'true' : undefined} value={draft.packDays} inputMode="numeric" onChange={text('packDays')} className="c-input" />
            </Field>
          </div>
        ) : null}
          </>) },
          ...(hasTerm || picksClasses || choice === 'pack' ? [{ key: 'includes', title: 'What it includes', children: (<>
          {hasTerm ? (
            <Field id={id('access')} label="Classes">
              <select id={id('access')} value={draft.access} onChange={text('access')} className="c-input">
                {accessChoices(orgType).map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          {hasTerm && draft.access === 'limited' ? (
            <Field id={id('limit')} label="How many classes" problem={problems?.bookingsLimit}>
              <div className="flex gap-2" style={{ maxWidth: 360 }}>
                <input
                  id={id('limit')}
                  aria-invalid={problems?.bookingsLimit ? 'true' : undefined}
                  value={draft.bookingsLimit}
                  inputMode="numeric"
                  onChange={text('bookingsLimit')}
                  className="c-input"
                  style={{ width: 104, flexShrink: 0 }}
                />
                <select aria-label="How many classes: a week or a month" value={draft.bookingsPeriod} onChange={text('bookingsPeriod')} className="c-input">
                  {LIMIT_PERIOD_CHOICES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </Field>
          ) : null}

          {picksClasses ? (
            <Field id={id('scope')} label="Which classes" problem={problems?.classes}>
              <select id={id('scope')} aria-invalid={problems?.classes ? 'true' : undefined} value={draft.classScope} onChange={text('classScope')} className="c-input">
                <option value="all">Every class</option>
                <option value="some">Only the classes I tick</option>
                {choice === 'pack' ? <option value="none">No classes: personal training only</option> : null}
              </select>
              {draft.classScope === 'some' ? (
                <div className="flex flex-col mt-1">
                  {options.map((option) => (
                    <label key={option.id} className="flex items-center gap-3 min-h-11 c-s15 c-t1">
                      <input
                        type="checkbox"
                        className="w-[18px] h-[18px] flex-shrink-0"
                        style={TICK}
                        checked={draft.classIds.includes(option.id)}
                        onChange={() => toggleClass(option.id)}
                      />
                      {option.name}
                    </label>
                  ))}
                </div>
              ) : null}
            </Field>
          ) : null}

          {choice !== 'day_pass' ? (
            <label className="flex items-start gap-3 min-h-11 c-s15 c-t1">
              <input
                type="checkbox"
                className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                style={TICK}
                checked={draftIncludesPt(draft)}
                disabled={packForPtOnly(draft)}
                onChange={(event) => set({ includesPt: event.target.checked })}
              />
              <span className="flex flex-col gap-0.5">
                <span>Includes personal training</span>
                <span className="c-s14 c-t2">
                  {choice === 'pack'
                    ? `Each session booked with ${aCoach(orgType)} uses one from the pack.`
                    : `Sessions with ${aCoach(orgType)} can be booked on this membership.`}
                </span>
              </span>
            </label>
          ) : null}

          {canLimitPt(draft) ? (
            <Field id={id('pt-access')} label="Personal training sessions">
              <select id={id('pt-access')} value={draft.ptAccess} onChange={text('ptAccess')} className="c-input">
                {PT_LIMIT_CHOICES.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          {draftLimitsPt(draft) ? (
            <Field id={id('pt-limit')} label="How many sessions" problem={problems?.ptLimit}>
              <div className="flex gap-2" style={{ maxWidth: 360 }}>
                <input
                  id={id('pt-limit')}
                  aria-invalid={problems?.ptLimit ? 'true' : undefined}
                  value={draft.ptLimit}
                  inputMode="numeric"
                  onChange={text('ptLimit')}
                  className="c-input"
                  style={{ width: 104, flexShrink: 0 }}
                />
                <select aria-label="How many sessions: a week or a month" value={draft.ptPeriod} onChange={text('ptPeriod')} className="c-input">
                  {LIMIT_PERIOD_CHOICES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <span className="c-s14 c-t2">
                A week is Monday to Sunday; a month is the calendar month. Sessions not used are not carried over. Past the limit, a pack pays if the person has one.
              </span>
            </Field>
          ) : null}
          </>) }] : []),
          ...(usesSellInApp(choice) ? [{ key: 'app', title: 'In the app', children: (
          <SellInAppField draft={draft} set={set} problem={problems?.soldInApp} busy={busy} sell={sell} />
          ) }] : []),
        ]}
      />

      {/* Save and Cancel stay at the foot of the screen however long the page is, on every screen (Kd, 18w and V4b-ii). */}
      <div className="flex flex-col gap-2 c-save-stuck" data-testid="type-form-save">
        {summary.short !== '' ? <p className="c-s14 c-t2 m-0 c-type-bar-sum">{`${editing ? "You're changing" : "You're adding"}: ${summary.short}`}</p> : null}
        {first !== null ? (
          <p className="c-s14 c-w6 m-0" style={BAD} role="alert">
            {NOT_SAVED}
          </p>
        ) : null}
        {error ? (
          <p className="c-s14 m-0" style={BAD} role="alert">
            {error}
          </p>
        ) : null}
        {first === null && !error && changed ? <p className="c-s14 c-t2 m-0" role="status">You have changes that aren&apos;t saved.</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className="c-btn c-btn-p">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
            {editing ? 'Save changes' : 'Add membership type'}
          </button>
          <button type="button" disabled={busy} onClick={onCancel} className="c-btn c-btn-s">
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}

/** What the last press on one row did, or why it failed, said in that row. */
function RowNote({ error, done }) {
  const ref = useRef(null);
  const shown = error ?? done;
  useEffect(() => {
    const box = ref.current;
    if (shown && box && typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  if (!shown) return null;
  return (
    <p ref={ref} className="c-s15 m-0" style={error ? BAD : { color: 'var(--good)' }} role={error ? 'alert' : 'status'}>
      {shown}
    </p>
  );
}

/** `form`: this type's own form while it is being changed, or null. `box`: the box of
 *  who gets this type, while it is open. `note`: what the last press about this type did. */
// `agreementLine`: which of the business's agreements it is signed with, once it has more than
// one (18u-ii-a); `agreementTo`: Settings, for whoever may open it there.
function TypeRow({ type, orgType, website = 'live', taxLine = null, agreementLine = null, agreementTo = null, sell = null, readOnly, busy, formOpen, ties, note = null, onEdit, onArchive, onGive, onUndo }) {
  const [asking, setAsking] = useState(false);
  // Sold in the app (18k-i): the tag while members can buy it; while Square still has to be set up, why not, and the
  // button to that place for whoever may.
  const sold = sell === null ? null : soldInAppWords(type, readOnly ? 'no_plan' : sell.state, orgWords(orgType).it);
  // No plan with us is not Square's to fix: its sentence stands alone (the page says why at the top).
  const fix = sold?.line && !readOnly ? sellInAppHint(sell.state, sell.canConnect).button : null;
  const price = priceParts(type);
  return (
    <li className="c-item" data-testid="membership-type-row" data-type-row={type.id}>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="flex flex-col gap-1 min-w-0 md:flex-1">
          {/* The kind and "Sold in the app" are plain words: nothing here needs attention. */}
          <p className="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="c-s15 c-w6 c-t1 break-words min-w-0">{type.name}</span>
            <span className="c-s14 c-t2">{kindTag(type)}</span>
            {sold?.tag ? (
              <>
                <span className="c-s14 c-t2" aria-hidden="true">
                  ·
                </span>
                <span className="c-s14 c-t2">{sold.tag}</span>
              </>
            ) : null}
            {/* Ticked in Your website (Q1): on it, with Join, only while the website is live and shows Memberships (Q3). */}
            {type.shownOnPage === true && type.archivedAt === null ? (
              <>
                <span className="c-s14 c-t2" aria-hidden="true">
                  ·
                </span>
                <span className="c-s14 c-t2">{website === 'live' ? 'On your website' : 'Ticked for your website'}</span>
              </>
            ) : null}
          </p>
          {type.description ? <p className="c-s14 c-t2 m-0 break-words">{type.description}</p> : null}
          {joiningFeeLine(type) !== null ? <p className="c-s14 c-t2 m-0">{joiningFeeLine(type)}</p> : null}
          {contractLine(type) !== null ? <p className="c-s14 c-t2 m-0">{contractLine(type)}</p> : null}
          {leaveFeeLine(type) !== null ? <p className="c-s14 c-t2 m-0">{leaveFeeLine(type)}</p> : null}
          {noticeLine(type) !== null ? <p className="c-s14 c-t2 m-0">{noticeLine(type)}</p> : null}
          {coolingOffLine(type) !== null ? <p className="c-s14 c-t2 m-0">{coolingOffLine(type)}</p> : null}
          {reminderLines(type).map((text) => (
            <p key={text} className="c-s14 c-t2 m-0">
              {text}
            </p>
          ))}
          {taxLine !== null ? <p className="c-s14 c-t2 m-0">{taxLine}</p> : null}
          <p className="c-s14 c-t2 m-0">{includesLine(type, orgType)}</p>
          {sold?.line ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="c-s14 c-t2">{sold.line}</span>
              {fix !== null ? <PlaceLink to={sell.paymentsTo}>{fix}</PlaceLink> : null}
            </div>
          ) : null}
          {agreementLine !== null ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="c-s14 c-t2">{agreementLine}</span>
              <PlaceLink to={otherAgreementTo(agreementTo, type.agreementId)} aria-label={`Open the agreement for ${type.name}`} className="c-btn c-btn-s c-btn-sm">
                Open agreement
              </PlaceLink>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-2 flex-shrink-0 md:items-end md:text-right">
          <div className="flex flex-col">
            <span className="c-h3">{price.price}</span>
            {price.detail !== null ? <span className="c-s14 c-t2">{price.detail}</span> : null}
          </div>
          {asking ? null : (
          <div className="flex flex-wrap gap-2 md:justify-end">
            <button
              type="button"
              disabled={readOnly || busy || formOpen}
              onClick={() => onEdit(type)}
              aria-label={`Edit ${type.name}`}
              className="c-btn c-btn-s c-btn-sm"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={readOnly || busy || formOpen}
              onClick={() => setAsking(true)}
              aria-label={`Archive ${type.name}`}
              className="c-btn c-btn-s c-btn-sm"
            >
              Archive
            </button>
          </div>
          )}
        </div>
      </div>
      <TypeTies type={type} ties={ties} off={readOnly || busy || formOpen} busy={busy} onGive={onGive} onUndo={onUndo} />
      {note !== null ? <RowNote error={note.error} done={note.done} /> : null}
      {asking ? (
        <ConfirmInline
          question={`Archive ${type.name}? It leaves your list of what you sell. Nothing is deleted, and you can put it back.`}
          confirmLabel="Archive"
          busy={busy}
          onConfirm={() => {
            setAsking(false);
            onArchive(type);
          }}
          onCancel={() => setAsking(false)}
          newLook
        />
      ) : null}
    </li>
  );
}

/** What the last press did, or why it failed, brought into view: the row that was pressed
 *  may be a long way up the page. */
function Notes({ error, listError, done }) {
  const ref = useRef(null);
  const shown = error ?? listError ?? done;
  useEffect(() => {
    const box = ref.current;
    if (shown && box && typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  if (!shown) return null;
  return (
    <div ref={ref} className="flex flex-col gap-2">
      {error ? (
        <p className="c-s15 m-0" style={BAD} role="alert">
          {error}
        </p>
      ) : null}
      {listError ? (
        <p className="c-s15 m-0" style={BAD} role="alert">
          {listError}
        </p>
      ) : null}
      {done ? (
        <p className="c-s15 m-0" style={{ color: 'var(--good)' }} role="status">
          {done}
        </p>
      ) : null}
    </div>
  );
}

/** `openBox`: a name from the member list and the type it counts as, whose box opens as
 *  the page does (a button on another page led here); `onBoxOpened` is told once it has. */
/** `section`: the tab the address asks for (`{ key, tab }`, a new `key` at every press of a link
 *  here); the price list without one. */
/** `typePage`: the address of a type's page, from the Memberships page ({ open, set }), so the browser's Back closes it
 *  as Cancel does; null where there is no address (the tests that draw the panel alone). */
/** Memberships ticked for the website that visitors do not see (Q3): the website is not published, or hides its Memberships
 *  part. Says why, with the button to Your website for whoever may change it, and who can for everyone else. */
const WEBSITE_NOT_SHOWING = {
  not_published: { line: 'Your website is not published, so visitors don’t see the memberships ticked for it.', ask: 'The owner can publish it in Your website.' },
  memberships_hidden: {
    line: 'Memberships is hidden on your website, so visitors don’t see the memberships ticked for it.',
    ask: 'The owner can show it again in Your website.',
  },
  taken_down: {
    line: 'KWAZO took your website offline, so visitors don’t see the memberships ticked for it.',
    ask: 'The owner can find out why in Your website.',
  },
};

export function WebsiteNotShowing({ website, ticked, to }) {
  const why = ticked && Object.hasOwn(WEBSITE_NOT_SHOWING, website) ? WEBSITE_NOT_SHOWING[website] : null;
  if (why === null) return null;
  return (
    <div className="c-callout flex-col items-start mx-4 mb-4 md:mx-6" data-testid="website-not-showing">
      <p className="c-s15 m-0">{why.line}</p>
      {to !== null ? <PlaceLink to={to}>Open Your website</PlaceLink> : <p className="c-s14 c-t2 m-0">{why.ask}</p>}
    </div>
  );
}

export default function MembershipTypesPanel({ org, readOnly, openBox = null, onBoxOpened, openChange = null, onChangeMissing, section = null, typePage = null }) {
  const gymId = org.id;
  const tabsId = useId();
  const asked = { key: section?.key ?? null, tab: section?.tab ?? 'price' };
  const [opened, setOpened] = useState(asked);
  if (opened.key !== asked.key) setOpened(asked);
  const tab = opened.key === asked.key ? opened.tab : asked.tab;
  const setTab = (next) => setOpened({ key: asked.key, tab: next });
  const [list, setList] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [showProblems, setShowProblems] = useState(false);
  const [refused, setRefused] = useState(0);
  const [busy, setBusy] = useState(false);
  // What putting a type back took off it (18b-v-b); null for nothing to say.
  const [restored, setRestored] = useState(null);
  // What a Save that raised members already on a line did, said in that line's row (18w).
  const [savedNote, setSavedNote] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  // The name from the member list the form was opened for, and the name whose
  // "Set up" question is open.
  const [draftWord, setDraftWord] = useState(null);
  const [choosing, setChoosing] = useState(null);
  // Whether Square can take a member's payment (18k-i), for Sell in the app; null while it is not known.
  const [payments, setPayments] = useState(null);

  const load = useCallback(
    (isLive = () => true) =>
      orgService
        .getMembershipTypes(gymId)
        .then((res) => {
          if (!isLive()) return;
          setList(res.data);
          setLoadError(null);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your membership types."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void load(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Read once as the page opens; not known, the page says only whether a line is on.
  useEffect(() => {
    let live = true;
    orgService
      .getGymPayments(gymId)
      .then((res) => {
        if (live) setPayments(res.data.payments);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [gymId]);

  const run = async (request, fallback) => {
    setBusy(true);
    setActionError(null);
    setRestored(null);
    setSavedNote(null);
    try {
      const res = await request();
      setList(res.data);
      return res.data;
    } catch (err) {
      const said = errorText(err, fallback);
      if (errorCode(err) === 'membership_type_changed') {
        // The form holds an older version: show the list as it is now, the form closed, the reason in that type's row.
        const id = draft?.id ?? null;
        closeForm();
        if (id !== null) setSavedNote({ typeId: id, text: null, error: said });
        else setActionError(said);
        void load();
      } else setActionError(said);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const editing = draft !== null && draft.id !== null ? (list?.types ?? []).find((t) => t.id === draft.id) : undefined;
  // A type is changed in the money it was made in; a new one is in the gym's.
  const draftCurrency = editing?.currency ?? list?.currency ?? null;
  const problems = draft !== null && draftCurrency !== null ? draftProblems(draft, draftCurrency, list?.taxRates ?? []) : null;

  const closeForm = () => {
    setDraft(null);
    setDraftWord(null);
    setShowProblems(false);
    setRefused(0);
    setActionError(null);
    typePage?.set(false);
  };

  const fromList = useListMemberships(gymId, list?.types);
  const anyBusy = busy || fromList.busy;
  const sell = { state: squareSellState(payments), canConnect: payments?.canConnect === true, paymentsTo: placeFor(org.slug, viewerPrivileges(org), 'payments') };

  // A button on another page led here for one membership: open its box, once.
  const led = useRef(false);
  const openFromList = fromList.open;
  useEffect(() => {
    if (openBox === null || led.current || list === null) return;
    led.current = true;
    // An address somebody kept or made by hand may name a membership that has gone, or
    // no name the list could hold: said in a sentence, never left blank.
    const found = list.types.some((t) => t.id === openBox.typeId) && openBox.word.length <= MEMBER_LIST_MAX_STATUS_CHARS;
    if (!readOnly && found) void openFromList(openBox.word, openBox.typeId);
    else if (!readOnly) void Promise.resolve().then(() => setActionError('That membership is not on this page now.'));
    onBoxOpened?.();
    // Once: `led` holds it, whatever the page draws again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBox, list, readOnly]);

  // Who gets a type is asked in a box in the middle; what the last press did is said in that
  // type's row while it is on the page, and under the list otherwise.
  const liveIds = (list?.types ?? []).map((t) => t.id);
  const noteRow = fromList.preview === null && fromList.at !== null && liveIds.includes(fromList.at) ? fromList.at : null;
  const giveBox =
    fromList.preview === null ? null : (
      <GiveBox
        key={`${fromList.preview.word}-${fromList.preview.type.id}-${JSON.stringify(fromList.preview.counts)}`}
        preview={fromList.preview}
        counted={fromList.words.some((w) => w.word === fromList.preview.word && w.link !== null && w.link.typeId === fromList.preview.type.id)}
        busy={fromList.busy}
        error={fromList.error}
        taxLine={typeTaxLine((list?.types ?? []).find((t) => t.id === fromList.preview.type.id) ?? { taxRateIds: [] }, list)}
        onGive={(body) => void fromList.give(body)}
        onCancel={fromList.closeBox}
      />
    );
  // One thing at a time: a form, a "Set up" question or the box of who gets it.
  const locked = draft !== null || choosing !== null || fromList.preview !== null;

  const save = async () => {
    setShowProblems(true);
    if (draft !== null && problems !== null) setRefused((n) => n + 1);
    if (draft === null || draftCurrency === null || problems !== null || readOnly || busy) return;
    const body = draftBody(draft, draftCurrency);
    const had = new Set((list?.types ?? []).map((t) => t.id));
    const forWord = draftWord;
    const saved =
      draft.id === null
        ? await run(() => orgService.createMembershipType(gymId, body), "We couldn't add that membership type. Please try again.")
        : await run(() => orgService.updateMembershipType(gymId, draft.id, body), "We couldn't save that change. Please try again.");
    if (saved === null) return;
    const made = draft.id === null ? saved.types.find((t) => !had.has(t.id)) : undefined;
    // Back on the price list at the type's own row, where what happened is said.
    if (made !== undefined) backTo.current = { type: made.id };
    closeForm();
    if (draft.id !== null) setSavedNote({ typeId: draft.id, text: body.raise !== undefined ? raisedNote(saved.raised ?? 0, body.raise.noticeDays) : 'Saved.' });
    else if (forWord === null && made !== undefined) setSavedNote({ typeId: made.id, text: 'Added to your price list.' });
    // Added for a name from the member list: next, who gets it.
    if (forWord !== null && made !== undefined) void fromList.open(forWord.word, made.id);
  };

  /** "Set up" on a name from the member list: the form with its name filled in. */
  const setUpAsNew = (word) => {
    setChoosing(null);
    setActionError(null);
    setShowProblems(false);
    setDraftWord(word);
    setRestored(null);
    setTab('price');
    backTo.current = { word: word.word };
    typePage?.set(true);
    setDraft({ ...emptyDraft(), name: word.word });
  };

  const startDraft = (next) => {
    setActionError(null);
    setRestored(null);
    setSavedNote(null);
    setShowProblems(false);
    // Opened from the Discounts or Tax tab, it is saved on the price list, where its row is.
    setTab('price');
    backTo.current = next.id === null ? { add: true } : { type: next.id };
    typePage?.set(true);
    setDraft(next);
  };

  const formOpen = draft !== null && draftCurrency !== null;
  // A type being added or changed is a page of its own (V4b-ii, board `MembershipAdd`): it opens at the top, its
  // title in front of the keys, wherever on the list its button was; closed, the page is back where it was opened (the
  // type's row, the name's row or Add), the keys on that place's own button.
  const formTitle = useRef(null);
  const addButton = useRef(null);
  // { type: id } | { word } | { add: true } | null
  const backTo = useRef(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (formOpen) {
      if (wasOpen.current) return;
      wasOpen.current = true;
      const title = formTitle.current;
      if (title && typeof title.scrollIntoView === 'function') title.scrollIntoView({ block: 'start' });
      title?.focus({ preventScroll: true });
      return;
    }
    wasOpen.current = false;
    // Closed by Cancel or Save, the page steps back in the browser's history first, and the browser puts back where
    // that entry was scrolled: the way back to the row waits for it, so it is the last word.
    if (typePage !== null && typePage.open) return;
    const at = backTo.current;
    backTo.current = null;
    if (at === null) return;
    const rowOf = (attr, value) => [...document.querySelectorAll(`[${attr}]`)].find((el) => el.getAttribute(attr) === value) ?? null;
    const place = at.add ? addButton.current : at.type !== undefined ? rowOf('data-type-row', at.type) : rowOf('data-word-row', at.word);
    if (place === null) return;
    if (typeof place.scrollIntoView === 'function') place.scrollIntoView({ block: 'center' });
    const key = at.add ? place : place.querySelector(at.type !== undefined ? 'button[aria-label^="Edit "]' : 'button');
    if (key && !key.disabled) key.focus({ preventScroll: true });
    // typePage is drawn again each time; what matters is whether its address is still open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, typePage?.open]);
  // The browser's Back took the page's address away: the page closes, as Cancel. An address kept with no page open
  // (a reload, Forward) is tidied away.
  const wasOnPage = useRef(typePage?.open === true);
  useEffect(() => {
    if (typePage === null) return;
    if (wasOnPage.current && !typePage.open && formOpen) closeForm();
    else if (typePage.open && !formOpen && draft === null && list !== null) typePage.set(false);
    wasOnPage.current = typePage.open;
    // closeForm and typePage are drawn again each time; what matters is the address and the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typePage?.open, formOpen, list]);

  // A button on another page led here to change one membership (Your website's Change): its page opens, once. One that has
  // gone, or a console that cannot change memberships now, says so and the address is tidied.
  const changeLed = useRef(false);
  useEffect(() => {
    if (openChange === null || changeLed.current || list === null) return;
    changeLed.current = true;
    const type = list.types.find((t) => t.id === openChange) ?? null;
    if (!readOnly && type !== null) {
      void Promise.resolve().then(() => startDraft(draftFromType(type)));
      return;
    }
    if (!readOnly) void Promise.resolve().then(() => setActionError('That membership is not on this page now.'));
    onChangeMissing?.();
    // Once: `changeLed` holds it, whatever the page draws again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openChange, list, readOnly]);
  const formWords = draftWord === null ? null : formWordsFor(draftWord);
  const leaveForm = () => {
    if (!busy) closeForm();
  };
  // Inside the form, so its save bar can stay at the foot of the window however short the window is.
  const formHeader = !formOpen ? null : (
      <header className="flex flex-col gap-1.5 min-w-0">
        {/* The way back to the price list, as Cancel; nothing typed here is saved by it. */}
        <nav aria-label="You are here" className="flex flex-wrap items-center gap-x-2 c-s14">
          <button type="button" className="c-btn-link c-s14 c-w6" disabled={busy} onClick={leaveForm}>
            Memberships
          </button>
          <span className="c-t3" aria-hidden="true">
            ›
          </span>
          <button type="button" className="c-btn-link c-s14 c-w6" disabled={busy} onClick={leaveForm}>
            Price list
          </button>
        </nav>
        <h1 ref={formTitle} tabIndex={-1} className="c-h1" style={{ outline: 'none' }}>
          {typeFormTitle(draft.id !== null, formWords)}
        </h1>
        <p className="c-s15 c-t2 m-0" style={{ maxWidth: 640 }}>
          {typeFormHint(draft.id !== null, formWords)}
        </p>
      </header>
  );
  const form = formOpen ? (
    <TypeForm
      header={formHeader}
      gymId={gymId}
      orgType={org.orgType}
      country={org.country ?? null}
      currency={draftCurrency}
      options={classOptions(list, editing)}
      taxRates={list?.taxRates ?? []}
      onRateAdded={(rate) => setList((was) => (was === null ? was : { ...was, taxRates: [...was.taxRates.filter((r) => r.id !== rate.id), { id: rate.id, name: rate.name, pcm: rate.pcm }] }))}
      draft={draft}
      setDraft={setDraft}
      problems={showProblems ? problems : null}
      refused={refused}
      busy={busy}
      forWord={formWords}
      error={actionError}
      summary={typeSummary(draft, draftCurrency, list, org.orgType, classOptions(list, editing))}
      sell={sell}
      onSave={() => void save()}
      onCancel={closeForm}
    />
  ) : null;
  const summary = withSetUpCount(typesSummary(list), fromList.words);
  // The country is a box in Settings' details section ("Gym details", "Studio details"),
  // for whoever may change them: its button opens Settings there, at that box.
  const countryTo = placeFor(org.slug, viewerPrivileges(org), 'country');
  const agreementTo = placeFor(org.slug, viewerPrivileges(org), 'agreement');
  const websiteTo = placeFor(org.slug, viewerPrivileges(org), 'website');
  const canSetCountry = countryTo !== null;
  const details = `${orgWords(org.orgType).itCap} details`;

  if (formOpen && loadError === null) {
    return <div className="c-page c-touch-44">{form}</div>;
  }

  return (
    <div className="c-page c-touch-44">
      <header className="c-page-headrow">
        <div className="flex flex-col gap-1.5 min-w-0" style={{ flex: '1 1 360px' }}>
          <h1 className="c-h1">Memberships</h1>
          {org.name ? <p className="c-sub">{org.name}</p> : null}
          <p className="c-s15 c-t2 m-0" style={{ maxWidth: 640 }}>
            Your own list of what you sell. You name each one, set its price, and choose how it is paid and what it
            includes.
            {list?.currency ? ` New prices are in ${list.currency}.` : ''}
          </p>
        </div>
        {list !== null && loadError === null && list.currency !== null && canAddType(list) ? (
          <button
            type="button"
            disabled={readOnly || anyBusy || locked}
            ref={addButton}
            onClick={() => startDraft(emptyDraft())}
            className="c-btn c-btn-p w-full md:w-auto flex-shrink-0"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add a membership type
          </button>
        ) : null}
      </header>

      {/* A gym with no live plan sees everything and changes nothing (§4.2). */}
      {readOnly ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2 m-0">{readOnlyNote(org.orgType)}</p>
        </section>
      ) : null}

      {loadError !== null ? (
        <ConsoleFailed message={loadError} onRetry={() => void load()} newLook />
      ) : list === null ? (
        <ConsoleLoading label="Loading your membership types…" newLook />
      ) : (
        <>
            <div className="c-utabs" role="tablist" aria-label="Memberships">
              {MEMBERSHIP_TABS.map(({ key, label }) => (
                <button
                  key={key}
                  id={`${tabsId}-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  aria-controls={`${tabsId}-${key}-panel`}
                  onClick={() => setTab(key)}
                  className={tab === key ? 'c-utab c-utab-on' : 'c-utab'}
                >
                  {label}
                  {key === 'price' ? (
                    <>
                      {' '}
                      <span className="c-n">{String(list.types.length)}</span>
                    </>
                  ) : null}
                </button>
              ))}
            </div>
          <div role="tabpanel" id={`${tabsId}-price-panel`} aria-labelledby={`${tabsId}-price`} hidden={tab !== 'price'} className="c-tabpanel">
          {list.currency === null ? (
            <div className="c-callout flex-col items-start">
              <p className="c-s15 m-0">
                {canSetCountry
                  ? `Set your country in ${details} before adding a membership type. Prices are in your country's own money.`
                  : `A membership type can't be added until your country is set. Ask the owner to set it in ${details}. Prices are in your country's own money.`}
              </p>
              <PlaceLink to={countryTo} className="c-btn c-btn-s">
                Set your country
              </PlaceLink>
            </div>
          ) : canAddType(list) ? null : (
            <p className="c-s15 c-t2 m-0">{TOO_MANY_TYPES}</p>
          )}

          <section className="c-card overflow-clip" aria-label="What you sell">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-5 pb-4 md:px-6">
              <h2 className="c-h2">What you sell</h2>
              {summary ? <span className="c-s14 c-t3">{summary}</span> : null}
            </div>
            <WebsiteNotShowing website={list.website ?? 'live'} ticked={list.types.some((t) => t.shownOnPage === true)} to={websiteTo} />
            {list.types.length > 0 ? (
              <ul className="c-items px-4 pb-4 md:px-6 md:pb-6">
                {list.types.map((type) => (
                  <TypeRow
                    key={type.id}
                    type={type}
                    orgType={org.orgType}
                    website={list.website ?? 'live'}
                    taxLine={typeTaxLine(type, list)}
                    agreementLine={priceAgreementLine(list, type)}
                    agreementTo={agreementTo}
                    sell={sell}
                    readOnly={readOnly}
                    busy={anyBusy}
                    formOpen={locked}
                    ties={typeTies(type, fromList.words, !readOnly)}
                    note={noteRow === type.id ? { error: fromList.error, done: fromList.done } : savedNote?.typeId === type.id ? { error: savedNote.error ?? null, done: savedNote.text } : null}
                    onGive={(word, t) => void fromList.open(word.word, t.id)}
                    onUndo={(word) => void fromList.undo(word)}
                    onEdit={(t) => startDraft(draftFromType(t))}
                    onArchive={(t) => {
                      if (draft?.id === t.id) closeForm();
                      void run(() => orgService.archiveMembershipType(gymId, t.id), "We couldn't archive that. Please try again.");
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="c-s15 c-t2 m-0 px-5 pb-5 md:px-6 md:pb-6" style={{ maxWidth: 640 }}>
                You haven&apos;t added anything yet. Add each thing you sell, with your own name and price: a monthly
                membership, a 10-class pack, a day pass, a free trial week.
              </p>
            )}
          </section>

          <NotSetUp
            rows={notSetUp(fromList.words)}
            types={list.types}
            canCreate={list.currency !== null && canAddType(list)}
            off={readOnly || anyBusy || locked}
            busy={anyBusy}
            choosing={choosing}
            // With nothing for sale yet there is nothing to choose between: straight to the form.
            onChoose={(word) => (word !== null && list.types.length === 0 ? setUpAsNew(word) : setChoosing(word === null ? null : word.word))}
            onExisting={(word, typeId) => {
              setChoosing(null);
              void fromList.open(word.word, typeId);
            }}
            onNew={setUpAsNew}
            onUndo={(word) => void fromList.undo(word)}
          />

          {giveBox}

          {/* A refused save is said in the form, beside its button; what a press about one
              membership did is said in that membership's row. */}
          <Notes
            error={actionError}
            listError={fromList.preview === null && noteRow === null ? fromList.error : null}
            done={noteRow === null ? fromList.done : null}
          />

          {restored !== null ? (
            <p className="c-s15 m-0" style={{ color: 'var(--warn)' }} role="status">
              {restored}
            </p>
          ) : null}
          {list.archivedTotal > 0 ? (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                aria-expanded={showArchived}
                className="c-btn c-btn-s self-start"
              >
                {showArchived ? 'Hide archived' : `Show archived (${String(list.archivedTotal)})`}
              </button>
              {showArchived ? (
                <>
                  <section className="c-card overflow-hidden" aria-label="Archived">
                    <ul className="flex flex-col m-0 p-0 list-none">
                      {list.archived.map((type, i) => (
                        <li key={type.id} className="px-5 py-3 md:px-6 flex flex-wrap items-center gap-3" style={i > 0 ? LINE : undefined}>
                          <div className="flex flex-col flex-grow min-w-0">
                            <span className="c-s15 c-w6 c-t2 break-words">{type.name}</span>
                            <span className="c-s14 c-t3">
                              {kindTag(type)} · {termLine(type)}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={readOnly || anyBusy || locked}
                            onClick={() =>
                              void run(() => orgService.restoreMembershipType(gymId, type.id), "We couldn't put that back. Please try again.").then((next) => setRestored(next === null ? null : restoredTypeWords(type, next)))
                            }
                            aria-label={`Put back ${type.name}`}
                            className="c-btn c-btn-s c-btn-sm"
                          >
                            Put back
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                  {archivedNote(list) !== null ? <p className="c-s14 c-t2 m-0">{archivedNote(list)}</p> : null}
                </>
              ) : null}
            </div>
          ) : null}
          {/* Billing rules (18a-i), under the price list bills are made from. */}
          <BillSettingsCard gymId={gymId} readOnly={readOnly} readOnlyLine={readOnlyNote(org.orgType)} />
          </div>
          {/* Discounts and Tax for memberships, each a tab beside the price list (Kd, 2026-10-14). */}
          <MembershipDiscounts org={org} readOnly={readOnly} typesKey={list} onTaxChanged={() => void load()} tab={tab} tabsId={tabsId} />
        </>
      )}
    </div>
  );
}
