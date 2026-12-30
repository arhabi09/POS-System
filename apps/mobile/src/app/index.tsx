import { Welcome, Signup, Workspace, type Entry } from '../owner/Entry';
import { Dashboard, type Overview, type Page } from '../owner/Dashboard';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Alert, AppState, View, useColorScheme } from 'react-native';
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

type PersonalSession = { binding: Binding; cashier: Cashier };
async function openPersonal(tid: string, outlet: string, token: string): Promise<PersonalSession> {
  const { challenge } = await request<{ challenge: string }>(
    'identity/devices/' + outlet + '/challenge',
    { tid },
  );
  const result = await request<{ binding: Binding; cashier: Cashier }>(
    'mobile/sell',
    {
      oid: outlet,
      challenge,
      publicKey: await vault.publicKey(),
      signature: await vault.sign(challenge),
    },
    token,
  );

  return { ...result, cashier: { ...result.cashier, validUntil: Date.now() + 86400000 } };
}
export default function Screen() {
  const [prefs, setPrefs] = useState(() => load(storage));
  const system = useColorScheme();
  const mode = prefs.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.theme;
  const c = mobileTheme(mode).colors;
  const tr = (id: string, en: string) => (prefs.locale === 'id' ? id : en);
  const [busy, setBusy] = useState(true);
  const [binding, setBinding] = useState<Binding>();
  const [bound, setBound] = useState<Binding>();
  const [initial, setInitial] = useState<Page>('summary');
  const [entry, choose] = useState<Entry>();
  const [saved, remember] = useState(false);
  const [outlet, select] = useState('');
  const [personal, setPersonal] = useState<Binding>();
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
  const [reports] = useState(() => new Map<string, Overview>());
  const recent = useRef<PersonalSession | undefined>(undefined);
  const syncing = useRef<Promise<void> | undefined>(undefined);
  const permissionPrompt = useRef(false);
  function clear() {
    setError('');
    setNote('');
  }
  function lock(background = false) {
    epoch.advance();
    reports.clear();
    const last = recent.current;
    recent.current = undefined;
    if (last?.cashier.accessToken)
      void request('identity/cashier/lock', {}, last.cashier.accessToken, last.binding.did).catch(
        () => undefined,
      );
    // Clear local access immediately even when the terminal cannot reach the API.
    if (account && !(background && saved))
      void request('identity/devices/finish', {}, account.accessToken).catch(() => undefined);
    if (cashier?.accessToken && (personal || binding))
      void request(
        'identity/cashier/lock',
        {},
        cashier.accessToken,
        (personal ?? binding)?.did,
      ).catch(() => undefined);
    clear();
    if (!background && saved) {
      void vault.rememberOwner('');
      remember(false);
    }
    setInitial('summary');
    setPersonal(undefined);
    select('');
    choose(undefined);
    setAccount(undefined);
    setTicket('');
    setCashier(undefined);
    setAdmin(false);
    setDevices([]);
  }
  const onLock = useEffectEvent((ended: boolean) => {
    // Pengguna harus membuka aplikasi autentikator. Tiket bukan sesi dan hangus dalam lima menit.
    if (ticket && !ended) return;
    lock(!ended);
    if (ended) setNote(tr('Silakan masuk kembali.', 'Sign in again.'));
  });
  useEffect(() => {
    void vault
      .hasOwner()
      .then(remember)
      .catch(() => undefined);
    void vault
      .binding()
      .then(
        (value) => {
          if (value) {
            const b = JSON.parse(value) as Binding;
            if (!b.personal) setBinding(b);
          }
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
  const renewSale = useEffectEvent(async () => {
    if (!cashier?.sid || !personal || !account) return;
    const at = epoch.read();
    const sid = cashier.sid;
    try {
      const update = await request<Pick<Cashier, 'accessToken' | 'provisional' | 'onlineOnly'>>(
        'mobile/renew',
        { did: personal.did, sid, oid: personal.oid },
        account.accessToken,
      );
      if (at === epoch.read())
        setCashier((prev) => (prev?.sid === sid ? { ...prev, ...update } : prev));
    } catch (e) {
      if (at === epoch.read() && e instanceof Denied) onLock(true);
    }
  });
  useEffect(() => {
    if (!personal) return;
    const timer = setInterval(() => {
      void renewSale();
    }, 5 * 60000);
    return () => {
      clearInterval(timer);
    };
  }, [personal]);
  const rotateAccount = useEffectEvent(async (token: string) => {
    const at = epoch.read();
    try {
      const next = await request<Owner>('mobile/refresh', { refreshToken: token });
      if (at !== epoch.read()) return;
      if (
        account?.active?.mid !== next.active?.mid ||
        (outlet && !next.active?.outlets.includes(outlet))
      ) {
        lock();
        return;
      }
      if (saved) await vault.rememberOwner(next.refreshToken ?? '');
      if (at === epoch.read()) setAccount(next);
    } catch (e) {
      if (at === epoch.read() && e instanceof Denied) onLock(true);
      else if (at === epoch.read() && e instanceof Unreachable) return false;
    }
    return true;
  });
  useEffect(() => {
    const token = account?.refreshToken;
    if (!token) return;
    let live = true;
    const rotate = () => {
      void rotateAccount(token).then((done) => {
        if (live && done === false) timer = setTimeout(rotate, 30000);
      });
    };
    let timer = setTimeout(rotate, 10 * 60000);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [account?.refreshToken]);
  // Kirim pembayaran tersimpan juga saat pemilik kembali ke Beranda atau membuka ulang aplikasi.
  useEffect(() => {
    const active = account?.active;
    if (!active?.is_owner || !account || cashier || binding || entry !== 'business') return;
    let live = true;
    const stopped = () => !live;
    const push = async () => {
      const raw = await vault.binding();
      if (!raw || stopped()) return;
      const b = JSON.parse(raw) as Binding;
      if (!b.personal || b.tid !== active.id || !active.outlets.includes(b.oid)) return;
      const d = await openSalesDb(b.tid + '-' + b.did);
      if (!(await outboxCounts(d)).pending || stopped()) return;
      const result = await openPersonal(active.id, b.oid, account.accessToken);
      if (result.binding.did !== b.did || !result.cashier.accessToken || stopped()) return;
      recent.current = result;
      await drain(b, result.cashier.accessToken, d);
    };
    const check = () => {
      if (syncing.current) return;
      syncing.current = push()
        .catch(() => undefined)
        .finally(() => {
          syncing.current = undefined;
        });
    };
    check();
    const timer = setInterval(check, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [account, cashier, binding, entry]);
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
          if (!(err instanceof Unreachable)) close();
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
    if (!binding && entry !== 'setup') {
      if (!current()) return;
      clear();
      setAccount(next);
      select(next.active?.outlets[0] ?? '');
      choose('business');
      return;
    }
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
  if (busy && !entry && !binding && !account) content = null;
  else if (!binding && personal && cashier && account)
    content = (
      <CashierApp
        binding={personal}
        cashier={cashier}
        onLock={() => {
          lock();
        }}
        onDashboard={(page) => {
          setInitial(page);
          recent.current = { cashier, binding: personal };
          setPersonal(undefined);
          setCashier(undefined);
        }}
        prefs={prefs}
        onPrefs={changePrefs}
        permissionPrompt={(v) => {
          permissionPrompt.current = v;
        }}
      />
    );
  else if (!binding && !entry)
    content = (
      <Welcome
        choose={(v) => {
          clear();
          if (saved) {
            void vault.rememberOwner('');
            remember(false);
          }
          choose(v);
        }}
        error={error}
        toggle={() => {
          changePrefs({ ...prefs, locale: prefs.locale === 'id' ? 'en' : 'id' });
        }}
        resume={
          saved
            ? () => {
                run(async (current) => {
                  permissionPrompt.current = true;
                  try {
                    const value = await vault.owner();
                    if (!value)
                      throw Error(
                        tr(
                          'Gunakan email atau aktifkan kunci layar Android.',
                          'Sign in with email or enable Android screen lock.',
                        ),
                      );
                    const next = await request<Owner>('mobile/refresh', { refreshToken: value });
                    if (!current()) return;
                    await vault.rememberOwner(next.refreshToken ?? '');
                    await owner(next, current);
                  } finally {
                    permissionPrompt.current = false;
                  }
                });
              }
            : undefined
        }
      />
    );
  else if (!binding && entry === 'register' && !account)
    content = (
      <Signup
        busy={busy}
        error={error}
        back={() => {
          lock();
        }}
        submit={(path, data) => {
          run(async (current) =>
            owner(await request<Owner>(path, data, undefined, undefined, true), current),
          );
        }}
      />
    );
  else if (!binding && entry === 'business' && account) {
    const active = account.active;
    content = !active ? (
      <Workspace
        account={account}
        busy={busy}
        error={error}
        back={() => {
          lock();
        }}
        submit={(path, data) => {
          run(async (current) =>
            owner(
              {
                ...(await request<Owner>(path, data, account.accessToken)),
                ...(account.refreshToken ? { refreshToken: account.refreshToken } : {}),
              },
              current,
            ),
          );
        }}
      />
    ) : (
      <Dashboard
        reports={reports}
        profile={(name, businessType) => {
          run(async (current) => {
            const next = await request<Owner>(
              'workspace/profile',
              { name, businessType },
              account.accessToken,
            );
            if (current()) {
              setAccount({ ...account, ...next });
              Alert.alert(tr('Profil usaha tersimpan.', 'Business profile saved.'));
            }
          });
        }}
        initial={initial}
        key={active.id + outlet}
        account={account}
        token={account.accessToken}
        name={account.profile.full_name}
        business={active.name}
        outlet={outlet}
        exit={() => {
          lock();
        }}
        workplace={(id) => {
          run(async (current) => {
            const next = await request<Owner>('workspaces/select', { id }, account.accessToken);
            if (current()) {
              recent.current = undefined;
              reports.clear();
              setInitial('summary');
              await owner({ ...account, ...next }, current);
            }
          });
        }}
        change={select}
        busy={busy}
        error={error}
        remember={
          account.refreshToken && !saved
            ? () => {
                run(async () => {
                  await vault.rememberOwner(account.refreshToken ?? '');
                  remember(true);
                  Alert.alert(
                    tr(
                      'Saat kembali, gunakan kunci layar HP pribadi ini.',
                      'Use your personal device lock to return.',
                    ),
                  );
                });
              }
            : undefined
        }
        sell={() => {
          run(async (current) => {
            // Tunggu pengiriman antrean sebelumnya agar sesi baru tidak mendahuluinya.
            await syncing.current;
            if (!current()) return;
            let result: PersonalSession;
            try {
              result = await openPersonal(active.id, outlet, account.accessToken);
            } catch (e) {
              const last = recent.current;
              if (
                !(e instanceof Unreachable) ||
                !last ||
                last.binding.tid !== active.id ||
                last.binding.oid !== outlet ||
                last.cashier.mid !== active.mid ||
                Date.now() >= (last.cashier.validUntil ?? 0)
              )
                throw e;
              result = last;
            }
            if (!current()) return;
            await vault.bind(JSON.stringify(result.binding));
            if (current()) {
              recent.current = undefined;
              setPersonal(result.binding);
              setCashier(result.cashier);
            }
          });
        }}
      />
    );
  } else if (bound)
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
                  const next = await request<Owner>(
                    'identity/mfa/verify',
                    {
                      ticket,
                      ...factor(value),
                    },
                    undefined,
                    undefined,
                    entry === 'business',
                  );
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
            personal={entry === 'business'}
            onRegister={
              entry === 'business'
                ? () => {
                    clear();
                    choose('register');
                  }
                : undefined
            }
            onBack={() => {
              lock();
            }}
            onSubmit={(email, password) => {
              run(async (current) => {
                const next = await request<Owner | Challenge>(
                  'identity/login',
                  {
                    email,
                    password,
                  },
                  undefined,
                  undefined,
                  entry === 'business',
                );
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
