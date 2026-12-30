import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { incrementQuantity, subtractQuantity } from '@pos/business-logic';
import { radius } from '@pos/design-tokens';
import { Minus, PackagePlus, Percent, Plus, Trash2, Wallet, X } from 'lucide-react-native';
import { Button, Field, Icon, KV, Message, Note, T } from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { useUi } from '../ui/theme';
import { digits, money } from '../ui/format';
import type { Register } from '../sales/register';
import type { Sale } from '../sales/sale';
import { quantityLabel } from '../sales/quantity';
import { QuantityForm } from './QuantityForm';

type Edit =
  | { kind: 'line'; id: string }
  | { kind: 'quantity'; id: string }
  | { kind: 'order' }
  | { kind: 'park' }
  | { kind: 'void' };

/** Frame "Jual — Sheet keranjang — Ponsel". */
export function CartSheet({
  blocked,
  open,
  reg,
  sale,
  onClose,
  onPay,
}: {
  blocked: boolean;
  open: boolean;
  reg: Register;
  sale: Sale;
  onClose: () => void;
  onPay: () => void;
}) {
  const { c, tr } = useUi();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [text, setText] = useState('');
  const [price, setPrice] = useState('');
  const { cart, totals } = sale;
  const max = reg.settings?.maxDiscount ?? '0';
  const close = () => {
    setEdit(null);
    onClose();
  };
  const begin = (next: Edit, value = '') => {
    setText(value);
    setPrice('');
    setEdit(next);
  };
  const extra = totals ? Number(totals.total) - Number(totals.subtotal) : 0;
  const segment = (label: string, on: boolean) => (
    <View
      key={label}
      style={{
        flex: 1,
        height: 40,
        borderRadius: radius.sm,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? c['bg.surface'] : 'transparent',
      }}
    >
      <T size={13} weight={on ? 700 : 500} color={on ? 'text.primary' : 'text.secondary'}>
        {label}
      </T>
    </View>
  );
  const act = (label: string, onPress?: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flex: 1,
        height: 44,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c['border.strong'],
        alignItems: 'center',
        justifyContent: 'center',
        opacity: onPress ? 1 : 0.45,
      }}
    >
      <T size={13} weight={600}>
        {label}
      </T>
    </Pressable>
  );
  const line =
    edit?.kind === 'line' || edit?.kind === 'quantity'
      ? cart.lines.find((l) => l.id === edit.id)
      : undefined;
  let form: React.ReactNode = null;
  if (edit?.kind === 'quantity' && line)
    form = (
      <QuantityForm
        name={line.name}
        unit={line.unitCode}
        fractional={line.fractional ?? false}
        discounted={Number(line.discount.value) > 0}
        initial={quantityLabel(line.quantity, 6)}
        priceOf={sale.linePrice(line)}
        busy={reg.busy}
        onSubmit={(quantity) => {
          sale.setQuantity(line.id, quantity);
          setEdit(null);
        }}
      />
    );
  else if (edit?.kind === 'line' && line)
    form = (
      <>
        <T size={16} weight={700}>
          {line.name}
        </T>
        <Field
          label={`${tr('Diskon baris (%)', 'Line discount (%)')} · maks ${max}%`}
          keyboardType="decimal-pad"
          value={text}
          onChangeText={setText}
        />
        <Button
          label={tr('Terapkan diskon', 'Apply discount')}
          tone="secondary"
          height={48}
          onPress={() => {
            const value = text.replace(',', '.') || '0';
            if (Number.isNaN(Number(value)) || Number(value) < 0 || Number(value) > Number(max)) {
              reg.setMessage(tr('Diskon melebihi batas kasir.', 'Discount above cashier limit.'));
              return;
            }
            sale.dispatch({
              type: 'discount',
              id: line.id,
              discount: { kind: 'percent', value },
              max,
            });
            setEdit(null);
          }}
        />
        <Field
          label={tr('Harga baru (butuh persetujuan)', 'New price (needs approval)')}
          keyboardType="number-pad"
          value={price}
          onChangeText={(v) => {
            setPrice(digits(v));
          }}
        />
        <Button
          label={tr('Minta ubah harga', 'Request price change')}
          tone="secondary"
          height={48}
          disabled={!price}
          onPress={() => {
            sale.overridePrice(line.id, line.name, price);
            setEdit(null);
          }}
        />
        <Button
          label={tr('Hapus dari keranjang', 'Remove from cart')}
          icon={Trash2}
          tone="ghost"
          height={44}
          onPress={() => {
            sale.dispatch({ type: 'remove', id: line.id });
            setEdit(null);
          }}
        />
      </>
    );
  else if (edit?.kind === 'order')
    form = (
      <>
        <Field
          label={`${tr('Diskon transaksi (%)', 'Order discount (%)')} · maks ${max}%`}
          keyboardType="decimal-pad"
          value={text}
          onChangeText={setText}
        />
        <Button
          label={tr('Terapkan diskon', 'Apply discount')}
          height={48}
          onPress={() => {
            const value = text.replace(',', '.') || '0';
            if (Number.isNaN(Number(value)) || Number(value) < 0 || Number(value) > Number(max)) {
              reg.setMessage(tr('Diskon melebihi batas kasir.', 'Discount above cashier limit.'));
              return;
            }
            sale.dispatch({ type: 'orderDiscount', discount: { kind: 'percent', value }, max });
            setEdit(null);
          }}
        />
      </>
    );
  else if (edit?.kind === 'park')
    form = (
      <>
        <Field
          label={tr('Nama pelanggan (opsional)', 'Customer name (optional)')}
          maxLength={40}
          value={text}
          onChangeText={setText}
        />
        <Button
          label={tr('Parkir keranjang', 'Park cart')}
          height={48}
          onPress={() => {
            sale.park(text);
            close();
          }}
        />
      </>
    );
  else if (edit?.kind === 'void')
    form = (
      <>
        <Note
          icon={Trash2}
          tint="status.danger.soft"
          color="status.danger"
          text={tr(
            'Keranjang dibatalkan dan dicatat untuk audit. Butuh PIN supervisor.',
            'The cart is voided and logged for audit. Supervisor PIN required.',
          )}
        />
        <Field
          label={tr('Alasan batal', 'Void reason')}
          maxLength={250}
          value={text}
          onChangeText={setText}
        />
        <Button
          label={tr('Batalkan keranjang', 'Void cart')}
          tone="danger"
          height={48}
          disabled={!text.trim()}
          onPress={() => {
            sale.voidCart(text.trim(), close);
            setEdit(null);
          }}
        />
      </>
    );
  if (form)
    form = (
      <>
        {form}
        <Message text={reg.message} danger />
      </>
    );
  return (
    <Sheet
      open={open}
      onClose={
        edit
          ? () => {
              setEdit(null);
            }
          : close
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T size={18} weight={700}>
            {tr('Keranjang', 'Cart')}
          </T>
          <T size={12} weight={500} color="text.secondary">
            {cart.lines.length} item
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Batalkan keranjang', 'Void cart')}
          disabled={!cart.lines.length}
          onPress={() => {
            begin({ kind: 'void' });
          }}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Icon as={Trash2} size={20} color="status.danger" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Tutup', 'Close')}
          onPress={close}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Icon as={X} size={22} color="text.secondary" />
        </Pressable>
      </View>
      {form ?? (
        <>
          <View
            accessibilityState={{ disabled: true }}
            accessibilityLabel={tr('Jenis pesanan, segera hadir', 'Order type, coming soon')}
            style={{
              flexDirection: 'row',
              gap: 3,
              padding: 3,
              borderRadius: radius.md,
              backgroundColor: c['bg.subtle'],
              opacity: 0.5,
            }}
          >
            {segment(tr('Langsung', 'Walk-in'), true)}
            {segment(tr('Bungkus', 'Takeaway'), false)}
            {segment('Ojol', false)}
          </View>
          <View
            style={{
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: c['border.default'],
              overflow: 'hidden',
            }}
          >
            {cart.lines.map((l, i) => {
              const t = totals?.lines[i];
              const discounted = Number(l.discount.value) > 0;
              return (
                <View
                  key={l.id}
                  style={{
                    gap: 6,
                    paddingVertical: 12,
                    paddingHorizontal: 14,
                    ...(i ? { borderTopWidth: 1, borderTopColor: c['border.default'] } : {}),
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint={tr(
                      'Ubah diskon, harga atau hapus',
                      'Edit discount, price or remove',
                    )}
                    onPress={() => {
                      begin({ kind: 'line', id: l.id }, discounted ? l.discount.value : '');
                    }}
                    style={{ flexDirection: 'row', gap: 8 }}
                  >
                    <T size={15} weight={600} style={{ flex: 1 }}>
                      {l.name}
                    </T>
                    <T size={15} weight={700}>
                      {money(t?.total ?? 0)}
                    </T>
                  </Pressable>
                  <T size={12} weight={500} color="text.secondary">
                    {money(l.price)} / {l.unitCode}
                    {l.override ? ` · ${tr('harga disetujui', 'approved price')}` : ''}
                  </T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        begin({ kind: 'line', id: l.id }, discounted ? l.discount.value : '');
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingVertical: 3,
                        paddingHorizontal: 8,
                        borderRadius: 999,
                        ...(discounted
                          ? { backgroundColor: c['accent.soft'] }
                          : { borderWidth: 1, borderColor: c['border.strong'] }),
                      }}
                    >
                      {discounted && <Icon as={Percent} size={12} color="accent" />}
                      <T
                        size={11}
                        weight={discounted ? 700 : 600}
                        color={discounted ? 'accent' : 'text.secondary'}
                      >
                        {discounted
                          ? `${tr('Diskon', 'Discount')} ${l.discount.value}%`
                          : tr('+ Diskon', '+ Discount')}
                      </T>
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: c['border.strong'],
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${tr('Kurangi', 'Decrease')} ${l.name}`}
                        disabled={reg.busy}
                        onPress={() => {
                          const next = subtractQuantity(l.quantity, '1');
                          if (Number(next) <= 0) sale.dispatch({ type: 'remove', id: l.id });
                          else sale.setQuantity(l.id, next);
                        }}
                        style={{
                          width: 48,
                          height: 48,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon as={Minus} size={18} color="action.primary" />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${tr('Ubah jumlah', 'Edit quantity')} ${l.name}`}
                        disabled={reg.busy}
                        onPress={() => {
                          begin({ kind: 'quantity', id: l.id });
                        }}
                        style={{ minWidth: 48, height: 48, justifyContent: 'center' }}
                      >
                        <T size={16} weight={700} style={{ textAlign: 'center' }}>
                          {quantityLabel(l.quantity)}
                        </T>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${tr('Tambah', 'Increase')} ${l.name}`}
                        disabled={reg.busy}
                        onPress={() => {
                          sale.setQuantity(l.id, incrementQuantity(l.quantity));
                        }}
                        style={{
                          width: 48,
                          height: 48,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon as={Plus} size={18} color="action.primary" />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
          {sale.shortage && (
            <View style={{ gap: 8 }}>
              <Note
                icon={PackagePlus}
                tint="status.warning.soft"
                color="status.warning"
                text={`${sale.shortage.name}: ${tr('stok Toko kurang', 'store stock short by')} ${quantityLabel(sale.shortage.quantity)}`}
              />
              <Button
                label={tr('Minta dari Gudang', 'Request from warehouse')}
                tone="secondary"
                height={44}
                size={14}
                busy={reg.busy}
                onPress={sale.requestShortage}
              />
            </View>
          )}
          {totals && (
            <View style={{ gap: 4 }}>
              <KV k="Subtotal" v={money(totals.subtotal)} />
              <KV
                k={tr('Diskon · layanan · pajak', 'Discount · service · tax')}
                v={(extra >= 0 ? '+' : '') + money(extra)}
              />
              <KV k="Total" v={money(totals.total)} strong top />
            </View>
          )}
          <Message
            text={
              sale.invalid ||
              reg.message ||
              (blocked
                ? tr(
                    'Tidak ada internet. Sambungkan untuk berjualan.',
                    'Connect to the internet to sell.',
                  )
                : '')
            }
            danger
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {act(tr('Parkir', 'Park'), () => {
              begin({ kind: 'park' });
            })}
            {act(tr('Diskon', 'Discount'), () => {
              begin(
                { kind: 'order' },
                cart.discount.kind === 'percent' && cart.discount.value !== '0'
                  ? cart.discount.value
                  : '',
              );
            })}
            {act(tr('Catatan', 'Note'))}
          </View>
          <Button
            label={`${tr('Bayar', 'Pay')} ${money(totals?.total ?? 0)}`}
            icon={Wallet}
            height={60}
            size={17}
            disabled={blocked || !totals || !!sale.invalid}
            onPress={onPay}
          />
        </>
      )}
    </Sheet>
  );
}
