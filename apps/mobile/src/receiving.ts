import type { PurchaseQuote, Receiving } from '@pos/contracts';

export type ReceivingUnit = Receiving['units'][number];
type Discount = { kind: 'amount' | 'percent'; value: string };
export type ReceivingLine = {
  key: string;
  variant: string;
  unit: string;
  quantity: string;
  price: string;
  bonus: string;
  /** Jumlah yang benar-benar datang termasuk bonus; kosong berarti semua. */
  received: string;
  damaged: string;
  rejected: string;
  weight: string;
  manual: string;
  discount: Discount;
  /** Baris faktur yang barangnya baru datang. */
  link: string;
};
export type ReceivingDraft = {
  id: string;
  type: 'direct' | 'receipt';
  supplier: string;
  number: string;
  delivery: string;
  location: 'store' | 'warehouse';
  /** Kosong berarti hari ini. */
  received: string;
  lines: ReceivingLine[];
  discount: Discount;
  freight: string;
  handling: string;
  basis: 'value' | 'quantity' | 'weight' | 'manual';
  pay: '' | 'cash' | 'bank' | 'giro' | 'wallet';
  due: string;
  invoiceFile: string;
  deliveryFile: string;
  /** Perintah yang sudah dikirim tetapi belum dikonfirmasi server. Kirim ulang harus identik. */
  sent?: object | undefined;
};

export const emptyDraft = (id: string): ReceivingDraft => ({
  id,
  type: 'direct',
  supplier: '',
  number: '',
  delivery: '',
  location: 'store',
  received: '',
  lines: [],
  discount: { kind: 'amount', value: '' },
  freight: '',
  handling: '',
  basis: 'value',
  pay: '',
  due: '',
  invoiceFile: '',
  deliveryFile: '',
});
export const emptyLine = (key: string, u: Pick<ReceivingUnit, 'variant' | 'unit'>) => ({
  key,
  variant: u.variant,
  unit: u.unit,
  quantity: '1',
  price: '',
  bonus: '',
  received: '',
  damaged: '',
  rejected: '',
  weight: '',
  manual: '',
  discount: { kind: 'amount' as const, value: '' },
  link: '',
});

/** "1,5" menjadi "1.5". Kosong menjadi "0"; bentuk lain ditolak. */
export function quantity(text: string): string | undefined {
  const value = text.trim().replace(',', '.');
  if (!value) return '0';
  if (!/^\d{1,13}(\.\d{1,6})?$/.test(value)) return undefined;
  return value.replace(/^0+(?=\d)/, '');
}
/** Hanya rupiah bulat, tanpa nol di depan. */
export const rupiah = (text: string) =>
  text
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 13);

/** Tanggal kalender yang sah dan tidak melewati hari ini. */
export function validDate(value: string, today?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value) &&
    (!today || value <= today)
  );
}

/** Pindaian atau pilihan barang: tambah satu bila satuan yang sama sudah ada di daftar. */
export function addUnit(lines: ReceivingLine[], u: ReceivingUnit, key: string) {
  const same = lines.find((l) => l.variant === u.variant && l.unit === u.unit && !l.link);
  if (!same) return { lines: [...lines, emptyLine(key, u)], key, added: true };
  const next = String(Number(((Number(quantity(same.quantity)) || 0) + 1).toFixed(6)));
  return {
    lines: lines.map((l) => (l === same ? { ...l, quantity: next } : l)),
    key: same.key,
    added: false,
  };
}
export const findUnit = (units: ReceivingUnit[], code: string) =>
  units.find((u) => u.barcodes.includes(code.trim()));

export type Problem =
  | 'supplier'
  | 'number'
  | 'date'
  | 'due'
  | 'lines'
  | 'quantity'
  | 'price'
  | 'received'
  | 'condition'
  | 'discount'
  | 'weight'
  | 'manual';

export function lineProblem(line: ReceivingLine, draft: ReceivingDraft): Problem | undefined {
  const [bought, bonus, damaged, rejected, weight] = [
    line.quantity,
    line.bonus,
    line.damaged,
    line.rejected,
    line.weight,
  ].map(quantity);
  if (bought === undefined || bonus === undefined || Number(bought) + Number(bonus) <= 0)
    return 'quantity';
  if (!/^\d+$/.test(line.price)) return 'price';
  const total = Number(bought) + Number(bonus);
  let arrived = total;
  if (draft.type === 'direct' && line.received.trim()) {
    const value = quantity(line.received);
    if (value === undefined || Number(value) <= 0 || Number(value) > total) return 'received';
    arrived = Number(value);
  }
  if (damaged === undefined || rejected === undefined || Number(damaged) > arrived)
    return 'condition';
  const off = Number(line.discount.value || 0);
  if (
    line.discount.kind === 'percent'
      ? off > 100
      : off > Math.round(Number(bought) * Number(line.price))
  )
    return 'discount';
  if (draft.basis === 'weight' && !(Number(weight) > 0)) return 'weight';
  return undefined;
}
export function draftProblem(d: ReceivingDraft, today: string): Problem | undefined {
  if (!d.supplier) return 'supplier';
  if (!d.number.trim()) return 'number';
  if (d.received && !validDate(d.received, today)) return 'date';
  if (d.type === 'direct' && !d.pay && d.due && !validDate(d.due)) return 'due';
  if (!d.lines.length) return 'lines';
  for (const line of d.lines) {
    const problem = lineProblem(line, d);
    if (problem) return problem;
  }
  if (d.discount.kind === 'percent' && Number(d.discount.value || 0) > 100) return 'discount';
  if (d.basis === 'manual') {
    const shares = d.lines.reduce((n, l) => n + Number(l.manual || 0), 0);
    if (shares !== Number(d.freight || 0) + Number(d.handling || 0)) return 'manual';
  }
  return undefined;
}

/** Bentuk perintah pembelian yang sama dengan formulir penerimaan di dashboard. */
export function purchaseBody(d: ReceivingDraft, today: string, ack?: string) {
  const direct = d.type === 'direct';
  const discount = (x: Discount) => ({ kind: x.kind, value: x.value || '0' });
  return {
    type: d.type,
    id: d.id,
    supplier: d.supplier,
    number: d.number.trim(),
    location: d.location,
    delivery: direct ? d.delivery.trim() : '',
    ...(d.received && d.received !== today ? { received: d.received } : {}),
    ...(direct && d.pay ? { pay: d.pay } : {}),
    ...(direct && !d.pay && d.due ? { due: d.due } : {}),
    ...(direct && d.invoiceFile ? { invoiceFile: d.invoiceFile } : {}),
    ...(d.deliveryFile ? { deliveryFile: d.deliveryFile } : {}),
    discount: discount(d.discount),
    freight: d.freight || '0',
    handling: d.handling || '0',
    basis: d.basis,
    lines: d.lines.map((l) => ({
      variant: l.variant,
      unit: l.unit,
      quantity: quantity(l.quantity) ?? '0',
      ...(direct && l.received.trim() ? { received: quantity(l.received) ?? '0' } : {}),
      bonus: quantity(l.bonus) ?? '0',
      price: l.price,
      discount: discount(l.discount),
      damaged: quantity(l.damaged) ?? '0',
      rejected: quantity(l.rejected) ?? '0',
      weight: d.basis === 'weight' ? (quantity(l.weight) ?? '0') : '0',
      manual: d.basis === 'manual' ? l.manual || '0' : '0',
      ...(!direct && l.link ? { link: l.link } : {}),
    })),
    ...(ack ? { ack } : {}),
  };
}

/** Alasan pembelian belum boleh dikonfirmasi oleh petugas ini. */
export function blocked(q: PurchaseQuote, owner: boolean, approve: boolean) {
  if (q.comparison.some((x) => x.warning) && !owner) return 'price';
  if (q.approval && !approve) return 'approval';
  return undefined;
}
