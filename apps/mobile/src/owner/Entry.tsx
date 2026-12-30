import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Store, Smartphone, ChevronRight, Fingerprint } from 'lucide-react-native';
import { plans, type BusinessType } from '@pos/contracts';
import { T, Button, Card, Field, Icon, Message, Row, List, Thumb } from '../ui/kit';
import { useUi } from '../ui/theme';
import { request, type Owner } from '../terminal';
import { uuidv7 } from '../sales/uuid';

export type Entry = 'business' | 'setup' | 'register';
export function Welcome({
  choose,
  toggle,
  resume,
  error,
}: {
  choose: (mode: Entry) => void;
  toggle: () => void;
  resume: (() => void) | undefined;
  error: string;
}) {
  const { c, tr, locale } = useUi();
  return (
    <ScrollView
      contentContainerStyle={{
        padding: 20,
        gap: 16,
        maxWidth: 520,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 48 }}>
        <Thumb icon={Store} size={32} tint="action.primary" color="text.onPrimary" />
        <T size={16} weight={800} style={{ flex: 1 }}>
          POS UMKM
        </T>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={toggle}>
          <T weight={700} color="action.primary">
            {locale === 'id' ? 'ID  ·  EN' : 'EN  ·  ID'}
          </T>
        </Pressable>
      </View>
      <T size={28} weight={700}>
        {tr('Selamat datang!', 'Welcome!')}
      </T>
      <T size={16} color="text.secondary" style={{ marginBottom: 8 }}>
        {tr('Bagaimana Anda ingin menggunakan HP ini?', 'How will you use this phone?')}
      </T>
      {resume && (
        <Button
          icon={Fingerprint}
          label={tr('Buka dengan kunci HP', 'Use screen lock')}
          onPress={resume}
        />
      )}
      {(
        [
          [
            'business',
            Store,
            tr('Kelola usaha', 'Manage business'),
            tr(
              'Pantau toko dan langsung berjualan dari dashboard pemilik.',
              'Monitor sales and sell directly from your dashboard.',
            ),
          ],
          [
            'setup',
            Smartphone,
            tr('Siapkan kasir', 'Set up register'),
            tr(
              'Daftarkan HP toko agar staf bisa masuk dengan PIN masing-masing.',
              'Register this phone for staff to sign in with their own PIN.',
            ),
          ],
        ] as const
      ).map(([key, glyph, label, desc]) => (
        <Pressable
          accessibilityRole="button"
          key={key}
          onPress={() => {
            choose(key);
          }}
        >
          <Card
            style={{
              padding: 20,
              gap: 12,
              borderRadius: 16,
              borderColor: c[key === 'business' ? 'action.primary' : 'border.default'],
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Thumb icon={glyph} size={44} tint="action.secondary" color="action.primary" />
              <T weight={700} size={18} style={{ flex: 1 }}>
                {label}
              </T>
              <Icon as={ChevronRight} color="action.primary" />
            </View>
            <T size={15} color="text.secondary" style={{ lineHeight: 21 }}>
              {desc}
            </T>
          </Card>
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          choose('register');
        }}
        style={{ padding: 16 }}
      >
        <T center color="text.secondary">
          {tr('Belum punya akun? ', 'New here? ')}
          <T color="action.primary" weight={700}>
            {tr('Daftar', 'Sign up')}
          </T>
        </T>
      </Pressable>
      <Message text={error} danger />
    </ScrollView>
  );
}
type Props = {
  busy: boolean;
  error: string;
  back: () => void;
  submit: (path: string, data: object) => void;
};
export function Signup({ busy, error, back, submit }: Props) {
  const { tr } = useUi();
  const [email, emailTo] = useState(''),
    [name, nameTo] = useState(''),
    [otp, otpTo] = useState(''),
    [password, passTo] = useState('');
  const [sent, sentTo] = useState(''),
    [message, show] = useState(''),
    [sending, send] = useState(false);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 20, gap: 16 }}
    >
      <T size={24} weight={700}>
        {tr('Daftar akun', 'Create account')}
      </T>
      <Field
        label="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={emailTo}
      />
      <Button
        tone="secondary"
        busy={sending}
        disabled={!email.trim()}
        label={tr('Kirim kode verifikasi', 'Send verification code')}
        onPress={() => {
          send(true);
          show('');
          void request('identity/otp', { email })
            .then(
              () => {
                sentTo(email);
                show(tr('Periksa email Anda.', 'Check your inbox.'));
              },
              (e: unknown) => {
                show(e instanceof Error ? e.message : 'Gagal memuat');
              },
            )
            .finally(() => {
              send(false);
            });
        }}
      />
      <Message text={message} />
      {sent === email && !!sent && (
        <>
          <Field
            label={tr('Kode verifikasi', 'Verification code')}
            keyboardType="number-pad"
            maxLength={6}
            value={otp}
            onChangeText={otpTo}
          />
          <Field label={tr('Nama lengkap', 'Full name')} value={name} onChangeText={nameTo} />
          <Field
            label={tr('Kata sandi (minimal 12 karakter)', 'Password (12 characters minimum)')}
            secureTextEntry
            value={password}
            onChangeText={passTo}
          />
          <Button
            label={tr('Daftar', 'Sign up')}
            busy={busy}
            disabled={!name.trim() || otp.length !== 6 || password.length < 12}
            onPress={() => {
              submit('identity/register', { email, name, password, otp });
            }}
          />
        </>
      )}
      <Message text={error} danger />
      <Button tone="ghost" label={tr('Kembali', 'Back')} onPress={back} />
    </ScrollView>
  );
}
export function Workspace({ account, busy, error, back, submit }: Props & { account: Owner }) {
  const { tr } = useUi();
  const [name, nameTo] = useState(''),
    [outlet, outletTo] = useState(''),
    [type, setType] = useState<BusinessType>(),
    [choose, setChoose] = useState(false),
    [plan, setPlan] = useState<string>('Lite'),
    [requestId] = useState(uuidv7);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 20, gap: 16 }}
    >
      {account.workspaces.length > 0 ? (
        <>
          <T size={22} weight={700}>
            {tr('Pilih usaha', 'Choose business')}
          </T>
          {account.workspaces.map((w) => (
            <Button
              key={w.id}
              busy={busy}
              label={w.name}
              onPress={() => {
                submit('workspaces/select', { id: w.id });
              }}
            />
          ))}
        </>
      ) : choose ? (
        <>
          <T size={24} weight={700}>
            {tr('Pilih paket usaha', 'Choose plan')}
          </T>
          <T>
            {tr(
              'Coba gratis selama 14 hari. Dashboard HP tersedia di semua paket.',
              'Try for 14 days. Mobile dashboard included on every plan.',
            )}
          </T>
          {plans.map((p, i) => (
            <List key={p}>
              <Row
                first
                title={p}
                value={['Rp49.000', 'Rp99.000', 'Rp199.000', tr('Kontrak', 'Contract')][i]}
                selected={plan === p}
                sub={
                  p === 'Lite'
                    ? tr('1 kasir · Wajib online', '1 register · Online only')
                    : tr('Bisa offline', 'Offline available')
                }
                onPress={() => {
                  setPlan(p);
                }}
              />
            </List>
          ))}
          <Button
            label={tr('Mulai uji coba ', 'Start trial ') + plan}
            busy={busy}
            onPress={() => {
              submit('workspaces', {
                name,
                outlet: outlet.trim() || name,
                plan,
                requestId,
                businessType: type,
              });
            }}
          />
        </>
      ) : (
        <>
          <T size={22} weight={700}>
            {tr('Ceritakan tentang usaha Anda', 'Tell us about your business')}
          </T>
          <Field label={tr('Nama usaha', 'Business name')} value={name} onChangeText={nameTo} />
          <Field
            label={tr('Nama outlet (opsional)', 'Outlet name (optional)')}
            value={outlet}
            onChangeText={outletTo}
          />
          <T weight={700}>{tr('Jenis usaha', 'Business type')}</T>
          {(
            [
              [
                'retail',
                tr('Toko / retail', 'Retail'),
                tr(
                  'Barcode, satuan dus dan pcs, harga grosir',
                  'Barcodes, packs, wholesale prices',
                ),
              ],
              [
                'fnb',
                tr('Makanan & minuman', 'Food & beverage'),
                tr(
                  'Menu, resep, meja, tagihan dan tiket dapur',
                  'Menus, recipes, tables and tickets',
                ),
              ],
              [
                'hybrid',
                tr('Keduanya', 'Both'),
                tr(
                  'Gabungkan produk retail dan menu siap saji',
                  'Combine products and prepared food',
                ),
              ],
            ] as const
          ).map(([v, title, sub]) => (
            <List key={v}>
              <Row
                first
                title={title}
                sub={sub}
                selected={v === type}
                onPress={() => {
                  setType(v);
                }}
              />
            </List>
          ))}
          <Button
            disabled={!type || !name.trim()}
            label={tr('Pilih paket', 'Choose plan')}
            onPress={() => {
              setChoose(true);
            }}
          />
        </>
      )}
      <Message text={error} danger />
      <Button
        tone="ghost"
        label={tr('Kembali', 'Back')}
        onPress={() => {
          if (choose) setChoose(false);
          else back();
        }}
      />
    </ScrollView>
  );
}
