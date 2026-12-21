import { useEffect, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { ChevronRight, MessageCircle, Printer, TriangleAlert, Undo2 } from 'lucide-react';
import { orderDetailSchema, type OrderDetail } from '@pos/contracts';
import { useApp } from '../app/session';
import { Alert, Button, Card } from '../ui/kit';
import { Badge, Table } from '../ui/dialog';

const rupiah = (v: string | number) => 'Rp' + Math.round(Number(v)).toLocaleString('id-ID');
const qty = (v: string) => Number(v).toLocaleString('id-ID');
const when = (value: string, locale: 'id' | 'en') => {
  const d = new Date(
    value.includes('T') ? value : value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'),
  );
  return d.toLocaleString(locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/** Frame "Penjualan · Detail transaksi": item, pembayaran, status dan riwayat. */
export function OrderPage() {
  const params: { id?: string } = useParams({ strict: false });
  const id = params.id;
  const { tr, api, outlet, prefs } = useApp();
  const [order, setOrder] = useState<{ key: string; value: OrderDetail }>();
  const [failed, setFailed] = useState('');
  const key = `${outlet}|${id ?? ''}`;
  useEffect(() => {
    if (!outlet || !id) return;
    let live = true;
    api(`sales/${outlet}/orders/${id}`).then(
      (d) => {
        if (live) setOrder({ key, value: orderDetailSchema.parse(d) });
      },
      (err: unknown) => {
        if (live)
          setFailed(err instanceof Error ? err.message : tr('Gagal memuat.', 'Failed to load.'));
      },
    );
    return () => {
      live = false;
    };
    // Dimuat ulang per outlet dan transaksi; api berubah tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const o = order?.key === key ? order.value : undefined;
  if (!o)
    return failed ? (
      <Alert text={failed} />
    ) : (
      <p className="py-10 text-center text-sm text-[var(--pos-text-secondary)]">
        {tr('Memuat transaksi…', 'Loading transaction…')}
      </p>
    );
  const refunded = o.refunds.reduce((n, f) => n + Number(f.amount), 0);
  const state = refunded
    ? refunded >= Number(o.total)
      ? { tone: 'danger' as const, label: tr('Direfund penuh', 'Fully refunded') }
      : { tone: 'warning' as const, label: tr('Direfund sebagian', 'Partly refunded') }
    : { tone: 'success' as const, label: tr('Selesai', 'Completed') };
  const kv = (k: string, v: string, strong?: boolean, color?: string) => (
    <div className="flex items-center justify-between gap-3">
      <span
        className={
          strong ? 'text-base font-bold' : 'text-sm font-medium text-[var(--pos-text-secondary)]'
        }
      >
        {k}
      </span>
      <span
        className={strong ? 'text-xl font-extrabold' : 'text-sm font-semibold'}
        style={color ? { color } : undefined}
      >
        {v}
      </span>
    </div>
  );
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--pos-text-muted)]">
            {tr('Penjualan', 'Sales')} <ChevronRight size={12} />
            <Link to="/penjualan" className="hover:underline">
              {tr('Transaksi', 'Transactions')}
            </Link>
            <ChevronRight size={12} />
            <span className="text-[var(--pos-text-secondary)]">{o.receipt}</span>
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] font-bold">{o.receipt}</h1>
            <Badge tone={state.tone} label={state.label} />
          </div>
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {when(o.occurredAt, prefs.locale)} WIB · {tr('Kasir', 'Cashier')} {o.cashier} ·{' '}
            {o.register}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            tone="secondary"
            icon={MessageCircle}
            disabled
            title={tr('Segera hadir', 'Coming soon')}
          >
            {tr('Kirim WhatsApp', 'Send WhatsApp')}
          </Button>
          <Button
            tone="secondary"
            icon={Printer}
            disabled
            title={tr('Segera hadir', 'Coming soon')}
          >
            {tr('Cetak ulang', 'Reprint')}
          </Button>
          <Button
            tone="danger"
            icon={Undo2}
            disabled
            title={tr('Refund dilakukan dari aplikasi kasir', 'Refunds are made from the register')}
          >
            Refund
          </Button>
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <h2 className="text-base font-bold">
                {tr('Item', 'Items')} ({o.lines.length})
              </h2>
              <span className="text-[13px] font-medium text-[var(--pos-text-secondary)]">
                {tr('Pelanggan: Umum', 'Customer: Walk-in')}
              </span>
            </div>
            <Table
              head={[
                { label: tr('Produk', 'Product') },
                { label: 'Qty', align: 'end' },
                { label: tr('Direfund', 'Refunded'), align: 'end' },
                { label: tr('Harga', 'Price'), align: 'end' },
                { label: 'Subtotal', align: 'end' },
              ]}
            >
              {o.lines.map((l) => (
                <tr key={l.id}>
                  <td className="font-semibold">{l.name}</td>
                  <td className="text-right font-medium">
                    {qty(l.quantity)} {l.unit}
                  </td>
                  <td
                    className="text-right font-semibold"
                    style={Number(l.refunded) ? { color: 'var(--pos-status-warning)' } : undefined}
                  >
                    {Number(l.refunded) ? qty(l.refunded) : '—'}
                  </td>
                  <td className="text-right font-medium">{rupiah(l.price)}</td>
                  <td className="text-right font-bold">{rupiah(l.total)}</td>
                </tr>
              ))}
            </Table>
            <div className="grid gap-2 p-5">
              {kv('Subtotal', rupiah(o.subtotal))}
              {kv(
                tr('Diskon', 'Discount'),
                Number(o.discount) ? `−${rupiah(o.discount)}` : rupiah(0),
                false,
                Number(o.discount) ? 'var(--pos-status-success)' : undefined,
              )}
              {kv(tr('Layanan', 'Service'), rupiah(o.service))}
              {kv(tr('Pajak', 'Tax'), rupiah(o.tax))}
              <div className="border-t border-[var(--pos-border-default)] pt-2">
                {kv('Total', rupiah(o.total), true)}
              </div>
              {refunded > 0 &&
                kv(
                  tr('Direfund', 'Refunded'),
                  `−${rupiah(refunded)}`,
                  false,
                  'var(--pos-status-danger)',
                )}
              {refunded > 0 &&
                kv(tr('Total bersih', 'Net total'), rupiah(Number(o.total) - refunded))}
            </div>
          </Card>
          <Card className="grid gap-3 p-5">
            <h2 className="text-base font-bold">
              {tr('Pembayaran (1 metode)', 'Payments (1 method)')}
            </h2>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">{tr('Tunai', 'Cash')}</span>
              <span className="text-[var(--pos-text-secondary)]">
                {tr('Diterima', 'Received')} {rupiah(o.tendered)} · {tr('kembalian', 'change')}{' '}
                {rupiah(o.change)}
              </span>
              <Badge tone="success" label={tr('Lunas', 'Paid')} />
            </div>
          </Card>
        </div>
        <div className="grid content-start gap-5">
          <Card className="grid justify-items-start gap-3 p-5">
            <h2 className="text-base font-bold">Status</h2>
            <Badge tone={state.tone} label={state.label} />
            {o.flags.map((f) => (
              <Badge
                key={f}
                tone="warning"
                icon={TriangleAlert}
                label={
                  f === 'credit_limit'
                    ? tr('Kasbon melebihi limit', 'Credit limit exceeded')
                    : f === 'stock_short'
                      ? tr('Stok kurang', 'Stock short')
                      : f === 'cashier_review'
                        ? tr('Cek kasir', 'Cashier review')
                        : tr('Cek harga', 'Price review')
                }
              />
            ))}
          </Card>
          <Card className="grid gap-3 p-5">
            <h2 className="text-base font-bold">{tr('Riwayat', 'Timeline')}</h2>
            <ol className="grid gap-3 text-sm">
              <li className="grid gap-0.5">
                <span className="font-semibold">
                  {tr('Terjual', 'Sold')} · {rupiah(o.total)}
                </span>
                <span className="text-xs text-[var(--pos-text-muted)]">
                  {when(o.occurredAt, prefs.locale)}
                </span>
              </li>
              {o.refunds.map((f) => (
                <li key={f.id} className="grid gap-0.5">
                  <span className="font-semibold text-[var(--pos-status-danger)]">
                    Refund −{rupiah(f.amount)}
                  </span>
                  <span className="text-xs text-[var(--pos-text-muted)]">
                    {when(f.created, prefs.locale)} · {f.reason}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
