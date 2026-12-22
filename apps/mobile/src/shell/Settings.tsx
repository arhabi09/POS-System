import { useEffect, useState } from 'react';
import { PrinterPanel } from './Printer';
import { configure, paper, type Paper } from '../thermal';
import { Pressable, ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import { ChevronRight, LogOut } from 'lucide-react-native';
import { radius } from '@pos/design-tokens';
import type { DisplayPreferences } from '@pos/constants';
import { Button, Icon, Spacer, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { useUi } from '../ui/theme';

/** Frame "Pengaturan — Umum — Ponsel": bahasa, tema, ukuran struk dan menu perangkat. */
export function Settings({
  prefs,
  prompt,
  onChange,
  onBack,
  onLock,
}: {
  prefs: DisplayPreferences;
  prompt: (open: boolean) => void;
  onChange: (next: DisplayPreferences) => void;
  onBack: () => void;
  onLock: () => void;
}) {
  const { c, tr } = useUi();
  const [printer, setPrinter] = useState<Paper>({ width: 58, id: '' }),
    [show, open] = useState(false);
  useEffect(() => {
    void paper()
      .then(setPrinter)
      .catch(() => undefined);
  }, []);
  if (show)
    return (
      <PrinterPanel
        prefs={printer}
        select={setPrinter}
        back={() => {
          open(false);
        }}
        prompt={prompt}
      />
    );
  const label = (text: string) => (
    <T size={13} weight={700} color="text.secondary">
      {text}
    </T>
  );
  const choices = <K extends string>(
    options: { key: K; label: string }[],
    value: K | undefined,
    pick?: (key: K) => void,
  ) => (
    <View style={{ flexDirection: 'row', gap: 8, opacity: pick ? 1 : 0.5 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: !pick }}
            disabled={!pick}
            onPress={() => pick?.(o.key)}
            style={{
              flex: 1,
              height: 48,
              paddingHorizontal: 12,
              justifyContent: 'center',
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: on ? c['action.primary'] : c['border.strong'],
              backgroundColor: on ? c['action.secondary'] : c['bg.surface'],
            }}
          >
            <T size={15} weight={700} color={on ? 'action.primary' : 'text.primary'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
  const rows = [
    {
      name: tr('Printer & laci uang', 'Printer & cash drawer'),
      sub: printer.id || tr('Pilih perangkat', 'Select a device'),
    },
    { name: tr('Pemindai barcode', 'Barcode scanner'), sub: tr('Kamera', 'Camera') },
    {
      name: tr('Tentang aplikasi', 'About'),
      sub: `${tr('Versi', 'Version')} ${Constants.expoConfig?.version ?? '1.0.0'}`,
    },
  ];
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 12 }}>
      <PageHead title={tr('Pengaturan', 'Settings')} onBack={onBack} />
      {label(tr('BAHASA', 'LANGUAGE'))}
      {choices(
        [
          { key: 'id', label: 'Indonesia' },
          { key: 'en', label: 'English' },
        ],
        prefs.locale,
        (locale) => {
          onChange({ ...prefs, locale });
        },
      )}
      {label(tr('TEMA', 'THEME'))}
      {choices(
        [
          { key: 'light', label: tr('Terang', 'Light') },
          { key: 'dark', label: tr('Gelap', 'Dark') },
          { key: 'system', label: tr('Sistem', 'System') },
        ],
        prefs.theme,
        (theme) => {
          onChange({ ...prefs, theme });
        },
      )}
      {label(tr('UKURAN STRUK', 'RECEIPT SIZE'))}
      {choices(
        [
          { key: '58', label: '58 mm' },
          { key: '80', label: '80 mm' },
        ],
        printer.width === 58 ? '58' : '80',
        (v) => {
          const next: Paper = { ...printer, width: v === '58' ? 58 : 80 };
          void configure(next)
            .then(() => {
              setPrinter(next);
            })
            .catch(() => undefined);
        },
      )}
      <View
        style={{
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: c['border.default'],
          backgroundColor: c['bg.surface'],
          overflow: 'hidden',
        }}
      >
        {rows.map((r, i) => (
          <Pressable
            disabled={i === 2}
            onPress={() => {
              open(true);
            }}
            key={r.name}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 10,
              paddingHorizontal: 12,
              ...(i ? { borderTopWidth: 1, borderTopColor: c['border.default'] } : {}),
            }}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <T size={14} weight={700}>
                {r.name}
              </T>
              <T size={12} weight={500} color="text.secondary">
                {r.sub}
              </T>
            </View>
            <Icon as={ChevronRight} size={16} color="text.muted" />
          </Pressable>
        ))}
      </View>
      <Spacer />
      <Button
        label={tr('Keluar (ganti kasir)', 'Sign out (switch cashier)')}
        icon={LogOut}
        tone="danger"
        height={52}
        size={15}
        onPress={onLock}
      />
    </ScrollView>
  );
}
