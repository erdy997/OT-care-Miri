// Report data loading + browser download. Loaded lazily (dynamic import)
// so the PDF/Excel libraries are only fetched when a report is generated.
import type { AppSettings, Discipline, Patient } from '@/types';
import type { Lang } from '@/utils/time';
import { listAppointments, type PatientAppointmentHistory } from '@/services/appointments';
import { listAttendanceDetail } from '@/services/attendance';
import {
  buildPatientHistoryPdf,
  buildPatientHistoryWorkbook,
  buildPdf,
  buildWorkbook,
  EXCEL_TITLES,
  PDF_TITLES,
  reportFileName,
  type ExcelReportKind,
  type PdfReportKind,
  type ReportData,
  type ReportFilters,
} from './builders';

export * from './builders';

export async function loadReportData(filters: ReportFilters): Promise<ReportData> {
  const [appointments, attendance] = await Promise.all([
    listAppointments({ from: filters.from, to: filters.to, disciplineId: filters.disciplineId, type: filters.type, therapist: filters.therapist }),
    listAttendanceDetail({ from: filters.from, to: filters.to, disciplineId: filters.disciplineId, type: filters.type, therapist: filters.therapist }),
  ]);
  return { filters, appointments, attendance };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function generatePdfReport(kind: PdfReportKind, data: ReportData, settings: AppSettings, lang: Lang, disciplines: Discipline[]) {
  const doc = buildPdf(kind, data, settings, lang, disciplines);
  doc.save(reportFileName(PDF_TITLES[kind][0], data.filters, 'pdf'));
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function generateExcelReport(kind: ExcelReportKind, data: ReportData, lang: Lang, disciplines: Discipline[]) {
  const wb = await buildWorkbook(kind, data, lang, disciplines);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: XLSX_MIME }), reportFileName(EXCEL_TITLES[kind][0], data.filters, 'xlsx'));
}

export async function patientHistoryPdf(patient: Patient, rows: PatientAppointmentHistory[], disciplineById: Map<string, Discipline>, settings: AppSettings, lang: Lang) {
  const doc = buildPatientHistoryPdf(patient, rows, disciplineById, settings, lang);
  doc.save(`ot-care_patient-history_${(patient.hospital_rn || patient.id.slice(0, 8)).replace(/[^A-Za-z0-9-]/g, '')}.pdf`);
}

export async function patientHistoryExcel(patient: Patient, rows: PatientAppointmentHistory[], disciplineById: Map<string, Discipline>, lang: Lang) {
  const wb = await buildPatientHistoryWorkbook(patient, rows, disciplineById, lang);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: XLSX_MIME }), `ot-care_patient-history_${(patient.hospital_rn || patient.id.slice(0, 8)).replace(/[^A-Za-z0-9-]/g, '')}.xlsx`);
}
