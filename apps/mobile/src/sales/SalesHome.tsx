import { useEffect, useReducer, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileTheme } from '@pos/design-tokens';
import { calculateCart, searchItems, type CartTotals } from '@pos/business-logic';
import { inventorySchema, offerSchema } from '@pos/contracts';
import { PriceLookup } from '../PriceLookup';
import { request, Unreachable, type Binding } from '../terminal';
import { cartReducer, emptyCart, toCartInput, type Cart } from './cart';
import { formatReceipt, nextQueue } from './receipt';
import { requestStock } from '../stock';
import {
  nextReceipt,
  parkCart,
  parkedCarts,
  pendingSales,
  record,
  shiftEvent,
  takeParked,
} from './db';
import { uuidv7 } from './uuid';
import { canSell, localAvailable, stockDecision } from './offline';
import { jakartaDate, type Register } from './register';

type Props = {
  reg: Register;
  binding: Binding;
  validUntil?: number | undefined;
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  onDenied: () => void;
  permissionPrompt: (open: boolean) => void;
};
const money = (v: string | number) => 'Rp' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const digits = (v: string) => v.replace(/\D/g, '');

/** Layar Jual. Tampilan dirombak sesuai frame Jual (Ponsel) pada tahap berikutnya. */
export function SalesHome({
  reg,
  binding,
  validUntil,
  colors: c,
  tr,
  onDenied,
  permissionPrompt,
}: Props) {
  const {
    db,
    server,
    settings,
    shift,
    catalog,
    busy,
    message,
    setMessage,
    run,
    sync,
    fail,
    approve,
    parked,
    setParked,
    receipts,
    refreshReceipts,
    cartRef,
  } = reg;
  const token = reg.token;
  const did = binding.did;
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  const [label, setLabel] = useState('');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [shortage, setShortage] = useState<{ variant: string; quantity: string; name: string }>();
  const [tendered, setTendered] = useState('');
  const [receipt, setReceipt] = useState<{
    number: string;
    totals: CartTotals;
    change: string;
    printout: string;
  }>();
  useEffect(() => {
    cartRef.current = cart;
  }, [cart, cartRef]);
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
      await refreshReceipts(d, shift);
      setShortage(undefined);
      dispatch({ type: 'clear' });
      setTendered('');
      await sync(d).catch(fail);
    });
  }
  if (!db || !server || !shift) return null;
  const share = (text: string) => {
    Share.share({ message: text }).catch(fail);
  };
  return (
    <View style={styles.wrap}>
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
    </View>
  );
}
