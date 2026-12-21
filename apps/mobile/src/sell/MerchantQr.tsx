import { splitQr } from './cash';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { buildQris, parseStaticQris } from '@pos/business-logic';
import { request, Unreachable } from '../terminal';
import { Badge, Button, Card, Row, Field, Message, T } from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { money } from '../ui/format';
import { useUi } from '../ui/theme';
import { uuidv7 } from '../sales/uuid';
import type { Register } from '../sales/register';
import type { Sale } from '../sales/sale';

type Method = {
  channel: string;
  method_id: string;
  version: number;
  payload: string;
  verification: 'cashier' | 'verifier';
};
type Ticket = {
  order: string;
  report: string;
  method: Method;
  start: number;
  total?: string;
  amount: string;
};
const ttl = 300000;
const keyOf = (r: Register) => 'merchant:' + r.did;
async function load(reg: Register) {
  const db = reg.db;
  if (!db) throw new Error('Database belum siap');
  const key = keyOf(reg);
  if (reg.token) {
    try {
      const rows = (
        await request<Method[]>('identity/cashier/payments', undefined, reg.token, reg.did)
      ).filter((m) => m.channel === 'qris');
      for (const row of rows) parseStaticQris(row.payload);
      await db.runAsync('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', key, JSON.stringify(rows));
      return rows;
    } catch (err) {
      if (!(err instanceof Unreachable)) throw err;
    }
  }
  const saved = await db.getFirstAsync<{ v: string }>('SELECT v FROM meta WHERE k=?', key);
  return saved ? (JSON.parse(saved.v) as Method[]) : [];
}

export function MerchantQr({
  reg,
  sale,
  onBack,
}: {
  reg: Register;
  sale: Sale;
  onBack: () => void;
}) {
  const { tr } = useUi();
  const wide = useWindowDimensions().width >= 760;
  const total = sale.totals?.total ?? '0';
  const [portion, edit] = useState(total);
  const [received, tender] = useState('');
  const key =
    'active-qr:' +
    reg.did +
    ':' +
    (reg.shift?.id ?? '') +
    ':' +
    reg.cart.lines.map((l) => l.id).join(',');
  const [rows, setRows] = useState<Method[]>();
  const [ticket, setTicket] = useState<Ticket>();
  const [reference, setReference] = useState('');
  const [now, tick] = useState(Date.now);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [attempt, retry] = useState(0);
  const db = reg.db;
  useEffect(() => {
    const timer = setInterval(() => {
      tick(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    let live = true;
    async function refresh() {
      if (!db) return;
      const methods = await load(reg);
      const saved = await db.getFirstAsync<{ v: string }>('SELECT v FROM meta WHERE k=?', key);
      if (!live) return;
      setRows(methods);
      if (saved) {
        const old = JSON.parse(saved.v) as Ticket;
        if ((old.total ?? old.amount) === total) {
          edit(old.amount);
          buildQris(old.method.payload, old.amount);
          tick(Date.now());
          setTicket(old);
        }
      }
    }
    void refresh().catch(() => {
      if (live) setError(tr('Gagal memuat QRIS.', 'Could not load QRIS.'));
    });
    return () => {
      live = false;
    };
    // Refresh cached methods when connectivity returns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, total, reg.online, attempt]);
  const amount = ticket?.amount ?? portion;
  const split = splitQr(total, amount, received);
  const cashDue = Number(total) - Number(amount);
  function issue(method: Method) {
    if (!Number(amount) || cashDue < 0) return;
    reg.run(async (d) => {
      buildQris(method.payload, amount);
      const entry = { method, total, amount, order: uuidv7(), report: uuidv7(), start: Date.now() };
      await d.runAsync('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', key, JSON.stringify(entry));
      tick(entry.start);
      setTicket(entry);
      setReference('');
      setConfirm(false);
    });
  }
  function leave() {
    if (!ticket) {
      onBack();
      return;
    }
    Alert.alert(
      tr('Batalkan QR aktif?', 'Cancel active QR?'),
      tr('Periksa pembayaran sebelum mengganti metode.', 'Check payment before switching methods.'),
      [
        { text: tr('Kembali', 'Back'), style: 'cancel' },
        {
          text: tr('Batalkan QR', 'Cancel QR'),
          onPress: () => {
            reg.run(async (d) => {
              await d.runAsync('DELETE FROM meta WHERE k=?', key);
              onBack();
            });
          },
        },
      ],
    );
  }
  const method = ticket?.method;
  const merchant = method && parseStaticQris(method.payload);
  const remaining =
    ticket && now >= ticket.start ? Math.max(0, Math.ceil((ticket.start + ttl - now) / 1000)) : 0;
  const old =
    method && !rows?.some((m) => m.method_id === method.method_id && m.version === method.version);
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={16} weight={700} style={{ flex: 1 }}>
          QRIS · {merchant?.name ?? tr('Pilih metode', 'Choose method')}
        </T>
        <T weight={800} size={18}>
          {money(total)}
        </T>
      </View>
      {ticket && (
        <Badge
          color={remaining ? 'status.warning' : 'status.danger'}
          tint={remaining ? 'status.warning.soft' : 'status.danger.soft'}
          label={
            remaining
              ? tr('Menunggu konfirmasi', 'Awaiting confirmation')
              : tr('QR tidak berlaku', 'QR expired')
          }
        />
      )}
      {!reg.online && (
        <Message
          text={tr(
            'Offline — QR tetap bisa dipindai, konfirmasi akan dikirim saat online',
            'Offline — confirmation will sync when online',
          )}
        />
      )}
      {error ? (
        <Button
          label={tr('Coba lagi', 'Retry')}
          onPress={() => {
            setError('');
            retry((n) => n + 1);
          }}
        />
      ) : !rows ? (
        <Message text={tr('Memuat QRIS…', 'Loading QRIS…')} />
      ) : null}
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14, flexGrow: 1 }}>
        {ticket && method && merchant && (
          <View style={wide ? { flex: 1 } : undefined}>
            <Card style={{ padding: 14, gap: 7, alignItems: 'center' }}>
              <T weight={700}>QRIS · {tr('dinamis', 'dynamic')}</T>
              {remaining > 0 ? (
                <QRCode
                  value={buildQris(method.payload, ticket.amount)}
                  size={wide ? 244 : 200}
                  quietZone={16}
                  ecl="M"
                />
              ) : (
                <T weight={800} color="status.danger">
                  {tr('QR TIDAK BERLAKU', 'QR EXPIRED')}
                </T>
              )}
              <T size={26} weight={800}>
                {money(ticket.amount)}
              </T>
              {cashDue > 0 && <T weight={700}>{tr('Tunai ', 'Cash ') + money(cashDue)}</T>}
              <T weight={700}>{merchant.name}</T>
              <T color="text.secondary">NMID {merchant.nmid}</T>
              <T weight={700} color="status.warning">
                {String(Math.floor(remaining / 60)).padStart(2, '0')}:
                {String(remaining % 60).padStart(2, '0')}
              </T>
              <T size={12}>{tr('Nominal terisi otomatis', 'Amount included')}</T>
            </Card>
          </View>
        )}
        <View style={{ gap: 10, flexGrow: 1, ...(wide ? { flex: 1 } : {}) }}>
          {old && (
            <Message
              text={tr(
                'QR ini masih memakai rekening lama',
                'This QR still uses the previous account',
              )}
            />
          )}
          {(!ticket || !remaining) && (
            <>
              {rows?.length === 0 && (
                <Message
                  text={tr(
                    'Belum ada QRIS aktif. Pilih metode lain.',
                    'No active QRIS. Choose another method.',
                  )}
                />
              )}
              {!ticket && !!rows?.length && (
                <Field
                  label={tr('Bagian QRIS', 'QRIS portion')}
                  value={portion}
                  keyboardType="number-pad"
                  maxLength={13}
                  onChangeText={(v) => {
                    edit(v.replace(/\D/g, '').replace(/^0+/, ''));
                    tender('');
                  }}
                />
              )}
              {cashDue > 0 && Number(amount) > 0 && <T>{tr('Tunai ', 'Cash ') + money(cashDue)}</T>}
              {(!Number(amount) || cashDue < 0) && (
                <Message danger text={tr('Periksa nominal QRIS.', 'Check QRIS amount.')} />
              )}
              {Number(amount) > 0 && cashDue >= 0
                ? rows?.map((m) => (
                    <Row
                      key={m.method_id}
                      title={
                        (ticket ? tr('Buat ulang QR · ', 'Regenerate · ') : 'QRIS · ') +
                        parseStaticQris(m.payload).name
                      }
                      sub={
                        m.verification === 'cashier'
                          ? tr('Konfirmasi kasir', 'Cashier confirmation')
                          : tr('Verifikasi Owner', 'Owner review')
                      }
                      onPress={() => {
                        if (!reg.busy) issue(m);
                      }}
                    />
                  ))
                : null}
            </>
          )}
          {ticket && method && merchant && remaining > 0 && (
            <>
              {wide && (
                <T>
                  {tr(
                    'Periksa bukti di HP pelanggan. Tidak ada notifikasi otomatis.',
                    'Check proof on the customer’s phone. No automatic notifications.',
                  )}
                </T>
              )}
              <View style={{ flexGrow: 1 }} />
              <Button
                height={52}
                label={tr('Sudah dibayar — konfirmasi', 'Confirm payment')}
                busy={reg.busy}
                onPress={() => {
                  setConfirm(true);
                }}
              />
              <Sheet
                title={tr('Konfirmasi pembayaran QRIS', 'Confirm QRIS payment')}
                open={confirm}
                onClose={() => {
                  setConfirm(false);
                }}
              >
                <Card style={{ gap: 10, padding: 12 }}>
                  <T>
                    {tr('Nominal ', 'Amount ') +
                      money(ticket.amount) +
                      tr(' di HP pelanggan', ' on customer’s phone')}
                  </T>
                  <T>{tr('Nama ', 'Name ') + merchant.name}</T>
                  <T>{tr('Status "Berhasil"', 'Status "Successful"')}</T>
                </Card>
                {cashDue > 0 && (
                  <>
                    <Field
                      keyboardType="number-pad"
                      maxLength={13}
                      label={
                        tr('Tunai diterima · tagihan ', 'Cash received · due ') + money(cashDue)
                      }
                      value={received}
                      onChangeText={(v) => {
                        tender(v.replace(/\D/g, '').replace(/^0+/, ''));
                      }}
                    />
                    <T weight={700}>
                      {split
                        ? tr('Kembalian ', 'Change ') + money(split.change)
                        : tr('Tunai kurang', 'Insufficient cash')}
                    </T>
                  </>
                )}
                <Field
                  label={tr('Referensi pembayaran', 'Payment reference')}
                  value={reference}
                  maxLength={100}
                  onChangeText={setReference}
                />
                <Button
                  label={
                    method.verification === 'cashier'
                      ? tr('Konfirmasi pembayaran', 'Confirm payment')
                      : tr('Tandai menunggu verifikasi', 'Submit for review')
                  }
                  busy={reg.busy}
                  disabled={!split || !reference.trim() || /\p{Cc}/u.test(reference)}
                  onPress={() => {
                    if (
                      !split ||
                      (ticket.total && ticket.total !== total) ||
                      Date.now() >= ticket.start + ttl
                    )
                      return;
                    setConfirm(false);
                    sale.pay(
                      {
                        kind: 'digital',
                        cash: split.tendered,
                        change: split.change,
                        report: {
                          method: method.method_id,
                          version: method.version,
                          id: ticket.report,
                          reference: reference.trim(),
                          issuedAt: new Date(ticket.start).toISOString(),
                          expiresAt: new Date(ticket.start + ttl).toISOString(),
                          confirmed: method.verification === 'cashier',
                        },
                      },
                      ticket.order,
                    );
                  }}
                />
              </Sheet>
            </>
          )}
          <Message text={reg.message || error} danger />
          <Button
            height={52}
            label={
              ticket && remaining
                ? tr('Batalkan QR', 'Cancel QR')
                : tr('Pilih metode lain', 'Choose another method')
            }
            tone="secondary"
            disabled={reg.busy}
            onPress={leave}
          />
        </View>
      </View>
    </ScrollView>
  );
}
