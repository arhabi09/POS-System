import { randomBytes } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { Catalog, Product, Pack } from '@pos/contracts';
type Master = Pick<Catalog, 'units' | 'categories'>;
export class CatalogError extends Error {}
function requireValid(value: unknown, message: string): asserts value {
  if (!value) throw new CatalogError(message);
}
/** Kode ukuran berat, volume dan panjang yang bawaannya boleh pecahan. */
const measures = [
  ...['KG', 'KILO', 'KILOGRAM', 'G', 'GR', 'GRAM', 'ONS'],
  ...['L', 'LT', 'LTR', 'LITER', 'ML', 'M', 'METER', 'CM'],
];
export async function masters(db: EntityManager): Promise<Master> {
  const categories = await db.query<Master['categories']>(
    'SELECT id,name,parent_id parent FROM catalog.categories ORDER BY name',
  );
  const units = await db.query<Master['units']>(
    'SELECT id,code,name,coalesce(fractional,code=ANY($1)) fractional FROM catalog.units ORDER BY code',
    [measures],
  );
  return { categories, units };
}
export async function lockCatalog(db: EntityManager, tid: string) {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [tid]);
}
export async function editMaster(
  db: EntityManager,
  tid: string,
  input: {
    id?: string | undefined;
    name: string;
    code?: string;
    fractional?: boolean | undefined;
    parent?: string | null;
  },
) {
  await lockCatalog(db, tid);
  const { units, categories } = await masters(db);
  const { id, name, code, fractional, parent } = input;
  if (code) {
    const unit = units.find((u) => u.id === id);
    requireValid(!id || unit, 'Satuan tidak ditemukan.');
    if (id && unit?.code !== code) {
      const used = await db.query<unknown[]>(
        'SELECT 1 FROM catalog.product_units WHERE unit_id=$1 LIMIT 1',
        [id],
      );
      requireValid(!used.length, 'Kode satuan sudah dipakai.');
    }
    await db.query(
      'INSERT INTO catalog.units(tenant_id,id,name,code,fractional) VALUES($1,coalesce($2::uuid,uuidv7()),$3,$4,$5) ON CONFLICT(tenant_id,id) DO UPDATE SET code=$4,name=$3,fractional=coalesce($5,units.fractional)',
      [tid, id, name, code, fractional ?? null],
    );
  } else {
    requireValid(!id || categories.some((c) => c.id === id), 'Kategori tidak ditemukan.');
    let current = parent;
    while (current) {
      const ancestor = categories.find((c) => c.id === current);
      requireValid(ancestor && ancestor.id !== id, 'Induk kategori tidak valid atau berulang.');
      current = ancestor.parent;
    }
    await db.query(
      'INSERT INTO catalog.categories(tenant_id,id,name,parent_id) VALUES($1,coalesce($2::uuid,uuidv7()),$3,$4) ON CONFLICT(tenant_id,id) DO UPDATE SET parent_id=$4,name=$3',
      [tid, id, name, parent],
    );
  }
  return masters(db);
}
export async function products(db: EntityManager, search?: string) {
  // Read the price projection with the unit in the same statement.
  return db.query<Product[]>(
    `SELECT p.id,p.name,p.description,p.version,p.category_id AS category,p.product_type AS type,p.is_active active,p.is_sellable sellable,
 p.is_purchasable purchasable,p.is_stock_tracked tracked,p.is_recipe_ingredient ingredient,
 (SELECT jsonb_agg(jsonb_build_object('id',v.id,'sku',v.sku,'name',v.name,'active',v.is_active,'units',
 (SELECT jsonb_agg(jsonb_build_object('unit',u.unit_id,'factor',trim_scale(u.factor)::text,'price',trim_scale(s.price)::text,'rules',s.rules,
 'internal',b.internal,'supplier',coalesce(b.codes,'[]'::jsonb)) ORDER BY u.unit_id=v.base_unit_id DESC,u.unit_id)
 FROM catalog.product_units u JOIN pricing.product_prices s USING(tenant_id,variant_id,unit_id)
 CROSS JOIN LATERAL(SELECT max(code) FILTER(WHERE internal) internal,jsonb_agg(code ORDER BY code) FILTER(WHERE NOT internal) codes
 FROM catalog.product_barcodes WHERE variant_id=u.variant_id AND unit_id=u.unit_id) b
 WHERE u.variant_id=v.id AND u.is_active)) ORDER BY v.id)
 FROM catalog.product_variants v WHERE v.product_id=p.id) variants
 FROM catalog.products p LEFT JOIN catalog.categories c ON c.id=p.category_id
 WHERE $1::text IS NULL OR (p.is_active AND p.is_sellable AND
 (strpos(lower(p.name),lower($1))>0 OR strpos(lower(c.name),lower($1))>0 OR EXISTS(
 SELECT 1 FROM catalog.product_variants v LEFT JOIN catalog.product_barcodes b ON b.variant_id=v.id
 WHERE v.product_id=p.id AND v.is_active AND (strpos(lower(v.sku),lower($1))>0 OR strpos(lower(v.name),lower($1))>0 OR b.code=$1))))
 ORDER BY p.updated_at DESC,p.id`,
    [search ?? null],
  );
}
const generate = (prefix: string) => prefix + randomBytes(6).toString('hex').toUpperCase();
export async function saveProduct(
  db: EntityManager,
  tid: string,
  p: Product,
  master: Master,
  prices: (variant: string, pack: Pack) => Promise<void>,
) {
  requireValid(
    !p.category || master.categories.some((c) => c.id === p.category),
    'Kategori tidak tersedia.',
  );
  const args = [
    tid,
    p.name,
    p.description,
    p.category,
    p.type,
    p.active,
    p.sellable,
    p.purchasable,
    p.tracked,
    p.ingredient,
  ];
  const old = p.id
    ? await db.query<{ id: string; base: string; used: boolean; type: string }[]>(
        `SELECT v.id,v.base_unit_id base,v.used_at IS NOT NULL used,p.product_type type
 FROM catalog.product_variants v JOIN catalog.products p ON v.product_id=p.id WHERE p.id=$1 FOR UPDATE`,
        [p.id],
      )
    : [];
  requireValid(
    old.every((o) => p.variants.some((v) => v.id === o.id)),
    'Nonaktifkan varian lama agar histori tetap tersedia.',
  );
  const [product] = p.id
    ? await db.query<{ id: string }[]>(
        `WITH saved AS(UPDATE catalog.products SET name=$2,description=$3,category_id=$4,product_type=$5,is_active=$6,is_sellable=$7,is_purchasable=$8,is_stock_tracked=$9,is_recipe_ingredient=$10,version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$11 AND version=$12 RETURNING id) SELECT * FROM saved`,
        [...args, p.id, p.version],
      )
    : await db.query<{ id: string }[]>(
        `INSERT INTO catalog.products(tenant_id,name,description,category_id,product_type,is_active,is_sellable,is_purchasable,is_stock_tracked,is_recipe_ingredient) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        args,
      );
  requireValid(product, 'Produk berubah atau tidak tersedia. Muat ulang katalog.');
  if (p.id)
    await db.query('DELETE FROM catalog.product_barcodes WHERE variant_id=ANY($1::uuid[])', [
      old.map((o) => o.id),
    ]);
  for (const v of p.variants) {
    const original = old.find((o) => o.id === v.id);
    const base = v.units[0]?.unit;
    requireValid(!v.id || original, 'Varian bukan milik produk ini.');
    requireValid(
      !original?.used || (original.base === base && original.type === p.type && p.tracked),
      'Pelacakan stok, tipe dan satuan dasar sudah dipakai dalam transaksi.',
    );
    const [variant] = await db.query<{ id: string }[]>(
      `INSERT INTO catalog.product_variants(tenant_id,id,product_id,name,sku,is_active,base_unit_id) VALUES($1,coalesce($2::uuid,uuidv7()),$3,$4,$5,$6,$7)
 ON CONFLICT(tenant_id,id) DO UPDATE SET name=$4,sku=$5,is_active=$6,base_unit_id=$7 RETURNING id`,
      [tid, v.id, product.id, v.name, v.sku || generate('SKU-'), v.active, base],
    );
    requireValid(variant, 'Varian tidak ditemukan.');
    if (v.id)
      await db.query('UPDATE catalog.product_units SET is_active=false WHERE variant_id=$1', [
        v.id,
      ]);
    for (const pack of v.units) {
      requireValid(
        master.units.some((u) => u.id === pack.unit),
        'Satuan tidak tersedia.',
      );
      const keys = [tid, variant.id, pack.unit];
      await db.query(
        `INSERT INTO catalog.product_units(tenant_id,variant_id,unit_id,factor) VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id,variant_id,unit_id) DO UPDATE SET factor=$4,is_active=true`,
        [...keys, pack.factor],
      );
      await db.query(
        `INSERT INTO catalog.product_barcodes(tenant_id,variant_id,unit_id,code,internal) SELECT $1,$2,$3,value,n=1 FROM unnest($4::text[]) WITH ORDINALITY AS b(value,n)`,
        [...keys, [pack.internal || generate('P'), ...pack.supplier]],
      );
      await prices(variant.id, pack);
    }
  }
  return product.id;
}
export async function markVariantUsed(db: EntityManager, variant: string) {
  const [row] = await db.query<unknown[]>(
    'WITH changed AS (UPDATE catalog.product_variants SET used_at=coalesce(used_at,now()) WHERE id=$1 RETURNING id) SELECT * FROM changed',
    [variant],
  );
  requireValid(row, 'Varian tidak ditemukan.');
}
