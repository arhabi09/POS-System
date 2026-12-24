import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PREFERENCE_KEY, readPreferences, type ThemePreference } from '@pos/constants';
import { platformAdmin, type PlatformAdmin } from '@pos/contracts';
import { z } from 'zod';
import { request, RequestError } from './api';

function loadTheme() {
  try {
    return readPreferences(localStorage.getItem(PREFERENCE_KEY)).theme;
  } catch {
    return readPreferences(null).theme;
  }
}
type Console = {
  admin: PlatformAdmin | null;
  /** True selama sesi awal diperiksa. */
  restoring: boolean;
  notice: string;
  enter: (admin: PlatformAdmin) => void;
  expire: () => void;
  signOut: () => Promise<void>;
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
};
const Context = createContext<Console | null>(null);
export function useConsole() {
  const value = use(Context);
  if (!value) throw new Error('ConsoleProvider belum dipasang.');
  return value;
}
export function ConsoleProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<PlatformAdmin | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [notice, setNotice] = useState('');
  const [theme, setThemeState] = useState(loadTheme);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    };
    sync();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
    };
  }, [theme]);
  useEffect(() => {
    void request('me', platformAdmin)
      .then(setAdmin, (error: unknown) => {
        if (!(error instanceof RequestError && error.status === 401))
          setNotice('Server tidak dapat dihubungi. Coba lagi sebentar.');
      })
      .finally(() => {
        setRestoring(false);
      });
  }, []);
  const expire = useCallback(() => {
    setAdmin(null);
    setNotice('Sesi berakhir. Masuk ulang untuk melanjutkan.');
  }, []);
  const value: Console = {
    admin,
    restoring,
    notice,
    enter: (next) => {
      setNotice('');
      setAdmin(next);
    },
    expire,
    signOut: async () => {
      await request('logout', z.unknown(), {});
      setNotice('');
      setAdmin(null);
    },
    theme,
    setTheme: (next) => {
      setThemeState(next);
      try {
        localStorage.setItem(
          PREFERENCE_KEY,
          JSON.stringify({ ...readPreferences(null), theme: next }),
        );
      } catch {
        // Penyimpanan diblokir: tema hanya berlaku di tab ini.
      }
    },
  };
  return <Context value={value}>{children}</Context>;
}

const EVERY = 60_000;
/** Data satu halaman, dimuat ulang tiap menit selama tab terlihat. Data lama tetap tampil saat gagal. */
export function useLive<T>(path: string, schema: z.ZodType<T>) {
  const { expire } = useConsole();
  const [state, setState] = useState<{ path: string; data: T; at: number }>();
  const [failed, setFailed] = useState<{ path: string; text: string }>();
  const [loading, setLoading] = useState(false);
  const wanted = useRef(path);
  const load = useCallback(
    () =>
      request(path, schema).then(
        (data) => {
          if (wanted.current !== path) return;
          setState({ path, data, at: Date.now() });
          setFailed(undefined);
        },
        (error: unknown) => {
          if (error instanceof RequestError && error.status === 401) expire();
          else if (wanted.current === path)
            setFailed({
              path,
              text:
                error instanceof RequestError
                  ? error.message
                  : 'Tidak dapat terhubung ke server. Coba lagi.',
            });
        },
      ),
    [path, schema, expire],
  );
  useEffect(() => {
    wanted.current = path;
    void load();
    const tick = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(tick, EVERY);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [path, load]);
  return {
    data: state?.path === path ? state.data : undefined,
    at: state?.path === path ? state.at : 0,
    error: failed?.path === path ? failed.text : '',
    loading,
    reload: () => {
      setLoading(true);
      void load().finally(() => {
        setLoading(false);
      });
    },
  };
}
