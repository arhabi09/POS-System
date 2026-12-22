import { flagLabel } from '../sales/filter';
import { useEffect, useRef, useState } from 'react';
import {
  Ban,
  ChevronRight,
  CircleX,
  GitCompare,
  Hourglass,
  Plus,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { devicesSchema, reviewQueueSchema, type ReviewQueue } from '@pos/contracts';
import type { z } from 'zod';
import { useApp } from '../app/session';
import { Alert, Button, Card, cx } from '../ui/kit';
import { Badge, Confirm, Table } from '../ui/dialog';

type Devices = z.infer<typeof devicesSchema>;
const rupiah = (v: string) => 'Rp' + Math.round(Number(v)).toLocaleString('id-ID');

/** Umur data: menit sejak laporan terakhir perangkat, "< 1 mnt" atau "1 j 12 m". */
export function age(iso: string | null, now: number) {
  if (!iso) return '—';
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (m < 1) return '< 1 mnt';
  if (m < 60) return `${String(m)} mnt`;
  return `${String(Math.floor(m / 60))} j ${String(m % 60)} m`;
}

/** Frame "Perangkat · Daftar perangkat" dan "Selesaikan konflik". */
export function DevicesPage() {
  const { tr, api, run, busy, error, outlet, session, prefs } = useApp();
  const active = session?.active;
  const [state, setState] = useState<{
    key: string;
    devices: Devices;
    queue?: ReviewQueue;
    at: number;
  }>();
  const [failed, setFailed] = useState('');
  const [resolving, setResolving] = useState<{
    kind: 'order' | 'conflict';
    id: string;
    label: string;
  }>();
  const [revoking, setRevoking] = useState<{ did: string; name: string }>();
  const canReview =
    !!active && (active.is_owner || active.permissions.includes('sales.void.approve'));
  const canSee = !!active && (active.is_owner || active.permissions.includes('products.update'));
  const canRevoke = !!active && (active.is_owner || active.permissions.includes('devices.manage'));
  const latest = useRef(outlet);
  const [loading, setLoading] = useState(false);
  // Status perangkat dan antrean tinjau dimuat terpisah: izin keduanya berbeda di API.
  const load = () => {
    const asked = outlet;
    return Promise.allSettled([
      canSee
        ? api(`sales/${asked}/devices`).then((d) => devicesSchema.parse(d))
        : Promise.resolve([]),
      canReview
        ? api(`sales/${asked}/review`).then((d) => reviewQueueSchema.parse(d))
        : Promise.resolve(undefined),
    ]).then(([devices, queue]) => {
      if (latest.current !== asked) return;
      setLoading(false);
      setState({
        key: asked,
        devices: devices.status === 'fulfilled' ? devices.value : [],
        ...(queue.status === 'fulfilled' && queue.value ? { queue: queue.value } : {}),
        at: Date.now(),
      });
      const err = [devices, queue].find((r) => r.status === 'rejected');
      setFailed(
        err?.status === 'rejected'
          ? err.reason instanceof Error
            ? err.reason.message
            : tr('Gagal memuat.', 'Failed to load.')
          : '',
      );
    });
  };
  useEffect(() => {
    latest.current = outlet;
    if (outlet) void load();
    // Dimuat ulang per outlet; api berubah tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet]);
  const current = state?.key === outlet ? state : undefined;
  const devices = current?.devices ?? [];
  const conflicts = current?.queue?.conflicts ?? [];
  const pending = devices.reduce((n, d) => n + d.pending, 0);
  const failedEvents = devices.reduce((n, d) => n + d.failed, 0);
  const behind = devices.filter((d) => d.stale || d.pending || d.failed);
  const clock = (iso: string | null) =>
    iso
      ? new Date(iso)
          .toLocaleTimeString(prefs.locale === 'id' ? 'id-ID' : 'en-GB', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
          })
          .replace(':', '.')
      : '—';
  const stat = (label: string, value: string, color: string, sub?: string) => (
    <Card className="grid gap-1 p-5">
      <span className="text-[13px] font-medium text-[var(--pos-text-secondary)]">{label}</span>
      <span className="text-[22px] font-bold" style={{ color }}>
        {value}
      </span>
      {sub && <span className="text-xs text-[var(--pos-text-muted)]">{sub}</span>}
    </Card>
  );
  const counter = (Icon: typeof Ban, n: number, tone: string) => (
    <span
      className="inline-flex items-center gap-1 text-xs font-bold"
      style={{ color: n ? `var(--pos-status-${tone})` : 'var(--pos-text-muted)' }}
    >
      <Icon size={12} />
      {n}
    </span>
  );
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <p className="text-xs font-medium text-[var(--pos-text-secondary)]">
            {tr('Perangkat & Sinkronisasi', 'Devices & Sync')}
          </p>
          <h1 className="text-[26px] font-bold">
            {tr('Perangkat & sinkronisasi', 'Devices & sync')}
          </h1>
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {tr(
              `${String(devices.length)} perangkat · ${String(behind.length)} belum sinkron`,
              `${String(devices.length)} devices · ${String(behind.length)} behind`,
            )}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Button
            tone="secondary"
            icon={RefreshCw}
            busy={loading}
            onClick={() => {
              setLoading(true);
              void load();
            }}
          >
            {tr('Muat ulang', 'Refresh')}
          </Button>
          <Link to="/onboarding">
            <Button icon={Plus}>{tr('Daftarkan perangkat', 'Register device')}</Button>
          </Link>
        </div>
      </div>
      <Alert text={failed || error} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stat(
          'Online',
          tr(
            `${String(devices.length - devices.filter((d) => d.stale).length)} perangkat`,
            `${String(devices.length - devices.filter((d) => d.stale).length)} devices`,
          ),
          'var(--pos-status-success)',
        )}
        {stat(
          tr('Menunggu sinkron', 'Pending sync'),
          tr(`${String(pending)} event`, `${String(pending)} events`),
          'var(--pos-status-pending)',
          devices
            .filter((d) => d.pending)
            .map((d) => d.register)
            .join(', ') || undefined,
        )}
        {stat(tr('Gagal', 'Failed'), String(failedEvents), 'var(--pos-status-danger)')}
        {stat(
          tr('Konflik', 'Conflicts'),
          String(conflicts.length),
          'var(--pos-status-conflict)',
          conflicts.length ? tr('Perlu keputusan', 'Needs a decision') : undefined,
        )}
      </div>
      {!current && !failed ? (
        <p className="py-10 text-center text-sm text-[var(--pos-text-secondary)]">
          {tr('Memuat perangkat…', 'Loading devices…')}
        </p>
      ) : (
        <Table
          head={[
            { label: tr('Perangkat', 'Device') },
            { label: tr('Versi app', 'App version') },
            { label: tr('Koneksi', 'Connection') },
            { label: tr('Lapor terakhir', 'Last report') },
            { label: tr('Sinkron sukses', 'Last sync') },
            { label: tr('Tunda · gagal · konflik', 'Pending · failed · conflicts') },
            { label: tr('Umur data', 'Data age') },
            { label: '' },
          ]}
        >
          {devices.map((d) => {
            const mine = conflicts.filter(
              (c) => c.device === d.register || c.device === d.device,
            ).length;
            return (
              <tr key={d.device}>
                <td>
                  <span className="block font-semibold">{d.register}</span>
                  <span className="text-xs text-[var(--pos-text-muted)]">
                    {d.cashier ?? tr('Belum ada kasir', 'No cashier')}
                  </span>
                </td>
                <td className="font-medium">{d.appVersion ?? '—'}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    <Badge
                      tone={d.stale ? 'offline' : 'success'}
                      label={d.stale ? 'Offline' : 'Online'}
                    />
                    {d.clockSkew && (
                      <Badge
                        tone="warning"
                        icon={TriangleAlert}
                        label={tr('Jam beda', 'Clock skew')}
                      />
                    )}
                  </span>
                </td>
                <td className="font-medium">{clock(d.reportedAt)}</td>
                <td className="font-medium">{clock(d.lastSync)}</td>
                <td>
                  <span className="flex gap-3">
                    {counter(Hourglass, d.pending, 'pending')}
                    {counter(CircleX, d.failed, 'danger')}
                    {counter(GitCompare, mine, 'conflict')}
                  </span>
                </td>
                <td
                  className={cx(
                    'font-semibold',
                    d.stale
                      ? 'text-[var(--pos-status-warning)]'
                      : 'text-[var(--pos-status-success)]',
                  )}
                >
                  {age(d.reportedAt, current?.at ?? 0)}
                </td>
                <td className="text-right">
                  {canRevoke && (
                    <Button
                      tone="ghost"
                      size={36}
                      icon={Ban}
                      onClick={() => {
                        setRevoking({ did: d.device, name: d.register });
                      }}
                    >
                      {tr('Cabut', 'Revoke')}
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
          {devices.length === 0 && (
            <tr>
              <td colSpan={8} className="text-center text-[var(--pos-text-secondary)]">
                {tr('Belum ada perangkat di outlet ini.', 'No devices at this outlet.')}
              </td>
            </tr>
          )}
        </Table>
      )}
      {canReview && current?.queue && (
        <>
          <h2 className="mt-8 mb-3 text-lg font-bold">{tr('Perlu ditinjau', 'Needs review')}</h2>
          <div className="grid gap-2">
            {current.queue.conflicts.map((c) => (
              <Card key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <Badge tone="conflict" icon={GitCompare} label={tr('Konflik', 'Conflict')} />
                <span className="flex-1">
                  <b>{c.receipt ?? c.type}</b>
                  {c.total && ` · ${rupiah(c.total)}`} · {c.device} ·{' '}
                  {new Date(c.received).toLocaleString(prefs.locale === 'id' ? 'id-ID' : 'en-GB')}
                  <span className="block text-xs text-[var(--pos-text-secondary)]">
                    {c.message
                      ? tr(`Belum dibukukan: ${c.message}`, `Not posted: ${c.message}`)
                      : tr(
                          'ID yang sama dikirim dengan isi berbeda. Transaksi pertama tetap berlaku.',
                          'The same ID was sent with different content. The first transaction stands.',
                        )}
                  </span>
                </span>
                <Button
                  tone="secondary"
                  size={36}
                  trailing={ChevronRight}
                  onClick={() => {
                    setResolving({ kind: 'conflict', id: c.id, label: c.receipt ?? c.type });
                  }}
                >
                  {tr('Selesaikan', 'Resolve')}
                </Button>
              </Card>
            ))}
            {current.queue.orders.map((o) => (
              <Card key={o.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <Badge
                  tone="warning"
                  icon={TriangleAlert}
                  label={o.flags.map((f) => flagLabel(f, tr)).join(', ')}
                />
                <span className="flex-1">
                  <b>{o.receipt}</b> · {o.cashier} · {rupiah(o.total)}
                  {o.stockApproved && ` · ${tr('stok disetujui', 'stock approved')}`}
                </span>
                <Button
                  tone="secondary"
                  size={36}
                  trailing={ChevronRight}
                  onClick={() => {
                    setResolving({ kind: 'order', id: o.id, label: o.receipt });
                  }}
                >
                  {tr('Tandai selesai', 'Mark resolved')}
                </Button>
              </Card>
            ))}
            {!current.queue.orders.length && !current.queue.conflicts.length && (
              <p className="text-sm text-[var(--pos-text-secondary)]">
                {tr('Tidak ada yang perlu ditinjau.', 'Nothing to review.')}
              </p>
            )}
          </div>
        </>
      )}
      <Confirm
        open={!!resolving}
        title={tr(`Selesaikan ${resolving?.label ?? ''}?`, `Resolve ${resolving?.label ?? ''}?`)}
        body={tr(
          'Catatan tersimpan di jejak audit bersama nama Anda.',
          'The note is kept in the audit trail with your name.',
        )}
        reason={tr('Catatan tinjauan', 'Review note')}
        action={tr('Selesaikan', 'Resolve')}
        busy={busy}
        onCancel={() => {
          setResolving(undefined);
        }}
        onConfirm={(note) => {
          const r = resolving;
          setResolving(undefined);
          if (r)
            run(async () => {
              await api('sales/reviews', { kind: r.kind, id: r.id, note });
              await load();
            });
        }}
      />
      <Confirm
        open={!!revoking}
        danger
        title={tr(`Cabut ${revoking?.name ?? ''}?`, `Revoke ${revoking?.name ?? ''}?`)}
        body={tr(
          'Perangkat tidak bisa sinkron atau dipakai kasir lagi sampai didaftarkan ulang. Transaksi yang belum terkirim akan tertahan di perangkat.',
          'The device can no longer sync or be used until re-registered. Unsent transactions stay on the device.',
        )}
        action={tr('Cabut perangkat', 'Revoke device')}
        busy={busy}
        onCancel={() => {
          setRevoking(undefined);
        }}
        onConfirm={() => {
          const r = revoking;
          setRevoking(undefined);
          if (r)
            run(async () => {
              await api('identity/devices/revoke', { did: r.did });
              await load();
            });
        }}
      />
    </>
  );
}
