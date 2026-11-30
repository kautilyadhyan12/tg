import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useInSettings, useSettingsUnsaved } from './settingsSectionState';
import PlaceLink from './PlaceLink';
import { orgService, errorText } from '../../api/orgsApi';
import {
  UNSIGNED_BOOKING_CHOICES,
  UNSIGNED_BOOKING_HINT,
  UNSIGNED_BOOKING_INTRO,
  unsignedNames,
  unsignedPeopleWords,
} from '../../pages/console/agreementView';

// BEFORE THEY BOOK (ROADMAP 18u-iv; the third look, V11-e), the last part of Membership
// agreements: Let them book, or Stop new bookings until they sign, with its own Save, and who has
// one to sign today (for staff who see Members). The server sends the first few names; View all
// opens Members already showing every one. `version`: changes whenever the agreements do, so who
// has one to sign is read again.

export default function AgreementBookingsPart({ gymId, readOnly, membersTo, version }) {
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const fetchChoice = useCallback(
    (isLive = () => true) =>
      orgService
        .getAgreementBookings(gymId)
        .then((res) => {
          if (!isLive()) return;
          setLoadError(null);
          setData(res.data);
          setDraft(res.data.rule);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load this setting."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchChoice(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchChoice, version]);

  // Inside Settings, a choice here not saved marks Membership agreements Not saved (V11-a).
  useSettingsUnsaved('bookings', data !== null && draft !== null && draft !== data.rule);
  // Inside Settings a link off the page asks Leave this page? in the middle; anywhere else, in place.
  const guard = !useInSettings();

  if (loadError !== null) {
    return (
      <div className="c-setbk-part">
        <h3 className="c-setbk-h">Before they book</h3>
        <p className="c-err" role="alert">
          {loadError}
        </p>
      </div>
    );
  }
  if (data === null || draft === null) return null;

  const changed = draft !== data.rule;
  const canSave = changed && !saving && !readOnly;
  const words = unsignedPeopleWords(data.stopped, draft, changed);
  const names = unsignedNames(data.stopped);

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.setAgreementBookings(gymId, draft);
      setData(res.data);
      setDraft(res.data.rule);
      setSaved(true);
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save this setting."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} id="agreement-bookings" className="c-setbk-part c-setbk-anchor" aria-label="Before they book">
      <fieldset className="c-setbk-pick">
        <legend className="c-setbk-h">Before they book</legend>
        <p className="c-s14 c-t2">{UNSIGNED_BOOKING_INTRO}</p>
        {UNSIGNED_BOOKING_CHOICES.map((choice) => (
          <label key={choice.value} className={draft === choice.value ? 'c-choice c-choice-on c-setbk-choice' : 'c-choice c-setbk-choice'}>
            <input
              type="radio"
              name="agreement-bookings"
              value={choice.value}
              checked={draft === choice.value}
              onChange={() => {
                setDraft(choice.value);
                setSaved(false);
                setSaveError(null);
              }}
              disabled={readOnly || saving}
            />
            <span className="c-s15 c-t1">{choice.label}</span>
          </label>
        ))}
        <p className="c-s14 c-t2">{UNSIGNED_BOOKING_HINT}</p>
      </fieldset>
      {words !== null ? (
        <div role="group" aria-label="Who has a membership agreement to sign today" className="c-setnames">
          <p className="c-s15 c-w6 c-t1">{words.title}</p>
          {names.shown.length > 0 ? (
            <ul className="c-setnames-list">
              {names.shown.map((person) => (
                <li key={person.entryId} className="c-s14 c-t1">
                  {person.name}
                </li>
              ))}
            </ul>
          ) : null}
          {names.shown.length > 0 ? (
            <p className="c-setnames-more">
              {names.more > 0 ? <span className="c-s14 c-t2">{`and ${names.more.toLocaleString('en')} more`}</span> : null}
              <PlaceLink to={`${membersTo}?show=agreement-not-signed`} guard={guard && changed}>
                View all
              </PlaceLink>
            </p>
          ) : null}
          {words.rest !== null ? <p className="c-s14 c-t1">{words.rest}</p> : null}
        </div>
      ) : null}
      {/* Its own Save, at the foot of the window while this part is on it. */}
      <div className="c-box-foot c-set-foot" data-testid="agreement-bookings-save">
        {saveError !== null ? (
          <p className="c-err c-set-foot-line" role="alert">
            {saveError}
          </p>
        ) : null}
        <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
          {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {saving ? 'Saving…' : 'Save'}
        </button>
        {saved && !changed ? (
          <span role="status" className="c-s14 c-t2">
            Saved.
          </span>
        ) : changed ? (
          <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
        ) : null}
      </div>
    </form>
  );
}
