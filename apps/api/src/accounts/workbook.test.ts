import { deflateRawSync } from 'node:zlib';
import { readSheet } from 'read-excel-file/node';
import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/node';
import { safeWorkbook } from './workbook.js';

type Entry = { name: string; data: Buffer; claimed?: number };
/** ZIP kecil. `claimed` memalsukan ukuran asli yang tertulis di berkas. */
function zip(entries: Entry[]) {
  const files: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const { name, data, claimed } of entries) {
    const packed = deflateRawSync(data, { level: 9 });
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(8, 4);
    head.writeUInt32LE(packed.length, 14);
    head.writeUInt32LE(claimed ?? data.length, 18);
    head.writeUInt16LE(name.length, 22);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), head, Buffer.from(name), packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]);
}

describe('safeWorkbook', () => {
  it('membaca berkas Excel yang sah tanpa mengubah isinya', async () => {
    const rows = [
      [{ value: 'Tanggal' }, { value: 'Nominal' }],
      [{ value: '24/12/2026' }, { value: 150000, type: Number }],
    ];
    const file = await writeXlsxFile(rows).toBuffer();
    expect(await readSheet(safeWorkbook(file))).toEqual(await readSheet(file));
  });
  it('menolak satu isi yang mengembang melewati batas walau ukurannya dipalsukan', () => {
    const bomb = zip([{ name: 'xl/a.xml', data: Buffer.alloc(5_000_000), claimed: 10 }]);
    expect(bomb.length).toBeLessThan(10_000);
    expect(() => safeWorkbook(bomb, 1_000_000)).toThrow();
  });
  it('menghitung batas untuk semua isi sekaligus', () => {
    const parts = Array.from({ length: 4 }, (_, i) => ({
      name: `xl/${String(i)}.xml`,
      data: Buffer.alloc(300_000),
    }));
    expect(() => safeWorkbook(zip(parts.slice(0, 3)), 1_000_000)).not.toThrow();
    expect(() => safeWorkbook(zip(parts), 1_000_000)).toThrow();
  });
  it('membuang isi yang tidak dibaca dan isi yang tidak terdaftar', () => {
    const out = safeWorkbook(
      zip([
        { name: 'xl/media/a.png', data: Buffer.alloc(5_000_000) },
        { name: 'xl/a.xml', data: Buffer.from('<a/>') },
      ]),
      1_000_000,
    );
    expect(out.includes('a.png')).toBe(false);
    expect(out.length).toBeLessThan(500);
  });
  it('menolak data yang bukan ZIP, rusak atau berisi terlalu banyak berkas', () => {
    const good = zip([{ name: 'a.xml', data: Buffer.from('x') }]);
    expect(() => safeWorkbook(Buffer.from('halo'))).toThrow();
    expect(() => safeWorkbook(good.subarray(10))).toThrow();
    const many = Array.from({ length: 201 }, (_, i) => ({
      name: `${String(i)}.xml`,
      data: Buffer.from('x'),
    }));
    expect(() => safeWorkbook(zip(many))).toThrow(/banyak/);
  });
});
