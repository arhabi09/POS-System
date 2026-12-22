import { calculateCart, type SnapshotItem } from '@pos/business-logic';
import { openSalesDb, record, writeLocal, nextReceipt } from './db';
import { uuidv7 } from './uuid';
import { cartReducer, emptyCart, toCartInput } from './cart';
import { catalogView, findBarcode } from './catalog';
import { formatReceipt } from './receipt';
export async function benchmark() {
  if (!__DEV__) throw Error('Development only');
  const db = await openSalesDb('pilot-benchmark');
  const items: SnapshotItem[] = Array.from({ length: 10000 }, (_, i) => ({
    variantId: uuidv7(),
    sku: String(i),
    name: 'Kopi ' + String(i),
    variant: 'Default',
    category: 'F&B',
    units: [
      {
        code: 'PCS',
        internal: String(i),
        supplier: [],
        unit: uuidv7(),
        price: '12500',
        rules: [],
        factor: '1',
      },
    ],
  }));
  const day = new Date().toISOString().slice(0, 10);
  const outlet = uuidv7(),
    shift = uuidv7(),
    cashier = uuidv7();
  const view = catalogView(items, [], { date: day, query: '', category: null, outlet });
  const add: number[] = [],
    pay: number[] = [];
  const settings = { taxRate: '0', serviceRate: '0', taxIncluded: false };
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    const hit = findBarcode(items, String(9999 - i * 83));
    const offer = view.tiles[Number(hit?.item.sku)]?.offers[0];
    if (!offer) throw Error('SKU');
    const cart = cartReducer(emptyCart, { type: 'add', offer, id: uuidv7() });
    const totals = calculateCart(toCartInput(cart, settings));
    add.push(performance.now() - start);
    const t = performance.now(),
      id = uuidv7();
    let receipt = '';
    await writeLocal(db, async (tx) => {
      receipt = 'TEST-' + String(await nextReceipt(tx, day, 0));
    });
    const payment = { tendered: totals.total, change: '0' };
    const printout = formatReceipt({
      business: 'Pilot',
      outlet,
      number: receipt,
      time: day,
      lines: cart.lines.map((l) => ({ ...l, discount: '0', total: totals.total })),
      ...payment,
      subtotal: totals.subtotal,
      total: totals.total,
      service: '0',
      tax: '0',
      discount: '0',
    });
    await record(
      db,
      'sales.order.completed',
      {
        id,
        shift,
        receipt,
        cashier,
        lines: cart.lines.map(({ id, variant, unit, price, quantity, discount, factor }) => ({
          id,
          variant,
          unit,
          price,
          quantity,
          discount,
          factor,
        })),
        discount: cart.discount,
        ...settings,
        totals,
        payment,
      },
      day,
      [],
      async (tx) => {
        await tx.runAsync(
          'INSERT INTO sales(id,shift,receipt,total,payload,created,printout) VALUES(?,?,?,?,?,?,?)',
          id,
          shift,
          receipt,
          totals.total,
          JSON.stringify(cart),
          day,
          printout,
        );
      },
    );
    pay.push(performance.now() - t);
  }
  const p95 = (v: number[]) => v.sort((a, b) => a - b)[94]?.toFixed(2);
  return '10.000 SKU · 100 · p95 (ms) ' + String(p95(add)) + ' / ' + String(p95(pay));
}
