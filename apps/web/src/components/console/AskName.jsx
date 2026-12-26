import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { errorText } from '../../api/orgsApi';
import { useAuth } from '../../context/AuthContext';
import { useConsoleSignOut } from '../../pages/console/consoleSignOut';
import { useOwnName } from '../../pages/console/useOwnName';
import OwnNameField from './OwnNameField';
import './console.css';

// THE PERSON'S NAME, ASKED BEFORE A BUSINESS OPENS (30a-i; Kd, 2026-12-26), of whoever has not typed it in a form: an owner
// or staff member from before the forms asked it, and staff added with no invitation. The front of their email stood as
// their name in the staff list and in every note of what they did. Changed later in Your account.

export default function AskName({ look }) {
  const { user } = useAuth();
  const { signingOut, signOut } = useConsoleSignOut();
  const own = useOwnName();
  const [state, setState] = useState({ busy: false, error: null });
  const save = async (e) => {
    e.preventDefault();
    if (state.busy || own.typed.trim() === '') return;
    if (own.missing !== null) {
      setState({ busy: false, error: own.missing });
      return;
    }
    setState({ busy: true, error: null });
    try {
      await own.save();
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't save your name. Try again.") });
    }
  };
  return (
    <div className={`c-console t-${look} flex items-center justify-center p-4`}>
      <form className="c-card c-touch-44 flex flex-col gap-4 w-full" style={{ maxWidth: 440, padding: 24 }} aria-label="Your name" onSubmit={(e) => void save(e)}>
        <h1 className="c-h1 m-0">What&apos;s your name?</h1>
        <OwnNameField own={own} disabled={state.busy} autoFocus onTyped={() => setState({ busy: false, error: null })} />
        {state.error !== null ? (
          <p className="c-s14 m-0" style={{ color: 'var(--bad)' }} role="alert">
            {state.error}
          </p>
        ) : null}
        <button type="submit" className="c-btn c-btn-p c-btn-w" disabled={state.busy || own.typed.trim() === ''}>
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
