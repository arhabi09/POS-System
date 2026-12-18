import { useEffect, useRef, useState, type SubmitEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import {
  BookCheck,
  Boxes,
  ChevronRight,
  CircleCheck,
  Globe,
  MailOpen,
  MessageSquareLock,
  Store,
  Timer,
  WifiOff,
} from 'lucide-react';
import { request } from '../account-api';
import { toSession, useApp } from '../app/session';
import { Alert, BizLogo, Button, Field, IconBadge, Soon, cx } from '../ui/kit';
import { LangSwitch } from '../app/switches';

const REGISTER_EMAIL = 'pos.register.email';
/** Path dashboard yang dibuka sebelum sesi habis. */
export const RETURN_TO = 'pos.returnTo';
const palette = [
  'var(--pos-action-primary)',
  'var(--pos-chart-3)',
  'var(--pos-chart-2)',
  'var(--pos-chart-5)',
];

/** Frame Auth desktop: panel merek 560 px di kiri, formulir 440 px di tengah kanan. */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { tr } = useApp();
  const points = [
    {
      icon: WifiOff,
      text: tr('Kasir tetap jalan walau internet putus', 'The register keeps working offline'),
    },
    {
      icon: BookCheck,
      text: tr('Jurnal akuntansi tercatat otomatis', 'Accounting journals post automatically'),
    },
    {
      icon: Boxes,
      text: tr('Stok Toko & Gudang selalu sinkron', 'Store & warehouse stock stay in sync'),
    },
  ];
  return (
    <div className="grid min-h-dvh bg-[var(--pos-bg-canvas)] lg:grid-cols-[560px_1fr]">
      <aside className="hidden flex-col justify-between bg-[var(--pos-action-primary)] p-14 text-[var(--pos-text-onPrimary)] lg:flex">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-accent)] text-white">
            <Store size={22} />
          </span>
          <span className="text-xl font-extrabold">POS UMKM</span>
        </div>
        <div className="grid gap-5">
          <p className="text-4xl leading-tight font-bold text-[var(--pos-text-onPrimary)]">
            {tr(
              'Jualan, stok, dan pembukuan — beres dalam satu aplikasi.',
              'Sales, stock and bookkeeping — sorted in one app.',
            )}
          </p>
          {points.map((p) => (
            <div key={p.text} className="flex items-center gap-3 text-base font-medium">
              <p.icon size={20} className="text-[var(--pos-accent-soft)]" />
              {p.text}
            </div>
          ))}
        </div>
        <p className="text-[13px] text-[var(--pos-text-onPrimary)] opacity-75">
          © 2026 POS UMKM · {tr('Kebijakan privasi', 'Privacy policy')} · {tr('Bantuan', 'Help')}
        </p>
      </aside>
      <main className="flex flex-col px-5 py-6 lg:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]">
              <Store size={20} />
            </span>
            <span className="text-base font-extrabold">POS UMKM</span>
          </div>
          <LangSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="grid w-full max-w-[440px] gap-5">{children}</div>
        </div>
      </main>
    </div>
  );
}

function Head({ title, sub }: { title: string; sub?: string | undefined }) {
  return (
    <div className="grid gap-1.5">
      <h1 className="text-[26px] font-bold tracking-tight text-[var(--pos-text-primary)]">
        {title}
      </h1>
      {sub && <p className="text-[15px] text-[var(--pos-text-secondary)]">{sub}</p>}
    </div>
  );
}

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
  const { tr, run, busy, error, enter, session } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  if (session && !busy)
    return <Navigate to={afterSignIn(session.workspaces.length, !!session.active)} />;
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      const next = toSession(await request('identity/login', { email, password }));
      enter(next);
      void navigate({ to: afterSignIn(next.workspaces.length, !!next.active) });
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
          <span className="flex items-center gap-2 font-semibold text-[var(--pos-text-muted)]">
            {tr('Lupa kata sandi?', 'Forgot password?')} <Soon label={tr('segera hadir', 'soon')} />
          </span>
        </div>
        <Alert text={error} />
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

/** Enam kotak digit; tempel kode utuh mengisi semua kotak. */
function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (i: number, digit: string) => {
    const chars = value.padEnd(6, ' ').split('');
    chars[i] = digit || ' ';
    onChange(chars.join('').trimEnd());
  };
  return (
    <div className="grid grid-cols-6 gap-2" role="group" aria-label="Kode OTP">
      {Array.from({ length: 6 }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${String(i + 1)}`}
          maxLength={1}
          value={value[i]?.trim() ?? ''}
          onPaste={(e) => {
            const code = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (code.length > 1) {
              e.preventDefault();
              onChange(code);
              refs.current[Math.min(code.length, 5)]?.focus();
            }
          }}
          onChange={(e) => {
            const digit = e.target.value.replace(/\D/g, '').slice(-1);
            set(i, digit);
            if (digit) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i]?.trim()) refs.current[i - 1]?.focus();
          }}
          className="h-14 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] text-center text-2xl font-bold text-[var(--pos-text-primary)] outline-none focus:border-[var(--pos-focus-ring)] focus:ring-2 focus:ring-[var(--pos-focus-ring)]/30"
        />
      ))}
    </div>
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
