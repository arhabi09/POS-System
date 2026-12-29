import { createHash, randomUUID } from 'node:crypto';
import { submitStock } from './inventory.js';
import { stockAmount, quantitySchema, placeSchema, type StockAction } from '@pos/contracts';
import { quota } from '@pos/backend-subscription';
import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Req,
  Inject,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import {
  retailItemInput,
  productSchema,
  quoteSchema,
  categorySchema,
  unitSchema,
  type Offer,
} from '@pos/contracts';
import {
  masters,
  products,
  editMaster,
  saveProduct,
  lockCatalog,
  CatalogError,
} from '@pos/backend-catalog';
import { priceHistory, quote, savePrices } from '@pos/backend-pricing';
import { Sessions, audit, type Actor } from './sessions.js';
import { parse } from './security.js';

function access(actor: Actor, permission = 'products.read') {
  const a = actor.context.active;
  if (!a?.permissions.includes('products.read') || !a.permissions.includes(permission))
    throw new ForbiddenException();
  return a;
}
async function mutation<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CatalogError) throw new ConflictException(err.message);
    const db = z.object({ code: z.string(), constraint: z.string().optional() }).safeParse(err);
    if (db.success) {
      const key = db.data.constraint ?? '';
      if (db.data.code === '23505')
        throw new ConflictException(
          key.includes('sku')
            ? 'SKU sudah terpakai.'
            : key.includes('barcode')
              ? 'Barcode sudah terpakai.'
              : 'Nama atau kode sudah terpakai.',
        );
      if (db.data.code === '23503') throw new BadRequestException('Relasi katalog tidak tersedia.');
    }
    throw err;
  }
}
export async function offers(db: EntityManager, body: unknown, outlets: string[], device?: string) {
  const input = parse(quoteSchema, body);
  if (input.outlet && !outlets.includes(input.outlet)) throw new ForbiddenException();
  if (device) {
    input.outlet = device;
    delete input.date;
  }
  const [now] = await db.query<{ today: string }[]>(
    'SELECT (now() AT TIME ZONE timezone)::date::text today FROM core.tenants',
  );
  if (!now) throw new ForbiddenException();
  const { units, categories } = await masters(db);
  const code = (id?: string) => units.find((u) => u.id === id)?.code ?? '';
  const q = input.query.toLowerCase();
  const hits: Offer[] = [],
    exact: Offer[] = [];
  for (const p of await products(db, input.query)) {
    const general =
      p.name.toLowerCase().includes(q) ||
      categories
        .find((c) => c.id === p.category)
        ?.name.toLowerCase()
        .includes(q);
    for (const v of p.variants) {
      if (!v.active || !v.id) continue;
      for (const u of v.units) {
        const match = u.internal === input.query || u.supplier.includes(input.query);
        if (
          !match &&
          ((!general && !v.name.toLowerCase().includes(q) && !v.sku.toLowerCase().includes(q)) ||
            hits.length >= 50)
        )
          continue;
        (match ? exact : hits).push({
          name: p.name,
          sku: v.sku,
          variant: v.name,
          unit: code(u.unit),
          baseUnit: code(v.units[0]?.unit),
          unitId: u.unit,
          fractional: units.find((x) => x.id === u.unit)?.fractional ?? false,
          variantId: v.id,
          ...quote(u, input, input.date ?? now.today),
        });
      }
    }
  }
  return exact.length ? exact : hits;
}
/** Kasir hanya boleh membuat barang eceran tanpa mutasi stok. */
export async function createRetailItem(db: EntityManager, tid: string, mid: string, body: unknown) {
  const input = parse(retailItemInput, body);
  const [tenant] = await db.query<{ business_type: string }[]>(
    'SELECT business_type FROM core.tenants WHERE id=$1 FOR SHARE',
    [tid],
  );
  if (tenant?.business_type !== 'retail') throw new ForbiddenException();
  await lockCatalog(db, tid);
  const [count] = await db.query<{ n: number }[]>('SELECT count(*)::int n FROM catalog.products');
  if ((count?.n ?? 0) >= (await quota(db, 'products')))
    throw new ConflictException('Kuota produk tercapai.');
  const master = await masters(db);
  const pcs = master.units.find((u) => u.code === 'PCS');
  if (!pcs) throw new BadRequestException('Buat satuan PCS di dashboard terlebih dahulu.');
  const product = parse(productSchema, {
    name: input.name,
    category: null,
    description: '',
    type: 'standard',
    version: 0,
    active: true,
    tracked: true,
    sellable: true,
    purchasable: true,
    ingredient: false,
    variants: [
      {
        name: 'Default',
        active: true,
        sku: '',
        units: [
          {
            unit: pcs.id,
            factor: '1',
            internal: '',
            supplier: [input.barcode],
            price: input.price,
            rules: [],
          },
        ],
      },
    ],
  });
  await db.query("SELECT set_config('app.audit_device','Android',true)");
  const id = await mutation(() =>
    saveProduct(db, tid, product, master, (variant, pack) =>
      savePrices(db, tid, { member: mid }, variant, pack, 'Produk retail dari kasir'),
    ),
  );
  await audit(db, 'product.created', null, tid, id);
  return { id };
}
@Controller('catalog')
export class CatalogController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get()
  list(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = access(actor);
      const data = await products(actor.db);
      const capacity = await quota(actor.db, 'products');
      for (const p of data)
        for (const v of p.variants)
          for (const u of v.units)
            u.rules = u.rules.filter((r) => !r.outlet || a.outlets.includes(r.outlet));
      return {
        ...(await masters(actor.db)),
        products: data,
        limit: Number.isFinite(capacity) ? capacity : null,
      };
    });
  }
  @Post('master')
  master(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) => {
      const input = parse(z.union([unitSchema, categorySchema]), body);
      const a = access(actor, input.id ? 'products.update' : 'products.create');
      return mutation(() => editMaster(actor.db, a.id, input));
    });
  }
  @Post('products')
  save(@Req() req: FastifyRequest, @Body() body: unknown) {
    const fields = parse(
      z.strictObject({
        products: z.array(productSchema).min(1).max(500),
        opening: z
          .strictObject({
            outlet: z.uuid(),
            lines: z
              .array(
                z.strictObject({
                  sku: z.string().trim().toUpperCase().min(1),
                  location: placeSchema,
                  quantity: quantitySchema,
                  cost: stockAmount,
                }),
              )
              .min(1)
              .max(1000),
          })
          .optional(),
        reason: z.string().trim().min(1).max(255),
      }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const { db, uid } = actor;
      const a = access(actor);
      await lockCatalog(db, a.id);
      const agent = req.headers['user-agent'] ?? '';
      const browser =
        ['Edg', 'Firefox', 'Chrome', 'Safari'].find((name) => agent.includes(name + '/')) ??
        'Browser';
      await db.query("SELECT set_config('app.audit_device',$1,true)", [
        'Web · ' +
          browser +
          ' · ' +
          createHash('sha256').update(actor.sid).digest('hex').slice(0, 12),
      ]);
      if (/\b(pin|password|token|bearer|otp)\b/i.test(fields.reason))
        throw new BadRequestException('Hapus informasi autentikasi dari alasan.');
      const master = await masters(db);
      const [count] = await db.query<{ n: number }[]>(
        'SELECT count(*)::int n FROM catalog.products',
      );
      const added = fields.products.filter((p) => !p.id).length;
      if (added && (count?.n ?? 0) + added > (await quota(db, 'products')))
        throw new ConflictException('Kuota produk tercapai.');
      const ids: string[] = [];
      for (const p of fields.products) {
        access(actor, p.id ? 'products.update' : 'products.create');
        if (p.id) {
          const restricted = await db.query<unknown[]>(
            `SELECT 1 FROM pricing.product_prices s JOIN catalog.product_variants v ON v.id=s.variant_id,
 jsonb_array_elements(s.rules) r WHERE v.product_id=$1 AND r->>'outlet' IS NOT NULL AND NOT ((r->>'outlet')=ANY($2::text[])) LIMIT 1`,
            [p.id, a.outlets],
          );
          if (restricted.length)
            throw new ForbiddenException('Produk memiliki harga outlet di luar akses Anda.');
        }
        const id = await mutation(() =>
          saveProduct(db, a.id, p, master, (variant, pack) => {
            if (pack.rules.some((r) => r.outlet && !a.outlets.includes(r.outlet)))
              throw new ForbiddenException();
            return savePrices(db, a.id, uid, variant, pack, fields.reason);
          }),
        );
        ids.push(id);
        await audit(db, p.id ? 'product.updated' : 'product.created', uid, a.id, id);
      }
      if (fields.opening) {
        const { outlet, lines } = fields.opening;
        if (!a.is_owner || !a.outlets.includes(outlet)) throw new ForbiddenException();
        if (added !== ids.length)
          throw new BadRequestException('Stok awal hanya untuk produk baru.');
        const variants = await db.query<{ id: string; sku: string }[]>(
          'SELECT id,sku FROM catalog.product_variants WHERE product_id=ANY($1::uuid[])',
          [ids],
        );
        const actions = lines.map((line): StockAction => {
          const variant = variants.find((v) => v.sku === line.sku);
          if (!variant) throw new BadRequestException('SKU stok awal tidak ditemukan.');
          return {
            variant: variant.id,
            requestId: randomUUID(),
            quantity: line.quantity,
            location: line.location,
            cost: line.cost,
            kind: 'opening',
            reason: fields.reason === 'Impor Excel' ? 'Impor stok awal Excel' : 'Stok awal produk',
          };
        });
        await submitStock(
          db,
          { oid: outlet, tid: a.id, mid: a.mid, owner: a.is_owner, permissions: a.permissions },
          actions,
        );
      }
      return { ids };
    });
  }
  @Get('history/:id')
  history(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = access(actor, 'products.update');
      if (!a.is_owner) throw new ForbiddenException();
      return priceHistory(actor.db, parse(z.uuid(), id));
    });
  }
  @Post('quote')
  preview(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, (actor) =>
      offers(actor.db, body, access(actor).outlets),
    );
  }
}
