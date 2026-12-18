import { useRef, useState } from 'react';
import { AppState, TextInput, Text, View, Pressable, StyleSheet } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { MobileTheme } from '@pos/design-tokens';
import { offerSchema, type Offer } from '@pos/contracts';
import { request, Denied, Unreachable } from './terminal';

type Props = {
  permissionPrompt: (open: boolean) => void;
  token?: string | undefined;
  /** Pencarian katalog lokal saat offline. */
  local?: ((query: string, quantity: string) => Offer[]) | undefined;
  device: string;
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  onDenied: () => void;
  selected?: string | undefined;
  onSelect?: ((variantId: string) => void) | undefined;
  onAdd?: ((offer: Offer, quantity: string) => void) | undefined;
};
export function PriceLookup({
  permissionPrompt,
  token,
  device,
  colors: c,
  tr,
  onDenied,
  selected,
  onSelect,
  onAdd,
  local,
}: Props) {
  const [permission, ask] = useCameraPermissions();
  const [scanning, scan] = useState(false);
  const [query, search] = useState('');
  const [quantity, qty] = useState('1');
  const [items, show] = useState<Offer[]>([]);
  const [message, note] = useState('');
  const [busy, wait] = useState(false);
  const running = useRef(false);
  const styles = StyleSheet.create({
    wrap: { gap: 12 },
    line: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    label: { fontFamily: 'InterBold', color: c['text.primary'] },
    input: {
      borderWidth: 1,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      borderRadius: 12,
      padding: 12,
      fontSize: 15,
      minHeight: 48,
    },
    action: {
      flex: 1,
      paddingVertical: 14,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.secondary'],
    },
    card: { gap: 5, padding: 14, borderRadius: 12, backgroundColor: c['bg.canvas'] },
    note: { color: c['text.secondary'], fontFamily: 'Inter' },
    price: { color: c['action.primary'], fontFamily: 'InterBold', fontSize: 17 },
  });
  function lookup(value: string) {
    if (running.current) return;
    scan(false);
    search(value);
    show([]);
    note('');
    if (!value.trim() || !quantity.trim()) {
      note(tr('Isi produk dan jumlah.', 'Enter an item and quantity.'));
      return;
    }
    running.current = true;
    wait(true);
    const offline = () => {
      const result = local?.(value, quantity.replace(',', '.')) ?? [];
      if (!result.length)
        note(tr('Produk tidak ditemukan di katalog lokal.', 'Not found in the local catalog.'));
      show(result);
    };
    if (!token) {
      offline();
      running.current = false;
      wait(false);
      return;
    }
    void request(
      'identity/cashier/catalog',
      { query: value, quantity: quantity.replace(',', '.') },
      token,
      device,
    )
      .then((data) => {
        const result = offerSchema.array().parse(data);
        if (!result.length) note(tr('Produk tidak ditemukan.', 'No matches.'));
        show(result);
      })
      .catch((err: unknown) => {
        if (err instanceof Unreachable && local) offline();
        else if (err instanceof Denied && [401, 403].includes(err.status)) onDenied();
        else note(tr('Periksa jumlah dan koneksi.', 'Check quantity and connection.'));
      })
      .finally(() => {
        running.current = false;
        wait(false);
      });
  }
  const money = (value: string) => {
    const [whole = '', fraction] = value.split('.');
    return 'Rp' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction ? ',' + fraction : '');
  };
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{tr('Cek harga', 'Price check')}</Text>
      <TextInput
        accessibilityLabel="SKU"
        style={styles.input}
        value={query}
        editable={!busy}
        autoCorrect={false}
        placeholderTextColor={c['text.secondary']}
        placeholder={tr('Produk, kategori, SKU, barcode', 'Product, category, SKU, barcode')}
        onChangeText={(s) => {
          search(s);
          show([]);
          note('');
        }}
        onSubmitEditing={() => {
          lookup(query);
        }}
      />
      <View style={styles.line}>
        <Text style={styles.note}>{tr('Jumlah', 'Quantity')}</Text>
        <TextInput
          accessibilityLabel={tr('Jumlah', 'Quantity')}
          style={[styles.input, { flex: 1 }]}
          editable={!busy}
          keyboardType="decimal-pad"
          value={quantity}
          onChangeText={(s) => {
            qty(s);
            show([]);
            note('');
          }}
          onSubmitEditing={() => {
            lookup(query);
          }}
        />
      </View>
      {scanning && (
        <CameraView
          style={{ height: 240 }}
          onBarcodeScanned={({ data }) => {
            lookup(data);
          }}
          barcodeScannerSettings={{
            barcodeTypes: ['code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'qr'],
          }}
        />
      )}
      <View style={styles.line}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={styles.action}
          onPress={() => {
            if (scanning) {
              scan(false);
              return;
            }
            if (permission?.granted) {
              scan(true);
              return;
            }
            permissionPrompt(true);
            void ask()
              .then((p) => {
                if (p.granted) scan(true);
                else
                  note(tr('Izinkan kamera atau masukkan kode.', 'Allow camera or type the code.'));
              })
              .catch(() => {
                note(tr('Kamera tidak tersedia.', 'Camera unavailable.'));
              })
              .finally(() => {
                permissionPrompt(false);
                setTimeout(() => {
                  if (AppState.currentState === 'background') onDenied();
                }, 300);
              });
          }}
        >
          <Text style={styles.label}>{scanning ? tr('Tutup', 'Close') : tr('Pindai', 'Scan')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={styles.action}
          onPress={() => {
            lookup(query);
          }}
        >
          <Text style={styles.label}>{busy ? '…' : tr('Cari', 'Search')}</Text>
        </Pressable>
      </View>
      {!!message && <Text style={styles.note}>{message}</Text>}
      {items.map((o) => (
        <Pressable
          key={o.variantId + o.unitId}
          accessibilityRole={onSelect ? 'button' : undefined}
          accessibilityState={{ selected: selected === o.variantId }}
          disabled={!onSelect}
          onPress={() => onSelect?.(o.variantId)}
          style={[
            styles.card,
            selected === o.variantId && { borderWidth: 2, borderColor: c['action.primary'] },
          ]}
        >
          <Text style={styles.label}>
            {o.name} · {o.variant}
          </Text>
          <Text style={styles.note}>
            {o.sku} · {o.baseQuantity} {o.baseUnit}
          </Text>
          <Text style={styles.note}>
            {money(o.price)} / {o.unit}
          </Text>
          <Text style={styles.price}>{money(o.total)}</Text>
          {onSelect && (
            <Text style={styles.note}>{tr('Ketuk untuk cek stok', 'Tap to check stock')}</Text>
          )}
          {onAdd && (
            <Pressable
              accessibilityRole="button"
              style={styles.action}
              onPress={() => {
                onAdd(o, quantity.replace(',', '.'));
              }}
            >
              <Text style={styles.label}>{tr('Tambah ke keranjang', 'Add to cart')}</Text>
            </Pressable>
          )}
        </Pressable>
      ))}
    </View>
  );
}
