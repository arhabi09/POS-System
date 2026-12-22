import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useApp } from '../app/session';
import { Button, Card } from '../ui/kit';
import { Section, Table, Stats, muted, grid } from '../purchasing/Shared';
import { field } from '../cash/model';
import { schema, type View, type Props, today, rupiah as rp, value } from './model';
import { Accounts, Period, Entry, Assets } from './Controls';
const menu = [
  'Laba rugi',
  'Buku besar',
  'Neraca saldo',
  'Neraca',
  'Arus kas',
  'Perubahan ekuitas',
  'Catatan',
  'Jurnal',
  'Bagan akun',
  'Aset tetap',
  'Periode',
  'Umur tagihan',
  'Operasi',
];
const lists = {
  'Laba rugi': [
    ['Pendapatan', 'revenue'],
    ['Harga pokok penjualan', 'cost'],
    ['Beban', 'expenses'],
    ['Laba bersih', 'profit'],
  ],
  Neraca: [
    ['Aset', 'assets'],
    ['Liabilitas', 'liabilities'],
    ['Ekuitas', 'equity'],
    ['Selisih', 'difference'],
  ],
  'Arus kas': [
    ['Kas awal', 'openingCash'],
    ['Operasi', 'operating'],
    ['Investasi', 'investing'],
    ['Pendanaan', 'financing'],
    ['Kas akhir', 'cash'],
  ],
  'Perubahan ekuitas': [
    ['Saldo awal', 'openingEquity'],
    ['Perubahan modal', 'capital'],
    ['Laba bersih', 'profit'],
    ['Ekuitas akhir', 'equity'],
  ],
} as const;
export function BooksPage() {
  const { session, outlet } = useApp();
  const a = session?.active;
  if (!outlet || !a?.permissions.includes('accounting.read'))
    return <p>Akses pembukuan tidak tersedia.</p>;
  return (
    <Books
      key={outlet}
      outlet={outlet}
      owner={a.is_owner}
      post={a.permissions.includes('accounting.post')}
      download={a.permissions.includes('reports.export')}
    />
  );
}
function Books({
  outlet,
  owner,
  post,
  download,
}: {
  outlet: string;
  owner: boolean;
  post: boolean;
  download: boolean;
}) {
  const { api } = useApp();
  const [to, end] = useState(today),
    [from, start] = useState(to.slice(0, 7) + '-01'),
    [v, set] = useState<View>(),
    [issue, fail] = useState(''),
    [busy, lock] = useState(false),
    [rev, reload] = useState(0);
  const [page, go] = useState('Laba rugi'),
    [simple, toggle] = useState(true);
  const [code, account] = useState('1101'),
    [selected, pick] = useState(''),
    [filter, search] = useState('');
  const pending = useRef<{ key: string; id: string } | null>(null);
  const path = 'books/' + outlet,
    query = path + '?from=' + from + '&to=' + to;
  useEffect(() => {
    let live = true;
    void api(query)
      .then((data) => {
        if (live) set(schema.parse(data));
      })
      .catch(() => {
        if (live)
          fail(
            navigator.onLine
              ? 'Gagal memuat pembukuan. Periksa periode.'
              : 'Offline. Hubungkan internet untuk membuka laporan.',
          );
      });
    return () => {
      live = false;
    };
    // Session recreates api on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, rev]);
  async function run(body: Record<string, unknown> | string) {
    if (busy) return;
    lock(true);
    fail('');
    try {
      if (typeof body === 'string') {
        const file = await api(query + '&format=' + body);
        if (!(file instanceof Blob)) throw Error('Ekspor gagal.');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = 'Pembukuan-' + from + '-' + to + '.' + body;
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(a.href);
        }, 3000);
      } else {
        const key = JSON.stringify(body);
        if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
        await api(path, { ...body, id: pending.current.id });
        pending.current = null;
        if (body.type === 'journal' || body.type === 'reverse') go('Jurnal');
        set(undefined);
        reload((x) => x + 1);
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      lock(false);
    }
  }
  const label = (id: string) => id + ' · ' + (v?.accounts.find((x) => x.code === id)?.name ?? '');
  const p = v ? { v, owner, post, go } : null;
  const save = (body: Record<string, unknown>) => {
    void run(body);
  };
  const rows =
    v?.rows.filter((x) =>
      page === 'Buku besar'
        ? x.debit === code || x.credit === code
        : [x.reference, x.kind, x.source].join(' ').toLowerCase().includes(filter.toLowerCase()),
    ) ?? [];
  const detail = v?.rows.filter((x) => x.source === selected) ?? [];
  const journal = detail[0];
  const x = v?.current,
    y = v?.previous;
  const display = simple
    ? (money: string | number) => 'Rp' + Math.round(Number(money)).toLocaleString('id-ID')
    : rp;
  const ledger = page === 'Buku besar';
  const balances: string[] = [];
  if (ledger) {
    let total = Number(x?.totals.find((t) => t.code === code)?.opening ?? 0);
    for (const row of rows) {
      total += Number(row.amount) * (row.debit === code ? 1 : -1);
      balances.push(rp(total));
    }
  }
  const list = Object.hasOwn(lists, page) ? lists[page as keyof typeof lists] : null;
  function show(source: string) {
    pick(source);
    go('Detail jurnal');
  }
  function drill(c: string) {
    account(c);
    go('Buku besar');
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className={muted}>Pembukuan / {page}</p>
          <h1 className="text-2xl font-bold">{page}</h1>
        </div>
        {download && (
          <div className="flex gap-2">
            {['pdf', 'xlsx'].map((f) => (
              <Button
                key={f}
                tone="secondary"
                onClick={() => {
                  void run(f);
                }}
              >
                Ekspor {f.toUpperCase()}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Mulai"
            className={field + ' max-w-44'}
            type="date"
            value={from}
            onChange={(e) => {
              start(e.target.value);
              set(undefined);
              fail('');
            }}
          />
          sampai
          <input
            aria-label="Akhir"
            className={field + ' max-w-44'}
            type="date"
            value={to}
            onChange={(e) => {
              end(e.target.value);
              set(undefined);
              fail('');
            }}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {['Mode Sederhana', 'Mode Akuntansi'].map((t, i) => (
            <Button
              key={t}
              tone={simple === (i === 0) ? 'primary' : 'secondary'}
              onClick={() => {
                toggle(i === 0);
                if (!i) go('Laba rugi');
              }}
            >
              {t}
            </Button>
          ))}
        </div>
      </div>
      <nav className="flex flex-wrap gap-1 border-b border-[var(--pos-border-default)]">
        {menu
          .filter(
            (t) =>
              !simple ||
              ['Laba rugi', 'Neraca', 'Arus kas', 'Umur tagihan', 'Operasi', 'Periode'].includes(t),
          )
          .map((t) => (
            <button
              key={t}
              className={
                'border-b-2 px-3 py-2 font-semibold ' +
                (t === page ? 'border-current text-primary' : 'border-transparent ' + muted)
              }
              onClick={() => {
                go(t);
                search('');
              }}
            >
              {t}
            </button>
          ))}
      </nav>
      {issue && (
        <p role="alert">
          {issue}{' '}
          <button
            className="text-primary"
            onClick={() => {
              fail('');
              reload((r) => r + 1);
            }}
          >
            Muat ulang
          </button>
        </p>
      )}
      {!issue && !v && <p>Memuat pembukuan…</p>}
      {v && p && x && y && (
        <>
          {v.blockers.length > 0 && (
            <button
              className="rounded-lg border border-amber-500 px-3 py-2"
              onClick={() => {
                go('Periode');
              }}
            >
              Sementara · {v.blockers.length} hal perlu ditinjau
            </button>
          )}
          {list && (
            <>
              <Stats
                stats={[
                  ['Laba bersih', display(x.profit)],
                  ['Kas akhir', display(x.cash)],
                  ['Piutang', display(x.receivable)],
                  ['Utang', display(x.payable)],
                ]}
              />
              <Section
                title={
                  simple && page === 'Laba rugi'
                    ? 'Apakah usaha untung bulan ini?'
                    : page + ' · basis akrual'
                }
              >
                <Table
                  headers={['Uraian', from + ' – ' + to, y.from + ' – ' + y.to, 'Perubahan', 'Δ %']}
                  rows={list.map(([title, k]) => [
                    <b>{title}</b>,
                    display(x[k]),
                    display(y[k]),
                    display(Number(x[k]) - Number(y[k])),
                    Number(y[k]) === 0
                      ? '—'
                      : ((Number(x[k]) - Number(y[k])) / Math.abs(Number(y[k]))).toLocaleString(
                          'id-ID',
                          { style: 'percent', maximumFractionDigits: 1 },
                        ),
                  ])}
                />
              </Section>
              {!simple && (
                <Section title="Telusuri per akun">
                  <Table
                    headers={['Akun', 'Debit', 'Kredit', 'Saldo akhir']}
                    rows={x.totals
                      .filter(
                        (a) =>
                          (page === 'Laba rugi'
                            ? /^[456]/.test(a.code)
                            : page === 'Arus kas'
                              ? a.cash
                              : page === 'Neraca'
                                ? /^[123]/.test(a.code)
                                : a.code.startsWith('3')) &&
                          [a.credit, a.debit, a.balance].some(Number),
                      )
                      .map((a) => [
                        <button
                          className="font-semibold text-primary"
                          onClick={() => {
                            drill(a.code);
                          }}
                        >
                          {label(a.code)}
                        </button>,
                        rp(a.debit),
                        rp(a.credit),
                        rp(a.balance),
                      ])}
                  />
                </Section>
              )}
            </>
          )}
          {page === 'Bagan akun' && <Accounts {...p} save={save} />}
          {page === 'Aset tetap' && <Assets {...p} save={save} />}
          {page === 'Periode' && <Period {...p} save={save} />}
          {page === 'Jurnal manual' && <Entry {...p} save={save} type="journal" />}
          {page === 'Neraca saldo' && (
            <Section title="Saldo akhir per akun">
              <Table
                headers={[
                  'Akun',
                  'Saldo awal',
                  'Mutasi debit',
                  'Mutasi kredit',
                  'Debit akhir',
                  'Kredit akhir',
                ]}
                rows={x.totals.map((a) => [
                  <button
                    className="text-left text-primary"
                    onClick={() => {
                      drill(a.code);
                    }}
                  >
                    {label(a.code)}
                  </button>,
                  rp(a.opening),
                  rp(a.debit),
                  rp(a.credit),
                  rp(Math.max(0, Number(a.balance))),
                  rp(Math.max(0, -Number(a.balance))),
                ])}
              />
            </Section>
          )}
          {['Jurnal', 'Buku besar'].includes(page) && (
            <>
              <Section title={page === 'Jurnal' ? 'Daftar jurnal' : label(code)}>
                {page === 'Buku besar' ? (
                  <select
                    className={field}
                    value={code}
                    onChange={(e) => {
                      account(e.target.value);
                    }}
                  >
                    {x.totals.map((a) => (
                      <option key={a.code} value={a.code}>
                        {label(a.code)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    <input
                      className={field + ' max-w-md'}
                      placeholder="Cari sumber atau referensi"
                      onChange={(e) => {
                        search(e.target.value);
                      }}
                    />
                    {post && (
                      <Button
                        onClick={() => {
                          go('Jurnal manual');
                        }}
                      >
                        Jurnal manual
                      </Button>
                    )}
                  </div>
                )}
                <Table
                  headers={[
                    'No. jurnal',
                    'Tanggal',
                    'Keterangan',
                    'Sumber',
                    'Debit',
                    'Kredit',
                    'Jumlah',
                    ...(ledger ? ['Saldo berjalan'] : []),
                  ]}
                  rows={rows.map((r, i) => [
                    <button
                      className="font-semibold text-primary"
                      onClick={() => {
                        show(r.source);
                      }}
                    >
                      JU-{r.source.slice(-8)}
                    </button>,
                    r.date,
                    r.reference,
                    r.kind,
                    r.debit,
                    r.credit,
                    rp(r.amount),
                    ...(ledger ? [balances[i]] : []),
                  ])}
                />
              </Section>
              {page === 'Jurnal' && <Queue {...p} save={save} />}
            </>
          )}
          {page === 'Detail jurnal' && journal && (
            <Section title={'JU-' + journal.source.slice(-8) + ' · Diposting'}>
              <p>
                {journal.date} · {journal.kind} · Pemetaan versi {journal.version}
              </p>
              <p className="break-all">
                {journal.reference} · {journal.source}
              </p>
              {journal.order_id && (
                <Link
                  className="text-primary"
                  to="/penjualan/$id"
                  params={{ id: journal.order_id }}
                >
                  Buka struk
                </Link>
              )}
              <Table
                headers={['Debit', 'Kredit', 'Jumlah']}
                rows={detail.map((r) => [label(r.debit), label(r.credit), rp(r.amount)])}
              />
              {owner &&
                ['book.journal', 'book.adjust'].includes(journal.kind) &&
                !v.actions.some(
                  (a) => a.command.type === 'reverse' && a.command.target === selected,
                ) && (
                  <form
                    className={grid}
                    onSubmit={(e) => {
                      e.preventDefault();
                      save({
                        type: 'reverse',
                        target: selected,
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                      });
                    }}
                  >
                    <input name="date" type="date" className={field} defaultValue={to} required />
                    <input
                      className={field}
                      required
                      name="reason"
                      placeholder="Alasan pembalikan"
                    />
                    <Button>Balik jurnal</Button>
                  </form>
                )}
            </Section>
          )}
          {page === 'Catatan' && (
            <Section title="Catatan atas laporan keuangan">
              {v.actions
                .filter(
                  (a) =>
                    a.command.type === 'note' &&
                    (a.command.date ?? '') >= from &&
                    (a.command.date ?? '') <= to,
                )
                .map((a) => (
                  <Card className="whitespace-pre-wrap p-3" key={a.id}>
                    {a.command.date} · {a.command.reason}
                  </Card>
                ))}
              {post && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save({
                      type: 'note',
                      date: to,
                      reason: value(new FormData(e.currentTarget), 'reason'),
                    });
                  }}
                >
                  <textarea name="reason" required className={field} />
                  <Button>Simpan catatan</Button>
                </form>
              )}
            </Section>
          )}
          {page === 'Umur tagihan' && <Aging v={v} />}
          {page === 'Operasi' && (
            <>
              <Stats
                stats={[
                  ['Penjualan bersih', rp(x.sales)],
                  ['HPP', rp(x.cost)],
                  ['Stok akhir', rp(x.totals.find((a) => a.code === '1104')?.balance ?? 0)],
                  ['Shift', String(v.shifts.length)],
                ]}
              />
              <Section title="Margin per produk">
                <Table
                  headers={['SKU', 'Struk', 'Unit', 'Neto', 'HPP', 'Margin']}
                  rows={v.products.map((r) => [
                    r.sku,
                    <button
                      className="text-primary"
                      onClick={() => {
                        show(r.source);
                      }}
                    >
                      {r.receipt}
                    </button>,
                    r.quantity,
                    rp(r.net),
                    rp(r.cost),
                    rp(Number(r.net) - Number(r.cost)),
                  ])}
                />
              </Section>
              <Section title="Stok akhir">
                <Table
                  headers={['SKU', 'Lokasi', 'Jumlah']}
                  rows={v.stock.map((r) => [r.sku, r.location, r.quantity])}
                />
              </Section>
              <Section title="Shift">
                <Table
                  headers={['Tanggal', 'Shift', 'Status', 'Bruto']}
                  rows={v.shifts.map((r) => [r.date, r.id.slice(-8), r.status, rp(r.amount)])}
                />
              </Section>
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
function Queue({ v, owner, post, save }: Props) {
  return (
    <Section title="Draf dan persetujuan">
      {v.actions.flatMap(({ id, command: c }) => {
        if (c.type !== 'journal' || c.state === 'post') return [];
        const draft =
          c.state === 'draft' &&
          !v.actions.some((a) => a.command.type === 'submit' && a.command.target === id);
        const decision = v.actions.find(
          (a) => a.command.type === 'decision' && a.command.target === id,
        )?.command;
        return [
          <Card className="space-y-2 p-3" key={id}>
            <b>
              {c.date} · {c.reason} ·{' '}
              {decision
                ? decision.approve
                  ? 'Disetujui'
                  : 'Ditolak'
                : draft
                  ? 'Draf'
                  : 'Menunggu'}
            </b>
            <p>{c.lines?.map((l) => l.code + ' ' + l.side + ' ' + rp(l.amount)).join(' · ')}</p>
            <p>{decision?.reason}</p>
            {draft && (post || owner) && (
              <Button
                onClick={() => {
                  save({ type: 'submit', target: id });
                }}
              >
                Ajukan persetujuan
              </Button>
            )}
            {owner && !draft && !decision && (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(
                    e.currentTarget,
                    e.nativeEvent instanceof SubmitEvent ? e.nativeEvent.submitter : null,
                  );
                  save({
                    type: 'decision',
                    target: id,
                    approve: f.get('approve') === 'yes',
                    reason: value(f, 'reason'),
                  });
                }}
              >
                <input
                  required
                  name="reason"
                  className={field + ' max-w-xs'}
                  placeholder="Alasan keputusan"
                />
                <Button name="approve" value="yes">
                  Setujui
                </Button>
                <Button tone="secondary" name="approve" value="no">
                  Tolak
                </Button>
              </form>
            )}
          </Card>,
        ];
      })}
    </Section>
  );
}
function Aging({ v }: { v: View }) {
  const [party, filter] = useState(''),
    [due, date] = useState('');
  return (
    <Section title="Umur piutang dan utang">
      <div className={grid}>
        <input
          className={field}
          placeholder="Nama pihak"
          onChange={(e) => {
            filter(e.target.value);
          }}
        />
        <label>
          Jatuh tempo sampai
          <input
            type="date"
            className={field}
            value={due}
            onChange={(e) => {
              date(e.target.value);
            }}
          />
        </label>
      </div>
      <Table
        headers={['Jenis', 'Nama', 'Dokumen', 'Jatuh tempo', 'Umur', 'Saldo']}
        rows={v.bills
          .filter(
            (r) =>
              r.party.toLowerCase().includes(party.toLowerCase()) && (!due || r.deadline <= due),
          )
          .map((r) => [
            r.side,
            r.party,
            r.reference,
            r.deadline,
            r.late <= 0
              ? 'Belum jatuh tempo'
              : r.late <= 30
                ? '1–30'
                : r.late <= 60
                  ? '31–60'
                  : r.late <= 90
                    ? '61–90'
                    : '>90',
            rp(r.amount),
          ])}
      />
    </Section>
  );
}
