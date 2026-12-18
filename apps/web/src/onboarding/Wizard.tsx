import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Coffee,
  FileSpreadsheet,
  Layers,
  Lightbulb,
  LogOut,
  RefreshCw,
  Send,
  ShoppingBag,
  Store,
  TabletSmartphone,
} from 'lucide-react';
import { salesDaySchema, type SalesDay } from '@pos/contracts';
import { z } from 'zod';
import { toSession, useApp } from '../app/session';
import { Alert, Button, Card, Field, Select, Soon, cx } from '../ui/kit';
import { STEPS, taxPayload, type TaxChoice } from './steps';

type Draft = { name: string; type: 'retail' | 'fnb' | 'hybrid'; plan: string; outlet: string };
const devices = z.array(z.object({ did: z.string(), oid: z.string(), name: z.string() }));

/** Frame "Onboarding 1–8": stepper vertikal, kartu langkah dan kaki tombol. */
export function Wizard() {
  const { tr, session, run, busy, error, api, enter, outlet, setNotice, notice } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [requestId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<Draft>({
    name: '',
    type: 'retail',
    plan: 'Starter',
    outlet: tr('Outlet utama', 'Main outlet'),
  });
  // Usaha dibuat di langkah 2; langkah berikutnya bekerja pada usaha aktif yang baru.
  const [created, setCreated] = useState(false);
  const last = STEPS.length - 1;
  const meta = STEPS[step] ?? STEPS[0];
  const next = () => {
    setNotice('');
    setStep(Math.min(last, step + 1));
  };
  const finish = () => void navigate({ to: '/' });
  let body: ReactNode;
  let primary: { label: string; onClick: () => void; disabled?: boolean } = {
    label: tr('Lanjut', 'Next'),
    onClick: next,
  };
  if (step === 0) body = <Profile draft={draft} onChange={setDraft} />;
  else if (step === 1) {
    body = <OutletStep draft={draft} onChange={setDraft} />;
    primary = {
      label: created ? tr('Lanjut', 'Next') : tr('Buat usaha', 'Create business'),
      disabled: !draft.name.trim() || !draft.outlet.trim(),
      onClick: () => {
        if (created) {
          next();
          return;
        }
        run(async () => {
          enter(
            toSession(
              await api('workspaces', {
                requestId,
                name: draft.name.trim(),
                outlet: draft.outlet.trim(),
                businessType: draft.type,
                plan: draft.plan,
              }),
            ),
          );
          setCreated(true);
          setStep(2);
        });
      },
    };
  } else if (step === 2) body = <TaxStep key={outlet} onSaved={next} />;
  else if (step === 3 || step === 4)
    body = (
      <Later
        text={tr(
          'Bagan akun dibuat otomatis dari templat UMKM. Penyesuaian akun dan saldo awal tersedia di modul Pembukuan.',
          'A small-business chart of accounts is created for you. Account changes and opening balances ship with the Accounting module.',
        )}
      />
    );
  else if (step === 5) body = <ImportStep />;
  else if (step === 6) body = <InviteStep />;
  else body = <DeviceStep />;
  if (step === last) primary = { label: tr('Selesai', 'Finish'), onClick: finish };
  // Langkah 3 menyimpan lewat tombolnya sendiri.
  const showPrimary = step !== 2;
  if (!session) return <Navigate to="/masuk" />;
  return (
    <div className="min-h-dvh bg-[var(--pos-bg-canvas)] text-[var(--pos-text-primary)]">
      <header className="flex h-16 items-center gap-3 border-b border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] px-4 lg:px-8">
        <span className="grid size-8 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]">
          <Store size={18} />
        </span>
        <span className="flex-1 truncate text-base font-bold">
          {tr('Siapkan', 'Set up')}{' '}
          {draft.name || session.active?.name || tr('usaha Anda', 'your business')}
        </span>
        <Button
          tone="ghost"
          icon={LogOut}
          onClick={() => {
            if (session.active) finish();
            else void navigate({ to: '/masuk' });
          }}
        >
          {tr('Simpan & lanjutkan nanti', 'Save & continue later')}
        </Button>
      </header>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-6 lg:flex-row lg:gap-12 lg:px-10 lg:py-10">
        <ol className="grid h-fit gap-1 lg:w-[280px]" aria-label={tr('Langkah', 'Steps')}>
          <li className="mb-1 text-xs font-bold text-[var(--pos-text-muted)]">
            {tr(
              `Langkah ${String(step + 1)} dari ${String(STEPS.length)}`,
              `Step ${String(step + 1)} of ${String(STEPS.length)}`,
            )}
          </li>
          {STEPS.map((s, i) => {
            const on = i === step;
            const done = i < step;
            return (
              <li
                key={s.key}
                aria-current={on ? 'step' : undefined}
                className={cx(
                  'hidden items-center gap-3 rounded-[var(--pos-radius-md)] px-3 py-2.5 lg:flex',
                  on && 'flex bg-[var(--pos-action-secondary)]',
                )}
              >
                <span
                  className={cx(
                    'grid size-7 place-items-center rounded-full text-xs font-bold',
                    on || done
                      ? 'bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]'
                      : 'bg-[var(--pos-bg-subtle)] text-[var(--pos-text-muted)]',
                  )}
                >
                  {done ? <Check size={14} /> : i + 1}
                </span>
                <span
                  className={cx(
                    'text-sm',
                    on
                      ? 'font-bold text-[var(--pos-action-primary)]'
                      : 'font-medium text-[var(--pos-text-secondary)]',
                  )}
                >
                  {tr(s.label[0], s.label[1])}
                </span>
              </li>
            );
          })}
        </ol>
        <Card className="flex-1 overflow-hidden">
          <div className="grid gap-5 p-5 lg:p-8">
            <div className="grid gap-1.5">
              <h1 className="text-2xl font-bold">{tr(meta.title[0], meta.title[1])}</h1>
              <p className="text-[15px] text-[var(--pos-text-secondary)]">
                {tr(meta.sub[0], meta.sub[1])}
              </p>
            </div>
            {body}
            <Alert text={error} />
            <Alert text={notice} tone="success" />
          </div>
          <div className="flex items-center gap-3 bg-[var(--pos-bg-subtle)] px-5 py-4 lg:px-8">
            {step > 0 && (step !== 2 || !created) && (
              <Button
                tone="ghost"
                icon={ArrowLeft}
                size={44}
                onClick={() => {
                  setStep(step - 1);
                }}
              >
                {tr('Kembali', 'Back')}
              </Button>
            )}
            <span className="flex-1" />
            {step >= 2 && step < last && (
              <Button tone="ghost" size={44} onClick={next}>
                {tr('Lewati', 'Skip')}
              </Button>
            )}
            {showPrimary && (
              <Button
                size={44}
                trailing={step === last ? Check : ArrowRight}
                busy={busy}
                disabled={primary.disabled}
                onClick={primary.onClick}
              >
                {primary.label}
              </Button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Profile({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const { tr } = useApp();
  const types = [
    {
      key: 'retail',
      icon: ShoppingBag,
      title: 'Retail',
      sub: tr('Toko kelontong, fesyen, bangunan', 'Grocery, fashion, hardware'),
    },
    {
      key: 'fnb',
      icon: Coffee,
      title: 'F&B',
      sub: tr('Kafe, resto, bakeri — aktifkan menu, resep & meja', 'Cafés, restaurants, bakeries'),
    },
    {
      key: 'hybrid',
      icon: Layers,
      title: tr('Campuran', 'Mixed'),
      sub: tr('Toko dan makanan dalam satu usaha', 'Retail and food in one business'),
    },
  ] as const;
  return (
    <>
      <Field
        label={tr('Nama usaha', 'Business name')}
        height={44}
        required
        maxLength={120}
        value={draft.name}
        placeholder="Kopi Senja"
        onChange={(e) => {
          onChange({ ...draft, name: e.target.value });
        }}
      />
      <span className="text-[13px] font-semibold">{tr('Jenis usaha', 'Business type')}</span>
      <div role="radiogroup" className="grid gap-3 sm:grid-cols-3">
        {types.map((t) => {
          const on = draft.type === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                onChange({ ...draft, type: t.key });
              }}
              className={cx(
                'grid gap-2 rounded-[var(--pos-radius-md)] border p-4 text-left',
                on
                  ? 'border-[var(--pos-action-primary)] bg-[var(--pos-action-secondary)]'
                  : 'border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)]',
              )}
            >
              <span className="flex items-center">
                <t.icon
                  size={22}
                  className={
                    on ? 'text-[var(--pos-action-primary)]' : 'text-[var(--pos-text-secondary)]'
                  }
                />
                <span className="flex-1" />
                <span
                  className={cx(
                    'grid size-5 place-items-center rounded-full border',
                    on ? 'border-[var(--pos-action-primary)]' : 'border-[var(--pos-border-strong)]',
                  )}
                >
                  {on && <span className="size-2.5 rounded-full bg-[var(--pos-action-primary)]" />}
                </span>
              </span>
              <span className="text-[15px] font-semibold">{t.title}</span>
              <span className="text-[13px] text-[var(--pos-text-secondary)]">{t.sub}</span>
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={tr('Nomor HP usaha', 'Business phone')}
          height={44}
          disabled
          placeholder={tr('Segera hadir', 'Coming soon')}
        />
        <Field
          label={tr('Email usaha (opsional)', 'Business email (optional)')}
          height={44}
          disabled
          placeholder={tr('Segera hadir', 'Coming soon')}
        />
      </div>
    </>
  );
}

function OutletStep({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const { tr } = useApp();
  return (
    <>
      <Field
        label={tr('Nama outlet pertama', 'First outlet name')}
        height={44}
        required
        maxLength={120}
        value={draft.outlet}
        onChange={(e) => {
          onChange({ ...draft, outlet: e.target.value });
        }}
      />
      <Select label={tr('Zona waktu', 'Time zone')} height={44} value="WIB" disabled>
        <option value="WIB">WIB · Asia/Jakarta</option>
      </Select>
      <Select
        label={tr('Paket · uji coba 14 hari', 'Plan · 14-day trial')}
        height={44}
        value={draft.plan}
        onChange={(e) => {
          onChange({ ...draft, plan: e.target.value });
        }}
      >
        {['Starter', 'Business', 'Enterprise'].map((p) => (
          <option key={p}>{p}</option>
        ))}
      </Select>
      <p className="text-[13px] text-[var(--pos-text-secondary)]">
        {tr(
          'Lokasi Toko dan Gudang dibuat otomatis untuk outlet ini.',
          'Store and warehouse locations are created automatically.',
        )}
      </p>
    </>
  );
}

function Toggle({
  title,
  sub,
  on,
  onChange,
  children,
}: {
  title: string;
  sub: string;
  on: boolean;
  onChange: (v: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] p-4">
      <span className="grid flex-1 gap-1">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-[var(--pos-text-secondary)]">{sub}</span>
        {on && children}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
        className="mt-1 size-5 accent-[var(--pos-action-primary)]"
      />
    </label>
  );
}

/** Frame "Onboarding 3 · Pajak": tarif pajak dan layanan outlet pertama. */
function TaxStep({ onSaved }: { onSaved: () => void }) {
  const { tr, api, run, busy, outlet, setError } = useApp();
  const [day, setDay] = useState<SalesDay>();
  const [choice, setChoice] = useState<TaxChoice>({ tax: 'none', included: false, service: '' });
  useEffect(() => {
    if (!outlet) return;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    api(`sales/${outlet}?date=${date}`).then(
      (d) => {
        const parsed = salesDaySchema.parse(d);
        setDay(parsed);
        const rate = Number(parsed.settings.taxRate);
        setChoice({
          tax: rate === 10 ? 'pb1' : rate === 11 ? 'ppn' : 'none',
          included: parsed.settings.taxIncluded,
          service: Number(parsed.settings.serviceRate) ? parsed.settings.serviceRate : '',
        });
      },
      (err: unknown) => {
        setError(
          err instanceof Error
            ? err.message
            : tr('Gagal memuat pengaturan.', 'Failed to load settings.'),
        );
      },
    );
    // Dimuat sekali per outlet; api berubah tiap render penyedia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet]);
  if (!day)
    return (
      <p className="text-sm text-[var(--pos-text-secondary)]">
        {tr('Memuat pengaturan…', 'Loading settings…')}
      </p>
    );
  return (
    <>
      <Toggle
        title={tr('Pajak restoran (PB1) 10%', 'Restaurant tax (PB1) 10%')}
        sub={tr(
          'Untuk usaha makanan & minuman di daerah yang memungut PB1.',
          'For food & beverage businesses in PB1 regions.',
        )}
        on={choice.tax === 'pb1'}
        onChange={(v) => {
          setChoice({ ...choice, tax: v ? 'pb1' : 'none' });
        }}
      />
      <Toggle
        title={tr('PPN 11%', 'VAT 11%')}
        sub={tr(
          'Hanya jika usaha sudah PKP (Pengusaha Kena Pajak).',
          'Only for VAT-registered businesses.',
        )}
        on={choice.tax === 'ppn'}
        onChange={(v) => {
          setChoice({ ...choice, tax: v ? 'ppn' : 'none' });
        }}
      />
      <Toggle
        title={tr('Harga sudah termasuk pajak', 'Prices include tax')}
        sub={tr(
          'Harga di menu = harga yang dibayar pelanggan.',
          'Menu price = price the customer pays.',
        )}
        on={choice.included}
        onChange={(v) => {
          setChoice({ ...choice, included: v });
        }}
      />
      <Toggle
        title={tr('Biaya layanan', 'Service charge')}
        sub={tr('Tambahan persentase di setiap transaksi.', 'A percentage added to every sale.')}
        on={choice.service !== ''}
        onChange={(v) => {
          setChoice({ ...choice, service: v ? '5' : '' });
        }}
      >
        <input
          aria-label={tr('Persen layanan', 'Service percent')}
          inputMode="decimal"
          value={choice.service}
          onChange={(e) => {
            setChoice({ ...choice, service: e.target.value.replace(',', '.') });
          }}
          className="mt-2 h-10 w-28 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] px-3 text-sm"
        />
      </Toggle>
      <Field
        label={tr('NPWP (opsional)', 'Tax ID (optional)')}
        height={44}
        disabled
        hint={tr('Segera hadir', 'Coming soon')}
      />
      <p className="flex items-start gap-2 rounded-[var(--pos-radius-md)] bg-[var(--pos-status-info-soft)] p-3 text-[13px]">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-[var(--pos-status-info)]" />
        {tr(
          'Pajak yang Anda pungut dicatat sebagai utang pajak dan muncul di laporan.',
          'Tax you collect is recorded as tax payable and shows up in reports.',
        )}
      </p>
      <div className="flex justify-end">
        <Button
          size={44}
          trailing={ArrowRight}
          busy={busy}
          onClick={() => {
            run(async () => {
              await api('sales/settings', taxPayload(outlet, day.settings, choice));
              onSaved();
            });
          }}
        >
          {tr('Simpan & lanjut', 'Save & continue')}
        </Button>
      </div>
    </>
  );
}

function Later({ text }: { text: string }) {
  const { tr } = useApp();
  return (
    <div className="grid justify-items-start gap-2 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-4 text-sm">
      <Soon label={tr('segera hadir', 'coming soon')} />
      <p className="text-[var(--pos-text-secondary)]">{text}</p>
    </div>
  );
}

function ImportStep() {
  const { tr } = useApp();
  return (
    <div className="grid justify-items-start gap-3 rounded-[var(--pos-radius-md)] border border-dashed border-[var(--pos-border-strong)] p-6">
      <FileSpreadsheet size={28} className="text-[var(--pos-action-primary)]" />
      <p className="text-sm text-[var(--pos-text-secondary)]">
        {tr(
          'Unduh templat Excel, isi produk, varian, satuan dan harga, lalu unggah di halaman Katalog. Anda bisa melewati langkah ini dan mengimpor nanti.',
          'Download the Excel template, fill in products, variants, units and prices, then upload it on the Catalog page. You can skip this and import later.',
        )}
      </p>
      <Link to="/katalog">
        <Button tone="secondary" icon={FileSpreadsheet}>
          {tr('Buka impor Katalog', 'Open catalog import')}
        </Button>
      </Link>
    </div>
  );
}

/** Frame "Onboarding 7 · Undang staf". */
function InviteStep() {
  const { tr, api, run, busy, session, setNotice } = useApp();
  const active = session?.active;
  const [sent, setSent] = useState<{ email: string; role: string }[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Kasir');
  const [outletId, setOutletId] = useState(active?.outlets[0] ?? '');
  return (
    <>
      {sent.length > 0 && (
        <ul className="grid gap-2">
          {sent.map((s) => (
            <li
              key={s.email}
              className="flex items-center gap-3 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] px-3 py-2.5 text-sm"
            >
              <span className="flex-1">
                <span className="block font-semibold">{s.email}</span>
                <span className="text-xs text-[var(--pos-text-muted)]">{s.role}</span>
              </span>
              <span className="rounded-full bg-[var(--pos-status-pending-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--pos-status-pending)]">
                {tr('Menunggu', 'Pending')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('team/invite', { email, role, outlet: outletId });
            setSent([...sent, { email, role }]);
            setEmail('');
            setNotice(
              tr('Undangan dikirim. Berlaku 72 jam.', 'Invitation sent. Valid for 72 hours.'),
            );
          });
        }}
      >
        <Field
          label="Email"
          type="email"
          required
          height={44}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
        />
        <Select
          label={tr('Peran', 'Role')}
          height={44}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
          }}
        >
          {['Admin', 'Kasir', 'Gudang', 'Akuntan'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </Select>
        <Button tone="secondary" icon={Send} size={44} busy={busy}>
          {tr('Kirim undangan', 'Send invite')}
        </Button>
      </form>
      {active && active.outlets.length > 1 && (
        <Select
          label="Outlet"
          height={44}
          value={outletId}
          onChange={(e) => {
            setOutletId(e.target.value);
          }}
        >
          {active.outlets.map((id, i) => (
            <option key={id} value={id}>
              {active.outletNames[i]}
            </option>
          ))}
        </Select>
      )}
    </>
  );
}

/** Frame "Onboarding 8 · Perangkat kasir": daftarkan lewat aplikasi kasir, pantau yang terhubung. */
function DeviceStep() {
  const { tr, api, session } = useApp();
  const [list, setList] = useState<z.infer<typeof devices>>();
  const [busy, setBusy] = useState(false);
  const load = () => {
    setBusy(true);
    api('identity/devices')
      .then((d) => {
        setList(devices.parse(d));
      })
      .catch(() => {
        setList([]);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  // Dimuat sekali saat langkah dibuka; tombol Periksa lagi memuat ulang.
  useEffect(() => {
    api('identity/devices').then(
      (d) => {
        setList(devices.parse(d));
      },
      () => {
        setList([]);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const steps = [
    tr(
      'Pasang aplikasi "POS UMKM Kasir" di ponsel atau tablet Android.',
      'Install the "POS UMKM Kasir" app on an Android phone or tablet.',
    ),
    tr(
      `Masuk dengan akun ${session?.profile.email ?? ''} di aplikasi.`,
      `Sign in with ${session?.profile.email ?? ''} in the app.`,
    ),
    tr(
      'Pilih outlet, beri nama terminal, lalu Daftarkan ponsel ini.',
      'Pick the outlet, name the terminal, then register the device.',
    ),
  ];
  return (
    <>
      <ol className="grid gap-3">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3 text-sm font-medium">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--pos-action-secondary)] text-[13px] font-bold text-[var(--pos-action-primary)]">
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-2 text-[13px] text-[var(--pos-text-muted)]">
        {tr('Kode pairing dan QR', 'Pairing code and QR')}{' '}
        <Soon label={tr('segera hadir', 'coming soon')} />
      </p>
      <div className="grid gap-2">
        {list?.map((d) => (
          <div
            key={d.did}
            className="flex items-center gap-3 rounded-[var(--pos-radius-md)] bg-[var(--pos-status-success-soft)] px-4 py-3"
          >
            <TabletSmartphone size={20} className="text-[var(--pos-status-success)]" />
            <span className="flex-1 text-sm font-bold">
              {tr(`Perangkat "${d.name}" berhasil didaftarkan`, `Device "${d.name}" registered`)}
            </span>
          </div>
        ))}
        {list && list.length === 0 && (
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {tr('Belum ada perangkat terhubung.', 'No devices connected yet.')}
          </p>
        )}
        <div>
          <Button tone="ghost" icon={RefreshCw} busy={busy} onClick={load}>
            {tr('Periksa lagi', 'Check again')}
          </Button>
        </div>
      </div>
    </>
  );
}
