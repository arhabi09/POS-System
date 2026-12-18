import { useEffect, useReducer, useRef, useState } from 'react';
import { AppState, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileTheme } from '@pos/design-tokens';
import { calculateCart, searchItems, type CartTotals } from '@pos/business-logic';
import {
  denominations,
  inventorySchema,
  offerSchema,
  pushResult,
  salesState,
  snapshotSchema,
  type SalesState,
} from '@pos/contracts';
import { PriceLookup } from '../PriceLookup';
import { Denied, request, Unreachable, type Binding } from '../terminal';
import { cartReducer, emptyCart, toCartInput, type Cart } from './cart';
import { Approval, type ApprovalAsk } from './Approval';
import { Refund } from './Refund';
import { formatReceipt, nextQueue } from './receipt';
import { requestStock } from '../stock';
import {
  adoptShift,
  currentShift,
  localExpected,
  nextReceipt,
  openSalesDb,
  openShiftLocal,
  loadSnapshot,
  meta,
  parkCart,
  pendingSales,
  saveSnapshot,
  setMeta,
  parkedCarts,
  shiftReceipts,
  takeParked,
  type Parked,
  outboxCounts,
  outboxStore,
  record,
  shiftEvent,
  type LocalShift,
  type SalesDb,
} from './db';
import { pushOutbox } from './outbox';
import { uuidv7 } from './uuid';
import { canSell, localAvailable, stockDecision } from './offline';

type Props = {
  binding: Binding;
  /** Kosong bila kasir masuk offline dengan paket PIN. */
  token?: string | undefined;
  cashierMid?: string | undefined;
  validUntil?: number | undefined;
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  onDenied: () => void;
  permissionPrompt: (open: boolean) => void;
};
const jakartaDate = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const money = (v: string | number) => 'Rp' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const digits = (v: string) => v.replace(/\D/g, '');

export function SalesHome({
  binding,
  token,
  cashierMid,
  validUntil,
  colors: c,
  tr,
  onDenied,
  permissionPrompt,
}: Props) {
  const dbRef = useRef<SalesDb | undefined>(undefined);
  const cartRef = useRef<Cart>(emptyCart);
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadSnapshot>>>();
  const [online, setOnline] = useState(!!token);
  const [db, setDb] = useState<SalesDb>();
  const [server, setServer] = useState<SalesState>();
  const [shift, setShift] = useState<LocalShift | null>(null);
  const [counts, setCounts] = useState({ pending: 0, failed: 0 });
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'sell' | 'shift' | 'refund'>('sell');
  const [ask, setAsk] = useState<ApprovalAsk | null>(null);
  const [parked, setParked] = useState<Parked[]>([]);
  const [receipts, setReceipts] = useState<
    { receipt: string; total: string; printout: string | null }[]
  >([]);
  const [label, setLabel] = useState('');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [handoverTo, setHandoverTo] = useState('');
  const [shortage, setShortage] = useState<{ variant: string; quantity: string; name: string }>();
  const [tendered, setTendered] = useState('');
  const [receipt, setReceipt] = useState<{
    number: string;
    totals: CartTotals;
    change: string;
    printout: string;
  }>();
  const [opening, setOpening] = useState('');
  const [cash, setCash] = useState({ amount: '', reason: '' });
  const [count, setCount] = useState<Record<string, string>>({});
  const [expected, setExpected] = useState<number>();
  const did = binding.did;
  const styles = StyleSheet.create({
    wrap: { gap: 12 },
    row: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
    label: { fontFamily: 'InterBold', color: c['text.primary'] },
    note: { color: c['text.secondary'], fontFamily: 'Inter' },
    big: { fontFamily: 'InterBold', color: c['action.primary'], fontSize: 22 },
    card: { gap: 6, padding: 14, borderRadius: 12, backgroundColor: c['bg.canvas'] },
    input: {
      flex: 1,
      minWidth: 90,
      borderWidth: 1,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      borderRadius: 12,
      padding: 12,
      fontSize: 15,
      minHeight: 48,
    },
    action: {
      paddingVertical: 14,
      paddingHorizontal: 16,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.secondary'],
    },
    primary: {
      paddingVertical: 16,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.primary'],
    },
    primaryText: { fontFamily: 'InterBold', color: c['text.onPrimary'] },
  });

  function fail(err: unknown) {
    if (err instanceof Denied && err.status === 401) onDenied();
    else if (err instanceof Unreachable)
      setMessage(
        tr(
          'Tersimpan di perangkat. Akan dikirim saat online.',
          'Saved on device. Will send when online.',
        ),
      );
    else
      setMessage(
        err instanceof Error ? err.message : tr('Terjadi kesalahan.', 'Something went wrong.'),
      );
  }
  async function sync(d: SalesDb) {
    if (!token) {
      setCounts(await outboxCounts(d));
      return;
    }
    // Push dulu agar snapshot berikutnya sudah memuat penjualan yang baru diterima server.
    await pushOutbox(outboxStore(d), async (events) =>
      pushResult.parse(
        await request(
          'sync/push',
          { deviceId: did, schemaVersion: 1, deviceTime: new Date().toISOString(), events },
          token,
          did,
        ),
      ),
    );
    const counts = await outboxCounts(d);
    setCounts(counts);
    const now = new Date().toISOString();
    await request(
      'sync/status',
      { ...counts, lastSync: now, deviceTime: now, appVersion: '1.0.0' },
      token,
      did,
    ).catch(() => undefined);
    try {
      const last = await loadSnapshot(d);
      await saveSnapshot(
        d,
        snapshotSchema.parse(
          await request(`identity/cashier/snapshot?version=${last.version}`, undefined, token, did),
        ),
      );
      setCatalog(await loadSnapshot(d));
      setOnline(true);
    } catch (err) {
      if (!(err instanceof Unreachable)) throw err;
      setOnline(false);
    }
  }
  function run(work: (d: SalesDb) => Promise<void>) {
    if (!db || busy) return;
    setBusy(true);
    setMessage('');
    work(db)
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
  }

  useEffect(() => {
    const alive = { current: true };
    (async () => {
      const d = await openSalesDb(binding.tid);
      let state: SalesState;
      try {
        if (!token) throw new Unreachable('offline');
        state = salesState.parse(await request('identity/cashier/sales', undefined, token, did));
        await setMeta(d, 'state', JSON.stringify(state));
      } catch (err) {
        if (!(err instanceof Unreachable)) throw err;
        const cached = await meta(d, 'state');
        if (!cached)
          throw new Error(
            tr(
              'Hubungkan internet sekali agar perangkat menyimpan data kasir.',
              'Connect once so the device can store register data.',
            ),
            { cause: err },
          );
        state = { ...salesState.parse(JSON.parse(cached)), cashier: cashierMid ?? '' };
        setOnline(false);
      }
      setCatalog(await loadSnapshot(d));
      if (state.shift && !(await currentShift(d))) await adoptShift(d, state.shift);
      const local = await currentShift(d);
      if (!alive.current) return;
      dbRef.current = d;
      setDb(d);
      setServer(state);
      setShift(local);
      setParked(await parkedCarts(d));
      if (local) setReceipts(await shiftReceipts(d, local.id));
      await sync(d);
    })()
      .catch(fail)
      .finally(() => {
        if (alive.current) setBusy(false);
      });
    const tick = setInterval(() => {
      if (dbRef.current) void sync(dbRef.current).catch(() => undefined);
    }, 60000);
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active' && dbRef.current) void sync(dbRef.current).catch(() => undefined);
    });
    return () => {
      alive.current = false;
      clearInterval(tick);
      listener.remove();
      // Sesi terkunci (batas offline atau validasi ulang online): keranjang diparkir otomatis.
      const d = dbRef.current;
      const open = cartRef.current;
      if (d && open.lines.length)
        void parkedCarts(d)
          .then((list) =>
            parkCart(d, 'Otomatis', JSON.stringify(open), nextQueue(list.map((x) => x.queue))),
          )
          .catch(() => undefined);
    };
    // Dimuat sekali per sesi kasir; komponen dipasang ulang saat kasir berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  const settings = server?.settings;
  let totals: CartTotals | undefined;
  let invalid = '';
  if (settings && cart.lines.length)
    try {
      totals = calculateCart(toCartInput(cart, settings));
    } catch {
      invalid = tr('Diskon melebihi total.', 'Discount exceeds total.');
    }
  const change = totals ? Number(digits(tendered) || '0') - Number(totals.total) : 0;
  const button = (label: string, onPress: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={primary ? styles.primary : styles.action}
      onPress={onPress}
    >
      <Text style={primary ? styles.primaryText : styles.label}>{busy ? '…' : label}</Text>
    </Pressable>
  );

  const today = jakartaDate();
  const local = (query: string, quantity: string) =>
    catalog ? searchItems(catalog.items, query, quantity, binding.oid, today) : [];
  async function requote(id: string, quantity: string) {
    const line = cart.lines.find((l) => l.id === id);
    if (!line || !(Number(quantity) > 0)) return;
    let offers;
    try {
      if (!token) throw new Unreachable('offline');
      offers = offerSchema
        .array()
        .parse(
          await request('identity/cashier/catalog', { query: line.sku, quantity }, token, did),
        );
    } catch (err) {
      if (!(err instanceof Unreachable)) throw err;
      offers = local(line.sku, quantity);
    }
    const hit = offers.find((o) => o.variantId === line.variant && o.unitId === line.unit);
    if (!hit) throw new Error(tr('Harga tidak ditemukan.', 'Price not found.'));
    dispatch({ type: 'quantity', id, quantity, price: line.override ? line.price : hit.price });
  }

  /** INV-05: blokir penjualan bila stok Toko kurang, selama server dapat dihubungi. */
  /** True bila ada baris yang melebihi stok Toko; kekurangannya ditawarkan untuk diminta. */
  async function checkStock(): Promise<boolean> {
    const need = new Map<string, number>();
    for (const l of cart.lines)
      need.set(l.variant, (need.get(l.variant) ?? 0) + Number(l.factor) * Number(l.quantity));
    for (const [variant, qty] of need) {
      let item: { name: string; store: { available: string } } | undefined;
      try {
        if (!token) throw new Unreachable('offline');
        item = inventorySchema.parse(
          await request('identity/cashier/inventory', { variant }, token, did),
        ).items[0];
      } catch (err) {
        if (!(err instanceof Unreachable) || !db || !catalog) throw err;
        // Offline: saldo snapshot dikurangi penjualan lokal yang belum terkirim.
        const left = localAvailable(catalog.stock, await pendingSales(db))(variant);
        const name = catalog.items.find((x) => x.variantId === variant)?.name ?? '';
        item = left === undefined ? undefined : { name, store: { available: String(left) } };
      }
      if (item && Number(item.store.available) < qty) {
        setShortage({
          variant,
          quantity: String(qty - Math.max(Number(item.store.available), 0)),
          name: item.name,
        });
        return true;
      }
    }
    return false;
  }

  function pay(approved?: { id: string; approval: string }) {
    run(async (d) => {
      if (!shift || !server || !settings || !totals) return;
      if (change < 0) throw new Error(tr('Uang tunai kurang.', 'Cash is not enough.'));
      if (!canSell(validUntil, Date.now()))
        throw new Error(
          tr(
            'Sesi offline sudah lewat 24 jam. Masuk online untuk berjualan lagi.',
            'Offline session expired after 24 hours. Sign in online to sell again.',
          ),
        );
      const decision = approved ? 'allow' : stockDecision(settings.stockPolicy, await checkStock());
      if (decision === 'block')
        throw new Error(
          tr(
            'Stok Toko tidak cukup. Minta dari Gudang dulu.',
            'Not enough store stock. Request from warehouse first.',
          ),
        );
      if (decision === 'approve') {
        const saleId = uuidv7();
        approve({
          action: 'stock',
          reference: saleId,
          amount: totals.total,
          title: tr('Jual melebihi stok Toko', 'Sell beyond store stock'),
          done: (approval) => {
            pay({ id: saleId, approval });
          },
        });
        return;
      }
      const date = shift.businessDate;
      let seq = 0;
      await d.withExclusiveTransactionAsync(async (tx) => {
        seq = await nextReceipt(tx, date, server.lastReceipt);
      });
      const number = `${settings.outletCode}-${settings.registerCode}-${date.slice(2).replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;
      const id = approved?.id ?? uuidv7();
      const paid = { tendered: digits(tendered), change: String(change) };
      const opened = await shiftEvent(d, shift.id);
      const printout = formatReceipt({
        business: binding.business,
        outlet: binding.outlet,
        number,
        time: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        lines: cart.lines.map((l, i) => ({
          name: l.name,
          unit: l.unitCode,
          quantity: l.quantity,
          price: l.price,
          total: totals.lines[i]?.total ?? '0',
          discount: String(
            Number(totals.lines[i]?.lineDiscount ?? '0') +
              Number(totals.lines[i]?.orderDiscount ?? '0'),
          ),
        })),
        subtotal: totals.subtotal,
        discount: String(Number(totals.lineDiscount) + Number(totals.orderDiscount)),
        service: totals.service,
        tax: totals.tax,
        total: totals.total,
        tendered: paid.tendered,
        change: paid.change,
      });
      await record(
        d,
        'sales.order.completed',
        {
          id,
          shift: shift.id,
          receipt: number,
          cashier: server.cashier,
          lines: cart.lines.map(
            ({ id: lid, variant, unit, factor, quantity, price, discount, override }) => ({
              id: lid,
              variant,
              unit,
              factor,
              quantity,
              price,
              discount,
              ...(override ? { override } : {}),
            }),
          ),
          discount: cart.discount,
          serviceRate: settings.serviceRate,
          taxRate: settings.taxRate,
          taxIncluded: settings.taxIncluded,
          totals,
          payment: paid,
          ...(approved ? { stockApproval: approved.approval } : {}),
        },
        date,
        opened ? [opened] : [],
        async (tx) => {
          await tx.runAsync(
            'INSERT INTO sales(id,shift,receipt,total,payload,created,printout) VALUES(?,?,?,?,?,?,?)',
            id,
            shift.id,
            number,
            totals.total,
            JSON.stringify(cart),
            new Date().toISOString(),
            printout,
          );
        },
      );
      setReceipt({ number, totals, change: paid.change, printout });
      setReceipts(await shiftReceipts(d, shift.id));
      setShortage(undefined);
      dispatch({ type: 'clear' });
      setTendered('');
      await sync(d).catch(fail);
    });
  }

  if (!db || !server)
    return (
      <View style={styles.wrap}>
        <Text style={styles.note}>
          {busy ? tr('Menyiapkan kasir…', 'Preparing register…') : message}
        </Text>
      </View>
    );

  const status = (
    <View style={styles.row}>
      {!online && (
        <Text style={styles.label}>
          Offline · {tr('sinkron terakhir', 'last sync')}{' '}
          {catalog?.at ? new Date(catalog.at).toLocaleString('id-ID') : '—'}
        </Text>
      )}
      <Text style={styles.note}>
        {tr('Tertunda', 'Pending')} {counts.pending} · {tr('Gagal', 'Failed')} {counts.failed}
      </Text>
      {button(tr('Kirim sekarang', 'Send now'), () => {
        run(sync);
      })}
    </View>
  );

  if (!shift)
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>{tr('Buka shift', 'Open shift')}</Text>
        <TextInput
          accessibilityLabel={tr('Kas awal', 'Opening cash')}
          style={styles.input}
          keyboardType="number-pad"
          placeholder={tr('Kas awal (Rp)', 'Opening cash (Rp)')}
          placeholderTextColor={c['text.secondary']}
          value={opening}
          onChangeText={(v) => {
            setOpening(digits(v));
          }}
        />
        {button(
          tr('Buka shift', 'Open shift'),
          () => {
            run(async (d) => {
              const s = await openShiftLocal(d, jakartaDate(), opening || '0');
              setShift(s);
              setOpening('');
              await sync(d).catch(fail);
            });
          },
          true,
        )}
        {!!message && <Text style={styles.note}>{message}</Text>}
        {status}
      </View>
    );

  const tabs = (
    <View style={styles.row}>
      {button(tr('Jual', 'Sell'), () => {
        setTab('sell');
      })}
      {button(tr('Kas & shift', 'Cash & shift'), () => {
        setTab('shift');
      })}
      {button('Refund', () => {
        setTab('refund');
      })}
    </View>
  );
  const share = (text: string) => {
    Share.share({ message: text }).catch(fail);
  };
  const approve = (a: ApprovalAsk) => {
    if (!token) {
      setMessage(tr('Persetujuan memerlukan koneksi.', 'Approval needs a connection.'));
      return;
    }
    setAsk({
      ...a,
      done: (id) => {
        setAsk(null);
        a.done(id);
      },
    });
  };
  if (ask)
    return (
      <View style={styles.wrap}>
        <Approval
          ask={ask}
          token={token ?? ''}
          device={did}
          colors={c}
          tr={tr}
          onCancel={() => {
            setAsk(null);
          }}
        />
      </View>
    );
  if (tab === 'refund')
    return (
      <View style={styles.wrap}>
        {tabs}
        {!token && (
          <Text style={styles.note}>
            {tr('Refund memerlukan koneksi.', 'Refunds need a connection.')}
          </Text>
        )}
        <Refund token={token ?? ''} device={did} colors={c} tr={tr} askApproval={approve} />
        {status}
      </View>
    );

  if (tab === 'shift') {
    const countedTotal = denominations.reduce((n, d) => n + Number(d) * Number(count[d] ?? '0'), 0);
    const move = (direction: 'in' | 'out') => {
      run(async (d) => {
        if (!digits(cash.amount) || !cash.reason.trim())
          throw new Error(tr('Isi jumlah dan alasan.', 'Enter amount and reason.'));
        const id = uuidv7();
        const opened = await shiftEvent(d, shift.id);
        await record(
          d,
          'cash.moved',
          {
            id,
            shift: shift.id,
            direction,
            amount: digits(cash.amount),
            reason: cash.reason.trim(),
          },
          shift.businessDate,
          opened ? [opened] : [],
          async (tx) => {
            await tx.runAsync(
              'INSERT INTO cash_movements(id,shift,direction,amount,reason,created) VALUES(?,?,?,?,?,?)',
              id,
              shift.id,
              direction,
              digits(cash.amount),
              cash.reason.trim(),
              new Date().toISOString(),
            );
          },
        );
        setCash({ amount: '', reason: '' });
        setMessage(tr('Tersimpan.', 'Saved.'));
        await sync(d).catch(fail);
      });
    };
    return (
      <View style={styles.wrap}>
        {tabs}
        <Text style={styles.label}>{tr('Kas masuk / keluar', 'Cash in / out')}</Text>
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={tr('Jumlah', 'Amount')}
            style={styles.input}
            keyboardType="number-pad"
            placeholder="Rp"
            placeholderTextColor={c['text.secondary']}
            value={cash.amount}
            onChangeText={(v) => {
              setCash((x) => ({ ...x, amount: digits(v) }));
            }}
          />
          <TextInput
            accessibilityLabel={tr('Alasan', 'Reason')}
            style={styles.input}
            placeholder={tr('Alasan', 'Reason')}
            placeholderTextColor={c['text.secondary']}
            value={cash.reason}
            onChangeText={(v) => {
              setCash((x) => ({ ...x, reason: v }));
            }}
          />
        </View>
        <View style={styles.row}>
          {button(tr('Kas masuk', 'Cash in'), () => {
            move('in');
          })}
          {button(tr('Kas keluar', 'Cash out'), () => {
            move('out');
          })}
        </View>
        <Text style={styles.label}>
          {tr('Tutup shift — hitung fisik', 'Close shift — count cash')}
        </Text>
        {denominations.map((d) => (
          <View key={d} style={styles.row}>
            <Text style={[styles.note, { width: 90 }]}>{money(d)}</Text>
            <TextInput
              accessibilityLabel={money(d)}
              style={styles.input}
              keyboardType="number-pad"
              value={count[d] ?? ''}
              onChangeText={(v) => {
                setCount((x) => ({ ...x, [d]: digits(v) }));
                setExpected(undefined);
              }}
            />
          </View>
        ))}
        <Text style={styles.label}>
          {tr('Total fisik', 'Counted')} {money(countedTotal)}
        </Text>
        {expected === undefined ? (
          button(tr('Lihat selisih', 'Show difference'), () => {
            run(async (d) => {
              setExpected(await localExpected(d, shift));
            });
          })
        ) : (
          <View style={styles.card}>
            <Text style={styles.note}>
              {tr('Kas seharusnya', 'Expected cash')} {money(expected)}
            </Text>
            <Text style={styles.big}>
              {tr('Selisih', 'Difference')} {money(countedTotal - expected)}
            </Text>
            {button(
              tr('Tutup shift', 'Close shift'),
              () => {
                run(async (d) => {
                  const counted = Object.fromEntries(
                    Object.entries(count).filter(([, v]) => Number(v) > 0),
                  );
                  const opened = await shiftEvent(d, shift.id);
                  await record(
                    d,
                    'shift.closed',
                    {
                      shift: shift.id,
                      counted,
                      countedTotal: String(countedTotal),
                      expected: String(expected),
                    },
                    shift.businessDate,
                    opened ? [opened] : [],
                    async (tx) => {
                      await tx.runAsync("UPDATE shifts SET status='closed' WHERE id=?", shift.id);
                    },
                  );
                  setShift(null);
                  setCount({});
                  setExpected(undefined);
                  setTab('sell');
                  await sync(d).catch(fail);
                });
              },
              true,
            )}
          </View>
        )}
        {expected !== undefined && (
          <View style={styles.card}>
            <Text style={styles.label}>
              {tr('Serah terima ke kasir lain', 'Hand over to another cashier')}
            </Text>
            <TextInput
              accessibilityLabel={tr('Kode kasir pengganti', 'Next cashier code')}
              style={styles.input}
              autoCapitalize="characters"
              placeholder={tr('Kode kasir pengganti', 'Next cashier code')}
              placeholderTextColor={c['text.secondary']}
              value={handoverTo}
              onChangeText={setHandoverTo}
            />
            {button(tr('Serah terima', 'Hand over'), () => {
              const to = handoverTo.trim().toUpperCase();
              if (!to) return;
              const diff = Math.abs(countedTotal - expected);
              const send = (approval?: string) => {
                run(async (d) => {
                  const opened = await shiftEvent(d, shift.id);
                  const counted = Object.fromEntries(
                    Object.entries(count).filter(([, v]) => Number(v) > 0),
                  );
                  await record(
                    d,
                    'shift.handover',
                    {
                      shift: shift.id,
                      to,
                      counted,
                      countedTotal: String(countedTotal),
                      expected: String(expected),
                      ...(approval ? { approval } : {}),
                    },
                    shift.businessDate,
                    opened ? [opened] : [],
                    async () => {
                      await Promise.resolve();
                    },
                  );
                  await sync(d).catch(fail);
                  // Kasir berikutnya masuk dengan PIN-nya sendiri.
                  onDenied();
                });
              };
              if (diff > Number(settings?.tolerance ?? '0'))
                approve({
                  action: 'handover',
                  reference: shift.id,
                  amount: String(diff),
                  title: `${tr('Selisih', 'Difference')} ${money(diff)}`,
                  done: send,
                });
              else send();
            })}
          </View>
        )}
        {!!message && <Text style={styles.note}>{message}</Text>}
        {status}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {tabs}
      <PriceLookup
        local={local}
        token={token}
        device={did}
        permissionPrompt={permissionPrompt}
        colors={c}
        tr={tr}
        onDenied={onDenied}
        onAdd={(offer) => {
          setReceipt(undefined);
          dispatch({ type: 'add', offer, id: uuidv7() });
        }}
      />
      {cart.lines.map((l, i) => (
        <View key={l.id} style={styles.card}>
          <Text style={styles.label}>
            {l.name} · {l.unitCode}
          </Text>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel={tr('Jumlah', 'Quantity')}
              style={styles.input}
              keyboardType="decimal-pad"
              defaultValue={l.quantity}
              onEndEditing={(e) => {
                const q = e.nativeEvent.text.replace(',', '.');
                run(async () => {
                  await requote(l.id, q);
                });
              }}
            />
            <TextInput
              accessibilityLabel={tr('Diskon %', 'Discount %')}
              style={styles.input}
              keyboardType="decimal-pad"
              placeholder={tr('Diskon %', 'Discount %')}
              placeholderTextColor={c['text.secondary']}
              onEndEditing={(e) => {
                const value = e.nativeEvent.text.replace(',', '.') || '0';
                const before = cart;
                dispatch({
                  type: 'discount',
                  id: l.id,
                  discount: { kind: 'percent', value },
                  max: settings?.maxDiscount ?? '0',
                });
                if (
                  before.lines[i]?.discount.value !== value &&
                  Number(value) > Number(settings?.maxDiscount ?? '0')
                )
                  setMessage(tr('Diskon melebihi batas kasir.', 'Discount above cashier limit.'));
              }}
            />
            {button('×', () => {
              dispatch({ type: 'remove', id: l.id });
            })}
          </View>
          <Text style={styles.note}>
            {money(l.price)} × {l.quantity} = {money(totals?.lines[i]?.total ?? '0')}
            {l.override ? ` · ${tr('harga disetujui', 'approved price')}` : ''}
          </Text>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel={tr('Harga baru', 'New price')}
              style={styles.input}
              keyboardType="number-pad"
              placeholder={tr('Harga baru (Rp)', 'New price (Rp)')}
              placeholderTextColor={c['text.secondary']}
              value={prices[l.id] ?? ''}
              onChangeText={(v) => {
                setPrices((x) => ({ ...x, [l.id]: digits(v) }));
              }}
            />
            {button(tr('Ubah harga', 'Change price'), () => {
              const price = prices[l.id];
              if (!price) return;
              approve({
                action: 'price',
                reference: l.id,
                amount: price,
                title: `${l.name} ${money(price)}`,
                done: (approval) => {
                  dispatch({ type: 'override', id: l.id, price, approval });
                  setPrices((x) => ({ ...x, [l.id]: '' }));
                },
              });
            })}
          </View>
        </View>
      ))}
      {cart.lines.length > 0 && (
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={tr('Nama pelanggan', 'Customer name')}
            style={styles.input}
            placeholder={tr('Nama untuk parkir', 'Name for parking')}
            placeholderTextColor={c['text.secondary']}
            value={label}
            onChangeText={setLabel}
          />
          {button(tr('Parkir', 'Park'), () => {
            run(async (d) => {
              const queue = nextQueue(parked.map((x) => x.queue));
              await parkCart(d, label.trim() || `#${String(queue)}`, JSON.stringify(cart), queue);
              setParked(await parkedCarts(d));
              dispatch({ type: 'clear' });
              setLabel('');
              setMessage(`${tr('Diparkir nomor', 'Parked as')} ${String(queue)}`);
            });
          })}
          {button(tr('Batalkan', 'Void'), () => {
            if (!totals) return;
            const reason = label.trim();
            if (!reason) {
              setMessage(
                tr('Tulis alasan batal di kolom nama.', 'Write the void reason in the name field.'),
              );
              return;
            }
            const id = uuidv7();
            approve({
              action: 'void',
              reference: id,
              amount: totals.total,
              title: `${tr('Batal', 'Void')} ${money(totals.total)}`,
              done: (approval) => {
                run(async (d) => {
                  const opened = await shiftEvent(d, shift.id);
                  await record(
                    d,
                    'sales.cart.voided',
                    {
                      id,
                      shift: shift.id,
                      lines: cart.lines.map(
                        ({ id: lid, variant, unit, factor, quantity, price, discount }) => ({
                          id: lid,
                          variant,
                          unit,
                          factor,
                          quantity,
                          price,
                          discount,
                        }),
                      ),
                      total: totals.total,
                      reason,
                      approval,
                    },
                    shift.businessDate,
                    opened ? [opened] : [],
                    async () => {
                      await Promise.resolve();
                    },
                  );
                  dispatch({ type: 'clear' });
                  setLabel('');
                  await sync(d).catch(fail);
                });
              },
            });
          })}
        </View>
      )}
      {shortage && (
        <View style={styles.card}>
          <Text style={styles.note}>
            {shortage.name}: {tr('kurang', 'short by')} {shortage.quantity}
          </Text>
          {button(tr('Minta dari Gudang', 'Request from warehouse'), () => {
            run(async () => {
              await request(
                'identity/cashier/inventory',
                {
                  variant: shortage.variant,
                  action: requestStock(
                    uuidv7(),
                    shortage.variant,
                    shortage.quantity,
                    tr('Untuk keranjang', 'For a cart'),
                  ),
                },
                token,
                did,
              );
              setShortage(undefined);
              setMessage(
                tr(
                  'Permintaan terkirim. Parkir keranjang sambil menunggu.',
                  'Requested. Park the cart while waiting.',
                ),
              );
            });
          })}
        </View>
      )}
      {parked.map((x) => (
        <View key={x.queue} style={styles.row}>
          <Text style={styles.note}>
            {String(x.queue)} · {x.name}
          </Text>
          {button(tr('Lanjutkan', 'Resume'), () => {
            run(async (d) => {
              const row = await takeParked(d, x.queue);
              if (row) dispatch({ type: 'restore', cart: JSON.parse(row.cart) as Cart });
              setParked(await parkedCarts(d));
            });
          })}
        </View>
      ))}
      {totals && (
        <View style={styles.card}>
          <Text style={styles.note}>
            Subtotal {money(totals.subtotal)} · {tr('Diskon', 'Discount')}{' '}
            {money(Number(totals.lineDiscount) + Number(totals.orderDiscount))}
          </Text>
          <Text style={styles.note}>
            {tr('Layanan', 'Service')} {money(totals.service)} · {tr('Pajak', 'Tax')}{' '}
            {money(totals.tax)}
          </Text>
          <Text style={styles.big}>Total {money(totals.total)}</Text>
          <TextInput
            accessibilityLabel={tr('Uang diterima', 'Cash received')}
            style={styles.input}
            keyboardType="number-pad"
            placeholder={tr('Uang diterima (Rp)', 'Cash received (Rp)')}
            placeholderTextColor={c['text.secondary']}
            value={tendered}
            onChangeText={(v) => {
              setTendered(digits(v));
            }}
          />
          <View style={styles.row}>
            {button(tr('Uang pas', 'Exact'), () => {
              setTendered(totals.total);
            })}
            {['50000', '100000'].map((v) =>
              button(money(v), () => {
                setTendered(v);
              }),
            )}
          </View>
          <Text style={styles.label}>
            {tr('Kembalian', 'Change')} {change >= 0 ? money(change) : '—'}
          </Text>
          {button(
            tr('Bayar tunai', 'Pay cash'),
            () => {
              pay();
            },
            true,
          )}
        </View>
      )}
      {!!invalid && <Text style={styles.note}>{invalid}</Text>}
      {receipt &&
        button(tr('Bagikan struk', 'Share receipt'), () => {
          share(receipt.printout);
        })}
      {receipts.slice(0, 10).map((x) => (
        <View key={x.receipt} style={styles.row}>
          <Text style={styles.note}>
            {x.receipt} · {money(x.total)}
          </Text>
          {x.printout &&
            button(tr('Bagikan ulang', 'Share again'), () => {
              share(x.printout ?? '');
            })}
        </View>
      ))}
      {receipt && (
        <View style={styles.card}>
          <Text style={styles.label}>
            {tr('Struk', 'Receipt')} {receipt.number}
          </Text>
          <Text style={styles.note}>
            Total {money(receipt.totals.total)} · {tr('Kembalian', 'Change')}{' '}
            {money(receipt.change)}
          </Text>
        </View>
      )}
      {!!message && <Text style={styles.note}>{message}</Text>}
      {status}
    </View>
  );
}
