import { writeLocal } from '../sales/db';
import { useState } from 'react';
import {
  incrementQuantity,
  baseQuantity,
  addQuantity,
  stockShortage,
  canonicalJson,
  promotionalCart,
  searchItems,
  type CartTotals,
} from '@pos/business-logic';
import { inventorySchema, offerSchema, type Offer } from '@pos/contracts';
import { vault, request, Unreachable, type Binding } from '../terminal';
import { toCartInput, type Cart, type CartLine } from './cart';
import { formatReceipt, nextQueue } from './receipt';
import { requestStock } from '../stock';
import {
  type SalesDb,
  meta,
  openShiftLocal,
  setMeta,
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
import { money } from '../ui/format';

import { directory } from './customers';
import { creditDecision, validDueDate, type CreditChoice } from './credit';

const digits = (v: string) => v.replace(/\D/g, '');
export type DigitalChoice = {
  kind: 'digital';
  cash?: string;
  change?: string;
  transfer?: { id: string; method: string; version: number; reference: string; confirmed: boolean };
  report?: {
    method: string;
    version: number;
    reference: string;
    issuedAt: string;
    expiresAt: string;
    confirmed: boolean;
    id: string;
  };
};
export type Paid = {
  number: string;
  totals: CartTotals;
  change: string;
  printout: string;
  credit?: CreditChoice | DigitalChoice;
};
export type Shortage = { variant: string; quantity: string; name: string };

/**
 * Aksi penjualan di atas keranjang bersama: harga ulang, cek stok, bayar tunai, parkir, batal,
 * ubah harga berizin dan permintaan Gudang. Tampilan ada di layar Jual dan Bayar.
 */
export function useSale(
  reg: Register,
  binding: Binding,
  validUntil: number | undefined,
  authorize: () => Promise<void>,
  autoOpening?: string,
) {
  const { db, server, settings, shift, catalog, run, sync, fail, approve, parked, setParked } = reg;
  const { cart, dispatch, token, did } = reg;
  const tr = reg.tr;
  const [shortage, setShortage] = useState<Shortage>();
  const [tendered, setTendered] = useState('');
  const [receipt, setReceipt] = useState<Paid>();
  async function beginSale(d: SalesDb) {
    await authorize();
    let shift = reg.shift;
    if (autoOpening !== undefined && (!shift || shift.businessDate !== jakartaDate())) {
      if (shift) await d.runAsync("UPDATE shifts SET status='closed' WHERE id=?", shift.id);
      shift = await openShiftLocal(
        d,
        jakartaDate(),
        (await meta(d, 'lastPhysical')) ?? autoOpening,
      );
      reg.setShift(shift);
    }
    if (!shift) throw Error(tr('Buka shift dahulu.', 'Open a shift first.'));

    return shift;
  }
  async function kitchenSale() {
    if (!db) throw Error(tr('Kasir belum siap.', 'Register is not ready.'));
    await beginSale(db);
    await sync(db);
  }
  const date = autoOpening !== undefined ? jakartaDate() : (shift?.businessDate ?? jakartaDate());
  const promos = cart.lines.flatMap((l) => {
    if (l.incidental) return [];
    const rule = server?.promotions?.find(
      (r) =>
        r.variant === l.variant &&
        r.unit === l.unit &&
        r.enabled &&
        r.start <= date &&
        r.end >= date,
    );
    return rule ? [{ ...rule, lineId: l.id }] : [];
  });
  let totals: CartTotals | undefined;
  let invalid = '';
  if (settings && cart.lines.length)
    try {
      totals = promotionalCart(toCartInput(cart, settings), promos).totals;
    } catch {
      invalid = tr('Periksa kombinasi promo dan diskon.', 'Check promotions and discounts.');
    }
  const change = totals ? Number(digits(tendered) || '0') - Number(totals.total) : 0;
  const today = jakartaDate();
  const local = (query: string, quantity: string) =>
    catalog ? searchItems(catalog.items, query, quantity, binding.oid, today) : [];
  type Sold = { sku: string; variant: string; unit: string };
  const matching = (offers: Offer[], s: Sold) =>
    offers.find((o) => o.variantId === s.variant && o.unitId === s.unit);
  /** Harga satuan untuk jumlah tertentu, termasuk harga grosir. */
  async function priceFor(s: Sold, quantity: string) {
    let offers;
    if (catalog?.items.length || !token) offers = local(s.sku, quantity);
    else
      try {
        offers = offerSchema
          .array()
          .parse(await request('identity/cashier/catalog', { query: s.sku, quantity }, token, did));
      } catch (err) {
        if (!(err instanceof Unreachable)) throw err;
        offers = local(s.sku, quantity);
      }
    const hit = matching(offers, s);
    if (!hit) throw new Error(tr('Harga tidak ditemukan.', 'Price not found.'));
    return hit.price;
  }
  async function requote(id: string, quantity: string) {
    const line = cart.lines.find((l) => l.id === id);
    if (!line || !(Number(quantity) > 0)) return;
    const price = line.incidental || line.override ? line.price : await priceFor(line, quantity);
    dispatch({ type: 'quantity', id, quantity, price });
  }
  /** Harga dari katalog perangkat untuk pratinjau; memakai harga yang diketahui bila tidak ada. */
  const linePrice = (l: CartLine) => (quantity: string) =>
    l.incidental || l.override ? l.price : (matching(local(l.sku, quantity), l)?.price ?? l.price);
  const offerPrice = (o: Offer) => (quantity: string) =>
    matching(local(o.sku, quantity), { sku: o.sku, variant: o.variantId, unit: o.unitId })?.price ??
    o.price;

  /** INV-05: blokir penjualan bila stok Toko kurang, selama server dapat dihubungi. */
  /** True bila ada baris yang melebihi stok Toko; kekurangannya ditawarkan untuk diminta. */
  async function checkStock(): Promise<boolean> {
    const need = new Map<string, string>();
    for (const l of cart.lines)
      if (!l.incidental)
        need.set(
          l.variant,
          addQuantity(need.get(l.variant) ?? '0', baseQuantity(l.factor, l.quantity)),
        );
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
        item = left === undefined ? undefined : { name, store: { available: left } };
      }
      const missing = item ? stockShortage(qty, item.store.available) : '0';
      if (item && missing !== '0') {
        setShortage({
          variant,
          quantity: missing,
          name: item.name,
        });
        return true;
      }
    }
    return false;
  }

  const orderLines = () =>
    cart.lines.map(
      ({ id: lid, variant, unit, factor, quantity, price, discount, override, incidental }) => ({
        incidental,
        id: lid,
        promotion: promos.find((r) => r.lineId === lid)?.id,
        variant,
        unit,
        factor,
        quantity,
        price,
        discount,
        ...(override ? { override } : {}),
      }),
    );
  async function replacement() {
    if (!db || !server || !settings || !shift || !totals || !token)
      throw Error('Periksa keranjang dan shift.');
    const day = shift.businessDate;
    let seq = 0,
      deviceSeq = 0;
    await writeLocal(db, async (tx) => {
      seq = await nextReceipt(tx, day, server.lastReceipt);
      deviceSeq = Number((await meta(tx, 'device_seq')) ?? '0') + 1;
      await setMeta(tx, 'device_seq', String(deviceSeq));
    });
    const payload = {
      id: uuidv7(),
      shift: shift.id,
      receipt:
        settings.outletCode +
        '-' +
        settings.registerCode +
        '-' +
        day.slice(2).replace(/-/g, '') +
        '-' +
        String(seq).padStart(4, '0'),
      cashier: server.cashier,
      lines: orderLines(),
      discount: cart.discount,
      serviceRate: settings.serviceRate,
      taxRate: settings.taxRate,
      taxIncluded: settings.taxIncluded,
      totals,
      payment: { tendered: totals.total, change: '0' },
    };
    return {
      eventId: uuidv7(),
      deviceSeq,
      businessDate: day,
      occurredAt: new Date().toISOString(),
      type: 'sales.order.completed',
      payload,
      payloadHash: await vault.sha256(canonicalJson(payload)),
      dependsOn: [],
    };
  }
  function pay(
    choice?: CreditChoice | DigitalChoice,
    id = uuidv7(),
    stockApproval?: string,
    creditApproval?: string,
  ) {
    run(async (d) => {
      if (!server || !settings || !totals) return;
      if (reg.ended)
        throw new Error(
          tr(
            'Shift ini sudah ditutup. Hitung kas dan buka shift baru.',
            'This shift was closed. Count the cash and open a new shift.',
          ),
        );
      if (!choice && change < 0) throw new Error(tr('Uang tunai kurang.', 'Cash is not enough.'));
      if (!canSell(validUntil, Date.now()))
        throw new Error(
          tr(
            'Sesi offline sudah lewat 24 jam. Masuk online untuk berjualan lagi.',
            'Offline session expired after 24 hours. Sign in online to sell again.',
          ),
        );
      const decision = stockApproval
        ? 'allow'
        : stockDecision(settings.stockPolicy, await checkStock());
      if (decision === 'block')
        throw new Error(
          tr(
            'Stok Toko tidak cukup. Minta dari Gudang dulu.',
            'Not enough store stock. Request from warehouse first.',
          ),
        );
      if (decision === 'approve') {
        approve({
          action: 'stock',
          reference: id,
          amount: totals.total,
          title: tr('Jual melebihi stok Toko', 'Sell beyond store stock'),
          done: (approval) => {
            pay(choice, id, approval, creditApproval);
          },
        });
        return;
      }
      let credit;
      if (choice?.kind === 'digital')
        credit = {
          kind: choice.kind,
          ...(choice.report ? { report: choice.report } : {}),
          ...(choice.transfer ? { transfer: choice.transfer } : {}),
        };
      else if (choice) {
        if (!validDueDate(choice.dueDate, jakartaDate()) || Number(totals.total) <= 0)
          throw new Error(tr('Periksa total dan jatuh tempo.', 'Check total and due date.'));
        const { people, offline } = await directory(d, token, did);
        const customer = people.find((p) => p.id === choice.customer.id);
        if (!customer)
          throw new Error(tr('Pilih ulang pelanggan.', 'Please select the customer again.'));
        const result = creditDecision(
          { ...choice, customer },
          totals.total,
          offline,
          creditApproval,
        );
        if ('excess' in result) {
          approve({
            action: 'credit',
            reference: id,
            amount: totals.total,
            title: customer.name + ' · ' + tr('kelebihan ', 'over by ') + money(result.excess),
            done: (approval) => {
              pay(choice, id, stockApproval, approval);
            },
          });
          return;
        }
        credit = result;
      }
      const shift = await beginSale(d);
      const date = shift.businessDate;
      let seq = 0;
      await writeLocal(d, async (tx) => {
        seq = await nextReceipt(tx, date, server.lastReceipt);
      });
      const number = `${settings.outletCode}-${settings.registerCode}-${date.slice(2).replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;
      const paid = choice
        ? {
            tendered: choice.kind === 'digital' ? (choice.cash ?? '0') : '0',
            change: choice.kind === 'digital' ? (choice.change ?? '0') : '0',
          }
        : { tendered: digits(tendered), change: String(change) };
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
        ...(choice?.kind === 'digital'
          ? { credit: choice }
          : choice
            ? { credit: { ...choice, customer: choice.customer.name } }
            : {}),
      });
      await record(
        d,
        'sales.order.completed',
        {
          id,
          shift: shift.id,
          receipt: number,
          cashier: server.cashier,
          lines: orderLines(),
          discount: cart.discount,
          serviceRate: settings.serviceRate,
          taxRate: settings.taxRate,
          taxIncluded: settings.taxIncluded,
          totals,
          payment: paid,
          ...(stockApproval ? { stockApproval } : {}),
          ...(credit ? { credit } : {}),
        },
        date,
        opened ? [opened] : [],
        async (tx) => {
          await tx.runAsync(
            'INSERT INTO sales(id,shift,receipt,total,payload,created,printout,credit) VALUES(?,?,?,?,?,?,?,?)',
            id,
            shift.id,
            number,
            totals.total,
            JSON.stringify(cart),
            new Date().toISOString(),
            printout,
            choice?.kind ?? null,
          );
          if (choice?.kind === 'digital' && choice.report)
            await tx.runAsync(
              "DELETE FROM meta WHERE k LIKE 'active-qr:%' AND CASE WHEN json_valid(v) THEN json_extract(v,'$.order') END=?",
              id,
            );
          if (choice?.kind === 'digital' && Number(paid.tendered) > 0)
            await tx.runAsync(
              "INSERT INTO cash_movements(id,shift,direction,amount,reason,created) VALUES(?,?,'in',?,'Tunai campuran',?)",
              id,
              shift.id,
              String(Number(paid.tendered) - Number(paid.change)),
              new Date().toISOString(),
            );
          if (choice && choice.kind !== 'digital')
            await tx.runAsync(
              'UPDATE customers SET recent=? WHERE id=?',
              new Date().toISOString(),
              choice.customer.id,
            );
        },
      );
      setReceipt({
        number,
        totals,
        change: paid.change,
        printout,
        ...(choice ? { credit: choice } : {}),
      });
      await reg.refreshReceipts(d, shift);
      setShortage(undefined);
      dispatch({ type: 'clear' });
      setTendered('');
      await sync(d).catch(fail);
    });
  }

  const lineOf = (offer: Offer) =>
    cart.lines.find(
      (l) => !l.incidental && l.variant === offer.variantId && l.unit === offer.unitId,
    );
  /** Ubah jumlah baris; harga dihitung ulang untuk jumlah baru (harga grosir). */
  function setQuantity(id: string, quantity: string) {
    run(async () => {
      await requote(id, quantity);
    });
  }
  /**
   * Tambah dari grid atau pindaian. Baris yang sama dihitung ulang untuk jumlah baru (harga grosir);
   * gunakan snapshot lokal yang disegarkan saat sinkronisasi.
   */
  function add(offer: Offer) {
    setReceipt(undefined);
    const same = lineOf(offer);
    if (same) {
      run(async () => {
        await requote(same.id, incrementQuantity(same.quantity));
      });
      return;
    }
    if (catalog?.items.length || !token) {
      dispatch({ type: 'add', offer, id: uuidv7() });
      return;
    }
    run(async () => {
      let fresh = offer;
      try {
        const offers = offerSchema
          .array()
          .parse(
            await request(
              'identity/cashier/catalog',
              { query: offer.sku, quantity: '1' },
              token,
              did,
            ),
          );
        fresh =
          offers.find((o) => o.variantId === offer.variantId && o.unitId === offer.unitId) ?? offer;
      } catch (err) {
        if (!(err instanceof Unreachable)) throw err;
      }
      dispatch({ type: 'add', offer: fresh, id: uuidv7() });
    });
  }
  /** Tambah barang dengan jumlah yang diketik; baris yang sudah ada diganti jumlahnya. */
  function addQuantityOf(offer: Offer, quantity: string) {
    setReceipt(undefined);
    run(async () => {
      const same = lineOf(offer);
      if (same) {
        await requote(same.id, quantity);
        return;
      }
      const sold = { sku: offer.sku, variant: offer.variantId, unit: offer.unitId };
      const price = await priceFor(sold, quantity);
      dispatch({ type: 'add', offer, id: uuidv7(), quantity, price });
    });
  }
  function park(label: string) {
    run(async (d) => {
      const queue = nextQueue(parked.map((x) => x.queue));
      await parkCart(d, label.trim() || `#${String(queue)}`, JSON.stringify(cart), queue);
      setParked(await parkedCarts(d));
      dispatch({ type: 'clear' });
      reg.setMessage(`${tr('Diparkir nomor', 'Parked as')} ${String(queue)}`);
    });
  }
  function resume(queue: number) {
    run(async (d) => {
      const row = await takeParked(d, queue);
      if (row) dispatch({ type: 'restore', cart: JSON.parse(row.cart) as Cart });
      setParked(await parkedCarts(d));
    });
  }
  /** Batalkan keranjang yang belum dibayar: alasan dan persetujuan supervisor. */
  function voidCart(reason: string, onDone: () => void) {
    if (!totals || !shift) return;
    const total = totals.total;
    const id = uuidv7();
    const lines = cart.lines.map(
      ({ id: lid, variant, unit, factor, quantity, price, discount }) => ({
        id: lid,
        variant,
        unit,
        factor,
        quantity,
        price,
        discount,
      }),
    );
    approve({
      action: 'void',
      reference: id,
      amount: total,
      title: `${tr('Batal', 'Void')} ${money(total)}`,
      done: (approval) => {
        run(async (d) => {
          const opened = await shiftEvent(d, shift.id);
          await record(
            d,
            'sales.cart.voided',
            { id, shift: shift.id, lines, total, reason, approval },
            shift.businessDate,
            opened ? [opened] : [],
            async () => {
              await Promise.resolve();
            },
          );
          dispatch({ type: 'clear' });
          onDone();
          await sync(d).catch(fail);
        });
      },
    });
  }
  function overridePrice(id: string, name: string, price: string) {
    approve({
      action: 'price',
      reference: id,
      amount: price,
      title: `${name} ${money(price)}`,
      done: (approval) => {
        dispatch({ type: 'override', id, price, approval });
      },
    });
  }
  function requestShortage() {
    if (!shortage) return;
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
      reg.setMessage(
        tr(
          'Permintaan terkirim. Parkir keranjang sambil menunggu.',
          'Requested. Park the cart while waiting.',
        ),
      );
    });
  }
  return {
    kitchenSale,
    cart,
    dispatch,
    totals,
    invalid,
    change,
    tendered,
    setTendered,
    receipt,
    setReceipt,
    shortage,
    local,
    add,
    addQuantityOf,
    lineOf,
    linePrice,
    offerPrice,
    setQuantity,
    pay,
    replacement,
    park,
    resume,
    voidCart,
    overridePrice,
    requestShortage,
  };
}
export type Sale = ReturnType<typeof useSale>;
