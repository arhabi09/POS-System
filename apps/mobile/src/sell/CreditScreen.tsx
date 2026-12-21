import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Info, UserPlus, WifiOff } from 'lucide-react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Choice,
  Field,
  Icon,
  KV,
  List,
  Message,
  Note,
  Row,
  SearchBox,
  T,
} from '../ui/kit';
import { Sheet } from '../ui/overlays';
import { useUi } from '../ui/theme';
import { money } from '../ui/format';
import { directory, saveCustomer } from '../sales/customers';
import {
  filterCustomers,
  afterDays,
  displayDueDate,
  validDueDate,
  type Customer,
  type CreditChoice,
} from '../sales/credit';
import { jakartaDate, type Register } from '../sales/register';
import type { Sale } from '../sales/sale';

export function CreditScreen({
  reg,
  sale,
  kind,
  onBack,
}: {
  reg: Register;
  sale: Sale;
  kind: CreditChoice['kind'];
  onBack: () => void;
}) {
  const { tr, locale } = useUi();
  const [customer, select] = useState<Customer>();
  const [people, setPeople] = useState<Customer[]>([]);
  const [offline, setOffline] = useState(!reg.online);
  const [sheet, show] = useState<'pick' | 'add' | null>('pick');
  const [query, search] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [days, setDays] = useState(14);
  const [custom, setCustom] = useState('');
  const today = jakartaDate();
  const dueDate = days ? afterDays(today, days) : custom;
  const kasbon = kind === 'kasbon';
  const total = Number(sale.totals?.total);
  const balance = Number(customer?.balance ?? 0);
  const limit = Number(customer?.limit ?? 0);
  const over = kasbon && !offline && balance + total > limit;
  const matches = filterCustomers(people, query);
  const recent = people.filter((c) => c.recent).slice(0, 3);
  const { db, token, did } = reg;
  useEffect(() => {
    if (!db || sheet !== 'pick') return;
    let active = true;
    void directory(db, token, did)
      .then((result) => {
        if (active) {
          setPeople(result.people);
          setOffline(result.offline);
        }
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Gagal memuat pelanggan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [db, token, did, sheet]);
  function choose(row: Customer) {
    select(row);
    show(null);
    search('');
    setError('');
  }
  function add() {
    reg.run(async (d) => {
      try {
        const person = await saveCustomer(d, name, phone);
        setPeople((prev) => [person, ...prev]);
        choose(person);
        setName('');
        setPhone('');
        await reg.sync(d).catch(reg.fail);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
      }
    });
  }
  const addTitle = tr('Tambah pelanggan', 'Add customer');
  const pickTitle = tr('Pilih pelanggan', 'Select customer');
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 10 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityLabel={tr('Kembali', 'Back')}
          accessibilityRole="button"
          onPress={onBack}
          hitSlop={12}
        >
          <Icon as={ArrowLeft} size={22} />
        </Pressable>
        <T size={18} weight={700} style={{ flex: 1 }}>
          {kasbon ? 'Kasbon' : 'Tempo'}
        </T>
        <T size={22} weight={800}>
          {money(total)}
        </T>
      </View>
      {kasbon && (offline || over) && (
        <Badge
          tint="status.warning.soft"
          color="status.warning"
          label={
            offline
              ? tr('Limit tidak dicek', 'Limit unchecked')
              : tr('Melebihi limit', 'Over limit')
          }
        />
      )}
      {kasbon && offline && (
        <Note
          icon={WifiOff}
          color="status.warning"
          tint="status.warning.soft"
          text={tr(
            'Limit tidak dicek saat offline · akan ditinjau setelah sinkron',
            'Offline credit will be reviewed after sync',
          )}
        />
      )}
      {customer ? (
        <>
          <Card style={{ padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Avatar name={customer.name} />
            <View style={{ flex: 1 }}>
              <T weight={700}>{customer.name}</T>
              <T size={12} color="text.secondary">
                {kasbon ? 'Limit ' : tr('Wajib pelanggan · limit ', 'Customer required · limit ')}
                {money(limit)}
              </T>
            </View>
            <Pressable
              onPress={() => {
                show('pick');
              }}
              hitSlop={12}
            >
              <T color="action.primary" weight={700}>
                {tr('Ganti', 'Change')}
              </T>
            </Pressable>
          </Card>
          <Card style={{ gap: 10, padding: 12 }}>
            {kasbon && <KV k={tr('Limit kasbon', 'Credit limit')} v={money(limit)} />}
            <KV
              k={
                kasbon
                  ? tr('Saldo kasbon sekarang', 'Current balance')
                  : tr('Piutang berjalan', 'Outstanding')
              }
              v={money(balance) + (offline ? tr(' (lama)', ' (cached)') : '')}
            />
            <KV
              strong
              top
              k={
                kasbon ? tr('Setelah transaksi ini', 'After this sale') : tr('Setelah ini', 'After')
              }
              v={money(balance + total)}
              color={over ? 'status.danger' : 'text.primary'}
            />
            {over && (
              <KV
                k={tr('Kelebihan', 'Excess')}
                v={money(balance + total - limit)}
                color="status.danger"
              />
            )}
          </Card>
        </>
      ) : (
        <Button
          label={pickTitle}
          tone="secondary"
          onPress={() => {
            show('pick');
          }}
        />
      )}
      <T size={12} weight={700} color="text.secondary">
        {tr('JATUH TEMPO', 'DUE DATE')}
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(kasbon ? [7, 14, 30] : [7, 14, 30, 0]).map((n) => (
          <Choice
            key={n}
            label={n ? String(n) + tr(' hr', ' d') : tr('Pilih', 'Pick')}
            selected={n === days}
            onPress={() => {
              setDays(n);
            }}
          />
        ))}
      </View>
      {!days && (
        <Field
          label={tr('Tanggal jatuh tempo', 'Due date')}
          value={custom}
          placeholder="YYYY-MM-DD"
          maxLength={10}
          onChangeText={setCustom}
        />
      )}
      {!kasbon && (
        <Note
          icon={Info}
          tint="status.info.soft"
          color="status.info"
          text={
            tr('Struk: BELUM LUNAS · jatuh tempo ', 'Receipt: UNPAID · due ') +
            displayDueDate(dueDate, locale)
          }
        />
      )}
      <View style={{ flex: 1 }} />
      {sale.shortage && (
        <Button
          label={tr('Minta dari Gudang', 'Request from warehouse')}
          onPress={sale.requestShortage}
          tone="secondary"
        />
      )}
      <Message text={reg.message} danger />
      <Button
        label={
          over
            ? tr('Minta persetujuan', 'Request approval')
            : tr('Simpan sebagai ', 'Save as ') + kind
        }
        disabled={!customer || !validDueDate(dueDate, today) || !(total > 0)}
        busy={reg.busy}
        height={52}
        onPress={() => {
          if (customer) sale.pay({ kind, customer, dueDate });
        }}
      />
      <Sheet
        open={!!sheet}
        title={sheet === 'add' ? addTitle : pickTitle}
        onClose={() => {
          show(sheet === 'add' ? 'pick' : null);
          setError('');
        }}
      >
        {sheet === 'add' ? (
          <>
            {offline && (
              <Note
                icon={WifiOff}
                color="status.warning"
                tint="status.warning.soft"
                text={tr(
                  'Offline: pelanggan disimpan di perangkat dengan badge "Belum tersinkron" dan dikirim saat online.',
                  'Saved on device until online.',
                )}
              />
            )}
            <Field
              label={tr('Nama pelanggan (wajib)', 'Customer name (required)')}
              value={name}
              maxLength={120}
              onChangeText={setName}
            />
            <Field
              label={tr('No. HP (opsional)', 'Phone (optional)')}
              keyboardType="phone-pad"
              maxLength={30}
              value={phone}
              onChangeText={setPhone}
              hint={tr(
                'Dipakai untuk cek duplikat & kirim struk',
                'For duplicate checks and receipts',
              )}
            />
            <Note
              icon={Info}
              tint="status.info.soft"
              color="status.info"
              text={tr(
                'Limit kasbon awal Rp500.000 (default). Ubah limit hanya bisa di web saat online.',
                'Initial limit Rp500,000. Change online via the dashboard.',
              )}
            />
            <Message text={error} danger />
            <Button
              label={tr('Simpan & pilih', 'Save & select')}
              height={52}
              busy={reg.busy}
              disabled={!name.trim()}
              onPress={add}
            />
          </>
        ) : (
          <>
            <SearchBox
              placeholder={tr('Cari nama atau no. HP', 'Search name or phone')}
              value={query}
              onChange={search}
            />
            {!query && recent.length > 0 && (
              <>
                <T color="text.secondary" size={12} weight={700}>
                  {tr('TERAKHIR DILAYANI', 'RECENT')}
                </T>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {recent.map((c) => (
                    <Choice
                      key={c.id}
                      label={c.name.slice(0, 12)}
                      selected={customer?.id === c.id}
                      onPress={() => {
                        choose(c);
                      }}
                    />
                  ))}
                </View>
              </>
            )}
            <Message text={error} danger />
            {loading ? (
              <Message text={tr('Memuat…', 'Loading…')} />
            ) : matches.length ? (
              <List>
                {matches.map((c, i) => (
                  <Row
                    key={c.id}
                    title={c.name}
                    sub={c.phone ? '08••••' + c.phone.slice(-4) : undefined}
                    first={!i}
                    selected={customer?.id === c.id}
                    onPress={() => {
                      choose(c);
                    }}
                  >
                    <T size={12} color="text.secondary">
                      Kasbon {money(c.balance)} / {money(c.limit)}
                    </T>
                    {(c.pending || c.duplicate) && (
                      <Badge
                        color="status.warning"
                        tint="status.warning.soft"
                        label={
                          c.pending
                            ? tr('Belum tersinkron', 'Not synced')
                            : tr('Kemungkinan duplikat', 'Possible duplicate')
                        }
                      />
                    )}
                  </Row>
                ))}
              </List>
            ) : (
              <Message text={tr('Pelanggan tidak ditemukan.', 'No customers found.')} />
            )}
            <Button
              icon={UserPlus}
              label={addTitle}
              height={52}
              disabled={loading}
              onPress={() => {
                show('add');
                setError('');
              }}
            />
          </>
        )}
      </Sheet>
    </ScrollView>
  );
}
