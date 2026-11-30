import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  ClipboardList,
  FileText,
  Languages,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAuth } from '@/hooks/useAuth';
import { signOut } from '@/services/auth';
import { Button, Field, Input, Modal, Spinner, ErrorBox } from '@/components/ui';
import { friendlyError } from '@/utils/errors';
import { DemoBanner } from '@/components/DemoBanner';

export function AppLayout() {
  const { t, lang, setLang } = useI18n();
  const { email } = useAuth();
  const { actingStaff, setActingStaff, staff, loading, error, refresh } = useAppData();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);

  const nav = [
    { to: '/', label: t('Dashboard', 'Papan Pemuka'), icon: LayoutDashboard, end: true },
    { to: '/appointments', label: t('Appointments', 'Temujanji'), icon: ClipboardList },
    { to: '/calendar', label: t('Calendar', 'Kalendar'), icon: CalendarDays },
    { to: '/patients', label: t('Patients', 'Pesakit'), icon: Users },
    { to: '/attendance', label: t('Attendance', 'Kehadiran'), icon: UserCheck },
    { to: '/disciplines', label: t('Disciplines', 'Disiplin'), icon: Layers },
    { to: '/reports', label: t('Reports', 'Laporan'), icon: FileText },
    { to: '/settings', label: t('Settings', 'Tetapan'), icon: Settings },
  ];

  const sidebar = (
    <nav className="flex h-full flex-col bg-navy-900 text-navy-100">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="rounded-lg bg-teal-500/20 p-2">
          <Activity className="h-6 w-6 text-teal-300" />
        </div>
        <div>
          <p className="text-base font-bold tracking-wide text-white">OT CARE</p>
          <p className="text-xs text-navy-200">Hospital Miri</p>
        </div>
      </div>
      <ul className="flex-1 space-y-0.5 px-3">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive ? 'bg-teal-600 text-white' : 'text-navy-100 hover:bg-navy-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="border-t border-navy-800 px-5 py-4 text-xs text-navy-300">
        <p className="font-medium text-navy-200">{t('Pre-production system', 'Sistem pra-pengeluaran')}</p>
        <p>{t('Pending approval by Hospital Miri ICT.', 'Menunggu kelulusan ICT Hospital Miri.')}</p>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="fixed inset-y-0 w-64">{sidebar}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
          <button className="absolute left-[16.5rem] top-4 rounded bg-white/10 p-1 text-white" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <DemoBanner />
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6">
          <button className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy-900">OT CARE – Hospital Miri</p>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              {t('Occupational Therapy Appointment, Attendance & Management System', 'Sistem Pengurusan Temujanji & Kehadiran Terapi Carakerja')}
            </p>
          </div>
          <button
            onClick={() => setStaffOpen(true)}
            className="hidden max-w-[14rem] truncate rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 sm:block"
            title={t('Change acting staff name', 'Tukar nama staf bertugas')}
          >
            <span className="text-slate-400">{t('Staff:', 'Staf:')}</span> {actingStaff || t('not set', 'belum ditetapkan')}
          </button>
          <button
            onClick={() => setLang(lang === 'en' ? 'ms' : 'en')}
            className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            aria-label="Switch language"
          >
            <Languages className="h-3.5 w-3.5" />
            {lang === 'en' ? 'BM' : 'EN'}
          </button>
          <button
            onClick={() => void signOut()}
            className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title={email ?? ''}
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">{t('Log out', 'Log keluar')}</span>
          </button>
        </header>
        <main className="flex-1 px-4 py-5 sm:px-6">
          {error ? (
            <ErrorBox message={friendlyError(error, t)} onRetry={() => void refresh()} retryLabel={t('Try again', 'Cuba lagi')} />
          ) : loading ? (
            <Spinner label={t('Loading…', 'Memuatkan…')} />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
      <StaffModal
        open={staffOpen || (!loading && !error && !actingStaff)}
        current={actingStaff}
        names={staff.map((s) => s.staff_name)}
        onSave={(n) => {
          setActingStaff(n);
          setStaffOpen(false);
        }}
        onClose={() => actingStaff && setStaffOpen(false)}
      />
    </div>
  );
}

function StaffModal({ open, current, names, onSave, onClose }: { open: boolean; current: string; names: string[]; onSave: (n: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(current);
  const [err, setErr] = useState('');
  const save = () => {
    if (name.trim().length < 2) {
      setErr(t('Enter your name.', 'Masukkan nama anda.'));
      return;
    }
    onSave(name.trim());
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Who is using OT CARE?', 'Siapa yang menggunakan OT CARE?')}
      size="sm"
      footer={<Button onClick={save}>{t('Continue', 'Teruskan')}</Button>}
    >
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">
          {t(
            'The unit shares one login. Your name is recorded on every change you make (audit trail). It is remembered on this device only.',
            'Unit berkongsi satu log masuk. Nama anda direkod pada setiap perubahan (jejak audit). Ia disimpan pada peranti ini sahaja.',
          )}
        </p>
        <Field label={t('Your name', 'Nama anda')} required error={err} htmlFor="acting-staff">
          <Input
            id="acting-staff"
            list="acting-staff-list"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            autoFocus
          />
          <datalist id="acting-staff-list">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        {names.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {names.map((n) => (
              <button key={n} onClick={() => setName(n)} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50">
                {n}
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
