/**
 * Membuat ulang src/tokens.ts dari variabel berkas desain Pencil (.pen).
 * Jalankan manual: node scripts/extract-pen.ts /path/ke/POS.pen
 */
import { readFileSync, writeFileSync } from 'node:fs';

type PenValue = string | number | Array<{ value: string; theme: Record<string, string> }>;
interface PenVariable {
  type: 'color' | 'number' | 'string';
  value: PenValue;
}

const path = process.argv[2];
if (!path) throw new Error('Path berkas .pen wajib diisi');

const pen = JSON.parse(readFileSync(path, 'utf8')) as { variables: Record<string, PenVariable> };
const colors: Record<string, { light: string; dark: string }> = {};
const radius: Record<string, number> = {};
let font = '';

for (const [rawName, variable] of Object.entries(pen.variables).sort(([a], [b]) =>
  a.localeCompare(b),
)) {
  const name = rawName.replace(/^pos-/, '');
  if (variable.type === 'color' && Array.isArray(variable.value)) {
    const pick = (theme: string): string => {
      const found = (
        variable.value as Array<{ value: string; theme: Record<string, string> }>
      ).find((v) => v.theme.tampilan === theme);
      if (!found) throw new Error(`${rawName} tidak punya nilai ${theme}`);
      return found.value.toUpperCase();
    };
    colors[name] = { light: pick('Terang'), dark: pick('Gelap') };
  } else if (variable.type === 'number' && name.startsWith('r-')) {
    radius[name.slice(2)] = Number(variable.value);
  } else if (name === 'font' && typeof variable.value === 'string') {
    font = variable.value;
  }
}

const lines = [
  '// Dibuat dari berkas desain POS.pen oleh scripts/extract-pen.ts. Jangan diubah manual.',
  '',
  'export const colorTokens = {',
  ...Object.entries(colors).map(
    ([name, v]) => `  '${name}': { light: '${v.light}', dark: '${v.dark}' },`,
  ),
  '} as const;',
  '',
  `export const radius = { sm: ${String(radius.sm)}, md: ${String(radius.md)}, lg: ${String(radius.lg)} } as const;`,
  '',
  `export const fontFamily = '${font}';`,
  '',
];
writeFileSync(new URL('../src/tokens.ts', import.meta.url), lines.join('\n'));
process.stdout.write(
  `${String(Object.keys(colors).length)} warna, ${String(Object.keys(radius).length)} radius\n`,
);
