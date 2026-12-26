import type { UiLang } from '../engine/types';

export const PREFS_STORAGE_KEY = 'subhunter_prefs_v1';

export interface DetectInitialLangOptions {
  search?: string;
  storedLang?: string | null;
  navigatorLanguage?: string | null;
}

/**
 * Deterministic initial UI language detection order:
 * 1. URL query param `?lang=zh|en`
 * 2. Persisted `localStorage` preference (`subhunter_prefs_v1`)
 * 3. Browser language `navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'`
 */
export function detectInitialLang(opts?: DetectInitialLangOptions): UiLang {
  // 1. URL ?lang=zh|en
  const searchStr =
    opts?.search !== undefined
      ? opts.search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const queryLang = new URLSearchParams(searchStr).get('lang')?.trim().toLowerCase();
  if (queryLang === 'zh' || queryLang === 'en') {
    return queryLang;
  }

  // 2. localStorage
  let savedLang = opts?.storedLang;
  if (savedLang === undefined && typeof window !== 'undefined') {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      savedLang = typeof parsed?.lang === 'string' ? parsed.lang : null;
    } catch {
      savedLang = null;
    }
  }
  const normalizedSaved = savedLang?.trim().toLowerCase();
  if (normalizedSaved === 'zh' || normalizedSaved === 'en') {
    return normalizedSaved;
  }

  // 3. navigator.language
  const navLang =
    opts?.navigatorLanguage !== undefined
      ? opts.navigatorLanguage
      : typeof navigator !== 'undefined'
        ? navigator.language
        : '';

  return (navLang || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
