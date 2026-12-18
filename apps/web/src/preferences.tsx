import { useState, useSyncExternalStore, useLayoutEffect } from 'react';
import { createInstance } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { Store, Sun, Moon, Monitor, CheckCircle2, Languages } from 'lucide-react';
import { Choices, ThemeStyles } from '@pos/ui-web';
import {
  DISPLAY_TEXT,
  LANGUAGE_NAMES,
  SUPPORTED_LOCALES,
  THEME_PREFERENCES,
  PREFERENCE_KEY,
  readPreferences,
  type DisplayPreferences,
  type ThemePreference,
} from '@pos/constants';

function load() {
  try {
    return readPreferences(localStorage.getItem(PREFERENCE_KEY));
  } catch {
    return readPreferences(null);
  }
}
const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: load().locale,
  initAsync: false,
  resources: { id: { translation: DISPLAY_TEXT.id }, en: { translation: DISPLAY_TEXT.en } },
});
const scheme = '(prefers-color-scheme: dark)';
function subscribe(listener: () => void) {
  const media = matchMedia(scheme);
  media.addEventListener('change', listener);
  return () => {
    media.removeEventListener('change', listener);
  };
}
const icons = { light: Sun, dark: Moon, system: Monitor };
function Preview({ theme }: { theme: ThemePreference }) {
  const modes = theme === 'system' ? ['light', 'dark'] : [theme];
  return (
    <div className="preview" aria-hidden="true">
      {modes.map((mode) => (
        <div key={mode} data-theme={mode}>
          <div className="window">
            <div className="rail">
              <i />
              <i />
              <i />
              <i />
            </div>
            <div className="chart">
              {[35, 56, 44, 76, 62, 96, 82].map((height) => (
                <i key={height} style={{ height: String(height) + '%' }} />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
export function Preferences() {
  const [prefs, setPrefs] = useState(load);
  const [failed, setFailed] = useState(false);
  const { t } = useTranslation(undefined, { i18n, lng: prefs.locale });
  const dark = useSyncExternalStore(subscribe, () => matchMedia(scheme).matches);
  const active = prefs.theme === 'system' ? (dark ? 'dark' : 'light') : prefs.theme;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = active;
    document.documentElement.lang = prefs.locale;
    document.title = t('title') + ' · POS UMKM';
  }, [active, prefs.locale, t]);
  function update(next: DisplayPreferences) {
    setPrefs(next);
    try {
      localStorage.setItem(PREFERENCE_KEY, JSON.stringify(next));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <ThemeStyles />
      <header>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
          <span className="logo">
            <Store size={21} />
          </span>
          <a href="/">
            <strong>POS UMKM</strong>
          </a>
          <span className="context">{t('dashboard')}</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-9 sm:py-14">
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        <p className="mt-2">{t('hint')}</p>
        <section className="mt-7 p-5 sm:p-8">
          <h2>{t('theme')}</h2>
          <Choices
            label={t('theme')}
            options={THEME_PREFERENCES}
            value={prefs.theme}
            onSelect={(theme) => {
              update({ ...prefs, theme });
            }}
          >
            {(theme) => {
              const Icon = icons[theme];
              return (
                <>
                  <Preview theme={theme} />
                  <span className="choice">
                    <Icon size={18} />
                    {t(theme)}
                  </span>
                </>
              );
            }}
          </Choices>
          <hr />
          <h2 className="flex items-center gap-2">
            <Languages size={19} />
            {t('language')}
          </h2>
          <div className="languages">
            <Choices
              label={t('language')}
              options={SUPPORTED_LOCALES}
              value={prefs.locale}
              onSelect={(locale) => {
                update({ ...prefs, locale });
              }}
            >
              {(locale) => (
                <span className="choice" lang={locale}>
                  {LANGUAGE_NAMES[locale]}
                </span>
              )}
            </Choices>
          </div>
        </section>
        <p role="status" className="mt-5 flex items-center gap-2 text-sm">
          {!failed && <CheckCircle2 size={16} />}
          {t(failed ? 'error' : 'saved')}
        </p>
      </main>
    </>
  );
}
