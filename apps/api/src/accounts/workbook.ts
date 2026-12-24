import { crc32, inflateRawSync } from 'node:zlib';

const LIMIT = 10 * 1024 * 1024;
const ENTRIES = 200;

/**
 * Susun ulang XLSX menjadi ZIP tanpa kompresi setelah setiap isi dibuka dengan batas ukuran.
 * Pustaka pembaca mengabaikan daftar isi ZIP dan membuka semua data ke memori, sehingga ukuran yang
 * tertulis di berkas tidak dapat dipercaya. Berkas hasil hanya memuat byte yang sudah dihitung di sini.
 */
export function safeWorkbook(input: Buffer, limit = LIMIT): Buffer {
  const end = input.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('Bukan berkas XLSX.');
  const total = input.readUInt16LE(end + 10);
  if (total > ENTRIES) throw new Error('Isi berkas terlalu banyak.');
  let at = input.readUInt32LE(end + 16);
  let left = limit;
  let offset = 0;
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let kept = 0;
  for (let i = 0; i < total; i++) {
    if (input.readUInt32LE(at) !== 0x02014b50) throw new Error('Daftar isi rusak.');
    const method = input.readUInt16LE(at + 10);
    const packed = input.readUInt32LE(at + 20);
    const nameSize = input.readUInt16LE(at + 28);
    const local = input.readUInt32LE(at + 42);
    const name = input.subarray(at + 46, at + 46 + nameSize);
    at += 46 + nameSize + input.readUInt16LE(at + 30) + input.readUInt16LE(at + 32);
    // Gambar dan lampiran lain tidak dibaca, jadi tidak ikut dibuka.
    if (!/\.(?:xml|rels)$/i.test(name.toString('utf8'))) continue;
    if (input.readUInt32LE(local) !== 0x04034b50) throw new Error('Isi berkas rusak.');
    const start = local + 30 + input.readUInt16LE(local + 26) + input.readUInt16LE(local + 28);
    const raw = input.subarray(start, start + packed);
    if (method !== 0 && method !== 8) throw new Error('Kompresi tidak didukung.');
    if (left <= 0) throw new Error('Berkas terlalu besar.');
    const body = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: left });
    left -= body.length;
    if (left < 0) throw new Error('Berkas terlalu besar.');
    const entry = Buffer.alloc(26);
    entry.writeUInt16LE(20, 0);
    entry.writeUInt16LE(0x0800, 2);
    entry.writeUInt32LE(crc32(body), 10);
    entry.writeUInt32LE(body.length, 14);
    entry.writeUInt32LE(body.length, 18);
    entry.writeUInt16LE(name.length, 22);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), entry, name, body);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), entry, tail, name);
    offset += 30 + name.length + body.length;
    kept++;
  }
  const index = Buffer.concat(directory);
  const close = Buffer.alloc(22);
  close.write('PK\x05\x06', 'latin1');
  close.writeUInt16LE(kept, 8);
  close.writeUInt16LE(kept, 10);
  close.writeUInt32LE(index.length, 12);
  close.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, index, close]);
}
