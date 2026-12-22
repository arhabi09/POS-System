import { describe, expect, it } from 'vitest';
import { current, visible } from './nav';

const active = (over: Partial<{ is_owner: boolean; permissions: string[] }>) =>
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
