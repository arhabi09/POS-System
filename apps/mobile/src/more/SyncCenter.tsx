import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { RefreshCw } from 'lucide-react-native';
import { Button, KV, List, Message, Row, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { useUi, type Color } from '../ui/theme';
import { outboxSummary } from '../sales/db';
import type { OutboxSummary } from '../sales/history';
import type { Register } from '../sales/register';

/** Frame "Pusat sinkron — Ponsel": jumlah per status, event bermasalah dan sinkron manual. */
export function SyncCenter({ reg, onBack }: { reg: Register; onBack: () => void }) {
  const { c, tr, locale } = useUi();
  const [loadFailed, setLoadFailed] = useState(false);
  const [summary, setSummary] = useState<OutboxSummary>();
  const { db } = reg;
  useEffect(() => {
    if (db)
      outboxSummary(db)
        .then(setSummary)
        .catch(() => {
          setLoadFailed(true);
        });
  }, [db, reg.counts, reg.busy]);
  const last = reg.lastSync
    ? new Date(reg.lastSync)
        .toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-GB', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(':', '.')
    : '—';
  const n = summary?.counts;
  const stat = (label: string, value: number, tint: Color, color: Color) => (
    <View
      key={label}
      style={{ flex: 1, padding: 8, borderRadius: radius.sm, backgroundColor: c[tint] }}
    >
      <T size={11} weight={600} color="text.secondary">
        {label}
      </T>
      <T size={18} weight={800} color={color}>
        {String(value)}
      </T>
    </View>
  );
  const statusLabel = {
    retry: tr('dicoba ulang', 'retrying'),
    conflict: tr('konflik', 'conflict'),
    rejected: tr('ditolak', 'rejected'),
    pending: '',
    synced: '',
  } as const;
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 12 }}>
      <PageHead
        title={tr('Pusat sinkron', 'Sync center')}
        sub={`${tr('Sukses terakhir', 'Last success')} ${last}`}
        onBack={onBack}
      />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {stat(tr('Tunda', 'Pending'), n?.pending ?? 0, 'status.pending.soft', 'status.pending')}
        {stat(tr('Gagal', 'Failed'), n?.retry ?? 0, 'status.danger.soft', 'status.danger')}
        {stat(
          tr('Konflik', 'Conflict'),
          n?.conflict ?? 0,
          'status.conflict.soft',
          'status.conflict',
        )}
        {stat(tr('Tolak', 'Rejected'), n?.rejected ?? 0, 'bg.subtle', 'text.primary')}
      </View>
      {!!summary?.problems.length && (
        <List>
          {summary.problems.map((p, i) => (
            <Row
              key={`${p.label}-${String(i)}`}
              first={i === 0}
              title={`${p.label} · ${statusLabel[p.status]}`}
              sub={p.message || tr('Tanpa keterangan dari server.', 'No message from the server.')}
            />
          ))}
        </List>
      )}
      <KV
        k={tr('Cadangan terenkripsi', 'Encrypted backup')}
        v={tr('Segera hadir', 'Coming soon')}
      />
      <View style={{ flex: 1 }} />
      <Message
        text={
          loadFailed
            ? tr('Data lokal tidak bisa dibaca.', 'Local data could not be read.')
            : reg.message
        }
        danger
      />
      <Button
        label={tr('Sinkronkan sekarang', 'Sync now')}
        icon={RefreshCw}
        height={52}
        size={15}
        busy={reg.busy}
        disabled={!reg.token}
        hint={reg.token ? undefined : tr('masuk online dulu', 'sign in online first')}
        onPress={() => {
          reg.run(reg.sync);
        }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button
            label={tr('Cadangkan', 'Back up')}
            tone="secondary"
            height={48}
            size={14}
            disabled
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={tr('Pulihkan', 'Restore')} tone="ghost" height={48} size={14} disabled />
        </View>
      </View>
    </ScrollView>
  );
}
