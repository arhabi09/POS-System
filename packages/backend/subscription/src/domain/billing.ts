import { resources, type Checkout, type Pricing, type Invoice } from '@pos/contracts';
export function limits(c: Checkout, p: Pricing) {
  const result = { ...p.limits[c.plan] };
  for (const key of resources) if (result[key] !== null) result[key] += c.addons[key] * p.size[key];
  return result;
}
export function price(c: Checkout, p: Pricing) {
  const rate = p.monthly[c.plan];
  if (rate === null) return null;
  const lines: Invoice['lines'] = [[c.plan + ' x ' + String(c.months) + ' bulan', rate * c.months]];
  const discount = Math.round((rate * c.months * p.discount[c.months]) / 100);
  if (discount) lines.push(['Diskon siklus ' + String(p.discount[c.months]) + '%', -discount]);
  for (const k of resources)
    if (c.addons[k])
      lines.push([
        k + ' +' + String(c.addons[k] * p.size[k]) + ' x ' + String(c.months) + ' bulan',
        c.addons[k] * p.rates[k] * c.months,
      ]);
  return { lines, total: lines.reduce((a, x) => a + x[1], 0) };
}
export function prorate(diff: number, start: number, end: number, at: number) {
  return Math.ceil((diff * (end - at)) / (end - start));
}
export function status(trial: boolean, cancelled: boolean, end: number, now: number) {
  if (now < end) return trial ? 'trialing' : cancelled ? 'cancelled' : 'active';
  if (trial || cancelled) return 'expired';
  return now - end < 7 * 86400000 ? 'past_due' : 'suspended';
}
