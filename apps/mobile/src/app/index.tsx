import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, View, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { drain } from '../sales/drain';
import { StatusBar } from 'expo-status-bar';
import storage from 'expo-sqlite/kv-store';
import { mobileTheme } from '@pos/design-tokens';
import type { DisplayPreferences } from '@pos/constants';
import { load, save } from '../preferences';
import {
  request,
  vault,
  unlock,
  Denied,
  Unreachable,
  factor,
  retryable,
  type Challenge,
  type Owner,
  type Device,
  type Binding,
  type Cashier,
} from '../terminal';
import { UiProvider } from '../ui/theme';
import { PhoneStatus } from '../ui/bars';
import { SignIn, SecondStep, Setup, Registered } from '../device/Register';
import { PinLogin } from '../device/PinLogin';
import { CashierApp } from '../shell/CashierApp';
import { openSalesDb, outboxCounts } from '../sales/db';
import { lockKey, LAST_CASHIER, readLock, readRemembered, type Remembered } from '../device/memory';

export default function Screen() {
  const [prefs, setPrefs] = useState(() => load(storage));
  const system = useColorScheme();
  const mode = prefs.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.theme;
  const c = mobileTheme(mode).colors;
  const tr = (id: string, en: string) => (prefs.locale === 'id' ? id : en);
  const [busy, setBusy] = useState(true);
  const [binding, setBinding] = useState<Binding>();
  const [bound, setBound] = useState<Binding>();
  const [admin, setAdmin] = useState(false);
  const [account, setAccount] = useState<Owner>();
  const [ticket, setTicket] = useState('');
  const [cashier, setCashier] = useState<Cashier>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [remembered, setRemembered] = useState<Remembered | undefined>(() =>
    readRemembered(storage),
  );
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [epoch] = useState(() => {
    let value = 0;
    return {
      advance: () => {
        value++;
      },
      read: () => value,
    };
  });
  const permissionPrompt = useRef(false);
  function clear() {
    setError('');
    setNote('');
  }
  function lock() {
    epoch.advance();
    // Clear local access immediately even when the terminal cannot reach the API.
    if (account)
      void request('identity/devices/finish', {}, account.accessToken).catch(() => undefined);
    if (cashier?.accessToken && binding)
      void request('identity/cashier/lock', {}, cashier.accessToken, binding.did).catch(
        () => undefined,
      );
    clear();
    setAccount(undefined);
    setTicket('');
    setCashier(undefined);
    setAdmin(false);
    setDevices([]);
  }
  const onLock = useEffectEvent((ended: boolean) => {
    // Pengguna harus membuka aplikasi autentikator. Tiket bukan sesi dan hangus dalam lima menit.
    if (ticket && !ended) return;
    lock();
    if (ended) setNote(tr('Silakan masuk kembali.', 'Sign in again.'));
  });
  useEffect(() => {
    void vault
      .binding()
      .then(
        (value) => {
          if (value) setBinding(JSON.parse(value) as Binding);
        },
        () => {
          setError('Penyimpanan tidak tersedia.');
        },
      )
      .finally(() => {
        setBusy(false);
      });
    const subscription = AppState.addEventListener('change', (state) => {
      // Android reports the system permission dialog as background.
      if (state === 'background' && !permissionPrompt.current) onLock(false);
    });
    return () => {
      subscription.remove();
    };
  }, []);
  // Bilah status sebelum kasir masuk: koneksi server dan jumlah event tertunda di perangkat.
  useEffect(() => {
    if (cashier) return;
    let live = true;
    const check = () => {
      void request('health').then(
        () => {
          if (live) setOnline(true);
        },
        (err: unknown) => {
          if (live) setOnline(!(err instanceof Unreachable));
        },
      );
      if (binding)
        void openSalesDb(binding.tid)
          .then(outboxCounts)
          .then((n) => {
            if (live) setPending(n.pending);
          })
          .catch(() => undefined);
    };
    check();
    const timer = setInterval(check, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [binding, cashier]);
  useEffect(() => {
    if (!cashier || !binding) return;
    let live = true;
    const close = () => {
      if (live) onLock(true);
    };
    // Sesi kasir terkunci otomatis setelah 15 menit (TDD autentikasi). Batas 24 jam offline
    // ditangani CashierApp dengan layar kunci offline.
    const timeout = setTimeout(close, 900000);
    const timer = setInterval(() => {
      const token = cashier.accessToken;
      const check = token
        ? request('identity/cashier', undefined, token, binding.did)
        : request('health');
      void check.then(
        () => {
          // Sesi offline naik ke sesi online setelah server dapat dihubungi lagi.
          if (!token) close();
        },
        (err: unknown) => {
          if (!live) return;
          if (err instanceof Denied && token)
            void vault.bind(JSON.stringify(binding)).catch(() => undefined);
          if (token || !(err instanceof Unreachable)) close();
        },
      );
    }, 30000);
    return () => {
      live = false;
      clearTimeout(timeout);
      clearInterval(timer);
    };
  }, [cashier, binding]);
  function run(work: (current: () => boolean) => Promise<void>) {
    if (busy) return;
    const start = epoch.read();
    const current = () => epoch.read() === start;
    setBusy(true);
    clear();
    void work(current)
      .catch((err: unknown) => {
        if (!current()) return;
        if (account && err instanceof Denied && err.status === 401) lock();
        if (!account && binding && err instanceof Denied && err.status === 403)
          void vault.bind(JSON.stringify(binding)).catch(() => undefined);
        setError(
          err instanceof Denied || err instanceof Unreachable
            ? err.message
            : err instanceof Error
              ? err.message
              : tr(
                  'Periksa kode dan PIN atau hubungkan kembali ke server.',
                  'Check your credentials or reconnect.',
                ),
        );
      })
      .finally(() => {
        setBusy(false);
      });
  }
  async function owner(next: Owner, current: () => boolean) {
    const list = next.active?.permissions.includes('devices.manage')
      ? await request<Device[]>('identity/devices', undefined, next.accessToken)
      : [];
    if (!current()) return;
    clear();
    setAccount(next);
    setDevices(list);
  }
  function changePrefs(next: DisplayPreferences) {
    setPrefs(next);
    save(storage, next);
  }

  let content: React.ReactNode;
  const status = <PhoneStatus online={online} pending={pending} />;
  if (busy && !binding && !account) content = null;
  else if (bound)
    content = (
      <>
        {status}
        <Registered
          binding={bound}
          onStart={() => {
            setBound(undefined);
          }}
        />
      </>
    );
  else if (!binding || admin)
    content = (
      <>
        {status}
        {!account && ticket ? (
          <SecondStep
            busy={busy}
            error={error}
            onBack={() => {
              clear();
              setTicket('');
            }}
            onSubmit={(value) => {
              run(async (current) => {
                try {
                  const next = await request<Owner>('identity/mfa/verify', {
                    ticket,
                    ...factor(value),
                  });
                  await owner(next, current);
                  setTicket('');
                } catch (err) {
                  if (!retryable(err)) setTicket('');
                  throw err;
                }
              });
            }}
          />
        ) : !account ? (
          <SignIn
            busy={busy}
            error={error}
            note={note}
            onBack={binding ? lock : undefined}
            onSubmit={(email, password) => {
              run(async (current) => {
                const next = await request<Owner | Challenge>('identity/login', {
                  email,
                  password,
                });
                if (!('mfa' in next)) await owner(next, current);
                else if (current()) setTicket(next.ticket);
              });
            }}
          />
        ) : (
          <Setup
            key={account.active?.id ?? 'none'}
            account={account}
            devices={devices}
            current={binding?.did}
            busy={busy}
            error={error}
            note={note}
            onWorkspace={(id) => {
              run(async (current) => {
                await owner(
                  await request<Owner>('workspaces/select', { id }, account.accessToken),
                  current,
                );
              });
            }}
            onRegister={(oid, terminal) => {
              run(async () => {
                const result = await request<Binding>(
                  'identity/devices',
                  { oid, terminal, publicKey: await vault.publicKey() },
                  account.accessToken,
                );
                await vault.bind(JSON.stringify(result));
                setBinding(result);
                lock();
                setBound(result);
              });
            }}
            onRevoke={(d) => {
              run(async (current) => {
                await request('identity/devices/revoke', { did: d.did }, account.accessToken);
                if (binding?.did === d.did) {
                  await vault.bind(JSON.stringify(binding));
                  setBinding(undefined);
                }
                if (current()) setDevices(devices.filter((item) => item.did !== d.did));
              });
            }}
            onAddCashier={(oid, name, code, pin) => {
              run(async (current) => {
                await request('identity/cashiers', { oid, code, pin, name }, account.accessToken);
                if (current()) setNote(tr('Kasir tersimpan.', 'Cashier saved.'));
              });
            }}
            onSignOut={lock}
          />
        )}
      </>
    );
  else if (!cashier)
    content = (
      <>
        {status}
        <PinLogin
          remembered={remembered}
          lockedUntil={(code) => readLock(storage, code)}
          busy={busy}
          error={error}
          note={note}
          onForget={() => {
            storage.removeItemSync(LAST_CASHIER);
            setRemembered(undefined);
            clear();
          }}
          onManage={() => {
            clear();
            setAdmin(true);
          }}
          onUnlock={(code, pin) => {
            run(async (current) => {
              try {
                const result = await unlock(binding, code, pin, drain);
                if (!current()) return;
                const who = { code, name: result.name };
                storage.setItemSync(LAST_CASHIER, JSON.stringify(who));
                storage.removeItemSync(lockKey(code));
                setRemembered(who);
                setCashier(result);
              } catch (err) {
                if (err instanceof Denied && err.status === 423) {
                  const until = Date.now() + 15 * 60_000;
                  storage.setItemSync(lockKey(code), String(until));
                }
                throw err;
              }
            });
          }}
        />
      </>
    );
  else
    content = (
      <CashierApp
        binding={binding}
        cashier={cashier}
        onLock={lock}
        prefs={prefs}
        onPrefs={changePrefs}
        permissionPrompt={(open) => {
          permissionPrompt.current = open;
        }}
      />
    );
  return (
    <UiProvider mode={mode} locale={prefs.locale}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c['bg.surface'] }} edges={['top']}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <SafeAreaView
          style={{ flex: 1, backgroundColor: c['bg.canvas'] }}
          edges={['bottom', 'left', 'right']}
        >
          <View style={{ flex: 1 }}>{content}</View>
        </SafeAreaView>
      </SafeAreaView>
    </UiProvider>
  );
}
