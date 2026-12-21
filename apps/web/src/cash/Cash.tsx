import { useEffect, useState } from 'react';
import { z } from 'zod';
import { useApp } from '../app/session';
import { Button, Card } from '../ui/kit';
import { Reconcile } from './Bank';
import {
  daySchema,
  requests,
  bankSchema,
  type Api,
  type Bank,
  line,
  rp,
  field,
  encoded,
} from './model';
type Report = z.infer<typeof daySchema>;
type Props = { api: Api; outlet: string; owner: boolean; canClose?: boolean };
const tabs = [
  'Akun keuangan',
  'Kas masuk/keluar',
  'Transfer & setoran',
  'Rekonsiliasi bank',
  'Tutup hari',
];
export function CashPage() {
  const { session, outlet, api } = useApp();
  const a = session?.active;
  if (
    !a ||
    !outlet ||
    !(
      a.is_owner ||
      a.permissions.includes('cash.record') ||
      (a.roles.includes('Admin') && a.permissions.includes('cash.close'))
    )
  )
    return <p>Akses keuangan tidak tersedia.</p>;
  return (
    <Cash
      key={outlet + String(a.is_owner)}
      api={api}
      outlet={outlet}
      owner={a.is_owner}
      canClose={a.roles.includes('Admin') && a.permissions.includes('cash.close')}
    />
  );
}
export function Cash({ api, outlet, owner, canClose }: Props) {
  const [date, change] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()),
  );
  const [tab, open] = useState(owner ? 0 : canClose ? 4 : 1);
  const [refresh, reload] = useState(0);
  const [notice, notify] = useState('');
  const [busy, lock] = useState(false);
  const key = [date, tab, refresh].join('/');
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap justify-between gap-3">
        <h1 className="text-2xl font-bold">Kas & Bank</h1>
        <label>
          Tanggal
          <input
            className={field}
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                change(e.target.value);
                notify('');
              }
            }}
          />
        </label>
      </div>
      {
        <nav className="flex flex-wrap gap-2">
          {tabs.map(
            (t, i) =>
              (owner || i === 1 || i === 2 || (canClose && i === 4)) && (
                <Button
                  key={t}
                  tone={i === tab ? 'primary' : 'ghost'}
                  onClick={() => {
                    open(i);
                    notify('');
                  }}
                >
                  {t}
                </Button>
              ),
          )}
        </nav>
      }
      {notice && <p role="status">{notice}</p>}
      <Panel
        key={key}
        api={api}
        outlet={outlet}
        owner={owner}
        tab={tab}
        date={date}
        retry={() => {
          reload(refresh + 1);
        }}
        run={(fn) => {
          lock(true);
          notify('');
          void fn()
            .then(() => {
              notify('Berhasil disimpan.');
              reload(refresh + 1);
            })
            .catch((err: unknown) => {
              notify(err instanceof Error ? err.message : 'Gagal menyimpan.');
            })
            .finally(() => {
              lock(false);
            });
        }}
      />
    </fieldset>
  );
}
type Run = (fn: () => Promise<unknown>) => void;
function Panel({
  api,
  outlet,
  owner,
  date,
  tab,
  run,
  retry,
}: Props & { date: string; tab: number; run: Run; retry: () => void }) {
  const path = 'cash/' + outlet;
  const payments = 'payments/' + outlet;
  const [data, set] = useState<{
    day: Report;
    rows: z.infer<typeof requests>;
    bank: Bank | null;
  }>();
  const [error, fail] = useState('');
  const [snapshot, save] = useState('');
  useEffect(() => {
    let live = true;
    async function load() {
      if (!owner && tab !== 4) {
        const { drawers, rows } = z
          .object({
            drawers: z.array(z.object({ id: z.string(), expected: z.string() })),
            rows: requests,
          })
          .parse(await api(path + '/assigned?date=' + date));
        if (live)
          set({
            rows,
            bank: null,
            day: {
              shifts: drawers.map((s) => ({
                ...s,
                status: 'open',
                counted: null,
                difference: null,
                suggestDeposit: false,
              })),
              unsynced: [],
              provisional: true,
              totals: {
                expected: '0',
                safe: '0',
                pending: '0',
                expense: '0',
                deposit: '0',
                digital: '0',
                unmatched: '0',
              },
            },
          });
        return;
      }
      const [report, rows, bank] = await Promise.all([
        api(path + '/day?date=' + date),
        owner && tab < 3 ? api(path + '/requests?date=' + date) : [],
        tab === 3 ? api(payments) : null,
      ]);
      if (live)
        set({
          day: daySchema.parse(report),
          rows: requests.parse(rows),
          bank: bank ? bankSchema.parse(bank) : null,
        });
    }
    void load().catch(() => {
      if (live)
        fail(
          navigator.onLine
            ? 'Rekap tidak dapat dimuat.'
            : 'Offline. Hubungkan perangkat untuk memuat rekap.',
        );
    });
    return () => {
      live = false;
    };
    // Parent remounts on each date, outlet and tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (error)
    return (
      <p role="alert">
        {error} <Button onClick={retry}>Coba lagi</Button>
      </p>
    );
  if (!data) return <p role="status">Memuat rekap…</p>;
  const { day, rows, bank } = data;
  if (bank) return <Reconcile bank={bank} api={api} path={payments} run={run} />;
  const deposit = tab === 2;
  const totals = day.totals;
  const visible = rows.filter((r) => !tab || (r.kind === 'deposit') === deposit);
  const cards =
    tab === 4
      ? {
          'Kas seharusnya': totals.expected,
          'Non-tunai': totals.digital,
          'Kas keluar': totals.expense,
          'Selisih kas total': day.shifts.reduce((n, s) => n + Number(s.difference), 0),
        }
      : {
          'Laci kasir': totals.expected,
          Brankas: totals.safe,
          'Menunggu pencairan': totals.pending,
          'Mutasi belum cocok': totals.unmatched,
        };
  async function close() {
    const result = z
      .object({ id: z.string(), report: daySchema })
      .parse(await api(path + '/closings', { date }));
    save(result.id);
    set({ day: result.report, rows: [], bank: null });
  }
  async function download(format: string) {
    const blob = await api(path + '/closings/' + snapshot + '/' + format);
    if (!(blob instanceof Blob)) throw Error();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kas-' + date + '.' + format;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
    }, 30000);
  }
  return (
    <div className="space-y-4">
      {(owner || tab === 4) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Object.entries(cards).map(([label, value]) => (
            <Card className="p-4" key={label}>
              <p className="text-sm">{label}</p>
              <strong className="text-lg">{rp(value)}</strong>
            </Card>
          ))}
        </div>
      )}
      {tab === 4 ? (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Shift hari ini · {date}</h2>
          {!day.shifts.length && <p>Belum ada shift.</p>}
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead>
                <tr>
                  {['Shift', 'Kas seharusnya', 'Kas dihitung', 'Selisih', 'Status'].map((t) => (
                    <th key={t} className="p-2">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {day.shifts.map((s) => (
                  <tr key={s.id}>
                    {[
                      s.id.slice(-8),
                      rp(s.expected),
                      rp(s.counted),
                      rp(s.difference),
                      s.status === 'open' ? 'Berjalan' : 'Ditutup',
                    ].map((v, i) => (
                      <td className="p-2" key={i}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="font-semibold">Cek sebelum tutup</h3>
          <p>
            {day.unsynced.length} perangkat belum sinkron · Setoran ke brankas {rp(totals.deposit)}
          </p>
          {day.provisional && (
            <p>Rekap sementara. Ada shift belum lengkap atau perangkat belum sinkron.</p>
          )}
          {snapshot ? (
            <div className="flex gap-2">
              {['pdf', 'xlsx'].map((f) => (
                <Button
                  key={f}
                  onClick={() => {
                    void download(f).catch(() => {
                      fail('Ekspor gagal.');
                    });
                  }}
                >
                  {f === 'pdf' ? 'Unduh PDF' : 'Unduh Excel'}
                </Button>
              ))}
            </div>
          ) : (
            <Button
              disabled={!day.shifts.length}
              onClick={(e) => {
                const b = e.currentTarget;
                b.disabled = true;
                void close().catch(() => {
                  fail('Gagal menutup hari.');
                });
              }}
            >
              {day.provisional ? 'Simpan rekap sementara' : 'Tutup hari'}
            </Button>
          )}
        </Card>
      ) : (
        <div className={tab ? 'grid gap-4 lg:grid-cols-[3fr_2fr]' : ''}>
          <Card className="p-5">
            <h2 className="font-semibold">{tab ? tabs[tab] : 'Mutasi terakhir'}</h2>
            {!visible.length && <p>Belum ada pengajuan kas.</p>}
            {visible.map((r) => (
              <div className={line} key={r.id}>
                <span>
                  {r.reason} · {r.recipient ?? 'Brankas'}
                  <br />
                  {r.accepted === null ? 'Menunggu' : r.accepted ? 'Disetujui' : 'Ditolak'}
                </span>
                <strong>{rp(r.amount)}</strong>
                {r.proof && (
                  <details>
                    <summary>Nota</summary>
                    <img
                      alt="Nota"
                      src={
                        'data:image/' +
                        (r.proof.startsWith('/9j/') ? 'jpeg' : 'png') +
                        ';base64,' +
                        r.proof
                      }
                    />
                  </details>
                )}
                {owner && r.accepted === null && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reason = new FormData(e.currentTarget).get('reason');
                      const accept = e.nativeEvent.submitter?.getAttribute('value') === 'yes';
                      run(() => api(path + '/requests/' + r.id, { reason, accept }));
                    }}
                  >
                    <input
                      className={field}
                      name="reason"
                      required
                      placeholder="Alasan keputusan"
                    />
                    <Button value="yes">Setujui</Button>
                    <Button tone="danger" value="no">
                      Tolak
                    </Button>
                  </form>
                )}
              </div>
            ))}
          </Card>
          {!!tab && (
            <Card className="space-y-4 p-5">
              <h2 className="font-semibold">
                {deposit ? 'Setor laci ke brankas' : 'Kas keluar · kas kecil'}
              </h2>
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  run(async () => {
                    const file = f.get('proof') as File | null;
                    return api(path + '/requests', {
                      id: crypto.randomUUID(),
                      kind: deposit ? 'deposit' : 'expense',
                      amount: f.get('amount'),
                      reason: f.get('reason'),
                      shift: f.get('shift'),
                      ...(!deposit
                        ? {
                            category: f.get('category'),
                            recipient: f.get('recipient'),
                            proof: file?.size ? await encoded(file, 600000) : undefined,
                          }
                        : {}),
                    });
                  });
                }}
              >
                <select required name="shift" className={field}>
                  <option value="">Pilih laci kasir</option>
                  {day.shifts
                    .filter((s) => s.status === 'open')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id.slice(-8)} · {rp(s.expected)}{' '}
                        {s.suggestDeposit ? '· Disarankan setor' : ''}
                      </option>
                    ))}
                </select>
                <input
                  required
                  type="number"
                  min="1"
                  name="amount"
                  placeholder="Nominal"
                  className={field}
                />
                <input required name="reason" className={field} placeholder="Keterangan" />
                {!deposit && (
                  <>
                    <input name="category" required className={field} placeholder="Kategori" />
                    <input name="recipient" required className={field} placeholder="Penerima" />
                    <label>
                      Foto nota · maksimal 600 KB
                      <input
                        className={field}
                        type="file"
                        name="proof"
                        accept="image/jpeg,image/png"
                      />
                    </label>
                  </>
                )}
                <Button>Ajukan</Button>
              </form>
              {owner && !deposit && (
                <details>
                  <summary>Atur kebijakan kas kecil</summary>
                  <form
                    className="grid gap-2 py-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      run(() =>
                        api(path + '/policy', {
                          ...Object.fromEntries(f),
                          proofRequired: f.has('proofRequired'),
                          categories: z
                            .string()
                            .parse(f.get('categories'))
                            .split(',')
                            .map((s) => s.trim()),
                        }),
                      );
                    }}
                  >
                    <input
                      className={field}
                      required
                      name="categories"
                      placeholder="Kategori, pisahkan dengan koma"
                    />
                    {Object.entries({
                      perTransaction: 'Batas transaksi',
                      daily: 'Batas harian',
                      approvalFrom: 'Persetujuan mulai',
                      drawerLimit: 'Batas laci',
                    }).map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <input required type="number" min="1" className={field} name={key} />
                      </label>
                    ))}
                    <label>
                      <input type="checkbox" name="proofRequired" /> Wajib nota
                    </label>
                    <Button>Simpan kebijakan</Button>
                  </form>
                </details>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
