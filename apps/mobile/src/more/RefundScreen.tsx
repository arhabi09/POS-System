import type { Sale } from '../sales/sale';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import {
  receiptLookup,
  refundResult,
  type ReceiptLookup,
  type RefundCondition,
} from '@pos/contracts';
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react-native';
import { Button, Field, Icon, KV, List, Message, SearchBox, T, Thumb } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { font, useUi } from '../ui/theme';
import { money } from '../ui/format';
import { Denied, request } from '../terminal';
import { addShiftEntries } from '../sales/db';
import type { Register } from '../sales/register';
import {
  conditionOf,
  conditionsOf,
  qtyText,
  refundEstimate,
  refundable,
  refundLines,
  round6,
  type Picks,
} from './refund';

/** Frame "Refund & tukar — Ponsel" dan "Refund — Offline — Ponsel". Refund wajib online. */
export function RefundScreen({
  sale,
  reg,
  onBack,
  onRelogin,
}: {
  sale: Sale;
  reg: Register;
  onBack: () => void;
  onRelogin: () => void;
}) {
  const { c, tr } = useUi();
  const [exchange, mode] = useState(false);
  const [number, setNumber] = useState('');
  const [found, setFound] = useState<ReceiptLookup>();
  const [picks, setPicks] = useState<Picks>({});
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const token = reg.token;
  const fail = (err: unknown) => {
    if (err instanceof Denied && err.status === 401) {
      onRelogin();
      return;
    }
    setMessage(
      err instanceof Denied
        ? err.message
        : tr('Refund memerlukan koneksi.', 'Refunds need a connection.'),
    );
  };
  if (!token)
    return (
      <View
        style={{ flex: 1, padding: 16, gap: 12, justifyContent: 'center', alignItems: 'center' }}
      >
        <Thumb icon={WifiOff} size={64} tint="status.offline.soft" color="status.offline" />
        <T size={22} weight={800} center>
          {tr('Butuh koneksi internet', 'Internet connection needed')}
        </T>
        <T size={14} weight={500} color="text.secondary" center>
          {tr(
            'Refund & tukar dicek ke server agar struk tidak direfund dua kali.',
            'Refunds are checked with the server so a receipt is never refunded twice.',
          )}
        </T>
        <Message text={message} danger />
        <Button
          label={tr('Coba lagi', 'Try again')}
          icon={RefreshCw}
          height={52}
          size={15}
          onPress={() => {
            // Sesi PIN offline tidak punya token: kasir masuk ulang online untuk refund.
            void request('health').then(onRelogin, () => {
              setMessage(tr('Masih offline.', 'Still offline.'));
            });
          }}
        />
        <Button
          label={tr('Kembali ke penjualan', 'Back to sales')}
          icon={ArrowLeft}
          tone="secondary"
          height={52}
          size={15}
          onPress={onBack}
        />
      </View>
    );
  const find = () => {
    if (!number.trim()) return;
    setBusy(true);
    setMessage('');
    setDone('');
    request(`identity/cashier/receipts/${number.trim().toUpperCase()}`, undefined, token, reg.did)
      .then((r) => {
        setFound(receiptLookup.parse(r));
        setPicks({});
      })
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
  };
  const lines = found ? refundLines(found, picks) : [];
  const estimate = found ? refundEstimate(found, lines) : 0;
  const submit = () => {
    if (!found) return;
    if (!lines.length || !reason.trim()) {
      setMessage(tr('Pilih barang dan isi alasan.', 'Pick items and enter a reason.'));
      return;
    }
    reg.approve({
      action: 'refund',
      reference: found.id,
      amount: String(Math.ceil(estimate) + lines.length),
      title: (exchange ? tr('Tukar', 'Exchange') : 'Refund') + ' ' + money(estimate),
      done: (approval) => {
        setBusy(true);
        const original = { order: found.id, lines, reason: reason.trim(), approval };
        const send = async () => {
          if (!reg.db) throw Error();
          const replacement = exchange ? await sale.replacement() : null;
          const result = replacement
            ? await request<{ collect: string; refund: string }>(
                'identity/cashier/checkout',
                { type: 'exchange', sale: replacement, original },
                token,
                reg.did,
              )
            : null;
          const plain = result
            ? null
            : refundResult.parse(
                await request('identity/cashier/refund', original, token, reg.did),
              );
          const delta = Number(result?.collect ?? 0) - Number(plain?.amount ?? result?.refund ?? 0);
          if (replacement) sale.dispatch({ type: 'clear' });
          const id = plain?.refund ?? replacement?.payload.id;
          const amount = String(Math.abs(delta));
          if (id && delta !== 0)
            await addShiftEntries(reg.db, reg.shift?.id ?? '', [
              { id, kind: delta > 0 ? 'sale' : 'refund', amount },
              ...(plain ? [{ id, kind: 'returned' as const, amount }] : []),
            ]);
          setDone(
            (replacement ? replacement.payload.receipt + ' · ' : '') +
              (delta > 0
                ? tr('Tagih selisih', 'Collect difference')
                : delta < 0
                  ? tr('Kembalikan tunai', 'Return cash')
                  : tr('Tukar tanpa selisih', 'Even exchange')) +
              ' ' +
              money(Math.abs(delta)),
          );
          mode(false);
          reg.run(reg.sync);
        };
        void send()
          .then(() => {
            setFound(undefined);
            setPicks({});
            setReason('');
            setNumber('');
          })
          .catch(fail)
          .finally(() => {
            setBusy(false);
          });
      },
    });
  };
  const set = (id: string, change: Partial<Picks[string]>) => {
    setPicks((p) => ({
      ...p,
      [id]: { ...p[id], quantity: p[id]?.quantity ?? 0, ...change },
    }));
  };
  const conditionLabel = (value: RefundCondition, prepared: boolean) =>
    value === 'damaged'
      ? tr('Rusak', 'Damaged')
      : value === 'consumed'
        ? prepared
          ? tr('Sudah dibuat', 'Already made')
          : tr('Dikonsumsi', 'Consumed')
        : prepared
          ? tr('Belum dibuat', 'Not made yet')
          : tr('Layak jual', 'Resellable');
  const difference = Number(sale.totals?.total ?? 0) - estimate;
  const choice = (label: string, value: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: exchange === value }}
      onPress={() => {
        mode(value);
      }}
      style={{
        flex: 1,
        height: 48,
        paddingHorizontal: 12,
        justifyContent: 'center',
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: exchange === value ? c['action.primary'] : c['border.strong'],
        backgroundColor: exchange === value ? c['action.secondary'] : c['bg.surface'],
      }}
    >
      <T size={15} weight={700}>
        {label}
      </T>
    </Pressable>
  );
  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <PageHead
        title={tr('Refund & tukar', 'Refund & exchange')}
        sub={
          found ? `${tr('Struk', 'Receipt')} ${found.receipt} · ${money(found.total)}` : undefined
        }
        onBack={onBack}
      />
      <SearchBox
        value={number}
        onChange={setNumber}
        onSubmit={find}
        placeholder={tr('Cari no. struk lalu Enter', 'Receipt no., then Enter')}
      />
      {!found && (
        <Button
          label={tr('Cari struk', 'Find receipt')}
          tone="secondary"
          height={48}
          size={14}
          busy={busy}
          disabled={!number.trim()}
          onPress={find}
        />
      )}
      {found && (
        <>
          <List>
            {found.items.map((i, n) => {
              const left = refundable(i);
              const pick = picks[i.id];
              const q = pick?.quantity ?? 0;
              const on = q > 0;
              return (
                <View
                  key={i.id}
                  style={{
                    gap: 8,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    backgroundColor: on ? c['action.secondary'] : 'transparent',
                    ...(n ? { borderTopWidth: 1, borderTopColor: c['border.default'] } : {}),
                  }}
                >
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: left === 0 }}
                    disabled={left === 0}
                    onPress={() => {
                      set(i.id, { quantity: on ? 0 : left });
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      opacity: left ? 1 : 0.5,
                    }}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        borderWidth: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderColor: c[on ? 'action.primary' : 'border.strong'],
                        backgroundColor: on ? c['action.primary'] : c['bg.surface'],
                      }}
                    >
                      {on && <Icon as={Check} size={12} color="text.onPrimary" />}
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <T size={14} weight={700}>
                        {i.name} · {i.unit}
                      </T>
                      <T size={12} weight={500} color="text.secondary">
                        {left === 0
                          ? tr('Sudah direfund semua', 'Fully refunded')
                          : `${tr('Kembalikan', 'Return')} ${qtyText(q)} ${tr('dari', 'of')} ${qtyText(left)}`}
                      </T>
                    </View>
                    <T size={14} weight={700}>
                      {money((Number(i.total) * q) / Number(i.quantity))}
                    </T>
                  </Pressable>
                  {on && (
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      {conditionsOf(i).map((value) => {
                        const active = conditionOf(i, pick?.condition) === value;
                        const tone = value === 'resellable' ? 'success' : 'danger';
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                            onPress={() => {
                              set(i.id, { condition: value });
                            }}
                            style={{
                              minHeight: 44,
                              justifyContent: 'center',
                              paddingHorizontal: 12,
                              borderRadius: 999,
                              borderWidth: 1,
                              borderColor: active ? c[`status.${tone}`] : c['border.strong'],
                              backgroundColor: active ? c[`status.${tone}.soft`] : c['bg.surface'],
                            }}
                          >
                            <T
                              size={12}
                              weight={600}
                              color={active ? `status.${tone}` : 'text.secondary'}
                            >
                              {conditionLabel(value, i.prepared)}
                            </T>
                          </Pressable>
                        );
                      })}
                      <View style={{ flex: 1 }} />
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          borderRadius: radius.md,
                          borderWidth: 1,
                          borderColor: c['border.strong'],
                        }}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tr('Kurangi', 'Decrease')}
                          onPress={() => {
                            set(i.id, { quantity: Math.max(0, round6(q - 1)) });
                          }}
                          style={{
                            width: 44,
                            height: 44,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon as={Minus} color="action.primary" />
                        </Pressable>
                        <TextInput
                          accessibilityLabel={`${tr('Jumlah refund', 'Refund quantity')} ${i.name}`}
                          keyboardType="decimal-pad"
                          defaultValue={qtyText(q)}
                          key={qtyText(q)}
                          onEndEditing={(e) => {
                            const v = Number(e.nativeEvent.text.replace(',', '.'));
                            set(i.id, {
                              quantity: Number.isFinite(v)
                                ? Math.min(left, Math.max(0, round6(v)))
                                : q,
                            });
                          }}
                          style={{
                            minWidth: 44,
                            height: 44,
                            padding: 0,
                            textAlign: 'center',
                            fontFamily: font[700],
                            fontSize: 15,
                            color: c['text.primary'],
                          }}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tr('Tambah', 'Increase')}
                          onPress={() => {
                            set(i.id, { quantity: Math.min(left, round6(q + 1)) });
                          }}
                          style={{
                            width: 44,
                            height: 44,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon as={Plus} color="action.primary" />
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </List>
          <T size={13} weight={700} color="text.secondary">
            {tr('PENYELESAIAN', 'SETTLEMENT')}
          </T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {choice(tr('Tukar', 'Exchange'), true)}
            {choice('Refund', false)}
          </View>
          {exchange &&
            (!sale.totals ? (
              <Message
                text={tr(
                  'Tambahkan pengganti ke keranjang Jual terlebih dahulu.',
                  'Add replacement items to the sale cart first.',
                )}
              />
            ) : (
              <>
                <KV k={tr('Kembali', 'Returned')} v={'−' + money(estimate)} />
                <KV
                  k={
                    tr('Ganti', 'Replacement') +
                    ' · ' +
                    sale.cart.lines.map((l) => l.name).join(', ')
                  }
                  v={money(sale.totals.total)}
                />
              </>
            ))}
          <Field
            label={
              exchange
                ? tr('Alasan tukar', 'Exchange reason')
                : tr('Alasan refund', 'Refund reason')
            }
            maxLength={250}
            value={reason}
            onChangeText={setReason}
          />
          <KV
            k={
              exchange && difference >= 0
                ? tr('Bayar selisih (perkiraan)', 'Estimated difference')
                : tr('Refund tunai (perkiraan)', 'Cash refund (estimate)')
            }
            v={money(exchange ? Math.abs(difference) : estimate)}
            strong
            top
          />
        </>
      )}
      <View style={{ flex: 1 }} />
      <Message text={message} danger />
      <Message text={done} />
      {found && (
        <Button
          label={tr('Minta persetujuan', 'Request approval')}
          icon={ShieldCheck}
          height={52}
          size={15}
          busy={busy}
          disabled={!lines.length || !reg.shift || (exchange && !sale.totals)}
          onPress={submit}
        />
      )}
    </ScrollView>
  );
}
