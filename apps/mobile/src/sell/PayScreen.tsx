import { Sheet } from '../ui/overlays';
import { thermal, paper, printLayout } from '../thermal';
import { CheckoutTools } from './CheckoutTools';
import { Transfer } from './Transfer';
import { MerchantQr } from './MerchantQr';
import { useState } from 'react';
import { CreditScreen } from './CreditScreen';
import { Text, Pressable, ScrollView, Share, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { ArrowLeft, Check, MessageCircle, PackagePlus, Plus, Printer } from 'lucide-react-native';
import { Button, Choice, Icon, Message, MoneyBox, Note, T } from '../ui/kit';
import { Keypad } from '../ui/Keypad';
import { useUi } from '../ui/theme';
import { amount, money, short } from '../ui/format';
import type { Register } from '../sales/register';
import type { Sale } from '../sales/sale';
import { quantityLabel } from '../sales/quantity';
import { quickCash } from './cash';

/** Frame "Bayar — Tunai — Ponsel": total, metode, uang diterima, kembalian dan keypad. */
export function PayScreen({
  permissionPrompt,
  reg,
  sale,
  onBack,
}: {
  permissionPrompt: (open: boolean) => void;
  reg: Register;
  sale: Sale;
  onBack: () => void;
}) {
  const { c, tr } = useUi();
  const [kind, method] = useState<'tempo' | 'kasbon' | 'qris' | 'transfer'>();
  if (kind === 'transfer')
    return (
      <Transfer
        reg={reg}
        sale={sale}
        back={() => {
          method(undefined);
        }}
      />
    );
  if (kind === 'qris')
    return (
      <MerchantQr
        reg={reg}
        sale={sale}
        onBack={() => {
          method(undefined);
        }}
      />
    );
  if (kind)
    return (
      <CreditScreen
        reg={reg}
        sale={sale}
        kind={kind}
        onBack={() => {
          method(undefined);
        }}
      />
    );
  const total = Number(sale.totals?.total ?? 0);
  const short_ = sale.change < 0;
  const pill = (label: string, on: boolean) => (
    <View
      key={label}
      accessibilityState={{ selected: on, disabled: !on }}
      style={{
        height: 48,
        paddingHorizontal: 12,
        borderRadius: 999,
        justifyContent: 'center',
        backgroundColor: on ? c['action.primary'] : c['bg.subtle'],
        opacity: on ? 1 : 0.5,
      }}
    >
      <T size={13} weight={600} color={on ? 'text.onPrimary' : 'text.primary'}>
        {label}
      </T>
    </View>
  );
  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 10 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Kembali', 'Back')}
          onPress={onBack}
          hitSlop={12}
        >
          <Icon as={ArrowLeft} size={22} />
        </Pressable>
        <T size={14} weight={600} color="text.secondary" style={{ flex: 1 }}>
          Total
        </T>
        <T size={22} weight={800}>
          {money(total)}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {pill(tr('Tunai', 'Cash'), true)}
        <Choice
          selected={false}
          label="QRIS"
          onPress={() => {
            method('qris');
          }}
        />

        <Choice
          label="Transfer"
          selected={false}
          onPress={() => {
            method('transfer');
          }}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Choice
          label="Kasbon"
          selected={false}
          onPress={() => {
            method('kasbon');
          }}
        />
        <Choice
          label="Tempo"
          selected={false}
          onPress={() => {
            method('tempo');
          }}
        />
      </View>
      <CheckoutTools reg={reg} sale={sale} payment permissionPrompt={permissionPrompt} />
      <MoneyBox label={tr('Uang diterima', 'Cash received')} value={amount(sale.tendered || 0)} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {quickCash(total).map((q) => (
          <Choice
            key={q.label}
            label={q.exact ? tr('Uang pas', 'Exact') : short(q.value)}
            selected={sale.tendered === String(q.value)}
            onPress={() => {
              sale.setTendered(String(q.value));
            }}
          />
        ))}
      </View>
      <View
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: radius.md,
          backgroundColor: c[short_ ? 'status.danger.soft' : 'status.success.soft'],
        }}
      >
        <T
          size={15}
          weight={700}
          color={short_ ? 'status.danger' : 'status.success'}
          style={{ flex: 1 }}
        >
          {short_ ? tr('Kurang', 'Short') : tr('Kembalian', 'Change')}
        </T>
        <T size={30} weight={800} color={short_ ? 'status.danger' : 'status.success'}>
          {money(Math.abs(sale.change))}
        </T>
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
      <View style={{ flex: 1 }} />
      <Keypad value={sale.tendered} onChange={sale.setTendered} max={10} keyHeight={50} />
      <Message text={reg.message} danger />
      <Button
        label={tr('Selesaikan', 'Complete')}
        icon={Check}
        busy={reg.busy}
        disabled={short_ || !sale.tendered}
        onPress={() => {
          sale.pay();
        }}
      />
    </ScrollView>
  );
}

/** Frame "Bayar — Berhasil — Ponsel". */
export function PaidScreen({ reg, sale, onNew }: { reg: Register; sale: Sale; onNew: () => void }) {
  const { c, tr } = useUi();
  const paid = sale.receipt;
  const [preview, setPreview] = useState<58 | 80>();
  const [retry, setRetry] = useState(false);
  const [printing, setPrinting] = useState(false);
  return (
    <View style={{ flex: 1, padding: 16, gap: 14, justifyContent: 'center', alignItems: 'center' }}>
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c['status.success'],
        }}
      >
        <Check size={52} color="#FFFFFF" strokeWidth={2.5} />
      </View>
      <T size={22} weight={800} center>
        {paid?.credit?.kind === 'digital'
          ? tr('Pembayaran dilaporkan', 'Payment reported')
          : paid?.credit
            ? tr('Piutang tercatat', 'Credit sale saved')
            : tr('Pembayaran berhasil', 'Payment successful')}
      </T>
      <T size={13} weight={500} color="text.secondary">
        {paid?.number}
      </T>
      <T size={14} weight={700} color="status.success">
        {paid?.credit?.kind === 'digital'
          ? tr('Menunggu verifikasi', 'Pending verification')
          : paid?.credit
            ? tr('BELUM LUNAS · jatuh tempo ', 'UNPAID · due ') + paid.credit.dueDate
            : tr('Kembalian', 'Change')}
      </T>
      <T size={44} weight={800} color="status.success">
        {money(paid?.credit ? paid.totals.total : (paid?.change ?? 0))}
      </T>
      <Message text={reg.message} />
      <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <Button
            label={retry ? tr('Cetak ulang', 'Retry print') : tr('Cetak', 'Print')}
            icon={Printer}
            tone="secondary"
            height={52}
            size={14}
            disabled={!paid || printing}
            onPress={() => {
              if (!paid) return;
              setPrinting(true);
              void thermal(paid.printout)
                .finally(() => {
                  setPrinting(false);
                })
                .then(() => {
                  setRetry(false);
                  reg.setMessage(tr('Struk terkirim', 'Receipt sent'));
                })
                .catch(() => {
                  setRetry(true);
                  reg.setMessage(
                    tr(
                      'Periksa printer dan izin. Penjualan tersimpan. Coba cetak ulang.',
                      'Check printer and permissions. Sale saved. Retry printing.',
                    ),
                  );
                });
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={tr('Bagikan', 'Share')}
            icon={MessageCircle}
            tone="secondary"
            height={52}
            size={14}
            disabled={!paid}
            onPress={() => {
              if (paid) Share.share({ message: paid.printout }).catch(reg.fail);
            }}
          />
        </View>
      </View>
      <Button
        tone="secondary"
        label={tr('Pratinjau struk', 'Receipt preview')}
        disabled={!paid}
        onPress={() => {
          void paper()
            .then((p) => {
              setPreview(p.width);
            })
            .catch(reg.fail);
        }}
      />
      <Sheet
        open={!!preview}
        onClose={() => {
          setPreview(undefined);
        }}
        title={tr('Pratinjau struk', 'Receipt preview')}
      >
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([58, 80] as const).map((w) => (
            <Choice
              key={w}
              label={String(w) + ' mm'}
              selected={preview === w}
              onPress={() => {
                setPreview(w);
              }}
            />
          ))}
        </View>
        <ScrollView horizontal>
          <Text
            style={{
              fontFamily: 'monospace',
              fontSize: 13,
              color: c['text.primary'],
              paddingVertical: 16,
            }}
          >
            {preview && paid ? printLayout(paid.printout, preview) : ''}
          </Text>
        </ScrollView>
      </Sheet>
      <Button label={tr('Transaksi baru', 'New sale')} icon={Plus} onPress={onNew} />
    </View>
  );
}
