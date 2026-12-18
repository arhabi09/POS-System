import { PriceLookup } from '../PriceLookup';
import { StockPanel } from '../StockPanel';
import { SalesHome } from '../sales/SalesHome';
import { useRef, useEffect, useEffectEvent, useState } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import storage from 'expo-sqlite/kv-store';
import { mobileTheme } from '@pos/design-tokens';
import { load } from '../preferences';
import PreferencesScreen from '../PreferencesScreen';
import {
  request,
  vault,
  unlock,
  Denied,
  Unreachable,
  type Owner,
  type Device,
  type Binding,
  type Cashier,
} from '../terminal';

export default function Screen() {
  const prefs = load(storage);
  const system = useColorScheme();
  const { colors: c, name: mode } = mobileTheme(
    prefs.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.theme,
  );
  const tr = (id: string, en: string) => (prefs.locale === 'id' ? id : en);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(true);
  const [binding, setBinding] = useState<Binding>();
  const [admin, setAdmin] = useState(false);
  const [account, setAccount] = useState<Owner>();
  const [cashier, setCashier] = useState<Cashier>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [oid, setOutlet] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [terminal, setTerminal] = useState('');
  const [employee, setEmployee] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [stockVariant, setStockVariant] = useState<string>();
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
  const active = account?.active;
  const setup = !binding || admin;
  const manage = active?.permissions.includes('devices.manage');
  function clear() {
    setError('');
    setNote('');
    setPin('');
    setPassword('');
    setEmployee('');
    setCode('');
    setCreating(false);
  }
  function lock() {
    epoch.advance();
    setStockVariant(undefined);
    // Clear local access immediately even when the terminal cannot reach the API.
    if (account)
      void request('identity/devices/finish', {}, account.accessToken).catch(() => undefined);
    if (cashier?.accessToken && binding)
      void request('identity/cashier/lock', {}, cashier.accessToken, binding.did).catch(
        () => undefined,
      );
    clear();
    setAccount(undefined);
    setCashier(undefined);
    setAdmin(false);
    setDevices([]);
    setEmail('');
    setTerminal('');
  }
  const onLock = useEffectEvent((ended: boolean) => {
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
  useEffect(() => {
    if (!cashier || !binding) return;
    let live = true;
    const close = () => {
      if (live) {
        onLock(true);
      }
    };
    const timeout = setTimeout(
      close,
      Math.max(0, Math.min(900000, (cashier.validUntil ?? Infinity) - Date.now())),
    );
    const timer = setInterval(() => {
      const online = cashier.accessToken;
      const check = online
        ? request('identity/cashier', undefined, online, binding.did)
        : request('health');
      void check.then(
        () => {
          if (!online) close();
        },
        (err: unknown) => {
          if (!live) return;
          if (err instanceof Denied && online)
            void vault.bind(JSON.stringify(binding)).catch(() => undefined);
          if (online || !(err instanceof Unreachable)) close();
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
    setError('');
    setNote('');
    void work(current)
      .catch((err: unknown) => {
        if (!current()) return;
        if (account && err instanceof Denied && err.status === 401) lock();
        if (!account && binding && err instanceof Denied && err.status === 403)
          void vault.bind(JSON.stringify(binding)).catch(() => undefined);
        setError(
          err instanceof Denied || err instanceof Unreachable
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
    setOutlet(next.active?.outlets[0] ?? '');
    setDevices(list);
  }
  const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: c['bg.canvas'] },
    body: {
      flexGrow: 1,
      justifyContent: 'center',
      alignSelf: 'center',
      width: '100%',
      maxWidth: 510,
      padding: 22,
      gap: 20,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    mark: {
      height: 42,
      width: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c['action.primary'],
    },
    brand: { fontSize: 18, fontFamily: 'InterBold', color: c['action.primary'], flex: 1 },
    title: { fontFamily: 'InterBold', fontSize: 27, letterSpacing: -0.7, color: c['text.primary'] },
    label: { fontFamily: 'InterBold', fontSize: 14, color: c['text.primary'] },
    small: { fontFamily: 'Inter', fontSize: 14, lineHeight: 21, color: c['text.secondary'] },
    card: {
      backgroundColor: c['bg.surface'],
      borderRadius: 22,
      padding: 21,
      gap: 16,
      borderWidth: 1,
      borderColor: c['border.default'],
    },
    input: {
      borderWidth: 1,
      borderRadius: 12,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      height: 52,
      fontFamily: 'Inter',
      fontSize: 16,
      paddingHorizontal: 14,
    },
    button: {
      minHeight: 48,
      padding: 12,
      borderRadius: 12,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });
  function button(label: string, onPress: () => void, primary = false) {
    return (
      <Pressable
        accessibilityRole="button"
        key={label}
        disabled={busy}
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: primary ? c['action.primary'] : c['action.secondary'],
            opacity: pressed || busy ? 0.62 : 1,
          },
        ]}
      >
        <Text
          style={[styles.label, { color: primary ? c['text.onPrimary'] : c['action.primary'] }]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }
  function field(
    label: string,
    value: string,
    change: (value: string) => void,
    kind: 'text' | 'email' | 'password' | 'pin' | 'code' = 'text',
  ) {
    return (
      <View key={label} style={{ gap: 7 }}>
        <Text style={styles.label}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          editable={!busy}
          value={value}
          onChangeText={(v) => {
            change(kind === 'code' ? v.toUpperCase() : v);
          }}
          maxLength={
            kind === 'pin'
              ? 6
              : kind === 'code'
                ? 20
                : kind === 'email'
                  ? 254
                  : kind === 'password'
                    ? 128
                    : 60
          }
          autoCapitalize={kind === 'code' ? 'characters' : 'none'}
          keyboardType={
            kind === 'email' ? 'email-address' : kind === 'pin' ? 'number-pad' : 'default'
          }
          secureTextEntry={kind === 'pin' || kind === 'password'}
          style={styles.input}
        />
      </View>
    );
  }
  const credentials = (
    <>
      {field(tr('Kode karyawan', 'Employee code'), code, setCode, 'code')}
      {field(tr('PIN 6 digit', '6-digit PIN'), pin, setPin, 'pin')}
    </>
  );
  const back = tr('Kembali', 'Back');
  if (settings)
    return (
      <View style={{ flex: 1, backgroundColor: c['bg.canvas'] }}>
        <PreferencesScreen />
        <View style={{ padding: 24 }}>
          {button(back, () => {
            setSettings(false);
          })}
        </View>
      </View>
    );
  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <View style={styles.mark}>
            <Text style={[styles.title, { fontSize: 22, color: c['text.onPrimary'] }]}>P</Text>
          </View>
          <Text style={styles.brand}>POS UMKM</Text>
          {!account &&
            !cashier &&
            button(tr('Tampilan', 'Display'), () => {
              clear();
              setSettings(true);
            })}
        </View>
        <View style={styles.card}>
          <Text style={[styles.label, { color: c['action.primary'], letterSpacing: 1.5 }]}>
            {setup ? tr('PENGATURAN TERMINAL', 'TERMINAL SETUP') : binding.business}
          </Text>
          <Text accessibilityRole="header" style={styles.title}>
            {setup
              ? account
                ? creating
                  ? tr('Kasir baru', 'New cashier')
                  : tr('Siapkan terminal', 'Set up terminal')
                : tr('Masuk sebagai pengelola', 'Manager sign-in')
              : cashier
                ? cashier.name
                : tr('Masuk kasir', 'Cashier sign-in')}
          </Text>
          {setup ? (
            !account ? (
              <>
                <Text style={styles.small}>
                  {tr(
                    'Gunakan akun pemilik atau staf yang berizin untuk menghubungkan perangkat ke outlet.',
                    'Use an authorized account to connect this device to an outlet.',
                  )}
                </Text>
                {field('Email', email, setEmail, 'email')}
                {field(tr('Kata sandi', 'Password'), password, setPassword, 'password')}
                {button(
                  tr('Masuk', 'Sign in'),
                  () => {
                    run(async (current) => {
                      setPassword('');
                      await owner(
                        await request<Owner>('identity/login', { email, password }),
                        current,
                      );
                    });
                  },
                  true,
                )}
                {binding && button(back, lock)}
              </>
            ) : creating ? (
              <>
                {field(tr('Nama kasir', 'Cashier name'), employee, setEmployee)}
                {credentials}
                {button(
                  tr('Simpan kasir', 'Save cashier'),
                  () => {
                    run(async (current) => {
                      setPin('');
                      await request(
                        'identity/cashiers',
                        { oid, code, pin, name: employee },
                        account.accessToken,
                      );
                      if (current()) {
                        clear();
                        setNote(tr('Kasir tersimpan.', 'Cashier saved.'));
                      }
                    });
                  },
                  true,
                )}
                {button(back, clear)}
              </>
            ) : (
              <>
                <Text style={styles.label}>{tr('Usaha', 'Business')}</Text>
                {account.workspaces.map((w) => (
                  <View key={w.id}>
                    {button(
                      (active?.id === w.id ? '✓  ' : '') + w.name,
                      () => {
                        run(async (current) => {
                          await owner(
                            await request<Owner>(
                              'workspaces/select',
                              { id: w.id },
                              account.accessToken,
                            ),
                            current,
                          );
                        });
                      },
                      w.id === active?.id,
                    )}
                  </View>
                ))}
                {!manage || !active ? (
                  <Text style={styles.small}>
                    {tr(
                      'Buat usaha atau minta izin mengelola perangkat di dashboard.',
                      'Create a business or request device access in the dashboard.',
                    )}
                  </Text>
                ) : (
                  <>
                    <Text style={styles.label}>Outlet</Text>
                    {active.outlets.map((id, i) => (
                      <View key={id}>
                        {button(
                          (oid === id ? '✓  ' : '') + String(active.outletNames[i]),
                          () => {
                            setOutlet(id);
                            clear();
                          },
                          oid === id,
                        )}
                      </View>
                    ))}
                    {oid !== '' && (
                      <>
                        {active.permissions.includes('staff.manage') &&
                          button(tr('Tambah kasir lokal', 'Add local cashier'), () => {
                            clear();
                            setCreating(true);
                          })}
                        {devices
                          .filter((d) => d.oid === oid)
                          .map((d) => (
                            <View key={d.did}>
                              {button(tr('Cabut terminal ', 'Revoke terminal ') + d.name, () => {
                                Alert.alert(
                                  d.name,
                                  tr('Cabut akses terminal ini?', 'Revoke access?'),
                                  [
                                    { text: back, style: 'cancel' },
                                    {
                                      text: tr('Cabut', 'Revoke'),
                                      style: 'destructive',
                                      onPress: () => {
                                        run(async (current) => {
                                          await request(
                                            'identity/devices/revoke',
                                            { did: d.did },
                                            account.accessToken,
                                          );
                                          if (binding?.did === d.did) {
                                            await vault.bind(JSON.stringify(binding));
                                            setBinding(undefined);
                                          }
                                          if (current())
                                            setDevices(
                                              devices.filter((item) => item.did !== d.did),
                                            );
                                        });
                                      },
                                    },
                                  ],
                                );
                              })}
                            </View>
                          ))}
                        {field(tr('Nama terminal', 'Terminal name'), terminal, setTerminal)}
                        {button(
                          tr('Hubungkan perangkat', 'Connect device'),
                          () => {
                            run(async () => {
                              const result = await request<Binding>(
                                'identity/devices',
                                { oid, terminal, publicKey: await vault.publicKey() },
                                account.accessToken,
                              );
                              await vault.bind(JSON.stringify(result));
                              setBinding(result);
                              lock();
                            });
                          },
                          true,
                        )}
                      </>
                    )}
                  </>
                )}
                {button(tr('Keluar pengelola', 'Sign out manager'), lock)}
              </>
            )
          ) : (
            <>
              <Text style={styles.small}>
                {binding.outlet} / {binding.terminal}
              </Text>
              {cashier ? (
                <>
                  <Text style={styles.label}>
                    {cashier.accessToken
                      ? tr('Sesi kasir online', 'Online session')
                      : tr('Sesi kasir offline', 'Offline session')}
                  </Text>
                  <Text style={styles.small}>
                    {tr('Identitas terverifikasi.', 'Identity verified.')}
                  </Text>
                  {cashier.accessToken && cashier.permissions.includes('products.read') && (
                    <PriceLookup
                      token={cashier.accessToken}
                      device={binding.did}
                      permissionPrompt={(open) => {
                        permissionPrompt.current = open;
                      }}
                      colors={c}
                      tr={tr}
                      onDenied={() => {
                        lock();
                      }}
                      {...(cashier.permissions.includes('inventory.read')
                        ? { selected: stockVariant, onSelect: setStockVariant }
                        : {})}
                    />
                  )}
                  {(cashier.accessToken ?? cashier.mid) && (
                    <SalesHome
                      binding={binding}
                      token={cashier.accessToken}
                      cashierMid={cashier.mid}
                      validUntil={cashier.accessToken ? undefined : cashier.validUntil}
                      colors={c}
                      tr={tr}
                      onDenied={() => {
                        lock();
                      }}
                      permissionPrompt={(open) => {
                        permissionPrompt.current = open;
                      }}
                    />
                  )}
                  {cashier.accessToken &&
                    stockVariant &&
                    cashier.permissions.includes('inventory.read') && (
                      <StockPanel
                        key={stockVariant}
                        variant={stockVariant}
                        token={cashier.accessToken}
                        device={binding.did}
                        permissions={cashier.permissions}
                        colors={c}
                        tr={tr}
                        onDenied={() => {
                          lock();
                        }}
                      />
                    )}
                  {button(tr('Kunci & ganti kasir', 'Lock & switch cashier'), lock, true)}
                </>
              ) : (
                <>
                  {credentials}
                  {button(
                    tr('Masuk kasir', 'Sign in cashier'),
                    () => {
                      run(async (current) => {
                        setPin('');
                        const result = await unlock(binding, code.trim(), pin);
                        if (current()) {
                          clear();
                          setCashier(result);
                        }
                      });
                    },
                    true,
                  )}
                  {button(tr('Kelola terminal', 'Manage terminal'), () => {
                    clear();
                    setAdmin(true);
                  })}
                </>
              )}
            </>
          )}
          {busy && <Text style={styles.small}>{tr('Memproses…', 'Working…')}</Text>}
          {error !== '' && (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.small, { color: c['action.danger'] }]}
            >
              {error}
            </Text>
          )}
          {note !== '' && <Text style={styles.small}>{note}</Text>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
