import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { JUST_SIGNED_IN, afterSignIn, forgetReturn, noteSignedIn, rememberReturn } from '../../pages/landingRoute';

const Spinner = () => (
  <div
    className="min-h-screen flex items-center justify-center"
    style={{ background: '#0A0908' }}
  >
    <div className="flex flex-col items-center gap-4">
      <div
        className="w-12 h-12 rounded-2xl flex items-center justify-center"
        style={{
          background: 'linear-gradient(135deg, #FF8A1F, #FFB347)',
          boxShadow:  '0 0 30px rgba(255,138,31,0.4)',
          animation:  'pulse 2s ease-in-out infinite',
        }}
      >
        <svg
          width="24" height="24" viewBox="0 0 24 24"
          fill="none" stroke="white"
          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
        >
          <path d="M6 4v16M18 4v16M6 12h12M3 8h3M18 8h3M3 16h3M18 16h3" />
        </svg>
      </div>
      <div
        className="w-6 h-6 border-2 rounded-full animate-spin"
        style={{
          borderColor:    'rgba(255,138,31,0.2)',
          borderTopColor: '#FF8A1F',
        }}
      />
      <p className="text-sm font-medium" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Loading...
      </p>
    </div>
  </div>
);

/** A console page. Signed out, it opens sign-in, and the page is opened again once they sign in (19b-ii). */
export const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) {
    rememberReturn(`${location.pathname}${location.search}`);
    return <Navigate to="/login" replace />;
  }
  // Signed in and arrived: the page kept for sign-in has done its work.
  noteSignedIn();
  forgetReturn();
  return children;
};

// A signed-in person who lands on /login (a bookmark, the back button, an old member address) is sent
// where the sign-in button would send them, never shown the form again.
export const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return children;
  return <Navigate to={afterSignIn()} state={JUST_SIGNED_IN} replace />;
};
