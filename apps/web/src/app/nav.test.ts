import { describe, expect, it } from 'vitest';
import { current, visible } from './nav';

const active = (
  over: Partial<{ is_owner: boolean; permissions: string[]; business_type: string }>,
) =>
  ({
    id: 'w',
    name: 'Toko',
    business_type: 'retail',
    plan: 'Starter',
    is_owner: false,
    is_primary_owner: false,
    roles: [],
    outlets: [],
    outletNames: [],
    permissions: [],
    ...over,
  }) as never;

describe('navigasi dashboard', () => {
  it('mencocokkan menu dari path terpanjang', () => {
    expect(current('/')).toBe('beranda');
    expect(current('/penjualan')).toBe('penjualan');
    expect(current('/katalog/produk/1')).toBe('katalog');
    expect(current('/tidak-ada')).toBe('beranda');
  });

  it('menampilkan F&B hanya untuk usaha F&B dan campuran', () => {
    const shown = (business_type: string) =>
      visible(active({ business_type, is_owner: true })).some((n) => n.key === 'fnb');
    expect(['retail', 'fnb', 'hybrid'].map(shown)).toEqual([false, true, true]);
    expect(visible(active({ business_type: 'fnb' })).some((n) => n.key === 'fnb')).toBe(false);
  });

  it('menyembunyikan menu tanpa izin, menampilkan modul segera hadir', () => {
    const keys = visible(active({ permissions: ['products.read'] })).map((n) => n.key);
    expect(keys).toContain('katalog');
    expect(keys).not.toContain('pembukuan');
    expect(visible(active({ permissions: ['accounting.read'] })).map((n) => n.key)).toContain(
      'pembukuan',
    );
    expect(keys).not.toContain('staf');
    expect(keys).not.toContain('persediaan');
    expect(visible(active({ is_owner: true })).map((n) => n.key)).toContain('staf');
  });
});
