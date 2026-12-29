export const staffRoles = ['Admin', 'Kasir', 'Gudang', 'Akuntan'] as const;
const clerk = [
  'products.read',
  'sales.create',
  'sales.correction.request',
  'inventory.read',
  'inventory.request',
  'inventory.receive_store',
  'payments.receive',
  'cash.record',
  'cash.deposit',
];
const stock = [
  'products.read',
  'products.view_cost',
  'inventory.read',
  'inventory.request',
  'inventory.send',
  'inventory.adjust',
  'purchasing.create',
  'purchasing.receive',
  'suppliers.read',
];
export const rolePermissions = {
  Admin: [
    ...clerk,
    ...stock,
    'inventory.send_store',
    'inventory.receive_warehouse',
    'products.create',
    'products.update',
    'sales.void',
    'sales.refund',
  ],
  Kasir: clerk,
  Gudang: stock,
  Akuntan: [
    'products.read',
    'products.view_cost',
    'suppliers.read',
    'accounting.read',
    'reports.profit',
    'reports.export',
    'bank.read',
  ],
};
const protectedCodes = [
  'staff.manage',
  'subscription.manage',
  'accounting.period.lock',
  'accounting.period.reopen',
];
export const permissionCodes = Array.from(
  new Set([
    ...Object.values(rolePermissions).flat(),
    ...protectedCodes,
    'inventory.approve',
    'devices.manage',
    'sales.refund.approve',
    'sales.void.approve',
    'sales.price.approve',
    'sales.incentive',
    'sales.incidental',
    'credit.approve',
    'customers.limit',
    'cash.close',
    'payments.verify',
    'accounting.post',
    'bank.reconcile',
    'suppliers.pay',
    'purchasing.approve',
    // Barang masuk di aplikasi kasir, termasuk melihat harga beli di layar itu.
    'purchasing.terminal',
    'shifts.close_others',
  ]),
);
export const assignableCodes = permissionCodes.filter((code) => !protectedCodes.includes(code));
export interface Grants {
  is_owner: boolean;
  roles: (typeof staffRoles)[number][];
  allowed: string[];
  denied: string[];
  outlets: string[];
}
export function effectivePermissions(grant: Grants, enabled = true, outlet?: string): string[] {
  if (!enabled || (outlet !== undefined && !grant.outlets.includes(outlet))) return [];
  const inherited = new Set(grant.roles.flatMap((role) => rolePermissions[role]));
  return permissionCodes.filter(
    (code) =>
      (grant.is_owner || !protectedCodes.includes(code)) &&
      (code !== 'purchasing.approve' || grant.is_owner || grant.roles.includes('Admin')) &&
      (code !== 'suppliers.pay' ||
        grant.is_owner ||
        grant.roles.includes('Admin') ||
        grant.roles.includes('Akuntan')) &&
      (code !== 'devices.manage' || grant.is_owner || grant.roles.includes('Admin')) &&
      !grant.denied.includes(code) &&
      (grant.is_owner || grant.allowed.includes(code) || inherited.has(code)),
  );
}
