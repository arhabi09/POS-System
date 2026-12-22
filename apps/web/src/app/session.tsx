import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { PREFERENCE_KEY, readPreferences, type DisplayPreferences } from '@pos/constants';
import { sessionSchema, type Session } from '@pos/contracts';
import { csrf, refresh, request, RequestError } from '../account-api';

function loadPrefs() {
  try {
    return readPreferences(localStorage.getItem(PREFERENCE_KEY));
  } catch {
    return readPreferences(null);
  }
}

export type App = {
  session: Session | undefined;
  /** True selama sesi awal dipulihkan dari cookie refresh. */
  restoring: boolean;
  busy: boolean;
  error: string;
  notice: string;
  setError: (v: string) => void;
  setNotice: (v: string) => void;
  prefs: DisplayPreferences;
  /** False bila preferensi tidak bisa disimpan (penyimpanan peramban diblokir). */
  prefsSaved: boolean;
  setPrefs: (next: DisplayPreferences) => void;
  tr: (id: string, en: string) => string;
  syncPlan: (id: string, plan: string, capacity: number | null) => void;
  enter: (next: Session) => void;
  /** Jalankan aksi async dengan status sibuk, galat dan 401 ditangani satu tempat. */
  run: (work: () => Promise<void>) => void;
  /** Panggil API dengan token sesi; 401 dicoba sekali lagi setelah refresh. */
  api: (path: string, body?: unknown) => Promise<unknown>;
  signOut: (all?: boolean) => void;
  /** Outlet terpilih di TopBar; dipakai halaman Penjualan, Persediaan dan Perangkat. */
  outlet: string;
  setOutlet: (id: string) => void;
};
const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const app = use(AppContext);
  if (!app) throw new Error('AppProvider belum dipasang.');
  return app;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefsState] = useState(loadPrefs);
  const [session, setSession] = useState<Session>();
  const [restoring, setRestoring] = useState(() => Boolean(csrf()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [picked, setOutlet] = useState('');
  const [prefsSaved, setPrefsSaved] = useState(true);
  const tr = (id: string, en: string) => (prefs.locale === 'id' ? id : en);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      document.documentElement.dataset.theme =
        prefs.theme === 'system' ? (media.matches ? 'dark' : 'light') : prefs.theme;
    };
    document.documentElement.lang = prefs.locale;
    sync();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
    };
  }, [prefs]);

  useEffect(() => {
    if (!csrf()) return;
    let live = true;
    void refresh()
      .then(
        (next) => {
          if (live) setSession(next);
        },
        () => {
          if (live) setSession(undefined);
        },
      )
      .finally(() => {
        if (live) setRestoring(false);
      });
    return () => {
      live = false;
    };
  }, []);

  function setPrefs(next: DisplayPreferences) {
    setPrefsState(next);
    try {
      localStorage.setItem(PREFERENCE_KEY, JSON.stringify(next));
      setPrefsSaved(true);
    } catch {
      // Penyimpanan diblokir: preferensi hanya berlaku di tab ini.
      setPrefsSaved(false);
    }
  }
  function enter(next: Session) {
    setError('');
    setNotice('');
    setSession(next);
  }
  // Ref, bukan state: dua klik cepat dalam satu render tetap terhitung sebagai satu aksi.
  const inFlight = useRef(false);
  function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    void work()
      .catch((err: unknown) => {
        if (err instanceof RequestError && err.status === 401 && session) setSession(undefined);
        setError(
          err instanceof RequestError
            ? err.message
            : tr('Tidak dapat terhubung. Coba lagi.', 'Connection failed. Please retry.'),
        );
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(false);
      });
  }
  async function api(path: string, body?: unknown) {
    try {
      return await request(path, body, session?.accessToken);
    } catch (err) {
      if (!(err instanceof RequestError) || err.status !== 401 || !session) throw err;
      const next = await refresh();
      setSession(next);
      if (next.profile.email !== session.profile.email || next.active?.id !== session.active?.id)
        throw new RequestError(403, tr('Usaha aktif berubah.', 'Active business changed.'));
      return request(path, body, next.accessToken);
    }
  }
  function signOut(all = false) {
    run(async () => {
      await request('identity/logout', { all });
      setSession(undefined);
    });
  }
  const outlets = session?.active?.outlets ?? [];
  const outlet = outlets.includes(picked) ? picked : (outlets[0] ?? '');
  const value: App = {
    outlet,
    setOutlet,
    session,
    restoring,
    busy,
    error,
    notice,
    setError,
    setNotice,
    prefs,
    prefsSaved,
    setPrefs,
    tr,
    syncPlan: (id, plan, capacity) => {
      setSession((s) =>
        s?.active?.id === id
          ? { ...s, active: { ...s.active, plan, outletCapacity: capacity } }
          : s,
      );
    },
    enter,
    run,
    api,
    signOut,
  };
  return <AppContext value={value}>{children}</AppContext>;
}

/** Ubah balasan API menjadi sesi tervalidasi. */
export const toSession = (data: unknown) => sessionSchema.parse(data);
