import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { uuid } from 'expo';
import { inventorySchema, type Inventory, type StockItem } from '@pos/contracts';
import { CircleX, PackageCheck, RefreshCw, Send, TriangleAlert, Truck } from 'lucide-react-native';
import { Badge, Button, Card, Field, KV, List, Message, Note, Row, SearchBox, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { Sheet } from '../ui/overlays';
import { ScanButton } from '../ui/Scanner';
import { useUi } from '../ui/theme';
import { money } from '../ui/format';
import { Denied, request } from '../terminal';
import {
  amount,
  cancelStock,
  receiveStock,
  requestStock,
  storeTransfers,
  type CashierAction,
} from '../stock';
import { catalogView, findBarcode, LOW_STOCK } from '../sales/catalog';
import { jakartaDate, type Register } from '../sales/register';

/**
 * Frame "Stok — Cek & minta — Ponsel": daftar stok Toko dan harga dari katalog lokal,
 * detail per barang (Toko, Gudang, kiriman, permintaan) di sheet saat online.
 */
export function Stock({
  reg,
  outlet,
  permissions,
  permissionPrompt,
  onBack,
  onDenied,
}: {
  reg: Register;
  outlet: string;
  permissions: string[];
  permissionPrompt: (open: boolean) => void;
  onBack: () => void;
  onDenied: () => void;
}) {
  const { tr, locale } = useUi();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string>();
  const items = reg.catalog?.items ?? [];
  const view = catalogView(items, reg.catalog?.stock ?? [], {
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
  const chosen = items.find((i) => i.variantId === open);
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
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder={tr('Cari atau pindai', 'Search or scan')}
          />
        </View>
        <ScanButton
          size={48}
          permissionPrompt={permissionPrompt}
          onDenied={reg.setMessage}
          onCode={(code) => {
            const hit = findBarcode(items, code);
            if (!hit) reg.setMessage(tr('Barcode tidak ditemukan.', 'Barcode not found.'));
            else if (reg.token) setOpen(hit.item.variantId);
            else setQuery(code);
          }}
        />
      </View>
      {!reg.token && (
        <Message
          text={tr(
            'Offline: stok dari data terakhir. Minta dan terima barang butuh koneksi.',
            'Offline: last known stock. Requests and receiving need a connection.',
          )}
        />
      )}
      <Message text={reg.message} danger />
      {!tiles.length && (
        <T size={14} color="text.secondary" center>
          {items.length
            ? tr('Produk tidak ditemukan.', 'No products found.')
            : tr(
                'Katalog belum tersimpan di perangkat. Hubungkan internet untuk mengunduh.',
                'Catalog not on this device yet. Connect to download it.',
              )}
        </T>
      )}
      {tiles.length > 0 && (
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
              value={t.offers[0] ? money(t.offers[0].price) : undefined}
              onPress={
                reg.token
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
      )}
      <Sheet
        open={!!chosen && !!reg.token}
        onClose={() => {
          setOpen(undefined);
        }}
        title={chosen?.name}
      >
        {chosen && reg.token && (
          <StockDetail
            key={chosen.variantId}
            variant={chosen.variantId}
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
 * Detail stok satu barang: saldo Toko dan Gudang, kiriman dari Gudang yang bisa diterima
 * (frame "Stok — Terima transfer") dan permintaan baru.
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
  const [saved, setSaved] = useState(false);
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
    setSaved(false);
    if (err instanceof Denied && err.status === 401) onDenied();
    else if (err instanceof Denied && err.status === 403)
      setMessage(tr('Anda tidak punya izin untuk aksi ini.', 'You are not allowed to do this.'));
    else if (err instanceof Denied && err.message) setMessage(err.message);
    else setMessage(tr('Periksa koneksi lalu coba lagi.', 'Check the connection and retry.'));
  };
  const send = (action?: CashierAction, done?: () => void) => {
    // Tombol nonaktif selama busy, sehingga satu aksi tidak terkirim dua kali.
    if (busy) return;
    setBusy(true);
    setMessage('');
    call(action)
      .then(() => {
        done?.();
        setSaved(!!action);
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
  const refresh = (
    <Button
      label={tr('Muat ulang stok', 'Refresh stock')}
      icon={RefreshCw}
      tone="ghost"
      height={44}
      size={14}
      busy={busy}
      onPress={() => {
        send();
      }}
    />
  );
  if (!data)
    return (
      <>
        <Message text={busy ? tr('Memuat stok…', 'Loading stock…') : message} danger={!busy} />
        {!busy && refresh}
      </>
    );
  if (!item)
    return <Message text={tr('Produk ini tidak dilacak stoknya.', 'Stock is not tracked.')} />;
  const low = (b: StockItem['store']) =>
    b.low ? ` · ${tr('di bawah minimum', 'below minimum')}` : '';
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <KV
          k={`${tr('Toko', 'Store')} · ${item.unit}${low(item.store)}`}
          v={item.store.available}
        />
        <KV k={`${tr('Gudang', 'Warehouse')}${low(item.warehouse)}`} v={item.warehouse.available} />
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
            text={`${t.status === 'sent' ? tr('Dikirim', 'Sent') : tr('Menunggu Gudang', 'Waiting for warehouse')} · ${t.remaining}/${t.quantity} · ${t.actor}${t.reason ? ` · ${t.reason}` : ''}`}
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
      <Message text={message} danger={!saved} />
      {refresh}
    </View>
  );
}
