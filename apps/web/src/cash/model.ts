import { z } from 'zod';
import type { App } from '../app/session';
const str = z.string();
export const daySchema = z.object({
  provisional: z.boolean(),
  unsynced: str.array(),
  shifts: z
    .object({
      id: str,
      status: str,
      expected: str,
      counted: str.nullable(),
      difference: str.nullable(),
      suggestDeposit: z.boolean(),
    })
    .array(),
  totals: z.object({
    expected: str,
    safe: str,
    deposit: str,
    expense: str,
    digital: str,
    pending: str,
    unmatched: str,
  }),
});
export const requests = z
  .object({
    id: str,
    reason: str,
    recipient: str.nullable(),
    amount: str,
    accepted: z.boolean().nullable(),
    proof: str.nullable(),
    kind: str,
  })
  .array();
const bankRow = z.object({ id: str, bank: str, reference: str, remaining: str });
export const bankSchema = z.object({
  statements: bankRow.extend({ description: str, posted: str }).array(),
  sources: bankRow.array(),
  receipts: z
    .object({
      id: str,
      provider: str,
      reference: str,
      amount: str,
      unsettled: str,
      overdue: z.boolean().nullable(),
      refunded: str,
      excess: str,
      account: str,
    })
    .array(),
});
export type Bank = z.infer<typeof bankSchema>;
export type Api = App['api'];
export const rp = (amount: string | number | null) =>
  amount === null ? '—' : 'Rp' + Number(amount).toLocaleString('id-ID');
export const field =
  'w-full rounded-lg border border-[var(--pos-border-default)] bg-transparent p-2 text-sm';
export const line =
  'flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pos-border-default)] py-3 text-sm';
export async function encoded(file: File, limit: number) {
  if (!file.size || file.size > limit) throw Error('Ukuran berkas tidak sesuai.');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(str.parse(reader.result).split(',')[1] ?? '');
    };
    reader.onerror = () => {
      reject(Error('Berkas tidak terbaca'));
    };
    reader.readAsDataURL(file);
  });
}
export async function evidence(api: Api, file: File, purpose = 'payment') {
  const upload = z.object({ id: str, url: z.url(), headers: z.record(str, str) }).parse(
    await api('files/uploads', {
      purpose,
      name: file.name,
      size: file.size,
      contentType: file.type,
    }),
  );
  const response = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: file });
  if (!response.ok) throw Error('Bukti gagal diunggah.');
  z.object({ status: z.literal('ready') }).parse(await api('files/' + upload.id + '/complete', {}));
  return upload.id;
}
export function allocation(bank: Bank, selected: string, values: FormData) {
  const statement = bank.statements.find((s) => s.id === selected);
  if (!statement) throw Error('Pilih mutasi bank.');
  let left = Number(statement.remaining);
  const items = bank.sources
    .filter((s) => s.bank === statement.bank && values.has(s.id))
    .map((s) => {
      const n = Number(values.get(s.id));
      if (!Number.isSafeInteger(n) || n < 0 || n > Number(s.remaining))
        throw Error('Nominal tidak sesuai.');
      left -= n;
      return { source: s.id, amount: String(n) };
    })
    .filter((s) => s.amount !== '0');
  if (left < 0 || !items.length) throw Error('Periksa total alokasi.');
  return items;
}
