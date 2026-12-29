import { Business } from './Operations';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { platformOverview, type PlatformOverview } from '@pos/contracts';
import { Badge, Card, cx } from '@pos/ui-web';
import { describe, healthText, number, serviceText, stateText } from '../format';
import { Stat } from '../parts';
import { Page, Section } from '../Shell';
import { useLive } from '../session';

function Attention({ items }: { items: PlatformOverview['attention'] }) {
  if (!items.length)
    return (
      <Card className="flex items-center gap-3 p-5 text-sm font-medium">
        <CircleCheck size={20} className="text-[var(--pos-status-success)]" />
        Semua normal. Tidak ada yang perlu ditindak.
      </Card>
    );
  return (
    <Card className="overflow-hidden">
      {items.map((item) => {
        const text = describe(item);
        const Icon = item.level === 'danger' ? CircleAlert : TriangleAlert;
        return (
          <Link
            key={item.kind + (item.subject ?? '')}
            {...text.target}
            className="flex items-center gap-3 border-t border-[var(--pos-border-default)] px-5 py-3.5 first:border-t-0 hover:bg-[var(--pos-bg-subtle)]"
          >
            <Icon
              size={20}
              className={cx(
                'shrink-0',
                item.level === 'danger'
                  ? 'text-[var(--pos-status-danger)]'
                  : 'text-[var(--pos-status-warning)]',
              )}
            />
            <span className="grid flex-1 gap-0.5">
              <span className="text-sm font-semibold">{text.title}</span>
              <span className="text-[13px] text-[var(--pos-text-secondary)]">{text.hint}</span>
            </span>
            <ChevronRight size={16} className="text-[var(--pos-text-muted)]" />
          </Link>
        );
      })}
    </Card>
  );
}
function Row({ children, count }: { children: ReactNode; count: number }) {
  return (
    <div className="flex items-center justify-between border-t border-[var(--pos-border-default)] px-5 py-3 first:border-t-0">
      {children}
      <span className="text-sm font-semibold">{number(count)}</span>
    </div>
  );
}
const keys = <T extends object>(value: T) => Object.keys(value) as (keyof T)[];

export function OverviewPage() {
  const live = useLive('overview', platformOverview);
  const data = live.data;
  const down = data?.services.filter((s) => !s.up) ?? [];
  return (
    <Page title="Ringkasan" live={live}>
      <Business />
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Layanan"
              value={
                <span
                  className={
                    down.length
                      ? 'text-[var(--pos-status-danger)]'
                      : 'text-[var(--pos-status-success)]'
                  }
                >
                  {down.length ? `${String(down.length)} mati` : 'Semua jalan'}
                </span>
              }
              sub={(down.length ? down : data.services).map((s) => serviceText[s.name]).join(', ')}
            />
            <Stat
              label="Toko terdaftar"
              value={number(data.shops.total)}
              sub={`${number(data.shops.recent)} baru dalam 7 hari`}
            />
            <Stat
              label="Perangkat online"
              value={`${number(data.devices.health.online)} dari ${number(data.devices.total)}`}
              sub="Melapor dalam 15 menit terakhir"
            />
            <Stat
              label="Transaksi menunggu sinkron"
              value={number(data.devices.pending)}
              sub={`${number(data.devices.failed)} gagal dikirim`}
            />
          </div>
          <Section title="Perlu perhatian">
            <Attention items={data.attention} />
          </Section>
          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Langganan toko">
              <Card>
                {keys(stateText).map((key) => (
                  <Row key={key} count={data.shops.states[key]}>
                    <Badge label={stateText[key][0]} tone={stateText[key][1]} />
                  </Row>
                ))}
              </Card>
            </Section>
            <Section title="Perangkat kasir">
              <Card>
                {keys(healthText).map((key) => (
                  <Row key={key} count={data.devices.health[key]}>
                    <Badge label={healthText[key][0]} tone={healthText[key][1]} />
                  </Row>
                ))}
              </Card>
            </Section>
          </div>
        </>
      )}
    </Page>
  );
}
