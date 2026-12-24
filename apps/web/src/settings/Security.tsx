import { useEffect, useState, type ReactNode } from 'react';
import { create } from 'qrcode';
import { Check, Copy, Download, KeyRound, Mail, ShieldCheck, ShieldOff } from 'lucide-react';
import {
  accountSecuritySchema,
  mfaSetupSchema,
  recoveryCodesSchema,
  weakPin,
} from '@pos/contracts';
import type { z } from 'zod';
import { useApp } from '../app/session';
import { Alert, Button, Card, CodeBoxes, Field } from '../ui/kit';
import { Badge } from '../ui/dialog';

function Section({
  title,
  sub,
  right,
  children,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-center gap-3 border-b border-[var(--pos-border-default)] px-5 py-4">
        <div className="grid flex-1 gap-0.5">
          <h3 className="text-base font-bold">{title}</h3>
          {sub && <p className="text-[13px] text-[var(--pos-text-muted)]">{sub}</p>}
        </div>
        {right}
      </div>
      <div className="grid gap-3.5 p-5">{children}</div>
    </Card>
  );
}
/** QR digambar di peramban sehingga kunci tidak pernah dikirim ke layanan lain. */
function Qr({ text, label }: { text: string; label: string }) {
  const { size, data } = create(text, { errorCorrectionLevel: 'M' }).modules;
  let path = '';
  data.forEach((on, i) => {
    if (on) path += `M${String(i % size)} ${String(Math.floor(i / size))}h1v1h-1z`;
  });
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-2 -2 ${String(size + 4)} ${String(size + 4)}`}
      shapeRendering="crispEdges"
      className="size-40 shrink-0 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] bg-white"
    >
      <path d={path} fill="#141A2E" />
    </svg>
  );
}

/** Frame "Pengaturan · Profil & keamanan": kata sandi, verifikasi dua langkah dan PIN pemilik. */
export function SecuritySettings() {
  const { tr, session } = useApp();
  if (!session) return null;
  return (
    <section className="grid gap-5" aria-labelledby="keamanan">
      <div className="grid gap-1">
        <h2 id="keamanan" className="text-xl font-bold">
          {tr('Profil & keamanan', 'Profile & security')}
        </h2>
        <p className="text-sm [overflow-wrap:anywhere] text-[var(--pos-text-secondary)]">
          {session.profile.full_name} · {session.profile.email}
        </p>
      </div>
      <Password />
      <TwoStep />
      {session.active?.is_owner && session.active.outlets[0] && (
        <OwnerPin outlet={session.active.outlets[0]} email={session.profile.email} />
      )}
    </section>
  );
}

function Password() {
  const { tr, api, run, busy, setNotice } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <Section title={tr('Kata sandi', 'Password')}>
      <form
        className="grid items-start gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('identity/password', { current, password: next });
            setCurrent('');
            setNext('');
            setNotice(
              tr(
                'Kata sandi diganti. Perangkat lain sudah dikeluarkan.',
                'Password changed. Other devices were signed out.',
              ),
            );
          });
        }}
      >
        <Field
          label={tr('Kata sandi saat ini', 'Current password')}
          type="password"
          autoComplete="current-password"
          height={44}
          required
          maxLength={128}
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
          }}
        />
        <Field
          label={tr('Kata sandi baru', 'New password')}
          type="password"
          autoComplete="new-password"
          height={44}
          required
          minLength={12}
          maxLength={128}
          hint={tr('Minimal 12 karakter', 'At least 12 characters')}
          value={next}
          onChange={(e) => {
            setNext(e.target.value);
          }}
        />
        <div className="md:col-span-2">
          <Button size={44} icon={Check} busy={busy} disabled={!current || next.length < 12}>
            {tr('Ganti kata sandi', 'Change password')}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function TwoStep() {
  const { tr, api, run, busy, setNotice } = useApp();
  const [state, setState] = useState<z.infer<typeof accountSecuritySchema>>();
  const [failed, setFailed] = useState(false);
  const [setup, setSetup] = useState<z.infer<typeof mfaSetupSchema>>();
  const [codes, setCodes] = useState<string[]>();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [proof, setProof] = useState('');
  useEffect(() => {
    let live = true;
    api('identity/security').then(
      (data) => {
        if (live) setState(accountSecuritySchema.parse(data));
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
    // Cukup sekali saat kartu dibuka; perubahan berikutnya disimpan di state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const passwordField = (
    <Field
      label={tr('Kata sandi saat ini', 'Current password')}
      type="password"
      autoComplete="current-password"
      height={44}
      required
      maxLength={128}
      value={password}
      onChange={(e) => {
        setPassword(e.target.value);
      }}
    />
  );
  return (
    <Section
      title={tr('Verifikasi dua langkah (TOTP)', 'Two-step verification (TOTP)')}
      sub={tr('Disarankan untuk Owner & Akuntan', 'Recommended for owners & accountants')}
      right={
        state &&
        (state.mfa ? (
          <Badge tone="success" icon={ShieldCheck} label={tr('Aktif', 'On')} />
        ) : (
          <Badge tone="warning" label={tr('Belum aktif', 'Off')} />
        ))
      }
    >
      {!state &&
        (failed ? (
          <Alert text={tr('Gagal memuat status keamanan.', 'Failed to load security status.')} />
        ) : (
          <p className="text-sm text-[var(--pos-text-secondary)]">{tr('Memuat…', 'Loading…')}</p>
        ))}
      {state && !state.mfa && !setup && (
        <form
          className="grid items-end gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              setSetup(mfaSetupSchema.parse(await api('identity/mfa/setup', { password })));
              setPassword('');
            });
          }}
        >
          <p className="text-sm text-[var(--pos-text-secondary)] md:col-span-2">
            {tr(
              'Masuk di perangkat baru akan meminta kode dari ponsel Anda, jadi kata sandi yang bocor saja tidak cukup.',
              'Signing in on a new device will ask for a code from your phone, so a leaked password is not enough.',
            )}
          </p>
          {passwordField}
          <div>
            <Button size={44} icon={ShieldCheck} busy={busy} disabled={!password}>
              {tr('Mulai aktifkan', 'Start setup')}
            </Button>
          </div>
        </form>
      )}
      {state && !state.mfa && setup && (
        <form
          className="flex flex-col gap-6 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const result = recoveryCodesSchema.parse(await api('identity/mfa/enable', { code }));
              setCodes(result.codes);
              setState({ mfa: true, recovery: result.codes.length });
              setSetup(undefined);
              setCode('');
              setNotice(
                tr(
                  'Verifikasi dua langkah aktif. Simpan kode pemulihan sekarang.',
                  'Two-step verification is on. Save your recovery codes now.',
                ),
              );
            });
          }}
        >
          <Qr text={setup.uri} label={tr('QR autentikator', 'Authenticator QR')} />
          <div className="grid content-start justify-items-start gap-2.5 text-sm font-medium">
            <p>
              {tr(
                '1. Pindai QR dengan Google Authenticator / Authy',
                '1. Scan the QR with Google Authenticator / Authy',
              )}
            </p>
            <p className="[overflow-wrap:anywhere]">
              {tr('2. Atau ketik kunci:', '2. Or type the key:')}{' '}
              {setup.secret.match(/.{1,4}/g)?.join(' ')}
            </p>
            <p>
              {tr(
                '3. Masukkan 6 digit kode untuk konfirmasi',
                '3. Enter the 6-digit code to confirm',
              )}
            </p>
            <CodeBoxes
              compact
              value={code}
              onChange={setCode}
              label={tr('Kode autentikator', 'Authenticator code')}
            />
            <Button icon={ShieldCheck} busy={busy} disabled={!/^\d{6}$/.test(code)}>
              {tr('Aktifkan', 'Turn on')}
            </Button>
          </div>
        </form>
      )}
      {codes && <RecoveryCodes codes={codes} />}
      {state?.mfa && (
        <form
          className="grid items-start gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const value = proof.trim();
              await api('identity/mfa/disable', {
                password,
                ...(/^\d{6}$/.test(value) ? { code: value } : { recovery: value }),
              });
              setState({ mfa: false, recovery: 0 });
              setCodes(undefined);
              setPassword('');
              setProof('');
              setNotice(
                tr('Verifikasi dua langkah dimatikan.', 'Two-step verification turned off.'),
              );
            });
          }}
        >
          <p className="text-sm text-[var(--pos-text-secondary)] md:col-span-2">
            {tr(
              `Sisa ${String(state.recovery)} kode pemulihan. Untuk membuat kode baru, matikan lalu aktifkan lagi.`,
              `${String(state.recovery)} recovery codes left. To get new codes, turn this off and on again.`,
            )}
          </p>
          {passwordField}
          <Field
            label={tr('Kode autentikator atau pemulihan', 'Authenticator or recovery code')}
            autoComplete="one-time-code"
            height={44}
            required
            maxLength={20}
            value={proof}
            onChange={(e) => {
              setProof(e.target.value);
            }}
          />
          <div className="md:col-span-2">
            <Button size={44} tone="danger" icon={ShieldOff} busy={busy}>
              {tr('Matikan', 'Turn off')}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const { tr, setNotice, setError } = useApp();
  const text = codes.join('\n');
  return (
    <div className="grid gap-2.5 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-40 flex-1 text-sm font-bold">
          {tr('Kode pemulihan (hanya tampil sekali)', 'Recovery codes (shown only once)')}
        </p>
        <Button
          type="button"
          tone="ghost"
          size={36}
          icon={Download}
          onClick={() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(
              new Blob(['Kode pemulihan POS UMKM\n\n' + text + '\n'], { type: 'text/plain' }),
            );
            a.download = 'kode-pemulihan-pos-umkm.txt';
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          {tr('Unduh .txt', 'Download .txt')}
        </Button>
        <Button
          type="button"
          tone="ghost"
          size={36}
          icon={Copy}
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => {
                setNotice(tr('Kode pemulihan disalin.', 'Recovery codes copied.'));
              },
              () => {
                setError(
                  tr(
                    'Peramban menolak menyalin. Unduh berkasnya.',
                    'The browser blocked copying. Download the file.',
                  ),
                );
              },
            );
          }}
        >
          {tr('Salin', 'Copy')}
        </Button>
      </div>
      <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {codes.map((item) => (
          <li
            key={item}
            className="rounded-[var(--pos-radius-sm)] bg-[var(--pos-bg-surface)] px-2.5 py-2 font-mono text-[13px] font-semibold"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** PIN pemilik untuk menyetujui perubahan QRIS dan pembayaran. Diganti dengan kode email. */
function OwnerPin({ outlet, email }: { outlet: string; email: string }) {
  const { tr, api, run, busy, setNotice } = useApp();
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [pin, setPin] = useState('');
  const send = () => {
    run(async () => {
      await api('identity/otp', { email });
      setSent(true);
      setNotice(tr(`Kode dikirim ke ${email}.`, `Code sent to ${email}.`));
    });
  };
  const weak = pin.length === 6 && weakPin(pin);
  return (
    <Section
      title={tr('PIN pemilik', 'Owner PIN')}
      sub={tr(
        'Untuk menyetujui perubahan QRIS dan pembayaran',
        'Approves QRIS and payment changes',
      )}
    >
      {!sent ? (
        <div>
          <Button tone="secondary" size={44} icon={Mail} busy={busy} onClick={send}>
            {tr('Atur ulang lewat email', 'Reset by email')}
          </Button>
        </div>
      ) : (
        <form
          className="grid items-start gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('payments/' + outlet + '/pin', { otp, pin, replace: true });
              setSent(false);
              setOtp('');
              setPin('');
              setNotice(tr('PIN pemilik diganti.', 'Owner PIN changed.'));
            });
          }}
        >
          <Field
            label={tr('Kode dari email', 'Code from email')}
            inputMode="numeric"
            autoComplete="one-time-code"
            height={44}
            required
            pattern="\d{6}"
            maxLength={6}
            value={otp}
            onChange={(e) => {
              setOtp(e.target.value);
            }}
          />
          <PinField value={pin} onChange={setPin} weak={weak} />
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Button
              size={44}
              icon={KeyRound}
              busy={busy}
              disabled={!/^\d{6}$/.test(pin) || !/^\d{6}$/.test(otp) || weak}
            >
              {tr('Simpan PIN', 'Save PIN')}
            </Button>
            <Button type="button" tone="ghost" size={44} disabled={busy} onClick={send}>
              {tr('Kirim ulang kode', 'Resend code')}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

export function PinField({
  value,
  onChange,
  weak,
}: {
  value: string;
  onChange: (pin: string) => void;
  weak: boolean;
}) {
  const { tr } = useApp();
  return (
    <Field
      label={tr('PIN baru 6 digit', 'New 6-digit PIN')}
      type="password"
      inputMode="numeric"
      autoComplete="off"
      height={44}
      required
      pattern="\d{6}"
      maxLength={6}
      error={weak ? tr('PIN terlalu mudah ditebak.', 'This PIN is too easy to guess.') : undefined}
      hint={tr('Hindari angka berulang atau berurutan', 'Avoid repeated or sequential digits')}
      value={value}
      onChange={(e) => {
        onChange(e.target.value.replace(/\D/g, ''));
      }}
    />
  );
}
