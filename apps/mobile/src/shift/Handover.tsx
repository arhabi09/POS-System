import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react-native';
import { Avatar, Button, Field, Icon, Message, Note, T } from '../ui/kit';
import { font, useUi } from '../ui/theme';
import { money } from '../ui/format';
import { record, shiftEvent } from '../sales/db';
import type { Register } from '../sales/register';
import { countedPayload, needsApproval } from './logic';
import { Denoms, ShiftBody, ShiftTitle } from './parts';
import { BlindTotal, OfflineNote, Recount, Variance } from './CloseShift';
import { useCount } from './useCount';

/** Frame "Serah terima shift — Ponsel": hitung laci, kasir pengganti, persetujuan bila selisih. */
export function Handover({
  reg,
  cashier,
  onBack,
  onDone,
}: {
  reg: Register;
  cashier: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const { c, tr } = useUi();
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const { count, setCount, counted, recap, offline, submit, again, reasonFor } = useCount(reg);
  const expected = recap?.expected;
  const shift = reg.shift;
  const tolerance = reg.settings?.tolerance ?? '0';
  const over = expected !== undefined && needsApproval(counted, expected, tolerance);
  const code = to.trim().toUpperCase();
  const send = (approval?: string) => {
    reg.run(async (d) => {
      if (!shift || expected === undefined) return;
      const note = reasonFor(reason);
      const opened = await shiftEvent(d, shift.id);
      await record(
        d,
        'shift.handover',
        {
          shift: shift.id,
          to: code,
          counted: countedPayload(count),
          countedTotal: String(counted),
          expected: String(Math.max(0, expected)),
          ...(approval ? { approval } : {}),
          ...(note ? { reason: note } : {}),
        },
        shift.businessDate,
        opened ? [opened] : [],
        async (tx) => {
          // Kasir berikutnya memulai hitungannya sendiri.
          await tx.runAsync('DELETE FROM meta WHERE k=?', 'count.' + shift.id);
        },
      );
      await reg.sync(d).catch(reg.fail);
      // Kasir berikutnya masuk dengan PIN-nya sendiri.
      onDone();
    });
  };
  const handover = () => {
    if (!code) {
      reg.setMessage(tr('Isi kode kasir pengganti.', 'Enter the next cashier code.'));
      return;
    }
    if (expected === undefined) {
      submit(false);
      return;
    }
    if (over)
      reg.approve({
        action: 'handover',
        reference: shift?.id ?? '',
        amount: String(Math.abs(counted - expected)),
        title: `${tr('Selisih', 'Difference')} ${money(counted - expected)}`,
        done: send,
      });
    else send();
  };
  const person = (role: string, child: React.ReactNode) => (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 10,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c['border.default'],
        backgroundColor: c['bg.surface'],
      }}
    >
      {child}
      <View style={{ flex: 1 }}>
        <T size={11} weight={700} color="text.muted">
          {role}
        </T>
        {role === tr('Keluar', 'Out') ? (
          <T size={15} weight={700} lines={1}>
            {cashier}
          </T>
        ) : (
          <TextInput
            accessibilityLabel={tr('Kode kasir pengganti', 'Next cashier code')}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={32}
            value={to}
            onChangeText={setTo}
            placeholder={tr('Kode kasir', 'Cashier code')}
            placeholderTextColor={c['text.muted']}
            style={{ padding: 0, fontFamily: font[700], fontSize: 15, color: c['text.primary'] }}
          />
        )}
      </View>
    </View>
  );
  return (
    <ShiftBody
      footer={
        <>
          <Message text={reg.message} danger />
          <Button
            label={
              !recap
                ? tr('Simpan hitungan', 'Save count')
                : over
                  ? tr('Minta persetujuan', 'Request approval')
                  : tr('Serah terima', 'Hand over')
            }
            icon={over ? ShieldCheck : recap ? Check : ArrowRight}
            busy={reg.busy}
            onPress={handover}
          />
        </>
      }
    >
      <ShiftTitle title={tr('Serah terima shift', 'Shift handover')} onBack={onBack} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {person(tr('Keluar', 'Out'), <Avatar name={cashier} />)}
        <Icon as={ArrowRight} size={20} color="action.primary" />
        {person(tr('Masuk', 'In'), <Avatar name={code || '?'} />)}
      </View>
      <Denoms count={count} saved={!!recap} onChange={recap || reg.busy ? undefined : setCount} />
      {recap ? (
        <>
          <Recount onPress={again} busy={reg.busy} />
          <Variance expected={recap.expected} counted={counted} big />
          {offline && <OfflineNote />}
        </>
      ) : (
        <BlindTotal counted={counted} />
      )}
      {over && (
        <Note
          icon={ShieldCheck}
          tint="status.warning.soft"
          color="status.warning"
          text={tr(
            `Di atas toleransi ${money(tolerance)} — butuh PIN supervisor.`,
            `Above the ${money(tolerance)} tolerance — supervisor PIN required.`,
          )}
        />
      )}
      {recap && (
        <Field
          label={tr('Alasan selisih', 'Reason for difference')}
          maxLength={180}
          value={reason}
          onChangeText={setReason}
          placeholder={tr('Opsional, mis. uang receh kurang', 'Optional, e.g. short on coins')}
        />
      )}
    </ShiftBody>
  );
}
