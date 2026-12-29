import { labels } from '../labels';
import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { platformShopDetail, platformShops, shopStates, type PlatformShop } from '@pos/contracts';
import { z } from 'zod';
import { request } from '../api';
import { Confirm, Button, Badge, Card, Table } from '@pos/ui-web';
import { ago, businessText, date, number, stateText } from '../format';
import { Chips, Empty, Page, Pager, Section } from '../Shell';
import { useLive } from '../session';
import { DeviceTable, SearchBox, Stat, queryOf } from '../parts';

const deadline = (shop: PlatformShop) =>
  shop.plan === 'Free'
    ? 'Sampai dicabut'
    : {
        trialing: 'Uji coba sampai ',
        active: 'Aktif sampai ',
        cancelled: 'Berhenti ',
        past_due: 'Jatuh tempo ',
        suspended: 'Jatuh tempo ',
        expired: 'Berakhir ',
      }[shop.state] + date(shop.deadline);

export function ShopsPage({ state }: { state: PlatformShop['state'] | undefined }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const live = useLive('shops?' + queryOf({ q, state, page }), platformShops);
  const data = live.data;
  return (
    <Page
      title="Toko"
      sub="Status langganan dan kesehatan sinkron. Isi transaksi tidak ditampilkan."
      live={live}
      tools={
        <>
          {' '}
          <SearchBox
            label="Cari nama toko"
            onSearch={(next) => {
              setQ(next);
              setPage(1);
            }}
          />
          <Chips
            label="Status langganan"
            value={state}
            options={[
              { key: undefined, text: 'Semua' },
              ...shopStates.map((key) => ({ key, text: stateText[key][0] })),
            ]}
            onChange={(status) => {
              setPage(1);
              void navigate({ to: '/toko', search: status ? { status } : {} });
            }}
          />
        </>
      }
    >
      {data &&
        (data.items.length ? (
          <>
            <Table
              head={[
                { label: 'Toko' },
                { label: 'Paket' },
                { label: 'Langganan' },
                { label: 'Perangkat', align: 'end' },
                { label: 'Belum sinkron', align: 'end' },
                { label: 'Terakhir aktif' },
              ]}
            >
              {data.items.map((shop) => (
                <tr key={shop.id} className="hover:bg-[var(--pos-bg-subtle)]">
                  <td>
                    <Link
                      to="/toko/$id"
                      params={{ id: shop.id }}
                      className="block font-semibold text-[var(--pos-action-primary)] hover:underline"
                    >
                      {shop.name}
                    </Link>
                    <span className="text-xs text-[var(--pos-text-muted)]">
                      {businessText[shop.businessType] ?? shop.businessType} · sejak{' '}
                      {date(shop.createdAt)}
                    </span>
                  </td>
                  <td className="font-medium">{shop.plan}</td>
                  <td className="py-2">
                    <Badge label={stateText[shop.state][0]} tone={stateText[shop.state][1]} />
                    <span className="mt-1 block text-xs whitespace-nowrap text-[var(--pos-text-muted)]">
                      {deadline(shop)}
                    </span>
                  </td>
                  <td className="text-right font-medium">{number(shop.usage.devices.used)}</td>
                  <td className="text-right font-medium">
                    {number(shop.pending)}
                    {shop.failed > 0 && (
                      <span className="block text-xs text-[var(--pos-status-danger)]">
                        {number(shop.failed)} gagal
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{ago(shop.lastActive, live.at)}</td>
                </tr>
              ))}
            </Table>
            <Pager {...data} onPage={setPage} />
          </>
        ) : (
          <Empty text="Tidak ada toko yang cocok." />
        ))}
    </Page>
  );
}

const quota = { outlets: 'Outlet', staff: 'Staf', devices: 'Perangkat', products: 'Produk' };
export function ShopPage({ id }: { id: string }) {
  const live = useLive('shops/' + encodeURIComponent(id), platformShopDetail);
  const data = live.data;
  const shop = data?.shop;
  const [target, setTarget] = useState<{ id: string; enabled: boolean }>();
  const [saving, save] = useState(false);
  const [error, fail] = useState('');
  async function change() {
    if (!shop || !data.canManageFree || saving || target?.id !== shop.id) return;
    const { enabled } = target;
    save(true);
    fail('');
    try {
      await request(
        'shops/' + encodeURIComponent(shop.id) + '/free',
        z.object({ enabled: z.boolean() }),
        { enabled },
      );
      live.reload();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Perubahan gagal.');
    } finally {
      setTarget(undefined);
      save(false);
    }
  }
  return (
    <>
      <Link to="/toko" className="text-sm font-semibold text-[var(--pos-action-primary)]">
        ← Semua toko
      </Link>
      <Page
        title={shop?.name ?? 'Toko'}
        sub={
          shop && (
            <span className="flex flex-wrap items-center gap-2">
              <Badge label={stateText[shop.state][0]} tone={stateText[shop.state][1]} />
              {businessText[shop.businessType] ?? shop.businessType} · Paket {shop.plan}
            </span>
          )
        }
        live={live}
      >
        {data && shop && (
          <>
            {data.canManageFree && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <strong>Akses Free</strong>
                    <p className="text-sm text-[var(--pos-text-muted)]">
                      {shop.invoiceSince
                        ? 'Selesaikan tagihan terbuka dahulu.'
                        : shop.plan !== 'Free' &&
                            ['active', 'cancelled', 'past_due'].includes(shop.state)
                          ? 'Tunggu hingga masa berbayar dan tenggang selesai.'
                          : 'Kuota Lite tanpa tagihan sampai dicabut.'}
                    </p>
                  </div>
                  <Button
                    tone="secondary"
                    disabled={
                      saving ||
                      live.loading ||
                      !!shop.invoiceSince ||
                      (shop.plan !== 'Free' &&
                        !['trialing', 'expired', 'suspended'].includes(shop.state))
                    }
                    onClick={() => {
                      setTarget({ id: shop.id, enabled: shop.plan !== 'Free' });
                    }}
                  >
                    {shop.plan === 'Free' ? 'Cabut Free' : 'Berikan Free'}
                  </Button>
                  <Confirm
                    open={target?.id === shop.id}
                    title={target?.enabled ? 'Berikan Free?' : 'Cabut Free?'}
                    body={
                      target?.enabled
                        ? shop.name + ' akan memakai kuota Lite tanpa tagihan sampai akses dicabut.'
                        : shop.name +
                          ' kembali ke masa berlaku paket asal. Jika sudah berakhir, penjualan baru akan dibatasi.'
                    }
                    action={target?.enabled ? 'Berikan Free' : 'Cabut Free'}
                    danger={!target?.enabled}
                    busy={saving}
                    onCancel={() => {
                      setTarget(undefined);
                    }}
                    onConfirm={() => {
                      void change();
                    }}
                  />
                  {error && <p role="alert">{error}</p>}
                </div>
              </Card>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label="Langganan sampai"
                value={shop.plan === 'Free' ? 'Sampai dicabut' : date(shop.deadline)}
                sub={
                  shop.invoiceSince
                    ? `Ada tagihan terbuka sejak ${date(shop.invoiceSince)}`
                    : 'Tidak ada tagihan terbuka'
                }
              />
              <Stat
                label="Terakhir aktif"
                value={ago(shop.lastActive, live.at)}
                sub={`Terdaftar ${date(shop.createdAt)}`}
              />
              <Stat
                label="Menunggu sinkron"
                value={number(shop.pending)}
                sub={`${number(shop.failed)} gagal dikirim`}
              />
              <Stat label="Konflik 7 hari" value={number(shop.conflicts)} />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <Section title="Pemakaian kuota">
                <Card>
                  {(Object.keys(quota) as (keyof typeof quota)[]).map((key) => {
                    const { used, limit } = shop.usage[key];
                    return (
                      <div
                        key={key}
                        className="flex justify-between border-t border-[var(--pos-border-default)] px-5 py-3 text-sm first:border-t-0"
                      >
                        <span className="text-[var(--pos-text-secondary)]">{quota[key]}</span>
                        <span className="font-semibold">
                          {number(used)} / {limit === null ? 'tanpa batas' : number(limit)}
                        </span>
                      </div>
                    );
                  })}
                </Card>
              </Section>
              <Section title="Kontak pemilik">
                <Card className="grid gap-1 p-5 text-sm">
                  <span className="font-semibold">{data.owner.name ?? '—'}</span>
                  <span className="break-all text-[var(--pos-text-secondary)]">
                    {data.owner.email ?? '—'}
                  </span>
                  <span className="mt-2 text-xs text-[var(--pos-text-muted)]">
                    Pembukaan halaman ini tercatat di log keamanan.
                  </span>
                </Card>
              </Section>
            </div>
            <Section title="Data platform">
              <div className="flex flex-wrap gap-3">
                {(
                  [
                    'staff',
                    'subscriptions',
                    'billing',
                    'storage',
                    'activity',
                    'security',
                    'sync',
                    'audit',
                  ] as const
                ).map((section) => (
                  <Link
                    key={section}
                    className="rounded-[var(--pos-radius-md)] bg-[var(--pos-action-secondary)] px-3 py-2 text-sm font-semibold text-[var(--pos-action-primary)]"
                    to="/ops/$section"
                    params={{ section }}
                    search={{ shop: id }}
                  >
                    {labels[section]}
                  </Link>
                ))}
              </div>
            </Section>
            <Section title="Perangkat kasir">
              {data.devices.length ? (
                <DeviceTable devices={data.devices} now={live.at} />
              ) : (
                <Empty text="Belum ada perangkat terhubung." />
              )}
            </Section>
          </>
        )}
      </Page>
    </>
  );
}
