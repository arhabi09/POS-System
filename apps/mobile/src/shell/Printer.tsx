import { benchmark } from '../sales/benchmark';
import { useEffect, useState } from 'react';
import { View, ScrollView, TextInput } from 'react-native';
import { Button, T } from '../ui/kit';
import { PageHead } from '../ui/bars';
import { ScanButton } from '../ui/Scanner';
import { useUi } from '../ui/theme';
import { vault } from '../terminal';
import { printers, configure, thermal, queue, type Printer, type Paper } from '../thermal';
export function PrinterPanel({
  prefs,
  select,
  back,
  prompt,
}: {
  prefs: Paper;
  select: (p: Paper) => void;
  back: () => void;
  prompt: (open: boolean) => void;
}) {
  const { tr, c } = useUi();
  const [devices, list] = useState<Printer[]>([]),
    [message, show] = useState(''),
    [busy, lock] = useState(false),
    [scan, code] = useState(''),
    [pending, count] = useState(0);
  useEffect(() => {
    void queue()
      .then((q) => {
        count(q.length);
      })
      .catch(() => {
        show('—');
      });
  }, []);
  async function run(task: () => Promise<string>) {
    lock(true);
    try {
      show(await task());
      count((await queue()).length);
    } catch {
      show(
        tr(
          'Periksa koneksi dan izin printer, lalu coba lagi.',
          'Check printer connection and permissions, then retry.',
        ),
      );
    } finally {
      lock(false);
    }
  }
  const btn = (label: string, task: () => Promise<string>, disabled = false) => (
    <Button
      label={label}
      tone="secondary"
      height={48}
      size={14}
      disabled={busy || disabled}
      onPress={() => {
        void run(task);
      }}
    />
  );
  const done = tr('Perintah terkirim', 'Command sent');
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <PageHead title={tr('Printer & perangkat', 'Printer & devices')} onBack={back} />
      <T size={14} weight={700}>
        {tr('KONEKSI PRINTER', 'PRINTER CONNECTION')} · {prefs.width} mm
      </T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[true, false].map((bt) => (
          <View key={String(bt)} style={{ flex: 1 }}>
            {btn(bt ? 'Bluetooth' : 'USB', async () => {
              list([]);
              const available = await printers(bt);
              list(available);
              return available.length
                ? tr('Pilih perangkat', 'Select a device')
                : tr(
                    'Pasangkan Bluetooth atau sambungkan USB terlebih dahulu.',
                    'Pair Bluetooth or plug in USB first.',
                  );
            })}
          </View>
        ))}
      </View>
      {devices.map((d) => (
        <View key={d.id}>
          {btn(d.name + (d.id === prefs.id ? ' ✓' : ''), async () => {
            const next = { ...prefs, id: d.id };
            await configure(next);
            select(next);
            return d.name;
          })}
        </View>
      ))}
      <T size={14}>{prefs.id || tr('Belum ada printer', 'No printer selected')}</T>
      {btn(
        tr('Tes cetak', 'Test print'),
        async () => {
          await vault.thermal(prefs.id, 'POS UMKM · TEST ' + String(prefs.width) + ' mm', false);
          return done;
        },
        !prefs.id,
      )}
      {btn(
        tr('Tes laci uang', 'Test drawer'),
        async () => {
          await vault.thermal(prefs.id, '', true);
          return done;
        },
        !prefs.id,
      )}
      {btn(
        tr('Cetak ulang antrean', 'Retry print queue') + ' (' + String(pending) + ')',
        async () => {
          await thermal('', true);
          return done;
        },
        !pending || !prefs.id,
      )}
      <T size={14}>{message}</T>
      {__DEV__ && btn('Benchmark · 10.000 SKU', benchmark)}
      <T size={14} weight={700}>
        {tr('Tes pemindai', 'Test scanner')}
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={{
            flex: 1,
            color: c['text.primary'],
            borderWidth: 1,
            borderRadius: 10,
            borderColor: c['border.default'],
            padding: 12,
          }}
          value={scan}
          placeholder="Barcode"
          placeholderTextColor={c['text.secondary']}
          onChangeText={code}
        />
        <ScanButton onCode={code} onDenied={show} permissionPrompt={prompt} />
      </View>
    </ScrollView>
  );
}
