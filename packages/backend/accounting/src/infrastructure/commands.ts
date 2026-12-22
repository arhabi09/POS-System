import type { EntityManager } from 'typeorm';
import { AuthorizationError, ConflictError } from '@pos/backend-shared-kernel';
import { type Command, pair, n, depreciation } from '../domain/books.js';
import { valid, periodOpen } from './posting.js';
import { postEventJournal, type JournalLine } from './events.js';
import { scope, report, chart, duePlans, type User, type Action } from './reports.js';

export async function record(db: EntityManager, a: User, c: Command) {
  const { id, type } = c,
    { tid, mid, oid } = a;
  const q = scope(db, a);
  valid(db.queryRunner?.isTransactionActive, 'Transaksi database wajib aktif.');
  if (
    !a.owner &&
    (!a.permissions.includes('accounting.post') || !['journal', 'submit', 'note'].includes(type))
  )
    throw new AuthorizationError('ACCOUNTING_DENIED', 'Tidak memiliki izin posting.');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,58))', [tid]);
  const [seen] = await q<{ same: boolean }>(
    'SELECT outlet_id=$2 AND actor=$4 AND command=$5::jsonb same FROM accounting.actions WHERE tenant_id=$1 AND id=$3',
    id,
    mid,
    c,
  );
  if (seen) {
    if (!seen.same) throw new ConflictError('BOOK_DUPLICATE', 'ID jurnal sudah dipakai.');
    return { id };
  }
  if (['period', 'active', 'mapping'].includes(type))
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,57))', [tid]);
  const accounts = await chart(db, tid);
  const detail = (code: string) => {
    const acc = accounts.find((x) => x.code === code);
    valid(acc?.active && !acc.heading, 'Gunakan akun detail aktif.');
    return acc;
  };
  const actions = await q<Action>(
    'SELECT id,actor,command FROM accounting.actions WHERE tenant_id=$1 AND outlet_id=$2',
  );
  const post = async (
    source: string,
    date: string,
    kind: string,
    lines: JournalLine[],
    adjust = false,
  ) => {
    valid(
      await postEventJournal(db, tid, source, date, 'book.' + kind, lines, oid, adjust),
      'Periode sudah ditutup.',
    );
  };
  const check = (lines: JournalLine[]) => {
    for (const { debit, credit } of lines)
      for (const key of [debit, credit]) {
        detail(key);
        valid(
          ![
            '1103',
            '1104',
            '2101',
            '1500',
            '1510',
            '1130',
            '2201',
            '2202',
            '2104',
            '1106',
            '1107',
            '1108',
            '1109',
          ].includes(key),
          'Gunakan dokumen asal untuk akun kontrol.',
        );
      }
  };
  const inserted = await q(
    'INSERT INTO accounting.actions(tenant_id,outlet_id,id,actor,command) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',
    id,
    mid,
    c,
  );
  valid(inserted.length, 'Tindakan sudah diproses.');
  switch (c.type) {
    case 'account':
      valid(
        !accounts.some((x) => x.code === c.code) && (!c.cash || c.code.startsWith('1')),
        'Kode sudah ada atau kelompok kas tidak valid.',
      );
      await db.query(
        'INSERT INTO accounting.accounts(tenant_id,code,name,heading,cash) VALUES($1,$2,$3,$4,$5)',
        [tid, c.code, c.name, c.heading, c.cash],
      );
      break;
    case 'active':
      valid(
        accounts.some((x) => x.code === c.code),
        'Akun tidak ditemukan.',
      );
      await db.query('UPDATE accounting.accounts SET active=$3 WHERE tenant_id=$1 AND code=$2', [
        tid,
        c.code,
        c.active,
      ]);
      break;
    case 'mapping': {
      const old = detail(c.original),
        target = detail(c.target);
      valid(
        !c.kind.startsWith('book.') && c.original[0] === c.target[0] && old.cash === target.cash,
        'Pemetaan harus mempertahankan kelompok dan jenis kas.',
      );
      check([{ debit: c.original, credit: c.target, amount: '1' }]);
      await q(
        'INSERT INTO accounting.rules SELECT $1,$2,coalesce(max(version),0)+1,$3,$4,$5,$6 FROM accounting.rules WHERE tenant_id=$1 AND outlet_id=$2',
        id,
        c.kind,
        c.original,
        c.target,
      );
      break;
    }
    case 'opening': {
      valid(!actions.some((x) => x.command.type === 'opening'), 'Saldo awal sudah dicatat.');
      const lines = pair(c.lines);
      for (const line of c.lines) {
        detail(line.code);
        valid(/^[123]/.test(line.code), 'Saldo awal harus akun neraca.');
        if (
          ['1104', '1103', '2101', '1500', '1510'].includes(line.code) ||
          detail(line.code).cash
        ) {
          valid(
            line.side === (['2101', '1510'].includes(line.code) ? 'credit' : 'debit'),
            'Sisi akun kontrol tidak sesuai.',
          );
          const values = c.details.filter((x) => x.code === line.code);
          valid(
            values.length &&
              values.reduce((s, v) => s + n(v.amount), 0n) ===
                c.lines.filter((l) => l.code === line.code).reduce((s, l) => s + n(l.amount), 0n),
            'Rincian saldo awal tidak cocok dengan akun ' + line.code,
          );
          if (['1103', '2101'].includes(line.code))
            valid(
              values.every((v) => v.deadline),
              'Isi jatuh tempo untuk tiap pihak.',
            );
        }
      }
      valid(
        c.details.every((x) => c.lines.some((l) => l.code === x.code)),
        'Ada rincian tanpa akun.',
      );
      valid(
        !c.lines.some((l) => l.code === '1104'),
        'Masukkan persediaan awal per SKU di Persediaan. Jurnal otomatis sudah mencatatnya.',
      );
      await post(id, c.date, type, lines);
      break;
    }
    case 'journal': {
      const lines = pair(c.lines);
      check(lines);
      if (c.state === 'post') {
        valid(a.owner, 'Jurnal staf memerlukan persetujuan Owner.');
        await post(id, c.date, c.adjust ? 'adjust' : 'journal', lines, c.adjust);
      }
      break;
    }
    case 'submit': {
      const draft = actions.find((x) => x.id === c.target);
      valid(
        draft?.command.type === 'journal' &&
          draft.command.state === 'draft' &&
          (a.owner || draft.actor === mid) &&
          !actions.some((x) => x.command.type === 'submit' && x.command.target === c.target),
        'Draf tidak tersedia.',
      );
      break;
    }
    case 'decision': {
      const entry = actions.find((x) => x.id === c.target)?.command;
      valid(
        entry?.type === 'journal' &&
          (entry.state === 'submit' ||
            actions.some((x) => x.command.type === 'submit' && x.command.target === c.target)) &&
          !actions.some((x) => x.command.type === 'decision' && x.command.target === c.target),
        'Jurnal tidak menunggu keputusan.',
      );
      if (c.approve)
        await post(
          c.target,
          entry.date,
          entry.adjust ? 'adjust' : 'journal',
          pair(entry.lines),
          entry.adjust,
        );
      break;
    }
    case 'reverse': {
      const entry = actions.find((x) => x.id === c.target)?.command;
      valid(
        entry?.type === 'journal' &&
          entry.date <= c.date &&
          !actions.some((x) => x.command.type === 'reverse' && x.command.target === c.target),
        'Jurnal tidak bisa dibalik.',
      );
      const original = await q<JournalLine>(
        'SELECT credit debit,debit credit,amount FROM accounting.event_journals WHERE tenant_id=$1 AND outlet_id=$2 AND source=$3 ORDER BY line',
        c.target,
      );
      valid(original.length, 'Jurnal belum diposting.');
      await post(id, c.date, 'reverse', original, true);
      break;
    }
    case 'asset':
      valid(
        c.start >= c.date && n(c.cost) >= n(c.residual) && detail(c.credit).cash,
        'Periksa tanggal pakai, residu dan akun pembayaran.',
      );
      await post(id, c.date, 'asset', [{ debit: '1500', credit: c.credit, amount: c.cost }]);
      break;
    case 'schedule':
      valid(
        c.end >= c.date && Date.parse(c.end) - Date.parse(c.date) < 366 * 86400000 * 25,
        'Jadwal harus dalam rentang 25 tahun.',
      );
      check(pair(c.lines));
      valid(await periodOpen(db, tid, c.date), 'Periode sudah ditutup.');
      break;
    case 'run': {
      const list = await duePlans(db, a, c.date);
      for (const { id: plan, due, idx, command: p } of list) {
        const [occ] = await db.query<{ source: string }[]>(
          'INSERT INTO accounting.occurrences(tenant_id,plan,due) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING source',
          [tid, plan, due],
        );
        if (!occ) continue;
        const lines =
          p.type === 'asset'
            ? [
                {
                  debit: '6200',
                  credit: '1510',
                  amount: depreciation(p.cost, p.residual, p.months, idx),
                },
              ]
            : pair(p.lines);
        if (p.type === 'asset' && lines[0]?.amount === '0') continue;
        await post(
          occ.source,
          due,
          p.type === 'asset' ? 'depreciation' : 'scheduled',
          lines,
          p.type === 'asset' || p.adjust,
        );
      }
      break;
    }
    case 'note':
      valid(await periodOpen(db, tid, c.date, true), 'Periode terkunci.');
      break;
    case 'period': {
      const start = c.date.slice(0, 7) + '-01';
      const [previous] = await db.query<{ status: string; finish: string }[]>(
        "SELECT coalesce((SELECT status FROM accounting.periods WHERE tenant_id=$1 AND starts=$2),'open') status,($2::date+interval '1 month - 1 day')::date::text finish",
        [tid, start],
      );
      valid(
        previous &&
          previous.status !== c.status &&
          (previous.status !== 'locked' || c.status === 'open'),
        'Perubahan periode tidak valid.',
      );
      if (c.status === 'locked') {
        valid(c.reviewed, 'Tinjau laporan dan rekonsiliasi sebelum mengunci.');
        const outlets = await db.query<{ id: string }[]>(
          'SELECT id FROM core.outlets WHERE tenant_id=$1',
          [tid],
        );
        for (const o of outlets) {
          const view = await report(db, { ...a, oid: o.id }, start, previous.finish);
          valid(
            !view.blockers.length,
            'Penutupan terhambat. ' +
              view.blockers
                .map((x) => x.reason)
                .slice(0, 4)
                .join(', '),
          );
        }
      }
      await db.query(
        'INSERT INTO accounting.periods VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id,starts) DO UPDATE SET status=excluded.status,source=excluded.source',
        [tid, start, c.status, id],
      );
      break;
    }
  }
  return { id };
}
