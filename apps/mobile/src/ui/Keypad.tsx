import { Pressable, View } from 'react-native';
import { Delete } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import { Icon, T } from './kit';
import { useUi } from './theme';
import { press, type Key } from './keys';

/**
 * Keypad angka desain. Mode PIN memakai tombol 64 dengan "Lupa PIN" di kiri bawah,
 * mode nominal memakai 000 di kiri bawah.
 */
export function Keypad({
  value,
  onChange,
  max,
  mode = 'amount',
  keyHeight = 56,
  disabled,
  extra,
}: {
  value: string;
  onChange: (next: string) => void;
  max: number;
  mode?: 'amount' | 'pin';
  keyHeight?: number;
  disabled?: boolean;
  /** Tombol kiri bawah pada mode PIN, misalnya "Lupa PIN". */
  extra?: { label: string; onPress: () => void; danger?: boolean };
}) {
  const { c, tr } = useUi();
  const rows: (Key | 'extra')[][] = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    [mode === 'pin' ? 'extra' : '000', '0', 'del'],
  ];
  const gap = mode === 'pin' ? 10 : 8;
  return (
    <View style={{ gap, alignSelf: 'stretch', opacity: disabled ? 0.3 : 1 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap }}>
          {row.map((key) => {
            if (key === 'extra')
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  disabled={disabled || !extra}
                  onPress={extra?.onPress}
                  style={{
                    flex: 1,
                    height: keyHeight,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {extra && (
                    <T
                      size={14}
                      weight={600}
                      color={extra.danger ? 'status.danger' : 'action.primary'}
                    >
                      {extra.label}
                    </T>
                  )}
                </Pressable>
              );
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === 'del' ? tr('Hapus', 'Delete') : key}
                disabled={disabled}
                onPress={() => {
                  onChange(press(value, key, max, mode));
                }}
                onLongPress={
                  key === 'del'
                    ? () => {
                        onChange('');
                      }
                    : undefined
                }
                style={({ pressed }) => ({
                  flex: 1,
                  height: keyHeight,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: c['border.default'],
                  backgroundColor: pressed ? c['bg.subtle'] : c['bg.surface'],
                  alignItems: 'center',
                  justifyContent: 'center',
                })}
              >
                {key === 'del' ? (
                  <Icon as={Delete} size={24} />
                ) : (
                  <T size={keyHeight >= 64 ? 26 : keyHeight >= 56 ? 24 : 22} weight={600}>
                    {key}
                  </T>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Enam titik PIN: terisi sesuai panjang PIN. */
export function PinDots({ length, total = 6 }: { length: number; total?: number }) {
  const { c } = useUi();
  return (
    <View
      accessibilityLabel={`${String(length)} / ${String(total)}`}
      style={{ flexDirection: 'row', gap: 14, justifyContent: 'center' }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 1,
            borderColor: c['border.strong'],
            backgroundColor: i < length ? c['action.primary'] : 'transparent',
          }}
        />
      ))}
    </View>
  );
}
