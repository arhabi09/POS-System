import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  purchaseQuoteSchema,
  receivingSchema,
  type PurchaseQuote,
  type Receiving,
} from '@pos/contracts';
import { PackageCheck, Plus, RefreshCw, Trash2, TriangleAlert } from 'lucide-react-native';
import {
  Button,
  Card,
  Choice,
  Field,
  KV,
  List,
  Message,
  Note,
  Row,
  SearchBox,
  SelectField,
  T,
} from '../ui/kit';
import { PageHead } from '../ui/bars';
import { Sheet } from '../ui/overlays';
import { PhotoField } from '../ui/PhotoField';
import { ScanButton } from '../ui/Scanner';
import { useUi } from '../ui/theme';
import { amount as plain, money } from '../ui/format';
import { Denied, request } from '../terminal';
import { meta, setMeta } from '../sales/db';
import { jakartaDate, type Register } from '../sales/register';
import { uuidv7 } from '../sales/uuid';
import { UnknownBarcode } from '../sell/UnknownBarcode';
import {
  addUnit,
  blocked,
  draftProblem,
  emptyDraft,
  findUnit,
  lineProblem,
  purchaseBody,
  rupiah,
  type Problem,
  type ReceivingDraft,
  type ReceivingLine,
  type ReceivingUnit,
} from '../receiving';

const path = 'identity/cashier/purchasing';
type Tr = (id: string, en: string) => string;
const payments = (tr: Tr) =>
  [
    ['', 'Tempo'],
    ['cash', tr('Tunai laci', 'Drawer cash')],
    ['bank', 'Transfer'],
    ['giro', 'Giro'],
    ['wallet', 'E-wallet'],
  ] as const;
const explain = (tr: Tr): Record<Problem, string> => ({
  supplier: tr('Pilih pemasok.', 'Choose a supplier.'),
  number: tr('Isi nomor dokumen.', 'Enter the document number.'),
  date: tr('Tanggal terima tidak sah atau setelah hari ini.', 'Invalid or future received date.'),
  due: tr('Tanggal jatuh tempo tidak sah.', 'Invalid due date.'),
  lines: tr('Tambahkan minimal satu barang.', 'Add at least one item.'),
  quantity: tr('Periksa jumlah barang.', 'Check the item quantity.'),
  price: tr('Isi harga beli.', 'Enter the purchase price.'),
  received: tr(
    'Jumlah datang harus lebih dari nol dan tidak melebihi jumlah beli ditambah bonus.',
    'Arrived quantity must be above zero and within bought plus bonus.',
  ),
  condition: tr(
    'Jumlah rusak tidak boleh melebihi barang yang datang.',
    'Damaged quantity cannot exceed what arrived.',
  ),
  discount: tr('Diskon melebihi nilai barang.', 'Discount exceeds the value.'),
  weight: tr('Isi berat total tiap barang.', 'Enter the total weight of each item.'),
  manual: tr(
    'Total alokasi harus sama dengan ongkir dan bongkar muat.',
    'Allocations must equal freight and handling.',
  ),
});

/**
 * Barang masuk dari pemasok. Belum ada frame ponsel, jadi isi mengikuti frame dashboard
 * "Pembelian · Penerimaan barang" dan susunannya mengikuti "Stok — Terima transfer — Ponsel".
 */
export function Receive({
  reg,
  permissions,
  permissionPrompt,
  onBack,
  onDenied,
}: {
  reg: Register;
  permissions: string[];
  permissionPrompt: (open: boolean) => void;
  onBack: () => void;
  onDenied: () => void;
}) {
  const { tr } = useUi();
  const { db, token, did } = reg;
  const today = jakartaDate();
  // Draf berisi harga beli, maka disimpan terpisah untuk tiap petugas.
  const slot = 'receiving:' + (reg.server?.cashier ?? '');
  const [data, setData] = useState<Receiving>();
  const [draft, setDraft] = useState<ReceivingDraft>();
  const [quote, setQuote] = useState<PurchaseQuote>();
  const [busy, setBusy] = useState(!!token);
  const [error, fail] = useState('');
  const [done, setDone] = useState('');
  const [sheet, setSheet] = useState<'supplier' | 'item'>();
  const [editing, edit] = useState('');
  const [unknown, setUnknown] = useState('');
  const alive = useRef(true);

  const load = async () => {
    const next = receivingSchema.parse(await request(path, undefined, token, did));
    if (alive.current) setData(next);
    return next;
  };
  const caught = (e: unknown) => {
    if (!alive.current) return;
    if (e instanceof Denied && e.status === 401) onDenied();
    else
      fail(
        e instanceof Denied
          ? e.message
          : tr('Periksa koneksi lalu coba lagi.', 'Check the connection and retry.'),
      );
  };
  const open = () =>
    load()
      .catch(caught)
      .finally(() => {
        if (alive.current) setBusy(false);
      });
  useEffect(() => {
    alive.current = true;
    if (db)
      void meta(db, slot)
        .then((saved) => {
          if (alive.current)
            setDraft(saved ? (JSON.parse(saved) as ReceivingDraft) : emptyDraft(uuidv7()));
        })
        .catch(() => {
          if (alive.current) setDraft(emptyDraft(uuidv7()));
        });
    if (token) void open();
    return () => {
      alive.current = false;
    };
    // Dimuat sekali saat layar dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const store = async (next: ReceivingDraft) => {
    setDraft(next);
    if (db) await setMeta(db, slot, JSON.stringify(next));
  };
  const change = (patch: Partial<ReceivingDraft>) => {
    if (!draft) return;
    setQuote(undefined);
    fail('');
    setDone('');
    void store({ ...draft, ...patch }).catch(() => undefined);
  };
  const add = (u: ReceivingUnit) => {
    if (!draft) return;
    const next = addUnit(draft.lines, u, uuidv7());
    change({ lines: next.lines });
    setSheet(undefined);
    if (next.added) edit(next.key);
  };
  const scanned = (code: string) => {
    setUnknown('');
    const hit = data && findUnit(data.units, code);
    if (hit) add(hit);
    else if (reg.server?.retail) setUnknown(code.trim());
    else fail(tr('Barcode tidak ditemukan.', 'Barcode not found.'));
  };

  const check = async () => {
    if (!draft) return;
    const problem = draftProblem(draft, today);
    if (problem) {
      fail(explain(tr)[problem]);
      return;
    }
    fail('');
    setBusy(true);
    try {
      const result = purchaseQuoteSchema.parse(
        await request(path + '/preview', purchaseBody(draft, today), token, did),
      );
      if (alive.current) setQuote(result);
    } catch (e) {
      caught(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  /** Simpan perintah persis sebelum dikirim, supaya kirim ulang tidak menggandakan stok. */
  const send = async () => {
    if (!draft) return;
    const body = draft.sent ?? purchaseBody(draft, today, quote?.ack);
    const number = draft.number.trim();
    fail('');
    setBusy(true);
    try {
      await store({ ...draft, sent: body });
      await request(path, body, token, did);
    } catch (e) {
      // Penolakan yang jelas berarti tidak ada yang tersimpan. Selain itu hasilnya belum pasti.
      if (e instanceof Denied && e.status < 500 && e.status !== 401) {
        await store({ ...draft, sent: undefined }).catch(() => undefined);
        setQuote(undefined);
      }
      caught(e);
      if (alive.current) setBusy(false);
      return;
    }
    await store(emptyDraft(uuidv7())).catch(() => undefined);
    if (alive.current) {
      setQuote(undefined);
      setDone(number);
      setBusy(false);
    }
    await load().catch(() => undefined);
    if (db) await reg.sync(db).catch(() => undefined);
  };

  const head = (
    <PageHead
      title={tr('Barang masuk', 'Goods receipt')}
      sub={tr('Pembelian langsung dari pemasok', 'Direct purchase from a supplier')}
      onBack={
        quote && !busy
          ? () => {
              setQuote(undefined);
            }
          : onBack
      }
    />
  );
  const page = { padding: 16, gap: 14 } as const;
  if (!token)
    return (
      <ScrollView contentContainerStyle={page}>
        {head}
        <Message
          text={tr(
            'Barang masuk butuh koneksi. Masuk online lalu buka lagi. Draf tetap tersimpan.',
            'Goods receipt needs a connection. Sign in online and reopen. The draft is kept.',
          )}
        />
      </ScrollView>
    );
  if (!data || !draft)
    return (
      <ScrollView contentContainerStyle={page}>
        {head}
        <Message danger={!busy} text={busy ? tr('Memuat…', 'Loading…') : error} />
        {!busy && (
          <Button
            tone="secondary"
            icon={RefreshCw}
            label={tr('Coba lagi', 'Try again')}
            onPress={() => {
              fail('');
              setBusy(true);
              void open();
            }}
          />
        )}
      </ScrollView>
    );
  const supplier = data.suppliers.find((s) => s.id === draft.supplier);
  const unitOf = (l: ReceivingLine) =>
    data.units.find((u) => u.variant === l.variant && u.unit === l.unit);
  const nameOf = (variant: string) => data.units.find((u) => u.variant === variant)?.name ?? '—';

  if (draft.sent)
    return (
      <ScrollView contentContainerStyle={page}>
        {head}
        <Note
          icon={TriangleAlert}
          tint="status.warning.soft"
          color="status.warning"
          text={tr(
            `Dokumen ${draft.number.trim()} sudah dikirim, tetapi belum ada konfirmasi. Kirim ulang aman dan tidak menambah stok dua kali.`,
            `Document ${draft.number.trim()} was sent without confirmation. Resending is safe and will not add stock twice.`,
          )}
        />
        <Message danger text={error} />
        <Button
          busy={busy}
          icon={RefreshCw}
          label={tr('Kirim ulang', 'Resend')}
          onPress={() => {
            void send();
          }}
        />
      </ScrollView>
    );
  if (quote)
    return (
      <ScrollView contentContainerStyle={page}>
        {head}
        <Confirm
          quote={quote}
          draft={draft}
          supplier={supplier?.name ?? ''}
          nameOf={nameOf}
          baseOf={(v) => data.units.find((u) => u.variant === v)?.base ?? ''}
          reason={blocked(
            quote,
            permissions.includes('staff.manage'),
            permissions.includes('purchasing.approve'),
          )}
          busy={busy}
          error={error}
          onSend={() => {
            void send();
          }}
          onEdit={() => {
            setQuote(undefined);
          }}
        />
      </ScrollView>
    );

  const direct = draft.type === 'direct';
  const line = draft.lines.find((l) => l.key === editing);
  return (
    <ScrollView contentContainerStyle={page} keyboardShouldPersistTaps="handled">
      {head}
      {!!done && (
        <Note
          icon={PackageCheck}
          tint="status.success.soft"
          color="status.success"
          text={tr(
            `Dokumen ${done} tersimpan. Stok sudah bertambah.`,
            `${done} saved. Stock added.`,
          )}
        />
      )}
      <Label text={tr('PEMASOK & DOKUMEN', 'SUPPLIER & DOCUMENT')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Choice
          label={tr('Faktur + barang', 'Invoice + goods')}
          selected={direct}
          onPress={() => {
            change({ type: 'direct', lines: draft.lines.map((l) => ({ ...l, link: '' })) });
          }}
        />
        <Choice
          label={tr('Barang dulu / susulan', 'Goods first / follow-up')}
          selected={!direct}
          onPress={() => {
            change({
              type: 'receipt',
              pay: '',
              due: '',
              lines: draft.lines.map((l) => ({ ...l, received: '' })),
            });
          }}
        />
      </View>
      <SelectField
        label={tr('Pemasok', 'Supplier')}
        value={supplier?.name ?? tr('Pilih pemasok', 'Choose supplier')}
        onPress={() => {
          setSheet('supplier');
        }}
      />
      <Field
        label={
          direct ? tr('No. faktur', 'Invoice no.') : tr('No. surat jalan', 'Delivery note no.')
        }
        maxLength={160}
        value={draft.number}
        onChangeText={(number) => {
          change({ number });
        }}
      />
      {direct && (
        <Field
          label={tr('No. surat jalan (opsional)', 'Delivery note no. (optional)')}
          maxLength={160}
          value={draft.delivery}
          onChangeText={(delivery) => {
            change({ delivery });
          }}
        />
      )}
      <Label text={tr('SIMPAN KE', 'STORE IN')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['store', 'warehouse'] as const).map((l) => (
          <Choice
            key={l}
            label={l === 'store' ? tr('Toko', 'Store') : tr('Gudang', 'Warehouse')}
            selected={draft.location === l}
            onPress={() => {
              change({ location: l });
            }}
          />
        ))}
      </View>
      <Field
        label={tr('Tanggal terima (kosong = hari ini)', 'Received date (blank = today)')}
        placeholder={today}
        maxLength={10}
        value={draft.received}
        onChangeText={(received) => {
          change({ received });
        }}
      />
      {!!draft.received && draft.received < today && (
        <Message
          text={tr(
            'Stok dan jurnal dicatat pada tanggal itu. HPP sejak tanggal tersebut dihitung ulang.',
            'Stock and journals use that date. Cost of goods since then is recalculated.',
          )}
        />
      )}

      <Label text={tr('BARANG', 'ITEMS')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button
            tone="secondary"
            icon={Plus}
            height={52}
            label={tr('Tambah barang', 'Add item')}
            onPress={() => {
              setSheet('item');
            }}
          />
        </View>
        <ScanButton onCode={scanned} onDenied={fail} permissionPrompt={permissionPrompt} />
      </View>
      {draft.lines.length > 0 && (
        <List>
          {draft.lines.map((l, i) => {
            const u = unitOf(l);
            const problem = lineProblem(l, draft);
            return (
              <Row
                key={l.key}
                first={i === 0}
                title={u?.name ?? tr('Barang tidak tersedia', 'Item unavailable')}
                sub={`${l.quantity} ${u?.code ?? ''}${l.bonus ? ` + ${l.bonus} bonus` : ''} · ${
                  l.price ? money(l.price) : tr('isi harga beli', 'enter price')
                }`}
                value={
                  l.price
                    ? money(Number(l.quantity.replace(',', '.') || 0) * Number(l.price))
                    : undefined
                }
                onPress={() => {
                  edit(l.key);
                }}
              >
                {problem && problem !== 'price' && <Message danger text={explain(tr)[problem]} />}
              </Row>
            );
          })}
        </List>
      )}

      <Label text={tr('BIAYA & PEMBAYARAN', 'COSTS & PAYMENT')} />
      <DiscountField
        label={tr('Diskon dokumen', 'Document discount')}
        value={draft.discount}
        onChange={(discount) => {
          change({ discount });
        }}
      />
      <Money
        label={tr('Ongkir', 'Freight')}
        value={draft.freight}
        onChange={(freight) => {
          change({ freight });
        }}
      />
      <Money
        label={tr('Bongkar muat', 'Handling')}
        value={draft.handling}
        onChange={(handling) => {
          change({ handling });
        }}
      />
      {Number(draft.freight || 0) + Number(draft.handling || 0) > 0 && (
        <>
          <T weight={600}>{tr('Bagi biaya menurut', 'Allocate costs by')}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                ['value', tr('Nilai', 'Value')],
                ['quantity', tr('Jumlah', 'Quantity')],
                ['weight', tr('Berat', 'Weight')],
                ['manual', 'Manual'],
              ] as const
            ).map(([basis, label]) => (
              <Choice
                key={basis}
                label={label}
                selected={draft.basis === basis}
                onPress={() => {
                  change({ basis });
                }}
              />
            ))}
          </View>
        </>
      )}
      {direct && (
        <>
          <T weight={600}>{tr('Pembayaran', 'Payment')}</T>
          {permissions.includes('suppliers.pay') ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {payments(tr).map(([pay, label]) => (
                <View key={label} style={{ flexBasis: '30%', flexGrow: 1 }}>
                  <Choice
                    label={label}
                    selected={draft.pay === pay}
                    onPress={() => {
                      change({ pay });
                    }}
                  />
                </View>
              ))}
            </View>
          ) : (
            <Message
              text={tr(
                'Dicatat sebagai utang tempo. Pembayaran butuh izin membayar pemasok.',
                'Recorded as payable. Paying needs supplier payment permission.',
              )}
            />
          )}
          {draft.pay === 'cash' && (
            <Message
              text={tr(
                'Kas laci shift ini berkurang sebesar total pembelian.',
                'This shift’s drawer cash decreases by the purchase total.',
              )}
            />
          )}
          {!draft.pay && (
            <Field
              label={tr('Jatuh tempo (kosong = termin pemasok)', 'Due date (blank = terms)')}
              placeholder={
                supplier ? `${String(supplier.terms)} ${tr('hari', 'days')}` : 'YYYY-MM-DD'
              }
              maxLength={10}
              value={draft.due}
              onChangeText={(due) => {
                change({ due });
              }}
            />
          )}
          <PhotoField
            label={tr('Foto faktur', 'Invoice photo')}
            file={draft.invoiceFile}
            onFile={(invoiceFile) => {
              change({ invoiceFile });
            }}
            token={token}
            device={did}
            permissionPrompt={permissionPrompt}
          />
        </>
      )}
      <PhotoField
        label={tr('Foto surat jalan', 'Delivery note photo')}
        file={draft.deliveryFile}
        onFile={(deliveryFile) => {
          change({ deliveryFile });
        }}
        token={token}
        device={did}
        permissionPrompt={permissionPrompt}
      />
      <Message danger text={error} />
      <Button
        busy={busy}
        label={tr('Periksa harga & total', 'Check prices & total')}
        onPress={() => {
          void check();
        }}
      />
      {(draft.lines.length > 0 || !!draft.number) && (
        <Button
          tone="ghost"
          label={tr('Kosongkan draf', 'Clear draft')}
          disabled={busy}
          onPress={() => {
            change(emptyDraft(uuidv7()));
          }}
        />
      )}
      {data.recent.length > 0 && (
        <>
          <Label text={tr('PENERIMAAN TERAKHIR', 'RECENT RECEIPTS')} />
          <List>
            {data.recent.map((r, i) => (
              <Row
                key={r.id}
                first={i === 0}
                title={r.number}
                sub={`${r.supplier} · ${r.date} · ${r.actor}`}
                value={money(r.total)}
              />
            ))}
          </List>
        </>
      )}

      <SupplierSheet
        open={sheet === 'supplier'}
        list={data.suppliers}
        onClose={() => {
          setSheet(undefined);
        }}
        onPick={(id) => {
          change({ supplier: id, lines: draft.lines.map((l) => ({ ...l, link: '' })) });
          setSheet(undefined);
        }}
        onCreate={async (body) => {
          await request(path, body, token, did);
          await load();
        }}
        onDenied={onDenied}
      />
      <ItemSheet
        open={sheet === 'item'}
        units={data.units}
        onClose={() => {
          setSheet(undefined);
        }}
        onPick={add}
        onCode={(code) => {
          setSheet(undefined);
          scanned(code);
        }}
      />
      <Sheet
        open={!!line}
        title={line ? nameOf(line.variant) : undefined}
        onClose={() => {
          edit('');
        }}
      >
        {line && (
          <LineEditor
            line={line}
            draft={draft}
            data={data}
            onChange={(patch) => {
              change({
                lines: draft.lines.map((l) => (l.key === line.key ? { ...l, ...patch } : l)),
              });
            }}
            onRemove={() => {
              change({ lines: draft.lines.filter((l) => l.key !== line.key) });
              edit('');
            }}
            onDone={() => {
              edit('');
            }}
          />
        )}
      </Sheet>
      {!!unknown && (
        <UnknownBarcode
          key={unknown}
          code={unknown}
          reg={reg}
          close={() => {
            setUnknown('');
          }}
          retry={scanned}
          permissionPrompt={permissionPrompt}
          onSaved={() => {
            const code = unknown;
            void load()
              .then((next) => {
                const hit = findUnit(next.units, code);
                if (hit && alive.current) add(hit);
              })
              .catch(caught);
          }}
        />
      )}
    </ScrollView>
  );
}

function Label({ text }: { text: string }) {
  return (
    <T size={12} weight={700} color="text.muted" style={{ marginTop: 4 }}>
      {text}
    </T>
  );
}
function Money({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <Field
      label={`${label} (Rp)`}
      placeholder="0"
      keyboardType="number-pad"
      value={value ? plain(value) : ''}
      onChangeText={(text) => {
        onChange(rupiah(text));
      }}
    />
  );
}
function DiscountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReceivingDraft['discount'];
  onChange: (next: ReceivingDraft['discount']) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <Field
          label={label}
          placeholder="0"
          keyboardType="number-pad"
          value={value.value ? plain(value.value) : ''}
          onChangeText={(text) => {
            onChange({ ...value, value: rupiah(text) });
          }}
        />
      </View>
      <View style={{ width: 112, flexDirection: 'row', gap: 6 }}>
        {(['amount', 'percent'] as const).map((kind) => (
          <Choice
            key={kind}
            height={52}
            label={kind === 'amount' ? 'Rp' : '%'}
            selected={value.kind === kind}
            onPress={() => {
              onChange({ ...value, kind });
            }}
          />
        ))}
      </View>
    </View>
  );
}

function LineEditor({
  line,
  draft,
  data,
  onChange,
  onRemove,
  onDone,
}: {
  line: ReceivingLine;
  draft: ReceivingDraft;
  data: Receiving;
  onChange: (patch: Partial<ReceivingLine>) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { tr } = useUi();
  const [more, setMore] = useState(
    !!(line.received || line.damaged || line.rejected || line.discount.value),
  );
  const units = data.units.filter((u) => u.variant === line.variant);
  const waiting = data.waiting.filter(
    (w) => w.supplier === draft.supplier && w.variant === line.variant,
  );
  const base = units[0]?.base ?? '';
  const code = units.find((u) => u.unit === line.unit)?.code ?? tr('satuan', 'unit');
  const count = (
    label: string,
    key: 'quantity' | 'bonus' | 'received' | 'damaged' | 'rejected' | 'weight',
    placeholder = '0',
  ) => (
    <Field
      label={label}
      placeholder={placeholder}
      keyboardType="decimal-pad"
      maxLength={20}
      value={line[key]}
      onChangeText={(text) => {
        onChange({ [key]: text });
      }}
    />
  );
  const problem = lineProblem(line, draft);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {units.map((u) => (
          <View key={u.unit} style={{ flexBasis: '45%', flexGrow: 1 }}>
            <Choice
              label={u.factor === '1' ? u.code : `${u.code} (${u.factor} ${u.base})`}
              selected={u.unit === line.unit}
              onPress={() => {
                onChange({ unit: u.unit });
              }}
            />
          </View>
        ))}
      </View>
      {count(
        draft.type === 'direct'
          ? tr('Jumlah dibeli', 'Quantity bought')
          : tr('Jumlah datang tanpa bonus', 'Arrived, excluding bonus'),
        'quantity',
      )}
      <Money
        label={tr(`Harga beli per ${code}`, `Purchase price per ${code}`)}
        value={line.price}
        onChange={(price) => {
          onChange({ price });
        }}
      />
      {count('Bonus', 'bonus')}
      {draft.basis === 'weight' && count(tr('Berat total (kg)', 'Total weight (kg)'), 'weight')}
      {draft.basis === 'manual' && (
        <Money
          label={tr('Alokasi biaya', 'Allocated cost')}
          value={line.manual}
          onChange={(manual) => {
            onChange({ manual });
          }}
        />
      )}
      {draft.type === 'receipt' && waiting.length > 0 && (
        <>
          <T weight={600}>{tr('Kiriman dari faktur', 'Delivery for invoice')}</T>
          <List>
            {[{ id: '', number: '', position: 0, remaining: '' }, ...waiting].map((w, i) => (
              <Row
                key={w.id || 'later'}
                first={i === 0}
                selected={line.link === w.id}
                title={w.id ? w.number : tr('Cocokkan nanti', 'Match later')}
                sub={w.id ? `${tr('Sisa', 'Remaining')} ${w.remaining} ${base}` : undefined}
                onPress={() => {
                  onChange({ link: w.id });
                }}
              />
            ))}
          </List>
        </>
      )}
      {more ? (
        <>
          {draft.type === 'direct' &&
            count(
              tr('Datang termasuk bonus (kosong = semua)', 'Arrived incl. bonus (blank = all)'),
              'received',
              tr('Semua', 'All'),
            )}
          {count(tr('Rusak dari yang datang', 'Damaged among arrived'), 'damaged')}
          {count(tr('Ditolak (tidak masuk stok)', 'Rejected (not stocked)'), 'rejected')}
          <DiscountField
            label={tr('Diskon barang', 'Item discount')}
            value={line.discount}
            onChange={(discount) => {
              onChange({ discount });
            }}
          />
        </>
      ) : (
        <Button
          tone="ghost"
          height={44}
          label={tr('Kiriman sebagian, rusak, diskon', 'Partial, damaged, discount')}
          onPress={() => {
            setMore(true);
          }}
        />
      )}
      {line.price !== '' && problem && <Message danger text={explain(tr)[problem]} />}
      <Button label={tr('Selesai', 'Done')} onPress={onDone} />
      <Button
        tone="ghost"
        icon={Trash2}
        label={tr('Hapus barang', 'Remove item')}
        onPress={onRemove}
      />
    </>
  );
}

function ItemSheet({
  open,
  units,
  onClose,
  onPick,
  onCode,
}: {
  open: boolean;
  units: ReceivingUnit[];
  onClose: () => void;
  onPick: (u: ReceivingUnit) => void;
  onCode: (code: string) => void;
}) {
  const { tr } = useUi();
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const found = units.filter(
    (u) =>
      !words ||
      u.name.toLowerCase().includes(words) ||
      u.sku.toLowerCase().includes(words) ||
      u.barcodes.includes(query.trim()),
  );
  return (
    <Sheet open={open} onClose={onClose} title={tr('Tambah barang', 'Add item')}>
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder={tr('Nama, SKU atau barcode', 'Name, SKU or barcode')}
        onSubmit={() => {
          // Enter dari scanner atau ketikan barcode lengkap. Pencarian nama tetap memilih dari daftar.
          const code = query.trim();
          if (!findUnit(units, code) && (found.length > 0 || !/^\d{4,}$/.test(code))) return;
          setQuery('');
          onCode(code);
        }}
      />
      {found.length ? (
        <List>
          {found.slice(0, 40).map((u, i) => (
            <Row
              key={u.variant + u.unit}
              first={i === 0}
              title={u.name}
              sub={`${u.sku} · ${u.factor === '1' ? u.code : `${u.code} (${u.factor} ${u.base})`}`}
              onPress={() => {
                setQuery('');
                onPick(u);
              }}
            />
          ))}
        </List>
      ) : (
        <Message text={tr('Barang tidak ditemukan.', 'No items found.')} />
      )}
      {found.length > 40 && (
        <Message text={tr('Ketik nama untuk mempersempit.', 'Type a name to narrow down.')} />
      )}
    </Sheet>
  );
}

function SupplierSheet({
  open,
  list,
  onClose,
  onPick,
  onCreate,
  onDenied,
}: {
  open: boolean;
  list: Receiving['suppliers'];
  onClose: () => void;
  onPick: (id: string) => void;
  onCreate: (body: { supplier: string } & Record<string, unknown>) => Promise<void>;
  onDenied: () => void;
}) {
  const { tr } = useUi();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', phone: '', terms: '' });
  // ID tetap selama formulir terbuka supaya percobaan ulang tidak membuat pemasok ganda.
  const [ids, setIds] = useState(() => ({ id: uuidv7(), supplier: uuidv7() }));
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const found = list.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  const field = (key: keyof typeof form, label: string, numeric = false) => (
    <Field
      label={label}
      maxLength={key === 'terms' ? 4 : 160}
      keyboardType={numeric ? 'number-pad' : 'default'}
      value={form[key]}
      onChangeText={(text) => {
        setForm({ ...form, [key]: numeric ? text.replace(/\D/g, '') : text });
      }}
    />
  );
  const save = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      fail(tr('Isi nama dan kode pemasok.', 'Enter the supplier name and code.'));
      return;
    }
    fail('');
    setBusy(true);
    try {
      await onCreate({
        type: 'supplier',
        ...ids,
        name: form.name.trim(),
        code: form.code.trim(),
        phone: form.phone.trim(),
        terms: Number(form.terms || 0),
      });
      const made = ids.supplier;
      setIds({ id: uuidv7(), supplier: uuidv7() });
      setForm({ name: '', code: '', phone: '', terms: '' });
      setAdding(false);
      onPick(made);
    } catch (e) {
      if (e instanceof Denied && e.status === 401) onDenied();
      else
        fail(
          e instanceof Denied
            ? e.message
            : tr('Periksa koneksi lalu coba lagi.', 'Check the connection and retry.'),
        );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={adding ? tr('Tambah pemasok', 'Add supplier') : tr('Pilih pemasok', 'Choose supplier')}
    >
      {adding ? (
        <>
          {field('name', tr('Nama pemasok', 'Supplier name'))}
          {field('code', tr('Kode, misalnya SR', 'Code, e.g. SR'))}
          {field('phone', tr('Telepon (opsional)', 'Phone (optional)'), true)}
          {field('terms', tr('Termin bayar dalam hari', 'Payment terms in days'), true)}
          <Message danger text={error} />
          <Button
            busy={busy}
            label={tr('Simpan pemasok', 'Save supplier')}
            onPress={() => {
              void save();
            }}
          />
          <Button
            tone="ghost"
            disabled={busy}
            label={tr('Batal', 'Cancel')}
            onPress={() => {
              setAdding(false);
            }}
          />
        </>
      ) : (
        <>
          {list.length > 6 && (
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder={tr('Cari pemasok', 'Search suppliers')}
            />
          )}
          {found.length > 0 ? (
            <List>
              {found.slice(0, 40).map((s, i) => (
                <Row
                  key={s.id}
                  first={i === 0}
                  title={s.name}
                  sub={s.terms ? `Termin ${String(s.terms)} ${tr('hari', 'days')}` : undefined}
                  onPress={() => {
                    onPick(s.id);
                  }}
                />
              ))}
            </List>
          ) : (
            <Message text={tr('Belum ada pemasok yang cocok.', 'No matching supplier yet.')} />
          )}
          <Button
            tone="secondary"
            icon={Plus}
            label={tr('Tambah pemasok', 'Add supplier')}
            onPress={() => {
              setAdding(true);
            }}
          />
        </>
      )}
    </Sheet>
  );
}

function Confirm({
  quote,
  draft,
  supplier,
  nameOf,
  baseOf,
  reason,
  busy,
  error,
  onSend,
  onEdit,
}: {
  quote: PurchaseQuote;
  draft: ReceivingDraft;
  supplier: string;
  nameOf: (variant: string) => string;
  baseOf: (variant: string) => string;
  reason: ReturnType<typeof blocked>;
  busy: boolean;
  error: string;
  onSend: () => void;
  onEdit: () => void;
}) {
  const { tr } = useUi();
  const warned = quote.comparison.some((x) => x.warning);
  return (
    <>
      <Card>
        <KV k={tr('Pemasok', 'Supplier')} v={supplier} />
        <KV k={tr('Dokumen', 'Document')} v={draft.number.trim()} />
        <KV
          k={tr('Simpan ke', 'Store in')}
          v={draft.location === 'store' ? tr('Toko', 'Store') : tr('Gudang', 'Warehouse')}
        />
        {draft.type === 'direct' && (
          <KV
            k={tr('Pembayaran', 'Payment')}
            v={payments(tr).find(([pay]) => pay === draft.pay)?.[1] ?? 'Tempo'}
          />
        )}
      </Card>
      <List>
        {quote.lines.map((l, i) => {
          const before = quote.comparison.find((x) => x.variant === l.variant);
          const base = baseOf(l.variant);
          return (
            <Row
              key={String(i)}
              first={i === 0}
              title={nameOf(l.variant)}
              sub={`${tr('Masuk', 'In')} ${l.received}${l.received === l.quantity ? '' : ` / ${l.quantity}`} ${base} · ${money(l.effective)}/${base}${Number(l.fee) ? ` · ${tr('biaya', 'costs')} ${money(l.fee)}` : ''}`}
              value={money(l.amount)}
            >
              {before?.previous && (
                <Message
                  danger={before.warning}
                  text={`${tr('Harga lalu', 'Last price')} ${money(before.previous)} → ${money(before.effective)}`}
                />
              )}
            </Row>
          );
        })}
      </List>
      <Card>
        <KV strong k="Total" v={money(quote.total)} />
      </Card>
      {warned && (
        <Note
          icon={TriangleAlert}
          tint="status.warning.soft"
          color="status.warning"
          text={
            reason === 'price'
              ? tr(
                  'Harga naik di atas ambang. Hanya pemilik yang dapat mengonfirmasi. Draf ini tetap tersimpan.',
                  'Price rose above the limit. Only the owner can confirm. This draft is kept.',
                )
              : tr('Harga naik di atas ambang.', 'Price rose above the limit.')
          }
        />
      )}
      {reason === 'approval' && (
        <Note
          icon={TriangleAlert}
          tint="status.warning.soft"
          color="status.warning"
          text={tr(
            'Nominal memerlukan pemilik atau Admin berizin.',
            'This amount needs the owner or an authorized admin.',
          )}
        />
      )}
      <Message danger text={error} />
      <Button
        busy={busy}
        icon={PackageCheck}
        disabled={!!reason}
        label={
          warned && !reason
            ? tr('Setujui kenaikan & simpan', 'Approve increase & save')
            : tr('Simpan barang masuk', 'Save goods receipt')
        }
        onPress={onSend}
      />
      <Button tone="ghost" disabled={busy} label={tr('Ubah lagi', 'Edit again')} onPress={onEdit} />
    </>
  );
}
