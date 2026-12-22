import { DomainError } from '@pos/backend-shared-kernel';
type Output = { variant: string; qty: number; weight: number; share: number };
export function allocate(
  cost: number,
  b: {
    method: 'weight' | 'price' | 'manual';
    loss: number;
    outputs: Output[];
    weight: number;
    waste: number;
    note: string;
  },
) {
  const error = (s: string): never => {
    throw new DomainError('BATCH_INVALID', s);
  };
  const sum = b.outputs.reduce((n, x) => n + x.weight, 0);
  if (Math.abs(sum + b.waste - b.weight) > 0.0000005)
    error('Berat hasil dan susut harus sama dengan berat masuk.');
  if (new Set(b.outputs.map((o) => o.variant)).size !== b.outputs.length)
    error('Varian hasil berulang.');
  if (b.loss > cost || (b.loss && !b.note)) error('Periksa nilai dan alasan kerugian abnormal.');
  const weights = b.outputs.map((o) =>
    !o.qty
      ? 0
      : b.outputs.length === 1
        ? 1
        : b.method === 'weight'
          ? o.weight
          : b.method === 'price'
            ? (o.weight || o.qty) * o.share
            : o.share,
  );
  const total = weights.reduce((s, x) => s + x, 0);
  if (!total || weights.some((w, i) => !w && b.outputs[i]?.qty))
    error('Tinjau hasil gagal atau bobot alokasi. Biaya belum dibagi.');
  if (b.method === 'manual' && weights.length > 1 && total !== 100)
    error('Jumlah alokasi harus 100%.');
  const value = Math.round((cost - b.loss) * 10000);
  if (!Number.isSafeInteger(value)) error('Nilai batch terlalu besar.');
  let remaining = BigInt(value);
  const last = weights.findLastIndex((w) => w > 0);
  const units = weights.map((w) => BigInt(Math.round(w * 1000000)));
  const sumUnits = units.reduce((s, w) => s + w, 0n);
  if (!sumUnits) error('Bobot terlalu kecil.');
  return units.map((w, i) => {
    const target = i === last ? remaining : (BigInt(value) * w + sumUnits / 2n) / sumUnits;
    const portion = target > remaining ? remaining : target;
    remaining -= portion;
    return Number(portion) / 10000;
  });
}
