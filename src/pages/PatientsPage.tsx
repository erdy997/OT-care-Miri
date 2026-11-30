import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, UserPlus, Users } from 'lucide-react';
import type { PatientStatus } from '@/types';
import { useI18n } from '@/i18n';
import { useAppData } from '@/hooks/useAppData';
import { useAsync } from '@/hooks/useAsync';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Select, Spinner } from '@/components/ui';
import { DisciplineBadge } from '@/components/domain';
import { PageHeader } from '@/components/PageHeader';
import { PatientFormModal } from '@/components/patients/PatientForm';
import { listPatients } from '@/services/patients';
import { friendlyError } from '@/utils/errors';
import { maskIC } from '@/utils/patients';
import { disciplineName, PATIENT_STATUS_LABELS } from '@/utils/labels';

const PAGE = 25;

export default function PatientsPage() {
  const { t, lang } = useI18n();
  const { disciplines, disciplineById } = useAppData();
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const [status, setStatus] = useState<PatientStatus | 'all'>('active');
  const [page, setPage] = useState(0);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => {
      setSearch(input);
      setPage(0);
    }, 300);
    return () => clearTimeout(h);
  }, [input]);

  const { data, loading, error, reload } = useAsync(
    () => listPatients({ search, disciplineId: disciplineId || undefined, status, limit: PAGE, offset: page * PAGE }),
    [search, disciplineId, status, page],
  );
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE)) : 1;

  return (
    <div>
      <PageHeader
        title={t('Patients', 'Pesakit')}
        subtitle={t('IC numbers are masked in lists. Open a profile to see full details.', 'No. KP disembunyikan dalam senarai. Buka profil untuk butiran penuh.')}
        actions={
          <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
            {t('Register patient', 'Daftar pesakit')}
          </Button>
        }
      />
      <Card className="mb-4" bodyClass="p-3">
        <div className="grid gap-2 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input className="pl-8" placeholder={t('Search name, IC or hospital no.', 'Cari nama, No. KP atau No. hospital')} value={input} onChange={(e) => setInput(e.target.value)} aria-label="Search patients" />
          </div>
          <Select value={disciplineId} onChange={(e) => { setDisciplineId(e.target.value); setPage(0); }} aria-label={t('Discipline', 'Disiplin')}>
            <option value="">{t('All disciplines', 'Semua disiplin')}</option>
            {disciplines.map((d) => (
              <option key={d.id} value={d.id}>
                {disciplineName(d, lang)}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value as PatientStatus | 'all'); setPage(0); }} aria-label={t('Status', 'Status')}>
            <option value="all">{t('All statuses', 'Semua status')}</option>
            {Object.entries(PATIENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v[lang]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {error ? (
        <ErrorBox message={friendlyError(error, t)} onRetry={() => void reload()} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data || data.rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="h-10 w-10" />} title={t('No patients found', 'Tiada pesakit dijumpai')} action={<Button onClick={() => setNewOpen(true)}>{t('Register patient', 'Daftar pesakit')}</Button>}>
            {search ? t('Check the spelling, or search by IC / hospital number.', 'Semak ejaan, atau cari dengan No. KP / No. hospital.') : t('Registered patients will appear here.', 'Pesakit berdaftar akan dipaparkan di sini.')}
          </EmptyState>
        </Card>
      ) : (
        <Card bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">{t('Name', 'Nama')}</th>
                  <th className="th">{t('IC no.', 'No. KP')}</th>
                  <th className="th hidden sm:table-cell">{t('Hospital no.', 'No. hospital')}</th>
                  <th className="th">{t('Discipline', 'Disiplin')}</th>
                  <th className="th hidden md:table-cell">{t('Diagnosis', 'Diagnosis')}</th>
                  <th className="th hidden sm:table-cell">{t('Status', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/patients/${p.id}`)}>
                    <td className="td">
                      <Link to={`/patients/${p.id}`} className="font-medium text-navy-900 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {p.full_name}
                      </Link>
                    </td>
                    <td className="td font-mono text-xs">{maskIC(p.ic_number)}</td>
                    <td className="td hidden sm:table-cell">{p.hospital_rn ?? '—'}</td>
                    <td className="td">
                      <DisciplineBadge discipline={disciplineById.get(p.discipline_id)} />
                    </td>
                    <td className="td hidden max-w-xs truncate md:table-cell">{p.diagnosis}</td>
                    <td className="td hidden sm:table-cell">
                      <Badge className="bg-slate-50 text-slate-700 ring-slate-500/20">{PATIENT_STATUS_LABELS[p.status][lang]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
            <span>
              {data.count} {t('patients', 'pesakit')}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                {t('Previous', 'Sebelum')}
              </Button>
              <span>
                {page + 1} / {pages}
              </span>
              <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                {t('Next', 'Seterusnya')}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <PatientFormModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onSaved={(p) => {
          setNewOpen(false);
          navigate(`/patients/${p.id}`);
        }}
      />
    </div>
  );
}
