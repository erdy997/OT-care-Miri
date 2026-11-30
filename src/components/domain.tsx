import { useState, type ReactNode } from 'react';
import { Baby, Bone, Brain, Briefcase, Car, Check, Clock, Ban, RotateCcw, Scissors, Stethoscope, Users, User, X, type LucideIcon } from 'lucide-react';
import type { AppointmentStatus, AppointmentType, AttendanceStatus, Discipline } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUS_STYLES,
  APPOINTMENT_TYPE_LABELS,
  ATTENDANCE_LABELS,
  ATTENDANCE_STYLES,
  disciplineName,
} from '@/utils/labels';
import { Badge, Button, Field, Input, Modal, Textarea } from './ui';

const ICONS: Record<string, LucideIcon> = { Baby, Brain, Bone, Stethoscope, Scissors, Briefcase, Car };

export function DisciplineIcon({ discipline, className = 'h-4 w-4' }: { discipline?: Pick<Discipline, 'icon' | 'color'> | null; className?: string }) {
  const Icon = (discipline && ICONS[discipline.icon]) || Stethoscope;
  return <Icon className={className} style={{ color: discipline?.color }} aria-hidden />;
}

export function DisciplineBadge({ discipline, short }: { discipline?: Discipline | null; short?: boolean }) {
  const { lang } = useI18n();
  if (!discipline) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-800"
      style={{ boxShadow: `inset 0 0 0 1px ${discipline.color}` }}
    >
      <DisciplineIcon discipline={discipline} className="h-3.5 w-3.5" />
      {short ? discipline.code.replace(/_/g, ' ') : disciplineName(discipline, lang)}
    </span>
  );
}

export function AttendanceBadge({ status }: { status: AttendanceStatus | null | undefined }) {
  const { lang } = useI18n();
  if (!status) return null;
  return <Badge className={ATTENDANCE_STYLES[status]}>{ATTENDANCE_LABELS[status][lang]}</Badge>;
}

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const { lang } = useI18n();
  return <Badge className={APPOINTMENT_STATUS_STYLES[status]}>{APPOINTMENT_STATUS_LABELS[status][lang]}</Badge>;
}

export function TypeBadge({ type }: { type: AppointmentType }) {
  const { lang } = useI18n();
  return (
    <Badge className={type === 'group' ? 'bg-violet-50 text-violet-700 ring-violet-600/20' : 'bg-slate-50 text-slate-700 ring-slate-500/20'}>
      {type === 'group' ? <Users className="h-3 w-3" /> : <User className="h-3 w-3" />}
      {APPOINTMENT_TYPE_LABELS[type][lang]}
    </Badge>
  );
}

const ATT_BUTTONS: { status: AttendanceStatus; icon: LucideIcon; on: string }[] = [
  { status: 'present', icon: Check, on: 'bg-emerald-600 text-white border-emerald-600' },
  { status: 'absent', icon: X, on: 'bg-rose-600 text-white border-rose-600' },
  { status: 'pending', icon: Clock, on: 'bg-sky-600 text-white border-sky-600' },
];

/** One-click attendance controls for a single patient. */
export function AttendanceButtons({
  value,
  onChange,
  disabled,
  busy,
  patientName,
}: {
  value: AttendanceStatus;
  onChange: (s: AttendanceStatus) => void;
  disabled?: boolean;
  busy?: boolean;
  patientName?: string;
}) {
  const { lang } = useI18n();
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label={patientName ? `Attendance for ${patientName}` : 'Attendance'}>
      {ATT_BUTTONS.map(({ status, icon: Icon, on }) => {
        const active = value === status;
        return (
          <button
            key={status}
            type="button"
            disabled={disabled || busy}
            aria-pressed={active}
            title={ATTENDANCE_LABELS[status][lang]}
            onClick={() => !active && onChange(status)}
            className={`flex items-center gap-1 border-r border-slate-300 px-2 py-1 text-xs font-medium last:border-r-0 disabled:cursor-not-allowed disabled:opacity-60 ${
              active ? on : 'bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{ATTENDANCE_LABELS[status][lang]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Staff-name input with suggestions from the staff list; defaults to the acting staff. */
export function StaffNameInput({ value, onChange, error, label, id = 'staff-name' }: { value: string; onChange: (v: string) => void; error?: string; label?: string; id?: string }) {
  const { t } = useI18n();
  const { staff } = useAppData();
  return (
    <Field label={label ?? t('Recorded by (staff name)', 'Direkod oleh (nama staf)')} required error={error} htmlFor={id}>
      <Input id={id} list={`${id}-list`} value={value} onChange={(e) => onChange(e.target.value)} invalid={!!error} placeholder={t('Your name', 'Nama anda')} autoComplete="off" />
      <datalist id={`${id}-list`}>
        {staff.map((s) => (
          <option key={s.id} value={s.staff_name} />
        ))}
      </datalist>
    </Field>
  );
}

/** Confirmation dialog that can require a reason and staff name. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  requireReason,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  requireReason?: boolean;
  onConfirm: (reason: string, staff: string) => Promise<void>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const { actingStaff } = useAppData();
  const [reason, setReason] = useState('');
  const [staff, setStaff] = useState(actingStaff);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ reason?: string; staff?: string }>({});

  const submit = async () => {
    const e: typeof err = {};
    if (requireReason && reason.trim().length < 3) e.reason = t('Please give a reason.', 'Sila nyatakan sebab.');
    if (staff.trim().length < 2) e.staff = t('Enter your name for the record.', 'Masukkan nama anda untuk rekod.');
    setErr(e);
    if (e.reason || e.staff) return;
    setBusy(true);
    try {
      await onConfirm(reason.trim(), staff.trim());
      setReason('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('Back', 'Kembali')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={submit} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-sm text-slate-700">{message}</div>
        {children}
        {requireReason && (
          <Field label={t('Reason', 'Sebab')} required error={err.reason} htmlFor="confirm-reason">
            <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} invalid={!!err.reason} />
          </Field>
        )}
        <StaffNameInput id="confirm-staff" value={staff} onChange={setStaff} error={err.staff} />
      </div>
    </Modal>
  );
}

export function StatusIcon({ status }: { status: AppointmentStatus }) {
  if (status === 'cancelled') return <Ban className="h-3.5 w-3.5" />;
  if (status === 'rescheduled') return <RotateCcw className="h-3.5 w-3.5" />;
  return null;
}
