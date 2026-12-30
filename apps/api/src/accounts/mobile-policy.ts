export const sections = ['sales', 'profit', 'stock', 'debt', 'manage'] as const;
export type Section = (typeof sections)[number];
export const needsNetwork = (plan: string, free: boolean) =>
  free || !['Starter', 'Business', 'Enterprise'].includes(plan);
export function sectionsFor(owner: boolean, chosen: string[], permissions: string[]) {
  const has = (code: string) => permissions.includes(code);
  const permitted = {
    sales: has('sales.create') || has('products.update') || has('reports.profit'),
    profit: has('reports.profit') && has('products.view_cost'),
    stock: has('inventory.read') || has('accounting.read'),
    debt: has('accounting.read') && has('reports.profit'),
    manage: has('products.update') || has('devices.manage'),
  };
  return sections.filter((s) => (owner || chosen.includes(s)) && permitted[s]);
}
