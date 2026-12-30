import { useState, useRef } from 'react';
import { portionsFor } from '@pos/business-logic';
import { View, Pressable, useWindowDimensions } from 'react-native';
import { thermal, paper } from '../thermal';
import { printAsync } from 'expo-print';
import type { Bill, KitchenView, MenuItem, KitchenLine } from '@pos/contracts';
import { T, Field, Button, Choice, Card, KV, Message } from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { money } from '../ui/format';
import { request } from '../terminal';
import { uuidv7 } from '../sales/uuid';
import { addShiftEntries } from '../sales/db';
import type { Register } from '../sales/register';
const route = 'identity/cashier/fnb';
type Row = { variant: string; qty: number; options: string[]; note: string };
type Mode = 'tables' | 'menu' | 'modifier' | 'bill' | 'split' | 'cancel' | 'pay' | 'move';
const title = {
  tables: 'Jenis pesanan & denah meja',
  menu: 'Tambah pesanan',
  modifier: 'Pilih modifier',
  bill: 'Bill terbuka',
  split: 'Pisah bill',
  cancel: 'Batalkan pesanan',
  pay: 'Pembayaran tunai',
  move: 'Pindah atau gabung meja',
};
const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
const toggle = (list: string[], x: string) =>
  list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export async function printKitchen(b: Bill, tickets: string[] = [], copy = false, paid = false) {
  const blocks = (tickets.length ? tickets : ['']).map((ticket) => {
    const lines = b.items.filter((i) => !ticket || i.ticket === ticket);
    return (
      '<section><h2>' +
      escape(ticket ? (lines[0]?.station ?? 'Dapur') : paid ? 'LUNAS' : 'TAGIHAN') +
      (copy ? ' · SALINAN — JANGAN BUAT ULANG' : '') +
      '</h2>' +
      escape(
        [b.channel, b.table, b.reference, b.receipt ?? b.id.slice(-8), ticket.slice(-8)]
          .filter(Boolean)
          .join(' · '),
      ) +
      '<hr>' +
      lines
        .map(
          (i) =>
            '<p><b>' +
            String(i.qty) +
            ' × ' +
            escape(i.name) +
            '</b> ' +
            (ticket ? '' : money(i.total)) +
            '<br>' +
            escape([...i.options, i.note].filter(Boolean).join(' · ')) +
            '</p>',
        )
        .join('') +
      (ticket ? '' : '<hr>Total ' + money(b.total)) +
      '</section>'
    );
  });
  if ((await paper()).id) {
    const text = blocks
      .join('\n')
      .replace(/<(?:br|hr|\/h2|\/p)>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&');
    return thermal(text);
  }
  await printAsync({
    html:
      '<!doctype html><html><head><meta charset="utf-8"><style>body{font:16px monospace}section+section{break-before:page}</style></head><body>' +
      blocks.join('') +
      '</body></html>',
  });
}
function Tile({
  label,
  hint,
  onPress,
  disabled,
  selected,
}: {
  label: string;
  hint: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  const { width } = useWindowDimensions();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ width: width > 720 ? '23%' : '48%', opacity: disabled ? 0.55 : 1 }}
    >
      <Card
        tint={selected ? 'accent.soft' : 'bg.surface'}
        style={{ minHeight: 94, padding: 10, gap: 6 }}
      >
        <T weight={700} lines={2}>
          {label}
        </T>
        <T size={12} color="text.secondary">
          {hint}
        </T>
      </Card>
    </Pressable>
  );
}
function capacity(v: KitchenView, product: MenuItem, options: string[]) {
  try {
    return portionsFor(
      new Map(v.recipes.map((r) => [r.variant, r])),
      v.menu,
      product.variant,
      1,
      options,
      true,
    );
  } catch {
    return { capacity: 0, limit: '' };
  }
}
export function Kitchen({ reg, prepare }: { reg: Register; prepare: () => Promise<void> }) {
  const [visible, open] = useState(false),
    [mode, go] = useState<Mode>('tables'),
    [v, set] = useState<KitchenView>(),
    [message, show] = useState(''),
    [busy, lock] = useState(false);
  const [channel, kind] = useState('Makan'),
    [table, seat] = useState(''),
    [guests, people] = useState('2'),
    [reference, ref] = useState(''),
    [id, select] = useState(''),
    [cart, update] = useState<Row[]>([]),
    [product, pick] = useState<MenuItem>(),
    [qty, quantity] = useState('1'),
    [note, write] = useState(''),
    [options, choose] = useState<string[]>([]),
    [query, search] = useState('');
  const [checked, mark] = useState<string[]>([]),
    [amount, enter] = useState(''),
    [part, index] = useState(0),
    [last, created] = useState<string[]>([]);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const [paid, receipt] = useState<Bill>();
  const preview = v && product ? capacity(v, product, options) : undefined;
  const b = v?.bills.find((x) => x.id === id);
  const recipe = v?.recipes.find((r) => r.variant === product?.variant);
  const optionsFor = recipe?.mode === 'batch' ? [] : (recipe?.options ?? []);
  const extra = options.reduce(
    (sum, n) => sum + (optionsFor.find((x) => x.name === n)?.price ?? 0),
    0,
  );
  const recipeOf = (key: string) => v?.recipes.find((r) => r.variant === key);
  const info = (i: Row) =>
    (v?.menu.find((m) => m.variant === i.variant)?.name ?? '') + ' × ' + String(i.qty);
  const fetchView = () => request<KitchenView>(route, undefined, reg.token, reg.did);
  function home() {
    lock(true);
    open(true);
    go('tables');
    update([]);
    select('');
    show('');
    ref('');
    created([]);
    set(undefined);
    if (!reg.token) {
      show('Offline · Sambungkan kasir untuk memperbarui meja.');
      lock(false);
      return;
    }
    void fetchView()
      .then(set)
      .catch(() => {
        show('Gagal memuat meja. Periksa koneksi dan sesi kasir.');
      })
      .finally(() => {
        lock(false);
      });
  }
  function action(body: Record<string, unknown>) {
    if (busy || !reg.token) return;
    lock(true);
    show('');
    const payload = { ...body, bill: id, version: b?.version ?? 0 },
      key = JSON.stringify(payload);
    if (pending.current?.key !== key) pending.current = { key, id: uuidv7() };
    const keyId = pending.current.id;
    void (body.type === 'pay' || (body.type === 'send' && !b) ? prepare() : Promise.resolve())
      .then(() =>
        request<{ id: string; receipt?: string }>(
          route,
          { ...payload, id: keyId },
          reg.token,
          reg.did,
        ),
      )
      .then(async (result) => {
        // Bayar meja langsung ke server; catat di laci lokal agar kas seharusnya tetap benar saat offline.
        const share = b?.parts[part];
        if (body.type === 'pay' && b && share && reg.db)
          await addShiftEntries(reg.db, b.shift, [
            { id: result.id, kind: 'sale', amount: String(share.amount) },
          ]);
        pending.current = null;
        const view = await fetchView();
        const next = view.bills.find((x) => x.id === id);
        set(view);
        update([]);
        mark([]);
        enter('');
        write('');
        const added = next?.items.filter((x) => !b?.items.some((y) => y.id === x.id)) ?? [];
        created([...new Set(added.map((i) => i.ticket))]);
        if (next) {
          go('bill');
          if (added.length) show(String(added.length) + ' item baru terkirim.');
        } else {
          go('tables');
          if (body.type === 'pay' && b) {
            show(
              'Lunas · ' +
                (result.receipt ?? '') +
                ' · Kembali ' +
                money(Number(body.tendered) - (b.parts[part]?.amount ?? 0)),
            );
            if (result.receipt) receipt({ ...b, receipt: result.receipt });
            reg.run(reg.sync);
          } else show('Pesanan ditutup.');
        }
      })
      .catch((e: unknown) => {
        show(e instanceof Error ? e.message : 'Periksa koneksi dan muat ulang.');
      })
      .finally(() => {
        lock(false);
      });
  }
  function start(c: string, t = '') {
    kind(c);
    seat(t);
    select(uuidv7());
    update([]);
    search('');
    go('menu');
  }
  function existing(item: Bill) {
    select(item.id);
    seat(item.table);
    kind(item.channel);
    created([]);
    go('bill');
    show('');
  }
  function print(bill: Bill, ids: string[] = [], copy = false) {
    void printKitchen(bill, ids, copy).catch(() => {
      show('Cetak dibatalkan atau printer tidak tersedia.');
    });
  }
  const amountDue = b?.parts[part]?.amount ?? 0;
  return (
    <>
      <Button label="F&B · Meja & pesanan" height={48} tone="secondary" onPress={home} />
      <Sheet
        open={visible}
        onClose={() => {
          open(false);
        }}
        title={title[mode] + (mode !== 'tables' && table ? ' · ' + table : '')}
      >
        <Message text={message} danger={message.startsWith('Gagal')} />
        {busy && <T>Memuat…</T>}
        {!busy && !v && <Button label="Coba lagi" onPress={home} />}
        {v && !busy && (
          <>
            {mode === 'tables' && (
              <>
                {paid && (
                  <Button
                    label="Cetak struk lunas"
                    onPress={() => {
                      void printKitchen(paid, [], false, true).catch(() => {
                        show('Printer tidak tersedia.');
                      });
                    }}
                  />
                )}
                <View style={row}>
                  {['Makan', 'Bungkus', 'Ojol'].map((x) => (
                    <Choice
                      key={x}
                      label={x}
                      selected={x === channel}
                      onPress={() => {
                        kind(x);
                      }}
                    />
                  ))}
                </View>
                {channel === 'Makan' ? (
                  <>
                    <Field
                      label="Jumlah tamu"
                      keyboardType="numeric"
                      value={guests}
                      onChangeText={people}
                    />
                    <View style={row}>
                      {v.tables.map((t) => {
                        const bill = v.bills.find((x) => x.table === t.number);
                        return (
                          <Tile
                            key={t.number}
                            label={t.number + ' · ' + (bill ? money(bill.total) : t.status)}
                            hint={t.area + ' · ' + String(t.seats) + ' kursi'}
                            selected={!!bill}
                            disabled={!bill && !['Kosong', 'Dipesan'].includes(t.status)}
                            onPress={() => {
                              if (bill) existing(bill);
                              else start('Makan', t.number);
                            }}
                          />
                        );
                      })}
                    </View>
                    {!v.tables.length && <T>Belum ada meja. Atur denah di dashboard.</T>}
                  </>
                ) : (
                  <>
                    <Field
                      label={
                        channel === 'Ojol' ? 'Aplikasi & nomor pesanan' : 'Nama / nomor antrean'
                      }
                      value={reference}
                      onChangeText={ref}
                    />
                    <Button
                      label={'Pesanan ' + channel}
                      disabled={channel === 'Ojol' && !reference.trim()}
                      onPress={() => {
                        start(channel);
                      }}
                    />
                  </>
                )}
                {v.bills
                  .filter((x) => x.channel === channel && channel !== 'Makan')
                  .map((x) => (
                    <Button
                      key={x.id}
                      tone="secondary"
                      label={(x.table || x.reference || x.channel) + ' · ' + money(x.total)}
                      onPress={() => {
                        existing(x);
                      }}
                    />
                  ))}
              </>
            )}
            {mode === 'menu' && (
              <>
                <Field label="Cari produk" value={query} onChangeText={search} />
                {cart.map((i, n) => (
                  <Choice
                    key={n}
                    label={info(i) + ' · Hapus'}
                    selected={false}
                    onPress={() => {
                      update(cart.filter((_, k) => k !== n));
                    }}
                  />
                ))}
                {!!cart.length && (
                  <Button
                    label={'Kirim ke dapur & bar · ' + String(cart.length) + ' item baru'}
                    onPress={() => {
                      action({
                        type: 'send',
                        channel,
                        table: table || undefined,
                        guests: channel === 'Makan' ? Number(guests) : 1,
                        reference,
                        items: cart,
                      });
                    }}
                  />
                )}
                <View style={row}>
                  {v.menu
                    .filter(
                      (m) =>
                        m.sellable &&
                        (m.tracked || recipeOf(m.variant)) &&
                        (m.name + ' ' + m.sku).toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((m) => (
                      <Tile
                        key={m.variant}
                        disabled={
                          (m.capacity ?? m.available) <= 0 && !recipeOf(m.variant)?.options.length
                        }
                        label={m.name}
                        hint={
                          money(m.price) + ' · ' + String(m.capacity ?? m.available) + ' tersedia'
                        }
                        onPress={() => {
                          pick(m);
                          quantity('1');
                          write('');
                          choose([]);
                          go('modifier');
                        }}
                      />
                    ))}
                </View>
              </>
            )}
            {mode === 'modifier' && product && (
              <>
                <T>
                  {String(preview?.capacity ?? 0)} porsi tersedia ·{' '}
                  {preview?.limit || 'Bahan habis'}
                </T>
                <KV k={product.name} v={money(product.price + extra)} strong />
                {[...new Set(optionsFor.map((o) => o.group))].map((g) => {
                  const choices = optionsFor.filter((o) => o.group === g),
                    first = choices[0];
                  return (
                    <Card key={g}>
                      <T weight={700}>
                        {g} · {first?.required ? 'Wajib' : 'Opsional'} · maks {first?.max}
                      </T>
                      {choices.map((o) => (
                        <Choice
                          key={o.name}
                          label={
                            o.name +
                            ' +' +
                            money(o.price) +
                            ' × ' +
                            String(options.filter((x) => x === o.name).length)
                          }
                          selected={options.includes(o.name)}
                          onPress={() => {
                            const group = options.filter((n) => choices.some((y) => y.name === n));
                            if (o.max === 1)
                              choose([
                                ...options.filter((n) => !group.includes(n)),
                                ...(!options.includes(o.name) || o.required ? [o.name] : []),
                              ]);
                            else if (group.length >= o.max)
                              choose(options.filter((n) => n !== o.name));
                            else choose([...options, o.name]);
                          }}
                        />
                      ))}
                    </Card>
                  );
                })}
                <Field
                  label="Jumlah porsi"
                  value={qty}
                  keyboardType="numeric"
                  onChangeText={quantity}
                />
                <Field label="Catatan dapur" value={note} onChangeText={write} />
                <Button
                  label={'Tambah · ' + money(Number(qty) * (product.price + extra))}
                  disabled={
                    Number(qty) > (preview?.capacity ?? 0) ||
                    !Number.isInteger(Number(qty)) ||
                    Number(qty) < 1 ||
                    optionsFor.some(
                      (o) =>
                        o.required &&
                        !optionsFor.some((y) => y.group === o.group && options.includes(y.name)),
                    )
                  }
                  onPress={() => {
                    update([
                      ...cart,
                      { variant: product.variant, qty: Number(qty), options, note },
                    ]);
                    go('menu');
                    search('');
                  }}
                />
              </>
            )}
            {mode === 'bill' && b && (
              <>
                <KV k={b.channel + ' ' + b.reference} v={money(b.total)} strong />
                {last.length > 0 && (
                  <Button
                    label="Cetak tiket baru"
                    onPress={() => {
                      print(b, last);
                      created([]);
                    }}
                  />
                )}
                {[...new Set(b.items.map((i) => i.ticket))].map((ticket) => {
                  const lines = b.items.filter((i) => i.ticket === ticket),
                    first = lines[0];
                  if (!first) return null;
                  const status = (
                    { Terkirim: 'Disiapkan', Disiapkan: 'Siap', Siap: 'Disajikan' } as Record<
                      string,
                      string
                    >
                  )[first.status];
                  return (
                    <Card key={ticket}>
                      <T weight={700}>
                        {first.station} · {first.status} · {ticket.slice(-6)}
                      </T>
                      {lines.map((l) => (
                        <View key={l.id}>
                          <KV k={info(l)} v={money(l.total)} />
                          <T>{[...l.options, l.note].filter(Boolean).join(' · ')}</T>
                        </View>
                      ))}
                      <View style={row}>
                        {status && (
                          <Button
                            height={48}
                            label={status}
                            tone="secondary"
                            onPress={() => {
                              action({ type: 'ticket', ticket, status });
                            }}
                          />
                        )}
                        <Button
                          height={48}
                          tone="ghost"
                          label="Cetak ulang"
                          onPress={() => {
                            action({ type: 'ticket', ticket, status: 'Cetak ulang' });
                            print(b, [ticket], true);
                          }}
                        />
                      </View>
                    </Card>
                  );
                })}
                {b.parts.map((p, n) => (
                  <Button
                    key={n}
                    disabled={p.paid}
                    label={
                      (p.paid ? 'Lunas' : 'Bayar') + ' ' + String(n + 1) + ' · ' + money(p.amount)
                    }
                    onPress={() => {
                      index(n);
                      enter(String(p.amount));
                      go('pay');
                    }}
                  />
                ))}
                {b.parts.length === 1 && (
                  <Button
                    label="Tambah item"
                    tone="secondary"
                    onPress={() => {
                      search('');
                      go('menu');
                    }}
                  />
                )}
                <Button
                  label="Cetak tagihan"
                  tone="secondary"
                  onPress={() => {
                    print(b);
                  }}
                />
                {!b.parts.some((p) => p.paid) && (
                  <>
                    <Button
                      label="Pisah bill"
                      tone="secondary"
                      onPress={() => {
                        mark([]);
                        enter('');
                        go('split');
                      }}
                    />
                    {b.table && (
                      <Button
                        label="Pindah / gabung meja"
                        tone="secondary"
                        onPress={() => {
                          go('move');
                        }}
                      />
                    )}
                    <Button
                      label="Batalkan pesanan"
                      tone="danger"
                      onPress={() => {
                        mark([]);
                        write('');
                        go('cancel');
                      }}
                    />
                  </>
                )}
              </>
            )}
            {b &&
              mode === 'move' &&
              v.tables
                .filter((t) => t.number !== b.table)
                .map((t) => {
                  const other = v.bills.find((x) => x.table === t.number);
                  return (
                    <Button
                      key={t.number}
                      label={(other ? 'Gabung ' : 'Pindah ke ') + t.number}
                      tone="secondary"
                      onPress={() => {
                        action(
                          other
                            ? { type: 'merge', other: other.id, otherVersion: other.version }
                            : { type: 'move', table: t.number },
                        );
                      }}
                    />
                  );
                })}
            {b && (mode === 'split' || mode === 'cancel') && (
              <>
                <T>
                  {mode === 'split'
                    ? 'Pilih item untuk Bill 1. Sisanya masuk Bill 2.'
                    : 'Pilih item yang sudah dibuat untuk dicatat sebagai limbah.'}
                </T>
                {b.items.map((l: KitchenLine) => (
                  <Choice
                    key={l.id}
                    selected={checked.includes(l.id)}
                    label={info(l) + ' · ' + money(l.total)}
                    onPress={() => {
                      mark(toggle(checked, l.id));
                    }}
                  />
                ))}
                {mode === 'cancel' ? (
                  <>
                    <Field label="Alasan" value={note} onChangeText={write} />
                    <Button
                      label="Konfirmasi pembatalan"
                      tone="danger"
                      disabled={!note.trim()}
                      onPress={() => {
                        action({ type: 'cancel', reason: note, wasted: checked });
                      }}
                    />
                  </>
                ) : (
                  <>
                    <Button
                      label={
                        'Pisah per item · ' +
                        money(
                          b.items
                            .filter((i) => checked.includes(i.id))
                            .reduce((s, i) => s + i.total, 0),
                        )
                      }
                      disabled={!checked.length || checked.length === b.items.length}
                      onPress={() => {
                        action({
                          type: 'split',
                          method: 'items',
                          groups: [
                            checked,
                            b.items.filter((i) => !checked.includes(i.id)).map((i) => i.id),
                          ],
                        });
                      }}
                    />
                    <Field
                      label="Nominal Bill 1 atau jumlah bagian sama rata"
                      keyboardType="numeric"
                      value={amount}
                      onChangeText={enter}
                    />
                    <Button
                      label="Pisah nominal"
                      tone="secondary"
                      disabled={Number(amount) <= 0 || Number(amount) >= b.total}
                      onPress={() => {
                        action({
                          type: 'split',
                          method: 'amount',
                          amounts: [Number(amount), b.total - Number(amount)],
                        });
                      }}
                    />
                    <Button
                      label="Bagi rata"
                      tone="secondary"
                      disabled={Number(amount) < 2 || Number(amount) > 50}
                      onPress={() => {
                        action({ type: 'split', method: 'equal', count: Number(amount) });
                      }}
                    />
                  </>
                )}
              </>
            )}
            {b && mode === 'pay' && (
              <>
                <KV k="Total bagian" v={money(amountDue)} />
                <Field
                  label="Uang diterima"
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={enter}
                />
                <KV k="Kembali" v={money(Math.max(0, Number(amount) - amountDue))} />
                <Button
                  label="Konfirmasi tunai"
                  disabled={Number(amount) < amountDue}
                  onPress={() => {
                    action({ type: 'pay', part, tendered: Number(amount) });
                  }}
                />
              </>
            )}
            {mode !== 'tables' && (
              <Button
                label="Kembali"
                tone="ghost"
                onPress={() => {
                  if (mode === 'modifier') go('menu');
                  else if (mode !== 'bill' && b) go('bill');
                  else home();
                }}
              />
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
