import { describe, expect, it } from 'vitest';
import { STEPS, taxPayload } from './steps';

const settings = {
  stockPolicy: 'allow' as const,
  serviceRate: '0',
  taxRate: '0',
  taxIncluded: false,
  maxDiscount: '10',
  tolerance: '5000',
  outletCode: 'TOKO',
  registers: [{ id: 'r1', code: 'K1', name: 'Kasir' }],
} as never;

describe('onboarding', () => {
  it('punya delapan langkah sesuai desain', () => {
    expect(STEPS).toHaveLength(8);
    expect(STEPS[2].key).toBe('pajak');
  });

  it('mengubah tarif pajak dan layanan tanpa mengubah pengaturan lain', () => {
    const body = taxPayload('o1', settings, { tax: 'pb1', included: true, service: '5' });
    expect(body).toMatchObject({
      outlet: 'o1',
      taxRate: '10',
      taxIncluded: true,
      serviceRate: '5',
      maxDiscount: '10',
      tolerance: '5000',
      stockPolicy: 'allow',
      outletCode: 'TOKO',
      registers: [{ id: 'r1', code: 'K1' }],
    });
    expect(taxPayload('o1', settings, { tax: 'none', included: true, service: ' ' })).toMatchObject(
      {
        taxRate: '0',
        taxIncluded: false,
        serviceRate: '0',
      },
    );
  });
});
