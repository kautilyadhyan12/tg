import { useCallback, useEffect, useRef, useState } from 'react';
import { CHECKIN_DEVICE_NAME_MAX, CHECKIN_WORDS, orgWords } from '@app/shared';
import { Copy, Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import {
  canAddDevice,
  confirmQuestion,
  deviceNameProblem,
  deviceState,
  devicesSummary,
  keyTagPauseLine,
  momentLabel,
} from '../../pages/console/checkinDevicesView';
import { OpenUnder } from './ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsShown, useSettingsState } from './settingsSectionState';

// CHECK-IN DEVICES (spec Part 3 §12.3; ROADMAP 16b-i; the third look, V11-d), on `org.manage`
// as the server gates it. A device is a tablet or computer at the front desk; adding one gives
// a one-time link to open ON it, shown here once and never again. Switch off works on a lapsed
// plan, so an owner can always stop a lost tablet; adding and new links wait for a live plan,
// and a gym with no plan has every device paused (Kd, 2026-10-15). Switch off and Make a new
// link ask under the button pressed (from the bottom on a phone).

const TAG_CLASS = { good: 'c-tag c-tag-good', plain: 'c-tag c-tag-plain', off: 'c-tag c-tag-plain' };

function LinkBox({ shown, clock, onDone }) {
  const [copied, setCopied] = useState(false);
  const until = shown.device.linkExpiresAt === null ? '' : momentLabel(shown.device.linkExpiresAt, clock);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="c-setdev-link" role="group" aria-label={`Open this link on ${shown.device.name}`}>
      <p className="c-s15 c-w6 c-t1">Open this link on {shown.device.name}</p>
      <p className="c-s14 c-t1">
        Open it on the tablet or computer itself, in a browser nobody is signed in to, and leave it there. It works once{until === '' ? '' : `, until ${until}`}.
        Whoever opens it first becomes this device, so don&apos;t post it anywhere others can see it.
      </p>
      <div className="c-setdev-copy">
        <input readOnly value={shown.link} aria-label={`Link for ${shown.device.name}`} onFocus={(event) => event.target.select()} className="c-input c-setdev-url" />
        <button type="button" onClick={() => void copy()} className="c-btn c-btn-s">
          <Copy className="w-4 h-4" aria-hidden="true" />
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <button type="button" onClick={onDone} className="c-btn c-btn-s c-btn-sm self-start">
        Done
      </button>
    </div>
  );
}

function DeviceRow({ device, clock, readOnly, pausedFor, busy, error, onNewLink, onSwitchOff }) {
  const [asking, setAsking] = useState(null);
  const linkButton = useRef(null);
  const offButton = useRef(null);
  const onScreen = useSettingsShown();
  const state = deviceState(device, clock, new Date(), pausedFor);
  const pause = pausedFor === null ? keyTagPauseLine(device, clock) : null;

  const askOrDo = (kind) => {
    // A device that is not checking anybody in loses nothing to a new link.
    if (kind === 'link' && device.state !== 'on') void onNewLink(device);
    else setAsking(kind);
  };
  const close = () => {
    if (!busy) setAsking(null);
  };
  const confirm = async () => {
    const done = asking === 'off' ? await onSwitchOff(device) : await onNewLink(device);
    // A refusal keeps the question open and says why inside it.
    if (done) setAsking(null);
  };

  return (
    <li className="c-setdev">
      <div className="c-setdev-h">
        <span className="c-s15 c-w6 c-t1 c-setdev-name">{device.name}</span>
        <span className={TAG_CLASS[state.tone] ?? TAG_CLASS.plain}>{state.tag}</span>
      </div>
      <p className="c-s14 c-t2">{state.line}</p>
      {pause !== null ? (
        <div className="c-strip c-strip-warn">
          <span className="c-strip-words">
            <span className="c-s14 c-t1">{pause}</span>
          </span>
        </div>
      ) : null}
      <div className="c-flow-s">
        <button ref={linkButton} type="button" disabled={readOnly || busy} onClick={() => askOrDo('link')} aria-expanded={asking === 'link'} className="c-btn c-btn-s c-btn-sm">
          {device.state === 'off' ? 'Turn on with a new link' : 'New link'}
        </button>
        {device.state !== 'off' ? (
          <button ref={offButton} type="button" disabled={busy} onClick={() => askOrDo('off')} aria-expanded={asking === 'off'} className="c-btn c-btn-d c-btn-sm">
            Switch off
          </button>
        ) : null}
      </div>
      {/* A new link for a device not checking anybody in is made at once: a refusal is said here. */}
      {asking === null && error !== null ? (
        <p role="alert" className="c-err">
          {error}
        </p>
      ) : null}
      {asking !== null && onScreen ? (
        <OpenUnder anchorRef={asking === 'off' ? offButton : linkButton} label={confirmQuestion(asking, device)} onClose={close}>
          <p className="c-s15 c-w6 c-t1">{confirmQuestion(asking, device)}</p>
          {error !== null ? (
            <p role="alert" className="c-err">
              {error}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={() => void confirm()} disabled={busy} className={asking === 'off' ? 'c-btn c-btn-lg c-btn-ds' : 'c-btn c-btn-lg c-btn-p'}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {asking === 'off' ? 'Switch off' : 'Make a new link'}
            </button>
            <button type="button" onClick={close} disabled={busy} className="c-btn c-btn-lg c-btn-s" data-autofocus>
              Cancel
            </button>
          </div>
        </OpenUnder>
      ) : null}
    </li>
  );
}

// Settings shows one section at a time, always open; Overview's Start here opens it.
export default function CheckinDevicesPanel({ org, readOnly }) {
  const gymId = org.id;
  const clock = { timezone: org.timezone, clockFormat: org.clockFormat };
  // No plan: the server pauses every device (`checkin_paused`), and the rows say so.
  const pausedFor = readOnly ? orgWords(org.orgType).it : null;
  const [devices, setDevices] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  // A refusal, with the device it was about (said inside that device's question), or none
  // (Add a device's, said under it).
  const [actionError, setActionError] = useState(null);
  const [shownLink, setShownLink] = useState(null);

  const load = useCallback(
    (isLive = () => true) =>
      orgService
        .getCheckinDevices(gymId)
        .then((res) => {
          if (!isLive()) return;
          setDevices(res.data.devices);
          setLoadError(null);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your check-in devices."));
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

  const replaceDevice = (device) =>
    setDevices((list) => {
      const rest = (list ?? []).filter((d) => d.id !== device.id);
      return [...rest, device].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });

  const run = async (request, fallback, about) => {
    setBusy(true);
    setActionError(null);
    try {
      return await request();
    } catch (err) {
      setActionError({ about, message: errorText(err, fallback) });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event) => {
    event.preventDefault();
    setNameTouched(true);
    if (deviceNameProblem(name) !== null || readOnly || busy) return;
    const res = await run(() => orgService.addCheckinDevice(gymId, name.trim()), "We couldn't add that device. Please try again.", null);
    if (res === null) return;
    replaceDevice(res.data.device);
    setShownLink(res.data);
    setName('');
    setNameTouched(false);
  };

  const newLink = async (device) => {
    const res = await run(() => orgService.renewCheckinDeviceLink(gymId, device.id), "We couldn't make a new link. Please try again.", device.id);
    if (res === null) return false;
    replaceDevice(res.data.device);
    setShownLink(res.data);
    return true;
  };

  const switchOff = async (device) => {
    const res = await run(() => orgService.switchOffCheckinDevice(gymId, device.id), "We couldn't switch that device off. Please try again.", device.id);
    if (res === null) return false;
    replaceDevice(res.data.device);
    if (shownLink?.device.id === device.id) setShownLink(null);
    return true;
  };

  const problem = nameTouched ? deviceNameProblem(name) : null;
  const summary = devices === null ? undefined : devicesSummary(devices, pausedFor !== null);
  // A device's name typed and not added yet.
  useSettingsState({ line: summary, attention: loadError !== null, unsaved: name.trim() !== '' });
  const rowError = (device) => (actionError !== null && actionError.about === device.id ? actionError.message : null);

  return (
    <SettingsCard title="Check-in devices" sub={summary}>
      <div className="c-stack" style={{ paddingBottom: 16 }}>
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        <p className="c-s14 c-t2">
          A tablet or computer at your front desk, where people scan their pass from the app or their key tag. It can only check people in: it can&apos;t open your
          members or your settings.
        </p>
        <p className="c-s14 c-t2">
          For a busy desk, plug in a USB scanner that reads QR codes: it reads a pass or a key tag at once, in any light. The device&apos;s own camera reads a pass
          too, but not a key tag, and it needs the phone held close and still.
        </p>

        {loadError !== null ? (
          <ConsoleFailed message={loadError} onRetry={() => void load()} newLook />
        ) : devices === null ? (
          <ConsoleLoading label="Loading your check-in devices…" newLook />
        ) : (
          <>
            {shownLink !== null ? <LinkBox key={shownLink.link} shown={shownLink} clock={clock} onDone={() => setShownLink(null)} /> : null}

            {devices.length > 0 ? (
              <ul className="c-setdev-list" aria-label="Your check-in devices">
                {devices.map((device) => (
                  <DeviceRow
                    key={device.id}
                    device={device}
                    clock={clock}
                    readOnly={readOnly}
                    pausedFor={pausedFor}
                    busy={busy}
                    error={rowError(device)}
                    onNewLink={newLink}
                    onSwitchOff={switchOff}
                  />
                ))}
              </ul>
            ) : null}

            {canAddDevice(devices) ? (
              <form onSubmit={(event) => void add(event)} className="c-field c-setdev-add">
                <label htmlFor={`checkin-device-name-${gymId}`} className="c-label">
                  Add a device
                </label>
                <div className="c-setdev-copy">
                  <input
                    id={`checkin-device-name-${gymId}`}
                    value={name}
                    maxLength={CHECKIN_DEVICE_NAME_MAX}
                    onChange={(event) => setName(event.target.value)}
                    disabled={readOnly}
                    placeholder="For example: Front desk"
                    className="c-input c-setdev-url"
                  />
                  <button type="submit" disabled={readOnly || busy} className="c-btn c-btn-p">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                    Add device
                  </button>
                </div>
                {problem !== null ? <p className="c-err">{problem}</p> : null}
              </form>
            ) : (
              <p className="c-s14 c-t2">{CHECKIN_WORDS.too_many_devices}</p>
            )}

            {actionError !== null && (actionError.about === null || !devices.some((device) => device.id === actionError.about)) ? (
              <p className="c-err" role="alert">
                {actionError.message}
              </p>
            ) : null}
          </>
        )}
      </div>
    </SettingsCard>
  );
}
