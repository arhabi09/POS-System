import type { EntityManager } from 'typeorm';
import { type Account, type RecordLine, type Command, summarize, fmt, n } from '../domain/books.js';
import { valid } from './posting.js';
export type User = { tid: string; oid: string; mid: string; owner: boolean; permissions: string[] };
export function scope(db: EntityManager, a: User) {
  return <T = Record<string, unknown>>(sql: string, ...args: unknown[]) =>
    db.query<T[]>(sql, [a.tid, a.oid, ...args]);
}
export async function chart(db: EntityManager, tid: string) {
  await db.query(
    `INSERT INTO accounting.accounts(tenant_id,code,name) VALUES
 ($1,'1105','Brankas'),($1,'1106','Barang ditagih belum diterima'),($1,'1107','Deposit pemasok'),($1,'1108','Klaim retur pemasok'),($1,'1109','Nota kredit pemasok'),($1,'1130','Perantara QRIS dan EDC'),($1,'1500','Aset tetap'),($1,'1510','Akumulasi penyusutan'),($1,'2104','Barang diterima belum ditagih'),($1,'2201','Deposit pelanggan'),($1,'2202','Uang muka pelanggan'),($1,'2203','Kelebihan bayar pelanggan'),($1,'2500','Pinjaman'),($1,'3200','Prive'),($1,'3300','Saldo laba'),($1,'4400','Pendapatan lain'),($1,'5102','Selisih retur pembelian'),($1,'6102','Beban insentif'),($1,'6110','Sewa'),($1,'6120','Listrik'),($1,'6200','Penyusutan'),($1,'6230','Selisih kas') ON CONFLICT DO NOTHING`,
    [tid],
  );
  return db.query<Account[]>(
    "SELECT code,name,active,heading,cash OR code IN ('1101','1102','1105') cash FROM accounting.accounts WHERE tenant_id=$1 ORDER BY code",
    [tid],
  );
}
export type Action = { id: string; actor: string; command: Command; created: string };
export type Due = {
  id: string;
  due: string;
  idx: number;
  command: Extract<Command, { type: 'asset' | 'schedule' }>;
};
export function duePlans(db: EntityManager, a: User, end: string) {
  return scope(db, a)<Due>(
    `WITH plans AS (SELECT id,command,coalesce(command->>'start',command->>'date')::date first_day,command->>'type'='asset' asset,
 CASE command->>'frequency' WHEN 'day' THEN interval '1 day' WHEN 'week' THEN interval '1 week' WHEN 'year' THEN interval '1 year' ELSE interval '1 month' END step
 FROM accounting.actions WHERE tenant_id=$1 AND outlet_id=$2 AND command->>'type' IN ('asset','schedule')),
 dates AS (SELECT p.*,i idx,CASE WHEN asset THEN (date_trunc('month',first_day)+step*(i+1)-interval '1 day')::date ELSE (first_day+step*i)::date END due
 FROM plans p CROSS JOIN LATERAL generate_series(0,CASE WHEN asset THEN (command->>'months')::int-1 ELSE least($3::date,(command->>'end')::date)-first_day END) i)
 SELECT id,command,idx,due::text FROM dates d WHERE due<=least($3::date,coalesce((command->>'end')::date,$3::date)) AND NOT EXISTS(SELECT 1 FROM accounting.occurrences x WHERE x.plan=d.id AND x.due=d.due) ORDER BY due`,
    end,
  );
}
const ledger = `SELECT j.business_date::text date,j.source,j.kind,j.version,j.debit,j.credit,trim_scale(j.amount)::text amount,
 coalesce(s.receipt,ro.receipt,'Koreksi HPP · '||coalesce(co.receipt,cm.reason),p.command->>'number',p.command->>'reference',po.command->>'reference',ac.command->>'reason',ac.command->>'name',plan.command->>'name',plan.command->>'reason',j.source::text) reference,coalesce(s.id,ro.id,co.id) order_id
 FROM accounting.event_journals j LEFT JOIN sales.orders s ON s.id=j.source
 LEFT JOIN sales.refunds r ON r.id=j.source LEFT JOIN sales.orders ro ON ro.id=r.order_id
 LEFT JOIN inventory.cost_adjustments ca ON ca.id=j.source LEFT JOIN inventory.stock_movements cm ON cm.id=ca.movement LEFT JOIN fnb.consumption cc ON cc.movement=cm.id
 LEFT JOIN sales.order_items ci ON ci.id=coalesce(cc.item,cm.id) LEFT JOIN sales.deliveries cd ON cd.id=cm.id LEFT JOIN sales.orders co ON co.id=coalesce(ci.order_id,cd.order_id)
 LEFT JOIN purchasing.operations p ON p.journal_id=j.source LEFT JOIN payment.operations po ON po.id=j.source
 LEFT JOIN accounting.actions ac ON ac.id=j.source LEFT JOIN accounting.occurrences oc ON oc.source=j.source LEFT JOIN accounting.actions plan ON plan.id=oc.plan
 WHERE j.tenant_id=$1 AND j.business_date<=$3 AND coalesce(j.outlet_id,s.outlet_id,ro.outlet_id,p.outlet_id,po.outlet_id,(SELECT id FROM core.outlets WHERE tenant_id=$1 ORDER BY id LIMIT 1))=$2
 UNION ALL SELECT j.business_date::text,j.movement,'stock.'||m.kind,j.version,j.debit,j.credit,trim_scale(j.amount)::text,coalesce(o.receipt,m.reason),o.id
 FROM accounting.stock_journals j JOIN inventory.stock_movements m ON m.id=j.movement JOIN core.warehouses w ON w.id=m.warehouse_id LEFT JOIN fnb.consumption fc ON fc.movement=m.id LEFT JOIN sales.order_items i ON i.id=coalesce(fc.item,m.id) LEFT JOIN sales.deliveries del ON del.id=m.id LEFT JOIN sales.orders o ON o.id=coalesce(i.order_id,del.order_id)
 WHERE j.tenant_id=$1 AND w.outlet_id=$2 AND j.business_date<=$3 ORDER BY 1,2`;
export type Aging = {
  party: string;
  reference: string;
  side: string;
  deadline: string;
  late: number;
  amount: string;
};
const aging = `WITH bills AS (
 SELECT 'Piutang' side,coalesce(c.name,'Pembayaran digital') party,o.receipt reference,coalesce(r.due_date,o.business_date) deadline,
 r.amount-coalesce((SELECT sum(x.amount) FROM sales.collections x WHERE x.order_id=r.order_id AND coalesce((SELECT min(j.business_date) FROM accounting.event_journals j WHERE j.source=x.id),x.created_at::date)<=$3),0) amount
 FROM sales.receivables r JOIN sales.orders o ON o.id=r.order_id LEFT JOIN customer.customers c ON c.id=r.customer_id
 WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND o.business_date<=$3
 UNION ALL SELECT 'Utang',s.profile->>'name',i.number,i.due,i.amount-coalesce((SELECT sum(f.amount) FROM purchasing.funds f JOIN purchasing.operations a ON a.id=f.source WHERE f.invoice=i.id AND a.business_date<=$3),0)
 FROM purchasing.invoices i JOIN purchasing.suppliers s ON s.id=i.supplier JOIN purchasing.operations p ON p.id=i.id WHERE p.tenant_id=$1 AND p.outlet_id=$2 AND p.business_date<=$3
 UNION ALL SELECT CASE WHEN d->>'code'='1103' THEN 'Piutang' ELSE 'Utang' END,d->>'label','Saldo awal',(d->>'deadline')::date,(d->>'amount')::numeric FROM accounting.actions a CROSS JOIN LATERAL jsonb_array_elements(a.command->'details') d WHERE a.tenant_id=$1 AND a.outlet_id=$2 AND a.command->>'type'='opening' AND (a.command->>'date')::date<=$3 AND d->>'code' IN ('1103','2101'))
 SELECT side,party,reference,deadline::text,$3::date-deadline late,trim_scale(amount)::text amount FROM bills WHERE amount<>0 ORDER BY deadline`;
export async function report(db: EntityManager, a: User, from: string, to: string) {
  valid(from <= to, 'Periode laporan tidak valid.');
  const q = scope(db, a);
  const accounts = await chart(db, a.tid);
  const rows = await q<RecordLine>(ledger, to);
  const current = summarize(accounts, rows, from, to);
  const [prior] = await q<{ start: string; finish: string }>(
    `SELECT ($3::date-($4::date-$3::date+1))::text start,($3::date-1)::text finish WHERE $1::uuid IS NOT NULL AND $2::uuid IS NOT NULL`,
    from,
    to,
  );
  valid(prior, 'Periode tidak tersedia.');
  const previous = summarize(accounts, rows, prior.start, prior.finish);
  const bills = await q<Aging>(aging, to);
  const actions = await q<Action>(
    'SELECT id,actor,created,command FROM accounting.actions WHERE tenant_id=$1 AND outlet_id=$2 ORDER BY created DESC',
  );
  const assets = await q<{
    name: string;
    location: string;
    start: string;
    cost: string;
    accumulated: string;
    book: string;
  }>(
    `SELECT command->>'name' name,command->>'location' location,command->>'start' start,command->>'cost' cost,trim_scale(coalesce(sum(j.amount),0))::text accumulated,trim_scale((command->>'cost')::numeric-coalesce(sum(j.amount),0))::text book
 FROM accounting.actions a LEFT JOIN accounting.occurrences x ON x.plan=a.id LEFT JOIN accounting.event_journals j ON j.source=x.source AND j.business_date<=$3
 WHERE a.tenant_id=$1 AND a.outlet_id=$2 AND a.command->>'type'='asset' AND (command->>'date')::date<=$3 GROUP BY a.tenant_id,a.id`,
    to,
  );
  const periods = await db.query<
    { starts: string; status: string; reason: string; actor: string }[]
  >(
    "SELECT starts::text,p.status,a.command->>'reason' reason,m.display_name actor FROM accounting.periods p JOIN accounting.actions a ON a.id=p.source JOIN core.tenant_memberships m ON m.id=a.actor ORDER BY starts DESC",
  );
  const plans = await duePlans(db, a, to);
  // Perangkat offline bisa memegang penjualan periode ini sampai sinkron setelah periode berakhir.
  const [until] = await db.query<{ at: string }[]>(
    "SELECT (($1::date+1)::timestamp AT TIME ZONE 'Asia/Jakarta')::text at",
    [to],
  );
  const blockers = await q<{ reason: string; source: string }>(
    `SELECT 'Shift masih terbuka' reason,id::text source FROM sales.shifts WHERE tenant_id=$1 AND outlet_id=$2 AND business_date<=$3 AND status='open'
 UNION ALL SELECT 'Perangkat belum sinkron',d.id::text FROM identity.devices d LEFT JOIN sync.device_status s ON s.device_id=d.id WHERE d.outlet_id=$2 AND d.revoked_at IS NULL AND coalesce(uuid_extract_timestamp(d.id),'-infinity')<$4::timestamptz AND (s.last_sync IS NULL OR s.pending>0 OR s.last_sync<least($4::timestamptz,now()-interval '15 minutes'))
 UNION ALL SELECT 'Selisih kas belum disetujui',r.name||' · '||h.business_date::text FROM sales.shifts h JOIN core.registers r ON r.id=h.register_id
 WHERE h.tenant_id=$1 AND h.outlet_id=$2 AND h.business_date BETWEEN $5::date AND $3 AND h.status='closed'
 AND h.counted_total-(SELECT coalesce(sum(CASE WHEN kind IN ('out','refund') THEN -amount ELSE amount END),0) FROM cash_management.drawer_movements WHERE shift_id=h.id)
 IS DISTINCT FROM (SELECT coalesce(sum(amount),0) FROM sales.shift_settlements WHERE shift_id=h.id)
 UNION ALL SELECT 'Konflik sinkronisasi',c.event_id::text FROM sync.conflicts c JOIN identity.devices d ON d.id=c.device_id WHERE d.outlet_id=$2 AND NOT EXISTS(SELECT FROM sales.reviews WHERE kind='conflict' AND subject=c.id)
 UNION ALL SELECT 'Stok minus',v.sku FROM inventory.inventory_balances b JOIN core.warehouses w ON w.id=b.warehouse_id JOIN catalog.product_variants v ON v.id=b.variant_id WHERE w.outlet_id=$2 AND b.physical<0
 UNION ALL SELECT 'HPP sementara',o.receipt FROM sales.orders o WHERE o.outlet_id=$2 AND o.business_date<=$3 AND 'stock_short'=ANY(flags) AND NOT EXISTS(SELECT FROM sales.reviews WHERE kind='order' AND subject=o.id)
 UNION ALL SELECT 'Mutasi bank belum cocok',s.reference FROM payment.statements s WHERE outlet_id=$2 AND posted<=$3 AND s.amount<>coalesce((SELECT sum(amount) FROM payment.matches WHERE statement_id=s.id),0)
 UNION ALL SELECT 'Pencairan belum lengkap',p.reference FROM payment.payments p JOIN payment.reports r ON r.id=p.report_id WHERE r.outlet_id=$2 AND p.business_date<=$3 AND p.method NOT IN ('cash','transfer') AND p.amount>coalesce((SELECT sum(gross) FROM payment.settlements WHERE payment_id=p.id AND settled<=$3),0)`,
    to,
    until?.at,
    from,
  );
  for (const p of plans)
    blockers.push({ reason: 'Jadwal belum diposting', source: p.id + ' · ' + p.due });
  for (const { command: c, id } of actions)
    if (
      c.type === 'journal' &&
      (c.state === 'submit' ||
        actions.some((x) => x.command.type === 'submit' && x.command.target === id)) &&
      c.date <= to &&
      !actions.some((x) => x.command.type === 'decision' && x.command.target === id)
    )
      blockers.push({ reason: 'Menunggu persetujuan', source: id });
  for (const side of ['Piutang', 'Utang']) {
    const delta =
      n(side === 'Piutang' ? current.receivable : current.payable) -
      bills.filter((b) => b.side === side).reduce((x, b) => x + n(b.amount), 0n);
    if (delta) blockers.push({ reason: side + ' berbeda dari akun kontrol', source: fmt(delta) });
  }
  if (n(current.difference))
    blockers.push({ reason: 'Neraca tidak seimbang', source: current.difference });
  const late = await q<{ id: string; date: string; receipt: string }>(
    "SELECT id,day::text date,payload->'payload'->>'receipt' receipt FROM accounting.late_receipts WHERE tenant_id=$1 AND outlet_id=$2 ORDER BY day DESC",
  );
  const shifts = await q<{ id: string; date: string; status: string; amount: string }>(
    `SELECT s.id,s.business_date::text date,s.status,trim_scale(coalesce(sum(o.total),0))::text amount FROM sales.shifts s LEFT JOIN sales.orders o ON o.shift_id=s.id WHERE s.tenant_id=$1 AND s.outlet_id=$2 AND s.business_date BETWEEN $3 AND $4 GROUP BY s.tenant_id,s.id ORDER BY s.business_date DESC`,
    from,
    to,
  );
  const stock = await q<{ sku: string; location: string; quantity: string; value: string }>(
    `SELECT v.sku,m.location,trim_scale(sum(m.delta))::text quantity,trim_scale(sum(m.amount))::text value FROM inventory.valued_movements m JOIN core.warehouses w ON w.id=m.warehouse_id JOIN catalog.product_variants v ON v.id=m.variant_id WHERE m.tenant_id=$1 AND w.outlet_id=$2 AND m.business_date<=$3 GROUP BY v.sku,m.location ORDER BY v.sku`,
    to,
  );
  const inventoryDelta =
    n(current.totals.find((x) => x.code === '1104')?.balance ?? '0') -
    stock.reduce((v, s) => v + n(s.value), 0n);
  if (inventoryDelta)
    blockers.push({ reason: 'Nilai persediaan berbeda', source: fmt(inventoryDelta) });
  const products = await q<{
    sku: string;
    receipt: string;
    quantity: string;
    net: string;
    cost: string;
    source: string;
  }>(
    `WITH sold AS MATERIALIZED (SELECT i.id FROM sales.order_items i JOIN sales.orders o ON o.id=i.order_id WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND o.business_date BETWEEN $3 AND $4),
 legs AS MATERIALIZED (SELECT id item,id movement FROM sold UNION SELECT c.item,c.movement FROM fnb.consumption c JOIN sold ON sold.id=c.item),
 costs AS (SELECT l.item,sum(-m.amount) amount,(array_agg(m.id ORDER BY m.id) FILTER(WHERE m.amount<>0))[1] movement FROM legs l JOIN inventory.valued_movements m ON m.id=l.movement WHERE m.kind='sale' GROUP BY l.item)
 SELECT v.sku,o.receipt,trim_scale(i.quantity)::text quantity,trim_scale(i.total-i.service-i.tax)::text net,trim_scale(coalesce(j.amount,0))::text cost,coalesce(j.movement,i.order_id) source FROM sales.order_items i JOIN sales.orders o ON o.id=i.order_id JOIN catalog.product_variants v ON v.id=i.variant_id LEFT JOIN costs j ON j.item=i.id WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND o.business_date BETWEEN $3 AND $4 AND NOT EXISTS(SELECT FROM sales.prepaid p WHERE p.order_id=o.id) UNION ALL SELECT v.sku,o.receipt,trim_scale(d.quantity)::text,trim_scale(coalesce((SELECT sum(amount) FROM accounting.event_journals e WHERE e.source=d.id AND e.credit LIKE '41%'),0))::text,trim_scale(coalesce(-j.amount,0))::text,d.id FROM sales.deliveries d JOIN sales.orders o ON o.id=d.order_id JOIN sales.order_items i ON i.id=d.item_id JOIN catalog.product_variants v ON v.id=i.variant_id JOIN sales.shifts sh ON sh.id=d.shift_id LEFT JOIN inventory.valued_movements j ON j.id=d.id WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND sh.business_date BETWEEN $3 AND $4
 UNION ALL SELECT v.sku,o.receipt,trim_scale(-ri.quantity)::text,trim_scale(-ri.net)::text,trim_scale(-round((SELECT rc.cost FROM sales.refund_costs rc WHERE rc.refund_id=ri.refund_id AND rc.item_id=ri.item_id),4))::text,r.id FROM sales.refund_lines ri JOIN sales.refunds r ON r.id=ri.refund_id JOIN sales.order_items i ON i.id=ri.item_id JOIN sales.orders o ON o.id=r.order_id JOIN catalog.product_variants v ON v.id=i.variant_id WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND r.business_date BETWEEN $3 AND $4 ORDER BY 2`,
    from,
    to,
  );
  return {
    current,
    previous,
    accounts,
    rows: rows.filter((l) => l.date >= from),
    actions,
    assets,
    bills,
    periods,
    blockers,
    late,
    stock,
    shifts,
    products,
    plans: plans.length,
  };
}
