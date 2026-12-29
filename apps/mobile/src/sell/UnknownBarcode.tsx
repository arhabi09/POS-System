import { Alert } from 'react-native';
import { useState } from 'react';
import { retailItemInput, retailBarcode } from '@pos/contracts';
import type { Register } from '../sales/register';
import { Denied, request } from '../terminal';
import { Button, Field, Message, T } from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { ScanButton } from '../ui/Scanner';

export function UnknownBarcode({
  code,
  reg,
  close,
  retry,
  permissionPrompt,
  onSaved,
}: {
  code: string;
  reg: Register;
  close: () => void;
  retry: (code: string) => void;
  permissionPrompt: (open: boolean) => void;
  /** Dipakai Barang masuk untuk langsung melanjutkan dengan produk baru. */
  onSaved?: () => void;
}) {
  const { tr } = reg;
  const [adding, edit] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, fail] = useState('');
  const valid = retailBarcode.safeParse(code).success;
  const online = reg.online && !!reg.token;
  const allowed = valid && reg.server?.canCreateRetailItem;
  const save = () => {
    const input = retailItemInput.safeParse({ barcode: code, name, price });
    if (!input.success) {
      fail(tr('Isi nama dan harga jual lebih dari nol.', 'Enter a name and a positive price.'));
      return;
    }
    reg.run(async (db) => {
      try {
        await request('identity/cashier/catalog/retail', input.data, reg.token, reg.did);
      } catch (e) {
        fail(
          e instanceof Denied
            ? e.message
            : tr(
                'Belum ada konfirmasi. Periksa koneksi dan pindai ulang.',
                'No confirmation. Check your connection and scan again.',
              ),
        );
        if (e instanceof Denied && e.status === 409) await reg.sync(db);
        return;
      }
      close();
      if (onSaved) onSaved();
      else
        Alert.alert(
          tr('Produk tersimpan', 'Product saved'),
          tr(
            'Isi stok lewat Barang masuk atau dashboard, lalu pindai ulang.',
            'Add stock in Goods receipt or on the dashboard, then scan again.',
          ),
        );
      await reg.sync(db);
    });
  };
  const cancel = () => {
    if (!reg.busy) close();
  };
  return (
    <Sheet
      open
      title={
        adding
          ? tr('Tambah produk', 'Add product')
          : tr('Produk belum terdaftar', 'Product not found')
      }
      onClose={cancel}
    >
      <T weight={600}>{code}</T>
      {!valid && (
        <Message
          danger
          text={tr(
            'Barcode tidak valid. Pindai ulang kemasan.',
            'Invalid barcode. Scan the package again.',
          )}
        />
      )}
      {!online && (
        <Message
          text={tr(
            'Katalog offline. Sambungkan internet untuk memeriksa produk baru.',
            'Offline catalog. Connect to check new products.',
          )}
        />
      )}
      {allowed &&
        online &&
        (adding ? (
          <>
            <Field
              label={tr('Nama produk', 'Product name')}
              value={name}
              onChangeText={setName}
              maxLength={255}
            />
            <Field
              label={tr('Harga jual per PCS (Rp)', 'Sale price per PCS (Rp)')}
              keyboardType="number-pad"
              value={price}
              onChangeText={setPrice}
            />
            <Message
              text={tr(
                'Stok awal 0 PCS. Stok bertambah setelah barang masuk dicatat.',
                'Opening stock is 0 PCS. It increases once a goods receipt is recorded.',
              )}
            />
            <Button label={tr('Simpan produk', 'Save product')} onPress={save} busy={reg.busy} />
          </>
        ) : (
          <Button
            label={tr('Tambah produk baru', 'Add new product')}
            onPress={() => {
              edit(true);
            }}
          />
        ))}
      <Message danger text={error} />
      {!reg.busy && (
        <ScanButton
          label={tr('Pindai ulang', 'Scan again')}
          onCode={retry}
          onDenied={fail}
          permissionPrompt={permissionPrompt}
        />
      )}
      <Button tone="ghost" label={tr('Batal', 'Cancel')} onPress={cancel} disabled={reg.busy} />
    </Sheet>
  );
}
