import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, FileImage, Plus, X } from 'lucide-react';
import { z } from 'zod';
import { useApp, type App } from '../app/session';
import { Button, Card, Field } from '../ui/kit';
import { Camera, scanFile } from './Scan';

const merchant = z.object({
  name: z.string(),
  nmid: z.string(),
  city: z.string(),
  provider: z.string(),
});
const report = z.object({
  id: z.string(),
  reference: z.string(),
  method_id: z.string(),
  amount: z.coerce.number(),
  accepted: z.boolean().nullable(),
});
const bank = z.object({
  method_id: z.uuid(),
  provider: z.string(),
  account: z.string(),
  enabled: z.boolean(),
  verification: z.string(),
});
const method = z.object({
  terminal_id: z.uuid().nullish(),
  method_id: z.uuid(),
  version: z.number(),
  channel: z.literal('qris'),
  account: z.string(),
  provider: z.string(),
  verification: z.enum(['cashier', 'verifier']),
  enabled: z.boolean(),
  merchant_name: z.string().nullish(),
  nmid: z.string().nullish(),
  city: z.string().nullish(),
  pending_count: z.coerce.number().default(0),
  pending_amount: z.coerce.number().default(0),
});
type Method = z.infer<typeof method>;
type Edit = { old?: Method; disable?: boolean };
type Props = { api: App['api']; outlet: string; email: string };
const muted = 'text-[13px] text-[var(--pos-text-secondary)]';
const link = 'cursor-pointer text-[13px] font-semibold text-primary disabled:opacity-50';
const mask = (value: string) => value.replace(/\d(?=(?:\D*\d){4})/g, '•');
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Gagal disimpan. Periksa koneksi sebelum mencoba lagi.';
const offline = 'Pengaturan tidak dapat diubah offline. Hubungkan perangkat untuk mengubah metode.';

export function QrisSettings() {
  const { api, outlet, session } = useApp();
  if (!session?.active?.is_owner || !outlet) return null;
  return <QrisPanel key={outlet} api={api} email={session.profile.email} outlet={outlet} />;
}

export function QrisPanel(props: Props) {
  const { api, outlet } = props;
  const [reports, setReports] = useState<z.infer<typeof report>[]>([]);
  const [methods, setMethods] = useState<Method[]>();
  const [banks, setBanks] = useState<z.infer<typeof bank>[]>([]);
  const [pinSet, setPinSet] = useState(true);
  const [edit, setEdit] = useState<Edit>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [reload, refresh] = useState(0);
  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine);
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (online)
      void api('payments/' + outlet)
        .then((data) => {
          const list = z
            .object({
              reports: z.array(report).default([]),
              pin_set: z.boolean().default(true),
              methods: z.array(z.looseObject({ channel: z.string() })),
            })
            .parse(data);
          if (live) {
            setPinSet(list.pin_set);
            setBanks(
              list.methods.filter((m) => m.channel === 'transfer').map((m) => bank.parse(m)),
            );
            setReports(list.reports.filter((r) => r.accepted === null));
            setMethods(
              list.methods.filter((m) => m.channel === 'qris').map((m) => method.parse(m)),
            );
            setError('');
          }
        })
        .catch(() => {
          if (live) setError('Metode pembayaran gagal dimuat.');
        });
    return () => {
      live = false;
    };
    // api berubah setiap render. Panel dibuat ulang saat outlet berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet, reload, online]);
  const retry = () => {
    setMethods(undefined);
    setError('');
    refresh((n) => n + 1);
  };
  const disabled = !online || !!error || !methods;
  return (
    <Card className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Metode pembayaran &amp; verifikasi</h2>
          <p className={muted}>Tanpa payment gateway · semua QRIS milik usaha sendiri</p>
        </div>
        <Button
          icon={Plus}
          disabled={disabled}
          onClick={() => {
            setEdit({});
          }}
        >
          Daftarkan QRIS
        </Button>
      </div>
      {status && <p role="status">{status}</p>}
      {!online ? (
        <p role="alert">{offline}</p>
      ) : error ? (
        <p role="alert">
          {error}{' '}
          <button className={link} onClick={retry}>
            Coba lagi
          </button>
        </p>
      ) : !methods ? (
        <p role="status">Memuat metode dan tagihan…</p>
      ) : (
        <>
          <div className="grid gap-3 text-sm md:grid-cols-[2fr_1fr_1fr_auto] md:items-center">
            <div className="contents font-semibold max-md:hidden">
              <span>Metode</span>
              <span>Akun penerima</span>
              <span>Konfirmasi</span>
              <span>Aktif</span>
            </div>
            <div className="grid gap-1 md:contents">
              <b>Tunai</b>
              <span>Laci kasir</span>
              <span className="max-md:hidden">—</span>
              <span>Aktif</span>
            </div>
            {banks.map((b) => (
              <div key={b.method_id} className="grid gap-1 md:contents">
                <b>Transfer bank · {b.provider}</b>
                <span>{mask(b.account)}</span>
                <span>
                  {b.verification === 'cashier' ? 'Konfirmasi kasir' : 'Verifikasi Owner/Admin'}
                </span>
                <span>{b.enabled ? 'Aktif' : 'Nonaktif'}</span>
              </div>
            ))}
            {methods.map((m) => (
              <div
                key={m.method_id}
                className="grid gap-1 border-t border-[var(--pos-border-default)] pt-3 md:contents"
              >
                <div>
                  <b>QRIS merchant · {m.merchant_name ?? m.provider}</b>
                  <p className={muted}>
                    NMID {mask(m.nmid ?? '—')} · {m.provider}
                  </p>
                  <button
                    className={link}
                    disabled={disabled}
                    onClick={() => {
                      setEdit({ old: m });
                    }}
                  >
                    Ganti QRIS
                  </button>
                  {m.enabled && (
                    <>
                      {' '}
                      ·{' '}
                      <button
                        className={link}
                        disabled={disabled}
                        onClick={() => {
                          setEdit({ old: m, disable: true });
                        }}
                      >
                        Nonaktifkan QRIS
                      </button>
                    </>
                  )}
                </div>
                <span>{mask(m.account)}</span>
                <span>
                  {m.verification === 'cashier' ? 'Konfirmasi kasir' : 'Verifikasi Owner/Admin'}
                </span>
                <span>{m.enabled ? 'Aktif' : 'Nonaktif'}</span>
              </div>
            ))}
          </div>
          <TransferSetup {...props} pinSet={pinSet} reload={retry} />
          {!methods.length && <p className={muted}>Belum ada QRIS terdaftar.</p>}
        </>
      )}
      {edit && (
        <Editor
          reports={reports.filter((r) => r.method_id === edit.old?.method_id)}
          pinSet={pinSet}
          {...props}
          edit={edit}
          online={online}
          close={(result) => {
            setEdit(undefined);
            setStatus(result ?? 'Perubahan dibatalkan.');
            retry();
          }}
        />
      )}
    </Card>
  );
}
type Preview = z.infer<typeof merchant> & { payload: string };
function Editor({
  api,
  email,
  outlet,
  edit,
  online,
  close,
  pinSet,
  reports,
}: Props & {
  reports: z.infer<typeof report>[];
  edit: Edit;
  online: boolean;
  close: (result?: string) => void;
  pinSet: boolean;
}) {
  const { old, disable } = edit;
  const path = 'payments/' + outlet;
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [file, setFile] = useState('');
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState(!!disable);
  const [account, setAccount] = useState(disable ? (old?.account ?? '') : '');
  const [verification, setVerification] = useState(old?.verification ?? 'verifier');
  const [pin, setPin] = useState('');
  const [setup, setSetup] = useState(!pinSet);
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState('');
  const title = disable ? 'Nonaktifkan QRIS' : old ? 'Ganti QRIS' : 'Daftarkan QRIS';
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const validate = useCallback(
    async (payload?: string) => {
      setCamera(false);
      setPreview(undefined);
      setBusy(true);
      setError('');
      try {
        if (!payload)
          throw new Error('Bukan QRIS valid. Pastikan foto tajam dan seluruh QR terlihat.');
        const info = merchant.parse(await api(path + '/preview', { payload }));
        setPreview({ ...info, payload });
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [api, path],
  );
  const captured = useCallback(
    (payload?: string) => {
      setFile('Kamera');
      void validate(payload);
    },
    [validate],
  );
  async function save() {
    setBusy(true);
    setError('');
    try {
      if (setup) {
        if (!sent) {
          await api('identity/otp', { email });
          setSent(true);
        } else {
          await api(path + '/pin', { otp, pin });
          setSetup(false);
          setOtp('');
          setPin('');
        }
        return;
      }
      const command = {
        id: crypto.randomUUID(),
        type: 'method',
        method: old?.method_id ?? crypto.randomUUID(),
        version: old?.version ?? 0,
        terminal: old?.terminal_id ?? undefined,
        channel: 'qris',
        provider: preview?.provider ?? old?.provider,
        account: account.trim(),
        verification,
        enabled: !disable,
        ...(preview ? { payload: preview.payload } : {}),
      };
      await api(path, { command, pin });
      close(
        old
          ? (disable ? 'QRIS dinonaktifkan. ' : 'QRIS berhasil diganti. ') +
              'Riwayat dan verifikasi tagihan lama tetap memakai ' +
              (old.merchant_name ?? old.provider) +
              ' · ' +
              mask(old.account) +
              '. Metode lain tidak berubah.'
          : 'QRIS berhasil didaftarkan.',
      );
    } catch (e) {
      setError(message(e));
      setPin('');
    } finally {
      setBusy(false);
    }
  }
  const ready = !!disable || (!!preview && !!account.trim());
  const option =
    'grid cursor-pointer gap-1 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] p-3 text-sm font-semibold hover:border-primary';
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="open:flex open:flex-col ml-auto h-dvh max-h-dvh w-full max-w-[560px] bg-[var(--pos-bg-elevated)] text-[var(--pos-text-primary)] shadow-xl backdrop:bg-[#0E112080]"
    >
      <div className="flex items-center justify-between border-b border-[var(--pos-border-default)] px-6 py-4">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          <p className={muted}>
            {review
              ? disable
                ? 'Konfirmasi penonaktifan'
                : 'Konfirmasi penggantian'
              : 'Unggah atau pindai QRIS statis milik usaha Anda'}
          </p>
        </div>
        <button
          aria-label="Tutup"
          disabled={busy}
          onClick={() => {
            close();
          }}
        >
          <X size={20} />
        </button>
      </div>
      <fieldset
        disabled={busy || !online}
        className="grid min-w-0 gap-4 p-5 text-sm [overflow-wrap:anywhere] sm:p-6"
      >
        {!review ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className={option}>
                <FileImage size={20} />
                Unggah gambar QRIS<span className={muted}>PNG/JPG stiker atau cetakan</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setCamera(false);
                    setFile(f.name);
                    setBusy(true);
                    setPreview(undefined);
                    void scanFile(f).then(validate, () => validate());
                  }}
                />
              </label>
              <button
                className={option + ' text-left'}
                onClick={() => {
                  setPreview(undefined);
                  setError('');
                  setFile('');
                  setCamera(!camera);
                }}
              >
                <CameraIcon size={20} />
                Pindai dengan kamera<span className={muted}>Arahkan ke QR di meja kasir</span>
              </button>
            </div>
            {camera && online && <Camera done={captured} />}
            {file && (
              <div className="flex justify-between gap-2 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-3">
                <span className="truncate">{file}</span>
                <button
                  className={link}
                  onClick={() => {
                    setFile('');
                    setPreview(undefined);
                    setError('');
                  }}
                >
                  Ganti
                </button>
              </div>
            )}
            {preview && (
              <>
                <div className="grid gap-2 rounded-[var(--pos-radius-md)] border-l-4 border-[var(--pos-status-success)] bg-[var(--pos-status-success-soft)] p-4">
                  <b>QRIS statis valid</b>
                  {[
                    ['Nama merchant', preview.name],
                    ['NMID', preview.nmid],
                    ['Kota', preview.city],
                    ['Acquirer', preview.provider],
                  ].map(([k, v]) => (
                    <p className="flex flex-wrap justify-between" key={k}>
                      {k}
                      <b>{v}</b>
                    </p>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Nama metode di kasir"
                    height={40}
                    value={'QRIS ' + preview.name}
                    disabled
                  />
                  <Field
                    label="Akun penerima"
                    height={40}
                    value={account}
                    maxLength={180}
                    onChange={(e) => {
                      setAccount(e.target.value);
                    }}
                  />
                </div>
                <b>Aturan konfirmasi</b>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['cashier', 'verifier'] as const).map((v) => (
                    <label key={v} className={option}>
                      <span>
                        <input
                          type="radio"
                          name="rule"
                          checked={verification === v}
                          onChange={() => {
                            setVerification(v);
                          }}
                        />{' '}
                        {v === 'cashier' ? 'Konfirmasi kasir' : 'Verifikasi Owner/Admin'}
                      </span>
                      <span className={muted}>
                        {v === 'cashier'
                          ? 'Kasir menekan "Sudah dibayar"'
                          : 'Dicek dengan mutasi bank'}
                      </span>
                    </label>
                  ))}
                </div>
                <Field
                  label="Masa berlaku QR per tagihan"
                  value="5 menit"
                  hint="Satu QR aktif per tagihan"
                  height={40}
                  disabled
                />
              </>
            )}
          </>
        ) : (
          old && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Card className="grid gap-1 p-4">
                  <b>Saat ini</b>
                  {old.merchant_name}
                  <p>{old.nmid}</p>
                  {old.provider} · {mask(old.account)}
                </Card>
                {preview && (
                  <Card className="grid gap-1 p-4">
                    <b>Pengganti</b>
                    {preview.name}
                    <p>{preview.nmid}</p>
                    {preview.provider} · {mask(account)}
                  </Card>
                )}
              </div>
              <b>Menunggu konfirmasi</b>
              <p>
                {old.pending_count} tagihan · Rp{old.pending_amount.toLocaleString('id-ID')} ·
                Rekening dan aturan verifikasi awal tetap berlaku.
              </p>
              {old.pending_count > 0 && (
                <details>
                  <summary className={link}>Lihat tagihan</summary>
                  <h3 className="mt-3 font-semibold">Tagihan yang masih menunggu</h3>
                  {reports.map((r) => (
                    <p key={r.id} className="break-all py-2">
                      {r.reference} · Rp{r.amount.toLocaleString('id-ID')}
                    </p>
                  ))}
                  {reports.length < old.pending_count && (
                    <p>
                      Menampilkan {reports.length} dari {old.pending_count} tagihan.
                    </p>
                  )}
                </details>
              )}
              <p>Perangkat offline baru menerima perubahan setelah sinkron.</p>
            </>
          )
        )}
        {(!old || review) && (disable || preview) && (
          <>
            {setup && sent && (
              <Field
                label="Kode OTP email"
                autoComplete="one-time-code"
                value={otp}
                inputMode="numeric"
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
              />
            )}
            {(!setup || sent) && (
              <Field
                type="password"
                label={setup ? 'Buat PIN Owner' : 'PIN Owner'}
                inputMode="numeric"
                autoComplete="new-password"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
              />
            )}
            <p className="rounded-[var(--pos-radius-md)] bg-[var(--pos-status-info-soft)] p-3">
              Perubahan QRIS tercatat di log aktivitas (siapa, kapan, NMID lama &amp; baru).
            </p>
          </>
        )}
      </fieldset>
      {(!online || error) && (
        <p
          role="alert"
          className="mx-6 rounded-[var(--pos-radius-md)] bg-[var(--pos-status-danger-soft)] p-4"
        >
          {online ? error : offline}
        </p>
      )}
      <div className="mt-auto flex flex-wrap justify-end gap-2 p-5">
        <Button
          tone="ghost"
          disabled={busy}
          onClick={() => {
            close();
          }}
        >
          Batal
        </Button>
        {old && !review ? (
          <Button
            disabled={!ready || !online}
            busy={busy}
            onClick={() => {
              setReview(true);
            }}
          >
            Bandingkan QRIS
          </Button>
        ) : (
          <Button
            tone={disable ? 'danger' : 'primary'}
            disabled={
              !ready ||
              !online ||
              (setup ? sent && (otp.length !== 6 || pin.length !== 6) : pin.length !== 6)
            }
            busy={busy}
            onClick={() => {
              void save();
            }}
          >
            {setup && ready
              ? sent
                ? 'Buat PIN Owner'
                : 'Kirim OTP untuk membuat PIN'
              : old
                ? title
                : 'Simpan QRIS'}
          </Button>
        )}
      </div>
    </dialog>
  );
}

function TransferSetup({
  api,
  outlet,
  email,
  pinSet,
  reload,
}: Props & { pinSet: boolean; reload: () => void }) {
  const [busy, lock] = useState(false);
  const [sent, send] = useState(false);
  const [error, fail] = useState('');
  const [ready, setup] = useState(pinSet);
  const [id] = useState(() => crypto.randomUUID());
  const path = 'payments/' + outlet;
  async function submit(f: FormData) {
    lock(true);
    fail('');
    try {
      if (!ready && !sent) {
        await api('identity/otp', { email });
        send(true);
        return;
      }
      const pin = f.get('pin');
      if (!ready) {
        await api(path + '/pin', { otp: f.get('otp'), pin });
        setup(true);
      }
      await api(path, {
        pin,
        command: {
          type: 'method',
          id,
          method: id,
          version: 0,
          channel: 'transfer',
          enabled: true,
          provider: f.get('provider'),
          account: f.get('account'),
          verification: f.get('verification'),
        },
      });
      reload();
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary className={link}>Tambah rekening transfer</summary>
      <form
        className="mt-3 grid gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <Field name="provider" label="Bank" required />
        <Field name="account" label="Nomor rekening dan nama penerima" required />
        <label className="grid gap-1 text-sm">
          Aturan verifikasi
          <select name="verification" className="rounded-lg border bg-[var(--pos-bg-surface)] p-2">
            <option value="verifier">Verifikasi Owner/Admin</option>
            <option value="cashier">Konfirmasi kasir</option>
          </select>
        </label>
        {!ready && sent && <Field name="otp" label="Kode email" pattern="[0-9]{6}" required />}
        {(ready || sent) && (
          <Field
            type="password"
            name="pin"
            label={ready ? 'PIN Owner' : 'Buat PIN Owner'}
            pattern="[0-9]{6}"
            required
          />
        )}
        <Button busy={busy} type="submit">
          {ready || sent ? 'Simpan rekening' : 'Kirim kode email'}
        </Button>
        {error && <span role="alert">{error}</span>}
      </form>
    </details>
  );
}
