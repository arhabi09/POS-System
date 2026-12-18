import type { MobileTheme } from '@pos/design-tokens';
export function choiceStyle(
  { colors, spacing, radius }: MobileTheme,
  selected: boolean,
  pressed: boolean,
) {
  return {
    minHeight: 48,
    padding: spacing[4],
    borderRadius: radius.md,
    backgroundColor: pressed
      ? colors['bg.subtle']
      : selected
        ? colors['action.secondary']
        : colors['bg.surface'],
  };
}
