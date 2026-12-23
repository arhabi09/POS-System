import { useState } from 'react';
import { shiftEntriesSchema, type KitchenView } from '@pos/contracts';
import { loadShiftEntries, meta, saveShiftEntries, setMeta } from '../sales/db';
import type { Register } from '../sales/register';
import { request, Unreachable } from '../terminal';
import { countedTotal, countReason, shiftRecap, type Count, type ShiftRecap } from './logic';

/**
 * Hitungan buta (POS-01): kas seharusnya baru dihitung dan ditampilkan setelah kasir mengirim
 * hitungan. Hitungan pertama disimpan agar hitung ulang tetap terlihat oleh Owner.
 */
export function useCount(reg: Register) {
  const { shift, tr } = reg;
  const [count, setCount] = useState<Count>({});
  const [result, setResult] = useState<{ recap: ShiftRecap; first: number; offline: boolean }>();
  const counted = countedTotal(count);
  const submit = (closing: boolean) => {
    reg.run(async (d) => {
      if (!shift) return;
      let offline = !reg.token;
      if (reg.token) {
        // Server menahan tutup shift selama tagihan meja terbuka, dan melunasinya mengubah isi laci.
        const kitchen = closing
          ? await request<KitchenView>('identity/cashier/fnb', undefined, reg.token, reg.did).catch(
              () => undefined,
            )
          : undefined;
        if (kitchen?.bills.some((b) => b.shift === shift.id && b.status === 'open'))
          throw new Error(
            tr(
              'Selesaikan tagihan meja sebelum menutup shift.',
              'Settle open table bills before closing the shift.',
            ),
          );
        await reg.sync(d).catch(reg.fail);
        try {
          const { entries } = shiftEntriesSchema.parse(
            await request(`identity/cashier/shifts/${shift.id}`, undefined, reg.token, reg.did),
          );
          await saveShiftEntries(d, shift.id, entries);
        } catch (e) {
          if (!(e instanceof Unreachable)) throw e;
          offline = true;
        }
      }
      const { server, local } = await loadShiftEntries(d, shift.id);
      const key = 'count.' + shift.id;
      const first = await meta(d, key);
      if (first === undefined) await setMeta(d, key, String(counted));
      setResult({
        recap: shiftRecap(shift.openingCash, server, local),
        first: Number(first ?? counted),
        offline,
      });
    });
  };
  return {
    count,
    setCount,
    counted,
    ...result,
    submit,
    /** Sembunyikan lagi kas seharusnya lalu hitung ulang. */
    again: () => {
      setResult(undefined);
      setCount({});
    },
    reasonFor: (reason: string) => countReason(reason, result?.first ?? counted, counted),
  };
}
