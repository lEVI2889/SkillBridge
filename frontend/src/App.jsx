import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, clearStoredAuth, getStoredAuth, setStoredAuth } from './api/client';
import { HomepageNavbar, WorkspaceNavbar } from './components/Navbar';
import { RoleSwitcherModal } from './components/RoleSwitcherModal';
import HomepagePage from './pages/HomepagePage';
import JobsBoardPage from './pages/JobsBoardPage';
import RecruiterJobsPage from './pages/RecruiterJobsPage';
import RecruiterCandidatesPage from './pages/RecruiterCandidatesPage';
import CVManagerPage from './pages/CVManagerPage';
import SkillGapPage from './pages/SkillGapPage';
import SkillDetailPage from './pages/SkillDetailPage';
import ForumPage from './pages/ForumPage';
import InstructorCoursesPage from './pages/courses/InstructorCoursesPage';
import InstructorCourseEditorPage from './pages/courses/InstructorCourseEditorPage';
import InstructorTracksPage from './pages/courses/InstructorTracksPage';
import InstructorCouponsPage from './pages/courses/InstructorCouponsPage';
import InstructorSalesPage from './pages/courses/InstructorSalesPage';
import AdminApprovalsPage from './pages/courses/AdminApprovalsPage';
import AdminReportsPage from './pages/admin/AdminReportsPage';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage';
import CoursesCatalogPage from './pages/courses/CoursesCatalogPage';
import CareerTracksPage from './pages/courses/CareerTracksPage';
import CourseDetailPage from './pages/courses/CourseDetailPage';
import CoursePlayerPage from './pages/courses/CoursePlayerPage';
import MyLearningPage from './pages/courses/MyLearningPage';
import CheckoutPage from './pages/courses/CheckoutPage';
import MockGatewayPage from './pages/courses/MockGatewayPage';
import PaymentResultPage from './pages/courses/PaymentResultPage';
import PaymentsPage from './pages/courses/PaymentsPage';
import PremiumPage from './pages/courses/PremiumPage';
import CourseAssessmentPage from './pages/courses/CourseAssessmentPage';
import InstructorAssessmentPage from './pages/courses/InstructorAssessmentPage';
import CertificateVerifyPage from './pages/courses/CertificateVerifyPage';
import PublicProfilePage from './pages/courses/PublicProfilePage';
import ProfileSettingsPage from './pages/courses/ProfileSettingsPage';
import MentorshipPage from './pages/MentorshipPage';
import MentorSetupPage from './pages/MentorSetupPage';
import TrackDetailPage from './pages/courses/TrackDetailPage';
import OutcomesPage from './pages/instructor/OutcomesPage';
import EarningsPage from './pages/instructor/EarningsPage';
import PayoutsPage from './pages/instructor/PayoutsPage';
import AdminPayoutsPage from './pages/admin/AdminPayoutsPage';
import AdminCouponsPage from './pages/admin/AdminCouponsPage';

function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();

  const [isDark, setIsDark] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [devPersonas, setDevPersonas] = useState([]);
  const [devAuthError, setDevAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const isHome = location.pathname === '/';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    document.body.classList.toggle('reduce-motion', reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    api
      .getDevPersonas()
      .then((res) => setDevPersonas(res.personas || []))
      .catch(() => setDevPersonas([]));
  }, []);

  async function handleSelectPersona(personaId) {
    setSigningIn(true);
    setDevAuthError('');
    try {
      const res = await api.devLogin(personaId);
      setStoredAuth(res.token, res.user);
      setAuth({ token: res.token, user: res.user });
      setIsRoleModalOpen(false);
      if (isHome) {
        if (res.user.role === 'recruiter') {
          navigate('/recruiter/jobs');
        } else if (res.user.role === 'learner') {
          navigate('/cv');
        } else if (res.user.role === 'instructor') {
          navigate('/instructor/courses');
        } else if (res.user.role === 'admin') {
          navigate('/admin/courses/approvals');
        }
      }
      return res.user;
    } catch (err) {
      setDevAuthError(err.message || 'Sign-in failed.');
      throw err;
    } finally {
      setSigningIn(false);
    }
  }

  function handleSignOut() {
    clearStoredAuth();
    setAuth({ token: '', user: null });
    setIsRoleModalOpen(false);
  }

  function handleJumpToSection(sectionId) {
    if (!isHome) {
      navigate('/');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    if (sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body transition-colors duration-theme-switch">
      {isHome ? (
        <HomepageNavbar
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
          reduceMotion={reduceMotion}
          onToggleMotion={() => setReduceMotion((prev) => !prev)}
          authUser={auth.user}
          onOpenRoleModal={() => setIsRoleModalOpen(true)}
          onJumpToSection={handleJumpToSection}
        />
      ) : (
        <WorkspaceNavbar
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
          authUser={auth.user}
          devPersonas={devPersonas}
          onSelectPersona={handleSelectPersona}
          onSignOut={handleSignOut}
        />
      )}

      <Routes>
        <Route
          path="/"
          element={
            <HomepagePage
              auth={auth}
              onOpenRoleModal={() => setIsRoleModalOpen(true)}
              onJumpToSection={handleJumpToSection}
            />
          }
        />
        <Route
          path="/jobs"
          element={
            <JobsBoardPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/recruiter/jobs"
          element={
            <RecruiterJobsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/recruiter/candidates"
          element={
            <RecruiterCandidatesPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/cv"
          element={
            <CVManagerPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="/courses" element={<CoursesCatalogPage auth={auth} />} />
        <Route path="/tracks" element={<CareerTracksPage auth={auth} />} />
        <Route path="/tracks/:id" element={<TrackDetailPage auth={auth} />} />
        <Route path="/courses/:id" element={<CourseDetailPage auth={auth} />} />
        <Route
          path="/courses/:id/learn"
          element={
            <CoursePlayerPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/my-learning"
          element={
            <MyLearningPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/checkout"
          element={
            <CheckoutPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/mock-gateway"
          element={
            <MockGatewayPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/premium"
          element={
            <PremiumPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="/payment/:status" element={<PaymentResultPage auth={auth} />} />
        <Route
          path="/payments"
          element={
            <PaymentsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/instructor/coupons"
          element={
            <InstructorCouponsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/instructor/sales"
          element={
            <InstructorSalesPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="/instructor/outcomes" element={<OutcomesPage auth={auth} />} />
        <Route path="/instructor/earnings" element={<EarningsPage auth={auth} />} />
        <Route path="/instructor/payouts" element={<PayoutsPage auth={auth} />} />
        <Route path="/admin/outcomes" element={<OutcomesPage auth={auth} />} />
        <Route path="/admin/payouts" element={<AdminPayoutsPage auth={auth} />} />
        <Route path="/admin/coupons" element={<AdminCouponsPage auth={auth} />} />
        <Route
          path="/instructor/courses"
          element={
            <InstructorCoursesPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/instructor/courses/new"
          element={
            <InstructorCourseEditorPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/instructor/courses/:id/edit"
          element={
            <InstructorCourseEditorPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/instructor/tracks"
          element={
            <InstructorTracksPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/admin/courses/approvals"
          element={
            <AdminApprovalsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="/admin/reports" element={<AdminReportsPage auth={auth} />} />
        <Route
          path="/admin/payments"
          element={
            <AdminPaymentsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/forum"
          element={
            <ForumPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
              onOpenRoleModal={() => setIsRoleModalOpen(true)}
            />
          }
        />
        <Route
          path="/forum/:threadId"
          element={
            <ForumPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
              onOpenRoleModal={() => setIsRoleModalOpen(true)}
            />
          }
        />
        <Route
          path="/skill-gap"
          element={
            <SkillGapPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/skills/:slug"
          element={
            <SkillDetailPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        {/* Tier A (Member 4): Assessments, Certificates & Public Profiles */}
        <Route path="/courses/:id/assessment" element={<CourseAssessmentPage auth={auth} />} />
        <Route
          path="/instructor/courses/:id/assessment"
          element={<InstructorAssessmentPage auth={auth} />}
        />
        <Route path="/verify" element={<CertificateVerifyPage />} />
        <Route path="/verify/:code" element={<CertificateVerifyPage />} />
        <Route
          path="/profile"
          element={
            <ProfileSettingsPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="/profile/:slug" element={<PublicProfilePage />} />
        {/* Tier B (Member 4): Mentorship & Google Calendar */}
        <Route
          path="/mentorship"
          element={
            <MentorshipPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route
          path="/mentorship/setup"
          element={
            <MentorSetupPage
              auth={auth}
              devPersonas={devPersonas}
              onSelectPersona={handleSelectPersona}
              onSignOut={handleSignOut}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <RoleSwitcherModal
        isOpen={isRoleModalOpen}
        authUser={auth.user}
        devPersonas={devPersonas}
        devAuthError={devAuthError}
        signingIn={signingIn}
        onClose={() => setIsRoleModalOpen(false)}
        onSelectPersona={handleSelectPersona}
        onSignOut={handleSignOut}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}