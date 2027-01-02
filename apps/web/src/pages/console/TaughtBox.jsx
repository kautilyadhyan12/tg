import { useState } from 'react';
import { Check } from 'lucide-react';
import BookingsEndBox from '../../components/console/BookingsEndBox';
import PickField from '../../components/console/PickField';
import { AskSheet } from '../../components/console/ConsoleBoxes';
import { intoView } from '../../components/console/intoView';
import { SETTLED_ELSEWHERE, classWhen, sameSlot, sameSlotWords, taughtChoices, taughtNeeds, taughtWill, teacherOptions } from './staffWorkView';
import { useCorrection } from './useCorrection';

// WHO TAUGHT A CLASS THAT HAS STARTED (ROADMAP 32b-i; spec Part 3 §19): the one place its coach is put right once the
// calendar no longer changes it. Opened from the items to review, from a person's own list of classes and from the class on
// the calendar. Nothing is sent until Save, and Save waits for an answer that differs from what is shown.

/** Whether the bookings of a class that did not take place may end: who they are, before anything is saved. `fix`: the
 *  correction that asked (`useCorrection`). */
export function EndsQuestion({ gymId, fix, clockFormat }) {
  if (fix.ends === null) return null;
  const { c, ending } = fix.ends;
  return (
    <BookingsEndBox
      gymId={gymId}
      ending={ending}
      scope={{ by: 'session', id: c.id }}
      kind="not_held"
      sub={`${c.name} · ${classWhen(c, clockFormat)}`}
      clockFormat={clockFormat}
      busy={fix.busy}
      cancelLabel="Go back"
      onCancel={fix.back}
      onConfirm={() => void fix.confirm()}
    />
  );
}

/** The box. `classes`: the others on the screen, so that the same weekly class without a coach can be settled with it.
 *  `mayEnd`: whether it offers that the class did not take place. `c` is the class as it is now: read again after a refusal,
 *  it may have another coach than when the box was opened. `gone`: there is nothing left to correct. */
export function TaughtBox({ gymId, c, gone = false, classes = [], teachers, clockFormat, mayEnd = true, onSaved, onStale, onClose }) {
  const [picked, setChoice] = useState(c.coach === null ? 'coach' : 'same');
  const [pickedId, setUserId] = useState('');
  const choice = picked === 'same' && c.coach === null ? 'coach' : picked;
  const userId = pickedId === c.coach?.userId ? '' : pickedId;
  const [also, setAlso] = useState(false);
  const fix = useCorrection({ gymId, clockFormat, onStale, onDone: onSaved });
  const others = choice === 'coach' || choice === 'nobody' ? sameSlot(classes, c) : [];
  const taken = also ? others : [];
  const options = teacherOptions(teachers, c);
  const name = teachers.find((t) => t.userId === userId)?.name ?? null;
  const needs = taughtNeeds(choice, userId);
  const will = taughtWill(c, choice, name, taken.length);
  const same = others.length > 0 ? sameSlotWords(c, others) : null;
  const save = () => {
    if (needs !== null) return;
    void fix.send(c, choice === 'coach' ? { by: 'coach', userId } : { by: choice }, { name, others: taken });
  };
  // One question at a time: whether the bookings may end takes this one's place.
  if (fix.ends !== null) return <EndsQuestion gymId={gymId} fix={fix} clockFormat={clockFormat} />;
  if (gone && !fix.busy) {
    return (
      <AskSheet
        title="Who taught this class?"
        sub={`${c.name} · ${classWhen(c, clockFormat)}`}
        testId="taught-box"
        onClose={onClose}
        footer={
          <button type="button" onClick={onClose} className="c-btn c-btn-s">
            Close
          </button>
        }
      >
        <p className="c-s15 c-t1 m-0" role="status">
          {SETTLED_ELSEWHERE}
        </p>
      </AskSheet>
    );
  }
  return (
    <AskSheet
      title="Who taught this class?"
      sub={`${c.name} · ${classWhen(c, clockFormat)}`}
      testId="taught-box"
      onClose={onClose}
      busy={fix.busy}
      outsideCloses={false}
      footer={
        <>
          <button type="button" onClick={save} disabled={fix.busy || needs !== null} className="c-btn c-btn-p">
            {fix.busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={onClose} disabled={fix.busy} className="c-btn c-btn-s">
            Cancel
          </button>
          {needs !== null ? (
            <span className="c-s14 c-t2 self-center" role="status">
              {needs}
            </span>
          ) : null}
        </>
      }
    >
      <div role="radiogroup" aria-label="Who taught this class?" className="flex flex-col gap-2">
        {taughtChoices(c, mayEnd).map((option) => {
          const on = choice === option.value;
          return (
            <div key={option.value} className="flex flex-col gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                disabled={fix.busy}
                onClick={() => {
                  setChoice(option.value);
                  fix.clear();
                }}
                className={`c-choice text-left${on ? ' c-choice-on' : ''}`}
              >
                <span aria-hidden="true" className={on ? 'c-check c-check-on' : 'c-check'} style={{ borderRadius: '50%' }}>
                  {on ? <Check className="w-4 h-4" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 flex flex-col gap-0.5">
                  <span className="c-s15 c-w6 c-t1">{option.label}</span>
                  {option.note !== null ? <span className="c-s14 c-t2">{option.note}</span> : null}
                </span>
              </button>
              {option.value === 'coach' && on ? (
                options.length === 0 ? (
                  <p className="c-s14 c-t2 m-0">There is nobody else on your staff to choose.</p>
                ) : (
                  <PickField
                    label="Staff member"
                    value={userId}
                    placeholder="Choose a staff member"
                    disabled={fix.busy}
                    options={options}
                    onChange={(id) => {
                      setUserId(id);
                      fix.clear();
                    }}
                  />
                )
              ) : null}
            </div>
          );
        })}
      </div>
      {same !== null ? (
        <button type="button" role="checkbox" aria-checked={also} disabled={fix.busy} onClick={() => setAlso(!also)} className="c-mayoff self-start flex items-start gap-3 min-h-11 text-left">
          <span aria-hidden="true" className={also ? 'c-check c-check-on mt-px' : 'c-check mt-px'}>
            {also ? <Check className="w-4 h-4" strokeWidth={3} /> : null}
          </span>
          <span className="min-w-0 flex flex-col gap-0.5">
            <span className="c-s15 c-w6 c-t1">{same.label}</span>
            <span className="c-s14 c-t2">{same.days}</span>
          </span>
        </button>
      ) : null}
      {will !== null && needs === null ? <p className="c-s14 c-t2 m-0">{will}</p> : null}
      {fix.refused !== null ? (
        <p ref={intoView} className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
          {fix.refused.text}
        </p>
      ) : null}
    </AskSheet>
  );
}
