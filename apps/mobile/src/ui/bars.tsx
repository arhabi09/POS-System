import { paper } from '../thermal';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, Hourglass, Menu, Printer, WifiOff } from 'lucide-react-native';
import { Icon, Pill, T } from './kit';
import { useUi } from './theme';

/**
 * Bilah status ponsel sebelum kasir masuk (frame "Phone Status"): titik koneksi,
 * jumlah tertunda, pil shift opsional dan ikon printer.
 */
export function PhoneStatus({
  online,
  pending,
  shift,
}: {
  online: boolean;
  pending: number;
  shift?: string | undefined;
}) {
  const { c, tr } = useUi();
  return (
    <View
      style={{
        height: 44,
        paddingHorizontal: 16,
        gap: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: c['bg.surface'],
        borderBottomWidth: 1,
        borderBottomColor: c['border.default'],
      }}
    >
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: c[online ? 'status.success' : 'status.offline'],
        }}
      />
      <T size={13} weight={700}>
        {online ? `Online · ${String(pending)} ${tr('tertunda', 'pending')}` : 'Offline'}
      </T>
      <View style={{ flex: 1 }} />
      {!online && pending > 0 && (
        <Pill
          icon={Hourglass}
          label={`${String(pending)} ${tr('tertunda', 'pending')}`}
          tint="status.pending.soft"
          color="status.pending"
        />
      )}
      {shift && <Pill label={shift} tint="bg.subtle" color="text.primary" />}
      <PrinterIcon size={16} />
    </View>
  );
}

function PrinterIcon({ size }: { size: number }) {
  const { tr } = useUi();
  const [ready, set] = useState(false);
  useEffect(() => {
    void paper()
      .then((p) => {
        set(Boolean(p.id));
      })
      .catch(() => undefined);
  }, []);
  return (
    <View
      accessibilityLabel={
        ready
          ? tr('Printer dipilih', 'Printer selected')
          : tr('Printer belum diatur', 'Printer not set up')
      }
    >
      <Icon as={Printer} size={size} color={ready ? 'text.primary' : 'text.muted'} />
    </View>
  );
}

/** Top bar kasir setelah masuk: outlet · kasir, shift · terminal, printer dan menu ☰. */
export function TopBar({
  blocked,
  title,
  sub,
  online,
  pending,
  onMenu,
}: {
  title: string;
  sub: string;
  online: boolean;
  pending: number;
  blocked?: boolean;
  onMenu: () => void;
}) {
  const { c, tr } = useUi();
  return (
    <View
      style={{
        backgroundColor: c['bg.surface'],
        borderBottomWidth: 1,
        borderBottomColor: c['border.default'],
      }}
    >
      <View
        style={{
          height: 52,
          paddingLeft: 14,
          paddingRight: 8,
          gap: 8,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ flex: 1 }}>
          <T size={14} weight={700} lines={1}>
            {title}
          </T>
          <T size={12} weight={500} color="text.secondary" lines={1}>
            {sub}
          </T>
        </View>
        <PrinterIcon size={20} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Menu', 'Menu')}
          onPress={onMenu}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon as={Menu} size={22} />
        </Pressable>
      </View>
      {!online && blocked && (
        <Strip
          text={tr(
            'Tidak ada internet. Sambungkan untuk berjualan. Keranjang tetap tersimpan.',
            'Connect to the internet to sell. Your cart is saved.',
          )}
        />
      )}
      {!online && (!blocked || pending > 0) && (
        <Strip
          text={tr(
            `Offline — ${String(pending)} transaksi tersimpan, dikirim otomatis saat online`,
            `Offline — ${String(pending)} transactions saved, sent automatically when online`,
          )}
        />
      )}
    </View>
  );
}

export function Strip({ text }: { text: string }) {
  const { c } = useUi();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        gap: 8,
        paddingVertical: 6,
        paddingHorizontal: 14,
        alignItems: 'center',
        backgroundColor: c['status.offline.soft'],
      }}
    >
      <Icon as={WifiOff} size={14} color="status.offline" />
      <T size={11} weight={600} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

/** Kepala halaman Lainnya: tombol kembali dan judul 19/700. */
export function PageHead({
  title,
  sub,
  onBack,
  right,
}: {
  title: string;
  sub?: string | undefined;
  onBack: () => void;
  right?: ReactNode;
}) {
  const { tr } = useUi();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('Kembali', 'Back')}
        onPress={onBack}
        hitSlop={12}
      >
        <BackIcon />
      </Pressable>
      <View style={{ flex: 1 }}>
        <T size={19} weight={700}>
          {title}
        </T>
        {sub && (
          <T size={12} weight={500} color="text.secondary">
            {sub}
          </T>
        )}
      </View>
      {right}
    </View>
  );
}
const BackIcon = () => <Icon as={ArrowLeft} size={22} />;
