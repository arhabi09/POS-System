import { UnknownBarcode } from './UnknownBarcode';
import { Kitchen } from './Kitchen';
import { CheckoutTools } from './CheckoutTools';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import type { Offer } from '@pos/contracts';
import { ChevronUp, Package, PauseCircle, ScanBarcode } from 'lucide-react-native';
import { Icon, Message, T } from '../ui/kit';
import { OptionList, Sheet } from '../ui/overlays';
import { ScanButton } from '../ui/Scanner';
import { font, useUi, type Color } from '../ui/theme';
import { money } from '../ui/format';
import { catalogView, findBarcode, type Tile } from '../sales/catalog';
import { jakartaDate, type Register } from '../sales/register';
import type { Sale } from '../sales/sale';
import { quantityLabel } from '../sales/quantity';
import { CartSheet } from './CartSheet';
import { QuantityForm } from './QuantityForm';

const tints: [Color, Color][] = [
  ['accent.soft', 'accent'],
  ['status.info.soft', 'status.info'],
  ['status.success.soft', 'status.success'],
  ['status.warning.soft', 'status.warning'],
  ['status.conflict.soft', 'status.conflict'],
];
const tintFor = (category: string, categories: string[]): [Color, Color] =>
  tints[Math.max(0, categories.indexOf(category)) % tints.length] ?? ['accent.soft', 'accent'];

/** Frame "Jual — Katalog + cart bar — Ponsel". */
export function SellScreen({
  firstSale,
  blocked,
  reg,
  sale,
  outlet,
  onPay,
  onBrowse,
  permissionPrompt,
}: {
  firstSale: boolean;
  blocked: boolean;
  reg: Register;
  sale: Sale;
  outlet: string;
  onPay: () => void;
  /** Kembali ke mode katalog saat keranjang dibuka lagi. */
  onBrowse: () => void;
  permissionPrompt: (open: boolean) => void;
}) {
  const { c, tr } = useUi();
  const [missing, setMissing] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [units, setUnits] = useState<Tile | null>(null);
  const [weighed, setWeighed] = useState<Offer | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [parkedOpen, setParkedOpen] = useState(false);
  const items = reg.catalog?.items ?? [];
  // Harga mengikuti tanggal usaha shift, sama dengan yang dipakai server.
  const date = reg.shift?.businessDate ?? jakartaDate();
  const view = useMemo(
    () =>
      catalogView(reg.catalog?.items ?? [], reg.catalog?.stock ?? [], {
        category,
        query,
        outlet,
        date,
      }),
    [reg.catalog, category, query, outlet, date],
  );
  /** Satuan pecahan meminta jumlah dulu; satuan utuh langsung bertambah satu. */
  const choose = (offer: Offer) => {
    if (offer.fractional) setWeighed(offer);
    else sale.add(offer);
  };
  const pick = (tile: Tile) => {
    if (tile.offers.length > 1) setUnits(tile);
    else if (tile.offers[0]) choose(tile.offers[0]);
  };
  /** Tambahkan satuan yang barcode-nya persis cocok; false bila kode tidak dikenal. */
  const addCode = (code: string) => {
    const hit = findBarcode(items, code);
    if (!hit) return false;
    const offer: Offer | undefined = catalogView([hit.item], [], {
      category: null,
      query: '',
      outlet,
      date,
    }).tiles[0]?.offers[hit.unit];
    if (offer) choose(offer);
    return true;
  };
  const scanned = (raw: string) => {
    const code = raw.trim();
    setMissing('');
    if (!code || addCode(code)) return;
    if (reg.server?.retail) setMissing(code);
    else reg.setMessage(tr('Barcode tidak ditemukan.', 'Barcode not found.'));
  };
  const weighedLine = weighed ? sale.lineOf(weighed) : undefined;
  const count = sale.cart.lines.length;
  const chip = (key: string | null, label: string) => {
    const on = category === key;
    return (
      <Pressable
        key={label}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          setCategory(key);
        }}
        style={{
          height: 48,
          paddingHorizontal: 16,
          borderRadius: 999,
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: on ? 'transparent' : c['border.strong'],
          backgroundColor: on ? c['action.primary'] : c['bg.surface'],
        }}
      >
        <T size={14} weight={600} color={on ? 'text.onPrimary' : 'text.primary'}>
          {label}
        </T>
      </Pressable>
    );
  };
  const stockPill = (tile: Tile) => {
    if (tile.tone === 'none') return null;
    const [tint, color]: [Color, Color] =
      tile.tone === 'out'
        ? ['status.danger.soft', 'status.danger']
        : tile.tone === 'low'
          ? ['status.warning.soft', 'status.warning']
          : ['bg.subtle', 'text.secondary'];
    return (
      <View
        style={{
          alignSelf: 'flex-start',
          paddingVertical: 2,
          paddingHorizontal: 6,
          borderRadius: 999,
          backgroundColor: c[tint],
        }}
      >
        <T size={11} weight={600} color={color}>
          {tile.tone === 'out'
            ? tr('Habis di Toko', 'Out in store')
            : `Toko ${quantityLabel(String(tile.stock))}`}
        </T>
      </View>
    );
  };
  return (
    <View style={{ flex: 1 }}>
      {missing && (
        <UnknownBarcode
          key={missing}
          code={missing}
          reg={reg}
          close={() => {
            setMissing('');
          }}
          retry={scanned}
          permissionPrompt={permissionPrompt}
        />
      )}
      <FlatList
        data={view.tiles}
        numColumns={2}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyExtractor={(tile) => tile.item.variantId}
        columnWrapperStyle={{ gap: 10 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 12 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View
                style={{
                  flex: 1,
                  height: 52,
                  paddingHorizontal: 14,
                  gap: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderRadius: radius.md,
                  borderWidth: 1.5,
                  borderColor: c['focus.ring'],
                  backgroundColor: c['bg.surface'],
                }}
              >
                <Icon as={ScanBarcode} size={20} color="action.primary" />
                <TextInput
                  accessibilityLabel={tr('Cari produk', 'Search products')}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  placeholder={tr('Cari produk atau pindai barcode', 'Search or scan a barcode')}
                  placeholderTextColor={c['text.muted']}
                  onSubmitEditing={({ nativeEvent }) => {
                    const code = nativeEvent.text.trim();
                    // Pemindai USB mengetik barcode lalu Enter: tambahkan langsung bila barcode persis.
                    if (code && addCode(code)) setQuery('');
                    else if (
                      reg.server?.retail &&
                      code &&
                      (!view.tiles.length || /^\d+$/.test(code))
                    ) {
                      setMissing(code);
                      setQuery('');
                    }
                  }}
                  style={{ flex: 1, fontFamily: font[400], fontSize: 16, color: c['text.primary'] }}
                />
              </View>
              <ScanButton
                permissionPrompt={permissionPrompt}
                onDenied={reg.setMessage}
                onCode={scanned}
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {chip(null, tr('Semua', 'All'))}
                {view.categories.map((name) => chip(name, name))}
              </View>
            </ScrollView>
            {reg.server?.fnb && <Kitchen reg={reg} prepare={sale.kitchenSale} />}
            <CheckoutTools reg={reg} sale={sale} permissionPrompt={permissionPrompt} />
            <Message text={reg.message} danger />
            {!items.length && (
              <T size={14} color="text.secondary" center>
                {tr(
                  'Katalog belum tersimpan di perangkat. Hubungkan internet untuk mengunduh.',
                  'Catalog not on this device yet. Connect to download it.',
                )}
              </T>
            )}
            {items.length > 0 && !view.tiles.length && (
              <T size={14} color="text.secondary" center>
                {tr('Produk tidak ditemukan.', 'No products found.')}
              </T>
            )}
          </View>
        }
        renderItem={({ item: tile }) => {
          const [tint, color] = tintFor(tile.item.category, view.categories);
          const offer = tile.offers[0];
          return (
            <Pressable
              key={tile.item.variantId}
              accessibilityRole="button"
              accessibilityLabel={`${tile.item.name} ${offer ? money(offer.price) : ''}`}
              onPress={() => {
                pick(tile);
              }}
              style={({ pressed }) => ({
                width: '48.5%',
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: c['border.default'],
                backgroundColor: c['bg.surface'],
                overflow: 'hidden',
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <View
                style={{
                  height: 56,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: c[tint],
                }}
              >
                <Icon as={Package} size={30} color={color} />
              </View>
              <View style={{ padding: 10, gap: 4 }}>
                <T size={14} weight={600} lines={2}>
                  {tile.item.variant === 'Default'
                    ? tile.item.name
                    : `${tile.item.name} · ${tile.item.variant}`}
                </T>
                <T size={15} weight={700} color="action.primary">
                  {offer ? money(offer.price) : '—'}
                </T>
                {stockPill(tile)}
              </View>
            </Pressable>
          );
        }}
      />
      {firstSale && (
        <T
          size={12}
          center
          color="text.secondary"
          style={{ padding: 8, backgroundColor: c['bg.surface'] }}
        >
          {tr(
            'Transaksi pertama di HP ini akan memakai 1 kuota perangkat.',
            'Your first sale here uses one register slot.',
          )}
        </T>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderTopWidth: 1,
          borderTopColor: c['border.default'],
          backgroundColor: c['bg.surface'],
        }}
      >
        {count === 0 && reg.parked.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setParkedOpen(true);
            }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Icon as={PauseCircle} size={20} color="action.primary" />
            <T size={14} weight={700} color="action.primary">
              {reg.parked.length} {tr('keranjang diparkir', 'parked carts')}
            </T>
          </Pressable>
        ) : (
          <View style={{ flex: 1 }}>
            <T size={12} weight={600} color="text.secondary">
              {count} item
            </T>
            <T size={20} weight={800}>
              {money(sale.totals?.total ?? 0)}
            </T>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={count === 0}
          onPress={() => {
            onBrowse();
            setCartOpen(true);
          }}
          style={{
            height: 52,
            paddingHorizontal: 18,
            gap: 8,
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: radius.md,
            backgroundColor: c['action.primary'],
            opacity: count === 0 ? 0.45 : 1,
          }}
        >
          <T size={15} weight={700} color="text.onPrimary">
            {tr('Lihat & bayar', 'Review & pay')}
          </T>
          <Icon as={ChevronUp} size={18} color="text.onPrimary" />
        </Pressable>
      </View>
      <CartSheet
        blocked={blocked}
        open={cartOpen}
        reg={reg}
        sale={sale}
        onClose={() => {
          setCartOpen(false);
        }}
        onPay={() => {
          setCartOpen(false);
          onPay();
        }}
      />
      <Sheet
        open={!!units}
        onClose={() => {
          setUnits(null);
        }}
        title={units?.item.name ?? ''}
      >
        <OptionList
          options={(units?.offers ?? []).map((o) => ({
            id: o.unitId,
            label: `${o.unit} · ${money(o.price)}`,
          }))}
          value=""
          onSelect={(id) => {
            const offer = units?.offers.find((o) => o.unitId === id);
            setUnits(null);
            if (offer) choose(offer);
          }}
        />
      </Sheet>
      <Sheet
        open={!!weighed}
        onClose={() => {
          setWeighed(null);
        }}
        title={tr('Isi jumlah', 'Enter quantity')}
      >
        {weighed && (
          <QuantityForm
            name={
              weighed.variant === 'Default' ? weighed.name : `${weighed.name} · ${weighed.variant}`
            }
            unit={weighed.unit}
            fractional
            initial={weighedLine ? quantityLabel(weighedLine.quantity, 6) : ''}
            discounted={Number(weighedLine?.discount.value ?? 0) > 0}
            priceOf={weighedLine ? sale.linePrice(weighedLine) : sale.offerPrice(weighed)}
            busy={reg.busy}
            onSubmit={(quantity) => {
              sale.addQuantityOf(weighed, quantity);
              setWeighed(null);
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={parkedOpen}
        onClose={() => {
          setParkedOpen(false);
        }}
        title={tr('Keranjang diparkir', 'Parked carts')}
      >
        <OptionList
          options={reg.parked.map((p) => ({
            id: String(p.queue),
            label: `#${String(p.queue)} · ${p.name}`,
          }))}
          value=""
          onSelect={(id) => {
            sale.resume(Number(id));
            setParkedOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}
