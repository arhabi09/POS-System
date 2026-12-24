import { useEffect, useState, type SubmitEvent } from 'react';
import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { ChevronRight, CircleCheck, Globe, MailOpen, MessageSquareLock, Timer } from 'lucide-react';
import { mfaChallengeSchema, type Session } from '@pos/contracts';
import { request } from '../account-api';
import { AuthLayout, Head } from './layout';
import { SecondFactor } from './recovery';
import { toSession, useApp } from '../app/session';
import { Alert, BizLogo, Button, CodeBoxes, Field, IconBadge, cx } from '../ui/kit';

const REGISTER_EMAIL = 'pos.register.email';
/** Path dashboard yang dibuka sebelum sesi habis. */
export const RETURN_TO = 'pos.returnTo';
const palette = [
  'var(--pos-action-primary)',
  'var(--pos-chart-3)',
  'var(--pos-chart-2)',
  'var(--pos-chart-5)',
];

/** Setelah masuk: pilih usaha bila lebih dari satu, onboarding bila belum ada, selain itu Beranda. */
function afterSignIn(workspaces: number, active: boolean) {
  if (!active) return '/onboarding';
  if (workspaces > 1) return '/pilih-usaha';
  // Kembali ke halaman yang dibuka sebelum diminta masuk.
  const back = sessionStorage.getItem(RETURN_TO);
  sessionStorage.removeItem(RETURN_TO);
  return back && back.startsWith('/') && !back.startsWith('//') ? back : '/';
}

/** Frame "Auth — Masuk". */
export function SignIn() {
  const { tr, run, busy, error, notice, enter, session } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Tiket hanya di memori: memuat ulang halaman berarti mengulang kata sandi.
  const [ticket, setTicket] = useState('');
  if (session && !busy)
    return <Navigate to={afterSignIn(session.workspaces.length, !!session.active)} />;
  const open = (next: Session) => {
    enter(next);
    void navigate({ to: afterSignIn(next.workspaces.length, !!next.active) });
  };
  if (ticket)
    return (
      <SecondFactor
        ticket={ticket}
        onDone={open}
        onExpired={() => {
          setTicket('');
        }}
      />
    );
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      const data = await request('identity/login', { email, password });
      const second = mfaChallengeSchema.safeParse(data);
      if (!second.success) {
        open(toSession(data));
        return;
      }
      setPassword('');
      setTicket(second.data.ticket);
    });
  };
  return (
    <AuthLayout>
      <Head
        title={tr('Masuk ke POS UMKM', 'Sign in to POS UMKM')}
        sub={tr(
          'Kelola penjualan, stok, dan pembukuan usaha Anda.',
          'Manage your sales, stock and books.',
        )}
      />
      <form onSubmit={submit} className="grid gap-5">
        <Field
          label={tr('Email', 'Email')}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          placeholder="nama@contoh.com"
        />
        <Field
          label={tr('Kata sandi', 'Password')}
          type="password"
          autoComplete="current-password"
          required
          minLength={12}
          maxLength={128}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
        <div className="flex items-center justify-between text-sm">
          <label
            className="flex items-center gap-2 font-medium"
            title={tr('Sesi tersimpan di peramban ini', 'Session kept in this browser')}
          >
            <input
              type="checkbox"
              checked
              readOnly
              className="size-5 accent-[var(--pos-action-primary)]"
            />
            {tr('Ingat saya', 'Remember me')}
          </label>
          <Link to="/lupa-sandi" className="font-semibold text-[var(--pos-action-primary)]">
            {tr('Lupa kata sandi?', 'Forgot password?')}
          </Link>
        </div>
        <Alert text={error} />
        <Alert text={notice} tone="success" />
        <Button size={48} block busy={busy}>
          {tr('Masuk', 'Sign in')}
        </Button>
      </form>
      <div className="flex items-center gap-3 text-xs font-medium text-[var(--pos-text-muted)]">
        <span className="h-px flex-1 bg-[var(--pos-border-default)]" />
        {tr('atau', 'or')}
        <span className="h-px flex-1 bg-[var(--pos-border-default)]" />
      </div>
      <Button tone="secondary" size={48} block icon={Globe} disabled>
        {tr('Masuk dengan Google', 'Sign in with Google')} · {tr('segera hadir', 'soon')}
      </Button>
      <p className="text-center text-sm text-[var(--pos-text-secondary)]">
        {tr('Belum punya akun?', 'No account yet?')}{' '}
        <Link to="/daftar" className="font-semibold text-[var(--pos-action-primary)]">
          {tr('Daftar gratis 14 hari', 'Start a free 14-day trial')}
        </Link>
      </p>
    </AuthLayout>
  );
}

/** Daftar akun: email lalu kode OTP (memakai tata letak Masuk). */
export function Register() {
  const { tr, run, busy, error } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => sessionStorage.getItem(REGISTER_EMAIL) ?? '');
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      await request('identity/otp', { email });
      sessionStorage.setItem(REGISTER_EMAIL, email);
      void navigate({ to: '/verifikasi' });
    });
  };
  return (
    <AuthLayout>
      <Head
        title={tr('Daftar gratis 14 hari', 'Start your free 14-day trial')}
        sub={tr(
          'Kami kirim kode verifikasi ke email Anda.',
          'We will email you a verification code.',
        )}
      />
      <form onSubmit={submit} className="grid gap-5">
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
      <p className="text-center text-sm text-[var(--pos-text-secondary)]">
        {tr('Sudah punya akun?', 'Have an account?')}{' '}
        <Link to="/masuk" className="font-semibold text-[var(--pos-action-primary)]">
          {tr('Masuk', 'Sign in')}
        </Link>
      </p>
    </AuthLayout>
  );
}

/** Frame "Auth — Verifikasi OTP" ditambah nama dan kata sandi untuk akun baru. */
export function Verify() {
  const { tr, run, busy, error, enter, setNotice, notice } = useApp();
  const navigate = useNavigate();
  const email = sessionStorage.getItem(REGISTER_EMAIL) ?? '';
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => {
      setWait(wait - 1);
    }, 1000);
    return () => {
      clearTimeout(t);
    };
  }, [wait]);
  if (!email) return <Navigate to="/daftar" />;
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      const next = toSession(
        await request('identity/register', { email, password, name, otp: code }),
      );
      sessionStorage.removeItem(REGISTER_EMAIL);
      enter(next);
      void navigate({ to: afterSignIn(next.workspaces.length, !!next.active) });
    });
  };
  return (
    <AuthLayout>
      <IconBadge icon={MessageSquareLock} />
      <Head
        title={tr('Masukkan kode OTP', 'Enter the OTP code')}
        sub={tr(`Kami mengirim 6 digit kode ke ${email}.`, `We sent a 6-digit code to ${email}.`)}
      />
      <form onSubmit={submit} className="grid gap-5">
        <CodeBoxes value={code} onChange={setCode} />
        <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--pos-text-muted)]">
          <Timer size={16} />
          {wait > 0 ? (
            `${tr('Kirim ulang kode dalam', 'Resend code in')} 00:${String(wait).padStart(2, '0')}`
          ) : (
            <button
              type="button"
              className="font-semibold text-[var(--pos-action-primary)]"
              onClick={() => {
                run(async () => {
                  await request('identity/otp', { email });
                  setNotice(tr('Kode baru dikirim.', 'New code sent.'));
                  setWait(60);
                });
              }}
            >
              {tr('Kirim ulang kode', 'Resend code')}
            </button>
          )}
        </p>
        <Field
          label={tr('Nama lengkap', 'Full name')}
          autoComplete="name"
          required
          maxLength={150}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <Field
          label={tr('Buat kata sandi', 'Create a password')}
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
        <Button size={48} block busy={busy} disabled={code.length !== 6}>
          {tr('Verifikasi', 'Verify')}
        </Button>
      </form>
      <Link
        to="/daftar"
        className="text-center text-sm font-semibold text-[var(--pos-action-primary)]"
      >
        {tr('Ganti email', 'Change email')}
      </Link>
    </AuthLayout>
  );
}

/** Frame "Auth — Pilih Usaha". */
export function ChooseBusiness() {
  const { tr, run, busy, error, enter, session, api } = useApp();
  const navigate = useNavigate();
  const [picked, setPicked] = useState(session?.active?.id ?? session?.workspaces[0]?.id ?? '');
  if (!session) return <Navigate to="/masuk" />;
  const name = session.workspaces.find((w) => w.id === picked)?.name ?? '';
  return (
    <AuthLayout>
      <Head
        title={tr('Pilih usaha', 'Choose a business')}
        sub={tr(
          `Akun ${session.profile.email} terhubung ke ${String(session.workspaces.length)} usaha.`,
          `${session.profile.email} belongs to ${String(session.workspaces.length)} businesses.`,
        )}
      />
      <div className="grid gap-2.5" role="radiogroup">
        {session.workspaces.map((w, i) => {
          const on = w.id === picked;
          return (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setPicked(w.id);
              }}
              className={cx(
                'flex items-center gap-3.5 rounded-[var(--pos-radius-md)] border p-4 text-left',
                on
                  ? 'border-[var(--pos-action-primary)] bg-[var(--pos-action-secondary)]'
                  : 'border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)]',
              )}
            >
              <BizLogo name={w.name} size={44} color={palette[i % palette.length]} />
              <span className="grid flex-1 gap-0.5">
                <span className="text-base font-semibold text-[var(--pos-text-primary)]">
                  {w.name}
                </span>
                {w.id === session.active?.id && (
                  <span className="text-[13px] text-[var(--pos-text-secondary)]">
                    {session.active.business_type.toUpperCase()} ·{' '}
                    {String(session.active.outlets.length)} outlet
                  </span>
                )}
              </span>
              {on ? (
                <CircleCheck size={22} className="text-[var(--pos-action-primary)]" />
              ) : (
                <ChevronRight size={22} className="text-[var(--pos-text-muted)]" />
              )}
            </button>
          );
        })}
      </div>
      <Alert text={error} />
      <Button
        size={48}
        block
        busy={busy}
        disabled={!picked}
        onClick={() => {
          run(async () => {
            if (picked !== session.active?.id)
              enter(toSession(await api('workspaces/select', { id: picked })));
            void navigate({ to: '/' });
          });
        }}
      >
        {tr(`Lanjutkan ke ${name}`, `Continue to ${name}`)}
      </Button>
      <Link
        to="/onboarding"
        className="text-center text-sm font-semibold text-[var(--pos-action-primary)]"
      >
        {tr('+ Buat usaha baru', '+ Create a new business')}
      </Link>
    </AuthLayout>
  );
}

/** Frame "Auth — Undangan Staf": terima kode undangan dari email. */
export function Invite() {
  const { tr, run, busy, error, enter, session, api } = useApp();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  if (!session) return <Navigate to="/masuk" />;
  return (
    <AuthLayout>
      <IconBadge icon={MailOpen} />
      <Head
        title={tr('Anda diundang bergabung', "You've been invited")}
        sub={tr(
          'Masukkan kode undangan dari email untuk bergabung ke usaha.',
          'Enter the invitation code from your email to join the business.',
        )}
      />
      <div className="grid gap-3 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-4 text-sm">
        <div className="flex gap-3">
          <span className="w-[110px] text-[13px] font-medium text-[var(--pos-text-secondary)]">
            {tr('Akun', 'Account')}
          </span>
          <span className="font-semibold">{session.profile.email}</span>
        </div>
        <div className="flex gap-3">
          <span className="w-[110px] text-[13px] font-medium text-[var(--pos-text-secondary)]">
            {tr('Berlaku', 'Valid for')}
          </span>
          <span className="font-semibold">
            {tr('72 jam sejak dikirim', '72 hours from sending')}
          </span>
        </div>
      </div>
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            enter(toSession(await api('team/accept', { code: code.trim() })));
            void navigate({ to: '/' });
          });
        }}
      >
        <Field
          label={tr('Kode undangan', 'Invitation code')}
          required
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
          }}
        />
        <Alert text={error} />
        <Button size={48} block busy={busy}>
          {tr('Terima undangan', 'Accept invitation')}
        </Button>
        <Button
          type="button"
          tone="ghost"
          size={48}
          block
          onClick={() => {
            void navigate({ to: '/' });
          }}
        >
          {tr('Tolak', 'Decline')}
        </Button>
      </form>
    </AuthLayout>
  );
}
