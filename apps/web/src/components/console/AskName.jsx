import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { nameAsTyped } from '@app/shared';
import { userService } from '../../api/userApi';
import { errorText } from '../../api/orgsApi';
import { useAuth } from '../../context/AuthContext';
import { useConsoleSignOut } from '../../pages/console/consoleSignOut';
import './console.css';

// THE PERSON'S NAME, ASKED ONCE (30a-i; Kd, 2026-12-26): an account made with an email code starts on the front of its email,
// and that stood as the person's name on receipts, in the staff list and in every note of what they did. The console asks
// before it opens, for an owner and for staff, and never again once a name is typed. Changed later in Your account.

export default function AskName({ look }) {
  const { user, updateUser } = useAuth();
  const { signingOut, signOut } = useConsoleSignOut();
  const [typed, setTyped] = useState('');
  const [state, setState] = useState({ busy: false, error: null });
  const save = async (e) => {
    e.preventDefault();
    if (state.busy || typed.trim() === '') return;
    const name = nameAsTyped(typed, user?.email);
    if (name === null) {
      setState({ busy: false, error: 'Type your name, not your email address.' });
      return;
    }
    setState({ busy: true, error: null });
    try {
      const res = await userService.updateProfile({ displayName: name });
      updateUser({ displayName: res.data?.user?.displayName ?? name });
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't save your name. Try again.") });
    }
  };
  return (
    <div className={`c-console t-${look} flex items-center justify-center p-4`}>
      <form className="c-card c-touch-44 flex flex-col gap-4 w-full" style={{ maxWidth: 440, padding: 24 }} aria-label="Your name" onSubmit={(e) => void save(e)}>
        <h1 className="c-h1 m-0">What&apos;s your name?</h1>
        <label className="c-field">
          <span className="c-label">Your name</span>
          <input
            type="text"
            className="c-input"
            autoComplete="name"
            autoFocus
            maxLength={100}
            value={typed}
            disabled={state.busy}
            onChange={(e) => {
              setTyped(e.target.value);
              setState({ busy: false, error: null });
            }}
          />
          <span className="c-hint">Your team sees it, and it is on receipts for the payments you take.</span>
        </label>
        {state.error !== null ? (
          <p className="c-s14 m-0" style={{ color: 'var(--bad)' }} role="alert">
            {state.error}
          </p>
        ) : null}
        <button type="submit" className="c-btn c-btn-p c-btn-w" disabled={state.busy || typed.trim() === ''}>
          {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {state.busy ? 'Saving…' : 'Continue'}
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="c-s14 c-t2 m-0" style={{ overflowWrap: 'anywhere' }}>{`Signed in as ${user?.email ?? 'you'}`}</p>
          <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={signingOut} onClick={signOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </form>
    </div>
  );
}
