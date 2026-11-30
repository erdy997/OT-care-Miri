import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Patient, PatientInput } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useToast } from '@/hooks/useToast';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { StaffNameInput } from '@/components/domain';
import { createPatient, findDuplicateCandidates, updatePatient } from '@/services/patients';
import { dobFromMyKad, findPossibleDuplicates, genderFromMyKad, maskIC, type DuplicateMatch } from '@/utils/patients';
import { hasErrors, validatePatient, type Errors } from '@/utils/validation';
import { friendlyError } from '@/utils/errors';
import { disciplineName, PATIENT_STATUS_LABELS } from '@/utils/labels';
import { Link } from 'react-router-dom';

const EMPTY: PatientInput = {
  full_name: '',
  ic_number: '',
  hospital_rn: '',
  date_of_birth: '',
  gender: null,
  phone: '',
  diagnosis: '',
  discipline_id: '',
  clinical_notes: '',
  status: 'active',
};

export function PatientFormModal({
  open,
  onClose,
  patient,
  onSaved,
  defaultDisciplineId,
}: {
  open: boolean;
  onClose: () => void;
  patient?: Patient | null;
  onSaved: (p: Patient) => void;
  defaultDisciplineId?: string;
}) {
  const { t, lang } = useI18n();
  const { disciplines, actingStaff } = useAppData();
  const toast = useToast();
  const [form, setForm] = useState<PatientInput>(EMPTY);
  const [staff, setStaff] = useState(actingStaff);
  const [errors, setErrors] = useState<Errors>({});
  const [dups, setDups] = useState<DuplicateMatch[]>([]);
  const [confirmedWarning, setConfirmedWarning] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      patient
        ? {
            full_name: patient.full_name,
            ic_number: patient.ic_number,
            hospital_rn: patient.hospital_rn ?? '',
            date_of_birth: patient.date_of_birth ?? '',
            gender: patient.gender,
            phone: patient.phone,
            diagnosis: patient.diagnosis,
            discipline_id: patient.discipline_id,
            clinical_notes: patient.clinical_notes ?? '',
            status: patient.status,
          }
        : { ...EMPTY, discipline_id: defaultDisciplineId ?? '' },
    );
    setStaff(actingStaff);
    setErrors({});
    setDups([]);
    setConfirmedWarning(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof PatientInput>(k: K, v: PatientInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (k === 'full_name' || k === 'ic_number' || k === 'hospital_rn' || k === 'phone' || k === 'date_of_birth') setConfirmedWarning(false);
  };

  const onIcBlur = () => {
    // Pre-fill DOB and gender from a MyKad when empty.
    const dob = dobFromMyKad(form.ic_number);
    const g = genderFromMyKad(form.ic_number);
    setForm((f) => ({ ...f, date_of_birth: f.date_of_birth || dob || '', gender: f.gender || g }));
  };

  const save = async () => {
    const e = validatePatient(form, t);
    if (staff.trim().length < 2) e.staff = t('Enter your name for the record.', 'Masukkan nama anda untuk rekod.');
    setErrors(e);
    if (hasErrors(e)) return;
    setSaving(true);
    try {
      const candidates = await findDuplicateCandidates(form);
      const matches = findPossibleDuplicates(form, candidates, patient?.id);
      setDups(matches);
      if (matches.some((m) => m.blocking)) return;
      if (matches.length && !confirmedWarning) {
        setConfirmedWarning(true);
        return;
      }
      const saved = patient ? await updatePatient(patient.id, form, staff.trim()) : await createPatient(form, staff.trim());
      toast('success', patient ? t('Patient updated.', 'Maklumat pesakit dikemas kini.') : t('Patient registered.', 'Pesakit didaftarkan.'));
      onSaved(saved);
    } catch (err) {
      toast('error', friendlyError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const blocking = dups.filter((d) => d.blocking);
  const warnings = dups.filter((d) => !d.blocking);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={patient ? t('Edit patient', 'Kemas kini pesakit') : t('Register new patient', 'Daftar pesakit baharu')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button onClick={save} loading={saving}>
            {warnings.length && confirmedWarning && !blocking.length ? t('Save anyway', 'Simpan juga') : t('Save patient', 'Simpan pesakit')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {blocking.length > 0 && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4" />
              {t('This patient is already registered. Use the existing record instead.', 'Pesakit ini telah didaftarkan. Gunakan rekod sedia ada.')}
            </p>
            <ul className="mt-2 space-y-1">
              {blocking.map((d) => (
                <li key={d.patient.id}>
                  <Link className="font-medium underline" to={`/patients/${d.patient.id}`} onClick={onClose}>
                    {d.patient.full_name}
                  </Link>{' '}
                  · {maskIC(d.patient.ic_number)} {d.patient.hospital_rn ? `· ${d.patient.hospital_rn}` : ''} ({d.reasons.includes('ic') ? t('same IC', 'No. KP sama') : t('same hospital no.', 'No. hospital sama')})
                </li>
              ))}
            </ul>
          </div>
        )}
        {!blocking.length && warnings.length > 0 && (
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4" />
              {t('Possible duplicate — please check before saving:', 'Kemungkinan pendua — sila semak sebelum menyimpan:')}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {warnings.map((d) => (
                <li key={d.patient.id}>
                  {d.patient.full_name} · {maskIC(d.patient.ic_number)} ({d.reasons.includes('name_dob') ? t('same name and date of birth', 'nama dan tarikh lahir sama') : t('same name and phone', 'nama dan telefon sama')})
                </li>
              ))}
            </ul>
            <p className="mt-2">{t('Click "Save anyway" if this is a different person.', 'Klik "Simpan juga" jika ini orang yang berbeza.')}</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label={t('Full name', 'Nama penuh')} required error={errors.full_name} htmlFor="p-name">
              <Input id="p-name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} invalid={!!errors.full_name} />
            </Field>
          </div>
          <Field label={t('IC number', 'No. Kad Pengenalan')} required error={errors.ic_number} hint={t('MyKad (YYMMDD-PB-####) or passport', 'MyKad (YYMMDD-PB-####) atau pasport')} htmlFor="p-ic">
            <Input id="p-ic" value={form.ic_number} onChange={(e) => set('ic_number', e.target.value)} onBlur={onIcBlur} invalid={!!errors.ic_number} autoComplete="off" />
          </Field>
          <Field label={t('Hospital registration no. (optional)', 'No. pendaftaran hospital (pilihan)')} error={errors.hospital_rn} htmlFor="p-rn">
            <Input id="p-rn" value={form.hospital_rn ?? ''} onChange={(e) => set('hospital_rn', e.target.value)} invalid={!!errors.hospital_rn} />
          </Field>
          <Field label={t('Date of birth (optional)', 'Tarikh lahir (pilihan)')} error={errors.date_of_birth} htmlFor="p-dob">
            <Input id="p-dob" type="date" value={form.date_of_birth ?? ''} onChange={(e) => set('date_of_birth', e.target.value)} invalid={!!errors.date_of_birth} />
          </Field>
          <Field label={t('Gender (optional)', 'Jantina (pilihan)')} htmlFor="p-gender">
            <Select id="p-gender" value={form.gender ?? ''} onChange={(e) => set('gender', (e.target.value || null) as PatientInput['gender'])}>
              <option value="">—</option>
              <option value="male">{t('Male', 'Lelaki')}</option>
              <option value="female">{t('Female', 'Perempuan')}</option>
            </Select>
          </Field>
          <Field label={t('Phone number', 'No. telefon')} required error={errors.phone} htmlFor="p-phone">
            <Input id="p-phone" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} invalid={!!errors.phone} />
          </Field>
          <Field label={t('Assigned discipline', 'Disiplin')} required error={errors.discipline_id} htmlFor="p-disc">
            <Select id="p-disc" value={form.discipline_id} onChange={(e) => set('discipline_id', e.target.value)} invalid={!!errors.discipline_id}>
              <option value="">{t('Select…', 'Pilih…')}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {disciplineName(d, lang)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('Diagnosis', 'Diagnosis')} required error={errors.diagnosis} htmlFor="p-diag">
              <Input id="p-diag" value={form.diagnosis} onChange={(e) => set('diagnosis', e.target.value)} invalid={!!errors.diagnosis} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('Additional clinical notes (optional)', 'Nota klinikal tambahan (pilihan)')} htmlFor="p-notes">
              <Textarea id="p-notes" value={form.clinical_notes ?? ''} onChange={(e) => set('clinical_notes', e.target.value)} />
            </Field>
          </div>
          <Field label={t('Patient status', 'Status pesakit')} htmlFor="p-status">
            <Select id="p-status" value={form.status} onChange={(e) => set('status', e.target.value as PatientInput['status'])}>
              {Object.entries(PATIENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v[lang]}
                </option>
              ))}
            </Select>
          </Field>
          <StaffNameInput id="p-staff" value={staff} onChange={setStaff} error={errors.staff} />
        </div>
      </div>
    </Modal>
  );
}
