import { receiptTime } from './time';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, View } from 'react-native';
import {
  House,
  Package,
  ShoppingCart,
  ChartColumn,
  LayoutGrid,
  ArrowLeft,
  Bell,
  RefreshCw,
  Calendar,
} from 'lucide-react-native';
import type { OrderDetail, ReportResult, ReportFilter } from '@pos/contracts';
import { Avatar, Button, Card, Choice, Field, Icon, KV, List, Message, Row, T } from '../ui/kit';
import { useUi } from '../ui/theme';
import { money, stamp, initials } from '../ui/format';
import { request, Denied, Unreachable, vault, type Owner } from '../terminal';
import { jakartaDate } from '../sales/register';
import { Operations } from './Operations';
import { Manage } from './Manage';
export type Overview = Pick<
  ReportResult,
  'at' | 'stats' | 'tables' | 'warnings' | 'partial' | 'pending'
> & { access: string[] };
type Props = {
  reports?: Map<string, Overview>;
  profile?: (name: string, type: string) => void;
  account?: Owner;
  did?: string;
  token: string;
  outlet: string;
  name: string;
  business: string;
  exit: () => void;
  sell?: () => void;
  workplace?: (id: string) => void;
  change?: (id: string) => void;
  remember?: (() => void) | undefined;
  initial?: Page;
  busy?: boolean;
  error?: string;
};
export type Page =
  | ReportFilter['page']
  | 'reports'
  | 'more'
  | 'inventory'
  | 'purchasing'
  | 'customers'
  | 'tax'
  | 'promo'
  | 'security'
  | 'petty'
  | 'verify'
  | 'qris'
  | 'review'
  | 'fnb'
  | 'counts'
  | 'team'
  | 'devices'
  | 'products'
  | 'profit'
  | 'period'
  | 'plan'
  | 'cash';
export function Navigation({
  page,
  go,
  menu,
}: {
  page: Page | 'sell';
  go: (p: Page | 'sell') => void;
  menu: boolean;
}) {
  const { c, tr } = useUi();
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: c['bg.surface'],
        borderTopWidth: 1,
        borderColor: c['border.default'],
        paddingVertical: 8,
      }}
    >
      {(
        [
          ['summary', House, tr('Beranda', 'Home')],
          ['products', Package, menu ? 'Menu' : tr('Produk', 'Products')],
          ['sell', ShoppingCart, tr('Jual', 'Sell')],
          ['reports', ChartColumn, tr('Laporan', 'Reports')],
          ['more', LayoutGrid, tr('Lainnya', 'More')],
        ] as const
      ).map(([id, glyph, label]) => {
        const selected = page === id;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              go(id);
            }}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <View
              style={{
                backgroundColor:
                  id === 'sell'
                    ? c['action.primary']
                    : selected
                      ? c['action.secondary']
                      : 'transparent',
                borderRadius: 24,
                width: 56,
                height: 28,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon
                as={glyph}
                size={19}
                color={
                  id === 'sell' ? 'text.onPrimary' : selected ? 'action.primary' : 'text.secondary'
                }
              />
            </View>
            <T
              size={11}
              weight={selected ? 700 : 500}
              color={selected ? 'action.primary' : 'text.secondary'}
            >
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
export function Dashboard({
  account,
  reports,
  profile,
  token,
  did,
  outlet,
  name,
  business,
  exit,
  sell,
  workplace,
  change,
  remember,
  busy,
  error,
  initial,
}: Props) {
  const { c, tr, locale } = useUi();
  const active = account?.active,
    owner = !!active?.is_owner;
  const [businessName, rename] = useState(business),
    [kind, pickKind] = useState<string>(active?.business_type ?? 'retail');
  const [receipt, inspect] = useState<OrderDetail>();
  const [page, setPage] = useState<Page>(initial ?? 'summary'),
    [data, setData] = useState<Overview>(),
    [offline, setOffline] = useState(false),
    [message, show] = useState(''),
    [reload, refresh] = useState(0),
    [from, start] = useState(jakartaDate),
    [to, end] = useState(jakartaDate),
    [a, setA] = useState(from),
    [b, setB] = useState(to),
    [query, search] = useState(''),
    [sharing, share] = useState(false);
  const filter = { outlet, from, to };
  function go(p: Page | 'sell') {
    inspect(undefined);
    search('');
    show('');
    if (p === 'sell') sell?.();
    else setPage(p);
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page === 'summary') return false;
      setPage('summary');
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [page]);
  useEffect(() => {
    let live = true;
    const key = JSON.stringify([active?.mid, active?.id, outlet, from, to]);
    const fetchData = async () => {
      try {
        const r = await request<Overview>('mobile/overview', { outlet, from, to }, token, did);
        if (live) {
          if (owner && reports) {
            if (reports.size >= 8) reports.delete(reports.keys().next().value ?? '');
            reports.set(key, r);
          }
          setData(r);
          setOffline(false);
          show('');
        }
      } catch (e) {
        if (!live) return;
        if (e instanceof Denied) {
          reports?.clear();
          inspect(undefined);
          setData(undefined);
          if (e.status === 401) {
            exit();
            return;
          }
        }
        if (e instanceof Unreachable) {
          if (owner) setData(reports?.get(key));
          setOffline(true);
        }
        show(e instanceof Error ? e.message : 'Gagal memuat');
      }
    };
    void fetchData();
    const timer = setInterval(() => {
      void fetchData();
    }, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
    // The parent replaces this screen on identity or outlet changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet, from, to, token, did, reload]);
  const stat = (k: string) => data?.stats.find((x) => x[0] === k)?.[1];
  const tables = data?.tables ?? {};
  const label: Record<Page, string> = {
    summary: tr('Beranda', 'Home'),
    daily: tr('Penjualan harian', 'Daily sales'),
    hour: tr('Penjualan per jam', 'Hourly sales'),
    product: tr('Paling laku', 'Top products'),
    receipts: tr('Transaksi', 'Transactions'),
    cashier: tr('Per kasir', 'By cashier'),
    payments: tr('Metode bayar', 'Payments'),
    stock: tr('Posisi stok', 'Stock'),
    dead: tr('Stok mati', 'Dead stock'),
    low: tr('Stok menipis', 'Low stock'),
    alerts: tr('Perlu dicek', 'Alerts'),
    finance: tr('Utang dan jatuh tempo', 'Debts and due dates'),
    profit: tr('Untung rugi', 'Profit and loss'),
    cash: tr('Arus kas', 'Cash flow'),
    reports: tr('Laporan', 'Reports'),
    more: tr('Lainnya', 'More'),
    inventory: tr('Opname, penyesuaian dan transfer', 'Counts, adjustments and transfers'),
    purchasing: tr('Pemasok, utang dan retur', 'Suppliers, payments and returns'),
    customers: tr('Pelanggan dan limit', 'Customers and limits'),
    tax: tr('Pajak dan layanan', 'Tax and service'),
    promo: tr('Promo beli gratis', 'Buy and get free'),
    petty: tr('Pengeluaran dan setoran', 'Expenses and deposits'),
    verify: tr('Verifikasi pembayaran', 'Payment verification'),
    qris: 'QRIS',
    review: tr('Konflik transaksi', 'Transaction conflicts'),
    security: tr('Keamanan akun', 'Account security'),
    fnb: tr('Resep dan meja', 'Recipes and tables'),
    counts: tr('Kas belum dihitung', 'Uncounted cash'),
    team: tr('Staf dan akses', 'Staff access'),
    devices: tr('Perangkat kasir', 'Registers'),
    products: active?.business_type === 'fnb' ? 'Menu' : tr('Produk', 'Products'),
    period: tr('Outlet dan periode', 'Outlet and dates'),
    plan: tr('Langganan', 'Subscription'),
  };
  const table = tables[page as ReportFilter['page']];
  const entries = (keys: Page[]) => (
    <List>
      {keys.map((k, i) => (
        <Row
          first={!i}
          key={k}
          title={label[k]}
          value="›"
          onPress={() => {
            go(k);
          }}
        />
      ))}
    </List>
  );
  const metric = (key: string, title: string, target: Page, large = false) => {
    const val = stat(key);
    if (!val) return null;
    return (
      <Pressable
        style={large ? {} : { flex: 1 }}
        onPress={() => {
          go(target);
        }}
      >
        <Card style={{ borderRadius: 16 }}>
          <T color="text.secondary" weight={600}>
            {title} ›
          </T>
          <T size={large ? 29 : 18} weight={700} color={large ? 'action.primary' : 'text.primary'}>
            {val}
          </T>
          {large && (
            <T size={12} color="text.secondary">
              {from === to && to === jakartaDate()
                ? tr('Kemarin pada jam yang sama', 'Yesterday at this time')
                : tr('Periode sebelumnya', 'Previous period')}{' '}
              · {data?.stats.find((x) => x[0] === key)?.[2]}
            </T>
          )}
        </Card>
      </Pressable>
    );
  };
  async function exportFile(format: 'pdf' | 'xlsx') {
    share(true);
    try {
      const result = await request<{ id: string }>(
        'reports',
        { type: 'run', filter: { ...filter, page: table ? page : 'summary' } },
        token,
      );
      await vault.shareReport(
        format,
        await request<string>('mobile/export', { format, id: result.id }, token),
      );
    } catch (e) {
      show(e instanceof Error ? e.message : 'Gagal mengekspor');
    } finally {
      share(false);
    }
  }
  const subtitle = active?.outletNames[active.outlets.indexOf(outlet)] ?? business;
  const today = jakartaDate();
  const hour = (new Date().getUTCHours() + 7) % 24;
  const greeting =
    hour < 11
      ? tr('Selamat pagi', 'Good morning')
      : hour < 15
        ? tr('Selamat siang', 'Good afternoon')
        : hour < 18
          ? tr('Selamat sore', 'Good afternoon')
          : tr('Selamat malam', 'Good evening');
  const top = data?.tables.product?.rows
    .slice()
    .sort(
      (x, y) =>
        Number(y[2]?.replaceAll('.', '').replace(',', '.')) -
        Number(x[2]?.replaceAll('.', '').replace(',', '.')),
    )
    .slice(0, 4);
  const keyList = (
    [
      'daily',
      'hour',
      'product',
      'cashier',
      'payments',
      'receipts',
      'finance',
      'stock',
      'low',
      'dead',
    ] as const
  ).filter((k) => tables[k]);
  const operations: Page[] = [
    'inventory',
    'purchasing',
    'customers',
    'tax',
    'promo',
    'security',
    'petty',
    'verify',
    'qris',
    'review',
    ...(active?.business_type === 'retail' ? [] : ['fnb' as const]),
  ];
  const current =
    page === 'summary' || page === 'products'
      ? page
      : operations.includes(page) || ['more', 'counts', 'plan', 'devices', 'team'].includes(page)
        ? 'more'
        : 'reports';
  return (
    <>
      <View
        style={{
          backgroundColor: c['bg.surface'],
          paddingHorizontal: 16,
          paddingVertical: 12,
          gap: 12,
          borderBottomWidth: 1,
          borderColor: c['border.default'],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c['action.primary'],
            }}
          >
            <T color="text.onPrimary" weight={700}>
              {initials(business)}
            </T>
          </View>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => {
              go('period');
            }}
          >
            <T weight={700} lines={1}>
              {business}
            </T>
            <T size={12} color="text.secondary">
              {subtitle} · WIB ⌄
            </T>
          </Pressable>
          <Pressable
            hitSlop={10}
            accessibilityLabel={label.alerts}
            onPress={() => {
              go('alerts');
            }}
          >
            <Icon as={Bell} size={20} />
          </Pressable>
          <Pressable
            accessibilityLabel={label.more}
            onPress={() => {
              go('more');
            }}
          >
            <Avatar name={name} size={32} />
          </Pressable>
        </View>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Pressable
            onPress={() => {
              go('period');
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              padding: 9,
              borderWidth: 1,
              borderColor: c['border.default'],
              borderRadius: 24,
            }}
          >
            <Icon as={Calendar} size={14} />
            <T size={12} weight={600}>
              {from === today && to === today
                ? tr('Hari ini', 'Today')
                : from === to
                  ? from
                  : from + ' – ' + to}{' '}
              ⌄
            </T>
          </Pressable>
          <Pressable
            onPress={() => {
              refresh((n) => n + 1);
            }}
            hitSlop={10}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Icon as={RefreshCw} size={14} />
            <T size={12} color={offline ? 'status.warning' : 'status.success'}>
              {offline ? 'Offline' : data ? tr('Langsung', 'Live') : tr('Memuat…', 'Loading…')}
            </T>
          </Pressable>
        </View>
      </View>
      <ScrollView
        key={page}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          gap: 14,
          width: '100%',
          maxWidth: 600,
          alignSelf: 'center',
        }}
      >
        {page !== 'summary' && (
          <Pressable
            onPress={() => {
              go('summary');
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <Icon as={ArrowLeft} size={22} />
            <T size={20} weight={700} style={{ flex: 1 }}>
              {label[page]}
            </T>
          </Pressable>
        )}
        <Message text={error || message} danger />
        {offline && (
          <T>
            {data
              ? tr('Hasil terakhir', 'Last updated') + ' · ' + stamp(new Date(data.at), locale)
              : tr('Belum ada data tersimpan.', 'No saved data.')}
          </T>
        )}
        {message !== '' && (
          <Button
            label={tr('Coba lagi', 'Retry')}
            tone="secondary"
            onPress={() => {
              refresh((n) => n + 1);
            }}
          />
        )}
        {page === 'period' ? (
          <>
            {account &&
              account.workspaces.length > 1 &&
              account.workspaces.map((w) => (
                <Choice
                  key={w.id}
                  label={w.name}
                  selected={active?.id === w.id}
                  onPress={() => {
                    if (!busy && active?.id !== w.id) workplace?.(w.id);
                  }}
                />
              ))}
            {active?.outlets.map((id, i) => (
              <Choice
                key={id}
                label={active.outletNames[i] ?? ''}
                selected={outlet === id}
                onPress={() => change?.(id)}
              />
            ))}
            <Field
              label={tr('Dari (YYYY-MM-DD)', 'From (YYYY-MM-DD)')}
              value={a}
              onChangeText={setA}
            />
            <Field label={tr('Sampai', 'Through')} value={b} onChangeText={setB} />
            <Button
              label={tr('Terapkan', 'Apply')}
              disabled={!/^\d{4}-\d\d-\d\d$/.test(a) || !/^\d{4}-\d\d-\d\d$/.test(b) || a > b}
              onPress={() => {
                if (from !== a || to !== b) {
                  setData(undefined);
                  start(a);
                  end(b);
                }
                go('summary');
              }}
            />
          </>
        ) : !data ? null : page === 'summary' ? (
          <>
            <T size={22} weight={700}>
              {greeting}
              {', '}
              {name.split(' ')[0]}
            </T>
            <T size={13} color="text.secondary">
              {tr('Diperbarui', 'Updated')} {stamp(new Date(data.at), locale)}
            </T>
            {(data.pending || data.partial) && (
              <Card tint="status.warning.soft">
                <T>
                  {tr(
                    'Angka sementara. Periksa sinkronisasi dan modal barang.',
                    'Preliminary results. Check sync and costs.',
                  )}
                </T>
              </Card>
            )}
            {metric('Penjualan bersih', tr('Penjualan', 'Sales'), 'receipts', true)}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {metric('Laba kotor', tr('Untung kotor', 'Gross profit'), 'profit')}
              {metric('Transaksi', label.receipts, 'receipts')}
            </View>
            {owner && stat('Transaksi') === '0' && (
              <Button
                label={tr('Tambah atau lihat produk', 'Add or view products')}
                onPress={() => {
                  go('products');
                }}
              />
            )}
            <T size={16} weight={700}>
              {label.alerts}
            </T>
            <List>
              {tables.low && (
                <Row
                  first
                  title={tr('Stok hampir habis', 'Low stock')}
                  value={String(tables.low.rows.length) + '  ›'}
                  onPress={() => {
                    go('low');
                  }}
                />
              )}
              {tables.finance && (
                <Row
                  title={tr('Jatuh tempo hari ini', 'Due today')}
                  value={String(tables.finance.rows.filter((r) => r[2] === today).length) + '  ›'}
                  onPress={() => {
                    go('finance');
                  }}
                />
              )}
            </List>
            {!!top?.length && (
              <>
                <T size={16} weight={700}>
                  {label.product}
                </T>
                <List>
                  {top.map((r, i) => (
                    <Row
                      key={i}
                      first={!i}
                      title={r[1] ?? ''}
                      value={r[2]}
                      onPress={() => {
                        go('product');
                      }}
                    />
                  ))}
                </List>
              </>
            )}
            {!owner &&
              data.access.includes('manage') &&
              active?.permissions.includes('products.update') &&
              entries(['products'])}
            {!owner && entries(['reports', ...keyList])}
          </>
        ) : page === 'reports' ? (
          <>
            {entries(keyList)}
            {stat('Laba kotor') && entries(['profit'])}
            {stat('Kas tersedia') && entries(['cash'])}
          </>
        ) : page === 'more' ? (
          <>
            {entries([
              ...(tables.receipts ? ['receipts' as const] : []),
              ...(owner ? (['counts', ...operations, 'team', 'devices', 'plan'] as const) : []),
            ])}
            {owner && profile && (
              <Card>
                <T weight={700}>{tr('Profil usaha', 'Business profile')}</T>
                <Field
                  label={tr('Nama usaha', 'Business name')}
                  value={businessName}
                  onChangeText={rename}
                />
                {(['retail', 'fnb', 'hybrid'] as const).map((type) => (
                  <Choice
                    key={type}
                    label={
                      type === 'retail'
                        ? tr('Toko / Retail', 'Retail')
                        : type === 'fnb'
                          ? tr('Makanan & minuman', 'Food & beverage')
                          : tr('Keduanya', 'Both')
                    }
                    selected={kind === type}
                    onPress={() => {
                      pickKind(type);
                    }}
                  />
                ))}
                <T>
                  {tr(
                    'Riwayat, resep dan meja tetap tersimpan.',
                    'History, recipes and tables are preserved.',
                  )}
                </T>
                <Button
                  disabled={busy || offline || !businessName.trim()}
                  label={tr('Simpan profil', 'Save profile')}
                  onPress={() => {
                    profile(businessName.trim(), kind);
                  }}
                />
              </Card>
            )}
            {remember && (
              <Button
                tone="secondary"
                label={tr('Ingat saya di HP pribadi ini', 'Remember me on this personal phone')}
                onPress={remember}
              />
            )}
            <Button label={tr('Keluar', 'Sign out')} onPress={exit} />
          </>
        ) : owner && operations.includes(page) ? (
          <Operations
            email={account?.profile.email ?? ''}
            key={page}
            token={token}
            outlet={outlet}
            page={page}
            refresh={() => {
              refresh((n) => n + 1);
            }}
          />
        ) : page === 'plan' && account ? (
          <Manage
            account={account}
            outlet={outlet}
            page={page}
            refresh={() => {
              refresh((n) => n + 1);
            }}
          />
        ) : page === 'profit' || page === 'cash' ? (
          <Card>
            {data.stats
              .filter(([k]) =>
                (page === 'cash'
                  ? ['Kas tersedia', 'Operasional', 'Investasi', 'Pendanaan']
                  : [
                      'Penjualan bersih',
                      'Modal barang',
                      'Laba kotor',
                      'Margin kotor',
                      'Biaya usaha',
                      'Laba bersih',
                    ]
                ).includes(k),
              )
              .map(([k, v]) => (
                <KV key={k} k={k.replace('Laba', 'Untung')} v={v} />
              ))}
          </Card>
        ) : page === 'alerts' ? (
          <>
            {data.warnings.map((s, i) => (
              <T key={i}>{s}</T>
            ))}
            {!data.warnings.length && <T>{tr('Tidak ada peringatan.', 'No alerts.')}</T>}
          </>
        ) : (owner ||
            (page === 'products' &&
              data.access.includes('manage') &&
              active?.permissions.includes('products.update'))) &&
          account &&
          ['counts', 'devices', 'team', 'products'].includes(page) ? (
          <>
            {owner &&
              page === 'products' &&
              entries([
                ...(operations.includes('fnb') ? ['fnb' as const] : []),
                'stock',
                'low',
                'dead',
                'inventory',
                'promo',
              ])}
            <Manage
              key={page}
              account={account}
              outlet={outlet}
              page={page}
              refresh={() => {
                refresh((n) => n + 1);
              }}
            />
          </>
        ) : receipt && page === 'receipts' ? (
          <>
            <Button
              tone="ghost"
              label={tr('Kembali ke transaksi', 'Back to transactions')}
              onPress={() => {
                inspect(undefined);
              }}
            />
            <Card>
              <T size={17} weight={700}>
                {receipt.receipt}
              </T>
              <T>
                {receipt.cashier} · {stamp(receiptTime(receipt.occurredAt), locale)}
              </T>
              {receipt.lines.map((l) => (
                <KV key={l.id} k={l.quantity + ' × ' + l.name} v={money(l.total)} />
              ))}
              <KV k="Total" v={money(receipt.total)} strong />
              <KV k={tr('Diterima', 'Received')} v={money(receipt.tendered)} />
              <KV k={tr('Kembalian', 'Change')} v={money(receipt.change)} />
            </Card>
          </>
        ) : table ? (
          <>
            <Field label={tr('Cari', 'Search')} value={query} onChangeText={search} />
            {!table.rows.length && <T>{tr('Belum ada data.', 'No records yet.')}</T>}
            {page === 'receipts' && owner ? (
              <List>
                {[
                  ...new Map(
                    table.rows
                      .filter((r) => r.join(' ').toLowerCase().includes(query.toLowerCase()))
                      .map((r) => [r.at(-1), r]),
                  ).entries(),
                ].map(([id, r], i) => (
                  <Row
                    first={!i}
                    key={id}
                    title={r[1] ?? ''}
                    sub={r[0]}
                    value="›"
                    onPress={() => {
                      if (id)
                        void request<OrderDetail>(
                          'sales/' + outlet + '/orders/' + id,
                          undefined,
                          token,
                        ).then(inspect, (e: unknown) => {
                          show(e instanceof Error ? e.message : 'Gagal memuat');
                        });
                    }}
                  />
                ))}
              </List>
            ) : (
              table.rows
                .filter((r) => r.join(' ').toLowerCase().includes(query.toLowerCase()))
                .map((r, i) => (
                  <Card key={i}>
                    {table.headers.map((k, j) =>
                      ['Varian', 'Pesanan'].includes(k) ? null : (
                        <KV key={k} k={k} v={r[j] ?? ''} />
                      ),
                    )}
                  </Card>
                ))
            )}
          </>
        ) : null}
        {data && owner && ['reports', 'profit', 'cash', ...keyList].includes(page) && (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {(['pdf', 'xlsx'] as const).map((f) => (
              <View key={f} style={{ flex: 1 }}>
                <Button
                  tone="secondary"
                  disabled={sharing}
                  label={tr('Bagikan ', 'Share ') + (f === 'pdf' ? 'PDF' : 'Excel')}
                  onPress={() => {
                    void exportFile(f);
                  }}
                />
              </View>
            ))}
          </View>
        )}
        {!owner && (
          <Button
            tone="secondary"
            label={did ? tr('Kembali ke kasir', 'Back to register') : tr('Keluar', 'Sign out')}
            onPress={exit}
          />
        )}
        {busy && <T>{tr('Menyiapkan kasir…', 'Preparing register…')}</T>}
      </ScrollView>
      {owner && <Navigation page={current} go={go} menu={active.business_type === 'fnb'} />}
    </>
  );
}
