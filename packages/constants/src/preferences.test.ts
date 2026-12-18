import { expect, it } from 'vitest';
import { readPreferences } from './index';
it('memulihkan preferensi yang valid dan mengabaikan nilai rusak', () => {
  for (const value of [null, '{', 'null', '[]', '{"theme":"blue","locale":"xx"}'])
    expect(readPreferences(value)).toEqual({ theme: 'system', locale: 'id' });
  expect(readPreferences('{"theme":"dark","locale":"en"}')).toEqual({
    theme: 'dark',
    locale: 'en',
  });
  expect(readPreferences('{"theme":"light"}')).toEqual({ theme: 'light', locale: 'id' });
});
