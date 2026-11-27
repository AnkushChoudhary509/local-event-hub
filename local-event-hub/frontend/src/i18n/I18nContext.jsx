import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import en from './en';
import hi from './hi';
import pa from './pa';
import { fmtDate, fmtDateTime, fmtTime } from '../utils/format';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
];
const DICTS = { en, hi, pa };
const Ctx = createContext(null);

function initialLang() {
  try {
    const saved = localStorage.getItem('leh_lang');
    if (saved && DICTS[saved]) return saved;
  } catch { /* storage unavailable */ }
  return 'en';
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);

  const setLang = useCallback((code) => {
    if (!DICTS[code]) return;
    setLangState(code);
    try { localStorage.setItem('leh_lang', code); } catch { /* ignore */ }
    document.documentElement.lang = code;
  }, []);

  const value = useMemo(() => {
    // Missing keys fall back to English, then to the key itself
    const t = (key, vars) => {
      let s = DICTS[lang][key] ?? en[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
      return s;
    };
    // Event text in the chosen language when a translation was provided
    const evText = (ev, field) => (lang !== 'en' && ev?.translations?.[lang]?.[field]) || ev?.[field] || '';
    const catName = (cat) => (lang !== 'en' && cat?.names?.[lang]) || cat?.name || '';
    return {
      lang, setLang, t, evText, catName,
      date: (d, o) => fmtDate(d, lang, o),
      time: (d) => fmtTime(d, lang),
      dateTime: (d) => fmtDateTime(d, lang),
    };
  }, [lang]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
