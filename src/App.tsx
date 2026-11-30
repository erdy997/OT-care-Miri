import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '@/i18n';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { AppDataProvider } from '@/hooks/useAppData';
import { ToastProvider } from '@/hooks/useToast';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AppLayout } from '@/components/layout/AppLayout';
import { Spinner } from '@/components/ui';
import LoginPage from '@/pages/LoginPage';
import { ConfigMissingPage, NotAuthorisedPage } from '@/pages/StatusPages';
import DashboardPage from '@/pages/DashboardPage';

const AppointmentsPage = lazy(() => import('@/pages/AppointmentsPage'));
const AppointmentDetailPage = lazy(() => import('@/pages/AppointmentDetailPage'));
const CalendarPage = lazy(() => import('@/pages/CalendarPage'));
const PatientsPage = lazy(() => import('@/pages/PatientsPage'));
const PatientProfilePage = lazy(() => import('@/pages/PatientProfilePage'));
const AttendancePage = lazy(() => import('@/pages/AttendancePage'));
const DisciplinesPage = lazy(() => import('@/pages/DisciplinesPage').then((m) => ({ default: m.DisciplinesPage })));
const DisciplineDetailPage = lazy(() => import('@/pages/DisciplinesPage').then((m) => ({ default: m.DisciplineDetailPage })));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

function Gate() {
  const { status } = useAuth();
  if (status === 'loading') return <Spinner label="Loading OT CARE…" />;
  if (status === 'signed_out') return <LoginPage />;
  if (status === 'unauthorised') return <NotAuthorisedPage />;
  return (
    <AppDataProvider>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="appointments" element={<AppointmentsPage />} />
            <Route path="appointments/:id" element={<AppointmentDetailPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="patients" element={<PatientsPage />} />
            <Route path="patients/:id" element={<PatientProfilePage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="disciplines" element={<DisciplinesPage />} />
            <Route path="disciplines/:code" element={<DisciplineDetailPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </AppDataProvider>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        {isSupabaseConfigured ? (
          <AuthProvider>
            {/* HashRouter works on GitHub Pages without server-side rewrites. */}
            <HashRouter>
              <Gate />
            </HashRouter>
          </AuthProvider>
        ) : (
          <ConfigMissingPage />
        )}
      </ToastProvider>
    </I18nProvider>
  );
}
