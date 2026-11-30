import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Lang } from '@/utils/time';

interface I18nValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Pick the English or Bahasa Melayu text for the current language. */
  t: (en: string, ms: string) => string;
}

const I18nContext = createContext<I18nValue>({ lang: 'en', setLang: () => {}, t: (en) => en });

const KEY = 'ot-care-lang';

function readLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'ms' ? 'ms' : 'en';
  } catch {
    return 'en';
  }
}

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initial ?? readLang());
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
  }, [lang]);
  const t = useCallback((en: string, ms: string) => (lang === 'ms' ? ms : en), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
