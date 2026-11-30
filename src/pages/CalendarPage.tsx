import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Users } from 'lucide-react';
import type { Appointment } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { Button, Card, ErrorBox, Input, Select, Spinner, Tabs } from '@/components/ui';
import { AttendanceBadge, DisciplineBadge, DisciplineIcon } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { AppointmentFormModal, type AppointmentFormDefaults } from '@/components/appointments/AppointmentForm';
import { listAppointments } from '@/services/appointments';
import { friendlyError } from '@/utils/errors';
import { layoutDay } from '@/utils/calendarLayout';
import {
  addDays,
  addMonths,
  dateRange,
  dayName,
  endOfMonth,
  endOfWeek,
  formatDateLong,
  formatMonthYear,
  formatTime12,
  isoWeekday,
  monthGrid,
  shortTime,
  startOfMonth,
  startOfWeek,
  timeSlots,
  timeToMinutes,
  todayKuching,
} from '@/utils/time';
import { disciplineName } from '@/utils/labels';

type View = 'day' | 'week' | 'month';
const PX_PER_MIN = 1.1;

export default function CalendarPage() {
  const { t, lang } = useI18n();
  const { disciplines, settings } = useAppData();
  const navigate = useNavigate();
  const today = todayKuching();
  const [view, setView] = useState<View>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'day' : 'week'));
  const [anchor, setAnchor] = useState(today);
  const [disciplineId, setDisciplineId] = useState('');
  const [therapist, setTherapist] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [newDefaults, setNewDefaults] = useState<AppointmentFormDefaults | null>(null);

  const range = useMemo(() => {
    if (view === 'day') return { from: anchor, to: anchor };
    if (view === 'week') return { from: startOfWeek(anchor), to: endOfWeek(anchor) };
    return { from: startOfWeek(startOfMonth(anchor)), to: endOfWeek(endOfMonth(anchor)) };
  }, [view, anchor]);

  const { data, loading, error, reload } = useAsync(
    () => listAppointments({ from: range.from, to: range.to, disciplineId: disciplineId || undefined, therapist: therapist || undefined }),
    [range.from, range.to, disciplineId, therapist],
  );
  const appts = useMemo(() => (data ?? []).filter((a) => showCancelled || (a.status !== 'cancelled' && a.status !== 'rescheduled')), [data, showCancelled]);
  const byDate = useMemo(() => {
    const m = new Map<string, Appointment[]>();
    for (const a of appts) m.set(a.appointment_date, [...(m.get(a.appointment_date) ?? []), a]);
    return m;
  }, [appts]);

  const step = (dir: number) => setAnchor((a) => (view === 'day' ? addDays(a, dir) : view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)));

  const heading =
    view === 'day'
      ? `${dayName(anchor, lang)}, ${formatDateLong(anchor, lang)}`
      : view === 'week'
        ? `${formatDateLong(range.from, lang)} – ${formatDateLong(range.to, lang)}`
        : formatMonthYear(anchor, lang);

  const weekDays = useMemo(() => {
    const all = dateRange(startOfWeek(anchor), endOfWeek(anchor));
    // Show working days, plus any day that has appointments.
    return all.filter((d) => settings.working_days.includes(isoWeekday(d)) || byDate.has(d));
  }, [anchor, settings.working_days, byDate]);

  // Extend the grid if an appointment falls outside operating hours.
  const gridStart = useMemo(() => {
    const min = Math.min(timeToMinutes(settings.operating_hours.start), ...appts.map((a) => timeToMinutes(a.start_time)));
    return `${String(Math.floor(min / 60)).padStart(2, '0')}:00`;
  }, [appts, settings.operating_hours.start]);
  const gridEnd = useMemo(() => {
    const max = Math.max(timeToMinutes(settings.operating_hours.end), ...appts.map((a) => timeToMinutes(a.end_time)));
    return `${String(Math.min(23, Math.ceil(max / 60))).padStart(2, '0')}:00`;
  }, [appts, settings.operating_hours.end]);

  return (
    <div>
      <PageHeader
        title={t('Calendar', 'Kalendar')}
        subtitle={t('Daily, weekly and monthly schedule (Asia/Kuching).', 'Jadual harian, mingguan dan bulanan (Asia/Kuching).')}
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setNewDefaults({ date: view === 'day' ? anchor : today })}>
            {t('New appointment', 'Temujanji baharu')}
          </Button>
        }
      />
      <Card className="mb-4" bodyClass="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<View>
            value={view}
            onChange={setView}
            options={[
              { value: 'day', label: t('Day', 'Hari') },
              { value: 'week', label: t('Week', 'Minggu') },
              { value: 'month', label: t('Month', 'Bulan') },
            ]}
          />
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="sm" onClick={() => step(-1)} aria-label={t('Previous', 'Sebelum')}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAnchor(today)}>
              {t('Today', 'Hari ini')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => step(1)} aria-label={t('Next', 'Seterusnya')}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Input type="date" className="w-auto" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} aria-label={t('Go to date', 'Pergi ke tarikh')} />
          <Select className="w-auto" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} aria-label={t('Discipline', 'Disiplin')}>
            <option value="">{t('All disciplines', 'Semua disiplin')}</option>
            {disciplines.map((d) => (
              <option key={d.id} value={d.id}>
                {disciplineName(d, lang)}
              </option>
            ))}
          </Select>
          <Input
            className="w-auto"
            placeholder={t('Therapist', 'Jurupulih')}
            defaultValue={therapist}
            onBlur={(e) => setTherapist(e.target.value.trim())}
            onKeyDown={(e) => e.key === 'Enter' && setTherapist((e.target as HTMLInputElement).value.trim())}
            aria-label={t('Therapist', 'Jurupulih')}
          />
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
            {t('Show cancelled / rescheduled', 'Papar dibatal / dijadual semula')}
          </label>
        </div>
        <p className="mt-2 text-sm font-semibold text-navy-900">{heading}</p>
      </Card>

      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading && !data ? (
        <Spinner />
      ) : view === 'month' ? (
        <MonthView anchor={anchor} byDate={byDate} today={today} onPickDay={(d) => { setAnchor(d); setView('day'); }} />
      ) : (
        <Card bodyClass="p-0 overflow-x-auto">
          <TimeGrid
            days={view === 'day' ? [anchor] : weekDays}
            byDate={byDate}
            gridStart={gridStart}
            gridEnd={gridEnd}
            slot={settings.slot_minutes}
            today={today}
            onEmptyClick={(date, start) => setNewDefaults({ date, start, disciplineId: disciplineId || undefined })}
            onOpen={(a) => navigate(`/appointments/${a.id}`)}
            compact={view === 'week'}
          />
          {appts.length === 0 && <p className="border-t border-slate-100 p-4 text-center text-sm text-slate-500">{t('No appointments in this period. Click a time slot to book one.', 'Tiada temujanji dalam tempoh ini. Klik slot masa untuk menempah.')}</p>}
        </Card>
      )}

      <AppointmentFormModal
        open={!!newDefaults}
        defaults={newDefaults ?? undefined}
        onClose={() => setNewDefaults(null)}
        onSaved={async () => {
          setNewDefaults(null);
          await reload();
        }}
      />
    </div>
  );
}

function TimeGrid({
  days,
  byDate,
  gridStart,
  gridEnd,
  slot,
  today,
  onEmptyClick,
  onOpen,
  compact,
}: {
  days: string[];
  byDate: Map<string, Appointment[]>;
  gridStart: string;
  gridEnd: string;
  slot: number;
  today: string;
  onEmptyClick: (date: string, start: string) => void;
  onOpen: (a: Appointment) => void;
  compact: boolean;
}) {
  const { lang, t } = useI18n();
  const slots = timeSlots(gridStart, gridEnd, slot);
  const totalMin = timeToMinutes(gridEnd) - timeToMinutes(gridStart);
  const height = totalMin * PX_PER_MIN;
  return (
    <div className="flex min-w-[640px]" style={{ minWidth: days.length > 1 ? days.length * 140 + 64 : undefined }}>
      <div className="w-16 shrink-0 border-r border-slate-100">
        <div className="h-10 border-b border-slate-100" />
        <div className="relative" style={{ height }}>
          {slots.map((s) => (
            <div key={s} className="absolute right-1 -translate-y-2 text-[10px] text-slate-400" style={{ top: (timeToMinutes(s) - timeToMinutes(gridStart)) * PX_PER_MIN }}>
              {formatTime12(s)}
            </div>
          ))}
        </div>
      </div>
      {days.map((d) => {
        const laid = layoutDay(byDate.get(d) ?? [], gridStart);
        return (
          <div key={d} className="min-w-0 flex-1 border-r border-slate-100 last:border-r-0">
            <div className={`flex h-10 flex-col items-center justify-center border-b border-slate-100 text-xs ${d === today ? 'bg-teal-50 font-semibold text-teal-800' : 'text-slate-600'}`}>
              <span>{dayName(d, lang, true)}</span>
              <span>{d.slice(8)}/{d.slice(5, 7)}</span>
            </div>
            <div className="relative" style={{ height }}>
              {slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-label={`${t('Book', 'Tempah')} ${d} ${s}`}
                  onClick={() => onEmptyClick(d, s)}
                  className="absolute inset-x-0 border-t border-dashed border-slate-100 hover:bg-teal-50/60"
                  style={{ top: (timeToMinutes(s) - timeToMinutes(gridStart)) * PX_PER_MIN, height: slot * PX_PER_MIN }}
                />
              ))}
              {laid.map(({ item: a, lane, lanes, top, height: h }) => {
                const color = a.discipline?.color ?? '#475569';
                const inactive = a.status === 'cancelled' || a.status === 'rescheduled';
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpen(a)}
                    className={`absolute overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm hover:z-10 hover:shadow-md ${inactive ? 'opacity-50 line-through' : ''}`}
                    style={{
                      top: top * PX_PER_MIN + 1,
                      height: h * PX_PER_MIN - 2,
                      left: `calc(${(lane / lanes) * 100}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                      backgroundColor: `${color}1f`,
                      borderLeftColor: color,
                    }}
                    title={`${shortTime(a.start_time)}–${shortTime(a.end_time)} ${a.title ?? ''} · ${a.therapist_name}`}
                  >
                    <span className="flex items-center gap-1 font-semibold text-slate-800">
                      <DisciplineIcon discipline={a.discipline} className="h-3 w-3 shrink-0" />
                      {shortTime(a.start_time)}–{shortTime(a.end_time)}
                      {a.appointment_type === 'group' && <Users className="h-3 w-3 shrink-0" />}
                    </span>
                    {!compact && a.title && <span className="block truncate text-slate-700">{a.title}</span>}
                    <span className="block truncate text-slate-700">{a.members.map((m) => m.patient.full_name.split(' ')[0]).join(', ')}</span>
                    <span className="block truncate text-slate-500">{a.therapist_name}</span>
                    {!compact && (
                      <span className="mt-0.5 flex flex-wrap gap-0.5">
                        {a.members.map((m) => (
                          <AttendanceBadge key={m.id} status={m.attendance?.status} />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MonthView({ anchor, byDate, today, onPickDay }: { anchor: string; byDate: Map<string, Appointment[]>; today: string; onPickDay: (d: string) => void }) {
  const { lang } = useI18n();
  const days = monthGrid(anchor);
  const month = anchor.slice(0, 7);
  return (
    <Card bodyClass="p-0">
      <div className="grid grid-cols-7 border-b border-slate-100 text-center text-xs font-medium text-slate-500">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="py-2">
            {dayName(d, lang, true)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = byDate.get(d) ?? [];
          const inMonth = d.startsWith(month);
          return (
            <div key={d} className={`min-h-[92px] border-b border-r border-slate-100 p-1 ${inMonth ? 'bg-white' : 'bg-slate-50'}`}>
              <button
                type="button"
                onClick={() => onPickDay(d)}
                className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs ${d === today ? 'bg-teal-600 font-semibold text-white' : inMonth ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-400'}`}
              >
                {Number(d.slice(8))}
              </button>
              <ul className="space-y-0.5">
                {list.slice(0, 3).map((a) => (
                  <li key={a.id}>
                    <Link
                      to={`/appointments/${a.id}`}
                      className="block truncate rounded px-1 text-[10px] leading-4 text-slate-800 hover:opacity-80"
                      style={{ backgroundColor: `${a.discipline?.color ?? '#475569'}26` }}
                    >
                      {shortTime(a.start_time)} {a.discipline?.code.slice(0, 4)} {a.appointment_type === 'group' ? `(${a.members.length})` : ''}
                    </Link>
                  </li>
                ))}
                {list.length > 3 && (
                  <li>
                    <button className="px-1 text-[10px] font-medium text-teal-700" onClick={() => onPickDay(d)}>
                      +{list.length - 3}
                    </button>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 p-3">
        {Array.from(new Map(Array.from(byDate.values()).flat().map((a) => [a.discipline_id, a.discipline])).values()).map((d) => (d ? <DisciplineBadge key={d.id} discipline={d} /> : null))}
      </div>
    </Card>
  );
}
