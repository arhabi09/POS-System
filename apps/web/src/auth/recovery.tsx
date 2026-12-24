import { useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { KeyRound, MessageSquareLock, ShieldCheck } from 'lucide-react';
import type { Session } from '@pos/contracts';
import { request, RequestError } from '../account-api';
import { toSession, useApp } from '../app/session';
import { Alert, Banner, Button, CodeBoxes, Field, IconBadge } from '../ui/kit';
import { AuthLayout, Head } from './layout';

const link = 'text-center text-sm font-semibold text-[var(--pos-action-primary)]';

/** Frame "Auth — MFA TOTP" dan "Auth — Kode Pemulihan": langkah kedua setelah kata sandi benar. */
export function SecondFactor({
  ticket,
  onDone,
  onExpired,
}: {
  ticket: string;
  onDone: (next: Session) => void;
  onExpired: () => void;
}) {
  const { tr, run, busy, error, setError } = useApp();
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState('');
  const [backup, setBackup] = useState(false);
  const [trust, setTrust] = useState(false);
  const left = /Sisa (\d+)/.exec(error)?.[1];
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      try {
        onDone(
          toSession(
            await request('identity/mfa/verify', {
              ticket,
              trust,
              ...(backup ? { recovery: recovery.trim() } : { code }),
            }),
          ),
        );
      } catch (err) {
        // Tiket habis: kata sandi harus diisi lagi.
        if (err instanceof RequestError && err.status === 401 && !/Sisa [1-9]/.test(err.message))
          onExpired();
        throw err;
      }
    });
  };
  const swap = () => {
    setBackup(!backup);
    setError('');
  };
  const trusted = (
    <label className="flex items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        checked={trust}
        onChange={(e) => {
          setTrust(e.target.checked);
        }}
        className="size-5 accent-[var(--pos-action-primary)]"
      />
      {tr('Percayai perangkat ini selama 30 hari', 'Trust this device for 30 days')}
    </label>
  );
  const wrong = left ? (
    <Banner
      tone="danger"
      title={tr('Kode tidak cocok', 'Code does not match')}
      body={
        backup
          ? tr(
              `Periksa kode dan pastikan belum pernah dipakai. Sisa ${left} percobaan.`,
              `Check the code and make sure it is unused. ${left} attempts left.`,
            )
          : tr(
              `Kode berganti tiap 30 detik. Pastikan jam ponsel Anda akurat. Sisa ${left} percobaan.`,
              `Codes change every 30 seconds. Make sure your phone clock is right. ${left} attempts left.`,
            )
      }
    />
  ) : (
    <Alert text={error} />
  );
  if (backup)
    return (
      <AuthLayout>
        <IconBadge icon={KeyRound} />
        <Head
          title={tr('Masukkan kode pemulihan', 'Enter a recovery code')}
          sub={tr(
            'Gunakan salah satu dari 10 kode yang Anda simpan saat mengaktifkan verifikasi dua langkah. Tiap kode hanya bisa dipakai sekali.',
            'Use one of the 10 codes you saved when turning on two-step verification. Each code works once.',
          )}
        />
        <form onSubmit={submit} className="grid gap-5">
          <Field
            label={tr('Kode pemulihan', 'Recovery code')}
            required
            autoComplete="off"
            maxLength={20}
            hint={tr(
              'Format: XXXX-XXXX-XXXX · huruf besar/kecil tidak berpengaruh',
              'Format: XXXX-XXXX-XXXX · not case sensitive',
            )}
            value={recovery}
            onChange={(e) => {
              setRecovery(e.target.value);
            }}
          />
          {wrong}
          <Button size={48} block busy={busy} disabled={!recovery.trim()}>
            {tr('Lanjutkan', 'Continue')}
          </Button>
          {trusted}
        </form>
        <Banner
          title={tr('Kehilangan semua kode?', 'Lost all your codes?')}
          body={tr(
            'Hubungi Owner usaha atau tim dukungan POS UMKM untuk verifikasi identitas.',
            'Contact the business owner or POS UMKM support to verify your identity.',
          )}
        />
        <button type="button" className={link} onClick={swap}>
          {tr('← Kembali ke kode autentikator', '← Back to authenticator code')}
        </button>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <IconBadge icon={ShieldCheck} />
      <Head
        title={tr('Verifikasi dua langkah', 'Two-step verification')}
        sub={tr(
          'Buka aplikasi autentikator (Google Authenticator, Authy) dan masukkan 6 digit kode untuk POS UMKM.',
          'Open your authenticator app (Google Authenticator, Authy) and enter the 6-digit code for POS UMKM.',
        )}
      />
      <form onSubmit={submit} className="grid gap-5">
        <CodeBoxes
          value={code}
          onChange={setCode}
          invalid={!!left}
          label={tr('Kode autentikator', 'Authenticator code')}
        />
        {wrong}
        <Button size={48} block busy={busy} disabled={!/^\d{6}$/.test(code)}>
          {tr('Verifikasi', 'Verify')}
        </Button>
        {trusted}
      </form>
      <button type="button" className={link} onClick={swap}>
        {tr(
          'Tidak bisa akses autentikator? Pakai kode pemulihan',
          "Can't use your authenticator? Use a recovery code",
        )}
      </button>
    </AuthLayout>
  );
}

/** Lupa kata sandi: minta kode lewat email, lalu isi kode dan kata sandi baru. */
export function ForgotPassword() {
  const { tr, run, busy, error, notice, setNotice } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const send = () => {
    run(async () => {
      await request('identity/password/forgot', { email });
      setSent(true);
      setNotice(
        tr(
          'Bila email terdaftar, kode sudah dikirim. Berlaku 10 menit.',
          'If the email is registered, a code is on its way. Valid for 10 minutes.',
        ),
      );
    });
  };
  const back = (
    <Link to="/masuk" className={link}>
      {tr('← Kembali ke halaman masuk', '← Back to sign in')}
    </Link>
  );
  if (!sent)
    return (
      <AuthLayout>
        <IconBadge icon={KeyRound} />
        <Head
          title={tr('Lupa kata sandi', 'Forgot password')}
          sub={tr(
            'Masukkan email akun Anda. Kami kirim kode untuk membuat kata sandi baru.',
            'Enter your account email. We will send a code to set a new password.',
          )}
        />
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            placeholder="nama@contoh.com"
          />
          <Alert text={error} />
          <Button size={48} block busy={busy}>
            {tr('Kirim kode', 'Send code')}
          </Button>
        </form>
        {back}
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <IconBadge icon={MessageSquareLock} />
      <Head
        title={tr('Buat kata sandi baru', 'Set a new password')}
        sub={tr(`Masukkan 6 digit kode dari ${email}.`, `Enter the 6-digit code from ${email}.`)}
      />
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await request('identity/password/reset', { email, otp: code, password });
            await navigate({ to: '/masuk' });
            setNotice(
              tr(
                'Kata sandi diganti. Semua perangkat dikeluarkan, silakan masuk lagi.',
                'Password changed. All devices were signed out, please sign in again.',
              ),
            );
          });
        }}
      >
        <CodeBoxes value={code} onChange={setCode} label={tr('Kode email', 'Email code')} />
        <Field
          label={tr('Kata sandi baru', 'New password')}
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          hint={tr('Minimal 12 karakter', 'At least 12 characters')}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
        <Alert text={error} />
        <Alert text={notice} tone="success" />
        <Button size={48} block busy={busy} disabled={!/^\d{6}$/.test(code)}>
          {tr('Simpan kata sandi', 'Save password')}
        </Button>
      </form>
      <button type="button" className={link} disabled={busy} onClick={send}>
        {tr('Kirim ulang kode', 'Resend code')}
      </button>
      {back}
    </AuthLayout>
  );
}
