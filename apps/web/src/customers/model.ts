import { z } from 'zod';
const amount = z.string().regex(/^\d+$/);
export const customers = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    phone: z.string().nullable(),
    limit: amount,
    balance: amount,
    duplicate: z.boolean(),
    invoices: z.array(
      z.object({
        order: z.uuid(),
        receipt: z.string(),
        kind: z.enum(['tempo', 'kasbon', 'digital']),
        remaining: amount,
        dueDate: z.iso.date().nullable(),
      }),
    ),
  }),
);
export type Customer = z.infer<typeof customers>[number];
export const rp = (n: string | bigint) => 'Rp' + BigInt(n).toLocaleString('id-ID');
export function totals(c: Customer, today: string) {
  let tempo = 0n,
    kasbon = 0n,
    late = 0n;
  for (const b of c.invoices) {
    const n = BigInt(b.remaining);
    if (b.kind === 'kasbon') kasbon += n;
    if (b.kind === 'tempo') tempo += n;
    if (b.dueDate && b.dueDate < today) late += n;
  }
  return { ...c, tempo, kasbon, late };
}
export function matches(c: Customer, q: string) {
  if (c.name.toLowerCase().includes(q.trim().toLowerCase())) return true;
  const phone = q.replace(/[ ()-]/g, '').replace(/^(?:0|\+62)/, '62');
  return !!phone && !!c.phone?.includes(phone);
}
