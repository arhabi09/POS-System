import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';

import {
  plans,
  storageMB,
  resources,
  type Billing,
  type Invoice,
  type Checkout,
  type BillingCommand,
  type BillingPayment,
} from '@pos/contracts';
import { DomainError } from '@pos/backend-shared-kernel';
import { PDFDocument } from 'pdf-lib';
import { price, prorate, limits } from '../domain/billing.js';
import { subscription } from './setup.js';
type Sub = NonNullable<Awaited<ReturnType<typeof subscription>>>;
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DomainError('BILLING', message);
}
async function invoices(db: EntityManager) {
  const rows = await db.query<
    { body: Invoice; status: Invoice['status']; reference: string | null; paid: Date | null }[]
  >('SELECT body,status,reference,paid FROM subscription.invoices ORDER BY issued DESC');
  return rows.map(({ body, status, reference, paid }) => ({
    ...body,
    status,
    reference,
    paid: paid?.toISOString() ?? null,
  }));
}
async function issue(
  db: EntityManager,
  s: Sub,
  choice: Checkout,
  voucher: string,
  upgrade: boolean,
) {
  const { pricing, at, deadline, tenant_id } = s;
  const base = price(choice, pricing);
  check(base, 'Hubungi pengelola untuk menetapkan harga kontrak Enterprise.');
  const lines = base.lines;
  let total = base.total;
  let kind: Invoice['kind'] = s.ends ? 'renewal' : 'start';
  if (upgrade) {
    kind = 'upgrade';
    const current = price(s.choice, pricing);
    check(current && current.total < total, 'Nilai peningkatan paket harus positif.');
    const difference = total - current.total;
    total = prorate(difference, +s.started, +deadline, +at);
    lines.push(
      ['Kredit paket saat ini', -current.total],
      [
        'Prorata sisa ' +
          String(+deadline - +at) +
          ' / ' +
          String(+deadline - +s.started) +
          ' ms (pembulatan ke atas)',
        total - difference,
      ],
    );
  }
  if (voucher) {
    const [discount] = await db.query<{ percent: number }[]>(
      `WITH claim AS (UPDATE subscription.promos SET used=used+1 WHERE code=$1 AND valid_from<=now() AND valid_to>now() AND min_months<=$2 AND (plan IS NULL OR plan=$3) AND used<capacity AND NOT EXISTS(SELECT FROM subscription.invoices WHERE status!='void' AND body->>'voucher'=$1) RETURNING percent) SELECT * FROM claim`,
      [voucher, choice.months, choice.plan],
    );
    check(discount, 'Voucher tidak berlaku atau kuotanya habis.');
    const amount = Math.floor((total * discount.percent) / 100);
    lines.push(['Voucher ' + voucher, -amount]);
    total -= amount;
  }
  check(Number.isSafeInteger(total) && total > 0, 'Periksa harga paket.');
  const id = randomUUID();
  const due = upgrade ? deadline : s.ends && deadline > at ? deadline : at;
  const body: Invoice = {
    id,
    choice,
    lines,
    kind,
    total,
    version: pricing.version,
    voucher,
    issued: at.toISOString(),
    due: due.toISOString(),
    description: upgrade
      ? 'Upgrade sampai ' + deadline.toISOString()
      : String(choice.months) +
        ' bulan mulai ' +
        due.toISOString() +
        ' atau saat pelunasan jika lebih lambat',
    status: 'open',
    paid: null,
    reference: null,
  };
  await db.query('INSERT INTO subscription.invoices(tenant_id,id,body) VALUES($1,$2,$3)', [
    tenant_id,
    id,
    body,
  ]);
}
async function cancel(db: EntityManager, i: Invoice) {
  await db.query("UPDATE subscription.invoices SET status='void' WHERE id=$1 AND status='open'", [
    i.id,
  ]);
  if (i.voucher)
    await db.query('UPDATE subscription.promos SET used=used-1 WHERE code=$1', [i.voucher]);
}
export async function remind(db: EntityManager, s: Sub) {
  if (s.free || s.prepaid || s.state === 'cancelled' || s.status === 'cancelled') return;
  const days = Math.ceil((+s.deadline - +s.at) / 86400000);
  if ([7, 3, 1].includes(days))
    await db.query('INSERT INTO subscription.reminders VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [
      s.tenant_id,
      s.deadline,
      days,
    ]);
  if (days <= 7 && s.automatic && price(s.upcoming ?? s.choice, s.pricing)) {
    const [open] = await db.query<{ body: Invoice }[]>(
      "SELECT body FROM subscription.invoices WHERE status='open'",
    );
    if (open && open.body.kind === 'upgrade' && days <= 0) await cancel(db, open.body);
    else if (open) return;
    await issue(db, s, s.upcoming ?? s.choice, '', false);
  }
}
export async function billing(
  db: EntityManager,
  c: BillingCommand,
  actor: string,
): Promise<Billing> {
  const s = await subscription(db, true);
  check(s, 'Langganan tidak ditemukan.');
  check(!s.free || c.type === 'view', 'Paket Free dikelola oleh pemilik platform.');
  let open = (await invoices(db)).find((i) => i.status === 'open');
  if (open?.kind === 'upgrade' && s.at >= s.deadline) {
    await cancel(db, open);
    open = undefined;
  }
  if (c.type === 'renew') {
    check(s.enabled, 'Lunasi tagihan untuk mengatur perpanjangan.');
    s.automatic = c.enabled;
    const state = s.ends ? (c.enabled ? 'active' : 'cancelled') : 'trialing';
    await db.query('UPDATE subscription.subscriptions SET automatic=$1,status=$2', [
      s.automatic,
      state,
    ]);
    if (!c.enabled && open && open.kind !== 'upgrade') {
      await cancel(db, open);
      await db.query('UPDATE subscription.subscriptions SET upcoming=null');
    }
  } else if (c.type === 'void') {
    check(open && open.id === c.id, 'Tagihan sudah ditutup.');
    await cancel(db, open);
    await db.query(
      "UPDATE subscription.subscriptions SET upcoming=null,automatic=false,status=CASE WHEN ends>now() THEN 'cancelled' ELSE status END",
    );
  } else if (c.type === 'order') {
    check(!open && !s.prepaid, 'Selesaikan atau batalkan tagihan sebelumnya.');
    const choice = { plan: c.plan, addons: c.addons, months: c.months };
    for (const k of resources)
      check(
        !c.addons[k] || s.pricing.limits[c.plan][k] !== null,
        'Hapus add-on untuk kuota tanpa batas.',
      );
    const active = s.ends && s.at < s.deadline;
    const upgrade =
      !!active &&
      (plans.indexOf(c.plan) > plans.indexOf(s.plan) ||
        (c.plan === s.plan && resources.some((k) => c.addons[k] > s.packs[k])));
    if (upgrade)
      check(
        c.months === s.months &&
          resources.every(
            (k) => (limits(choice, s.pricing)[k] ?? Infinity) >= (s.limits[k] ?? Infinity),
          ),
        'Upgrade harus mempertahankan siklus dan kuota saat ini.',
      );
    await issue(db, s, choice, c.voucher, upgrade);
    if (active && !upgrade)
      await db.query('UPDATE subscription.subscriptions SET upcoming=$1', [choice]);
  }
  if (c.type !== 'view')
    await db.query('INSERT INTO subscription.events(tenant_id,event,body) VALUES($1,$2,$3)', [
      s.tenant_id,
      randomUUID(),
      { actor, command: c },
    ]);
  const fresh = await subscription(db);
  check(fresh, 'Langganan tidak ditemukan.');
  await remind(db, fresh);
  const [used] = await db.query<Billing['used'][]>(
    `SELECT (SELECT count(*)::int FROM sales.orders WHERE business_date>=date_trunc('month',now() AT TIME ZONE 'Asia/Jakarta')::date AND business_date<(date_trunc('month',now() AT TIME ZONE 'Asia/Jakarta')+interval '1 month')::date) transactions,(SELECT count(*)::int FROM core.outlets) outlets,(SELECT count(*)::int FROM identity.devices WHERE revoked_at IS NULL AND NOT provisional) devices,(SELECT count(*)::int FROM core.tenant_memberships WHERE status='active' AND NOT is_owner) staff,(SELECT count(*)::int FROM catalog.products) products`,
  );
  check(used, 'Kuota tidak tersedia.');
  const reminders = await db.query<{ days: number }[]>(
    'SELECT days FROM subscription.reminders WHERE deadline=$1 ORDER BY days',
    [fresh.deadline],
  );
  return {
    used,
    free: fresh.free,
    storageBytes: await storageUsed(db),
    limits: fresh.limits,
    choice: fresh.choice,
    status: fresh.state,
    auto: fresh.automatic,
    start: fresh.started.toISOString(),
    end: fresh.deadline.toISOString(),
    next: fresh.upcoming,
    pricing: fresh.pricing,
    invoices: await invoices(db),
    reminders: (fresh.free ||
    fresh.prepaid ||
    fresh.status === 'cancelled' ||
    fresh.at >= fresh.deadline
      ? []
      : reminders.slice(0, 1)
    ).map((r) => 'H-' + String(r.days) + ' · Masa berlaku paket segera berakhir.'),
  };
}
export async function settle(db: EntityManager, c: BillingPayment) {
  const s = await subscription(db, true);
  check(s && s.tenant_id === c.tenant, 'Usaha tidak ditemukan.');
  const i = (await invoices(db)).find((x) => x.id === c.invoice);
  check(i && i.total === c.amount, 'Tagihan atau jumlah tidak cocok.');
  const event = 'gateway:' + c.event;
  const [seen] = await db.query<{ body: typeof c }[]>(
    'SELECT body FROM subscription.events WHERE event=$1',
    [event],
  );
  if (seen) {
    check(
      seen.body.invoice === i.id &&
        seen.body.transaction === c.transaction &&
        seen.body.paid === c.paid,
      'Event tidak cocok.',
    );
    return { duplicate: true };
  }
  check(
    i.status !== 'void' && (i.status !== 'paid' || i.reference === c.transaction),
    'Tagihan sudah ditutup.',
  );
  await db.query('INSERT INTO subscription.events(tenant_id,event,body) VALUES($1,$2,$3)', [
    c.tenant,
    event,
    c,
  ]);
  if (!c.paid || i.status === 'paid') return { duplicate: i.status === 'paid' };
  const { plan, months, addons } = i.choice;
  if (i.kind === 'upgrade') {
    check(s.at < s.deadline, 'Periode upgrade berakhir.');
    await db.query('UPDATE subscription.subscriptions SET plan=$1,packs=$2', [plan, addons]);
  } else if (s.ends && s.at < s.deadline) {
    await db.query(
      "UPDATE subscription.subscriptions SET upcoming=$1,prepaid=true,status='active'",
      [i.choice],
    );
  } else {
    await db.query(
      "UPDATE subscription.subscriptions SET started=now(),ends=now()+make_interval(months=>$1),status='active',plan=$2,packs=$3,months=$1,upcoming=null,prepaid=false",
      [months, plan, addons],
    );
  }
  await db.query(
    "UPDATE subscription.invoices SET status='paid',paid=now(),reference=$1 WHERE id=$2",
    [c.transaction, c.invoice],
  );
  return { activated: true };
}
export async function invoicePdf(db: EntityManager, id: string) {
  const i = (await invoices(db)).find((x) => x.id === id);
  check(i, 'Tagihan tidak ditemukan.');
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([665, 780]);
  const rows = [
    'POS UMKM / Invoice ' + i.id,
    'Terbit ' + i.issued,
    'Jatuh tempo ' + i.due,
    i.description,
    'Harga ' + i.version,
    ...i.lines.map(([label, value]) => label + '   IDR ' + value.toLocaleString('id-ID')),
    'Total IDR ' + i.total.toLocaleString('id-ID'),
  ];
  rows.forEach((line, n) => {
    page.drawText(line.replace(/[^ -~]/g, '?'), {
      x: 32,
      y: 720 - 32 * n,
      size: n === 0 ? 15 : 11,
    });
  });
  return Buffer.from(await pdf.save());
}

async function storageUsed(db: EntityManager) {
  const [row] = await db.query<{ bytes: string }[]>(
    "SELECT coalesce(sum(size),0) bytes FROM file_storage.files WHERE status IN ('ready','pending')",
  );
  return Number(row?.bytes ?? 0);
}
// Serialisasikan reservasi sampai baris pending tersimpan di transaksi pemanggil.
export async function reserveUpload(db: EntityManager, bytes: number) {
  const s = await subscription(db, true);
  check(s?.enabled, 'Langganan tidak aktif.');
  // Tutup reservasi lama sebelum memakai kembali ruangnya. Complete juga mengunci baris file.
  await db.query(
    "UPDATE file_storage.files SET status='rejected' WHERE status='pending' AND created_at<=now()-interval '24 hours'",
  );
  const max = storageMB[s.plan];
  check(
    max === null || (await storageUsed(db)) + bytes <= max * 1000000,
    'Kuota penyimpanan paket habis.',
  );
}
export async function changeFree(db: EntityManager, enabled: boolean, admin: string) {
  const s = await subscription(db, true);
  check(s, 'Langganan tidak ditemukan.');
  check(s.free !== enabled, 'Status Free sudah berubah. Muat ulang detail toko.');
  if (enabled) {
    check(
      !s.prepaid &&
        !s.upcoming &&
        (s.state === 'trialing' || s.state === 'expired' || s.state === 'suspended'),
      'Masa berbayar atau tenggang belum selesai.',
    );
    check(
      !(await db.query<unknown[]>("SELECT 1 FROM subscription.invoices WHERE status='open'"))
        .length,
      'Selesaikan atau batalkan tagihan terbuka dahulu.',
    );
  }
  await db.query(
    `UPDATE subscription.subscriptions SET automatic=false,status=CASE WHEN $1 THEN 'free' WHEN ends IS NULL THEN 'trialing' ELSE 'cancelled' END`,
    [enabled],
  );
  await db.query('INSERT INTO subscription.events(tenant_id,event,body) VALUES($1,$2,$3)', [
    s.tenant_id,
    randomUUID(),
    { admin, action: enabled ? 'grant_free' : 'revoke_free', plan: s.plan },
  ]);
}
