import { expect, it } from 'vitest';
import { load, save } from './preferences';
it('memulihkan preferensi kasir dari perangkat', () => {
  const map = new Map<string, string>();
  const storage = {
    getItemSync: (key: string) => map.get(key) ?? null,
    setItemSync: (key: string, value: string) => {
      map.set(key, value);
    },
  };
  expect(load(storage)).toEqual({ theme: 'system', locale: 'id' });
  expect(save(storage, { theme: 'dark', locale: 'en' })).toBe(true);
  expect(load(storage)).toEqual({ theme: 'dark', locale: 'en' });
});
it('tetap dapat dibuka bila penyimpanan tidak tersedia', () => {
  const fail = () => {
    throw new Error('offline');
  };
  const storage = { getItemSync: fail, setItemSync: fail };
  expect(load(storage)).toEqual({ theme: 'system', locale: 'id' });
  expect(save(storage, load(storage))).toBe(false);
});
