import { useEffect, useState } from 'react';
import { Copy, Link2, Save, ShieldAlert, UserPlus } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAuth } from '@/hooks/useAuth';
import { useAsync } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, ErrorBox, Field, Input, Spinner } from '@/components/ui';
import { DisciplineBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { saveSetting } from '@/services/settings';
import { addStaff, listStaff, setStaffActive } from '@/services/staff';
import { listAuditLogs } from '@/services/audit';
import { signIn } from '@/services/auth';
import { buildClinicLink } from '@/services/clinicLink';
import { friendlyError } from '@/utils/errors';
import { formatTimestamp, timeToMinutes } from '@/utils/time';

const DAYS: [number, string, string][] = [
  [1, 'Mon', 'Isn'],
  [2, 'Tue', 'Sel'],
  [3, 'Wed', 'Rab'],
  [4, 'Thu', 'Kha'],
  [5, 'Fri', 'Jum'],
  [6, 'Sat', 'Sab'],
  [7, 'Sun', 'Ahd'],
];

export default function SettingsPage() {
  const { t, lang } = useI18n();
  const { settings, refresh, actingStaff, setActingStaff, disciplines } = useAppData();
  const { email } = useAuth();
  const toast = useToast();
  const [start, setStart] = useState(settings.operating_hours.start);
  const [end, setEnd] = useState(settings.operating_hours.end);
  const [days, setDays] = useState<number[]>(settings.working_days);
  const [slot, setSlot] = useState(settings.slot_minutes);
  const [durI, setDurI] = useState(settings.default_duration.individual);
  const [durG, setDurG] = useState(settings.default_duration.group);
  const [saving, setSaving] = useState(false);
  const staff = useAsync(() => listStaff(true), []);
  const audit = useAsync(() => listAuditLogs({ limit: 50 }), []);
  const [newName, setNewName] = useState('');
  const [newDesig, setNewDesig] = useState('');
  const [linkPw, setLinkPw] = useState('');
  const [clinicLink, setClinicLink] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);

  const makeLink = async () => {
    if (!email || !linkPw) return toast('error', t('Enter the unit account password.', 'Masukkan kata laluan akaun unit.'));
    setLinkBusy(true);
    try {
      await signIn(email, linkPw); // confirms the password is correct
      setClinicLink(buildClinicLink(email, linkPw));
      setLinkPw('');
    } catch {
      toast('error', t('That password is not correct.', 'Kata laluan itu tidak betul.'));
    } finally {
      setLinkBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(clinicLink);
      toast('success', t('Clinic link copied.', 'Pautan klinik disalin.'));
    } catch {
      toast('error', t('Copy failed. Select the link and copy it manually.', 'Gagal menyalin. Pilih pautan dan salin secara manual.'));
    }
  };

  useEffect(() => {
    setStart(settings.operating_hours.start);
    setEnd(settings.operating_hours.end);
    setDays(settings.working_days);
    setSlot(settings.slot_minutes);
    setDurI(settings.default_duration.individual);
    setDurG(settings.default_duration.group);
  }, [settings]);

  const saveSchedule = async () => {
    if (!start || !end || timeToMinutes(end) <= timeToMinutes(start)) return toast('error', t('Closing time must be after opening time.', 'Waktu tutup mesti selepas waktu buka.'));
    if (![10, 15, 20, 30, 60].includes(slot)) return toast('error', t('Choose a valid slot length.', 'Pilih tempoh slot yang sah.'));
    if (durI < 5 || durI > 480 || durG < 5 || durG > 480) return toast('error', t('Durations must be between 5 and 480 minutes.', 'Tempoh mesti antara 5 dan 480 minit.'));
    if (!days.length) return toast('error', t('Select at least one working day.', 'Pilih sekurang-kurangnya satu hari bekerja.'));
    setSaving(true);
    try {
      await saveSetting('operating_hours', { start, end }, actingStaff);
      await saveSetting('working_days', [...days].sort(), actingStaff);
      await saveSetting('slot_minutes', slot, actingStaff);
      await saveSetting('default_duration', { individual: durI, group: durG }, actingStaff);
      await refresh();
      toast('success', t('Settings saved.', 'Tetapan disimpan.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    } finally {
      setSaving(false);
    }
  };

  const add = async () => {
    if (newName.trim().length < 2) return toast('error', t('Enter a staff name.', 'Masukkan nama staf.'));
    try {
      await addStaff(newName, newDesig);
      setNewName('');
      setNewDesig('');
      await staff.reload();
      await refresh();
      toast('success', t('Staff name added.', 'Nama staf ditambah.'));
    } catch (e) {
      toast('error', friendlyError(e, t));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t('Settings', 'Tetapan')} />

      <Card title={t('Operating hours & appointment durations', 'Waktu operasi & tempoh temujanji')}>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label={t('Opening time', 'Waktu buka')} htmlFor="s-start">
            <Input id="s-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label={t('Closing time', 'Waktu tutup')} htmlFor="s-end">
            <Input id="s-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label={t('Time slot (min)', 'Slot masa (minit)')} htmlFor="s-slot">
            <select id="s-slot" className="input" value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
              {[10, 15, 20, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Individual duration (min)', 'Tempoh individu (minit)')} htmlFor="s-di">
            <Input id="s-di" type="number" min={5} max={480} value={durI} onChange={(e) => setDurI(Number(e.target.value))} />
          </Field>
          <Field label={t('Group duration (min)', 'Tempoh kumpulan (minit)')} htmlFor="s-dg">
            <Input id="s-dg" type="number" min={5} max={480} value={durG} onChange={(e) => setDurG(Number(e.target.value))} />
          </Field>
        </div>
        <div className="mt-3">
          <p className="label">{t('Working days', 'Hari bekerja')}</p>
          <div className="flex flex-wrap gap-2">
            {DAYS.map(([n, en, ms]) => (
              <label key={n} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${days.includes(n) ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-300 text-slate-600'}`}>
                <input type="checkbox" className="sr-only" checked={days.includes(n)} onChange={(e) => setDays((d) => (e.target.checked ? [...d, n] : d.filter((x) => x !== n)))} />
                {lang === 'ms' ? ms : en}
              </label>
            ))}
          </div>
        </div>
        <Button className="mt-4" icon={<Save className="h-4 w-4" />} loading={saving} onClick={saveSchedule}>
          {t('Save settings', 'Simpan tetapan')}
        </Button>
        <p className="mt-2 text-xs text-slate-500">{t('All times use Asia/Kuching (UTC+8).', 'Semua masa menggunakan Asia/Kuching (UTC+8).')}</p>
      </Card>

      <Card title={t('Staff names (for attribution)', 'Nama staf (untuk atribusi)')}>
        <p className="mb-3 text-sm text-slate-600">
          {t('Current device is recording changes as', 'Peranti ini merekod perubahan sebagai')} <span className="font-semibold">{actingStaff || '—'}</span>.{' '}
          <button className="text-teal-700 underline" onClick={() => setActingStaff('')}>
            {t('Change', 'Tukar')}
          </button>
        </p>
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input placeholder={t('Staff name', 'Nama staf')} value={newName} onChange={(e) => setNewName(e.target.value)} aria-label={t('Staff name', 'Nama staf')} />
          <Input placeholder={t('Designation (optional)', 'Jawatan (pilihan)')} value={newDesig} onChange={(e) => setNewDesig(e.target.value)} aria-label={t('Designation', 'Jawatan')} />
          <Button icon={<UserPlus className="h-4 w-4" />} onClick={add}>
            {t('Add', 'Tambah')}
          </Button>
        </div>
        {staff.loading && !staff.data ? (
          <Spinner />
        ) : staff.error ? (
          <ErrorBox message={friendlyError(staff.error, t)} />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {(staff.data ?? []).map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className={`flex-1 ${s.is_active ? '' : 'text-slate-400 line-through'}`}>
                  {s.staff_name} {s.designation && <span className="text-xs text-slate-500">· {s.designation}</span>}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await setStaffActive(s.id, !s.is_active);
                      await staff.reload();
                      await refresh();
                    } catch (e) {
                      toast('error', friendlyError(e, t));
                    }
                  }}
                >
                  {s.is_active ? t('Deactivate', 'Nyahaktif') : t('Activate', 'Aktifkan')}
                </Button>
              </li>
            ))}
            {staff.data?.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t('No staff names yet.', 'Belum ada nama staf.')}</li>}
          </ul>
        )}
      </Card>

      <Card title={t('Disciplines', 'Disiplin')}>
        <div className="flex flex-wrap gap-2">
          {disciplines.map((d) => (
            <DisciplineBadge key={d.id} discipline={d} />
          ))}
        </div>
      </Card>

      <Card title={<h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900"><ShieldAlert className="h-4 w-4 text-amber-600" /> {t('Security & accountability', 'Keselamatan & akauntabiliti')}</h2>}>
        <div className="space-y-2 text-sm text-slate-700">
          <p>
            {t('Signed in as', 'Log masuk sebagai')} <span className="font-medium">{email}</span> <Badge className="ml-1 bg-amber-50 text-amber-800 ring-amber-600/20">{t('Shared unit account', 'Akaun unit dikongsi')}</Badge>
          </p>
          <p>
            {t(
              'Shared login limitation: everyone uses the same account, so the database can only prove that "the unit account" made a change. The staff name recorded with each change is self-declared and cannot be verified. For formal staff-level accountability, Hospital Miri should move to individual accounts — the database already supports this (add users to authorised_users and link them in staff_attribution).',
              'Had log masuk dikongsi: semua orang menggunakan akaun yang sama, jadi pangkalan data hanya boleh membuktikan "akaun unit" membuat perubahan. Nama staf yang direkod diisytiharkan sendiri dan tidak boleh disahkan. Untuk akauntabiliti peringkat staf yang formal, Hospital Miri patut beralih kepada akaun individu — pangkalan data sudah menyokongnya.',
            )}
          </p>
          <p>{t('Always log out on shared computers. Sessions expire automatically according to Supabase Auth settings.', 'Sentiasa log keluar pada komputer dikongsi. Sesi tamat secara automatik mengikut tetapan Supabase Auth.')}</p>
          <p className="font-medium text-amber-800">{t('Pre-production system: requires approval by Hospital Miri ICT and hospital management before use with real patient data.', 'Sistem pra-pengeluaran: memerlukan kelulusan ICT Hospital Miri dan pengurusan hospital sebelum digunakan dengan data pesakit sebenar.')}</p>
        </div>
      </Card>

      <Card title={<h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900"><Link2 className="h-4 w-4 text-teal-700" /> {t('Clinic link (open without signing in)', 'Pautan klinik (buka tanpa log masuk)')}</h2>}>
        <div className="space-y-3 text-sm text-slate-700">
          <p>
            {t(
              'Staff who open this link are signed in automatically and stay signed in on that device. Treat the link like the password: share it only with unit staff through a private channel. To cancel all links, change the unit account password in Supabase, then make a new link here.',
              'Staf yang membuka pautan ini akan log masuk secara automatik dan kekal log masuk pada peranti itu. Anggap pautan ini seperti kata laluan: kongsi hanya dengan staf unit melalui saluran peribadi. Untuk membatalkan semua pautan, tukar kata laluan akaun unit dalam Supabase, kemudian buat pautan baharu di sini.',
            )}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('Unit account password', 'Kata laluan akaun unit')} htmlFor="link-pw">
              <Input id="link-pw" type="password" autoComplete="current-password" value={linkPw} onChange={(e) => setLinkPw(e.target.value)} />
            </Field>
            <Button icon={<Link2 className="h-4 w-4" />} loading={linkBusy} onClick={() => void makeLink()}>
              {t('Make clinic link', 'Buat pautan klinik')}
            </Button>
          </div>
          {clinicLink && (
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label={t('Clinic link', 'Pautan klinik')} readOnly value={clinicLink} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1" />
              <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => void copyLink()}>
                {t('Copy', 'Salin')}
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card title={t('Recent audit log', 'Log audit terkini')} bodyClass="p-0">
        {audit.loading && !audit.data ? (
          <Spinner />
        ) : audit.error ? (
          <div className="p-4">
            <ErrorBox message={friendlyError(audit.error, t)} />
          </div>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="min-w-full divide-y divide-slate-100 text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="th">{t('When', 'Bila')}</th>
                  <th className="th">{t('Table', 'Jadual')}</th>
                  <th className="th">{t('Action', 'Tindakan')}</th>
                  <th className="th">{t('Staff', 'Staf')}</th>
                  <th className="th">{t('Fields / reason', 'Medan / sebab')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(audit.data ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="td whitespace-nowrap text-xs">{formatTimestamp(l.created_at)}</td>
                    <td className="td text-xs">{l.table_name}</td>
                    <td className="td text-xs">{l.action}</td>
                    <td className="td text-xs">{l.staff_name ?? '—'}</td>
                    <td className="td text-xs">
                      {(l.changed_fields ?? []).filter((f) => !f.endsWith('_by_staff')).join(', ')}
                      {l.reason ? ` · “${l.reason}”` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
