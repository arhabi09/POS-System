import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import type {
  ReviewQueue,
  Inventory,
  KitchenView,
  SalesDay,
  Catalog,
  Promotion,
} from '@pos/contracts';
import { Card, T, Field, Button, Choice, Message, Row, List } from '../ui/kit';
import { useUi } from '../ui/theme';
import { money } from '../ui/format';
import { request } from '../terminal';
import { uuidv7 } from '../sales/uuid';
import { jakartaDate } from '../sales/register';
import type { Customer } from '../sales/credit';

type Purchase = {
  suppliers: { supplier: string; name: string; active: boolean }[];
  invoices: { id: string; supplier: string; number: string; balance: string; deadline: string }[];
  items: {
    id: string;
    supplier: string;
    number: string;
    side: string;
    variant: string;
    quantity: string;
    returned: string;
  }[];
  catalog: { variant: string; name: string }[];
};
type Props = { email: string; token: string; outlet: string; page: string; refresh: () => void };
export function Operations({ email, token, outlet, page, refresh }: Props) {
  const { tr } = useUi();
  const [checks, review] = useState<ReviewQueue>(),
    [shifts, drawers] = useState<SalesDay['shifts']>(),
    [proofs, verify] = useState<
      {
        id: string;
        amount: string;
        accepted: boolean | null;
        receipt: string;
        provider: string;
        account: string;
        reference: string;
        cashier: string;
      }[]
    >(),
    [methods, methodsTo] = useState<{
      pin_set: boolean;
      methods: {
        method_id: string;
        channel: string;
        enabled: boolean;
        merchant_name: string | null;
        provider: string;
        account: string;
        version: number;
        terminal_id?: string;
        verification: string;
      }[];
    }>(),
    [qr, preview] = useState<{
      payload: string;
      name: string;
      nmid: string;
      provider: string;
      city: string;
    }>();
  const [stock, inventory] = useState<Inventory>(),
    [kitchen, menu] = useState<KitchenView>(),
    [sales, settings] = useState<SalesDay['settings']>(),
    [people, customers] = useState<Customer[]>(),
    [buy, suppliers] = useState<Purchase>(),
    [catalog, products] = useState<Catalog>(),
    [promos, promotions] = useState<Promotion[]>([]);
  const [busy, wait] = useState(false),
    [message, show] = useState(''),
    [revision, reload] = useState(0);
  const [form, set] = useState<Record<string, string>>({}),
    [materials, mix] = useState<Record<string, string>>({});
  const [requestId, renew] = useState(uuidv7);
  const payments = 'payments/' + outlet;
  const path = page + '/' + outlet;
  const value = (key: string) => form[key] ?? '';
  function edit(key: string, v: string) {
    set((prev) => ({ ...prev, [key]: v }));
    renew(uuidv7());
  }
  const field = (key: string, label: string, num = false, secret = false) => (
    <Field
      key={key}
      label={label}
      value={value(key)}
      autoCapitalize="none"
      secureTextEntry={secret}
      keyboardType={num ? 'decimal-pad' : 'default'}
      onChangeText={(v) => {
        edit(key, v);
      }}
    />
  );
  const choose = (key: string, id: string, label: string) => (
    <Choice
      key={id}
      label={label}
      selected={value(key) === id}
      onPress={() => {
        edit(key, id);
      }}
    />
  );
  const id = value('id'),
    quantity = value('qty'),
    reason = value('reason'),
    location = value('place') || 'store';
  useEffect(() => {
    let live = true;
    async function read() {
      switch (page) {
        case 'petty': {
          const r = await request<SalesDay>(
            'sales/' + outlet + '?date=' + jakartaDate(),
            undefined,
            token,
          );
          if (live) drawers(r.shifts.filter((x) => x.status === 'open'));
          break;
        }
        case 'verify': {
          const r = await request<NonNullable<typeof proofs>>(
            payments + '/verification',
            undefined,
            token,
          );
          if (live) verify(r.filter((x) => x.accepted === null));
          break;
        }
        case 'review': {
          const r = await request<ReviewQueue>('sales/' + outlet + '/review', undefined, token);
          if (live) review(r);
          break;
        }
        case 'qris': {
          const r = await request<NonNullable<typeof methods>>(payments, undefined, token);
          if (live) methodsTo(r);
          break;
        }
        case 'inventory': {
          const r = await request<Inventory>(path, undefined, token);
          if (live) inventory(r);
          break;
        }
        case 'fnb': {
          const r = await request<KitchenView>(path, undefined, token);
          if (live) menu(r);
          break;
        }
        case 'customers': {
          const r = await request<Customer[]>(path, undefined, token);
          if (live) customers(r);
          break;
        }
        case 'purchasing': {
          const r = await request<Purchase>(path, undefined, token);
          if (live) suppliers(r);
          break;
        }
        case 'tax': {
          const r = await request<SalesDay>(
            'sales/' + outlet + '?date=' + jakartaDate(),
            undefined,
            token,
          );
          if (live) {
            settings(r.settings);
            set({
              tax: r.settings.taxRate,
              service: r.settings.serviceRate,
              included: String(r.settings.taxIncluded),
            });
          }
          break;
        }
        case 'promo': {
          const [r, p] = await Promise.all([
            request<Catalog>('catalog', undefined, token),
            request<Promotion[]>('sales/' + outlet + '/promotions', undefined, token),
          ]);
          if (live) {
            products(r);
            promotions(p);
          }
          break;
        }
      }
    }
    void read().catch((e: unknown) => {
      if (live) show(e instanceof Error ? e.message : 'Gagal memuat');
    });
    return () => {
      live = false;
    };
  }, [path, page, token, outlet, revision, payments]);
  function submit(
    label: string,
    data: object,
    endpoint = path,
    description = label,
    disabled = false,
  ) {
    return (
      <Button
        label={label}
        busy={busy}
        disabled={disabled}
        onPress={() => {
          Alert.alert(label, description, [
            { text: tr('Batal', 'Cancel') },
            {
              text: tr('Konfirmasi', 'Confirm'),
              onPress: () => {
                wait(true);
                show('');
                void request(endpoint, data, token)
                  .then(() => {
                    preview(undefined);
                    set({});
                    mix({});
                    renew(uuidv7());
                    reload((n) => n + 1);
                    refresh();
                    Alert.alert(tr('Tersimpan', 'Saved'));
                  })
                  .catch((e: unknown) => {
                    show(e instanceof Error ? e.message : 'Gagal menyimpan');
                  })
                  .finally(() => {
                    wait(false);
                  });
              },
            },
          ]);
        }}
      />
    );
  }
  const stockAction = (label: string, data: object, desc: string) =>
    submit(label, { outlet, actions: [{ requestId, ...data }] }, 'inventory', desc);
  const kind = value('kind');
  const product = stock?.items.find((x) => x.variant === id);
  const recipe = kitchen?.recipes
    .filter((x) => x.variant === id)
    .sort((a, b) => b.effective.localeCompare(a.effective))[0];
  const variants =
    catalog?.products.flatMap((p) =>
      p.variants.map((v) => ({ name: p.name + ' · ' + v.sku, id: v.id, unit: v.units[0]?.unit })),
    ) ?? [];
  const variant = variants.find((v) => v.id === id);
  return (
    <>
      <Message text={message} danger />
      {shifts && (
        <Card>
          {!shifts.length && (
            <T>
              {tr(
                'Belum ada laci aktif. Pilih shift setelah transaksi pertama.',
                'No open drawer yet. Select a shift after the first sale.',
              )}
            </T>
          )}
          {shifts.map((s) => choose('id', s.id, s.register + ' · ' + s.openedBy))}
          {id && (
            <>
              {choose('kind', 'expense', tr('Catat pengeluaran', 'Record expense'))}
              {choose('kind', 'deposit', tr('Setor ke brankas', 'Deposit into safe'))}
              {field('amount', tr('Nominal (Rp)', 'Amount (Rp)'), true)}
              {field('reason', tr('Alasan', 'Reason'))}
              {kind === 'expense' && (
                <>
                  {field('category', tr('Kategori', 'Category'))}
                  {field('recipient', tr('Penerima', 'Recipient'))}
                </>
              )}
              {kind &&
                submit(
                  tr('Kirim pengajuan', 'Submit request'),
                  {
                    id: requestId,
                    shift: id,
                    kind,
                    amount: value('amount'),
                    reason,
                    ...(kind === 'expense'
                      ? { category: value('category'), recipient: value('recipient') }
                      : {}),
                  },
                  'cash/' + outlet + '/requests',
                  'Rp' + value('amount') + ' · ' + reason,
                  !reason || !value('amount'),
                )}
            </>
          )}
        </Card>
      )}
      {checks && (
        <>
          {!checks.orders.length && !checks.conflicts.length && (
            <T>{tr('Tidak ada konflik transaksi.', 'No transaction conflicts.')}</T>
          )}
          {[...checks.orders, ...checks.conflicts].map((x) => (
            <Card key={x.id}>
              {choose('id', x.id, (x.receipt ?? x.id) + ' · ' + money(x.total ?? '0'))}
              <T>{'flags' in x ? x.flags.join(' · ') : x.device + ' · ' + (x.message ?? x.type)}</T>
              {id === x.id && (
                <>
                  {field('reason', tr('Hasil pemeriksaan', 'Review notes'))}
                  {submit(
                    tr('Tandai sudah diperiksa', 'Mark reviewed'),
                    { id, kind: 'flags' in x ? 'order' : 'conflict', note: reason },
                    'sales/reviews',
                    reason,
                    !reason.trim(),
                  )}
                </>
              )}
            </Card>
          ))}
        </>
      )}
      {proofs && (
        <>
          {!proofs.length && (
            <T>
              {tr(
                'Tidak ada pembayaran menunggu verifikasi.',
                'No payments awaiting verification.',
              )}
            </T>
          )}
          {proofs.map((r) => (
            <Card key={r.id}>
              {choose('id', r.id, r.receipt + ' · ' + money(r.amount))}
              <T>
                {r.provider} · {r.account} · {r.reference} · {r.cashier}
              </T>
              {id === r.id && (
                <>
                  {choose(
                    'checked',
                    r.id,
                    tr(
                      'Dana sudah masuk sesuai mutasi rekening',
                      'Verified funds against bank statement',
                    ),
                  )}
                  {submit(
                    tr('Terima pembayaran', 'Accept payment'),
                    { command: { type: 'decide', id: requestId, report: id, accept: true } },
                    payments,
                    r.receipt + ' · ' + money(r.amount),
                    value('checked') !== r.id,
                  )}
                  {field('reason', tr('Alasan penolakan', 'Rejection reason'))}
                  {submit(
                    tr('Tolak pembayaran', 'Reject payment'),
                    {
                      command: { type: 'decide', id: requestId, report: id, accept: false, reason },
                    },
                    payments,
                    r.receipt + ' · ' + reason,
                    !reason.trim(),
                  )}
                </>
              )}
            </Card>
          ))}
        </>
      )}
      {methods && (
        <Card>
          {!methods.pin_set ? (
            <>
              {submit(
                tr('Kirim OTP ke email', 'Send OTP by email'),
                { email },
                'identity/otp',
                email,
              )}
              {field('otp', 'OTP')}
              {field('pin', tr('PIN pembayaran · 6 digit', 'Payment PIN · 6 digits'), true, true)}
              {submit(
                tr('Buat PIN pembayaran', 'Set payment PIN'),
                { otp: value('otp'), pin: value('pin') },
                payments + '/pin',
              )}
            </>
          ) : (
            <>
              {methods.methods
                .filter((m) => m.channel === 'qris')
                .map((m) => (
                  <Card key={m.method_id}>
                    <T>
                      {m.merchant_name ?? m.provider} · {m.account}
                    </T>
                    {m.enabled ? (
                      submit(
                        tr('Nonaktifkan QRIS', 'Disable QRIS'),
                        {
                          pin: value('pin'),
                          command: {
                            id: requestId,
                            type: 'method',
                            method: m.method_id,
                            version: m.version,
                            terminal: m.terminal_id ?? undefined,
                            channel: 'qris',
                            verification: m.verification,
                            provider: m.provider,
                            account: m.account,
                            enabled: false,
                          },
                        },
                        payments,
                        m.account,
                        value('pin').length !== 6,
                      )
                    ) : (
                      <T>{tr('Nonaktif', 'Disabled')}</T>
                    )}
                  </Card>
                ))}
              {field('pin', tr('PIN pembayaran', 'Payment PIN'), true, true)}
              {field('payload', tr('Isi kode QRIS statis', 'Static QRIS payload'))}
              <Button
                label={tr('Periksa merchant', 'Check merchant')}
                disabled={!value('payload')}
                busy={busy}
                onPress={() => {
                  const payload = value('payload').trim();
                  wait(true);
                  show('');
                  void request<NonNullable<typeof qr>>(payments + '/preview', { payload }, token)
                    .then((r) => {
                      preview({ ...r, payload });
                    })
                    .catch((e: unknown) => {
                      show(e instanceof Error ? e.message : 'QRIS tidak valid');
                    })
                    .finally(() => {
                      wait(false);
                    });
                }}
              />
              {qr && qr.payload === value('payload').trim() && (
                <>
                  <T>
                    {qr.name} · {qr.nmid} · {qr.city} · {qr.provider}
                  </T>
                  {field('account', tr('Nama akun', 'Account name'))}
                  {submit(
                    tr('Aktifkan QRIS · verifikasi manual', 'Enable QRIS · manual verification'),
                    {
                      pin: value('pin'),
                      command: {
                        type: 'method',
                        method: requestId,
                        id: requestId,
                        channel: 'qris',
                        provider: qr.provider,
                        payload: qr.payload,
                        account: value('account'),
                        version: 0,
                        verification: 'verifier',
                        enabled: true,
                      },
                    },
                    payments,
                    qr.name + ' · ' + qr.nmid,
                    value('pin').length !== 6 || !value('account').trim(),
                  )}
                </>
              )}
            </>
          )}
        </Card>
      )}
      {page === 'security' && (
        <Card>
          {field('old', tr('Kata sandi saat ini', 'Current password'), false, true)}
          {field(
            'next',
            tr('Kata sandi baru · minimal 12 karakter', 'New password · 12 characters minimum'),
            false,
            true,
          )}
          {submit(
            tr('Ganti kata sandi', 'Change password'),
            { current: value('old'), password: value('next') },
            'identity/password',
            tr('Sesi lain akan berakhir.', 'Other sessions will end.'),
            value('next').length < 12 || !value('old'),
          )}
        </Card>
      )}
      {sales && (
        <Card>
          {field('tax', tr('Pajak (%)', 'Tax (%)'), true)}
          {field('service', tr('Layanan (%)', 'Service (%)'), true)}
          {choose('included', 'true', tr('Harga termasuk pajak', 'Tax included'))}
          {choose('included', 'false', tr('Tambahkan pajak saat bayar', 'Add tax at checkout'))}
          {submit(
            tr('Simpan tarif', 'Save rates'),
            {
              ...sales,
              outlet,
              registers: sales.registers.map((r) => ({ id: r.id, code: r.code })),
              taxRate: value('tax'),
              serviceRate: value('service'),
              taxIncluded: value('included') === 'true',
            },
            'sales/settings',
            value('tax') + '% · ' + value('service') + '%',
          )}
        </Card>
      )}
      {catalog && (
        <>
          {promos.map((p) => (
            <T key={p.id}>
              {variants.find((v) => v.id === p.variant)?.name} · {p.buy} + {p.free} · {p.start} –{' '}
              {p.end}
            </T>
          ))}
          <Card>
            {variants.map((v) => v.id && choose('id', v.id, v.name))}
            {variant && (
              <>
                {field('buy', tr('Beli', 'Buy'), true)}
                {field('free', tr('Gratis', 'Free'), true)}
                {field('start', tr('Mulai · YYYY-MM-DD', 'Start · YYYY-MM-DD'))}
                {field('end', tr('Sampai · YYYY-MM-DD', 'End · YYYY-MM-DD'))}
                {submit(
                  tr('Aktifkan promo', 'Enable promotion'),
                  {
                    variant: id,
                    unit: variant.unit,
                    buy: value('buy'),
                    free: value('free'),
                    start: value('start'),
                    end: value('end'),
                    enabled: true,
                    allowLineDiscount: false,
                    allowOrderDiscount: false,
                  },
                  'sales/' + outlet + '/promotions',
                  variant.name +
                    ' · ' +
                    value('buy') +
                    ' + ' +
                    value('free') +
                    tr(' tanpa diskon tambahan', ' without additional discounts'),
                )}
              </>
            )}
          </Card>
        </>
      )}
      {people && (
        <>
          <Card>
            {field('name', tr('Nama pelanggan', 'Customer name'))}
            {field('phone', tr('Telepon', 'Phone'))}
            {submit(
              tr('Tambah pelanggan', 'Add customer'),
              {
                type: 'create',
                id: requestId,
                name: value('name'),
                phone: value('phone') || undefined,
              },
              path,
              value('name'),
              !value('name').trim(),
            )}
          </Card>
          {people.map((c) => (
            <Card key={c.id}>
              {choose('id', c.id, c.name + ' · ' + money(c.balance))}
              {id === c.id && (
                <>
                  {field(
                    'amount',
                    tr('Limit baru', 'New credit limit') + ' · ' + money(c.limit),
                    true,
                  )}
                  {submit(
                    tr('Ubah limit', 'Change limit'),
                    { type: 'limit', id, amount: value('amount') },
                    path,
                    c.name + ' · ' + value('amount'),
                  )}
                </>
              )}
            </Card>
          ))}
        </>
      )}
      {buy && (
        <>
          <Card>
            {field('code', tr('Kode pemasok', 'Supplier code'))}
            {field('name', tr('Nama pemasok', 'Supplier name'))}
            {field('phone', tr('Telepon', 'Phone'))}
            {submit(
              tr('Tambah pemasok', 'Add supplier'),
              {
                type: 'supplier',
                id: requestId,
                supplier: requestId,
                name: value('name'),
                code: value('code'),
                phone: value('phone'),
              },
              path,
              value('name'),
              !value('name') || !value('code'),
            )}
          </Card>
          {buy.suppliers.map((s) => (
            <Card key={s.supplier}>
              {choose('id', s.supplier, s.name)}
              {id === s.supplier && (
                <>
                  {buy.invoices
                    .filter((x) => x.supplier === id && Number(x.balance) > 0)
                    .map((x) => (
                      <Card key={x.id}>
                        {choose(
                          'invoice',
                          x.id,
                          x.number + ' · ' + x.deadline + ' · ' + money(x.balance),
                        )}
                        {value('invoice') === x.id && (
                          <>
                            {field('amount', tr('Bayar tunai', 'Cash payment'), true)}
                            {field('ref', tr('No. bukti', 'Reference'))}
                            {submit(
                              tr('Catat pembayaran', 'Record payment'),
                              {
                                type: 'pay',
                                supplier: id,
                                id: requestId,
                                method: 'cash',
                                reference: value('ref'),
                                items: [{ invoice: x.id, amount: value('amount') }],
                              },
                              path,
                              s.name + ' · ' + x.number + ' · Rp' + value('amount'),
                              !value('ref') || !(Number(value('amount')) > 0),
                            )}
                          </>
                        )}
                      </Card>
                    ))}
                  {buy.items
                    .filter(
                      (x) =>
                        x.supplier === id &&
                        x.side === 'receipt' &&
                        Number(x.quantity) > Number(x.returned),
                    )
                    .map((x) => (
                      <Card key={x.id}>
                        {choose(
                          'receipt',
                          x.id,
                          x.number +
                            ' · ' +
                            (buy.catalog.find((v) => v.variant === x.variant)?.name ?? '') +
                            ' · ' +
                            x.quantity,
                        )}
                        {value('receipt') === x.id && (
                          <>
                            {field('qty', tr('Jumlah retur', 'Return quantity'), true)}
                            {field('reason', tr('Alasan', 'Reason'))}
                            {field('shipment', tr('No. pengiriman', 'Shipment'))}
                            {submit(
                              tr('Retur dengan nota kredit', 'Return for credit'),
                              {
                                type: 'return',
                                supplier: id,
                                id: requestId,
                                receipt: x.id,
                                outcome: 'credit',
                                shipment: value('shipment'),
                                reason,
                                quantity,
                              },
                              path,
                              x.number + ' · ' + quantity + ' · ' + reason,
                              !reason || !quantity || !value('shipment'),
                            )}
                          </>
                        )}
                      </Card>
                    ))}
                </>
              )}
            </Card>
          ))}
        </>
      )}
      {stock && (
        <>
          {stock.documents
            .filter((d) => d.kind !== 'reserve')
            .map((d) => {
              const sent = d.status === 'sent';
              const line = {
                reference: d.id,
                variant: d.variant,
                location: sent ? (d.location === 'store' ? 'warehouse' : 'store') : d.location,
              };
              const desc =
                (stock.items.find((i) => i.variant === d.variant)?.name ?? '') +
                ' · ' +
                d.location +
                ' · ' +
                d.remaining +
                ' · ' +
                d.reason;
              return (
                <Card key={d.id}>
                  <T>{desc}</T>
                  {d.kind === 'count' ? (
                    <>
                      <T>
                        {tr('Selisih', 'Difference')} · {d.difference}
                      </T>
                      {stockAction(
                        tr('Setujui opname', 'Approve count'),
                        { ...line, kind: 'approve' },
                        desc,
                      )}
                      {stockAction(
                        tr('Tolak opname', 'Reject count'),
                        { ...line, kind: 'reject' },
                        desc,
                      )}
                    </>
                  ) : (
                    stockAction(
                      sent ? tr('Terima semua', 'Receive all') : tr('Kirim', 'Dispatch'),
                      {
                        ...line,
                        kind: sent ? 'receive' : 'send',
                        quantity: sent ? d.remaining : undefined,
                      },
                      desc,
                    )
                  )}
                </Card>
              );
            })}
          <List>
            {stock.items.map((i, n) => (
              <Row
                key={i.variant}
                first={!n}
                title={i.name + ' · ' + i.sku}
                value={i.store.available + ' ' + i.unit}
                onPress={() => {
                  edit('id', i.variant);
                }}
              />
            ))}
          </List>
          {!stock.items.length && <T>{tr('Belum ada stok.', 'No inventory yet.')}</T>}
          {product && (
            <Card>
              <T weight={700}>{product.name}</T>
              <Choice
                label={tr('Toko', 'Store') + ' · ' + product.store.physical}
                selected={location === 'store'}
                onPress={() => {
                  edit('place', 'store');
                }}
              />
              {choose(
                'place',
                'warehouse',
                tr('Gudang', 'Warehouse') + ' · ' + product.warehouse.physical,
              )}
              {choose(
                'kind',
                'count',
                tr('Opname · isi jumlah fisik', 'Stocktake · enter physical quantity'),
              )}
              {choose('kind', 'in', tr('Penyesuaian masuk', 'Adjust in'))}
              {choose('kind', 'out', tr('Penyesuaian keluar', 'Adjust out'))}
              {choose(
                'kind',
                'request',
                location === 'store'
                  ? tr('Pindahkan ke Gudang', 'Transfer to warehouse')
                  : tr('Pindahkan ke Toko', 'Transfer to store'),
              )}
              {field('qty', tr('Jumlah', 'Quantity') + ' · ' + product.unit, true)}
              {kind === 'in' && field('cost', tr('Modal satuan', 'Unit cost'), true)}
              {field('reason', tr('Alasan', 'Reason'))}
              {!!kind &&
                !!quantity &&
                !!reason &&
                stockAction(
                  tr('Simpan perubahan stok', 'Save stock movement'),
                  {
                    variant: id,
                    location,
                    kind,
                    quantity,
                    reason,
                    cost: kind === 'in' ? value('cost') : undefined,
                    batch: kind === 'count' ? requestId : undefined,
                  },
                  product.name + ' · ' + quantity + ' · ' + reason,
                )}
            </Card>
          )}
        </>
      )}
      {kitchen && (
        <>
          <Card>
            <T weight={700}>{tr('Resep per porsi', 'Recipe per serving')}</T>
            {kitchen.menu
              .filter((x) => x.sellable)
              .map((x) => (
                <Choice
                  key={x.variant}
                  selected={x.variant === id}
                  label={x.name + ' · ' + x.sku}
                  onPress={() => {
                    const r = kitchen.recipes
                      .filter((y) => y.variant === x.variant)
                      .sort((a, b) => b.effective.localeCompare(a.effective))[0];
                    mix(
                      Object.fromEntries(r?.materials.map((m) => [m.variant, String(m.qty)]) ?? []),
                    );
                    set({ id: x.variant, station: r?.station ?? 'Dapur', effective: kitchen.date });
                    renew(uuidv7());
                  }}
                />
              ))}
            {!!id && (
              <>
                {field('station', tr('Bagian dapur', 'Kitchen station'))}
                {field('effective', tr('Berlaku · YYYY-MM-DD', 'Effective · YYYY-MM-DD'))}
                <T>
                  {tr(
                    'Isi jumlah bahan yang digunakan. Kosongkan jika tidak dipakai.',
                    'Enter ingredient quantities. Leave unused ingredients blank.',
                  )}
                </T>
                {kitchen.menu
                  .filter((x) => x.tracked && x.variant !== id)
                  .map((x) => (
                    <Field
                      key={x.variant}
                      label={x.name + ' · ' + x.label}
                      value={materials[x.variant] ?? ''}
                      keyboardType="decimal-pad"
                      onChangeText={(v) => {
                        mix({ ...materials, [x.variant]: v });
                        renew(uuidv7());
                      }}
                    />
                  ))}
                {submit(
                  tr('Simpan versi resep', 'Save recipe version'),
                  {
                    type: 'recipe',
                    id: requestId,
                    variant: id,
                    station: value('station'),
                    effective: value('effective'),
                    mode: recipe?.mode ?? 'fresh',
                    options: recipe?.options ?? [],
                    materials: Object.entries(materials)
                      .filter(([, v]) => v.trim())
                      .map(([variant, qty]) => ({ variant, qty: Number(qty) })),
                  },
                  path,
                  value('station') + ' · ' + value('effective'),
                )}
              </>
            )}
          </Card>
          <Card>
            {kitchen.tables.map((t) => (
              <T key={t.id}>
                {t.area} · {t.number} · {t.status}
              </T>
            ))}
            {field('table', tr('Nomor meja', 'Table number'))}
            {field('area', tr('Area', 'Area'))}
            {field('seats', tr('Kursi', 'Seats'), true)}
            {submit(
              tr('Tambah meja', 'Add table'),
              {
                type: 'table',
                id: requestId,
                number: value('table'),
                area: value('area'),
                seats: Number(value('seats')),
                status: 'Kosong',
                note: '',
                x: kitchen.tables.length % 10,
                y: Math.floor(kitchen.tables.length / 10),
                shape: 'Kotak',
              },
              path,
              value('area') + ' · ' + value('table'),
            )}
          </Card>
        </>
      )}
    </>
  );
}
