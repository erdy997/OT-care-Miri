// Converts Supabase / PostgreSQL errors into safe, friendly messages.
// Raw database details are never shown to the user.

interface PgLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

type Tx = (en: string, ms: string) => string;
const defaultTx: Tx = (en) => en;

export function friendlyError(err: unknown, t: Tx = defaultTx): string {
  const e = (err ?? {}) as PgLikeError;
  const msg = e.message ?? (err instanceof Error ? err.message : String(err ?? ''));

  if (msg.startsWith('GROUP_LIMIT')) return t('A group appointment can have at most 4 patients.', 'Temujanji berkumpulan maksimum 4 pesakit.');
  if (msg.startsWith('INDIVIDUAL_LIMIT')) return t('An individual appointment can have only 1 patient.', 'Temujanji individu hanya untuk seorang pesakit.');
  if (msg.startsWith('DUPLICATE_MEMBER')) return t('The same patient was selected more than once.', 'Pesakit yang sama dipilih lebih sekali.');
  if (msg.startsWith('APPOINTMENT_INACTIVE')) return t('Attendance cannot be marked for a cancelled or rescheduled appointment.', 'Kehadiran tidak boleh direkod untuk temujanji yang dibatalkan atau dijadual semula.');
  if (msg.startsWith('INVALID_STATE')) return t('Only scheduled appointments can be rescheduled.', 'Hanya temujanji berjadual boleh dijadual semula.');
  if (msg.startsWith('REASON_REQUIRED')) return t('Please give a reason.', 'Sila nyatakan sebab.');
  if (msg.startsWith('NO_PATIENTS')) return t('Select at least one patient.', 'Pilih sekurang-kurangnya seorang pesakit.');
  if (msg.startsWith('NOT_AUTHORISED') || e.code === '42501')
    return t('Your account is not authorised for this action.', 'Akaun anda tidak dibenarkan untuk tindakan ini.');

  if (e.code === '23505') {
    const d = `${msg} ${e.details ?? ''}`;
    if (d.includes('ux_patients_ic')) return t('A patient with this IC number is already registered.', 'Pesakit dengan No. KP ini telah didaftarkan.');
    if (d.includes('ux_patients_hospital_rn')) return t('A patient with this hospital registration number already exists.', 'Pesakit dengan No. Pendaftaran Hospital ini telah wujud.');
    if (d.includes('ux_staff_attribution_name')) return t('This staff name already exists.', 'Nama staf ini telah wujud.');
    if (d.includes('ux_appointment_patient')) return t('This patient is already in the appointment.', 'Pesakit ini sudah ada dalam temujanji.');
    return t('This record already exists.', 'Rekod ini telah wujud.');
  }
  if (e.code === '23514') return t('Some values are not valid. Please check the form.', 'Sesetengah nilai tidak sah. Sila semak borang.');
  if (e.code === '23503') return t('This record is linked to other records and cannot be changed this way.', 'Rekod ini berkait dengan rekod lain dan tidak boleh diubah begini.');
  if (e.code === 'PGRST301' || /JWT|token/i.test(msg)) return t('Your session has expired. Please sign in again.', 'Sesi anda telah tamat. Sila log masuk semula.');
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return t('Cannot reach the server. Check your connection.', 'Tidak dapat menghubungi pelayan. Semak sambungan anda.');
  if (/Invalid login credentials/i.test(msg)) return t('Incorrect email or password.', 'E-mel atau kata laluan salah.');
  return t('Something went wrong. Please try again.', 'Ralat berlaku. Sila cuba lagi.');
}
