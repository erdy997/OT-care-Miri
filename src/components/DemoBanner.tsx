import { useState } from 'react';
import { FlaskConical, RotateCcw } from 'lucide-react';
import { useI18n } from '@/i18n';
import { isDemoMode } from '@/lib/supabase';
import { resetDemoData } from '@/demo/backend';

/** Shown only in the demo build. */
export function DemoBanner() {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  if (!isDemoMode) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
      <FlaskConical className="h-3.5 w-3.5" />
      <span>
        {t(
          'DEMO — fictional data only, saved in this browser. Do not enter real patient information.',
          'DEMO — data rekaan sahaja, disimpan dalam pelayar ini. Jangan masukkan maklumat pesakit sebenar.',
        )}
      </span>
      <button
        className="inline-flex items-center gap-1 font-semibold underline"
        onClick={() => {
          // Two clicks instead of window.confirm (dialogs can be blocked in embedded previews).
          if (!confirming) {
            setConfirming(true);
            setTimeout(() => setConfirming(false), 5000);
            return;
          }
          resetDemoData();
          window.location.reload();
        }}
      >
        <RotateCcw className="h-3 w-3" /> {confirming ? t('Click again to reset everything', 'Klik sekali lagi untuk set semula') : t('Reset demo data', 'Set semula data demo')}
      </button>
    </div>
  );
}
