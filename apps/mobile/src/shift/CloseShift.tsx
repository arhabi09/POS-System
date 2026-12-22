import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { Lock, Printer, TriangleAlert } from 'lucide-react-native';
import { Button, Card, Field, KV, Message, Note, T } from '../ui/kit';
import { useUi } from '../ui/theme';
import { money, short } from '../ui/format';
import { localExpected, record, shiftEvent, shiftSales } from '../sales/db';
import type { Register } from '../sales/register';
import type { KitchenView } from '@pos/contracts';
import { request } from '../terminal';
import { countedPayload, countedTotal, type Count } from './logic';
import { Denoms, ShiftBody, ShiftTitle } from './parts';

export function useExpected(reg: Register) {
  const [expected, setExpected] = useState<number>();
  const [sales, setSales] = useState(0);
  const { db, shift } = reg;
  useEffect(() => {
    if (!db || !shift) return;
    void localExpected(db, shift).then(setExpected);
    void shiftSales(db, shift.id).then(setSales);
  }, [db, shift]);
  return { expected, sales };
}

/** Kartu Seharusnya / Dihitung / Selisih. */
export function Variance({
  expected,
  counted,
  big,
}: {
  expected: number | undefined;
  counted: number;
  big?: boolean;
}) {
  const { tr } = useUi();
  const diff = expected === undefined ? undefined : counted - expected;
  return (
    <Card style={{ gap: big ? 10 : 8 }}>
      <KV k={tr('Seharusnya', 'Expected')} v={expected === undefined ? '…' : money(expected)} />
      <KV k={tr('Dihitung', 'Counted')} v={money(counted)} />
      <KV
        k={tr('Selisih', 'Difference')}
        v={diff === undefined ? '…' : (diff > 0 ? '+' : '') + money(diff)}
        color={diff ? 'status.danger' : 'status.success'}
        strong={big}
        top
      />
    </Card>
  );
}

/** Frame "Tutup shift — Ponsel": hitung pecahan, selisih, ringkasan metode bayar. */
export function CloseShift({
  reg,
  cashier,
  onBack,
  onClosed,
}: {
  reg: Register;
  cashier: string;
  onBack: () => void;
  onClosed: () => void;
}) {
  const { c, tr } = useUi();
  const [count, setCount] = useState<Count>({});
  const [reason, setReason] = useState('');
  const { expected, sales } = useExpected(reg);
  const counted = countedTotal(count);
  const shift = reg.shift;
  const report = () =>
    [
      `${tr('Laporan shift', 'Shift report')} · ${cashier}`,
      `${tr('Modal awal', 'Opening cash')}: ${money(shift?.openingCash ?? 0)}`,
      `${tr('Penjualan tunai', 'Cash sales')}: ${money(sales)}`,
      `${tr('Seharusnya', 'Expected')}: ${money(expected ?? 0)}`,
      `${tr('Dihitung', 'Counted')}: ${money(counted)}`,
      `${tr('Selisih', 'Difference')}: ${money(counted - (expected ?? 0))}`,
    ].join('\n');
  const close = () => {
    reg.run(async (d) => {
      if (!shift || expected === undefined) return;
      // Server menahan tutup shift selama tagihan meja terbuka. Beri tahu sebelum shift lokal ditutup.
      const kitchen = reg.token
        ? await request<KitchenView>('identity/cashier/fnb', undefined, reg.token, reg.did).catch(
            () => undefined,
          )
        : undefined;
      if (kitchen?.bills.some((b) => b.shift === shift.id && b.status === 'open'))
        throw new Error(
          tr(
            'Selesaikan tagihan meja sebelum menutup shift.',
            'Settle open table bills before closing the shift.',
          ),
        );
      const opened = await shiftEvent(d, shift.id);
      await record(
        d,
        'shift.closed',
        {
          shift: shift.id,
          counted: countedPayload(count),
          countedTotal: String(counted),
          expected: String(expected),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        },
        shift.businessDate,
        opened ? [opened] : [],
        async (tx) => {
          await tx.runAsync("UPDATE shifts SET status='closed' WHERE id=?", shift.id);
        },
      );
      reg.setShift(null);
      await reg.refreshReceipts(d, null);
      await reg.sync(d).catch(reg.fail);
      onClosed();
    });
  };
  const method = (label: string, value: string, soon?: boolean) => (
    <View
      style={{
        flex: 1,
        padding: 8,
        borderRadius: radius.sm,
        backgroundColor: c['bg.subtle'],
        opacity: soon ? 0.5 : 1,
      }}
    >
      <T size={11} weight={600} color="text.secondary">
        {label}
      </T>
      <T size={14} weight={700}>
        {value}
      </T>
    </View>
  );
  return (
    <ShiftBody
      footer={
        <>
          <Message text={reg.message} danger />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={tr('Cetak', 'Print')}
              icon={Printer}
              tone="secondary"
              size={15}
              grow={false}
              onPress={() => {
                Share.share({ message: report() }).catch(reg.fail);
              }}
            />
            <View style={{ flex: 1 }}>
              <Button
                label={tr('Tutup shift', 'Close shift')}
                icon={Lock}
                busy={reg.busy}
                disabled={expected === undefined}
                onPress={close}
              />
            </View>
          </View>
        </>
      }
    >
      <ShiftTitle title={`${tr('Tutup shift', 'Close shift')} · ${cashier}`} onBack={onBack} />
      {reg.ended && (
        <Note
          icon={TriangleAlert}
          tint="status.warning.soft"
          color="status.warning"
          text={tr(
            'Shift ini sudah ditutup dari dashboard. Hitung kas untuk melanjutkan. Keranjang tetap tersimpan.',
            'This shift was closed from the dashboard. Count the cash to continue. Your cart is kept.',
          )}
        />
      )}
      <Denoms count={count} onChange={setCount} />
      <Variance expected={expected} counted={counted} />
      <Field
        label={tr('Alasan selisih', 'Reason for difference')}
        maxLength={250}
        value={reason}
        onChangeText={setReason}
        placeholder={tr('Opsional, mis. uang receh kurang', 'Optional, e.g. short on coins')}
      />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {method(tr('Tunai', 'Cash'), sales ? short(sales) : 'Rp0')}
        {method('QRIS', '—', true)}
        {method(tr('Lainnya', 'Other'), '—', true)}
      </View>
    </ShiftBody>
  );
}
