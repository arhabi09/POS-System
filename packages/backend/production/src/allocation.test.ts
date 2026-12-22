import { describe, it, expect } from 'vitest';
import { allocate } from './allocation.js';
const cuts = [600, 450, 150, 300].map((weight, i) => ({
  weight,
  qty: weight,
  variant: String(i),
  share: 25,
}));
const batch = {
  outputs: cuts,
  method: 'weight' as const,
  waste: 0,
  weight: 1500,
  loss: 0,
  note: '',
};
describe('alokasi produksi', () => {
  it('mempertahankan nilai satu ayam di empat hasil', () => {
    expect(allocate(60000, batch)).toEqual([24000, 18000, 6000, 12000]);
    expect(allocate(60000, { ...batch, method: 'price' })).toEqual([24000, 18000, 6000, 12000]);
    expect(allocate(60000, { ...batch, method: 'manual' })).toEqual([15000, 15000, 15000, 15000]);
  });
  it('menolak ketidakseimbangan, seluruh hasil gagal dan persentase keliru', () => {
    expect(() => allocate(60000, { ...batch, waste: 1 })).toThrow();
    expect(() =>
      allocate(60000, { ...batch, outputs: cuts.map((x) => ({ ...x, qty: 0 })) }),
    ).toThrow();
    expect(() =>
      allocate(60000, {
        ...batch,
        method: 'manual',
        outputs: cuts.map((x) => ({ ...x, share: 10 })),
      }),
    ).toThrow();
  });
  it('mengurangi kerugian terpisah dan menaruh selisih pembulatan di akhir', () => {
    expect(
      allocate(101, {
        ...batch,
        note: 'Susut abnormal',
        loss: 1,
        weight: 3,
        outputs: cuts.slice(0, 3).map((x) => ({ ...x, weight: 1 })),
      }),
    ).toEqual([33.3333, 33.3333, 33.3334]);
  });
});
