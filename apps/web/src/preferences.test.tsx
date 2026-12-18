// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { Preferences } from './preferences';

let dark = false;
const media = new EventTarget();
beforeEach(() => {
  dark = false;
  vi.stubGlobal('matchMedia', () => Object.assign(media, { matches: dark }));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('mengikuti sistem dan menyimpan pilihan eksplisit setelah muat ulang', () => {
  const view = render(<Preferences />);
  expect(screen.getByRole('radio', { name: 'Ikuti sistem', checked: true })).toBeDefined();
  expect(document.documentElement.lang).toBe('id');
  dark = true;
  act(() => {
    media.dispatchEvent(new Event('change'));
  });
  expect(document.documentElement.dataset.theme).toBe('dark');
  fireEvent.click(screen.getByRole('radio', { name: 'Terang' }));
  fireEvent.click(screen.getByRole('radio', { name: 'English' }));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(document.documentElement.lang).toBe('en');
  view.unmount();
  render(<Preferences />);
  expect(screen.getByRole('radio', { name: 'Light', checked: true })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Display preferences' })).toBeDefined();
});
it('memberi tahu pengguna bila penyimpanan diblokir', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  render(<Preferences />);
  fireEvent.click(screen.getByRole('radio', { name: 'Gelap' }));
  expect(screen.getByRole('status').textContent).toContain('tidak dapat disimpan');
});
