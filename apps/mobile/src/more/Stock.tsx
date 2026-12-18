import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { uuid } from 'expo';
import { inventorySchema, type Inventory, type StockItem } from '@pos/contracts';
import { CircleX, PackageCheck, Send, TriangleAlert, Truck } from 'lucide-react-native';
import { Badge, Button, Card, Field, KV, List, Message, Note, Row, SearchBox, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { Sheet } from '../ui/overlays';
import { useUi } from '../ui/theme';
import { Denied, request } from '../terminal';
import {
  amount,
  cancelStock,
  receiveStock,
  requestStock,
  storeTransfers,
  type CashierAction,
} from '../stock';
import { catalogView, LOW_STOCK } from '../sales/catalog';
import { jakartaDate, type Register } from '../sales/register';

/** Frame "Stok — Cek & minta — Ponsel": daftar stok Toko dari katalog lokal, detail per barang. */
export function Stock({
  reg,
  outlet,
  permissions,
  onBack,
  onDenied,
}: {
  reg: Register;
  outlet: string;
  permissions: string[];
  onBack: () => void;
  onDenied: () => void;
}) {
  const { tr, locale } = useUi();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string>();
  const view = catalogView(reg.catalog?.items ?? [], reg.catalog?.stock ?? [], {
    category: null,
    query,
    outlet,
    date: reg.shift?.businessDate ?? jakartaDate(),
  });
  // Barang yang perlu diminta tampil lebih dulu.
  const order = { out: 0, low: 1, ok: 2, none: 3 } as const;
  const tiles = [...view.tiles].sort((a, b) => order[a.tone] - order[b.tone]);
  const at = reg.catalog?.at
    ? new Date(reg.catalog.at)
        .toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-GB', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(':', '.')
    : '—';
  const chosen = tiles.find((t) => t.item.variantId === open);
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <PageHead
        title={tr('Cek stok', 'Check stock')}
        sub={`${tr('Toko', 'Store')} · ${tr('data', 'data')} ${at}`}
        onBack={onBack}
      />
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder={tr('Cari atau pindai', 'Search or scan')}
      />
      {!reg.token && (
        <Message
          text={tr(
            'Offline: stok dari data terakhir. Minta dan terima barang butuh koneksi.',
            'Offline: last known stock. Requests and receiving need a connection.',
          )}
        />
      )}
      <List>
        {tiles.map((t, i) => (
          <Row
            key={t.item.variantId}
            first={i === 0}
            title={
              t.item.variant === 'Default' ? t.item.name : `${t.item.name} · ${t.item.variant}`
            }
            sub={
              t.stock === undefined
                ? tr('Stok tidak dilacak', 'Not tracked')
                : `Toko ${String(t.stock)}`
            }
            onPress={
              reg.token && t.stock !== undefined
                ? () => {
                    setOpen(t.item.variantId);
                  }
                : undefined
            }
          >
            {t.tone === 'out' && (
              <Badge
                label={tr('Habis', 'Out')}
                icon={CircleX}
                tint="status.danger.soft"
                color="status.danger"
              />
            )}
            {t.tone === 'low' && (
              <Badge
                label={`${tr('Menipis', 'Low')} ≤ ${String(LOW_STOCK)}`}
                icon={TriangleAlert}
                tint="status.warning.soft"
                color="status.warning"
              />
            )}
          </Row>
        ))}
      </List>
      <Sheet
        open={!!chosen && !!reg.token}
        onClose={() => {
          setOpen(undefined);
        }}
        title={chosen?.item.name}
      >
        {chosen && reg.token && (
          <StockDetail
            key={chosen.item.variantId}
            variant={chosen.item.variantId}
            token={reg.token}
            device={reg.did}
            permissions={permissions}
            onDenied={onDenied}
          />
        )}
      </Sheet>
    </ScrollView>
  );
}

/**
 * Detail stok satu barang: saldo Toko dan Gudang, kiriman yang diterima sebagian
 * (frame "Stok — Terima transfer") dan permintaan dari Gudang.
 */
function StockDetail({
  variant,
  token,
  device,
  permissions,
  onDenied,
}: {
  variant: string;
  token: string;
  device: string;
  permissions: string[];
  onDenied: () => void;
}) {
  const { tr } = useUi();
  const [data, setData] = useState<Inventory>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [received, setReceived] = useState<Record<string, string>>({});
  const canRequest = permissions.includes('inventory.request');
  const canReceive = permissions.includes('inventory.receive_store');
  const call = (action?: CashierAction) =>
    request(
      'identity/cashier/inventory',
      { variant, ...(action ? { action } : {}) },
      token,
      device,
    ).then((result) => {
      setData(inventorySchema.parse(result));
    });
  const fail = (err: unknown) => {
    if (err instanceof Denied && err.status === 401) onDenied();
    else if (err instanceof Denied && err.status === 403)
      setMessage(tr('Anda tidak punya izin untuk aksi ini.', 'You are not allowed to do this.'));
    else if (err instanceof Denied && err.message) setMessage(err.message);
    else setMessage(tr('Periksa koneksi lalu coba lagi.', 'Check the connection and retry.'));
  };
  const send = (action?: CashierAction, done?: () => void) => {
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
  };
  // Dipasang ulang per varian (key), sehingga dimuat sekali per barang.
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
  if (!data)
    return <Message text={busy ? tr('Memuat stok…', 'Loading stock…') : message} danger={!busy} />;
  if (!item)
    return <Message text={tr('Produk ini tidak dilacak stoknya.', 'Stock is not tracked.')} />;
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <KV k={`${tr('Toko', 'Store')} · ${item.unit}`} v={item.store.available} />
        <KV k={tr('Gudang', 'Warehouse')} v={item.warehouse.available} />
        {item.transit !== '0' && <KV k={tr('Dalam perjalanan', 'In transit')} v={item.transit} />}
        <KV
          k={tr('Rak · bin Toko', 'Store shelf · bin')}
          v={`${item.store.rack || '—'} · ${item.store.bin || '—'}`}
        />
      </Card>
      {transfers.map((t) => (
        <View key={t.id} style={{ gap: 8 }}>
          <Note
            icon={Truck}
            tint={t.status === 'sent' ? 'status.info.soft' : 'status.pending.soft'}
            color={t.status === 'sent' ? 'status.info' : 'status.pending'}
            text={`${t.status === 'sent' ? tr('Dikirim', 'Sent') : tr('Menunggu Gudang', 'Waiting for warehouse')} · ${t.remaining}/${t.quantity} · ${t.actor}`}
          />
          {t.status === 'sent' && canReceive && (
            <>
              <Field
                label={tr('Jumlah diterima', 'Quantity received')}
                keyboardType="decimal-pad"
                placeholder={t.remaining}
                value={received[t.id] ?? ''}
                onChangeText={(s) => {
                  setReceived((r) => ({ ...r, [t.id]: s }));
                }}
              />
              <Button
                label={tr('Terima', 'Receive')}
                icon={PackageCheck}
                height={48}
                size={14}
                busy={busy}
                onPress={() => {
                  const q = amount(received[t.id] || t.remaining);
                  if (!q) {
                    setMessage(tr('Isi jumlah yang diterima.', 'Enter the received quantity.'));
                    return;
                  }
                  send(receiveStock(uuid.v4(), t, q), () => {
                    setReceived((r) => ({ ...r, [t.id]: '' }));
                  });
                }}
              />
            </>
          )}
          {t.status === 'pending' && canRequest && (
            <Button
              label={tr('Batalkan permintaan', 'Cancel request')}
              tone="ghost"
              height={44}
              size={14}
              busy={busy}
              onPress={() => {
                send(cancelStock(uuid.v4(), t));
              }}
            />
          )}
        </View>
      ))}
      {canRequest && (
        <>
          <T size={13} weight={700} color="text.secondary">
            {tr('MINTA DARI GUDANG', 'REQUEST FROM WAREHOUSE')}
          </T>
          <Field
            label={tr('Jumlah', 'Quantity')}
            keyboardType="decimal-pad"
            placeholder={item.store.suggested !== '0' ? item.store.suggested : ''}
            value={quantity}
            onChangeText={setQuantity}
          />
          <Field
            label={tr('Alasan', 'Reason')}
            placeholder={tr('Mis. rak kosong', 'E.g. shelf empty')}
            maxLength={250}
            value={reason}
            onChangeText={setReason}
          />
          <Button
            label={tr('Kirim permintaan', 'Send request')}
            icon={Send}
            height={52}
            size={15}
            busy={busy}
            onPress={() => {
              const q = amount(quantity || item.store.suggested);
              if (!q || !reason.trim()) {
                setMessage(tr('Isi jumlah dan alasan.', 'Enter quantity and reason.'));
                return;
              }
              send(requestStock(uuid.v4(), variant, q, reason.trim()), () => {
                setQuantity('');
                setReason('');
              });
            }}
          />
        </>
      )}
      <Message text={message} danger={message !== tr('Tersimpan.', 'Saved.')} />
    </View>
  );
}
