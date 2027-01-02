import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTransition } from '../context/TransitionContext';
import { Dumbbell, ArrowRight, Loader2, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import { ACCOUNT_BLOCKED, LEGAL_PATHS, SIGN_IN_CODE_RULES, SIGN_IN_ROBOT_WORDS } from '@app/shared';
import { JUST_SIGNED_IN, afterSignIn } from './landingRoute';
import { useRobotCheck } from './useRobotCheck';
import { useConsoleLook } from '../components/console/useConsoleLook';
import { authService } from '../api/authApi';
import { readBlockedNotice } from '../context/blockedNotice';
import { SHARED_TICK_LABEL, SHARED_TICK_LINE, SIGNED_OUT_UNUSED, forgetSignedOutUnused, readSharedTick, readSignedOutUnused, readSignOutOwed, rememberSharedTick } from '../context/sharedComputer';
import SignOutOwed from '../context/SignOutOwed';

// ONE "GET STARTED" SCREEN (Kd, 2026-09-07). Sign-up and sign-in are the same
// act: type your email, type the 6-digit code we send, you are in — a new
// address gets a new account on the spot. There is no password anywhere on
// this screen, and no separate register page.
//
// It opens the console, for a business and its staff (Kd, 2026-12-07): members
// train in the phone app, so the "Train" door that opened member pages here is
// gone. Drawn in the console's third look (V5-d, board `SignIn`).

// Google OAuth on the NEW API (v1 §6.1). A full-page navigation to
// /v1/auth/google — it redirects to Google, and the callback sets the same
// httpOnly cookies as the code sign-in (no token in the URL, none in JS).
const GOOGLE_LOGIN_URL = `${import.meta.env.VITE_API_URL}/v1/auth/google`;
/** Google's way in carries the Shared computer tick to the server, which keeps it with the sign-in. */
const googleLoginUrl = (shared) => (shared ? `${GOOGLE_LOGIN_URL}?sharedComputer=1` : GOOGLE_LOGIN_URL);
// The callback sends failures back to /login?error=… — surfaced below.
const GOOGLE_ERROR_MESSAGES = {
  google_failed: 'Google sign-in failed. Please try again.',
  google_not_configured: 'Google sign-in is currently unavailable.',
  google_busy: 'Google sign-in is busy here just now. Please try again in a minute, or continue with email.',
};

/** The server's message is written for people (it says how many tries are
 *  left, or how long to wait); anything else gets one plain fallback. */
const messageFrom = (err, fallback) => err?.response?.data?.message || fallback;

/** The resend gap in words, from the same number the server enforces, so the
 *  sentence can never say "a minute" while the countdown counts something else. */
const gapWords = (seconds) =>
  seconds === 60 ? 'a minute' : seconds % 60 === 0 ? `${seconds / 60} minutes` : `${seconds} seconds`;

/** What a "too soon" refusal is allowed to claim: that a code was asked for
 *  inside the gap. Not that it is still good — it may have signed somebody in
 *  already. The countdown next to Resend says when asking again is allowed.
 *  The header and the Resend toast are both built from these two pieces. */
const TOO_SOON = {
  when: `less than ${gapWords(SIGN_IN_CODE_RULES.resendAfterSeconds)} ago.`,
  next: 'Type it below if you have it, or press Resend when the countdown ends.',
};
const TOO_SOON_WORDS = `You asked for a code ${TOO_SOON.when} ${TOO_SOON.next}`;

export default function Login() {
  const { sendCode, verifyCode, finishSignOut } = useAuth();
  const navigate = useNavigate();
  const { triggerTransition } = useTransition();
  const [searchParams, setSearchParams] = useSearchParams();

  // KWAZO has blocked this person (14e): their sign-in was ended, or Google's was refused. It stays on the page, unlike the
  // passing word below, until they ask for a code.
  const [blocked, setBlocked] = useState(() => readBlockedNotice());
  const askedWhy = useRef(null);

  // Surface a Google sign-in error passed back by the OAuth callback, once.
  useEffect(() => {
    const error = searchParams.get('error');
    if (!error) return;
    const failed = () => toast.error(GOOGLE_ERROR_MESSAGES[error] ?? 'Sign-in failed. Please try again.');
    const why = searchParams.get('why');
    if (error !== ACCOUNT_BLOCKED || !why) failed();
    else if (askedWhy.current !== why) {
      // Only the server says somebody is blocked, never the address: anybody can write an address.
      askedWhy.current = why;
      authService.googleRefused(why).then(setBlocked, failed);
    }
    setSearchParams({}, { replace: true }); // clear so a refresh won't re-toast
  }, [searchParams, setSearchParams]);

  // SHARED COMPUTER (Kd, 2026-12-04): ticked, KWAZO signs this sign-in out when nobody uses it for 30 minutes.
  // This computer keeps the tick as the last person left it, and Switch person leaves it ticked.
  const [shared, setShared] = useState(() => readSharedTick());
  const chooseShared = (next) => {
    setShared(next);
    // Kept the moment it is pressed: Continue with Google leaves the site at once.
    rememberSharedTick(next);
  };
  // Opened by the shared computer's own sign-out, after 30 minutes nobody used it: said once, on this visit.
  const [signedOutUnused] = useState(() => readSignedOutUnused());
  useEffect(() => {
    forgetSignedOutUnused();
  }, []);

  // Google's sign-in comes back as a new page, where a sign-out still owed would sign this person out: it is finished
  // first. Where it cannot be, the page stays and says so (SignOutOwed). Read at the press: another tab may owe it.
  const [leaving, setLeaving] = useState(false);
  const continueWithGoogle = async () => {
    if (readSignOutOwed()) {
      setLeaving(true);
      const ended = await finishSignOut();
      setLeaving(false);
      if (!ended) return;
    }
    window.location.href = googleLoginUrl(shared);
  };

  // Whether this page is still on the screen when the picture ends. The guard around it (PublicRoute) has taken the
  // person on by then, and going again would open their page a second time, over what they had begun there.
  const stillHere = useRef(false);
  useEffect(() => {
    stillHere.current = true;
    return () => {
      stillHere.current = false;
    };
  }, []);

  // Two steps: the address, then the code.
  const [step,     setStep]     = useState('email');
  const [email,    setEmail]    = useState('');
  const [code,     setCode]     = useState('');
  const [busy,     setBusy]     = useState(false);
  const [problem,  setProblem]  = useState('');
  // When a resend becomes possible — the SERVER's number, never one made up here.
  const [resendAt, setResendAt] = useState(0);
  const [now,      setNow]      = useState(() => Date.now());
  // How the code step was reached: 'sent' (a code went out) or 'too-soon' (the
  // server refused because one was asked for inside the gap). The header reads
  // from this so it never says "we sent" when nothing was.
  const [arrival,  setArrival]  = useState('sent');

  // THE ROBOT CHECK (ROADMAP Stage 4 item 10). A gym's wi-fi puts a whole gym on one
  // internet address, so past that address's first 20 codes an hour the server asks
  // for Cloudflare's check instead of refusing. The box is drawn only once asked for;
  // when it passes, the press that was asked continues by itself.
  const [robotKey,  setRobotKey]  = useState(null);
  const [robotNote, setRobotNote] = useState('');
  const waiting = useRef(null);
  const { boxRef: robotBox, token: heldToken, failed: robotFailed, blocked: robotBlocked, reset: resetRobot } = useRobotCheck(robotKey, {
    action: 'sign_in',
    // Most people pass without a tap; the box shows only for those who must.
    appearance: 'interaction-only',
    onToken: (token) => {
      const press = waiting.current;
      waiting.current = null;
      if (press === 'email') void continueWithEmail(token);
      else if (press === 'resend') void resendCode(token);
    },
  });

  useEffect(() => {
    if (step !== 'code' || resendAt <= now) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step, resendAt, now]);

  const secondsToResend = Math.max(0, Math.ceil((resendAt - now) / 1000));

  // Asks the server for a code. Says which of three things happened: the first
  // two both advance to the code box, and the header says which it was:
  //   'sent'     — a new code is on its way
  //   'too-soon' — the server refused because a code was asked for inside
  //                the gap, and the countdown now shows the server's own
  //                number. That is ALL it means: the earlier code may still be
  //                good, or it may already have signed somebody in (a laptop
  //                sign-in, then the phone inside the gap). The server does not
  //                say which — a "used" flag would tell a stranger the address
  //                has an account (RULINGS 2026-09-07) — so the screen must
  //                only ever claim the wait, never that a live code is waiting.
  //   null       — refused for another reason; the words are on screen
  // `press` says which button asked, so a robot check the server asks for can finish it.
  const requestCode = async (press, robotToken) => {
    const address = email.trim();
    if (!address) {
      setProblem('Please type your email address.');
      return null;
    }
    setBusy(true);
    setProblem('');
    try {
      const res = await sendCode(address, robotToken);
      setResendAt(Date.now() + (res?.resendAfterSeconds ?? 0) * 1000);
      setNow(Date.now());
      setArrival('sent');
      setRobotNote('');
      return 'sent';
    } catch (err) {
      const refusal = err?.response?.data;
      if (refusal?.error === 'robot_check' || refusal?.error === 'robot_failed') {
        setRobotKey(refusal.robotCheckKey);
        setRobotNote(refusal.message);
        // Asked for the first time: the press finishes once the box passes. A failed
        // answer waits for the person to press again, so it can never loop.
        if (refusal.error === 'robot_check') waiting.current = press;
        return null;
      }
      if (refusal?.error === 'code_too_soon') {
        setResendAt(Date.now() + (err.response.data.retryAfterSeconds ?? 0) * 1000);
        setNow(Date.now());
        setArrival('too-soon');
        return 'too-soon';
      }
      setProblem(messageFrom(err, 'We could not send the code. Please try again.'));
      return null;
    } finally {
      // An answer is good for one send, whatever came of it.
      if (robotToken) resetRobot();
      setBusy(false);
    }
  };

  // Sent or too soon, the code box is next. "Too soon" here is usually "Use
  // a different email" then the same address inside the gap, with a good
  // code in the inbox; stranding the person on the address step would make
  // them wait the gap out and spend a code on a resend they never needed.
  // The header says which of the two happened.
  async function continueWithEmail(robotToken) {
    if ((await requestCode('email', robotToken)) !== null) {
      setCode('');
      setStep('code');
    }
  }

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    await continueWithEmail(heldToken ?? undefined);
  };

  const handleResend = () => resendCode(heldToken ?? undefined);

  async function resendCode(robotToken) {
    if (secondsToResend > 0 || busy) return;
    // "New code sent." is said only when one WAS. A second tab on the same
    // address can press Resend after its own countdown while the first tab's
    // code is still inside the gap: the server refuses, the countdown takes
    // the server's number, and the person is told only that — not that the
    // code they have is good, because it may already have signed them in.
    const result = await requestCode('resend', robotToken);
    if (result === 'sent') {
      setCode('');
      toast.success('New code sent.');
    } else if (result === 'too-soon') {
      toast(TOO_SOON_WORDS);
    }
  }

  const robotLine = robotBlocked
    ? SIGN_IN_ROBOT_WORDS.robot_blocked
    : robotFailed
      ? SIGN_IN_ROBOT_WORDS.robot_failed
      : robotNote;

  const handleCodeSubmit = async (e) => {
    e.preventDefault();
    if (code.length !== 6) {
      setProblem('Type the 6 digits from the email.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const res = await verifyCode(email.trim(), code, shared);
      // A proved code for a NEW address made the account on the spot — say so,
      // because nothing else on the way in does.
      if (res.isNewAccount) toast.success('Welcome! Your account is ready.');
      // The console page they were opening, when sign-in was asked for on the way (19b-ii), or the console.
      const dest = afterSignIn();
      triggerTransition(() => {
        // Only where nothing else took them on: the guard does, as soon as they are signed in.
        if (stillHere.current) navigate(dest, { state: JUST_SIGNED_IN });
      });
    } catch (err) {
      setProblem(messageFrom(err, 'That code did not work. Please try again.'));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = () => {
    setStep('email');
    setCode('');
    setProblem('');
  };

  const look = useConsoleLook();

  return (
    <div className={`c-console t-${look} c-door-page`}>
      {/* ── Your email and its code ─────────── */}
      <div className="c-door-side">
        <div className="c-door-col c-stack-m">
          <div className="c-door-brand">
            <span className="c-gymicon" aria-hidden="true">
              <Dumbbell size={18} />
            </span>
            <span className="c-s16 c-w7 c-t1">KWAZO</span>
          </div>

          {signedOutUnused && (
            <p role="status" className="c-s15 c-w6 c-t1 c-door-p" data-testid="signed-out-unused">
              {SIGNED_OUT_UNUSED}
            </p>
          )}

          <SignOutOwed />

          {blocked !== null && step === 'email' && (
            <p role="alert" className="c-s15 c-w6 c-door-p" style={{ color: 'var(--bad)' }} data-testid="account-blocked">
              {blocked}
            </p>
          )}

          <div className="c-stack-xs">
            <h1 className="c-h1">Sign in or create an account</h1>
            <p className="c-sub">Manage your gym, studio or fitness business.</p>
          </div>

          {/* ── Shared computer: for email and Google alike ─────────────────── */}
          <div className="c-stack-xs">
            <label className="flex items-start gap-2.5 c-s15 c-w6 c-t1" data-testid="shared-computer-tick">
              <input
                type="checkbox"
                className="mt-0.5 w-[18px] h-[18px] flex-shrink-0"
                style={{ accentColor: 'var(--accent)' }}
                checked={shared}
                onChange={(event) => chooseShared(event.target.checked)}
                aria-describedby="shared-computer-line"
              />
              {SHARED_TICK_LABEL}
            </label>
            <p id="shared-computer-line" className="c-s14 c-t2 c-door-p pl-7">
              {SHARED_TICK_LINE}
            </p>
          </div>

          {step === 'email' ? (
            /* ── Step 1: the address ─────────────────────────────────────── */
            <form onSubmit={handleEmailSubmit} className="c-stack-s" noValidate>
              <div className="c-field">
                <label htmlFor="get-started-email" className="c-label">
                  Email
                </label>
                <input
                  id="get-started-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setProblem('');
                  }}
                  placeholder="you@example.com"
                  className="c-input"
                  autoComplete="email"
                  autoFocus
                />
              </div>

              {problem && (
                <p role="alert" className="c-err c-door-p">
                  {problem}
                </p>
              )}

              <button type="submit" disabled={busy} className="c-btn c-btn-lg c-btn-p c-door-wide">
                {busy ? (
                  <Loader2 size={18} className="animate-spin" aria-label="Sending the code" />
                ) : (
                  <>
                    <Mail size={18} aria-hidden="true" />
                    Continue with email
                  </>
                )}
              </button>
              <p className="c-hint c-door-p c-door-center">We&apos;ll email you a 6-digit code. No password needed.</p>
            </form>
          ) : (
            /* ── Step 2: the code ────────────────────────────────────────── */
            <form onSubmit={handleCodeSubmit} className="c-stack-s" noValidate>
              <div className="c-stack-xs">
                <h2 className="c-h2">Check your email</h2>
                <p className="c-sub">
                  {arrival === 'sent' ? (
                    <>
                      We sent a 6-digit code to <strong className="c-t1 c-w6">{email.trim()}</strong>.
                    </>
                  ) : secondsToResend > 0 ? (
                    <>
                      You asked for a code for <strong className="c-t1 c-w6">{email.trim()}</strong> {TOO_SOON.when}{' '}
                      {TOO_SOON.next}
                    </>
                  ) : (
                    /* The countdown has run out, so "less than a minute ago" would
                       now be false; the button's last tick re-renders this line. */
                    <>
                      Type the 6-digit code for <strong className="c-t1 c-w6">{email.trim()}</strong>, or press Resend for a new
                      one.
                    </>
                  )}
                </p>
              </div>
              <div className="c-field">
                <label htmlFor="get-started-code" className="c-label">
                  6-digit code
                </label>
                {/* ONE field drawn as six boxes: the phone's own code suggestion, pasting the
                    whole code and deleting all work as in any field. The boxes only show it. */}
                <div className="c-otp">
                  <input
                    id="get-started-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      setProblem('');
                    }}
                    // The caret is never seen, so it stays at the end, on the lit box: a press on any box
                    // types or deletes there, never at a hidden place in the middle. Select all still works.
                    onSelect={(e) => {
                      const f = e.currentTarget;
                      const end = f.value.length;
                      const all = f.selectionStart === 0 && f.selectionEnd === end;
                      if (!all && (f.selectionStart !== end || f.selectionEnd !== end)) f.setSelectionRange(end, end);
                    }}
                    className="c-otp-input"
                    autoComplete="one-time-code"
                    autoFocus
                  />
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      aria-hidden="true"
                      className={`c-otp-cell${i === Math.min(code.length, 5) ? ' c-otp-at' : ''}`}
                    >
                      {code[i] ?? ''}
                    </span>
                  ))}
                </div>
              </div>

              {problem && (
                <p role="alert" className="c-err c-door-p">
                  {problem}
                </p>
              )}

              <button type="submit" disabled={busy} className="c-btn c-btn-lg c-btn-p c-door-wide">
                {busy ? (
                  <Loader2 size={18} className="animate-spin" aria-label="Checking the code" />
                ) : (
                  <>
                    Continue
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="c-door-links">
                <button type="button" onClick={handleResend} disabled={secondsToResend > 0 || busy} className="c-btn c-btn-quiet c-door-link">
                  {secondsToResend > 0 ? `Resend code in ${secondsToResend}s` : 'Resend code'}
                </button>
                <button type="button" onClick={changeEmail} className="c-btn c-btn-quiet c-door-link">
                  Use a different email
                </button>
              </div>
            </form>
          )}

          {/* The robot check: only once the server has asked for it. */}
          {robotKey !== null && (
            <div className="c-stack-xs" data-testid="robot-check">
              <div ref={robotBox} />
              {robotLine && (
                <p role="status" className="c-s14 c-t2 c-door-p">
                  {robotLine}
                </p>
              )}
            </div>
          )}

          <div className="c-door-or">
            <span aria-hidden="true" />
            <span className="c-s14 c-t2">or</span>
            <span aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={() => void continueWithGoogle()}
            disabled={leaving}
            className="c-btn c-btn-lg c-btn-s c-door-wide"
          >
            {/* Google G logo */}
            <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4"/>
              <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/>
              <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
              <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
            </svg>
            Continue with Google
          </button>

          <div className="c-stack-xs c-door-center">
            <p className="c-s14 c-t2 c-door-p">
              By continuing you agree to our{' '}
              <Link to={LEGAL_PATHS.terms} className="c-lk c-door-u">
                Terms
              </Link>
              {' & '}
              <Link to={LEGAL_PATHS.privacy} className="c-lk c-door-u">
                Privacy Policy
              </Link>
            </p>
            <p className="c-s14 c-door-p">
              <Link to={LEGAL_PATHS.washington} className="c-t2 c-door-u">
                Washington Consumer Health Data Privacy Policy
              </Link>
            </p>
          </div>
        </div>
      </div>

      {/* ── The picture, on a computer ─────────────── */}
      <div className="c-door-pic">
        <img src="/images/exercises/lifting.jpg" alt="Training" />
        <div className="c-door-pic-box c-stack-xs">
          <span className="c-eyebrow">For gyms and studios</span>
          <p className="c-h2">Members, classes, the front desk and money, in one place.</p>
        </div>
      </div>
    </div>
  );
}
