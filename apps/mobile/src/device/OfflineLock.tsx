import { Linking, View } from 'react-native';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react-native';
import { Button, Card, KV, Message, Spacer, T, Thumb } from '../ui/kit';
import { useUi } from '../ui/theme';
import { money } from '../ui/format';

/** Frame "Kunci masa berlaku offline": penjualan diblokir setelah 24 jam offline. */
export function OfflineLock({
  pending,
  pendingTotal,
  shift,
  lastOnline,
  busy,
  error,
  onRetry,
}: {
  pending: number;
  pendingTotal: number;
  shift: string | undefined;
  lastOnline: string | undefined;
  busy: boolean;
  error: string;
  onRetry: () => void;
}) {
  const { tr, locale } = useUi();
  const last = lastOnline
    ? new Date(lastOnline)
        .toLocaleString(locale === 'id' ? 'id-ID' : 'en-GB', {
          timeZone: 'Asia/Jakarta',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(':', '.')
    : '—';
  return (
    <View style={{ flex: 1, padding: 16, gap: 16, alignItems: 'center' }}>
      <Thumb icon={WifiOff} size={64} tint="status.offline.soft" color="status.offline" />
      <T size={20} weight={700} center>
        {tr('Sambungkan ke internet untuk melanjutkan', 'Connect to the internet to continue')}
      </T>
      <T size={14} color="text.secondary" center>
        {tr(
          'Offline lebih dari 24 jam. Penjualan baru diblokir sampai data tervalidasi.',
          'Offline for more than 24 hours. New sales are blocked until data is validated.',
        )}
      </T>
      <Card tint="status.success.soft">
        <T size={14} weight={700} color="status.success">
          {tr('Data aman tersimpan', 'Data safely stored')}
        </T>
        <KV k={tr('Tertunda', 'Pending')} v={`${String(pending)} · ${money(pendingTotal)}`} />
        <KV k={tr('Shift aktif', 'Active shift')} v={shift ?? '—'} />
        <KV k={tr('Terakhir online', 'Last online')} v={last} />
      </Card>
      <Spacer />
      <Message text={error} danger />
      <Button
        label={tr('Coba sinkron sekarang', 'Try syncing now')}
        icon={RefreshCw}
        busy={busy}
        onPress={onRetry}
      />
      <Button
        label={tr('Buka pengaturan Wi-Fi', 'Open Wi-Fi settings')}
        icon={Wifi}
        tone="secondary"
        onPress={() => {
          void Linking.sendIntent('android.settings.WIFI_SETTINGS').catch(() =>
            Linking.openSettings(),
          );
        }}
      />
    </View>
  );
}
