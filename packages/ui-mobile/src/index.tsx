import { choiceStyle } from './choice-style';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import type { MobileTheme } from '@pos/design-tokens';

interface ChoicesProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  theme: MobileTheme;
  onSelect: (choice: T) => void;
  renderLabel: (choice: T) => string;
}
export function Choices<T extends string>({
  theme,
  label,
  options,
  value,
  onSelect,
  renderLabel,
}: ChoicesProps<T>) {
  const { colors, radius, spacing, fontSize } = theme;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        backgroundColor: colors['bg.surface'],
        borderRadius: radius.lg,
        padding: spacing[2],
        gap: spacing[1],
      }}
    >
      {options.map((option) => {
        const selected = option === value;
        const color = colors['action.primary'];
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => {
              onSelect(option);
            }}
            style={({ pressed }) => [styles.row, choiceStyle(theme, selected, pressed)]}
          >
            <Text
              style={{
                flex: 1,
                fontFamily: selected ? 'InterBold' : 'Inter',
                fontSize: fontSize.lg,
                color: selected ? color : colors['text.primary'],
              }}
            >
              {renderLabel(option)}
            </Text>
            <View style={[styles.ring, { borderColor: selected ? color : colors['text.muted'] }]}>
              {selected && <View style={[styles.dot, { backgroundColor: color }]} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
