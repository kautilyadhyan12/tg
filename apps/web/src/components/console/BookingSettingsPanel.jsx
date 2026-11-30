import { useCallback, useEffect, useState } from 'react';
import { useInRouterContext } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { SETTINGS_SECTION, placeFor } from '../../pages/console/consolePlaces';
import { useSectionLink } from '../../pages/console/useSectionLink';
import PlaceLink from './PlaceLink';
import { overdueHint } from '../../pages/console/checkinRulesView';
import {
  OVERDUE_BOOKING_CHOICES,
  OVERDUE_BOOKING_HINT,
  overdueNames,
  overduePeopleWords,
  BOOKING_TIME_UNITS,
  classFeesDraft,
  classFeesFromDraft,
  currencySign,
  bookingSettingsBody,
  bookingSettingsChanged,
  bookingSettingsDraft,
  bookingSettingsProblem,
  bookingSettingsSavedLine,
  bookingSettingsSummary,
  bookingRulesSideLine,
  overduePartLine,
} from '../../pages/console/bookingsEndView';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import SettingsNames from './SettingsNames';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsState } from './settingsSectionState';

// BOOKING RULES (ROADMAP 17c-ii-a, 17e-vi; spec Part 3 §13.4, §13.5; the third look, V11-d): the gym's four
// booking settings for classes, and personal training's own two (when a member can book
// a session, and until when a cancel is free), each a starting value it can change
// (RULINGS 2026-09-21, 2026-10-08). All six wait for one Save, as the gym's details do
// above, and so do the late cancel and no-show fees, the classes' (18h-i) and personal
// training's own (18h-ii), which only staff who record members' payments can change; so
// does whether a member books while a payment is overdue (17i), which names who it stops today.

function NumberBox({ id, value, onChange, disabled, label }) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
      disabled={disabled}
      className="c-input c-setbk-num"
    />
  );
}

/** `one`: the number beside it is 1, so the units read "minute", "hour", "day". */
function UnitPick({ value, onChange, disabled, label, one }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="c-input c-set-native c-setbk-unit">
      {BOOKING_TIME_UNITS.map((unit) => (
        <option key={unit} value={unit}>
          {one ? unit.slice(0, -1) : unit}
        </option>
      ))}
    </select>
  );
}

/** An amount of money, behind its sign. */
function MoneyBox({ value, onChange, disabled, label, sign }) {
  return (
    <span className="c-setbk-money">
      {sign === '' ? null : <span className="c-s15 c-w6 c-t1">{sign}</span>}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 12))}
        disabled={disabled}
        className="c-input c-setbk-amount"
      />
    </span>
  );
}

/** Classes, Personal training, Overdue payments: a part with a line above it. */
function Part({ title, intro, children }) {
  return (
    <fieldset className="c-setbk-part" aria-label={title}>
      <h3 className="c-h3">{title}</h3>
      <p className="c-s14 c-t2">{intro}</p>
      {children}
    </fieldset>
  );
}

/** One rule: its title, its boxes in a sentence, and what it does. */
function Row({ title, hint, children }) {
  return (
    <div className="c-setbk-row">
      <span className="c-s15 c-w6 c-t1">{title}</span>
      <div className="c-setbk-boxes c-s14 c-t1">{children}</div>
      <span className="c-s14 c-t2">{hint}</span>
    </div>
  );
}

/** Where a fee cannot be set yet: why, and the button to where it is set up, or who can. */
function Missing({ testId, note, to, ask, button, guard }) {
  return (
    <div className="c-strip c-strip-warn" data-testid={testId}>
      <span className="c-strip-words">
        <span className="c-s14 c-t1">{note}</span>
        {to === null ? <span className="c-s14 c-t2">{ask}</span> : null}
      </span>
      {to === null ? null : (
        <PlaceLink to={to} guard={guard}>
          {button}
        </PlaceLink>
      )}
    </div>
  );
}

/** Who has an overdue payment today, and what the choice picked does to them. */
function OverduePeople({ stopped, rule, changed, restTo, guard }) {
  const words = overduePeopleWords(stopped, rule, changed);
  if (words === null) return null;
  return (
    <SettingsNames
      label="Who has an overdue payment today"
      title={words.title}
      names={(all) => overdueNames(stopped, all)}
      person={(one) => one.name}
      partLine={overduePartLine}
      restTo={restTo}
      restButton="Open Payment due"
      guard={guard}
    >
      {words.rest !== null ? <p className="c-s14 c-t2">{words.rest}</p> : null}
    </SettingsNames>
  );
}

/** "/settings#overdue-bookings" (a person's page, beside an overdue bill) brings the part into
 *  view once the box has drawn it. */
function ToPart({ ready }) {
  useSectionLink(ready);
  return null;
}

// Settings shows one section at a time, always open; a link to it (the Classes and Personal
// training pages) opens Settings here.
export default function BookingSettingsPanel({ org, orgSlug, privileges, readOnly }) {
  const gymId = org.id;
  const routed = useInRouterContext();
  const inSettings = useInSettings();
  const [settings, setSettings] = useState(null);
  const [pt, setPt] = useState(null);
  const [draft, setDraft] = useState(null);
  // The class fees as saved, with their money and who may change them, and as typed.
  const [fees, setFees] = useState(null);
  const [feeDraft, setFeeDraft] = useState(null);
  // Personal training's own two, as saved and as typed (18h-ii), in the same money.
  const [ptFees, setPtFees] = useState(null);
  const [ptFeeDraft, setPtFeeDraft] = useState(null);
  // No new bookings while a payment is overdue (17i): as saved, and as picked.
  const [overdue, setOverdue] = useState(null);
  const [overdueDraft, setOverdueDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // What the last save said, until something is typed again; null before one.
  const [saved, setSaved] = useState(null);

  const fetchSettings = useCallback(
    (isLive = () => true) =>
      orgService
        .getBookingSettings(gymId)
        .then((res) => {
          if (!isLive()) return;
          setSettings(res.data.settings);
          setPt(res.data.pt);
          setDraft(bookingSettingsDraft(res.data.settings, res.data.pt));
          setFees(res.data.fees ?? null);
          setFeeDraft(res.data.fees?.currency ? classFeesDraft(res.data.fees) : null);
          setPtFees(res.data.ptFees ?? null);
          setPtFeeDraft(res.data.fees?.currency && res.data.ptFees ? classFeesDraft({ ...res.data.ptFees, currency: res.data.fees.currency }) : null);
          setOverdue(res.data.overdue ?? null);
          setOverdueDraft(res.data.overdue?.rule ?? null);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your booking settings."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchSettings(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchSettings]);

  const retry = () => {
    setLoadError(null);
    void fetchSettings();
  };

  const ready = settings !== null && pt !== null && draft !== null;
  // The class fees (18h-i), where the server sent them.
  const hasFees = ready && fees !== null && feeDraft !== null;
  const typedFees = hasFees ? classFeesFromDraft(feeDraft, fees.currency) : null;
  const feesChanged = hasFees && fees.canChange && (typedFees === null || typedFees.lateCancelMinor !== fees.lateCancelMinor || typedFees.noShowMinor !== fees.noShowMinor);
  // Personal training's (18h-ii), where the server sent them.
  const hasPtFees = hasFees && ptFees !== null && ptFeeDraft !== null;
  const typedPtFees = hasPtFees ? classFeesFromDraft(ptFeeDraft, fees.currency) : null;
  const ptFeesChanged =
    hasPtFees && fees.canChange && (typedPtFees === null || typedPtFees.lateCancelMinor !== ptFees.lateCancelMinor || typedPtFees.noShowMinor !== ptFees.noShowMinor);
  const hasOverdue = ready && fees !== null && overdue !== null && overdueDraft !== null;
  const overdueChanged = hasOverdue && fees.canChange && overdueDraft !== overdue.rule;
  const changed = ready && (bookingSettingsChanged(draft, settings, pt) || feesChanged || ptFeesChanged || overdueChanged);
  const feeTypo = (hasFees && typedFees === null) || (hasPtFees && typedPtFees === null);
  const problem = !ready || !changed ? null : (bookingSettingsProblem(draft) ?? (feeTypo ? 'Type each fee as an amount, or 0 for no fee.' : null));
  const canSave = changed && problem === null && !saving && !readOnly;
  const off = readOnly || saving;

  const edit = (patch) => {
    setDraft({ ...draft, ...patch });
    setSaved(null);
    setSaveError(null);
  };
  const editFees = (patch) => {
    setFeeDraft({ ...feeDraft, ...patch });
    setSaved(null);
    setSaveError(null);
  };
  const editPtFees = (patch) => {
    setPtFeeDraft({ ...ptFeeDraft, ...patch });
    setSaved(null);
    setSaveError(null);
  };
  const feesOff = off || !fees?.canChange;
  const sign = fees === null || fees.currency === null ? '' : currencySign(fees.currency);
  const countryTo = placeFor(orgSlug, privileges, 'country');
  const membershipsTo = placeFor(orgSlug, privileges, 'memberships');
  const billsTo = placeFor(orgSlug, privileges, 'membershipBills');
  const pickOverdue = (rule) => {
    setOverdueDraft(rule);
    setSaved(null);
    setSaveError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    const rules = bookingSettingsBody(draft);
    const sendsFees = hasFees && fees.canChange;
    const sendsPtFees = hasPtFees && fees.canChange;
    if (rules === null || (sendsFees && typedFees === null) || (sendsPtFees && typedPtFees === null)) return;
    // The fees go only from staff who may change them; anybody else's save leaves them be.
    const sendsOverdue = hasOverdue && fees.canChange;
    const body = {
      ...rules,
      ...(sendsFees ? { fees: typedFees } : {}),
      ...(sendsPtFees ? { ptFees: typedPtFees } : {}),
      ...(sendsOverdue ? { overdue: overdueDraft } : {}),
    };
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.updateBookingSettings(gymId, body);
      setSettings(res.data.settings);
      setPt(res.data.pt);
      setDraft(bookingSettingsDraft(res.data.settings, res.data.pt));
      setFees(res.data.fees ?? null);
      setFeeDraft(res.data.fees?.currency ? classFeesDraft(res.data.fees) : null);
      setPtFees(res.data.ptFees ?? null);
      setPtFeeDraft(res.data.fees?.currency && res.data.ptFees ? classFeesDraft({ ...res.data.ptFees, currency: res.data.fees.currency }) : null);
      setOverdue(res.data.overdue ?? null);
      setOverdueDraft(res.data.overdue?.rule ?? null);
      setSaved(bookingSettingsSavedLine(res.data.movedIn));
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save your booking settings."));
    } finally {
      setSaving(false);
    }
  };

  const sub = bookingSettingsSummary(settings, pt, fees, fees !== null && ptFees !== null ? { ...ptFees, currency: fees.currency } : null, overdue?.rule ?? null);
  useSettingsState({ line: bookingRulesSideLine(settings), attention: loadError !== null, unsaved: changed });
  // Inside Settings a link off the page asks Leave this page? in the middle, when anything is not
  // saved; drawn anywhere else, the button asks in place.
  const guard = !inSettings;
  const paymentDueTo = placeFor(orgSlug, privileges, 'paymentDue');
  const feesWho = "Only staff who record members' payments can change fees. Ask the owner.";

  return (
    <SettingsCard title="Booking rules" sub={sub}>
      {loadError !== null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        </div>
      ) : !ready ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleLoading label="Loading…" newLook />
        </div>
      ) : (
        <form onSubmit={save} className="c-stack" style={{ gap: 0 }}>
          {readOnly ? <p className="c-s14 c-t2 c-setmsg-intro">{readOnlyNote(org.orgType)}</p> : null}
          <Part title="Classes" intro="These apply to every class from now on. Nobody who is booked loses their place.">
            <Row title="When booking opens" hint="Members can book from then until the class starts.">
              <NumberBox label="Days before a class that booking opens" value={draft.opensDays} onChange={(opensDays) => edit({ opensDays })} disabled={off} />
              <span>{draft.opensDays === '1' ? 'day' : 'days'} before the class</span>
            </Row>

            <Row title="Free cancelling" hint="After that it is a late cancel: it counts against the member, and a pack keeps the class as used.">
              <span>Until</span>
              <NumberBox label="How long before a class cancelling is free" value={draft.freeAmount} onChange={(freeAmount) => edit({ freeAmount })} disabled={off} />
              <UnitPick label="Free cancelling, in" value={draft.freeUnit} one={draft.freeAmount === '1'} onChange={(freeUnit) => edit({ freeUnit })} disabled={off} />
              <span>before the class</span>
            </Row>

            <Row
              title="When a place comes free"
              hint="Closer to the class than that, everyone on the waitlist can take it and the first to tap Claim gets it. Saving a shorter time gives places that are free now to people already on a waitlist, straight away. Your events' waitlists use this time too."
            >
              <span>The first person on the waitlist gets it automatically until</span>
              <NumberBox
                label="How long before a class a free place goes to the waitlist automatically"
                value={draft.handoverAmount}
                onChange={(handoverAmount) => edit({ handoverAmount })}
                disabled={off}
              />
              <UnitPick label="The waitlist time, in" value={draft.handoverUnit} one={draft.handoverAmount === '1'} onChange={(handoverUnit) => edit({ handoverUnit })} disabled={off} />
              <span>before the class</span>
            </Row>

            <Row title="Waitlist size" hint="0 means a full class has no waitlist. People already waiting stay on it. Your events' waitlists hold this many too.">
              <span>Up to</span>
              <NumberBox label="How many people a waitlist holds" value={draft.waitlistMax} onChange={(waitlistMax) => edit({ waitlistMax })} disabled={off} />
              <span>people for each class</span>
            </Row>

            {fees !== null && fees.currency === null ? (
              <Missing
                testId="fees-need-country"
                note="Late cancel and no-show fees are in your country's own money, so they start once your country is set."
                to={countryTo}
                ask="The owner can set it in Gym details."
                button="Set your country"
                guard={guard}
              />
            ) : null}

            {hasFees ? (
              <>
                <Row
                  title="Late cancel fee"
                  hint="A one-time charge, never monthly: added once to the member's bill each time they cancel after free cancelling ends. They see the fee before they confirm. 0 means no fee. Members on a class pack never pay it: the class stays used on their pack."
                >
                  <MoneyBox label="Late cancel fee" sign={sign} value={feeDraft.lateText} onChange={(lateText) => editFees({ lateText })} disabled={feesOff} />
                  <span>once, for each late cancel</span>
                </Row>

                <Row
                  title="No-show fee"
                  hint="A one-time charge, never monthly: added once to the member's bill each time they are marked No-show, by staff, or by itself 15 minutes after the class ends when you check people in and they never checked in. Marking them Came takes an unpaid fee off. 0 means no fee. Class pack members never pay it."
                >
                  <MoneyBox label="No-show fee" sign={sign} value={feeDraft.noShowText} onChange={(noShowText) => editFees({ noShowText })} disabled={feesOff} />
                  <span>once, for each no-show</span>
                </Row>

                {fees.canChange ? null : (
                  <p className="c-s14 c-t2" data-testid="fees-who">
                    {feesWho}
                  </p>
                )}
                {fees.onBills ? null : (
                  <Missing
                    testId="fees-need-membership"
                    note="A fee goes on the bills of the membership a member booked with, so fees start once you sell memberships here."
                    to={membershipsTo}
                    ask="The owner or a manager can add one on Memberships."
                    button="Add a membership"
                    guard={guard}
                  />
                )}
              </>
            ) : null}
          </Part>

          <Part title="Personal training" intro="These apply to every personal training session from now on, the ones already booked too. Nobody's session is cancelled.">
            <Row title="When booking opens" hint="Members can book a session from then until it starts. Your staff can book one for a member further ahead.">
              <NumberBox
                label="Days before a personal training session that booking opens"
                value={draft.ptOpensDays}
                onChange={(ptOpensDays) => edit({ ptOpensDays })}
                disabled={off}
              />
              <span>{draft.ptOpensDays === '1' ? 'day' : 'days'} before the session</span>
            </Row>

            <Row
              title="Free cancelling"
              hint="After that it is a late cancel: a pack keeps the session as used, and it still counts where a membership has a limit on sessions. Your staff can give the session back."
            >
              <span>Until</span>
              <NumberBox
                label="How long before a personal training session cancelling is free"
                value={draft.ptFreeAmount}
                onChange={(ptFreeAmount) => edit({ ptFreeAmount })}
                disabled={off}
              />
              <UnitPick label="Free cancelling for personal training, in" value={draft.ptFreeUnit} one={draft.ptFreeAmount === '1'} onChange={(ptFreeUnit) => edit({ ptFreeUnit })} disabled={off} />
              <span>before the session</span>
            </Row>

            {hasPtFees ? (
              <>
                <Row
                  title="Late cancel fee"
                  hint="A one-time charge, never monthly: added once to the member's bill each time a session is cancelled after free cancelling ends and stays used. They see the fee before they confirm. 0 means no fee. A session your staff give back costs nothing. Members on a personal training pack never pay it: the session stays used on their pack."
                >
                  <MoneyBox label="Late cancel fee for personal training" sign={sign} value={ptFeeDraft.lateText} onChange={(lateText) => editPtFees({ lateText })} disabled={feesOff} />
                  <span>once, for each late cancel</span>
                </Row>

                <Row
                  title="No-show fee"
                  hint="A one-time charge, never monthly: added once to the member's bill each time staff mark them No-show. Marking them Came takes an unpaid fee off. 0 means no fee. Members on a personal training pack never pay it."
                >
                  <MoneyBox label="No-show fee for personal training" sign={sign} value={ptFeeDraft.noShowText} onChange={(noShowText) => editPtFees({ noShowText })} disabled={feesOff} />
                  <span>once, for each no-show</span>
                </Row>

                {fees.canChange ? null : (
                  <p className="c-s14 c-t2" data-testid="pt-fees-who">
                    {feesWho}
                  </p>
                )}
              </>
            ) : null}
          </Part>

          {hasOverdue ? (
            <div id={SETTINGS_SECTION.overdueBookings} className="c-setbk-anchor">
              {routed ? <ToPart ready /> : null}
              <Part title="Overdue payments" intro={`What happens when a member with an overdue payment tries to book in the app. ${overdueHint(overdue.afterDays)}`}>
                <fieldset className="c-setbk-pick" aria-label="New bookings">
                  <p className="c-s15 c-w6 c-t1">New bookings</p>
                  <div className="c-stack-s">
                    {OVERDUE_BOOKING_CHOICES.map((choice) => (
                      <label key={choice.value} className={`c-choice c-setbk-choice${overdueDraft === choice.value ? ' c-choice-on' : ''}`}>
                        <input
                          type="radio"
                          name="overdue-bookings"
                          value={choice.value}
                          checked={overdueDraft === choice.value}
                          onChange={() => pickOverdue(choice.value)}
                          disabled={feesOff}
                        />
                        <span className="c-stack-xs">
                          <span className="c-s15 c-w6">{choice.label}</span>
                          {choice.value === 'stop' ? <span className="c-s14 c-t2">{OVERDUE_BOOKING_HINT}</span> : null}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="c-setmsg-row" data-testid="overdue-grace">
                  <p className="c-s14 c-t2 c-setmsg-row-words">The grace period is set in Billing rules on Memberships.</p>
                  {billsTo === null ? (
                    <p className="c-s14 c-t2">Staff who record members&apos; payments change it there.</p>
                  ) : (
                    <PlaceLink to={billsTo} guard={guard}>
                      Change the grace period
                    </PlaceLink>
                  )}
                </div>
                {fees.canChange ? (
                  <OverduePeople stopped={overdue.stopped} rule={overdueDraft} changed={overdueChanged} restTo={paymentDueTo} guard={guard} />
                ) : (
                  <p className="c-s14 c-t2" data-testid="overdue-who">
                    Only staff who record members&apos; payments can change this. Ask the owner.
                  </p>
                )}
              </Part>
            </div>
          ) : null}

          {/* Save stays at the foot of the window while the section is on it (Kd, 2026-11-29). */}
          <div className="c-box-foot c-set-foot" data-testid="booking-settings-save">
            {saveError !== null ? (
              <div className="c-set-foot-line">
                <ConsoleFailed message={saveError} newLook />
              </div>
            ) : null}
            {problem !== null ? (
              <p className="c-err c-set-foot-line" role="alert">
                {problem}
              </p>
            ) : null}
            <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
              {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {saved !== null ? (
              <span className="c-s14 c-t2" role="status">
                {saved}
              </span>
            ) : changed ? (
              <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
            ) : null}
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
