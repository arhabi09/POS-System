import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronRight, LogOut, Play } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import { Button, Choice, Icon, Message, MoneyBox, T } from '../ui/kit';
import { Keypad } from '../ui/Keypad';
import { useUi } from '../ui/theme';
import { amount, stamp } from '../ui/format';
import { meta, openShiftLocal, setMeta } from '../sales/db';
import { jakartaDate, type Register } from '../sales/register';
import { countedTotal, type Count } from './logic';
import { Denoms, ShiftBody, ShiftTitle } from './parts';

/** Frame "Buka shift — Ponsel": modal awal laci lewat keypad, pilihan cepat atau hitung pecahan. */
export function OpenShift({
  reg,
  cashier,
  onLock,
}: {
  reg: Register;
  cashier: string;
  onLock: () => void;
}) {
  const { c, tr, locale } = useUi();
  const [value, setValue] = useState('');
  const [yesterday, setYesterday] = useState<string>();
  const [counting, setCounting] = useState(false);
  const [count, setCount] = useState<Count>({});
  useEffect(() => {
    if (reg.db) void meta(reg.db, 'lastOpening').then(setYesterday);
  }, [reg.db]);
  const quick: { label: string; value: string | undefined }[] = [
    { label: '300rb', value: '300000' },
    { label: '500rb', value: '500000' },
    { label: tr('Kemarin', 'Yesterday'), value: yesterday },
  ];
  const start = () => {
    reg.run(async (d) => {
      const s = await openShiftLocal(d, jakartaDate(), value || '0');
      await setMeta(d, 'lastOpening', value || '0');
      reg.setShift(s);
      await reg.refreshReceipts(d, s);
      await reg.sync(d).catch(reg.fail);
    });
  };
  return (
    <ShiftBody
      footer={
        <>
          {!counting && <Keypad value={value} onChange={setValue} max={9} />}
          <Message text={reg.message} danger />
          <Button
            label={tr('Mulai shift', 'Start shift')}
            icon={Play}
            busy={reg.busy}
            onPress={start}
          />
          <Button
            label={tr('Keluar (ganti kasir)', 'Sign out (switch cashier)')}
            icon={LogOut}
            tone="ghost"
            height={40}
            size={14}
            onPress={onLock}
          />
        </>
      }
    >
      <ShiftTitle
        title={`${tr('Buka shift', 'Open shift')} · ${cashier}`}
        sub={stamp(new Date(), locale)}
      />
      <MoneyBox
        label={tr('Modal awal di laci', 'Opening cash in drawer')}
        value={amount(value || 0)}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {quick.map((q) => (
          <Choice
            key={q.label}
            label={q.label}
            disabled={!q.value}
            selected={!!q.value && q.value === value}
            onPress={() => {
              setValue(q.value ?? '');
              setCounting(false);
            }}
          />
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: counting }}
        onPress={() => {
          setCounting(!counting);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c['border.default'],
          backgroundColor: c['bg.surface'],
        }}
      >
        <T size={14} weight={600} style={{ flex: 1 }}>
          {tr('Hitung pecahan (opsional)', 'Count denominations (optional)')}
        </T>
        <Icon as={counting ? ChevronDown : ChevronRight} size={18} color="text.muted" />
      </Pressable>
      {counting && (
        <Denoms
          count={count}
          onChange={(next) => {
            setCount(next);
            setValue(String(countedTotal(next) || ''));
          }}
        />
      )}
    </ShiftBody>
  );
}
