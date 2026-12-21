export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  limit: string;
  balance: string;
  duplicate: boolean;
  pending?: boolean;
  recent?: string;
};
export type CreditChoice = { customer: Customer; kind: 'kasbon' | 'tempo'; dueDate: string };

export function customerPhone(input: string) {
  const phone = input
    .trim()
    .replace(/[ ()-]/g, '')
    .replace(/^(?:0|\+62)/, '62');
  if (input.trim() && !/^628\d{7,12}$/.test(phone)) throw new Error('Nomor HP tidak valid.');
  return phone || null;
}
export function filterCustomers(rows: Customer[], search: string) {
  const q = search.trim().toLowerCase();
  const phone = q.replace(/[ ()-]/g, '').replace(/^(?:0|\+62)/, '62');
  return rows.filter(
    (c) => c.name.toLowerCase().includes(q) || (phone && c.phone?.includes(phone)),
  );
}
export function afterDays(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function validDueDate(value: string, today: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= today &&
    Number.isFinite(Date.parse(value)) &&
    afterDays(value, 0) === value
  );
}
export function creditDecision(
  choice: CreditChoice,
  total: string,
  offline: boolean,
  approval?: string,
) {
  const { customer, kind, dueDate } = choice;
  const base = { customer: customer.id, dueDate };
  if (kind === 'tempo') return { kind, ...base };
  const excess = Number(customer.balance) + Number(total) - Number(customer.limit);
  if (!offline && excess > 0 && !approval) return { excess };
  return { kind, ...base, offline, ...(approval && !offline ? { approval } : {}) };
}

export function displayDueDate(date: string, locale = 'id-ID') {
  if (!validDueDate(date, '0000-01-01')) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
}
