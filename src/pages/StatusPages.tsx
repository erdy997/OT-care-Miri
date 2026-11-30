import { AlertTriangle, ShieldX } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Button } from '@/components/ui';
import { signOut } from '@/services/auth';
import { useAuth } from '@/hooks/useAuth';

export function ConfigMissingPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="card max-w-lg space-y-3 p-6">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-navy-900">
          <AlertTriangle className="h-5 w-5 text-amber-600" /> OT CARE is not configured yet
        </h1>
        <p className="text-sm text-slate-700">
          This build has no Supabase connection settings. Set <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-slate-100 px-1">VITE_SUPABASE_ANON_KEY</code> (in <code>.env.local</code> for local development, or as GitHub Actions secrets for deployment) and rebuild.
        </p>
        <p className="text-sm text-slate-700">See README.md → “Configure environment variables”.</p>
        <p className="text-xs text-slate-500">Sistem belum dikonfigurasi. Sila rujuk README.md.</p>
      </div>
    </div>
  );
}

export function NotAuthorisedPage() {
  const { t } = useI18n();
  const { email } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="card max-w-lg space-y-3 p-6">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-navy-900">
          <ShieldX className="h-5 w-5 text-rose-600" /> {t('Access not authorised', 'Akses tidak dibenarkan')}
        </h1>
        <p className="text-sm text-slate-700">
          {t(
            `The account ${email ?? ''} signed in successfully but is not on the OT CARE authorised list. Ask the system administrator to add it to the authorised_users table.`,
            `Akaun ${email ?? ''} berjaya log masuk tetapi tiada dalam senarai OT CARE yang dibenarkan. Minta pentadbir sistem menambahnya ke jadual authorised_users.`,
          )}
        </p>
        <Button variant="secondary" onClick={() => void signOut()}>
          {t('Log out', 'Log keluar')}
        </Button>
      </div>
    </div>
  );
}
