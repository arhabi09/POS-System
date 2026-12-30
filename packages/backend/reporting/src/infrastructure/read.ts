// Aggregate stock legs before joining order lines. Payments have an independent grain.
export const facts = `WITH legs AS (
 SELECT coalesce(c.item,m.id) item,sum(-m.amount) cost,string_agg(v.sku||' · '||CASE WHEN m.location='store' THEN 'Toko' ELSE 'Gudang' END||' · '||trim_scale(-m.delta)::text||' × '||u.code||' · Rp'||trim_scale(-m.amount)::text||' · '||m.id::text,' | ' ORDER BY m.id) movements
 FROM inventory.valued_movements m JOIN catalog.product_variants v ON v.id=m.variant_id JOIN catalog.units u ON u.id=v.base_unit_id LEFT JOIN fnb.consumption c ON c.movement=m.id
 JOIN core.warehouses w ON w.id=m.warehouse_id WHERE m.kind='sale' AND w.outlet_id=$1 AND m.business_date<=$3 GROUP BY 1
), events AS (
 SELECT i.id item,o.business_date AS day,i.id source,i.quantity*i.factor qty,i.price*i.quantity-(i.net-(i.total-i.service-i.tax)) gross,i.total-i.service-i.tax net,NULL::numeric back,false refund
 FROM sales.orders o JOIN sales.order_items i ON i.order_id=o.id WHERE o.outlet_id=$1 AND o.business_date BETWEEN $2 AND $3 AND NOT EXISTS(SELECT FROM sales.prepaid WHERE order_id=o.id)
 UNION ALL SELECT i.id,s.business_date,d.id,d.quantity*i.factor,d.quantity*i.price,coalesce((SELECT sum(amount) FROM accounting.event_journals WHERE source=d.id AND credit='4101'),0),NULL,false
 FROM sales.deliveries d JOIN sales.shifts s ON s.id=d.shift_id JOIN sales.order_items i ON i.id=d.item_id WHERE s.outlet_id=$1 AND s.business_date BETWEEN $2 AND $3
 UNION ALL SELECT i.id,r.business_date,i.id,-ri.quantity*i.factor,0,-ri.net,-(SELECT rc.cost FROM sales.refund_costs rc WHERE rc.refund_id=ri.refund_id AND rc.item_id=ri.item_id),true
 FROM sales.refunds r JOIN sales.refund_lines ri ON ri.refund_id=r.id JOIN sales.order_items i ON i.id=ri.item_id WHERE r.business_date BETWEEN $2 AND $3
)
 SELECT e.day::text AS day,($3::date<>(now() AT TIME ZONE t.timezone)::date OR (o.occurred_at AT TIME ZONE t.timezone)::time <= (now() AT TIME ZONE t.timezone)::time) AS elapsed,to_char(o.occurred_at AT TIME ZONE t.timezone,'HH24:00') AS hour,o.id order_id,e.item,o.receipt,v.sku,p.name,m.display_name||' · '||right(m.id::text,6) cashier,e.qty::float8 qty,e.gross::float8 gross,e.net::float8 net,
 coalesce(e.back,l.cost,0)::float8 cost,coalesce(l.movements,'—') movements,e.refund
 FROM events e JOIN sales.order_items i ON i.id=e.item JOIN sales.orders o ON o.id=i.order_id JOIN core.tenants t ON t.id=o.tenant_id
 JOIN catalog.product_variants v ON v.id=i.variant_id JOIN catalog.products p ON p.id=v.product_id JOIN core.tenant_memberships m ON m.id=o.cashier
 LEFT JOIN legs l ON l.item=e.source WHERE o.outlet_id=$1 AND ($4::uuid IS NULL OR o.cashier=$4) AND ($5::uuid IS NULL OR p.category_id=$5)
 ORDER BY e.day DESC,o.receipt,i.id`;
export type Stock = {
  variant: string;
  sku: string;
  name: string;
  location: string;
  available: number;
  capital: number;
  age: number;
  quiet: number;
  units: number;
  days: number;
  minimum: number;
};
export const inventory = `WITH balances AS (
 SELECT m.variant_id,m.location,m.warehouse_id,sum(m.delta-m.reserved-m.damaged) available,
 sum(sum(m.amount)) OVER (PARTITION BY m.variant_id) valuation,sum(sum(m.delta+m.transit)) OVER (PARTITION BY m.variant_id) total,
 min(m.business_date) FILTER (WHERE m.delta>0) first_day,
 max(m.business_date) FILTER (WHERE m.kind='sale') last_sale,
 coalesce(sum(-m.delta) FILTER (WHERE m.kind='sale' AND m.business_date>$2::date-30),0) units
 FROM inventory.valued_movements m JOIN core.warehouses w ON w.id=m.warehouse_id
 WHERE w.outlet_id=$1 AND m.business_date<=$2 GROUP BY m.variant_id,m.location,m.warehouse_id
)
 SELECT v.id variant,v.sku,p.name,b.location,b.available::float8 available,coalesce(round(greatest(b.available,0)*b.valuation/nullif(b.total,0),4),0)::float8 capital,
 $2::date-b.first_day age,coalesce($2::date-coalesce(b.last_sale,b.first_day),0) quiet,b.units::float8 AS units,i.minimum::float8 minimum,
 coalesce((SELECT (body->>'days')::int FROM reporting.records WHERE outlet_id=$1 AND kind='threshold' AND body->>'category'=p.category_id::text ORDER BY created DESC LIMIT 1),$5::int) days
 FROM balances b JOIN catalog.product_variants v ON v.id=b.variant_id JOIN catalog.products p ON p.id=v.product_id JOIN inventory.inventory_balances i USING(warehouse_id,variant_id,location)
 WHERE ($3::uuid IS NULL OR p.category_id=$3) AND ($4::text IS NULL OR b.location=$4) ORDER BY capital DESC,v.sku,b.location`;
export const health = `SELECT 'partial' kind,'Perangkat belum sinkron · '||r.name||' · '||coalesce(to_char(s.last_sync AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD HH24:MI')||' WIB','belum melapor') message
 FROM identity.devices d JOIN core.registers r ON r.id=d.register_id LEFT JOIN sync.device_status s ON s.device_id=d.id
 WHERE d.outlet_id=$1 AND d.revoked_at IS NULL AND NOT d.provisional AND (s.last_sync IS NULL OR s.pending>0 OR s.reported_at<now()-interval '15 minutes')
 UNION ALL SELECT 'pending','HPP sementara · stok minus '||v.sku FROM inventory.inventory_balances b JOIN core.warehouses w ON w.id=b.warehouse_id JOIN catalog.product_variants v ON v.id=b.variant_id WHERE w.outlet_id=$1 AND b.physical<0
 UNION ALL SELECT 'pending','HPP sementara · '||o.receipt FROM sales.orders o WHERE o.outlet_id=$1 AND o.business_date<=$2 AND 'stock_short'=ANY(o.flags) AND NOT EXISTS(SELECT FROM sales.reviews WHERE kind='order' AND subject=o.id)
 UNION ALL SELECT 'pending','Konflik sinkronisasi · '||c.event_id FROM sync.conflicts c JOIN identity.devices d ON d.id=c.device_id WHERE d.outlet_id=$1 AND NOT EXISTS(SELECT FROM sales.reviews WHERE kind='conflict' AND subject=c.id)
 UNION ALL SELECT 'pending','Struk tertahan · '||id FROM accounting.late_receipts WHERE outlet_id=$1 AND day BETWEEN $3 AND $2`;
