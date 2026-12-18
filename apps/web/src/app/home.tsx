import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { Receipt } from 'lucide-react';
import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  HandCoins,
  Hourglass,
  PackagePlus,
  PackageX,
  RefreshCw,
  TabletSmartphone,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import { devicesSchema, inventorySchema, salesDaySchema, type SalesDay } from '@pos/contracts';
import type { z } from 'zod';
import { Card, cx } from '../ui/kit';
import { Live } from './Shell';
import { useApp } from './session';
import {
  untilHour,
  HOURS,
  axis,
  delta,
  hourly,
  netSales,
  niceMax,
  percent,
  staleDevices,
} from '../home/metrics';

/** Sapaan menurut jam WIB, seperti "Selamat siang, Sari". */
export function greeting(hour: number, tr: (id: string, en: string) => string) {
  if (hour < 11) return tr('Selamat pagi', 'Good morning');
  if (hour < 15) return tr('Selamat siang', 'Good afternoon');
  if (hour < 19) return tr('Selamat sore', 'Good evening');
  return tr('Selamat malam', 'Good evening');
}
const rupiah = (v: number) => 'Rp' + Math.round(v).toLocaleString('id-ID');
const isoDay = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    new Date(Date.now() + offset * 86400000),
  );
type Devices = z.infer<typeof devicesSchema>;
type Day = Pick<SalesDay, 'orders' | 'shifts' | 'summary'>;
/** Data Beranda untuk satu outlet; tiap sumber bisa gagal sendiri tanpa menyembunyikan yang lain. */
type Data = {
  outlet: string;
  sales: { today: Day; yesterday: Day } | undefined;
  stock: { low: number; out: number } | undefined;
  devices: Devices;
};

/** Frame "Beranda — Desktop/Mobile": KPI, peringatan, tren per jam dan metode bayar. */
export function Home() {
  const { session, tr, outlet, prefs, api } = useApp();
  const active = session?.active;
  const [data, setData] = useState<Data>();
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState<number>();
  const [tick, setTick] = useState(0);
  const canSales = !!active && (active.is_owner || active.permissions.includes('products.update'));
  const canStock = !!active && (active.is_owner || active.permissions.includes('inventory.read'));
  const canProfit = !!active && (active.is_owner || active.permissions.includes('reports.profit'));
  useEffect(() => {
    if (!outlet) return;
    let live = true;
    const sales = canSales
      ? Promise.all([
          api(`sales/${outlet}?date=${isoDay(0)}`).then((d) => salesDaySchema.parse(d)),
          api(`sales/${outlet}?date=${isoDay(-1)}`).then((d) => salesDaySchema.parse(d)),
        ])
      : Promise.reject(new Error('no access'));
    const stock = canStock
      ? api(`inventory/${outlet}`).then((d) => inventorySchema.parse(d))
      : Promise.reject(new Error('no access'));
    const devices = canSales
      ? api(`sales/${outlet}/devices`).then((d) => devicesSchema.parse(d))
      : Promise.resolve([]);
    void Promise.allSettled([sales, stock, devices]).then(([s1, s2, s3]) => {
      if (!live) return;
      const items = s2.status === 'fulfilled' ? s2.value.items : undefined;
      setData({
        outlet,
        sales:
          s1.status === 'fulfilled' ? { today: s1.value[0], yesterday: s1.value[1] } : undefined,
        stock: items && {
          low: items.filter((i) => i.store.low || Number(i.store.available) <= 0).length,
          out: items.filter((i) => Number(i.store.available) <= 0).length,
        },
        devices: s3.status === 'fulfilled' ? s3.value : [],
      });
      setFailed(canSales && s1.status === 'rejected');
      setAt(Date.now());
    });
    return () => {
      live = false;
    };
    // Muat ulang saat outlet berganti atau tombol segarkan; api berubah tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet, tick, canSales, canStock]);
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  const outletName = active?.outletNames[active.outlets.indexOf(outlet)] ?? '';
  const date = new Date().toLocaleDateString(prefs.locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const first = session?.profile.full_name.split(/\s+/)[0] ?? '';
  const fresh = at
    ? tr(
        `Diperbarui ${new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}`,
        `Updated ${new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`,
      )
    : '';
  const refresh = () => {
    setTick(tick + 1);
  };
  const header = (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        <h1 className="text-[28px] font-bold tracking-tight">
          {greeting(hour, tr)}, {first}
        </h1>
        <p className="text-sm text-[var(--pos-text-secondary)]">
          {tr('Ringkasan', 'Summary of')} {active?.name} · {outletName} · {date}
        </p>
      </div>
      <button
        type="button"
        onClick={refresh}
        className="inline-flex h-10 items-center gap-2 rounded-[var(--pos-radius-md)] bg-[var(--pos-action-secondary)] px-4 text-sm font-semibold text-[var(--pos-action-primary)]"
      >
        <RefreshCw size={16} />
        {tr('Segarkan', 'Refresh')}
      </button>
    </div>
  );
  // Data outlet sebelumnya tidak ditampilkan di bawah nama outlet baru.
  const current = data?.outlet === outlet ? data : undefined;
  if (!current)
    return (
      <>
        {header}
        <Card className="grid place-items-center gap-3 p-16 text-sm text-[var(--pos-text-secondary)]">
          <RefreshCw size={22} className="animate-spin text-[var(--pos-action-primary)]" />
          {tr('Memuat data terbaru…', 'Loading the latest data…')}
        </Card>
      </>
    );
  const today = current.sales?.today;
  const yesterday = current.sales?.yesterday;
  const net = today ? netSales(today) : 0;
  // Pembanding adil: kemarin sampai jam yang sama dengan sekarang.
  const sameTime = yesterday ? untilHour(yesterday, hour) : { count: 0, total: 0 };
  const refundsY = yesterday ? netSales({ orders: [], shifts: yesterday.shifts }) : 0;
  const netY = sameTime.total + refundsY;
  // Laba kotor dari ringkasan server: pendapatan tanpa layanan/pajak dikurangi HPP, setelah refund.
  const profitOf = (d: Day | undefined) =>
    d?.summary.revenue != null && d.summary.cost != null
      ? Number(d.summary.revenue) - Number(d.summary.cost)
      : undefined;
  const profit = profitOf(today);
  const profitY = profitOf(yesterday);
  const revenue = Number(today?.summary.revenue ?? 0);
  const margin = profit !== undefined && revenue > 0 ? (profit / revenue) * 100 : undefined;
  const top = today?.summary.products ?? [];
  const count = today?.orders.length ?? 0;
  const countY = sameTime.count;
  const avg = count ? net / count : 0;
  const avgY = countY ? netY / countY : 0;
  // Usaha baru: belum ada transaksi kemarin maupun hari ini dan belum ada perangkat.
  if (today && canSales && !count && !yesterday?.orders.length && !current.devices.length)
    return (
      <>
        {header}
        <Empty />
      </>
    );
  const stale = staleDevices(current.devices);
  return (
    <>
      {header}
      {stale.length > 0 && (
        <div className="mb-6 flex items-center gap-3 rounded-[var(--pos-radius-md)] border border-[var(--pos-status-warning)] bg-[var(--pos-status-warning-soft)] px-3.5 py-3">
          <TabletSmartphone size={18} className="shrink-0 text-[var(--pos-status-warning)]" />
          <div className="grid flex-1 gap-0.5">
            <span className="text-sm font-semibold">
              {tr(
                `${String(stale.length)} perangkat belum sinkron`,
                `${String(stale.length)} devices not synced`,
              )}
            </span>
            <span className="text-[13px] text-[var(--pos-text-secondary)]">
              {stale.map((d) => d.register).join(', ')} ·{' '}
              {tr(
                'Angka di bawah bisa bertambah setelah perangkat terhubung.',
                'Figures may grow once they reconnect.',
              )}
            </span>
          </div>
          <Link
            to="/penjualan"
            className="text-[13px] font-semibold text-[var(--pos-status-warning)]"
          >
            {tr('Lihat perangkat', 'View devices')}
          </Link>
        </div>
      )}
      <div className="grid gap-4">
        {canSales && failed && (
          <Card className="p-6">
            <Failed onRetry={refresh} />
          </Card>
        )}
        {canSales && !failed && (
          <div className="grid gap-4 md:grid-cols-3">
            <Kpi
              label={tr('Penjualan Bersih', 'Net Sales')}
              value={rupiah(net)}
              change={delta(net, netY)}
              fresh={fresh}
              live
            />
            {canProfit && (
              <Kpi
                label={tr('Laba Kotor', 'Gross Profit')}
                value={profit === undefined ? '—' : rupiah(profit)}
                change={
                  profit !== undefined && profitY !== undefined ? delta(profit, profitY) : undefined
                }
                fresh={fresh}
                provisional
              />
            )}
            {canProfit && <Kpi label={tr('Laba Bersih', 'Net Profit')} soon />}
            <Kpi
              label={tr('Jumlah Transaksi', 'Transactions')}
              value={String(count)}
              absolute={count - countY}
              fresh={fresh}
              live
            />
            <Kpi
              label={tr('Rata-rata per Transaksi', 'Average Ticket')}
              value={rupiah(avg)}
              change={delta(avg, avgY)}
              fresh={fresh}
              live
            />
            {canProfit && (
              <Kpi
                label="Gross Margin"
                value={margin === undefined ? '—' : `${margin.toFixed(1).replace('.', ',')}%`}
                fresh={fresh}
                provisional
              />
            )}
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          {canStock && (
            <Alert
              to="/persediaan"
              icon={PackageX}
              tone="warning"
              title={tr('Stok Menipis', 'Low Stock')}
              value={
                current.stock
                  ? tr(
                      `${String(current.stock.low)} produk`,
                      `${String(current.stock.low)} products`,
                    )
                  : '—'
              }
              sub={
                current.stock
                  ? tr(
                      `${String(current.stock.out)} sudah habis di Toko`,
                      `${String(current.stock.out)} out of stock in store`,
                    )
                  : tr('Stok gagal dimuat', 'Stock failed to load')
              }
              fresh={fresh}
            />
          )}
          {canProfit && (
            <Alert icon={HandCoins} tone="info" title={tr('Piutang', 'Receivables')} soon />
          )}
          {canProfit && (
            <Alert
              icon={CalendarClock}
              tone="danger"
              title={tr('Utang Jatuh Tempo', 'Payables Due')}
              soon
            />
          )}
        </div>
        {canSales && !failed && (
          <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
            <Card className="grid gap-4 p-6">
              <div className="flex flex-wrap justify-between gap-3">
                <div className="grid gap-1">
                  <h2 className="text-base font-semibold">
                    {tr('Tren penjualan per jam', 'Hourly sales trend')}
                  </h2>
                  <p className="text-[13px] text-[var(--pos-text-muted)]">
                    {tr('Hari ini vs kemarin', 'Today vs yesterday')}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-medium text-[var(--pos-text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-[3px] w-4 rounded bg-[var(--pos-chart-1)]" />
                    {tr('Hari ini', 'Today')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-4 border-t-2 border-dashed border-[var(--pos-border-strong)]" />
                    {tr('Kemarin', 'Yesterday')}
                  </span>
                </div>
              </div>
              <Trend today={hourly(today)} yesterday={hourly(yesterday)} />
            </Card>
            <Payments count={count} total={net} />
          </div>
        )}
        {canSales && (
          <Card className="grid gap-3 p-6">
            <h2 className="text-base font-semibold">{tr('Produk Terlaris', 'Top Products')}</h2>
            {top.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[var(--pos-text-secondary)]">
                    <th className="w-8 py-2 font-semibold">#</th>
                    <th className="py-2 font-semibold">{tr('Produk', 'Product')}</th>
                    <th className="py-2 text-right font-semibold">{tr('Terjual', 'Sold')}</th>
                    <th className="py-2 text-right font-semibold">{tr('Penjualan', 'Sales')}</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((p, i) => (
                    <tr key={p.variant} className="border-t border-[var(--pos-border-default)]">
                      <td className="py-2.5 text-[var(--pos-text-muted)]">{i + 1}</td>
                      <td className="py-2.5 font-medium">{p.name}</td>
                      <td className="py-2.5 text-right">
                        {Number(p.quantity).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 text-right font-semibold">{rupiah(Number(p.total))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-[var(--pos-text-secondary)]">
                {tr('Belum ada produk terjual hari ini.', 'No products sold today.')}
              </p>
            )}
          </Card>
        )}
      </div>
    </>
  );
}

function Soon() {
  const { tr } = useApp();
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pos-status-pending-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--pos-status-pending)]">
      <Hourglass size={14} />
      {tr('Segera hadir', 'Coming soon')}
    </span>
  );
}

/** Komponen "KPI Card". */
function Kpi({
  label,
  value,
  change,
  absolute,
  fresh,
  live,
  soon,
  provisional,
}: {
  label: string;
  value?: string;
  change?: number | undefined;
  absolute?: number;
  fresh?: string;
  live?: boolean;
  soon?: boolean;
  provisional?: boolean;
}) {
  const { tr } = useApp();
  const shown = absolute !== undefined ? absolute : change;
  const up = (shown ?? 0) >= 0;
  return (
    <Card className="grid content-start gap-2.5 p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--pos-text-secondary)]">{label}</span>
        {soon ? (
          <Soon />
        ) : provisional ? (
          <span
            title={tr('Belum termasuk biaya operasional', 'Excludes operating expenses')}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pos-status-pending-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--pos-status-pending)]"
          >
            <Hourglass size={14} />
            {tr('Sementara', 'Provisional')}
          </span>
        ) : (
          live && <Live />
        )}
      </div>
      <span className="text-[30px] leading-tight font-bold">{soon ? '—' : value}</span>
      {!soon && shown !== undefined && (
        <span className="flex items-center gap-2 text-xs">
          <span
            className={cx(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold',
              up
                ? 'bg-[var(--pos-status-success-soft)] text-[var(--pos-status-success)]'
                : 'bg-[var(--pos-status-danger-soft)] text-[var(--pos-status-danger)]',
            )}
          >
            {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            {absolute !== undefined
              ? `${absolute >= 0 ? '+' : '−'}${String(Math.abs(absolute))}`
              : percent(shown)}
          </span>
          <span className="text-[var(--pos-text-muted)]">{tr('vs kemarin', 'vs yesterday')}</span>
        </span>
      )}
      {soon && (
        <span className="text-[13px] text-[var(--pos-text-muted)]">
          {tr(
            'Butuh HPP per transaksi dari modul Pembukuan.',
            'Needs per-sale cost from the Accounting module.',
          )}
        </span>
      )}
      {!soon && fresh && (
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--pos-text-muted)]">
          <RefreshCw size={14} />
          {fresh}
        </span>
      )}
    </Card>
  );
}

/** Kartu peringatan berikon (Stok Menipis, Piutang, Utang). */
function Alert({
  to,
  icon: Icon,
  tone,
  title,
  value,
  sub,
  fresh,
  soon,
}: {
  to?: string;
  icon: typeof PackageX;
  tone: 'warning' | 'info' | 'danger';
  title: string;
  value?: string;
  sub?: string;
  fresh?: string;
  soon?: boolean;
}) {
  const body = (
    <Card
      className={cx(
        'flex items-center gap-3.5 p-5',
        to && 'hover:border-[var(--pos-action-primary)]',
      )}
    >
      <span
        style={{ background: `var(--pos-status-${tone}-soft)`, color: `var(--pos-status-${tone})` }}
        className="grid size-11 shrink-0 place-items-center rounded-[var(--pos-radius-md)]"
      >
        <Icon size={22} />
      </span>
      <span className="grid flex-1 gap-0.5">
        <span className="text-[13px] font-semibold text-[var(--pos-text-secondary)]">{title}</span>
        {soon ? (
          <span className="mt-1">
            <Soon />
          </span>
        ) : (
          <>
            <span className="text-[22px] font-bold">{value}</span>
            <span className="text-xs text-[var(--pos-text-muted)]">{sub}</span>
            {fresh && (
              <span className="text-[13px] font-medium text-[var(--pos-text-muted)]">{fresh}</span>
            )}
          </>
        )}
      </span>
      {to && <ChevronRight size={20} className="text-[var(--pos-text-muted)]" />}
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

/** Grafik garis per jam: hari ini (chart.1, tebal 2) vs kemarin (putus-putus), dengan tooltip. */
function Trend({ today, yesterday }: { today: number[]; yesterday: number[] }) {
  const { tr } = useApp();
  const [hover, setHover] = useState<number>();
  const W = 640;
  const H = 220;
  const pad = { l: 44, r: 8, t: 8, b: 24 };
  const top = niceMax(Math.max(...today, ...yesterday));
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / (HOURS.length - 1);
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const path = (s: number[]) =>
    s.map((v, i) => `${i ? 'L' : 'M'}${String(x(i))},${String(y(v))}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const i = hover;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="h-auto w-full"
        role="img"
        aria-label={tr(
          'Tren penjualan per jam hari ini dibanding kemarin',
          'Hourly sales today vs yesterday',
        )}
        onMouseLeave={() => {
          setHover(undefined);
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--pos-border-default)"
              strokeWidth={1}
            />
            <text
              x={pad.l - 8}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--pos-text-muted)"
            >
              {axis(t)}
            </text>
          </g>
        ))}
        {HOURS.map((h, k) =>
          k % 2 === 0 ? (
            <text
              key={h}
              x={x(k)}
              y={H - 6}
              textAnchor="middle"
              fontSize={11}
              fill="var(--pos-text-muted)"
            >
              {String(h).padStart(2, '0')}.00
            </text>
          ) : null,
        )}
        <path
          d={path(yesterday)}
          fill="none"
          stroke="var(--pos-border-strong)"
          strokeWidth={2}
          strokeDasharray="5 4"
        />
        <path
          d={path(today)}
          fill="none"
          stroke="var(--pos-chart-1)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {i !== undefined && (
          <>
            <line x1={x(i)} x2={x(i)} y1={pad.t} y2={H - pad.b} stroke="var(--pos-border-strong)" />
            <circle
              cx={x(i)}
              cy={y(today[i] ?? 0)}
              r={5}
              fill="var(--pos-chart-1)"
              stroke="var(--pos-bg-surface)"
              strokeWidth={2}
            />
          </>
        )}
        {HOURS.map((h, k) => (
          <rect
            key={h}
            x={x(k) - (W - pad.l - pad.r) / (HOURS.length - 1) / 2}
            y={0}
            width={(W - pad.l - pad.r) / (HOURS.length - 1)}
            height={H}
            fill="transparent"
            onMouseEnter={() => {
              setHover(k);
            }}
          />
        ))}
      </svg>
      <table className="sr-only">
        <caption>{tr('Penjualan per jam', 'Sales per hour')}</caption>
        <thead>
          <tr>
            <th>{tr('Jam', 'Hour')}</th>
            <th>{tr('Hari ini', 'Today')}</th>
            <th>{tr('Kemarin', 'Yesterday')}</th>
          </tr>
        </thead>
        <tbody>
          {HOURS.map((h, k) => (
            <tr key={h}>
              <td>{String(h).padStart(2, '0')}.00</td>
              <td>{rupiah(today[k] ?? 0)}</td>
              <td>{rupiah(yesterday[k] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {i !== undefined && (
        <div
          aria-hidden
          style={{ left: `${String((x(i) / W) * 100)}%` }}
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-elevated)] px-3 py-2 text-xs shadow-[var(--pos-shadow-sm)]"
        >
          <p className="font-semibold text-[var(--pos-text-primary)]">
            {String(HOURS[i] ?? 0).padStart(2, '0')}.00 · {rupiah(today[i] ?? 0)}
          </p>
          <p className="text-[var(--pos-text-muted)]">
            {tr('Kemarin', 'Yesterday')} {rupiah(yesterday[i] ?? 0)}
          </p>
        </div>
      )}
    </div>
  );
}

/** Kartu "Metode pembayaran": hanya tunai yang tersedia sampai modul pembayaran. */
function Payments({ count, total }: { count: number; total: number }) {
  const { tr } = useApp();
  const r = 52;
  const c = 2 * Math.PI * r;
  const rows = [
    {
      label: tr('Tunai', 'Cash'),
      share: count ? 100 : 0,
      value: total,
      color: 'var(--pos-chart-1)',
    },
    { label: 'QRIS', soon: true },
    { label: tr('Transfer', 'Transfer'), soon: true },
    { label: tr('Kartu debit', 'Debit card'), soon: true },
  ];
  return (
    <Card className="grid content-start gap-4 p-6">
      <h2 className="text-base font-semibold">{tr('Metode pembayaran', 'Payment methods')}</h2>
      <div className="flex items-center gap-5">
        <svg
          viewBox="0 0 140 140"
          className="size-32 shrink-0"
          role="img"
          aria-label={tr('Porsi metode pembayaran', 'Payment method share')}
        >
          <circle
            cx={70}
            cy={70}
            r={r}
            fill="none"
            stroke="var(--pos-bg-subtle)"
            strokeWidth={16}
          />
          {count > 0 && (
            <circle
              cx={70}
              cy={70}
              r={r}
              fill="none"
              stroke="var(--pos-chart-1)"
              strokeWidth={16}
              strokeDasharray={`${String(c)} 0`}
              transform="rotate(-90 70 70)"
            />
          )}
          <text
            x={70}
            y={68}
            textAnchor="middle"
            fontSize={22}
            fontWeight={700}
            fill="var(--pos-text-primary)"
          >
            {count}
          </text>
          <text x={70} y={86} textAnchor="middle" fontSize={11} fill="var(--pos-text-muted)">
            {tr('transaksi', 'sales')}
          </text>
        </svg>
        <ul className="grid flex-1 gap-2 text-[13px]">
          {rows.map((row) => (
            <li key={row.label} className={cx('flex items-center gap-2', row.soon && 'opacity-50')}>
              <span
                className="size-2.5 rounded-full"
                style={{ background: row.color ?? 'var(--pos-bg-subtle)' }}
              />
              <span className="flex-1 font-medium">
                {row.label}
                {!row.soon && ` · ${String(row.share)}%`}
              </span>
              <span className="text-[var(--pos-text-secondary)]">
                {row.soon ? tr('segera', 'soon') : rupiah(row.value ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const { tr } = useApp();
  return (
    <div className="grid place-items-center gap-2 py-12 text-center">
      <TriangleAlert size={24} className="text-[var(--pos-status-danger)]" />
      <p className="text-sm font-semibold">{tr('Grafik gagal dimuat', 'Chart failed to load')}</p>
      <p className="text-[13px] text-[var(--pos-text-secondary)]">
        {tr('Periksa koneksi internet, lalu coba lagi.', 'Check your connection, then retry.')}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="text-sm font-semibold text-[var(--pos-action-primary)]"
      >
        {tr('Coba lagi', 'Retry')}
      </button>
    </div>
  );
}

/** Frame "Beranda — Usaha baru (kosong)": tiga langkah untuk mulai berjualan. */
function Empty() {
  const { tr, session } = useApp();
  const steps: { icon: typeof Receipt; title: string; sub: string; to: string; cta: ReactNode }[] =
    [
      {
        icon: PackagePlus,
        title: tr('Tambah produk', 'Add products'),
        sub: tr('Impor Excel atau tambah satu per satu', 'Import Excel or add one by one'),
        to: '/katalog',
        cta: tr('Buka Katalog', 'Open Catalog'),
      },
      {
        icon: UserPlus,
        title: tr('Undang staf kasir', 'Invite cashiers'),
        sub: tr('Kasir masuk dengan kode dan PIN', 'Cashiers sign in with a code and PIN'),
        to: '/staf',
        cta: tr('Undang', 'Invite'),
      },
      {
        icon: TabletSmartphone,
        title: tr('Hubungkan ponsel kasir', 'Connect a register phone'),
        sub: tr('Daftarkan dari aplikasi Android', 'Register from the Android app'),
        to: '/onboarding',
        cta: tr('Panduan', 'Guide'),
      },
    ];
  return (
    <Card className="grid gap-6 p-8">
      <div className="grid gap-1.5">
        <h2 className="text-xl font-bold">{tr('Belum ada penjualan', 'No sales yet')}</h2>
        <p className="text-sm text-[var(--pos-text-secondary)]">
          {tr(
            `${session?.active?.name ?? ''} belum punya transaksi. Setelah kasir mencatat transaksi pertama, penjualan, laba, dan stok tampil di sini secara langsung.`,
            `${session?.active?.name ?? ''} has no sales yet. Once a cashier records one, sales, profit and stock show up here live.`,
          )}
        </p>
      </div>
      <ol className="grid gap-3">
        {steps.map((s, i) => (
          <li
            key={s.title}
            className="flex items-center gap-3 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] p-4"
          >
            <span className="grid size-10 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]">
              <s.icon size={20} />
            </span>
            <span className="grid flex-1">
              <span className="text-[15px] font-semibold">
                {i + 1}. {s.title}
              </span>
              <span className="text-[13px] text-[var(--pos-text-muted)]">{s.sub}</span>
            </span>
            <Link to={s.to} className="text-sm font-semibold text-[var(--pos-action-primary)]">
              {s.cta}
            </Link>
          </li>
        ))}
        <li className="flex items-center gap-3 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-4 text-sm">
          <CircleCheck size={20} className="text-[var(--pos-text-muted)]" />
          {tr(
            'Catat transaksi pertama — otomatis tercatat ke stok & pembukuan',
            'Record the first sale — stock and books update automatically',
          )}
        </li>
      </ol>
    </Card>
  );
}
