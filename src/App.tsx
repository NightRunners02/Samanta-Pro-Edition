import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { DatabaseSetupView } from './components/DatabaseSetupView';
import { AppShell } from './components/layout/AppShell';
import { AuthPages } from './pages/auth/AuthPages';
import { LandingPage } from './pages/public/LandingPage';
import { getNavItemsForRole, getPageIdFromPath, getPathForPageId } from './config/navigation';

// Student Pages
import { StudentDashboard } from './pages/student/dashboard/StudentDashboard';
import { TitleSubmissionPage } from './pages/student/title-submission/TitleSubmissionPage';
import { ThesisGuidancePage } from './pages/student/guidance/ThesisGuidancePage';
import { ChapterProgressPage } from './pages/student/chapters/ChapterProgressPage';
import { DocumentCenterPage } from './pages/student/documents/DocumentCenterPage';
import { DefenseRegistrationPage } from './pages/student/defense/DefenseRegistrationPage';
import { ExamSchedulePage } from './pages/student/exam-schedule/ExamSchedulePage';
import { ExamScoresPage } from './pages/student/exam-scores/ExamScoresPage';
import { ThesisRevisionsPage } from './pages/student/thesis-revisions/ThesisRevisionsPage';
import { YudisiumPage } from './pages/student/yudisium/YudisiumPage';
import { GraduationCertificatePage } from './pages/student/graduation-certificate/GraduationCertificatePage';

// Lecturer Pages
import { LecturerDashboard } from './pages/lecturer/dashboard/LecturerDashboard';
import { SuperviseesPage } from './pages/lecturer/supervisees/SuperviseesPage';
import { GuidanceManagementPage } from './pages/lecturer/guidance-management/GuidanceManagementPage';
import { ChapterReviewPage } from './pages/lecturer/chapter-review/ChapterReviewPage';
import { ExaminerSchedulePage } from './pages/lecturer/examiner-schedule/ExaminerSchedulePage';

// Admin Pages
import { AdminDashboard } from './pages/admin/dashboard/AdminDashboard';
import { StudentManagementPage } from './pages/admin/students/StudentManagementPage';
import { LecturerManagementPage } from './pages/admin/lecturers/LecturerManagementPage';
import { AdminManagementPage } from './pages/admin/admins/AdminManagementPage';
import { AdminSubmissionsPage } from './pages/admin/submissions/AdminSubmissionsPage';
import { SupervisorAssignmentPage } from './pages/admin/supervisors/SupervisorAssignmentPage';
import { AdminGuidancePage } from './pages/admin/admin-guidance/AdminGuidancePage';
import { DocumentVerificationPage } from './pages/admin/document-verification/DocumentVerificationPage';
import { AdminDefensePage } from './pages/admin/admin-defense/AdminDefensePage';
import { ExamSchedulingPage } from './pages/admin/exam-scheduling/ExamSchedulingPage';
import { ExaminerManagementPage } from './pages/admin/examiners/ExaminerManagementPage';
import { ScoreManagementPage } from './pages/admin/scores/ScoreManagementPage';
import { AdminPlagiarismPage } from './pages/admin/admin-plagiarism/AdminPlagiarismPage';
import { GraduationManagementPage } from './pages/admin/admin-yudisium/GraduationManagementPage';
import { AcademicPeriodPage } from './pages/admin/academic-periods/AcademicPeriodPage';
import { ProgramManagementPage } from './pages/admin/programs/ProgramManagementPage';
import { RequirementsManagementPage } from './pages/admin/requirements/RequirementsManagementPage';
import { ReportsPage } from './pages/admin/reports/ReportsPage';
import { ActivityLogsPage } from './pages/admin/activity-logs/ActivityLogsPage';
import { SystemSettingsPage } from './pages/admin/system-settings/SystemSettingsPage';

// Shared Pages
import { CertificateVerificationPage } from './pages/shared/verification/CertificateVerificationPage';
import { SupervisorQuotaPage } from './pages/shared/quota-supervisors/SupervisorQuotaPage';
import { ExaminerQuotaPage } from './pages/shared/quota-examiners/ExaminerQuotaPage';
import { NotificationsPage } from './pages/shared/notifications/NotificationsPage';
import { ProfileSettingsPage } from './pages/shared/profile/ProfileSettingsPage';

function extractVerificationCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const queryCode =
    params.get('verify_doc') || params.get('verify_cert') || params.get('verify');
  if (queryCode && queryCode.trim()) {
    return queryCode.trim();
  }
  const match = window.location.pathname.match(
    /^\/(?:verify|verify-document|verify-certificate)\/([^/?#]+)/i
  );
  if (match?.[1]) {
    return decodeURIComponent(match[1]);
  }
  return null;
}

function extractAuthViewFromLocation(): 'landing' | 'login' | 'register' {
  if (typeof window === 'undefined') return 'landing';
  const normalized = window.location.pathname.trim().replace(/\/+$/, '').toLowerCase();
  if (normalized === '/login') return 'login';
  if (normalized === '/register') return 'register';
  return 'landing';
}

function hasPendingAuthCallbackParams(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return (
    hash.includes('access_token=') ||
    hash.includes('refresh_token=') ||
    hash.includes('type=recovery') ||
    search.includes('code=')
  );
}

function TAFlowRouter() {
  const { user, profile, loading, schemaMissing, isPasswordRecovery, refreshSettings } = useAuth();
  const [activePage, setActivePage] = useState<string>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    return getPageIdFromPath(window.location.pathname) || 'dashboard';
  });
  const [authViewMode, setAuthViewMode] = useState<'landing' | 'login' | 'register'>(() =>
    extractAuthViewFromLocation()
  );
  const [verifyCode, setVerifyCode] = useState<string | null>(() => extractVerificationCodeFromLocation());

  const navigateTo = useCallback((pageId: string) => {
    setActivePage(pageId);
    if (typeof window !== 'undefined') {
      const nextPath = getPathForPageId(pageId);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ pageId }, '', nextPath);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setVerifyCode(extractVerificationCodeFromLocation());
      setAuthViewMode(extractAuthViewFromLocation());
      const resolvedPage = getPageIdFromPath(window.location.pathname);
      if (resolvedPage) {
        setActivePage(resolvedPage);
      } else {
        setActivePage('dashboard');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const role = profile?.role_code || 'student';

  useEffect(() => {
    if (!user || !profile || isPasswordRecovery || verifyCode) return;

    const allowed = getNavItemsForRole(profile.role_code);
    const isInternalStudentAlias = profile.role_code === 'student' && activePage === 'plagiarism';
    const safePage =
      isInternalStudentAlias || allowed.some((item) => item.id === activePage)
        ? activePage
        : 'dashboard';

    if (activePage !== safePage) {
      setActivePage(safePage);
    }

    if (typeof window !== 'undefined' && !hasPendingAuthCallbackParams()) {
      const expectedPath = getPathForPageId(safePage);
      const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
      if (currentPath !== expectedPath) {
        window.history.replaceState({ pageId: safePage }, '', expectedPath);
      }
    }
  }, [user, profile, isPasswordRecovery, verifyCode, activePage]);

  if (schemaMissing) {
    return <DatabaseSetupView onRetry={refreshSettings} />;
  }

  if (verifyCode) {
    return (
      <CertificateVerificationPage
        initialCode={verifyCode}
        onExit={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('verify_doc');
          url.searchParams.delete('verify_cert');
          url.searchParams.delete('verify');
          if (/^\/(?:verify|verify-document|verify-certificate)/i.test(url.pathname)) {
            url.pathname = '/';
          }
          window.history.replaceState({}, '', url.toString());
          setVerifyCode(null);
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-blue-700 dark:text-cyan-400" />
        <p className="text-xs font-medium">Memuat sesi Samanta – TAFlow...</p>
      </div>
    );
  }

  if (!user || isPasswordRecovery) {
    if (!isPasswordRecovery && authViewMode === 'landing') {
      return (
        <LandingPage
          onOpenAuth={(mode = 'login') => {
            setAuthViewMode(mode);
            if (typeof window !== 'undefined') {
              const targetPath = mode === 'register' ? '/register' : '/login';
              if (window.location.pathname !== targetPath) {
                window.history.pushState({ auth: mode }, '', targetPath);
              }
            }
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      );
    }
    return (
      <AuthPages
        initialView={authViewMode === 'register' ? 'register' : 'login'}
        onBackToLanding={() => {
          setAuthViewMode('landing');
          if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.pushState({ auth: 'landing' }, '', '/');
          }
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
      />
    );
  }

  const renderPage = () => {
    // Role-based route guard
    const allowed = getNavItemsForRole(role);
    const isInternalStudentAlias = role === 'student' && activePage === 'plagiarism';
    const safePage =
      isInternalStudentAlias || allowed.some((a) => a.id === activePage) ? activePage : 'dashboard';

    switch (safePage) {
      case 'dashboard':
        if (role === 'student') return <StudentDashboard onNavigate={navigateTo} />;
        if (role === 'supervisor' || role === 'examiner')
          return <LecturerDashboard onNavigate={navigateTo} />;
        return <AdminDashboard onNavigate={navigateTo} />;

      // Student
      case 'title-submission':
        return <TitleSubmissionPage />;
      case 'guidance':
        return <ThesisGuidancePage />;
      case 'chapters':
        return <ChapterProgressPage />;
      case 'documents':
        return <DocumentCenterPage />;
      case 'defense':
        return <DefenseRegistrationPage />;
      case 'exam-schedule':
        return <ExamSchedulePage />;
      case 'exam-scores':
        return <ExamScoresPage />;
      case 'thesis-revisions':
        return <ThesisRevisionsPage />;
      case 'plagiarism':
        return <YudisiumPage initialTab="plagiarism" onNavigate={navigateTo} />;
      case 'yudisium':
        return <YudisiumPage onNavigate={navigateTo} />;
      case 'graduation-certificate':
        return <GraduationCertificatePage />;

      // Lecturer
      case 'supervisees':
        return <SuperviseesPage />;
      case 'guidance-management':
        return <GuidanceManagementPage />;
      case 'chapter-review':
        return <ChapterReviewPage />;
      case 'examiner-schedule':
        return <ExaminerSchedulePage />;

      // Admin
      case 'students':
        return <StudentManagementPage />;
      case 'lecturers':
        return <LecturerManagementPage />;
      case 'admins':
        return <AdminManagementPage />;
      case 'submissions':
        return <AdminSubmissionsPage />;
      case 'supervisors':
        return <SupervisorAssignmentPage />;
      case 'admin-guidance':
        return <AdminGuidancePage />;
      case 'document-verification':
        return <DocumentVerificationPage />;
      case 'admin-defense':
        return <AdminDefensePage />;
      case 'exam-scheduling':
        return <ExamSchedulingPage />;
      case 'examiners':
        return <ExaminerManagementPage />;
      case 'scores':
        return <ScoreManagementPage />;
      case 'admin-plagiarism':
        return <AdminPlagiarismPage />;
      case 'admin-yudisium':
        return <GraduationManagementPage />;
      case 'academic-periods':
        return <AcademicPeriodPage />;
      case 'programs':
        return <ProgramManagementPage />;
      case 'requirements':
        return <RequirementsManagementPage />;
      case 'reports':
        return <ReportsPage />;
      case 'activity-logs':
        return <ActivityLogsPage />;
      case 'system-settings':
        return <SystemSettingsPage />;

      // Shared
      case 'quota-supervisors':
        return <SupervisorQuotaPage />;
      case 'quota-examiners':
        return <ExaminerQuotaPage />;
      case 'notifications':
        return <NotificationsPage onNavigate={navigateTo} />;
      case 'profile':
        return <ProfileSettingsPage />;
      default:
        return <StudentDashboard onNavigate={navigateTo} />;
    }
  };

  return (
    <AppShell activePage={activePage} onNavigate={navigateTo}>
      {renderPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <TAFlowRouter />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
