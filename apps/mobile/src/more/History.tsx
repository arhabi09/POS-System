import { useEffect, useState } from 'react';
import { thermal } from '../thermal';
import { ScrollView, Share, View } from 'react-native';
import { Check, CircleX, GitCompare, MessageCircle, WifiOff } from 'lucide-react-native';
import { Badge, Button, List, Message, Pills, Row, SearchBox, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { useUi, type Color } from '../ui/theme';
import { money } from '../ui/format';
import { shiftHistory } from '../sales/db';
import {
  filterHistory,
  type HistoryFilter,
  type HistoryRow,
  type SyncState,
} from '../sales/history';
import type { Register } from '../sales/register';

/** Frame "Riwayat transaksi shift — Ponsel": cari, saring status dan bagikan ulang struk. */
export function History({ reg, onBack }: { reg: Register; onBack: () => void }) {
  const { tr, locale } = useUi();
  const [loadFailed, setLoadFailed] = useState(false);
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string>();
  const { db, shift, receipts } = reg;
  useEffect(() => {
    if (db && shift)
      shiftHistory(db, shift.id)
        .then(setRows)
        .catch(() => {
          setLoadFailed(true);
        });
    // receipts berubah setiap ada penjualan baru atau sinkron; muat ulang daftarnya.
  }, [db, shift, receipts, reg.counts]);
  const shown = filterHistory(rows, filter, query);
  const total = rows.reduce((n, r) => n + Number(r.total), 0);
  const chosen = rows.find((r) => r.receipt === picked) ?? shown[0];
  const badge: Record<SyncState, { label: string; icon: typeof Check; tint: Color; color: Color }> =
    {
      device: {
        label: tr('Tersimpan di perangkat', 'Saved on device'),
        icon: WifiOff,
        tint: 'status.offline.soft',
        color: 'status.offline',
      },
      sent: {
        label: tr('Terkirim', 'Sent'),
        icon: Check,
        tint: 'status.success.soft',
        color: 'status.success',
      },
      failed: {
        label: tr('Gagal', 'Failed'),
        icon: CircleX,
        tint: 'status.danger.soft',
        color: 'status.danger',
      },
      conflict: {
        label: tr('Konflik', 'Conflict'),
        icon: GitCompare,
        tint: 'status.conflict.soft',
        color: 'status.conflict',
      },
    };
  const time = (iso: string) =>
    new Date(iso)
      .toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(':', '.');
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <PageHead
          title={tr('Riwayat shift ini', 'This shift')}
          sub={`${String(rows.length)} ${tr('transaksi', 'transactions')} · ${money(total)}`}
          onBack={onBack}
        />
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder={tr('Cari no. struk', 'Find receipt no.')}
        />
        <Pills
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: tr('Semua', 'All') },
            { key: 'device', label: tr('Perangkat', 'Device') },
            { key: 'failed', label: tr('Gagal', 'Failed') },
            { key: 'conflict', label: tr('Konflik', 'Conflict') },
          ]}
        />
        {shown.length ? (
          <List>
            {shown.map((r, i) => {
              const b = badge[r.state];
              return (
                <Row
                  key={r.receipt}
                  first={i === 0}
                  title={r.receipt}
                  sub={`${time(r.created)} · ${r.credit ?? tr('Tunai', 'Cash')}`}
                  value={money(r.total)}
                  selected={chosen?.receipt === r.receipt}
                  onPress={() => {
                    setPicked(r.receipt);
                  }}
                >
                  <Badge label={b.label} icon={b.icon} tint={b.tint} color={b.color} />
                </Row>
              );
            })}
          </List>
        ) : (
          <T size={14} color="text.secondary" center>
            {tr('Belum ada transaksi di daftar ini.', 'No transactions in this list.')}
          </T>
        )}
        <Message
          text={
            loadFailed
              ? tr('Data lokal tidak bisa dibaca.', 'Local data could not be read.')
              : reg.message
          }
          danger
        />
      </ScrollView>
      {chosen?.printout && (
        <View style={{ padding: 16, paddingTop: 0 }}>
          <Button
            label={tr('Cetak ulang', 'Reprint')}
            tone="secondary"
            height={48}
            size={14}
            onPress={() => {
              if (chosen.printout)
                void thermal(chosen.printout)
                  .then(() => {
                    reg.setMessage(tr('Struk terkirim', 'Receipt sent'));
                  })
                  .catch(reg.fail);
            }}
          />
          <Button
            label={`${tr('Bagikan ulang', 'Share again')} ${chosen.receipt}`}
            icon={MessageCircle}
            height={52}
            size={15}
            onPress={() => {
              Share.share({ message: chosen.printout ?? '' }).catch(reg.fail);
            }}
          />
        </View>
      )}
    </View>
  );
}
