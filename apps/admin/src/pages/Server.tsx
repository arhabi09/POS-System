import { platformServer } from '@pos/contracts';
import { Badge, Card, Table, cx } from '@pos/ui-web';
import { ago, bytes, number, percent, serviceText } from '../format';
import { Empty, Page, Section } from '../Shell';
import { useLive } from '../session';
import { Stat } from '../parts';

function Meter({
  label,
  part,
  text,
}: {
  label: string;
  part: { used: number; total: number };
  text: string;
}) {
  const value = percent(part);
  return (
    <Card className="grid content-start gap-2 p-5">
      <span className="text-[13px] font-medium text-[var(--pos-text-secondary)]">{label}</span>
      <span className="text-[22px] font-bold">{value}%</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, value)}
        className="h-2 overflow-hidden rounded-full bg-[var(--pos-bg-subtle)]"
      >
        <span
          style={{ width: `${String(Math.min(100, value))}%` }}
          className={cx(
            'block h-full rounded-full',
            value >= 95
              ? 'bg-[var(--pos-status-danger)]'
              : value >= 85
                ? 'bg-[var(--pos-status-warning)]'
                : 'bg-[var(--pos-action-primary)]',
          )}
        />
      </span>
      <span className="text-xs text-[var(--pos-text-muted)]">{text}</span>
    </Card>
  );
}
export function ServerPage() {
  const live = useLive('server', platformServer);
  const data = live.data;
  return (
    <Page
      title="Server"
      sub={
        data &&
        `Versi ${data.version} · API terakhir menyala ${ago(data.startedAt, live.at).toLowerCase()}`
      }
      live={live}
    >
      {data && (
        <>
          <Section title="Layanan">
            <Card className="grid sm:grid-cols-2 xl:grid-cols-4">
              {data.services.map((s) => (
                <div key={s.name} className="flex items-center justify-between gap-3 px-5 py-4">
                  <span className="grid gap-0.5">
                    <span className="text-sm font-semibold">{serviceText[s.name]}</span>
                    {s.name === 'worker' && (
                      <span className="text-xs text-[var(--pos-text-muted)]">
                        Lapor {ago(s.detail, live.at).toLowerCase()}
                      </span>
                    )}
                  </span>
                  <Badge label={s.up ? 'Jalan' : 'Mati'} tone={s.up ? 'success' : 'danger'} />
                </div>
              ))}
            </Card>
          </Section>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Meter
              label="Memori"
              part={data.memory}
              text={`${bytes(data.memory.used)} dari ${bytes(data.memory.total)}`}
            />
            {data.disk && (
              <Meter
                label="Disk"
                part={data.disk}
                text={`${bytes(data.disk.used)} dari ${bytes(data.disk.total)}`}
              />
            )}
            <Meter
              label="Beban prosesor"
              part={data.load}
              text={`${data.load.used.toLocaleString('id-ID', { maximumFractionDigits: 2 })} untuk ${String(data.load.total)} inti`}
            />
            <Stat label="Ukuran database" value={bytes(data.databaseBytes)} />
          </div>
          <Section title="Error server, 7 hari terakhir">
            {data.errors.length ? (
              <Table
                head={[
                  { label: 'Bagian' },
                  { label: 'Jenis' },
                  { label: 'Jumlah', align: 'end' },
                  { label: 'Terakhir' },
                  { label: 'ID permintaan' },
                ]}
              >
                {data.errors.map((e) => (
                  <tr key={`${e.method} ${e.route} ${e.kind}`}>
                    <td className="font-mono text-[13px]">
                      {e.method} {e.route}
                    </td>
                    <td className="font-medium">{e.kind}</td>
                    <td className="text-right font-semibold">{number(e.count)}</td>
                    <td className="whitespace-nowrap">{ago(e.lastAt, live.at)}</td>
                    <td className="font-mono text-xs text-[var(--pos-text-muted)]">
                      {e.lastRequest}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Card>
                <Empty text="Tidak ada error." />
              </Card>
            )}
          </Section>
          <Section title="Pekerjaan latar">
            {data.jobs.length ? (
              <Table
                head={[
                  { label: 'Antrean' },
                  { label: 'Menunggu', align: 'end' },
                  { label: 'Gagal 7 hari', align: 'end' },
                  { label: 'Gagal terakhir' },
                ]}
              >
                {data.jobs.map((job) => (
                  <tr key={job.queue}>
                    <td className="font-mono text-[13px]">{job.queue}</td>
                    <td className="text-right font-medium">{number(job.waiting)}</td>
                    <td
                      className={cx(
                        'text-right font-semibold',
                        job.failed > 0 && 'text-[var(--pos-status-danger)]',
                      )}
                    >
                      {number(job.failed)}
                    </td>
                    <td>{job.lastFailed ? ago(job.lastFailed, live.at) : '—'}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Card>
                <Empty text="Belum ada pekerjaan." />
              </Card>
            )}
          </Section>
        </>
      )}
    </Page>
  );
}
