import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, FileSpreadsheet, FileText, Plus } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { Button, Card, EmptyState, ErrorBox, Input, Spinner, StatCard } from '@/components/ui';
import { AppointmentStatusBadge, AttendanceBadge, DisciplineIcon, TypeBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { AppointmentFormModal } from '@/components/appointments/AppointmentForm';
import { isCountedAppointment, listAppointmentStatRows, listAppointments } from '@/services/appointments';
import { listAttendanceDetail } from '@/services/attendance';
import { listPatients } from '@/services/patients';
import { friendlyError } from '@/utils/errors';
import { formatRate } from '@/utils/attendance';
import { disciplineStats } from '@/utils/stats';
import { addDays, endOfMonth, formatDateShort, formatMonthYear, formatTime12, startOfMonth, todayKuching } from '@/utils/time';
import { disciplineFullName, disciplineName } from '@/utils/labels';
import { useNavigate } from 'react-router-dom';

export function DisciplinesPage() {
  const { t, lang } = useI18n();
  const { disciplines } = useAppData();
  const today = todayKuching();
  const [month, setMonth] = useState(today.slice(0, 7));
  const from = startOfMonth(`${month}-01`);
  const to = endOfMonth(`${month}-01`);
  const { data, loading, error, reload } = useAsync(async () => {
    const [appts, att] = await Promise.all([listAppointmentStatRows(from, to), listAttendanceDetail({ from, to })]);
    return disciplineStats(disciplines, appts.filter(isCountedAppointment), att);
  }, [from, to, disciplines]);

  return (
    <div>
      <PageHeader
        title={t('Disciplines', 'Disiplin')}
        subtitle={t('Seven occupational therapy disciplines, each with its own schedule, attendance and reports.', 'Tujuh disiplin terapi carakerja, masing-masing dengan jadual, kehadiran dan laporan tersendiri.')}
        actions={<Input type="month" className="w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t('Month', 'Bulan')} />}
      />
      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading && !data ? (
        <Spinner />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(data ?? []).map((s) => (
            <Link key={s.discipline.id} to={`/disciplines/${s.discipline.code.toLowerCase()}`} className="card border-l-4 p-4 hover:shadow-md" style={{ borderLeftColor: s.discipline.color }}>
              <div className="flex items-center gap-3">
                <div className="rounded-lg p-2" style={{ backgroundColor: `${s.discipline.color}1f` }}>
                  <DisciplineIcon discipline={s.discipline} className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-navy-900">{disciplineFullName(s.discipline, lang)}</p>
                  <p className="text-xs text-slate-500">{lang === 'ms' ? s.discipline.name_en : s.discipline.name_ms}</p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                {[
                  [t('Appts', 'Temujanji'), s.appointments],
                  [t('Group', 'Kumpulan'), s.group],
                  [t('Patients seen', 'Pesakit hadir'), s.patientsSeen],
                  [t('Rate', 'Kadar'), formatRate(s.rate, 0)],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-md bg-slate-50 p-2">
                    <dd className="text-base font-semibold text-slate-900">{v}</dd>
                    <dt className="text-slate-500">{k}</dt>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-slate-400">{formatMonthYear(from, lang)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function DisciplineDetailPage() {
  const { code = '' } = useParams();
  const { t, lang } = useI18n();
  const { disciplines, settings } = useAppData();
  const navigate = useNavigate();
  const d = disciplines.find((x) => x.code.toLowerCase() === code.toLowerCase());
  const today = todayKuching();
  const from = startOfMonth(today);
  const to = endOfMonth(today);
  const [newOpen, setNewOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    if (!d) return null;
    const [statRows, att, upcoming, patients] = await Promise.all([
      listAppointmentStatRows(from, to),
      listAttendanceDetail({ from, to, disciplineId: d.id }),
      listAppointments({ from: today, to: addDays(today, 14), disciplineId: d.id }),
      listPatients({ disciplineId: d.id, status: 'active', limit: 1 }),
    ]);
    const [stat] = disciplineStats([d], statRows.filter(isCountedAppointment), att);
    return { stat, upcoming: upcoming.filter(isCountedAppointment), activePatients: patients.count, absent: att.filter((a) => a.attendance_status === 'absent') };
  }, [d?.id, from, to, today]);

  const exportReport = async (kind: 'pdf' | 'xlsx') => {
    if (!d) return;
    setExporting(kind);
    try {
      const r = await import('@/services/reports');
      const rd = await r.loadReportData({ from, to, disciplineId: d.id });
      if (kind === 'pdf') r.generatePdfReport('discipline', rd, settings, lang, disciplines);
      else await r.generateExcelReport('discipline_summary', rd, lang, disciplines);
    } finally {
      setExporting(null);
    }
  };

  const stat = data?.stat;
  const sorted = useMemo(() => data?.upcoming ?? [], [data]);
  if (!d) return <ErrorBox message={t('Discipline not found.', 'Disiplin tidak dijumpai.')} />;

  return (
    <div className="space-y-5">
      <Link to="/disciplines" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t('All disciplines', 'Semua disiplin')}
      </Link>
      <PageHeader
        title={disciplineFullName(d, lang)}
        subtitle={`${formatMonthYear(from, lang)} · ${d.description ?? ''}`}
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<CalendarDays className="h-3.5 w-3.5" />} onClick={() => navigate(`/appointments?discipline=${d.id}`)}>
              {t('All appointments', 'Semua temujanji')}
            </Button>
            <Button variant="secondary" size="sm" icon={<FileText className="h-3.5 w-3.5" />} loading={exporting === 'pdf'} onClick={() => exportReport('pdf')}>
              PDF
            </Button>
            <Button variant="secondary" size="sm" icon={<FileSpreadsheet className="h-3.5 w-3.5" />} loading={exporting === 'xlsx'} onClick={() => exportReport('xlsx')}>
              Excel
            </Button>
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setNewOpen(true)}>
              {t('New appointment', 'Temujanji baharu')}
            </Button>
          </>
        }
      />
      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading || !stat ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label={t('Appointments', 'Temujanji')} value={stat.appointments} icon={<DisciplineIcon discipline={d} className="h-5 w-5" />} />
            <StatCard label={t('Individual', 'Individu')} value={stat.individual} tone="sky" />
            <StatCard label={t('Group', 'Berkumpulan')} value={stat.group} tone="slate" />
            <StatCard label={t('Present', 'Hadir')} value={stat.attendance.present} tone="green" />
            <StatCard label={t('Absent', 'Tidak hadir')} value={stat.attendance.absent} tone="red" />
            <StatCard label={t('Attendance rate', 'Kadar kehadiran')} value={formatRate(stat.rate)} sub={`${data!.activePatients} ${t('active patients', 'pesakit aktif')}`} tone="teal" />
          </div>
          <Card title={t('Upcoming 14 days', '14 hari akan datang')} bodyClass="p-0">
            {sorted.length === 0 ? (
              <EmptyState title={t('No upcoming appointments', 'Tiada temujanji akan datang')} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {sorted.map((a) => (
                  <li key={a.id}>
                    <Link to={`/appointments/${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <span className="w-52 text-sm font-medium text-navy-900">
                        {formatDateShort(a.appointment_date)} · {formatTime12(a.start_time)}–{formatTime12(a.end_time)}
                      </span>
                      <TypeBadge type={a.appointment_type} />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{a.members.map((m) => m.patient.full_name).join(', ')}</span>
                      <span className="text-xs text-slate-500">{a.therapist_name}</span>
                      <AppointmentStatusBadge status={a.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`${t('Absent patients', 'Pesakit tidak hadir')} – ${formatMonthYear(from, lang)}`} bodyClass="p-0">
            {data!.absent.length === 0 ? (
              <EmptyState title={t('No absences this month', 'Tiada ketidakhadiran bulan ini')} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data!.absent.map((r) => (
                  <li key={r.attendance_id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                    <span className="w-24">{formatDateShort(r.appointment_date)}</span>
                    <Link to={`/patients/${r.patient_id}`} className="font-medium text-navy-900 hover:underline">
                      {r.patient_name}
                    </Link>
                    <span className="text-slate-500">{r.phone}</span>
                    <AttendanceBadge status="absent" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
      <AppointmentFormModal
        open={newOpen}
        defaults={{ disciplineId: d.id }}
        onClose={() => setNewOpen(false)}
        onSaved={(id) => {
          setNewOpen(false);
          navigate(`/appointments/${id}`);
        }}
      />
      <p className="text-xs text-slate-400">{disciplineName(d, lang)}</p>
    </div>
  );
}
