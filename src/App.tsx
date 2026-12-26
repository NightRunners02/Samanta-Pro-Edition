import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { DatabaseSetupView } from './components/DatabaseSetupView';
import { AppShell } from './components/layout/AppShell';
import { AuthPages } from './pages/auth/AuthPages';
import { LandingPage } from './pages/public/LandingPage';
import { getNavItemsForRole } from './config/navigation';

// Student Pages
import { StudentDashboard } from './pages/student/StudentDashboard';
import { TitleSubmissionPage } from './pages/student/TitleSubmissionPage';
import { ThesisGuidancePage } from './pages/student/ThesisGuidancePage';
import { ChapterProgressPage } from './pages/student/ChapterProgressPage';
import { DocumentCenterPage } from './pages/student/DocumentCenterPage';
import { DefenseRegistrationPage } from './pages/student/DefenseRegistrationPage';
import {
  ExamSchedulePage,
  ExamScoresPage,
  GraduationCertificatePage,
  ThesisRevisionsPage,
} from './pages/student/ExamGradSubPages';
import { YudisiumPage } from './pages/student/YudisiumPage';

// Lecturer Pages
import { LecturerDashboard } from './pages/lecturer/LecturerDashboard';
import { SuperviseesPage } from './pages/lecturer/SuperviseesPage';
import { GuidanceManagementPage } from './pages/lecturer/GuidanceManagementPage';
import { ChapterReviewPage } from './pages/lecturer/ChapterReviewPage';
import { ExaminerSchedulePage } from './pages/lecturer/ExaminerSchedulePage';

// Admin Pages
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { StudentManagementPage } from './pages/admin/StudentManagementPage';
import { LecturerManagementPage } from './pages/admin/LecturerManagementPage';
import { AdminManagementPage } from './pages/admin/AdminManagementPage';
import {
  AdminGuidancePage,
  AdminSubmissionsPage,
  DocumentVerificationPage,
  SupervisorAssignmentPage,
} from './pages/admin/AdminOperationsPages';
import {
  AdminDefensePage,
  ExamSchedulingPage,
  ExaminerManagementPage,
} from './pages/admin/ExamSchedulingPage';
import {
  AdminPlagiarismPage,
  GraduationManagementPage,
  ScoreManagementPage,
} from './pages/admin/AssessmentGraduationPages';
import {
  AcademicPeriodPage,
  ProgramManagementPage,
  RequirementsManagementPage,
} from './pages/admin/ConfigurationPages';
import {
  ActivityLogsPage,
  ReportsPage,
  SystemSettingsPage,
} from './pages/admin/ReportsAndAuditPages';

// Shared Pages
import { CertificateVerificationPage } from './pages/shared/CertificateVerificationPage';
import { LecturerQuotaPage } from './pages/shared/LecturerQuotaPage';
import { NotificationsPage } from './pages/shared/NotificationsPage';
import { ProfileSettingsPage } from './pages/shared/ProfileSettingsPage';
import { Loader2 } from 'lucide-react';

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

function TAFlowRouter() {
  const { user, profile, loading, schemaMissing, isPasswordRecovery, refreshSettings } = useAuth();
  const [activePage, setActivePage] = useState<string>('dashboard');
  const [authViewMode, setAuthViewMode] = useState<'landing' | 'login' | 'register'>('landing');
  const [verifyCode, setVerifyCode] = useState<string | null>(() => extractVerificationCodeFromLocation());

  useEffect(() => {
    const onPopState = () => setVerifyCode(extractVerificationCodeFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const role = profile?.role_code || 'student';

  useEffect(() => {
    if (!profile) return;
    const allowed = getNavItemsForRole(profile.role_code);
    const isInternalStudentAlias = profile.role_code === 'student' && activePage === 'plagiarism';
    if (!isInternalStudentAlias && !allowed.some((item) => item.id === activePage)) {
      setActivePage('dashboard');
    }
  }, [profile, activePage]);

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
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
      />
    );
  }

  const renderPage = () => {
    // Role-based route guard
    const allowed = getNavItemsForRole(role);
    const isInternalStudentAlias = role === 'student' && activePage === 'plagiarism';
    const safePage = isInternalStudentAlias || allowed.some((a) => a.id === activePage) ? activePage : 'dashboard';

    switch (safePage) {
      case 'dashboard':
        if (role === 'student') return <StudentDashboard onNavigate={setActivePage} />;
        if (role === 'supervisor' || role === 'examiner')
          return <LecturerDashboard onNavigate={setActivePage} />;
        return <AdminDashboard onNavigate={setActivePage} />;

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
        return <YudisiumPage initialTab="plagiarism" onNavigate={setActivePage} />;
      case 'yudisium':
        return <YudisiumPage onNavigate={setActivePage} />;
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
        return <LecturerQuotaPage category="supervisor" />;
      case 'quota-examiners':
        return <LecturerQuotaPage category="examiner" />;
      case 'notifications':
        return <NotificationsPage onNavigate={setActivePage} />;
      case 'profile':
        return <ProfileSettingsPage />;
      default:
        return <StudentDashboard onNavigate={setActivePage} />;
    }
  };

  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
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
