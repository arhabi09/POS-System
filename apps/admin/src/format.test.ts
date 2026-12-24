import { attentionKinds } from '@pos/contracts';
import { describe as group, expect, it } from 'vitest';
import { ago, bytes, describe, percent } from './format';

group('format konsol', () => {
  it('menulis ukuran dan persen', () => {
    expect(bytes(512)).toBe('512 B');
    expect(bytes(1536)).toBe('1,5 KB');
    expect(bytes(40 * 1024 ** 3)).toBe('40 GB');
    expect(percent({ used: 1, total: 0 })).toBe(0);
  });
  it('menulis umur data', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    expect([
      ago(null, now),
      ago(at(0), now),
      ago(at(59), now),
      ago(at(60), now),
      ago(at(3000), now),
    ]).toEqual(['Belum pernah', 'Baru saja', '59 menit lalu', '1 jam lalu', '2 hari lalu']);
  });
  it('punya kalimat untuk setiap jenis peringatan', () => {
    for (const kind of attentionKinds) {
      const text = describe({ kind, level: 'danger', count: 2, subject: 'worker' });
      expect(text.title).not.toMatch(/undefined/);
      expect(text.hint).not.toBe('');
    }
  });
});
