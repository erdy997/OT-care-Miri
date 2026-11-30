import { useEffect, useState } from 'react';
import { Search, UserPlus, X } from 'lucide-react';
import type { Patient, PatientSummary } from '@/types';
import { useI18n } from '@/i18n';
import { listPatients } from '@/services/patients';
import { maskIC } from '@/utils/patients';
import { Button, Input } from '@/components/ui';
import { DisciplineBadge } from '@/components/domain';
import { useAppData } from '@/hooks/useAppData';
import { PatientFormModal } from './PatientForm';

/** Search registered patients and pick one. */
export function PatientPicker({
  excludeIds,
  onPick,
  onCancel,
  disciplineId,
}: {
  excludeIds: string[];
  onPick: (p: PatientSummary) => void;
  onCancel?: () => void;
  disciplineId?: string;
}) {
  const { t } = useI18n();
  const { disciplineById } = useAppData();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const h = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await listPatients({ search: q, status: 'all', limit: 15 });
        if (!cancelled) setRows(res.rows);
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [q]);

  const visible = rows.filter((r) => !excludeIds.includes(r.id));

  return (
    <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            autoFocus
            className="pl-8"
            placeholder={t('Search name, IC or hospital no.', 'Cari nama, No. KP atau No. hospital')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t('Search patients', 'Cari pesakit')}
          />
        </div>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} aria-label={t('Close search', 'Tutup carian')}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <ul className="mt-2 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
        {loading && <li className="px-3 py-2 text-sm text-slate-500">{t('Searching…', 'Mencari…')}</li>}
        {!loading && visible.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t('No matching patients.', 'Tiada pesakit sepadan.')}</li>}
        {!loading &&
          visible.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm hover:bg-teal-50">
                <span className="font-medium text-slate-800">{p.full_name}</span>
                <span className="text-xs text-slate-500">{maskIC(p.ic_number)}</span>
                {p.hospital_rn && <span className="text-xs text-slate-500">{p.hospital_rn}</span>}
                <span className="ml-auto">
                  <DisciplineBadge discipline={disciplineById.get(p.discipline_id)} />
                </span>
              </button>
            </li>
          ))}
      </ul>
      <div className="mt-2">
        <Button size="sm" variant="secondary" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setNewOpen(true)}>
          {t('Register new patient', 'Daftar pesakit baharu')}
        </Button>
      </div>
      <PatientFormModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        defaultDisciplineId={disciplineId}
        onSaved={(p) => {
          setNewOpen(false);
          onPick(p);
        }}
      />
    </div>
  );
}
