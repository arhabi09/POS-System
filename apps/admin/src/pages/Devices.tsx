import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { platformDevice, platformDevices, type PlatformDevice } from '@pos/contracts';
import { healthText, number } from '../format';
import { Chips, Empty, Page, Pager } from '../Shell';
import { useLive } from '../session';
import { DeviceTable, SearchBox, queryOf } from '../parts';

export function DevicesPage({ health }: { health: PlatformDevice['health'] | undefined }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const live = useLive('devices?' + queryOf({ q, health, page }), platformDevices);
  const data = live.data;
  return (
    <Page
      title="Perangkat"
      sub="Perangkat kasir yang masih terhubung di semua toko."
      live={live}
      tools={
        <>
          {' '}
          <SearchBox
            label="Cari toko, outlet atau terminal"
            onSearch={(next) => {
              setQ(next);
              setPage(1);
            }}
          />
          <Chips
            label="Kondisi perangkat"
            value={health}
            options={[
              { key: undefined, text: 'Semua' },
              ...platformDevice.shape.health.options.map((key) => ({
                key,
                text: healthText[key][0] + (data ? ` (${number(data.counts[key])})` : ''),
              })),
            ]}
            onChange={(kondisi) => {
              setPage(1);
              void navigate({ to: '/perangkat', search: kondisi ? { kondisi } : {} });
            }}
          />
        </>
      }
    >
      {data &&
        (data.items.length ? (
          <>
            <DeviceTable devices={data.items} now={live.at} shops />
            <Pager {...data} onPage={setPage} />
          </>
        ) : (
          <Empty text="Tidak ada perangkat yang cocok." />
        ))}
    </Page>
  );
}
