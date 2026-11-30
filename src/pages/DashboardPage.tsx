import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, CalendarDays, CheckCircle2, Clock, Info, Plus, TrendingUp, User, Users, XCircle } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { Button, Card, EmptyState, ErrorBox, Spinner, StatCard, Tabs } from '@/components/ui';
import { AttendanceBadge, DisciplineIcon, TypeBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { AttendanceByDisciplineChart, DisciplineDistributionChart, MonthlyTrendChart, TypeSplitChart } from '@/components/charts/DashboardCharts';
import { isCountedAppointment, listAppointmentStatRows, listAppointments } from '@/services/appointments';
import { listAttendanceDetail } from '@/services/attendance';
import { countPatients } from '@/services/patients';
import { friendlyError } from '@/utils/errors';
import { attendanceRate, countAttendance, formatRate } from '@/utils/attendance';
import { disciplineStats, lastMonths, monthlyTrend } from '@/utils/stats';
import { addMonths, dayName, endOfMonth, endOfWeek, formatDateLong, formatTime12, startOfMonth, startOfWeek, todayKuching } from '@/utils/time';
import { disciplineName } from '@/utils/labels';

type Period = 'today' | 'week' | 'month';

export default function DashboardPage() {
  const { t, lang } = useI18n();
  const { disciplines } = useAppData();
  const today = todayKuching();
  const [period, setPeriod] = useState<Period>('month');
  const trendFrom = startOfMonth(addMonths(today, -5));
  const trendTo = endOfMonth(today);

  // All figures below are computed from database rows — nothing is hard-coded.
  const data = useAsync(async () => {
    const [appts, attendance, patients, todays] = await Promise.all([
      listAppointmentStatRows(trendFrom, trendTo),
      listAttendanceDetail({ from: trendFrom, to: trendTo }),
      countPatients(),
      listAppointments({ from: today, to: today }),
    ]);
    return { appts, attendance, patients, todays };
  }, [trendFrom, trendTo, today]);

  const range = period === 'today' ? { from: today, to: today } : period === 'week' ? { from: startOfWeek(today), to: endOfWeek(today) } : { from: startOfMonth(today), to: endOfMonth(today) };

  const view = useMemo(() => {
    if (!data.data) return null;
    const inRange = <T extends { appointment_date: string }>(r: T) => r.appointment_date >= range.from && r.appointment_date <= range.to;
    const appts = data.data.appts.filter(isCountedAppointment);
    const pAppts = appts.filter(inRange);
    const pAtt = data.data.attendance.filter(inRange);
    const counts = countAttendance(pAtt.map((a) => a.attendance_status));
    return {
      todayCount: appts.filter((a) => a.appointment_date === today).length,
      individual: pAppts.filter((a) => a.appointment_type === 'individual').length,
      group: pAppts.filter((a) => a.appointment_type === 'group').length,
      counts,
      rate: attendanceRate(counts),
      perDiscipline: disciplineStats(disciplines, pAppts, pAtt),
      todayPerDiscipline: new Map(disciplines.map((d) => [d.id, appts.filter((a) => a.appointment_date === today && a.discipline_id === d.id).length])),
      trend: monthlyTrend(lastMonths(today, 6), appts, data.data.attendance),
    };
  }, [data.data, range.from, range.to, disciplines, today]);

  const periodLabel = period === 'today' ? t('today', 'hari ini') : period === 'week' ? t('this week', 'minggu ini') : t('this month', 'bulan ini');

  return (
    <div>
      <PageHeader
        title={t('Dashboard', 'Papan Pemuka')}
        subtitle={`${dayName(today, lang)}, ${formatDateLong(today, lang)} · Asia/Kuching`}
        actions={
          <>
            <Tabs<Period>
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'today', label: t('Today', 'Hari ini') },
                { value: 'week', label: t('This week', 'Minggu ini') },
                { value: 'month', label: t('This month', 'Bulan ini') },
              ]}
            />
            <Link to="/appointments?new=1">
              <Button icon={<Plus className="h-4 w-4" />}>{t('New appointment', 'Temujanji baharu')}</Button>
            </Link>
          </>
        }
      />

      {data.error ? (
        <ErrorBox message={friendlyError(data.error, t)} onRetry={() => void data.reload()} />
      ) : !view ? (
        <Spinner label={t('Calculating statistics…', 'Mengira statistik…')} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={t('Appointments today', 'Temujanji hari ini')} value={view.todayCount} icon={<CalendarDays className="h-5 w-5" />} />
            <StatCard label={t('Total patients', 'Jumlah pesakit')} value={data.data!.patients.total} sub={`${data.data!.patients.active} ${t('active', 'aktif')}`} icon={<Users className="h-5 w-5" />} tone="teal" />
            <StatCard label={t('Individual', 'Individu')} value={view.individual} sub={periodLabel} icon={<User className="h-5 w-5" />} tone="sky" />
            <StatCard label={t('Group', 'Berkumpulan')} value={view.group} sub={periodLabel} icon={<Users className="h-5 w-5" />} tone="slate" />
            <StatCard label={t('Present', 'Hadir')} value={view.counts.present} sub={periodLabel} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" />
            <StatCard label={t('Absent', 'Tidak hadir')} value={view.counts.absent} sub={periodLabel} icon={<XCircle className="h-5 w-5" />} tone="red" />
            <StatCard label={t('Pending', 'Belum direkod')} value={view.counts.pending} sub={periodLabel} icon={<Clock className="h-5 w-5" />} tone="amber" />
            <StatCard label={t('Attendance rate', 'Kadar kehadiran')} value={formatRate(view.rate)} sub={periodLabel} icon={<TrendingUp className="h-5 w-5" />} tone="teal" />
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-navy-900">{t('Disciplines', 'Disiplin')}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {view.perDiscipline.map((s) => (
                <Link
                  key={s.discipline.id}
                  to={`/disciplines/${s.discipline.code.toLowerCase()}`}
                  className="card group border-t-4 p-3 transition-shadow hover:shadow-md"
                  style={{ borderTopColor: s.discipline.color }}
                >
                  <div className="flex items-center gap-2">
                    <DisciplineIcon discipline={s.discipline} className="h-5 w-5" />
                    <p className="truncate text-sm font-semibold text-navy-900">{disciplineName(s.discipline, lang)}</p>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-1 text-xs">
                    <dt className="text-slate-500">{t('Today', 'Hari ini')}</dt>
                    <dd className="text-right font-semibold text-slate-800">{view.todayPerDiscipline.get(s.discipline.id) ?? 0}</dd>
                    <dt className="text-slate-500">{t('Appts', 'Temujanji')}</dt>
                    <dd className="text-right font-semibold text-slate-800">{s.appointments}</dd>
                    <dt className="text-slate-500">{t('Present', 'Hadir')}</dt>
                    <dd className="text-right font-semibold text-slate-800">{s.attendance.present}</dd>
                    <dt className="text-slate-500">{t('Rate', 'Kadar')}</dt>
                    <dd className="text-right font-semibold text-slate-800">{formatRate(s.rate, 0)}</dd>
                  </dl>
                </Link>
              ))}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`${t('Appointments by discipline', 'Temujanji mengikut disiplin')} (${periodLabel})`}>
              {view.individual + view.group === 0 ? <EmptyState icon={<Activity className="h-8 w-8" />} title={t('No appointments in this period', 'Tiada temujanji dalam tempoh ini')} /> : <DisciplineDistributionChart stats={view.perDiscipline} />}
            </Card>
            <Card title={`${t('Attendance by discipline', 'Kehadiran mengikut disiplin')} (${periodLabel})`}>
              {view.counts.present + view.counts.absent === 0 ? (
                <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title={t('No attendance recorded yet', 'Belum ada kehadiran direkod')} />
              ) : (
                <AttendanceByDisciplineChart stats={view.perDiscipline} />
              )}
            </Card>
            <Card title={t('Monthly appointment trend (last 6 months)', 'Trend temujanji bulanan (6 bulan lepas)')}>
              {view.trend.every((m) => m.appointments === 0) ? <EmptyState icon={<TrendingUp className="h-8 w-8" />} title={t('No appointments in the last 6 months', 'Tiada temujanji dalam 6 bulan lepas')} /> : <MonthlyTrendChart trend={view.trend} />}
            </Card>
            <Card title={`${t('Individual vs group', 'Individu lwn berkumpulan')} (${periodLabel})`}>
              {view.individual + view.group === 0 ? <EmptyState title={t('No appointments in this period', 'Tiada temujanji dalam tempoh ini')} /> : <TypeSplitChart individual={view.individual} group={view.group} />}
            </Card>
          </div>

          <Card title={t("Today's schedule", 'Jadual hari ini')} actions={<Link className="text-xs font-medium text-teal-700 hover:underline" to="/calendar">{t('Open calendar', 'Buka kalendar')}</Link>} bodyClass="p-0">
            {data.data!.todays.length === 0 ? (
              <EmptyState icon={<CalendarDays className="h-8 w-8" />} title={t('No appointments today', 'Tiada temujanji hari ini')} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.data!.todays.map((a) => (
                  <li key={a.id}>
                    <Link to={`/appointments/${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <span className="w-36 text-sm font-medium text-navy-900">
                        {formatTime12(a.start_time)}–{formatTime12(a.end_time)}
                      </span>
                      <DisciplineIcon discipline={a.discipline} />
                      <TypeBadge type={a.appointment_type} />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                        {a.title ? `${a.title} · ` : ''}
                        {a.members.map((m) => m.patient.full_name).join(', ')}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        {a.members.map((m) => (
                          <AttendanceBadge key={m.id} status={m.attendance?.status} />
                        ))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="flex items-start gap-1.5 text-xs text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t(
              'Figures are calculated live from database records. Appointment counts exclude cancelled and rescheduled appointments. Attendance rate = Present ÷ (Present + Absent); each group member counts separately.',
              'Angka dikira terus daripada rekod pangkalan data. Kiraan temujanji tidak termasuk yang dibatalkan dan dijadual semula. Kadar kehadiran = Hadir ÷ (Hadir + Tidak hadir); setiap ahli kumpulan dikira berasingan.',
            )}
          </p>
        </div>
      )}
    </div>
  );
}
