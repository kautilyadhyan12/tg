import { useCallback, useEffect, useRef, useState } from 'react';
import { LEAD_EMAIL_SETTINGS_WORDS } from '@app/shared';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { viewerPrivileges } from '../../pages/console/consoleView';
import { placeFor } from '../../pages/console/consolePlaces';
import PlaceLink from './PlaceLink';
import SentencePlace from './SentencePlace';
import {
  leadEmailsBody,
  leadEmailsChanged,
  leadEmailsDraft,
  leadEmailsProblem,
  tickSendForMe,
  usedThisMonthLine,
} from '../../pages/console/leadEmailsView';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsState } from './settingsSectionState';

// FOLLOW-UP EMAILS TO LEADS (ROADMAP 20c-v; RULINGS 2026-09-27; the third look, V11-c): the
// owner's "Send them for me". Off until they turn it on; then the app sends each new lead's three
// follow-ups itself, for up to 100 new leads a month, and replies go to the address here, since the
// app's sending address has no inbox. The tick and the address wait for Save together.

const LINK = 'c-lk c-s14 c-w6 c-setfu-lk';

// Settings shows one section at a time, always open, so `startOpen` is not read here.
export default function LeadEmailsPanel({ org, readOnly }) {
  const gymId = org.id;
  const { user } = useAuth();
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const fetchSettings = useCallback(
    (isLive = () => true) =>
      orgService
        .getLeadEmailSettings(gymId)
        .then((res) => {
          if (!isLive()) return;
          setSettings(res.data.settings);
          setDraft(leadEmailsDraft(res.data.settings));
        })
        .catch((err) => {
          // Never drawn as a switched-off box: the section says so.
          if (isLive()) setLoadError(errorText(err, "We couldn't load your follow-up email settings."));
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

  // THE GYM'S DETAILS ARE SAVED IN GYM DETAILS, and two of them stop this box (the postal
  // address, the name). A save there brings a fresh copy of the gym, so the facts are read
  // again then, and what is typed here is kept.
  const seenOrg = useRef(org);
  useEffect(() => {
    if (seenOrg.current === org) return undefined;
    seenOrg.current = org;
    let cancelled = false;
    orgService
      .getLeadEmailSettings(gymId)
      .then((res) => {
        if (cancelled) return;
        setSettings(res.data.settings);
        setDraft((typed) => typed ?? leadEmailsDraft(res.data.settings));
        setSaveError(null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [org, gymId]);

  const retry = () => {
    setLoadError(null);
    void fetchSettings();
  };

  const problem = settings !== null && draft !== null ? leadEmailsProblem(draft, settings) : null;
  const changed = settings !== null && draft !== null && leadEmailsChanged(draft, settings);
  const canSave = changed && problem === null && !saving && !readOnly;
  const summary = settings === null ? 'Who sends a new lead their 3 follow-up emails' : settings.sendForMe ? 'Sent for you' : 'You send them from your own email';
  useSettingsState({ line: summary, attention: loadError !== null, unsaved: changed });
  // Inside Settings a link off the page asks Leave this page? in the middle; anywhere else, in place.
  const inSettings = useInSettings();
  const guard = changed && !inSettings;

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
      const res = await orgService.updateLeadEmailSettings(gymId, leadEmailsBody(draft));
      setSettings(res.data.settings);
      setDraft(leadEmailsDraft(res.data.settings));
      setSaved(true);
    } catch (err) {
      const code = errorCode(err);
      setSaveError({
        message: errorText(err, "We couldn't save that. Please try again."),
        place: code === 'gym_name' ? 'gymName' : code === 'needs_postal_address' ? 'postalAddress' : null,
      });
    } finally {
      setSaving(false);
    }
  };

  const problemShown = problem !== null && (changed || settings?.sendForMe === true);
  return (
    <SettingsCard title="Follow-up emails to leads" sub={summary}>
      <div className="c-stack" style={{ gap: 18 }}>
        {/* Above the boxes, and before they load, as its neighbours say it. */}
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        {loadError !== null ? (
          <div style={{ paddingBottom: 16 }}>
            <ConsoleFailed message={loadError} onRetry={retry} newLook />
          </div>
        ) : settings === null || draft === null ? (
          <div style={{ paddingBottom: 16 }}>
            <ConsoleLoading label="Loading…" newLook />
          </div>
        ) : (
          <form onSubmit={save} className="c-stack" style={{ gap: 18 }}>
            <p className="c-s14 c-t2">
              A new lead who ticks &ldquo;Happy to hear from us&rdquo; gets 3 follow-up emails: on the day, 3 days later and 4 days after that. You can send them yourself from each
              lead&apos;s panel, or we can send them for you.
            </p>

            {settings.stopped ? (
              <p className="c-err" role="alert">
                {LEAD_EMAIL_SETTINGS_WORDS.sending_stopped}
              </p>
            ) : null}
            {settings.appSending === 'paused' ? (
              <p className="c-err" role="alert">
                {LEAD_EMAIL_SETTINGS_WORDS.paused}
              </p>
            ) : null}

            <div className="c-stack-xs">
              <label className={`c-choice${draft.sendForMe ? ' c-choice-on' : ''}`}>
                <input type="checkbox" checked={draft.sendForMe} onChange={(e) => edit(tickSendForMe(draft, e.target.checked, user?.email))} disabled={readOnly || saving} />
                <span className="c-stack-xs min-w-0">
                  <span className="c-s15 c-w6 c-t1">Send them for me</span>
                  <span className="c-s14 c-t2">
                    They come from &ldquo;{org.name} via KWAZO&rdquo;, from 8 in the morning by your clock. Up to {settings.perMonth} new leads a month; after that, the rest wait for
                    you on the Leads page as they do now.
                  </span>
                </span>
              </label>
              {/* Outside the label, so pressing it opens Leads and ticks nothing. */}
              <PlaceLink to={placeFor(org.slug, viewerPrivileges(org), 'leads')} guard={guard} className={LINK}>
                Open Leads
              </PlaceLink>
            </div>

            <label className="c-field">
              <span className="c-label">Replies go to</span>
              <span className="c-hint">Our sending address has no inbox, so when a lead replies, it comes here.</span>
              <input
                type="email"
                value={draft.replyTo}
                onChange={(e) => edit({ ...draft, replyTo: e.target.value })}
                disabled={readOnly || saving}
                placeholder="frontdesk@yourgym.com"
                aria-label="Replies go to"
                className="c-input"
              />
            </label>

            <p className="c-s14 c-t2">{usedThisMonthLine(settings)}</p>

            {problemShown ? (
              <div className="c-setmsg-row">
                <p className="c-err c-setmsg-row-words">{problem}</p>
                {/* Gym details is on this same page, so nothing typed here is lost. */}
                <SentencePlace kind={problem === LEAD_EMAIL_SETTINGS_WORDS.needs_postal_address ? 'postalAddress' : null} gym={org} className={LINK} />
              </div>
            ) : null}

            <div className="c-box-foot c-set-foot">
              {saveError !== null ? (
                <div className="c-set-foot-line c-setmsg-row">
                  <div className="c-setmsg-row-words">
                    <ConsoleFailed message={saveError.message} newLook />
                  </div>
                  <SentencePlace kind={saveError.place} gym={org} className={LINK} />
                </div>
              ) : null}
              <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
                {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                {saving ? 'Saving…' : 'Save changes'}
              </button>
              {saved ? (
                <span className="c-s14 c-t2" role="status">
                  Saved.
                </span>
              ) : changed ? (
                <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
              ) : null}
            </div>
          </form>
        )}
      </div>
    </SettingsCard>
  );
}
