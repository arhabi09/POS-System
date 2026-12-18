import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Camera, Check, ChevronDown } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import { Button, Field, Icon, Message, MoneyBox, T } from '../ui/kit';
import { Keypad } from '../ui/Keypad';
import { OptionList, Sheet } from '../ui/overlays';
import { useUi } from '../ui/theme';
import { amount } from '../ui/format';
import { record, shiftEvent } from '../sales/db';
import { uuidv7 } from '../sales/uuid';
import type { Register } from '../sales/register';
import { ShiftBody, ShiftTitle } from './parts';

/** Frame "Kas masuk & keluar — Ponsel". */
export function CashMove({ reg, onBack }: { reg: Register; onBack: () => void }) {
  const { c, tr } = useUi();
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [picking, setPicking] = useState(false);
  const [saved, setSaved] = useState('');
  const shift = reg.shift;
  const presets =
    direction === 'out'
      ? [
          tr('Beli bahan mendadak', 'Urgent supplies'),
          tr('Bayar parkir / ongkir', 'Parking / delivery fee'),
          tr('Setor ke pemilik', 'Deposit to owner'),
        ]
      : [tr('Tambah uang kecil', 'Add small change'), tr('Setoran pemilik', 'Owner top-up')];
  const save = () => {
    reg.run(async (d) => {
      if (!shift) return;
      if (!value || !reason.trim())
        throw new Error(tr('Isi jumlah dan alasan.', 'Enter amount and reason.'));
      const id = uuidv7();
      const opened = await shiftEvent(d, shift.id);
      await record(
        d,
        'cash.moved',
        { id, shift: shift.id, direction, amount: value, reason: reason.trim() },
        shift.businessDate,
        opened ? [opened] : [],
        async (tx) => {
          await tx.runAsync(
            'INSERT INTO cash_movements(id,shift,direction,amount,reason,created) VALUES(?,?,?,?,?,?)',
            id,
            shift.id,
            direction,
            value,
            reason.trim(),
            new Date().toISOString(),
          );
        },
      );
      setValue('');
      setReason('');
      setSaved(tr('Tersimpan.', 'Saved.'));
      await reg.sync(d).catch(reg.fail);
    });
  };
  const tab = (key: 'out' | 'in', label: string) => {
    const on = direction === key;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          setDirection(key);
          setSaved('');
        }}
        style={{
          flex: 1,
          height: 44,
          borderRadius: radius.sm,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: on ? c['bg.surface'] : 'transparent',
        }}
      >
        <T size={15} weight={700} color={on ? 'text.primary' : 'text.secondary'}>
          {label}
        </T>
      </Pressable>
    );
  };
  return (
    <ShiftBody
      footer={
        <>
          <Keypad value={value} onChange={setValue} max={9} keyHeight={52} />
          <Message text={reg.message} danger />
          <Message text={saved} />
          <Button
            label={
              direction === 'out'
                ? tr('Simpan kas keluar', 'Save cash out')
                : tr('Simpan kas masuk', 'Save cash in')
            }
            icon={Check}
            busy={reg.busy}
            onPress={save}
          />
        </>
      }
    >
      <ShiftTitle title={tr('Kas masuk / keluar', 'Cash in / out')} onBack={onBack} />
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          gap: 4,
          padding: 4,
          borderRadius: radius.md,
          backgroundColor: c['bg.subtle'],
        }}
      >
        {tab('out', tr('Kas keluar', 'Cash out'))}
        {tab('in', tr('Kas masuk', 'Cash in'))}
      </View>
      <MoneyBox label={tr('Jumlah', 'Amount')} value={amount(value || 0)} />
      <Field
        label={tr('Alasan', 'Reason')}
        value={reason}
        maxLength={250}
        onChangeText={setReason}
        trail={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('Pilih alasan', 'Pick a reason')}
            onPress={() => {
              setPicking(true);
            }}
            hitSlop={12}
          >
            <Icon as={ChevronDown} size={16} color="text.muted" />
          </Pressable>
        }
      />
      <View
        accessibilityState={{ disabled: true }}
        style={{
          flexDirection: 'row',
          gap: 10,
          padding: 10,
          alignItems: 'center',
          borderRadius: radius.md,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: c['border.strong'],
          opacity: 0.5,
        }}
      >
        <Icon as={Camera} size={20} color="action.primary" />
        <T size={14} weight={600} color="action.primary" style={{ flex: 1 }}>
          {tr('Foto nota (opsional)', 'Receipt photo (optional)')}
        </T>
        <T size={11} weight={600} color="text.muted">
          {tr('segera hadir', 'coming soon')}
        </T>
      </View>
      <Sheet
        open={picking}
        onClose={() => {
          setPicking(false);
        }}
        title={tr('Alasan', 'Reason')}
      >
        <OptionList
          options={presets.map((p) => ({ id: p, label: p }))}
          value={reason}
          onSelect={(id) => {
            setReason(id);
            setPicking(false);
          }}
        />
      </Sheet>
    </ShiftBody>
  );
}
