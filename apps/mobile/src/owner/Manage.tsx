import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { type Billing, type Catalog, type Product } from '@pos/contracts';
import { Button, Card, Choice, Field, Message, Row, List, T } from '../ui/kit';
import { useUi } from '../ui/theme';
import { request, type Owner, type Device } from '../terminal';
import { uuidv7 } from '../sales/uuid';
import { money } from '../ui/format';

type Member = {
  local: boolean;
  id: string;
  display_name: string;
  is_owner: boolean;
  status: string;
};
type Props = { account: Owner; outlet: string; page: string; refresh: () => void };
export function Manage({ account, outlet, page, refresh }: Props) {
  const { tr } = useUi();
  const [error, show] = useState(''),
    [busy, setBusy] = useState(false);
  const [counts, listCounts] = useState<{ id: string; day: string; name: string }[]>(),
    [chosen, selectCount] = useState(''),
    [cash, enter] = useState(''),
    [reason, explain] = useState('');
  const [billing, view] = useState<Billing>();
  const [devices, setDevices] = useState<Device[]>([]),
    [members, setMembers] = useState<Member[]>([]),
    [staff, edit] = useState<Member>(),
    [sections, select] = useState<string[]>([]);
  const [catalog, load] = useState<Catalog>(),
    [form, open] = useState(false),
    [product, choose] = useState<Product>();
  const [name, setName] = useState(''),
    [price, setPrice] = useState(''),
    [barcode, scan] = useState(''),
    [quantity, qty] = useState(''),
    [cost, setCost] = useState('');
  const [kind, setKind] = useState<Product['type']>('standard'),
    [minimum, minTo] = useState(''),
    [wholesale, wholeTo] = useState(''),
    [factor, packTo] = useState(''),
    [box, boxTo] = useState('');
  const retail = account.active?.business_type !== 'fnb';
  const [staffName, setStaffName] = useState(''),
    [code, setCode] = useState(''),
    [pin, setPin] = useState(''),
    [adding, add] = useState(false);
  const [revision, reload] = useState(0);
  const token = account.accessToken;
  useEffect(() => {
    let live = true;
    async function init() {
      if (page === 'counts') {
        const rows = await request<{ id: string; day: string; name: string }[]>(
          'mobile/counts',
          { outlet },
          token,
        );
        if (live) listCounts(rows);
      }
      if (page === 'plan') {
        const r = await request<Billing>('billing', { type: 'view' }, token);
        if (live) view(r);
      }
      if (page === 'team') {
        const r = await request<{ members: Member[] }>('team', undefined, token);
        if (live) setMembers(r.members.filter((m) => !m.is_owner && m.status === 'active'));
      }
      if (page === 'devices') {
        const r = await request<Device[]>('identity/devices', undefined, token);
        if (live) setDevices(r);
      }
      if (page === 'products') {
        const r = await request<Catalog>('catalog', undefined, token);
        if (live) load(r);
      }
    }
    void init().catch((e: unknown) => {
      if (live) show(e instanceof Error ? e.message : 'Gagal memuat');
    });
    return () => {
      live = false;
    };
  }, [page, revision, token, outlet]);
  function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    show('');
    void work()
      .catch((e: unknown) => {
        show(e instanceof Error ? e.message : 'Gagal memuat');
      })
      .finally(() => {
        setBusy(false);
      });
  }
  async function save() {
    if (!catalog) return;
    let unit = catalog.units.find((u) => u.code === 'PCS');
    if (!unit) {
      await request('catalog/master', { name: 'Pcs', code: 'PCS' }, token);
      unit = (await request<Catalog>('catalog', undefined, token)).units.find(
        (u) => u.code === 'PCS',
      );
    }
    if (!unit) throw Error('PCS belum tersedia.');
    const sku = 'HP-' + uuidv7().slice(-12).toUpperCase();
    const next: Product = product
      ? (JSON.parse(JSON.stringify(product)) as Product)
      : {
          name,
          version: 0,
          type: kind,
          description: '',
          category: null,
          active: true,
          tracked: kind !== 'composite',
          sellable: kind !== 'raw_material',
          purchasable: kind !== 'composite',
          ingredient: kind === 'raw_material',
          variants: [
            {
              name: 'Default',
              sku,
              active: true,
              units: [
                {
                  unit: unit.id,
                  factor: '1',
                  price: price || '0',
                  internal: '',
                  supplier: barcode ? [barcode] : [],
                  rules: [],
                },
              ],
            },
          ],
        };
    next.name = name;
    const pack = next.variants[0]?.units[0];
    if (pack) pack.price = price || '0';
    if (!product && pack && kind === 'standard' && retail && (minimum || wholesale)) {
      if (!(Number(minimum) > 1 && Number(wholesale) > 0 && Number(wholesale) < Number(price)))
        throw Error(
          tr('Periksa jumlah minimal dan harga grosir.', 'Check wholesale quantity and price.'),
        );
      pack.rules.push({
        min: minimum,
        price: wholesale,
        group: 'all',
        outlet,
        start: null,
        end: null,
      });
    }
    if (!product && kind === 'standard' && retail && (factor || box)) {
      if (!Number.isInteger(Number(factor)) || Number(factor) < 2 || !(Number(box) > 0))
        throw Error(tr('Periksa isi dan harga dus.', 'Check box size and price.'));
      let carton = catalog.units.find((u) => u.code === 'DUS');
      if (!carton) {
        await request('catalog/master', { name: 'Dus', code: 'DUS' }, token);
        carton = (await request<Catalog>('catalog', undefined, token)).units.find(
          (u) => u.code === 'DUS',
        );
      }
      if (!carton) throw Error('DUS belum tersedia.');
      next.variants[0]?.units.push({
        unit: carton.id,
        factor,
        price: box,
        internal: '',
        supplier: [],
        rules: [],
      });
    }
    const opening =
      !product && next.tracked && Number(quantity) > 0
        ? { outlet, lines: [{ sku, location: 'store', quantity, cost: cost || '0' }] }
        : undefined;
    await request('catalog/products', { products: [next], opening, reason: 'Katalog HP' }, token);
    open(false);
    reload((n) => n + 1);
    refresh();
  }
  const labels = [
    ['sales', tr('Penjualan', 'Sales')],
    ['profit', tr('Untung dan modal', 'Profit and costs')],
    ['stock', tr('Stok', 'Stock')],
    ['debt', tr('Utang', 'Debts')],
    ['manage', tr('Kelola toko', 'Manage shop')],
  ] as const;
  return (
    <>
      <Message text={error} danger />
      {page === 'counts' && counts && (
        <>
          {!counts.length && <T>{tr('Semua kas sudah dihitung.', 'All cash counted.')}</T>}
          {counts.map((s) => (
            <Card key={s.id}>
              <T weight={700}>
                {s.day} · {s.name}
              </T>
              {chosen === s.id ? (
                <>
                  <Field
                    label={tr('Uang fisik (Rp)', 'Cash counted (Rp)')}
                    keyboardType="number-pad"
                    value={cash}
                    onChangeText={enter}
                  />
                  <Field label={tr('Keterangan', 'Notes')} value={reason} onChangeText={explain} />
                  <Button
                    label={tr('Simpan dan catat selisih', 'Save and post difference')}
                    busy={busy}
                    disabled={!/^\d+$/.test(cash) || reason.trim().length < 3}
                    onPress={() => {
                      Alert.alert(
                        tr('Simpan hitungan?', 'Save count?'),
                        money(cash) + ' · ' + reason,
                        [
                          { text: tr('Batal', 'Cancel') },
                          {
                            text: tr('Simpan', 'Save'),
                            onPress: () => {
                              run(async () => {
                                const result = await request<{ amount: string }>(
                                  'sales/shifts/' + s.id + '/settle',
                                  { counted: cash, reason },
                                  token,
                                );
                                selectCount('');
                                reload((n) => n + 1);
                                refresh();
                                Alert.alert(
                                  tr('Selisih kas', 'Cash difference'),
                                  money(result.amount),
                                );
                              });
                            },
                          },
                        ],
                      );
                    }}
                  />
                </>
              ) : (
                <Button
                  label={tr('Hitung kas', 'Count cash')}
                  onPress={() => {
                    selectCount(s.id);
                    enter('');
                    explain('');
                  }}
                />
              )}
            </Card>
          ))}
        </>
      )}
      {page === 'plan' && billing && (
        <>
          <List>
            <Row
              first
              title={account.active?.plan ?? ''}
              value={billing.status}
              sub={
                billing.free
                  ? tr('Tanpa tenggat', 'No expiry')
                  : tr('Aktif sampai ', 'Active until ') +
                    new Date(billing.end).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' })
              }
            />
            {(['devices', 'staff', 'outlets'] as const).map((k, i) => (
              <Row
                key={k}
                title={[tr('Perangkat kasir', 'Registers'), tr('Staf', 'Staff'), 'Outlet'][i] ?? ''}
                value={String(billing.used[k]) + ' / ' + String(billing.limits[k] ?? '∞')}
              />
            ))}
          </List>
          <T weight={700}>{tr('Tagihan', 'Invoices')}</T>
          {billing.invoices.length === 0 && <T>{tr('Belum ada tagihan.', 'No invoices.')}</T>}
          <List>
            {billing.invoices.map((v, i) => (
              <Row first={!i} key={i} title={money(v.total)} value={v.status} />
            ))}
          </List>
        </>
      )}
      {page === 'devices' && (
        <>
          {!devices.length && (
            <T>{tr('Belum ada perangkat kasir aktif.', 'No active registers.')}</T>
          )}
          {devices.map((d) => (
            <List key={d.did}>
              <Row
                first
                title={d.name}
                sub={account.active?.outletNames[account.active.outlets.indexOf(d.oid)]}
              >
                <Button
                  disabled={busy}
                  tone="ghost"
                  label={tr('Cabut perangkat', 'Revoke device')}
                  onPress={() => {
                    confirmRevoke(d);
                  }}
                />
              </Row>
            </List>
          ))}
        </>
      )}
      {page === 'team' &&
        (staff ? (
          <>
            <T weight={700}>{staff.display_name}</T>
            {staff.local && (
              <Card>
                <Field
                  label={tr('PIN baru · 6 angka', 'New PIN · 6 digits')}
                  keyboardType="number-pad"
                  value={pin}
                  secureTextEntry
                  onChangeText={setPin}
                />
                <Button
                  label={tr('Atur ulang PIN', 'Reset PIN')}
                  busy={busy}
                  disabled={!/^\d{6}$/.test(pin)}
                  onPress={() => {
                    run(async () => {
                      await request('team/pin', { id: staff.id, pin }, token);
                      setPin('');
                      Alert.alert(
                        tr('PIN diubah. Kasir perlu masuk lagi.', 'PIN changed. Sign in again.'),
                      );
                    });
                  }}
                />
              </Card>
            )}
            <T>
              {tr('Lihat usaha di HP', 'Mobile dashboard')} ·{' '}
              {sections.length ? tr('Aktif', 'On') : tr('Nonaktif', 'Off')}
            </T>
            <List>
              {labels.map(([id, title], i) => (
                <Row
                  key={id}
                  title={title}
                  first={!i}
                  value={sections.includes(id) ? '✓' : '○'}
                  selected={sections.includes(id)}
                  onPress={() => {
                    select(
                      sections.includes(id) ? sections.filter((k) => k !== id) : [...sections, id],
                    );
                  }}
                />
              ))}
            </List>
            <T color="text.secondary">
              {tr(
                'Izin peran dan outlet tetap berlaku. Kosongkan semua untuk mencabut akses.',
                'Role and outlet restrictions apply. Clear all to revoke access.',
              )}
            </T>
            <Button
              busy={busy}
              label={tr('Simpan akses', 'Save access')}
              onPress={() => {
                run(async () => {
                  await request('mobile/access', { id: staff.id, sections }, token);
                  edit(undefined);
                });
              }}
            />
          </>
        ) : (
          <>
            {adding ? (
              <>
                <Field
                  label={tr('Nama kasir', 'Cashier name')}
                  value={staffName}
                  onChangeText={setStaffName}
                />
                <Field
                  label={tr('Kode kasir', 'Cashier code')}
                  value={code}
                  autoCapitalize="characters"
                  onChangeText={setCode}
                />
                <Field
                  label="PIN"
                  maxLength={6}
                  secureTextEntry
                  keyboardType="number-pad"
                  value={pin}
                  onChangeText={setPin}
                />
                {!members.length && (
                  <Card>
                    <T weight={700}>
                      {tr('Setelah staf pertama bergabung', 'After the first employee joins')}
                    </T>
                    <T>
                      {tr(
                        'Mode jualan sendiri berakhir. Kasir perlu membuka dan menutup shift serta meminta persetujuan untuk refund dan ubah harga. Riwayat tetap tersimpan.',
                        'Solo mode ends. Staff must open and close shifts and request approval for refunds and price changes. History is preserved.',
                      )}
                    </T>
                  </Card>
                )}
                <Button
                  busy={busy}
                  disabled={!staffName.trim() || code.trim().length < 2 || pin.length !== 6}
                  label={tr('Tambah staf', 'Add employee')}
                  onPress={() => {
                    run(async () => {
                      await request(
                        'identity/cashiers',
                        { oid: outlet, name: staffName, code, pin },
                        token,
                      );
                      setPin('');
                      setCode('');
                      setStaffName('');
                      add(false);
                      reload((n) => n + 1);
                    });
                  }}
                />
                <Button
                  tone="ghost"
                  label={tr('Batal', 'Cancel')}
                  onPress={() => {
                    add(false);
                    setPin('');
                  }}
                />
              </>
            ) : (
              <Button
                label={tr('Tambah kasir', 'Add cashier')}
                onPress={() => {
                  add(true);
                }}
              />
            )}
            {!members.length && <T>{tr('Belum ada staf aktif.', 'No active employees.')}</T>}
            <List>
              {members.map((m, i) => (
                <Row
                  first={!i}
                  key={m.id}
                  title={m.display_name}
                  value="›"
                  onPress={() => {
                    run(async () => {
                      select(await request<string[]>('mobile/access', { id: m.id }, token));
                      setPin('');
                      edit(m);
                    });
                  }}
                />
              ))}
            </List>
          </>
        ))}
      {page === 'products' &&
        catalog &&
        (form ? (
          <View style={{ gap: 12 }}>
            <Field label={tr('Nama', 'Name')} value={name} onChangeText={setName} />
            {!product && account.active?.business_type !== 'retail' && (
              <>
                <Choice
                  label={tr('Produk siap jual', 'Ready to sell')}
                  selected={kind === 'standard'}
                  onPress={() => {
                    setKind('standard');
                  }}
                />
                <Choice
                  label={tr('Menu racikan · pakai resep', 'Prepared menu · use recipe')}
                  selected={kind === 'composite'}
                  onPress={() => {
                    setKind('composite');
                  }}
                />
                <Choice
                  label={tr('Bahan baku', 'Ingredient')}
                  selected={kind === 'raw_material'}
                  onPress={() => {
                    setKind('raw_material');
                    setPrice('0');
                  }}
                />
              </>
            )}
            {(product || kind !== 'raw_material') && (
              <Field
                label={tr('Harga jual', 'Price')}
                keyboardType="number-pad"
                value={price}
                onChangeText={setPrice}
              />
            )}
            {!product && retail && kind === 'standard' && (
              <>
                <Field
                  label={tr('Isi dus · opsional', 'Pcs per box · optional')}
                  value={factor}
                  onChangeText={packTo}
                  keyboardType="number-pad"
                />
                <Field
                  label={tr('Harga per dus', 'Price per box')}
                  value={box}
                  onChangeText={boxTo}
                  keyboardType="number-pad"
                />
                <Field
                  label={tr('Minimal pcs grosir · opsional', 'Wholesale minimum · optional')}
                  value={minimum}
                  onChangeText={minTo}
                  keyboardType="number-pad"
                />
                <Field
                  label={tr('Harga grosir per pcs', 'Wholesale unit price')}
                  value={wholesale}
                  onChangeText={wholeTo}
                  keyboardType="number-pad"
                />
              </>
            )}
            {!product && kind !== 'composite' && (
              <>
                <Field
                  label={tr('Barcode (opsional)', 'Barcode (optional)')}
                  value={barcode}
                  onChangeText={scan}
                />
                <Field
                  label={tr('Stok awal (pcs)', 'Initial stock (pcs)')}
                  keyboardType="number-pad"
                  value={quantity}
                  onChangeText={qty}
                />
                <Field
                  label={tr('Modal per pcs', 'Unit cost')}
                  keyboardType="number-pad"
                  value={cost}
                  onChangeText={setCost}
                />
              </>
            )}
            <Button
              busy={busy}
              disabled={
                !name.trim() || ((product?.type ?? kind) !== 'raw_material' && !(Number(price) > 0))
              }
              label={tr('Simpan', 'Save')}
              onPress={() => {
                run(save);
              }}
            />
            <Button
              tone="ghost"
              label={tr('Batal', 'Cancel')}
              onPress={() => {
                open(false);
              }}
            />
          </View>
        ) : (
          <>
            <Button
              label={
                account.active?.business_type === 'fnb'
                  ? tr('Tambah menu', 'Add menu item')
                  : tr('Tambah produk', 'Add product')
              }
              onPress={() => {
                setKind('standard');
                minTo('');
                wholeTo('');
                packTo('');
                boxTo('');
                choose(undefined);
                setPrice('');
                setName('');
                scan('');
                qty('');
                setCost('');
                open(true);
              }}
            />
            <List>
              {catalog.products.map((p, i) => (
                <Row
                  key={p.id}
                  first={!i}
                  title={p.name}
                  value={money(p.variants[0]?.units[0]?.price ?? '0')}
                  onPress={() => {
                    choose(p);
                    setPrice(p.variants[0]?.units[0]?.price ?? '');
                    setName(p.name);
                    open(true);
                  }}
                />
              ))}
            </List>
          </>
        ))}
    </>
  );
  function confirmRevoke(d: Device) {
    Alert.alert(tr('Cabut perangkat?', 'Revoke this device?'), d.name, [
      { text: tr('Batal', 'Cancel') },
      {
        text: tr('Cabut', 'Revoke'),
        style: 'destructive',
        onPress: () => {
          run(async () => {
            await request('identity/devices/revoke', { did: d.did }, token);
            reload((n) => n + 1);
          });
        },
      },
    ]);
  }
}
