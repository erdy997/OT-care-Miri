import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppSettings, Discipline, StaffMember } from '@/types';
import { listDisciplines } from '@/services/disciplines';
import { DEFAULT_SETTINGS, loadSettings } from '@/services/settings';
import { listStaff } from '@/services/staff';

interface AppData {
  disciplines: Discipline[];
  disciplineById: Map<string, Discipline>;
  settings: AppSettings;
  staff: StaffMember[];
  loading: boolean;
  error: unknown;
  /** Name of the person currently using the shared login (remembered on this device). */
  actingStaff: string;
  setActingStaff: (name: string) => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AppData | null>(null);
const STAFF_KEY = 'ot-care-acting-staff';

function readStaff(): string {
  try {
    return localStorage.getItem(STAFF_KEY) ?? '';
  } catch {
    return '';
  }
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [actingStaff, setActing] = useState(readStaff());

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, s, st] = await Promise.all([listDisciplines(), loadSettings(), listStaff()]);
      setDisciplines(d);
      setSettings(s);
      setStaff(st);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setActingStaff = useCallback((name: string) => {
    setActing(name);
    try {
      localStorage.setItem(STAFF_KEY, name);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<AppData>(
    () => ({
      disciplines,
      disciplineById: new Map(disciplines.map((d) => [d.id, d])),
      settings,
      staff,
      loading,
      error,
      actingStaff,
      setActingStaff,
      refresh,
    }),
    [disciplines, settings, staff, loading, error, actingStaff, setActingStaff, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppData(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData must be used inside AppDataProvider');
  return v;
}

/** For tests: provide fixed app data. */
export const AppDataContext = Ctx;
