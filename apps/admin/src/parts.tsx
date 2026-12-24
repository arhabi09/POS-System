import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Search, TriangleAlert } from 'lucide-react';
import type { PlatformDevice } from '@pos/contracts';
import { Badge, Button, Card, Field, Table } from '@pos/ui-web';
import { ago, healthText, number } from './format';

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="grid content-start gap-1 p-5">
      <span className="text-[13px] font-medium text-[var(--pos-text-secondary)]">{label}</span>
      <span className="text-[22px] font-bold">{value}</span>
      {sub && <span className="text-xs text-[var(--pos-text-muted)]">{sub}</span>}
    </Card>
  );
}
export const queryOf = (values: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== '') query.set(key, String(value));
  return query.toString();
};
/** Kotak cari yang mengirim saat Enter atau tombol ditekan. */
export function SearchBox({ label, onSearch }: { label: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState('');
  return (
    <form
      role="search"
      className="flex w-full items-end gap-2 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(text.trim());
      }}
    >
      <div className="flex-1">
        <Field
          label={label}
          type="search"
          height={40}
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value) onSearch('');
          }}
        />
      </div>
      <Button tone="secondary" icon={Search}>
        Cari
      </Button>
    </form>
  );
}
export function DeviceTable({
  devices,
  now,
  shops,
}: {
  devices: PlatformDevice[];
  now: number;
  /** Tampilkan nama toko, untuk daftar lintas toko. */
  shops?: boolean;
}) {
  return (
    <Table
      head={[
        { label: shops ? 'Toko dan terminal' : 'Terminal' },
        { label: 'Kondisi' },
        { label: 'Lapor terakhir' },
        { label: 'Sinkron sukses' },
        { label: 'Tunda · gagal · konflik' },
        { label: 'Versi app' },
      ]}
    >
      {devices.map((d) => (
        <tr key={d.id}>
          <td>
            {shops && (
              <Link
                to="/toko/$id"
                params={{ id: d.shop }}
                className="block font-semibold text-[var(--pos-action-primary)] hover:underline"
              >
                {d.shopName}
              </Link>
            )}
            <span className={shops ? 'text-xs text-[var(--pos-text-muted)]' : 'font-semibold'}>
              {d.outlet} · {d.register}
            </span>
          </td>
          <td>
            <span className="flex flex-wrap gap-1">
              <Badge label={healthText[d.health][0]} tone={healthText[d.health][1]} />
              {d.clockSkew && <Badge label="Jam beda" tone="warning" icon={TriangleAlert} />}
            </span>
          </td>
          <td className="whitespace-nowrap">{ago(d.reportedAt, now)}</td>
          <td className="whitespace-nowrap">{ago(d.lastSync, now)}</td>
          <td className="font-medium">
            {number(d.pending)} ·{' '}
            <span className={d.failed ? 'text-[var(--pos-status-danger)]' : undefined}>
              {number(d.failed)}
            </span>{' '}
            · {number(d.conflicts)}
          </td>
          <td className="font-medium">{d.appVersion ?? '—'}</td>
        </tr>
      ))}
    </Table>
  );
}
