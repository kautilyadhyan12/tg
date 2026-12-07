import { afterSignIn } from './landingRoute';

// Pure routing decision for the Google OAuth landing, kept apart so every branch is unit-testable
// without a DOM. Returning null means the session is still being restored: stay on the spinner.
// Signed in, it goes where every other step of signing in goes (`afterSignIn`): the console page
// the person was opening, or the console's front page.
export function googleSuccessRoute(user, loading, store, now) {
  if (loading) return null;
  // Reaching /success without a session means the cookie restore failed.
  if (!user) return '/login?error=google_failed';
  return afterSignIn(store, now);
}
