import * as Radio from '@radix-ui/react-radio-group';
import { toCssVariables } from '@pos/design-tokens';
import type { ReactNode } from 'react';

export * from './kit';
export * from './dialog';
export * from './theme-switch';

export function ThemeStyles() {
  return (
    <style>{`:root,[data-theme="light"]{${toCssVariables('light')}color-scheme:light}
 [data-theme="dark"]{${toCssVariables('dark')}color-scheme:dark}`}</style>
  );
}

interface ChoicesProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onSelect: (choice: T) => void;
  children: (choice: T) => ReactNode;
}
export function Choices<T extends string>({
  label,
  options,
  value,
  onSelect,
  children,
}: ChoicesProps<T>) {
  return (
    <Radio.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        const item = options.find((option) => option === next);
        if (item) onSelect(item);
      }}
    >
      {options.map((option) => (
        <Radio.Item key={option} value={option}>
          {children(option)}
          <span aria-hidden="true" className="radio">
            <Radio.Indicator />
          </span>
        </Radio.Item>
      ))}
    </Radio.Root>
  );
}
export * from './telemetry';
