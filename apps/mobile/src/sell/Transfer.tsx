import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, Card, Choice, Field, KV, Message, T } from '../ui/kit';
import { money } from '../ui/format';
import { useUi } from '../ui/theme';
import { request, Unreachable } from '../terminal';
import { uuidv7 } from '../sales/uuid';
import type { Register } from '../sales/register';
import type { Sale } from '../sales/sale';
type Bank = {
  channel: string;
  method_id: string;
  version: number;
  account: string;
  provider: string;
  verification: 'verifier' | 'cashier';
};
export function Transfer({ reg, sale, back }: { reg: Register; sale: Sale; back: () => void }) {
  const { tr } = useUi();
  const [banks, set] = useState<Bank[]>();
  const [selected, select] = useState('');
  const [reference, ref] = useState('');
  const [cash, edit] = useState('');
  const [error, fail] = useState('');
  const { db, token, did } = reg;
  useEffect(() => {
    let live = true;
    const key = 'transfer:' + did;
    async function load() {
      if (!db) return;
      if (token)
        try {
          const rows = (
            await request<Bank[]>('identity/cashier/payments', undefined, token, did)
          ).filter((r) => r.channel === 'transfer');
          await db.runAsync(
            'INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)',
            key,
            JSON.stringify(rows),
          );
          if (live) set(rows);
          return;
        } catch (e) {
          if (!(e instanceof Unreachable)) throw e;
        }
      const saved = await db.getFirstAsync<{ v: string }>('SELECT v FROM meta WHERE k=?', key);
      if (live) set(saved ? (JSON.parse(saved.v) as Bank[]) : []);
    }
    void load().catch(() => {
      if (live) fail('Gagal memuat rekening.');
    });
    return () => {
      live = false;
    };
  }, [db, did, token]);
  const bank = banks?.find((b) => b.method_id === selected) ?? banks?.[0];
  const total = Number(sale.totals?.total ?? 0);
  const rest = total - Number(cash);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14 }}
    >
      <T size={21} weight={700}>
        {cash ? tr('Bayar campuran', 'Split payment') : 'Transfer'}
      </T>
      <KV k="Total" v={money(total)} />
      {banks?.map((b) => (
        <Choice
          key={b.method_id}
          label={b.provider + ' · ' + b.account}
          selected={b === bank}
          onPress={() => {
            select(b.method_id);
            ref('');
          }}
        />
      ))}
      {!bank ? (
        <Message
          text={
            error ||
            (!banks
              ? tr('Memuat…', 'Loading…')
              : tr('Belum ada rekening aktif.', 'No active bank account.'))
          }
        />
      ) : (
        <>
          <Field
            label={tr('Bagian tunai (opsional)', 'Cash portion (optional)')}
            placeholder="0"
            keyboardType="number-pad"
            maxLength={13}
            value={cash}
            onChangeText={(v) => {
              edit(v.replace(/\D/g, '').replace(/^0+/, ''));
            }}
          />
          <Card style={{ gap: 10, padding: 14 }}>
            <KV k="Transfer" v={money(Math.max(0, rest))} />
            <KV k={tr('Ke', 'To')} v={bank.account} />
            <KV k="Status" v={tr('Menunggu konfirmasi', 'Pending confirmation')} />
          </Card>
          <Field
            label={tr('Referensi transfer', 'Transfer reference')}
            maxLength={100}
            value={reference}
            onChangeText={ref}
          />
          <Message
            text={
              reg.message ||
              (rest <= 0
                ? tr('Bagian tunai harus di bawah total.', 'Cash must be below the total.')
                : tr(
                    'Transfer tidak terkonfirmasi otomatis. Periksa tujuan dan nominal.',
                    'Check the destination and amount. Confirmation is manual.',
                  ))
            }
          />
          <Button
            busy={reg.busy}
            disabled={rest <= 0 || !reference.trim() || /\p{Cc}/u.test(reference)}
            label={
              bank.verification === 'cashier'
                ? tr('Konfirmasi transfer', 'Confirm transfer')
                : tr('Ajukan verifikasi', 'Submit for verification')
            }
            onPress={() => {
              sale.pay({
                kind: 'digital',
                cash: cash || '0',
                transfer: {
                  method: bank.method_id,
                  version: bank.version,
                  reference: reference.trim(),
                  confirmed: bank.verification === 'cashier',
                  id: uuidv7(),
                },
              });
            }}
          />
        </>
      )}
      <Button
        tone="secondary"
        label={tr('Pilih metode lain', 'Choose another method')}
        onPress={back}
        disabled={reg.busy}
      />
    </ScrollView>
  );
}
