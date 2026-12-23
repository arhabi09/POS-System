import type { ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { ArrowLeft, Minus, Plus } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import { denominations } from '@pos/contracts';
import { Icon, T } from '../ui/kit';
import { font, useUi } from '../ui/theme';
import { digits, money, short } from '../ui/format';
import type { Count, Denomination } from './logic';

/** Tubuh layar shift: padding 16, jarak 12; kaki (keypad, tombol) tetap di bawah. */
export function ShiftBody({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
      >
        {children}
      </ScrollView>
      {footer && <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>{footer}</View>}
    </View>
  );
}

/** Judul layar shift 22/700 dengan tombol kembali opsional. */
export function ShiftTitle({
  title,
  sub,
  onBack,
}: {
  title: string;
  sub?: string;
  onBack?: (() => void) | undefined;
}) {
  const { tr } = useUi();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Kembali', 'Back')}
          onPress={onBack}
          hitSlop={12}
          style={{ paddingTop: 3 }}
        >
          <Icon as={ArrowLeft} size={22} />
        </Pressable>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <T size={22} weight={700}>
          {title}
        </T>
        {sub && (
          <T size={14} weight={500} color="text.secondary">
            {sub}
          </T>
        )}
      </View>
    </View>
  );
}

/** Daftar pecahan dengan stepper − jumlah + dan subtotal pendek (frame Tutup shift). */
export function Denoms({
  count,
  onChange,
  saved,
}: {
  count: Count;
  /** Hitungan sudah disimpan: tampilkan pecahan yang terisi saja. */
  saved?: boolean;
  /** Kosong bila hitungan tidak boleh diubah. */
  onChange: ((next: Count) => void) | undefined;
}) {
  const { c, tr } = useUi();
  const set = (d: Denomination, v: number) => {
    onChange?.({ ...count, [d]: String(Math.max(0, Math.min(999999, v))) });
  };
  const rows = saved ? denominations.filter((d) => Number(count[d] ?? '0') > 0) : denominations;
  if (!rows.length) return null;
  return (
    <View
      style={{
        alignSelf: 'stretch',
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c['border.default'],
        backgroundColor: c['bg.surface'],
        overflow: 'hidden',
      }}
    >
      {rows.map((d, i) => {
        const n = Number(count[d] ?? '0');
        return (
          <View
            key={d}
            style={{
              minHeight: 52,
              paddingVertical: 4,
              paddingHorizontal: 14,
              gap: 10,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: n > 0 ? c['action.secondary'] : 'transparent',
              ...(i ? { borderTopWidth: 1, borderTopColor: c['border.default'] } : {}),
            }}
          >
            <T size={15} weight={600} style={{ flex: 1 }}>
              {money(d)}
            </T>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: c[n > 0 ? 'focus.ring' : 'border.strong'],
              }}
            >
              <Pressable
                accessibilityRole="button"
                disabled={!onChange}
                accessibilityLabel={`${tr('Kurangi', 'Decrease')} ${money(d)}`}
                onPress={() => {
                  set(d, n - 1);
                }}
                style={{
                  width: 48,
                  height: 42,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: onChange ? 1 : 0.4,
                }}
              >
                <Icon as={Minus} color="action.primary" />
              </Pressable>
              <TextInput
                editable={!!onChange}
                accessibilityLabel={`${tr('Jumlah lembar', 'Count')} ${money(d)}`}
                keyboardType="number-pad"
                value={n ? String(n) : ''}
                placeholder="0"
                placeholderTextColor={c['text.muted']}
                onChangeText={(v) => {
                  set(d, Number(digits(v) || '0'));
                }}
                style={{
                  width: 44,
                  height: 42,
                  padding: 0,
                  textAlign: 'center',
                  fontFamily: font[700],
                  fontSize: 15,
                  color: c['text.primary'],
                }}
              />
              <Pressable
                accessibilityRole="button"
                disabled={!onChange}
                accessibilityLabel={`${tr('Tambah', 'Increase')} ${money(d)}`}
                onPress={() => {
                  set(d, n + 1);
                }}
                style={{
                  width: 48,
                  height: 42,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: onChange ? 1 : 0.4,
                }}
              >
                <Icon as={Plus} color="action.primary" />
              </Pressable>
            </View>
            <T size={15} weight={700} style={{ width: 56, textAlign: 'right' }}>
              {n ? short(n * Number(d)) : '—'}
            </T>
          </View>
        );
      })}
    </View>
  );
}
