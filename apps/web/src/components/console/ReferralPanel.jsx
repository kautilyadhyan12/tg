import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { REFERRAL_WORDS, currencySymbol } from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { viewerPrivileges } from '../../pages/console/consoleView';
import { placeFor } from '../../pages/console/consolePlaces';
import CountInput from './CountInput';
import PickList from './PickList';
import PlaceLink from './PlaceLink';
import {
  GIFT_DAYS_MOST,
  GIFT_ON_CHOICES,
  MEMBER_GIFT_ON_CHOICES,
  friendCodeLine,
  friendPreview,
  giftProblem,
  memberGiftProblem,
  memberPreview,
  referralBody,
  referralChanged,
  referralDraft,
  referralProblem,
  referralSummary,
} from '../../pages/console/referralView';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsState } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// REFER A FRIEND (ROADMAP 20e-ii-a; spec Part 3 §16.3; the third look, V11-c): the owner switches
// it on and sets each gift right here: for the member who invites, money off their next membership
// payment or their next purchase at the desk, or free days on their membership (given by itself,
// 20e-ii-b); for the friend, an amount off what they buy, with a promo code the app makes when it
// is saved. Below, exactly what a member and a friend will read. Everything waits for Save, which
// stays at the foot of the window while the section is on it (Kd at the click-through: Save "is way
// bottom, will forget to save").

/** What a gift is: none, a percentage or an amount off, or (for the member) free days. */
function GiveSelect({ title, gift, currency, days = false, disabled, onPick }) {
  return (
    <PickList
      label={`${title}: what they get`}
      options={[
        { value: 'none', label: 'No gift' },
        { value: 'percent', label: 'A percentage off' },
        { value: 'amount', label: currency === null ? 'An amount off' : `An amount off (${currencySymbol(currency)})` },
        ...(days ? [{ value: 'days', label: 'Free days on their membership' }] : []),
      ]}
      value={gift.give}
      onChange={onPick}
      disabled={disabled}
    />
  );
}

/** How much, and what it comes off. */
function AmountRow({ label, sep = ': ', give, value, on, choices, disabled, onValue, onOn, offWords = null }) {
  return (
    <div className="c-setref-row">
      <input
        value={value}
        onChange={(e) => onValue(e.target.value)}
        disabled={disabled}
        inputMode="decimal"
        aria-label={`${label}${sep}${give === 'percent' ? 'percentage' : 'amount'}`}
        placeholder={give === 'percent' ? '10' : '500'}
        className="c-input c-setref-num"
      />
      {offWords !== null ? (
        <span className="c-s14 c-t2 c-setref-off">{offWords}</span>
      ) : (
        <div className="c-setref-on">
          <PickList chips={false} label={`${label}: off`} options={choices.map((c) => ({ value: c.key, label: `off ${c.label}` }))} value={on} onChange={onOn} disabled={disabled} />
        </div>
      )}
    </div>
  );
}

/** The friend's gift: what they get, how much and what it comes off. */
function GiftBox({ title, hint, gift, currency, codeLine = null, discountsTo = null, guard = false, disabled, onChange }) {
  const set = (change) => onChange({ ...gift, ...change });
  const problem = giftProblem(gift, currency);
  return (
    <fieldset className="c-setref-gift" aria-label={title}>
      <div className="c-field">
        <span className="c-label">{title}</span>
        <GiveSelect title={title} gift={gift} currency={currency} disabled={disabled} onPick={(give) => set({ give })} />
        <span className="c-hint">{hint}</span>
      </div>
      {gift.give === 'none' ? null : (
        <AmountRow label={title} give={gift.give} value={gift.value} on={gift.on} choices={GIFT_ON_CHOICES} disabled={disabled} onValue={(value) => set({ value })} onOn={(on) => set({ on })} />
      )}
      {problem !== null && gift.value !== '' ? <p className="c-err">{problem}</p> : null}
      {codeLine !== null ? (
        <div className="c-setmsg-row">
          <p className="c-s14 c-t2 c-setmsg-row-words">{codeLine}</p>
          {discountsTo !== null ? (
            <PlaceLink to={discountsTo} guard={guard}>
              View it in Discounts
            </PlaceLink>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}

/** The member's gift: money off a membership or products, or free days on their membership
 *  with, on a second line, the money a member with no membership gets instead. */
function MemberGiftBox({ gift, currency, disabled, onChange }) {
  const title = say('Gift for the member who invites');
  const set = (change) => onChange({ ...gift, ...change });
  const problem = memberGiftProblem(gift, currency);
  const typed = gift.give === 'days' ? gift.days !== '' || gift.backupValue !== '' : gift.value !== '';
  return (
    <fieldset className="c-setref-gift" aria-label={title}>
      <div className="c-field">
        <span className="c-label">{title}</span>
        <GiveSelect title={title} gift={gift} currency={currency} days disabled={disabled} onPick={(give) => set({ give })} />
        <span className="c-hint">Given automatically once their friend joins and makes their first payment.</span>
      </div>
      {gift.give === 'none' ? null : gift.give === 'days' ? (
        <>
          <div className="c-setref-row">
            <CountInput label={`${title}: days`} min={1} max={GIFT_DAYS_MOST} value={gift.days} onChange={(days) => set({ days })} disabled={disabled} invalid={problem !== null && gift.days !== ''} placeholder="14" />
            <span className="c-s14 c-t2 c-setref-off">{`free days, up to ${String(GIFT_DAYS_MOST)}`}</span>
          </div>
          <p className="c-s14 c-t2">Their next renewal, or the last day of their membership, moves later by these days. What they owe now stays the same.</p>
          <p className="c-s14 c-w6 c-t1">{say('A member with no membership then gets instead:')}</p>
          <div className="c-setref-row">
            <div className="c-setref-on">
              <PickList
                chips={false}
                label={`${title}: with no membership, what they get`}
                options={[
                  { value: 'percent', label: 'A percentage off' },
                  { value: 'amount', label: currency === null ? 'An amount off' : `An amount off (${currencySymbol(currency)})` },
                ]}
                value={gift.backupGive}
                onChange={(backupGive) => set({ backupGive })}
                disabled={disabled}
              />
            </div>
            <AmountRow
              label={`${title}: with no membership`}
              sep=", "
              give={gift.backupGive}
              value={gift.backupValue}
              disabled={disabled}
              onValue={(backupValue) => set({ backupValue })}
              offWords="off their next membership payment"
            />
          </div>
        </>
      ) : (
        <AmountRow label={title} give={gift.give} value={gift.value} on={gift.on} choices={MEMBER_GIFT_ON_CHOICES} disabled={disabled} onValue={(value) => set({ value })} onOn={(on) => set({ on })} />
      )}
      {problem !== null && typed ? <p className="c-err">{problem}</p> : null}
    </fieldset>
  );
}

function Preview({ title, lines }) {
  return (
    <div className="c-field">
      <span className="c-label">{title}</span>
      <div className="c-set-read c-stack-xs">
        {lines.map((line) => (
          <p key={line} className="c-s14 c-t1">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

// Settings shows one section at a time, always open, so `startOpen` is not read here.
export default function ReferralPanel({ org, readOnly }) {
  const gymId = org.id;
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const fetchSettings = useCallback(
    (isLive = () => true) =>
      orgService
        .getReferralSettings(gymId)
        .then((res) => {
          if (!isLive()) return;
          setSettings(res.data.settings);
          setDraft(referralDraft(res.data.settings));
        })
        .catch((err) => {
          // Never drawn as a switched-off box: the section says so.
          if (isLive()) setLoadError(errorText(err, "We couldn't load Refer a friend."));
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

  const problem = settings !== null && draft !== null ? referralProblem(draft, settings) : null;
  const changed = settings !== null && draft !== null && referralChanged(draft, settings);
  const canSave = changed && problem === null && !saving && !readOnly;
  const summary = referralSummary(settings);
  useSettingsState({ line: typeof summary === 'string' ? summary : undefined, attention: loadError !== null, unsaved: changed });
  const inSettings = useInSettings();

  // Closing or reloading the tab with changes not saved asks first, as the browser does.
  useEffect(() => {
    if (!changed) return undefined;
    const ask = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [changed]);

  const retry = () => {
    setLoadError(null);
    void fetchSettings();
  };

  const privileges = viewerPrivileges(org);
  const countryTo = placeFor(org.slug, privileges, 'country');
  // The friend's code is listed with the business's other discounts: on Sell for products,
  // on Memberships for a membership.
  const discountsTo = placeFor(org.slug, privileges, settings?.friend?.on === 'products' ? 'sellDiscounts' : 'membershipDiscounts');

  const edit = (next) => {
    setDraft(next);
    setSaved(false);
    setSaveError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.saveReferralSettings(gymId, referralBody(draft, settings));
      setSettings(res.data.settings);
      setDraft(referralDraft(res.data.settings));
      setSaved(true);
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save that. Please try again."));
      // Saved since this box was read (another tab, or another owner): the box shows the
      // offer as it now is, under the sentence that says so.
      if (errorCode(err) === 'referral_settings_changed') void fetchSettings();
    } finally {
      setSaving(false);
    }
  };

  const noGift = draft !== null && draft.on && draft.member.give === 'none' && draft.friend.give === 'none';
  const locked = readOnly || saving;
  return (
    <SettingsCard title="Refer a friend" sub={typeof summary === 'string' ? summary : null}>
      {/* Above the box, and before it loads, as its neighbours say it. */}
      {readOnly ? <p className="c-s14 c-t2 c-setmsg-intro">{readOnlyNote(org.orgType)}</p> : null}
      {loadError !== null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        </div>
      ) : settings === null || draft === null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleLoading label="Loading…" newLook />
        </div>
      ) : (
        <form onSubmit={save} className="c-stack" style={{ gap: 0 }}>
          <p className="c-s14 c-t2 c-setmsg-intro">
            {say('Your members share their own invite link from the app. A friend who opens it can send you their details, and they arrive on Leads marked with who invited them. Choose a thank-you gift for the member, a welcome gift for the friend, or both.')}
          </p>

          <div className="c-setref-switch">
            <div className="c-setmsg-h">
              <span className="c-s15 c-w6 c-t1 c-setmsg-h-words">Turn on Refer a friend</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.on}
                aria-label="Turn on Refer a friend"
                disabled={locked}
                onClick={() => edit({ ...draft, on: !draft.on })}
                className={draft.on ? 'c-switch c-switch-on' : 'c-switch'}
              />
            </div>
            {/* Said where the switch is, not only where Save is. */}
            {noGift ? <p className="c-err">{REFERRAL_WORDS.no_gift}</p> : null}
          </div>

          <MemberGiftBox gift={draft.member} currency={settings.currency} disabled={locked} onChange={(member) => edit({ ...draft, member })} />
          <GiftBox
            title="Gift for the friend"
            hint="Shown on the invite page. It comes off when they join, with a promo code the app makes for your staff."
            gift={draft.friend}
            currency={settings.currency}
            codeLine={friendCodeLine(settings)}
            discountsTo={discountsTo}
            guard={changed && !inSettings}
            disabled={locked}
            onChange={(friend) => edit({ ...draft, friend })}
          />
          {settings.currency === null &&
          countryTo !== null &&
          (draft.member.give === 'amount' || (draft.member.give === 'days' && draft.member.backupGive === 'amount') || draft.friend.give === 'amount') ? (
            // The country is on this same page, so nothing typed here is lost.
            <div className="c-setref-country">
              <PlaceLink to={countryTo}>Set your country</PlaceLink>
            </div>
          ) : null}

          <div className="c-setref-gift">
            <Preview title={say('What your members read')} lines={memberPreview(draft, settings, org.name)} />
            <Preview title="What their friend reads" lines={friendPreview(draft, settings, org.name)} />
          </div>

          {/* Save stays at the foot of the window while the section is on it, with what still stops it. */}
          <div className="c-box-foot c-set-foot" data-testid="referral-save-bar">
            {saveError !== null ? (
              <div className="c-set-foot-line">
                <ConsoleFailed message={saveError} newLook />
              </div>
            ) : null}
            <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
              {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {changed && problem !== null ? (
              <span className="c-err">{problem}</span>
            ) : changed ? (
              <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
            ) : saved ? (
              <span className="c-s14 c-t2" role="status">
                {settings.on ? 'Saved. Refer a friend is on.' : 'Saved. Refer a friend is off.'}
              </span>
            ) : null}
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
