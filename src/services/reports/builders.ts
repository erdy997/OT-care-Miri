// Pure report builders (no network): turn already-loaded rows into a PDF
// document or an Excel workbook. Kept separate so they can be unit tested.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import type { Appointment, AppointmentType, AppSettings, AttendanceDetail, AttendanceStatus, Discipline, Patient } from '@/types';
import { attendanceRate, countAttendance, formatRate } from '@/utils/attendance';
import { disciplineStats, monthlyTrend } from '@/utils/stats';
import { maskIC } from '@/utils/patients';
import { formatDateLong, formatDateShort, formatTimestamp, shortTime, timeToMinutes, type Lang } from '@/utils/time';
import { APPOINTMENT_STATUS_LABELS, APPOINTMENT_TYPE_LABELS, ATTENDANCE_LABELS, disciplineName } from '@/utils/labels';

export interface ReportFilters {
  from: string;
  to: string;
  disciplineId?: string;
  type?: AppointmentType;
  attendance?: AttendanceStatus;
  therapist?: string;
  /** Show full IC numbers instead of masked ones. Default false. */
  fullIC?: boolean;
}

export interface ReportData {
  filters: ReportFilters;
  appointments: Appointment[];
  attendance: AttendanceDetail[];
}

export type PdfReportKind =
  | 'daily_schedule'
  | 'weekly_schedule'
  | 'monthly_schedule'
  | 'monthly_attendance'
  | 'discipline'
  | 'absent_list'
  | 'group';

export type ExcelReportKind = 'appointments' | 'attendance' | 'discipline_summary' | 'monthly_stats';

type Tx = (en: string, ms: string) => string;
const tx = (lang: Lang): Tx => (en, ms) => (lang === 'ms' ? ms : en);

export const PDF_TITLES: Record<PdfReportKind, [string, string]> = {
  daily_schedule: ['Daily Appointment Schedule', 'Jadual Temujanji Harian'],
  weekly_schedule: ['Weekly Appointment Schedule', 'Jadual Temujanji Mingguan'],
  monthly_schedule: ['Monthly Appointment Schedule', 'Jadual Temujanji Bulanan'],
  monthly_attendance: ['Monthly Attendance Report', 'Laporan Kehadiran Bulanan'],
  discipline: ['Discipline Performance Report', 'Laporan Prestasi Disiplin'],
  absent_list: ['Absent Patient List', 'Senarai Pesakit Tidak Hadir'],
  group: ['Group Appointment Report', 'Laporan Temujanji Berkumpulan'],
};

export const EXCEL_TITLES: Record<ExcelReportKind, [string, string]> = {
  appointments: ['Full Appointment List', 'Senarai Penuh Temujanji'],
  attendance: ['Attendance Records', 'Rekod Kehadiran'],
  discipline_summary: ['Discipline Summary', 'Ringkasan Disiplin'],
  monthly_stats: ['Monthly Statistics', 'Statistik Bulanan'],
};

/** Standard PDF fonts are Latin-1 only; replace typographic characters. */
export function pdfText(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
}

export function periodLabel(f: Pick<ReportFilters, 'from' | 'to'>, lang: Lang): string {
  return f.from === f.to ? formatDateLong(f.from, lang) : `${formatDateLong(f.from, lang)} - ${formatDateLong(f.to, lang)}`;
}

export function filterSummary(f: ReportFilters, disciplines: Discipline[], lang: Lang): string {
  const t = tx(lang);
  const parts: string[] = [];
  const d = disciplines.find((x) => x.id === f.disciplineId);
  parts.push(`${t('Discipline', 'Disiplin')}: ${d ? disciplineName(d, lang) : t('All', 'Semua')}`);
  parts.push(`${t('Type', 'Jenis')}: ${f.type ? APPOINTMENT_TYPE_LABELS[f.type][lang] : t('All', 'Semua')}`);
  if (f.attendance) parts.push(`${t('Attendance', 'Kehadiran')}: ${ATTENDANCE_LABELS[f.attendance][lang]}`);
  if (f.therapist) parts.push(`${t('Therapist', 'Jurupulih')}: ${f.therapist}`);
  return parts.join('  |  ');
}

export function reportFileName(base: string, f: Pick<ReportFilters, 'from' | 'to'>, ext: 'pdf' | 'xlsx'): string {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return `ot-care_${slug}_${f.from}${f.to !== f.from ? `_to_${f.to}` : ''}.${ext}`;
}

/** Apply the attendance-status filter to appointments (any member matches). */
export function applyAppointmentFilters(appts: Appointment[], f: ReportFilters): Appointment[] {
  return appts.filter((a) => (!f.attendance || a.members.some((m) => m.attendance?.status === f.attendance)) && (!f.type || a.appointment_type === f.type));
}

function ic(v: string, f: ReportFilters) {
  return f.fullIC ? v : maskIC(v);
}

// ---------------------------------------------------------------- PDF

interface PdfCtx {
  doc: jsPDF;
  title: string;
  lang: Lang;
  settings: AppSettings;
  filters: ReportFilters;
  disciplines: Discipline[];
  generatedAt: Date;
}

const NAVY: [number, number, number] = [21, 43, 82];
const TEAL: [number, number, number] = [13, 129, 121];
const HEADER_H = 40;

function drawHeader(c: PdfCtx) {
  const { doc } = c;
  const w = doc.internal.pageSize.getWidth();
  const t = tx(c.lang);
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(pdfText(c.settings.hospital_name || 'HOSPITAL MIRI'), w / 2, 12, { align: 'center' });
  doc.setFontSize(10);
  doc.text(pdfText(c.settings.unit_name || 'OCCUPATIONAL THERAPY UNIT'), w / 2, 17.5, { align: 'center' });
  doc.setFontSize(12);
  doc.setTextColor(...TEAL);
  doc.text(pdfText(c.title.toUpperCase()), w / 2, 24.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  doc.text(pdfText(`${t('Reporting period', 'Tempoh laporan')}: ${periodLabel(c.filters, c.lang)}`), 14, 31);
  doc.text(pdfText(`${t('Generated', 'Dijana')}: ${formatTimestamp(c.generatedAt.toISOString())} (Asia/Kuching)`), w - 14, 31, { align: 'right' });
  doc.text(pdfText(filterSummary(c.filters, c.disciplines, c.lang)), 14, 35.5);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(14, 37.5, w - 14, 37.5);
}

function drawFooters(c: PdfCtx) {
  const { doc } = c;
  const t = tx(c.lang);
  const n = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(pdfText(t('OT CARE - Hospital Miri | CONFIDENTIAL: contains patient information', 'OT CARE - Hospital Miri | SULIT: mengandungi maklumat pesakit')), 14, h - 7);
    doc.text(pdfText(`${t('Page', 'Muka surat')} ${i} ${t('of', 'daripada')} ${n}`), w - 14, h - 7, { align: 'right' });
  }
}

function table(c: PdfCtx, head: string[], body: (string | number)[][], opts: { startY?: number; title?: string; emptyText?: string } = {}) {
  const { doc } = c;
  let y = opts.startY ?? ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? HEADER_H) + 6;
  if (y > doc.internal.pageSize.getHeight() - 30) {
    doc.addPage();
    drawHeader(c);
    y = HEADER_H + 4;
  }
  if (opts.title) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...NAVY);
    doc.text(pdfText(opts.title), 14, y);
    y += 2.5;
  }
  const rows = body.length ? body.map((r) => r.map((v) => pdfText(String(v)))) : [[pdfText(opts.emptyText ?? tx(c.lang)('No records for the selected filters.', 'Tiada rekod untuk penapis dipilih.')), ...head.slice(1).map(() => '')]];
  autoTable(doc, {
    startY: y,
    head: [head.map(pdfText)],
    body: rows,
    margin: { top: HEADER_H + 4, left: 14, right: 14, bottom: 14 },
    styles: { fontSize: 8, cellPadding: 1.6, lineColor: [220, 224, 230], lineWidth: 0.1, textColor: [30, 30, 30], valign: 'top' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    didDrawPage: () => drawHeader(c),
  });
}

function scheduleRows(c: PdfCtx, appts: Appointment[], withDate: boolean): (string | number)[][] {
  const { lang, filters } = c;
  return appts.map((a) => {
    const row: (string | number)[] = [];
    if (withDate) row.push(formatDateShort(a.appointment_date));
    row.push(
      `${shortTime(a.start_time)}-${shortTime(a.end_time)}`,
      disciplineName(a.discipline, lang),
      APPOINTMENT_TYPE_LABELS[a.appointment_type][lang] + (a.title ? `\n${a.title}` : ''),
      a.members.map((m, i) => `${i + 1}. ${m.patient.full_name} (${ic(m.patient.ic_number, filters)})`).join('\n') || '-',
      a.members.map((m) => (m.attendance ? ATTENDANCE_LABELS[m.attendance.status][lang] : '-')).join('\n') || '-',
      a.therapist_name,
      APPOINTMENT_STATUS_LABELS[a.status][lang],
    );
    return row;
  });
}

export function buildPdf(
  kind: PdfReportKind,
  data: ReportData,
  settings: AppSettings,
  lang: Lang,
  disciplines: Discipline[],
  generatedAt = new Date(),
): jsPDF {
  const t = tx(lang);
  const landscape = kind !== 'discipline';
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setProperties({ title: `OT CARE - ${PDF_TITLES[kind][0]}`, subject: 'Hospital Miri Occupational Therapy Unit', creator: 'OT CARE' });
  const c: PdfCtx = { doc, title: PDF_TITLES[kind][lang === 'ms' ? 1 : 0], lang, settings, filters: data.filters, disciplines, generatedAt };
  drawHeader(c);
  const f = data.filters;
  const appts = applyAppointmentFilters(data.appointments, f).slice().sort((a, b) => (a.appointment_date + a.start_time).localeCompare(b.appointment_date + b.start_time));
  const att = data.attendance.filter((r) => (!f.attendance || r.attendance_status === f.attendance) && (!f.type || r.appointment_type === f.type));
  const schedHead = [t('Time', 'Masa'), t('Discipline', 'Disiplin'), t('Type / title', 'Jenis / tajuk'), t('Patient(s)', 'Pesakit'), t('Attendance', 'Kehadiran'), t('Therapist', 'Jurupulih'), t('Status', 'Status')];

  switch (kind) {
    case 'daily_schedule':
    case 'weekly_schedule':
    case 'monthly_schedule': {
      if (kind === 'daily_schedule') {
        table(c, schedHead, scheduleRows(c, appts, false), { startY: HEADER_H + 3 });
      } else {
        const dates = Array.from(new Set(appts.map((a) => a.appointment_date)));
        if (!dates.length) table(c, [t('Date', 'Tarikh'), ...schedHead], [], { startY: HEADER_H + 3 });
        dates.forEach((d, i) =>
          table(c, schedHead, scheduleRows(c, appts.filter((a) => a.appointment_date === d), false), {
            startY: i === 0 ? HEADER_H + 7 : undefined,
            title: `${formatDateLong(d, lang)} (${appts.filter((a) => a.appointment_date === d).length})`,
          }),
        );
      }
      const counts = countAttendance(appts.flatMap((a) => a.members.map((m) => m.attendance?.status ?? 'pending')));
      table(
        c,
        [t('Summary', 'Ringkasan'), t('Value', 'Nilai')],
        [
          [t('Appointments', 'Temujanji'), appts.length],
          [t('Individual / group', 'Individu / berkumpulan'), `${appts.filter((a) => a.appointment_type === 'individual').length} / ${appts.filter((a) => a.appointment_type === 'group').length}`],
          [t('Patient slots', 'Slot pesakit'), counts.total],
          [t('Present / absent / pending', 'Hadir / tidak hadir / belum'), `${counts.present} / ${counts.absent} / ${counts.pending}`],
        ],
      );
      break;
    }
    case 'monthly_attendance': {
      const stats = disciplineStats(disciplines.filter((d) => !f.disciplineId || d.id === f.disciplineId), [], att);
      const all = countAttendance(att.map((r) => r.attendance_status));
      table(
        c,
        [t('Discipline', 'Disiplin'), t('Records', 'Rekod'), t('Present', 'Hadir'), t('Absent', 'Tidak hadir'), t('Pending', 'Belum'), t('Cancelled', 'Batal'), t('Rescheduled', 'Dijadual semula'), t('Rate', 'Kadar')],
        [
          ...stats.map((s) => [disciplineName(s.discipline, lang), s.attendance.total, s.attendance.present, s.attendance.absent, s.attendance.pending, s.attendance.cancelled, s.attendance.rescheduled, formatRate(s.rate)]),
          [t('TOTAL', 'JUMLAH'), all.total, all.present, all.absent, all.pending, all.cancelled, all.rescheduled, formatRate(attendanceRate(all))],
        ],
        { startY: HEADER_H + 3, title: t('Summary by discipline', 'Ringkasan mengikut disiplin') },
      );
      table(c, [t('Date', 'Tarikh'), t('Time', 'Masa'), t('Patient', 'Pesakit'), t('IC', 'No. KP'), t('Discipline', 'Disiplin'), t('Type', 'Jenis'), t('Therapist', 'Jurupulih'), t('Attendance', 'Kehadiran'), t('Recorded by', 'Direkod oleh')], att.map((r) => [formatDateShort(r.appointment_date), `${shortTime(r.start_time)}-${shortTime(r.end_time)}`, r.patient_name, ic(r.ic_number, f), lang === 'ms' ? r.discipline_name_ms : r.discipline_name_en, APPOINTMENT_TYPE_LABELS[r.appointment_type][lang], r.therapist_name, ATTENDANCE_LABELS[r.attendance_status][lang], r.marked_by_staff ?? '']), {
        title: t('Attendance records', 'Rekod kehadiran'),
      });
      addMethodNote(c);
      break;
    }
    case 'discipline': {
      const list = disciplines.filter((d) => !f.disciplineId || d.id === f.disciplineId);
      const stats = disciplineStats(list, appts.filter((a) => a.status === 'scheduled' || a.status === 'completed'), att);
      table(
        c,
        [t('Discipline', 'Disiplin'), t('Appts', 'Temujanji'), t('Indiv.', 'Indiv.'), t('Group', 'Kump.'), t('Present', 'Hadir'), t('Absent', 'T. hadir'), t('Pending', 'Belum'), t('Rate', 'Kadar'), t('Patients seen', 'Pesakit hadir')],
        stats.map((s) => [disciplineName(s.discipline, lang), s.appointments, s.individual, s.group, s.attendance.present, s.attendance.absent, s.attendance.pending, formatRate(s.rate), s.patientsSeen]),
        { startY: HEADER_H + 3 },
      );
      const cancelled = appts.filter((a) => a.status === 'cancelled').length;
      const resched = appts.filter((a) => a.status === 'rescheduled').length;
      table(c, [t('Other', 'Lain-lain'), t('Count', 'Bilangan')], [
        [t('Cancelled appointments', 'Temujanji dibatalkan'), cancelled],
        [t('Rescheduled appointments', 'Temujanji dijadual semula'), resched],
      ]);
      addMethodNote(c);
      break;
    }
    case 'absent_list': {
      const absent = data.attendance.filter((r) => r.attendance_status === 'absent' && (!f.type || r.appointment_type === f.type));
      table(
        c,
        [t('Date', 'Tarikh'), t('Time', 'Masa'), t('Patient', 'Pesakit'), t('IC', 'No. KP'), t('Hospital no.', 'No. hospital'), t('Phone', 'Telefon'), t('Discipline', 'Disiplin'), t('Therapist', 'Jurupulih'), t('Remarks', 'Catatan')],
        absent.map((r) => [formatDateShort(r.appointment_date), `${shortTime(r.start_time)}-${shortTime(r.end_time)}`, r.patient_name, ic(r.ic_number, f), r.hospital_rn ?? '', r.phone, lang === 'ms' ? r.discipline_name_ms : r.discipline_name_en, r.therapist_name, r.remarks ?? '']),
        { startY: HEADER_H + 3 },
      );
      table(c, [t('Total absent', 'Jumlah tidak hadir'), String(absent.length)], []);
      break;
    }
    case 'group': {
      const groups = appts.filter((a) => a.appointment_type === 'group');
      if (!groups.length) table(c, [t('Group appointments', 'Temujanji berkumpulan')], [], { startY: HEADER_H + 3 });
      groups.forEach((a, i) => {
        table(
          c,
          ['#', t('Patient', 'Pesakit'), t('IC', 'No. KP'), t('Attendance', 'Kehadiran'), t('Individual notes', 'Nota individu')],
          a.members.map((m, j) => [String.fromCharCode(65 + j), m.patient.full_name, ic(m.patient.ic_number, f), m.attendance ? ATTENDANCE_LABELS[m.attendance.status][lang] : '-', m.individual_notes ?? '']),
          {
            startY: i === 0 ? HEADER_H + 7 : undefined,
            title: `${formatDateShort(a.appointment_date)} ${shortTime(a.start_time)}-${shortTime(a.end_time)} | ${disciplineName(a.discipline, lang)} | ${a.title ?? a.appointment_code} | ${a.therapist_name} | ${APPOINTMENT_STATUS_LABELS[a.status][lang]}${a.planning?.main_focus ? ` | ${t('Focus', 'Fokus')}: ${a.planning.main_focus}` : ''}`,
          },
        );
      });
      break;
    }
  }
  drawFooters(c);
  return doc;
}

function addMethodNote(c: PdfCtx) {
  const t = tx(c.lang);
  const y = ((c.doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? HEADER_H) + 6;
  c.doc.setFont('helvetica', 'italic');
  c.doc.setFontSize(7.5);
  c.doc.setTextColor(90, 90, 90);
  c.doc.text(
    pdfText(t('Attendance rate = Present / (Present + Absent) x 100. Cancelled, rescheduled and pending records are excluded. Each group member is counted separately.', 'Kadar kehadiran = Hadir / (Hadir + Tidak hadir) x 100. Rekod dibatalkan, dijadual semula dan belum direkod dikecualikan. Setiap ahli kumpulan dikira berasingan.')),
    14,
    Math.min(y, c.doc.internal.pageSize.getHeight() - 16),
    { maxWidth: c.doc.internal.pageSize.getWidth() - 28 },
  );
}

export function buildPatientHistoryPdf(
  patient: Patient,
  rows: { appointment: Appointment; attendance: { status: AttendanceStatus; marked_at: string | null; marked_by_staff: string | null } | null; individual_notes: string | null }[],
  disciplineById: Map<string, Discipline>,
  settings: AppSettings,
  lang: Lang,
  generatedAt = new Date(),
): jsPDF {
  const t = tx(lang);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const dates = rows.map((r) => r.appointment.appointment_date).sort();
  const filters: ReportFilters = { from: dates[0] ?? generatedAt.toISOString().slice(0, 10), to: dates[dates.length - 1] ?? generatedAt.toISOString().slice(0, 10), fullIC: true };
  const c: PdfCtx = { doc, title: t('Patient Attendance History', 'Sejarah Kehadiran Pesakit'), lang, settings, filters, disciplines: [], generatedAt };
  drawHeader(c);
  const counts = countAttendance(rows.map((r) => r.attendance?.status ?? 'pending'));
  table(
    c,
    [t('Patient', 'Pesakit'), t('IC', 'No. KP'), t('Hospital no.', 'No. hospital'), t('Discipline', 'Disiplin'), t('Diagnosis', 'Diagnosis'), t('Attendance rate', 'Kadar kehadiran')],
    [[patient.full_name, patient.ic_number, patient.hospital_rn ?? '', disciplineName(disciplineById.get(patient.discipline_id), lang), patient.diagnosis, `${formatRate(attendanceRate(counts))} (${counts.present}/${counts.present + counts.absent})`]],
    { startY: HEADER_H + 3 },
  );
  table(
    c,
    [t('Date', 'Tarikh'), t('Time', 'Masa'), t('Discipline', 'Disiplin'), t('Type', 'Jenis'), t('Therapist', 'Jurupulih'), t('Appointment', 'Temujanji'), t('Attendance', 'Kehadiran'), t('Recorded', 'Direkod'), t('Notes', 'Nota')],
    rows.map((r) => [
      formatDateShort(r.appointment.appointment_date),
      `${shortTime(r.appointment.start_time)}-${shortTime(r.appointment.end_time)}`,
      disciplineName(r.appointment.discipline, lang),
      APPOINTMENT_TYPE_LABELS[r.appointment.appointment_type][lang],
      r.appointment.therapist_name,
      APPOINTMENT_STATUS_LABELS[r.appointment.status][lang],
      r.attendance ? ATTENDANCE_LABELS[r.attendance.status][lang] : '-',
      r.attendance?.marked_at ? `${formatTimestamp(r.attendance.marked_at)} ${r.attendance.marked_by_staff ?? ''}` : '',
      [r.appointment.planning?.main_focus, r.individual_notes].filter(Boolean).join(' | '),
    ]),
  );
  addMethodNote(c);
  drawFooters(c);
  return doc;
}

// ---------------------------------------------------------------- Excel

const XL_NAVY = 'FF152B52';

/** Convert "HH:MM" to an Excel time fraction. */
export function excelTime(t: string): number {
  return timeToMinutes(t) / (24 * 60);
}

/** Convert YYYY-MM-DD to a JS Date at UTC midnight (Excel stores it without timezone shift). */
export function excelDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

interface Col {
  header: string;
  key: string;
  width: number;
  fmt?: string;
}

function dataSheet(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.fmt ? { numFmt: c.fmt } : {} }));
  rows.forEach((r) => ws.addRow(r));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_NAVY } };
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 22;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: cols.length } };
  ws.eachRow((row, i) => {
    if (i > 1) row.alignment = { vertical: 'top', wrapText: true };
  });
  return ws;
}

function summarySheet(wb: ExcelJS.Workbook, title: string, data: ReportData, lang: Lang, disciplines: Discipline[], generatedAt: Date, extra: [string, string | number][]) {
  const t = tx(lang);
  const ws = wb.addWorksheet(t('Summary', 'Ringkasan'));
  ws.columns = [{ width: 34 }, { width: 60 }];
  ws.addRow(['HOSPITAL MIRI']).font = { bold: true, size: 14, color: { argb: XL_NAVY } };
  ws.addRow(['OCCUPATIONAL THERAPY UNIT']).font = { bold: true, size: 11, color: { argb: XL_NAVY } };
  ws.addRow([title]).font = { bold: true, size: 12, color: { argb: 'FF0D8179' } };
  ws.addRow([]);
  const info: [string, string | number][] = [
    [t('Reporting period', 'Tempoh laporan'), periodLabel(data.filters, lang)],
    [t('Filters', 'Penapis'), filterSummary(data.filters, disciplines, lang)],
    [t('Generated', 'Dijana'), `${formatTimestamp(generatedAt.toISOString())} (Asia/Kuching)`],
    ...extra,
    [t('Attendance rate method', 'Kaedah kadar kehadiran'), t('Present / (Present + Absent). Cancelled, rescheduled and pending excluded.', 'Hadir / (Hadir + Tidak hadir). Batal, jadual semula dan belum direkod dikecualikan.')],
    [t('Confidentiality', 'Kerahsiaan'), t('Contains patient information. Store securely; do not upload to public locations.', 'Mengandungi maklumat pesakit. Simpan dengan selamat; jangan muat naik ke lokasi awam.')],
  ];
  info.forEach(([k, v]) => {
    const r = ws.addRow([k, v]);
    r.getCell(1).font = { bold: true };
    r.alignment = { wrapText: true, vertical: 'top' };
  });
  return ws;
}

export async function buildWorkbook(kind: ExcelReportKind, data: ReportData, lang: Lang, disciplines: Discipline[], generatedAt = new Date()): Promise<ExcelJS.Workbook> {
  const t = tx(lang);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'OT CARE – Hospital Miri';
  wb.created = generatedAt;
  const f = data.filters;
  const appts = applyAppointmentFilters(data.appointments, f).slice().sort((a, b) => (a.appointment_date + a.start_time).localeCompare(b.appointment_date + b.start_time));
  const att = data.attendance.filter((r) => (!f.attendance || r.attendance_status === f.attendance) && (!f.type || r.appointment_type === f.type));
  const counts = countAttendance(att.map((r) => r.attendance_status));
  const title = EXCEL_TITLES[kind][lang === 'ms' ? 1 : 0];
  summarySheet(wb, title, data, lang, disciplines, generatedAt, [
    [t('Appointments', 'Temujanji'), appts.length],
    [t('Attendance records', 'Rekod kehadiran'), counts.total],
    [t('Present', 'Hadir'), counts.present],
    [t('Absent', 'Tidak hadir'), counts.absent],
    [t('Pending', 'Belum direkod'), counts.pending],
    [t('Attendance rate', 'Kadar kehadiran'), formatRate(attendanceRate(counts))],
  ]);

  switch (kind) {
    case 'appointments':
      dataSheet(
        wb,
        t('Appointments', 'Temujanji'),
        [
          { header: t('Appointment ID', 'ID Temujanji'), key: 'code', width: 16 },
          { header: t('Date', 'Tarikh'), key: 'date', width: 12, fmt: 'dd/mm/yyyy' },
          { header: t('Start', 'Mula'), key: 'start', width: 8, fmt: 'hh:mm' },
          { header: t('End', 'Tamat'), key: 'end', width: 8, fmt: 'hh:mm' },
          { header: t('Duration (min)', 'Tempoh (minit)'), key: 'dur', width: 10 },
          { header: t('Discipline', 'Disiplin'), key: 'disc', width: 18 },
          { header: t('Type', 'Jenis'), key: 'type', width: 12 },
          { header: t('Title', 'Tajuk'), key: 'title', width: 28 },
          { header: t('Therapist', 'Jurupulih'), key: 'ther', width: 22 },
          { header: t('No. of patients', 'Bil. pesakit'), key: 'n', width: 10 },
          { header: t('Patients', 'Pesakit'), key: 'patients', width: 40 },
          { header: t('Attendance', 'Kehadiran'), key: 'att', width: 30 },
          { header: t('Status', 'Status'), key: 'status', width: 14 },
          { header: t('Main focus', 'Fokus utama'), key: 'focus', width: 28 },
          { header: t('Next plan', 'Perancangan seterusnya'), key: 'next', width: 28 },
          { header: t('Created by', 'Dicipta oleh'), key: 'cby', width: 18 },
          { header: t('Last updated', 'Kemas kini terakhir'), key: 'upd', width: 18 },
        ],
        appts.map((a) => ({
          code: a.appointment_code,
          date: excelDate(a.appointment_date),
          start: excelTime(a.start_time),
          end: excelTime(a.end_time),
          dur: a.duration_minutes,
          disc: disciplineName(a.discipline, lang),
          type: APPOINTMENT_TYPE_LABELS[a.appointment_type][lang],
          title: a.title ?? '',
          ther: a.therapist_name,
          n: a.members.length,
          patients: a.members.map((m) => `${m.patient.full_name} (${ic(m.patient.ic_number, f)})`).join('; '),
          att: a.members.map((m) => `${m.patient.full_name}: ${m.attendance ? ATTENDANCE_LABELS[m.attendance.status][lang] : '-'}`).join('; '),
          status: APPOINTMENT_STATUS_LABELS[a.status][lang],
          focus: a.planning?.main_focus ?? '',
          next: a.planning?.next_appointment_plan ?? '',
          cby: a.created_by_staff ?? '',
          upd: formatTimestamp(a.updated_at),
        })),
      );
      break;
    case 'attendance':
      dataSheet(
        wb,
        t('Attendance', 'Kehadiran'),
        [
          { header: t('Date', 'Tarikh'), key: 'date', width: 12, fmt: 'dd/mm/yyyy' },
          { header: t('Start', 'Mula'), key: 'start', width: 8, fmt: 'hh:mm' },
          { header: t('End', 'Tamat'), key: 'end', width: 8, fmt: 'hh:mm' },
          { header: t('Appointment ID', 'ID Temujanji'), key: 'code', width: 16 },
          { header: t('Patient', 'Pesakit'), key: 'name', width: 28 },
          { header: t('IC number', 'No. KP'), key: 'ic', width: 16 },
          { header: t('Hospital no.', 'No. hospital'), key: 'rn', width: 14 },
          { header: t('Discipline', 'Disiplin'), key: 'disc', width: 18 },
          { header: t('Type', 'Jenis'), key: 'type', width: 12 },
          { header: t('Therapist', 'Jurupulih'), key: 'ther', width: 22 },
          { header: t('Attendance', 'Kehadiran'), key: 'att', width: 14 },
          { header: t('Recorded at', 'Direkod pada'), key: 'at', width: 18 },
          { header: t('Recorded by', 'Direkod oleh'), key: 'by', width: 18 },
          { header: t('Remarks', 'Catatan'), key: 'rem', width: 24 },
        ],
        att.map((r) => ({
          date: excelDate(r.appointment_date),
          start: excelTime(r.start_time),
          end: excelTime(r.end_time),
          code: r.appointment_code,
          name: r.patient_name,
          ic: ic(r.ic_number, f),
          rn: r.hospital_rn ?? '',
          disc: lang === 'ms' ? r.discipline_name_ms : r.discipline_name_en,
          type: APPOINTMENT_TYPE_LABELS[r.appointment_type][lang],
          ther: r.therapist_name,
          att: ATTENDANCE_LABELS[r.attendance_status][lang],
          at: formatTimestamp(r.marked_at),
          by: r.marked_by_staff ?? '',
          rem: r.remarks ?? '',
        })),
      );
      break;
    case 'discipline_summary': {
      const stats = disciplineStats(disciplines.filter((d) => !f.disciplineId || d.id === f.disciplineId), appts.filter((a) => a.status === 'scheduled' || a.status === 'completed'), att);
      dataSheet(
        wb,
        t('Disciplines', 'Disiplin'),
        [
          { header: t('Discipline', 'Disiplin'), key: 'd', width: 22 },
          { header: t('Appointments', 'Temujanji'), key: 'a', width: 12 },
          { header: t('Individual', 'Individu'), key: 'i', width: 11 },
          { header: t('Group', 'Berkumpulan'), key: 'g', width: 11 },
          { header: t('Attendance records', 'Rekod kehadiran'), key: 'r', width: 12 },
          { header: t('Present', 'Hadir'), key: 'p', width: 10 },
          { header: t('Absent', 'Tidak hadir'), key: 'ab', width: 10 },
          { header: t('Pending', 'Belum'), key: 'pe', width: 10 },
          { header: t('Cancelled', 'Batal'), key: 'c', width: 10 },
          { header: t('Rescheduled', 'Jadual semula'), key: 'rs', width: 12 },
          { header: t('Attendance rate', 'Kadar kehadiran'), key: 'rate', width: 12, fmt: '0.0%' },
          { header: t('Patients seen', 'Pesakit hadir'), key: 'seen', width: 12 },
        ],
        stats.map((s) => ({
          d: disciplineName(s.discipline, lang),
          a: s.appointments,
          i: s.individual,
          g: s.group,
          r: s.attendance.total,
          p: s.attendance.present,
          ab: s.attendance.absent,
          pe: s.attendance.pending,
          c: s.attendance.cancelled,
          rs: s.attendance.rescheduled,
          rate: s.rate === null ? null : s.rate / 100,
          seen: s.patientsSeen,
        })),
      );
      break;
    }
    case 'monthly_stats': {
      const months: string[] = [];
      for (let m = f.from.slice(0, 7); m <= f.to.slice(0, 7) && months.length < 60; ) {
        months.push(m);
        const [y, mm] = m.split('-').map(Number);
        m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
      }
      const trend = monthlyTrend(months, appts.filter((a) => a.status === 'scheduled' || a.status === 'completed'), att);
      dataSheet(
        wb,
        t('Monthly', 'Bulanan'),
        [
          { header: t('Month', 'Bulan'), key: 'm', width: 12 },
          { header: t('Appointments', 'Temujanji'), key: 'a', width: 12 },
          { header: t('Individual', 'Individu'), key: 'i', width: 11 },
          { header: t('Group', 'Berkumpulan'), key: 'g', width: 11 },
          { header: t('Present', 'Hadir'), key: 'p', width: 10 },
          { header: t('Absent', 'Tidak hadir'), key: 'ab', width: 10 },
          { header: t('Attendance rate', 'Kadar kehadiran'), key: 'rate', width: 12, fmt: '0.0%' },
        ],
        trend.map((m) => ({ m: m.month, a: m.appointments, i: m.individual, g: m.group, p: m.present, ab: m.absent, rate: m.rate === null ? null : m.rate / 100 })),
      );
      break;
    }
  }
  return wb;
}

export async function buildPatientHistoryWorkbook(
  patient: Patient,
  rows: { appointment: Appointment; attendance: { status: AttendanceStatus; marked_at: string | null; marked_by_staff: string | null } | null; individual_notes: string | null; patient_response: string | null }[],
  disciplineById: Map<string, Discipline>,
  lang: Lang,
  generatedAt = new Date(),
): Promise<ExcelJS.Workbook> {
  const t = tx(lang);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'OT CARE – Hospital Miri';
  const counts = countAttendance(rows.map((r) => r.attendance?.status ?? 'pending'));
  const dates = rows.map((r) => r.appointment.appointment_date).sort();
  const today = generatedAt.toISOString().slice(0, 10);
  summarySheet(wb, t('Patient Appointment History', 'Sejarah Temujanji Pesakit'), { filters: { from: dates[0] ?? today, to: dates[dates.length - 1] ?? today }, appointments: [], attendance: [] }, lang, [], generatedAt, [
    [t('Patient', 'Pesakit'), patient.full_name],
    [t('IC number', 'No. KP'), patient.ic_number],
    [t('Hospital no.', 'No. hospital'), patient.hospital_rn ?? ''],
    [t('Discipline', 'Disiplin'), disciplineName(disciplineById.get(patient.discipline_id), lang)],
    [t('Diagnosis', 'Diagnosis'), patient.diagnosis],
    [t('Appointments', 'Temujanji'), rows.length],
    [t('Attendance rate', 'Kadar kehadiran'), formatRate(attendanceRate(counts))],
  ]);
  dataSheet(
    wb,
    t('Appointment history', 'Sejarah temujanji'),
    [
      { header: t('Appointment ID', 'ID Temujanji'), key: 'code', width: 16 },
      { header: t('Date', 'Tarikh'), key: 'date', width: 12, fmt: 'dd/mm/yyyy' },
      { header: t('Start', 'Mula'), key: 'start', width: 8, fmt: 'hh:mm' },
      { header: t('End', 'Tamat'), key: 'end', width: 8, fmt: 'hh:mm' },
      { header: t('Discipline', 'Disiplin'), key: 'disc', width: 18 },
      { header: t('Type', 'Jenis'), key: 'type', width: 12 },
      { header: t('Therapist', 'Jurupulih'), key: 'ther', width: 22 },
      { header: t('Appointment status', 'Status temujanji'), key: 'st', width: 14 },
      { header: t('Attendance', 'Kehadiran'), key: 'att', width: 14 },
      { header: t('Main focus', 'Fokus utama'), key: 'focus', width: 26 },
      { header: t('Individual notes', 'Nota individu'), key: 'notes', width: 30 },
      { header: t('Patient response', 'Respons pesakit'), key: 'resp', width: 26 },
    ],
    rows.map((r) => ({
      code: r.appointment.appointment_code,
      date: excelDate(r.appointment.appointment_date),
      start: excelTime(r.appointment.start_time),
      end: excelTime(r.appointment.end_time),
      disc: disciplineName(r.appointment.discipline, lang),
      type: APPOINTMENT_TYPE_LABELS[r.appointment.appointment_type][lang],
      ther: r.appointment.therapist_name,
      st: APPOINTMENT_STATUS_LABELS[r.appointment.status][lang],
      att: r.attendance ? ATTENDANCE_LABELS[r.attendance.status][lang] : '-',
      focus: r.appointment.planning?.main_focus ?? '',
      notes: r.individual_notes ?? '',
      resp: r.patient_response ?? r.appointment.planning?.patient_response ?? '',
    })),
  );
  return wb;
}
