import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus, Search, Users } from 'lucide-react';
import type { AppointmentFilters, AppointmentStatus, AppointmentType, AttendanceStatus } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { Button, Card, EmptyState, ErrorBox, Input, Select, Spinner } from '@/components/ui';
import { AppointmentStatusBadge, AttendanceBadge, DisciplineBadge, TypeBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { AppointmentFormModal } from '@/components/appointments/AppointmentForm';
import { listAppointments } from '@/services/appointments';
import { friendlyError } from '@/utils/errors';
import { endOfMonth, formatDateShort, formatTime12, startOfMonth, todayKuching, dayName } from '@/utils/time';
import { APPOINTMENT_STATUS_LABELS, ATTENDANCE_LABELS, disciplineName } from '@/utils/labels';
import { maskIC } from '@/utils/patients';

export default function AppointmentsPage() {
  const { t, lang } = useI18n();
  const { disciplines } = useAppData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = todayKuching();
  const [newOpen, setNewOpen] = useState(params.get('new') === '1');

  const filters: AppointmentFilters = {
    from: params.get('from') ?? startOfMonth(today),
    to: params.get('to') ?? endOfMonth(today),
    disciplineId: params.get('discipline') ?? undefined,
    type: (params.get('type') as AppointmentType) ?? undefined,
    therapist: params.get('therapist') ?? undefined,
    attendance: (params.get('attendance') as AttendanceStatus) ?? undefined,
    status: (params.get('status') as AppointmentStatus) ?? undefined,
  };
  const [search, setSearch] = useState('');
  const key = JSON.stringify(filters);
  const { data, loading, error, reload } = useAsync(() => listAppointments(filters), [key]);

  const setFilter = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    p.delete('new');
    setParams(p, { replace: true });
  };

  const rows = useMemo(() => {
    if (!data) return [];
    const s = search.trim().toLowerCase();
    if (!s) return data;
    return data.filter(
      (a) =>
        a.appointment_code.toLowerCase().includes(s) ||
        (a.title ?? '').toLowerCase().includes(s) ||
        a.therapist_name.toLowerCase().includes(s) ||
        a.members.some((m) => m.patient.full_name.toLowerCase().includes(s) || (m.patient.hospital_rn ?? '').toLowerCase().includes(s) || m.patient.ic_number.includes(s)),
    );
  }, [data, search]);

  return (
    <div>
      <PageHeader
        title={t('Appointments', 'Temujanji')}
        subtitle={t('Individual and group appointments, organised by date and time.', 'Temujanji individu dan berkumpulan, mengikut tarikh dan masa.')}
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
            {t('New appointment', 'Temujanji baharu')}
          </Button>
        }
      />

      <Card className="mb-4" bodyClass="p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input className="pl-8" placeholder={t('Search patient, code, therapist…', 'Cari pesakit, kod, jurupulih…')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
          </div>
          <Input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} aria-label={t('From date', 'Dari tarikh')} />
          <Input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} aria-label={t('To date', 'Hingga tarikh')} />
          <Select value={filters.disciplineId ?? ''} onChange={(e) => setFilter('discipline', e.target.value)} aria-label={t('Discipline', 'Disiplin')}>
            <option value="">{t('All disciplines', 'Semua disiplin')}</option>
            {disciplines.map((d) => (
              <option key={d.id} value={d.id}>
                {disciplineName(d, lang)}
              </option>
            ))}
          </Select>
          <Select value={filters.type ?? ''} onChange={(e) => setFilter('type', e.target.value)} aria-label={t('Type', 'Jenis')}>
            <option value="">{t('All types', 'Semua jenis')}</option>
            <option value="individual">{t('Individual', 'Individu')}</option>
            <option value="group">{t('Group', 'Berkumpulan')}</option>
          </Select>
          <Select value={filters.attendance ?? ''} onChange={(e) => setFilter('attendance', e.target.value)} aria-label={t('Attendance', 'Kehadiran')}>
            <option value="">{t('Any attendance', 'Semua kehadiran')}</option>
            {Object.entries(ATTENDANCE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v[lang]}
              </option>
            ))}
          </Select>
          <Select value={filters.status ?? ''} onChange={(e) => setFilter('status', e.target.value)} aria-label={t('Status', 'Status')}>
            <option value="">{t('Any status', 'Semua status')}</option>
            {Object.entries(APPOINTMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v[lang]}
              </option>
            ))}
          </Select>
          <Input
            className="sm:col-span-2"
            placeholder={t('Therapist name', 'Nama jurupulih')}
            defaultValue={filters.therapist ?? ''}
            onBlur={(e) => setFilter('therapist', e.target.value.trim())}
            onKeyDown={(e) => e.key === 'Enter' && setFilter('therapist', (e.target as HTMLInputElement).value.trim())}
            aria-label={t('Therapist', 'Jurupulih')}
          />
        </div>
      </Card>

      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading && !data ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList className="h-10 w-10" />}
            title={t('No appointments found', 'Tiada temujanji dijumpai')}
            action={
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
                {t('New appointment', 'Temujanji baharu')}
              </Button>
            }
          >
            {t('Try a wider date range or clear the filters.', 'Cuba julat tarikh yang lebih luas atau kosongkan penapis.')}
          </EmptyState>
        </Card>
      ) : (
        <Card bodyClass="p-0">
          <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
            {rows.length} {t('appointments', 'temujanji')}
          </p>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">{t('Date & time', 'Tarikh & masa')}</th>
                  <th className="th">{t('Discipline', 'Disiplin')}</th>
                  <th className="th">{t('Type', 'Jenis')}</th>
                  <th className="th">{t('Patients & attendance', 'Pesakit & kehadiran')}</th>
                  <th className="th">{t('Therapist', 'Jurupulih')}</th>
                  <th className="th">{t('Status', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <tr key={a.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/appointments/${a.id}`)}>
                    <td className="td whitespace-nowrap">
                      <Link to={`/appointments/${a.id}`} className="font-medium text-navy-900 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {formatDateShort(a.appointment_date)}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {dayName(a.appointment_date, lang, true)} · {formatTime12(a.start_time)}–{formatTime12(a.end_time)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">{a.appointment_code}</p>
                    </td>
                    <td className="td">
                      <DisciplineBadge discipline={a.discipline} />
                      {a.title && <p className="mt-1 text-xs text-slate-500">{a.title}</p>}
                    </td>
                    <td className="td">
                      <TypeBadge type={a.appointment_type} />
                    </td>
                    <td className="td">
                      <ul className="space-y-0.5">
                        {a.members.map((m) => (
                          <li key={m.id} className="flex items-center gap-2">
                            <span className="truncate">{m.patient.full_name}</span>
                            <AttendanceBadge status={m.attendance?.status} />
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="td">{a.therapist_name}</td>
                    <td className="td">
                      <AppointmentStatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile cards */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {rows.map((a) => (
              <li key={a.id}>
                <Link to={`/appointments/${a.id}`} className="block px-4 py-3 hover:bg-slate-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-navy-900">
                      {formatDateShort(a.appointment_date)} · {formatTime12(a.start_time)}
                    </span>
                    <AppointmentStatusBadge status={a.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <DisciplineBadge discipline={a.discipline} />
                    <TypeBadge type={a.appointment_type} />
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                    <Users className="h-3 w-3" /> {a.members.map((m) => `${m.patient.full_name} (${maskIC(m.patient.ic_number).slice(-4)})`).join(', ')}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AppointmentFormModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        defaults={{ disciplineId: filters.disciplineId }}
        onSaved={(id) => {
          setNewOpen(false);
          navigate(`/appointments/${id}`);
        }}
      />
    </div>
  );
}
