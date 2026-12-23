import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { AuthorizationError, ConflictError } from '@pos/backend-shared-kernel';
import { type Command, ensure, fixed, decimal, round, scale } from '../domain/purchase.js';
import {
  type Actor,
  type Item,
  scoped,
  preview,
  items,
  invoices,
  funds,
  replacements,
  catalog,
  policy,
} from './queries.js';

type Journal = { debit: string; credit: string; amount: string };
export type Hooks = {
  file: (id: string) => Promise<void>;
  stock: (action: {
    kind: 'purchase' | 'purchase_cost' | 'purchase_return';
    requestId: string;
    location: 'warehouse' | 'store';
    variant: string;
    reason: string;
    quantity: string;
    damage: string;
    value: string;
    receipt?: string;
  }) => Promise<string>;
  journal: (source: string, kind: string, lines: Journal[]) => Promise<boolean>;
};
export function permit(a: Actor, p: string) {
  if (!a.permissions.includes(p))
    throw new AuthorizationError(
      'PURCHASE_DENIED',
      'Tidak memiliki izin untuk tindakan pembelian ini.',
    );
}
const account = (method: string) =>
  method === 'cash'
    ? '1101'
    : method === 'credit'
      ? '1109'
      : method === 'deposit'
        ? '1107'
        : '1102';
function signed(s: string) {
  return s.startsWith('-') ? -fixed(s.slice(1)) : fixed(s);
}
export async function executePurchase(
  db: EntityManager,
  a: Actor,
  c: Command,
  date: string,
  h: Hooks,
) {
  ensure(db.queryRunner?.isTransactionActive, 'Transaksi pembelian diperlukan.');
  const { tid, mid, oid } = a;
  const { id, type } = c;
  const supplier = 'supplier' in c ? c.supplier : null;
  const q = scoped(db, a);
  const run = <T = Record<string, unknown>>(sql: string, ...args: unknown[]) =>
    db.query<T[]>(sql, [tid, ...args]);
  await run('SELECT pg_advisory_xact_lock(hashtextextended($1,84))');
  const [old] = await run<{ same: boolean }>(
    'SELECT command=$3::jsonb AND outlet_id=$4 AND actor=$5 same FROM purchasing.operations WHERE tenant_id=$1 AND id=$2',
    id,
    c,
    oid,
    mid,
  );
  if (old) {
    if (!old.same) throw new ConflictError('PURCHASE_REPLAY', 'ID pembelian sudah dipakai.');
    return { id };
  }
  const lines: Journal[] = [];
  function post(debit: string, credit: string, n: bigint) {
    if (n)
      lines.push({
        debit: n > 0n ? debit : credit,
        credit: n > 0n ? credit : debit,
        amount: decimal(n > 0n ? n : -n),
      });
  }
  let position = 0;
  const fund = (kind: string, amount: bigint, invoice: string | null = null) =>
    run(
      'INSERT INTO purchasing.funds VALUES($1,$2,$3,$4,$5,$6)',
      id,
      ++position,
      invoice,
      kind,
      String(amount),
    );
  async function pay(invoice: string, amount: bigint, method: string) {
    const [bill] = await q<{ balance: string }>(
      invoices + ' AND i.id=$3 AND i.supplier=$4',
      invoice,
      supplier,
    );
    ensure(
      bill && amount <= BigInt(bill.balance),
      'Faktur tidak sesuai atau pembayaran melebihi sisa tagihan.',
    );
    await fund('paid', amount, invoice);
    post('2101', account(method), amount * scale);
  }
  const item = async (key: string, side: string) => {
    const [row] = await q<Item>(
      items + ' AND i.id=$3 AND o.supplier=$4 AND i.side=$5',
      key,
      supplier,
      side,
    );
    ensure(row, 'Baris dokumen tidak ditemukan untuk pemasok ini.');
    return row;
  };
  async function match(receipt: string, invoice: string, quantity: string) {
    const r = await item(receipt, 'receipt'),
      b = await item(invoice, 'invoice');
    ensure(r.variant === b.variant, 'SKU penerimaan dan faktur berbeda.');
    const qty = fixed(quantity);
    function share(x: Item) {
      const left = fixed(x.remaining);
      ensure(qty <= left, 'Jumlah melebihi sisa pencocokan.');
      return (
        round(BigInt(x.amount) * (fixed(x.quantity) - left + qty), fixed(x.quantity)) -
        BigInt(x.matched)
      );
    }
    const temporary = share(r),
      final = share(b);
    const diff = (final - temporary) * scale;
    const adjustment = diff
      ? signed(
          await h.stock({
            kind: 'purchase_cost',
            requestId: randomUUID(),
            variant: r.variant,
            location: r.location,
            quantity: '0',
            damage: '0',
            value: decimal(diff),
            receipt,
            reason: 'Koreksi ' + r.number + ' · ' + b.number,
          }),
        )
      : 0n;
    await run(
      'INSERT INTO purchasing.matches VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      id,
      receipt,
      invoice,
      quantity,
      String(temporary),
      String(final),
      decimal(adjustment),
    );
    post('2104', '1106', temporary * scale);
    post('1104', '1106', adjustment);
    post('5101', '1106', diff - adjustment);
  }
  if (c.type === 'policy') {
    if (!a.owner)
      throw new AuthorizationError('PURCHASE_DENIED', 'Hanya Owner dapat mengatur ambang.');
  } else if (c.type === 'supplier') {
    permit(a, 'purchasing.create');
    const code = c.code.toUpperCase();
    const conflict = await run(
      'SELECT 1 FROM purchasing.suppliers WHERE tenant_id=$1 AND code=$2 AND id<>$3',
      code,
      c.supplier,
    );
    ensure(!conflict.length, 'Kode pemasok sudah digunakan.');
    await run(
      'INSERT INTO purchasing.suppliers VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id,id) DO UPDATE SET code=excluded.code,profile=excluded.profile',
      c.supplier,
      code,
      { ...c, code },
    );
  }
  const [profile] = await run<{ active: boolean; terms: number }>(
    "SELECT (profile->>'active')::boolean active,(profile->>'terms')::int terms FROM purchasing.suppliers WHERE tenant_id=$1 AND id=$2",
    supplier,
  );
  ensure(!supplier || profile, 'Pemasok tidak ditemukan.');
  if (['draft', 'direct', 'advance'].includes(type)) ensure(profile?.active, 'Pemasok nonaktif.');
  if (
    c.type === 'invoice' ||
    c.type === 'receipt' ||
    c.type === 'direct' ||
    c.type === 'replacement'
  ) {
    const delivery = c.type === 'receipt' ? c.number : c.type === 'invoice' ? '' : c.delivery;
    if (delivery) {
      const used = await run(
        `SELECT 1 FROM purchasing.operations WHERE tenant_id=$1 AND supplier=$2 AND upper(CASE WHEN command->>'type'='receipt' THEN command->>'number' WHEN command->>'type' IN ('direct','replacement') THEN command->>'delivery' END)=upper($3)`,
        supplier,
        delivery,
      );
      ensure(!used.length, 'Surat jalan sudah diterima.');
    }
  }
  const [op] = await run<{ journal_id: string }>(
    'INSERT INTO purchasing.operations(tenant_id,id,outlet_id,actor,supplier,command,business_date) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING journal_id',
    id,
    oid,
    mid,
    supplier,
    c,
    date,
  );
  ensure(op, 'Dokumen tidak tersimpan.');
  switch (c.type) {
    case 'direct':
    case 'invoice':
    case 'receipt': {
      if (c.type !== 'receipt') permit(a, 'purchasing.create');
      if (c.type !== 'invoice' || c.lines.some((l) => l.link)) permit(a, 'purchasing.receive');
      ensure(profile?.active || c.lines.every((l) => l.link), 'Pemasok nonaktif.');
      ensure(
        c.type !== 'receipt' || (!c.pay && !c.invoiceFile && !c.due),
        'Pembayaran harus terkait faktur.',
      );
      ensure(
        c.type !== 'invoice' || (!c.deliveryFile && !c.delivery),
        'Surat jalan hanya untuk penerimaan.',
      );
      ensure(c.type !== 'invoice' || !c.received, 'Tanggal terima hanya untuk penerimaan.');
      if (c.pay) permit(a, 'suppliers.pay');
      const quote = await preview(db, a, c);
      if (quote.approval) permit(a, 'purchasing.approve');
      if (quote.comparison.some((x) => x.warning))
        ensure(
          a.owner && quote.ack === c.ack,
          'Harga naik. Owner perlu memeriksa perbandingan terbaru.',
        );
      for (const file of [c.invoiceFile, c.deliveryFile]) if (file) await h.file(file);
      const total = BigInt(quote.total);
      if (c.type !== 'receipt') {
        const number = c.number.toUpperCase();
        const duplicate = await run(
          'SELECT 1 FROM purchasing.invoices WHERE tenant_id=$1 AND supplier=$2 AND number=$3',
          supplier,
          number,
        );
        if (duplicate.length)
          throw new ConflictError(
            'DUPLICATE_INVOICE',
            'Nomor faktur sudah tercatat untuk pemasok ini.',
          );
        await run(
          'INSERT INTO purchasing.invoices VALUES($1,$2,$3,$4,$5,coalesce($6::date,$7::date+$8::int))',
          id,
          supplier,
          number,
          quote.total,
          c.due,
          date,
          profile?.terms ?? 0,
        );
        post('1106', '2101', total * scale);
        if (c.pay && total) await pay(id, total, c.pay);
      }
      for (const [index, l] of quote.lines.entries()) {
        const insert = async (side: string) => {
          const key = randomUUID();
          await run(
            'INSERT INTO purchasing.items VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
            key,
            id,
            index,
            side,
            l.variant,
            c.location,
            side === 'receipt' ? l.received : l.quantity,
            side === 'receipt' ? l.damaged : '0',
            side === 'receipt' ? l.receiptAmount : l.amount,
            side === 'receipt'
              ? String(round(BigInt(l.fee) * fixed(l.received), fixed(l.quantity)))
              : l.fee,
          );
          return key;
        };
        const link = c.lines[index]?.link;
        const invoice = c.type === 'receipt' ? link : await insert('invoice');
        const receipt = c.type === 'invoice' ? link : await insert('receipt');
        if (c.type !== 'invoice' && receipt) {
          await h.stock({
            kind: 'purchase',
            requestId: receipt,
            location: c.location,
            variant: l.variant,
            quantity: l.received,
            damage: l.damaged,
            value: l.receiptAmount,
            reason: 'Penerimaan ' + c.number,
          });
          post('1104', '2104', BigInt(l.receiptAmount) * scale);
        }
        if (receipt && invoice) await match(receipt, invoice, l.received);
      }
      break;
    }
    case 'match':
      permit(a, 'purchasing.receive');
      await match(c.receipt, c.invoice, c.quantity);
      break;
    case 'draft': {
      permit(a, 'purchasing.create');
      const list = await q<{ variant: string }>(catalog);
      ensure(
        list.some((v) => v.variant === c.variant),
        'Produk tidak tersedia.',
      );
      break;
    }
    case 'advance':
    case 'pay': {
      permit(a, 'suppliers.pay');
      const amount =
        c.type === 'advance'
          ? BigInt(c.amount)
          : c.items.reduce((v, i) => v + BigInt(i.amount), 0n);
      const rule = await policy(db, a);
      if (BigInt(rule.threshold) && amount >= BigInt(rule.threshold))
        permit(a, 'purchasing.approve');
      const previous = await q(
        "SELECT 1 FROM purchasing.operations WHERE tenant_id=$1 AND outlet_id=$2 AND supplier=$3 AND id<>$4 AND upper(command->>'reference')=upper($5)",
        supplier,
        id,
        c.reference,
      );
      ensure(!previous.length, 'Referensi pembayaran sudah dipakai.');
      if (c.proof) await h.file(c.proof);
      if (c.type === 'advance') {
        await fund('deposit', amount);
        post('1107', account(c.method), amount * scale);
      } else {
        if (c.method === 'deposit' || c.method === 'credit') {
          const [balance] = await q<{ balance: string }>(
            `SELECT balance FROM (${funds}) f WHERE supplier=$3 AND kind=$4`,
            supplier,
            c.method,
          );
          ensure(
            balance && BigInt(balance.balance) >= amount,
            'Saldo deposit atau nota kredit tidak cukup.',
          );
          await fund(c.method, -amount);
        }
        for (const part of c.items) await pay(part.invoice, BigInt(part.amount), c.method);
      }
      break;
    }
    case 'return': {
      permit(a, 'purchasing.approve');
      const r = await item(c.receipt, 'receipt');
      const qty = fixed(c.quantity),
        returned = fixed(r.returned),
        total = fixed(r.quantity),
        bad = fixed(r.damaged),
        usedBad = fixed(r.bad_returned);
      ensure(
        qty <= (c.damaged ? bad - usedBad : total - bad - returned + usedBad),
        'Jumlah retur melebihi sisa penerimaan.',
      );
      ensure(!fixed(r.remaining), 'Cocokkan semua barang dengan faktur sebelum retur.');
      const amount = round(BigInt(r.final) * (returned + qty), total) - BigInt(r.refunded);
      const swap = c.outcome === 'exchange';
      const variant = swap ? c.replacement : c.outcome === 'replace' ? r.variant : null;
      if (swap) {
        const options = await q<{ variant: string }>(catalog);
        ensure(
          variant &&
            variant !== r.variant &&
            c.expected &&
            options.some((l) => l.variant === variant),
          'Pilih SKU dan jumlah pengganti.',
        );
      }
      const stockValue = -signed(
        await h.stock({
          kind: 'purchase_return',
          requestId: randomUUID(),
          location: r.location,
          variant: r.variant,
          reason: 'Retur ' + r.number + ' · ' + c.reason,
          quantity: c.quantity,
          damage: c.damaged ? c.quantity : '0',
          value: '0',
        }),
      );
      await run(
        'INSERT INTO purchasing.returns VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        id,
        r.id,
        c.quantity,
        c.damaged,
        String(amount),
        decimal(stockValue),
        variant,
        swap ? c.expected : variant ? c.quantity : null,
      );
      post('1108', '1104', stockValue);
      post('1108', '5102', amount * scale - stockValue);
      if (c.outcome === 'deduct') {
        permit(a, 'suppliers.pay');
        ensure(c.invoice, 'Pilih faktur yang dikurangi.');
        const linked = await run(
          'SELECT 1 FROM purchasing.matches m JOIN purchasing.items i ON i.tenant_id=m.tenant_id AND i.id=m.invoice WHERE m.tenant_id=$1 AND m.receipt=$2 AND i.source=$3',
          r.id,
          c.invoice,
        );
        ensure(linked.length, 'Faktur harus terkait penerimaan asal.');
        await fund('paid', amount, c.invoice);
        const [remaining] = await q<{ balance: string }>(
          invoices + ' AND i.id=$3 AND i.supplier=$4',
          c.invoice,
          supplier,
        );
        ensure(
          remaining && BigInt(remaining.balance) >= 0n,
          'Nilai retur melebihi sisa faktur. Gunakan nota kredit.',
        );
        post('2101', '1108', amount * scale);
      }
      if (c.outcome === 'credit') {
        await fund('credit', amount);
        post('1109', '1108', amount * scale);
      }
      if (c.outcome === 'refund') {
        permit(a, 'suppliers.pay');
        ensure(c.method, 'Pilih rekening refund.');
        post(account(c.method), '1108', amount * scale);
      }
      break;
    }
    case 'replacement': {
      permit(a, 'purchasing.receive');
      const [r] = await q<{ variant: string; expected: string; amount: string }>(
        replacements + ' AND r.id=$3 AND o.supplier=$4 AND x.id IS NULL AND r.variant IS NOT NULL',
        c.source,
        supplier,
      );
      ensure(r, 'Barang pengganti sudah diterima atau tidak tersedia.');
      await run('INSERT INTO purchasing.replacements VALUES($1,$2,$3)', id, c.source);
      await h.stock({
        kind: 'purchase',
        requestId: randomUUID(),
        location: c.location,
        variant: r.variant,
        quantity: r.expected,
        damage: '0',
        value: r.amount,
        reason: 'Pengganti ' + c.delivery,
      });
      post('1104', '1108', BigInt(r.amount) * scale);
      break;
    }
  }
  if (lines.length)
    ensure(
      await h.journal(op.journal_id, 'purchase.' + type, lines),
      'Periode akuntansi terkunci.',
    );
  return { id };
}
