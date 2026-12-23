import type { EntityManager } from 'typeorm';
import type {
  Recipe,
  KitchenCommand,
  KitchenView,
  MenuItem,
  Bill,
  KitchenLine,
  BatchResult,
  Ingredient,
  DiningTable,
} from '@pos/contracts';
import { randomUUID } from 'node:crypto';
import { allocate } from '@pos/backend-production';
import { calculateCart } from '@pos/business-logic';
import { active, check, expand, validate, split, round } from '../domain/recipe.js';

type Actor = { tid: string; oid: string; mid: string };
export type Motion = Ingredient & {
  id: string;
  kind: 'kitchen_hold' | 'kitchen_release' | 'kitchen_waste' | 'produce' | 'material' | 'sale';
  location: 'store' | 'warehouse';
  value: number;
  source?: string;
};
type Hooks = {
  stock: (actions: Motion[], date: string, reason: string) => Promise<number[]>;
  overhead: (id: string, date: string, amount: number) => Promise<void>;
  pay: (
    bill: Bill,
    date: string,
    id: string,
    amount: number,
    final: boolean,
    change: number,
  ) => Promise<void>;
};
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
export async function recipes(db: EntityManager, oid: string) {
  const rows = await db.query<{ command: Recipe }[]>(
    "SELECT command FROM fnb.actions WHERE outlet_id=$1 AND command->>'type'='recipe' ORDER BY command->>'effective' DESC",
    [oid],
  );
  return rows.map((x) => x.command);
}
export function catalog(db: EntityManager, oid: string) {
  return db.query<MenuItem[]>(
    `SELECT v.id variant,p.name||case when v.name='' then '' else ' · '||v.name end name,v.sku,v.base_unit_id unit,u.code label,coalesce(pp.price,0)::float8 price,p.is_stock_tracked tracked,p.is_sellable AND pp.price IS NOT NULL sellable,
 coalesce(b.physical-b.reserved-b.damaged,0)::float8 available,coalesce(a.amount/nullif(a.transit+(select sum(physical) from inventory.inventory_balances where warehouse_id=w.id and variant_id=v.id),0),0)::float8 cost,
 (select jsonb_agg(jsonb_build_object('name',cu.code,'factor',pu.factor)) from catalog.product_units pu join catalog.units cu on cu.id=pu.unit_id where pu.variant_id=v.id and pu.is_active) units
 FROM catalog.product_variants v JOIN catalog.products p ON p.id=v.product_id JOIN catalog.units u ON u.id=v.base_unit_id JOIN core.warehouses w ON w.outlet_id=$1
 LEFT JOIN pricing.product_prices pp ON pp.variant_id=v.id AND pp.unit_id=v.base_unit_id
 LEFT JOIN inventory.stock_assets a ON a.variant_id=v.id AND a.warehouse_id=w.id LEFT JOIN inventory.inventory_balances b ON b.variant_id=v.id AND b.warehouse_id=w.id AND b.location='store'
 WHERE v.is_active AND p.is_active ORDER BY p.name,v.sku`,
    [oid],
  );
}
export async function view(
  db: EntityManager,
  oid: string,
  manager: boolean,
  date = today(),
  openOnly = false,
): Promise<KitchenView> {
  const list = await recipes(db, oid),
    tree = active(list, date),
    menu = await catalog(db, oid);
  for (const m of menu) {
    if (!manager) delete m.cost;
    if (tree.has(m.variant)) {
      try {
        const estimate = expand(tree, menu, m.variant, 1, [], true);
        m.capacity = estimate.capacity;
        m.limiting = estimate.limit;
        if (manager) m.estimated = estimate.standard;
      } catch {
        m.capacity = 0;
      }
    }
  }
  const tables = await db.query<{ command: DiningTable }[]>(
    `SELECT DISTINCT ON(command->>'number') command FROM fnb.actions WHERE outlet_id=$1 AND command->>'type'='table' ORDER BY command->>'number',created DESC`,
    [oid],
  );
  const bills = await db.query<{ body: Bill }[]>(
    `SELECT body FROM fnb.bills WHERE outlet_id=$1 AND ($2 OR body->>'status'='open') ORDER BY body->>'opened' DESC`,
    [oid, manager && !openOnly],
  );
  if (manager && !openOnly) {
    // HPP mengikuti koreksi setelah pesanan dibayar.
    const costs = await db.query<{ item: string; cost: number }[]>(
      `SELECT c.item,sum(-m.amount)::float8 cost FROM fnb.consumption c JOIN inventory.valued_movements m ON m.id=c.movement
 WHERE c.item=ANY($1::uuid[]) GROUP BY c.item`,
      [bills.flatMap((b) => b.body.items.map((i) => i.id))],
    );
    const byItem = new Map(costs.map((x) => [x.item, round(x.cost)]));
    for (const b of bills)
      for (const i of b.body.items) {
        const cost = byItem.get(i.id);
        if (cost !== undefined) i.cost = cost;
      }
  }
  if (!manager)
    for (const b of bills)
      for (const i of b.body.items) {
        delete i.cost;
        delete i.standard;
      }
  const batches =
    manager && !openOnly
      ? await db.query<{ body: BatchResult }[]>(
          "SELECT body FROM production.results WHERE outlet_id=$1 ORDER BY body->>'date' DESC",
          [oid],
        )
      : [];
  const corrected = new Map(
    (
      await batchCosts(
        db,
        batches.map((b) => b.body.id),
      )
    ).map((b) => [b.id, b]),
  );
  for (const b of batches) {
    const next = corrected.get(b.body.id);
    if (next) Object.assign(b.body, { cost: next.cost, actual: next.actual, values: next.values });
  }
  return {
    date,
    menu,
    recipes: manager ? list : [...tree.values()],
    tables: tables.map((x) => x.command),
    bills: bills.map((x) => x.body),
    batches: batches.map((x) => x.body),
  };
}
type BatchMove = {
  source: string;
  id: string;
  kind: 'material' | 'produce';
  variant: string;
  value: number;
};
/** Nilai batch menurut mutasi bahan dan hasil terkini. Batch tanpa hubungan mutasi dilewati. */
async function batchCosts(db: EntityManager, ids: string[]) {
  if (!ids.length) return [];
  const moves = await db.query<BatchMove[]>(
    `SELECT source,id,kind,variant_id variant,abs(amount)::float8 value FROM inventory.valued_movements
 WHERE source=ANY($1::uuid[]) AND kind IN ('material','produce')`,
    [ids],
  );
  const rows = await db.query<{ body: BatchResult }[]>(
    'SELECT body FROM production.results WHERE id=ANY($1::uuid[])',
    [[...new Set(moves.map((m) => m.source))]],
  );
  return rows.map(({ body }) => {
    const own = moves.filter((m) => m.source === body.id);
    const find = (kind: BatchMove['kind'], variant: string) =>
      own.find((m) => m.kind === kind && m.variant === variant);
    const actual = body.inputs.map((x) => find('material', x.variant)?.value ?? 0);
    return {
      id: body.id,
      body,
      actual,
      cost: round(actual.reduce((n, x) => n + x, body.overhead)),
      values: body.outputs.map((o) => find('produce', o.variant)?.value ?? 0),
      movements: body.outputs.map((o) => find('produce', o.variant)?.id),
    };
  });
}
/** Alokasikan ulang biaya bahan terkoreksi ke hasil batch. Kerugian tidak melebihi biaya baru. */
export async function batchOutputs(db: EntityManager, ids: string[]) {
  return (await batchCosts(db, ids)).flatMap((b) => {
    const values = allocate(b.cost, { ...b.body, loss: Math.min(b.body.loss, b.cost) });
    return b.body.outputs.flatMap((o, i) => {
      const movement = b.movements[i];
      return movement
        ? [{ movement, variant: o.variant, date: b.body.date, amount: (values[i] ?? 0).toFixed(4) }]
        : [];
    });
  });
}
const discount = { kind: 'amount' as const, value: '0' };
export function cart(b: Bill) {
  const input = {
    lines: b.items.map((i) => ({
      id: i.id,
      variant: i.variant,
      unit: i.unit,
      quantity: String(i.qty),
      price: String(i.price),
      factor: '1',
      discount,
    })),
    discount,
    serviceRate: b.serviceRate,
    taxRate: b.taxRate,
    taxIncluded: b.taxIncluded,
  };
  return { ...input, totals: calculateCart(input) };
}
function update(b: Bill) {
  const t = cart(b).totals;
  b.total = Number(t.total);
  check(b.total > 0 && Number.isSafeInteger(b.total), 'Total tagihan tidak valid.');
  for (const [n, i] of b.items.entries()) {
    i.total = Number(t.lines[n]?.total);
    i.net = Number(t.lines[n]?.net);
  }
  b.parts = [{ amount: b.total, items: b.items.map((i) => i.id), paid: false }];
}
function motion(
  x: Ingredient,
  kind: Motion['kind'],
  value = 0,
  location: Motion['location'] = 'store',
): Motion {
  return { ...x, id: randomUUID(), kind, location, value };
}
export async function consume(
  db: EntityManager,
  tid: string,
  lines: Pick<KitchenLine, 'ingredients' | 'id' | 'versions' | 'cost'>[],
  stock: Hooks['stock'],
  date: string,
  reason: string,
) {
  const moves = lines.flatMap((i) =>
    i.ingredients.map((x) => ({ line: i, action: motion(x, 'sale') })),
  );
  const costs = await stock(
    moves.map((m) => m.action),
    date,
    reason,
  );
  for (const [n, m] of moves.entries()) {
    m.line.cost = round((m.line.cost ?? 0) + (costs[n] ?? 0));
    await db.query('INSERT INTO fnb.consumption VALUES($1,$2,$3,$4)', [
      tid,
      m.action.id,
      m.line.id,
      m.line.versions,
    ]);
  }
}
export async function execute(
  db: EntityManager,
  a: Actor,
  c: KitchenCommand,
  h: Hooks,
  register?: string,
) {
  const { tid, oid, mid } = a;
  check(db.queryRunner?.isTransactionActive, 'Transaksi wajib aktif.');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,66))', [oid]);
  const [seen] = await db.query<{ same: boolean }[]>(
    'SELECT actor=$2 AND outlet_id=$3 AND command=$4::jsonb same FROM fnb.actions WHERE id=$1',
    [c.id, mid, oid, c],
  );
  if (seen) {
    check(seen.same, 'ID tindakan sudah digunakan.');
    return;
  }
  const save = async () => {
    await db.query(
      'INSERT INTO fnb.actions(tenant_id,id,outlet_id,actor,command) VALUES($1,$2,$3,$4,$5)',
      [tid, c.id, oid, mid, c],
    );
  };
  if (c.type === 'recipe') {
    const menu = await catalog(db, oid),
      list = await recipes(db, oid);
    check(
      menu.some((x) => x.variant === c.variant && (c.mode === 'batch' ? x.tracked : x.sellable)),
      'Varian menu tidak sesuai.',
    );
    validate(list, c);
    for (const x of [...c.materials, ...c.options.flatMap((o) => o.changes)])
      check(
        menu.some((m) => m.variant === x.variant),
        'Bahan tidak tersedia.',
      );
    for (const date of new Set([
      c.effective,
      ...list.filter((r) => r.effective >= c.effective).map((r) => r.effective),
    ])) {
      const tree = active([...list, c], date);
      for (const x of c.materials) expand(tree, menu, x.variant, x.qty, [], true);
    }
    await save();
    return;
  }
  if (c.type === 'table') {
    const busy = await db.query<unknown[]>(
      "SELECT 1 FROM fnb.bills WHERE outlet_id=$1 AND body->>'status'='open' AND body->>'table'=$2",
      [oid, c.number],
    );
    check(!busy.length || c.status === 'Kosong', 'Meja masih terisi.');
    await save();
    return;
  }
  if (c.type === 'batch') {
    if (c.recipe) {
      const output = c.outputs[0];
      check(output, 'Hasil tidak tersedia.');
      const plan = active(await recipes(db, oid), c.date).get(output.variant);
      check(
        plan?.mode === 'batch' && plan.id === c.recipe,
        'Periksa versi resep pada tanggal produksi.',
      );
      check(
        plan.materials.length === c.inputs.length &&
          plan.materials.every(
            (m, i) =>
              m.variant === c.inputs[i]?.variant &&
              round(m.qty * output.target) === c.inputs[i].standard,
          ),
        'Standar harus sesuai dengan target dan versi resep.',
      );
    }
    check(
      c.date <= today() && !c.inputs.some((i) => c.outputs.some((o) => i.variant === o.variant)),
      'Periksa tanggal atau varian hasil produksi.',
    );
    await save();
    const actual = await h.stock(
      c.inputs.map((x) => ({ ...motion(x, 'material', 0, c.location), source: c.id })),
      c.date,
      c.name,
    );
    const cost = round(actual.reduce((x, y) => x + y, c.overhead)),
      values = allocate(cost, c);
    await h.stock(
      c.outputs.flatMap((o, i) =>
        o.qty ? [{ ...motion(o, 'produce', values[i]), source: c.id }] : [],
      ),
      c.date,
      c.name,
    );
    if (c.overhead) await h.overhead(c.id, c.date, c.overhead);
    await db.query('INSERT INTO production.results VALUES($1,$2,$3,$4)', [
      tid,
      c.id,
      oid,
      { ...c, cost, actual, values },
    ]);
    return;
  }
  const [shift] = await db.query<{ id: string; date: string }[]>(
    "SELECT id,business_date::text date FROM sales.shifts WHERE outlet_id=$1 AND register_id=$2 AND status='open' FOR UPDATE",
    [oid, register],
  );
  check(shift, 'Buka dan sinkronkan shift terlebih dahulu.');
  const v = await view(db, oid, true, shift.date, true);
  const find = (id: string) => v.bills.find((b) => b.id === id);
  const table = (number: string) => {
    const t = v.tables.find((x) => x.number === number);
    check(
      t &&
        ['Kosong', 'Dipesan'].includes(t.status) &&
        !v.bills.some((b) => b.table === number && b.status === 'open'),
      'Meja tidak tersedia.',
    );
    return t;
  };
  const store = async (b: Bill) => {
    b.version++;
    await db.query(
      'INSERT INTO fnb.bills VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id,id) DO UPDATE SET body=excluded.body WHERE fnb.bills.outlet_id=excluded.outlet_id',
      [tid, b.id, oid, b],
    );
  };
  let b = find(c.bill);
  if (!b && c.type === 'send' && !c.version) {
    const collision = await db.query<unknown[]>('SELECT 1 FROM fnb.bills WHERE id=$1', [c.bill]);
    check(!collision.length, 'ID tagihan sudah ada.');
    if (c.channel === 'Makan') table(c.table ?? '');
    check(c.channel !== 'Ojol' || c.reference, 'Isi aplikasi dan nomor pesanan.');
    const [rate] = await db.query<{ service: string; tax: string; included: boolean }[]>(
      'SELECT trim_scale(service_rate)::text service,trim_scale(tax_rate)::text tax,tax_included included FROM sales.settings WHERE outlet_id=$1',
      [oid],
    );
    b = {
      id: c.bill,
      version: 0,
      shift: shift.id,
      table: c.channel === 'Makan' ? (c.table ?? '') : '',
      channel: c.channel,
      guests: c.guests,
      reference: c.reference,
      opened: new Date().toISOString(),
      items: [],
      total: 0,
      parts: [],
      status: 'open',
      serviceRate: rate?.service ?? '0',
      taxRate: rate?.tax ?? '0',
      taxIncluded: rate?.included ?? false,
    };
  }
  check(
    b && b.status === 'open' && b.version === c.version && b.shift === shift.id,
    'Tagihan berubah atau berasal dari shift lain. Muat ulang.',
  );
  const all = b.items.flatMap((i) => i.ingredients);
  const unlocked = !b.parts.some((p) => p.paid);
  const title = b.table || b.reference || b.channel;
  switch (c.type) {
    case 'send': {
      check(
        unlocked && b.parts.length < 2 && b.items.length + c.items.length <= 200,
        'Tagihan sudah dibagi atau penuh.',
      );
      const tickets = new Map<string, string>(),
        tree = active(v.recipes, shift.date);
      const additions = c.items.map((i) => {
        const m = v.menu.find((m) => m.variant === i.variant && m.sellable);
        check(m, 'Menu tidak dijual.');
        const station = tree.get(i.variant)?.station ?? 'Dapur';
        const ticket = tickets.get(station) ?? randomUUID();
        tickets.set(station, ticket);
        const { ingredients, versions, extra, standard } = expand(
          tree,
          v.menu,
          i.variant,
          i.qty,
          i.options,
        );
        return {
          ...i,
          unit: m.unit,
          id: randomUUID(),
          name: m.name,
          price: m.price + extra,
          ticket,
          station,
          status: 'Terkirim',
          copies: 0,
          ingredients,
          versions,
          standard,
          total: 0,
          net: 0,
        };
      });
      await h.stock(
        additions.flatMap((i) => i.ingredients.map((x) => motion(x, 'kitchen_hold'))),
        shift.date,
        title,
      );
      b.items.push(...additions);
      update(b);
      break;
    }
    case 'ticket': {
      const lines = b.items.filter((i) => i.ticket === c.ticket);
      check(lines.length, 'Tiket tidak ditemukan.');
      for (const i of lines)
        if (c.status === 'Cetak ulang') i.copies++;
        else {
          check(
            ['Terkirim', 'Disiapkan', 'Siap'].indexOf(i.status) ===
              ['Disiapkan', 'Siap', 'Disajikan'].indexOf(c.status),
            'Urutan tiket tidak sesuai.',
          );
          i.status = c.status;
        }
      break;
    }
    case 'move':
      check(b.channel === 'Makan', 'Hanya untuk makan di tempat.');
      table(c.table);
      b.table = c.table;
      break;
    case 'merge': {
      const other = find(c.other);
      check(
        other &&
          other !== b &&
          other.version === c.otherVersion &&
          other.shift === shift.id &&
          other.status === 'open' &&
          other.channel === 'Makan' &&
          b.channel === 'Makan' &&
          unlocked &&
          !other.parts.some((x) => x.paid) &&
          b.parts.length === 1 &&
          other.parts.length === 1 &&
          b.serviceRate === other.serviceRate &&
          b.taxRate === other.taxRate &&
          b.taxIncluded === other.taxIncluded,
        'Meja tidak dapat digabung.',
      );
      b.items.push(...other.items);
      b.guests += other.guests;
      other.items = [];
      other.parts = [];
      other.total = 0;
      other.status = 'merged';
      await store(other);
      update(b);
      break;
    }
    case 'split':
      check(unlocked, 'Sebagian sudah dibayar.');
      b.parts = split(b.items, b.total, c);
      break;
    case 'cancel': {
      check(
        unlocked && c.wasted.every((id) => b.items.some((i) => i.id === id)),
        'Periksa pembayaran dan limbah.',
      );
      await h.stock(
        all.map((i) => motion(i, 'kitchen_release')),
        shift.date,
        title,
      );
      const waste = b.items.filter((i) => c.wasted.includes(i.id));
      const costs = await h.stock(
        waste.flatMap((i) => i.ingredients.map((x) => motion(x, 'kitchen_waste'))),
        shift.date,
        c.reason,
      );
      let n = 0;
      for (const i of waste) i.cost = i.ingredients.reduce((s) => s + (costs[n++] ?? 0), 0);
      b.status = 'cancelled';
      b.wasted = c.wasted;
      b.closed = shift.date;
      break;
    }
    case 'pay': {
      const part = b.parts[c.part];
      check(part && !part.paid && c.tendered >= part.amount, 'Periksa bagian atau uang diterima.');
      part.paid = true;
      const final = b.parts.every((x) => x.paid);
      if (final) {
        b.receipt =
          'FNB-' +
          b.id.slice(0, 8).toUpperCase() +
          '-' +
          shift.date.replaceAll('-', '').slice(2) +
          '-' +
          String(parseInt(b.id.slice(-8), 16)).padStart(4, '0');
        await h.stock(
          all.map((x) => motion(x, 'kitchen_release')),
          shift.date,
          title,
        );
        await consume(db, tid, b.items, h.stock, shift.date, b.receipt);
        b.status = 'paid';
        b.closed = shift.date;
      }
      await h.pay(b, shift.date, c.id, part.amount, final, c.tendered - part.amount);
      break;
    }
  }
  await save();
  await store(b);
}
