import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, CalendarClock, Check, CheckCircle2, Pencil, Plus, RotateCcw, Save, Trash2, UserMinus } from 'lucide-react';
import type { Appointment, AppointmentMember, AttendanceStatus, TherapyPlanning } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { Button, Card, ErrorBox, Field, Input, Modal, Spinner, Textarea } from '@/components/ui';
import {
  AppointmentStatusBadge,
  AttendanceButtons,
  AttendanceBadge,
  ConfirmDialog,
  DisciplineBadge,
  StaffNameInput,
  TypeBadge,
} from '@/components/domain';
import { AppointmentFormModal, PLANNING_FIELDS } from '@/components/appointments/AppointmentForm';
import { PatientPicker } from '@/components/patients/PatientPicker';
import {
  addPatientToAppointment,
  deleteAppointment,
  getAppointment,
  listSlotsForDate,
  removePatientFromAppointment,
  rescheduleAppointment,
  savePlanning,
  setAppointmentStatus,
  updateMemberNotes,
} from '@/services/appointments';
import { setAttendance, setAttendanceForAppointment } from '@/services/attendance';
import { listAuditLogs } from '@/services/audit';
import { friendlyError } from '@/utils/errors';
import { detectOverlaps, type OverlapWarning } from '@/utils/overlap';
import { maskIC } from '@/utils/patients';
import { addMinutesToTime, formatDateLong, formatTimestamp, formatTime12, shortTime, timeToMinutes } from '@/utils/time';
import { MAX_GROUP_PATIENTS } from '@/utils/validation';
import { countAttendance } from '@/utils/attendance';

export default function AppointmentDetailPage() {
  const { id = '' } = useParams();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { actingStaff } = useAppData();
  const toast = useToast();
  const { data: appt, loading, error, reload } = useAsync(() => getAppointment(id), [id]);
  const audit = useAsync(() => listAuditLogs({ recordId: id, limit: 30 }), [id, appt?.updated_at]);

  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [removeMember, setRemoveMember] = useState<AppointmentMember | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (loading && !appt) return <Spinner label={t('Loading appointment…', 'Memuatkan temujanji…')} />;
  if (error || !appt) return <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} retryLabel={t('Try again', 'Cuba lagi')} />;

  const active = appt.status === 'scheduled' || appt.status === 'completed';
  const capacity = appt.appointment_type === 'group' ? MAX_GROUP_PATIENTS : 1;
  const counts = countAttendance(appt.members.map((m) => m.attendance?.status ?? 'pending'));

  const mark = async (m: AppointmentMember, s: AttendanceStatus) => {
    if (!m.attendance) return;
    setBusyId(m.attendance.id);
    try {
      await setAttendance(m.attendance.id, s, actingStaff);
      await reload();
      toast('success', `${m.patient.full_name}: ${t('attendance updated', 'kehadiran dikemas kini')}`);
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusyId(null);
    }
  };

  const markAllPresent = async () => {
    setBusyId('all');
    try {
      await setAttendanceForAppointment(appt.id, 'present', actingStaff);
      await reload();
      toast('success', t('Pending patients marked present.', 'Pesakit belum direkod ditanda hadir.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusyId(null);
    }
  };

  const changeStatus = async (s: 'scheduled' | 'completed') => {
    setBusyId('status');
    try {
      await setAppointmentStatus(appt.id, s, actingStaff);
      await reload();
      toast('success', s === 'completed' ? t('Marked as completed.', 'Ditanda selesai.') : t('Appointment restored.', 'Temujanji dipulihkan.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
          {t('Back', 'Kembali')}
        </Button>
        <span className="text-sm text-slate-400">/</span>
        <span className="font-mono text-sm text-slate-600">{appt.appointment_code}</span>
      </div>

      <Card bodyClass="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <DisciplineBadge discipline={appt.discipline} />
              <TypeBadge type={appt.appointment_type} />
              <AppointmentStatusBadge status={appt.status} />
            </div>
            <h1 className="text-xl font-semibold text-navy-900">
              {appt.title || (appt.appointment_type === 'group' ? t('Group appointment', 'Temujanji berkumpulan') : t('Individual appointment', 'Temujanji individu'))}
            </h1>
            <p className="text-sm text-slate-700">
              <span className="font-medium">{formatDateLong(appt.appointment_date, lang)}</span> · {formatTime12(appt.start_time)} – {formatTime12(appt.end_time)} ({appt.duration_minutes}{' '}
              {t('min', 'minit')})
            </p>
            <p className="text-sm text-slate-600">
              {t('Therapist', 'Jurupulih')}: <span className="font-medium">{appt.therapist_name}</span>
            </p>
            {appt.cancel_reason && (
              <p className="text-sm text-slate-600">
                {appt.status === 'rescheduled' ? t('Reschedule reason', 'Sebab dijadual semula') : t('Cancellation reason', 'Sebab pembatalan')}: {appt.cancel_reason}
              </p>
            )}
            {appt.rescheduled_from_id && (
              <p className="text-sm">
                <Link className="text-teal-700 underline" to={`/appointments/${appt.rescheduled_from_id}`}>
                  {t('View original appointment', 'Lihat temujanji asal')}
                </Link>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {appt.status === 'scheduled' && (
              <>
                <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditOpen(true)}>
                  {t('Edit', 'Edit')}
                </Button>
                <Button variant="secondary" size="sm" icon={<CalendarClock className="h-3.5 w-3.5" />} onClick={() => setRescheduleOpen(true)}>
                  {t('Reschedule', 'Jadual semula')}
                </Button>
                <Button variant="secondary" size="sm" icon={<Ban className="h-3.5 w-3.5" />} onClick={() => setCancelOpen(true)}>
                  {t('Cancel appointment', 'Batal temujanji')}
                </Button>
                <Button variant="teal" size="sm" icon={<CheckCircle2 className="h-3.5 w-3.5" />} loading={busyId === 'status'} onClick={() => changeStatus('completed')}>
                  {t('Mark completed', 'Tanda selesai')}
                </Button>
              </>
            )}
            {appt.status === 'completed' && (
              <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditOpen(true)}>
                {t('Edit', 'Edit')}
              </Button>
            )}
            {(appt.status === 'cancelled' || appt.status === 'completed') && (
              <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={busyId === 'status'} onClick={() => changeStatus('scheduled')}>
                {t('Restore to scheduled', 'Pulihkan ke berjadual')}
              </Button>
            )}
            <Button variant="danger" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setDeleteOpen(true)}>
              {t('Delete', 'Padam')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Patients & attendance */}
      <Card
        title={
          <h2 className="text-sm font-semibold text-navy-900">
            {t('Patients & attendance', 'Pesakit & kehadiran')}{' '}
            <span className="font-normal text-slate-500">
              ({appt.members.length}/{capacity})
            </span>
          </h2>
        }
        actions={
          <>
            <span className="text-xs text-slate-500">
              {t('Present', 'Hadir')} {counts.present} · {t('Absent', 'Tidak hadir')} {counts.absent} · {t('Pending', 'Belum')} {counts.pending}
            </span>
            {active && counts.pending > 0 && (
              <Button size="sm" variant="secondary" icon={<Check className="h-3.5 w-3.5" />} loading={busyId === 'all'} onClick={markAllPresent}>
                {t('Mark all pending present', 'Tanda semua hadir')}
              </Button>
            )}
            {active && appt.members.length < capacity && !adding && (
              <Button size="sm" variant="teal" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>
                {t('Add patient', 'Tambah pesakit')}
              </Button>
            )}
          </>
        }
        bodyClass="p-0"
      >
        {adding && (
          <div className="border-b border-slate-100 p-4">
            <PatientPicker
              excludeIds={appt.members.map((m) => m.patient_id)}
              disciplineId={appt.discipline_id}
              onCancel={() => setAdding(false)}
              onPick={async (p) => {
                try {
                  await addPatientToAppointment(appt.id, p.id, actingStaff);
                  setAdding(false);
                  await reload();
                  toast('success', `${p.full_name} ${t('added.', 'ditambah.')}`);
                } catch (e) {
                  toast('error', friendlyError(e, t));
                }
              }}
            />
          </div>
        )}
        {appt.members.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">{t('No patients in this appointment.', 'Tiada pesakit dalam temujanji ini.')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {appt.members.map((m, i) => (
              <MemberRow
                key={m.id}
                index={i}
                member={m}
                appointment={appt}
                busy={busyId === m.attendance?.id}
                onMark={(s) => mark(m, s)}
                onRemove={() => setRemoveMember(m)}
                onSaved={reload}
              />
            ))}
          </ul>
        )}
      </Card>

      <PlanningCard appointment={appt} onSaved={reload} />

      {appt.session_notes && (
        <Card title={t('Session notes', 'Nota sesi')}>
          <p className="whitespace-pre-wrap text-sm text-slate-700">{appt.session_notes}</p>
        </Card>
      )}

      <Card title={t('Change history', 'Sejarah perubahan')}>
        <p className="mb-2 text-xs text-slate-500">
          {t('Created', 'Dicipta')} {formatTimestamp(appt.created_at)} {appt.created_by_staff ? `· ${appt.created_by_staff}` : ''} · {t('Last updated', 'Kemas kini terakhir')}{' '}
          {formatTimestamp(appt.updated_at)} {appt.updated_by_staff ? `· ${appt.updated_by_staff}` : ''}
        </p>
        {audit.data && audit.data.length > 0 ? (
          <ul className="space-y-1 text-xs text-slate-600">
            {audit.data.map((l) => (
              <li key={l.id}>
                <span className="font-mono text-slate-400">{formatTimestamp(l.created_at)}</span> · {l.action} · {l.staff_name ?? t('unknown staff', 'staf tidak diketahui')}
                {l.changed_fields?.length ? ` · ${l.changed_fields.filter((f) => !f.endsWith('_by_staff')).join(', ')}` : ''}
                {l.reason ? ` · “${l.reason}”` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">{t('No changes recorded yet.', 'Tiada perubahan direkod.')}</p>
        )}
      </Card>

      <AppointmentFormModal
        open={editOpen}
        appointment={appt}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          setEditOpen(false);
          await reload();
        }}
      />

      <ConfirmDialog
        open={cancelOpen}
        title={t('Cancel appointment', 'Batal temujanji')}
        message={t('All patients in this appointment will be marked "Cancelled". The record is kept.', 'Semua pesakit dalam temujanji ini akan ditanda "Dibatalkan". Rekod disimpan.')}
        confirmLabel={t('Cancel appointment', 'Batal temujanji')}
        requireReason
        danger
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason, staff) => {
          try {
            await setAppointmentStatus(appt.id, 'cancelled', staff, reason);
            setCancelOpen(false);
            await reload();
            toast('success', t('Appointment cancelled.', 'Temujanji dibatalkan.'));
          } catch (e) {
            toast('error', friendlyError(e, t));
          }
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        title={t('Delete appointment permanently?', 'Padam temujanji secara kekal?')}
        message={
          <>
            <p>{t('This permanently removes the appointment, its attendance records and its therapy plan. Patient records are not affected.', 'Ini memadam temujanji, rekod kehadiran dan perancangan terapinya secara kekal. Rekod pesakit tidak terjejas.')}</p>
            <p className="mt-2 font-medium">{t('To keep a record, use "Cancel appointment" instead. Deletion is recorded in the audit log.', 'Untuk menyimpan rekod, gunakan "Batal temujanji". Pemadaman direkod dalam log audit.')}</p>
          </>
        }
        confirmLabel={t('Delete permanently', 'Padam kekal')}
        requireReason
        danger
        onClose={() => setDeleteOpen(false)}
        onConfirm={async (reason, staff) => {
          try {
            await deleteAppointment(appt.id, staff, reason);
            toast('success', t('Appointment deleted.', 'Temujanji dipadam.'));
            navigate('/appointments');
          } catch (e) {
            toast('error', friendlyError(e, t));
          }
        }}
      />

      <ConfirmDialog
        open={!!removeMember}
        title={t('Remove patient from appointment', 'Keluarkan pesakit dari temujanji')}
        message={
          <p>
            {t('Remove', 'Keluarkan')} <span className="font-semibold">{removeMember?.patient.full_name}</span>{' '}
            {t("from this appointment? The patient's main record is kept.", 'dari temujanji ini? Rekod utama pesakit disimpan.')}
          </p>
        }
        confirmLabel={t('Remove patient', 'Keluarkan pesakit')}
        danger
        onClose={() => setRemoveMember(null)}
        onConfirm={async (reason, staff) => {
          try {
            await removePatientFromAppointment(removeMember!.id, staff, reason);
            setRemoveMember(null);
            await reload();
            toast('success', t('Patient removed from appointment.', 'Pesakit dikeluarkan dari temujanji.'));
          } catch (e) {
            toast('error', friendlyError(e, t));
          }
        }}
      />

      <RescheduleModal
        open={rescheduleOpen}
        appointment={appt}
        onClose={() => setRescheduleOpen(false)}
        onDone={(newId) => {
          setRescheduleOpen(false);
          navigate(`/appointments/${newId}`);
        }}
      />
    </div>
  );
}

function MemberRow({
  member: m,
  index,
  appointment,
  busy,
  onMark,
  onRemove,
  onSaved,
}: {
  member: AppointmentMember;
  index: number;
  appointment: Appointment;
  busy: boolean;
  onMark: (s: AttendanceStatus) => void;
  onRemove: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const { actingStaff } = useAppData();
  const toast = useToast();
  const [notes, setNotes] = useState(m.individual_notes ?? '');
  const [response, setResponse] = useState(m.patient_response ?? '');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const status = m.attendance?.status ?? 'pending';
  const inactive = appointment.status === 'cancelled' || appointment.status === 'rescheduled';
  useEffect(() => {
    setNotes(m.individual_notes ?? '');
    setResponse(m.patient_response ?? '');
  }, [m.individual_notes, m.patient_response]);

  const save = async () => {
    setSaving(true);
    try {
      await updateMemberNotes(m.id, { individual_notes: notes.trim() || null, patient_response: response.trim() || null }, actingStaff);
      await onSaved();
      toast('success', t('Patient notes saved.', 'Nota pesakit disimpan.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-100 text-xs font-semibold text-navy-800">{String.fromCharCode(65 + index)}</span>
        <div className="min-w-0 flex-1">
          <Link to={`/patients/${m.patient_id}`} className="font-medium text-navy-900 hover:underline">
            {m.patient.full_name}
          </Link>
          <p className="text-xs text-slate-500">
            {maskIC(m.patient.ic_number)} {m.patient.hospital_rn ? `· ${m.patient.hospital_rn}` : ''}
            {m.attendance?.marked_at && ` · ${t('updated', 'dikemas kini')} ${formatTimestamp(m.attendance.marked_at)}${m.attendance.marked_by_staff ? ` (${m.attendance.marked_by_staff})` : ''}`}
          </p>
        </div>
        {inactive ? (
          <AttendanceBadge status={status} />
        ) : (
          <AttendanceButtons value={status} onChange={onMark} busy={busy} patientName={m.patient.full_name} />
        )}
        <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
          {open ? t('Hide notes', 'Sembunyi nota') : t('Patient notes', 'Nota pesakit')}
        </Button>
        {!inactive && (
          <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={onRemove} aria-label={`${t('Remove', 'Keluarkan')} ${m.patient.full_name}`} title={t('Remove from appointment', 'Keluarkan dari temujanji')}>
            <UserMinus className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('Individual clinical notes', 'Nota klinikal individu')} htmlFor={`n-${m.id}`}>
            <Textarea id={`n-${m.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Field label={t('Patient response', 'Respons pesakit')} htmlFor={`r-${m.id}`}>
            <Textarea id={`r-${m.id}`} value={response} onChange={(e) => setResponse(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Button size="sm" icon={<Save className="h-3.5 w-3.5" />} loading={saving} onClick={save}>
              {t('Save patient notes', 'Simpan nota pesakit')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function PlanningCard({ appointment, onSaved }: { appointment: Appointment; onSaved: () => Promise<void> }) {
  const { t, lang } = useI18n();
  const { actingStaff } = useAppData();
  const toast = useToast();
  const empty: TherapyPlanning = {
    main_focus: '',
    session_objectives: '',
    planned_activities: '',
    intervention_notes: '',
    patient_response: '',
    recommendations: '',
    next_appointment_plan: '',
    next_appointment_date: '',
  };
  const [plan, setPlan] = useState<TherapyPlanning>(empty);
  const [staff, setStaff] = useState(actingStaff);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const p = appointment.planning;
    setPlan({ ...empty, ...Object.fromEntries(Object.entries(p ?? {}).map(([k, v]) => [k, v ?? ''])) } as TherapyPlanning);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointment.planning]);

  const save = async () => {
    if (staff.trim().length < 2) {
      toast('error', t('Enter your name for the record.', 'Masukkan nama anda untuk rekod.'));
      return;
    }
    setSaving(true);
    try {
      const payload = Object.fromEntries(PLANNING_FIELDS.map((f) => [f.key, plan[f.key as keyof TherapyPlanning]]));
      await savePlanning(appointment.id, { ...payload, next_appointment_date: plan.next_appointment_date || null }, staff.trim());
      await onSaved();
      toast('success', t('Therapy planning saved.', 'Perancangan terapi disimpan.'));
      setDirty(false);
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setSaving(false);
    }
  };

  const isGroup = appointment.appointment_type === 'group';
  return (
    <Card
      title={isGroup ? t('Therapy planning (shared by the group)', 'Perancangan terapi (dikongsi kumpulan)') : t('Therapy planning', 'Perancangan terapi')}
      actions={
        appointment.planning?.updated_at ? (
          <span className="text-xs text-slate-500">
            {t('Last saved', 'Disimpan')} {formatTimestamp(appointment.planning.updated_at)} {appointment.planning.updated_by_staff ? `· ${appointment.planning.updated_by_staff}` : ''}
          </span>
        ) : null
      }
    >
      {isGroup && <p className="mb-3 text-xs text-slate-500">{t('Use "Patient notes" above for notes specific to one patient.', 'Gunakan "Nota pesakit" di atas untuk nota khusus seorang pesakit.')}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {PLANNING_FIELDS.map((f) => (
          <Field key={f.key} label={lang === 'ms' ? f.ms : f.en} htmlFor={`pl-${f.key}`}>
            <Textarea
              id={`pl-${f.key}`}
              rows={2}
              value={(plan[f.key as keyof TherapyPlanning] as string) ?? ''}
              onChange={(e) => {
                setPlan((p) => ({ ...p, [f.key]: e.target.value }));
                setDirty(true);
              }}
            />
          </Field>
        ))}
        <Field label={t('Proposed next appointment date', 'Cadangan tarikh temujanji seterusnya')} htmlFor="pl-next-date">
          <Input
            id="pl-next-date"
            type="date"
            value={plan.next_appointment_date ?? ''}
            onChange={(e) => {
              setPlan((p) => ({ ...p, next_appointment_date: e.target.value }));
              setDirty(true);
            }}
          />
        </Field>
        <StaffNameInput id="pl-staff" value={staff} onChange={setStaff} />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button icon={<Save className="h-4 w-4" />} loading={saving} onClick={save} disabled={!dirty}>
          {t('Save planning', 'Simpan perancangan')}
        </Button>
        {dirty && <span className="text-xs text-amber-700">{t('Unsaved changes', 'Perubahan belum disimpan')}</span>}
      </div>
    </Card>
  );
}

function RescheduleModal({ open, appointment, onClose, onDone }: { open: boolean; appointment: Appointment; onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useI18n();
  const { actingStaff } = useAppData();
  const toast = useToast();
  const [date, setDate] = useState(appointment.appointment_date);
  const [start, setStart] = useState(shortTime(appointment.start_time));
  const [end, setEnd] = useState(shortTime(appointment.end_time));
  const [reason, setReason] = useState('');
  const [staff, setStaff] = useState(actingStaff);
  const [warn, setWarn] = useState<OverlapWarning[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setDate(appointment.appointment_date);
    setStart(shortTime(appointment.start_time));
    setEnd(shortTime(appointment.end_time));
    setReason('');
    setStaff(actingStaff);
    setWarn(null);
    setErr('');
  }, [open, appointment, actingStaff]);
  useEffect(() => setWarn(null), [date, start, end]);

  const submit = async () => {
    if (!date || !start || !end || timeToMinutes(end) <= timeToMinutes(start)) return setErr(t('Choose a valid date and time range.', 'Pilih tarikh dan julat masa yang sah.'));
    if (reason.trim().length < 3) return setErr(t('Please give a reason.', 'Sila nyatakan sebab.'));
    if (staff.trim().length < 2) return setErr(t('Enter your name for the record.', 'Masukkan nama anda untuk rekod.'));
    setErr('');
    setBusy(true);
    try {
      if (warn === null) {
        const found = detectOverlaps(
          { id: appointment.id, appointment_date: date, start_time: start, end_time: end, therapist_name: appointment.therapist_name, patient_ids: appointment.members.map((m) => m.patient_id) },
          await listSlotsForDate(date),
        );
        if (found.length) {
          setWarn(found);
          return;
        }
      }
      const id = await rescheduleAppointment(appointment.id, date, start, end, staff.trim(), reason.trim());
      toast('success', t('Appointment rescheduled. The new appointment is shown.', 'Temujanji dijadual semula. Temujanji baharu dipaparkan.'));
      onDone(id);
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={t('Reschedule appointment', 'Jadual semula temujanji')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('Back', 'Kembali')}
          </Button>
          <Button onClick={submit} loading={busy} variant={warn ? 'danger' : 'primary'}>
            {warn ? t('Reschedule anyway', 'Jadual semula juga') : t('Reschedule', 'Jadual semula')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {t(
            'The current appointment will be marked "Rescheduled" and a new linked appointment is created with the same patients and plan.',
            'Temujanji semasa akan ditanda "Dijadual Semula" dan temujanji baharu dicipta dengan pesakit dan perancangan yang sama.',
          )}
        </p>
        {err && <ErrorBox message={err} />}
        {warn && (
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            {t('Overlaps with:', 'Bertindih dengan:')}{' '}
            {warn.map((w) => `${shortTime(w.appointment.start_time)}–${shortTime(w.appointment.end_time)} ${w.appointment.appointment_code} (${w.appointment.therapist_name})`).join('; ')}
          </div>
        )}
        <Field label={t('New date', 'Tarikh baharu')} required htmlFor="rs-date">
          <Input id="rs-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Start', 'Mula')} required htmlFor="rs-start">
            <Input
              id="rs-start"
              type="time"
              value={start}
              onChange={(e) => {
                const dur = timeToMinutes(end) - timeToMinutes(start);
                setStart(e.target.value);
                if (e.target.value && dur > 0) setEnd(addMinutesToTime(e.target.value, dur));
              }}
            />
          </Field>
          <Field label={t('End', 'Tamat')} required htmlFor="rs-end">
            <Input id="rs-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Reason', 'Sebab')} required htmlFor="rs-reason">
          <Textarea id="rs-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </Field>
        <StaffNameInput id="rs-staff" value={staff} onChange={setStaff} />
      </div>
    </Modal>
  );
}
