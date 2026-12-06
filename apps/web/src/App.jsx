import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster }     from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { TransitionProvider } from './context/TransitionContext';
import { RunProvider } from './context/RunContext';
import RunMiniBar from './components/running/RunMiniBar';
import { ProtectedRoute, PublicRoute } from './components/common/ProtectedRoute';
import AppLayout from './components/common/AppLayout';

// Pages
import Login           from './pages/Login';
import GoogleAuthSuccess from './pages/GoogleAuthSuccess';
import RestoreAccount  from './pages/RestoreAccount';
import UndoEmailChange from './pages/UndoEmailChange';
import OwnerAlert from './pages/OwnerAlert';
import SignInAlert from './pages/SignInAlert';
import Onboarding      from './pages/Onboarding';
import Dashboard       from './pages/Dashboard';
import ExerciseLibrary from './pages/ExerciseLibrary';
import WorkoutBuilder  from './pages/WorkoutBuilder';
import PreWorkout      from './pages/PreWorkout';
import ActiveWorkout   from './pages/ActiveWorkout';
import PostWorkout     from './pages/PostWorkout';
import Progress        from './pages/Progress';
import Nutrition       from './pages/Nutrition';
import Achievements    from './pages/Achievements';
import Settings        from './pages/Settings';
import InvitationLink  from './pages/InvitationLink';
import StaffInvitationLink from './pages/StaffInvitationLink';
import GymPublicPage   from './pages/GymPublicPage';
import LegalPage       from './pages/LegalPage';
import DeleteAccountPage from './pages/DeleteAccountPage';
import { LEGAL_PATHS } from '@app/shared';
import InvitePage       from './pages/InvitePage';
import AgreementSignPage from './pages/AgreementSignPage';
import Invitations     from './pages/Invitations';
import MyGyms          from './pages/MyGyms';
import Running         from './pages/Running';
import RunPlanner      from './pages/RunPlanner';
import ActiveRun       from './pages/ActiveRun';
import RunSummary      from './pages/RunSummary';
import CheckinDesk     from './pages/checkin/CheckinDesk';

// Gym console — its own route group (Part 3 §3.1: `/console/:orgSlug/...`, and
// v1 §4's separate `apps/dashboard` folded into `apps/web` as a route group —
// one deploy, shared auth). It uses ConsoleLayout, NOT AppLayout: the console
// is the surface that has to work on a phone, and AppLayout has no breakpoint.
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

          <RunProvider>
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
                and routes to onboarding/dashboard itself (web-repoint Google half). */}
            <Route path="/auth/google/success" element={<GoogleAuthSuccess />} />

            {/* ── Onboarding ────────────────────────────────────────────── */}
            <Route path="/onboarding" element={
              <ProtectedRoute requireOnboarding={false}><Onboarding /></ProtectedRoute>
            } />

            {/* ── Workout flow (fullscreen) ─────────────────────────────── */}
            <Route path="/workout/pre" element={
              <ProtectedRoute><PreWorkout /></ProtectedRoute>
            } />
            <Route path="/workout/active" element={
              <ProtectedRoute><ActiveWorkout /></ProtectedRoute>
            } />

            {/* ── Protected routes with sidebar ────────────────────────── */}
            <Route path="/dashboard" element={
              <ProtectedRoute>
                <AppLayout><Dashboard /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/exercises" element={
              <ProtectedRoute>
                <AppLayout><ExerciseLibrary /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/workout/builder" element={
              <ProtectedRoute>
                <AppLayout><WorkoutBuilder /></AppLayout>
              </ProtectedRoute>
            } />
            {/* :workoutId is the CLIENT-generated workout id (the sync key), not
                the old backend's session id — repointed 2026-08-06 with the
                summary itself. The param NAME matters: `useParams` keys by it. */}
            <Route path="/workout/summary/:workoutId" element={
              <ProtectedRoute>
                <AppLayout><PostWorkout /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/progress" element={
              <ProtectedRoute>
                <AppLayout><Progress /></AppLayout>
              </ProtectedRoute>
            } />
            {/* The AI coach was deleted (Kd, 2026-10-15); an old link lands on the Dashboard. */}
            <Route path="/coach" element={<Navigate to="/dashboard" replace />} />
            <Route path="/nutrition" element={
              <ProtectedRoute>
                <AppLayout><Nutrition /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/achievements" element={
              <ProtectedRoute>
                <AppLayout><Achievements /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/settings" element={
              <ProtectedRoute>
                <AppLayout><Settings /></AppLayout>
              </ProtectedRoute>
            } />
            {/* MY GYMS — Kd's ruling of 2026-09-02: the section appears in the
                member's own left nav once a gym has APPROVED them, and holds
                the gym-member features (opening times today, attendance).
                A MEMBER SCREEN, not a way into the console: `/console` is
                behind the other door and the 2026-08-19 crossing ruling
                (:11616) is untouched — see the note in `Sidebar.jsx`.
                Reachable by address for anyone signed in, which is why the
                screen has its own "you're not in a gym yet" state rather than
                relying on the nav item being hidden (R3.3's habit: hiding is
                never the enforcement, and here the server refuses the reads). */}
            <Route path="/my-gyms" element={
              <ProtectedRoute>
                <AppLayout><MyGyms /></AppLayout>
              </ProtectedRoute>
            } />
            {/* The address an old gym poster points at. Join codes are switched
                off (ROADMAP 3c; spec Part 3 §10.6), so it opens the invitations
                page: an invitation to the person's email is the way in now. */}
            <Route path="/org/join" element={<Navigate to="/invitations" replace />} />
            {/* The invitation email's link (Part 3 §10.2). Until the phone app
                exists it opens sign-in; the invitation itself hangs on the
                address, never on this link. */}
            <Route path="/join/:slug" element={<InvitationLink />} />
            {/* A staff invitation email's link (Part 3 §10.3): sign in through the Manage door. */}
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
            <Route path="/invitations" element={
              <ProtectedRoute requireInvitations={false}>
                <AppLayout><Invitations /></AppLayout>
              </ProtectedRoute>
            } />

            {/* ── Running ───────────────────────────────────────────────── */}
            <Route path="/running" element={
              <ProtectedRoute>
                <AppLayout><Running /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/running/plan" element={
              <ProtectedRoute>
                <AppLayout><RunPlanner /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/running/summary/:sessionId" element={
              <ProtectedRoute>
                <AppLayout><RunSummary /></AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/running/active" element={
              <ProtectedRoute><ActiveRun /></ProtectedRoute>
            } />

            {/* ── Gym console ───────────────────────────────────────────── */}
            {/* `/console/new` is declared BEFORE `/console/:orgSlug` so "new"
                is read as the create screen and not as a gym slug.
                Every console route opts OUT of the onboarding requirement (Kd
                amendment, 2026-08-19): the questionnaire collects fitness data
                the console never uses, so a gym owner reaches their business
                screens without it and meets the wizard only on crossing into
                the member app — which ProtectedRoute's default still walls.
                The same for the sign-up note (Kd, 2026-09-14): it is the
                training side's, so the console skips it too and a person
                who runs an organisation meets it on coming to train. And for
                "You're invited", which is a member joining a gym. */}
            <Route path="/console" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleHome /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/new" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><NewGym /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleOverview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/members" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMembers /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Who an import found a problem with (5b-v-d-iv): the sign's See who opens it. */}
            <Route path="/console/:orgSlug/members/review" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMembersReview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Possible duplicates (5b-iv-a): the sign's Review opens it. */}
            <Route path="/console/:orgSlug/members/duplicates" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMembersDuplicates /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* The messages a gym sent to groups (20f-ii): Members' Sent messages opens it. */}
            <Route path="/console/:orgSlug/members/sent-messages" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMembersSentMessages /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* WHAT THE GYM SELLS (Part 3 §13.1; ROADMAP 23c-i): a page of its own. The nav
                draws it for `memberships.manage`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/memberships" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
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
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleLeads /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/attendance" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleAttendance /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S TIMETABLE (Part 3 §13.3, ROADMAP 17b-i) — a section of
                its own, on the same ruling Attendance is: Settings is where a
                gym CONFIGURES itself, a section is where it WORKS. The nav draws
                the tab only for somebody holding `schedule.manage`; the address
                is reachable either way, and the server is the enforcement. */}
            <Route path="/console/:orgSlug/classes" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleClasses /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* PERSONAL TRAINING (Part 3 §13.5, ROADMAP 17e-i): every member of staff has
                the page, for their own hours and sessions; the server decides whose
                they may see. */}
            <Route path="/console/:orgSlug/personal-training" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsolePersonalTraining /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE LEADERBOARD FOR STAFF (19a-iii). The nav draws it for `leaderboard.manage`;
                the server is the enforcement. */}
            <Route path="/console/:orgSlug/leaderboard" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleLeaderboard /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S UPDATES FOR STAFF (19b-i). The nav draws it for `posts.manage`;
                the server is the enforcement. */}
            <Route path="/console/:orgSlug/updates" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleUpdates /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S EVENTS FOR STAFF (19c-i): `posts.manage`'s too. */}
            <Route path="/console/:orgSlug/events" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleEvents /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S MEAL PLANS FOR ITS MEMBERS (24a-i): `plans.manage`'s. The list and one plan. */}
            <Route path="/console/:orgSlug/plans" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMealPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/plans/:planId" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMealPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S RUN PLANS (24c), on the same page: a static address, so it wins over `plans/:planId`. */}
            <Route path="/console/:orgSlug/plans/runs" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleRunPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/plans/runs/:planId" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleRunPlans /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S CHALLENGES FOR STAFF (19d-i): `leaderboard.manage`'s. */}
            <Route path="/console/:orgSlug/challenges" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleChallenges /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* THE GYM'S REPORTS (21a-i). The nav draws it for `reports.read`; the server is
                the enforcement. */}
            <Route path="/console/:orgSlug/reports" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleReports /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* AT RISK (20d-i): who has stopped coming. The nav draws it for `members.read`; the
                server is the enforcement. */}
            <Route path="/console/:orgSlug/at-risk" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleAtRisk /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* PAYMENTS OVERVIEW (V1-f): a line to every payment page and setting. The nav draws it for
                whoever may open one of them; each route it reads is the enforcement. */}
            <Route path="/console/:orgSlug/payments" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsolePaymentsOverview /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* FAILED PAYMENTS (18d-iii-ii-b): card payments declined and still owed. The nav draws
                it for `members.read` with `billing.members`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/failed-payments" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleFailedPayments /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* SELL (18b-i): the desk's register. The nav draws it for `billing.members` or
                `memberships.manage`; the server is the enforcement. */}
            <Route path="/console/:orgSlug/sell" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleSell /></ConsoleLayout>
              </ProtectedRoute>
            } />
            <Route path="/console/:orgSlug/settings" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleSettings /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* Where Square sends a gym's owner back after Allow or Deny (18d-i). Outside
                /console/:orgSlug: Square's return address is one address for every gym, and
                the gym comes from the press the server kept. */}
            <Route path="/connect/square" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><SquareReturn /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* MORE, the phone's fifth tab (spec Part 3 §17.5): the pages that are not tabs,
                your organisations, Sign out. */}
            <Route path="/console/:orgSlug/more" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleMore /></ConsoleLayout>
              </ProtectedRoute>
            } />
            {/* YOUR ACCOUNT (19b-ii): Delete account, for the person who manages the gym. */}
            <Route path="/console/:orgSlug/account" element={
              <ProtectedRoute requireOnboarding={false} requireSignUpNote={false} requireInvitations={false}>
                <ConsoleLayout><ConsoleAccount /></ConsoleLayout>
              </ProtectedRoute>
            } />

            {/* KD'S ADMIN PAGE (14a-i): its own door, never a gym's. It signs in by itself (a fresh
                code, then his password), so no gym or member gate stands in front of it. */}
            <Route path="/admin" element={<Suspense fallback={null}><Admin /></Suspense>} />
            {ConsoleKit !== null ? (
              <Route path="/console-kit" element={<Suspense fallback={null}><ConsoleKit /></Suspense>} />
            ) : null}

            {/* ── Fallback ──────────────────────────────────────────────── */}
            <Route path="/"  element={<Navigate to="/login" replace />} />
            <Route path="*"  element={<Navigate to="/login" replace />} />
          </Routes>
          <RunMiniBar />
          </RunProvider>
        </TransitionProvider>
      </AuthProvider>
      </FrameGuard>
    </BrowserRouter>
  );
}