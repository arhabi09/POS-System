import { createHash } from 'node:crypto';
import { AuthorizationError, ConflictError } from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';
import type { Place } from '@pos/contracts';
import { decimal, fixed, movement, required, type AnyAction, type Doc } from '../domain/stock.js';

export type Operator = {
  tid: string;
  mid: string;
  oid: string;
  permissions: string[];
  owner: boolean;
};
export function allow(actor: Operator, permission: string) {
  if (!actor.permissions.includes(permission))
    throw new AuthorizationError(
      'INVENTORY_ACCESS_DENIED',
      'Tidak memiliki akses untuk tindakan stok ini.',
    );
}
function authorize(actor: Operator, a: AnyAction) {
  if (a.kind === 'produce' || a.kind === 'material') {
    allow(actor, 'inventory.adjust');
    return;
  }
  if (a.kind.startsWith('kitchen_')) {
    allow(actor, 'sales.create');
    return;
  }
  if (a.kind === 'purchase' || a.kind === 'purchase_return' || a.kind === 'purchase_cost') {
    allow(actor, 'products.view_cost');
    allow(actor, a.kind === 'purchase_return' ? 'purchasing.approve' : 'purchasing.receive');
    return;
  }
  if (a.kind === 'sale' || a.kind === 'return') {
    allow(actor, 'sales.create');
    return;
  }
  allow(actor, 'inventory.read');
  switch (a.kind) {
    case 'receive':
      allow(
        actor,
        a.location === 'store' ? 'inventory.receive_store' : 'inventory.receive_warehouse',
      );
      break;
    case 'send':
      allow(actor, a.location === 'warehouse' ? 'inventory.send' : 'inventory.send_store');
      break;
    case 'approve':
    case 'reject':
      allow(actor, 'inventory.approve');
      break;
    case 'request':
    case 'reserve':
    case 'cancel':
      allow(actor, 'inventory.request');
      break;
    default:
      allow(actor, 'inventory.adjust');
  }
  if ('cost' in a && a.cost !== undefined) allow(actor, 'products.view_cost');
}
async function warehouse(db: EntityManager, actor: Operator) {
  const [w] = await db.query<{ id: string }[]>(
    'SELECT id FROM core.warehouses WHERE outlet_id=$1',
    [actor.oid],
  );
  required(w, 'Gudang outlet tidak ditemukan.');
  return w.id;
}
export async function applyStock(
  db: EntityManager,
  actor: Operator,
  actions: AnyAction[],
  markUsed: (v: string) => Promise<void>,
  journal: (id: string) => Promise<boolean>,
  options: { businessDate?: string } = {},
) {
  const short: string[] = [];
  /** Mutasi masuk yang menutup stok minus, sehingga HPP penjualan sebelumnya perlu dikoreksi. */
  const covered: { variant: string; incoming: string }[] = [];
  const wid = await warehouse(db, actor);
  const { tid, mid } = actor;
  for (const a of [...actions].sort((l, r) => l.variant.localeCompare(r.variant))) {
    authorize(actor, a);
    const keys = [tid, wid, a.variant];
    const digest = createHash('sha256')
      .update(JSON.stringify([actor.oid, mid, a]))
      .digest('hex');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [tid + a.requestId]);
    const [old] = await db.query<{ fingerprint: string }[]>(
      'SELECT fingerprint FROM inventory.stock_movements WHERE id=$1',
      [a.requestId],
    );
    if (old) {
      if (old.fingerprint !== digest)
        throw new ConflictError('INVENTORY_REQUEST_REUSED', 'ID permintaan sudah dipakai.');
      continue;
    }
    const [variant] = await db.query<{ active: boolean }[]>(
      `SELECT p.is_active AND v.is_active active FROM catalog.product_variants v JOIN catalog.products p ON p.id=v.product_id
 WHERE v.id=$1 AND p.is_stock_tracked FOR UPDATE OF v`,
      [a.variant],
    );
    if (!variant && (a.kind === 'sale' || a.kind === 'return')) continue;
    required(variant, 'Varian tidak memiliki stok.');
    required(
      variant.active ||
        'reference' in a ||
        ['out', 'sale', 'return', 'count', 'restore', 'damage'].includes(a.kind),
      'Varian sudah nonaktif.',
    );
    await db.query(
      'INSERT INTO inventory.stock_assets(tenant_id,warehouse_id,variant_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      keys,
    );
    const [asset] = await db.query<{ amount: string; transit: string }[]>(
      'SELECT amount,transit FROM inventory.stock_assets WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 FOR UPDATE',
      keys,
    );
    required(asset, 'Saldo belum tersedia.');
    await db.query(
      "INSERT INTO inventory.inventory_balances(tenant_id,warehouse_id,variant_id,location) VALUES($1,$2,$3,'store'),($1,$2,$3,'warehouse') ON CONFLICT DO NOTHING",
      keys,
    );
    const rows = await db.query<
      { location: Place; physical: string; reserved: string; damaged: string }[]
    >(
      'SELECT location,physical,reserved,damaged FROM inventory.inventory_balances WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 ORDER BY location FOR UPDATE',
      keys,
    );
    const row = rows.find((r) => r.location === a.location);
    required(row, 'Lokasi tidak ditemukan.');
    const before = {
      physical: fixed(row.physical),
      damaged: fixed(row.damaged),
      reserved: fixed(row.reserved),
    };
    const total = rows.reduce((n, r) => n + fixed(r.physical), fixed(asset.transit));
    let doc: Doc | undefined;
    if ('reference' in a) {
      [doc] = await db.query<Doc[]>(
        `SELECT * FROM inventory.stock_documents WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 AND id=$4 AND status IN ('pending','sent') FOR UPDATE`,
        [...keys, a.reference],
      );
      required(doc, 'Dokumen tidak tersedia atau sudah selesai.');
      if (a.kind === 'cancel' && doc.actor !== mid) allow(actor, 'inventory.adjust');
      if (a.kind === 'approve' && !actor.owner && doc.actor === mid)
        throw new AuthorizationError(
          'INVENTORY_SELF_APPROVAL',
          'Minta persetujuan dari pengelola lain.',
        );
    }
    if (a.kind === 'opening') {
      const used = await db.query<unknown[]>(
        "SELECT 1 FROM inventory.stock_movements WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 AND location=$4 AND (delta<>0 OR kind='count') LIMIT 1",
        [...keys, a.location],
      );
      required(!used.length, 'Saldo awal hanya dapat dicatat sebelum mutasi pertama di lokasi.');
    }
    const m = movement(a, before, total, fixed(asset.amount), doc);
    if (a.kind === 'purchase_cost' && a.receipt && m.amount) {
      // Retain the share of the provisional value still held after each weighted-average issue.
      const [retained] = await db.query<{ amount: string }[]>(
        `WITH history AS (
        SELECT id,delta+transit AS change,created,
          sum(delta+transit) OVER(ORDER BY created,id ROWS UNBOUNDED PRECEDING) AS balance
        FROM inventory.stock_movements WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3)
        SELECT round($5::numeric*CASE WHEN bool_or(balance<=0) THEN 0 ELSE
          exp(coalesce(sum(ln(balance/nullif(balance-change,0))) FILTER(WHERE change<0 AND balance>0),0)) END,4)::text amount
        FROM history WHERE (created,id)>(SELECT created,id FROM history WHERE id=$4)`,
        [...keys, a.receipt, a.value],
      );
      if (retained) {
        m.amount = fixed(retained.amount);
        if (m.amount < -fixed(asset.amount)) m.amount = -fixed(asset.amount);
      }
    }
    if (m.short) short.push(a.requestId);
    if (total < 0n && m.delta + m.transit > 0n)
      covered.push({ variant: a.variant, incoming: a.requestId });
    const loc = [...keys, a.location];
    const reason = 'reason' in a ? a.reason : (doc?.reason ?? 'Aturan stok');
    if (a.kind === 'rules') {
      required(fixed(a.target) >= fixed(a.minimum), 'Target harus mencapai minimum.');
      await db.query(
        'UPDATE inventory.inventory_balances SET minimum=$5,target=$6,rack=$7,bin=$8 WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 AND location=$4',
        [...loc, a.minimum, a.target, a.rack, a.bin],
      );
    } else {
      await markUsed(a.variant);
    }
    if (a.kind === 'reserve' || a.kind === 'request' || a.kind === 'count') {
      const diff = a.kind === 'count' ? fixed(a.quantity) - before.physical : 0n;
      const cost = a.kind === 'count' ? a.cost : null;
      if (diff > 0n && total === 0n)
        required(cost != null, 'Isi biaya untuk selisih positif tanpa saldo.');
      const inserted = await db.query<unknown[]>(
        `INSERT INTO inventory.stock_documents(tenant_id,warehouse_id,variant_id,location,id,kind,quantity,remaining,expected,difference,cost,batch,reason,actor)
 VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING RETURNING id`,
        [
          ...loc,
          a.requestId,
          a.kind,
          a.quantity,
          row.physical,
          decimal(diff),
          cost,
          a.kind === 'count' ? a.batch : null,
          reason,
          mid,
        ],
      );
      required(inserted.length, 'Opname sebelumnya belum diputuskan.');
    }
    if ('reference' in a)
      await db.query('UPDATE inventory.stock_documents SET remaining=$1,status=$2 WHERE id=$3', [
        decimal(m.remaining),
        m.status,
        a.reference,
      ]);
    await db.query(
      'UPDATE inventory.inventory_balances SET physical=physical+$5,reserved=reserved+$6,damaged=damaged+$7 WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 AND location=$4',
      [...loc, decimal(m.delta), decimal(m.reserved), decimal(m.damaged)],
    );
    await db.query(
      'UPDATE inventory.stock_assets SET transit=transit+$4,amount=amount+$5 WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3',
      [...keys, decimal(m.transit), decimal(m.amount)],
    );
    await db.query(
      `INSERT INTO inventory.stock_movements(tenant_id,warehouse_id,variant_id,location,id,fingerprint,kind,reference,actor,reason,business_date,before_qty,delta,reserved,damaged,transit,amount,source)
 SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($17::date,(clock_timestamp() AT TIME ZONE timezone)::date),$11,$12,$13,$14,$15,$16,$18 FROM core.tenants WHERE id=$1`,
      [
        ...loc,
        a.requestId,
        digest,
        a.kind,
        'reference' in a ? a.reference : null,
        mid,
        reason,
        row.physical,
        ...[m.delta, m.reserved, m.damaged, m.transit, m.amount].map(decimal),
        options.businessDate ?? null,
        'source' in a ? a.source : null,
      ],
    );
    if (m.amount !== 0n) required(await journal(a.requestId), 'Periode terkunci.');
  }
  return { ids: actions.map((a) => a.requestId), short, covered };
}
