// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppProvider } from '../app/session';
import { SecondFactor } from './recovery';

const send = vi.fn<(url: string, init: { body: string }) => Promise<Response>>();
const reject = (message: string) =>
  new Response(
    JSON.stringify({ error: { code: 'UNAUTHORIZED', message, details: null }, requestId: 'r' }),
    {
      status: 401,
    },
  );
const done = vi.fn();
const expired = vi.fn();
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  vi.stubGlobal('fetch', send);
  render(
    <AppProvider>
      <SecondFactor ticket="tiket" onDone={done} onExpired={expired} />
    </AppProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const fill = () => {
  fireEvent.paste(screen.getByLabelText('Digit 1'), {
    clipboardData: { getData: () => '309 175' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Verifikasi' }));
};

it('menampilkan sisa percobaan dan tetap di langkah kedua saat kode salah', async () => {
  send.mockResolvedValue(reject('Kode tidak cocok. Sisa 4 percobaan.'));
  fill();
  expect((await screen.findByRole('alert')).textContent).toMatch(/Sisa 4 percobaan/);
  expect(JSON.parse(send.mock.calls[0]?.[1].body ?? '')).toEqual({
    ticket: 'tiket',
    trust: false,
    code: '309175',
  });
  expect(expired).not.toHaveBeenCalled();
});
it('kembali ke kata sandi saat tiket habis', async () => {
  send.mockResolvedValue(reject('Waktu verifikasi habis. Masuk ulang.'));
  fill();
  await waitFor(() => {
    expect(expired).toHaveBeenCalled();
  });
  expect(done).not.toHaveBeenCalled();
});
it('mengirim kode pemulihan, bukan kode autentikator', async () => {
  send.mockResolvedValue(reject('Kode tidak cocok. Sisa 3 percobaan.'));
  fireEvent.click(screen.getByRole('button', { name: /Pakai kode pemulihan/ }));
  fireEvent.change(screen.getByLabelText('Kode pemulihan'), {
    target: { value: ' 7kq4-9xwd-2mpl ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lanjutkan' }));
  await screen.findByRole('alert');
  expect(JSON.parse(send.mock.calls[0]?.[1].body ?? '')).toEqual({
    ticket: 'tiket',
    trust: false,
    recovery: '7kq4-9xwd-2mpl',
  });
});
