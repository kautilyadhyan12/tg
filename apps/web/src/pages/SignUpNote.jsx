// "Before you start" (RULINGS 2026-09-07 and 2026-09-14; ROADMAP 4d and Stage 5 14e-i): the date of birth, the
// fitness notice and "I agree to the Terms of Use and the Privacy Policy", the first screen after sign-in, the same
// as the phone's. `ProtectedRoute` draws it IN PLACE of whatever a signed-in person asked for, setup or the member
// pages, through either door; the console's routes opt out. Nothing is kept until the person says the date is right:
// the date and every tick go to the server together, so nothing is kept before the server knows the age. Somebody
// under the app's age is turned away there: the account is gone, and this browser shows only the sorry for a day.
// No line names the app's age before a date is given (Google Play's neutral age screen).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, LogOut } from 'lucide-react';
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  DISCLAIMER_WORDINGS,
  LEGAL_PATHS,
  MONTH_NAMES,
  PRIVACY_VERSION,
  START_WORDS,
  TERMS_VERSION,
  dateBoxOrder,
  dateOfBirthText,
  startResponseSchema,
  typedDateOfBirth,
  under18On,
} from '@app/shared';
import authApi from '../api/authApi';
import { APP_VERSION } from '../api/healthApi';
import { errorText } from '../api/orgsApi';
import { useAuth } from '../context/AuthContext';
import { keepTurnedAway } from './turnedAway';

const NOTE_WORDS = DISCLAIMER_WORDINGS.sign_up[CURRENT_DISCLAIMER_VERSION.sign_up];

/** Today on this computer's own calendar, 'YYYY-MM-DD'. */
function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function browserTag() {
  return typeof navigator !== 'undefined' && navigator.language ? navigator.language : null;
}

function TickRow({ ticked, onToggle, label, children }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={ticked}
      aria-label={label}
      onClick={onToggle}
      className="flex items-center gap-3 text-left w-full"
    >
      <span
        aria-hidden="true"
        className={`w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 border-2 transition-all
                   ${ticked ? 'bg-primary-500 border-primary-500' : 'border-white/25'}`}
      >
        {ticked && <Check className="w-3 h-3 text-white" />}
      </span>
      <span className={`text-sm ${ticked ? 'text-white' : 'text-gray-300'}`}>{children ?? label}</span>
    </button>
  );
}

const boxStyle = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.10)', color: 'rgba(255,255,255,0.95)' };

export default function SignUpNote() {
  const navigate = useNavigate();
  const { logout, updateUser } = useAuth();
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [noteTicked, setNoteTicked] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [parentAgreed, setParentAgreed] = useState(false);
  const [parentAsked, setParentAsked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const monthNumber = month === '' ? null : Number(month);
  const dateOfBirth = typedDateOfBirth(day, monthNumber, year);
  const filled = day.trim() !== '' && monthNumber !== null && year.trim().length === 4;
  const notADate = filled && (dateOfBirth === null || dateOfBirth > localToday());
  const minor = parentAsked || (dateOfBirth !== null && under18On(dateOfBirth, localToday()));
  const ready = dateOfBirth !== null && !notADate && noteTicked && agreed && (!minor || parentAgreed);

  // The one way past this screen without giving it all: it ends the session, so the gate is untouched.
  const handleSignOut = async () => {
    setSigningOut(true);
    await logout();
    navigate('/login');
  };

  const send = async () => {
    if (dateOfBirth === null) return;
    setBusy(true);
    setProblem('');
    try {
      const res = await authApi.post('/v1/users/me/start', {
        dateOfBirth,
        timeZone: browserZone(),
        locale: browserTag(),
        agreed: {
          note: CURRENT_DISCLAIMER_VERSION.sign_up,
          terms: TERMS_VERSION,
          privacy: PRIVACY_VERSION,
          ...(minor ? { parent: CURRENT_PARENT_VERSION } : {}),
        },
        appVersion: APP_VERSION,
      });
      const answer = startResponseSchema.parse(res.data);
      if (answer.result === 'started') {
        updateUser({ signUpDisclaimerAgreed: true });
        return;
      }
      // Turned away: the account is already gone. This browser shows only the sorry for a day.
      keepTurnedAway();
      await logout();
      navigate('/login');
    } catch (err) {
      if (err?.response?.data?.error === 'parent_needed') setParentAsked(true);
      setProblem(errorText(err, "Couldn't save that just now. Please try again."));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const boxes = {
    day: (
      <input
        key="day"
        aria-label={START_WORDS.day}
        placeholder={START_WORDS.day}
        inputMode="numeric"
        maxLength={2}
        value={day}
        onChange={(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))}
        className="h-11 w-20 rounded-xl px-3 text-sm"
        style={boxStyle}
      />
    ),
    month: (
      <select
        key="month"
        aria-label={START_WORDS.month}
        value={month}
        onChange={(e) => setMonth(e.target.value)}
        className="h-11 flex-1 rounded-xl px-3 text-sm"
        style={{ ...boxStyle, color: month === '' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.95)' }}
      >
        <option value="">{START_WORDS.month}</option>
        {MONTH_NAMES.map((name, i) => (
          <option key={name} value={String(i + 1)}>{name}</option>
        ))}
      </select>
    ),
    year: (
      <input
        key="year"
        aria-label={START_WORDS.year}
        placeholder={START_WORDS.year}
        inputMode="numeric"
        maxLength={4}
        value={year}
        onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="h-11 w-24 rounded-xl px-3 text-sm"
        style={boxStyle}
      />
    ),
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 relative" style={{ background: '#0A0908' }}>
      <div
        className="absolute pointer-events-none"
        style={{
          top: '20%',
          left: '10%',
          width: 400,
          height: 400,
          background: 'radial-gradient(ellipse, rgba(255,138,31,0.06) 0%, transparent 70%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md relative z-10"
      >
        <h1 className="text-4xl font-bold tracking-tighter mb-6" style={{ color: 'rgba(255,255,255,0.95)' }}>
          {START_WORDS.heading}
        </h1>

        <div className="card-glass mb-3">
          <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'rgba(255,255,255,0.55)' }}>
            {START_WORDS.dateLabel}
          </p>
          <div className="flex gap-2">{dateBoxOrder(browserTag()).map((which) => boxes[which])}</div>
          {notADate && <p role="alert" className="text-sm mt-2" style={{ color: '#f87171' }}>{START_WORDS.notADate}</p>}
        </div>

        <div className="card-glass space-y-3">
          <p className="text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.85)' }}>{NOTE_WORDS}</p>
          <TickRow ticked={noteTicked} onToggle={() => setNoteTicked((v) => !v)} label={START_WORDS.noteTick} />
          <TickRow
            ticked={agreed}
            onToggle={() => setAgreed((v) => !v)}
            label={`${START_WORDS.agreeBefore}${START_WORDS.terms}${START_WORDS.agreeMiddle}${START_WORDS.privacy}`}
          >
            {START_WORDS.agreeBefore}
            <a href={LEGAL_PATHS.terms} target="_blank" rel="noreferrer" className="text-primary-400" onClick={(e) => e.stopPropagation()}>
              {START_WORDS.terms}
            </a>
            {START_WORDS.agreeMiddle}
            <a href={LEGAL_PATHS.privacy} target="_blank" rel="noreferrer" className="text-primary-400" onClick={(e) => e.stopPropagation()}>
              {START_WORDS.privacy}
            </a>
          </TickRow>
          {minor && (
            <div className="rounded-xl p-3 space-y-1" style={{ background: 'rgba(255,138,31,0.10)', border: '1px solid rgba(255,138,31,0.28)' }}>
              <p className="text-sm font-semibold text-white">{START_WORDS.parentTitle}</p>
              <p className="text-sm" style={{ color: 'rgba(255,255,255,0.75)' }}>{START_WORDS.parentText}</p>
              <TickRow ticked={parentAgreed} onToggle={() => setParentAgreed((v) => !v)} label={START_WORDS.parentTick} />
            </div>
          )}
          {!ready && <p className="text-sm" style={{ color: 'rgba(255,255,255,0.55)' }}>{START_WORDS.stillToDo}</p>}
        </div>

        {problem !== '' && <p role="alert" className="text-sm mt-3" style={{ color: '#f87171' }}>{problem}</p>}

        {confirming ? (
          <div role="dialog" aria-label={START_WORDS.confirmTitle} className="card-glass mt-4 space-y-3">
            <p className="text-lg font-bold text-white">{START_WORDS.confirmTitle}</p>
            <p className="text-xl font-bold text-white">{dateOfBirth === null ? '' : dateOfBirthText(dateOfBirth)}</p>
            <p className="text-sm" style={{ color: 'rgba(255,255,255,0.62)' }}>{START_WORDS.confirmNote}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void send()} disabled={busy} className="btn-primary flex-1">
                {busy ? 'Saving…' : START_WORDS.confirmYes}
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="btn-secondary flex-1">
                {START_WORDS.confirmChange}
              </button>
            </div>
          </div>
        ) : (
          <motion.button
            type="button"
            onClick={() => { setProblem(''); setConfirming(true); }}
            disabled={!ready || signingOut}
            whileHover={ready ? { scale: 1.01 } : undefined}
            whileTap={ready ? { scale: 0.99 } : undefined}
            className="w-full py-3.5 mt-6 rounded-2xl font-semibold text-sm text-white flex items-center justify-center gap-2 transition-all duration-200 disabled:cursor-not-allowed"
            style={{
              background: ready ? 'linear-gradient(135deg, #FF8A1F, #FFB347)' : 'rgba(255,138,31,0.25)',
              boxShadow: ready ? '0 4px 20px rgba(255,138,31,0.35)' : 'none',
              color: ready ? '#fff' : 'rgba(255,255,255,0.55)',
            }}
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </motion.button>
        )}

        <div className="flex justify-center mt-5">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut || busy}
            className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-200 transition-colors disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
