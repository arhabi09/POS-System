import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/session';
import { Button } from '../ui/kit';
import { evidence, type Api } from '../cash/model';
import { correctionNotice, dataSchema, type Data, type Props } from './model';
import { Receiving } from './Receiving';
import { Suppliers, Detail, Comparison, Restock } from './Suppliers';
import { Debts, Returns } from './Settlement';
import { muted } from './Shared';
const tabs = [
  'Penerimaan barang',
  'Pemasok',
  'Utang usaha',
  'Retur pembelian',
  'Bandingkan harga',
  'Saran restock',
  'Detail pemasok',
];
export function PurchasesPage() {
  const { api, session, outlet } = useApp();
  const a = session?.active;
  if (
    !outlet ||
    !a ||
    !a.permissions.includes('products.view_cost') ||
    !a.permissions.includes('suppliers.read')
  )
    return <p>Akses pembelian tidak tersedia.</p>;
  return (
    <Purchases
      key={outlet}
      api={api}
      outlet={outlet}
      owner={a.is_owner}
      permissions={a.permissions}
    />
  );
}
export function Purchases({
  api,
  outlet,
  owner,
  permissions,
}: {
  api: Api;
  outlet: string;
  owner: boolean;
  permissions: string[];
}) {
  const path = 'purchasing/' + outlet;
  const [page, setPage] = useState(0),
    [data, set] = useState<Data>(),
    [revision, reload] = useState(0);
  const [supplier, choose] = useState(''),
    [error, fail] = useState(''),
    [notice, notify] = useState(''),
    [busy, lock] = useState(false);
  const retry = useRef<{ key: string; payload: Record<string, unknown> } | null>(null);
  const pending = useRef(false);
  const can = (p: string) => permissions.includes(p);
  useEffect(() => {
    let live = true;
    void api(path)
      .then((result) => {
        if (!live) return;
        const next = dataSchema.parse(result);
        set(next);
        choose((id) =>
          next.suppliers.some((x) => x.supplier === id)
            ? id
            : (next.suppliers.find((s) => s.active)?.supplier ?? next.suppliers[0]?.supplier ?? ''),
        );
      })
      .catch(() => {
        if (live)
          fail(
            navigator.onLine
              ? 'Data pembelian gagal dimuat.'
              : 'Offline. Sambungkan internet untuk membuka pembelian.',
          );
      });
    return () => {
      live = false;
    };
    // The session recreates api on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, path]);
  function go(next: number) {
    setPage(next);
    notify('');
    fail('');
  }
  async function submit(body: Record<string, unknown>, files?: FormData) {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    fail('');
    notify('');
    try {
      if (!navigator.onLine) throw Error('Offline. Pembelian memerlukan koneksi.');
      const attachments = ['invoiceFile', 'deliveryFile', 'proof'].flatMap((k) => {
        const f = files?.get(k);
        return f instanceof File && f.size ? [{ k, f }] : [];
      });
      const key = JSON.stringify([
        body,
        attachments.map(({ k, f }) => [k, f.name, f.size, f.lastModified]),
      ]);
      if (retry.current?.key !== key) {
        const payload: Record<string, unknown> = { ...body, id: crypto.randomUUID() };
        for (const { k, f } of attachments) payload[k] = await evidence(api, f, 'purchasing');
        retry.current = { key, payload };
      }
      const result = await api(path, retry.current.payload);
      retry.current = null;
      if (body.type === 'supplier') {
        choose(String(body.supplier));
        setPage(1);
      }
      notify(
        body.type === 'draft'
          ? 'Draf tersimpan. Tidak ada pesanan yang dikirim.'
          : 'Berhasil disimpan.' + correctionNotice(result),
      );
      set(undefined);
      reload((n) => n + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Periksa dokumen lalu coba lagi.');
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  const p = data
    ? ({
        data,
        api,
        path,
        owner,
        can,
        supplier,
        choose,
        go,
        busy,
      } satisfies Omit<Props, 'save'>)
    : null;
  const Screen = [Receiving, Suppliers, Debts, Returns, Comparison, Restock, Detail][page];
  return (
    <fieldset className="min-w-0 space-y-4 text-sm" disabled={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={muted}>Pembelian / {tabs[page]}</p>
          <h1 className="mt-1 text-2xl font-bold">
            {page === 6 ? data?.suppliers.find((x) => x.supplier === supplier)?.name : tabs[page]}
          </h1>
        </div>
        {page !== 0 && can('purchasing.create') && (
          <Button
            onClick={() => {
              go(0);
            }}
          >
            + Penerimaan barang
          </Button>
        )}
      </div>
      <nav className="flex gap-1 overflow-auto border-b border-[var(--pos-border-default)]">
        {tabs.slice(0, 6).map((label, i) => (
          <button
            type="button"
            key={label}
            onClick={() => {
              go(i);
            }}
            className={
              'shrink-0 border-b-2 px-3 py-3 font-semibold ' +
              ((page === 6 ? 1 : page) === i
                ? 'border-current text-primary'
                : 'border-transparent ' + muted)
            }
          >
            {label}
          </button>
        ))}
      </nav>
      {busy && <p role="status">Menyimpan…</p>}
      {notice && (
        <p role="status" className="font-semibold text-primary">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-lg border p-3">
          {error}
          <Button
            tone="secondary"
            onClick={() => {
              fail('');
              reload((n) => n + 1);
            }}
          >
            Muat ulang
          </Button>
        </div>
      )}
      {!p && !error && (
        <div className="animate-pulse rounded-xl bg-[var(--pos-bg-subtle)] p-10">
          Memuat pembelian…
        </div>
      )}
      {p &&
        Screen &&
        (p.data.suppliers.length || page === 1 ? (
          <Screen
            key={revision}
            {...p}
            save={(body, files) => {
              void submit(body, files);
            }}
          />
        ) : (
          <div className="space-y-4 py-8 text-center">
            <p>Belum ada pemasok.</p>
            {can('purchasing.create') && (
              <Button
                onClick={() => {
                  go(1);
                }}
              >
                Tambah pemasok
              </Button>
            )}
          </div>
        ))}
    </fieldset>
  );
}
