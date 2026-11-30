import ExcelJS from 'exceljs';
import { buildPatientHistoryPdf, buildPatientHistoryWorkbook, buildPdf, buildWorkbook, excelTime, pdfText, reportFileName, type PdfReportKind } from '@/services/reports/builders';
import { DEFAULT_SETTINGS } from '@/services/settings';
import type { Patient } from '@/types';
import { attendanceFrom, disciplines, makeAppointment } from './fixtures';

const appts = [makeAppointment(), makeAppointment({ id: 'a2', appointment_code: 'OT-2026-000002', appointment_type: 'individual', title: null, start_time: '10:30', end_time: '11:15', members: [makeAppointment().members[2]] })];
const data = { filters: { from: '2026-11-01', to: '2026-11-30' }, appointments: appts, attendance: attendanceFrom(appts) };
const fixed = new Date('2026-11-27T02:00:00Z');

function pdfString(doc: { output: (t: 'arraybuffer') => ArrayBuffer }) {
  return new TextDecoder('latin1').decode(doc.output('arraybuffer')).replace(/\\([()])/g, '$1');
}

describe('PDF reports', () => {
  const kinds: PdfReportKind[] = ['daily_schedule', 'weekly_schedule', 'monthly_schedule', 'monthly_attendance', 'discipline', 'absent_list', 'group'];
  it.each(kinds)('builds %s with hospital heading, period and page numbers', (kind) => {
    const doc = buildPdf(kind, data, DEFAULT_SETTINGS, 'en', disciplines, fixed);
    const s = pdfString(doc);
    expect(s.startsWith('%PDF-')).toBe(true);
    expect(s).toContain('HOSPITAL MIRI');
    expect(s).toContain('OCCUPATIONAL THERAPY UNIT');
    expect(s).toContain('Reporting period: 1 November 2026 - 30 November 2026');
    expect(s).toContain('Generated: 27/11/2026, 10:00 (Asia/Kuching)');
    expect(s).toMatch(/Page 1 of \d+/);
  });
  it('masks IC numbers by default and shows them only when asked', () => {
    const masked = pdfString(buildPdf('group', data, DEFAULT_SETTINGS, 'en', disciplines, fixed));
    expect(masked).not.toContain('180412-00-0001');
    expect(masked).toContain('******-**-0001');
    const full = pdfString(buildPdf('group', { ...data, filters: { ...data.filters, fullIC: true } }, DEFAULT_SETTINGS, 'en', disciplines, fixed));
    expect(full).toContain('180412-00-0001');
  });
  it('lists only absent patients in the absent list', () => {
    const s = pdfString(buildPdf('absent_list', data, DEFAULT_SETTINGS, 'en', disciplines, fixed));
    expect(s).toContain('Test Patient C');
    expect(s).not.toContain('Test Patient A');
  });
  it('produces Bahasa Melayu headings', () => {
    const s = pdfString(buildPdf('monthly_attendance', data, DEFAULT_SETTINGS, 'ms', disciplines, fixed));
    expect(s).toContain('LAPORAN KEHADIRAN BULANAN');
    expect(s).toContain('Tempoh laporan');
  });
  it('builds a patient history PDF', () => {
    const p = { ...appts[0].members[0].patient, date_of_birth: null, gender: null, diagnosis: 'Test dx', clinical_notes: null, created_at: '', updated_at: '', created_by_staff: null, updated_by_staff: null } as Patient;
    const s = pdfString(buildPatientHistoryPdf(p, [{ appointment: appts[0], attendance: { status: 'present', marked_at: null, marked_by_staff: null }, individual_notes: null }], new Map(disciplines.map((d) => [d.id, d])), DEFAULT_SETTINGS, 'en', fixed));
    expect(s).toContain('PATIENT ATTENDANCE HISTORY');
    expect(s).toContain('100.0% (1/1)');
  });
  it('sanitises characters standard PDF fonts cannot show', () => {
    expect(pdfText('9:00 – 10:00 “ok”')).toBe('9:00 - 10:00 "ok"');
  });
});

async function roundTrip(wb: ExcelJS.Workbook) {
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf as ArrayBuffer);
  return back;
}

describe('Excel reports', () => {
  it('appointment list has a summary sheet, headers, date/time formats and an autofilter', async () => {
    const wb = await roundTrip(await buildWorkbook('appointments', data, 'en', disciplines, fixed));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'Appointments']);
    expect(wb.getWorksheet('Summary')!.getCell('A1').value).toBe('HOSPITAL MIRI');
    const ws = wb.getWorksheet('Appointments')!;
    expect(ws.getRow(1).getCell(1).value).toBe('Appointment ID');
    expect(ws.autoFilter).toBeTruthy();
    expect(ws.rowCount).toBe(3);
    const date = ws.getRow(2).getCell(2);
    expect(date.value).toBeInstanceOf(Date);
    expect(date.numFmt).toBe('dd/mm/yyyy');
    // Stored as an Excel time fraction (0.375 = 09:00); ExcelJS reads time-formatted cells back as Dates.
    expect(excelTime('09:00')).toBeCloseTo(0.375);
    expect((ws.getRow(2).getCell(3).value as Date).getUTCHours()).toBe(9);
    expect(ws.getRow(2).getCell(3).numFmt).toBe('hh:mm');
    expect(String(ws.getRow(2).getCell(11).value)).toContain('******-**-0001');
  });
  it('attendance sheet has one row per patient (group members separate)', async () => {
    const wb = await roundTrip(await buildWorkbook('attendance', data, 'en', disciplines, fixed));
    expect(wb.getWorksheet('Attendance')!.rowCount).toBe(1 + 5);
  });
  it('discipline summary covers all seven disciplines with a percentage rate', async () => {
    const wb = await roundTrip(await buildWorkbook('discipline_summary', data, 'en', disciplines, fixed));
    const ws = wb.getWorksheet('Disciplines')!;
    expect(ws.rowCount).toBe(8);
    const ped = ws.getRow(2);
    expect(ped.getCell(1).value).toBe('Pediatric');
    expect(ped.getCell(6).value).toBe(3); // present: A, B, D in group (C absent, also in a2)
    expect(ped.getCell(7).value).toBe(2);
    expect(ped.getCell(11).value).toBeCloseTo(0.6);
    expect(ped.getCell(11).numFmt).toBe('0.0%');
  });
  it('monthly statistics cover every month in the range', async () => {
    const wb = await roundTrip(await buildWorkbook('monthly_stats', { ...data, filters: { from: '2026-09-01', to: '2026-11-30' } }, 'en', disciplines, fixed));
    const ws = wb.getWorksheet('Monthly')!;
    expect(ws.getColumn(1).values.slice(2)).toEqual(['2026-09', '2026-10', '2026-11']);
  });
  it('patient history workbook', async () => {
    const p = { ...appts[0].members[0].patient, date_of_birth: null, gender: null, diagnosis: 'Dx', clinical_notes: null, created_at: '', updated_at: '', created_by_staff: null, updated_by_staff: null } as Patient;
    const wb = await roundTrip(await buildPatientHistoryWorkbook(p, [{ appointment: appts[0], attendance: { status: 'present', marked_at: null, marked_by_staff: null }, individual_notes: 'n', patient_response: null }], new Map(disciplines.map((d) => [d.id, d])), 'en', fixed));
    expect(wb.getWorksheet('Appointment history')!.rowCount).toBe(2);
  });
  it('file names are safe', () => {
    expect(reportFileName('Monthly Attendance Report', { from: '2026-11-01', to: '2026-11-30' }, 'pdf')).toBe('ot-care_monthly-attendance-report_2026-11-01_to_2026-11-30.pdf');
  });
});
