import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
// Other languages are separate files fetched only when chosen (keeps them out of the first download).
const LOADERS: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  es: () => import('./locales/es.json'),
  fr: () => import('./locales/fr.json'),
  pt: () => import('./locales/pt.json'),
  ar: () => import('./locales/ar.json'),
  hi: () => import('./locales/hi.json'),
};
export async function loadLanguage(lng: string) {
  if (lng === 'en' || i18n.hasResourceBundle(lng, 'translation') || !LOADERS[lng]) return;
  const mod = await LOADERS[lng]();
  i18n.addResourceBundle(lng, 'translation', mod.default, true, true);
}
/** Change language, fetching its file first so the page never flashes untranslated keys. */
export async function setLanguage(lng: string) {
  try { await loadLanguage(lng); } catch { /* network problem: English fallback stays */ }
  await i18n.changeLanguage(lng);
}

// To add a language: create src/locales/<code>.json (copy en.json), import it here and add it to LANGUAGES.
export const LANGUAGES = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'pt', label: 'Português', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'hi', label: 'हिन्दी', dir: 'ltr' },
] as const;

const STORAGE_KEY = 'locallink:lang';

function initialLanguage(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGUAGES.some((l) => l.code === saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  const browser = (navigator.language || 'en').slice(0, 2);
  return LANGUAGES.some((l) => l.code === browser) ? browser : 'en';
}

function applyDocumentLanguage(lng: string) {
  const meta = LANGUAGES.find((l) => l.code === lng) ?? LANGUAGES[0];
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

const startLng = initialLanguage();
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

applyDocumentLanguage(startLng);
if (startLng !== 'en') void setLanguage(startLng);
i18n.on('languageChanged', (lng) => {
  applyDocumentLanguage(lng);
  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    /* storage unavailable */
  }
});

export default i18n;
