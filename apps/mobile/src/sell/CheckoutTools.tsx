import { writeLocal } from '../sales/db';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Button, Choice, Field, KV, Message, T } from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { money } from '../ui/format';
import { useUi } from '../ui/theme';
import { request, Denied } from '../terminal';
import { quantityLabel } from '../sales/quantity';
import { uuidv7 } from '../sales/uuid';
import type { Register } from '../sales/register';
import type { Sale } from '../sales/sale';

type Service = { variant: string; unit: string; sku: string; code: string; name: string };
type Delivery = {
  order: string;
  lineId: string;
  receipt: string;
  remaining: string;
  unit: string;
  name: string;
};
export type Options = {
  incidental: boolean;
  services: Service[];
  deliveries: Delivery[];
  incentive: null | {
    enabled: boolean;
    limit?: string;
    percent?: string;
    requireSupervisor: boolean;
  };
};
type Props = {
  reg: Register;
  sale: Sale;
  payment?: boolean;
  permissionPrompt: (open: boolean) => void;
};
type Mode = 'menu' | 'service' | 'delivery' | 'advance' | 'incentive';
type Payload = {
  type: 'prepay' | 'incentive';
  sale: Awaited<ReturnType<Sale['replacement']>>;
  organization?: boolean;
  payout?: {
    amount: string;
    method: string;
    reason: string;
    id: string;
    proofId: string;
    recipient: string;
    organizationApprovalId?: string;
  };
};
const url = 'identity/cashier/checkout';
const digits = (s: string) => s.replace(/\D/g, '').replace(/^0+/, '');
function Proof({
  reg,
  permissionPrompt,
  label,
  value,
  uploaded,
}: {
  reg: Register;
  permissionPrompt: Props['permissionPrompt'];
  label: string;
  value: string;
  uploaded: (s: string) => void;
}) {
  const camera = useRef<CameraView>(null);
  const [on, show] = useState(false);
  const [permission, ask] = useCameraPermissions();
  const [busy, lock] = useState(false);
  const [issue, fail] = useState('');
  async function capture() {
    lock(true);
    fail('');
    try {
      if (!on) {
        permissionPrompt(true);
        try {
          if (!(permission?.granted || (await ask()).granted)) throw Error('Izinkan akses kamera.');
        } finally {
          permissionPrompt(false);
        }
        show(true);
        return;
      }
      const photo = await camera.current?.takePictureAsync({ quality: 0.55 });
      if (!photo) throw Error('Kamera belum siap.');
      const blob = await (await fetch(photo.uri)).blob();
      const endpoint = 'identity/cashier/files/';
      const file = await request<{ id: string; url: string; headers: Record<string, string> }>(
        endpoint + 'uploads',
        { purpose: 'payment', contentType: 'image/jpeg', size: blob.size },
        reg.token,
        reg.did,
      );
      const response = await fetch(file.url, {
        method: 'PUT',
        body: blob,
        headers: file.headers,
        credentials: 'omit',
      });
      if (!response.ok) throw Error('Unggah gagal.');
      const result = await request<{ status: string }>(
        endpoint + file.id + '/complete',
        {},
        reg.token,
        reg.did,
      );
      if (result.status !== 'ready') throw Error('Bukti tidak valid.');
      uploaded(file.id);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Gagal mengambil foto.');
    } finally {
      if (on) show(false);
      lock(false);
    }
  }
  return (
    <>
      <T>{label}</T>
      {on && <CameraView ref={camera} style={{ height: 225 }} />}
      <Button
        busy={busy}
        tone="secondary"
        label={on ? 'Ambil & unggah foto' : value ? 'Foto tersimpan · ganti' : 'Foto bukti'}
        onPress={() => void capture()}
      />
      <Message text={issue} danger />
    </>
  );
}
export function CheckoutTools(props: Props) {
  const { tr } = useUi();
  const [open, set] = useState(false);
  const [busy, lock] = useState(false);
  const title = props.payment
    ? tr('Prabayar & insentif', 'Prepayment & incentives')
    : tr('Jasa & penyerahan', 'Services & delivery');
  function close() {
    set(false);
  }
  return (
    <>
      <Button
        tone="secondary"
        label={title}
        onPress={() => {
          set(true);
        }}
      />
      <Sheet
        open={open}
        title={title}
        onClose={() => {
          if (!busy) close();
        }}
      >
        {open && <Tools {...props} close={close} busy={busy} lock={lock} />}
      </Sheet>
    </>
  );
}
export function Tools({
  reg,
  sale,
  payment,
  permissionPrompt,
  close,
  busy,
  lock,
}: Props & { close: () => void; busy: boolean; lock: (v: boolean) => void }) {
  const [data, set] = useState<Options>();
  const [mode, go] = useState<Mode>('menu');
  const [issue, fail] = useState('');
  const [revision, reload] = useState(0);
  const [index, pick] = useState(0);
  const [qty, count] = useState('1');
  const [reason, describe] = useState('');
  const [amount, edit] = useState('');
  const [recipient, name] = useState('');
  const [bank, transfer] = useState(false);
  const [org, represent] = useState(false);
  const [proofId, proof] = useState('');
  const [consent, attach] = useState('');
  const [code, supervisor] = useState('');
  const [pin, secret] = useState('');
  const retry = useRef<{ key: string; body: Payload } | undefined>(undefined);
  const deliveryId = useRef('');
  const { token, did, db, shift } = reg;
  useEffect(() => {
    let live = true;
    if (!token) return;
    void request<Options>(url, undefined, token, did)
      .then((value) => {
        if (live) set(value);
      })
      .catch(() => {
        if (live) fail('Gagal memuat. Periksa koneksi.');
      });
    return () => {
      live = false;
    };
  }, [token, did, revision]);
  const service = data?.services[index];
  const item = data?.deliveries[index];
  const policy = data?.incentive;
  const total = sale.totals?.total ?? '0';
  const extra = mode === 'incentive';
  const allowed =
    Number(amount) > 0 &&
    Number(amount) <= Number(total) &&
    (!policy?.limit || Number(amount) <= Number(policy.limit)) &&
    (!policy?.percent || Number(amount) * 100 <= Number(policy.percent) * Number(total));
  const canSubmit =
    !extra ||
    !!(
      allowed &&
      proofId &&
      recipient.trim() &&
      reason.trim() &&
      (!org || consent) &&
      (!policy?.requireSupervisor || (code.trim() && /^\d{6}$/.test(pin)))
    );
  async function submit() {
    if (!db || !shift || !token || busy) return;
    lock(true);
    fail('');
    try {
      if (mode === 'delivery' && item) {
        deliveryId.current ||= uuidv7();
        const result = await request<{ remainingAdvance: string }>(
          url,
          {
            type: 'deliver',
            order: item.order,
            delivery: {
              id: deliveryId.current,
              lineId: item.lineId,
              quantity: qty,
              locationId: 'store',
            },
          },
          token,
          did,
        );
        reg.setMessage('Penyerahan tercatat · sisa uang muka ' + money(result.remainingAdvance));
        close();
        reg.run(reg.sync);
        return;
      }
      const key = JSON.stringify([
        mode,
        shift.id,
        sale.cart,
        total,
        org,
        bank,
        amount,
        recipient.trim(),
        reason.trim(),
        proofId,
        consent,
        code.trim(),
      ]);
      if (retry.current && key !== retry.current.key)
        throw new Error(
          'Status transaksi sebelumnya belum pasti. Periksa riwayat sebelum mengubah rincian.',
        );
      const body: Payload = retry.current?.body ?? {
        type: extra ? 'incentive' : 'prepay',
        sale: await sale.replacement(),
        ...(extra
          ? {
              organization: org,
              payout: {
                id: uuidv7(),
                method: bank ? 'bank' : 'cash',
                amount,
                recipient: recipient.trim(),
                reason: reason.trim(),
                proofId,
                ...(org ? { organizationApprovalId: consent } : {}),
              },
            }
          : {}),
      };
      retry.current = { key, body };
      await request(
        url,
        {
          ...body,
          ...(extra && policy?.requireSupervisor ? { supervisor: { code: code.trim(), pin } } : {}),
        },
        token,
        did,
      );
      const { payload: p } = body.sale;
      const printout = [
        p.receipt,
        ...sale.cart.lines.map((l) => l.name + ' × ' + quantityLabel(l.quantity, 6)),
        'Total ' + money(p.totals.total),
        'Tunai · LUNAS',
        ...(extra ? [] : ['PRABAYAR · barang belum diserahkan']),
      ].join('\n');
      await writeLocal(db, async (tx) => {
        await tx.runAsync(
          'INSERT OR IGNORE INTO sales(id,shift,receipt,total,payload,created,printout,credit) VALUES(?,?,?,?,?,?,?,?)',
          p.id,
          p.shift,
          p.receipt,
          p.totals.total,
          JSON.stringify(sale.cart),
          body.sale.occurredAt,
          printout,
          extra ? null : 'prabayar',
        );
        if (body.payout?.method === 'cash')
          await tx.runAsync(
            "INSERT OR IGNORE INTO cash_movements(id,shift,direction,amount,reason,created) VALUES(?,?,'out',?,?,?)",
            body.payout.id,
            p.shift,
            body.payout.amount,
            body.payout.reason,
            body.sale.occurredAt,
          );
      });
      sale.dispatch({ type: 'clear' });
      sale.setTendered('');
      sale.setReceipt({ number: p.receipt, totals: p.totals, change: '0', printout });
      close();
      reg.run(async (d) => {
        await reg.refreshReceipts(d, shift);
        await reg.sync(d);
      });
    } catch (err) {
      if (err instanceof Denied && err.status < 500) retry.current = undefined;
      fail(err instanceof Error ? err.message : 'Periksa status sebelum mencoba lagi.');
    } finally {
      lock(false);
    }
  }
  if (!token) return <Message text="Perlu koneksi dan sesi kasir online." danger />;
  if (!data)
    return issue ? (
      <>
        <Message danger text={issue} />
        <Button
          label="Coba lagi"
          onPress={() => {
            fail('');
            reload((n) => n + 1);
          }}
        />
      </>
    ) : (
      <T>Memuat…</T>
    );
  return (
    <>
      {mode === 'menu' &&
        (payment ? (
          <>
            <KV k="Total tunai" v={money(total)} />
            <Button
              label="Bayar lunas · serahkan nanti"
              disabled={sale.cart.lines.some((l) => !!l.incidental)}
              onPress={() => {
                go('advance');
              }}
            />
            {policy?.enabled ? (
              <Button
                label="Insentif langsung"
                tone="secondary"
                onPress={() => {
                  go('incentive');
                }}
              />
            ) : (
              <T>Insentif tidak aktif atau tidak diizinkan.</T>
            )}
          </>
        ) : (
          <>
            {data.incidental && (
              <Button
                label="Tambah jasa insidental"
                onPress={() => {
                  go('service');
                }}
              />
            )}
            <Button
              label={'Serah barang · ' + String(data.deliveries.length)}
              tone="secondary"
              onPress={() => {
                go('delivery');
              }}
            />
          </>
        ))}
      {mode === 'service' && (
        <>
          {!service && <T>Tambahkan produk jasa aktif di Katalog terlebih dahulu.</T>}
          {data.services.map((s, i) => (
            <Choice
              key={s.variant}
              selected={index === i}
              label={s.name + ' · ' + s.sku}
              onPress={() => {
                pick(i);
              }}
            />
          ))}
          {service && (
            <>
              <Field label="Uraian jasa" maxLength={160} value={reason} onChangeText={describe} />
              <Field
                label="Harga satuan"
                keyboardType="number-pad"
                maxLength={13}
                value={amount}
                onChangeText={(v) => {
                  edit(digits(v));
                }}
              />
              <Button
                label="Tambah ke keranjang"
                disabled={!reason.trim() || !Number(amount)}
                onPress={() => {
                  sale.dispatch({
                    type: 'incidental',
                    line: {
                      id: uuidv7(),
                      variant: service.variant,
                      unit: service.unit,
                      name: reason.trim(),
                      sku: service.sku,
                      unitCode: service.code,
                      price: amount,
                      quantity: '1',
                      factor: '1',
                      incidental: reason.trim(),
                      discount: { kind: 'amount', value: '0' },
                    },
                  });
                  close();
                }}
              />
            </>
          )}
        </>
      )}
      {mode === 'delivery' && (
        <>
          {!item && <T>Tidak ada barang menunggu penyerahan.</T>}
          {data.deliveries.map((d, i) => (
            <Choice
              key={d.lineId}
              disabled={busy}
              selected={index === i}
              label={d.receipt + ' · ' + d.name}
              onPress={() => {
                pick(i);
                count('1');
                deliveryId.current = '';
              }}
            />
          ))}
          {item && (
            <>
              <KV k="Sisa barang" v={item.remaining + ' ' + item.unit} />
              <Field
                label="Serahkan sekarang"
                keyboardType="decimal-pad"
                value={qty}
                disabled={busy}
                onChangeText={(v) => {
                  count(v.replace(',', '.'));
                  deliveryId.current = '';
                }}
              />
              <Button
                label="Konfirmasi penyerahan"
                busy={busy}
                disabled={
                  !/^\d+(\.\d{1,6})?$/.test(qty) ||
                  Number(qty) <= 0 ||
                  Number(qty) > Number(item.remaining)
                }
                onPress={() => void submit()}
              />
            </>
          )}
        </>
      )}
      {extra && policy && (
        <>
          <T weight={700}>
            Insentif langsung · {policy.limit ? money(policy.limit) : 'Tanpa batas nominal'}
            {policy.percent ? ' · maks ' + policy.percent + '%' : ''}
          </T>
          <Field label="Penerima" value={recipient} onChangeText={name} maxLength={250} />
          <Field label="Alasan" value={reason} onChangeText={describe} maxLength={250} />
          <Field
            label="Nominal"
            keyboardType="number-pad"
            value={amount}
            onChangeText={(v) => {
              edit(digits(v));
            }}
            maxLength={13}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Choice
              label="Kas keluar"
              selected={!bank}
              onPress={() => {
                transfer(false);
              }}
            />
            <Choice
              label="Transfer"
              selected={bank}
              onPress={() => {
                transfer(true);
              }}
            />
          </View>
          <Proof
            reg={reg}
            permissionPrompt={permissionPrompt}
            label="Bukti pembayaran insentif"
            value={proofId}
            uploaded={proof}
          />
          <Choice
            label="Mewakili organisasi"
            selected={org}
            onPress={() => {
              represent(!org);
            }}
          />
          {org && (
            <Proof
              reg={reg}
              permissionPrompt={permissionPrompt}
              label="Persetujuan organisasi"
              value={consent}
              uploaded={attach}
            />
          )}
          {policy.requireSupervisor && (
            <>
              <Field label="Kode supervisor" value={code} onChangeText={supervisor} />
              <Field
                label="PIN supervisor"
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                value={pin}
                onChangeText={secret}
              />
            </>
          )}
        </>
      )}
      {(extra || mode === 'advance') && (
        <>
          <KV k="Terima tunai pas" v={money(total)} />
          {!extra && (
            <T>Stok dan omzet dicatat saat barang diserahkan melalui Jasa &amp; penyerahan.</T>
          )}
          <Button
            label="Konfirmasi tunai diterima"
            busy={busy}
            disabled={!canSubmit || !Number(total)}
            onPress={() => void submit()}
          />
        </>
      )}
      <Message text={issue} danger />
      <Button tone="secondary" disabled={busy} label="Kembali" onPress={close} />
    </>
  );
}
