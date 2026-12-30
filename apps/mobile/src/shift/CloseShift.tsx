import { useState } from 'react';
import { Share, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { ArrowRight, Lock, Printer, RotateCcw, TriangleAlert, WifiOff } from 'lucide-react-native';
import { Button, Card, Field, KV, Message, Note, T } from '../ui/kit';
import { useUi } from '../ui/theme';
import { money, short } from '../ui/format';
import { request } from '../terminal';
import { outboxCounts, record, shiftEvent, setMeta } from '../sales/db';
import type { Register } from '../sales/register';
import { countedPayload } from './logic';
import { Denoms, ShiftBody, ShiftTitle } from './parts';
import { useCount } from './useCount';

/** Kartu Seharusnya / Dihitung / Selisih. */
export function Variance({
  expected,
  counted,
  big,
}: {
  expected: number;
  counted: number;
  big?: boolean;
}) {
  const { tr } = useUi();
  const diff = counted - expected;
  return (
    <Card style={{ gap: big ? 10 : 8 }}>
      <KV k={tr('Seharusnya', 'Expected')} v={money(expected)} />
      <KV k={tr('Dihitung', 'Counted')} v={money(counted)} />
      <KV
        k={tr('Selisih', 'Difference')}
        v={(diff > 0 ? '+' : '') + money(diff)}
        color={diff ? 'status.danger' : 'status.success'}
        strong={big}
        top
      />
    </Card>
  );
}

/** Langkah hitung: hanya total yang dihitung, tanpa kas seharusnya. */
export function BlindTotal({ counted }: { counted: number }) {
  const { tr } = useUi();
  return (
    <Card>
      <KV k={tr('Total dihitung', 'Total counted')} v={money(counted)} strong />
      <T size={13} color="text.secondary">
        {tr(
          'Kas seharusnya tampil setelah hitungan disimpan.',
          'Expected cash appears after you save the count.',
        )}
      </T>
    </Card>
  );
}

/** Rekap berasal dari perangkat ini saja karena server tidak terjangkau. */
export function OfflineNote() {
  const { tr } = useUi();
  return (
    <Note
      icon={WifiOff}
      tint="status.warning.soft"
      color="status.warning"
      text={tr(
        'Offline: angka dari perangkat ini. Server memeriksa lagi saat terhubung.',
        'Offline: figures from this device. The server checks again once connected.',
      )}
    />
  );
}

export function Recount({ onPress, busy }: { onPress: () => void; busy: boolean }) {
  const { tr } = useUi();
  return (
    <Button
      label={tr('Hitung ulang', 'Count again')}
      icon={RotateCcw}
      tone="ghost"
      size={15}
      height={44}
      disabled={busy}
      onPress={onPress}
    />
  );
}

/**
 * Frame "Tutup shift — Ponsel". Pecahan dihitung dulu tanpa kas seharusnya, lalu selisih dan
 * ringkasan metode bayar tampil seperti di frame.
 */
export function CloseShift({
  reg,
  cashier,
  onBack,
  onClosed,
  solo,
}: {
  reg: Register;
  cashier: string;
  onBack: () => void;
  onClosed: () => void;
  solo?: boolean;
}) {
  const { c, tr } = useUi();
  const [reason, setReason] = useState('');
  const { count, setCount, counted, recap, offline, submit, again, reasonFor } = useCount(reg);
  const shift = reg.shift;
  const report = (r: NonNullable<typeof recap>) => {
    const row = (label: string, n: { count: number; total: number }) =>
      `${label}: ${money(n.total)} (${String(n.count)})`;
    return [
      `${tr('Laporan shift', 'Shift report')} · ${cashier}`,
      `${tr('Modal awal', 'Opening cash')}: ${money(shift?.openingCash ?? 0)}`,
      row(tr('Tunai', 'Cash'), r.cash),
      row('QRIS', r.qris),
      row(tr('Lainnya', 'Other'), r.other),
      row(tr('Kasbon & tempo', 'Credit sales'), r.credit),
      `${tr('Kas masuk', 'Cash in')}: ${money(r.moved.in)}`,
      `${tr('Kas keluar', 'Cash out')}: ${money(r.moved.out)}`,
      row('Void', r.voids),
      row('Refund', r.refunds),
      `${tr('Seharusnya', 'Expected')}: ${money(r.expected)}`,
      `${tr('Dihitung', 'Counted')}: ${money(counted)}`,
      `${tr('Selisih', 'Difference')}: ${money(counted - r.expected)}`,
    ].join('\n');
  };
  const close = () => {
    reg.run(async (d) => {
      if (!shift || !recap) return;
      const note = reasonFor(reason);
      const opened = await shiftEvent(d, shift.id);
      await record(
        d,
        'shift.closed',
        {
          shift: shift.id,
          counted: countedPayload(count),
          countedTotal: String(counted),
          expected: String(Math.max(0, recap.expected)),
          ...(note ? { reason: note } : {}),
        },
        shift.businessDate,
        opened ? [opened] : [],
        async (tx) => {
          await setMeta(tx, 'lastPhysical', String(counted));
          await tx.runAsync("UPDATE shifts SET status='closed' WHERE id=?", shift.id);
        },
      );
      reg.setShift(null);
      await reg.refreshReceipts(d, null);
      await reg.sync(d).catch(reg.fail);
      onClosed();
    });
  };
  const cell = (label: string, value: number) => (
    <View
      key={label}
      style={{
        flex: 1,
        padding: 8,
        borderRadius: radius.sm,
        backgroundColor: c['bg.subtle'],
      }}
    >
      <T size={11} weight={600} color="text.secondary">
        {label}
      </T>
      <T size={14} weight={700}>
        {value ? short(value) : 'Rp0'}
      </T>
    </View>
  );
  const times = (label: string, n: number) => (n ? `${label} · ${String(n)}×` : label);
  return (
    <ShiftBody
      footer={
        <>
          <Message text={reg.message} danger />
          {solo && !reg.ended && !recap && (
            <Button
              tone="ghost"
              label={tr('Tutup tanpa hitung · Belum dihitung', 'Close without counting')}
              disabled={reg.busy || !reg.token}
              onPress={() => {
                reg.run(async (d) => {
                  if (!shift || !reg.token) return;
                  await reg.sync(d);
                  const counts = await outboxCounts(d);
                  if (counts.pending || counts.failed)
                    throw Error(tr('Sinkronkan transaksi dulu.', 'Sync transactions first.'));
                  await request('mobile/close-day', { shift: shift.id }, reg.token, reg.did);
                  await d.runAsync("UPDATE shifts SET status='closed' WHERE id=?", shift.id);
                  reg.setShift(null);
                  await reg.refreshReceipts(d, null);
                  onClosed();
                });
              }}
            />
          )}
          {recap ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                label={tr('Cetak', 'Print')}
                icon={Printer}
                tone="secondary"
                size={15}
                grow={false}
                onPress={() => {
                  Share.share({ message: report(recap) }).catch(reg.fail);
                }}
              />
              <View style={{ flex: 1 }}>
                <Button
                  label={solo ? tr('Tutup hari', 'Close day') : tr('Tutup shift', 'Close shift')}
                  icon={Lock}
                  busy={reg.busy}
                  onPress={close}
                />
              </View>
            </View>
          ) : (
            <Button
              label={tr('Simpan hitungan', 'Save count')}
              icon={ArrowRight}
              busy={reg.busy}
              onPress={() => {
                submit(true);
              }}
            />
          )}
        </>
      }
    >
      <ShiftTitle
        title={`${solo ? tr('Tutup hari', 'Close day') : tr('Tutup shift', 'Close shift')} · ${cashier}`}
        onBack={onBack}
      />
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
      <Denoms count={count} saved={!!recap} onChange={recap || reg.busy ? undefined : setCount} />
      {recap ? (
        <>
          <Recount onPress={again} busy={reg.busy} />
          <Variance expected={recap.expected} counted={counted} />
          {offline && <OfflineNote />}
          <Field
            label={tr('Alasan selisih', 'Reason for difference')}
            maxLength={180}
            value={reason}
            onChangeText={setReason}
            placeholder={tr('Opsional, mis. uang receh kurang', 'Optional, e.g. short on coins')}
          />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {cell(tr('Tunai', 'Cash'), recap.cash.total)}
            {cell('QRIS', recap.qris.total)}
            {cell(tr('Lainnya', 'Other'), recap.other.total)}
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {cell(times('Void', recap.voids.count), recap.voids.total)}
            {cell(times('Refund', recap.refunds.count), recap.refunds.total)}
            {recap.credit.count > 0 &&
              cell(times(tr('Kasbon', 'Credit'), recap.credit.count), recap.credit.total)}
          </View>
        </>
      ) : (
        <BlindTotal counted={counted} />
      )}
    </ShiftBody>
  );
}
