import { PermissionsAndroid, Platform } from 'react-native';
import { vault } from './terminal';
export type Printer = { id: string; name: string };
export type Paper = { id: string; width: 58 | 80 };
export async function printers(bt: boolean) {
  if (bt && Number(Platform.Version) >= 31) {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    );
    if (result !== 'granted') throw Error('Bluetooth');
  }
  return vault.printers(bt);
}
export async function paper(): Promise<Paper> {
  const value = await vault.paper();
  return value ? (JSON.parse(value) as Paper) : { id: '', width: 58 };
}
export const configure = (p: Paper) => vault.setPaper(JSON.stringify(p));
export async function queue(): Promise<string[]> {
  return JSON.parse((await vault.printQueue()) ?? '[]') as string[];
}
let running = false;
export async function thermal(text: string, retry = false) {
  if (running) throw Error('Printer sedang digunakan / Printer busy');
  running = true;
  try {
    const p = await paper();
    const jobs = await queue();
    const body = retry ? jobs[0] : text;
    if (!body) return;
    if (!jobs.includes(body)) {
      jobs.push(body);
      await vault.saveQueue(JSON.stringify(jobs));
    }
    if (!p.id) throw Error('Pilih printer di Pengaturan / Select printer in Settings');
    try {
      await vault.thermal(p.id, printLayout(body, p.width), false);
    } catch {
      throw Error(
        'Printer tidak terhubung. Periksa izin dan cetak ulang / Check connection and retry',
      );
    }
    await vault.saveQueue(JSON.stringify(jobs.filter((j) => j !== body)));
  } finally {
    running = false;
  }
}

export function printLayout(body: string, width: Paper['width']) {
  const columns = width === 58 ? 32 : 48;
  const wrap = new RegExp('.{1,' + String(columns) + '}', 'gu');
  return body
    .replaceAll('·', '-')
    .replaceAll('×', 'x')
    .replace(/[^\x20-\x7e\n]/gu, '?')
    .split('\n')
    .map((row) =>
      row === '-'.repeat(32) ? '-'.repeat(columns) : (row.match(wrap)?.join('\n') ?? ''),
    )
    .join('\n');
}
