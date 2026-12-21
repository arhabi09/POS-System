import { createHash } from 'node:crypto';
import { ConflictError } from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';
import {
  paymentCommandSchema,
  type PaymentActor,
  type PaymentCommand,
  type PaymentHooks,
} from '../domain/commands.js';
import { canVerify, permitted, remaining, requireFunds, units } from '../domain/rules.js';

const methodJoin = 'JOIN payment.method_versions m USING(tenant_id,outlet_id,method_id,version)';
const receipts = `SELECT p.id,p.amount,p.order_id,p.method,p.reference,p.due_date,m.account,m.provider,
 coalesce(x.amount,0) excess,(x.amount IS NOT NULL AND z.id IS NULL) needs_resolution,
 CASE WHEN p.method='transfer' THEN 0 ELSE p.amount-coalesce((SELECT sum(gross) FROM payment.settlements WHERE tenant_id=p.tenant_id AND payment_id=p.id),0) END AS unsettled,
 coalesce((SELECT sum(amount) FROM payment.refunds WHERE tenant_id=p.tenant_id AND payment_id=p.id),0) AS refunded
 FROM payment.payments p
 LEFT JOIN payment.overpayments x ON (x.tenant_id,x.payment_id)=(p.tenant_id,p.id)
 LEFT JOIN payment.resolutions z ON (z.tenant_id,z.payment_id)=(p.tenant_id,p.id)
 JOIN payment.reports r ON (r.tenant_id,r.id)=(p.tenant_id,p.report_id)
 JOIN payment.method_versions m ON (m.tenant_id,m.outlet_id,m.method_id,m.version)=(r.tenant_id,r.outlet_id,r.method_id,r.version)
 WHERE p.tenant_id=$1 AND r.outlet_id=$2`;
const statements = `SELECT s.*,s.amount-coalesce((SELECT sum(amount) FROM payment.matches WHERE tenant_id=s.tenant_id AND statement_id=s.id),0) AS remaining
 FROM payment.statements s WHERE s.tenant_id=$1 AND s.outlet_id=$2`;
const sources = `SELECT s.*,s.amount-coalesce((SELECT sum(amount) FROM payment.matches WHERE tenant_id=s.tenant_id AND source_id=s.id),0) AS remaining
 FROM payment.bank_sources s JOIN payment.operations o USING(tenant_id,id) WHERE s.tenant_id=$1 AND o.outlet_id=$2`;

export async function readCashierMethods(
  db: EntityManager,
  tid: string,
  outlet: string,
  terminal: string,
) {
  return db.query<
    {
      account: string;
      qr_cipher: Buffer | null;
      merchant_name: string | null;
      nmid: string | null;
      method_id: string;
      version: number;
      channel: string;
      provider: string;
      verification: string;
    }[]
  >(
    `
 SELECT method_id,version,channel,provider,verification,account,merchant_name,nmid,qr_cipher FROM (
 SELECT DISTINCT ON(method_id) * FROM payment.method_versions WHERE tenant_id=$1 AND outlet_id=$2 ORDER BY method_id,version DESC
 ) latest WHERE enabled AND (terminal_id IS NULL OR terminal_id=$3)`,
    [tid, outlet, terminal],
  );
}

export async function readPayments(db: EntityManager, tid: string, outlet: string) {
  const read = (sql: string) => db.query<Record<string, unknown>[]>(sql, [tid, outlet]);
  return {
    methods: await read(
      `SELECT m.method_id,m.version,m.channel,m.account,m.provider,m.verification,m.enabled,m.merchant_name,m.nmid,m.city,m.terminal_id,
 (SELECT count(*)::int FROM payment.reports r WHERE r.tenant_id=m.tenant_id AND r.outlet_id=m.outlet_id AND r.method_id=m.method_id AND NOT EXISTS(SELECT 1 FROM payment.decisions d WHERE d.report_id=r.id)) pending_count,
 (SELECT trim_scale(coalesce(sum(r.amount),0))::text FROM payment.reports r WHERE r.tenant_id=m.tenant_id AND r.outlet_id=m.outlet_id AND r.method_id=m.method_id AND NOT EXISTS(SELECT 1 FROM payment.decisions d WHERE d.report_id=r.id)) pending_amount
 FROM (SELECT DISTINCT ON(method_id) * FROM payment.method_versions WHERE tenant_id=$1 AND outlet_id=$2 ORDER BY method_id,version DESC) m`,
    ),
    qrisVersions: await read(
      "SELECT method_id,version,provider,merchant_name,account FROM payment.method_versions WHERE tenant_id=$1 AND outlet_id=$2 AND channel='qris' AND enabled ORDER BY method_id,version DESC",
    ),
    reports:
      await read(`SELECT r.*,m.channel,m.verification,d.accepted,d.reason FROM payment.reports r ${methodJoin}
 LEFT JOIN payment.decisions d ON d.report_id=r.id AND d.tenant_id=r.tenant_id WHERE r.tenant_id=$1 AND r.outlet_id=$2 ORDER BY r.id DESC LIMIT 500`),
    receipts: await read(
      `SELECT x.*,due_date<current_date AND unsettled>0 overdue FROM (${receipts}) x ORDER BY id DESC LIMIT 500`,
    ),
    deposits: await read(
      'SELECT customer_id,sum(amount) balance FROM payment.deposit_entries JOIN payment.operations USING(tenant_id,id) WHERE tenant_id=$1 AND outlet_id=$2 GROUP BY customer_id',
    ),
    statements: await read(
      `SELECT x.*,CASE WHEN remaining=0 THEN 'matched' WHEN remaining=amount THEN 'unmatched' ELSE 'partially_matched' END status FROM (${statements}) x ORDER BY posted DESC LIMIT 500`,
    ),
    sources: await read(`SELECT * FROM (${sources}) x WHERE remaining>0 LIMIT 500`),
  };
}

/** Caller verifies shift, terminal, evidence ownership and PIN. All hooks share this transaction. */
export async function runPayment(
  db: EntityManager,
  tid: string,
  a: PaymentActor,
  input: PaymentCommand,
  h: PaymentHooks,
) {
  requireFunds(db.queryRunner?.isTransactionActive, 'Transaksi pembayaran wajib aktif');
  const c = paymentCommandSchema.parse(input);
  const { id } = c;
  const audit =
    c.type === 'method' && c.payload
      ? { ...c, payload: createHash('sha256').update(c.payload).digest('hex') }
      : c.type === 'refund' && a.approverId
        ? { ...c, approverId: a.approverId }
        : c;
  const query = <T>(sql: string, ...args: unknown[]) => db.query<T[]>(sql, [tid, ...args]);
  // Serialize competing imports, deposits and decisions for the same merchant.
  await query('SELECT pg_advisory_xact_lock(hashtextextended($1,92))');
  const [prior] = await query<{ same: boolean; result: string }>(
    `SELECT command=$3::jsonb AND actor=$4 AND outlet_id=$5 AS same,CASE WHEN EXISTS(SELECT FROM payment.reports WHERE tenant_id=$1 AND id=$2 AND review_reason IS NOT NULL) THEN 'review' ELSE result END AS result FROM payment.operations WHERE tenant_id=$1 AND id=$2`,
    id,
    audit,
    a.id,
    a.outlet,
  );
  if (prior) {
    if (!prior.same) throw new ConflictError('PAYMENT_REPLAY', 'ID pembayaran sudah digunakan');
    return { id, status: prior.result };
  }
  let status =
    c.type === 'report'
      ? 'pending'
      : c.type === 'decide'
        ? c.accept
          ? 'confirmed'
          : 'rejected'
        : 'recorded';
  await query(
    'INSERT INTO payment.operations(tenant_id,id,outlet_id,actor,shift_id,terminal_id,business_date,command,result) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    id,
    a.outlet,
    a.id,
    a.shift,
    a.terminal,
    a.businessDate,
    audit,
    status,
  );
  const admin = a.owner || a.verifier;
  const bankSource = (bank: string, amount: string, reference: string) =>
    query('INSERT INTO payment.bank_sources VALUES($1,$2,$3,$4,$5)', id, bank, amount, reference);
  const post = (debit: string, credit: string, amount: string) =>
    h.journal(id, a.businessDate, c.type, [{ debit, credit, amount }]);
  switch (c.type) {
    case 'method': {
      permitted(a.owner && a.pinVerified);
      const qr =
        c.channel === 'qris' && c.enabled && c.payload
          ? h.protectQris(c.payload, c.method, c.version + 1)
          : null;
      requireFunds(c.channel !== 'qris' || !c.enabled || qr, 'QRIS statis diperlukan');
      requireFunds(!c.payload || qr, 'Payload tidak sesuai metode');
      const [last] = await query<{ version: number; channel: string; enabled: boolean }>(
        'SELECT version,channel,enabled FROM payment.method_versions WHERE tenant_id=$1 AND outlet_id=$2 AND method_id=$3 ORDER BY version DESC LIMIT 1',
        a.outlet,
        c.method,
      );
      requireFunds(
        (!last || last.channel === c.channel) && (c.enabled || last?.enabled),
        'Metode tidak sesuai',
      );
      requireFunds((last?.version ?? 0) === c.version, 'Versi metode sudah berubah');
      await query(
        'INSERT INTO payment.method_versions VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',
        c.method,
        c.version + 1,
        id,
        a.outlet,
        c.terminal,
        c.channel,
        c.account,
        qr?.provider ?? c.provider.toUpperCase(),
        c.verification,
        c.enabled,
        c.settlementDays,
        qr?.name,
        qr?.nmid,
        qr?.city,
        qr?.cipher,
      );
      break;
    }
    case 'cancelled': {
      permitted(a.owner);
      const registered = await query(
        `SELECT 1 FROM payment.method_versions m WHERE m.tenant_id=$1 AND m.outlet_id=$2 AND m.method_id=$3 AND m.version=$4 AND m.channel='qris' AND m.enabled
      AND NOT EXISTS(SELECT 1 FROM payment.reports r JOIN payment.method_versions v USING(tenant_id,outlet_id,method_id,version)
      WHERE r.tenant_id=$1 AND (r.evidence=$6 OR (v.provider=m.provider AND r.reference=$5)) AND NOT EXISTS(SELECT FROM payment.decisions d WHERE d.tenant_id=$1 AND d.report_id=r.id AND NOT d.accepted))`,
        a.outlet,
        c.method,
        c.version,
        c.reference,
        c.evidence,
      );
      requireFunds(registered.length, 'QRIS tidak terdaftar atau penerimaan sudah dilaporkan');
      await query(
        "INSERT INTO payment.reports VALUES($1,$2,$3,$4,$5,NULL,$6,$7,$8,'cancelled')",
        id,
        a.outlet,
        c.method,
        c.version,
        c.amount,
        c.reference,
        c.evidence,
      );
      status = 'review';
      break;
    }
    case 'report': {
      permitted(a.cashier && !!a.shift && !!a.terminal);
      const [m] = await query<{
        enabled: boolean;
        channel: string;
        verification: string;
        terminal_id: string | null;
        replaced: Date | null;
        duplicate: boolean;
      }>(
        `SELECT m.*,(SELECT min(o.created) FROM payment.method_versions newer JOIN payment.operations o USING(tenant_id,id)
 WHERE newer.method_id=m.method_id AND newer.outlet_id=m.outlet_id AND newer.version>m.version) replaced,
 EXISTS(SELECT 1 FROM payment.payments p WHERE p.provider=m.provider AND p.reference=$5) duplicate
 FROM payment.method_versions m WHERE m.tenant_id=$1 AND m.outlet_id=$2 AND m.method_id=$3 AND m.version=$4`,
        a.outlet,
        c.method,
        c.version,
        c.reference,
      );
      requireFunds(
        m?.enabled && (!m.terminal_id || m.terminal_id === a.terminal),
        'Metode tidak tersedia',
      );
      const qr = m.channel === 'qris';
      requireFunds(
        qr
          ? c.issuedAt && c.expiresAt && c.paidAt
          : !c.issuedAt && (m.channel === 'transfer' || c.evidence),
        'Bukti atau waktu QR tidak tersedia',
      );
      const issued = Date.parse(c.issuedAt ?? ''),
        expires = Date.parse(c.expiresAt ?? ''),
        paid = Date.parse(c.paidAt ?? '');
      const invoice = await h.lockOrder(c.order);
      const above = units(invoice.remaining) < units(c.amount);
      requireFunds(qr || !above);
      const review = m.duplicate
        ? 'duplicate_reference'
        : m.replaced && (!qr || issued >= m.replaced.getTime())
          ? 'method_changed'
          : qr &&
              (expires - issued !== 300000 ||
                paid < issued ||
                paid >= expires ||
                paid > Date.now() + 60000)
            ? 'expired'
            : above
              ? 'overpaid'
              : null;
      if (review) status = 'review';
      await query(
        'INSERT INTO payment.reports VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        id,
        a.outlet,
        c.method,
        c.version,
        c.order,
        c.amount,
        c.reference,
        c.evidence,
        review,
      );
      break;
    }
    case 'decide': {
      const [r] = await query<{
        terminal_id: string;
        shift_id: string;
        review_reason: string | null;
        verification: string;
        order_id: string | null;
        amount: string;
        account: string;
        provider: string;
        reference: string;
        channel: string;
        settlement_days: number;
      }>(
        `
 SELECT r.*,o.terminal_id,o.shift_id,m.verification,m.channel,m.account,m.provider,m.settlement_days FROM payment.reports r ${methodJoin}
 JOIN payment.operations o ON o.tenant_id=r.tenant_id AND o.id=r.id WHERE r.tenant_id=$1 AND r.outlet_id=$2 AND r.id=$3
 AND NOT EXISTS(SELECT 1 FROM payment.decisions WHERE tenant_id=$1 AND report_id=$3)`,
        a.outlet,
        c.report,
      );
      requireFunds(r, 'Laporan tidak ditemukan atau sudah diproses');
      if (r.review_reason) {
        permitted(admin);
        requireFunds(
          !c.accept ||
            r.review_reason === 'expired' ||
            r.review_reason === 'overpaid' ||
            r.review_reason === 'cancelled',
          'Periksa laporan bermasalah terlebih dahulu',
        );
      } else permitted(canVerify(a, r.verification, r.terminal_id, r.shift_id));
      requireFunds(c.accept || c.reason, 'Alasan penolakan wajib diisi');
      await query(
        'INSERT INTO payment.decisions VALUES($1,$2,$3,$4,$5)',
        id,
        c.report,
        c.accept,
        c.reason,
      );
      if (!c.accept) break;
      const invoice = r.order_id ? await h.lockOrder(r.order_id) : null;
      const applied =
        !invoice || r.review_reason === 'expired'
          ? 0n
          : units(invoice.remaining) < units(r.amount)
            ? units(invoice.remaining)
            : units(r.amount);
      const extra = units(r.amount) - applied;
      requireFunds(
        !extra || (r.channel === 'qris' && admin && !!r.review_reason),
        'Sisa tagihan berubah. Perlu tinjauan.',
      );
      const allocated = String(applied / 10000n);
      const excess = String(extra / 10000n);
      const duplicate = await query(
        `SELECT 1 FROM payment.payments p JOIN payment.reports previous
 ON previous.tenant_id=p.tenant_id AND previous.id=p.report_id
 JOIN payment.reports incoming ON incoming.tenant_id=p.tenant_id AND incoming.id=$2
 WHERE p.tenant_id=$1 AND ((p.provider=$3 AND p.reference=incoming.reference)
 OR previous.evidence=incoming.evidence) LIMIT 1`,
        c.report,
        r.provider,
      );
      requireFunds(!duplicate.length, 'Referensi atau bukti pembayaran sudah digunakan');
      const transfer = r.channel === 'transfer';
      await query(
        `INSERT INTO payment.payments(tenant_id,id,order_id,method,amount,tendered,change,business_date,report_id,provider,reference,due_date)
 VALUES($1,$2,$3,$4,$5,$5,0,$6,$7,$8,$9,$6::date+$10::int)`,
        id,
        r.order_id,
        r.channel,
        r.amount,
        a.businessDate,
        c.report,
        r.provider,
        r.reference,
        transfer ? null : r.settlement_days,
      );
      if (transfer) await bankSource(r.account, r.amount, r.reference);
      if (applied && r.order_id) await h.allocate(id, r.order_id, allocated);
      if (extra) await query('INSERT INTO payment.overpayments VALUES($1,$2,$3)', id, excess);
      await h.journal(id, a.businessDate, c.type, [
        ...(applied
          ? [{ debit: transfer ? '1102' : '1130', credit: '1103', amount: allocated }]
          : []),
        ...(extra ? [{ debit: '1130', credit: '2203', amount: excess }] : []),
      ]);
      break;
    }
    case 'resolve': {
      permitted(a.owner && a.pinVerified);
      const [p] = await query<{ excess: string; unsettled: string; needs_resolution: boolean }>(
        receipts + ' AND p.id=$3',
        a.outlet,
        c.payment,
      );
      requireFunds(p?.needs_resolution, 'Tidak ada kelebihan bayar terbuka');
      const dest = c.destination;
      if (dest.type === 'deposit') {
        await h.checkCustomer(dest.customer);
        await query(
          'INSERT INTO payment.deposit_entries VALUES($1,$2,$3,$4,NULL,NULL)',
          id,
          dest.customer,
          p.excess,
        );
      } else requireFunds(units(p.unsettled) === 0n, 'Tunggu pencairan sebelum refund');
      await query(
        'INSERT INTO payment.resolutions VALUES($1,$2,$3,$4)',
        c.payment,
        id,
        dest.type === 'deposit' ? id : null,
      );
      await post('2203', dest.type === 'deposit' ? '2201' : '1102', p.excess);
      break;
    }
    case 'deposit':
    case 'redeem': {
      const add = c.type === 'deposit';
      permitted(add ? admin : admin || (a.cashier && !!a.shift));
      await h.checkCustomer(c.customer);
      if (add) {
        await bankSource(c.account, c.amount, c.reference);
        await post('1102', '2201', c.amount);
      } else {
        const order = await h.lockOrder(c.order);
        const [balance] = await query<{ amount: string }>(
          'SELECT coalesce(sum(amount),0) amount FROM payment.deposit_entries JOIN payment.operations USING(tenant_id,id) WHERE tenant_id=$1 AND outlet_id=$2 AND customer_id=$3',
          a.outlet,
          c.customer,
        );
        requireFunds(
          order.customer === c.customer &&
            units(order.remaining) >= units(c.amount) &&
            balance &&
            units(balance.amount) >= units(c.amount),
        );
        await h.allocate(id, c.order, c.amount);
        await post('2201', '1103', c.amount);
      }
      await query(
        'INSERT INTO payment.deposit_entries VALUES($1,$2,$3,$4,$5,$6)',
        id,
        c.customer,
        add ? c.amount : '-' + c.amount,
        add ? c.account : null,
        add ? c.reference : null,
      );
      break;
    }
    case 'settle':
    case 'refund': {
      permitted(admin);
      const [p] = await query<{
        order_id: string;
        method: string;
        unsettled: string;
        amount: string;
        excess: string;
        refunded: string;
        account: string;
      }>(receipts + ' AND p.id=$3', a.outlet, c.payment);
      requireFunds(p, 'Penerimaan tidak ditemukan');
      if (c.type === 'settle') {
        requireFunds(p.method !== 'transfer' && units(c.gross) <= units(p.unsettled));
        const net = remaining(c.gross, c.fee);
        await query(
          'INSERT INTO payment.settlements VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          id,
          c.payment,
          c.gross,
          c.fee,
          c.bank,
          c.reference,
          c.date,
        );
        await bankSource(c.bank, net, c.reference);
        const lines = [{ debit: '1102', credit: '1130', amount: net }];
        if (units(c.fee) > 0n) lines.push({ debit: '6101', credit: '1130', amount: c.fee });
        await h.journal(id, c.date, c.type, lines);
      } else {
        permitted(a.pinVerified && (!c.account || c.account === p.account || a.specialApproval));
        requireFunds(
          units(c.amount) + units(p.refunded) <=
            units(p.amount) - units(p.excess) - (p.method === 'transfer' ? 0n : units(p.unsettled)),
        );
        await query(
          'INSERT INTO payment.refunds VALUES($1,$2,$3,$4,$5)',
          id,
          c.payment,
          c.amount,
          c.account ?? p.account,
        );
        await h.reverse(id, p.order_id, c.amount);
        await post('1103', '1102', c.amount);
      }
      break;
    }
    case 'import': {
      permitted(admin);
      for (const row of c.rows) {
        const inserted = await query(
          `INSERT INTO payment.statements(tenant_id,outlet_id,bank,reference,amount,posted,description,sender)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
          a.outlet,
          c.bank,
          row.reference,
          row.amount,
          row.date,
          row.description,
          row.sender,
        );
        if (!inserted.length) {
          const existing = await query(
            'SELECT id FROM payment.statements WHERE tenant_id=$1 AND outlet_id=$2 AND bank=$3 AND reference=$4 AND amount=$5 AND posted=$6 AND description=$7 AND sender IS NOT DISTINCT FROM $8',
            a.outlet,
            c.bank,
            row.reference,
            row.amount,
            row.date,
            row.description,
            row.sender,
          );
          requireFunds(existing.length, 'Referensi mutasi memiliki isi berbeda');
        }
      }
      break;
    }
    case 'match': {
      permitted(admin);
      const [s] = await query<{ remaining: string; bank: string }>(
        statements + ' AND s.id=$3',
        a.outlet,
        c.statement,
      );
      requireFunds(s && units(s.remaining) >= c.items.reduce((n, i) => n + units(i.amount), 0n));
      for (const item of c.items) {
        const [src] = await query<{ remaining: string; bank: string }>(
          sources + ' AND s.id=$3',
          a.outlet,
          item.source,
        );
        requireFunds(src && src.bank === s.bank && units(src.remaining) >= units(item.amount));
        await query(
          'INSERT INTO payment.matches VALUES($1,$2,$3,$4,$5)',
          id,
          c.statement,
          item.source,
          item.amount,
        );
      }
      break;
    }
  }
  return { id, status };
}
