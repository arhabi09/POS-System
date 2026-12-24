import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { Scale } from 'lucide-react-native';
import { Button, Field, Note, T } from '../ui/kit';
import { digits, money } from '../ui/format';
import { useUi } from '../ui/theme';
import { quantityLabel, readQuantity, type QuantityInput } from '../sales/quantity';

const quick = [
  ['¼', '0,25'],
  ['½', '0,5'],
  ['1', '1'],
] as const;

/** Isi jumlah satu barang. Satuan pecahan juga dapat diisi lewat tombol cepat atau nominal. */
export function QuantityForm({
  name,
  unit,
  fractional,
  discounted = false,
  initial,
  priceOf,
  busy,
  onSubmit,
}: {
  name: string;
  unit: string;
  fractional: boolean;
  discounted?: boolean;
  initial: string;
  priceOf: (quantity: string) => string;
  busy: boolean;
  onSubmit: (quantity: string) => void;
}) {
  const { c, tr } = useUi();
  const [input, setInput] = useState<QuantityInput>({ mode: 'quantity', text: initial });
  const quantity = readQuantity(input, fractional, priceOf);
  const text = (mode: QuantityInput['mode']) => (input.mode === mode ? input.text : '');
  return (
    <>
      <T size={16} weight={700}>
        {name}
      </T>
      {fractional && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {quick.map(([label, value]) => {
            const on = input.mode === 'quantity' && input.text === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`${value} ${unit}`}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setInput({ mode: 'quantity', text: value });
                }}
                style={{
                  flex: 1,
                  height: 48,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: on ? 'transparent' : c['border.strong'],
                  backgroundColor: on ? c['action.primary'] : c['bg.surface'],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <T size={16} weight={700} color={on ? 'text.onPrimary' : 'text.primary'}>
                  {label} {unit}
                </T>
              </Pressable>
            );
          })}
        </View>
      )}
      <Field
        label={`${tr('Jumlah', 'Quantity')} (${unit})`}
        keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
        selectTextOnFocus
        maxLength={12}
        value={text('quantity')}
        onChangeText={(value) => {
          setInput({ mode: 'quantity', text: value });
        }}
      />
      {fractional && (
        <Field
          label={
            discounted
              ? tr('Atau nominal sebelum diskon (Rp)', 'Or amount before discount (Rp)')
              : tr('Atau nominal (Rp)', 'Or amount (Rp)')
          }
          keyboardType="number-pad"
          maxLength={12}
          value={text('amount')}
          onChangeText={(value) => {
            setInput({ mode: 'amount', text: digits(value) });
          }}
        />
      )}
      {quantity ? (
        <Note
          icon={Scale}
          tint="bg.subtle"
          color="text.secondary"
          text={`${quantityLabel(quantity)} ${unit} × ${money(priceOf(quantity))} = ${money(Number(quantity) * Number(priceOf(quantity)))}`}
        />
      ) : (
        !!input.text && (
          <T size={12} weight={600} color="status.danger">
            {fractional
              ? tr(
                  'Periksa jumlah atau nominal. Contoh: 0,5.',
                  'Check the quantity or amount. Example: 0.5.',
                )
              : tr('Satuan ini hanya bisa dijual utuh.', 'This unit is sold in whole numbers.')}
          </T>
        )
      )}
      <Button
        label={tr('Simpan jumlah', 'Save quantity')}
        height={48}
        disabled={!quantity}
        busy={busy}
        onPress={() => {
          if (quantity) onSubmit(quantity);
        }}
      />
    </>
  );
}
