import { expect, it } from 'vitest';
import { effectivePermissions, staffRoles, type Grants } from './permissions.js';
const grant: Grants = {
  is_owner: false,
  roles: ['Kasir', 'Gudang'],
  allowed: ['staff.manage', 'reports.export'],
  denied: ['products.view_cost'],
  outlets: ['1'],
};
it('menggabungkan peran tanpa melampaui batas paket, outlet, status dan penolakan', () => {
  expect(effectivePermissions(grant, false)).toEqual([]);
  expect(effectivePermissions(grant, true, '2')).toEqual([]);
  const codes = effectivePermissions(grant, true, '1');
  expect(codes).toEqual(
    expect.arrayContaining(['sales.create', 'inventory.adjust', 'reports.export']),
  );
  expect(codes).not.toContain('staff.manage');
  expect(codes).not.toContain('products.view_cost');
});
it.each(staffRoles)('membatasi akses %s', (role) => {
  const codes = effectivePermissions({ ...grant, roles: [role], denied: [], allowed: [] });
  expect(codes.includes('products.view_cost')).toBe(role !== 'Kasir');
  expect(codes.includes('payments.receive')).toBe(role === 'Admin' || role === 'Kasir');
  expect(codes.includes('bank.read')).toBe(role === 'Akuntan');
  expect(codes).not.toContain('sales.refund.approve');
});
it('membatasi registrasi terminal ke pemilik atau Admin berizin', () => {
  const admin: Grants = { ...grant, roles: ['Admin'], allowed: ['devices.manage'] };
  expect(effectivePermissions(admin)).toContain('devices.manage');
  expect(effectivePermissions({ ...admin, roles: ['Kasir'] })).not.toContain('devices.manage');
  expect(effectivePermissions({ ...admin, allowed: [] })).not.toContain('devices.manage');
  expect(effectivePermissions({ ...admin, denied: ['devices.manage'] })).not.toContain(
    'devices.manage',
  );
});
