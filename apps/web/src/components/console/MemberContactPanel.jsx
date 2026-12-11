import { useState } from 'react';
import { GYM_CONTACT_EMAIL_MAX_CHARS, GYM_CONTACT_PHONE_MAX_CHARS } from '@app/shared';
import { Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { refreshConsoleOrgsAfterChange } from '../../pages/console/consoleOrgs';
import {
  memberContactChanged,
  memberContactDraft,
  memberContactNote,
  memberContactPatch,
  memberContactProblem,
  memberContactSummary,
  memberContactTitle,
} from '../../pages/console/memberContactView';
import { ConsoleFailed } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';
import { SHOWN_ON_WEBSITE, useWebsiteShows } from '../../pages/console/useWebsiteShows';

// HOW MEMBERS REACH YOU (ROADMAP 20a-iii): the phone number and email address a gym's
// members see in the app, under Contact the gym in their Inbox. Both wait for Save, as
// the gym's details do above, and both are saved by the same route.

// Settings shows one section at a time, always open, so it takes no `startOpen`.
export default function MemberContactPanel({ org, readOnly }) {
  const fromOrg = memberContactDraft(org);
  // `kept` is what the server holds; `draft` is what is in the boxes.
  const [kept, setKept] = useState(fromOrg);
  const [draft, setDraft] = useState(fromOrg);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  // A change here changes the business's website too, where it shows them (Q9-a).
  const website = useWebsiteShows(org.id, kept);

  // The console reads the gym again after any save on this page. The boxes follow it,
  // unless somebody is part-way through typing here.
  const [seenOrg, setSeenOrg] = useState(org);
  if (seenOrg !== org) {
    setSeenOrg(org);
    if (!memberContactChanged(draft, kept)) setDraft(fromOrg);
    setKept(fromOrg);
  }

  const changed = memberContactChanged(draft, kept);
  const problem = memberContactProblem(draft);
  const canSave = changed && problem === null && !saving && !readOnly;
  // The side list's line is what the gym holds; Not saved while the boxes differ from it.
  useSettingsState({ line: memberContactSummary(kept, org.orgType), unsaved: changed });

  const edit = (field, value) => {
    setDraft((was) => ({ ...was, [field]: value }));
    setSaved(false);
    setError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    const patch = memberContactPatch(draft, kept);
    if (!canSave || patch === null) return;
    setSaving(true);
    setError(null);
    try {
      const res = await orgService.updateOrg(org.id, patch);
      const now = memberContactDraft(res.data);
      setKept(now);
      setDraft(now);
      setSaved(true);
      // Overview's Start here list and the rest of the console read the gym again.
      refreshConsoleOrgsAfterChange();
    } catch (err) {
      setError(errorText(err, "We couldn't save that. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard title={memberContactTitle(org.orgType)} sub={memberContactNote(org.orgType)}>
      <form onSubmit={save} className="c-stack" style={{ gap: 20 }}>
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}

        <label className="c-field">
          <span className="c-label">Phone number</span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={draft.phone}
            onChange={(e) => edit('phone', e.target.value)}
            disabled={readOnly || saving}
            maxLength={GYM_CONTACT_PHONE_MAX_CHARS}
            placeholder="020 7946 0958"
            aria-label="Phone number"
            className="c-input"
          />
          {website.phone ? <span className="c-hint">{SHOWN_ON_WEBSITE}</span> : null}
        </label>

        <label className="c-field">
          <span className="c-label">Email address</span>
          <input
            type="email"
            autoComplete="off"
            value={draft.email}
            onChange={(e) => edit('email', e.target.value)}
            disabled={readOnly || saving}
            maxLength={GYM_CONTACT_EMAIL_MAX_CHARS}
            placeholder="frontdesk@yourgym.com"
            aria-label="Email address"
            className="c-input"
          />
          {website.email ? <span className="c-hint">{SHOWN_ON_WEBSITE}</span> : null}
        </label>

        {problem !== null && changed ? (
          <p className="c-err" role="alert">
            {problem}
          </p>
        ) : null}
        {error !== null ? <ConsoleFailed message={error} newLook /> : null}

        {/* Save stays at the foot of the window while the form is on it (Kd, 2026-11-29). */}
        <div className="c-box-foot c-set-foot">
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
    </SettingsCard>
  );
}
