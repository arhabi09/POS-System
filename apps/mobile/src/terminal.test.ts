import { it, expect, vi, beforeEach, afterEach } from 'vitest';
const vault = vi.hoisted(() => ({
  bind: vi.fn(),
  sign: vi.fn(() => Promise.resolve('signature')),
  offline: vi.fn(),
  cache: vi.fn(),
  forget: vi.fn(),
}));
vi.mock('expo', () => ({ requireNativeModule: () => vault }));
const binding = {
  tid: 't',
  did: 'd',
  oid: 'o',
  terminal: 'T',
  business: 'B',
  outlet: 'O',
  serverKey: 'key',
};
const send = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://test.invalid');
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('menggunakan verifikasi lokal hanya ketika challenge tidak terjangkau', async () => {
  const { unlock } = await import('./terminal');
  send.mockRejectedValueOnce(new Error('no network'));
  vault.offline.mockResolvedValueOnce(JSON.stringify({ name: 'Rani' }));
  expect(await unlock(binding, 'K01', '123456')).toEqual({ name: 'Rani' });
  expect(vault.forget).not.toHaveBeenCalled();
});
it('tidak mencoba PIN offline bila server menolak atau token gagal diterima', async () => {
  const { unlock } = await import('./terminal');
  send.mockResolvedValueOnce(Response.json({ error: { message: 'denied' } }, { status: 403 }));
  await expect(unlock(binding, 'K01', '123456')).rejects.toMatchObject({ status: 403 });
  send
    .mockResolvedValueOnce(Response.json({ data: { challenge: 'nonce' } }))
    .mockRejectedValueOnce(new Error('lost'));
  await expect(unlock(binding, 'K01', '123456')).rejects.toThrow();
  expect(vault.forget).toHaveBeenCalledWith('K01');
  expect(vault.offline).not.toHaveBeenCalled();
});
it('menyimpan paket hanya setelah autentikasi perangkat dan PIN berhasil', async () => {
  const { unlock } = await import('./terminal');
  const data = {
    name: 'Rani',
    permissions: ['sales.create'],
    accessToken: 'test',
    packet: { payload: 'test' },
  };
  send
    .mockResolvedValueOnce(Response.json({ data: { challenge: 'nonce' } }))
    .mockResolvedValueOnce(Response.json({ data }));
  const result = await unlock(binding, 'K01', '123456');
  expect(vault.sign).toHaveBeenCalledWith('nonce');
  expect(vault.cache).toHaveBeenCalledWith('K01', JSON.stringify(data.packet));
  expect(result).not.toHaveProperty('packet');
});
const drain = vi.fn();
it('mengirim antrean tanpa mengaktifkan kasir atau menyimpan PIN saat langganan berakhir', async () => {
  const { unlock } = await import('./terminal');
  send
    .mockResolvedValueOnce(Response.json({ data: { challenge: 'abc' } }))
    .mockResolvedValueOnce(Response.json({ data: { accessToken: 'old', syncOnly: true } }));
  await expect(unlock(binding, 'K01', '123456', drain)).rejects.toMatchObject({ status: 403 });
  expect(drain).toHaveBeenCalledWith(binding, 'old');
  expect(vault.bind).toHaveBeenCalled();
  expect(vault.cache).not.toHaveBeenCalled();
});
it('Lite tidak menyimpan paket PIN dan wajib online saat bayar', async () => {
  const { unlock } = await import('./terminal');
  send.mockResolvedValueOnce(Response.json({ data: { challenge: 'nonce' } })).mockResolvedValueOnce(
    Response.json({
      data: { name: 'Sari', permissions: [], accessToken: 't', onlineOnly: true },
    }),
  );
  expect(await unlock(binding, 'K01', '123456')).toMatchObject({ onlineOnly: true });
  expect(vault.cache).not.toHaveBeenCalled();
});
