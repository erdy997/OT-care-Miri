import type { Patient } from '@/types';

/** Remove separators, upper-case. Mirrors patients.ic_normalized in SQL. */
export function normalizeIC(ic: string): string {
  return ic.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/** Format a 12-digit MyKad as YYMMDD-PB-###G; leave others untouched. */
export function formatIC(ic: string): string {
  const n = normalizeIC(ic);
  if (/^\d{12}$/.test(n)) return `${n.slice(0, 6)}-${n.slice(6, 8)}-${n.slice(8)}`;
  return ic.trim().toUpperCase();
}

/** Mask an IC for general listings: 180412-00-0011 → ******-**-0011 */
export function maskIC(ic: string | null | undefined): string {
  if (!ic) return '';
  const n = normalizeIC(ic);
  if (n.length <= 4) return '*'.repeat(n.length);
  const last4 = n.slice(-4);
  if (/^\d{12}$/.test(n)) return `******-**-${last4}`;
  return `${'*'.repeat(Math.max(2, n.length - 4))}${last4}`;
}

export type ICValidation = { ok: true; formatted: string } | { ok: false; reason: 'required' | 'format' | 'mykad' };

/**
 * Accepts a 12-digit Malaysian MyKad / MyKid (dashes optional), or a passport /
 * other identity number (6–20 letters/digits) for non-citizens.
 */
export function validateIC(ic: string): ICValidation {
  const raw = ic.trim();
  if (!raw) return { ok: false, reason: 'required' };
  if (!/^[0-9A-Za-z -]{6,20}$/.test(raw)) return { ok: false, reason: 'format' };
  const n = normalizeIC(raw);
  if (/^\d+$/.test(n)) {
    if (n.length !== 12) return { ok: false, reason: 'mykad' };
    const mm = Number(n.slice(2, 4));
    const dd = Number(n.slice(4, 6));
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return { ok: false, reason: 'mykad' };
  } else if (n.length < 6) {
    return { ok: false, reason: 'format' };
  }
  return { ok: true, formatted: formatIC(raw) };
}

/** Derive date of birth from a MyKad (YYMMDD). Century guessed relative to `today`. */
export function dobFromMyKad(ic: string, today = new Date()): string | null {
  const n = normalizeIC(ic);
  if (!/^\d{12}$/.test(n)) return null;
  const yy = Number(n.slice(0, 2));
  const mm = n.slice(2, 4);
  const dd = n.slice(4, 6);
  const currentYY = today.getFullYear() % 100;
  const century = yy > currentYY ? 1900 : 2000;
  const iso = `${century + yy}-${mm}-${dd}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** Last digit of MyKad is odd for male, even for female. */
export function genderFromMyKad(ic: string): 'male' | 'female' | null {
  const n = normalizeIC(ic);
  if (!/^\d{12}$/.test(n)) return null;
  return Number(n.slice(-1)) % 2 === 1 ? 'male' : 'female';
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(bin|binti|bt|bte|b|a\/l|a\/p|anak|ak)\b\.?/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DuplicateMatch {
  patient: Pick<Patient, 'id' | 'full_name' | 'ic_number' | 'hospital_rn' | 'phone' | 'date_of_birth'>;
  reasons: Array<'ic' | 'hospital_rn' | 'name_dob' | 'name_phone'>;
  blocking: boolean;
}

/**
 * Finds existing patients that look like the one being registered.
 * IC or hospital-number matches are blocking (the database also rejects
 * them); name + DOB / name + phone matches are warnings.
 */
export function findPossibleDuplicates(
  candidate: { full_name: string; ic_number: string; hospital_rn?: string | null; phone?: string; date_of_birth?: string | null },
  existing: DuplicateMatch['patient'][],
  excludeId?: string,
): DuplicateMatch[] {
  const ic = normalizeIC(candidate.ic_number || '');
  const rn = (candidate.hospital_rn || '').trim().toUpperCase();
  const name = normalizeName(candidate.full_name || '');
  const phone = (candidate.phone || '').replace(/\D/g, '');
  const out: DuplicateMatch[] = [];
  for (const p of existing) {
    if (p.id === excludeId) continue;
    const reasons: DuplicateMatch['reasons'] = [];
    if (ic && normalizeIC(p.ic_number) === ic) reasons.push('ic');
    if (rn && p.hospital_rn && p.hospital_rn.trim().toUpperCase() === rn) reasons.push('hospital_rn');
    const sameName = name.length > 2 && normalizeName(p.full_name) === name;
    if (sameName && candidate.date_of_birth && p.date_of_birth === candidate.date_of_birth) reasons.push('name_dob');
    if (sameName && phone.length >= 7 && p.phone.replace(/\D/g, '') === phone) reasons.push('name_phone');
    if (reasons.length) out.push({ patient: p, reasons, blocking: reasons.includes('ic') || reasons.includes('hospital_rn') });
  }
  return out.sort((a, b) => Number(b.blocking) - Number(a.blocking));
}
