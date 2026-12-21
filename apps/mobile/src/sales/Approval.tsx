import { useState } from 'react';
import { View } from 'react-native';
import type { approvalActions } from '@pos/contracts';
import { Card, Field, KV, Message, T } from '../ui/kit';
import { Keypad, PinDots } from '../ui/Keypad';
import { useUi } from '../ui/theme';
import { money } from '../ui/format';
import { Denied, request } from '../terminal';

export type ApprovalAsk = {
  action: (typeof approvalActions)[number] | 'credit';
  reference: string;
  amount: string;
  title: string;
  done: (approval: string) => void;
};

/**
 * Isi sheet "Jual — Persetujuan supervisor — Ponsel": ringkasan permintaan, kode supervisor,
 * titik PIN dan keypad. PIN dikirim otomatis setelah enam digit; "Tolak" menutup permintaan.
 */
export function Approval({
  ask,
  token,
  device,
  requester,
  onCancel,
}: {
  ask: ApprovalAsk;
  token: string;
  device: string;
  requester: string;
  onCancel: () => void;
}) {
  const { tr } = useUi();
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const labels: Record<ApprovalAsk['action'], string> = {
    void: tr('batal keranjang', 'void cart'),
    refund: 'refund',
    price: tr('ubah harga', 'price change'),
    handover: tr('selisih serah terima', 'handover difference'),
    credit: tr('kasbon melebihi limit', 'credit limit exceeded'),
    stock: tr('jual melebihi stok', 'sell beyond stock'),
  };
  const submit = (value: string) => {
    if (!code.trim()) {
      setPin('');
      setMessage(tr('Isi kode supervisor dulu.', 'Enter the supervisor code first.'));
      return;
    }
    setBusy(true);
    setMessage('');
    request<{ approval: string }>(
      'identity/cashier/approve',
      {
        code: code.trim().toUpperCase(),
        pin: value,
        action: ask.action,
        reference: ask.reference,
        amount: ask.amount,
      },
      token,
      device,
    )
      .then((r) => {
        ask.done(r.approval);
      })
      .catch((err: unknown) => {
        setPin('');
        setMessage(
          err instanceof Denied
            ? err.message
            : tr('Persetujuan memerlukan koneksi.', 'Approval needs a connection.'),
        );
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <View style={{ gap: 12 }}>
      <T size={12} weight={500} color="text.secondary">
        {ask.title}
      </T>
      <Card tint="status.warning.soft" style={{ padding: 12, gap: 6 }}>
        <KV k={tr('Diminta', 'Requested')} v={`${requester} · ${labels[ask.action]}`} />
        <KV k={tr('Nilai', 'Amount')} v={money(ask.amount)} />
      </Card>
      <Field
        label={tr('Kode supervisor', 'Supervisor code')}
        autoCapitalize="characters"
        maxLength={20}
        value={code}
        onChangeText={(v) => {
          setCode(v.toUpperCase());
        }}
      />
      <PinDots length={pin.length} />
      <Message text={busy ? tr('Memeriksa…', 'Checking…') : message} danger={!busy} />
      <Keypad
        value={pin}
        mode="pin"
        max={6}
        keyHeight={52}
        disabled={busy}
        onChange={(next) => {
          setPin(next);
          if (next.length === 6) submit(next);
        }}
        extra={{ label: tr('Tolak', 'Decline'), onPress: onCancel, danger: true }}
      />
    </View>
  );
}
