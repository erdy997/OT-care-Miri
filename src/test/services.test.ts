import { vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
  unwrap: (r: { data: unknown; error: unknown }) => {
    if (r.error) throw r.error;
    return r.data;
  },
  isSupabaseConfigured: true,
}));

import { createAppointment, deleteAppointment, normalizeAppointment, rescheduleAppointment } from '@/services/appointments';

describe('appointment service', () => {
  beforeEach(() => rpc.mockReset());

  it('creates appointment + members + plan in one RPC (atomic)', async () => {
    rpc.mockResolvedValue({ data: 'id-1', error: null });
    const id = await createAppointment(
      { appointment_date: '2026-11-30', start_time: '09:00', end_time: '10:00', discipline_id: 'd1', appointment_type: 'group', therapist_name: 'A', patient_ids: ['p1', 'p2'], staff_name: 'A' },
      { main_focus: 'Sensory' },
    );
    expect(id).toBe('id-1');
    expect(rpc).toHaveBeenCalledWith('create_appointment', {
      p_appointment: { appointment_date: '2026-11-30', start_time: '09:00', end_time: '10:00', discipline_id: 'd1', appointment_type: 'group', therapist_name: 'A', staff_name: 'A' },
      p_patient_ids: ['p1', 'p2'],
      p_planning: { main_focus: 'Sensory' },
    });
  });

  it('surfaces database errors (e.g. group limit) to the caller', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'GROUP_LIMIT: A group appointment can have at most 4 patients.' } });
    await expect(
      createAppointment({ appointment_date: '2026-11-30', start_time: '09:00', end_time: '10:00', discipline_id: 'd1', appointment_type: 'group', therapist_name: 'A', patient_ids: ['1', '2', '3', '4', '5'], staff_name: 'A' }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/GROUP_LIMIT/) });
  });

  it('reschedule and delete pass staff name and reason for the audit log', async () => {
    rpc.mockResolvedValue({ data: 'new', error: null });
    await rescheduleAppointment('a1', '2026-12-02', '09:00', '10:00', 'Staff', 'Clinic closed');
    expect(rpc).toHaveBeenLastCalledWith('reschedule_appointment', expect.objectContaining({ p_appointment_id: 'a1', p_staff_name: 'Staff', p_reason: 'Clinic closed' }));
    await deleteAppointment('a1', 'Staff', 'Created in error');
    expect(rpc).toHaveBeenLastCalledWith('delete_appointment', { p_appointment_id: 'a1', p_staff_name: 'Staff', p_reason: 'Created in error' });
  });

  it('normalises PostgREST embeds (array or object) and keeps member order', () => {
    const a = normalizeAppointment({
      id: 'a',
      planning: [{ main_focus: 'x' }],
      discipline: [{ id: 'd1' }],
      members: [
        { id: 'm2', created_at: '2026-01-02', patient: [{ id: 'p2' }], attendance: [{ status: 'absent' }] },
        { id: 'm1', created_at: '2026-01-01', patient: { id: 'p1' }, attendance: { status: 'present' } },
      ],
    } as never);
    expect(a.planning?.main_focus).toBe('x');
    expect(a.discipline?.id).toBe('d1');
    expect(a.members.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(a.members[1].patient.id).toBe('p2');
    expect(a.members[1].attendance?.status).toBe('absent');
  });
});
