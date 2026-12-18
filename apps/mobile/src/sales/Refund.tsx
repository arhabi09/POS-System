import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileTheme } from '@pos/design-tokens';
import { receiptLookup, refundResult, type ReceiptLookup } from '@pos/contracts';
import { Denied, request } from '../terminal';
import type { ApprovalAsk } from './Approval';
import { money } from './receipt';

type Props = {
  token: string;
  device: string;
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  askApproval: (ask: ApprovalAsk) => void;
};
type Pick = { quantity: string; damaged: boolean };

/** Refund tunai wajib online: cari struk, pilih jumlah dan kondisi, lalu minta persetujuan. */
export function Refund({ token, device, colors: c, tr, askApproval }: Props) {
  const [number, setNumber] = useState('');
  const [found, setFound] = useState<ReceiptLookup>();
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const styles = StyleSheet.create({
    wrap: { gap: 10 },
    label: { fontFamily: 'InterBold', color: c['text.primary'] },
    note: { fontFamily: 'Inter', color: c['text.secondary'] },
    card: { gap: 6, padding: 12, borderRadius: 12, backgroundColor: c['bg.canvas'] },
    row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      borderRadius: 12,
      padding: 12,
      minHeight: 48,
    },
    action: {
      padding: 14,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.secondary'],
    },
  });
  const fail = (err: unknown) => {
    setMessage(
      err instanceof Denied
        ? err.message
        : tr('Refund memerlukan koneksi.', 'Refunds need a connection.'),
    );
  };
  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={styles.action} disabled={busy} onPress={onPress}>
      <Text style={styles.label}>{busy ? '…' : label}</Text>
    </Pressable>
  );
  const lines = found
    ? found.items
        .filter((i) => Number(picks[i.id]?.quantity ?? '0') > 0)
        .map((i) => ({
          item: i.id,
          quantity: (picks[i.id]?.quantity ?? '0').replace(',', '.'),
          condition: picks[i.id]?.damaged ? ('damaged' as const) : ('resellable' as const),
        }))
    : [];
  const estimate = found
    ? lines.reduce((n, l) => {
        const i = found.items.find((x) => x.id === l.item);
        return n + (i ? (Number(i.total) * Number(l.quantity)) / Number(i.quantity) : 0);
      }, 0)
    : 0;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{tr('Refund struk', 'Refund a receipt')}</Text>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={tr('Nomor struk', 'Receipt number')}
          style={styles.input}
          autoCapitalize="characters"
          placeholder={tr('Nomor struk', 'Receipt number')}
          placeholderTextColor={c['text.secondary']}
          value={number}
          onChangeText={setNumber}
        />
        {button(tr('Cari', 'Find'), () => {
          setBusy(true);
          setMessage('');
          request(
            `identity/cashier/receipts/${number.trim().toUpperCase()}`,
            undefined,
            token,
            device,
          )
            .then((r) => {
              setFound(receiptLookup.parse(r));
              setPicks({});
            })
            .catch(fail)
            .finally(() => {
              setBusy(false);
            });
        })}
      </View>
      {found?.items.map((i) => (
        <View key={i.id} style={styles.card}>
          <Text style={styles.label}>
            {i.name} · {i.unit} · {i.quantity} ({tr('sudah refund', 'refunded')} {i.refunded})
          </Text>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel={tr('Jumlah refund', 'Refund quantity')}
              style={styles.input}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={c['text.secondary']}
              value={picks[i.id]?.quantity ?? ''}
              onChangeText={(v) => {
                setPicks((p) => ({
                  ...p,
                  [i.id]: { quantity: v, damaged: p[i.id]?.damaged ?? false },
                }));
              }}
            />
            {button(
              picks[i.id]?.damaged ? tr('Rusak', 'Damaged') : tr('Layak jual', 'Resellable'),
              () => {
                setPicks((p) => ({
                  ...p,
                  [i.id]: {
                    quantity: p[i.id]?.quantity ?? '',
                    damaged: !(p[i.id]?.damaged ?? false),
                  },
                }));
              },
            )}
          </View>
        </View>
      ))}
      {found && (
        <>
          <TextInput
            accessibilityLabel={tr('Alasan', 'Reason')}
            style={styles.input}
            placeholder={tr('Alasan refund', 'Refund reason')}
            placeholderTextColor={c['text.secondary']}
            value={reason}
            onChangeText={setReason}
          />
          <Text style={styles.note}>
            {tr('Perkiraan refund', 'Estimated refund')} {money(estimate)}
          </Text>
          {button(tr('Minta persetujuan & refund', 'Approve & refund'), () => {
            if (!lines.length || !reason.trim()) {
              setMessage(tr('Isi jumlah dan alasan.', 'Enter quantities and reason.'));
              return;
            }
            askApproval({
              action: 'refund',
              reference: found.id,
              amount: String(Math.ceil(estimate) + lines.length),
              title: `${tr('Refund', 'Refund')} ${money(estimate)}`,
              done: (approval) => {
                setBusy(true);
                request(
                  'identity/cashier/refund',
                  { order: found.id, lines, reason: reason.trim(), approval },
                  token,
                  device,
                )
                  .then((r) => {
                    const result = refundResult.parse(r);
                    setMessage(`${tr('Kembalikan tunai', 'Return cash')} ${money(result.amount)}`);
                    setFound(undefined);
                    setReason('');
                  })
                  .catch(fail)
                  .finally(() => {
                    setBusy(false);
                  });
              },
            });
          })}
        </>
      )}
      {!!message && <Text style={styles.label}>{message}</Text>}
    </View>
  );
}
