import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { radius } from '@pos/design-tokens';
import { ChevronDown, ScanBarcode, type LucideIcon } from 'lucide-react-native';
import { font, useUi, type Color } from './theme';
import { initials } from './format';

type Weight = keyof typeof font;
export function T({
  size = 14,
  weight = 400,
  color = 'text.primary',
  children,
  style,
  center,
  lines,
}: {
  size?: number;
  weight?: Weight;
  color?: Color;
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  center?: boolean;
  lines?: number;
}) {
  const { c } = useUi();
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: font[weight],
          fontSize: size,
          color: c[color],
          ...(center ? { textAlign: 'center' as const } : {}),
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Icon({
  as: Glyph,
  size = 16,
  color = 'text.primary',
}: {
  as: LucideIcon;
  size?: number;
  color?: Color;
}) {
  const { c } = useUi();
  return <Glyph size={size} color={c[color]} strokeWidth={2} />;
}

type Tone = 'primary' | 'secondary' | 'ghost' | 'danger';
const toneStyle: Record<Tone, { bg: Color | 'transparent'; fg: Color }> = {
  primary: { bg: 'action.primary', fg: 'text.onPrimary' },
  secondary: { bg: 'action.secondary', fg: 'action.primary' },
  ghost: { bg: 'transparent', fg: 'action.primary' },
  danger: { bg: 'action.danger', fg: 'text.onPrimary' },
};
/** Komponen Button desain: tinggi 56 untuk aksi utama layar kasir. */
export function Button({
  label,
  icon,
  tone = 'primary',
  height = 56,
  size = 16,
  onPress,
  disabled,
  busy,
  grow = true,
  hint,
}: {
  label: string;
  icon?: LucideIcon;
  tone?: Tone;
  height?: number;
  size?: number;
  onPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  grow?: boolean;
  hint?: string | undefined;
}) {
  const { c } = useUi();
  const t = toneStyle[tone];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        ...(grow ? { alignSelf: 'stretch' as const } : {}),
        height,
        borderRadius: radius.md,
        paddingHorizontal: 16,
        gap: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: t.bg === 'transparent' ? 'transparent' : c[t.bg],
        opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator color={c[t.fg]} />
      ) : (
        icon && <Icon as={icon} size={16} color={t.fg} />
      )}
      <T size={size} weight={600} color={t.fg}>
        {label}
      </T>
      {hint && (
        <T size={11} weight={600} color={t.fg} style={{ opacity: 0.8 }}>
          · {hint}
        </T>
      )}
    </Pressable>
  );
}

/** Komponen Input desain: label 14/600, kotak 52 dengan garis border.strong. */
export function Field({
  label,
  hint,
  trail,
  disabled,
  ...input
}: {
  label: string;
  hint?: string;
  trail?: ReactNode;
  disabled?: boolean;
} & TextInputProps) {
  const { c } = useUi();
  return (
    <View style={{ gap: 6, alignSelf: 'stretch', opacity: disabled ? 0.5 : 1 }}>
      <T size={14} weight={600}>
        {label}
      </T>
      <View
        style={{
          height: 52,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c['border.strong'],
          backgroundColor: c['bg.surface'],
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          editable={!disabled}
          placeholderTextColor={c['text.muted']}
          autoCorrect={false}
          style={{ flex: 1, fontFamily: font[400], fontSize: 16, color: c['text.primary'] }}
          {...input}
        />
        {trail}
      </View>
      {hint && (
        <T size={12} color="text.muted">
          {hint}
        </T>
      )}
    </View>
  );
}

/** Pilihan berbentuk Field yang membuka daftar (pengganti dropdown). */
export function SelectField({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const { c } = useUi();
  return (
    <View style={{ gap: 6, alignSelf: 'stretch' }}>
      <T size={14} weight={600}>
        {label}
      </T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={onPress}
        style={{
          height: 52,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c['border.strong'],
          backgroundColor: c['bg.surface'],
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <T size={16} style={{ flex: 1 }} lines={1}>
          {value}
        </T>
        <ChevronDownIcon />
      </Pressable>
    </View>
  );
}
const ChevronDownIcon = () => <Icon as={ChevronDown} size={16} color="text.muted" />;

export function Card({
  children,
  style,
  tint,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tint?: Color;
}) {
  const { c } = useUi();
  return (
    <View
      style={[
        {
          alignSelf: 'stretch',
          backgroundColor: c[tint ?? 'bg.surface'],
          borderRadius: radius.md,
          ...(tint ? {} : { borderWidth: 1, borderColor: c['border.default'] }),
          padding: 14,
          gap: 8,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Baris kunci–nilai pada kartu ringkasan. */
export function KV({
  k,
  v,
  strong,
  color,
  top,
}: {
  k: string;
  v: string;
  strong?: boolean | undefined;
  color?: Color | undefined;
  top?: boolean | undefined;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        ...(top ? { borderTopWidth: 1, borderTopColor: c['border.default'], paddingTop: 10 } : {}),
      }}
    >
      <T
        size={strong ? 16 : 14}
        weight={strong ? 700 : 500}
        color={strong ? 'text.primary' : 'text.secondary'}
        style={{ flex: 1 }}
      >
        {k}
      </T>
      <T size={strong ? 20 : 14} weight={strong ? 800 : 600} color={color ?? 'text.primary'}>
        {v}
      </T>
    </View>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const { c } = useUi();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c['accent.soft'],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T size={13} weight={700} color="accent">
        {initials(name)}
      </T>
    </View>
  );
}

/** Kotak ikon besar di layar status (berhasil, terkunci, offline). */
export function Thumb({
  icon,
  size = 72,
  tint,
  color,
}: {
  icon: LucideIcon;
  size?: number;
  tint: Color;
  color: Color;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        backgroundColor: c[tint],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon as={icon} size={size / 2} color={color} />
    </View>
  );
}

/** Kotak nominal besar "Rp 500.000" dengan garis fokus. */
export function MoneyBox({ label, value }: { label: string; value: string }) {
  const { c } = useUi();
  return (
    <View style={{ gap: 6, alignSelf: 'stretch' }}>
      <T size={14} weight={600} color="text.secondary">
        {label}
      </T>
      <View
        accessibilityLabel={`${label} Rp${value}`}
        style={{
          height: 60,
          paddingHorizontal: 18,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: c['focus.ring'],
          backgroundColor: c['bg.surface'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <T size={20} weight={600} color="text.muted">
          Rp
        </T>
        <T size={28} weight={800} style={{ flex: 1 }}>
          {value || '0'}
        </T>
      </View>
    </View>
  );
}

/** Pil kecil di bilah status, misalnya "7 tertunda" atau "Pagi · Dina". */
export function Pill({
  label,
  icon,
  tint,
  color,
}: {
  label: string;
  icon?: LucideIcon;
  tint: Color;
  color: Color;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 3,
        paddingHorizontal: 8,
        borderRadius: 999,
        backgroundColor: c[tint],
      }}
    >
      {icon && <Icon as={icon} size={12} color={color} />}
      <T size={11} weight={700} color={color}>
        {label}
      </T>
    </View>
  );
}

/** Kotak catatan berwarna, misalnya peringatan toleransi. */
export function Note({
  icon,
  text,
  tint,
  color,
}: {
  icon: LucideIcon;
  text: string;
  tint: Color;
  color: Color;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        alignSelf: 'stretch',
        flexDirection: 'row',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: radius.md,
        backgroundColor: c[tint],
        alignItems: 'center',
      }}
    >
      <Icon as={icon} size={16} color={color} />
      <T size={13} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

/** Pesan galat atau info di bawah formulir. */
export function Message({ text, danger }: { text: string; danger?: boolean }) {
  if (!text) return null;
  return (
    <T size={13} weight={500} color={danger ? 'status.danger' : 'text.secondary'}>
      {text}
    </T>
  );
}

export const Spacer = () => <View style={{ flex: 1 }} />;

/** Judul layar 22/700 dengan subjudul opsional. */
export function Titles({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ gap: 4, alignSelf: 'stretch' }}>
      <T size={22} weight={700} style={{ letterSpacing: -0.2 }}>
        {title}
      </T>
      {sub && (
        <T size={14} weight={500} color="text.secondary">
          {sub}
        </T>
      )}
    </View>
  );
}

/** Tombol pilihan cepat (300rb, 500rb, Kemarin) dan chip segmented. */
export function Choice({
  label,
  selected,
  onPress,
  height = 48,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  height?: number;
  disabled?: boolean;
}) {
  const { c } = useUi();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        height,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? c['action.primary'] : c['bg.subtle'],
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <T size={14} weight={700} color={selected ? 'text.onPrimary' : 'text.primary'}>
        {label}
      </T>
    </Pressable>
  );
}

/** Komponen StatusBadge desain: pil berikon untuk status sinkron, stok dan sejenisnya. */
export function Badge({
  label,
  icon,
  tint,
  color,
}: {
  label: string;
  icon?: LucideIcon | undefined;
  tint: Color;
  color: Color;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: 999,
        backgroundColor: c[tint],
      }}
    >
      {icon && <Icon as={icon} size={14} color={color} />}
      <T size={12} weight={600} color={color}>
        {label}
      </T>
    </View>
  );
}

/** Daftar berbingkai radius besar dengan baris bergaris, seperti frame Riwayat dan Cek stok. */
export function List({ children }: { children: ReactNode }) {
  const { c } = useUi();
  return (
    <View
      style={{
        alignSelf: 'stretch',
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: c['border.default'],
        backgroundColor: c['bg.surface'],
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** Baris daftar: judul 14/700, sub 12/500, isi tambahan dan nilai di kanan. */
export function Row({
  title,
  sub,
  children,
  value,
  first,
  selected,
  onPress,
}: {
  title: string;
  sub?: string | undefined;
  children?: ReactNode;
  value?: string | undefined;
  first?: boolean;
  selected?: boolean;
  onPress?: (() => void) | undefined;
}) {
  const { c } = useUi();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={selected === undefined ? undefined : { selected }}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        backgroundColor: selected ? c['action.secondary'] : 'transparent',
        ...(first ? {} : { borderTopWidth: 1, borderTopColor: c['border.default'] }),
      }}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <T size={14} weight={700}>
          {title}
        </T>
        {sub && (
          <T size={12} weight={500} color="text.secondary">
            {sub}
          </T>
        )}
        {children}
      </View>
      {value && (
        <T size={14} weight={700}>
          {value}
        </T>
      )}
    </Pressable>
  );
}

/** Kolom cari berikon pindai (tinggi 48) di halaman Lainnya. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}) {
  const { c } = useUi();
  return (
    <View
      style={{
        height: 48,
        paddingHorizontal: 12,
        gap: 8,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c['border.strong'],
        backgroundColor: c['bg.surface'],
      }}
    >
      <Icon as={ScanBarcode} size={18} color="action.primary" />
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        autoCapitalize="characters"
        placeholder={placeholder}
        placeholderTextColor={c['text.muted']}
        style={{ flex: 1, fontFamily: font[400], fontSize: 14, color: c['text.primary'] }}
      />
    </View>
  );
}

/** Pil filter 48 seperti Semua / Perangkat / Gagal / Konflik. */
export function Pills<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { c } = useUi();
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              onChange(o.key);
            }}
            style={{
              height: 48,
              paddingHorizontal: 12,
              borderRadius: 999,
              justifyContent: 'center',
              backgroundColor: on ? c['action.primary'] : c['bg.subtle'],
            }}
          >
            <T size={13} weight={600} color={on ? 'text.onPrimary' : 'text.primary'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
