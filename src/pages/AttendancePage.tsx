import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, UserCheck } from 'lucide-react';
import type { AttendanceDetail, AttendanceStatus } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { Card, EmptyState, ErrorBox, Input, Select, Spinner, StatCard, Tabs } from '@/components/ui';
import { AttendanceBadge, AttendanceButtons, DisciplineBadge, TypeBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { listAttendanceDetail, setAttendance } from '@/services/attendance';
import { friendlyError } from '@/utils/errors';
import { attendanceRate, countAttendance, formatRate } from '@/utils/attendance';
import { disciplineStats } from '@/utils/stats';
import { maskIC } from '@/utils/patients';
import { endOfMonth, formatDateShort, formatMonthYear, formatTime12, formatTimestamp, startOfMonth, todayKuching } from '@/utils/time';
import { ATTENDANCE_LABELS, disciplineName } from '@/utils/labels';

type Tab = 'daily' | 'monthly' | 'absent';

export default function AttendancePage() {
  const { t, lang } = useI18n();
  const { disciplines, disciplineById, actingStaff } = useAppData();
  const toast = useToast();
  const today = todayKuching();
  const [tab, setTab] = useState<Tab>('daily');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [disciplineId, setDisciplineId] = useState('');
  const [status, setStatus] = useState<AttendanceStatus | ''>('');
  const [busy, setBusy] = useState<string | null>(null);

  const range = tab === 'daily' ? { from: date, to: date } : { from: startOfMonth(`${month}-01`), to: endOfMonth(`${month}-01`) };
  const { data, loading, error, reload, setData } = useAsync(
    () =>
      listAttendanceDetail({
        ...range,
        disciplineId: disciplineId || undefined,
        status: tab === 'absent' ? 'absent' : status || undefined,
      }),
    [tab, range.from, range.to, disciplineId, status],
  );
  const rows = data ?? [];
  const counts = countAttendance(rows.map((r) => r.attendance_status));

  const mark = async (r: AttendanceDetail, s: AttendanceStatus) => {
    setBusy(r.attendance_id);
    try {
      await setAttendance(r.attendance_id, s, actingStaff);
      setData(rows.map((x) => (x.attendance_id === r.attendance_id ? { ...x, attendance_status: s, marked_at: new Date().toISOString(), marked_by_staff: actingStaff } : x)));
      toast('success', `${r.patient_name}: ${ATTENDANCE_LABELS[s][lang]}`);
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusy(null);
    }
  };

  const perDiscipline = useMemo(() => disciplineStats(disciplines, [], rows), [disciplines, rows]);

  return (
    <div>
      <PageHeader title={t('Attendance', 'Kehadiran')} subtitle={t('One-click attendance for every patient, including each group member.', 'Kehadiran satu klik untuk setiap pesakit, termasuk setiap ahli kumpulan.')} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'daily', label: t('Daily register', 'Daftar harian') },
            { value: 'monthly', label: t('Monthly summary', 'Ringkasan bulanan') },
            { value: 'absent', label: t('Absent patients', 'Pesakit tidak hadir') },
          ]}
        />
        {tab === 'daily' ? (
          <Input type="date" className="w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('Date', 'Tarikh')} />
        ) : (
          <Input type="month" className="w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t('Month', 'Bulan')} />
        )}
        <Select className="w-auto" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} aria-label={t('Discipline', 'Disiplin')}>
          <option value="">{t('All disciplines', 'Semua disiplin')}</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {disciplineName(d, lang)}
            </option>
          ))}
        </Select>
        {tab !== 'absent' && (
          <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus | '')} aria-label={t('Attendance status', 'Status kehadiran')}>
            <option value="">{t('All statuses', 'Semua status')}</option>
            {Object.entries(ATTENDANCE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v[lang]}
              </option>
            ))}
          </Select>
        )}
      </div>

      {tab !== 'absent' && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label={t('Records', 'Rekod')} value={counts.total} />
          <StatCard label={t('Present', 'Hadir')} value={counts.present} tone="green" />
          <StatCard label={t('Absent', 'Tidak hadir')} value={counts.absent} tone="red" />
          <StatCard label={t('Pending', 'Belum direkod')} value={counts.pending} tone="sky" />
          <StatCard label={t('Cancelled / resched.', 'Batal / jadual semula')} value={counts.cancelled + counts.rescheduled} tone="slate" />
          <StatCard label={t('Attendance rate', 'Kadar kehadiran')} value={formatRate(attendanceRate(counts))} tone="teal" />
        </div>
      )}
      <p className="mb-4 flex items-start gap-1.5 text-xs text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {t(
          'Attendance rate = Present ÷ (Present + Absent). Cancelled, rescheduled and pending records are excluded. Each group member counts separately.',
          'Kadar kehadiran = Hadir ÷ (Hadir + Tidak hadir). Rekod dibatalkan, dijadual semula dan belum direkod dikecualikan. Setiap ahli kumpulan dikira berasingan.',
        )}
      </p>

      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading && !data ? (
        <Spinner />
      ) : tab === 'monthly' ? (
        <Card title={`${t('Monthly attendance summary', 'Ringkasan kehadiran bulanan')} – ${formatMonthYear(`${month}-01`, lang)}`} bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">{t('Discipline', 'Disiplin')}</th>
                  <th className="th text-right">{t('Records', 'Rekod')}</th>
                  <th className="th text-right">{t('Present', 'Hadir')}</th>
                  <th className="th text-right">{t('Absent', 'Tidak hadir')}</th>
                  <th className="th text-right">{t('Pending', 'Belum')}</th>
                  <th className="th text-right">{t('Cancelled', 'Batal')}</th>
                  <th className="th text-right">{t('Resched.', 'J. semula')}</th>
                  <th className="th text-right">{t('Rate', 'Kadar')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {perDiscipline.map((s) => (
                  <tr key={s.discipline.id}>
                    <td className="td">
                      <DisciplineBadge discipline={s.discipline} />
                    </td>
                    <td className="td text-right">{s.attendance.total}</td>
                    <td className="td text-right">{s.attendance.present}</td>
                    <td className="td text-right">{s.attendance.absent}</td>
                    <td className="td text-right">{s.attendance.pending}</td>
                    <td className="td text-right">{s.attendance.cancelled}</td>
                    <td className="td text-right">{s.attendance.rescheduled}</td>
                    <td className="td text-right font-semibold">{formatRate(s.rate)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="td">{t('All disciplines', 'Semua disiplin')}</td>
                  <td className="td text-right">{counts.total}</td>
                  <td className="td text-right">{counts.present}</td>
                  <td className="td text-right">{counts.absent}</td>
                  <td className="td text-right">{counts.pending}</td>
                  <td className="td text-right">{counts.cancelled}</td>
                  <td className="td text-right">{counts.rescheduled}</td>
                  <td className="td text-right">{formatRate(attendanceRate(counts))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<UserCheck className="h-10 w-10" />} title={tab === 'absent' ? t('No absent patients in this month', 'Tiada pesakit tidak hadir bulan ini') : t('No attendance records for this date', 'Tiada rekod kehadiran untuk tarikh ini')} />
        </Card>
      ) : (
        <Card bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">{tab === 'absent' ? t('Date / time', 'Tarikh / masa') : t('Time', 'Masa')}</th>
                  <th className="th">{t('Patient', 'Pesakit')}</th>
                  <th className="th">{t('Discipline', 'Disiplin')}</th>
                  <th className="th hidden md:table-cell">{t('Type', 'Jenis')}</th>
                  <th className="th hidden md:table-cell">{t('Therapist', 'Jurupulih')}</th>
                  <th className="th">{t('Attendance', 'Kehadiran')}</th>
                  <th className="th hidden lg:table-cell">{t('Updated', 'Dikemas kini')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const inactive = r.appointment_status === 'cancelled' || r.appointment_status === 'rescheduled';
                  return (
                    <tr key={r.attendance_id} className="hover:bg-slate-50">
                      <td className="td whitespace-nowrap">
                        <Link to={`/appointments/${r.appointment_id}`} className="hover:underline">
                          {tab === 'absent' && <span className="block font-medium">{formatDateShort(r.appointment_date)}</span>}
                          {formatTime12(r.start_time)}–{formatTime12(r.end_time)}
                        </Link>
                      </td>
                      <td className="td">
                        <Link to={`/patients/${r.patient_id}`} className="font-medium text-navy-900 hover:underline">
                          {r.patient_name}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {maskIC(r.ic_number)} {tab === 'absent' ? `· ${r.phone}` : ''}
                        </p>
                      </td>
                      <td className="td">
                        <DisciplineBadge discipline={disciplineById.get(r.discipline_id)} />
                      </td>
                      <td className="td hidden md:table-cell">
                        <TypeBadge type={r.appointment_type} />
                      </td>
                      <td className="td hidden md:table-cell">{r.therapist_name}</td>
                      <td className="td">
                        {inactive || tab === 'absent' ? (
                          <AttendanceBadge status={r.attendance_status} />
                        ) : (
                          <AttendanceButtons value={r.attendance_status} onChange={(s) => mark(r, s)} busy={busy === r.attendance_id} patientName={r.patient_name} />
                        )}
                      </td>
                      <td className="td hidden text-xs text-slate-500 lg:table-cell">
                        {formatTimestamp(r.marked_at)}
                        {r.marked_by_staff ? ` · ${r.marked_by_staff}` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
