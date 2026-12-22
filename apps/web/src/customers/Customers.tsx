import { Deposit } from './Deposit';
import { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Search } from 'lucide-react';
import { PageTitle } from '../app/pages';
import { type App, useApp } from '../app/session';
import { Button, Card, Field, cx } from '../ui/kit';
import { Badge, Modal, Confirm } from '../ui/dialog';
import { customers, matches, rp, totals, type Customer } from './model';

const muted = 'text-[13px] text-[var(--pos-text-secondary)]';
const danger = 'text-[var(--pos-status-danger)]';
const row =
  'grid grid-cols-[1fr_auto] items-center gap-2 px-4 py-3 text-left text-sm md:grid-cols-[2fr_1fr_1fr_1fr_1fr] md:gap-4';
const border = 'border-t border-[var(--pos-border-default)]';
export function CustomersPage() {
  const { session, api, outlet } = useApp();
  const permissions = session?.active?.permissions ?? [];
  const canCreate = permissions.includes('payments.receive');
  const canChange = permissions.includes('customers.limit');
  if (!canCreate && !canChange) return <p>Akses pelanggan tidak tersedia.</p>;
  if (!outlet) return <p>Pilih outlet terlebih dahulu.</p>;
  return (
    <Directory
      owner={!!session?.active?.is_owner}
      key={outlet}
      api={api}
      outlet={outlet}
      canCreate={canCreate}
      canChange={canChange}
    />
  );
}

export function Directory({
  owner = false,
  api,
  outlet,
  canCreate,
  canChange,
}: {
  owner?: boolean;
  api: App['api'];
  outlet: string;
  canCreate: boolean;
  canChange: boolean;
}) {
  const path = 'customers/' + outlet;
  const [data, setData] = useState<Customer[]>();
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [refresh, reload] = useState(0);
  const [query, search] = useState('');
  const [filters, setFilters] = useState(false);
  const [kind, setKind] = useState('');
  const [balance, setBalance] = useState(false);
  const [late, setLate] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [size, show] = useState(6);
  const [selected, select] = useState('');
  const [modal, open] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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
      void api(path + '?q=')
        .then((value) => {
          if (live) {
            setData(customers.parse(value));
            setFailed(false);
          }
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    return () => {
      live = false;
    };
    // api berubah tiap render. Outlet menentukan kunci direktori.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, refresh, online]);
  function dismiss() {
    if (!busy) {
      open('');
      setError('');
    }
  }
  async function submit(
    body:
      | { type: 'limit'; id: string; amount: string }
      | { type: 'archive'; id: string }
      | { type: 'create'; id: string; name: string; phone: string },
  ) {
    setError('');
    setBusy(true);
    setNotice('');
    try {
      await api(path, body);
      if (body.type === 'archive') select('');
      if (body.type === 'create') {
        search('');
        setLate(false);
        setBalance(false);
        setDuplicate(false);
        setKind('');
      }
      open('');
      setNotice(
        body.type === 'archive'
          ? 'Profil pelanggan dianonimkan.'
          : body.type === 'limit'
            ? 'Limit tersimpan.'
            : 'Pelanggan ditambahkan.',
      );
      setData(undefined);
      reload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }
  if (!online)
    return (
      <Card className="p-5">
        <h1>Pelanggan · Offline</h1>Hubungkan perangkat untuk memuat pelanggan.
      </Card>
    );
  if (failed)
    return (
      <Card className="grid gap-3 p-5">
        Pelanggan gagal dimuat.
        <Button
          onClick={() => {
            setFailed(false);
            reload((n) => n + 1);
          }}
        >
          Coba lagi
        </Button>
      </Card>
    );
  if (!data) return <p role="status">Memuat pelanggan…</p>;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const rows = data.map((c) => totals(c, today));
  const current = rows.find((c) => c.id === selected);
  const visible = rows.filter(
    (c) =>
      matches(c, query) &&
      (!kind || c.invoices.some((b) => b.kind === kind)) &&
      (!late || c.late > 0n) &&
      (!balance || BigInt(c.balance) > 0n) &&
      (!duplicate || c.duplicate),
  );
  const metrics = current ? [current] : rows;
  const sum = (key: 'balance' | 'late' | 'kasbon' | 'tempo') =>
    metrics.reduce((n, c) => n + BigInt(c[key]), 0n);
  const groups = new Set(rows.filter((c) => c.duplicate).map((c) => c.phone));
  const stats = (
    <div className={cx('grid gap-3 md:grid-cols-4', current ? 'grid-cols-2' : 'max-md:hidden')}>
      {(['tempo', 'kasbon', 'late'] as const).map((key, i) => (
        <Card key={key} className="grid gap-1 p-4">
          <p className={muted}>{['Piutang tempo', 'Kasbon', 'Lewat jatuh tempo'][i]}</p>
          <b className={cx('text-lg', key === 'late' && danger)}>{rp(sum(key))}</b>
          {!current && <p className={muted}>{rows.filter((c) => c[key] > 0n).length} pelanggan</p>}
        </Card>
      ))}
      <Card className="grid gap-1 p-4">
        <p className={muted}>{current ? 'Saldo piutang' : 'Kemungkinan duplikat'}</p>
        <b className="text-lg">{current ? rp(current.balance) : String(groups.size) + ' grup'}</b>
        <p className={muted}>{current ? 'Outlet ini' : 'No. HP sama'}</p>
      </Card>
    </div>
  );
  const feedback = (
    <>
      {notice && <p role="status">{notice}</p>}
      {error && !modal && (
        <p className={danger} role="alert">
          {error}
        </p>
      )}
    </>
  );
  if (current)
    return (
      <>
        <Button
          tone="ghost"
          icon={ArrowLeft}
          disabled={busy}
          onClick={() => {
            select('');
            setError('');
            setNotice('');
          }}
        >
          Pelanggan
        </Button>
        <PageTitle
          title={current.name}
          sub={current.phone ?? 'Tanpa no. HP'}
          actions={
            <>
              <Button
                tone="ghost"
                disabled={!owner || !canChange || !!BigInt(current.balance) || busy}
                onClick={() => {
                  open('archive');
                }}
              >
                Hapus pelanggan
              </Button>
              {owner && (
                <Button
                  tone="secondary"
                  onClick={() => {
                    void api('audit/profile/' + current.id)
                      .then((file) => {
                        if (!(file instanceof Blob)) throw Error();
                        const link = document.createElement('a');
                        link.href = URL.createObjectURL(file);
                        link.download = 'pelanggan.json';
                        link.click();
                        setTimeout(() => {
                          URL.revokeObjectURL(link.href);
                        }, 3000);
                      })
                      .catch(() => {
                        setError('Ekspor profil gagal.');
                      });
                  }}
                >
                  Ekspor profil
                </Button>
              )}
            </>
          }
        />
        <div className="grid gap-5">
          {feedback}
          {stats}
          <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
            <div className="grid gap-5">
              <Card className="grid gap-3 p-5">
                <h2 className="font-bold">Faktur terbuka</h2>
                {!current.invoices.length && <p>Tidak ada faktur terbuka.</p>}
                {current.invoices.map((i) => (
                  <div
                    key={i.order}
                    className={cx(border, 'grid grid-cols-2 gap-2 pt-3 text-sm md:grid-cols-4')}
                  >
                    <b>{i.receipt}</b>
                    <span className="capitalize">{i.kind}</span>
                    <span className={i.dueDate && i.dueDate < today ? danger : muted}>
                      Jatuh tempo{' '}
                      <span className="whitespace-nowrap">
                        {i.dueDate
                          ? new Date(i.dueDate).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              timeZone: 'Asia/Jakarta',
                            })
                          : '—'}
                      </span>
                    </span>
                    <b className="text-right">{rp(i.remaining)}</b>
                  </div>
                ))}
              </Card>
              {owner && (
                <Deposit
                  key={current.id + String(refresh)}
                  api={api}
                  customer={current}
                  outlet={outlet}
                  refresh={() => {
                    reload((n) => n + 1);
                    setNotice('Deposit diperbarui.');
                  }}
                />
              )}
            </div>
            <Card className="grid gap-4 p-5">
              <h2 className="font-bold">Limit &amp; aturan</h2>
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit({
                    type: 'limit',
                    id: current.id,
                    amount: field(new FormData(e.currentTarget), 'amount'),
                  });
                }}
              >
                <Field
                  label="Limit kasbon"
                  name="amount"
                  required
                  disabled={!canChange}
                  defaultValue={current.limit}
                  pattern="0|[1-9][0-9]{0,14}"
                  inputMode="numeric"
                />
                <Field label="Termin tempo" disabled value="Segera hadir" />
                <Button busy={busy} disabled={!canChange}>
                  Simpan limit
                </Button>
              </form>
              {!!BigInt(current.balance) && (
                <p className={muted}>
                  Hapus pelanggan dinonaktifkan. Masih ada saldo {rp(current.balance)}.
                </p>
              )}
            </Card>
          </div>
        </div>
        <Confirm
          open={modal === 'archive'}
          title="Hapus pelanggan?"
          action="Anonimkan"
          danger
          busy={busy}
          body={
            error ||
            current.name +
              ' · Nama dan nomor HP dihapus permanen. Riwayat transaksi tetap tersimpan.'
          }
          onCancel={dismiss}
          onConfirm={() => {
            void submit({ type: 'archive', id: current.id });
          }}
        />
      </>
    );
  const add = (
    <Button
      icon={Plus}
      disabled={!canCreate}
      onClick={() => {
        open('create');
      }}
    >
      Tambah pelanggan
    </Button>
  );
  const chip =
    'rounded-full border border-[var(--pos-border-default)] px-3 py-2 text-[13px] aria-pressed:bg-[var(--pos-action-secondary)] aria-pressed:text-primary';
  return (
    <>
      <PageTitle
        title="Pelanggan"
        sub={
          String(rows.length) +
          ' pelanggan · piutang ' +
          rp(sum('balance')) +
          ' · lewat jatuh tempo ' +
          rp(sum('late'))
        }
        actions={
          <div className="hidden gap-2 md:flex">
            <Button tone="secondary" disabled>
              Impor
            </Button>
            {add}
          </div>
        }
      />
      <div className="grid gap-5">
        {feedback}
        {stats}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-1 items-center gap-2 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] px-3">
            <Search size={16} />
            <input
              aria-label="Cari nama atau no. HP"
              className="h-10 min-w-0 flex-1 text-sm"
              placeholder="Cari nama atau no. HP"
              value={query}
              onChange={(e) => {
                search(e.target.value);
              }}
            />
          </label>
          <Button
            className="md:hidden"
            tone="secondary"
            onClick={() => {
              setFilters(!filters);
            }}
          >
            Filter
          </Button>
          <div className={cx('flex flex-wrap gap-2', !filters && 'max-md:hidden')}>
            <button
              className={chip}
              aria-pressed={balance}
              onClick={() => {
                setBalance(!balance);
              }}
            >
              Punya saldo
            </button>
            <button
              className={chip}
              aria-pressed={late}
              onClick={() => {
                setLate(!late);
              }}
            >
              Lewat jatuh tempo
            </button>
            <select
              className={chip}
              aria-label="Jenis"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
              }}
            >
              <option value="">Jenis: Semua</option>
              <option value="tempo">Tempo</option>
              <option value="kasbon">Kasbon</option>
            </select>
            <button
              className={chip}
              aria-pressed={duplicate}
              onClick={() => {
                setDuplicate(!duplicate);
              }}
            >
              Duplikat
            </button>
          </div>
        </div>
        <Card>
          <div className={cx(row, muted, 'max-md:hidden')}>
            <span>Pelanggan</span>
            <span>Limit kasbon</span>
            <span>Saldo piutang</span>
            <span>Lewat jatuh tempo</span>
            <span>Kunjungan terakhir</span>
          </div>
          {visible.slice(0, size).map((c) => (
            <button
              key={c.id}
              className={cx(row, border, 'w-full cursor-pointer hover:bg-[var(--pos-bg-subtle)]')}
              onClick={() => {
                select(c.id);
                setNotice('');
              }}
            >
              <span className="grid min-w-0 justify-items-start gap-1">
                <b className="break-all">{c.name}</b>
                <span className={muted}>
                  {c.phone?.replace(/^62/, '0') ?? '—'}
                  {c.invoices.length
                    ? ' · ' + [...new Set(c.invoices.map((i) => i.kind))].join(', ')
                    : ''}
                </span>
                <span className={cx(muted, 'md:hidden')}>
                  Limit {rp(c.limit)} {c.late > 0n && ' · lewat JT ' + rp(c.late)}
                </span>
                {c.duplicate && <Badge tone="warning" label="Kemungkinan duplikat" />}
              </span>
              <span className="max-md:hidden">{rp(c.limit)}</span>
              <b>{rp(c.balance)}</b>
              <span className={cx('max-md:hidden', c.late > 0n && danger)}>
                {c.late > 0n ? rp(c.late) : '—'}
              </span>
              <span className={cx(muted, 'max-md:hidden')}>Segera hadir</span>
            </button>
          ))}
          {!visible.length ? (
            <p className="p-5">
              {rows.length ? 'Tidak ada pelanggan yang cocok.' : 'Belum ada pelanggan.'}
            </p>
          ) : (
            <div className={cx(border, muted, 'flex items-center justify-between p-4')}>
              <span>
                Menampilkan {Math.min(size, visible.length)} dari {visible.length}
              </span>
              {visible.length > size && (
                <Button
                  tone="secondary"
                  onClick={() => {
                    show(size + 6);
                  }}
                >
                  Muat lebih banyak
                </Button>
              )}
            </div>
          )}
        </Card>
        <div className="grid gap-2 md:hidden">
          {add}
          <Button
            tone="secondary"
            onClick={() => {
              setDuplicate(!duplicate);
              setFilters(true);
            }}
          >
            Tinjau duplikat
          </Button>
        </div>
      </div>
      <Modal open={modal === 'create'} title="Tambah pelanggan" onClose={dismiss}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void submit({
              type: 'create',
              id: crypto.randomUUID(),
              name: field(f, 'name').trim(),
              phone: field(f, 'phone').trim(),
            });
          }}
        >
          <Field label="Nama" name="name" required maxLength={120} />
          <Field label="No. HP" name="phone" type="tel" maxLength={30} placeholder="0812…" />
          {error && (
            <p role="alert" className={danger}>
              {error}
            </p>
          )}
          <Button busy={busy}>Simpan</Button>
        </form>
      </Modal>
    </>
  );
}
function field(f: FormData, key: string) {
  const value = f.get(key);
  return typeof value === 'string' ? value : '';
}
