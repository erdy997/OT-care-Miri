// DEMO MODE ONLY — a tiny in-browser stand-in for Supabase (Auth + PostgREST)
// so OT CARE can be tried without a database. It answers the same HTTP calls
// supabase-js makes and re-implements the database rules from
// supabase/migrations (max 4 per group, one attendance row per member,
// cancel/reschedule sync, duplicate IC, audit log). Data lives in this
// browser only (localStorage) and starts from fictional seed data.
import { buildSeed, uid, type DemoDb, type Row } from './seed';

export const DEMO_URL = 'https://demo.ot-care.local';
export const DEMO_EMAIL = 'demo@otcare.demo';
export const DEMO_PASSWORD = 'demo1234';
const KEY = 'ot-care-demo-db-v1';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: DEMO_EMAIL, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

let db: DemoDb = load();

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    /* storage unavailable — use memory */
  }
  return buildSeed();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* memory only */
  }
}
export function resetDemoData() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  db = buildSeed();
  save();
}

class PgError extends Error {
  constructor(public status: number, public code: string, message: string, public details: string | null = null) {
    super(message);
  }
}
const raise = (msg: string) => {
  throw new PgError(400, 'P0001', msg);
};
const now = () => new Date().toISOString();
const norm = (s: string) => s.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const mins = (t: string) => {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + (m || 0);
};
const hhmmss = (t: unknown) => (t ? (String(t).length === 5 ? `${t}:00` : String(t)) : t);

// ---------------------------------------------------------------- audit
let ctxStaff: string | null = null;
let ctxReason: string | null = null;
function audit(table: string, action: 'INSERT' | 'UPDATE' | 'DELETE', oldRow: Row | null, newRow: Row | null) {
  let changed: string[] | null = null;
  if (action === 'UPDATE' && oldRow && newRow) {
    changed = Object.keys(newRow).filter((k) => k !== 'updated_at' && JSON.stringify(newRow[k]) !== JSON.stringify(oldRow[k])).sort();
    if (!changed.length) return;
  }
  const staff = ctxStaff || (action !== 'DELETE' ? ((newRow?.updated_by_staff ?? newRow?.marked_by_staff ?? newRow?.created_by_staff) as string | null) : null);
  db.audit_logs.push({ id: uid(), table_name: table, record_id: (newRow ?? oldRow)?.id ?? null, action, staff_name: staff ?? null, actor_user_id: USER.id, actor_email: USER.email, changed_fields: changed, reason: ctxReason, old_data: oldRow, new_data: newRow, created_at: now() });
}

// ---------------------------------------------------------------- table helpers with rules
type Table = Exclude<keyof DemoDb, 'seq'>;

function insertRow(table: Table, input: Record<string, unknown>): Row {
  const t = now();
  const row: Row = { id: uid(), created_at: t, updated_at: t, ...input } as Row;
  if (table === 'patients') {
    row.ic_normalized = norm(String(row.ic_number ?? ''));
    row.status ??= 'active';
    if (db.patients.some((p) => p.ic_normalized === row.ic_normalized)) throw new PgError(409, '23505', 'duplicate key value violates unique constraint "ux_patients_ic"');
    if (row.hospital_rn && db.patients.some((p) => p.hospital_rn && String(p.hospital_rn).toUpperCase() === String(row.hospital_rn).toUpperCase()))
      throw new PgError(409, '23505', 'duplicate key value violates unique constraint "ux_patients_hospital_rn"');
  }
  if (table === 'staff_attribution') {
    row.is_active ??= true;
    if (db.staff_attribution.some((s) => String(s.staff_name).trim().toLowerCase() === String(row.staff_name).trim().toLowerCase()))
      throw new PgError(409, '23505', 'duplicate key value violates unique constraint "ux_staff_attribution_name"');
  }
  if (table === 'appointments') {
    row.start_time = hhmmss(row.start_time);
    row.end_time = hhmmss(row.end_time);
    if (mins(String(row.end_time)) <= mins(String(row.start_time))) throw new PgError(400, '23514', 'new row violates check constraint "chk_appointment_time_order"');
    db.seq++;
    row.appointment_code = `OT-${new Date().getFullYear()}-${String(db.seq).padStart(6, '0')}`;
    row.duration_minutes = mins(String(row.end_time)) - mins(String(row.start_time));
    row.status ??= 'scheduled';
    row.rescheduled_from_id ??= null;
  }
  if (table === 'appointment_patients') {
    const a = db.appointments.find((x) => x.id === row.appointment_id);
    if (!a) throw new PgError(404, 'P0002', 'APPOINTMENT_NOT_FOUND');
    if (db.appointment_patients.some((m) => m.appointment_id === row.appointment_id && m.patient_id === row.patient_id))
      throw new PgError(409, '23505', 'duplicate key value violates unique constraint "ux_appointment_patient"');
    const n = db.appointment_patients.filter((m) => m.appointment_id === row.appointment_id).length;
    if (a.appointment_type === 'group' && n >= 4) raise('GROUP_LIMIT: A group appointment can have at most 4 patients.');
    if (a.appointment_type !== 'group' && n >= 1) raise('INDIVIDUAL_LIMIT: An individual appointment can have only 1 patient.');
  }
  db[table].push(row);
  audit(table, 'INSERT', null, row);
  if (table === 'appointment_patients') {
    const a = db.appointments.find((x) => x.id === row.appointment_id)!;
    const status = a.status === 'cancelled' ? 'cancelled' : a.status === 'rescheduled' ? 'rescheduled' : 'pending';
    insertRow('attendance', { appointment_patient_id: row.id, appointment_id: row.appointment_id, patient_id: row.patient_id, status, remarks: null, marked_at: null, marked_by_staff: row.updated_by_staff ?? null });
  }
  return row;
}

function updateRow(table: Table, row: Row, patch: Record<string, unknown>): Row {
  const old = { ...row };
  const next: Row = { ...row, ...patch, updated_at: now() };
  if (table === 'patients' && patch.ic_number !== undefined) {
    next.ic_normalized = norm(String(next.ic_number));
    if (db.patients.some((p) => p.id !== row.id && p.ic_normalized === next.ic_normalized)) throw new PgError(409, '23505', 'duplicate key value violates unique constraint "ux_patients_ic"');
  }
  if (table === 'appointments') {
    next.start_time = hhmmss(next.start_time);
    next.end_time = hhmmss(next.end_time);
    if (mins(String(next.end_time)) <= mins(String(next.start_time))) throw new PgError(400, '23514', 'new row violates check constraint "chk_appointment_time_order"');
    next.duration_minutes = mins(String(next.end_time)) - mins(String(next.start_time));
    if (next.appointment_type === 'individual' && old.appointment_type === 'group' && db.appointment_patients.filter((m) => m.appointment_id === row.id).length > 1)
      raise('INDIVIDUAL_LIMIT: Remove patients until only one remains before changing to an individual appointment.');
  }
  if (table === 'attendance' && next.status !== old.status) {
    if (next.status === 'present' || next.status === 'absent') {
      const a = db.appointments.find((x) => x.id === row.appointment_id);
      if (a && (a.status === 'cancelled' || a.status === 'rescheduled')) raise(`APPOINTMENT_INACTIVE: Attendance cannot be marked for a ${a.status} appointment.`);
    }
    next.marked_at = now();
  }
  Object.assign(row, next);
  audit(table, 'UPDATE', old, row);
  if (table === 'appointments' && old.status !== row.status) {
    for (const at of db.attendance.filter((x) => x.appointment_id === row.id)) {
      if (row.status === 'cancelled' || row.status === 'rescheduled') {
        if (at.status !== row.status) updateRow('attendance', at, { status: row.status, marked_by_staff: row.updated_by_staff ?? at.marked_by_staff });
      } else if (row.status === 'scheduled' && (old.status === 'cancelled' || old.status === 'rescheduled') && at.status === old.status) {
        updateRow('attendance', at, { status: 'pending', marked_by_staff: row.updated_by_staff ?? at.marked_by_staff });
      }
    }
  }
  return row;
}

function deleteRow(table: Table, row: Row) {
  db[table] = db[table].filter((r) => r.id !== row.id) as never;
  audit(table, 'DELETE', row, null);
  if (table === 'appointments') {
    for (const m of db.appointment_patients.filter((x) => x.appointment_id === row.id)) deleteRow('appointment_patients', m);
    for (const p of db.therapy_planning.filter((x) => x.appointment_id === row.id)) deleteRow('therapy_planning', p);
  }
  if (table === 'appointment_patients') {
    for (const a of db.attendance.filter((x) => x.appointment_patient_id === row.id)) deleteRow('attendance', a);
  }
}

// ---------------------------------------------------------------- views & embeds
function attendanceDetail(): Row[] {
  return db.attendance.flatMap((at) => {
    const m = db.appointment_patients.find((x) => x.id === at.appointment_patient_id);
    const a = db.appointments.find((x) => x.id === at.appointment_id);
    const p = db.patients.find((x) => x.id === at.patient_id);
    const d = a && db.disciplines.find((x) => x.id === a.discipline_id);
    if (!m || !a || !p || !d) return [];
    return [{
      id: at.id, attendance_id: at.id, attendance_status: at.status, marked_at: at.marked_at, marked_by_staff: at.marked_by_staff, remarks: at.remarks,
      appointment_patient_id: m.id, individual_notes: m.individual_notes, patient_response: m.patient_response,
      appointment_id: a.id, appointment_code: a.appointment_code, appointment_date: a.appointment_date, start_time: a.start_time, end_time: a.end_time,
      duration_minutes: a.duration_minutes, appointment_type: a.appointment_type, title: a.title, therapist_name: a.therapist_name, appointment_status: a.status,
      discipline_id: d.id, discipline_code: d.code, discipline_name_en: d.name_en, discipline_name_ms: d.name_ms, discipline_color: d.color,
      patient_id: p.id, patient_name: p.full_name, ic_number: p.ic_number, hospital_rn: p.hospital_rn, phone: p.phone,
    } as Row];
  });
}
const member = (m: Row) => ({ ...m, patient: db.patients.find((p) => p.id === m.patient_id) ?? null, attendance: db.attendance.filter((a) => a.appointment_patient_id === m.id) });
const apptFull = (a: Row) => ({
  ...a,
  discipline: db.disciplines.find((d) => d.id === a.discipline_id) ?? null,
  planning: db.therapy_planning.find((t) => t.appointment_id === a.id) ?? null,
  members: db.appointment_patients.filter((m) => m.appointment_id === a.id).map(member),
});
function embed(table: string, rows: Row[], select: string): unknown[] {
  if (table === 'appointments' && select.includes('members')) return rows.map(apptFull);
  if (table === 'appointment_patients' && select.includes('appointment:'))
    return rows.map((m) => ({ ...m, attendance: db.attendance.filter((a) => a.appointment_patient_id === m.id), appointment: apptFull(db.appointments.find((a) => a.id === m.appointment_id)!) }));
  return rows;
}

// ---------------------------------------------------------------- PostgREST filter parsing
function likeRe(v: string) {
  const esc = v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*');
  return new RegExp(`^${esc}$`, 'i');
}
function test(row: Row, col: string, expr: string): boolean {
  const i = expr.indexOf('.');
  const op = expr.slice(0, i);
  const val = decodeURIComponent(expr.slice(i + 1));
  const x = row[col];
  const s = x === null || x === undefined ? null : String(x);
  switch (op) {
    case 'eq': return s === val;
    case 'neq': return s !== val;
    case 'gte': return s !== null && s >= val;
    case 'lte': return s !== null && s <= val;
    case 'gt': return s !== null && s > val;
    case 'lt': return s !== null && s < val;
    case 'ilike': case 'like': return s !== null && likeRe(val).test(s);
    case 'is': return val === 'null' ? s === null : String(x) === val;
    case 'in': return val.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, '')).includes(s ?? '');
    default: return true;
  }
}
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
function applyFilters(rows: Row[], params: URLSearchParams): Row[] {
  let out = rows;
  params.forEach((v, k) => {
    if (RESERVED.has(k)) return;
    if (k === 'or') {
      const parts = splitTop(v.replace(/^\(|\)$/g, '')).map((p) => {
        const i = p.indexOf('.');
        return [p.slice(0, i), p.slice(i + 1)] as const;
      });
      out = out.filter((r) => parts.some(([c, e]) => test(r, c, e)));
    } else out = out.filter((r) => test(r, k, v));
  });
  const order = params.get('order');
  if (order) {
    const keys = order.split(',').map((o) => o.split('.'));
    out = [...out].sort((a, b) => {
      for (const [c, dir] of keys) {
        const x = String(a[c] ?? ''), y = String(b[c] ?? '');
        if (x !== y) return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1);
      }
      return 0;
    });
  }
  return out;
}

// ---------------------------------------------------------------- RPCs
function withCtx<T>(staff: unknown, reason: unknown, fn: () => T): T {
  ctxStaff = (staff as string)?.trim() || null;
  ctxReason = (reason as string)?.trim() || null;
  try {
    return fn();
  } finally {
    ctxStaff = null;
    ctxReason = null;
  }
}
function transaction<T>(fn: () => T): T {
  const snapshot = JSON.stringify(db);
  try {
    return fn();
  } catch (e) {
    db = JSON.parse(snapshot);
    throw e;
  }
}
const PLAN_KEYS = ['main_focus', 'session_objectives', 'planned_activities', 'intervention_notes', 'patient_response', 'recommendations', 'next_appointment_plan', 'next_appointment_date'];

function rpc(name: string, args: Record<string, unknown>): unknown {
  return transaction(() => {
    switch (name) {
      case 'create_appointment': {
        const a = args.p_appointment as Record<string, unknown>;
        const ids = (args.p_patient_ids as string[]) ?? [];
        const plan = (args.p_planning as Record<string, unknown>) ?? {};
        const staff = String(a.staff_name ?? '').trim() || null;
        if (!ids.length) raise('NO_PATIENTS: Select at least one patient.');
        if (new Set(ids).size !== ids.length) raise('DUPLICATE_MEMBER: The same patient was selected more than once.');
        if (a.appointment_type === 'individual' && ids.length > 1) raise('INDIVIDUAL_LIMIT: An individual appointment can have only 1 patient.');
        if (a.appointment_type === 'group' && ids.length > 4) raise('GROUP_LIMIT: A group appointment can have at most 4 patients.');
        return withCtx(staff, null, () => {
          const row = insertRow('appointments', {
            appointment_date: a.appointment_date, start_time: a.start_time, end_time: a.end_time, discipline_id: a.discipline_id, appointment_type: a.appointment_type,
            title: String(a.title ?? '').trim() || null, therapist_name: a.therapist_name, session_notes: (a.session_notes as string) || null, cancel_reason: null, created_by_staff: staff, updated_by_staff: staff,
          });
          ids.forEach((pid) => insertRow('appointment_patients', { appointment_id: row.id, patient_id: pid, individual_notes: null, patient_response: null, updated_by_staff: staff }));
          insertRow('therapy_planning', { appointment_id: row.id, ...Object.fromEntries(PLAN_KEYS.map((k) => [k, (plan[k] as string) || null])), updated_by_staff: staff });
          return row.id;
        });
      }
      case 'reschedule_appointment': {
        const old = db.appointments.find((x) => x.id === args.p_appointment_id);
        if (!old) throw new PgError(404, 'P0002', 'APPOINTMENT_NOT_FOUND');
        if (old.status !== 'scheduled') raise(`INVALID_STATE: Only scheduled appointments can be rescheduled (current status: ${old.status}).`);
        const staff = String(args.p_staff_name ?? '').trim() || null;
        return withCtx(staff, args.p_reason, () => {
          const row = insertRow('appointments', {
            appointment_date: args.p_new_date, start_time: args.p_new_start, end_time: args.p_new_end, discipline_id: old.discipline_id, appointment_type: old.appointment_type, title: old.title,
            therapist_name: String(args.p_therapist_name ?? '').trim() || old.therapist_name, session_notes: null, cancel_reason: null, rescheduled_from_id: old.id, created_by_staff: staff, updated_by_staff: staff,
          });
          db.appointment_patients.filter((m) => m.appointment_id === old.id).forEach((m) => insertRow('appointment_patients', { appointment_id: row.id, patient_id: m.patient_id, individual_notes: null, patient_response: null, updated_by_staff: staff }));
          const tp = db.therapy_planning.find((x) => x.appointment_id === old.id);
          insertRow('therapy_planning', { appointment_id: row.id, ...Object.fromEntries(PLAN_KEYS.map((k) => [k, null])), main_focus: tp?.main_focus ?? null, session_objectives: tp?.session_objectives ?? null, planned_activities: tp?.planned_activities ?? null, updated_by_staff: staff });
          updateRow('appointments', old, { status: 'rescheduled', cancel_reason: String(args.p_reason ?? '').trim() || old.cancel_reason, updated_by_staff: staff });
          return row.id;
        });
      }
      case 'delete_appointment': {
        if (!String(args.p_reason ?? '').trim()) raise('REASON_REQUIRED: A reason is required to delete an appointment.');
        const row = db.appointments.find((x) => x.id === args.p_appointment_id);
        if (!row) return false;
        withCtx(args.p_staff_name, args.p_reason, () => deleteRow('appointments', row));
        return true;
      }
      case 'remove_appointment_patient': {
        const row = db.appointment_patients.find((x) => x.id === args.p_appointment_patient_id);
        if (!row) return false;
        withCtx(args.p_staff_name, args.p_reason, () => deleteRow('appointment_patients', row));
        return true;
      }
      default:
        throw new PgError(404, 'PGRST202', `Function ${name} not found`);
    }
  });
}

// ---------------------------------------------------------------- HTTP layer
const TABLES = new Set<string>(['disciplines', 'settings', 'staff_attribution', 'patients', 'appointments', 'appointment_patients', 'attendance', 'therapy_planning', 'audit_logs', 'authorised_users', 'v_attendance_detail']);

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
function b64(o: unknown) {
  return btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function session() {
  const exp = Math.floor(Date.now() / 1000) + 8 * 3600;
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', email: USER.email, aud: 'authenticated' })}.demo`, token_type: 'bearer', expires_in: 8 * 3600, expires_at: exp, refresh_token: 'demo-refresh', user: USER };
}

async function handle(url: URL, method: string, headers: Headers, bodyText: string | null): Promise<Response> {
  const path = url.pathname;
  if (path.startsWith('/auth/v1/')) {
    if (path === '/auth/v1/token') {
      const body = bodyText ? JSON.parse(bodyText) : {};
      if (url.searchParams.get('grant_type') === 'password' && (String(body.email).trim().toLowerCase() !== DEMO_EMAIL || body.password !== DEMO_PASSWORD))
        return json({ error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      return json(session());
    }
    if (path === '/auth/v1/user') return json(USER);
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
    return json({}, 200);
  }
  if (!path.startsWith('/rest/v1/')) return json({ message: 'not found' }, 404);
  const name = path.slice('/rest/v1/'.length);
  const wantsObject = (headers.get('accept') ?? '').includes('vnd.pgrst.object');
  const prefer = headers.get('prefer') ?? '';
  try {
    if (name.startsWith('rpc/')) {
      const out = rpc(name.slice(4), bodyText ? JSON.parse(bodyText) : {});
      save();
      return json(out);
    }
    if (!TABLES.has(name)) return json({ code: '42P01', message: `relation "${name}" does not exist` }, 404);
    const table = name as Table;
    const base: Row[] = name === 'v_attendance_detail' ? attendanceDetail() : name === 'authorised_users' ? [{ id: USER.id, user_id: USER.id }] : (db[table] as Row[]);
    const select = url.searchParams.get('select') ?? '*';
    let result: Row[] = [];
    if (method === 'GET' || method === 'HEAD') {
      result = applyFilters(base, url.searchParams);
    } else if (method === 'POST') {
      const body = bodyText ? JSON.parse(bodyText) : {};
      const items: Record<string, unknown>[] = Array.isArray(body) ? body : [body];
      const conflict = url.searchParams.get('on_conflict');
      result = transaction(() =>
        items.map((it) => {
          const existing = conflict && prefer.includes('merge-duplicates') ? (db[table] as Row[]).find((r) => String(r[conflict]) === String(it[conflict])) : undefined;
          return existing ? updateRow(table, existing, it) : insertRow(table, it);
        }),
      );
      save();
    } else if (method === 'PATCH') {
      const patch = bodyText ? JSON.parse(bodyText) : {};
      result = transaction(() => applyFilters(base, url.searchParams).map((r) => updateRow(table, r, patch)));
      save();
    } else if (method === 'DELETE') {
      if (table === 'patients' || table === 'audit_logs') throw new PgError(403, '42501', `permission denied for table ${table}`);
      result = transaction(() => applyFilters(base, url.searchParams).map((r) => (deleteRow(table, r), r)));
      save();
    }
    const total = result.length;
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : Infinity;
    const page = result.slice(offset, offset + limit);
    const rangeHeader = { 'content-range': page.length ? `${offset}-${offset + page.length - 1}/${total}` : `*/${total}` };
    if (method === 'HEAD') return new Response(null, { status: 200, headers: rangeHeader });
    if ((method === 'POST' || method === 'PATCH' || method === 'DELETE') && !prefer.includes('return=representation')) return new Response(null, { status: 204, headers: rangeHeader });
    const data = JSON.parse(JSON.stringify(embed(name, page, select)));
    if (wantsObject) {
      if (data.length !== 1) return json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${data.length} rows` }, 406);
      return json(data[0], 200, rangeHeader);
    }
    return json(data, 200, rangeHeader);
  } catch (e) {
    if (e instanceof PgError) return json({ code: e.code, message: e.message, details: e.details, hint: null }, e.status);
    return json({ code: 'XX000', message: e instanceof Error ? e.message : 'error' }, 500);
  }
}

/** fetch() replacement passed to createClient in demo mode. */
export const demoFetch: typeof fetch = async (input, init) => {
  const req = input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input));
  if (url.origin !== DEMO_URL) return fetch(input, init);
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers ?? req?.headers);
  const body = init?.body != null ? String(init.body) : req ? await req.text() : null;
  // Small delay so loading states are visible, like a real network.
  await new Promise((r) => setTimeout(r, 60));
  return handle(url, method, headers, body || null);
};
