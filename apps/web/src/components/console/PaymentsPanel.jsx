import { useCallback, useEffect, useRef, useState } from 'react';
import { orgWords } from '@app/shared';
import { AlertTriangle, CheckCircle2, CreditCard, Info, Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { viewerPrivileges } from '../../pages/console/consoleView';
import {
  SQUARE_HEADING,
  SQUARE_INTRO,
  SQUARE_NEW_ACCOUNT,
  SQUARE_NO_FEE,
  disconnectWords,
  ownerOnlyLine,
  paymentsElsewhereLine,
  paymentsSummary,
  rememberSquarePress,
  removedLine,
  squareOutcomeLine,
  squareRows,
  reconnectWords,
  ASK_CARDS_WORDS,
  askCardsTo,
  billingElsewhereLine,
} from '../../pages/console/paymentsView';
import ChoiceCards from './ChoiceCards';
import PlaceLink from './PlaceLink';
import SquareTerminals from './SquareTerminals';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { OpenUnder } from './ConsoleBoxes';
import FreshCodeBox, { FreshCodeForm } from './FreshCode';
import { needsFreshCode } from './freshCodeView';
import { SettingsCard } from './SettingsSection';
import { useSettingsShown, useSettingsState } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// PAYMENTS (ROADMAP 18d-i; the third look, V11-b): the gym connects its own Square account, so its
// members' card payments go to the gym's own bank account. Only the gym's own owner connects, picks
// the location and disconnects; everybody else who opens Settings reads it, with a line saying who
// can. Connect Square opens Square's own page in this tab, and Square sends the person back to
// `/connect/square`, which brings them here with what happened (`outcome`). Connected in the US,
// Canada or Australia, the section lists the gym's Square Terminals (18d-ii-b-i). Connecting, choosing the
// location and disconnecting ask the owner to confirm it's them with an emailed code when the server
// says so (owner alerts): the box opens under the button pressed, and then does what was pressed.

const CONNECTED_LINE = 'Square is connected.';

/** The dot beside the section's line: green connected, orange a location to choose, red ended. */
function stateDot(data) {
  const state = data?.square?.state;
  if (state === 'connected') return 'c-dot c-dot-good';
  if (state === 'choose_location') return 'c-dot c-dot-warn';
  if (state === 'removed') return 'c-dot c-dot-bad';
  return 'c-dot';
}

// `openSquare`: how Square's page is opened; a test watches it instead of leaving the page.
const goTo = (url) => window.location.assign(url);

export default function PaymentsPanel({ org, readOnly, outcome = null, countryTo = null, openSquare = goTo }) {
  const gymId = org.id;

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  // What the last press did, said where it was pressed; Square's answer on the way back first.
  const [doneLine, setDoneLine] = useState(() => squareOutcomeLine(outcome, org.name, org.country ?? null));
  const [asking, setAsking] = useState(false);
  const [picked, setPicked] = useState(null);
  const disconnectButton = useRef(null);
  const locationButton = useRef(null);
  // The button whose press needs Confirm it's you, and what it does: { kind, what }.
  const pressed = useRef(null);
  const [confirming, setConfirming] = useState(null);
  const onScreen = useSettingsShown();

  const fetchPayments = useCallback(
    (isLive = () => true) =>
      orgService
        .getGymPayments(gymId)
        .then((res) => {
          if (isLive()) setData(res.data.payments);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your payments."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchPayments(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchPayments]);

  const summary = paymentsSummary(data);
  useSettingsState({ line: summary ?? undefined, attention: loadError !== null, unsaved: picked !== null });

  const retry = () => {
    setLoadError(null);
    void fetchPayments();
  };

  // `event`: the press, whose button the code box opens under; `what` ends "Enter it to …".
  const connect = async (event = null, what = 'connect Square') => {
    if (event?.currentTarget) pressed.current = event.currentTarget;
    setBusy('connect');
    setActionError(null);
    setDoneLine(null);
    try {
      const res = await orgService.connectSquare(gymId);
      rememberSquarePress(org.slug);
      // Square's own page, in this tab; Square sends the person back to /connect/square.
      openSquare(res.data.url);
    } catch (err) {
      if (needsFreshCode(err)) setConfirming({ kind: 'connect', what });
      else setActionError(errorText(err, "We couldn't open Square. Try again in a minute."));
      setBusy(null);
    }
  };

  const saveLocation = async () => {
    if (picked === null) return;
    pressed.current = locationButton.current;
    setBusy('location');
    setActionError(null);
    try {
      const res = await orgService.chooseSquareLocation(gymId, picked);
      setData(res.data.payments);
      // Saved: nothing is left to save (Not saved in Settings' side list goes).
      setPicked(null);
      setDoneLine(`${res.data.payments.square?.locationName ?? 'That location'} is set as ${org.name}'s Square location.`);
    } catch (err) {
      if (needsFreshCode(err)) setConfirming({ kind: 'location', what: 'save the location' });
      else setActionError(errorText(err, "We couldn't save the location."));
    } finally {
      setBusy(null);
    }
  };

  const chooseLocation = (event) => {
    event.preventDefault();
    void saveLocation();
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setActionError(null);
    try {
      const res = await orgService.disconnectSquare(gymId);
      setData(res.data.payments);
      setPicked(null);
      setAsking(false);
      setDoneLine('Square is disconnected.');
    } catch (err) {
      if (needsFreshCode(err)) setConfirming({ kind: 'disconnect', what: 'disconnect Square' });
      else setActionError(errorText(err, "We couldn't disconnect Square."));
    } finally {
      setBusy(null);
    }
  };

  // The code is right: what was pressed is done now.
  const confirmed = () => {
    const kind = confirming?.kind;
    const what = confirming?.what;
    setConfirming(null);
    if (kind === 'connect') void connect(null, what);
    else if (kind === 'location') void saveLocation();
    else if (kind === 'disconnect') void disconnect();
  };

  const closeAsk = () => {
    if (busy !== null) return;
    setAsking(false);
    setConfirming(null);
    setActionError(null);
  };

  const square = data?.square ?? null;
  const owner = data?.canConnect === true;
  const timeZone = org.timezone;

  const connectButton = (label = 'Connect Square') => (
    <button type="button" onClick={(event) => void connect(event, label === 'Connect Square' ? 'connect Square' : 'connect Square again')} disabled={busy !== null || readOnly} className="c-btn c-btn-p self-start" aria-expanded={confirming?.kind === 'connect'}>
      {busy === 'connect' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
      {busy === 'connect' ? 'Opening Square…' : label}
    </button>
  );

  // What a press did, said where it was pressed. A refusal inside Disconnect Square? is said there.
  const doneAndError = (
    <>
      {actionError !== null && !asking ? <ConsoleFailed message={actionError} newLook /> : null}
      {doneLine !== null ? (
        <p role="status" className="c-s14 c-t1">
          {doneLine}
        </p>
      ) : null}
    </>
  );

  // Disconnect, the owner's, wherever the section shows a connection: also while a location is
  // still to be chosen, and on a lapsed plan. The question opens under the button (from the
  // bottom on a phone) and says what stays.
  const disconnectArea = (live) => {
    const words = disconnectWords(live, org.name);
    return (
      <div className="c-setpay-foot">
        {owner ? (
          <button
            ref={disconnectButton}
            type="button"
            onClick={() => {
              setAsking(true);
              setDoneLine(null);
              setActionError(null);
            }}
            disabled={busy !== null}
            aria-expanded={asking}
            className="c-btn c-btn-d"
          >
            Disconnect Square
          </button>
        ) : (
          <p className="c-s14 c-t2">Only the owner of {org.name} can disconnect Square.</p>
        )}
        {owner && asking && onScreen && confirming?.kind === 'disconnect' ? (
          // Confirm it's you, in the same box as the question it follows.
          <OpenUnder anchorRef={disconnectButton} label={words.question} onClose={closeAsk}>
            <FreshCodeForm what="disconnect Square" onConfirmed={confirmed} onCancel={closeAsk} />
          </OpenUnder>
        ) : owner && asking && onScreen ? (
          <OpenUnder anchorRef={disconnectButton} label={words.question} onClose={closeAsk}>
            <h2 className="c-h2">{words.question}</h2>
            <div className="c-stack-xs">
              <p className="c-s14 c-t1">{words.changes}</p>
              <p className="c-s14 c-t2">{words.kept}</p>
            </div>
            {actionError !== null ? (
              <p role="alert" className="c-err c-s14">
                {actionError}
              </p>
            ) : null}
            <div className="c-flow-s">
              <button type="button" onClick={() => void disconnect()} disabled={busy !== null} className="c-btn c-btn-lg c-btn-ds">
                {busy === 'disconnect' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                Disconnect
              </button>
              <button type="button" onClick={closeAsk} disabled={busy !== null} className="c-btn c-btn-lg c-btn-s" data-autofocus>
                Keep connected
              </button>
            </div>
          </OpenUnder>
        ) : null}
      </div>
    );
  };

  let body = null;
  if (data !== null) {
    const elsewhere = paymentsElsewhereLine(data, org.orgType);
    // A connection first, whatever the gym's country reads now: what is connected is always
    // shown, with its Disconnect.
    if (square !== null && square.state === 'choose_location') {
      // Coming back from Square with this same sentence, the line says it once, as the news.
      const chooseLine = `${CONNECTED_LINE} Choose which of its locations is ${org.name}.`;
      const sayChoose = doneLine === chooseLine;
      const chooseDone = sayChoose ? (actionError !== null && !asking ? <ConsoleFailed message={actionError} newLook /> : null) : doneAndError;
      body = (
        <div className="c-stack">
          <p className="c-s14 c-t2" role={sayChoose ? 'status' : undefined}>
            {chooseLine}
          </p>
          {owner ? (
            <form onSubmit={chooseLocation} className="c-stack">
              <div className="c-setpay-pick">
                <span className="c-s15 c-w6 c-t1" aria-hidden="true">
                  Which of this Square account&apos;s locations is {org.name}?
                </span>
                <div className="c-setpay-locs">
                  <ChoiceCards
                    stack
                    label={`Which of this Square account's locations is ${org.name}?`}
                    choices={square.locations.map((place) => ({ value: place.id, title: place.name }))}
                    value={picked}
                    onChange={setPicked}
                    disabled={busy !== null || readOnly}
                  />
                </div>
              </div>
              {chooseDone}
              <div className="c-box-foot c-set-foot">
                <button ref={locationButton} type="submit" disabled={picked === null || busy !== null || readOnly} className="c-btn c-btn-p" aria-expanded={confirming?.kind === 'location'}>
                  {busy === 'location' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                  Use this location
                </button>
                {picked !== null ? <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span> : null}
              </div>
            </form>
          ) : (
            <>
              {chooseDone}
              <p className="c-s14 c-t2">The owner of {org.name} still needs to choose which Square location this is.</p>
            </>
          )}
          {disconnectArea(square)}
        </div>
      );
    } else if (square !== null && square.state === 'connected') {
      // Coming back from Square with "Square is connected.", the green line says it once.
      const sayConnected = doneLine === CONNECTED_LINE;
      const cardsTo = askCardsTo(org.slug, viewerPrivileges(org));
      body = (
        <div className="c-stack">
          <p className="c-strip c-strip-good c-s14 c-w6" role={sayConnected ? 'status' : undefined}>
            <CheckCircle2 aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--good)' }} />
            {CONNECTED_LINE}
          </p>
          <dl className="c-setpay-facts">
            {squareRows(square, timeZone).map((row) => (
              <div key={row.label} className="c-setpay-fact">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          {sayConnected ? (actionError !== null && !asking ? <ConsoleFailed message={actionError} newLook /> : null) : doneAndError}
          {data.needsAllow === true && data.terminals?.needsAllow !== true ? (
            <section aria-label="Reconnect Square" className="c-strip c-strip-warn" data-testid="square-reconnect">
              <AlertTriangle aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--warn)' }} />
              {owner ? (
                <>
                  <span className="c-strip-words">
                    <span className="c-s14 c-w6 c-t1">{reconnectWords(data.allowFor).line}</span>
                    <span className="c-s14 c-t2">{reconnectWords(data.allowFor).hint}</span>
                  </span>
                  <button type="button" onClick={(event) => void connect(event, 'reconnect Square')} disabled={busy !== null || readOnly} className="c-btn c-btn-s c-btn-sm" aria-expanded={confirming?.kind === 'connect'}>
                    {busy === 'connect' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                    {busy === 'connect' ? 'Opening Square…' : 'Reconnect Square'}
                  </button>
                </>
              ) : (
                <span className="c-s14 c-t1">{reconnectWords(data.allowFor).others}</span>
              )}
            </section>
          ) : null}
          {data.terminals ? (
            <SquareTerminals
              org={org}
              terminals={data.terminals}
              owner={owner}
              readOnly={readOnly}
              onPayments={setData}
              onReload={() => void fetchPayments()}
              onConnectAgain={(event) => void connect(event, 'reconnect Square')}
              connecting={busy === 'connect'}
            />
          ) : null}
          <p className="c-strip c-strip-plain c-s14 c-t2" data-testid="billing-elsewhere-note">
            <Info aria-hidden="true" className="w-5 h-5 flex-none" />
            <span className="c-strip-words">{billingElsewhereLine(orgWords(org.orgType).people)}</span>
          </p>
          {cardsTo !== null ? (
            <PlaceLink to={cardsTo} className="c-btn c-btn-s c-setpay-wrap self-start" data-testid="ask-cards">
              <CreditCard aria-hidden="true" className="w-4 h-4" />
              {say(ASK_CARDS_WORDS)}
            </PlaceLink>
          ) : null}
          {disconnectArea(square)}
        </div>
      );
    } else if (elsewhere !== null) {
      body = (
        <div className="c-stack">
          {doneAndError}
          <p className="c-s14 c-t1">{elsewhere}</p>
          {data.availability === 'no_country' && countryTo !== null ? (
            <PlaceLink to={countryTo} className="c-btn c-btn-s self-start">
              Choose your country
            </PlaceLink>
          ) : null}
        </div>
      );
    } else if (!data.squareReady) {
      body = <p className="c-s14 c-t1">Square can&apos;t be connected on this server yet.</p>;
    } else {
      body = (
        <div className="c-stack">
          {square !== null ? (
            // The section's line above already says "Square was disconnected": the box says when, once.
            <p role="note" className="c-callout c-callout-bad c-s14">
              {removedLine(square, timeZone)}
            </p>
          ) : null}
          <div className="c-setpay-setup">
            <h3 className="c-h3">{say(SQUARE_HEADING)}</h3>
            <p className="c-s14 c-t2">{say(SQUARE_INTRO)}</p>
            <p className="c-s14 c-w6 c-t1">{SQUARE_NO_FEE}</p>
            {owner ? (
              <>
                <p className="c-s14 c-t2">{SQUARE_NEW_ACCOUNT}</p>
                {doneAndError}
                {connectButton(square === null ? 'Connect Square' : 'Connect Square again')}
              </>
            ) : (
              <>
                {doneAndError}
                <p className="c-s14 c-t2">{ownerOnlyLine(org.name, square !== null)}</p>
              </>
            )}
          </div>
        </div>
      );
    }
  }

  const sub =
    summary === null ? null : (
      <span className="c-setpay-state">
        <span className={stateDot(data)} aria-hidden="true" />
        {summary}
      </span>
    );

  return (
    <SettingsCard title="Payments" sub={sub}>
      <div className="c-stack" style={{ paddingBottom: 16 }}>
        {readOnly && owner && (square === null || square.state !== 'connected') ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        {loadError !== null ? <ConsoleFailed message={loadError} onRetry={retry} newLook /> : data === null ? <ConsoleLoading label="Loading…" newLook /> : body}
        {confirming !== null && confirming.kind !== 'disconnect' && onScreen ? (
          <FreshCodeBox anchorRef={pressed} what={confirming.what} onConfirmed={confirmed} onClose={() => setConfirming(null)} />
        ) : null}
      </div>
    </SettingsCard>
  );
}
