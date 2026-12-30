import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import {
  Globe,
  CircleCheck,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  ShieldCheck,
  Smartphone,
  Store,
  UserPlus,
} from 'lucide-react-native';
import {
  Button,
  Card,
  Field,
  Icon,
  KV,
  Message,
  SelectField,
  Spacer,
  T,
  Thumb,
  Titles,
} from '../ui/kit';
import { OptionList, Sheet } from '../ui/overlays';
import { useUi } from '../ui/theme';
import type { Binding, Device, Owner } from '../terminal';

const Step = ({ n }: { n: number }) => {
  const { tr } = useUi();
  return (
    <T size={12} weight={700} color="action.primary">
      {tr(`Langkah ${String(n)} dari 3`, `Step ${String(n)} of 3`)}
    </T>
  );
};
const Body = ({ children, center }: { children: React.ReactNode; center?: boolean }) => (
  <ScrollView
    keyboardShouldPersistTaps="handled"
    contentContainerStyle={{
      flexGrow: 1,
      padding: 16,
      gap: 16,
      ...(center ? { justifyContent: 'center', alignItems: 'center' } : {}),
    }}
  >
    {children}
  </ScrollView>
);

/** Frame "Daftar perangkat 1 — Masuk": Owner atau Admin masuk sekali untuk mendaftarkan ponsel. */
export function SignIn({
  personal,
  onRegister,
  busy,
  error,
  note,
  onSubmit,
  onBack,
}: {
  personal?: boolean;
  onRegister?: (() => void) | undefined;
  busy: boolean;
  error: string;
  note: string;
  onSubmit: (email: string, password: string) => void;
  onBack?: (() => void) | undefined;
}) {
  const { tr } = useUi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  return (
    <Body>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Thumb icon={Store} size={36} tint="action.primary" color="text.onPrimary" />
        <T size={16} weight={800}>
          {personal ? 'POS UMKM' : 'POS UMKM Kasir'}
        </T>
      </View>
      {!personal && <Step n={1} />}
      <Titles
        title={
          personal
            ? tr('Masuk ke akun usaha', 'Sign in to your business')
            : tr('Masuk sebagai Owner atau Admin', 'Sign in as Owner or Admin')
        }
        sub={
          personal
            ? tr(
                'Pantau usaha dari HP tanpa memakai kuota perangkat kasir.',
                'Monitor your business without using a register slot.',
              )
            : tr(
                'Dilakukan sekali untuk mendaftarkan ponsel ini sebagai kasir.',
                'Done once to register this phone as a cashier.',
              )
        }
      />
      <Field
        label={tr('Email atau nomor HP', 'Email or phone number')}
        keyboardType="email-address"
        autoCapitalize="none"
        maxLength={254}
        value={email}
        onChangeText={setEmail}
      />
      <Field
        label={tr('Kata sandi', 'Password')}
        secureTextEntry={!show}
        autoCapitalize="none"
        maxLength={128}
        value={password}
        onChangeText={setPassword}
        trail={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? tr('Sembunyikan', 'Hide') : tr('Tampilkan', 'Show')}
            onPress={() => {
              setShow(!show);
            }}
            hitSlop={12}
          >
            <Icon as={show ? EyeOff : Eye} size={16} color="text.muted" />
          </Pressable>
        }
      />
      <Message text={error} danger />
      <Message text={note} />
      <Button
        label={tr('Masuk', 'Sign in')}
        busy={busy}
        onPress={() => {
          onSubmit(email.trim(), password);
          setPassword('');
        }}
      />
      <Button
        label={tr('Masuk dengan Google', 'Sign in with Google')}
        icon={Globe}
        tone="secondary"
        disabled
        hint={tr('segera hadir', 'coming soon')}
      />
      {onRegister && (
        <Button
          tone="ghost"
          label={tr('Belum punya akun? Daftar', 'Create an account')}
          onPress={onRegister}
        />
      )}
      {onBack && <Button label={tr('Kembali', 'Back')} tone="ghost" onPress={onBack} />}
    </Body>
  );
}

/** Langkah kedua masuk Owner. Teks mengikuti frame "Auth — MFA TOTP" dan "Auth — Kode Pemulihan". */
export function SecondStep({
  busy,
  error,
  onSubmit,
  onBack,
}: {
  busy: boolean;
  error: string;
  onSubmit: (value: string) => void;
  onBack: () => void;
}) {
  const { tr } = useUi();
  const [value, setValue] = useState('');
  const [backup, setBackup] = useState(false);
  return (
    <Body>
      <Thumb icon={ShieldCheck} size={48} tint="action.secondary" color="action.primary" />
      <Titles
        title={
          backup
            ? tr('Masukkan kode pemulihan', 'Enter a recovery code')
            : tr('Verifikasi dua langkah', 'Two-step verification')
        }
        sub={
          backup
            ? tr(
                'Gunakan salah satu dari 10 kode yang Anda simpan. Tiap kode hanya bisa dipakai sekali.',
                'Use one of the 10 codes you saved. Each code works once.',
              )
            : tr(
                'Buka aplikasi autentikator (Google Authenticator, Authy) dan masukkan 6 digit kode untuk POS UMKM.',
                'Open your authenticator app (Google Authenticator, Authy) and enter the 6-digit code for POS UMKM.',
              )
        }
      />
      <Field
        key={backup ? 'recovery' : 'code'}
        label={
          backup
            ? tr('Kode pemulihan', 'Recovery code')
            : tr('Kode autentikator', 'Authenticator code')
        }
        placeholder={backup ? 'XXXX-XXXX-XXXX' : '000000'}
        keyboardType={backup ? 'default' : 'number-pad'}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={backup ? 20 : 6}
        value={value}
        onChangeText={setValue}
      />
      <Message text={error} danger />
      <Button
        label={backup ? tr('Lanjutkan', 'Continue') : tr('Verifikasi', 'Verify')}
        busy={busy}
        disabled={backup ? !value.trim() : !/^\d{6}$/.test(value)}
        onPress={() => {
          onSubmit(value);
          setValue('');
        }}
      />
      <Button
        label={
          backup
            ? tr('Kembali ke kode autentikator', 'Back to authenticator code')
            : tr('Pakai kode pemulihan', 'Use a recovery code')
        }
        tone="ghost"
        onPress={() => {
          setBackup(!backup);
          setValue('');
        }}
      />
      <Button label={tr('Batal', 'Cancel')} tone="ghost" onPress={onBack} />
    </Body>
  );
}

/** Frame "Daftar perangkat 2 — Outlet & terminal". */
export function Setup({
  account,
  devices,
  current,
  busy,
  error,
  note,
  onWorkspace,
  onRegister,
  onRevoke,
  onAddCashier,
  onSignOut,
}: {
  account: Owner;
  devices: Device[];
  current?: string | undefined;
  busy: boolean;
  error: string;
  note: string;
  onWorkspace: (id: string) => void;
  onRegister: (oid: string, terminal: string) => void;
  onRevoke: (device: Device) => void;
  onAddCashier: (oid: string, name: string, code: string, pin: string) => void;
  onSignOut: () => void;
}) {
  const { c, tr } = useUi();
  const active = account.active;
  const [oid, setOid] = useState(active?.outlets[0] ?? '');
  const [terminal, setTerminal] = useState('');
  const [sheet, setSheet] = useState<'outlet' | 'workspace' | 'cashier' | null>(null);
  const [cashier, setCashier] = useState({ name: '', code: '', pin: '' });
  const manage = active?.permissions.includes('devices.manage');
  const outletName = (id: string) =>
    active?.outletNames[active.outlets.indexOf(id)] ?? tr('Pilih outlet', 'Choose outlet');
  const list = devices.filter((d) => d.oid === oid);
  return (
    <Body>
      <Step n={2} />
      <Titles title={tr('Pilih outlet & terminal', 'Choose outlet & terminal')} />
      {account.workspaces.length > 1 && (
        <SelectField
          label={tr('Usaha', 'Business')}
          value={active?.name ?? tr('Pilih usaha', 'Choose business')}
          onPress={() => {
            setSheet('workspace');
          }}
        />
      )}
      {!active || !manage ? (
        <Message
          text={tr(
            'Buat usaha atau minta izin mengelola perangkat di dashboard.',
            'Create a business or request device access in the dashboard.',
          )}
        />
      ) : (
        <>
          <SelectField
            label="Outlet"
            value={outletName(oid)}
            onPress={() => {
              setSheet('outlet');
            }}
          />
          {list.map((d, i) => (
            <Pressable
              key={d.did}
              accessibilityRole="button"
              accessibilityHint={tr('Tahan untuk mencabut terminal', 'Long press to revoke')}
              onLongPress={() => {
                Alert.alert(d.name, tr('Cabut akses terminal ini?', 'Revoke access?'), [
                  { text: tr('Batal', 'Cancel'), style: 'cancel' },
                  {
                    text: tr('Cabut', 'Revoke'),
                    style: 'destructive',
                    onPress: () => {
                      onRevoke(d);
                    },
                  },
                ]);
              }}
              style={{
                height: 60,
                paddingHorizontal: 14,
                gap: 12,
                flexDirection: 'row',
                alignItems: 'center',
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: c['border.default'],
                backgroundColor: c['bg.surface'],
                opacity: 0.6,
              }}
            >
              <Icon as={Smartphone} size={20} color="action.primary" />
              <View style={{ flex: 1 }}>
                <T size={15} weight={700}>
                  {d.name}
                </T>
                <T size={12} weight={500} color="text.secondary">
                  T-{String(i + 1).padStart(2, '0')} ·{' '}
                  {d.did === current
                    ? tr('ponsel ini', 'this phone')
                    : tr('sudah dipakai', 'in use')}
                </T>
              </View>
            </Pressable>
          ))}
          <View
            style={{
              height: 60,
              paddingHorizontal: 14,
              gap: 12,
              flexDirection: 'row',
              alignItems: 'center',
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: c['action.primary'],
              backgroundColor: c['action.secondary'],
            }}
          >
            <Icon as={Plus} size={20} color="action.primary" />
            <View style={{ flex: 1 }}>
              <T size={15} weight={700}>
                {tr('+ Terminal baru', '+ New terminal')}
              </T>
              <T size={12} weight={500} color="text.secondary">
                T-{String(list.length + 1).padStart(2, '0')}
              </T>
            </View>
          </View>
          <Field
            label={tr('Nama terminal', 'Terminal name')}
            placeholder={tr('Contoh: HP Kasir Teras', 'Example: Front counter phone')}
            maxLength={60}
            value={terminal}
            onChangeText={setTerminal}
          />
        </>
      )}
      <Message text={error} danger />
      <Message text={note} />
      <Spacer />
      {active && manage && (
        <Button
          label={tr('Daftarkan ponsel ini', 'Register this phone')}
          busy={busy}
          disabled={!oid || !terminal.trim()}
          onPress={() => {
            onRegister(oid, terminal.trim());
          }}
        />
      )}
      {active?.permissions.includes('staff.manage') && oid !== '' && (
        <Button
          label={tr('Tambah kasir lokal', 'Add local cashier')}
          icon={UserPlus}
          tone="secondary"
          onPress={() => {
            setSheet('cashier');
          }}
        />
      )}
      <Button label={tr('Keluar', 'Sign out')} icon={LogOut} tone="ghost" onPress={onSignOut} />
      <Sheet
        open={sheet === 'outlet' || sheet === 'workspace'}
        onClose={() => {
          setSheet(null);
        }}
        title={sheet === 'outlet' ? 'Outlet' : tr('Usaha', 'Business')}
      >
        {sheet === 'outlet' ? (
          <OptionList
            options={(active?.outlets ?? []).map((id) => ({ id, label: outletName(id) }))}
            value={oid}
            onSelect={(id) => {
              setOid(id);
              setSheet(null);
            }}
          />
        ) : (
          <OptionList
            options={account.workspaces.map((w) => ({ id: w.id, label: w.name }))}
            value={active?.id ?? ''}
            onSelect={(id) => {
              setSheet(null);
              onWorkspace(id);
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={sheet === 'cashier'}
        onClose={() => {
          setSheet(null);
        }}
        title={tr('Kasir baru', 'New cashier')}
      >
        <Field
          label={tr('Nama kasir', 'Cashier name')}
          maxLength={60}
          value={cashier.name}
          onChangeText={(name) => {
            setCashier((x) => ({ ...x, name }));
          }}
        />
        <Field
          label={tr('Kode karyawan', 'Employee code')}
          autoCapitalize="characters"
          maxLength={20}
          value={cashier.code}
          onChangeText={(code) => {
            setCashier((x) => ({ ...x, code: code.toUpperCase() }));
          }}
        />
        <Field
          label={tr('PIN 6 digit', '6-digit PIN')}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={6}
          value={cashier.pin}
          onChangeText={(pin) => {
            setCashier((x) => ({ ...x, pin }));
          }}
        />
        <Button
          label={tr('Simpan kasir', 'Save cashier')}
          busy={busy}
          onPress={() => {
            onAddCashier(oid, cashier.name.trim(), cashier.code.trim(), cashier.pin);
            setCashier({ name: '', code: '', pin: '' });
            setSheet(null);
          }}
        />
      </Sheet>
    </Body>
  );
}

/** Frame "Daftar perangkat 3 — Berhasil". */
export function Registered({ binding, onStart }: { binding: Binding; onStart: () => void }) {
  const { tr } = useUi();
  return (
    <Body center>
      <Thumb icon={CircleCheck} tint="status.success.soft" color="status.success" />
      <T size={22} weight={700} center>
        {tr('Ponsel terdaftar', 'Phone registered')}
      </T>
      <T size={14} weight={500} color="text.secondary" center>
        {binding.terminal} · {binding.outlet}
      </T>
      <Card style={{ padding: 16 }}>
        <KV k={tr('Usaha', 'Business')} v={binding.business} />
        <KV
          k={tr('Data diunduh', 'Data download')}
          v={tr('Saat kasir pertama masuk', 'On first cashier sign-in')}
        />
        <KV k="Printer" v={tr('Belum diatur', 'Not set up')} />
      </Card>
      <Button label={tr('Mulai login kasir', 'Start cashier sign-in')} onPress={onStart} />
    </Body>
  );
}
