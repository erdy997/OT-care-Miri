import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Providers, patients } from './fixtures';

const createAppointment = vi.fn(async () => 'new-id');
const listSlotsForDate = vi.fn(async () => [] as unknown[]);
vi.mock('@/services/appointments', async (orig) => ({
  ...(await orig<typeof import('@/services/appointments')>()),
  createAppointment: (...a: unknown[]) => createAppointment(...(a as [])),
  listSlotsForDate: (...a: unknown[]) => listSlotsForDate(...(a as [])),
}));
vi.mock('@/services/patients', async (orig) => ({
  ...(await orig<typeof import('@/services/patients')>()),
  listPatients: vi.fn(async () => ({ rows: patients, count: patients.length })),
}));

import { AppointmentFormModal } from '@/components/appointments/AppointmentForm';
import { AttendanceButtons } from '@/components/domain';

async function addPatient(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: /add patient/i }));
  await user.click(await screen.findByRole('button', { name: new RegExp(name) }));
}

describe('AppointmentForm – group appointment', () => {
  beforeEach(() => {
    createAppointment.mockClear();
    listSlotsForDate.mockReset();
    listSlotsForDate.mockResolvedValue([]);
  });

  it('adds up to four patients, then hides Add patient, and saves ONE appointment with four members', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <Providers>
        <AppointmentFormModal open onClose={() => {}} onSaved={onSaved} defaults={{ date: '2026-11-30', start: '09:00', disciplineId: 'd1', type: 'group' }} />
      </Providers>,
    );
    for (const n of ['Test Patient A', 'Test Patient B', 'Test Patient C', 'Test Patient D']) await addPatient(user, n);
    expect(screen.getByText('(4/4)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add patient/i })).not.toBeInTheDocument();
    expect(screen.getByText(/maximum of 4 patients reached/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /create appointment/i }));
    await waitFor(() => expect(createAppointment).toHaveBeenCalledTimes(1));
    const [payload] = createAppointment.mock.calls[0] as unknown as [{ appointment_type: string; patient_ids: string[]; start_time: string; end_time: string; staff_name: string }];
    expect(payload.appointment_type).toBe('group');
    expect(payload.patient_ids).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(payload.start_time).toBe('09:00');
    expect(payload.end_time).toBe('10:00'); // default group duration 60 min
    expect(payload.staff_name).toBe('Therapist One');
    expect(onSaved).toHaveBeenCalledWith('new-id');
  });

  it('an individual appointment accepts only one patient', async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <AppointmentFormModal open onClose={() => {}} onSaved={() => {}} defaults={{ date: '2026-11-30', start: '09:00', disciplineId: 'd1', type: 'individual' }} />
      </Providers>,
    );
    await addPatient(user, 'Test Patient A');
    expect(screen.getByText('(1/1)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add patient/i })).not.toBeInTheDocument();
  });

  it('warns about an overlap and does not save until the user confirms', async () => {
    listSlotsForDate.mockResolvedValue([
      { id: 'other', appointment_code: 'OT-2026-000009', title: 'Existing', appointment_date: '2026-11-30', start_time: '09:30:00', end_time: '10:30:00', therapist_name: 'Therapist One', status: 'scheduled', patient_ids: [] },
    ]);
    const user = userEvent.setup();
    render(
      <Providers>
        <AppointmentFormModal open onClose={() => {}} onSaved={() => {}} defaults={{ date: '2026-11-30', start: '09:00', disciplineId: 'd1', type: 'individual' }} />
      </Providers>,
    );
    await addPatient(user, 'Test Patient A');
    await user.click(screen.getByRole('button', { name: /create appointment/i }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/overlaps with existing appointments/i)).toBeInTheDocument();
    expect(within(alert).getByText(/same therapist/i)).toBeInTheDocument();
    expect(createAppointment).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /save anyway/i }));
    await waitFor(() => expect(createAppointment).toHaveBeenCalledTimes(1));
  });

  it('shows validation errors instead of saving an empty form', async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <AppointmentFormModal open onClose={() => {}} onSaved={() => {}} defaults={{ date: '2026-11-30', start: '09:00' }} />
      </Providers>,
    );
    await user.click(screen.getByRole('button', { name: /create appointment/i }));
    expect(await screen.findByText(/select a discipline/i)).toBeInTheDocument();
    expect(screen.getByText(/add at least one patient/i)).toBeInTheDocument();
    expect(createAppointment).not.toHaveBeenCalled();
  });
});

describe('AttendanceButtons', () => {
  it('one click changes status and the current status is pressed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Providers>
        <AttendanceButtons value="pending" onChange={onChange} patientName="Test Patient A" />
      </Providers>,
    );
    const group = screen.getByRole('group', { name: /attendance for test patient a/i });
    expect(within(group).getByTitle('Pending')).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(group).getByTitle('Present'));
    expect(onChange).toHaveBeenCalledWith('present');
  });
});
