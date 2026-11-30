import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DisciplineStat, MonthTrend } from '@/utils/stats';
import { useI18n } from '@/i18n';
import { disciplineName } from '@/utils/labels';
import { formatRate } from '@/utils/attendance';
import { monthName } from '@/utils/time';

const AXIS = { fontSize: 11, fill: '#666666' };
const GRID = '#e5e7eb';
const PRESENT = '#008a17';
const ABSENT = '#d03b3b';
const INDIVIDUAL = '#257de0';
const GROUP = '#6a4ce2';

export function DisciplineDistributionChart({ stats }: { stats: DisciplineStat[] }) {
  const { lang, t } = useI18n();
  const data = stats.map((s) => ({ name: disciplineName(s.discipline, lang), value: s.appointments, color: s.discipline.color }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={110} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#f1f5f9' }} formatter={(v) => [v as number, t('Appointments', 'Temujanji')]} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: 'right', fontSize: 11, fill: '#191919' }}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function AttendanceByDisciplineChart({ stats }: { stats: DisciplineStat[] }) {
  const { lang, t } = useI18n();
  const data = stats.map((s) => ({
    name: disciplineName(s.discipline, lang),
    present: s.attendance.present,
    absent: s.attendance.absent,
    rate: formatRate(s.rate),
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="name" tick={{ ...AXIS, fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={56} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: '#f1f5f9' }}
          formatter={(v, n) => [v as number, n === 'present' ? t('Present', 'Hadir') : t('Absent', 'Tidak hadir')]}
          labelFormatter={(l, p) => `${l} · ${t('rate', 'kadar')} ${p?.[0]?.payload?.rate ?? '—'}`}
        />
        <Legend formatter={(v) => (v === 'present' ? t('Present', 'Hadir') : t('Absent', 'Tidak hadir'))} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="present" fill={PRESENT} radius={[4, 4, 0, 0]} />
        <Bar dataKey="absent" fill={ABSENT} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlyTrendChart({ trend }: { trend: MonthTrend[] }) {
  const { lang, t } = useI18n();
  const data = trend.map((m) => ({ ...m, label: `${monthName(Number(m.month.slice(5)) - 1, lang).slice(0, 3)} ${m.month.slice(2, 4)}` }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ left: -16, right: 16, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip formatter={(v, n) => [v as number, n === 'individual' ? t('Individual', 'Individu') : t('Group', 'Berkumpulan')]} />
        <Legend formatter={(v) => (v === 'individual' ? t('Individual', 'Individu') : t('Group', 'Berkumpulan'))} wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="individual" stroke={INDIVIDUAL} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
        <Line type="monotone" dataKey="group" stroke={GROUP} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function TypeSplitChart({ individual, group }: { individual: number; group: number }) {
  const { t } = useI18n();
  const data = [
    { name: t('Individual', 'Individu'), value: individual, color: INDIVIDUAL },
    { name: t('Group', 'Berkumpulan'), value: group, color: GROUP },
  ];
  const total = individual + group;
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="h-[200px] w-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} stroke="#ffffff" strokeWidth={2}>
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: d.color }} />
            <span className="text-slate-700">{d.name}</span>
            <span className="font-semibold text-slate-900">{d.value}</span>
            <span className="text-slate-500">({total ? Math.round((d.value / total) * 100) : 0}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
