import type { EntityManager } from 'typeorm';
import { DomainError } from '@pos/backend-shared-kernel';
import { markVariantUsed } from '@pos/backend-catalog';
import { openFrom, postCostJournals, postStockJournal } from '@pos/backend-accounting';
import { batchOutputs } from '@pos/backend-fnb';
import { applyStock, lockCosts, recost, type Operator, type Seed } from '@pos/backend-inventory';

type Actions = Parameters<typeof applyStock>[2];
/** Hitung ulang HPP sejak tanggal mundur atau sejak stok minus tertutup (INV-05). */
export function recostStock(db: EntityManager, a: Operator, seeds: Seed[], reason: string) {
  return recost(db, a, seeds, reason, {
    openFrom: () => openFrom(db, a.tid),
    batches: (ids) => batchOutputs(db, ids),
    journal: (changes) => postCostJournals(db, a.tid, a.oid, changes),
  });
}
/** Catat mutasi beserta jurnalnya, lalu koreksi HPP bila barang masuk menutup stok minus. */
export async function moveStock(
  db: EntityManager,
  a: Operator,
  actions: Actions,
  options: { businessDate?: string } = {},
) {
  const result = await applyStock(
    db,
    a,
    actions,
    (id) => markVariantUsed(db, id),
    (id) => postStockJournal(db, id),
    options,
  );
  await recostStock(db, a, result.covered, 'Stok minus tertutup');
  return { ids: result.ids, short: result.short };
}
/** Tanggal mundur harus sesudah semua periode tertutup agar laporan terkunci tidak berubah. */
export async function assertOpenSince(db: EntityManager, tid: string, date: string) {
  await lockCosts(db, tid);
  const open = await openFrom(db, tid);
  if (open && date < open)
    throw new DomainError(
      'PERIOD_LOCKED',
      `Tanggal terima harus ${open} atau sesudahnya karena periode sebelumnya terkunci.`,
    );
}
