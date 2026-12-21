import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { App } from '../app/session';
import { Button, Card } from '../ui/kit';
import { evidence, field } from '../cash/model';
const report = z.object({
  id: z.uuid(),
  receipt: z.string(),
  cashier: z.string(),
  channel: z.string(),
  provider: z.string(),
  account: z.string(),
  reference: z.string(),
  amount: z.string(),
  verification: z.string(),
  accepted: z.boolean().nullable(),
  excess_payment: z.uuid().nullable(),
  excess: z.string().nullable(),
  expires: z.string().nullable(),
  paid: z.string().nullable(),
  review_reason: z.string().nullable(),
  evidence: z.string().nullable(),
  created: z.string(),
});
type Report = z.infer<typeof report>;
const money = (value: string | number) => 'Rp' + Number(value).toLocaleString('id-ID');
const muted = 'text-sm text-[var(--pos-text-secondary)]';
export function Verification({
  owner,
  outlet,
  api,
  back,
}: {
  owner: boolean;
  outlet: string;
  api: App['api'];
  back: () => void;
}) {
  const route = 'payments/' + outlet;
  const [items, set] = useState<Report[]>();
  const [selected, select] = useState<string>();
  const [reason, explain] = useState('');
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  const [revision, refresh] = useState(0);
  const [checked, check] = useState(false);
  useEffect(() => {
    let live = true;
    void api(route + '/verification')
      .then((data) => {
        if (live)
          set(
            report
              .array()
              .parse(data)
              .filter((r) => r.accepted === null || !!r.excess_payment),
          );
      })
      .catch(() => {
        if (live)
          fail(
            navigator.onLine
              ? 'Gagal memuat laporan.'
              : 'Offline. Hubungkan perangkat untuk memeriksa pembayaran.',
          );
      });
    return () => {
      live = false;
    };
    // The session creates a fresh api function on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, revision]);
  const current = items?.find((r) => r.id === selected) ?? items?.[0];
  async function act(r: Report, action: 'proof' | 'accept' | 'reject') {
    lock(true);
    fail('');
    try {
      if (action === 'proof') {
        if (!r.evidence) return;
        const { url } = z
          .object({ url: z.url() })
          .parse(await api(route + '/evidence/' + r.evidence));
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      await api(route, {
        command: {
          type: 'decide',
          id: crypto.randomUUID(),
          report: r.id,
          accept: action === 'accept',
          ...(action === 'reject' ? { reason } : {}),
        },
      });
      set((old) => old?.filter((item) => item.id !== r.id));
      explain('');
      check(false);
      refresh((n) => n + 1);
    } catch {
      fail('Tindakan gagal. Muat ulang dan periksa status sebelum mencoba lagi.');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="grid gap-5">
      <button className="w-fit text-sm font-semibold text-primary" onClick={back}>
        ← Penjualan
      </button>
      <div>
        <h1 className="text-2xl font-bold">Verifikasi pembayaran</h1>
        <p className={muted}>
          Transfer bank &amp; QRIS merchant yang perlu dicocokkan dengan mutasi rekening
        </p>
      </div>
      {owner && (
        <Cancelled
          key={route + String(revision)}
          api={api}
          route={route}
          done={() => {
            select(undefined);
            check(false);
            refresh((n) => n + 1);
          }}
        />
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            className="text-primary"
            onClick={() => {
              fail('');
              refresh((n) => n + 1);
            }}
          >
            Muat ulang
          </button>
        </div>
      )}
      {!items && !error && <p>Memuat pembayaran…</p>}
      {items && (
        <div className="grid items-start gap-4 lg:grid-cols-[2fr_3fr]">
          <Card className="overflow-hidden">
            <div className="flex justify-between p-4 font-bold">
              <span>{items.length} menunggu</span>
              <span>{money(items.reduce((total, row) => total + Number(row.amount), 0))}</span>
            </div>
            {!items.length && <p className="p-4">Tidak ada pembayaran menunggu verifikasi.</p>}
            {items.map((r) => (
              <button
                key={r.id}
                disabled={busy}
                onClick={() => {
                  select(r.id);
                  check(false);
                  explain('');
                }}
                className={
                  'grid w-full gap-1 border-t border-[var(--pos-border-default)] p-4 text-left ' +
                  (current === r ? 'bg-[var(--pos-bg-subtle)]' : '')
                }
              >
                <span className="flex flex-wrap justify-between gap-1 font-semibold">
                  <span>#{r.receipt}</span>
                  {money(r.amount)}
                </span>
                <span className={muted}>
                  {r.excess_payment
                    ? 'Kelebihan bayar QRIS'
                    : r.channel === 'qris'
                      ? 'QRIS'
                      : 'Transfer'}{' '}
                  · {r.provider} · {r.cashier}
                </span>
              </button>
            ))}
          </Card>
          {current && (
            <Card className="grid gap-4 p-5">
              <h2 className="text-lg font-bold">
                #{current.receipt} · {money(current.amount)}
              </h2>
              <p className={muted}>
                {current.provider} · {new Date(current.created).toLocaleString('id-ID')}
              </p>
              <div className="grid gap-3 rounded-lg bg-[var(--pos-bg-subtle)] p-4">
                <span>Ke · {current.account.replace(/\d(?=(?:\D*\d){4})/g, '•')}</span>
                <span>Referensi · {current.reference}</span>
                {current.evidence ? (
                  <button
                    disabled={busy}
                    className="text-left font-semibold text-primary"
                    onClick={() => void act(current, 'proof')}
                  >
                    Lihat bukti pembayaran
                  </button>
                ) : (
                  <span className={muted}>Tidak ada lampiran bukti.</span>
                )}
              </div>
              {current.review_reason && (
                <p role="alert">
                  Perlu ditinjau ·{' '}
                  {(
                    {
                      cancelled: 'Keranjang dibatalkan',
                      expired: 'QR kedaluwarsa',
                      overpaid: 'Kelebihan bayar QRIS',
                      duplicate_reference: 'Referensi ganda',
                      method_changed: 'Rekening berubah',
                    } as Record<string, string>
                  )[current.review_reason] ?? current.review_reason}
                  . Jangan meminta pembayaran ulang.
                </p>
              )}
              {current.expires && current.paid && (
                <span className={muted}>
                  QR kedaluwarsa {new Date(current.expires).toLocaleString('id-ID')} · Dilaporkan{' '}
                  {new Date(current.paid).toLocaleString('id-ID')}
                </span>
              )}
              {current.excess_payment ? (
                owner ? (
                  <Resolution
                    key={current.id}
                    payment={current.excess_payment}
                    amount={current.excess ?? '0'}
                    api={api}
                    outlet={outlet}
                    done={() => {
                      refresh((n) => n + 1);
                    }}
                  />
                ) : (
                  <p>Menunggu keputusan Owner.</p>
                )
              ) : !current.review_reason && current.verification === 'cashier' ? (
                <p>Menunggu konfirmasi kasir di terminal asal.</p>
              ) : (
                <>
                  <label className="flex gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        check(e.target.checked);
                      }}
                    />
                    Nominal, tujuan dan referensi cocok dengan mutasi atau riwayat aplikasi
                    merchant.
                  </label>
                  <Button
                    disabled={
                      !checked ||
                      busy ||
                      (!!current.review_reason &&
                        !['expired', 'overpaid', 'cancelled'].includes(current.review_reason))
                    }
                    onClick={() => void act(current, 'accept')}
                  >
                    {current.review_reason
                      ? 'Verifikasi dana masuk untuk ditinjau'
                      : 'Konfirmasi pembayaran'}
                  </Button>
                  <input
                    className="rounded-lg border p-3"
                    placeholder="Alasan penolakan"
                    aria-label="Alasan penolakan"
                    value={reason}
                    maxLength={180}
                    onChange={(e) => {
                      explain(e.target.value);
                    }}
                  />
                  <Button
                    disabled={busy || !reason.trim()}
                    tone="secondary"
                    onClick={() => void act(current, 'reject')}
                  >
                    Tolak pembayaran
                  </Button>
                </>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Resolution({
  payment,
  amount,
  api,
  outlet,
  done,
}: {
  payment: string;
  amount: string;
  api: App['api'];
  outlet: string;
  done: () => void;
}) {
  const [deposit, choose] = useState(false);
  const [people, set] = useState<{ id: string; name: string; phone: string | null }[]>();
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  async function submit(data: FormData) {
    lock(true);
    fail('');
    try {
      const proof = await evidence(api, data.get('proof') as File);
      await api('payments/' + outlet, {
        pin: data.get('pin'),
        command: {
          type: 'resolve',
          payment,
          id: crypto.randomUUID(),
          evidence: proof,
          reason: data.get('reason'),
          destination: deposit
            ? { type: 'deposit', customer: data.get('customer'), consent: data.has('consent') }
            : { type: 'refund', account: data.get('account') },
        },
      });
      done();
    } catch {
      fail(
        'Periksa PIN, bukti, pelanggan dan status pencairan. Muat ulang sebelum mengulang tindakan.',
      );
    } finally {
      lock(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      <fieldset className="grid gap-3" disabled={busy}>
        <h3 className="font-semibold">Kelebihan bayar QRIS · {money(amount)}</h3>
        <label>
          <input
            type="radio"
            checked={!deposit}
            onChange={() => {
              choose(false);
            }}
          />{' '}
          Kembalikan dana
        </label>
        <label>
          <input
            type="radio"
            checked={deposit}
            onChange={() => {
              choose(true);
              if (!people)
                void api('customers/' + outlet)
                  .then((rows) => {
                    set(
                      z
                        .array(
                          z.object({
                            id: z.uuid(),
                            name: z.string(),
                            phone: z.string().nullable(),
                          }),
                        )
                        .parse(rows),
                    );
                  })
                  .catch(() => {
                    fail('Gagal memuat pelanggan.');
                  });
            }}
          />{' '}
          Pindahkan ke deposit pelanggan
        </label>
        {deposit ? (
          <>
            <select required className={field} name="customer">
              <option value="">Pilih pelanggan</option>
              {people?.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name} · {p.phone ?? p.id.slice(-6)}
                </option>
              ))}
            </select>
            <label>
              <input type="checkbox" name="consent" required /> Pelanggan menyetujui deposit
            </label>
          </>
        ) : (
          <>
            <p>Catat transfer balik setelah pencairan di Kas & Bank.</p>
            <input className={field} required name="account" placeholder="Rekening tujuan" />
          </>
        )}
        <input className={field} name="reason" required placeholder="Alasan dan referensi" />
        <label>
          Bukti penyelesaian
          <input
            className={field}
            type="file"
            required
            name="proof"
            accept="image/jpeg,image/png,image/webp,application/pdf"
          />
        </label>
        <input
          className={field}
          name="pin"
          type="password"
          required
          pattern="[0-9]{6}"
          placeholder="PIN Owner"
        />
        {error && <p role="alert">{error}</p>}
        <Button>Catat penyelesaian</Button>
      </fieldset>
    </form>
  );
}

const qrVersion = z.object({
  method_id: z.uuid(),
  version: z.number(),
  provider: z.string(),
  merchant_name: z.string(),
  account: z.string(),
});
function Cancelled({ api, route, done }: { api: App['api']; route: string; done: () => void }) {
  const [versions, set] = useState<z.infer<typeof qrVersion>[]>();
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  async function load() {
    fail('');
    try {
      set(z.object({ qrisVersions: qrVersion.array() }).parse(await api(route)).qrisVersions);
    } catch {
      fail('Gagal memuat QRIS. Tutup dan buka kembali untuk mencoba lagi.');
    }
  }
  async function submit(data: FormData) {
    const v = versions?.[Number(data.get('version'))];
    if (!v || busy) return;
    lock(true);
    fail('');
    try {
      const proof = await evidence(api, data.get('proof') as File);
      await api(route, {
        command: {
          type: 'cancelled',
          id: crypto.randomUUID(),
          method: v.method_id,
          version: v.version,
          amount: data.get('amount'),
          reference: data.get('reference'),
          evidence: proof,
        },
      });
      done();
    } catch {
      fail('Periksa bukti, nominal dan referensi. Pastikan penerimaan belum dilaporkan.');
    } finally {
      lock(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !versions) void load();
      }}
    >
      <summary className="cursor-pointer font-semibold text-primary">
        Laporkan pembayaran QRIS setelah keranjang batal
      </summary>
      {error && <p role="alert">{error}</p>}
      {!versions ? (
        !error && <p>Memuat QRIS…</p>
      ) : !versions.length ? (
        <p>Belum ada QRIS terdaftar.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <fieldset disabled={busy} className="grid gap-3 py-3 md:grid-cols-2">
            <p className="md:col-span-2">
              Pilih QRIS yang dipindai pelanggan. Dana masuk perlu diverifikasi sebelum refund atau
              deposit.
            </p>
            <select
              name="version"
              required
              className={field}
              aria-label="QRIS merchant"
              defaultValue=""
            >
              <option disabled value="">
                Pilih QRIS merchant
              </option>
              {versions.map((v, i) => (
                <option key={v.method_id + String(v.version)} value={i}>
                  {v.merchant_name} · {v.provider} · {v.account} · v{v.version}
                </option>
              ))}
            </select>
            <input
              className={field}
              required
              name="amount"
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              placeholder="Nominal diterima (Rp)"
            />
            <input className={field} required name="reference" placeholder="Referensi pembayaran" />
            <label>
              Bukti penerimaan{' '}
              <input
                type="file"
                name="proof"
                required
                accept="image/jpeg,image/png,application/pdf"
              />
            </label>
            <Button>{busy ? 'Mengirim…' : 'Kirim untuk ditinjau'}</Button>
          </fieldset>
        </form>
      )}
    </details>
  );
}
