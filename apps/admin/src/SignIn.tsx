import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react';
import { Activity, LockKeyhole, ShieldCheck, Smartphone } from 'lucide-react';
import { toDataURL } from 'qrcode';
import { platformAdmin, platformTicket, type PlatformTicket } from '@pos/contracts';
import { Alert, Button, CodeBoxes, Field, IconBadge } from '@pos/ui-web';
import { request, RequestError } from './api';
import { useConsole } from './session';

function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--pos-bg-canvas)] px-5 py-6">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]">
          <Activity size={20} />
        </span>
        <span className="text-base font-extrabold">Konsol POS UMKM</span>
      </div>
      <main className="flex flex-1 items-center justify-center py-8">
        <div className="grid w-full max-w-[440px] gap-5">{children}</div>
      </main>
    </div>
  );
}
function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="grid gap-1.5">
      <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
      <p className="text-[15px] text-[var(--pos-text-secondary)]">{sub}</p>
    </div>
  );
}
function Setup({ enroll }: { enroll: NonNullable<PlatformTicket['enroll']> }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let live = true;
    void toDataURL(enroll.uri, { margin: 2, width: 200 }).then((url) => {
      if (live) setImage(url);
    });
    return () => {
      live = false;
    };
  }, [enroll.uri]);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] p-4">
      <div className="size-[168px] overflow-hidden rounded-[var(--pos-radius-md)] bg-white">
        {image && <img src={image} alt="Kode QR autentikator" className="size-full" />}
      </div>
      <div className="grid min-w-0 flex-1 basis-40 gap-1.5 text-sm">
        <p className="font-semibold">Tidak bisa pindai?</p>
        <p className="text-[var(--pos-text-secondary)]">Ketik kunci ini di aplikasinya:</p>
        <code className="font-mono text-[13px] font-semibold break-all">
          {enroll.secret.replace(/(.{4})(?=.)/g, '$1 ')}
        </code>
      </div>
    </div>
  );
}

/** Masuk konsol: kata sandi, lalu autentikator yang wajib dipasang saat pertama kali. */
export function SignIn() {
  const { enter, notice } = useConsole();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<PlatformTicket>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (work: () => Promise<void>) => (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    work()
      .catch((err: unknown) => {
        const known = err instanceof RequestError;
        setError(known ? err.message : 'Tidak dapat terhubung ke server. Coba lagi.');
        // Tiket habis: kata sandi harus diisi lagi.
        if (step && known && err.status === 401 && !/Sisa [1-9]/.test(err.message)) {
          setStep(undefined);
          setPassword('');
        }
        setCode('');
      })
      .finally(() => {
        setBusy(false);
      });
  };
  if (step)
    return (
      <Layout>
        <IconBadge icon={step.enroll ? Smartphone : ShieldCheck} />
        <Head
          title={step.enroll ? 'Pasang autentikator' : 'Verifikasi dua langkah'}
          sub={
            step.enroll
              ? 'Wajib untuk konsol ini. Pindai dengan Google Authenticator atau Authy, lalu isi 6 digit kodenya.'
              : 'Buka aplikasi autentikator dan isi 6 digit kode untuk Konsol.'
          }
        />
        {step.enroll && <Setup enroll={step.enroll} />}
        <form
          className="grid gap-5"
          onSubmit={run(async () => {
            enter(await request('verify', platformAdmin, { ticket: step.ticket, code }));
          })}
        >
          <CodeBoxes value={code} onChange={setCode} label="Kode autentikator" invalid={!!error} />
          <Alert text={error} />
          <Button size={48} block busy={busy} disabled={!/^\d{6}$/.test(code)}>
            Verifikasi
          </Button>
        </form>
      </Layout>
    );
  return (
    <Layout>
      <IconBadge icon={LockKeyhole} />
      <Head title="Masuk ke konsol" sub="Khusus pengelola platform, bukan akun toko." />
      {!error && <Alert text={notice} tone="info" />}
      <form
        className="grid gap-5"
        onSubmit={run(async () => {
          setStep(await request('login', platformTicket, { email, password }));
        })}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
        />
        <Field
          label="Kata sandi"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
        <Alert text={error} />
        <Button size={48} block busy={busy}>
          Lanjut
        </Button>
      </form>
    </Layout>
  );
}
