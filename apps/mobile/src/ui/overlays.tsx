import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import { Icon, T } from './kit';
import { useUi } from './theme';

/** Sheet bawah dengan pegangan, dipakai untuk keranjang, persetujuan dan pilihan daftar. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string | undefined;
  children: ReactNode;
}) {
  const { c } = useUi();
  const inset = useSafeAreaInsets();
  return (
    <Modal transparent visible={open} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup"
          onPress={onClose}
          style={{ flex: 1, backgroundColor: '#0E112066' }}
        />
        <View
          style={{
            maxHeight: '88%',
            flexShrink: 1,
            backgroundColor: c['bg.surface'],
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingBottom: inset.bottom + 16,
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 40,
              height: 4,
              borderRadius: 2,
              marginVertical: 10,
              backgroundColor: c['border.strong'],
            }}
          />
          {title && (
            <T size={18} weight={700} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
              {title}
            </T>
          )}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export type MenuItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  sub?: string;
  danger?: boolean;
  disabled?: boolean;
};
/** Menu ☰ kasir: panel kanan berisi layar Lainnya, shift dan pengaturan. */
export function Drawer({
  open,
  onClose,
  header,
  items,
  current,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  header: ReactNode;
  items: MenuItem[];
  current: string;
  onSelect: (key: string) => void;
}) {
  const { c } = useUi();
  const inset = useSafeAreaInsets();
  return (
    <Modal transparent visible={open} animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup menu"
          onPress={onClose}
          style={{ flex: 1, backgroundColor: '#0E112066' }}
        />
        <View
          style={{
            width: 300,
            backgroundColor: c['bg.surface'],
            paddingTop: inset.top + 12,
            paddingBottom: inset.bottom + 12,
          }}
        >
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{header}</View>
          <ScrollView>
            {items.map((item) => {
              const active = item.key === current;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: active, disabled: !!item.disabled }}
                  disabled={item.disabled}
                  onPress={() => {
                    onSelect(item.key);
                  }}
                  style={({ pressed }) => ({
                    minHeight: 52,
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    opacity: item.disabled ? 0.45 : 1,
                    backgroundColor: active
                      ? c['action.secondary']
                      : pressed
                        ? c['bg.subtle']
                        : 'transparent',
                  })}
                >
                  <Icon
                    as={item.icon}
                    size={20}
                    color={
                      item.danger ? 'status.danger' : active ? 'action.primary' : 'text.secondary'
                    }
                  />
                  <View style={{ flex: 1 }}>
                    <T
                      size={15}
                      weight={active ? 700 : 600}
                      color={
                        item.danger ? 'status.danger' : active ? 'action.primary' : 'text.primary'
                      }
                    >
                      {item.label}
                    </T>
                    {item.sub && (
                      <T size={12} weight={500} color="text.secondary">
                        {item.sub}
                      </T>
                    )}
                  </View>
                  {!item.danger && <Icon as={ChevronRight} size={16} color="text.muted" />}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Daftar pilihan di dalam sheet (pengganti dropdown outlet, alasan, usaha). */
export function OptionList({
  options,
  value,
  onSelect,
}: {
  options: { id: string; label: string; sub?: string }[];
  value: string;
  onSelect: (id: string) => void;
}) {
  const { c } = useUi();
  return (
    <View style={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              onSelect(o.id);
            }}
            style={{
              minHeight: 52,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: radius.md,
              borderWidth: 1,
              justifyContent: 'center',
              borderColor: on ? c['action.primary'] : c['border.strong'],
              backgroundColor: on ? c['action.secondary'] : c['bg.surface'],
            }}
          >
            <T size={15} weight={700} color={on ? 'action.primary' : 'text.primary'}>
              {o.label}
            </T>
            {o.sub && (
              <T size={12} weight={500} color="text.secondary">
                {o.sub}
              </T>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
