import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'ar' | 'en';
type Value = { lang: Lang; dir: 'rtl' | 'ltr'; t: (ar: string, en: string) => string; swap: () => void };
const Context = createContext<Value | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (document.documentElement.lang === 'en' ? 'en' : 'ar'));
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const swap = useCallback(() => setLang((now) => {
    const next = now === 'ar' ? 'en' : 'ar';
    remember('z2-lang', next);
    return next;
  }), []);
  const value = useMemo<Value>(() => ({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', t: (ar, en) => (lang === 'ar' ? ar : en), swap }), [lang, swap]);
  return <Context value={value}>{children}</Context>;
}

export function useLang() {
  const value = useContext(Context);
  if (!value) throw new Error('useLang needs LangProvider');
  return value;
}

export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private window: the choice lasts for this visit */ }
}

export const nameOf = (thing: { name: string; english_name: string | null }, lang: Lang) => (lang === 'en' && thing.english_name) || thing.name;
