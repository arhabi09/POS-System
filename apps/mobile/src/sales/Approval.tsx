import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileTheme } from '@pos/design-tokens';
import type { approvalActions } from '@pos/contracts';
import { Denied, request } from '../terminal';

export type ApprovalAsk = {
  action: (typeof approvalActions)[number];
  reference: string;
  amount: string;
  title: string;
  done: (approval: string) => void;
};
type Props = {
  ask: ApprovalAsk;
  token: string;
  device: string;
  colors: MobileTheme['colors'];
  tr: (id: string, en: string) => string;
  onCancel: () => void;
};

/** Supervisor memasukkan kode dan PIN-nya di perangkat kasir. */
export function Approval({ ask, token, device, colors: c, tr, onCancel }: Props) {
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const styles = StyleSheet.create({
    box: {
      gap: 10,
      padding: 14,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: c['action.primary'],
    },
    label: { fontFamily: 'InterBold', color: c['text.primary'] },
    note: { fontFamily: 'Inter', color: c['text.secondary'] },
    input: {
      borderWidth: 1,
      borderColor: c['border.strong'],
      color: c['text.primary'],
      borderRadius: 12,
      padding: 12,
      minHeight: 48,
    },
    row: { flexDirection: 'row', gap: 10 },
    action: {
      flex: 1,
      padding: 14,
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: c['action.secondary'],
    },
  });
  return (
    <View style={styles.box}>
      <Text style={styles.label}>
        {tr('Persetujuan supervisor', 'Supervisor approval')}: {ask.title}
      </Text>
      <TextInput
        accessibilityLabel={tr('Kode supervisor', 'Supervisor code')}
        style={styles.input}
        autoCapitalize="characters"
        placeholder={tr('Kode supervisor', 'Supervisor code')}
        placeholderTextColor={c['text.secondary']}
        value={code}
        onChangeText={setCode}
      />
      <TextInput
        accessibilityLabel="PIN"
        style={styles.input}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        placeholder="PIN"
        placeholderTextColor={c['text.secondary']}
        value={pin}
        onChangeText={setPin}
      />
      {!!message && <Text style={styles.note}>{message}</Text>}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          disabled={busy}
          onPress={onCancel}
        >
          <Text style={styles.label}>{tr('Batal', 'Cancel')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setMessage('');
            request<{ approval: string }>(
              'identity/cashier/approve',
              {
                code: code.trim(),
                pin,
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
          }}
        >
          <Text style={styles.label}>{busy ? '…' : tr('Setujui', 'Approve')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
