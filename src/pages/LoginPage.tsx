import { useState, type FormEvent } from 'react';
import { Activity, Languages, Lock } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Button, ErrorBox, Field, Input } from '@/components/ui';
import { signIn } from '@/services/auth';
import { friendlyError } from '@/utils/errors';
import { isDemoMode } from '@/lib/supabase';
import { DEMO_EMAIL, DEMO_PASSWORD } from '@/demo/backend';

export default function LoginPage() {
  const { t, lang, setLang } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t('Enter the unit email and password.', 'Masukkan e-mel dan kata laluan unit.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(email, password);
    } catch (err) {
      setError(friendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-teal-800 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
            <Activity className="h-8 w-8 text-teal-300" />
          </div>
          <h1 className="text-2xl font-bold tracking-wide">OT CARE – Hospital Miri</h1>
          <p className="mt-1 text-sm text-navy-100">{t('Occupational Therapy Appointment, Attendance & Management System', 'Sistem Pengurusan Temujanji, Kehadiran & Terapi Carakerja')}</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6" noValidate>
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-navy-900">
              <Lock className="h-4 w-4" /> {t('Authorised staff sign in', 'Log masuk staf yang dibenarkan')}
            </h2>
            <button type="button" onClick={() => setLang(lang === 'en' ? 'ms' : 'en')} className="flex items-center gap-1 text-xs text-slate-600 hover:underline">
              <Languages className="h-3.5 w-3.5" /> {lang === 'en' ? 'Bahasa Melayu' : 'English'}
            </button>
          </div>
          {isDemoMode && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">{t('Demo version', 'Versi demo')}</p>
              <p>
                {t('Email', 'E-mel')}: <span className="font-mono">{DEMO_EMAIL}</span> · {t('Password', 'Kata laluan')}: <span className="font-mono">{DEMO_PASSWORD}</span>
              </p>
              <button
                type="button"
                className="mt-1 font-medium underline"
                onClick={() => {
                  setEmail(DEMO_EMAIL);
                  setPassword(DEMO_PASSWORD);
                }}
              >
                {t('Fill in demo login', 'Isi log masuk demo')}
              </button>
              <p className="mt-1 text-xs">{t('Fictional data only. Nothing is sent to a server.', 'Data rekaan sahaja. Tiada apa dihantar ke pelayan.')}</p>
            </div>
          )}
          {error && <ErrorBox message={error} />}
          <Field label={t('Unit email', 'E-mel unit')} htmlFor="email">
            <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('Password', 'Kata laluan')} htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={busy}>
            {t('Sign in', 'Log masuk')}
          </Button>
          <p className="text-xs text-slate-500">
            {t('Restricted to the Occupational Therapy Unit, Hospital Miri. Patient information is confidential.', 'Terhad kepada Unit Terapi Carakerja, Hospital Miri. Maklumat pesakit adalah sulit.')}
          </p>
        </form>
        <p className="mt-4 text-center text-xs text-navy-200">{t('Pre-production system – pending Hospital Miri ICT approval.', 'Sistem pra-pengeluaran – menunggu kelulusan ICT Hospital Miri.')}</p>
      </div>
    </div>
  );
}
