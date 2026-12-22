import type { ReactNode } from 'react';
import { Card } from '../ui/kit';
import { field } from '../cash/model';
import { methods, type Props } from './model';
export const muted = 'text-sm text-[var(--pos-text-secondary)]';
export const grid = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3';
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="min-w-0 space-y-4 p-4 md:p-5">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </Card>
  );
}
export function Table({
  headers,
  rows,
  empty = 'Belum ada data.',
}: {
  headers: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="bg-[var(--pos-bg-subtle)]">
          <tr>
            {headers.map((h) => (
              <th key={h} className="whitespace-nowrap p-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-[var(--pos-border-default)]">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-5 text-center text-sm">{empty}</p>}
    </div>
  );
}
export function Stats({ stats }: { stats: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {stats.map(([k, v]) => (
        <Card className="p-4" key={k}>
          <p className={muted}>{k}</p>
          <p className="mt-2 break-words text-lg font-semibold tabular-nums">{v}</p>
        </Card>
      ))}
    </div>
  );
}
export function Vendor({ p }: { p: Props }) {
  return (
    <label>
      Pemasok
      <select
        className={field}
        name="supplier"
        required
        value={p.supplier}
        onChange={(e) => {
          p.choose(e.target.value);
        }}
      >
        <option value="" disabled>
          Pilih pemasok
        </option>
        {p.data.suppliers.map((s) => (
          <option key={s.supplier} value={s.supplier}>
            {s.name}
            {s.active ? '' : ' · nonaktif'}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Location() {
  return (
    <label>
      Tujuan
      <select className={field} name="location" defaultValue="warehouse">
        <option value="warehouse">Gudang</option>
        <option value="store">Toko</option>
      </select>
    </label>
  );
}
export function Methods({ terms = false, credit = false }: { terms?: boolean; credit?: boolean }) {
  return (
    <label>
      Metode pembayaran
      <select name="method" className={field}>
        {terms && <option value="">Tempo</option>}
        {methods.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
        {credit && (
          <>
            <option value="deposit">Deposit</option>
            <option value="credit">Nota kredit</option>
          </>
        )}
      </select>
    </label>
  );
}
export function Upload({ name, title }: { name: string; title: string }) {
  return (
    <label>
      {title}
      <input
        type="file"
        name={name}
        className={field}
        accept="image/png,image/jpeg,image/webp,application/pdf"
      />
    </label>
  );
}
