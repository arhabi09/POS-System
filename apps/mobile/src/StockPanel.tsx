import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { uuid } from 'expo';
import type { MobileTheme } from '@pos/design-tokens';
import { inventorySchema, type Inventory, type StockItem } from '@pos/contracts';
import { request, Denied } from './terminal';
import {
  amount,
  cancelStock,
  receiveStock,
  requestStock,
  storeTransfers,
  type CashierAction,
} from './stock';

type Props = {
  variant: string;
  token: string;
  device: string;
  permissions: string[];
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  onDenied: () => void;
};
export function StockPanel({
  variant,
  token,
  device,
  permissions,
  colors: c,
  tr,
  onDenied,
}: Props) {
  const [data, setData] = useState<Inventory>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [received, setReceived] = useState<Record<string, string>>({});
  const canRequest = permissions.includes('inventory.request');
  const canReceive = permissions.includes('inventory.receive_store');
  const styles = StyleSheet.create({
    wrap: {
      gap: 10,
      padding: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c['border.strong'],
    },
    row: { flexDirection: 'row', gap: 10 },
    box: { flex: 1, gap: 3, padding: 12, borderRadius: 12, backgroundColor: c['bg.canvas'] },
    label: { fontFamily: 'InterBold', color: c['text.primary'] },
    big: { fontFamily: 'InterBold', color: c['action.primary'], fontSize: 20 },
    note: { color: c['text.secondary'], fontFamily: 'Inter' },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      borderRadius: 12,
      padding: 12,
      fontSize: 15,
      minHeight: 48,
    },
    action: {
      paddingVertical: 14,
      paddingHorizontal: 16,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.secondary'],
    },
  });

  function call(action?: CashierAction) {
    return request(
      'identity/cashier/inventory',
      { variant, ...(action ? { action } : {}) },
      token,
      device,
    ).then((result) => {
      setData(inventorySchema.parse(result));
    });
  }
  function fail(err: unknown) {
    if (err instanceof Denied && err.status === 401) onDenied();
    else if (err instanceof Denied && err.status === 403)
      setMessage(tr('Anda tidak punya izin untuk aksi ini.', 'You are not allowed to do this.'));
    else if (err instanceof Denied && err.message) setMessage(err.message);
    else setMessage(tr('Periksa koneksi lalu coba lagi.', 'Check the connection and retry.'));
  }
  function send(action?: CashierAction, done?: () => void) {
    // Tombol nonaktif selama busy, sehingga satu aksi tidak terkirim dua kali.
    if (busy) return;
    setBusy(true);
    setMessage('');
    call(action)
      .then(() => {
        done?.();
        if (action) setMessage(tr('Tersimpan.', 'Saved.'));
      })
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
  }
  // Induk memberi key per varian, jadi panel dimuat sekali per varian.
  useEffect(() => {
    call()
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const item: StockItem | undefined = data?.items.find((i) => i.variant === variant);
  const transfers = data ? storeTransfers(data, variant) : [];
  const place = (title: string, b: StockItem['store']) => (
    <View style={styles.box}>
      <Text style={styles.note}>{title}</Text>
      <Text style={styles.big}>{b.available}</Text>
      <Text style={styles.note}>
        {tr('Rak', 'Shelf')} {b.rack || '—'} · Bin {b.bin || '—'}
      </Text>
      {b.low && <Text style={styles.label}>{tr('Di bawah minimum', 'Below minimum')}</Text>}
    </View>
  );
  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={onPress}>
      <Text style={styles.label}>{busy ? '…' : label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>
        {item ? `${tr('Stok', 'Stock')} · ${item.name} · ${item.unit}` : tr('Stok', 'Stock')}
      </Text>
      {data && !item && (
        <Text style={styles.note}>
          {tr('Produk ini tidak dilacak stoknya.', 'Stock is not tracked.')}
        </Text>
      )}
      {item && (
        <>
          <View style={styles.row}>
            {place(tr('Tersedia di Toko', 'Available in store'), item.store)}
            {place(tr('Tersedia di Gudang', 'Available in warehouse'), item.warehouse)}
          </View>
          {item.transit !== '0' && (
            <Text style={styles.note}>
              {tr('Dalam perjalanan', 'In transit')}: {item.transit}
            </Text>
          )}
          {transfers.map((t) => (
            <View key={t.id} style={styles.box}>
              <Text style={styles.label}>
                {t.status === 'sent' ? tr('Dikirim', 'Sent') : tr('Menunggu gudang', 'Waiting')} ·{' '}
                {t.remaining}/{t.quantity}
              </Text>
              <Text style={styles.note}>
                {t.actor} · {t.reason}
              </Text>
              {t.status === 'sent' && canReceive && (
                <View style={styles.row}>
                  <TextInput
                    accessibilityLabel={tr('Jumlah diterima', 'Quantity received')}
                    style={styles.input}
                    editable={!busy}
                    keyboardType="decimal-pad"
                    placeholder={t.remaining}
                    placeholderTextColor={c['text.secondary']}
                    value={received[t.id] ?? ''}
                    onChangeText={(s) => {
                      setReceived((r) => ({ ...r, [t.id]: s }));
                    }}
                  />
                  {button(tr('Terima', 'Receive'), () => {
                    const q = amount(received[t.id] || t.remaining);
                    if (!q) {
                      setMessage(tr('Isi jumlah yang diterima.', 'Enter the received quantity.'));
                      return;
                    }
                    send(receiveStock(uuid.v4(), t, q), () => {
                      setReceived((r) => ({ ...r, [t.id]: '' }));
                    });
                  })}
                </View>
              )}
              {t.status === 'pending' &&
                canRequest &&
                button(tr('Batalkan permintaan', 'Cancel request'), () => {
                  send(cancelStock(uuid.v4(), t));
                })}
            </View>
          ))}
          {canRequest && (
            <>
              <Text style={styles.label}>{tr('Minta dari Gudang', 'Request from warehouse')}</Text>
              <View style={styles.row}>
                <TextInput
                  accessibilityLabel={tr('Jumlah diminta', 'Requested quantity')}
                  style={styles.input}
                  editable={!busy}
                  keyboardType="decimal-pad"
                  placeholder={
                    item.store.suggested !== '0' ? item.store.suggested : tr('Jumlah', 'Quantity')
                  }
                  placeholderTextColor={c['text.secondary']}
                  value={quantity}
                  onChangeText={setQuantity}
                />
              </View>
              <TextInput
                accessibilityLabel={tr('Alasan', 'Reason')}
                style={styles.input}
                editable={!busy}
                placeholder={tr('Alasan, mis. rak kosong', 'Reason, e.g. shelf empty')}
                placeholderTextColor={c['text.secondary']}
                value={reason}
                onChangeText={setReason}
              />
              {button(tr('Kirim permintaan', 'Send request'), () => {
                const q = amount(quantity || item.store.suggested);
                if (!q || !reason.trim()) {
                  setMessage(tr('Isi jumlah dan alasan.', 'Enter quantity and reason.'));
                  return;
                }
                send(requestStock(uuid.v4(), variant, q, reason.trim()), () => {
                  setQuantity('');
                  setReason('');
                });
              })}
            </>
          )}
        </>
      )}
      {!!message && <Text style={styles.note}>{message}</Text>}
      {button(tr('Muat ulang stok', 'Refresh stock'), () => {
        send();
      })}
    </View>
  );
}
