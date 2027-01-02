import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Building2, Camera, CameraOff, CheckCircle2, Loader2, LogOut, QrCode, RefreshCw, ScanLine, Volume2, VolumeX, XCircle } from 'lucide-react';
import { CHECKIN_WORDS } from '@app/shared';
import { checkinService } from '../../api/checkinApi';
import { useAuth } from '../../context/AuthContext';
import SignOutOwed from '../../context/SignOutOwed';
import useScreenAwake from '../../hooks/useScreenAwake';
import { useConsoleLook } from '../../components/console/useConsoleLook';
import DeskCamera from './DeskCamera';
import { playDeskSound, wakeDeskSound } from './deskSound';
import {
  CAMERA_SAME_CODE_MS,
  DESK_READ_MAX,
  NOT_A_SCAN,
  RESULT_SHOW_MS,
  SAME_PASS_MS,
  claimTrouble,
  deskAnswer,
  deskSound,
  deskTrouble,
  isLetIn,
  readDeskMuted,
  readDeskNames,
  readyCode,
  signedInLine,
  tokenFromHash,
  tooLongToScan,
  writeDeskMuted,
  writeDeskNames,
} from './deskView';
import '../../components/console/console.css';

// THE FRONT DESK (spec Part 3 §12.3; ROADMAP 16b-i). A tablet or computer the owner set up
// from Settings → Check-in devices. It is LOCKED: no menu, no links, no list — its key is
// a cookie that opens the scan and nothing else, and this page draws nothing the scan did
// not just answer. One answer at a time, gone after RESULT_SHOW_MS, each with its sound
// (let in · let in with the gym's warning word · not let in) unless the desk is muted.
//
// `/check-in/setup#<token>` is the one-time link: the token is read, wiped from the
// address bar, spent, and the page moves to `/check-in`, the desk itself.
//
// A browser somebody is signed in to is never a desk, set up or in use: whoever stood at
// it could open the console in the next tab. It says so and offers Sign out.

// Green for checked in, gold for "see staff", red for refused, grey for "try again": on the round mark
// above the words, which always say which (the board `Desk`).
const TONES = {
  good: { mark: 'c-desk-mark-good', Icon: CheckCircle2 },
  plain: { mark: '', Icon: RefreshCw },
  bad: { mark: 'c-desk-mark-bad', Icon: XCircle },
  warn: { mark: 'c-desk-mark-warn', Icon: AlertTriangle },
};

function Mark({ tone }) {
  const { mark, Icon } = TONES[tone] ?? TONES.warn;
  return (
    <span className={`c-desk-mark ${mark}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function DeskShell({ children, look }) {
  return <div className={`c-console c-desk t-${look} min-h-screen flex flex-col`} style={{ background: 'var(--page)' }}>{children}</div>;
}

function SignedIn({ look, user, logout }) {
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
    }
  };
  return (
    <DeskShell look={look}>
      <main className="c-desk-mid" role="alert">
        <Mark tone="warn" />
        <h1 className="c-desk-say">Sign out to use this as a check-in desk</h1>
        <p className="c-s16 c-t2 max-w-xl">{signedInLine(user)}</p>
        <button type="button" className="c-btn c-btn-p" onClick={() => void signOut()} disabled={busy}>
          <LogOut aria-hidden="true" className="w-5 h-5" />
          Sign out
        </button>
      </main>
    </DeskShell>
  );
}

function SetUp({ look, token }) {
  const navigate = useNavigate();
  // A second run of the effect (React's development double run) must not spend the link twice.
  const started = useRef(false);
  // A link with no token in it spends nothing and says so.
  const [problem, setProblem] = useState(() => (token === null ? CHECKIN_WORDS.link_not_valid : null));

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (token === null) return;
    checkinService
      .claimDevice(token)
      .then((names) => {
        writeDeskNames(storage(), names);
        navigate('/check-in', { replace: true });
      })
      .catch((err) => setProblem(claimTrouble(err)));
  }, [token, navigate]);

  return (
    <DeskShell look={look}>
      <main className="c-desk-mid" role="status">
        {problem === null ? (
          <>
            <span className="c-desk-mark" aria-hidden="true">
              <Loader2 className="animate-spin" />
            </span>
            <p className="c-h2">Setting up this device…</p>
          </>
        ) : (
          <>
            <Mark tone="bad" />
            <h1 className="c-desk-say">This link can&apos;t be used</h1>
            <p className="c-s16 c-t2 max-w-xl">{problem}</p>
          </>
        )}
      </main>
    </DeskShell>
  );
}

function Answer({ shown, pending, stopped }) {
  if (pending) {
    return (
      <div className="flex flex-col items-center text-center gap-3">
        <span className="c-desk-mark" aria-hidden="true">
          <Loader2 className="animate-spin" />
        </span>
        <p className="c-desk-say">Checking…</p>
      </div>
    );
  }
  if (shown !== null) {
    return (
      <div data-tone={shown.tone} className="w-full max-w-2xl flex flex-col items-center text-center gap-3">
        <Mark tone={shown.tone} />
        <p className="c-desk-say">{shown.title}</p>
        {shown.name ? <p className="c-desk-who">{shown.name}</p> : null}
        {shown.notice ? (
          <p data-notice="" className="c-tag c-tag-warn max-w-full" style={{ height: 'auto', padding: '6px 14px', whiteSpace: 'normal', fontSize: 16, lineHeight: '22px' }}>
            {shown.notice}
          </p>
        ) : null}
        {shown.hint ? <p className="c-s16 c-t2">{shown.hint}</p> : null}
        {shown.message ? <p className="c-s16 c-t1 max-w-xl">{shown.message}</p> : null}
      </div>
    );
  }
  if (stopped !== null) {
    return (
      <div className="w-full max-w-2xl flex flex-col items-center text-center gap-3">
        <Mark tone="bad" />
        <p className="c-desk-say">{stopped.title}</p>
        <p className="c-s16 c-t1 max-w-xl">{stopped.message}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center text-center gap-3">
      <span className="c-desk-mark" aria-hidden="true">
        <QrCode />
      </span>
      <p className="c-desk-say">Scan your pass or key tag</p>
      <p className="c-s16 c-t2">Open your pass in the app and hold it under the scanner.</p>
    </div>
  );
}

function Desk({ look }) {
  const [names, setNames] = useState(() => readDeskNames(storage()));
  const [typed, setTyped] = useState('');
  const [shown, setShown] = useState(null);
  const [pending, setPending] = useState(false);
  const [stopped, setStopped] = useState(null);
  const [camera, setCamera] = useState(false);
  const [muted, setMuted] = useState(() => readDeskMuted(storage()));
  const mutedRef = useRef(muted);
  const inputRef = useRef(null);
  const seq = useRef(0);
  const clearTimer = useRef(null);
  // The code the camera is looking at; `again` is when it may be sent once more, after a trouble.
  const lastCameraRead = useRef({ code: '', at: 0, again: null });
  // The codes let in within SAME_PASS_MS, and what was shown for each.
  const letIn = useRef(new Map());
  const inFlight = useRef(null);
  // The code whose answer is on the screen now, or null.
  const onScreen = useRef(null);

  useScreenAwake();

  useEffect(() => {
    document.title = 'Check-in';
    inputRef.current?.focus({ preventScroll: true });
    // A browser plays no sound until the page has been touched or a key pressed.
    document.addEventListener('pointerdown', wakeDeskSound);
    document.addEventListener('keydown', wakeDeskSound);
    return () => {
      document.removeEventListener('pointerdown', wakeDeskSound);
      document.removeEventListener('keydown', wakeDeskSound);
      if (clearTimer.current !== null) clearTimeout(clearTimer.current);
    };
  }, []);

  const sound = useCallback((answer) => {
    if (!mutedRef.current) playDeskSound(deskSound(answer));
  }, []);

  const toggleMuted = () => {
    const next = !muted;
    mutedRef.current = next;
    setMuted(next);
    writeDeskMuted(storage(), next);
    // Turned on, it plays its own short note, so staff hear it is on and how loud.
    if (!next) playDeskSound('on');
  };

  /** Puts an answer on the screen with its sound; `quiet` for an answer already heard. */
  const show = useCallback((answer, code = null, quiet = false) => {
    if (clearTimer.current !== null) clearTimeout(clearTimer.current);
    onScreen.current = code;
    setShown(answer);
    if (!quiet) sound(answer);
    clearTimer.current = setTimeout(() => {
      clearTimer.current = null;
      onScreen.current = null;
      setShown(null);
    }, RESULT_SHOW_MS);
  }, [sound]);

  /** An answer the desk already has, shown at once — but never over a scan still on its
   *  way: that is the next person, and their answer is the one they are waiting for. */
  const showNow = useCallback(
    (answer, code = null, quiet = false) => {
      if (inFlight.current !== null) return;
      show(answer, code, quiet);
    },
    [show],
  );

  const send = useCallback(
    async (code) => {
      // The same pass again while it is still alive is the person who was just let in (a
      // member holding the phone up, a scanner reading twice): the server has spent it and
      // would say "Show a fresh pass", so their own answer is shown again instead.
      const now = Date.now();
      for (const [kept, entry] of letIn.current) if (now - entry.at >= SAME_PASS_MS) letIn.current.delete(kept);
      const before = letIn.current.get(code);
      if (before !== undefined) {
        // Not over somebody else's answer: the next person keeps their few seconds. And
        // without its sound: they heard it when they were let in.
        if (onScreen.current === null || onScreen.current === code) showNow(before.shown, code, true);
        return;
      }
      if (inFlight.current === code) return;
      const mine = seq.current + 1;
      seq.current = mine;
      inFlight.current = code;
      // The last person's answer goes the moment the next scan arrives.
      if (clearTimer.current !== null) clearTimeout(clearTimer.current);
      clearTimer.current = null;
      setShown(null);
      setPending(true);
      try {
        const answer = await checkinService.scan(code);
        if (seq.current !== mine) return;
        setStopped(null);
        if (isLetIn(answer)) letIn.current.set(code, { at: Date.now(), shown: deskAnswer(answer) });
        if (names === null || names.gymName !== answer.gymName) {
          const next = { gymName: answer.gymName, deviceName: names?.deviceName ?? '' };
          setNames(next);
          writeDeskNames(storage(), next);
        }
        show(deskAnswer(answer), code);
      } catch (err) {
        if (seq.current !== mine) return;
        const trouble = deskTrouble(err);
        if (trouble.stop) {
          letIn.current.clear();
          setStopped(trouble);
          sound(trouble);
          setNames(null);
          writeDeskNames(storage(), null);
        } else {
          show(trouble, code);
          // A trouble is not an answer about the person: a pass the camera is still looking
          // at is sent again after its wait, not left unanswered until it is taken away.
          if (lastCameraRead.current.code === code) lastCameraRead.current.again = Date.now() + CAMERA_SAME_CODE_MS;
        }
      } finally {
        if (seq.current === mine) {
          setPending(false);
          inFlight.current = null;
        }
      }
    },
    [names, show, showNow, sound],
  );

  const onSubmit = (event) => {
    event.preventDefault();
    const read = typed;
    setTyped('');
    if (tooLongToScan(read)) {
      showNow(NOT_A_SCAN);
      return;
    }
    const code = readyCode(read);
    if (code !== null) void send(code);
  };

  const onCameraCode = useCallback(
    (text) => {
      if (typeof text !== 'string') return;
      const now = Date.now();
      const last = lastCameraRead.current;
      const same = last.code === text && now - last.at < CAMERA_SAME_CODE_MS;
      const again = same && last.again !== null && now >= last.again;
      lastCameraRead.current = { code: text, at: now, again: same && !again ? last.again : null };
      // Still the code the camera has been looking at: it was sent when it first appeared.
      if (same && !again) return;
      if (tooLongToScan(text)) {
        showNow(NOT_A_SCAN);
        return;
      }
      const code = readyCode(text);
      if (code !== null) void send(code);
    },
    [send, showNow],
  );

  // The scanner types into this box, so it always holds the focus.
  // Without scrolling to it: a page taller than the window (the camera open) would move
  // under the mouse between press and release, and the button pressed would never click.
  const keepFocus = () => {
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
  };

  return (
    <DeskShell look={look}>
      <header className="c-desk-top">
        <span className="c-gymicon" aria-hidden="true">
          <Building2 className="w-5 h-5" />
        </span>
        <div className="grow">
          <p className="c-s16 c-w6 c-t1 c-ell">{names?.gymName || 'Check-in'}</p>
          {names?.gymName ? <p className="c-s14 c-t2 c-ell">{names.deviceName ? `Check-in · ${names.deviceName}` : 'Check-in'}</p> : null}
        </div>
        {/* On a phone or a narrow desk the words are kept for screen readers and the buttons show as icons. */}
        <button type="button" className="c-btn c-btn-s" onClick={toggleMuted} title={muted ? 'Turn sound on' : 'Turn sound off'}>
          {muted ? <VolumeX aria-hidden="true" className="w-5 h-5" /> : <Volume2 aria-hidden="true" className="w-5 h-5" />}
          <span className="c-desk-bw">{muted ? 'Turn sound on' : 'Turn sound off'}</span>
        </button>
        <button
          type="button"
          className="c-btn c-btn-s"
          onClick={() => setCamera((on) => !on)}
          aria-pressed={camera}
          title={camera ? 'Close the camera' : 'Use the camera'}
        >
          {/* Its icon changes too, so a phone that shows only the icon still says whether the camera is on. */}
          {camera ? <CameraOff aria-hidden="true" className="w-5 h-5" /> : <Camera aria-hidden="true" className="w-5 h-5" />}
          <span className="c-desk-bw">{camera ? 'Close the camera' : 'Use the camera'}</span>
        </button>
      </header>

      <main className="c-desk-mid">
        <div role="status" aria-live="polite" className="w-full flex flex-col items-center">
          <Answer shown={shown} pending={pending} stopped={stopped} />
        </div>
        {camera ? <DeskCamera onCode={onCameraCode} /> : null}
      </main>

      {/* Held at the bottom of the window: with the camera open the page is taller than
          the window, and a scanner's typing would otherwise scroll down to this box and
          take the answer off the screen. */}
      <form onSubmit={onSubmit} className="sticky bottom-0 c-desk-foot">
        <label htmlFor="desk-scan" className="c-label flex items-center gap-2">
          <ScanLine aria-hidden="true" className="w-4 h-4" />
          Scanner
        </label>
        <input
          id="desk-scan"
          ref={inputRef}
          className="c-input w-full"
          value={typed}
          onChange={(event) => setTyped(event.target.value.slice(0, DESK_READ_MAX + 1))}
          onBlur={keepFocus}
          // A USB scanner types like a keyboard; a tablet's own keyboard stays down.
          inputMode="none"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Scan a pass or key tag"
        />
      </form>
    </DeskShell>
  );
}

export default function CheckinDesk() {
  const location = useLocation();
  const { user, logout, signOutOwed } = useAuth();
  const look = useConsoleLook();
  const setUp = location.pathname === '/check-in/setup';
  // Read once and kept in memory, so a set-up held back by a signed-in browser goes ahead
  // after Sign out without the link being opened again.
  const [token] = useState(() => (setUp && typeof window !== 'undefined' ? tokenFromHash(window.location.hash) : null));

  useEffect(() => {
    // The token leaves the address bar at once, so it is not left on the screen or in the
    // browser's history whatever happens next.
    if (setUp && typeof window !== 'undefined' && window.location.hash !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, [setUp]);

  if (user !== null && user !== undefined) return <SignedIn look={look} user={user} logout={logout} />;
  // Signed out here but not yet on the server: the browser still holds that sign-in, so the desk waits as it does above.
  if (signOutOwed) {
    return (
      <DeskShell look={look}>
        <main className="c-desk-mid">
          <Mark tone="warn" />
          <SignOutOwed />
        </main>
      </DeskShell>
    );
  }
  if (setUp) return <SetUp look={look} token={token} />;
  return <Desk look={look} />;
}
