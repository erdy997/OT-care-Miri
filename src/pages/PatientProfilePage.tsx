import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, Eye, EyeOff, FileSpreadsheet, FileText, Pencil } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, ErrorBox, Spinner, StatCard, Tabs } from '@/components/ui';
import { AppointmentStatusBadge, AttendanceBadge, DisciplineBadge, TypeBadge } from '@/components/domain';
import { PatientFormModal } from '@/components/patients/PatientForm';
import { AppointmentFormModal } from '@/components/appointments/AppointmentForm';
import { getPatient } from '@/services/patients';
import { listPatientHistory } from '@/services/appointments';
import { friendlyError } from '@/utils/errors';
import { maskIC } from '@/utils/patients';
import { ageFromDob, formatDateLong, formatDateShort, formatTime12, formatTimestamp } from '@/utils/time';
import { attendanceRate, countAttendance, formatRate } from '@/utils/attendance';
import { PATIENT_STATUS_LABELS } from '@/utils/labels';

type Tab = 'appointments' | 'attendance' | 'planning';

export default function PatientProfilePage() {
  const { id = '' } = useParams();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const { disciplineById, settings } = useAppData();
  const patient = useAsync(() => getPatient(id), [id]);
  const history = useAsync(() => listPatientHistory(id), [id]);
  const [showIC, setShowIC] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('appointments');
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);

  if (patient.loading && !patient.data) return <Spinner />;
  if (patient.error || !patient.data) return <ErrorBox message={friendlyError(patient.error, t)} onRetry={() => void patient.reload()} />;
  const p = patient.data;
  const rows = history.data ?? [];
  const counts = countAttendance(rows.map((r) => r.attendance?.status ?? 'pending'));
  const rate = attendanceRate(counts);
  const age = ageFromDob(p.date_of_birth);

  const exportHistory = async (kind: 'pdf' | 'xlsx') => {
    setExporting(kind);
    try {
      const mod = await import('@/services/reports');
      if (kind === 'pdf') await mod.patientHistoryPdf(p, rows, disciplineById, settings, lang);
      else await mod.patientHistoryExcel(p, rows, disciplineById, lang);
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Button variant="ghost" size="sm" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
        {t('Back', 'Kembali')}
      </Button>
      <Card bodyClass="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <DisciplineBadge discipline={disciplineById.get(p.discipline_id)} />
              <Badge className="bg-slate-50 text-slate-700 ring-slate-500/20">{PATIENT_STATUS_LABELS[p.status][lang]}</Badge>
            </div>
            <h1 className="text-xl font-semibold text-navy-900">{p.full_name}</h1>
            <p className="flex items-center gap-2 text-sm text-slate-700">
              {t('IC', 'No. KP')}: <span className="font-mono">{showIC ? p.ic_number : maskIC(p.ic_number)}</span>
              <button className="text-slate-400 hover:text-slate-700" onClick={() => setShowIC((v) => !v)} aria-label={showIC ? t('Hide IC', 'Sembunyi No. KP') : t('Show full IC', 'Papar No. KP penuh')}>
                {showIC ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </p>
            <p className="text-sm text-slate-600">
              {t('Hospital no.', 'No. hospital')}: {p.hospital_rn ?? '—'} · {t('Phone', 'Telefon')}: {p.phone}
            </p>
            <p className="text-sm text-slate-600">
              {t('Date of birth', 'Tarikh lahir')}: {p.date_of_birth ? `${formatDateLong(p.date_of_birth, lang)}${age !== null ? ` (${age} ${t('yrs', 'thn')})` : ''}` : '—'} · {t('Gender', 'Jantina')}:{' '}
              {p.gender === 'male' ? t('Male', 'Lelaki') : p.gender === 'female' ? t('Female', 'Perempuan') : '—'}
            </p>
            <p className="text-sm text-slate-700">
              <span className="font-medium">{t('Diagnosis', 'Diagnosis')}:</span> {p.diagnosis}
            </p>
            {p.clinical_notes && <p className="whitespace-pre-wrap text-sm text-slate-600">{p.clinical_notes}</p>}
            <p className="text-xs text-slate-400">
              {t('Registered', 'Didaftar')} {formatTimestamp(p.created_at)} {p.created_by_staff ? `· ${p.created_by_staff}` : ''} · {t('Updated', 'Dikemas kini')} {formatTimestamp(p.updated_at)}{' '}
              {p.updated_by_staff ? `· ${p.updated_by_staff}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditOpen(true)}>
              {t('Edit', 'Edit')}
            </Button>
            <Button size="sm" icon={<CalendarPlus className="h-3.5 w-3.5" />} onClick={() => setBookOpen(true)}>
              {t('Book appointment', 'Tempah temujanji')}
            </Button>
            <Button variant="secondary" size="sm" icon={<FileText className="h-3.5 w-3.5" />} loading={exporting === 'pdf'} onClick={() => exportHistory('pdf')}>
              PDF
            </Button>
            <Button variant="secondary" size="sm" icon={<FileSpreadsheet className="h-3.5 w-3.5" />} loading={exporting === 'xlsx'} onClick={() => exportHistory('xlsx')}>
              Excel
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t('Appointments', 'Temujanji')} value={rows.length} tone="navy" />
        <StatCard label={t('Present', 'Hadir')} value={counts.present} tone="green" />
        <StatCard label={t('Absent', 'Tidak hadir')} value={counts.absent} tone="red" />
        <StatCard label={t('Attendance rate', 'Kadar kehadiran')} value={formatRate(rate)} tone="teal" />
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'appointments', label: t('Appointments', 'Temujanji') },
          { value: 'attendance', label: t('Attendance history', 'Sejarah kehadiran') },
          { value: 'planning', label: t('Therapy planning history', 'Sejarah perancangan terapi') },
        ]}
      />

      {history.error ? (
        <ErrorBox message={friendlyError(history.error, t)} onRetry={() => void history.reload()} />
      ) : history.loading && !history.data ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-slate-500">{t('No appointments yet.', 'Belum ada temujanji.')}</p>
        </Card>
      ) : tab === 'planning' ? (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card
              key={r.member_id}
              title={
                <Link to={`/appointments/${r.appointment.id}`} className="text-sm font-semibold text-navy-900 hover:underline">
                  {formatDateLong(r.appointment.appointment_date, lang)} · {r.appointment.title || r.appointment.appointment_code}
                </Link>
              }
              actions={<DisciplineBadge discipline={r.appointment.discipline} />}
            >
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {[
                  [t('Main focus', 'Fokus utama'), r.appointment.planning?.main_focus],
                  [t('Objectives', 'Objektif'), r.appointment.planning?.session_objectives],
                  [t('Activities', 'Aktiviti'), r.appointment.planning?.planned_activities],
                  [t('Intervention', 'Intervensi'), r.appointment.planning?.intervention_notes],
                  [t('Response', 'Respons'), r.patient_response || r.appointment.planning?.patient_response],
                  [t('Recommendations', 'Cadangan'), r.appointment.planning?.recommendations],
                  [t('Next plan', 'Perancangan seterusnya'), r.appointment.planning?.next_appointment_plan],
                  [t('Individual notes', 'Nota individu'), r.individual_notes],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k as string}>
                      <dt className="text-xs font-medium text-slate-500">{k}</dt>
                      <dd className="whitespace-pre-wrap text-slate-700">{v}</dd>
                    </div>
                  ))}
              </dl>
              {!r.appointment.planning?.main_focus && !r.individual_notes && <p className="text-sm text-slate-400">{t('No planning recorded.', 'Tiada perancangan direkod.')}</p>}
            </Card>
          ))}
        </div>
      ) : (
        <Card bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">{t('Date', 'Tarikh')}</th>
                  <th className="th">{t('Time', 'Masa')}</th>
                  <th className="th">{t('Discipline', 'Disiplin')}</th>
                  <th className="th">{t('Type', 'Jenis')}</th>
                  <th className="th">{t('Therapist', 'Jurupulih')}</th>
                  <th className="th">{tab === 'attendance' ? t('Attendance', 'Kehadiran') : t('Status', 'Status')}</th>
                  {tab === 'attendance' && <th className="th">{t('Recorded', 'Direkod')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.member_id} className="hover:bg-slate-50">
                    <td className="td">
                      <Link to={`/appointments/${r.appointment.id}`} className="font-medium text-navy-900 hover:underline">
                        {formatDateShort(r.appointment.appointment_date)}
                      </Link>
                    </td>
                    <td className="td whitespace-nowrap">
                      {formatTime12(r.appointment.start_time)}–{formatTime12(r.appointment.end_time)}
                    </td>
                    <td className="td">
                      <DisciplineBadge discipline={r.appointment.discipline} />
                    </td>
                    <td className="td">
                      <TypeBadge type={r.appointment.appointment_type} />
                    </td>
                    <td className="td">{r.appointment.therapist_name}</td>
                    <td className="td">{tab === 'attendance' ? <AttendanceBadge status={r.attendance?.status} /> : <AppointmentStatusBadge status={r.appointment.status} />}</td>
                    {tab === 'attendance' && (
                      <td className="td text-xs text-slate-500">
                        {formatTimestamp(r.attendance?.marked_at)} {r.attendance?.marked_by_staff ? `· ${r.attendance.marked_by_staff}` : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <PatientFormModal
        open={editOpen}
        patient={p}
        onClose={() => setEditOpen(false)}
        onSaved={(np) => {
          setEditOpen(false);
          patient.setData(np);
        }}
      />
      <AppointmentFormModal
        open={bookOpen}
        defaults={{ patients: [p], disciplineId: p.discipline_id }}
        onClose={() => setBookOpen(false)}
        onSaved={(aid) => {
          setBookOpen(false);
          navigate(`/appointments/${aid}`);
        }}
      />
    </div>
  );
}
