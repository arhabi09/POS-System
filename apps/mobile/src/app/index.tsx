import { useRef, useState } from 'react';
import {
  Text,
  View,
  ScrollView,
  useColorScheme,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import storage from 'expo-sqlite/kv-store';
import { Choices } from '@pos/ui-mobile';
import { mobileTheme } from '@pos/design-tokens';
import {
  DISPLAY_TEXT,
  LANGUAGE_NAMES,
  THEME_PREFERENCES,
  SUPPORTED_LOCALES,
  type DisplayPreferences,
} from '@pos/constants';

import { load, save } from '../preferences';
export default function Screen() {
  const [prefs, setPrefs] = useState(() => load(storage));
  const latest = useRef(prefs);
  const [failed, setFailed] = useState(false);
  const system = useColorScheme();
  const theme = mobileTheme(
    prefs.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.theme,
  );
  const { colors, spacing, fontSize } = theme;
  const { width, height } = useWindowDimensions();
  const wide = width >= 720;
  const compact = wide && height < 520;
  const t = DISPLAY_TEXT[prefs.locale];
  const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: colors['bg.canvas'] },
    content: {
      maxWidth: 880,
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: wide ? spacing[8] : spacing[5],
      paddingVertical: compact ? spacing[2] : wide ? spacing[8] : spacing[5],
      gap: compact ? spacing[2] : spacing[6],
    },
    brand: { fontSize: fontSize.lg, color: colors['action.primary'], fontFamily: 'InterBold' },
    title: {
      fontSize: compact ? fontSize['2xl'] : fontSize['3xl'],
      color: colors['text.primary'],
      fontFamily: 'InterBold',
      marginBottom: compact ? 0 : spacing[2],
    },
    note: {
      fontSize: fontSize.base,
      color: colors['text.secondary'],
      fontFamily: 'Inter',
      lineHeight: 22,
    },
    groups: { flexDirection: wide ? 'row' : 'column', gap: spacing[5] },
    section: { flexGrow: 1, flexBasis: wide ? 0 : 'auto', gap: spacing[3] },
    label: { fontFamily: 'InterBold', fontSize: fontSize.xl, color: colors['text.primary'] },
  });
  function update(change: Partial<DisplayPreferences>) {
    // Dua ketukan dapat masuk sebelum render berikutnya.
    const next = { ...latest.current, ...change };
    latest.current = next;
    setPrefs(next);
    setFailed(!save(storage, next));
  }
  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style={theme.name === 'dark' ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.content}>
        {!compact && <Text style={styles.brand}>POS UMKM · {t.terminal}</Text>}
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            {t.title}
          </Text>
          {!compact && <Text style={styles.note}>{t.hint}</Text>}
        </View>
        <View style={styles.groups}>
          <View style={styles.section}>
            <Text style={styles.label}>{t.theme}</Text>
            <Choices
              theme={theme}
              label={t.theme}
              options={THEME_PREFERENCES}
              renderLabel={(key) => t[key]}
              value={prefs.theme}
              onSelect={(next) => {
                update({ theme: next });
              }}
            />
          </View>
          <View style={styles.section}>
            <Text style={styles.label}>{t.language}</Text>
            <Choices
              theme={theme}
              label={t.language}
              options={SUPPORTED_LOCALES}
              renderLabel={(key) => LANGUAGE_NAMES[key]}
              value={prefs.locale}
              onSelect={(locale) => {
                update({ locale });
              }}
            />
          </View>
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {failed ? t.error : t.saved}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
