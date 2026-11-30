import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Plus, Trash2, User, Users } from 'lucide-react';
import type { Appointment, AppointmentType, PatientSummary } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useToast } from '@/hooks/useToast';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { DisciplineBadge, StaffNameInput } from '@/components/domain';
import { PatientPicker } from '@/components/patients/PatientPicker';
import { createAppointment, listSlotsForDate, updateAppointment, type PlanningInput } from '@/services/appointments';
import { detectOverlaps, type OverlapWarning } from '@/utils/overlap';
import { addMinutesToTime, formatDateLong, shortTime, todayKuching } from '@/utils/time';
import { canAddPatient, hasErrors, MAX_GROUP_PATIENTS, validateAppointment, type Errors } from '@/utils/validation';
import { friendlyError } from '@/utils/errors';
import { disciplineName } from '@/utils/labels';
import { maskIC } from '@/utils/patients';

export interface AppointmentFormDefaults {
  date?: string;
  start?: string;
  disciplineId?: string;
  type?: AppointmentType;
  patients?: PatientSummary[];
}

export const PLANNING_FIELDS: { key: keyof PlanningInput; en: string; ms: string }[] = [
  { key: 'main_focus', en: 'Main therapy focus', ms: 'Fokus utama terapi' },
  { key: 'session_objectives', en: 'Session objectives', ms: 'Objektif sesi' },
  { key: 'planned_activities', en: 'Planned activities', ms: 'Aktiviti dirancang' },
  { key: 'intervention_notes', en: 'Intervention notes', ms: 'Nota intervensi' },
  { key: 'patient_response', en: 'Patient response', ms: 'Respons pesakit' },
  { key: 'recommendations', en: 'Recommendations', ms: 'Cadangan' },
  { key: 'next_appointment_plan', en: 'Next appointment plan', ms: 'Perancangan temujanji seterusnya' },
];

export function AppointmentFormModal({
  open,
  onClose,
  onSaved,
  appointment,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
  /** When given, the form edits this appointment (members are managed on the detail page). */
  appointment?: Appointment | null;
  defaults?: AppointmentFormDefaults;
}) {
  const { t, lang } = useI18n();
  const { disciplines, disciplineById, settings, staff: staffList, actingStaff } = useAppData();
  const toast = useToast();
  const editing = !!appointment;

  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const [type, setType] = useState<AppointmentType>('individual');
  const [title, setTitle] = useState('');
  const [therapist, setTherapist] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [planning, setPlanning] = useState<PlanningInput>({});
  const [staff, setStaff] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [overlaps, setOverlaps] = useState<OverlapWarning[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const a = appointment;
    const tp: AppointmentType = a?.appointment_type ?? defaults?.type ?? 'individual';
    const st = a ? shortTime(a.start_time) : defaults?.start ?? settings.operating_hours.start;
    setDate(a?.appointment_date ?? defaults?.date ?? todayKuching());
    setStart(st);
    setEnd(a ? shortTime(a.end_time) : addMinutesToTime(st, settings.default_duration[tp]));
    setDisciplineId(a?.discipline_id ?? defaults?.disciplineId ?? '');
    setType(tp);
    setTitle(a?.title ?? '');
    setTherapist(a?.therapist_name ?? actingStaff ?? '');
    setSessionNotes(a?.session_notes ?? '');
    setPatients(a ? a.members.map((m) => m.patient) : defaults?.patients ?? []);
    setPlanning({});
    setStaff(actingStaff);
    setErrors({});
    setOverlaps(null);
    setPickerOpen(false);
    setPlanOpen(!a);
    // Reset only when the dialog opens, so typing is never overwritten by a parent re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Any change to the slot invalidates a previous overlap confirmation.
  useEffect(() => setOverlaps(null), [date, start, end, therapist, patients]);

  const changeStart = (v: string) => {
    // Keep the duration when the start time moves.
    if (start && end && v) {
      const dur = (Number(end.slice(0, 2)) * 60 + Number(end.slice(3, 5))) - (Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)));
      setEnd(addMinutesToTime(v, dur > 0 ? dur : settings.default_duration[type]));
    }
    setStart(v);
  };

  const changeType = (v: AppointmentType) => {
    setType(v);
    if (!editing && start) setEnd(addMinutesToTime(start, settings.default_duration[v]));
  };

  const memberCount = patients.length;
  const capacity = type === 'group' ? MAX_GROUP_PATIENTS : 1;
  const canAdd = !editing && canAddPatient(type, memberCount);
  const therapistNames = useMemo(() => staffList.map((s) => s.staff_name), [staffList]);

  const submit = async () => {
    const e = validateAppointment(
      {
        appointment_date: date,
        start_time: start,
        end_time: end,
        discipline_id: disciplineId,
        appointment_type: type,
        therapist_name: therapist,
        patient_ids: patients.map((p) => p.id),
        staff_name: staff,
      },
      { operatingStart: settings.operating_hours.start, operatingEnd: settings.operating_hours.end },
      t,
    );
    // Operating-hours is a soft rule: show it as a warning only.
    const outsideHours = start && end && e.start_time ? e.start_time : undefined;
    if (outsideHours) delete e.start_time;
    setErrors(e);
    if (hasErrors(e)) return;

    setSaving(true);
    try {
      if (overlaps === null) {
        const existing = await listSlotsForDate(date);
        const found = detectOverlaps(
          { id: appointment?.id, appointment_date: date, start_time: start, end_time: end, therapist_name: therapist, patient_ids: patients.map((p) => p.id) },
          existing,
        );
        if (found.length || outsideHours) {
          setOverlaps(found);
          setErrors((x) => ({ ...x, hours: outsideHours }));
          return; // user must confirm
        }
      }
      let id: string;
      if (editing && appointment) {
        await updateAppointment(
          appointment.id,
          {
            appointment_date: date,
            start_time: start,
            end_time: end,
            discipline_id: disciplineId,
            appointment_type: type,
            title: title.trim() || null,
            therapist_name: therapist.trim(),
            session_notes: sessionNotes.trim() || null,
          },
          staff.trim(),
        );
        id = appointment.id;
        toast('success', t('Appointment updated.', 'Temujanji dikemas kini.'));
      } else {
        id = await createAppointment(
          {
            appointment_date: date,
            start_time: start,
            end_time: end,
            discipline_id: disciplineId,
            appointment_type: type,
            title: title.trim(),
            therapist_name: therapist.trim(),
            session_notes: sessionNotes.trim(),
            patient_ids: patients.map((p) => p.id),
            staff_name: staff.trim(),
          },
          planning,
        );
        toast('success', t('Appointment created.', 'Temujanji dicipta.'));
      }
      onSaved(id);
    } catch (err) {
      toast('error', friendlyError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const needsConfirm = overlaps !== null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? t('Edit appointment', 'Kemas kini temujanji') : t('New appointment', 'Temujanji baharu')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button onClick={submit} loading={saving} variant={needsConfirm ? 'danger' : 'primary'}>
            {needsConfirm ? t('Save anyway', 'Simpan juga') : editing ? t('Save changes', 'Simpan perubahan') : t('Create appointment', 'Cipta temujanji')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {needsConfirm && (
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4" />
              {t('Please check before saving', 'Sila semak sebelum menyimpan')}
            </p>
            {errors.hours && <p className="mt-1">{errors.hours}</p>}
            {overlaps!.length > 0 && (
              <>
                <p className="mt-1">{t('This time overlaps with existing appointments:', 'Masa ini bertindih dengan temujanji sedia ada:')}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {overlaps!.map((o) => (
                    <li key={o.appointment.id}>
                      <span className="font-medium">
                        {shortTime(o.appointment.start_time)}–{shortTime(o.appointment.end_time)}
                      </span>{' '}
                      {o.appointment.appointment_code} {o.appointment.title ? `· ${o.appointment.title}` : ''} · {o.appointment.therapist_name}{' '}
                      <span className="font-semibold">
                        (
                        {o.kinds
                          .map((k) =>
                            k === 'therapist'
                              ? t('same therapist', 'jurupulih sama')
                              : k === 'patient'
                                ? t('patient already booked', 'pesakit sudah ditempah')
                                : t('same time slot', 'slot masa sama'),
                          )
                          .join(', ')}
                        )
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-2">{t('Nothing has been saved. Change the time, or click "Save anyway" to keep both.', 'Tiada apa yang disimpan. Tukar masa, atau klik "Simpan juga" untuk mengekalkan kedua-duanya.')}</p>
          </div>
        )}

        {/* Type */}
        <div>
          <p className="label">{t('Appointment type', 'Jenis temujanji')}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['individual', 'group'] as AppointmentType[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={type === v}
                disabled={editing && v === 'individual' && memberCount > 1}
                onClick={() => changeType(v)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm disabled:opacity-50 ${
                  type === v ? 'border-teal-500 bg-teal-50 ring-1 ring-teal-500' : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                {v === 'group' ? <Users className="h-4 w-4 text-teal-700" /> : <User className="h-4 w-4 text-teal-700" />}
                <span>
                  <span className="block font-medium">{v === 'group' ? t('Group appointment', 'Temujanji berkumpulan') : t('Individual appointment', 'Temujanji individu')}</span>
                  <span className="text-xs text-slate-500">{v === 'group' ? t('Up to 4 patients', 'Sehingga 4 pesakit') : t('1 patient', '1 pesakit')}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('Date', 'Tarikh')} required error={errors.appointment_date} htmlFor="a-date">
            <Input id="a-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} invalid={!!errors.appointment_date} />
          </Field>
          <Field label={t('Start time', 'Masa mula')} required error={errors.start_time} htmlFor="a-start">
            <Input id="a-start" type="time" step={300} value={start} onChange={(e) => changeStart(e.target.value)} invalid={!!errors.start_time} />
          </Field>
          <Field label={t('End time', 'Masa tamat')} required error={errors.end_time} htmlFor="a-end">
            <Input id="a-end" type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} invalid={!!errors.end_time} />
          </Field>
        </div>
        {date && <p className="-mt-3 text-xs text-slate-500">{formatDateLong(date, lang)} · Asia/Kuching</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Discipline', 'Disiplin')} required error={errors.discipline_id} htmlFor="a-disc">
            <Select id="a-disc" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} invalid={!!errors.discipline_id}>
              <option value="">{t('Select…', 'Pilih…')}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {disciplineName(d, lang)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Therapist / staff', 'Jurupulih / staf')} required error={errors.therapist_name} htmlFor="a-ther">
            <Input id="a-ther" list="a-ther-list" value={therapist} onChange={(e) => setTherapist(e.target.value)} invalid={!!errors.therapist_name} autoComplete="off" />
            <datalist id="a-ther-list">
              {therapistNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('Session title (optional)', 'Tajuk sesi (pilihan)')} htmlFor="a-title">
              <Input id="a-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('e.g. Pediatric Sensory Integration', 'cth. Integrasi Sensori Pediatrik')} />
            </Field>
          </div>
        </div>

        {/* Patients */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <p className="label mb-0">
              {t('Patients', 'Pesakit')} <span className="text-rose-600">*</span>{' '}
              <span className="font-normal text-slate-500">
                ({memberCount}/{capacity})
              </span>
            </p>
            {canAdd && !pickerOpen && (
              <Button size="sm" variant="teal" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setPickerOpen(true)}>
                {t('Add patient', 'Tambah pesakit')}
              </Button>
            )}
          </div>
          {editing && <p className="mb-2 text-xs text-slate-500">{t('Add or remove patients from the appointment page.', 'Tambah atau keluarkan pesakit di halaman temujanji.')}</p>}
          {errors.patient_ids && <p className="mb-2 text-xs text-rose-600">{errors.patient_ids}</p>}
          {type === 'individual' && memberCount > 1 && (
            <p className="mb-2 text-xs text-rose-600">{t('Individual appointments take one patient. Remove extra patients or choose Group.', 'Temujanji individu untuk seorang pesakit. Keluarkan pesakit tambahan atau pilih Berkumpulan.')}</p>
          )}
          <ul className="space-y-1.5">
            {patients.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy-100 text-xs font-semibold text-navy-800">{i + 1}</span>
                <span className="font-medium">{p.full_name}</span>
                <span className="text-xs text-slate-500">{maskIC(p.ic_number)}</span>
                <span className="hidden sm:inline">
                  <DisciplineBadge discipline={disciplineById.get(p.discipline_id)} />
                </span>
                {!editing && (
                  <button
                    type="button"
                    className="ml-auto rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    onClick={() => setPatients((x) => x.filter((y) => y.id !== p.id))}
                    aria-label={`${t('Remove', 'Keluarkan')} ${p.full_name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
            {memberCount === 0 && !pickerOpen && <li className="rounded-md border border-dashed border-slate-300 px-3 py-3 text-center text-sm text-slate-500">{t('No patients added yet.', 'Belum ada pesakit.')}</li>}
          </ul>
          {type === 'group' && memberCount >= MAX_GROUP_PATIENTS && !editing && (
            <p className="mt-1 text-xs text-slate-500">{t('Maximum of 4 patients reached.', 'Had maksimum 4 pesakit dicapai.')}</p>
          )}
          {pickerOpen && canAdd && (
            <div className="mt-2">
              <PatientPicker
                excludeIds={patients.map((p) => p.id)}
                disciplineId={disciplineId}
                onCancel={() => setPickerOpen(false)}
                onPick={(p) => {
                  setPatients((x) => (x.some((y) => y.id === p.id) ? x : [...x, p]));
                  if (!disciplineId) setDisciplineId(p.discipline_id);
                  setPickerOpen(false);
                }}
              />
            </div>
          )}
        </div>

        <Field label={t('Session notes (optional)', 'Nota sesi (pilihan)')} htmlFor="a-notes">
          <Textarea id="a-notes" value={sessionNotes} onChange={(e) => setSessionNotes(e.target.value)} />
        </Field>

        {!editing && (
          <div className="rounded-lg border border-slate-200">
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-sm font-semibold text-navy-900" onClick={() => setPlanOpen((v) => !v)}>
              {planOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              {type === 'group' ? t('Therapy planning (shared by the group)', 'Perancangan terapi (dikongsi kumpulan)') : t('Therapy planning', 'Perancangan terapi')}
            </button>
            {planOpen && (
              <div className="grid gap-3 border-t border-slate-200 p-3 sm:grid-cols-2">
                {PLANNING_FIELDS.slice(0, 3).map((f) => (
                  <div key={f.key} className={f.key === 'planned_activities' ? 'sm:col-span-2' : ''}>
                    <Field label={lang === 'ms' ? f.ms : f.en} htmlFor={`plan-${f.key}`}>
                      <Textarea id={`plan-${f.key}`} rows={2} value={(planning[f.key] as string) ?? ''} onChange={(e) => setPlanning((p) => ({ ...p, [f.key]: e.target.value }))} />
                    </Field>
                  </div>
                ))}
                <p className="text-xs text-slate-500 sm:col-span-2">
                  {t('Intervention notes, response and recommendations can be added on the appointment page after the session.', 'Nota intervensi, respons dan cadangan boleh ditambah di halaman temujanji selepas sesi.')}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <StaffNameInput id="a-staff" value={staff} onChange={setStaff} error={errors.staff_name} />
          {disciplineId && (
            <div className="flex items-end pb-2">
              <DisciplineBadge discipline={disciplineById.get(disciplineId)} />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
