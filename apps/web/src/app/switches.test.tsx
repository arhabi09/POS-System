// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PREFERENCE_KEY } from '@pos/constants';
import { AppProvider } from './session';
import { LangSwitch, ThemeSwitch } from './switches';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('menyimpan tema dan bahasa lalu menerapkannya ke dokumen', () => {
  render(
    <AppProvider>
      <ThemeSwitch />
      <LangSwitch />
    </AppProvider>,
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Gelap' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  fireEvent.click(screen.getByRole('radio', { name: 'EN' }));
  expect(document.documentElement.lang).toBe('en');
  expect(JSON.parse(localStorage.getItem(PREFERENCE_KEY) ?? '{}')).toMatchObject({
    theme: 'dark',
    locale: 'en',
  });
});
