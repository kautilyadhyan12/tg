import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster }     from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { TransitionProvider } from './context/TransitionContext';
import { ProtectedRoute, PublicRoute } from './components/common/ProtectedRoute';

// Pages
import Login           from './pages/Login';
import GoogleAuthSuccess from './pages/GoogleAuthSuccess';
import RestoreAccount  from './pages/RestoreAccount';
import UndoEmailChange from './pages/UndoEmailChange';
import OwnerAlert from './pages/OwnerAlert';
import SignInAlert from './pages/SignInAlert';
import InvitationLink  from './pages/InvitationLink';
import StaffInvitationLink from './pages/StaffInvitationLink';
import GymPublicPage   from './pages/GymPublicPage';
import LegalPage       from './pages/LegalPage';
import DeleteAccountPage from './pages/DeleteAccountPage';
import { LEGAL_PATHS } from '@app/shared';
import InvitePage       from './pages/InvitePage';
import AgreementSignPage from './pages/AgreementSignPage';
import CheckinDesk     from './pages/checkin/CheckinDesk';

// Gym console — its own route group (Part 3 §3.1: `/console/:orgSlug/...`, and
// v1 §4's separate `apps/dashboard` folded into `apps/web` as a route group —
// one deploy, shared auth). It uses ConsoleLayout, which works on a phone too.
import ConsoleLayout   from './components/console/ConsoleLayout';
import ConsoleHome     from './pages/console/ConsoleHome';
import NewGym          from './pages/console/NewGym';
import ConsoleOverview from './pages/console/Overview';
import ConsoleMembers  from './pages/console/Members';
import ConsoleMemberships from './pages/console/Memberships';
import ConsoleMembersReview from './pages/console/MembersReview';
import ConsoleMembersDuplicates from './pages/console/MembersDuplicates';
import ConsoleMembersSentMessages from './pages/console/MembersSentMessages';
import ConsoleAttendance from './pages/console/Attendance';
import ConsoleGymPage from './pages/console/GymPageEditor';
import ConsoleClasses  from './pages/console/Classes';
import ConsolePersonalTraining from './pages/console/PersonalTraining';
import ConsoleLeads    from './pages/console/Leads';
import ConsoleLeaderboard from './pages/console/Leaderboard';
import ConsoleUpdates  from './pages/console/Updates';
import ConsoleEvents   from './pages/console/Events';
import ConsoleChallenges from './pages/console/Challenges';
import ConsoleMealPlans from './pages/console/MealPlans';
import ConsoleRunPlans from './pages/console/RunPlans';
import ConsoleReports  from './pages/console/Reports';
import ConsoleStaffHours from './pages/console/StaffHours';
import ConsoleAtRisk   from './pages/console/AtRisk';
import ConsoleFailedPayments from './pages/console/FailedPayments';
import ConsolePaymentsOverview from './pages/console/PaymentsOverview';
import ConsoleSell     from './pages/console/Sell';
import ConsoleSettings from './pages/console/Settings';
import SquareReturn from './pages/console/SquareReturn';
import ConsoleMore     from './pages/console/More';
import ConsoleAccount  from './pages/console/Account';
import FrameGuard from './components/common/FrameGuard';
// Kd's own admin page (ROADMAP Stage 2 item 14a-i): only his account; the server says "not found" to anybody else.
// Loaded only when /admin is opened: its addresses are not in the bundle every visitor gets.
const Admin = lazy(() => import('./pages/admin/Admin'));

// The second look's building blocks on one page (V1-b): a development build only, so a
// production build has neither the page nor its address.
const ConsoleKit = import.meta.env.DEV ? lazy(() => import('./dev/ConsoleKit')) : null;

/** Every address the site answers. Exported for the routes test, which draws it in a memory router. */
export function AppRoutes() {
  return (
          <Routes>
            {/* ── Public routes ─────────────────────────────────────────── */}
            {/* ONE "Get started" screen (Kd 2026-09-07): email code or Google,
                sign-up and sign-in together. There is no password sign-in (Kd,
                2026-12-04): the old addresses still open the one door. */}
            <Route path="/login" element={
              <PublicRoute><Login /></PublicRoute>
            } />
            <Route path="/register" element={<Navigate to="/login" replace />} />
            <Route path="/forgot-password" element={<Navigate to="/login" replace />} />
            {/* The deletion email's undo link (Part 4 §5.2). Bare route: the
                account is deleted, so there is no session to gate on. */}
            <Route path="/restore-account" element={<RestoreAccount />} />
            {/* The note to an old email address's Undo this change (item 19's security pass, H1). Bare
                route, the token after "#": whoever holds the old inbox has no session here. */}
            <Route path="/undo-email-change" element={<UndoEmailChange />} />
            {/* An owner alert email's button (owner alerts): bare route, the token after "#"; whoever opens it
                may be signed in or not, and the page needs neither. */}
            <Route path="/owner-alert" element={<OwnerAlert />} />
            <Route path="/sign-in-alert" element={<SignInAlert />} />
            {/* Google OAuth landing. Bare route (NOT PublicRoute): the callback
                set the session cookies, so this page reads the restored session
                and goes on to the console itself (web-repoint Google half). */}
            <Route path="/auth/google/success" element={<GoogleAuthSuccess />} />

            {/* The invitation email's link (Part 3 §10.2): it says to join in the
                phone app; the invitation hangs on the address, never on this link. */}
            <Route path="/join/:slug" element={<InvitationLink />} />
            {/* A staff invitation email's link (Part 3 §10.3): sign in, and the console's front page has it. */}
            <Route path="/staff-invitation" element={<StaffInvitationLink />} />
            {/* KWAZO's Privacy Policy, Terms of Use and Washington's page (21b-i), and the Business Terms and Data Processing Agreement (15a): public, no sign-in. */}
            <Route path={LEGAL_PATHS.privacy} element={<LegalPage which="privacy" />} />
            <Route path={LEGAL_PATHS.terms} element={<LegalPage which="terms" />} />
            <Route path={LEGAL_PATHS.washington} element={<LegalPage which="washington" />} />
            <Route path={LEGAL_PATHS.businessTerms} element={<LegalPage which="businessTerms" />} />
            <Route path={LEGAL_PATHS.dataAgreement} element={<LegalPage which="dataAgreement" />} />
            {/* Google Play's web page to ask for an account's deletion (21b-ii): no sign-in. */}
            <Route path={LEGAL_PATHS.deleteAccount} element={<DeleteAccountPage />} />
            {/* A gym's own page and its enquiry form (20c-iv-a): public, no sign-in. */}
            <Route path="/gyms/:slug" element={<GymPublicPage />} />
            {/* A member's invite link (20e-ii-a): public, for every business. */}
            <Route path="/invite/:code" element={<InvitePage />} />
            {/* The emailed link to sign a membership agreement (18u-ii-b): public, the token after "#". */}
            <Route path="/sign-agreement" element={<AgreementSignPage />} />
            {/* THE FRONT DESK (16b-i): a device the owner set up in Settings, no sign-in.
                `/check-in/setup` takes the one-time link; `/check-in` is the desk. */}
            <Route path="/check-in/setup" element={<CheckinDesk />} />
            <Route path="/check-in" element={<CheckinDesk />} />
            {/* ── Gym console ───────────────────────────────────────────── */}
            {/* `/console/new` is declared BEFORE `/console/:orgSlug` so "new"
                is read as the create screen and not as a gym slug. */}
            <Route path="/console" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleHome /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/new" element={
              <ProtectedRoute>
                <ConsoleLayout><NewGym /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleOverview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/members" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMembers /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Who an import found a problem with (5b-v-d-iv): the sign's View list opens it. */}
            <Route path="/console/:orgSlug/members/review" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMembersReview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Possible duplicates (5b-iv-a): the sign's Review opens it. */}
            <Route path="/console/:orgSlug/members/duplicates" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMembersDuplicates /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* The messages a gym sent to groups (20f-ii): Members' Sent messages opens it. */}
            <Route path="/console/:orgSlug/members/sent-messages" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMembersSentMessages /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* WHAT THE GYM SELLS (Part 3 §13.1; ROADMAP 23c-i): a page of its own. The nav
                draws it for `memberships.manage`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/memberships" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMemberships /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* WHO CAME IN — Kd's ruling 2026-09-01 (:28107): its own section,
                not a panel inside Settings. The nav draws the tab only for
                somebody holding `attendance.read`, and this route is reachable
                by typing the address either way — the server is the enforcement
                (R3.3) and the screen prints its refusal. */}
            {/* A GYM'S LEADS (20c-i): people interested in joining. The nav draws the tab
                for `members.confirm`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/leads" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleLeads /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE BUSINESS'S OWN PAGE (Q3): set up and changed on the page itself. The nav draws the tab
                for `members.confirm`; only the owner changes it, and the server is the enforcement. */}
            <Route path="/console/:orgSlug/page" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleGymPage /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/attendance" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleAttendance /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S TIMETABLE (Part 3 §13.3, ROADMAP 17b-i) — a section of
                its own, on the same ruling Attendance is: Settings is where a
                gym CONFIGURES itself, a section is where it WORKS. The nav draws
                the tab only for somebody holding `schedule.manage`; the address
                is reachable either way, and the server is the enforcement. */}
            <Route path="/console/:orgSlug/classes" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleClasses /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* PERSONAL TRAINING (Part 3 §13.5, ROADMAP 17e-i): every member of staff has
                the page, for their own hours and sessions; the server decides whose
                they may see. */}
            <Route path="/console/:orgSlug/personal-training" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsolePersonalTraining /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* HOURS AND PAY (32a-i). The owner reads everybody's hours, anybody else their own; the
                server is the enforcement. */}
            <Route path="/console/:orgSlug/hours" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleStaffHours /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE LEADERBOARD FOR STAFF (19a-iii). The nav draws it for `leaderboard.manage`;
                the server is the enforcement. */}
            <Route path="/console/:orgSlug/leaderboard" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleLeaderboard /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S UPDATES FOR STAFF (19b-i). The nav draws it for `posts.manage`;
                the server is the enforcement. */}
            <Route path="/console/:orgSlug/updates" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleUpdates /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S EVENTS FOR STAFF (19c-i): `posts.manage`'s too. */}
            <Route path="/console/:orgSlug/events" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleEvents /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S MEAL PLANS FOR ITS MEMBERS (24a-i): `plans.manage`'s. The list and one plan. */}
            <Route path="/console/:orgSlug/plans" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMealPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/plans/:planId" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMealPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S RUN PLANS (24c), on the same page: a static address, so it wins over `plans/:planId`. */}
            <Route path="/console/:orgSlug/plans/runs" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleRunPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/plans/runs/:planId" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleRunPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S CHALLENGES FOR STAFF (19d-i): `leaderboard.manage`'s. */}
            <Route path="/console/:orgSlug/challenges" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleChallenges /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S REPORTS (21a-i). The nav draws it for `reports.read`; the server is
                the enforcement. */}
            <Route path="/console/:orgSlug/reports" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleReports /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* AT RISK (20d-i): who has stopped coming. The nav draws it for `members.read`; the
                server is the enforcement. */}
            <Route path="/console/:orgSlug/at-risk" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleAtRisk /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* PAYMENTS OVERVIEW (V1-f): a line to every payment page and setting. The nav draws it for
                whoever may open one of them; each route it reads is the enforcement. */}
            <Route path="/console/:orgSlug/payments" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsolePaymentsOverview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* FAILED PAYMENTS (18d-iii-ii-b): card payments declined and still owed. The nav draws
                it for `members.read` with `billing.members`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/failed-payments" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleFailedPayments /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* SELL (18b-i): the desk's register. The nav draws it for `billing.members` or
                `memberships.manage`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/sell" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleSell /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/settings" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleSettings /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Where Square sends a gym's owner back after Allow or Deny (18d-i). Outside
                /console/:orgSlug: Square's return address is one address for every gym, and
                the gym comes from the press the server kept. */}
            <Route path="/connect/square" element={
              <ProtectedRoute>
                <ConsoleLayout><SquareReturn /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* MORE, the phone's fifth tab (spec Part 3 §17.5): the pages that are not tabs,
                your organisations, Sign out. */}
            <Route path="/console/:orgSlug/more" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleMore /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* YOUR ACCOUNT (19b-ii): Delete account, for the person who manages the gym. */}
            <Route path="/console/:orgSlug/account" element={
              <ProtectedRoute>
                <ConsoleLayout><ConsoleAccount /></ConsoleLayout>
              </ProtectedRoute>
            } />

            {/* KD'S ADMIN PAGE (14a-i): its own door, never a gym's. It signs in by itself (a fresh
                code, then his password), so no gym or member gate stands in front of it. */}
            <Route path="/admin" element={<Suspense fallback={null}><Admin /></Suspense>} />
            {ConsoleKit !== null ? (
              <Route path="/console-kit" element={<Suspense fallback={null}><ConsoleKit /></Suspense>} />
            ) : null}

            {/* ── Fallback: an old member address too (the member pages are the phone app's
                since Kd, 2026-12-07), and a signed-in person goes on from sign-in to the console. */}
            <Route path="/"  element={<Navigate to="/login" replace />} />
            <Route path="*"  element={<Navigate to="/login" replace />} />
          </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <FrameGuard>
      <AuthProvider>
        <TransitionProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: '#1e1e2e',
                color:      '#fff',
                border:     '1px solid rgba(255,255,255,0.1)',
              },
              success: { iconTheme: { primary: '#6366f1', secondary: '#fff' } },
            }}
          />
          <AppRoutes />
        </TransitionProvider>
      </AuthProvider>
      </FrameGuard>
    </BrowserRouter>
  );
}