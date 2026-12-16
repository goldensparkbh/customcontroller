import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { i18n as i18nModule } from '../i18n.js';

/*
 * Single source of truth for the storefront language.
 * Legacy pages still read localStorage('ez_lang') and listen to 'ez-lang-change',
 * so both are kept in sync here. App remounts the routed page on change, which is
 * what makes every page (including legacy markup with data-i18n) switch language.
 */

const LangContext = createContext(null);

function readLang() {
  try {
    const v = localStorage.getItem('ez_lang');
    return v === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

function currentDict(lang) {
  const src = (typeof window !== 'undefined' && window.__EZ_I18N__) || i18nModule;
  return (src && src[lang]) || {};
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(readLang);
  const [, setI18nVersion] = useState(0);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    window.__CONFIG_LANG__ = lang;
  }, [lang]);

  useEffect(() => {
    const onExternal = () => setLangState(readLang());
    const onI18n = () => setI18nVersion((v) => v + 1);
    window.addEventListener('storage', onExternal);
    window.addEventListener('ez-i18n-updated', onI18n);
    return () => {
      window.removeEventListener('storage', onExternal);
      window.removeEventListener('ez-i18n-updated', onI18n);
    };
  }, []);

  const setLang = useCallback((next) => {
    const value = next === 'en' ? 'en' : 'ar';
    try { localStorage.setItem('ez_lang', value); } catch { /* private mode */ }
    setLangState(value);
    window.dispatchEvent(new CustomEvent('ez-lang-change', { detail: { lang: value } }));
  }, []);

  const value = useMemo(() => {
    const dict = currentDict(lang);
    const fallback = currentDict('en');
    const t = (key, vars) => {
      let s = dict[key] ?? fallback[key] ?? key;
      if (vars && typeof s === 'string') {
        Object.entries(vars).forEach(([k, v]) => { s = s.split(`{${k}}`).join(String(v)); });
      }
      return s;
    };
    return {
      lang,
      isAr: lang === 'ar',
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      setLang,
      toggleLang: () => setLang(lang === 'ar' ? 'en' : 'ar'),
      t,
    };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used inside LangProvider');
  return ctx;
}
