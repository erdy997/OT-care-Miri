import { useState } from 'react';
import { FileSpreadsheet, FileText, ShieldCheck } from 'lucide-react';
import type { AppointmentType, AttendanceStatus, PatientSummary } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, Input, Select } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { PatientPicker } from '@/components/patients/PatientPicker';
import { friendlyError } from '@/utils/errors';
import { endOfMonth, endOfWeek, startOfMonth, startOfWeek, todayKuching } from '@/utils/time';
import { ATTENDANCE_LABELS, disciplineName } from '@/utils/labels';
import { maskIC } from '@/utils/patients';

type PdfKind = 'daily_schedule' | 'weekly_schedule' | 'monthly_schedule' | 'monthly_attendance' | 'discipline' | 'absent_list' | 'group' | 'patient_history';
type XlsKind = 'appointments' | 'attendance' | 'discipline_summary' | 'monthly_stats' | 'patient_history';

const PDF_REPORTS: { kind: PdfKind; en: string; ms: string; range?: 'day' | 'week' | 'month' }[] = [
  { kind: 'daily_schedule', en: 'Daily appointment schedule', ms: 'Jadual temujanji harian', range: 'day' },
  { kind: 'weekly_schedule', en: 'Weekly appointment schedule', ms: 'Jadual temujanji mingguan', range: 'week' },
  { kind: 'monthly_schedule', en: 'Monthly appointment schedule', ms: 'Jadual temujanji bulanan', range: 'month' },
  { kind: 'monthly_attendance', en: 'Monthly attendance report', ms: 'Laporan kehadiran bulanan', range: 'month' },
  { kind: 'discipline', en: 'Discipline performance report', ms: 'Laporan prestasi disiplin' },
  { kind: 'patient_history', en: 'Patient attendance history', ms: 'Sejarah kehadiran pesakit' },
  { kind: 'absent_list', en: 'Absent patient list', ms: 'Senarai pesakit tidak hadir' },
  { kind: 'group', en: 'Group appointment report', ms: 'Laporan temujanji berkumpulan' },
];

const XLS_REPORTS: { kind: XlsKind; en: string; ms: string }[] = [
  { kind: 'appointments', en: 'Full appointment list', ms: 'Senarai penuh temujanji' },
  { kind: 'attendance', en: 'Attendance records', ms: 'Rekod kehadiran' },
  { kind: 'discipline_summary', en: 'Discipline summary', ms: 'Ringkasan disiplin' },
  { kind: 'monthly_stats', en: 'Monthly statistics', ms: 'Statistik bulanan' },
  { kind: 'patient_history', en: 'Patient appointment history', ms: 'Sejarah temujanji pesakit' },
];

export default function ReportsPage() {
  const { t, lang } = useI18n();
  const { disciplines, disciplineById, settings } = useAppData();
  const toast = useToast();
  const today = todayKuching();
  const [from, setFrom] = useState(startOfMonth(today));
  const [to, setTo] = useState(endOfMonth(today));
  const [disciplineId, setDisciplineId] = useState('');
  const [type, setType] = useState<AppointmentType | ''>('');
  const [attendance, setAttendance] = useState<AttendanceStatus | ''>('');
  const [therapist, setTherapist] = useState('');
  const [fullIC, setFullIC] = useState(false);
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const quick = (r: 'day' | 'week' | 'month') => {
    if (r === 'day') {
      setFrom(today);
      setTo(today);
    } else if (r === 'week') {
      setFrom(startOfWeek(today));
      setTo(endOfWeek(today));
    } else {
      setFrom(startOfMonth(today));
      setTo(endOfMonth(today));
    }
  };

  const run = async (format: 'pdf' | 'xlsx', kind: PdfKind | XlsKind) => {
    if (from > to) return toast('error', t('Start date must be before end date.', 'Tarikh mula mesti sebelum tarikh tamat.'));
    const key = `${format}:${kind}`;
    setBusy(key);
    try {
      const r = await import('@/services/reports');
      if (kind === 'patient_history') {
        if (!patient) {
          toast('error', t('Select a patient first.', 'Pilih pesakit dahulu.'));
          return;
        }
        const [{ getPatient }, { listPatientHistory }] = await Promise.all([import('@/services/patients'), import('@/services/appointments')]);
        const [p, rows] = await Promise.all([getPatient(patient.id), listPatientHistory(patient.id)]);
        const inRange = rows.filter((x) => x.appointment.appointment_date >= from && x.appointment.appointment_date <= to);
        if (format === 'pdf') await r.patientHistoryPdf(p, inRange, disciplineById, settings, lang);
        else await r.patientHistoryExcel(p, inRange, disciplineById, lang);
      } else {
        const data = await r.loadReportData({
          from,
          to,
          disciplineId: disciplineId || undefined,
          type: type || undefined,
          attendance: attendance || undefined,
          therapist: therapist.trim() || undefined,
          fullIC,
        });
        if (format === 'pdf') r.generatePdfReport(kind as Exclude<PdfKind, 'patient_history'>, data, settings, lang, disciplines);
        else await r.generateExcelReport(kind as Exclude<XlsKind, 'patient_history'>, data, lang, disciplines);
      }
      toast('success', t('Report downloaded.', 'Laporan dimuat turun.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader title={t('Reports', 'Laporan')} subtitle={t('Download PDF and Excel reports generated from live database records.', 'Muat turun laporan PDF dan Excel daripada rekod pangkalan data semasa.')} />

      <Card title={t('Report filters', 'Penapis laporan')} className="mb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('Start date', 'Tarikh mula')} htmlFor="r-from">
            <Input id="r-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t('End date', 'Tarikh tamat')} htmlFor="r-to">
            <Input id="r-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label={t('Discipline', 'Disiplin')} htmlFor="r-disc">
            <Select id="r-disc" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)}>
              <option value="">{t('All disciplines', 'Semua disiplin')}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {disciplineName(d, lang)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Appointment type', 'Jenis temujanji')} htmlFor="r-type">
            <Select id="r-type" value={type} onChange={(e) => setType(e.target.value as AppointmentType | '')}>
              <option value="">{t('All types', 'Semua jenis')}</option>
              <option value="individual">{t('Individual', 'Individu')}</option>
              <option value="group">{t('Group', 'Berkumpulan')}</option>
            </Select>
          </Field>
          <Field label={t('Attendance status', 'Status kehadiran')} htmlFor="r-att">
            <Select id="r-att" value={attendance} onChange={(e) => setAttendance(e.target.value as AttendanceStatus | '')}>
              <option value="">{t('All statuses', 'Semua status')}</option>
              {Object.entries(ATTENDANCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v[lang]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Therapist / staff name', 'Nama jurupulih / staf')} htmlFor="r-ther">
            <Input id="r-ther" value={therapist} onChange={(e) => setTherapist(e.target.value)} />
          </Field>
          <div className="flex flex-col justify-end gap-2 sm:col-span-2">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => quick('day')}>
                {t('Today', 'Hari ini')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => quick('week')}>
                {t('This week', 'Minggu ini')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => quick('month')}>
                {t('This month', 'Bulan ini')}
              </Button>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={fullIC} onChange={(e) => setFullIC(e.target.checked)} />
              {t('Show full IC numbers in reports (masked by default)', 'Papar No. KP penuh dalam laporan (disembunyikan secara lalai)')}
            </label>
          </div>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="label">{t('Patient (for patient history reports)', 'Pesakit (untuk laporan sejarah pesakit)')}</p>
          {patient ? (
            <div className="flex items-center gap-3 text-sm">
              <span className="font-medium">{patient.full_name}</span>
              <span className="text-slate-500">{maskIC(patient.ic_number)}</span>
              <Button size="sm" variant="ghost" onClick={() => setPatient(null)}>
                {t('Change', 'Tukar')}
              </Button>
            </div>
          ) : (
            <PatientPicker excludeIds={[]} onPick={setPatient} />
          )}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900"><FileText className="h-4 w-4 text-rose-600" /> {t('PDF reports', 'Laporan PDF')}</h2>} bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {PDF_REPORTS.map((r) => (
              <li key={r.kind} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1 text-sm text-slate-800">{lang === 'ms' ? r.ms : r.en}</span>
                {r.range && (
                  <button className="text-xs text-teal-700 hover:underline" onClick={() => quick(r.range!)}>
                    {r.range === 'day' ? t('use today', 'guna hari ini') : r.range === 'week' ? t('use this week', 'guna minggu ini') : t('use this month', 'guna bulan ini')}
                  </button>
                )}
                <Button size="sm" variant="secondary" icon={<FileText className="h-3.5 w-3.5" />} loading={busy === `pdf:${r.kind}`} disabled={!!busy && busy !== `pdf:${r.kind}`} onClick={() => run('pdf', r.kind)}>
                  PDF
                </Button>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={<h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900"><FileSpreadsheet className="h-4 w-4 text-emerald-700" /> {t('Excel reports', 'Laporan Excel')}</h2>} bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {XLS_REPORTS.map((r) => (
              <li key={r.kind} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1 text-sm text-slate-800">{lang === 'ms' ? r.ms : r.en}</span>
                <Button size="sm" variant="secondary" icon={<FileSpreadsheet className="h-3.5 w-3.5" />} loading={busy === `xlsx:${r.kind}`} disabled={!!busy && busy !== `xlsx:${r.kind}`} onClick={() => run('xlsx', r.kind)}>
                  Excel
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="mt-4 flex items-start gap-2 text-xs text-slate-500">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        {t(
          'Reports contain patient information. Save them only to approved hospital storage and never upload them to GitHub or public sites.',
          'Laporan mengandungi maklumat pesakit. Simpan hanya di storan hospital yang diluluskan dan jangan muat naik ke GitHub atau laman awam.',
        )}
      </p>
    </div>
  );
}
