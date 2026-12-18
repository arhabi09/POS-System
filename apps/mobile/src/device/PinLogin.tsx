import { useEffect, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { radius } from '@pos/design-tokens';
import { Lock, Settings, ShieldCheck } from 'lucide-react-native';
import { Avatar, Button, Message, T, Thumb } from '../ui/kit';
import { Keypad, PinDots } from '../ui/Keypad';
import { font, useUi } from '../ui/theme';

import { remaining, type Remembered } from './memory';

/**
 * Frame "Login kasir" dan "Login kasir — Terkunci": kartu kasir terakhir, titik PIN dan keypad.
 * PIN dikirim otomatis setelah enam digit.
 */
export function PinLogin({
  remembered,
  lockedUntil,
  busy,
  error,
  note,
  onUnlock,
  onForget,
  onManage,
}: {
  remembered: Remembered | undefined;
  /** Batas kunci PIN untuk kode kasir tertentu, dibaca dari penyimpanan perangkat. */
  lockedUntil: (code: string) => number | undefined;
  busy: boolean;
  error: string;
  note: string;
  onUnlock: (code: string, pin: string) => void;
  onForget: () => void;
  onManage: () => void;
}) {
  const { c, tr } = useUi();
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const who = remembered?.code ?? code.trim().toUpperCase();
  const until = who ? lockedUntil(who) : undefined;
  const locked = until !== undefined && until > now;
  useEffect(() => {
    if (!locked) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [locked]);
  const type = (next: string) => {
    setPin(next);
    if (next.length === 6 && who) {
      onUnlock(who, next);
      setPin('');
    }
  };
  return (
    <View style={{ flex: 1, padding: 16, gap: 14 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c['border.default'],
          backgroundColor: c['bg.surface'],
        }}
      >
        <Avatar name={remembered?.name ?? (code || '?')} size={44} />
        <View style={{ flex: 1 }}>
          {remembered ? (
            <>
              <T size={16} weight={700} lines={1}>
                {remembered.name}
              </T>
              <T size={12} weight={500} color="text.secondary">
                {remembered.code}
              </T>
            </>
          ) : (
            <>
              <T size={12} weight={500} color="text.secondary">
                {tr('Kode kasir', 'Cashier code')}
              </T>
              <TextInput
                accessibilityLabel={tr('Kode kasir', 'Cashier code')}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={20}
                value={code}
                onChangeText={(v) => {
                  setCode(v.toUpperCase());
                }}
                placeholder="K-012"
                placeholderTextColor={c['text.muted']}
                style={{
                  padding: 0,
                  fontFamily: font[700],
                  fontSize: 16,
                  color: c['text.primary'],
                }}
              />
            </>
          )}
        </View>
        {remembered && (
          <Pressable accessibilityRole="button" onPress={onForget} hitSlop={12}>
            <T size={14} weight={700} color="action.primary">
              {tr('Ganti', 'Switch')}
            </T>
          </Pressable>
        )}
      </View>
      <View style={{ flex: 1, gap: 14, alignItems: 'center', justifyContent: 'center' }}>
        {locked ? (
          <>
            <Thumb icon={Lock} size={56} tint="status.danger.soft" color="status.danger" />
            <T size={20} weight={700} center>
              {tr('Terlalu banyak percobaan', 'Too many attempts')}
            </T>
            <T size={14} weight={500} color="text.secondary" center>
              {tr('PIN salah 5 kali.', 'Wrong PIN 5 times.')}
            </T>
            <View
              style={{
                alignSelf: 'stretch',
                alignItems: 'center',
                gap: 2,
                paddingVertical: 12,
                paddingHorizontal: 24,
                borderRadius: radius.lg,
                backgroundColor: c['status.danger.soft'],
              }}
            >
              <T size={15} weight={700} color="status.danger">
                {tr('Coba lagi dalam 15 menit', 'Try again in 15 minutes')}
              </T>
              <T size={34} weight={800} color="status.danger">
                {remaining(until, now)}
              </T>
            </View>
          </>
        ) : (
          <>
            <T size={18} weight={700}>
              {tr('Masukkan PIN 6 digit', 'Enter your 6-digit PIN')}
            </T>
            <PinDots length={pin.length} />
            <Message text={busy ? tr('Memeriksa…', 'Checking…') : error} danger={!busy} />
            <Message text={note} />
          </>
        )}
      </View>
      <Keypad
        value={pin}
        onChange={type}
        max={6}
        mode="pin"
        keyHeight={locked ? 52 : 64}
        disabled={locked || busy || !who}
        extra={{
          label: tr('Lupa PIN', 'Forgot PIN'),
          onPress: () => {
            Alert.alert(
              tr('Lupa PIN', 'Forgot PIN'),
              tr(
                'Minta Owner atau Admin mengatur ulang PIN Anda dari dashboard.',
                'Ask the Owner or Admin to reset your PIN from the dashboard.',
              ),
            );
          },
        }}
      />
      {locked ? (
        <Button
          label={tr('Minta Owner membuka kunci', 'Ask Owner to unlock')}
          icon={ShieldCheck}
          tone="secondary"
          disabled
          hint={tr('segera hadir', 'coming soon')}
        />
      ) : (
        <Button
          label={tr('Kelola terminal', 'Manage terminal')}
          icon={Settings}
          tone="ghost"
          height={40}
          size={14}
          onPress={onManage}
        />
      )}
    </View>
  );
}
